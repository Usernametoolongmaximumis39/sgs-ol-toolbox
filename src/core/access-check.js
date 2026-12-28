import { feedbackRandomId } from './feedback.js';
import { accessNotice, publicNotice } from './access-notice.js';
import { BETA } from './distribution.js';
import { ACCESS_TIMEOUT_MS } from '../shared/access-timeout.js';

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
  async function load() {
    if (!read || !write) throw Error('脚本存储不可用');
    let value = await read(SCRIPT_KEY);
    if (value === undefined || value === null) {
      await write(SCRIPT_KEY, feedbackRandomId(win, 32));
      value = await read(SCRIPT_KEY);
    }
    if (!valid(value)) throw Error('脚本标识无效');
    return value;
  }
  return async () => {
    if (!initializing) {
      initializing = (win.navigator.locks ? win.navigator.locks.request(SCRIPT_KEY, load) : load())
        .finally(() => { initializing = null; });
    }
    return initializing;
  };
}

export async function siteIdentity(win) {
  const load = () => {
    const storage = win.localStorage;
    if (storage.getItem(ACCESS_KEY) === null) storage.setItem(ACCESS_KEY, feedbackRandomId(win, 32));
    return storage.getItem(ACCESS_KEY);
  };
  if (win.localStorage.getItem(ACCESS_KEY) === null && win.navigator.locks) {
    return win.navigator.locks.request(ACCESS_KEY, load);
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
  const [device, script] = await Promise.all([siteIdentity(win), scriptIdentity?.()]);
  if (signal.aborted || !valid(device) || (scriptIdentity && !valid(script))) throw Error('设备校验失败');
  const nonce = feedbackRandomId(win, 16);
  const reply = await win.fetch(ACCESS_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept:'application/vnd.sgs.access.v2+json' },
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
    signal, body: JSON.stringify({ device, script, code, nonce, ...(BETA && code && { beta:poll ? 'poll' : 'request' }) }),
  });
  if (reply.status !== 200) throw Error('工具箱核验不可用');
  const result = await reply.json();
  if (signal.aborted || result?.nonce !== nonce || typeof result.allowed !== 'boolean') throw Error('核验回执无效');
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
    function finish(allowed) {
      signal.removeEventListener('abort', cancel);
      port.removeEventListener('message', receive);
      if (typeof allowed === 'boolean' && !(BETA && allowed)) resolve(allowed);
      else if (BETA && allowed?.beta) {
        try { resolve(betaChallenge(allowed)); } catch (error) { reject(error); }
      }
      else reject(Error('脚本核验失败'));
    }
    function cancel() {
      finish();
      port.postMessage({ id, cancel: true });
    }
    function receive({ data }) {
      if (data?.id !== id) return;
      if (data.allowed === false) denied?.(publicNotice(data.notice));
      finish(data.allowed);
    }
    if (signal.aborted) return finish();
    signal.addEventListener('abort', cancel, { once: true });
    port.addEventListener('message', receive);
    port.start();
    port.postMessage({ id, code, ...(BETA && poll && { poll:true }) });
  });
}

export function checkEntryDevice(win, enter, scriptIdentity) {
  let stopped = false, timer, pending;
  const show = accessNotice(win);
  const stop = () => { stopped = true; win.clearTimeout(timer); pending?.abort(); show(); };
  win.addEventListener('pagehide', stop, { once: true });
  async function attempt() {
    pending = new win.AbortController();
    timer = win.setTimeout(() => pending.abort(), ACCESS_TIMEOUT_MS);
    let allowed, notice;
    try { allowed = await checkAccess(win, '', pending.signal, scriptIdentity, value => { notice = value; }); } catch {}
    win.clearTimeout(timer);
    if (stopped) return;
    if (allowed === false) rememberDenial(win, true);
    show(allowed === false ? notice || { state: 'blocked' } : null);
    if (allowed) { win.removeEventListener('pagehide', stop); enter(); }

  }
  void attempt();
}
