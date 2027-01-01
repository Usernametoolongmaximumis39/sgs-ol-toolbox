import { loadYjcmPortrait } from './yjcm.js';
import { loadMobilePortrait } from './mobile-skins.js';
import { createSkinCacheStore } from './cache-store.js';

const keyFor = entry => JSON.stringify(entry.source === 'mobile' ? ['mobile', 3, ...entry.assets, entry.head] : entry.assets);
const diskEntries = 6, diskBytes = 24 * 1024 * 1024;
const recordBytes = record => record.blob.size + (record.seat?.blob?.size ?? 0);

export function createPortraitCache(win, scope) {
  const images = new Map(), loading = new Map();
  const { transaction, close } = createSkinCacheStore(win, scope.signal, {
    name: 'sgs-toolbox-cross-portrait', store: 'portraits', label: '皮肤图片缓存',
  });
  let warmed;

  function retain(key, entry) {
    if (scope.signal.aborted) return;
    images.delete(key);
    images.set(key, entry);
    if (images.size > 3) images.delete(images.keys().next().value);
  }
  async function decodeImage(record, signal) {
    if (!record?.blob || signal.aborted) return;
    const url = win.URL.createObjectURL(record.blob);
    try {
      const image = new win.Image();
      image.src = url;
      await image.decode();
      if (!signal.aborted) return { image, seatBounds: record.seatBounds, focus: record.focus,
        subjects: record.subjects, mobileFramed: record.mobileFramed };
    } finally { win.URL.revokeObjectURL(url); }
  }
  async function decode(record, signal) {
    const [art, seat] = await Promise.all([decodeImage(record, signal),
      record?.seat && decodeImage(record.seat, signal).catch(() => null)]);
    if (art && !signal.aborted) return seat ? { ...art, seat } : art;
  }
  function readRecent() {
    return transaction('readonly', store => store.get('recent')).catch(() => null);
  }
  function warm() {
    return warmed ??= readRecent().then(async record => {
      if (!record?.key || images.has(record.key) || loading.has(record.key) ||
          (record.key.startsWith('["mobile",') && (!record.key.startsWith('["mobile",2,') || !record.mobileFramed))) return;
      const artwork = await decode(record, scope.signal);
      if (artwork && !images.has(record.key) && !loading.has(record.key)) retain(record.key, artwork);
    }).catch(() => {});
  }
  function write(record) {
    void transaction('readwrite', store => {
      const previous = store.get('recent'), request = store.get('history');
      request.onsuccess = () => {
        const history = (request.result ?? []).filter(item => item.key !== record.key);
        const legacy = previous.result;
        if (!request.result && legacy?.blob && legacy.key !== record.key) {
          store.put(legacy, legacy.key);
          history.push({ key: legacy.key, size: recordBytes(legacy) });
        }
        history.push({ key: record.key, size: recordBytes(record) });
        let bytes = history.reduce((total, item) => total + item.size, 0);
        while (history.length > diskEntries || bytes > diskBytes) {
          const { key, size } = history.shift();
          store.delete(key);
          bytes -= size;
        }
        store.put(record, record.key);
        store.put(record, 'recent');
        store.put(history, 'history');
      };
      return request;
    }).catch(() => {});
  }
  function readMemory(key) {
    const artwork = images.get(key);
    if (artwork) retain(key, artwork);
    return artwork;
  }
  async function loadArtwork(key, entry, signal) {
    const record = await transaction('readonly', store => store.get(key)).then(async record => {
      if (!record) {
        const legacy = await readRecent();
        if (legacy?.key === key) record = legacy;
      }
      return record;
    }).catch(() => null);
    const cached = await decode(record, signal).catch(() => null);
    if (signal.aborted) return;
    if (cached && (entry.source !== 'mobile' || cached.mobileFramed)) {
      retain(key, cached);
      return cached;
    }
    const loader = entry.source === 'mobile' ? loadMobilePortrait : loadYjcmPortrait;
    const result = await loader(win, entry, signal, cached && { image: cached.image, blob: record.blob });
    if (!result || signal.aborted) return;
    const { blob, cacheable = true, ...artwork } = result;
    retain(key, artwork);
    if (cacheable && (!cached || artwork.mobileFramed)) {
      const seat = artwork.seat && { blob: artwork.seat.blob, seatBounds: artwork.seat.seatBounds };
      write({ key, blob, seat, seatBounds: artwork.seatBounds, focus: artwork.focus,
        subjects: artwork.subjects, mobileFramed: artwork.mobileFramed });
    }
    return artwork;
  }
  function load(entry, signal) {
    if (signal.aborted || scope.signal.aborted) return Promise.resolve();
    const key = keyFor(entry);
    const cached = readMemory(key);
    if (cached) return Promise.resolve(cached);
    let job = loading.get(key);
    if (!job || job.controller.signal.aborted) {
      const controller = new win.AbortController();
      job = { controller, consumers: 0, result: loadArtwork(key, entry, controller.signal).finally(() => {
        if (loading.get(key) === job) loading.delete(key);
      }) };
      loading.set(key, job);
    }
    job.consumers++;
    return new Promise((resolve, reject) => {
      let settled = false;
      function finish(callback, value) {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', cancel);
        if (--job.consumers === 0 && loading.get(key) === job) job.controller.abort();
        callback(value);
      }
      const cancel = () => finish(resolve);
      signal.addEventListener('abort', cancel, { once: true });
      job.result.then(result => finish(resolve, result), error => finish(reject, error));
    });
  }
  scope.add(() => {
    images.clear();
    for (const job of loading.values()) job.controller.abort();
    loading.clear();
    close();
  });
  return { warm, get: entry => readMemory(keyFor(entry)), load };
}
