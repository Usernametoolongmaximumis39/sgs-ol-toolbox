import { openRecordTable } from '../shared/indexed-records.js';
import { matchesGithubDigest } from '../shared/github-fetch.js';
import { MICROCLIENT } from './distribution.js';

const stores = new WeakMap();

// Called only after digest verification. Quota/private-mode errors must not
// prevent an already verified page from being used for the current session.
export async function cacheVerifiedPage(win, sha256, data) {
  try { await stores.get(win)?.put(sha256, data); } catch {}
}

export function hasMaterialCache(win) {
  return stores.has(win) || (MICROCLIENT && typeof win.__SGS_TOOLBOX_CONTENT_CACHE__ === 'function');
}

// Explicit downloads and selected external card pages share this store. Lazy access keeps storage
// failures out of startup and leaves the normal network path available.
export function attachMaterialCache(win, scope) {
  let table;
  const db = () => table ??= openRecordTable(win, scope, 'sgs-toolbox-materials', 'files');
  const store = {
    get: key => db().transaction('readonly', (files, read, done) => read(files.get(key), done)),
    put: (key, value) => db().transaction('readwrite', files => files.put(value, key))
  };
  stores.set(win, store);
  scope.add(() => { if (stores.get(win) === store) stores.delete(win); });
  return store;
}

// null means absent, false means present but damaged. The native reader
// already filters corrupt entries, so these appear as absent to the renderer.
export async function cachedMaterial(win, sha256, limit, signal) {
  if (signal.aborted) return null;
  if (MICROCLIENT && typeof win.__SGS_TOOLBOX_CONTENT_CACHE__ === 'function') {
    try {
      const cached = await win.__SGS_TOOLBOX_CONTENT_CACHE__(sha256, limit, signal);
      if (cached instanceof win.ArrayBuffer && cached.byteLength > 0 && cached.byteLength <= limit &&
          await matchesGithubDigest(cached, sha256, win.crypto) && !signal.aborted) return new Uint8Array(cached);
    } catch (_) {}
  }
  const data = await stores.get(win)?.get(sha256);
  if (data === undefined || signal.aborted) return null;
  if (!ArrayBuffer.isView(data) || data.BYTES_PER_ELEMENT !== 1 || !data.byteLength || data.byteLength > limit ||
      !await matchesGithubDigest(data, sha256, win.crypto)) return false;
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}
