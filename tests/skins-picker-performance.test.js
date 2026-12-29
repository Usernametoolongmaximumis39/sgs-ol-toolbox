import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { enhanceSkinWindow } from '../src/plugins/skins/native.js';
import { createMatchSkinSelector } from '../src/plugins/skins/match-selector.js';

class Sprite {
  visible = true;
  children = [];
  graphics = { clear() {}, drawLine() {}, drawLines() {}, drawCircle() {}, drawRect() {} };
  addChild(child) { this.children.push(child); child.parent = this; return child; }
  size(width, height) { Object.assign(this, { width, height }); }
  pos(x, y) { Object.assign(this, { x, y }); }
  on(type, caller, fn) { this[type] = fn.bind(caller); }
  off() {}
  destroy() { this.destroyed = true; }
}

// Count work done by the real window hooks, excluding the native card renderer.
function picker(t, generalCount = 500) {
  const groups = Array.from({ length: generalCount }, (_, index) => {
    const generalID = index + 1;
    const rows = [{ isGeneral: true, generalID }];
    for (let n = 1; n <= 10; n++) {
      rows.push({ isGeneral: false, generalID, skinBaseVo: {
        generalID, skinID: generalID * 100 + n, skinname: '测试皮肤' + n,
        skinlevel1() { work.quality++; return n % 5; }, canUpdateDynamic: () => false,
      } });
    }
    return rows;
  });
  const work = {}, shown = [], scope = new ResourceScope();
  const reset = () => Object.assign(work, { quality: 0, inventory: 0, search: 0, layout: 0 });
  reset();
  const gsm = {
    owned: new Set(),
    GetSkinListBySkinID(id) {
      work.inventory++;
      return this.owned.has(id) ? [{ Count: 1, IsForever: true, IsUpgrade: 0 }] : [];
    },
    GetNewSkinNumInCountry: () => 0,
  };
  const goods = { selfBagFinished: true, GetGoodsListByType: () => [] };
  const game = { getSelf: () => ({ ClientId: 1 }), getClass: key => key === 'GeneralSkinManager' ? gsm : goods };
  const window = Object.assign(new EventTarget(), { Laya: { Sprite, Text: Sprite, stage: new Sprite() } });
  const ctx = { scope, game, window, settings: { get: (key, fallback) => key === 'nativeGroup' ? 'quality' : fallback, set() {} } };
  let paints = 0;
  ctx.backgrounds = { isInstalled() { paints++; return false; } };
  const owner = Object.assign(new Sprite(), {
    gsm, skinPanel: Object.assign(new Sprite(), { UpdateDrawContent() {} }), ownRadioBtn: {}, typeRadioBtn: {},
    tabGroup: { SelectedValue: 1, GetButtonByValue() {} },
    searchView: Object.assign(new Sprite(), { SetActualSize() { work.layout++; } }),
    allSkinShows: { forEach(fn) { groups.forEach((rows, i) => fn(i + 1, rows)); } },
    formData() { this.showGeneralSkinNew(); },
    showGeneralSkinNew() { shown.length = 0; this.allSkinShows.forEach((_, rows) => shown.push(...rows)); },
    onClearPanelItems() { shown.length = 0; },
    onCreateGeneralSkinPanelItem(x, y, rows) { shown.push(...rows); },
    checkSearchGeneral(id, query) { work.search++; return '武将' + id === query; },
    selectGenerals() {}, clearLineBackItem() {}, ShowNewView() {}, changeView() {},
    onSearchChange() {}, refreshNewSkinEntryState() {},
  });
  const view = enhanceSkinWindow(ctx, owner);
  t.after(() => { view.dispose(); assert.deepEqual(scope.dispose(), []); });
  function refresh(overrides) {
    Object.assign(view.state, overrides);
    reset();
    view.refresh(false);
  }
  return { work, shown, refresh, gsm, groups, owner, paints: () => paints };
}

