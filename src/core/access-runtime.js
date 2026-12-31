import { verifyRuntime, ACCESS_KEY, knownDenial, rememberDenial } from './access-check.js';
import { accessNotice, betaNotice } from './access-notice.js';
import { buildWindow, verifiedBuildTime, WEEK } from '../shared/full-time.js';
import { CORE_VERSION } from './version.js';
import { read } from '../shared/safe-read.js';
import { BETA, MICROCLIENT } from './distribution.js';
import { createGameAdapter } from './game.js';
import { createPluginNative, readNativeAccount } from './plugin-native.js';
import { readLoginReply } from './session.js';
import { publicUserCode } from '../shared/public-sync-account.js';
import { ACCESS_TIMEOUT_MS, ACCESS_RECHECK_MS, accessRetryMs } from '../shared/access-timeout.js';
import { ACCESS_FAILURE, accessFailure } from '../shared/access-failure.js';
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
  return { code, getLogin, game, prompt(text) {
    const dispatcher = game.getDispatcher();
    if (typeof dispatcher?.ShowTextPrompt !== 'function') return false;
    dispatcher.ShowTextPrompt(text);
    return true;
  } };
}

function fullWindow(win, game, stamp) {
  const at = verifiedBuildTime(stamp, CORE_VERSION, MICROCLIENT);
  const native = createPluginNative({ game });
  const seconds = () => read(() => game.getServerProxy()?.ConnectedSucess1 === true &&
    native.manager('TimerManager', 'ClientPingMsg', timer => Number.isFinite(timer.LocalStaticServerTime))?.LocalStaticServerTime);
  const remaining = buildWindow(at, seconds, () => win.performance.now());
  let displayUntil = 0;
  return () => {
    const left = remaining();
    if (!left) return 0;
    // Keep the reminder stable across retries despite second-resolution samples.
    const now = Date.now();
    if (displayUntil <= now || Math.abs(displayUntil - now - left) > 2000) displayUntil = now + left;
    return displayUntil;
  };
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
    let nextCheckAt = 0, failuresInRow = 0, preparing = false, rateLimited = false;
    let reason = '', state, watching = false, permitted = '', recording;
    function stopRecording() { recording?.dispose(); recording = null; }
    function collect(message) {
      if (!policy || recording || !current || permitted !== current || hidden || scope.closed) return;
      recording = new ResourceScope();
      policy.record(recording, player.getLogin, reason, state, message);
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
    function publish(state, until, grant, failure) {
      const same = state === verification.state && until === verification.until;
      if (!grant && same && state !== 'verified' && failure === verification.failure) return;
      verification = { state, until, ...(grant && { grant }) };
      if (!BETA && (state === 'temporary' || state === 'verified')) {
        const receipt = verification, code = current;
        if (state === 'verified') receipt.checkedAt = Date.now();
        else receipt.failure = failure;
        receipt.retry = () => {
          if (scope.closed || hidden || verification !== receipt || !active || status || reason ||
              current !== code || identify() !== code || (until && Date.now() >= until)) return;
          return verify(code);
        };
        if (state === 'temporary' && !same) {
          const message = '工具箱联网校验暂未完成，临时可用至 ' + new Date(until).toLocaleString('zh-CN') + '。将自动重试，也可在“连接检测”中重新校验。';
          let shown = false;
          try { shown = player.prompt(message); } catch {}
          if (!shown) receipt.reminder = message;
        }
      }
      for (const listener of listeners) {
        try { listener(verification); } catch { /* UI must not affect the guard. */ }
      }
    }
    const player = observePlayer(win, scope, () => {
      reset();
      queueMicrotask(poll);
    });
    const fullUntil = typeof __SGS_TOOLBOX_FULL_STAMP__ !== 'undefined' && __SGS_TOOLBOX_FULL_STAMP__
      ? fullWindow(win, player.game, __SGS_TOOLBOX_FULL_STAMP__) : null;
    function suspend(keepVerification = false) {
      if (!active) return;
      try { port?.postMessage({ suspend: true, ...(keepVerification && { keepVerification }) }); } catch { /* detached bridge */ }
      active.dispose();
      active = null;
      loadedValue = undefined;
      for (const key of Object.keys(api)) if (!ownerKeys.has(key)) delete api[key];
    }
    function reset() {
      generation++;
      checking = null;
      nextCheckAt = failuresInRow = 0;
      preparing = rateLimited = false;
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
    function report(next, failure = verification.failure) {
      const message = next === 'offline' && accessFailure(failure, '联网核验尚未完成') + '。将自动重试。';
      if (message) collect(message);
      if (next === status) return;
      const wasDenied = status === 'denied';
      status = next;
      if (!next) return;
      const text = next === 'denied' ? '该账号或设备已被停用，工具箱已停用。' : '工具箱已暂停。' + message;
      win.console.warn('[三国杀OL工具箱]', text);
      if (next === 'offline' && !wasDenied && !recording) try { player.prompt(text); } catch {}
    }
    function identify() {
      try { return player.code(); } catch { return ''; }
    }
    const failures = new Map();
    let deadline = 0;
    function readDeadline(code) {
      // Another tab's success is not proof for this session. A missing or
      // later shared timestamp must not extend our outstanding grace period.
      const local = verification.state === 'temporary' ? deadline : 0;
      try {
        const time = Number(win.localStorage.getItem('sgs-toolbox-access-failure-v1.' + code));
        const saved = Number.isFinite(time) && time > 0 ? time + WEEK : 0;
        return local && saved ? Math.min(local, saved) : local || saved;
      } catch { return local || failures.get(code) || 0; }
    }
    function saveDeadline(code, time) {
      deadline = time ? time + WEEK : 0;
      failures.set(code, deadline);
      const key = 'sgs-toolbox-access-failure-v1.' + code;
      try {
        if (time) win.localStorage.setItem(key, String(time));
        else win.localStorage.removeItem(key);
      } catch {}
    }
    function unavailable(code, failure) {
      if (scope.closed || hidden || code !== current || code !== identify()) return;
      show();
      if (BETA) return waitBeta(code, { beta:'offline' });
      deadline = readDeadline(code) || deadline;
      if (!deadline) saveDeadline(code, Date.now());
      const now = Date.now();
      const extra = fullUntil && now >= deadline ? fullUntil() : 0;
      if (!preflight && !knownDenial(win) && (now < deadline || extra)) {
        publish('temporary', extra || deadline, undefined, failure);
        permitted = code;
        report('');
        void resume(code);
        return;
      }
      suspend();
      report('offline', failure);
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
        await verify(code, false, hit);
        return;
      }
      const grace = fullUntil?.();
      deadline = readDeadline(code);
      if (!preflight && !knownDenial(win) && !reason && (!deadline || Date.now() < deadline || grace)) {
        await resume(code);
        if (scope.closed || hidden || token !== generation || !active) return;
        if (code !== identify()) { reset(); poll(); return; }
      }
      // A protected asset can be requested while start() is still mounting plugins.
      if (checking || verification !== before) return;
      // The OS connectivity hint can be false even when the verification
      // endpoint is reachable. Only the actual request decides this login.
      await verify(code);
    }
    let policyReason = '';
    function applyPolicy() {
      const next = policyReason === 'offline' && fullUntil?.() ? '' : policyReason;
      if (reason === next) return;
      reason = next;
      if ((active || recording) && permitted === current && status === '') {
        suspend(!!request);
        stopRecording();
        void resume(current);
      }
    }
    function startPolicy() {
      if (policy && !watching) {
        watching = true;
        policy.watch(scope, (next, data) => {
          policyReason = next;
          state = data;
          applyPolicy();
        });
      }
    }
    let checking, nextDownloadCheck = 0;
    function verify(code, polling = false, hit) {
      if (checking) return checking;
      nextCheckAt = 0;
      const job = runVerification(code, polling, hit).finally(() => {
        if (checking === job) checking = null;
      });
      checking = job;
      return job;
    }
    async function recoverDownload(session, code) {
      const valid = () => !session.closed && active === session && !hidden && !reason &&
        current === code && identify() === code && !status;
      if (!valid()) return false;
      if (!checking) {
        // Never use a cached beta term to authorize a download or renew an expired ticket.
        if (BETA || Date.now() < nextDownloadCheck || (rateLimited && Date.now() < nextCheckAt)) return false;
        nextDownloadCheck = Date.now() + 30000;
      }
      await verify(code);
      return valid() && verification.state === 'verified';
    }
    async function runVerification(code, polling, hit) {
      const started = Date.now(), elapsed = win.performance?.now();
      const controller = request = new win.AbortController();
      // Storage and older IPC implementations may never settle after abort.
      // Free the in-flight slot at the same deadline as the UI.
      const cancelled = new Promise(resolve => controller.signal.addEventListener('abort', () => resolve(), { once: true }));
      const timeout = win.setTimeout(() => controller.abort(), ACCESS_TIMEOUT_MS);
      let allowed, notice, failure;
      try {
        allowed = await Promise.race([cancelled,
          verifyRuntime(win, hit?.target ?? code, controller.signal, microclient, port, value => { notice = value; }, polling)]);
      } catch (error) {
        failure = accessFailure(error?.message, microclient ? ACCESS_FAILURE.desktop : ACCESS_FAILURE.network);
      }
      finally { win.clearTimeout(timeout); }
      if (scope.closed || request !== controller) return;
      request = null;
      if (code !== identify()) { reset(); poll(); return; }
      if (controller.signal.aborted) { allowed = undefined; failure = ACCESS_FAILURE.timeout; }
      const grant = BETA && allowed?.beta === 'active' ? allowed : null;
      if (BETA && (allowed === false || allowed?.beta)) cacheBeta(code, started, grant?.seconds);
      if (grant) allowed = true;
      else if (BETA && allowed?.beta) return waitBeta(code, allowed);
      else if (BETA && allowed === true) return unavailable(code);
      if (typeof allowed !== 'boolean') {
        if (!BETA) {
          rateLimited = failure === ACCESS_FAILURE.busy;
          nextCheckAt = Date.now() + accessRetryMs(failuresInRow++, failure);
        }
        // A failed online recheck must leave the offline restriction in place.
        if (!hit) unavailable(code, failure);
        return;
      }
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
      else {
        rateLimited = false;
        failuresInRow = 0;
        nextCheckAt = allowed ? Date.now() + ACCESS_RECHECK_MS : 0;
        saveDeadline(code, 0);
      }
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
      if (fullUntil && policyReason === 'offline') applyPolicy();
      if (deadline && Date.now() >= deadline && status !== 'offline' && !fullUntil?.()) {
        // An in-flight retry may still restore access, but cannot extend it.
        suspend(!!request);
        report('offline');
      }
      // Reuse the native identity poll. After sleep, run one due check, never
      // a backlog. Re-enter begin so a held offline account is checked first.
      if (preparing || request || checking || (checked && (!nextCheckAt || Date.now() < nextCheckAt))) return;
      nextCheckAt = 0;
      preparing = true;
      const token = generation;
      void begin(code).finally(() => { if (generation === token) preparing = false; });
    }
    function renew() {
      if (BETA && dismissed) return;
      if (!preparing && !request && !rateLimited && (deadline || (!active && !recording))) checked = false;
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
        if (status === 'offline' && event.newValue == null) renew();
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
