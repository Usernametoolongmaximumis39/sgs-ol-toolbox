import { settlementId } from '../recording-id.js';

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
    stats = { rows:[], wins:0, cost:0, income:0 };
  }
  function settle(table, data) {
    const p = data.player;
    if (!stats || !data.settled || !p || p.seat !== table.match.selfSeat || counted.has(table)
        || ![0,1].includes(p.result) || !Number.isSafeInteger(p.beans)) return;
    const id = settlementId(data.settlement);
    if (id && seen.has(id)) return;
    counted.add(table);
    if (id) seen.add(id);
    const win = p.result === 0;
    const row = { number:stats.rows.length+1, win, role:p.role, beans:p.beans };
    stats = { rows:[row,...stats.rows], wins:stats.wins + Number(win),
      income:stats.income + Math.max(0,p.beans), cost:stats.cost + Math.max(0,-p.beans) };
  }
  return { clear, start, settle, view: () => stats };
}
