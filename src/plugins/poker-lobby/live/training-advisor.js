// Imported only by the private training window and its regression fixtures.
import { ResourceScope } from '../../../core/resources.js';
import { read } from '../../../shared/safe-read.js';
import { createModelPilot } from './model-pilot.js';
import { modelObservation, describeMove } from './model-view.js';
export { modelObservation };
export const DEFAULT_MODEL_URL = 'http://127.0.0.1:17975';
function address(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  const host = url.hostname;
  const local = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(host);
  const lan = /^(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(host);
  if (url.username || url.password || url.pathname !== '/' || /[?#\\]/.test(raw) ||
      !(url.protocol === 'https:' || (local || lan) && url.protocol === 'http:')) return null;
  return { base: url.origin, local, plainLan: !local && url.protocol === 'http:' };
}

const percent = x => x > 0 && x < .001 ? '<0.1%' : x < 1 && x > .999 ? '>99.9%' : (100 * x).toFixed(1) + '%';
const probability = x => Number.isFinite(x) && x >= 0 && x <= 1;
function suggestion(row, input) {
  const move = probability(row?.probability) && describeMove(row, input);
  return move && { ...move, chance: percent(row.probability) };
}
const MAX_REPLY = 65536;
async function readJSON(response) {
  if (Number(response.headers.get('Content-Length')) > MAX_REPLY) return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  let size = 0, text = '';
  const decoder = new TextDecoder();
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > MAX_REPLY) { await reader.cancel(); return null; }
    text += decoder.decode(chunk.value, { stream: true });
  }
  try { return JSON.parse(text + decoder.decode()); } catch { return null; }
}

