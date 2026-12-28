import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { Settings } from '../src/core/storage.js';
import { nativeCapabilities } from '../src/shared/native-permissions.js';
import { createShell } from '../src/ui/shell.js';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const example = (id, extra = {}) => ({
  id, name: '自定义工具', version: '1.0.0', author: { name: '<b>小明</b>' }, sha256: 'a'.repeat(64),
  permissions: ['panel', 'storage', 'events'], ...extra,
});

function market(t, installed = [], catalog = []) {
  const { window } = new JSDOM('', { url: 'https://example.org/' });
  // JSDOM does not implement native modal display. Exercise the real shadow
  // tree and event wiring; rendering and modality are checked in Chromium.
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  const scope = new ResourceScope(), settings = new Settings(window.localStorage);
  const shell = createShell({ window, document: window.document, scope, settings });
  t.after(() => { scope.dispose(); window.close(); });
  const client = { getCatalog: async () => ({ plugins: catalog }), getPackage: async entry => ({ manifest: entry, sha256: entry.sha256 }) };
  const decisions = [];
  async function check(pkg, options) {
    const allowed = await options.requestPermissions?.(pkg);
    decisions.push([pkg.manifest.id, allowed]);
    if (!allowed) throw new Error('未授权');
  }
  const manager = {
    list: () => installed,
    async install(pkg, options) {
      await check(pkg, options);
      installed.push({ ...pkg.manifest, isolation: 'isolated', enabled: true, active: true, authorized: true });
    },
    async enable(id, value, options) {
      const item = installed.find(item => item.id === id);
      if (value) await check({ manifest: item, sha256: item.sha256 }, options);
      item.enabled = item.authorized = item.active = value;
      shell.render();
    },
    rollback(id, options) { return check({ manifest: example(id, { version: '0.9.0' }), sha256: 'b'.repeat(64) }, options); },
    revokePermissions(id) {
      const item = installed.find(item => item.id === id);
      item.enabled = item.authorized = item.active = false;
      shell.render();
    },
  };
  shell.setHandlers({ market: () => client, manager }, { deferStartupMarket: true });
  const find = selector => shell.shadow.querySelector(selector);
  find('button[data-open-market]').click();
  const dialog = () => find('dialog.plugin-permissions[open]');
  const click = label => {
    const control = [...(dialog() || shell.shadow).querySelectorAll('button')].find(node => node.textContent === label);
    assert.ok(control && !control.disabled, label);
    control.click();
  };
  function importPackage(manifest) {
    window.HTMLInputElement.prototype.click = function () {
      assert.equal(this.type, 'file');
      Object.defineProperty(this, 'files', { value: [{ text: async () => JSON.stringify({ manifest, sha256: manifest.sha256 }) }] });
      this.onchange();
    };
    click('导入插件包');
  }
  return { shell, window, scope, find, click, dialog, importPackage, decisions, installed, manager };
}

test('file import asks about the verified version, defaults to cancel and cleans up on dismissal or disposal', async t => {
  const h = market(t);
  const manifest = example('file.test');
  for (const action of ['取消', 'Escape', 'dispose']) {
    h.importPackage(manifest); await tick();
    const box = h.dialog();
    assert.equal(h.shell.shadow.activeElement.textContent, '取消');
    for (const label of ['导入文件', manifest.name, manifest.id, manifest.version, manifest.sha256, '作者未核验', '<b>小明</b>',
      '自己的本机设置', '文字和按钮', '事件名称和序号', '不含牌面或账号']) assert.ok(box.textContent.includes(label), label);
    assert.equal(box.querySelector('b'), null);
    if (action === 'dispose') h.scope.dispose();
    else if (action === 'Escape') box.dispatchEvent(new h.window.Event('cancel'));
    else h.click(action);
    await tick();
    assert.equal(h.dialog(), null);
    assert.deepEqual(h.decisions.at(-1), ['file.test', false]);
    assert.equal(h.installed.length, 0);
  }
});

