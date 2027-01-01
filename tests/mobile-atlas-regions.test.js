import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareMobileAtlasRegions } from '../src/plugins/skins/mobile-atlas-regions.js';

class MeshAttachment {
  constructor(degrees = 0) {
    this.region = { u: .25, v: .25, width: 32, height: 16, originalWidth: 64, originalHeight: 32,
      offsetX: 8, offsetY: 4, degrees, page: { width: 128, height: 128 } };
    this.vertices = [0, 0, 64, 0, 64, 32, 0, 32];
    this.triangles = [0, 1, 2, 0, 2, 3];
    this.worldVerticesLength = 8;
    // Page-space positions after Spine has converted the original image:
    // offsets measure from the lower-left of the unrotated source.
    this.uvs = new Float32Array([0, 1, 2, 3].flatMap(i => {
      const x = this.vertices[i * 2] - 8, y = this.vertices[i * 2 + 1] - 12;
      const pos = { 0: [x, y], 90: [y, 32 - x], 180: [32 - x, 16 - y], 270: [16 - y, x] }[degrees];
      return pos.map(v => .25 + v / 128);
    }));
  }
  computeWorldVertices(slot, start, count, out, offset, stride) {
    assert.equal(count, 8);
    const v = slot.deform ?? this.vertices;
    for (let i = start; i < start + count; i += 2, offset += stride) {
      out[offset] = v[i]; out[offset + 1] = v[i + 1];
    }
  }
}

const prepare = (...list) => prepareMobileAtlasRegions({ MeshAttachment }, {
  skins: list.map(attachment => ({ getAttachments: () => [{ attachment }] })),
});
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-4, actual + ' vs ' + expected);

for (const rotation of [0, 90, 180, 270]) test('手杀图集按透明边裁剪且保留映射和变形，旋转 ' + rotation, () => {
  const mesh = new MeshAttachment(rotation), setup = mesh.vertices;
  prepare(mesh, mesh);
  const compute = mesh.computeWorldVertices;
  prepare(mesh);
  assert.equal(mesh.computeWorldVertices, compute);
  assert.equal(mesh.vertices, setup);
  const v = new Float32Array(mesh.worldVerticesLength);
  mesh.computeWorldVertices({}, 0, v.length, v, 0, 2);
  let area = 0;
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    const [a, b, c] = mesh.triangles.slice(i, i + 3).map(id => id * 2);
    const cross = (v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[c] - v[a]);
    assert.ok(cross > 0);
    area += cross / 2;
  }
  close(area, 32 * 16);
  for (let i = 0; i < v.length; i += 2) {
    const x = v[i] - 8, y = v[i + 1] - 12;
    assert.ok(x >= -1e-5 && x <= 32 + 1e-5 && y >= -1e-5 && y <= 16 + 1e-5);
    const pos = { 0: [x, y], 90: [y, 32 - x], 180: [32 - x, 16 - y], 270: [16 - y, x] }[rotation];
    close((mesh.uvs[i] - .25) * 128, pos[0]);
    close((mesh.uvs[i + 1] - .25) * 128, pos[1]);
  }
  // Only vertex 2 moves. Its weight varies on either side of the diagonal.
  const slot = { deform: [0, 0, 64, 0, 80, 24, 0, 32] };
  const packed = new Float32Array(v.length * 4).fill(-1);
  mesh.computeWorldVertices(slot, 2, v.length - 2, packed, 3, 8);
  for (let i = 2, j = 3; i < v.length; i += 2, j += 8) {
    const weight = Math.min(v[i] / 64, v[i + 1] / 32);
    close(packed[j], v[i] + 16 * weight);
    close(packed[j + 1], v[i + 1] - 8 * weight);
    assert.equal(packed[j + 2], -1);
  }
});

test('手杀图集未越界网格与共享原始数组的关联网格互不干扰', () => {
  const mesh = new MeshAttachment(), linked = new MeshAttachment();
  linked.vertices = mesh.vertices;
  linked.triangles = mesh.triangles;
  linked.uvs = new Float32Array([.25, .25, .5, .25, .5, .375, .25, .375]);
  const { triangles, uvs, computeWorldVertices } = linked;
  prepare(mesh, linked, {}, null);
  assert.equal(linked.computeWorldVertices, computeWorldVertices);
  assert.notEqual(mesh.computeWorldVertices, computeWorldVertices);
  assert.equal(mesh.vertices, linked.vertices);
  assert.equal(linked.triangles, triangles);
  assert.equal(linked.uvs, uvs);
  assert.deepEqual(linked.triangles, [0, 1, 2, 0, 2, 3]);
  prepareMobileAtlasRegions({}, {});
});

test('手杀图集保留非二次幂图集边缘，整块透明区域不生成画面', () => {
  const edge = new MeshAttachment();
  edge.region = { u: 17 / 151, v: 9 / 83, width: 32, height: 16, page: { width: 151, height: 83 } };
  edge.uvs = new Float32Array([17 / 151, 9 / 83, 49 / 151, 9 / 83, 49 / 151, 25 / 83, 17 / 151, 25 / 83]);
  const blank = new MeshAttachment();
  blank.uvs.fill(.01);
  prepare(edge, blank);
  assert.equal(edge.computeWorldVertices, MeshAttachment.prototype.computeWorldVertices);
  assert.equal(blank.triangles.length, 0);
  assert.equal(blank.worldVerticesLength, 0);
  assert.equal(blank.uvs.length, 0);
});

test('手杀图集裁剪中间三角形超出绘制上限时中止，原网格不半写入', () => {
  const mesh = new MeshAttachment();
  const triangles = mesh.triangles = Array.from({length: 36000}, (_, i) => i % 3);
  assert.throws(() => prepare(mesh), /裁剪网格过大/);
  assert.equal(mesh.triangles, triangles);
  assert.equal(mesh.worldVerticesLength, 8);
  assert.equal(mesh.computeWorldVertices, MeshAttachment.prototype.computeWorldVertices);
});
