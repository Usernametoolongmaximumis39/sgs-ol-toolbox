import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { Settings } from '../src/core/storage.js';
import { createGameAdapter } from '../src/core/game.js';
import { createShell } from '../src/ui/shell.js';
import { DEFAULT_SCREENSHOT_SHORTCUT, matchesShortcut, shortcutFromEvent, hideNativeOverlays, captureNative, createScreenshotController } from '../src/core/screenshot.js';

test('Fengji uses the recipient’s current slash bonus only in their play phase', () => {
  let bonus = 1;
  const state = { Targets: [] };
  const seat = { InDealRound: true, GetSeatState: () => state, GetStateValue: id => id === 321 ? bonus : 99, shaInfo: {} };
  const demo = { scene: { SceneName: 'GameScene', SelfSeatUi: { Seat: seat } } };
  const game = createGameAdapter({ __SGS_TOOLBOX_DEMO__: demo });
  assert.equal(game.getRemainingSlash(), 2);
  state.Targets = [1, 1]; assert.equal(game.getRemainingSlash(), 1);
  state.Targets = [1, 2]; assert.equal(game.getRemainingSlash(), 1);
  state.Targets = [2, 2]; assert.equal(game.getRemainingSlash(), 0);
  state.Targets = [0, 1]; bonus = 0; assert.equal(game.getRemainingSlash(), 1);
  bonus = 2; assert.equal(game.getRemainingSlash(), 3);
  seat.shaInfo.Disabled = true; assert.equal(game.getRemainingSlash(), 0);
  seat.shaInfo.Disabled = false; seat.InDealRound = false; assert.equal(game.getRemainingSlash(), 1);
});

test('remaining slash uses native state including zero, extra uses and unlimited; no stale lobby values', () => {
  let targets = [1, 3], disabled = false, unlimited = false;
  const seat = { GetSeatState: id => { assert.equal(id, 1); return { Targets: targets }; }, shaInfo: { get Disabled() { return disabled; }, get NoLimit() { return unlimited; } } };
  const demo = { scene: { SceneName: 'GameScene', SelfSeatUi: { Seat: seat } } };
  const game = createGameAdapter({ __SGS_TOOLBOX_DEMO__: demo });
  assert.equal(game.getRemainingSlash(), 2);
  targets = [3, 3]; assert.equal(game.getRemainingSlash(), 0);
  targets = [0, 1, 0, 0, 9999]; assert.equal(game.getRemainingSlash(), Infinity);
  disabled = true; assert.equal(game.getRemainingSlash(), 0);
  disabled = false; targets = []; assert.equal(game.getRemainingSlash(), 1);
  unlimited = true; assert.equal(game.getRemainingSlash(), Infinity);
  demo.scene = { SceneName: 'HallScene' }; assert.equal(game.getRemainingSlash(), null);
  demo.scene = { SceneName: 'GameScene' }; assert.equal(game.getRemainingSlash(), null);
});

test('original capture hides hall controls and match additions and restores both on renderer failure', () => {
  const sort = { name: 'sgs-toolbox-hand-sort', visible: true }, timer = { name: 'sgs-toolbox-countdown', visible: false }, skin = { name: 'sgs-toolbox-skin-controls', visible: true };
  const stage = { width: 20, height: 10, _children: [sort, timer, skin], drawToCanvas() { assert.equal(sort.visible, false); assert.equal(skin.visible, false); throw new Error('render failed'); } };
  const restore = hideNativeOverlays(stage); restore(); assert.equal(sort.visible, true); assert.equal(timer.visible, false);
  assert.throws(() => captureNative({ Laya: { stage }, document: { createElement: () => ({ getContext: () => ({}) }) } }, {}, true), /render failed/);
  assert.equal(sort.visible, true); assert.equal(timer.visible, false); assert.equal(skin.visible, true);
});

