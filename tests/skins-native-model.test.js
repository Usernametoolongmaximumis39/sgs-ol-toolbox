import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FILTER_PRESETS, activeFilterCount, createFilterState, emptyDynamicFilters, hasFilters, matchesSkin, nativeSkinState,
  panelFilterCount, readCrystalCatalogue, readDynamicMaterials, resetFilters, resolveOwnership, setOwnership,
  skinTotals, sortSkinRows,
} from '../src/plugins/skins/native-model.js';
import { bindVoicesInOrder, configuredCardSkills, createCrossVoice, DEATH_VOICE, NATIVE_VOICE, remapVoiceBindings, resolveVoiceBindings, withDerivedSkills } from '../src/plugins/skins/cross-voice.js';
import { createYjcmIndex, yjcmVoiceReference } from '../src/plugins/skins/yjcm.js';
import { buildYjcmData } from '../src/plugins/skins/yjcm-data.js';
import { mobileCloudVoice } from '../src/plugins/skins/mobile-voice.js';
import { defaultNativeVoices } from '../src/plugins/skins/native-voice.js';
import { ResourceScope } from '../src/core/resources.js';
import { artRow, bindUpcomingPanel, createUpcomingSource, upcomingRows } from '../src/plugins/skins/upcoming.js';
import { createSeatIdleRate, spineIdleRate } from '../src/plugins/skins/seat-idle-rate.js';
import yjcmSource from './fixtures/yjcm-source.json' with { type: 'json' };

const { findYjcmSkin, findYjcmVoice, hasYjcmVoices, searchYjcmSkins, yjcmSkillVoices, yjcmSkinVoices } = createYjcmIndex(buildYjcmData(yjcmSource));

test('upcoming preset clears incompatible filters, keeps the category and allows narrowing by quality', () => {
  const state = createFilterState({ group: 'quality', quality: 1, query: '不相关', craft: 'yes' });
  const preset = FILTER_PRESETS.find(p => p.id === 'upcoming');
  preset.toggle(state);
  assert.equal(activeFilterCount(state), 1);
  assert.equal(state.query, '');
  assert.equal(state.craft, 'all');
  state.qualities = [4];
  const row = { skinBaseVo: { skinlevel1: () => 4 } };
  assert.equal(matchesSkin(row, {}, state), true);
  assert.equal(matchesSkin(row, { quality: 2 }, state), false);
  resetFilters(state);
  assert.equal(preset.isActive(state), false);
  assert.equal(state.group, 'quality');
  assert.equal(state.quality, 1);
});

test('upcoming skins use only matched native presale VOs and leave live, owned and unread skins alone', () => {
  const requests = [], ids = [10101, 10102, 10103, 10104, 10105, 10106, 10107, 10201, 10202];
  const cards = ids.map(skinID => Object.freeze({
    skinID, generalID: 101, skinlevel1: () => 4, canUpdateDynamic: () => false,
    IsSkinShow: skinID !== 10107, IsInComposeTime: skinID === 10102, SellRemainTime: skinID === 10103 ? 0 : 3600000,
  }));
  const gsm = {
    skinNewList: [10104], collectNewList: [10105],
    GetGeneralSkinIncludeHide(...args) { requests.push(args); return cards; },
    GetSkinListBySkinID(id) { return id === 10106 ? [{ Count: 1 }] : []; },
  };
  const scheduled = ids.map(skinId => Object.freeze({ skinId, start: Date.now() + 3600000 }));
  const { rows, art } = upcomingRows(scheduled, gsm);
  assert.deepEqual(requests, [[101, true, false, true], [102, true, false, true]]);
  assert.deepEqual(art, scheduled.slice(-2));
  assert.deepEqual(rows, [{ isGeneral: false, isExistFlag: -1, generalID: 101, skinBaseVo: cards[0], upcoming: scheduled[0] }]);
  assert.equal(rows[0].skinBaseVo, cards[0]);
  assert.deepEqual(gsm.skinNewList, [10104]);
  assert.deepEqual(upcomingRows(scheduled, {}).art, scheduled);
  const lead = { skinId: 22901, baseId: 6200009, name: '力撼天地*神典韦' };
  assert.deepEqual(upcomingRows([], gsm, [lead, { skinId: 10106 }, { skinId: 10104 }]), { rows: [], art: [lead] });
  assert.equal(requests.length, 2, 'unlisted IDs never reach native presale lookup');
});

test('upcoming detail clicks survive virtual redraw and are restored before recycling', () => {
  const scope = new ResourceScope(), original = () => {}, opened = [];
  const card = { onBaseClick: original, baseData: { upcoming: {} } };
  const panel = {
    items: [],
    onClearItems() { assert.equal(card.onBaseClick, original); this.items = []; },
    updateItemUIs() { this.items = [card]; },
  };
  const update = panel.updateItemUIs, release = bindUpcomingPanel(scope, panel, row => opened.push(row));
  panel.updateItemUIs();
  card.onBaseClick();
  assert.deepEqual(opened, [card.baseData]);
  panel.onClearItems();
  panel.updateItemUIs();
  card.onBaseClick();
  assert.deepEqual(opened, [card.baseData, card.baseData]);
  const later = card.onBaseClick = () => {};
  release();
  assert.equal(card.onBaseClick, later);
  assert.equal(panel.updateItemUIs, update);
  assert.deepEqual(scope.dispose(), []);
});

