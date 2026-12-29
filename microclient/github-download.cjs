'use strict';

const { createHash } = require('crypto');
const { policy, rawFile, proxyUrls, cardAsset, audioAsset, olSkinAsset, goldenAsset, retiredHost, isRetiredDownload } = require('../src/shared/github-routes.cjs');
const repo = new URL(policy.root).pathname.split('/').slice(1, 3).join('/');
const syncRepo = repo + '-sync-server';
const api = 'https://api.github.com/repos/';
const component = new RegExp('^https://github\\.com/' + syncRepo + '/releases/download/v\\d+\\.\\d+\\.\\d+/sgs-ol-toolbox-sync-server\\.tar\\.gz$');
const publicFile = /^(?:release\.json|(?:full|lite)\/toolbox\.(?:user|meta)\.js|microclient\/(?:update\.json|runtime-update\.json|toolbox\.js|runtime-(?:host|preload)\.cjs)|plugins\/(?:catalog\.json|packages\/[a-z][a-z0-9._-]*\/[\w.+-]+\.json))$/;

// Previous scripts may still call fetch directly on a cache miss. Limit the
// network guard to game partitions. Shell views have their own deny-all rule.
const guarded = new WeakSet();
function protectGameSession(ses) {
  if (!ses?.webRequest?.onBeforeRequest || guarded.has(ses)) return;
  const urls = ['*://' + retiredHost + '/*', '*://' + retiredHost + './*'];
  ses.webRequest.onBeforeRequest({ urls }, (_request, reply) => reply({ cancel: true }));
  guarded.add(ses);
}

// Only anonymous reads from the project's published distribution. Never accept an alternate URL from IPC.
const proxies = (url, redirects, asset = false) => proxyUrls(url).map(address =>
  ({ url: address, redirects, asset }));
function routes(url, { sha256, assetId, probe, authenticated } = {}) {
  if (typeof url !== 'string' || /[\r\n]|\/\.{1,2}(?:\/|$)/.test(url)) return null;
  // The private sync worker's pinned Node executable is public, but is not
  // hosted by GitHub. Its alternate path stays on the same official origin.
  if (/^https:\/\/nodejs\.org\/dist\/v\d+\.\d+\.\d+\/win-(?:x64|arm64)\/node\.exe$/.test(url)) {
    return { url, runtime: true, tiers: [[{ url: url.replace('/dist/', '/download/release/'), redirects: [url] }]] };
  }
  if (url === api + syncRepo + '/releases/latest') return { url, tiers: [[{
    url: api + syncRepo + '/releases?per_page=5', accept: 'application/vnd.github+json', releaseList: true
  }]] };
  if (component.test(url)) {
    const alt = Number.isSafeInteger(assetId) && assetId > 0
      ? { url: api + syncRepo + '/releases/assets/' + assetId, accept: 'application/octet-stream', asset: true } : null;
    const tiers = alt ? [[alt]] : [];
    const accelerators = proxies(url, [url], true);
    if (sha256 || probe) tiers.push(accelerators);
    else {
      const tag = url.split('/').slice(-2)[0];
      const descriptor = api + syncRepo + (alt ? '/releases/assets/' + assetId : '/releases/tags/' + tag);
      tiers.push([{ url: descriptor, accept: 'application/vnd.github+json', assetFor: url, followups: [accelerators] }]);
    }
    return { url, asset: true, tiers };
  }
  const source = rawFile(url);
  const golden = goldenAsset(url) && /^[a-f0-9]{64}$/.test(sha256);
  if (!golden && (source?.repository !== repo || !(url.startsWith(policy.root) || /^[a-f0-9]{40}$/.test(source.ref)))) return null;
  const file = source.file;
  const relative = !url.startsWith(policy.root) && file.startsWith('standalone/audio-schemes/')
    ? file.slice('standalone/audio-schemes/'.length) : file;
  const skinAsset = /^[a-f0-9]{64}$/.test(sha256) && olSkinAsset(url);
  if (!publicFile.test(relative) && !cardAsset.test(relative) && !audioAsset.test(relative) && !skinAsset && !golden) return null;
  const contents = { url: source.contents, accept: 'application/vnd.github.raw+json' };
  const redirects = [url, ...source.cdns];
  const cdns = source.cdns.map(address => ({ url: address, redirects }));
  const accelerators = proxies(url, redirects);
  if (sha256 || authenticated && file.startsWith('plugins/packages/')) {
    return { url, tiers: [[contents, ...cdns], accelerators] };
  }
  const tiers = [[contents], [{ url: contents.url, accept: 'application/vnd.github.object+json', file, followups: [cdns, accelerators] }]];
  return { url, tiers };
}

