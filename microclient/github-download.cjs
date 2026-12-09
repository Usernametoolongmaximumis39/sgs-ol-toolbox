'use strict';

const { createHash } = require('crypto');
const { networkInterfaces } = require('os');
const repo = 'Usernametoolongmaximumis39/sgs-ol-toolbox';
const syncRepo = repo + '-sync-server';
const raw = 'https://raw.githubusercontent.com/' + repo + '/';
const mirror = 'https://dl.3gs.xyz/';
const api = 'https://api.github.com/repos/';
const component = new RegExp('^https://github\\.com/' + syncRepo + '/releases/download/v\\d+\\.\\d+\\.\\d+/sgs-ol-toolbox-sync-server\\.tar\\.gz$');
const publicFile = /^(?:release\.json|(?:full|lite)\/toolbox\.(?:user|meta)\.js|microclient\/(?:update\.json|runtime-update\.json|toolbox\.js|runtime-(?:host|preload)\.cjs)|plugins\/(?:catalog\.json|packages\/[a-z][a-z0-9._-]*\/[\w.+-]+\.json)|card-art\/[a-z][a-z0-9._-]*\/[\w.+-]+\/[\w.-]+\.(?:atlas|png|webp)|audio\/audio-schemes\/\d+\.\d+\.\d+\/[a-z0-9-]+\.mp3)$/;

// Only anonymous reads from the project's published distribution. Never accept an alternate URL from IPC.
const proxies = (url, redirects, asset = false) => ['ghfast.top', 'gh-proxy.com'].map(host =>
  ({ url: 'https://' + host + '/' + url, redirects, asset }));
function routes(url, { sha256, assetId, probe } = {}) {
  if (typeof url !== 'string' || /[\r\n]|\/\.{1,2}(?:\/|$)/.test(url)) return null;
  if (url === api + syncRepo + '/releases/latest') return { url, tiers: [] };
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
  if (url.startsWith(mirror) && publicFile.test(url.slice(mirror.length))) return { url, tiers: [] };
  if (!url.startsWith(raw)) return null;
  const match = /^(main|[a-f0-9]{40})\/(.+)$/.exec(url.slice(raw.length));
  if (!match) return null;
  const [, ref, file] = match;
  const relative = ref !== 'main' && file.startsWith('standalone/audio-schemes/audio/')
    ? file.slice('standalone/audio-schemes/'.length) : file;
  if (!publicFile.test(relative)) return null;
  const contents = { url: api + repo + '/contents/' + file + '?ref=' + ref, accept: 'application/vnd.github.raw+json' };
  const projectMirror = { url: mirror + relative };
  const cdnHosts = ['fastly.jsdelivr.net', 'gcore.jsdelivr.net'];
  const cdnPath = '/gh/' + repo + '@' + ref + '/' + file;
  const redirects = [url, ...[...cdnHosts, 'cdn.jsdelivr.net'].map(host => 'https://' + host + cdnPath)];
  const cdns = cdnHosts.map(host => ({ url: 'https://' + host + cdnPath, redirects }));
  const accelerators = proxies(url, redirects);
  if (sha256) return { url, tiers: [[projectMirror], [contents, ...cdns], accelerators] };
  const tiers = [[contents]];
  if (ref === 'main') tiers.push([projectMirror]);
  // Without a supplied digest, anchor CDN bytes to this exact path/ref on GitHub.
  // Enqueue them only after the official descriptor yields a valid Git blob ID.
  tiers.push([{ url: contents.url, accept: 'application/vnd.github.object+json', file, followups: [cdns, accelerators] }]);
  return { url, tiers };
}

function allowedAssetRedirect(value) {
  try {
    const u = new URL(value);
    return !u.username && !u.password && !u.port && u.protocol === 'https:' &&
      ['objects.githubusercontent.com', 'release-assets.githubusercontent.com'].includes(u.hostname);
  } catch (_) { return false; }
}

// TUNs can report DIRECT to Chromium. Interface names are only a conservative hint;
// all traffic still follows the normal OS routes even for unrecognised adapters.
function hasTunnel(interfaces) {
  return Object.entries(interfaces()).some(([name, addresses]) =>
    /vpn|wireguard|wintun|(?:^|[\s_-])(?:tun|tap)(?:\d|[\s_-]|$)|utun\d|tailscale|zerotier|clash|mihomo|sing-box|netch|加速器|雷神|迅游|奇游|网易uu/i.test(name) &&
    addresses?.some(address => !address.internal));
}

