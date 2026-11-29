import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { createPeixiuDisplay } from '../src/plugins/play-assist/peixiu/index.js';
import { caifengContext, createMapShift, openMap, readBattle, selectSuit, suitGeometry } from '../src/plugins/play-assist/peixiu/native.js';
import { createOverlay, mapBoxes, placeSuits } from '../src/plugins/play-assist/peixiu/overlay.js';
import { planRoutePicks } from '../src/plugins/play-assist/peixiu/plays.js';
import { planRoutes, readBoard } from '../src/plugins/play-assist/peixiu/routes.js';

const paths = board => planRoutes(board).paths;

function board(cells, start, effects, drawnCells = [], rewards = effects.map(([CellID]) => ({ CellID }))) {
  return readBoard({ currentPos: start, drawnCells,
    mapConfig: {
      Cells: cells, PreCell: cells[0], RewardCells: rewards,
      SpecialCells: effects.map(([CellID, EffectID, Param1, Param2]) => ({ CellID, EffectID, Param1, Param2 })),
    },
  });
}

test('offers distinct routes and recalculates from the live position and remaining cities', () => {
  const cells = [7, 8, 12, 13];
  const cities = [[7, 1], [13, 2]];
  assert.deepEqual(paths(board(cells, 8, cities)), [[1, 3, 4], [1, 4, 3], [4, 1, 2]]);
  assert.deepEqual(paths(board(cells, 7, cities, [7])), [[3, 4], [4, 3]]);
  assert.deepEqual(paths(board(cells, 13, cities, [7, 13])), []);
});

test('sliding stops at gaps and edges, and normalizes native cell coordinates', () => {
  assert.deepEqual(paths(board([1, 3], 1, [[3, 1]])), []);
  assert.deepEqual(paths(board([5, 6], 5, [[6, 1]])), []);
  const map = board([17, 18, 23], 43, [[53, 1]]);
  assert.equal(map.start, 18);
  assert.deepEqual(paths(map)[0], [4]);
});

test('the planner reports the best partial coverage for the display to reject', () => {
  const map = board([1, 2, 7, 10], 1, [[2, 1], [10, 1]]);
  assert.deepEqual(planRoutes(map), { paths: [[3]], covered: 1 });
});

test('arrows move after the paid slide, may chain, and activate only once', () => {
  const cells = [7, 8, 9, 12, 13, 14, 18, 19];
  const cities = [[8, 3, 4, 1], [14, 3, 1, 1], [18, 2]];
  const map = board(cells, 7, cities);
  assert.deepEqual(paths(map)[0], [3, 4], 'right crosses 8, ends at 9, then arrows move to 14 and 13');
  const afterArrows = board(cells, 13, cities, [8, 14]);
  assert.deepEqual(paths(afterArrows)[0], [4]);
  assert.deepEqual(paths(board(cells, 7, cities, [8]))[0], [3, 4], 'right now ends at 9 and down draws 14');
});

test('uses the Classic practice turn and visible map even with a stale poker seat number and nonmodal windows', () => {
  const stage = { width: 1366, height: 820 };
  const windowLayer = { layerOrder: 4, _children: [{ visible: true, mouseEnabled: true, width: 180, height: 92 }] };
  const background = { layerOrder: 1, parent: stage };
  const map = { parent: background, mapState: { mapId: 3 }, boardLayer: { visible: true, alpha: 1 } };
  background.getChildByName = () => map;
  stage._children = [background, windowLayer];
  const seat = { IsSelf: true, Index: 2, InDealRound: true, HasSkill: id => id === 4021 };
  const scene = { SelfSeatUi: { seat, cardContainer: { SelectContext: { Purpose: 'deal' } } } };
  const gameContext = { CurrentRoundSeatID: 0, CurrentRoundPlayerSeat: seat };
  const ctx = { window: { Laya: { stage } }, game: { getScene: () => scene, getClass: () => gameContext } };
  assert.equal(openMap(readBattle(ctx)), map);
  windowLayer._children.push({ IsModal: true, alpha: 0 });
  assert.equal(openMap(readBattle(ctx)), map);
  windowLayer._children.at(-1).alpha = .5;
  assert.equal(openMap(readBattle(ctx)), null);
  windowLayer._children.pop();

  const wrapper = { parent: background };
  map.parent = wrapper;
  background.getChildByName = () => null;
  seat.GetGeneralSkill = id => id === 4021 ? { SpecialBackground: map } : null;
  assert.equal(openMap(readBattle(ctx)), map);
  wrapper.visible = false;
  assert.equal(openMap(readBattle(ctx)), null);
  wrapper.visible = true;
  seat.InDealRound = false;
  scene.SelfSeatUi.cardContainer.SelectContext = null;
  assert.equal(openMap(readBattle(ctx)), map);
  gameContext.CurrentRoundPlayerSeat = { Index: 0 };
  assert.equal(openMap(readBattle(ctx)), null);
});