test('native transaction restores setter state, inherited keys and deferred text even on a failing hook', () => {
  let visible = true;
  const label = Object.create({
    text: 'original label',
    get visible() { return visible; },
    set visible(value) { visible = value; },
    typeset() { this.rendered = this.text; }
  });
  const events = [];
  assert.throws(() => hideNativeOverlays(null, tx => {
    tx.set(label, 'text', 'native');
    tx.hide(label);
    tx.defer(() => events.push(1));
    tx.defer(() => events.push(2));
    assert.equal(visible, false);
    assert.equal(label.rendered, 'native');
    throw Error('missing original');
  }), /missing original/);
  assert.deepEqual(events, [2, 1]);
  assert.equal(visible, true);
  assert.equal(label.rendered, 'original label');
  assert.equal(Object.hasOwn(label, 'text'), false);
  assert.equal(Object.hasOwn(label, 'visible'), false);
  const broken = { name: 'sgs-native', set visible(value) { visible = value; if (!value) throw Error('setter'); }, get visible() { return visible; } };
  assert.throws(() => hideNativeOverlays({ _children: [broken] }), /setter/);
  assert.equal(visible, true);
});

test('classic draw lists are masked once, ignoring cycles, destroyed nodes, unrelated native controls and lazy getters', () => {
  const a = { visible: true, name: 'toolbox-official-card-local' };
  const b = { visible: true, name: 'sgs-seat-name-toggle' };
  const c = { visible: true, name: 'sgs-pool', destroyed: true };
  const d = { visible: true, name: 'btnStart' };
  const stage = { textureList: [a], drawContaniers: [{ Childs: [b, c, d] }], get Childs() { throw Error('lazy'); } };
  stage._children = [stage, a];
  let tx;
  const restore = hideNativeOverlays(stage, value => { tx = value; tx.defer(() => { throw Error('cleanup'); }); });
  assert.deepEqual([a, b, c, d].map(x => x.visible), [false, false, true, true]);
  assert.throws(restore, /cleanup/);
  assert.doesNotThrow(restore);
  assert.throws(() => tx.hide(a), /截图已结束/);
  assert.ok([a, b, c, d].every(x => x.visible));
  assert.throws(() => captureNative({ Laya: { stage }, document: { createElement: () => ({ getContext: () => ({}) }) } },
    { width: 1, height: 1, getContext: () => ({}) }, true), /引擎不支持/);
  assert.equal(a.visible, true);
});

function screenshotFixture() {
  const scope = new ResourceScope(), writes = [], notices = [], renders = [];
  const live = { card: 'custom', background: 'custom', skin: 'custom' };
  const source = { width: 1, height: 1, getBoundingClientRect() { return this; } };
  const state = { hide: false, id: '123456', reads: 0, stamps: 0, layers: 0, destroys: 0 };
  const win = {
    Laya: { Render: { canvas: source }, stage: {
      drawToCanvas() {
        renders.push({ ...live });
        return { source, destroy() { state.destroys++; } };
      }
    } },
    document: Object.assign(new EventTarget(), {
      querySelectorAll() { state.layers++; return []; },
      createElement() { return {
        getContext() { return { drawImage() {} }; },
        toBlob(cb, type) { cb(new Blob(['fixture'], { type })); }
      }; }
    }),
    Blob, ClipboardItem: class { constructor(data) { this.data = data; } },
    navigator: { clipboard: { async write(items) {
      assert.equal(items.length, 1);
      await items[0].data['image/png'];
      writes.push(items[0].data);
    } } }
  };
  const controller = createScreenshotController({
    window: win, game: {}, scope, notify: value => notices.push(value), settings: { get: () => state.hide },
    getAccount: () => { state.reads++; return { id: state.id, nickname: 'private' }; },
    stampScreenshot: () => () => state.stamps++,
    cardStyles: { prepareOriginalScreenshot: tx => tx.set(live, 'card', 'native') },
    backgrounds: { prepareOriginalScreenshot: tx => tx.set(live, 'background', 'native') }
  });
  const off = controller.onOriginalScreenshot(tx => tx.set(live, 'skin', 'native'));
  return { scope, state, writes, notices, renders, controller, live, off };
}

test('the Taoyuan click forces an original PNG and account text on one clipboard item with synchronous rollback', async () => {
  const { scope, state, writes, renders, controller, live, off } = screenshotFixture();
  const pending = controller.captureForTaoyuan();
  assert.deepEqual(live, { skin: 'custom', card: 'custom', background: 'custom' });
  assert.deepEqual(renders, [{ skin: 'native', card: 'native', background: 'native' }]);
  assert.equal(await controller.capture(), false);
  assert.equal(await pending, true);
  assert.equal((await writes[0]['image/png']).type, 'image/png');
  assert.equal(await writes[0]['text/plain'].text(), '三国杀OL ID：123456');
  assert.equal(state.stamps, 0);
  assert.equal(state.layers, 0);
  await controller.capture({ isTrusted: true });
  assert.deepEqual(renders[1], live);
  assert.deepEqual(Object.keys(writes[1]), ['image/png']);
  assert.equal(state.stamps, 1);
  assert.equal(state.layers, 1);
  off();
  state.hide = true;
  await controller.capture();
  assert.deepEqual(renders[2], { skin: 'custom', card: 'native', background: 'native' });
  assert.deepEqual(Object.keys(writes[2]), ['image/png']);
  assert.equal(state.reads, 1);
  assert.equal(state.destroys, 3);
  scope.dispose();
  assert.equal(await controller.captureForTaoyuan(), false);
});

