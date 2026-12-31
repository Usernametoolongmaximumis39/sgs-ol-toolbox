'use strict';

const path = require('path');
const { fileURLToPath } = require('url');
const { randomBytes } = require('crypto');
const { createStore } = require('./accounts-store.cjs');
const { createUserSettings } = require('./user-settings.cjs');
const { createAccessVerifier } = require('./access-host.cjs');
const { loginChannel, entryChannel, channelURL, fitNativeLogin, isBaiduMicroend, ipc, validCredentials, partnerClassicEntry, partnerServerEntry, resumePartnerSession } = require('./account-pages.cjs');
const managesAccounts = ({ id }) => [1, 3, 5, 9].includes(id);
const { CLASSIC_ENTRY, isRemasteredPage } = require('../src/core/official-entry-page.js');
const { switchToClassic } = require('../src/core/classic-version-switch.js');
const { mountAccounts } = require('./accounts-shell.cjs');
const { mountStartPage } = require('./start-page-shell.cjs');
const { mountLocalSyncPanel, mountGithubQuality } = require('./local-sync-shell.cjs');
const { ANDROID_CHANNELS, isAndroidChannel, createAndroidChannels } = require('./android-channels.cjs');
const { MAIN_TAB, accountId, partitionFor, readTabs, createTabs } = require('./tabs-state.cjs');
const { roomPlay, createRoomPlay } = require('./room-play-host.cjs');
const { createSchedule, terminal } = require('./seckill-schedule.cjs');
const { mountSeckillSchedule } = require('./seckill-shell.cjs');
const { createTabWindows, closeContents } = require('./tab-windows.cjs');

function isRemasteredURL(value) {
  try {
    const location = new URL(value);
    if (!['https:', 'http:'].includes(location.protocol) || location.hostname !== 'web.sanguosha.com') return false;
    return isRemasteredPage({ location });
  } catch (_) { return false; }
}

