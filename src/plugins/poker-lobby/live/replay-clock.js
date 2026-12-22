const clockKey = 'sgs:official-replay:next-v1';
const interval = () => 7000 + Math.floor(Math.random() * 3001);
export function nextReplayDelay(win) {
  try {
    const now = Date.now();
    const until = Math.max(Number(win.localStorage.getItem(clockKey)),Number(win.localStorage.getItem(clockKey + ':405')));
    if (Number.isFinite(until) && until > now) return Math.min(until-now,2147483647);
  } catch {}
  return interval();
}

// The clock is per browser origin and shared by all profiles and tabs.
// Reserve the failure interval before sending, so closing a tab cannot reset it.
export async function replayFetch(win, url, options, lookup, current) {
  const request = async () => {
    const storage = win.localStorage;
    const now = Date.now();
    if (!current()) return null;
    const cooldown = Number(storage.getItem(clockKey + ':405'));
    const next = Number(storage.getItem(clockKey));
    if (!Number.isFinite(cooldown) || now < cooldown || (lookup && (!Number.isFinite(next) || now < next))) return null;
    const due = now + interval(), skip = interval();
    const failed = () => storage.setItem(clockKey, String(Math.max(due,Date.now()) + skip));
    if (lookup) failed();
    let res;
    try { res = await win.fetch(url, options); }
    catch (error) { if (lookup) failed(); throw error; }
    if (res.status === 405) {
      const after = res.headers.get('retry-after') || '';
      const at = Date.now();
      const wait = /^\d+$/.test(after) ? at + Number(after) * 1000 : Date.parse(after);
      storage.setItem(clockKey + ':405', String(Math.max(at + 7200000, Number.isFinite(wait) ? wait : 0)));
    } else if (lookup) {
      if (res.status === 200) storage.setItem(clockKey, String(due));
      else failed();
    }
    return res;
  };
  if (win.navigator?.locks?.request) return win.navigator.locks.request(clockKey, {signal:options.signal}, request);
  // Browser environments without a durable shared clock must defer to manual import.
  return null;
}
