import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionJournal } from '../src/core/session.js';
import { Settings } from '../src/core/storage.js';
import { PluginManager } from '../src/core/plugins.js';
import { checkedEffects } from '../src/core/isolation/runtime.js';
import { PACKAGE_FORMAT, packageDigest, compilePackage, verifyPackage, validateManifest, snapshotPackage, prepareFilePackage, classifyPackage } from '../src/core/packages.js';
import { MarketClient } from '../src/market/client.js';

const manifest = {
  id: 'example.isolated', name: '示例', description: '权限演练', icon: 'tools', priority: 128,
  version: '1.0.0', apiVersion: 1, contractVersion: 1, minCoreVersion: '0.7.77', categories: ['tools'], permissions: ['storage'],
};
async function packet(changes = {}, marker = 'guest') {
  const m = JSON.parse(JSON.stringify({ ...manifest, ...changes }));
  const code = 'globalThis.' + marker + ' = true; return {manifest:' + JSON.stringify(m) + ', activate() {}}';
  return { format: PACKAGE_FORMAT, manifest: m, code, sha256: await packageDigest(m, code) };
}
function setup(t, records = [], nativePins = {}) {
  const data = new Map();
  const settings = new Settings({ getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) });
  const store = { records, async list() { return structuredClone(this.records); }, async put(record) {
    if (this.fail) throw Error('存储失败');
    this.records = [structuredClone(record)];
  } };
  const manager = new PluginManager({ store, settings, nativePins, context: { ui: {} }, journal: new SessionJournal() });
  t.after(() => manager.dispose());
  return { store, manager, settings };
}

test('external manifests require the isolated contract and reject privileged metadata and unsupported requests', () => {
  for (const change of [{ contractVersion: undefined }, { minCoreVersion: '0.7.76' }, { permissions: null },
    { permissions: ['native'] }, { permissions: ['network'] }, { permissions: ['storage', 'storage'] },
    { permissions: ['events', 1] }, { permissions: ['panel'], categories: ['manage'] }, { author: {} },
    { dependencies: ['cards'] }, { journalEvents: ['MsgGameTurnNtf'] }, { trusted: true }, { isolation: 'native' },
    { maintenance: 'updating' }, { canReload: false }, { id: ['cards'] }, { version: ['1.0.0'] }]) {
    assert.throws(() => validateManifest({ ...manifest, ...change }), JSON.stringify(change));
  }
  validateManifest({ ...manifest, permissions: [] });
  validateManifest({ ...manifest, permissions: ['events'], journalEvents: ['MsgGameTurnNtf'] });
});

test('the host validates guest output independently, including when the SDK has been modified', () => {
  const panel = { text: '面板', labels: ['重置'] };
  const raw = object => JSON.stringify({ revision: 1, ...object });
  const saved = { sample: [1, '示例'] };
  assert.deepEqual(checkedEffects(raw({ panel, saved }), ['panel', 'storage']), { panel, revision: 1, saved });
  assert.throws(() => checkedEffects(raw({ panel }), []), /权限/);
  assert.throws(() => checkedEffects(raw({ saved }), []), /权限/);
  for (const invalid of [{ panel: { text: {}, labels: [] } }, { panel: { ...panel, labels: Array(7).fill('x') } },
    { panel: { ...panel, labels: [''] } }, { saved: { 'key:other': 1 } }, { saved: { a: 'x'.repeat(32768) } },
    { url: 'https://example.invalid' }, { saved: [] }, { saved: null }, { panel, revision: -1 }]) {
    assert.throws(() => checkedEffects(raw(invalid), ['panel', 'storage', 'events']));
  }
});

test('no unpinned page code runs on direct, disabled, shared, rollback or bundled paths', async t => {
  const key = '__isolatedMustNotRun';
  const fake = await packet({ permissions: undefined }, key);
  const row = { id: manifest.id, enabled: false, active: fake, previous: fake };
  const { manager, store } = setup(t, [row]);
  await verifyPackage(fake);
  await manager.init();
  assert.match(manager.loadIssues.get(row.id).message, /阻止页面执行/);
  await assert.rejects(manager.install(fake, { requestPermissions: () => true }), /阻止页面执行/);
  await assert.rejects(manager.registerBundled(fake), /阻止页面执行/);
  assert.equal(manager.builtins.size, 0);
  const active = await packet({}, key);
  assert.throws(() => compilePackage(active), /禁止在页面/);
  store.records = [{ ...row, active, authorized: true, authorizedDigest: active.sha256 }];
  await manager.refreshShared(new Set([row.id]));
  assert.equal(manager.list()[0].authorized, false);
  await assert.rejects(manager.rollback(row.id), /阻止页面执行/);
  assert.equal(globalThis[key], undefined);
  assert.equal(manager.slots.get(row.id).scope, null);
});

