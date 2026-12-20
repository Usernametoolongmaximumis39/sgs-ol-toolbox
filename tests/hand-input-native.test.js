import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { existsSync, readFileSync } from 'node:fs';
import { nativeWallpaperFixture } from '../tools/native-wallpaper-fixture.mjs';
import { ResourceScope } from '../src/core/resources.js';
import { createLocalGradeEffects } from '../src/plugins/skins/grade-effects.js';
import { watchHandDrag } from '../src/core/hand-drag.js';

const client = process.env.SGS_CLIENT_SOURCE ?? path.join(tmpdir(), 'sgs-client/game/sgsGame_a.sgs');
const engine = process.env.SGS_LAYA_CORE ?? path.join(tmpdir(), 'sgsres/game/laya.core.min.js');
const skip = !existsSync(client) || !existsSync(engine) ? 'cached classic client and Laya required' : false;

async function fixture() {
  const { nativeMethod } = await nativeWallpaperFixture(client);
  const source = readFileSync(engine, 'utf8');
  const begin = source.indexOf('class Handler{');
  const end = source.indexOf('EventHandler._pool=[];', begin);
  assert.ok(begin >= 0 && end > begin);
  const Dispatcher = Function(source.slice(begin, end) + 'EventHandler._pool=[];return EventDispatcher;')();
  const Laya = { stage: new Dispatcher(), Event: { MOUSE_MOVE: 'mousemove', MOUSE_UP: 'mouseup' } };
  function method(type, key, deps = {}) {
    return Function('Laya', ...Object.keys(deps), 'return ({' + nativeMethod(type, key) + '})')(Laya, ...Object.values(deps))[key];
  }
  return { Laya, Dispatcher, method, nativeMethod };
}

function mouseFixture(t) {
  const scope = new ResourceScope(), listeners = new Set();
  t.after(() => scope.dispose());
  const eventTarget = {
    addEventListener(type, fn, options) { listeners.add({ target: this, type, fn, capture: !!options?.capture }); },
    removeEventListener(type, fn) {
      for (const entry of listeners) if (entry.target === this && entry.type === type && entry.fn === fn) listeners.delete(entry);
    },
  };
  const canvas = { ...eventTarget };
  const manager = { enabled: true, instance: { _curTouchID: NaN } };
  const win = { ...eventTarget, top: {}, Laya: { Render: { canvas: { source: canvas } }, MouseManager: manager } };
  const hand = {
    cardUis: [{ Card: { CardId: 1, Selected: true } }, { Card: { CardId: 2 } }],
    stops: 0, reorders: 0, layouts: 0, ReturnNormalCardUi() {},
    stopDragCard() {
      this.stops++;
      if (this.dragIng && this.dragCardUi) this.reorders++;
      this.dragIng = false;
      this.dragCardUi = this.downPoint = null;
    },
    invalidateLayoutHandCard() { this.layouts++; },
  };
  let refresh;
  watchHandDrag({ getSelfSeatUI: () => ({ cardContainer: hand }) }, scope, { watch(fn) { refresh = fn; fn(); return () => {}; } }, win);
  function send(type, props = {}, native = () => {}) {
    const event = { button: 0, buttons: 0, isTrusted: true, target: win.Laya.Render.canvas.source, ...props };
    const run = (target, capture) => {
      for (const entry of listeners) if (entry.target === target && entry.type === type && entry.capture === capture) entry.fn(event);
    };
    run(win, true);
    run(event.target, true);
    native();
    run(event.target, false);
    if (!event.cancelBubble) run(win, false);
  }
  const down = (index = 0, props = {}) => send('mousedown', { buttons: 1, ...props }, () => {
    if (hand.dragCardUi) return;
    hand.dragCardUi = hand.cardUis[index];
    hand.downPoint = {};
  });
  return { hand, send, down, scope, listeners, manager, win, refresh };
}

