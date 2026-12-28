import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { mountPluginUI } from '../src/ui/plugin-ui.js';
import { renderHistory } from '../src/plugins/social/index.js';
import { renderBubblePanel } from '../src/plugins/social/bubbles.js';
import { createLampBanner } from '../src/plugins/social/lamps.js';
import { activate as backgrounds } from '../src/plugins/backgrounds/index.js';
import { createBackgroundPane } from '../src/plugins/backgrounds/native-pane.js';
import { openDetails, renderAlerts } from '../src/plugins/ledger/ui.js';
import { activate as appearances } from '../src/plugins/appearances/panel.js';
import { showContributionPanel } from '../src/plugins/appearances/contribution-panel.js';
import { renderSkinPanel } from '../src/plugins/skins/panel.js';
import { createSkinDownload } from '../src/plugins/skins/download.js';
import { addSkinDetailControls } from './fixtures/skin-detail-action.js';
import { BATTLE_LOOKUP_URL } from '../src/shared/battle-contributions.js';

function fixture(t) {
  const { window } = new JSDOM('<main></main>', { url: 'https://game.test/' });
  const { document } = window, scope = new ResourceScope(), root = document.querySelector('main');
  t.after(() => { scope.dispose(); window.close(); });
  const requests = [], granted = new Set(), files = [], pickers = [], errors = [];
  const who = { id: '41' };
  const permissions = {
    has: key => granted.has(key),
    request(key, reason) {
      return new Promise(resolve => requests.push({ key, reason, finish(ok) {
        if (ok) granted.add(key);
        resolve(ok);
      } }));
    },
  };
  const ctx = { window, document, scope, permissions, native: { account: () => who, observe() {}, manager() {} },
    themes: { subscribe: () => () => {} }, settings: { get: (key, value) => key === 'crossServer' || value },
    game: { loadConfigData: async () => ({ GameCharacters: { character: [{ a: 1, b: '刘备' }] } }) },
    storage: { get() {} }, notify() {},
    reportError: problem => { if (problem) errors.push(problem); } };
  ctx.ui = mountPluginUI(ctx, () => ctx);
  ctx.ui.registerPanel = ({ render }) => scope.add(render(root));
  window.URL.createObjectURL = () => 'blob:https://game.test/result';
  window.URL.revokeObjectURL = () => {};
  const click = window.HTMLAnchorElement.prototype.click;
  window.HTMLAnchorElement.prototype.click = function () {
    if (this.download) files.push(this.download);
    else click.call(this);
  };
  window.HTMLInputElement.prototype.click = function () { if (this.type === 'file') pickers.push(this); };
  const select = (input, file) => {
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new window.Event('change'));
  };
  const decide = async (key, ok) => {
    assert.equal(requests.length, 1);
    const request = requests.shift();
    assert.equal(request.key, key);
    assert.ok(request.reason);
    request.finish(ok);
    await settle();
    assert.deepEqual(errors, []);
  };
  const button = label => [...document.querySelectorAll('button')].find(node => node.textContent === label);
  return { ctx, root, who, requests, files, granted, button, decide, select, pickers };
}

test('好友导出等到文件许可，归一化账号编号，拒绝和切号均不下载', async t => {
  const { ctx, root, files, requests, button, decide, who, granted } = fixture(t);
  renderHistory(ctx, root, { getRecord: () => ({ accountId: '0000000041', friends: {}, changes: [] }) });
  assert.deepEqual(requests, []);
  const save = button('导出好友记录');
  save.click(); save.click();
  await decide('files', false);
  save.click(); who.id = '42';
  await decide('files', true);
  assert.deepEqual(files, []);
  who.id = '41'; granted.clear();
  save.click();
  await decide('files', true);
  assert.deepEqual(files, ['好友-0000000041.json']);
});

test('好友提醒拒绝不显示，切号和清空都会作废旧消息', async t => {
  const { ctx, granted, decide, who } = fixture(t);
  const banner = createLampBanner(ctx);
  const visible = () => ctx.document.querySelector('[data-social-lamps]');
  banner.showMessage('未授权');
  await decide('notify', false);
  assert.equal(visible(), null);
  banner.show('甲', ['武将']);
  who.id = '42';
  await decide('notify', true);
  assert.equal(visible(), null);
  granted.clear();
  banner.showMessage('已撤销');
  banner.clear();
  await decide('notify', true);
  assert.equal(visible(), null);
  banner.showMessage('当前提醒');
  assert.match(visible().textContent, /当前提醒/);
});

