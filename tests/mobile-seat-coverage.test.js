import test from 'node:test';
import assert from 'node:assert/strict';
import { compositeCrops, mobileSeatLoss, edgeColours, insetTopStrip } from '../src/plugins/skins/mobile-seat-coverage.js';
import { mobileSeatCandidates } from '../src/plugins/skins/mobile-seat-framing.js';

test('合成候选覆盖搜索尾部，不重复读取近似机位', () => {
  const cameras = Array.from({ length: 600 }, (_, index) =>
    ({ x: index / 100, y: 8, scale: .5, score: index / 1000 }));
  const losses = cameras.map(() => ({ area: .01, edge: .1 }));
  cameras.push({ x: 90, y: 12, scale: .6, score: 1.5 });
  losses.push({ area: 0, edge: 0 });
  assert.deepEqual(compositeCrops(cameras, losses, 146, 172), [cameras[0], cameras.at(-1)]);
  assert.deepEqual(compositeCrops(cameras, losses.map(() => ({ area: 1, edge: 1 })), 146, 172), []);
});

test('相同面积的缺口区分主体中断和外缘，透明点不能伪造完整背景', () => {
  const image = { width: 20, height: 20, data: new Uint8ClampedArray(1600).fill(255) };
  const gap = row => image.data.fill(0, (row * 20 + 5) * 4, (row * 20 + 15) * 4);
  gap(0);
  const rim = mobileSeatLoss(image);
  image.data.fill(255);
  gap(9);
  const center = mobileSeatLoss(image);
  assert.equal(rim.area, center.area);
  assert.equal(rim.center, 0);
  assert.equal(center.longest, .5);
  image.data.fill(0);
  assert.equal(edgeColours(image), undefined);
});

test('补底色来自同一背景，保留已有像素、不会向相邻行尾绕回', () => {
  const data = Uint8ClampedArray.from([
    24, 53, 146, 255, 0, 0, 0, 0, 0, 0, 0, 0,
    248, 58, 3, 255, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  const result = edgeColours({ width: 3, height: 2, data });
  assert.deepEqual([...result.slice(8, 12)], [24, 53, 146, 255]);
  assert.deepEqual([...result.slice(-4)], [248, 58, 3, 255]);
  assert.equal(data[11], 0);
});

test('宽幅露底才触发收边，优先保留待机中最高的人脸边界', () => {
  const camera = { x: 4, y: 10, scale: .5 };
  const image = { width: 60, height: 100, data: new Uint8ClampedArray(24000).fill(255) };
  const face = { top: -80 };
  assert.equal(insetTopStrip(camera, face, 100, image), undefined);
  image.data.fill(0, 0, 5 * 60 * 4);
  assert.deepEqual(insetTopStrip(camera, face, 100, image), { ...camera, y: 16 });
  assert.equal(insetTopStrip(camera, { top: -88 }, 100, image), undefined);
  image.data.fill(0);
  assert.equal(insetTopStrip(camera, face, 100, image), undefined);
});

test('窄框可按高度调整主体占比，保留脸部和纹理分辨率限制', () => {
  const frame = { x: -500, y: -500, width: 1000, height: 1000 };
  const camera = { x: 0, y: 0, scale: .2 };
  const face = { left: -60, right: 60, top: -96, bottom: 48, width: 120, texelWidth: 54 };
  const crops = mobileSeatCandidates(frame, 114, 184, camera, face, camera, false, true);
  assert.ok(crops.some(c => c.scale * face.width / 114 > .38));
  for (const c of crops) {
    assert.ok(c.scale * face.width <= face.texelWidth);
    assert.ok((face.top - c.y) * c.scale + 92 > 0);
    assert.ok((face.right - c.x) * c.scale + 57 < 114);
  }
});
