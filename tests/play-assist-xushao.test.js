import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createXushaoAssist } from '../src/plugins/play-assist/xushao.js';
import { XUSHAO_POOL } from '../src/plugins/play-assist/xushao-pool.js';

function fixture(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(Math, 'random', () => 0);
  const scene = { SelfSeatUi: { seat: { IsSelf: true } } };
  const scope = new ResourceScope();
  const overlays = new Set();
  class Sprite {
    paths = [];
    graphics = {
      clear: () => { this.paths = []; },
      drawLine: (x, y, toX, toY, color, width) => { if (width === 2) this.paths.push([x, y, toX, toY]); },
      drawCircle() {}, drawPoly() {},
    };
    destroy() { overlays.delete(this); this.destroyed = true; this.parent = null; }
  }
  const paths = [];
  let path;
  const win = {
    row: 6, seat: scene.SelfSeatUi.seat, Skill: { ID: 3911 }, parent: {},
    contentSprite: { addChild(sprite) { sprite.parent = this; overlays.add(sprite); } },
    items: Array.from({ length: 36 }, (_, i) => ({
      x: 55 * (i % 6), y: 47 * Math.floor(i / 6), width: 54, height: 46, topTxt: { visible: true },
    })),
    WordsStr: Array(36).fill('空'), gridSkillIdArr: Array(36).fill(0),
    matchedIds: [], hideIds: [], selectIds: [],
    onItemDragStart(idx) { path = [idx]; },
    onItemMouseIn(idx) { path.push(idx); },
    onItemDragEnd(idx) { assert.equal(path.at(-1), idx); paths.push(path); },
  };
  const stage = { getChildByName: name => name === 'PingJianWindow' ? win : null };
  const scanner = createXushaoAssist({ window: { Laya: { stage, Sprite } }, scope, game: {} }, () => scene);
  t.after(() => { scanner.clear(); scope.dispose(); });
  function put(entry, cells) {
    Array.from(entry.name).forEach((char, i) => {
      win.WordsStr[cells[i]] = char;
      win.gridSkillIdArr[cells[i]] = entry.spell;
    });
  }
  return { win, put, paths, overlays, scanner, scope, tick: () => scanner.update(scene), advance: ms => t.mock.timers.tick(ms) };
}

test('评鉴库中每条战功均可横竖连线，鸡蛋遮住任何字均可通过', t => {
  const f = fixture(t);
  assert.equal(XUSHAO_POOL.length, 62);
  assert.equal(new Set(XUSHAO_POOL.map(entry => entry.name)).size, 62);
  assert.equal(new Set(XUSHAO_POOL.map(entry => entry.spell)).size, 62);
  assert.deepEqual([1, 2, 3].map(id => XUSHAO_POOL.filter(entry => entry.triggerID === id).length), [29, 16, 17]);
  for (const entry of XUSHAO_POOL) {
    for (const step of [1, 6]) {
      f.win.WordsStr = Array(36).fill('空');
      f.win.gridSkillIdArr.fill(0);
      const cells = Array.from(entry.name, (_, i) => 1 + i * step);
      f.put(entry, cells);
      f.win.hideIds = [...cells];
      cells.forEach(idx => { f.win.items[idx].topTxt.visible = false; });
      f.tick();
      assert.equal(f.overlays.size, 1);
      const [preview] = f.overlays;
      assert.equal(preview.mouseEnabled, false);
      assert.deepEqual(preview.paths, step === 1
        ? [[82, 40, 82 + (cells.length - 1) * 55, 40]]
        : [[62, 23, 62, 23 + (cells.length - 1) * 47]], entry.name);
      f.advance(999); assert.equal(f.paths.length, 0);
      f.advance(1); assert.deepEqual(f.paths.splice(0), [cells], entry.name);
      f.tick();
      f.advance(3000); assert.deepEqual(f.paths, []);
    }
  }
});

test('评鉴忽略斜线、跨行、混杂技能、残词、已连线及旧库战功', t => {
  const f = fixture(t);
  const entry = XUSHAO_POOL.find(row => row.name === '高贵的名门');
  assert.ok(entry);
  for (const cells of [[0, 7, 14, 21, 28], [3, 4, 5, 6, 7]]) {
    f.win.WordsStr = Array(36).fill('空');
    f.put(entry, cells);
    f.tick(); f.advance(3000);
    assert.deepEqual(f.paths, []);
  }
  const cells = [6, 7, 8, 9, 10];
  f.win.WordsStr = Array(36).fill('空');
  f.put(entry, cells);
  f.win.gridSkillIdArr[8] = 0;
  f.tick(); f.advance(3000);
  f.put(entry, cells);
  f.win.WordsStr[10] = '';
  f.tick(); f.advance(3000);
  f.put(entry, cells);
  f.win.matchedIds = [8];
  f.tick(); f.advance(3000);
  f.win.matchedIds = [];
  f.put({ ...entry, spell: 872 }, cells);
  f.tick(); f.advance(3000);
  f.put({ name: '年轻的贤君', spell: 872 }, cells);
  f.tick(); f.advance(3000);
  assert.deepEqual(f.paths, []);
  assert.equal(f.overlays.size, 0);
});

