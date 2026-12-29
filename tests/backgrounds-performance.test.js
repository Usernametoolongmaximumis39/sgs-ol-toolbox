import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { createBackgroundPane } from '../src/plugins/backgrounds/native-pane.js';
import { bindOfficialWallpaper } from '../src/plugins/backgrounds/official-wallpaper.js';
import { createWallpaperPreview } from '../src/plugins/backgrounds/wallpaper-preview.js';

const flush = () => new Promise(resolve => setImmediate(resolve));
const rect = { left: 0, top: 0, width: 240, height: 320, rotation: 0 };

function fixture(t) {
  const { window } = new JSDOM('<main data-sgs-toolbox="core"></main>');
  const { document } = window, scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  const ui = { icon: () => document.createElement('span'), mountStyles() {}, nativeTheme: { watch() {} } };
  return { window, document, scope, ui };
}

test('background preview uses the native negative cache on pointer input and still discovers uncached clients', t => {
  const ctx = fixture(t);
  let visits = 0, queued;
  const stage = { _children: Array.from({ length: 1000 }, () => ({ get botBtn() { visits++; } })) };
  ctx.window.Laya = { stage, Event: { CLICK: 'click' } };
  let cached = null;
  const dispatcher = { _events: { OPEN_WINDOW: { caller: { WindowInstanceDict: { getStringKey: () => cached } } } } };
  ctx.game = { getDispatcher: () => dispatcher };
  ctx.backgrounds = { subscribe() {} };
  ctx.scope.timeout = fn => { queued = fn; };
  const pointer = () => { ctx.document.dispatchEvent(new ctx.window.Event('pointerup')); queued(); };
  createWallpaperPreview(ctx);
  visits = 0;
  for (let i = 0; i < 10; i++) pointer();
  assert.equal(visits, 0);
  const preview = {
    parent: stage, constructor: { BTN_ST_USE: 1 }, imgInUse: { visible: false },
    crtData: { ID: 1, Name: '原图', BgURL: 'res/art.png' }, crtBgId: 1,
    clickBotBtn() {}, getBtnSt() {}, updateBg() {}, updateUI() {}, updateSkinBtn() {},
  };
  const button = preview.botBtn = { label: '原生', _events: { click: { caller: preview, method: preview.clickBotBtn } } };
  cached = preview;
  pointer();
  assert.equal(button.label, '仅本地使用');
  preview.visible = false;
  pointer();
  assert.equal(button.label, '原生');
  assert.equal(visits, 0);
  delete dispatcher._events.OPEN_WINDOW;
  stage._children.push(preview);
  preview.visible = true;
  pointer();
  assert.equal(button.label, '仅本地使用');
  ctx.scope.dispose();
  assert.equal(button._events.click.method, preview.clickBotBtn);
});

test('official wallpaper refresh visits a long list linearly and releases retired native tiles', t => {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  let reads = 0;
  const original = () => {};
  const items = Array.from({ length: 128 }, () => ({ useWall: original }));
  const owner = { wallPaperItems: new Proxy(items, { get(target, key, receiver) {
    if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
    return Reflect.get(target, key, receiver);
  } }) };
  const refresh = bindOfficialWallpaper({}, {}, owner, scope, () => true, {});
  refresh();
  const first = items[0].useWall;
  reads = 0;
  refresh();
  assert.ok(reads <= 2 * items.length, `read ${reads} entries for ${items.length} tiles`);
  assert.equal(items[0].useWall, first);
  const retired = items.pop();
  refresh();
  assert.equal(retired.useWall, original);
  scope.dispose();
  assert.equal(items[0].useWall, original);
});

function historyFixture(t) {
  const ctx = fixture(t);
  const entries = Array.from({ length: 120 }, (_, id) => ({ id: String(id), name: '背景' + id, source: '本地图片' }));
  let reads = 0;
  const backgrounds = ctx.backgrounds = {
    current: entries[0], currentHistoryId: '0', framing: { x: 0, y: 0, zoom: 100 },
    async listHistory() { reads++; return [...entries]; },
  };
  const pane = createBackgroundPane(ctx, ctx.scope, { isCurrent: () => true, selectTab() {} });
  const host = ctx.document.querySelector('[data-sgs-background-history]');
  return { ...ctx, pane, host, shadow: host.shadowRoot, entries, reads: () => reads, backgrounds };
}

