import catalogFiles from '../shared/material-files.cjs';
import routes from '../shared/github-routes.cjs';
import { BETA, PUBLIC_UPDATE_URL } from './distribution.js';
import { MarketClient } from '../market/client.js';
import { downloadGithubFile } from '../shared/github-fetch.js';
import { compareVersions } from '../market/updates.js';
import { CORE_VERSION } from './version.js';
import { attachMaterialCache, cachedMaterial } from './material-cache.js';
import { downloadMaterial, olArtSource } from './verified-resource.js';

const embedded = typeof __SGS_TOOLBOX_MATERIALS__ !== 'undefined' ? __SGS_TOOLBOX_MATERIALS__ : {};
const root = routes.policy.root;
const invalid = () => { throw Error('素材清单无效'); };

export const { materialFiles } = catalogFiles;

function readRelease(value) {
  const { version, assets, audioAssets, olSkinAssets, goldenAssets } = value ?? {};
  if (typeof version !== 'string' || version.length > 64 || !Array.isArray(assets) || !Array.isArray(audioAssets)) invalid();
  compareVersions(version, CORE_VERSION);
  if (BETA && !/^0\.7\.\d{1,8}$/.test(version)) invalid();
  const catalog = { version, assets, audioAssets, olSkinAssets, goldenAssets: BETA ? [] : goldenAssets };
  if (!materialFiles(catalog).length) invalid();
  return catalog;
}

function summary(files) {
  const groups = {};
  let bytes = 0;
  for (const file of files) {
    const group = groups[file.kind] ??= { count: 0, ready: 0, bytes: 0 };
    group.count++;
    group.bytes += file.bytes;
    bytes += file.bytes;
  }
  return { groups, total: files.length, bytes, done: 0, ready: 0, missing: 0, damaged: 0, saved: 0, errors: [] };
}

export function createMaterialManager(win, scope, settings, base = embedded) {
  const store = attachMaterialCache(win, scope);
  const listeners = new Set();
  let files = materialFiles(base), version = CORE_VERSION;
  let state = { ...summary(files), phase: 'idle' }, job;
  const emit = () => { for (const listener of listeners) listener(state); };
  scope.add(() => { listeners.clear(); job?.abort(); });

  async function run(action) {
    if (job || scope.closed) return;
    job = new AbortController();
    const { signal } = job;
    state = { ...summary(files), busy: true, action, phase: action === 'update' ? 'update' : 'check' };
    emit();
    try {
      const key = BETA ? 'beta-release' : 'release';
      const record = await store.get(key);
      if (signal.aborted) return;
      const adopt = catalog => {
        if (catalog && compareVersions(catalog.version, version) >= 0) {
          // Keep the running plugins' pinned hashes usable until they are upgraded.
          files = materialFiles(base, catalog);
          version = catalog.version;
        }
      };
      if (record) {
        // Invalid saved metadata must not prevent a check against this build.
        try { adopt(readRelease(record)); } catch {}
      }
      if (action === 'update') {
        const latest = BETA ? readRelease(await new MarketClient({ baseUrl: PUBLIC_UPDATE_URL, maxBytes: 1024 * 1024,
          fetchImpl: (url, options) => win.fetch(url, { ...options, signal: win.AbortSignal.any?.([signal, options.signal]) ?? options.signal })
        }).requestJson(PUBLIC_UPDATE_URL + '/release.json')) : await downloadGithubFile(win.fetch.bind(win), root + 'release.json', {
          signal, limit: 1024 * 1024, publicNodes: settings.get('githubDirectNodes', true) !== false,
          verify: data => readRelease(JSON.parse(new TextDecoder().decode(data)))
        });
        if (signal.aborted) return;
        if (compareVersions(latest.version, version) >= 0) {
          adopt(latest);
          await store.put(key, latest);
        }
        state.release = latest.version;
      }
      if (!files.length) throw Error('暂无素材清单，请先更新素材。');
      Object.assign(state, summary(files), { phase: 'check' });
      emit();
      const queue = files.values();
      async function worker() {
        while (!signal.aborted) {
          const file = queue.next().value;
          if (!file) return;
          const { url, bytes, sha256, kind } = file;
          const local = await cachedMaterial(win, sha256, bytes, signal);
          if (signal.aborted) return;
          let valid = local?.length === bytes;
          if (!valid && action !== 'check') {
            // Both workers share the phase. File completions still report every result below.
            if (state.phase !== 'download') {
              state.phase = 'download';
              emit();
            }
            const source = kind === 'skin' ? olArtSource(url) : url;
            try {
              const data = kind === 'golden' && !BETA
                ? await downloadGithubFile(win.fetch.bind(win), url, { context: win, adaptive: 'material', signal, limit: bytes, sha256, crypto: win.crypto,
                    timeout: 150000, publicNodes: settings.get('githubDirectNodes', true) !== false, allowRanges: false })
                : await downloadMaterial(win, { url: source, sha256 }, signal, bytes, 60000, '素材');
              if (signal.aborted) return;
              if (data.length !== bytes) throw Error('文件长度不符');
              await store.put(sha256, data);
              if (signal.aborted) return;
              valid = true;
              state.saved++;
            } catch (error) {
              if (signal.aborted) return;
              if (error.name === 'QuotaExceededError') throw Error('本机存储空间不足，已下载的文件会保留。');
              state.errors.push(routes.rawFile(url).file + ' · ' + error.message);
            }
          }
          if (valid) { state.ready++; state.groups[kind].ready++; }
          else if (local === null) state.missing++;
          else state.damaged++;
          state.done++;
          emit();
        }
      }
      await Promise.all([worker(), worker()]);
      state.phase = 'complete';
    } catch (error) {
      if (!signal.aborted) {
        state.phase = 'error';
        state.errors.push(error.message);
        job.abort();
      }
    } finally {
      if (signal.aborted && state.phase !== 'error') state.phase = 'cancelled';
      state.busy = false;
      job = null;
      emit();
    }
  }
  return {
    run, cancel: () => job?.abort(),
    subscribe(fn) { listeners.add(fn); fn(state); return () => listeners.delete(fn); }
  };
}