test('replacing the canvas without changing the hand moves the native press listener exactly once', t => {
  const { hand, send, down, listeners, win, refresh } = mouseFixture(t);
  const previous = win.Laya.Render.canvas.source;
  const count = listeners.size;
  down(0);
  win.Laya.Render.canvas.source = { ...previous };
  refresh();
  refresh();
  assert.equal(hand.dragCardUi, null, 'an old canvas cannot deliver its matching mouseup');
  assert.equal(hand.stops, 1);
  assert.equal(listeners.size, count);
  assert.ok(![...listeners].some(entry => entry.target === previous));
  down(1, { cancelBubble: true });
  send('mousemove');
  assert.equal(hand.stops, 2);
});

test('a canvas press stopped below the frame window is still released before the next hover', t => {
  const { hand, send, down } = mouseFixture(t);
  down(0, { cancelBubble: true });
  send('mousemove', { buttons: 1 });
  assert.equal(hand.stops, 0);
  send('mousemove', { buttons: 2 }, () => assert.equal(hand.dragCardUi, null));
  assert.equal(hand.stops, 1);
  assert.equal(hand.reorders, 0);
});

test('an embedded layout shift must not start a drag under a stationary pointer', t => {
  const { hand, send, down, win } = mouseFixture(t);
  const start = { screenX: 510, clientX: 210 };
  down(0, start);
  send('mousemove', { buttons: 1, screenX: 511, clientX: 131 }, () => assert.equal(hand.dragCardUi, null));
  assert.equal(hand.stops, 1);
  assert.equal(hand.cardUis[0].Card.Selected, true);
  down(0, start);
  send('mousemove', { buttons: 1, screenX: 530, clientX: 230 });
  hand.dragIng = true;
  send('mousemove', { buttons: 1, screenX: 510, clientX: 130 });
  assert.equal(hand.stops, 1, 'a drag already in progress stays native');
  send('mouseup', {}, () => hand.stopDragCard());
  assert.equal(hand.reorders, 1);
  win.top = win;
  down(0, start);
  send('mousemove', { buttons: 1, screenX: 510, clientX: 130 });
  assert.equal(hand.stops, 2, 'top-level pages have no wrapper to move');
});

test('only a proven real mouse press after touch completion can clear Laya touch suppression', t => {
  const { send, manager } = mouseFixture(t);
  const physical = { sourceCapabilities: { firesTouchEvents: false } };
  manager._isTouchRespond = true;
  for (const props of [{}, { sourceCapabilities: { firesTouchEvents: true } }, { ...physical, button: 2 },
    { ...physical, isTrusted: false }, { ...physical, target: {} }]) {
    send('mousedown', props);
    assert.equal(manager._isTouchRespond, true);
  }
  manager.instance._curTouchID = 0;
  send('mousedown', physical);
  assert.equal(manager._isTouchRespond, true);
  manager.instance._curTouchID = NaN;
  manager.enabled = false;
  send('mousedown', physical);
  assert.equal(manager._isTouchRespond, true);
  manager.enabled = true;
  send('mousedown', physical, () => assert.equal(manager._isTouchRespond, false, 'before Laya handles the real click'));
});

test('a release outside the frame cannot turn the next hover or press into a drag', t => {
  const { hand, send, down } = mouseFixture(t);
  down();
  send('blur');
  send('mousemove', { buttons: 1 });
  send('mousemove', { isTrusted: false });
  send('pointercancel', { pointerType: 'touch' });
  send('mouseup', { button: 2 });
  assert.equal(hand.stops, 0);
  send('mousemove', {}, () => assert.equal(hand.dragCardUi, null, 'released before the native hover handler'));
  assert.equal(hand.cardUis[0].Card.Selected, true);
  down();
  down(1);
  assert.equal(hand.dragCardUi, hand.cardUis[1]);
  assert.equal(hand.stops, 2);
  assert.equal(hand.reorders, 0);
});

test('native drops win, while releases consumed by controls or cancelled by the browser do not reorder', t => {
  const { hand, send, down, scope, listeners } = mouseFixture(t);
  down();
  hand.dragIng = true;
  send('mouseup', {}, () => hand.stopDragCard());
  assert.equal(hand.stops, 1);
  assert.equal(hand.reorders, 1);
  down();
  send('mouseup'); // Laya sorting bar stopped propagation before the stage.
  down();
  send('mouseup', { target: {} }); // DOM overlay outside the canvas.
  down();
  hand.dragIng = true;
  send('pointercancel', { pointerType: 'mouse' });
  assert.equal(hand.stops, 4);
  assert.equal(hand.reorders, 1);
  assert.equal(hand.layouts, 1);
  assert.equal(hand.dragIng, false);
  scope.dispose();
  assert.equal(listeners.size, 0);
});

