import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { addSkinDetailControls } from './fixtures/skin-detail-action.js';
import { BackgroundRegistry, backgroundSpec, containBackground } from '../src/core/backgrounds.js';
import { readLocalBackgroundFile } from '../src/core/background-local.js';
import { createBackgroundMotion } from '../src/core/background-motion.js';
import { ResourceScope } from '../src/core/resources.js';
import { hideNativeOverlays } from '../src/core/screenshot.js';
import { activate as activateBackgrounds, skinBackgroundSpec } from '../src/plugins/backgrounds/index.js';

test('portrait, landscape and square backgrounds preserve the entire image inside resized viewports', () => {
  for (const [w,h,vw,vh] of [[800,1200,1946,1234],[2400,1000,1200,850],[1000,1000,800,1200],[800,1200,850,500]]) {
    const f = containBackground(w,h,vw,vh);
    assert.equal(f.width / f.height, w / h);
    assert.ok(w*f.scale <= vw + 1e-9 && h*f.scale <= vh + 1e-9);
    assert.equal(f.x, (vw-w*f.scale)/2); assert.equal(f.y, (vh-h*f.scale)/2);
  }
  assert.equal(containBackground(0,1200,1200,850),null);
});

test('video import reads and cancels with the microclient Chromium 85 abort signal', async () => {
  const makeFixture = () => {
    const file = new File(['video'], 'local.mp4', { type: 'video/mp4' });
    const signal = Object.assign(new EventTarget(), { aborted: false });
    const video = Object.assign(new EventTarget(), { videoWidth: 320, videoHeight: 180 });
    video.load = () => {
      if (!video.src) return;
      video.dispatchEvent(new Event('loadedmetadata'));
      video.dispatchEvent(new Event('loadeddata'));
    };
    video.removeAttribute = () => { delete video.src; };
    const canvas = {
      getContext: () => ({ drawImage() {} }),
      toDataURL: () => 'preview',
      toBlob: done => done(new Blob(['poster'], { type: 'image/jpeg' })),
    };
    const revoked = [];
    const window = {
      URL: { createObjectURL: () => 'blob:local-video', revokeObjectURL: url => revoked.push(url) },
      document: { createElement: tag => tag === 'video' ? video : canvas },
    };
    return {
      read: () => readLocalBackgroundFile(window, file, signal),
      abort: () => { signal.aborted = true; signal.dispatchEvent(new Event('abort')); },
      video, revoked,
    };
  };

  const complete = makeFixture();
  const asset = await complete.read();
  assert.deepEqual([asset.type, asset.preview, asset.video.type, asset.video.width, asset.video.height],
    ['image/jpeg', 'preview', 'video/mp4', 320, 180]);
  assert.equal(new TextDecoder().decode(asset.video.bytes), 'video');
  assert.deepEqual(complete.revoked, ['blob:local-video']);
  assert.equal(complete.video.src, undefined);

  const cancelled = makeFixture();
  const pending = cancelled.read();
  cancelled.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.deepEqual(cancelled.revoked, ['blob:local-video']);
  assert.equal(cancelled.video.src, undefined);
});

test('video background updates once per decoded frame and refreshes when resuming', async t => {
  for (const source of ['video callback', 'frame counter', 'media time']) await t.test(source, t => {
    const scope = new ResourceScope();
    t.after(() => scope.dispose());
    let repaint = 0, upload = 0, render, request = 0, totalVideoFrames = 1;
    const callbacks = new Map();
    class Video extends EventTarget {
      readyState = 2;
      currentTime = 1;
      videoWidth = 320;
      videoHeight = 180;
      play() { return Promise.resolve(); }
      pause() {}
      removeAttribute() {}
      load() {}
    }
    const video = new Video();
    if (source === 'video callback') {
      video.requestVideoFrameCallback = callback => { callbacks.set(++request, callback); return request; };
      video.cancelVideoFrameCallback = id => callbacks.delete(id);
    } else if (source === 'frame counter') video.getVideoPlaybackQuality = () => ({ totalVideoFrames });
    class Sprite {
      graphics = { clear() {}, drawTexture() {} };
      size() {}
      destroy() {}
      repaint() { repaint++; }
    }
    const Laya = { Sprite, Rectangle: class {},
      Texture: class { setTo() {} destroy() {} },
      VideoTexture: class { _updateVideoData() { upload++; } videoPause() {} destroy() {} },
      timer: { frameLoop(n, owner, fn) { render = fn; }, clear() { render = null; } },
    };
    const layer = { bgSprite: {}, getChildIndex: () => 0, addChildAt() {} };
    const motion = createBackgroundMotion({ window: { Laya, document: { createElement: () => video } }, layer, scope,
      spec: { kind: 'video', url: 'res/skin.mp4' }, size: { width: 320, height: 180 }, ready() {}, fail: assert.fail });
    video.dispatchEvent(new Event('loadeddata'));
    motion.show(true);
    for (let i = 0; i < 60; i++) render();
    assert.deepEqual([upload, repaint], [1, 1]);

    if (source === 'video callback') {
      for (let i = 0; i < 2; i++) {
        const [id, callback] = callbacks.entries().next().value;
        callbacks.delete(id);
        callback();
      }
    } else if (source === 'frame counter') {
      video.currentTime += 0.05;
      render();
      assert.equal(upload, 1, 'time can advance without another decoded frame');
      totalVideoFrames++;
    } else video.currentTime += 0.05;
    render();
    render();
    assert.deepEqual([upload, repaint], [2, 2]);

    motion.show(false);
    assert.equal(callbacks.size, 0);
    render();
    assert.equal(upload, 2);
    motion.show(true);
    render();
    assert.deepEqual([upload, repaint], [3, 3]);
    scope.dispose();
    assert.equal(callbacks.size, 0);
    assert.equal(render, null);
  });
});

