import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { PluginManager } from '../src/core/plugins.js';
import { createFixturePins } from './helpers/plugin-pins.js';
import { SessionJournal } from '../src/core/session.js';
import { Settings } from '../src/core/storage.js';
import { ResourceScope } from '../src/core/resources.js';
import { packageDigest, PACKAGE_FORMAT } from '../src/core/packages.js';
import { updateInstalledPlugins } from '../src/market/bulk-updates.js';
import { watchUpdateActivity } from '../src/ui/update-activity.js';

const manifest = (id, dependencies = [], version = '1.0.0') => ({
  id, name: id, version, apiVersion: 1, categories: ['game'], dependencies, minCoreVersion: '0.6.121',
});
const upgrade = entry => ({ ...entry, version: '2.0.0' });
const asInstalled = item => ({ ...item, active: true, enabled: true });
const noop = () => {};

const { nativePins, pin } = createFixturePins();
async function pkg(manifest) {
  const code = 'return {manifest:' + JSON.stringify(manifest) + ',activate(){}};';
  return pin({ manifest, code, format: PACKAGE_FORMAT, sha256: await packageDigest(manifest, code) });
}

function mockMarket(entries, updates) {
  const installed = entries.map(asInstalled), downloads = [], installs = [], progress = [];
  const manager = {
    list: () => installed,
    async install(item) {
      installs.push(item.id);
      installed.find(row => row.id === item.id).version = item.version;
    }
  };
  const run = options => updateInstalledPlugins({
    startup: true, manager, catalog: updates.map(upgrade), checkCurrent: noop,
    client: { async getPackage(item) { downloads.push(item.id); return item; } },
    onProgress: index => progress.push(index), ...options,
  });
  return { installed, downloads, installs, progress, run };
}

test('startup retries held prerequisite branches once without blocking unrelated updates', async () => {
  const base = manifest('base'), bridge = manifest('bridge', ['base']);
  const child = manifest('child', ['bridge']), other = manifest('other'), third = manifest('third');
  const m = mockMarket([child, bridge, base, other, third], [child, base, other, third]);
  let editing = 'child', waits = 0;
  const result = await m.run({ activity: {
    busy: ids => ids.has(editing),
    async wait() {
      assert(++waits <= 2);
      assert.deepEqual(m.installs, ['other', 'third']);
      assert.deepEqual(m.downloads, ['base', 'other', 'third']);
      if (waits === 2) editing = '';
    },
  } });
  assert.deepEqual(result, { updated: 4, failures: [] });
  assert.deepEqual(m.progress, [1, 2, 3, 4]);
  assert.deepEqual(m.installs, ['other', 'third', 'base', 'child']);
  assert.deepEqual(m.downloads, ['base', 'other', 'third', 'child']);
});

test('a grouped tab can replace its host panel, and two edited plugins can finish in either order', async () => {
  const host = manifest('host'), child = manifest('child', ['host']), other = manifest('other');
  const m = mockMarket([host, child, other], [child, other]);
  const editing = new Set(['host', 'other']);
  const result = await m.run({ activity: {
    busy: ids => [...editing].some(id => ids.has(id)),
    async wait() {
      assert(editing.size);
      assert.deepEqual(m.installs, editing.size === 2 ? [] : ['other']);
      editing.delete(editing.has('other') ? 'other' : 'host');
    },
  } });
  assert.deepEqual(result, { updated: 2, failures: [] });
  assert.deepEqual(m.installs, ['other', 'child']);
  assert.deepEqual(m.downloads, ['child', 'other']);
});

test('startup rechecks rollback, removal, changed version, market and installation after waiting', async () => {
  for (const action of ['rollback', 'remove', 'replace', 'manual', 'market']) {
    const base = manifest('base'), m = mockMarket([base], [base]);
    let waiting = true;
    const run = m.run({
      checkCurrent() { if (!waiting && action === 'market') throw Error('market changed'); },
      activity: {
        busy: () => waiting,
        async wait() {
          assert(waiting);
          waiting = false;
          if (action === 'rollback') m.installed[0].rolledBack = true;
          if (action === 'remove') m.installed.pop();
          if (action === 'replace') m.installed[0].version = '1.1.0';
          if (action === 'manual') m.installed[0].version = '2.0.0';
        }
      }
    });
    if (action === 'market') await assert.rejects(run, /market changed/);
    else {
      const result = await run;
      assert.equal(result.updated, 0, action);
      assert.equal(result.failures.length, action === 'replace' ? 1 : 0, action);
    }
    assert.deepEqual(m.downloads, ['base']);
    assert.deepEqual(m.installs, [], action);
  }
});

