import test from 'node:test';
import assert from 'node:assert/strict';
import { createMobileSeatEdge } from '../src/plugins/skins/mobile-seat-edge.js';

class RegionAttachment {
  computeWorldVertices(bone, out) {
    out.set(this.offset);
    for (let i = 1; i < 8; i += 2) out[i] += bone.y;
  }
}
class ClippingAttachment {
  computeWorldVertices(slot, start, count, out) { out.set(this.vertices); }
}
class Skeleton {
  constructor(data) {
    this.data = data;
    this.drawOrder = this.slots = [{ data: data.slot, bone: { y: 0 }, color: { a: 1 },
      attachment: data.source, getAttachment() { return this.attachment; } }];
  }
  setToSetupPose() {}
  updateWorldTransform() {}
}
const spine = { Skeleton, RegionAttachment, ClippingAttachment, MixBlend: {}, MixDirection: {} };
const camera = { x: 0, y: 0, scale: 1, cover: true };
const face = { headTop: -85, top: -40 };

function rig(top, { clip = false, special = 0 } = {}) {
  const source = clip ? new ClippingAttachment() : new RegionAttachment();
  const slot = { name: clip ? 'all' : 'background' };
  const key = clip ? 'vertices' : 'offset';
  source[key] = new Float32Array([-260, -120, -260, top, 260, top, 260, -120]);
  if (clip) source.endSlot = slot;
  const idle = { name: 'DaiJi', duration: 1, apply() {} };
  const animations = [idle];
  if (special) animations.push({ name: 'TeShu', duration: 2, apply(skeleton) {
    skeleton.slots[0].bone.y = special;
  } });
  const skeleton = new Skeleton({ source, slot, animations, findAnimation: () => idle });
  const renderer = { invalidations: 0, invalidateVertexCache() { this.invalidations++; } };
  const layer = { actor: { skeleton, skeletonRenderer: renderer }, idle: idle.name };
  const layers = clip ? [{ actor: {} }, layer] : [layer, { actor: {} }];
  return { source, renderer, slot: skeleton.slots[0], layers, fit(rotation, head = face) {
    return createMobileSeatEdge(spine, layers, rotation, head);
  } };
}

test('底板只向上小幅延伸，换尺寸、重复布局和共享模板均不累加', () => {
  const { fit, source, slot, renderer, layers } = rig(82);
  const other = new Skeleton(layers[0].actor.skeleton.data);
  const resize = fit(0);
  resize(camera, 146, 172);
  const adjusted = slot.getAttachment();
  assert.ok(adjusted.offset[3] > 86 && adjusted.offset[3] < 93);
  assert.equal(adjusted.offset[5], adjusted.offset[3]);
  assert.deepEqual([...adjusted.offset.slice(0, 3)], [-260, -120, -260]);
  assert.deepEqual([...adjusted.offset.slice(6)], [260, -120]);
  assert.equal(other.slots[0].getAttachment().offset[3], 82);
  resize(camera, 146, 172);
  assert.equal(renderer.invalidations, 1);
  assert.equal(slot.getAttachment(), adjusted);
  slot.attachment = new RegionAttachment();
  assert.equal(slot.getAttachment(), slot.attachment);
  slot.attachment = source;
  resize(camera, 114, 184);
  assert.equal(slot.getAttachment(), source);
  resize(camera, 146, 172);
  assert.deepEqual(slot.getAttachment().offset, adjusted.offset);
  resize(undefined, 146, 172);
  assert.equal(slot.getAttachment(), source);
});

test('旋转底板须同时有补底、接近上沿及动作实际缺角的证据', () => {
  for (const [top, special, cover, change] of [[112, -11, true, true], [112, 0, true, false],
    [112, -11, false, false], [150, -49, true, false], [112, -80, true, false]]) {
    const { fit, slot, source } = rig(top, { special });
    fit(25)({ ...camera, cover }, 146, 172);
    assert.equal(slot.getAttachment() !== source, change);
    assert.equal(source.offset[3], top);
  }
});

