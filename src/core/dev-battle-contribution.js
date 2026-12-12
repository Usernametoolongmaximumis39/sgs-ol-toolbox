import { BATTLE_BACKUP_ORIGIN, BATTLE_CONTRIBUTION_ORIGIN, BATTLE_LOOKUP_URL } from '../shared/battle-contributions.js';

const endpoints = new Set(['share', 'unshare', 'contribute']);

export function createDevBattleContribution(win) {
  // A real game uses the same collector and receipts in every edition. Local
  // rehearsals must never fall back to the public service, even on failure.
  if (win.location?.hostname === 'web.sanguosha.com') return createBattleContribution(win);
  return createBattleContribution(win, [BATTLE_CONTRIBUTION_ORIGIN, BATTLE_BACKUP_ORIGIN]);
}

export function createBattleContribution(win, origins = [new URL(BATTLE_LOOKUP_URL).origin]) {
  let preferred = origins[0];
  async function send(path, body, device, signal) {
    if (!endpoints.has(path)) throw new Error('contribution_endpoint');
    const headers = { 'Content-Type': 'application/json' };
    if (device) headers.Authorization = `Bearer ${device}`;
    for (const origin of [preferred, ...origins.filter(origin => origin !== preferred)]) {
      if (signal.aborted) break;
      const request = new AbortController();
      const abort = () => request.abort();
      signal.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(abort, 15000);
      let response, result;
      try {
        response = await win.fetch(`${origin}/api/${path}`, { method: 'POST', headers,
          credentials: 'omit', redirect: 'error', cache: 'no-store', body: JSON.stringify(body), signal: request.signal });
        if (response.ok) result = await response.json();
      } catch { continue; }
      finally { clearTimeout(timer); signal.removeEventListener('abort', abort); }
      if (signal.aborted) break;
      if (response.ok) {
        preferred = origin;
        if (path !== 'contribute') {
          if (result?.ok !== true) throw new Error('contribution_receipt');
          return true;
        }
        if (!['counted', 'published', 'invalid', 'conflicts'].every(key =>
          Number.isSafeInteger(result?.[key]) && result[key] >= 0)) throw new Error('contribution_receipt');
        // Older collectors reject optional roster extensions. Confirm ambiguous
        // batches without those extensions. The collector deduplicates by seat.
        if (result.invalid && !result.conflicts) {
          const own = body.rows.filter(row => !row.roster);
          if (own.length && own.length < body.rows.length) {
            if (device && result.published === own.length && result.invalid === body.rows.length - own.length) return true;
            return send(path, { ...body, rows: own }, device, signal);
          }
        }
        if (result.invalid || result.conflicts) throw new Error('contribution_rejected');
        return true; // A replay of an already accepted batch can add zero rows.
      }
      if (path === 'share' && response.status === 409) return false;
      if (response.status !== 429 && response.status < 500) break;
    }
    if (signal.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
    throw new Error('contribution_request');
  }
  return Object.assign(send, { receiptOrigin: origins[0] });
}
