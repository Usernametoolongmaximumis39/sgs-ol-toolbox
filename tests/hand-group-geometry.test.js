import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/plugins/cards/hand-groups.js', import.meta.url), 'utf8')
  .replace(/\r\n/g, '\n');
const start = source.indexOf('  function draw() {');
const applyStart = source.indexOf('  function apply() {', start);
const end = source.indexOf('\n  }', applyStart);
assert.ok(start >= 0 && applyStart > start && end > applyStart);

const fixtureMethods = new Function(
  'ctx', 'container', 'root', 'labels', 'theme', 'HAND_GROUP_NAMES', 'groupedHandLayout', 'hide',
  `const mode = 'type';
let lastLayout;
${source.slice(start, end + '\n  }'.length)}
return {
  apply,
  drawLayout(value) {
    lastLayout = value;
    draw();
  },
};`,
);

function fixture(controls) {
  const cards = [{ EndX: 10 }, { EndX: 50 }];
  const labels = [];
  const dividers = [];
  const layout = { overlapping: true, keys: ['first', 'first'], positions: [0, 12], width: 42 };
  let visibilityReads = 0;
  if (controls) {
    Object.defineProperty(controls, 'visible', {
      get() {
        assert.ok(++visibilityReads <= 128, 'Lane search exceeded its test guard');
        return true;
      },
    });
  }
  const container = {
    cardUis: cards,
    HandCardRect: { x: 0, width: 120 },
    CardUiSize: { width: 30 },
    NORMAL_Y: 100,
    getChildByName: () => controls,
  };
  const root = {
    visible: true,
    addChild() {},
    graphics: {
      clear() { dividers.length = 0; },
      drawRect(...args) { dividers.push(args); },
    },
  };
  class Text {
    pos(x, y) { this.position = [x, y]; }
  }
  const methods = fixtureMethods(
    { settings: { get: () => true }, window: { Laya: { Text } } },
    container, root, labels, { palette: {} }, { first: 'A' }, () => layout,
    () => { root.visible = false; },
  );
  return { ...methods, container, root, cards, labels, dividers, layout };
}

for (const [name, invalidate] of [
  ['rect.x is NaN', f => { f.container.HandCardRect.x = NaN; }],
  ['rect.x is infinite', f => { f.container.HandCardRect.x = Infinity; }],
  ['NORMAL_Y is NaN', f => { f.container.NORMAL_Y = NaN; }],
  ['NORMAL_Y is infinite', f => { f.container.NORMAL_Y = -Infinity; }],
  ['card width is infinite', f => { f.container.CardUiSize.width = Infinity; }],
  ['layout width is NaN', f => { f.layout.width = NaN; }],
  ['layout position is infinite', f => { f.layout.positions[1] = Infinity; }],
]) {
  test(`hand groups: ${name} leaves native hand positions intact`, () => {
    const f = fixture({ x: 0, y: -1000, width: 120, height: 2000 });
    invalidate(f);
    f.apply();
    assert.equal(f.root.visible, false);
    assert.deepEqual(f.cards.map(card => card.EndX), [10, 50]);
    assert.deepEqual(f.labels, []);
    assert.deepEqual(f.dividers, []);
  });
}

for (const controls of [
  { x: NaN, y: 0, width: 120, height: 1000 },
  { x: 0, y: -Infinity, width: 120, height: Infinity },
  { x: 0, y: -1000, width: Infinity, height: 2000 },
  { x: 0, y: -1000, width: 120, height: -1 },
  { x: 0, y: 1e308, width: 120, height: 1e308 },
]) {
  test(`hand groups: malformed controls allow the first label lane (${Object.values(controls).join(', ')})`, () => {
    const f = fixture(controls);
    f.apply();
    assert.deepEqual(f.cards.map(card => card.EndX), [10, 22]);
    assert.equal(f.labels.length, 1);
    assert.equal(f.labels[0].visible, true);
    assert.deepEqual(f.labels[0].position, [12, 81]);
    assert.equal(f.dividers.length, 1);
  });
}

test('hand groups: draw hides stale labels for invalid cached geometry', () => {
  const f = fixture({ x: 0, y: 0, width: 0, height: 0 });
  f.apply();
  assert.equal(f.labels[0].visible, true);
  f.drawLayout({ layout: f.layout, start: NaN, y: 100, cardWidth: 30 });
  assert.equal(f.root.visible, false);
  assert.equal(f.labels[0].visible, false);
  assert.deepEqual(f.dividers, []);
});

test('hand groups: controls covering all candidate lanes terminate the search', () => {
  const controls = { x: 0, y: 0, width: 120, height: 0 };
  const f = fixture(controls);
  f.apply();
  assert.equal(f.labels[0].visible, true);

  controls.y = -1e10;
  controls.height = 2e10;
  f.drawLayout({ layout: f.layout, start: 10, y: 100, cardWidth: 30 });
  assert.equal(f.labels[0].visible, false);
  assert.deepEqual(f.dividers, []);
});