test('暂停首帧与重排立即重绘变动的图层，不推进轨道或重复提交', () => {
  for (const clip of [false, true]) {
    const { fit, layers, source, slot, renderer } = rig(clip ? 65 : 82, { clip });
    const layer = layers[Number(clip)], { actor } = layer;
    const drawn = [];
    let clears = 0;
    layer.textures = {};
    actor._cullRect = {};
    actor.graphics = { clear() { clears++; } };
    actor._update = () => assert.fail('布局不得推进时间');
    renderer.draw = (skeleton, start, end, host, textures, key, bucket, rect) => {
      assert.equal(skeleton, actor.skeleton);
      assert.equal(start, -1); assert.equal(end, -1);
      assert.equal(host, actor); assert.equal(textures, layer.textures);
      assert.equal(rect, actor._cullRect);
      assert.equal(key, undefined); assert.equal(bucket, undefined);
      drawn.push(slot.getAttachment());
    };
    const resize = fit(clip ? 11 : 0);
    resize(camera, 146, 172);
    resize(camera, 146, 172);
    assert.equal(clears, 1);
    assert.notEqual(drawn[0], source);
    resize(undefined, 146, 172);
    resize(camera, 146, 172);
    assert.equal(clears, 3);
    assert.equal(drawn.length, 3);
    assert.equal(drawn[1], source);
    assert.notEqual(drawn[2], source);
  }
});

test('绘制失败先恢复可用姿态，相同尺寸仍可重试', () => {
  const { fit, layers, source, slot, renderer } = rig(82);
  layers[0].textures = {};
  layers[0].actor.graphics = { clear() {} };
  const observed = [];
  renderer.draw = () => {
    observed.push(slot.getAttachment());
    if (observed.length === 1) throw new Error('first draw failed');
  };
  const resize = fit(0);
  resize(camera, 146, 172);
  assert.equal(slot.getAttachment(), source);
  assert.equal(observed[1], source);
  resize(camera, 146, 172);
  assert.notEqual(slot.getAttachment(), source);
  assert.equal(observed.length, 3);
});

test('缓存命中后按当前相位恢复姿态，跳过混合轨道，不重放事件', () => {
  for (const mode of ['hit', 'miss', 'mix', 'reverse']) {
    const { fit, layers, renderer } = rig(82);
    const layer = layers[0], { actor } = layer, calls = [];
    const track = {
      mixingFrom: mode === 'mix' ? {} : null, reverse: mode === 'reverse',
      trackTime: 2.44, getAnimationTime: () => .44,
      animation: { apply(skeleton, last, time, loop, events, alpha) {
        assert.equal(skeleton, actor.skeleton);
        assert.deepEqual([last, time, loop, events, alpha], [.44, .44, false, null, 1]);
        calls.push('sample');
      } },
    };
    actor.state = { getCurrent(index) { assert.equal(index, 0); return track; } };
    actor.skeleton.updateWorldTransform = () => calls.push('world');
    actor.graphics = { clear: () => calls.push('clear') };
    layer.textures = {};
    renderer._lastReplayEntry = mode === 'miss' ? null : {};
    renderer.invalidateVertexCache = () => { renderer._lastReplayEntry = null; };
    renderer.draw = () => calls.push('draw');
    fit(0)(camera, 146, 172);
    assert.deepEqual(calls, mode === 'hit' ? ['sample', 'world', 'clear', 'draw'] : ['clear', 'draw']);
    assert.equal(track.trackTime, 2.44);
  }
});

test('只放宽确实切过头冠的整幅矩形遮罩，局部遮罩、无冠和覆盖眼部的构图均保持原状', () => {
  for (const kind of ['outer', 'local', 'plain', 'eyes', 'deformed', 'polygon']) {
    const { fit, slot, source } = rig(65, { clip: true });
    if (kind === 'local') source.endSlot = { index: 8 };
    if (kind === 'deformed') source.bones = [1];
    if (kind === 'polygon') source.vertices[5] = 62;
    const head = kind === 'eyes' ? { ...face, top: -65 } : kind === 'plain' ? { top: -40 } : face;
    fit(11, head)(camera, 146, 172);
    const result = slot.getAttachment();
    assert.equal(result !== source, kind === 'outer');
    assert.equal(result.endSlot, source.endSlot);
    assert.equal(result.vertices[1], -120);
    assert.equal(source.vertices[3], 65);
    if (kind === 'outer') assert.ok(result.vertices[3] > 99);
  }
});