test('a synthetic press, touch emulation or a reused hand UI does not authorize drag cleanup', t => {
  for (const props of [{ isTrusted: false }, { sourceCapabilities: { firesTouchEvents: true } }, { target: {} }]) {
    const { hand, send, down } = mouseFixture(t);
    down(0, props);
    send('mousemove');
    assert.equal(hand.stops, 0);
  }
  for (const change of [hand => { hand.downPoint = {}; }, hand => { hand.dragCardUi.Card = { CardId: 3 }; }]) {
    const { hand, send, down } = mouseFixture(t);
    down();
    change(hand);
    send('mousemove');
    assert.equal(hand.stops, 0);
  }
});

test('abandoning a real drag restores the flat hit order without committing a card move', t => {
  const { hand, send, down } = mouseFixture(t);
  const [first, second] = hand.cardUis;
  const faces = [first, second];
  for (const ui of faces) {
    Object.defineProperty(ui, 'startIndex', { get: () => faces.indexOf(ui) });
    ui.isFlat = true;
    ui.clear = () => faces.splice(faces.indexOf(ui), 1);
    ui.Draw = (target, index) => { assert.equal(target, hand); faces.splice(index, 0, ui); };
  }
  down();
  hand.dragIng = true;
  faces.reverse(); // The native move draws the dragged face at the front.
  send('mousemove', { buttons: 1 });
  assert.deepEqual(faces, [second, first]);
  send('mousemove');
  assert.deepEqual(faces, [first, second]);
  assert.deepEqual(hand.cardUis, [first, second]);
  assert.equal(hand.reorders, 0);
  assert.equal(hand.layouts, 1);
});

test('classic drag removal before mouseup releases both the stage and the pooled card', { skip }, async t => {
  const { Laya, method } = await fixture();
  const ui = { Card: { CardId: 1 } }, returns = [];
  const hand = { cardUis: [], dragCardUi: ui, dragIng: true, downPoint: {}, onStageMove() {}, onStageUp() {},
    stopDragCard: method('dqt', 'stopDragCard'), ReturnNormalCardUi(card) { returns.push(card); } };
  Laya.stage.on('mousemove', hand, hand.onStageMove);
  Laya.stage.on('mouseup', hand, hand.onStageUp);
  const nativeStop = hand.stopDragCard;
  nativeStop.call(hand);
  assert.equal(hand.dragIng, true);
  assert.equal(hand.dragCardUi, ui);
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  watchHandDrag({ getSelfSeatUI: () => ({ cardContainer: hand }) }, scope, { watch(fn) { fn(); return () => {}; } });
  hand.stopDragCard();
  assert.equal(hand.dragCardUi, null);
  assert.equal(hand.downPoint, null);
  assert.equal(hand.dragIng, false);
  // A pending press is also discarded before the same card UI is lent again.
  hand.dragCardUi = ui;
  Laya.stage.on('mouseup', hand, hand.onStageUp);
  hand.ReturnNormalCardUi(ui);
  assert.deepEqual(returns, [ui]);
  assert.equal(hand.dragCardUi, null);
  assert.equal(Laya.stage.hasListener('mouseup'), false);
  // A live drag still takes the original reorder path exactly once.
  let draws = 0;
  Object.assign(ui, { clear() {}, Draw() { draws++; } });
  Object.assign(hand, { cardUis: [ui], dragCardUi: ui, dragIng: true, getDragIndex: () => 0, invalidateLayoutHandCard() {} });
  hand.stopDragCard();
  assert.equal(draws, 1);
  assert.deepEqual(hand.cardUis, [ui]);
  scope.dispose();
  assert.equal(hand.stopDragCard, nativeStop);
});

