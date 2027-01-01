import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createEffectController } from '../src/plugins/effects/native.js';
import { bindDrawInput, withNativeListener } from '../src/plugins/effects/draw-input.js';

class Node {
  _events = {};
  children = [];
  width = 1080;
  height = 620;
  visible = true;
  on(type, caller, method) { (this._events[type] ??= []).push({ caller, method }); }
  off(type, caller, method) {
    this._events[type] = this._events[type]?.filter(h => h.caller !== caller || h.method !== method);
  }
  event(type, ...args) {
    for (const h of this._events[type] || []) h.method.apply(h.caller, args);
    return true;
  }
  size(w, h) { this.width = w; this.height = h; }
  pos(x, y) { Object.assign(this, { x, y }); }
  addChild(node) { node.parent = this; this.children.push(node); return node; }
  destroy() { this.destroyed = true; this.parent.children = this.parent.children.filter(n => n !== this); }
}
const button = x => Object.assign(new Node(), { x, y: 440, width: 157, height: 60 });

function blessing(t) {
  const scope = new ResourceScope(), stage = new Node(), dispatcher = new Node(), settings = new Map();
  const view = stage.addChild(Object.assign(new Node(), { blessOneBtn: button(350), blessTenBtn: button(572),
    mode: 0, selectId: 3, checkDrawClickAllowed: () => false, tabGroup: new Node() }));
  dispatcher.on('OPEN_WINDOW', { WindowInstanceDict: { getStringKey: key => key === 'BlessNewWindowView' ? view : null } }, () => {});
  const classes = new Map(), proxy = new Node(), screenshots = new Set();
  const ctx = { scope, settings, window: { Laya: { Sprite: Node, Text: Node, stage,
    Event: { REMOVED: 'removed', CLICK: 'click', RESIZE: 'resize' }, timer: { runTimer: (o, fn) => fn.call(o) } } },
    ui: { nativeTheme: { surface() {}, palette: {}, watch(fn) { fn(); } },
      onOriginalScreenshot(fn) { screenshots.add(fn); return () => screenshots.delete(fn); } },
    game: { getClass: name => classes.get(name), getDispatcher: () => dispatcher, getScene: () => stage,
      getServerProxy: () => proxy, getSeatUIs: () => [] } };
  const controller = createEffectController(ctx);
  t.after(() => scope.dispose());
  return { view, scope, proxy, settings, controller, classes, screenshots, toggle: () => view.children[0] };
}

test('temporary draw toggle leaves global options intact and resets on tab, replay, disable and restore', t => {
  const { view, scope, settings, controller, screenshots, toggle } = blessing(t);
  assert.equal(view.checkDrawClickAllowed(), false);
  toggle().event('click');
  assert.equal(view.checkDrawClickAllowed(), true);
  assert.equal(controller.getStatus().flags.prob, false);
  assert.equal(settings.size, 0);
  for (let i = 0; i < 5; i++) controller.refresh();
  assert.equal(view.children.length, 1);
  const hidden = [];
  for (const capture of screenshots) capture({ hide: node => hidden.push(node) });
  assert.deepEqual(hidden, [toggle()]);
  view.selectId++;
  view.tabGroup.event('TAP_CLICKED');
  assert.equal(view.checkDrawClickAllowed(), false);
  controller.refresh();
  toggle().event('click');
  controller.setEnabled('draw', false);
  assert.equal(view.checkDrawClickAllowed(), false);
  controller.setEnabled('draw', true);
  assert.equal(view.checkDrawClickAllowed(), true);
  assert.equal(toggle().children[0].text, '全局已屏蔽');
  view.mode = 1;
  controller.refresh();
  assert.equal(view.children.length, 0);
  assert.equal(view.checkDrawClickAllowed(), false);
  view.mode = 0;
  controller.refresh();
  assert.equal(view.checkDrawClickAllowed(), true);
  scope.dispose();
  assert.equal(view.children.length, 0);
  assert.equal(view.checkDrawClickAllowed(), false);
});

