import test from 'node:test';
import assert from 'node:assert/strict';
import { officialEntryPage } from '../src/core/official-entry-page.js';
import { installRefreshReentry } from '../src/core/refresh-reentry.js';
import { ResourceScope } from '../src/core/resources.js';
import { createStartupDiagnostics } from '../src/core/startup-diagnostics.js';

const handoff = 'sgstoolbox:dev:startup-handoff:v1';
function fixture(path = '/220/h5_2/index_120116.php', type = 'navigate') {
  const scope = new ResourceScope();
  const storage = new Map([[handoff, JSON.stringify({ step: 'P22', at: Date.now() })]]);
  const accesses = [];
  const win = new EventTarget();
  win.self = win;
  win.top = { get location() { throw Error('cross origin'); } };
  win.location = new URL(path + '?client=120116&token=private-test', 'https://web.sanguosha.com');
  win.performance = { now: () => 1200, getEntriesByType: () => [{ type }] };
  win.sessionStorage = {
    getItem(key) { accesses.push(key); return storage.get(key); },
    setItem(key, value) { accesses.push(key); storage.set(key, value); },
    removeItem(key) { accesses.push(key); storage.delete(key); },
  };
  return { win, scope, accesses, storage };
}

test('embedded Classic startup reports login stages without exposing identity or using the official handoff', () => {
  const { win, scope, accesses } = fixture();
  win.crypto = {};
  const diagnostics = createStartupDiagnostics(win, scope, 'test');
  assert.equal(officialEntryPage(win), null);
  diagnostics.trace('P21');
  assert.match(win.sgsToolboxStartupCode(), /G10.*入口 嵌入游戏页 \(navigate\).*原生摘要不可用/);
  diagnostics.observeGame(true, { SceneName: 'LoginScene' }, true);
  diagnostics.observeDispatch('ClientLoginRep', 'returned', { Protocol: { Result: 1, UserID: 12345678 } });
  win.dispatchEvent(Object.assign(new Event('error'), {
    error: new TypeError('private-test'), filename: win.location.href, lineno: 1, colno: 20,
  }));
  const code = win.sgsToolboxStartupCode();
  assert.match(code, /G42.*登录结果 成功.*TypeError／页面内脚本 1:20/);
  assert.doesNotMatch(code, /https:|sanguosha|private-test|120116|12345678/);
  assert.equal(diagnostics.observeGame(true, { SceneName: 'HallScene' }, true), true);
  assert.match(win.sgsToolboxStartupCode(), /G50/);
  assert.deepEqual(accesses, []);
  scope.dispose();
  assert.equal(win.sgsToolboxStartupCode, undefined);
});

test('embedded Classic reload leaves channel navigation and session storage alone', () => {
  const { win, scope, accesses } = fixture('/220/h5_2/index.php', 'reload');
  win.location.search = '';
  win.localStorage = { getItem: () => null };
  win.location.replace = url => { win.redirect = url; };
  win.crypto = { subtle: { digest() {} } };
  const diagnostics = createStartupDiagnostics(win, scope, 'test');
  assert.equal(installRefreshReentry(win, diagnostics.trace, scope), false);
  assert.equal(win.redirect, undefined);
  assert.match(diagnostics.snapshot().code, /入口 嵌入游戏页 \(reload\)/);
  assert.doesNotMatch(diagnostics.snapshot().code, /原生摘要不可用/);
  assert.deepEqual(accesses, []);
  scope.dispose();
});

test('embedded portals, unrelated hosts and non-Classic pages do not install startup diagnostics', () => {
  for (const path of ['/login/air/client/h5/index', '/login/index.html', '/220/miniGame/index.php',
    '/220/h5_2/index.php/extra', 'https://example.org/220/h5_2/index.php']) {
    const { win, scope, accesses } = fixture(path);
    assert.equal(createStartupDiagnostics(win, scope, 'test'), null);
    assert.equal(win.sgsToolboxStartupCode, undefined);
    assert.deepEqual(accesses, []);
    scope.dispose();
  }
});

test('top-level Classic still consumes the official startup handoff', () => {
  const { win, scope, storage } = fixture('/220/h5_2/index_110074.php');
  win.top = win;
  win.location.search = '';
  assert.equal(officialEntryPage(win), 'game');
  const diagnostics = createStartupDiagnostics(win, scope, 'test');
  assert.match(diagnostics.snapshot().code, /入口 经典版入口重进 \(navigate\)/);
  assert.equal(storage.has(handoff), false);
  scope.dispose();
});
