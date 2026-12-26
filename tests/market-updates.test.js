import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { compareVersions, findPluginUpdates, isRolledBack, DEFERRED_UPDATE } from '../src/market/updates.js';
import { updateInstalledPlugins } from '../src/market/bulk-updates.js';
import { officialPluginIds } from '../src/market/official.js';
import { createShell } from '../src/ui/shell.js';
import { ResourceScope } from '../src/core/resources.js';
import { Settings } from '../src/core/storage.js';
import { PluginManager } from '../src/core/plugins.js';
import { createFixturePins } from './helpers/plugin-pins.js';
import { SessionJournal } from '../src/core/session.js';
import { compilePackage, packageDigest, PACKAGE_FORMAT } from '../src/core/packages.js';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const entry = (version, id = 'cards') => ({ id, name: '卡牌', version, description: '', packageUrl: `/packages/${id}/${version}.json`, sha256: 'a'.repeat(64) });

test('version precedence uses numeric components and standard prerelease ordering', () => {
  const ordered = ['0.1.9', '0.1.10-alpha', '0.1.10-alpha.2', '0.1.10-alpha.10', '0.1.10-beta', '0.1.10', '0.2.0', '1.0.0'];
  for (let i = 1; i < ordered.length; i++) {
    assert.equal(compareVersions(ordered[i - 1], ordered[i]), -1);
    assert.equal(compareVersions(ordered[i], ordered[i - 1]), 1);
  }
  assert.equal(compareVersions('1.0.0+one', '1.0.0+two'), 0);
  assert.equal(compareVersions('99999999999999999999.0.0', '99999999999999999998.0.0'), 1);
  assert.throws(() => compareVersions('bad', '1.0.0'), /无效/);
});

test('detects latest stable release per installed ID without suggesting demo packages or downgrades', () => {
  const installed = [entry('0.1.9'), entry('2.0.0', 'ahead'), entry('1.0.0', 'same'), entry('1.0.0', 'missing'), entry('1.0.0', 'preview-only')];
  const entries = [entry('0.1.10'), entry('0.1.8'), entry('0.1.11-local'), entry('1.0.0', 'ahead'), entry('1.0.0', 'same'), entry('2.0.0-beta', 'preview-only'), entry('9.0.0', 'uninstalled')];
  const results = findPluginUpdates(installed, entries);
  assert.deepEqual(results.map(result => result.status), ['update', 'newer', 'current', 'unavailable', 'unavailable']);
  assert.equal(results[0].entry.version, '0.1.10');
  assert.equal(findPluginUpdates([entry('1.0.0-rc.1')], [entry('1.0.0')])[0].status, 'update');
  assert.deepEqual(findPluginUpdates([], entries), []);
});

const { nativePins, pin } = createFixturePins();
async function makePackage(version, releaseNotes) {
  const manifest = { id: 'cards', name: '卡牌', version, apiVersion: 1, categories: ['game'], ...(releaseNotes === undefined ? {} : { releaseNotes }) };
  const code = `return { manifest: ${JSON.stringify(manifest)}, activate() {} };`;
  return pin({ format: PACKAGE_FORMAT, manifest, code, sha256: await packageDigest(manifest, code) });
}

async function harness(t, releaseNotes) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://127.0.0.1/' });
  const scope = new ResourceScope(), settings = new Settings(dom.window.localStorage);
  let manager;
  t.after(() => {
    try { manager?.dispose(); }
    finally { try { scope.dispose(); } finally { dom.window.close(); } }
  });
  const shell = createShell({ window: dom.window, document: dom.window.document, scope, settings });
  const store = { records: new Map(), async list() { return []; }, async put(record) { this.records.set(record.id, record); } };
  manager = new PluginManager({ nativePins, journal: new SessionJournal(), store, settings, context: { ui: shell }, onChange: shell.render });
  manager.registerBuiltin(compilePackage(await makePackage('0.1.9')));
  await manager.init();
  const pkg = await makePackage('0.1.10', releaseNotes);
  let catalogCalls = 0, packageCalls = 0;
  const client = {
    baseUrl: 'http://127.0.0.1:17321',
    async getCatalog() { catalogCalls++; return { plugins: [entry('0.1.8'), entry('0.1.11-local'), { ...entry(pkg.manifest.version), ...(releaseNotes === undefined ? {} : { releaseNotes }), sha256: pkg.sha256 }] }; },
    async getPackage() { packageCalls++; return pkg; },
  };
  let currentClient = client;
  shell.setHandlers({ manager, market: () => currentClient });
  const click = text => { const button = [...shell.shadow.querySelectorAll('button')].find(b => b.textContent === text); assert.ok(button, `missing button: ${text}`); button.click(); };
  const openMarket = shell.shadow.querySelector('button[data-open-market][aria-label="打开插件市场"]');
  assert.ok(openMarket, 'missing accessible plugin-market entry'); openMarket.click();
  return { shell, manager, store, client, pkg, click, scope, setClient(value) { currentClient = value; shell.render(); }, calls: () => ({ catalogCalls, packageCalls }) };
}