test('气泡文件选择前申请，直接派发 change、切号、撤权都不导入', async t => {
  const { ctx, root, pickers, requests, button, decide, select, granted, who } = fixture(t);
  const imported = [];
  renderBubblePanel(ctx, root, {
    state: () => ({ id: who.id, enabled: true, ready: true }), subscribe: () => () => {},
    importImage: file => imported.push(file.name),
  });
  const upload = button('导入图片'), input = root.querySelector('input[type=file]');
  select(input, { name: 'unauthorized' });
  assert.deepEqual(requests, []);
  upload.click(); upload.click();
  assert.deepEqual(pickers, []);
  await decide('files', false);
  assert.deepEqual(pickers, []);
  upload.click();
  await decide('files', true);
  assert.equal(pickers[0], input);
  who.id = '42'; select(input, { name: 'previous' });
  upload.click();
  assert.equal(pickers[1], input, 'already granted opens synchronously');
  granted.clear(); select(input, { name: 'revoked' });
  await settle();
  upload.click();
  await decide('files', true);
  select(input, { name: 'ok' });
  assert.deepEqual(imported, ['ok']);
});

test('背景工具面板和原生历史页分别检查授权，关闭再打开不接续旧选择', async t => {
  const { ctx, root, pickers, requests, decide, select, granted } = fixture(t);
  const imported = [];
  ctx.backgrounds = { register() {}, subscribe: () => () => {}, listHistory: async () => [],
    selectLocal: file => imported.push(file.name) };
  backgrounds(ctx);
  assert.deepEqual(requests, []);
  root.querySelector('.bg-picker').click();
  await decide('files', true);
  select(pickers[0], { name: 'background' });
  granted.clear();
  ctx.ui.nativeTheme = { watch: () => () => {} };
  const pane = createBackgroundPane(ctx, ctx.scope, {
    uploadIcon: 'download', selectTab() {}, closeNative() {}, isCurrent: () => true,
  });
  const rect = { left: 10, top: 10, width: 100, height: 100, rotation: 0 };
  pane.layout(rect, rect);
  const history = ctx.document.querySelector('[data-sgs-background-history]').shadowRoot;
  history.querySelector('.upload').click();
  pane.layout(null, null);
  pane.layout(rect, rect);
  await decide('files', true);
  assert.equal(pickers.length, 1);
  history.querySelector('.upload').click();
  select(pickers[1], { name: 'native' });
  assert.deepEqual(imported, ['background', 'native']);
});

test('皮肤导入在授权后重新核对武将席位', async t => {
  const { ctx, root, button, requests, decide, pickers, select } = fixture(t);
  const target = { key: '1', seat: {}, general: {}, label: '测试', isSelf: true }, imported = [];
  const stop = renderSkinPanel(ctx, { refresh: () => [target], canReset: () => false,
    importPortrait: (_, file) => imported.push(file.name) }, () => {}, root);
  t.after(stop);
  assert.deepEqual(requests, []);
  const upload = button('导入自定义图片');
  upload.click();
  target.general = {};
  await decide('files', true);
  assert.equal(pickers.length, 0);
  upload.click();
  select(pickers[0], { name: 'ok' });
  assert.deepEqual(imported, ['ok']);
});

test('原生皮肤详情等待授权后才取图，切换形态取消旧操作', async t => {
  const { ctx, files, requests, decide, granted } = fixture(t);
  const stage = {}, detail = { parent: stage, showMaxSkinWindow() {}, updateSkinInfo() {}, Close() {},
    skinData: { skinBaseVo: { skinID: 11, skinname: '原画', SkinBigUrl: () => 'res/skin.png' } },
    skinImg: { localToGlobal: () => ({ x: 12, y: 12 }) } };
  const action = addSkinDetailControls(detail);
  detail.closeBtn.constructor.prototype.on = function (_event, _caller, activate) { this.click = activate; };
  const dispatcher = { _events: { OPEN_WINDOW: { caller: { WindowInstanceDict: { getStringKey: () => detail } } } } };
  ctx.game.getDispatcher = () => dispatcher;
  ctx.window.Laya = { stage, Point: class {} };
  let reads = 0;
  ctx.window.fetch = async () => { reads++; return { ok: true, blob: async () => new ctx.window.Blob(['image']) }; };
  createSkinDownload(ctx);
  assert.deepEqual(requests, []);
  action('download').click();
  await decide('files', false);
  action('download').click();
  detail.juexingState = 2;
  await decide('files', true);
  assert.equal(reads, 0);
  granted.clear();
  action('download').click();
  await decide('files', true);
  assert.equal(reads, 1);
  assert.deepEqual(files, ['原画_11_2.png']);
});

