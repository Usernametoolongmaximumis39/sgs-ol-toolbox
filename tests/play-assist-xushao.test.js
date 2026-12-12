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
