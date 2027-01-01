import assert from 'node:assert/strict';
import test from 'node:test';
import { planSeatAtlas } from '../src/plugins/skins/mobile-seat-atlas.js';
import { seatAtlasScales } from '../src/plugins/skins/motion-atlas.js';
import { loadMobilePreviewLayer } from '../src/plugins/skins/mobile-dynamic.js';

// Source dimensions only. No GPU, DOM, image buffers or game files are needed.
class RegionAttachment {
  constructor(region) {
    this.region = region;
    this.color = { a: 1 };
    const { u, v, width, height, page } = region;
    this.uvs = new Float32Array([u, v, u + width / page.width, v + height / page.height]);
  }
  computeWorldVertices(_bone, points) { points.set([-16,-4, 16,-4, 16,36, -16,36]); }
}
class Skeleton {
  constructor(data) { this.slots = data.slots; }
  setToSetupPose() {}
  updateWorldTransform() {}
}
const spine = { Skeleton, RegionAttachment, MeshAttachment: class {}, MixBlend: {}, MixDirection: {} };
const animation = { duration: 1, apply() {} };
function fixture() {
  const pages = Array.from({ length: 5 }, (_, i) => ({
    name: 'page' + i + '.png', width: 2048, height: 2048, setTexture(texture) { this.texture = texture; },
  }));
  const region = page => ({ page, width: 1100, height: 1300, u: 0, v: 0 });
  const head = new RegionAttachment(region(pages[0]));
  const armour = new RegionAttachment(region(pages[1]));
  const entries = [{ slotIndex: 0, attachment: head }, { slotIndex: 1, attachment: armour }];
  const slots = entries.map(({ slotIndex, attachment }) => ({
    data: { index: slotIndex, name: slotIndex ? 'armour' : 'head' },
    getAttachment: () => attachment, bone: { data: { name: 'root' } }, color: { a: 1 },
  }));
  const data = { slots, skins: [{ getAttachments: () => entries }], findAnimation: () => animation };
  const face = { slotIndex: 0, page: pages[0].name, width: 32, left: -16, right: 16, top: -36, bottom: 4 };
  const plan = () => planSeatAtlas(spine, data, animation, 0, face, pages, seatAtlasScales(pages, face.page));
  return { pages, data, entries, plan };
}

test('待机取样未出现的同槽替换脸保持原始分辨率，跨槽共用区域时与登记顺序无关', () => {
  for (const reversed of [true, false]) {
    const { pages, entries, plan } = fixture();
    const r = { page: pages[2], width: 80, height: 120, u: .25, v: .5 };
    const replacements = [2, 0].map(slotIndex => ({ slotIndex, attachment: new RegionAttachment(r) }));
    entries.push(...(reversed ? replacements.reverse() : replacements));
    const atlas = plan();
    const item = atlas.items.find(i => i.part.r === r);
    assert.equal(item.part.attachments.size, 2);
    assert.deepEqual([item.w, item.h], [80, 120]);
    assert.ok(atlas.width * atlas.height <= 8 * 1024 ** 2);
  }
});

test('修正人脸锚点时保留原动作整页，只把真正的脸放入可用的额外空间', () => {
  const { pages, entries, data } = fixture();
  const face = { slotIndex: 1, page: pages[1].name, anchorPage: pages[0].name,
    width: 32, left: -16, right: 16, top: -36, bottom: 4 };
  const scales = seatAtlasScales(pages, face.anchorPage);
  const action = entries[0].attachment.region;
  const head = entries[1].attachment.region;
  Object.assign(head, { width: 180, height: 210 });
  entries[1].attachment = new RegionAttachment(head);
  const plan = spare => planSeatAtlas(spine, data, animation, 0, face, pages, scales, spare);
  assert.equal(scales[0], 1);
  assert.ok(scales[1] <= .5);
  assert.equal(plan(2048 * 211), undefined);
  const packed = plan(2048 * 212);
  assert.equal(packed.extra, true);
  assert.equal(packed.items.length, 1);
  assert.equal(packed.items[0].part.r, head);
  assert.deepEqual([packed.items[0].w, packed.items[0].h], [180, 210]);
  assert.equal(action.page, pages[0]);
});

test('同区域的每份 UV 均须在源像素范围内，旋转歧义、缺失分量及非有限值退出重排', () => {
  const { entries, plan, pages } = fixture();
  const r = { page: pages[3], width: 80, height: 20, degrees: 270, u: .25, v: .5 };
  const valid = new RegionAttachment(r), shared = new RegionAttachment(r);
  valid.uvs = new Float32Array([.25, .5, .25 + 20 / 2048, .5 + 80 / 2048]);
  entries.push({ slotIndex: 2, attachment: valid }, { slotIndex: 3, attachment: shared });
  assert.equal(plan(), undefined, '未交换宽高的 270 度源区会读到相邻纹理');
  for (const uv of [[.25, NaN], [.25, Infinity], [.25], [.249, .5], [.25, .55]]) {
    shared.uvs = new Float32Array(uv);
    assert.equal(plan(), undefined);
  }
  shared.uvs = valid.uvs.slice();
  assert.ok(plan());
  assert.equal(r.page, pages[3]);
});