const TOO_LARGE = 'ERR_DOWNLOAD_LIMIT';
function statusError(label, statusCode) {
  return Object.assign(new Error(label + '服务器返回 ' + statusCode), { statusCode });
}
function protectedFailure(error) {
  return [401, 403, 404, 407, 429].includes(error?.statusCode) || error?.code === TOO_LARGE;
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
function readResponse(net, session, route, { limit, label, probe, range, onHeaders, onProgress }, requests, complete) {
  let req, ended = false, redirects = 0, currentUrl = route.url;
  function stop(abort) {
    ended = true;
    requests.delete(cancel);
    if (abort && req) req.abort();
  }
  function cancel() { if (!ended) stop(true); }
  function done(error, bytes) {
    if (ended) return;
    if (error && (currentUrl.startsWith(api) || currentUrl.startsWith(raw) || component.test(currentUrl) || allowedAssetRedirect(currentUrl)))
      error.fromGithub = true;
    stop(!!error || probe);
    complete(error, bytes);
  }
  function oversized() { return Object.assign(new Error(label + '文件过大'), { code: TOO_LARGE }); }
  try {
    req = net.request({ url: route.url, method: 'GET', session: session.defaultSession,
      useSessionCookies: false, redirect: 'manual' });
    requests.add(cancel);
    req.setHeader('User-Agent', 'SGS-Toolbox-Microclient');
    if (route.url.startsWith(mirror)) {
      req.setHeader('Origin', 'https://web.sanguosha.com');
      req.setHeader('Sec-Fetch-Mode', 'cors');
      req.setHeader('Sec-Fetch-Dest', 'empty');
    }
    if (route.accept) req.setHeader('Accept', route.accept);
    if (range) {
      req.setHeader('Range', 'bytes=' + range.first + '-' + range.last);
      if (range.validator) req.setHeader('If-Range', range.validator);
    } else if (probe) req.setHeader('Range', 'bytes=0-0');
    req.on('redirect', (_status, method, dest) => {
      if (ended) return;
      const allowed = (route.asset && allowedAssetRedirect(dest)) || route.redirects?.includes(dest);
      if (method === 'GET' && ++redirects <= 3 && allowed) { currentUrl = dest; req.followRedirect(); }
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
      if (range ? status !== 206 : status !== 200 && !(probe && status === 206)) return done(statusError(label, status));
      if (probe) return done(null);
      const sizeHeader = header(res, 'content-length'), size = sizeHeader ? Number(sizeHeader) : null;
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

function createGithubDownloads({ net, session, enabled, env = process.env, interfaces = networkInterfaces,
  delay = 1200, tierDelay = Math.max(100, 2 * delay), rangeThreshold = 1024 * 1024 }) {
  const active = new Set();
  function start(url, limit, { timeoutMs = 20000, label = 'GitHub', probe, onProgress, sha256, assetId } = {}) {
    const primary = routes(url, { sha256, assetId, probe });
    if (!primary) throw new Error('不支持的工具箱下载地址');
    if (sha256 != null && !/^[a-f0-9]{64}$/.test(sha256)) throw new Error(label + '摘要格式无效');
    const { tiers } = primary;
    const attempts = new Set(), direct = new Map();
    let settled = false, disabled = false, checking = false, next = 0, running = 0, primaryError;
    let resolve, reject, deadline, timer, splitOwner, progressGeneration = 0;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    const expected = sha256 ? { sha256 } : null;
    function finish(error, bytes) {
      if (settled) return;
      settled = true;
      clearTimeout(deadline); clearTimeout(timer); active.delete(disable);
      for (const attempt of attempts) attempt.cancel();
      error ? reject(error) : resolve(bytes);
    }
    function disable() {
      disabled = true;
      clearTimeout(timer);
      for (const attempt of attempts) {
        if (attempt.backup) attempt.cancel();
        else attempt.stopSplit();
      }
      if (primaryError) finish(primaryError);
    }
    function available() {
      return !disabled && !settled && enabled() &&
        !Object.keys(env).some(key => /^(?:https?|all)_proxy$/i.test(key) && env[key]) && !hasTunnel(interfaces);
    }
    function directPolicy(dest) {
      if (!direct.has(dest)) direct.set(dest, Promise.resolve(session.defaultSession.resolveProxy(dest)));
      return direct.get(dest);
    }
    function schedule(ms) {
      clearTimeout(timer);
      if (!disabled && !settled && next < tiers.length) timer = setTimeout(advance, ms);
    }
    async function advance() {
      if (settled || disabled || checking) return;
      clearTimeout(timer);
      if (next === tiers.length) {
        if (!running && primaryError) finish(primaryError);
        return;
      }
      const generation = progressGeneration, tier = tiers[next];
      checking = true;
      try {
        if (!available()) return disable();
        const policies = await Promise.all([url, ...tier.map(route => route.url)].map(directPolicy));
        if (settled || disabled) return;
        if (!policies.every(value => value === 'DIRECT') || !available()) return disable();
      } catch (_) { return disable(); }
      finally { checking = false; }
      if (!primaryError && progressGeneration !== generation) return schedule(tierDelay);
      next++;
      running += tier.length;
      let remaining = tier.length;
      for (const route of tier) {
        if (settled) break;
        fetchRoute(route, true, (error, bytes) => {
          running--; remaining--;
          // Preserve the original first-tier check after a primary 404 or size
          // rejection, but never return cached bytes over that authoritative error.
          if (protectedFailure(primaryError)) return finish(primaryError);
          if (!error && route.followups) {
            try {
              const verified = officialDescriptor(route, bytes, limit);
              if (verified.content) return finish(null, probe ? undefined : verified.content);
              for (const group of route.followups) tiers.push(group.map(candidate => ({ ...candidate, proof: verified.proof })));
              return void advance();
            } catch (invalid) { error = invalid; }
          }
          if (error && (error.fromGithub || route.followups) && protectedFailure(error)) return finish(error);
          if (!error) return finish(null, bytes);
          if (!remaining) void advance();
        });
      }
      if (settled || disabled) return;
      if (protectedFailure(primaryError)) timer = setTimeout(() => finish(primaryError), Math.min(tierDelay, 250));
      else schedule(tierDelay);
    }

    function fetchRoute(route, backup, complete) {
      const streams = new Set(), fragments = new Set();
      const proof = route.proof || expected;
      let closed = false, fallback, stall, split = false, reported = 0;
      const attempt = { backup, cancel, stopSplit };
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
      function end(error, bytes) {
        if (closed) return;
        cancel();
        complete(error, bytes);
      }
      function report(length, size) {
        if (!backup && length > reported) {
          reported = length;
          progressGeneration++;
          schedule(tierDelay);
          onProgress?.(length, size);
        }
      }
      async function maybeSplit(res, size) {
        if (route.followups || splitOwner || !Number.isSafeInteger(size) || size < rangeThreshold || size < 4 ||
            header(res, 'accept-ranges').toLowerCase() !== 'bytes') return;
        try {
          if (!available() || await directPolicy(route.url) !== 'DIRECT' || !available() || closed || splitOwner) return;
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
        const chunks = new Array(4), lengths = [0, 0, 0, 0];
        let remaining = chunks.length;
        function resetStall() {
          clearTimeout(stall);
          stall = setTimeout(stopSplit, Math.max(10, Math.min(5000, timeoutMs / 3)));
        }
        resetStall();
        for (let i = 0; i < chunks.length && split; i++) {
          const range = { first: Math.floor(i * size / 4), last: Math.floor((i + 1) * size / 4) - 1, total: size, validator, etag };
          readResponse(net, session, route, { label, limit: range.last - range.first + 1, range,
            onProgress(length) {
              lengths[i] = length; resetStall();
              report(lengths.reduce((a, b) => a + b, 0), size);
            }
          }, fragments, (error, bytes) => {
            if (!split || closed) return;
            if (error) {
              if ([401, 403, 404, 407, 429].includes(error.statusCode) && (route === primary || error.fromGithub))
                return end(error);
              return stopSplit();
            }
            chunks[i] = bytes;
            if (--remaining) return;
            const full = Buffer.concat(chunks, size);
            if (verifiedBytes(full, proof)) end(null, full);
            else stopSplit();
          });
        }
      }
      // The contents response may include base64 for up to 1 MiB of data.
      const responseLimit = route.followups ? 2 * 1024 * 1024 : limit;
      readResponse(net, session, route, { label, limit: responseLimit, probe: probe && !route.followups, onHeaders: maybeSplit, onProgress: report },
        streams, (error, bytes) => {
          if (!error && !probe && !verifiedBytes(bytes, proof)) error = new Error(label + '摘要校验失败');
          end(error, bytes);
        });
    }
    active.add(disable);
    deadline = setTimeout(() => finish(primaryError || Object.assign(new Error(label + '下载超时'), { code: 'ETIMEDOUT' })), timeoutMs);
    schedule(delay);
    fetchRoute(primary, false, (error, bytes) => {
      if (!error) return finish(null, bytes);
      primaryError = error;
      if (disabled || !tiers.length || [401, 403, 407, 429].includes(error.statusCode) ||
          (protectedFailure(error) && next > 0)) return finish(error);
      if (!next || !running) void advance();
    });
    return { promise, cancel: () => finish(new Error(label + '下载已取消')) };
  }
  return { start, supports: url => !!routes(url), disable: () => { for (const stop of active) stop(); } };
}

module.exports = { createGithubDownloads };
