import assert from 'node:assert/strict';
import { test } from 'node:test';
import { continueRoute, planRoutes, readBoard, traceRoute } from '../src/plugins/play-assist/peixiu/routes.js';
import { routeCities } from '../src/plugins/play-assist/peixiu/guide.js';
import { createMapPath, pathEdges, visibleEdges } from '../src/plugins/play-assist/peixiu/path.js';

function board(Cells, currentPos, cities, arrows = [], drawnCells = []) {
  return readBoard({ currentPos, drawnCells, mapConfig: {
    Cells,
    RewardCells: cities.map(CellID => ({ CellID })),
    SpecialCells: arrows.map(([CellID, Param1, Param2]) => ({ CellID, EffectID: 3, Param1, Param2 })),
  } });
}

test('traces paid slides and chained arrows from their actual landing points', () => {
  const map = board([7, 8, 9, 12, 13, 14, 18, 19], 7, [8, 14, 18], [[8, 4, 1], [14, 1, 1]]);
  const plan = planRoutes(map);
  assert.deepEqual(traceRoute(map, plan.paths[0]), [
    { suit: 3, from: 7, to: 13, cells: [8, 9, 14, 13], cities: [8, 14], segments: [
      { suit: 3, from: 7, to: 9, cells: [8, 9], cities: [8], arrow: null },
      { suit: 4, from: 9, to: 14, cells: [14], cities: [14], arrow: 8 },
      { suit: 1, from: 14, to: 13, cells: [13], cities: [], arrow: 14 },
    ] },
    { suit: 4, from: 13, to: 18, cells: [18], cities: [18], segments: [
      { suit: 4, from: 13, to: 18, cells: [18], cities: [18], arrow: null },
    ] },
  ]);
  for (const path of plan.paths) {
    const steps = traceRoute(map, path);
    assert.deepEqual(steps.map(step => step.suit), path);
    assert.deepEqual(steps.flatMap(step => step.cities).sort((a, b) => a - b), [8, 14, 18]);
  }
  assert.deepEqual(planRoutes(map), plan);
});

test('queued arrow effects keep crossing order and only reward cells count as cities', () => {
  const map = board([1, 2, 3, 4, 5, 9, 10, 14, 15], 1, [2, 5, 9, 10, 14],
    [[2, 4, 1], [4, 1, 1], [10, 4, 2]]);
  const [step] = traceRoute(map, [3]);
  assert.deepEqual(step.segments.map(segment => segment.arrow), [null, 2, 4, 10]);
  assert.deepEqual(step.cells, [2, 3, 4, 5, 10, 9, 14]);
  assert.deepEqual(step.cities, [2, 5, 10, 9, 14]);
  assert.equal(step.to, 14);
});

test('city skill rows follow the path even when one westward slide crosses cities in descending order', () => {
  const map = board([1, 2, 3, 4, 5, 6], 5, [1, 2, 3, 4, 6], [], [3]);
  const cities = [1, 2, 3, 4, 6].map(cell => ({ cell, drawn: cell === 3 }));
  const rows = routeCities(cities, traceRoute(map, [1, 4]));
  assert.deepEqual(rows.map(({ city, step }) => [city.cell, step]), [[4, 1], [2, 1], [1, 1], [6, 2], [3, null]]);
  assert.equal(rows.at(-1).city.drawn, true);
});

test('retains retraced cells while skipping previously drawn rewards and spent arrows', () => {
  const map = board([1, 2, 3, 4], 1, [1, 2, 3, 4], [[2, 1, 1], [3, 1, 3], [4, 3, 2]], [2]);
  const [first, second] = traceRoute(map, [3, 3]);
  assert.deepEqual(first.cells, [2, 3, 4, 3, 2, 1, 2, 3]);
  assert.deepEqual(first.cities, [3, 4]);
  assert.deepEqual(first.segments.map(segment => segment.arrow), [null, 3, 4]);
  assert.deepEqual(second.cells, [4]);
  assert.deepEqual(second.cities, []);
  assert.equal(second.segments.length, 1);
});