test('a goods-only preview opens the native detail and keeps its changes on the recycled card instance only', () => {
  const scope = new ResourceScope(), ctx = { window: {} }, opened = [];
  const entry = { name: '力撼天地*神典韦', skinId: 22901, baseId: 6200009, crystal: true };
  const row = artRow(ctx, entry);
  const icon = Object.freeze({ skin: row.skinBaseVo.SkinUrlInWindow });
  const click = () => { throw Error('art-only preview reached native acquisition details'); };
  const card = { baseData: row, iconTet: icon, onBaseClick: click, generalName: {}, skinNum: { visible: true },
    updateUI() { this.skinNum.visible = true; this.ToolTip = ''; } };
  const panel = { items: [card], onClearItems() { this.items = []; } };
  const release = bindUpcomingPanel(scope, panel, item => opened.push(item));
  card.updateUI();
  assert.equal(card.generalName.text, '神典韦');
  assert.equal(card.skinNum.visible, false);
  assert.match(card.ToolTip, /有水晶配置.*暂无排期/s);
  assert.match(icon.skin, /skinWin\/22901p\.png$/);
  card.onBaseClick();
  assert.deepEqual(opened, [row]);
  panel.onClearItems();
  assert.equal(card.onBaseClick, click);
  assert.equal(card.iconTet, icon);
  release();
  assert.equal(scope.cleanups.length, 0);
  assert.deepEqual(scope.dispose(), []);
});

test('upcoming source deduplicates reads, ignores stale results and expires at presale and release', async t => {
  let now = Date.parse('2026-12-01T00:00:00+08:00');
  t.mock.method(Date, 'now', () => now);
  const config = { root: { manu: { item: [{ skinID: 10101, name: '新皮肤*曹操', SellTime: '20261218T150000;20301231T235959' }] } } };
  const callbacks = [], loads = [], scope = new ResourceScope();
  const source = createUpcomingSource({ scope, game: { loadConfigData(name, { signal }) {
    assert.equal(name, 'cha_gs_dbs_fs_skininfo');
    assert.equal(signal, scope.signal);
    return new Promise(resolve => loads.push(resolve));
  } } }, id => callbacks.push(id));
  assert.equal(loads.length, 0);
  assert.equal(source.current('first').pending, true);
  source.current('first');
  assert.equal(loads.length, 1);
  source.reset();
  source.current('second');
  source.current('third');
  for (const resolve of loads) resolve(config);
  await Promise.resolve();
  assert.deepEqual(callbacks, ['third']);
  assert.equal(source.current('third').scheduled.length, 1);
  assert.equal(source.expired(), false);
  now = Date.parse('2026-12-03T15:00:00+08:00');
  assert.equal(source.expired(), true);
  assert.equal(source.current('third').scheduled.length, 1);
  assert.equal(source.expired(), false);
  now = Date.parse('2026-12-18T15:00:00+08:00');
  assert.equal(source.expired(), true);
  assert.deepEqual(source.current('third').scheduled, []);
  source.current('fourth');
  scope.dispose();
  loads.at(-1)(config);
  await Promise.resolve();
  assert.deepEqual(callbacks, ['third']);
});

test('seat idle smoothness follows the game frame mode and backs off for the rest of the battle', () => {
  const callbacks = new Map(), document = new EventTarget(), stage = { frameRate: 'slow' };
  let time = 0, sequence = 0;
  const scope = new ResourceScope();
  const rate = createSeatIdleRate({ document, Laya: { stage }, requestAnimationFrame(fn) {
    callbacks.set(++sequence, fn);
    return sequence;
  }, cancelAnimationFrame(id) { callbacks.delete(id); } }, scope);
  function advance(gap, frames) {
    for (let i = 0; i < frames; i++) {
      time += gap;
      const current = [...callbacks.values()];
      callbacks.clear();
      for (const callback of current) callback(time);
    }
  }
  const changes = [], previewChanges = [];
  let inSeat = true;
  const release = rate.watch(value => changes.push(value), () => inSeat);
  advance(16.7, 60);
  assert.deepEqual(changes, []);
  stage.frameRate = 'fast';
  advance(16.7, 60);
  assert.deepEqual(changes, [true]);
  stage.frameRate = 'slow';
  advance(16.7, 1);
  assert.deepEqual(changes, [true, false]);
  stage.frameRate = 'fast';
  advance(16.7, 60);
  advance(100, 1);
  advance(16.7, 60);
  assert.deepEqual(changes, [true, false, true]);
  inSeat = false;
  const releasePreview = rate.watch(value => previewChanges.push(value), () => true);
  advance(16.7, 60);
  assert.deepEqual(changes, [true, false, true, false]);
  assert.deepEqual(previewChanges, [true]);
  advance(32, 56);
  advance(16.7, 90);
  assert.deepEqual(previewChanges, [true, false]);
  assert.equal(callbacks.size, 0);
  releasePreview();
  inSeat = true;
  rate.reset();
  advance(16.7, 60);
  assert.equal(changes.at(-1), true);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(changes.at(-1), false);
  assert.equal(callbacks.size, 0);
  release();
  scope.dispose();
});

test('Spine idle rate invalidates stale geometry only when its cache bucket width changes', () => {
  let invalidations = 0;
  const actor = { animationFrameInterval: 0, skeletonRenderer: { invalidateVertexCache() { invalidations++; } } };
  const setSmooth = spineIdleRate(actor);
  setSmooth(true);
  assert.equal(actor.animationFrameInterval, 1000 / 60);
  setSmooth(true);
  assert.equal(invalidations, 1);
  setSmooth(false);
  assert.equal(actor.animationFrameInterval, 0);
  assert.equal(invalidations, 2);
  assert.equal(spineIdleRate({ animationFrameInterval: 0 }), undefined);
});