test('replans Qingzhou after the arrow cell takes the marker from 17 to 13', () => {
  const cells = [4, 6, 7, 9, 10, 11, 12, 13, 14, 17, 18, 22];
  const cities = [[18, 3, 2, 1], [6, 1, 2], [12, 1, 1], [9, 1, 2]];
  assert.deepEqual(planRoutes(board(cells, 13, cities, [18])), {
    paths: [[1, 2, 4, 3, 2], [3, 2, 4, 1, 2], [1, 3, 2, 4, 1, 2]], covered: 3,
  });
});

test('keeps a one-step route visible even when the docking regions intersect native UI', t => {
  const { window } = new JSDOM('<body></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  const overlay = createOverlay({ window, document: window.document, scope,
    ui: { mountStyles() {}, nativeTheme: { watch() {} } } }, () => {});
  const routes = window.document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.routes');
  Object.defineProperties(routes, {
    offsetWidth: { get: () => Number.parseFloat(routes.style.width) || 120 },
    offsetHeight: { value: 35 },
  });
  const table = { left: 0, top: 0, right: 320, bottom: 180 };
  window.innerWidth = table.right;
  window.innerHeight = table.bottom;
  const map = { table, board: { left: 90, top: 53, right: 230, bottom: 128 } };
  const remaining = board([1, 2, 7], 1, [[2, 1], [7, 1]], [7]);
  const complete = planRoutes(remaining);
  assert.deepEqual(complete, { paths: [[3]], covered: 1 });
  const picks = planRoutePicks(complete.paths, [{ id: 13, suit: 3, number: 4, name: '过河拆桥' }]);
  overlay.updateRoutes(map, complete, remaining.count, [], picks);
  assert.equal(routes.hidden, false);
  assert.equal(routes.querySelector('li').getAttribute('aria-label'), '路线1（可走）：黑桃4过河拆桥');
  assert.equal(routes.style.top, '10px');
  overlay.updateRoutes(map, complete, remaining.count, [table], picks);
  assert.equal(routes.hidden, false);
  assert.ok(Number.parseFloat(routes.style.top) >= 0);
  assert.ok(Number.parseFloat(routes.style.top) + routes.offsetHeight <= table.bottom);
  const partial = board([1, 2, 7, 10], 1, [[2, 1], [10, 1]]);
  const incomplete = planRoutes(partial);
  overlay.updateRoutes(map, incomplete, partial.count, [], planRoutePicks(incomplete.paths));
  assert.equal(routes.hidden, true);
  overlay.updateRoutes(map, { paths: [], covered: 0 }, 1, []);
  assert.equal(routes.hidden, true);
  overlay.updateRoutes(map, complete, remaining.count, [], picks);
  assert.equal(routes.hidden, false);
});

test('docks detailed routes above the translated map and restores all native layers', t => {
  const { window } = new JSDOM('<body></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  window.innerWidth = 800;
  window.innerHeight = 600;
  const stage = { width: 800, height: 600 };
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }) };
  window.Laya = { stage, Render: { canvas } };
  function node(parent, x, y, width, height) {
    return { parent, x, y, width, height, localToGlobal(point) {
      const next = { x: point.x + this.x, y: point.y + this.y };
      return this.parent ? this.parent.localToGlobal(next) : next;
    } };
  }
  const map = node(null, 0, 0, 800, 600);
  const layers = ['boardLayer', 'selfLayer', 'boardEffectLayer'].map(key => {
    const layer = node(map, 240, 220, 320, 230);
    map[key] = layer;
    return layer;
  });
  map.boardRoot = node(map.boardLayer, 0, 0, 320, 230);
  map.cityNameRoot = node(map.boardLayer, -45, 16, 24, 35);
  map.panel = node(map, 180, 160, 470, 390);
  const nativeLayout = map.layoutLayerRoots = function (y) {
    for (const layer of layers) layer.y = y;
    return y;
  };
  const overlay = createOverlay({ window, document: window.document, scope,
    ui: { mountStyles() {}, nativeTheme: { watch() {} } } }, () => {});
  const shift = createMapShift(window, scope);
  const routes = window.document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.routes');
  let measurements = 0;
  Object.defineProperties(routes, {
    offsetWidth: { get() { measurements++; return Number.parseFloat(routes.style.width) || 230; } },
    offsetHeight: { value: 90 },
  });
  const plan = { paths: [[3, 1], [1, 3], [3, 3]], covered: 1 };
  const picks = planRoutePicks(plan.paths, []);
  const portrait = { left: 210, right: 600, top: 20, bottom: 172 };
  const prompt = { left: 290, right: 510, top: 545, bottom: 570 };
  const paint = (obstacles = [portrait, prompt]) =>
    overlay.updateRoutes(mapBoxes(window, map), plan, 1, obstacles, picks, null, { map, shift });
  const positions = () => layers.map(layer => layer.y);
  paint([prompt]);
  assert.deepEqual(positions(), [220, 220, 220], 'a clear upper band needs no native shift');
  paint();
  assert.deepEqual(positions(), [278, 278, 278]);
  assert.equal(map.panel.y, 160);
  const shifted = mapBoxes(window, map);
  assert.equal(shifted.city.top, 294, 'the city seal moves with the board');
  assert.equal(Number.parseFloat(routes.style.top) + routes.offsetHeight, shifted.board.top - 8);
  assert.equal(Number.parseFloat(routes.style.left) + routes.offsetWidth / 2, 400);
  assert.ok(shifted.board.bottom <= prompt.top - 8);
  const before = measurements;
  for (let frame = 0; frame < 10; frame++) paint();
  assert.equal(measurements, before, 'shifted geometry alone does not trigger another layout');
  assert.deepEqual(positions(), [278, 278, 278]);

  assert.equal(map.layoutLayerRoots(224), 224, 'the original native layout return value is preserved');
  assert.deepEqual(positions(), [282, 282, 282]);
  map.layoutLayerRoots(224);
  assert.deepEqual(positions(), [282, 282, 282], 'a repeated native layout keeps a single shift');
  paint();
  assert.deepEqual(positions(), [278, 278, 278], 'the panel recalculates from the new native baseline');
  paint([prompt]);
  assert.deepEqual(positions(), [224, 224, 224], 'opening space above restores the latest native baseline');
  paint();
  overlay.updateRoutes(null, plan, 1, [], picks, null, { map, shift });
  assert.equal(routes.hidden, true);
  assert.deepEqual(positions(), [224, 224, 224]);
  assert.equal(map.layoutLayerRoots, nativeLayout);
  paint();
  assert.deepEqual(positions(), [278, 278, 278]);
  stage.canvasDegree = 90;
  assert.equal(shift.apply(map, 40), 0, 'a rotated canvas restores the native position');
  assert.deepEqual(positions(), [224, 224, 224]);
  stage.canvasDegree = 0;
  paint();
  assert.deepEqual(positions(), [278, 278, 278]);
  stage.height = 400;
  assert.equal(shift.apply(map, 5, 5), 4.5, 'stage-unit rounding never exceeds the screen clearance');
  assert.equal(shift.screenShift(map), 4.5);
  assert.deepEqual(positions(), [227, 227, 227]);
  scope.dispose();
  assert.deepEqual(positions(), [224, 224, 224]);
  assert.equal(map.layoutLayerRoots, nativeLayout);
});

