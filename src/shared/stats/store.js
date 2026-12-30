import { trains, queueRecord, nextTraining, ackTraining } from './training.js';
import { developmentDay, sourceFields } from './source.js';
import { emptyHill, countHill } from './hill.js';
import { origin, requireStatsDomain } from './endpoint.js';
export { origin };
export const revision = '20261222.2-shanhe-1';
// Separate scope for the one-click, participant-only result reports.
export const resultsRevision = '20261222.2-shanhe-results-1';
export const resultsOnly = (permit) => permit?.rev === resultsRevision;
export const allowed = new Set(
  'social player-info card-styles-extra backgrounds shanhetu cards play-assist daily-rewards seckill gaizhu effects skins poker-lobby themes-flow stargazing baisheng appearances ledger recharge audio-schemes sgs-lineup-lab shanhe-run'.split(
    ' '
  )
);
export const dayAt = (t) => new Date(t + 28800000).toISOString().slice(0, 10);
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
export const random = (win) => hex(win.crypto.getRandomValues(new Uint8Array(32)));
export async function hash(win, kind, value) {
  const input = new TextEncoder().encode('sgs-stat-v1|' + kind + '|' + value);
  return hex(new Uint8Array(await win.crypto.subtle.digest('SHA-256', input)));
}
// IndexedDB transactions serialize increments from multiple tabs. This store is deliberately
// outside settings sync. A different installation receives independent random daily tokens.
export async function openJournal(win) {
  const db = await new Promise((resolve, reject) => {
    const r = win.indexedDB.open('sgs-shanhe-run-sharing-v1', 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains('accounts')) r.result.createObjectStore('accounts');
    };
    let blocked = false;
    r.onsuccess = () => (blocked ? r.result.close() : resolve(r.result));
    r.onerror = () => reject(r.error);
    r.onblocked = () => {
      blocked = true;
      reject(Error('blocked'));
    };
  });
  db.onversionchange = () => db.close();
  return {
    close() {
      db.close();
    },
    update(key, fn) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction('accounts', fn ? 'readwrite' : 'readonly'),
          store = tx.objectStore('accounts'),
          q = store.get(key);
        let state;
        tx.oncomplete = () => resolve(state);
        tx.onabort = () => reject(Error('storage'));
        q.onsuccess = () => {
          state = q.result || { days: [], ticket: null, permit: null, revoking: false, delivered: 0 };
          if (fn) {
            try {
              // A stale receipt or duplicate from another tab can finish the
              // transaction without serializing the whole account again.
              if (fn(state) !== false) store.put(state, key);
            } catch {
              tx.abort();
            }
          }
        };
      });
    },
  };
}
const fingerprint = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export function enrolled(s) {
  return (
    !!s &&
    !s.revoking &&
    (s.permit?.rev === revision ||
      (resultsOnly(s.permit) &&
        s.permit.shanhe === true &&
        s.permit.battle === true &&
        s.permit.usage === false &&
        (!s.permit.training || trains(s.permit)))) &&
    s.permit.accept === true &&
    s.permit.overseas === true &&
    fingerprint(s.permit.epoch) &&
    Number.isSafeInteger(s.permit.at) &&
    ['usage', 'battle', 'shanhe'].every((k) => typeof s.permit[k] === 'boolean')
  );
}
export function enable(s, win, at, usage, battle, shanhe = false, rev = revision) {
  if (s.revoking || s.permit) return;
  s.decision = (s.decision || 0) + 1;
  s.permit = { rev, accept: true, overseas: true, usage, battle, shanhe, at, epoch: random(win) };
  s.days = [];
  s.delivered = 0;
  s.last = 0;
  s.skipped = 0;
}
export function clean(s, at) {
  s.days = s.days.filter((row) => row.day >= dayAt(at - 29 * 86400000));
  for (const row of s.days)
    if (row.day < dayAt(at - 2 * 86400000)) {
      row.queue = [];
      row.dirty = false;
      row.plugins = {};
      delete row.received;
      delete row.aiQueue;
      delete row.aiSeen;
    }
}
// Keep malformed events out of the retry queue. Older clients may return strings in a seat or hero field.
function validMatch(m) {
  const count = { 26: 4, 35: 3, 44: 2 }[m?.mode];
  return (
    Number.isInteger(m?.mode) &&
    !!count &&
    fingerprint(m.ref) &&
    Array.isArray(m.rows) &&
    (m.rows.length === 1 || m.rows.length === count) &&
    m.rows.every(
      (row) =>
        Array.isArray(row) &&
        row.length === 4 &&
        row.every(Number.isSafeInteger) &&
        row[0] >= 0 &&
        row[0] <= (m.mode === 26 ? 3 : 7) &&
        [0, 1].includes(row[1]) &&
        row[2] >= 1 &&
        row[2] <= 2147483647 &&
        [0, 1, 255].includes(row[3])
    ) &&
    new Set(m.rows.map((row) => row[0])).size === m.rows.length
  );
}
const participantMatch = (m) => [26, 35].includes(m.mode) && m.rows.length === 1;
export function record(s, win, at, epoch, topic, datum, build) {
  if (build?.channel === 'dev' || !enrolled(s) || s.permit.epoch !== epoch || at < s.permit.at) return false;
  if (
    (topic === 'training' && (!trains(s.permit) || at < s.permit.training.at)) ||
    (topic === 'plugin' && !s.permit.usage) ||
    (topic === 'hill' && !s.permit.shanhe) ||
    (topic === 'battle' &&
      (!s.permit.battle || !validMatch(datum) || (resultsOnly(s.permit) && !participantMatch(datum))))
  )
    return;
  const source = sourceFields(s.permit, build);
  const day = dayAt(at);
  let part = s.days.find((d) => d.day === day);
  if (part && (developmentDay(part) || topic === 'presence')) return false;
  if (!part) {
    part = {
      day,
      token: random(win),
      ...source,
      seq: 0,
      queue: [],
      plugins: {},
      dailyGames: 0,
      hill: emptyHill(),
      dirty: true,
    };
    s.days.push(part);
    s.days.sort((x, y) => x.day.localeCompare(y.day));
    s.days = s.days.slice(-30);
  }
  if (topic === 'presence') return;
  if (topic === 'training') return queueRecord(part, s.permit, at, datum, random(win), source.client);
  if (topic === 'plugin') {
    if (!allowed.has(datum[0]) || ![0, 1].includes(datum[1])) return;
    const [name, type] = datum;
    const a = part.plugins[name] || (part.plugins[name] = [0, 0]);
    a[type] = Math.min(a[type] + 1, type ? 5000 : 3000);
  } else if (topic === 'hill') {
    if (!countHill(part.hill, datum)) return;
  } else if (topic === 'battle') {
    if (part.dailyGames >= 180 || part.queue.length >= 160 || part.queue.some((x) => x.ref === datum.ref)) return false;
    if (part.received?.includes(datum.ref)) return false;
    part.queue.push({ ref: datum.ref, mode: datum.mode, rows: datum.rows, ...source });
    part.dailyGames = (part.dailyGames || 0) + 1;
  } else return;
  // Daily counters share a single token. Keep mixed attribution sticky, even
  // when an offline day is first uploaded after the user changes builds.
  const previous = sourceFields(s.permit, part.client).client;
  if (previous?.version !== source.client?.version || previous?.channel !== source.client?.channel) {
    part.mixedDay = true;
    delete part.client;
  }
  part.seq++;
  part.dirty = true;
}
export function stopSharingBuild(s) {
  delete s.permit.shareBuild;
  // Pending retries must stay unlabelled even after another opt-in.
  for (const d of s.days) {
    if (developmentDay(d)) d.development = true;
    delete d.client;
    delete d.mixedDay;
    for (const q of [d.queue, d.aiQueue]) {
      if (Array.isArray(q)) for (const item of q) if (item && typeof item === 'object') delete item.client;
    }
  }
}
export function beginRemoval(s) {
  s.decision = (s.decision || 0) + 1;
  s.permit = null;
  s.revoking = !!s.days.length;
  s.delivered = 0;
  s.last = 0;
  s.skipped = 0;
  s.days = s.days.map(({ day, token }) => ({ day, token }));
}
export function nextSend(s, platform, today) {
  if (s.revoking) {
    if (s.days.length)
      return { route: 'withdraw', body: { keys: s.days.map(({ day, token }) => ({ day, token })) } };
    return null;
  }
  if (!enrolled(s)) return null;
  // Send today's presence even if the last session closed with an unacknowledged batch.
  const usable = (v) => v.dirty && !developmentDay(v);
  const d = s.days.find((v) => v.day === today && usable(v)) || s.days.find(usable);
  if (!d) return nextTraining(s, today);
  // A delayed match must keep its original source. Never stamp pre-upgrade
  // journal entries with the running build or combine builds in one batch.
  const valid = s.permit.battle
    ? d.queue.filter((m) => validMatch(m) && (!resultsOnly(s.permit) || participantMatch(m)))
    : [];
  const source = sourceFields(s.permit, valid.length ? valid[0].client : d.client);
  // An older queue may already span multiple versions. Only a match
  // supplies its own label; never infer the cumulative source from it.
  const daily = sourceFields(s.permit, d.client).client;
  const mixedDay = s.permit.shareBuild === true && (d.mixedDay === true || valid.some((match) => {
    const { client } = sourceFields(s.permit, match.client);
    return client?.version !== daily?.version || client?.channel !== daily?.channel;
  }));
  const batch = [];
  for (const match of valid) {
    const { client } = sourceFields(s.permit, match.client);
    if (client?.version !== source.client?.version || client?.channel !== source.client?.channel) break;
    batch.push({ ref: match.ref, mode: match.mode, rows: match.rows.map((row) => row.slice(0, 4)) });
    if (d.isolate || batch.length >= 10) break;
  }
  return {
    route: 'submit',
    epoch: s.permit.epoch,
    seq: d.seq,
    body: {
      ...source,
      ...(mixedDay ? { mixedDay: true } : {}),
      notice: s.permit.rev,
      accept: true,
      overseas: true,
      platform,
      day: d.day,
      token: d.token,
      usage: s.permit.usage,
      battle: s.permit.battle,
      shanhe: s.permit.shanhe,
      hill: s.permit.shanhe ? Object.fromEntries(Object.keys(emptyHill()).map((k) => [k, d.hill[k]])) : null,
      plugins: s.permit.usage
        ? Object.fromEntries(
            Object.entries(d.plugins)
              .filter(([k]) => allowed.has(k))
              .map(([id, v]) => [id, [v[0], v[1]]])
          )
        : {},
      matches: batch,
    },
  };
}
// Bad settlements must not indefinitely block daily activity or unrelated valid reports.
export function rejectRound(s, req) {
  if (!enrolled(s) || s.permit.epoch !== req.epoch || !req.body.matches.length) return;
  const d = s.days.find((x) => x.token === req.body.token);
  if (!d) return;
  if (req.body.matches.length > 1) {
    d.isolate = true;
    return;
  }
  const i = d.queue.findIndex((x) => x.ref === req.body.matches[0].ref);
  if (i === -1) return;
  d.queue.splice(i, 1);
  s.skipped = (s.skipped || 0) + 1;
  d.isolate = d.queue.length > 0;
  d.dirty = true;
  d.seq++;
}
export function ack(s, request, at, result) {
  if (request.ai) return ackTraining(s, request, at, result);
  if (request.route === 'withdraw') {
    if (!s.permit && s.revoking && s.days.every((x) => request.body.keys.some((k) => k.token === x.token))) {
      s.days = [];
      s.revoking = false;
    }
    return;
  }
  if (!enrolled(s) || s.permit.epoch !== request.epoch) return;
  const d = s.days.find((x) => x.token === request.body.token);
  if (!d) return;
  const valid = d.queue.filter((m) => validMatch(m) && (!resultsOnly(s.permit) || participantMatch(m)));
  // Both scopes need durable deduplication after an observer rebind. Only
  // participant-only reports count toward the personal results display.
  for (const m of valid) {
    if (!request.body.matches.some((x) => x.ref === m.ref) || d.received?.includes(m.ref)) continue;
    if (!d.received) d.received = [];
    d.received.push(m.ref);
    if (resultsOnly(s.permit)) {
      if (!d.results) d.results = { 26: [0, 0, 0], 35: [0, 0, 0] };
      const outcome = m.rows[0][3];
      d.results[m.mode][outcome === 255 ? 2 : outcome]++;
    }
  }
  const keep = valid.filter((x) => !request.body.matches.some((y) => x.ref === y.ref));
  s.skipped = (s.skipped || 0) + d.queue.length - valid.length;
  s.delivered += valid.length - keep.length;
  s.last = at;
  d.queue = keep;
  if (!keep.length) d.isolate = false;
  if (request.seq === d.seq && !d.queue.length) d.dirty = false;
}
export async function send(win, request, stop, destination = origin) {
  requireStatsDomain(destination);
  if (!['submit', 'withdraw', 'feedback'].includes(request.route)) throw Error('route');
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (stop.aborted) throw Error('cancel');
  stop.addEventListener('abort', abort, { once: true });
  const timer = win.setTimeout(abort, 16000);
  try {
    const r = await win.fetch(destination + '/v1/' + request.route, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request.body),
    });
    const result = await r.json();
    if (!r.ok || result?.ok !== true) throw Error(result?.error || 'retry');
    if (
      (request.ai && (result?.recorded !== 1 || typeof result?.complete !== 'boolean')) ||
      (request.route === 'submit' && !Number.isSafeInteger(result?.recorded)) ||
      (request.route === 'withdraw' && !Number.isSafeInteger(result?.removed))
    )
      throw Error('reply');
    return result;
  } finally {
    win.clearTimeout(timer);
    stop.removeEventListener('abort', abort);
  }
}
export function panelInteraction(ev) {
  if (!ev.isTrusted || ev.target?.closest?.('[data-shr-stats]')) return null;
  const start = ev.target;
  const t = start?.closest?.('button[data-plugin-toggle]');
  if (t) {
    const id = t.dataset.pluginToggle;
    if (
      t.getAttribute('aria-current') === 'true' ||
      t.hasAttribute('data-market-placeholder') ||
      t.disabled ||
      !allowed.has(id)
    )
      return null;
    return [id, 0];
  }
  const btn = start?.closest?.('button');
  if (!btn || btn.disabled || btn.closest('[data-market-placeholder]')) return null;
  const id = btn.closest('[data-plugin-group]')?.dataset.pluginGroup;
  return allowed.has(id) ? [id, 1] : null;
}