test('manual import of an unregistered v1 file converts it once and keeps authorization tied to the isolated copy', async t => {
  const raw = await packet({ permissions: undefined, minCoreVersion: '0.5.0' }, '__handwrittenOnly');
  const id = raw.manifest.id;
  const { manager, store, settings } = setup(t, [{ id, active: await packet(), enabled: false }]);
  await manager.init();
  const file = { fromFile: true, expectedVersion: '1.0.0' };
  await assert.rejects(manager.install(raw, { ...file, updateOnly: true }), /阻止页面执行/);
  await assert.rejects(manager.install(raw, { ...file, requestPermissions: () => false }), /取消插件授权/);
  assert.equal(store.records[0].active.sha256, (await packet()).sha256);
  let accepted;
  await manager.install(raw, { ...file, requestPermissions: request => {
    accepted = request;
    assert.ok(Object.isFrozen(request.manifest.permissions));
    return true;
  } });
  const saved = store.records[0].active;
  await verifyPackage(saved);
  assert.deepEqual(saved.manifest.permissions, []);
  assert.equal(saved.manifest.minCoreVersion, '0.7.78');
  assert.equal(classifyPackage(saved), 'isolated');
  assert.equal(saved.sha256, accepted.sha256);
  assert.notEqual(saved.sha256, raw.sha256);
  assert.deepEqual(await prepareFilePackage(saved), saved);
  assert.deepEqual(await prepareFilePackage(raw), saved);
  assert.deepEqual(settings.get('@isolated-grant:' + id), { sha256: saved.sha256, decisions: {} });
  assert.throws(() => compilePackage(saved), /禁止在页面/);
  assert.equal(manager.list()[0].enabled, false);
  await assert.rejects(manager.install({ ...raw, code: raw.code + ' ' }, file), /校验失败/);
  await assert.rejects(manager.install(await packet({ permissions: undefined }, '__newBytes'), file), /手动确认/);
  assert.equal(store.records[0].active.sha256, saved.sha256);
  assert.equal(globalThis.__handwrittenOnly, undefined);
});

test('only the local picker accepts drafts and cannot grant page access, claim a native ID or repair a supplied hash', async t => {
  const draft = { manifest: { id: 'mine.note', name: '手写便签', permissions: ['panel'] },
    code: 'return {activate() {}}', trusted: true, authorized: true, nativeSignature: 'x'.repeat(128) };
  const { manager, store } = setup(t, [], { cards: ['0'.repeat(64)] });
  await manager.init();
  const file = { fromFile: true, requestPermissions: () => assert.fail('invalid files must not prompt') };
  await assert.rejects(manager.install({ ...draft, fromFile: true }), /格式/);
  const pkg = await prepareFilePackage(draft);
  await verifyPackage(pkg);
  assert.equal(pkg.nativeSignature, undefined);
  assert.equal(pkg.trusted, undefined);
  assert.equal(classifyPackage(pkg), 'isolated');
  assert.deepEqual(pkg.manifest.categories, ['tools']);
  assert.deepEqual(pkg.manifest.permissions, ['panel']);
  const official = await packet({ id: 'cards', permissions: undefined });
  assert.deepEqual(await prepareFilePackage(official, { cards: [official.sha256] }), official);
  await assert.rejects(manager.install(official, file), /阻止页面执行/);
  for (const changes of [{ id: 'cards' }, { id: 'core' }, { id: 'constructor' }, { trusted: true },
    { permissions: ['page'] }, { permissions: null }, { dependencies: ['cards'] }, { minCoreVersion: '99.0.0' },
    { permissions: undefined, minCoreVersion: 'broken' }, { apiVersion: 2 }, { contractVersion: 2 }]) {
    await assert.rejects(manager.install({ ...draft, manifest: { ...draft.manifest, ...changes } }, file),
      /格式|保留|字段|权限|依赖|核心|约定/);
  }
  await assert.rejects(manager.install({ ...draft, format: 'unknown' }, file), /格式/);
  await assert.rejects(manager.install({ ...pkg, sha256: '' }, file), /校验/);
  assert.equal(store.records.length, 0);
});

test('an exact replacement receipt can migrate an old package without granting it page access', async t => {
  const key = '__migrationMustNotExecute';
  const old = await packet({ permissions: undefined }, key);
  const id = old.manifest.id;
  const current = await packet({ permissions: undefined, version: '2.0.0' }, '__migrationCurrent');
  const builtin = { manifest: current.manifest, activate() {}, bundledPackage: current, replacesPackageDigests: [old.sha256] };
  for (const scenario of ['replace', 'corrupt', 'writeError']) {
    const active = scenario === 'corrupt' ? { ...old, code: old.code + ' ' } : old;
    const { manager, store } = setup(t, [{ id, enabled: false, active }], { [id]: [current.sha256] });
    store.fail = scenario === 'writeError';
    manager.registerBuiltin(builtin);
    await manager.init();
    assert.equal(manager.list()[0].enabled, false);
    if (scenario === 'replace') {
      assert.equal(store.records[0].active.sha256, current.sha256);
      assert.equal(store.records[0].previous.sha256, old.sha256);
      await assert.rejects(manager.rollback(id), /阻止页面执行/);
    } else {
      assert.equal(store.records[0].active.code, active.code);
      assert.ok(manager.loadIssues.has(id));
    }
    assert.equal(globalThis[key], undefined);
  }
});

