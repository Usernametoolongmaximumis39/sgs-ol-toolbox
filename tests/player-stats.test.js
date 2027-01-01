import test from 'node:test';
import assert from 'node:assert/strict';
import { statsMode, hundredRate, ddzScore, ddzRoleRates, currentStreak, rankSummary, placeDdzStats, placeStats, placeStatsMarker, statsToggleOffset } from '../src/plugins/player-info/stats-model.js';
import { officerTone, officerColor } from '../src/plugins/player-info/officer-style.js';
test('officer colors follow user groups including three commander ranks and separate golden protector', () => {
  for (const name of ['骁卒','校尉','郎将','偏将军']) assert.equal(officerTone(name), 'gray');
  for (const name of ['将军','上将军','国护军','骠骑将军']) assert.equal(officerTone(name), 'purple');
  assert.equal(officerTone('卫将军'), 'green'); assert.equal(officerTone('车骑将军'), 'blue');
  assert.equal(officerTone('国都护'), 'gold');
  for (const name of ['大将军','大司马']) assert.equal(officerTone(name), 'red');
  assert.equal(officerTone('官阶未知'), null);
  assert.notEqual(officerColor('大司马','#ffffff','fallback'), officerColor('大司马','#201e1a','fallback'));
  assert.equal(officerColor('官阶未知','#ffffff','fallback'), 'fallback');
});
test('only native ranked, single rider and normal DDZ modes have player statistics', () => {
  for (const n of [132, 148, 149, 160]) assert.ok(statsMode(n));
  for (const n of [26, 35, 44, 73, 74, 175, 133, undefined]) assert.equal(statsMode(n), null);
});
test('DDZ reads only the seated player’s signed score and preserves a real zero', () => {
  assert.equal(ddzScore({ Ddz_score: 0, ddz_score: 42 }), 0);
  assert.equal(ddzScore({ ddz_score: -2147483648 }), -2147483648);
  assert.equal(ddzScore({ get Ddz_score() { throw Error(); }, ddz_score: 2147483647 }), 2147483647);
  assert.equal(ddzScore({ Score: 1, ddzWeeklyScore: 2, DDZScore: 3, total_score: 4 }), null);
  for (const value of [null, undefined, '', '12', true, 1.5, NaN, Infinity, -2147483649, 2147483648])
    assert.equal(ddzScore({ Ddz_score: value }), null);
});
test('hundred rate uses combined wins over total, never average of landlord and farmer percentages', () => {
  assert.equal(hundredRate({ WinCount: 62, TotalCount: 100, DiZhuWinRate: '72%', NongMinWinRate: '56%' }), '62.0%');
  assert.equal(hundredRate({ WinCount: 0, TotalCount: 100 }), '0.0%');
  for (const d of [{}, { WinCount: 0, TotalCount: 0 }, { WinCount: 120, TotalCount: 100 }]) assert.equal(hundredRate(d), null);
});
test('streak sorts newest first and stops at changed, drawn or unknown results', () => {
  const rows = [[2, 1], [5, 0], [4, 0], [3, 255]].map(([GameOverTime, GameResult]) => ({ GameOverTime, GameResult }));
  assert.deepEqual(currentStreak(rows), { count: 2, win: true, lowerBound: false });
  assert.deepEqual(currentStreak([{ GameOverTime: 10, GameResult: 1 }]), { count: 1, win: false, lowerBound: true });
  assert.equal(currentStreak([{ GameOverTime: 10, GameResult: 255 }]), null);
  assert.equal(currentStreak([{ GameResult: 0 }]), null);
});
test('native redacted records retain result order without timestamps; mixed missing times stay unknown', () => {
  const rows = [1, 1, 1, 0].map(GameResult => ({ GameOverTime: 0, GameResult }));
  assert.equal(currentStreak(rows), null);
  assert.deepEqual(currentStreak(rows, { nativeOrder: true }), { count: 3, win: false, lowerBound: false });
  assert.equal(currentStreak([{ GameOverTime: 10, GameResult: 0 }, { GameOverTime: 0, GameResult: 0 }], { nativeOrder: true }), null);
});
test('rank uses current season, official star thresholds, and preserves unknowns', () => {
  const config = { TTRankCfg: [{ rankType: 7, RankLevelCfg: { Item: [{ Rank: 21, RankName: '枭雄' }] },
    Common: [{ xiaoxiongShow: '24,无双枭雄,21;49,无双枭雄,22;99,盖世枭雄,23' }] }] };
  const data = { curCycData: { roundId: 11, curRecord: { winCnt: 127, loseCnt: 66, maxLevel: { level: 22, star: 44 } } } };
  assert.deepEqual(rankSummary(data, config), { rate: '65.8%', name: '无双枭雄', stars: 44, season: 11 });
  assert.equal(rankSummary({}, config), null);
});
test('panels stay at portrait sides, avoid teammate hand strip and never overlap another panel', () => {
  const avatar = { x: 250, y: 90, width: 135, height: 172 }, stage = { width: 1280, height: 800 };
  const bar = { x: 200, y: 262, width: 500, height: 90 };
  const a = placeStats(avatar, [avatar, bar], stage); assert.ok(a); assert.equal(a.x, 397); assert.ok(a.y + a.height < bar.y);
  const b = placeStats(avatar, [avatar, bar, a], stage); assert.ok(b); assert.ok(b.x + b.width <= a.x || b.y >= a.y + a.height);
  assert.equal(placeStats(avatar, [{ x: 0, y: 0, width: 1280, height: 800 }], stage), null);
});
test('left and right teammates avoid actual vertical native hand strip in mirrored layouts', () => {
  const stage = { width: 1280, height: 800 };
  for (const [x, handX] of [[5, 145], [930, 866]]) {
    const avatar = { x, y: 280, width: 135, height: 172 }, bar = { x: handX, y: 340, width: 59, height: 100 };
    const p = placeStats(avatar, [avatar, bar], stage); assert.ok(p);
    assert.ok(p.x + p.width <= bar.x || p.x >= bar.x + bar.width || p.y + p.height <= bar.y || p.y >= bar.y + bar.height);
  }
});

