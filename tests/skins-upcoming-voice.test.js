import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { bindUpcomingVoice, bindUpcomingBattleVoice } from '../src/plugins/skins/upcoming-voice.js';
import { playCrossVoice, playCrossDeath } from '../src/plugins/skins/cross-voice.js';

const entry = { skinId: 22901, name: '力撼天地*神典韦' };
const root = 'https://web.sanguosha.com/220/h5_2/res/runtime/pc/voice/spell/';
const audio = () => new Response(null, { headers: { 'Content-Type': 'audio/mpeg' } });
const data = { root: {
  abbreviation: ['CardID', 'skinID', 'skillID', 'name', 'key', 'resources1', 'resources2']
    .map((Long, i) => ({ Long, Short: 'abcdefg'[i] })),
  heromusic: [
    { a: '229', b: '-1', c: '3391', d: '捐甲', f: '229shendianwei/1skill1_1' },
    { a: '229', b: '22902', c: '3391', d: '捐甲', f: 'other' },
    { a: '1229', b: '22901', f: 'another_general' },
    { a: '229', b: '22901', c: '3391', d: '捐甲', f: '229shendianwei/2skill1_1', g: '229shendianwei/2skill1_2' },
    { a: '229', b: '22901', e: 1, f: '229shendianwei/2dead01' },
  ],
} };

function emitter() {
  const events = new Map();
  return {
    events,
    on(name, caller, fn) { events.set(name, { caller, fn }); },
    off(name, caller, fn) {
      if (events.get(name)?.caller === caller && events.get(name)?.fn === fn) events.delete(name);
    },
    emit(name) { events.get(name)?.fn(); },
  };
}

function fixture(t) {
  const scope = new ResourceScope(), channels = [], reads = [], settings = new Map();
  t.after(() => scope.dispose());
  const SoundManager = {
    playSound(url, loops) {
      const channel = { ...emitter(), url, loops, sound: emitter(), stop() { this.isStopped = true; } };
      channels.push(channel);
      return channel;
    },
  };
  const Laya = { SoundManager, LocalStorage: { getItem: key => settings.get(key) },
    loader: { getRes: url => channels.findLast(item => item.url === url)?.sound } };
  const game = { getConfigData: name => { reads.push(name); return data; } };
  const requests = [];
  const window = { Laya, async fetch(url, options) { requests.push({ url, ...options }); return audio(); } };
  const ctx = { window, game, scope };
  const messages = [], originalCalls = [];
  const popup = {
    skinID: entry.skinId, skillPlayNum: {}, JuexingNum: 0, generalinfo: { ItemID: 229 },
    playSkkillVoice({ currentTarget: button }) {
      originalCalls.push(button);
      if (button.BoolFlag) return;
      const skill = Number(button.name);
      this.skillPlayNum[skill] = (this.skillPlayNum[skill] ?? -1) + 1;
      this.currentChanel = SoundManager.playSound(button.nativeUrl, 1);
    },
  };
  const original = popup.playSkkillVoice;
  let visible = true;
  bindUpcomingVoice(ctx, popup, entry, scope, () => visible, message => messages.push(message));
  // Like the native createSkillButton, retain the bound listener when created.
  const listener = popup.playSkkillVoice;
  const click = (skill, extra) => listener.call(popup, { currentTarget: { name: String(skill), BoolFlag: false, ...extra } });
  const hide = () => { visible = false; };
  return { popup, click, hide, original, originalCalls, messages, game, scope, channels, reads, settings, SoundManager, window, requests };
}

test('SkinInfoWindow buttons require an exact skin and general, no reads or audio until clicked', async t => {
  const { popup, click, reads, messages, channels, requests, originalCalls } = fixture(t);
  assert.deepEqual(reads, []);
  await click(3391, { BoolFlag: true });
  assert.equal(originalCalls.length, 1);
  assert.deepEqual(reads, []);
  assert.equal(requests.length, 0);
  await click(3392);
  assert.deepEqual(messages, ['暂无专属语音。']);
  assert.equal(requests.length, 0);
  await click(3391);
  assert.deepEqual(reads, ['sys_h5_music']);
  assert.equal(channels[0].url, root + '229shendianwei/2skill1_1.mp3');
  assert.equal(channels[0].loops, 1);
  assert.equal(popup.currentChanel, channels[0]);
  assert.equal(popup.skillPlayNum[3391], 0);
  await click(3391);
  assert.equal(channels[0].isStopped, true);
  assert.equal(channels[1].url, root + '229shendianwei/2skill1_2.mp3');
  await click(0);
  assert.equal(channels[1].isStopped, true);
  assert.equal(channels[2].url, root + '229shendianwei/2dead01.mp3');
  await click(3391);
  assert.equal(channels[3].url, channels[0].url);
  assert.equal(originalCalls.length, 1);
});

