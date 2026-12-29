import test from 'node:test';
import assert from 'node:assert/strict';
import { createMobileMotion } from '../src/plugins/skins/mobile-dynamic.js';

// One root bone, no attachments and one empty Play clip. The real 3.6 reader
// checks this stream. A mock renderer supplies opaque or empty seat samples.
const zeros = n => Array(n).fill(0);
const name = value => [value.length + 1, ...Buffer.from(value)];
const skeleton = new Uint8Array([0, ...name('3.6.38'), ...zeros(9), 1, ...name('root'),
  ...zeros(33), ...zeros(7), 1, ...name('Play'), ...zeros(8)]);
const archive = {
  names: ['BeiJing.skel', 'BeiJing.atlas', 'XingXiang.skel', 'XingXiang.atlas'],
  async read(file) { return file.endsWith('.skel') ? skeleton : new Uint8Array(); },
};

async function fixture(t) {
  const resources = [], samples = new Set();
  const stats = { draws: 0, poses: 0, alpha: 255 };
  class Resource {
    constructor() { resources.push(this); }
    destroy() { this.destroyed = true; }
  }
  class Sprite extends Resource {
    children = new Set();
    addChild(child) { this.children.add(child); child.parent = this; return child; }
    removeSelf() { this.parent?.children.delete(this); }
    destroy(recursive) { super.destroy(); if (recursive) for (const child of this.children) child.destroy(true); }
    pos() {}
    scale() {}
    drawToCanvas() {
      const getImageData = (x, y, width, height) => ({ width, height,
        data: new Uint8Array(width * height * 4).fill(stats.alpha) });
      return Object.assign(new Resource(), { source: { getContext: () => ({ getImageData }) } });
    }
  }
  const animation = { duration: 1, apply() {} };
  class Skeleton {
    slots = [];
    drawOrder = [];
    constructor(data) { stats.poses++; this.data = data; }
    getBounds(pos, size) { pos.x = pos.y = -210; size.x = size.y = 420; }
    updateWorldTransform() {}
    setToSetupPose() {}
  }
  const Laya = {
    Sprite, SpineVersion: { v4_0: true }, GraphicsSpine: class { clear() {} },
    SpineSkeletonRenderer: class {
      draw(pose, start, end, sprite) { samples.add(sprite); stats.draws++; }
    },
    Texture2D: class extends Resource { loadImageSource() {} }, SpineGLTexture: Resource,
    SpineTemplet: class extends Resource {
      _textureDic = {};
      buildArmature() {
        return Object.assign(new Sprite(), { play() {}, paused() {}, resume() {},
          skeleton: new Skeleton(this.skeletonData), state: { getCurrent: () => ({ animation }) } });
      }
    },
  };
  const spine = { Skeleton, RegionAttachment: class {}, MixBlend: {}, MixDirection: {}, Vector2: class {},
    AtlasAttachmentLoader: class {}, SkeletonJson: class { readSkeletonData() { return { findAnimation: () => animation }; } },
    TextureAtlas: class { pages = [{ name: 'page.png', width: 1, height: 1, setTexture() {} }]; } };
  const Image = class { width = 1; height = 1; naturalWidth = 1; naturalHeight = 1; async decode() {} };
  const controller = new AbortController();
  t.after(() => controller.abort());
  const motion = await createMobileMotion({ Laya, spine, URL, Blob, Image }, archive, controller.signal,
    '', { scale: 1, offsetX: 0, offsetY: 0, rotation: 0 });
  return { motion, samples, resources, stats, controller };
}

for (const opaque of [true, false]) {
  test(`手杀动态${opaque ? '取景成功' : '回退静态图'}后释放测量图层，重复尺寸不再测量`, async t => {
    const { motion, samples, resources, stats, controller } = await fixture(t);
    if (!opaque) stats.alpha = 0;
    const expected = opaque ? 0 : undefined;
    const work = () => [stats.draws, stats.poses, resources.length];
    let actionSamples = 0;
    const action = { duration: 1, apply() { actionSamples++; } };
    for (const width of [146, 116]) {
      const previous = stats.draws;
      assert.equal(motion.fit(0, 0, width, 172), expected);
      assert.ok(stats.draws > previous, 'new dimensions need a fresh coverage check');
      assert.equal(actionSamples, 0, 'a resize during an action must still sample the idle');
      assert.equal([...samples].filter(sprite => !sprite.destroyed).length, 0);
      assert.equal(motion.actor.children.size, 2);
      assert.ok([...motion.actor.children].every(layer => !layer.destroyed));
      for (const layer of motion.actor.children) layer.state.getCurrent = () => ({ animation: action });
      const first = work();
      assert.equal(motion.fit(-36, 0, width, 172), expected);
      assert.deepEqual(work(), first);
    }
    const before = work();
    assert.equal(motion.fit(0, 0, 146, 172), expected);
    assert.deepEqual(work(), before);
    controller.abort();
    assert.ok(resources.every(resource => resource.destroyed));
  });
}
