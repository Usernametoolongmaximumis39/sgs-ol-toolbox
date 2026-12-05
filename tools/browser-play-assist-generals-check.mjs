import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const output = resolve('test-results/play-assist-generals');
await mkdir(output, { recursive: true });
const client = await readFile(process.env.SGS_CLIENT_SOURCE || resolve('test-results/reference/client-static/sgsGame_a.js'), 'utf8');
function nativeHpLayout(size) {
  const init = client.indexOf(`this.hpBgRes="blood_bg_${size}"`);
  const start = client.indexOf('layout(){', init);
  const last = 'this.layoutBloodText()}';
  const end = client.indexOf(last, start);
  assert.ok(init >= 0 && start > init && end > start && end - start < 1000, `native ${size} health-bar layout`);
  return client.slice(start, end + last.length);
}
const nativeJiyu = /class \w+ extends \w+\{recordData=\[0,0,0,0,0,0,0\];selectMax=0;.*?(UpdateRoleDataResponse\(.*?)(?=GetResponser\()/s.exec(client)?.[1];
const nativeSkillSize = /adjustLabelSize\(\)\{[^}]+\}/.exec(client)?.[0];
const nativeSkillLayout = /changeLayout\(\)\{this\._layoutChanged=!1;let t=this\._labelPadding;[^}]+\}/.exec(client)?.[0];
assert.ok(nativeJiyu && nativeSkillSize && nativeSkillLayout, 'native JiYuXin update and button label layout');
const nativeOwnSkillRow = /layoutSkillItems\(\)\{let \w+=2,\w+=this\.selfSkillItems\.length,.*?this\.layoutStateIcons\(\),this\.layoutExtraSkillItems\(\)\}/s.exec(client)?.[0];
const nativeOwnSeatBounds = /get ZhuSeatX\(\)\{return this\.x\+this\.width-this\.unscaledWidth\*\w+\.PCGenSelfSeatScale-10\}get ZhuSeatY\(\)\{[^}]+\}/.exec(client)?.[0];
assert.ok(nativeOwnSkillRow && nativeOwnSeatBounds, 'classic native portrait anchor and main skill grid');
const nativeStateUI = /updateSeatState\(t\)\{let i;if\(t\.IsZhanFaState&&this\.rogue1v1ZhanFaContainer.*?(?=delMultiState\(t\)\{)/s.exec(client)?.[0];
const nativeStateLayout = /layoutStateIcons\(\)\{let t=this\.miconSx.*?(?=stateCardStateSort\()/s.exec(client)?.[0];
const nativeStateText = /SetSeatState\(t,i\)\{this\.playerSeat=t,this\.seatState=i,this\.textField\.innerHTML=i\.ShowText[^}]+\}/.exec(client)?.[0];
assert.ok(nativeStateUI && nativeStateLayout && nativeStateText, 'native seat text marker renderer and layout');
function contrast(ink, surface) {
  const luminance = hex => hex.slice(1).match(/../g).map(channel => {
    const level = parseInt(channel, 16) / 255;
    return level <= .04045 ? level / 12.92 : ((level + .055) / 1.055) ** 2.4;
  }).reduce((sum, level, i) => sum + level * [.2126, .7152, .0722][i], 0);
  return (luminance(ink) + .05) / (luminance(surface) + .05);
}
const bundle = await build({
  stdin: { contents: `export {createRuntime} from './src/plugins/play-assist/runtime.js';
    export {ResourceScope} from './src/core/resources.js';
    export {DEFAULT_NATIVE_PALETTE} from './src/ui/native-theme.js';`, resolveDir: process.cwd() },
  bundle: true, write: false, format: 'iife', globalName: 'AssistGenerals',
});
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 960, height: 640 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
try {
  await page.setContent('<body style="margin:0"></body>');
  await page.addScriptTag({ path: process.env.SGS_LAYA_CORE || resolve('../小抄屏蔽服务器/公告语料整理/临时/laya.core.min.js') });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.addScriptTag({ content: `window.hpLayouts = [{${nativeHpLayout('s')}},{${nativeHpLayout('b')}}];` });
  await page.addScriptTag({ content: `
    window.NativeJiyuSkill = class extends (class { UpdateRoleDataResponse() {} }) {
      SkillId = 7178; recordData = [0,0,0,0,0,0,0];
      ${nativeJiyu}
    };
    window.nativeSkillLayout = { ${nativeSkillLayout} };
    window.nativeSkillSizing = openPC => {
      const jni = { IsOpenPCGenSeat: openPC };
      return { ${nativeSkillSize.replace(/([\w$]+)\.IsOpenPCGenSeat/, 'jni.IsOpenPCGenSeat')} };
    };` });
  await page.addScriptTag({ content: `(() => {
    const SkillItem = { MIN_WIDTH: 58, MIN_HEIGHT: 26 };
    const gameStage = { get gameWidth() { return Laya.stage.width; }, Game_Scene_right: 0 };
    const seatView = { COUNTRYWAR_SELF: 1 };
    const clientSettings = { IsOpenPCGenSeat: false, PCGenSelfSeatScale: 1 };
    window.layoutOwnSkillRow = ({ ${nativeOwnSkillRow
      .replace(/\w+\.(MIN_WIDTH|MIN_HEIGHT)\b/g, 'SkillItem.$1')
      .replace(/\w+\.(gameWidth|Game_Scene_right)\b/g, 'gameStage.$1')
      .replace(/\w+\.COUNTRYWAR_SELF\b/g, 'seatView.COUNTRYWAR_SELF')} }).layoutSkillItems;
    window.ownSeatAnchor = Object.getOwnPropertyDescriptors({ ${nativeOwnSeatBounds
      .replace(/\w+\.(IsOpenPCGenSeat|PCGenSelfSeatScale)\b/g, 'clientSettings.$1')
      .replace('}get ZhuSeatY', '}, get ZhuSeatY')} });
  })();` });
  await page.addScriptTag({ content: `(() => {
    const rE = class {}, SM = class {}, b4i = class {}, DM = { Right: 1 };
    class TM extends Laya.Sprite {
      originWidth = 42;
      constructor() {
        super();
        this.height = 18;
        this.textField = this.addChild(new Laya.Text());
        this.textField.fontSize = 12;
        this.textField.color = '#FFEFAD';
        this.textField.y = 2;
        Object.defineProperties(this.textField, {
          innerHTML: { set(value) { this.text = value; } },
          contextWidth: { get() { return this.textWidth; } },
        });
        this.bg = { set width(value) { this.owner.graphics.clear(); this.owner.graphics.drawRect(0, 0, value, 18, '#423722', '#a58b56'); }, owner: this };
      }
      ${nativeStateText}
    }
    window.nativeJiyuStateUI = { ${nativeStateUI}, ${nativeStateLayout} };
  })();` });
  await page.evaluate(() => {
    Laya.init(960,640);
    Laya.stage.bgColor = '#172322';
    const { ResourceScope, DEFAULT_NATIVE_PALETTE: palette, createRuntime } = AssistGenerals;
    const scope = new ResourceScope(), saved = new Map();
    const themeListeners = new Set();
    const nativeTheme = {
      palette,
      watch(fn) { themeListeners.add(fn); fn(this.palette); return () => themeListeners.delete(fn); },
    };
    window.setThemeBackground = bg => {
      nativeTheme.palette = { ...palette, bg };
      for (const fn of themeListeners) fn(nativeTheme.palette);
    };
    window.options = { tianshuAssist: true, quanyuAssist: true, zhuohunAssist: true };
    window.proxy = new Laya.EventDispatcher();
    const ged = new Laya.EventDispatcher();
    function sprite(parent, name, x, y, w, h) {
      const node = new Laya.Sprite();
      node.name = name; node.pos(x,y); node.size(w,h); parent.addChild(node);
      return node;
    }
    function label(parent, text, x, y, color = '#ece7d8') {
      const node = new Laya.Text();
      node.text = text; node.fontSize = 14; node.color = color; node.pos(x,y); parent.addChild(node);
      return node;
    }
    function showHp(ui) {
      const bar = ui.hpbarManager, bg = bar.gradeHpBg;
      const {Hp: hp, MaxHp: max, IsSelf: mine} = ui.seat;
      const compact = max > 5, count = compact ? 1 : max;
      bar.MaxValue = max;
      bar.height = compact ? (mine ? 100 : 70) : count * bar.bloodHei + (count - 1) * bar.gap + 2 * bar.top;
      bg.size(mine ? 24 : 18, bar.height);
      bg.pos(146 - bg.width, 172 - bg.height);
      bg.graphics.clear();
      bg.graphics.drawRect(0,0,bg.width,bg.height,'#24231c','#807457',1);
      for (const pip of bar.bloodArr) pip.destroy();
      const hpColor = hp <= Math.floor(max / 3) ? '#dc5656' : hp <= Math.floor(2 * max / 3) ? '#e0a43a' : '#69b761';
      bar.bloodArr = Array.from({ length: count }, (_, i) => {
        const pip = sprite(bg, `hp-${i + 1}`, 0, 0, bg.width - 2 * bar.bloodX, bar.bloodHei);
        pip.graphics.drawCircle(pip.width / 2, pip.height / 2, Math.min(pip.width, pip.height) * .34, i < hp ? hpColor : '#68645b');
        pip.posInteger = pip.pos.bind(pip);
        Object.defineProperties(pip, {
          renderY: { get: () => bg.y + pip.y * bg.scaleY },
          renderScaleY: { get: () => bg.scaleY },
        });
        return pip;
      });
      bar.bloodText.text = `${hp}\n/\n${max}`;
      bar.bloodText.visible = compact;
      hpLayouts[Number(mine)].layout.call(bar);
    }
    function seat(index, x, name, mine) {
      const ui = sprite(Laya.stage, name, x, 118, 146, 172);
      const avatar = ui.seatAvatar = sprite(ui, 'avatar', 0,0,146,172);
      avatar.graphics.drawRect(0,0,146,172,'#223431','#516760',1);
      ui.portraitName = label(avatar,name,12,12);
      ui.stateContainer = sprite(ui,'state',0,0,146,172);
      ui.stateContainer.mouseThrough = true;
      ui.seat = {Index:index, IsSelf:mine, Hp:3, MaxHp:3, HasSkill:id=>mine && id===3870};
      const render = sprite(ui, 'hp-render', 0,0,146,172), bg = sprite(render,'hp-bg',0,0,1,1);
      Object.defineProperties(bg, {
        renderX: { get: () => bg.x }, renderY: { get: () => bg.y },
        renderScaleX: { get: () => bg.scaleX }, renderScaleY: { get: () => bg.scaleY },
      });
      ui.hpbarManager = {
        render, gradeHpBg: bg, bloodArr: [], bloodText: label(bg,'',5,mine ? 32 : 21),
        visible: true, top: 6, bloodHei: mine ? 26 : 14, gap: mine ? 5 : 3, bloodX: mine ? 1 : 3,
        layoutBloodText() {},
      };
      showHp(ui);
      return ui;
    }
    window.selfUI = seat(0, 703, '魔张飞', true);
    selfUI.y = 395;
    window.targetUI = seat(1, 358, '曹操', false);
    selfUI.cardContainer = {cardUis:[]}; selfUI.skillItems = [];
    const selector = selfUI.spellSelector = sprite(Laya.stage,'native-spell-selector',284,333,392,34);
    selector.visible = false;
    selector.graphics.drawRect(0,0,392,34,'#29251c','#927a54',1);
    label(selector,'权御 · 请选择一项效果',12,8);
    const choice = sprite(selector,'option',261,4,125,26);
    choice.graphics.drawRect(0,0,125,26,'#403424','#927a54',1);
    label(choice,'白虹',47,4);
    window.nativeChoices = 0;
    choice.on('click', choice, () => window.nativeChoices++);
    window.canOperate = true;
    const gameContext = {CanOperationInGame:()=>window.canOperate};
    window.quan = { ID:3793, Value:0, mask:0 };
    targetUI.seat.GetSeatState = () => quan;
    targetUI.seat.GetSkillBuffInfo = () => [quan.mask];
    const old = window.official = sprite(targetUI.stateContainer,'official-quanyu',-32,25,30,30);
    old.SeatState = quan; old.mouseEnabled = true;
    old.graphics.drawCircle(15,15,14,'#1c5970','#9ecfdb',1); label(old,'辟邪',1,6);
    const adjacent = window.adjacentMark = sprite(targetUI.stateContainer,'next-state',-32,25,30,30);
    adjacent.graphics.drawCircle(15,15,14,'#384252','#a1a8bf',1); label(adjacent,'印',8,6);
    adjacent.y = -5;
    adjacent.SeatState = {ID:100};
    targetUI.layoutStateIcons = function () {
      const x = this.sideRight ? this.stateContainer.width : -32;
      old.pos(x, 25);
      adjacent.pos(x, -5);
    };
    const ownState = { ID:3793, Value:4 };
    const own = window.ownOfficial = sprite(selfUI.stateContainer,'own-quanyu',-95,-2,30,30);
    own.SeatState = ownState;
    own.graphics.drawCircle(15,15,14,'#1c5970','#9ecfdb',1); label(own,'紫电',1,6);
    selfUI.seat.GetSkillBuffInfo = () => [1 << 4 | 1 << 5 | 1 << 6];
    selfUI.seat.GetSeatState = () => ownState;
    window.clicks = 0;
    function historyButton(ui, x, y) {
      const button = sprite(ui.stateContainer,'official-history',x,y,47,23);
      button.SeatState = {ID:37937, ClickCallback:()=>window.clicks++};
      button.mouseEnabled = true;
      button.graphics.drawRect(0,0,47,23,'#3f2a1f','#b89963',1); label(button,'权御',9,4);
      return button;
    }
    window.officialButton = historyButton(targetUI,20,25);
    window.ownButton = historyButton(selfUI,10,143);
    window.scene = { SelfSeatUi:selfUI, seatContainer:{seatUIs:[selfUI, targetUI]}, ged };
    const tooltip = sprite(Laya.stage,'native-tip-fixture',0,0,144,26); tooltip.zOrder = 1000;
    tooltip.graphics.drawRect(0,0,144,26,'#252a29','#8c958f',1);
    const tooltipText = label(tooltip,'',8,5);
    tooltip.visible = false;
    ged.on('TIPS_OVER_EVENT', {}, event => {
      tooltipText.text = event.target.ToolTip; tooltip.pos(event.stageX - 30, event.stageY + 18); tooltip.visible = true;
    });
    ged.on('TIPS_OUT_EVENT', {}, () => { tooltip.visible = false; });
    window.tip = tooltip;
    window.tipText = tooltipText;
    const layer = sprite(Laya.stage,'WindowLayer',0,0,960,640);
    layer.mouseThrough = true;
    const win = window.tian = sprite(layer,'TianShuWindow',76,30,807,570);
    win.visible = false; win.seat = selfUI.seat;
    win.graphics.drawRect(0,0,807,548,'#202825','#6d705b',1);
    win.selectItems = Array.from({length:3}, (_, index) => {
      const item = sprite(win, 'item' + index, 0,305,177,125);
      item.pivot(88.5,62.5); item.mouseEnabled = true;
      item.graphics.drawRect(0,0,177,125,'#334542','#7a8f86',1);
      item.selectBg = sprite(item, 'selected',0,0,177,125);
      item.selectBg.graphics.drawRect(0,0,177,125,null,'#e8c981',3);
      item.useCntTxt = label(item,'',60,-19);
      item.description = label(item,'',19,52);
      Object.defineProperties(item, {
        UseCnt: {set(value) { this.useCntTxt.text = value; }},
        SelectBgVisible: {set(value) { this.selectBg.visible = value; }},
      });
      item.on('click', item, () => { window.selectedTianshu = win.selectIds[index]; });
      return item;
    });
    win.layout = function () { this.selectItems.forEach((item, index) => { item.x = 213 + index * 194; }); };
    window.tianNativeLayout = win.layout;
    win.updateWinUI = function ({ type, ids, descriptions }) {
      this.type = type; this.selectIds = ids;
      this.selectItems.forEach((item, index) => {
        item.description.text = descriptions[index]; item.UseCnt = ''; item.SelectBgVisible = false;
      });
      this.layout();
    };
    const windows = new Map([[win.name, win]]);
    ged.on('OPEN_WINDOW', {gamePopUpWindowDict: windows}, () => {});
    window.runtime = createRuntime({
      window, scope, settings:{get:(key, fallback)=>saved.get(key) ?? fallback,set:(key,value)=>saved.set(key,value)},
      game:{ getScene:()=>scene, getSnapshot:()=>({inGame:true}), getClass:name=>name === 'GameContext' ? gameContext : null, getServerProxy:()=>proxy },
      ui:{nativeTheme}, reportError:error=>{window.failure = String(error.stack);},
    }, () => options);
    window.row = () => targetUI.stateContainer.getChildByName('sgs-play-assist-quanyu');
    window.effectIcons = (strip = row()) => strip._children.filter(icon=>icon.visible).sort((a,b)=>a.x-b.x);
    window.effectOrder = () => effectIcons().map(icon=>Number(icon.name.at(-1)));
    window.geometry = node => {
      const a = node.localToGlobal(new Laya.Point(0,0)), b = node.localToGlobal(new Laya.Point(node.width,node.height));
      return {left:a.x, right:b.x, top:a.y, bottom:b.y};
    };
    window.sideSnapshot = () => [official, adjacentMark, ownOfficial].map(node =>
      [node.x,node.y,node.width,node.height,node.alpha,node.mouseEnabled,node.visible]);
    window.hpMarks = (ui = targetUI) => ui.hpbarManager.render.getChildByName('sgs-play-assist-zhuohun');
    window.hpText = ui => hpMarks(ui)?._children.filter(label => label.visible).map(label => label.text);
    window.hpScreenGeometry = () => {
      const stage = Laya.stage;
      const screen = (label, x, y) => {
        const point = label.localToGlobal(new Laya.Point(x, y));
        point.x *= stage.clientScaleX; point.y *= stage.clientScaleY;
        return stage._canvasTransform.transformPoint(point);
      };
      return hpMarks()._children.filter(label => label.visible).map(label => {
        const top = screen(label, 0, 0), bottom = screen(label, label.width, label.height);
        const font = screen(label, 0, label.fontSize);
        return { text: label.text, textWidth: label.textWidth, fontPx: font.y - top.y, top: top.y, bottom: bottom.y,
          width: bottom.x - top.x, ink: label.color, background: label.bgColor };
      });
    };
    window.setHp = (hp, isSync = false) => {
      targetUI.seat.Hp = hp;
      showHp(targetUI);
      proxy.event('GsCUpdateHpNtf',{Protocol:{SeatID:1,HP:hp,isMaxHp:false,isSync}});
    };
    window.setMaxHp = max => {
      targetUI.seat.MaxHp = max;
      showHp(targetUI);
      proxy.event('GsCUpdateHpNtf',{Protocol:{SeatID:1,HP:max,isMaxHp:true}});
    };
    window.disposeAll = () => { runtime.dispose(); scope.dispose(); };
  });

  const sideBefore = await page.evaluate(()=>sideSnapshot());
  await page.evaluate(() => {
    options.quanyuAssist = false;
    proxy.event('MsgGameTurnNtf',{Protocol:{SeatID:0,TurnCnt:1}});
    proxy.event('GsCGamephaseNtf',{Protocol:{SeatID:0,Round:0}});
    for (const current of [2,5,1,4,6,3]) {
      quan.Value = current; quan.mask |= 1 << current;
      proxy.event('GsCUpdateRoleDataExNtf',{Protocol:{SeatID:1,IsSpell:false,DataID:8,Datas:[3793,0,current,quan.mask]}});
    }
    setHp(1);
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>[hpText(),hpText(selfUI)]), [['2','1✓'],['2','1']], 'both bars show the threshold values and jumping to red records red only');
  assert.ok(await page.evaluate(() => [targetUI, selfUI].every(ui => {
    const root = hpMarks(ui), bar = ui.hpbarManager;
    return !ui.seatAvatar.getChildByName(root.name) && !root.mouseEnabled && root._children.every((mark, i) => {
      const tag = mark.localToGlobal(new Laya.Point(mark.width, mark.height / 2));
      const pip = bar.bloodArr[1 - i].localToGlobal(new Laya.Point(0, bar.bloodHei / 2));
      return tag.x < pip.x && pip.x - tag.x < 6 && Math.abs(tag.y - pip.y) < .01;
    });
  })), 'both seats follow the native pip centers without intercepting input');
  const targetClip = { x: 346, y: 106, width: 175, height: 196 };
  await page.screenshot({ path: resolve(output,'zhuohun-hp-pips.png'), clip: targetClip });
  await page.evaluate(() => { setHp(2); runtime.tick(); });
  assert.deepEqual(await page.evaluate(()=>hpText()), ['2✓','1✓']);
  await page.screenshot({ path: resolve(output,'quanyu-stock-card-button.png') });
  await page.evaluate(() => { options.quanyuAssist = true; runtime.tick(); });
  assert.deepEqual(await page.evaluate(()=>effectOrder()), [3,6,4,1,5,2]);
  assert.deepEqual(await page.evaluate(()=>hpText()), ['2✓','1✓']);
  assert.deepEqual(await page.evaluate(()=>sideSnapshot()),sideBefore,'side marks keep their exact geometry and interaction');
  assert.deepEqual(await page.evaluate(()=>[official.alpha,officialButton.alpha,ownButton.alpha]), [1,0,0]);
  assert.deepEqual(await page.evaluate(() => {
    const active = row().getChildByName('sgs-quanyu-3');
    const own = selfUI.stateContainer.getChildByName('sgs-play-assist-quanyu');
    const current = own.getChildByName('sgs-quanyu-4'), before = own.getChildByName('sgs-quanyu-6');
    return [row().x + active.x, row().y + active.y, official.height, adjacentMark.y,
      own.x + current.x, own.y + current.y, own.x + before.x, own.y + before.y];
  }), [4,25,30,-5,10,143,58,143], 'both seats use one horizontal strip near the stock button');
  assert.ok(await page.evaluate(() => {
    const icons = effectIcons(), portrait = geometry(targetUI.seatAvatar);
    return icons.length === 6 && icons.every(icon => icon.y === 0 && icon.width === 22
      && geometry(icon).left >= portrait.left && geometry(icon).right <= portrait.right);
  }), 'all six full-size icons fit the native portrait');
  if (process.env.SGS_QUANYU_PORTRAIT) {
    const art = await readFile(process.env.SGS_QUANYU_PORTRAIT);
    await page.evaluate(async data => {
      const avatar = targetUI.seatAvatar;
      await new Promise(done => avatar.graphics.loadImage(data, 0, 0, avatar.width, avatar.height, done));
      avatar.getChildAt(0).text = '魔孙权';
    }, 'data:image/png;base64,' + art.toString('base64'));
  }
  const portraitClip = { x: 358, y: 118, width: 146, height: 172 };
  await page.screenshot({ path: resolve(output,'quanyu-color-22.png'), clip: portraitClip });
  const quanyuColors = [];
  for (const [size, bg] of [[22,'#171b1d'], [14,'#faf6ee']]) {
    const samples = await page.evaluate(({size, bg}) => {
      setThemeBackground(bg);
      targetUI.seatAvatar.scrollRect = size === 14 ? new Laya.Rectangle(0,0,94,172) : null;
      runtime.tick();
      return effectIcons().map(icon => {
        const [edge, plate] = icon.graphics.cmds;
        return { effect: icon.ToolTip, width: icon.width, height: icon.height,
          ink: icon.getChildAt(0).color, surface: plate.fillColor, edge: edge.fillColor };
      });
    }, {size, bg});
    assert.equal(samples.length, 6);
    assert.ok(samples.every(s => s.width === size && s.height === size && /^#[\da-f]{6}$/i.test(s.surface)));
    const accents = samples.map((s, i) => i === 0 ? s.surface : s.ink);
    assert.equal(new Set(accents).size, 6, 'each effect has its own color');
    assert.ok(samples.every((s, i) => (i === 0 ? contrast(s.surface,s.ink) : contrast(s.ink,s.surface)) >= 7),
      'current and recorded glyphs contrast against their opaque plates');
    quanyuColors.push({size, accents, samples});
  }
  assert.deepEqual(quanyuColors[0].accents, quanyuColors[1].accents, 'effect colors survive shrinking and theme changes');
  await page.screenshot({ path: resolve(output,'quanyu-color-14.png'), clip: portraitClip });
  await page.evaluate(() => {
    targetUI.seatAvatar.scrollRect = null;
    setThemeBackground('#171b1d'); runtime.tick();
  });
  await page.screenshot({ path: resolve(output,'quanyu-replaced-card-button.png') });
  const point = await page.evaluate(() => row().getChildByName('sgs-quanyu-5').localToGlobal(new Laya.Point(12,12)));
  await page.mouse.move(point.x,point.y);
  await page.waitForFunction(()=>tip.visible && tipText.text.includes('额外结算'));
  await page.screenshot({ path: resolve(output,'quanyu-zhuohun.png') });
  await page.mouse.move(640, 170, {steps: 8});
  await page.waitForFunction(()=>!tip.visible, null, {timeout: 3000});
  await page.mouse.click(point.x,point.y);
  assert.equal(await page.evaluate(()=>clicks),1,'native history entry remains clickable');
  await page.mouse.move(640, 170, {steps: 8});
  await page.evaluate(() => {
    targetUI.sideRight = true;
    targetUI.layoutStateIcons(); runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>effectOrder()), [3,6,4,1,5,2]);
  assert.deepEqual(await page.evaluate(()=>[row().x,row().y,adjacentMark.x,adjacentMark.y]), [2,25,146,-5],
    'the strip leaves a gap when native marks move to the right edge');
  await page.evaluate(() => {
    const blocker = window.blocker = new Laya.Sprite();
    blocker.pos(20,25); blocker.size(47,23).scale(1.2,1);
    blocker.graphics.drawRect(0,0,47,23,'#384252','#a1a8bf',1);
    const label = new Laya.Text();
    label.text = '其他技'; label.color = '#ece7d8'; label.pos(4,4); blocker.addChild(label);
    blocker.on('click', blocker, () => window.blockerClicks++);
    window.blockerClicks = 0;
    targetUI.stateContainer.addChild(blocker);
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>effectOrder()),[3,6,4,1,5,2]);
  assert.ok(await page.evaluate(() => effectIcons().every(icon => {
    const a = geometry(icon), b = geometry(blocker);
    return icon.y === 0 && (a.bottom <= b.top - 2 || a.top >= b.bottom + 2 || a.right <= b.left - 2 || a.left >= b.right + 2);
  })), 'entire row avoids a scaled native skill marker without a SeatState property');
  const blockerPoint = await page.evaluate(()=>blocker.localToGlobal(new Laya.Point(12,12)));
  await page.mouse.click(blockerPoint.x,blockerPoint.y);
  assert.deepEqual(await page.evaluate(()=>[blocker.x,blocker.y,blocker.alpha,blockerClicks,clicks]),[20,25,1,1,1]);
  await page.evaluate(() => {
    const selector = selfUI.spellSelector;
    selector.visible = true;
    selector.spell = {ID:3793};
    canOperate = false;
    quan.Value = 0;
    window.beforeChoosing = row();
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>[effectOrder(),row() === beforeChoosing,officialButton.alpha,row().mouseEnabled]),
    [[3,6,4,1,5,2],true,0,false], 'choosing keeps the replacement visible when native operations are paused and current effect is transiently missing');
  await page.screenshot({ path: resolve(output,'quanyu-choosing-one-row.png') });
  await page.evaluate(() => { canOperate = true; runtime.tick(); });
  const choicePoint = await page.evaluate(() => selfUI.spellSelector.getChildByName('option').localToGlobal(new Laya.Point(60,12)));
  await page.mouse.click(choicePoint.x,choicePoint.y);
  assert.deepEqual(await page.evaluate(()=>[nativeChoices,clicks,row().mouseEnabled]),[1,1,false], 'the native choice stays clickable while the strip is present');
  await page.evaluate(() => {
    selfUI.spellSelector.spell = null;
    selfUI.spellSelector.btnList = [{Data:{thisObject:{ID:3795}}}];
    quan.mask = null;
    officialButton.removeSelf();
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>[effectOrder(),row() === beforeChoosing,officialButton.alpha]), [[3,6,4,1,5,2],true,0],
    'choice buttons identify the native selector and keep the same strip through button removal');
  await page.evaluate(() => {
    targetUI.stateContainer.addChild(officialButton);
    officialButton.visible = false;
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>[effectOrder(),row() === beforeChoosing,officialButton.alpha]), [[3,6,4,1,5,2],true,0],
    'choice does not restore a temporarily hidden stock button');
  await page.evaluate(() => {
    selfUI.spellSelector.visible = false;
    canOperate = true;
    quan.mask = 126;
    quan.Value = 3;
    runtime.tick();
  });
  assert.equal(await page.evaluate(()=>row()),null,'the side mark alone cannot mount a replacement outside the choice');
  assert.deepEqual(await page.evaluate(()=>[official.height,official.alpha,officialButton.alpha]),[30,1,1]);
  await page.evaluate(() => {
    blocker.destroy();
    function effectTag(ui, id, text, x, y) {
      const tag = new Laya.Sprite();
      tag.SeatState = { ID: id };
      tag.pos(x,y).size(61,18);
      tag.graphics.drawRect(0,0,61,18,'#3f2a1f','#b89963',1);
      const label = new Laya.Text();
      label.text = text; label.color = '#ffefad'; label.pos(5,1);
      tag.addChild(label); ui.stateContainer.addChild(tag);
      tag.mouseEnabled = true;
      return tag;
    }
    window.targetEffectTag = effectTag(targetUI,37932,'无视防具',20,25);
    window.ownEffectTag = effectTag(selfUI,37933,'不可响应',10,143);
    options.quanyuAssist = false;
    runtime.tick();
  });
  await page.screenshot({ path: resolve(output,'quanyu-classic-native-labels.png') });
  await page.evaluate(() => { options.quanyuAssist = true; runtime.tick(); });
  assert.ok(await page.evaluate(()=>Boolean(row())), 'the text tag can mount a row by itself');
  assert.deepEqual(await page.evaluate(()=>[effectOrder(), targetEffectTag.alpha, ownEffectTag.alpha,
    ownButton.alpha, official.alpha, officialButton.alpha]), [[3,6,4,1,5,2],0,0,0,1,1],
    'the native text tag is also replaced when both controls coexist');
  await page.screenshot({ path: resolve(output,'quanyu-classic-effect-icons.png') });
  const classicPoint = await page.evaluate(() => effectIcons()[0].localToGlobal(new Laya.Point(8,8)));
  await page.mouse.move(classicPoint.x,classicPoint.y);
  await page.waitForFunction(()=>tip.visible && tipText.text.includes('无视防具'));
  await page.mouse.click(classicPoint.x,classicPoint.y);
  assert.equal(await page.evaluate(()=>clicks),1,'the unmounted history button is not invoked');
  await page.mouse.move(640, 170);
  await page.evaluate(() => { quan.Value = 0; quan.mask = null; runtime.tick(); });
  assert.deepEqual(await page.evaluate(()=>effectOrder()), [3],
    'when the buff snapshot is unavailable, only the individually verified native effect is shown');
  await page.evaluate(() => {
    quan.Value = 3; quan.mask = 126;
    targetUI.seatAvatar.scrollRect = new Laya.Rectangle(0,0,75,172);
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>[row(),targetEffectTag.alpha,targetEffectTag.mouseEnabled]),[null,1,true],
    'the native text stays visible if the portrait cannot fit the row');
  await page.evaluate(() => {
    options.quanyuAssist = false;
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>[ownEffectTag.alpha,ownEffectTag.mouseEnabled,ownButton.alpha]),[1,true,1],
    'disabling assistance restores both native controls');
  await page.evaluate(() => {
    targetEffectTag.destroy(); ownEffectTag.destroy();
    options.quanyuAssist = true;
    officialButton.visible = true;
    targetUI.seatAvatar.scrollRect = new Laya.Rectangle(0,0,112,172);
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>effectOrder()),[3,6,4,1,5,2]);
  assert.ok(await page.evaluate(() => effectIcons().every(icon => icon.width === 17 && icon.y === 0)
    && row().x + effectIcons().at(-1).x + 17 <= 112), 'all six shrink together within a clipped portrait');
  await page.evaluate(() => {
    targetUI.seatAvatar.scrollRect = null;
    targetUI.layoutStateIcons(); runtime.tick();
  });
  await page.evaluate(() => {
    proxy.event('MsgGameTurnNtf',{Protocol:{SeatID:1,TurnCnt:2}});
    proxy.event('GsCGamephaseNtf',{Protocol:{SeatID:1,Round:0}});
    setHp(3);
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>[hpText(),hpText(selfUI)]), [undefined,undefined], 'another player’s turn has no marks');
  await page.evaluate(() => {
    setMaxHp(6); setHp(6);
    proxy.event('MsgGameTurnNtf',{Protocol:{SeatID:0,TurnCnt:3}});
    proxy.event('GsCGamephaseNtf',{Protocol:{SeatID:0,Round:0}});
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>hpText()), ['4','2'], 'new turn clears history and the compressed bar shows the same labels');
  await page.evaluate(() => {
    setHp(4, true);
    const bar = targetUI.hpbarManager;
    bar.gradeHpBg.pos(137,47).scale(.72,.72);
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>hpText()), ['4','2'], 'an HP sync does not count as a color change');
  assert.deepEqual(await page.evaluate(()=>[hpMarks().x,hpMarks().y]), [137,47]);
  await page.screenshot({ path: resolve(output,'zhuohun-hp-numeric.png'), clip: targetClip });
  await page.setViewportSize({ width: 768, height: 512 });
  await page.evaluate(() => {
    Laya.stage.scaleMode = Laya.Stage.SCALE_SHOWALL;
    Laya.stage.setScreenSize(768, 512);
    setThemeBackground('#faf6ee');
    runtime.tick();
  });
  const compactTags = await page.evaluate(() => hpScreenGeometry());
  assert.ok(compactTags.every(tag => tag.fontPx >= 13.99 && tag.width >= tag.textWidth + 4));
  assert.ok(compactTags.every(tag => contrast(tag.ink, tag.background) >= 7), 'ink remains bright on the opaque background in a light theme');
  assert.ok(compactTags[1].top >= compactTags[0].bottom + .99, 'tags remain separated at a reduced viewport and seat scale');
  await page.screenshot({ path: resolve(output,'zhuohun-hp-small-viewport.png') });
  await page.setViewportSize({ width: 960, height: 640 });
  await page.evaluate(() => {
    Laya.stage.setScreenSize(960, 640);
    setThemeBackground('#171b1d');
    setMaxHp(30);
    runtime.tick();
  });
  const wideTags = await page.evaluate(() => hpScreenGeometry());
  assert.deepEqual(wideTags.map(tag => tag.text), ['20','10✓']);
  assert.ok(wideTags.every(tag => tag.width >= tag.textWidth + 4), 'multiple digits and the state glyph fit together');
  await page.evaluate(() => { setMaxHp(6); runtime.tick(); });
  await page.evaluate(() => {
    selfUI.seat.IsOutOfRound = false;
    proxy.event('MsgReconnectGame',{});
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>hpText()), ['4?','2?'], 'reconnect does not claim that unseen colors are unused');
  await page.evaluate(() => {
    proxy.event('GsCUpdateHpNtf',{Protocol:{SeatID:1,HP:2,isMaxHp:false}});
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>hpText()), ['4?','2✓'], 'a pre-model notification is retained without recording the stale color');
  await page.evaluate(() => { setHp(2); runtime.tick(); });
  assert.deepEqual(await page.evaluate(()=>hpText()), ['4?','2✓']);
  await page.evaluate(() => {
    proxy.event('GsCGamephaseNtf',{Protocol:{SeatID:0,Round:0}});
    proxy.event('MsgGameTurnNtf',{Protocol:{SeatID:0,TurnCnt:3,IsResume:true}});
    setMaxHp(2);
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>hpText()), ['1?'], 'two max HP has no positive red threshold');
  await page.evaluate(() => { targetUI.hpbarManager.gradeHpBg.visible = false; runtime.tick(); });
  assert.equal(await page.evaluate(()=>hpText()),undefined,'hiding the native health bar removes its marks');
  await page.evaluate(() => { targetUI.hpbarManager.gradeHpBg.visible = true; runtime.tick(); });
  await page.evaluate(() => {
    options.quanyuAssist = options.zhuohunAssist = false;
    tian.updateWinUI({type:1,ids:[9,1,5],descriptions:['一名角色进入濒死时','你使用牌后','准备阶段']});
    tian.visible = true;
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>[official.alpha,officialButton.alpha,Boolean(row()),Boolean(hpText())]), [1,1,false,false]);
  assert.deepEqual(await page.evaluate(()=>[official.height,adjacentMark.y,ownOfficial.width]), [30,-5,30]);
  assert.deepEqual(await page.evaluate(()=>tian.selectItems.map(item=>[item.x,item.useCntTxt.text,item.selectBg.visible])),
    [[601,'第3类型',true],[213,'第1类型',false],[407,'第2类型',false]]);
  const guide = await page.evaluate(() => {
    const root = tian.getChildByName('sgs-play-assist-tianshu');
    const panel = root.getChildByName('sgs-tianshu-effect-guide'), help = root.getChildByName('sgs-tianshu-help');
    const card = tian.selectItems[0], type = card.useCntTxt.localToGlobal(new Laya.Point(0,0));
    return { tipAt: help.localToGlobal(new Laya.Point(13,13)), bottom: panel.localToGlobal(new Laya.Point(0,panel.height)).y, typeTop: type.y };
  });
  assert.ok(guide.bottom <= guide.typeTop - 2,'effects guide leaves native type labels unobstructed');
  await page.screenshot({ path: resolve(output,'tianshu-triggers.png') });
  await page.mouse.click(guide.tipAt.x,guide.tipAt.y);
  assert.deepEqual(await page.evaluate(()=>tian.selectItems.map(item=>item.useCntTxt.text)), ['','','']);
  await page.mouse.click(guide.tipAt.x,guide.tipAt.y);
  assert.deepEqual(await page.evaluate(()=>tian.selectItems.map(item=>item.useCntTxt.text)), ['第3类型','第1类型','第2类型']);
  await page.mouse.click(76+213,30+305);
  assert.equal(await page.evaluate(()=>selectedTianshu),1,'sorted card retains native click index');
  await page.evaluate(() => {
    tian.updateWinUI({type:2,ids:[29,4,11],descriptions:['交换两人手牌','弃牌并摸等量','非锁定技失效']});
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>tian.selectItems.map(item=>item.selectBg.visible)), [true,false,true]);
  assert.equal(await page.evaluate(()=>tian.getChildByName('sgs-play-assist-tianshu').visible),false);
  await page.screenshot({ path: resolve(output,'tianshu-effects.png') });
  await page.evaluate(() => {
    options.tianshuAssist = false;
    runtime.tick();
  });
  assert.deepEqual(await page.evaluate(()=>tian.selectItems.map(item=>item.selectBg.visible)), [false,false,false]);
  assert.equal(await page.evaluate(()=>Boolean(tian.getChildByName('sgs-play-assist-tianshu'))),false);
  assert.equal(await page.evaluate(()=>tian.layout === tianNativeLayout),true);
  const jiyuResults = await page.evaluate(() => {
    tian.visible = false;
    selfUI.portraitName.text = '魔张角';
    const skill = new NativeJiyuSkill();
    const skillPanel = Laya.stage.addChild(new Laya.Sprite());
    skillPanel.name = 'native-self-skill-panel';
    function skillButton(name, model) {
      const item = skillPanel.addChild(new Laya.Sprite());
      item.Skill = model;
      item.textField = item.addChild(new Laya.Text());
      Object.assign(item.textField, { color: '#ffffff', font: 'SimSun', align: 'center', valign: 'middle' });
      item.textFieldOffsety = 0;
      Object.defineProperties(item, {
        label: { get() { return this.textField.text; }, set(value) { this.textField.text = value; } },
        labelPadding: { set(value) { this._labelPadding = value.split(','); nativeSkillLayout.changeLayout.call(this); } },
        labelSize: { get() { return this.textField.fontSize; }, set(value) { this.textField.fontSize = value; } },
        labelWidth: { get() { return this.textField.textWidth; } },
      });
      item.SetActualSize = function (width, height) {
        this.size(width, height);
        this.graphics.clear();
        this.graphics.drawRect(0, 0, width, height, '#392c25', '#987c61', 1);
        nativeSkillLayout.changeLayout.call(this);
      };
      item.label = name;
      item.labelPadding = '0,8,0,23';
      item.adjustLabelSize = nativeSkillSizing(false).adjustLabelSize;
      item.adjustLabelSize();
      return item;
    }
    const button = skillButton('济宇', skill);
    selfUI.skillItems = [button];
    options.jiyuAssist = true;
    let nativeClicks = 0;
    button.on('click', button, () => nativeClicks++);
    function snapshot() {
      runtime.tick();
      return { label: button.label, fit: button.labelWidth <= button.textField.width, padding: button._labelPadding.join(',') };
    }
    const results = [];
    for (const [width, height, originalPadding] of [[58, 26, '0,8,0,23'], [70, 32, '0,10,0,28']]) {
      button.SetActualSize(width, height);
      button.label = '济宇';
      button.labelPadding = originalPadding;
      button.adjustLabelSize = nativeSkillSizing(width === 70).adjustLabelSize;
      button.adjustLabelSize();
      skill.UpdateRoleDataResponse({ IsSpell: true, Datas: [0,0,0,0,0,0,0,0] });
      const empty = snapshot();
      skill.UpdateRoleDataResponse({ IsSpell: true, Datas: [0,0,0,0,1,1,1,0] });
      const types = snapshot();
      skill.UpdateRoleDataResponse({ IsSpell: false, Datas: [1,1,1,1,0,0,0,0] });
      const ignored = snapshot();
      skill.UpdateRoleDataResponse({ IsSpell: true, Datas: [1,1,1,1,0,0,0,0] });
      const suits = snapshot();
      skill.UpdateRoleDataResponse({ IsSpell: true, Datas: [1,1,1,1,1,1,1,0] });
      const all = snapshot();
      button.event('click');
      options.jiyuAssist = false;
      const off = snapshot();
      options.jiyuAssist = true;
      const resumed = snapshot();
      skill.UpdateRoleDataResponse({ IsSpell: true, Datas: [0,0,0,0,0,0,0,0] });
      const reset = snapshot();
      results.push({ width, originalPadding, empty, types, ignored, suits, all, off, resumed, reset });
    }
    skill.UpdateRoleDataResponse({ IsSpell: true, Datas: [1,0,1,0,0,1,0,0] });
    window.jiyuButton = button;
    const mixed = snapshot();

    // The client can have a separate seat-owned skill and rebuild the button on reconnect.
    const seatSkill = new NativeJiyuSkill();
    const seat = selfUI.seat;
    seat.GetGeneralSkill = id => id === 7178 ? seatSkill : undefined;
    seatSkill.UpdateRoleDataResponse({ IsSpell: true, Datas: [0,0,0,0,1,1,0,0] });
    button.Skill = new NativeJiyuSkill();
    button.label = '济宇';
    const attachedMidGame = snapshot();

    proxy.event('MsgReconnectGame', {});
    seat.IsAiControl = true;
    button.Skill = new NativeJiyuSkill();
    button.label = '济宇';
    seatSkill.UpdateRoleDataResponse({ IsSpell: true, Datas: [0,0,0,0,0,0,0,0] });
    const roleData = data => ({ bspell: true, id: 7178, data });
    scene.ged.event('RESUM_KEY_FRAME_STATUS_UPDATE', { players: [
      { seat_id: 1, role_spell_data: [roleData([1,1,1,1,0,0,0,0])] },
      { role_spell_data: [roleData([0,0,0,0,1,1,0,0])] },
    ] });
    const reconnected = snapshot();
    const update = (seatId, data, isSpell = true) => proxy.event('GsCUpdateRoleDataExNtf', {
      Protocol: { SeatID: seatId, DataID: 7178, IsSpell: isSpell, Datas: data },
    });
    update(1, [1,1,1,1,0,0,0,0]);
    update(0, [1,1,1,1,0,0,0,0], false);
    update(0, [1,1,1]);
    const ignored = snapshot();
    seat.IsAiControl = false;
    update(0, [0,0,0,0,0,0,0,2]);
    const cleared = snapshot();
    update(0, [1,0,1,0,0,1,0,2]);
    const live = snapshot();
    selfUI.seat = { ...seat };
    const otherSeat = snapshot();
    selfUI.seat = seat;
    seatSkill.UpdateRoleDataResponse({ IsSpell: true, Datas: [0,0,0,0,1,1,0,0] });

    options.jiyuAssist = false;
    runtime.tick();
    button.adjustLabelSize = nativeSkillSizing(false).adjustLabelSize;
    button.labelPadding = '0,8,0,23';
    const skills = [button, skillButton('天启', { SkillId: 7179 }), skillButton('震寰', { SkillId: 7180 })];
    selfUI.skillItems = skills;
    skillPanel.size(Laya.stage.width, 149);
    skillPanel.y = Laya.stage.height - skillPanel.height;
    Object.defineProperties(skillPanel, ownSeatAnchor);
    Object.assign(skillPanel, {
      unscaledWidth: selfUI.seatAvatar.width, unscaledHeight: selfUI.seatAvatar.height,
      seatScale: 1, stateIconWith: 0, showType: 0, vSkillCount: 0, zSkillCount: skills.length, selfSkillItems: skills,
      GetZhuSeatPos() { return selfUI.seatAvatar.localToGlobal(new Laya.Point()); },
      otherTopManager: { UpdateSkillY() {} }, layoutStateIcons() {}, layoutExtraSkillItems() {},
    });
    selfUI.pos(skillPanel.ZhuSeatX, skillPanel.ZhuSeatY);
    layoutOwnSkillRow.call(skillPanel);
    const row = () => skills.map(item => ({ label: item.label, x: item.x, y: item.y + skillPanel.y,
      width: item.width, height: item.height, inNativePanel: item.parent === skillPanel }));
    const stockGrid = row();
    update(0, [0,0,0,0,1,1,0,0]);
    options.jiyuAssist = true;
    runtime.tick();
    const enabledGrid = row();
    return { sizes: results, nativeClicks, mixed, attachedMidGame, reconnected, ignored, cleared, live, otherSeat, stockGrid, enabledGrid };
  });
  assert.equal(jiyuResults.nativeClicks, 2);
  assert.equal(jiyuResults.mixed.label, '♥\u2009♠\u2009锦');
  assert.ok(jiyuResults.mixed.fit);
  for (const state of [jiyuResults.attachedMidGame, jiyuResults.reconnected, jiyuResults.ignored]) {
    assert.deepEqual([state.label, state.fit], ['基\u2009锦', true]);
  }
  assert.equal(jiyuResults.cleared.label, '济宇');
  assert.equal(jiyuResults.live.label, '♥\u2009♠\u2009锦');
  assert.equal(jiyuResults.otherSeat.label, '济宇');
  const gridGeometry = grid => grid.map(({ label, ...geometry }) => geometry);
  assert.deepEqual(gridGeometry(jiyuResults.enabledGrid), gridGeometry(jiyuResults.stockGrid), 'JiYu keeps the native slot and its neighbors in place');
  assert.ok(jiyuResults.stockGrid.every(item => item.inNativePanel));
  assert.deepEqual(jiyuResults.stockGrid.map(item => item.label), ['济宇', '天启', '震寰']);
  assert.deepEqual(jiyuResults.enabledGrid.map(item => item.label), ['基\u2009锦', '天启', '震寰']);
  for (const {width, originalPadding, empty, types, ignored, suits, all, off, resumed, reset} of jiyuResults.sizes) {
    const typeLabel = ['基', '锦', '装'].join('\u2009');
    const suitLabel = ['♥', '♦', '♠', '♣'].join('\u2009');
    const fullLabel = `${suitLabel}\u2009${typeLabel}`;
    assert.deepEqual([types.label, ignored.label, suits.label, all.label, resumed.label], [typeLabel, typeLabel, suitLabel, fullLabel, fullLabel]);
    assert.ok([types, suits, all].every(state => state.fit), `${width}px native button fits the full label`);
    for (const state of [empty, off, reset]) assert.deepEqual([state.label, state.padding], ['济宇', originalPadding]);
  }
  const opponentJiyu = await page.evaluate(() => {
    const first = targetUI;
    const second = new Laya.Sprite();
    second.name = 'second-opponent';
    second.size(146, 172);
    second.pos(555, 119);
    Laya.stage.addChild(second);
    second.stateContainer = second.addChild(new Laya.Sprite());
    second.stateContainer.size(146, 172);
    second.stateContainer.graphics.drawRect(0, 0, 146, 172, '#20312e', '#50655e');
    const secondName = second.stateContainer.addChild(new Laya.Text());
    Object.assign(secondName, { text: '魔张角', color: '#ece7d8', fontSize: 14 });
    secondName.pos(12, 10);
    second.seat = { Index: 2 };
    scene.seatContainer.seatUIs.push(second);
    first.portraitName.text = '魔张角';
    const firstSkill = new NativeJiyuSkill(), secondSkill = new NativeJiyuSkill();
    first.seat = { ...first.seat };
    firstSkill.SkillCard = { CardId: 10 };
    first.seat.GeneralIsFaceUp = () => true;
    first.seat.GetGeneralSkill = id => id === 7178 ? firstSkill : undefined;
    second.seat.GetGeneralSkill = id => id === 7178 ? secondSkill : undefined;
    for (const ui of [first, second]) {
      const collection = new Map();
      Object.assign(ui, nativeJiyuStateUI, {
        seatScale: 1, miconSx: -32, stateCardState: [], multiStateDict: new Map(),
        seatStateDict: {
          get: key => collection.get(key), has: key => collection.has(key),
          add: (key, value) => collection.set(key, value), del: key => collection.delete(key),
          forEach: fn => collection.forEach((value, key) => fn(key, value)),
        },
      });
    }
    // The existing status button participates in the same native layout.
    first.seatStateDict.add(officialButton.SeatState, officialButton);
    const firstMarkers = () => first.stateContainer._children.filter(node => node.seatState?.ShowText?.startsWith('济宇 '));
    const secondMarkers = () => second.stateContainer._children.filter(node => node.seatState?.ShowText?.startsWith('济宇 '));
    const snapshot = () => {
      runtime.tick();
      return [firstMarkers(), secondMarkers()].map(markers => markers.map(node => ({
        text: node.seatState.ShowText, x: node.x, y: node.y, width: node.width * node.scaleX, clickable: node.mouseEnabled,
      })));
    };
    const data = (seat_id, flags) => ({ seat_id, role_spell_data: [{ bspell: true, id: 7178, data: [...flags, 0] }] });
    const firstTypes = [0,0,0,0,1,1,0], secondSuits = [1,1,1,1,0,0,0], all = [1,1,1,1,1,1,1];
    firstSkill.UpdateRoleDataResponse({ IsSpell: true, Datas: [...firstTypes, 0] });
    const fromNative = snapshot();
    proxy.event('MsgReconnectGame', {});
    selfUI.seat.IsAiControl = true;
    scene.ged.event('RESUM_KEY_FRAME_STATUS_UPDATE', { players: [data(2, secondSuits), data(1, firstTypes)] });
    const reconnected = snapshot();
    const firstTag = firstMarkers()[0];
    const update = (SeatID, flags) => proxy.event('GsCUpdateRoleDataExNtf', {
      Protocol: { SeatID, DataID: 7178, IsSpell: true, Datas: [...flags, 0] },
    });
    update(1, all);
    const live = snapshot(), reused = firstMarkers()[0] === firstTag;
    first.seatScale = 0.65;
    first.stateContainer.width = 95;
    first.layoutStateIcons();
    const compact = snapshot();
    first.seatScale = 1;
    first.stateContainer.width = 146;
    first.layoutStateIcons();
    first.seat.GeneralIsFaceUp = () => false;
    const hidden = snapshot();
    first.seat.GeneralIsFaceUp = () => true;
    update(2, [0,0,0,0,0,0,0]);
    const cleared = snapshot();
    selfUI.seat.IsAiControl = false;
    selfUI.seat.IsDead = true;
    const afterDeath = snapshot();
    selfUI.seat.IsDead = false;
    const currentSeat = first.seat;
    first.seat = { ...currentSeat, GetGeneralSkill: () => new NativeJiyuSkill() };
    const replacedSeat = snapshot();
    first.seat = currentSeat;
    options.jiyuAssist = false;
    const disabled = snapshot();
    options.jiyuAssist = true;
    update(1, firstTypes);
    update(2, secondSuits);
    snapshot();
    window.countJiyuMarkers = () => firstMarkers().length + secondMarkers().length;
    return { fromNative, reconnected, live, reused, compact, hidden, cleared, afterDeath, replacedSeat, disabled };
  });
  const labels = displays => displays.map(markers => markers.map(marker => marker.text));
  const types = '济宇 基\u2009锦', suits = '济宇 ♥\u2009♦\u2009♠\u2009♣', all = `${suits}\u2009基\u2009锦\u2009装`;
  assert.deepEqual(labels(opponentJiyu.fromNative), [[types], []]);
  assert.deepEqual(labels(opponentJiyu.reconnected), [[types], [suits]]);
  assert.deepEqual(labels(opponentJiyu.live), [[all], [suits]]);
  assert.equal(opponentJiyu.reused, true);
  for (const [index, marker] of opponentJiyu.live.flat().entries()) {
    assert.deepEqual([marker.clickable, marker.x, marker.y], [false, 20, index === 0 ? 48 : 25]);
    assert.ok(marker.x + marker.width <= 146);
  }
  assert.deepEqual(labels(opponentJiyu.compact), [[all], [suits]]);
  const narrowMarker = opponentJiyu.compact[0][0];
  assert.ok(narrowMarker.x + narrowMarker.width <= 95);
  assert.deepEqual(labels(opponentJiyu.hidden), [[], [suits]]);
  assert.deepEqual(labels(opponentJiyu.cleared), [[all], []]);
  assert.deepEqual(labels(opponentJiyu.afterDeath), [[all], []]);
  assert.deepEqual(labels(opponentJiyu.replacedSeat), [[], []]);
  assert.deepEqual(labels(opponentJiyu.disabled), [[], []]);
  await page.screenshot({ path: resolve(output,'jiyu.png') });
  await page.evaluate(() => {
    options.quanyuAssist = options.zhuohunAssist = true;
    runtime.tick(); proxy.event('MsgGameOver',{});
  });
  assert.deepEqual(await page.evaluate(()=>[official.alpha,Boolean(row()),Boolean(hpText())]), [1,false,false]);
  assert.equal(await page.evaluate(()=>jiyuButton.label), '济宇');
  assert.equal(await page.evaluate(()=>countJiyuMarkers()), 0);
  await page.evaluate(()=>disposeAll());
  assert.deepEqual(errors,[]);
  assert.equal(await page.evaluate(()=>window.failure),undefined);
  await writeFile(resolve(output,'report.json'),JSON.stringify({
    clientSha256: createHash('sha256').update(client).digest('hex'),
    quanyuColors,
    checks: [
      'Laya native window order and click IDs', 'effect guides and highlights',
      'six icons on one line in observed order in full and clipped portraits',
      'classic text tags and the history button both anchor the icon row while keeping side markers',
      'missing buff data shows the verified effect and retains history order when the snapshot returns',
      'native text returns when the row cannot fit or assistance is disabled',
      'the entire row avoids scaled native skill markers while keeping their clicks',
      'selection keeps the replacement during temporary operation, state and button changes',
      'mouse hover and native history button', 'high-contrast HP tags follow native own and opponent HP layouts',
      'text size and spacing survive reduced viewport and seat scaling',
      'direct color changes, numeric HP, sync, turn reset and reconnect', 'hidden native HP, toggle and end-of-game cleanup',
      'JiYuXin seat-owned records, reconnect keyframe during trusteeship, seat isolation, live resets, and native button layout',
      'JiYuXin retains its position in the classic client skill grid alongside TianQi and ZhenHuan',
      'opponent JiYuXin records use native seat text markers independently after restore and live changes, hiding concealed skills',
    ], compactTags, jiyuResults, opponentJiyu, errors,
  },null,2)+'\n');
  console.log('PASS play-assist Laya TianShu, QuanYu, ZhuoHun and JiYu');
} finally { await browser.close(); }
