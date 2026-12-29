import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { CardStyleRegistry, findNativeCardTexture, LOCAL_FACE_STYLE } from '../src/core/card-styles.js';
import { ResourceScope } from '../src/core/resources.js';
import { hideNativeOverlays } from '../src/core/screenshot.js';
import { Settings } from '../src/core/storage.js';
import { PluginManager } from '../src/core/plugins.js';
import { createFixturePins } from './helpers/plugin-pins.js';
import { SessionJournal } from '../src/core/session.js';
import { registerGoldCardStyles } from '../src/plugins/card-styles-extra/gold/index.js';
import plugin from '../src/plugins/card-styles-extra/index.js';
import { bundlePlugin, makePluginPackage } from '../tools/plugin-packages.mjs';
import { verifyPackage } from '../src/core/packages.js';

test('native texture discovery preserves exact versioned aliases and can see a late-loaded map entry', () => {
  const texture = { bitmap: {}, width: 93, height: 130 };
  const alias = 'res/cards/cardFace_10.png?v=2';
  const laya = { Loader: { textureMap: { 'wrong/cardFace_100.png': texture, 'wrong/cardFace_10.png?v=3#hash': texture }, _loadedMap: {} },
    loader: { getRes: key => key === alias ? texture : null } };
  assert.equal(findNativeCardTexture(laya, 'cardFace_10'), null);
  laya.Loader._loadedMap[alias] = { backingResource: true };
  assert.equal(findNativeCardTexture(laya, 'cardFace_10'), texture);
});

test('original screenshots swap flat faces, backs and covered labels without re-entering card hooks', t => {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const registry = new CardStyleRegistry({ window: {}, document: {}, game: {}, scope,
    settings: { get: (_, fallback) => fallback, set: assert.fail } });
  const native = [{ bitmap: {} }, { bitmap: {} }], custom = [{}, {}];
  registry.styleFor = side => side === 'face' ? { localFace: true } : {};
  registry.localFaceTexture = () => custom[0];
  registry.texture = () => custom[1];
  const cards = native.map((texture, index) => {
    const bmpFace = { render: {}, get texture() { return texture; }, set texture(value) { texture = value; },
      update() { this.drawn = this.texture; } };
    const bmpName = { visible: true, render: {}, update() { this.drawn = this.visible; } };
    const card = { bmpFace, bmpName, bmpNameBg: { visible: false }, isFlat: true, isNewCardUI: true,
      theCard: { IsEmpty: Boolean(index) }, SetCardFace() {}, getCardFaceBaseTexture() {}, updateNewCardFace() {} };
    registry.bindCard(card);
    return card;
  });
  const verify = (images, visible) => {
    for (const [i, card] of cards.entries()) {
      assert.equal(card.bmpFace.texture, images[i]);
      assert.equal(card.bmpFace.drawn, images[i]);
      assert.equal(registry.bindings.get(card).original, native[i]);
      assert.equal(registry.bindings.get(card).applied, custom[i]);
    }
    assert.equal(cards[0].bmpName.drawn, visible);
    assert.equal(cards[0].bmpNameBg.visible, false);
  };
  verify(custom, false);
  const mask = () => hideNativeOverlays(null, tx => registry.prepareOriginalScreenshot(tx));
  const restore = mask();
  verify(native, true);
  restore();
  verify(custom, false);
  native[1].bitmap.destroyed = true;
  assert.throws(mask, /原版卡牌/);
  verify(custom, false);
  assert.equal(registry.bindings.get(cards[0]).inApply, false);
  const special = {};
  cards[0].bmpFace.texture = special;
  assert.equal(cards[0].bmpName.visible, true);
  assert.equal(cards[0].bmpFace.texture, special);
});