function allowedAssetRedirect(value) {
  try {
    const u = new URL(value);
    return !u.username && !u.password && !u.port && u.protocol === 'https:' &&
      ['objects.githubusercontent.com', 'release-assets.githubusercontent.com'].includes(u.hostname);
  } catch (_) { return false; }
}

// A VPN can still carry a direct request. Never change OS routing or the
// session used by game windows. Only anonymous requests get a second path.
const TOO_LARGE = 'ERR_DOWNLOAD_LIMIT';
function statusError(label, statusCode) {
  return Object.assign(new Error(label + '服务器返回 ' + statusCode), { statusCode });
}
function verifiedBytes(bytes, proof) {
  if (!proof) return true;
  if (proof.size !== undefined && bytes.length !== proof.size) return false;
  if (proof.sha256) return createHash('sha256').update(bytes).digest('hex') === proof.sha256;
  return createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex') === proof.blob;
}

function officialDescriptor(route, bytes, limit) {
  const object = JSON.parse(bytes.toString('utf8'));
  let proof;
  if (route.file && object.type === 'file' && object.path === route.file && /^[a-f0-9]{40}$/.test(object.sha)) {
    proof = { blob: object.sha, size: object.size };
  } else if (route.assetFor) {
    const asset = (Array.isArray(object.assets) ? object.assets : [object]).find(a => a?.browser_download_url === route.assetFor);
    if (asset && /^sha256:[a-f0-9]{64}$/.test(asset.digest)) proof = { sha256: asset.digest.slice(7), size: asset.size };
  }
  if (!proof || !Number.isSafeInteger(proof.size) || proof.size < 0) throw Error('GitHub 文件摘要清单无效');
  if (proof.size > limit) throw Object.assign(Error('GitHub 文件过大'), { code: TOO_LARGE });
  if (route.file && object.encoding === 'base64' && typeof object.content === 'string') {
    const content = Buffer.from(object.content, 'base64');
    if (!verifiedBytes(content, proof)) throw Error('GitHub 文件摘要校验失败');
    return { content };
  }
  return { proof };
}

function header(res, key) { return String(res.headers[key] || '').trim(); }

// The full stream and every fragment share the redirect, size and cancellation checks.
function readResponse(net, connection, route, { limit, label, probe, range, onHeaders, onProgress }, requests, complete) {
  let req, ended = false, redirects = 0;
  function stop(abort) {
    ended = true;
    requests.delete(cancel);
    if (abort && req) req.abort();
  }
  function cancel() { if (!ended) stop(true); }
  function done(error, bytes) {
    if (ended) return;
    stop(!!error || probe);
    complete(error, bytes);
  }
  function oversized() { return Object.assign(new Error(label + '文件过大'), { code: TOO_LARGE }); }
  try {
    req = net.request({ url: route.url, method: 'GET', session: connection.session,
      useSessionCookies: false, redirect: 'manual' });
    if (connection.proxy?.username) req.on('login', (info, callback) => {
      const proxy = connection.proxy;
      if (info.isProxy && info.host === proxy.hostname) callback(decodeURIComponent(proxy.username), decodeURIComponent(proxy.password));
      else callback();
    });
    requests.add(cancel);
    req.setHeader('User-Agent', 'SGS-Toolbox-Microclient');
    if (route.accept) req.setHeader('Accept', route.accept);
    if (range) {
      req.setHeader('Range', 'bytes=' + range.first + '-' + range.last);
      if (range.validator) req.setHeader('If-Range', range.validator);
    } else if (probe) req.setHeader('Range', 'bytes=0-0');
    req.on('redirect', (_status, method, dest) => {
      if (ended) return;
      const allowed = (route.asset && allowedAssetRedirect(dest)) || route.redirects?.includes(dest);
      if (method === 'GET' && ++redirects <= 3 && allowed) req.followRedirect();
      else done(new Error(label + '下载地址跳转异常'));
    });
    req.on('error', error => done(error));
    // Electron closes the writable request after end(), before it has a response.
    req.on('response', res => {
      res.on('error', error => done(error));
      if (ended) return;
      res.on('aborted', () => done(new Error(label + '下载中断')));
      res.on('close', () => done(new Error(label + '下载中断')));
      const status = res.statusCode;
      if (range ? status !== 206 : status !== 200 && !(probe && status === 206)) {
        const error = statusError(label, status);
        if (status === 403 || status === 429) {
          error.retryAt = Math.max(Date.now() + Math.max(60, Number(header(res, 'retry-after')) || 0) * 1000,
            header(res, 'x-ratelimit-remaining') === '0' ? Number(header(res, 'x-ratelimit-reset')) * 1000 || 0 : 0);
        }
        return done(error);
      }
      const sizeHeader = header(res, 'content-length'), size = sizeHeader ? Number(sizeHeader) : null;
      if (probe) {
        const type = header(res, 'content-type').toLowerCase();
        if (/^(?:text\/|application\/(?:json|xml))/.test(type) || size === 0 || size > limit)
          return done(new Error(label + '探测返回了无效文件'));
        return done(null);
      }
      const encoding = header(res, 'content-encoding').toLowerCase();
      const identity = !encoding || encoding === 'identity';
      const expected = range ? range.last - range.first + 1 : identity ? size : null;
      const actualValidator = range?.validator ? header(res, range.etag ? 'etag' : 'last-modified') : null;
      if (range && (!identity || (actualValidator && range.validator !== actualValidator) ||
          header(res, 'content-range') !== 'bytes ' + range.first + '-' + range.last + '/' + range.total ||
          (size !== null && size !== expected))) return done(new Error(label + '分段响应范围不符'));
      if (size > limit) return done(oversized());
      const chunks = [];
      let length = 0;
      res.on('data', chunk => {
        if (ended) return;
        length += chunk.length;
        if (length > limit) return done(oversized());
        if (expected !== null && length > expected) return done(new Error(label + '下载长度不符'));
        chunks.push(chunk);
        onProgress?.(length, size);
      });
      res.on('end', () => {
        if (ended) return;
        if (expected !== null && length !== expected) return done(new Error(label + '下载中断'));
        done(null, Buffer.concat(chunks, length));
      });
      if (identity) onHeaders?.(res, size);
    });
    req.end();
  } catch (error) { done(error); }
}

