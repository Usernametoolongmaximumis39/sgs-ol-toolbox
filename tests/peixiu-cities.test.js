import assert from 'node:assert/strict';
import test from 'node:test';
import { cityGuide } from '../src/plugins/play-assist/peixiu/cities.js';
import { readBoard } from '../src/plugins/play-assist/peixiu/routes.js';

function liangzhou() {
  return {
    mapId: 11, currentPos: 13, drawnCells: [8],
    mapConfig: {
      name: '梁州', Cells: [3, 4, 7, 8, 9, 12, 13, 14, 18, 19, 20, 24], PreCell: 13,
      RewardCells: [[26, 43], [4, 42], [8, 22], [12, 45], [20, 46]].map(([CellID, RewardID]) => ({ CellID, RewardID })),
      SpecialCells: [[4, 3, 4, 3], [12, 2, 1], [8, 1, 1], [20, 1, 2]]
        .map(([CellID, EffectID, Param1, Param2]) => ({ CellID, EffectID, Param1, Param2 })),
    },
  };
}

test('province and city skills remain separate from the immediate effects of crossing each tile', () => {
  const state = liangzhou();
  const guide = cityGuide({}, state, readBoard(state));
  assert.equal(guide.name, '梁州');
  assert.deepEqual(guide.province, {
    cell: 26, name: '梁州', desc: '你成为【杀】的目标后，使用者弃置一张牌。', effect: '', drawn: false,
  });
  assert.deepEqual(guide.cities.map(({ cell, name, effect, drawn }) => [cell, name, effect, drawn]), [
    [4, '汉中', '向南移3格', false], [8, '巴西', '摸1张', true],
    [12, '绵竹', '回复1点', false], [20, '涪陵', '摸2张', false],
  ]);
  assert.equal(guide.cities[0].desc, '你可以与一名其他角色交换手牌。');
});

test('live reward IDs take precedence without changing native tables or initiating a download', () => {
  const state = liangzhou();
  state.mapConfig.RewardCells[1].RewardID = '80';
  state.mapConfig.RewardCells[2].RewardID = 801;
  const rows = Object.freeze([
    Object.freeze({ ID: 801, name: '新城', desc: '新城效果' }),
    Object.freeze({ ID: '80', name: '武都', desc: '本局说明', text: '典故', spelltip: '发动提示' }),
  ]);
  const calls = [];
  const game = {
    getConfigData(name) { calls.push(name); return { PXreward: rows }; },
    loadConfigData() { calls.push('unexpected download'); },
  };
  const { cities } = cityGuide({ game }, state, readBoard(state));
  assert.deepEqual(calls, ['cha_spellextend']);
  assert.deepEqual(cities.slice(0, 2).map(({ name, desc }) => [name, desc]),
    [['武都', '本局说明'], ['新城', '新城效果']]);
  assert.equal(cities[3].name, '涪陵');
});

test('older cores and consumed native arrays fall back by ID only, never by map or cell', () => {
  const state = liangzhou();
  state.mapConfig.RewardCells[1].RewardID = 80;
  state.mapConfig.RewardCells[2].RewardID = 802;
  delete state.mapConfig.RewardCells[3].RewardID;
  for (const game of [
    { getConfigData() { throw new Error('尚未声明的配置表'); } },
    { getConfigData() { return { PXreward: [] }; } },
  ]) {
    const { cities } = cityGuide({ game }, state, readBoard(state));
    assert.deepEqual(cities[0], {
      cell: 4, name: '武都', desc: '你使用牌无次数限制。', effect: '向南移3格', drawn: false,
    });
    assert.deepEqual(cities.slice(1, 3).map(({ name, desc }) => [name, desc]),
      [['第8格', '技能未知'], ['第12格', '技能未知']]);
  }
});

test('missing reward data preserves visible effects and the same coordinates and progress as the planner', () => {
  const state = {
    currentPos: 43, drawnCells: [53],
    mapConfig: { Cells: [17, 18, 23], SpecialCells: [
      { CellID: 43, EffectID: 1, Param1: 3 },
      { CellID: 53, EffectID: 3, Param1: 1, Param2: 2 },
      { CellID: 17, EffectID: 3, Param1: 0, Param2: 2 },
      { CellID: 26, EffectID: 1, Param1: 99 },
    ] },
  };
  const { province, cities } = cityGuide({}, state, readBoard(state));
  assert.equal(province, null);
  assert.deepEqual(cities.map(({ cell, effect, drawn }) => [cell, effect, drawn]), [
    [17, '效果未知', false], [18, '摸3张', true], [23, '向西移2格', true],
  ]);
  assert.ok(cities.every(city => city.desc === '技能未知'));
});