test('missing or invalid account ID leaves no text; missing originals block clipboard writes and preserve the live render', async () => {
  const { scope, controller, state, writes, notices, live } = screenshotFixture();
  for (state.id of [0, -1, '1\n2', '1e3', '999999999999999999999', null, undefined]) {
    assert.equal(await controller.captureForTaoyuan(), true);
    assert.deepEqual(Object.keys(writes.at(-1)), ['image/png']);
    assert.match(notices.at(-1), /未读取到游戏 ID/);
  }
  controller.onOriginalScreenshot(() => { throw Error('原图不可用'); });
  const count = writes.length;
  assert.equal(await controller.captureForTaoyuan(), false);
  assert.match(notices.at(-1), /原图不可用/);
  assert.equal(writes.length, count);
  assert.deepEqual(live, { skin: 'custom', card: 'custom', background: 'custom' });
  scope.dispose();
});

test('compact shell remembers collapse, preserves expanded width and records/clears shortcuts', async () => {
  const dom = new JSDOM('<body/>', { url: 'https://example.com' }), win = dom.window;
  const scope = new ResourceScope(), settings = new Settings(win.localStorage);
  const shell = createShell({ window: win, document: win.document, settings, scope });
  let shots = 0; shell.setHandlers({ screenshot: () => shots++ });
  shell.shadow.querySelector('[data-collapse]').click(); assert.equal(settings.get('collapsed'), true);
  shell.setRemainingSlash(0); assert.equal(shell.shadow.querySelector('[data-slash]').textContent, '0');
  shell.shadow.querySelector('[data-screenshot]').click(); assert.equal(shots, 1);
  shell.shadow.querySelector('[data-expand]').click(); assert.equal(shell.host.hasAttribute('data-collapsed'), false);
  shell.shadow.querySelector('[data-category="manage"]').click();
  [...shell.shadow.querySelectorAll('.tabs button')].find(n => n.textContent === '设置').click();
  await new Promise(resolve => setTimeout(resolve));
  const input = shell.shadow.querySelector('[aria-label="截图快捷键"]');
  input.dispatchEvent(new win.KeyboardEvent('keydown', { code: 'KeyP', key: 'p', altKey: true, bubbles: true }));
  assert.equal(settings.get('screenshotShortcut').code, 'KeyP');
  assert.equal(settings.get('screenshotShortcut').alt, true);
  [...shell.shadow.querySelectorAll('button')].find(n => n.textContent === '清除快捷键').click();
  assert.equal(settings.get('screenshotShortcut'), null);
  scope.dispose(); win.close();
});

test('shortcut ignores typing/repeats/composition, exact modifiers and is removed on disposal', async () => {
  const dom = new JSDOM('<input/>', { url: 'https://example.com' }), win = dom.window;
  const scope = new ResourceScope(), settings = new Settings(win.localStorage); let notices = 0;
  createScreenshotController({ window: win, game: {}, settings, scope, notify: () => notices++ });
  const event = extra => new win.KeyboardEvent('keydown', { code: 'KeyS', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true, ...extra });
  assert.equal(matchesShortcut(event(), DEFAULT_SCREENSHOT_SHORTCUT), true);
  assert.equal(matchesShortcut(event({ altKey: true }), DEFAULT_SCREENSHOT_SHORTCUT), false);
  assert.equal(shortcutFromEvent(new win.KeyboardEvent('keydown', { code: 'ShiftLeft' })), null);
  win.document.querySelector('input').dispatchEvent(event());
  win.document.dispatchEvent(event({ repeat: true })); win.document.dispatchEvent(event({ isComposing: true }));
  assert.equal(notices, 0);
  win.document.dispatchEvent(event()); assert.equal(notices, 1);
  scope.dispose(); win.document.dispatchEvent(event()); assert.equal(notices, 1); win.close();
});