test('original card gallery screenshots restore button geometry without equipping a card', t => {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const stage = {};
  class Button {
    textField = { fontSize: 16 };
    constructor() { this.pos(6, 20); this.size(126, 42); }
    set labelSize(value) { this.textField.fontSize = value; }
    pos(x, y) { Object.assign(this, { x, y }); }
    size(width, height) { Object.assign(this, { width, height }); }
    InitSkin() {} on() {} off() {} destroy() {}
  }
  class Wardrobe { parent = stage; }
  class Gallery { updateLeftCardArr() {} }
  const wardrobe = new Wardrobe();
  let button;
  const view = Object.assign(new Gallery(), { parent: wardrobe, useBtn: new Button(), gotoBtn: new Button(),
    selectCardVo: { Id: 4, Type: 2 }, usingTex: { x: 42 },
    userShowSprite: { addDrawChild(node) { button = node; }, removeDrawChild() {} } });
  wardrobe.viewStack = { selectedChild: view };
  const dispatcher = { _events: { OPEN_WINDOW: { caller: { GetWindowData: () => wardrobe } } } };
  const registry = new CardStyleRegistry({ window: { Laya: { stage, Event: { CLICK: 'click' } } }, document: {}, scope,
    settings: { get: (_, fallback) => fallback, set: assert.fail },
    game: { getClass: name => name === 'SgxWindow' ? Wardrobe : Gallery, getDispatcher: () => dispatcher } });
  registry.officialGallery.refresh();
  const geometry = () => [button.visible, view.usingTex.x, ...[view.useBtn, view.gotoBtn]
    .flatMap(node => [node.x, node.y, node.width, node.height, node.textField.fontSize])];
  const current = geometry();
  assert.equal(button.visible, true);
  assert.equal(view.gotoBtn.width, 86);
  const restore = hideNativeOverlays(null, tx => registry.prepareOriginalScreenshot(tx));
  assert.deepEqual(geometry(), [false, 42, 6, 20, 126, 42, 16, 6, 20, 126, 42, 16]);
  restore();
  assert.deepEqual(geometry(), current);
});

test('compact card gallery screenshots restore native lock, time and selection without rebuilding the list', t => {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const data = { Id: 4, Type: 2 };
  const item = { Data: data, showSprite: { on() {}, off() {} }, showClickHandler: assert.fail,
    usingIcon: { visible: false }, selTex: { visible: false }, it(value) { this.selTex.visible = value; },
    timeTxt: { visible: false, text: '' }, lockSprite: { visible: true } };
  const panel = { CurDrawRenderers: [item], drawRenderers: assert.fail, dataProvider: [data], vScrollBar: { max: 0 } };
  const stage = {}, menu = { mainTabs: { SelectedValue: 2 }, parent: stage };
  stage._children = [stage.wallPaperUI = menu];
  menu.cardView = { parent: menu, panel, compactSize: {}, curCardVoArr: [data], updateSelectState: assert.fail };
  const registry = new CardStyleRegistry({ scope, window: { Laya: { stage } }, document: {}, game: {},
    settings: { get: (key, fallback) => key === 'cardFaceStyle' ? 'local-official-card-face.4' : fallback, set: assert.fail } });
  const mask = () => hideNativeOverlays(null, tx => registry.prepareOriginalScreenshot(tx));
  const state = () => [item.lockSprite.visible, item.timeTxt.text, item.timeTxt.visible, item.selTex.visible, item.usingIcon.visible];
  const custom = [false, '本地使用', true, true, true];
  assert.deepEqual(state(), custom);
  const restore = mask();
  assert.deepEqual(state(), [true, '', false, false, false]);
  restore();
  assert.deepEqual(state(), custom);
  panel.dataProvider.push({});
  panel.vScrollBar.max = 60;
  assert.throws(mask, /收起局内卡面卡背列表/);
  assert.deepEqual(state(), custom);
});

test('style discovery and cleanup exceptions preserve native selection and pool returns', t => {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const registry = new CardStyleRegistry({ window: {}, document: {}, game: {}, settings: {}, scope });
  registry.scanCards = () => { throw Error('retired renderer'); };
  let updates = 0;
  const owner = { createNormalCardUi() {}, PrivateUpdateCardUis() { return ++updates; } };
  registry.hookFactory(owner);
  assert.equal(owner.PrivateUpdateCardUis(), 1);
  const card = {}, pool = { BorrowObject() {}, returnObject(value) { assert.equal(value, card); return 7; } };
  registry.bindings.set(card, { release() { throw Error('retired texture'); } });
  registry.hookPool(pool);
  assert.equal(pool.returnObject(card), 7);
  assert.equal(registry.bindings.has(card), false);
});