function selectFile(h, text) {
  const inputs = h.shell.host.ownerDocument.defaultView.HTMLInputElement.prototype;
  const click = inputs.click;
  let reading;
  inputs.click = function () {
    assert.equal(this.type, 'file');
    Object.defineProperty(this, 'files', { value: [{ text }] });
    reading = this.onchange();
  };
  try { h.click('导入插件包'); }
  finally { inputs.click = click; }
  assert.ok(reading, 'the file picker was opened');
  return reading;
}

test('a pending file read cannot install into a disposed plugin library', async t => {
  const h = await harness(t);
  const pending = Promise.withResolvers();
  const importing = selectFile(h, () => pending.promise);
  h.scope.dispose();
  pending.resolve(JSON.stringify(h.pkg));
  await importing;
  assert.equal(h.manager.list()[0].version, '0.1.9');
  assert.equal(h.store.records.size, 0);
});

test('replacing the library cancels a pending local file, package download, bulk update or official set', async t => {
  for (const action of ['file', '更新至 0.1.10', '一键更新插件', '一键补齐官方插件']) {
    const h = await harness(t);
    const pending = Promise.withResolvers(), started = Promise.withResolvers();
    const read = () => { started.resolve(); return pending.promise; };
    const writes = [];
    h.manager.install = async () => writes.push('old');
    h.client.getPackage = read;
    if (action === '一键补齐官方插件') h.client.getCatalog = async () => ({ plugins: officialPluginIds.map(id => entry('1.0.0', id)) });
    h.click('检测插件更新'); await tick();
    const importing = action === 'file' ? selectFile(h, read) : h.click(action);
    await started.promise;
    h.shell.setHandlers({ market: () => h.client, manager: { list: () => [], install: async () => writes.push('new') } });
    pending.resolve(action === 'file' ? JSON.stringify(h.pkg) : h.pkg);
    await importing; await tick();
    assert.deepEqual(writes, [], action);
    assert.match(h.shell.shadow.textContent, /插件库状态已改变/, action);
  }
});

test('queued installs check the original version inside the manager and allow explicit reinstallation', async t => {
  const h = await harness(t);
  const first = h.manager.install(h.pkg, { expectedVersion: '0.1.9' });
  await assert.rejects(h.manager.install(h.pkg, { expectedVersion: '0.1.9' }), /安装状态已改变/);
  await first;
  assert.equal(h.manager.list()[0].version, '0.1.10');
  await h.manager.rollback('cards');
  assert.equal(h.manager.list()[0].version, '0.1.9');
  await h.manager.install(await makePackage('0.1.8'), { expectedVersion: '0.1.9' });
  assert.equal(h.manager.list()[0].version, '0.1.8');
});

test('bulk refresh respects a rollback performed while a newer package is being downloaded', async () => {
  let current = entry('0.1.9');
  const writes = [];
  const result = await updateInstalledPlugins({
    manager: { list: () => [current], install(pkg) { writes.push(pkg); } },
    client: { async getPackage(pkg) { current = entry('0.1.8'); return pkg; } },
    catalog: [entry('0.1.10')], checkCurrent() {}, onProgress() {},
  });
  assert.equal(result.updated, 0);
  assert.deepEqual(writes, []);
  assert.match(result.failures[0].error.message, /安装状态已改变/);
});

