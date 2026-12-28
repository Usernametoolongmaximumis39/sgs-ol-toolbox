import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { bundleCore, configuredUpdateMirror, inspectBrowserCode } from '../tools/distribution-build.mjs';
import { PluginManager } from '../src/core/plugins.js';
import { createFixturePins } from './helpers/plugin-pins.js';
import { SessionJournal } from '../src/core/session.js';
import { Settings } from '../src/core/storage.js';
import { packageDigest, compilePackage, canonical } from '../src/core/packages.js';
import { REPLACED_REWARD_PACKAGES } from '../src/core/version.js';

test('the retired download host cannot be reintroduced as a configured update mirror', () => {
  for (const host of ['dl.3gs.xyz', 'DL.3GS.XYZ.', 'dl.3gs.xyz:9443']) {
    assert.equal(configuredUpdateMirror('https://' + host), '');
  }
  assert.equal(configuredUpdateMirror('https://sync.example.org'), 'https://sync.example.org/updates');
});

test('browser lite keeps the browser UI and drops microclient-only runtime code', async () => {
  const { code: script } = await bundleCore({ root: resolve(import.meta.dirname, '..'), edition: 'lite', packages: [] });
  assert.match(script, /Userscript\.packedPage\(/);
  const code = inspectBrowserCode(script);
  assert(code.includes('.market-update-actions') && code.includes('.feedback-form'));
  assert(code.includes('tipsRollOut'));
  assert(!code.includes('data-micro-popover-open') && !code.includes('microclientPluginEnabledV1'));
  assert(!code.includes('__SGS_TOOLBOX_MICRO_TOOLS__'));
});

test('lite builds omit bundled-plugin replacement hashes retained in dev', async () => {
  const root = resolve(import.meta.dirname, '..');
  const builds = await Promise.all([
    bundleCore({ root, edition: 'dev', packages: [] }),
    bundleCore({ root, edition: 'lite', packages: [] }),
    bundleCore({ root, edition: 'lite', packages: [], microclient: true }),
  ]);
  const [dev, browser, microclient] = builds;
  const unpacked = inspectBrowserCode(browser.code);
  for (const hash of REPLACED_REWARD_PACKAGES) {
    assert(dev.code.includes(hash));
    assert(!unpacked.includes(hash));
    assert(!browser.code.includes(hash));
    assert(!microclient.code.includes(hash));
  }
});

const { nativePins, pin } = createFixturePins();
async function packet(version = '1.0.0', fields = {}) {
  const manifest = { id: 'example', name: '示例', version, apiVersion: 1, categories: [], ...fields };
  const code = `return { manifest: ${JSON.stringify(manifest)}, activate(ctx) { ctx.settings.set('starts', ctx.settings.get('starts', 0) + 1); } };`;
  return pin({ format: 'sgs-toolbox-plugin-v1', manifest, code, sha256: await packageDigest(manifest, code) });
}
function fixtures(rows = []) {
  const records = new Map(rows.map(row => [row.id, structuredClone(row)])), data = new Map();
  const settings = new Settings({ getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) });
  const store = { async list() { return [...records.values()].map(row => structuredClone(row)); }, async put(row) { records.set(row.id, structuredClone(row)); } };
  const create = () => new PluginManager({ nativePins, journal: new SessionJournal(), store, settings, context: { ui: {}, themes: {} } });
  return { records, settings, store, create };
}

test('initial load consumes an identical verified bundle once and keeps restores independent', async t => {
  const active = await packet();
  const f = fixtures([{ id: 'example', enabled: true, active, previous: null }]);
  const manager = f.create(); t.after(() => manager.dispose());
  await manager.registerBundled(active);
  const original = manager.builtins.get('example').activate;
  await manager.init();
  assert.equal(manager.slots.get('example').module.activate, original);
  assert.equal(f.settings.namespace('example').get('starts'), 1);
  await manager.restoreBuiltin('example');
  assert.notEqual(manager.slots.get('example').module.activate, original);
  assert.equal(f.settings.namespace('example').get('starts'), 2);
  const restored = manager.slots.get('example').module;
  await manager.refreshShared(new Set(['example']));
  assert.notEqual(manager.slots.get('example').module.activate, restored.activate);
});

