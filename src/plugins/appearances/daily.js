import { retainedScope, winSummary } from './battle.js';
import { sideOf } from './groups.js';
import { officialHistoryRow } from './history.js';

const DAY = 86400000;
export const BEIJING_OFFSET = 8 * 3600000;
const startOfDay = now => Math.floor((now + BEIJING_OFFSET) / DAY) * DAY - BEIJING_OFFSET;

// The seven-day list can prove an outcome without proving a candidate list
// or the player's turn order. Keep these rows outside the permanent archive.
export function createTodayHistory() {
  const modes = new Map();
  let cached;
  return {
    accept(data, now = Date.now()) {
      const from = startOfDay(now), games = new Map();
      for (const raw of data.rows) {
        const row = officialHistoryRow(raw, data.mode, now);
        if (!row || row.time < from || row.endedAt > now) continue;
        games.set(row.gameId, { ...row, id: 'today:' + row.gameId, source: 'today-history' });
      }
      modes.set(data.mode, games);
      cached = null;
    },
    extra(matches, now = Date.now()) {
      const from = startOfDay(now);
      if (cached?.matches === matches && cached.from === from && cached.now <= now) return cached.rows;
      const games = new Map();
      for (const rows of modes.values()) for (const [id, row] of rows)
        if (row.time >= from && row.endedAt <= now) games.set(id, row);
      if (games.size) for (const local of matches) {
        if (local.gameId) games.delete(String(local.gameId));
        else if (local.time >= from - 120000) {
          // mergeHistory normally links these. If it could not choose a
          // unique opening, don't count a possible duplicate a second time.
          for (const [id, row] of games) {
            if (local.mode !== row.mode || local.rawMode && local.rawMode !== row.rawMode) continue;
            const sameEnd = Math.abs(local.endedAt - row.endedAt) <= 15000;
            const nearStart = local.time >= row.time - 120000 && local.time <= row.time + 30000;
            if (sameEnd || nearStart && local.general?.length === row.general.length &&
              row.general.every(id => local.general.includes(id))) games.delete(id);
          }
        }
        if (!games.size) break;
      }
      cached = { matches, from, now, rows: [...games.values()] };
      return cached.rows;
    }
  };
}
// The controller replaces the array for a new settlement or corrected row.
// Notifications for drafts, names or display changes can reuse the same counts.
const summaries = new WeakMap();
function summarize(matches, from, to, extra) {
  const previous = summaries.get(matches);
  if (previous && previous.extra === extra && previous.from === from && previous.to <= to && to < previous.next) return previous.counts;
  const today = extra ? [...extra] : [];
  let next = Infinity;
  for (const row of matches) {
    const time = row.time; // Same opening time as the plugin's history filter.
    if (!Number.isFinite(time) || time <= 0 || time < from) continue;
    if (time > to) { next = Math.min(next, time); continue; }
    if (retainedScope(row) && sideOf(row) !== 'unknown') today.push(row);
  }
  const { played, wins, losses, draws, unknown, rate } = winSummary(today);
  const last = today.sort((a, b) => a.time - b.time).slice(-10)
    .map(row => [0, 1, 255].includes(row.result) ? row.result : null);
  const counts = { played, wins, losses, draws, unknown, rate, last };
  summaries.set(matches, { from, to, next, counts, extra });
  return counts;
}

export function dailyBattle(view, owner, to = Date.now()) {
  const from = startOfDay(to);
  const blank = status => ({ status, played: 0, wins: 0, losses: 0, draws: 0, unknown: 0, rate: null, last: [], partial: false, from, to });
  if (!owner) return blank('unknown');
  if (owner !== view.owner || view.loading) return blank('loading');
  if (view.blocked) return blank('error');
  const extra = view.history?.extra(view.matches, to);
  const counts = summarize(view.matches, from, to, extra);
  // Old gaps are cumulative. Only attribute them to today when the current
  // session saw one today, or the whole recording period started today.
  const today = time => Number.isFinite(time) && time >= from && time <= to;
  const partial = Boolean(view.failed || today(view.lastGapAt) || (view.gaps > 0 && today(view.startedAt)));
  const status = counts.played ? 'ok' : view.failed ? 'error' : partial ? 'incomplete' : 'empty';
  return { status, ...counts, last: [...counts.last], partial, from, to,
    ...(extra?.length ? { officialOnly: extra.length } : {}) };
}
