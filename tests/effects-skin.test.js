import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createEffectController } from '../src/plugins/effects/native.js';

const NEW_HIT = 'res/runtime/pc/animate/skinEffectSmall/101_2/jineng02.json';
const OLD_HIT = 'res/runtime/pc/animate/skillEffect/101/333/jineng02.sk';

function fixture(t, flags = {}) {
  class Effect {
    alpha = 0.9;
    InitEffect(url) { this.effectUrl = url; this.alpha = 0.7; }
  }
  const layer = () => ({ _children: [], addChild(node) { node.parent = this; this._children.push(node); return node; } });
  const scene = layer();
  class Seat {
    effectSprite = layer();
    idle = true;
    constructor(own, id) { this.seat = { IsSelf: own, SkinItemID: id }; }
    addGameSceneEffect(node) { return scene.addChild(node); }
    onPlayNewSpEffect(type, _event, _skill, preview) {
      this.playingNewSpType = type;
      this.playingNewSpEffect = new Effect();
      this.newFullScreenEffect = new Effect();
      if (!preview && type !== 4) this.onLoadSpineComplete();
      return type;
    }
    onLoadSpineComplete() { this.idle = false; }
    playNewFullScreenEffectOnce() { this.newFullScreenEffect.InitEffect('quanping.json'); }
    playGeneralSpEffect() { this.outAvatarEffect = new Effect(); return true; }
    loadSkinHasSkillComplete() { this.skinSkillEffect = new Effect(); return 'loaded'; }
    showSkinEffect() { this.spSkinRoundEffect = new Effect(); }
    skinInWindowLoaded() { this.skinRoundEffect = new Effect(); }
    ddzGongJiImgLoaded() {
      this.animDdzGongJi = new Effect();
      this.addGameSceneEffect(this.animDdzGongJi);
      this.animDdzGongJi.InitEffect('ddzGongJi.sk');
    }
    getEffectByUrl() { return new Effect(); }
    generalSpEffectStop1(event, skill, url) {
      this.outAvatarEffect = null;
      return event.targets.map(target => target.skill_Hurt({ skill, url }));
    }
    skill_Hurt({ url }) {
      const hit = this.getEffectByUrl(url);
      this.effectSprite.addChild(hit);
      hit.InitEffect(url);
      return hit;
    }
    generalSpEffectStop2(_event, _skill, url) {
      const node = this.getEffectByUrl(url);
      this.addGameSceneEffect(node);
      node.InitEffect(url);
      return node;
    }
  }
  const self = new Seat(true, 101), other = new Seat(false, 202), unknown = new Seat(undefined, 303);
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const controller = createEffectController({
    window: { Laya: { stage: scene } }, scope,
    game: { getScene: () => scene, getSeatUIs: () => [self, other, unknown],
      getClass: name => name === 'BaseEffect' ? Effect : undefined },
    settings: { get: key => flags[key], set() {} },
  });
  return { controller, self, other, unknown, Effect, Seat };
}

test('skin effects: action, delayed fullscreen, skill-only transitions and explicit previews stay independent', t => {
  const { controller, self, other, unknown } = fixture(t, { selfSkin: true });
  assert.equal(self.onPlayNewSpEffect(3), 3);
  assert.equal(self.playingNewSpEffect.alpha, 0);
  assert.equal(self.idle, true);
  self.playNewFullScreenEffectOnce();
  assert.equal(self.newFullScreenEffect.alpha, 0);
  other.onPlayNewSpEffect(1); unknown.onPlayNewSpEffect(1);
  assert.equal(other.idle, false);
  assert.equal(unknown.playingNewSpEffect.alpha, 0.9);
  controller.setEnabled('otherSkin', true);
  assert.equal(unknown.playingNewSpEffect.alpha, 0);
  self.onPlayNewSpEffect(2, null, null, { preview: true });
  controller.refresh();
  assert.equal(self.playingNewSpEffect.alpha, 0.9);
  assert.equal(self.newFullScreenEffect.alpha, 0.9);
  controller.setMany({ selfSkin: false, otherSkin: false, skill: true });
  for (const type of [1, 3, 2, 4, 5]) {
    assert.equal(self.onPlayNewSpEffect(type), type);
    controller.refresh();
    assert.equal(self.playingNewSpEffect.alpha, type === 1 || type === 3 ? 0.9 : 0);
  }
  controller.setEnabled('skill', false);
  assert.equal(self.playingNewSpEffect.alpha, 0.9);
  assert.equal(self.newFullScreenEffect.alpha, 0.9);
});

