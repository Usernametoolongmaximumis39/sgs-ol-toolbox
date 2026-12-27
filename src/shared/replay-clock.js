const clockKey = 'sgs:official-replay:next-v1';
const interval = () => 7000 + Math.floor(Math.random() * 3001);
export function replayWait(win) {
  try {
    const now = Date.now();
    const until = Math.max(Number(win.localStorage.getItem(clockKey)),Number(win.localStorage.getItem(clockKey + ':405')));
    if (Number.isFinite(until) && until > now) return Math.min(until-now,2147483647);
  } catch {}
  return 0;
}

export function nextReplayDelay(win) {
  return replayWait(win) || interval();
}

export function coolingDown(win) {
  try { return Number(win.localStorage.getItem(clockKey + ':405')) > Date.now(); }
  catch { return false; }
}

export function replayCooldown(win, after) {
  const at = Date.now(), storage = win.localStorage;
  const wait = /^\d+$/.test(after) ? at + Number(after) * 1000 : Date.parse(after);
  storage.setItem(clockKey + ':405', String(Math.max(at + 7200000, Number.isFinite(wait) ? wait : 0,
    Number(storage.getItem(clockKey + ':405')) || 0)));
}

// Serialize status observation even across separately bundled plugins. On
// older clients the native queue still works, without patching shared HTTP.
export function withReplayLock(win, signal, current, run) {
  const lookup = () => signal?.aborted || !current() || coolingDown(win) ? null : run();
  return win.navigator?.locks?.request ? win.navigator.locks.request(clockKey, { signal }, lookup) : lookup();
}

// Reserve the cloud failure interval before sending, so closing a tab cannot reset it.
export async function replayRequest(win, signal, lookup, current, run) {
  const request = async () => {
    const storage = win.localStorage;
    const now = Date.now();
    if (signal?.aborted || !current()) return null;
    const cooldown = Number(storage.getItem(clockKey + ':405'));
    const next = Number(storage.getItem(clockKey));
    if (!Number.isFinite(cooldown) || now < cooldown || (lookup && (!Number.isFinite(next) || now < next))) return null;
    const delay = interval(), skip = interval();
    let due = now + delay;
    const failed = () => storage.setItem(clockKey, String(Math.max(due,Date.now()) + skip));
    if (lookup) failed();
    let res;
    // Native ticket acquisition can precede the HTTP request. Anchor the
    // same reservation again at actual send time, without a second lookup.
    const sent = () => { due = Date.now() + delay; failed(); };
    try { res = await run(sent); }
    catch (error) { if (lookup) failed(); throw error; }
    if (res.status === 405) {
      replayCooldown(win,res.headers.get('retry-after') || '');
    } else if (lookup) {
      if (res.status === 200) storage.setItem(clockKey, String(due));
      else failed();
    }
    return res;
  };
  if (win.navigator?.locks?.request) return win.navigator.locks.request(clockKey, {signal}, request);
  // Browser environments without a durable shared clock can still deliver cached files.
  return null;
}