test('a consumed bundle gets fresh closures after a failed activation and never masks altered saved bytes', async t => {
  const { format, manifest } = await packet();
  const code = `let used = false; return {manifest: ${JSON.stringify(manifest)}, activate(ctx) {
    if (used) throw Error('shared closure');
    used = true;
    if (!ctx.settings.get('failed')) { ctx.settings.set('failed', true); throw Error('first failure'); }
    ctx.settings.set('recovered', true);
  }};`;
  const active = pin({ format, manifest, code, sha256: await packageDigest(manifest, code) });
  const f = fixtures([{ id: 'example', active, enabled: true }]);
  const manager = f.create(); t.after(() => manager.dispose());
  await manager.registerBundled(active);
  await manager.init();
  assert.equal(f.settings.namespace('example').get('recovered'), true);
  assert.equal(manager.slots.get('example').active, true);
  const bad = fixtures([{ id: 'example', active: { ...active, code: code + ' ' }, enabled: false }]).create();
  t.after(() => bad.dispose());
  await bad.registerBundled(active);
  await bad.init();
  assert.match(bad.loadIssues.get('example').message, /校验失败/);
});

test('reload does not invent a rollback to the current package, including legacy rows', async t => {
  const active = await packet();
  for (const previous of [null, undefined]) {
    const f = fixtures([{ id: 'example', enabled: true, active, previous }]);
    const manager = f.create(); t.after(() => manager.dispose());
    await manager.init();
    await manager.reload('example');
    assert.equal(manager.list()[0].hasPrevious, false);
    assert.equal(f.records.get('example').previous, null);
    await assert.rejects(manager.rollback('example'), /没有可回退/);
    await manager.install(await packet('1.1.0'));
    await manager.reload('example');
    assert.deepEqual(f.records.get('example').previous, active);
  }
});

test('saved packages and interrupted migrations must match their installation ID', async t => {
  const other = await packet('2.0.0', { id: 'other' }), good = await packet();
  for (const [active, previous] of [[other, good], [null, other]]) {
    const row = { id: 'example', active, previous, enabled: true };
    const f = fixtures([row]), manager = f.create(); t.after(() => manager.dispose());
    await manager.init();
    assert.equal(f.settings.namespace('other').get('starts'), undefined);
    assert.deepEqual(manager.list().map(p => p.id), active ? ['example'] : []);
    assert.match(manager.loadIssues.get('example')?.message ?? '', /ID/);
    assert.deepEqual(f.records.get('example'), row);
  }
});

test('manual and activation rollback both reject a different plugin without replacing the stored pair', async t => {
  const previous = await packet('1.0.0', { id: 'other' });
  for (const failed of [false, true]) {
    const active = await packet('2.0.0');
    if (failed) {
      active.code = active.code.replace('activate(ctx) {', 'activate(ctx) { throw Error("activation failed");');
      active.sha256 = await packageDigest(active.manifest, active.code);
      pin(active);
    }
    const row = { id: 'example', active, previous, enabled: true };
    const f = fixtures([row]), manager = f.create(); t.after(() => manager.dispose());
    await manager.init();
    if (!failed) await assert.rejects(manager.rollback('example'), /ID/);
    assert.equal(manager.list()[0].id, 'example');
    assert.equal(manager.list()[0].active, !failed);
    assert.equal(f.settings.namespace('other').get('starts'), undefined);
    assert.deepEqual(f.records.get('example'), row);
  }
});

test('a different plugin in the saved pair cannot pin updates or become a rollback point after repair', async t => {
  const active = await packet(), other = await packet('4.0.0', { id: 'other' });
  for (const wrongActive of [false, true]) {
    const row = { id: 'example', enabled: true, active: wrongActive ? other : active, previous: wrongActive ? active : other };
    const f = fixtures([row]), manager = f.create(); t.after(() => manager.dispose());
    await manager.init();
    assert.deepEqual(f.records.get('example'), row);
    if (wrongActive) {
      await manager.rollback('example');
      assert.equal(f.records.get('example').previous, null);
    }
    assert.equal(manager.list()[0].rolledBack, false);
    assert.equal(manager.list()[0].hasPrevious, false);
  }
  const f = fixtures([{ id: 'example', enabled: true, active, previous: other }]);
  const manager = f.create(); t.after(() => manager.dispose());
  await manager.registerBundled(await packet('1.2.0'), [active.sha256]);
  await manager.init();
  assert.equal(manager.list()[0].version, '1.2.0');
  assert.deepEqual(f.records.get('example').previous, active);
});