test('Jie Zhong Hui can bind and play the official derived skill Pai Yi', () => {
  const tables = {
    character: { GameCharacters: { character: [{ a: 758, j: 3913, k: 3914 }] } },
    cha_spell: { abbreviation: { field: [{ Long: 'DeriveSkills', Short: 'm' }] }, GameSpells: { spell: [
      { a: 3913, c: '权计' }, { a: 3914, c: '自立', m: '3915' }, { a: 3915, c: '排异' }, { a: 440, c: '排异' },
    ] } },
  };
  const ctx = { game: { getConfigData: name => tables[name] } };
  assert.deepEqual(configuredCardSkills(ctx, 758).map(skill => skill.id), [3913, 3914]);
  const skills = configuredCardSkills(ctx, 758, { includeDerived: true });
  assert.deepEqual(skills.map(skill => skill.id), [3913, 3914, 3915]);

  const skin = findYjcmSkin(193201, '界钟会');
  const voices = yjcmSkinVoices(skin);
  assert.deepEqual(voices.map(voice => voice.name), ['权计', '自立', '排异', '阵亡']);
  const paiYi = voices.find(voice => voice.name === '排异');
  assert.deepEqual([paiYi.id, paiYi.aliases], [440, [1449]]);
  assert.deepEqual(paiYi.urls.map(url => url.split('/').at(-1)), ['ZhongHui_PaiYi_01.mp3', 'ZhongHui_PaiYi_02.mp3']);
  assert.equal(findYjcmVoice(yjcmVoiceReference(skin, 1449)).id, 440);
  const playback = createCrossVoice(skills, voices, {});
  assert.deepEqual([playback.next(3915), playback.next(3915)].sort(), [...paiYi.urls].sort());
  assert.equal(playback.replaces(440), false);
  assert.equal(createCrossVoice(skills, voices, { 3915: NATIVE_VOICE }).replaces(3915), false);
});

test('derived skill traversal preserves card order and handles repeated and circular links', () => {
  const links = new Map([[1, '3,2,3,0'], [2, [4]], [3, [1, 5]], [4, '5,bad'], [5, '3']]);
  assert.deepEqual([...withDerivedSkills([1, 2], id => links.get(id))], [1, 2, 3, 4, 5]);
});

test('cross-server skill bindings follow card order and wrap on the shorter list', () => {
  const skills = [{ id: 101 }, { id: 102 }];
  const wuLuxun = yjcmSkillVoices(findYjcmSkin(523101, '武陆逊'));
  assert.deepEqual(wuLuxun.map(({ name }) => name), ['雄幕', '彰才', '儒贤']);
  assert.deepEqual(bindVoicesInOrder(skills, wuLuxun), { 101: [523, 525], 102: [524] });
  assert.deepEqual(bindVoicesInOrder([...skills, { id: 103 }], wuLuxun.slice(0, 2)),
    { 101: [523], 102: [524], 103: [523] });
});

test('one-click binds same names first and cycles the remaining voices separately for each form', () => {
  const skills = [{ id: 1, name: '权计' }, { id: 2, name: '自立' }, { id: 3, name: '排异' }];
  const form = (id, name, clip) => [
    { id, name, urls: [clip] },
    { id: id + 1, name, urls: [clip] },
    { id: id + 2, name: '另一个名称', urls: ['alias'], clipKeys: new Map([['alias', clip]]) },
    { id: id + 3, name: '肆恣', urls: [clip + '-sizi'] },
    { id: id + 4, name: '克昌', urls: [clip + '-kechang'] },
  ];
  const first = form(101, '权计', 'first'), second = form(201, '自立', 'second');
  for (const voices of [first, second]) {
    assert.deepEqual(resolveVoiceBindings(skills, voices), bindVoicesInOrder(skills, voices));
  }
  assert.deepEqual(resolveVoiceBindings(skills, first, { 1: [], 2: ['borrowed'], 3: NATIVE_VOICE }),
    { 1: [], 2: ['borrowed'], 3: NATIVE_VOICE });
  assert.deepEqual(bindVoicesInOrder(skills, first, { 1: [104] }), { 1: [101, 102], 2: [104], 3: [105] });
  assert.deepEqual(bindVoicesInOrder(skills, second), { 1: [204], 2: [201, 202], 3: [205] });
  assert.deepEqual(bindVoicesInOrder(skills, first, { 2: NATIVE_VOICE }), { 1: [101, 102], 3: [104, 105] });
  assert.equal(createCrossVoice(skills, first.slice(0, 3), {}).replaces(2), false);
});

test('borrowed OL skins use the source card for same-name, ordered and death voices', () => {
  const option = { id: 75801, sourceId: 758, forms: { count: 2 } };
  const bindings = defaultNativeVoices(option, [{ id: 90, name: '甲' }, { id: 91, name: '自立' }, { id: 92, name: '乙' }],
    [{ id: 1, name: '自立' }, { id: 2, name: '权计' }]);
  const voice = skill => ({ general: 758, skin: 75801, multi: true, skill });
  assert.deepEqual(bindings, { 90: voice(2), 91: voice(1), 92: voice(2), [DEATH_VOICE]: voice(DEATH_VOICE) });
});