test('only a manual batch can offer an isolated update, cancellation keeps the old copy and other updates proceed', async () => {
  const installed = [{ id: 'guest', isolation: 'isolated', version: '1.0.0' }, { id: 'cards', version: '1.0.0' }];
  const catalog = installed.map(({ id }) => ({ id, name: id, version: '1.0.1', ...(id === 'guest' && { permissions: [] }) }));
  const downloads = [], installs = [], prompts = [];
  const params = {
    catalog, checkCurrent() {}, onProgress() {},
    client: { getPackage(entry) { downloads.push(entry.id); return { manifest: entry }; } },
    manager: {
      list: () => installed,
      async install({ manifest }, options) {
        assert.equal(options.updateOnly, true);
        assert.equal(options.expectedVersion, '1.0.0');
        if (manifest.permissions && !await options.requestPermissions({ manifest })) throw Error('已取消插件授权。');
        installs.push(manifest.id);
      },
    },
    requestPermissions({ manifest }) { prompts.push(manifest.id); return false; },
  };
  assert.deepEqual(await updateInstalledPlugins({ ...params, startup: true }), { updated: 1, failures: [] });
  assert.deepEqual(downloads, ['cards']);
  assert.deepEqual(prompts, []);
  const cancelled = await updateInstalledPlugins(params);
  assert.equal(cancelled.updated, 1);
  assert.match(cancelled.failures[0].error.message, /取消/);
  assert.deepEqual(prompts, ['guest']);
  assert.deepEqual(installs, ['cards', 'cards']);
  assert.deepEqual(await updateInstalledPlugins({ ...params, requestPermissions: () => true }), { updated: 2, failures: [] });
  assert.deepEqual(installs.slice(2), ['guest', 'cards']);
});

test('startup respects a rollback and manual update still replaces the old package', async t => {
  const h = await harness(t);
  await h.manager.install(await makePackage('0.1.10'));
  await h.manager.rollback('cards');
  assert.equal(h.manager.list()[0].rolledBack, true);
  const downloads = [];
  const params = { manager: h.manager, catalog: [entry('0.1.11')], checkCurrent() {}, onProgress() {},
    client: { getPackage(p) { downloads.push(p.version); return makePackage(p.version); } } };
  const auto = await updateInstalledPlugins({ ...params, startup: true });
  assert.deepEqual(auto, { updated: 0, failures: [] });
  assert.deepEqual(downloads, []);
  assert.equal(h.manager.list()[0].version, '0.1.9');
  const manual = await updateInstalledPlugins(params);
  assert.deepEqual(manual, { updated: 1, failures: [] });
  assert.deepEqual(downloads, ['0.1.11']);
  assert.equal(h.manager.list()[0].version, '0.1.11');
  assert.equal(h.manager.list()[0].rolledBack, false);
});

test('a protected previous version is checked again after downloading and never blocks other updates', async () => {
  assert.equal(isRolledBack('0.1.8', { builtin: true }, '0.1.9'), true);
  assert.equal(isRolledBack('0.1.8', { manifest: { version: '0.1.7' } }), false);
  assert.equal(isRolledBack('0.1.8', null), false);
  assert.equal(isRolledBack('0.1.8', { manifest: { version: 'bad' } }), false);
  const list = [entry('0.1.9'), entry('0.1.9', 'other')];
  const writes = [];
  const result = await updateInstalledPlugins({
    manager: { list: () => list, install(pkg) { writes.push(pkg.id); } },
    client: { async getPackage(pkg) { list[0].rolledBack = true; return pkg; } },
    catalog: [entry('0.1.10'), entry('0.1.10', 'other')], startup: true, checkCurrent() {}, onProgress() {},
  });
  assert.deepEqual(writes, ['other']);
  assert.deepEqual(result, { updated: 1, failures: [] });
});

