import { ResourceScope } from '../../../core/resources.js';
import { read } from '../../../shared/safe-read.js';
import { cardFace, playType } from '../replay/model.js';
import { PUBLIC_PLAY_RETURNS } from '../replay/skill-states.js';
import { createModelPilot } from './model-pilot.js';

export const DEFAULT_MODEL_URL = 'http://127.0.0.1:17975';
const SEATS = [0, 1, 2];
const SKILLS = { 5: '铁骑', 13: '连营', 18: '遗计', 21: '无双', 24: '奇谋', 29: '蛊惑', 34: '双雄' };
const valid = (n, low, high) => Number.isSafeInteger(n) && n >= low && n <= high;
const rank = n => valid(n, 3, 17);
const point = (type, score) => type === 9999 ? 17 : score % 10000;
const known = c => !c?.hidden && valid(c?.id, 1, 999999) && rank(c.rank) && valid(c.suit, 1, 5);
const safeCard = c => ({ id: c.id, rank: c.rank, suit: c.suit,
  ...(valid(c.wildSkill, 1, 100) && { wildSkill: c.wildSkill }) });

function publicPlay(previous) {
  const { type, score, cards } = previous;
  const main = point(type, score);
  if (!valid(type, 1, 9999) || !valid(score, 1, 1000000) || !rank(main) ||
      !cards?.length || !cards.every(known)) return null;
  return { type, rank: main, score, cards: cards.map(c => ({ ...safeCard(c),
    ...(rank(c.wild) && { as: c.wild }), ...(c.virtual && { virtual: true }) })) };
}

function publicHistory(history) {
  const out = [];
  for (const e of history) {
    if (e.hidden || !SEATS.includes(e.seat)) continue;
    if (e.type === 'pass') out.push({ seat: e.seat, type: 0, rank: 0, size: 0 });
    if (e.type !== 'play' || !valid(e.combination, 1, 9999) || !valid(e.count, 1, 64) ||
        !valid(e.score, 1, 1000000)) continue;
    const r = point(e.combination, e.score);
    if (!rank(r)) continue;
    const complete = e.cards?.length === e.count && e.cards.every(known);
    out.push({ seat: e.seat, type: e.combination, rank: r, size: e.count,
      ...(complete && { ranks: e.cards.map(c => c.rank) }) });
  }
  return out.slice(-400);
}

// A remembered card is not itself proof that it is public. Match both the
// original face-up play and the complete return, including the physical ID.
function confirmedReturn(history, seat, c) {
  if (!PUBLIC_PLAY_RETURNS.has(c.source)) return false;
  const matches = (a, b) => known(a) && known(b) && !a.virtual && !b.virtual &&
    a.id === b.id && a.rank === b.rank && a.suit === b.suit;
  let gain;
  for (let i = history.length - 1; i >= 0; --i) {
    const e = history[i];
    if (!gain) {
      if (e.type !== 'gain' || e.seat !== seat || !e.cards?.some(a => a.id === c.id)) continue;
      if (e.origin !== 'played' || e.hidden || e.skill !== c.source || !SEATS.includes(e.from) ||
          e.cards.length !== e.count || new Set(e.cards.map(a => a.id)).size !== e.count ||
          !e.cards.some(a => matches(a, c))) return false;
      gain = e;
    } else if (e.type === 'play' && e.seat === gain.from) {
      return !e.hidden && e.cards?.length === e.count && e.cards.every(known) &&
        gain.cards.every(a => e.cards.some(b => matches(a, b)));
    }
  }
  return false;
}

function publicRanks(s, p) {
  if (p.id === s.selfSeat) return [];
  const cards = new Map();
  for (const c of p.visibleHand) {
    if (!known(c) || c.virtual || s.hand.some(h => h.id === c.id)) continue;
    // The table removes this marker on play, transfer or any uncertain
    // departure. Never rebuild the landlord's hand from the initial award.
    if (c.remembered && !(p.role === 1 && c.source === '底牌' && s.bottom?.some(b =>
      known(b) && b.id === c.id && b.suit === c.suit && b.rank === c.rank)) &&
      !confirmedReturn(s.history, p.id, c)) continue;
    cards.set(c.id, c.rank);
  }
  return cards.size > p.count ? [] : [...cards.values()];
}