test('the skin background shortcut checks the switch and native popup cache before scanning', t => {
  const { window } = new JSDOM('<body><canvas></canvas></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  let visits = 0, refresh, enabled = false, cache;
  const stage = { width: 200, get _children() { visits++; return [detail]; } };
  const detail = { parent: stage, isHor: true, visible: true, showMaxSkinWindow() {}, updateSkinInfo() {},
    skinImg: { width: 160, height: 90, localToGlobal: p => p },
    skinData: { skinBaseVo: { SkinBigUrl: () => 'res/skin.png' } } };
  const canvas = window.document.querySelector('canvas');
  canvas.getBoundingClientRect = () => ({ width: 200, left: 0, top: 0 });
  window.Laya = { stage, Render: { canvas }, Point: class { constructor(x, y) { Object.assign(this, { x, y }); } },
    loader: { getRes: () => ({ width: 160, height: 90 }) } };
  const game = { getDispatcher: () => cache && { _events: { OPEN_WINDOW: { caller: { WindowInstanceDict: cache } } } } };
  scope.interval = (fn, interval) => { if (interval === 200) refresh = fn; };
  activateBackgrounds({ window, document: window.document, scope, game, settings: { get: (key, fallback) => fallback },
    backgrounds: { register() {}, skinShortcutEnabled: () => enabled },
    ui: { nativeTheme: { watch() {} }, registerPanel() {} } });
  const action = addSkinDetailControls(detail);
  visits = 0;
  refresh();
  assert.equal(visits, 0);
  assert.equal(action('background'), undefined);
  enabled = true;
  cache = { getStringKey: () => null };
  refresh();
  assert.equal(visits, 0);
  assert.equal(action('background'), undefined);
  cache = { getStringKey: () => detail };
  refresh();
  assert.equal(visits, 0);
  assert.equal(action('background').visible, true);
  detail.visible = false;
  refresh();
  assert.equal(action('background'), undefined);
  assert.equal(visits, 0);
  detail.visible = true;
  cache = undefined;
  refresh();
  assert.equal(visits, 1);
  assert.equal(action('background').visible, true);
});

test('card background uses the selected form, checks dimensions and ignores stale loads', async t => {
  const { window } = new JSDOM('<body></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  let choose, finish, current = { url: 'res/old.png' };
  const loader = { getRes() {}, load(url, done) { assert.equal(url, 'res/2.png'); finish = done; } };
  window.Laya = { loader, Handler: { create: (_, done) => done }, Loader: { IMAGE: 'image' } };
  activateBackgrounds({ window, document: window.document, scope, game: {}, settings: { get: (key, fallback) => fallback },
    backgrounds: { register() {}, registerNativeSkin(fn) { choose = fn; }, skinShortcutEnabled: () => false,
      get current() { return { ...current }; }, select(value) { current = value; } },
    ui: { nativeTheme: { watch() {} }, registerPanel() {} } });
  const vo = { skinname: '形态二', SkinBigUrl: n => 'res/' + n + '.png', Is169: true,
    canUpdateDynamic: () => true, ResType: 1, DynamicSkinBigUrl: 'res/video' };
  const wide = { width: 1600, height: 900 };
  let request = choose(vo, 2, () => false);
  finish(wide);
  assert.equal(await request, false);
  request = choose(vo, 2, () => true);
  finish({ width: 900, height: 1600 });
  await assert.rejects(request, /横版/);
  assert.equal(current.url, 'res/old.png');
  request = choose(vo, 2, () => true);
  current.url = 'res/new.png';
  finish(wide);
  assert.equal(await request, false);
  request = choose(vo, 2, () => true);
  finish(wide);
  assert.equal(await request, true);
  assert.equal(current.url, 'res/2.png');
  assert.equal(current.dynamic.url, 'res/video.mp4');
});

test('leaving the battle cancels unstarted skin motion and disposes a late actor without attaching it', async () => {
  const { createSkinBackgroundMotion } = await import('../src/core/background-motion.js');
  for (const timing of ['before-load', 'loading', 'during-pause']) {
    const scope = new ResourceScope(), events = [];
    let resolve;
    class Sprite {
      destroy() { events.push('destroy-root'); }
      addChild() { events.push('attach'); }
    }
    const motion = { actor: {}, dispose() { events.push('dispose-motion'); },
      setPlaying() { if (timing === 'during-pause') scope.dispose(); } };
    createSkinBackgroundMotion({ window: { Laya: { Sprite } }, layer: { bgSprite: {}, getChildIndex: () => 0, addChildAt() {} },
      scope, ready: () => events.push('ready'), fail: () => events.push('fail'),
      load() { events.push('load'); return new Promise(done => { resolve = done; }); } });
    if (timing === 'before-load') scope.dispose();
    await Promise.resolve();
    if (timing === 'loading') scope.dispose();
    resolve?.(motion);
    await new Promise(done => setImmediate(done));
    assert.deepEqual(events, timing === 'before-load' ? ['destroy-root'] : timing === 'loading'
      ? ['load', 'destroy-root', 'dispose-motion'] : ['load', 'dispose-motion', 'destroy-root']);
    scope.dispose();
  }
});

function fixture() {
  const scope = new ResourceScope(), data = new Map(), pending = [];
  class Seat {
    events = new Map();
    on(name, caller, fn) { this.events.set(name, { caller, fn }); }
    off(name, caller, fn) {
      const handler = this.events.get(name);
      if (handler?.caller === caller && handler.fn === fn) this.events.delete(name);
    }
    event(name, ...args) { const handler = this.events.get(name); handler?.fn.apply(handler.caller, args); }
  }
  const cards = new Map();
  const special = { visible: true, clicks: 0, click() { this.clicks++; } };
  let scene;
  const dispatcher = { _events: {} };
  const makeScene = () => ({ currentWeatherWallPaper: 0, image: 'personal', special, SelfSeatUi: { seat: new Seat() },
    SetWallPaperById(id, url) { this.image = url || `personal-${id}`; },
    SetWallPaperByUrl(url) { this.image = url; },
    OnNormalWallPaperChange() { this.SetWallPaperById(7); },
    onWallPaperChange() { if (this.currentWeatherWallPaper) this.image = 'weather-' + this.currentWeatherWallPaper; else this.OnNormalWallPaperChange(); },
  });
  scene = makeScene();
  const handler = { caller: scene, method: scene.SetWallPaperById };
  dispatcher._events.BACKGROUND_USEDID_GOT = handler;
  const game = { getScene: () => scene, isInGame: () => typeof scene?.SetWallPaperById === 'function', getDispatcher: () => dispatcher,
    getSelfSeatUI: () => scene.SelfSeatUi, getCardMeta: id => cards.get(id) };
  const effects = [];
  class Sprite {
    constructor() { this.children=[]; this.visible=true; this.graphics={clear(){},drawTexture(){},drawRect(){}}; }
    addChild(child) { this.children.push(child); }
    addChildAt(child, index) { this.children.splice(index, 0, child); }
    getChildIndex(child) { return this.children.indexOf(child); }
    size() {} pos() {} scale() {} destroy() { this.destroyed=true; }
  }
  class Effect extends Sprite {
    static SPINE_EFFECT_LOAD_COMPLETE = 'spine-ready';
    AutoStart = true;
    constructor(){super();this.events={};this.plays=0;effects.push(this);}
    on(event,caller,fn){this.events[event]={caller,fn};}
    once(event,caller,fn){this.events[event]={caller,fn,once:true};}
    off(event){delete this.events[event];}
    InitEffect(url,name,loop){Object.assign(this,{url,name,loop});}
    playEffect(){this.plays++;this.stopped=false;if(this.templet)this.event('start');}
    stop(){this.stopped=true;}
    load(names = ['ChuChang', 'DaiJi']) {
      if (this.AutoStart) this.event('start');
      else {
        this.templet = { skeletonData: { animations: names.map(name => ({ name })) } };
        this.event(Effect.SPINE_EFFECT_LOAD_COMPLETE);
      }
    }
    event(event){const h=this.events[event];if(h?.once)this.off(event);if(h)h.fn.call(h.caller,this);}
  }
  const layer={bgSprite:{},updateBgSize(){},bgLoadComplete(){},O(){},addChildAt(){},getChildIndex(){return 0;}};
  layer.SetBgLiveEffect=function(url){this.bgLiveEffect=new Effect();this.addChild(this.bgLiveEffect);this.bgLiveEffect.on('start',this,this.beforeLiveStart);this.bgLiveEffect.InitEffect(url,0,true);this.bgLiveEffect.playEffect();this.layoutBgLiveEffect();};
  layer.wt=function(url,name){this.bgEffect=new Effect();this.addChild(this.bgEffect);this.bgEffect.on('start',this,this.beforeStart);this.bgEffect.InitEffect(url,name,true);this.bgEffect.playEffect();this.layoutBgEffect();};
  const stage={_children:[layer]};
  const registry = new BackgroundRegistry({ scope, game,
    settings: { get: (k, d) => data.has(k) ? data.get(k) : d, set: (k, v) => data.set(k, v) },
    window: { SystemContext:{gameWidth:1200,gameHeight:850}, Laya: { stage, Sprite, Rectangle:class {}, Handler: { create: (_, fn) => fn }, loader: { load: (url, fn) => pending.push({ url, fn }) } } },
  });
  const release = registry.register('backgrounds');
  return { scope, registry, release, handler, special, stage, layer, pending, effects, cards, Seat, get scene() { return scene; },
    select: (url = 'res/skin.png') => registry.select('backgrounds', { name: '皮肤', url }),
    finish: (index = pending.length - 1, ok = {}) => pending[index].fn(ok),
    next: () => { scene = makeScene(); registry.refresh(); },
    changeScene: next => { scene = next; },
  };
}

test('ordinary personalization replaced, cached Laya listener redirected, Pei Xiu interactive child untouched', () => {
  const f = fixture(); try {
    const original = f.handler.method; f.select(); assert.equal(f.scene.image, 'personal'); f.finish();
    assert.equal(f.scene.image, 'res/skin.png');
    assert.equal(f.handler.method, f.scene.SetWallPaperById, 'native off retains exact method identity');
    f.handler.method.call(f.scene, 99); assert.equal(f.scene.image, 'res/skin.png');
    assert.equal(f.scene.special, f.special); f.special.click(); assert.equal(f.special.clicks, 1); assert.equal(f.special.visible, true);
    f.release(); assert.equal(f.scene.image, 'personal-7'); assert.equal(f.handler.method, original);
  } finally { f.scope.dispose(); }
});

function globalFixture() {
  const f = fixture();
  const battle = f.scene, writes = [], fills = [];
  const skin = { skin: 'res/hall.png', visible: true,
    size(w, h) { this.width = w; this.height = h; }, posInteger(x, y) { this.position = [x, y]; }, scale(x) { this.zoom = x; } };
  Object.assign(f.layer, {
    bg: skin, scrollRect: { width: 1000, height: 800 },
    tt(...args) { writes.push(args); skin.skin = args[0]; this.updateBgSize(); },
    addChildAt(fill) { fills.push(fill); },
  });
  const original = f.layer.tt;
  battle.SetWallPaperByUrl = url => f.layer.tt(url);
  battle.SetWallPaperById = (id, url) => f.layer.tt(url || `res/battle-${id}.png`);
  const scene = SceneName => f.changeScene({ SceneName });
  scene('LobbyScene');
  return { ...f, battle, writes, fills, skin, original, scene, enable: value => f.registry.setGlobalBackground('backgrounds', value) };
}

test('original screenshots borrow native backgrounds and restore flat layout without calling skin loaders', t => {
  for (const mode of ['global', 'battle', 'official']) {
    const f = globalFixture();
    t.after(() => f.scope.dispose());
    const native = { bitmap: {} }, custom = { width: 800, height: 400 }, next = {};
    const bg = Object.assign(f.skin, { render: {}, texture: native, x: 8, y: 6, width: 1600, height: 960,
      scaleX: 1, scaleY: 1, update() { this.drawn = this.texture; },
      setPos(x, y) { this.x = x; this.y = y; }, posInteger(x, y) { this.setPos(x, y); } });
    Object.defineProperty(bg, 'scale', { set(n) { this.scaleX = this.scaleY = n; } });
    const layout = () => [bg.width, bg.height, bg.x, bg.y, bg.scaleX, bg.scaleY];
    f.layer.updateBgSize = function () {
      this.bg.size(this.isWideBg ? 2024 : 1600, 960);
      this.bg.posInteger(8, 6);
      this.bg.scale = 1;
    };
    if (mode === 'official') {
      const dispatcher = new f.Seat();
      f.registry.game.getDispatcher = () => dispatcher;
      f.registry.game.getClass = () => class {
        OnNormalWallPaperChange() { dispatcher.event('BACKGROUND_USEDID_GOT', 11); }
        SetWallPaperById() { f.layer.tt('res/official.png'); }
      };
      f.enable(true);
    } else {
      if (mode === 'battle') f.changeScene(f.battle);
      f.select();
      if (mode === 'global') f.enable(true);
      f.finish(undefined, custom);
    }
    bg.texture = custom;
    const applied = layout(), writes = [...f.writes], count = f.pending.length;
    const fill = f.registry.binding?.fill;
    const mask = () => hideNativeOverlays(null, tx => f.registry.prepareOriginalScreenshot(tx));
    const restore = mask();
    assert.equal(bg.drawn, native);
    assert.equal(bg.texture, native);
    assert.deepEqual(layout(), [1600, 960, 8, 6, 1, 1]);
    if (fill) assert.equal(fill.visible, false);
    restore();
    assert.equal(bg.drawn, custom);
    assert.deepEqual(layout(), applied);
    if (fill) assert.equal(fill.visible, true);
    native.bitmap.destroyed = true;
    assert.throws(mask, /原版背景纹理/);
    assert.equal(bg.texture, custom);
    if (fill) assert.equal(fill.visible, true);
    if (mode !== 'battle') {
      f.layer.tt('res/next.png', false, true);
      assert.throws(mask, /原版背景纹理/);
      f.registry.window.Laya.loader.getRes = url => url === 'res/next.png' ? next : null;
      const undo = mask();
      assert.equal(bg.drawn, next);
      assert.equal(bg.width, 2024);
      undo();
      assert.deepEqual(layout(), applied);
    }
    assert.deepEqual(f.writes, writes);
    assert.equal(f.pending.length, count);
    assert.equal(bg.texture, custom);
    if (mode === 'battle') {
      f.battle.SetWallPaperByUrl('res/skill.png');
      bg.texture = next;
      const undo = mask();
      assert.equal(bg.texture, next);
      undo();
      assert.equal(bg.texture, next);
    }
  }
});

test('original screenshots fail closed when a native animation is retired by a static replacement', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.layer.liveEffectPath = 'res/animated.json';
  const native = f.layer.bgLiveEffect = { visible: true };
  f.select();
  f.enable(true);
  f.finish(undefined, { width: 800, height: 400 });
  const custom = f.skin.texture = {};
  native.destroyed = true;
  f.layer.bgLiveEffect = null;
  f.layer.liveEffectPath = '';
  assert.throws(() => hideNativeOverlays(null, tx => f.registry.prepareOriginalScreenshot(tx)), /原版动态背景已释放/);
  assert.equal(f.skin.texture, custom);
  assert.equal(f.registry.binding.fill.visible, true);
});

test('original screenshot temporarily uncovers native animations without restarting players', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const native = f.layer.bgEffect = { visible: true };
  const other = f.layer.bgLiveEffect = { visible: false };
  f.layer.layoutBgEffect = () => {};
  f.registry.select('backgrounds', { name: '官图', url: 'res/wallpaper.png', officialWallpaper: true,
    wallpaperMotion: { kind: 'bone', url: 'res/wallpaper.sk' } });
  f.enable(true);
  const effect = f.effects[0], root = f.registry.binding.motion.root;
  effect.load();
  const state = () => [native.visible, other.visible, root.visible, effect.plays, effect.stopped, effect.destroyed];
  const before = state();
  assert.deepEqual(before.slice(0, 3), [false, false, true]);
  const restore = hideNativeOverlays(null, tx => f.registry.prepareOriginalScreenshot(tx));
  assert.deepEqual(state(), [true, false, false, ...before.slice(3)]);
  restore();
  assert.deepEqual(state(), before);
});