test('bulk update protects temporary fallbacks before download, after download and inside the install queue', async () => {
  for (const startup of [true, false]) for (const phase of ['start','download','queue']) {
    const loadIssues = new Map(), downloads = [], writes = [], views = [];
    const fail = () => loadIssues.set('cards', { message: '校验失败' });
    if (phase === 'start') fail();
    const list = [entry('0.1.9'), entry('0.1.9', 'other')];
    const manager = { list: () => list, loadIssues, install(pkg, options) {
      if (phase === 'queue' && pkg.id === 'cards') fail();
      if (!options.backgroundReady()) return DEFERRED_UPDATE;
      writes.push(pkg.id);
    } };
    const result = await updateInstalledPlugins({
      manager, startup, catalog: list.map(item => entry('0.1.10', item.id)), checkCurrent() {}, onProgress() {},
      activity: { busy: () => false, wait: assert.fail, preserve: id => { views.push(id); } },
      client: { async getPackage(item) {
        downloads.push(item.id);
        if (phase === 'download' && item.id === 'cards') fail();
        return item;
      } },
    });
    assert.deepEqual(downloads, phase === 'start' ? ['other'] : ['cards', 'other']);
    assert.deepEqual(writes, ['other']);
    assert.deepEqual(views, startup ? ['other'] : []);
    assert.deepEqual(result, { updated: 1, failures: [] });
  }
});

test('a catalog download cannot replace a newer installation from another tab', async t => {
  const h = await harness(t);
  const addon = entry('1.0.0', 'addon');
  h.client.getCatalog = async () => ({ plugins: [addon] });
  const pending = Promise.withResolvers();
  h.client.getPackage = () => pending.promise;
  const installed = [], writes = [];
  h.manager.list = () => installed;
  h.manager.install = async pkg => { writes.push(pkg); };
  h.click('检测插件更新'); await tick();
  h.click('安装此版本');
  installed.push({ ...addon, version: '2.0.0', enabled: false });
  pending.resolve(addon); await tick();
  assert.deepEqual(writes, []);
  assert.match(h.shell.shadow.querySelector('.toast').textContent, /安装状态已改变/);
});

test('a prerequisite installed by another tab during download is retained and its enabled state is respected', async t => {
  const h = await harness(t);
  const dep = entry('1.0.0', 'base'), addon = { ...entry('1.0.0', 'addon'), dependencies: ['base'] };
  h.client.getCatalog = async () => ({ plugins: [dep, addon] });
  const pending = Promise.withResolvers();
  const calls = [], writes = [], installed = [];
  h.client.getPackage = item => { calls.push(item.id); return item === dep ? pending.promise : item; };
  h.manager.list = () => installed;
  h.manager.install = async pkg => { writes.push(pkg.id); };
  h.click('检测插件更新'); await tick();
  h.shell.shadow.querySelector('[data-catalog-key*="addon"] button:not([data-help-tip])').click();
  h.click('安装前置并继续');
  installed.push({ ...dep, version: '2.0.0', enabled: false, active: false });
  pending.resolve(dep); await tick();
  assert.deepEqual(calls, ['base']);
  assert.deepEqual(writes, []);
  assert.match(h.shell.shadow.textContent, /未正常运行/);
});

test('local plugin import and bulk operations cannot overlap and a bad file releases the controls', async t => {
  const h = await harness(t);
  const pending = Promise.withResolvers();
  const importing = selectFile(h, () => pending.promise);
  const action = label => [...h.shell.shadow.querySelectorAll('button')].find(b => b.textContent === label);
  for (const label of ['一键更新插件', '一键补齐官方插件']) assert.ok(action(label).disabled, label);
  h.click('一键更新插件');
  pending.resolve('{');
  await importing;
  assert.equal(h.calls().catalogCalls, 0);
  for (const label of ['一键更新插件', '一键补齐官方插件', '导入插件包']) assert.equal(action(label).disabled, false);
  await selectFile(h, async () => JSON.stringify(h.pkg));
  assert.equal(h.manager.list()[0].version, '0.1.10');
});

test('market startup updates by default and honors a saved opt-out while manual updates still work', async t => {
  const automatic = await harness(t);
  await automatic.shell.startMarketUpdates();
  assert.equal(automatic.manager.list()[0].version, '0.1.10');
  assert.equal(automatic.calls().packageCalls, 1);
  const manual = await harness(t);
  const toggle = manual.shell.shadow.querySelector('.market-auto-update input');
  assert.equal(toggle.checked, true);
  toggle.click();
  await manual.shell.startMarketUpdates();
  assert.equal(manual.manager.list()[0].version, '0.1.9');
  assert.equal(manual.calls().packageCalls, 0);
  manual.click('一键更新插件');
  await tick(); await manual.manager.tail; await tick();
  assert.equal(manual.manager.list()[0].version, '0.1.10');
  assert.match(manual.shell.shadow.textContent, /已更新 1 个插件/);
});