test('card discovery visits known own display fields without invoking getters or inherited containers', t => {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const registry = new CardStyleRegistry({ window: {}, document: {}, game: {}, settings: {}, scope });
  const card = id => ({ id, bmpFace: {}, SetCardFace() {}, getCardFaceBaseTexture() {}, updateNewCardFace() {} });
  const root = Object.create({ cardUIs: [card('inherited')] });
  Object.defineProperty(root, 'cardUis', { get() { assert.fail('discovery must not invoke a container getter'); } });
  const labels = { name: 'sgs-shanhetu-labels-v2', addChild() {}, _children: [card('toolbox label')] };
  root._children = [labels, card('child')];
  root.cardUi = card('flat');
  const scanned = [];
  registry.scanCards([root], ui => scanned.push(ui.id));
  assert.deepEqual(scanned, ['child', 'flat']);
  assert(!registry.insertions.has(labels), 'map labels do not need native playing-card hooks');
});

test('new native cards are styled synchronously at creation and pool checkout, without polling', t => {
  const scope = new ResourceScope(), data = new Map();
  const settings = {get:(k,d)=>data.has(k)?data.get(k):d,set:(k,v)=>data.set(k,v)};
  const texture = name => ({name, bitmap:{},width:93,height:130});
  const original=texture('original'), face=texture('face'), back=texture('back'), cache={};
  class CardUI {
    constructor() { this.bmpFace={texture:original};this.isNewCardUI=true; }
    SetCardFace() { this.bmpFace.texture=original; }
    getCardFaceBaseTexture() {} updateNewCardFace() {}
  }
  const pool = {T:CardUI,list:[],BorrowObject(){return this.list.pop() || new this.T();},returnObject(ui){this.list.push(ui);}};
  CardUI.flatPool=pool;CardUI.pool=pool;
  const nativeBorrow=pool.BorrowObject,nativeReturn=pool.returnObject;
  const hand={cardUis:[],createNormalCardUi(card){const ui=pool.BorrowObject();ui.theCard=card;ui.SetCardFace();return ui;}};
  const create=hand.createNormalCardUi;
  let sceneListener; const registry=new CardStyleRegistry({window:{Laya:{Texture(){},Texture2D(){},Loader:{textureMap:cache}}},document:{},game:{getSelfSeatUI:()=>({cardContainer:hand}),onSceneChange(fn){sceneListener=fn;return()=>{sceneListener=null;};}},settings,scope});
  t.after(()=>scope.dispose());
  const selectOfficial = () => {
    registry.selectSide('face', 'local-official-card-face.10');
    registry.selectSide('back', 'local-official-card-back.5');
  };
  selectOfficial();
  // Resource discovery just failed. Creation must bypass that negative-cache delay.
  cache['atlas/cardFace_10.png']=face;cache['atlas/cardBack_5.png']=back;
  const first=hand.createNormalCardUi({IsEmpty:false});assert.equal(first.bmpFace.texture,face,'first card must be styled before factory return');hand.cardUis.push(first);
  const stale = { visible: false, render: {}, update() { throw Error('retired face layer'); } };
  registry.bindings.get(first).layers.set(stale, true);
  assert.doesNotThrow(() => first.SetCardFace());
  assert.equal(stale.visible, true);
  assert.equal(first.bmpFace.texture, face);
  first.isFlat = true;
  Object.assign(first.bmpFace, { isSetWidth: false, isSetHeight: true });
  const customWidth = face.width;
  face.width = original.width * 2;
  first.SetCardFace();
  assert.equal(first.bmpFace.texture, original, 'an auto-sized flat face keeps its native hit width');
  first.bmpFace.isSetWidth = true;
  first.SetCardFace();
  assert.equal(first.bmpFace.texture, face, 'explicit native geometry can still use the same texture');
  face.width = customWidth;
  const borrowed=pool.BorrowObject();borrowed.theCard={IsEmpty:true};borrowed.SetCardFace();assert.equal(borrowed.bmpFace.texture,back,'direct pool checkout must be hooked before assigning Card');
  pool.returnObject(borrowed);assert.equal(borrowed.bmpFace.texture,original);assert.equal(registry.bindings.has(borrowed),false);
  const reused=pool.BorrowObject();assert.equal(reused,borrowed);reused.theCard={IsEmpty:false};reused.SetCardFace();assert.equal(reused.bmpFace.texture,face);
  registry.select('');assert.equal(first.bmpFace.texture,original);assert.equal(reused.bmpFace.texture,original);assert.equal(hand.createNormalCardUi,create);assert.equal(pool.BorrowObject,nativeBorrow);assert.equal(pool.returnObject,nativeReturn);
  selectOfficial();sceneListener();const external=function(){return 'external';};hand.createNormalCardUi=external;scope.dispose();assert.equal(hand.createNormalCardUi,external);assert.equal(pool.BorrowObject,nativeBorrow);assert.equal(sceneListener,null);
});