test('inactive backgrounds skip scene discovery and completed or superseded loads leave no timeouts', t => {
  const f = fixture();
  t.after(() => f.scope.dispose());
  const game = f.registry.game;
  const scene = game.getScene;
  let reads = 0;
  game.getScene = () => { reads++; return scene(); };
  for (let n = 0; n < 60; n++) f.registry.refresh();
  assert.equal(reads, 0);
  const initial = f.scope.cleanups.length;
  for (let i = 1; i <= 20; i++) f.select('res/' + i + '.png');
  assert.equal(f.scope.cleanups.length, initial + 1);
  f.finish(1);
  assert.equal(f.scope.cleanups.length, initial + 1);
  f.finish();
  assert.equal(f.scope.cleanups.length, initial);
  assert.equal(f.scene.image, 'res/20.png');
  f.registry.select('backgrounds', null);
  assert.equal(f.registry.imageTexture, null);
  assert.equal(f.registry.imageSize, null);
  f.select();
  f.finish(undefined, null);
  assert.equal(f.scope.cleanups.length, initial);
  assert.match(f.registry.status, /稍后自动重试/);
});

test('committed images and video posters are used once without reading the active record back', async t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.changeScene(f.battle);
  const urls = new Map();
  let sequence = 0, reads = 0;
  Object.assign(f.registry.window, {
    Blob, indexedDB: { open() { reads++; throw new Error('unexpected read'); } },
    URL: { createObjectURL(blob) { const url = 'blob:null/' + ++sequence; urls.set(url, blob); return url; },
      revokeObjectURL(url) { urls.delete(url); } },
  });
  f.registry.history.remember = () => {};
  f.registry.removeLocalImage = () => {};
  const choice = { owner: 'backgrounds', name: '本地', localImageId: 91, localVideo: true, animated: true };
  const image = { bytes: new Uint8Array([1]), type: 'image/jpeg',
    video: { bytes: new Uint8Array([2, 3]), type: 'video/mp4', width: 320, height: 180 } };
  f.registry.saveSelection(choice, image);
  await Promise.resolve();
  assert.equal(f.pending.length, 1);
  assert.equal(f.pending[0].url, 'blob:null/1#://');
  assert.equal(urls.get(f.registry.localImage.video.url).size, 2);
  assert.equal(reads, 0);
  f.registry.saveSelection({ ...choice, localImageId: 92 }, image);
  f.registry.select('backgrounds', null);
  await Promise.resolve();
  assert.equal(sequence, 2, 'a superseded import cannot recreate blob URLs');
  assert.equal(urls.size, 0);
  assert.equal(reads, 0);
  f.registry.settings.set('battleBackground', choice);
  f.registry.selectionChanged();
  assert.equal(reads, 1, 'a later session must look up its own active record');
});

test('skin motion matte and framing share the decoded image and release the matte with the player', async t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.changeScene(f.battle);
  let decodes = 0, matteImage, reference, destroyed = 0;
  const win = f.registry.window;
  const draw = { fillRect() {}, drawImage(image) { matteImage ??= image; } };
  Object.assign(win, {
    Image: class { async decode() { decodes++; } },
    document: { createElement: () => ({ getContext: () => draw }) },
    URL: { revokeObjectURL() {} },
  });
  Object.assign(win.Laya, {
    Texture: class { destroy() { destroyed++; } },
    Texture2D: class { loadImageSource() {} destroy() { destroyed++; } },
  });
  f.registry.localImage = { id: 7, url: 'blob:null/ref#://', objectUrl: 'blob:null/ref' };
  f.registry.settings.set('battleBackground', { owner: 'backgrounds', localImageId: 7,
    name: '皮肤', skinMotion: true, skinKey: 'example', animated: true });
  f.registry.registerSkinMotion(async (key, signal, options) => {
    reference = await options.referenceImage;
    return { actor: {}, setPlaying() {}, fit() {}, dispose() {} };
  });
  f.registry.refresh();
  f.finish(undefined, { width: 1600, height: 900 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(decodes, 1);
  assert.equal(reference.src, 'blob:null/ref');
  assert.equal(matteImage, reference);
  assert.equal(f.registry.status, '动态牌局背景已启用');
  f.registry.select('backgrounds', null);
  assert.equal(destroyed, 2);
});

test('framing is per picture and resizes in place without overriding a skill or replaying a wallpaper', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.changeScene(f.battle);
  f.select();
  f.finish(undefined, { width: 1000, height: 800 });
  const id = f.registry.currentHistoryId;
  const adjust = frame => f.registry.setFraming('backgrounds', id, frame);
  const writes = f.writes.length;
  assert.deepEqual(f.skin.position, [0, 0]);
  adjust({ y: 15 });
  assert.deepEqual(f.skin.position, [0, 120]);
  assert.equal(f.skin.zoom, 1);
  assert.equal(f.writes.length, writes);
  assert.equal(f.pending.length, 1);
  f.layer.scrollRect = { width: 500, height: 400 };
  f.layer.updateBgSize();
  assert.deepEqual(f.skin.position, [0, 60]);
  f.battle.SetWallPaperByUrl('res/skill.png');
  const before = f.skin.position;
  adjust({ x: -10, y: 20, zoom: 120 });
  assert.equal(f.skin.skin, 'res/skill.png');
  assert.equal(f.skin.position, before);
  f.battle.onWallPaperChange();
  assert.deepEqual(f.skin.position, [-100, 40]);
  assert.equal(f.skin.zoom, .6);
  f.select('res/different.png');
  adjust({ y: 30 });
  assert.deepEqual(f.registry.framing, { x: 0, y: 0, zoom: 100 });
  f.select();
  assert.deepEqual(f.registry.framing, { x: -10, y: 20, zoom: 120 });
  f.registry.setFraming('skins', id, null);
  assert.equal(f.registry.framing.y, 20);
  adjust({ x: NaN, y: -100, zoom: 999 });
  assert.deepEqual(f.registry.framing, { x: 0, y: -30, zoom: 160 });
  adjust(null);
  assert.deepEqual(f.registry.framing, { x: 0, y: 0, zoom: 100 });
  f.registry.select('backgrounds', { name: '官方背景', url: 'res/skin.png', officialWallpaper: true });
  assert.equal(f.registry.framing, null);
});

test('battle backgrounds outlive the seats and a missing scene between settlement windows', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const scene = Object.assign(f.battle, { SceneName: 'TableGameScene', gameManager: {} });
  const seat = scene.SelfSeatUi.seat;
  f.changeScene(scene);
  f.registry.game.isInGame = () => Boolean(f.registry.game.getScene()?.SelfSeatUi);
  f.registry.select('backgrounds', { name: '皮肤', url: 'res/skin.png', dynamic });
  f.finish(undefined, { width: 1600, height: 900 });
  for (const effect of f.effects) effect.load();
  const binding = f.registry.binding;
  const plays = f.effects.map(effect => effect.plays);
  assert.ok(seat.events.size);

  scene.gameManager.GameOverData = {};
  scene.SelfSeatUi = null;
  f.registry.refresh();
  assert.equal(f.registry.binding, binding);
  assert.equal(seat.events.size, 0);
  assert.equal(f.skin.skin, 'res/skin.png');
  scene.isNormalOver = true;
  f.changeScene(null);
  f.registry.refresh();
  f.changeScene(scene);
  f.registry.refresh();
  assert.equal(f.registry.binding, binding);
  assert.deepEqual(f.effects.map(effect => effect.plays), plays);
  assert.ok(f.effects.every(effect => !effect.destroyed && !effect.stopped));

  f.scene('RoomScene');
  f.layer.tt('res/room.png');
  f.registry.refresh();
  assert.equal(f.registry.binding, null);
  assert.ok(f.effects.every(effect => effect.destroyed));
  assert.equal(f.skin.skin, 'res/room.png');
});

test('a game-over event between polls keeps the player through victory, MVP and history until table exit', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const manager = new f.Seat();
  const scene = Object.assign(f.battle, { SceneName: 'TableGameScene', gameManager: manager });
  const seat = scene.SelfSeatUi.seat;
  f.changeScene(scene);
  f.registry.game.isInGame = () => Boolean(f.registry.game.getScene()?.SelfSeatUi);
  f.registry.select('backgrounds', { name: '皮肤', url: 'res/skin.png', dynamic });
  f.finish(undefined, { width: 1600, height: 900 });
  for (const effect of f.effects) effect.load();
  const binding = f.registry.binding;
  const plays = f.effects.map(effect => effect.plays);
  scene.SelfSeatUi = null;
  f.registry.refresh();
  assert.equal(binding.scope.closed, false, 'losing the seat before the result is not a table exit');
  assert.equal(seat.events.size, 0);
  manager.event('GAME_OVER_EVENT', {});
  f.changeScene(null);
  f.layer.displayedInStage = false;
  f.registry.refresh();
  f.layer.displayedInStage = true;
  f.changeScene(scene);
  for (let i = 0; i < 3; i++) f.registry.refresh();
  assert.equal(f.registry.binding, binding);
  assert.deepEqual(f.effects.map(effect => effect.plays), plays);
  assert.ok(f.effects.every(effect => !effect.stopped && !effect.destroyed));
  f.scene('RoomScene');
  f.registry.refresh();
  assert.equal(manager.events.size, 0);
  assert.ok(f.effects.every(effect => effect.destroyed));
});

test('a gap before the result preserves the player and defers an early native room write', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.changeScene(f.battle);
  f.select(); f.finish();
  const binding = f.registry.binding;
  f.layer.displayedInStage = false;
  f.registry.refresh();
  assert.equal(f.registry.binding, binding);
  f.changeScene(null);
  f.layer.displayedInStage = true;
  f.layer.tt('res/early.png', true, false);
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/skin.png');
  f.changeScene(f.battle);
  f.registry.refresh();
  assert.equal(f.registry.binding, binding);
  f.scene('RoomScene');
  f.registry.refresh();
  assert.deepEqual(f.writes.at(-1), ['res/early.png', true, false]);
  assert.ok(binding.scope.closed);
});

test('hall overrides stale game flags and supports the native O setter', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.registry.game.isInGame = () => true;
  f.layer.O = f.layer.tt;
  delete f.layer.tt;
  f.scene('HallScene');
  f.enable(true);
  f.select(); f.finish();
  assert.equal(f.skin.skin, 'res/skin.png');
  f.layer.O('res/new.png');
  f.skin.skin = 'res/race.png';
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/skin.png');
  f.enable(false);
  assert.equal(f.skin.skin, 'res/new.png');
});

