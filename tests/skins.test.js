import test from 'node:test';
import { createNativeGradeRecovery } from '../src/shared/native-grade.js';
import assert from 'node:assert/strict';
import { createPluginNative } from '../src/core/plugin-native.js';
import { JSDOM } from 'jsdom';
import skins from '../src/plugins/skins/index.js';
import { olRows, olVariant } from '../src/plugins/skins/ol-variants.js';
import { OL_FILES, OL_ROOT } from '../src/plugins/skins/ol-assets.js';
import { mountPluginUI } from '../src/ui/plugin-ui.js';
import { readCatalogue, readInventory, collectSkins, summarizeSkins, filterSkins } from '../src/plugins/skins/model.js';
import { createSkinCollection, resolveSkinRuntime } from '../src/plugins/skins/runtime.js';
import { crossCardId, crossMotionKey, filterCrossSkins, olSkinNames, sortCrossSkins } from '../src/plugins/skins/cross-cards.js';
import { ResourceScope } from '../src/core/resources.js';
import { isNativeNodeMounted, isNativeNodeVisibleOnStage } from '../src/shared/native-tree.js';
import { createNativeSkins, openNativeSkinWindow } from '../src/plugins/skins/native.js';
import { createSkinDownload } from '../src/plugins/skins/download.js';
import { addSkinDetailControls } from './fixtures/skin-detail-action.js';
import { createLocalSkins, createOriginalFormGuard } from '../src/plugins/skins/local.js';
import { captureNative, hideNativeOverlays } from '../src/core/screenshot.js';
import { hiddenPortraitLayers, revealNativePortrait } from '../src/plugins/skins/original-portrait.js';

test('原画切形态不覆盖本人下局皮肤，主动恢复原画后保留原生切换', () => {
  const scope = new ResourceScope();
  let equipped = 60501, requests = 0;
  const manager = { GetSelfUsingSkinID: id => id === 605 ? equipped : 0, GetSkinListBySkinID: () => [{}] };
  const guard = createOriginalFormGuard(scope, () => manager);
  const seat = {
    IsSelf: false, form: 1,
    ChangeOriSkinByState(id, form) { this.form = form; },
    changeServerOriSkinByState() { requests++; equipped = 0; },
  };
  const original = seat.changeServerOriSkinByState;
  guard([{ Seat: seat }]);
  guard([{ Seat: seat }]);
  seat.changeServerOriSkinByState(605, 2);
  assert.deepEqual([seat.form, equipped, requests], [2, 60501, 0]);
  guard([]);
  assert.equal(seat.changeServerOriSkinByState, original);
  seat.IsSelf = true;
  guard([{ seat }]);
  seat.changeServerOriSkinByState(605, 1);
  assert.deepEqual([seat.form, equipped, requests], [1, 60501, 0]);
  equipped = 0;
  seat.changeServerOriSkinByState(605, 2);
  assert.equal(requests, 1);
  scope.dispose();
  assert.equal(seat.changeServerOriSkinByState, original);
});

test('cross-server cards compare skin titles independently of the owner and filter original portraits separately', async () => {
  const names = await olSkinNames({ loadConfigData: async () => ({ root: { manu: { item: [
    { skinID: 10101, name: '桃园结义*关羽' }, { skinID: 10102, name: ' 经典形象 ' }, { skinID: 10103, name: '武动乾坤' },
  ] } } }) });
  const entries = [
    { id: 1, general: '界·关羽', name: '桃园结义' }, { id: 2, name: '经典形象' },
    { id: 3, name: '武动乾坤', classic: true }, { id: 4, name: '武动乾坤录' },
  ];
  const list = (same, original) => filterCrossSkins(entries, names, same, original).map(entry => entry.id);
  assert.deepEqual(list(true, false), [2, 3, 4]);
  assert.deepEqual(list(true, true), [4]);
  assert.deepEqual(list(false, true), [1, 4]);
  assert.deepEqual(list(false, false), [1, 2, 3, 4]);
  assert.notEqual(crossMotionKey(1, 'mobile', entries[0]), crossMotionKey(1, 'cross', entries[0]));
  assert.notEqual(crossMotionKey(1, 'mobile', entries[0]), crossMotionKey(2, 'mobile', entries[0]));
});
import { createMatchSkinSelector } from '../src/plugins/skins/match-selector.js';
import { fitMobileSeat, mobileClipOffset, mobileSeatCandidates } from '../src/plugins/skins/mobile-seat-framing.js';
import { staticMobilePlacement } from '../src/plugins/skins/mobile-portrait-layout.js';
import { seatAtlasScales } from '../src/plugins/skins/motion-atlas.js';
import { configuredCardSkills, normalizeMobileVoiceOptions, updateVoiceBindingsForForms, voiceBindingsForForm } from '../src/plugins/skins/cross-voice.js';
import { indexFormSkills, indexOfficialFormRules, localSkinForm, skinFormInfo } from '../src/plugins/skins/local-forms.js';
import { CARD_SKILL_DETAILS, createFormProgress, defaultCrossFormRules, normalizeFormRule } from '../src/plugins/skins/form-rules.js';
import { createYjcmIndex } from '../src/plugins/skins/yjcm.js';
import { createYjcmCatalogue } from '../src/plugins/skins/yjcm-catalogue.js';
import { buildYjcmData } from '../src/plugins/skins/yjcm-data.js';
import { isYjcmSkillEffect, listYjcmEffects, normalizeYjcmEffectBindings, resolveYjcmEffect, yjcmBattleEvents,
  yjcmSkinAction } from '../src/plugins/skins/yjcm-effects.js';
import yjcmSource from './fixtures/yjcm-source.json' with { type: 'json' };

const { findYjcmSkin, findYjcmVoice, searchYjcmSkins, yjcmSkinForms, yjcmSkinVoices } = createYjcmIndex(buildYjcmData(yjcmSource));

const config = { root: { manu: { item: [
  { skinID: 10101, name: '千里单骑', skinlevel: '0,3' },
  { skinID: 10201, name: '勇冠三军', skinlevel: '0,1' },
  { skinID: 10301, name: '未知品质', skinlevel: 'new' },
] } } };

test('mobile replacement audio defaults on and preserves each explicit off setting', () => {
  assert.deepEqual(normalizeMobileVoiceOptions(), { card: true, victory: true });
  assert.deepEqual(normalizeMobileVoiceOptions({ card: false }), { card: false, victory: true });
  assert.deepEqual(normalizeMobileVoiceOptions({ victory: false }), { card: true, victory: false });
  assert.deepEqual(normalizeMobileVoiceOptions({ card: false, victory: false }), { card: false, victory: false });
});

test('automatic form routes use printed skills, preserve known branches and yield to manual rules', () => {
  const skills = [{ id: 10 }, { id: 11 }, { id: 12, derived: true }];
  const uses = new Map();
  const make = (transitions, config) => createFormProgress({ count: 3, transitions, customTransitions: true, config,
    defaultRules: defaultCrossFormRules(skills, null, 3, transitions), getSkillCount: id => uses.get(id) ?? 0,
    getCardSkillIds: () => new Set([10, 11]) });
  const use = (progress, skill) => {
    uses.set(skill, (uses.get(skill) ?? 0) + 1);
    return progress.update({ skill });
  };
  const cycle = make([]);
  assert.deepEqual([12, 99, 10, 11, 10].map(id => use(cycle, id)), [1, 1, 2, 3, 1]);
  const branches = [{ from: 1, to: 2 }, { from: 1, to: 3 }];
  const choice = make(branches);
  assert.equal(use(choice, 11), 3);
  assert.equal(use(choice, 10), 3);
  choice.advance(1);
  assert.equal(use(choice, 10), 2);
  assert.equal(use(make(branches, { mode: 'manual' }), 11), 1);
  assert.equal(use(make(branches, { mode: 'custom', rules: [] }), 11), 1);
  assert.deepEqual(defaultCrossFormRules([], null, 3), []);
});

test('external dual forms match awakening uses and each conversion direction unless overridden', () => {
  const configs = {
    character: { GameCharacters: { character: [{ a: 900, j: 81 }] } },
    cha_spell: { GameSpells: { spell: [
      { a: 81, c: '觉醒', b: '3,4,5,6,23', m: '82' }, { a: 82, c: '转换', b: '3,13' },
      { a: 83, c: '另一武将的觉醒技', b: '3,4,5,6' },
    ] } },
  };
  const skills = configuredCardSkills({ game: { getConfigData: name => configs[name] } }, 900, CARD_SKILL_DETAILS);
  const defaultRules = defaultCrossFormRules(skills);
  const skill = { IsSwitchSkill: true, switchValue: 1, IsSecondState: false };
  const target = { general: { GetSkill: id => id === 82 ? skill : null } };
  const conversion = phase => ({ conversion: { id: 82, skill, phase } });

  for (const mobile of [false, true]) {
    const options = { defaultRules, target, getCardSkillIds: () => new Set([81]),
      getConversionSkillIds: () => new Set([82]), getSkillCount: () => 1,
      ...(mobile && { transitions: [], customTransitions: true }) };
    const progress = createFormProgress(options);
    assert.equal(progress.update({ skill: 83 }), 1);
    assert.equal(progress.update({ skill: 82 }), 1);
    assert.equal(progress.update({ skill: 81 }), 2);
    assert.equal(progress.update(conversion('yin')), 2);
    assert.equal(progress.update(conversion('yang')), 1);
    assert.equal(progress.update(conversion('yin')), 2);
    assert.equal(progress.update(conversion('yin')), 2);
    assert.equal(progress.update(conversion('yang')), 1);

    const manual = createFormProgress({ ...options, config: { mode: 'manual' } });
    assert.equal(manual.update({ skill: 81 }), 1);
    assert.equal(manual.update(conversion('yin')), 1);
    assert.equal(manual.advance(), 2);
    const rules = mobile ? [{ from: 1, to: 2, kind: 'none' }] : [{ kind: 'none' }, { kind: 'none' }];
    const custom = createFormProgress({ ...options, config: { mode: 'custom', rules } });
    assert.equal(custom.update({ skill: 81 }), 1);
    assert.equal(custom.update(conversion('yin')), 1);
  }
});

test('Mou Zhuge Liang binds Zhi Jue by default before the skill catalogue is available', () => {
  const skill = { IsSwitchSkill: true, switchValue: 1, get IsSecondState() { return this.switchValue === 2; } };
  const general = { cardInfo: { Skills: [3744, 3745, 3746] },
    GetSkill: id => id === 3746 || id === 83 ? skill : null };
  const target = { general };
  const defaultRules = defaultCrossFormRules(null, target);
  assert.deepEqual(defaultRules, [
    { from: 1, to: 2, kind: 'conversion', phase: 'yang', skill: 3746 },
    { from: 2, to: 1, kind: 'conversion', phase: 'yin', skill: 3746 },
  ]);
  const progress = createFormProgress({ target, defaultRules });
  assert.equal(progress.update({ conversion: { id: 83, skill, phase: 'yin' } }), 1);
  for (const phase of ['yin', 'yang', 'yin', 'yang']) {
    assert.equal(progress.update({ conversion: { id: 3746, skill, phase } }), phase === 'yin' ? 2 : 1);
  }
});

test('mobile idle framing keeps the whole sampled face visible when the backdrop is on the other side', () => {
  const authored = { x: 136, y: -234, scale: .243 };
  const background = { x: -1285, y: -724, width: 974, height: 1094 };
  const face = { left: -45, top: -214, right: 61, bottom: -106, width: 93 };
  const layout = fitMobileSeat(background, 146, 172, authored, face, authored);
  assert.equal(layout.verifyCoverage, true);
  assert.ok((face.left - layout.x) * layout.scale + 73 >= 146 * .08);
  assert.ok((face.right - layout.x) * layout.scale + 73 <= 146 * .92);
  const faceCenterY = ((face.top + face.bottom) / 2 - layout.y) * layout.scale + 86;
  assert.ok(faceCenterY >= 172 * .30 && faceCenterY <= 172 * .46);
});

test('mobile idle framing uses background coverage when compatible with the subject and guards large pans without an anchor', () => {
  const background = { x: 0, y: 0, width: 300, height: 300 };
  const authored = { x: 30, y: 105, scale: 1 };
  assert.deepEqual(fitMobileSeat(background, 146, 172, authored,
    { left: 35, top: 80, right: 65, bottom: 130 }, authored), { x: 73, y: 105, scale: 1 });
  assert.deepEqual(fitMobileSeat(background, 146, 172, { ...authored, x: -120 }, false,
    { ...authored, x: -120 }), { ...authored, x: -120, verifyCoverage: true });
  assert.deepEqual(fitMobileSeat(background, 146, 172, authored, false, authored), { x: 73, y: 105, scale: 1 });
});

test('mobile idle framing raises a small face stranded below the middle of the viewport', () => {
  const authored = { x: 130, y: 140, scale: 1 };
  const background = { x: 0, y: 0, width: 300, height: 300 };
  const face = { left: 116, top: 146, right: 138, bottom: 174, width: 22 };
  const placement = fitMobileSeat(background, 146, 172, authored, face, authored);
  assert.ok((160 - placement.y) * placement.scale + 86 < 86);
  assert.ok(placement.scale > authored.scale);
});

test('mobile idle framing recenters a small off-side face in full and narrow seats', () => {
  const authored = { x: 138, y: 106, scale: 1 };
  const background = { x: 0, y: 0, width: 300, height: 300 };
  const face = { left: 83, top: 87, right: 108, bottom: 125, width: 25 };
  for (const [width, height] of [[146, 172], [124, 196]]) {
    const placement = fitMobileSeat(background, width, height, authored, face, authored);
    const centerX = ((face.left + face.right) / 2 - placement.x) * placement.scale + width / 2;
    assert.ok(centerX >= width * .44 && centerX <= width * .50);
    assert.ok(placement.scale > authored.scale);
  }
});

test('mobile seat camera generates both closer and wider crops from the subject geometry', () => {
  const background = { x: 0, y: 0, width: 400, height: 400 };
  const authored = { x: 180, y: 150, scale: 1 };
  const small = { left: 154, right: 172, top: 170, bottom: 197, width: 18 };
  const large = { left: 135, right: 215, top: 41, bottom: 135, headTop: 18, width: 80 };
  const [closer] = mobileSeatCandidates(background, 146, 172, authored, small, authored);
  const [wider] = mobileSeatCandidates(background, 146, 172, authored, large, authored);
  assert.ok(closer.scale > 1.7);
  assert.ok(wider.scale < .6);
  const largeFaceTop = 86 + (large.headTop - wider.y) * wider.scale;
  assert.ok(largeFaceTop >= 0);
  const unknown = mobileSeatCandidates(background, 146, 172, authored, false, authored);
  assert.deepEqual(unknown[0], { ...authored, score: 0 });
  assert.ok(unknown.some(candidate => candidate.scale < authored.scale && candidate.y !== authored.y));
  const remoteBackdrop = { x: 350, y: 450, width: 300, height: 300 };
  const crops = mobileSeatCandidates(remoteBackdrop, 146, 172, authored, small, authored);
  assert.ok(crops.length > 0);
  assert.ok(crops.every(({ y, scale }) => {
    const centerY = .5 + ((small.top + small.bottom) / 2 - y) * scale / 172;
    return centerY >= .13 && centerY <= .73;
  }));
});

test('narrow mobile views retain the full zoom while bringing both edges of the subject inside the clip', () => {
  for (const [start, near, far] of [[0, 48, 95], [36, 20, 57], [36, 45, 87]]) {
    const left = start + mobileClipOffset(start, 74, 146, near, far);
    assert.ok(left >= 0 && left + 74 <= 146 && left <= near && left + 74 >= far);
  }
  assert.equal(mobileClipOffset(36, 74, 146, 45, 87), 0);
  const entire = { x: .5, y: .5, width: 1, height: 1, whole: true };
  for (const [w, h] of [[600, 280], [64, 64]]) {
    const p = staticMobilePlacement(146, 172, w, h, 0, entire);
    assert.ok(p.scale <= 1 && p.x >= 0 && p.y >= 0 &&
      p.x + w * p.scale <= 146 && p.y + h * p.scale <= 172);
  }
  for (const top of [0, 32]) for (const y of [.19, .72]) {
    const focus = { x: .5, y, width: .95, height: .52 };
    const p = staticMobilePlacement(186, 160, 138, 253, top, focus);
    const center = p.y + y * 253 * p.scale, radius = .31 * focus.height * 253 * p.scale;
    assert.ok(center - radius >= 0 && center + radius <= 160);
  }
});

test('the mobile subject atlas keeps its detail within the same total GPU pixel budget', () => {
  const pages = ['a', 'b', 'c', 'd', 'e', 'f'].map(name => ({ name, width: 2048, height: 2048 }));
  const scales = seatAtlasScales(pages, 'd');
  assert.equal(scales[3], 1);
  assert.ok(scales[0] < 1);
  assert.ok(pages.reduce((sum, page, i) => sum + Math.floor(page.width * scales[i]) * Math.floor(page.height * scales[i]), 0) <= 8 * 1024 * 1024);
  assert.deepEqual(seatAtlasScales(pages.slice(0, 2), 'b'), [1, 1]);
});

