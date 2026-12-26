import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';

const host = readFileSync('microclient/host.cjs', 'utf8');
const accountsHost = readFileSync('microclient/accounts-host.cjs', 'utf8');
function desktop(accounts, overrides = {}) {
  const source = host.slice(host.indexOf('async function handleDesktopTools('),
    host.indexOf("ipcMain.handle('sgs-toolbox:channel-shell:v1'"));
  return runInNewContext(source + '\nhandleDesktopTools', { accounts, pluginClients: new Set(), ...overrides });
}
const plugins = { action: 'desktop:plugins', operation: 'snapshot', poll: true };
const guest = { action: 'desktop:guest', operation: 'snapshot', poll: true };

test('desktop snapshot skips script reads, but operations still validate the latest installed core', async () => {
  let reads = 0;
  const versions = [];
  const handle = desktop(null, {
    loadUpdate: () => ({ current: { source: '1.0.' + ++reads } }),
    scriptIdentity: version => ({ version }),
    sharedPlugins: { desktop(request, version) { versions.push(version); return { state: {} }; } },
  });
  for (let i = 0; i < 5; i++) await handle(null, plugins);
  assert.equal(reads, 0);
  for (const operation of ['install', 'enable', 'rollback', 'restoreBuiltin']) {
    await handle(null, { ...plugins, operation });
  }
  assert.deepEqual(versions.slice(5), ['1.0.1', '1.0.2', '1.0.3', '1.0.4']);
});

test('only visible page and floating shells poll, with their own open tabs and a fresh post-await check', async () => {
  const owners = { a: { id: 'a' }, b: { id: 'b' }, c: { id: 'c', floating: true } };
  let visible = 'a', stores = 0, executions = 0, onExecute;
  const tabs = [{ id: 'a', open: true }, { id: 'b', open: true }, { id: 'c', open: true },
    { id: 'd', open: false, accountId: 'saved' }];
  const globals = {
    tabWindows: { page: shell => owners[shell], visible: () => visible, isFloating: id => owners[id]?.floating },
    tabs: () => ({ current: () => ({ tabs }) }),
    shells: new Set(['root', 'a', 'b', 'c']),
    visibleTab: shell => owners[shell]?.floating ? shell : visible,
    isGameURL: () => true,
    state: { guests: new Map(tabs.map(({ id }) => [id, { contents: {
      getURL: () => 'https://web.sanguosha.com/', isDestroyed: () => false,
      async executeJavaScript() { executions++; onExecute?.(); return { result: { session: id } }; },
    } }])) },
    handle() {},
  };
  const accounts = runInNewContext('(function(){' +
    accountsHost.slice(accountsHost.indexOf('function canManage('), accountsHost.indexOf('async function moveWindow(')) +
    accountsHost.slice(accountsHost.indexOf('function toolsVisible('), accountsHost.lastIndexOf('module.exports')) + ')()', globals);
  const handle = desktop(accounts, { sharedPlugins: { desktop() { stores++; return { state: {} }; } } });
  for (const shell of globals.shells) {
    const snapshot = await handle(shell, guest);
    const market = await handle(shell, plugins);
    if (shell === 'root' || shell === 'b') {
      assert.ok(snapshot.parked && market.parked);
    } else {
      assert.equal(snapshot.state.session, shell);
      assert.deepEqual([...snapshot.openTabIds], [shell]);
    }
  }
  assert.equal(executions, 2);
  assert.equal(stores, 2);
  assert.equal((await handle('c', { ...guest, tabId: 'a' })).state, null);
  assert.equal((await handle('a', { ...guest, tabId: 'c' })).state, null);
  await assert.rejects(handle('b', { ...guest, operation: 'mail-read', tabId: 'a' }), /请求无效/);
  onExecute = () => { visible = 'b'; };
  assert.equal((await handle('a', guest)).parked, true);
  owners.c.floating = false;
  assert.equal((await handle('c', guest)).parked, true);
  assert.equal((await handle('b', guest)).state.session, 'b');
  globals.tabWindows = null;
  assert.deepEqual([...accounts.toolsOpenTabs('root')], ['a', 'b', 'c']);
  onExecute = () => { visible = 'a'; tabs[1].open = false; };
  const stale = await handle('root', guest);
  assert.equal(stale.state, null);
  assert.deepEqual([...stale.openTabIds], ['a', 'c']);
});

test('desktop keeps open drafts across switches and parked or stale results, releases closed forms even when hidden', async t => {
  const { outputFiles } = buildSync({ entryPoints: ['microclient/tools-shell.js'], bundle: true,
    write: false, format: 'iife', target: 'chrome85' });
  const { window } = new JSDOM('<body><div id="sgs-window-core"></div></body>',
    { runScripts: 'outside-only', url: 'http://localhost' });
  t.after(() => window.close());
  // The stock Windows 1.1.6 shell runs Chromium 85 before the game core loads.
  delete window.Object.hasOwn;
  Object.assign(window, { TextDecoder, TextEncoder, Response });
  let sequence = 0;
  const snapshot = (tabId, openTabIds, session = tabId) => ({
    tabId, openTabIds, state: tabId && { session, version: '0.7.77-lite', sequence: ++sequence,
      account: {}, plugins: [], issues: [], bundledIssues: [], builtins: [] },
  });
  let result = snapshot('a', ['a']);
  window.__SGS_TOOLBOX_CHANNEL__ = async request => {
    if (request.action === 'desktop:plugins') return { parked: true };
    if (request.action === 'desktop:guest' && request.operation === 'snapshot' && request.poll) return result;
    throw Error(request.action);
  };
  const step = () => new Promise(resolve => setImmediate(resolve));
  const refresh = next => {
    result = next;
    window.dispatchEvent(new window.CustomEvent('sgs-toolbox-accounts-state'));
    return step();
  };
  window.eval(outputFiles[0].text);
  await step();
  const root = window.document.getElementById('sgs-toolbox-desktop-tools').shadowRoot;
  const toggle = root.querySelector('[data-open=feedback]');
  const form = () => root.querySelector('.content form');
  toggle.click(); await step();
  const first = form();
  first.elements.message.value = 'draft a';
  await refresh(snapshot('b', ['a', 'b']));
  const second = form();
  assert.notEqual(second, first);
  second.elements.message.value = 'draft b';
  await refresh({ parked: true });
  assert.equal(form(), second);
  let resolveStale;
  await refresh(new Promise(resolve => { resolveStale = resolve; }));
  await refresh(snapshot('a', ['a', 'b']));
  resolveStale(snapshot(null, [])); await step();
  assert.equal(form(), first);
  assert.equal(form().elements.message.value, 'draft a');
  await refresh(snapshot('b', ['a', 'b']));
  assert.equal(form().elements.message.value, 'draft b');
  toggle.click();
  await refresh(snapshot('a', ['a']));
  assert.equal(second.isConnected, false);
  toggle.click(); await step();
  await refresh(snapshot('b', ['a', 'b']));
  assert.notEqual(form(), second);
  assert.equal(form().elements.message.value, '');
  await refresh(snapshot('a', ['a'], 'changed'));
  assert.notEqual(form(), first);
  await refresh(snapshot(null, []));
  assert.equal(form(), null);
});
