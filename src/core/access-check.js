import { feedbackRandomId } from './feedback.js';
import { accessNotice, publicNotice } from './access-notice.js';
import { BETA } from './distribution.js';
import { ACCESS_TIMEOUT_MS, accessRetryMs } from '../shared/access-timeout.js';
import { ACCESS_FAILURE, accessFailure } from '../shared/access-failure.js';

export const ACCESS_KEY = 'sgs-toolbox-access-device-v1';
export const ACCESS_URL = 'https://redeem.3gs.xyz/toolbox/access';

// A local denial only requires a fresh server decision before startup.
export const DENIAL_KEY = 'sgs-toolbox-access-denied-v1';
export function knownDenial(win) {
  try { return win.localStorage.getItem(DENIAL_KEY) !== null; }
  catch { return true; }
}
export function rememberDenial(win, denied) {
  try {
    if (denied) win.localStorage.setItem(DENIAL_KEY, '1');
    else win.localStorage.removeItem(DENIAL_KEY);
  } catch {}
}

const SCRIPT_KEY = 'sgs-toolbox-access-script-v1';
const valid = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

// The script manager owns this value independently of the game's site storage.
// Never import a page-supplied value into the manager or return it to the page.
export function scriptIdentity(win, read, write) {
  if (!read && !write) return null;
  let initializing;
  // A stalled read may be discarded, but a write must finish under the lock
  // before another caller can decide whether to create a new identifier.
  async function readValue() {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = win.setTimeout(() => reject(Error(ACCESS_FAILURE.timeout)), ACCESS_TIMEOUT_MS);
    });
    try { return await Promise.race([read(SCRIPT_KEY), timeout]); }
    finally { win.clearTimeout(timer); }
  }
  async function load() {
    if (!read || !write) throw Error('脚本存储不可用');
    let value = await readValue();
    if (value === undefined || value === null) {
      await write(SCRIPT_KEY, feedbackRandomId(win, 32));
      value = await readValue();
    }
    if (!valid(value)) throw Error('脚本标识无效');
    return value;
  }
  return () => initializing ??= withIdentityLock(win, SCRIPT_KEY, load).finally(() => { initializing = null; });
}

// Firefox wraps the return value in the callback's realm even for a
// synchronous callback. Only signal completion to Web Locks. Never send
// the identifier or a storage exception across the realm boundary.
async function withIdentityLock(win, key, load) {
  const locks = win.navigator.locks;
  if (!locks) return load();
  const view = win.document?.defaultView ?? win;
  const Completion = view.Promise ?? Promise;
  let task;
  const start = () => {
    task ??= Promise.resolve().then(load);
    return new Completion(done => task.then(() => done(), () => done()));
  };
  if (typeof exportFunction === 'function') {
    await locks.request(key, exportFunction(start, view));
  } else {
    if (Completion !== Promise || view !== win) {
      // Some managers hide exportFunction. Probe with no storage side effects
      // so a rejected callback can never start a second write.
      try { await locks.request(key, () => {}); }
      catch (error) {
        if (!/Permission denied.*then/.test(error?.message)) throw error;
        return pageIdentityLock(win, key, load);
      }
    }
    await locks.request(key, start);
  }
  return task;
}

// The detached script element carries only lock/release events, never values.
function pageIdentityLock(win, key, load) {
  return new Promise((resolve, reject) => {
    const doc = win.document, script = doc.createElement('script');
    const nonce = doc.querySelector('script[nonce]')?.nonce;
    if (nonce) script.nonce = nonce;
    let ready = false;
    const fail = () => reject(Error(ACCESS_FAILURE.storage));
    script.addEventListener('ready', () => { ready = true; }, { once:true });
    script.addEventListener('failed', fail, { once:true });
    script.addEventListener('locked', () => {
      if (!ready) return;
      resolve(Promise.resolve().then(load).finally(() => script.dispatchEvent(new win.Event('release'))));
    }, { once:true });
    script.textContent = `(s=>{
      navigator.locks.request(${JSON.stringify(key)},()=>new Promise(done=>{
        s.addEventListener('release',()=>done(),{once:true});
        s.dispatchEvent(new Event('locked'));
      })).catch(()=>s.dispatchEvent(new Event('failed')));
      s.dispatchEvent(new Event('ready'));
    })(document.currentScript)`;
    doc.documentElement.append(script);
    script.remove();
    if (!ready) fail();
  });
}

export async function siteIdentity(win) {
  const load = () => {
    const storage = win.localStorage;
    if (storage.getItem(ACCESS_KEY) === null) storage.setItem(ACCESS_KEY, feedbackRandomId(win, 32));
    return storage.getItem(ACCESS_KEY);
  };
  if (win.localStorage.getItem(ACCESS_KEY) === null && win.navigator.locks) {
    return typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__
      ? win.navigator.locks.request(ACCESS_KEY, load) : withIdentityLock(win, ACCESS_KEY, load);
  }
  return load();
}