test('native mount and seat visibility preserve distinct alpha and ancestor rules', () => {
  const stage = {};
  const parent = { parent: stage, alpha: 0 };
  const node = { parent };
  assert.equal(isNativeNodeMounted(node, stage), true);
  assert.equal(isNativeNodeMounted(node, stage, 2), false);
  assert.equal(isNativeNodeMounted(node, stage, 3), true);
  assert.equal(isNativeNodeVisibleOnStage(node, stage), false);
  parent.alpha = 1;
  assert.equal(isNativeNodeVisibleOnStage(node, stage), true);
  stage.visible = false;
  assert.equal(isNativeNodeMounted(node, stage), false);
  assert.equal(isNativeNodeVisibleOnStage(node, stage), false);
});

test('skin download discovers cached native detail without scanning the stage and ignores detached windows', async t => {
  const { window } = new JSDOM('<canvas></canvas>'), { document } = window, scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  const stage = { width: 100, height: 100, get _children() { assert.fail('Scanned the stage despite a recognized window cache'); } };
  const canvas = document.querySelector('canvas');
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
  window.Laya = { stage, Render: { canvas }, Point: class {} };
  const listeners = new Map(), entries = new Map();
  const dispatcher = {
    _events: { OPEN_WINDOW: { caller: { WindowInstanceDict: { getStringKey: name => entries.get(name) } } } },
    on(type, caller, handler) { listeners.set(type, handler); }, off(type) { listeners.delete(type); },
  };
  const detail = { parent: null, showMaxSkinWindow() {}, updateSkinInfo() {}, Close() {},
    skinData: { skinBaseVo: { SkinBigUrl: () => 'res/skin.png' } }, skinImg: { localToGlobal: () => ({ x: 12, y: 12 }) } };
  const action = addSkinDetailControls(detail);
  createSkinDownload({ window, document, scope, settings: { get: (_key, fallback) => fallback },
    game: { getDispatcher: () => dispatcher }, ui: { nativeTheme: { watch() {} } } });
  assert.equal(action('download'), undefined);
  entries.set('SkinInfoWindow', detail);
  listeners.get('OPEN_WINDOW')({ WindowName: 'SkinInfoWindow' });
  await Promise.resolve();
  assert.equal(action('download'), undefined);
  detail.parent = stage;
  listeners.get('OPENED_WINDOW')('SkinInfoWindow');
  await Promise.resolve();
  const button = action('download');
  assert.equal(button.visible, true);
  detail.skinData = { isGeneral: true, generalID: 12 };
  detail.generalinfo = { Id: 12, GeneralBigImgUrl: 'res/original.png' };
  listeners.get('OPENED_WINDOW')('SkinInfoWindow');
  await Promise.resolve();
  assert.equal(action('download'), button);
  assert.equal(button.visible, true);
  detail.curOriSkinMode = 2;
  listeners.get('OPENED_WINDOW')('SkinInfoWindow');
  await Promise.resolve();
  assert.equal(button.visible, false, 'missing alternate art must not download the first form');
  detail.generalinfo.GeneralBigImgUrlEtc = mode => 'res/original-' + mode + '.png';
  listeners.get('OPENED_WINDOW')('SkinInfoWindow');
  await Promise.resolve();
  assert.equal(button.visible, true);
  detail.Close();
  assert.equal(button.visible, false);
  scope.dispose();
  assert.equal(listeners.size, 0);
  assert.equal(button.destroyed, true);
  assert.equal(document.querySelector('button[name="sgs-skin-detail-download"]'), null);
});

function nativeSkinWindowFixture(t, hasCache = true) {
  class Sprite {
    _children = [];
    graphics = { clear() {}, drawLine() {}, drawLines() {}, drawCircle() {}, drawRect() {} };
    visible = true;
    parent = null;
    addChild(child) {
      child.removeSelf();
      this._children.push(child); child.parent = this;
      return child;
    }
    removeSelf() {
      if (this.parent) this.parent._children.splice(this.parent._children.indexOf(this), 1);
      this.parent = null;
    }
    size(width, height) { Object.assign(this, { width, height }); }
    pos(x, y) { Object.assign(this, { x, y }); }
    on() {}
    off() {}
    destroy() { this.removeSelf(); this.destroyed = true; }
  }
  const stage = new Sprite(), stageChildren = stage._children;
  let stageReads = 0;
  Object.defineProperty(stage, '_children', { get() { stageReads++; return stageChildren; } });
  const container = new Sprite(), content = container.addChild(new Sprite()), collection = new Sprite();
  container.name = 'SkinWindow';
  container.isHideWindow = true;
  container.viewStack = { selectedChild: null };
  const skin = Object.assign(new Sprite(), {
    name: 'GeneralSkinView', loading: true, refreshes: 0,
    formData() { this.refreshes++; }, selectGenerals() {}, onCreateGeneralSkinPanelItem() {},
    showGeneralSkinNew() {}, onClearPanelItems() {}, clearLineBackItem() {}, ShowNewView() {},
    changeView() {}, onSearchChange() {}, refreshNewSkinEntryState() {},
  });
  function finishLoading() {
    Object.assign(skin, { loading: false, skinPanel: new Sprite(), ownRadioBtn: {}, typeRadioBtn: {},
      tabGroup: { SelectedValue: 1, visible: true }, searchView: new Sprite() });
  }
  function select(view) {
    container.viewStack.selectedChild?.removeSelf();
    container.viewStack.selectedChild = content.addChild(view);
  }
  function mount() {
    stageChildren.push(container); container.parent = stage;
  }
  const calls = [];
  let cached = null;
  const dispatcher = { ShowWindowAfterCloseOther(...args) { calls.push(args); } };
  if (hasCache) dispatcher._events = { OPEN_WINDOW: { caller: { WindowInstanceDict: {
    getStringKey(name) { assert.equal(name, 'SkinWindow'); return cached; },
  } } } };
  const scope = new ResourceScope();
  t.after(() => assert.deepEqual(scope.dispose(), []));
  let poll;
  scope.interval = callback => { poll = callback; };
  const window = Object.assign(new EventTarget(), { Laya: { stage, Sprite, Text: Sprite } });
  const ctx = { window, scope, settings: { get: (_key, fallback) => fallback },
    native: { account: () => ({ id: '1001' }) },
    game: { getDispatcher: () => dispatcher, getClass: () => Sprite } };
  return { ctx, container, content, collection, skin, select, mount, finishLoading, calls,
    controls: () => skin._children.filter(node => node.name === 'sgs-toolbox-skin-controls'),
    stageReads: () => stageReads, poll: () => poll(), cache: () => { cached = container; } };
}

test('native skins poll the cached SkinWindow tab through loading, removal and hide/reopen', t => {
  const f = nativeSkinWindowFixture(t), originalForm = f.skin.formData;
  const controller = createNativeSkins(f.ctx);
  assert.match(controller.getStatus(), /等待打开/);
  f.cache();
  f.select(f.skin);
  f.poll();
  assert.match(controller.getStatus(), /等待打开/, 'a detached cached window is ignored');
  f.mount();
  f.container.visible = false;
  f.poll();
  assert.match(controller.getStatus(), /等待打开/, 'a hidden cached window is ignored');
  f.container.visible = true;
  f.select(f.collection);
  f.content.addChild(f.skin);
  f.finishLoading();
  f.poll();
  assert.deepEqual(f.controls(), [], 'a mounted skin view in an inactive tab is ignored');

  f.select(f.skin);
  delete f.skin.skinPanel;
  f.skin.loading = true;
  f.poll();
  assert.match(controller.getStatus(), /等待打开/, 'the active tab is waiting for its native controls');
  assert.deepEqual(f.controls(), []);
  f.finishLoading();
  f.skin.loading = true;
  f.poll();
  assert.deepEqual(f.controls(), [], 'the native load must finish even if controls already exist');
  f.skin.loading = false;
  f.poll();
  assert.match(controller.getStatus(), /已接入/);
  assert.equal(f.controls().length, 1);
  const [first] = f.controls();
  assert.notEqual(f.skin.formData, originalForm);

  f.select(f.collection);
  f.poll();
  assert.equal(first.destroyed, true);
  assert.equal(f.skin.formData, originalForm);
  assert.match(controller.getStatus(), /等待打开/);
  f.select(f.skin);
  f.poll();
  assert.equal(f.controls().length, 1);
  const [reopened] = f.controls(), refreshes = f.skin.refreshes;
  f.container.visible = false;
  f.poll();
  assert.deepEqual(f.controls(), [reopened]);
  assert.equal(f.skin.refreshes, refreshes);
  f.container.visible = true;
  f.poll();
  f.poll();
  assert.deepEqual(f.controls(), [reopened]);
  assert.equal(f.skin.refreshes, refreshes + 1);
  assert.equal(f.stageReads(), 0);
});

test('openNativeSkinWindow checks the displayed tab in a cached SkinWindow without scanning stage', t => {
  const f = nativeSkinWindowFixture(t);
  const open = () => openNativeSkinWindow(f.ctx);
  const request = ['SkinWindow', null, 2];
  open();
  assert.deepEqual(f.calls.splice(0), [request], 'no cached window');
  f.cache();
  f.select(f.skin);
  open();
  assert.deepEqual(f.calls.splice(0), [request], 'cached but detached window');
  f.mount();
  open();
  assert.deepEqual(f.calls.splice(0), [], 'the active skin page is already loading');
  f.container.visible = false;
  open();
  assert.deepEqual(f.calls.splice(0), [request], 'hidden window');
  f.container.visible = true;
  f.content.addChild(f.collection);
  f.container.viewStack.displayedChild = f.collection;
  open();
  assert.deepEqual(f.calls.splice(0), [request], 'collection remains displayed while skin is selected');
  f.container.viewStack.displayedChild = f.skin;
  f.finishLoading();
  open();
  assert.deepEqual(f.calls, []);
  assert.equal(f.stageReads(), 0);
});

test('native skins retain stage discovery for hosts without a window cache', t => {
  const f = nativeSkinWindowFixture(t, false);
  f.mount();
  f.select(f.skin);
  f.finishLoading();
  openNativeSkinWindow(f.ctx);
  assert.deepEqual(f.calls, []);
  assert.ok(f.stageReads() > 0);
  const previousReads = f.stageReads();
  createNativeSkins(f.ctx);
  assert.equal(f.controls().length, 1);
  assert.ok(f.stageReads() > previousReads);
});

test('Yjcm indexes battle clips by the dynamic skin and exact active form', () => {
  const source = structuredClone(yjcmSource);
  source.Skills.SpellDesc.push({ SpellId: 8971, Name: '竭雨' }, { SpellId: 8972, Name: '焚天' });
  source.GeneralSkinInfoConfig.SkinSpineConf = [
    { SkinID: 8163801, AttackAnimateInfos: [
      { SkillID: '1', FileNames: 'chuchang2.skel', AnimateNames: 'gongji', SoundName: '620701_1' },
      { SkillID: '8971|8972', FileNames: 'chuchang2.skel', AnimateNames: 'jineng', Center: 1, SoundName: '../invalid' },
    ], DefenceAnimateInfos: [{ SkillID: '1', FileName: 'shouji', AnimateName: 'play', SoundName: 'hit_cue' },
      { SkillID: '8971', FileName: 'shouji3', AnimateName: 'play' }] },
    { SkinID: 8163801, AwakeType: 7, EnterSceneAnimateInfoInGame: [{ Index: 1, FileName: 'daiji6' }],
      AttackAnimateInSeatInfos: [{ SkillID: '2|8972', FileNames: 'daiji5', AnimateNames: 'play' }] },
  ];
  const index = createYjcmIndex(buildYjcmData(source));
  const entry = index.findYjcmSkin(8163801, '谋陆逊');
  const [first, second] = index.yjcmSkinForms(entry).map(form => form.effects);
  assert.equal(entry.id, 6163801);
  assert.equal(first.resource, '8163801');
  assert.deepEqual(first.enter.clips, [{ file: 'chuchang.sk', name: 0 }]);
  assert.equal(yjcmSkinAction(first, 1).sound, '620701_1.mp3');
  assert.equal(yjcmSkinAction(first, 1).impact.file, 'shouji.sk');
  assert.equal(yjcmSkinAction(first, 1).impact.sound, 'hit_cue.mp3');
  assert.equal(yjcmSkinAction(first, 42, '竭雨').placement, 'center');
  assert.equal(yjcmSkinAction(first, 42, '竭雨').impact.file, 'shouji3.sk');
  assert.equal(yjcmSkinAction(first, 42, '竭雨').sound, undefined);
  assert.equal(yjcmSkinAction(first, 42, '焚天').impact, undefined);
  assert.equal(yjcmSkinAction(first, 8971, '他技'), undefined);
  assert.equal(second.resource, '8163802');
  assert.deepEqual(second.enter, { clips: [{ file: 'daiji6.sk', name: 0 }], placement: 'seat', replace: true, clipToSeat: true });
  assert.equal(yjcmSkinAction(second, 2).clips[0].file, 'daiji5.sk');
  assert.equal(yjcmSkinAction(second, 1), undefined);
});

test('Yjcm indexes the authored seat idle order and loop counts for both forms', () => {
  const source = structuredClone(yjcmSource);
  source.GeneralSkinInfoConfig.SkinConf.find(row => row.SkinID === 8163801).ShowFrame = 1;
  source.GeneralSkinInfoConfig.ClientAwakeSkin.find(row => row.SkinID === 8163801).ShowFrame = 1;
  source.GeneralSkinInfoConfig.SkinSpineConf = [{ SkinID: 8163801, SmallStandByAnimateInfos: [
    { FileName: 'daiji3', Index: 2, Count: '1' },
    { FileName: 'daiji2', Index: 1, Count: '2|4' },
    { FileName: '../wrong', Index: 3 },
  ] }];
  const index = createYjcmIndex(buildYjcmData(source));
  const [first, second] = index.yjcmSkinForms(index.findYjcmSkin(8163801, '谋陆逊')).map(form => form.motion);
  assert.deepEqual(first.seat, [{ file: 'daiji2.sk', min: 2, max: 4 }, { file: 'daiji3.sk', min: 1, max: 1 }]);
  assert.deepEqual(first.files.slice(0, 2), ['daiji2.sk', 'daiji3.sk']);
  assert.deepEqual(second.seat, [{ file: 'daiji2.sk', min: 1, max: 1 }]);
});

test('Yjcm battle effects use confirmed card types and the skill owner in a split seat', async () => {
  const general = {}, deputy = {}, calls = [];
  const seat = { GetGeneralBySkillIdOnlyId: id => id === 88 ? deputy : null };
  const choices = [general, deputy].map((owner, i) => ({
    target: { general: owner, deputy: Boolean(i) },
    playYjcmEffect(...args) { calls.push([i, ...args]); return true; },
  }));
  const ctx = { game: { getCardMeta: card => ({ name: card === 66 ? '火杀' : '闪' }) } };
  const events = yjcmBattleEvents(ctx, seat, () => choices.slice().reverse());
  events.skillEffect({ Skill: { ID: 88, SkillName: '隽谋' }, DestSeatIDs: [3] });
  events.skillEffect({ Skill: { ID: 99, SkillName: '未知' } });
  events.cardEffect([66, 2]);
  events.skillEffect({ Skill: { ID: 1 }, CardID: 66, DestSeatIDs: [2] });
  events.cardEffect([66, 1]);
  events.skillEffect({ Skill: { ID: 1 }, CardID: 66, DestSeatIDs: [4] });
  await Promise.resolve();
  events.cardEffect([66, 1]);
  events.cardEffect([2, 2]);
  assert.deepEqual(calls, [[1, 'skill', 88, '隽谋', [3]], [0, 'attack', 1, '', [2]],
    [0, 'attack', 1, '', undefined], [0, 'dodge', 2, '', undefined]]);
});

test('Yjcm preserves dedicated skill effects and plays confirmed converted Slashes on their owner', () => {
  const deputy = {}, calls = [];
  const seat = { GetGeneralBySkillIdOnlyId: id => id === 88 ? deputy : null };
  const choice = { target: { general: deputy, deputy: true }, playYjcmEffect(...args) {
    calls.push(args);
    return args[1] !== 90;
  } };
  const events = yjcmBattleEvents({ game: {} }, seat, () => [choice]);
  events.skillEffect({ Skill: { SkillId: 90, FromSkillId: 88, Name: '测试', UsedVirtualSkill: { ID: 1, CardUseType: 1 } }, DestSeatIDs: [2] });
  events.skillEffect({ Skill: { SkillId: 90, FromSkillId: 88, Name: '测试', UsedVirtualSkill: { ID: 1, CardUseType: 2 } }, DestSeatIDs: [3] });
  events.skillEffect({ Skill: { SkillId: 88, Name: '测试', UsedVirtualSkill: { ID: 1, CardUseType: 1 } }, DestSeatIDs: [4] });
  assert.deepEqual(calls, [['skill', 90, '测试', [2]], ['attack', 1, '', [2]],
    ['skill', 90, '测试', [3]], ['skill', 88, '测试', [4]]]);
});