test('start page receives only the latest global image and clears on opt-out', async t => {
  const f = globalFixture(), images = [], sent = [];
  t.after(() => f.scope.dispose());
  Object.assign(f.registry.window, {
    Image: class { constructor() { images.push(this); } },
    document: { createElement: () => ({ getContext: () => ({ drawImage() {} }), toDataURL: () => 'jpeg' }) },
    __SGS_TOOLBOX_USER_SETTINGS__: data => sent.push(data.image),
  });
  f.enable(true); f.select(); f.select('res/new.png');
  images[1].onload(); images[0].onload();
  f.enable(false);
  await Promise.resolve();
  assert.deepEqual(sent, ['', 'jpeg', '']);
});

test('late shared-layer writes wait for exit and never replace a newer room background', t => {
  for (const exit of ['switch', 'destroy', 'newer']) {
    const f = globalFixture();
    t.after(() => f.scope.dispose());
    f.changeScene(f.battle);
    f.select(); f.finish(undefined, { width: 1600, height: 900 });
    f.battle.isNormalOver = true;
    f.registry.refresh();
    f.battle.isNormalOver = false;
    f.registry.game.isInGame = () => false;
    f.layer.tt('res/early-room.png', true, false);
    f.registry.refresh();
    assert.equal(f.skin.skin, 'res/skin.png');
    f.scene('RoomScene');
    if (exit === 'destroy') f.battle.destroyed = true;
    if (exit === 'newer') f.layer.tt('res/new-room.png');
    f.registry.refresh();
    assert.deepEqual(f.writes.at(-1), exit === 'newer' ? ['res/new-room.png'] : ['res/early-room.png', true, false]);
    assert.equal(f.registry.binding, null);
  }
});

test('late manager registration observes settlement and releases the old listener on a new fight', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.changeScene(f.battle);
  f.select(); f.finish();
  const first = f.registry.binding;
  const old = f.battle.gameManager = new f.Seat();
  f.registry.refresh();
  old.event('GAME_OVER_EVENT', {});
  f.changeScene(null);
  f.registry.refresh();
  assert.equal(first.scope.closed, false);
  f.battle.gameManager = new f.Seat();
  f.changeScene(f.battle);
  f.registry.refresh();
  assert.equal(first.scope.closed, true);
  assert.equal(old.events.size, 0);
  assert.ok(f.battle.gameManager.events.has('GAME_OVER_EVENT'));
  assert.notEqual(f.registry.binding, first);
});

test('settlement stays in battle mode until the global background can take over in the hall', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.changeScene(Object.assign(f.battle, { SceneName: 'TableGameScene' }));
  f.enable(true);
  f.select(); f.finish(undefined, { width: 1600, height: 900 });
  const binding = f.registry.binding;
  f.battle.isNormalOver = true;
  f.registry.game.isInGame = () => false;
  f.registry.refresh();
  assert.equal(f.registry.binding, binding);
  assert.equal(f.registry.status, '静态牌局背景已启用');
  f.layer.tt('res/next-hall.png', true, false);
  assert.equal(f.skin.skin, 'res/skin.png');
  f.scene('HallScene');
  f.registry.refresh();
  assert.equal(binding.scope.closed, true);
  assert.equal(f.registry.status, '静态全局背景已启用');
  f.enable(false);
  assert.deepEqual(f.writes.at(-1), ['res/next-hall.png', true, false]);
});

test('mounted Shanhe keeps its wallpaper when seats and listeners disappear before GAME_OVER_EVENT', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const manager = Object.assign(new f.Seat(), { GameStartPlay: true });
  const scene = Object.assign(f.battle, { SceneName: 'RogueLikeGameScene', gameManager: manager, waitFightId: false });
  const ui = scene.SelfSeatUi;
  ui.seat.General = {};
  ui.seatAvatar = { generalCard: ui.seat.General };
  const events = f.registry.game.getDispatcher()._events;
  events.BACKGROUND_USEDID_GOT = { caller: scene, method: scene.SetWallPaperById };
  events.SELECT_WALLPAPER = { caller: scene, method: scene.OnNormalWallPaperChange };
  f.changeScene(scene);
  f.select(); f.finish(undefined, { width: 1600, height: 900 });
  const binding = f.registry.binding;
  assert.ok(binding);
  delete events.BACKGROUND_USEDID_GOT;
  delete events.SELECT_WALLPAPER;
  ui.seatAvatar.generalCard = null;
  f.registry.refresh();
  assert.equal(f.registry.binding, binding);
  scene.SelfSeatUi = null;
  scene.initialized = false;
  f.registry.game.isInGame = () => false;
  f.registry.refresh();
  f.layer.updateBgSize();
  assert.equal(f.registry.binding, binding);
  assert.equal(f.fills[0].visible, true);
  assert.equal(f.skin.skin, 'res/skin.png');
  manager.event('GAME_OVER_EVENT');
  assert.equal(binding.settling, true);
  f.scene('RogueSmallMapScene');
  f.registry.refresh();
  assert.ok(binding.scope.closed);
});

for (const gap of ['seat', 'model', 'scene']) test('Shanhe retains the mounted wallpaper during a pre-result ' + gap + ' gap', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const manager = Object.assign(new f.Seat(), { GameStartPlay: true });
  const scene = Object.assign(f.battle, { SceneName: 'RogueLikeGameScene', gameManager: manager });
  scene.SelfSeatUi.seat.General = {};
  f.changeScene(scene);
  f.select(); f.finish(undefined, { width: 1600, height: 900 });
  const binding = f.registry.binding;
  assert.ok(binding);
  manager.GameStartPlay = false;
  if (gap === 'model') scene.SelfSeatUi.seat = null;
  else scene.SelfSeatUi = null;
  scene.waitFightId = true;
  // A seat container can still make isInGame() true after self teardown.
  if (gap === 'scene') f.changeScene(null);
  f.layer.tt('res/map.png');
  f.layer.updateBgSize();
  f.registry.refresh();
  assert.ok(f.registry.binding === binding);
  assert.equal(f.skin.skin, 'res/skin.png');
  assert.equal(f.fills[0].visible, true);
  manager.event('GAME_OVER_EVENT');
  assert.equal(binding.settling, true);
  f.scene('RogueSmallMapScene');
  f.registry.refresh();
  assert.ok(binding.scope.closed);
  assert.equal(f.skin.skin, 'res/map.png');
});

test('a nested Shanhe city fallback neither yields like a skill nor blocks a reused fight', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const scene = Object.assign(f.battle, {
    SceneName: 'RogueLikeGameScene', gameManager: { GameStartPlay: true, chooseGeneralComplete: true },
    onWallPaperChange() { this.waitFightId = true; this.SetWallPaperByUrl('res/city.png'); },
  });
  const events = f.registry.game.getDispatcher()._events;
  events.BACKGROUND_USEDID_GOT = { caller: scene, method: scene.SetWallPaperById };
  events.SELECT_WALLPAPER = { caller: scene, method: scene.OnNormalWallPaperChange };
  f.changeScene(scene);
  f.select(); f.finish(undefined, { width: 1600, height: 900 });
  const binding = f.registry.binding;
  scene.onWallPaperChange();
  assert.equal(binding.yielded, false);
  assert.equal(f.fills[0].visible, true);
  assert.equal(f.skin.skin, 'res/skin.png');
  scene.currentWeatherWallPaper = 1;
  f.layer.tt('res/weather.png');
  scene.onWallPaperChange();
  assert.equal(binding.yielded, false);
  assert.equal(f.skin.skin, 'res/weather.png');
  scene.currentWeatherWallPaper = 0;
  scene.OnNormalWallPaperChange();
  scene.SetWallPaperByUrl('res/skill.png');
  scene.onWallPaperChange();
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/skill.png');
  scene.OnNormalWallPaperChange();
  assert.equal(f.skin.skin, 'res/skin.png');
  scene.gameManager.GameStartPlay = scene.gameManager.chooseGeneralComplete = false;
  scene.onWallPaperChange();
  f.registry.refresh();
  assert.equal(f.registry.binding, null);
  assert.equal(f.skin.skin, 'res/city.png');
});

test('Shanhe settlement keeps the current wallpaper through layout and native callbacks, without claiming a new fight', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const scene = Object.assign(f.battle, { SceneName: 'RogueLikeGameScene', gameManager: { GameStartPlay: true } });
  scene.SelfSeatUi.seat.General = {};
  f.changeScene(scene);
  f.select(); f.finish(undefined, { width: 1600, height: 900 });
  const binding = f.registry.binding;
  assert.ok(binding);
  scene.gameManager.GameStartPlay = false;
  scene.gameManager.IsGameOver = true;
  scene.waitFightId = true;
  scene.SelfSeatUi = null;
  f.layer.updateBgSize();
  assert.equal(f.fills[0].visible, true);
  scene.SetWallPaperById(24);
  assert.equal(f.skin.skin, 'res/skin.png');
  f.registry.restoreBattleSelection(scene);
  assert.equal(f.registry.binding, binding);
  scene.SetWallPaperByUrl('res/skill.png');
  assert.equal(f.skin.skin, 'res/skill.png');
  scene.OnNormalWallPaperChange();
  assert.equal(f.skin.skin, 'res/skin.png');

  scene.isNormalOver = true; // The previous scene flag can outlive the manager.
  scene.gameManager = { GameStartPlay: false };
  f.registry.refresh();
  assert.equal(f.registry.binding, null);
  assert.equal(f.fills[0].destroyed, true);
  scene.SetWallPaperById(26);
  assert.equal(f.skin.skin, 'res/battle-26.png');
});

test('settlement does not block disabling the background or releasing a destroyed scene', t => {
  for (const exit of ['disable', 'destroy']) {
    const f = fixture();
    t.after(() => f.scope.dispose());
    const native = f.handler.method;
    Object.assign(f.scene, { SceneName: 'RogueLikeGameScene', gameManager: { GameStartPlay: true } });
    f.scene.SelfSeatUi.seat.General = {};
    f.select(); f.finish();
    assert.ok(f.registry.binding);
    f.scene.waitFightId = true;
    f.scene.isNormalOver = true;
    if (exit === 'disable') {
      f.release();
      assert.equal(f.scene.image, 'personal-7');
    } else {
      f.scene.destroyed = true;
      f.changeScene(null);
      f.registry.refresh();
    }
    assert.equal(f.registry.binding, null);
    assert.equal(f.handler.method, native);
  }
});