test('manual bulk update never consults the startup interaction guard', async () => {
  const base = manifest('base'), m = mockMarket([base], [base]);
  const result = await m.run({ startup: false, activity: { busy: assert.fail, wait: assert.fail } });
  assert.deepEqual(result, { updated: 1, failures: [] });
  assert.deepEqual(m.installs, ['base']);
});

test('a deferred prerequisite that eventually fails stops only its own branch', async () => {
  const base = manifest('base'), child = manifest('child', ['base']), other = manifest('other');
  const m = mockMarket([child, base, other], [child, base, other]);
  let held = true;
  const result = await m.run({
    manager: {
      list: () => m.installed,
      async install(item) {
        if (item.id === 'base') throw Error('failed after release');
        m.installs.push(item.id);
      },
    },
    activity: { busy: ids => held && ids.has('base'), async wait() { held = false; } },
  });
  assert.equal(result.updated, 1);
  assert.deepEqual(result.failures.map(row => row.entry.id), ['child', 'base']);
  assert.deepEqual(m.downloads, ['base', 'other']);
  assert.deepEqual(m.installs, ['other']);
});

test('interaction that begins during replay preserves the old slot and every dependent without locking the manager', async t => {
  const writes = [], base = manifest('base'), other = manifest('other'), child = manifest('child', ['base']);
  const store = { async list() { return []; }, async put(record) { writes.push(record.id); } };
  const manager = new PluginManager({ nativePins, settings: new Settings({ getItem: () => null }), store, journal: new SessionJournal(), context: { ui: {} } });
  t.after(() => manager.dispose());
  const stopped = [];
  for (const item of [base, child, other]) manager.registerBuiltin({ manifest: item, activate() { return () => stopped.push(item.id); } });
  await manager.init();
  const old = manager.slots.get('base'), dependent = manager.slots.get('child');
  assert(old.active && dependent.active);
  const original = manager.catchUp;
  let held = false, triggered = false, downloads = 0;
  manager.catchUp = async function (slot) {
    await original.call(this, slot);
    if (slot.module.manifest.id === 'base' && !triggered) held = triggered = true;
  };
  const result = await updateInstalledPlugins({
    manager, startup: true, catalog: [upgrade(base)], checkCurrent: noop, onProgress: noop,
    client: { getPackage(item) { downloads++; return pkg(item); } },
    activity: {
      busy: ids => held && ids.has('child'),
      async wait() {
        assert.equal(manager.slots.get('base'), old);
        assert.equal(manager.slots.get('child'), dependent);
        assert(old.active && dependent.active);
        assert(!old.maintenance && !dependent.maintenance);
        assert.deepEqual(writes, []);
        assert.deepEqual(stopped, []);
        await manager.disable('other');
        held = false;
      }
    }
  });
  assert(triggered);
  assert.equal(downloads, 1);
  assert.deepEqual(result, { updated: 1, failures: [] });
  assert.deepEqual(writes, ['other', 'base']);
  assert.deepEqual(stopped, ['other', 'child', 'base']);
  assert(manager.slots.get('child').active);
  assert.equal(manager.slots.get('base').record.previous.builtin, true);
});

function activityHarness(t) {
  const dom = new JSDOM('<!doctype html><div data-sgs-toolbox="core"></div><button id="outside"></button>');
  const { document: doc } = dom.window;
  const host = doc.querySelector('[data-sgs-toolbox]');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<section data-plugin-group="base"><details><summary>设置</summary><input type="number"></details><button>操作</button></section>';
  const scope = new ResourceScope(), activity = watchUpdateActivity(doc, scope);
  t.after(() => { scope.dispose(); dom.window.close(); });
  let time = 0;
  dom.window.performance.now = () => time;
  function emit(node, event, properties) {
    const e = new dom.window.Event(event, { bubbles: true, composed: true });
    Object.assign(e, properties);
    node.dispatchEvent(e);
  }
  return {
    busy: (key = 'base') => activity.busy(new Set([key])),
    tick: () => time += 1000, activity, scope, shadow, emit,
    outside: doc.getElementById('outside'), win: dom.window,
  };
}

test('mouse, touch and keyboard holds end independently, including cancellation and a blurred window', t => {
  const { shadow, busy, tick, emit, outside, win } = activityHarness(t);
  const button = shadow.querySelector('button');
  emit(button, 'pointerdown', { pointerId: 1 });
  emit(button, 'pointerdown', { pointerId: 2 });
  emit(button, 'keydown', { code: 'Space', key: ' ' });
  tick();
  assert(busy());
  assert(!busy('unrelated'));
  emit(outside, 'pointercancel', { pointerId: 1 });
  emit(outside, 'keyup', { code: 'Space', key: ' ' });
  tick();
  assert(busy());
  emit(outside, 'pointerup', { pointerId: 2 });
  assert(busy());
  tick();
  assert(!busy());
  emit(button, 'pointerdown', { pointerId: 3 });
  emit(win, 'blur');
  tick();
  assert(!busy());
});