test('temporary draw filtering leaves unrelated results alone and closes only the linked nested limited item', async t => {
  const { view, classes, toggle, controller } = blessing(t);
  class Popup {
    parent = view;
    visible = true;
    enterWindow() { this.opened = true; }
    Close() { this.parent = null; }
  }
  class Special extends Popup {
    enterWindow(items, type) { this.closeEventParam = type; this.delayShowSecondWindow(['GetPropXianDingWindow', items]); }
    delayShowSecondWindow() {}
  }
  class Limited extends Popup {}
  classes.set('GetPropSpecialWindow', Special);
  classes.set('GetPropXianDingWindow', Limited);
  toggle().event('click');
  const other = new Special(), parent = new Special(), linked = new Limited(), unrelated = new Limited(), items = [42];
  other.enterWindow([7], 2005);
  parent.enterWindow(items, 2026);
  linked.enterWindow(items);
  unrelated.enterWindow([42]);
  await Promise.resolve();
  assert.equal(other.visible, true);
  assert.equal(parent.visible, false);
  assert.equal(linked.parent, null);
  assert.equal(unrelated.visible, true);
  assert.equal(unrelated.parent, view);
  toggle().event('click');
  assert.equal(parent.visible, true);
  assert.equal(controller.getStatus().warning, '');
});

test('only the targeted saved listener is replaced and it restores on exceptions or handler recycling', () => {
  const owner = new Node(), caller = { fn() {} }, other = { fn() {} };
  owner.on('click', other, other.fn);
  owner.on('click', caller, caller.fn);
  const replacement = () => {};
  assert.throws(() => withNativeListener(owner, 'click', caller, 'fn', replacement, () => {
    assert.equal(owner._events.click[0].method, other.fn);
    assert.equal(owner._events.click[1].method, replacement);
    throw Error('native');
  }), /native/);
  assert.equal(owner._events.click[1].method, caller.fn);
  withNativeListener(owner, 'click', caller, 'fn', replacement, () => { owner._events.click[1].method = other.fn; });
  assert.equal(owner._events.click[1].method, other.fn);
});

function input(t, flip = false) {
  const scope = new ResourceScope(), proxy = new Node(), log = [], buttons = [button(320), button(620)];
  const manager = { applyDrawResult() { this.Drawing = false; }, onDrawUnconfirmed() { this.Drawing = false; }, onDrawError() { this.Drawing = false; } };
  const view = { manager, one: buttons[0], ten: buttons[1], notOpenNum: 5,
    armPriceHold() {}, onClickOneBtn() { this.armPriceHold(); log.push(1); }, onClickBigBtn() { this.armPriceHold(); log.push(5); },
    onOneClick() { manager.Drawing = true; log.push(1); }, onTenClick() { manager.Drawing = true; log.push(10); } };
  const client = { ClientId: 3 }, ctx = { game: { getSelf: () => client, getServerProxy: () => proxy } };
  const page = { name: flip ? 'TreasureNewWindow' : 'Treasure2026View', round: 42, view, scope, buttons,
    active: () => !scope.closed, spec: { buttons: ['one', 'ten'] }, paint() {} };
  buttons[0].on('click', view, flip ? view.onClickOneBtn : view.onOneClick);
  buttons[1].on('click', view, flip ? view.onClickBigBtn : view.onTenClick);
  bindDrawInput(ctx, page, assert.fail);
  t.after(() => scope.dispose());
  return { page, proxy, view, manager, client, log, click: i => buttons[i].event('click') };
}

for (const reason of ['declined', 'unknown', 'other round', 'switch account', 'close page', 'cancel', 'disabled']) {
  test('pending duobao clicks discarded on ' + reason, async t => {
    const { page, manager, client, log, click } = input(t);
    click(0); click(1); click(0);
    assert.equal(page.pending, 2);
    if (reason === 'declined') manager.onDrawError();
    if (reason === 'unknown') manager.onDrawUnconfirmed();
    if (reason === 'cancel') page.cancelWaiting();
    if (reason === 'disabled') page.buttons[1].enabled = false;
    manager.applyDrawResult({ round_id: reason === 'other round' ? 43 : 42 });
    if (reason === 'switch account') client.ClientId++;
    if (reason === 'close page') page.scope.dispose();
    await Promise.resolve();
    assert.deepEqual(log, [1]);
    assert.equal(page.pending, 0);
  });
}

test('flip follows only a confirmed card and reset, does not retry a failed or stale reply', async t => {
  const { page, view, proxy, log, click } = input(t, true);
  click(0); click(0);
  view.notOpenNum = 3;
  page.settled(false);
  await Promise.resolve();
  assert.deepEqual(log, [1]);
  click(1); click(0);
  view._isRequesting = true;
  proxy.event('ClientTreasureNTF', { Protocol: { Result: 23, SeaonId: 42, OPType: 13 } });
  assert.equal(view._isRequesting, false);
  assert.equal(page.pending, 0);
  click(1); click(0);
  view.notOpenNum = 0;
  page.settled(false);
  await Promise.resolve();
  assert.deepEqual(log, [1, 5, 5]);
  view.notOpenNum = 5;
  page.settled(true);
  await Promise.resolve();
  assert.deepEqual(log, [1, 5, 5, 1]);
});