test('playback checks clip identity across aliases, skills and forms even when object URLs change', () => {
  const skills = [{ id: 1, name: '权计' }, { id: 2, name: '排异' }];
  const first = { id: 10, name: '权计', urls: ['blob:first'], clipKeys: new Map([['blob:first', 'shared']]) };
  const second = { id: 20, name: '排异', urls: ['blob:copy', 'blob:other'], clipKeys: new Map([['blob:copy', 'shared']]) };
  const history = {};
  const base = createCrossVoice(skills, [first, second], {}, history);
  const altered = createCrossVoice(skills, [second], {}, history);
  assert.equal(base.next(1), 'blob:first');
  assert.equal(altered.next(2), 'blob:other');
  assert.equal(altered.next(2), 'blob:copy');
  assert.equal(base.next(1), undefined, 'a lone duplicate falls through to the native skill voice');
  assert.equal(base.next(1), 'blob:first');
});

test('explicit random draws from all clips without immediate repeats and acquired skills keep native voice', () => {
  const skills = [{ id: 101 }, { id: 102 }];
  const voices = [{ id: 201, urls: ['one'] }, { id: 202, urls: ['two'] }];
  const playback = {};
  const voice = createCrossVoice(skills, voices, { 101: [201], 102: [] }, playback);
  assert.equal(voice.next(101), 'one');
  assert.equal(voice.next(103), undefined);
  assert.equal(voice.next(102), 'two');
  assert.equal(createCrossVoice(skills, voices, { 102: [] }, playback).next(102), 'one');
  assert.equal(createCrossVoice(skills, voices, {}, playback).next(102), 'two', 'default binding follows card order');
});

test('same-name defaults apply to restored skins and preserve explicit bindings and random choices', () => {
  const skills = [{ id: 715, name: '谦逊' }, { id: 716, name: '连营' }, { id: 59, name: '其他技能' }];
  const voices = [{ id: 58, name: '谦逊', urls: ['modesty'] }, { id: 59, name: '连营', urls: ['alliance'] }];
  assert.deepEqual(resolveVoiceBindings(skills, voices), { 715: [58], 716: [59] });
  assert.deepEqual(resolveVoiceBindings(skills, voices, { 715: [59], 716: [] }), { 715: [59], 716: [] });
  assert.equal(createCrossVoice(skills, voices, {}).next(715), 'modesty');
  const voice = createCrossVoice(skills, voices, { 715: [59], 716: [] });
  assert.equal(voice.next(715), 'alliance');
  assert.equal(voice.next(716), 'modesty');
});

test('keeping a skill native survives restoration and cannot be replaced by one-click binding', () => {
  const skills = [{ id: 715, name: '谦逊' }, { id: 716, name: '连营' }];
  const voices = [{ id: 58, name: '谦逊', urls: ['modesty'] }, { id: 59, name: '连营', urls: ['alliance'] }];
  const saved = { 715: NATIVE_VOICE };
  assert.deepEqual(resolveVoiceBindings(skills, voices, saved), { 715: NATIVE_VOICE, 716: [59] });
  assert.deepEqual(bindVoicesInOrder(skills, voices, saved), { 716: [59] });
  const playback = createCrossVoice(skills, voices, saved);
  assert.equal(playback.replaces(715), false);
  assert.equal(playback.next(715), undefined);
  assert.equal(playback.next(716), 'alliance');
});

test('mobile card clips stay out of skill bindings and unidentified clips require explicit selection', () => {
  assert.deepEqual(mobileCloudVoice('wuzhong'), { name: '无中生有', kind: 'card' });
  assert.deepEqual(mobileCloudVoice('juedou'), { name: '决斗', kind: 'card' });
  assert.deepEqual(mobileCloudVoice('nanman'), { name: '南蛮入侵', kind: 'card' });
  assert.deepEqual(mobileCloudVoice('160_shan'), { name: '闪', kind: 'card' });
  assert.deepEqual(mobileCloudVoice('shanjia'), { name: 'shanjia', kind: 'unidentified' });
  const skills = [{ id: 10, name: '武圣' }, { id: 20, name: '决斗' }, { id: 30, name: 'shanjia' }];
  const voices = [
    { id: 101, ...mobileCloudVoice('wusheng'), urls: ['skill'] },
    { id: 102, ...mobileCloudVoice('juedou'), urls: ['card-1', 'card-2'] },
    { id: 103, ...mobileCloudVoice('shanjia'), urls: ['unidentified'] },
    { id: DEATH_VOICE, name: '阵亡', urls: ['death'] },
  ];
  const read = reference => reference === 'card-ref' ? voices[1] : undefined;
  const playback = bindings => createCrossVoice(skills, voices, bindings, {}, read, { randomForUnbound: false });
  assert.deepEqual(resolveVoiceBindings(skills, voices), { 10: [101], [DEATH_VOICE]: [DEATH_VOICE] });
  assert.deepEqual(bindVoicesInOrder(skills, voices), { 10: [101], [DEATH_VOICE]: [DEATH_VOICE] });
  assert.equal(playback({}).next(10), 'skill');
  assert.equal(playback({}).next(20), undefined);
  assert.equal(playback({ 20: [] }).next(20), 'skill');
  assert.equal(playback({ 20: [102] }).next(20), undefined);
  assert.equal(playback({ 20: ['card-ref'] }).next(20), undefined);
  assert.equal(playback({ 30: [103] }).next(30), 'unidentified');
  assert.equal(playback({}).next(DEATH_VOICE), 'death');
});