test('Yjcm preserves physical attack fallback to the deputy when the primary has no attack plan', () => {
  const calls = [];
  const main = { target: { deputy: false },
    playYjcmEffect() { calls.push('main'); return false; } };
  const deputy = { target: { deputy: true }, playYjcmEffect() { calls.push('deputy'); return true; } };
  const ctx = { game: { getCardMeta: () => ({ name: '杀' }) } };
  const events = yjcmBattleEvents(ctx, {}, () => [deputy, main]);
  events.cardEffect([66, 1]);
  assert.deepEqual(calls, ['main', 'deputy']);
});

test('Yjcm binds only skill effects to skills and keeps general effects available for preview', () => {
  const action = (id, file, name) => ({ id, clips: [{ file, name: 0 }], name, placement: 'near' });
  const enter = { clips: [{ file: 'chuchang.sk', name: 0 }], placement: 'seat' };
  const transition = { clips: [{ file: 'transition.skel', name: 0 }], placement: 'seat', shared: true };
  const attack = action(1, 'gongji.sk');
  const dodge = action(2, 'shan.sk');
  const skill = action(45, 'jineng.sk', '谋定');
  const alternate = action(46, 'jineng2.sk', '筹策');
  const spec = { enter, actions: [attack, dodge, skill, alternate], transition };
  const secondForm = { actions: [attack, alternate] };
  const options = listYjcmEffects(spec);
  assert.deepEqual(options.map(effect => effect.plan), [enter, attack, dodge, skill, alternate, transition]);
  assert.deepEqual(options.filter(isYjcmSkillEffect).map(effect => effect.plan), [skill, alternate]);
  const [entryEffect, attackEffect, dodgeEffect, skillEffect, secondEffect, transitionEffect] = options;
  const old = {
    1: { 1: skillEffect.key, 2: null, 88: secondEffect.key, 89: null,
      90: entryEffect.key, 91: attackEffect.key, 92: dodgeEffect.key, 93: transitionEffect.key,
      94: 'invalid', '-2': 'enter', '05': skillEffect.key },
    2: { 88: skillEffect.key }, 3: { 88: secondEffect.key },
  };
  const configured = normalizeYjcmEffectBindings(old);
  assert.deepEqual(configured, { 1: { 88: secondEffect.key, 89: null }, 2: { 88: skillEffect.key } });
  assert.equal(resolveYjcmEffect(spec, 1, '').plan, attack);
  assert.equal(resolveYjcmEffect(spec, 89, ' 谋定 ').plan, skill);
  assert.equal(resolveYjcmEffect(spec, 45, '他技'), undefined);
  const skills = [{ id: 88, name: '他技' }, { id: 89, name: '谋定' }, { id: 90, name: '另一技能' }];
  const auto = (id, config) => resolveYjcmEffect(spec, id, skills.find(item => item.id === id)?.name, config, 1, skills)?.plan;
  assert.equal(auto(88), alternate);
  assert.equal(auto(89), skill);
  assert.equal(auto(90), alternate);
  assert.equal(auto(91), undefined);
  assert.equal(auto(89, configured), undefined);
  assert.equal(auto(88, { 1: { 88: skillEffect.key } }), skill);
  assert.equal(resolveYjcmEffect(spec, 45, ''), undefined);
  assert.equal(resolveYjcmEffect(spec, 1, '', old).plan, attack);
  assert.equal(resolveYjcmEffect(spec, 2, '', old).plan, dodge);
  for (const id of [90, 91, 92, 93]) assert.equal(resolveYjcmEffect(spec, id, '谋定', old).plan, skill);
  assert.equal(resolveYjcmEffect(spec, 88, '他技', configured).plan, alternate);
  assert.equal(resolveYjcmEffect(spec, 89, '谋定', configured), undefined);
  assert.equal(resolveYjcmEffect(secondForm, 88, '筹策', configured, 2).plan, alternate);
  assert.equal(resolveYjcmEffect(secondForm, 1, '', configured, 2).plan, attack);
  assert.equal(resolveYjcmEffect({ actions: [] }, 1, '', configured), undefined);
});

test('mobile attacks use the card trigger while new skill bindings use the special performance', () => {
  const attack = { key: 'mobile:attack', id: 1 }, special = { key: 'mobile:special', name: '特殊演出', bindable: true };
  const spec = { actions: [attack, special] };
  assert.deepEqual(listYjcmEffects(spec).filter(isYjcmSkillEffect).map(effect => effect.key), ['mobile:special']);
  assert.equal(resolveYjcmEffect(spec, 1, '').plan, attack);
  assert.equal(resolveYjcmEffect(spec, 88, '特殊演出'), undefined);
  const skills = [{ id: 88, name: '狂骨' }];
  assert.equal(resolveYjcmEffect(spec, 88, '狂骨', undefined, 3, skills).plan, special);
  assert.equal(resolveYjcmEffect(spec, 88, '狂骨', { 3: { 88: null } }, 3, skills), undefined);
  assert.equal(resolveYjcmEffect({ actions: [attack] }, 88, '狂骨', undefined, 3, skills), undefined);
  const config = normalizeYjcmEffectBindings({ 3: { 88: 'mobile:special', 89: 'mobile:attack' } }, 3);
  assert.equal(resolveYjcmEffect(spec, 88, '狂骨', config, 3).plan, special);
  assert.equal(resolveYjcmEffect(spec, 89, '狂骨', config, 3).plan, attack);
});

test('voice bindings keep legacy defaults and edits on stable mobile form IDs', () => {
  const first = { source: 'mobile', number: '83502' }, third = { source: 'mobile', number: '83502#2' };
  const legacy = { 42: 'native', 81: [1] }, edited = { 42: 'native', 81: [7] };
  const config = updateVoiceBindingsForForms(legacy, [first, third], new Map([[1, edited]]));
  assert.deepEqual(voiceBindingsForForm(legacy, third, 2), legacy);
  assert.deepEqual(voiceBindingsForForm(config, first, 1), legacy);
  assert.deepEqual(voiceBindingsForForm(config, third, 3), edited);
  assert.deepEqual(voiceBindingsForForm(updateVoiceBindingsForForms(config, [first], new Map([[0, {}]])), third, 3), edited);
});

test('Yjcm static catalogue searches owning generals and their aliases without duplicating shared skins', () => {
  assert.deepEqual(searchYjcmSkins('   '), { all: [], categories: new Map() });
  assert.deepEqual(searchYjcmSkins('青梅煮酒').all, []);
  assert.deepEqual(searchYjcmSkins('２００１０２').all, []);
  const { all: liuBei } = searchYjcmSkins('刘备');
  const skin = liuBei.find(entry => entry.id === 200102);
  assert.equal(skin.general, '刘备');
  assert.equal(skin.head, '200102');
  assert.deepEqual(skin.assets, [[0, '200102'], [1, '200102']]);
  assert.equal(liuBei.filter(entry => entry.id === skin.id).length, 1);
  const { all: jieCao, categories: jieCaoCategories } = searchYjcmSkins('界曹操');
  assert.deepEqual([...jieCaoCategories.keys()], ['曹操']);
  assert.deepEqual(jieCao, searchYjcmSkins('曹操').categories.get('曹操'));
  const { all: zhuge, categories } = searchYjcmSkins('诸葛亮');
  assert.ok(!zhuge.some(entry => entry.general === '小约翰可汗' || entry.id === 1131607));
  assert.deepEqual([...categories.keys()], ['武诸葛亮', '谋诸葛亮', '神诸葛亮', '有诸葛亮', '诸葛亮']);
  assert.deepEqual(categories.get('武诸葛亮').map(entry => entry.id), [523001, 123001]);
  assert.ok(searchYjcmSkins('小约翰可汗').all.some(entry => entry.id === 1131607));
  const { all: cao } = searchYjcmSkins('曹操');
  assert.equal(cao[0].general, '威曹操');
  assert.equal(cao.at(-1).general, '曹操');
  assert.equal(cao.length, new Set(cao.map(entry => entry.id)).size);
});

test('Yjcm general filters order official prefixes before other variants and standard names', () => {
  const prefixes = ['', '有', '新', '爻', '忍', '烈', '食', 'SP', '星', '神', '乐', '谋', '威', '武'];
  const index = createYjcmIndex({
    skins: prefixes.map((_, i) => [i + 1, '经典形象']),
    generals: prefixes.map((prefix, i) => [prefix + '诸葛亮', prefix && prefix !== '神' ? '诸葛亮' : '', [i + 1]]),
    alternateSkinAssets: {}, voiceFiles: ['clip.mp3'], voiceNames: ['台词'], voiceSkins: {},
  });
  const expected = ['武', '威', '谋', '乐', '神', '星', 'SP', '食', '烈', '忍', '爻', '新', '有', ''].map(prefix => prefix + '诸葛亮');
  assert.deepEqual([...index.searchYjcmSkins('诸葛').categories.keys()], expected);
});

test('Yjcm search merges standard and Jie categories while keeping separate versions distinct', () => {
  const { all, categories } = searchYjcmSkins('陆逊');
  assert.deepEqual(all.slice(0, 4).map(entry => entry.id), [523101, 123101, 521002, 521001]);
  assert.ok(all.findIndex(entry => entry.id === 101401) < all.findIndex(entry => entry.id === 1204491));
  assert.equal([...categories.keys()][0], '武陆逊');
  assert.equal([...categories.keys()].at(-1), '陆逊');
  assert.deepEqual(categories.get('武陆逊').map(entry => entry.id), [523101, 123101]);
  assert.deepEqual(categories.get('谋陆逊').map(entry => entry.id), [6163801, 1163801]);
  const paired = categories.get('谋陆逊')[0];
  assert.equal(paired.dynamicId, 8163801);
  assert.equal(findYjcmSkin(8163801, '谋陆逊'), paired);
  assert.deepEqual(yjcmSkinForms(paired).map(form => form.motion.resource), ['8163801', '8163802']);
  assert.equal(categories.has('界陆逊'), false);
  assert.equal(categories.get('陆逊').find(entry => entry.id === 101401).general, '陆逊');
  assert.deepEqual(all.filter(entry => entry.id === 101401).map(entry => entry.general), ['陆逊']);
  assert.ok(searchYjcmSkins('钟会').categories.get('钟会').some(entry => entry.id === 1207031));
  assert.equal(findYjcmSkin(101401, '界陆逊'), findYjcmSkin(101401, '陆逊'));
  assert.deepEqual([...searchYjcmSkins('界SP黄月英').categories.keys()], ['SP黄月英']);
});

test('Yjcm search hides trial entries and retains the same skin when shared by a regular general', () => {
  assert.deepEqual(searchYjcmSkins('体验').all, []);
  const { all, categories } = searchYjcmSkins('陆逊');
  assert.equal(categories.has('谋陆逊·体验'), false);
  assert.equal(all.some(entry => entry.id === 15300201), false);
  assert.equal(searchYjcmSkins('神刘备').all.find(entry => entry.id === 120901).general, '神刘备');
  assert.equal(findYjcmSkin(15300201, '谋陆逊·体验').id, 15300201);
});

test('Yjcm catalogue exposes verified unlisted skill and death clips for newer generals', () => {
  const entries = searchYjcmSkins('乐曹植').categories.get('乐曹植');
  assert.equal(entries.length, 4);
  for (const entry of entries) {
    const voices = yjcmSkinVoices(entry);
    assert.deepEqual(voices.map(({ name, urls }) => [name, urls.length]),
      [['赋乐', 2], ['文澜', 2], ['阵亡', 1]]);
  }
  const classic = findYjcmSkin(1134101, '乐曹植');
  assert.ok(yjcmSkinVoices(classic)[0].urls[0].endsWith('/yuecaozhi01/YueCaoZhi_FuYue_01.mp3'));
  for (const [id, name] of [[1191401, '王越'], [1233101, '傅干'], [1220801, '威曹彰'], [1255101, '王元姬']]) {
    assert.equal(yjcmSkinVoices(findYjcmSkin(id, name)).at(-1).name, '阵亡');
  }
});

test('Yjcm exposes verified 冥赵云 and 费祎 clips with none of their audio listed in the manifest', () => {
  const cases = [
    { skin: 1256101, owner: 2561, name: '冥赵云', title: '经典形象', folder: 'mingzhaoyun01',
      skill: 2883, label: '惩魄', clip: 'MingZhaoYun_ChengPo', death: 'MingZhaoYun_Dead' },
    { skin: 6256101, owner: 2561, name: '冥赵云', title: '镇狱冥王', folder: 'mingzhaoyun02',
      skill: 2883, label: '惩魄', clip: 'MingZhaoYun_ChengPo', death: 'MingZhaoYun_Dead' },
    { skin: 1153401, owner: 1534, name: '费祎', title: '经典形象', folder: 'feiyi01',
      skill: 3922, label: '谦素', clip: 'FeiYi_QianSu', death: 'FeiYi_Dead' },
  ];
  const source = {
    versions: {}, resources: { resources: [] }, textures: {},
    GameGeneralConfig: { GeneralConf: [{ GeneralID: 2561, GeneralName: '赵云', NamePrefix: ['冥'] },
      { GeneralID: 1534, GeneralName: '费祎' }] },
    GameItemConfig: { ItemConf: [] },
    GeneralCards: { Character: [{ CharacterId: 2561, Spell: [2883] }, { CharacterId: 1534, Spell: [3922] }] },
    Skills: { SpellDesc: [{ SpellId: 2883, Name: '惩魄' }, { SpellId: 3922, Name: '谦素' }] },
    GeneralSkinInfoConfig: { ClientAwakeSkin: [],
      SkinConf: cases.map(({ skin, owner, title }) => ({ SkinID: skin, Resource: skin, ItemName: title, RelationGeneralID: [owner] })),
      DialogConf: cases.flatMap(({ skin, owner, skill, folder, clip, death }) => [
        { SkinID: skin, GeneralID: [owner], SkillID: skill, SkillPath: folder, Effect1: [`${clip}_01`], Effect2: [`${clip}_02`] },
        { SkinID: skin, GeneralID: [owner], SkillID: -1, SkillPath: folder, Effect1: [death] },
      ]) },
  };
  const index = createYjcmIndex(buildYjcmData(source));
  for (const { skin, name, label, folder } of cases) {
    const entry = index.searchSkins(name).categories.get(name).find(row => row.id === skin);
    const voices = index.skinVoices(entry);
    assert.deepEqual(voices.map(({ name, urls }) => [name, urls.length]), [[label, 2], ['阵亡', 1]]);
    assert.ok(voices.every(({ urls }) => urls.every(url => url.includes(`/${folder}/`))));
  }
});

test('Yjcm alternate portraits preserve the skin ID and separate same-skill and death clips by form', () => {
  for (const [id, first, second, baseVoice, alternateVoice] of [
    [1163801, '1163801', '1163802', 'mouluxun01', 'mouluxun02'],
    [6163801, '6163801', '6163802', 'mouluxun03', 'mouluxun04'],
  ]) {
    const skin = findYjcmSkin(id, '谋陆逊');
    const forms = yjcmSkinForms(skin);
    assert.deepEqual(forms.map(form => form.id), [id, id]);
    assert.ok(forms[0].assets.some(([kind, stem]) => kind === 0 && stem === first));
    assert.ok(forms[1].assets.some(([kind, stem]) => kind === 0 && stem === second));
    for (const [form, folder] of [[1, baseVoice], [2, alternateVoice]]) {
      const groups = yjcmSkinVoices(skin, form);
      assert.deepEqual(groups.map(group => group.id), [3714, 3715, -1]);
      for (const group of groups) {
        assert.ok(group.urls.length && group.urls.every(url => url.includes('/' + folder + '/')));
        assert.deepEqual(findYjcmVoice(`${id}:${group.id}:谋陆逊`, form).urls, group.urls);
        assert.deepEqual(findYjcmVoice(`${id}#${form}:${group.id}:谋陆逊`, 3 - form).urls, group.urls);
      }
    }
  }
  const single = findYjcmSkin(523101, '武陆逊');
  assert.deepEqual(yjcmSkinForms(single), [single]);
  assert.deepEqual(yjcmSkinVoices(single, 2), yjcmSkinVoices(single));
});