export function createPokerAdvisor(ctx, isManaged = () => false) {
  // Both settings are session-only. The token never enters plugin storage,
  // cloud preferences, export bundles, query strings, or diagnostic messages.
  let url = DEFAULT_MODEL_URL, token = '', enabled = false, ready = false;
  let state = {}, session, task, lastKey, owner, model;
  const listeners = new Set();
  const live = () => !ctx.scope.closed && !ctx.scope.signal.aborted;
  function publish(next) {
    state = next;
    if (live()) for (const fn of listeners) fn();
  }
  const pilot = createModelPilot(ctx, isManaged, () => publish(state), current);
  function stop() {
    task?.dispose();
    task = lastKey = null;
  }
  function current() {
    if (!enabled || !ready || !live()) return null;
    const s = session?.read();
    if (!s?.adviceTurn || pilot.handled(s.adviceTurn.key)) return null;
    const input = modelObservation(s);
    const localKey = !input && pilot.passKey(s);
    if (localKey) return { key: localKey, localPass: true };
    return { input, key: input && JSON.stringify([s.adviceTurn.key, input]) };
  }
  function syncAccount() {
    if (!live()) return;
    const id = read(() => ctx.native.account()?.id);
    const changed = Boolean(owner && owner !== id);
    owner = id;
    if (changed) {
      disable();
      token = '';
      url = DEFAULT_MODEL_URL;
      publish({ reset: true, status: '账号已变更，请重新设置' });
    } else pilot.check();
    return changed;
  }
  function refresh() {
    if (!enabled || !ready || !live()) return;
    syncAccount();
    if (!enabled) return;
    pilot.observe();
    const turn = current();
    if (task && lastKey && turn?.key !== lastKey) pilot.fail('分析期间局面已变化');
    if (!turn?.input) {
      stop();
      const status = turn ? '牌权或牌面不完整，此手暂不分析' : '已连接，等待你出牌';
      if (state.status !== status) publish({ status });
      return;
    }
    if (turn.key === lastKey) return;
    stop();
    lastKey = turn.key;
    void call(turn);
  }
  function error(message, health) {
    pilot.fail('模型服务不可用');
    if (health) enabled = ready = false;
    publish({ status: message, error: true });
  }
  async function call(turn) {
    const endpoint = address(url);
    const health = !turn;
    if (!endpoint) return error('请填写本机、局域网 IP 或 HTTPS 服务地址，不含路径或参数', health);
    if (token && !/^[\x21-\x7E]+$/.test(token)) return error('配对码含有无效字符', health);
    const active = task = new ResourceScope();
    const validTask = () => live() && task === active && !active.closed;
    const fail = message => { if (validTask()) error(message, health); };
    publish({ busy: true, status: health ? '正在检查服务' : '正在分析此手' });
    active.timeout(() => { fail('服务响应超时，请检查连接'); active.dispose(); }, 5000);
    try {
      const headers = { Accept: 'application/json' };
      if (token) headers.Authorization = 'Bearer ' + token;
      if (turn) headers['Content-Type'] = 'application/json';
      const response = await ctx.window.fetch(endpoint.base + (health ? '/v1/health' : '/v1/evaluate'), {
        method: health ? 'GET' : 'POST', headers, signal: active.signal,
        body: turn ? JSON.stringify(turn.input) : undefined, cache: 'no-store', mode: 'cors',
        redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
      });
      if (!validTask()) return;
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) return fail('访问被拒绝，请核对配对码和允许来源');
        if (response.status === 422) return fail('模型暂不支持当前局面');
        return fail('服务未接受请求（HTTP ' + response.status + '）');
      }
      const result = await readJSON(response);
      if (!validTask()) return;
      if (result?.ok !== true) return fail('无法识别模型服务的响应');
      if (health) {
        model = typeof result.model === 'string' && /^[A-Za-z0-9._-]{1,80}$/.test(result.model) ? result.model : null;
        if (!enabled) publish({ status: '服务已连接，尚未启用建议' });
        else { ready = true; refresh(); }
        return;
      }
      if (current()?.key !== turn.key) { pilot.fail('局面已变化'); refresh(); return; }
      const choices = Array.isArray(result.ranked) && result.ranked.slice(0, 3).map(r => suggestion(r, turn.input));
      if (!probability(result.value) || !choices?.length || choices.some(c => !c)) return fail('服务返回的候选与当前手牌不符');
      publish({ value: percent(result.value), choices });
      if (validTask()) pilot.play(turn, result, [choices[0].title, choices[0].cards].filter(Boolean).join(' '));
    } catch {
      fail(endpoint.plainLan ? '局域网连接失败，HTTPS 游戏页可改用 HTTPS 服务或本机转发'
        : '连接失败，请检查服务地址、浏览器本地网络权限和允许来源');
    } finally {
      active.dispose();
      if (task === active) task = null;
    }
  }
  function disable() {
    pilot.reset();
    stop();
    model = null;
    enabled = ready = false;
    publish({});
  }
  ctx.scope.add(() => {
    listeners.clear();
    disable();
    session = null;
    token = '';
  });
  return {
    syncAccount,
    manual: pilot.manual,
    onTableEvent(type, data, seat) { pilot.event(type,data,seat); },
    takeover(on, learned = false, passKey, prepareRecovery) {
      if (!on) { pilot.stop('已手动停止接管'); return; }
      if (syncAccount() || !live() || !enabled || !ready || !model || pilot.active()) return;
      if (isManaged() || !pilot.begin(model, learned, passKey, prepareRecovery)) {
        publish({ status: '请确认当前登录、网络和托管状态', error: true });
        return;
      }
      stop();
      refresh();
    },
    attach(scope, readState, controls) {
      syncAccount();
      pilot.attach(scope, controls);
      const target = session = { read: readState };
      scope.add(() => {
        if (target !== session) return;
        session = null;
        if (ready) refresh();
      });
      return () => { if (session === target) refresh(); };
    },
    configure(base, secret) {
      if (syncAccount()) return false;
      if (url === base && token === secret) return;
      url = base;
      token = secret;
      disable();
    },
    enable(on) {
      if (syncAccount()) return;
      disable();
      if (on && live()) { enabled = true; void call(); }
    },
    check() {
      if (!live() || syncAccount()) return;
      pilot.stop('重新连接，接管已停止');
      stop();
      ready = false;
      void call();
    },
    subscribe(fn) {
      listeners.add(fn);
      fn();
      return () => listeners.delete(fn);
    },
    settings: () => ({ url, token }),
    serviceModel: () => ready && enabled ? model : null,
    view: () => ({ ...state, enabled, canTake: Boolean(ready && enabled && model && !isManaged()),
      ...pilot.view(), remote: !address(url)?.local, plainLan: address(url)?.plainLan }),
  };
}