test('mixed skins use their scoped sources and keep death out of random skill speech', () => {
  const art = findYjcmSkin(523101, '武陆逊'), second = findYjcmSkin(123101, '武陆逊');
  const skills = [{ id: 101, name: '雄幕' }, { id: 102, name: '彰才' }, { id: 103 }];
  const bindings = { 102: [yjcmVoiceReference(second, 524)], [DEATH_VOICE]: [yjcmVoiceReference(second, DEATH_VOICE)] };
  const voices = yjcmSkinVoices(art);
  const voice = createCrossVoice(skills, voices, bindings, {}, findYjcmVoice);
  assert.match(voice.next(101), /wuluxun02\/WuLuXun_XiongMu_/);
  assert.match(voice.next(102), /wuluxun01\/WuLuXun_ZhangCai_/);
  assert.match(voice.next(DEATH_VOICE), /wuluxun01\/WuLuXun_Dead/);
  assert.ok(Array.from({ length: 20 }, () => voice.next(103)).every(url => !url.includes('_Dead')));
  assert.equal(createCrossVoice(skills, voices, { [DEATH_VOICE]: NATIVE_VOICE }).next(DEATH_VOICE), undefined);
  const noVoiceArt = createCrossVoice(skills, [], bindings, {}, findYjcmVoice);
  assert.match(noVoiceArt.next(102), /wuluxun01\/WuLuXun_ZhangCai_/);
});

test('skins without any voice are last in the combined results and in each owning-general category', () => {
  const result = searchYjcmSkins('界马超');
  for (const entries of [result.all, ...result.categories.values()]) {
    const voiced = entries.map(hasYjcmVoices);
    assert.deepEqual(voiced, voiced.slice().sort((a, b) => Number(b) - Number(a)));
  }
  assert.ok(result.all.some(entry => entry.id === 1955101 && !hasYjcmVoices(entry)));
});

test('merged standard and Jie voices keep both sets of skills and clips and accept legacy bindings', () => {
  const xiahoudun = yjcmSkillVoices(findYjcmSkin(101801, '夏侯惇'));
  assert.deepEqual(xiahoudun.map(({ name, urls }) => [name, urls.length]), [['刚烈', 2], ['清俭', 2]]);
  assert.deepEqual(remapVoiceBindings({ 101: [49, 720] }, xiahoudun), { 101: [49] });
  const playback = createCrossVoice([{ id: 101 }], xiahoudun, { 101: [720] });
  const played = [playback.next(101), playback.next(101)];
  assert.deepEqual(played.sort(), [...xiahoudun[0].urls].sort());
  const luxun = yjcmSkillVoices(findYjcmSkin(301401, '陆逊'));
  assert.deepEqual(new Set(luxun.map(({ name }) => name)), new Set(['谦逊', '连营', '度势']));
  const liru = yjcmSkillVoices(findYjcmSkin(532001, '李儒'));
  assert.deepEqual(liru.map(({ name, urls }) => [name, urls.length]), [['灭计', 4], ['绝策', 4], ['焚城', 2]]);
});

function runtime(entries = [], crystals = [], balance = 200, crystalIds = []) {
  return { ready: true, skinManager: { GetSkinListBySkinID: () => entries },
    goodsManager: { GetGoodsNumByBaseID: () => balance, GetGoodsListByType: () => crystals },
    crystalCatalogue: { ready: true, skinIds: new Set(crystalIds) } };
}
const owned = [{ Count: 1, IsUpgrade: 0, IsForever: true }];
const vo = (extra = {}) => ({ skinID: 10101, skinlevel: '0,3', canUpdateDynamic: () => false, ...extra });
const filter = dynamic => ({ group: 'country', query: '', missing: true, owned: true, dynamic: { ...emptyDynamicFilters(), ...dynamic } });
const row = skin => ({ generalID: 101, skinBaseVo: skin });
const matches = (skin, status, dynamic) => matchesSkin(row(skin), status, filter(dynamic), () => true);
const feeSkin = (fee = 150) => vo({ UpdateInfo: { ItemID: 112101, ItemNum: fee }, canUpdateDynamic: () => true });
const crystal = (id = 10101, count = 1) => ({ ID: id, Count: count, baseInfo: { firstUsedEffect: id } });

test('base-skin synthesis and dynamic unlock are independent for legendary and limited skins', () => {
  // Cross the two qualities with both base synthesis states, all dynamic types,
  // account ownership states, resource balances and crystal inventories.
  const cases = [
    { extra: {}, type: 'none', cinnabar: false, crystal: false },
    { extra: { skinlevel: '1,3', canUpdateDynamic: () => true }, type: 'innate', cinnabar: false, crystal: false },
    { extra: { ResType: 3, NewSkinJudge: 1, update: '112101,999999', UpdateInfo: { ItemNum: 999999 } }, type: 'innate', cinnabar: false, crystal: false },
    { extra: { UpdateInfo: { ItemNum: 150 } }, type: 'unlock', cinnabar: true, crystal: true },
    { extra: { UpdateInfo: { ItemNum: 999999 } }, type: 'unlock', cinnabar: false, crystal: true },
  ];
  for (const quality of [3, 4]) for (const craftable of [false, true]) for (const c of cases)
    for (const inventory of [[], owned, [{ Count: 1, IsUpgrade: 1 }]]) for (const balance of [0, 1000]) for (const water of [[], [crystal()]]) {
      // A positive upgrade record contradicts a static-only configuration; that recovery is tested separately.
      if (c.type === 'none' && inventory[0]?.IsUpgrade === 1) continue;
      const skin = vo({ ...c.extra, CanCompose: craftable, ComfromGoodsInfo: craftable ? { ItemNum: 9999 } : null,
        skinlevel1: () => quality });
      const status = nativeSkinState(skin, runtime(inventory, water, balance, c.crystal ? [10101] : []));
      assert.equal(status.dynamicType, c.type);
      assert.equal(status.supportsCinnabar, c.cinnabar);
      assert.equal(status.supportsCrystal, c.crystal);
      assert.equal(status.dynamicOwned, c.type === 'none' ? null : !!inventory.length && (c.type === 'innate' || inventory[0].IsUpgrade === 1));
      assert.equal(matches(skin, status, { type: [c.type] }), true);
    }
});

