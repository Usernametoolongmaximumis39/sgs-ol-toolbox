import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import cache from '../microclient/runtime-cache.cjs';
import { buildMicroclientHost, buildMicroclientPreload, buildMicroclientRuntimeHost } from '../tools/build-microclient.mjs';

const root = path.resolve(import.meta.dirname, '..');
const { version: bundledVersion } = JSON.parse(fs.readFileSync(path.join(root, 'microclient/runtime-version.json'), 'utf8'));
const [major, minor, patch] = bundledVersion.split('.').map(Number);
const nextRuntimeVersion = [major, minor, patch + 1].join('.');
const laterRuntimeVersion = [major, minor, patch + 2].join('.');
const [host, preload, runtimeHost] = await Promise.all([
  buildMicroclientHost(root),
  buildMicroclientPreload(root),
  buildMicroclientRuntimeHost(root)
]);
const hostScript = new vm.Script(host.toString('utf8'), { filename: 'payload/host.cjs' });
const preloadScript = new vm.Script(preload.toString('utf8'), { filename: 'payload/preload.cjs' });
const runtimeRequire = createRequire(import.meta.url);
const { FORMAT, hash, files } = cache;
const game = 'https://web.sanguosha.com/220/h5_2/index_110074.php';
const login = 'https://web.sanguosha.com/login/air/client/h5/index';
const partner = 'https://my.4399.com/yxsgs/wd-home';
const pay = 'https://openapi.alipay.com/gateway.do';
const script = (version, edition = 'LITE') => '// 三国杀OL工具箱 · 微端 ' + edition + ' · ' + version + '\nvoid 0;';
const cached = (version, hostSource = 'module.exports = { channelPackageId: Number, context: bootstrap };', preloadSource = 'window.active = true;') => ({
  format: FORMAT, bootstrapApi: 1, version,
  hostSource, hostSha256: hash(hostSource), preloadSource, preloadSha256: hash(preloadSource)
});
const asJSON = value => JSON.parse(JSON.stringify(value));

