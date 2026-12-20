import { feedbackRandomId } from './feedback.js';
import { accessNotice, publicNotice } from './access-notice.js';

export const ACCESS_KEY = 'sgs-toolbox-access-device-v1';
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

export const ACCESS_URL = 'https://redeem.3gs.xyz/toolbox/access';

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

function invalidReceipt() {
  return Object.assign(Error('核验回执无效'), { code: 'INVALID_RECEIPT' });
}

// Never cache a grant. A device-only check authorizes pre-login navigation
// only. The core always asks again with the current native player.
export async function checkAccess(win, code, signal, scriptIdentity, denied, version) {
  const [device, script] = await Promise.all([siteIdentity(win), scriptIdentity?.()]);
  if (signal.aborted || !valid(device) || (scriptIdentity && !valid(script))) throw Error('设备校验失败');
  const nonce = feedbackRandomId(win, 16);
  const reply = await win.fetch(ACCESS_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept:'application/vnd.sgs.access.v2+json' },
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
    signal, body: JSON.stringify({ device, script, code, nonce }),
  });
  if (reply.status !== 200) throw Error('工具箱核验不可用');
  const result = await reply.json().catch(() => { throw invalidReceipt(); });
  if (signal.aborted || result?.nonce !== nonce || typeof result.allowed !== 'boolean') throw invalidReceipt();
  if (!result.allowed) denied?.(publicNotice(result.notice));
  if (result.allowed && code) version?.(result.coreVersion);
  return result.allowed;
}

export async function verifyRuntime(win, code, signal, microclient, port, denied, version) {
  if (microclient) {
    const allowed = await win.__SGS_TOOLBOX_USER_SETTINGS__({ action: 'verify-access', code });
    if (!signal.aborted && allowed?.allowed === false && allowed.notice) {
      denied?.(publicNotice(allowed.notice));
      return false;
    }
    if (!signal.aborted && allowed?.allowed === true && typeof allowed.coreVersion === 'string' && /^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(allowed.coreVersion)) {
      version?.(allowed.coreVersion);
      return true;
    }
    if (signal.aborted || typeof allowed !== 'boolean') throw invalidReceipt();
    return allowed;
  }
  if (!port) return checkAccess(win, code, signal, null, denied, version);
  const id = 'access:' + feedbackRandomId(win, 16);
  return new Promise((resolve, reject) => {
    function finish(allowed, invalid) {
      signal.removeEventListener('abort', cancel);
      port.removeEventListener('message', receive);
      if (typeof allowed === 'boolean') resolve(allowed);
      else reject(invalid ? invalidReceipt() : Error('脚本核验失败'));
    }
    function cancel() {
      finish();
      port.postMessage({ id, cancel: true });
    }
    function receive({ data }) {
      if (data?.id !== id) return;
      if (data.allowed === false) denied?.(publicNotice(data.notice));
      if (data.allowed === true) version?.(data.coreVersion);
      finish(data.allowed, data.invalid);
    }
    if (signal.aborted) return finish();
    signal.addEventListener('abort', cancel, { once: true });
    port.addEventListener('message', receive);
    port.start();
    port.postMessage({ id, code });
  });
}

export function checkEntryDevice(win, enter, scriptIdentity, monitor, skipInitial = false) {
  let stopped = false, timer, pending;
  const show = accessNotice(win);
  function revoke() {
    win.clearTimeout(timer);
    pending?.abort();
    pending = null;
    monitor?.(false);
    show();
  }
  function restart() { if (!stopped) { revoke(); void attempt(); } }
  const stop = () => { stopped = true; if (!monitor) win.removeEventListener('online', restart); revoke(); };
  if (monitor) {
    win.addEventListener('offline', () => { revoke(); });
    win.addEventListener('online', restart);
    win.addEventListener('pageshow', event => { if (event.persisted) { stopped = false; restart(); } });
    win.addEventListener('storage', event => { if (!event.key || event.key === ACCESS_KEY) restart(); });
    try {
      const channel = new win.BroadcastChannel(ACCESS_KEY);
      channel.onmessage = restart;
      win.addEventListener('pagehide', () => channel.close(), { once:true });
    } catch {}
  }
  if (!monitor) win.addEventListener('online', restart);
  win.addEventListener('pagehide', stop, { once: !monitor });
  async function attempt() {
    if (stopped) return;
    const request = pending = new win.AbortController();
    timer = win.setTimeout(() => request.abort(), 6000);
    let allowed, notice;
    try { allowed = await checkAccess(win, '', pending.signal, scriptIdentity, value => { notice = value; }); } catch {}
    if (pending !== request || stopped) return;
    pending = null;
    win.clearTimeout(timer);
    if (win.navigator.onLine === false) allowed = undefined;
    if (allowed === false) rememberDenial(win, true);
    monitor?.(allowed === true);
    show(allowed === false ? notice || { state: 'blocked' } : null);
    if (allowed) {
      if (!monitor) { win.removeEventListener('online', restart); win.removeEventListener('pagehide', stop); }
      enter();
    }

  }
  if (skipInitial) enter();
  else void attempt();
}
