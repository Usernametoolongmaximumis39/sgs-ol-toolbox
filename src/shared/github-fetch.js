import routes from './github-routes.cjs';
import { contentSha256 } from './content-digest.js';

const { rawFile, policy } = routes;
const rawAccept = 'application/vnd.github.raw+json';
const decoder = new TextDecoder();

export async function matchesGithubDigest(bytes, digest, crypto = globalThis.crypto) {
  return await contentSha256(bytes, crypto) === digest;
}

async function bodyBytes(response, limit) {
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

async function readFile(fetchImpl, url, accept, { limit, validate, parts, signal, budget, headerTimeout, stop }) {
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
  return validate(await bodyBytes(response, limit), response);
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

// Callers supply an independent SHA-256 or validate the package against a
// trusted catalog. Metadata without either proof only accepts GitHub or its
// independently verified Git blob. The public nodes never supply the proof.
export async function downloadGithubFile(fetchImpl, url, { limit, timeout = 12000, signal,
  publicNodes = false, directFetch, sha256, verify, authenticated = false, crypto = globalThis.crypto, allowRanges = true } = {}) {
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
