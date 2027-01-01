import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import crypto from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packageDigest, PACKAGE_FORMAT } from '../src/core/packages.js';
import { MicroclientPackageStore } from '../src/core/microclient-package-store.js';
import { CORE_VERSION } from '../src/core/version.js';
import { nativePermissionsFor } from '../src/shared/native-permissions.js';
import pluginStore from '../microclient/plugin-store.cjs';

async function packet(changes = {}, extra = '') {
  const manifest = { id: 'test.timer', name: '计时', version: '1.0.0', apiVersion: 1, contractVersion: 1,
    categories: ['tools'], minCoreVersion: '0.7.77', priority: 500, icon: 'tools', description: '演练', permissions: ['panel'], ...changes };
  if (manifest.permissions === undefined) delete manifest.permissions;
  const code = `return { manifest: ${JSON.stringify(manifest)}, activate() {} };` + extra;
  return { format: PACKAGE_FORMAT, manifest, code, sha256: await packageDigest(manifest, code) };
}

async function setup(t, nativePins = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'sgs-desktop-permissions-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const open = () => pluginStore.createPluginStore(() => directory, undefined, nativePins);
  const store = open();
  const run = (operation, ...args) => store.desktop({ operation, args }, CORE_VERSION);
  const ask = async (operation, key, options) => {
    const { state: { permissionRequest }, changed } = await run(operation, key, { ...options, requestPermissions: true });
    assert.ok(permissionRequest);
    assert.equal(changed, undefined);
    return { ...options, approvedDigest: permissionRequest.sha256, approvedRevision: permissionRequest.revision };
  };
  const entry = async () => (await store.request({ action: 'list' })).entries[0];
  return { open, run, ask, store, entry };
}

test('desktop host refuses unknown native packages and reserved IDs before offering permissions or replacing bytes', async t => {
  const pkg = await packet({ id: 'cards', permissions: undefined });
  const { run, entry } = await setup(t, { cards: [pkg.sha256] });
  const result = await run('install', pkg);
  assert.equal(result.state.plugins[0].isolation, 'native');
  await assert.rejects(run('install', await packet({ id: 'cards', permissions: undefined }, ' ')), /核心核对/);
  await assert.rejects(run('install', await packet({ id: 'cards' }), { requestPermissions: true }), /保留/);
  await assert.rejects(run('install', await packet({ permissions: ['network'] })), /权限/);
  await assert.rejects(run('install', await packet({ minCoreVersion: '0.7.76' })), /0.7.77/);
  assert.equal((await entry()).record.active.sha256, pkg.sha256);
});

test('desktop file imports convert locally before the approval round trip and persist only isolated bytes', async t => {
  const { run, ask, open, entry } = await setup(t);
  const local = { manifest: { id: 'mine.note', name: '便签', permissions: ['panel'] }, code: 'return {activate(){}}' };
  const file = { fromFile: true };
  await assert.rejects(run('install', { ...local, fromFile: true }), /格式/);
  const consent = await ask('install', local, file);
  assert.equal(await entry(), undefined);
  await assert.rejects(run('install', { ...local, code: local.code + ' ' }, consent), /重新确认/);
  const { state } = await run('install', local, consent);
  assert.equal(state.plugins[0].isolation, 'isolated');
  assert.equal(state.plugins[0].trusted, false);
  assert.deepEqual(state.plugins[0].permissionStates, {});
  const saved = (await open().request({ action: 'list' })).entries[0];
  assert.equal(saved.record.active.sha256, consent.approvedDigest);
  assert.equal(saved.authorizedDigest, consent.approvedDigest);
  assert.deepEqual(saved.record.active.manifest.permissions, ['panel']);
  const old = await packet({ permissions: undefined });
  await assert.rejects(run('install', old), /阻止页面执行/);
  await assert.rejects(run('install', { ...old, code: old.code + ' ' }, file), /校验/);
  const result = await run('install', old, await ask('install', old, file));
  const imported = result.state.plugins.find(p => p.id === old.manifest.id);
  assert.equal(imported.isolation, 'isolated');
  assert.deepEqual(imported.permissions, []);
});