test('Yjcm confirms catalogue omissions and retries missing audio when the official version stays the same', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const source = structuredClone(yjcmSource);
  source.version = 'fixture-release';
  const dialog = source.GeneralSkinInfoConfig.DialogConf.find(row => row.SkinID === 1134101 && row.SkillPath === 'yuecaozhi01');
  const additions = ['Fixture_New_Line', 'Fixture_Delayed_Line', 'Fixture_Fake_Line'];
  dialog.Effect1.push(...additions, '../invalid');
  const requests = [], knownVersions = [];
  let delayed = false;
  const win = { AbortController, setTimeout, clearTimeout, fetch: async (url, options) => {
    assert.match(url, /^https:\/\/web\.sanguosha\.com\/x\/pc\/res\/assets\/runtime\/voice\/skin\/[\w-]+\/[\w-]+\.mp3$/);
    assert.equal(options.method, 'HEAD');
    assert.equal(options.credentials, 'omit');
    const clip = url.split('/').at(-1);
    requests.push(clip);
    if (clip === 'Fixture_New_Line.mp3' || (delayed && clip === 'Fixture_Delayed_Line.mp3')) {
      return new Response(null, { headers: { 'content-type': 'audio/mpeg' } });
    }
    return new Response(null, clip === 'Fixture_Fake_Line.mp3' ? { headers: { 'content-type': 'text/html' } } : { status: 404 });
  } };
  const catalogue = createYjcmCatalogue({ window: win, scope, game: { async loadConfigData(_name, { knownVersion }) {
    knownVersions.push(knownVersion);
    return knownVersion === source.version ? { version: source.version, unchanged: true } : source;
  } } });
  const added = index => index.skinVoices(index.findSkin(1134101, '乐曹植')).flatMap(voice => voice.urls)
    .filter(url => url.includes('/Fixture_')).map(url => url.split('/').at(-1));
  const first = await catalogue.load();
  assert.deepEqual(added(first), ['Fixture_New_Line.mp3']);
  assert.equal(await catalogue.load(), first);
  assert.deepEqual(knownVersions, [undefined]);

  t.mock.timers.tick(16 * 60 * 1000);
  delayed = true;
  assert.deepEqual(added(await catalogue.load()), ['Fixture_New_Line.mp3', 'Fixture_Delayed_Line.mp3']);
  assert.deepEqual(knownVersions, [undefined, source.version]);
  assert.equal(requests.filter(name => name === 'Fixture_New_Line.mp3').length, 1);
  assert.equal(requests.filter(name => name === 'Fixture_Delayed_Line.mp3').length, 2);
});

function harness() {
  const dom = new JSDOM('<main></main>', { url: 'https://web.sanguosha.com' });
  const scope = new ResourceScope(), values = new Map();
  const source = { self: { ClientId: 1001 }, goods: { selfBagFinished: true }, config,
    inventory: new Map([[10101, [{ ID: 11, Count: 1, IsUpgrade: 1, IsForever: true }, { ID: 12, Count: 2, IsUpgrade: 0, IsForever: false }]]]), reads: 0, loads: 0 };
  source.skin = { GetSkinListBySkinID(id) { source.reads++; return source.inventory.get(id) || []; } };
  const proxy = { _events: { ClientSkinFromRep: { caller: source.skin }, DbsCcMovegoodsRep: [{ caller: source.goods }] } };
  let panel, cleanup;
  const game = { getSelf: () => source.self, getClass: () => null, getServerProxy: () => proxy,
    getConfigData: () => source.config, loadConfigData: async () => { source.loads++; return config; } };
  const settings = { get: (key, fallback) => values.has(key) ? values.get(key) : fallback, set: (key, value) => values.set(key, value) };
  const ctx = { window: dom.window, document: dom.window.document, scope, game, settings,
    ui: { nativeTheme: { watch(fn) { fn({text:'#eee',surface:'#222',border:'#555',accent:'#ca8'}); return scope.add(() => {}); } }, registerPanel(spec) { panel = spec; const off = () => { cleanup?.(); }; scope.add(off); return off; } } };
  Object.assign(ctx.ui, mountPluginUI(ctx, () => ctx));
  ctx.native = createPluginNative(ctx);
  return { ctx, source, proxy, scope, game, settings, dom,
    render() { cleanup = panel.render(dom.window.document.querySelector('main')); return dom.window.document.querySelector('main'); },
    unmount() { cleanup?.(); cleanup = null; }, close() { scope.dispose(); dom.window.close(); } };
}

test('saved Jie skin bindings can be reopened from the merged category', async () => {
  const h = harness();
  const target = { id: 101, isSelf: true };
  try {
    h.game.loadConfigData = async name => name === 'yjcm-skins' ? yjcmSource : config;
    const local = createLocalSkins(h.ctx);
    await local.yjcm.load();
    const bindings = { 38: [720] };
    h.settings.set('localSkin.1001.101', { kind: 'cross', id: 101801, general: '界夏侯惇', bindings });
    assert.deepEqual(local.bindings(target, findYjcmSkin(101801, '夏侯惇')), bindings);
    assert.equal(local.bindings(target, findYjcmSkin(107701, '夏侯惇')), undefined);
  } finally { h.close(); }
});

test('skin catalogue preserves unknown quality and drops duplicate/invalid IDs without inventing missing inventory', () => {
  assert.equal(readCatalogue(null).ready, false);
  assert.equal(readCatalogue({ root: { manu: { item: [] } } }).ready, false);
  const result = readCatalogue({ root: { manu: { item: [...config.root.manu.item, { skinID: 10101 }, { skinID: -1 }] } } });
  assert.equal(result.excluded, 2);
  assert.equal(result.rows[0].qualityName, '传说');
  assert.equal(result.rows[2].quality, null);
});

test('skin ownership sums distinct inventory stacks, retains temporary and upgrade states, treats malformed counts as unknown', () => {
  const entry = { ID: 1, Count: 2, IsUpgrade: 0, IsForever: true };
  assert.deepEqual(readInventory([entry, entry, { ID: 2, Count: 1, IsUpgrade: 1, IsForever: false }]), { count: 3, owned: true, upgrade: true, temporary: true });
  assert.equal(readInventory([{ Count: 0 }]).owned, false);
  assert.equal(readInventory([{ Count: 1 }]).upgrade, null);
  assert.equal(readInventory([{ Count: 1 }, { Count: -1 }]).owned, null);
  assert.equal(readInventory(undefined).owned, null);
  assert.equal(readInventory([]).owned, false);
});

test('skin filters preserve unknown rows and quantity summary rather than treating errors as unowned', () => {
  const rows = collectSkins(readCatalogue(config).rows, id => {
    if (id === 10101) return [{ Count: 2, IsUpgrade: 1 }];
    if (id === 10301) throw Error('inventory unavailable');
    return [];
  });
  assert.deepEqual(summarizeSkins(rows), { total: 3, owned: 1, missing: 1, unknown: 1, quantity: 2, upgraded: 1 });
  assert.deepEqual(filterSkins(rows, { ownership: 'missing' }).map(row => row.skinId), [10201]);
  assert.equal(filterSkins(rows, { query: '千里', quality: '3' }).length, 1);
  assert.equal(filterSkins(rows, { ownership: 'unknown' })[0].skinId, 10301);
  assert.equal(filterSkins(rows, { sort: 'quality' })[0].skinId, 10101);
});

test('skin runtime resolves existing event callers and never calls singleton factories/getters', () => {
  const h = harness();
  let factories = 0;
  class Trap { static get instance() { factories++; throw Error('instantiate'); } static I() { factories++; } }
  h.game.getClass = () => Trap;
  try {
    assert.equal(resolveSkinRuntime(h.game).ready, true);
    assert.equal(factories, 0);
    h.source.goods.selfBagFinished = false;
    assert.match(resolveSkinRuntime(h.game).message, /尚未加载完成/);
    h.source.self = null;
    assert.equal(resolveSkinRuntime(h.game).accountId, null);
  } finally { h.close(); }
});

test('skin collection does not read incomplete bags or publish a false zero-owned result', async () => {
  const h = harness();
  try {
    const collection = createSkinCollection(h.ctx);
    h.source.goods.selfBagFinished = false;
    await collection.refresh();
    assert.equal(collection.getSnapshot().status, 'waiting');
    assert.equal(h.source.reads, 0);
    assert.deepEqual(collection.getSnapshot().rows, []);
    h.source.goods.selfBagFinished = true;
    await collection.refresh();
    assert.equal(collection.getSnapshot().status, 'ready');
    assert.equal(collection.getSnapshot().rows[0].count, 3);
    h.source.self = { ClientId: 2002 };
    collection.checkIdentity();
    assert.deepEqual(collection.getSnapshot().rows, []);
    assert.equal(collection.getSnapshot().accountId, '2002');
  } finally { h.close(); }
});

test('skin late config response cannot publish prior-account inventory or act after uninstall', async () => {
  const h = harness();
  let finish;
  h.source.config = null;
  h.game.loadConfigData = () => new Promise(resolve => { finish = resolve; });
  try {
    const collection = createSkinCollection(h.ctx), pending = collection.refresh();
    h.source.self = { ClientId: 2002 };
    finish(config); await pending;
    assert.equal(collection.getSnapshot().status, 'waiting');
    assert.equal(h.source.reads, 0);
    const second = collection.refresh();
    h.scope.dispose(); finish(config); await second;
    assert.equal(collection.getSnapshot().status, 'stopped');
    assert.equal(h.source.reads, 0);
  } finally { h.close(); }
});

test('skin config failure is shown without stale totals and repeated refresh recovers', async () => {
  const h = harness();
  try {
    const collection = createSkinCollection(h.ctx);
    await collection.refresh();
    h.source.config = null;
    h.game.loadConfigData = async () => { throw Error('配置格式错误'); };
    await collection.refresh();
    assert.equal(collection.getSnapshot().status, 'error');
    assert.deepEqual(collection.getSnapshot().rows, []);
    h.source.config = config;
    await collection.refresh();
    assert.equal(collection.getSnapshot().rows.length, 3);
  } finally { h.close(); }
});

test('skin tools panel has independent persisted switches and does not read inventory on mount', () => {
  const h = harness();
  try {
    skins.activate(h.ctx);
    assert.deepEqual(skins.manifest.categories, ['tools']);
    const switches = () => [...h.dom.window.document.querySelectorAll('[role=switch]')];
    h.render();
    assert.deepEqual(switches().map(input => input.checked), [true, true, true, true, false, false, false, false, false, true]);
    const show = switches()[3];
    assert.equal(show.labels[0].textContent, '本地三国秀');
    show.click();
    assert.equal(h.settings.get('localShow'), false);
    show.click();
    assert.equal(h.settings.get('localShow'), true);
    show.click();
    assert.equal(h.settings.get('localShow'), false);
    const [otherPlayers, crossServer, optimize] = switches().slice(-3);
    otherPlayers.click();
    assert.match(otherPlayers.getAttribute('aria-description'), /武将框/);
    assert.equal(h.dom.window.document.querySelector('.skin-local-picker'), null);
    assert.equal(h.dom.window.document.querySelector('select'), null);
    crossServer.click();
    assert.equal(h.dom.window.document.querySelectorAll('.skin-local-picker select').length, 1);
    assert.match(h.dom.window.document.querySelector('.skin-local-picker').textContent, /导入自定义图片.*恢复原皮肤/);
    assert.doesNotMatch(h.dom.window.document.querySelector('.skin-local-picker').textContent, /选择皮肤|本地使用/);
    crossServer.click();
    assert.equal(h.dom.window.document.querySelector('.skin-local-picker'), null);
    otherPlayers.click();
    const fifthGrade = switches().find(input => input.labels[0].textContent === '本地解锁五阶特效');
    fifthGrade.click();
    assert.equal(h.settings.get('unlockFifthGradeEffects'), true);
    assert.equal(h.settings.get('unlockSkin', false), false);
    assert.equal(optimize.disabled, false);
    assert.equal(optimize.labels[0].textContent, '皮肤显示优化');
    crossServer.click();
    assert.equal(optimize.disabled, false);
    optimize.click();
    crossServer.click();
    crossServer.click();
    assert.deepEqual([optimize.disabled, optimize.checked, h.settings.get('yjcmDynamicOptimization')], [false, false, false]);
    switches()[1].click();
    switches()[0].click();
    assert.deepEqual(switches().slice(0, 3).map(input => [input.checked, input.disabled]), [[false, false], [false, true], [true, true]]);
    h.unmount(); h.render();
    assert.equal(switches().find(input => input.labels[0].textContent === '本地解锁五阶特效').checked, true);
    switches()[0].click();
    assert.deepEqual(switches().slice(0, 3).map(input => input.checked), [true, false, true]);
    assert.equal(h.source.loads, 0);
    assert.equal(h.source.reads, 0);
    h.scope.dispose();
  } finally { h.close(); }
});

test('visual reads preserve native writes through nested projections and exceptions', async () => {
  const { withVisualValues } = await import('../src/plugins/skins/local-presentation.js');
  const calls = [];
  const proto = { get grade() { return this.actual; }, set grade(value) { calls.push(this.grade); this.actual = value; }, other: 1 };
  const owner = Object.assign(Object.create(proto), { actual: 1, own: 3 });
  const draw = play => withVisualValues([[owner, { grade: 4, other: 4, own: 4 }]], play);
  assert.throws(() => draw(() => draw(() => {
    assert.equal(owner.grade, 4);
    owner.grade = 2; owner.other = 6; owner.own = 7;
    throw Error('renderer');
  })), /renderer/);
  assert.deepEqual(calls, [1]);
  assert.equal(Object.hasOwn(owner, 'grade'), false);
  assert.equal(owner.grade, 2);
  assert.equal(owner.other, 6);
  assert.equal(owner.own, 7);
  assert.equal(proto.other, 1);
});

test('a suppressed skin loader completion retires only its own effect after a same-seat handoff', async t => {
  const { bindSkinPresentation } = await import('../src/plugins/skins/local-presentation.js');
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const seat = { SkinID: 1, MaxSkinVO: { skinID: 1 } };
  const effect = { visible: true, destroy() { this.destroyed = true; } };
  const ui = { seat, skinRoundEffect: effect, skinTexture: {}, addGameSceneEffect() { assert.fail('suppressed entrance'); },
    clearSkinRoundEffect() { this.spSkinRoundEffect.destroy(); this.skinRoundEffect = null; } };
  bindSkinPresentation(scope, ui, seat, () => [], () => [{ target: { seat, general: {} } }], {});
  ui.addGameSceneEffect(effect);
  const next = { destroy() { this.destroyed = true; } };
  ui.spSkinRoundEffect = next;
  const newTexture = ui.skinTexture = {};
  await Promise.resolve();
  assert.equal(effect.destroyed, true);
  assert.equal(ui.skinRoundEffect, null);
  assert.equal(next.destroyed, undefined);
  assert.equal(ui.skinTexture, newTexture);
});

function shanheSeat(t) {
  const h = harness();
  t.after(() => h.close());
  const general = { SkinId: 10101, Gradation: 1 };
  const listeners = new Map();
  const seat = { Index: 0, General: general, GeneralId: 101, IsSelf: true, IsFull: true, PlayerInfo: h.source.self,
    Gradation: 1, IsLegalOperable: true,
    on(type, caller, fn) { listeners.set(type, fn); },
    off(type) { listeners.delete(type); } };
  const avatar = { generalCard: general, skinTex: { visible: true }, width: 146, height: 172,
    skinItemID: general.SkinId, SetSkin(id) { this.skinItemID = id; } };
  const ui = { seat, seatAvatar: avatar, cardContainer: { cardUis: [{}] }, PlayDebutEffect() { return 'native'; } };
  const scene = { SceneName: 'RogueLikeGameScene', initialized: true, gameManager: { GameStartPlay: false }, SelfSeatUi: ui };
  Object.assign(h.game, { getSeatUIs: () => [ui], getSelfSeatUI: () => ui, getScene: () => scene, isInGame: () => true });
  h.source.skin.GetOnlineSKinList = () => [{ skinID: 10102, skinname: '本地皮肤' }];
  return { ...h, scene, ui, avatar, seat, listeners };
}

test('原版截图保留连续换肤前的立绘，渲染失败也还原本地动态和将阶', t => {
  const h = shanheSeat(t), { ui, avatar, seat } = h;
  h.scene.gameManager.GameStartPlay = true;
  const hooks = [], calls = [], original = { url: 'native.png' }, custom = { url: 'local.png' };
  h.ctx.ui.onOriginalScreenshot = hook => hooks.push(hook);
  h.settings.set('unlockSkin', true);
  h.settings.set('unlockFifthGradeEffects', true);
  ui.bg = { texture: 'native' };
  ui.General_GradationChanged = function () {
    this.bg.texture = this.seat.Gradation === 4 ? 'gold' : 'native';
    this.bgCover ??= { visible: false };
    this.bgCover.visible = this.seat.Gradation === 4;
  };
  Object.assign(avatar.skinTex, { x: 12, texture: original });
  avatar.SetSkin = function (id) {
    calls.push(id);
    this.skinItemID = id;
    this.skinBigSps = { visible: true };
    this.skinTex.x = 2;
    this.skinTex.texture = custom;
  };
  const local = createLocalSkins(h.ctx);
  local.selectNative(101, { id: 10102, owned: false });
  local.selectNative(101, { id: 10103, owned: false });
  const stage = { width: 50, height: 40, drawToCanvas() {
    assert.equal(avatar.skinTex.texture, original);
    assert.equal(avatar.skinTex.x, 12);
    assert.equal(avatar.skinBigSps.visible, false);
    assert.equal(ui.bg.texture, 'native');
    assert.equal(ui.bgCover.visible, false);
    assert.equal(seat.General.SkinId, 10101);
    throw new Error('模拟渲染失败');
  } };
  const win = { Laya: { stage }, document: { createElement: () => ({ getContext: () => ({}) }) } };
  const capture = () => captureNative(win, {}, true, tx => hooks.forEach(hook => hook(tx)));
  const verify = () => {
    assert.equal(avatar.skinTex.texture, custom);
    assert.equal(avatar.skinTex.x, 2);
    assert.equal(avatar.skinBigSps.visible, true);
    assert.equal(ui.bg.texture, 'gold');
    assert.equal(ui.bgCover.visible, true);
    assert.deepEqual(calls, [10102, 10103]);
    assert.equal(h.settings.get('localSkin.1001.101').id, 10103);
  };
  assert.throws(capture, /模拟渲染失败/);
  verify();
  original.destroyed = true;
  assert.throws(capture, /原版武将立绘未就绪/);
  verify();
});