test('same-scene card insertion styles the branch immediately and leaves full discovery to the poll', async t => {
  const scope = new ResourceScope(), data = new Map();
  t.after(() => scope.dispose());
  const settings = { get: (key, fallback) => data.get(key) ?? fallback, set: (key, value) => data.set(key, value) };
  const stage = { _children: [], addChild(child) { this._children.push(child); return child; } };
  let scene = stage, scans = 0;
  const face = { bitmap: {}, width: 93, height: 130 };
  const registry = new CardStyleRegistry({ window: { Laya: { stage, Texture() {}, Texture2D() {},
    loader: { getRes: () => face } } }, document: {}, game: { getScene: () => scene }, settings, scope });
  registry.register({ id: 'test.style', name: '测试外观', native: { face: 'cardFace_0', back: 'cardBack_0' } }, 'test');
  registry.selectSide('face', 'test.style');
  const discover = registry.discover.bind(registry);
  registry.discover = seat => { scans++; return discover(seat); };
  const card = { bmpFace: {}, theCard: { IsEmpty: false }, isNewCardUI: true,
    SetCardFace() {}, getCardFaceBaseTexture() {}, updateNewCardFace() {} };
  stage.addChild(card);
  assert.equal(card.bmpFace.texture, face);
  await Promise.resolve();
  assert.equal(scans, 0);

  scene = { _children: [] };
  stage.addChild(scene);
  await Promise.resolve();
  assert.equal(scans, 1, 'a new scene still schedules full discovery');
});

test('selected individual card images start loading in the lobby before their cards enter the scene', async t => {
  const scope = new ResourceScope(), data = new Map(), imageLoads = new Map();
  const settings = { get: (key, fallback) => data.get(key) ?? fallback, set: (key, value) => data.set(key, value) };
  class Image {
    complete = false;
    set src(url) { if (url) imageLoads.set(url, this); }
    finish() {
      this.complete = true;
      this.naturalWidth = 405;
      this.naturalHeight = 570;
      this.onload?.();
    }
  }
  class Texture2D {
    loadImageSource(image) { assert(image.complete); }
  }
  class Texture {
    constructor(bitmap) { this.bitmap = bitmap; }
    destroy() {}
  }
  const hand = { cardUis: [] };
  const registry = new CardStyleRegistry({ window: { Image, Laya: { Texture, Texture2D } }, document: {},
    game: { getSelfSeatUI: () => ({ cardContainer: hand }) }, settings, scope });
  t.after(() => scope.dispose());
  const url = 'data:image/png;base64,c2hh';
  registry.localFaces.set('Sha', { card: 'Sha', name: '杀', label: '杀', url });
  registry.refreshNative();
  assert.equal(imageLoads.size, 0, 'unselected custom images are not loaded');
  registry.selectSide('face', LOCAL_FACE_STYLE.id);
  const image = imageLoads.get(url);
  assert(image, 'decoding must start before a card is created');

  const original = { width: 93, height: 130 };
  const card = { theCard: { IsEmpty: false, ResName: 'Sha' }, isNewCardUI: true,
    bmpFace: { texture: original }, getCardFaceBaseTexture() { return original; }, updateNewCardFace() {},
    SetCardFace() { this.bmpFace.texture = original; } };
  hand.cardUis.push(card);
  registry.refreshNative();
  assert.equal(card.bmpFace.texture, original, 'an asset still decoding keeps the native card visible');
  assert.equal(imageLoads.get(url), image, 'entering the scene reuses the decoding image');
  image.finish();
  await Promise.resolve();
  assert.notEqual(card.bmpFace.texture, original, 'decode completion applies the art without a polling interval');
  const textured = card.bmpFace.texture;
  card.SetCardFace();
  assert.equal(card.bmpFace.texture, textured, 'a ready image is reused synchronously');
});