test('keeps a fallback centered below the grid or scrollable above when the lower center is blocked', t => {
  const { window } = new JSDOM('<body></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  window.innerWidth = 800;
  window.innerHeight = 600;
  const overlay = createOverlay({ window, document: window.document, scope,
    ui: { mountStyles() {}, nativeTheme: { watch() {} } } }, () => {});
  const routes = window.document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.routes');
  Object.defineProperties(routes, {
    offsetWidth: { get: () => Number.parseFloat(routes.style.width) || 230 },
    offsetHeight: { get: () => Number.parseFloat(routes.style.maxHeight) || 90 },
  });
  const boxes = { table: { left: 0, top: 0, right: 800, bottom: 600 },
    board: { left: 160, top: 205, right: 640, bottom: 400 } };
  const portrait = { left: 0, top: 15, right: 800, bottom: 130 };
  const controls = { left: 300, top: 400, right: 530, bottom: 592 };
  const plan = { paths: [[3], [2], [1]], covered: 1 };
  const picks = planRoutePicks(plan.paths, []);
  Object.defineProperty(window.HTMLLIElement.prototype, 'offsetHeight', { value: 26 });
  overlay.updateRoutes(boxes, plan, 1, [{ ...portrait, bottom: 180 }], picks);
  assert.equal(Number.parseFloat(routes.style.top), 408);
  assert.equal(Number.parseFloat(routes.style.left) + routes.offsetWidth / 2, 400);

  overlay.updateRoutes(boxes, plan, 1, [portrait, controls], picks);
  assert.equal(Number.parseFloat(routes.style.left) + routes.offsetWidth / 2, 400);
  assert.equal(Number.parseFloat(routes.style.top) + routes.offsetHeight, 197);
  assert.ok(Number.parseFloat(routes.style.top) >= portrait.bottom + 8);
  assert.equal(routes.hasAttribute('data-scroll'), true);
  assert.equal(routes.tabIndex, 0);
});

test('keeps six-step Liangzhou routes between side portraits and scrolls above before falling back', t => {
  const { window } = new JSDOM('<body></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  window.innerWidth = 960;
  window.innerHeight = 660;
  const overlay = createOverlay({ window, document: window.document, scope,
    ui: { mountStyles() {}, nativeTheme: { watch() {} } } }, () => {});
  const routes = window.document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.routes');
  Object.defineProperty(window.HTMLLIElement.prototype, 'offsetHeight', { value: 42 });
  Object.defineProperties(routes, {
    offsetWidth: { get: () => Number.parseFloat(routes.style.width) || 410 },
    offsetHeight: { get: () => Math.min(90, Number.parseFloat(routes.style.maxHeight) || Infinity) },
  });
  const table = { left: 0, top: 0, right: 960, bottom: 660 };
  const board = { left: 260, top: 202, right: 700, bottom: 420 };
  const portraits = [
    { left: 395, top: 12, right: 565, bottom: 141 },
    { left: 0, top: 115, right: 254, bottom: 360 },
    { left: 706, top: 115, right: 960, bottom: 360 },
  ];
  const plan = { paths: [[1, 3, 2, 4, 2, 1], [3, 2, 1, 4, 2, 3], [4, 1, 3, 1, 2, 4]], covered: 1 };
  const picks = planRoutePicks(plan.paths, []);
  const map = {};
  let applied = 0;
  const shifts = [];
  const shift = {
    screenShift: () => applied,
    apply(target, desired, limit) {
      assert.equal(target, map);
      shifts.push([desired, limit]);
      applied = desired;
      return applied;
    },
  };
  const paint = promptTop => overlay.updateRoutes(
    { table, board: { ...board, top: board.top + applied, bottom: board.bottom + applied } },
    plan, 1, [...portraits, { left: 270, top: promptTop, right: 310, bottom: promptTop + 20 }],
    picks, null, { map, shift },
  );

  paint(530);
  assert.deepEqual(shifts.at(-1), [45, 102], 'the abbreviated single-line route fits between the portraits');
  assert.equal(routes.style.width, '412px');
  assert.equal(routes.style.top, '149px');
  assert.equal(routes.hasAttribute('data-scroll'), false);
  assert.deepEqual([...routes.querySelectorAll('li')].map(row => row.querySelectorAll('.slot').length), [6, 6, 6]);

  paint(461);
  assert.deepEqual(shifts.at(-1), [33, 33]);
  assert.equal(routes.style.left, '274px');
  assert.equal(routes.style.top, '149px');
  assert.equal(routes.style.width, '412px');
  assert.equal(routes.style.maxHeight, '78px');
  assert.equal(routes.hasAttribute('data-horizontal'), false);
  assert.equal(routes.hasAttribute('data-scroll'), true);
  assert.equal(routes.tabIndex, 0);
});

test('keeps all six steps in a single row with horizontal scroll above and below a narrow board', t => {
  const { window } = new JSDOM('<body></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  window.innerWidth = 390;
  window.innerHeight = 700;
  const overlay = createOverlay({ window, document: window.document, scope,
    ui: { mountStyles() {}, nativeTheme: { watch() {} } } }, () => {});
  const shadow = window.document.querySelector('[data-sgs-peixiu]').shadowRoot;
  const routes = shadow.querySelector('.routes');
  const css = shadow.querySelector('style').textContent;
  assert.match(css, /\.routes li\{[^}]*flex-wrap:nowrap[^}]*white-space:nowrap/u);
  assert.match(css, /\.route-steps\{[^}]*flex-wrap:nowrap[^}]*flex:none[^}]*white-space:nowrap/u);

  Object.defineProperty(window.HTMLLIElement.prototype, 'offsetHeight', { value: 24 });
  Object.defineProperties(routes, {
    offsetWidth: { get: () => Number.parseFloat(routes.style.width) || 510 },
    // A non-overlay horizontal scrollbar adds to the measured panel height.
    offsetHeight: { get: () => routes.hasAttribute('data-scroll') ? 98 : 84 },
  });
  const table = { left: 0, top: 0, right: 390, bottom: 700 };
  const board = { left: 90, top: 85, right: 300, bottom: 390 };
  const plan = { paths: [[1, 3, 2, 4, 2, 1], [3, 2, 1, 4, 2, 3], [4, 1, 3, 1, 2, 4]], covered: 1 };
  const picks = planRoutePicks(plan.paths, [{ id: 13, suit: 3, number: 4, name: '过河拆桥' }]);
  const map = {};
  let applied = 0;
  const shift = {
    screenShift: () => applied,
    apply(_map, desired) { applied = desired; return applied; },
  };
  overlay.updateRoutes({ table, board }, plan, 1, [], picks, null, { map, shift });
  assert.equal(applied, 29, 'a wide row can still move the board to make room above');
  assert.equal(routes.style.left, '8px');
  assert.equal(routes.style.top, '8px');
  assert.equal(routes.style.width, '374px');
  const trick = routes.querySelector('.slot[title="黑桃4过河拆桥"]');
  assert.equal(trick?.textContent, '♠4过拆');
  assert.match(trick.closest('li').getAttribute('aria-label'), /黑桃4过河拆桥/u);
  const assertScrollableRows = () => {
    assert.equal(routes.hasAttribute('data-horizontal'), false);
    assert.equal(routes.hasAttribute('data-scroll'), true);
    assert.equal(routes.tabIndex, 0);
    assert.deepEqual([...routes.querySelectorAll('li > .route-steps')]
      .map(steps => steps.querySelectorAll('.slot').length), [6, 6, 6]);
  };
  assertScrollableRows();

  const portrait = { left: 0, top: 0, right: 390, bottom: 70 };
  overlay.updateRoutes({ table, board }, plan, 1, [portrait], picks);
  assert.equal(routes.style.top, '398px', 'a wide route can also dock centered below');
  assert.equal(routes.style.width, '374px');
  assertScrollableRows();
});