test('a plugin failing initial state or replay cannot block unrelated startup or destroy the recovery copy', async t => {
  const good = await packet(), next = await packet('1.1.0', { id: 'healthy' });
  for (const hook of ['initialState', 'reduce']) for (const previous of [null, good]) {
    const active = await packet('2.0.0');
    active.code = active.code.replace('activate(ctx)', hook + '() { throw Error("broken hook"); }, activate(ctx)');
    active.sha256 = await packageDigest(active.manifest, active.code);
    pin(active);
    const row = { id: 'example', enabled: true, active, previous };
    const f = fixtures([row, { id: 'healthy', enabled: true, active: next }]);
    const manager = f.create(); t.after(() => manager.dispose());
    manager.journal.push('recorded', {});
    await manager.init();
    assert.equal(f.settings.namespace('healthy').get('starts'), 1);
    assert.match(manager.loadIssues.get('example')?.message ?? '', /broken hook/);
    assert.equal(manager.list().find(p => p.id === 'example')?.version, previous?.manifest.version);
    assert.deepEqual(f.records.get('example'), row);
    await manager.install(await packet('3.0.0'));
    assert.equal(manager.loadIssues.size, 0);
    if (previous) assert.deepEqual(f.records.get('example').previous, previous);
  }
});

test('a successful uninstall clears a failed bundled transfer warning only after commit', async t => {
  const f = fixtures(), manager = f.create(); t.after(() => manager.dispose());
  const write = f.store.put;
  f.store.put = async () => { throw Error('disk full'); };
  await manager.registerBundled(await packet());
  await manager.init();
  await assert.rejects(manager.uninstall('example'), /disk full/);
  assert.equal(manager.bundledInstallIssues.has('example'), true);
  f.store.put = write;
  await manager.uninstall('example');
  assert.equal(manager.list().length, 0);
  assert.equal(manager.bundledInstallIssues.has('example'), false);
});

test('startup tries a bundled copy if the saved recovery package loads but cannot activate', async t => {
  const active = await packet('2.0.0'), previous = await packet(), bundled = await packet('1.1.0');
  active.code = active.code.replace('activate(ctx)', 'initialState(){throw Error("broken state")}, activate(ctx)');
  previous.code = previous.code.replace('activate(ctx) {', 'activate(ctx) { throw Error("broken recovery");');
  for (const pkg of [active, previous]) {
    pkg.sha256 = await packageDigest(pkg.manifest, pkg.code);
    pin(pkg);
  }
  const row = { id: 'example', enabled: true, active, previous };
  const f = fixtures([row]), manager = f.create(); t.after(() => manager.dispose());
  await manager.registerBundled(bundled);
  await manager.init();
  assert.equal(manager.list()[0].active, true);
  assert.equal(manager.list()[0].version, '1.1.0');
  assert.deepEqual(manager.loadIssues.get('example').fallback, bundled);
  assert.match(manager.loadIssues.get('example').message, /broken state/);
  assert.deepEqual(f.records.get('example'), row);
  await manager.install(await packet('3.0.0'));
  assert.deepEqual(f.records.get('example').previous, bundled);
});

test('a one-time bundled repair preserves manual downgrades even without a migration marker', async () => {
  const old = await packet('1.0.0'), newer = await packet('1.1.0'), current = await packet('1.2.0');
  for (const previous of [null, newer, { builtin: true }]) {
    const f = fixtures([{ id: 'example', active: old, previous, enabled: false, uninstalled: false }]);
    const manager = f.create();
    try {
      await manager.registerBundled(current, [old.sha256]);
      await manager.init();
      const selected = f.records.get('example');
      assert.equal(selected.enabled, false);
      assert.equal(selected.active.sha256, previous ? old.sha256 : current.sha256);
      assert.equal(manager.list()[0].version, previous ? '1.0.0' : '1.2.0');
      if (previous) {
        assert.equal(manager.list()[0].rolledBack, true);
        await manager.rollback('example');
        assert.equal(manager.list()[0].version, previous.builtin ? '1.2.0' : '1.1.0');
      } else {
        assert.deepEqual(selected.appliedBuiltinMigrations, [old.sha256]);
        assert.equal(selected.previous.sha256, old.sha256);
      }
    } finally { manager.dispose(); }
  }
});

