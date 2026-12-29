import routes from './github-routes.cjs';
import { contentSha256 } from './content-digest.js';

const { rawFile, policy } = routes;
const rawAccept = 'application/vnd.github.raw+json';
const decoder = new TextDecoder();

export async function matchesGithubDigest(bytes, digest, crypto = globalThis.crypto) {
  return await contentSha256(bytes, crypto) === digest;
}

async function bodyBytes(response, limit, progress) {
  if (Number(response.headers.get('content-length')) > limit) throw Error('下载超过大小限制');
  const reader = response.body.getReader(), chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) throw Error('下载超过大小限制');
      chunks.push(value);
      progress?.(length);
    }
  } finally { void reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

// Each attempt, including its body, has a deadline. The original URL receives
// its own budget even when a node never returns any headers.
async function attempt(parent, timeout, run) {
  const stop = new AbortController();
  const abort = () => stop.abort(parent.reason || Error('下载已取消'));
  if (parent?.aborted) throw parent.reason || Error('下载已取消');
  parent?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => stop.abort(Error('下载超时')), timeout);
  try {
    return await Promise.race([run(stop.signal, () => stop.abort(Error('节点连接超时'))), new Promise((_, reject) => {
      stop.signal.addEventListener('abort', () => reject(stop.signal.reason || Error('下载已取消')), { once: true });
    })]);
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener('abort', abort);
    stop.abort();
  }
}

async function readFile(fetchImpl, url, accept, { limit, validate, parts, signal, budget, headerTimeout, stop, progress }) {
  const headers = accept ? { Accept: accept } : {};
  const get = async (signal, range) => {
    const response = await fetchImpl(url, { method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer',
      redirect: 'error', cache: 'no-store', mode: 'cors', signal,
      headers: range ? { ...headers, Range: range } : headers });
    if (response.url && response.url !== url) throw Error('下载地址发生跳转');
    if (response.status !== (range ? 206 : 200)) throw Error('HTTP ' + response.status);
    return response;
  };
  let response;
  const headerTimer = headerTimeout < budget ? setTimeout(stop, headerTimeout) : null;
  try { response = await get(signal); } finally { clearTimeout(headerTimer); }
  const size = Number(response.headers.get('content-length'));
  if (size > limit) { void response.body.cancel().catch(() => {}); throw Error('下载超过大小限制'); }
  // Keep the original body available if a server ignores Range or changes
  // its representation. Splitting is enabled only with a trusted whole-file verifier.
  if (parts && !parts.busy && Number.isSafeInteger(size) && size >= policy.rangeThreshold &&
      ['', 'identity'].includes(response.headers.get('content-encoding') || '') &&
      response.headers.get('accept-ranges') !== 'none') {
    // A slow server may already be running four requests. Other routes can
    // still win with a full response without each starting another four.
    parts.busy = true;
    try {
      const joined = await attempt(signal, Math.max(1, Math.floor(budget / 2)), async partSignal => {
        const joined = new Uint8Array(size);
        await Promise.all(Array.from({ length: policy.parts }, async (_, i) => {
          const start = Math.floor(i * size / policy.parts), end = Math.floor((i + 1) * size / policy.parts) - 1;
          const part = await get(partSignal, 'bytes=' + start + '-' + end);
          // CORS can hide Content-Range even on a genuine 206. In that case the
          // exact fragment lengths and final independent digest still bind every byte.
          const range = part.headers.get('content-range');
          if ((range !== null && range !== 'bytes ' + start + '-' + end + '/' + size) ||
              !['', 'identity'].includes(part.headers.get('content-encoding') || '')) throw Error('下载分段范围不符');
          const bytes = await bodyBytes(part, end - start + 1);
          if (bytes.length !== end - start + 1) throw Error('下载分段不完整');
          joined.set(bytes, start);
        }));
        return joined;
      });
      const result = await validate(joined);
      void response.body.cancel().catch(() => {});
      return result;
    } catch (error) { if (signal.aborted) throw error; }
    finally { parts.busy = false; }
  }
  return validate(await bodyBytes(response, limit, progress), response);
}

async function blobProof(bytes, file, limit, subtle) {
  const info = JSON.parse(decoder.decode(bytes));
  if (info.type !== 'file' || info.path !== decodeURIComponent(file) || !/^[a-f0-9]{40}$/.test(info.sha) ||
      !Number.isSafeInteger(info.size) || info.size < 0 || info.size > limit) throw Error('GitHub 文件摘要无效');
  const verify = async data => {
    if (info.size !== data.length) throw Error('GitHub 文件大小不符');
    const prefix = new TextEncoder().encode('blob ' + data.length + '\0');
    const input = new Uint8Array(prefix.length + data.length);
    input.set(prefix); input.set(data, prefix.length);
    const hash = new Uint8Array(await subtle.digest('SHA-1', input));
    if (Array.from(hash, n => n.toString(16).padStart(2, '0')).join('') !== info.sha) throw Error('Git blob 摘要不符');
  };
  const content = info.encoding === 'base64' && typeof info.content === 'string'
    ? Uint8Array.from(atob(info.content), c => c.charCodeAt(0)) : null;
  if (content) await verify(content);
  return { verify, content };
}

