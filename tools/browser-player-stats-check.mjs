import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
const out = 'test-results/player-info/stats'; await mkdir(out, { recursive: true });
const source = await readFile('test-results/reference/client-static/sgsGame_a.js', 'utf8');
function nativeMethod(start, end) {
  const a = source.indexOf(start); assert.ok(a >= 0); const b = source.indexOf(end, a + start.length);
  assert.ok(b > a); return source.slice(a, b);
}
const send = nativeMethod('SendClientGameRecordInfoReq(t,i,s=null,e=100){', 'reqRecordInfoTimeDic=');
const byTab = nativeMethod('SendClientGameRecordInfoReqByTab(t,i,s=!1,e=100){', 'SendClientGetDouDiZhuUserDataReq');
const getRate = nativeMethod('GetWinRateInfoByUuId(t,i){', 'GetWinRateInfoById');
const getRecent = nativeMethod('GetWinRateInfoById(t,i){', 'CheckPaiweiHightlightEntry');
const getScore = nativeMethod('get Ddz_score(){', 'get Dashifen');
const packetName = send.match(/\bnew ([\w$]+)\b/)?.[1];
const proxyName = byTab.match(/\b([\w$]+)\.I\(\)\.[GL]\(/)?.[1];
assert.ok(packetName && proxyName, 'native record request dependencies');
const bundle = await build({ stdin: { contents: `export {createPlayerStats} from './src/plugins/player-info/stats.js';export {ResourceScope} from './src/core/resources.js';export {createNativeTheme} from './src/ui/native-theme.js';
  export {createPluginNative} from './src/core/plugin-native.js';`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', globalName: 'Check' });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
 const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true }), errors = [];
 page.on('pageerror', e => errors.push(e.message));
 await page.setContent('<body style="margin:0"></body>');
 await page.addScriptTag({ path: process.env.SGS_LAYA_CORE || resolve('../小抄屏蔽服务器/公告语料整理/临时/laya.core.min.js') });
 await page.addScriptTag({ content: bundle.outputFiles[0].text });
 await page.evaluate(({ send, byTab, getRate, getRecent, getScore, packetName, proxyName }) => {
  Laya.init(1280, 800); Laya.stage.bgColor = '#182321';
  window.scope = new Check.ResourceScope(); window.modeId = 132; window.session = 1; window.account = 123456780;
  window.calls = []; window.seats = []; window.bars = []; window.self = null;
  window.tableLayer = Laya.stage.addChild(new Laya.Sprite());
  tableLayer.name = 'SceneLayer'; tableLayer.layerOrder = 2;
  window.scene = tableLayer.addChild(new Laya.Sprite());
  window.statCards = () => scene.getChildByName('sgs-player-stats-layer')?._children.filter(n => n.name === 'sgs-player-stats') || [];
  window.openCover = (name, order, point) => {
   const host = new Laya.Sprite(); host.name = name; host.layerOrder = order;
   const cover = host.addChild(new Laya.Sprite());
   cover.pos(point.x - 126, point.y - 22); cover.size(164, 82); cover.mouseEnabled = true;
   cover.graphics.drawRect(0, 0, 164, 82, '#28516b');
   const label = cover.addChild(new Laya.Text());
   label.text = name; label.color = '#fff'; label.fontSize = 16; label.pos(12, 50);
   window.coverClicks = 0;
   cover.on(Laya.Event.CLICK, cover, () => coverClicks++);
   // Native layers are inserted by index, with the default Sprite zOrder.
   Laya.stage.addChildAt(host, 1); window.coverLayer = host;
   tick();
  };
  class Dict { constructor() { this.data = new Map(); } get(k) { return this.data.get(k); } add(k, v) { this.data.set(k, v); } getStringKey(k) { return this.get(k); } }
  const proxy = window.proxy = new Laya.EventDispatcher();
  const responses = (uuid, tab, recordId) => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ GameOverTime: tab > 0 ? 0 : 1000 - i, GameResult: i < 3 ? 0 : 1 }));
    if (tab > 0) {
      mgr.winRateDic.add(uuid + '_' + tab, { WinCount: 62, TotalCount: 100, DiZhuWinRate: '72%', NongMinWinRate: '56%', RecordItems: rows });
      proxy.event('ClientGameRecordInfoRep', { Protocol: { Uuid: uuid, Tab: tab, RecordId: 0, RecordItems: rows } });
    }
  };
  const sendRecord = req => {
    calls.push({ uuid: req.uuid, tab: req.tab, record: req.recordId, count: req.record_cnt });
    responses(req.uuid, req.tab, req.recordId);
  };
  const sendProxy = { G: sendRecord, L: sendRecord };
  class Packet { tab = 0; recordId = 0; InitModeInfo() {} }
  const mgr = window.mgr = { proxy: sendProxy, reqRecordInfoTimeDic: new Dict(), reqRecordInfoTimeCD: 180,
    winRateDic: new Dict(), sevenDayWinRateDic: new Dict() };
  for (const code of [send, byTab, getRate, getRecent]) {
    const method = new Function(packetName, proxyName, 'return ({' + code + '})')(Packet, { I: () => sendProxy }); Object.assign(mgr, method);
  }
  proxy.on('ClientGameRecordInfoRep', mgr, function clientGameRecordInfoRep() {});
  class User { constructor(n) { this.ClientId = n; this.Uuid = n; this.Nickname = '玩家' + n; } static SendUserTTDateReq(name) {
    calls.push({ rank: name });
    proxy.event('ClientTTRankInfoRep', { Protocol: { result: 0, ranktype: 7, nickName: name,
      oriData: { curCycData: { roundId: 11, curRecord: { winCnt: 127, loseCnt: 66, maxLevel: { level: 22, star: 44 } } } } } });
  } }
  Object.defineProperty(User.prototype, 'Ddz_score', Object.getOwnPropertyDescriptor(new Function('return ({' + getScore + '})')(), 'Ddz_score'));
  const config = { TTRankCfg: [{ rankType: 7, RankLevelCfg: { Item: [{ rank: 21, rankName: '枭雄' }] }, Common: [{ xiaoxiongShow: '24,无双枭雄,21;49,无双枭雄,22;99,盖世枭雄,23' }] }] };
  for (let i = 0; i < 4; i++) {
    const avatar = new Laya.Sprite(); avatar.pos(i % 2 ? 900 : 240, i < 2 ? 80 : 490); avatar.size(135, 172);
    avatar.graphics.drawRect(0, 0, 135, 172, '#434d45', '#88774e', 1); scene.addChild(avatar);
    const name = new Laya.Text(); name.text = '玩家' + (811 + i); name.color = '#eee3cc'; name.fontSize = 19; name.pos(24, 70); avatar.addChild(name);
    const bar = new Laya.Sprite(); bar.pos(avatar.x - 25, avatar.y + 176); bar.size(200, 65);
    bar.graphics.drawRect(0, 0, 200, 65, '#736750', '#bcaa81', 1); scene.addChild(bar);
    const hand = new Laya.Text(); hand.text = '队友手牌条（避让区）'; hand.fontSize = 14; hand.color = '#fff3d0'; hand.pos(10, 20); bar.addChild(hand); bars.push(bar);
    const user = new User(i === 3 ? 4000000001 : 123456780 + i); if (!i) self = user;
    const officerText = { text: ['卫将军', '大将军', '骠骑将军', ''][i], color: '#9cdaa0', font: 'Microsoft YaHei' };
    seats.push({ seat: { PlayerInfo: user, IsFull: true }, seatAvatar: avatar, otherTopManager: { officerText } });
  }
  const listeners = new Set(); window.themes = { current: { tokens: {} }, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); } };
  window.changeTheme = tokens => { themes.current = { tokens }; for (const fn of listeners) fn(themes.current); };
  window.ctx = { scope, window, document, themes, game: { getSelf: () => ({ ...self, ClientId: account, constructor: User }), getClass: () => null,
    getServerProxy: () => proxy, getScene: () => scene, getSeatUIs: () => seats, getConfigData: () => config, loadConfigData: async () => config } };
  window.statsOverflow = false;
  ctx.ui = { nativeTheme: Check.createNativeTheme(ctx), registerViewportWarning: () => hidden => { statsOverflow = hidden; } };
  ctx.native = Check.createPluginNative(ctx);
  window.lampRows = null; window.lampsExpected = false;
  window.runtime = Check.createPlayerStats(ctx,
    { mayShow: () => lampsExpected, rows: user => user.ClientId === 123456782 ? lampRows : null },
    () => tick(), { warningFor: ui => window.marked && (ui === seats[2]
      ? { level: 'red', reasons: ['挂机', '烧条', '故意坑队友', '素质差'], block: { status: '' } }
      : { level: 'orange', reasons: ['烧条', '武将框黑一片', '故意坑队友', '素质差', '挂机', '菜比', '选垃圾武将', '刷牌烂'] }) });
  window.tick = () => runtime.update({ inGame: true, modeId }, session); tick();
  window.layout = name => {
    const positions = name === 'single' ? [[1140,615],[480,18]]
      : name === 'landlord' ? [[1140,615],[370,18],[580,18]]
      : name === 'farmer-left' ? [[1140,615],[480,18],[5,280]]
      : name === 'farmer-right' ? [[1140,615],[480,18],[930,280]]
      : [[1140,615],[480,18],[5,280],[930,280]];
    seats.forEach((ui, i) => {
      ui.seatAvatar.visible = i < positions.length;
      if (positions[i]) ui.seatAvatar.pos(...positions[i]);
      bars[i].visible = false; delete ui.otherTopManager.handCardSpr;
    });
    const mateIndex = name === 'rank-right' ? 3 : name === 'rank-left' ? 2 : name.startsWith('farmer') ? 2 : -1;
    if (mateIndex >= 0) {
      const ui = seats[mateIndex], a = ui.seatAvatar, bar = bars[mateIndex];
      bar.size(59,100); bar.pos(a.x < 640 ? a.x + 140 : a.x - 64, a.y + 60); bar.visible = true;
      bar.graphics.clear(); bar.graphics.drawRect(0,0,59,100,'#554d3c','#a59167',1);
      bar._children[0].text='队友\n手牌\n避让'; bar._children[0].fontSize=12; bar._children[0].pos(10,15);
      ui.otherTopManager.handCardSpr = bar;
    }
    session++;
    tick();
  };
  scope.interval(tick, 250);
 }, { send, byTab, getRate, getRecent, getScore, packetName, proxyName });
 await page.waitForFunction(() => calls.filter(c => c.rank).length === 2);
 await page.waitForTimeout(500);
 const values = () => page.evaluate(() => statCards().filter(n => n.visible).map(n => ({ x: n.x, y: n.y, width: n.width, height: n.height, text: n._children[0]._children.filter(c => c instanceof Laya.Text).map(c => c.text) })));
 const togglePoint = () => page.evaluate(() => {
  const panel = statCards()[0];
  const toggle = panel.getChildByName('sgs-player-stats-toggle');
  const { x, y } = toggle.localToGlobal(new Laya.Point(toggle.width / 2, toggle.height / 2));
  return { x, y };
 });
 async function checkCompact(total, towardsRight) {
  const panels = await page.evaluate(() => statCards().map(panel => ({
   width: panel.width, height: panel.height, expanded: panel.getChildAt(0).visible,
   opacity: panel.getChildByName('sgs-player-stats-toggle').getChildAt(0).alpha,
  })));
  assert.equal(panels.length, total);
  assert.deepEqual(panels[0], { width: 28, height: 28, expanded: false, opacity: .25 });
  assert.ok(panels.slice(1).every(panel => panel.expanded), 'other players stay expanded');
  const avatar = await page.evaluate(() => {
   const { x, y, width } = seats[1].seatAvatar;
   return { x, y, width };
  });
  const point = await togglePoint();
  assert.deepEqual(point, { x: towardsRight ? avatar.x + avatar.width + 28 : avatar.x - 28, y: avatar.y + 22 }, 'dot hugs the matching portrait on the card side');
  return point;
 }
 const firstButton = page.locator('[data-sgs-player-stats-toggle]').first();
 async function checkCover(name, order, point, expanded) {
  await page.evaluate(args => openCover(...args), [name, order, point]);
  await page.mouse.click(point.x, point.y, { delay: 60 });
  assert.equal(await page.evaluate(() => coverClicks), 1, name + ' receives the click');
  assert.equal(await firstButton.getAttribute('aria-expanded'), String(expanded));
  assert.ok(await page.evaluate(() => statCards().length === 3
   && tableLayer.numChildren === 1 && tableLayer.getChildAt(0) === scene
   && Laya.stage.getChildAt(1) === coverLayer && Laya.stage.numChildren === 2
   && statCards().every(card => card.parent.parent === scene && !card.parent.zOrder && !card.zOrder)));
  const shot = await page.screenshot({ path: `${out}/cover-${name}.png` });
  const pixel = await page.evaluate(async ({ data, point }) => {
   const image = new Image(); image.src = 'data:image/png;base64,' + data; await image.decode();
   const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d');
   ctx.drawImage(image, -point.x, -point.y);
   return [...ctx.getImageData(0, 0, 1, 1).data];
  }, { data: shot.toString('base64'), point });
  assert.deepEqual(pixel, [40, 81, 107, 255], name + ' covers the toggle without bleed-through');
  await page.evaluate(() => { coverLayer.destroy(true); tick(); });
  assert.deepEqual(await togglePoint(), point, 'window closing restores the same control');
 }
 let panels = await values(); assert.equal(panels.length, 3); assert.ok(panels.some(p => p.text[1] === '胜率 65.8% · 无双枭雄 44星'));
 assert.ok(panels.some(p => p.text[2] === '3连胜'));
 await page.evaluate(() => { document.getElementById('layaCanvas').style.translate = '0 -155px'; tick(); });
 assert.equal(await page.evaluate(() => statsOverflow), true);
 assert.deepEqual(await values(), panels.filter(card => card.y >= 155), 'visible stats keep their native coordinates');
 await page.screenshot({ path: `${out}/viewport-clipped.png` });
 await page.evaluate(() => { document.getElementById('layaCanvas').style.translate = ''; tick(); });
 assert.equal(await page.evaluate(() => statsOverflow), false);
 assert.deepEqual(await values(), panels);
 assert.equal(await page.evaluate(() => calls.filter(c => c.tab === 1).length), 2, 'rank history fallback requested separately from season data');
 assert.equal(await page.evaluate(() => calls.some(c => c.uuid > 4000000000)), false);
 assert.equal(await page.evaluate(() => calls.some(c => c.uuid === account || c.rank === self.Nickname)), false, 'self is never queried');
 assert.ok(panels.every(p => p.text[0] !== '玩家123456780'), 'self information is absent');
 assert.ok(panels.every(p => p.text[0].startsWith('玩家')), 'names replace user codes');
 assert.ok(await page.evaluate(() => statCards().every(n=>n.alpha===1 && n._children[0].getChildByName('sgs-player-stats-background').alpha===.76 && n._children[0]._children.filter(c=>c instanceof Laya.Text).every(t=>t.alpha===1))), 'only background is translucent');
 for (const panel of panels) for (const bar of await page.evaluate(() => bars.map(b => ({ x: b.x, y: b.y, width: b.width, height: b.height }))))
  assert.ok(panel.x + panel.width <= bar.x || panel.x >= bar.x + bar.width || panel.y + panel.height <= bar.y || panel.y >= bar.y + bar.height);
 await page.screenshot({ path: `${out}/rank-dark.png` });
 const rankToggle = await togglePoint();
 await page.mouse.move(rankToggle.x, rankToggle.y);
 await page.waitForFunction(() => statCards()[0].getChildByName('sgs-player-stats-toggle').getChildAt(2).visible);
 assert.ok(await page.evaluate(() => statCards()[0].getChildByName('sgs-player-stats-toggle').getChildAt(2).visible), 'hover shows the action label');
 await checkCover('AnimationLayer', 3, rankToggle, true);
 await checkCover('WindowLayer', 4, rankToggle, true);
 await page.mouse.click(rankToggle.x, rankToggle.y);
 await page.mouse.move(1, 1);
 const rankDot = await checkCompact(3, false);
 assert.deepEqual(rankDot, rankToggle, 'rank +/- share one hit target');
 await checkCover('TopUILayer', 5, rankDot, false);
 await checkCover('PromptLayer', 6, rankDot, false);
 await page.mouse.move(1, 1);
 await page.evaluate(() => {
  const canvas = document.getElementById('layaCanvas');
  canvas.style.translate = '0 -116px'; tick();
 });
 const croppedDot = await togglePoint();
 assert.ok(croppedDot.y - 14 >= 116 && croppedDot.x < 900 && !await firstButton.isHidden(), 'try a visible position before hiding a clipped marker');
 await page.evaluate(() => { document.getElementById('layaCanvas').style.translate = ''; tick(); });
 assert.deepEqual(await checkCompact(3, false), rankDot);
 await page.evaluate(() => { seats[1].seatAvatar.x -= 38; tick(); });
 assert.deepEqual(await checkCompact(3, false), { x: rankDot.x - 38, y: rankDot.y });
 await page.evaluate(() => { seats[1].seatAvatar.x += 38; tick(); });
 await page.screenshot({ path: `${out}/rank-collapsed.png` });
 assert.equal(await firstButton.getAttribute('aria-expanded'), 'false');
 await firstButton.focus();
 await page.keyboard.press('Enter');
 assert.equal(await firstButton.getAttribute('aria-expanded'), 'true');
 await firstButton.blur();
 await page.evaluate(() => {
  tableLayer.scrollRect = new Laya.Rectangle(0, 0, 1280, 800);
  tableLayer.pos(20, 10); tableLayer.scale(.92, .92); tick();
 });
 const zoomed = await values();
 assert.equal(zoomed.length, 3);
 const zoomedAvatars = await page.evaluate(() => seats.map(({seatAvatar: a}) => {
  const tl = a.localToGlobal(new Laya.Point(0,0)), br = a.localToGlobal(new Laya.Point(a.width,a.height));
  return { left: tl.x, top: tl.y, right: br.x, bottom: br.y };
 }));
 for (const p of zoomed) {
  assert.ok(p.x >= 20 && p.y >= 10 && p.x+p.width <= 20+1280*.92 && p.y+p.height <= 10+800*.92);
  for (const a of zoomedAvatars) assert.ok(p.x+p.width <= a.left || p.x >= a.right || p.y+p.height <= a.top || p.y >= a.bottom, 'zoomed cards clear every portrait');
 }
 const zoomToggle = await togglePoint();
 await page.mouse.click(zoomToggle.x, zoomToggle.y, {delay: 80});
 assert.equal(await firstButton.getAttribute('aria-expanded'), 'false');
 assert.deepEqual(await togglePoint(), zoomToggle, 'zoomed hit area is aligned with its marker');
 await page.touchscreen.tap(zoomToggle.x, zoomToggle.y);
 assert.equal(await firstButton.getAttribute('aria-expanded'), 'true');
 await page.mouse.move(1,1);
 await page.screenshot({path:`${out}/rank-zoom.png`});
 // Keep the masked in-scene variants and also exercise real independent window layers.
 const oldSelections = ['SelectNewPaiWeiGeneralWindow', 'PWRandomSelectGeneralWindow', 'PWStandardSelectGenralWindow'];
 for (const windowed of [false, true]) for (const kind of windowed ? oldSelections : ['scene-bp', ...oldSelections]) {
  await page.evaluate(({kind, windowed}) => {
   const host = windowed ? Laya.stage.addChild(new Laya.Sprite()) : scene;
   if (windowed) {
    host.name = 'WindowLayer'; host.layerOrder = 4; host.pos(20, 10); host.scale(.9, .9);
   }
   window.selection = new Laya.Sprite(); selection.name = kind;
   host.addChild(selection);
   if (kind === 'scene-bp') scene.selectGeneralView = selection;
   // Deliberately zero-sized parent, as native BP children draw their own bounds.
   if (kind === 'scene-bp') {
    // Native BP has a full-screen background; only the actual pick regions fade panels.
    selection.size(1280, 800); selection.graphics.drawRect(0, 0, 1280, 800, '#182321');
    const item = new Laya.Sprite(); item.pos(800, 80); item.size(400, 500);
    item.graphics.drawRect(0, 0, 400, 500, '#a33456'); selection.addChild(item); selection.selectGeneralItem0 = item;
   } else selection.graphics.drawRect(800, 80, 400, 500, '#a33456');
   tick();
  }, {kind, windowed});
  await page.waitForTimeout(150);
  const selecting = await page.evaluate(() => {
   const panels = statCards();
   return { count: panels.length, visible: panels.every(p => p.visible && p.alpha === 1),
    unaffected: panels.some(p => !p._children[1].visible && !p._children[0].mask),
    partial: panels.some(p => p._children[1].visible && p._children[1].alpha === .5 && p._children[0].mask && p._children[1].mask),
    panels: panels.map(p => {
     const a = p.localToGlobal(new Laya.Point(0, 0)), b = p.localToGlobal(new Laya.Point(p.width, 0));
     return { x: a.x, y: a.y, width: b.x - a.x };
    }) };
  });
  assert.equal(selecting.count, 3); assert.equal(selecting.visible, true); assert.equal(selecting.partial, true); assert.equal(selecting.unaffected, true);
  assert.ok(selecting.panels.every((p, i) => ['x','y','width'].every(k => Math.abs(p[k] - zoomed[i][k]) < .001)), 'scene transform preserves rendered geometry');
  assert.deepEqual(await values(), zoomed, 'partial transparency preserves exact layout coordinates');
  const shot = await page.screenshot({ path: `${out}/selection-${windowed ? 'window' : 'layer'}-${kind}.png` });
  const pixel = await page.evaluate(async data => {
   const image = new Image(); image.src = 'data:image/png;base64,' + data; await image.decode();
   const target = document.createElement('canvas'); target.width = 1280; target.height = 800;
   target.getContext('2d').drawImage(image, 0, 0);
   return [...target.getContext('2d').getImageData(800, 120, 1, 1).data];
  }, shot.toString('base64'));
  if (windowed) assert.deepEqual(pixel, [163, 52, 86, 255], 'an independent selection window fully covers the card');
  else assert.notDeepEqual(pixel, [163, 52, 86, 255], 'overlap retains translucent player information above in-scene selection');
  await page.evaluate(windowed => {
   const host = selection.parent;
   selection.destroy(true); scene.selectGeneralView = null; tick();
   // Removing native UI must not destroy the now-restored panel resources.
   if (windowed) host.destroy(true);
   tick();
  }, windowed);
  assert.equal((await values()).length, 3);
  assert.ok(await page.evaluate(() => statCards().every(n => !n._children[0].mask && !n._children[1].visible)), 'closing selection restores full opacity');
  assert.deepEqual(await values(), zoomed);
 }
 await page.evaluate(() => { tableLayer.scrollRect = null; tableLayer.pos(0, 0); tableLayer.scale(1, 1); tick(); });
 assert.deepEqual(await values(), panels, 'restoring the original zoom restores every initial placement');
 await page.evaluate(() => changeTheme({ bg: '#f3f0e8', surface: '#fffcf5', raised: '#eee8dd', text: '#302c25', muted: '#6b6254', accent: '#997424', border: '#b9a986', scheme: 'light' }));
 await page.waitForTimeout(300); await page.screenshot({ path: `${out}/rank-light.png` });
 for (const name of ['rank-right','rank-left','landlord','farmer-left','farmer-right']) {
  await page.evaluate(name => layout(name), name); await page.waitForTimeout(350);
  panels = await values(); assert.equal(panels.length, name.startsWith('rank') ? 3 : 2);
  const bars = await page.evaluate(() => window.bars.filter(b => b.visible).map(b => ({x:b.x,y:b.y,width:b.width,height:b.height})));
  for (const p of panels) for (const b of bars) assert.ok(p.x+p.width<=b.x || p.x>=b.x+b.width || p.y+p.height<=b.y || p.y>=b.y+b.height, name+' avoids live side hand strip');
  await page.screenshot({ path: `${out}/layout-${name}.png` });
 }
 await page.evaluate(() => layout('landlord'));
 await page.evaluate(() => { seats[1].seat.PlayerInfo.ddz_score = 2386; modeId = 148; session++; });
 await page.waitForFunction(() => calls.filter(c => c.tab === 9).length === 2); await page.waitForTimeout(300);
 panels = await values();
 assert.deepEqual(panels.map(p => p.text[1]), ['胜率 62.0% · 斗地主分数 2386', '胜率 62.0% · 斗地主分数 未知']);
 await page.evaluate(() => { seats[2].seat.PlayerInfo.ddz_score = 0; tick(); });
 assert.equal((await values())[1].text[1], '胜率 62.0% · 斗地主分数 0');
 await page.evaluate(() => { seats[2].seat.PlayerInfo.ddz_score = 15721; tick(); });
 assert.ok(panels.some(p => p.text[2] === '地主胜率 72% · 农民胜率 56%'));
 assert.ok(panels.some(p => p.text[3] === '3连胜'), 'redacted hundred records recover streak when recent cache is empty');
 await page.screenshot({ path: `${out}/ddz.png` });
 await page.evaluate(() => { window.marked = true; tick(); });
 const markedCards = await values();
 assert.equal(markedCards.length, 2, 'top DDZ seats retain both warning cards');
 assert.ok(markedCards.every(card => card.height > 160));
 await page.waitForTimeout(160);
 await page.screenshot({ path: `${out}/ddz-warnings.png` });
 await page.evaluate(() => { marked = false; tick(); });
 const landlordToggle = await togglePoint();
 await page.mouse.click(landlordToggle.x, landlordToggle.y, { delay: 80 });
 await page.mouse.move(1, 1);
 const landlordDot = await checkCompact(2, false);
 assert.deepEqual(landlordDot, landlordToggle, 'the left DDZ dot stays outside the pair and on its card side');
 await page.screenshot({ path: `${out}/ddz-collapsed.png` });
 const rightButton = page.locator('[data-sgs-player-stats-toggle]').nth(1);
 await rightButton.focus(); await page.keyboard.press('Space'); await rightButton.blur();
 const pair = await values();
 assert.deepEqual(pair.map(({x,y,width,height}) => [x,y,width,height]), [[328,26,28,28],[729,26,28,28]]);
 await page.screenshot({ path: `${out}/ddz-both-collapsed.png` });
 await page.mouse.click(pair[1].x + 14, pair[1].y + 14, { delay: 80 });
 assert.equal(await rightButton.getAttribute('aria-expanded'), 'true');
 assert.equal(await firstButton.getAttribute('aria-expanded'), 'false');
 await page.mouse.click(landlordDot.x, landlordDot.y, { delay: 80 });
 assert.equal(await firstButton.getAttribute('aria-expanded'), 'true');
 for (const name of ['landlord', 'farmer-left', 'farmer-right']) {
  await page.evaluate(name => layout(name), name); await page.waitForTimeout(300);
  const cards = await values(); assert.equal(cards.length, 2);
  assert.ok(cards.every(p => p.text[2] === '地主胜率 72% · 农民胜率 56%'));
  assert.ok(await page.evaluate(() => statCards().every(n=>n._children[0]._children.filter(c=>c instanceof Laya.Text).every(t=>t.textWidth<=t.width))), 'DDZ text fits');
  await page.screenshot({ path: `${out}/ddz-${name}.png` });
 }
 await page.evaluate(() => {
  const ui = seats[2];
  ui.seatAvatar.x = 870;
  bars[2].visible = false;
  delete ui.otherTopManager.handCardSpr;
  session++; tick();
 });
 const farmerCard = async () => (await values()).find(p => p.text[0] === '玩家123456782');
 const geometry = ({ x, y, width }) => ({ x, y, width });
 const originalCard = await farmerCard();
 assert.ok(originalCard.x + originalCard.width < 870, 'farmer card initially appears to the left');
 await page.screenshot({ path: `${out}/ddz-position-initial.png` });
 await page.evaluate(card => {
  const tip = new Laya.Sprite();
  tip.pos(card.x + card.width - 30, card.y + 8); tip.size(26, 160);
  tip.graphics.drawRect(0, 0, 26, 160, '#7a6147');
  Laya.stage.addChild(tip);
  seats[2].otherTopManager.proptip = tip;
  tick();
 }, geometry(originalCard));
 assert.deepEqual(geometry(await farmerCard()), geometry(originalCard), 'a new native tip cannot move the card across the portrait');
 await page.screenshot({ path: `${out}/ddz-position-with-tip.png` });
 await page.evaluate(() => { seats[2].seatAvatar.visible = false; tick(); });
 assert.equal(await farmerCard(), undefined);
 await page.evaluate(() => { seats[2].seatAvatar.visible = true; tick(); });
 assert.deepEqual(geometry(await farmerCard()), geometry(originalCard), 'temporary portrait hiding preserves the first position');
 const farmerButton = page.getByRole('button', { name: /玩家123456782/ });
 await farmerButton.focus();
 await page.keyboard.press('Enter');
 assert.equal(await farmerButton.getAttribute('aria-expanded'), 'false');
 await page.keyboard.press('Enter');
 assert.deepEqual(geometry(await farmerCard()), geometry(originalCard), 'reopening the card restores its original position');
 await page.evaluate(() => { session++; tick(); });
 assert.notDeepEqual(geometry(await farmerCard()), geometry(originalCard), 'a new battle can pick a new position around a tip already on screen');
 await page.evaluate(() => {
  const ui = seats[2], hand = bars[2];
  ui.otherTopManager.proptip.destroy(true);
  delete ui.otherTopManager.proptip;
  ui.seatAvatar.pos(855, 340);
  hand.pos(790, 350); hand.visible = true;
  ui.otherTopManager.handCardSpr = hand;
  const sidebar = new Laya.Sprite();
  sidebar.pos(1012, 18); sidebar.size(268, 620);
  sidebar.graphics.drawRect(0, 0, 268, 620, '#282a25', '#7b725d', 1);
  const title = new Laya.Text();
  title.text = '牌局记录'; title.color = '#eee3cc'; title.fontSize = 16; title.pos(12, 10); sidebar.addChild(title);
  Laya.stage.addChild(sidebar); scene.rightView = sidebar;
  modeId = 149; lampsExpected = true; session++; tick();
 });
 const beforeLamps = await farmerCard();
 assert.equal(beforeLamps.text[1], '胜率 62.0% · 斗地主分数 15721');
 assert.ok(beforeLamps.x + beforeLamps.width < 790,
  `the DDZ card stays inside the playfield, clear of the side hand: ${JSON.stringify(geometry(beforeLamps))}`);
 assert.equal(beforeLamps.height, 110, 'statistics already show while lamps are loading');
 assert.ok((await values()).every(card => card.x + card.width < 1012), 'no DDZ card extends into the native sidebar');
 await page.evaluate(() => {
  lampRows = Array.from({ length: 10 }, (_, i) => ({ name: '武将' + i, status: i < 3 ? 'owned' : 'missing', tip: '演练将灯' + i }));
  tick();
 });
 const withLamps = await farmerCard();
 assert.equal(withLamps.height, 204);
 assert.deepEqual(geometry(withLamps), geometry(beforeLamps), 'late lamps fill the reserved space without moving the card');
 assert.ok(withLamps.y + withLamps.height <= 512, 'the full card clears the hand strip below the portrait');
 await page.screenshot({ path: `${out}/ddz-inward-with-sidebar.png` });
 await page.evaluate(() => { marked = true; tick(); });
 const markedLamps = await farmerCard();
 assert.ok(markedLamps.height > 260 && markedLamps.y + markedLamps.height <= 512);
 assert.ok(await page.evaluate(() => statCards().some(card => {
  const lamps = card.getChildByName('sgs-player-lamps'), band = card.getChildAt(0).getChildByName('sgs-report-warning');
  return card.visible && lamps && band.visible && lamps.y > band.y + band.height;
 })));
 await page.waitForTimeout(160);
 await page.screenshot({ path: `${out}/ddz-warnings-lamps.png` });
 await page.evaluate(() => { marked = false; tick(); });
 await page.evaluate(() => { scene.rightView.destroy(true); delete scene.rightView; lampRows = null; lampsExpected = false; });
 await page.evaluate(() => {
  seats.forEach(ui => { ui.seat.Figure = 0; ui.DisplayLocation = 'Top'; });
  layout('landlord');
 });
 const beforeBidding = geometry(await farmerCard());
 const biddingLandlordButton = page.getByRole('button', { name: /玩家123456781/ });
 await biddingLandlordButton.focus();
 await page.keyboard.press('Enter');
 assert.equal(await biddingLandlordButton.getAttribute('aria-expanded'), 'false');
 await page.evaluate(() => {
  seats[0].seat.Figure = seats[2].seat.Figure = 3; seats[1].seat.Figure = 1;
  tick();
 });
 assert.deepEqual(geometry(await farmerCard()), beforeBidding, 'revealing the landlord alone does not move a card');
 await page.evaluate(() => {
  const moves = [[seats[1], 'Top', 480, 18], [seats[2], 'Right', 875, 340]];
  for (const [ui, location, x, y] of moves) {
    ui.DisplayLocation = location;
    ui.seatMoveTween = Laya.Tween.to(ui.seatAvatar, { x, y }, 500, Laya.Ease.sineInOut,
      Laya.Handler.create(null, () => { ui.seatMoveTween = null; }));
  }
  tick();
 });
 await page.waitForFunction(() => seats[2].seatMoveTween && seats[2].seatAvatar.y > 70);
 assert.deepEqual(geometry(await farmerCard()), beforeBidding, 'card stays at its first location during the native seat tween');
 await page.waitForFunction(() => !seats[1].seatMoveTween && !seats[2].seatMoveTween);
 await page.evaluate(() => tick());
 const afterBidding = geometry(await farmerCard());
 assert.equal((await farmerCard()).text[1], '胜率 62.0% · 斗地主分数 15721');
 assert.notDeepEqual(afterBidding, beforeBidding, 'card moves once after the native seats have reached their final locations');
 assert.ok(afterBidding.x + afterBidding.width < 875 && Math.abs(afterBidding.y - 340) <= 32, 'card is beside the new farmer portrait');
 assert.equal(await biddingLandlordButton.getAttribute('aria-expanded'), 'false', 'reseating preserves manual collapse');
 await biddingLandlordButton.focus();
 await page.keyboard.press('Enter');
 assert.equal(await biddingLandlordButton.getAttribute('aria-expanded'), 'true', 'the collapsed card can reopen at its new position');
 await page.screenshot({ path: `${out}/ddz-after-bidding.png` });
 await page.evaluate(() => {
  seats[2].DisplayLocation = 'Left'; seats[2].seatAvatar.pos(18, 445); tick();
 });
 assert.deepEqual(geometry(await farmerCard()), afterBidding, 'later seat changes cannot reopen the placement for this match');
 await page.evaluate(() => seats.forEach(ui => { ui.seat.Figure = 0; delete ui.DisplayLocation; }));
 await page.evaluate(() => {
  changeTheme({});
  seats[1].seat.PlayerInfo.ddz_score = -2147483648;
  layout('landlord');
  seats[1].seatAvatar.x = 230; session++; tick();
  mgr.winRateDic.get('123456781_9').WinCount = 100; tick();
 });
 const narrow = (await values())[0];
 assert.equal(narrow.width, 208);
 assert.equal(narrow.text[1], '胜率 100.0% · 斗地主分数 -2147483648');
 assert.ok(await page.evaluate(() => statCards()[0].getChildAt(0)._children.filter(c => c instanceof Laya.Text).every(t => t.textWidth <= t.width)), 'signed score fits the narrow DDZ card');
 assert.ok(await page.evaluate(() => statCards().every(card => {
  const line = card.getChildAt(0)._children.filter(c => c instanceof Laya.Text)[1];
  return line._lines.length === 1 && line._lines[0] === line.text;
 })), 'Laya renders every digit of the score');
 await page.screenshot({ path: `${out}/ddz-score-narrow.png` });
 await page.evaluate(() => layout('single'));
 await page.evaluate(() => { modeId = 160; session++; });
 await page.waitForFunction(() => calls.filter(c => c.tab === 12).length === 2); await page.waitForTimeout(300);
 assert.ok((await values()).some(p => p.text[1] === '胜率 62.0%'));
 assert.ok((await values()).some(p => p.text[2] === '3连胜'), 'single-rider redacted records retain outcome streak');
 await page.screenshot({ path: `${out}/single.png` });
 await page.evaluate(() => { modeId = 74; }); await page.waitForTimeout(300); assert.equal((await values()).length, 0);
 const before = await page.evaluate(() => calls.length); await page.waitForTimeout(600); assert.equal(await page.evaluate(() => calls.length), before);
 await page.evaluate(() => { modeId = 160; tick(); });
 await page.waitForTimeout(800);
 assert.ok((await values()).length > 0);
 const soloToggle = await togglePoint();
 await page.touchscreen.tap(soloToggle.x, soloToggle.y);
 const soloDot = await checkCompact(1, true);
 assert.deepEqual(soloDot, soloToggle, 'right-hand card has a leading toggle aligned with its dot');
 await page.screenshot({ path: `${out}/single-collapsed.png` });
 // The native shop must occlude player information, including its currency strip.
 await page.evaluate(() => {
  window.shop = new Laya.Sprite(); shop.name = 'RogueLike1v1GameShopWindow';
  shop.graphics.drawRect(0, 0, 1280, 500, '#4a3826');
  const title = new Laya.Text(); title.text = '虎符商店    虎符 128'; title.fontSize = 30; title.color = '#f3d892'; title.pos(260, 80); shop.addChild(title);
  Laya.stage.addChild(shop); tick();
 });
 assert.equal(await page.evaluate(() => statCards().length), 0);
 assert.equal(await firstButton.count(), 0);
 await page.screenshot({ path: `${out}/single-shop.png` });
 await page.evaluate(() => { shop.visible = false; tick(); });
 assert.deepEqual(await checkCompact(1, true), soloDot);
 await page.touchscreen.tap(soloDot.x, soloDot.y);
 assert.equal(await firstButton.getAttribute('aria-expanded'), 'true');
 await page.touchscreen.tap(soloToggle.x, soloToggle.y);
 await checkCompact(1, true);
 await page.evaluate(() => { shop.destroy(true); session++; tick(); });
 assert.equal(await page.locator('[data-sgs-player-stats-toggle][aria-expanded=false]').count(), 0, 'new battle resets compact cards');
 await page.evaluate(() => { account = 999; modeId = 132; session++; tick(); });
 assert.ok(await page.evaluate(() => statCards().length > 0));
 await page.evaluate(() => { scene.removeSelf(); tick(); });
 assert.equal(await firstButton.count(), 0, 'detached scene leaves no keyboard targets');
 assert.equal(await page.evaluate(() => Laya.stage.numChildren), 1, 'no fallback stats layer on stage');
 await page.evaluate(() => { tableLayer.addChild(scene); tick(); });
 assert.ok(await page.evaluate(() => statCards().length > 0));
 await page.evaluate(() => { scope.dispose(); scope.dispose(); });
 assert.equal(await page.evaluate(() => scene.getChildByName('sgs-player-stats-layer')), null);
 await page.waitForTimeout(300); assert.equal((await values()).length, 0);
 assert.equal(await firstButton.count(), 0);
 assert.deepEqual(errors, []);
 await writeFile(`${out}/report.json`, JSON.stringify({ passed: true, errors, checks: ['native record request methods replay', 'current-season response', 'official raw rank config schema', 'three mode whitelist', 'combined hundred rate', 'streak order', 'robot no query', 'hand-strip no intersection', 'dark/light Laya render', 'in-scene ranked selection retains partial masks, three independent window variants win rendered overlap pixels',
   'DDZ native score getter, missing, zero, late updates, narrow signed score, both modes and reseating',
   'animation, window, top UI and prompt layers cover the controls and receive clicks at default zOrder',
   'native zoom respects scene clipping, clears portraits, keeps +/- aligned and restores original layout',
   'clipped dot tries another visible spot, simultaneous DDZ dots stay outside their paired seats',
   'scene detach and disposal release native layer and keyboard controls', 'viewport clipping hides only clipped panels and restores their exact positions', 'DDZ cards keep their first position across late native tips, temporary hiding and collapse until the next battle', 'DDZ cards stay in the playfield and clear of the sidebar and hand while late lamps fill the reserved space', 'DDZ cards relayout only once after the landlord seat tween ends and preserve collapse state', 'independent collapse with mouse, keyboard and touch', 'collapsed dots hug the matching portraits on both sides and follow seat movement', 'single-rider shop hides and restores compact card', 'account/session cleanup', 'other mode no queries', 'dispose'] }, null, 2));
 console.log('Player statistics browser checks passed.');
} finally { await browser.close(); }
