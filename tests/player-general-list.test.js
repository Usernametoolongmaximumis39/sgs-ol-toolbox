import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createPluginNative } from '../src/core/plugin-native.js';
import { previewPortrait } from '../src/plugins/player-info/general-preview-cards.js';
import { createGeneralLists } from '../src/plugins/player-info/general-list.js';

function fixture(t) {
  const scope = new ResourceScope(), bar = { value: 0, max: 520 };
  t.after(() => scope.dispose());
  const view = {
    parent: {}, ownStateFlag: 2, secondFilterFlag: 0, starLvl: 0, scrollValue: 0,
    searchText: '', searchView: { text: '未提交' }, calls: [], counts: 0,
    panel: { vScrollBar: bar, refresh() { bar.max = 380; } },
    onFilterGeneralEvent() { this.ownStateFlag = 1; this.filter(); },
    updatePanelView() { this.scrollValue = 0; },
    updateCollectTxt() { this.counts++; },
    updateModeBox(rows) { this.bought = rows; this.filter(); return 42; },
    filter() {
      const query = this.searchText;
      this.searchText = '';
      if (query === '无结果') return;
      this.calls.push([query, this.ownStateFlag, this.scrollValue]);
      bar.value = this.scrollValue;
      this.updatePanelView();
    },
    setNewGeneralContent() { this.calls.push('new'); bar.value = 0; },
  };
  const makeHandler = (method = view.onFilterGeneralEvent) => ({
    caller: view, method, _id: 7,
    run() { return this.method.call(this.caller); },
    runWith(data) { return this.method.call(this.caller, data); },
  });
  const officer = makeHandler(), weekly = makeHandler(), buy = makeHandler(view.updateModeBox);
  const peer = { ...makeHandler(), caller: { other: true }, method() { return 'untouched'; } };
  const proxy = { _events: {
    ClientOfficerSimpleInfoRep: { caller: { _events: { DATA_UPDATE: [peer, officer] } } },
    ClientSelfbuygeneralRep: { caller: { _events: { FREE_WEEKLY_GENERAL_UPDATE: weekly } } },
    DbsCcMovegoodsRep: { caller: { _events: { SHOP_BUY_HERO: buy } } },
  } };
  const ctx = { scope, game: { getServerProxy: () => proxy } };
  ctx.native = createPluginNative(ctx);
  const dispatcher = { _events: { OPEN_WINDOW: { caller: { WindowInstanceDict: {
    getStringKey: name => name === 'GeneralBigWindow' ? view : null,
  } } } } };
  const sync = createGeneralLists(ctx);
  const original = { run: officer.run, buy: buy.runWith, filter: view.filter, peer: peer.run };
  sync(dispatcher);
  return { scope, sync, dispatcher, view, officer, weekly, buy, peer, bar, original };
}

function openFilter(t) {
  const list = fixture(t);
  const { dispatcher, view, sync } = list;
  const cache = dispatcher._events.OPEN_WINDOW.caller.WindowInstanceDict;
  const popup = { parent: {}, calls: 0, Close() { this.calls++; } };
  const windows = { GeneralBigWindow: view, GeneralFilterWin: popup };
  cache.getStringKey = name => windows[name];
  view.onRefreshFilterGeneral = () => assert.fail('closing the list must not submit a filter');
  dispatcher._events.GENERAL_FILTERWIN_CLOSE = { caller: view, method: view.onRefreshFilterGeneral };
  sync(dispatcher);
  return { ...list, popup, windows };
}

test('list hide or detach closes its filter once even after the native confirm listener is removed', t => {
  for (const change of [{ visible: false }, { parent: null }, { destroyed: true }]) {
    const { view, popup, sync, dispatcher } = openFilter(t);
    delete dispatcher._events.GENERAL_FILTERWIN_CLOSE;
    Object.assign(view, change);
    sync(dispatcher);
    sync(dispatcher);
    assert.equal(popup.calls, 1);
  }
});

test('filter cleanup leaves other owners, replacement windows, closing popups and plugin disposal alone', t => {
  for (const scenario of ['other', 'replaced', 'closing', 'disposed']) {
    const { view, popup, windows, sync, dispatcher, scope } = openFilter(t);
    if (scenario === 'other') dispatcher._events.GENERAL_FILTERWIN_CLOSE.caller = {};
    if (scenario === 'replaced') windows.GeneralFilterWin = { ...popup };
    if (scenario === 'closing') popup.closeing = true;
    if (scenario === 'disposed') scope.dispose();
    else { view.parent = null; sync(dispatcher); }
    assert.equal(popup.calls, 0, scenario);
    assert.equal(windows.GeneralFilterWin.calls, 0, scenario);
  }
});

