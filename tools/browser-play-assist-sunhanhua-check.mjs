import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const out = resolve('test-results/play-assist');
await mkdir(out, { recursive: true });
const fixture = existsSync('.tmp/tree-current.js') ? '.tmp/tree-current.js' : 'test-results/reference/client-static/sgsGame_a.js';
const source = await readFile(process.env.SGS_CLIENT_SOURCE || fixture, 'utf8');
const engine = process.env.SGS_LAYA_DIR || resolve(homedir(), 'AppData/Local/Temp/sgsres/game');
const bundle = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    export { createRuntime } from './src/plugins/play-assist/runtime.js';
    export { ResourceScope } from './src/core/resources.js';` },
  bundle: true, write: false, format: 'iife', globalName: 'AssistNative',
});

// Extract the original skills, buttons, selectors and equipment layout from the local classic client.
const native = ['GetEquippedCaiLianData()', '.DangMoOpt1,', 'callBack=null;enabled=!0;SkinType=0',
  'this.label.length*this.labelSize+40', 'getItemByClass("SpellOptSelectButton"',
  'isEquipedCardAllow(t){let i=!1;return i=this.IsAllowCardType(', 'static NORMAL=1;static NORMAL_BASIC=256;',
  'static DEFAULT=0;static NONE=1;static USE=2;static DEAL=4;'].map(anchor => {
  const at = source.indexOf(anchor), start = source.lastIndexOf('class ', at), end = source.indexOf('}class ', at);
  assert.ok(start >= 0 && at > start && end > at && end - start < (anchor.startsWith('isEquipedCardAllow') ? 11000 : 10000), anchor);
  return source.slice(start, end + 1);
});
const handMethods = [['get SelectContext(){return this.selectCardContext}', 'SetActualSize('],
  ['PrivateUpdateCardUis(t=!1){', 'HaveActivatedCard('], ['layoutEquipCard(t=!0){', 'layoutDecideCards(']]
  .map(([anchor, next]) => {
    const start = source.indexOf(anchor), end = source.indexOf(next, start);
    assert.ok(start > 0 && end > start && end - start < 5000, anchor);
    return source.slice(start, end);
  });
native.push('class Hand extends Laya.Sprite{' + handMethods.join('\n') + '}');
const labels = Object.fromEntries(['HuaGuang_Opt_tips1', 'HuaGuang_Opt_tips2', 'Cancel', 'SKILL_WEAPON_Tip1',
  'SKILL_DEF_TIP1', 'SKILL_TREASURE_TIP1', 'BenXiOpt1', 'DangMoOpt1'].map(key => {
  const value = source.match(new RegExp('static ' + key + '="([^"]+)"'))?.[1];
  assert.ok(value, key);
  return [key, value];
}));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 152 }, offline: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<body style="margin:0"></body>');
  for (const file of ['laya.core.min.js', 'laya.ui.min.js', 'laya.html.min.js'])
    await page.addScriptTag({ path: resolve(engine, file) });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(({ native, labels }) => {
    Laya.init(800, 152);
    Laya.stage.bgColor = '#172322';
    const calls = [], choices = [], scope = new AssistNative.ResourceScope();
    // Stub the skin, help system and transport. The original selector owns layout and dispatch.
    class BaseButton extends Laya.Button {
      InitSkin() { this.height = 36; this.text.bgColor = '#40382d'; }
      SetFilterStyle() {}
      addDrawChild() {}
      set enabled(value) { this._enabled = value; this.alpha = value ? 1 : .5; }
      get enabled() { return this._enabled; }
    }
    const env = {
      rri: class {}, F9t: class {}, fE: {}, rE: {},
      Ld: class extends Laya.Sprite { addMouseMoveEvent() {} addClick() {} },
      uoi: BaseButton, Cd: class extends Laya.Sprite { posInteger() {} }, poi: class {}, Noi: class { ClearSkillData() {} },
      NFt: labels, EUt: { SIMSUN: 'simsun' }, coi: { GlowFilter: () => new Laya.GlowFilter('#000000', 2, 0, 0) },
      bg: { GUIDE_ZGS_GAME_TIPS2: 'guide' }, wui: { I: () => ({}) },
      Q_i: { CanOperationInGame: () => true, IsViewerOrReplay: () => false, SelfSeatIndex: 0 },
      wPt: { ASK: 1 }, mPt: { CAILIAN: 4027 }, mss: { OPT_SKILL_FLAG1: 28, OPT_SKILL_FLAG2: 29 },
      TPt: { ZONE_NONE: 0, ZONE_EQUIP_WEAPON: 1, ZONE_EQUIP_ARMOR: 2, ZONE_EQUIP_TREASURE: 9 },
      yPt: { WEAPON: 1, AMOR: 2, BAOWU: 9 }, $hi: { COLOR_IMG_LIST: ['a','b','c','d'] }, WFt: { GetRes: () => null },
      bt: { I: () => ({ event: () => selector.Hide() }) }, bB: { HIDE_SPELLSELECTOR: 'hide' },
      Aoi: { SendUseSpell: (...args) => choices.push(...args.at(-1)) },
      Kci: { OPT_INVALID: 0, SendRoleSpellOptRep: (seat, id, data) => calls.push([seat, id, ...data]) },
    };
    // Equivalent names in the older reference fixture.
    if (native[0].startsWith('class Qfi ')) {
      Object.assign(env, { j_: env.Ld, Tei: env.uoi, z_: env.Cd, Nei: env.poi, Uei: env.Noi, FOt: env.NFt,
        Okt: env.EUt, Iei: env.coi, Cg: env.bg, zhi: env.wui, jni: env.Q_i, vGt: env.wPt, xGt: env.mPt,
        i5i: env.mss, OGt: env.TPt, WGt: env.yPt, y9t: env.$hi, zOt: env.WFt, dt: env.bt, NF: env.bB, Pei: env.Aoi, Qri: env.Kci });
    }
    const names = native.map(code => code.split(' ')[1].split('{')[0]);
    const [HuaGuang, DangMo,,, Selector, CardSelector,,, Hand] = new Function(...Object.keys(env),
      native.join('\n') + '\nreturn [' + names.join(',') + ']')(...Object.values(env));
    const self = Laya.stage.addChild(new Laya.Sprite()), selector = self.spellSelector = self.addChild(new Selector());
    selector.pos(0, 40).size(800, 100);
    const seat = self.seat = { Index: 0, IsDead: false, zone: 1, UpdateCountdownTimerPos() {}, UpdateCountdownTimer() {},
      GetSeatState: () => ({}), HasHandLikeOutsideCard: () => false, HasSkillOutsideCard: () => false,
      getEquipCardBySkill(id) { if (id === 4027 && this.zone) return { CardZoneType: this.zone, FlowerOnSeat: 2 }; } };
    const cardSelector = new CardSelector(), original = cardSelector.isEquipedCardAllow;
    const item = (id, zone) => ({ x: 1, visible: true, UpdateCardFace() {}, UpdateDefaultFrame() {},
      LightOn() { this.lit = true; }, LightOff() { this.lit = false; },
      Card: { Seat: seat, Equipped: !!zone, CardZoneType: zone, FirstSkillId: id, CardId: id === 4027 ? 31272 : id,
        FirstSkill: { ID: id, SkillId: id, Activated: true, IsWeapon: zone === 1, IsArmour: zone === 2 } } });
    const hand = self.cardContainer = Object.assign(self.addChild(new Hand()), {
      seat, cardUis: [item(1, 0)], equipCardUis: [item(4027, 1), item(99, 2)], activatedCardtems: [],
      storedCardUis: [], muniuCardUis: [], additionalCardUis: [], virtualCardUis: [], virtualGeneralUis: [], stateCardUis: [],
      updateCardAvatarSkill() {}, skillCardLabelChange() {}, invalidateLayoutHandCard() {}, startEquipCardTween() {},
    });
    function refresh(type) {
      hand.AreChoosingCard = true;
      hand.selectCardContext = { CardSelector: cardSelector, Purpose: 'general' };
      cardSelector.CardType = type;
      hand.PrivateUpdateCardUis();
      hand.AreChoosingCard = false;
      hand.selectCardContext = null;
      return { equip: hand.equipCardUis.map(ui => [ui.Activated, ui.lit, ui.EndX]),
        activated: hand.activatedCardtems.map(ui => ui.Card.FirstSkillId), restored: cardSelector.isEquipedCardAllow === original };
    }
    const before = refresh(1);
    const scene = { SceneName: 'GameScene', SelfSeatUi: self };
    const active = Object.assign(new HuaGuang(), { ID: 4026, SkillId: 4026, Seat: seat, activeTip: '华光|选择装备栏|选择花色' });
    const weapon = Object.assign(new DangMo(), { ID: 4029, SkillId: 4029, Seat: seat, activeTip: '荡魔' });
    const runtime = AssistNative.createRuntime({ window, document, scope, ui: {}, settings: { get: (_, d) => d },
      game: { getScene: () => scene, getSnapshot: () => ({ inGame: true }), getClass: () => null },
      reportError(error) { throw error; } }, () => ({ sunhanhuaAssist: true }));
    window.demo = { selector, runtime, scope, seat, choices, refresh, before, async show(option, param) {
      const skill = param == null ? active : weapon;
      active.selectedOption = option;
      const { btnDatas, optMsg } = skill.GetMultiSelectDatas({ Param: param });
      self.lastResponseMsg = optMsg;
      selector.Show(seat, skill, btnDatas, optMsg);
      runtime.tick();
      await new Promise(resolve => setTimeout(resolve, 40));
      runtime.tick();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const msg = selector.txtOptMsg;
      return { tip: msg._innerHTML, x: msg.x, width: msg.contextWidth, height: msg.contextHeight,
        labels: selector.btnList.map(b => b.label), widths: selector.btnList.map(b => b.width),
        enabled: selector.btnList.map(b => b.enabled), calls: calls.slice() };
    } };
  }, { native, labels });
  const equipment = await page.evaluate(() => ({ before: demo.before, handOnly: demo.refresh(1), allowed: demo.refresh(5) }));
  const lit = [true, true, 11];
  assert.deepEqual(equipment.before, { equip: [lit, lit], activated: [1, 4027, 99], restored: true });
  assert.deepEqual(equipment.handOnly, { equip: [[false, false, 1], lit], activated: [1, 99], restored: true });
  assert.deepEqual(equipment.allowed, equipment.before);
  const main = await page.evaluate(() => demo.show(0));
  await page.screenshot({ path: resolve(out, 'sunhanhua-main.png') });
  assert.deepEqual(main.labels, ['切换形态', '切换花色', '取消']);
  assert.deepEqual(main.widths, [104, 104, 72]);
  assert.match(main.tip, /点击确认后.*必须替换.*（当前形态：武器）/);
  assert.equal(main.x, (800 - main.width) >> 1);
  assert.ok(main.x >= 0 && main.width > 0 && main.height > 0 && main.height < 40);
  const forms = await page.evaluate(() => [2, 9, 0, 1].map(zone => {
    demo.seat.zone = zone;
    demo.selector.UpdateBtnState('华光');
    return demo.selector.txtOptMsg._innerHTML;
  }));
  assert.deepEqual(forms, ['防具', '宝物', '未装备', '武器'].map(form => main.tip.replace('武器', form)));
  assert.equal(await page.evaluate(() => {
    demo.selector.onTouch({ target: demo.selector.btnList[2] });
    return demo.selector.visible;
  }), false);
  const [zone, suit] = await page.evaluate(async () => {
    const screens = [];
    for (const index of [0, 1]) {
      await demo.show(0);
      demo.selector.onTouch({ target: demo.selector.btnList[index] });
      screens.push(await demo.show(28 + index));
    }
    return screens;
  });
  assert.deepEqual(await page.evaluate(() => demo.choices), [1, 2]);
  assert.equal(zone.tip, '选择装备栏');
  assert.deepEqual(zone.labels, ['武器栏', '防具栏', '宝物栏']);
  assert.deepEqual(zone.enabled, [false, true, true]);
  assert.equal(suit.tip, '选择花色');
  assert.deepEqual(suit.enabled, [true, false, true, true]);
  assert.deepEqual(suit.calls, []);
  const asks = [];
  for (const param of [0, 3, 1, 2]) {
    asks.push(await page.evaluate(p => demo.show(0, p), param));
    if (param === 3) await page.screenshot({ path: resolve(out, 'sunhanhua-dangmo.png') });
  }
  assert.deepEqual(asks.map(a => a.enabled), [[false, false], [true, true], [true, false], [false, true]]);
  assert.deepEqual(asks[1].labels, ['目标+1', '额外结算']);
  assert.deepEqual(asks.map(a => a.calls.length), [0, 0, 1, 2]);
  assert.deepEqual(asks.at(-1).calls, [[0, 4029, 1], [0, 4029, 2]]);
  await page.evaluate(() => { demo.runtime.dispose(); demo.scope.dispose(); });
  assert.deepEqual(await page.evaluate(() => demo.refresh(1)), equipment.before);
  assert.deepEqual(errors, []);
  await writeFile(resolve(out, 'sunhanhua-native-report.json'), JSON.stringify({
    sourceSha256: createHash('sha256').update(source).digest('hex'), main, forms, zone, suit, asks, equipment,
  }, null, 2));
  console.log('孙寒华辅助原生选择器离线演练通过', out);
} finally { await browser.close(); }
