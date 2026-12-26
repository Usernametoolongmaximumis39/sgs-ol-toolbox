import assert from 'node:assert/strict';
import test from 'node:test';
import { PluginManager } from '../src/core/plugins.js';
import { SessionJournal } from '../src/core/session.js';
import { Settings } from '../src/core/storage.js';
import { nativeAccess, nativeKey, trustedAutoKey, writeNativePermission } from '../src/core/native-grants.js';
import { packageDigest, PACKAGE_FORMAT } from '../src/core/packages.js';
import { createFixturePins } from './helpers/plugin-pins.js';

const id = 'audio-schemes';
const tick = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, { auto = true, decide = () => 'allow', enabled = true } = {}) {
  const { nativePins, pin } = createFixturePins();
  const make = async version => {
    const manifest = { id, version, name: '权限演练', apiVersion: 1, categories: ['game'] };
    const code = 'globalThis.__permissionBoots++; return {manifest:' + JSON.stringify(manifest) +
      ',initialState(){return {n:0}}, reduce(s,e){return {n:s.n+1}}, activate(ctx){ctx.window.api = ctx.permissions;}}';
    return pin({ format: PACKAGE_FORMAT, manifest, code, sha256: await packageDigest(manifest, code) });
  };
  const pkg = await make('0.1.0');
  const data = new Map(), prompts = [], window = new EventTarget();
  const settings = new Settings({ getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) });
  if (!auto) settings.set(trustedAutoKey, false);
  const store = {
    row: { id, enabled, active: pkg },
    async list() { return [structuredClone(this.row)]; },
    async put(row) { this.row = structuredClone(row); },
  };
  const journal = new SessionJournal();
  const ui = { requestPluginPermission(info) { prompts.push(info); return decide(info); } };
  const manager = new PluginManager({ nativePins, journal, store, settings, context: { window, ui } });
  globalThis.__permissionBoots = 0;
  t.after(() => { manager.dispose(); delete globalThis.__permissionBoots; });
  await manager.registerBundled(pkg);
  await manager.init();
  assert.deepEqual(manager.errors, []);
  return { manager, store, settings, window, prompts, pkg, journal, make, row: () => manager.list()[0] };
}

test('package trust grants by default, explicit refusals win across setting changes and rollback', async t => {
  const { manager, prompts, pkg, row, make, window } = await fixture(t);
  assert.equal(manager.trustedAutoAllow, true);
  assert.equal(row().active, true);
  assert.equal(row().trusted, true);
  assert.deepEqual(row().permissions, ['page', 'network', 'audio']);
  const api = window.api;
  assert.equal(await api.request('audio'), true);
  assert.equal(api.status('spend'), 'undeclared');
  assert.equal(await api.request('spend'), false);
  await manager.setPermission(id, 'network', 'deny', pkg.sha256);
  assert.equal(api.has('audio'), false);
  assert.equal(row().enabled, true);
  assert.equal(row().active, false);
  await manager.setTrustedAutoAllow(false);
  await manager.setTrustedAutoAllow(true);
  assert.equal(row().permissionDenied, 'network');
  assert.equal(row().active, false);
  await manager.install(await make('0.2.0'));
  assert.equal(row().active, true);
  await assert.rejects(manager.setPermission(id, 'audio', 'deny', pkg.sha256), /版本/);
  await manager.rollback(id);
  assert.equal(row().active, false);
  assert.equal(row().permissionDenied, 'network');
  assert.equal(prompts.length, 0);
  await manager.setPermission(id, 'network', 'auto', pkg.sha256);
  assert.equal(row().active, true);
});

test('manual policy prevents evaluation and replay until granted, one-time decisions end on disable', async t => {
  const { manager, journal, pkg, prompts, row, settings } = await fixture(t, {
    auto: false, decide: ({ name }) => name === 'page' ? 'once' : 'allow',
  });
  journal.push('MsgGameTurnNtf', {});
  assert.equal(globalThis.__permissionBoots, 0);
  assert.equal(prompts.length, 0);
  assert.equal(row().permissionPending, 'page');
  assert.equal(await manager.requestPendingPermission(id, pkg.sha256), true);
  assert.equal(row().active, true);
  assert.equal(globalThis.__permissionBoots, 1);
  assert.deepEqual(prompts.map(p => p.name), ['page', 'network', 'audio']);
  assert.ok(prompts.every(p => p.trusted && p.sha256 === pkg.sha256));
  assert.equal(manager.slots.get(id).state.n, 1);
  assert.equal(settings.get(nativeKey(pkg)).page, 'auto');
  assert.equal(row().permissionStates.page, 'once');
  await manager.disable(id);
  journal.push('MsgGameTurnNtf', {});
  assert.equal(manager.slots.get(id).state.n, 1);
  await manager.enable(id, true, { requestPermissions: () => true });
  await tick();
  assert.equal(prompts.length, 4);
  assert.equal(row().active, true);
  assert.equal(manager.slots.get(id).state.n, 2);
});

