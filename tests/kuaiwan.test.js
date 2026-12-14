import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { bundleCore, userscriptHeader } from '../tools/distribution-build.mjs';
import { kuaiwanPage, kuaiwanParent, installKuaiwanBar, connectKuaiwanGame, notifyKuaiwanRemastered } from '../src/core/kuaiwan.js';
import { ResourceScope } from '../src/core/resources.js';
import { isKuaiwanGame } from '../src/core/official-entry-page.js';
import { installRefreshReentry } from '../src/core/refresh-reentry.js';
import { createStartupDiagnostics } from '../src/core/startup-diagnostics.js';

const entry = 'https://www.kuaiwan.com/game/main/8268000/';
const server = 'https://www.kuaiwan.com/game/server/8268000/';
const start = 'http://kuaiwan.com/start/game.html?channel=&game_id=8268000&server_id=1';
const game = 'https://web.sanguosha.com';
const classic = game + '/220/h5_2/index_220036.php';
const signed = classic + '?account=test-only&client=220036&cmFlag=0&nkey=test&server=1100&token=private-test';
const frame = 'http://kuaiwan.com/gameapi/page/start/?m_id=8268000&s_id=1';
const markup = '<div id="top_toolbar"><div class="now_sever"><span>快玩一区</span></div></div>' +
  '<iframe id="id_auth_iframe"></iframe><iframe name="mainFrame" id="mainFrame"></iframe>';
const button = '#sgs-toolbox-kuaiwan';
const owner = Symbol.for('sgs.ol.toolbox.core');
function route(url) {
  const win = { location: new URL(url) };
  win.self = win.top = win;
  return win;
}
function fixture(t, html = markup, url = start) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  t.after(() => dom.window.close());
  return dom.window;
}

test('Kuaiwan only handles the SGS portal, its game id and its own main frame', () => {
  for (const edition of ['full', 'lite']) {
    const header = userscriptHeader({ edition, version: 'test', toolboxSvg: '' });
    assert.ok(header.includes('*://www.kuaiwan.com/game/main/8268000/*'));
    assert.ok(header.includes('*://kuaiwan.com/start/game.html?*game_id=8268000*'));
    assert.ok(header.includes('*://www.kuaiwan.com/game/server/8268000/*'));
    assert.ok(header.includes('*://kuaiwan.com/game/server/8268000/*'));
    assert.ok(header.includes('https://web.sanguosha.com/*'));
    assert.doesNotMatch(header, /gameapi|token=|account=/);
    assert.doesNotMatch(header, /@noframes|@match\s+\*:\/\/\*\.kuaiwan|@connect\s+.*kuaiwan/);
  }
  assert.equal(kuaiwanPage(route(entry)), 'portal');
  assert.equal(kuaiwanPage(route(server)), 'portal');
  assert.equal(kuaiwanPage(route(server.replace('www.', ''))), 'portal');
  assert.equal(kuaiwanPage(route(server.replace('8268000', '8268001'))), 'skip');
  assert.equal(kuaiwanPage(route(start)), 'launcher');
  assert.equal(kuaiwanPage(route('https://kuaiwan.com/start/game.html?server_id=2&game_id=8268000')), 'launcher');
  for (const url of [start + '&game_id=1', start.replace('8268000', '82680001'),
    start.replace('game_id', 'other_game_id'), entry.replace('8268000', '1111'), frame]) {
    assert.equal(kuaiwanPage(route(url)), 'skip');
  }
  for (const host of ['kuaiwan.com.example.org', 'pay.kuaiwan.com', 'user.kuaiwan.com', 'example.org']) {
    assert.equal(kuaiwanPage(route(start.replace('kuaiwan.com', host))), null);
  }
  const child = { ...route(frame), top: {}, frameElement: { id: 'mainFrame' }, parent: route(start) };
  assert.equal(kuaiwanPage(child), 'skip');
  assert.equal(kuaiwanPage({ ...child, frameElement: { id: 'id_auth_iframe' } }), 'skip');
  assert.equal(kuaiwanPage({ ...child, parent: route(start.replace('8268000', '9')) }), 'skip');
  assert.equal(kuaiwanPage({ ...child, get frameElement() { throw Error('denied'); } }), 'skip');
});