test('Peixiu keeps detailed hand advice during play, settlement and other card selections', async t => {
  const { window } = new JSDOM('<body><canvas></canvas></body>');
  const { document } = window;
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  const node = (x, y, width, height) => ({
    width, height, localToGlobal: point => ({ x: point.x + x, y: point.y + y }),
  });
  const stage = node(0, 0, 320, 180);
  const canvas = document.querySelector('canvas');
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 320, height: 180 });
  window.Laya = { stage, Render: { canvas } };
  window.innerWidth = 320;
  window.innerHeight = 180;
  const map = { ...stage, boardRoot: node(90, 53, 140, 75), boardLayer: {},
    mapState: { mapId: 1, currentPos: 1, drawnCells: [],
      mapConfig: { Cells: [1, 2, 6, 7], RewardCells: [{ CellID: 2 }], SpecialCells: [] } },
  };
  const background = { name: 'BackgroundLayer', parent: stage, getChildByName: () => map };
  map.parent = background;
  stage._children = [background];
  const slash = pickable(11, 3);
  const unavailable = pickable(12, 3);
  const equipped = pickable(13, 3);
  const handEquip = pickable(14, 3);
  const diamond = pickable(15, 2);
  Object.assign(unavailable.Card, { IsEquipCard: true, CardName: '不可选武器', CardNumber: 2 });
  Object.assign(equipped.Card, { IsEquipCard: true, CardName: '已装备武器', CardNumber: 3 });
  Object.assign(handEquip.Card, { Type: 3, CardName: '青釭剑', CardNumber: 6 });
  Object.assign(diamond.Card, { Type: 1, CardName: '顺手牵羊', CardNumber: 11 });
  unavailable.CanBeSelected = false;
  handEquip.Activated = false;
  const hand = {
    selectCardContext: { Purpose: 'deal' },
    CardUis: [slash, unavailable, handEquip, diamond], EquipCardUis: [equipped],
  };
  const self = { cardContainer: hand,
    seat: { IsSelf: true, InDealRound: true, InOwnRound2: true, HasSkill: id => id === 4021 } };
  const scene = { SelfSeatUi: self };
  let remaining = null;
  const display = createPeixiuDisplay({ window, document, scope,
    ui: { mountStyles() {}, nativeTheme: { watch() {} } },
    game: { getScene: () => scene, getRemainingSlash: () => remaining,
      getCardMeta: id => id === 11 ? { name: '雷电杀', number: 9 } : null },
  });
  const refresh = () => display.update(scene, true);
  refresh();
  const routes = document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.routes');
  const suggested = () => routes.querySelector('.slot')?.textContent;
  assert.equal(suggested(), '♠9雷杀', 'null quota allows a slash with metadata fallback');
  assert.equal(routes.querySelector('.slot').title, '黑桃9雷电杀');
  assert.equal(routes.querySelector('.route-status').textContent, '可走');
  handEquip.Activated = true;
  refresh();
  assert.equal(suggested(), '♠6青釭', 'a held equipment card identified by Type outranks a slash');
  assert.equal(routes.querySelector('.slot').title, '黑桃6青釭剑');
  handEquip.Activated = false;
  remaining = 0;
  refresh();
  assert.equal(suggested(), '♠缺', 'disabled cards and equipped cards cannot fill the step');
  assert.equal(routes.querySelector('.route-status').textContent, '缺1');
  for (remaining of [undefined, NaN, '0']) {
    refresh();
    assert.equal(suggested(), '♠9雷杀', 'unknown quota values are not treated as zero');
  }

  remaining = 1;
  hand.AreChoosingCard = true;
  self.SelectSeatContext = {};
  refresh();
  assert.equal(suggested(), '♠9雷杀', 'deal remains detailed while choosing a target');
  const list = routes.querySelector('ol');
  const row = list.querySelector('li');
  const slot = row.querySelector('.slot');
  const assertHit = hit => {
    assert.equal(list.hasAttribute('data-has-hit'), hit);
    assert.equal(row.hasAttribute('data-hit'), hit);
    assert.equal(slot.hasAttribute('data-hit'), hit);
    assert.equal(routes.querySelector('li'), row);
    assert.equal(routes.querySelector('.slot'), slot);
  };
  const interact = async type => {
    canvas.dispatchEvent(new window.MouseEvent(type, { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 35));
  };
  slash.RollOvered = true;
  await interact('pointermove');
  assertHit(true);
  diamond.Card.Selected = true;
  await interact('click');
  assertHit(false);
  diamond.Card.Selected = false;
  slash.RollOvered = false;
  diamond.OverState = true;
  canvas.addEventListener('click', () => slash.CardUI_Click(null), { once: true });
  await interact('click');
  assertHit(true);
  slash.Card.Selected = false;
  diamond.OverState = false;
  await interact('click');
  assertHit(false);

  hand.AreChoosingCard = false;
  hand.selectCardContext = null;
  for (const ui of hand.CardUis) ui.Activated = false;
  remaining = null;
  refresh();
  assert.equal(suggested(), '♠9雷杀', 'settlement and reward targeting reuse the last route');
  assert.equal(routes.querySelector('.slot'), slot);
  delete self.SelectSeatContext;
  refresh();
  assert.equal(routes.querySelector('.slot'), slot);
  map.mapState.currentPos = 6;
  refresh();
  assert.notEqual(routes.querySelector('.slot'), slot, 'a new position updates the detailed route during settlement');
  const labels = () => [...routes.querySelectorAll('.slot')].map(item => item.textContent);
  assert.ok(labels().includes('♠9雷杀'));
  assert.ok(labels().includes('♦J顺手'));
  const titles = [...routes.querySelectorAll('.slot')].map(item => item.title);
  assert.ok(titles.includes('方片J顺手牵羊'));
  assert.ok(titles.every(title => !/武器|青釭剑/u.test(title)), 'previously unavailable and equipped cards stay excluded');
  map.mapState.currentPos = 1;
  remaining = 0;
  refresh();
  assert.equal(suggested(), '♠缺', 'an updated quota applies when the map moves during settlement');
  slash.Activated = true;

  for (const context of [
    { Purpose: 'discard' }, { Purpose: 'give' }, { Purpose: 'keep' }, { Purpose: 'pindian' },
    { Skill: { SkillId: 4023 } }, { Skill: { SkillId: 3910 } }, null,
  ]) {
    hand.selectCardContext = { Purpose: 'deal' };
    remaining = 1;
    refresh();
    assert.equal(suggested(), '♠9雷杀');
    hand.selectCardContext = context;
    hand.AreChoosingCard = Boolean(context);
    self.seat.InDealRound = Boolean(context);
    refresh();
    assert.equal(suggested(), '♠9雷杀');
    hand.selectCardContext = null;
    hand.AreChoosingCard = false;
    self.seat.InDealRound = true;
    refresh();
    assert.equal(suggested(), '♠9雷杀');
  }
  hand.selectCardContext = { Skill: { SkillId: 0 } };
  hand.AreChoosingCard = true;
  refresh();
  assert.equal(suggested(), '♠9雷杀', 'a blank skill id still allows live deal advice');
  map.visible = false;
  refresh();
  assert.equal(routes.hidden, true);
  map.visible = true;
  hand.selectCardContext = null;
  hand.AreChoosingCard = false;
  refresh();
  assert.equal(suggested(), '♠9雷杀');

  hand.selectContext = { Purpose: 'deal' };
  self.seat.InDealRound = false;
  self.seat.InOwnRound2 = false;
  refresh();
  assert.equal(suggested(), '♠9雷杀', 'the lowercase deal context opens detail before the seat turn flag catches up');
  self.seat.InDealRound = true;
  hand.selectContext = { Skill: { ID: 4023 } };
  hand.AreChoosingCard = true;
  refresh();
  assert.equal(suggested(), '♠9雷杀');
  assert.equal(routes.querySelector('[data-hit]'), null);
  hand.CardUis = [];
  refresh();
  assert.equal(suggested(), '♠缺', 'an empty hand during Caifeng still shows each missing step');
});