test('uses the original play method only when the native resolver agrees on this exact skill or death clip', async t => {
  const { popup, click, game, channels, originalCalls } = fixture(t);
  const first = root + '229shendianwei/2skill1_1.mp3', death = root + '229shendianwei/2dead01.mp3';
  const skill = { ID: 3391, soundIndex: 9, getSkillSoundUrl(general, skin) {
    return general === 229 && skin === 22901 && this.soundIndex++ === 0 ? first : root + 'classic.mp3';
  } };
  const card = { soundIndex: 12, get DeadSoundUrl() { return this.SkinId === 22901 ? death : ''; } };
  game.getClass = name => ({ GetInstance: () => name === 'Skill' ? skill : card });
  await click(3391, { nativeUrl: first });
  await click(3391, { nativeUrl: root + 'classic.mp3' });
  await click(0, { nativeUrl: death });
  assert.deepEqual(originalCalls.map(x => x.name), ['3391', '0']);
  assert.deepEqual(channels.map(x => x.url), [first, root + '229shendianwei/2skill1_2.mp3', death]);
  assert.deepEqual(popup.skillPlayNum, { 0: 0, 3391: 1 });
  assert.deepEqual([skill.soundIndex, card.soundIndex], [9, 12]);
});

test('handles shared IDs, forms, repeated rows and missing slots without arbitrary URLs', async t => {
  const { popup, click, game, channels } = fixture(t);
  const shared = { CardID: '229,23', skinID: '2302;22901', skillID: '3391,3392', SkinStyle: 1 };
  game.getConfigData = () => ({ heromusic: [
    { ...shared, resources1: 'hero/a', resources6: 'hero/b' },
    { ...shared, resources1: 'hero/b' },
    { ...shared, SkinStyle: 2, resources2: 'hero/d' },
    ...['https://other.invalid/x', '/x', '../x', 'x/../a', 'x?b', 'x%2fy'].map(resources1 => ({ ...shared, resources1 })),
  ] });
  for (let i = 0; i < 4; i++) await click(3392);
  popup.JuexingNum = 2;
  await click(3391);
  assert.deepEqual(channels.map(x => x.url), ['a', 'b', 'd', 'a', 'd'].map(x => root + 'hero/' + x + '.mp3'));
});

test('consumed native table is reloaded, late reads are cancelled on switch, hide and close', async t => {
  const { click, hide, game, scope, channels, messages, requests } = fixture(t);
  game.getConfigData = () => ({ root: { heromusic: [] } });
  let request;
  game.loadConfigData = (name, { signal }) => new Promise(resolve => { request = { name, signal, resolve }; });
  const pending = click(3391), old = request;
  assert.equal(old.name, 'sys_h5_music');
  const next = click(0);
  assert.equal(old.signal.aborted, true);
  old.resolve(data);
  await pending;
  hide();
  request.resolve(data);
  await next;
  assert.equal(requests.length + channels.length + messages.length, 0);
  const other = fixture(t);
  other.game.getConfigData = () => null;
  other.game.loadConfigData = game.loadConfigData;
  const last = other.click(3391);
  other.scope.dispose();
  assert.equal(request.signal.aborted, true);
  request.resolve(data);
  await last;
  assert.equal(other.requests.length + other.messages.length, 0);
  scope.dispose();
});

test('a failed config read can retry and is distinct from no audio', async t => {
  const { click, game, channels, messages } = fixture(t);
  game.getConfigData = () => null;
  game.loadConfigData = async () => { throw new Error('unavailable'); };
  await click(3391);
  game.loadConfigData = async () => data;
  await click(3391);
  assert.equal(channels.length, 1);
  assert.deepEqual(messages, ['语音配置读取失败，请稍后再试。']);
});