function register({ app, BrowserView, BrowserWindow, dialog, globalShortcut, screen, ipcMain, session, channelState, shellFile, isGameURL, topFrameURL, downloadNews, download, taoyuan }) {
  const gamePreload = path.join(path.dirname(shellFile), 'script', 'electron_renderer.js').toLowerCase();
  const shells = new Set();
  const frames = new WeakMap();
  const guests = new WeakMap();
  const freshTabs = new Set();
  const pendingLogins = new Map();
  const saveErrors = new Map();
  const pendingEntryUrls = new Map();
  const store = createStore(() => app.getPath('userData'));
  const backgroundFile = () => path.join(app.getPath('userData'), 'sgs-start-background.jpg');
  const fsBackground = require('fs').promises;
  let pendingBackground = Promise.resolve();
  const userSettings = createUserSettings(() => app.getPath('userData'));
  const verifyAccess = createAccessVerifier(() => app.getPath('userData'), download);
  const reservationChannel = 'sgs-toolbox:seckill-reservation:v1';
  const reservationResult = 'sgs-toolbox:seckill-reservation-result:v1';
  let schedule, scheduleTimer, mainShell;
  let profiles;
  const tabs = () => {
    if (!profiles) {
      const { channels, running } = channelState();
      profiles = createTabs(app.getPath('userData'), [...channels, ...ANDROID_CHANNELS], running);
    }
    return profiles;
  };
  const tabWindows = BrowserView && screen ? createTabWindows({ BrowserView, BrowserWindow, screen, session, shellFile,
    preload: path.join(path.dirname(shellFile), 'script', 'electron_frame.js'), changed: () => notifyAll(),
    focusChanged: () => queueMicrotask(() => { applyAudio(state); state.roomPlay.refresh(); }),
    closed: id => {
      try { closeTab(id); syncTabs(); notifyAll(); }
      catch (error) { console.error('[工具箱微端] 关闭标签失败', error.message); }
    }
  }) : null;
  let legacyWindow;
  const state = { guests: new Map(), runners: new Map(), shownTab: null,
    get window() { return tabWindows ? tabWindows.focused() : legacyWindow; } };
  function visibleTab(shell) {
    return tabWindows ? tabWindows.activeFor(shell) : tabs().current().active;
  }
  function focusedTab() {
    return tabWindows ? tabWindows.activeTab(state.window ?? tabWindows.main()) : tabs().current().active;
  }
  function selectTab(id) {
    if (!tabWindows?.isFloating(id)) tabs().select(id);
    syncViews();
    tabWindows?.focus(id);
    applyAudio(state);
  }
  function closeTab(id) {
    tabs().close(id);
    freshTabs.delete(id);
    pendingLogins.delete(id);
    pendingEntryUrls.delete(id);
    const guest = state.guests.get(id);
    if (guest) guest.closed = true;
  }
  function openAndroidGameTab({ channelId, accountId: savedKey, enterUrl }) {
    if (!isAndroidChannel(channelId) || !isGameURL(enterUrl)) throw new Error('安卓渠道入场地址无效');
    const layout = tabs();
    let target = savedKey ? layout.forAccount(channelId, savedKey) : null;
    if (target) {
      const existing = state.guests.get(target.id);
      if (existing && !existing.closed) existing.closed = true;
      pendingEntryUrls.set(target.id, enterUrl);
      layout.select(target.id);
    } else {
      const created = layout.create(channelId).active;
      if (savedKey) layout.link(created, savedKey);
      pendingEntryUrls.set(created, enterUrl);
      target = { id: created };
    }
    syncTabs();
    tabWindows?.focus(target.id, true);
    notifyAll({ type: 'tab-opened', tabId: target.id });
    return target.id;
  }
  const androidChannels = createAndroidChannels({
    getDirectory: () => app.getPath('userData'),
    BrowserWindow,
    session,
    getParentWindow: () => state.window || tabWindows?.main?.() || null,
    emit: detail => notifyAll(detail),
    openGameTab: openAndroidGameTab
  });
  function syncViews() {
    if (!tabWindows) return;
    const before = tabWindows.visible();
    tabWindows.sync(tabs().current());
    // BrowserViews are parked offscreen without a visibilitychange event.
    if (before && before !== tabWindows.visible()) notify(before, { type: 'tab-hidden' });
  }
  function syncTabs() {
    syncViews();
    applyAudio(state);
    state.roomPlay.refresh();
  }
  state.roomPlay = createRoomPlay({ state,
    current: () => ({ ...tabs().current(), active: focusedTab() }), select: selectTab,
    ready: guest => !guest.closed && !guest.contents.isDestroyed() && isGameURL(guest.contents.getURL()),
    roster: rows => notifyAll({ type: 'room-roster', rows }),
    notify: tabId => {
      const guest = state.guests.get(tabId);
      if (!guest) return;
      void notify(guest.shell, { type: 'room-switch', tabId })?.then(() => {
        if (focusedTab() === tabId && state.window?.isFocused() && !guest.closed && !guest.contents.isDestroyed()) guest.contents.focus?.();
      }).catch(() => {});
    },
  });

  function isShell(value) {
    try { return path.resolve(fileURLToPath(value)).toLowerCase() === shellFile.toLowerCase(); }
    catch (_) { return false; }
  }
  function hasGamePreload({ preloadURL, preload }) {
    // Electron builds expose a file URL or an absolute path. If both are present they must agree.
    const values = [preloadURL, preload].filter(value => value != null && value !== '');
    return values.length > 0 && values.every(value => {
      if (typeof value !== 'string') return false;
      try {
        const file = /^file:/i.test(value) ? fileURLToPath(value) : value;
        return path.isAbsolute(file) && path.normalize(file).toLowerCase() === gamePreload;
      } catch (_) { return false; }
    });
  }
  function fromTop(event, frame) {
    if (event.senderFrame) return !event.senderFrame.parent &&
      (!frame || event.senderFrame.routingId == null || event.senderFrame.routingId === frame.id) &&
      (!frame || event.senderFrame.processId == null || event.senderFrame.processId === frame.process);
    return frame && event.frameId === frame.id && (event.processId ?? event.sender.getProcessId()) === frame.process;
  }
  function fromLogin(event, guest) {
    const url = event.senderFrame ? event.senderFrame.url : event.sender.getURL();
    return guest && !guest.closed && guest.frame && fromTop(event, guest.frame) && loginChannel(url) === guest.channelId &&
      loginChannel(event.sender.getURL()) === guest.channelId && isOpen(guest);
  }
  function onLoginPage(guest) {
    return !!guest && !guest.closed && !guest.contents.isDestroyed() &&
      loginChannel(guest.contents.getURL()) === guest.channelId;
  }
  function isOpen(guest) {
    return guest.runner ? state.runners.get(guest.tabId) === guest.runner
      : tabs().current().tabs.some(tab => tab.id === guest.tabId && tab.open);
  }
  function availableTabs(state) {
    return [...tabs().current().tabs.filter(tab => tab.open), ...state.runners.values()];
  }
  function notify(shell, detail = null) {
    if (!shell.isDestroyed() && isShell(shell.getURL())) {
      const script = `window.dispatchEvent(new CustomEvent('sgs-toolbox-accounts-state', {detail:${JSON.stringify(detail)}}))`;
      return shell.executeJavaScript(script).catch(() => {});
    }
  }
  function notifyAll(detail = null) {
    for (const shell of shells) if (!tabWindows || tabWindows.isVisible(shell)) notify(shell, detail);
  }
  function applyAudio(state) {
    const { audioMode, tabs: entries } = tabs().current();
    const window = state.window;
    const visibleTabId = tabWindows ? focusedTab() : state.shownTab;
    const activeId = audioMode === 'active' && window?.isFocused() && window.isVisible() && !window.isMinimized() ? visibleTabId : null;
    const open = new Set(entries.filter(tab => tab.open).map(tab => tab.id));
    const firstId = open.values().next().value;
    for (const { tabId, contents, closed } of state.guests.values()) {
      const audible = !closed && open.has(tabId) && (audioMode === 'all' || (audioMode === 'first' && tabId === firstId) || tabId === activeId);
      const muted = !audible;
      if (!contents.isDestroyed() && contents.isAudioMuted() !== muted) contents.setAudioMuted(muted);
    }
  }
  function attach(shell, contents) {
    if (!isShell(shell.getURL())) return;
    const tab = availableTabs(state).find(entry => contents.session === session.fromPartition(entry.partition || partitionFor(entry.id)));
    if (!tab || state.guests.has(tab.id)) return;
    const runner = state.runners.get(tab.id);
    const guest = { contents, shell, tabId: tab.id, channelId: tab.channelId, frame: null, login: null, closed: false, runner };
    if (runner) runner.guest = guest;
    state.guests.set(tab.id, guest);
    guests.set(contents, guest);
    contents.setBackgroundThrottling?.(false);
    applyAudio(state);
    let openingRemaster = false;
    let wasRemastered = false;
    function openRemasterInTab(event, url) {
      event.preventDefault();
      if (openingRemaster) return;
      openingRemaster = true;
      setImmediate(async () => {
        try {
          if (!guest.closed && !contents.isDestroyed() && isOpen(guest) && contents.getURL() !== url) {
            await contents.loadURL(url);
          }
        } catch (_) {} finally { openingRemaster = false; }
      });
    }
    // Keep the original game entry in this tab and its account session.
    // The stock Electron 10 listener would forward the popup to the browser.
    const emit = contents.emit;
    contents.emit = function (name, ...args) {
      if (name === 'new-window' && taoyuan?.gamePopup(args[1], !runner && !guest.closed &&
          isOpen(guest) && isGameURL(contents.getURL()))) {
        args[0].preventDefault();
        return true;
      }
      if (name === 'new-window' && isRemasteredURL(args[1])) {
        openRemasterInTab(args[0], args[1]);
        return true;
      }
      return Reflect.apply(emit, this, [name, ...args]);
    };
    contents.prependListener('new-window', (event, _url, _name, _disposition, options) => {
      if (runner) { event.preventDefault(); return; }
      if (!options) return;
      // The stock shell handles the popup. Keep its cookies in the opener's session.
      options.webPreferences = { ...options.webPreferences, partition: partitionFor(tab.id) };
      delete options.webPreferences.session;
    });
    contents.on('did-start-navigation', (_, _url, inPlace, main, process, id) => {
      if (!main || inPlace) return;
      userSettings.forget(contents);
      guest.frame = null;
      guest.loginReady = false;
      guest.attempt = null;
      if (runner?.claimed) runner.reload = true;
      state.roomPlay.clear(guest);
    });
    contents.on('did-frame-navigate', (_, url, _code, _text, main, process, id) => {
      if (!main) return;
      guest.frame = { process, id };
      if (isGameURL(url)) {
        if (!guest.accountSave) freshTabs.delete(tab.id);
        pendingLogins.delete(tab.id);
      } else if (loginChannel(url) !== guest.channelId) {
        pendingLogins.delete(tab.id);
      }
      const remastered = isRemasteredURL(url);
      if (remastered) {
        const official = guest.channelId === 1 ? CLASSIC_ENTRY : null;
        const partner = guest.channelId === 3 ? partnerClassicEntry : null;
        void contents.executeJavaScript(`(${switchToClassic})(window,${JSON.stringify(official)},${JSON.stringify(partner)});`).catch(() => {});
      } else if (wasRemastered && guest.channelId === 3 && url === partnerClassicEntry) {
        void contents.executeJavaScript(`(${resumePartnerSession})(window,${JSON.stringify(partnerClassicEntry)},${partnerServerEntry});`).catch(() => {});
      }
      wasRemastered = remastered;
      notifyAll();
    });
    if (tab.channelId === 5 || tab.channelId === 9) {
      contents.on('dom-ready', () => {
        const url = contents.getURL();
        const baidu = tab.channelId === 9;
        if (guest.closed || (baidu ? !isBaiduMicroend(url) : entryChannel(url) !== 5)) return;
        void contents.executeJavaScript(`(${fitNativeLogin})(${tab.channelId},${JSON.stringify(baidu ? null : url)},${isBaiduMicroend})`).catch(() => {});
      });
    }
    contents.on('did-stop-loading', () => { void loginReusedTab(guest); });
    contents.once('destroyed', () => {
      userSettings.forget(contents);
      guest.closed = true;
      if (guest.login) guest.login.finish('form');
      if (state.guests.get(tab.id) === guest) state.guests.delete(tab.id);
      state.roomPlay.clear(guest);
      notifyAll();
    });
    notifyAll();
  }
  // Electron 10 watches the embedder only after a successful attachment.
  // A shell can close between createGuest and attachGuest, even on relaunch.
  const pendingGuests = new WeakMap();
  app.on('web-contents-created', (_, contents) => {
    const type = contents.getType();
    if (type === 'webview') {
      const shell = contents.hostWebContents;
      const pending = pendingGuests.get(shell);
      if (!pending || shell.isDestroyed() || !isShell(shell.getURL())) return;
      pending.add(contents);
      const forget = () => {
        pending.delete(contents);
        contents.removeListener('destroyed', forget);
        contents.removeListener('did-attach', forget);
      };
      contents.once('did-attach', forget);
      contents.once('destroyed', forget);
      return;
    }
    if (!['window', 'browserView'].includes(type)) return;
    const pending = new Set();
    pendingGuests.set(contents, pending);
    contents.once('will-destroy', () => {
      for (const guest of pending) closeContents(guest);
      pendingGuests.delete(contents);
    });
    const bindWindow = () => {
      if (contents.getType() !== 'window') return;
      if (tabWindows) {
        tabWindows.start(BrowserWindow.fromWebContents(contents));
        return;
      }
      if (legacyWindow) return;
      legacyWindow = BrowserWindow?.fromWebContents(contents);
      contents.setBackgroundThrottling?.(false);
      for (const name of ['focus', 'blur', 'show', 'hide', 'minimize', 'restore']) {
        legacyWindow?.on(name, () => { applyAudio(state); state.roomPlay.refresh(); });
      }
    };
    contents.once('destroyed', () => shells.delete(contents));
    contents.on('did-frame-navigate', (_, _url, _code, _text, main, process, id) => {
      if (main) frames.set(contents, { process, id });
    });
    contents.on('did-finish-load', () => {
      if (isShell(contents.getURL())) {
        bindWindow();
        const page = tabWindows?.page(contents);
        if (tabWindows && !page && !tabWindows.windowFor(contents)) return;
        shells.add(contents);
        if (!page) mainShell = contents;
        if (page) page.ready = true;
        const pageArgument = tabWindows ? JSON.stringify(page?.id ?? null) : 'undefined';
        contents.executeJavaScript(`(${mountAccounts.toString()})(${mountLocalSyncPanel.toString()}, ${mountGithubQuality.toString()}, ${mountSeckillSchedule.toString()}, ${pageArgument}, ${mountStartPage.toString()});`).catch(() => {});
        if (!page && tabWindows) {
          globalShortcut?.unregister('F11');
          globalShortcut?.register('F11', () => {
            const window = tabWindows.focused();
            if (window) window.setFullScreen(!window.isFullScreen());
          });
          syncTabs();
        }
        if (downloadNews && !scheduleTimer) {
          scheduleTimer = setInterval(() => {
            try { getSchedule().tick(); } catch (error) { console.error('[微端预约秒杀]', error.message); }
          }, 500);
          scheduleTimer.unref();
        }
      }
    });
    contents.on('will-attach-webview', (event, preferences, params) => {
      if (!isShell(contents.getURL())) return;
      bindWindow();
      const partition = params.partition || '';
      const tab = availableTabs(state).find(entry => (entry.partition || partitionFor(entry.id)) === partition);
      const allowedHost = !tabWindows || (tab?.partition ? contents === mainShell : tab?.id === tabWindows.page(contents)?.id);
      const expectedAndroidEntry = isAndroidChannel(tab?.channelId) ? pendingEntryUrls.get(tab.id) : null;
      const validEntry = expectedAndroidEntry
        ? params.src === expectedAndroidEntry && isGameURL(params.src)
        : entryChannel(params.src) === tab?.channelId;
      if (!tab || !allowedHost || state.guests.has(tab.id) || !hasGamePreload(preferences) || !validEntry) {
        event.preventDefault();
        return;
      }
      if (expectedAndroidEntry) pendingEntryUrls.delete(tab.id);
      if (![1, 3].includes(tab.channelId)) {
        preferences.nodeIntegration = false;
        preferences.enableRemoteModule = false;
        preferences.contextIsolation = true;
      }
      preferences.backgroundThrottling = false;
    });
    contents.on('did-attach-webview', (_, guest) => attach(contents, guest));
  });
  let draining = false;
  app.on('before-quit', event => {
    // A native redirect can finish before the DPAPI worker. Let queued writes
    // settle even when the user closes the client immediately after login.
    const pending = store.pendingWrites();
    if (pending && event?.preventDefault) {
      event.preventDefault();
      if (!draining) {
        draining = true;
        void pending.then(() => { draining = false; app.quit(); });
      }
      return;
    }
    clearInterval(scheduleTimer);
    androidChannels.cancelActive('微端正在退出');
    tabWindows?.dispose();
  });
  ipcMain.on(ipc.ready, event => {
    const guest = guests.get(event.sender);
    if (!fromLogin(event, guest)) { event.returnValue = false; return; }
    guest.loginReady = true;
    event.returnValue = !guest.runner && tabs().autoSave(guest.channelId);
    // In a restored webview the after-commit loader can finish after did-stop-loading.
    void loginReusedTab(guest);
  });
  ipcMain.on(ipc.save, (event, value) => {
    const guest = guests.get(event.sender);
    if (!fromLogin(event, guest) || !guest.loginReady || guest.runner || !tabs().autoSave(guest.channelId) || !validCredentials(value)) {
      event.returnValue = false;
      return;
    }
    const id = guest.channelId;
    const credentials = { username: value.username.trim(), password: value.password };
    guest.attempt = null;
    pendingLogins.delete(guest.tabId);
    const work = store.save(id, credentials).then(saved => {
      saveErrors.delete(id);
      let tabId = guest.tabId;
      if (!guest.closed && isOpen(guest) && guest.accountSave === work) {
        try {
          if (reuseAccountTab(guest, saved.id)) tabId = tabs().forAccount(id, saved.id).id;
          else tabs().link(tabId, saved.id);
          freshTabs.delete(guest.tabId);
        } catch (_) {
          notifyAll({ type: 'error', tabId, message: '密码已保存，标签关联失败。可从起始页重新启动。' });
          return;
        }
      }
      notifyAll(saved.changed ? { type: 'saved', tabId, channelId: id, id: saved.id, updated: saved.updated } : null);
    }).catch(error => {
      const message = '密码未保存。' + error.message;
      saveErrors.set(id, message);
      notifyAll({ type: 'error', tabId: guest.tabId, message });
    })
      .finally(() => {
        if (guest.accountSave !== work) return;
        guest.accountSave = null;
        if (!guest.closed && isGameURL(guest.contents.getURL())) freshTabs.delete(guest.tabId);
      });
    // Acknowledge only queuing, before the SDK can navigate away. The saved
    // notification is sent separately, after the encrypted write succeeds.
    guest.accountSave = work;
    event.returnValue = true;
  });
  ipcMain.handle('sgs-toolbox:user-settings:v1', (event, request) => {
    const guest = guests.get(event.sender);
    if (!guest || guest.closed || (guest.runner && request?.action !== 'verify-access') || !isOpen(guest) || !fromTop(event, guest.frame) ||
        !isGameURL(topFrameURL(event)) || !isGameURL(event.sender.getURL())) throw new Error('仅允许当前游戏页访问账号设置');
    if (request?.action === 'start-background') {
      const image = request.image;
      if (typeof image !== 'string' || image.length > 2400000 ||
          image && !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(image)) throw Error('起始页背景无效');
      const save = async () => {
        const file = backgroundFile();
        if (!image) return fsBackground.unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
        await fsBackground.writeFile(file + '.tmp', Buffer.from(image.slice(23), 'base64'));
        await fsBackground.rename(file + '.tmp', file);
      };
      pendingBackground = pendingBackground.then(save, save);
      return pendingBackground;
    }
    if (request?.action === 'verify-access') return verifyAccess(event.sender, request);
    return userSettings.request(event.sender, request);
  });
  ipcMain.handle(ipc.take, (event, id) => {
    const guest = guests.get(event.sender);
    if (!fromLogin(event, guest) || !guest.login || guest.login.id !== id) return null;
    const credentials = guest.login.credentials;
    guest.login.credentials = null;
    return credentials;
  });
  ipcMain.on(ipc.result, (event, id, status) => {
    const guest = guests.get(event.sender);
    if (fromLogin(event, guest) && guest.login?.id === id &&
      ['form', 'signed-in', 'agreement', 'submitted'].includes(status)) guest.login.finish(status);
  });
  ipcMain.on(ipc.authenticated, (event, id) => {
    const guest = guests.get(event.sender);
    if (!fromLogin(event, guest) || !guest.attempt || guest.attempt.id !== id || guest.attempt.until < Date.now()) {
      event.returnValue = false;
      return;
    }
    const savedId = guest.attempt.savedId;
    guest.attempt = null;
    if (guest.runner) guest.runner.authenticated = true;
    else {
      try {
        tabs().link(guest.tabId, savedId);
        freshTabs.delete(guest.tabId);
        notifyAll();
      } catch (_) {
        notifyAll({ type: 'error', tabId: guest.tabId, message: '已登录，标签关联未能保存。' });
      }
    }
    event.returnValue = true;
  });
  function reservationGuest(event) {
    const guest = guests.get(event.sender);
    return guest?.runner && !guest.closed && isOpen(guest) && isGameURL(topFrameURL(event)) ? guest.runner : null;
  }
  ipcMain.on(reservationChannel, event => {
    const runner = reservationGuest(event);
    if (!runner) { event.returnValue = null; return; }
    const ready = runner.authenticated && !runner.claimed && Date.now() < runner.buyBy;
    if (ready) runner.claimed = true;
    event.returnValue = { assignment: ready ? { id: runner.id, deadline: runner.buyBy,
      targets: runner.group.map(({ id, startsAt, target }) => ({ id, startsAt, ...target })) } : null };
  });
  ipcMain.on(reservationResult, (event, report) => {
    const runner = reservationGuest(event);
    if (!runner || runner.reload || !runner.claimed || report?.id !== runner.id || typeof report.account !== 'string' || !report.account) return;
    if (runner.player && runner.player !== report.account) { runner.reload = true; return; }
    runner.player = report.account;
    if (!Array.isArray(report.results) || report.results.length > runner.group.length) return;
    for (const result of report.results) {
      if (!runner.group.some(task => task.id === result?.id) || !terminal.has(result.status) || runner.results[result.id]) continue;
      let detail = '';
      if (typeof result.detail === 'string') detail = result.detail.slice(0, 100);
      runner.results[result.id] = { status: result.status, detail };
      try { runner.record(result.id, runner.results[result.id]); }
      catch (_) { /* The group saves the result again on completion. */ }
    }
  });
  for (const [channel, method] of [[roomPlay.state, 'update'], [roomPlay.command, 'command'], [roomPlay.result, 'result']]) {
    ipcMain.on(channel, (event, documentId, value) => {
      const guest = guests.get(event.sender);
      const url = event.senderFrame ? event.senderFrame.url : event.sender.getURL();
      if (!guest || guest.closed || !fromTop(event, guest.frame) || !isGameURL(url) ||
        !isGameURL(event.sender.getURL()) || !tabs().current().tabs.some(tab => tab.id === guest.tabId && tab.open) ||
        typeof documentId !== 'string' || !/^[0-9a-f]{32}$/.test(documentId) ||
        (method !== 'update' && guest.document !== documentId)) return;
      state.roomPlay[method](guest, value, documentId);
    });
  }
  async function savedAccounts() {
    const lists = await Promise.all(channelState().channels.filter(({ id }) => id === 1 || id === 3).map(async ({ id, name }) => {
      try { return (await store.list(id)).map(account => ({ accountId: account.id, channelId: id, channel: name, accountLabel: account.name || account.username })); }
      catch (_) { return []; }
    }));
    return lists.flat();
  }
  function beginLogin(guest, { id: savedId, username, password }) {
    return new Promise(resolve => {
      const id = randomBytes(16).toString('hex');
      const finish = status => {
        clearTimeout(timer);
        guest.login = null;
        if (status !== 'submitted') guest.attempt = null;
        resolve(status);
      };
      const timer = setTimeout(() => finish('form'), 8000);
      const now = Date.now();
      guest.attempt = { id, savedId, until: now + 5 * 60 * 1000, retryAt: now + 2000 };
      guest.login = { id, finish, credentials: { username, password } };
      try { guest.contents.send(ipc.fill, id); } catch (_) { finish('form'); }
    });
  }

  async function loginReusedTab(guest) {
    const { tabId, channelId, contents } = guest;
    const savedId = pendingLogins.get(tabId);
    const isLogin = () => guest.loginReady && !guest.closed && !contents.isDestroyed() && isOpen(guest) &&
      loginChannel(contents.getURL()) === channelId && !contents.isLoadingMainFrame();
    if (!savedId || !isLogin() || guest.login || guest.accountSave) return;
    const credentials = await store.get(channelId, savedId).catch(() => null);
    if (!isLogin() || guest.login || guest.accountSave || pendingLogins.get(tabId) !== savedId) return;
    pendingLogins.delete(tabId);
    if (!credentials) {
      notifyAll({ type: 'login', tabId, status: 'unavailable' });
      return;
    }
    const status = await beginLogin(guest, credentials);
    if (status !== 'submitted' && !guest.closed) notifyAll({ type: 'login', tabId, status });
  }

  function reuseAccountTab(guest, savedId) {
    const layout = tabs();
    const { tabId, channelId, shell } = guest;
    if (layout.current().tabs.find(tab => tab.id === tabId)?.accountId) return false;
    const target = layout.forAccount(channelId, savedId);
    if (!target || target.id === tabId) return false;
    const focus = visibleTab(shell) === tabId;
    layout.reuse(tabId, target.id, {
      activate: focus && !tabWindows?.isFloating(target.id), discard: freshTabs.has(tabId),
    });
    freshTabs.delete(tabId);
    guest.closed = true;
    const existing = state.guests.get(target.id);
    if (!existing || existing.closed || !isGameURL(existing.contents.getURL())) pendingLogins.set(target.id, savedId);
    syncTabs();
    if (focus) tabWindows?.focus(target.id, true);
    notifyAll();
    if (existing && !existing.closed) void loginReusedTab(existing);
    return true;
  }

  async function runReservations(group, { loginBy, buyBy, record }) {
    const { channelId, accountId } = group[0];
    const results = {};
    function finish(status, detail) {
      for (const task of group) results[task.id] ||= { status, detail };
      return results;
    }
    const shell = mainShell;
    const channel = channelState().channels.find(item => item.id === channelId);
    if (!shell || shell.isDestroyed() || !channel) return finish('login-failed', '微端游戏窗口或账号渠道不可用');
    const credentials = await store.get(channelId, accountId).catch(() => null);
    if (!credentials) return finish('login-failed', '保存的账号已删除或无法读取');
    const id = randomBytes(16).toString('hex');
    const runner = { id, channelId, group, buyBy, results, record, partition: `sgs-toolbox-seckill-${id}` };
    state.runners.set(id, runner);
    notify(shell);
    const wait = () => new Promise(resolve => setTimeout(resolve, 250));
    try {
      let submitted = false;
      while (Date.now() < buyBy + 1600) {
        const guest = runner.guest;
        if (shell.isDestroyed() || guest?.closed || runner.reload) return finish('interrupted', '执行页面已关闭或重载，购买结果需在游戏内核实');
        if (!runner.player && Date.now() >= loginBy) {
          if (guest && isGameURL(guest.contents.getURL()) && runner.claimed) return finish('plugin-failed', '自动秒杀插件未就绪，请检查是否已安装并更新');
          return finish('login-failed', channelId === 3 ? '4399 未完成账号验证或进入「三国杀OL」服务器' : '未能确认登录游戏，可能需要处理验证码或重新保存账号');
        }
        if (guest?.loginReady && !submitted && !guest.contents.isLoadingMainFrame() && loginChannel(guest.contents.getURL()) === channelId) {
          const status = await beginLogin(guest, credentials);
          if (status !== 'submitted' && !runner.authenticated) return finish('login-failed',
            status === 'agreement' ? '登录页协议状态未确认' : '未能提交登录，可能需要处理验证码或重新保存账号');
          submitted = true;
        }
        if (group.every(task => results[task.id])) return results;
        await wait();
      }
      return finish('interrupted', '插件未返回最终结果，购买结果需在游戏内核实');
    } finally {
      state.runners.delete(id);
      notify(shell);
    }
  }

  function getSchedule() {
    if (!schedule) schedule = createSchedule({ directory: app.getPath('userData'), download: downloadNews, run: runReservations,
      accountList: savedAccounts, notify: () => notifyAll({ type: 'seckill-schedule' }) });
    return schedule;
  }
  function canManage(shell, id) {
    if (!tabWindows) return true;
    const source = tabWindows.page(shell);
    return source?.floating ? id === source.id : !tabWindows.isFloating(id);
  }
  async function moveWindow(shell, id, action) {
    if (!tabWindows || !canManage(shell, id) || !tabs().current().tabs.some(tab => tab.open && tab.id === id)) {
      throw new Error('标签页不可移动');
    }
    tabWindows.stopPreview(shell, id);
    if (!tabWindows.isFloating(id)) {
      if (!tabWindows.detach(id)) throw new Error('标签页尚未就绪');
      return;
    }
    const point = action === 'tabs:drop-window' ? tabWindows.mergePoint() : null;
    if (!point && action === 'tabs:drop-window') return;
    const target = point && await tabWindows.visible()?.executeJavaScript(`window.__SGS_TAB_DROP_TARGET__?.(${point.x}, ${point.y})`).catch(() => null);
    if (!tabWindows.isFloating(id) || !tabs().current().tabs.some(tab => tab.open && tab.id === id)) return;
    if (target?.id && canManage(mainShell, target.id) && tabs().current().tabs.some(tab => tab.id === target.id && tab.open) &&
        ['before', 'after'].includes(target.side)) tabs().move(id, target.id, target.side);
    tabs().select(id);
    tabWindows.merge(id);
  }
  async function handle(event, request) {
    const shell = event.sender;
    if (!shells.has(shell) || !fromTop(event, frames.get(shell)) || !isShell(shell.getURL()) ||
      (event.senderFrame && !isShell(event.senderFrame.url))) throw new Error('仅允许微端外壳管理游戏标签和账号');
    if (request.action === 'accounts:background') {
      await pendingBackground.catch(() => {});
      try {
        const file = backgroundFile();
        if ((await fsBackground.stat(file)).size > 1800000) return '';
        return 'data:image/jpeg;base64,' + await fsBackground.readFile(file, 'base64');
      } catch { return ''; }
    }
    if (['seckill:list', 'seckill:add', 'seckill:refresh', 'seckill:cancel'].includes(request.action) && downloadNews) return getSchedule().handle(request);
    if (request.action.startsWith('android:')) {
      const result = await androidChannels.handle(request);
      if (request.action === 'android:delete' && result) {
        tabs().unlink(request.channel, result);
        notifyAll({ type: 'accounts-changed' });
      } else if (request.action === 'android:rename') {
        notifyAll({ type: 'accounts-changed' });
      }
      return result;
    }
    if (request.action === 'tabs:room-switch') return state.roomPlay.cycle();
    if (request.action === 'tabs:room-mulligan') return state.roomPlay.refreshOtherHand();
    const layout = tabs();
    if (request.action === 'tabs:preview-start' && tabWindows) {
      const id = request.tabId;
      if (!canManage(shell, id)) return;
      const title = typeof request.title === 'string' ? request.title.slice(0, 96) : '';
      tabWindows.startPreview(shell, id, title, () => {
        const guest = state.guests.get(id);
        return guest && !guest.closed ? guest.contents : null;
      });
      return;
    }
    if (request.action === 'tabs:preview-stop' && tabWindows) {
      tabWindows.stopPreview(shell, request.tabId);
      return;
    }
    if (request.action === 'tabs:window-control' && tabWindows) {
      const window = tabWindows.windowFor(shell);
      if (!window || window.isDestroyed()) return false;
      if (request.control === 'min') window.minimize();
      if (request.control === 'max') window.isMaximized() ? window.unmaximize() : window.maximize();
      if (request.control === 'close') {
        if (window === tabWindows.main() && dialog) {
          const { response } = await dialog.showMessageBox(window, {
            type: 'warning', title: '提示', message: '是否确定退出游戏', buttons: ['ok', 'cancel'], cancelId: 1
          });
          if (response !== 0 || window.isDestroyed()) return false;
        }
        window.close();
      }
      if (request.control === 'fullscreen') window.setFullScreen(!window.isFullScreen());
      return true;
    }
    if (request.action === 'tabs:shown') {
      if (request.tabId !== layout.current().active) return false;
      state.shownTab = request.tabId;
      applyAudio(state);
      return true;
    }
    if (request.action === 'tabs:audio') return layout.current().audioMode;
    if (request.action === 'tabs:startup') return layout.current().startupMode;
    if (request.action === 'tabs:set-startup') {
      layout.setStartupMode(request.mode);
      notifyAll({ type: 'preferences', startupMode: layout.current().startupMode });
      return layout.current().startupMode;
    }
    if (request.action === 'tabs:set-audio') {
      layout.setAudioMode(request.mode);
      applyAudio(state);
      notifyAll({ type: 'preferences', audioMode: layout.current().audioMode });
      return layout.current().audioMode;
    }
    const changes = ['tabs:create', 'tabs:select', 'tabs:close', 'tabs:move', 'tabs:toggle-window', 'tabs:drop-window'];
    if (changes.includes(request.action) && request.action !== 'tabs:create' && !canManage(shell, request.tabId)) throw new Error('标签页已移到其他窗口');
    if (request.action === 'tabs:create') {
      if (isAndroidChannel(request.channelId)) throw new Error('安卓渠道请通过起始页登录');
      const primary = layout.current().tabs.find(tab => tab.id === MAIN_TAB && !tab.open &&
        !tab.accountId && tab.channelId === request.channelId);
      if (primary) layout.select(primary.id);
      else freshTabs.add(layout.create(request.channelId).active);
      if (tabWindows?.page(shell)?.floating) tabWindows.main().show();
    }
    if (request.action === 'tabs:select') {
      const targetTab = layout.current().tabs.find(entry => entry.id === request.tabId);
      if (!targetTab?.open) {
        throw new Error('标签已关闭，请从起始页重新进入');
      }
      if (!tabWindows?.isFloating(request.tabId)) layout.select(request.tabId);
    }
    if (request.action === 'tabs:close') closeTab(request.tabId);
    if (request.action === 'tabs:move') {
      if (!canManage(shell, request.targetId)) throw new Error('排序位置已改变');
      layout.move(request.tabId, request.targetId, request.side);
    }
    if (request.action === 'tabs:toggle-window' || request.action === 'tabs:drop-window') await moveWindow(shell, request.tabId, request.action);
    if (request.action === 'tabs:list' || changes.includes(request.action)) {
      if (request.action !== 'tabs:list') {
        syncTabs();
        if (request.action === 'tabs:select') tabWindows?.focus(request.tabId, true);
        if (tabWindows) notifyAll();
      }
      const { channels } = channelState();
      const rows = new Map(await Promise.all(channels.filter(managesAccounts).map(async ({ id }) => [id, await store.list(id).catch(() => [])])));
      const androidAccounts = await androidChannels.store.listPublic().catch(() => []);
      const page = tabWindows?.page(shell);
      return { active: visibleTab(shell), channels,
        startupMode: layout.current().startupMode, audioMode: layout.current().audioMode,
        androidChannels: ANDROID_CHANNELS.map(({ id, name }) => ({ id, name })),
        roomRoster: state.roomPlay.roster(),
        floating: page?.floating === true, fullscreen: tabWindows?.windowFor(shell)?.isFullScreen() === true,
        maximized: tabWindows?.windowFor(shell)?.isMaximized() === true,
        retiring: [...state.guests.values()].filter(guest => guest.closed).map(guest => guest.tabId),
        runners: tabWindows && shell !== mainShell ? [] : [...state.runners.values()].map(({ id, channelId, partition }) => ({ id, channelId, partition, open: true })),
        tabs: layout.current().tabs.filter(tab => tab.open && canManage(shell, tab.id)).map(({ id, channelId, open, accountId: savedId }) => {
        const account = isAndroidChannel(channelId)
          ? androidAccounts.find(entry => entry.channel === channelId && entry.tabKey === savedId)
          : rows.get(channelId)?.find(entry => entry.id === savedId);
        return {
          id, channelId, open, login: open && onLoginPage(state.guests.get(id)),
          accountId: savedId || null,
          androidAccountId: isAndroidChannel(channelId) ? (account?.id || null) : null,
          entryUrl: open && isAndroidChannel(channelId) ? (pendingEntryUrls.get(id) || '') : '',
          label: isAndroidChannel(channelId) ? (account?.title || '') : (account?.name || account?.username || '')
        };
      }) };
    }
    const active = visibleTab(shell);
    const tab = layout.current().tabs.find(entry => entry.id === active && entry.open);
    const guest = state.guests.get(active);
    const login = () => tab && guest?.loginReady && visibleTab(shell) === active && onLoginPage(guest);
    const channels = channelState().channels.filter(managesAccounts);
    if (request.action === 'accounts:list') {
      const groups = await Promise.all(channels.map(async ({ id, name }) => {
        const group = { id, name, autoSave: layout.autoSave(id), saveError: saveErrors.get(id) || '' };
        try { return { ...group, accounts: await store.list(id) }; }
        catch (_) { return { ...group, accounts: [], unavailable: true }; }
      }));
      return { active, channelId: tab?.channelId, accountId: tab?.accountId, login: !!login(), groups };
    }
    const { channelId, id: savedId } = request;
    if (!channels.some(channel => channel.id === channelId)) throw new Error('账号渠道无效');
    if (request.action === 'accounts:auto-save') {
      layout.setAutoSave(channelId, request.enabled);
      for (const item of state.guests.values()) {
        if (item.channelId === channelId && !item.closed && !item.runner && item.loginReady) {
          try { item.contents.send(ipc.autoSave, request.enabled); } catch (_) { /* closing */ }
        }
      }
      notifyAll({ type: 'accounts-changed' });
      return layout.autoSave(channelId);
    }
    if (request.action === 'accounts:add') {
      const result = await store.add(channelId, request);
      saveErrors.delete(channelId);
      notifyAll({ type: 'accounts-changed' });
      return result;
    }
    if (typeof savedId !== 'string' || !accountId.test(savedId)) throw new Error('账号标识无效');
    if (request.action === 'accounts:delete') {
      await store.remove(channelId, savedId);
      for (const entry of layout.current().tabs) {
        if (entry.channelId !== channelId) continue;
        if (pendingLogins.get(entry.id) === savedId) pendingLogins.delete(entry.id);
        const current = state.guests.get(entry.id);
        if (current?.attempt?.savedId === savedId) {
          current.attempt = null;
          current.login?.finish('unavailable');
        }
      }
      layout.unlink(channelId, savedId);
      notifyAll({ type: 'accounts-changed' });
      return;
    }
    if (request.action === 'accounts:rename' || request.action === 'accounts:edit') {
      const result = await store.edit(channelId, savedId, request.name, request.action === 'accounts:edit' ? request.password : undefined);
      if (result.changed && request.password !== undefined) saveErrors.delete(channelId);
      // Allow an immediate retry after correcting a rejected password. Keep the
      // failed attempt as a way to find its tab until the new attempt begins.
      if (result.changed && request.action === 'accounts:edit' && request.password !== undefined) {
        for (const current of state.guests.values()) {
          if (current.channelId === channelId && current.attempt?.savedId === savedId) current.attempt.retryAt = 0;
        }
      }
      notifyAll({ type: 'accounts-changed' });
      return result;
    }
    if (request.action === 'accounts:launch') {
      const credentials = await store.get(channelId, savedId);
      if (!credentials) throw new Error('此账号已删除或无法读取');
      const existingTab = layout.forAccount(channelId, savedId) || layout.current().tabs.find(entry => {
        if (!entry.open || entry.channelId !== channelId) return false;
        const attempt = state.guests.get(entry.id)?.attempt;
        return pendingLogins.get(entry.id) === savedId || (attempt?.savedId === savedId && attempt.until > Date.now());
      });
      if (existingTab) {
        const existingGuest = state.guests.get(existingTab.id);
        if (!existingTab.open || !existingGuest || existingGuest.closed ||
            (onLoginPage(existingGuest) && !existingGuest.login && !existingGuest.accountSave &&
             !(existingGuest.attempt?.savedId === savedId && existingGuest.attempt.retryAt > Date.now()))) {
          pendingLogins.set(existingTab.id, savedId);
        }
        selectTab(existingTab.id);
        notifyAll({ type: 'tab-opened', tabId: existingTab.id });
        if (existingGuest && !existingGuest.closed) void loginReusedTab(existingGuest);
        return 'launched';
      }
      const created = layout.create(channelId).active;
      freshTabs.add(created);
      pendingLogins.set(created, savedId);
      syncTabs();
      tabWindows?.focus(created, true);
      notifyAll({ type: 'tab-opened', tabId: created });
      return 'launched';
    }
    if (request.action !== 'accounts:login') throw new Error('未知的账号操作');
    if (request.tabId !== active || tab?.channelId !== channelId) throw new Error('请先切换到同渠道的账号标签');
    if (!login() || guest.login || guest.accountSave) return 'form';
    if (tab.accountId && tab.accountId !== savedId) return 'different-account';
    const credentials = await store.get(channelId, savedId);
    if (!credentials || !login() || guest.login || guest.accountSave) return 'form';
    if (reuseAccountTab(guest, savedId)) return 'reused';
    return beginLogin(guest, credentials);
  }
  // A managed BrowserView keeps its own shell (and draft) when parked, detached
  // or merged. Only the legacy single shell switches between multiple guests.
  function toolsVisible(shell) {
    return !tabWindows || tabWindows.page(shell)?.floating || tabWindows.visible() === shell;
  }
  function toolsOpenTabs(shell) {
    const owner = tabWindows?.page(shell);
    return tabs().current().tabs.filter(tab => tab.open && (!tabWindows || owner?.id === tab.id)).map(tab => tab.id);
  }
  return { handle, toolsVisible, toolsOpenTabs,
    isUserGame(contents) {
      const guest = guests.get(contents);
      return !!guest && !guest.runner && !guest.closed && isOpen(guest);
    },
    toolsMain: shell => !tabWindows?.page(shell)?.floating, pendingAccountSave: contents => guests.get(contents)?.accountSave,
    windowFor: shell => tabWindows?.windowFor(shell), toolsGuest(shell, tabId) {
    const layout = tabs().current();
    const id = tabId ?? visibleTab(shell);
    const guest = shells.has(shell) && canManage(shell, id) ? state.guests.get(id) : null;
    const contents = guest?.contents;
    return { id, contents: contents && !guest.closed && !contents.isDestroyed() &&
      layout.tabs.some(tab => tab.id === id && tab.open) && isGameURL(contents.getURL()) ? contents : null };
  }, tabId: contents => {
    const guest = guests.get(contents);
    if (!guest || guest.closed || !isOpen(guest)) return null;
    return guest.tabId;
  } };
}

module.exports = { register, loginChannel, channelURL, readTabs };