test('重叠的立绘、预览和加载遮罩只恢复原先可见的游戏图层', () => {
  const skinTex = { visible: false }, skeleton = { visible: false }, overlay = { name: 'sgs-local-skin-portrait', visible: true };
  hiddenPortraitLayers.set(skinTex, { count: 3, visible: true });
  hiddenPortraitLayers.set(skeleton, { count: 2, visible: false });
  const release = hideNativeOverlays({ _children: [overlay] }, tx => revealNativePortrait(tx, { skinTex, skeleton }));
  assert.deepEqual([skinTex.visible, skeleton.visible, overlay.visible], [true, false, false]);
  release();
  assert.deepEqual([skinTex.visible, skeleton.visible, overlay.visible], [false, false, true]);
  assert.equal(hiddenPortraitLayers.get(skinTex).count, 3);
});

test('Shanhe waits for game start even when the hand and seat exist before the first render', t => {
  const h = shanheSeat(t);
  h.settings.set('unlockSkin', true);
  h.settings.set('unlockFifthGradeEffects', true);
  h.settings.set('localSkin.1001.101', { kind: 'native', id: 10102 });
  const seenDuringPaint = [];
  const stage = { render() { seenDuringPaint.push(h.avatar.skinItemID); return 'painted'; } };
  h.ctx.window.Laya = { stage };
  const local = createLocalSkins(h.ctx);
  assert.equal(stage.render(), 'painted');
  assert.equal(h.avatar.skinItemID, 10101);
  assert.equal(h.listeners.size, 0);
  h.scene.gameManager.GameStartPlay = true;
  stage.render();
  assert.equal(h.avatar.skinItemID, 10102);
  assert.deepEqual(seenDuringPaint, [10101, 10101]);
  assert.ok(h.listeners.has('GENERAL_GRADATION_CHANGED'));
  h.scene.gameManager.GameStartPlay = false;
  local.refresh();
  assert.equal(h.listeners.size, 0);
});

test('remembered skin waits for chapter data, avatar and manager on a reused Shanhe scene', t => {
  const h = shanheSeat(t);
  Object.assign(h.scene, { gameManager: null, waitFightId: true });
  h.settings.set('unlockSkin', true);
  h.settings.set('localSkin.1001.101', { kind: 'native', id: 10102 });
  const local = createLocalSkins(h.ctx);
  h.scene.gameManager = { GameStartPlay: true };
  local.refresh();
  assert.equal(h.avatar.skinItemID, 10101);
  h.scene.waitFightId = false;
  h.ui.seatAvatar = null;
  local.refresh();
  h.ui.seatAvatar = h.avatar;
  h.scene.gameManager = null;
  local.refresh();
  assert.equal(h.avatar.skinItemID, 10101);
  h.scene.gameManager = { GameStartPlay: true };
  local.refresh();
  assert.equal(h.avatar.skinItemID, 10102);
});

test('a dead idle layer cannot trigger a new SetSkin every refresh, and a later live layer is tracked', t => {
  const h = shanheSeat(t);
  h.scene.gameManager.GameStartPlay = true;
  h.settings.set('unlockSkin', true);
  h.settings.set('unlockDynamic', true);
  h.source.skin.GetOnlineSKinList = () => [{ skinID: 10102, skinname: 'test', SeatAnimateUrl: 'seat.sk' }];
  const local = createLocalSkins(h.ctx);
  const [target] = local.refresh();
  let draws = 0;
  h.avatar.SetSkin = function (id) {
    this.skinItemID = id;
    this.skeleton = { destroyed: true };
    draws++;
  };
  local.select(target, 10102);
  local.refresh(); local.refresh();
  assert.equal(draws, 1);
  h.avatar.skeleton = { destroyed: false };
  local.refresh();
  h.avatar.skeleton.destroyed = true;
  local.refresh(); local.refresh();
  assert.equal(draws, 2);
});

test('nested SetSkin refresh preserves a native avatar rebind', t => {
  const h = shanheSeat(t);
  h.settings.set('unlockSkin', true);
  h.settings.set('localSkin.1001.101', { kind: 'native', id: 10102 });
  const local = createLocalSkins(h.ctx), replacement = { SkinId: 303, Gradation: 0 };
  const draws = [];
  h.avatar.SetSkin = function (id) {
    draws.push(id);
    this.skinItemID = id;
    this.generalCard = h.seat.General = replacement;
    h.seat.GeneralId = 303;
    local.refresh();
  };
  h.scene.gameManager.GameStartPlay = true;
  local.refresh();
  assert.deepEqual(draws, [10102]);
  assert.equal(h.avatar.generalCard, replacement);
  assert.equal(h.seat.General, replacement);
});

test('Shanhe starts loading a saved cross-server portrait during the mulligan once the fight and avatar are ready', async t => {
  const h = shanheSeat(t);
  h.scene.waitFightId = true;
  h.settings.set('crossServer', true);
  h.settings.set('localSkin.1001.101', { kind: 'cross', id: 101801, general: '界夏侯惇' });
  let loads = 0;
  h.game.loadConfigData = name => {
    if (name !== 'yjcm-skins') return Promise.resolve(null);
    loads++;
    return new Promise(() => {});
  };
  const native = h.avatar.SetSkin;
  const local = createLocalSkins(h.ctx);
  async function tick() {
    assert.deepEqual(local.refresh(), [], 'the pre-turn portrait does not activate the battle controls');
    await new Promise(setImmediate);
  }
  await tick();
  h.scene.gameManager.ChooseGeneralComplete = true;
  await tick();
  assert.equal(loads, 0, 'a retained seat must still wait for the current fight');
  h.scene.waitFightId = false;
  h.avatar.generalCard = {};
  await tick();
  assert.equal(loads, 0, 'the avatar must belong to the confirmed general');
  h.avatar.generalCard = h.seat.General;
  await tick();
  await tick();
  assert.equal(loads, 1, 'load the saved art once before GameStartPlay');
  assert.equal(h.scene.gameManager.GameStartPlay, false);
  assert.equal(h.avatar.skinTex.visible, true);
  assert.equal(h.avatar.SetSkin, native);
  assert.equal(h.listeners.size, 0);
});

test('a retired deputy grade getter cannot interrupt a native stack animation or skill event', t => {
  const h = shanheSeat(t);
  h.scene.gameManager.GameStartPlay = true;
  h.settings.set('unlockFifthGradeEffects', true);
  const seen = [];
  h.scene.stackCardContainer = { AddCard(...args) { seen.push(args[4]); return 11; } };
  h.ui.playGeneralSkillEffect = (skill, show) => { seen.push(show); return 12; };
  createLocalSkins(h.ctx);
  Object.defineProperty(h.seat, 'General2', { get() { throw Error('retired deputy'); } });
  const skill = {};
  assert.equal(h.scene.stackCardContainer.AddCard(0, 0, 0, 0, h.seat), 11);
  assert.equal(h.ui.playGeneralSkillEffect(skill, false, { Skill: skill }), 12);
  assert.deepEqual(seen, [h.seat, false]);
});

test('five-star frames, lines and stack effects can render from immutable grades without exposing them to nested game logic', t => {
  const h = shanheSeat(t), { seat, ui, scene } = h;
  scene.gameManager.GameStartPlay = true;
  Object.defineProperty(seat, 'Gradation', { value: 1, writable: false, configurable: false });
  Object.freeze(seat.General);
  h.settings.set('unlockFifthGradeEffects', true);
  const seen = [], real = () => [ui.seat === seat, ui.seat.Gradation, seat.General.Gradation];
  ui.General_GradationChanged = function () {
    seen.push(['frame', this.seat.Gradation, this.seat.General.Gradation, ...real()]);
    this.frameTexture = this.seat.Gradation;
  };
  scene.directionLineContainer = { Show(caster) { seen.push(['line', caster.Seat.Gradation, ...real()]); } };
  const discard = { PlaySkillEffect(_skill, caster) { seen.push(['card', caster.Gradation, ...real()]); } };
  const originalEffect = discard.PlaySkillEffect, nativeError = Error('native error');
  const stack = scene.stackCardContainer = {
    getNewCardUi: () => discard,
    AddCard(_card, _pos, _time, _label, caster) {
      const borrowed = this.getNewCardUi();
      seen.push(['judge', caster === seat, caster.Gradation]);
      borrowed.PlaySkillEffect(null, caster);
      throw nativeError;
    },
  };
  const originalBorrow = stack.getNewCardUi, local = createLocalSkins(h.ctx);
  scene.directionLineContainer.Show({ Seat: seat });
  assert.throws(() => stack.AddCard(null, null, 0, '', seat), e => e === nativeError);
  assert.equal(stack.getNewCardUi, originalBorrow);
  assert.equal(discard.PlaySkillEffect, originalEffect);
  assert.equal(ui.frameTexture, 4);
  assert.deepEqual(seen, [
    ['frame', 4, 4, true, 1, 1], ['line', 4, true, 1, 1], ['judge', true, 1], ['card', 4, true, 1, 1],
  ]);
  h.settings.set('unlockFifthGradeEffects', false);
  local.refresh();
  assert.equal(ui.frameTexture, 1);
});

test('a queued hand flash cannot follow a reused card model, a closed switch or an invalid native rollover', async t => {
  const h = shanheSeat(t), { seat, ui } = h;
  h.scene.gameManager.GameStartPlay = true;
  h.settings.set('unlockFifthGradeEffects', true);
  let notify, plays = 0;
  const card = { Activated: true, RollOvered: true, Card: {}, on(_, __, fn) { notify = fn; }, off() {},
    PlayOverEffect() { plays++; } };
  Object.assign(ui.cardContainer, { seat, areChoosingCard: true, cardUis: [card] });
  const local = createLocalSkins(h.ctx), hover = () => notify({ CardUi: card });
  hover(); card.Card = {}; await Promise.resolve();
  hover(); card.RollOvered = false; await Promise.resolve();
  card.RollOvered = true; hover(); ui.cardContainer.dragIng = true; await Promise.resolve();
  ui.cardContainer.dragIng = false; hover(); hover(); await Promise.resolve();
  assert.equal(plays, 1);
  hover(); h.settings.set('unlockFifthGradeEffects', false); local.refresh(); await Promise.resolve();
  assert.equal(plays, 1);
});

test('native rank recovery preserves a real reply, waits for an outstanding query, and retries only once per seat', () => {
  let time = 0, sends = 0;
  const self = { ClientId: 1001 }, ctx = { game: { getSelf: () => self, getClass: () => ({}) } };
  const check = createNativeGradeRecovery(ctx, () => time);
  const scene = {}, seat = { grade: -1, set Grade(rank) { this.grade = rank; }, IsSelf: true, IsLegalOperable: true,
    General: {}, GeneralId: 9, PlayerInfo: self, ReqGeneralGradation(id) {
      assert.equal(id, 9); assert.equal(this.grade, -2); this.grade = -1; sends++;
    } };
  const ui = { seat }, tick = () => check(scene, ui);
  for (const received of [0, 3, 4, 5]) {
    seat.grade = -1; tick(); time += 4999; tick();
    seat.grade = received; time += 10; tick();
    assert.equal(seat.grade, received);
  }
  assert.equal(sends, 0);
  seat.grade = -1; tick(); time += 5000; tick(); assert.equal(sends, 1);
  check(scene, null); time += 30000; tick(); tick(); assert.equal(sends, 1);
  seat.grade = 3; tick(); seat.grade = -1; seat.PlayerInfo = null; tick();
  seat.PlayerInfo = self; tick(); assert.equal(sends, 2);
  seat.grade = 4; tick(); assert.equal(sends, 2);
});

test('unresolved native grades on a viewer, replay, foreign player, hidden general or custom challenge do not cause a request', () => {
  let time = 0, replay = false;
  const self = { ClientId: 9 }, context = {}, other = { ClientId: 9 };
  const check = createNativeGradeRecovery({ game: { getClass: () => context, getSelf: () => self, isReplay: () => replay } }, () => time);
  const scene = {}, seat = { grade: -1, set Grade(_) { assert.fail('query must not be rearmed'); },
    IsSelf: true, IsLegalOperable: true, General: {}, GeneralId: 10, PlayerInfo: self,
    IsFaceUp() { return this.face; }, face: true, ReqGeneralGradation() { assert.fail('request'); } };
  for (const patch of [{ viewer: true }, { replay: true }, { owner: other }, { face: false }, { personal: true }, { own: false }]) {
    scene.IsViewer = !!patch.viewer; replay = !!patch.replay; context.IsPersonalChallenge = !!patch.personal;
    seat.face = patch.face ?? true; seat.PlayerInfo = patch.owner ?? self; seat.IsSelf = patch.own ?? true;
    check(scene, { seat }); time += 6000; check(scene, { seat });
  }
});

test('a local grade redraw or gold animation failure cannot interrupt native seat notifications', t => {
  const h = shanheSeat(t);
  h.scene.gameManager.GameStartPlay = true;
  h.settings.set('unlockFifthGradeEffects', true);
  let paints = 0;
  h.ui.General_GradationChanged = () => { paints++; };
  const local = createLocalSkins(h.ctx);
  assert.equal(paints, 1);
  h.ui.General_GradationChanged = () => { throw new Error('missing grade layer'); };
  h.listeners.get('GENERAL_GRADATION_CHANGED')();
  assert.equal(h.seat.Gradation, 1);
  assert.equal(h.seat.General.Gradation, 1);
  h.ui.General_GradationChanged = () => { paints++; };
  local.refresh();
  assert.equal(paints, 2);
  h.ui.effectSprite = {};
  let destroyed = 0;
  h.ui.playSingleEffect = () => ({ destroy() { destroyed++; } });
  assert.equal(h.ui.PlayDebutEffect(), 'native');
  assert.equal(destroyed, 1);
});

test('OL local editions isolate list, seat, motion, memory and the original even when it is equipped', () => {
  assert.equal(OL_FILES.size, 37);
  assert.equal([...OL_FILES.values()].reduce((sum, file) => sum + file.bytes, 0), 60806750);
  for (const [skinID, generalID, skinname] of [[74002, 740, '水殿香来*曹金玉'], [75201, 752, '浮瓜沉李*界夏侯氏']]) {
    const h = harness();
    try {
      const base = Object.freeze({ skinID, generalID, skinname, SeatAnimateUrl: 'official.sk', SkinSeatUrl: 'seat.png',
        skinlevel1: () => 4, SkinBigUrl: () => 'full.png', DynamicSkinBigSkeletonUrlNew: () => 'official' });
      const row = Object.freeze({ skinBaseVo: base, generalID });
      const rows = olRows([row]), variant = olVariant(base);
      assert.equal(rows.length, 2);
      assert.equal(rows[0], row);
      assert.equal(rows[1].skinBaseVo, variant.vo);
      assert.equal(variant.vo.SkinUrlInWindow, OL_ROOT + skinID + '/static/portrait.png');
      assert.equal(variant.vo.SkinUrlInTip, OL_ROOT + skinID + '/static/seat.png');
      assert.equal(variant.vo.skinname, '未和谐' + skinname);
      assert.equal(variant.vo.SkinBigUrl(), OL_ROOT + skinID + '/static/full.png');
      assert.equal(variant.vo.BaseInfo, null);
      assert.equal(olVariant({ ...base, generalID: 101 }), undefined);
      const general = { SkinId: skinID, CardId: generalID, IsDynamic: false, DySkinType: 1 };
      const seat = { GeneralId: generalID, General: general, IsFull: true, IsSelf: true, Index: 0 };
      const avatar = { generalCard: general, skinItemID: skinID, skinBaseVO: base,
        loadStatic(vo) { this.url = vo.SkinSeatUrl; },
        SetSkin(id) {
          assert.equal(id, skinID);
          this.skinBaseVO = base;
          this.loadStatic(base);
          this.motion = this.generalCard.IsDynamic && this.skinBaseVO.DynamicSkinBigSkeletonUrlNew();
        } };
      const stock = avatar.loadStatic, scene = {}, ui = { seat, seatAvatar: avatar };
      Object.assign(h.game, { getSeatUIs: () => [ui], getSelfSeatUI: () => ui, getScene: () => scene, isInGame: () => true });
      h.source.skin.GetOnlineSKinList = () => [base];
      h.settings.set('unlockSkin', true);
      h.settings.set('unlockDynamic', true);
      const local = createLocalSkins(h.ctx), [target] = local.refresh();
      local.select(target, variant.id);
      assert.equal(avatar.url, OL_ROOT + skinID + '/static/seat.png');
      assert.equal(avatar.skinBaseVO.SkinUrlInWindow, avatar.url);
      assert.equal(avatar.skinBaseVO.SkinUrlInTip, avatar.url);
      assert.equal(avatar.motion, OL_ROOT + skinID + '/dynamic');
      assert.equal(avatar.loadStatic, stock);
      assert.equal(avatar.generalCard, general);
      assert.equal(h.settings.get('localSkin.1001.' + generalID).id, variant.id);
      local.setCardMotion(variant.id, false);
      assert.equal(avatar.motion, false);
      avatar.SetSkin(skinID);
      local.refresh();
      assert.equal(avatar.skinBaseVO.olOriginal, skinID);
      local.clearNative(generalID);
      assert.equal(avatar.skinBaseVO, base);
      assert.equal(avatar.url, 'seat.png');
      assert.equal(base.SkinBigUrl(), 'full.png');
      h.settings.set('unlockDynamic', false);
      local.setCardMotion(variant.id, true);
      local.rememberOl(variant.visual);
      h.game.getScene = () => nextScene;
      const nextScene = {};
      local.refresh();
      assert.equal(avatar.motion, OL_ROOT + skinID + '/dynamic');
      assert.equal(avatar.skinBaseVO.olOriginal, skinID);
    } finally { h.close(); }
  }
});