test('a market entry cannot grant itself a trust label, or reuse its prerequisite approval', async t => {
  const base = example('base'), addon = example('addon', { dependencies: ['base'], isolation: 'native', authorized: true });
  const h = market(t, [], [base, addon]);
  h.click('检测插件更新'); await tick();
  const card = h.find('[data-catalog-key*="addon"]');
  assert.match(card.textContent, /声明权限/);
  assert.doesNotMatch(card.textContent, /拥有游戏页面权限|已授权/);
  card.querySelector('.plugin-bottom button').click();
  h.click('安装前置并继续'); await tick();
  assert.match(h.dialog().textContent, /安装前置.*base/);
  h.click('允许本版本'); await tick();
  assert.match(h.dialog().textContent, /市场安装.*addon/);
  h.click('取消'); await tick();
  assert.deepEqual(h.decisions, [['base', true], ['addon', false]]);
  assert.deepEqual(h.installed.map(item => item.id), ['base']);
});

test('installed cards show runtime permissions and support revoke, fresh enable and rollback decisions', async t => {
  const item = example('mounted', { enabled: true, active: true, authorized: true, hasPrevious: true, isolation: 'isolated', source: '本机文件' });
  const h = market(t, [item, example('trusted', { isolation: 'native', permissions: undefined })]);
  const card = () => h.find('[data-plugin-id="mounted"]');
  assert.match(card().textContent, /作者未核验.*隔离插件 · 已授权.*独立面板、本机设置、牌局事件.*本机文件/);
  assert.deepEqual([...card().querySelectorAll('.plugin-permission-line span')].map(s => s.textContent), ['独立面板、', '本机设置、', '牌局事件']);
  assert.match(h.find('[data-plugin-id="trusted"] [data-help-tip]').title, /拥有游戏页面权限/);
  card().querySelector('.plugin-more').click();
  card().querySelector('.plugin-revoke').click(); await tick();
  assert.match(card().textContent, /隔离插件 · 未授权/);
  assert.equal(card().querySelector('.plugin-revoke'), null);
  card().querySelector('[aria-label="启用"]').click(); await tick();
  assert.match(h.dialog().textContent, /启用插件/);
  h.click('允许本版本'); await tick();
  assert.equal(item.active, true);
  card().querySelector('.plugin-more').click();
  card().querySelector('[aria-label="回退"]').click(); await tick();
  assert.match(h.dialog().textContent, /回退版本.*0\.9\.0/);
  h.click('取消'); await tick();
  assert.deepEqual(h.decisions, [['mounted', true], ['mounted', false]]);
});

test('an enabled plugin that lost its grant can be authorized directly or stopped without granting', async t => {
  const inactive = { enabled: true, active: false, authorized: false, isolation: 'isolated' };
  const item = example('stale', inactive);
  const h = market(t, [item, example('paused', { ...inactive, enabled: false }), example('stop', inactive)]);
  const stale = selector => h.find('[data-plugin-id="stale"] ' + selector);
  const authorize = () => stale('.plugin-tools [aria-label="授权并启用"]');
  assert.equal(authorize().textContent, '授权并启用');
  assert.equal(stale('.plugin-status').textContent, '待授权');
  assert.ok(h.find('[data-plugin-id="paused"] .plugin-tools [aria-label="启用"]'));
  authorize().click(); await tick();
  assert.match(h.dialog().textContent, /启用插件.*stale/);
  h.click('取消'); await tick();
  assert.equal(item.active, false);
  assert.equal(item.enabled, true);
  authorize().click(); await tick();
  h.click('允许本版本'); await tick();
  assert.equal(item.active, true);
  assert.ok(stale('.plugin-tools [aria-label="停用"]'));
  h.find('[data-plugin-id="stop"] .plugin-more').click();
  h.find('[data-plugin-id="stop"] .plugin-maintenance [aria-label="停用"]').click(); await tick();
  assert.ok(h.find('[data-plugin-id="stop"] .plugin-tools [aria-label="启用"]'));
  assert.deepEqual(h.decisions, [['stale', false], ['stale', true]]);
});

test('unknown capabilities, a stale library and background updates cannot acquire a grant', async t => {
  const h = market(t, [example('addon', { enabled: true, active: true })], [example('addon', { version: '2.0.0' })]);
  await h.shell.startMarketUpdates();
  assert.equal(h.dialog(), null);
  assert.deepEqual(h.decisions, [['addon', undefined]]);
  h.importPackage(example('unknown', { permissions: ['window'] })); await tick();
  assert.equal(h.dialog(), null);
  assert.deepEqual(h.decisions.at(-1), ['unknown', false]);
  h.importPackage(example('stale')); await tick();
  h.shell.setHandlers({ manager: { list: () => [] }, market: () => null });
  h.click('允许本版本'); await tick();
  assert.deepEqual(h.decisions.at(-1), ['stale', false]);
});