test('cinnabar unlock only means method support and never reads the account balance', () => {
  const skin = feeSkin();
  for (const inventory of [[], owned, [{ Count: 1, IsUpgrade: 1 }]]) for (const balance of [0, 200]) {
    const status = nativeSkinState(skin, runtime(inventory, [], balance));
    assert.equal(matches(skin, status, { method: ['cinnabar'] }), true);
    assert.equal(status.supportsCinnabar, true);
  }
  const free = nativeSkinState(feeSkin(0), runtime(owned, [], 0));
  assert.equal(free.supportsCinnabar, true);
  let balanceReads = 0;
  const r = runtime(owned); r.goodsManager.GetGoodsNumByBaseID = () => { balanceReads++; throw Error('dynamic filters must not read cinnabar balance'); };
  assert.equal(nativeSkinState(skin, r).supportsCinnabar, true);
  assert.equal(balanceReads, 0);
});

test('crystal-only skins include both prepared and missing crystals, including unowned base skins', () => {
  const skin = feeSkin(999999);
  const missing = nativeSkinState(skin, runtime(owned));
  assert.equal(missing.crystalMissing, true); assert.equal(missing.crystalReady, false);
  const prepared = nativeSkinState(skin, runtime(owned, [crystal()]));
  assert.equal(prepared.dynamicOwned, false); assert.equal(prepared.crystalReady, true);
  assert.equal(prepared.crystalMissing, false);
  assert.equal(matches(skin, prepared, { ownership: ['missing'], method: ['crystalOnly'], materials: ['crystalReady'] }), true);
  const unowned = nativeSkinState(skin, runtime([], [crystal()]));
  assert.equal(unowned.crystalReady, true);
  assert.equal(matches(skin, unowned, { ownership: ['missing'], method: ['crystalOnly'] }), true);
  assert.equal(matchesSkin(row(skin), unowned, { ...filter({ method: ['crystalOnly'] }), missing: false }, () => true), false);
  const unlocked = nativeSkinState(skin, runtime([{ Count: 1, IsUpgrade: 1 }]));
  assert.equal(unlocked.dynamicOwned, true); assert.equal(unlocked.crystalMissing, false);
});

test('cinnabar implies crystal support and crystal-only filtering excludes that subset', () => {
  const skin = feeSkin();
  const status = nativeSkinState(skin, runtime(owned, [], 0, [10101]));
  assert.equal(status.supportsCinnabar, true); assert.equal(status.supportsCrystal, true);
  assert.equal(status.crystalMissing, true);
  assert.equal(matches(skin, status, { method: ['crystalOnly'] }), false);
  assert.equal(matches(skin, status, { method: ['cinnabar'] }), true);
  for (const catalogue of [{ ready: false, skinIds: new Set() }, { ready: true, skinIds: new Set() }]) {
    const r = runtime([], [], 0); r.crystalCatalogue = catalogue;
    const v = nativeSkinState(skin, r);
    assert.equal(v.supportsCinnabar, true); assert.equal(v.supportsCrystal, true);
    assert.equal(matches(skin, v, { method: ['cinnabar'] }), true);
    assert.equal(matches(skin, v, { method: ['crystalOnly'] }), false);
  }
});

test('innate skins need no unlock method or materials even with legacy sentinel prices/crystals', () => {
  for (const skin of [vo({ skinlevel: '1,3', canUpdateDynamic: () => true }), vo({ IsClenitDynamic: true }),
    vo({ IsChuChangOnlyDySkin: true }), vo({ ResType: 3, NewSkinJudge: 103, update: '112101,999999', UpdateInfo: { ItemNum: 999999 } })]) {
    const status = nativeSkinState(skin, runtime(owned, [], 0, [10101]));
    assert.equal(status.dynamicType, 'innate'); assert.equal(status.dynamicOwned, true);
    assert.equal(status.supportsCinnabar, false); assert.equal(status.supportsCrystal, false);
    assert.equal(status.crystalMissing, false);
    assert.equal(nativeSkinState(skin, runtime([])).dynamicOwned, false);
  }
});

test('a crystal product alone does not turn a static-only skin into a dynamic skin', () => {
  const skin = vo(), status = nativeSkinState(skin, runtime(owned, [crystal()], 1000, [10101]));
  assert.equal(status.capable, false); assert.equal(status.dynamicType, 'none');
  assert.equal(status.dynamicOwned, null);
  assert.equal(matches(skin, status, { ownership: ['missing'] }), false);
});