test('startup catalog detection leaves installation actions available until plugin updates begin', async t => {
  const h = await harness(t);
  const loadCatalog = h.client.getCatalog;
  const loadPackage = h.client.getPackage;
  let releaseCatalog, releasePackage;
  h.client.getCatalog = () => new Promise(resolve => { releaseCatalog = resolve; });
  h.client.getPackage = () => new Promise(resolve => { releasePackage = resolve; });
  const button = label => [...h.shell.shadow.querySelectorAll('button')].find(item => item.textContent === label);
  const installationActions = ['一键补齐官方插件', '导入插件包'];

  const startup = h.shell.startMarketUpdates();
  await tick();
  for (const label of installationActions) assert.equal(button(label).disabled, false, label);

  releaseCatalog(await loadCatalog());
  await tick();
  for (const label of installationActions) assert.equal(button(label).disabled, true, label);

  releasePackage(await loadPackage());
  await startup;
  for (const label of installationActions) assert.equal(button(label).disabled, false, label);
  assert.equal(h.manager.list()[0].version, '0.1.10');
});

test('bulk update follows transitive prerequisites and keeps processing independent plugins after a failure', async () => {
  const make = (id, dependencies = []) => ({ id, name: id, dependencies, version: '1.0.0', enabled: true, active: true });
  const installed = [make('child', ['bridge']), make('broken-child', ['broken']), make('bridge', ['parent']), make('parent'), make('broken'), make('independent')];
  const catalog = installed.filter(item => item.id !== 'bridge').map(item => ({ ...item, version: '2.0.0' }));
  const downloads = [], updates = [];
  const result = await updateInstalledPlugins({
    manager: { list: () => installed, async install(pkg) { updates.push(pkg.id); } },
    client: { async getPackage(item) {
      downloads.push(item.id);
      if (item.id === 'broken') throw new Error('模拟下载失败');
      return item;
    } },
    catalog, checkCurrent() {}, onProgress() {},
  });
  assert.deepEqual(updates, ['parent', 'child', 'independent']);
  assert.deepEqual(downloads, ['parent', 'child', 'broken', 'independent']);
  assert.equal(result.updated, 3);
  assert.deepEqual(result.failures.map(({ entry }) => entry.id), ['broken-child', 'broken']);
});

test('a failed former prerequisite does not block an update which drops all dependencies', async () => {
  const installed = [
    { ...entry('1.0.0', 'child'), enabled: true, active: true, dependencies: ['base'] },
    { ...entry('1.0.0', 'base'), enabled: true, active: true },
  ];
  const updates = [];
  const result = await updateInstalledPlugins({
    manager: { list: () => installed, async install(pkg) { updates.push(pkg.id); } },
    client: { async getPackage(item) {
      if (item.id === 'base') throw new Error('模拟下载失败');
      return item;
    } },
    catalog: [entry('2.0.0', 'child'), entry('2.0.0', 'base')], checkCurrent() {}, onProgress() {},
  });
  assert.deepEqual(updates, ['child']);
  assert.equal(result.updated, 1);
  assert.deepEqual(result.failures.map(({ entry }) => entry.id), ['base']);
});

test('latest update notes render as text before update, survive installation and show legacy fallback', async t => {
  const notes = '修复重复请求。\n<img src=x onerror="alert(1)">';
  const h = await harness(t, notes);
  h.click('检测插件更新'); await tick();
  const notice = h.shell.shadow.querySelector('.plugin-update .plugin-release-notes');
  assert.equal(notice.open, true);
  assert.match(notice.querySelector('summary').textContent, /0.1.10/);
  assert.equal(notice.querySelector('.plugin-release-notes-text').textContent, notes);
  assert.equal(notice.querySelector('img'), null);
  assert.ok([...h.shell.shadow.querySelectorAll('[data-catalog-key]')].some(card => card.textContent.includes('作者未提供此版本的更新内容')));
  h.click('更新至 0.1.10'); await tick(); await h.manager.tail; await tick();
  const installed = h.shell.shadow.querySelector('[data-plugin-id="cards"] .plugin-release-notes');
  assert.equal(installed.querySelector('.plugin-release-notes-text').textContent, notes);
  assert.equal(h.manager.list()[0].releaseNotes, notes);
});