test('Shanhe keeps native chapter writes through the map handoff, startup and a reused battle', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.enable(true);
  f.select();
  f.finish();
  const scene = f.battle;
  const native = scene.SetWallPaperById;
  scene.SceneName = 'RogueLikeGameScene';
  scene.gameManager = { GameStartPlay: false };
  scene.SelfSeatUi.seat.General = {};
  f.changeScene({ SceneName: scene.SceneName, initialized: true });
  f.layer.tt('res/chapter.png');
  assert.equal(f.skin.skin, 'res/chapter.png');
  f.changeScene(scene);
  f.registry.refresh();
  assert.equal(scene.SetWallPaperById, native);
  assert.equal(f.registry.binding, null);
  scene.gameManager.GameStartPlay = true;
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/skin.png');
  scene.gameManager.GameStartPlay = false;
  scene.SetWallPaperById(26);
  assert.equal(f.skin.skin, 'res/battle-26.png');
  f.registry.refresh();
  assert.equal(scene.SetWallPaperById, native);
  assert.equal(f.skin.skin, 'res/battle-26.png');
});

test('a stale battle wallpaper callback passes through the incoming chapter write before the poll', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.changeScene(f.battle);
  f.select(); f.finish();
  f.changeScene({ SceneName: 'RogueLikeGameScene', gameManager: null });
  f.battle.SetWallPaperById(24);
  assert.equal(f.skin.skin, 'res/battle-24.png');
  const getScene = f.registry.game.getScene;
  f.registry.game.getScene = () => { throw Error('seat layer tearing down'); };
  f.battle.SetWallPaperById(25);
  assert.equal(f.skin.skin, 'res/battle-25.png');
  f.registry.game.getScene = getScene;
  f.registry.refresh();
  assert.equal(f.registry.binding, null);
});

test('custom Shanhe wallpaper uses battle readiness before the generic game scene is ready', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const scene = f.battle, events = f.registry.game.getDispatcher()._events;
  Object.assign(scene, { SceneName: 'RogueLikeGameScene', gameManager: { GameStartPlay: false }, waitFightId: true });
  f.registry.game.isInGame = () => false;
  events.BACKGROUND_USEDID_GOT = { caller: scene, method: scene.SetWallPaperById };
  const select = { caller: scene, method: scene.OnNormalWallPaperChange };
  events.SELECT_WALLPAPER = select;
  f.changeScene(scene); f.select();
  assert.equal(f.pending.length, 0);
  scene.waitFightId = false;
  events.SELECT_WALLPAPER = { ...select, caller: {} };
  f.registry.refresh();
  assert.equal(f.pending.length, 0);
  events.SELECT_WALLPAPER = select;
  f.registry.refresh();
  assert.equal(f.pending.length, 1);
  f.finish();
  assert.equal(f.skin.skin, 'res/skin.png');
  assert.equal(scene.gameManager.GameStartPlay, false);
  scene.waitFightId = true;
  scene.SetWallPaperById(26);
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/battle-26.png');
  assert.equal(f.registry.binding, null);
});

test('custom Shanhe wallpaper also starts when mulligan opens before the chapter data', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const scene = f.battle, events = f.registry.game.getDispatcher()._events;
  Object.assign(scene, { SceneName: 'RogueLikeGameScene', waitFightId: true,
    gameManager: { GameStartPlay: false, chooseGeneralComplete: false } });
  events.BACKGROUND_USEDID_GOT = { caller: scene, method: scene.SetWallPaperById };
  events.SELECT_WALLPAPER = { caller: scene, method: scene.OnNormalWallPaperChange };
  f.changeScene(scene); f.select();
  assert.equal(f.pending.length, 0);

  scene.gameManager.chooseGeneralComplete = true;
  assert.equal(f.registry.restoreBattleSelection(scene), true);
  assert.equal(f.pending.length, 1);
  f.finish();
  assert.equal(f.skin.skin, 'res/skin.png');
  assert.equal(scene.gameManager.GameStartPlay, false);
  assert.equal(scene.waitFightId, true);
});

test('a failed custom background cannot abort the remaining native fight listeners', t => {
  const f = fixture();
  t.after(() => f.scope.dispose());
  const native = f.handler.method;
  f.select();
  f.finish();
  f.scene.SetWallPaperByUrl = () => { throw new Error('custom image failed'); };
  let avatars = false;
  for (const fn of [f.handler.method, () => { avatars = true; }]) fn.call(f.scene, 24);
  assert.equal(avatars, true);
  assert.equal(f.scene.image, 'personal-24');
  assert.equal(f.handler.method, native);
  assert.match(f.registry.status, /custom image failed/);
});

test('the Shanhe map preloads the saved image without painting it and the next chapter uses it directly', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.scene('RogueSmallMapScene'); f.select();
  assert.equal(f.pending.length, 1);
  f.finish();
  assert.deepEqual(f.writes, []);
  const scene = Object.assign(f.battle, { SceneName: 'RogueLikeGameScene', waitFightId: false, gameManager: { GameStartPlay: false } });
  const events = f.registry.game.getDispatcher()._events;
  events.BACKGROUND_USEDID_GOT = { caller: scene, method: scene.SetWallPaperById };
  events.SELECT_WALLPAPER = { caller: scene, method: scene.OnNormalWallPaperChange };
  f.changeScene(scene);
  assert.equal(f.registry.restoreBattleSelection(scene), true);
  assert.equal(f.pending.length, 1);
  assert.deepEqual(f.writes, [['res/skin.png']]);
  f.registry.restoreBattleSelection(scene);
  assert.equal(f.writes.length, 1);
  f.release();
  assert.equal(f.registry.restoreBattleSelection(scene), false);
});

test('embedded Shanhe startup leaves native wallpaper callbacks alone until the self portrait has bound', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  Object.assign(f.registry.window, { top: {}, self: {}, location: { hostname: 'web.sanguosha.com', pathname: '/220/h5_2/index_110074.php' } });
  f.scene('RogueSmallMapScene'); f.select(); f.finish();
  const self = { seat: { General: null }, seatAvatar: {} };
  const scene = Object.assign(f.battle, { SceneName: 'RogueLikeGameScene', waitFightId: false,
    gameManager: { GameStartPlay: true }, SelfSeatUi: self });
  const events = f.registry.game.getDispatcher()._events;
  const native = scene.SetWallPaperById;
  events.BACKGROUND_USEDID_GOT = { caller: scene, method: native };
  events.SELECT_WALLPAPER = { caller: scene, method: scene.OnNormalWallPaperChange };
  f.changeScene(scene);
  f.registry.restoreBattleSelection(scene);
  self.seat.General = {};
  self.seatAvatar.generalCard = {};
  f.registry.refresh();
  assert.equal(events.BACKGROUND_USEDID_GOT.method, native);
  assert.equal(f.registry.binding, null);
  assert.deepEqual(f.writes, []);
  self.seatAvatar.generalCard = self.seat.General;
  f.registry.refresh();
  assert.deepEqual(f.writes, [['res/skin.png']]);
  assert.equal(f.pending.length, 1);
});

test('a failed background overlay layout still lets the game finish the native image callback', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.changeScene(f.battle);
  f.select();
  f.finish(undefined, { width: 1600, height: 900 });
  f.skin.posInteger = () => { throw new Error('layout failed'); };
  f.layer.updateBgSize();
  assert.equal(f.registry.binding, null);
  assert.match(f.registry.status, /layout failed/);
});

test('an evicted local texture reloads once without losing the binding or backing off', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const url = 'blob:null/evicted#://';
  f.registry.window.URL = { revokeObjectURL() {} };
  f.registry.settings.set('battleBackground', { name: '本地', owner: 'backgrounds', localImageId: 7 });
  f.registry.localImage = { id: 7, url, objectUrl: url };
  let cached = { width: 1600, height: 900 };
  f.registry.window.Laya.loader.getRes = key => key === url && cached;
  f.changeScene(f.battle);
  f.registry.refresh(); f.finish(undefined, cached);
  const binding = f.registry.binding;
  const drawn = [];
  f.fills[0].children[0].graphics.drawTexture = texture => drawn.push(texture);
  f.battle.SetWallPaperByUrl('res/skill.png');
  cached = null;
  f.registry.refresh(); f.registry.refresh();
  assert.equal(f.pending.length, 2);
  assert.equal(f.pending[1].url, url);
  assert.equal(f.registry.ready, null);
  assert.equal(f.registry.imageTexture, null);
  assert.equal(f.skin.skin, 'res/skill.png');
  cached = { width: 1600, height: 900 };
  f.finish(undefined, cached);
  assert.equal(f.skin.skin, 'res/skill.png');
  f.battle.OnNormalWallPaperChange();
  assert.equal(f.registry.binding, binding);
  assert.equal(f.skin.skin, url);
  assert.equal(f.registry.imageTexture, cached);
  assert.equal(drawn.at(-1), cached);
  assert.equal(f.registry.retryAt, 0);
  assert.equal(f.registry.loadAttempts, 0);
});

test('Shanhe restores an evicted texture when the skill ends before the next poll', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const scene = Object.assign(f.battle, { SceneName: 'RogueLikeGameScene', gameManager: { GameStartPlay: true } });
  scene.SelfSeatUi.seat.General = {};
  f.changeScene(scene);
  f.select(); f.finish(undefined, { width: 1600, height: 900 });
  const binding = f.registry.binding;
  scene.SetWallPaperByUrl('res/skill.png');
  f.registry.imageTexture.destroyed = true;
  scene.OnNormalWallPaperChange();
  assert.equal(f.pending.length, 2);
  assert.equal(f.registry.binding, binding);
  f.finish(undefined, { width: 1600, height: 900 });
  assert.equal(f.skin.skin, 'res/skin.png');
  assert.equal(f.registry.retryAt, 0);
});

test('a destroyed texture is reloaded on battle re-entry even if the loader still returns it', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  let texture = { width: 1600, height: 900 };
  f.registry.window.Laya.loader.getRes = () => texture;
  f.changeScene(f.battle);
  f.select(); f.finish(undefined, texture);
  f.scene('RoomScene'); f.registry.refresh();
  f.layer.tt('res/room.png');
  texture.destroyed = true;
  f.changeScene(f.battle); f.registry.refresh();
  assert.equal(f.pending.length, 2);
  assert.equal(f.registry.binding, null);
  assert.equal(f.skin.skin, 'res/room.png');
  texture = { width: 1600, height: 900 };
  f.finish(undefined, texture);
  assert.equal(f.registry.imageTexture, texture);
  assert.equal(f.skin.skin, 'res/skin.png');
  assert.equal(f.registry.retryAt, 0);
});