function fixture(t, { syncHttp, edition = 'FULL' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sgs-runtime-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const addon = path.join(dir, 'app', 'sgs-toolbox');
  fs.mkdirSync(addon, { recursive: true });
  fs.writeFileSync(path.join(addon, 'toolbox.js'), script('0.6.300', edition));
  const updateFile = path.join(dir, 'profile', 'sgs-toolbox-runtime-update.json');
  const bootFile = path.join(dir, 'profile', 'sgs-toolbox-runtime-boot.json');
  const prefsFile = path.join(dir, 'profile', 'sgs-toolbox-core-prefs.json');
  const shellURL = pathToFileURL(path.join(dir, 'app', 'index_wd.html')).href;
  const requests = [];
  const replies = new Map();
  const opened = [];
  const copied = [];
  const https = {
    get(url, receive) {
      requests.push(url);
      const request = new EventEmitter();
      request.destroy = error => { request.emit('error', error); request.emit('close'); };
      queueMicrotask(() => {
        const data = replies.get(new URL(url).pathname.split('/').pop());
        const response = new EventEmitter();
        response.statusCode = data === undefined ? 404 : 200;
        response.headers = {};
        response.resume = () => {};
        receive(response);
        if (data !== undefined) response.emit('data', Buffer.from(data));
        response.emit('end');
        request.emit('close');
      });
      return request;
    }
  };
  const session = { defaultSession: { resolveProxy: async () => 'PROXY fixture:8080' } };
  const net = { request({ url, session: used, useSessionCookies }) {
    assert.equal(used, session.defaultSession); assert.equal(useSessionCookies, false);
    const req = new EventEmitter();
    req.setHeader = () => {};
    req.abort = () => req.emit('close');
    req.end = () => https.get(url, res => req.emit('response', res)).on('error', error => req.emit('error', error));
    return req;
  } };
  function start({ ownsLock = true } = {}) {
    let ready;
    const readiness = new Promise(r => { ready = r; });
    const app = Object.assign(new EventEmitter(), {
      requestSingleInstanceLock: () => ownsLock,
      getPath() {
        assert.ok(ownsLock, 'secondary startup must not read the shared profile');
        return path.dirname(updateFile);
      },
      whenReady: () => readiness,
      exit: code => lifecycle.push(['exit', code]),
      relaunch: () => lifecycle.push('relaunch'),
      quit: () => lifecycle.push('quit')
    });
    const lifecycle = [], handlers = new Map();
    const ipcMain = Object.assign(new EventEmitter(), {
      handle(name, fn) {
        assert(!handlers.has(name), 'duplicate handler: ' + name);
        handlers.set(name, fn);
      },
      removeHandler: name => handlers.delete(name)
    });
    const module = { exports: {} };
    hostScript.runInNewContext({
      __dirname: addon, module, exports: module.exports, process, console, Buffer, URL,
      require(id) {
        if (id === 'electron') return { app, ipcMain, net, session, shell: { openExternal: async url => { opened.push(url); } },
          clipboard: { writeText: text => copied.push(text) } };
        if (id === 'https') return https;
        if (id === 'http' && syncHttp) return syncHttp;
        return runtimeRequire(id);
      }
    });
    let id = 0;
    const events = [];
    function contents(url, type = 'webview', hostWebContents) {
      const wc = Object.assign(new EventEmitter(), {
        id: ++id, hostWebContents, getType: () => type, getURL: () => url, getProcessId: () => 7, isDestroyed: () => false,
        executeJavaScript: async source => {
          if (source.startsWith('window.dispatchEvent(')) vm.runInNewContext(source, {
            window: { dispatchEvent: event => events.push(event) },
            CustomEvent: function (type, options) { Object.assign(this, { type }, options); }
          });
        }
      });
      app.emit('web-contents-created', null, wc);
      wc.emit('did-start-navigation', null, url, false, true, 7, 4);
      wc.emit('did-frame-navigate', null, url, 200, '', true, 7, 4);
      wc.emit('did-finish-load');
      return wc;
    }
    return { app, ready, exports: module.exports, events, lifecycle, contents,
      core: (sender, request) => handlers.get('sgs-toolbox:channel-shell:v1')(sender,
        typeof request === 'string' ? { action: request } : request),
      legacy: (sender, action) => handlers.get('sgs-toolbox:update:v1')(sender, action),
      invoke: (name, sender) => handlers.get(name)(sender),
      sync(name, sender) { ipcMain.emit(name, sender); return sender.returnValue; }
    };
  }
  return { updateFile, bootFile, prefsFile, requests, replies, opened, copied, start, shellURL, save: (entry, prev) => cache.writeCache(updateFile, entry, prev) };
}

test('shell teardown releases only its unattached webviews before Electron loses the embedder', t => {
  const f = fixture(t);
  const boot = f.start();
  const main = boot.contents(f.shellURL, 'window');
  const tab = boot.contents(f.shellURL, 'browserView');
  const popup = boot.contents(pay, 'window');
  const released = [];
  function guest(owner, name) {
    const view = boot.contents('', 'webview', owner);
    view.destroy = () => {
      assert.equal(owner.isDestroyed(), false);
      released.push(name);
      view.emit('destroyed');
    };
    return view;
  }
  guest(main, 'first');
  guest(main, 'second');
  guest(main, 'rejected').emit('destroyed');
  guest(main, 'attached').emit('did-attach');
  guest(tab, 'other tab');
  guest(popup, 'unrelated');
  popup.emit('will-destroy');
  assert.deepEqual(released, []);
  main.emit('will-destroy');
  main.isDestroyed = () => true;
  main.emit('destroyed');
  assert.deepEqual(released, ['first', 'second']);
  tab.emit('will-destroy');
  assert.deepEqual(released, ['first', 'second', 'other tab']);
});

test('a duplicate startup exits before touching the active runtime and wakes the original main window', t => {
  const f = fixture(t);
  f.save(cached(nextRuntimeVersion));
  const first = f.start();
  assert.equal(first.exports.context.activeRuntimeVersion, nextRuntimeVersion);
  const boot = fs.readFileSync(f.bootFile, 'utf8');
  const second = f.start({ ownsLock: false });
  assert.deepEqual(second.lifecycle, [['exit', 0]]);
  assert.equal(second.exports.channelPackageId, undefined);
  assert.equal(fs.readFileSync(f.bootFile, 'utf8'), boot);

  first.app.emit('second-instance');
  const actions = [];
  let minimized = true, visible = true, destroyed = false;
  const mainWindow = {
    isDestroyed: () => destroyed,
    isMinimized: () => minimized,
    isVisible: () => visible,
    restore() { minimized = false; actions.push('restore'); },
    show() { visible = true; actions.push('show'); },
    focus() { actions.push('focus'); }
  };
  first.app.emit('browser-window-created', null, mainWindow);
  first.app.emit('browser-window-created', null, { isDestroyed: () => { throw new Error('auxiliary window'); } });
  first.app.emit('second-instance');
  visible = false;
  first.app.emit('second-instance');
  destroyed = true;
  first.app.emit('second-instance');
  assert.deepEqual(actions, ['restore', 'focus', 'show', 'focus']);
});

test('bootstrap loads an updated host and preload, clears readiness marker, and prefers a matching or newer installer', async t => {
  const f = fixture(t);
  const bundled = f.start();
  const shell = bundled.contents(f.shellURL, 'window');
  const status = await bundled.core({ sender: shell, frameId: 4 }, 'core:status');
  assert.equal(status.runtime.version, bundledVersion);
  assert.equal(status.runtime.source, 'bundled');
  assert.equal(bundled.exports.channelPackageId(3), 3);
  const newer = cached(nextRuntimeVersion);
  f.save(newer);
  const updated = f.start();
  assert.equal(updated.exports.context.activeRuntimeVersion, nextRuntimeVersion);
  assert.equal(updated.exports.context.activePreloadSource, newer.preloadSource);
  assert.equal(updated.exports.context.activeRuntimeSource, 'updated');
  assert.equal(updated.exports.context.runtimeUpdateFile(), f.updateFile);
  assert.equal(JSON.parse(fs.readFileSync(f.bootFile)).failures, 1);
  updated.ready();
  await Promise.resolve();
  assert.equal(JSON.parse(fs.readFileSync(f.bootFile)).failures, 0);

  for (const version of [bundledVersion, '0.0.0']) {
    f.save(cached(version));
    assert.equal(f.start().exports.context, undefined);
  }
});

test('invalid cache entries are ignored and syntactically invalid sources are removed', async t => {
  const f = fixture(t);
  const entry = cached(nextRuntimeVersion);
  for (const corrupt of [
    { ...entry, hostSha256: '0'.repeat(64) }, { ...entry, preloadSource: 'void 1' },
    { ...entry, bootstrapApi: 2 }, { ...entry, version: nextRuntimeVersion + '-beta' },
    cached(nextRuntimeVersion, '// ' + 'a'.repeat(files.host.limit))
  ]) {
    f.save(corrupt);
    assert.equal(f.start().exports.context, undefined);
  }
  for (const corrupt of [cached(laterRuntimeVersion, '!!!'), cached(laterRuntimeVersion, entry.hostSource, 'return )')]) {
    f.save(corrupt);
    const boot = f.start();
    const state = await boot.core({ sender: boot.contents(f.shellURL, 'window'), frameId: 4 }, 'core:status');
    assert.equal(state.runtime.recoveredFrom.version, corrupt.version);
    assert.equal(fs.existsSync(f.updateFile), false);
  }
});

test('partial IPC registration, synchronous exceptions and two unready boots recover safely', async t => {
  const f = fixture(t);
  const throws = cached(laterRuntimeVersion, 'require("electron").ipcMain.handle("sgs-toolbox:channel-shell:v1", () => {}); throw Error("startup sentinel")');
  const prev = cached(nextRuntimeVersion);
  f.save(throws, prev);
  const recovered = f.start();
  assert.equal(recovered.exports.context.activeRuntimeVersion, nextRuntimeVersion);
  assert.equal(recovered.exports.context.recoveredFrom.reason, 'startup sentinel');
  assert.equal(JSON.parse(fs.readFileSync(f.updateFile)).current.version, nextRuntimeVersion);
  recovered.ready();
  await Promise.resolve();

  f.save(throws);
  const fallback = f.start();
  const state = await fallback.core({ sender: fallback.contents(f.shellURL, 'window'), frameId: 4 }, 'core:status');
  assert.equal(state.runtime.recoveredFrom.version, laterRuntimeVersion);
  assert.equal(fs.existsSync(f.updateFile), false);

  f.save(prev);
  for (let attempt = 0; attempt < 2; attempt++) assert.equal(f.start().exports.context.activeRuntimeVersion, nextRuntimeVersion);
  const boot = f.start();
  const status = await boot.core({ sender: boot.contents(f.shellURL, 'window'), frameId: 4 }, 'core:status');
  assert.match(status.runtime.recoveredFrom.reason, /连续两次/);
  assert.equal(fs.existsSync(f.updateFile), false);
});

test('preload and shell IPC are restricted by page, window type, process and frame', async t => {
  const f = fixture(t);
  const boot = f.start();
  const source = (sender, extra = {}) => asJSON(boot.sync('sgs-toolbox:preload:v1', { sender, frameId: 4, ...extra }));
  for (const url of [game, login, partner]) {
    const guest = boot.contents(url);
    assert.equal(source(guest).mode, 'code');
    assert.match(source(guest).source, /__SGS_TOOLBOX_MICRO_PRELOAD__/);
    for (const extra of [{ frameId: 3 }, { processId: 8 }, { senderFrame: { url, parent: {} } }]) {
      assert.deepEqual(source(guest, extra), { mode: 'skip' });
    }
    assert.throws(() => boot.core({ sender: guest, frameId: 4 }, 'core:status'), /仅允许/);
  }
  for (const url of [pay, 'https://third-party.example/', f.shellURL]) assert.deepEqual(source(boot.contents(url)), { mode: 'skip' });
  const shell = boot.contents(f.shellURL, 'window');
  assert.equal((await boot.core({ sender: shell, frameId: 4 }, 'core:status')).script.edition, 'full');
  assert.throws(() => boot.core({ sender: shell, frameId: 3 }, 'core:status'), /仅允许/);
  assert.throws(() => boot.core({ sender: shell, senderFrame: { url: f.shellURL, parent: {} } }, 'core:status'), /仅允许/);
  assert.throws(() => boot.core({ sender: boot.contents(f.shellURL), frameId: 4 }, 'core:status'), /仅允许/);
  assert.throws(() => boot.core({ sender: boot.contents('file:///wrong/index_wd.html', 'window'), frameId: 4 }, 'core:status'), /仅允许/);
  assert.equal(f.requests.length, 0);
});

test('only the microclient shell can open or copy a validated local account preview', async t => {
  const secret = 's'.repeat(43), account = 'b'.repeat(64), view = 'v'.repeat(43);
  const submitted = [];
  let origin = 'http://127.0.0.1:17439';
  const f = fixture(t, { syncHttp: { request(options, receive) {
    assert.equal(options.hostname, '127.0.0.1');
    assert.equal(options.path, '/embedded/view');
    const request = new EventEmitter();
    request.setTimeout = () => {};
    request.end = body => {
      submitted.push(JSON.parse(body));
      const response = new EventEmitter();
      response.statusCode = 200;
      response.headers = { 'x-sgs-sync-proof': createHmac('sha256', secret)
        .update('response:view:' + options.headers['X-SGS-Sync-Challenge']).digest('hex') };
      receive(response);
      response.emit('data', Buffer.from(JSON.stringify({ view, origin })));
      response.emit('end');
    };
    return request;
  } } });
  const sync = path.join(path.dirname(f.updateFile), 'sgs-toolbox-private-sync');
  fs.mkdirSync(sync, { recursive: true });
  fs.writeFileSync(path.join(sync, 'control.json'), JSON.stringify({ controlPort: 52001, secret }));
  const boot = f.start();
  const request = { action: 'sync:open-view', id: account, url: 'https://example.invalid/' };
  assert.throws(() => boot.core({ sender: boot.contents(game), frameId: 4 }, request), /仅允许/);
  const sender = boot.contents(f.shellURL, 'window');
  assert.throws(() => boot.core({ sender, frameId: 3 }, request), /仅允许/);
  assert.equal(await boot.core({ sender, frameId: 4 }, request), true);
  const copy = { ...request, action: 'sync:copy-view' };
  assert.throws(() => boot.core({ sender, frameId: 3 }, copy), /仅允许/);
  assert.equal(await boot.core({ sender, frameId: 4 }, copy), true);
  assert.deepEqual(submitted, [{ id: account }, { id: account }]);
  assert.deepEqual(f.opened, ['http://127.0.0.1:17439/ledger/?view=' + view]);
  assert.deepEqual(f.copied, f.opened);
  origin = 'http://192.0.2.5:17439';
  await assert.rejects(boot.core({ sender, frameId: 4 }, request), /查看链接无效/);
  await assert.rejects(boot.core({ sender, frameId: 4 }, copy), /查看链接无效/);
  assert.equal(f.opened.length, 1);
});

test('preload bootstrap runs active code once and falls back with older or faulty IPC', () => {
  function start(reply, top = true) {
    const window = { location: { href: game } };
    window.self = window;
    window.top = top ? window : {};
    let rendered = 0;
    const require = () => ({
      ipcRenderer: { sendSync(channel) {
        if (channel === 'sgs-toolbox:source:v1') return script('0.6.300');
        if (channel === 'sgs-toolbox:seckill-reservation:v1') return null;
        assert.equal(channel, 'sgs-toolbox:preload:v1');
        if (reply instanceof Error) throw reply;
        return reply;
      } },
      webFrame: { executeJavaScript: async () => { rendered++; } }
    });
    const context = vm.createContext({ window, location: window.location, require, console, URL });
    for (let i = 0; i < 2; i++) preloadScript.runInContext(context);
    return { window, rendered };
  }
  const active = { mode: 'code', source: 'window.count = (window.count || 0) + 1;' };
  assert.equal(start(active).window.count, 1);
  assert.equal(start(active, false).window.count, undefined);
  assert.equal(start({ mode: 'skip' }).rendered, 0);
  for (const reply of [null, new Error('missing handler'), { mode: 'code', source: '' }]) assert.equal(start(reply).rendered, 1);
});

test('packaged main shell includes the start page, five channel entries without a history menu', async t => {
  const f = fixture(t), boot = f.start();
  const shell = boot.contents(f.shellURL, 'window');
  const sources = [];
  shell.executeJavaScript = async source => { sources.push(source); };
  shell.emit('did-finish-load');
  assert(sources.some(source => source.includes('sgs-start-page') && !source.includes('data-sp-restore-all')
    && source.includes('data-control="home"')), 'packaged shell must actually mount the start page');
  const sender = { sender: shell, frameId: 4, processId: 7 };
  const result = await boot.core(sender, 'android:list');
  assert.deepEqual(asJSON(result.channels.map(c => c.id)).sort(), ['honor', 'huawei', 'oppo', 'vivo', 'xiaomi']);
  const tabs = await boot.core(sender, 'tabs:list');
  assert.equal(tabs.active, null);
  assert.deepEqual(asJSON(tabs.tabs), []);
  await assert.rejects(boot.core(sender, 'tabs:restore-all'));
  assert.equal(f.requests.length, 0);
});

test('both password pages wait for committed top-frame IDs and cannot obtain game code', async t => {
  const boot = fixture(t).start();
  for (const url of [login, partner]) {
    const guest = boot.contents('about:blank');
    guest.emit('did-start-navigation', null, url, false, true, 7, 4);
    const event = { sender: guest, processId: 8, frameId: 6 };
    const channel = 'sgs-toolbox:preload-after-commit:v1';
    assert.match(boot.sync('sgs-toolbox:preload:v1', { ...event }).source, /preload-after-commit/);
    const waiting = boot.invoke(channel, event);
    const denied = boot.invoke(channel, { sender: guest, processId: 7, frameId: 4 });
    guest.getURL = () => url;
    guest.emit('did-frame-navigate', null, url, 200, '', true, 8, 6);
    assert.match((await waiting).source, /sgs-toolbox:accounts-ready/);
    assert.equal((await denied).mode, 'skip');
    assert.equal((await boot.invoke(channel, { ...event, senderFrame: { url, parent: {} } })).mode, 'skip');
    assert.equal(boot.sync('sgs-toolbox:source:v1', { ...event }), '');
    guest.emit('did-start-navigation', null, url, false, true, 8, 6);
    const redirect = boot.invoke(channel, event);
    guest.getURL = () => pay;
    guest.emit('did-frame-navigate', null, pay, 200, '', true, 8, 6);
    assert.equal((await redirect).mode, 'skip');
  }
});

test('official login and reload wait for the actual game renderer even without a redirect', async t => {
  const boot = fixture(t).start();
  for (const from of ['about:blank', login, game]) {
    const guest = boot.contents(from);
    const current = { sender: guest, processId: 8, frameId: 6 };
    const old = { sender: guest, processId: 7, frameId: 4 };
    guest.emit('did-start-navigation', null, game, false, true, 7, 4);
    const reply = boot.sync('sgs-toolbox:preload:v1', { ...current });
    assert.equal(reply.mode, 'code');
    assert.match(reply.source, /preload-after-commit/);
    assert.equal(boot.sync('sgs-toolbox:source:v1', { ...old }), '');
    const waiting = boot.invoke('sgs-toolbox:preload-after-commit:v1', current);
    await Promise.resolve();
    guest.getURL = () => game;
    guest.emit('did-frame-navigate', null, game, 200, '', true, 8, 6);
    assert.match((await waiting).source, /__SGS_TOOLBOX_MICRO_PRELOAD__/);
    assert.equal(boot.sync('sgs-toolbox:source:v1', { ...current }), script('0.6.300', 'FULL'));
    assert.equal(boot.sync('sgs-toolbox:source:v1', { ...old }), '');
  }
});

test('4399 redirect waits for the committed game frame before loading the runtime and core', async t => {
  const boot = fixture(t).start();
  const guest = boot.contents(partner);
  const destination = 'https://web.sanguosha.com/220/h5_2/index_120116.php?client=120116';
  const previous = { sender: guest, processId: 7, frameId: 4 };
  const next = { sender: guest, processId: 8, frameId: 4 };
  const preloadChannel = 'sgs-toolbox:preload:v1';
  const afterCommitChannel = 'sgs-toolbox:preload-after-commit:v1';
  const sourceChannel = 'sgs-toolbox:source:v1';
  const route = 'https://my.4399.com/yxsgs/play-sid-1-site-2_2-ref-wd-channel-my-randsj-0.5';
  guest.emit('did-start-navigation', null, route, false, true, previous.processId, previous.frameId);
  guest.emit('will-redirect', null, destination, false, true, previous.processId, previous.frameId);
  guest.emit('did-redirect-navigation', null, destination, false, true, previous.processId, previous.frameId);

  const preloadReply = sender => boot.sync(preloadChannel, { ...sender });
  assert.doesNotMatch(preloadReply(previous).source, /__SGS_TOOLBOX_MICRO_PRELOAD__/);
  assert.equal(boot.sync(sourceChannel, { ...previous }), '');
  assert.equal(boot.sync(sourceChannel, { ...next }), '');
  const denied = [previous, { ...next, frameId: 5 }].map(sender => boot.invoke(afterCommitChannel, sender));

  const requests = [];
  const ipcRenderer = {
    sendSync: channel => boot.sync(channel, { ...next }),
    invoke(channel) {
      const result = boot.invoke(channel, { ...next });
      requests.push(result);
      return result;
    }
  };
  const window = { location: { href: destination } };
  window.top = window.self = window;
  const injections = [];
  const context = vm.createContext({
    window, location: window.location, console, URL,
    require: () => ({ ipcRenderer, webFrame: { executeJavaScript: async source => injections.push(source) } })
  });
  preloadScript.runInContext(context);
  assert.equal(window.__SGS_TOOLBOX_MICRO_PRELOAD__, undefined);
  assert.equal(injections.length, 0);
  assert.equal(requests.length, 1);
  guest.emit('did-frame-navigate', null, destination, 200, '', false, next.processId, 5);
  await Promise.resolve();
  assert.equal(injections.length, 0);

  guest.getURL = () => destination;
  guest.emit('did-frame-navigate', null, destination, 200, '', true, next.processId, next.frameId);
  await Promise.all(requests);
  assert.equal(window.__SGS_TOOLBOX_MICRO_PRELOAD__, true);
  assert.equal(injections.length, 1);
  assert.match(injections[0], /微端 FULL · 0\.6\.300/);
  for (const request of denied) assert.equal((await request).mode, 'skip');
  assert.equal(boot.sync(sourceChannel, { ...previous }), '');
  assert.equal(boot.sync(sourceChannel, { ...next, frameId: 5 }), '');
  preloadScript.runInContext(context);
  assert.equal(injections.length, 1);

  guest.emit('did-start-navigation', null, route, false, true, next.processId, next.frameId);
  guest.emit('did-redirect-navigation', null, destination, false, true, next.processId, next.frameId);
  const cancelled = boot.invoke(afterCommitChannel, { ...next, processId: 9 });
  guest.emit('did-fail-provisional-load', null, -3, 'ERR_ABORTED', destination, true, 9, next.frameId);
  assert.equal((await cancelled).mode, 'skip');
  assert.equal(boot.sync(sourceChannel, { ...next }), script('0.6.300', 'FULL'));
});

function publishScript(replies, version = '0.6.301') {
  const remote = script(version);
  replies.set('update.json', JSON.stringify({
    format: 'sgs-toolbox-script-v1', hostApi: 1, version, bytes: Buffer.byteLength(remote), sha256: hash(remote)
  }));
  replies.set('toolbox.js', remote);
  return remote;
}

function publishRuntime(replies, entry, alter = () => {}) {
  const item = name => ({ file: files[name].file, bytes: Buffer.byteLength(entry[name + 'Source']), sha256: entry[name + 'Sha256'] });
  const manifest = { format: FORMAT, bootstrapApi: entry.bootstrapApi, version: entry.version, host: item('host'), preload: item('preload') };
  alter(manifest);
  replies.set('runtime-update.json', JSON.stringify(manifest));
  replies.set('runtime-host.cjs', entry.hostSource);
  replies.set('runtime-preload.cjs', entry.preloadSource);
}

test('titlebar script and runtime operations share state with in-game updates and survive a missing runtime manifest', async t => {
  const f = fixture(t);
  const boot = f.start();
  const shell = { sender: boot.contents(f.shellURL, 'window'), frameId: 4 };
  const guest = { sender: boot.contents(game), frameId: 4 };
  const core = action => boot.core(shell, 'core:' + action);
  const remote = publishScript(f.replies);
  const absent = await core('check');
  assert.equal(absent.runtime.check.unavailable, true);
  assert.equal(absent.script.newer, true);
  const legacy = await boot.legacy(guest, 'install');
  assert.deepEqual(asJSON(legacy), { version: '0.6.301', pending: true, rollback: true });
  assert.equal(boot.events.at(-1).type, 'sgs-toolbox-core-state');
  const legacyState = boot.events.at(-1).detail;
  assert.equal(legacyState.script.pending, '0.6.301');
  assert.deepEqual(asJSON(legacyState.lastUpdate), {
    auto: false, scriptVersion: '0.6.301', runtimeVersion: null, revision: legacyState.revision
  });
  assert.equal((await core('rollback-script')).script.pending, null);
  assert.deepEqual(asJSON((await core('status')).lastUpdate), asJSON(legacyState.lastUpdate));
  const manual = await core('update-script');
  assert.equal(manual.script.pending, '0.6.301');
  assert.equal(manual.lastUpdate.auto, false);
  assert.ok(manual.lastUpdate.revision > legacyState.lastUpdate.revision);
  assert.equal(boot.sync('sgs-toolbox:source:v1', guest), remote);
  assert.equal(boot.events.at(-1).detail.script.pending, null);
  assert.equal((await core('rollback-script')).script.pending, '0.6.300');

  const entry = cached(nextRuntimeVersion, 'throw Error("evaluated too early");');
  publishRuntime(f.replies, { ...entry, bootstrapApi: 2 });
  assert.equal((await core('check')).runtime.check.unsupportedBootstrap, true);
  publishRuntime(f.replies, entry, manifest => { manifest.preload.file = '../x.cjs'; });
  assert.match((await core('check')).runtime.error, /清单无效/);
  publishRuntime(f.replies, entry, manifest => { manifest.host.sha256 = '0'.repeat(64); });
  assert.match((await core('update-runtime')).runtime.error, /校验失败/);
  publishRuntime(f.replies, cached(nextRuntimeVersion, '!!!'));
  assert.ok((await core('update-runtime')).runtime.error);
  assert.equal(fs.existsSync(f.updateFile), false);

  publishRuntime(f.replies, entry);
  assert.equal((await core('check')).runtime.newer, true);
  assert.equal((await core('update-runtime')).runtime.pending, nextRuntimeVersion);
  assert.equal(JSON.parse(fs.readFileSync(f.updateFile)).current.hostSha256, entry.hostSha256);
  assert.equal((await core('rollback-runtime')).runtime.pending, null);
  assert.equal(fs.existsSync(f.updateFile), false);

  // Open a new game document after the script rollback, then exercise both operations together.
  boot.sync('sgs-toolbox:source:v1', guest);
  assert.equal((await core('check')).script.newer, true);
  const all = await core('update-all');
  assert.equal(all.script.pending, '0.6.301');
  assert.equal(all.runtime.pending, nextRuntimeVersion);
  assert.deepEqual(asJSON(all.lastUpdate), {
    auto: false, scriptVersion: '0.6.301', runtimeVersion: nextRuntimeVersion, revision: all.revision
  });
  await core('relaunch');
  assert.deepEqual(boot.lifecycle, ['relaunch', 'quit']);
});

test('Max keeps its installed identity across script updates and rollback', async t => {
  const f = fixture(t, { edition: 'MAX' });
  const boot = f.start();
  const guest = { sender: boot.contents(game), frameId: 4 };
  const shell = { sender: boot.contents(f.shellURL, 'window'), frameId: 4 };
  assert.equal(boot.sync('sgs-toolbox:source:v1', guest), script('0.6.300', 'MAX'));
  assert.equal((await boot.core(shell, 'core:status')).script.edition, 'max');
  const remote = publishScript(f.replies);
  assert.equal((await boot.core(shell, 'core:update-script')).script.pending, '0.6.301');
  const restarted = f.start();
  const newGuest = { sender: restarted.contents(game), frameId: 4 };
  const newShell = { sender: restarted.contents(f.shellURL, 'window'), frameId: 4 };
  assert.equal(restarted.sync('sgs-toolbox:source:v1', newGuest), remote);
  assert.equal((await restarted.core(newShell, 'core:status')).script.edition, 'max');
  assert.equal((await restarted.core(newShell, 'core:rollback-script')).script.pending, '0.6.300');
});

test('runtime rollback selects the previous verified cache, then the bundled version', async t => {
  const f = fixture(t);
  const first = cached(nextRuntimeVersion);
  // Cache a distinct version of the actual host, including the updater APIs.
  const second = cached(laterRuntimeVersion, runtimeHost.toString('utf8'), 'void 0;');
  f.save(second, first);
  const boot = f.start();
  const shell = { sender: boot.contents(f.shellURL, 'window'), frameId: 4 };
  const status = await boot.core(shell, 'core:status');
  assert.equal(status.runtime.version, second.version);
  assert.equal(status.runtime.source, 'updated');
  const guest = { sender: boot.contents(game), frameId: 4 };
  assert.deepEqual(asJSON(boot.sync('sgs-toolbox:preload:v1', guest)), { mode: 'code', source: second.preloadSource });
  assert.equal((await boot.core(shell, 'core:rollback-runtime')).runtime.pending, nextRuntimeVersion);
  assert.equal(JSON.parse(fs.readFileSync(f.updateFile)).current.version, nextRuntimeVersion);
  assert.equal((await boot.core(shell, 'core:rollback-runtime')).runtime.pending, bundledVersion);
  assert.equal(fs.existsSync(f.updateFile), false);
});

test('startup update preference defaults on, validates caller and type, and survives a restart', async t => {
  const f = fixture(t);
  const first = f.start();
  const shell = { sender: first.contents(f.shellURL, 'window'), frameId: 4 };
  const set = enabled => ({ action: 'core:set-auto-update', enabled });
  const status = () => first.core(shell, 'core:status');
  assert.equal((await status()).autoUpdate, true);
  assert.equal((await status()).lastUpdate, null);
  fs.mkdirSync(path.dirname(f.prefsFile), { recursive: true });
  for (const content of ['{', '{"autoUpdate":"false"}', '{"autoUpdate":null}', '{}']) {
    fs.writeFileSync(f.prefsFile, content);
    assert.equal((await status()).autoUpdate, true);
  }
  for (const value of [undefined, null, 'false', 0, {}]) {
    await assert.rejects(first.core(shell, set(value)), /布尔值/);
  }
  const guest = { sender: first.contents(game), frameId: 4 };
  for (const request of [set(false), { action: 'core:startup-sync' }]) {
    assert.throws(() => first.core(guest, request), /仅允许/);
    assert.throws(() => first.core({ ...shell, frameId: 3 }, request), /仅允许/);
  }
  assert.equal((await first.core(shell, set(false))).autoUpdate, false);
  assert.equal(first.events.at(-1).detail.autoUpdate, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(f.prefsFile, 'utf8')), { autoUpdate: false });
  const restarted = f.start();
  const newShell = { sender: restarted.contents(f.shellURL, 'window'), frameId: 4 };
  assert.equal((await restarted.core(newShell, 'core:status')).autoUpdate, false);
  assert.equal((await restarted.core(newShell, set(true))).autoUpdate, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(f.prefsFile, 'utf8')), { autoUpdate: true });
  assert.equal(f.requests.length, 0);
});