test('checking only reads catalog; explicit update retains disabled state and rollback, in the plugin market', async t => {
  const h = await harness(t);
  await h.manager.disable('cards');
  h.click('检测插件更新'); await tick();
  assert.deepEqual(h.calls(), { catalogCalls: 1, packageCalls: 0 });
  assert.match(h.shell.shadow.textContent, /1 个插件可更新/);
  assert.match(h.shell.shadow.textContent, /0.1.9 → 0.1.10/);
  h.click('插件市场');
  assert.match(h.shell.shadow.textContent, /更新至 0.1.10/);
  h.click('更新至 0.1.10'); await tick(); await h.manager.tail; await tick();
  assert.equal(h.manager.list()[0].version, '0.1.10');
  assert.equal(h.manager.list()[0].enabled, false);
  assert.equal(h.manager.list()[0].hasPrevious, true);
  assert.match(h.shell.shadow.textContent, /已是市场最新正式版/);
  assert.doesNotMatch(h.shell.shadow.textContent, /更新至 0.1.11-local/);
  h.click('插件市场');
  assert.equal(h.calls().catalogCalls, 1, 'catalog survives manager onChange and tab switches');
  const catalog = [...h.shell.shadow.querySelectorAll('[data-catalog-key]')];
  assert.equal(catalog.length, 3);
  assert.ok(catalog.every(card => card.textContent.includes('已安装')));
  assert.equal(catalog.filter(card => card.querySelector('button:not([data-help-tip])').disabled).length, 1);
  h.click('回退'); await tick(); await h.manager.tail;
  assert.equal(h.manager.list()[0].version, '0.1.9');
  assert.match(h.shell.shadow.textContent, /发现更新：0.1.9 → 0.1.10/);
});

test('catalog failure clears previous success and allows a retry', async t => {
  const h = await harness(t);
  h.click('检测插件更新'); await tick();
  const original = h.client.getCatalog;
  h.client.getCatalog = async () => { throw new Error('市场已离线'); };
  h.click('检测插件更新'); await tick();
  assert.match(h.shell.shadow.textContent, /检测失败：市场已离线/);
  assert.doesNotMatch(h.shell.shadow.textContent, /发现更新|上次检测/);
  h.client.getCatalog = original;
  h.click('检测插件更新'); await tick();
  assert.match(h.shell.shadow.textContent, /1 个插件可更新/);
});

test('market switch ignores an old in-flight catalog, deduplicates checks, and clears cached results', async t => {
  const h = await harness(t); let release;
  h.client.getCatalog = () => new Promise(resolve => { release = resolve; });
  h.click('检测插件更新'); h.click('插件市场');
  assert.equal([...h.shell.shadow.querySelectorAll('button')].find(b => b.textContent === '正在检测更新…').disabled, true);
  h.setClient({ baseUrl: 'http://127.0.0.1:17322', async getCatalog() { return { plugins: [] }; } });
  h.click('检测插件更新'); await tick();
  release({ plugins: [entry('9.0.0')] }); await tick();
  assert.doesNotMatch(h.shell.shadow.textContent, /9.0.0|发现更新/);
  assert.match(h.shell.shadow.textContent, /市场暂无此插件的正式版/);
});

test('package verification failure leaves installed plugin intact and update remains retryable', async t => {
  const h = await harness(t);
  h.click('检测插件更新'); await tick();
  h.client.getPackage = async () => ({ ...h.pkg, code: h.pkg.code + 'tampered' });
  h.click('更新至 0.1.10'); await tick(); await h.manager.tail.catch(() => {}); await tick();
  assert.equal(h.manager.list()[0].version, '0.1.9');
  assert.equal(h.manager.list()[0].active, true);
  assert.match(h.shell.shadow.querySelector('.toast').textContent, /校验失败/);
  assert.ok([...h.shell.shadow.querySelectorAll('button')].find(b => b.textContent === '更新至 0.1.10' && !b.disabled));
});