test('closing the startup scope cancels outstanding waits and releases installed listeners', async t => {
  const { shadow, activity, tick, busy, scope, emit } = activityHarness(t);
  emit(shadow.querySelector('button'), 'pointerdown', { pointerId: 1 });
  const settled = activity.wait();
  scope.dispose();
  await settled;
  emit(shadow.querySelector('button'), 'pointerdown', { pointerId: 2 });
  tick();
  assert(!busy());
  await activity.wait();
});

test('pending field edits never require reading, writing or committing the field value', t => {
  const { shadow, busy, tick, emit, outside } = activityHarness(t);
  const input = shadow.querySelector('input'), summary = shadow.querySelector('summary');
  const details = shadow.querySelector('details');
  details.open = true;
  details.getClientRects = () => [true];
  emit(summary, 'click');
  tick();
  assert(busy());
  Object.defineProperty(input, 'value', { get: assert.fail, set: assert.fail });
  let changes = 0;
  input.addEventListener('change', () => changes++);
  input.focus();
  emit(input, 'input');
  tick();
  assert(busy());
  assert(!busy('other'));
  input.remove();
  outside.focus();
  tick();
  assert(!busy());
  assert.equal(changes, 0);
});

test('focus can leave an expanded control within the same shadow root without a new pointer gesture', t => {
  const { shadow, busy, tick, emit } = activityHarness(t);
  const details = shadow.querySelector('details'), summary = shadow.querySelector('summary');
  details.open = true;
  details.getClientRects = () => [true];
  summary.focus();
  emit(summary, 'click');
  tick();
  assert(busy());
  shadow.querySelector('button').focus();
  tick();
  assert(!busy());
});

test('a nested shadow editor in a floating panel does not block unrelated plugins or the game', t => {
  const { win, busy, tick, outside } = activityHarness(t);
  const floating = win.document.createElement('aside');
  floating.dataset.sgsToolbox = 'floating-addon';
  floating.dataset.floatId = 'addon';
  win.document.body.append(floating);
  const panel = win.document.createElement('section');
  floating.attachShadow({ mode: 'open' }).append(panel);
  const input = win.document.createElement('textarea');
  panel.attachShadow({ mode: 'open' }).append(input);
  input.focus();
  tick();
  assert(busy('addon'));
  assert(!busy('base'));
  outside.focus();
  tick();
  assert(!busy('addon'));
});

test('only an already visible, open ledger disclosure is restored on its current account', async t => {
  const { win, scope, shadow, emit } = activityHarness(t);
  const doc = win.document;
  const content = doc.createElement('main');
  shadow.append(content);
  let account = 88001;
  const activity = watchUpdateActivity(doc, scope, { content, getAccount: () => ({ id: account }) });
  const ledger = (open, visible = true) => {
    content.innerHTML = '<section data-panel-id="ledger:main"><div class="sgs-ledger"><details class="alert-settings"><summary>预警</summary><input></details><details class="other"><summary>其他</summary></details></div></section>';
    const details = content.querySelector('.alert-settings');
    details.open = open;
    details.getClientRects = () => visible ? [true] : [];
    return details;
  };
  for (const state of ['same', 'other-plugin', 'hidden', 'closed', 'logged-out', 'switched', 'intervening-click', 'different-page', 'stopped']) {
    account = state === 'logged-out' ? 0 : 88001;
    const before = ledger(state !== 'closed', state !== 'hidden');
    before.querySelector('input').value = 'discard';
    const finish = activity.preserve(state === 'other-plugin' ? 'other' : 'ledger');
    if (state === 'switched') account = 88002;
    if (state === 'intervening-click') emit(before, 'click');
    if (state === 'stopped') finish?.();
    const after = ledger(false, state !== 'different-page');
    let toggled = false, committed = false;
    after.addEventListener('toggle', () => { toggled = true; });
    after.addEventListener('change', () => { committed = true; });
    await new Promise(resolve => win.setTimeout(resolve, 10));
    assert.equal(after.open, state === 'same', state);
    assert.equal(content.querySelector('.other').open, false);
    assert.equal(after.querySelector('input').value, '');
    assert.equal(toggled, false);
    assert.equal(committed, false);
    if (state === 'same') {
      after.open = false;
      await new Promise(resolve => win.setTimeout(resolve, 10));
      assert.equal(toggled, true, 'a later manual close must not be muted');
    }
    finish?.();
  }
});