test('native cards: exact official resources, delayed cache, native refresh and borrowed ownership', async t => {
  const scope = new ResourceScope(), data = new Map();
  let cacheScans = 0;
  const cache = new Proxy({}, { ownKeys(target) { cacheScans++; return Reflect.ownKeys(target); } });
  const settings = { get: (k,d) => data.has(k) ? data.get(k) : d, set: (k,v) => data.set(k,v) };
  const texture = name => ({ name, bitmap: {}, width: 93, height: 130, destroy() { assert.fail('must never destroy official textures'); } });
  const originalFace = texture('original face'), originalBack = texture('original back');
  const makeCard = empty => ({ theCard: { IsEmpty: empty }, isNewCardUI: true,
    bmpFace: { texture: empty ? originalBack : originalFace }, getCardFaceBaseTexture() {}, updateNewCardFace() {},
    SetCardFace() { this.bmpFace.texture = this.theCard.IsEmpty ? originalBack : originalFace; },
  });
  const cards = [makeCard(false), makeCard(true)];
  const loader = { textureMap: cache, cacheTexture(path, value) { cache[path] = value; } };
  const cacheTexture = loader.cacheTexture;
  const indexedTexture = texture('indexed face');
  const atlasPath = 'res/atlas/cards/verified-frame.png';
  const registry = new CardStyleRegistry({ window: {
    RES: { GetAtlasUrl: name => name === 'cardFace_17' ? atlasPath : '' },
    Laya: { Texture2D() {}, Texture() {}, Loader: loader, loader: { getRes: path => path === atlasPath ? indexedTexture : null } },
  }, document: {},
    game: { getSelfSeatUI: () => ({cardContainer: {cardUis:cards}}) }, settings, scope });
  t.after(() => scope.dispose());
  assert.equal(registry.nativeTexture('cardFace_17'), indexedTexture);
  registry.selectSide('face', 'local-official-card-face.10');
  registry.selectSide('back', 'local-official-card-back.5');assert.match(registry.status,/等待官方/);assert.equal(cards[0].bmpFace.texture,originalFace);
  const face=texture('general face'),back=texture('general back');
  const initialScans = cacheScans;
  for (let i = 0; i < 20; i++) cards[0].SetCardFace();
  assert.equal(cacheScans - initialScans, 1, 'native draws share the missing alias lookup');
  loader.cacheTexture('res/atlas/card/cardFace_10.png?v=2', face);
  await Promise.resolve();
  assert.equal(cards[0].bmpFace.texture,face,'late cache entry bypasses the previous miss and applies independently'); assert.equal(cards[1].bmpFace.texture,originalBack);
  loader.cacheTexture('res/atlas/card/cardBack_5.png', back);
  loader.cacheTexture('res/atlas/card/cardFace_0.png', originalFace);
  loader.cacheTexture('res/atlas/card/cardBack_0.png', originalBack);
  await Promise.resolve();
  assert.equal(cards[0].bmpFace.texture,face);assert.equal(cards[1].bmpFace.texture,back);
  cards[0].SetCardFace();assert.equal(cards[0].bmpFace.texture,face);assert.equal(face.width,93);
  cards[1].theCard.IsEmpty=false;cards[1].SetCardFace();assert.equal(cards[1].bmpFace.texture,face);
  registry.selectSide('face', 'local-official-card-face.0');assert.equal(cards[0].bmpFace.texture,originalFace);
  registry.selectSide('face', 'local-official-card-face.10');registry.select('');assert.equal(cards[0].bmpFace.texture,originalFace);assert.equal(registry.textures.size,0);
  assert.equal(loader.cacheTexture, cacheTexture);
  assert.throws(()=>registry.register({id:'bad.x',name:'bad',native:{face:'https://x',back:'cardBack_0'}},'bad'),/原生/);
});

