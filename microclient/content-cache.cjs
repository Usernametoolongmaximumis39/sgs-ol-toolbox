'use strict';

const fs = require('fs').promises;
const path = require('path');
const { hash, SHA256, readJSON, writeJSON } = require('./runtime-cache.cjs');

const REPOSITORY = 'https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/';
const GITHUB = REPOSITORY + 'main/';
const MIRROR = 'https://dl.3gs.xyz/';
const CARD = /^card-art\/[a-z][a-z0-9._-]*\/[\w.+-]+\/[a-zA-Z0-9][\w.-]*\.(?:atlas|png|webp)$/;
const AUDIO = /^audio\/audio-schemes\/\d+\.\d+\.\d+\/[a-z0-9-]+\.mp3$/;
const PINNED_AUDIO = /^[a-f0-9]{40}\/standalone\/audio-schemes\//;
const PACK_FORMAT = 'sgs-toolbox-content-pack-v1';
const MAX_ENTRIES = 2048;
const MAX_FILE = 8 * 1024 * 1024;
const MAX_BATCH = 256 * 1024 * 1024;

function releaseAssets(release) {
  const { assets = [], audioAssets = [] } = release ?? {};
  if (!Array.isArray(assets) || !Array.isArray(audioAssets) || assets.length + audioAssets.length > MAX_ENTRIES) {
    throw new Error('Invalid content manifest');
  }
  let total = 0;
  for (const entry of [...assets, ...audioAssets]) {
    if (!Number.isSafeInteger(entry?.bytes) || entry.bytes < 1 || entry.bytes > MAX_FILE ||
        typeof entry.sha256 !== 'string' || !SHA256.test(entry.sha256)) throw new Error('Invalid content entry');
    total += entry.bytes;
  }
  if (total > MAX_BATCH) throw new Error('Content manifest exceeds size limit');
  return [
    ...assets.map(({ url, bytes, sha256 }) => {
      const relative = typeof url === 'string' && url.startsWith(GITHUB) && url.slice(GITHUB.length);
      if (!relative || !CARD.test(relative)) throw new Error('Invalid card art path');
      return { path: relative, bytes, sha256 };
    }),
    ...audioAssets.map(entry => {
      if (typeof entry.path !== 'string' || !AUDIO.test(entry.path)) throw new Error('Invalid audio path');
      return { path: entry.path, bytes: entry.bytes, sha256: entry.sha256 };
    })
  ];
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

function createContentCache({ directory, startDownload, builtInAudio = [], bundledDirectory }) {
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

  async function refresh() {
    if (!active || !enabled()) return false;
    if (running) {
      if (runningRevision === generation) return running;
      await running;
      return refresh();
    }
    const revision = generation;
    const stillRunning = () => active && generation === revision;
    async function download(url, limit, timeout, sha256) {
      if (!stillRunning()) throw new Error('Content refresh cancelled');
      const request = startDownload(url, limit, timeout, '素材', { sha256 });
      requests.add(request);
      try { return await request.promise; }
      finally { requests.delete(request); }
    }
    async function sync() {
      const published = new Map();
      let checked = false;
      for (const source of [GITHUB, MIRROR]) {
        if (!stillRunning()) return false;
        try {
          const assets = releaseAssets(JSON.parse((await download(source + 'release.json', 1024 * 1024, 8000)).toString('utf8')));
          for (const entry of assets) if (!published.has(entry.path)) published.set(entry.path, entry);
          checked = true;
          if (assets.some(entry => AUDIO.test(entry.path))) break;
        } catch (_) {}
      }
      const entries = new Map([...published.values()].map(entry => [entry.sha256, entry]));
      for (const entry of builtInAudio) {
        if (typeof entry.url !== 'string' || !entry.url.startsWith(REPOSITORY)) continue;
        const relative = entry.url.slice(REPOSITORY.length);
        const audioPath = relative.replace(PINNED_AUDIO, '');
        if (relative === audioPath || !AUDIO.test(audioPath) || typeof entry.sha256 !== 'string' || !SHA256.test(entry.sha256) ||
            !Number.isSafeInteger(entry.bytes) || entry.bytes < 1 || entry.bytes > MAX_FILE) continue;
        const item = entries.get(entry.sha256) || { path: audioPath, bytes: entry.bytes, sha256: entry.sha256 };
        item.pinned = entry.url;
        entries.set(item.sha256, item);
      }
      if (!stillRunning()) return false;
      const batchSize = [...entries.values()].reduce((size, entry) => size + entry.bytes, 0);
      if (batchSize > MAX_BATCH) return false;
      await fs.mkdir(cacheDir(), { recursive: true });
      await trim(entries);
      const queue = entries.values();
      async function cacheEntries() {
        while (stillRunning()) {
          const next = queue.next();
          if (next.done) break;
          const { path: relative, bytes, sha256, pinned } = next.value;
          if ((await read(sha256, bytes))?.length === bytes) continue;
          let saved = false;
          for (const url of [pinned || GITHUB + relative, MIRROR + relative, ...(pinned ? [GITHUB + relative] : [])]) {
            if (!stillRunning()) return;
            const file = path.join(cacheDir(), sha256), temp = file + '.tmp';
            try {
              const data = await download(url, bytes, 15000, sha256);
              if (!stillRunning()) return;
              if (data.length !== bytes || hash(data) !== sha256) continue;
              await fs.writeFile(temp, data, { mode: 0o600 });
              if (!stillRunning()) return;
              await fs.rename(temp, file);
              saved = true;
              break;
            } catch (_) {}
            finally { await fs.unlink(temp).catch(() => {}); }
          }
          if (!saved) checked = false;
        }
      }
      await Promise.all([cacheEntries(), cacheEntries()]);
      return checked && stillRunning();
    }
    runningRevision = revision;
    running = sync().catch(() => false);
    try { return await running; }
    finally { running = null; }
  }

  function schedule(delay) {
    clearTimeout(timer);
    if (!active || !enabled()) return;
    const revision = generation;
    timer = setTimeout(async () => {
      const success = await refresh();
      if (revision === generation) schedule(success ? 6 * 60 * 60 * 1000 : 15 * 60 * 1000);
    }, delay);
    timer.unref();
  }

  function stop() {
    active = false;
    generation++;
    clearTimeout(timer);
    for (const request of requests) request.cancel();
  }

  return {
    enabled, read, refresh, stop,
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
