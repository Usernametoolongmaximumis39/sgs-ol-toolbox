import assert from 'node:assert/strict';
import test from 'node:test';
import { zipSync } from 'fflate';
import { loadMobileEffectSpec, playMobileBattleEffect } from '../src/plugins/skins/mobile-effects.js';
import { loadIndependentPreview, readIndependentPreviews } from '../src/plugins/skins/mobile-independent-preview.js';
import { automaticCardEffects, isYjcmSkillEffect, listYjcmEffects, normalizeYjcmEffectBindings,
  resolveYjcmEffect } from '../src/plugins/skins/yjcm-effects.js';

const signal = new AbortController().signal;
const entry = { source: 'mobile', number: '432107', mobileGeneralId: 4321,
  mobileMotion: 'ui/face/skin/dynamicSkin/432107_4.zip', mobileMotionLayout: { version: 4 } };
const zeros = count => Array(count).fill(0);
const name = text => [text.length + 1, ...Buffer.from(text)];
function skeleton(names = ['play'], animated = true) {
  const rotation = [1, 0, 1, 0, 1, 63, 128, ...zeros(6)];
  return new Uint8Array([0, ...name('3.6.38'), ...zeros(9), 1, ...name('root'), ...zeros(33),
    1, ...name('body'), 0, ...Array(8).fill(255), ...name('part'), 0, 0, 0, 0,
    1, 0, 1, ...name('part'), ...zeros(35), 0, 0, names.length,
    ...names.flatMap(clip => [...name(clip), 0, ...(animated ? rotation : [0]), ...zeros(6)])]);
}
function series(count = 2) {
  const files = {};
  for (let i = 1; i <= count; i++) {
    const page = '4321_' + String(i).padStart(3, '0'), stem = '432107_4/' + page;
    files[stem + '.skel'] = skeleton();
    files[stem + '.atlas'] = Buffer.from('\n' + page + '.png\nsize: 20,20\n');
    files[stem + '.png'] = new Uint8Array();
  }
  return files;
}
function withZip(files, extra) {
  return { ...entry, ...extra, async download(path) {
    assert.equal(path, entry.mobileMotion);
    return zipSync(files, { level: 0 }).buffer;
  } };
}

test('独立形象按所属角色的连续编号提供手动预览，不能触发入场、对战或保存技能绑定', async () => {
  for (const count of [2, 4]) {
    const item = withZip(series(count), count === 2 ? { mobileGeneralId: undefined } : {});
    const spec = await loadMobileEffectSpec(globalThis, item, signal);
    assert.equal(spec, await loadMobileEffectSpec(globalThis, item, signal));
    assert.equal(spec.enter, undefined);
    assert.deepEqual(automaticCardEffects(spec), []);
    const effects = listYjcmEffects(spec);
    assert.deepEqual(effects.map(x => x.label), Array.from({ length: count }, (_, i) => '形象 ' + (i + 1)));
    assert.deepEqual(effects.filter(isYjcmSkillEffect), []);
    for (const { key, plan, label } of effects) {
      const bindings = { 1: { 18: key } };
      assert.equal(resolveYjcmEffect(spec, 18, label, bindings), undefined);
      assert.deepEqual(normalizeYjcmEffectBindings(bindings), {});
      assert.equal(playMobileBattleEffect({}, {}, plan, 'skill'), false);
      assert.equal(await loadIndependentPreview({}, {}, { ...item }, plan, signal), undefined);
      assert.equal(await loadIndependentPreview({}, {}, item, { ...plan }, signal), undefined);
    }
  }
});

test('编号、版本、武将、形态或目录不符时，独立分支不解包任何文件', async () => {
  const valid = Object.keys(series());
  const check = async (names, changes = {}) => {
    const archive = { names, read() { assert.fail('不应读取未确认归属的资源'); } };
    assert.equal(await readIndependentPreviews(archive, { ...entry, ...changes }, signal), undefined);
  };
  for (const extra of [{ number: '432107#1' }, { mobileForm: '#1' }, { mobileGeneralId: 432 }, { mobileMotionLayout: undefined },
    { mobileMotionLayout: { version: 2 } }, { source: 'yjcm' }, { mobileMotion: '432107_4.zip' }]) await check(valid, extra);
  for (const bad of [Object.keys(series(1)), Object.keys(series(9)), valid.slice(1),
    valid.map(x => x.replace('_002', '_003')), valid.map(x => x.replace('/4321_', '/4322_')),
    valid.map(x => x.replace('432107_4/', '432107_3/')), [...valid, 'XingXiang.skel']]) await check(bad);
});

test('无武将配置的旧目录只采用编号和版本均与包内目录一致的原包', async () => {
  const minimal = { mobileGeneralId: undefined, mobileMotionLayout: undefined };
  const spec = await loadMobileEffectSpec(globalThis, withZip(series(), minimal), signal);
  assert.deepEqual(spec.actions.map(p => p.key), ['mobile:appearance_1', 'mobile:appearance_2']);
  for (const file of ['432107_5.zip', '432107_04.zip', '432107_0.zip', '432109_4.zip']) {
    const item = { ...entry, ...minimal, mobileMotion: 'ui/face/skin/dynamicSkin/' + file };
    const archive = { names: Object.keys(series()), read() { assert.fail(); } };
    assert.equal(await readIndependentPreviews(archive, item, signal), undefined);
  }
});

test('多动作、空轨或错配的图集使整组独立预览失效，标准双层优先', async () => {
  const files = series();
  for (const skel of [skeleton(['play', 'GongJi']), skeleton(['DaiJi']), skeleton(['play'], false)]) {
    const spec = await loadMobileEffectSpec(globalThis, withZip({ ...files, '432107_4/4321_002.skel': skel }), signal);
    assert.deepEqual(spec, { actions: [] });
  }
  files['432107_4/4321_002.atlas'] = files['432107_4/4321_001.atlas'];
  assert.deepEqual(await loadMobileEffectSpec(globalThis, withZip(files), signal), { actions: [] });
  const paired = { ...series(), 'XingXiang.skel': skeleton(['DaiJi', 'GongJi']), 'XingXiang.atlas': new Uint8Array(),
    'BeiJing.skel': skeleton(['BeiJing']), 'BeiJing.atlas': new Uint8Array() };
  const spec = await loadMobileEffectSpec(globalThis, withZip(paired), signal);
  assert.deepEqual(spec.actions.map(({ key }) => key), ['mobile:attack']);
});

test('发现阶段响应中止，禁止未验证的后续读取', async () => {
  const controller = new AbortController(), files = series();
  let reads = 0;
  const archive = { names: Object.keys(files), read(path) {
    reads++;
    controller.abort();
    return files[path];
  } };
  assert.equal(await readIndependentPreviews(archive, entry, controller.signal), undefined);
  assert.equal(reads, 1);
});
