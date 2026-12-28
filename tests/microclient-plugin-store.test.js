import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PACKAGE_FORMAT, packageDigest } from '../src/core/packages.js';
import pluginStore from '../microclient/plugin-store.cjs';

// These synthetic packages stand in for native releases in this fixture only.
const nativePins = {};
async function makePackage(id, version = '1.0.0', dependencies = []) {
  const manifest = { id, name: id, version, apiVersion: 1, categories: [], minCoreVersion: '0.5.62', dependencies };
  const code = `return { manifest: ${JSON.stringify(manifest)}, activate() {} };`;
  const sha256 = await packageDigest(manifest, code);
  (nativePins[id] ??= []).push(sha256);
  return { format: PACKAGE_FORMAT, manifest, code, sha256 };
}

async function fixture(t, bundled = []) {
  const directory = await mkdtemp(join(tmpdir(), 'sgs-plugin-store-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const open = () => pluginStore.createPluginStore(() => directory, () => bundled, nativePins);
  return { open, store: open() };
}

test('desktop market qualifies only a matching catalog entry, and retries corrupt local or remote bytes', async () => {
  const base = 'https://raw.githubusercontent.com/example/project/main/plugins/';
  const pkg = await makePackage('addon'), resource = 'packages/addon/1.0.0.json';
  const serialize = value => Buffer.from(JSON.stringify(value));
  const good = serialize(pkg), portal = Buffer.from('<html>proxy error</html>');
  const entry = { ...pkg.manifest, description: 'test', packageUrl: resource, sha256: pkg.sha256 };
  const catalog = serialize({ schemaVersion: 1, plugins: [entry] });
  const read = pluginStore.createMarketDownloads();
  const unsigned = ({ authenticated }) => { assert.equal(authenticated, false); return good; };
  await read(base, resource, null, unsigned);
  await read(base, 'catalog.json', portal, ({ validate, authenticated }) => {
    assert.equal(authenticated, false);
    assert.throws(() => validate(portal));
    assert.throws(() => validate(serialize({ plugins: [entry] })));
    validate(catalog);
    return catalog;
  });
  await read('https://example.org/other/', resource, null, unsigned);
  const bad = serialize({ ...pkg, code: 'return {}; // forged content' });
  const result = await read(base, resource, bad, ({ validate, authenticated }) => {
    assert.equal(authenticated, true);
    assert.throws(() => validate(bad), /摘要/);
    assert.throws(() => validate(serialize({ ...pkg, sha256: '0'.repeat(64) })), /摘要/);
    assert.throws(() => validate(serialize({ ...pkg, manifest: { ...pkg.manifest, id: 'wrong' } })), /身份/);
    validate(good);
    return good;
  });
  assert.deepEqual(JSON.parse(result), pkg);
  assert.equal(await read(base, resource, good, () => assert.fail('valid cache was ignored')), result);
  await assert.rejects(read(base, 'packages/addon/2.0.0.json', null, unsigned), /版本/);
  await read(base, 'catalog.json', serialize({ schemaVersion: 1, plugins: [] }), () => assert.fail('valid cache'));
  await read(base, resource, null, unsigned);
});

test('the desktop write queue rechecks the version seen before downloading and preserves rollback', async t => {
  const { store, open } = await fixture(t);
  const a = await makePackage('base'), b = await makePackage('base', '2.0.0');
  const install = (pkg, opts) => store.desktop({ operation: 'install', args: [pkg, opts] }, '0.6.419');
  const first = install(a, { expectedVersion: null });
  await assert.rejects(install(b, { expectedVersion: null }), /安装状态已改变/);
  await first;
  await install(b, { updateOnly: true, expectedVersion: '1.0.0' });
  await assert.rejects(install(a, { expectedVersion: '1.0.0' }), /安装状态已改变/);
  await assert.rejects(install(a, { updateOnly: true, expectedVersion: '2.0.0' }), /安装状态已改变/);
  const { entries: [{ record }] } = await open().request({ action: 'list' }, true);
  assert.equal(record.active.sha256, b.sha256);
  assert.equal(record.previous.sha256, a.sha256);
  assert.equal((await store.desktop({ operation: 'rollback', args: ['base'] })).state.plugins[0].version, '1.0.0');
});

test('desktop manages plugin packages before login and both game tabs read the resulting shared state', async t => {
  const base = await makePackage('base');
  const addon = await makePackage('addon', '1.0.0', ['base']);
  const { open, store } = await fixture(t, [base]);
  const action = (operation, ...args) => store.desktop({ operation, args }, '0.6.419');
  assert.deepEqual((await action('snapshot')).state.plugins.map(item => item.id), ['base']);
  await action('install', addon);
  await assert.rejects(action('enable', 'base', false), /请先停用/);
  await assert.rejects(action('install', { ...addon, code: 'tampered' }), /摘要/);
  assert.equal((await action('reload', 'addon')).reloadId, 'addon');
  await action('enable', 'addon', false);
  await action('install', await makePackage('addon', '1.1.0', ['base']), true);
  await assert.rejects(action('install', addon, true), /安装状态已改变/);
  assert.equal((await action('rollback', 'addon')).state.plugins.find(item => item.id === 'addon').version, '1.0.0');
  await action('preference', 'marketAutoUpdate', false);
  const restarted = open();
  for (const primary of [true, false]) {
    const { entries, globalEnabled } = await restarted.request({ action: 'list' }, primary);
    assert.equal(globalEnabled, true);
    assert.equal(entries.find(item => item.record.id === 'addon').record.enabled, false);
  }
  assert.equal((await restarted.desktop({ operation: 'snapshot' })).state.preferences.marketAutoUpdate, false);
  await action('uninstall', 'base');
  assert.deepEqual((await action('snapshot')).state.plugins.map(item => item.id), ['addon']);
  await action('restoreBuiltin', 'base');
  assert.equal((await action('snapshot')).state.plugins.find(item => item.id === 'base').enabled, true);
});

test('a legacy uninstall marker retaining enabled does not break desktop rollback, disable or removal', async t => {
  const { open, store } = await fixture(t);
  const tombstone = { id: 'retired', enabled: true, uninstalled: true, active: null, previous: null };
  await store.request({ action: 'import', entries: [{ record: tombstone }] }, true);
  const desktop = open();
  const action = (operation, ...args) => desktop.desktop({ operation, args }, '0.6.419');
  await action('install', await makePackage('base'));
  await action('install', await makePackage('base', '1.1.0'));
  const rollback = await action('rollback', 'base');
  assert.deepEqual(rollback.state.plugins.map(p => [p.id, p.version]), [['base', '1.0.0']]);
  await action('install', await makePackage('addon', '1.0.0', ['base']));
  await assert.rejects(action('enable', 'base', false), /请先停用依赖此插件的：addon/);
  await action('enable', 'addon', false);
  await action('uninstall', 'addon');
  await action('uninstall', 'base');
  assert.deepEqual((await action('snapshot')).state.plugins, []);
  const { entries } = await open().request({ action: 'list' }, true);
  assert.deepEqual(entries.find(e => e.record.id === 'retired').record, { ...tombstone, appliedBuiltinMigrations: [] });
});

test('legacy primary choices migrate once and preserve changes made early from the desktop', async t => {
  const first = await makePackage('first');
  const second = await makePackage('second');
  const { open, store } = await fixture(t);
  await store.request({ action: 'import', entries: [first, second].map(active => ({
    record: { id: active.manifest.id, enabled: true, active }
  })) }, true);
  await store.desktop({ operation: 'enable', args: ['first', true] });
  await store.desktop({ operation: 'preference', args: ['marketAutoUpdate', false] });
  const migration = { action: 'migrate-enabled', enabled: { first: false, second: false }, preferences: { marketAutoUpdate: true } };
  await store.request(migration, false);
  assert.equal((await store.desktop({ operation: 'snapshot' })).state.plugins[1].enabled, true);
  await store.request(migration, true);
  await open().request({ ...migration, enabled: { second: true } }, true);
  const { state } = await store.desktop({ operation: 'snapshot' });
  assert.deepEqual(state.plugins.map(item => [item.id, item.enabled]), [['first', true], ['second', false]]);
  assert.equal(state.preferences.marketAutoUpdate, false);
});

test('0.7 imports a beta-only library once, keeping a disabled rollback pair and tombstones', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'sgs-library07-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const previous = await makePackage('cards'), active = await makePackage('cards','2.0.0');
  const ledger = await makePackage('ledger');
  const file = join(dir, 'sgs-toolbox-beta-plugins.json');
  const original = JSON.stringify({version:1, preferences:{trustedAutoAllow:false},
    entries:[{id:'cards', enabled:false, active, previous}, {id:'ledger',enabled:false,uninstalled:true}]
      .map(record => ({record,revision:3,source:'write'}))});
  await writeFile(file, original);
  const open = (pkgs=[]) => pluginStore.createPluginStore(()=>dir,()=>pkgs,nativePins);
  const read = async store => (await store.request({action:'list'},true)).entries.map(e=>e.record);
  const first = open();
  const [card,removed] = await read(first);
  assert.equal(card.active.sha256, active.sha256);
  assert.equal(card.previous.sha256, previous.sha256);
  assert.equal(card.enabled,false);
  assert.equal(removed.uninstalled,true);
  assert.equal((await first.request({action:'list'},true)).trustedAutoAllow,false);
  await first.desktop({operation:'enable',args:['cards',true]},'0.7.101');
  const [again, tombstone] = await read(open([active,ledger]));
  assert.equal(again.enabled,true);
  assert.equal(tombstone.uninstalled,true);
  assert.equal(await readFile(file,'utf8'),original);
});

test('0.7 merges conflicting desktop libraries without clobbering old packages, denials or uninstalls', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'sgs-library07-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const old = await makePackage('cards'), newer = await makePackage('cards','2.1.0');
  const runner = await makePackage('shanhe-run'), ledger = await makePackage('ledger');
  const source = (records, state) => JSON.stringify({version:1,entries:records.map(record=>({source:'write',revision:1,record})),
    trustedPermissions:{[old.sha256]:{page:state}}});
  const stable = source([{id:'cards',active:old,enabled:true},{id:'ledger',enabled:false,uninstalled:true}],'allow');
  const beta = source([{id:'cards',active:newer,enabled:false},{id:'ledger',enabled:true,active:ledger},
    {id:'shanhe-run',active:runner,enabled:true}],'deny');
  for (const [file,data] of [['sgs-toolbox-plugins.json',stable],['sgs-toolbox-beta-plugins.json',beta]]) {
    await writeFile(join(dir,file),data);
  }
  const store = pluginStore.createPluginStore(()=>dir,()=>[newer,ledger],nativePins);
  const {entries} = await store.request({action:'list'},true);
  const [cards, removed, added] = entries;
  assert.equal(cards.record.active.sha256,old.sha256);
  assert.equal(cards.record.enabled,false);
  assert.equal(cards.permissionStates.page,'deny');
  assert.equal(removed.record.uninstalled,true);
  assert.equal(added.record.active.sha256,runner.sha256);
  assert.equal(await readFile(join(dir,'sgs-toolbox-plugins.json'),'utf8'),stable);
  assert.equal(await readFile(join(dir,'sgs-toolbox-beta-plugins.json'),'utf8'),beta);
});
