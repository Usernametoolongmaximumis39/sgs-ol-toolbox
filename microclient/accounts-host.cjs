'use strict';

const path = require('path');
const { fileURLToPath } = require('url');
const { randomBytes } = require('crypto');
const { createStore } = require('./accounts-store.cjs');
const { loginChannel, ipc, validCredentials, partnerClassicEntry, partnerServerEntry, resumePartnerSession } = require('./account-pages.cjs');
const { CLASSIC_ENTRY, isRemasteredPage } = require('../src/core/official-entry-page.js');
const { switchToClassic } = require('../src/core/classic-version-switch.js');
const { mountAccounts } = require('./accounts-shell.cjs');
const { mountLocalSyncPanel, mountGithubQuality } = require('./local-sync-shell.cjs');
const { MAIN_TAB, accountId, partitionFor, readTabs, createTabs } = require('./tabs-state.cjs');
const { roomPlay, createRoomPlay } = require('./room-play-host.cjs');
const { createSchedule, terminal } = require('./seckill-schedule.cjs');
const { mountSeckillSchedule } = require('./seckill-shell.cjs');

function isRemasteredURL(value) {
  try {
    const location = new URL(value);
    if (!['https:', 'http:'].includes(location.protocol) || location.hostname !== 'web.sanguosha.com') return false;
    return isRemasteredPage({ location });
  } catch (_) { return false; }
}

function register({ app, BrowserWindow, ipcMain, session, channelState, shellFile, isGameURL, topFrameURL, downloadNews }) {
  const shells = new WeakMap();
  const guests = new WeakMap();
  const store = createStore(() => app.getPath('userData'));
  const reservationChannel = 'sgs-toolbox:seckill-reservation:v1';
  const reservationResult = 'sgs-toolbox:seckill-reservation-result:v1';
  let schedule, scheduleTimer, mainShell;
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
      isOpen(guest);
  }
  function isOpen(guest) {
    return guest.runner ? shells.get(guest.shell)?.runners.get(guest.tabId) === guest.runner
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
      guest.frame = { process, id };
      if (runner?.claimed) runner.reload = true;
      state.roomPlay.clear(guest);
    });
    contents.on('did-frame-navigate', (_, url, _code, _text, main, process, id) => {
      if (!main) return;
      guest.frame = { process, id };
      const remastered = isRemasteredURL(url);
      if (remastered) {
        const official = guest.channelId === 1 ? CLASSIC_ENTRY : null;
        const partner = guest.channelId === 3 ? partnerClassicEntry : null;
        void contents.executeJavaScript(`(${switchToClassic})(window,${JSON.stringify(official)},${JSON.stringify(partner)});`).catch(() => {});
      } else if (wasRemastered && guest.channelId === 3 && url === partnerClassicEntry) {
        void contents.executeJavaScript(`(${resumePartnerSession})(window,${JSON.stringify(partnerClassicEntry)},${partnerServerEntry});`).catch(() => {});
      }
      wasRemastered = remastered;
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
    const state = { guests: new Map(), runners: new Map(), frame: null, preload: null, window: null, shownTab: null };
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
        mainShell = contents;
        contents.executeJavaScript(`(${mountAccounts.toString()})(${mountLocalSyncPanel.toString()}, ${mountGithubQuality.toString()}, ${mountSeckillSchedule.toString()});`).catch(() => {});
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
      const partition = params.partition || '';
      const tab = availableTabs(state).find(entry => (entry.partition || partitionFor(entry.id)) === partition);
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
  app.on('before-quit', () => clearInterval(scheduleTimer));
  ipcMain.on(ipc.save, (event, value) => {
    const guest = guests.get(event.sender);
    if (!fromLogin(event, guest) || guest.runner || !validCredentials(value)) return;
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
  ipcMain.on(ipc.authenticated, (event, id) => {
    const guest = guests.get(event.sender);
    if (!fromLogin(event, guest) || guest.attempt !== id) { event.returnValue = false; return; }
    if (guest.runner) guest.runner.authenticated = true;
    guest.attempt = null;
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
      shells.get(guest.shell)?.roomPlay[method](guest, value, documentId);
    });
  }
  async function savedAccounts() {
    const lists = await Promise.all(channelState().channels.map(async ({ id, name }) => {
      try { return (await store.list(id)).map(account => ({ accountId: account.id, channelId: id, channel: name, accountLabel: account.name || account.username })); }
      catch (_) { return []; }
    }));
    return lists.flat();
  }
  function beginLogin(guest, { username, password }) {
    return new Promise(resolve => {
      const id = randomBytes(16).toString('hex');
      const finish = status => {
        clearTimeout(timer);
        guest.login = null;
        if (status !== 'submitted') guest.attempt = null;
        resolve(status);
      };
      const timer = setTimeout(() => finish('form'), 8000);
      guest.attempt = id;
      guest.login = { id, finish, credentials: { username, password } };
      try { guest.contents.send(ipc.fill, id); } catch (_) { finish('form'); }
    });
  }

  async function runReservations(group, { loginBy, buyBy, record }) {
    const { channelId, accountId } = group[0];
    const results = {};
    function finish(status, detail) {
      for (const task of group) results[task.id] ||= { status, detail };
      return results;
    }
    const shell = mainShell;
    const state = shells.get(shell);
    const channel = channelState().channels.find(item => item.id === channelId);
    if (!state || shell.isDestroyed() || !channel) return finish('login-failed', '微端游戏窗口或账号渠道不可用');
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
        if (guest && !submitted && !guest.contents.isLoadingMainFrame() && loginChannel(guest.contents.getURL()) === channelId) {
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
      accountList: savedAccounts, notify: () => mainShell && notify(mainShell, { type: 'seckill-schedule' }) });
    return schedule;
  }
  async function handle(event, request) {
    const state = shells.get(event.sender);
    if (!state || !fromTop(event, state.frame) || !isShell(event.sender.getURL()) ||
      (event.senderFrame && !isShell(event.senderFrame.url))) throw new Error('仅允许微端外壳管理游戏标签和账号');
    if (['seckill:list', 'seckill:add', 'seckill:refresh', 'seckill:cancel'].includes(request.action) && downloadNews) return getSchedule().handle(request);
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
      return { active, channels, primaryReady: state.guests.has(MAIN_TAB), roomRoster: state.roomPlay.roster(),
        runners: [...state.runners.values()].map(({ id, channelId, partition }) => ({ id, channelId, partition, open: true })),
        tabs: entries.map(({ id, channelId, open, accountId: savedId }) => {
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
    const status = await beginLogin(guest, { username: credentials.username, password: credentials.password });
    if (status === 'submitted') {
      try { layout.link(tab.id, savedId); } catch (_) { return 'form'; }
      notify(guest.shell);
    }
    return status;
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
    if (!guest || guest.closed || !isOpen(guest)) return null;
    return guest.tabId;
  } };
}

module.exports = { register, loginChannel, readTabs };