test('Caifeng layout follows the native table through letterboxing and quarter turns', () => {
  for (const [screenW, screenH, turn] of [
    [1920, 1080, 0], [1280, 960, 0], [1180, 820, 0], [768, 1024, 0],
    [540, 820, 0], [844, 390, 0], [390, 844, 0], [390, 844, 90], [390, 844, -90],
  ]) {
    const stage = { width: 1320, height: 760, canvasDegree: turn, localToGlobal: point => point };
    const w = turn ? stage.height : stage.width, h = turn ? stage.width : stage.height;
    const scale = Math.min(screenW / w, screenH / h);
    const width = w * scale, height = h * scale;
    const left = (screenW - width) / 2, top = (screenH - height) / 2;
    const canvas = { getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }) };
    const window = { Laya: { stage, Render: { canvas } } };
    const hand = { parent: stage, width: 1320, height: 140, localToGlobal: ({ x, y }) => ({ x, y: y + 620 }) };
    const button = { x: 594, y: 551, width: 80, height: 43 };
    const bar = { parent: stage, btns: [button], x: 0, y: 0,
      localToGlobal({ x, y }) { return { x: x + this.x, y: y + this.y }; } };
    const viewport = { left: 0, top: 0, right: screenW, bottom: screenH };
    const geometry = () => suitGeometry(window, { stage, hand }, { bar, button });
    const fit = placeSuits(geometry(), viewport, []);
    assert.ok(fit?.size >= 24, `usable at ${screenW}×${screenH} (${turn}°)`);
    const span = fit.size * 4 + fit.gap * 3;
    const right = fit.left + (fit.vertical ? fit.size : span);
    const bottom = fit.top + (fit.vertical ? span : fit.size);
    assert.ok(fit.left >= left && fit.top >= top && right <= left + width && bottom <= top + height);
    const { confirm } = geometry();
    if (turn > 0) assert.ok(bottom < confirm.top);
    else if (turn < 0) assert.ok(fit.top > confirm.bottom);
    else assert.ok(right < confirm.left);
    const centerDelta = turn ? fit.left + right - confirm.left - confirm.right : fit.top + bottom - confirm.top - confirm.bottom;
    assert.ok(Math.abs(centerDelta) <= 1, 'the row is centered on the confirm line');
    bar.SetActualSize = () => {};
    bar.width = 930;
    const chatGeometry = geometry();
    assert.ok(placeSuits(chatGeometry, viewport, []));
    if (!turn) assert.ok(chatGeometry.table.right < left + width, 'chat width lies outside the playable table');
  }
});

