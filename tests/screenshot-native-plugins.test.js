import assert from 'node:assert/strict';
import test from 'node:test';
import { ResourceScope } from '../src/core/resources.js';
import { hideNativeOverlays } from '../src/core/screenshot.js';
import { createEffectController } from '../src/plugins/effects/native.js';
import { createHandGrouping } from '../src/plugins/cards/hand-groups.js';
import { createTianshuDisplay } from '../src/plugins/play-assist/tianshu.js';
import { createHuamuHint } from '../src/plugins/play-assist/huamu.js';
import { createQuandaoDisplay } from '../src/plugins/play-assist/quandao.js';
import { createCailianDisplay } from '../src/plugins/play-assist/sunhanhua.js';
import { createIdentityHints } from '../src/plugins/player-info/identity.js';
import { createTrusteeshipLabels } from '../src/plugins/player-info/trusteeship.js';
import { createSeatLabels } from '../src/plugins/player-info/seat-labels.js';
import { createNativeGeneralFilterExtension } from '../src/plugins/player-info/general-filter-native.js';
import { createNativeLobby } from '../src/plugins/poker-lobby/native-lobby.js';
import { installPokerActivityEntry } from '../src/plugins/poker-lobby/activity-entry.js';

class Sprite {
  visible = true;
  _children = [];
  graphics = { clear() {}, drawRect() {}, drawLine() {} };
  addChild(node) { this._children.push(node); node.parent = this; }
  destroy() { this.destroyed = true; }
  on() {}
  off() {}
  pos(x, y) { Object.assign(this, { x, y }); }
  size(width, height) { Object.assign(this, { width, height }); }
}

function fixture(t) {
  const scope = new ResourceScope(), hooks = new Set(), stage = new Sprite();
  t.after(() => assert.deepEqual(scope.dispose(), []));
  stage.size(1000, 700);
  const ctx = {
    scope, window: { Laya: { stage, Sprite, Text: Sprite } },
    ui: { nativeTheme: { watch() {} }, onOriginalScreenshot(fn) {
      hooks.add(fn);
      return scope.add(() => hooks.delete(fn));
    } },
    game: { getScene: () => stage }, settings: { get: (_, fallback) => fallback },
  };
  const capture = check => hideNativeOverlays(stage, tx => {
    for (const fn of hooks) fn(tx);
    check?.();
  });
  return { ctx, stage, capture };
}

test('capture exposes current effect backing values and rolls back after a later hook throws', t => {
  const { ctx, stage, capture } = fixture(t);
  const effect = {
    _alpha: .8, get alpha() { return this._alpha; },
    set alpha(value) { if (this.alpha !== value) this._alpha = value; },
  };
  const badge = { visible: true };
  stage.addChild({ ShowRedPoint() {}, RemoveRedPoint() {}, redPointTex: badge });
  ctx.settings.get = key => key === 'selection' || key === 'redDot';
  ctx.game.getSeatUIs = () => [{ allowAttackEffect: effect }];
  const controller = createEffectController(ctx);
  const before = Object.getOwnPropertyDescriptor(effect, 'alpha');
  effect.alpha = .42;
  assert.deepEqual([effect.alpha, effect._alpha, badge.visible], [0, 0, false]);
  assert.throws(() => capture(() => {
    assert.deepEqual([effect.alpha, effect._alpha, badge.visible], [.42, .42, true]);
    throw new Error('next hook failed');
  }), /next hook failed/);
  assert.deepEqual([effect.alpha, effect._alpha, badge.visible], [0, 0, false]);
  assert.equal(Object.getOwnPropertyDescriptor(effect, 'alpha').set, before.set);
  controller.dispose();
  assert.deepEqual([effect.alpha, effect._alpha, badge.visible], [.42, .42, true]);
});

test('hand grouping only restores settled sprite positions, leaving native tween targets untouched', t => {
  const { ctx, stage, capture } = fixture(t);
  const cards = [1, 2].map(CardNumber => ({ Card: { CardNumber } }));
  Object.assign(stage, { cardUis: cards, HandCardRect: { x: 0, width: 200 }, CardUiSize: { width: 40 }, NORMAL_Y: 0,
    layoutHandCard() { cards[0].EndX = 0; cards[1].EndX = 42; } });
  const controller = createHandGrouping(ctx);
  controller.update(stage);
  controller.setMode('number');
  stage.layoutHandCard();
  for (const ui of cards) ui.x = ui.EndX;
  assert.equal(cards[1].x, 52);
  const restore = capture();
  assert.deepEqual([cards[1].x, cards[1].EndX], [42, 52]);
  restore();
  assert.equal(cards[1].x, 52);
  cards[1].x = 32;
  const finish = capture();
  assert.equal(cards[1].x, 32);
  finish();
});

