import assert from 'node:assert/strict';
import test from 'node:test';
import { createTalentPlan } from '../src/plugins/shanhetu/talent-plan.js';

function fixture(changeHistory = () => {}) {
  const item = (id, cost, parents = [], extra = {}) => ({
    TalentID: id, Cost: cost, Preposition: parents, Precondition: [], RandomType: 0,
    Plot: id * 10, get RandomPlot() { throw new Error('must not inspect native random contents'); }, ...extra,
  });
  const list = [item(1, 4, [], { RandomType: 1 }), item(2, 5, [1], { RandomType: 1 }),
    item(3, 7, [1]), item(4, 8, [2, 3]), item(5, 10, [2], { Precondition: [4] })];
  const history = { talentTree: [1], ranTalentList: [{ id: 1, itemId: 91 }, { id: 2, itemId: 92 }],
    slotData: [{ id: 1, plot: 91 }], totalCostTalentPoint: 4, talentPoint: 6 };
  changeHistory(history);
  const tree = { TalentNodes: { forEach: fn => list.forEach(n => fn(n.TalentID, n)) },
    GetZhanFaTree: () => ({ forEach: fn => fn(1, list) }) };
  const levels = [{ Level: 1, Point: 0 }, { Level: 2, Point: 10 }];
  return { plan: createTalentPlan(tree, history, levels), history };
}

test('simulation budgets shared prerequisite paths once and supports spending beyond the balance', () => {
  const { plan, history } = fixture(), original = structuredClone(history);
  assert.equal(plan.route(5), null);
  assert.equal(plan.route(4).cost, 20);
  assert.equal(plan.unlock(4), true);
  assert.equal(plan.unlock(4), false);
  assert.equal(plan.cost, 24);
  assert.equal(plan.budget, 10);
  assert.equal(plan.route(5).cost, 10);
  assert.deepEqual(history, original);
});

test('mystery results are frozen across reset, allocation, slot selection and reopening', () => {
  const { plan, history } = fixture(), original = structuredClone(history);
  const slot = { Point: 4, Level: 2 };
  plan.unlock(4);
  assert.deepEqual(plan.candidates(), [91, 30, 40]);
  assert.equal(plan.equip(0, slot, 92, () => true), false);
  assert.equal(plan.equip(0, slot, 30, () => false), false);
  assert.ok(plan.equip(0, slot, 91, () => true));
  assert.deepEqual([...plan.slots(0)], [[2, 91]]);
  plan.reset();
  plan.reset();
  assert.equal(plan.cost, 0);
  assert.deepEqual([...plan.slots(0)], []);
  assert.deepEqual(plan.candidates(), []);
  assert.equal(plan.nodes.get(1).RandomPlot, 91);
  assert.equal(plan.nodes.get(2).RandomPlot, 0);
  plan.unlock(2);
  assert.deepEqual(plan.candidates(), [91]);
  assert.equal(plan.cost, 9);
  assert.deepEqual(history, original);
});

test('refund follows only dependents, including reveal gates, and undo restores every affected loadout', () => {
  const { plan, history } = fixture(), before = structuredClone(history);
  plan.unlock(4);
  plan.unlock(5);
  plan.equip(0, { Level: 1, Point: 0 }, 50, () => true);
  plan.equip(1, { Level: 2, Point: 10 }, 91, () => true);
  assert.ok(plan.refund(3));
  assert.deepEqual([...plan.selected].sort(), [1, 2]);
  assert.equal(plan.cost, 9);
  assert.deepEqual([...plan.slots(0)], []);
  assert.deepEqual([...plan.slots(1)], []);
  assert.equal(plan.refund(3), false);
  assert.equal(plan.unlock(1), false);
  assert.ok(plan.undo());
  assert.equal(plan.cost, 34);
  assert.deepEqual([...plan.slots(0)], [[1, 50]]);
  assert.deepEqual([...plan.slots(1)], [[2, 91]]);
  assert.ok(plan.undo());
  assert.deepEqual([...plan.slots(1)], []);
  assert.deepEqual(history, before);
});

test('undo treats a whole path or reset as one change, skips no-ops and preserves the single loadout', () => {
  const { plan } = fixture();
  const step = () => plan.shareData(3, 16, 0);
  const original = step();
  assert.equal(plan.undo(), false);
  assert.ok(plan.unlock(4));
  const paid = step();
  assert.deepEqual(paid, { v: 2, source: 'game', season: 3, round: 16, nodes: [1, 2, 3, 4], boxes: [[1, 91]],
    equipped: [91, null, null, null, null, null], cost: 24 });
  assert.equal(plan.equip(0, { Level: 1, Point: 0 }, 91, () => true), false);
  assert.ok(plan.reset());
  assert.equal(plan.reset(), false);
  assert.deepEqual(step().boxes, []);
  assert.deepEqual(step().nodes, []);
  assert.ok(plan.undo());
  assert.deepEqual(step(), paid);
  assert.ok(plan.undo());
  assert.deepEqual(step(), original);
  assert.equal(plan.undo(), false);
  assert.deepEqual(plan.shareData(3, 16, 1).equipped, Array(6).fill(null));
});