test('desktop checks the extended isolation contract before approval and never auto-grants it', async t => {
  const { run, store, ask, entry } = await setup(t);
  const permissions = ['panel', 'game', 'account', 'appearance', 'notify', 'files', 'clipboard'];
  const pkg = await packet({ minCoreVersion: '0.7.82', permissions });
  const options = { requestPermissions: true };
  await assert.rejects(store.desktop({ operation: 'install', args: [pkg, options] }, '0.7.81'), /更新至 0\.7\.82/);
  for (const minCoreVersion of ['0.7.77', '0.7.78', '0.7.81']) {
    await assert.rejects(run('install', await packet({ minCoreVersion, permissions: ['account'] }), options), /权限/);
  }
  for (const name of ['files', 'clipboard'])
    await assert.rejects(run('install', await packet({ minCoreVersion: '0.7.82', permissions: [name] }), options), /panel/);
  assert.equal(await entry(), undefined);
  const { state } = await run('install', pkg, await ask('install', pkg));
  assert.equal(state.trustedAutoAllow, true);
  assert.equal(state.plugins[0].isolation, 'isolated');
  assert.deepEqual(state.plugins[0].permissionStates, {});
  const request = { action: 'permission-request', id: pkg.manifest.id, sha256: pkg.sha256, name: 'account' };
  assert.equal((await store.request(request, true)).decision, 'dismiss');
  assert.equal((await store.request(request, true, async prompt => {
    assert.equal(prompt.trusted, false);
    assert.deepEqual(prompt.manifest.permissions, permissions);
    return 'deny';
  })).decision, 'deny');
  assert.deepEqual((await entry()).permissionStates, { account: 'deny' });
  await assert.rejects(store.request({ ...request, name: 'network' }, true, async () => 'allow'), /未声明/);
});

test('microclient confirmation binds content and revision, including updates and rollback', async t => {
  const { run, ask, entry, open } = await setup(t);
  const first = await packet(), next = await packet({ version: '1.1.0', permissions: ['events'] });
  const approve = await ask('install', first);
  assert.equal(await entry(), undefined);
  await assert.rejects(run('install', await packet({}, ' '), approve), /重新确认/);
  await assert.rejects(run('install', { ...first, approvedDigest: first.sha256 }), /尚未授权/);
  const saved = await run('install', first, approve);
  assert.equal(saved.state.plugins[0].isolation, 'isolated');
  assert.equal(saved.state.plugins[0].authorized, true);
  assert.equal((await open().request({ action: 'list' })).entries[0].authorizedDigest, first.sha256);
  await assert.rejects(run('install', next, { updateOnly: true }), /尚未授权/);
  const stale = await ask('install', next);
  await run('enable', first.manifest.id, false);
  await assert.rejects(run('install', next, stale), /重新确认/);
  assert.equal((await entry()).authorizedDigest, first.sha256);
  const update = await run('install', next, await ask('install', next));
  assert.equal(update.state.plugins[0].enabled, false);
  assert.equal((await entry()).authorizedDigest, next.sha256);
  await assert.rejects(run('rollback', first.manifest.id), /尚未授权/);
  await run('rollback', first.manifest.id, await ask('rollback', first.manifest.id));
  assert.equal((await entry()).authorizedDigest, first.sha256);
  await run('uninstall', first.manifest.id);
  assert.equal((await entry()).authorizedDigest, undefined);
  await assert.rejects(run('install', first), /尚未授权/);
});

