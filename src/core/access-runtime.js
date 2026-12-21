import { offlineDecision, hold, settle } from './access-offline.js';
import { verifyRuntime, ACCESS_KEY, knownDenial, rememberDenial } from './access-check.js';
import { accessNotice } from './access-notice.js';
import { createGameAdapter } from './game.js';
import { readNativeAccount } from './plugin-native.js';
import { readLoginReply } from './session.js';
import { publicUserCode } from '../shared/public-sync-account.js';
import { officialEntryPage } from './official-entry-page.js';
import { ResourceScope } from './resources.js';

// Keep only native identity observation outside the revocable runtime.
// Do not look at console messages, a viewed player, or saved account lists.
function observePlayer(win, scope, changed) {
  const game = createGameAdapter(win, null, null, { watchScene: false, nativeOnly: true });
  const caller = {};
  let proxy, login, loggedOut = false;
  function forget() {
    login = null;
    loggedOut = true;
    changed();
  }
  function received(packet) {
    const next = readLoginReply(proxy, packet);
    if (next === undefined) return;
    login = next;
    loggedOut = !next;
    changed();
  }
  const events = [['ClientLoginRep', received], ['ClientLogoutRep', forget], ['close', forget]];
  function detach() {
    for (const [name, fn] of events) {
      try { proxy?.off(name, caller, fn); } catch {}
    }
  }
  scope.add(detach);
  function getLogin(target) {
    return login && target === login.proxy && target.ConnectedSucess1 === true && target.ConnId === login.connection
      ? login.account : null;
  }
  function code() {
    let result = '';
    game.withSceneCycle(() => {
      const target = game.getServerProxy();
      if (proxy !== target) {
        detach();
        proxy = target;
        login = null;
        loggedOut = false;
        if (typeof proxy?.on === 'function' && typeof proxy?.off === 'function') {
          for (const [name, fn] of events) proxy.on(name, caller, fn);
        }
      }
      if (loggedOut || proxy?.ConnectedSucess1 === false) return;
      const account = getLogin(proxy);
      const self = publicUserCode(readNativeAccount({ game }).id);
      if (login && (!account || (self && publicUserCode(account.id) !== self))) return;
      result = account ? publicUserCode(account.id) : self;
    });
    return result;
  }
  return { code, getLogin, prompt(text) {
    const dispatcher = game.getDispatcher();
    if (typeof dispatcher?.ShowTextPrompt !== 'function') return false;
    dispatcher.ShowTextPrompt(text);
    return true;
  } };
}