test('a paid native box without a recorded roll keeps its cost and never inherits the configured plot', () => {
  const { plan } = fixture(history => { history.ranTalentList = []; history.slotData = []; });
  assert.equal(plan.nodes.get(1).RandomPlot, 0);
  assert.deepEqual(plan.candidates(), []);
  assert.ok(plan.unlock(2));
  assert.equal(plan.cost, 9);
  assert.deepEqual(plan.shareData(3, 16, 0).boxes, []);
  assert.deepEqual(plan.shareData(3, 16, 0).nodes, [1, 2]);
});

test('reset covers every loadout and undo restores the scope of an empty imported loadout', () => {
  const { plan } = fixture();
  const indices = [0, 1, 2, 3, 4, 5];
  const covered = () => indices.filter(plan.includesLoadout);
  assert.deepEqual(covered(), indices);
  const empty = { v: 2, source: 'toy', season: 3, round: 16, nodes: [], boxes: [], equipped: Array(6).fill(null), cost: 0 };
  plan.importData(empty, { season: 3, round: 16, byId: new Map(), tactics: new Map(), slots: [] });
  assert.deepEqual(covered(), [0]);
  assert.equal(plan.reset(), true);
  assert.deepEqual(covered(), indices);
  assert.equal(plan.undo(), true);
  assert.deepEqual(covered(), [0]);
  assert.equal(plan.unlock(1), true);
  assert.equal(plan.equip(4, { Level: 1, Point: 0 }, 91, () => true), true);
  assert.deepEqual(covered(), [0, 4]);
  assert.equal(plan.undo(), true);
  assert.deepEqual(covered(), [0]);
});

test('Toy uses the global schedule round corresponding to both native history keys', () => {
  const { plan } = fixture();
  const tables = { Tactics: [{ plot: 30, level: 1, seasonID: '3' }], Roundid: [
    { roundid: 13, useSeason: 2, findroundid: 4, periods: 3 },
    { roundid: 8, useSeason: 3, findroundid: 2, periods: 2 },
    { roundid: 16, useSeason: 3, findroundid: 4, periods: 4 }
  ] };
  const get = (seasonId, roundId) => plan.catalogue({ seasonId, roundId }, tables);
  assert.equal(get(3, 4).round, 16);
  assert.throws(() => get(2, 4), /全局第 13 轮/);
  assert.throws(() => get(3, 2), /全局第 8 轮/);
  assert.throws(() => get(3, 3), /未收录.*期号 3/);
  assert.throws(() => plan.catalogue({ seasonId: 3, roundId: 4 }, {}), /轮次表尚未就绪/);
});

test('only equipped box rewards in the shared loadouts decide a match; game boxes always come from history', () => {
  const book = { season: 3, round: 16,
    byId: new Map([1, 2, 3, 4].map((id, i) => [id, { parents: [], reveals: [], box: id <= 2 ? 2 : 0,
      itemId: id * 10, cost: [4, 5, 7, 8][i] }])),
    tactics: new Map([91, 92, 93, 30, 40].map(item => [item, {grade: 2, box: item > 40 ? 2 : 0}])),
    slots: Array.from({length: 6}, () => [0, 3]) };
  const set = (first, second = null) => [first, second, null, null, null, null];
  for (const source of ['game', 'toy']) {
    const { plan, history } = fixture();
    const original = structuredClone(history);
    const data = { v: 2, source, season: 3, round: 16, nodes: [1, 2, 3, 4], cost: 24,
      boxes: [[1, 91], [2, 93]], loadouts: [set(91, 30), set(40)], active: 1, equipped: set(40) };
    const read = () => plan.shareData(3, 16, 1);
    assert.deepEqual(plan.importData(data, book), {active: 1, clearBoxSlots: false});
    assert.deepEqual(read().boxes, [[1, 91]]);
    assert.deepEqual(read().loadouts, data.loadouts);
    assert.equal(read().source, 'game');
    const bad = { ...data, loadouts: [set(91, 30), set(40), set(93)] };
    assert.equal(plan.importData(bad, book).clearBoxSlots, true);
    assert.deepEqual(read().loadouts, [set(null, 30), set(40), set(null)]);
    assert.deepEqual(read().boxes, [[1, 91]]);
    assert.deepEqual(plan.candidates(), [91, 30, 40]);
    const unknown = { ...data, boxes: [], loadouts: [set(30), set(40)] };
    assert.equal(plan.importData(unknown, book).clearBoxSlots, false);
    assert.deepEqual(read().boxes, [[1, 91]]);
    assert.equal(plan.importData(data, book).clearBoxSlots, false);
    assert.deepEqual(history, original);
  }
});