test('uninstall or market switch during a package download prevents installing a stale update', async t => {
  const h = await harness(t); let release;
  h.click('检测插件更新'); await tick();
  h.client.getPackage = () => new Promise(resolve => { release = resolve; });
  h.click('更新至 0.1.10');
  await h.manager.uninstall('cards'); release(h.pkg); await tick();
  assert.equal(h.manager.list().length, 0);
  assert.match(h.shell.shadow.querySelector('.toast').textContent, /安装状态已改变/);
  await h.manager.restoreBuiltin('cards');
  h.click('更新至 0.1.10');
  h.setClient({ baseUrl: 'http://127.0.0.1:17322' }); release(h.pkg); await tick();
  assert.equal(h.manager.list()[0].version, '0.1.9');
  assert.match(h.shell.shadow.querySelector('.toast').textContent, /市场地址已改变/);
});


test('offline selection disables reads and discards an old in-flight catalog', async t => {
  const h = await harness(t);
  let resolveCatalog;
  h.client.getCatalog = () => new Promise(resolve => { resolveCatalog = resolve; });
  h.click('检测插件更新'); await tick();
  h.setClient(null);
  resolveCatalog({ plugins: [entry('0.1.10')] }); await tick();
  assert.match(h.shell.shadow.textContent, /市场连接已关闭/);
  assert.doesNotMatch(h.shell.shadow.textContent, /上次检测|发现更新/);
  const buttons = [...h.shell.shadow.querySelectorAll('button')];
  assert.equal(buttons.find(b => b.textContent === '检测插件更新').disabled, true);
  assert.equal(buttons.find(b => b.textContent === '连接 / 刷新市场').disabled, true);
  assert.equal(buttons.find(b => b.textContent === '导入插件包').disabled, false);
});


test('dependency confirmation installs prerequisites in order; cancellation does not download', async t => {
  const h = await harness(t);
  const dep = { id: 'base', name: '前置', version: '1.0.0' };
  const target = { id: 'addon', name: '扩展', version: '1.0.0', dependencies: ['base'] };
  h.client.getCatalog = async () => ({ plugins: [dep, target] });
  const calls = [];
  h.client.getPackage = async item => { calls.push(item.id); return item; };
  const installed = [];
  h.manager.list = () => installed;
  h.manager.install = async item => { installed.push({ ...item, active: true, enabled: true }); h.shell.render(); };
  h.click('检测插件更新'); await tick();
  const card = () => [...h.shell.shadow.querySelectorAll('[data-catalog-key]')].find(card => card.dataset.catalogKey.includes('addon'));
  card().querySelector('button:not([data-help-tip])').click(); await tick();
  assert.deepEqual(calls, []);
  assert.match(card().textContent, /需要先安装并启用：前置 1.0.0/);
  h.click('取消'); await tick(); assert.deepEqual(calls, []);
  card().querySelector('button:not([data-help-tip])').click(); await tick();
  h.click('安装前置并继续'); await tick(); await tick();
  assert.deepEqual(calls, ['base', 'addon']);
  assert.match(card().textContent, /已安装此版本/);
});


test('failed prerequisite stops target download and keeps the error on its card', async t => {
  const h = await harness(t);
  const dep = { id: 'base', name: '前置', version: '1.0.0' };
  const target = { id: 'addon', name: '扩展', version: '1.0.0', dependencies: ['base'] };
  h.client.getCatalog = async () => ({ plugins: [dep, target] });
  const calls = [];
  h.client.getPackage = async item => { calls.push(item.id); throw new Error('前置下载失败'); };
  h.click('检测插件更新'); await tick();
  const card = () => [...h.shell.shadow.querySelectorAll('[data-catalog-key]')].find(card => card.dataset.catalogKey.includes('addon'));
  card().querySelector('button:not([data-help-tip])').click(); await tick(); h.click('安装前置并继续'); await tick(); await tick();
  assert.deepEqual(calls, ['base']);
  assert.match(card().textContent, /前置下载失败/);
  assert.equal(card().querySelector('button:not([data-help-tip])').disabled, false);
});