test('unknown dynamic/upgrade metadata stays unknown and is not labeled innate or missing materials', () => {
  const skin = vo({ canUpdateDynamic() { throw Error('not ready'); } });
  const status = nativeSkinState(skin, { ready: false });
  assert.equal(status.capable, null); assert.equal(status.dynamicType, 'unknown'); assert.equal(status.owned, null);
  assert.equal(matches(skin, status, { type: ['none'] }), false);
  assert.equal(matches(skin, status, { type: ['unknown'] }), true);
  const uncertain = nativeSkinState(vo({ canUpdateDynamic: () => true }), runtime(owned));
  assert.equal(uncertain.innate, false); assert.equal(uncertain.dynamicType, 'unknown');
  assert.equal(uncertain.methodUnknown, true);
  const malformed = nativeSkinState(feeSkin(999999), runtime(owned, [{ Count: undefined, baseInfo: { firstUsedEffect: 10101 } }]));
  assert.equal(malformed.crystalMissing, false); assert.equal(malformed.crystalCount, null);
});

test('an upgraded record with no upgrade fee is not reclassified as inherent dynamic', () => {
  const status = nativeSkinState(vo(), runtime([{ Count: 1, IsUpgrade: 1 }]));
  assert.equal(status.innate, false); assert.equal(status.dynamicType, 'unlock'); assert.equal(status.dynamicOwned, true);
});

test('trial dynamic inventory counts as owned dynamic but preserves a separate innate type', () => {
  const status = nativeSkinState(feeSkin(999999), runtime([{ Count: 1, IsUpgrade: 0, baseInfo: { isForeverProp: false, usingType: '1' } }]));
  assert.equal(status.dynamicOwned, true); assert.equal(status.innate, false); assert.equal(status.crystalMissing, false);
});

test('public crystal catalogue decodes abbreviations and first use effect without inventory', () => {
  const config = { root: { abbreviation: { field: [{ Long: 'ID', Short: 'a' }, { Long: 'TypeID', Short: 'e' }, { Long: 'usedeffect', Short: 'o' }] }, goodslist: { goods: [
    { a: 7000001, e: 124, o: '10101,1;20202' }, { a: 7000002, e: 124, o: '20202' }, { a: 123, e: 43, o: '30303' },
  ] } } };
  const catalogue = readCrystalCatalogue(config);
  assert.equal(catalogue.ready, true); assert.deepEqual([...catalogue.skinIds], [10101, 20202]);
  assert.equal(readCrystalCatalogue(null).ready, false);
  const data = readDynamicMaterials(runtime(owned, [crystal(), crystal(), crystal(20202)]));
  assert.equal(data.crystalCounts.get(10101), 1); assert.equal(data.crystalCounts.get(20202), 1);
});

test('filter groups use union internally and intersection across groups, independent of static ownership', () => {
  const skin = feeSkin(999999), status = nativeSkinState(skin, runtime(owned, [crystal()]));
  assert.equal(matches(skin, status, { type: ['none', 'unlock'], ownership: ['missing'], method: ['crystalOnly'], materials: ['crystalReady'] }), true);
  assert.equal(matches(skin, status, { ownership: ['owned'], materials: ['crystalReady'] }), false);
  const original = { isGeneral: true };
  assert.equal(matchesSkin(original, {}, filter(), () => true), true);
  for (const dynamic of [{ type: ['none'] }, { ownership: ['missing'] }, { method: ['crystalOnly'] }, { materials: ['crystalReady'] }])
    assert.equal(matchesSkin(original, {}, filter(dynamic), () => true), false);
  assert.equal(matchesSkin(original, {}, { ...filter(), group: 'quality' }, () => true), false);
});

test('statistics de-duplicate skins, exclude original art and count innate owned dynamic', () => {
  const a = row(vo()), b = row(vo({ skinID: 20202 }));
  assert.deepEqual(skinTotals([a, a, { isGeneral: true }, b], skin => ({ owned: skin.skinID === 10101, capable: true, dynamicOwned: skin.skinID === 10101 })),
    { total: 2, owned: 1, dynamic: 2, dynamicOwned: 1, unknown: 0 });
});

 test('base crafting filters use the current cinnabar recipe and not upgrade price or balance', () => {
  for (const [extra, expected] of [
    [{ ComfromGoodsInfo: { ItemID: 112101, ItemNum: 500 }, IsInComposeTime: true }, true],
    [{ ComfromGoodsInfo: { ItemID: 112101, ItemNum: 500 }, IsInComposeTime: false }, false],
    [{ ComfromGoodsInfo: { ItemID: 9, ItemNum: 500 }, IsInComposeTime: true }, false],
    [{ ComfromGoodsInfo: null }, false],
  ]) {
    const skin = feeSkin(); Object.assign(skin, extra);
    const status = nativeSkinState(skin, runtime([], [], 0));
    assert.equal(status.craftable, expected);
    assert.equal(matchesSkin(row(skin), status, { ...filter({}), craft: 'yes' }, () => true), expected);
    assert.equal(matchesSkin(row(skin), status, { ...filter({}), craft: 'no' }, () => true), !expected);
  }
 });