test('game import and shared writes cannot grant a permission. Revoke disables and refreshes existing readers', async t => {
  const { run, ask, entry, store } = await setup(t);
  const active = await packet(), id = active.manifest.id;
  const forged = { authorizedDigest: active.sha256, record: { id, active, enabled: true, authorizedDigest: active.sha256 } };
  await store.request({ action: 'import', entries: [forged] }, true);
  await store.request({ action: 'migrate-enabled', enabled: { [id]: true } }, true);
  assert.equal((await entry()).record.enabled, false);
  assert.equal((await entry()).authorizedDigest, undefined);
  await assert.rejects(store.request({ action: 'put', entries: [{ ...forged, revision: 1 }] }), /确认/);
  let notify;
  const window = { location: { origin: 'https://example.test' }, __SGS_TOOLBOX_SHARED_PLUGINS__: message => store.request(message, false) };
  const guest = new MicroclientPackageStore({
    window, scope: { listen(_, __, callback) { notify = callback; } }, settings: { get: () => ({}) },
  });
  await guest.list();
  assert.equal(guest.authorizedDigest(id), null);
  const approval = await ask('enable', id, { enabled: true });
  const enabled = await run('enable', id, approval);
  assert.equal(enabled.reloadId, id);
  const [record] = await guest.list();
  assert.equal(record.enabled, true);
  assert.equal(guest.authorizedDigest(id), active.sha256);
  await guest.put(record);
  assert.equal(guest.authorizedDigest(id), active.sha256);
  const revoked = await run('enable', id, { enabled: false, revoke: true });
  assert.equal(revoked.reloadId, id);
  assert.equal(revoked.state.plugins[0].authorized, false);
  notify({ source: window, origin: window.location.origin, data: { type: 'sgs-toolbox-shared-plugins-changed', reloadId: revoked.reloadId } });
  assert.equal(guest.authorizedDigest(id), null);
  assert.equal((await guest.list())[0].enabled, false);
  assert.equal(guest.authorizedDigest(id), null);
  await assert.rejects(run('enable', id, true), /尚未授权/);
});

async function dynamicFixture(t) {
  const fixture = await setup(t);
  const pkg = await packet({ minCoreVersion: '0.7.78', permissions: ['panel', 'storage'] });
  const { id } = pkg.manifest;
  const { state } = await fixture.run('install', pkg, await fixture.ask('install', pkg));
  assert.equal(state.plugins[0].sha256, pkg.sha256);
  assert.deepEqual(state.plugins[0].permissionStates, {});
  const message = { action: 'permission-request', id, sha256: pkg.sha256, name: 'storage', reason: '保存本机计时' };
  return { ...fixture, pkg, id, message };
}

async function nativeFixture(t) {
  const id = 'cards';
  const pkg = await packet({ id, permissions: undefined });
  const upgrade = await packet({ id, permissions: undefined, version: '1.1.0' });
  const fixture = await setup(t, { [id]: [pkg.sha256, upgrade.sha256] });
  const { state } = await fixture.run('install', pkg);
  const item = state.plugins[0];
  assert.equal(state.trustedAutoAllow, true);
  assert.equal(item.trusted, true);
  assert.equal(item.sha256, pkg.sha256);
  assert.deepEqual(item.permissions, nativePermissionsFor(id));
  assert.deepEqual(item.permissionStates, Object.fromEntries(item.permissions.map(name => [name, 'auto'])));
  const message = { action: 'permission-request', id, sha256: pkg.sha256, name: 'page' };
  const change = (name, state) => fixture.run('permission', id, { sha256: pkg.sha256, name, state });
  const defaults = value => fixture.run('preference', 'trustedAutoAllow', value);
  return { ...fixture, id, pkg, upgrade, message, change, defaults };
}