test('Classic Caifeng aligns with the actual confirm button and stays locked while the bar moves', t => {
  const { window } = new JSDOM('<body></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  const stage = { width: 1320, height: 760, localToGlobal: point => point };
  const viewport = { left: 0, top: 0, right: stage.width, bottom: stage.height };
  window.innerWidth = stage.width;
  window.innerHeight = stage.height;
  const canvas = { getBoundingClientRect: () => ({ ...viewport, width: stage.width, height: stage.height }) };
  window.Laya = { stage, Render: { canvas } };
  const hand = { parent: stage, y: 591, width: 1320, height: 169,
    localToGlobal({ x, y }) { return { x, y: y + this.y }; } };
  const box = fit => ({ x: fit.left, y: fit.top, right: fit.left + fit.size * 4 + fit.gap * 3, bottom: fit.top + fit.size });
  for (const [chatWidth, selfY, selfH, barY] of [[0, 611, 149, -81], [240, 611, 149, -81]]) {
    const tableWidth = stage.width - chatWidth;
    const self = { parent: stage, y: selfY, width: stage.width, height: selfH,
      localToGlobal({ x, y }) { return { x, y: y + this.y }; } };
    const button = { x: tableWidth / 2 - 115, y: 40, width: 80, height: 43 };
    const bar = { parent: self, width: tableWidth - 150, SetActualSize() {},
      pos(x, y) { Object.assign(this, { x, y }); },
      localToGlobal({ x, y }) { return { x: x + this.x, y: y + this.y + self.y }; } };
    bar.pos(75, barY);
    const geometry = () => suitGeometry(window, { stage, hand }, { bar, button });
    const { confirm, table } = geometry();
    assert.deepEqual(table, { left: 0, right: tableWidth, top: 0, bottom: stage.height });
    assert.deepEqual(confirm, { left: button.x + 75, right: button.x + 155, top: selfY + barY + 40, bottom: selfY + barY + 83 });
    const fit = placeSuits(geometry(), viewport, []);
    const row = box(fit);
    assert.equal(row.right, confirm.left - 8);
    assert.equal(row.y, Math.round((confirm.top + confirm.bottom - fit.size) / 2));
    assert.ok(row.bottom <= selfY, 'suit row stays above the 149px SelfSeatUi bottom strip');
    const localScope = new ResourceScope();
    const overlay = createOverlay({ window, document: window.document, scope: localScope,
      ui: { mountStyles() {}, nativeTheme: { watch() {} } } }, () => {});
    const suits = window.document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.suits');
    overlay.updateSuits(geometry(), [], new Set());
    const lockedStyle = suits.style.cssText;
    bar.pos(68, barY - 35);
    overlay.updateSuits(geometry(), [], new Set());
    assert.equal(suits.style.cssText, lockedStyle, 'moving the bar keeps the locked confirm-row position');
    window.SystemContext = { gameWidth: 1100, gameHeight: 633, gameScale: 1.2 };
    bar.pos(75, barY - 50);
    overlay.updateSuits(geometry(), [], new Set());
    const resizedConfirm = geometry().confirm;
    const resizedSize = Number.parseFloat(suits.style.getPropertyValue('--suit-size'));
    assert.equal(Number.parseFloat(suits.style.top), Math.round((resizedConfirm.top + resizedConfirm.bottom - resizedSize) / 2),
      'changing game resolution or scale re-anchors suits to the updated confirm button');
    delete window.SystemContext;
    bar.pos(75, barY);
    localScope.dispose();
    assert.deepEqual(placeSuits(geometry(), viewport, [table]), placeSuits(geometry(), viewport, []), 'a blocked row keeps the shortcut visible');
    const clipped = { left: confirm.left - 30, top: confirm.top + 5, right: confirm.left + 24, bottom: confirm.bottom + 5 };
    const fallback = box(placeSuits(geometry(), clipped, [table]));
    assert.ok(fallback.x >= clipped.left && fallback.y >= clipped.top
      && fallback.right <= clipped.right && fallback.bottom <= clipped.bottom);
  }
});

test('Caifeng stays anchored directly left of confirm even when hand cards are present or raised', t => {
  const { window } = new JSDOM('<body></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  window.innerWidth = 1320;
  window.innerHeight = 760;
  const stage = { width: 1320, height: 760, localToGlobal: point => point };
  window.Laya = { stage, Render: { canvas: { getBoundingClientRect: () => ({
    left: 0, top: 0, right: 1320, bottom: 760, width: 1320, height: 760,
  }) } } };
  const hand = { parent: stage, NORMAL_Y: 32, SELECTED_Y: 15,
    localToGlobal({ x, y }) { return { x, y: y + 591 }; } };
  const bar = { parent: stage, width: 1170, SetActualSize() {},
    localToGlobal({ x, y }) { return { x: x + 75, y: y + 480 }; } };
  const button = { x: 545, y: 40, width: 80, height: 43 };
  const overlay = createOverlay({ window, document: window.document, scope,
    ui: { mountStyles() {}, nativeTheme: { watch() {} } } }, () => {});
  const suits = window.document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.suits');
  const face = { render: hand, renderX: 440, renderY: hand.NORMAL_Y, renderWidth: 83, renderHeight: 108 };
  const cards = [{ ui: { ...pickable(10, 1), bmpFace: face }, id: 10, inHand: true }];
  const geometry = suitGeometry(window, { stage, hand }, { bar, button });
  overlay.updateSuits(geometry, cards, new Set());
  const position = suits.style.cssText;
  assert.equal(suits.hidden, false);
  const size = Number.parseFloat(suits.style.getPropertyValue('--suit-size'));
  const gap = Number.parseFloat(suits.style.getPropertyValue('--suit-gap'));
  assert.equal(Number.parseFloat(suits.style.left) + size * 4 + gap * 3, geometry.confirm.left - 8);
  assert.equal(Number.parseFloat(suits.style.top), Math.round((geometry.confirm.top + geometry.confirm.bottom - size) / 2));
  face.renderY = hand.SELECTED_Y;
  cards[0].ui.Card.Selected = true;
  overlay.updateSuits(geometry, cards, new Set());
  assert.equal(suits.style.cssText, position);
});

test('Caifeng uses the flattened button box if the standard local position is unavailable', () => {
  const stage = { width: 1320, height: 760, localToGlobal: point => point };
  const window = { Laya: { stage, Render: { canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1320, height: 760 }) } } } };
  const bar = { parent: stage, width: 1170, SetActualSize() {} };
  const button = { render: stage, renderX: 620, renderY: 571, renderWidth: 80, renderHeight: 43 };
  assert.deepEqual(suitGeometry(window, { stage }, { bar, button }).confirm,
    { left: 620, right: 700, top: 571, bottom: 614 });
});