test('a local texture missing from the Laya cache cannot recursively re-enter loading', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const url = 'blob:null/fallback#://';
  f.registry.window.URL = { revokeObjectURL() {} };
  f.registry.settings.set('battleBackground', { name: '本地', owner: 'backgrounds', localImageId: 7 });
  f.registry.localImage = { id: 7, url, objectUrl: url };
  f.changeScene(f.battle);
  let loads = 0;
  const loader = f.registry.window.Laya.loader;
  loader.getRes = () => null;
  loader.load = (url, done) => { if (++loads < 5) done({ width: 1200, height: 800 }); };
  f.registry.refresh();
  assert.equal(loads, 1);
  assert.equal(f.registry.binding, null);
  assert.ok(f.registry.retryAt > Date.now());
  loader.getRes = () => ({});
  f.registry.retryAt = 0;
  f.registry.refresh();
  assert.equal(f.skin.skin, url);
});

test('ordinary custom battles repair direct layer writes but yield to skills and weather', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.changeScene(f.battle);
  f.select(); f.finish(undefined, { width: 1600, height: 900 });
  f.layer.tt('res/late.png');
  f.registry.refresh(); f.registry.refresh();
  assert.deepEqual(f.writes, [['res/skin.png'], ['res/late.png'], ['res/skin.png']]);
  f.battle.SetWallPaperByUrl('res/skill.png');
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/skill.png');
  f.battle.OnNormalWallPaperChange();
  assert.equal(f.skin.skin, 'res/skin.png');
  f.battle.currentWeatherWallPaper = 1;
  f.layer.tt('res/weather.png');
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/weather.png');
  f.battle.currentWeatherWallPaper = 0;
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/skin.png');
});

test('a saved official wallpaper recovers from a late native reset in the next battle', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const url = 'res/wallpaper/bg/local-wide.png';
  f.changeScene(f.battle);
  f.registry.select('backgrounds', { name: '未开通的官图', url, officialWallpaper: true, officialWallpaperWide: true });
  f.finish(undefined, { width: 2024, height: 960 });
  assert.equal(f.skin.skin, url);
  f.scene('RoomScene');
  f.registry.refresh();
  const next = { ...f.battle };
  const nativeById = next.SetWallPaperById;
  f.changeScene(next);
  f.registry.refresh();
  nativeById(24);
  assert.equal(f.skin.skin, 'res/battle-24.png');
  f.registry.refresh();
  assert.deepEqual(f.writes.at(-1), [url, false, true]);
  assert.equal(f.registry.current.url, url);
  const writes = f.writes.length;
  f.registry.refresh();
  assert.equal(f.writes.length, writes);

  next.currentWeatherWallPaper = 1;
  f.layer.tt('res/weather.png');
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/weather.png');
  next.currentWeatherWallPaper = 0;
  next.onWallPaperChange();
  assert.equal(f.skin.skin, url);
  next.SetWallPaperByUrl('res/skill.png');
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/skill.png');
  next.onWallPaperChange();
  assert.equal(f.skin.skin, url);

  f.registry.select('backgrounds', null);
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/battle-7.png');
});

test('global custom and official bindings survive missing scenes and hidden layers until disabled', t => {
  for (const official of [false, true]) {
    const f = globalFixture();
    t.after(() => f.scope.dispose());
    const dispatcher = new f.Seat();
    f.registry.game.getDispatcher = () => dispatcher;
    f.registry.game.getClass = () => class {
      OnNormalWallPaperChange() { dispatcher.event('BACKGROUND_USEDID_GOT', 11); }
      SetWallPaperById(id) { f.layer.tt(`res/official-${id}.png`); }
    };
    if (!official) f.select();
    f.enable(true);
    if (!official) f.finish();
    const key = official ? 'officialBinding' : 'binding';
    const binding = f.registry[key];
    const url = official ? 'res/official-11.png' : 'res/skin.png';
    assert.ok(binding);
    f.changeScene(null);
    f.registry.refresh();
    assert.equal(f.registry[key], binding);
    f.layer.displayedInStage = false;
    f.registry.refresh();
    f.scene('RoomScene');
    f.registry.refresh();
    assert.equal(f.registry[key], binding);
    f.layer.displayedInStage = true;
    f.registry.refresh();
    assert.equal(f.registry[key], binding);
    assert.deepEqual(f.writes, [[url]]);
    f.changeScene(null);
    f.enable(false);
    assert.equal(f.registry[key], null);
    assert.equal(f.skin.skin, 'res/hall.png');
    assert.equal(dispatcher.events.size, 0);
  }
});

test('global mode follows the official preference without saving a toolbox selection', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const listeners = new Map();
  const dispatcher = { on: (event, _, handler) => listeners.set(event, handler), off: event => listeners.delete(event) };
  let queries = 0;
  class TableGameScene {
    OnNormalWallPaperChange() { queries++; }
    SetWallPaperById(id) { f.layer.tt(`res/official-${id}.png`, false, true); }
  }
  f.registry.game.getClass = name => name === 'TableGameScene' ? TableGameScene : null;
  f.registry.game.getDispatcher = () => dispatcher;
  f.scene('LoginScene');
  f.enable(true);
  assert.equal(queries, 0);
  f.scene('LobbyScene');
  f.registry.refresh();
  assert.equal(queries, 1);
  assert.equal(f.skin.skin, 'res/hall.png');
  const used = listeners.get('BACKGROUND_USEDID_GOT');
  used(11, 'res/skill.png');
  assert.equal(f.skin.skin, 'res/hall.png');
  used(11, '');
  f.scene('RoomScene');
  f.layer.tt('res/room.png', true, false);
  f.registry.refresh();
  assert.equal(queries, 1);
  assert.deepEqual(f.writes.at(-1), ['res/official-11.png', false, true]);
  assert.equal(f.registry.current, null);

  listeners.get('SELECT_WALLPAPER')(12);
  assert.equal(f.skin.skin, 'res/official-12.png');
  f.enable(false);
  used(13);
  assert.deepEqual(f.writes.at(-1), ['res/room.png', true, false]);
  assert.equal(f.layer.tt, f.original);
  assert.equal(listeners.size, 0);

  f.enable(true);
  listeners.get('BACKGROUND_USEDID_GOT')();
  assert.equal(f.skin.skin, 'res/official-24.png');
  f.changeScene(f.battle);
  f.battle.SetWallPaperByUrl('res/skill.png');
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/skill.png');
  assert.equal(f.layer.tt, f.original);
  f.scene('LobbyScene');
  f.layer.tt('res/new-hall.png');
  f.registry.refresh();
  listeners.get('BACKGROUND_USEDID_GOT')(12);
  f.select();
  assert.equal(f.skin.skin, 'res/new-hall.png');
  f.finish();
  assert.equal(f.skin.skin, 'res/skin.png');
  f.registry.select('backgrounds', null);
  listeners.get('BACKGROUND_USEDID_GOT')(12);
  assert.equal(f.skin.skin, 'res/official-12.png');
  f.release();
  assert.equal(f.skin.skin, 'res/new-hall.png');
  assert.equal(listeners.size, 0);
});

test('global mode is opt-in, preserves the latest native tt arguments and restores them on every exit path', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.select();
  assert.equal(f.registry.globalBackground, false);
  assert.equal(f.registry.status, '已保存，等待进入牌局');
  assert.equal(f.pending.length, 0);
  f.enable(true);
  f.finish(undefined, { width: 2000, height: 1000 });
  assert.equal(f.skin.skin, 'res/skin.png');
  assert.equal(f.registry.status, '静态全局背景已启用');
  assert.equal(f.skin.zoom, .5);
  assert.equal(f.fills[0].visible, true);
  f.layer.scrollRect.width = 1200;
  f.layer.updateBgSize();
  assert.equal(f.skin.zoom, .6);
  f.scene('RoomScene');
  f.layer.tt('res/room.png', true, false);
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/skin.png');
  assert.equal(f.fills.length, 1);
  f.enable(false);
  assert.equal(f.skin.skin, 'res/room.png');
  assert.deepEqual(f.writes.at(-1), ['res/room.png', true, false]);
  assert.equal(f.layer.tt, f.original);
  assert.equal(f.fills[0].destroyed, true);
  f.layer.tt('res/practice.png', false, true);
  f.enable(true);
  f.layer.tt('res/updated-practice.png', true, true);
  f.registry.select('backgrounds', null);
  assert.deepEqual(f.writes.at(-1), ['res/updated-practice.png', true, true]);
  assert.equal(f.registry.status, '跟随游戏背景');
  f.select(); f.finish();
  f.layer.tt('res/mode.png', false, true);
  f.release();
  assert.deepEqual(f.writes.at(-1), ['res/mode.png', false, true]);
  assert.equal(f.layer.tt, f.original);
});

test('global mode leaves startup scenes alone and hands the shared layer over to battle and back', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.enable(true);
  for (const name of ['LoginScene', 'LoadingScene', 'CreateUserScene', 'CreateRoleScene', 'MainNullScene']) {
    f.scene(name);
    f.select();
    assert.equal(f.pending.length, 0);
    assert.equal(f.layer.tt, f.original);
  }
  f.scene('LobbyScene');
  f.registry.refresh();
  f.finish();
  f.layer.tt('res/latest-hall.png', false, true);
  f.writes.length = 0;
  f.changeScene(f.battle);
  f.registry.refresh();
  assert.deepEqual(f.writes, [['res/skin.png']], 'entering battle does not replay the lobby background');
  assert.equal(f.registry.status, '静态牌局背景已启用');
  f.battle.SetWallPaperById(10, 'res/skill.png');
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/skill.png');
  assert.equal(f.registry.status, '技能背景优先');
  f.battle.OnNormalWallPaperChange();
  f.registry.refresh();
  f.scene('LobbyScene');
  f.layer.tt('res/next-hall.png', true, false);
  f.registry.refresh();
  assert.equal(f.registry.status, '静态全局背景已启用');
  assert.equal(f.skin.skin, 'res/skin.png');
  f.scene('LoadingScene');
  f.layer.tt('res/loading.png');
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/loading.png');
  assert.equal(f.layer.tt, f.original);
  f.changeScene(f.battle);
  f.registry.refresh();
  f.layer.tt('res/early-room.png', true, true);
  f.scene('RoomScene');
  f.registry.refresh();
  assert.equal(f.skin.skin, 'res/skin.png');
  f.enable(false);
  assert.deepEqual(f.writes.at(-1), ['res/early-room.png', true, true]);
});

test('global mode reuses local texture URLs and official wallpaper motion', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  const url = 'blob:null/test-local#://';
  const revoked = [];
  f.registry.window.URL = { revokeObjectURL: value => revoked.push(value) };
  f.registry.settings.set('battleBackground', { name: '本地', owner: 'backgrounds', localImageId: 7 });
  f.registry.localImage = { id: 7, url, objectUrl: 'blob:null/test-local' };
  f.enable(true);
  assert.equal(f.pending.at(-1).url, url);
  f.finish(undefined, { width: 1200, height: 900 });
  assert.equal(f.skin.skin, url);
  f.layer.layoutBgLiveEffect = () => {};
  f.registry.select('backgrounds', { name: '官图', url: 'res/wallpaper.png', officialWallpaper: true,
    wallpaperMotion: { kind: 'spine', url: 'res/wallpaper.sk' } });
  assert.deepEqual(revoked, ['blob:null/test-local']);
  const effect = f.effects.at(-1);
  assert.equal(effect.url, 'res/wallpaper.sk');
  effect.load();
  assert.equal(f.registry.status, '动态全局背景已启用');
  f.enable(false);
  assert.equal(f.skin.skin, 'res/hall.png');
  assert.equal(effect.destroyed, true);
});

