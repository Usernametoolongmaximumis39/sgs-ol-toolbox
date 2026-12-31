import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { setTimeout as pause } from 'node:timers/promises';
import { PACKAGE_FORMAT, packageDigest } from '../src/core/packages.js';
import { ResourceScope } from '../src/core/resources.js';
import { nativeKey, trustedAutoKey } from '../src/core/native-grants.js';
import { nativePermissionsFor } from '../src/shared/native-permissions.js';

async function recorder(id, version = '1.0.0') {
  const manifest = { id, name: id, version, apiVersion: 1, categories: ['info'] };
  const code = `globalThis.guardLoads.push('${id}');
    return {manifest:${JSON.stringify(manifest)}, activate() { throw Error('not a full session'); },
      recordOnly({window: win, scope}) {
        win.live.set('${id}',scope);
        scope.add(() => win.live.delete('${id}'));
      }}`;
  return { format: PACKAGE_FORMAT, manifest, code, sha256: await packageDigest(manifest, code) };
}
const ledger = await recorder('ledger'), appearances = await recorder('appearances'), previous = await recorder('ledger', '0.9.0');
const digests = { ledger: ledger.sha256, appearances: appearances.sha256 };
const pins = { ledger: [ledger.sha256, previous.sha256], appearances: [appearances.sha256] };
const dataModule = code => ({ shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(code) });

// Substitute only the three build-time inputs, including exact fixture pins.
// Keep verification, classification, authorization, and compilation real.
async function variant(mode) {
  const hooks = registerHooks({
    resolve(spec, context, next) {
      if (context.parentURL?.endsWith('/update-guard.js?' + mode)) {
        if (spec === './distribution.js') return dataModule(`export const MICROCLIENT=${mode === 'desktop'},
          BETA=${mode === 'beta'}, DEVELOPMENT=${mode === 'dev'};`);
        if (spec === './bundled-plugins.js') return dataModule(`export const consolidationDigests=${JSON.stringify(digests)},
          loadBundledPackages=()=>${JSON.stringify(mode === 'lite' ? [] : [ledger, appearances])};`);
        if (spec === './packages.js') return next('./packages.js?recorders', context);
      }
      return next(spec, context);
    },
    load(url, context, next) {
      const result = next(url, context);
      if (!url.endsWith('/packages.js?recorders')) return result;
      return { ...result, source: `const __SGS_TOOLBOX_PACKAGE_PINS__='${btoa(JSON.stringify(pins))}';\n` + result.source };
    },
  });
  try { return (await import('../src/core/update-guard.js?' + mode)).updateGuard; }
  finally { hooks.deregister(); }
}
// Module hooks are process-wide. Finish each import and deregister its
// hooks before loading the next variant, including on Node 22.
const full = await variant('full');
const lite = await variant('lite');
const desktop = await variant('desktop');
const dev = await variant('dev');
const beta = await variant('beta');
const saved = active => ({ id: active.manifest.id, enabled: true, active });
const grants = id => Object.fromEntries(nativePermissionsFor(id).map(key => [key, 'allow']));
const hostEntry = (pkg, permissionStates = {}) => ({ record: saved(pkg), trustedDigest: pkg.sha256, permissionStates });
const snapshot = (...entries) => ({ trustedAutoAllow: true, entries });

