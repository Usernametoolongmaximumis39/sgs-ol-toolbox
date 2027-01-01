import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import path from 'node:path';
import { nativeWallpaperFixture, recordFixtureVideo } from './native-wallpaper-fixture.mjs';

const currentClientPath = process.env.SGS_CURRENT_WALLPAPER_CLIENT;
const out = path.resolve(currentClientPath ? 'test-results/backgrounds-current-client' : 'test-results/backgrounds');
await mkdir(out, { recursive: true });
const bundle = await build({ stdin: { contents: `
  export { mountPluginUI } from './src/ui/plugin-ui.js';
  export { BackgroundRegistry } from './src/core/backgrounds.js';
  export { ResourceScope } from './src/core/resources.js';
  export { Settings } from './src/core/storage.js';
  export { activate } from './src/plugins/backgrounds/index.js';
  export { createSkinDownload } from './src/plugins/skins/download.js';
  export { advancedSkinOption } from './src/shared/skin-options.js';
  export { createYjcmPicker } from './src/plugins/skins/yjcm-picker.js';
  export { registerSkinBackgroundMotion } from './src/plugins/skins/background-motion.js';
  export { attachmentFrame } from './src/plugins/skins/spine-layout.js';
  export { openNativeSkinWindow } from './src/plugins/skins/native.js';
  export { PluginManager } from './src/core/plugins.js';
  export { SessionJournal } from './src/core/session.js';
`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', globalName: 'Check' });
const { nativeClass, nativeMethod } = await nativeWallpaperFixture(currentClientPath);
const client = currentClientPath
  ? { layer: 'tti', scene: 'nti', resources: 'ZOt' }
  : { layer: '_qt', scene: 'Dqt', resources: 'mNt' };
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 850 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('https://backgrounds.fixture/', route => route.fulfill({
    contentType: 'text/html',
    body: '<body style="margin:0;background:#191a18"><div id="panel" style="position:fixed;right:12px;top:420px;padding:14px;box-sizing:border-box;background:#24241f;z-index:10"></div></body>',
  }));
  if (currentClientPath) await page.addInitScript(() => {
    const key = 'backgrounds-check:battleBackground';
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify({
      name: '此前保存的皮肤', url: 'res/saved-skin.png', animated: false, owner: 'backgrounds',
    }));
  });
  const mount = async () => {
  await page.goto('https://backgrounds.fixture/');
  await page.addScriptTag({ path: 'C:/Users/Admin/AppData/Local/Temp/sgsres/game/laya.core.min.js' });
  await page.addScriptTag({ path: 'C:/Users/Admin/AppData/Local/Temp/sgsres/game/laya.ui.min.js' });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(currentClient => {
    Laya.init(1200, 850); Laya.stage.bgColor = '#151915';
    window.UZt = class extends Laya.Sprite { constructor() { super(); Laya.stage.addChild(this); } onGameResize() {} };
    window.gO = class extends Laya.Sprite { addDrawChild(c) { return this.addChild(c); } OnStageResize() {} };
    window.p$t = class extends Laya.Sprite {
      set skin(url) {
        this.url = url; this.graphics.clear();
        if (url?.startsWith('blob:')) {
          mNt.GetResByUrl(url, this, (texture, actual) => {
            if (this.url !== actual) return;
            this.graphics.drawTexture(texture,0,0,texture.width,texture.height);
            this.event(Laya.Event.COMPLETE,this);
          }, 'image');
          return;
        }
        this.graphics.drawRect(0, 0, 800, 1200, url?.includes('skin') ? '#394b49' : '#473b2d'); this.graphics.drawCircle(400,600,180,'#ae9760'); this.graphics.drawRect(0,0,800,22,'#ffb858');this.graphics.drawRect(0,1178,800,22,'#85cde0'); this.graphics.drawLine(400,0,400,1200,'#e5dac0',3);
      }
      set scale(value) { this.scaleX=value;this.scaleY=value; }
      get scale() { return this.scaleX; }
      get skin() { return this.url; }
      posInteger(x,y) { this.pos(x,y); }
      size(width, height) {
        super.size(width, height);
        if (this.url?.includes('/wallpaper/bg/')) {
          this.graphics.clear();
          this.graphics.drawTexture(window.wallpaperTexture, 0, 0, width, height);
        }
        return this;
      }
    };
    window.ti = { backgroundLayer: 0 }; window.hi = { Lv1: 1 };
    window.cAt = { gameWidth: 1200, gameHeight: 850, gameScale: 1, GetBackAniScale: () => 1 };
    if (!currentClient) window.SystemContext = window.cAt;
    window.V2t = { IsInGame: false }; window.dqt = { CARDUI_CONTAINER_HEIGHT: 100 };
    window.ue = { I: () => ({ event() {} }) };
    // Synthetic resource players with the actual native background factories.
    // Artwork/animation data are fixture-owned; no official session is started.
    window.E$t = window.uO = class extends Laya.Sprite {
      static SPINE_EFFECT_LOAD_COMPLETE = 'SPINE_EFFECT_LOAD_COMPLETE';
      AutoStart = true;
      startedClips = [];
      InitEffect(url, animation, loop) { this.url=url;this.animation=animation;this.loop=loop;this.graphics.clear();this.graphics.drawRect(-297,-167.5,594,335,'#283d42');this.graphics.drawCircle(0,0,75,url.includes('beijing')?'#678e8a':'#dbba70'); }
      playEffect() {
        if (!this.AutoStart && !this.templet) {
          Laya.timer.once(10, this, () => {
            this.templet = { skeletonData: { animations: ['ChuChang', 'DaiJi'].map(name => ({ name })) } };
            this.event(this.constructor.SPINE_EFFECT_LOAD_COMPLETE, this);
          });
          return;
        }
        const clip = this.templet?.skeletonData.animations[this.animation]?.name ?? this.animation;
        this.startedClips.push({ clip, loop: this.loop });
        this.running=true;Laya.timer.loop(30,this,this.animate);Laya.timer.once(10,this,()=>this.event(Laya.Event.START,this));
      }
      animate() { this.rotation=(this.rotation+.2)%3; }
      stop() { this.running=false;Laya.timer.clear(this,this.animate); }
      destroy(...args) { Laya.timer.clearAll(this);super.destroy(...args); }
    };
    if (currentClient) {
      // The shipped layer and its base use closure-private classes; supply the
      // replay's Laya nodes, dispatch and layout values under those names.
      window.JN = class extends Laya.Sprite {
        constructor() { super(); Laya.stage.addChild(this); }
        get ged() { return { on() {} }; }
      };
      window.qN = window.ukt = class extends Laya.Sprite {};
      Object.assign(window, { j_: gO, Iv: ti, KU: p$t, Dbt: hi, _kt: cAt,
        Zni: V2t, iti: dqt, dt: ue, pei: E$t, FU: uO });
      Object.assign(cAt, { GamePaddingLeft: 0, GamePaddingTop: 0 });
    }
  }, Boolean(currentClientPath));
  await page.addScriptTag({ content: `
    ${currentClientPath ? `window.$9t = (${nativeClass('$9t')});` : ''}
    window.${client.layer} = window.NativeBackground = (${nativeClass(client.layer)});
    window.${client.resources} = window.mNt = {
      ${nativeMethod(client.resources, 'GetResByUrl')},
      resConfig: { getResourceUrl(url) { throw Error('Unexpected resource formatting: '+url); } },
      resLoader: { loadItem(url) { throw Error('Unexpected uncached resource: '+url); } }
    };
    window.wallpaperMethods = {
      ${nativeMethod(client.scene, 'SetWallPaperById')},
      ${nativeMethod(client.scene, 'SetWallPaperByUrl')},
      ${nativeMethod(client.scene, 'onWallPaperChange')},
      ${nativeMethod(client.scene, 'OnNormalWallPaperChange')}
    };` });
  await page.evaluate(async () => {
    const wallpaper = document.createElement('canvas'); wallpaper.width = 2024; wallpaper.height = 960;
    const paint = wallpaper.getContext('2d'), gradient = paint.createLinearGradient(0, 0, wallpaper.width, wallpaper.height);
    gradient.addColorStop(0, '#245866'); gradient.addColorStop(.56, '#448a88'); gradient.addColorStop(1, '#193e56');
    paint.fillStyle = gradient; paint.fillRect(0, 0, wallpaper.width, wallpaper.height);
    paint.fillStyle = '#b8d6bd'; paint.beginPath(); paint.arc(1012, 480, 240, 0, Math.PI * 2); paint.fill();
    window.wallpaperTexture = await new Promise(resolve =>
      Laya.loader.load(wallpaper.toDataURL(), Laya.Handler.create(null, resolve), null, Laya.Loader.IMAGE));
  });
  await page.evaluate(()=>new Promise(resolve=>{
    const canvas=document.createElement('canvas');canvas.width=800;canvas.height=1200;
    const c=canvas.getContext('2d');const gradient=c.createLinearGradient(0,0,800,1200);gradient.addColorStop(0,'#7d9f9b');gradient.addColorStop(1,'#765739');c.fillStyle=gradient;c.fillRect(0,0,800,1200);c.fillStyle='#ae9760';c.beginPath();c.arc(400,600,180,0,Math.PI*2);c.fill();
    Laya.loader.load(canvas.toDataURL(),Laya.Handler.create(null,t=>{window.edgeTexture=t;resolve();}),null,Laya.Loader.IMAGE);
  }));
  await page.evaluate(() => {
    const scope = new Check.ResourceScope(), pluginScope = new Check.ResourceScope();
    const baseSettings = new Check.Settings(localStorage, 'backgrounds-check:');
    const dispatcher = new Laya.EventDispatcher();
    ue.I = () => dispatcher;
    const native = new NativeBackground();
    NativeBackground.instance = native;
    const defaultWallpaper = { IsInPlatform: true, IsSamePower: true, ActiveSource: 'personal.png', ActiveBgURL: 'res/personal.png' };
    const wallpapers = new Map([
      [24, defaultWallpaper],
      [25, { ...defaultWallpaper, ActiveBgURL: 'res/wallpaper/bg/official-global.png' }],
      [26, { ...defaultWallpaper, ActiveSource: 'official-global.sk', ActiveAniURL: 'res/wallpaper/ani/official-global.sk' }],
      [100001, { ...defaultWallpaper, ActiveSource: 'live', ActiveAniURL: 'res/wallpaper/ani/official-global.json' }],
    ]);
    let usedWallpaper = 24;
    const wallpaperModel = { GetDataById: id => wallpapers.get(id), IsLiveBgId: id => id === 100001,
      GetModeForceBgId: () => 0, GetModeUseId: () => dispatcher.event('BACKGROUND_USEDID_GOT', [usedWallpaper, '']) };
    window.Mm = window._g = { I: () => wallpaperModel };
    class TableGameScene {}
    Object.assign(TableGameScene.prototype, window.wallpaperMethods);
    Laya.ClassUtils.regClass('TableGameScene', TableGameScene);
    const special = new Laya.Sprite(); special.name = '裴秀地图交互'; special.size(130,70); special.pos(500,260); special.graphics.drawRect(0,0,130,70,'#947b48'); special.mouseEnabled=true; let clicks=0; special.on('click',special,()=>clicks++); native.addChild(special);
    const makeScene = () => ({ currentWeatherWallPaper: 0,
      ...window.wallpaperMethods,
      OnNormalWallPaperChange() { this.SetWallPaperById(24); },
      OnWeatherWallPaperChange() { native.effectPath='weather'; },
    });
    let scene = makeScene();
    const seat = new Laya.EventDispatcher();
    const registry = new Check.BackgroundRegistry({ window: { document, SystemContext: window.SystemContext, URL, Image, Blob, indexedDB, IDBKeyRange, Laya: { ...Laya, stage: Laya.stage, loader: {
      load(url, handler, progress, type) {
        if (url.startsWith('blob:')) Laya.loader.load(url, handler, progress, type);
        else handler.runWith(url.includes('/wallpaper/bg/') ? wallpaperTexture : edgeTexture);
      },
      getRes: url => Laya.loader.getRes(url), clearRes: url => Laya.loader.clearRes(url),
    } } }, scope, settings: baseSettings, game: { getScene:()=>scene,isInGame:()=>typeof scene?.SetWallPaperById === 'function',
      getClass: name => Laya.ClassUtils.getClass(name), getDispatcher: () => dispatcher,
      getSelfSeatUI: () => ({ seat }), getCardMeta: () => ({ firstSkillId: 1 }) } });
    const detail = new Laya.Sprite(); detail.showMaxSkinWindow=()=>{}; detail.updateSkinInfo=()=>{}; detail.Close=function(){this.startAnimateOut();};detail.startAnimateOut=()=>{};detail.enterWindow=function(){this.visible=true;};
    detail.skinData={skinBaseVo:{skinname:'山水之间 · 演练皮肤',skinID:123,SkinBigUrl:()=> 'res/skin.png'}};
    detail.isHor=true; detail.skinImg=new Laya.Sprite(); detail.skinImg.skin="res/skin.png"; Object.defineProperty(detail.skinImg,"texture",{value:{width:1600,height:900},writable:true}); detail.skinImg.size(650,280); detail.skinImg.pos(90,65); detail.skinImg.graphics.drawRect(0,0,650,280,'#36483d'); detail.addChild(detail.skinImg); Laya.stage.addChild(detail);
    const label=new Laya.Text();label.text='皮肤详情 · Laya 原生坐标演练';label.color='#e6d5a5';label.fontSize=24;label.pos(120,150);detail.addChild(label);
    detail.contentSprite = new Laya.Sprite();
    detail.addChild(detail.contentSprite);
    detail.contentSprite.addChild(detail.skinImg);
    detail.contentSprite.addChild(label);
    class DetailButton extends Laya.Button {
      InitSkin() {
        this.label = ' ';
        this.text.bgColor = '#352d24';
        this.text.borderColor = '#977b52';
      }
      get enabled() { return !this.disabled; }
      set enabled(value) { this.disabled = !value; }
    }
    detail.closeBtn = new DetailButton();
    detail.contentSprite.addChild(detail.closeBtn);
    let panelCleanup;
    const panelHost=document.querySelector('#panel'); const shadow=panelHost.attachShadow({mode:'open'}); const panelContent=document.createElement('div');shadow.append(panelContent);
    const settings = baseSettings.namespace('backgrounds');
    const skinSettings = baseSettings.namespace('skins');
    const ctx={window,document,scope:pluginScope,settings,notify:()=>{},skinWindows:{open:(...args)=>fixture.skinWindows.open(...args)},backgrounds:{register:()=>pluginScope.add(registry.register('backgrounds')),select:spec=>registry.select('backgrounds',spec),selectLocal:file=>registry.selectLocal('backgrounds',file),subscribe:fn=>registry.subscribe(fn),get current(){return registry.current;},get status(){return registry.status;}},
      ui:{nativeTheme:{watch(fn){fn({text:'#eee3cc',muted:'#b7aa8c',accent:'#dbba70',border:'#665b42',surface:'#2c2922'});}},registerPanel(spec){panelCleanup=spec.render(panelContent);}}};
    Object.assign(ctx.ui, Check.mountPluginUI(ctx, () => ctx));
    ctx.ui.mountStyles(shadow);
    ctx.backgrounds.skinShortcutEnabled = () => Check.advancedSkinOption(skinSettings, 'backgroundShortcut');
    ctx.backgrounds.setAttackEffects = enabled => registry.setAttackEffects('backgrounds', enabled);
    ctx.backgrounds.setAnimated = enabled => registry.setAnimated('backgrounds', enabled);
    ctx.backgrounds.setSkinQuality = quality => registry.setSkinQuality('backgrounds', quality);
    ctx.backgrounds.setGlobalBackground = value => registry.setGlobalBackground('backgrounds', value);
    ctx.backgrounds.setFraming = (id, value) => registry.setFraming('backgrounds', id, value);
    Object.defineProperties(ctx.backgrounds, {
      currentHistoryId: { get: () => registry.currentHistoryId },
      framing: { get: () => registry.framing },
      skinQualityAvailable: { get: () => registry.skinQualityAvailable },
      globalBackground: { get: () => registry.globalBackground },
    });
    let selectCard;
    ctx.backgrounds.registerNativeSkin = fn => { selectCard = fn; };
    Check.activate(ctx); Check.createSkinDownload({ ...ctx, settings: skinSettings });
    const resize = (width, height, stageWidth, stageHeight) => {
      Object.assign(cAt, { gameWidth: width, gameHeight: height });
      Laya.stage.size(stageWidth, stageHeight);
      native.onGameResize();
    };
    const nextBattle = () => {
      scene = null;
      registry.refresh();
      scene = makeScene();
      const nativeById = scene.SetWallPaperById.bind(scene);
      registry.refresh();
      const beforeReset = native.bg.skin;
      // Reproduce the native write arriving through a previously captured callback.
      nativeById(24);
      return [beforeReset, native.bg.skin];
    };
    const skinAction = kind => detail.contentSprite.getChildByName('sgs-skin-detail-' + kind);
    window.fixture={scope,pluginScope,registry,native,get scene(){return scene;},nextBattle,seat,special,detail,skinAction,settings,skinSettings,resize,getClicks:()=>clicks,dispose:()=>{panelCleanup();pluginScope.dispose();scope.dispose();}};
    fixture.setScene = (name, table = {}) => { scene = name ? { SceneName: name } : Object.assign(makeScene(), table); registry.refresh(); };
    fixture.selectCard = selectCard;
    fixture.writeNativeBackground = url => (native.tt ?? native.O).call(native, url);
    fixture.useOfficialWallpaper = id => { usedWallpaper = id; dispatcher.event('SELECT_WALLPAPER', id); };
    document.querySelector('#panel').style.cssText+=';--sgs-text:#eee3cc;--sgs-muted:#b7aa8c;--sgs-accent:#dbba70;--sgs-border:#665b42;--sgs-surface:#2c2922';
  });
  };
  await mount();
  if (currentClientPath) {
    assert.deepEqual(await page.evaluate(() => ({
      legacyMethod: typeof fixture.native.O, globalGeometry: typeof window.SystemContext,
      viewport: [fixture.native.scrollRect.width, fixture.native.scrollRect.height],
      skin: fixture.native.bg?.skin,
    })), { legacyMethod: 'undefined', globalGeometry: 'undefined', viewport: [1200, 850], skin: 'res/saved-skin.png' });
    await page.getByRole('button', { name: '恢复游戏背景' }).click();
  }
  const savedOfficialUrl = 'res/wallpaper/bg/reentry-wide.png';
  await page.evaluate(url => fixture.registry.select('backgrounds', {
    name: '未开通的官方背景', url, officialWallpaper: true, officialWallpaperWide: true,
  }), savedOfficialUrl);
  assert.deepEqual(await page.evaluate(() => fixture.nextBattle()), [savedOfficialUrl, 'res/personal.png']);
  await page.waitForFunction(url => fixture.native.bg.skin === url, savedOfficialUrl, { timeout: 2500 });
  assert.equal(await page.evaluate(() => fixture.registry.current?.url), savedOfficialUrl);
  assert.equal(await page.evaluate(() => fixture.native.isWideBg), true);
  await page.screenshot({ path: path.join(out, 'official-wallpaper-next-battle.png') });
  await page.getByRole('button', { name: '恢复游戏背景' }).click();
  if (!currentClientPath) {
    await page.setViewportSize({ width: 1906, height: 650 });
    const layout = () => {
      const { bg, isWideBg } = fixture.native;
      return { wide: isWideBg, width: bg.width, height: bg.height, scale: bg.scale, x: bg.x, y: bg.y };
    };
    const officialUrl = 'res/wallpaper/bg/wide.png';
    const viewports = [{ width: 1906, height: 650 }, { width: 1024, height: 768 }];
    const nativeLayouts = [];
    for (const { width, height } of viewports) {
      await page.evaluate(({ officialUrl, width, height }) => {
        Object.assign(V2t, { IsInGame: true, SceneRightWidth: 164 });
        fixture.native.O(officialUrl, false, true);
        fixture.resize(width, height, width, height);
      }, { officialUrl, width, height });
      nativeLayouts.push(await page.evaluate(layout));
    }
    // Start with a saved selection without wide metadata, as on upgrade.
    await page.evaluate(officialUrl => fixture.registry.select('backgrounds', {
      name: '宽版官图演练', url: officialUrl, officialWallpaper: true,
    }), officialUrl);
    for (const [index, { width, height }] of viewports.entries()) {
      await page.setViewportSize({ width, height });
      await page.evaluate(({ width, height }) => fixture.resize(width, height, width, height), { width, height });
      assert.deepEqual(await page.evaluate(layout), nativeLayouts[index], 'local official wallpaper uses native battle framing');
      assert.equal(await page.evaluate(() => fixture.native.getChildByName('sgs-background-edge-fill')), null);
      if (index === 0) await page.screenshot({ path: path.join(out, 'official-wallpaper-ultrawide.png') });
    }
    await page.evaluate(() => {
      fixture.registry.select('backgrounds', null);
      Object.assign(V2t, { IsInGame: false, SceneRightWidth: 0 });
      fixture.resize(1200, 850, 1200, 850);
    });
    await page.setViewportSize({ width: 1200, height: 850 });
    assert.deepEqual(await page.evaluate(layout), { wide: false, width: 1600, height: 960, scale: 850 / 960, x: -108, y: 0 });
  }

  await page.evaluate(() => {
    fixture.setScene('ModeScene');
    fixture.writeNativeBackground('res/hall.png');
    fixture.useOfficialWallpaper(25);
  });
  const globalToggle = page.getByText('全局背景', { exact: true });
  await globalToggle.click();
  await page.waitForFunction(() => fixture.registry.globalBackground && fixture.native.bg.skin === 'res/wallpaper/bg/official-global.png');
  assert.equal(await page.evaluate(() => fixture.registry.current), null);
  await page.evaluate(() => {
    fixture.setScene('RoomScene');
    fixture.writeNativeBackground('res/room.png');
    // The synthetic image setter does not dispatch COMPLETE for fixture art.
    fixture.native.bgLoadComplete();
  });
  assert.equal(await page.evaluate(() => fixture.native.bg.skin), 'res/wallpaper/bg/official-global.png');
  await page.screenshot({ path: path.join(out, 'official-global-room.png') });
  await page.evaluate(() => fixture.useOfficialWallpaper(26));
  await page.waitForFunction(() => fixture.native.bgEffect?.url === 'res/wallpaper/ani/official-global.sk' && fixture.native.bgEffect.running && fixture.native.bg.skin === null);
  await page.evaluate(() => fixture.useOfficialWallpaper(100001));
  await page.waitForFunction(() => fixture.native.bgLiveEffect?.url === 'res/wallpaper/ani/official-global.json' && fixture.native.bgLiveEffect.running && !fixture.native.bgEffect);
  await page.screenshot({ path: path.join(out, 'official-global-motion.png') });
  await globalToggle.click();
  assert.equal(await page.evaluate(() => fixture.native.bg.skin), 'res/room.png');
  await page.evaluate(() => {
    fixture.useOfficialWallpaper(24);
    fixture.setScene(null);
    fixture.native.SetBgLiveEffect('res/wallpaper/ani/native.json');
  });
  await page.waitForFunction(() => fixture.native.bgLiveEffect?.running && fixture.native.bg?.skin === null);
  await page.evaluate(() => fixture.registry.select('backgrounds', { name: '官方动态演练',
    url: 'res/wallpaper/small/live.png', officialWallpaper: true,
    wallpaperMotion: { kind: 'spine', url: 'res/wallpaper/ani/live.json' } }));
  await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用');
  assert.deepEqual(await page.evaluate(() => {
    const { native, registry } = fixture;
    const root = native.getChildByName('sgs-background-motion'), effect = root.getChildAt(0);
    return [root.visible, effect.url, effect.animation, effect.loop, effect.running, native.bg.visible,
      native.bgLiveEffect.visible, registry.current.officialWallpaper];
  }), [true, 'res/wallpaper/ani/live.json', 0, true, true, true, false, true]);
  await page.screenshot({ path: path.join(out, 'official-wallpaper-motion.png') });
  assert.equal(await page.getByRole('group', { name: '背景播放', exact: true }).count(), 0);
  await page.evaluate(() => {
    fixture.scene.currentWeatherWallPaper = 1;
    fixture.scene.OnWeatherWallPaperChange();
  });
  assert.equal(await page.evaluate(() => fixture.native.getChildByName('sgs-background-motion').visible), false);
  assert.equal(await page.evaluate(() => fixture.native.bgLiveEffect.visible), true);
  await page.evaluate(() => {
    fixture.scene.currentWeatherWallPaper = 0;
    fixture.scene.OnNormalWallPaperChange();
  });
  assert.equal(await page.evaluate(() => fixture.native.getChildByName('sgs-background-motion').visible), true);
  assert.equal(await page.evaluate(() => fixture.native.bgLiveEffect.visible), false);
  await page.evaluate(() => fixture.registry.setAnimated('backgrounds', false));
  await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用');
  assert.deepEqual(await page.evaluate(() => {
    const root = fixture.native.getChildByName('sgs-background-motion'), effect = root.getChildAt(0);
    return [root.visible, effect.url, effect.running, effect.loop];
  }), [true, 'res/wallpaper/ani/live.json', true, true]);
  assert.equal(await page.evaluate(() => fixture.native.bg.visible), true);
  assert.equal(await page.evaluate(() => fixture.native.bgLiveEffect.visible), false);
  await page.evaluate(() => {
    fixture.native.RemovebgEffect();
    fixture.registry.select('backgrounds', null);
  });
  const button = page.getByRole('button', { name: '作为牌局背景', exact: true });
  await page.evaluate(()=>{fixture.detail.skinData.skinBaseVo.SkinBigUrl=()=>{throw Error('skin config pending');};});
  await page.waitForTimeout(250);assert.equal(await button.isVisible(),false);
  await page.evaluate(()=>{fixture.detail.skinData.skinBaseVo.SkinBigUrl=()=> 'res/skin.png';});
  await page.waitForTimeout(250);assert.equal(await button.isVisible(),true);
  await page.evaluate(()=>{fixture.detail.isHor=false;});
  await page.waitForTimeout(250); assert.equal(await button.isVisible(),false);
  await page.screenshot({path:path.join(out,'portrait-no-button.png')});
  await page.evaluate(()=>{fixture.detail.isHor=true;fixture.detail.skinImg.texture={width:800,height:1200};});
  await page.waitForTimeout(250); assert.equal(await button.isVisible(),false);
  await page.evaluate(()=>{fixture.detail.skinImg.texture={width:1600,height:900};});
  await page.waitForTimeout(250); assert.equal(await button.isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'下载皮肤原图',exact:true}).isVisible(),true);
  await page.screenshot({path:path.join(out,'skin-actions.png')});
  const download = page.getByRole('button', { name: '下载皮肤原图', exact: true });
  async function clickSkinAction(kind) {
    const { x, y } = await page.evaluate(kind => {
      const button = fixture.skinAction(kind);
      return button.localToGlobal(new Laya.Point(button.width / 2, button.height / 2));
    }, kind);
    await page.mouse.click(x, y);
  }
  // Open a sibling window above the still-mounted detail, just like a painting
  // reached through the acquisition link. Both native controls must survive.
  await button.focus();
  await page.evaluate(() => {
    const cover = new Laya.Sprite();
    cover.size(800, 390);
    cover.graphics.drawRect(0, 0, 800, 390, '#373044');
    const title = new Laya.Text();
    Object.assign(title, { text: '绘卷 · 覆盖皮肤详情', fontSize: 24, color: '#f0e0ba', x: 120, y: 150 });
    cover.addChild(title);
    cover.mouseEnabled = true;
    fixture.coverClicks = 0;
    cover.on('click', cover, () => { fixture.coverClicks++; });
    fixture.cover = Laya.stage.addChild(cover);
    fixture.originalActions = ['background', 'download'].map(fixture.skinAction);
    fixture.originalDetail = fixture.detail.skinData;
  });
  await page.keyboard.press('Enter');
  await clickSkinAction('background');
  await clickSkinAction('download');
  assert.equal(await page.evaluate(() => fixture.coverClicks), 2);
  assert.equal(await page.evaluate(() => fixture.registry.current), null);
  await button.waitFor({ state: 'hidden' });
  await download.waitFor({ state: 'hidden' });
  await page.screenshot({ path: path.join(out, 'skin-actions-covered.png') });
  assert.equal(await page.evaluate(() => fixture.originalActions.every(node =>
    node.visible && node.parent === fixture.detail.contentSprite)), true);
  await page.evaluate(() => fixture.cover.destroy(true));
  await button.waitFor(); await download.waitFor();
  assert.equal(await page.evaluate(() => fixture.originalDetail === fixture.detail.skinData &&
    fixture.originalActions.every(node => node === fixture.detail.contentSprite.getChildByName(node.name))), true);
  await page.screenshot({ path: path.join(out, 'skin-actions-restored.png') });
  await page.evaluate(() => fixture.skinSettings.set('quickDownload', false));
  await download.waitFor({ state: 'hidden' });
  assert.equal(await button.isVisible(), true);
  await page.evaluate(() => { fixture.skinSettings.set('quickDownload', true); fixture.skinSettings.set('backgroundShortcut', false); });
  await button.waitFor({ state: 'hidden' });
  await download.waitFor();
  await page.evaluate(() => { fixture.skinSettings.set('backgroundShortcut', true); fixture.skinSettings.set('advanced', false); });
  await download.waitFor({ state: 'hidden' });
  await button.waitFor({ state: 'hidden' });
  await page.evaluate(() => fixture.skinSettings.set('advanced', true));
  await button.waitFor(); await download.waitFor();
  assert.equal(await page.evaluate(()=>{fixture.detail.Close();return !fixture.skinAction('background').visible && !fixture.skinAction('download').visible;}),true);
  await page.waitForTimeout(250); assert.equal(await button.isVisible(),false);
  await page.evaluate(()=>fixture.detail.enterWindow()); await page.waitForTimeout(250);
  await page.evaluate(()=>{fixture.detail.isHor=false;});await page.waitForTimeout(250);
  assert.equal(await button.isVisible(),false);assert.equal(await page.getByRole('button',{name:'下载皮肤原图',exact:true}).isVisible(),true);
  await page.screenshot({path:path.join(out,'portrait-download.png')});
  await page.route('https://official.fixture/skin.png',route=>route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGAAAAABJRU5ErkJggg==','base64'),headers:{'access-control-allow-origin':'*'}}));
  await page.evaluate(()=>{fixture.detail.skinData.skinBaseVo.SkinBigUrl=()=> 'https://official.fixture/skin.png';});
  const saved=page.waitForEvent('download');await clickSkinAction('download');assert.match((await saved).suggestedFilename(),/123_1.png$/);
  const originals = [];
  await page.route('https://official.fixture/original*.png', route => {
    originals.push(route.request().url());
    return route.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' },
      body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGAAAAABJRU5ErkJggg==','base64') });
  });
  await page.evaluate(() => {
    const detail = fixture.detail;
    detail.Close();
    detail.skinData = { isGeneral: true, generalID: 12 };
    detail.generalinfo = { Id: 12, ItemNameSimpleNoColor: '演练武将',
      GeneralBigImgUrl: 'https://official.fixture/original.png',
      GeneralBigImgUrlEtc: mode => 'https://official.fixture/original_' + mode + '.png' };
    detail.curOriSkinMode = 1;
    detail.skinImg.skin = detail.generalinfo.GeneralBigImgUrl;
    detail.enterWindow();
  });
  await download.waitFor();
  assert.equal(await button.isVisible(), false);
  await page.screenshot({ path: path.join(out, 'original-download.png'), clip: { x: 70, y: 50, width: 690, height: 310 } });
  const first = page.waitForEvent('download');
  await clickSkinAction('download');
  assert.equal((await first).suggestedFilename(), '演练武将原皮_12_1.png');
  await page.evaluate(() => {
    const detail = fixture.detail;
    detail.curOriSkinMode = 2;
    detail.skinImg.skin = detail.generalinfo.GeneralBigImgUrlEtc(2);
  });
  const second = page.waitForEvent('download');
  await download.press('Enter');
  assert.equal((await second).suggestedFilename(), '演练武将原皮_12_2.png');
  assert.deepEqual(originals, ['https://official.fixture/original.png', 'https://official.fixture/original_2.png']);
  await page.evaluate(() => {
    fixture.detail.skinData = fixture.originalDetail;
    fixture.detail.skinImg.skin = 'res/skin.png';
    delete fixture.detail.curOriSkinMode;
    delete fixture.detail.generalinfo;
  });
  await page.evaluate(()=>{fixture.detail.isHor=true;fixture.detail.skinData.skinBaseVo.SkinBigUrl=()=> 'res/skin.png';});await page.waitForTimeout(250);
  await button.focus(); await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>fixture.native.bg.skin),'res/skin.png');
  // Execute the captured native load completion: effects are cleared, arbitrary
  // SpecialBackground children are not removed or hidden.
  await page.evaluate(()=>{fixture.native.bgLoadComplete();fixture.detail.visible=false;});
  assert.deepEqual(await page.evaluate(()=>({w:fixture.native.bg.width,h:fixture.native.bg.height,x:fixture.native.bg.x,y:fixture.native.bg.y,sx:fixture.native.bg.scaleX,sy:fixture.native.bg.scaleY})),{w:800,h:1200,x:(1200-800*(850/1200))/2,y:0,sx:850/1200,sy:850/1200});
  await page.screenshot({path:path.join(out,'aspect-portrait.png')});
  await page.evaluate(()=>fixture.resize(1000,700,2000,1400));
  assert.deepEqual(await page.evaluate(()=>[fixture.native.bg.scaleX,fixture.native.bg.scaleY,fixture.native.bg.x,fixture.native.bg.y]),[700/1200,700/1200,(1000-800*(700/1200))/2,0]);
  await page.evaluate(()=>{fixture.scene.currentWeatherWallPaper=123;fixture.native.updateBgSize();});
  assert.equal(await page.evaluate(()=>fixture.native.bg.width),1600,'weather keeps native layout');
  assert.equal(await page.evaluate(()=>fixture.native.getChildByName('sgs-background-edge-fill').visible),false);
  await page.evaluate(()=>{fixture.scene.currentWeatherWallPaper=0;fixture.resize(1200,850,1200,850);});
  await page.mouse.click(550,290);
  assert.equal(await page.evaluate(()=>fixture.getClicks()),1);
  assert.equal(await page.evaluate(()=>fixture.special.visible),true);
  // Unowned / locked skin exposes the same public dynamic resources. Enter
  // selects the default dynamic mode; an already saved legacy image enriches.
  await page.evaluate(()=>{
    fixture.detail.visible=true;fixture.detail.isOwnDynamic=false;fixture.detail.ownNum=0;
    Object.assign(fixture.detail.skinData.skinBaseVo,{ResType:3,NewSkinJudge:1,canUpdateDynamic:()=>true,DynamicSkinBigSkeletonUrlNew:()=> 'res/animate/skinEffectNew/123'});
  });
  await page.waitForFunction(()=>fixture.registry.status==='动态牌局背景已启用');
  assert.equal(await page.getByRole('button',{name:'动态',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>fixture.native.getChildByName('sgs-background-motion').visible),true);
  const backgroundClips = () => page.evaluate(() => fixture.native.getChildByName('sgs-background-motion').getChildAt(0).startedClips);
  assert.deepEqual(await backgroundClips(), [{ clip: 'DaiJi', loop: true }]);
  const attack = page.getByRole('switch', { name: '攻击特效' });
  const attackNodes = () => page.evaluate(() => fixture.native.getChildByName('sgs-background-motion')?._children.filter(node => node.animation === 'GongJi').length ?? 0);
  assert.equal(await attack.isChecked(), true);
  await page.evaluate(() => fixture.seat.event('USE_CARD', [1, 2]));
  assert.equal(await attackNodes(), 0);
  await page.evaluate(() => fixture.seat.event('USE_CARD', [1, 1]));
  assert.equal(await attackNodes(), 2);
  await page.waitForFunction(() => fixture.native.getChildByName('sgs-background-motion')._children.some(node => node.animation === 'GongJi' && node.visible));
  await page.screenshot({path:path.join(out,'dynamic-playing.png')});
  await attack.focus(); await page.keyboard.press('Space');
  assert.equal(await attack.isChecked(), false);
  assert.equal(await attackNodes(), 0);
  assert.equal(await page.evaluate(() => fixture.registry.status), '动态牌局背景已启用');
  await page.evaluate(() => fixture.seat.event('USE_SKILL_CARD', [8, 1]));
  assert.equal(await attackNodes(), 0);
  await attack.click();
  await page.evaluate(() => fixture.seat.event('USE_SKILL_CARD', [8, 1]));
  assert.equal(await attackNodes(), 2);
  await page.evaluate(() => fixture.native.getChildByName('sgs-background-motion')._children.find(node => node.animation === 'GongJi').event(Laya.Event.STOPPED));
  assert.equal(await attackNodes(), 0);
  const panelLayout = async (width, offset) => {
    const bounds = await page.evaluate(({width, offset}) => {
      const panel = document.querySelector('#panel');
      panel.style.width = `${width}px`;
      panel.style.setProperty('--sgs-font-offset', `${offset}px`);
      const content = panel.shadowRoot.querySelector('[data-sgs-backgrounds]');
      const row = content.querySelector('.bg-attack');
      const [label, slider] = row.children;
      return { panelWidth: panel.getBoundingClientRect().width, panelRight: panel.getBoundingClientRect().right,
        contentRight: content.getBoundingClientRect().right, labelRight: label.getBoundingClientRect().right,
        switchLeft: slider.getBoundingClientRect().left, switchRight: slider.getBoundingClientRect().right,
        switchWidth: slider.getBoundingClientRect().width, style: getComputedStyle(slider).appearance,
        rowFits: row.scrollWidth === row.clientWidth, labelHeight: label.getBoundingClientRect().height,
        lineHeight: parseFloat(getComputedStyle(label).lineHeight) };
    }, {width, offset});
    assert.equal(bounds.panelWidth, width);
    assert.equal(bounds.style, 'none');
    assert.equal(bounds.switchWidth, 30);
    assert.ok(bounds.labelRight < bounds.switchLeft && bounds.switchRight <= bounds.contentRight && bounds.contentRight < bounds.panelRight);
    assert.ok(bounds.rowFits && Math.abs(bounds.labelHeight - bounds.lineHeight) < 1);
  };
  const tune = page.getByRole('button', { name: '微调背景' });
  const vertical = page.getByRole('slider', { name: '上下位置' });
  await tune.press('Enter');
  const motionBefore = await page.evaluate(() => {
    const motion = fixture.beforeTune = fixture.native.getChildByName('sgs-background-motion');
    return { y: motion.y, h: fixture.native.scrollRect?.height ?? cAt.gameHeight };
  });
  await vertical.press('ArrowDown');
  await vertical.press('ArrowUp');
  assert.equal(await vertical.inputValue(), '0');
  await vertical.press('PageUp');
  await vertical.press('PageUp');
  assert.equal(await vertical.inputValue(), '12');
  assert.ok(await page.evaluate(({ y, h }) => {
    const motion = fixture.native.getChildByName('sgs-background-motion');
    return fixture.beforeTune === motion && Math.abs(motion.y - y - h * .12) < 1;
  }, motionBefore));
  for (const width of [248, 280, 420]) {
    for (const offset of [-2, -1, 0, 2]) await panelLayout(width, offset);
    assert.ok(await page.locator('.bg-framing').evaluate(node =>
      [...node.querySelectorAll('.bg-axis,.bg-foot,.bg-current')].every(row => row.scrollWidth <= row.clientWidth + 1)));
    await page.locator('.bg-framing').screenshot({ path: path.join(out, 'framing-' + width + '.png') });
    await tune.click();
    await page.screenshot({path:path.join(out,`attack-panel-${width}.png`)});
    await tune.click();
  }
  await page.getByRole('button', { name: '重置微调' }).click();
  assert.equal(await vertical.inputValue(), '0');
  await tune.click();
  await page.evaluate(() => {
    document.querySelector('#panel').style.cssText += ';background:#f7f3e8;--sgs-bg:#f2e9d6;--sgs-text:#30291e;--sgs-muted:#615747;--sgs-accent:#805714;--sgs-border:#b9ab90;--sgs-surface:#f7f3e8;max-height:145px;overflow:auto';
  });
  for (const offset of [-2, -1, 0, 2]) await panelLayout(248, offset);
  await page.screenshot({path:path.join(out,'attack-panel-light-scroll.png')});
  await page.evaluate(() => {
    document.querySelector('#panel').style.cssText += ';background:#24241f;--sgs-bg:#201e1a;--sgs-text:#eee3cc;--sgs-muted:#b7aa8c;--sgs-accent:#dbba70;--sgs-border:#665b42;--sgs-surface:#2c2922;max-height:none;overflow:visible';
  });
  const touch = await page.context().newCDPSession(page);
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  for (const viewport of [{ width: 1024, height: 1366 }, { width: 1366, height: 1024 }, { width: 512, height: 768 }]) {
    await page.setViewportSize(viewport);
    await panelLayout(248, 2);
    for (const checked of [false, true]) {
      const bounds = await attack.boundingBox();
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bounds.x + 15, y: bounds.y + 9 }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      assert.equal(await attack.isChecked(), checked);
    }
  }
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await touch.detach();
  await page.setViewportSize({ width: 1200, height: 850 });
  await page.getByRole('button',{name:'静态',exact:true}).focus();await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>fixture.native.getChildByName('sgs-background-motion')),null);
  assert.equal(await page.evaluate(()=>fixture.settings.get('animated')),false);
  assert.equal(await attack.isDisabled(), true);
  await page.getByRole('button',{name:'动态',exact:true}).click();
  await page.waitForFunction(()=>fixture.registry.status==='动态牌局背景已启用');
  await page.evaluate(() => { fixture.detail.skinData.skinBaseVo.HasGongJi = false; });
  await attack.waitFor({ state: 'hidden' });
  await page.evaluate(() => { fixture.detail.skinData.skinBaseVo.HasGongJi = true; });
  await attack.waitFor();
  await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用');
  await page.evaluate(()=>{fixture.scene.currentWeatherWallPaper=1;fixture.native.updateBgSize();fixture.registry.refresh();});
  assert.equal(await page.evaluate(()=>fixture.native.getChildByName('sgs-background-motion').visible),false);
  await page.evaluate(()=>{fixture.scene.currentWeatherWallPaper=0;fixture.native.updateBgSize();fixture.registry.refresh();});
  assert.equal(await page.evaluate(()=>fixture.native.getChildByName('sgs-background-motion').visible),true);
  assert.deepEqual(await backgroundClips(), [{ clip: 'DaiJi', loop: true }, { clip: 'DaiJi', loop: true }]);
  await page.evaluate(()=>fixture.scene.SetWallPaperByUrl('res/skill.png'));
  await page.getByRole('button',{name:'静态',exact:true}).click();
  assert.equal(await page.evaluate(()=>fixture.native.bg.skin),'res/skill.png');
  await page.evaluate(()=>fixture.scene.onWallPaperChange());
  await page.getByRole('button',{name:'动态',exact:true}).click();
  await page.waitForFunction(()=>fixture.registry.status==='动态牌局背景已启用');
  await page.evaluate(() => {
    const gameManager = Object.assign(new Laya.EventDispatcher(), { GameStartPlay: true });
    fixture.setScene(null, { SceneName: 'RogueLikeGameScene', gameManager, SelfSeatUi: { seat: { General: {} } } });
  });
  await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用');
  assert.deepEqual(await page.evaluate(() => {
    const { scene, registry, native } = fixture;
    const motion = native.getChildByName('sgs-background-motion');
    scene.gameManager.GameStartPlay = false;
    scene.SelfSeatUi = null;
    scene.waitFightId = true;
    registry.refresh();
    native.updateBgSize();
    const retained = motion.visible && motion === native.getChildByName('sgs-background-motion');
    scene.gameManager.event('GAME_OVER_EVENT');
    registry.refresh();
    const settled = motion.visible && motion === native.getChildByName('sgs-background-motion');
    fixture.setScene('RogueSmallMapScene');
    const released = motion.destroyed;
    fixture.setScene(null);
    return { retained, settled, released };
  }), { retained: true, settled: true, released: true });
  await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用');
  // Decode a real, locally generated video through the bundled VideoTexture.
  const videoBytes = await recordFixtureVideo(page, 'video/webm');
  assert.ok(videoBytes.length>200,'fixture video includes encoded frames');
  await page.route('https://backgrounds.test/skin.mp4',route=>route.fulfill({status:200,contentType:'video/webm',headers:{'Access-Control-Allow-Origin':'*'},body:videoBytes}));
  await page.evaluate(()=>{
    fixture.registry.select('backgrounds',{...fixture.registry.current,dynamic:{kind:'video',url:'https://backgrounds.test/skin.mp4',width:594,height:335}});
  });
  await page.waitForFunction(()=>fixture.registry.status==='动态牌局背景已启用' || fixture.registry.status.includes('失败'));
  assert.equal(await page.evaluate(()=>fixture.registry.status),'动态牌局背景已启用');
  await page.evaluate(() => {
    const texture = Laya.VideoTexture._videoTexturePool.find(t => t.video);
    const update = texture._updateVideoData;
    fixture.videoUploads = 0;
    texture._updateVideoData = function (...args) {
      fixture.videoUploads++;
      return Reflect.apply(update, this, args);
    };
  });
  await page.waitForFunction(() => fixture.videoUploads >= 2, null, { timeout: 4000 });
  assert.equal(await page.evaluate(()=>Laya.VideoTexture._videoTexturePool.filter(t=>t.video).length),1);
  const videoShot = await page.screenshot({path:path.join(out,'video-playing.png')});
  const pixel = await page.evaluate(async bytes=>{
    const bitmap=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'}));
    const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const c=canvas.getContext('2d');c.drawImage(bitmap,0,0);return [...c.getImageData(200,550,1,1).data];
  },[...videoShot]);
  assert.ok(pixel[0]>55 && pixel[2]>90,`decoded video is visible in the canvas: ${pixel}`);
  await page.getByRole('button',{name:'静态',exact:true}).click();
  assert.equal(await page.evaluate(()=>Laya.VideoTexture._videoTexturePool.filter(t=>t.video).length),0);
  await page.evaluate(()=>{
    Object.assign(fixture.detail.skinData.skinBaseVo,{ResType:2,DynamicSkinBigSkeletonUrl:'res/bone/123',ManyPeopleResourceList:['role']});
    // Select again instead of reusing the video's saved resource form.
    fixture.registry.select('backgrounds',null);
  });
  await button.waitFor(); await clickSkinAction('background');
  await page.getByRole('button',{name:'动态',exact:true}).click();
  await page.waitForFunction(()=>fixture.registry.status==='动态牌局背景已启用');
  assert.equal(await page.evaluate(()=>fixture.native.getChildByName('sgs-background-motion').numChildren),2);
  assert.equal(await attack.count(), 0);
  for (const width of [248,280,420]) {
    await page.evaluate(width=>document.querySelector('#panel').style.width=width+'px',width);
    await page.screenshot({path:path.join(out,`panel-${width}.png`)});
    assert.equal(await page.evaluate(()=>{const p=document.querySelector('#panel');return p.scrollWidth<=p.clientWidth;}),true);
  }
  await page.evaluate(()=>{
    document.querySelector('#panel').style.cssText+=';background:#f7f3e8;--sgs-text:#30291e;--sgs-muted:#615747;--sgs-accent:#805714;--sgs-border:#b9ab90;--sgs-surface:#f7f3e8;width:248px;max-height:160px;overflow:auto';
    fixture.registry.select('backgrounds',{name:'很长的皮肤名称'.repeat(18),url:'res/skin.png'});
  });
  await page.screenshot({path:path.join(out,'light-long.png')});
  await tune.click();
  await page.getByRole('button', { name: '下移', exact: true }).click();
  await page.getByRole('button', { name: '放大', exact: true }).click();
  await page.screenshot({path:path.join(out,'framing-light-scroll.png')});
  await page.getByRole('button', { name: '重置微调' }).click();
  await tune.click();
  await page.getByRole('button',{name:'恢复游戏背景'}).click();
  assert.equal(await page.evaluate(()=>fixture.native.bg.skin),'res/personal.png');

  const remoteRequests = [];
  page.on('request', request => {
    if (/^https?:/i.test(request.url())) remoteRequests.push(request.url());
  });
  const imageFile = async (name, mimeType, width = 640, height = 480) => {
    const data = await page.evaluate(({ mimeType, width, height }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const g = canvas.getContext('2d');
      g.fillStyle = '#365f82'; g.fillRect(0, 0, width, height);
      g.fillStyle = '#f0bd63'; g.beginPath(); g.arc(390, 86, 28, 0, Math.PI * 2); g.fill();
      return canvas.toDataURL(mimeType).split(',')[1];
    }, { mimeType, width, height });
    return { name, mimeType, buffer: Buffer.from(data, 'base64') };
  };
  const picker = page.getByRole('button', { name: '选择本地文件' });
  const png = await imageFile('本地背景.png', 'image/png');
  const dialogOpened = page.waitForEvent('filechooser');
  await picker.focus(); await page.keyboard.press('Enter');
  await (await dialogOpened).setFiles(png);
  await page.waitForFunction(() => fixture.registry.status === '静态牌局背景已启用');
  const local = await page.evaluate(() => ({
    choice: fixture.registry.current, url: fixture.native.bg.skin,
    width: fixture.native.bg.width, height: fixture.native.bg.height,
  }));
  assert.match(local.url, /^blob:/);
  assert.deepEqual([local.width, local.height], [640, 480]);
  assert.equal(local.choice.name, png.name);
  assert.equal(local.choice.url, undefined, 'blob URLs are session-only');
  assert.equal(await page.getByRole('group', { name: '背景播放' }).count(), 0);
  assert.equal(await attack.count(), 0);
  assert.equal(await page.evaluate(() => fixture.settings.get('animated')), true);
  const screenshot = await page.screenshot({path:path.join(out, 'local-static.png')});
  const localPixel = await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    return [...ctx.getImageData(800, 280, 1, 1).data];
  }, [...screenshot]);
  assert.deepEqual(localPixel, [54, 95, 130, 255], 'the selected local image is rendered on the game canvas');
  await page.evaluate(() => {
    fixture.detail.visible = fixture.special.visible = false;
    document.querySelector('#panel').style.maxHeight = '365px';
    const seats = fixture.testSeats = new Laya.Sprite();
    for (const x of [320, 500, 680]) seats.graphics.drawRect(x, 0, 160, 210, '#292f39', '#bb9855', 2);
    Laya.stage.addChild(seats);
  });
  await tune.click();
  await page.screenshot({ path: path.join(out, 'framing-covered.png') });
  const slider = await vertical.boundingBox();
  await page.mouse.move(slider.x + slider.width / 2, slider.y + slider.height / 2);
  await page.mouse.down();
  await page.mouse.move(slider.x + slider.width * .72, slider.y + slider.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => fixture.native.bg.y > 110);
  assert.ok(await page.evaluate(() => {
    const bg = fixture.native.bg;
    return bg.y + (86 - 28) * bg.scale > 210 && bg.y + (86 + 28) * bg.scale < 520;
  }), 'dragging the picture down clears the upper row without zooming');
  const revealed = await page.screenshot({ path: path.join(out, 'framing-clear.png') });
  assert.ok(await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const bg = fixture.native.bg;
    return [-20, 0, 20].every(y => ctx.getImageData(bg.x + 390 * bg.scale, bg.y + (86 + y) * bg.scale, 1, 1).data[0] > 220);
  }, [...revealed]), 'the target is visible below the seats on the actual canvas');
  await page.evaluate(() => fixture.testSeats.destroy(true));
  await vertical.press('End');
  await page.getByRole('slider', { name: '左右位置' }).press('ArrowLeft');
  await page.getByRole('slider', { name: '背景缩放' }).press('ArrowRight');
  assert.deepEqual(await page.evaluate(() => fixture.registry.framing), { x: -1, y: 30, zoom: 101 });
  await tune.click();

  const input = page.locator('[data-sgs-backgrounds] input[type=file]');
  const animation = Buffer.alloc(20);
  animation.writeUInt32BE(8); animation.write('acTL', 4); animation.writeUInt32BE(2, 8);
  const apng = Buffer.concat([png.buffer.subarray(0, 33), animation, png.buffer.subarray(33)]);
  const animatedWebp = Buffer.alloc(30);
  animatedWebp.write('RIFF'); animatedWebp.write('WEBPVP8X', 8); animatedWebp[20] = 2;
  for (const [file, message] of [
    [{ name: '动图.png', mimeType: 'image/png', buffer: apng }, /暂不支持 APNG/],
    [{ name: '动图.webp', mimeType: 'image/webp', buffer: animatedWebp }, /暂不支持动态 WebP/],
    [{ name: '伪装.png', mimeType: 'image/png', buffer: Buffer.from('<svg/>') }, /请选择 PNG/],
    [{ name: '损坏.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([255, 216, 255, 0]) }, /无法打开图片/],
  ]) {
    await input.setInputFiles(file);
    await page.getByRole('alert').filter({ hasText: message }).waitFor();
    assert.equal(await page.evaluate(() => fixture.native.bg.skin), local.url);
  }
  const canceled = page.waitForEvent('filechooser');
  await picker.click();
  await (await canceled).setFiles([]);
  assert.equal(await page.evaluate(() => fixture.native.bg.skin), local.url);
  await page.evaluate(() => fixture.scene.SetWallPaperByUrl('res/skill.png'));
  assert.equal(await page.evaluate(() => fixture.native.bg.skin), 'res/skill.png');
  await page.evaluate(() => {
    Laya.loader.clearRes(fixture.registry.localImage.url);
    fixture.scene.onWallPaperChange();
  });
  await page.waitForFunction(() => fixture.native.bg.skin.startsWith('blob:'));
  assert.deepEqual(remoteRequests, [], 'local image operations never request an HTTP(S) URL');

  await mount();
  await page.waitForFunction(() => fixture.registry.status === '静态牌局背景已启用');
  assert.equal(await page.evaluate(() => fixture.registry.current.name), png.name);
  assert.notEqual(await page.evaluate(() => fixture.native.bg.skin), local.url);
  assert.deepEqual(await page.evaluate(() => fixture.registry.framing), { x: -1, y: 30, zoom: 101 });
  assert.ok(await page.evaluate(() => {
    const bg = fixture.native.bg, h = fixture.native.scrollRect?.height ?? cAt.gameHeight;
    return Math.abs(bg.y + bg.height * bg.scale / 2 - h * .8) < 1;
  }));
  const readSaved = id => page.evaluate(id => new Promise((resolve, reject) => {
    const open = indexedDB.open('sgs-toolbox-backgrounds', 1);
    open.onsuccess = () => {
      const db = open.result, request = db.transaction('images').objectStore('images').get(id);
      request.onsuccess = () => { db.close(); resolve(Boolean(request.result)); };
      request.onerror = () => { db.close(); reject(request.error); };
    };
    open.onerror = () => reject(open.error);
  }), id);
  const bmp = Buffer.alloc(70, 0);
  bmp.write('BM'); bmp.writeUInt32LE(70, 2); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(2, 18); bmp.writeInt32LE(2, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28);
  let previousId = local.choice.localImageId;
  for (const file of [
    await imageFile('换一张.jpg', 'image/jpeg'),
    await imageFile('换一张.webp', 'image/webp'),
    { name: '换一张.bmp', mimeType: 'image/bmp', buffer: bmp },
  ]) {
    await input.setInputFiles(file);
    await page.waitForFunction(name => fixture.registry.current?.name === name && fixture.registry.status === '静态牌局背景已启用', file.name);
    assert.equal(await readSaved(previousId), false);
    assert.deepEqual(await page.evaluate(() => fixture.registry.framing), { x: 0, y: 0, zoom: 100 });
    previousId = await page.evaluate(() => fixture.registry.current.localImageId);
  }
  await page.getByRole('button',{name:'恢复游戏背景'}).click();
  assert.equal(await page.evaluate(() => fixture.native.bg.skin), 'res/personal.png');
  assert.equal(await readSaved(previousId), false);
  assert.equal(await page.getByRole('button', { name: '动态', exact:true }).getAttribute('aria-pressed'), 'true');

  const mp4 = { name: '本地动态背景.mp4', mimeType: 'video/mp4',
    buffer: await recordFixtureVideo(page, 'video/mp4;codecs=avc1.42001f') };
  assert.equal(mp4.buffer.toString('ascii', 4, 8), 'ftyp');
  const getVideo = () => Laya.VideoTexture._videoTexturePool.find(texture => texture.video)?.video;
  await input.setInputFiles(mp4);
  await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用');
  await page.waitForFunction(() => {
    const video = Laya.VideoTexture._videoTexturePool.find(texture => texture.video)?.video;
    return video?.currentTime > .2;
  });
  const localVideo = await page.evaluate(() => {
    const { video } = fixture.registry.localImage;
    return { videoUrl: video.url, choice: fixture.registry.current, historyId: fixture.registry.currentHistoryId };
  });
  assert.equal(localVideo.choice.localVideo, true);
  assert.equal(localVideo.choice.url, undefined);
  assert.deepEqual(await page.evaluate(() => {
    const { video } = Laya.VideoTexture._videoTexturePool.find(texture => texture.video);
    return [video.videoWidth, video.videoHeight, video.muted, video.loop];
  }), [320, 180, true, true]);
  await page.screenshot({ path: path.join(out, 'local-video-playing.png') });
  await page.evaluate(() => fixture.scene.SetWallPaperByUrl('res/skill.png'));
  assert.equal(await page.evaluate(() => Laya.VideoTexture._videoTexturePool.find(texture => texture.video).video.paused), true);
  assert.equal(await page.evaluate(() => fixture.native.bg.skin), 'res/skill.png');
  await page.evaluate(() => fixture.scene.onWallPaperChange());
  await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用'
    && !Laya.VideoTexture._videoTexturePool.find(texture => texture.video)?.video.paused);

  for (const [file, message] of [
    [{ name: '损坏.mp4', mimeType: 'video/mp4', buffer: Buffer.from('invalid video') }, /无法打开视频/],
    [{ name: '过大.webm', mimeType: 'video/webm', buffer: await recordFixtureVideo(page, 'video/webm', 4100, 64) }, /视频分辨率过大/],
  ]) {
    await input.setInputFiles(file);
    await page.getByRole('alert').filter({ hasText: message }).waitFor();
    assert.equal(await page.evaluate(() => fixture.registry.current?.name), mp4.name);
  }
  await page.getByRole('button', { name: '静态', exact: true }).click();
  await page.waitForFunction(() => fixture.registry.status === '静态牌局背景已启用');
  assert.equal(await page.evaluate(getVideo), undefined);
  assert.equal(await page.evaluate(() => fixture.settings.get('animated')), true);
  assert.equal(await page.evaluate(async url => fetch(url).then(() => false, () => true), localVideo.videoUrl), true);
  await mount();
  await page.waitForFunction(() => fixture.registry.status === '静态牌局背景已启用');
  assert.equal(await page.getByRole('button', { name: '静态', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: '动态', exact: true }).click();
  await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用');
  await page.evaluate(() => {
    const { video } = Laya.VideoTexture._videoTexturePool.find(texture => texture.video);
    video.dispatchEvent(new Event('error'));
  });
  assert.match(await page.evaluate(() => fixture.registry.status), /动态背景失败，已显示视频首帧/);
  assert.match(await page.evaluate(() => fixture.native.bg.skin), /^blob:/);
  await page.getByRole('button', { name: '恢复游戏背景' }).click();
  await page.evaluate(id => fixture.registry.restoreHistory('backgrounds', id), localVideo.historyId);
  await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用');
  assert.equal(await page.evaluate(() => fixture.registry.current.name), mp4.name);
  await page.getByRole('button', { name: '恢复游戏背景' }).click();
  assert.deepEqual(remoteRequests.filter(url => url !== 'https://backgrounds.fixture/'), []);

  const wide = await imageFile('一将横版.png', 'image/png', 1600, 640);
  const portrait = await imageFile('竖版.png', 'image/png', 400, 720);
  await page.route('https://web.sanguosha.com/x/pc/res/assets/runtime/general/**/shortcut-*.png', route => {
    const image = route.request().url().endsWith('/shortcut-first.png') ? portrait : wide;
    return route.fulfill({ contentType: image.mimeType, body: image.buffer, headers: { 'access-control-allow-origin': '*' } });
  });
  const jpeg = await imageFile('手杀横版.jpg', 'image/jpeg');
  const skinClient = currentClientPath ? await nativeWallpaperFixture() : { nativeMethod };
  await page.addScriptTag({ content: `window.skinEntry = {
    ${skinClient.nativeMethod('ue', '_')},
    ${skinClient.nativeMethod('ue', 'ShowWindowAfterCloseOther')},
  };` });
  await page.evaluate(async ([bytes, portraitBytes]) => {
    const { registry, skinSettings, scope } = fixture;
    let open;
    const nativeOpens = [];
    window.JH = { I: () => ({ IsFuncCloseByName: () => false }) };
    window.lNt = class { static OPEN_WINDOW = 'OPEN_WINDOW'; };
    const dispatcher = Object.assign(skinEntry, { windowNameList: [], event(event, payload) {
      nativeOpens.push([event, payload.WindowName, payload.Data]);
    } });
    const game = { getClass: name => name === 'SkinWindow' ? class {} : undefined,
      getSelf: () => ({ ClientId: 12 }), getDispatcher: () => dispatcher };
    const manager = new Check.PluginManager({ journal: new Check.SessionJournal(), settings: registry.settings,
      context: { window, document, backgrounds: registry, game, themes: { subscribe: () => () => {} } } });
    scope.add(() => manager.dispose());
    let releaseLandscape;
    const motionEvents = [];
    const download = async (resource, { signal }) => {
      if (resource === 'wide.jpg') {
        await new Promise(resolve => { releaseLandscape = resolve; });
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      }
      return Uint8Array.from(resource === 'portrait.png' ? portraitBytes : bytes);
    };
    const mobile = { id: 'cloud-1', number: '1', source: 'mobile', general: '势魏延', name: '狂志吞天',
      art: 'portrait.png', backgroundArt: 'wide.jpg', download };
    const cross = { id: 2, general: '界陆逊', name: '连营画卷', assets: [[1, 'shortcut-first']] };
    const catalogue = (entry, ...variants) => ({ searchSkins: query => ({
      all: !query || entry.general.includes(query) ? [entry] : [], categories: new Map(),
    }),
      skinForms: () => [entry, ...variants], skinVoices: () => [] });
    const crossCatalogue = catalogue(cross, { ...cross, assets: [[1, 'shortcut-second']], motion: { files: [] } });
    const local = { portraitBinding() {},
      yjcm: { current: crossCatalogue, load: async () => crossCatalogue },
      mobile: { load: async () => catalogue(mobile, { ...mobile, id: 'cloud-1#2', number: '1#2', art: 'preview.jpg',
        backgroundArt: undefined, mobileMotion: 'placeholder.zip' },
      { ...mobile, id: 'cloud-1#3', number: '1#3', backgroundArt: undefined }) } };
    const slot = manager.makeSlot({ manifest: { id: 'skins' }, activate(ctx) {
      fixture.applyCard = ctx.backgrounds.selectNativeSkin;
      fixture.canApplyCard = ctx.backgrounds.canSelectNativeSkin;
      open = Check.createYjcmPicker(ctx, local);
      ctx.skinWindows.register((source, trigger) => source === 'native'
        ? Check.openNativeSkinWindow(ctx) : open({ trigger }, source));
      ctx.backgrounds.registerSkinMotion((key, _signal, { quality }) => {
        const actor = new Laya.Sprite();
        actor.name = 'fixture-idle';
        actor.quality = quality;
        let frame = 0, width, height;
        const repaint = () => {
          actor.graphics.clear();
          actor.graphics.drawRect(width / 4, height / 4, width / 2, height / 2, (frame++ & 1) ? '#365f82' : '#3c6285');
          actor.frames = frame;
        };
        return { actor,
          fit(x, y, w, h) { actor.pos(x, y); width = w; height = h; repaint(); },
          setPlaying(value) { motionEvents.push([key, value]); if (value) Laya.timer.loop(35, actor, repaint); else Laya.timer.clearAll(actor); },
          dispose() { Laya.timer.clearAll(actor); actor.destroy(true); },
        };
      }, { quality: true });
    } }, { enabled: true });
    manager.slots.set('skins', slot);
    await manager.activate(slot);
    if (fixture.canApplyCard()) throw Error('背景处理尚未注册时不能显示卡片按钮');
    const background = manager.makeSlot({ manifest: { id: 'backgrounds', dependencies: ['skins'] }, activate(ctx) {
      fixture.skinWindows = ctx.skinWindows;
      ctx.backgrounds.registerNativeSkin(fixture.selectCard);
    } }, { enabled: true });
    manager.slots.set('backgrounds', background);
    await manager.activate(background);
    if (!fixture.canApplyCard()) throw Error('背景处理已注册但卡片入口不可用');
    const anchor = document.createElement('span');
    anchor.dataset.sgsToolbox = 'core'; document.body.append(anchor);
    fixture.skinShortcut = { open: (kind, offset = 0) => {
      anchor.style.setProperty('--sgs-font-offset', offset + 'px'); return open({}, kind);
    }, landscapePending: () => Boolean(releaseLandscape), finishLandscape: () => {
      const finish = releaseLandscape; releaseLandscape = null; finish();
    }, motionEvents, nativeOpens, enable: value => skinSettings.set('backgroundShortcut', value) };
  }, [[...jpeg.buffer], [...portrait.buffer]]);
  assert.deepEqual(await page.evaluate(async () => {
    const vo = { skinname: '测试横图', IsBanner: true, SkinBigUrl: state => 'res/card-' + state + '.png' };
    Laya.loader.cacheRes(vo.SkinBigUrl(2), wallpaperTexture);
    const stale = await fixture.applyCard(vo, 2, () => false);
    const saved = await fixture.applyCard(vo, 2, () => true);
    const { owner, url } = fixture.registry.current;
    fixture.registry.select('backgrounds', null);
    return [stale, saved, owner, url];
  }), [false, true, 'backgrounds', 'res/card-2.png']);
  const links = page.getByRole('group', { name: '皮肤入口' });
  const one = links.getByRole('button', { name: '一将皮肤', exact: true });
  const mobile = links.getByRole('button', { name: '手杀皮肤', exact: true });
  const nativeEntry = links.getByRole('button', { name: /本服皮肤管理/ });
  assert.equal(await nativeEntry.getAttribute('aria-keyshortcuts'), 'Control+Alt+K');
  async function checkStandaloneSkinPicker(picker) {
    assert.deepEqual(await picker.evaluate(dialog => {
      const style = getComputedStyle(dialog);
      const offset = parseFloat(style.getPropertyValue('--sgs-font-offset')) || 0;
      return {
        embedded: dialog.getRootNode().host.hasAttribute('data-native-panel'),
        fontSize: parseFloat(style.fontSize) - offset,
        searchHeight: dialog.querySelector('input[type=search]').offsetHeight,
        rowHeight: dialog.querySelector('.result').offsetHeight,
        thumbWidth: dialog.querySelector('.thumb').offsetWidth,
      };
    }), { embedded: false, fontSize: 14, searchHeight: 38, rowHeight: 213, thumbWidth: 161 });
  }
  await one.press('Enter');
  const crossPicker = page.getByRole('dialog', { name: '一将成名皮肤' });
  const query = crossPicker.getByRole('searchbox');
  await query.fill('不存在');
  assert.equal(await crossPicker.locator('.result').count(), 0);
  await query.fill('陆逊');
  await crossPicker.locator('.result').waitFor();
  await checkStandaloneSkinPicker(crossPicker);
  await query.press('Control+Alt+k');
  assert.deepEqual(await page.evaluate(() => fixture.skinShortcut.nativeOpens), []);
  await crossPicker.getByRole('button', { name: '关闭' }).click();
  assert.ok(await one.evaluate(button => button.getRootNode().activeElement === button));
  await mobile.click();
  const mobilePicker = page.getByRole('dialog', { name: '移动版皮肤' });
  await mobilePicker.getByRole('searchbox').fill('魏延');
  await mobilePicker.locator('.result').waitFor();
  await checkStandaloneSkinPicker(mobilePicker);
  await mobilePicker.screenshot({ path: path.join(out, 'standalone-mobile-skin-picker.png') });
  await mobilePicker.getByRole('button', { name: '关闭' }).click();
  await nativeEntry.click();
  await page.keyboard.press('Control+Alt+k');
  assert.deepEqual(await page.evaluate(() => fixture.skinShortcut.nativeOpens), [
    ['OPEN_WINDOW', 'SkinWindow', [2]], ['OPEN_WINDOW', 'SkinWindow', [2]],
  ]);
  const panel = page.locator('#panel');
  for (const [width, font, light] of [[248, 2, false], [280, 0, false], [420, -1, true], [420, -2, false]]) {
    await panel.evaluate((node, [width, font]) => {
      node.style.width = `${width}px`;
      node.style.setProperty('--sgs-font-offset', `${font}px`);
    }, [width, font]);
    assert.ok(await links.evaluate(group => Array.from(group.querySelectorAll('button')).every(button =>
      button.getBoundingClientRect().height >= 32 && button.scrollWidth <= button.clientWidth + 1 &&
      button.getBoundingClientRect().right <= group.getBoundingClientRect().right + 1)), `shortcuts fit at ${width}px`);
    if (light) {
      await panel.evaluate(node => {
        node.style.background = '#f7f2e6';
        for (const [key, value] of Object.entries({ text: '#282419', muted: '#67583b', surface: '#fff9ed', accent: '#7c581d', border: '#baa989' }))
          node.style.setProperty(`--sgs-${key}`, value);
      });
    }
    if (width === 248 || light) await panel.screenshot({ path: path.join(out, `skin-entry-panel-${width}.png`) });
  }
  const details = page.locator('.skin-background');
  const shortcut = details.getByRole('button', { name: '设为牌局背景', exact: true });
  const selectedShortcut = details.getByRole('button', { name: '已设为牌局背景', exact: true });
  const cardBackground = page.locator('.skin-card [data-action="background"]');
  const selectSkin = async (kind, offset) => {
    await page.evaluate(([kind, offset]) => { fixture.skinShortcut.open(kind, offset); }, [kind, offset]);
    const dialog = page.getByRole('dialog');
    await dialog.locator('.result').click();
    return dialog;
  };
  await page.evaluate(() => fixture.skinShortcut.enable(false));
  let importedDialog = await selectSkin('cross');
  assert.equal(await cardBackground.count(), 0);
  assert.equal(await shortcut.count(), 0);
  await importedDialog.getByRole('button', { name: '关闭' }).click();
  await page.evaluate(() => fixture.skinShortcut.enable(true));
  importedDialog = await selectSkin('cross');
  await importedDialog.getByRole('img', { name: '连营画卷预览' }).waitFor();
  assert.equal(await shortcut.count(), 0, 'Yjcm portrait-only form has no background action');
  await importedDialog.getByRole('button', { name: '第二形态' }).click();
  await shortcut.focus(); await page.keyboard.press('Enter');
  await selectedShortcut.waitFor();
  assert.equal(await cardBackground.getAttribute('aria-pressed'), 'true');
  await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用', null, { timeout: 4000 }).catch(async error => {
    throw new Error(JSON.stringify(await page.evaluate(() => ({ status: fixture.registry.status, current: fixture.registry.current,
      motionError: fixture.registry.binding?.motionError, motionEvents: fixture.skinShortcut.motionEvents }))), { cause: error });
  });
  const importedCross = await page.evaluate(() => fixture.registry.current);
  assert.match(importedCross.name, /第二形态$/);
  assert.ok(remoteRequests.some(url => url.endsWith('/big/static/shortcut-second.png')));
  await selectedShortcut.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(out, 'yjcm-skin-background.png') });
  await importedDialog.getByRole('button', { name: '关闭' }).click();
  assert.ok(await page.evaluate(() => {
    const bg = fixture.native.bg, viewport = fixture.native.scrollRect ?? { width: cAt.gameWidth, height: cAt.gameHeight };
    return bg.width * bg.scale >= viewport.width - 1 && bg.height * bg.scale >= viewport.height - 1;
  }), 'static fallback covers the viewport without stretching');
  const firstFrame = await page.evaluate(() => fixture.native.getChildByName('sgs-background-motion').getChildByName('fixture-idle').frames);
  await page.waitForFunction(previous => fixture.native.getChildByName('sgs-background-motion').getChildByName('fixture-idle').frames > previous, firstFrame);
  assert.equal(await page.evaluate(() => fixture.native.bg.visible), false, 'a transparent idle does not reveal the still');
  await page.evaluate(() => { fixture.previousMotion = fixture.native.getChildByName('sgs-background-motion'); });
  await tune.click();
  await vertical.press('ArrowDown');
  assert.ok(await page.evaluate(() => {
    const motion = fixture.previousMotion;
    return motion.visible && motion.getChildByName('fixture-idle').y === motion.height / 100;
  }));
  await page.getByRole('button', { name: '重置微调' }).click();
  await tune.click();
  await page.evaluate(() => fixture.scene.SetWallPaperByUrl('res/skill.png'));
  assert.equal(await page.evaluate(() => fixture.skinShortcut.motionEvents.at(-1)[1]), false);
  assert.equal(await page.evaluate(() => fixture.native.bg.visible), true, 'skills restore the native picture layer');
  await page.evaluate(() => fixture.scene.OnNormalWallPaperChange());
  await page.waitForFunction(() => fixture.skinShortcut.motionEvents.at(-1)[1] === true);
  const qualityGroup = page.getByRole('group', { name: '背景画质' });
  const highQuality = qualityGroup.getByRole('button', { name: '高', exact: true });
  const lowQuality = qualityGroup.getByRole('button', { name: '低', exact: true });
  assert.equal(await highQuality.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => fixture.previousMotion.getChildByName('fixture-idle').quality), 'high');
  await page.evaluate(() => fixture.scene.SetWallPaperByUrl('res/skill.png'));
  await lowQuality.focus(); await page.keyboard.press('Enter');
  assert.equal(await lowQuality.getAttribute('aria-pressed'), 'true');
  assert.ok(await page.evaluate(() => fixture.previousMotion.destroyed && fixture.native.bg.skin === 'res/skill.png'));
  await page.evaluate(() => fixture.scene.OnNormalWallPaperChange());
  await page.waitForFunction(() => fixture.native.getChildByName('sgs-background-motion')?.getChildByName('fixture-idle')?.quality === 'low' &&
    !fixture.native.bg.visible);
  assert.equal(await page.evaluate(() => fixture.registry.current.localImageId), importedCross.localImageId);

  importedDialog = await selectSkin('mobile');
  await page.waitForFunction(() => fixture.skinShortcut.landscapePending());
  assert.equal(await shortcut.count(), 0, 'the portrait preview alone cannot enable the action');
  await importedDialog.getByRole('button', { name: '第三形态' }).click();
  await page.evaluate(() => fixture.skinShortcut.finishLandscape());
  await importedDialog.getByRole('img', { name: '狂志吞天预览' }).waitFor();
  assert.equal(await shortcut.count(), 0, 'mobile portrait-only form has no background action');
  assert.equal(await page.evaluate(() => fixture.registry.current.localImageId), importedCross.localImageId);
  await importedDialog.getByRole('button', { name: '第一形态' }).click();
  await page.waitForFunction(() => fixture.skinShortcut.landscapePending());
  await page.evaluate(() => fixture.skinShortcut.finishLandscape());
  await shortcut.waitFor();
  await cardBackground.click();
  await selectedShortcut.waitFor();
  await page.waitForFunction(() => fixture.registry.status === '静态牌局背景已启用');
  assert.match(await page.evaluate(() => fixture.registry.current.name), /#1$/);
  assert.ok(await page.evaluate(() => fixture.previousMotion.destroyed && fixture.native.bg.visible));
  await importedDialog.getByRole('button', { name: '第二形态' }).click();
  await shortcut.click();
  await selectedShortcut.waitFor();
  await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用');
  assert.match(await page.evaluate(() => fixture.registry.current.name), /#1#2$/);
  assert.equal(await page.evaluate(() => fixture.native.bg.visible), false);
  assert.equal(await page.evaluate(() => fixture.native.getChildByName('sgs-background-motion').getChildByName('fixture-idle').quality), 'low');
  assert.equal(await readSaved(importedCross.localImageId), false);
  await importedDialog.getByRole('button', { name: '关闭' }).click();
  const history = await page.evaluate(() => fixture.registry.history.list());
  const recentCross = history.find(entry => entry.source === '一将成名' && entry.name === importedCross.name);
  const recentMobile = history.find(entry => entry.source === '移动版皮肤' && entry.name.endsWith('#1#2'));
  assert.ok(recentCross?.preview.startsWith('data:image/'));
  assert.ok(recentMobile?.preview.startsWith('data:image/'));
  for (const entry of [recentCross, recentMobile]) {
    await page.evaluate(id => fixture.registry.restoreHistory('backgrounds', id, { animated: true }), entry.id);
    await page.waitForFunction(name => fixture.registry.current?.name === name && fixture.registry.status === '动态牌局背景已启用', entry.name);
  }
  assert.equal((await page.evaluate(() => fixture.registry.history.list())).length, history.length,
    'switching to a previously used skin never duplicates history');
  await page.getByRole('button', { name: '静态', exact: true }).click();

  const qualityPanel = page.locator('#panel');
  for (const [width, font, light, viewport] of [
    [248, 2, false, { width: 800, height: 540 }],
    [280, 0, false, { width: 1024, height: 768 }],
    [420, -1, true, { width: 768, height: 1024 }],
    [420, -2, false, { width: 800, height: 540 }],
  ]) {
    await page.setViewportSize(viewport);
    await page.mouse.move(viewport.width - 5, viewport.height - 5);
    const original = await qualityPanel.evaluate((node, { width, font, light }) => {
      const previous = node.style.cssText;
      node.style.cssText += `;top:12px;width:${width}px;--sgs-font-offset:${font}px`;
      node.style.cssText += light
        ? ';background:#f7f3e8;--sgs-surface:#f2e9d6;--sgs-text:#30291e;--sgs-muted:#615747;--sgs-accent:#805714;--sgs-border:#b9ab90'
        : ';background:#24241f;--sgs-surface:#29271f;--sgs-text:#eee3cc;--sgs-muted:#b7aa8c;--sgs-accent:#dbba70;--sgs-border:#665b42';
      return previous;
    }, { width, font, light });
    const layout = await qualityGroup.evaluate(group => {
      const row = group.parentElement, label = row.firstElementChild;
      const text = document.createRange(); text.selectNode(label.firstChild);
      const caption = text.getBoundingClientRect(), tip = label.querySelector('button').getBoundingClientRect();
      const prior = row.previousElementSibling.lastElementChild.getBoundingClientRect();
      const segments = group.getBoundingClientRect();
      return { tipGap: tip.left - caption.right, centerDelta: tip.y + tip.height / 2 - caption.y - caption.height / 2,
        clip: row.scrollWidth - row.clientWidth, aligned: Math.abs(prior.left - segments.left) < 1,
        segmentSizes: [...group.children].map(button => button.getBoundingClientRect().width) };
    });
    assert.ok(layout.tipGap >= 4 && layout.tipGap <= 8 && Math.abs(layout.centerDelta) < 3 &&
      layout.clip <= 1 && layout.aligned && layout.segmentSizes.every(size => size >= 44), JSON.stringify(layout));
    await qualityPanel.screenshot({ path: path.join(out, `background-quality-${width}-${font}.png`) });
    await qualityPanel.evaluate((node, style) => { node.style.cssText = style; }, original);
  }
  await page.setViewportSize({ width: 1200, height: 850 });
  await page.waitForFunction(() => fixture.registry.status === '静态牌局背景已启用');
  const importedMobile = await page.evaluate(() => fixture.registry.current);
  assert.equal(importedMobile.animated, false);
  assert.equal(await page.evaluate(() => fixture.native.bg.visible), true);
  await page.getByRole('button', { name: '动态', exact: true }).click();
  await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用');
  assert.equal(await page.evaluate(() => fixture.registry.current.localImageId), importedMobile.localImageId);
  await page.getByRole('button', { name: '静态', exact: true }).click();

  for (const [width, offset] of [[248, 2], [280, 0], [420, -1], [420, -2]]) {
    await page.setViewportSize({ width, height: 370 });
    importedDialog = await selectSkin('mobile', offset);
    await page.waitForFunction(() => fixture.skinShortcut.landscapePending());
    await page.evaluate(() => fixture.skinShortcut.finishLandscape());
    await shortcut.scrollIntoViewIfNeeded();
    if (width === 248) await page.screenshot({ path: path.join(out, 'mobile-skin-background-248.png') });
    const geometry = await shortcut.evaluate(button => {
      const range = document.createRange(); range.selectNodeContents(button);
      const body = button.closest('.body');
      return { lines: range.getClientRects().length, action: button.getBoundingClientRect().toJSON(),
        body: body.getBoundingClientRect().toJSON(), overflow: body.scrollWidth - body.clientWidth };
    });
    const { lines, action, body, overflow } = geometry;
    assert.ok(lines === 1 && action.height >= 36 && action.right < width && action.top >= body.top - 1 &&
      action.bottom <= body.bottom + 1 && overflow <= 1, JSON.stringify(geometry));
    await importedDialog.getByRole('button', { name: '关闭' }).click();
  }
  await page.setViewportSize({ width: 1200, height: 850 });
  await mount();
  await page.waitForFunction(() => fixture.registry.status === '静态牌局背景已启用');
  assert.deepEqual(await page.evaluate(() => fixture.registry.current), importedMobile);
  assert.equal(await page.evaluate(() => fixture.settings.get('skinQuality')), 'low');
  await page.getByRole('button',{name:'恢复游戏背景'}).click();
  assert.equal(await readSaved(importedMobile.localImageId), false);

  const officialReplay = process.env.SGS_BACKGROUND_OFFICIAL_REPLAY === '1';
  const mobileReplay = process.env.SGS_BACKGROUND_MOBILE_REPLAY === '1';
  if (officialReplay || mobileReplay) {
    const officialOutput = path.join(out, officialReplay ? 'cross-server-framing' : 'mobile-framing');
    await mkdir(officialOutput, { recursive: true });
    const mobileFixtures = process.env.SGS_BACKGROUND_MOBILE_FIXTURES;
    if (mobileReplay) assert.ok(mobileFixtures, '手杀回放需要 SGS_BACKGROUND_MOBILE_FIXTURES 素材目录');
    const sources = new Map([
      ['8123801', { folder: 'ren-wan', still: '6123801', name: '春宵彩翼' }],
      ['8110801', { folder: 'official-yjcm', still: '6110801', name: '玉妃琼华' }],
    ]);
    const mobileSources = new Map(mobileFixtures ? [
      ['55204', { name: '杜预 · 弼朝博虬', zip: '55204_2.zip', scale: .58, offsetX: -78.87, offsetY: -135.77, rotation: 0, face: 'tou' }],
      ['55204#1', { name: '杜预 · 弼朝博虬 · 第二形态', zip: '55204_2.zip', scale: .55, offsetX: -77.87, offsetY: -153.76, rotation: 0, face: 'tou' }],
      ['80602#1', { name: '司马昭 · 昭威淮南 · 第二形态', zip: '80602_1.zip', scale: .69, offsetX: -121.871, offsetY: -169.078, rotation: -24, face: 'tou' }],
      ['58003#1', { name: '文鸯 · 破宇开天 · 第二形态', zip: '58003_2.zip', scale: .56, offsetX: -94.51, offsetY: -77.22, rotation: 0, checkLow: true }],
      ['46902', { name: '神甘宁 · 战破无间', zip: '46902_1.zip', scale: .75, offsetX: -307.225, offsetY: -129.249, rotation: 0, reject: true }],
    ] : []);
    await page.route('https://backgrounds.fixture/official/*.png', route => {
      const id = path.basename(new URL(route.request().url()).pathname, '.png');
      const asset = sources.get(id);
      return route.fulfill({ path: `test-results/backgrounds/${asset.folder}/maxBig-${asset.still}.png`, contentType: 'image/png' });
    });
    if (mobileFixtures) {
      const archives = new Set([...mobileSources.values()].map(asset => asset.zip));
      await page.route('https://backgrounds.fixture/mobile/*', route => {
        const file = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-1));
        const variant = file.replace(/-horizon\.jpg$/, '');
        if (!archives.has(file) && !mobileSources.has(variant)) return route.abort();
        return route.fulfill({ path: path.join(mobileFixtures, file) });
      });
    }
    await page.route('https://web.sanguosha.com/x/pc/res/assets/runtime/general/big/dynamic/*/*', route => {
      const [id, file] = new URL(route.request().url()).pathname.split('/').slice(-2);
      const asset = sources.get(id);
      if (!asset || !/^[\w-]+\.(?:skel|atlas|png)$/.test(file)) return route.abort();
      return route.fulfill({ path: `test-results/backgrounds/${asset.folder}/${file}`,
        contentType: file.endsWith('.png') ? 'image/png' : 'application/octet-stream',
        headers: { 'access-control-allow-origin': '*' } });
    });
    for (const script of ['laya.ani.min.js', 'spine-core-4.0.min.js', 'laya.spine.min.js']) {
      await page.addScriptTag({ path: `C:/Users/Admin/AppData/Local/Temp/sgsres/game/${script}` });
    }
    await page.setViewportSize({ width: 1200, height: 675 });
    await page.evaluate(({ yjcm, mobile }) => {
      fixture.settings.set('animated', true);
      localStorage.removeItem(fixture.settings.prefix + 'skinQuality');
      fixture.detail.visible = false;
      fixture.special.visible = false;
      document.querySelector('#panel').style.visibility = 'hidden';
      fixture.resize(1200, 675, 1200, 675);
      const mobileEntries = new Map(), yjcmEntries = new Map();
      for (const id of yjcm) yjcmEntries.set(id, { id, motion: { resource: id, files: ['daiji.skel'] } });
      const download = async (file, { signal }) => (await fetch('/mobile/' + encodeURIComponent(file), { signal })).arrayBuffer();
      for (const [number, { zip, ...layout }] of mobile) {
        const base = number.split('#')[0];
        const forms = mobileEntries.get(base) ?? [];
        forms.push({ id: 'cloud-' + number, number, source: 'mobile', mobileMotion: zip,
          mobileForm: number.slice(base.length), mobileMotionLayout: layout, download });
        mobileEntries.set(base, forms);
      }
      Check.registerSkinBackgroundMotion({ window, backgrounds: {
        registerSkinMotion: (load, options) => fixture.scope.add(fixture.registry.registerSkinMotion(load, options)),
      } }, {
        yjcm: { current: { findSkin: id => yjcmEntries.get(id), skinForms: entry => [entry] } },
        mobile: { current: { findSkin: id => mobileEntries.get(id)?.[0], skinForms: entry => mobileEntries.get(entry.number.split('#')[0]) } },
      });
    }, { yjcm: [...sources.keys()], mobile: [...mobileSources] });
    const officialCases = officialReplay
      ? ['8123801', '8110801', ...mobileSources.keys(), '8123801', '8110801']
      : [...mobileSources.keys()];
    for (const id of officialCases) {
      const mobile = mobileSources.get(id);
      const { name, checkLow, reject, face } = mobile ?? sources.get(id);
      const stem = id.replace('#', '-form');
      const key = JSON.stringify(mobile ? ['mobile', '', id.split('#')[0], id] : ['cross', '', id, '1']);
      await page.evaluate(async ({ id, name, key, mobile }) => {
        fixture.previousMotion = fixture.native.getChildByName('sgs-background-motion');
        const url = mobile ? '/mobile/' + encodeURIComponent(id + '-horizon.jpg') : `/official/${id}.png`;
        const blob = await (await fetch(url)).blob();
        await fixture.registry.selectLocal('backgrounds', new File([blob], name), { skinKey: key, skinMotion: true, animated: true });
      }, { id, name, key, mobile: Boolean(mobile) });
      await page.waitForFunction(name => fixture.registry.current?.name === name &&
        /动态牌局背景已启用|已显示静态原画/.test(fixture.registry.status), name);
      const visible = await page.evaluate(face => {
        const motion = fixture.native.getChildByName('sgs-background-motion');
        const group = motion?.getChildAt(0);
        const tracks = group ? Array.from({ length: group.numChildren }, (_, i) => group.getChildAt(i).state.getCurrent(0)) : [];
        const character = group?.getChildAt(1);
        const box = face && character && Check.attachmentFrame(spine, character.skeleton.findSlot(face), group.rotation);
        return { previousReleased: !fixture.previousMotion || fixture.previousMotion.destroyed, stillHidden: !fixture.native.bg.visible,
          status: fixture.registry.status, tracks: tracks.map(track => [track.animation.name, track.loop]),
          face: box && { x: (group.x + box.x * group.scaleX) / motion.width,
            y: (group.y + box.y * group.scaleY) / motion.height, width: box.width * group.scaleX / motion.width } };
      }, face);
      assert.equal(visible.previousReleased, true);
      if (reject) {
        assert.equal(visible.stillHidden, false);
        assert.deepEqual(visible.tracks, []);
        assert.match(visible.status, /无法可靠铺满/);
        await page.screenshot({ path: path.join(officialOutput, stem + '-fallback.png') });
        await page.evaluate(() => {
          fixture.highBinding = fixture.registry.binding;
          fixture.registry.setSkinQuality('backgrounds', 'low');
        });
        await page.waitForFunction(() => fixture.registry.binding !== fixture.highBinding &&
          /无法可靠铺满/.test(fixture.registry.status) && fixture.native.bg.visible);
        await page.screenshot({ path: path.join(officialOutput, stem + '-low-fallback.png') });
        await page.evaluate(() => fixture.registry.setSkinQuality('backgrounds', 'high'));
        continue;
      }
      assert.equal(visible.stillHidden, true, `${id} ${JSON.stringify(visible)}`);
      assert.deepEqual(visible.tracks, mobile ? [['BeiJing', true], ['DaiJi', true]] : [['play', true], ['play', true]]);
      if (face) assert.ok(visible.face.x > .15 && visible.face.x < .82 && visible.face.y > .08 && visible.face.y < .52 &&
        visible.face.width > .025 && visible.face.width < .22, `${id} 裁切检查 ${JSON.stringify(visible)}`);
      await page.evaluate(() => {
        const track = fixture.native.getChildByName('sgs-background-motion').getChildAt(0).getChildAt(1).state.getCurrent(0);
        fixture.lastTrack = track.trackTime;
      });
      await page.waitForFunction(() =>
        fixture.native.getChildByName('sgs-background-motion').getChildAt(0).getChildAt(1).state.getCurrent(0).trackTime > fixture.lastTrack);
      await page.screenshot({ path: path.join(officialOutput, stem + '-dynamic.png') });
      if (checkLow) {
        await page.evaluate(() => {
          fixture.priorQualityMotion = fixture.native.getChildByName('sgs-background-motion');
          fixture.registry.setSkinQuality('backgrounds', 'low');
        });
        await page.waitForFunction(() => fixture.priorQualityMotion.destroyed && !fixture.native.bg.visible &&
          fixture.registry.status === '动态牌局背景已启用');
        const loops = await page.evaluate(() => {
          const group = fixture.native.getChildByName('sgs-background-motion').getChildAt(0);
          const tracks = [0, 1].map(i => group.getChildAt(i).state.getCurrent(0));
          fixture.lastTrack = tracks[1].trackTime;
          return tracks.map(track => [track.animation.name, track.loop]);
        });
        assert.deepEqual(loops, visible.tracks);
        await page.waitForFunction(() =>
          fixture.native.getChildByName('sgs-background-motion').getChildAt(0).getChildAt(1).state.getCurrent(0).trackTime > fixture.lastTrack);
        await page.screenshot({ path: path.join(officialOutput, stem + '-low-quality.png') });
        await page.evaluate(() => fixture.registry.setSkinQuality('backgrounds', 'high'));
        await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用' && !fixture.native.bg.visible);
      }
      if (id === '55204#1' || id === '8110801') {
        const textures = () => page.evaluate(() => {
          const character = fixture.native.getChildByName('sgs-background-motion').getChildAt(0).getChildAt(1);
          return Object.values(character._templet._textureDic).map(res => [res.bitmap.width, res.bitmap.height]);
        });
        const full = await textures();
        assert.ok(full.length > 1 && full.every(([width]) => width === 2048), JSON.stringify(full));
        await page.evaluate(() => {
          fixture.priorQualityMotion = fixture.native.getChildByName('sgs-background-motion');
          fixture.registry.setSkinQuality('backgrounds', 'low');
        });
        await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用' && fixture.priorQualityMotion.destroyed);
        const reduced = await textures();
        assert.equal(reduced.length, full.length);
        assert.ok(reduced.every(([width], i) => width > 0 && width < full[i][0]), JSON.stringify(reduced));
        console.log(`${name} · 图集上传宽度 ${full[0][0]} px → ${reduced[0][0]} px`);
        await page.screenshot({ path: path.join(officialOutput, stem + '-low-quality.png') });
        await page.evaluate(() => fixture.registry.setSkinQuality('backgrounds', 'high'));
        await page.waitForFunction(() => fixture.registry.status === '动态牌局背景已启用');
        assert.deepEqual(await textures(), full);
      }
      if (id === '55204#1') {
        await page.setViewportSize({ width: 900, height: 675 });
        await page.evaluate(() => {
          fixture.resizedMotion = fixture.native.getChildByName('sgs-background-motion');
          fixture.resize(900, 675, 900, 675);
        });
        await page.waitForFunction(() => fixture.native.bg.visible && !fixture.resizedMotion.visible &&
          /当前窗口比例.*已显示静态原画/.test(fixture.registry.status));
        await page.screenshot({ path: path.join(officialOutput, stem + '-4by3-fallback.png') });
        await page.setViewportSize({ width: 1200, height: 520 });
        await page.evaluate(() => fixture.resize(1200, 520, 1200, 520));
        await page.waitForFunction(() => !fixture.native.bg.visible && fixture.resizedMotion.visible &&
          fixture.registry.status === '动态牌局背景已启用');
        await page.screenshot({ path: path.join(officialOutput, stem + '-ultrawide.png') });
        await page.setViewportSize({ width: 1200, height: 675 });
        await page.evaluate(() => fixture.resize(1200, 675, 1200, 675));
      }
    }
    await page.setViewportSize({ width: 1200, height: 850 });
    await page.locator('#panel').evaluate(node => { node.style.visibility = ''; });
    await page.getByRole('button', { name: '恢复游戏背景' }).click();
    assert.equal(await page.evaluate(() => fixture.native.bg.visible), true);
  }

  await page.evaluate(()=>fixture.dispose());
  assert.equal(await page.locator('button[name^="sgs-skin-detail-"]').count(),0);
  assert.equal(await page.evaluate(() => fixture.skinAction('background') || fixture.skinAction('download')), null);
  assert.equal(await page.evaluate(()=>fixture.native.getChildByName('sgs-background-edge-fill')),null);
  assert.deepEqual(errors,[]); console.log('背景浏览器演练通过：本地 MP4 导入与播放、尺寸校验、首帧回退、历史恢复、技能让行、皮肤画质及动静切换。');
} finally { await browser.close(); }
