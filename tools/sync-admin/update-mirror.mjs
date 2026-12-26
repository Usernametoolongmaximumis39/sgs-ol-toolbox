import { downloadGithubFile, firstVerified } from '../../src/shared/github-fetch.js';
import { githubServiceNetwork } from './github-transport.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { GITHUB_MARKET_URL } from '../../src/core/distribution.js';
import { verifyPackage } from '../../src/core/package-integrity.js';
import { MarketClient } from '../../src/market/client.js';
import { compareVersions } from '../../src/market/updates.js';

const repository = new URL(GITHUB_MARKET_URL).pathname.split('/').slice(1, 3).join('/');
const api = 'https://api.github.com/repos/' + repository;
const refUrl = api + '/git/ref/heads/main';
const raw = 'https://raw.githubusercontent.com/' + repository + '/';
const versionFormat = /^\d+\.\d+\.\d+$/;
const commitFormat = /^[a-f0-9]{40}$/;
const digestFormat = /^[a-f0-9]{64}$/;
const packagePath = /^plugins\/packages\/[a-z][a-z0-9._-]{0,95}\/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?\.json$/;
const liteMetaPath = 'lite/toolbox.meta.js', liteScriptPath = 'lite/toolbox.user.js';
const fixedPaths = new Set(['plugins/catalog.json', liteMetaPath, liteScriptPath, 'microclient/update.json', 'microclient/toolbox.js']);
const retiredPaths = new Set(['full/toolbox.meta.js', 'full/toolbox.user.js']);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const MAX_SCRIPT = 12 * 1024 * 1024;
const REF_TIMEOUT = 20_000;
const RAW_TIMEOUT = 25_000;
const ARTIFACT_TIMEOUT = 5 * 60_000;

async function readBody(response, limit) {
  if (!response.ok) throw new Error('GitHub HTTP ' + response.status);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > limit) throw new Error('GitHub 产物超过大小限制');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

function validateUserscript(meta, script, version) {
  const header = meta.toString('utf8').trimEnd();
  if (header.split('\n')[0].trimEnd() !== '// ==UserScript==' || !header.endsWith('// ==/UserScript==')
    || !/^\/\/ @namespace[ \t]+sgs-ol-toolbox\r?$/m.test(header)
    || /^\/\/ @version[ \t]+(\S+)\r?$/m.exec(header)?.[1] !== version
    || script && !script.toString('utf8').startsWith(header + (header.includes('\r\n') ? '\r\n' : '\n'))) {
    throw new Error('GitHub 核心脚本和元数据版本不一致');
  }
  if (script) new Script(script.toString('utf8'));
}