test('card styles: retired presets stay hidden through the merged package lifecycle', async t => {
  const dom=new JSDOM('',{url:'https://example.test/'}), scope=new ResourceScope(), settings=new Settings(dom.window.localStorage), rows=new Map();
  const registry=new CardStyleRegistry({window:dom.window,document:dom.window.document,game:{},settings,scope});
  const { nativePins, pin } = createFixturePins();
  const manager=new PluginManager({nativePins,journal:new SessionJournal(),settings,store:{async list(){return [...rows.values()];},async put(r){rows.set(r.id,structuredClone(r));}},context:{window:dom.window,document:dom.window.document,cardStyles:registry,ui:{}}});
  t.after(()=>{manager.dispose();scope.dispose();dom.window.close();});manager.registerBuiltin(plugin);await manager.init();
  assert.equal(registry.list().length,6);settings.set('cardStyle','native-cards.general');
  settings.set('cardFaceStyle','card-styles-extra.native-general');
  const release = registry.register({ id: 'card-styles-extra.native-general', name: '官方大将军',
    native: { face: 'cardFace_10', back: 'cardBack_5' } }, 'card-styles-extra');
  assert.deepEqual(registry.selection, { face: '', back: '', scope: 'all' });
  assert.equal(registry.list().length,6);release();await manager.disable('card-styles-extra');assert.equal(registry.list().length,0);
  await manager.enable('card-styles-extra');await manager.reload('card-styles-extra');assert.equal(registry.list().length,6);assert.equal(registry.current,'');
  const bundle=await bundlePlugin('card-styles-extra');assert(bundle.inputs.every(p=>p.startsWith('src/plugins/card-styles-extra/')));
  const packet=pin(await makePluginPackage(bundle));await verifyPackage(packet);await manager.install(packet);assert.equal(registry.list().length,6);
  await manager.rollback('card-styles-extra');assert.equal(registry.list().length,6);await manager.uninstall('card-styles-extra');assert.equal(registry.list().length,0);
});

test('card styles: standalone package, manager lifecycle, persisted selection and stale contexts', async t => {
  const dom=new JSDOM('',{url:'https://example.test/'}),scope=new ResourceScope(),settings=new Settings(dom.window.localStorage);
  const registry=new CardStyleRegistry({window:dom.window,document:dom.window.document,game:{},settings,scope});
  const records=new Map(),contexts=[];
  const { nativePins, pin } = createFixturePins();
  const manager=new PluginManager({nativePins,journal:new SessionJournal(),settings,store:{async list(){return [...records.values()];},async put(r){records.set(r.id,structuredClone(r));}},context:{window:dom.window,document:dom.window.document,cardStyles:registry,ui:{registerPanel(){assert.fail('style pack must not own UI');}}}});
  t.after(()=>{manager.dispose();scope.dispose();dom.window.close();});
  manager.registerBuiltin({...plugin,activate(ctx){contexts.push(ctx);return plugin.activate(ctx);}});
  await manager.init();assert.equal(manager.list().length,1);assert.equal(registry.list().length,6);assert.equal(registry.current,'');
  const stale=contexts[0].cardStyles;stale.select('card-styles-extra.gold');stale.subscribe(()=>{});
  await manager.disable('card-styles-extra');assert.equal(registry.list().length,0);assert.equal(registry.listeners.size,0);assert.equal(registry.current,'card-styles-extra.gold');
  stale.select('');assert.equal(registry.current,'card-styles-extra.gold');stale.subscribe(()=>{});assert.equal(registry.listeners.size,0);
  stale.register({id:'card-styles-extra.stale'});assert.equal(registry.list().length,0);
  await manager.enable('card-styles-extra');await manager.reload('card-styles-extra');assert.equal(registry.list().length,6);
  assert.throws(()=>registry.select('missing'),/尚未启用/);assert.equal(registry.current,'card-styles-extra.gold');
  const bundle=await bundlePlugin('card-styles-extra');assert(bundle.inputs.every(p=>!p.startsWith('src/core/')&&!p.startsWith('src/plugins/cards/')));
  const packet=pin(await makePluginPackage(bundle));await verifyPackage(packet);
  await manager.install(packet);assert.equal(registry.list().length,6);await manager.rollback('card-styles-extra');assert.equal(registry.list().length,6);
  await manager.uninstall('card-styles-extra');assert.equal(registry.list().length,0);
});

