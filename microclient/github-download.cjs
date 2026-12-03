'use strict';

const { createHash } = require('crypto');
const { networkInterfaces } = require('os');
const repo = 'Usernametoolongmaximumis39/sgs-ol-toolbox';
const syncRepo = repo + '-sync-server';
const raw = 'https://raw.githubusercontent.com/' + repo + '/';
const mirror = 'https://dl.3gs.xyz/';
const api = 'https://api.github.com/repos/';
const component = new RegExp('^https://github\\.com/' + syncRepo + '/releases/download/v\\d+\\.\\d+\\.\\d+/sgs-ol-toolbox-sync-server\\.tar\\.gz$');
const publicFile = /^(?:release\.json|microclient\/(?:update\.json|runtime-update\.json|toolbox\.js|runtime-(?:host|preload)\.cjs)|plugins\/(?:catalog\.json|packages\/[a-z][a-z0-9._-]*\/[\w.+-]+\.json)|card-art\/[a-z][a-z0-9._-]*\/[\w.+-]+\/[\w.-]+\.(?:atlas|png|webp)|audio\/audio-schemes\/\d+\.\d+\.\d+\/[a-z0-9-]+\.mp3)$/;

// Only anonymous reads from the project's published distribution. Never accept an alternate URL from IPC.
function routes(url, { sha256, assetId } = {}) {
  if (typeof url !== 'string' || /[\r\n]|\/\.{1,2}(?:\/|$)/.test(url)) return null;
  if (url === api + syncRepo + '/releases/latest') return { url };
  if (component.test(url)) {
    const alt = Number.isSafeInteger(assetId) && assetId > 0
      ? { url: api + syncRepo + '/releases/assets/' + assetId, accept: 'application/octet-stream', asset: true } : null;
    return { url, asset: true, alt };
  }
  if (url.startsWith(mirror) && publicFile.test(url.slice(mirror.length))) return { url };
  if (!url.startsWith(raw)) return null;
  const match = /^(main|[a-f0-9]{40})\/(.+)$/.exec(url.slice(raw.length));
  if (!match) return null;
  const [, ref, file] = match;
  const relative = ref !== 'main' && file.startsWith('standalone/audio-schemes/audio/')
    ? file.slice('standalone/audio-schemes/'.length) : file;
  if (!publicFile.test(relative)) return null;
  // A lagging mirror must never win a race with newer GitHub metadata.
  const alt = /^[a-f0-9]{64}$/.test(sha256 || '') ? { url: mirror + relative } :
    /^(?:release\.json|plugins\/|microclient\/(?:runtime-)?update\.json$)/.test(file)
      ? { url: api + repo + '/contents/' + file + '?ref=' + ref, accept: 'application/vnd.github.raw+json' } : null;
  return { url, alt };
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
function createGithubDownloads({ net, session, enabled, env = process.env, interfaces = networkInterfaces, delay = 1200 }) {
  const active = new Set();
  function start(url, limit, { timeoutMs = 20000, label = 'GitHub', probe, onProgress, sha256, assetId } = {}) {
    const primary = routes(url, { sha256, assetId });
    if (!primary) throw new Error('不支持的工具箱下载地址');
    const alt = primary.alt;
    const jobs = new Set();
    let settled = false, tried = false, altDone = false, primaryError, receivedPrimary = false, secondary;
    let resolve, reject, deadline, hedge;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    function finish(error, bytes) {
      if (settled) return;
      settled = true;
      clearTimeout(deadline); clearTimeout(hedge); active.delete(disable);
      for (const req of jobs) req.abort();
      error ? reject(error) : resolve(bytes);
    }
    function disable() {
      altDone = true;
      clearTimeout(hedge);
      if (secondary) { const req = secondary; secondary = null; jobs.delete(req); req.abort(); }
      if (primaryError) finish(primaryError);
    }
    async function tryAlternate() {
      if (tried || settled || altDone) return;
      tried = true;
      try {
        if (alt && enabled() && !Object.keys(env).some(key => /^(?:https?|all)_proxy$/i.test(key) && env[key]) && !hasTunnel(interfaces)) {
          const ses = session.defaultSession;
          const policies = await Promise.all([ses.resolveProxy(url), ses.resolveProxy(alt.url)]);
          if (policies.every(policy => policy === 'DIRECT') && !settled && !altDone && enabled() &&
              (!receivedPrimary || primaryError)) {
            request(alt, true);
            return;
          }
        }
      } catch (_) { /* Unknown/PAC errors leave the primary request untouched. */ }
      disable();
    }
    function request(route, backup) {
      let req, ended = false, redirects = 0;
      function done(error, bytes) {
        if (ended || settled || (backup && altDone)) return;
        ended = true;
        if (req) { jobs.delete(req); if (error || probe) req.abort(); }
        if (!error) { finish(null, bytes); return; }
        if (backup) { secondary = null; disable(); return; }
        primaryError = error;
        if (!alt || altDone || [401, 403, 407, 429].includes(error.statusCode)) finish(error);
        else void tryAlternate();
      }
      try {
        req = net.request({ url: route.url, method: 'GET', session: session.defaultSession,
          useSessionCookies: false, redirect: 'manual' });
        jobs.add(req);
        if (backup) secondary = req;
        req.setHeader('User-Agent', 'SGS-Toolbox-Microclient');
        // The project's mirror serves the game's anonymous file reads. Use its existing
        // client contract (also used by verify-public-artifacts.py) only at this origin.
        if (route.url.startsWith(mirror)) {
          req.setHeader('Origin', 'https://web.sanguosha.com');
          req.setHeader('Sec-Fetch-Mode', 'cors');
          req.setHeader('Sec-Fetch-Dest', 'empty');
        }
        if (route.accept) req.setHeader('Accept', route.accept);
        if (probe) req.setHeader('Range', 'bytes=0-0');
        req.on('redirect', (_status, method, dest) => {
          if (route.asset && method === 'GET' && ++redirects <= 3 && allowedAssetRedirect(dest)) req.followRedirect();
          else done(new Error(label + '下载地址跳转异常'));
        });
        req.on('error', error => done(error));
        // Electron 10 closes the writable request after end(), before any response.
        // Completion and truncation belong to the readable response.
        req.on('response', res => {
          res.on('error', error => done(error));
          if (settled || ended) return;
          res.on('aborted', () => done(new Error(label + '下载中断')));
          res.on('close', () => done(new Error(label + '下载中断')));
          const status = res.statusCode;
          if (status !== 200 && !(probe && status === 206)) {
            done(Object.assign(new Error(label + '服务器返回 ' + status), { statusCode: status })); return;
          }
          if (probe) { done(null); return; }
          const size = Number(res.headers['content-length']);
          if (size > limit) { done(new Error(label + '文件过大')); return; }
          const chunks = [];
          let length = 0;
          res.on('data', chunk => {
            if (settled || ended) return;
            length += chunk.length;
            if (length > limit) { done(new Error(label + '文件过大')); return; }
            chunks.push(chunk);
            if (!backup && length) { receivedPrimary = true; clearTimeout(hedge); }
            if (!backup) onProgress?.(length, size > 0 ? size : null);
          });
          res.on('end', () => {
            if (settled || ended) return;
            const bytes = Buffer.concat(chunks, length);
            if (sha256 && createHash('sha256').update(bytes).digest('hex') !== sha256) done(new Error(label + '摘要校验失败'));
            else done(null, bytes);
          });
        });
        req.end();
      } catch (error) { done(error); }
    }
    active.add(disable);
    deadline = setTimeout(() => finish(primaryError || Object.assign(new Error(label + '下载超时'), { code: 'ETIMEDOUT' })), timeoutMs);
    if (alt) hedge = setTimeout(tryAlternate, delay);
    request(primary, false);
    return { promise, cancel: () => finish(new Error(label + '下载已取消')) };
  }
  return { start, supports: url => !!routes(url), disable: () => { for (const stop of active) stop(); } };
}

module.exports = { createGithubDownloads };
