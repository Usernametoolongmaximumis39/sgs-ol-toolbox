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
  "export { mountPluginUI } from './src/ui/plugin-ui.js';",
  "export { BLACK_GOLD } from './src/core/themes.js';",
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
    previewMethods: ['getGeneralListByGameMode', 'getAllTabGeneralList', 'getGeneralListByExType',
      'matchGeneralBySearchState', 'checkModeOne', 'checkModeTwo', 'IsBelongShenFenAll', 'GetGeneralInfosByTwoId']
      .map(key => method(source, key)).join(','),
    iconMethod: method(source.slice(source.indexOf('class vzt extends ')), 'loadIcon'),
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
    await page.evaluate(({ name, listMethods, managerMethods, previewMethods, iconMethod }) => {
      Laya.init(1024, 520);
      Laya.stage.bgColor = '#191c22';
      class Cell extends Laya.Sprite {
        constructor() { super(); this.size(94, 131); }
        updateGeneralInfo(row) {
          this.generalInfo = row;
          this.GeneralID = row.Id;
          this.graphics.clear();
          this.graphics.drawRect(0, 0, 94, 131, '#34332f', '#97845d', 1);
          this.graphics.fillText(row.title, 47, 38, '16px sans-serif', '#eddab2', 'center');
          this.graphics.fillText(row.star + ' 阶', 47, 73, '14px sans-serif', '#c6b99b', 'center');
          if (this.loadIcon) this.loadIcon();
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
      view.size(920, 444); view.pos(52, 56);
      view.graphics.drawRect(0, 0, 920, 444, '#24201b', '#756345', 1);
      tab.SelectedValue = 0; tab.width = 60; tab.visible = true;
      panel.vScrollBarSkin = ''; panel.size(880, 360); panel.pos(20, 56); panel.UpdateDrawContent = () => panel.refresh();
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
      const filterbtn = new Laya.Sprite();
      filterbtn.InitSkin = function (key) { this.skin = key; };
      Object.assign(view, native, {
        name, panel, tabGroup: tab, tabGroupBg: {}, contentSprite: { width: 920, height: 444 }, currentItemList: [],
        lampItems: [], lampItemsNow: [], searchView: { text: '' }, searchText: '', firstFilterFlag: 1, secondFilterFlag: 0,
        pointTabIndex: -1, comboBoxIndex: 1, scrollValue: 0, ownStateFlag: 1, starLvl: 0, itemL: 0, itemR: 0,
        ITEMW: 94, ITEMH: 131, gapX: 24, gapY: 15, ITEM_SCALE: 1,
        filterbtn, fetchTabGeneralList: list, nativeFilterWinOpens: 0,
        showFilterWin() { this.nativeFilterWinOpens++; },
        showMapSwich() {}, showMap() {}, createRightTab() {}, setNewGeneralContent() {}, showOwnStatue() {},
        ...(name === 'GeneralBigWindow' ? { updateCollectTxt() {} } : { updateGuanJieUI() {} }),
      });
      // Bind filterbtn click BEFORE plugin activates (exact live-game initUI order!)
      filterbtn.on(Laya.Event.CLICK, view, view.showFilterWin);
      const dispatcher = new Laya.EventDispatcher(), proxy = new Laya.EventDispatcher();
      let filterPopup;
      dispatcher.on('OPEN_WINDOW', { WindowInstanceDict: { getStringKey: key => key === name ? view :
        key === 'GeneralFilterWin' ? filterPopup : null } }, () => {});
      for (const [packet, owner, event] of [['ClientOfficerSimpleInfoRep', officer, 'DATA_UPDATE'],
        ['ClientSelfbuygeneralRep', generals, 'FREE_WEEKLY_GENERAL_UPDATE'], ['DbsCcMovegoodsRep', goods, 'SHOP_BUY_HERO']]) {
        proxy.on(packet, owner, () => {});
        owner.on(event, view, owner === goods ? view.updateModeBox : view.onFilterGeneralEvent);
      }
      tab.on('TAP_CLICKED', view, view.onFilterGeneralEvent);
      const scope = new Check.ResourceScope();
      const themeListeners = new Set();
      const themes = {
        current: Check.BLACK_GOLD,
        set(next) { this.current = next; for (const fn of themeListeners) fn(next); },
        subscribe(fn) { themeListeners.add(fn); return () => themeListeners.delete(fn); },
      };
      const ctx = { window, document, scope, themes, subscribe() {}, game: {
        getServerProxy: () => proxy, getDispatcher: () => dispatcher, getSelf: () => ({ ClientId: 123 }),
        isInGame: () => false, getClass: () => null, getSeatUIs: () => [],
      } };
      ctx.native = Check.createPluginNative(ctx);
      ctx.ui = { ...Check.mountPluginUI(ctx, () => ctx), nativeTheme: Check.createNativeTheme(ctx), registerPanel() {} };
      window.testThemes = themes;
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
      heading.font = 'Microsoft YaHei'; heading.fontSize = 18; heading.color = '#eddab2'; heading.pos(36, 14);
      Laya.stage.addChild(heading);
      // Simulated top game bar ("邮件 / 退出") to prove our UI never overlaps outside view
      const topBar = new Laya.Text();
      topBar.text = '邮件   退出'; topBar.font = 'Microsoft YaHei'; topBar.fontSize = 14; topBar.color = '#d8caa6';
      topBar.pos(910, 14); Laya.stage.addChild(topBar);
      window.testList = { view, officer, generals, goods, scope, tab, rows, state, apply, start: () => Check.activate(ctx),
        preview() {
          const mask = n => ({ valueOf: () => n, equals: other => Number(other) === n });
          const types = { NORMAL: mask(1), SHIJI: mask(2 ** 50), GUOZHANFULL: mask(2 ** 20),
            SHENFENFULL: mask(1 + 2 ** 50), SHENHUAZAILIN: mask(8), YIN: mask(16), LEI: mask(32) };
          const sample = (Id, title, ExType, GeneralItemType, enabled, more = {}) => ({
            Id, ItemID: Id, title, ItemName: title, ExType, GeneralItemType, star: 1, Country: 2, Quality: 1,
            ParentId: 0, GeneralEnable: enabled, GeneralLampEnable: true, GeneralEnableTest: !enabled,
            IsBanAndShow: () => false, IsHaveSpecifyName: () => title.startsWith('谋'), ...more,
          });
          const items = [
            sample(1, '标准甲', types.NORMAL, 0, true), sample(2, '标准乙', types.NORMAL, 0, false),
            sample(3, '谋甲', types.SHIJI, 64, true), sample(4, '谋乙', types.SHIJI, 64, false),
            sample(5, '谋丙', types.SHIJI, 66, true, { GeneralLampEnable: false }),
            sample(6, '谋丁', types.SHIJI, 66, false, { GeneralEnableTest: false }),
            sample(7, '国战公孙瓒', 0, 129, false, { IsContryWar: true, ParentId: 10, ItemName: '公孙瓒' }),
            sample(8, '子将', types.SHIJI, 66, false, { ParentId: 4 }),
            sample(9, '羊徽瑜', types.SHIJI, 66, false, { TrueSpecifyName: '乐' }),
          ];
          const series = [{ series: 54, generalList: '1,2', ShowGeneralList: [1] },
            { series: 64, generalList: '3', ShowGeneralList: [3] }, { series: 66, generalList: '5', ShowGeneralList: [] }];
          const lamps = { originData: { GeneralSeries: series }, GetLevelTwoByOneId: () => [54],
            GetLevelTwoLampInfoById: id => series.find(s => s.series === Number(id)), GetBigLampTypeByGeneralId: () => 0 };
          const dict = { GeneralInfoDict: { datum: items, forEach: fn => items.forEach(g => fn(g.Id, g)) },
            GetGeneralInfo: id => items.find(g => g.Id === id),
            SearchByKey: text => text.startsWith('谋') ? 2 : 0, GetSearchSliceKey: text => text.slice(1) };
          class Header extends Laya.Sprite {
            constructor(type, id) {
              super(); this.size(940, 34); this.id = Number(id);
              if (id >= 87) {
                this.smallLampId = id; this.decorateBg = {}; this.lbOffPnt = { visible: true };
              } else this.graphics.fillText('将灯 ' + id, 8, 4, '17px sans-serif', '#ebce8c', 'left');
              if (id === 54 && lamps.GetLevelTwoLampInfoById(id).ShowGeneralList.length !== 1) throw Error('点灯进度受影响');
            }
            AlignLbOffPnt() {}
          }
          // The native method selects the mark asset. Substitute a text sprite for the offline texture.
          class Mark extends Laya.Text {
            constructor(asset) {
              super(); this.asset = asset; this.text = '即将上线'; this.fontSize = 15; this.color = '#ebce8c';
            }
            posInteger(x, y) { this.pos(x - 3, y + 16); }
          }
          Object.assign(bindings, { uMt: { I: () => dict, SERCHKEY_SHEN: 1 }, NU: { BIAOZHUN: 1 },
            Pzt: Header, z_: Mark, zOt: { GetRes: name => name }, _ri: { I: () => ({ NewGetGIds: [] }) } });
          Object.assign(bindings.uhi, { IsMatchGeneralClassNamePinYin: () => false });
          generals.isNewGenaral = () => false;
          Object.assign(bindings.Zri, types);
          Object.assign(bindings.jv, { General_ALL: 1, General_HAD_OPEN: 2, General_NO_OPEN: 3 });
          bindings.N8t.LongValueAnd = (a, b) => Number(BigInt(Number(a || 0)) & BigInt(Number(b || 0)));
          bindings.Rm.I = () => lamps;
          const nativePreview = bind(previewMethods);
          lamps.GetGeneralInfosByTwoId = nativePreview.GetGeneralInfosByTwoId;
          Object.assign(generals, nativePreview, { HasGeneral: id => id === 1, CanUseGeneral: id => id === 1 });
          const icon = bind(iconMethod).loadIcon;
          Object.assign(Cell.prototype, {
            showIcon() { this.loadIcon(); },
            loadIcon() { this.drawed = true; this.markSprite = { addDrawChild: node => this.addChild(node) }; icon.call(this); },
            updateGeneralItem() {}, hideAllMark() { if (this.comeSoonMark) this.comeSoonMark.visible = false; },
            syncObtainMark() {}, updateOpenOrCloseState() {},
          });
          const update = Cell.prototype.updateGeneralInfo;
          Cell.prototype.updateGeneralInfo = function(row) {
            this.generalData = { IsForever: Boolean(row.ParentId) };
            if (row.GeneralCardImg && !this.itemUI) {
              const ui = this.itemUI = new Laya.Sprite(); this.addChild(ui); ui.size(94, 131);
              ui.generalSkin = new Laya.EventDispatcher();
              ui.loadSkin = function() {
                this.calls = (this.calls || 0) + 1;
                this.generalSkin.skin = this.generalInfo.GeneralCardImg;
                this.generalSkin.texture = this.generalSkin.defalutTex = {};
              };
              ui.onLoadSkinError = function() { this.generalSkin.skin = 'silhouette'; };
            }
            if (this.itemUI) this.itemUI.generalInfo = row;
            update.call(this, row);
          };
          Object.assign(view, bind(listMethods), { comboBoxType: { 1: types.SHENFENFULL, 2: types.GUOZHANFULL },
            fetchTabGeneralList: (text, own) => view.firstFilterFlag === 1 && view.secondFilterFlag === 0 ?
              generals.getAllTabGeneralList(text, own) :
              generals.getGeneralListByGameMode(view.comboBoxType[view.firstFilterFlag], view.secondFilterFlag, text, own),
            checkLampLight() {}, gapTtl: 8, searchText: '', ownStateFlag: 1, firstFilterFlag: 1, secondFilterFlag: 0,
            starLvFilter: [], countryFilter: [], sexFilter: [], qualityFilter: [], rankFilter: [], recentFilter: [] });
          const table = { GameCharacters: { character: [{ id: 6, GeneralEnable: '0', DianJiangEnable: 'true' },
            { id: 7, GeneralEnable: '2', exType: 0, DianJiangEnable: 'true' }] } };
          ctx.game.getConfigData = name => name === 'character' ? table : null;
          ctx.game.getClass = key => key === 'NewGenShareWindowBase' ? { prototype: { lampConfiger: lamps } } : null;
          ctx.scope = new Check.ResourceScope();
          ctx.ui = { ...Check.mountPluginUI(ctx, () => ctx), nativeTheme: Check.createNativeTheme(ctx), registerPanel() {} };
          // Enrich sample items for enhanced filter verification
          items[0].Country = 1; items[0].Quality = 2; items[0].Gender = 1; items[0].Hp = 4; items[0].officerPoint = 120; items[0].GeneralSkillTechType = 1 | 2; items[0].skillNames = ['奸雄'];
          items[1].Country = 2; items[1].Quality = 3; items[1].Gender = 1; items[1].Hp = 3; items[1].officerPoint = 260; items[1].GeneralSkillTechType = 8; items[1].skillNames = ['观星'];
          items[2].Country = 3; items[2].SecondCountry = 2; items[2].Quality = 4; items[2].Gender = 2; items[2].Hp = 3; items[2].officerPoint = 320; items[2].GeneralSkillTechType = 4 | 16; items[2].skillNames = ['枭姬'];
          items[3].Country = 5; items[3].Quality = 5; items[3].Gender = 1; items[3].Hp = 5; items[3].officerPoint = 500; items[3].GeneralSkillTechType = 1; items[3].skillNames = ['武神'];
          items[4].Country = 6; items[4].Quality = 3; items[4].Gender = 1; items[4].Hp = 4; items[4].officerPoint = 200; items[4].GeneralSkillTechType = 16; items[4].skillNames = ['鬼才'];
          items[5].Country = 4; items[5].Quality = 1; items[5].Gender = 2; items[5].Hp = 3; items[5].officerPoint = 80; items[5].GeneralSkillTechType = 2; items[5].skillNames = ['闭月'];
          generals.getOwnGeneral = id => id === 1 ? { CanUse: true, IsForever: true, Star: 3, IsMaxStar: false }
            : id === 3 ? { CanUse: true, IsForever: true, Star: 5, IsMaxStar: true, hasGuoRank: true, No1RankData: { Rank: 1 } }
            : { CanUse: false, IsForever: false, Star: 0, IsMaxStar: false };
          view.filter();
          Check.activate(ctx);
          const cells = () => view.currentItemList.map(c => [c.GeneralID, c.comeSoonMark?.visible ? c.comeSoonMark.asset : null]);
          const draw = (flag, mode = 1, query = '', own = 1) => {
            view.firstFilterFlag = mode; view.comboBoxIndex = mode; view.secondFilterFlag = flag;
            view.searchText = query; view.ownStateFlag = own; view.filter();
            return cells();
          };
          const initial = cells(), standard = draw(types.NORMAL), country = draw(0, 2);
          if (!view.currentItemList[0]?.generalData?.IsForever) throw Error('国战继承状态丢失');
          this.searchGongsun = mode => {
            items.push(sample(10, '公孙瓒', types.NORMAL, 54, true),
              sample(11, '界公孙瓒', types.SHIJI, 64, true, { ItemName: '公孙瓒' }),
              sample(12, '谋公孙瓒', types.SHIJI, 66, true, { ItemName: '公孙瓒' }));
            heading.text = name + '   /   本地演练    ·    ' + (mode === 2 ? '国战' : '全部') + '    搜索「公孙瓒」';
            try { return draw(0, mode, '公孙瓒'); }
            finally { items.splice(-3); }
          };
          this.backToSeries = () => {
            heading.text = name + '   /   本地演练    ·    武将列表';
            draw(types.SHIJI);
          };
          const search = draw(0, 1, '谋乙');
          const owned = draw(0, 1, '', 2), grouped = draw(types.SHIJI);
          const groups = view.lampItemsNow.map(h => [h.id, view.currentItemList.filter(c => c.y > h.y &&
            !view.lampItemsNow.some(other => other.y > h.y && other.y < c.y)).map(c => c.GeneralID)]);
          heading.text = name + '   /   本地演练    ·    武将列表';
          this.openFilter = () => {
            class NativeButton extends Laya.Sprite {
              InitSkin(skin) { this.skin = skin; }
              set label(text) { this.caption = text; this.SetFilterStyle(); }
              get label() { return this.caption; }
              set labelColors(value) { this.color = value.split(',')[0]; this.SetFilterStyle(); }
              SetFilterStyle() {
                this.graphics.clear();
                if (this.skin === 'EmptyImg') {
                  this.graphics.fillText(this.label, this.width / 2, 6, this.labelSize + 'px SimSun', this.color || '#c3ae86', 'center');
                  return;
                }
                this.graphics.drawRect(0, 0, this.width, this.height, this.skin.includes('style1') ? '#73291e' : '#4f4234', '#ab8353', 1);
                this.graphics.fillText(this.label, this.width / 2, 5, '13px sans-serif', '#ffe4b2', 'center');
              }
            }
            const popup = filterPopup = new Laya.Sprite();
            popup.closeCalls = 0;
            popup.Close = () => { popup.closeCalls++; popup.removeSelf(); };
            popup.pos(290, 95); popup.size(435, 312); Laya.stage.addChild(popup);
            const bg = popup.windowBg = new Laya.Sprite();
            const repaintBg = () => {
              bg.graphics.clear();
              bg.graphics.drawRect(0, 0, bg.width, bg.height, '#2a241e', '#8b7251', 1);
            };
            bg.size = function (w, h) { Laya.Sprite.prototype.size.call(this, w, h); repaintBg(); return this; };
            bg.size(435, 312);
            popup.addChild(bg);
            const titleTex = popup.titleTex = new Laya.Text();
            titleTex.text = '武将筛选'; titleTex.font = 'Microsoft YaHei'; titleTex.fontSize = 17; titleTex.color = '#ffe4b2';
            titleTex.width = 80; titleTex.align = 'center'; titleTex.y = 9;
            popup.addChild(titleTex);
            popup.layoutTitleTex = () => { titleTex.x = (popup.width - titleTex.width) >> 1; };
            popup.layoutTitleTex();
            const closeBtn = popup.closeBtn = new Laya.Text();
            closeBtn.text = '×'; closeBtn.fontSize = 18; closeBtn.color = '#d9cb98';
            closeBtn.pos(408, 8); popup.addChild(closeBtn);
            const host = popup.contentSprite = new Laya.Sprite();
            host.size(435, 312);
            // Mirror real SGSOL j_ container: addDrawChild stores z_ in textureList and UU in drawContaniers!
            host.textureList = [];
            host.drawContaniers = [];
            popup.addChild(host);
            // Helper to render non-_children draw nodes cleanly on canvas for accurate screenshots
            const drawLayer = new Laya.Sprite();
            drawLayer.mouseEnabled = false;
            host.addChild(drawLayer);
            const repaintDrawLayer = () => {
              drawLayer.graphics.clear();
              for (const t of host.textureList) {
                if (t._kind === 'card') {
                  drawLayer.graphics.drawRect(t.x, t.y, t.width, t.height, '#201c17', '#584a36', 1);
                  drawLayer.graphics.fillText(t._title, t.x + 28, t.y + 24, '12px SimSun', '#AA8253', 'center');
                } else if (t._kind === 'line') {
                  drawLayer.graphics.drawRect(t.x, t.y, t.width, t.height, '#6a5940');
                }
              }
              for (const c of host.drawContaniers) {
                drawLayer.graphics.fillText((c.selected ? '☑ ' : '☐ ') + c.label, c.x, c.y + 2, '12px SimSun', '#d9cb98', 'left');
              }
            };
            host.invalidateSort = repaintDrawLayer;
            const makeDrawNode = (props) => {
              const n = Object.assign(new Laya.EventDispatcher(), {
                invalidateUpdate() { repaintDrawLayer(); },
                size(w, h) { this.width = w; this.height = h; repaintDrawLayer(); },
              }, props);
              return n;
            };
            // 3 native row cards (CreateCommonBg -> textureList) + 5 radios each
            const rowNames = ['势力', '等阶', '品质'];
            const rowLabels = [['魏', '蜀', '吴', '群', '晋'], ['一阶', '二阶', '三阶', '四阶', '五阶'], ['普通', '稀有', '史诗', '传说', '限定']];
            popup.countryRadio = []; popup.levelRadio = []; popup.qualityRadio = [];
            const radioKeys = ['countryRadio', 'levelRadio', 'qualityRadio'];
            for (let i = 0; i < 3; i++) {
              host.textureList.push(makeDrawNode({ _kind: 'card', _title: rowNames[i], x: 11, y: 39 + 64 * i, width: 412, height: 60 }));
              for (let j = 0; j < 5; j++) {
                const r = new Laya.Text();
                r.text = '○ ' + rowLabels[i][j]; r.font = 'SimSun'; r.fontSize = 12; r.color = '#d9cb98';
                r.pos(71 + 70 * j, 39 + 64 * i + 22);
                host.addChild(r);
                popup[radioKeys[i]].push(r);
              }
            }
            // Native vertical divider line (textureList) + bottom checkboxes (drawContaniers)
            host.textureList.push(makeDrawNode({ _kind: 'line', x: 216, y: 240, width: 2, height: 12 }));
            for (const [key, label, x, y] of [
              ['womenBtn', '女将0', 40, 240], ['manBtn', '男将0', 120, 240],
              ['hasBtn', '已拥有0', 250, 240], ['notHasBtn', '未拥有0', 330, 240],
              ['recentBtn', '最近获得', 40, 270], ['rankBtn', '国服第一', 330, 270],
            ]) {
              const btn = makeDrawNode({ label, x, y, width: 72, height: 18, selected: false });
              popup[key] = btn;
              host.drawContaniers.push(btn);
            }
            repaintDrawLayer();
            const resetBtn = new NativeButton();
            resetBtn.InitSkin('style2'); resetBtn.label = '重置'; resetBtn.size(85, 27); resetBtn.pos(120, 270);
            resetBtn.SetFilterStyle(); host.addChild(resetBtn);
            const anchor = new NativeButton();
            anchor.InitSkin('style1'); anchor.label = '筛选'; anchor.size(85, 27); anchor.pos(235, 270);
            anchor.SetFilterStyle(); host.addChild(anchor);
            popup.gInfoListAll = [items[2]]; popup.gInfoListOwn = []; popup.gInfoListNotOwn = [items[2]];
            popup.searchGeneralInfos = () => [];
            popup.onClickHasBtn = () => { repaintDrawLayer(); };
            dispatcher.on('GENERAL_FILTERWIN_CLOSE', view, view.onRefreshFilterGeneral);
            dispatcher.event('OPENED_WINDOW', 'GeneralFilterWin');
          };
          this.confirm = () => {
            dispatcher.event('GENERAL_FILTERWIN_CLOSE', [[false,false], [], [], [false], [false,false], [false], [false]]);
            filterPopup.Close();
            dispatcher.off('GENERAL_FILTERWIN_CLOSE', view, view.onRefreshFilterGeneral);
            const filtered = cells();
            view.onResetFilterGeneral();
            return { filtered, reset: cells() };
          };
          this.closeList = () => {
            const popup = filterPopup;
            const overlay = popup.contentSprite.getChildByName('toolbox-general-filter-native');
            overlay.getChildByName('toolbox-gf-upgradable').event('click');
            // Native Remove unbinds the list before Laya detaches it.
            dispatcher.off('GENERAL_FILTERWIN_CLOSE', view, view.onRefreshFilterGeneral);
            view.removeSelf();
            dispatcher.event('CLOSE_WINDOW', name);
            return () => ({ attached: !!popup.parent, calls: popup.closeCalls,
              restored: overlay.destroyed && popup.width === 435 && popup.height === 312 });
          };
          this.reopenList = () => {
            Laya.stage.addChild(view);
            dispatcher.event('OPENED_WINDOW', name);
          };
          this.illustrations = () => {
            const saved = [items[3], items[5]].map(g => ({ ...g }));
            for (const [i, clan, id] of [[3, '法正', 87], [5, '诸葛乔', 88]]) {
              Object.assign(items[i], { title: '族' + clan, ItemName: clan, TrueSpecifyName: '族',
                constructor: { GeneralDefaultUrlCardWinPC: gender => 'fixture/silhouette-' + gender },
                GeneralItemType: id, GeneralCardImg: 'fixture/' + id + '.png' });
            }
            draw(types.SHIJI);
            const headers = view.lampItemsNow.filter(h => h.smallLampId >= 87);
            const names = headers.map(h => [h.shortName, h.getChildAt(0)?.text, h.lbOffPnt.visible]);
            const art = id => view.currentItemList.find(c => c.GeneralID === id).itemUI;
            const absent = art(4), success = art(6);
            const getRes = Laya.loader.getRes;
            const silhouette = { url: 'fixture/silhouette-1' };
            Laya.loader.getRes = url => url === silhouette.url ? silhouette : getRes.call(Laya.loader, url);
            try { absent.loadSkin(); success.loadSkin(); }
            finally { Laya.loader.getRes = getRes; }
            const first = absent.generalSkin.texture === silhouette && absent.numChildren === 0;
            absent.generalSkin.event('error');
            absent.loadSkin();
            success.generalSkin.texture = { url: success.generalSkin.skin };
            success.generalSkin.event('complete');
            const result = { first, names, retries: absent.calls - 1, fallback: absent.generalSkin.skin,
              recovered: success.generalSkin.texture.url === success.generalSkin.skin && success.numChildren === 0 };
            this.restore = () => {
              [items[3], items[5]].forEach((g, i) => {
                delete g.TrueSpecifyName; delete g.GeneralCardImg; delete g.constructor; Object.assign(g, saved[i]);
              });
              draw(types.SHIJI);
            };
            return result;
          };
          this.end = () => {
            items[4].GeneralLampEnable = true;
            const released = draw(types.SHIJI);
            ctx.scope.dispose();
            return { released, after: cells(), shared: items.some(g => g.ShowState === 1) };
          };
          return { initial, standard, country, search, owned, grouped, groups };
        },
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
    const preview = await page.evaluate(() => testList.preview());
    const mark = 'general_comesoon_mark';
    assert.deepEqual(preview.initial.map(c => c[0]).sort(), [1,2,3,4,5,6]);
    assert.deepEqual(preview.standard, [[1,null],[2,mark]]);
    assert.deepEqual(preview.country, [[7,mark]]);
    assert.deepEqual(preview.search, [[4,mark]]);
    assert.deepEqual(preview.owned, [[1,null]]);
    assert.deepEqual(preview.grouped, [[3,null],[4,mark],[5,mark],[6,mark]]);
    assert.deepEqual(preview.groups, [[64,[3,4]],[66,[5,6]]]);
    await page.screenshot({ path: resolve(out, name + '-preview.png') });
    preview.countrySearch = await page.evaluate(() => testList.searchGongsun(2));
    assert.deepEqual(preview.countrySearch, [[7,mark]]);
    await page.screenshot({ path: resolve(out, name + '-country.png') });
    preview.allSearch = await page.evaluate(() => testList.searchGongsun(1));
    assert.deepEqual(preview.allSearch, [[10,null],[11,null],[12,null]]);
    await page.screenshot({ path: resolve(out, name + '-all.png') });
    await page.evaluate(() => testList.backToSeries());
    await page.evaluate(() => testList.openFilter());
    await page.waitForFunction(() => Laya.stage._children.some(n => n.contentSprite?.getChildByName?.('toolbox-general-filter-native')));
    const nativeExtCheck = await page.evaluate(() => {
      const noHtmlOverlay = !document.querySelector('[data-sgs-general-filter]');
      const popup = Laya.stage._children.find(n => n.contentSprite?.getChildByName?.('toolbox-general-filter-native'));
      const overlay = popup.contentSprite.getChildByName('toolbox-general-filter-native');
      const upcoming = overlay.getChildByName('toolbox-gf-upcoming');
      const hasCornerDup = Boolean(popup.contentSprite.getChildByName('toolbox-upcoming-generals'));
      return { noHtmlOverlay, w: popup.width, h: popup.height, hasCornerDup, hasUpcoming: Boolean(upcoming) };
    });
    assert.deepEqual(nativeExtCheck, { noHtmlOverlay: true, w: 492, h: 470, hasCornerDup: false, hasUpcoming: true });
    await page.screenshot({ path: resolve(out, name + '-filter-off.png') });
    await page.evaluate(() => {
      const popup = Laya.stage._children.find(n => n.contentSprite?.getChildByName?.('toolbox-general-filter-native'));
      const overlay = popup.contentSprite.getChildByName('toolbox-general-filter-native');
      overlay.getChildByName('toolbox-gf-upcoming').event('click');
    });
    await page.screenshot({ path: resolve(out, name + '-filter.png') });
    const filterResult = await page.evaluate(() => testList.confirm());
    assert.deepEqual(filterResult.filtered, [[4,mark],[5,mark],[6,mark]]);
    assert.deepEqual(filterResult.reset, preview.grouped);
    const art = await page.evaluate(() => testList.illustrations());
    assert.deepEqual(art, { first: true, names: [['法', '扶风·法氏', false], ['诸葛', '琅琊·诸葛氏', false]],
      retries: 0, fallback: 'silhouette', recovered: true });
    await page.evaluate(() => { testList.view.panel.vScrollBar.value = 370; });
    await page.screenshot({ path: resolve(out, name + '-art.png') });
    await page.evaluate(() => testList.restore());

    // --- In-place native GeneralFilterWin extension: upgradable, sort, prefix, skillTag, restore ---
    const enhanced = await page.evaluate(async () => {
      const openAndWait = async () => {
        testList.openFilter();
        await new Promise(r => setTimeout(r, 30));
        return Laya.stage._children.find(n => n.contentSprite?.getChildByName?.('toolbox-general-filter-native'));
      };
      testList.generals.HasGeneral = id => id === 1 || id === 3;
      testList.generals.CanUseGeneral = id => id === 1 || id === 3;
      testList.view.firstFilterFlag = 1;
      testList.view.comboBoxIndex = 1;
      testList.view.secondFilterFlag = 0;
      testList.view.filter();
      // 1. Clicking native filterbtn MUST still open native showFilterWin (never intercepted!)
      const beforeOpens = testList.view.nativeFilterWinOpens;
      testList.view.filterbtn.event(Laya.Event.CLICK);
      const nativePreserved = testList.view.nativeFilterWinOpens === beforeOpens + 1;
      // 2. Open native GeneralFilterWin, select 可升阶 + 官阶分↓, confirm
      const popup = await openAndWait();
      if (popup.gInfoListAll.some(g => g.IsContryWar)) throw Error('全部筛选计入国战武将');
      const overlay = popup.contentSprite.getChildByName('toolbox-general-filter-native');
      const hasShen = Boolean(overlay.getChildByName('toolbox-gf-kingdom-5'));
      const hasDual = Boolean(overlay.getChildByName('toolbox-gf-kingdom-dual'));
      const hasQifu = Boolean(overlay.getChildByName('toolbox-gf-quality-5'));
      overlay.getChildByName('toolbox-gf-upgradable').event('click');
      overlay.getChildByName('toolbox-gf-sort-officer').event('click');
      const resUpgradable = testList.confirm();
      const afterUpgradable = resUpgradable.filtered.map(c => c[0]);
      // 3. Re-open, select 定位=进攻 (bit=1) + 官阶分↓, check sort & lamp header cleanup
      const popup2 = await openAndWait();
      const overlay2 = popup2.contentSprite.getChildByName('toolbox-general-filter-native');
      overlay2.getChildByName('toolbox-gf-skill-1').event('click');
      overlay2.getChildByName('toolbox-gf-sort-officer').event('click');
      const resSkill = testList.confirm();
      const afterSkill = resSkill.filtered.map(c => c[0]);
      // 4. Verify closing GeneralFilterWin restored exact native 435x312 geometry & bottom control positions
      const restoredGeometry = [popup2.width, popup2.height, !popup2.contentSprite.getChildByName('toolbox-general-filter-native'),
        popup2.womenBtn.y, popup2.recentBtn.y, popup2.contentSprite.textureList[0].width];
      // 5. Open once more with a selection & run strict geometry assertions for screenshot inspection
      const popup3 = await openAndWait();
      const overlay3 = popup3.contentSprite.getChildByName('toolbox-general-filter-native');
      const cards3 = popup3.contentSprite.textureList.filter(t => t._kind === 'card');
      const cardsAligned = cards3.length === 3 && cards3.every(c => c.x === 11 && c.width === 470);
      const shen3 = overlay3.getChildByName('toolbox-gf-kingdom-5');
      const dual3 = overlay3.getChildByName('toolbox-gf-kingdom-dual');
      const qifu3 = overlay3.getChildByName('toolbox-gf-quality-5');
      const pillsInsideBoxes = [shen3, dual3].every(p => p.x + p.width <= cards3[0].x + cards3[0].width - 8) &&
        (qifu3.x + qifu3.width <= cards3[2].x + cards3[2].width - 8);
      const row6Bottom = 351 + 36;
      const bottomControls = [...popup3.contentSprite.drawContaniers,
        ...popup3.contentSprite._children.filter(n => typeof n.SetFilterStyle === 'function'),
        ...popup3.contentSprite.textureList.filter(t => t._kind === 'line')];
      const bottomClear = bottomControls.length >= 9 &&
        bottomControls.every(n => n.y > row6Bottom && n.y + (n.height || 18) <= popup3.height);
      const headerAligned = popup3.closeBtn.x === 465 && popup3.titleTex.x === ((492 - 80) >> 1);
      shen3.event('click');
      overlay3.getChildByName('toolbox-gf-skill-1').event('click');
      overlay3.getChildByName('toolbox-gf-sort-officer').event('click');
      overlay3.getChildByName('toolbox-gf-upgradable').event('click');
      return { nativePreserved, hasShen, hasDual, hasQifu, afterUpgradable, afterSkill, restoredGeometry,
        cardsAligned, pillsInsideBoxes, bottomClear, headerAligned };
    });
    assert.equal(enhanced.nativePreserved, true);
    assert.equal(enhanced.hasShen, true);
    assert.equal(enhanced.hasDual, true);
    assert.equal(enhanced.hasQifu, true);
    assert.deepEqual(enhanced.afterUpgradable, [1]);
    assert.deepEqual(enhanced.afterSkill, [4, 1]);
    assert.deepEqual(enhanced.restoredGeometry, [435, 312, true, 240, 270, 412]);
    assert.equal(enhanced.cardsAligned, true);
    assert.equal(enhanced.pillsInsideBoxes, true);
    assert.equal(enhanced.bottomClear, true);
    assert.equal(enhanced.headerAligned, true);
    await page.screenshot({ path: resolve(out, name + '-filter-enhanced.png') });
    await page.evaluate(() => { testList.closedState = testList.closeList(); });
    await page.screenshot({ path: resolve(out, name + '-list-closed.png') });
    const closed = await page.evaluate(() => testList.closedState());
    assert.deepEqual(closed, { attached: false, calls: 1, restored: true });
    await page.evaluate(() => { testList.reopenList(); testList.openFilter(); });
    await page.waitForFunction(() => Laya.stage._children.some(n => n.contentSprite?.getChildByName?.('toolbox-general-filter-native')));
    const reopened = await page.evaluate(() => testList.confirm());
    assert.deepEqual(reopened.filtered, reopened.reset);

    const end = await page.evaluate(() => testList.end());
    assert.deepEqual(end, { released: [[3,null],[4,mark],[5,null],[6,mark]], after: [[3,null],[5,null]], shared: false });
    assert.deepEqual(errors, []);
    results[name] = { baseline, before, after, again, lastPage, manual, preview, filterResult, art, enhanced, closed, reopened, end };
    await page.close();
  }
  await writeFile(resolve(out, 'browser.json'), JSON.stringify(results, null, 2));
  console.log('Both native general lists kept filters, submitted search and scroll after repeated updates. Reset, tab change and disposal passed.');
} finally {
  await browser.close();
}
