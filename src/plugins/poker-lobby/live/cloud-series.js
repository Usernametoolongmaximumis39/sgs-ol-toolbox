import { settlementId } from '../recording-id.js';

const empty = () => ({ rows:[], wins:0, cost:0, income:0 });
function append(stats, p, mode) {
  const win = p.result === 0;
  const row = { number:stats.rows.length+1, win, role:p.role, beans:p.beans };
  if (mode) row.mode = mode;
  return { rows:[row,...stats.rows], wins:stats.wins + Number(win),
    income:stats.income + Math.max(0,p.beans), cost:stats.cost + Math.max(0,-p.beans) };
}

// One local series per successful manual start. A native table may send both
// a game-over notice and a converted result, or omit its game ID entirely.
export function createCloudSeries() {
  const seen = new Set();
  const counted = new WeakSet();
  let stats;
  function clear() {
    seen.clear();
    stats = null;
  }
  function start() {
    clear();
    stats = empty();
  }
  function settle(table, data) {
    const p = data.player;
    if (!stats || !data.settled || !p || p.seat !== table.match.selfSeat || counted.has(table)
        || ![0,1].includes(p.result) || !Number.isSafeInteger(p.beans)) return;
    const id = settlementId(data.settlement);
    if (id && seen.has(id)) return;
    counted.add(table);
    if (id) seen.add(id);
    stats = append(stats, p);
  }
  return { clear, start, settle, view: () => stats };
}

// Local results survive a stopped run and a new pairing on the same page.
// A conversion can supply the amount before the game ID, or vice versa.
export function createLocalSeries() {
  let owner, stats;
  const seen = new Set();
  function bind(id) {
    if (id === owner) return;
    owner = id;
    stats = id ? empty() : null;
    seen.clear();
  }
  function settle(table, data, seat) {
    const p = data.player;
    if (!stats || !data.settled || table.conflict) return;
    const game = settlementId(data.settlement);
    const previous = table.result;
    if (!p || p.seat !== (table.match?.selfSeat ?? seat) || ![0,1].includes(p.result) ||
        (p.beans != null && (!Number.isSafeInteger(p.beans) || (p.result ? p.beans > 0 : p.beans < 0))) ||
        (game && game !== previous?.game && seen.has(game)) ||
        (previous && (previous.result !== p.result || game && previous.game && previous.game !== game ||
          previous.beans != null && p.beans != null && p.beans !== previous.beans))) {
      // Only the current table can receive events. Retract its disputed row.
      if (table.settled) stats = table.before;
      table.settled = false;
      table.conflict = true;
      return;
    }
    const result = table.result ??= { result:p.result };
    if (game) { seen.add(game); result.game = game; }
    result.role ??= p.role;
    if (table.settled || p.beans == null) return;
    result.beans = p.beans;
    table.before = stats;
    stats = append(stats, result, table.mode);
    table.settled = true;
  }
  return { bind, settle, view: id => id && id === owner ? stats : null };
}
