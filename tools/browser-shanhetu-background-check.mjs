import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { nativeWallpaperFixture } from './native-wallpaper-fixture.mjs';
const catalog = JSON.parse(await readFile('release/market/catalog.json', 'utf8'));
const pkg = JSON.parse(await readFile('release/market/' + catalog.plugins.find(p => p.id === 'shanhetu').packageUrl, 'utf8'));
const helper = await build({ stdin: { contents: "export {ResourceScope} from './src/core/resources.js'; export {createNativeTheme} from './src/ui/native-theme.js'; export {mountPluginUI} from './src/ui/plugin-ui.js'; export {fixtureConfig} from './tests/fixtures/shanhetu.js';", resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', globalName: 'Harness' });
// Replay the actual cached scene/manager methods, with fixture storage and
// resources. The old direct 'background = selected' stub hid lost dispatches.
const { nativeClass, nativeMethod } = await nativeWallpaperFixture();
await mkdir('test-results', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 700, height: 480 } }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setContent(`<style>.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}body{margin:0;padding:25px;font-family:'Microsoft YaHei',sans-serif;background:#314b5b}main{width:280px;padding:14px;box-sizing:border-box;background:var(--sgs-bg);color:var(--sgs-text);border:1px solid var(--sgs-border);border-radius:10px;max-height:420px;overflow:auto;--sgs-bg:#201e1a;--sgs-surface:#2c2922;--sgs-raised:#383327;--sgs-text:#eee3cc;--sgs-muted:#b7aa8c;--sgs-accent:#dbba70;--sgs-border:#665b42;--sgs-danger:#f3988c;--sgs-scheme:dark;--sgs-motion:0ms}</style><main></main>`);
  await page.addScriptTag({ content: helper.outputFiles[0].text });
  await page.addScriptTag({ content: `window.plugin = new Function(${JSON.stringify(pkg.code)})();` });
  await page.addScriptTag({ path: 'C:/Users/Admin/AppData/Local/Temp/sgsres/game/laya.core.min.js' });
  await page.evaluate(() => {
    class Dispatcher extends Laya.EventDispatcher {
      static BACKGROUND_USEDID_GOT = 'BACKGROUND_USEDID_GOT';
      static I() { return this.instance ||= new this(); }
    }
    window.ue = Dispatcher;
    window.aA = class {};
    window.V2t = { IsLayaClassic: true, GetModeType: () => 123 };
    window.h0t = { I: () => ({ CurrenFightId: 1, CityVo: null }) };
    window.mQi = { I: () => ({ GetFightInfo: () => ({ UseBg: 24 }) }) };
    window._qt = { I: () => window.painter };
    window.painter = { draws: 0, background: '', O(url) {
      this.draws++; this.background = url;
      document.body.style.background = url === 'selected' ? '#314b5b' : url === 'weather' ? '#374b35' : '#59472e';
    } };
  });
  await page.addScriptTag({ content: `window.Mm = (${nativeClass('Mm')});
    window.Battle = class { ${['onWallPaperChange', 'OnNormalWallPaperChange', 'SetWallPaperById'].map(name => nativeMethod('Dqt', name)).join('\n')}
      OnWeatherWallPaperChange() { painter.O('weather'); }
    };
    window.Rogue = class extends Battle { ${nativeMethod('_8t', 'onWallPaperChange')} };` });
  await page.evaluate(() => {
    const manager = Mm.I();
    manager.saveObj = [{ modeId: 'default', wallId: '7', time: '1' }];
    const rows = new Map([7, 24].map(id => [id, { ID: id, IsSamePower: true, IsCanUse: true, IsInPlatform: true, ActiveSource: `${id}.jpg`, ActiveBgURL: id === 7 ? 'selected' : 'native' }]));
    Object.defineProperties(manager, { Confs: { value: rows }, ModeConfs: { value: { getNumberKey: () => 24 } }, BattleBgPreviewConfs: { value: [] } });
    const dispatcher = ue.I(), scene = new Rogue(); scene.SceneName = 'RogueLikeGameScene';
    let current = scene; const sceneListeners = new Set();
    const attach = () => { dispatcher.on(ue.BACKGROUND_USEDID_GOT, scene, scene.SetWallPaperById); dispatcher.on('SELECT_WALLPAPER', scene, scene.OnNormalWallPaperChange); };
    const detach = () => { dispatcher.off(ue.BACKGROUND_USEDID_GOT, scene, scene.SetWallPaperById); dispatcher.off('SELECT_WALLPAPER', scene, scene.OnNormalWallPaperChange); };
    attach(); scene.onWallPaperChange();
    const store = new Map([['keepBattleBackground', false]]), configs = Harness.fixtureConfig(); let scope;
    const mount = () => {
      scope = new Harness.ResourceScope();
      const ctx = { scope, window, document,
        settings: { get: (key, fallback) => store.has(key) ? store.get(key) : fallback, set: (key, value) => store.set(key, value) },
        getState: () => ({}),
        game: { getScene: () => current, getDispatcher: () => dispatcher, getClass: () => null, getSelf: () => ({ ClientId: 1 }), getServerProxy: () => null, getConfigData: key => configs[key],
          onSceneChange(fn) { sceneListeners.add(fn); return () => sceneListeners.delete(fn); } },
        ui: { ...Harness.mountPluginUI({ document, scope }, () => ctx),
          registerPanel(spec) { return spec.render(document.querySelector('main')); } } };
      ctx.ui.nativeTheme = Harness.createNativeTheme(ctx);
      scope.add(plugin.activate(ctx));
    };
    mount(); window.h = { scene, store, mount, attach, detach, stop: () => scope.dispose(),
      enter(value) { current = value; for (const fn of sceneListeners) fn(value); } };
  });
  await page.getByText('显示设置', { exact: true }).click();
  assert.equal(await page.getByRole('switch', { name: '保留自选战斗背景' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: '战斗背景说明', exact: true }).count(), 0);
  const toggle = page.getByRole('switch', { name: '地图标注' });
  assert.equal(await toggle.isChecked(), true);
  await toggle.focus();
  await page.waitForTimeout(260);
  assert.equal(await page.evaluate(() => painter.background), 'native', 'the plugin does not replay the native selection');
  await page.evaluate(() => ue.I().event('SELECT_WALLPAPER'));
  await page.waitForFunction(() => painter.background === 'selected');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.key), 'labels');
  for (const width of [248, 280, 420]) {
    await page.locator('main').evaluate((el, width) => el.style.width = width + 'px', width);
    assert.equal(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    assert.equal(await toggle.evaluate(el => getComputedStyle(el).appearance), 'none');
    await page.screenshot({ path: `test-results/shanhetu-background-${width}.png` });
  }
  await toggle.press('Space');
  assert.equal(await toggle.isChecked(), false);
  await toggle.press('Space');
  assert.equal(await toggle.isChecked(), true);
  await page.locator('main').evaluate(el => {
    el.style.width = '280px';
    for (const [key, value] of Object.entries({ bg: '#f5f0e6', surface: '#eee6d7', raised: '#e2d8c4', text: '#2b271e', muted: '#655c4c', accent: '#795719', border: '#b9a78a', scheme: 'light' })) el.style.setProperty('--sgs-' + key, value);
  });
  await page.screenshot({ path: 'test-results/shanhetu-background-light.png' });
  await page.evaluate(() => { h.stop(); }); assert.equal(await page.evaluate(() => painter.background), 'selected', 'stopping the task keeps the displayed official selection');
  await page.evaluate(() => h.scene.onWallPaperChange()); assert.equal(await page.evaluate(() => painter.background), 'native');
  // Activation can happen before the native background receiver exists.
  await page.evaluate(() => { h.detach(); h.mount(); });
  assert.equal(await page.evaluate(() => painter.background), 'native');
  await page.evaluate(() => { h.attach(); ue.I().event('SELECT_WALLPAPER'); });
  await page.waitForFunction(() => painter.background === 'selected');
  await page.getByText('显示设置', { exact: true }).click();
  assert.equal(await toggle.isChecked(), true); assert.equal(await page.evaluate(() => painter.background), 'selected');
  // The game restores its own selection on a reused scene as well.
  await page.evaluate(() => { h.enter({ SceneName: 'HallScene' }); painter.O('native'); h.enter(h.scene); ue.I().event('SELECT_WALLPAPER'); });
  await page.waitForFunction(() => painter.background === 'selected');
  await page.evaluate(() => { h.scene.currentWeatherWallPaper = 9; h.scene.OnWeatherWallPaperChange(); });
  assert.equal(await page.evaluate(() => painter.background), 'weather');
  const draws = await page.evaluate(() => painter.draws);
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => painter.draws), draws, 'no repeated polling redraw');
  await page.evaluate(() => { h.scene.currentWeatherWallPaper = 0; ue.I().event('SELECT_WALLPAPER'); });
  assert.equal(await page.evaluate(() => painter.background), 'selected');
  await page.screenshot({ path: 'test-results/shanhetu-background-native-restored.png' });
  await page.evaluate(() => { h.scene.onWallPaperChange(); h.stop(); });
  await page.waitForTimeout(260);
  assert.equal(await page.evaluate(() => painter.background), 'native');
  await page.evaluate(() => h.stop()); assert.deepEqual(errors, []);
  console.log('PASS: native ownership, legacy saved-off state, removed switch, late registration, reused entry, weather, keyboard/focus, 248/280/420px, themes and cleanup.');
} finally { await browser.close(); }