test('quality and general searches query inventory only for candidate skins', t => {
  const { work, shown, refresh } = picker(t);
  const initial = { ...work };
  assert.equal(shown.length, 1000);
  refresh({ quality: 3, query: ' 武将8 ' });
  const searched = { ...work };
  assert.deepEqual(shown.map(row => row.skinBaseVo.skinID), [803, 808]);
  if (process.env.SGS_SKIN_PICKER_BENCH) {
    for (const query of ['', '武将8']) {
      const samples = [];
      for (let i = 0; i < 18; i++) {
        const start = performance.now();
        refresh({ query });
        if (i >= 3) samples.push(performance.now() - start);
      }
      t.diagnostic(JSON.stringify({ query, ...work, medianMs: samples.sort((a, b) => a - b)[7] }));
    }
  }
  assert.deepEqual(initial, { quality: 5000, inventory: 1000, search: 0, layout: 1 });
  assert.deepEqual(searched, { quality: 5000, inventory: 2, search: 500, layout: 1 });
});

test('fresh searches preserve inventory changes, country headers and local variants', t => {
  const { work, shown, refresh, gsm, groups } = picker(t, 2);
  const ids = () => shown.map(row => row.skinBaseVo?.skinID);
  refresh({ ownership: 'owned', query: '武将1' });
  assert.deepEqual(ids(), []);
  gsm.owned.add(105);
  refresh({});
  assert.deepEqual(ids(), [105]);
  refresh({ group: 'country', query: '', ownership: 'all' });
  assert.equal(shown.filter(row => row.isGeneral).length, 2);
  groups[0][1].skinBaseVo.painter = 'Alpha';
  refresh({ query: 'alpha' });
  assert.deepEqual(ids(), [101]);
  Object.assign(groups[1][2].skinBaseVo, { skinID: 74002, generalID: 740 });
  refresh({ group: 'quality', quality: 2, query: '未和谐' });
  assert.deepEqual(ids(), [900074002]);
  assert.equal(work.inventory, 0);
});

test('clicks redraw the active controls once and leave closed popups alone', t => {
  const { owner, paints } = picker(t, 1);
  const controls = owner.children.find(node => node.name === 'sgs-toolbox-skin-controls');
  const filter = controls.children.find(node => node.name === 'skin-filter');
  const popup = controls.children.find(node => node.trigger === filter);
  const marker = popup.children.find(node => node.name === 'skin-preset-favorites').children[1];
  let draws = 0;
  marker.graphics.clear = () => draws++;
  const before = paints();
  controls.children.find(node => node.name === 'skin-owned').click();
  assert.equal(paints() - before, 1);
  assert.equal(draws, 0);
  filter.click();
  assert.equal(popup.visible, true);
  assert.equal(draws, 1);
});

test('match selector skips stage scans on cache misses but retains legacy discovery', t => {
  const scope = new ResourceScope(), scene = {}, dispatcher = {};
  t.after(() => assert.deepEqual(scope.dispose(), []));
  let reads = 0;
  const children = Array.from({ length: 1499 }, () => ({ get _children() { reads++; return []; } }));
  const stage = { get _children() { reads++; return children; } };
  const dict = { getStringKey: () => null };
  dispatcher._events = { OPEN_WINDOW: { caller: { WindowInstanceDict: dict } } };
  const ctx = {
    scope, settings: { get: (_, fallback) => fallback }, ui: { nativeTheme: { surface() {} } },
    window: Object.assign(new EventTarget(), { Laya: { stage, Sprite, Text: Sprite } }),
    game: { getScene: () => scene, isInGame: () => true, getDispatcher: () => dispatcher },
  };
  const check = createMatchSkinSelector(ctx, {});
  for (let i = 1; i < 60; i++) check();
  assert.equal(reads, 0);
  dict.getStringKey = () => { throw new Error('missing client feature'); };
  check();
  assert.equal(reads, 1500);
  delete dispatcher._events;
  check();
  assert.equal(reads, 3000);
});
