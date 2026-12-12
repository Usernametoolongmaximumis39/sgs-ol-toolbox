import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const out = 'test-results/player-info/report';
await mkdir(out, { recursive: true });
const source = await readFile(process.env.SGS_CLIENT_SOURCE || 'test-results/reference/client-static/sgsGame_a.js', 'utf8');
function nativeClass(marker) {
  const at = source.indexOf(marker);
  assert.ok(at > 0, marker);
  const start = source.lastIndexOf('class ', at);
  const end = source.indexOf('class ', at);
  assert.ok(start > 0 && end > at);
  return source.slice(start, end);
}
const data = nativeClass('SetCancelBtnToHead(' + source.match(/SetCancelBtnToHead\((\w+=!0)\)\{/)?.[1] + '){');
const button = nativeClass('SetAsConfirm(t,i,...s){');
const dialog = nativeClass('this.contentTxt.HtmlText.style.letterSpacing=1,this.contentTxt.HtmlText.style.fontSize=14');
const checkbox = nativeClass('static CHECK_BOX_LAYOUT_TYPE=0;static CHECK_BOX_LAYOUT_TYPE1=1;')
  + nativeClass('i=Wgs.CHECK_BOX_LAYOUT_TYPE1,s="cmn_checkbox_normal"');
assert.ok(dialog.includes('btnClickHandler(') && dialog.includes('SetConfirmData('));
assert.ok(data.includes('SetCheckBoxData(') && dialog.includes('this.checkBoxChange') && checkbox.includes('dispEventChange('));
const robotGetter = source.match(/get IsRobot\(\)\{[^{}]+this\.clientId>4e9[^{}]+\}/)?.[0];
const nativeBlock = source.match(/BecomeBlackFriend\(t\)\{[^{}]+\}/)?.[0];
assert.ok(nativeBlock?.includes('BLACKFRIENDS') && source.includes('static BLACKFRIENDS=100'));
assert.ok(robotGetter && source.includes('MODEL_PVE_ROGUELIKE=151') && source.includes('MODEL_ROGUELIKE_PVP=164'));
assert.ok(source.includes('MODEL_RAID=176') && source.includes('IsRaid?nN.I().SwitchScene("RaidTableGameScene")'));
const bundle = await build({ stdin: { contents: `
  export { createPlayerStats } from './src/plugins/player-info/stats.js';
  export { createShanheReportView } from './src/plugins/player-info/stats-view.js';
  export { createPlayerReports } from './src/plugins/player-info/reports.js';
  export { reportReasons } from './src/shared/report-replay.js';
  export { createBlacklist } from './src/plugins/player-info/report-blacklist.js';
  export { createNativeTheme } from './src/ui/native-theme.js';
  export { ResourceScope } from './src/core/resources.js';`, resolveDir: process.cwd() },
  bundle: true, format: 'iife', globalName: 'Check', write: false });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Exercise Web Crypto in a secure context with all network traffic isolated.
  await page.route('**/*', route => route.request().url() === 'https://web.sanguosha.com/'
    ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0"></body>' })
    : route.abort());
  await page.goto('https://web.sanguosha.com/');
  await page.addScriptTag({ path: process.env.SGS_LAYA_CORE || resolve('../小抄屏蔽服务器/公告语料整理/临时/laya.core.min.js') });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(({ data, button, dialog, checkbox, nativeBlock }) => {
    Laya.init(1280, 800); Laya.stage.bgColor = '#202a27';
    window.scope = new Check.ResourceScope();
    const scene = Laya.stage.addChild(new Laya.Sprite());
    const layer = window.layer = Laya.stage.addChild(new Laya.Sprite());
    const ged = window.ged = new Laya.EventDispatcher();
    window.calls = []; window.messages = []; window.lamps = 0; window.queries = 0;
    window.session = 1; window.mode = 132; window.replay = false; window.who = 100000001;
    const rank = Check.reportReasons(26, null, null, 'teammate');
    const farmers = Check.reportReasons(35, 3, 3);
    const restricted = Check.reportReasons(35, 3, 1);
    window.statuses = new Map(); window.submissions = new Map(); window.duo = false;
    window.seats = [[1030, 550], [160, 80], [910, 80]].map(([x, y], index) => {
      const avatar = scene.addChild(new Laya.Sprite());
      avatar.size(135, 172); avatar.pos(x, y);
      avatar.graphics.drawRect(0, 0, 135, 172, '#414940', '#877254', 1);
      const name = avatar.addChild(new Laya.Text()); name.pos(26, 73); name.fontSize = 19;
      name.text = ['自己', '玩家甲', '玩家乙'][index]; name.color = '#eee3cc';
      return { seatAvatar: avatar, seat: { IsFull: true, IsSelf: index === 0,
        PlayerInfo: { ClientId: who + index, Nickname: name.text, UserLevel: 110 } },
        otherTopManager: { officerText: { text: index === 1 ? '骠骑将军' : '大将军' } } };
    });
    const ctx = window.ctx = { scope, window, document, game: {
      getDispatcher: () => ged, getScene: () => scene, getSeatUIs: () => seats, getSelf: () => ({ ClientId: who }),
      getServerProxy: () => ged, getClass: () => null, getConfigData: () => null,
    }, native: { account: () => ({ id: String(who) }), manager: () => { queries++; return null; } } };
    const themeListeners = new Set();
    ctx.themes = { current: { tokens: {} }, subscribe(fn) { themeListeners.add(fn); return () => themeListeners.delete(fn); } };
    window.changeTheme = tokens => { ctx.themes.current.tokens = tokens; for (const fn of themeListeners) fn(); };
    ctx.ui = { nativeTheme: Check.createNativeTheme(ctx) };
    // Run Classic's real friend manager method. Capture its operation before
    // the network boundary and change membership only on simulated receipt.
    window.blackList = new Set(); window.blackOps = []; window.withWarnings = false;
    class Operation { static MoveFriend = 3; static AddFriend = 1; }
    const friends = window.friends = new Function('FOt','Rj','jOt','P0','Q0','return ({' + nativeBlock + '})')(
      {}, { I: () => ({ GetBlackNumMaxByLevel: () => 10 }) }, { Self: {} }, Operation, { BLACKFRIENDS: 100 });
    Object.assign(friends, { IsInBlackFriendsList: name => blackList.has(name), blackFriendsDic: { count: 0 },
      IsInGoodFriendsList: () => false, IsInNewFriendsList: () => false,
      proxy: { G: op => blackOps.push({ ...op }) }, Ged: ged });
    ged.on('FsCAddFriendsNtf', friends, () => {});
    const block = Check.createBlacklist(ctx, () => window.tick());
    // Execute the client's real confirm data, label-based dispatch, positioning
    // and removal. Only the asset-dependent base classes and network are doubles.
    class Base extends Laya.Sprite {
      layout() {}
      addMouseMoveEvent() {}
      addClick() {}
      addDrawChild(node) { this.addChild(node); }
      SetActualSize(w, h) { this.size(w, h); this.graphics.drawRect(0, 0, w, h, '#241e18', '#c6a46d', 1); }
    }
    class Text extends Laya.Text {
      changeStyle(font, size, color) { Object.assign(this, { font, fontSize: size, color }); }
    }
    class Body extends Text {
      constructor() {
        super(); this.changeStyle('Microsoft YaHei', 14, '#fff4ca'); this.align = 'center';
        this.leading = 4; this.wordWrap = true; this.HtmlText = { style: {} }; this.mouseEnabled = false;
      }
      set innerHTML(value) { this.text = value.split('<br/>').join('\n'); this.HtmlText.contextHeight = this.textHeight; }
    }
    class Flat extends Laya.Sprite {
      constructor() { super(); this.height = 33; }
      InitSkin() { this.size(22, 22); this.graphics.drawRect(0, 0, 22, 22, '#764d38'); }
    }
    // Use Classic's checkbox layout, click/change handling and confirmation
    // binding. Substitute only the flat texture/text renderer and base button.
    class FlatControl extends Laya.Sprite {
      constructor() { super(); this.createChildren(); this.enabled = true; this.addEventListener(); }
      createChildren() {
        this.background = this.addChild(new Laya.Sprite()); this.background.size(22, 22);
        this.textField = this.addChild(new Text()); this.textField.color = '#e4d5a0';
      }
      get enabled() { return this._enabled; }
      set enabled(value) { this._enabled = value; }
      set label(value) { this.textField.text = value; this.changeLayout(); }
      get label() { return this.textField.text; }
      set labelPadding(value) { this._labelPadding = value.split(','); this.changeLayout(); }
      set labelSize(value) { this.textField.fontSize = value; }
      set ToolTip(value) { this.tip = value; }
      InitSkin() {}
      addEventListener() {}
      onUp() {} onOver() {} onDown() {} onOut() {} onClick() {}
      clear() { this.destroy(true); }
    }
    const Wgs = new Function('oei', 'Okt', 'Laya', checkbox + ';return Wgs')(FlatControl, { SIMSUN: 'Microsoft YaHei' },
      { Event: Laya.Event, superSetter: (cls, self, k, v) => Reflect.set(FlatControl.prototype, k, v, self),
        superGetter: (cls, self, k) => Reflect.get(FlatControl.prototype, k, self) });
    const widgets = { GetFilterConfirmBtn(label, style, width, height) {
      class Button extends Laya.Sprite {
        get width() { return super.width; }
        set width(value) {
          super.width = value;
          if (this.textField) this.textField.width = value;
          this.graphics.clear();
          this.graphics.drawRect(0, 0, value, height, style === 1 ? '#73462d' : '#534331', '#c69d67', 1);
        }
      }
      const node = new Button(); node.size(width, height); node.mouseEnabled = true;
      const text = node.addChild(new Text());
      text.size(width, height); text.text = label; text.align = 'center'; text.valign = 'middle'; text.mouseEnabled = false;
      text.changeStyle('Microsoft YaHei', 12, '#e4d5a0'); node.textField = text; node.label = label;
      Object.defineProperty(node, 'enabled', { set(value) { this.alpha = value ? 1 : .4; }, get() { return this.alpha === 1; } });
      return node;
    } };
    const names = [data, dialog].map(source => source.match(/^class ([\w$]+)/)[1]);
    const [Data, Dialog] = new Function('dt', 'jni', 's2i', 'FOt', 'j_', 'z_', 'zOt', 'pkt', 'Okt', 'kN', 'vU', 'PP', 'i2i', 'Wgs',
      button + data + dialog + ';return [' + names.join(',') + ']')(
      { I: () => ged, SHOW_COMFIRM_TIPS_EVENT: 'SHOW_COMFIRM_TIPS_EVENT', CONFIRMWINDOW_CLOSE_BEFORE: 'before' },
      { IsLayaMobile: true }, { I: () => layer }, {}, Base, Flat, { GetRes() {} }, Text, { LISHU: 'Microsoft YaHei' },
      Body, Text, Flat, widgets, Wgs);
    layer.removeCoverSprite = layer.ClearConfirmWin = () => {};
    layer.HideConfirmWin = () => layer.ConfirmWin.RemoveFromParent();
    ged.CreateConfirmData = () => new Data();
    ged.ShowTextPrompt = text => messages.push(text);
    ged.on('SHOW_COMFIRM_TIPS_EVENT', layer, value => {
      const win = layer.ConfirmWin ??= new Dialog();
      layer.addChild(win); win.SetConfirmData(value); win.pos(444, 285);
    });
    const reports = { get rawMode() { return mode; },
      warningFor(ui) {
        if (!withWarnings) return null;
        const red = ui === seats[1];
        return { level: red ? 'red' : 'orange',
          reasons: withWarnings === 'all' ? (red ? ['故意坑队友', '素质差', '挂机', '烧条'] : [...rank, '选垃圾武将', '刷牌烂'])
            : red ? ['挂机', '故意坑队友'] : ['烧条', '素质差'],
          block: red ? block(ui, ui.seat.PlayerInfo.ClientId, () => withWarnings) : null };
      },
      forSeat({ user, ui }) {
      const teammate = ui === seats[1];
      if (mode === 132 && duo && teammate) return null;
      const key = [session, user.ClientId].join(':');
      return { key, replay, block: block(ui, user.ClientId, () => key === [session, user.ClientId].join(':')),
        reasons: mode === 132 && teammate ? rank : mode === 148 && teammate ? farmers : restricted,
        get status() { return statuses.get(key); },
        get submitted() { return submissions.get(key) || []; },
        async submit(reasons) {
          calls.push(reasons); statuses.set(key, 'sending');
          try { await new Promise((ok, fail) => { window.finish = ok; window.fail = () => fail(new Error('连接失败')); }); }
          catch (error) { statuses.delete(key); throw error; }
          submissions.set(key, [...new Set([...this.submitted, ...reasons])]);
          statuses.set(key, replay ? 'received' : 'pending');
          return replay ? '录像已收齐' : '等待录像';
        } };
    } };
    const stats = Check.createPlayerStats(ctx, { rows() { lamps++; }, mayShow() { lamps++; } }, null, reports);
    window.tick = () => stats.update({ inGame: true, isReplay: replay, modeId: replay ? null : mode }, session);
    window.panels = () => scene.getChildByName('sgs-player-stats-layer')?._children || [];
    window.point = label => {
      const node = label ? layer.ConfirmWin.btnList.find(n => n.label === label) : panels()[0].getChildByName('sgs-player-report');
      const { x, y } = node.localToGlobal(new Laya.Point(node.width / 2, node.height / 2));
      return [x, y];
    };
    tick();
  }, { data, button, dialog, checkbox, nativeBlock });
  const click = async label => page.mouse.click(...await page.evaluate(label => point(label), label));
  const capture = async label => {
    await page.waitForTimeout(120);
    await page.screenshot({ path: `${out}/${label}.png` });
  };
  const reports = page.locator('[data-sgs-player-report]:not([hidden])');
  const blocks = page.locator('[data-sgs-player-blacklist]:not([hidden])');
  const blockPoint = () => page.evaluate(() => {
    const node = (panels()[0] || ctx.game.getScene().getChildByName('sgs-shanhe-report')).getChildByName('sgs-player-blacklist');
    const p = node.localToGlobal(new Laya.Point(node.width / 2, node.height / 2));
    return [p.x, p.y];
  });
  const choices = page.locator('[role=dialog] button[aria-pressed]');
  const switchKey = page.getByRole('switch');
  const switchPoint = (x = 15) => page.evaluate(x => {
    const win = layer.ConfirmWin, box = win.checkBox;
    const p = win.localToGlobal(new Laya.Point(box.x + x, box.y + 14));
    return [p.x, p.y];
  }, x);
  const marks = () => page.evaluate(() => panels().map(panel => {
    const copies = [0, 1].map(index => {
      const part = panel.getChildAt(index), mark = part.getChildByName('sgs-player-blacklisted');
      const [name, stats] = part._children.filter(c => c instanceof Laya.Text);
      if (mark.visible && (mark.textWidth > mark.width || name.y + name.textHeight > mark.y
        || mark.y + mark.textHeight > stats.y || mark.x + mark.width > panel.width))
        throw new Error('blacklist overlaps card content');
      return mark.visible ? mark.text : null;
    });
    if (copies[0] !== copies[1]) throw new Error('BP copy lost blacklist state');
    return copies[0];
  }));
  const submit = page.getByRole('button', { name: '提交举报' });
  async function checkLayout() {
    assert.doesNotMatch(await page.locator('[role=dialog]').getAttribute('aria-label'), /3gs\.xyz|https?:/i);
    assert.deepEqual(await page.evaluate(() => {
      const win = layer.ConfirmWin, bad = [];
      if (/3gs\.xyz|https?:/i.test(win.contentTxt.text)) bad.push('address');
      if (win.contentTxt.y + win.contentTxt.textHeight >= 102) bad.push('content');
      const box = win.checkBox;
      if (!box || box.background.visible || box.textField.textWidth + (box.enabled ? 38 : 0) > box.width ||
        box.height < 24 || box.y + box.height > win.height - 8) bad.push('switch');
      for (const a of win.btnList) {
        if (a.x < box.x + box.width && box.x < a.x + a.width && a.y < box.y + box.height && box.y < a.y + a.height)
          bad.push('switch overlaps ' + a.label);
        if (a.x < 8 || a.x + a.width > win.width - 8 || a.y + a.height > win.height - 8 ||
          a.textField.textWidth > a.textField.width || a.textField.textHeight > a.textField.height) bad.push(a.label);
        for (const b of win.btnList) if (a !== b && a.x < b.x + b.width && b.x < a.x + a.width &&
          a.y < b.y + b.height && b.y < a.y + a.height) bad.push(a.label + '/' + b.label);
      }
      return bad;
    }), []);
  }
  assert.equal(await reports.count(), 2);
  assert.equal(await blocks.count(), 0);
  assert.deepEqual(await marks(), [null, null]);
  await click();
  assert.equal(await switchKey.isChecked(), false);
  assert.equal(await switchKey.isEnabled(), true);
  await checkLayout(); await capture('blacklist-default');
  await page.mouse.click(...await switchPoint());
  assert.equal(await switchKey.isChecked(), true);
  assert.ok(await page.getByRole('button', { name: '举报并拉黑' }).isDisabled());
  await click('提交举报');
  assert.deepEqual(await page.evaluate(() => [calls, blackOps]), [[], []]);
  await page.touchscreen.tap(...await switchPoint(96));
  assert.equal(await switchKey.isChecked(), false);
  await switchKey.focus(); await page.keyboard.press('Space');
  assert.ok(await page.evaluate(() => layer.ConfirmWin.checkBox.selected && layer.ConfirmWin.contentTxt.text.includes('解除好友关系')));
  await click('挂机'); await checkLayout(); await capture('blacklist-selected');
  await click('取消');
  assert.deepEqual(await page.evaluate(() => [calls, blackOps]), [[], []]);
  await click(); assert.equal(await switchKey.isChecked(), false);
  await page.evaluate(() => layer.HideConfirmWin());
  assert.equal(await page.locator('[role=dialog]').count(), 0);
  await page.evaluate(() => { withWarnings = true; tick(); });
  assert.equal(await blocks.count(), 1);
  assert.match(await blocks.getAttribute('aria-label'), /一键拉黑.*玩家甲.*游戏黑名单/);
  const warningText = () => page.evaluate(() => panels().map(panel => {
    const band = panel.getChildAt(0).getChildByName('sgs-report-warning');
    const detail = band.getChildAt(1);
    if (!band.visible || detail.textWidth > detail.width || detail.y + detail.textHeight > band.height
      || band.y + band.height > panel.height) throw new Error('warning overflow ' + detail.text);
    return [band.getChildAt(0).text, detail.text];
  }));
  assert.deepEqual(await warningText(), [['红色警告', '举报理由　挂机、故意坑队友'], ['橙色警告', '举报理由　烧条、素质差']]);
  await capture('warnings');
  await page.evaluate(() => { withWarnings = 'all'; tick(); });
  assert.match((await warningText())[1][1], /选垃圾武将/);
  assert.match((await warningText())[1][1], /刷牌烂/);
  await capture('warnings-all');
  const toggle = page.locator('[data-sgs-player-stats-toggle]').first();
  await toggle.focus(); await page.keyboard.press('Enter');
  assert.equal(await blocks.count(), 0);
  assert.match(await toggle.getAttribute('aria-label'), /红色警告.*故意坑队友/);
  await page.keyboard.press('Enter');
  await page.mouse.click(...await blockPoint());
  assert.equal(await blocks.isDisabled(), true);
  assert.match(await blocks.getAttribute('aria-label'), /等待游戏/);
  assert.deepEqual(await page.evaluate(() => blackOps), [{ GroupID: 100, Type: 1, FriendName: '玩家甲' }]);
  assert.deepEqual(await marks(), [null, null]);
  await page.evaluate(() => { blackList.add('玩家甲'); tick(); });
  assert.match(await blocks.getAttribute('aria-label'), /已拉黑/);
  assert.deepEqual(await marks(), ['游戏黑名单 · 0100000002', null]);
  await capture('blacklist-and-warnings');
  await page.evaluate(() => { withWarnings = false; tick(); });
  assert.equal(await blocks.count(), 0);
  assert.deepEqual(await marks(), ['游戏黑名单 · 0100000002', null]);
  assert.match(await toggle.getAttribute('aria-label'), /游戏黑名单.*0100000002/);
  await click();
  assert.equal(await switchKey.isDisabled(), true);
  assert.match(await switchKey.getAttribute('aria-label'), /已在.*黑名单/);
  await capture('blacklist-existing');
  await page.evaluate(() => { blackList.clear(); tick(); });
  await page.waitForFunction(() => { tick(); return !document.querySelector('[role=switch]').disabled; });
  assert.equal(await switchKey.isChecked(), false);
  assert.deepEqual(await marks(), [null, null]);
  assert.deepEqual(await choices.allTextContents(), ['烧条', '武将框黑一片', '故意坑队友', '素质差', '挂机', '菜比']);
  assert.ok(await page.evaluate(() => layer.ConfirmWin.contentTxt.text.includes('工具箱举报服务') && layer.ConfirmWin.contentTxt.text.includes('赛后')));
  await checkLayout();
  await capture('rank');
  await click('提交举报');
  assert.deepEqual(await page.evaluate(() => calls), []);
  await click('烧条'); await click('烧条');
  assert.ok(await submit.isDisabled());
  await click('故意坑队友'); await click('武将框黑一片'); await click('菜比');
  assert.deepEqual(await page.locator('[aria-pressed=true]').allTextContents(), ['武将框黑一片', '故意坑队友', '菜比']);
  await checkLayout();
  await capture('rank-multiple');
  await click('提交举报');
  assert.equal(await reports.first().isDisabled(), true);
  await page.evaluate(() => { tick(); finish(); });
  assert.deepEqual(await page.evaluate(() => calls), [['武将框黑一片', '故意坑队友', '菜比']]);
  assert.equal(await page.evaluate(() => blackOps.length), 1, 'unchecked report does not block');
  assert.equal(await reports.first().getAttribute('aria-label'), '玩家甲的举报待录像·追加');
  assert.ok(await reports.first().isEnabled());
  await click();
  assert.deepEqual(await page.locator('[aria-pressed=true]:disabled').allTextContents(), ['武将框黑一片', '故意坑队友', '菜比']);
  await click('武将框黑一片');
  assert.ok(await submit.isDisabled());
  await click('挂机'); await click('烧条'); await checkLayout();
  await capture('rank-append');
  await page.mouse.click(...await switchPoint());
  await click('提交举报');
  assert.equal(await page.evaluate(() => blackOps.length), 1, 'wait for registration');
  await page.evaluate(() => finish());
  assert.deepEqual(await page.evaluate(() => blackOps.slice(1)), [{ GroupID: 100, Type: 1, FriendName: '玩家甲' }]);
  assert.deepEqual(await marks(), [null, null]);
  await click();
  assert.ok(await switchKey.isDisabled());
  assert.match(await switchKey.getAttribute('aria-label'), /等待游戏/);
  await page.evaluate(() => { blackList.add('玩家甲'); tick(); });
  assert.match(await switchKey.getAttribute('aria-label'), /已在.*黑名单/);
  await click('取消');
  assert.deepEqual(await marks(), ['游戏黑名单 · 0100000002', null]);
  await capture('blacklist-card');
  assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['烧条', '挂机']);
  assert.deepEqual(await page.evaluate(() => [...submissions.values()][0]), ['武将框黑一片', '故意坑队友', '菜比', '烧条', '挂机']);
  await page.evaluate(() => { duo = true; tick(); });
  assert.equal(await reports.count(), 1);
  assert.deepEqual(await marks(), ['游戏黑名单 · 0100000002', null]);
  assert.deepEqual(await reports.evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label'))), ['举报玩家乙']);
  await reports.first().focus(); await page.keyboard.press('Enter');
  assert.deepEqual(await choices.allTextContents(), ['烧条', '素质差', '挂机', '菜比']);
  await click('取消');
  await page.evaluate(() => { session++; mode = 148; duo = false; tick(); });
  assert.deepEqual(await marks(), ['游戏黑名单 · 0100000002', null]);
  await click();
  const farmerLabels = ['烧条', '选垃圾武将', '故意坑队友', '刷牌烂', '素质差', '挂机', '菜比'];
  assert.deepEqual(await choices.allTextContents(), farmerLabels);
  await checkLayout();
  await choices.nth(3).focus(); await page.keyboard.press('Space');
  assert.deepEqual(await page.locator('[aria-pressed=true]').allTextContents(), ['刷牌烂']);
  await checkLayout(); await capture('ddz-farmers');
  await click('提交举报');
  await page.evaluate(() => finish());
  assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['刷牌烂']);
  await click();
  assert.deepEqual(await page.locator('[aria-pressed=true]:disabled').allTextContents(), ['刷牌烂']);
  await click('刷牌烂');
  assert.ok(await submit.isDisabled());
  for (const label of farmerLabels.filter(label => label !== '刷牌烂')) await click(label);
  assert.deepEqual(await page.locator('[aria-pressed=true]').allTextContents(), farmerLabels);
  await checkLayout(); await capture('ddz-farmers-append');
  await click('取消');
  // Constrain the right edge with the DDZ sidebar and force a three-line
  // warning under a blacklisted player's two role rates and report button.
  await page.evaluate(() => {
    const scene = ctx.game.getScene();
    scene.rightView = scene.addChild(new Laya.Sprite());
    seats[1].seatAvatar.visible = false;
    seats[2].seatAvatar.x = 160;
    blackList.add('玩家乙'); withWarnings = 'all';
    changeTheme({ scheme: 'light', bg: '#f3f0e8', surface: '#fffcf5', raised: '#eee8dd', text: '#302c25',
      muted: '#6b6254', accent: '#997424', border: '#b9a986' });
  });
  for (const width of [248, 224, 208]) {
    await page.evaluate(w => { ctx.game.getScene().rightView.x = 307 + w + 6; session++; tick(); }, width);
    assert.deepEqual(await marks(), ['游戏黑名单 · 0100000003']);
    assert.deepEqual(await page.evaluate(() => {
      const card = panels()[0], root = card.getChildAt(0), report = card.getChildByName('sgs-player-report');
      const [, rate, roles, streak] = root._children.filter(c => c instanceof Laya.Text);
      return [card.width, rate.y + rate.textHeight <= roles.y, roles.y + roles.textHeight <= report.y,
        roles.textWidth <= roles.width, streak.x + streak.width <= report.x];
    }), [width, true, true, true, true]);
    await warningText();
    if (width === 208) await capture('blacklist-narrow-light');
  }
  await page.evaluate(() => {
    const scene = ctx.game.getScene();
    scene.rightView.destroy(true); delete scene.rightView;
    seats[1].seatAvatar.visible = true; seats[2].seatAvatar.x = 910;
    blackList.delete('玩家乙'); withWarnings = false; changeTheme({});
  });
  await page.evaluate(() => {
    replay = true; mode = 149; session++; lamps = queries = 0;
    seats[1].seat.IsSelf = true; seats[2].seat.PlayerInfo.ClientId = 0;
    seats[1].seat.PlayerInfo.Nickname = '甲<font>长昵称12345678';
    tick();
  });
  assert.equal(await page.evaluate(() => panels().length), 2);
  assert.equal(await reports.count(), 1);
  await reports.first().focus(); await page.keyboard.press('Enter');
  assert.deepEqual(await choices.allTextContents(), ['烧条', '素质差', '挂机', '菜比']);
  assert.ok(await page.evaluate(() => layer.ConfirmWin.contentTxt.text.includes('同时上传') && !layer.ConfirmWin.titleTxt.text.includes('<')));
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Space');
  assert.deepEqual(await page.locator('[aria-pressed=true]').allTextContents(), ['素质差']);
  await capture('ddz-replay');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => calls.length), 3);
  await page.touchscreen.tap(...await page.evaluate(() => point()));
  await page.touchscreen.tap(...await switchPoint());
  assert.ok(await switchKey.isChecked());
  await page.touchscreen.tap(...await page.evaluate(() => point('挂机')));
  assert.deepEqual(await page.locator('[aria-pressed=true]').allTextContents(), ['挂机']);
  await page.touchscreen.tap(...await page.evaluate(() => point('提交举报')));
  assert.ok(await reports.first().isDisabled());
  await page.evaluate(() => fail());
  assert.equal(await page.evaluate(() => messages.at(-1)), '连接失败');
  assert.equal(await page.evaluate(() => blackOps.length), 2, 'failed report does not block');
  // Laya suppresses the first mouse-down following touchend.
  await page.mouse.click(10, 10);
  await click(); assert.equal(await switchKey.isChecked(), false);
  await click('烧条'); await click('提交举报');
  await page.evaluate(() => finish());
  assert.equal(await reports.first().getAttribute('aria-label'), '甲<font>长昵称12345678的举报已收齐·追加');
  await reports.first().focus(); await page.keyboard.press('Enter');
  await page.keyboard.press('Space'); await click('菜比'); await click('挂机');
  await checkLayout(); await capture('ddz-replay-append'); await click('提交举报');
  assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['素质差', '挂机', '菜比']);
  await page.evaluate(() => finish());
  await click();
  assert.ok(await submit.isDisabled());
  assert.equal(await page.locator('[aria-pressed=true]:disabled').count(), 4);
  await click('取消');
  assert.deepEqual(await page.evaluate(() => [lamps, queries]), [0, 0]);
  await page.evaluate(() => { session++; seats[2].seat.PlayerInfo.ClientId = seats[1].seat.PlayerInfo.ClientId; tick(); });
  assert.equal(await reports.count(), 0);
  await page.evaluate(() => { seats[2].seat.PlayerInfo.ClientId = 0; mode = 160; tick(); });
  await click(); assert.deepEqual(await choices.allTextContents(), ['烧条', '素质差', '挂机', '菜比']); await click('取消');
  await page.evaluate(() => {
    ged.CreateConfirmData().SetTitle('普通提示').SetContent('选择操作').AddButton(item => item.SetAsConfirm().SetLabel('确定')).ShowConfirmWindow();
  });
  assert.deepEqual(await page.evaluate(() => {
    const win = layer.ConfirmWin;
    return [win.titleTxt.text, win.btnList.length, win.btnList[0].x, win.btnList[0].y, win.contentTxt.y > 42];
  }), ['普通提示', 1, 152, 163, true]);
  await page.evaluate(() => layer.HideConfirmWin());
  await click(); await click('挂机');
  await page.evaluate(() => { session++; tick(); });
  assert.equal(await choices.count(), 0);
  await click(); await click('挂机'); await page.mouse.click(...await switchPoint()); await click('提交举报');
  await page.evaluate(() => { who++; tick(); finish(); });
  assert.equal(await page.evaluate(() => blackOps.length), 2, 'a late receipt cannot block on another account');
  assert.deepEqual(await page.evaluate(() => messages.slice(-3)), ['连接失败', '录像已收齐', '录像已收齐']);
  await page.evaluate(robotGetter => {
    replay = false; mode = 151; session++; who = seats[0].seat.PlayerInfo.ClientId; tick();
    const scene = ctx.game.getScene();
    scene.SceneName = 'RogueLikeGameScene';
    const player = new Function('return ({get clientId(){return this.ClientId},' + robotGetter + '})')();
    for (const [i, ui] of seats.entries()) {
      Object.assign(ui.seat, { Index: [0, 5, 2][i], Figure: [1, 4, 3][i], IsSelf: i === 0, General: {} });
      ui.seatAvatar.generalCard = ui.seat.General;
      Object.setPrototypeOf(ui.seat.PlayerInfo, player);
      ui.seat.PlayerInfo.ClientId = i ? 4000000040 + i : who;
      ui.seat.PlayerInfo.Nickname = ['自己', '甲<长昵称>0123456789', '玩家乙'][i];
      ui.otherTopManager.playerNameTxt = ui.seatAvatar.getChildAt(0);
    }
    const view = Check.createShanheReportView(ctx);
    const posts = window.shanhePosts = [];
    const live = Check.createPlayerReports({ ...ctx, native: { account: ctx.native.account, manager: () => null },
      window: { location, crypto: window.crypto,
        fetch: async (url, options) => {
          posts.push({ url, body: JSON.parse(options.body) });
          return Response.json(url.endsWith('/warnings') ? { ok: true, levels: ['none'] } :
            { ok: true, status: 'received', level: 'red' });
        } } }, () => window.drawShanhe());
    window.drawShanhe = () => {
      const row = live.update({ inGame: true, modeId: mode });
      view.update(row, scene, seats);
    };
    window.setActor = present => {
      seats[1].seat.PlayerInfo.ClientId = present ? who + 1 : 4000000041;
      drawShanhe();
    };
    window.shanheButton = () => scene.getChildByName('sgs-shanhe-report')?.getChildByName('sgs-player-report');
    window.shanhePoint = () => {
      const button = shanheButton();
      const p = button.localToGlobal(new Laya.Point(button.width / 2, button.height / 2));
      return [p.x, p.y];
    };
    setActor(false);
  }, robotGetter);
  assert.equal(await reports.count(), 0);
  assert.deepEqual(await page.evaluate(() => [panels().length, shanhePosts.length]), [0, 0]);
  await page.evaluate(() => { mode = 176; ctx.game.getScene().SceneName = 'RaidTableGameScene'; setActor(true); });
  assert.equal(await reports.count(), 0);
  assert.deepEqual(await page.evaluate(() => [panels().length, shanhePosts.length]), [0, 0]);
  await page.evaluate(() => { mode = 151; ctx.game.getScene().SceneName = 'RogueLikeGameScene'; drawShanhe(); });
  await page.waitForFunction(() => shanhePosts.length === 1);
  assert.equal(await reports.count(), 1);
  assert.match(await reports.getAttribute('aria-label'), /举报扮演者甲/);
  await capture('shanhe');
  await page.touchscreen.tap(...await page.evaluate(() => shanhePoint()));
  assert.equal(await choices.count(), 0);
  assert.equal(await submit.isEnabled(), true);
  assert.deepEqual(await page.locator('[role=dialog] button').allTextContents(), ['取消', '提交举报']);
  assert.ok(await page.evaluate(() => {
    const win = layer.ConfirmWin;
    return win.contentTxt.text.includes('确认举报本局扮演者？') && win.contentTxt.text.includes('向工具箱举报服务发送双方用户码')
      && win.contentTxt.text.includes('扮演者战法') && win.contentTxt.text.includes('仅战法交智谱 AI 评分')
      && win.contentTxt.text.includes('不上传录像')
      && !/心魔|3gs\.xyz|https?:/i.test(win.contentTxt.text) && !win.titleTxt.text.includes('<')
      && win.contentTxt.y + win.contentTxt.textHeight < Math.min(...win.btnList.map(btn => btn.y));
  }));
  await capture('shanhe-confirm');
  assert.equal(await switchKey.isChecked(), false);
  await page.touchscreen.tap(...await switchPoint());
  assert.ok(await switchKey.isChecked());
  await page.touchscreen.tap(...await page.evaluate(() => point('取消')));
  assert.equal(await page.evaluate(() => blackOps.length), 2);
  assert.equal(await page.evaluate(() => shanhePosts.length), 1);
  await page.touchscreen.tap(...await page.evaluate(() => shanhePoint()));
  await page.evaluate(() => setActor(false));
  assert.equal(await page.locator('[role=dialog]').count(), 0);
  await page.evaluate(() => {
    mode = 164; setActor(true);
    ctx.game.getClass = key => key === 'GameContext' ? { roguePvpAttrInfo: { roles: [
      { exTactic: [2010] }, { seatId: 2, exTactic: [2001] }, { seatId: 5, exTactic: [2197, 2120] },
    ] } } : null;
  });
  await reports.focus(); await page.keyboard.press('Enter');
  assert.equal(await switchKey.isChecked(), false);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Space');
  await page.waitForFunction(() => shanheButton()?.getChildAt(0).text.includes('已举报'));
  assert.equal(await reports.isDisabled(), true);
  assert.deepEqual(await page.evaluate(() => shanhePosts.filter(p => !p.url.endsWith('/warnings')).map(p => p.body)),
    [{ scope: 'shanhe', reporter: '0100000001', target: '0100000002', tactics: [2197, 2120] }]);
  assert.ok(await page.evaluate(() => {
    const label = shanheButton().getChildAt(0), name = seats[1].otherTopManager.playerNameTxt;
    return !panels().length && label.textWidth <= label.width && label.color === ctx.ui.nativeTheme.palette.danger
      && name.color === label.color && seats[2].otherTopManager.playerNameTxt.color !== label.color;
  }));
  await capture('shanhe-red');
  assert.equal(await blocks.count(), 1);
  await blocks.focus(); await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => blackOps.at(-1)), { GroupID: 100, Type: 1, FriendName: '甲<长昵称>0123456789' });
  assert.equal(await blocks.isDisabled(), true);
  assert.ok(await page.evaluate(() => {
    const scene = ctx.game.getScene();
    scene.pos(35, 40); scene.scale(.85, .85);
    seats[1].seatAvatar.pos(0, 0); seats[2].seatAvatar.pos(144, 0);
    drawShanhe();
    const [x, y] = shanhePoint();
    return shanheButton().visible && x > 40 && y > 40 + .85 * 172;
  }));
  await capture('shanhe-tight');
  await page.evaluate(() => {
    const scene = ctx.game.getScene();
    scene.pos(0, 0); scene.scale(1, 1);
    seats[1].seatAvatar.pos(160, 80); seats[2].seatAvatar.pos(910, 80);
    ctx.game.getClass = () => null;
    mode = 176; scene.SceneName = 'RaidTableGameScene'; drawShanhe();
  });
  assert.equal(await reports.count(), 0);
  assert.equal(await blocks.count(), 0);
  assert.equal(await page.evaluate(() => seats[1].otherTopManager.playerNameTxt.color), '#eee3cc');
  await page.evaluate(() => {
    mode = 151; ctx.game.getScene().SceneName = 'RogueLikeGameScene';
    Object.assign(seats[1].seat.PlayerInfo, { ClientId: who + 3, Nickname: '扮演者好友' });
    friends.IsInGoodFriendsList = name => name === '扮演者好友';
    drawShanhe();
  });
  await reports.focus(); await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Space');
  assert.ok(await switchKey.isChecked());
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => shanheButton()?.getChildAt(0).text.includes('已举报'));
  assert.deepEqual(await page.evaluate(() => shanhePosts.find(p => p.body.target === '0100000004').body),
    { scope: 'shanhe', reporter: '0100000001', target: '0100000004' });
  assert.deepEqual(await page.evaluate(() => blackOps.slice(3)), [{ GroupID: 100, Type: 3, FriendName: '扮演者好友' }]);
  await page.evaluate(() => { setActor(false); seats[1].seat.PlayerInfo.ClientId = who + 1; });
  await page.evaluate(() => { ctx.game.getScene().SceneName = 'GameScene'; mode = 160; replay = true; seats[2].seat.PlayerInfo.ClientId = 0;
    ged.CreateConfirmData = null; tick(); });
  await page.mouse.click(10, 10);
  await click();
  assert.match(await page.evaluate(() => messages.at(-1)), /无法打开举报窗口/);
  await page.evaluate(() => { mode = 175; tick(); scope.dispose(); });
  assert.equal(await reports.count(), 0);
  assert.equal(await page.locator('[data-sgs-player-report], [data-sgs-player-blacklist], [role=dialog]').count(), 0);
  assert.deepEqual(errors, []);
  const result = { passed: true, liveServer: false, nativeConfirm: true, nativeRobotGetter: true, shanheModes: [151, 164],
    arenaExcluded: true, nativeBlacklistMethod: true, nativeCheckbox: true, blacklistOptIn: true, blacklistCards: true,
    mockedAssetsAndNetwork: true, errors };
  await writeFile(`${out}/report.json`, JSON.stringify(result, null, 2));
  console.log(result);
} finally { await browser.close(); }