function fixture(t, guard = full) {
  const scope = new ResourceScope(), win = new EventTarget();
  const settings = new Map(), records = new Map(), errors = [], live = new Map();
  globalThis.guardLoads = [];
  t.after(() => { scope.dispose(); delete globalThis.guardLoads; });
  const request = result => {
    const req = { result };
    queueMicrotask(() => req.onsuccess());
    return req;
  };
  Object.assign(win, {
    live, location: { origin: 'https://example.test' }, console: { warn: (_, error) => errors.push(error) },
    localStorage: { getItem: key => JSON.stringify(settings.get(key.slice('sgstoolbox:'.length))) },
    indexedDB: { open: () => request({
      transaction: () => ({ objectStore: () => ({ get: id => request(records.get(id)) }) }), close() {},
    }) },
    __SGS_TOOLBOX_SHARED_PLUGINS__: async message => {
      assert.deepEqual(message, { action: 'list' });
      return win.host;
    },
  });
  const start = () => guard(win).record(scope, () => {}, 'upgrade', { target: '2.0.0' });
  const set = (key, value) => {
    settings.set(key, value);
    win.dispatchEvent(Object.assign(new Event('storage'), { key: 'sgstoolbox:' + key }));
  };
  const message = (reloadId, source = win) => win.dispatchEvent(Object.assign(new Event('message'), {
    source, origin: win.location.origin, data: { type: 'sgs-toolbox-shared-plugins-changed', reloadId },
  }));
  return { win, settings, records, errors, live, scope, start, set, message };
}

async function until(predicate) {
  for (let i = 0; i < 200 && !predicate(); i++) await pause(5);
  assert.ok(predicate());
}

test('upgrade guard checks permissions before page code, revokes one collector and closes its children', async t => {
  const f = fixture(t);
  f.settings.set(nativeKey(ledger), { events: 'deny' });
  f.start();
  await until(() => f.live.has('appearances'));
  assert.deepEqual(globalThis.guardLoads, ['appearances']);
  const other = f.live.get('appearances');
  f.set(nativeKey(ledger), { notify: 'deny' }); // recordOnly never receives a notification API
  await until(() => f.live.has('ledger'));
  const first = f.live.get('ledger');
  f.set(nativeKey(ledger), { page: 'ask' });
  assert.ok(first.closed);
  assert.equal(f.live.get('appearances'), other);
  f.set(trustedAutoKey, false);
  assert.ok(other.closed);
  f.set(nativeKey(ledger), grants('ledger'));
  await until(() => f.live.has('ledger'));
  assert.deepEqual([...f.live.keys()], ['ledger']);
  f.scope.dispose();
  f.set(trustedAutoKey, true);
  assert.equal(f.live.size, 0);
  assert.deepEqual(f.errors, []);
});

test('Lite observes disabled and uninstalled records again on return without duplicating observers', async t => {
  const f = fixture(t, lite);
  f.records.set('ledger', saved(ledger));
  f.records.set('appearances', { ...saved(appearances), uninstalled: true });
  f.start();
  await until(() => f.live.has('ledger'));
  f.records.set('ledger', { ...saved(ledger), enabled: false });
  f.records.set('appearances', saved(appearances));
  f.win.dispatchEvent(new Event('pageshow'));
  await until(() => f.live.has('appearances') && !f.live.has('ledger'));
  const other = f.live.get('appearances');
  f.records.set('ledger', saved(ledger));
  f.win.dispatchEvent(new Event('focus'));
  await until(() => f.live.has('ledger'));
  assert.equal(f.live.get('appearances'), other);
  assert.deepEqual(globalThis.guardLoads, ['ledger', 'appearances', 'ledger']);
  assert.deepEqual(f.errors, []);
});

for (const [variant, key] of [[dev, '@dev-line/0.7/ledger'], [beta, '@beta/0.7/ledger']]) {
  test('upgrade guard respects disabled profile ' + key, async t => {
    const f = fixture(t, variant);
    f.records.set(key, { id: key, profile: { ...saved(ledger), enabled: false } });
    f.start();
    await until(() => f.live.has('appearances'));
    assert.deepEqual(globalThis.guardLoads, ['appearances']);
  });
}

test('a bundled collector cannot bypass a denied different installed revision', async t => {
  const f = fixture(t);
  f.records.set('ledger', saved(previous));
  f.settings.set(nativeKey(previous), { storage: 'deny' });
  f.start();
  await until(() => f.live.has('appearances'));
  f.set(nativeKey(previous), {});
  await until(() => f.live.has('ledger'));
  f.set(nativeKey(previous), { storage: 'deny' });
  assert.equal(f.live.has('ledger'), false);
  assert.deepEqual(globalThis.guardLoads, ['appearances', 'ledger']);
  assert.deepEqual(f.errors, []);
});