test('package verification in an insecure frame hashes the canonical manifest and exact UTF-8 source', async () => {
  const { manifest, code, sha256 } = await packet('1.2.3', { name: '测试 🎴' });
  const expected = createHash('sha256').update(canonical(manifest) + '\n' + code).digest('hex');
  assert.equal(sha256, expected);
  assert.equal(await packageDigest(manifest, code, {}), expected);
  assert.notEqual(await packageDigest(manifest, code + ' ', {}), expected);
  assert.notEqual(await packageDigest({ ...manifest, name: '另一个' }, code, {}), expected);
  const failure = new Error('native failure');
  await assert.rejects(packageDigest(manifest, code, { subtle: { digest() { throw failure; } } }), failure);
});

test('full persists its bundled plugins and lite starts the same installation without a builtin', async () => {
  const f = fixtures(), pkg = await packet(), full = f.create();
  await full.registerBundled(pkg); await full.init();
  assert.equal(f.records.get('example').active.sha256, pkg.sha256);
  full.dispose();
  const lite = f.create(); await lite.init();
  assert.equal(lite.builtins.size, 0); assert.equal(lite.list()[0].active, true);
  assert.equal(lite.list()[0].version, '1.0.0');
  assert.equal(f.settings.namespace('example').get('starts'), 2);
  lite.dispose();
});

test('full to lite retains disabled state, custom package, rollback and uninstall tombstone', async () => {
  const bundled = await packet(), custom = await packet('2.0.0');
  for (const row of [
    { id: 'example', enabled: false, active: null, previous: null },
    { id: 'example', enabled: true, active: custom, previous: { builtin: true } },
    { id: 'example', enabled: false, uninstalled: true, active: null, previous: null },
  ]) {
    const f = fixtures([row]), full = f.create(); await full.registerBundled(bundled); await full.init(); full.dispose();
    const lite = f.create(); await lite.init();
    if (row.uninstalled) { assert.equal(lite.list().length, 0); assert.deepEqual(f.records.get('example'), row); }
    else if (!row.enabled) { assert.equal(lite.list()[0].enabled, false); assert.equal(lite.list()[0].active, false); }
    else {
      assert.equal(lite.list()[0].version, '2.0.0'); assert.equal(f.records.get('example').active.sha256, custom.sha256);
      await lite.rollback('example'); assert.equal(lite.list()[0].version, '1.0.0');
    }
    lite.dispose();
  }
});

test('restoring a full builtin remains portable after restarting lite', async () => {
  const f = fixtures(), pkg = await packet(), full = f.create();
  await full.registerBundled(pkg); await full.init();
  await full.uninstall('example'); await full.restoreBuiltin('example'); full.dispose();
  assert.equal(f.records.get('example').active.sha256, pkg.sha256);
  const lite = f.create(); await lite.init(); assert.equal(lite.list()[0].active, true); lite.dispose();
});

test('fresh lite has no installed plugins and bundled persistence failures remain visible', async () => {
  const f = fixtures(), lite = f.create(); await lite.init(); assert.deepEqual(lite.list(), []); lite.dispose();
  const pkg = await packet(), full = f.create(); f.store.put = async () => { throw new Error('disk full'); };
  await full.registerBundled(pkg); await full.init();
  assert.match(full.errors.join('\n'), /独立保存失败[\s\S]*disk full/);
  assert.equal(full.list()[0].active, true); full.dispose();
  const invalid = f.create(); await assert.rejects(invalid.registerBundled({ ...pkg, code: 'tampered' }), /校验失败/); invalid.dispose();
});

test('legacy builtin records still behave normally for non-bundled manager users', async () => {
  const f = fixtures(), manager = f.create(); manager.registerBuiltin(compilePackage(await packet()));
  await manager.init(); assert.equal(f.records.size, 0); manager.dispose();
});