function createGithubDownloads({ net, session, enabled, adaptive = false, edgeOrigin, env = process.env,
  delay = 260, tierDelay = Math.max(100, 2 * delay), rangeThreshold = policy.rangeThreshold }) {
  const active = new Set(), proxySessions = new Map();
  let apiRetry = 0;
  function getEnv(key) {
    return String(env[Object.keys(env).find(name => name.toUpperCase() === key)] || '').trim();
  }
  function environmentProxy(url) {
    const host = new URL(url).hostname;
    if (getEnv('NO_PROXY').split(',').some(item => {
      const name = item.trim().toLowerCase().replace(/^\./, '').replace(/:443$/, '');
      return name === '*' || name === host || (name && host.endsWith('.' + name));
    })) return '';
    return getEnv('HTTPS_PROXY') || getEnv('ALL_PROXY') || getEnv('HTTP_PROXY');
  }
  function separateSession(rule) {
    if (!proxySessions.has(rule)) {
      const partition = 'sgs-github-' + createHash('sha256').update(rule).digest('hex');
      const isolated = session.fromPartition(partition, { cache: false });
      const ready = isolated.setProxy(rule === 'direct' ? { mode: 'direct' } :
        { mode: 'fixed_servers', proxyRules: rule }).then(() => isolated);
      proxySessions.set(rule, ready);
      ready.catch(() => proxySessions.delete(rule));
    }
    return proxySessions.get(rule);
  }
  async function connection(mode, url) {
    if (mode === 'system') return { session: session.defaultSession };
    if (mode === 'direct') return { session: await separateSession('direct') };
    const setting = environmentProxy(url);
    const proxy = new URL(setting.includes('://') ? setting : 'http://' + setting);
    if (!/^(?:https?|socks4|socks5h?|socks):$/.test(proxy.protocol)) throw Error('当前 GitHub 代理类型不受支持');
    const rule = proxy.protocol.replace(/^socks(?:5h)?:$/, 'socks5:') + '//' + proxy.host;
    return { session: await separateSession(rule), proxy };
  }

  function start(url, limit, { timeoutMs = 20000, label = 'GitHub', probe, onProgress, sha256, assetId,
    validate, authenticated = false } = {}) {
    const primary = routes(url, { sha256, assetId, probe, authenticated });
    if (!primary) throw new Error('不支持的工具箱下载地址');
    if (primary.runtime && (!sha256 || probe)) throw new Error('运行组件缺少固定摘要');
    if (sha256 != null && !/^[a-f0-9]{64}$/.test(sha256)) throw new Error(label + '摘要格式无效');
    if (authenticated && typeof validate !== 'function') throw new Error('缺少插件目录校验');
    const { tiers } = primary;
    const bounded = adaptive && !probe && !!rawFile(url);
    const edgePath = url.startsWith(policy.root) && url.slice(policy.root.length);
    const metadata = edgePath && /^(?:plugins\/catalog|microclient\/(?:runtime-)?update)[.]json$/.test(edgePath);
    let edgeTimer, edgeBytes;
    if (bounded && (sha256 || authenticated) && tiers[0]?.[0]?.url.startsWith('https://api.github.com/')) {
      tiers.push([tiers[0].shift()]);
    }
    if (bounded && edgeOrigin === 'https://update.3gs.xyz' && edgePath && publicFile.test(edgePath) &&
        (sha256 || authenticated || metadata && validate)) {
      tiers.unshift([{ url: edgeOrigin + '/' + edgePath, metadata }]);
    }
    const queue = [];
    let busy = 0, pumpTimer;
    function pump() {
      clearTimeout(pumpTimer);
      if (settled || disabled || final || !queue.length) return;
      const now = Date.now();
      for (const job of attempts) {
        if (now - job.last > 3000 && job.backup) job.expire();
      }
      if (busy < (primaryError ? 2 : 1) &&
          ![...attempts].some(a => a.receiving && now - a.last < 1200 &&
            (now - a.started < 1500 || a.bytes * 1000 >= (now - a.started) * 98304))) {
        const run = queue.shift();
        if (run) { busy++; run(); }
      }
      if (queue.length && !settled && !final && !disabled) pumpTimer = setTimeout(pump, 200);
    }
    const attempts = new Set(), plans = new Map();
    const expected = sha256 ? { sha256 } : null;
    let settled = false, disabled = !enabled(), next = 0, pending = 0, final = false;
    let resolve, reject, deadline, timer, reserve, splitOwner, primaryError, originProof, highWater = 0;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });

    // Resolve PAC per destination. A stalled resolver must not consume the
    // original request's deadline or block an independent direct connection.
    function plan(dest) {
      if (!plans.has(dest)) plans.set(dest, (async () => {
        let timeout, system;
        try {
          system = await Promise.race([session.defaultSession.resolveProxy(dest),
            new Promise(resolve => { timeout = setTimeout(resolve, Math.min(400, timeoutMs / 10)); })]);
        } catch (_) { /* Chromium can still apply its own default policy. */ }
        finally { clearTimeout(timeout); }
        const envProxy = environmentProxy(dest);
        if (system === 'DIRECT') return envProxy ? ['environment', 'direct'] : ['system'];
        return envProxy ? ['system', 'environment', 'direct'] : ['system', 'direct'];
      })());
      return plans.get(dest);
    }
    function finish(error, bytes) {
      if (settled) return;
      settled = true;
      clearTimeout(deadline); clearTimeout(edgeTimer); clearTimeout(pumpTimer); clearTimeout(timer); clearTimeout(reserve); active.delete(disable);
      for (const attempt of attempts) attempt.cancel();
      error ? reject(error) : resolve(bytes);
    }
    function disable() {
      disabled = true;
      clearTimeout(edgeTimer); clearTimeout(pumpTimer); clearTimeout(timer); clearTimeout(reserve);
      for (const attempt of attempts) {
        if (attempt.backup) attempt.cancel();
        else attempt.stopSplit();
      }
      if (primaryError) finish(primaryError);
    }
    function schedule(ms) {
      clearTimeout(timer);
      if (!disabled && !settled && !final && next < tiers.length)
        timer = setTimeout(advance, Math.min(ms, Math.max(1, timeoutMs / 8)));
    }
    function launch(route, mode, backup, done) {
      if (bounded && backup && route.url.startsWith('https://api.github.com/') && Date.now() < apiRetry)
        return void queueMicrotask(() => done(Error('GitHub API rate limit')));
      const startWith = selected => {
        if (!settled && (!backup || !disabled && !final)) fetchRoute(route, selected, backup, done);
      };
      if (mode === 'system') startWith({ session: session.defaultSession });
      else connection(mode, route.url).then(startWith, () => done(new Error('GitHub 线路暂不可用')));
    }
    async function advance() {
      if (settled || disabled || final || next >= tiers.length) return;
      if (!enabled()) return disable();
      if (bounded && [...attempts].some(a => a.receiving && Date.now() - a.last < 1200 &&
          (Date.now() - a.started < 1500 || a.bytes * 1000 >= (Date.now() - a.started) * 98304))) {
        schedule(300);
        return;
      }
      clearTimeout(timer);
      const index = next++;
      const group = index === 0 ? [primary, ...tiers[index]] : tiers[index];
      pending++;
      const choices = await Promise.all(group.map(route => plan(route.url)));
      pending--;
      if (settled || disabled || final) return;
      const requests = [];
      group.forEach((route, i) => {
        const modes = route === primary ? choices[i].slice(1) : choices[i];
        for (const mode of modes) requests.push({ route, mode });
      });
      let remaining = requests.length;
      pending += remaining;
      schedule(tierDelay);
      for (const { route, mode } of requests) {
        if (settled || disabled) break;
        const run = () => launch(route, mode, true, (error, bytes) => {
          if (bounded) busy--;
          pending--; remaining--;
          if (settled || disabled) return;
          if (!error && route.followups) {
            try {
              const verified = officialDescriptor(route, bytes, limit);
              if (verified.content) {
                if (!probe) validate?.(verified.content);
                return finish(null, probe ? undefined : verified.content);
              }
              if (!originProof && !final) {
                originProof = verified.proof;
                for (const group of route.followups) tiers.push(group.map(item => ({ ...item, proof: originProof })));
                return void advance();
              }
            } catch (_) { /* Invalid or oversized proof: continue with the other routes. */ }
          } else if (!error && route.metadata && !primaryError) {
            // Give the authoritative request a bounded opportunity to supersede a stale edge.
            edgeBytes = bytes;
            if (!edgeTimer) edgeTimer = setTimeout(() => {
              if (!disabled && enabled()) finish(null, bytes);
            }, Math.min(1600, timeoutMs / 4));
            return;
          } else if (!error) return finish(null, bytes);
          if (final) {
            if (primaryError && !attempts.size) finish(primaryError);
          } else if (!remaining && next === index + 1 && next < tiers.length) void advance();
          else if (!pending && primaryError && next === tiers.length) returnToOrigin();
        });
        if (bounded) queue.push(run); else run();
      }
      if (bounded) pump();
    }
    function returnToOrigin() {
      if (settled || disabled || final) return;
      final = true;
      clearTimeout(timer);
      // Keep streams already returning bytes. If the first Raw request failed,
      // start a fresh request using its normal network settings and proof.
      for (const attempt of attempts) if (attempt.backup && !attempt.receiving) attempt.cancel();
      if (primaryError) {
        if (bounded && attempts.size > 1) {
          const slowest = [...attempts].sort((a, b) => a.last - b.last || a.bytes - b.bytes)[0];
          slowest.cancel();
        }
        primaryError = null;
        fromOrigin();
      }
    }

    function fetchRoute(route, connection, backup, complete) {
      const streams = new Set(), fragments = new Set();
      const proof = route.proof || expected;
      let closed = false, fallback, stall, split = false;
      const attempt = { backup, cancel, stopSplit, receiving: false, started: Date.now(), last: Date.now(),
        expire: () => end(Error('线路停滞')) };
      attempts.add(attempt);
      function stopSplit() {
        split = false;
        if (splitOwner === attempt) splitOwner = null;
        clearTimeout(stall);
        for (const stop of fragments) stop();
        if (fallback && !closed) fallback.resume?.();
        fallback = null;
      }
      function cancel() {
        if (closed) return;
        closed = true;
        attempts.delete(attempt);
        stopSplit();
        for (const stop of streams) stop();
      }
      function end(error, bytes, validated = false) {
        if (closed) return;
        cancel();
        // A captive portal or a bad cache can return HTML with HTTP 200.
        // Check the payload before cancelling the other routes.
        if (!error && !probe && !route.followups && !validated) {
          try {
            if (route.releaseList) {
              const release = JSON.parse(bytes.toString('utf8')).find(item => item?.draft === false && item.prerelease === false);
              if (!release) throw Error('找不到 GitHub 正式版本');
              bytes = Buffer.from(JSON.stringify(release));
            }
            validate?.(bytes);
          } catch (invalid) { error = invalid; }
        }
        if (bounded && error?.retryAt && route.url.startsWith('https://api.github.com/'))
          apiRetry = Math.max(apiRetry, error.retryAt);
        complete(error, bytes);
      }
      function report(length, size) {
        if (length && !route.followups) {
          attempt.receiving = true; attempt.last = Date.now(); attempt.bytes = length;
        }
        if (!route.followups && length > highWater) {
          highWater = length;
          onProgress?.(length, size);
        }
      }
      async function maybeSplit(res, size) {
        if (bounded || goldenAsset(url) || route.followups || route.releaseList || splitOwner || !Number.isSafeInteger(size) || size < rangeThreshold || size < 4 ||
            header(res, 'accept-ranges').toLowerCase() !== 'bytes') return;
        try {
          if (disabled || !enabled() || connection.proxy ||
              connection.session === session.defaultSession && (await plan(route.url)).length > 1 ||
              closed || disabled || splitOwner) return;
        } catch (_) { return; }
        const tag = header(res, 'etag');
        const etag = /^"[^"]*"$/.test(tag) ? tag : null;
        const validator = etag || header(res, 'last-modified');
        // Without a digest or HTTP validator independent reads could mix two revisions.
        if (!proof && !validator) return;
        // A paused original GET supplies the single-stream fallback without
        // discarding bytes or restarting the download on a changing branch.
        splitOwner = attempt;
        split = true;
        fallback = res;
        res.pause?.();
        const chunks = new Array(policy.parts), lengths = new Array(policy.parts).fill(0);
        let remaining = chunks.length;
        function resetStall() {
          clearTimeout(stall);
          stall = setTimeout(stopSplit, Math.max(10, Math.min(5000, timeoutMs / 3)));
        }
        resetStall();
        for (let i = 0; i < chunks.length && split; i++) {
          const range = { first: Math.floor(i * size / chunks.length), last: Math.floor((i + 1) * size / chunks.length) - 1, total: size, validator, etag };
          readResponse(net, connection, route, { label, limit: range.last - range.first + 1, range,
            onProgress(length) {
              lengths[i] = length; resetStall();
              report(lengths.reduce((a, b) => a + b, 0), size);
            }
          }, fragments, (error, bytes) => {
            if (!split || closed) return;
            if (error) return stopSplit();
            chunks[i] = bytes;
            if (--remaining) return;
            const full = Buffer.concat(chunks, size);
            if (!verifiedBytes(full, proof)) return stopSplit();
            // A correct Content-Range is not proof of a valid package or
            // manifest. Keep the original stream until validation succeeds.
            try { validate?.(full); }
            catch (_) { return stopSplit(); }
            end(null, full, true);
          });
        }
      }
      // The contents response may include base64 for up to 1 MiB of data.
      const responseLimit = route.followups ? 2 * 1024 * 1024 : limit;
      readResponse(net, connection, route, { label, limit: responseLimit, probe: probe && !route.followups, onHeaders: maybeSplit, onProgress: report },
        streams, (error, bytes) => {
          if (!error && !probe && !verifiedBytes(bytes, proof)) error = new Error(label + '摘要校验失败');
          end(error, bytes);
        });
    }
    active.add(disable);
    deadline = setTimeout(() => finish(primaryError || Object.assign(new Error(label + '下载超时'), { code: 'ETIMEDOUT' })), timeoutMs);
    if (!disabled) reserve = setTimeout(returnToOrigin, Math.ceil(timeoutMs * 0.68));
    schedule(primary.runtime ? Math.max(3000, delay) : delay);
    function originDone(error, bytes) {
      if (!error) return finish(null, bytes);
      primaryError = error;
      if (disabled) return finish(error);
      if (edgeBytes && enabled()) return finish(null, edgeBytes);
      if (final) {
        if (!attempts.size) finish(error);
      } else if (next < tiers.length) void advance();
      else if (!pending) returnToOrigin();
    }
    function fromOrigin() {
      // A branch may advance while mirrors still serve an older revision.
      // Only immutable release assets keep the descriptor on the final GET.
      const route = originProof && primary.asset ? { ...primary, proof: originProof } : primary;
      if (environmentProxy(url)) plan(url).then(([mode]) => launch(route, mode, false, originDone));
      else launch(route, 'system', false, originDone);
    }
    fromOrigin();
    return { promise, cancel: () => finish(new Error(label + '下载已取消')) };
  }
  return { start, supports: (url, sha256) => !!routes(url, { sha256 }), disable: () => { for (const stop of active) stop(); } };
}

module.exports = { createGithubDownloads, root: policy.root, protectGameSession, isRetiredDownload };
