import test from 'node:test';
import assert from 'node:assert/strict';
import { coveredActionBackdrop, mobileExitOffset } from '../src/plugins/skins/mobile-exit-framing.js';
import { mobileEffectOffset } from '../src/plugins/skins/mobile-effect-framing.js';

const special = { key: 'mobile:special', character: 'swing', background: 'scenery' };
const path = t => 95 - 164 * Math.sin(Math.PI * t) ** 2;
function fixture({ left = path, w = 40, pair, hidden, mask, named = true, top = () => 50, h = 50 } = {}) {
  class RegionAttachment {
    color = { a: 1 };
    computeWorldVertices({ x, y = 50 }, out) {
      out.set([x, -y, x + w, -y, x + w, -y - h, x, -y - h]);
    }
  }
  class ClippingAttachment {}
  const slot = (name, x, piece = new RegionAttachment()) => ({
    data: { name }, bone: { x }, getAttachment: () => piece, color: { a: 1 },
  });
  class Skeleton {
    constructor() {
      this.slots = [slot('head', left(0))];
      if (pair != null) this.slots.push(slot('face2', pair));
      if (mask) this.slots.push(slot('mask', 0, new ClippingAttachment()));
    }
    setToSetupPose() {}
    updateWorldTransform() {}
  }
  const data = { findAnimation(name) {
    return { duration: 2, apply(skeleton, _start, time) {
      const head = skeleton.slots[0];
      head.bone.x = left(name === 'swing' ? time / 2 : 0);
      head.bone.y = top(name === 'swing' ? time / 2 : 0);
      head.color.a = hidden && time === 1 ? .5 : 1;
    } };
  } };
  const spine = { Skeleton, RegionAttachment, ClippingAttachment, MixBlend: { setup: 0 }, MixDirection: { mixIn: 0 } };
  const actor = { template: { skeletonData: data }, face: { slotIndex: 0, named }, idle: 'idle' };
  const seat = { width: 146, height: 172, placement: { x: 73, y: 86, scale: 1 } };
  return {
    probe: verify => mobileExitOffset(spine, actor, special, 0, seat, verify),
    integrated: verify => mobileEffectOffset(spine, actor, special, 0, actor.face, seat, verify),
  };
}

test('纵向暂时离屏按头高判定，超过一头高不再追逐', () => {
  const probe = distance => fixture({ left: () => 50, h: 60,
    top: t => 85 - distance * Math.sin(Math.PI * t) ** 2 }).probe(() => true);
  assert.ok(probe(189)?.y > 0);
  assert.equal(probe(206), undefined);
});

test('短程离屏采用固定的最小缩放，验证相机与实际位置一致', () => {
  for (const mirror of [false, true]) {
    const left = mirror ? t => 106 - path(t) : path;
    const a = fixture({ left });
    let camera;
    const offset = a.integrated(view => { camera = view; return true; });
    assert.equal(offset.zoom, 146 * .94 / 204);
    assert.equal(offset.y, 0);
    assert.equal(camera.scale, offset.zoom);
    assert.equal(camera.x, 73 - offset.x / offset.zoom);
    for (let i = 0; i <= 240; i++) {
      const x = left(i / 240);
      assert.ok(73 + (x - camera.x) * camera.scale >= 146 * .03 - 1e-6);
      assert.ok(73 + (x + 40 - camera.x) * camera.scale <= 146 * .97 + 1e-6);
    }
    assert.equal(a.integrated(() => assert.fail('无需重复读背景')), offset);
  }
});

test('跳切、离屏太远、折返多次、遮幅、脸部消失和缩小后新入框的角色均保留原视角', () => {
  for (const options of [
    { left: t => t > .25 && t < .75 ? -60 : 90 },
    { left: t => path(t) - 12 },
    { left: t => path(2 * t) },
    { left: t => t > .4 && t < .6 ? -44 : 90 },
    { left: t => 95 - 164 * Math.sin(Math.PI * t) ** .25 },
    { left: t => 95 - 125 * Math.sin(Math.PI * t) ** 2, w: 17 },
    { pair: 60 }, { pair: -65 }, { mask: true }, { hidden: true }, { named: false },
  ]) {
    let calls = 0;
    assert.equal(fixture(options).probe(() => { calls++; return true; }), undefined);
    assert.equal(calls, 0);
  }
  assert.equal(fixture().integrated(() => false), undefined);
  assert.equal(fixture().probe(), undefined);
});

const background = {
  idle: 'idle', template: { skeletonData: { findAnimation(name) {
    if (name === 'scenery') return { duration: 2 };
    if (name === 'still') return { duration: 0 };
  } } },
};

test('按新镜头核验含首尾的 13 个相位，特殊背景缺失或无时长时使用完整待机', () => {
  const camera = { x: -20, y: 65, scale: .5 };
  for (const clip of ['scenery', 'still', 'missing', undefined]) {
    const phases = [];
    let destroyed = 0;
    const create = ([track]) => {
      assert.equal(track.idle, clip === 'scenery' ? clip : 'idle');
      return { read(t, x, y, scale, w, h) {
        phases.push(t);
        assert.deepEqual([x, y, scale, w, h], [78, 69.75, .25, 146, 172]);
        return { data: new Uint8ClampedArray(4 * w * h).fill(240) };
      }, dispose() { destroyed++; } };
    };
    assert.equal(coveredActionBackdrop(create, background, { background: clip }, camera, 292, 344), true);
    assert.deepEqual(phases, Array.from({ length: 13 }, (_, i) => i / 12));
    assert.equal(background.idle, 'idle');
    assert.equal(destroyed, 1);
  }
});

test('任何相位出现一个半透明点、读回缺失、长度不符或异常均回退，及时销毁离屏样本', () => {
  for (const failure of ['alpha', 'missing', 'length', 'throw']) {
    let reads = 0, destroyed = 0;
    const create = () => ({ read() {
      const data = new Uint8ClampedArray(64).fill(255);
      if (++reads === 13) {
        if (failure === 'throw') throw new Error('readback unavailable');
        if (failure === 'missing') return;
        if (failure === 'length') return { data: data.subarray(0, 60) };
        data[63] = 239;
      }
      return { data };
    }, dispose() { destroyed++; } });
    const a = fixture();
    assert.equal(a.integrated(camera => coveredActionBackdrop(create, background, special, camera, 4, 4)), undefined);
    assert.equal(reads, 13);
    assert.equal(destroyed, 1);
    assert.equal(a.integrated(() => assert.fail('失败同样缓存')), undefined);
  }
  assert.equal(coveredActionBackdrop(() => undefined, background, special, { scale: 1 }, 4, 4), false);
});