test('official animation starts independently of its thumbnail and restores native wallpaper on exit', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.layer.layoutBgEffect = () => {};
  const url = 'res/wallpaper/small/beifengqiliang.png';
  const animation = 'res/wallpaper/ani/beijing_beifengqiliang.sk';
  f.registry.select('backgrounds', { name: '北风其凉', url, officialWallpaper: true,
    wallpaperMotion: { kind: 'bone', url: animation } });
  f.enable(true);
  const globalEffect = f.effects[0];
  assert.deepEqual([globalEffect.url, globalEffect.name], [animation, 0]);
  assert.equal(f.pending.length, 0);
  assert.equal(f.registry.status, '正在加载动态背景，暂显游戏背景');
  globalEffect.load(['play1']);
  assert.equal(f.registry.status, '动态全局背景已启用');
  f.layer.tt('res/native-room.png');
  assert.equal(f.skin.skin, 'res/native-room.png');

  f.changeScene(f.battle);
  const nativeAnimation = { visible: true };
  const hiddenAnimation = { visible: false };
  Object.assign(f.layer, { bgEffect: nativeAnimation, lastLiveEffect: hiddenAnimation });
  f.registry.refresh();
  assert.equal(globalEffect.destroyed, true);
  assert.equal(nativeAnimation.visible, true);
  const battleEffect = f.effects[1];
  battleEffect.load(['play1']);
  assert.equal(f.registry.status, '动态牌局背景已启用');
  assert.equal(nativeAnimation.visible, false);
  assert.equal(f.skin.visible, true);
  assert.equal(f.pending.length, 0);
  f.battle.SetWallPaperByUrl('res/skill.png');
  assert.equal(battleEffect.stopped, true);
  assert.equal(nativeAnimation.visible, true);
  f.battle.OnNormalWallPaperChange();
  f.registry.refresh();
  assert.equal(battleEffect.stopped, false);
  assert.equal(nativeAnimation.visible, false);
  assert.equal(f.skin.skin, 'res/battle-7.png');

  f.registry.setAnimated('backgrounds', false);
  assert.equal(f.registry.current.animated, true);
  assert.equal(f.effects.at(-1), battleEffect);
  assert.equal(battleEffect.stopped, false);
  assert.equal(nativeAnimation.visible, false);
  assert.equal(hiddenAnimation.visible, false);
  assert.deepEqual([battleEffect.url, f.pending.length], [animation, 0]);
  assert.equal(f.registry.status, '动态牌局背景已启用');
  f.registry.select('backgrounds', null);
  assert.equal(battleEffect.destroyed, true);
  assert.equal(nativeAnimation.visible, true);
  assert.equal(f.skin.skin, 'res/battle-7.png');
});

test('an old official wallpaper set to static plays on battle entry and history restore', async t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.registry.window.matchMedia = () => ({ matches: true });
  f.layer.layoutBgLiveEffect = () => {};
  const saved = { owner: 'backgrounds', name: '动态皮肤', url: 'res/missing-thumbnail.png', officialWallpaper: true,
    animated: false, wallpaperMotion: { kind: 'spine', url: 'res/wallpaper/ani/live.json' } };
  f.registry.settings.set('battleBackground', saved);
  f.registry.refresh();
  assert.equal(f.registry.status, '已保存，等待进入牌局');
  assert.equal(f.effects.length, 0);
  f.changeScene(f.battle);
  f.registry.refresh();
  const player = f.effects[0];
  f.battle.SetWallPaperByUrl('res/skill.png');
  player.load();
  assert.equal(player.stopped, true);
  f.battle.OnNormalWallPaperChange();
  f.registry.refresh();
  assert.deepEqual([player.stopped, player.loop, player.plays], [false, true, 2]);
  assert.equal(f.fills.at(-1).visible, true);
  assert.equal(f.registry.status, '动态牌局背景已启用');
  f.registry.select('backgrounds', null);
  f.registry.history.restore = async () => ({ spec: saved });
  await f.registry.restoreHistory('backgrounds', 'native:' + saved.url, { animated: false });
  assert.equal(f.registry.current.animated, true);
  assert.equal(player.destroyed, true);
  f.effects.at(-1).load();
  assert.equal(f.registry.status, '动态牌局背景已启用');
  assert.equal(f.pending.length, 0);
});

test('native wallpaper load failure restores the game background without waiting for the timeout', async t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.layer.layoutBgLiveEffect = () => {};
  f.enable(true);
  f.registry.select('backgrounds', { name: '官图', url: 'res/wallpaper/small/cover.png', officialWallpaper: true,
    wallpaperMotion: { kind: 'spine', url: 'res/wallpaper/ani/live.json' } });
  const effect = f.effects[0];
  effect.event('stopped');
  await Promise.resolve();
  assert.match(f.registry.status, /动态背景失败，已显示游戏背景/);
  assert.equal(effect.destroyed, true);
  assert.equal(f.skin.skin, 'res/hall.png');
  assert.equal(f.pending.length, 0);
});

const dynamic = {kind:'spine',url:'res/animate/skinEffectNew/123',modern:true,width:594,height:335};
test('dynamic capability and resource forms never read skin or dynamic ownership', () => {
  const vo={skinID:123,skinname:'动态皮肤',SkinBigUrl:s=>`res/static/123_${s}.png`,canUpdateDynamic:()=>true,DynamicSkinBigUrl:'res/video/123',DynamicSkinBigSkeletonUrl:'res/dynamic/123',DynamicSkinBigSkeletonUrlNew:s=>`res/new/123_${s}`,NewSkinJudge:2,ManyPeopleResourceList:['role1','role2']};
  const owner={skinData:{skinBaseVo:vo},juexingState:2,skinImg:{width:594,height:335}};
  for(const key of ['ownNum','isOwnDynamic','isTryOwnDynamic','isUseDynamic']) Object.defineProperty(owner,key,{get(){throw Error('must not read ownership');}});
  for(const [type,kind,part] of [[1,'video','video/123.mp4'],[2,'bone','dynamic/123'],[3,'spine','new/123_2'],[4,'spine','dynamic/123']]){
    vo.ResType=type;const s=skinBackgroundSpec(owner);assert.equal(s.dynamic.kind,kind);assert.equal(s.dynamic.url,'res/'+part);assert.equal(s.animated,true);assert.doesNotThrow(()=>backgroundSpec(s));
  }
  vo.canUpdateDynamic=()=>false;assert.equal(skinBackgroundSpec(owner).dynamic,null);
  vo.IsManyStateDyskin=true;assert.ok(skinBackgroundSpec(owner).dynamic);
  assert.equal(skinBackgroundSpec(owner,false).animated,false);
  vo.ResType=3;
  assert.equal(skinBackgroundSpec(owner).dynamic.attack,true);
  vo.HasGongJi=false;
  assert.equal(backgroundSpec(skinBackgroundSpec(owner)).dynamic.attack,false);
  vo.HasGongJi=true; vo.IsChuChangOnlyDySkin=true;
  assert.equal(skinBackgroundSpec(owner).dynamic.attack,false);
  assert.equal(skinBackgroundSpec(owner,true,false).attackEffects,false);
});

test('dynamic metadata rejects invalid sizes, traversal, duplicate and excessive layers', () => {
  const base={name:'x',url:'res/x.png',dynamic};
  assert.equal(backgroundSpec(base).animated,true);
  for(const d of [{width:0},{height:Infinity},{parts:['../bad']},{parts:['a','a']},{parts:['beijing']},{kind:'html'},{url:'javascript:x'}]) assert.throws(()=>backgroundSpec({...base,dynamic:{...dynamic,...d}}));
});

test('dynamic lifecycle loads all layers, pauses for skills and cleans on toggle/disable', () => {
  const f=fixture();try{
    f.layer.bg={skin:'res/skin.png',size(){},posInteger(){},scale(){}};
    f.registry.select('backgrounds',{name:'皮肤',url:'res/skin.png',dynamic});f.finish(undefined,{width:1600,height:900});
    assert.equal(f.effects.length,3);assert.equal(f.layer.bgLiveEffect,undefined,'shared native effect remains untouched');
    assert.deepEqual(f.effects.map(e=>[e.url,e.name,e.loop]),[['res/animate/skinEffectNew/123/beijing.json','DaiJi',true],['res/animate/skinEffectNew/123/daiji.json','DaiJi',true],['res/animate/skinEffectNew/123/qianjing.json','DaiJi',true]]);
    assert.match(f.registry.status,/正在加载动态/);
    for(const e of f.effects)e.load();f.registry.refresh();assert.equal(f.registry.status,'动态牌局背景已启用');
    const counts=f.effects.map(e=>e.plays);f.registry.refresh();assert.deepEqual(f.effects.map(e=>e.plays),counts);
    f.scene.SetWallPaperByUrl('res/skill.png');assert.ok(f.effects.every(e=>e.stopped));
    f.registry.select('backgrounds',{...f.registry.current,animated:false});f.finish();assert.equal(f.scene.image,'res/skill.png','switching does not dismiss active skill');
    assert.ok(f.effects.every(e=>e.destroyed));assert.equal(f.registry.binding.motion,undefined);
    f.scene.onWallPaperChange();assert.equal(f.scene.image,'res/skin.png');f.release();assert.equal(f.scene.image,'personal-7');
  }finally{f.scope.dispose();}
});

test('global skin animation plays without subscribing to any battle attack events', t => {
  const f = globalFixture();
  t.after(() => f.scope.dispose());
  f.enable(true);
  f.registry.select('backgrounds', { name: '皮肤', url: 'res/skin.png', dynamic: { ...dynamic, attack: true } });
  f.finish(undefined, { width: 1600, height: 900 });
  for (const effect of f.effects) effect.load();
  f.registry.refresh();
  assert.equal(f.registry.status, '动态全局背景已启用');
  assert.equal(f.battle.SelfSeatUi.seat.events.size, 0);
  f.enable(false);
  assert.ok(f.effects.every(effect => effect.destroyed));
  assert.equal(f.skin.skin, 'res/hall.png');
});