test('toolbar only talks to a ready game under mainFrame, with exact origins and no login fields', t => {
  const host = fixture(t);
  const doc = host.document, main = doc.querySelector('#mainFrame').contentWindow;
  const auth = doc.querySelector('#id_auth_iframe').contentWindow;
  installKuaiwanBar(host, 'launcher');
  installKuaiwanBar(host, 'launcher');
  assert.equal(doc.querySelectorAll(button).length, 1);
  const control = doc.querySelector(button);
  assert.equal(control.disabled, true);
  const signal = (data, source, origin) => host.dispatchEvent(new host.MessageEvent('message', { data, source, origin }));
  const events = [];
  const child = new EventTarget();
  child.top = { postMessage(data, origin) { events.push([data, origin]); } };
  child.self = child;
  child.location = new URL(signed);
  child.document = { referrer: start };
  const scope = new ResourceScope();
  let expanded = 0;
  const readyToShow = connectKuaiwanGame(child, scope, () => expanded++);
  assert.deepEqual(events, []);
  readyToShow();
  assert.deepEqual(events, [['sgs-toolbox:kuaiwan:ready', 'http://kuaiwan.com']]);
  const [ready] = events[0];
  signal(ready, auth, game);
  signal(ready, main, game + '.example.org');
  signal(ready, main, host.location.origin);
  assert.ok(control.disabled);
  notifyKuaiwanRemastered(child);
  signal(events.at(-1)[0], main, game);
  assert.equal(control.textContent, '请切换经典版');
  assert.ok(control.disabled);
  signal(ready, main, game);
  const calls = [];
  main.postMessage = (...args) => calls.push(args);
  control.click();
  assert.deepEqual(calls, [['sgs-toolbox:kuaiwan:expand', game]]);
  const send = (source, origin) => child.dispatchEvent(Object.assign(new Event('message'), { data: calls[0][0], origin, source }));
  send({}, 'http://kuaiwan.com');
  send(child.top, 'http://user.kuaiwan.com');
  assert.equal(expanded, 0);
  send(child.top, 'http://kuaiwan.com');
  assert.equal(expanded, 1);
  scope.dispose();
  send(child.top, 'http://kuaiwan.com');
  assert.equal(expanded, 1);
  signal(events.at(-1)[0], main, game);
  assert.ok(control.disabled);
  assert.doesNotMatch(JSON.stringify(events), /private-test|game_id|token|8268000/);
});

test('nested games use the top origin without reading cross-origin documents', t => {
  const win = fixture(t);
  const main = win.document.querySelector('#mainFrame').contentWindow;
  const inner = main.document.createElement('iframe');
  main.document.body.append(inner);
  const child = { self: {}, top: { get location() { throw Error('cross origin'); } },
    location: { ancestorOrigins: [game, 'http://kuaiwan.com'] } };
  assert.equal(kuaiwanParent(child), 'http://kuaiwan.com');
  assert.equal(kuaiwanParent({ ...child, location: {}, document: { referrer: '' } }), undefined);
  assert.equal(kuaiwanParent({ ...child, location: { ancestorOrigins: ['https://kuaiwan.com.example.org'] } }), undefined);
  installKuaiwanBar(win, 'launcher');
  win.dispatchEvent(new win.MessageEvent('message', {
    data: 'sgs-toolbox:kuaiwan:ready', source: inner.contentWindow, origin: game,
  }));
  assert.equal(win.document.querySelector(button).disabled, false);
});

test('built browser script preserves native login, starts no core on wrappers and ignores other games', async t => {
  const { code } = await bundleCore({ root: resolve(import.meta.dirname, '..'), edition: 'lite', packages: [] });
  for (const url of [entry, server, start, frame, start.replace('8268000', '82680001')]) {
    const win = fixture(t, '<div class="server-current"></div><button id="startBtn">开始游戏</button>' + markup, url);
    let clicked = 0;
    const original = win.document.querySelector('#startBtn');
    original.onclick = () => clicked++;
    win.GM_xmlhttpRequest = () => assert.fail('no privileged requests on partner pages');
    win.eval(code);
    win.eval(code);
    win.document.dispatchEvent(new win.Event('DOMContentLoaded'));
    assert.equal(win.document.querySelectorAll(button).length, [entry, server, start].includes(url) ? 1 : 0);
    assert.equal(win[owner], undefined);
    assert.equal(win.location.href, url);
    assert.equal(win.document.querySelector('#id_auth_iframe').getAttribute('src'), null);
    original.click();
    assert.equal(clicked, 1);
  }
});

