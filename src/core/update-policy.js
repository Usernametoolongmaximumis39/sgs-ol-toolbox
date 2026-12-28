import { compareVersions } from '../market/updates.js';

const DAY = 86400000;
const valid = v => typeof v === 'string' && /^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(v);
const time = (v, now) => Number.isSafeInteger(v) && v > 0 && v <= now ? v : 0;

export function updateState(saved, current, now, version, beta = false) {
  const checked = time(saved?.checked, now);
  const first = time(saved?.first, now) || checked || now;
  const newer = v => valid(v) && compareVersions(v, current) > 0;
  const pending = newer(saved?.target) && time(saved.since, now);
  const state = { first, checked: valid(version) ? now : checked };
  // Keep the first outstanding release even if later catalogs advance.
  if (pending) Object.assign(state, { target: saved.target, since: saved.since });
  else if (newer(version)) Object.assign(state, { target: version, since: now });
  const age = now - (state.checked || first);
  const reason = state.since && now - state.since >= 30 * DAY ? 'upgrade'
    : age >= 7 * DAY ? 'offline' : '';
  return { state, reason, due: !state.checked || age >= (beta ? 2 * DAY : 7 * DAY - 3600000) };
}

export function watchUpdates({ scope, win, settings, key, current, check, change, now = Date.now, beta = false }) {
  let memory, busy = false, retry = 0, previous;
  function tick(version) {
    if (scope.closed) return;
    const at = now();
    const saved = settings.get(key, memory);
    const { state, reason, due } = updateState(saved, current, at, version, beta);
    memory = state;
    if (JSON.stringify(saved) !== JSON.stringify(state)) {
      try { settings.set(key, state, true); } catch { /* retain session state */ }
    }
    if (previous !== reason) {
      previous = reason;
      change(reason, state);
    }
    if (!due || busy || at < retry || win.navigator.onLine === false) return;
    busy = true;
    retry = at + 15 * 60000;
    Promise.resolve().then(check).then(value => tick(value), () => {}).finally(() => { busy = false; });
  }
  scope.interval(() => tick(), 60000);
  scope.listen(win, 'online', () => { retry = 0; tick(); });
  scope.listen(win, 'pageshow', () => tick());
  scope.listen(win, 'storage', event => { if (event.key === settings.prefix + key) tick(); });
  scope.listen(win.document, 'visibilitychange', () => { if (!win.document.hidden) tick(); });
  tick();
  return version => { if (valid(version)) tick(version); };
}