const runtime = (id, name = 'storage', options = {}) => ({
  manifest: example(id, { minCoreVersion: '0.7.78' }), sha256: 'd'.repeat(64), name, ...options,
});

test('new package approval is launch-only while 0.7.77 packages retain the explicit version grant', async t => {
  const h = market(t);
  h.importPackage(example('legacy', { minCoreVersion: '0.7.77' })); await tick();
  assert.equal(h.dialog().querySelector('.permission-allow').textContent, '允许本版本');
  h.click('取消'); await tick();
  h.importPackage(runtime('new').manifest); await tick();
  assert.match(h.dialog().textContent, /只允许此版本启动.*权限不会自动授予.*逐项询问/);
  assert.equal(h.dialog().querySelector('.permission-allow').textContent, '允许启动');
  const waiting = h.shell.requestPluginPermission(runtime('other'));
  assert.equal(h.find('.plugin-runtime-permission'), null);
  h.click('允许启动'); await tick();
  assert.deepEqual(h.decisions, [['legacy', false], ['new', true]]);
  assert.equal(h.dialog().dataset.permission, 'storage');
  h.click('取消');
  assert.equal(await waiting, 'dismiss');
});

test('a collapsed shell asks for one capability at a time, shows untrusted reasons as text and preserves each decision', async t => {
  const h = market(t);
  h.find('[data-collapse]').click();
  const { requestPluginPermission, host, shadow } = h.shell;
  assert.ok(host.hasAttribute('data-collapsed'));
  const reason = '<button>始终允许</button>\n保存偏好';
  const first = requestPluginPermission(runtime('first', 'storage', { reason }));
  const second = requestPluginPermission(runtime('second', 'events'));
  const third = requestPluginPermission(runtime('third', 'panel'));
  assert.equal(shadow.querySelectorAll('dialog.plugin-runtime-permission').length, 1);
  assert.equal(shadow.activeElement.textContent, '取消');
  const box = h.dialog();
  assert.equal(box.getRootNode(), shadow);
  assert.equal(box.closest('.shell'), null);
  assert.equal(box.querySelector('.permission-reason bdi').textContent, reason);
  assert.equal(box.querySelector('.permission-reason button'), null);
  assert.equal(box.querySelector('.permission-list strong').textContent, '本机设置');
  assert.doesNotMatch(box.textContent, /牌局事件|独立面板|second|third/);
  for (const text of ['first', '作者未核验', '插件提供的理由', '这次运行', '当前版本', '权限管理', 'd'.repeat(64)])
    assert.ok(box.textContent.includes(text), text);
  h.shell.render();
  h.click('仅本次');
  assert.equal(await first, 'once');
  assert.match(h.dialog().textContent, /second.*不含牌面或账号/);
  h.click('不允许');
  assert.equal(await second, 'deny');
  assert.match(h.dialog().textContent, /third.*显示文字和按钮/);
  h.click('始终允许');
  assert.equal(await third, 'allow');
  assert.equal(h.dialog(), null);
  assert.ok(host.hasAttribute('data-collapsed'));
});

