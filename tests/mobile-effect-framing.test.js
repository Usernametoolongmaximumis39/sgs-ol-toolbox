import test from 'node:test';
import assert from 'node:assert/strict';
import { mobileEffectOffset } from '../src/plugins/skins/mobile-effect-framing.js';

// A tiny rig in Spine coordinates. All transforms are applied by the same
// attachmentFrame used for mobile portraits, including its Y inversion.
function rig(path, { named = true, pair = false, mask = false, icon } = {}) {
  class RegionAttachment {
    color = { a: 1 };
    computeWorldVertices({ rect: [x, y, w = 40, h = 50] }, out) {
      out.set([x, -y, x + w, -y, x + w, -y - h, x, -y - h]);
    }
  }
  class ClippingAttachment {}
  const slot = (name, rect, attachment = new RegionAttachment()) => ({
    data: { name }, color: { a: 1 }, bone: { rect }, getAttachment: () => attachment,
  });
  let actors = 0;
  class Skeleton {
    constructor() {
      actors++;
      this.slots = [slot(named ? 'head' : '17', [50, 35])];
      if (pair) this.slots.push(slot('lian-2', [96, 45]));
      if (mask) this.slots.push(slot('mask', [], new ClippingAttachment()));
    }
    setToSetupPose() {}
    updateWorldTransform() {}
  }
  const data = { findAnimation(name) {
    return { duration: 2, apply(actor, _start, time) {
      if (name === 'action') actor.slots[0].bone.rect = path(time / 2);
    } };
  } };
  const face = { named, slotIndex: 0 };
  const layer = { template: { skeletonData: data }, face, idle: 'idle' };
  const spine = { RegionAttachment, ClippingAttachment, Skeleton, MixBlend: { setup: 0 }, MixDirection: { mixIn: 0 } };
  const seat = { width: 146, height: 172, placement: { x: 73, y: 86, scale: 1 } };
  return {
    count: () => actors,
    offset(key = 'mobile:special', view = seat, verify = () => true) {
      return mobileEffectOffset(spine, layer, { character: 'action', key }, 0, icon ?? face, view, verify);
    },
  };
}

test('特殊演出固定补偿最深裁切，使用独立骨架，按座位缓存并随缩放重算', () => {
  const a = rig(t => [50 - 71 * Math.sin(t * Math.PI), 40]);
  const first = a.offset();
  assert.deepEqual(first, { x: 21 + .03 * 146, y: 0 });
  assert.deepEqual(a.offset(), first);
  assert.equal(a.count(), 1);
  const other = { width: 73, height: 86, placement: { x: 73, y: 86, scale: .5 } };
  assert.deepEqual(a.offset('mobile:special', other), { x: first.x / 2, y: 0 });
  assert.equal(a.count(), 2);
  const b = rig(() => [126, 40]);
  assert.deepEqual(b.offset(), { x: 146 - .03 * 146 - 166, y: 0 });
});

test('普通平移也须验证移动后的原背景，露底、读回错误、验证缺失均保持原镜头', () => {
  let camera;
  for (const verify of [value => { camera = value; return false; }, () => { throw Error('read'); }, null]) {
    const a = rig(t => [50 - 71 * Math.sin(t * Math.PI), 40]);
    assert.equal(a.offset(undefined, undefined, verify), undefined);
  }
  assert.deepEqual(camera, { x: 73 - (21 + .03 * 146), y: 86, scale: 1 });
});

test('数字槽同时要求图标落在头部且五官出框，单独裁到头饰不动', () => {
  const icon = { left: 60, right: 80, top: 60, bottom: 81, width: 20 };
  const options = { named: false, icon };
  assert.deepEqual(rig(() => [50, -32], options).offset(), { x: 0, y: 32 + .03 * 172 });
  assert.equal(rig(() => [50, -22], options).offset(), undefined);
  assert.equal(rig(() => [50, -32], { named: false }).offset(), undefined);
  assert.equal(rig(() => [50, -32], { ...options, icon: { ...icon, left: 10 } }).offset(), undefined);
});

test('正常构图、遮幅、双人、短暂掠过、整脸离场与无法平移容纳的轨迹都保留', () => {
  for (const a of [
    rig(() => [50, 40]), rig(() => [-4, 40]), rig(() => [-19, 40], { mask: true }),
    rig(() => [-20, 40], { pair: true }), rig(t => [t === .5 ? -21 : 52, 40]),
    rig(t => [t === .5 ? -45 : -21, 40]), rig(t => [t > .5 ? -21 : 120, 40]),
    rig(() => [-28, 40, 82, 100]),
  ]) assert.equal(a.offset(), undefined);
});

test('入场与攻击不取样，特殊演出取样失败不干扰原轨播放', () => {
  const a = rig(() => { throw new Error('unavailable pose'); });
  for (const key of ['mobile:enter', 'mobile:attack', 'mobile:attack_1']) assert.equal(a.offset(key), undefined);
  assert.equal(a.count(), 0);
  assert.equal(a.offset(), undefined);
  assert.equal(a.offset(), undefined);
  assert.equal(a.count(), 1);
});