// This is the only wire projection. Never serialize a table, transport event,
// user, snapshot, skill menu, option key, or even a whole hand-card object.
export function modelObservation(s) {
  if (!s?.adviceTurn || s.turnSeat !== s.selfSeat || s.phase !== 202 || s.ended || s.pending ||
      s.trustee || s.trusteePending || s.decision || s.leaving) return null;
  const { selfSeat: seat, hand, canPass, adviceTurn: { reference } } = s;
  const rows = SEATS.map(i => s.seats.find(p => p.id === i));
  if (!SEATS.includes(seat) || rows.some(p => !p || !valid(p.count, 1, 36)) ||
      rows.filter(p => p.role === 1).length !== 1 || rows.filter(p => p.role === 3).length !== 2 ||
      !hand.length || hand.length > 28 || hand.length !== rows[seat].count || !hand.every(c => known(c) && !c.virtual) ||
      hand.filter(c => c.wildSkill).length > 1 ||
      new Set(hand.map(c => c.id)).size !== hand.length) return null;
  const previous = reference && publicPlay(reference);
  if (canPass ? !previous || !SEATS.includes(reference.seat) : reference !== null) return null;
  const heroes = rows.map(p => valid(p.generalId, 8000, 8048) ? p.generalId - 7999 : 0);
  const skillUses = rows.map((p, i) => p.skillUses[heroes[i]] ?? 0);
  const skill = heroes[seat], uses = skillUses[seat];
  const next = rows.findIndex(p => p.showSeat === (rows[seat].showSeat + 1) % 3);
  const allowedSkills = s.skills.filter(v => v.id === skill && SKILLS[v.id] && v.enabled).map(v => v.id);
  const marks = rows[seat].skillStates;
  const must = !canPass && marks.find(m => m.id === 100022)?.cards?.[0];
  const requiredCardId = must && hand.some(c => c.id === must) ? must : null;
  if (must && !requiredCardId) return null;
  const held = new Set(marks.find(m => m.id === 100018)?.cards || []);
  const remaining = Array.from({ length: 18 }, (_, i) => i < 3 ? 0 : s.remaining?.[i]);
  return {
    seat, landlord: rows.findIndex(p => p.role === 1), counts: rows.map(p => p.count),
    hand: hand.map(c => ({ ...safeCard(c), ...(held.has(c.id) && { yiji: true }) })),
    previous, previousSeat: reference?.seat ?? null, canPass,
    skill, uses, heroes, skillUses, history: publicHistory(s.history),
    allowedSkills,
    ...(valid(s.rate, 1, 2047) && { rate: s.rate }),
    ...(requiredCardId && { requiredCardId }),
    ...(SEATS.includes(next) && next !== seat && { next }),
    ...(remaining.every(x => valid(x, 0, 4)) && { remaining }),
    visibleRanks: rows.map(p => publicRanks(s, p)),
  };
}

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
function label(c) { return c.symbol + c.face; }
function suggestion(row, input) {
  const m = row?.move;
  if (!probability(row?.probability) || !valid(m?.type, 0, 9999) || !Array.isArray(m.cards) ||
      m.cards.length > input.hand.length + 1 || (m.skill && !input.allowedSkills.includes(m.skill))) return null;
  if (m.type === 0) return input.canPass && !m.cards.length ? { title: '不出', cards: '', chance: percent(row.probability) } : null;
  if (!m.cards.length) return null;
  const seen = new Set();
  let virtual = false;
  const cards = [];
  for (const c of m.cards) {
    if (!c || seen.has(c.id)) return null;
    seen.add(c.id);
    if (c.virtual && m.skill === 13 && !virtual && rank(c.rank)) {
      cards.push('虚' + cardFace(0, 0, c.rank).face);
      virtual = true;
      continue;
    }
    const held = input.hand.find(card => card.id === c.id);
    if (!held) return null;
    const declared = c.as || c.rank || held.rank;
    if (!rank(declared)) return null;
    const from = label(cardFace(held.id, held.suit, held.rank));
    cards.push(declared === held.rank ? from : from + '→' + cardFace(0, 0, declared).face);
  }
  if (input.requiredCardId && !seen.has(input.requiredCardId)) return null;
  const title = (m.skill ? SKILLS[m.skill] + ' · ' : '') + playType(m.type, m.cards.length);
  return { title, cards: cards.join(' '), chance: percent(row.probability) };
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
      stop();
      pilot.reset();
      enabled = ready = false;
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
    onTableEvent: pilot.event,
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