test('an incompatible package stays saved along with its rollback package and disabled state', async () => {
  const active = await packet('2.0.0', { minCoreVersion: '99.0.0' }), previous = await packet();
  const row = { id: 'example', active, previous, enabled: false, uninstalled: false };
  const f = fixtures([row]), manager = f.create();
  await manager.init();
  assert.match(manager.loadIssues.get('example').message, /需要核心 99\.0\.0/);
  assert.equal(manager.list()[0].version, previous.manifest.version);
  assert.equal(manager.list()[0].enabled, false);
  assert.deepEqual(f.records.get('example'), row);
  manager.dispose();
});

test('lite recovers the saved package of an interrupted builtin migration', async () => {
  const previous = await packet(), row = { id: 'example', active: null, previous, enabled: false, appliedBuiltinMigrations: [previous.sha256] };
  const f = fixtures([row]), lite = f.create();
  await lite.init();
  assert.equal(lite.list()[0].version, previous.manifest.version);
  assert.equal(lite.list()[0].enabled, false);
  assert.deepEqual(f.records.get('example'), { ...row, active: previous, previous: null });
  lite.dispose();
  const restart = f.create(); await restart.init();
  assert.equal(restart.list()[0].version, previous.manifest.version);
  restart.dispose();
});

test('a failed storage read never writes over a saved installation', async () => {
  const active = await packet(), row = { id: 'example', active, previous: null, enabled: false, uninstalled: true };
  const f = fixtures([row]), manager = f.create();
  let rejectRead, signalReadStarted;
  const readStarted = new Promise(resolve => { signalReadStarted = resolve; });
  f.store.list = () => new Promise((_resolve, reject) => { rejectRead = reject; signalReadStarted(); });
  await manager.registerBundled(active);
  const init = manager.init();
  const install = manager.install(active);
  await readStarted;
  rejectRead(new Error('temporary failure'));
  await init;
  assert.match(manager.storageError, /无法读取插件存储/);
  await assert.rejects(install, /temporary failure/);
  assert.deepEqual(f.records.get('example'), row);
  manager.dispose();
});

test('denied IndexedDB access leaves the core running without activating unverified installations', async t => {
  const pkg = await packet();
  const { code } = await bundleCore({ root: resolve(import.meta.dirname, '..'), edition: 'dev', packages: [pkg] });
  for (const stage of ['getter', 'open', 'request']) await t.test(stage, async () => {
    const { window: win } = new JSDOM('', {
      runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://web.sanguosha.com/partner-test',
    });
    const owner = Symbol.for('sgs.ol.toolbox.core');
    try {
      Object.assign(win, { TextDecoder, TextEncoder, structuredClone, UserData: { self: { ClientId: 42 } },
        fetch: async (url, options) => {
          if (url === 'https://redeem.3gs.xyz/toolbox/access') {
            return { status: 200, json: async () => ({ allowed: true, nonce: JSON.parse(options.body).nonce }) };
          }
          throw new Error('offline');
        } });
      Object.defineProperty(win.crypto, 'subtle', { value: crypto.subtle });
      Object.defineProperty(win, 'indexedDB', { get() {
        const error = new win.DOMException('denied', stage === 'request' ? 'NotAllowedError' : 'SecurityError');
        if (stage === 'getter') throw error;
        return { open() {
          if (stage === 'open') throw error;
          const request = { error };
          queueMicrotask(() => request.onerror());
          return request;
        } };
      } });
      win.eval(code);
      const api = await win[owner].ready;
      assert.equal(api, win[owner]);
      assert.match(api.manager.storageError, /站点数据权限/);
      assert.match(api.shell.host.shadowRoot.querySelector('.toast').textContent, /站点数据权限/);
      assert.ok(api.manager.builtins.has('example'));
      assert.equal(api.manager.list().length, 0);
      await assert.rejects(api.manager.install(pkg), /无法读取插件存储/);
      assert.equal(win.localStorage.getItem('sgstoolbox:example:starts'), null);
    } finally {
      win[owner]?.dispose();
      win.close();
    }
  });
});
