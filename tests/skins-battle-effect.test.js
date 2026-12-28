import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { isBattleSkinEffectBlocked, listenBattleSkinEffect } from '../src/shared/battle-skin-effect.js';
import { allowsSkinEffects, createYjcmEffects, yjcmBattleEvents } from '../src/plugins/skins/yjcm-effects.js';
import { playMobileBattleEffect } from '../src/plugins/skins/mobile-effects.js';

function setup(t) {
  const { window } = new JSDOM('');
  const scope = new ResourceScope(), context = { ShowGameSkinEffects: true }, added = [];
  const scene = { globalToLocal: point => point, addChild(layer) { added.push(layer.name); } };
  window.Laya = {
    Point: class { constructor(x, y) { this.x = x; this.y = y; } },
    Sprite: class { destroy() { this.destroyed = true; } },
    stage: { width: 1280, height: 720, localToGlobal: point => point },
  };
  const ctx = { window, scope, game: { getClass: () => context, getScene: () => scene } };
  const target = { seat: { IsSelf: true }, avatar: { localToGlobal: point => point, height: 270, width: 229 } };
  t.after(() => { scope.dispose(); window.close(); });
  return { ctx, target, context, added };
}

test('battle skin actions use only a validated side and action string and release the listener with its scope', t => {
  const { ctx } = setup(t);
  const details = [], decisions = [];
  ctx.window.addEventListener('sgs:before-battle-skin-effect', event => details.push(event.detail));
  assert.equal(isBattleSkinEffectBlocked(ctx, false, 'attack'), false);
  listenBattleSkinEffect(ctx, (own, kind) => { decisions.push([own, kind]); return own === false; });
  for (const kind of ['enter', 'transition', 'attack', 'dodge', 'skill']) {
    assert.equal(isBattleSkinEffectBlocked(ctx, false, kind), true);
    assert.equal(isBattleSkinEffectBlocked(ctx, true, kind), false);
    assert.equal(isBattleSkinEffectBlocked(ctx, undefined, kind), false);
    assert.deepEqual(decisions.slice(-3), [[false, kind], [true, kind], [undefined, kind]]);
    assert.deepEqual(details.slice(-3), ['other/' + kind, 'self/' + kind, 'unknown/' + kind]);
  }
  for (const detail of ['other/idle', 'other/skill/', 'other/skill/12', 'x/attack', { kind: 'skill' }]) {
    assert.equal(ctx.window.dispatchEvent(new ctx.window.CustomEvent('sgs:before-battle-skin-effect',
      { cancelable: true, detail })), true);
  }
  assert.equal(isBattleSkinEffectBlocked(ctx, false, 'preview'), false);
  assert.equal(isBattleSkinEffectBlocked({}, true, 'attack'), false);
  ctx.scope.dispose();
  assert.equal(isBattleSkinEffectBlocked(ctx, false, 'attack'), false);
  assert.equal(decisions.length, 15);
});

for (const source of ['mobile', 'yjcm']) test(source + ' canceled skills cannot fall back to a converted Slash', t => {
  const { ctx, target } = setup(t), seen = [];
  target.general = {};
  target.seat.GetGeneralBySkillIdOnlyId = () => target.general;
  listenBattleSkinEffect(ctx, (own, action) => { seen.push([own, action]); return action === 'skill'; });
  const effects = createYjcmEffects(ctx, target, () => true);
  t.after(effects.dispose);
  const choice = { target, playYjcmEffect(kind) {
    return source === 'mobile' ? playMobileBattleEffect(ctx, choice, undefined, kind) :
      effects.play({}, undefined, kind);
  } };
  const events = yjcmBattleEvents(ctx, target.seat, () => [choice]);
  events.skillEffect({ Skill: { ID: 92, UsedVirtualSkill: { ID: 1, CardUseType: 1 } } });
  assert.deepEqual(seen, [[true, 'skill']]);
});

test('mobile tracks the triggering action separately from its clip and rechecks delayed audio', t => {
  const { ctx, context, target } = setup(t), calls = [];
  let active;
  const choice = { target, portrait: { playMobileEffect(plan, options) {
    active?.onFinish();
    active = options;
    calls.push([plan.key, options.kind]);
    return true;
  } } };
  const clip = { key: 'mobile:attack' };
  let block = true;
  listenBattleSkinEffect(ctx, (own, action) => block && own === true && ['skill', 'transition'].includes(action));
  playMobileBattleEffect(ctx, choice, clip, 'skill');
  playMobileBattleEffect(ctx, choice, { key: 'mobile:enter' }, 'transition');
  playMobileBattleEffect(ctx, choice, clip, 'attack');
  assert.deepEqual(calls, [['mobile:attack', 'attack']]);
  assert.equal(choice.mobileEffectKind, 'attack');
  block = false;
  playMobileBattleEffect(ctx, choice, clip, 'skill');
  assert.ok(active.volume() > 0);
  block = true;
  assert.equal(active.volume(), 0);
  assert.equal(allowsSkinEffects(ctx, target, choice.mobileEffectKind), false);
  active.onFinish();
  assert.equal(choice.mobileEffectKind, undefined);
  assert.equal(allowsSkinEffects(ctx, target), true);
  context.ShowGameSkinEffects = false;
  assert.equal(playMobileBattleEffect(ctx, choice, clip, 'attack'), false);
  context.ShowGameSkinEffects = true;
  block = false;
  playMobileBattleEffect(ctx, choice, { key: 'mobile:enter' }, 'transition');
  assert.deepEqual(calls.at(-1), ['mobile:enter', 'enter']);
  assert.equal(choice.mobileEffectKind, 'transition');
});

test('Yjcm rechecks the filter before mounting a ready layer and never classifies an unknown seat as other', async t => {
  const { ctx, target, added } = setup(t);
  target.seat.IsSelf = false;
  let block = false;
  listenBattleSkinEffect(ctx, own => block && own === false);
  const effects = createYjcmEffects(ctx, target, () => true);
  t.after(effects.dispose);
  const play = () => effects.play({}, { clips: [] }, 'dodge', { effectAnchor: () => null });
  play();
  block = true;
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(added, []);
  play();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(added, []);
  delete target.seat.IsSelf;
  target.isSelf = false;
  play();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(added, ['sgs-yjcm-dodge']);
});
