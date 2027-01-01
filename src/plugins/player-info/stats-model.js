import { read } from '../../shared/safe-read.js';

export function statsMode(raw) {
  return ({ 132: { kind: 'rank', tab: 1, record: 26 }, 148: { kind: 'ddz', tab: 9, record: 35 },
    149: { kind: 'ddz', tab: 9, record: 35 }, 160: { kind: 'single', tab: 12, record: 44 } })[raw] || null;
}
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
export function hundredRate(data) {
  const total = count(data?.TotalCount), wins = count(data?.WinCount);
  return total && wins !== null && wins <= total ? (100 * wins / total).toFixed(1) + '%' : null;
}
export function ddzScore(user) {
  const score = read(() => user.Ddz_score) ?? read(() => user.ddz_score);
  return Number.isInteger(score) && score >= -2147483648 && score <= 2147483647 ? score : null;
}
export function ddzRoleRates(data) {
  const rate = v => typeof v === 'string' && /^(?:100(?:\.0+)?|\d{1,2}(?:\.\d+)?)%$/.test(v) ? v : '未知';
  return '地主胜率 ' + rate(data?.DiZhuWinRate) + ' · 农民胜率 ' + rate(data?.NongMinWinRate);
}
export function currentStreak(records, { nativeOrder = false } = {}) {
  if (!Array.isArray(records) || !records.length || records.length > 100) return null;
  const rows = records.map(r => ({ at: r?.GameOverTime, result: r?.GameResult }));
  if (rows.every(r => Number.isFinite(r.at) && r.at > 0)) rows.sort((a, b) => b.at - a.at);
  else if (!nativeOrder || !rows.every(r => r.at == null || r.at === 0)) return null;
  const first = rows[0].result;
  if (first !== 0 && first !== 1) return null;
  let n = 0;
  for (const row of rows) { if (row.result !== first) break; n++; }
  // When the fetched history ends in the same run, its true length is unknown.
  return { count: n, win: first === 0, lowerBound: n === rows.length };
}
export function rankSummary(data, config) {
  const r = data?.curCycData?.curRecord;
  if (!r) return null;
  const wins = count(r.winCnt), losses = count(r.loseCnt);
  const level = r.maxLevel?.level, stars = count(r.maxLevel?.star);
  const cfg = (config?.TTRankCfg || config?.root?.TTRankCfg || []).find(c => Number(c.rankType) === 7);
  const levelRow = cfg?.RankLevelCfg?.Item?.find(c => Number(c.rank ?? c.Rank) === level);
  let name = levelRow?.rankName ?? levelRow?.RankName ?? null;
  if (level >= 21 && stars !== null) {
    const list = String(cfg?.Common?.[0]?.xiaoxiongShow || '').split(';').map(s => s.split(','));
    name = list.find(([max]) => Number(max) >= stars)?.[1] || name;
  }
  return { rate: wins !== null && losses !== null && wins + losses > 0 ? (100 * wins / (wins + losses)).toFixed(1) + '%' : null,
    name, stars, season: data.curCycData.roundId ?? null };
}
export const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const fits = (r, obstacles, stage) => r.x >= (stage.left ?? 0) + 6 && r.y >= (stage.top ?? 0) + 6
  && r.x + r.width <= (stage.right ?? stage.width) - 6 && r.y + r.height <= (stage.bottom ?? stage.height) - 6
  && !obstacles.some(o => overlaps(r, o));
export const STATS_CARD_WIDTHS = [248, 224, 208];
const SIDE_GAP = 12, SIDE_TOP = 6, TOGGLE_INSET = 2;
const inwardSide = (avatar, stage) => avatar.x + avatar.width / 2 < ((stage.left ?? 0) + (stage.right ?? stage.width)) / 2 ? 'right' : 'left';
const sideX = (avatar, direction, gap, width) => direction === 'right' ? avatar.x + avatar.width + gap : avatar.x - width - gap;
function sideGaps(avatar, obstacles, direction, limit) {
  const gaps = obstacles.map(o => direction === 'right' ? o.x + o.width - avatar.x - avatar.width + 8 : avatar.x - o.x + 8);
  return [SIDE_GAP, ...new Set(gaps.filter(gap => gap > SIDE_GAP && gap <= limit))].sort((a, b) => a - b);
}

export function statsToggleOffset(card, size) {
  return { x: card.side === 'right' ? TOGGLE_INSET : card.width - size - TOGGLE_INSET, y: TOGGLE_INSET };
}

