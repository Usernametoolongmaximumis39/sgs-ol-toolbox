import { downloadGithubFile } from '../shared/github-fetch.js';
import { BETA } from './distribution.js';
import { marketServerLabel, userErrorMessage } from './market-display.js';
import { MarketClient } from '../market/client.js';
import { verifyPackage } from './packages.js';
import { DEVELOPMENT, LOCAL_MARKET_URL, RETIRED_MARKET_URL, GITHUB_MARKET_URL, HANGZHOU_MARKET_URL, OSS_MARKET_URL, UPDATE_MIRROR, PUBLIC_UPDATE_URL, isRetiredDownload } from './distribution.js';
export { LOCAL_MARKET_URL, RETIRED_MARKET_URL, GITHUB_MARKET_URL, HANGZHOU_MARKET_URL, OSS_MARKET_URL };

// Share the startup request with the pre-mount update guard, including when
// the rest of the toolbox is waiting for a successful version check.
export function createVersionProbe(fetchImpl) {
  const probe = new MarketClient({ baseUrl: PUBLIC_UPDATE_URL, fetchImpl, timeoutMs: 3000, maxBytes: 64 });
  let pending, recent, until = 0;
  return function readVersion({ reuse = false } = {}) {
    if (pending) return pending;
    if (reuse && recent && Date.now() < until) return Promise.resolve(recent);
    recent = undefined;
    pending = probe.requestDocument(PUBLIC_UPDATE_URL + '/version.txt').then(({ raw, response }) => {
      const version = raw.trim();
      if (!/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(version) || BETA && !version.startsWith('0.7.')) return;
      recent = { version, response };
      until = Date.now() + 10000;
      return recent;
    }).catch(() => undefined).finally(() => { pending = null; });
    return pending;
  };
}

