import { verifyRuntime, ACCESS_KEY, knownDenial, rememberDenial } from './access-check.js';
import { accessNotice, betaNotice } from './access-notice.js';
import { BETA } from './distribution.js';
import { createGameAdapter } from './game.js';
import { readNativeAccount } from './plugin-native.js';
import { readLoginReply } from './session.js';
import { publicUserCode } from '../shared/public-sync-account.js';
import { ACCESS_TIMEOUT_MS } from '../shared/access-timeout.js';
import { officialEntryPage } from './official-entry-page.js';
import { ResourceScope } from './resources.js';
import { offlineDecision, hold, settle } from './access-offline.js';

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
      !BETA && ((win.location.protocol === 'file:' && win.__SGS_TOOLBOX_DEMO__) ||
      ['127.0.0.1', 'localhost', '[::1]'].includes(win.location.hostname))) return start(api.scope);
  const scope = api.scope;
  return new Promise((resolve, reject) => {
    let active, loadedValue, request, checked = false, current = '', status = '', channel, hidden = false;
    let reason = '', state, watching = false, permitted = '', recording;
    function stopRecording() { recording?.dispose(); recording = null; }
    function collect() {
      if (!policy || recording || !current || permitted !== current || hidden || scope.closed) return;
      recording = new ResourceScope();
      policy.record(recording, player.getLogin, reason, state);
    }
    const ownerKeys = new Set(Object.keys(api));
    const show = accessNotice(win);
    const showBeta = BETA && betaNotice(win);
    let betaTimer, betaEnd = 0, betaMonotonic = 0, dismissed = false;
    // Only a provisional startup deadline. Never reuse a ticket or skip verification.
    const betaKey = code => 'sgs-toolbox-beta-term-v1.' + code;
    function cacheBeta(code, started, seconds) {
      try {
        const storage = win.localStorage;
        if (!seconds) storage.removeItem(betaKey(code));
        else storage.setItem(betaKey(code), JSON.stringify({
          device:storage.getItem(ACCESS_KEY), started, seconds,
        }));
      } catch { /* Storage unavailable: require online verification next time. */ }
    }
    function restoreBeta(code) {
      try {
        const storage = win.localStorage;
        const saved = JSON.parse(storage.getItem(betaKey(code)));
        if (!saved || saved.device !== storage.getItem(ACCESS_KEY)) return false;
        const { started, seconds } = saved;
        const now = Date.now();
        if (!Number.isSafeInteger(started) || started > now || !Number.isInteger(seconds)
            || seconds < 1 || seconds > 172800 || started + seconds * 1000 <= now) return false;
        betaEnd = started + seconds * 1000;
        betaMonotonic = win.performance.now() + (betaEnd - now);
        return true;
      } catch { return false; }
    }
    function clearBeta() {
      betaEnd = betaMonotonic = 0;
      win.clearTimeout(betaTimer);
      showBeta();
    }
    function waitBeta(code, challenge) {
      suspend();
      stopRecording();
      permitted = '';
      clearBeta();
      publish('pending');
      const refresh = () => {
        if (scope.closed || hidden || dismissed || code !== current || code !== identify() || request) return;
        win.clearTimeout(betaTimer);
        void verify(code, challenge.beta === 'pending');
      };
      showBeta(code, challenge, refresh, () => { reset(); dismissed = checked = true; });
      if (challenge.beta === 'pending') betaTimer = win.setTimeout(refresh, Math.min(5000,challenge.seconds * 1000));
    }
    // Only expose the outcome of this login, never the identity or receipt.
    const listeners = new Set();
    let verification = { state: 'pending' };
    function observeVerification(listener) {
      listeners.add(listener);
      listener(verification);
      return () => listeners.delete(listener);
    }
    function publish(state, until, grant) {
      if (!grant && state === verification.state && until === verification.until) return;
      verification = { state, until, ...(grant && { grant }) };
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
      if (!active) return;
      try { port?.postMessage({ suspend: true }); } catch { /* detached bridge */ }
      active.dispose();
      active = null;
      loadedValue = undefined;
      for (const key of Object.keys(api)) if (!ownerKeys.has(key)) delete api[key];
    }
    function reset() {
      generation++;
      checking = null;
      nextDownloadCheck = 0;
      if (BETA) { clearBeta(); dismissed = false; permitted = ''; }
      stopRecording();
      show();
      request?.abort();
      request = null;
      deadline = 0;
      checked = false;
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
      if (scope.closed || hidden || code !== current || code !== identify()) return;
      show();
      if (BETA) return waitBeta(code, { beta:'offline' });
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
      checked = true;
      const token = generation, before = verification;
      if (!BETA) startPolicy();
      if (BETA) {
        if (!preflight && !knownDenial(win) && restoreBeta(code)) {
          startPolicy();
          void resume(code);
        }
        if (generation === token) await verify(code);
        return;
      }
      let hit;
      if (win.crypto?.subtle) {
        try { hit = await offlineDecision(win, code); }
        catch { preflight = true; }
        if (scope.closed || hidden || token !== generation) return;
        if (code !== identify()) { reset(); poll(); return; }
      } else if (win.isSecureContext === false) preflight = true;
      if (hit) {
        preflight = true;
        permitted = '';
        hold(win, hit);
        rememberDenial(win, true);
        suspend();
        stopRecording();
        show({ state: 'permanent' }, code);
        if (status !== 'denied') channel?.postMessage('check');
        report('denied');
        if (win.navigator.onLine !== false) await verify(code, false, hit);
        return;
      }
      deadline = readDeadline(code);
      if (!preflight && !knownDenial(win) && !reason && (!deadline || Date.now() < deadline)) {
        await resume(code);
        if (scope.closed || hidden || token !== generation || !active) return;
        if (code !== identify()) { reset(); poll(); return; }
      }
      // A protected asset can be requested while start() is still mounting plugins.
      if (checking || verification !== before) return;
      if (win.navigator.onLine === false) return unavailable(code);
      await verify(code);
    }
    function startPolicy() {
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
    }
    let checking, nextDownloadCheck = 0;
    function verify(code, polling = false, hit) {
      if (checking) return checking;
      const job = runVerification(code, polling, hit).finally(() => {
        if (checking === job) checking = null;
      });
      checking = job;
      return job;
    }
    async function recoverDownload(session, code) {
      const valid = () => !session.closed && active === session && !hidden && !reason &&
        current === code && identify() === code && !status;
      if (!valid() || win.navigator.onLine === false) return false;
      if (!checking) {
        // Never use a cached beta term to authorize a download or renew an expired ticket.
        if (BETA || Date.now() < nextDownloadCheck) return false;
        nextDownloadCheck = Date.now() + 30000;
      }
      await verify(code);
      return valid() && verification.state === 'verified';
    }
    async function runVerification(code, polling, hit) {
      const started = Date.now(), elapsed = win.performance?.now();
      const controller = request = new win.AbortController();
      const timeout = win.setTimeout(() => {
        if (request !== controller) return;
        controller.abort();
        request = null;
        unavailable(code);
      }, ACCESS_TIMEOUT_MS);
      let allowed, notice;
      try { allowed = await verifyRuntime(win, hit?.target ?? code, controller.signal, microclient, port, value => { notice = value; }, polling); } catch {}
      finally { win.clearTimeout(timeout); }
      if (scope.closed || request !== controller) return;
      request = null;
      if (code !== identify()) { reset(); poll(); return; }
      const grant = BETA && allowed?.beta === 'active' ? allowed : null;
      if (BETA && (allowed === false || allowed?.beta)) cacheBeta(code, started, grant?.seconds);
      if (grant) allowed = true;
      else if (BETA && allowed?.beta) return waitBeta(code, allowed);
      else if (BETA && allowed === true) return unavailable(code);
      if (typeof allowed !== 'boolean') return unavailable(code);
      if (hit && allowed) {
        settle(win, hit);
        if (hit.target !== code) {
          try { port?.postMessage({ suspend: true }); } catch {}
          reset();
          poll();
          return;
        }
      }
      if (BETA) clearBeta();
      else saveDeadline(code, 0);
      if (!allowed) {
        if (allowed === false) { rememberDenial(win, true); preflight = true; permitted = ''; stopRecording(); }
        suspend();
        show(hit && hit.target !== code ? { state: 'permanent' } : notice || { state: 'blocked' }, code);
        if (allowed === false && status !== 'denied') channel?.postMessage('check');
        report(allowed === false ? 'denied' : 'offline');
        return;
      }
      show();
      if (BETA) startPolicy();
      report('');
      if (grant) {
        betaEnd = started + grant.seconds*1000;
        betaMonotonic = elapsed + grant.seconds*1000;
      }
      publish('verified', undefined, grant);
      permitted = code;
      preflight = false;
      rememberDenial(win, false);
      await resume(code);
    }
    let starting = false;
    async function resume(code) {
      if (reason) { suspend(); collect(); return; }
      stopRecording();
      if (active) { if (!starting) resolve(loadedValue); return; }
      const session = active = new ResourceScope();
      starting = true;
      try {
        const value = await start(session, player.getLogin, code, observeVerification, () => recoverDownload(session, code));
        if (!session.closed) {
          starting = false;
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
      if (BETA && betaEnd && (Date.now() >= betaEnd || win.performance?.now() >= betaMonotonic)) {
        cacheBeta(code);
        reset();
      }
      if (deadline && Date.now() >= deadline && !request && status !== 'offline') {
        suspend();
        report('offline');
      }
      if (!request && !checked) void begin(code);
    }
    function renew() {
      if (BETA && dismissed) return;
      if (!request && (deadline || (!active && !recording))) checked = false;
      poll();
    }
    try {
      channel = new win.BroadcastChannel(ACCESS_KEY);
      channel.onmessage = () => { if (active || request || recording) { preflight = true; permitted = ''; reset(); poll(); } };
      scope.add(() => channel.close());
    } catch {}
    scope.add(() => { reset(); resolve(null); });
    scope.listen(win, 'offline', poll);
    scope.listen(win, 'online', renew);
    scope.listen(win, 'storage', event => {
      if (!BETA && current && event.key === 'sgs-toolbox-access-failure-v1.' + current) {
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