test('local skin selection and automatic animation are independent and preserve the native seat model', () => {
  const h = harness(), calls = [];
  function seatUI(index, isSelf) {
    const General = { SkinId: 0, IsDynamic: false, DySkinType: 1, CardName: isSelf ? '张辽' : '曹操' };
    return { seat: { Index: index, General, IsSelf: isSelf, IsFull: true, GeneralId: 101,
      SetGeneralSkin() { assert.fail('seat model must be untouched'); } },
    seatAvatar: { generalCard: General, skinItemID: 0, SetSkin(id) {
      calls.push([index, id, this.generalCard.IsDynamic]);
      this.generalCard.JueXingState = 2;
      this.skinItemID = id;
      this.skeleton = this.generalCard.IsDynamic ? {} : null;
    } } };
  }
  const mine = seatUI(0, true), opponent = seatUI(1, false);
  mine.seat.General.SkinId = mine.seatAvatar.skinItemID = 10101;
  opponent.seat.General2Id = 102; opponent.seat.General2 = { CardName: '未亮武将' };
  opponent.seat.IsFaceUp = index => index === 0;
  const scene = {};
  h.game.getSeatUIs = () => [mine, opponent];
  h.game.getSelfSeatUI = () => mine;
  h.game.getScene = () => scene;
  h.game.isInGame = () => true;
  h.source.skin.GetOnlineSKinList = () => [
    { skinID: 10101, skinname: '已有皮肤', SeatAnimateUrl: 'res/owned.sk' },
    { skinID: 10102, skinname: '未有皮肤', SeatAnimateUrl: 'res/unowned.sk' },
  ];
  try {
    const local = createLocalSkins(h.ctx);
    const [self, other] = local.refresh();
    assert.equal(local.refresh().length, 2);
    assert.deepEqual(local.options(self), []);
    h.settings.set('unlockDynamic', true);
    local.refresh(); local.refresh();
    assert.deepEqual(calls, [[0, 10101, true]]);
    assert.equal(h.source.reads, 0);
    local.setCardMotion(10101, false);
    assert.equal(self.avatar.skeleton, null);
    assert.equal(self.general.IsDynamic, false);
    assert.equal(local.cardMotion(10102, false), true);
    h.source.self.ClientId = 1002;
    assert.equal(local.cardMotion(10101, false), true);
    h.source.self.ClientId = 1001;
    assert.equal(local.cardMotion(10101, false), false);
    local.setCardMotion(10101, true);
    assert.ok(self.avatar.skeleton);
    assert.equal(local.has(self), false);
    assert.deepEqual(local.options(self), []);
    assert.throws(() => local.select(self, 10102), /不可用/);
    mine.seatAvatar.SetSkin(10101);
    delete self.general.JueXingState;
    local.refresh();
    assert.deepEqual(calls.slice(-2), [[0, 10101, false], [0, 10101, true]]);
    h.settings.set('unlockSkin', true);
    assert.deepEqual(local.options(self).map(x => [x.id, x.owned]), [[0, true], [10101, true], [10102, false]]);
    h.source.goods.selfBagFinished = false;
    assert.equal(local.options(self)[2].owned, null);
    h.source.goods.selfBagFinished = true;
    assert.equal(local.select(self, 10102).owned, false);
    assert.equal(self.avatar.skinItemID, 10102);
    assert.ok(self.avatar.skeleton);
    local.setCardMotion(10102, false);
    assert.equal(self.avatar.skeleton, null);
    local.setCardMotion(10102, true);
    assert.ok(self.avatar.skeleton);
    assert.equal(self.avatar.generalCard, self.general);
    assert.equal(self.general.IsDynamic, false);
    assert.equal(self.general.SkinId, 10101);
    assert.equal(self.general.JueXingState, undefined);
    assert.equal(other.avatar.skinItemID, 0);
    h.settings.set('unlockDynamic', false); local.refresh();
    assert.equal(self.avatar.skinItemID, 10102);
    assert.equal(self.avatar.skeleton, null);
    h.settings.set('unlockDynamic', true); local.refresh();
    assert.ok(self.avatar.skeleton);
    h.settings.set('unlockSkin', false); local.refresh();
    assert.equal(self.avatar.skinItemID, 10101);
    assert.ok(self.avatar.skeleton);
    mine.seat.General.SkinId = 10102;
    mine.seatAvatar.SetSkin(10102);
    local.refresh();
    assert.deepEqual(calls.slice(-2), [[0, 10102, false], [0, 10102, true]]);
    assert.equal(self.general.IsDynamic, false);
    h.settings.set('otherPlayers', true);
    local.select(other, 10102);
    assert.ok(other.avatar.skeleton);
    other.general.SkinId = 10103; other.avatar.skinItemID = 10103;
    h.scope.dispose();
    assert.deepEqual(calls.slice(-2), [[1, 10102, true], [0, 10102, false]]);
    assert.equal(self.avatar.skeleton, null);
    assert.equal(other.avatar.skinItemID, 10103);
  } finally { h.close(); }
});

test('skin batched collection stops immediately after scope is disposed', async () => {
  const h = harness();
  h.source.config = { root: { manu: { item: Array.from({ length: 500 }, (_, index) => ({ skinID: 50001 + index, name: '皮肤', skinlevel: '0,1' })) } } };
  try {
    const collection = createSkinCollection(h.ctx), pending = collection.refresh();
    assert.equal(h.source.reads, 160);
    h.scope.dispose(); await pending;
    assert.equal(h.source.reads, 160);
    assert.equal(collection.getSnapshot().status, 'stopped');
  } finally { h.close(); }
});

test('local skin forms parse official conditions without relying on the skin ID', () => {
  const data = { skills: indexFormSkills({ GameSpells: { spell: [
    { a: 8001, c: '新觉醒', b: '3,4,5,6,23', m: '8002', o: '觉醒技，然后你获得“<font href=\'8002\'>新所得</font>”。' },
    { a: 8003, c: '合势' }, { a: 8004, c: '引弦' }, { a: 8005, c: '解阵' },
    { a: 8006, c: '授印', b: '3,4,5,6', m: '8002', o: '觉醒技，然后令一名角色获得“<font href=\'8002\'>新所得</font>”。' },
  ] } }) };
  const option = (count, condition) => ({ id: 90001,
    forms: skinFormInfo({ IsManyStateDyskin: true, NewSkinJudge: count, ConMessage: condition }) });
  const native = { id: 0, form: 1 };
  const target = { id: 900, seat: { Hp: 4 }, general: { HasSkill: skill => skill === 8002 } };
  const readForm = (skin, uses, previous) => localSkinForm(skin, native, target, uses, data, previous);
  const wake = option(2, '发动「新觉醒」转换形态');
  assert.equal(readForm(wake), 2);
  assert.equal(localSkinForm(wake, { id: 90001, form: 1, dynamic: true }, target, null, data), 1);
  assert.equal(localSkinForm(wake, { id: 90001, form: 1, dynamic: false }, target, null, data), 2);
  assert.equal(readForm(option(2, '授印')), 1);

  const health = option(3, '小于４血切换形态三');
  assert.equal(readForm(health), 1);
  target.seat.Hp = 3;
  assert.equal(readForm(health), 3);
  target.seat.Hp = 4;
  assert.equal(readForm(health, undefined, 3), 1);
  target.seat.Hp = undefined;
  assert.equal(readForm(health, undefined, 3), 3);

  const used = (...skills) => new Map(skills.map((skill, i) => [skill, { count: 1, order: i + 1 }]));
  const combo = option(3, '发动合势／引弦切二形态<br/>发动合势&amp;引弦切三形态');
  assert.equal(readForm(combo, used(8004)), 2);
  assert.equal(readForm(combo, used(8004, 8003)), 3);
  const ordered = option(3, '发动解阵切第一形态 发动合势切第二形态 发动引弦切第三形态');
  assert.equal(readForm(ordered, used(8003, 8004)), 3);
  assert.equal(readForm(ordered, used(8004, 8003)), 2);
  assert.equal(readForm(ordered, used(8004, 8005)), 1);

  const counted = count => new Map([[8003, { count, order: count }]]);
  const exchange = option(2, '发动合势转换形态');
  assert.equal(readForm(exchange, counted(1)), 2);
  assert.equal(readForm(exchange, counted(2)), 1);
  assert.equal(readForm(option(2, '第３次发动合势切换形态'), counted(2)), 1);
  assert.equal(readForm(option(2, '第３次发动合势切换形态'), counted(4)), 2);
  assert.equal(readForm(option(2, '每三次发动合势切换形态'), counted(6)), 1);

  data.classicRows = [
    { generalID: 900, conType: 2, modeJudge: 1, imageID: 'base', Typenums: '8003,4',
      next_mode: 'changed', ConMessage: '多次发动合势切换形态' },
    { generalID: 900, conType: 2, modeJudge: 2, imageID: 'changed', ConMessage: '多次发动合势切换形态' },
  ];
  const classic = option(2, '多次发动合势转换形态');
  assert.equal(readForm(classic, counted(3)), 1);
  assert.equal(readForm(classic, counted(4)), 2);
  assert.equal(localSkinForm(classic, native, { ...target, id: 901 }, counted(4), data), 1);

  assert.equal(readForm(option(3, '发动合势切第二形态，仅在其他角色回合'), used(8003)), 1);
  assert.equal(readForm(option(2, '发动合势切第三形态'), used(8003)), 1);
  assert.equal(readForm(option(2, '体力值变化'), used(8003)), 1);
  assert.equal(readForm(option(3, '发动合势切第二形态 发动未知技能切第三形态'), used(8003)), 1);
});

test('local skin form applies a confirmed skill after the official spell table finishes loading', async () => {
  const h = harness(), scene = {};
  const general = { CardName: '新武将', SkinId: 0 };
  const seat = { General: general, GeneralId: 900, IsSelf: true, OnChangeOriSkinBySkill() {} };
  const avatar = { generalCard: general, skinItemID: 0, SetSkin(id, _x, _offset, _scale, form) {
    this.skinItemID = id;
    this.form = form;
  } };
  const ui = { seat, seatAvatar: avatar };
  Object.assign(h.game, { getScene: () => scene, getSeatUIs: () => [ui],
    isInGame: () => true, getConfigData: () => null });
  let finish;
  h.game.loadConfigData = key => key === 'cha_spell' ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(null);
  h.source.skin.GetOnlineSKinList = () => [{ skinID: 90001, IsManyStateDyskin: true, NewSkinJudge: 2,
    ConMessage: '每两次发动「新刻·变」切换形态' }];
  h.settings.set('unlockSkin', true);
  try {
    const local = createLocalSkins(h.ctx);
    const [target] = local.refresh();
    local.select(target, 90001);
    seat.OnChangeOriSkinBySkill(900, 8010);
    seat.OnChangeOriSkinBySkill(900, 8010);
    assert.equal(avatar.form, 1);
    await new Promise(resolve => setImmediate(resolve));
    finish({ GameSpells: { spell: [{ a: 8010, c: '新刻·变' }] } });
    await new Promise(resolve => setImmediate(resolve));
    local.refresh();
    assert.equal(avatar.form, 2);
    assert.equal(general.SkinId, 0);
  } finally { h.close(); }
});

test('native three-form rules apply each transition and survive reselecting the skin', () => {
  const h = harness(), scene = {};
  const general = { SkinId: 0 }, seat = { General: general, GeneralId: 900, Hp: 4, IsSelf: true };
  const avatar = { generalCard: general, skinItemID: 0, SetSkin(id, _x, _offset, _scale, form) {
    this.skinItemID = id; this.form = form;
  } };
  const ui = { seat, seatAvatar: avatar };
  Object.assign(h.game, { getScene: () => scene, getSeatUIs: () => [ui], isInGame: () => true });
  h.source.skin.GetOnlineSKinList = () => [{ skinID: 90001, IsManyStateDyskin: true, NewSkinJudge: 3 }];
  h.settings.set('unlockSkin', true);
  try {
    const local = createLocalSkins(h.ctx);
    const [target] = local.refresh();
    const config = { mode: 'custom', rules: [
      { kind: 'hp', compare: 'lte', hp: 3 }, { kind: 'hp', compare: 'lte', hp: 2 }, { kind: 'hp', compare: 'gte', hp: 4 },
    ] };
    local.select(target, 90001, config);
    assert.deepEqual(local.formRule(900, 'native', 90001, 3), config);
    for (let i = 0; i < 2; i++) {
      if (i) local.select(target, 90001);
      for (const [hp, form] of [[4, 1], [3, 2], [2, 3], [4, 1]]) {
        seat.Hp = hp; local.refresh();
        assert.equal(avatar.form, form);
      }
    }
    assert.equal(general.SkinId, 0);
  } finally { h.close(); }
});

test('dual form catalogue resolves abbreviated official condition rows', () => {
  const rules = indexOfficialFormRules({ generalskin: {
    items: { item: [
      { a: 602101, c: '虎啸龙渊*曹纯', ab: 2, ad: '体力值变化' },
      { a: 42604, c: '虎啸龙渊*曹纯', ab: 2, ad: '小于3血切换形态2' },
      { a: 66101, b: 661, ab: 2 },
    ] },
    specialgeneral: [{ generalID: 661, modeJudge: 1, ConMessage: '哀歌觉醒前为1形态 哀歌觉醒后为2形态' }],
  } });
  assert.deepEqual(rules.get(602101).rule, { kind: 'hp', compare: '小于', threshold: 3, form: 2 });
  assert.equal(rules.get(66101).rule.kind, 'awakening');
  assert.deepEqual(skinFormInfo({ IsManyStateDyskin: true, NewSkinJudge: 2, ConMessage: '成略/迁附' }).rule.names, ['成略', '迁附']);
});

test('manual switching starts fresh counters and waits for a new HP threshold entry', () => {
  const target = { seat: { Hp: 3 } }, skillCounts = new Map([[81, 5]]);
  const config = normalizeFormRule({ mode: 'custom', rules: [
    { kind: 'every', times: 2, skills: [81] }, { kind: 'hp', compare: 'gte', hp: 3 },
  ] });
  const progress = createFormProgress({ config, target,
    getSkillCount: id => skillCounts.get(id) ?? 0, getCardSkillIds: () => new Set([81]) });
  const use = skill => {
    skillCounts.set(skill, (skillCounts.get(skill) ?? 0) + 1);
    return progress.update({ skill });
  };
  assert.equal(use(81), 1);
  assert.equal(progress.advance(), 2);
  assert.equal(progress.update(), 2, 'a threshold already satisfied at the manual switch does not fire');
  target.seat.Hp = 2;
  assert.equal(progress.update(), 2);
  target.seat.Hp = 3;
  assert.equal(progress.update(), 1);
  assert.equal(use(82), 1);
  assert.equal(use(81), 1);
  assert.equal(use(81), 2);
});