test('keeps blocked arrow segments, normalizes coordinates and rejects invalid routes', () => {
  const map = board([17, 18, 23, 25], 43, [53, 55], [[53, 3, 1]]);
  const [step] = traceRoute(map, [4]);
  assert.deepEqual(step.cities, [23]);
  assert.deepEqual(step.segments[1], { suit: 3, from: 23, to: 23, arrow: 23, cells: [], cities: [] });
  assert.deepEqual(traceRoute(null, [4]), []);
  for (const path of [null, [], [5], [4, 3], [4, 0], [4, '2']]) assert.deepEqual(traceRoute(map, path), []);
});

test('native path keeps retraced edges separate and does not draw an arrow through a wall', () => {
  const map = board([1, 2, 3], 1, [2, 3], [[2, 1, 1], [3, 2, 1]]);
  const edges = pathEdges(traceRoute(map, [3, 1]));
  assert.deepEqual(edges.map(e => [e.from, e.to, e.step, e.auto, e.index, e.lane.length]), [
    [1, 2, 0, false, 0, 2], [2, 3, 0, false, 0, 2],
    [3, 2, 0, true, 1, 2], [2, 1, 1, false, 1, 2],
  ]);
});

test('four passes over one border occupy only two lanes and previewing a later card lifts its step', () => {
  const edges = pathEdges(traceRoute(board([1, 2], 1, [2]), [3, 1, 3, 1]));
  assert.equal(edges.length, 4);
  for (const active of [0, 1, 2, 3]) {
    const visible = visibleEdges(edges, active);
    assert.equal(visible.length, 2);
    assert.equal(visible.at(-1).step, active);
    assert.equal(visible[0].from, visible[1].to);
    assert.equal(visible[0].to, visible[1].from);
  }
});