test('unreadable browser decisions stop the collector instead of restoring automatic grants', async t => {
  const f = fixture(t);
  f.start();
  await until(() => f.live.size === 2);
  const before = globalThis.guardLoads.slice();
  f.win.localStorage.getItem = () => { throw Error('storage unavailable'); };
  f.set(trustedAutoKey, false);
  assert.equal(f.live.size, 0);
  await until(() => f.errors.length === 2);
  assert.ok(f.errors.every(error => error.message === 'storage unavailable'));
  assert.deepEqual(globalThis.guardLoads, before);
});

test('desktop rejects a disabled package and ignores missing or unrelated fallback grants', async t => {
  const f = fixture(t, desktop);
  const current = hostEntry(previous);
  current.fallbackPermissions = { [appearances.sha256]: grants('ledger') };
  const other = hostEntry(appearances);
  f.win.host = snapshot(current, other);
  f.start();
  await until(() => f.live.has('appearances'));
  current.fallbackPermissions = { [ledger.sha256]: grants('ledger') };
  other.record.enabled = false;
  f.message();
  await until(() => f.live.has('ledger'));
  assert.equal(f.live.has('appearances'), false);
  assert.deepEqual(globalThis.guardLoads, ['appearances', 'ledger']);
  current.record.uninstalled = true;
  other.record.enabled = true;
  f.message();
  await until(() => f.live.has('appearances'));
  assert.equal(f.live.has('ledger'), false);
  assert.deepEqual(f.errors, []);
});

test('desktop uses the host digest and exact fallback policy, not browser grants', async t => {
  const f = fixture(t, desktop);
  Object.defineProperty(f.win, 'indexedDB', { get() { throw Error('wrong library'); } });
  const current = hostEntry(previous, grants('ledger'));
  current.fallbackPermissions = { [ledger.sha256]: { storage: 'deny' } };
  const other = hostEntry(appearances, grants('appearances'));
  f.win.host = snapshot(current, other);
  f.settings.set(nativeKey(appearances), { events: 'deny' });
  f.start();
  await until(() => f.live.has('appearances'));
  assert.deepEqual(globalThis.guardLoads, ['appearances']);
  current.fallbackPermissions = { [ledger.sha256]: grants('ledger') };
  f.message('ledger');
  await until(() => f.live.has('ledger'));
  f.message('ledger', {});
  assert.ok(f.live.has('ledger'));
  current.permissionStates = { events: 'deny' };
  f.message('ledger');
  assert.equal(f.live.has('ledger'), false);
  f.win.host = { trustedAutoAllow: false, entries: [hostEntry(ledger), other] };
  f.message();
  assert.equal(f.live.size, 0);
  await until(() => f.live.has('appearances'));
  assert.deepEqual([...f.live.keys()], ['appearances']);
  assert.deepEqual(f.errors, []);
});

test('desktop ignores stale host replies and closes pending checks when the guard is disposed', async t => {
  const f = fixture(t, desktop), first = Promise.withResolvers(), last = Promise.withResolvers();
  f.win.host = first.promise;
  f.start();
  await new Promise(setImmediate);
  f.win.host = snapshot({ ...hostEntry(ledger), trustedDigest: previous.sha256 }, hostEntry(appearances));
  f.message();
  await until(() => f.live.has('appearances'));
  first.resolve(snapshot(hostEntry(ledger)));
  f.win.host = last.promise;
  f.message();
  await new Promise(setImmediate);
  f.scope.dispose();
  last.resolve(snapshot(hostEntry(ledger)));
  await pause(20);
  assert.deepEqual(globalThis.guardLoads, ['appearances']);
  assert.equal(f.live.size, 0);
  assert.deepEqual(f.errors, []);
});