test('each game partition blocks retired renderer downloads before returning even a legacy script', async t => {
  const f = fixture(t), boot = f.start();
  const shell = { sender: boot.contents(f.shellURL, 'window'), frameId: 4 };
  const registrations = [];
  const makeSession = () => ({ webRequest: { onBeforeRequest(filter, fn) { registrations.push({ filter, fn }); } } });
  for (const enabled of [false, true]) {
    await boot.core(shell, { action: 'core:set-github-acceleration', enabled });
    const session = makeSession();
    for (const url of [login, game, game]) {
      const sender = boot.contents(url);
      sender.session = session;
      assert.equal(boot.sync('sgs-toolbox:source:v1', { sender, frameId: 4 }), url === game ? script('0.6.300', 'FULL') : '');
    }
  }
  assert.equal(registrations.length, 2);
  for (const { filter, fn } of registrations) {
    assert.deepEqual(asJSON(filter.urls), ['*://dl.3gs.xyz/*', '*://dl.3gs.xyz./*']);
    let result;
    fn({}, value => { result = value; });
    assert.equal(result.cancel, true);
  }
  assert.deepEqual(f.requests, []);
});

test('GitHub acceleration is shell-only, persists independently and defaults on', async t => {
  const f = fixture(t), boot = f.start(), shell = { sender: boot.contents(f.shellURL, 'window'), frameId: 4 };
  const set = enabled => ({ action: 'core:set-github-acceleration', enabled });
  assert.equal((await boot.core(shell, 'core:status')).githubAcceleration, true);
  assert.throws(() => boot.core({ sender: boot.contents(game), frameId: 4 }, set(false)), /仅允许/);
  await assert.rejects(boot.core(shell, set('false')), /布尔值/);
  await boot.core(shell, set(false));
  await boot.core(shell, { action: 'core:set-auto-update', enabled: false });
  const next = f.start(), again = { sender: next.contents(f.shellURL, 'window'), frameId: 4 };
  assert.equal((await next.core(again, 'core:status')).githubAcceleration, false);
  assert.equal((await next.core(again, set(true))).autoUpdate, false);
});

