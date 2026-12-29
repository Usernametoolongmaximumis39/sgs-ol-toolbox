import assert from 'node:assert/strict';
import test from 'node:test';
import { createGameAdapter } from '../src/core/game.js';
import { ResourceScope } from '../src/core/resources.js';
import { Settings } from '../src/core/storage.js';
import { createLocalSkins } from '../src/plugins/skins/local.js';
import { createLocalShow } from '../src/plugins/skins/local-show.js';

function table(t) {
  const scope = new ResourceScope();
  t.after(() => { if (!scope.closed) assert.deepEqual(scope.dispose(), []); });
  const counts = { stage: 0, roster: 0, settings: 0, viewer: 0 };
  const values = new Map();
  const settings = new Settings({
    getItem(key) { counts.settings++; return values.get(key); },
    setItem(key, value) { values.set(key, value); },
  }).namespace('skins');
  const seats = Array.from({ length: 8 }, (_, index) => {
    const events = new Set();
    const seat = {
      IsSelf: !index, IsFull: true, Index: index, IsFaceUp: () => true,
      General: { SkinId: 0 }, GeneralId: index + 1, General2: { SkinId: 0 }, General2Id: index + 101,
      on(type) { events.add(type); }, off(type) { events.delete(type); },
    };
    const avatar = generalCard => ({ generalCard, skinItemID: 0, SetSkin(id) { this.skinItemID = id; } });
    return { seat, events, seatAvatar: avatar(seat.General), seatAvatarFu: avatar(seat.General2) };
  });
  const scene = { SceneName: 'GameScene', SelfSeatUi: seats[0],
    seatContainer: { get seatUIs() { counts.roster++; return seats; } } };
  const layer = scene.parent = { name: 'SceneLayer', _children: [scene], render() { return 'paint'; },
    get numChildren() { return this._children.length; }, getChildAt(i) { return this._children[i]; } };
  const stage = layer.parent = { get _children() { counts.stage++; return [layer]; }, render() { return layer.render(); } };
  const win = Object.assign(new EventTarget(), { document: new EventTarget(), Laya: { stage }, AbortController,
    GameContext: { IsViewerOrReplay() { counts.viewer++; return false; } } });
  const game = createGameAdapter(win);
  game.recoverNativeGrade = () => {};
  const ctx = { scope, game, settings, window: win, native: { account: () => ({ id: '41' }) } };
  return { ctx, scene, stage, seats, counts, reset() { for (const key in counts) counts[key] = 0; } };
}

test('an eight-player dual-general refresh shares the scene, roster and other-player policy within one pass', t => {
  const { ctx, seats, scene, counts, reset } = table(t);
  ctx.settings.set('unlockSkin', true);
  ctx.settings.set('otherPlayers', true);
  const local = createLocalSkins(ctx);
  reset();
  for (let i = 0; i < 32; i++) assert.equal(local.refresh().length, 16);
  t.diagnostic(JSON.stringify(counts));
  assert.equal(counts.stage, 32);
  assert.equal(counts.roster, 32);
  assert.equal(counts.viewer, 32);
  assert.ok(seats.every(ui => ui.events.has('GENERAL_SKIN_CHANGED')));
  scene.IsViewer = true;
  local.refresh();
  assert.ok(seats[0].events.has('GENERAL_SKIN_CHANGED'));
  assert.ok(seats.slice(1).every(ui => !ui.events.size));
  scene.IsViewer = false;
  seats[1].seat.IsFaceUp = () => false;
  assert.equal(local.refresh().length, 14);
  assert.equal(seats[1].events.size, 0);
  assert.ok(seats[2].events.has('GENERAL_SKIN_CHANGED'));
});

test('steady scene paints avoid storage reads and detect a rebound avatar before the next seat poll', t => {
  const { ctx, seats, stage, scene, counts, reset } = table(t);
  ctx.settings.set('unlockSkin', true);
  const original = stage.render;
  createLocalSkins(ctx);
  stage.render();
  reset();
  for (let i = 0; i < 600; i++) assert.equal(stage.render(), 'paint');
  t.diagnostic(JSON.stringify(counts));
  assert.equal(counts.settings, 0);
  assert.equal(counts.stage, 0);
  assert.equal(counts.roster, 0);
  seats[0].seatAvatar = { ...seats[0].seatAvatar };
  stage.render();
  assert.equal(counts.roster, 1);
  ctx.settings.set('unlockFifthGradeEffects', true);
  stage.render();
  reset();
  seats[0].seat.General.Gradation = 1;
  stage.render();
  assert.equal(counts.roster, 1);
  scene.parent._children.push({ SceneName: 'HallScene', parent: scene.parent });
  stage.render();
  assert.ok(counts.stage > 0);
  assert.ok(seats.every(ui => ui.events.size === 0));
  assert.deepEqual(ctx.scope.dispose(), []);
  assert.equal(stage.render, original);
});

test('idle local show avoids manager probes and still applies and restores a newly saved avatar', t => {
  const { ctx } = table(t);
  const user = { ClientId: 41 };
  const avatar = { data: user, RefreshShow() { this.ids = null; }, UpdateSkinShow() {}, UpdateAvatarShow(...ids) { this.ids = ids; } };
  user._events = { UPDATE_SGX_SHOW: { caller: avatar } };
  const manager = { GetBagSuitNum() {}, IsSkinShow: () => false };
  let probes = 0;
  ctx.game.getSelf = () => user;
  ctx.game.getServerProxy = () => { probes++; return { _events: { ClientSanguoxiuTypeCountRep: { caller: manager } } }; };
  const refresh = createLocalShow(ctx);
  for (let i = 0; i < 100; i++) refresh();
  t.diagnostic('idle proxy probes = ' + probes);
  assert.equal(probes, 0);
  const ids = [400101, 300101, 500101];
  ctx.settings.set('show:41', ids);
  refresh();
  assert.deepEqual(avatar.ids, ids);
  ctx.settings.set('show:41', null);
  refresh();
  assert.equal(avatar.ids, null);
});

test('the seat poll picks up another tab’s settings without a same-tab notification', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { ctx, seats, stage, counts, reset } = table(t);
  const otherTab = new Settings(ctx.settings.storage).namespace('skins');
  ctx.settings.set('unlockSkin', true);
  const original = stage.render;
  createLocalSkins(ctx);
  stage.render();
  otherTab.set('otherPlayers', true);
  otherTab.set('unlockFifthGradeEffects', true);
  assert.equal(seats[1].events.size, 0);
  t.mock.timers.tick(300);
  assert.ok(seats[1].events.has('GENERAL_SKIN_CHANGED'));
  stage.render();
  reset();
  seats[0].seat.General.Gradation = 2;
  stage.render();
  assert.equal(counts.roster, 1);
  otherTab.set('otherPlayers', false);
  otherTab.set('unlockFifthGradeEffects', false);
  otherTab.set('unlockSkin', false);
  t.mock.timers.tick(300);
  assert.equal(stage.render, original);
  assert.ok(seats.every(ui => !ui.events.size));
});