test('native mixer uses game volume and releases only this window’s current channel and bindings', async t => {
  const { popup, click, scope, channels, settings, requests, original, messages } = fixture(t);
  settings.set('mainVol', '42');
  settings.set('generalVol', '80');
  await click(3391);
  const a = channels[0], late = a.sound.events.get('error').fn;
  assert.deepEqual(requests.map(r => [r.url, r.method, r.credentials, r.redirect]), [[a.url, 'HEAD', 'omit', 'error']]);
  assert.equal(a.volume, .42);
  await click(3391);
  assert.equal(a.isStopped, true);
  assert.equal(a.events.size + a.sound.events.size, 0);
  late();
  const b = channels[1];
  b.sound.emit('error');
  assert.equal(b.isStopped, true);
  assert.equal(b.events.size + b.sound.events.size, 0);
  await click(3391);
  channels[2].emit('complete');
  assert.equal(popup.currentChanel, null);
  assert.deepEqual(messages, ['这条语音暂不可用。']);
  await click(0);
  scope.dispose();
  assert.equal(channels[3].isStopped, true);
  assert.equal(channels[3].events.size + channels[3].sound.events.size, 0);
  assert.equal(popup.playSkkillVoice, original);
  assert.equal(popup.currentChanel, null);
});

test('muted audio does not read config or clips and missing native playback never tries default audio', async t => {
  const { click, settings, reads, channels, SoundManager, requests, messages } = fixture(t);
  SoundManager.soundMuted = true;
  await click(3391);
  SoundManager.soundMuted = false;
  settings.set('generalClose', '1');
  await click(0);
  assert.equal(reads.length + requests.length, 0);
  settings.clear();
  SoundManager.playSound = () => null;
  await click(3391);
  assert.deepEqual(messages, ['请先开启游戏声音和武将配音。', '请先开启游戏声音和武将配音。', '这条语音暂不可用。']);
  assert.equal(channels.length, 0);
});

test('missing responses and HTML never reach the native decoder, GET can verify when HEAD is unavailable', async t => {
  const { click, window, channels, messages } = fixture(t);
  for (const code of [404, 200]) {
    window.fetch = async () => new Response(null, { status: code, headers: { 'content-type': 'text/html' } });
    await click(3391);
  }
  assert.deepEqual(messages, ['这条语音暂不可用。', '这条语音暂不可用。']);
  assert.equal(channels.length, 0);
  const calls = [];
  window.fetch = async (url, options) => {
    calls.push([url, options.method ?? 'GET', options.headers?.Range]);
    return options.method === 'HEAD' ? new Response(null, { status: 405 }) : audio();
  };
  await click(3391);
  const url = root + '229shendianwei/2skill1_1.mp3';
  assert.deepEqual(calls, [[url, 'HEAD', undefined], [url, 'GET', 'bytes=0-15']]);
  assert.equal(channels[0].url, url);
});

test('rapid switches and disposal abort in-flight clip checks and discard their late results', async t => {
  const { click, scope, window, channels, messages } = fixture(t);
  const requests = [];
  window.fetch = (url, { signal }) => new Promise(resolve => requests.push({ resolve, signal }));
  const one = click(3391);
  await Promise.resolve();
  const two = click(0);
  assert.equal(requests[0].signal.aborted, true);
  scope.dispose();
  assert.equal(requests[1].signal.aborted, true);
  for (const request of requests) request.resolve(audio());
  await Promise.all([one, two]);
  assert.equal(messages.length + channels.length, 0);
});

function battle(t) {
  const scope = new ResourceScope(), requests = [];
  t.after(() => scope.dispose());
  const state = { account: 'a', current: true };
  const general = { CardId: 229, DeadSoundUrl: 'original-death' };
  const seat = { IsSelf: true, GetGeneralBySkillIdOnlyId: () => general, GetSkillFromWhichGeneral: () => general };
  const target = { id: 229, isSelf: true, seat, general };
  const choice = { kind: 'upcoming', target };
  const ctx = {
    scope, native: { account: () => ({ id: state.account }) }, game: { getConfigData: () => data },
    window: { async fetch(url, options) { requests.push({ url, ...options }); return audio(); } },
  };
  const find = who => choice.voice && who === general ? choice : undefined;
  const bind = (id = entry.skinId) => bindUpcomingBattleVoice(ctx, choice, id, () => state.current);
  function skill(id = 3391, owner = 229) {
    const card = { ID: id, IsGeneral: true, GetSoundUrl: () => 'original-skill' };
    const result = playCrossVoice(seat, find, () => card.GetSoundUrl(), [card, undefined, { GeneralID: owner }]);
    assert.equal(card.GetSoundUrl(), 'original-skill');
    assert.equal(seat.GetSkillFromWhichGeneral(id), general);
    return result;
  }
  function death() {
    const result = playCrossDeath(seat, find, () => general.DeadSoundUrl, [general]);
    assert.equal(general.DeadSoundUrl, 'original-death');
    return result;
  }
  return { ctx, choice, state, requests, bind, skill, death };
}