// Give a healthy route a head start. If a request stalls (including after
// sending headers), launch the next one without waiting for its full timeout.
// Each job includes parsing and verification, so a fast error page cannot win.
export function firstVerified(jobs, signal, delay) {
  return new Promise((resolve, reject) => {
    const stop = new AbortController(), errors = [];
    let next = 0, running = 0, timer;
    const finish = (error, value) => {
      if (stop.signal.aborted) return;
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      stop.abort();
      if (error) reject(error); else resolve(value);
    };
    const cancel = () => finish(signal.reason || Error('下载已取消'));
    function start() {
      if (stop.signal.aborted || next === jobs.length) return;
      clearTimeout(timer);
      running++;
      if (next + 1 < jobs.length) timer = setTimeout(start, delay);
      jobs[next++](stop.signal).then(value => finish(null, value), error => {
        running--;
        if (stop.signal.aborted) return;
        errors.push(error?.message || String(error));
        if (next < jobs.length) start();
        else if (!running) finish(Error([...new Set(errors)].join('、')));
      });
    }
    if (signal?.aborted) return cancel();
    signal?.addEventListener('abort', cancel, { once: true });
    start();
  });
}

// Only independently verified payloads use this queue. A route is remembered
// after verification, never on status or arrival of the first chunk.
const histories = new WeakMap();
const waiting = new Set();
let transfers = 0;
// At most two payloads, each with at most one hedge. A queued cancellation
// must not start a network request when another transfer releases a slot.
function queued(signal, run) {
  return new Promise((resolve, reject) => {
    const cancel = () => { waiting.delete(start); reject(signal.reason || Error('下载已取消')); };
    function start() {
      waiting.delete(start);
      signal?.removeEventListener('abort', cancel);
      transfers++;
      run().then(resolve, reject).finally(() => {
        transfers--;
        waiting.values().next().value?.();
      });
    }
    if (signal?.aborted) cancel();
    else if (transfers < 2) start();
    else { waiting.add(start); signal?.addEventListener('abort', cancel, { once: true }); }
  });
}
let apiRetry = 0;
function adaptiveRead(fetchImpl, file, checked, limit, timeout, signal, group, edge, preferEdge, edgeLabel, context) {
  if (!histories.has(context)) histories.set(context, new Map());
  const winners = histories.get(context);
  const large = limit > 20000000 || /[.]exe[.]part[0-9]+$/.test(file.file);
  const key = group + (large ? ':large' : ':small');
  const last = winners.get(key);
  const origin = file.origin;
  const healthKey = url => key + ':' + new URL(url).host;
  const candidates = [origin, ...(edge ? [edge] : []), ...(!large ? file.cdns : []), ...file.proxies]
    .filter(url => url === origin || !(winners.get(healthKey(url))?.until > Date.now()));
  if (last && last.until > Date.now() && globalThis.navigator?.onLine !== false) {
    const i = candidates.findIndex(url => new URL(url).host === last.host);
    if (i > 0) candidates.unshift(...candidates.splice(i, 1));
  }
  if (edge && candidates.includes(edge) && preferEdge && (!last || last.until <= Date.now())) candidates.unshift(...candidates.splice(candidates.indexOf(edge), 1));
  if (!large && Date.now() >= apiRetry) candidates.push(file.contents);
  candidates.push(origin);
  return attempt(signal, timeout, parent => new Promise((resolve, reject) => {
    const active = new Set(), errors = new Set();
    let done = false, timer, next = 0;
    const finish = (err, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      parent.removeEventListener('abort', abort);
      for (const job of active) job.stop.abort();
      if (err) reject(err); else resolve(value);
    };
    const abort = () => finish(parent.reason);
    parent.addEventListener('abort', abort, { once: true });
    function tick() {
      if (done) return;
      clearTimeout(timer);
      const now = Date.now();
      let healthy = false;
      for (const job of active) {
        const idle = now - job.last;
        if (idle > (job.bytes ? 2500 : 3000) && next < candidates.length) {
          job.stop.abort(Error('线路停滞'));
          continue;
        }
        if (idle < (job.bytes ? 1300 : 600) &&
            (now - job.start < 1500 || job.bytes * 1000 >= (now - job.start) * 98304)) healthy = true;
      }
      if (!healthy && active.size < 2 && next < candidates.length) {
        const url = candidates[next++];
        const job = { start: now, last: now, bytes: 0, stop: new AbortController() };
        active.add(job);
        const api = url === file.contents;
        const send = async (address, opts) => {
          const res = await fetchImpl(address, opts);
          if (api && [403,429].includes(res.status)) {
            apiRetry = Math.max(Date.now() + 60000, Date.now() + (Number(res.headers.get('retry-after')) || 0) * 1000,
              res.headers.get('x-ratelimit-remaining') === '0' ? Number(res.headers.get('x-ratelimit-reset')) * 1000 || 0 : 0);
          }
          return res;
        };
        attempt(job.stop.signal, timeout, local => readFile(send, url, api ? rawAccept : null, {
          limit, validate: checked, signal: local, budget: timeout,
          progress(n) { job.last = Date.now(); job.bytes = n; }
        })).then(value => {
          if (done) return;
          winners.delete(healthKey(url));
          if (!api) winners.set(key, { host: new URL(url).host, until: Date.now() + 600000 });
          finish(null, value);
        }, err => {
          active.delete(job);
          if (done) return;
          if (url !== origin && !api && !/HTTP 404/.test(err.message)) {
            const old = winners.get(healthKey(url));
            const isolate = /SHA-256|校验失败/.test(err.message) || old?.failed > Date.now() - 600000;
            winners.set(healthKey(url), { failed: Date.now(), until: isolate ? Date.now() + 600000 : 0 });
          }
          errors.add(url === edge && edgeLabel ? edgeLabel + '：' + err.message : err.message);
          if (!active.size && next === candidates.length) finish(Error([...errors].join('、')));
          else tick();
        });
      }
      if (next < candidates.length) timer = setTimeout(tick, 150);
    }
    tick();
  }));
}

