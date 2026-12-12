import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createPluginNative } from '../src/core/plugin-native.js';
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
