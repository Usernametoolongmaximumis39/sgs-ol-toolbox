import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createEffectController, EFFECT_LEVELS } from '../src/plugins/effects/native.js';
import { classifyChain } from '../src/plugins/effects/chain.js';

const plot = 'Plot_tiesuolianhuan';
const stateUrl = 'res/assets/animate/game/skill/jinnang/tiesuo02.sk';

function fixture(t, { exposeBase = true, flags = { trick: true } } = {}) {
  class BaseEffect {
    alpha = 0.85;
    player = { state: 0 };
    events = new Map();
    InitEffect(url, ani, loop) { this.effectUrl = url; this.nameOrIndex = ani; this.loop = loop; }
    playEffect() { this.player.state = 2; return 'playing'; }
    once(type, caller, callback) { assert.equal(type, 'stopped'); this.events.set(caller, callback); }
    off(type, caller, callback) {
      assert.equal(type, 'stopped');
      if (this.events.get(caller) === callback) this.events.delete(caller);
    }
    stop() {
      this.player.state = 0;
      for (const [caller, fn] of [...this.events]) { this.events.delete(caller); fn.call(caller); }
    }
  }
  class SeatStateEffect extends BaseEffect {
    PlayStateEffect(ani, stay) {
      this.effectUrl = stateUrl;
      this.nameOrIndex = ani;
      this.animateStay = stay;
      return this.playEffect();
    }
    PlayPromptEffect() { this.nameOrIndex = 'play3'; this.animateStay = true; return this.playEffect(); }
  }
  const stateEffectSprite = { _children: [], addChild(node) { this._children.push(node); return node; } };
  const effectCtrl = {
    effectDic: { _maps: {} },
    ShowEffectByData(data, layer, name, params) {
      const node = new BaseEffect();
      node.effectName = name;
      node.EffectData = data;
      node.InitEffect('res/assets/animate/game/neweffect/' + data.EffectPath + '.sk', data.AniName || 'play', data.IsLoop);
      node.playEffect();
      node.once('stopped', params, params.EndTrigger);
      params.HitTrigger();
      this.effectDic._maps[name] = [node];
      return node;
    },
  };
  const seat = { EffectCtrl: effectCtrl, stateEffectSprite };
  const scene = {};
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const controller = createEffectController({
    window: { Laya: { stage: { _children: [scene] } } }, scope,
    settings: { get: key => flags[key], set(key, value) { flags[key] = value; } },
    game: { getClass: name => exposeBase && name === 'BaseEffect' ? BaseEffect : null,
      getScene: () => scene, getSeatUIs: () => [seat] },
  });
  return { BaseEffect, SeatStateEffect, stateEffectSprite, effectCtrl, controller, scope };
}

test('chain: preserve the loop, ambiguous legacy states and unrelated resources', () => {
  assert.equal(classifyChain(plot, 'tiesuo04', 'play4', true), '');
  assert.equal(classifyChain(plot, '', 'play4'), '');
  assert.equal(classifyChain(plot, 'tiesuo01', 'play2', true), '');
  assert.equal(classifyChain(plot, 'tiesuo01'), '');
  assert.equal(classifyChain(plot, '', 'idle'), '');
  assert.equal(classifyChain('EF_Plot_tiesuo', 'tiesuo01'), '');
  assert.equal(classifyChain('EF_Plot_TSLH2', 'tiesuo01'), '');
  assert.equal(classifyChain('EF_Plot_tiesuo_02_Unknown'), '');
  assert.equal(classifyChain('Plot_juedou', 'juedou'), null);
  assert.equal(classifyChain('skinInfo_dynamic_lianzi_duan'), null);
  assert.equal(classifyChain('res/assets/animate/game/skill/jinnang/tiesuo_shouji'), 'trick');
  assert.equal(classifyChain('pictures/skill/card/tiesuolianhuan01'), null);
});

for (const mode of ['trick', 'level 5']) test('chain: hide cast, apply, release and elemental breaks with ' + mode, t => {
  const flags = mode === 'trick' ? { trick: true } : Object.fromEntries(EFFECT_LEVELS[5].keys.map(key => [key, true]));
  const { controller, effectCtrl } = fixture(t, { flags });
  let hits = 0, ends = 0;
  const params = { HitTrigger: () => hits++, EndTrigger: () => ends++ };
  const rows = [
    ['tiesuo', plot], ['tiesuo01', plot, 'play2'], ['tiesuo01Back', plot, 'play3'],
    ['tiesuo04', plot, 'play4', true], ['tiesuo03', plot, 'play5'],
    ...['H', 'L', 'B'].map(letter => ['tiesuo02' + letter, 'EF_Plot_tiesuo_02_' + letter]),
  ];
  const nodes = rows.map(([name, EffectPath, AniName, IsLoop]) => {
    const data = Object.freeze({ EffectPath, AniName, IsLoop });
    const node = effectCtrl.ShowEffectByData(data, 1, name, params);
    assert.equal(node.alpha, IsLoop ? 0.85 : 0, name);
    assert.equal(node.EffectData, data);
    return node;
  });
  assert.equal(hits, rows.length);
  assert.equal(ends, 0);
  controller.refresh();
  nodes.forEach((node, i) => assert.equal(node.alpha, rows[i][3] ? 0.85 : 0, rows[i][0]));
  controller.setEnabled('trick', false);
  for (const node of nodes) { assert.equal(node.alpha, 0.85); node.stop(); }
  assert.equal(ends, rows.length);
});