test('dragging a background slider skips the history grid and leaves unrelated axes alone', async t => {
  const { window, pane, shadow, backgrounds, reads } = historyFixture(t);
  pane.layout(rect, rect);
  await flush();
  const grid = shadow.querySelector('.history');
  const mutations = new window.MutationObserver(() => {});
  const watch = node => mutations.observe(node, { attributes: true, childList: true, subtree: true });
  watch(grid);
  const axes = shadow.querySelectorAll('.bg-axis');
  watch(axes[0]); watch(axes[2]);
  for (let i = 1; i <= 10; i++) {
    backgrounds.framing.x = i;
    pane.refresh('framing');
  }
  assert.equal(axes[1].querySelector('input').value, '10');
  assert.equal(reads(), 1);
  assert.equal(mutations.takeRecords().length, 0);
  backgrounds.currentHistoryId = '92';
  pane.refresh();
  assert.equal(grid.querySelector('[aria-pressed=true]').dataset.historyId, '92');
  assert.equal(grid.querySelectorAll('[aria-pressed=true]').length, 1);
  assert.equal(mutations.takeRecords().filter(m => grid.contains(m.target)).length, 4);
  mutations.disconnect();
  backgrounds.setFraming = () => { throw new Error('存储已满'); };
  const slider = axes[1].querySelector('input');
  slider.value = '11';
  slider.dispatchEvent(new window.Event('input'));
  assert.equal(slider.value, '10');
  assert.match(shadow.querySelector('.bg-save-error').textContent, /存储已满/);
});

test('history refresh coalesces synchronous notifications and preserves later changes and focus', async t => {
  const { pane, shadow, entries, reads, backgrounds } = historyFixture(t);
  pane.layout(rect, rect);
  await flush();
  const original = shadow.querySelector('.history-card');
  original.focus();
  entries.unshift({ id: 'new', name: '新背景', source: '本地图片' });
  for (let i = 0; i < 6; i++) pane.refresh();
  await flush();
  assert.equal(reads(), 2);
  assert.equal(shadow.querySelector('.history-card').dataset.historyId, 'new');
  assert.equal(shadow.activeElement, original);
  let release;
  const list = backgrounds.listHistory;
  backgrounds.listHistory = () => new Promise(resolve => { release = resolve; });
  pane.refresh();
  await flush();
  backgrounds.listHistory = list;
  entries[0] = { ...entries[0], name: '较新背景' };
  pane.refresh();
  release([]);
  await flush();
  assert.equal(shadow.querySelector('.history-card').title, '较新背景');
  pane.refresh();
  pane.layout(null, null);
  await flush();
  assert.equal(reads(), 3);
  assert.equal(shadow.querySelector('.history-card'), null);
});

test('a new history thumbnail replaces just that card and keeps the selection and focus', async t => {
  const { pane, shadow, entries, window } = historyFixture(t);
  pane.layout(rect, rect);
  await flush();
  const grid = shadow.querySelector('.history'), first = grid.firstElementChild;
  first.focus();
  const changed = [];
  const mutations = new window.MutationObserver(changes => changed.push(...changes));
  mutations.observe(grid, { childList: true });
  entries[0] = { ...entries[0], preview: 'data:image/png;base64,AA==' };
  pane.refresh();
  await flush();
  assert.deepEqual(changed.flatMap(mutation => [...mutation.removedNodes]), [first]);
  assert.equal(grid.firstElementChild.getAttribute('aria-pressed'), 'true');
  assert.equal(shadow.activeElement, grid.firstElementChild);
  mutations.disconnect();
});

test('idle and hidden background panes do not mutate DOM or read hidden styles', t => {
  const { window, pane, host, shadow } = historyFixture(t);
  let styleReads = 0;
  window.getComputedStyle = () => { styleReads++; return { getPropertyValue: () => '1px' }; };
  pane.layout(rect, rect);
  assert.equal(host.style.getPropertyValue('--sgs-font-offset'), '1px');
  pane.layout(null, null);
  styleReads = 0;
  const mutations = new window.MutationObserver(() => {});
  mutations.observe(host, { attributes: true });
  mutations.observe(shadow, { attributes: true, subtree: true });
  for (let i = 0; i < 20; i++) pane.layout(null, null);
  assert.equal(styleReads, 0);
  assert.equal(mutations.takeRecords().length, 0);
  pane.layout(rect, null);
  mutations.takeRecords();
  pane.layout(rect, null);
  assert.equal(mutations.takeRecords().length, 0);
  assert.equal(shadow.querySelector('.tab-key').getAttribute('aria-expanded'), 'false');
  mutations.disconnect();
});