test('desktop native grants are tied to pins and explicit choices override the default', async t => {
  const { store, message, entry, open, id, defaults, change } = await nativeFixture(t);
  const request = prompt => store.request({ ...message, trusted: false, manifest: { permissions: ['network'] } }, true, prompt);
  assert.equal((await request(() => assert.fail('unexpected prompt'))).decision, 'allow');
  assert.deepEqual((await entry()).permissionStates, {});
  await assert.rejects(store.request({ ...message, name: 'spend' }, true), /未声明/);
  await assert.rejects(store.request({ ...message, sha256: '0'.repeat(64) }, true), /未获准/);
  assert.equal((await change('page', 'ask')).reloadId, id);
  assert.equal((await request(prompt => {
    assert.equal(prompt.trusted, true);
    assert.deepEqual(prompt.manifest.permissions, nativePermissionsFor(id));
    return 'once';
  })).decision, 'once');
  assert.equal((await entry()).permissionStates.page, 'ask');
  const denied = await request(() => 'deny');
  assert.equal(denied.reloadId, id);
  assert.equal((await request(() => assert.fail('denial ignored'))).decision, 'deny');
  const changed = await defaults(false);
  assert.equal(changed.policyChanged, true);
  assert.equal(changed.reloadId, undefined);
  const reboot = await open().request({ action: 'list' });
  assert.equal(reboot.trustedAutoAllow, false);
  assert.deepEqual(reboot.entries[0].permissionStates, { page: 'deny' });
  assert.equal((await change('page', 'auto')).state.plugins[0].permissionStates.page, 'auto');
  assert.equal((await request(async () => { await defaults(true); return 'deny'; })).decision, 'dismiss');
  await defaults(false);
  assert.equal((await request(() => 'allow')).decision, 'allow');
  assert.equal((await request(() => assert.fail('explicit allow ignored'))).decision, 'allow');
});

test('changing the trust default before the first package broadcasts a refresh and survives migration', async t => {
  const { open, store } = await setup(t);
  const host = await readFile('microclient/host.cjs', 'utf8');
  const source = host.slice(host.indexOf('async function handleDesktopTools('),
    host.indexOf("ipcMain.handle('sgs-toolbox:channel-shell:v1'"));
  const broadcasts = [];
  const desktop = runInNewContext(source + '\nhandleDesktopTools', {
    sharedPlugins: store, loadUpdate: () => null, code: '', scriptIdentity: () => ({ version: CORE_VERSION }),
    pluginClients: new Set(), notifyPluginClients: (...args) => broadcasts.push(args),
  });
  const request = { action: 'desktop:plugins', operation: 'preference', args: ['trustedAutoAllow', false] };
  assert.equal((await desktop(null, request)).trustedAutoAllow, false);
  await desktop(null, request);
  assert.deepEqual(broadcasts, [[null, undefined]]);
  const reboot = open();
  const migration = await reboot.request({ action: 'migrate-enabled', preferences: { trustedAutoAllow: true } }, true);
  assert.equal(migration.trustedAutoAllow, false);
  await assert.rejects(reboot.request(request, true), /无效/);
});

test('native defaults and decisions cannot be altered by a game write, removal, migration or re-import', async t => {
  const { run, store, open, entry, pkg, upgrade, change, id, defaults } = await nativeFixture(t);
  await change('page', 'deny');
  await change('storage', 'ask');
  await defaults(false);
  const forged = { trustedAutoAllow: true, trustedPermissions: { [pkg.sha256]: { page: 'allow' } },
    permissionStates: { page: 'allow', storage: 'allow' }, preferences: { trustedAutoAllow: true } };
  const put = async record => store.request({ action: 'put', entries: [{ ...forged, revision: (await entry()).revision, record }] }, true);
  await put({ id, active: null, uninstalled: true, enabled: false });
  await put({ ...forged, id, active: pkg, enabled: true });
  await store.request({ ...forged, action: 'migrate-enabled' }, true);
  await store.request({ ...forged, action: 'import', entries: [{ ...forged, record: { id, active: pkg, enabled: true } }] }, true);
  const restored = await open().request({ action: 'list' });
  assert.equal(restored.trustedAutoAllow, false);
  assert.deepEqual(restored.entries[0].permissionStates, { page: 'deny', storage: 'ask' });
  const updated = await run('install', upgrade);
  assert.equal(updated.state.plugins[0].permissionStates.page, 'auto');
  const window = { __SGS_TOOLBOX_SHARED_PLUGINS__: message => store.request(message, true) };
  const guest = new MicroclientPackageStore({ window, scope: { listen() {} }, settings: { get: () => ({}) } });
  await guest.list();
  assert.deepEqual(guest.permissionStates(id, upgrade.sha256), {});
  assert.deepEqual(guest.permissionStates(id, pkg.sha256), { page: 'deny', storage: 'ask' });
  await assert.rejects(change('page', 'allow'), /未获准/);
  assert.equal((await run('rollback', id)).state.plugins[0].permissionStates.page, 'deny');
  await run('uninstall', id);
  assert.equal((await run('install', pkg)).state.plugins[0].permissionStates.page, 'auto');
});

