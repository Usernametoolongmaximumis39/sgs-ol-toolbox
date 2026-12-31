import { schedule } from '../../shared/panel-session.js';

export const MANAGE_URL = 'https://xh.sanguosha.cn/pc/ol#taoyuan';
const REQUEST = 'sgs-taoyuan-request';
const RESPONSE = 'sgs-taoyuan-response';

export function requestId(win) {
  return Array.from(win.crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
}

export function supportsBridge({ core, window: win }) {
  if (win.top !== win) return false;
  const { origin, pathname } = win.location;
  if (core?.platform === 'microclient') {
    return origin === 'https://web.sanguosha.com' && /^\/220\/h5_2\/index(?:_\d+)?\.php$/.test(pathname);
  }
  if (origin === 'https://web.sanguosha.com') return !/^\/(10|10th)\//.test(pathname);
  return core?.distribution === 'dev' && origin === 'http://127.0.0.1:17321' && pathname.startsWith('/dev/');
}

const shortText = value => typeof value === 'string' && value.length <= 512 ? value.trim() : '';
const time = n => Number.isSafeInteger(n) && n > 0 && n < Date.UTC(9999, 11, 31, 16) ? n : 0;
function date(value) {
  const text = shortText(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
  const d = new Date(text);
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === text ? text : '';
}
function progress(value) {
  const { current, target } = value || {};
  return Number.isSafeInteger(current) && current >= 0 && Number.isSafeInteger(target) && target >= 0
    ? { current, target } : null;
}

// The page and its other scripts can observe this channel. A reply is only a
// display snapshot. Never turn it into a URL, a configuration or an operation.
export function parseStatus(value) {
  if (value?.version !== 1 || ['bound', 'expired', 'running', 'paused'].some(k => typeof value[k] !== 'boolean')) return null;
  const { bound, expired, running, paused } = value;
  const state = !bound ? 'unbound' : expired ? 'expired' : paused ? 'paused' : running ? 'running' : 'ready';
  if (!bound || expired) return { state };
  const summary = shortText(value.reward);
  const balance = summary.match(/(?:^| · )粮饷 (\d+)$/);
  return {
    state, day: date(value.day),
    ...(value.activitiesUI === true && { activitiesUI: true }),
    ...(value.shopUI === true && { shopUI: true }),
    signed: typeof value.signed === 'boolean' ? value.signed : null,
    browse: progress(value.browse), like: progress(value.like),
    lastAt: time(value.lastAt), nextAt: time(value.nextAt),
    message: shortText(value.message),
    reward: balance ? summary.slice(0, balance.index) : summary,
    balance: balance?.[1] || '',
  };
}

export function canSend({ state, activitiesUI, shopUI }, action) {
  if (action === 'status') return true;
  if (action === 'run') return state === 'ready';
  if (state !== 'ready' && state !== 'running') return false;
  return action === 'pause' || action === 'activities' && activitiesUI === true ||
    action === 'shop' && shopUI === true;
}

export function connect(ctx, update) {
  const win = ctx.window, origin = win.location.origin;
  const supported = supportsBridge(ctx);
  let status = { state: supported ? 'querying' : 'disconnected' };
  let closed = false, pending, opening, cancelTimer, error = '';
  const alive = () => !closed && !ctx.scope.signal.aborted;
  const paint = () => update(status, pending?.action, error);
  const cancel = () => { cancelTimer?.(); cancelTimer = null; };
  function finish(next, message) {
    cancel();
    const action = pending.action;
    pending = null;
    status = next || { state: 'disconnected' };
    error = message || (next || action === 'status' ? '' : '未收到回执，请到桃园核对操作结果。');
    paint();
    if (alive()) cancelTimer = schedule(ctx, poll, status.state === 'running' ? 3000 : 15000);
  }
  function request(action) {
    if (!alive() || !supported || pending || !canSend(status, action)) return false;
    cancel();
    const id = requestId(win);
    pending = { action, id };
    paint();
    cancelTimer = schedule(ctx, () => finish(null), 2500);
    try { win.postMessage({ type: REQUEST, id, action }, origin); }
    catch { finish(null); }
    return true;
  }
  // The microclient owns the destination. Opening must also work while the
  // assistant is unbound or a status request is still in flight.
  function openInClient() {
    if (!alive() || !supported || ctx.core?.platform !== 'microclient' || opening) return false;
    const id = requestId(win);
    return new Promise(resolve => {
      const stop = schedule(ctx, () => finishOpen(false), 2500);
      opening = { id, stop, resolve };
      try { win.postMessage({ type: 'sgs-taoyuan-open', id }, origin); }
      catch { finishOpen(false); }
    });
  }
  function finishOpen(ok) {
    if (!opening) return;
    opening.stop();
    opening.resolve(ok);
    opening = null;
  }
  function receive(event) {
    if (!alive() || event.source !== win || event.origin !== origin) return;
    const data = event.data;
    if (opening && data?.type === 'sgs-taoyuan-open-result' && data.id === opening.id && typeof data.ok === 'boolean') {
      return finishOpen(data.ok);
    }
    if (!pending || data?.type !== RESPONSE || data.id !== pending.id) return;
    const next = parseStatus(data.status);
    if (next) finish(next, shortText(data.error));
  }
  function poll() {
    if (!alive() || pending) return;
    if (ctx.document.hidden) { cancel(); return; }
    request('status');
  }
  const off = supported ? [
    ctx.scope.listen(win, 'message', receive), ctx.scope.listen(win, 'focus', poll),
    ctx.scope.listen(ctx.document, 'visibilitychange', poll),
  ] : [];
  const dispose = ctx.scope.add(() => {
    closed = true;
    cancel();
    finishOpen(false);
    for (const release of off) release();
  });
  if (!request('status')) paint();
  return { request, openInClient, dispose };
}
