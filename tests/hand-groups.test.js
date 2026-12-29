import test from 'node:test';
import assert from 'node:assert/strict';
import { compareHandTypes, handTypeKey, groupedHandLayout, handGroup, smartHandMode } from '../src/plugins/cards/hand-order.js';
import { sortHand } from '../src/plugins/cards/native.js';

const names = ['杀', '火杀', '闪', '桃', '酒', '新基本牌', '顺手牵羊', '过河拆桥', '无中生有', '铁索连环', '决斗', '南蛮入侵', '万箭齐发', '火攻', '无懈可击', '五谷丰登', '桃园结义', '借刀杀人', '乐不思蜀', '兵粮寸断', '闪电', '新锦囊', '装备甲', '装备乙'];
const cards = names.map((CardName, i) => ({ CardId: i + 1, CardName, CardBaseType: i >= 22 ? 8 : i >= 6 ? 4 : 2 }));
test('requested ten groups and within-group card priorities, including native attribute Sha', () => {
  const shuffled = cards.slice().reverse();
  shuffled.sort((a, b) => compareHandTypes(a, b) || a.CardId - b.CardId);
  assert.deepEqual(shuffled.map(c => c.CardName), names);
  assert.deepEqual(handTypeKey({ CardName: '杀', FirstIndexSkillID: 1, SubType: 7 }), [0, 1]);
  assert.deepEqual(handTypeKey({ CardName: '杀', FirstIndexSkillID: 1, SubType: 0 }), [0, 0]);
  assert.deepEqual(handTypeKey({ CardName: '新锦囊', IsJinNangCard: true }), [8, 0]);
});
test('native sort sees final order before sync and restores comparator even on errors', () => {
  const equipmentOrder = (a, b) => b.CardId - a.CardId;
  const seat = { HandCards: cards.slice().reverse(), SortHandCardsCompare: equipmentOrder };
  let synced;
  const hand = { seat, cardUis: seat.HandCards.map(Card => ({ Card, Selected: Card.CardId === 4 })),
    SortNormalCards() {
      seat.HandCards.sort(seat.SortHandCardsCompare);
      this.cardUis.sort((a, b) => seat.SortHandCardsCompare(a.Card, b.Card));
      synced = this.cardUis.map(ui => ui.Card.CardName);
    } };
  assert.equal(sortHand({ getSelfSeatUI: () => ({ cardContainer: hand }) }, 'type'), true);
  assert.deepEqual(synced, [...names.slice(0, -2), '装备乙', '装备甲']);
  assert.equal(seat.SortHandCardsCompare, equipmentOrder);
  assert.equal(hand.cardUis.find(ui => ui.Card.CardId === 4).Selected, true);
  hand.SortNormalCards = () => { throw new Error('native failure'); };
  assert.throws(() => sortHand({ getSelfSeatUI: () => ({ cardContainer: hand }) }, 'type'), /native failure/);
  assert.equal(seat.SortHandCardsCompare, equipmentOrder);
});
test('quarter-card gaps shrink continuously before cards overlap and never overflow', () => {
  const hand = ['杀', '杀', '闪', '桃'].map(CardName => ({ Card: { CardName } }));
  const roomy = groupedHandLayout(hand, 'type', 600, 100, 1);
  assert.equal(roomy.gap, 25);
  assert.deepEqual(roomy.positions, [0, 101, 227, 353]);
  assert.equal(groupedHandLayout(hand, 'type', 423, 100, 1).gap, 10);
  assert.equal(groupedHandLayout(hand, 'type', 403, 100, 1).gap, 0);
  for (let width = 100; width <= 600; width++) {
    const layout = groupedHandLayout(hand, 'type', width, 100, 1);
    assert.ok(layout.width <= width + 1e-8);
    assert.ok(layout.positions.every((x, i) => !i || x >= layout.positions[i - 1]));
  }
  assert.equal(groupedHandLayout(hand, 'type', 350, 100, 1).overlapping, true);
  hand[1].RollOvered = true;
  const hover = groupedHandLayout(hand, 'type', 350, 100, 1);
  assert.equal(hover.positions[2] - hover.positions[1], 101);
  assert.ok(hover.width <= 350);
});
test('suit and number gaps separate only unequal values', () => {
  const hand = [1, 1, 2].map(n => ({ Card: { FlowerOnSeat: n, CardNumber: n } }));
  for (const mode of ['suit', 'number']) assert.deepEqual(groupedHandLayout(hand, mode, 400, 100, 1).positions, [0, 101, 227]);
  assert.equal(groupedHandLayout([], 'type', 500, 100), null);
  assert.equal(groupedHandLayout(hand, 'type', 50, 100), null);
});

