'use strict';

const fs = require('fs').promises;
const path = require('path');
const { hash, SHA256, readJSON, writeJSON, validVersion, compareVersions } = require('./runtime-cache.cjs');

const { policy, rawFile, audioAsset: AUDIO, assetAddress, isRetiredDownload } = require('../src/shared/github-routes.cjs');
const GITHUB = policy.root;
const REPOSITORY = new URL('../', GITHUB).href;
const PINNED_AUDIO = /^[a-f0-9]{40}\/standalone\/audio-schemes\//;
const PACK_FORMAT = 'sgs-toolbox-content-pack-v1';
const MAX_ENTRIES = 2048;
const MAX_FILE = 8 * 1024 * 1024;
const MAX_BATCH = 256 * 1024 * 1024;

const { materialFiles } = require('../src/shared/material-files.cjs');

function parseCatalog(value) {
  const { version, assets = [], audioAssets = [], olSkinAssets = [], goldenAssets = [] } = value ?? {};
  if (version !== undefined && !validVersion(version) || !Array.isArray(assets)) throw Error('素材清单无效');
  const catalog = { version, audioAssets, olSkinAssets, goldenAssets, assets: assets.map(({ url, bytes, sha256 }) => {
    const parsed = new URL(url);
    return { url: isRetiredDownload(parsed) ? assetAddress(parsed) : url, bytes, sha256 };
  }) };
  if (!materialFiles(catalog).length) throw Error('素材清单为空');
  return catalog;
}

function releaseAssets(data) {
  return parseCatalog(JSON.parse(data.toString('utf8')));
}

function readPackIndex(directory) {
  const index = readJSON(path.join(directory, 'content-pack.json'), 1024 * 1024);
  if (index?.format !== PACK_FORMAT || !Array.isArray(index.entries) || index.entries.length > MAX_ENTRIES) return null;
  const entries = new Map();
  let offset = 0;
  for (const entry of index.entries) {
    if (typeof entry?.sha256 !== 'string' || !SHA256.test(entry.sha256) || entries.has(entry.sha256) ||
        entry.offset !== offset || !Number.isSafeInteger(entry.bytes) || entry.bytes < 1 || entry.bytes > MAX_FILE) return null;
    entries.set(entry.sha256, entry);
    offset += entry.bytes;
  }
  return offset && offset <= MAX_BATCH ? entries : null;
}

