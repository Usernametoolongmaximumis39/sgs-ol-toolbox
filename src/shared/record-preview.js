export const sizes = [30, 100, 200];
export const orders = ['newest', 'oldest', 'longest', 'shortest'];
export const recordTime = row => row.at ?? row.endedAt ?? row.frameAt ?? row.time;
export const winRate = ({ wins, losses }) => wins + losses ? wins / (wins + losses) : null;

// A history contains many repeats of the same item, mode and general names.
// Keep both hits and misses for this search only, even when reading a large backup.
export function createRecordNameMatcher(query) {
  const results = new Map();
  return name => {
    const cached = results.get(name);
    if (cached !== undefined) return cached;
    const matches = name.toLocaleLowerCase('zh-CN').includes(query);
    if (results.size < 4096) results.set(name, matches);
    return matches;
  };
}

// Operate on the entire filtered set before paging. A missing duration always sorts last.
export function orderRecords(rows, order) {
  const byDate = (a, b) => (recordTime(b) || 0) - (recordTime(a) || 0);
  if (order === 'oldest') return rows.sort((a, b) => byDate(b, a));
  if (order === 'longest' || order === 'shortest') {
    const sign = order === 'longest' ? -1 : 1;
    return rows.sort((a, b) => Number(a.duration == null) - Number(b.duration == null) ||
      sign * (a.duration - b.duration) || byDate(a, b));
  }
  return rows.sort(byDate);
}

function outcome(stats, result) {
  if (result === 0) stats.wins++;
  else if (result === 1) stats.losses++;
  else if (result === 255) stats.draws++;
  else stats.unknown++;
}

export function summarizeBattles(rows) {
  const summary = { matches: 0, frames: 0, wins: 0, losses: 0, draws: 0, unknown: 0, frameOnly: 0 };
  for (const row of rows) {
    if (row.frame?.length || row.frame?.general?.length) summary.frames++;
    if (row.frameOnly) { summary.frameOnly++; continue; }
    summary.matches++;
    outcome(summary, row.result);
  }
  return summary;
}

// One appearance per distinct general in each game. Never credit an unplayed candidate.
export function playedGenerals(rows, lookup) {
  const groups = new Map();
  for (const row of rows) {
    if (row.frameOnly) continue;
    const ids = row.generalIds ?? row.general;
    const mode = lookup ? lookup.mode(row.mode) : row.mode;
    const seen = new Set();
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (seen.has(id)) continue;
      seen.add(id);
      const key = mode + ':' + id;
      let stat = groups.get(key);
      if (!stat) {
        stat = { id, name: lookup ? lookup.name(id) : row.generals[i], mode, played: 0, wins: 0, losses: 0, draws: 0, unknown: 0 };
        groups.set(key, stat);
      }
      stat.played++;
      outcome(stat, row.result);
    }
  }
  return [...groups.values()].sort((a, b) => b.played - a.played || b.wins - a.wins || a.id - b.id);
}
