import { verifyRuntime, ACCESS_KEY } from './access-check.js';
import { accessNotice } from './access-notice.js';
import { createGameAdapter } from './game.js';
import { readNativeAccount } from './plugin-native.js';
import { readLoginReply } from './session.js';
import { publicUserCode } from '../shared/public-sync-account.js';
import { officialEntryPage } from './official-entry-page.js';
import { ResourceScope } from './resources.js';

const RENEW = 30000;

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
  return { code, getLogin, prompt: text => game.getDispatcher()?.ShowTextPrompt?.(text) };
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
    let active, request, due = 0, expires = 0, current = '', status = '', channel, hidden = false;
    let reason = '', state, watching = false, permitted = '', recording;
    function stopRecording() { recording?.dispose(); recording = null; }
    function collect() {
      if (!policy || recording || !current || permitted !== current || hidden || scope.closed) return;
      recording = new ResourceScope();
      policy.record(recording, player.getLogin, reason, state);
    }
    const ownerKeys = new Set(Object.keys(api));
    const show = accessNotice(win);
    const player = observePlayer(win, scope, () => {
      reset();
      queueMicrotask(poll);
    });
    function suspend() {
      if (!active) return;
      try { port?.postMessage({ suspend: true }); } catch { /* detached bridge */ }
      active.dispose();
      active = null;
      for (const key of Object.keys(api)) if (!ownerKeys.has(key)) delete api[key];
    }
    function reset() {
      stopRecording();
      show();
      request?.abort();
      request = null;
      due = expires = 0;
      suspend();
    }
    function report(next) {
      if (next === 'offline') collect();
      if (next === status) return;
      const wasDenied = status === 'denied';
      status = next;
      if (!next) return;
      const text = next === 'denied' ? '该账号或设备已被停用，工具箱未加载。' : '工具箱联网核验失败，已暂停，稍后自动重试。';
      win.console.warn('[三国杀OL工具箱]', text);
      if (next === 'offline' && !wasDenied && !recording) try { player.prompt(text); } catch {}
    }
    function identify() {
      try { return player.code(); } catch { return ''; }
    }
    async function verify(code) {
      const controller = request = new win.AbortController();
      const timeout = win.setTimeout(() => {
        if (request !== controller) return;
        controller.abort();
        request = null;
        suspend();
        due = Date.now() + 5000;
        report('offline');
      }, 6000);
      let allowed, notice, coreVersion;
      try { allowed = await verifyRuntime(win, code, controller.signal, microclient, port, value => { notice = value; }, value => { coreVersion = value; }); } catch {}
      finally { win.clearTimeout(timeout); }
      if (scope.closed || request !== controller) return;
      request = null;
      if (code !== identify() || win.navigator.onLine === false) { reset(); poll(); return; }
      due = Date.now() + (allowed === undefined ? 5000 : RENEW);
      if (!allowed) {
        if (allowed === false) { permitted = ''; stopRecording(); }
        suspend();
        show(allowed === false ? notice || { state: 'blocked' } : null, code);
        if (allowed === false && status !== 'denied') channel?.postMessage('check');
        report(allowed === false ? 'denied' : 'offline');
        return;
      }
      show();
      report('');
      expires = due + 6000;
      permitted = code;
      if (policy && !watching) {
        watching = true;
        policy.watch(scope, (next, data) => {
          const changed = state !== undefined;
          reason = next;
          state = data;
          if (changed && (active || recording)) { reset(); renew(); }
        }, coreVersion);
      } else if (policy && coreVersion) {
        policy.receipt?.(coreVersion);
        if (request || scope.closed) return;
      }
      if (reason) { collect(); return; }
      stopRecording();
      if (active) return;
      try { port?.postMessage({ active: true }); } catch {}
      const session = active = new ResourceScope();
      try {
        const value = await start(session, player.getLogin, code);
        if (!session.closed) resolve(value);
      } catch (error) {
        if (session.closed) return;
        reset();
        reject(error);
        win.console.error('[三国杀OL工具箱]', error);
        due = Date.now() + RENEW;
      }
    }
    function poll() {
      if (scope.closed || hidden) return;
      const code = identify();
      if (code !== current) { permitted = ''; reset(); current = code; status = ''; }
      if (!code) return;
      if (win.navigator.onLine === false) { if (active || request) reset(); report('offline'); return; }
      if (active && Date.now() >= expires) suspend();
      if (!request && Date.now() >= due) void verify(code);
    }
    function renew() { due = 0; poll(); }
    try {
      channel = new win.BroadcastChannel(ACCESS_KEY);
      channel.onmessage = () => { if (active || request || recording) { permitted = ''; reset(); poll(); } };
      scope.add(() => channel.close());
    } catch {}
    scope.add(() => { reset(); resolve(null); });
    scope.listen(win, 'offline', () => { reset(); report('offline'); });
    scope.listen(win, 'online', renew);
    scope.listen(win, 'storage', event => {
      if (event.key === ACCESS_KEY || event.key === null) { reset(); poll(); }
    });
    // Allow the native version choice listener to finish its own pagehide.
    scope.listen(win, 'pagehide', () => {
      hidden = true;
      scope.timeout(reset, 0);
    });
    scope.listen(win, 'pageshow', event => { if (event.persisted) { hidden = false; renew(); } });
    scope.listen(win.document, 'visibilitychange', () => { if (!win.document.hidden) renew(); });
    scope.interval(poll, 500);
    poll();
  });
}
