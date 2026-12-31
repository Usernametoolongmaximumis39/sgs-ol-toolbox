'use strict';

const path = require('path');
const { randomBytes, createHash } = require('crypto');
const { openTaoyuanStore } = require('./taoyuan-store.cjs');
const { startRequest } = require('./taoyuan-http.cjs');
const { preloadSource } = require('./taoyuan-preload.cjs');

const origin = 'https://xh.sanguosha.cn';
const manage = origin + '/pc/ol#taoyuan';
const partition = 'persist:sgs-toolbox-taoyuan';
const access = 'ty.access.v1';
const draft = 'taoyuan.creation.draft.v1';

function httpsURL(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.port && !url.username && !url.password) return url;
  } catch (_) {}
  return null;
}
function communityPage(value) {
  const url = httpsURL(value);
  return url?.origin === origin && (/^\/pc\/ol(?:\/|$)/.test(url.pathname) || url.pathname === '/creation/post');
}
function internalURL(value) {
  const url = httpsURL(value);
  return !!url && (url.origin === origin ||
    ['passport.sanguosha.com', 'passport.sanguosha.cn', 'open.weixin.qq.com',
      'graph.qq.com', 'xui.ptlogin2.qq.com', 'ssl.ptlogin2.qq.com'].includes(url.hostname) ||
    url.href === 'https://sanguosha.com/uploads/202211/637dc7242745e.png');
}

// The public Next.js router uses a class static initialization block. Chromium
// 85 otherwise shows just the server-rendered page with a dead login button.
// Only adapt the identified anonymous CDN file in the community partition.
const router = 'https://cf-resources.sanguosha.cn/web/c2d4aC1wYw/_next/static/chunks/9826-d5366dbac2e65cad.js';
const routerHash = 'c4952f8a529e7828abf27ac7cfa18ca0873abb7017605ec79e2ca52fa1607d4a';
function supportLegacyRouter(profile, download) {
  let pending;
  async function load() {
    const bytes = await download(router, 512 * 1024, 10000, { headers: {} });
    if (createHash('sha256').update(bytes).digest('hex') !== routerHash) throw Error();
    const code = bytes.toString('utf8').replace('static{this.contextType=d.AppRouterContext}', 'static contextType=d.AppRouterContext;');
    return 'data:application/javascript;charset=utf-8;base64,' + Buffer.from(code).toString('base64');
  }
  profile.webRequest.onBeforeRequest({ urls: [router] }, (request, reply) => {
    if (request.method !== 'GET' || request.resourceType !== 'script' || request.url !== router) return reply({});
    if (!pending) pending = load().catch(() => { pending = null; return null; });
    pending.then(redirectURL => reply(redirectURL ? { redirectURL } : {}));
  });
}

// The original app installs a global new-window listener which unconditionally
// calls shell.openExternal, even for prevented events. Consume these events
// before dispatch, just like the classic game entry in accounts-host.
function createWindows({ app, BrowserWindow, session, installDir, dialog, download }) {
  const managed = new Set();
  let main, manager, configured;
  app.once('browser-window-created', (_, win) => { main = win; });
  function open(url = manage, owner) {
    if (!internalURL(url)) return false;
    if (url === manage && manager && !manager.isDestroyed()) {
      if (manager.isMinimized()) manager.restore();
      manager.show();
      manager.focus();
      const page = manager.webContents;
      if (!page.isLoading()) {
        if (page.getURL() === manage) page.executeJavaScript('window.dispatchEvent(new Event("hashchange"))').catch(() => {});
        else if (!page.getURL() || httpsURL(page.getURL())?.origin === origin) load(manager, manage);
      }
      return true;
    }
    if (!configured) {
      const profile = session.fromPartition(partition);
      profile.setPermissionRequestHandler((_page, _permission, callback) => callback(false));
      supportLegacyRouter(profile, download);
      configured = true;
    }
    const win = new BrowserWindow({
      parent: owner || (main && !main.isDestroyed() ? main : undefined),
      title: '三国桃园 · 三国杀OL工具箱', width: 1200, height: 820, minWidth: 600, minHeight: 480,
      backgroundColor: '#202323', autoHideMenuBar: true,
      webPreferences: {
        partition, preload: path.join(installDir, 'preload.cjs'), nodeIntegration: false,
        contextIsolation: true, enableRemoteModule: false, sandbox: true, webviewTag: false,
        webSecurity: true, nativeWindowOpen: false, backgroundThrottling: false,
      }
    });
    if (url === manage) manager = win;
    const page = win.webContents;
    managed.add(page);
    win.setMenu(null);
    win.on('closed', () => {
      managed.delete(page);
      if (manager === win) manager = null;
    });
    const emit = page.emit;
    page.emit = function (name, ...args) {
      if (name !== 'new-window') return Reflect.apply(emit, this, [name, ...args]);
      args[0].preventDefault();
      if (internalURL(args[1])) open(args[1], win);
      return true;
    };
    page.on('will-navigate', (event, dest) => { if (!internalURL(dest)) event.preventDefault(); });
    page.on('will-redirect', (event, dest, _same, top) => { if (top && !internalURL(dest)) event.preventDefault(); });
    load(win, url);
    return true;
  }
  function load(win, url) {
    win.loadURL(url).catch(error => {
      if (win.isDestroyed() || error.code === 'ERR_ABORTED') return;
      dialog.showMessageBox(win, { type: 'warning', title: '三国桃园', message: '桃园网页加载失败，请检查网络后重试。',
        buttons: ['重试', '关闭'], cancelId: 1 }).then(({ response }) => {
        if (win.isDestroyed()) return;
        if (response === 0) load(win, url);
        else win.close();
      });
    });
  }
  return { open, owns: page => managed.has(page) };
}