test('an obsolete prompt cannot start a disabled script or write a grant', async t => {
  let finish;
  const { manager, pkg, row, prompts, settings } = await fixture(t, {
    auto: false, decide: () => new Promise(resolve => { finish = resolve; }),
  });
  const p = manager.requestPendingPermission(id, pkg.sha256);
  const q = manager.requestPendingPermission(id, pkg.sha256);
  assert.equal(prompts.length, 1);
  await manager.disable(id);
  assert.equal(prompts[0].signal.aborted, true);
  finish('allow');
  assert.deepEqual(await Promise.all([p, q]), [false, false]);
  assert.equal(settings.get(nativeKey(pkg)), undefined);
  assert.equal(row().enabled, false);
  assert.equal(globalThis.__permissionBoots, 0);
});

test('cross-tab policy changes stop active scripts and prevent disabled reducer execution', async t => {
  const { manager, window, journal, pkg, settings, row } = await fixture(t);
  const change = async decision => {
    writeNativePermission(pkg, settings, 'audio', decision);
    window.dispatchEvent(Object.assign(new Event('storage'), { key: settings.prefix + nativeKey(pkg) }));
    await manager.tail;
  };
  await change('deny');
  assert.equal(row().active, false);
  assert.equal(row().permissionDenied, 'audio');
  await manager.disable(id);
  journal.push('MsgGameTurnNtf', {});
  assert.deepEqual(manager.slots.get(id).state, {});
  await change('auto');
  assert.equal(row().active, false);
  assert.equal(manager.slots.get(id).state.n, 1);
  journal.push('MsgGameTurnNtf', {});
  assert.equal(manager.slots.get(id).state.n, 2);
});

test('a failed settings read or pending cross-tab revocation cannot silently grant an operation', async () => {
  let stored, failed = false;
  const settings = new Settings({ getItem: key => {
    if (failed) throw Error('unavailable');
    return key.endsWith(trustedAutoKey) ? null : stored;
  } });
  const pkg = { manifest: { id: 'recharge', version: '0.1.19' }, sha256: 'a'.repeat(64) };
  const access = nativeAccess(pkg, { settings, current: () => true });
  assert.equal(access.api.has('spend'), true);
  stored = '{"spend":"deny"}';
  assert.equal(access.api.has('spend'), false);
  assert.equal(await access.api.request('spend'), false);
  failed = true;
  const offline = nativeAccess(pkg, { settings, current: () => true });
  assert.equal(offline.blocked(), 'page');
  assert.equal(offline.auto, false);
  assert.throws(() => writeNativePermission(pkg, settings, 'page', 'allow'), /unavailable/);
});

test('mediated prompts happen only when a notification or panel is actually used', async () => {
  const data = new Map(), calls = [], shown = [];
  const settings = new Settings({ getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) });
  const pkg = { manifest: { id: 'battle-chronicle' }, sha256: 'a'.repeat(64) };
  for (const name of ['notify', 'files', 'clipboard']) writeNativePermission(pkg, settings, name, 'ask');
  const access = nativeAccess(pkg, { settings, current: () => true,
    ui: { requestPluginPermission: ({ name }) => { calls.push(name); return name === 'clipboard' ? 'deny' : 'once'; } },
  });
  const notify = access.wrapNotify(text => shown.push(text), {});
  assert.equal(access.blocked(), undefined);
  assert.deepEqual(calls, []);
  notify('first'); notify('second');
  await tick();
  assert.deepEqual(shown, ['first']);
  const container = {};
  access.renderPanel(container, () => shown.push('panel'), {});
  await tick();
  assert.deepEqual(calls, ['notify', 'files', 'clipboard']);
  assert.deepEqual(shown, ['first']);
  assert.match(container.textContent, /剪贴板/);
  assert.equal(access.api.status('clipboard'), 'denied');
  access.close();
  assert.equal(await access.api.request('notify'), false);
});

test('a second explicit user action can re-request after dismissing, never after a refusal', async () => {
  for (const [id, version, name] of [['baisheng', '0.1.15', 'files'], ['gaizhu', '0.2.22', 'clipboard'], ['recharge', '0.1.19', 'spend']]) {
    const data = new Map(), prompts = [];
    const settings = new Settings({ getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) });
    const pkg = { manifest: { id, version }, sha256: 'a'.repeat(64) };
    writeNativePermission(pkg, settings, name, 'ask');
    const access = nativeAccess(pkg, { settings, current: () => true,
      ui: { requestPluginPermission: req => prompts.push(req.name) === 1 ? 'dismiss' : 'deny' } });
    assert.equal(access.blocked(), undefined);
    assert.equal(access.renderPanel({}, () => 'open', {}), 'open');
    assert.deepEqual(prompts, []);
    for (let i = 0; i < 3; i++) assert.equal(await access.api.request(name), false);
    assert.deepEqual(prompts, [name, name]);
    assert.equal(access.api.status(name), 'denied');
  }
});

test('recharge checks consumption at checkout only for the revision that implements it', async () => {
  const pkg = { manifest: { id: 'recharge', version: '0.1.19' }, sha256: 'a'.repeat(64) };
  const settings = new Settings({ getItem: key => key.endsWith(nativeKey(pkg)) ? '{"spend":"deny"}' : null });
  const run = version => nativeAccess({ ...pkg, manifest: { id: 'recharge', version } }, { settings, current: () => true });
  let count = 0;
  const open = () => { count++; };
  const current = run('0.1.19');
  current.renderPanel({}, open, {});
  assert.equal(count, 1);
  assert.equal(await current.api.request('spend'), false);
  run('0.1.18').renderPanel({}, open, {});
  await tick();
  assert.equal(count, 1);
});