// Never persist a feedback ticket. A device-only check authorizes pre-login navigation
// only. The core always asks again with the current native player.
function betaChallenge(value) {
  if (['active','lapsed'].includes(value?.beta) && valid(value.ticket)
      && Number.isSafeInteger(value.until) && value.until > 0 && value.until <= 253402300799
      && Number.isInteger(value.seconds) && value.seconds >= 0 && value.seconds <= 172800
      && (value.beta === 'active') === (value.seconds > 0)) {
    const { beta, ticket, seconds, until, last } = value;
    return { beta, ticket, seconds, until, last };
  }
  if (value?.beta === 'expired' || value?.beta === 'limited') return { beta:value.beta };
  if (value?.beta === 'pending' && typeof value.token === 'string' &&
      /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/.test(value.token) && /\d/.test(value.token) && /[A-Z]/.test(value.token) &&
      Number.isInteger(value.seconds) && value.seconds > 0 && value.seconds <= 600) {
    return { beta:'pending', token:value.token, seconds:value.seconds };
  }
  throw Error('测试版核验回执无效');
}

export async function checkAccess(win, code, signal, scriptIdentity, denied, poll = false) {
  let device, script;
  try { [device, script] = await Promise.all([siteIdentity(win), scriptIdentity?.()]); }
  catch { throw Error(ACCESS_FAILURE.storage); }
  if (signal.aborted || !valid(device) || (scriptIdentity && !valid(script))) throw Error(ACCESS_FAILURE.storage);
  const nonce = feedbackRandomId(win, 16);
  const reply = await win.fetch(ACCESS_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept:'application/vnd.sgs.access.v2+json' },
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
    signal, body: JSON.stringify({ device, script, code, nonce, ...(BETA && code && { beta:poll ? 'poll' : 'request' }) }),
  });
  if (reply.status !== 200) throw Error(reply.status === 429 ? ACCESS_FAILURE.busy : ACCESS_FAILURE.service);
  let result;
  try { result = await reply.json(); }
  catch { throw Error(ACCESS_FAILURE.receipt); }
  if (signal.aborted || result?.nonce !== nonce || typeof result.allowed !== 'boolean') throw Error(ACCESS_FAILURE.receipt);
  if (BETA && code) {
    if (result.allowed !== (result.beta === 'active')) throw Error('缺少测试版资格');
    if (result.beta) return betaChallenge(result);
  }
  if (!result.allowed) denied?.(publicNotice(result.notice));
  return result.allowed;
}

export async function verifyRuntime(win, code, signal, microclient, port, denied, poll = false) {
  if (microclient) {
    const allowed = await win.__SGS_TOOLBOX_USER_SETTINGS__({ action: 'verify-access', code, ...(BETA && {beta:poll ? 'poll' : 'request'}) });
    if (!signal.aborted && allowed?.allowed === false && allowed.notice) {
      denied?.(publicNotice(allowed.notice));
      return false;
    }
    if (!signal.aborted && BETA && allowed?.beta) return betaChallenge(allowed);
    if (signal.aborted || typeof allowed !== 'boolean' || BETA && allowed) throw Error('微端核验失败');
    return allowed;
  }
  if (!port) return checkAccess(win, code, signal, null, denied, poll);
  const id = 'access:' + feedbackRandomId(win, 16);
  return new Promise((resolve, reject) => {
    function finish(allowed, failure) {
      signal.removeEventListener('abort', cancel);
      port.removeEventListener('message', receive);
      if (typeof allowed === 'boolean' && !(BETA && allowed)) resolve(allowed);
      else if (BETA && allowed?.beta) {
        try { resolve(betaChallenge(allowed)); } catch (error) { reject(error); }
      }
      else reject(Error(accessFailure(failure, ACCESS_FAILURE.bridge)));
    }
    function cancel() {
      finish();
      port.postMessage({ id, cancel: true });
    }
    function receive({ data }) {
      if (data?.id !== id) return;
      if (data.allowed === false) denied?.(publicNotice(data.notice));
      finish(data.allowed, data.failure);
    }
    if (signal.aborted) return finish();
    signal.addEventListener('abort', cancel, { once: true });
    port.addEventListener('message', receive);
    port.start();
    port.postMessage({ id, code, ...(BETA && poll && { poll:true }) });
  });
}

const entryChecks = new WeakMap();

export function checkEntryDevice(win, enter, scriptIdentity) {
  entryChecks.get(win)?.();
  let attempts = 0, timer, pending;
  const show = accessNotice(win);
  function stop() {
    entryChecks.delete(win);
    win.clearTimeout(timer);
    pending?.abort();
    pending = null;
    win.removeEventListener('online', attempt);
    win.removeEventListener('pagehide', stop);
    show();
  }
  entryChecks.set(win, stop);
  win.addEventListener('pagehide', stop, { once: true });
  function attempt() {
    win.clearTimeout(timer);
    win.removeEventListener('online', attempt);
    const controller = pending = new win.AbortController();
    let notice;
    function finish(allowed, failure) {
      if (pending !== controller) return;
      pending = null;
      win.clearTimeout(timer);
      if (allowed === true) {
        stop();
        enter();
      } else if (allowed === false) {
        rememberDenial(win, true);
        show(notice || { state: 'blocked' });
      } else {
        timer = win.setTimeout(attempt, accessRetryMs(attempts++, failure));
        if (failure !== ACCESS_FAILURE.busy) win.addEventListener('online', attempt);
      }
    }
    // The script manager and some transports may ignore abort entirely.
    timer = win.setTimeout(() => {
      controller.abort();
      finish(undefined, ACCESS_FAILURE.timeout);
    }, ACCESS_TIMEOUT_MS);
    checkAccess(win, '', controller.signal, scriptIdentity, value => { notice = value; })
      .then(allowed => finish(allowed), error => finish(undefined, accessFailure(error?.message)));
  }
  attempt();
}
