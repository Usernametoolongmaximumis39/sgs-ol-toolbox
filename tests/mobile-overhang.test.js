import test from 'node:test';
import assert from 'node:assert/strict';
import { createMobileOverhang, mobileEdgeParts } from '../src/plugins/skins/mobile-overhang.js';
import { mobileArtworkHeader } from '../src/plugins/skins/mobile-portrait-layout.js';

const face = { left: 46, right: 90, top: 32, bottom: 96 };
const view = { x: 73, y: 86, scale: 1 };
const box = (left, top, right, bottom, props = {}) => ({ left, top, right, bottom, ...props });
const figure = { figure: true };
const plan = (entries, width = 146, height = 172) =>
  mobileEdgeParts(new Map(Object.entries(entries)), face, view, width, height);

test('手杀人物轨不把整片天空、幕布、旗面和散落粒子延伸到框外', () => {
  const { selected, lift } = plan({
    plate: box(-104, -19, 260, 280),
    veil: box(55, -22, 70, 170),
    flag: box(4, -12, 128, 87),
    particle: box(63, -13, 76, -2),
    offCenter: box(88, -14, 140, 80),
    hidden: box(45, 12, 82, 77),
    crest: box(5, -4, 89, 82),
  });
  assert.deepEqual([...selected], ['crest']);
  assert.ok(lift > 0 && lift < face.top && 32 - lift >= 17);
});

test('跨过顶边的武器带上相连的系带，孤立的碎片和画面外部件不跟随', () => {
  const { selected, lift } = plan({
    bow: box(99, -40, 163, 119, figure),
    tie: box(96, -43, 109, -14, figure),
    loose: box(48, -33, 69, -4, figure),
    far: box(147, -33, 166, 10, figure),
  });
  assert.deepEqual([...selected], ['bow', 'tie']);
  assert.equal(lift, 0);
});

test('手杀长盔留出空间，抬手、弓箭与窄座位不改变主体取景', () => {
  const high = box(39, -65, 132, 89, figure);
  assert.equal(plan({ hand: high }).lift, 0);
  assert.equal(plan({ bow: high }, 186, 160).lift, 0);
  const { selected, lift } = plan({ helmet: { ...high, helmet: true } });
  assert.ok(selected.has('helmet') && lift < 0);
  assert.ok((face.top + face.bottom) / 2 - lift <= 172 * .47);
  const paired = plan({ left: box(42, -9, 64, 71, figure), right: box(72, -5, 98, 67, figure) });
  assert.ok(paired.lift > 0);
  assert.equal(plan({ single: box(42, -9, 64, 71, figure) }).lift, 0);
});

test('只重放已识别的待机附件，按实时图层顺序显示，无渲染器时不回放整层', () => {
  const calls = [], disposed = [], applied = [];
  class RegionAttachment {
    constructor(name, coords) { this.name = name; this.coords = coords; this.color = { a: 1 }; }
    computeWorldVertices(_bone, result) {
      const [x, y, w, h] = this.coords;
      result.set([x, -y, x+w, -y, x+w, -y-h, x, -y-h]);
    }
  }
  class Skeleton {
    constructor(data) { this.data = data; this.slots = data.slots; this.drawOrder = this.slots.slice(); }
    setToSetupPose() {}
    updateWorldTransform() {}
  }
  const spine = { Skeleton, RegionAttachment, MeshAttachment: class {}, MixBlend: {}, MixDirection: {} };
  class Sprite {
    pos() {}
    scale() {}
    render() {}
    destroy() { disposed.push(this); }
  }
  const laya = { Sprite, GraphicsSpine: class { clear() {} }, SpineSkeletonRenderer: class {
    draw(pose) { calls.push(pose.drawOrder.map(s => s.data.name)); }
  } };
  function layer(names) {
    const slots = names.map(name => {
      const attachment = new RegionAttachment(name, [46, -12, 35, 68]);
      return { data: { name, blendMode: name === 'flare' ? 1 : 0 }, bone: { data: { name } },
        color: { a: 1 }, attachment, getAttachment() { return this.attachment; } };
    });
    const data = { slots, findAnimation(name) {
      assert.equal(name, 'idle');
      return { duration: 2, apply(_skeleton, _previous, time) { applied.push(time); } };
    } };
    return { idle: 'idle', actor: { skeleton: new Skeleton(data), visible: true } };
  }
  const bg = layer(['wolf-head', 'wolf-ear', 'wolf-bg', 'sky']);
  const subject = layer(['vfx/light', 'r-guangquan', 'bg-qizi', 'flare', 'r-toukui', 'r-fa1']);
  assert.equal(createMobileOverhang({}, spine, [bg, subject], 0), undefined);
  const edge = createMobileOverhang(laya, spine, [bg, subject], 0);
  const { selected } = edge.plan(face, view, 146, 172);
  const samples = applied.length;
  assert.ok(samples >= 8);
  const sk = subject.actor.skeleton;
  sk.drawOrder.reverse();
  edge.render({}, selected);
  assert.deepEqual(calls, [['wolf-head', 'wolf-ear'], ['r-fa1', 'r-toukui']]);
  assert.deepEqual(sk.drawOrder, sk.slots.slice().reverse());
  bg.actor.visible = false;
  sk.slots.at(-1).attachment = new RegionAttachment('background', [-45, -50, 360, 360]);
  edge.render({}, selected);
  assert.deepEqual(calls.slice(2), [['r-toukui']]);
  assert.equal(applied.length, samples, 'no resampling during a draw');
  edge.dispose();
  assert.equal(disposed.length, 2);
});