test('智能枚举按实际技能版本区分，夏晟按黑红留空，春晖不命中', () => {
  for (const [mode, ids] of [['type', [3835, 99999]], ['suit', [102, 891, 2143, 317, 306]],
    ['number', [3948, 291, 227]], ['color', [4007, 14162]]]) {
    for (const skill of ids) assert.equal(smartHandMode({ HasSkill: id => id === skill }), mode);
  }
  const hand = [4, 3, 1, 2, 0].map(FlowerOnSeat => ({ Card: { FlowerOnSeat } }));
  assert.deepEqual(groupedHandLayout(hand, 'color', 600, 100, 1).positions, [0, 101, 227, 328, 454]);
});

test('管亥卸尾、诱阙按点数排，技能列表取主副将与临时技能，不查手牌技能', () => {
  const calls = [];
  const seat = { GetAllSkills: () => [{ ID: 92 }, { ID: 102 }, { ID: 3685 }, { ID: 3686 }],
    HasSkill(id, generalsOnly) { assert.equal(generalsOnly, true); calls.push(id); return true; } };
  assert.equal(smartHandMode(seat), 'number');
  assert.ok(calls.length <= 4);
  for (const ID of [3685, 3686]) assert.equal(smartHandMode({ GetAllSkills: () => [{ ID }] }), 'number');
  assert.equal(smartHandMode({ ...seat, HasSkill: id => id === 102 }), 'suit');
  assert.equal(smartHandMode({ ...seat, GetAllSkills: () => [] }), 'type');
  for (const [mode, ids] of [['number', [791, 963, 3433, 3693, 21053]], ['suit', [814, 921, 3830, 4025, 21067]],
    ['color', [747, 976, 3777, 3861]], ['type', [33, 64, 75, 45, 78, 264, 441, 822, 945, 3434]]]) {
    for (const ID of ids) assert.equal(smartHandMode({ GetAllSkills: () => [{ ID }] }), mode);
  }
});

test('一次性拼点不改变理牌，连续拼点与可重复发动版本保留点数', () => {
  const mode = (...ids) => smartHandMode({ GetAllSkills: () => ids.map(ID => ({ ID })) });
  for (const ids of [[92], [99, 938], [403], [3423], [447, 448], [1189], [4055], [21020], [21104], [21127], [280], [284], [7207]]) {
    assert.equal(mode(...ids), 'type', String(ids));
  }
  for (const ids of [[3685, 3686], [7195], [3770, 3771], [3416, 448], [3394], [791, 792], [280, 3307]]) {
    assert.equal(mode(...ids), 'number', String(ids));
  }
  assert.equal(mode(92, 102), 'suit');
  assert.equal(mode(99, 4007), 'color');
});

test('山河图只看当前持有技能，愎果优先于单牌转化，单独斗誉不产生拼点机会', () => {
  const skills = [];
  const seat = { GeneralId: 679, GetAllSkills: () => skills };
  assert.equal(smartHandMode(seat), 'type');
  skills.push({ ID: 3619 });
  assert.equal(smartHandMode(seat), 'type');
  skills.push({ ID: 33 });
  assert.equal(smartHandMode(seat), 'type');
  for (const key of ['ID', 'SkillId', 'SpellId']) {
    skills.unshift({ [key]: 3618 });
    assert.equal(smartHandMode(seat), 'number');
    skills.shift();
  }
  seat.GeneralId = 2;
  skills.push({ ID: 3618 });
  assert.equal(smartHandMode(seat), 'number');
  skills.pop();
  assert.equal(smartHandMode(seat), 'type');
});

test('单张高亮转化不触发智能分组，与多牌组合技能共存时保留组合依据', () => {
  for (const id of [33, 878, 46, 57, 64, 79, 97, 98, 104, 60, 75, 94, 109, 714, 907, 14210]) {
    const mode = other => smartHandMode({ HasSkill: key => key === id || key === other });
    assert.equal(mode(), 'type');
    assert.equal(mode(4007), 'color');
    assert.equal(mode(102), 'suit');
    assert.equal(mode(3618), 'number');
  }
});