test('a branching form graph migrates only the same legacy edges and keeps conversion phase separate', () => {
  const transitions = [{ from: 1, to: 2 }, { from: 1, to: 3 }];
  const legacy = { mode: 'custom', rules: [
    { kind: 'conversion', from: 'yang', skill: 81 },
    { kind: 'every', times: 2, skills: [82] },
    { kind: 'hp', compare: 'gte', hp: 3 },
  ] };
  const converted = normalizeFormRule(legacy, 3, transitions);
  assert.deepEqual(converted, { mode: 'custom', rules: [
    { from: 1, to: 2, kind: 'conversion', phase: 'yang', skill: 81 },
    { from: 1, to: 3, kind: 'none' },
  ] });
  assert.deepEqual(normalizeFormRule(converted, 3, [...transitions].reverse()).rules, [...converted.rules].reverse());
  assert.equal(normalizeFormRule(converted, 3), null);
  assert.equal(normalizeFormRule({ mode: 'custom', rules: [
    { from: 1, to: 3, kind: 'conversion', phase: 'invalid', skill: 81 },
  ] }, 3, transitions), null);

  const nativeSkill = { IsSwitchSkill: true, switchValue: 1, IsSecondState: false };
  const target = { general: { GetSkill: id => id === 81 ? nativeSkill : null } };
  const progress = createFormProgress({ count: 3, transitions, config: converted, target,
    getConversionSkillIds: () => new Set([81]) });
  assert.equal(progress.update({ conversion: { id: 81, skill: nativeSkill, phase: 'yin' } }), 2);
  assert.deepEqual(progress.destinations(), [1, 3]);
  assert.equal(progress.update({ conversion: { id: 81, skill: nativeSkill, phase: 'yang' } }), 2);
});

test('branch rules stop at terminal forms and manual switching can leave them', () => {
  const transitions = [{ from: 1, to: 2 }, { from: 1, to: 3 }];
  const target = { seat: { Hp: 3 } };
  let uses = 7;
  const config = { mode: 'custom', rules: [
    { from: 1, to: 3, kind: 'every', times: 2, skills: [81] },
    { from: 1, to: 2, kind: 'hp', compare: 'lte', hp: 2 },
  ] };
  const create = options => createFormProgress({ count: 3, transitions, config, target,
    getSkillCount: () => uses, getCardSkillIds: () => new Set([81]), ...options });
  const progress = create();
  assert.deepEqual(progress.destinations(), [2, 3]);
  assert.equal(progress.advance(), 1, 'a branch needs an explicit destination');
  assert.equal(progress.advance(4), 1);
  uses++;
  assert.equal(progress.update({ skill: 81 }), 1, 'counts start from the entry into the source form');
  uses++;
  assert.equal(progress.update({ skill: 81 }), 3);
  assert.equal(progress.update({ skill: 81 }), 3, 'there is no automatic exit from the third form');
  assert.deepEqual(progress.destinations(), [1, 2]);
  assert.equal(progress.advance(1), 1);
  assert.equal(progress.update({ skill: 81 }), 1, 'manual return starts a new entry count');
  uses++;
  assert.equal(progress.update({ skill: 81 }), 1);
  uses++;
  assert.equal(progress.update({ skill: 81 }), 3);

  const hpPath = create();
  target.seat.Hp = 2;
  assert.equal(hpPath.update(), 2);
  assert.equal(hpPath.advance(3), 3);
  assert.equal(create().advance(3), 3, 'manual selection can take the second branch directly');
  const unknown = create({ transitions: [] });
  assert.deepEqual(unknown.destinations(), [2, 3]);
  assert.equal(unknown.advance(), 1);
  assert.equal(unknown.update({ initial: true }), 1);
});

test('a complex form graph uses the first matching route and keeps other directed edges independent', () => {
  const transitions = [{ from: 1, to: 3 }, { from: 1, to: 2 }, { from: 3, to: 4 }, { from: 4, to: 1 }];
  const target = { seat: { Hp: 3 } };
  const config = { mode: 'custom', rules: [
    { from: 1, to: 2, kind: 'hp', compare: 'lte', hp: 2 },
    { from: 1, to: 3, kind: 'hp', compare: 'lte', hp: 2 },
    { from: 3, to: 4, kind: 'hp', compare: 'lte', hp: 2 },
  ] };
  const progress = createFormProgress({ count: 4, transitions, config, target });
  target.seat.Hp = 2;
  assert.equal(progress.update(), 3, 'simultaneous conditions use the graph order');
  assert.equal(progress.update(), 3, 'entry resets the new form’s HP threshold baseline');
  target.seat.Hp = 3;
  progress.update();
  target.seat.Hp = 2;
  assert.equal(progress.update(), 4);
  assert.equal(progress.advance(1), 1);
  assert.equal(progress.update(), 1, 'a manual return rebases both outgoing conditions');
});

test('mobile custom form rules support six directional pairs and preserve disabled conditions', () => {
  const customTransitions = true;
  const transitions = [{ from: 1, to: 2 }, { from: 1, to: 3 }];
  const rules = [
    { from: 1, to: 2, kind: 'none' },
    { from: 1, to: 3, kind: 'hp', compare: 'lte', hp: 2, enabled: false },
    { from: 2, to: 1, kind: 'none' },
    { from: 2, to: 3, kind: 'hp', compare: 'lte', hp: 2 },
    { from: 3, to: 1, kind: 'none' },
    { from: 3, to: 2, kind: 'conversion', phase: 'yang', skill: 81, enabled: false },
  ];
  const config = { mode: 'custom', rules };
  assert.deepEqual(normalizeFormRule(config, 3, transitions, { customTransitions }), config);
  const target = { seat: { Hp: 4 } };
  const progress = createFormProgress({ count: 3, transitions, customTransitions, config, target });
  assert.deepEqual(progress.destinations(), [2, 3]);
  assert.equal(progress.hasConversion, false);
  target.seat.Hp = 2;
  assert.equal(progress.update(), 1, 'disabled HP condition cannot advance the current form');
  assert.equal(progress.advance(3), 3, 'a disabled automatic rule does not block manual selection');
  assert.equal(progress.advance(1), 1);
  assert.equal(progress.advance(2), 2);
  assert.deepEqual(progress.destinations(), [1, 3]);
  target.seat.Hp = 3;
  progress.update();
  target.seat.Hp = 2;
  assert.equal(progress.update(), 3);
  assert.equal(progress.advance(1), 1);
});

test('mobile form rule validation protects the route limit, defaults and existing settings', () => {
  const customTransitions = true;
  const opts = { customTransitions };
  const transitions = [{ from: 1, to: 2 }, { from: 1, to: 3 }];
  const makeConfig = rules => ({ mode: 'custom', rules });
  const rule = (from, to) => ({ from, to, kind: 'none' });
  const six = [rule(1, 2), rule(1, 4), rule(2, 1), rule(2, 3), rule(3, 4), rule(4, 2)];
  assert.deepEqual(normalizeFormRule(makeConfig(six), 4, [], opts).rules, six);
  assert.equal(normalizeFormRule(makeConfig([...six, rule(4, 3)]), 4, [], opts), null);
  assert.equal(normalizeFormRule(makeConfig([rule(2, 2)]), 4, [], opts), null);
  assert.equal(normalizeFormRule(makeConfig([rule(1, 5)]), 4, [], opts), null);
  assert.equal(normalizeFormRule(makeConfig([rule(1, 2), rule(1, 2)]), 4, [], opts), null);
  const legacy = makeConfig([{ kind: 'every', skills: [81], times: 2 }, { kind: 'none' }, { kind: 'none' }]);
  assert.deepEqual(normalizeFormRule(legacy, 3, transitions, opts).rules, [
    { from: 1, to: 2, kind: 'every', skills: [81], times: 2 }, rule(1, 3),
  ]);
  const manual = createFormProgress({ count: 3, transitions, customTransitions, config: { mode: 'manual' } });
  assert.deepEqual(manual.destinations(), [2, 3]);
  manual.advance(2);
  assert.deepEqual(manual.destinations(), [1, 3]);
  const stopped = createFormProgress({ count: 3, transitions, customTransitions, config: makeConfig([]) });
  assert.deepEqual(stopped.destinations(), [2, 3], 'an empty custom graph still allows manual switching');
  const unknown = createFormProgress({ count: 3, customTransitions });
  assert.deepEqual(unknown.destinations(), [2, 3]);
});

test('dual forms count only the selected general card using its printed skills', () => {
  const h = harness(), scene = {};
  const makeSeat = (id, isSelf) => {
    const general = { SkinId: 0 };
    const seat = { General: general, GeneralId: id, IsSelf: isSelf, OnChangeOriSkinBySkill() {} };
    const avatar = { generalCard: general, skinItemID: 0, SetSkin(skin, _x, _offset, _scale, form) {
      this.skinItemID = skin;
      this.form = form;
    } };
    return { seat, seatAvatar: avatar };
  };
  const self = makeSeat(900, true), other = makeSeat(901, false);
  const deputy = makeSeat(902, true);
  Object.assign(self.seat, { General2: deputy.seat.General, General2Id: deputy.seat.GeneralId });
  self.seatAvatarFu = deputy.seatAvatar;
  const configs = {
    character: { GameCharacters: { character: [{ a: 900, j: 81, k: 82, l: 83 }, { a: 901, j: 81, k: 84 }, { a: 902, j: 81 }] } },
    cha_spell: { GameSpells: { spell: [81, 82, 83, 84].map(a => ({ a, c: '技能 ' + a })) } },
  };
  Object.assign(h.game, { getScene: () => scene, getSeatUIs: () => [self, other], isInGame: () => true,
    getConfigData: name => configs[name] });
  h.source.skin.GetOnlineSKinList = () => [{ skinID: 90001, IsManyStateDyskin: true, NewSkinJudge: 2 }];
  h.settings.set('unlockSkin', true);
  h.settings.set('otherPlayers', true);
  try {
    const local = createLocalSkins(h.ctx);
    const [target] = local.refresh();
    local.select(target, 90001, { mode: 'custom', rules: [
      { kind: 'all', skills: [81, 83] }, { kind: 'once', times: 2, skills: [82] },
    ] });
    other.seat.OnChangeOriSkinBySkill(901, 81);
    self.seat.OnChangeOriSkinBySkill(902, 81);
    self.seat.OnChangeOriSkinBySkill(900, 82);
    self.seat.OnChangeOriSkinBySkill(900, 83);
    assert.equal(self.seatAvatar.form, 1);
    self.seat.OnChangeOriSkinBySkill(900, 81);
    assert.equal(self.seatAvatar.form, 2);
    other.seat.OnChangeOriSkinBySkill(901, 82);
    assert.equal(self.seatAvatar.form, 2);
    self.seat.OnChangeOriSkinBySkill(900, 82);
    assert.equal(self.seatAvatar.form, 1);
    assert.equal(self.seat.General.SkinId, 0);
    assert.equal(other.seatAvatar.skinItemID, 0);
    assert.equal(local.formRule(900, 'native', 90001).rules[0].kind, 'all');

    h.settings.set('formRule.1001.900.native.90001', { mode: 'custom', rules: [
      { kind: 'any', skills: [81, 84] }, { kind: 'none' },
    ] });
    local.select(target, 90001);
    self.seat.OnChangeOriSkinBySkill(900, 84);
    self.seat.OnChangeOriSkinBySkill(900, 81);
    assert.equal(self.seatAvatar.form, 1, 'an old direction with a foreign skill stays inactive');
  } finally { h.close(); }
});

test('dual forms follow confirmed Yin and Yang transitions of the card’s derived conversion skill', () => {
  const h = harness(), scene = {};
  const makeSkill = (id, isSwitch = true) => ({
    ID: id, IsSwitchSkill: isSwitch, switchValue: 1, get IsSecondState() { return this.switchValue === 2; },
  });
  const cardSkills = new Map(), foreignSkills = new Map([[84, makeSkill(84)]]);
  const general = { SkinId: 0, GetSkill: id => cardSkills.get(id) };
  const deputy = { SkinId: 0, GetSkill: id => foreignSkills.get(id) };
  const seatState = { StateSkillId: 0, Value: 0 }, listeners = new Map();
  const seat = {
    General: general, GeneralId: 900, General2: deputy, General2Id: 901, IsSelf: true,
    GetSeatState: id => id === 251 ? seatState : null,
    GetGeneralSkill: id => general.GetSkill(id) ?? deputy.GetSkill(id),
    OnChangeOriSkinBySkill() {},
    on(event, _owner, handler) { listeners.set(event, handler); },
    off(event) { listeners.delete(event); },
  };
  const avatar = { generalCard: general, skinItemID: 0, SetSkin(id, _x, _offset, _scale, form) {
    this.skinItemID = id;
    this.form = form;
  } };
  const configs = {
    character: { GameCharacters: { character: [{ a: 900, j: 80 }, { a: 901, j: 84 }] } },
    cha_spell: { GameSpells: { spell: [
      { a: 80, c: '洗墨', b: '3,4,5', m: '81' }, { a: 81, c: '飞白', b: '3,4,5,13' },
      { a: 83, c: '临时获得的转换技', b: '3,13' }, { a: 84, c: '副将转换技', b: '3,13' },
    ] } },
  };
  const ui = { seat, seatAvatar: avatar };
  Object.assign(h.game, { getScene: () => scene, getSeatUIs: () => [ui], isInGame: () => true,
    getConfigData: name => configs[name] });
  h.source.skin.GetOnlineSKinList = () => [{ skinID: 90001, IsManyStateDyskin: true, NewSkinJudge: 2 }];
  h.settings.set('unlockSkin', true);
  const change = (id, value) => {
    seat.GetGeneralSkill(id).switchValue = value;
    Object.assign(seatState, { StateSkillId: id, Value: value });
    listeners.get('UPDATE_SWITCH_SKILL')();
  };
  const rule = (id, from = 'yang') => ({ mode: 'custom', rules: [
    { kind: 'conversion', skill: id, from },
    { kind: 'conversion', skill: id, from: 'yin' },
  ] });
  try {
    const local = createLocalSkins(h.ctx);
    const [target] = local.refresh();
    assert.equal(normalizeFormRule(rule(81, 'other')), null);
    local.select(target, 90001, rule(81));
    cardSkills.set(81, makeSkill(81));
    listeners.get('SKILL_CHANGE')();
    seat.OnChangeOriSkinBySkill(900, 81);
    assert.equal(avatar.form, 1, 'a skill use does not by itself change phase');
    change(84, 2);
    assert.equal(avatar.form, 1);
    change(81, 2);
    assert.equal(avatar.form, 2);
    change(81, 2);
    assert.equal(avatar.form, 2, 'repeated notices do not switch again');
    change(81, 0);
    change(81, 1);
    assert.equal(avatar.form, 2, 'reset and reinitialization are not a Yin-to-Yang transition');
    change(81, 2);
    change(81, 1);
    assert.equal(avatar.form, 1);
    assert.deepEqual(local.formRule(900, 'native', 90001), rule(81));

    // A conversion skill gained from outside the card cannot satisfy an old
    // saved rule, even if the client now lists the skill on the same general.
    cardSkills.set(83, makeSkill(83));
    local.select(target, 90001, rule(83));
    change(83, 2);
    assert.equal(avatar.form, 1);
  } finally { h.close(); }
  assert.equal(listeners.has('UPDATE_SWITCH_SKILL'), false);
  assert.equal(listeners.has('SKILL_CHANGE'), false);
});