test('classic flat-card hover finishes layout, isolates loader exceptions, and leaves multiselect native', { skip }, async t => {
  const { Dispatcher, method, nativeMethod } = await fixture();
  class Card extends Dispatcher {}
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const seat = Object.assign(new Dispatcher(), { IsSelf: true, Gradation: 1, General: { Gradation: 1 }, GeneralId: 22 });
  const scene = {};
  const models = [11, 12].map(CardId => ({ CardId, Selected: false, G(value) { this.Selected = value; } }));
  let fail = false, destroyed = 0;
  class Effect {
    pos() {}
    InitEffect() { if (fail) throw Error('missing clip'); }
    playEffect() {}
    stop() {}
    destroy() { this.destroyed = true; destroyed++; }
  }
  const { nativeMethod: layaMethod } = await nativeWallpaperFixture(engine);
  const manager = Function('return ({' + layaMethod('MouseManager', 'check') + ',' + layaMethod('MouseManager', 'hitTest') + '})')();
  manager._point = { setTo(x, y) { Object.assign(this, { x, y }); } };
  manager._rect = { setTo(x, y, width, height) { Object.assign(this, { x, y, width, height }); return this; },
    contains(x, y) { return x >= this.x && y >= this.y && x < this.x + this.width && y < this.y + this.height; } };
  const sprite = () => ({ _style: {}, _children: [], _extUIChild: [], _visible: true,
    width: 99, height: 130, fromParentPoint() {},
    get _mouseState() { return this.mouseEnabled ? 2 : 1; } });
  const renderer = { ...sprite(), addChild(effect) {
    Object.defineProperties(effect, Object.getOwnPropertyDescriptors(sprite()));
    effect.mouseEnabled = effect.mouseChildren = true;
    this._children.push(effect);
  } };
  const hit = () => {
    let target;
    manager.check(renderer, 10, 10, value => { target = value; });
    return target;
  };
  const addChild = Function('return class extends Object {' + nativeMethod('qqi', 'addChild') + '}')().prototype.addChild;
  const cards = models.map(CardModel => Object.assign(new Card(), { isFlat: true, Card: CardModel, Activated: true,
    textureContainer: { render: renderer },
    PlayOverEffect: method('qqi', 'PlayOverEffect', { E$t: Effect }),
    addChild }));
  const hand = { seat, cardUis: cards, additionalCardUis: [], virtualCardUis: [], virtualGeneralUis: [], pileCardUis: [],
    areChoosingCard: true, selectCardContext: {}, invalidateLayoutHandCard() { this.layouts++; }, layouts: 0 };
  const ui = { seat, cardContainer: hand };
  const local = createLocalGradeEffects({ scope, settings: { get: () => true }, native: { account: () => ({ id: '1' }) },
    game: { getSelfSeatUI: () => ui, getScene: () => scene, isInGame: () => true, getClass: () => ({}) } });
  const hover = method('dqt', 'CardUI_RollOver');
  const click = method('dqt', 'CardUI_Click', { V2t: { CanOperationInGame: () => true }, Qqi: class {}, qqi: Card,
    LKi: { I: () => ({ UpdateCardUseGuideYingBianClickCardUI() {}, UpdateCardUseGuideNewbieClickCardUI() {} }) } });
  // Run the cached selector and button-bar entry points with local model doubles.
  const selected = [], blocked = new Set();
  const selector = { get SelectedCount() { return selected.length; }, SelectCountMax: 2,
    InitSelect() {}, EndSelect() {}, IsAllowCard: card => !blocked.has(card.CardId), IsAllowCardType: () => false,
    AddSelectCard: card => selected.push(card), RemoveSelectCard: card => selected.splice(selected.indexOf(card), 1) };
  const V2t = { GetModeVO: () => null };
  const deps = { V2t, Bzt: class {}, gqt: class {}, fqt: class {}, Bmt: {}, oj: { SELECTED_CHANGED: 'selected' } };
  const update = method('dqt', 'PrivateUpdateCardUis', deps);
  const changed = method('dqt', 'CardUI_SelectedChanged', deps);
  Object.assign(hand, { activatedCardtems: [], muniuCardUis: [], equipCardUis: [], stateCardUis: [], skillCardLabelChange() {},
    updateCardAvatarSkill() {}, layoutEquipCard() {}, sendSelectCards() {}, event() {},
    StartSelectCard(context) { this.selectCardContext = context; update.call(this); } });
  const bar = { visible: false, setOkBtnText() {}, Show(_owner, _update, _result, message) { this.prompt = message; } };
  Object.assign(ui, { Pt: bar, GetNewSelectCardContext: () => ({ ClearCardSelector() {} }), ShowSelectErrTips() {},
    ShowButtonBar: method('YKi', 'ShowButtonBar', { V2t, gNt: { Confirm2: 'ok' } }),
    StartSelectCardOverLoad: method('YKi', 'StartSelectCardOverLoad') });
  for (const card of cards) {
    Object.assign(card, { UpdateDefaultFrame() {}, LightOn() { this.Gray = false; }, LightOff() { this.Gray = true; } });
    card.Card.G = function (value) {
      this.Selected = card.Selected = value;
      changed.call(hand, { CardUi: card, Card: this });
    };
  }
  method('YKi', 'startSelectCard').call(ui, 1, selector, () => {}, 'choose two');
  assert.equal(bar.visible, true);
  assert.equal(bar.prompt, 'choose two');
  const grades = [];
  for (const card of cards) {
    card.on('CARD_ROLL_OVER', hand, hover);
    card.on('CARD_CLICK', hand, click);
    card.on('CARD_ROLL_OVER', hand, () => grades.push(seat.Gradation));
  }
  local.prepare(scene, ui, '1');
  local.refresh();
  fail = true;
  const beforeError = hand.layouts;
  cards[0].event('CARD_ROLL_OVER', { CardUi: cards[0] });
  assert.equal(hand.layouts, beforeError + 1);
  await Promise.resolve(); // Local cosmetics run after all native rollover listeners.
  assert.equal(cards[0].overEffect, null);
  fail = false;
  for (const card of cards) {
    assert.equal(card.event, Dispatcher.prototype.event);
    card.event('CARD_ROLL_OVER', { CardUi: card });
    await Promise.resolve();
    assert.equal(card.overEffect.mouseEnabled, false);
    assert.equal(card.overEffect.mouseChildren, false);
    assert.equal(hit(), renderer);
    card.overEffect.mouseEnabled = true;
    assert.equal(hit(), card.overEffect);
    card.overEffect.mouseEnabled = false;
    card.event('CARD_CLICK', { CardUi: card });
  }
  assert.ok(models.every(card => card.Selected));
  assert.deepEqual(selected, models);
  const layoutsBeforeFailure = hand.layouts;
  fail = true;
  cards[0].event('CARD_ROLL_OVER', { CardUi: cards[0] });
  assert.equal(hand.layouts, layoutsBeforeFailure + 1);
  await Promise.resolve();
  assert.equal(destroyed, 2);
  assert.equal(cards[0].overEffect, null);
  assert.deepEqual(grades, [1, 1, 1, 1]);
  blocked.add(11);
  update.call(hand);
  assert.deepEqual(cards.map(card => [card.Activated, card.Gray]), [[false, true], [true, false]]);
  blocked.clear();
  update.call(hand);
  assert.deepEqual(cards.map(card => [card.Activated, card.Gray]), [[true, false], [true, false]]);
  hand.cardUis = [];
  cards[0].event('CARD_ROLL_OVER', { CardUi: cards[0] });
  await Promise.resolve();
  assert.equal(destroyed, 2);
  // Reusing the same card before the poll can reverse native/listener order.
  fail = false;
  const reused = cards[0];
  reused.Card = { CardId: 99 };
  hand.cardUis = [reused];
  reused.RollOvered = false;
  reused.off('CARD_ROLL_OVER', hand, hover);
  reused.on('CARD_ROLL_OVER', hand, hover);
  reused.event('CARD_ROLL_OVER', { CardUi: reused });
  await Promise.resolve();
  assert.equal(reused.overEffect.mouseEnabled, false);
  local.prepare(null, null, '1');
  await Promise.resolve();
  assert.equal(seat.Gradation, 1);
});