test('battle uses verified clips only for the chosen self general and leaves seat ownership intact', async t => {
  const { choice, state, requests, bind, skill, death } = battle(t);
  const pending = bind();
  assert.equal(skill(), 'original-skill');
  assert.equal(death(), 'original-death');
  await pending;
  assert.equal(requests.length, 3);
  assert.ok(requests.every(r => r.method === 'HEAD' && r.credentials === 'omit' && r.redirect === 'error'));
  assert.equal(skill(), root + '229shendianwei/2skill1_1.mp3');
  assert.equal(skill(), root + '229shendianwei/2skill1_2.mp3');
  assert.equal(skill(3392), 'original-skill');
  assert.equal(skill(3391, 43), 'original-skill');
  assert.equal(death(), root + '229shendianwei/2dead01.mp3');
  assert.equal(choice.target.seat.IsSelf, true);
  state.current = false;
  assert.equal(skill(), 'original-skill');
  state.current = true;
  state.account = 'b';
  assert.equal(death(), 'original-death');
  choice.disposeVoice();
  assert.equal(choice.voice, undefined);
});

test('battle keeps original audio for missing files and uses only explicit shared IDs in the displayed form', async t => {
  const { ctx, bind, skill, death } = battle(t);
  const row = { CardID: '13,229', skinID: '1304;22901', skillID: '3391,3392', SkinStyle: 1 };
  ctx.game.getConfigData = () => ({ heromusic: [
    { ...row, resources1: 'bad', resources2: 'ok' }, { ...row, resources1: 'ok' },
    { ...row, SkinStyle: 2, resources1: 'other-form' },
    { ...row, key: 1, resources1: 'death' },
  ] });
  const seen = [];
  ctx.window.fetch = async url => {
    seen.push(url);
    return url.endsWith('/ok.mp3') ? audio() : new Response(null, { status: 404 });
  };
  await bind();
  assert.deepEqual(seen, ['bad', 'ok', 'death'].map(name => root + name + '.mp3'));
  assert.equal(skill(), root + 'ok.mp3');
  assert.equal(skill(3392), root + 'ok.mp3');
  assert.equal(skill(3393), 'original-skill');
  assert.equal(death(), 'original-death');
});

test('battle ignores other players, unrelated generals, stale selections and missing audio tables', async t => {
  for (const change of [
    f => { f.choice.target.isSelf = false; }, f => { f.choice.target.seat.IsSelf = false; },
    f => { f.choice.target.id = 43; }, f => { f.state.current = false; },
    f => { f.state.account = null; }, f => { f.choice.kind = 'mobile'; },
    f => { f.ctx.game.getConfigData = () => null; },
  ]) {
    const f = battle(t);
    change(f);
    await f.bind();
    assert.equal(f.requests.length, 0);
    assert.equal(f.skill(), 'original-skill');
    assert.equal(f.death(), 'original-death');
  }
});

test('switching or disabling aborts the current batch and prevents any later voice requests', async t => {
  for (const disable of [f => f.ctx.scope.dispose(), f => f.choice.disposeVoice()]) {
    const f = battle(t), pending = [];
    f.ctx.game.getConfigData = () => ({ heromusic: [
      ...Array.from({ length: 8 }, (_, i) => ({ CardID: 229, skinID: 22901, skillID: 3391, resources1: 'voice' + i })),
    ] });
    f.ctx.window.fetch = (url, { signal }) => new Promise(resolve => pending.push({ signal, resolve }));
    const ready = f.bind();
    await Promise.resolve();
    assert.equal(pending.length, 3);
    disable(f);
    for (const job of pending) {
      assert.equal(job.signal.aborted, true);
      job.resolve(audio());
    }
    await ready;
    assert.equal(pending.length, 3);
    assert.equal(f.skill(), 'original-skill');
  }
});