test('chain: BaseEffect catches direct 2D card playback and pooled 3D animation changes', t => {
  const { BaseEffect } = fixture(t);
  for (const file of ['tiesuolianhuan01', 'TeQuan_tiesuo']) {
    const card = new BaseEffect();
    card.effectUrl = 'res/assets/animate/game/skill/card/' + file + '.sk?v=42';
    assert.equal(card.playEffect(), 'playing');
    assert.equal(card.alpha, 0);
  }
  const node = new BaseEffect();
  const url = 'res/assets/animate/game/neweffect/' + plot + '.sk';
  for (const [ani, loop, expected] of [['play2', false, 0], ['play4', true, 0.85], ['play5', false, 0], ['idle', false, 0.85]]) {
    node.InitEffect(url, ani, loop);
    node.playEffect();
    assert.equal(node.alpha, expected, ani);
  }
});

for (const exposeBase of [false, true]) test('chain: 2D state keeps its last frame and original callbacks, exposed BaseEffect=' + exposeBase, t => {
  const { controller, stateEffectSprite, SeatStateEffect } = fixture(t, { exposeBase });
  const node = stateEffectSprite.addChild(new SeatStateEffect());
  let stops = 0;
  node.once('stopped', node, () => stops++);
  assert.equal(node.PlayStateEffect('play', true), 'playing');
  node.alpha = 0.63;
  controller.refresh();
  assert.equal(node.alpha, 0);
  assert.equal(node.events.size, 2);
  assert.equal(stops, 0);
  node.stop();
  controller.refresh();
  assert.equal(node.alpha, 0.63);
  assert.equal(stops, 1);
  assert.equal(node.PlayPromptEffect(), 'playing');
  assert.equal(node.alpha, 0);
  node.stop();
  assert.equal(node.alpha, 0.63);
  for (const ani of ['play4', 'play5', 'play6', 'play7']) {
    node.PlayStateEffect(ani, false);
    assert.equal(node.alpha, 0, ani);
    assert.equal(node.events.size, 0);
  }
  controller.setEnabled('trick', false);
  assert.equal(node.alpha, 0.63);
  assert.equal(node.PlayStateEffect('play', true), 'playing');
  assert.equal(node.alpha, 0.63);
});

test('chain: stop handlers belong to one playback and cannot unmask a subsequent break', t => {
  const { controller, stateEffectSprite, SeatStateEffect, scope } = fixture(t);
  const node = stateEffectSprite.addChild(new SeatStateEffect());
  node.PlayStateEffect('play', true);
  const stale = [...node.events.values()][0];
  node.PlayStateEffect('play5', false);
  assert.equal(node.events.size, 0);
  stale();
  assert.equal(node.alpha, 0);
  controller.setEnabled('trick', false);
  node.PlayStateEffect('play', true);
  controller.setEnabled('trick', true);
  assert.equal(node.events.size, 1);
  assert.equal(node.alpha, 0);
  scope.dispose();
  assert.equal(node.events.size, 0);
  assert.equal(node.alpha, 0.85);
  node.PlayPromptEffect();
  assert.equal(node.alpha, 0.85);
});

test('chain: loading, switching options and rescanning the stopped frame leave no stale mask', t => {
  const { controller, stateEffectSprite, SeatStateEffect } = fixture(t, { exposeBase: false });
  const node = stateEffectSprite.addChild(new SeatStateEffect());
  node.inited = false;
  node.playEffect = () => 'loading';
  assert.equal(node.PlayStateEffect('play', true), 'loading');
  assert.equal(node.alpha, 0);
  controller.setEnabled('sha', true);
  assert.equal(node.events.size, 1);
  assert.equal(node.alpha, 0);
  node.inited = true;
  node.player.state = 2;
  node.stop();
  controller.setEnabled('trick', false);
  controller.setEnabled('trick', true);
  controller.refresh();
  assert.equal(node.alpha, 0.85);
  assert.equal(node.events.size, 0);
  node.PlayPromptEffect(); // No actual playback in this fixture.
  assert.equal(node.alpha, 0.85);
  assert.equal(node.events.size, 0);
});