test('renderer loads the shared native default and caches decisions without trusting a request flag', async t => {
  const { pkg, store, defaults, id } = await nativeFixture(t);
  const window = { __SGS_TOOLBOX_SHARED_PLUGINS__: message => store.request(message, true, () => 'allow') };
  const guest = new MicroclientPackageStore({ window, scope: { listen() {} }, settings: { get: () => ({}) } });
  await guest.list();
  assert.equal(guest.trustedAutoAllow, true);
  assert.equal(guest.authorizedDigest(id), null);
  const input = { manifest: pkg.manifest, sha256: pkg.sha256, name: 'page', trusted: true };
  assert.equal(await guest.requestPluginPermission(input), 'allow');
  assert.deepEqual(guest.permissionStates(id, pkg.sha256), {});
  await defaults(false);
  await guest.list();
  assert.equal(guest.trustedAutoAllow, false);
  assert.equal(await guest.requestPluginPermission({ ...input, trusted: false }), 'dismiss');
  assert.equal(await guest.requestPluginPermission(input), 'allow');
  assert.deepEqual(guest.permissionStates(id, pkg.sha256), { page: 'allow' });
  assert.deepEqual(guest.permissionStates(id, '0'.repeat(64)), {});
});

test('dynamic desktop permissions are decided individually by the shell, retained by digest and never by guest fields', async t => {
  const { store, entry, message, open, run, id, pkg, ask } = await dynamicFixture(t);
  const request = (data, prompt) => store.request({ ...message, ...data }, true, prompt);
  const forged = { decision: 'allow', permissionStates: { storage: 'allow' } };
  assert.equal((await request(forged)).decision, 'dismiss');
  await assert.rejects(store.request({ action: 'permission', id, ...forged }, true), /无效/);
  await assert.rejects(request({ name: 'events' }), /未声明/);
  await assert.rejects(request({ sha256: '0'.repeat(64) }), /未获准/);
  const initial = await entry();
  const once = await request({ trusted: true, manifest: { name: '伪造', trusted: true } }, async data => {
    assert.deepEqual(data.manifest, pkg.manifest);
    assert.equal(data.trusted, false);
    assert.equal(data.name, 'storage');
    assert.equal(data.reason, message.reason);
    return 'once';
  });
  assert.equal(once.decision, 'once');
  assert.deepEqual(await entry(), initial);
  const allowed = await request({}, async () => 'allow');
  assert.equal(allowed.reloadId, id);
  assert.equal(allowed.revision, initial.revision + 1);
  assert.deepEqual(allowed.permissionStates, { storage: 'allow' });
  const denied = await request({ name: 'panel' }, async () => 'deny');
  assert.deepEqual(denied.permissionStates, { storage: 'allow', panel: 'deny' });
  const previous = await entry();
  await store.request({ action: 'put', entries: [{ ...previous, permissionStates: { panel: 'allow' },
    record: { ...previous.record, permissionStates: { panel: 'allow' } } }] }, true);
  assert.deepEqual((await entry()).permissionStates, denied.permissionStates);
  const remembered = await open().request({ ...message, name: 'panel' }, true, () => assert.fail('a denial was ignored'));
  assert.equal(remembered.decision, 'deny');
  assert.deepEqual((await run('snapshot')).state.plugins[0].permissionStates, denied.permissionStates);
  const next = await packet({ minCoreVersion: '0.7.78', version: '1.1.0', permissions: ['panel', 'storage'] });
  const updated = await run('install', next, await ask('install', next));
  assert.deepEqual(updated.state.plugins[0].permissionStates, {});
  await assert.rejects(run('permission', id, { ...message, state: 'allow' }), /未获准/);
  await run('rollback', id, await ask('rollback', id));
  assert.deepEqual((await entry()).permissionStates, {});
});