test('评鉴复用窗口换盘时撤掉旧提示与计时，手选时保留提示且不抢选', t => {
  const f = fixture(t);
  f.put(XUSHAO_POOL[0], [0, 1, 2, 3]);
  f.scanner.onWindow({ WindowName: 'PingJianWindow' });
  const [first] = f.overlays;
  f.advance(900);
  f.win.WordsStr = Array(36).fill('空');
  const cells = [5, 11, 17, 23];
  f.put(XUSHAO_POOL[1], cells);
  f.win.selectIds.push(5);
  f.scanner.onWindow('PingJianWindow');
  assert.equal(first.destroyed, true);
  assert.equal(f.overlays.size, 1);
  const [second] = f.overlays;
  f.advance(3100);
  assert.deepEqual(f.paths, []);
  assert.deepEqual(f.win.selectIds, [5]);
  f.win.selectIds.length = 0;
  f.tick();
  assert.equal([...f.overlays][0], second);
  f.advance(999);
  assert.deepEqual(f.paths, []);
  f.advance(1);
  assert.deepEqual(f.paths, [cells]);
  f.scanner.clear();
  assert.equal(f.overlays.size, 0);
  assert.equal(f.scope.cleanups.length, 0);
});

test('评鉴等待上一条被原生字盘确认后才开始下一条的延迟', t => {
  const f = fixture(t);
  const first = [0, 1, 2, 3, 4];
  const second = [6, 7, 8, 9];
  f.put(XUSHAO_POOL.find(row => row.name === '高贵的名门'), first);
  f.put(XUSHAO_POOL.find(row => row.name === '虎豹骑首'), second);
  f.tick();
  f.advance(1000);
  assert.deepEqual(f.paths, [first]);

  f.win.matchedIds.push(12, 13, 14);
  f.tick();
  f.advance(3000);
  assert.deepEqual(f.paths, [first], 'unrelated matches do not release the pending submission');

  f.win.matchedIds.push(...first);
  f.tick();
  f.advance(999);
  assert.deepEqual(f.paths, [first]);
  f.advance(1);
  assert.deepEqual(f.paths, [first, second]);
});

// The shared 才 from 金璧之才 / 才惠双绝, followed by the six crossings
// observed in the two archived board samples. Only route coordinates are needed.
const crossings = [
  [[274, 12], [1156, 15]], [[682, 32], [965, 14]], [[1344, 13], [1033, 13]],
  [[435, 2], [307, 2]], [[1468, 12], [1130, 12]], [[682, 31], [965, 13]], [[1344, 2], [1033, 2]],
];
function crossing(f, pair = crossings[0], reverse = false) {
  const lines = pair.map(([id, start], i) => {
    const entry = XUSHAO_POOL.find(row => row.id === id);
    const cells = Array.from(entry.name, (_, index) => start + index * (i ? 6 : 1));
    return { entry, cells };
  });
  const order = reverse ? [...lines].reverse() : lines;
  for (const line of order) f.put(line.entry, line.cells);
  f.win.args = [null, { params: [2, ...order.flatMap(({ entry, cells }) => [cells[0], cells.at(-1), entry.id, 0]), 0] }];
  f.win.countdownTimer = { countTween: {}, RemainValue: 9 };
  return lines.map(line => line.cells);
}