function pickable(id, suit, selected = false, activated = true) {
  return {
    Card: { CardId: id, FlowerOnSeat: suit, Selected: selected },
    Activated: activated, calls: 0,
    CardUI_Click(event) { assert.equal(event, null); this.calls++; this.Card.Selected = !this.Card.Selected; },
  };
}

test('Caifeng toggles hand and equipped cards of one suit, skipping locks and unavailable cards', () => {
  const context = { Skill: { SkillId: 4023 } };
  const lockedHeart = pickable(10, 1, true), heart = pickable(11, 1, true), nextHeart = pickable(12, 1);
  const spade = pickable(13, 3, true), club = pickable(14, 4, false, false), diamond = pickable(15, 2);
  const heartEquip = pickable(17, 1), lockedEquip = pickable(18, 2, true);
  const spadeEquip = pickable(19, 3), unavailableEquip = pickable(20, 4, false, false);
  const hand = { SelectContext: context, AreChoosingCard: true,
    CardUis: [lockedHeart, heart, nextHeart, spade, club, diamond],
    EquipCardUis: [heartEquip, lockedEquip, spadeEquip, unavailableEquip] };
  const locked = new Set([10, 18]);
  assert.equal(caifengContext(hand), context);
  selectSuit(hand, context, locked, 1, false);
  assert.deepEqual(hand.CardUis.map(ui => ui.Card.Selected), [true, true, true, true, false, false]);
  assert.deepEqual(hand.EquipCardUis.map(ui => ui.Card.Selected), [true, true, false, false]);
  assert.equal(heart.calls + spade.calls + lockedHeart.calls, 0);
  selectSuit(hand, context, locked, 2, false);
  assert.deepEqual(hand.CardUis.map(ui => ui.Card.Selected), [true, true, true, true, false, true]);
  selectSuit(hand, context, locked, 1, false);
  selectSuit(hand, context, locked, 4, false);
  assert.deepEqual(hand.CardUis.map(ui => ui.Card.Selected), [true, false, false, true, false, true]);
  assert.deepEqual(hand.EquipCardUis.map(ui => ui.Card.Selected), [false, true, false, false]);
  selectSuit(hand, context, locked, 1, true);
  assert.deepEqual(hand.CardUis.map(ui => ui.Card.Selected), [false, false, false, true, false, true]);
  assert.deepEqual(hand.EquipCardUis.map(ui => ui.Card.Selected), [false, false, true, false]);
  assert.equal(club.calls + unavailableEquip.calls, 0);
  hand.SelectContext = { Skill: { SkillId: 3910 } };
  assert.equal(caifengContext(hand), null);
  selectSuit(hand, context, locked, 1, false);
  assert.equal(diamond.Card.Selected, true);
});

test('stops a bulk pick if the native selection context is replaced mid-action', () => {
  const first = pickable(1, 4), second = pickable(2, 4);
  const context = { Skill: { ID: 4023 } };
  const hand = { selectCardContext: context, areChoosingCard: true, cardUis: [first, second] };
  first.CardUI_Click = () => { hand.areChoosingCard = false; };
  selectSuit(hand, context, new Set(), 4, false);
  assert.equal(second.calls, 0);
});
