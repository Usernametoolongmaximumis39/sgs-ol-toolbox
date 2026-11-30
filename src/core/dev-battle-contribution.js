import { BATTLE_BACKUP_ORIGIN, BATTLE_CONTRIBUTION_ORIGIN } from '../shared/battle-contributions.js';

const endpoints = new Set(['share', 'unshare', 'contribute']);

export function createDevBattleContribution(win) {
  let preferred = BATTLE_CONTRIBUTION_ORIGIN;
  return async (path, body, device, signal) => {
    if (!endpoints.has(path)) throw new Error('contribution_endpoint');
    const headers = { 'Content-Type': 'application/json' };
    if (device) headers.Authorization = `Bearer ${device}`;
    const alternate = preferred === BATTLE_CONTRIBUTION_ORIGIN ? BATTLE_BACKUP_ORIGIN : BATTLE_CONTRIBUTION_ORIGIN;
    for (const origin of [preferred, alternate]) {
      signal.throwIfAborted();
      let response;
      try {
        const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(6500)]);
        response = await win.fetch(`${origin}/api/${path}`, { method: 'POST', headers,
          credentials: 'omit', redirect: 'error', cache: 'no-store', body: JSON.stringify(body), signal: requestSignal });
      } catch { continue; }
      if (response.ok) { preferred = origin; return true; }
      if (path === 'share' && response.status === 409) return false;
      if (response.status !== 429 && response.status < 500) break;
    }
    signal.throwIfAborted();
    throw new Error('contribution_request');
  };
}