// Only the isolated community preload sees the web session. The game-side
// helper receives a revision reference which becomes invalid on account change.
function gameSession(auth) { return 'taoyuan-revision:' + auth.revision; }
function storage(store, game, action, key, value) {
  if (game && key === draft) throw Error();
  if (action === 'get') {
    const data = store.get(key);
    if (game && key === access && data?.session) data.session = gameSession(data);
    return data;
  }
  if (action === 'delete') {
    if (game && key === access) throw Error();
    return store.delete(key);
  }
  if (action !== 'set') throw Error();
  if (game && key === access) {
    const current = store.get(key);
    if (!current?.session || value?.id !== current.id || value.session !== '' && value.session !== gameSession(current)) throw Error();
    if (value.session) value.session = current.session;
  }
  store.set(key, value);
}

function register(options) {
  const { app, ipcMain, topFrameURL, isGame, helper, version } = options;
  const windows = createWindows(options);
  const clients = new WeakMap();
  let store, opening;
  function cancel(page) {
    const client = clients.get(page);
    if (client) for (const request of client.jobs.values()) request.cancel();
  }
  function forget(page) {
    cancel(page);
    clients.delete(page);
  }
  function eligible(page, url) {
    return windows.owns(page) ? communityPage(url) : !!httpsURL(url) && isGame(page, url);
  }
  function clientFor(event, ticket) {
    const page = event.sender, client = clients.get(page);
    if (!client || client.ticket !== ticket || page.isDestroyed()) return;
    if (eligible(page, topFrameURL(event)) && eligible(page, page.getURL())) return client;
  }
  function preload(page, url) {
    if (!eligible(page, url) || clients.has(page)) return '';
    const client = { game: !windows.owns(page), ticket: randomBytes(24).toString('hex'), jobs: new Map() };
    clients.set(page, client);
    return preloadSource(client.ticket, client.game, helper);
  }
  ipcMain.handle('sgs-toolbox:taoyuan-ready:v1', async (event, ticket) => {
    if (!clientFor(event, ticket)) return false;
    if (!opening) opening = openTaoyuanStore(app.getPath('userData'));
    try { store = await opening; }
    catch (_) {
      opening = null;
      if (windows.owns(event.sender) && !event.sender.isDestroyed()) options.dialog.showErrorBox('桃园助手',
        '无法打开桃园存储，请检查 Windows 用户和微端资料目录。原文件已保留。');
      return false;
    }
    return !!clientFor(event, ticket);
  });
  ipcMain.handle('sgs-toolbox:taoyuan-open:v1', (event, ticket) =>
    clientFor(event, ticket)?.game === true && windows.open());
  ipcMain.on('sgs-toolbox:taoyuan-store:v1', (event, ticket, action, key, value) => {
    try {
      const client = clientFor(event, ticket);
      if (!client || !store) throw Error();
      event.returnValue = { ok: true, value: storage(store, client.game, action, key, value) };
    } catch (_) { event.returnValue = { ok: false }; }
  });
  ipcMain.handle('sgs-toolbox:taoyuan-request:v1', async (event, ticket, id, request) => {
    const client = clientFor(event, ticket);
    if (!store || !client || typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id) ||
        client.jobs.has(id) || client.jobs.size >= 12) return null;
    try {
      let session = request.headers?.Authorization || null;
      if (client.game && session) {
        const auth = store.get(access);
        if (!auth?.session || auth.paused || session !== gameSession(auth)) return null;
        session = auth.session;
        delete request.headers.Authorization;
      }
      const job = startRequest(request, session);
      client.jobs.set(id, job);
      const response = await job.promise;
      return clientFor(event, ticket) === client ? response : null;
    } catch (_) { return null; }
    finally { client.jobs.delete(id); }
  });
  ipcMain.on('sgs-toolbox:taoyuan-cancel:v1', (event, ticket, id) => clientFor(event, ticket)?.jobs.get(id)?.cancel());
  return { version, preload, cancel, forget, owns: windows.owns, open: windows.open,
    gamePopup(url, enabled) {
      if (httpsURL(url)?.origin !== origin) return false;
      if (enabled && communityPage(url)) windows.open(url);
      return true;
    }
  };
}

module.exports = { register, communityPage, internalURL, createWindows, storage, supportLegacyRouter };