// Only the canonical market URL is presented to catalog validation and IPC.
export class PublicMarketClient {
  constructor(fetchImpl = globalThis.fetch, { sources = [GITHUB_MARKET_URL], mirror = '', nativeTransport = false,
    publicNodes = () => false, onCatalog, fallback = false, ...options } = {}) {
    this.fetchImpl = fetchImpl;
    this.onCatalog = onCatalog;
    if (BETA) {
      sources = [PUBLIC_UPDATE_URL + '/plugins'];
      mirror = '';
      fallback = false;
    }
    this.publicNodes = publicNodes;
    this.nativeTransport = nativeTransport;
    const active = [mirror, ...sources].filter(url => url && !isRetiredDownload(new URL(url)));
    this.clients = [...new Set(active.length ? active : [GITHUB_MARKET_URL])]
      .map(baseUrl => new MarketClient({ ...options, baseUrl, fetchImpl }));
    this.active = this.clients[0];
    if (fallback) {
      this.fallback = new MarketClient({ ...options, baseUrl: PUBLIC_UPDATE_URL + '/plugins', fetchImpl });
      this.clients.push(this.fallback);
    }
  }
  get baseUrl() { return this.active.baseUrl; }
  start() {
    if (!this.probe) this.probe = this.loadCatalog();
    // A failed startup read must not prevent a later manual retry.
    return this.probe.then(() => {}, () => { this.probe = null; });
  }
  async attempt(action) {
    const failures = [];
    for (const client of this.clients) {
      if (client === this.fallback && !this.nativeTransport && !this.publicNodes()) continue;
      try { const value = await action(client); this.active = client; return value; }
      catch (error) { failures.push(marketServerLabel(client.baseUrl) + '：' + userErrorMessage(error)); }
    }
    throw new Error('插件市场暂时无法连接，请稍后重试。\n' + failures.join('\n'));
  }
  read(client, url, validate, authenticated) {
    return downloadGithubFile(this.fetchImpl, url, { limit: client.maxBytes, timeout: client.timeoutMs,
      publicNodes: this.publicNodes(), authenticated, verify: (bytes, response) => validate(JSON.parse(new TextDecoder().decode(bytes)), response) });
  }
  async sharedCatalog() {
    if (typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__) return;
    const primary = this.clients[0], edge = this.fallback;
    let timer, startEdge;
    const cancelEdge = new AbortController();
    const wait = new Promise(resolve => { startEdge = resolve; timer = setTimeout(resolve, 400); });
    const read = async client => {
      const fetchImpl = (address, options) => {
        if (client === edge) {
          const stop = new AbortController();
          options.signal.addEventListener('abort', () => stop.abort(), { once: true });
          cancelEdge.signal.addEventListener('abort', () => stop.abort(), { once: true });
          options.signal = stop.signal;
        }
        return this.fetchImpl(address, options);
      };
      const reader = new MarketClient({ baseUrl: client.baseUrl, fetchImpl,
        maxBytes: client.maxBytes, timeoutMs: Math.min(client.timeoutMs, client === primary ? 2500 : 4000) });
      const { raw, response } = await reader.requestDocument(client.baseUrl + '/catalog.json');
      const catalog = client.validateCatalog(JSON.parse(raw));
      return { client, catalog, response };
    };
    const official = read(primary).catch(error => { startEdge(); throw error; });
    let ended = false;
    const backup = wait.then(() => {
      if (!ended && this.publicNodes()) return read(edge);
      throw Error('公共节点已关闭');
    });
    try {
      let result;
      try { result = await Promise.any([official, backup]); }
      catch {
        // Keep the official API proof fallback when both static paths fail.
        return await this.read(primary, primary.baseUrl + '/catalog.json', (data, response) => {
          const catalog = primary.validateCatalog(data);
          this.onCatalog?.(catalog, response);
          return catalog;
        }, false);
      }
      if (result.client === edge) {
        // A valid old catalog may hide a plugin-only release. Finish the
        // bounded official check even when the edge responds first.
        const current = await official.catch(() => null);
        if (current) result = current;
        else if (!this.publicNodes()) throw Error('公共节点已关闭');
      }
      this.preferEdge = result.client === edge;
      this.onCatalog?.(result.catalog, this.preferEdge ? undefined : result.response);
      return result.catalog;
    } finally { ended = true; clearTimeout(timer); cancelEdge.abort(); startEdge(); }
  }
  accelerated() {
    return !(typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__) && !this.nativeTransport && this.fallback && this.clients.length === 2 &&
      this.clients[0].baseUrl === GITHUB_MARKET_URL && this.publicNodes();
  }
  loadCatalog() {
    if (!(typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__) && this.accelerated()) {
      if (!this.pendingCatalog) this.pendingCatalog = this.sharedCatalog().finally(() => { this.pendingCatalog = null; });
      return this.pendingCatalog;
    }
    return this.attempt(client => client.baseUrl === GITHUB_MARKET_URL && !this.nativeTransport
      ? this.read(client, client.baseUrl + '/catalog.json', (data, response) => {
        const catalog = client.validateCatalog(data);
        this.onCatalog?.(catalog, response);
        return catalog;
      }, false)
      : client.getCatalog().then(catalog => {
        if (BETA && !/^0\.7\.\d{1,8}$/.test(catalog?.core?.version)) throw Error('不是 0.7 测试版目录');
        if (BETA || client === this.fallback) this.onCatalog?.(catalog);
        return catalog;
      }));
  }
  async getCatalog() {
    const first = this.probe;
    this.probe = null;
    return first || this.loadCatalog();
  }
  async health() { await this.getCatalog(); return { ok: true, service: 'sgs-toolbox-market', schemaVersion: 1 }; }
  async getPackage(entry) {
    let path;
    for (const client of this.clients) {
      // Older cached catalogs may contain the full address of the retired mirror.
      const address = typeof entry.packageUrl === 'string' && entry.packageUrl.startsWith(RETIRED_MARKET_URL + '/')
        ? client.baseUrl + entry.packageUrl.slice(RETIRED_MARKET_URL.length) : entry.packageUrl;
      try { path = client.resolvePackageUrl(address).slice(client.baseUrl.length + 1); break; } catch {}
    }
    if (!path) throw new Error('插件包必须来自发布目录的 packages 目录。');
    const advertised = { ...entry, packageUrl: path };
    if (!(typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__) && this.accelerated()) {
      const primary = this.clients[0], edge = this.fallback;
      const validate = data => verifyPackage(primary.validatePackage(advertised, data));
      return downloadGithubFile(this.fetchImpl, primary.resolvePackageUrl(path), {
        context: this, adaptive: 'plugin', preferEdge: this.preferEdge, edgeLabel: marketServerLabel(edge.baseUrl), edge: edge.resolvePackageUrl(path), authenticated: true,
        publicNodes: this.publicNodes(), limit: primary.maxBytes, timeout: primary.timeoutMs,
        verify: bytes => validate(JSON.parse(new TextDecoder().decode(bytes)))
      });
    }
    return this.attempt(client => client.baseUrl === GITHUB_MARKET_URL && !this.nativeTransport
      ? this.read(client, client.resolvePackageUrl(path), data => verifyPackage(client.validatePackage(advertised, data)), true)
      : client.getPackage(advertised).then(pkg => verifyPackage(pkg)));
  }
}