test('账本只在导出和恢复时申请，授权前不重读流水，关闭后不打开文件选择', async t => {
  const { ctx, who, requests, button, files, pickers, decide, granted } = fixture(t);
  let reads = 0;
  const details = openDetails(ctx, { view: () => ({ who, records: [] }), load() {}, subscribe: () => () => {},
    refreshLocal() { reads++; return true; } });
  assert.deepEqual(requests, []);
  const save = button('导出筛选日志');
  save.click(); save.click();
  await decide('files', false);
  assert.equal(reads, 0);
  save.click();
  await decide('files', true);
  assert.equal(reads, 1);
  assert.deepEqual(files, ['账本-41.json']);
  granted.clear();
  button('恢复本号备份').click();
  details.dispose();
  await decide('files', true);
  assert.deepEqual(pickers, []);
});

test('账本弹层遵守通知拒绝，过期提示不回放', async t => {
  const { ctx, decide, granted } = fixture(t);
  let alerts = [], draw;
  renderAlerts(ctx, { getAlerts: () => alerts, subscribe(fn) { draw = fn; return () => {}; } });
  const dialog = ctx.document.querySelector('[role=alertdialog]');
  alerts = ['拒绝提示']; void draw();
  await decide('notify', false);
  assert.ok(dialog.hidden);
  alerts = ['旧提示']; void draw();
  alerts = []; void draw();
  await decide('notify', true);
  assert.ok(dialog.hidden);
  granted.clear();
  alerts = ['当前提示']; void draw();
  await decide('notify', true);
  assert.equal(dialog.hidden, false);
  assert.match(dialog.textContent, /当前提示/);
  assert.doesNotMatch(dialog.textContent, /旧提示|拒绝提示/);
});

test('出框与胜率统计复用文件许可，拒绝可重试，切号后不恢复', async t => {
  const { ctx, requests, button, files, pickers, select, who, decide } = fixture(t);
  appearances(ctx);
  assert.deepEqual(requests, []);
  button('恢复工具箱备份').click();
  await decide('files', false);
  assert.deepEqual(pickers, []);
  button('导出').click();
  await decide('files', true);
  assert.deepEqual(files, ['出框与胜率统计-41.json']);
  button('恢复工具箱备份').click();
  assert.equal(pickers.length, 1);
  who.id = '42';
  let reads = 0;
  select(pickers[0], { text: () => { reads++; return '{}'; } });
  assert.equal(reads, 0);
});

test('个人战绩链接在获得权限前不暴露可直接打开的地址，拒绝、离开和键盘操作分别处理', async t => {
  const { ctx, requests, decide, granted } = fixture(t);
  const opened = [];
  ctx.window.open = (...args) => opened.push(args);
  const show = () => showContributionPanel(ctx, {
    contribution: { settings: () => ({ choice: 'off' }) }, subscribe: () => () => {},
  }, false);
  const panel = show();
  const link = panel.host.shadowRoot.querySelector('.query-actions a');
  assert.equal(link.hasAttribute('href'), false);
  assert.deepEqual(requests, []);
  link.click();
  await decide('navigation', false);
  assert.deepEqual(opened, []);
  link.dispatchEvent(new ctx.window.KeyboardEvent('keydown', { key: 'Enter' }));
  await decide('navigation', true);
  assert.deepEqual(opened, [[BATTLE_LOOKUP_URL, '_blank', 'noopener,noreferrer']]);
  panel.close();
  const reopened = show();
  assert.equal(reopened.host.shadowRoot.querySelector('.query-actions a').href, BATTLE_LOOKUP_URL);
  reopened.close();
  granted.clear();
  const next = show();
  next.host.shadowRoot.querySelector('.query-actions a').click();
  next.close();
  await decide('navigation', true);
  assert.equal(opened.length, 1);
});
