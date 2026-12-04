import { verifiedBytes } from './verified-resource.js';

export function createAudioAssets(win) {
  const entries = new Map();

  function ready(source) {
    return typeof source === 'string' ? source : entries.get(source)?.url;
  }

  function request(scheme, source, { limit, loaded, failed }) {
    if (!source || typeof source === 'string') return;
    const existing = entries.get(source);
    if (existing) return existing.pending;
    const controller = new AbortController();
    const entry = { scheme, controller, url: '' };
    entries.set(source, entry);
    entry.pending = verifiedBytes(win, source, controller.signal, limit, 15000, '音频').then(bytes => {
      if (controller.signal.aborted) return;
      entry.url = win.URL.createObjectURL(new win.Blob([bytes], { type: 'audio/mpeg' }));
      loaded?.();
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (entries.get(source) === entry && !entry.url) entries.delete(source);
      failed?.(error);
    });
    return entry.pending;
  }

  function keep(music, voice) {
    for (const [source, entry] of entries) {
      if (entry.scheme === music || entry.scheme === voice) continue;
      entries.delete(source);
      entry.controller.abort();
      if (entry.url) {
        win.Laya?.SoundManager?.disposeSoundIfNotUsed?.(entry.url);
        win.URL.revokeObjectURL(entry.url);
      }
    }
  }

  return { ready, request, keep };
}