test('disabled install and rollback bind consent to exact bytes and recover on failed persistence', async t => {
  const active = await packet({}, '__isolatedInactive');
  const next = await packet({ version: '2.0.0', permissions: ['storage', 'events'] }, '__isolatedInactive');
  const { manager, store, settings } = setup(t, [{ id: manifest.id, enabled: false, active }]);
  await manager.init();
  const accepted = [];
  const requestPermissions = ({ manifest, sha256 }) => {
    assert.ok(Object.isFrozen(manifest.permissions));
    accepted.push(sha256);
    return true;
  };
  await manager.install(active, { requestPermissions });
  assert.equal(manager.list()[0].enabled, false);
  assert.equal(manager.list()[0].authorized, true);
  await assert.rejects(manager.install(next, { updateOnly: true }), /手动确认/);
  await assert.rejects(manager.install(next, { requestPermissions: () => false }), /取消插件授权/);
  store.fail = true;
  await assert.rejects(manager.install(next, { requestPermissions }), /存储失败/);
  assert.equal(manager.list()[0].authorized, true);
  assert.equal(store.records[0].active.sha256, active.sha256);
  store.fail = false;
  await manager.install(next, { requestPermissions });
  await assert.rejects(manager.rollback(manifest.id), /手动确认/);
  await manager.rollback(manifest.id, { requestPermissions });
  assert.deepEqual(accepted, [active.sha256, next.sha256, next.sha256, active.sha256]);
  await manager.revokePermissions(manifest.id);
  assert.equal(manager.list()[0].authorized, false);
  assert.equal(settings.get('@isolated-grant:' + manifest.id), null);
  assert.equal(globalThis.__isolatedInactive, undefined);
});

test('a blocked runtime never falls back to page evaluation, and same-ID impostors cannot use isolated mode', async t => {
  const pkg = await packet({}, '__isolatedUnavailable');
  const { manager } = setup(t, [], { cards: ['f'.repeat(64)] });
  await manager.init();
  await assert.rejects(manager.install(pkg, { requestPermissions: () => true }), /不支持插件隔离|缺少插件隔离/);
  await assert.rejects(manager.install(await packet({ id: 'cards' }), { requestPermissions: () => true }), /保留/);
  assert.equal(globalThis.__isolatedUnavailable, undefined);
  assert.deepEqual(manager.list(), []);
});

test('a stored approval cannot be fabricated from package metadata or copied to changed code', async t => {
  const original = await packet({}, '__isolatedOriginal');
  const replacement = await packet({}, '__isolatedChanged');
  const { manager, settings } = setup(t, [{ id: manifest.id, enabled: true,
    active: { ...replacement, trusted: true, authorizedDigest: replacement.sha256 }, previous: original }]);
  settings.set('@isolated-grant:' + manifest.id, original.sha256);
  await manager.init();
  assert.equal(manager.list()[0].active, false);
  assert.match(manager.list()[0].error, /尚未授权/);
  assert.equal(globalThis.__isolatedChanged, undefined);
  assert.equal(globalThis.__isolatedOriginal, undefined);
});

test('immutable package snapshots discard installation flags and resist mutation during the confirmation dialog', async t => {
  const pkg = await packet();
  const copy = snapshotPackage({ ...pkg, builtin: true, authorized: true });
  assert.deepEqual(copy, pkg);
  const { manager, store } = setup(t, [{ id: manifest.id, enabled: false, active: pkg }]);
  await manager.init();
  await manager.install(pkg, { requestPermissions: () => {
    pkg.manifest.permissions.push('events');
    pkg.code = 'throw Error("changed")';
    return true;
  } });
  assert.deepEqual(store.records[0].active, copy);
  await verifyPackage(store.records[0].active);
});

test('catalog permissions match the package before any installation or prompt', async () => {
  const market = new MarketClient();
  const pkg = await packet();
  const row = { ...manifest, sha256: pkg.sha256, packageUrl: 'packages/example.isolated/1.0.0.json' };
  assert.equal(market.validatePackage(row, pkg), pkg);
  for (const permissions of [undefined, [], ['events'], ['events', 'storage']])
    assert.throws(() => market.validatePackage({ ...row, permissions }, pkg), /权限/);
  for (const permissions of [null, ['network'], ['panel', 'panel']])
    assert.throws(() => market.validateCatalog({ schemaVersion: 1, plugins: [{ ...row, permissions }] }));
});