test('DDZ prefers the inside of the table in mirrored layouts and clears the hand strip with lamps', () => {
  const table = { width: 1012, height: 800 };
  for (const [x, handX, idealX] of [[110, 250, 316], [855, 795, 539]]) {
    const avatar = { x, y: 280, width: 135, height: 172 };
    const hand = { x: handX, y: 290, width: 58, height: 160 };
    const handBelow = { x: x - 180, y: 450, width: 495, height: 110 };
    const card = placeDdzStats(avatar, [avatar, hand, handBelow], table, 204);
    assert.deepEqual(card, { x: idealX, y: 242, width: 248, height: 204 });
  }
});

test('DDZ can use the clear space above an avatar when its side is blocked', () => {
  const table = { width: 850, height: 600 };
  const avatar = { x: 695, y: 280, width: 135, height: 172 };
  const hand = { x: 0, y: 275, width: 690, height: 175 };
  assert.deepEqual(placeDdzStats(avatar, [avatar, hand], table, 204), { x: 596, y: 64, width: 248, height: 204 });
});

test('collapsed stats stay at the portrait edge and mirror towards the table', () => {
  const stage = { width: 1280, height: 800 }, size = 28;
  const left = { x: 20, y: 40, width: 270, height: 172 }, right = { ...left, x: 990 };
  assert.deepEqual(placeStatsMarker(left, [left], stage, size), { x: 294, y: 44, width: 28, height: 28 });
  assert.deepEqual(placeStatsMarker(right, [right], stage, size), { x: 958, y: 44, width: 28, height: 28 });

  const tip = { x: 290, y: 40, width: 50, height: 32 };
  assert.deepEqual(placeStatsMarker(left, [left, tip], stage, size), { x: 294, y: 72, width: 28, height: 28 });
  const selection = { ...tip, height: 140 };
  assert.deepEqual(placeStatsMarker(left, [left, selection], stage, size), { x: 258, y: 8, width: 28, height: 28 });
  assert.equal(placeStatsMarker(left, [left, selection, { x: 0, y: 0, width: 320, height: 40 }], stage, size), null);
});

test('paired seats collapse on the card side with one shared +/- target, not in the gap between players', () => {
  const stage = { width: 1280, height: 800 }, size = 28;
  const left = { x: 370, y: 18, width: 135, height: 172 }, right = { ...left, x: 580 };
  const obstacles = [left, right];
  for (const [avatar, side, x] of [[left, 'left', 328], [right, 'right', 729]]) {
    const card = placeDdzStats(avatar, obstacles, stage, 110);
    const toggle = statsToggleOffset({ ...card, side }, size);
    const dot = placeStatsMarker(avatar, obstacles, stage, size, side);
    assert.deepEqual(dot, { x, y: 26, width: 28, height: 28 });
    assert.deepEqual([card.x + toggle.x, card.y + toggle.y], [dot.x, dot.y]);
    obstacles.push(dot);
  }
});

test('markers follow the original side around a hand or viewport edge and use the top for a card above', () => {
  const table = { width: 1012, height: 800 }, size = 28;
  const avatar = { x: 855, y: 340, width: 135, height: 172 };
  const hand = { x: 790, y: 345, width: 64, height: 103 };
  assert.deepEqual(placeStatsMarker(avatar, [avatar, hand], table, size, 'left'),
    { x: 823, y: 456, width: 28, height: 28 });
  assert.deepEqual(placeStatsMarker(avatar, [avatar], table, size, 'left', r => r.y >= 370),
    { x: 823, y: 372, width: 28, height: 28 });
  assert.deepEqual(placeStatsMarker(avatar, [avatar], table, size, 'above'),
    { x: 908.5, y: 308, width: 28, height: 28 });
  assert.equal(placeStatsMarker(avatar, [avatar], table, size, 'left', () => false), null);
});

test('DDZ role rates preserve zero and missing percentages', () => {
 assert.equal(ddzRoleRates({DiZhuWinRate:'72%',NongMinWinRate:'56%'}), '地主胜率 72% · 农民胜率 56%');
 assert.equal(ddzRoleRates({DiZhuWinRate:'0%',NongMinWinRate:'100%'}), '地主胜率 0% · 农民胜率 100%');
 assert.equal(ddzRoleRates({DiZhuWinRate:'101%'}), '地主胜率 未知 · 农民胜率 未知');
});