export async function openUpdateMirror({ dataDir, enabled, auto, pollInterval = 60000, fetchImpl, token, now = Date.now }) {
  const dir = join(dataDir, 'updates'), objects = join(dir, 'objects'), index = join(dir, 'current.json');
  const shutdown = new AbortController();
  let current, inFlight, timer, etag, lastCheck, error = '', needsRepair = false;
  try {
    const saved = JSON.parse(await readFile(index, 'utf8'));
    if (!commitFormat.test(saved.commit) || !versionFormat.test(saved.version) || !saved.files) {
      throw new Error('invalid update index');
    }
    const entries = Object.entries(saved.files).filter(([path]) => !retiredPaths.has(path));
    if (!entries.every(([path, digest]) => (fixedPaths.has(path) || packagePath.test(path)) && digestFormat.test(digest))) {
      throw new Error('invalid update index');
    }
    saved.files = Object.fromEntries(entries);
    current = saved;
  } catch (cause) { if (cause.code !== 'ENOENT') error = '本地更新缓存无法读取，等待重新同步'; }
  const network = fetchImpl ? { publicNodes: true, fetch: fetchImpl } : githubServiceNetwork();
  const request = (url, timeout, headers, signal, transport = network.fetch) => transport(url, { headers, redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]) });
  const apiHeaders = accept => ({ Accept: accept, 'User-Agent': 'sgs-toolbox-update-mirror',
    ...(token && { Authorization: 'Bearer ' + token }) });

  async function poll() {
    lastCheck = now();
    const refs = [];
    for (const url of [refUrl, api + '/branches/main']) {
      for (const transport of [network.fetch, network.directFetch].filter(Boolean)) {
        refs.push(async signal => {
          const headers = apiHeaders('application/vnd.github+json');
          if (transport === network.directFetch) delete headers.Authorization;
          if (url === refUrl && etag && !needsRepair) headers['If-None-Match'] = etag;
          const response = await request(url, REF_TIMEOUT, headers, signal, transport);
          if (response.status === 304 && current && headers['If-None-Match']) return { commit: current.commit, nextEtag: etag };
          const info = JSON.parse(await readBody(response, 262144));
          const commit = url === refUrl ? info?.object?.sha : info?.commit?.sha;
          if (!commitFormat.test(commit)) throw new Error('GitHub 分支引用无效');
          return { commit, nextEtag: url === refUrl ? response.headers.get('etag') : null };
        });
      }
    }
    const { commit, nextEtag } = await firstVerified(refs, shutdown.signal, 400);
    if (current?.commit === commit && !needsRepair) { etag = nextEtag; return; }
    const root = raw + commit + '/', files = { ...current?.files };
    let useContentsApi = false;
    async function download(path, limit = MAX_SCRIPT, { optional, sha256, verify, authenticated } = {}) {
      if (authenticated && !verify) throw new Error('缺少插件包校验');
      const checked = async data => {
        const bytes = Buffer.from(data);
        if (sha256 && hash(bytes) !== sha256) throw new Error('GitHub 文件摘要不符');
        await verify?.(bytes);
        return bytes;
      };
      const anonymous = async signal => {
        let missing = false;
        const url = root + path;
        const artifact = transport => async (address, options) => {
          const response = await transport(address, options);
          if (address === url && response.status === 404) missing = true;
          return response;
        };
        try {
          return await downloadGithubFile(artifact(network.fetch), url, { limit, sha256, publicNodes: network.publicNodes,
            directFetch: network.directFetch && artifact(network.directFetch), verify: checked, authenticated,
            timeout: RAW_TIMEOUT, signal });
        } catch (error) { if (optional && missing) return null; throw error; }
      };
      if (!token) return anonymous(shutdown.signal);
      const authorized = async signal => {
        const read = async response => optional && response.status === 404 ? null : checked(await readBody(response, limit));
        if (!useContentsApi) {
          try { return await read(await request(root + path, RAW_TIMEOUT, undefined, signal)); }
          catch (cause) {
            if (signal.aborted) throw cause;
            useContentsApi = true;
          }
        }
        const url = api + '/contents/' + path + '?ref=' + commit;
        try { return await read(await request(url, ARTIFACT_TIMEOUT, apiHeaders('application/vnd.github.raw+json'), signal)); }
        catch (cause) {
          if (signal.aborted) throw cause;
          return read(await request(root + path, RAW_TIMEOUT, undefined, signal));
        }
      };
      // The second job only reads fixed public files. No API token, auth
      // header or private path is forwarded to another host or to direct curl.
      return firstVerified([authorized, anonymous], shutdown.signal, 1800);
    }
    await mkdir(objects, { recursive: true, mode: 0o700 });
    async function readVerified(digest) {
      try {
        const bytes = await readFile(join(objects, digest));
        if (hash(bytes) === digest) return bytes;
      } catch (cause) { if (cause.code !== 'ENOENT') throw cause; }
    }
    async function save(path, bytes) {
      const digest = hash(bytes);
      if (packagePath.test(path) && files[path] && files[path] !== digest) throw new Error('GitHub 插件同版本文件已改变');
      if (!await readVerified(digest)) {
        const temporary = join(objects, digest + '.' + randomUUID() + '.tmp');
        try {
          await writeFile(temporary, bytes, { flag: 'wx', mode: 0o600 });
          await rename(temporary, join(objects, digest));
        } finally { await unlink(temporary).catch(cause => { if (cause.code !== 'ENOENT') throw cause; }); }
      }
      files[path] = digest;
    }

    async function readCatalog(bytes) {
      const market = new MarketClient({ baseUrl: GITHUB_MARKET_URL, fetchImpl: async () => new Response(bytes) });
      const catalog = await market.getCatalog();
      const version = catalog?.core?.version;
      if (!versionFormat.test(version) || current && compareVersions(version, current.version) < 0) throw new Error('GitHub 核心版本无效或回退');
      return { market, catalog, version };
    }
    const catalogBytes = await download('plugins/catalog.json', 2 * 1024 * 1024, { verify: readCatalog });
    const { market, catalog, version } = await readCatalog(catalogBytes);
    const packageJobs = new Set();
    let rebaseCatalog = false;
    try {
      for (const entry of catalog.plugins) {
        const packageUrl = market.resolvePackageUrl(entry.packageUrl).slice(GITHUB_MARKET_URL.length + 1);
        if (packageUrl !== `packages/${entry.id}/${entry.version}.json`) throw new Error('GitHub 插件包路径与目录不一致');
        rebaseCatalog ||= entry.packageUrl !== packageUrl;
        entry.packageUrl = packageUrl;
        const path = 'plugins/' + packageUrl;
        const job = (async () => {
          const verify = async bytes => {
            // The client checks core compatibility during installation.
            const pkg = await verifyPackage(JSON.parse(bytes), { checkCompatibility: false });
            if (pkg.manifest.id !== entry.id || pkg.manifest.version !== entry.version || pkg.sha256.toLowerCase() !== entry.sha256.toLowerCase()
              || entry.releaseNotes !== undefined && entry.releaseNotes !== pkg.manifest.releaseNotes) {
              throw new Error('GitHub 插件包与目录摘要不一致');
            }
          };
          const cached = files[path] && await readVerified(files[path]);
          if (cached) await verify(cached);
          const bytes = cached || await download(path, 8 * 1024 * 1024, { verify, authenticated: true });
          await save(path, bytes);
        })();
        packageJobs.add(job);
        void job.then(() => packageJobs.delete(job), () => {});
        if (packageJobs.size >= 4) await Promise.race(packageJobs);
      }
      await Promise.all(packageJobs);
    } finally { await Promise.allSettled(packageJobs); }
    await save('plugins/catalog.json', rebaseCatalog ? Buffer.from(JSON.stringify(catalog)) : catalogBytes);
    const meta = await download(liteMetaPath, 16384, { verify: bytes => validateUserscript(bytes, null, version) });
    const script = await download(liteScriptPath, MAX_SCRIPT, { verify: bytes => validateUserscript(meta, bytes, version) });
    await save(liteMetaPath, meta);
    await save(liteScriptPath, script);
    const microPath = 'microclient/update.json';
    let microVersion = current?.microVersion;
    const manifestBytes = await download(microPath, 16384, { optional: true, verify: bytes => {
      const manifest = JSON.parse(bytes);
      if (manifest.format !== 'sgs-toolbox-script-v1' || ![1, 2].includes(manifest.hostApi) || !versionFormat.test(manifest.version)
        || microVersion && compareVersions(manifest.version, microVersion) < 0 || !digestFormat.test(manifest.sha256)
        || !Number.isInteger(manifest.bytes) || manifest.bytes < 1 || manifest.bytes > MAX_SCRIPT) throw new Error('微端更新清单无效或回退');
    } });
    if (manifestBytes) {
      const manifest = JSON.parse(manifestBytes);
      const scriptPath = 'microclient/toolbox.js', microScript = await download(scriptPath, MAX_SCRIPT, { sha256: manifest.sha256 });
      if (microScript.length !== manifest.bytes || hash(microScript) !== manifest.sha256
        || !microScript.toString('utf8').startsWith('// 三国杀OL工具箱 · 微端 LITE · ' + manifest.version + '\n')) throw new Error('微端脚本版本或摘要不一致');
      new Script(microScript.toString('utf8'));
      await save(microPath, manifestBytes);
      await save(scriptPath, microScript);
      microVersion = manifest.version;
    }
    const next = { commit, version, microVersion, files, updatedAt: now() };
    await writeFile(index + '.tmp', JSON.stringify(next), { mode: 0o600 });
    await rename(index + '.tmp', index);
    current = next;
    etag = nextEtag;
    needsRepair = false;
  }

  const check = () => {
    if (!enabled() || shutdown.signal.aborted) return Promise.resolve();
    return inFlight ??= poll().then(() => { error = ''; }, cause => { error = cause.message; }).finally(() => { inFlight = undefined; });
  };
  if (auto) {
    timer = setInterval(() => void check(), pollInterval);
    if (!current || now() - current.updatedAt >= pollInterval) void check();
  }
  return {
    check,
    status: () => ({ enabled: enabled(), version: current?.version, microVersion: current?.microVersion,
      updatedAt: current?.updatedAt, checking: Boolean(inFlight), lastCheck, error }),
    async serve(request, response) {
      const path = request.url.slice('/updates/'.length);
      const digest = (fixedPaths.has(path) || packagePath.test(path)) && current?.files[path];
      if (!enabled() || !digest) return response.writeHead(404).end();
      if (request.method !== 'GET' && request.method !== 'HEAD') return response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      const bytes = await readFile(join(objects, digest)).catch(cause => {
        if (cause.code !== 'ENOENT') throw cause;
      });
      if (!bytes || hash(bytes) !== digest) {
        needsRepair = true;
        void check();
        return response.writeHead(503).end();
      }
      const immutable = packagePath.test(path);
      const tag = '"' + digest + '"';
      const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'public, no-cache',
        'Content-Type': path.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/javascript; charset=utf-8', ETag: tag };
      if (request.headers['if-none-match'] === tag) return response.writeHead(304, headers).end();
      response.writeHead(200, { ...headers, 'Content-Length': bytes.length }).end(request.method === 'GET' ? bytes : undefined);
    },
    async close() {
      clearInterval(timer);
      shutdown.abort();
      await inFlight;
    },
  };
}