test('desktop permission edits abort stale choices, reset prompts and revoke all rights on removal', async t => {
  const { store, entry, message, run, id } = await dynamicFixture(t);
  const edit = state => run('permission', id, { name: 'storage', sha256: message.sha256, state });
  await assert.rejects(edit('once'), /无效/);
  const stale = await store.request(message, true, async () => {
    const changed = await edit('deny');
    assert.equal(changed.reloadId, id);
    return 'allow';
  });
  assert.equal(stale.decision, 'dismiss');
  assert.deepEqual((await entry()).permissionStates, { storage: 'deny' });
  assert.deepEqual((await edit('ask')).state.plugins[0].permissionStates, {});
  assert.deepEqual((await edit('allow')).state.plugins[0].permissionStates, { storage: 'allow' });
  await run('enable', id, false);
  await assert.rejects(store.request(message, true, () => 'once'), /停用/);
  assert.deepEqual((await entry()).permissionStates, { storage: 'allow' });
  await run('enable', id, { enabled: false, revoke: true });
  assert.equal((await entry()).permissionStates, undefined);
  await assert.rejects(edit('allow'), /未获准/);
});

test('requesting renderer caches persisted decisions before resuming and cancels on abort', async t => {
  const { store, pkg, id } = await dynamicFixture(t);
  const calls = [];
  const window = { __SGS_TOOLBOX_SHARED_PLUGINS__: async message => {
    if (message.action === 'permission-cancel') { calls.push(message); return {}; }
    if (message.name === 'panel') { calls.push(message); return new Promise(() => {}); }
    return store.request(message, false, () => 'allow');
  } };
  const guest = new MicroclientPackageStore({ window, scope: { listen() {} }, settings: { get: () => ({}) } });
  const [record] = await guest.list();
  assert.deepEqual(guest.permissionStates(id, pkg.sha256), {});
  const request = name => ({ manifest: pkg.manifest, sha256: pkg.sha256, name, reason: '测试' });
  assert.equal(await guest.requestPluginPermission(request('storage')), 'allow');
  assert.deepEqual(guest.permissionStates(id, pkg.sha256), { storage: 'allow' });
  assert.deepEqual(guest.permissionStates(id, '0'.repeat(64)), {});
  await guest.put(record);
  const controller = new AbortController();
  const pending = guest.requestPluginPermission({ ...request('panel'), signal: controller.signal });
  controller.abort();
  assert.equal(await pending, 'dismiss');
  assert.deepEqual(calls.map(item => item.action), ['permission-request', 'permission-cancel']);
  assert.equal(calls[0].requestId, calls[1].requestId);
  assert.deepEqual(guest.permissionStates(id, pkg.sha256), { storage: 'allow' });
});

