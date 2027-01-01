import assert from 'node:assert/strict';
import test from 'node:test';
import { isMobileAttack, readMobileMotionEffects } from '../src/plugins/skins/mobile-dynamic.js';
import { mobileSkeletonLimit, readMobileSpine36 } from '../src/plugins/skins/mobile-spine36.js';
import { isYjcmSkillEffect, listYjcmEffects, resolveYjcmEffect } from '../src/plugins/skins/yjcm-effects.js';

const zeros = count => Array(count).fill(0);
const name = text => [text.length + 1, ...Buffer.from(text)];
const float = value => {
  const buf = Buffer.alloc(4);
  buf.writeFloatBE(value);
  return [...buf];
};
const key = (time, value) => [...float(time), ...float(value)];
const rotate = (frames = [[0, 0], [2, 45]]) => [1, 0, 1, 0, frames.length,
  ...frames.flatMap(([time, value], index) => [...(index ? [0] : []), ...key(time, value)])];
const clip = (bones = rotate(), slots = [0]) => [...slots, ...bones, ...zeros(6)];
function binary(animations, attachments = [0]) {
  const entries = Object.entries(animations);
  return new Uint8Array([0, ...name('3.6.38'), ...zeros(9),
    1, ...name('root'), ...zeros(33), 1, ...name('particle'), 0, ...Array(8).fill(255), 0, 0,
    0, 0, 0, ...attachments, 0, 0, entries.length,
    ...entries.flatMap(([text, data]) => [...name(text), ...data])]);
}
function archive(fg, bg) {
  return {
    names: ['other/XingXiang.skel', 'other/BeiJing.skel', 'other/XingXiang.atlas', 'other/BeiJing.atlas'],
    read(path) { return path.endsWith('/XingXiang.skel') ? binary(fg) : binary(bg); },
  };
}

test('手杀骨骼合计仍限制在 8 MiB，超出单层分配、越界外壳与不完整文件均拒绝', () => {
  assert.equal(mobileSkeletonLimit(false) + mobileSkeletonLimit(true), 8 * 1024 * 1024);
  for (const backdrop of [false, true]) {
    const bytes = new Uint8Array(mobileSkeletonLimit(backdrop) + 1);
    assert.throws(() => readMobileSpine36(bytes, backdrop));
  }
  // Hull counts already decoded vertices. It can exceed the bytes left after the mesh.
  const mesh = hull => binary({}, [1, 0, 1, ...name('mesh'), 0, 2, 0, ...zeros(4), 32,
    ...zeros(32 * 8), 0, 0, ...zeros(32 * 8), hull]);
  assert.equal(readMobileSpine36(mesh(32)).skins[0].attachments.particle.mesh.hull, 32);
  assert.throws(() => readMobileSpine36(mesh(33)));
  assert.throws(() => readMobileSpine36(mesh(32).subarray(0, -1)));
});

test('手杀合并重复时间段，保留最后写入的帧和出帧曲线，仍拒绝无效时点', () => {
  const frames = [[0, 1], [2, 2], [0, 3], [1, 4]];
  const packed = rotate(frames);
  packed[5 + 9 + 9 + 8] = 1;
  const decoded = readMobileSpine36(binary({ DaiJi: clip(packed) }));
  assert.deepEqual(decoded.animations.DaiJi.bones.root.rotate, [
    { time: 0, value: 3, curve: 'stepped' }, { time: 1, value: 4 }, { time: 2, value: 2 },
  ]);
  for (const t of [-1, 601, NaN, Infinity]) {
    assert.throws(() => readMobileSpine36(binary({ DaiJi: clip(rotate([[0, 1], [t, 2]])) })));
  }
});

test('手杀重复颜色和附件轨必须同起点重置，不能接纳无关第四轨', () => {
  const color = time => [1, 1, ...float(time), ...Array(4).fill(255)];
  const attachment = time => [0, 1, ...float(time), 0];
  const pair = [...color(1), ...attachment(1)];
  const parse = tail => readMobileSpine36(binary({ DaiJi: clip([0], [1, 0, 4, ...pair, ...tail]) }));
  assert.equal(parse(pair).animations.DaiJi.slots.particle.attachment[0].name, null);
  assert.throws(() => parse([...color(2), ...attachment(1)]));
  assert.throws(() => parse([...color(1), ...color(1)]));
});

test('手杀仅在附件已经脱离时保留末帧前的安全位移，不能传递越界坐标', () => {
  const translate = (x, y, attached, offset = 0) => {
    const slots = [1, 0, 1, 0, 1, ...float(offset), ...(attached ? name('visible') : [0])];
    const track = [1, 0, 1, 1, 2, ...key(1, 5), ...float(7), 0, ...key(2, x), ...float(y)];
    return readMobileSpine36(binary({ GongJi: clip(track, slots) })).animations.GongJi.bones.root.translate;
  };
  assert.deepEqual(translate(-1e10, 1e10, false)[1], { time: 2, x: 5, y: 7 });
  assert.throws(() => translate(1e10, 1e10, true));
  assert.throws(() => translate(1e10, 1e10, false, 1.5));
  for (const bad of [0, NaN, Infinity]) assert.throws(() => translate(bad, 1e10, false));
});

test('手杀附加攻击只供预览，非标准特殊演出须有对应图层佐证', async () => {
  const fg = { DaiJi: clip(), GongJi_3: clip(), GongJi_1: clip(), GongJi_2: clip(), TeSu: clip(), play4: clip() };
  const spec = await readMobileMotionEffects(archive(fg, { BeiJing: clip(), TeShu: clip() }));
  assert.deepEqual(spec.actions.map(p => p.key), ['mobile:attack', 'mobile:special', 'mobile:attack_2', 'mobile:attack_3']);
  assert.equal(resolveYjcmEffect(spec, 1).plan.character, 'GongJi_1');
  assert.deepEqual(listYjcmEffects(spec).filter(isYjcmSkillEffect).map(e => e.plan.character), ['TeSu']);
  assert.deepEqual(spec.actions.map(isMobileAttack), [true, false, true, true]);
  assert.equal(isMobileAttack({ key: 'mobile:attack_4' }), false);
  assert.equal((await readMobileMotionEffects(archive({ TeSu: clip() }, { BeiJing: clip() }))).actions.length, 0);
  const paired = await readMobileMotionEffects(archive({ TeShu: clip() }, { TuShu: clip() }));
  assert.equal(paired.actions[0].background, 'TuShu');
  assert.deepEqual(await readMobileMotionEffects(archive(fg, { BeiJing: clip() }), '#3'), { actions: [] });
});
