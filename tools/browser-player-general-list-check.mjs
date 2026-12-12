import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const out = 'test-results/general-list';
await mkdir(out, { recursive: true });
const source = await readFile(process.env.SGS_CLIENT_SOURCE || 'test-results/reference/client-static/sgsGame_a.js', 'utf8');
const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: [
  "export { activate } from './src/plugins/player-info/index.js';",
  "export { ResourceScope } from './src/core/resources.js';",
  "export { createPluginNative } from './src/core/plugin-native.js';",
  "export { createNativeTheme } from './src/ui/native-theme.js';",
].join('\n') }, bundle: true, format: 'iife', globalName: 'Check', write: false });

// Exercise the client's own filtering, search, tab/reset and scroll routines
// with offline manager data and lightweight Laya cells instead of game assets.
function method(body, name) {
  const match = new RegExp('(?:^|[};])(' + name + '\\([^()]*\\)\\{)').exec(body);
  assert.ok(match, name);
  const start = match.index + match[0].length - match[1].length;
  let depth = 1, i = start + match[1].length;
  for (; i < body.length && depth; i++) depth += (body[i] === '{') - (body[i] === '}');
  assert.equal(depth, 0);
  return body.slice(start, i);
}
function nativeMethods(name) {
  const type = source.match(new RegExp('this\\.r\\("' + name + '",([\\w$]+)\\)'))[1];
  const start = source.indexOf('class ' + type + ' extends ');
  const body = source.slice(start, source.indexOf('class ', start + 6));
  const events = method(body, 'addEventListener');
  for (const event of ['DATA_UPDATE', 'FREE_WEEKLY_GENERAL_UPDATE', 'SHOP_BUY_HERO']) {
    assert.ok(events.includes('.' + event + ',this,this.' + (event === 'SHOP_BUY_HERO' ? 'updateModeBox' : 'onFilterGeneralEvent')));
  }
  const methods = ['keySearchEvent', 'onRefreshFilterGeneral', 'onResetFilterGeneral', 'onFilterGeneralEvent',
    'updateModeBox', 'clearPanel', 'filter', 'updatePanelView', 'getItemByID'];
  const manager = source.slice(source.indexOf('GeneralfilterByFourInfo(')).split('_generalTopIndex=')[0];
  return {
    listMethods: methods.map(key => method(body, key)).join(','),
    managerMethods: ['GeneralfilterByFourInfo', 'IsInStar', 'isInConuntry', 'IsInQuality', 'IsOwnGeneral', 'IsRankGeneral']
      .map(key => method(manager, key)).join(','),
  };
}
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const results = {};
  for (const name of ['GeneralBigWindow', 'NewGeneralBigWindow']) {
    const page = await browser.newPage({ viewport: { width: 1024, height: 520 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent('<body style="margin:0"></body>');
    const root = process.env.SGS_LAYA_DIR || 'C:/Users/Admin/AppData/Local/Temp/sgsres/game';
    for (const file of ['laya.core.min.js', 'laya.ui.min.js']) await page.addScriptTag({ path: resolve(root, file) });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page.evaluate(({ name, listMethods, managerMethods }) => {
      Laya.init(1024, 520);
      Laya.stage.bgColor = '#191c22';
      class Cell extends Laya.Sprite {
        constructor() { super(); this.size(94, 131); }
        updateGeneralInfo(row) {
          this.GeneralID = row.Id;
          this.graphics.clear();
          this.graphics.drawRect(0, 0, 94, 131, '#34332f', '#97845d', 1);
          this.graphics.fillText(row.title, 47, 38, '16px sans-serif', '#eddab2', 'center');
          this.graphics.fillText(row.star + ' 阶', 47, 73, '14px sans-serif', '#c6b99b', 'center');
        }
        Clear() { this.graphics.clear(); }
        RefreshNo1Data() {}
        RefreshItem() {}
      }
      const rows = Array.from({ length: 120 }, (_, i) => ({
        Id: i + 1, ItemID: i + 1, title: (i < 81 ? '张' : '孙') + ' · ' + (i + 1), star: 3,
        Country: 2, Quality: 1, ExType: 1, IsBanAndShow: () => false,
      }));
      const officer = new Laya.EventDispatcher(), generals = new Laya.EventDispatcher(), goods = new Laya.EventDispatcher();
      const list = query => rows.filter(item => !query || item.title.includes(query));
      Object.assign(generals, {
        getGeneralListByGameMode: (mode, tab, query) => list(query),
        conuntryFilterInfo: [1, 2], qualityFilterInfo: [1], countryFilter: [], qualityFilter: [], startFilter: [], skillFilter: [],
        IsInSex: () => true, isInSkillTag: () => true,
        getOwnGeneral: id => ({ CanUse: true, Star: rows[id - 1].star, No1RankData: { Rank: 1 } }),
        SendGeneralObtainListReq() {},
      });
      const view = new Laya.Sprite(), panel = new Laya.Panel(), tab = new Laya.EventDispatcher();
      tab.SelectedValue = 0; tab.width = 60; tab.visible = true;
      panel.vScrollBarSkin = ''; panel.size(940, 430); panel.y = 60; panel.UpdateDrawContent = () => panel.refresh();
      view.addChild(panel); Laya.stage.addChild(view);
      // The fixture binds identifiers from the project's fixed client-static reference.
      const bindings = {
        uhi: { I: () => generals }, rJ: { ALL: 0, COMMON: 1, NEW: 11 }, Zri: { NORMAL: 1, GUOZHANFULL: 999 },
        hJ: { FIGURE: 1, COUNTRYWAR: 2, HAPPY: 4 }, N8t: { LongValueAnd: () => false }, jv: { General_INVIADE: 0 },
        Rm: { I: () => ({ GetBigLampTypeByGeneralId: () => 0 }) }, vzt: Cell,
      };
      const bind = methods => new Function(...Object.keys(bindings), 'return ({' + methods + '})')(...Object.values(bindings));
      Object.assign(generals, bind(managerMethods));
      const native = bind(listMethods);
      Object.assign(view, native, {
        name, panel, tabGroup: tab, tabGroupBg: {}, contentSprite: { width: 1040 }, currentItemList: [],
        lampItems: [], lampItemsNow: [], searchView: { text: '' }, searchText: '', firstFilterFlag: 1, secondFilterFlag: 0,
        pointTabIndex: -1, comboBoxIndex: 1, scrollValue: 0, ownStateFlag: 1, starLvl: 0, itemL: 0, itemR: 0,
        ITEMW: 94, ITEMH: 131, gapX: 24, gapY: 15, ITEM_SCALE: 1,
        filterbtn: { InitSkin(key) { this.skin = key; } }, fetchTabGeneralList: list,
        showMapSwich() {}, showMap() {}, createRightTab() {}, setNewGeneralContent() {}, showOwnStatue() {},
        ...(name === 'GeneralBigWindow' ? { updateCollectTxt() {} } : { updateGuanJieUI() {} }),
      });
      const dispatcher = new Laya.EventDispatcher(), proxy = new Laya.EventDispatcher();
      dispatcher.on('OPEN_WINDOW', { WindowInstanceDict: { getStringKey: key => key === name ? view : null } }, () => {});
      for (const [packet, owner, event] of [['ClientOfficerSimpleInfoRep', officer, 'DATA_UPDATE'],
        ['ClientSelfbuygeneralRep', generals, 'FREE_WEEKLY_GENERAL_UPDATE'], ['DbsCcMovegoodsRep', goods, 'SHOP_BUY_HERO']]) {
        proxy.on(packet, owner, () => {});
        owner.on(event, view, owner === goods ? view.updateModeBox : view.onFilterGeneralEvent);
      }
      tab.on('TAP_CLICKED', view, view.onFilterGeneralEvent);
      const scope = new Check.ResourceScope(), ctx = { window, document, scope, subscribe() {}, game: {
        getServerProxy: () => proxy, getDispatcher: () => dispatcher, getSelf: () => ({ ClientId: 123 }),
        isInGame: () => false, getClass: () => null, getSeatUIs: () => [],
      } };
      ctx.native = Check.createPluginNative(ctx);
      ctx.ui = { nativeTheme: Check.createNativeTheme(ctx), registerPanel() {} };
      const apply = () => {
        view.onRefreshFilterGeneral([true, false], [false, true], [true], [false, false, false, true], [true, false], [true], [false]);
        view.searchView.text = '张'; view.keySearchEvent();
        panel.vScrollBar.value = 358;
      };
      const state = () => ({
        ids: view.currentItemList.map(cell => cell.GeneralID), offset: panel.vScrollBar.value,
        filters: [view.sexFilter, view.countryFilter, view.qualityFilter, view.starLvFilter, view.ownStateFlag, view.rankFilter, view.recentFilter],
        badge: view.filterbtn.skin, text: view.searchView.text,
      });
      const heading = new Laya.Text();
      heading.font = 'Microsoft YaHei'; heading.fontSize = 19; heading.color = '#eddab2'; heading.pos(36, 18);
      Laya.stage.addChild(heading);
      window.testList = { view, officer, generals, goods, scope, tab, rows, state, apply, start: () => Check.activate(ctx),
        label() { heading.text = '武将列表    /    本地演练         搜索「' + view.searchView.text + '」     三阶      ' + view.currentItemList.length + ' 位'; } };
      apply();
      officer.event('DATA_UPDATE');
    }, { name, ...nativeMethods(name) });
    const baseline = await page.evaluate(() => testList.state());
    assert.equal(baseline.offset, 0);
    assert.equal(baseline.ids.length, 120);
    const before = await page.evaluate(() => {
      testList.start(); testList.apply(); testList.label(); return testList.state();
    });
    assert.equal(before.ids.length, 81);
    assert.equal(before.offset, 358);
    await page.screenshot({ path: resolve(out, name + '-before.png') });
    const after = await page.evaluate(() => {
      testList.rows[24].star = 4;
      testList.officer.event('DATA_UPDATE');
      testList.label();
      return testList.state();
    });
    assert.deepEqual(after, { ...before, ids: before.ids.filter(id => id !== 25) });
    await page.screenshot({ path: resolve(out, name + '-after.png') });
    const again = await page.evaluate(() => {
      testList.rows[25].star = 4;
      testList.goods.event('SHOP_BUY_HERO', [[{ ID: 26 }]]);
      testList.generals.event('FREE_WEEKLY_GENERAL_UPDATE');
      testList.officer.event('DATA_UPDATE');
      return testList.state();
    });
    assert.deepEqual(again, { ...after, ids: after.ids.filter(id => id !== 26) });
    const lastPage = await page.evaluate(() => {
      const { view, rows, officer, state } = testList;
      view.panel.vScrollBar.value = view.panel.vScrollBar.max;
      const previous = state().offset;
      for (const row of rows.slice(65)) row.star = 4;
      officer.event('DATA_UPDATE');
      return { previous, offset: state().offset, max: view.panel.vScrollBar.max };
    });
    assert.ok(lastPage.previous > lastPage.max && lastPage.max > 0);
    assert.equal(lastPage.offset, lastPage.max);
    const manual = await page.evaluate(() => {
      const { view, state, tab, apply, scope, officer } = testList;
      view.onResetFilterGeneral(); const reset = state();
      apply(); tab.SelectedValue = 8; tab.event('TAP_CLICKED', 8); const changed = state();
      apply(); scope.dispose(); officer.event('DATA_UPDATE');
      return [reset, changed, state()];
    });
    for (const item of manual) {
      assert.equal(item.ids.length, 120); assert.equal(item.offset, 0); assert.equal(item.filters[4], 1);
      assert.equal(item.badge, 'general_filter_btn_normal');
    }
    assert.deepEqual(errors, []);
    results[name] = { baseline, before, after, again, lastPage, manual };
    await page.close();
  }
  await writeFile(resolve(out, 'browser.json'), JSON.stringify(results, null, 2));
  console.log('Both native general lists kept filters, submitted search and scroll after repeated updates. Reset, tab change and disposal passed.');
} finally {
  await browser.close();
}