test('other seat windows bind the exact revealed general and suppress native submission throughout their lifetime', () => {
  const h = harness(), sent = [], opened = [];
  class Sprite {
    constructor() { this.visible = true; this._children = []; this.events = []; }
    addChild(node) { node.parent = this; this._children.push(node); return node; }
    size(width, height) { Object.assign(this, { width, height }); }
    pos(x, y) { Object.assign(this, { x, y }); }
    on(type, context, fn) { this.events.push({ type, context, fn }); }
    off(type, context, fn) { this.events = this.events.filter(entry => entry.type !== type || entry.context !== context || entry.fn !== fn); }
    event(type, value) { for (const entry of this.events.slice()) if (entry.type === type) entry.fn.call(entry.context, value); }
    removeSelf() {
      const parent = this.parent;
      if (parent) parent._children = parent._children.filter(node => node !== this);
      this.parent = null;
    }
    destroy() { this.removeSelf(); this.destroyed = true; }
  }
  const stage = new Sprite();
  h.dom.window.Laya = { stage, Sprite, Text: Sprite };
  h.ctx.ui.nativeTheme.surface = () => {};
  h.ctx.ui.nativeTheme.palette = { text: '#fff', accent: '#fc0' };
  const stockOver = function () {
    if (!this.seat.IsSelf || this.activated || !h.source.skin.HaveOnlineByGeneralId(101)) return;
    this.skinBtn ??= Object.assign(new Sprite(), { width: 28, height: 22 });
    this.skinBtn.on('click', this, this.onSKinClick);
    this.addDrawChild(this.skinBtn);
  };
  function makeUI(index, self) {
    const seat = { Index: index, GeneralId: 101, IsSelf: self, IsFull: true,
      General: { SkinId: 10101, CardName: '曹操' }, IsFaceUp: () => true, GetStateValue: () => 0 };
    const avatar = general => ({ generalCard: general, skinItemID: general.SkinId, SetSkin(id) { this.skinItemID = id; } });
    const draw = new Sprite();
    const top = { seat, render: draw, visible: true, width: 154, height: 154, isZhu: true,
      get Activated() { return this.activated; }, set Activated(value) { this.activated = value; },
      OnSomeTextureOver: stockOver, OnSomeTextureOut() {}, onSKinClick() { sent.push('seat native'); },
      addDrawChild(node) { draw.addChild(node); }, removeDrawChild(node) { node.destroy(); } };
    top.overMask = { parentContainer: top };
    return { seat, top, draw, otherTopManager: top, seatAvatar: avatar(seat.General), avatar };
  }
  const mine = makeUI(0, true), other = makeUI(2, false), same = makeUI(3, false);
  other.seat.General2 = { SkinId: 0, CardName: '曹操' };
  other.seat.General2Id = 101;
  other.seatAvatarFu = other.avatar(other.seat.General2);
  let revealDeputy = false, scene = {};
  other.seat.IsFaceUp = deputy => deputy === 0 || revealDeputy;
  h.game.getScene = () => scene;
  h.game.getSeatUIs = () => [mine, other, same];
  h.game.getSelfSeatUI = () => mine;
  h.game.isInGame = () => true;
  const catalogue = [{ skinID: 10101, skinname: '已有' }, { skinID: 10102, skinname: '未有' }];
  const character = { GameCharacters: { character: [{ a: 101, b: '曹操' }, { a: 202, b: '曹操', ai: '界' }] } };
  h.game.getConfigData = name => name === 'character' ? character : null;
  h.source.skin.GetOnlineSKinList = id => id === 101 ? catalogue :
    [{ skinID: 20201, generalID: 202, skinname: '同名皮肤' }];
  h.source.skin.HaveOnlineByGeneralId = () => false;
  class NativeWindow extends Sprite {
    constructor() {
      super();
      this._className_ = 'ChangeSkinWindow';
      this.size(550, 360);
      const view = this.selectView = new Sprite();
      view.pannelContent = this.addChild(new Sprite());
      view.pannel = { x: 20, y: 55, width: 510, height: 270 };
      view.itemList = [];
      view.list = [];
      view.closeSelectSure = () => sent.push('server skin');
      view.itemClick = () => { view.clickCheck = true; this.Close(); };
      view.composeSkinClick = () => sent.push('server compose');
      view.updateContent = () => {
        view.itemList = [{ skinID: 0 }, ...view.list].map((entry, index) => {
          const card = Object.assign(new Sprite(), { SkinID: entry.skinID, HasSkin: index < 2, width: 154, height: 182, x: index * 154, y: 0 });
          card.composeBg = new Sprite();
          card.composeBgClick = () => sent.push('server compose footer');
          card.composeBg.on('click', card, card.composeBgClick);
          card.on('click', view, view.itemClick);
          return card;
        });
      };
    }
    enterWindow(id) {
      this.generalID = this.selectView.realGeneralID = Number(id);
      this.selectView.list = catalogue;
      stage.addChild(this);
      this.selectView.updateContent();
    }
    Close() {
      if (this.selectView.clickCheck) this.selectView.closeSelectSure();
      this.removeSelf();
    }
  }
  let next;
  const dispatcher = new Sprite();
  let cached;
  dispatcher._events = { OPEN_WINDOW: { caller: { WindowInstanceDict: { getStringKey: () => cached } } } };
  dispatcher._ = (name, ...args) => {
    opened.push(name);
    const owner = cached = new NativeWindow();
    owner.args = args; owner.isShowWait = true;
    next = () => {
      if (owner.isShowWait) { owner.isShowWait = false; owner.enterWindow(...owner.args); }
      return owner;
    };
  };
  function open(...args) {
    const win = new NativeWindow();
    win.enterWindow(...args);
    return win;
  }
  h.game.getClass = name => name === 'ChangeSkinWindow' ? NativeWindow : null;
  h.game.getDispatcher = () => dispatcher;
  h.settings.set('localSkin.1001.101', { kind: 'native', id: 10102 });
  try {
    const local = createLocalSkins(h.ctx);
    local.nativeVoiceURL = null;
    const check = createMatchSkinSelector(h.ctx, local);
    assert.equal(h.settings.get('otherPlayers', false), false);
    other.draw.lastRolloverTexute = other.top.overMask;
    other.top.OnSomeTextureOver();
    assert.equal(other.draw._children.length, 0);
    h.settings.set('otherPlayers', true);
    check();
    assert.equal(other.draw._children.length, 1);
    revealDeputy = true;
    other.top.OnSomeTextureOver();
    assert.equal(other.draw._children.length, 2);
    const [main, deputy] = other.draw._children;
    assert.ok(main.x + main.width < deputy.x);
    assert.equal(other.top.seat, other.seat);
    assert.equal(other.top.skinBtn, undefined);
    deputy.event('click');
    const own = open(101); // Same general, but the genuine window has no seat token.
    own.selectView.itemList[1].event('click', { currentTarget: own.selectView.itemList[1] });
    assert.deepEqual(sent.splice(0), ['server skin']);
    const win = next();
    const view = win.selectView;
    view.closeSelectSure();
    view.composeSkinClick(view.itemList[2]);
    view.itemList[2].composeBg.event('click');
    assert.equal(view.itemList[2].composeBg.visible, false);
    const borrowed = view.itemList.find(card => card.SkinID === 20201);
    borrowed.event('click', { currentTarget: borrowed });
    assert.equal(other.seatAvatarFu.skinItemID, 20201);
    assert.equal(other.seat.General2.SkinId, 0);
    assert.equal(other.seatAvatar.skinItemID, 10101);
    assert.equal(same.seatAvatar.skinItemID, 10101);
    assert.equal(mine.seatAvatar.skinItemID, 10101);
    assert.deepEqual(h.settings.get('localSkin.1001.101'), { kind: 'native', id: 10102 });
    assert.deepEqual(sent, []);

    main.event('click');
    const classic = next();
    const card = classic.selectView.itemList.find(item => item.SkinID === 0);
    card.event('click', { currentTarget: card });
    assert.equal(other.seatAvatar.skinItemID, 0);
    assert.equal(other.seatAvatarFu.skinItemID, 20201);
    other.draw.lastRolloverTexute = main;
    other.top.Activated = true;
    assert.equal(other.draw._children.length, 0);
    assert.equal(other.draw.lastRolloverTexute, other.top.overMask);
    other.top.Activated = false;
    check();
    assert.equal(other.draw._children.length, 2);
    other.draw._children[0].event('click');
    const pending = next;
    h.settings.set('otherPlayers', false);
    check(); local.refresh();
    assert.equal(pending().parent, undefined);
    assert.equal(other.top.OnSomeTextureOver, stockOver);
    assert.deepEqual([other.seatAvatar.skinItemID, other.seatAvatarFu.skinItemID], [10101, 0]);
    assert.deepEqual(sent, []);

    h.settings.set('otherPlayers', true);
    check();
    other.top.OnSomeTextureOver();
    other.draw._children[0].event('click');
    const disabled = next();
    disabled.selectView.clickCheck = true;
    assert.deepEqual(h.scope.dispose(), []);
    assert.equal(disabled.parent, null);
    assert.equal(other.top.OnSomeTextureOver, stockOver);
    assert.equal(other.draw._children.length, 0);
    assert.deepEqual(sent, []);
    assert.equal(opened.length, 4);
  } finally { h.close(); }
});

test('other seat skin button opens via ShowWindowAfterCloseOther or OPEN_WINDOW and avoids infoBtn on OnTextSpriteOver', () => {
  const h = harness();
  const sent = [], calls = [];
  class Sprite {
    constructor() { this._children = []; this.events = []; this.visible = true; this.x = 0; this.y = 0; }
    size(w, h) { this.width = w; this.height = h; return this; }
    pos(x, y) { this.x = x; this.y = y; return this; }
    addChild(child) { child.parent = this; this._children.push(child); return child; }
    removeSelf() {
      const i = this.parent?._children.indexOf(this) ?? -1;
      if (i >= 0) this.parent._children.splice(i, 1);
      this.parent = null;
    }
    destroy() { this.destroyed = true; this.removeSelf(); this.events = []; }
    on(type, caller, fn) { this.events.push({ type, caller, fn }); }
    off(type, caller, fn) { this.events = this.events.filter(entry => entry.type !== type || entry.caller !== caller || entry.fn !== fn); }
    event(type, data) { for (const entry of this.events.slice()) if (entry.type === type) entry.fn.call(entry.caller, data); }
  }
  const stage = new Sprite();
  h.dom.window.Laya = { stage, Sprite, Text: Sprite };
  h.ctx.ui.nativeTheme.surface = () => {};
  h.ctx.ui.nativeTheme.palette = { text: '#fff', accent: '#fc0' };
  const stockOver = function () {
    if (!this.seat.IsSelf || this.activated || !h.source.skin.HaveOnlineByGeneralId(101)) return;
    this.skinBtn ??= Object.assign(new Sprite(), { width: 28, height: 22, x: 90, y: 27 });
    this.skinBtn.on('click', this, this.onSKinClick);
    this.addDrawChild(this.skinBtn);
  };
  const seat = { Index: 2, GeneralId: 101, IsSelf: false, IsFull: true,
    General: { SkinId: 10101, CardName: '曹操' }, IsFaceUp: () => true, GetStateValue: () => 0 };
  const avatar = { generalCard: seat.General, skinItemID: 10101, SetSkin(id) { this.skinItemID = id; } };
  const draw = new Sprite();
  const infoBtn = Object.assign(new Sprite(), { visible: false, renderX: 90, renderY: 27, width: 30, height: 24 });
  const top = { seat, render: draw, visible: true, width: 146, height: 172, isZhu: true, infoBtn,
    get Activated() { return this.activated; }, set Activated(value) { this.activated = value; },
    OnSomeTextureOver: stockOver, OnSomeTextureOut() {}, OnTextSpriteOver() { infoBtn.visible = true; },
    onSKinClick() { sent.push('seat native'); },
    addDrawChild(node) { draw.addChild(node); }, removeDrawChild(node) { node.destroy(); } };
  top.overMask = { parentContainer: top, width: 146, height: 172 };
  const other = { seat, top, draw, otherTopManager: top, seatAvatar: avatar };
  const scene = {};
  h.game.getScene = () => scene;
  h.game.getSeatUIs = () => [other];
  h.game.getSelfSeatUI = () => null;
  h.game.isInGame = () => true;
  const catalogue = [{ skinID: 10101, skinname: '已有' }, { skinID: 10102, skinname: '未有' }];
  h.source.skin.GetOnlineSKinList = id => id === 101 ? catalogue : [];
  h.source.skin.HaveOnlineByGeneralId = () => false;
  class NativeWindow extends Sprite {
    constructor() {
      super();
      this._className_ = 'ChangeSkinWindow';
      this.size(550, 360);
      const view = this.selectView = new Sprite();
      view.pannelContent = this.addChild(new Sprite());
      view.pannel = { x: 20, y: 55, width: 510, height: 270 };
      view.itemList = [];
      view.list = [];
      view.closeSelectSure = () => sent.push('server skin');
      view.itemClick = () => { view.clickCheck = true; this.Close(); };
      view.composeSkinClick = () => sent.push('server compose');
      view.updateContent = () => {
        view.itemList = [{ skinID: 0 }, ...view.list].map((entry, index) => {
          const card = Object.assign(new Sprite(), { SkinID: entry.skinID, HasSkin: index < 2, width: 154, height: 182, x: index * 154, y: 0 });
          card.composeBg = new Sprite();
          card.on('click', view, view.itemClick);
          return card;
        });
      };
    }
    enterWindow(id) {
      this.generalID = this.selectView.realGeneralID = Number(id);
      this.selectView.list = catalogue;
      stage.addChild(this);
      this.selectView.updateContent();
    }
    Close() {
      if (this.selectView.clickCheck) this.selectView.closeSelectSure();
      this.removeSelf();
    }
  }
  const openWin = (name, args) => {
    const win = new NativeWindow();
    win.enterWindow(...args);
    return win;
  };
  const dispatcher = new Sprite();
  dispatcher._events = { OPEN_WINDOW: { caller: {} } };
  // No minified dispatcher._ method: simulates updated client bundles where _ is renamed.
  dispatcher.ShowWindowAfterCloseOther = (name, after, ...args) => {
    calls.push(['ShowWindowAfterCloseOther', name, after]);
    openWin(name, args);
  };
  h.game.getClass = name => name === 'ChangeSkinWindow' ? NativeWindow : null;
  h.game.getDispatcher = () => dispatcher;
  try {
    h.settings.set('otherPlayers', true);
    const local = createLocalSkins(h.ctx);
    local.nativeVoiceURL = null;
    createMatchSkinSelector(h.ctx, local);
    top.OnSomeTextureOver();
    assert.equal(draw._children.length, 1);
    const button = draw._children[0];
    assert.deepEqual([button.x, button.y], [90, 27]);
    // Native seatOverHandler shows infoBtn right after OnSomeTextureOver.
    top.OnTextSpriteOver();
    assert.ok(button.x + button.width <= infoBtn.renderX || button.x >= infoBtn.renderX + infoBtn.width ||
      button.y + button.height <= infoBtn.renderY || button.y >= infoBtn.renderY + infoBtn.height);
    button.event('click');
    assert.deepEqual(calls, [['ShowWindowAfterCloseOther', 'ChangeSkinWindow', null]]);
    const win = stage._children.at(-1);
    const targetCard = win.selectView.itemList.find(card => card.SkinID === 10102);
    targetCard.event('click', { currentTarget: targetCard });
    assert.equal(avatar.skinItemID, 10102);
    assert.deepEqual(sent, []);

    // Fallback to OPEN_WINDOW event when neither ShowWindowAfterCloseOther nor _ is present.
    delete dispatcher.ShowWindowAfterCloseOther;
    dispatcher.on('OPEN_WINDOW', dispatcher, payload => {
      calls.push(['OPEN_WINDOW', payload.WindowName]);
      openWin(payload.WindowName, payload.Data);
    });
    button.event('click');
    assert.equal(calls.at(-1)[0], 'OPEN_WINDOW');
    const fallbackWin = stage._children.at(-1);
    const classicCard = fallbackWin.selectView.itemList.find(card => card.SkinID === 0);
    classicCard.event('click', { currentTarget: classicCard });
    assert.equal(avatar.skinItemID, 0);
    assert.deepEqual(sent, []);
  } finally { h.close(); }
});


test('cross-server capability filters, skin-name search, and sorting keep favorites pinned first', () => {
  const entries = [
    { id: 10, general: '曹操', name: '青梅煮酒', motion: 'm1', effects: { actions: [] } },
    { id: 20, general: '曹操', name: '雄姿英发', isDynamic: false },
    { id: 30, general: '曹操', name: '傲视群雄', dynamicId: 930 },
  ];
  const favs = [crossCardId(entries[1])];
  const extra = {
    dynamicOnly: true,
    multiFormOnly: false,
    effectsOnly: false,
    voicedOnly: false,
    favoriteOnly: false,
    isMultiForm: entry => entry.id === 30,
    hasVoices: entry => entry.id !== 20,
    favorites: new Set(favs),
  };
  assert.deepEqual(filterCrossSkins(entries, new Set(), false, false, extra).map(e => e.id), [10, 30]);
  assert.deepEqual(filterCrossSkins(entries, new Set(), false, false, { ...extra, dynamicOnly: false, multiFormOnly: true }).map(e => e.id), [30]);
  assert.deepEqual(filterCrossSkins(entries, new Set(), false, false, { ...extra, dynamicOnly: false, effectsOnly: true }).map(e => e.id), [10]);
  assert.deepEqual(filterCrossSkins(entries, new Set(), false, false, { ...extra, dynamicOnly: false, voicedOnly: true }).map(e => e.id), [10, 30]);
  assert.deepEqual(filterCrossSkins(entries, new Set(), false, false, { ...extra, dynamicOnly: false, favoriteOnly: true }).map(e => e.id), [20]);

  assert.deepEqual(sortCrossSkins(entries, 'default', favs).map(e => e.id), [20, 10, 30]);
  assert.deepEqual(sortCrossSkins(entries, 'dynamic', favs).map(e => e.id), [20, 10, 30]);
  assert.deepEqual(sortCrossSkins(entries, 'dynamic', []).map(e => e.id), [10, 30, 20]);
  assert.deepEqual(sortCrossSkins(entries, 'name', favs).map(e => e.id), [20, 30, 10]);

  // Opt-in skin name & ID search on Yjcm index while preserving default general-only contract
  assert.deepEqual(searchYjcmSkins('青梅煮酒').all, []);
  const byId = searchYjcmSkins('２００１０２', { includeName: true });
  assert.ok(byId.all.some(entry => entry.id === 200102));
  const liuBeiSkin = byId.all.find(entry => entry.id === 200102);
  assert.ok(searchYjcmSkins(liuBeiSkin.name, { includeName: true }).all.some(entry => entry.id === 200102));
});