test('skin effects: STOPPED and Skill follow-ups belong to the caster across targets and scene layers', t => {
  const { controller, self, other, unknown, Seat } = fixture(t, { selfSkin: true, trick: true });
  assert.equal(self.playGeneralSpEffect(), true);
  assert.equal(self.outAvatarEffect.alpha, 0);
  const stop = self.generalSpEffectStop1.bind(self, { targets: [other, unknown] }, {}, OLD_HIT);
  controller.refresh();
  const [first, second] = stop();
  assert.equal(self.outAvatarEffect, null);
  const scene = self.generalSpEffectStop2({}, {}, NEW_HIT);
  const [reverse] = other.generalSpEffectStop1({ targets: [self] }, {}, OLD_HIT);
  assert.equal(reverse.alpha, 0.7);
  for (const node of [first, second, scene]) {
    node.alpha = 0.6;
    assert.equal(node.alpha, 0);
  }
  controller.refresh();
  assert.deepEqual([first.alpha, second.alpha, scene.alpha, reverse.alpha], [0, 0, 0, 0.7]);
  controller.setMany({ selfSkin: false, otherSkin: true });
  assert.deepEqual([first.alpha, second.alpha, scene.alpha, reverse.alpha], [0.6, 0.6, 0.6, 0]);
  controller.dispose();
  assert.equal(reverse.alpha, 0.7);
  assert.equal(self.generalSpEffectStop1, Seat.prototype.generalSpEffectStop1);
  assert.equal(other.getEffectByUrl, Seat.prototype.getEffectByUrl);
});

test('skin effects: saved callbacks, ambiguous casters and failures do not attribute hits to the target', t => {
  const { controller, self, other, Effect } = fixture(t);
  const saved = self.generalSpEffectStop1.bind(self, { targets: [other] }, {}, NEW_HIT);
  controller.setEnabled('selfSkin', true);
  assert.equal(saved()[0].alpha, 0);
  other.seat.SkinItemID = 101;
  self.outAvatarEffect = self.addGameSceneEffect(new Effect());
  self.outAvatarEffect.InitEffect(OLD_HIT.replace('jineng02', 'jineng01'));
  controller.refresh();
  assert.equal(self.outAvatarEffect.alpha, 0);
  assert.throws(() => self.generalSpEffectStop1({ get targets() { throw new Error('stop'); } }, {}, NEW_HIT), /stop/);
  assert.equal(saved()[0].alpha, 0.7);
  controller.setEnabled('otherSkin', true);
  assert.equal(saved()[0].alpha, 0);
  assert.equal(other.skill_Hurt({ url: 'res/runtime/pc/animate/skinEffectSmall/101/daiji.json' }).alpha, 0.7);
});

test('skin effects: asynchronous limited/awakened and round entrances retain the active-turn marker', t => {
  const { controller, self, other, Effect } = fixture(t, { otherSkin: true });
  other.skinRoundEffectList = [new Effect()];
  for (const ui of [self, other]) {
    assert.equal(ui.loadSkinHasSkillComplete(), 'loaded');
    ui.showSkinEffect(); ui.skinInWindowLoaded();
    for (const effect of [ui.skinSkillEffect, ui.spSkinRoundEffect, ui.skinRoundEffect]) {
      assert.equal(effect.alpha, ui === other ? 0 : 0.9);
    }
  }
  controller.setMany({ otherSkin: false, skill: true });
  assert.equal(other.skinRoundEffectList[0].alpha, 0.9);
  for (const ui of [self, other]) {
    assert.equal(ui.skinSkillEffect.alpha, 0);
    assert.equal(ui.skinRoundEffect.alpha, 0.9);
    assert.equal(ui.spSkinRoundEffect.alpha, 0.9);
  }
});

test('skin effects: generic normal and dual-general skill layers are blocked only by skill', t => {
  const { controller, self, Effect } = fixture(t, { skill: true });
  const generic = () => Object.assign(new Effect(), { poolName: 'GeneralSkillEffect' });
  const main = self.addGameSceneEffect(generic()), deputy = self.effectSprite.addChild(generic());
  assert.equal(main.alpha, 0); assert.equal(deputy.alpha, 0);
  assert.equal(self.addGameSceneEffect(Object.assign(new Effect(), { poolName: 'EquipSkillEffect' })).alpha, 0.9);
  controller.setMany({ skill: false, selfSkin: true, otherSkin: true });
  assert.equal(main.alpha, 0.9); assert.equal(deputy.alpha, 0.9);
  assert.equal(self.addGameSceneEffect(generic()).alpha, 0.9);
});

test('skin effects: old loaded callbacks, pre-existing hits and detached second stages survive reconfiguration', t => {
  const { controller, self, other, Effect } = fixture(t);
  const loaded = self.ddzGongJiImgLoaded.bind(self);
  const existing = other.skill_Hurt({ url: OLD_HIT });
  controller.setMany({ selfSkin: true, trick: true });
  assert.equal(existing.alpha, 0);
  loaded();
  assert.equal(self.animDdzGongJi.alpha, 0);
  self.skinRoundEffect = new Effect();
  self.addGameSceneEffect(self.skinRoundEffect);
  assert.equal(self.skinRoundEffect.alpha, 0);
  const detached = self.getEffectByUrl(NEW_HIT);
  detached.InitEffect(NEW_HIT);
  assert.equal(detached.alpha, 0);
  controller.setMany({ selfSkin: false, skill: true });
  assert.equal(detached.alpha, 0);
  assert.equal(self.animDdzGongJi.alpha, 0);
  assert.equal(self.skinRoundEffect.alpha, 0.9);
  detached.InitEffect('other.sk');
  assert.equal(detached.alpha, 0.7);
});