// Callers supply an independent SHA-256 or validate the package against a
// trusted catalog. Metadata without either proof only accepts GitHub or its
// independently verified Git blob. The public nodes never supply the proof.
export async function downloadGithubFile(fetchImpl, url, { limit, timeout = 12000, signal,
  publicNodes = false, directFetch, sha256, verify, authenticated = false, crypto = globalThis.crypto, allowRanges = true, adaptive, edge, preferEdge, edgeLabel, context = fetchImpl } = {}) {
  const file = rawFile(url);
  if (!file || !Number.isSafeInteger(limit) || limit < 1 || !Number.isFinite(timeout) || timeout <= 0)
    throw Error('GitHub 下载参数无效');
  if (sha256 != null && !/^[a-f0-9]{64}$/i.test(sha256)) throw Error('SHA-256 格式无效');
  if (authenticated && typeof verify !== 'function') throw Error('下载缺少独立校验');
  const checked = async (bytes, response) => {
    if (sha256 && !await matchesGithubDigest(bytes, sha256.toLowerCase(), crypto)) throw Error('SHA-256 校验失败');
    return verify ? verify(bytes, response) : bytes;
  };
  const parts = { busy: false };
  const transports = directFetch && directFetch !== fetchImpl ? [fetchImpl, directFetch] : [fetchImpl];
  const jobs = (address, accept, validate, split, max = limit, budget = timeout, headerTimeout = budget) =>
    transports.map(transport => parent => attempt(parent, budget, (local, stop) => readFile(transport, address, accept, {
      limit: max, validate, parts: allowRanges && split && parts, budget, headerTimeout, stop, signal: local })));
  const run = tasks => firstVerified(tasks, signal, Math.min(timeout >= 60000 ? (limit > 8 * 1024 * 1024 ? 3500 : 1200) : 280,
    Math.max(1, timeout / (tasks.length + 2))));
  const failures = [];
  const trusted = !!(sha256 || authenticated);
  if (!(typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__) && publicNodes && trusted && adaptive && !directFetch) {
    const safeEdge = edge && url.startsWith(policy.root + 'plugins/packages/') &&
      edge === 'https://update.3gs.xyz/' + file.file ? edge : undefined;
    return queued(signal, () => adaptiveRead(fetchImpl, file, checked, limit, timeout, signal, adaptive, safeEdge, preferEdge, edgeLabel, context));
  }
  if (publicNodes) {
    let proof;
    if (!trusted && typeof crypto?.subtle?.digest === 'function') {
      try {
        proof = await run(jobs(file.contents, 'application/vnd.github.object+json', async (data, response) => {
          const blob = await blobProof(data, file.file, limit, crypto.subtle);
          blob.response = response;
          if (blob.content) blob.result = await checked(blob.content, response);
          return blob;
        }, false, 2 * 1024 * 1024, Math.min(timeout, 3500)));
        if (proof.content) return proof.result;
      } catch (error) { failures.push(error.message); }
    }
    // A stale API descriptor may bind mirrors, never a fresh official read.
    const mirror = async bytes => { if (proof) await proof.verify(bytes); return checked(bytes, proof?.response); };
    const routes = jobs(file.contents, rawAccept, checked, trusted, limit, timeout, Math.min(timeout, 3000));
    if (proof || trusted) {
      for (const address of [...file.cdns, ...file.proxies])
        routes.push(...jobs(address, null, mirror, true, limit, timeout, Math.min(timeout, 3000)));
    }
    // Raw has an independent full timeout. A downloading node can still win
    // after Raw starts, and a failure advances immediately to the next job.
    routes.push(...jobs(url, null, checked, trusted));
    try { return await run(routes); }
    catch (error) {
      if (signal?.aborted || !failures.length) throw error;
      throw Error('下载失败（' + [...new Set([...failures, error.message])].join('、') + '）');
    }
  }
  return run(jobs(url, null, checked, trusted));
}