test('card styles: invalid data and duplicate IDs cannot partially register',t=>{
  const scope=new ResourceScope(),data=new Map(),settings={get:(k,d)=>data.has(k)?data.get(k):d,set:(k,v)=>data.set(k,v)};
  const registry=new CardStyleRegistry({window:{},document:{},game:{},settings,scope});t.after(()=>scope.dispose());
  assert.throws(()=>registry.register({id:'other.x',name:'x'},'card-styles-extra'),/ID/);
  let style;registerGoldCardStyles({cardStyles:{register:s=>{style=s;}}});
  assert.throws(()=>registry.register({...style,back:{...style.back,base:'url(x)'}},'card-styles-extra'),/颜色/);assert.equal(registry.list().length,0);
  const release=registry.register(style,'card-styles-extra');assert.throws(()=>registry.register(style,'card-styles-extra'),/ID/);
  style.face.base='#ffffff';assert.notEqual(registry.list()[0].face.base,style.face.base);
  release();release();assert.equal(registry.list().length,0);
});

test('independent sides and self hand provenance survive table animations without styling opponents', t => {
  const scope = new ResourceScope(), data = new Map(), settings = {get:(k,d)=>data.has(k)?data.get(k):d,set:(k,v)=>data.set(k,v)};
  const texture = name => ({name,bitmap:{},width:93,height:130});
  const original=texture('original'),face=texture('face'),back=texture('back');
  const make = card => ({theCard:card,isNewCardUI:true,bmpFace:{texture:original},SetCardFace(){this.bmpFace.texture=original;},getCardFaceBaseTexture(){},updateNewCardFace(){}});
  const mine={CardId:12,IsEmpty:false}, other={CardId:13,IsEmpty:false};
  const ownUI=make(mine), otherUI=make(other), hand={cardUis:[ownUI]}, table={cardUis:[otherUI]};
  const scene={_children:[table]}, registry=new CardStyleRegistry({window:{Laya:{Texture(){},Texture2D(){},Loader:{textureMap:{'cardFace_0.png':face,'cardBack_0.png':back}}}},document:{},game:{getScene:()=>scene,getSelfSeatUI:()=>({cardContainer:hand})},settings,scope});
  t.after(()=>scope.dispose());registry.register({id:'test.style',name:'test',native:{face:'cardFace_0',back:'cardBack_0'}},'test');
  registry.selectSide('face','test.style');registry.selectScope('self');
  assert.equal(ownUI.bmpFace.texture,face);assert.equal(otherUI.bmpFace.texture,original);
  hand.cardUis=[]; const played=make({CardId:12,IsEmpty:false});table.cardUis.push(played);registry.refreshNative();assert.equal(played.bmpFace.texture,face);
  played.theCard.IsEmpty=true;played.SetCardFace();assert.equal(played.bmpFace.texture,original,'back remains independently native');
  registry.selectSide('back','test.style');assert.equal(played.bmpFace.texture,back);
  registry.selectScope('all');assert.equal(otherUI.bmpFace.texture,face);
  registry.selectScope('self');assert.equal(otherUI.bmpFace.texture,original);
  registry.selectSide('face','');assert.equal(registry.selection.back,'test.style');
});