test('静态手杀宽盔按圆肩定位，不截满幅图；半透明横带和光幕不出框', () => {
  const width = 138, height = 42;
  const data = new Uint8ClampedArray(width * height * 4);
  const header = () => mobileArtworkHeader({ width, height, data });
  function row(y, count, alpha = 255) {
    for (let x = 0; x < count; x++) data[(y * width + x) * 4 + 3] = alpha;
  }
  for (let y = 5; y < 32; y++) row(y, Math.min(114, (y-4)*5));
  for (let y = 32; y < height; y++) row(y, Math.min(width, 118+(y-32)*8));
  assert.deepEqual(header(), { top: 32, hasArtworkAbove: true });
  data.fill(255);
  assert.deepEqual(header(), { top: 0, hasArtworkAbove: false });
  data.fill(0, 0, 32 * width * 4);
  for (let y = 3; y < 32; y++) { row(y, width, 60); row(y, 18); }
  assert.deepEqual(header(), { top: 32, hasArtworkAbove: false });
  data.fill(0, 0, 32 * width * 4);
  for (let y = 3; y < 32; y++) row(y, y >= 9 && y < 12 ? 131 : 41);
  assert.deepEqual(header(), { top: 32, hasArtworkAbove: true }, 'thin staff is retained');
});

test('出框按当前轮廓而非待机包围盒连接，仅保留与可见顶边相接的附件链', () => {
  const calls = [];
  class MeshAttachment {
    constructor(name, points) {
      this.name = name;
      this.points = points;
      this.color = { a: 1 };
      this.worldVerticesLength = this.hullLength = points.length;
    }
    computeWorldVertices(_slot, _start, _count, target) {
      for (let i = 0; i < this.points.length; i += 2) {
        target[i] = this.points[i];
        target[i+1] = -this.points[i+1];
      }
    }
  }
  class Skeleton {
    constructor(data) { this.data = data; this.slots = this.drawOrder = data.slots; }
    setToSetupPose() {}
    updateWorldTransform() {}
  }
  const spine = { Skeleton, RegionAttachment: class {}, MeshAttachment, MixBlend: {}, MixDirection: {} };
  const laya = { Sprite: class { pos() {} scale() {} render() {} destroy() {} },
    GraphicsSpine: class { clear() {} }, SpineSkeletonRenderer: class {
      draw(pose) { calls.push(pose.drawOrder.map(s => s.data.name)); }
    } };
  function layer(...attachments) {
    const slots = attachments.map(a => ({ getAttachment: () => a, data: { name: a.name },
      color: { a: 1 }, bone: { data: { name: a.name } } }));
    const data = { slots, findAnimation: () => ({ duration: 1, apply() {} }) };
    return { actor: { skeleton: new Skeleton(data), visible: true }, idle: 'idle' };
  }
  // The ribbon's AABB overlaps the seat, but it only crosses y=0 beyond
  // the right edge. Its counterpart on the left is curved away from the rim.
  const ribbon = new MeshAttachment('ribbon', [125,-35, 132,-35, 175,10, 165,10]);
  ribbon.triangles = [0,1,2, 0,2,3];
  // Like a clipped atlas mesh, these vertices appear in first-use order.
  // Walking indices 4 -> 5 would invent a crossing inside the seat, although
  // the actual boundary turns back through 2 and meets the rim to its left.
  const hair = new MeshAttachment('hair', [-16,10, -13,-14, -5,-8, 23,-30, 24,-23, -4,12]);
  hair.triangles = [0,1,2, 2,5,0, 1,3,4, 1,4,2];
  const crown = new MeshAttachment('helmet', [40,-20, 75,-20, 75,45, 40,45]);
  const ear = new MeshAttachment('ear', [68,-31, 79,-31, 79,-13, 68,-13]);
  ear.hullLength = 12;
  ear.triangles = [0,1,2, 0,2,3];
  const companion = layer(new MeshAttachment('wolf-ear', [91,-21, 105,-21, 105,-11, 91,-11]),
    new MeshAttachment('wolf-head', [90,-16, 110,-16, 110,30, 90,30]));
  const edge = createMobileOverhang(laya, spine, [companion, layer(ear, hair, crown, ribbon)], 0);
  const { selected } = edge.plan(face, view, 146, 172);
  assert.ok(selected.has(hair) && selected.has(ribbon), '测试覆盖包围盒误选的附件');
  edge.render({}, selected);
  assert.deepEqual(calls, [['wolf-ear', 'wolf-head'], ['ear', 'helmet']]);
  ribbon.points = [125,-35, 132,-35, 145,10, 138,10];
  ear.points = [68,-39, 79,-39, 79,-30, 68,-30];
  edge.render({}, selected);
  assert.deepEqual(calls.at(-1), ['helmet', 'ribbon'], '同一取景下按实时连接更新，不残留悬空附件');
  edge.dispose();
});

