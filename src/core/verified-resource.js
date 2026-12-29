import { DEVELOPMENT, BETA, MICROCLIENT, GITHUB_UPDATE_URL, LOCAL_MARKET_URL } from './distribution.js';
import { Settings } from './storage.js';
import { cachedMaterial, hasMaterialCache, cacheVerifiedPage } from './material-cache.js';
import routes from '../shared/github-routes.cjs';
import { downloadGithubFile, matchesGithubDigest } from '../shared/github-fetch.js';

const HASH = /^[a-f0-9]{64}$/;
const repository = routes.rawFile(GITHUB_UPDATE_URL + '/release.json').repository;

// Keep a single package and canonical cache keys across editions. During
// debugging a missing file must surface locally, without a remote retry.
export function olArtSource(url) {
  return DEVELOPMENT ? LOCAL_MARKET_URL + '/' + routes.rawFile(url).file : url;
}

export function verifiedOlArt(win, url, sha256, size, signal) {
  if (!Number.isSafeInteger(size) || size <= 0 || size > 8 * 1024 * 1024 || !routes.olSkinAsset(url)) {
    throw new Error('无效的 OL 皮肤资源。');
  }
  const source = olArtSource(url);
  return verifiedBytes(win, { url: source, sha256 }, signal, size, 30000, 'OL 皮肤');
}

function resourceUrls(value, label) {
  if (value?.fallbackUrls !== undefined && (!Array.isArray(value.fallbackUrls) || value.fallbackUrls.length > 3)) throw new Error(label + '备用地址最多 3 个');
  const seen = new Set(), active = new Set();
  for (const address of [value?.url, ...(value?.fallbackUrls || [])]) {
    const url = new URL(address);
    const loopback = url.protocol === 'http:' && url.hostname === '127.0.0.1';
    if ((!loopback && url.protocol !== 'https:') || url.username || url.password || url.hash || !HASH.test(value?.sha256)) throw new Error(label + '资源须为 HTTPS 或本机 127.0.0.1 地址并声明 SHA-256');
    if (seen.has(url.href)) throw new Error(label + '备用地址不能重复');
    seen.add(url.href);
    active.add(routes.assetAddress(url));
  }
  return [...active];
}

export function validateHashedResource(value, label = '卡图') {
  const active = resourceUrls(value, label);
  return Object.freeze({ url: active[0], sha256: value.sha256, fallbackUrls: Object.freeze(active.slice(1)) });
}

async function verifiedBytesAt(win, spec, signal, limit, label) {
  const response = await win.fetch(spec.url, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal });
  if (!response.ok || response.url && response.url !== spec.url) throw new Error(`${label}下载失败或重定向：${spec.url}（HTTP ${response.status}）`);
  if (Number(response.headers.get('content-length')) > limit) throw new Error(label + '资源超过大小限制');
  const reader = response.body.getReader(), chunks = []; let length = 0;
  try {
    while (true) { const { value, done } = await reader.read(); if (done) break; length += value.length; if (length > limit) throw new Error(label + '资源超过大小限制'); chunks.push(value); }
  } finally { await reader.cancel(); }
  const bytes = new Uint8Array(length); let at = 0; for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length; }
  if (!await matchesGithubDigest(bytes, spec.sha256, win.crypto)) throw new Error(label + '资源 SHA-256 不匹配：' + spec.url);
  return bytes;
}
export async function verifiedBytes(win, spec, signal, limit, timeoutMs, label = '卡图', { externalPage = false } = {}) {
  const urls = resourceUrls(spec, label);
  if (hasMaterialCache(win)) {
    const cached = await cachedMaterial(win, spec.sha256, limit, signal).catch(() => null);
    if (cached && !signal.aborted) return cached;
  }
  const bytes = await downloadFromUrls(win, spec, signal, limit, timeoutMs, label, urls, externalPage);
  if (externalPage && !signal.aborted) await cacheVerifiedPage(win, spec.sha256, bytes);
  return bytes;
}

export function downloadMaterial(win, spec, signal, limit, timeoutMs, label) {
  return downloadFromUrls(win, spec, signal, limit, timeoutMs, label, resourceUrls(spec, label));
}

async function downloadFromUrls(win, spec, signal, limit, timeoutMs, label, urls, singleRequest = false) {
  const failures = [];
  if (BETA) {
    urls = urls.filter(url => !routes.goldenAsset(url));
    if (!urls.length) throw Error('测试版仅使用已缓存的外部素材。');
  }
  // Descriptors restored from older caches can bypass registration.
  for (const url of urls) {
    if (signal.aborted) throw signal.reason || new Error(label + '加载已取消');
    const file = routes.rawFile(url);
    // Independently hosted card pages need one bounded download, not a full
    // response plus parallel ranges. Keep official and native routes intact.
    if (file && (!singleRequest || file.repository === repository)) {
      try {
        if (MICROCLIENT && win.__SGS_TOOLBOX_GITHUB_ASSET__ && file.repository === repository) {
          try {
            const bytes = await win.__SGS_TOOLBOX_GITHUB_ASSET__({ url, limit, sha256: spec.sha256 }, signal);
            if (!bytes || !bytes.byteLength || bytes.byteLength > limit || !await matchesGithubDigest(bytes, spec.sha256, win.crypto)) throw Error('素材 SHA-256 校验失败');
            return new Uint8Array(bytes);
          } catch (error) {
            // Hosts predating the OL art route reject it before making a request.
            if (signal.aborted || !routes.olSkinAsset(url) || !String(error?.message).includes('素材下载参数无效')) throw error;
          }
        }
        let publicNodes = !MICROCLIENT && file.repository === repository;
        try { publicNodes &&= new Settings(win.localStorage).get('githubDirectNodes', true) !== false; } catch {}
        return await downloadGithubFile(win.fetch.bind(win), url, { context: win, adaptive: 'material', sha256: spec.sha256, crypto: win.crypto, limit,
          timeout: timeoutMs, signal, publicNodes });
      } catch (error) {
        if (signal.aborted) throw signal.reason || error;
        failures.push(url + '：' + error.message);
        continue;
      }
    }
    const controller = new AbortController();
    const cancelled = () => signal.reason ?? new Error(label + '加载已取消');
    let interruption;
    const cancel = () => { interruption = cancelled(); controller.abort(interruption); };
    signal.addEventListener('abort', cancel, { once: true });
    let timer;
    const interrupted = new Promise((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(interruption), { once: true });
      timer = setTimeout(() => {
        interruption = new Error(label + '下载超时：' + url);
        controller.abort(interruption);
      }, timeoutMs);
    });
    try { return await Promise.race([verifiedBytesAt(win, { ...spec, url }, controller.signal, limit, label), interrupted]); }
    catch (error) { if (signal.aborted) throw cancelled(); failures.push(`${url}：${error?.message ?? String(error)}`); }
    finally { clearTimeout(timer); signal.removeEventListener('abort', cancel); }
  }
  throw new Error(failures.join('\n'));
}