test('startup sync stages both updates once across repeated shell requests without restarting', async t => {
  const f = fixture(t);
  const boot = f.start();
  const shell = { sender: boot.contents(f.shellURL, 'window'), frameId: 4 };
  const anotherShell = { sender: boot.contents(f.shellURL, 'window'), frameId: 4 };
  publishScript(f.replies);
  const runtime = cached(nextRuntimeVersion, runtimeHost.toString('utf8'));
  publishRuntime(f.replies, runtime);
  const [state, repeated] = await Promise.all([
    boot.core(shell, 'core:startup-sync'), boot.core(anotherShell, 'core:startup-sync')
  ]);
  assert.equal(state.busy, null);
  assert.equal(state.script.pending, '0.6.301');
  assert.equal(state.runtime.pending, nextRuntimeVersion);
  assert.deepEqual(asJSON(state.lastUpdate), {
    auto: true, scriptVersion: '0.6.301', runtimeVersion: nextRuntimeVersion, revision: state.revision
  });
  assert.deepEqual(asJSON(repeated), asJSON(state));
  assert.deepEqual(JSON.parse(fs.readFileSync(f.updateFile, 'utf8')).current, runtime);
  const requests = f.requests.length;
  assert.equal(f.requests.filter(url => url.endsWith('/toolbox.js')).length, 1);
  assert.equal(f.requests.filter(url => url.endsWith('/runtime-host.cjs')).length, 1);
  assert.deepEqual(asJSON(await boot.core(shell, 'core:startup-sync')), asJSON(state));
  assert.equal(f.requests.length, requests);
  assert.deepEqual(boot.lifecycle, []);
});

