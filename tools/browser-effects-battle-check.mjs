// Native Laya sprites, accessors and event dispatcher. Synthetic seat and
// controller objects keep this exercise offline and independent of accounts.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const output = 'test-results/effects-battle';
await mkdir(output, { recursive: true });
const engine = process.env.SGS_LAYA_CORE || path.join(process.env.TEMP, 'sgsres/game/laya.core.min.js');
const source = await build({ stdin: { contents: `
  export { createEffectController, EFFECT_LEVELS } from './src/plugins/effects/native.js';
  export { ResourceScope } from './src/core/resources.js';
  export { playMobileBattleEffect } from './src/plugins/skins/mobile-effects.js';
`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', globalName: 'Fixture' });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 480, height: 64 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addScriptTag({ path: engine });
  await page.addScriptTag({ content: source.outputFiles[0].text });
  await page.evaluate(() => {
    Laya.init(480, 64);
    Laya.stage.bgColor = '#101010';
    const scene = Laya.stage.addChild(new Laya.Sprite());
    const layer = () => scene.addChild(new Laya.Sprite());
    class Effect extends Laya.Sprite {
      constructor(index) {
        super();
        this.pos(60 * index + 8, 10);
        this.graphics.drawRect(0, 0, 44, 44, '#f2ce77');
      }
      InitEffect(url, animation, loop) {
        this.effectUrl = url; this.nameOrIndex = animation; this.loop = loop;
      }
      playEffect() { this.event(Laya.Event.START); }
    }
    const data = new Map();
    const stats = { hits: 0, ends: 0, mobile: 0 };
    const effects = {
      effectDic: new Map(),
      ShowEffectByData(data, index, name) {
        const node = scene.addChild(new Effect(index));
        node.EffectData = data;
        node.effectName = name;
        node.once(Laya.Event.START, stats, () => stats.hits++);
        node.once(Laya.Event.STOPPED, stats, () => stats.ends++);
        node.InitEffect(data.EffectPath, data.AniName, data.IsLoop);
        node.playEffect();
        this.effectDic.set(name, [node]);
        return node;
      },
    };
    function seat(isSelf) {
      return {
        seat: { IsSelf: isSelf }, effectSprite: layer(), stateEffectSprite: layer(), effectCtrl: effects,
        onPlayNewSpEffect(type) {
          this.playingNewSpType = type;
          this.playingNewSpEffect = this.effectSprite.addChild(new Effect(isSelf ? 4 : 5));
        },
        getEffectByUrl() { return new Effect(6); },
        generalSpEffectStop1(target, _skill, url) {
          const hit = target.effectSprite.addChild(target.getEffectByUrl(url));
          hit.InitEffect(url, 'JiNeng', false);
          return hit;
        },
      };
    }
    const caster = seat(true), victim = seat(false);
    const scope = new Fixture.ResourceScope();
    const ctx = { window, scope, settings: { get: key => data.get(key), set: (key, value) => data.set(key, value) },
      game: { getScene: () => scene, getSeatUIs: () => [caster, victim], getClass: () => null } };
    const control = Fixture.createEffectController(ctx);
    const mobile = () => Fixture.playMobileBattleEffect(ctx,
      { target: caster, portrait: { playMobileEffect() { stats.mobile++; return true; } } },
      { key: 'mobile:special' }, 'skill');
    control.setMany(Object.fromEntries(Fixture.EFFECT_LEVELS[5].keys.map(key => [key, true])));
    const plot = 'Plot_tiesuolianhuan';
    const cast = effects.ShowEffectByData({ EffectPath: plot }, 0, 'tiesuo');
    const chain = effects.ShowEffectByData({ EffectPath: plot, AniName: 'play2' }, 1, 'tiesuo01');
    const loop = effects.ShowEffectByData({ EffectPath: plot, AniName: 'play4', IsLoop: true }, 2, 'tiesuo04');
    const state = victim.stateEffectSprite.addChild(new Effect(3));
    state.animateStay = true;
    state.InitEffect('res/assets/animate/game/skill/jinnang/tiesuo02.sk', 'play', false);
    state.playEffect();
    caster.onPlayNewSpEffect(2);
    victim.onPlayNewSpEffect(3);
    const hit = caster.generalSpEffectStop1(victim, {}, '/animate/skinEffectNew/101/jineng02.json');
    const idle = victim.effectSprite.addChild(new Effect(7));
    mobile();
    control.refresh();
    window.battle = { control, scope, stats, state, mobile, cast, chain, loop,
      nodes: [cast, chain, loop, state, caster.playingNewSpEffect, victim.playingNewSpEffect, hit, idle] };
  });
  const samples = {};
  async function check(label, expected) {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const png = await page.screenshot({ path: path.join(output, label + '.png') });
    const sample = await page.evaluate(async bytes => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + bytes;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      return { alpha: battle.nodes.map(n => n.alpha),
        pixels: battle.nodes.map((_, i) => Number(ctx.getImageData(i * 60 + 30, 32, 1, 1).data[0] > 128)) };
    }, png.toString('base64'));
    assert.deepEqual(sample.alpha, expected, label + ' alpha');
    assert.deepEqual(sample.pixels, expected, label + ' rendered pixels');
    samples[label] = sample;
  }
  await check('all', [0, 0, 1, 0, 0, 0, 0, 1]);
  await page.evaluate(() => {
    battle.state.event(Laya.Event.STOPPED);
    battle.control.setMany({ otherSkin: false, skill: false });
    battle.control.refresh();
    battle.mobile();
  });
  await check('self-and-tricks', [0, 0, 1, 1, 0, 1, 0, 1]);
  const stats = await page.evaluate(() => {
    battle.scope.dispose();
    battle.mobile();
    for (const node of [battle.cast, battle.chain, battle.loop]) node.event(Laya.Event.STOPPED);
    return battle.stats;
  });
  await check('restored', Array(8).fill(1));
  assert.deepEqual(stats, { hits: 3, ends: 3, mobile: 1 });
  assert.deepEqual(errors, []);
  const report = { samples, stats, errors };
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(report);
} finally { await browser.close(); }