test('automatic general list refresh preserves only the last completed search and clamps shorter pages', t => {
  const { view, officer, weekly, bar, peer, original } = fixture(t);
  view.searchText = '张'; view.filter();
  view.searchText = '无结果'; view.filter();
  view.starLvl = 3; view.filterList = ['outdated'];
  bar.value = 500;
  officer.run(); weekly.run();
  assert.deepEqual(view.calls, [['张', 2, 0], ['张', 2, 500], ['张', 2, 380]]);
  assert.equal(view.filterList, null);
  assert.equal(view.counts, 2);
  assert.equal(view.searchView.text, '未提交');
  assert.equal(bar.value, 380);
  assert.equal(peer.run, original.peer);
  view.onFilterGeneralEvent();
  officer.run();
  assert.deepEqual(view.calls.at(-1), ['', 1, 0]);
});

test('acquisition keeps the native callback, arguments and return, recommendations keep their position', t => {
  const { view, bar, buy, officer } = fixture(t);
  const items = [{ ID: 2 }];
  bar.value = 172;
  assert.equal(buy.runWith(items), 42);
  assert.equal(view.bought, items);
  assert.deepEqual(view.calls, [['', 2, 172]]);
  view.secondFilterFlag = 11;
  officer.run();
  assert.equal(view.calls.at(-1), 'new');
  assert.equal(bar.value, 172);
});

test('native listener recycling, window detach and plugin disposal restore only owned invocations', t => {
  const { view, scope, officer, sync, dispatcher, original, buy } = fixture(t);
  const wrapper = officer.run;
  sync(dispatcher);
  assert.equal(officer.run, wrapper);
  officer._id++;
  officer.run();
  assert.equal(view.ownStateFlag, 1);
  view.parent = null; sync(dispatcher);
  assert.equal(officer.run, original.run);
  assert.equal(view.filter, original.filter);
  view.parent = {}; sync(dispatcher);
  assert.notEqual(officer.run, original.run);
  const later = officer.run = () => 'later';
  scope.dispose();
  assert.equal(officer.run, later);
  assert.equal(buy.runWith, original.buy);
  assert.equal(view.filter, original.filter);
});

test('unreleased generals use native lamp membership only while grouping, including numeric general manager events', t => {
  const { scope, view, sync, dispatcher } = fixture(t);
  view.parent = null;
  sync(dispatcher);
  const sample = (Id, ExType, GeneralItemType, more) => ({
    Id, ItemName: '将' + Id, ExType, GeneralItemType, GeneralEnable: false, GeneralLampEnable: true,
    IsBanAndShow: () => false, ...more,
  });
  const sp = sample(1, 256, 1), hidden = sample(2, 2 ** 50, 65), banned = sample(3, 256, 1, { IsBanAndShow: () => true });
  const disabled = sample(4, 2 ** 50, 66), mystery = sample(5, 256, 1, { ItemName: '神秘武将' });
  const countryChild = sample(6, 0, 129, { IsContryWar: true, ParentId: 1 });
  const countryGeneral = sample(7, 2 ** 20, 129, { IsContryWar: true });
  const lookup = new Map([hidden, disabled, mystery].map(g => [g.Id, g]));
  const lamps = {
    originData: { GeneralSeries: [{ series: 64, generalList: '2' }] },
    GetGeneralInfosByTwoId(id) { return this.GetLevelTwoLampInfoById(id).ShowGeneralList.map(i => lookup.get(i)).filter(Boolean); },
    GetBigLampTypeByGeneralId() { return 0; },
  };
  const manager = {
    getGeneralListByExType: () => [sp, hidden, banned, mystery, countryChild, countryGeneral], IsBelongShenFenAll: () => true,
    getAllTabGeneralList: () => [], GeneralIsCCXH: () => false,
    matchGeneralBySearchState(rows, g) { rows.push(g); },
  };
  const original = manager.getAllTabGeneralList, big = lamps.GetBigLampTypeByGeneralId;
  const table = {
    abbreviation: { field: [{ Short: 'a', Long: 'id' }, { Short: 'b', Long: 'GeneralEnable' },
      { Short: 'c', Long: 'DianJiangEnable' }] },
    GameCharacters: { character: [{ a: 4, b: '0', c: 'true' }] },
  };
  const ctx = { scope, game: { getServerProxy: () => ({ _events: { 21421: { caller: manager } } }),
    getConfigData: () => table, getClass: name => name === 'NewGenShareWindowBase' ? { prototype: { lampConfiger: lamps } } : null } };
  ctx.native = createPluginNative(ctx);
  Object.assign(view, {
    currentItemList: [], firstFilterFlag: 1, ownStateFlag: 1, parent: {},
    clearPanel() { assert.equal(manager.getAllTabGeneralList, original); assert.equal(lamps.GetBigLampTypeByGeneralId, big); },
    filter() {
      const rows = manager.getAllTabGeneralList('', 1);
      this.parentLamp = lamps.GetBigLampTypeByGeneralId(1);
      if (this.fail) throw Error('interrupted');
      this.clearPanel();
      this.currentItemList = rows.map(generalInfo => ({ generalInfo }));
      this.updatePanelView();
    },
  });
  createGeneralLists(ctx)(dispatcher);
  assert.equal(view.parentLamp, 11);
  assert.deepEqual(view.currentItemList.map(({ generalInfo: g }) => [g.Id, g.GeneralItemType, g.ShowState]),
    [[1, 1, 1], [2, 64, 1], [4, 66, 1]]);
  assert.equal(hidden.GeneralItemType, 65);
  assert.equal(sp.ShowState, undefined);
  view.fail = true;
  assert.throws(() => view.filter(), /interrupted/);
  assert.equal(manager.getAllTabGeneralList, original);
  assert.equal(lamps.GetBigLampTypeByGeneralId, big);
  view.fail = false;
  scope.dispose();
  assert.deepEqual(view.currentItemList, []);
});