// Exercise the actual layer loader with a minimal 3.6 play timeline and
// synthetic atlas metadata returned by the Spine test double.
function harness(fault, clockFactory) {
  const signal = new AbortController(), templates = [], bitmaps = [];
  const zeros = n => Array(n).fill(0), str = s => [s.length + 1, ...Buffer.from(s)];
  const bytes = new Uint8Array([0, ...str('3.6.38'), ...zeros(9), 1, ...str('root'), ...zeros(33),
    1, ...str('body'), 0, ...Array(8).fill(255), ...str('part'), ...zeros(4),
    1, 0, 1, ...str('part'), ...zeros(35), 0, 0, 1, ...str('play'), 0, 1, 0, 1, 0, 1, 63, 128, ...zeros(12)]);
  const archive = { async read(path) { return path.endsWith('.skel') ? bytes : new Uint8Array(); } };
  class Resource { destroy() { this.destroyed = true; } }
  class Texture2D extends Resource {
    constructor(width, height, _format, mip) {
      super();
      Object.assign(this, { width, height, mip });
      bitmaps.push(this);
    }
    loadImageSource() {
      if (fault === 'abort') signal.abort();
      if (fault === 'abort' || fault === 'both' || (fault === 'upload' && this.height > 2048)) {
        throw new Error('upload unavailable');
      }
    }
  }
  class SpineTemplet extends Resource {
    constructor() { super(); this._textureDic = {}; templates.push(this); }
    buildArmature() {
      const packed = Boolean(this._textureDic['seat.png']);
      const timeKeeper = this.clock = clockFactory?.();
      return {
        timeKeeper,
        play() {
          timeKeeper?.update();
          if (fault === 'firstFrame' && packed) throw Error('invalid first draw');
        },
        paused() {}, destroy() {},
      };
    }
  }
  const win = {
    Laya: { SpineTemplet, Texture2D, SpineGLTexture: Resource, SpineVersion: { v4_0: '4' },
      LayaGL: { instance: { MAX_TEXTURE_SIZE: 1, getParameter: () => fault === 'limit' ? 2048 : 4096 } } },
    spine: { ...spine, TextureAtlas: class { constructor() { Object.assign(this, fixture()); } },
      AtlasAttachmentLoader: class { constructor(atlas) { this.data = atlas.data; } },
      SkeletonJson: class { constructor(loader) { this.data = loader.data; } readSkeletonData() { return this.data; } } },
    Image: class {
      naturalWidth = fault === 'size' ? 2047 : 2048;
      naturalHeight = 2048;
      width = this.naturalWidth;
      height = this.naturalHeight;
      async decode() {}
    },
    URL: { createObjectURL() { return 'local'; }, revokeObjectURL() {} }, Blob: class {},
    document: { createElement() { return { getContext() {
      if (fault === 'canvas' && this.height > 2048) return null;
      return { drawImage(...args) { if (fault === 'draw' && args.length === 9) throw new Error('draw unavailable'); } };
    } }; } },
  };
  return { templates, bitmaps, load: () => loadMobilePreviewLayer(win, archive, 'demo/play', signal.signal) };
}

test('重排图上传一次且不启用多级纹理，小设备与无可用大画布时沿用旧页', async () => {
  for (const fault of ['none', 'limit', 'canvas']) {
    const { load, bitmaps, templates } = harness(fault);
    const layer = await load();
    assert.equal(templates.length, 1);
    assert.equal(bitmaps.length, fault === 'none' ? 1 : 5);
    assert.equal(bitmaps[0].height, fault === 'none' ? 2604 : 2048);
    assert.ok(bitmaps.every(b => b.mip === false));
    assert.ok(bitmaps.reduce((sum, b) => sum + b.width * b.height, 0) <= 8 * 1024 ** 2);
    layer.dispose();
    assert.ok(bitmaps.every(b => b.destroyed));
  }
});

test('首帧不计图集构建耗时，首次播放异常和正常播放后均恢复各自的时钟', async () => {
  for (const elapsed of [0, .001, .016, .064, .2]) {
    let count = 0;
    const { load, templates } = harness('firstFrame', () => ({
      maxDelta: ++count * .032,
      update() { this.delta = Math.min(this.maxDelta, elapsed); },
    }));
    const layer = await load();
    assert.equal(templates.length, 2);
    for (const [index, { clock }] of templates.entries()) {
      assert.equal(clock.delta, 0);
      assert.equal(clock.maxDelta, (index + 1) * .032);
      clock.update();
      assert.equal(clock.delta, Math.min(clock.maxDelta, elapsed));
    }
    layer.dispose();
  }
});

test('不覆盖旧版运行时的只读时钟', async () => {
  const clock = Object.freeze({ maxDelta: .05, update() {} });
  const { load, templates } = harness('none', () => clock);
  const layer = await load();
  assert.equal(templates.length, 1);
  assert.equal(clock.maxDelta, .05);
  layer.dispose();
});

test('重排绘制或上传异常释放失败资源后仅重试一次，原页失败、取消和索引错配均不得绕开检查', async () => {
  for (const fault of ['draw', 'upload', 'firstFrame']) {
    const { load, templates, bitmaps } = harness(fault);
    const layer = await load();
    assert.equal(templates.length, 2);
    assert.ok(templates[0].destroyed);
    if (fault === 'upload') assert.ok(bitmaps[0].destroyed);
    assert.equal(layer.bitmaps.length, 5);
    assert.equal(layer.template.skeletonData.slots[0].getAttachment().region.page.name, 'page0.png');
    layer.dispose();
    assert.ok(bitmaps.every(b => b.destroyed));
  }
  for (const fault of ['both', 'abort', 'size']) {
    const { load, templates, bitmaps } = harness(fault);
    await assert.rejects(load(), fault === 'size' ? /尺寸与索引不符/ : /upload unavailable/);
    assert.equal(templates.length, fault === 'both' ? 2 : 1);
    assert.ok(templates.every(t => t.destroyed));
    assert.ok(bitmaps.every(b => b.destroyed));
  }
});