function createContentCache({ directory, startDownload, builtInAudio = [], builtIn = {}, bundledDirectory, onChange, betaOrigin = '' }) {
  const prefs = () => path.join(directory(), 'sgs-toolbox-content-prefs.json');
  const cacheDir = () => path.join(directory(), 'sgs-toolbox-content-cache');
  const enabled = () => readJSON(prefs(), 4096)?.enabled !== false;
  const bundled = bundledDirectory && readPackIndex(bundledDirectory);
  const requests = new Set();
  let timer, running, runningRevision, active = false, generation = 0;

  async function readVerified(filename, sha256, limit, entry) {
    let file;
    try {
      file = await fs.open(filename, 'r');
      const stat = await file.stat();
      const size = entry?.bytes ?? stat.size, offset = entry?.offset ?? 0;
      if (!stat.isFile() || !size || size > limit || offset + size > stat.size) return null;
      const bytes = Buffer.allocUnsafe(size);
      const { bytesRead } = await file.read(bytes, 0, size, offset);
      return bytesRead === bytes.length && hash(bytes) === sha256 ? bytes : null;
    } catch (_) { return null; }
    finally { if (file) await file.close().catch(() => {}); }
  }

  async function read(sha256, limit) {
    if (typeof sha256 !== 'string' || !SHA256.test(sha256) ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > MAX_FILE) return null;
    const entry = bundled?.get(sha256);
    if (entry) {
      const bytes = await readVerified(path.join(bundledDirectory, 'content-pack.bin'), sha256, limit, entry);
      if (bytes) return bytes;
    }
    return readVerified(path.join(cacheDir(), sha256), sha256, limit);
  }

  // Retain recent cached releases for installed or rolled-back plugins.
  async function trim(current) {
    const dir = cacheDir();
    const files = await fs.readdir(dir, { withFileTypes: true });
    const old = [];
    for (const file of files) {
      if (!file.isFile() || current.has(file.name)) continue;
      const name = path.join(dir, file.name);
      if (/^[a-f0-9]{64}\.tmp$/.test(file.name)) { await fs.unlink(name); continue; }
      if (SHA256.test(file.name)) old.push({ name, stat: await fs.stat(name) });
    }
    let size = 0;
    for (const { name, stat } of old.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)) {
      size += stat.size;
      if (size > MAX_BATCH) await fs.unlink(name);
    }
  }

  const manifest = () => path.join(directory(), betaOrigin ? 'sgs-toolbox-beta-content-manifest.json' : 'sgs-toolbox-content-manifest.json');
  const audioAssets = [], pinned = new Map();
  for (const { url, bytes, sha256 } of builtInAudio) {
    if (typeof url !== 'string' || !url.startsWith(REPOSITORY)) continue;
    const relative = url.slice(REPOSITORY.length);
    if (!PINNED_AUDIO.test(relative)) continue;
    const name = relative.replace(PINNED_AUDIO, '');
    if (!AUDIO.test(name) || typeof sha256 !== 'string' || !SHA256.test(sha256) ||
        !Number.isSafeInteger(bytes) || bytes < 1 || bytes > MAX_FILE) continue;
    audioAssets.push({ path: name, bytes, sha256 });
    pinned.set(sha256, url);
  }
  const base = { ...builtIn, audioAssets };
  let catalog = {};
  function accept(value, save) {
    const candidate = parseCatalog(value);
    if (betaOrigin && (!/^0\.7\.\d+$/.test(candidate.version) || candidate.goldenAssets.length)) throw Error('公测素材清单无效');
    const current = catalog.version || base.version;
    if (current && (!candidate.version || compareVersions(candidate.version, current) < 0)) return;
    materialFiles(base, candidate);
    if (save) writeJSON(manifest(), candidate);
    catalog = candidate;
  }
  try {
    const saved = readJSON(manifest(), 1024 * 1024);
    if (saved) accept(saved, false);
  } catch (_) {} // A damaged index must not prevent startup or checking the built-in list.

  function summary(files) {
    const groups = {};
    let bytes = 0;
    for (const file of files) {
      const group = groups[file.kind] || (groups[file.kind] = { count: 0, ready: 0, bytes: 0 });
      group.count++;
      group.bytes += file.bytes;
      bytes += file.bytes;
    }
    return { groups, total: files.length, bytes, done: 0, ready: 0, missing: 0, damaged: 0, saved: 0 };
  }

  let sequence = 0, lastSent = 0;
  let state = { ...summary(materialFiles(base, catalog)), phase: 'idle', errors: [], sequence, busy: false };
  function publish(force = false) {
    if (!force && Date.now() - lastSent < 180) return;
    lastSent = Date.now();
    state.sequence = ++sequence;
    onChange?.(state);
  }
  function cancel() {
    if (!running || generation !== runningRevision) return;
    generation++;
    for (const request of requests) request.cancel();
  }
  function begin(action, automatic) {
    if (running) throw Error('素材任务正在运行');
    const revision = runningRevision = ++generation;
    const current = () => generation === revision;
    const update = action === 'update';
    state = { ...summary(materialFiles(base, catalog)), action, automatic, busy: true, errors: [],
      phase: update ? 'update' : 'check' };
    publish(true);
    async function download(url, limit, timeout, options) {
      if (!current()) throw Error('素材任务已取消');
      const request = startDownload(url, limit, timeout, '素材', options);
      requests.add(request);
      try { return await request.promise; }
      finally { requests.delete(request); }
    }
    async function sync() {
      if (update) {
        try {
          const data = await download(betaOrigin ? betaOrigin + '/release.json' : GITHUB + 'release.json', 1024 * 1024, 12000, { validate: releaseAssets });
          if (!current()) return false;
          accept(releaseAssets(data), true);
        } catch (error) {
          if (!current()) return false;
          state.errors.push('获取更新清单失败 · ' + error.message);
          if (!automatic) return false;
        }
      }
      const files = materialFiles(base, catalog);
      Object.assign(state, summary(files), { phase: 'check' });
      publish(true);
      if (!files.length) return false;
      if (action !== 'check') {
        await fs.mkdir(cacheDir(), { recursive: true });
        if (!betaOrigin) await trim(new Set(files.map(file => file.sha256)));
      }
      const queue = files.values();
      async function worker() {
        while (current()) {
          const item = queue.next().value;
          if (!item) return;
          const { url, bytes, sha256, kind } = item;
          const file = path.join(cacheDir(), sha256);
          let valid = (await read(sha256, bytes))?.length === bytes;
          if (!current()) return;
          // Third-party artwork is opt-in. Background jobs still check and retain cached files.
          if (!valid && action !== 'check' && !(automatic && kind === 'golden')) {
            state.phase = 'download';
            publish();
            const temp = file + '.tmp';
            let failure;
            const addresses = pinned.has(sha256) ? [pinned.get(sha256), url] : [url];
            for (const address of addresses) {
              if (!current()) return;
              try {
                const data = await download(address, bytes, kind === 'golden' ? 150000 : automatic ? 15000 : 60000, { sha256 });
                if (!current()) return;
                if (data.length !== bytes || hash(data) !== sha256) throw Error('长度或 SHA-256 不匹配');
                await fs.writeFile(temp, data, { mode: 0o600 });
                if (!current()) return;
                await fs.rename(temp, file);
                state.saved++;
                valid = true;
                break;
              } catch (error) { failure = error; }
              finally { await fs.unlink(temp).catch(() => {}); }
            }
            if (!current()) return;
            if (!valid) state.errors.push(rawFile(url).file + ' · ' + failure.message);
          }
          if (valid) { state.ready++; state.groups[kind].ready++; }
          else if (bundled?.has(sha256) || await fs.stat(file).then(() => true, () => false)) state.damaged++;
          else state.missing++;
          state.done++;
          publish();
        }
      }
      await Promise.all([worker(), worker()]);
      const optional = automatic && state.groups.golden;
      return current() && !state.errors.length && state.ready + (optional ? optional.count - optional.ready : 0) === files.length;
    }
    running = sync().catch(error => {
      if (current()) state.errors.push(error.message);
      return false;
    }).finally(() => {
      state.busy = false;
      state.phase = !current() ? 'cancelled' : state.errors.length ? 'error' : 'complete';
      running = null;
      publish(true);
    });
    return running;
  }

  async function refresh() {
    if (!active || !enabled()) return false;
    if (running) {
      if (runningRevision === generation) return running;
      await running;
      return refresh();
    }
    return begin('update', true);
  }

  function manual(action) {
    if (!['check', 'download', 'update'].includes(action)) throw Error('未知素材操作');
    if (running) throw Error('素材任务正在运行');
    clearTimeout(timer);
    return begin(action, false).finally(() => schedule(6 * 60 * 60 * 1000));
  }

  function schedule(delay) {
    clearTimeout(timer);
    if (!active || !enabled()) return;
    timer = setTimeout(async () => {
      const work = refresh();
      const revision = generation;
      const success = await work;
      if (!running && (revision === generation || !success)) schedule(success ? 6 * 60 * 60 * 1000 : 15 * 60 * 1000);
    }, delay);
    timer.unref();
  }

  function stop() {
    active = false;
    clearTimeout(timer);
    cancel();
  }

  return {
    enabled, read, refresh, stop, manual, cancel, status: () => state,
    start(delay = 10000) { active = true; schedule(delay); },
    setEnabled(value) {
      if (typeof value !== 'boolean') throw new Error('缓存素材开关必须为布尔值');
      if (value === enabled()) return;
      writeJSON(prefs(), { enabled: value });
      if (value) {
        active = true;
        schedule(0);
      } else stop();
    }
  };
}

module.exports = { createContentCache, PACK_FORMAT, MAX_ENTRIES, MAX_FILE, MAX_BATCH };
