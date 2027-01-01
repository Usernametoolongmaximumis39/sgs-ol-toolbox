import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareWallpaperEdges } from '../src/plugins/skins/mobile-wallpaper-edges.js';

class RegionAttachment {}
class MeshAttachment {
  constructor(name) {
    this.name = name;
    this.color = { setFromColor: value => { this.color = { ...value }; } };
  }
}
const spine = { RegionAttachment, MeshAttachment };

function fixture(side = 'top', turned = false) {
  const page = { width: 2048, height: 2048 };
  const x = 600, y = 600, w = 768, h = 640;
  const vertical = ['left', 'right'].includes(side), forward = ['top', 'left'].includes(side);
  const region = { page, x, y, width: turned ? h : w, height: turned ? w : h, degrees: turned ? 90 : 0 };
  const adjacent = { ...region, x: vertical ? forward ? x - 129 : x + w + 1 : x,
    y: vertical ? y : forward ? y - 129 : y + h + 1, width: vertical ? 128 : w,
    height: vertical ? h : 128, degrees: 0 };
  const image = { naturalWidth: page.width, naturalHeight: page.height };
  const src = new RegionAttachment();
  const corners = turned ? [[w, h], [0, h], [0, 0], [w, 0]] : [[0, h], [0, 0], [w, 0], [w, h]];
  const uv = corners.flatMap(([a, b]) => [(x + a) / page.width, (y + b) / page.height]);
  Object.assign(src, { name: 'source', region, path: 'path', uvs: new Float32Array(uv),
    color: { a: .5 }, offset: new Float32Array(corners.flatMap(([a, b]) => [2 * a + b + 4, a - 3 * b - 9])) });
  const mesh = new MeshAttachment('original mesh');
  mesh.region = region;
  const entries = [
    { name: 'sourceA', slotIndex: 0, attachment: src },
    { name: 'sourceB', slotIndex: 1, attachment: src },
    { name: 'unused', slotIndex: 2, attachment: mesh },
  ];
  const skin = { getAttachments: () => entries,
    setAttachment(i, name, a) { assert.equal(entries[i].name, name); entries[i].attachment = a; } };
  const data = { skins: [skin], slots: [{ blendMode: 0 }, { blendMode: 1 }, { blendMode: 0 }] };
  const canvas = { reads: 0, opaque: true, clear: true, gap: true, getContext() {
    return { drawImage() {}, getImageData: () => {
      canvas.reads++;
      const bytes = new Uint8Array(canvas.width * canvas.height * 4);
      for (let i = 0; i < (vertical ? h : w); i++) for (let j = 0; j < 10; j++) {
        const normal = forward ? j : 9 - j;
        const pixel = vertical ? i * 10 + normal : normal * w + i;
        if (j === 0 && canvas.opaque || j === 1 && !canvas.gap || j >= 2 && (i < 5 || !canvas.clear)) {
          bytes[pixel * 4 + 3] = 255;
        }
      }
      return { data: bytes };
    } };
  } };
  const atlas = { regions: [region, adjacent] };
  const run = () => prepareWallpaperEdges(spine, data, page, image, atlas, { createElement: () => canvas });
  return { page, src, entries, mesh, canvas, adjacent, image, run };
}

test('手杀壁纸四个方向仅去掉长透明段，原图坐标、遮色与原生网格不变', () => {
  for (const side of ['top', 'bottom', 'left', 'right']) for (const turned of [false, true]) {
    const { page, src, entries, mesh, canvas, run } = fixture(side, turned);
    run();
    const result = entries[0].attachment;
    assert.ok(result instanceof MeshAttachment);
    assert.equal(result.region, src.region);
    assert.equal(result.path, src.path);
    assert.deepEqual(result.color, src.color);
    assert.notEqual(result.color, src.color);
    assert.equal(entries[1].attachment, src);
    assert.equal(entries[2].attachment, mesh);
    assert.equal(result.triangles.length, 30);
    assert.equal(result.worldVerticesLength, 24);
    let area = 0;
    const points = [];
    for (let i = 0; i < result.uvs.length; i += 2) {
      const x = result.uvs[i] * page.width - 600, y = result.uvs[i + 1] * page.height - 600;
      assert.equal(result.vertices[i], 2 * x + y + 4);
      assert.equal(result.vertices[i + 1], x - 3 * y - 9);
      points.push([x, y]);
    }
    for (let i = 0; i < result.triangles.length; i += 3) {
      const [[a, b], [c, d], [e, f]] = result.triangles.slice(i, i + 3).map(k => points[k]);
      area += ((c - a) * (f - b) - (d - b) * (e - a)) / 2;
    }
    const length = side === 'top' || side === 'bottom' ? 768 : 640;
    assert.equal(area, 768 * 640 - (length - 5 - 8) * 2);
    run();
    assert.equal(entries[0].attachment, result);
    assert.equal(canvas.reads, 1);
  }
});

test('手杀壁纸遇到实际颜色、普通间隔、无邻图污染或非完整页都不改几何', () => {
  for (const mutate of [
    f => { f.canvas.clear = false; }, f => { f.canvas.gap = false; },
    f => { f.canvas.opaque = false; }, f => { f.adjacent.y--; },
    f => { f.image.naturalWidth /= 2; }, f => { f.src.uvs[0] += .001; },
    f => { f.canvas.getContext = () => null; },
  ]) {
    const f = fixture();
    mutate(f);
    f.run();
    assert.equal(f.entries[0].attachment, f.src);
  }
});

test('手杀壁纸不同加载实例不复用同名附件的透明边判定', () => {
  const a = fixture(), b = fixture();
  b.canvas.clear = false;
  a.run();
  b.run();
  assert.notEqual(a.entries[0].attachment, a.src);
  assert.equal(b.entries[0].attachment, b.src);
});