test('capture rolls back only plugin-owned identity hints and strips, preserving native reveals', t => {
  const { ctx, capture } = fixture(t);
  const seats = Array.from({ length: 8 }, (_, i) => ({
    seat: { PlayerInfo: { ClientId: i + 10 }, Figure: 0 },
    figureManager: { Figure: 0, SetFigure(value) { this.Figure = value; } },
    otherTopManager: { textSprite: new Sprite(), UpdatePlayerName() {}, layout() {},
      createPlayerNameBg() { this.playerNameBg ||= new Sprite(); },
      createPlayerName() { this.playerNameTxt ||= new Sprite(); } },
  }));
  seats[1].otherTopManager.playerNameTxt = new Sprite();
  const rc = { TableSetting: { IsChooseFigure: true },
    TabbleSeatInfos: { datum: seats.map(({ seat }) => ({ SeatPlayerInfo: seat.PlayerInfo })) } };
  createIdentityHints(ctx).update({ inGame: true, modeId: 73 }, false, seats, rc);
  createSeatLabels(ctx).update({ inGame: true }, 73, seats);
  seats[0].figureManager.SetFigure(4);
  const restore = capture();
  assert.deepEqual(seats.map(ui => ui.figureManager.Figure), [4, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(seats[0].otherTopManager.playerNameTxt.visible, false);
  assert.equal(seats[1].otherTopManager.playerNameTxt.visible, true);
  restore();
  assert.deepEqual(seats.map(ui => ui.figureManager.Figure), [4, 2, 2, 4, 3, 3, 3, 3]);
  assert.equal(seats[0].otherTopManager.playerNameTxt.visible, true);
});

test('Tianshu restores native highlights only during draw without selecting an item', t => {
  const { ctx, stage, capture } = fixture(t);
  const self = { seat: { IsSelf: true } };
  const item = { visible: true, selectBg: { visible: false },
    set SelectBgVisible(value) { this.selectBg.visible = value; } };
  const win = { seat: self.seat, selectIds: [11], selectItems: [item], type: 2, parent: stage };
  stage.getChildByName = name => name === 'TianShuWindow' ? win : null;
  const display = createTianshuDisplay(ctx);
  display.update({}, self, true);
  assert.equal(item.selectBg.visible, true);
  const restore = capture();
  assert.equal(item.selectBg.visible, false);
  restore();
  assert.equal(item.selectBg.visible, true);
  display.clear();
  assert.equal(item.selectBg.visible, false);
});

test('general filter borrows native dimensions, labels and positions without replaying filter events', t => {
  const { ctx, stage, capture } = fixture(t);
  let events = 0;
  const popup = new Sprite(), host = new Sprite(), bottom = new Sprite();
  stage.addChild(popup); popup.addChild(host); host.addChild(bottom);
  popup.pos(200, 150); popup.size(435, 312); host.size(435, 312); bottom.pos(30, 253);
  Object.assign(popup, { contentSprite: host, gInfoListAll: [{ Gender: 1 }], womenBtn: { label: '女0' },
    onConfirmBtnClick() { assert.fail('confirm'); }, onClickHasBtn() { events++; } });
  const filter = createNativeGeneralFilterExtension(ctx, {}, ctx.scope, {});
  filter.sync(popup, [{ Gender: 2 }]);
  const geometry = () => [popup.width, host.height, bottom.x, bottom.y, popup.womenBtn.label, events];
  assert.deepEqual(geometry(), [492, 470, 59, 411, '女1', 1]);
  const restore = capture();
  assert.deepEqual(geometry(), [435, 312, 30, 253, '女0', 1]);
  restore();
  assert.deepEqual(geometry(), [492, 470, 59, 411, '女1', 1]);
  filter.dispose();
  capture()();
  assert.deepEqual(geometry(), [435, 312, 30, 253, '女0', 2]);
});

test('only a plugin poker replay blocks stock capture, not an ordinary lobby', t => {
  const { ctx, capture } = fixture(t);
  let replay = true;
  ctx.document = { documentElement: { hasAttribute: () => replay } };
  createNativeLobby(ctx);
  assert.throws(() => capture(), /三国斗地主专用界面/);
  replay = false;
  capture()();
});

test('capture temporarily restores native Huamu and Quandao labels without changing the state model', t => {
  const { ctx, capture } = fixture(t);
  class State {
    get CardWordsOpened() { return this.Opened; }
    CardStateCardWords(card) { return this.Opened && card.color !== this.Targets[0] ? '化木' : ''; }
  }
  let label;
  const state = Object.assign(new State(), { Opened: false, Targets: [2] });
  const item = { Skill: { SkillId: 3184 }, label: '权道' };
  const self = { skillItems: [item], seat: { HandCards: [], Index: 1, HasSkill: () => true, GetSeatState: () => state },
    cardContainer: { skillOrStateDataChange() { label = state.CardWordsOpened ? state.CardStateCardWords({ color: 2 }) : ''; } } };
  const huamu = createHuamuHint(ctx);
  huamu.observe(self, 'convert', { castSeatId: 1, color: 1 });
  createQuandaoDisplay(ctx).update(self, true);
  const words = state.CardStateCardWords;
  assert.deepEqual([item.label, label], ['0/0', '化木']);
  const restore = capture();
  assert.deepEqual([item.label, label], ['权道', '']);
  assert.equal(state.CardStateCardWords, State.prototype.CardStateCardWords);
  restore();
  assert.deepEqual([item.label, label], ['0/0', '化木']);
  assert.equal(state.CardStateCardWords, words);
  assert.deepEqual(state.Targets, [2]);
  assert.equal(state.Opened, false);
  huamu.clear();
});

test('Cailian capture leaves the skill menu operable and never invokes an option', t => {
  const { ctx, capture } = fixture(t);
  const seat = {}, spell = { SkillId: 4026, Seat: seat, selectedOption: 0, onSelectMainOption() { assert.fail('selection'); } };
  const selector = { seat, spell, visible: true, txtOptMsg: { _innerHTML: '原提示' },
    set OperateMessage(value) { this.txtOptMsg._innerHTML = value; },
    btnList: [0, 1, 2].map(i => ({ label: '原选项' + i, Data: {
      thisObject: spell, callBack: spell.onSelectMainOption, callBackParams: [i],
    } })) };
  createCailianDisplay(ctx).update({ seat, spellSelector: selector });
  const message = selector.txtOptMsg._innerHTML;
  assert.match(message, /必须替换/);
  const restore = capture();
  assert.equal(selector.txtOptMsg._innerHTML, '原提示');
  assert.deepEqual(selector.btnList.map(button => button.label), ['原选项0', '原选项1', '原选项2']);
  restore();
  assert.equal(selector.txtOptMsg._innerHTML, message);
  assert.deepEqual(selector.btnList.slice(1).map(button => button.label), ['切换形态', '切换花色']);
});

test('trusteeship capture hides only a plugin-forced label, never a native status', t => {
  const { ctx, capture } = fixture(t);
  const state = { Opened: true, ShowText: '托管', NeedShow: false };
  const seat = { SeatStateDic: { getNumberKey: () => state } };
  const label = new Sprite(), states = new Map();
  states.del = states.delete;
  ctx.game.getSeatUIs = () => [{ seat, seatStateDict: states, stateContainer: new Sprite(),
    layoutStateIcons() {}, updateSeatState() { states.set(state, label); } }];
  createTrusteeshipLabels(ctx, () => true).update({ inGame: true });
  const restore = capture();
  assert.equal(label.visible, false);
  restore();
  assert.equal(label.visible, true);
  state.NeedShow = true;
  const finish = capture();
  assert.equal(label.visible, true);
  finish();
});

test('stock activity card slots and text are restored without rebuilding the page', t => {
  const { ctx, capture, stage } = fixture(t);
  let renders = 0;
  class Activity {
    pageItemCtn = 4;
    curPage = 1;
    modeDataList = [175, 160, 33].map(ModeID => ({ ModeVo: { ModeID, ModeTips2: '原版', OpenDesc: '说明' } }));
    items = [0, 1, 2].map(i => ({ x: 100 * i, descTxt: {}, timeTxt: {}, gotoU3dBtn: {} }));
    updateItems() {
      renders++;
      this.items.forEach((card, i) => {
        card.data = this.modeDataList[i]?.ModeVo;
        card.gotoU3dBtn.visible = card.data?.ModeID === 175;
        card.descTxt.text = card.data?.ModeTips2;
      });
    }
  }
  const view = new Activity();
  stage.viewStack = { selectedChild: view, on() {}, off() {} };
  ctx.window.Laya.Event = { CLICK: 'click' };
  ctx.game.getClass = name => name === 'ActivityModeView' ? Activity : null;
  installPokerActivityEntry(ctx, () => assert.fail('open lobby'));
  const poker = view.items[1];
  assert.deepEqual([renders, poker.x, poker.gotoU3dBtn.visible], [1, 100, false]);
  const restore = capture();
  assert.deepEqual([renders, poker.x, poker.gotoU3dBtn.visible, poker.descTxt.text], [1, 0, true, '原版']);
  assert.equal(view.items[0].x, 100);
  restore();
  assert.deepEqual([renders, poker.x, poker.gotoU3dBtn.visible, poker.descTxt.text], [1, 100, false, '技能加持，扑克对决']);
});