export function createMarketConnection(settings, fetchImpl, onError = () => {}, { development = DEVELOPMENT, onCatalog, probe, onVersion } = {}) {
  if (BETA || !development) {
    const client = new PublicMarketClient(fetchImpl, { onCatalog, fallback: !UPDATE_MIRROR,
      publicNodes: () => BETA || settings.get?.('githubDirectNodes', true) !== false, mirror: UPDATE_MIRROR && UPDATE_MIRROR + '/plugins' });
    if (!UPDATE_MIRROR) {
      const read = probe || createVersionProbe(fetchImpl);
      client.checkCore = async options => {
        if (!client.publicNodes()) return;
        const result = await read(options);
        if (result && client.publicNodes()) {
          onVersion?.(result.version, result.response);
          return result.version;
        }
      };
    }
    return { get: () => client, start: () => client.start(), set() { throw new Error('公开版自动连接插件市场。'); } };
  }
  const create = baseUrl => {
    if (!baseUrl) return null;
    if (isRetiredDownload(new URL(baseUrl))) throw Error('旧下载服务已关闭。');
    if (baseUrl.replace(/\/+$/, '') === GITHUB_MARKET_URL) return new PublicMarketClient(fetchImpl, {
      publicNodes: () => settings.get('githubDirectNodes', true) !== false });
    const market = new MarketClient({ baseUrl, fetchImpl });
    if (onCatalog) {
      const get = market.getCatalog.bind(market);
      market.getCatalog = async () => {
        const catalog = await get();
        onCatalog(catalog);
        return catalog;
      };
    }
    return market;
  };
  const resetLocal = () => {
    try { settings.set('marketUrl', LOCAL_MARKET_URL); } catch { /* Read-only frame. Keep this page usable. */ }
  };
  let client;
  try {
    let saved = settings.get('marketUrl', LOCAL_MARKET_URL);
    if ([GITHUB_MARKET_URL, RETIRED_MARKET_URL, HANGZHOU_MARKET_URL, OSS_MARKET_URL].includes(String(saved).replace(/\/+$/, '')) && settings.get('marketCustomUrl', '') !== saved) {
      saved = LOCAL_MARKET_URL;
      resetLocal();
    }
    client = create(saved);
  }
  catch (error) { client = create(LOCAL_MARKET_URL); resetLocal(); onError('保存的市场地址无效，已恢复本机默认地址。'); }
  return { get: () => client, start: () => Promise.resolve(), set(value) { const next = create(String(value).trim()); const url = next?.baseUrl || ''; settings.set('marketUrl', url); settings.set('marketCustomUrl', url); client = next; return url; } };
}
