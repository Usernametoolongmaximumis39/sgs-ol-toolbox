import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { nativeWallpaperFixture } from './native-wallpaper-fixture.mjs';

const catalog = JSON.parse(await readFile('release/market/catalog.json', 'utf8'));
const pkg = JSON.parse(await readFile('release/market/' + catalog.plugins.find(p => p.id === 'shanhetu').packageUrl, 'utf8'));
const { nativeClass, nativeMethod } = await nativeWallpaperFixture();
const helper = await build({ stdin: { contents: `
  export {ResourceScope} from './src/core/resources.js';
  export {CORE_VERSION} from './src/core/version.js';
  export {BackgroundRegistry} from './src/core/backgrounds.js';
  export {createGameAdapter} from './src/core/game.js';
  export {selectOfficialWallpaper, wallpaperModelSpec} from './src/plugins/backgrounds/official-wallpaper.js';
  export {fixtureConfig} from './tests/fixtures/shanhetu.js';
  export {createNativeTheme} from './src/ui/native-theme.js';
  export {mountPluginUI} from './src/ui/plugin-ui.js';
`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', globalName: 'Harness' });
const out = 'test-results/shanhetu-live-background'; await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<!doctype html><style>body{margin:0;background:#182125;font:14px "Microsoft YaHei";color:#e9ddbf}aside{position:fixed;left:24px;top:22px;z-index:5;padding:12px 16px;background:#171c20dd;border-radius:8px}main{position:fixed;right:20px;top:90px;width:280px;max-height:560px;overflow:auto;padding:14px;box-sizing:border-box;z-index:5;background:#24241fee;color:#eee3cc;--sgs-text:#eee3cc;--sgs-muted:#b7aa8c;--sgs-accent:#dbba70;--sgs-border:#665b42;--sgs-danger:#f3988c;--sgs-motion:0ms}</style><aside>原生动态背景调用演练 · 合成资源<br><span id="status"></span></aside><main></main>');
  await page.addScriptTag({ path: 'C:/Users/Admin/AppData/Local/Temp/sgsres/game/laya.core.min.js' });
  await page.addScriptTag({ content: helper.outputFiles[0].text });
  await page.addScriptTag({ content: `window.plugin = new Function(${JSON.stringify(pkg.code)})();` });
  await page.evaluate(() => {
    Laya.init(1000, 700); Laya.stage.bgColor = '#182125';
    class Dispatcher extends Laya.EventDispatcher {
      static BACKGROUND_USEDID_GOT = 'BACKGROUND_USEDID_GOT';
      static BACKGROUND_LOAD_COMPLETE = 'BACKGROUND_LOAD_COMPLETE';
      static I() { return this.instance ||= new this(); }
    }
    window.ue = Dispatcher; window.aA = class {};
    window.V2t = { IsLayaClassic: true, GetModeType: () => 123, IsInGame: false };
    window.cAt = { gameWidth: 1000, gameHeight: 700, gameScale: 1, GetBackAniScale: () => 1 };
    window.SystemContext = window.cAt;
    window.ti = { backgroundLayer: 0 }; window.hi = { Lv1: 1 };
    window.rogue = { CurrenFightId: 0, CityVo: { Scene: 'res/wallpaper/bg/26_2.jpg' } };
    window.h0t = { I: () => rogue };
    window.mQi = { I: () => ({ GetFightInfo: () => ({ UseBg: 24 }) }) };
    window.UZt = class extends Laya.Sprite { constructor() { super(); Laya.stage.addChild(this); } onGameResize() {} };
    window.gO = class extends Laya.Sprite { addDrawChild(child) { return this.addChild(child); } };
    window.fO = class extends Laya.Sprite {
      constructor(texture = null) { super(); this.texture = texture; }
      set texture(value) {
        this._fixtureTexture = value; this.graphics.clear();
        if (value) {
          if (value.url === 'res/wallpaper/bg/fixture-locked-wide.png') {
            this.graphics.drawTexture(Laya.loader.getRes(value.url), 0, 0, value.width, value.height);
          } else {
            this.graphics.drawRect(0, 0, 1600, 960, value.url === 'res/fixture-custom.png' ? '#284956' : '#574830');
          }
        }
      }
      get texture() { return this._fixtureTexture; }
      set scale(value) { this.scaleX = value; this.scaleY = value; }
      get scale() { return this.scaleX; }
      posInteger(x, y) { this.pos(x, y); }
    };
    const pending = []; window.chapterUrl = 'res/wallpaper/bg/26_2.jpg';
    window.mNt = {
      pending, requests: [],
      GetResByUrl(url, caller, method) { const job = { url, caller, method }; pending.push(job); this.requests.push(url); if (url === chapterUrl) window.lastChapterJob = job; },
      CancelGetResByUrl(url, caller, method) { for (let i = pending.length - 1; i >= 0; i--) if (pending[i].url === url && pending[i].caller === caller && pending[i].method === method) pending.splice(i, 1); },
      AddRuntimeImageRes() {}, ClearRuntimeImageRes() {},
      complete(url) { const index = pending.findIndex(item => item.url === url); if (index < 0) throw new Error('No pending native image: ' + url); const item = pending.splice(index, 1)[0]; item.method.call(item.caller, { url, width: 1600, height: 960 }, url); },
    };
    window.players = [];
    // Only resource players are synthetic. Image cancellation/COMPLETE, live
    // background switching, cleanup and START handlers use cached native code.
    window.uO = window.E$t = class extends Laya.Sprite {
      constructor() { super(); players.push(this); this.frames = 0; }
      InitEffect(url) { this.url = url; this.graphics.drawRect(-500, -350, 1000, 700, '#263f45'); this.graphics.drawCircle(0, 0, 155, '#527e80'); this.graphics.drawCircle(95, 0, 22, '#d6bb75'); }
      playEffect() { this.pending = true; }
      stop() { Laya.timer.clear(this, this.animate); }
      start() { if (this.destroyed) throw new Error('Cannot start destroyed native effect'); this.pending = false; this.event(Laya.Event.START, this); Laya.timer.frameLoop(1, this, this.animate); }
      animate() { this.frames++; this.rotation = Math.sin(this.frames / 20) * 5; }
      destroy(...args) { Laya.timer.clearAll(this); super.destroy(...args); }
    };
  });
  await page.addScriptTag({ content: `window.p$t = (${nativeClass('p$t')}); window._qt = (${nativeClass('_qt')}); window.Mm = (${nativeClass('Mm')});
    window.Battle = class { ${['onWallPaperChange', 'OnNormalWallPaperChange', 'SetWallPaperById', 'SetWallPaperByUrl',
      'gameOverHandler', 'showGameResultWindow', 'showResultComplete', 'showMvpEnd'].map(name => nativeMethod('Dqt', name)).join('\n')}
      OnWeatherWallPaperChange() { _qt.I().wt('weather', 'play'); }
    };
    window.Fight = class extends Laya.EventDispatcher { ${nativeMethod('Jqt', 'gscAskTriggerGoods')} };
    window.Rogue = class extends Battle {
      ${nativeMethod('_8t', 'onWallPaperChange')}
      ${nativeMethod('_8t', 'UpdateBaseInfo')}
      UpdateSeedUI() {}
    };` });
  await page.evaluate(() => {
    const manager = Mm.I(), live = { ID: 100001, Name: '秉钧持衡*魔孙权', IsSamePower: true, IsCanUse: true, IsInPlatform: true, ActiveSource: 'beijingmosunquan', ActiveAniURL: 'fixture/beijingmosunquan' };
    manager.saveObj = [{ modeId: 'default', wallId: '100001', time: '1' }]; manager.UsedId = 100001;
    const rows = new Map([7, 24].map(id => [id, { ID: id, IsSamePower: true, IsCanUse: true, IsInPlatform: true, ActiveSource: `${id}.jpg`, ActiveBgURL: id === 7 ? 'selected-static' : chapterUrl }]));
    Object.defineProperties(manager, { Confs: { value: rows }, ModeConfs: { value: { getNumberKey: () => 24 } }, BattleBgPreviewConfs: { value: [] }, LiveBgConfs: { value: [live] } });
    const scene = new Rogue(); scene.SceneName = 'RogueLikeGameScene'; const dispatcher = ue.I(), configs = Harness.fixtureConfig();
    const prompt = document.createElement('dialog'); prompt.textContent = '手气卡（演练）'; document.body.append(prompt);
    window.lZt = { I: () => ({ hasWindow: () => prompt.open, CloseAllWindow() { prompt.close(); } }) };
    window.LKi = { I: () => ({ HideNewbieCardGuideTip() {}, HideYingBianCardGuideTip() {}, HideNormalCardGuideTip() {}, HideSurrenderTips() {} }) };
    window.ID = { PlayEffectSound() {} };
    window.FH = { I: () => ({ GetEffectSound() {} }) };
    window.hZt = { I: () => ({ SkillSets: { IsCanShowZhanji: () => true } }) };
    V2t.GetModeVO = () => ({ CanShowZhanjiWindow: true });
    scene.seatContainer = { ClearAllAction() {} };
    window.VJt = { Sqk_Use_Max: 1 };
    window.EK = { CHOOSE_GENERAL_COMPLETE: 'CHOOSE_GENERAL_COMPLETE' };
    scene.gameManager = Object.assign(new Fight(), { GameStartPlay: false, chooseGeneralComplete: false,
      seats: [], SelfSeat: { Index: 0 }, Ged: { _(name) { if (name === 'ShouQiKaAskWindow') prompt.show(); } } });
    dispatcher.on(ue.BACKGROUND_USEDID_GOT, scene, scene.SetWallPaperById);
    dispatcher.on('SELECT_WALLPAPER', scene, scene.OnNormalWallPaperChange);
    const rawRogue = scene.onWallPaperChange, rawById = scene.SetWallPaperById;
    scene.onWallPaperChange(); // Chapter image starts loading before plugin discovery.
    let scope; const listeners = new Set(), store = new Map([['keepBattleBackground', true]]);
    const demo = window.__SGS_TOOLBOX_DEMO__ = { scene };
    Laya.stage.ged = dispatcher;
    const game = Harness.createGameAdapter(window, null, null, { watchScene: false });
    const customScope = new Harness.ResourceScope(), values = new Map();
    const registry = new Harness.BackgroundRegistry({ window, scope: customScope,
      game,
      settings: { get: (key, fallback) => values.get(key) ?? fallback, set: (key, value) => values.set(key, value) } });
    const mount = () => {
      scope = new Harness.ResourceScope();
      const ctx = { scope, window, document, backgrounds: registry,
        settings: { get: (key, fallback) => store.has(key) ? store.get(key) : fallback, set: (key, value) => store.set(key, value) }, getState: () => ({}),
        game: { getScene: game.getScene, getDispatcher: game.getDispatcher, getClass: () => null, getSelf: () => ({ ClientId: 1 }), getServerProxy: () => null, getConfigData: key => configs[key], onSceneChange(fn) { listeners.add(fn); return () => listeners.delete(fn); } },
        ui: { registerPanel(spec) { return spec.render(document.querySelector('main')); } } };
      Object.assign(ctx.ui, Harness.mountPluginUI(ctx, () => ctx));
      ctx.ui.nativeTheme = Harness.createNativeTheme(ctx);
      scope.add(plugin.activate(ctx));
    };
    mount(); window.h = { scene, game, manager, store, registry, customScope, mount, rawRogue, rawById, native: _qt.I(), stop: () => scope.dispose(), enter(value) { demo.scene = value; for (const fn of listeners) fn(value); } };
  });
  assert.equal(await page.evaluate(() => Boolean(h.native.bgLiveEffect)), false, 'the plugin leaves the native entry alone');
  await page.evaluate(() => Mm.I().SetGameWallPaper(100001));
  assert.equal(await page.evaluate(() => Boolean(h.native.bgLiveEffect)), false, 'actual native setter skips the same selected ID');
  assert.equal(await page.evaluate(() => mNt.pending.some(job => job.url === chapterUrl)), true, 'native chapter image is allowed to load');
  await page.evaluate(() => mNt.complete(chapterUrl));
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => players.length), 0, 'chapter completion alone cannot start a saved wallpaper during fight initialization');
  await page.evaluate(() => {
    h.scene.gameManager.gscAskTriggerGoods({ Protocol: { GoodsTypeID: 100301, SeatIDs: [0] } });
    rogue.CurrenFightId = 1;
    h.scene.UpdateBaseInfo({ round_id: 1, fight_id: 1 });
  });
  assert.equal(await page.locator('dialog').evaluate(el => el.open), true);
  await page.waitForTimeout(260);
  assert.equal(await page.evaluate(() => players.length), 0, 'the plugin does not replay the native live wallpaper');
  await page.evaluate(() => ue.I().event('SELECT_WALLPAPER'));
  await page.waitForFunction(() => h.native.liveEffectPath === 'fixture/beijingmosunquan', null, { timeout: 5000 });
  assert.equal(await page.evaluate(() => players.length), 1);
  assert.equal(await page.evaluate(() => h.scene.onWallPaperChange === h.rawRogue && h.scene.SetWallPaperById === h.rawById), true, 'native scene methods remain untouched');
  await page.evaluate(() => { h.firstLive = h.native.bgLiveEffect; h.native.bgLiveEffect.start(); });
  await page.waitForFunction(() => h.native.bgLiveEffect.frames >= 3);
  assert.equal(await page.evaluate(() => h.scene.gameManager.GameStartPlay), false);
  assert.equal(await page.locator('dialog').evaluate(el => el.open), true);
  await page.screenshot({ path: `${out}/mulligan-background.png` });
  // This cached client predates the official fix. Supply the game's normal
  // restore event after the late chapter image and verify native ownership.
  await page.evaluate(() => h.rawRogue.call(h.scene));
  await page.waitForTimeout(260);
  await page.evaluate(() => mNt.complete(chapterUrl));
  await page.evaluate(() => ue.I().event('SELECT_WALLPAPER'));
  await page.waitForFunction(() => h.native.bgLiveEffect, null, { timeout: 2000 });
  await page.evaluate(() => h.native.bgLiveEffect.start());
  assert.equal(await page.locator('dialog').evaluate(el => el.open), true);
  await page.evaluate(() => { document.querySelector('dialog').close(); h.scene.gameManager.GameStartPlay = true; });
  // A direct chapter repaint must not schedule a toolbox-driven reselect.
  await page.evaluate(() => {
    h.rawRogue.call(h.scene);
    mNt.complete(chapterUrl);
  });
  assert.equal(await page.evaluate(() => h.firstLive.destroyed), true);
  assert.equal(await page.evaluate(() => Boolean(h.native.bgLiveEffect)), false);
  await page.evaluate(() => ue.I().event('SELECT_WALLPAPER'));
  await page.waitForFunction(() => h.native.bgLiveEffect && h.native.bgLiveEffect !== h.firstLive);
  await page.evaluate(() => { h.native.bgLiveEffect.start(); document.querySelector('#status').textContent = '进场后官方重选 · 魔孙权动态持续运行'; });
  await page.waitForFunction(() => h.native.bgLiveEffect.frames >= 3);
  await page.screenshot({ path: `${out}/native-live-restored.png` });
  const count = await page.evaluate(() => players.length);
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => players.length), count, 'steady animation must not restart on polling');
  await page.evaluate(() => { h.scene.currentWeatherWallPaper = 9; h.native.wt('weather', 'play'); h.native.bgEffect.start(); ue.I().event('UPDATE_ROGUE_INFO', { round_id: 1, fight_id: 2 }); h.native.bgLoadComplete(); });
  assert.equal(await page.evaluate(() => Boolean(h.native.bgLiveEffect)), false, 'weather prevents live recovery');
  await page.evaluate(() => { h.scene.currentWeatherWallPaper = 0; ue.I().event('SELECT_WALLPAPER'); });
  await page.waitForFunction(() => h.native.bgLiveEffect);
  await page.evaluate(() => { h.native.bgLiveEffect.start(); h.rawRogue.call(h.scene); });
  await page.waitForTimeout(260);
  await page.evaluate(() => { mNt.complete(chapterUrl); h.scene.SetWallPaperByUrl('skill'); mNt.complete('skill'); });
  await page.waitForTimeout(50);
  assert.equal(await page.evaluate(() => Boolean(h.native.bgLiveEffect)), false, 'direct skill URL keeps control');
  await page.evaluate(() => { h.manager.saveObj[0].wallId = '7'; ue.I().event('SELECT_WALLPAPER', 7); mNt.complete('selected-static'); });
  assert.equal(await page.evaluate(() => Boolean(h.native.bgLiveEffect)), false, 'a real static selection never starts live recovery');
  // Compose both plugins in the actual registry, including listener retargeting.
  await page.evaluate(() => new Promise(resolve => {
    const canvas = document.createElement('canvas'); canvas.width = 20; canvas.height = 10;
    canvas.getContext('2d').fillRect(0, 0, 20, 10);
    Laya.loader.load(canvas.toDataURL(), Laya.Handler.create(null, texture => { Laya.Loader.cacheRes('res/fixture-custom.png', texture); resolve(); }), null, Laya.Loader.IMAGE);
  }));
  const beforeLoad = await page.evaluate(() => {
    h.enter({ SceneName: 'RogueSmallMapScene' });
    const count = players.length;
    h.scene.gameManager.GameStartPlay = false;
    h.scene.gameManager.chooseGeneralComplete = false;
    rogue.CurrenFightId = 0;
    h.manager.saveObj[0].wallId = '100001';
    const load = Laya.loader.load;
    Laya.loader.load = function (url, done, ...args) {
      if (url !== 'res/fixture-custom.png') return load.call(this, url, done, ...args);
      h.finishCustom = () => { Laya.loader.load = load; done.runWith(Laya.loader.getRes(url)); };
    };
    h.releaseCustom = h.registry.register('backgrounds');
    h.registry.select('backgrounds', { name: '自定义背景演练', url: 'res/fixture-custom.png' });
    h.enter(h.scene);
    h.rawRogue.call(h.scene); mNt.complete(chapterUrl);
    h.scene.gameManager.gscAskTriggerGoods({ Protocol: { GoodsTypeID: 100301, SeatIDs: [0] } });
    return count;
  });
  await page.waitForFunction(() => h.finishCustom);
  await page.waitForTimeout(750);
  assert.equal(await page.evaluate(() => players.length), beforeLoad, 'a cold custom entry must never start the saved official animation while waiting');
  await page.evaluate(() => h.finishCustom());
  await page.waitForFunction(() => h.registry.binding);
  const beforeCustom = await page.evaluate(() => players.length);
  await page.evaluate(() => mNt.complete('res/fixture-custom.png'));
  assert.equal(await page.evaluate(() => players.length), beforeCustom, 'custom plugin background must not trigger native live recovery');
  assert.equal(await page.evaluate(() => h.native.bg.skin), 'res/fixture-custom.png');
  assert.equal(await page.locator('dialog').evaluate(el => el.open), true);
  const coldEntry = await page.evaluate(() => ({
    waitFightId: h.scene.waitFightId,
    inGame: h.game.isInGame(),
    started: h.scene.gameManager.GameStartPlay,
    mulliganOpen: document.querySelector('dialog').open,
    texture: h.native.bg.texture?.url,
  }));
  assert.deepEqual(coldEntry, {
    waitFightId: true, inGame: false, started: false, mulliganOpen: true, texture: 'res/fixture-custom.png',
  });
  await page.locator('#status').evaluate(el => { el.textContent = '自定义背景已显示 · 手气卡窗口打开'; });
  await page.screenshot({ path: `${out}/mulligan-custom-direct.png` });
  await page.evaluate(() => {
    rogue.CurrenFightId = 1;
    h.scene.UpdateBaseInfo({ round_id: 1, fight_id: 1 });
  });
  assert.equal(await page.evaluate(() => h.native.bg.texture?.url), 'res/fixture-custom.png', 'late chapter data keeps the displayed custom background');
  const warmEntry = await page.evaluate(async () => {
    const customUrl = 'res/fixture-custom.png';
    h.enter({ SceneName: 'RogueSmallMapScene' }); h.registry.refresh();
    h.native.O(chapterUrl); mNt.complete(chapterUrl);
    h.manager.saveObj[0].wallId = '7';
    rogue.CurrenFightId = 1;
    const start = mNt.requests.length;
    h.enter(h.scene); h.rawRogue.call(h.scene);
    await Promise.resolve();
    // Complete the already prepared texture through the native loader before
    // the first paint. A poll or timer cannot request it within this turn.
    mNt.complete(customUrl);
    const frames = [];
    for (let i = 0; i < 4; i++) {
      await new Promise(requestAnimationFrame);
      frames.push(h.native.bg.texture?.url ?? null);
    }
    return { frames, requests: mNt.requests.slice(start), mulliganOpen: document.querySelector('dialog').open };
  });
  assert.deepEqual(warmEntry.frames, Array(4).fill('res/fixture-custom.png'));
  assert.equal(warmEntry.requests.includes('selected-static'), false, 'no intermediate saved official still');
  assert.equal(warmEntry.mulliganOpen, true);
  await writeFile(`${out}/custom-entry.json`, JSON.stringify({ coldEntry, coldEntryOfficialPlayersStarted: beforeCustom - beforeLoad, warmEntry }, null, 2));
  await page.evaluate(() => { h.manager.saveObj[0].wallId = '100001'; });
  await page.evaluate(() => { document.querySelector('dialog').close(); h.scene.gameManager.GameStartPlay = true; });
  // The scene receives UPDATE_ROGUE_INFO before some of the seat listeners.
  // Exercise the actual nested chapter event with a failing custom write.
  const recovered = await page.evaluate(() => {
    const dispatcher = ue.I(), layer = h.native;
    const setImage = layer.O;
    layer.O = function (url, ...args) {
      if (url === 'res/fixture-custom.png') throw new Error('fixture custom texture unavailable');
      return setImage.call(this, url, ...args);
    };
    const seats = [{}, {}, {}];
    const receive = function (data) { this.fight = data.fight_id; };
    dispatcher.on('UPDATE_ROGUE_INFO', h.scene, h.scene.UpdateBaseInfo);
    for (const seat of seats) dispatcher.on('UPDATE_ROGUE_INFO', seat, receive);
    try {
      h.scene.waitFightId = true;
      dispatcher.event('UPDATE_ROGUE_INFO', { round_id: 1, fight_id: 3 });
      return [seats.map(seat => seat.fight), layer.bg.skin, h.scene.SetWallPaperById === h.rawById];
    } finally {
      delete layer.O;
      dispatcher.off('UPDATE_ROGUE_INFO', h.scene, h.scene.UpdateBaseInfo);
      for (const seat of seats) dispatcher.off('UPDATE_ROGUE_INFO', seat, receive);
    }
  });
  assert.deepEqual(recovered, [[3, 3, 3], await page.evaluate(() => chapterUrl), true]);
  await page.evaluate(() => { h.registry.retryAt = 0; h.registry.refresh(); mNt.complete('res/fixture-custom.png'); });
  const lockedWallpaper = {}, settlement = {};
  for (const mode of ['static', 'spine', 'bone']) {
    const url = mode === 'static' ? 'res/wallpaper/bg/fixture-locked-wide.png'
      : `res/wallpaper/ani/fixture-locked.${mode === 'spine' ? 'json' : 'sk'}`;
    await page.evaluate(async ({ mode, url }) => {
      const prompt = document.querySelector('dialog');
      prompt.close();
      h.enter({ SceneName: 'RogueSmallMapScene' });
      h.scene.gameManager.GameStartPlay = h.scene.gameManager.chooseGeneralComplete = false;
      rogue.CurrenFightId = 0;
      if (mode === 'static') {
        const canvas = document.createElement('canvas'); canvas.width = 2024; canvas.height = 960;
        const paint = canvas.getContext('2d');
        paint.fillStyle = '#2b645b'; paint.fillRect(0, 0, canvas.width, canvas.height);
        paint.fillStyle = '#b8d6bd'; paint.beginPath(); paint.arc(1012, 480, 240, 0, Math.PI * 2); paint.fill();
        await new Promise(resolve => Laya.loader.load(canvas.toDataURL(), Laya.Handler.create(null, texture => {
          Laya.Loader.cacheRes(url, texture); resolve();
        }), null, Laya.Loader.IMAGE));
      }
      const model = mode === 'static' ? { Name: '未解锁宽版官方背景', canUsed: false, ActiveBgURL: url, fcSrc: 'fixture-locked-wide.png' }
        : { Name: '未解锁动态官方背景', IsCanUse: false, IsLiveBg: mode === 'spine',
          ActiveSource: url, SmallImgUrl: 'res/wallpaper/small/fixture-locked.png', ActiveAniURL: url };
      Harness.selectOfficialWallpaper({
        backgrounds: { select: spec => h.registry.select('backgrounds', spec) },
        notify: message => { h.selectionMessage = message; },
      }, Harness.wallpaperModelSpec(model));
      h.enter(h.scene);
      h.scene.onWallPaperChange();
      if (mNt.pending.some(job => job.url === chapterUrl)) mNt.complete(chapterUrl);
      if (h.native.bg.texture?.url !== chapterUrl) throw new Error('The chapter background must be visible before the mulligan');
      h.scene.gameManager.gscAskTriggerGoods({ Protocol: { GoodsTypeID: 100301, SeatIDs: [0] } });
    }, { mode, url });
    if (mode === 'static') {
      await page.waitForFunction(url => mNt.pending.some(job => job.url === url), url, { timeout: 3000 });
      await page.evaluate(url => mNt.complete(url), url);
    } else {
      await page.waitForFunction(url => h.native.getChildByName('sgs-background-motion')?.getChildAt(0).url === url, url, { timeout: 3000 });
      await page.evaluate(() => h.native.getChildByName('sgs-background-motion').getChildAt(0).start());
      await page.waitForFunction(() => h.native.getChildByName('sgs-background-motion')?.getChildAt(0).frames >= 3);
    }
    lockedWallpaper[mode] = await page.evaluate(({ mode, url }) => {
      const { native, registry, scene } = h;
      const motion = native.getChildByName('sgs-background-motion');
      return {
        localSelection: registry.current?.officialWallpaper === true && h.selectionMessage.startsWith('已在本地使用'),
        gameStarted: scene.gameManager.GameStartPlay,
        chapterPending: scene.waitFightId,
        mulliganOpen: document.querySelector('dialog').open,
        displayed: mode === 'static' ? native.isWideBg && native.bg.texture?.url === url : motion?.visible && motion.getChildAt(0).url === url,
      };
    }, { mode, url });
    assert.deepEqual(lockedWallpaper[mode], {
      localSelection: true, gameStarted: false, chapterPending: true, mulliganOpen: true, displayed: true,
    });
    await page.locator('#status').evaluate((el, mode) => {
      el.textContent = `本地使用未解锁官方壁纸（${mode === 'static' ? '静态' : '动态'}） · 手气卡窗口打开`;
    }, mode);
    await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    await page.screenshot({ path: `${out}/mulligan-local-official-${mode}.png` });
    // Use the client's deferred final-hit path. Remove the startup signals,
    // resize, then sample the same player across a scene-layer gap and a poll.
    await page.evaluate(() => {
      const { scene, registry, native } = h;
      document.querySelector('dialog').close();
      scene.gameManager.GameStartPlay = true;
      registry.refresh();
      const player = native.getChildByName('sgs-background-motion')?.getChildAt(0);
      h.ending = { binding: registry.binding, player, frames: player?.frames };
      scene.killEffect = { IsPlaying: () => true, AddPlayEndEvent(fn) { this.playEndEvent = fn; } };
      scene.gameManager.GameOverData = { MvpResult: {} };
      scene.gameManager.once('GAME_OVER_EVENT', scene, scene.gameOverHandler);
      scene.gameManager.event('GAME_OVER_EVENT', scene.gameManager.GameOverData);
      scene.gameManager.GameStartPlay = scene.gameManager.chooseGeneralComplete = false;
      native.updateBgSize();
      registry.refresh();
      h.enter(null);
      registry.refresh();
      h.enter(scene);
      document.querySelector('#status').textContent = '结算演练 · 座位和开战状态已清空';
    });
    await page.waitForTimeout(600);
    settlement[mode] = await page.evaluate(url => {
      const { binding, player, frames } = h.ending;
      return {
        pendingResult: h.scene.isNormalOver && typeof h.scene.killEffect.playEndEvent === 'function',
        retained: h.registry.binding === binding && !binding.scope.closed,
        displayed: player ? !player.destroyed && player.parent.visible && player.frames > frames : h.native.bg.texture?.url === url,
      };
    }, url);
    assert.deepEqual(settlement[mode], { pendingResult: true, retained: true, displayed: true });
    if (mode === 'spine') await page.screenshot({ path: out + '/settlement-motion.png' });
    // Continue past the last hit. Capture native window requests, without
    // loading the real result art or advancing a live account.
    await page.evaluate(() => {
      const { scene, ending } = h;
      ending.windows = [];
      ue.I()._ = (name, result, next) => {
        ending.windows.push(name);
        ending.advance = name === 'GameResultWindow' ? () => scene.showResultComplete(result) : () => next(result);
      };
      scene.killEffect.IsPlaying = () => false;
      scene.killEffect.playEndEvent();
      scene.isNormalOver = false;
      scene.gameManager.GameOverData = null;
      scene.UpdateBaseInfo({ round_id: 1, fight_id: 0 });
      if (mNt.pending.some(job => job.url === chapterUrl)) mNt.complete(chapterUrl);
      h.registry.refresh();
    });
    for (const [index, name] of ['GameResultWindow', 'GameMvpWindow', 'GameZhanJiWindow'].entries()) {
      await page.evaluate(index => {
        if (index) h.ending.advance();
        h.ending.frames = h.ending.player?.frames;
        h.registry.refresh();
        document.querySelector('#status').textContent = ['胜利界面', 'MVP 界面', '战绩界面'][index] + ' · 原生窗口请求演练';
      }, index);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      settlement[mode][name] = await page.evaluate(url => {
        const { windows, binding, player, frames } = h.ending;
        return { requested: windows.at(-1), retained: h.registry.binding === binding && !binding.scope.closed,
          displayed: player ? !player.destroyed && player.parent.visible && player.frames > frames : h.native.bg.texture?.url === url };
      }, url);
      assert.deepEqual(settlement[mode][name], { requested: name, retained: true, displayed: true });
      if (mode === 'spine') await page.screenshot({ path: `${out}/settlement-${name}.png` });
    }
    await page.evaluate(() => { delete ue.I()._; });
    if (mode !== 'bone') assert.equal(await page.evaluate(() => {
      h.enter({ SceneName: 'RogueSmallMapScene' });
      h.registry.refresh();
      return h.ending.binding.scope.closed && !h.native.getChildByName('sgs-background-motion');
    }), true, 'the map releases the battle background');
    await page.evaluate(() => {
      h.scene.isNormalOver = false;
      h.scene.killEffect = h.scene.gameManager.GameOverData = h.ending = null;
    });
  }
  const coreVersion = await page.evaluate(() => Harness.CORE_VERSION);
  await writeFile(`${out}/local-official-entry.json`, JSON.stringify({ coreVersion, shanhetuVersion: pkg.manifest.version, lockedWallpaper, settlement }, null, 2));
  await page.evaluate(() => {
    document.querySelector('dialog').close();
    rogue.CurrenFightId = 1;
    h.scene.waitFightId = false;
    h.scene.gameManager.GameStartPlay = true;
    h.releaseCustom(); h.customScope.dispose();
    ue.I().event('SELECT_WALLPAPER');
  });
  await page.waitForFunction(() => h.native.bgLiveEffect);
  await page.evaluate(() => h.native.bgLiveEffect.start());
  assert.equal(await page.evaluate(() => h.native.liveEffectPath), 'fixture/beijingmosunquan', 'releasing custom background restores native dynamic selection');
  await page.evaluate(() => { h.enter({ SceneName: 'HallScene' }); h.native.O(chapterUrl); mNt.complete(chapterUrl); });
  assert.equal(await page.evaluate(() => Boolean(h.native.bgLiveEffect)), false, 'late completion after leaving is ignored');
  await page.evaluate(() => { h.enter(h.scene); ue.I().event('SELECT_WALLPAPER'); });
  await page.waitForFunction(() => h.native.bgLiveEffect);
  await page.evaluate(() => h.native.bgLiveEffect.start());
  assert.equal(await page.evaluate(() => h.native.liveEffectPath), 'fixture/beijingmosunquan');
  await page.evaluate(() => h.stop());
  assert.equal(await page.evaluate(() => Boolean(h.native.bgLiveEffect)), true, 'unload only stops the automatic task');
  await page.evaluate(() => h.rawRogue.call(h.scene));
  await page.evaluate(() => mNt.complete(chapterUrl));
  assert.equal(await page.evaluate(() => Boolean(h.native.bgLiveEffect)), false, 'unload cannot recreate native animation');
  assert.equal(await page.evaluate(() => ue.I().hasListener(ue.BACKGROUND_LOAD_COMPLETE)), false);
  assert.deepEqual(errors, []);
  console.log('PASS: mulligan stays open during native and custom wallpaper recovery, including locally selected locked static, Spine and skeletal wallpapers.');
} finally { await browser.close(); }