test('3-way ownership, cross-axis quality, traits, presets, reset and unknown safety work without reading cinnabar balance', () => {
  let balanceReads = 0;
  const makeRuntime = (entries = [], crystals = [], favorites = []) => ({
    ready: true,
    favorites: new Set(favorites),
    skinManager: { GetSkinListBySkinID: () => entries },
    goodsManager: {
      GetGoodsNumByBaseID() { balanceReads++; throw Error('must not read cinnabar balance'); },
      GetGoodsListByType: () => crystals,
    },
    crystalCatalogue: { ready: true, skinIds: new Set([10101, 10201]) },
  });

  const duplicateOwned = [{ ID: 1, Count: 2, IsUpgrade: 0, IsForever: true }];
  const tempOwned = [{ ID: 2, Count: 1, IsUpgrade: 0, IsForever: false }];
  const skinA = feeSkin(150);
  Object.assign(skinA, { skinID: 10101, skinlevel1: () => 4, Is169: true, IsManyStateDyskin: true, IsQBan: false,
    ComfromGoodsInfo: { ItemID: 112101, ItemNum: 400 }, IsInComposeTime: true });
  const skinB = vo({ skinID: 10201, skinlevel1: () => 1, IsQBan: true,
    ComfromGoodsInfo: { ItemID: 112101, ItemNum: 120 }, IsInComposeTime: true });

  const statusA = nativeSkinState(skinA, makeRuntime(duplicateOwned, [crystal(10101)], [10101]));
  const statusB = nativeSkinState(skinB, makeRuntime(tempOwned, [], []));
  const statusUnknown = nativeSkinState(skinA, { ready: false });

  assert.equal(statusA.duplicate, true);
  assert.equal(statusA.favorite, true);
  assert.equal(statusA.multiForm, true);
  assert.equal(statusA.qban, false);
  assert.equal(statusA.craftPrice, 400);
  assert.equal(statusB.temporary, true);
  assert.equal(statusB.qban, true);
  assert.equal(statusUnknown.duplicate, null);
  assert.equal(statusUnknown.temporary, null);

  // 3-way ownership
  const st = createFilterState();
  assert.equal(resolveOwnership(st), 'all');
  setOwnership(st, 'owned');
  assert.deepEqual([st.ownership, st.owned, st.missing], ['owned', true, false]);
  assert.equal(matchesSkin(row(skinA), statusA, st, () => true), true);
  assert.equal(matchesSkin(row(skinA), statusUnknown, st, () => true), false);
  setOwnership(st, 'missing');
  assert.deepEqual([st.ownership, st.owned, st.missing], ['missing', false, true]);
  assert.equal(matchesSkin(row(skinA), statusA, st, () => true), false);
  resetFilters(st);
  assert.equal(hasFilters(st), false);

  // Cross-axis quality filter in country mode vs quality mode
  st.qualities = [3, 4];
  assert.equal(panelFilterCount(st), 2);
  assert.equal(matchesSkin(row(skinA), statusA, st, () => true), true);
  assert.equal(matchesSkin(row(skinB), statusB, st, () => true), false);
  st.group = 'quality';
  assert.equal(panelFilterCount(st), 0);
  assert.equal(matchesSkin(row(skinB), statusB, st, () => true), true);
  st.group = 'country';
  resetFilters(st);

  // Trait filters & unknown safety
  for (const [field, expectedA, expectedB] of [
    ['duplicateOnly', true, false],
    ['temporaryOnly', false, true],
    ['favoriteOnly', true, false],
    ['multiFormOnly', true, false],
    ['qbanOnly', false, true],
  ]) {
    resetFilters(st);
    st[field] = true;
    assert.equal(matchesSkin(row(skinA), statusA, st, () => true), expectedA, field + ' on A');
    assert.equal(matchesSkin(row(skinB), statusB, st, () => true), expectedB, field + ' on B');
    if (field === 'duplicateOnly' || field === 'temporaryOnly') {
      assert.equal(matchesSkin(row(skinA), statusUnknown, st, () => true), false, field + ' rejects unknown');
    }
  }

  // Presets toggle on & off
  for (const preset of FILTER_PRESETS) {
    resetFilters(st);
    assert.equal(preset.isActive(st), false);
    preset.toggle(st);
    assert.equal(preset.isActive(st), true);
    assert.ok(activeFilterCount(st) > 0);
    preset.toggle(st);
    assert.equal(preset.isActive(st), false);
  }
  const crystalPreset = FILTER_PRESETS.find(p => p.id === 'crystalReady');
  crystalPreset.toggle(st);
  assert.equal(matchesSkin(row(skinA), statusA, st, () => true), true);
  assert.equal(matchesSkin(row(skinB), statusB, st, () => true), false);
  assert.equal(balanceReads, 0);
});

test('sortSkinRows orders by quality, favorite, count, and craftPrice with stable tie-breaking', () => {
  const rows = [
    { skinBaseVo: { skinID: 1 } },
    { skinBaseVo: { skinID: 2 } },
    { skinBaseVo: { skinID: 3 } },
  ];
  const map = new Map([
    [1, { quality: 1, count: 1, craftPrice: 500 }],
    [2, { quality: 4, count: 3, craftPrice: null }],
    [3, { quality: 4, count: 2, craftPrice: 120 }],
  ]);
  const statusFn = vo => map.get(vo.skinID);
  const favRank = new Map([[3, 0], [1, 1]]);
  const ids = list => list.map(r => r.skinBaseVo.skinID);

  assert.deepEqual(ids(sortSkinRows(rows, 'default', statusFn, favRank)), [1, 2, 3]);
  assert.deepEqual(ids(sortSkinRows(rows, 'quality', statusFn, favRank)), [2, 3, 1]);
  assert.deepEqual(ids(sortSkinRows(rows, 'favorite', statusFn, favRank)), [3, 1, 2]);
  assert.deepEqual(ids(sortSkinRows(rows, 'count', statusFn, favRank)), [2, 3, 1]);
  assert.deepEqual(ids(sortSkinRows(rows, 'price', statusFn, favRank)), [3, 1, 2]);
});