test('abort, Escape, close and disposal dismiss pending requests without transferring approval', async t => {
  const h = market(t);
  const ask = h.shell.requestPluginPermission;
  const active = new AbortController(), queued = new AbortController();
  const first = ask(runtime('first', 'storage', { signal: active.signal }));
  const old = h.dialog().querySelector('[data-decision="allow"]');
  const second = ask(runtime('second', 'events', { signal: queued.signal }));
  const third = ask(runtime('third'));
  queued.abort();
  assert.equal(await second, 'dismiss');
  assert.match(h.dialog().textContent, /first/);
  active.abort();
  assert.equal(await first, 'dismiss');
  old.click();
  assert.match(h.dialog().textContent, /third/);
  h.dialog().dispatchEvent(new h.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(await third, 'dismiss');
  const closed = ask(runtime('closed'));
  h.dialog().dispatchEvent(new h.window.Event('close'));
  assert.equal(await closed, 'dismiss');
  const pending = [ask(runtime('active')), ask(runtime('queued'))];
  h.scope.dispose();
  assert.deepEqual(await Promise.all(pending), ['dismiss', 'dismiss']);
  assert.equal(await ask(runtime('disposed')), 'dismiss');
  assert.equal(h.dialog(), null);
});

test('undeclared permissions, old manifests and unavailable modal support cannot yield a runtime grant', async t => {
  const h = market(t);
  const ask = h.shell.requestPluginPermission;
  assert.equal(await ask(runtime('unknown', 'network')), 'dismiss');
  assert.equal(await ask(runtime('legacy', 'panel', { manifest: example('legacy') })), 'dismiss');
  assert.equal(await ask(runtime('other', 'events', { manifest: example('other', { permissions: ['panel'], minCoreVersion: '0.7.78' }) })), 'dismiss');
  h.window.HTMLDialogElement.prototype.showModal = () => { throw new Error('unavailable'); };
  assert.equal(await ask(runtime('missing')), 'dismiss');
  assert.equal(h.dialog(), null);
});

test('per-version settings display once and persisted decisions, keep the edited card open and still allow full revocation', async t => {
  const item = example('grant', { enabled: true, active: true, authorized: true, isolation: 'isolated',
    minCoreVersion: '0.7.78', permissionStates: { events: 'deny', storage: 'once', panel: 'allow' } });
  const h = market(t, [item]);
  const edits = [];
  h.manager.setPermission = (id, name, state, sha256) => {
    edits.push([id, name, state, sha256]);
    item.permissionStates[name] = state;
    h.shell.render();
  };
  h.shell.render();
  const card = selector => h.find('[data-plugin-id="grant"] ' + selector);
  const choice = (name, state) => card(`[data-permission="${name}"] [data-state="${state}"]`);
  const editor = () => card('.plugin-permission-settings');
  assert.match(card('.plugin-permission-line').textContent, /已允许启动/);
  card('.plugin-more').click();
  assert.equal(editor().hidden, true);
  card('.plugin-manage-permissions').click();
  assert.equal(editor().hidden, false);
  assert.match(card('[data-permission="storage"]').textContent, /仅本次/);
  assert.equal(choice('panel', 'allow').getAttribute('aria-pressed'), 'true');
  assert.equal(choice('events', 'deny').getAttribute('aria-pressed'), 'true');
  const stale = choice('events', 'allow');
  for (const decision of ['ask', 'allow', 'deny']) {
    choice('storage', decision).click(); await tick();
    assert.deepEqual(edits.at(-1), ['grant', 'storage', decision, item.sha256]);
    assert.equal(editor().hidden, false);
    assert.equal(card('.plugin-maintenance').hidden, false);
    assert.equal(choice('storage', decision).getAttribute('aria-pressed'), 'true');
  }
  stale.click(); await tick();
  assert.equal(edits.length, 3);
  item.sha256 = 'e'.repeat(64);
  h.shell.render();
  assert.equal(editor().hidden, true);
  card('.plugin-more').click();
  card('.plugin-revoke').click(); await tick();
  assert.equal(item.authorized, false);
  assert.equal(editor(), null);
});

test('the trusted default switch lists every scope, reports write failures and only appears in browser settings', async t => {
  const h = market(t);
  h.manager.trustedAutoAllow = true;
  h.manager.setTrustedAutoAllow = async enabled => {
    if (enabled) throw new Error('保存失败');
    h.manager.trustedAutoAllow = enabled;
  };
  h.shell.render();
  assert.equal(h.find('[data-trusted-auto-allow]'), null);
  h.find('[data-management-tab="settings"]').click();
  const setting = h.find('[data-trusted-auto-allow]');
  const toggle = setting.querySelector('input.sgs-switch[role="switch"]');
  assert.ok(toggle.checked);
  assert.match(setting.textContent, /受信任插件自动授权.*核心.*默认.*手动拒绝优先.*社区隔离插件/);
  const [native, isolated, operations] = setting.querySelectorAll('.permission-list');
  assert.deepEqual([...native.children].map(row => row.dataset.capability), Object.keys(nativeCapabilities));
  assert.deepEqual([...isolated.children].map(row => row.dataset.capability), ['storage', 'panel', 'events']);
  assert.deepEqual([...operations.children].map(row => row.dataset.capability), ['game', 'account', 'appearance', 'notify', 'files', 'clipboard',
    'actions', 'spend', 'network', 'upload', 'audio', 'input', 'navigation']);
  assert.equal(setting.querySelectorAll('[data-official-access]').length, 22);
  assert.match(setting.querySelector('[data-official-access=recharge]').textContent, /启动时.*使用时消费与道具/);
  assert.match(operations.textContent, /不能读取文件/);
  assert.match(operations.textContent, /不能读取剪贴板/);
  toggle.click(); await tick();
  assert.equal(h.manager.trustedAutoAllow, false);
  toggle.click(); await tick();
  assert.equal(toggle.checked, false);
  assert.equal(toggle.disabled, false);
  assert.match(h.find('.toast').textContent, /保存失败/);
  h.manager.trustedAutoAllow = true;
  h.shell.refreshPlugins();
  assert.ok(toggle.checked);
  assert.equal(h.find('[data-trusted-auto-allow] input'), toggle);
});

test('only a host-verified native request reveals broader permissions and warns of shared page access', async t => {
  const h = market(t);
  const ask = h.shell.requestPluginPermission;
  const manifest = example('cards', { isolation: 'native', trusted: true, permissions: ['page', 'events'] });
  const input = { manifest, sha256: manifest.sha256, name: 'events' };
  assert.equal(await ask(input), 'dismiss');
  assert.equal(await ask({ ...input, trusted: true, name: 'network' }), 'dismiss');
  const result = ask({ ...input, trusted: true });
  assert.ok(h.dialog().hasAttribute('data-trusted'));
  assert.match(h.dialog().textContent, /受信任的原生插件.*对局消息.*玩家与牌局详情.*完整页面.*无法隔离/);
  assert.doesNotMatch(h.dialog().textContent, /作者未核验|不含牌面或账号/);
  h.click('仅本次');
  assert.equal(await result, 'once');
  const fake = example('pretender', { trusted: true, permissions: ['events'], minCoreVersion: '0.7.78' });
  const guest = ask({ ...input, manifest: fake });
  assert.equal(h.dialog().hasAttribute('data-trusted'), false);
  assert.match(h.dialog().textContent, /作者未核验.*不含牌面或账号/);
  h.click('取消');
  assert.equal(await guest, 'dismiss');
});

test('trusted cards allow requesting the pending capability, editing a denial and returning to the default', async t => {
  const item = example('cards', { enabled: true, active: false, trusted: true, isolation: 'native',
    permissions: ['page', 'panel', 'events'], permissionPending: 'page',
    permissionStates: { page: 'ask', panel: 'auto', events: 'once' } });
  const h = market(t, [item, { ...item, id: 'other', trusted: false }]);
  const edits = [];
  h.manager.trustedAutoAllow = true;
  h.manager.requestPendingPermission = (id, digest) => {
    edits.push([id, digest]);
    delete item.permissionPending;
    item.permissionDenied = 'page';
    item.permissionStates.page = 'deny';
    h.shell.render();
  };
  h.manager.setPermission = (id, name, state, digest) => {
    edits.push([id, name, state, digest]);
    delete item.permissionDenied;
    item.permissionStates[name] = state;
    item.active = true;
    h.shell.render();
  };
  h.shell.render();
  const card = selector => h.find('[data-plugin-id="cards"] ' + selector);
  assert.equal(h.find('[data-plugin-id="other"] .plugin-request-permission'), null);
  assert.equal(h.find('[data-plugin-id="other"] .plugin-manage-permissions'), null);
  assert.equal(card('.plugin-status').textContent, '待授权');
  card('.plugin-request-permission').click(); await tick();
  assert.equal(card('.plugin-status').textContent, '权限不足');
  card('.plugin-adjust-permission').click();
  const label = name => card('[data-permission="' + name + '"] strong span').textContent;
  assert.equal(label('page'), '不允许');
  assert.equal(label('panel'), '自动允许');
  assert.equal(label('events'), '仅本次');
  assert.equal(card('.plugin-revoke'), null);
  h.manager.trustedAutoAllow = false;
  h.shell.render();
  assert.equal(label('page'), '不允许');
  assert.equal(label('panel'), '按需询问');
  assert.equal(label('events'), '仅本次');
  h.manager.trustedAutoAllow = true;
  h.shell.render();
  card('[data-permission="page"] [data-state="auto"]').click(); await tick();
  assert.equal(label('page'), '自动允许');
  assert.deepEqual(edits, [['cards', item.sha256], ['cards', 'page', 'auto', item.sha256]]);
});