test('startup sync still installs the script when runtime metadata is absent or needs a newer bootstrap', async t => {
  for (const bootstrapApi of [null, 2]) {
    await t.test(bootstrapApi ? 'newer bootstrap required' : 'runtime manifest 404', async t => {
      const f = fixture(t);
      const boot = f.start();
      const shell = { sender: boot.contents(f.shellURL, 'window'), frameId: 4 };
      publishScript(f.replies);
      if (bootstrapApi) publishRuntime(f.replies, { ...cached(nextRuntimeVersion), bootstrapApi });
      const state = await boot.core(shell, 'core:startup-sync');
      assert.equal(state.runtime.check[bootstrapApi ? 'unsupportedBootstrap' : 'unavailable'], true);
      assert.equal(state.runtime.pending, null);
      assert.equal(state.script.pending, '0.6.301');
      assert.deepEqual(asJSON(state.lastUpdate), {
        auto: true, scriptVersion: '0.6.301', runtimeVersion: null, revision: state.revision
      });
      assert(!f.requests.some(url => /runtime-(?:host|preload)\.cjs$/.test(url)));
      assert(!fs.existsSync(f.updateFile));
      assert.deepEqual(boot.lifecycle, []);
    });
  }
});

test('startup sync only checks if disabled before startup or before its checks finish', async t => {
  for (const duringCheck of [false, true]) {
    await t.test(duringCheck ? 'disabled during checks' : 'disabled before checks', async t => {
      const f = fixture(t);
      const boot = f.start();
      const shell = { sender: boot.contents(f.shellURL, 'window'), frameId: 4 };
      const core = request => boot.core(shell, request);
      const disable = () => core({ action: 'core:set-auto-update', enabled: false });
      publishScript(f.replies);
      publishRuntime(f.replies, cached(nextRuntimeVersion));
      if (!duringCheck) await disable();
      const startup = core('core:startup-sync');
      if (duringCheck) assert.equal((await disable()).busy, 'check');
      const state = await startup;
      assert.equal(state.autoUpdate, false);
      assert.equal(state.script.newer, true);
      assert.equal(state.runtime.newer, true);
      assert.equal(state.script.pending, null);
      assert.equal(state.runtime.pending, null);
      assert.equal(state.lastUpdate, null);
      assert(f.requests.every(url => url.endsWith('update.json')));
      assert.deepEqual(boot.lifecycle, []);
    });
  }
});

test('startup sync keeps errors available for the panel without marking a completed update', async t => {
  const f = fixture(t);
  const boot = f.start();
  const shell = { sender: boot.contents(f.shellURL, 'window'), frameId: 4 };
  const status = await boot.core(shell, 'core:startup-sync');
  assert.match(status.script.error, /404/);
  assert.equal(status.script.errorAuto, true);
  assert.equal(status.runtime.check.unavailable, true);
  assert.equal(status.lastUpdate, null);
  assert.deepEqual(boot.lifecycle, []);
});