test('前景分组只过滤待机各采样中头部始终位于框外的耳朵和毛发，保留头盔和入镜同伴', () => {
  let samples = 0;
  class RegionAttachment {
    constructor(name) { this.name = name; this.color = { a: 1 }; }
    computeWorldVertices(bone, vertices) {
      const head = /-(?:head|face|lian)$/.test(this.name);
      const onScreen = this.name === 'ally-head' || (this.name === 'moving-face' && bone.phase === .4);
      const x = head ? (onScreen ? 18 : -50) : 32;
      const y = head ? 5 : -12;
      vertices.set([x,-y, x+30,-y, x+30,-y-42, x,-y-42]);
    }
  }
  class Skeleton {
    constructor(data) { this.data = data; this.slots = data.slots; }
    setToSetupPose() {}
    updateWorldTransform() {}
  }
  function layer(names) {
    const slots = names.map(name => {
      const attachment = new RegionAttachment(name);
      return { data: { name }, bone: { data: { name } }, color: { a: 1 }, getAttachment: () => attachment };
    });
    const data = { slots, findAnimation: () => ({ duration: 1, apply(skeleton, _last, phase) {
      samples++;
      for (const slot of skeleton.slots) slot.bone.phase = phase;
    } }) };
    return { actor: { skeleton: new Skeleton(data) }, idle: 'idle' };
  }
  const laya = { Sprite: class { destroy() {} }, GraphicsSpine: class {}, SpineSkeletonRenderer: class {} };
  const spine = { Skeleton, RegionAttachment, MeshAttachment: class {}, MixBlend: {}, MixDirection: {} };
  const subject = layer(['far-lian', 'far-erduo2', 'far-fa1', 'far-helmet', 'far-bow', 'ally-head', 'ally-ear',
    'moving-face', 'moving-ear', 'unknown-ear']);
  const edge = createMobileOverhang(laya, spine, [layer([]), subject], 0);
  const selected = placement => [...edge.plan(face, placement, 146, 172).selected].map(key => key.name);
  assert.deepEqual(selected(view), ['far-helmet', 'far-bow', 'ally-ear', 'moving-ear', 'unknown-ear']);
  assert.ok(selected({ ...view, x: 23 }).includes('far-erduo2'), '改变座位取景，重新纳入已入镜的同伴');
  assert.equal(samples, 5, '各尺寸共用原来的待机采样');
  edge.dispose();
});
