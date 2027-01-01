import test from 'node:test';
import assert from 'node:assert/strict';
import { measureMobileSeatFace, mobileActionFace, mobileSeatCandidates } from '../src/plugins/skins/mobile-seat-framing.js';

const camera = { x: 0, y: 0, scale: 1 };
const frame = { x: -300, y: -300, width: 600, height: 600 };
function measure(draw) {
  const slots = [];
  class RegionAttachment {
    color = { a: 1 };
    constructor(position) { this.position = position; }
    computeWorldVertices(bone, vertices) {
      const [x, y, w, h] = this.position(bone.phase);
      vertices.set([x-w/2, -y+h/2, x+w/2, -y+h/2, x+w/2, -y-h/2, x-w/2, -y-h/2]);
    }
  }
  class Skeleton {
    constructor() { this.slots = slots; }
    setToSetupPose() {}
    updateWorldTransform() {}
  }
  const spine = { Skeleton, RegionAttachment, MeshAttachment: class {}, MixBlend: {}, MixDirection: {} };
  const animation = { duration: 1, apply(_skeleton, _last, phase) {
    for (const slot of slots) slot.bone.phase = phase;
  } };
  draw((name, box, bone = { data: { name } }, blendMode = 0) => {
    const attachment = new RegionAttachment(typeof box === 'function' ? box : () => box);
    slots.push({ data: { name, blendMode, index: slots.length }, bone, color: { a: 1 }, getAttachment: () => attachment });
    return bone;
  });
  return measureMobileSeatFace(spine, {}, animation, 0, camera);
}

test('落在发束的原始焦点可由父骨骼和双眼纠正，不能仅凭脸部名称抢走焦点', () => {
  function rig(both) {
    return measure(add => {
      const head = add('hero-head', [-26, 65, 32, 42]);
      add('hero-hair', [-29, 21, 23, 30], { data: { name: 'lock' }, parent: head });
      add('eye1', [-31, 67, 4, 3], head);
      if (both) add('eye2', [-21, 67, 4, 3], head);
    });
  }
  assert.equal(rig(false).slotIndex, 1);
  const face = rig(true);
  assert.equal(face.slotIndex, 0);
  assert.equal(face.y, 65);
  assert.equal(face.named, true);
  assert.equal(mobileActionFace(face), undefined, '演出继续使用纠正后的头部');
});

test('成对的小特征只有在双层、稳定、原构图偏小时才指导放大，纹理上限与同伴构图仍生效', () => {
  const rig = (width, both, drift = false) => measure(add => {
    const bone = add('piece_1', [-29, 21, width, 26]);
    add('piece_2', [-32, 21, 3, 2], bone);
    add('piece_3', [-32, 21, 1.5, 1.5], bone);
    add('piece_4', phase => [-26 + (drift && phase >= .5 ? 6 : 0), 21, 3, 2], bone);
    if (both) add('piece_5', [-26, 21, 1.5, 1.5], bone);
  });
  const face = rig(20, true);
  assert.equal(face.eyeSpan, 6);
  assert.equal(rig(20, false).eyeSpan, undefined);
  assert.equal(rig(20, true, true).eyeSpan, undefined);
  assert.equal(rig(26, true).eyeSpan, undefined);
  const plain = { ...face, eyeSpan: undefined };
  const candidates = (subject, companion = false) =>
    mobileSeatCandidates(frame, 146, 172, camera, subject, camera, companion);
  assert.ok(candidates(face)[0].scale > candidates(plain)[0].scale);
  assert.deepEqual(candidates(face, true)[0], candidates(plain, true)[0]);
  assert.deepEqual(candidates(mobileActionFace(face))[0], candidates(plain)[0]);
  assert.equal(face.eyeSpan, 6, '演出构图不得改变待机测量');
  assert.ok(candidates({ ...face, texelWidth: 32 }).every(c => c.scale * face.width <= 32));
});

test('横向移动时以同一时刻的头饰为准，扫过的发光武器不能代替头饰', () => {
  const rig = glow => measure(add => {
    const x = phase => phase === .125 ? -45 : phase === .625 ? -13 : -29;
    const bone = add('head', phase => [x(phase), 21, 20, 26]);
    add('helmet', phase => [x(phase), 6, 19, 14], bone);
    if (glow) add('flash', [-29, -3, 22, 20], undefined, 1);
  });
  assert.equal(rig(true).headTop, rig(false).headTop);
  assert.ok(rig(true).sweeping);
  const action = mobileActionFace(rig(true));
  assert.equal(action.headTop, -13);
  assert.equal(action.slotIndex, 0);
  assert.equal(mobileActionFace(action), undefined);
});