test('shared IPC only accepts decisions from the visible shell and reloads other pages', async t => {
  const { store, message, id, entry } = await dynamicFixture(t);
  const host = await readFile('microclient/host.cjs', 'utf8');
  const source = host.slice(host.indexOf('const pluginClients ='), host.indexOf('const readMarket ='));
  const broadcasts = [];
  const client = tabId => ({ tabId, isDestroyed: () => false, getURL: () => 'game',
    send: (channel, id) => broadcasts.push([tabId, channel, id]) });
  const sender = client('primary'), other = client('other');
  let handle, answer, visible = true;
  const shell = { isDestroyed: () => false, getURL: () => 'shell', executeJavaScript: async script =>
    runInNewContext(script, { window: { __SGS_TOOLBOX_PLUGIN_PERMISSION__: message => answer(message) } }) };
  const parked = { ...shell, executeJavaScript: () => assert.fail('hidden prompt') };
  runInNewContext(source, {
    sharedPlugins: store, mainFrames: new Map([[sender, {}]]), crypto, setTimeout, clearTimeout,
    allowed: () => true, isGameURL: url => url === 'game', isShell: url => url === 'shell',
    shells: new Set([parked, shell]), ipcMain: { handle: (_, fn) => { handle = fn; } },
    accounts: { tabId: contents => contents.tabId, toolsVisible: contents => visible && contents === shell,
      toolsGuest: () => ({ contents: sender }) },
  });
  const requestId = 'b'.repeat(32);
  const request = () => handle({ sender }, { ...message, requestId, decision: 'allow', manifest: { name: 'forged' } });
  await handle({ sender: other }, { action: 'list' });
  answer = () => { visible = false; return 'allow'; };
  assert.equal((await request()).decision, 'dismiss');
  assert.equal((await request()).decision, 'dismiss');
  visible = true;
  let token;
  answer = prompt => {
    if (prompt.cancel) { assert.equal(prompt.token, token); return; }
    token = prompt.token;
    void handle({ sender }, { action: 'permission-cancel', requestId });
    return new Promise(() => {});
  };
  assert.equal((await request()).decision, 'dismiss');
  assert.match(token, /^[a-f0-9]{32}$/);
  assert.deepEqual((await entry()).permissionStates, {});
  assert.deepEqual(broadcasts, []);
  answer = ({ data }) => {
    assert.equal(data.manifest.name, '计时');
    return 'deny';
  };
  assert.equal((await request()).decision, 'deny');
  assert.deepEqual((await entry()).permissionStates, { storage: 'deny' });
  assert.deepEqual(broadcasts, [['other', 'sgs-toolbox:shared-plugins-changed:v1', id]]);
});

test('desktop keeps controlled game and upload permissions independent of trust, confirmation and each other', async t => {
  const { run, store, ask, entry } = await setup(t);
  const permissions = ['panel', 'actions', 'spend', 'network', 'upload', 'audio', 'input', 'navigation'];
  const pkg = await packet({ minCoreVersion: '0.7.83', permissions });
  const options = { requestPermissions: true };
  await assert.rejects(store.desktop({ operation: 'install', args: [pkg, options] }, '0.7.82'), /更新至 0.7.83/);
  for (const keys of [['panel', 'spend'], ['panel', 'upload'], ['panel', 'page'], ['actions']]) {
    await assert.rejects(run('install', await packet({ minCoreVersion: '0.7.83', permissions: keys }), options), /权限/);
  }
  const { state } = await run('install', pkg, await ask('install', pkg));
  assert.equal(state.trustedAutoAllow, true);
  assert.deepEqual(state.plugins[0].permissionStates, {});
  const request = { action: 'permission-request', id: pkg.manifest.id, sha256: pkg.sha256, trusted: true };
  for (const [name, decision] of [['actions', 'allow'], ['spend', 'deny'], ['network', 'once'], ['upload', 'deny']]) {
    const result = await store.request({ ...request, name }, true, async prompt => {
      assert.equal(prompt.trusted, false);
      assert.equal(prompt.name, name);
      return decision;
    });
    assert.equal(result.decision, decision);
  }
  assert.deepEqual((await entry()).permissionStates, { actions: 'allow', spend: 'deny', upload: 'deny' });
});