test('modern backgrounds use the loaded stable clip and stay hidden when only entrance is available', () => {
  for (const [clips, expected] of [
    [['ChuChang', 'DaiJi'], 'DaiJi'],
    [['ChuChang', 'play'], 'play'],
    [['beijing'], 'beijing'],
    [['ChuChang'], undefined],
  ]) {
    const f = fixture();
    try {
      f.layer.bg = { skin: 'res/skin.png', size() {}, posInteger() {}, scale() {} };
      f.registry.select('backgrounds', { name: '皮肤', url: 'res/skin.png', dynamic });
      f.finish();
      const [background, role, foreground] = f.effects;
      assert.equal(background.AutoStart, false);
      f.scene.SetWallPaperByUrl('res/skill.png');
      background.load(clips);
      role.load();
      foreground.load();
      assert.equal(f.registry.status, '技能背景优先');
      assert.ok(role.stopped && foreground.stopped);
      const plays = background.plays;
      if (expected) {
        assert.equal(background.name, expected);
        assert.equal(background.loop, true);
        assert.ok(background.stopped);
      } else {
        assert.equal(background.visible, false);
        assert.equal(plays, 1, 'only the load request ran');
      }
      f.scene.onWallPaperChange();
      f.registry.refresh();
      assert.equal(f.registry.status, '动态牌局背景已启用');
      assert.equal(background.plays, plays + Number(Boolean(expected)));
      if (expected) assert.equal(background.name, expected);
    } finally { f.scope.dispose(); }
  }
});

test('dynamic load failures keep static background and ignore late animation starts',()=>{
  const f=fixture();try{
    f.layer.bg={skin:'res/skin.png',size(){},posInteger(){},scale(){}};
    f.registry.select('backgrounds',{name:'皮肤',url:'res/skin.png',dynamic});f.finish(undefined,{width:1600,height:900});
    f.effects[1].event('error');assert.match(f.registry.status,/失败，已显示静态/);assert.equal(f.scene.image,'res/skin.png');
    for(const e of f.effects)e.event('start');assert.match(f.registry.status,/失败/);assert.ok(f.effects.every(e=>e.destroyed));
    f.release();assert.equal(f.scene.image,'personal-7');
  }finally{f.scope.dispose();}
});

test('native self-seat card use triggers only background attack clips and restores idle layers', async () => {
  const f = fixture();
  try {
    f.layer.bg={skin:'res/skin.png',size(){},posInteger(){},scale(){}};
    f.cards.set(1, { firstSkillId: 1, name: '杀' });
    f.cards.set(2, { name: '万箭齐发' });
    f.cards.set(3, { firstSkillId: 7, name: '杀' });
    f.registry.select('backgrounds', { name: '皮肤', url: 'res/skin.png', dynamic });
    f.finish(undefined, { width: 1600, height: 900 });
    const seat = f.scene.SelfSeatUi.seat;
    seat.event('USE_CARD', 1, 1);
    f.cards.set(99, { get firstSkillId() { throw Error('retired metadata'); } });
    assert.doesNotThrow(() => seat.event('USE_CARD', 99, 1));
    assert.equal(f.effects.length, 3, 'waits for the idle animation to load');
    const idle = f.effects.slice();
    for (const effect of idle) effect.load();
    seat.event('USE_CARD', 1, 2);
    seat.event('USE_CARD', 3, 1);
    seat.event('USE_SKILL_CARD', 11112, 2);
    new f.Seat().event('USE_CARD', 1, 1);
    assert.equal(f.effects.length, 3);

    seat.event('USE_CARD', 1, 1);
    const [main, foreground] = f.effects.slice(3);
    assert.deepEqual([main, foreground].map(e => [e.url.split('/').at(-1), e.name, e.loop]),
      [['xingxiang.json', 'GongJi', false], ['qianjing.json', 'GongJi', false]]);
    main.event('start'); foreground.event('start');
    assert.deepEqual(idle.map(e => e.visible), [true, false, false]);
    seat.event('USE_CARD', 2, 1);
    assert.equal(f.effects.length, 5, 'overlapping attacks do not restart a clip');
    foreground.event('PLAY_NAME_LOSE'); await Promise.resolve();
    assert.equal(foreground.destroyed, true);
    assert.deepEqual(idle.map(e => e.visible), [true, false, true]);
    main.event('stopped'); await Promise.resolve();
    assert.equal(main.destroyed, true);
    assert.ok(idle.every(e => e.visible));

    seat.event('USE_CARD', 2, 1);
    const binding = f.registry.binding;
    const second = f.effects.at(-1);
    f.registry.setAttackEffects('backgrounds', false);
    assert.equal(f.registry.binding, binding, 'toggling keeps the current idle players');
    assert.equal(second.destroyed, true);
    assert.equal(seat.events.size, 0);
    assert.equal(f.registry.current.attackEffects, false);
    second.event('start');
    assert.ok(idle.every(e => e.visible));

    f.registry.setAttackEffects('backgrounds', true);
    seat.event('USE_SKILL_CARD', 11111, 1);
    assert.equal(f.effects.length, 7);
    f.scene.SetWallPaperByUrl('res/skill.png');
    assert.equal(f.effects.at(-1).destroyed, true);
    seat.event('USE_CARD', 1, 1);
    assert.equal(f.effects.length, 7);
    f.scene.onWallPaperChange();
    f.scene.SelfSeatUi.seat = new f.Seat();
    seat.event('USE_CARD', 1, 1);
    assert.equal(f.effects.length, 7);
    f.registry.refresh();
    assert.equal(seat.events.size, 0);
    f.scene.SelfSeatUi.seat.event('USE_SKILL_CARD', 9, 1);
    assert.equal(f.effects.length, 8);
    f.release();
    assert.ok(f.effects.every(e => e.destroyed));
    assert.equal(f.scene.SelfSeatUi.seat.events.size, 0);
  } finally { f.scope.dispose(); }
});

test('current layer uses its clip size and bone factory without legacy globals or setters', () => {
  const f = fixture();
  try {
    delete f.registry.window.SystemContext;
    delete f.layer.O;
    f.layer.Ci = f.layer.wt; delete f.layer.wt;
    f.layer.scrollRect = { width: 1200, height: 850 };
    const bounds = {};
    f.layer.bg = {
      skin: 'res/skin.png',
      size(width, height) { Object.assign(bounds, { width, height }); },
      scale(scale) { bounds.scale = scale; },
      posInteger(x, y) { Object.assign(bounds, { x, y }); },
    };
    f.registry.select('backgrounds', { name: '皮肤', url: 'res/skin.png',
      dynamic: { kind: 'bone', url: 'res/bone', width: 1600, height: 900 } });
    f.finish(undefined, { width: 800, height: 1200 });
    assert.equal(f.scene.image, 'res/skin.png');
    assert.deepEqual(bounds, { width: 800, height: 1200, scale: 850 / 1200, x: (1200 - 800 * (850 / 1200)) / 2, y: 0 });
    assert.equal(f.effects.length, 1);
    f.effects[0].event('start'); f.registry.refresh();
    assert.equal(f.registry.status, '动态牌局背景已启用');
    f.layer.scrollRect = { width: 900, height: 600 };
    f.layer.updateBgSize();
    assert.deepEqual(bounds, { width: 800, height: 1200, scale: 0.5, x: 250, y: 0 });
    f.release();
    assert.equal(f.scene.image, 'personal-7');
  } finally { f.scope.dispose(); }
});

test('weather begins/ends, direct skill URL yields until normal restoration, disabling during skill does not redraw', () => {
  const f = fixture(); try {
    f.select(); f.finish();
    for (const skill of [123, 456]) {
      f.scene.currentWeatherWallPaper = skill; f.scene.onWallPaperChange(); f.registry.refresh();
      assert.equal(f.scene.image, 'weather-' + skill); assert.equal(f.registry.status, '技能背景优先');
      f.scene.currentWeatherWallPaper = 0; f.scene.onWallPaperChange(); assert.equal(f.scene.image, 'res/skin.png');
    }
    f.scene.SetWallPaperByUrl('skill.png'); f.registry.refresh(); assert.equal(f.scene.image, 'skill.png');
    f.scene.SetWallPaperById(8); assert.equal(f.scene.image, 'personal-8');
    f.scene.onWallPaperChange(); assert.equal(f.scene.image, 'res/skin.png');
    f.scene.currentWeatherWallPaper = 9; f.scene.onWallPaperChange(); f.release(); assert.equal(f.scene.image, 'weather-9');
  } finally { f.scope.dispose(); }
});

test('stale loads, load failure, late completion after disable, scene change and third-party wrapping', () => {
  const f = fixture(); try {
    f.select('res/a.png'); f.select('res/b.png'); f.finish(0); assert.equal(f.scene.image, 'personal');
    f.finish(1, null); assert.match(f.registry.status, /失败/); assert.equal(f.scene.image, 'personal');
    f.select('res/b.png'); f.finish(); assert.equal(f.scene.image, 'res/b.png');
    const wrapped = f.scene.SetWallPaperById; const other = function (...args) { return wrapped.apply(this, args); }; f.scene.SetWallPaperById = other;
    f.release(); assert.equal(f.scene.SetWallPaperById, other); f.scene.SetWallPaperById(6); assert.equal(f.scene.image, 'personal-6');
    const release = f.registry.register('backgrounds'); f.finish(); f.next(); assert.equal(f.scene.image, 'res/b.png');
    f.select('res/c.png'); release(); f.finish(); assert.notEqual(f.scene.image, 'res/c.png');
  } finally { f.scope.dispose(); }
});

test('background URLs and metadata are validated', () => {
  assert.throws(() => backgroundSpec({ name: 'x', url: 'javascript:alert(1)' }));
  assert.throws(() => backgroundSpec({ name: 'x', url: 'https://user:pass@example.com/x' }));
  assert.throws(() => backgroundSpec({ name: '', url: 'res/x.png' }));
});

test('late layer, partial attach failure and failed download recover without reactivating provider',()=>{
 const f=fixture();try {
  f.stage._children=[];f.select();f.finish();assert.equal(f.registry.binding,null);
  assert.match(f.registry.status,/等待游戏背景层/);
  f.stage._children=[f.layer];const add=f.layer.addChildAt;f.layer.addChildAt=()=>{throw Error('not ready');};
  f.registry.refresh();assert.equal(f.registry.binding,null);assert.equal(f.registry.providers.has('backgrounds'),true);
  f.layer.addChildAt=add;f.registry.retryAt=0;f.registry.refresh();assert.equal(f.scene.image,'res/skin.png');
  f.select('res/retry.png');f.finish(undefined,null);const count=f.pending.length;f.registry.refresh();assert.equal(f.pending.length,count);
  f.registry.retryAt=0;f.registry.refresh();assert.equal(f.pending.length,count+1);f.finish();assert.equal(f.scene.image,'res/retry.png');
  f.select('res/cancel.png');f.finish(undefined,null);f.release();f.registry.retryAt=0;f.registry.refresh();assert.equal(f.registry.binding,null);
 } finally {f.scope.dispose();}
});