export function guardToolbox(win, api, start, microclient = false, port, policy) {
  const page = officialEntryPage(win);
  // Entry-only documents have already passed the device check in userscript.js.
  // The offline rehearsal hosts never send their synthetic accounts.
  if (page === 'portal' || page === 'classicPortal' ||
      (win.location.protocol === 'file:' && win.__SGS_TOOLBOX_DEMO__) ||
      ['127.0.0.1', 'localhost', '[::1]'].includes(win.location.hostname)) return start(api.scope);
  const scope = api.scope;
  return new Promise((resolve, reject) => {
    let active, loadedValue, request, checked = false, current = '', status = '', channel, hidden = false;
    let recovering = false;
    let reason = '', state, watching = false, permitted = '', recording;
    function stopRecording() { recording?.dispose(); recording = null; }
    function collect() {
      if (!policy || recording || !current || permitted !== current || hidden || scope.closed) return;
      if (reason === 'offline') recovering = true;
      recording = new ResourceScope();
      policy.record(recording, player.getLogin, reason, state);
    }
    const ownerKeys = new Set(Object.keys(api));
    const show = accessNotice(win);
    // Only expose the outcome of this login, never the identity or receipt.
    const listeners = new Set();
    let verification = { state: 'pending' };
    function observeVerification(listener) {
      listeners.add(listener);
      listener(verification);
      return () => listeners.delete(listener);
    }
    function publish(state, until) {
      if (state === verification.state && until === verification.until) return;
      verification = { state, until };
      if (state === 'temporary') {
        const message = '工具箱联网校验暂未完成，临时可用至 ' + new Date(until).toLocaleString('zh-CN') + '。请检查网络后重新登录。';
        let shown = false;
        try { shown = player.prompt(message); } catch {}
        if (!shown) verification.reminder = message;
      }
      for (const listener of listeners) {
        try { listener(verification); } catch { /* UI must not affect the guard. */ }
      }
    }
    const player = observePlayer(win, scope, () => {
      reset();
      queueMicrotask(poll);
    });
    function suspend() {
      try { port?.postMessage({ suspend: true }); } catch { /* detached bridge */ }
      if (!active) return;
      active.dispose();
      active = null;
      loadedValue = undefined;
      for (const key of Object.keys(api)) if (!ownerKeys.has(key)) delete api[key];
    }
    function reset() {
      generation++;
      stopRecording();
      show();
      request?.abort();
      request = null;
      deadline = 0;
      checked = false;
      recovering = false;
      suspend();
      publish('pending');
    }
    function report(next) {
      if (next === 'offline') collect();
      if (next === status) return;
      const wasDenied = status === 'denied';
      status = next;
      if (!next) return;
      const text = next === 'denied' ? '该账号或设备已被停用，工具箱已停用。' : '工具箱联网核验失败，已暂停，请在网络恢复后重新登录。';
      win.console.warn('[三国杀OL工具箱]', text);
      if (next === 'offline' && !wasDenied && !recording) try { player.prompt(text); } catch {}
    }
    function identify() {
      try { return player.code(); } catch { return ''; }
    }
    const failures = new Map();
    const week = 7 * 86400000;
    let deadline = 0;
    function readDeadline(code) {
      try {
        const time = Number(win.localStorage.getItem('sgs-toolbox-access-failure-v1.' + code));
        return Number.isFinite(time) && time > 0 ? time + week : 0;
      } catch { return failures.get(code) || 0; }
    }
    function saveDeadline(code, time) {
      deadline = time ? time + week : 0;
      failures.set(code, deadline);
      const key = 'sgs-toolbox-access-failure-v1.' + code;
      try {
        if (time) win.localStorage.setItem(key, String(time));
        else win.localStorage.removeItem(key);
      } catch {}
    }
    function unavailable(code) {
      if (scope.closed || hidden || code !== current) return;
      if (code !== identify()) { reset(); poll(); return; }
      show();
      deadline = readDeadline(code) || deadline;
      if (!deadline) saveDeadline(code, Date.now());
      if (!preflight && !knownDenial(win) && Date.now() < deadline) {
        publish('temporary', deadline);
        permitted = code;
        report('');
        void resume(code);
        return;
      }
      suspend();
      report('offline');
    }
    let generation = 0, preflight = false;
    async function begin(code) {
      permitted = '';
      checked = true;
      const token = ++generation;
      if (policy && !watching) {
        watching = true;
        policy.watch(scope, (next, data) => {
          const changed = state !== undefined;
          reason = next;
          state = data;
          if (changed && (active || recording) && permitted === current && status === '') {
            suspend();
            stopRecording();
            void resume(current);
          }
        });
      }
      let hit;
      try { hit = await offlineDecision(win, code); }
      catch { preflight = true; }
      if (scope.closed || hidden || token !== generation) return;
      // A brief gap can disappear between polls. Invalidate this attempt so
      // the same account can start a fresh check when it is visible again.
      if (code !== identify()) { reset(); poll(); return; }
      if (hit) {
        preflight = true;
        hold(win, hit);
        rememberDenial(win, true);
        suspend();
        stopRecording();
        if (status !== 'denied') channel?.postMessage('check');
        report('denied');
        if (win.navigator.onLine === false) return;
        return verify(code, hit);
      }
      deadline = readDeadline(code);
      if (!preflight && !knownDenial(win) && !reason && (!deadline || Date.now() < deadline)) {
        await resume(code);
        if (scope.closed || hidden || token !== generation || !active) return;
        if (code !== identify()) { reset(); poll(); return; }
      }
      if (win.navigator.onLine === false) return unavailable(code);
      await verify(code);
    }
    async function verify(code, hit) {
      const controller = request = new win.AbortController();
      const timeout = win.setTimeout(() => {
        if (request !== controller) return;
        controller.abort();
        request = null;
        unavailable(code);
      }, 6000);
      let allowed, notice, coreVersion, invalid;
      try { allowed = await verifyRuntime(win, hit?.target ?? code, controller.signal, microclient, port, value => { notice = value; }, value => { coreVersion = value; }); }
      catch (error) { invalid = error?.code === 'INVALID_RECEIPT'; }
      finally { win.clearTimeout(timeout); }
      if (scope.closed || request !== controller) return;
      request = null;
      if (code !== identify()) { reset(); poll(); return; }
      // A reply for a different request is not a connectivity failure.
      if (invalid) preflight = true;
      if (typeof allowed !== 'boolean') return unavailable(code);
      if (hit) {
        settle(win, hit, allowed);
        if (allowed && hit.target !== code) {
          reset();
          poll();
          return;
        }
      }
      saveDeadline(code, 0);
      if (!allowed) {
        if (allowed === false) { rememberDenial(win, true); preflight = true; permitted = ''; stopRecording(); }
        suspend();
        show(allowed === false ? notice || { state: 'blocked' } : null, code);
        if (allowed === false && status !== 'denied') channel?.postMessage('check');
        report(allowed === false ? 'denied' : 'offline');
        return;
      }
      show();
      report('');
      if (coreVersion) policy?.receipt?.(coreVersion);
      if (scope.closed || request || code !== current) return;
      publish('verified');
      permitted = code;
      preflight = false;
      rememberDenial(win, false);
      await resume(code);
    }
    async function resume(code) {
      if (reason) { suspend(); collect(); return; }
      stopRecording();
      if (permitted === code && status === '') {
        try { port?.postMessage({ active: true }); } catch {}
      }
      if (active) { resolve(loadedValue); return; }
      const session = active = new ResourceScope();
      try {
        const value = await start(session, player.getLogin, code, observeVerification);
        if (!session.closed) {
          loadedValue = value;
          if (permitted === code && status === '') resolve(value);
        }
      } catch (error) {
        if (session.closed) return;
        reset();
        reject(error);
        win.console.error('[三国杀OL工具箱]', error);
        checked = true;
      }
    }
    function poll() {
      if (scope.closed || hidden) return;
      const code = identify();
      if (code !== current) { permitted = ''; reset(); current = code; status = ''; }
      if (!code) return;
      if (deadline && Date.now() >= deadline && !request && status !== 'offline') {
        suspend();
        report('offline');
      }
      if (!request && !checked) void begin(code);
    }
    function renew() {
      if (!request && (deadline || status === 'offline' || (!active && !recording))) checked = false;
      poll();
    }
    try {
      channel = new win.BroadcastChannel(ACCESS_KEY);
      channel.onmessage = () => { if (active || request || recording) { preflight = true; permitted = ''; reset(); poll(); } };
      scope.add(() => channel.close());
    } catch {}
    scope.add(() => { reset(); resolve(null); });
    scope.listen(win, 'offline', () => {
      poll();
      // After recovering from record-only mode, preserve a single recorder if
      // this login loses connectivity again. Recheck on the next online event.
      if (recovering && !request && current && permitted === current && status === '') {
        suspend();
        report('offline');
      }
    });
    scope.listen(win, 'online', renew);
    scope.interval(() => {
      if (!hidden && current && !request && !active && win.navigator.onLine !== false && status === 'offline' && knownDenial(win)) renew();
    }, 60000);
    scope.listen(win, 'storage', event => {
      if (current && event.key === 'sgs-toolbox-access-failure-v1.' + current) {
        deadline = readDeadline(current);
        if (!deadline && status === 'offline') renew();
      }
      if (event.key === ACCESS_KEY || event.key === null) { preflight = true; reset(); poll(); }
    });
    // Allow the native version choice listener to finish its own pagehide.
    scope.listen(win, 'pagehide', () => {
      hidden = true;
      scope.timeout(reset, 0);
    });
    scope.listen(win, 'pageshow', event => { if (event.persisted) { hidden = false; renew(); } });
    scope.listen(win.document, 'visibilitychange', () => { if (!win.document.hidden) poll(); });
    scope.interval(poll, 500);
    poll();
  });
}
