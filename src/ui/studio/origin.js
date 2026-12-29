import { compareVersions } from '../../market/updates.js';
import { BETA } from '../../core/distribution.js';

import { DAY, readPreference } from './origin-data.js';
export { HOME, REPOSITORY, FREE_ORIGIN, DAY, readPreference } from './origin-data.js';
export const ORIGIN_KEY = BETA ? 'originNotice.beta.v1' : 'originNotice.v1';
const HOUR = 3600000;
const validVersion = value => typeof value === 'string' && /^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(value);
const timestamp = (value, now) => Number.isFinite(value) && value > 0 && value <= now ? value : 0;

export function freshCatalog(response, now = Date.now()) {
  if (!response || response.status !== 200 || response.fromCache || response.redirected) return false;
  const { headers } = response;
  if (typeof headers?.get !== 'function' || /(?:110|111)\b/.test(headers.get('warning') || '')) return false;
  const age = Number(headers.get('age') || 0);
  if (!Number.isFinite(age) || age < 0 || age > HOUR / 1000) return false;
  const date = headers.get('date');
  return date ? Math.abs(Date.parse(date) - now) <= HOUR : !!headers.get('x-github-request-id');
}

export function versionReceipt(version, response, at = Date.now()) {
  if (!validVersion(version) || !freshCatalog(response, at)) return;
  return { version, at, network: true,
    receipt: response.headers.get('x-github-request-id') || response.headers.get('date') };
}

// Version reminders are local. This module never requests a catalog and does
// not treat a dev catalog, cached download or new installation as verification.
export function createOrigin({ settings, current, now = Date.now, online = () => true }) {
  const listeners = new Set();
  const read = () => readPreference(settings, ORIGIN_KEY) ?? { schema: -1 };
  const newer = value => validVersion(value) && validVersion(current) && compareVersions(value, current) > 0;

  function store(patch) {
    const state = read();
    if (state.schema != null && state.schema !== 1) return false;
    try { settings.set(ORIGIN_KEY, { ...state, schema: 1, ...patch }); }
    catch { return false; }
    for (const fn of listeners) fn();
    return true;
  }

  function snapshot() {
    const state = read(), time = now();
    const since = timestamp(state.since, time);
    const verified = validVersion(state.version) ? timestamp(state.verified, time) : 0;
    const stale = time - (verified || since || time) >= 14 * DAY;
    return {
      current, since, verified, version: verified ? state.version : '',
      healthy: !!verified && !stale, stale, pending: newer(state.downloaded) ? state.downloaded : '',
      muted: state.muted === true, preserved: state.schema === -1, last: timestamp(state.last, time),
    };
  }

  function accept({ version, at, network, receipt } = {}) {
    const state = read(), time = now();
    const id = String(receipt || '').slice(0, 100);
    const recent = Array.isArray(state.recent) ? state.recent.slice(-12) : [];
    if (!online() || !network || !validVersion(version) || !timestamp(at, time) ||
        time - at > HOUR || at <= timestamp(state.verified, time) ||
        id && (id === state.receipt || recent.includes(id))) return false;
    return store({
      verified: at, version, receipt: id, recent: id ? [...recent, id].slice(-12) : recent,
      ...(snapshot().stale ? { last: time } : {}),
    });
  }

  function catalog(value, response) {
    const receipt = versionReceipt(value?.core?.version, response, now());
    return !!receipt && accept(receipt);
  }

  function downloaded(version) {
    if (version && !validVersion(version)) return false;
    const target = newer(version) ? version : '';
    if ((read().downloaded || '') === target) return false;
    return store({ downloaded: target, downloadedAt: target ? now() : 0 });
  }

  function mute(value) {
    if (value && !snapshot().healthy) return false;
    return store({ muted: !!value });
  }

  function claim(idle) {
    if (!idle) return;
    const { since, muted, last, stale, healthy, pending } = snapshot(), time = now();
    if (!since || time - since < 2 * DAY || last && time - last < (stale ? 30 : 90) * DAY) return;
    if (pending && time - timestamp(read().downloadedAt, time) < 14 * DAY) return;
    if (!stale && (!healthy || muted)) return;
    if (store({ last: time })) return stale ? 'unconfirmed' : 'free';
  }

  const started = now();
  if (!timestamp(read().since, started)) store({ since: started });
  if (read().downloaded && !newer(read().downloaded)) downloaded('');
  return {
    snapshot, accept, catalog, downloaded, mute, claim,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