test('built Classic iframe connects once after the stage is ready and the launcher can expand the panel', async t => {
  const { code } = await bundleCore({ root: resolve(import.meta.dirname, '..'), edition: 'lite', packages: [] });
  const dom = new JSDOM('', { runScripts: 'outside-only', pretendToBeVisual: true, referrer: start,
    url: signed });
  const win = dom.window, events = [];
  t.after(() => { win[owner]?.dispose(); win.close(); });
  let report;
  const reported = new Promise(resolve => { report = resolve; });
  const top = { postMessage(...args) { events.push(args); report(); } };
  dom.reconfigure({ windowTop: top });
  Object.assign(win, { TextDecoder, TextEncoder, structuredClone, fetch: async () => { throw Error('offline'); } });
  win.eval(code);
  win.eval(code);
  const api = await win[owner].ready;
  assert.equal(api.shell.host.style.display, 'none');
  assert.match(win.sgsToolboxStartupCode(), /快玩服/);
  assert.doesNotMatch(win.sgsToolboxStartupCode(), /private-test|test-only|game_id|token|account|nkey|8268000/);
  assert.deepEqual(events, []);
  win.Laya = { stage: {} };
  const limit = setTimeout(() => report(), 4000);
  await reported;
  clearTimeout(limit);
  assert.deepEqual(events, [['sgs-toolbox:kuaiwan:ready', 'http://kuaiwan.com']]);
  assert.equal(api.shell.host.style.display, '');
  api.shell.shadow.querySelector('[data-collapse]').click();
  assert.ok(api.shell.host.hasAttribute('data-collapsed'));
  win.dispatchEvent(new win.MessageEvent('message', {
    data: 'sgs-toolbox:kuaiwan:expand', source: top, origin: 'http://kuaiwan.com',
  }));
  assert.equal(api.shell.host.hasAttribute('data-collapsed'), false);
  assert.equal(win.location.hostname, 'web.sanguosha.com');
});

test('220036 is recognized by path without touching credentials, reload or official storage', () => {
  for (const url of [signed, classic]) for (const embedded of [false, true]) {
    const scope = new ResourceScope(), win = new EventTarget();
    win.self = win;
    win.top = embedded ? {} : win;
    const { hostname, pathname } = new URL(url);
    let touches = 0;
    win.location = { hostname, pathname, get search() { touches++; return ''; }, replace() { touches++; } };
    win.performance = { now: () => 0, getEntriesByType: () => [{ type: 'reload' }] };
    Object.defineProperty(win, 'sessionStorage', { get() { touches++; return {}; } });
    assert.equal(isKuaiwanGame(win), true);
    const startup = createStartupDiagnostics(win, scope, 'test');
    assert.match(startup.snapshot().code, embedded ? /快玩服（嵌入游戏页）/ : /快玩服（独立游戏页）/);
    assert.equal(installRefreshReentry(win, startup.trace, scope), false);
    assert.equal(touches, 0);
    scope.dispose();
  }
  for (const url of [classic + '/other', classic.replace('220036', '110074') + '?client=220036',
    classic.replace('web.sanguosha.com', 'example.org')]) assert.equal(isKuaiwanGame(route(url)), false);
});

test('launcher discovers the redirected game even without a referrer, with no wildcard target', t => {
  const outer = fixture(t, markup.replace('name="mainFrame"', 'src="' + frame + '" name="mainFrame"'));
  const iframe = outer.document.getElementById('mainFrame');
  const child = new EventTarget(), scope = new ResourceScope();
  t.after(() => scope.dispose());
  child.self = child;
  child.location = new URL(signed);
  child.document = { referrer: '' };
  const reports = [];
  child.top = { postMessage(data, origin) {
    assert.equal(origin, outer.location.origin);
    reports.push(data);
    outer.dispatchEvent(new outer.MessageEvent('message', { data, source: iframe.contentWindow, origin: game }));
  } };
  const send = (data, source, origin) => child.dispatchEvent(Object.assign(new Event('message'), { data, source, origin }));
  iframe.contentWindow.postMessage = (data, origin) => {
    assert.equal(origin, game);
    send(data, child.top, outer.location.origin);
  };
  installKuaiwanBar(outer, 'launcher');
  let clicks = 0;
  const show = connectKuaiwanGame(child, scope, () => clicks++);
  show();
  send('sgs-toolbox:kuaiwan:probe', {}, outer.location.origin);
  send('sgs-toolbox:kuaiwan:probe', child.top, 'https://example.org');
  assert.deepEqual(reports, []);
  iframe.dispatchEvent(new outer.Event('load'));
  assert.deepEqual(reports, ['sgs-toolbox:kuaiwan:ready']);
  outer.document.querySelector(button).click();
  assert.equal(clicks, 1);
  const other = { ...child, location: new URL(classic.replace('220036', '110074')) };
  assert.equal(connectKuaiwanGame(other, scope, () => clicks++), undefined);
});