test('map path follows native slots and never changes card or tile input', () => {
  const trace = traceRoute(board([1, 2, 7], 1, [2, 7], [[2, 4, 1]]), [3]);
  let dispose, sprite, paints = 0;
  const heads = [];
  let opacity = 1;
  const saved = [];
  class Sprite {
    graphics = {
      clear() { heads.length = 0; paints++; },
      save() { saved.push(opacity); },
      alpha(value) { opacity *= value; },
      restore() { opacity = saved.pop(); },
      drawLine() {},
      drawPoly(x, y, points, ink, border) { heads.push({ x, y, points, opacity, ink, border }); },
    };
    destroy() { this.destroyed = true; }
  }
  const draw = createMapPath({ scope: { add(fn) { dispose = fn; } }, window: { Laya: { Sprite } } });
  const root = { addChild(child) { sprite = child; child.parent = this; } };
  const slots = Array.from({ length: 25 }, (_, n) => ({
    parent: root, width: 174, height: 58, x: (n % 5) * 174, y: Math.floor(n / 5) * 58,
  }));
  const map = { width: 1320, boardRoot: root, boardCellSlots: slots };
  const boxes = { map, table: { left: 0, right: 960 } };
  draw(boxes, trace);
  assert.equal(sprite.mouseEnabled, false);
  assert.equal(sprite.mouseThrough, true);
  assert.equal(heads.length, 2);
  assert.ok(heads[0].x > 174 && heads[0].x < 348 && heads[0].y === 29 && heads[0].points[2] < 0);
  assert.ok(heads[1].y > 58 && heads[1].y < 116 && heads[1].points[3] < 0);
  draw(boxes, trace);
  assert.equal(paints, 1);
  const multi = traceRoute(board([1, 2, 7], 1, [2, 7]), [3, 4, 2, 1]);
  const primary = heads[0];
  draw(boxes, multi);
  assert.equal(heads.length, 3, 'look ahead by two paid moves, never three');
  assert.deepEqual(heads[0], primary, 'the main direction keeps its location and contrast');
  assert.ok(heads[1].points[3] < 0 && heads[2].points[3] > 0);
  assert.notEqual(heads[1].x, heads[2].x, 'outward and return previews occupy separate lanes');
  assert.ok(heads[1].opacity < .7 && heads[1].opacity > heads[2].opacity && heads[2].opacity > 0);
  assert.ok(heads.slice(1).every(h => !h.border && h.ink !== primary.ink));
  assert.deepEqual([opacity, saved.length], [1, 0]);
  slots[6].visible = false;
  draw(boxes, multi);
  assert.deepEqual(heads, [primary], 'a missing future tile only hides the affected preview and its tail');
  slots[6].visible = true;
  draw(boxes, multi, 2);
  assert.equal(heads.length, 2);
  assert.ok(heads[0].points[3] > 0 && heads[0].opacity === 1, 'only the selected northward step is bright');
  assert.ok(heads[1].points[2] > 0 && heads[1].opacity < 1);
  draw(boxes, multi, 3);
  assert.equal(heads.length, 1, 'never preview earlier moves');
  const loop = traceRoute(board([1, 2], 1, [2]), [3, 1, 3, 1]);
  draw(boxes, loop);
  assert.equal(heads.length, 2, 'the same direction cannot be repeated');
  assert.deepEqual(heads[0], primary);
  assert.notEqual(heads[1].y, primary.y);
  const long = traceRoute(board(Array.from({ length: 25 }, (_, i) => i + 1), 1, [2]), [3, 4, 1]);
  draw(boxes, long);
  assert.equal(heads.filter(h => h.opacity === 1).length, 4, 'never cut the active slide');
  assert.equal(heads.filter(h => h.opacity < 1).length, 6, 'cap secondary arrows on long slides');
  const chained = traceRoute(board([1, 2, 7, 8], 1, [8], [[2, 4, 1]]), [3, 3]);
  draw(boxes, chained);
  assert.equal(heads.length, 3);
  assert.equal(heads[0].opacity, 1);
  assert.equal(heads[1].opacity, 1, 'triggered arrows remain part of the active step');
  assert.ok(heads[2].opacity < 1);
  draw(boxes, trace);
  const x = heads[0].x;
  for (const slot of slots) slot.x += 40;
  draw(boxes, trace);
  assert.equal(heads[0].x, x + 40);
  map.isPlayingMoveTween = true;
  draw(boxes, trace);
  assert.equal(sprite.destroyed, true);
  map.isPlayingMoveTween = false;
  draw(boxes, trace);
  assert.ok(!sprite.destroyed);
  dispose();
  assert.equal(sprite.destroyed, true);
});

test('a pinned plan follows real landings, including chained effects, only while its remaining route is valid', () => {
  const cells = [7, 8, 9, 12, 13, 14, 18, 19];
  const cities = [8, 14, 18], arrows = [[8, 4, 1], [14, 1, 1]];
  const original = board(cells, 7, cities, arrows);
  const trace = traceRoute(original, [3, 4]);
  const next = board(cells, 13, cities, arrows, [8, 14]);
  const plan = planRoutes(next);
  const selected = continueRoute(next, plan, trace);
  assert.deepEqual(selected, [4]);
  assert.ok(plan.paths.includes(selected));
  const other = board(cells, 9, cities, arrows, [8, 14]);
  assert.equal(continueRoute(other, planRoutes(other), trace), null);
  const stale = board(cells, 13, cities, arrows, [8]);
  assert.equal(continueRoute(stale, planRoutes(stale), trace), null);
  const different = board([...cells, 23], 13, cities, arrows, [8, 14]);
  assert.equal(continueRoute(different, planRoutes(different), trace), null);
  const limited = { covered: 1, paths: [[3, 4, 1], [1, 3, 4, 1], [2, 4]] };
  const pinned = continueRoute(next, limited, trace);
  assert.equal(limited.paths.length, 3);
  assert.equal(limited.paths[2], pinned);
  assert.deepEqual(pinned, [4], 'a valid tail stays selectable beyond the new top three');
});