export function placeStatsMarker(avatar, obstacles, stage, size, side, inView = () => true) {
  const gap = 4, top = Math.max(6, avatar.y + gap);
  const beside = side === 'right' || side === 'left';
  const direction = beside ? side : inwardSide(avatar, stage);
  const above = avatar.y - size - gap;
  const candidates = [];
  // Keep +/- under the same pointer for adjacent cards. Anchor to the seat
  // even when an expanded card was pushed away by a hand strip.
  if (beside) {
    candidates.push([sideX(avatar, side, SIDE_GAP + TOGGLE_INSET, size), avatar.y + SIDE_TOP + TOGGLE_INSET]);
  } else if (side === 'above') {
    candidates.push([avatar.x + (avatar.width - size) / 2, above]);
  }
  const sides = direction === 'right' ? ['right', 'left'] : ['left', 'right'];
  for (const d of sides) {
    const x = sideX(avatar, d, gap, size);
    for (let i = 0; i < 8 && top + (i + 1) * size <= avatar.y + avatar.height - gap; i++) candidates.push([x, top + i * size]);
  }
  for (const d of sides) candidates.push([d === 'right' ? avatar.x + avatar.width - size - gap : avatar.x + gap, above]);
  for (const [x, y] of candidates) {
    const r = { x, y, width: size, height: size };
    if (fits(r, obstacles, stage) && inView(r)) return r;
  }
  return null;
}

export function placeStats(avatar, obstacles, stage, width = 230, height = 70, allowLift = false) {
  const side = inwardSide(avatar, stage) === 'right' ? ['right', 'left'] : ['left', 'right'];
  const candidates = [];
  for (const direction of side) {
    for (const gap of sideGaps(avatar, obstacles, direction, 240)) candidates.push({ direction, gap });
  }
  candidates.sort((a, b) => a.gap - b.gap || side.indexOf(a.direction) - side.indexOf(b.direction));
  const offsets = [SIDE_TOP, 38, 70];
  if (allowLift && height + SIDE_TOP + 6 > avatar.height)
    offsets.unshift(Math.max((stage.top ?? 0) + 6 - avatar.y, avatar.height - height - 6));
  for (const { direction, gap } of candidates) for (const dy of offsets) {
    const r = { x: sideX(avatar, direction, gap, width), y: avatar.y + dy, width, height };
    if (fits(r, obstacles, stage)) return r;
  }
  return null;
}

export function placeShanheReport(avatar, obstacles, stage, width, height, inView) {
  const x = Math.max((stage.left ?? 0) + 6, Math.min((stage.right ?? stage.width) - width - 6, avatar.x + (avatar.width - width) / 2));
  const side = inwardSide(avatar, stage);
  const positions = [[x, avatar.y - height - 12]];
  for (const direction of [side, side === 'left' ? 'right' : 'left']) {
    for (const dy of [38, 70, SIDE_TOP]) positions.push([sideX(avatar, direction, SIDE_GAP, width), avatar.y + dy]);
  }
  // A full row of portraits may leave no lateral gap. Stay with the actor
  // rather than moving to the far side of a neighbouring player's portrait.
  for (const dy of [12, 42, 72]) positions.push([x, avatar.y + avatar.height + dy]);
  for (const [x, y] of positions) {
    const rect = { x: Math.round(x), y: Math.round(y), width, height };
    if (fits(rect, obstacles, stage) && inView(rect)) return rect;
  }
  return null;
}

export function placeDdzStats(avatar, obstacles, table, height, allowLift = false) {
  const direction = inwardSide(avatar, table);
  const gaps = sideGaps(avatar, obstacles, direction, 96);
  // Leave a little space below the card for the hand strip at the bottom of the portrait.
  const bottomAlignedY = avatar.y + avatar.height - height - 6;
  const top = Math.max((table.top ?? 0) + 6, Math.min(avatar.y + SIDE_TOP, bottomAlignedY));
  const tops = [top, ...new Set(obstacles.map(o => o.y + o.height + 8)
    .filter(y => y > top && y <= Math.min(top + 32, bottomAlignedY)))].sort((a, b) => a - b);
  for (const width of STATS_CARD_WIDTHS) for (const gap of gaps) for (const y of tops) {
    const r = { x: sideX(avatar, direction, gap, width), y, width, height };
    if (fits(r, obstacles, table)) return r;
  }
  for (const width of STATS_CARD_WIDTHS) {
    const x = Math.max((table.left ?? 0) + 6, Math.min((table.right ?? table.width) - width - 6, avatar.x + (avatar.width - width) / 2));
    const r = { x, y: avatar.y - height - 12, width, height };
    if (fits(r, obstacles, table)) return r;
  }
  for (const width of STATS_CARD_WIDTHS) {
    const r = placeStats(avatar, obstacles, table, width, height, allowLift);
    if (r) return r;
  }
  return null;
}
