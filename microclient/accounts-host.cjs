'use strict';

const path = require('path');
const { fileURLToPath } = require('url');
const { randomBytes } = require('crypto');
const { createStore } = require('./accounts-store.cjs');
const { loginChannel, ipc, validCredentials } = require('./account-pages.cjs');
const { mountAccounts } = require('./accounts-shell.cjs');
const { mountLocalSyncPanel, mountGithubQuality } = require('./local-sync-shell.cjs');
const { MAIN_TAB, accountId, partitionFor, readTabs, createTabs } = require('./tabs-state.cjs');
const { roomPlay, createRoomPlay } = require('./room-play-host.cjs');

function register({ app, BrowserWindow, ipcMain, session, channelState, shellFile, isGameURL }) {
  const shells = new WeakMap();
  const guests = new WeakMap();
  const store = createStore(() => app.getPath('userData'));
  let profiles;
  const tabs = () => {
    if (!profiles) {
      const { channels, running } = channelState();
      profiles = createTabs(app.getPath('userData'), channels, running);
    }
    return profiles;
  };

  function isShell(value) {
    try { return path.resolve(fileURLToPath(value)).toLowerCase() === shellFile.toLowerCase(); }
    catch (_) { return false; }
  }
  function fromTop(event, frame) {
    if (event.senderFrame) return !event.senderFrame.parent;
    return frame && event.frameId === frame.id && event.sender.getProcessId() === frame.process;
  }
  function fromLogin(event, guest) {
    const url = event.senderFrame ? event.senderFrame.url : event.sender.getURL();
    return guest && !guest.closed && fromTop(event, guest.frame) && loginChannel(url) === guest.channelId &&
      tabs().current().tabs.some(tab => tab.id === guest.tabId && tab.open);
  }
  function notify(shell, detail = null) {
    if (!shell.isDestroyed() && isShell(shell.getURL())) {
      const script = `window.dispatchEvent(new CustomEvent('sgs-toolbox-accounts-state', {detail:${JSON.stringify(detail)}}))`;
      return shell.executeJavaScript(script).catch(() => {});
    }
  }
  function applyAudio(state) {
    const { audioMode, tabs: entries } = tabs().current();
    const activeId = audioMode === 'active' && state.window?.isFocused() &&
      state.window.isVisible() && !state.window.isMinimized() ? state.shownTab : null;
    const open = new Set(entries.filter(tab => tab.open).map(tab => tab.id));
    for (const { tabId, contents } of state.guests.values()) {
      const audible = open.has(tabId) && (audioMode === 'all' || (audioMode === 'first' && tabId === MAIN_TAB) || tabId === activeId);
      const muted = !audible;
      if (!contents.isDestroyed() && contents.isAudioMuted() !== muted) contents.setAudioMuted(muted);
    }
  }
  function attach(shell, state, contents) {
    if (!isShell(shell.getURL())) return;
    const tab = tabs().current().tabs.find(entry => entry.open && contents.session === session.fromPartition(partitionFor(entry.id)));
    if (!tab || state.guests.has(tab.id)) return;
    const guest = { contents, shell, tabId: tab.id, channelId: tab.channelId, frame: null, login: null, closed: false };
    state.guests.set(tab.id, guest);
    guests.set(contents, guest);
    contents.setBackgroundThrottling?.(false);
    applyAudio(state);
    contents.prependListener('new-window', (_event, _url, _name, _disposition, options) => {
      if (!options) return;
      // The stock shell handles the popup. Keep its cookies in the opener's session.
      options.webPreferences = { ...options.webPreferences, partition: partitionFor(tab.id) };
      delete options.webPreferences.session;
    });
    contents.on('did-start-navigation', (_, _url, inPlace, main, process, id) => {
      if (!main || inPlace) return;
      guest.frame = { process, id };
      state.roomPlay.clear(guest);
    });
    contents.on('did-frame-navigate', (_, _url, _code, _text, main, process, id) => {
      if (!main) return;
      guest.frame = { process, id };
      notify(shell);
    });
    contents.once('destroyed', () => {
      guest.closed = true;
      if (guest.login) guest.login.finish('form');
      if (state.guests.get(tab.id) === guest) state.guests.delete(tab.id);
      state.roomPlay.clear(guest);
      notify(shell);
    });
    notify(shell);
  }
  app.on('web-contents-created', (_, contents) => {
    if (contents.getType() !== 'window') return;
    const state = { guests: new Map(), frame: null, preload: null, window: null, shownTab: null };
    state.roomPlay = createRoomPlay({ state, current: () => tabs().current(),
      select: id => { tabs().select(id); applyAudio(state); },
      ready: guest => !guest.closed && !guest.contents.isDestroyed() && isGameURL(guest.contents.getURL()),
      roster: rows => notify(contents, { type: 'room-roster', rows }),
      notify: tabId => {
        void notify(contents, { type: 'room-switch', tabId })?.then(() => {
          const guest = state.guests.get(tabId);
          if (tabs().current().active === tabId && state.window?.isFocused() && guest && !guest.closed && !guest.contents.isDestroyed()) {
            guest.contents.focus?.();
          }
        }).catch(() => {});
      },
    });
    shells.set(contents, state);
    contents.on('did-frame-navigate', (_, _url, _code, _text, main, process, id) => {
      if (main) state.frame = { process, id };
    });
    contents.on('did-finish-load', () => {
      if (isShell(contents.getURL())) {
        contents.executeJavaScript(`(${mountAccounts.toString()})(${mountLocalSyncPanel.toString()}, ${mountGithubQuality.toString()});`).catch(() => {});
      }
    });
    contents.on('will-attach-webview', (event, preferences, params) => {
      if (!isShell(contents.getURL())) return;
      const partition = params.partition || '';
      const tab = tabs().current().tabs.find(entry => entry.open && partitionFor(entry.id) === partition);
      if (!tab || state.guests.has(tab.id) || (tab.id !== MAIN_TAB &&
        (!state.preload || preferences.preloadURL !== state.preload || loginChannel(params.src) !== tab.channelId))) {
        event.preventDefault();
        return;
      }
      if (tab.id === MAIN_TAB) state.preload = preferences.preloadURL;
      if (!state.window) {
        state.window = BrowserWindow.fromWebContents(contents);
        contents.setBackgroundThrottling?.(false);
        for (const name of ['focus', 'blur', 'show', 'hide', 'minimize', 'restore']) {
          state.window?.on(name, () => { applyAudio(state); state.roomPlay.refresh(); });
        }
      }
      preferences.backgroundThrottling = false;
    });
    contents.on('did-attach-webview', (_, guest) => attach(contents, state, guest));
  });
  ipcMain.on(ipc.save, (event, value) => {
    const guest = guests.get(event.sender);
    if (!fromLogin(event, guest) || !validCredentials(value)) return;
    const id = guest.channelId;
    const credentials = { username: id === 3 ? value.username.trim() : value.username, password: value.password };
    store.save(id, credentials).then(saved => {
      tabs().link(guest.tabId, saved.id);
      notify(guest.shell, saved.changed ? { type: 'saved', tabId: guest.tabId, channelId: id, id: saved.id, updated: saved.updated } : null);
    }).catch(() => notify(guest.shell, { type: 'error', tabId: guest.tabId }));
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
  for (const [channel, method] of [[roomPlay.state, 'update'], [roomPlay.command, 'command'], [roomPlay.result, 'result']]) {
    ipcMain.on(channel, (event, documentId, value) => {
      const guest = guests.get(event.sender);
      const url = event.senderFrame ? event.senderFrame.url : event.sender.getURL();
      if (!guest || guest.closed || !fromTop(event, guest.frame) || !isGameURL(url) ||
        !isGameURL(event.sender.getURL()) || !tabs().current().tabs.some(tab => tab.id === guest.tabId && tab.open) ||
        typeof documentId !== 'string' || !/^[0-9a-f]{32}$/.test(documentId) ||
        (method !== 'update' && guest.document !== documentId)) return;
      shells.get(guest.shell)?.roomPlay[method](guest, value, documentId);
    });
  }
  async function handle(event, request) {
    const state = shells.get(event.sender);
    if (!state || !fromTop(event, state.frame) || !isShell(event.sender.getURL()) ||
      (event.senderFrame && !isShell(event.senderFrame.url))) throw new Error('仅允许微端外壳管理游戏标签和账号');
    if (request.action === 'tabs:room-switch') return state.roomPlay.cycle();
    if (request.action === 'tabs:room-mulligan') return state.roomPlay.refreshOtherHand();
    const layout = tabs();
    if (request.action === 'tabs:shown') {
      if (request.tabId !== layout.current().active) return false;
      state.shownTab = request.tabId;
      applyAudio(state);
      return true;
    }
    if (request.action === 'tabs:audio') return layout.current().audioMode;
    if (request.action === 'tabs:set-audio') {
      layout.setAudioMode(request.mode);
      applyAudio(state);
      return layout.current().audioMode;
    }
    if (request.action === 'tabs:create') layout.create(request.channelId);
    if (request.action === 'tabs:select') layout.select(request.tabId);
    if (request.action === 'tabs:close') layout.close(request.tabId);
    const { active, tabs: entries } = layout.current();
    if (['tabs:list', 'tabs:create', 'tabs:select', 'tabs:close'].includes(request.action)) {
      if (request.action !== 'tabs:list') { applyAudio(state); state.roomPlay.refresh(); }
      const { channels } = channelState();
      const rows = new Map(await Promise.all(channels.map(async ({ id }) => [id, await store.list(id).catch(() => [])])));
      return { active, channels, primaryReady: state.guests.has(MAIN_TAB), roomRoster: state.roomPlay.roster(), tabs: entries.map(({ id, channelId, open, accountId: savedId }) => {
        const account = rows.get(channelId)?.find(entry => entry.id === savedId);
        return { id, channelId, open, label: account?.name || account?.username || '' };
      }) };
    }
    const tab = entries.find(entry => entry.id === active && entry.open);
    const guest = state.guests.get(active);
    const login = () => tab && guest && !guest.closed && layout.current().active === active && loginChannel(guest.contents.getURL()) === tab.channelId;
    const { channels } = channelState();
    if (request.action === 'accounts:list') {
      const groups = await Promise.all(channels.map(async ({ id, name }) => {
        try { return { id, name, accounts: await store.list(id) }; }
        catch (_) { return { id, name, accounts: [], unavailable: true }; }
      }));
      return { active, channelId: tab?.channelId, login: !!login(), groups };
    }
    const { channelId, id: savedId } = request;
    if (!channels.some(channel => channel.id === channelId)) throw new Error('账号渠道无效');
    if (typeof savedId !== 'string' || !accountId.test(savedId)) throw new Error('账号标识无效');
    if (request.action === 'accounts:delete') {
      await store.remove(channelId, savedId);
      layout.unlink(channelId, savedId);
      return;
    }
    if (request.action === 'accounts:rename') return store.rename(channelId, savedId, request.name);
    if (request.action !== 'accounts:login') throw new Error('未知的账号操作');
    if (request.tabId !== active || tab?.channelId !== channelId) throw new Error('请先切换到同渠道的账号标签');
    if (!login() || guest.login) return 'form';
    if (tab.accountId && tab.accountId !== savedId) return 'different-account';
    const credentials = await store.get(channelId, savedId);
    if (!credentials || !login() || guest.login) return 'form';
    return new Promise(resolve => {
      const id = randomBytes(16).toString('hex');
      const { username, password } = credentials;
      const finish = status => {
        clearTimeout(timer);
        guest.login = null;
        if (status === 'submitted') {
          try { layout.link(tab.id, savedId); } catch (_) { status = 'form'; }
          notify(guest.shell);
        }
        resolve(status);
      };
      const timer = setTimeout(() => finish('form'), 8000);
      guest.login = { id, finish, credentials: { username, password } };
      try { guest.contents.send(ipc.fill, id); } catch (_) { finish('form'); }
    });
  }
  return { handle, toolsGuest(shell, tabId) {
    const layout = tabs().current();
    const id = tabId ?? layout.active;
    const guest = shells.get(shell)?.guests.get(id);
    const contents = guest?.contents;
    return { id, contents: contents && !guest.closed && !contents.isDestroyed() &&
      layout.tabs.some(tab => tab.id === id && tab.open) && isGameURL(contents.getURL()) ? contents : null };
  }, tabId: contents => {
    const guest = guests.get(contents);
    if (!guest || guest.closed || !tabs().current().tabs.some(tab => tab.id === guest.tabId && tab.open)) return null;
    return guest.tabId;
  } };
}

module.exports = { register, loginChannel, readTabs };
