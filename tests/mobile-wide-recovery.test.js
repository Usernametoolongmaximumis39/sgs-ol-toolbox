import assert from 'node:assert/strict';
import test from 'node:test';
import { hasOnlySoftEdges, paintedWindow } from '../src/plugins/skins/background-framing.js';

// A value of 1 denotes an uncovered pixel during any part of the loop.
function plate(rect) {
  const mask = new Uint8Array(240 * 144).fill(1);
  for (let row = rect.y; row < rect.y + rect.height; row++) {
    mask.fill(0, row * 240 + rect.x, row * 240 + rect.x + rect.width);
  }
  return mask;
}
const head = { x: 65, y: 32, width: 18, height: 16 };

test('移动版壁纸仅允许极少的半透明边缘，空洞、极淡点和全图淡化均拒绝', () => {
  const data = new Uint8ClampedArray(4800 * 4).fill(255);
  assert.equal(hasOnlySoftEdges({ data }), true);
  data[3] = 194;
  assert.equal(hasOnlySoftEdges({ data }), true);
  data[3] = 39;
  assert.equal(hasOnlySoftEdges({ data }), false);
  data[3] = 0;
  assert.equal(hasOnlySoftEdges({ data }), false);
  data.fill(250);
  assert.equal(hasOnlySoftEdges({ data }), false);
  assert.equal(hasOnlySoftEdges({ data: [] }), false);
});

test('移动版壁纸在实际画板内取景，允许背景偏离骨架原点', () => {
  const rect = { x: 8, y: 12, width: 160, height: 90 };
  const mask = plate(rect);
  assert.deepEqual(paintedWindow(mask, 240, 144, head, 160), rect);
  mask[84 * 240 + 151] = 1;
  const smaller = paintedWindow(mask, 240, 144, head, 160);
  assert.ok(smaller && smaller.width < 160);
  assert.ok(smaller.x + smaller.width <= 151 || smaller.y + smaller.height <= 84);
});

test('移动版壁纸拒绝内部露底、缺人物或过小的安全区域', () => {
  const mask = plate({ x: 8, y: 12, width: 160, height: 90 });
  assert.equal(paintedWindow(mask, 240, 144, { ...head, x: 183 }, 160), undefined);
  mask[40 * 240 + 74] = 1;
  assert.equal(paintedWindow(mask, 240, 144, head, 160), undefined);
  const tiny = plate({ x: 52, y: 26, width: 56, height: 44 });
  assert.equal(paintedWindow(tiny, 240, 144, head, 160), undefined);
});

test('移动版壁纸可保留多人合图中位置靠下的目标人物', () => {
  const mask = plate({ x: 24, y: 16, width: 192, height: 108 });
  const child = { x: 75, y: 76, width: 18, height: 16 };
  assert.deepEqual(paintedWindow(mask, 240, 144, child, 192), { x: 24, y: 16, width: 192, height: 108 });
});