test('a late native silhouette never covers loaded art or a recycled or detached card', () => {
  const pending = [];
  const Laya = { loader: { getRes: () => null, load: (name, cb) => pending.push([name, cb]) },
    Handler: { create: (_, cb) => cb }, Loader: { IMAGE: 'image' } };
  const scope = new ResourceScope();
  class General {
    static GeneralDefaultUrlCardWinPC(gender) { return 'default/' + gender; }
    Gender = 2;
    GeneralCardImg = 'portrait';
  }
  const image = { on() {}, off() {}, defalutTex: {} };
  const ui = {
    generalSkin: image, generalInfo: new General(),
    addChild() { assert.fail('portrait should not receive an extra label'); },
    loadSkin(skin) { image.skin = skin || this.generalInfo.GeneralCardImg; image.texture = image.defalutTex; },
  };
  previewPortrait({ window: { Laya } }, scope, { itemUI: ui }, new Map());
  ui.loadSkin();
  assert.equal(pending[0][0], 'default/2');
  const art = image.texture = { url: 'portrait' };
  pending.shift()[1]({ url: 'default/2' });
  assert.equal(image.texture, art);
  ui.loadSkin();
  ui.generalInfo = new General();
  pending.shift()[1]({ url: 'default/2' });
  assert.equal(image.texture, image.defalutTex);
  ui.loadSkin('equipped-skin');
  assert.equal(pending.length, 0);
  ui.loadSkin();
  scope.dispose();
  pending.shift()[1]({ url: 'default/2' });
  assert.equal(image.texture, image.defalutTex);
});

test('enhanced general filter never intercepts showFilterWin and restores onResetFilterGeneral on dispose', t => {
  const { scope, view, sync, dispatcher } = fixture(t);
  let nativeOpened = 0;
  view.showFilterWin = function () { nativeOpened++; };
  view.onResetFilterGeneral = () => {};
  const origShow = view.showFilterWin, origReset = view.onResetFilterGeneral;
  view.parent = null;
  sync(dispatcher);

  const scope2 = new ResourceScope();
  t.after(() => scope2.dispose());
  const ctx2 = {
    scope: scope2,
    game: { getServerProxy: () => ({ _events: {} }) },
    native: createPluginNative({ scope: scope2, game: { getServerProxy: () => ({ _events: {} }) } }),
  };
  view.parent = {};
  const sync2 = createGeneralLists(ctx2, { isEnhancedEnabled: () => true });
  sync2(dispatcher);
  assert.equal(view.showFilterWin, origShow);
  view.showFilterWin();
  assert.equal(nativeOpened, 1);

  scope2.dispose();
  assert.equal(view.showFilterWin, origShow);
  assert.equal(view.onResetFilterGeneral, origReset);
});
