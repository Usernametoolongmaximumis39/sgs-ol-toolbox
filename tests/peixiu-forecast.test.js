import assert from 'node:assert/strict';
import test from 'node:test';
import { cityGuide } from '../src/plugins/play-assist/peixiu/cities.js';
import { createForecast, forecastHint } from '../src/plugins/play-assist/peixiu/forecast.js';

function map(name, drawnCells = []) {
  const ids = name === '梁州' ? [[26, 43], [4, 42], [8, 22], [12, 45], [20, 46]]
    : [[26, 18], [9, 16], [11, 48], [17, 17], [19, 15]];
  return cityGuide({}, { drawnCells, mapConfig: {
    name, Cells: ids.slice(1).map(([cell]) => cell),
    RewardCells: ids.map(([CellID, RewardID]) => ({ CellID, RewardID })),
  } });
}

test('forecast counts the province on opening, adding only drawn cities on refresh', () => {
  const forecast = createForecast();
  const guide = map('梁州');
  assert.deepEqual(forecast.observe(guide, '11'), [
    { ...guide.province, source: '梁州', province: true, inferred: false },
  ]);
  const drawn = map('梁州', [12, 12]);
  for (const id of [11, undefined, '11', 0, 11]) {
    const rows = forecast.observe(drawn, id);
    assert.deepEqual(rows.map(row => row.name), ['梁州', '绵竹']);
    assert.ok(rows.every(row => row.source === '梁州' && !row.inferred));
  }
  assert.deepEqual(forecast.observe(map('梁州', [12, 20]), 11).map(row => row.name), ['梁州', '绵竹', '涪陵']);
});

test('a new map keeps the completed one and labels only the unseen cities as inferred', () => {
  const forecast = createForecast();
  const old = map('梁州', [12, 8]);
  const prior = forecast.observe(old, 11);
  prior[1].name = '修改输出';
  old.cities[0].name = '修改输入';
  assert.equal(forecast.observe(null, 0).length, 3);
  const next = map('冀州', [9]);
  const rows = forecast.observe(next, 4);
  assert.equal(rows.length, 7);
  assert.deepEqual(rows.slice(0, 2).map(row => [row.cell, row.source, row.province, row.inferred]),
    [[26, '冀州', true, false], [9, '冀州', false, false]]);
  assert.deepEqual(rows.slice(2).map(row => [row.name, row.inferred]), [
    ['梁州', false], ['汉中', true], ['巴西', false], ['绵竹', false], ['涪陵', true],
  ]);
  assert.deepEqual(forecast.observe(next, '4'), rows);
  forecast.reset();
  assert.deepEqual(forecast.observe(null, null), []);
  assert.deepEqual(forecast.observe(next, 4), rows.slice(0, 2));
});

test('a repeated province does not duplicate skills, and observed draws override guesses', () => {
  const forecast = createForecast();
  forecast.observe(map('梁州', [8]), 11);
  forecast.observe(map('冀州', [9, 11, 17, 19]), 4);
  const repeated = forecast.observe(map('梁州', [4]), 11);
  assert.equal(repeated.length, 10);
  assert.equal(new Set(repeated.map(row => row.name)).size, 10);
  assert.deepEqual(repeated.filter(row => row.inferred).map(row => row.cell), [12, 20]);
  assert.ok(repeated.filter(row => row.source === '冀州').every(row => !row.inferred));
  const again = forecast.observe(map('冀州'), 4);
  assert.equal(again.length, 10);
  assert.deepEqual(again.filter(row => row.inferred).map(row => row.cell), [12, 20]);
});

test('the forecast does not invent missing provinces, unseen maps or unknown skills', () => {
  const forecast = createForecast();
  assert.deepEqual(forecast.observe(cityGuide({}, {}), 11), []);
  const guide = cityGuide({}, { drawnCells: [8], mapConfig: {
    name: '梁州', Cells: [8], RewardCells: [{ CellID: 8, RewardID: 9999 }],
  } });
  const rows = forecast.observe(guide, 11);
  assert.deepEqual(rows, [{ ...guide.cities[0], source: '梁州', province: false, inferred: false }]);
  assert.equal(rows[0].desc, '技能未知');
  assert.deepEqual(forecast.observe({ cities: [] }, 4), rows);
});

test('the end-of-turn hint distinguishes the transition to a random offer', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 11].map(forecastHint),
    ['暂无候选', '预计可选 1 项', '预计 2 选 1', '预计 3 选 1', '4 项中随机出 3 选 1', '11 项中随机出 3 选 1']);
});