test('评鉴共字横竖都提示，保留到最后 1 秒，两个随机分支均只连一次', t => {
  const f = fixture(t);
  for (const pair of crossings) for (const reverse of [false, true]) for (const sample of [0, 0.999]) {
    f.win.WordsStr = Array(36).fill('空');
    f.win.gridSkillIdArr.fill(0);
    f.win.matchedIds = [];
    const cells = crossing(f, pair, reverse);
    const shared = cells[0].find(index => cells[1].includes(index));
    f.win.hideIds = [shared];
    f.win.items[shared].topTxt.visible = false;
    Math.random.mock.mockImplementation(() => sample);
    Math.random.mock.resetCalls();
    f.tick();
    assert.equal([...f.overlays][0].paths.length, 2);
    f.advance(7000);
    f.win.countdownTimer.RemainValue = 1.001;
    f.tick();
    assert.equal(Math.random.mock.callCount(), 0);
    assert.deepEqual(f.paths, []);
    f.win.countdownTimer.RemainValue = 1;
    f.tick(); f.tick(); f.advance(2000);
    assert.deepEqual(f.paths, [cells[Number((sample === 0) !== reverse)]]);
    assert.equal(Math.random.mock.callCount(), 1);
    f.win.matchedIds = f.paths.pop();
    f.tick(); f.advance(3000);
    assert.equal(f.overlays.size, 0);
    assert.deepEqual(f.paths, []);
  }
});

test('评鉴共字不阻塞其他路线，拖选、停表、加时和备用读条期间不提前代选', t => {
  const f = fixture(t), [_, vertical] = crossing(f);
  const other = [0, 1, 2, 3];
  f.put(XUSHAO_POOL[0], other);
  f.tick(); f.advance(1000);
  assert.deepEqual(f.paths, [other]);
  f.win.matchedIds = other;
  const timer = f.win.countdownTimer;
  for (const props of [
    { RemainValue: 0 }, { RemainValue: .7, countTween: null }, { countTween: {}, visible: false },
    { visible: true, TotalTime: 15, tweenPos: .1 },
    { tweenPos: .95, reserveTime: 5, reserveTimeBar: { visible: true } },
    { onReserveTime: true, tweenPos: .92 }, { countTween: null, tweenPos: .99 },
  ]) {
    Object.assign(timer, props); f.tick(); f.advance(3000);
    assert.deepEqual(f.paths, [other]);
  }
  timer.countTween = {};
  f.win.isDraging = true; f.tick();
  f.win.isDraging = false; f.win.selectIds = [15]; f.tick();
  assert.deepEqual(f.paths, [other]);
  f.win.selectIds = []; f.tick();
  assert.deepEqual(f.paths, [other, vertical]);
});

test('评鉴不补造候选，未声明、已占用、第三种编号和断开的交叉词均不能选', t => {
  const f = fixture(t);
  const [, vertical] = crossing(f);
  f.win.args[1].params = [1, 15, 33, 1156, 0, 0];
  f.tick();
  assert.equal([...f.overlays][0].paths.length, 1);
  f.advance(1000);
  assert.deepEqual(f.paths.splice(0), [vertical]);
  for (const change of [win => { win.matchedIds = [15]; }, win => { win.gridSkillIdArr[15] = 102; },
    win => { win.WordsStr[33] = '空'; }, win => { win.countDownEnd = true; }]) {
    f.win.WordsStr = Array(36).fill('空');
    f.win.matchedIds = [];
    crossing(f);
    f.win.countdownTimer.RemainValue = 0.5;
    change(f.win);
    f.tick(); f.advance(4000);
    assert.deepEqual(f.paths, []);
    assert.equal(f.overlays.size, 0);
  }
});

test('新版评鉴按每格技能列表判定共字，不按旧版规则补造缺失的归属', t => {
  const f = fixture(t);
  const [horizontal, vertical] = crossing(f);
  const groups = f.win.gridSkillIdsArr = f.win.gridSkillIdArr.map(id => id ? [id] : []);
  delete f.win.gridSkillIdArr;
  groups[15].push(groups[12][0]);
  f.tick();
  assert.equal([...f.overlays][0].paths.length, 2);
  f.advance(3200);
  assert.deepEqual(f.paths, []);
  groups[15].pop();
  f.tick();
  assert.equal([...f.overlays][0].paths.length, 1);
  f.advance(1000);
  assert.deepEqual(f.paths, [vertical]);
  assert.deepEqual(groups[15], [groups[vertical[1]][0]]);
  assert.ok(horizontal.includes(15));
});

test('新版评鉴拒绝未就绪的格子，列表补齐后恢复连线', t => {
  const f = fixture(t);
  const entry = XUSHAO_POOL[0];
  const cells = Array.from(entry.name, (_, i) => i);
  f.put(entry, cells);
  const groups = f.win.gridSkillIdsArr = f.win.gridSkillIdArr.map(id => [id]);
  groups[0] = null;
  f.tick();
  f.advance(3000);
  assert.deepEqual(f.paths, []);
  groups[0] = [9999, entry.spell];
  f.tick();
  f.advance(1000);
  assert.deepEqual(f.paths, [cells]);
});