test('智能字数按原生技能名，借刀算两字，同字数稳定分组，无独立排序入口', () => {
  for (const ID of [3188, 3267, 3320, 3322, 3340, 3342, 3482, 3483, 3785]) {
    assert.equal(smartHandMode({ GetAllSkills: () => [{ ID }] }), 'nameLength');
  }
  for (const ID of [3321, 3246, 3904, 3784]) assert.equal(smartHandMode({ GetAllSkills: () => [{ ID }] }), 'type');
  const count = card => handGroup(card, 'nameLength');
  assert.equal(count({ CardName: '借刀杀人' }), 2);
  assert.equal(count({ CardName: '借刀' }), 2);
  assert.equal(count({ FirstIndexSkillID: 14 }), 2);
  assert.equal(count({ CardName: '火杀', FirstSkill: { SkillName: '杀' } }), 1);
  const hand = ['无中生有', '借刀杀人', '杀', '火攻', '八卦阵'].map(CardName => ({ CardName }));
  const container = { cardUis: hand.map(Card => ({ Card })), seat: { HandCards: hand.slice(), HasSkill: id => id === 3482 } };
  const game = { getSelfSeatUI: () => ({ cardContainer: container }) };
  assert.equal(sortHand(game, 'nameLength'), false);
  assert.equal(sortHand(game, 'smart'), true);
  assert.deepEqual(container.seat.HandCards.map(c => c.CardName), ['杀', '借刀杀人', '火攻', '八卦阵', '无中生有']);
  const layout = groupedHandLayout(container.cardUis, 'nameLength', 600, 100, 1);
  assert.deepEqual(layout.keys, [1, 2, 2, 3, 4]);
  assert.deepEqual(layout.positions, [0, 126, 227, 353, 479]);
});

test('双雄各版本按颜色聚拢可转化的一组牌，保留同色顺序与选中状态', () => {
  for (const id of [101, 3269, 14169]) {
    const seat = { GetAllSkills: () => [{ ID: 33 }, { ID: id }] };
    const hand = [4, 1, 1, 3, 3].map((FlowerOnSeat, i) => ({ CardId: i + 1, FlowerOnSeat }));
    seat.HandCards = hand.slice();
    const cardContainer = { seat, cardUis: hand.map(Card => ({ Card, selected: Card.CardId === 2 })) };
    const game = { getSelfSeatUI: () => ({ seat, cardContainer }) };
    assert.equal(smartHandMode(seat), 'color');
    assert.equal(sortHand(game, 'smart', { automatic: true }), true);
    assert.deepEqual(seat.HandCards.map(card => card.CardId), [1, 4, 5, 2, 3]);
    assert.deepEqual(cardContainer.cardUis.map(ui => ui.Card), seat.HandCards);
    assert.equal(cardContainer.cardUis[3].selected, true);
  }
});

test('义烈不改变类型分组，普通杀和属性杀聚拢，其他技能仍可命中', () => {
  const ids = [3154, 3155];
  const seat = { GetAllSkills: () => ids.map(ID => ({ ID })) };
  const cards = ['闪', '火杀', '桃', '杀', '雷杀'].map((CardName, i) => ({ CardName, FlowerOnSeat: i % 4 + 1 }));
  const hand = { seat, cardUis: cards.map(Card => ({ Card })), SortNormalCards() {} };
  assert.equal(smartHandMode(seat), 'type');
  assert.equal(smartHandMode({ HasSkill: id => id === 3155 }), 'type');
  assert.equal(sortHand({ getSelfSeatUI: () => ({ seat, cardContainer: hand }) }, 'smart', { automatic: true }), true);
  assert.deepEqual(hand.cardUis.map(ui => ui.Card.CardName), ['杀', '火杀', '雷杀', '闪', '桃']);
  for (const [id, expected] of [[101, 'color'], [102, 'suit'], [3948, 'number'], [3482, 'nameLength']]) {
    ids.push(id);
    assert.equal(smartHandMode(seat), expected);
    ids.pop();
  }
});
