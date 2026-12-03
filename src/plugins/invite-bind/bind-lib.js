/**
 * 互绑笔记 · 纯逻辑层
 *
 * 只做本地记账与文本生成，不读游戏界面、不联网、不自动操作。
 * 规则依据游戏内「周年臻礼」说明：每日最多绑 3 个邀请码，活动期间同一个码只能绑一次。
 */

export const DAILY_LIMIT = 3;
export const STATE_KEY = 'state-v1';

/** 绑定码：8 位、大写字母+数字，且至少一个字母。 */
export function normalizeCode(raw) {
  const text = String(raw ?? '').trim().toUpperCase();
  if (text.length !== 8 || !/^[A-Z0-9]{8}$/.test(text) || !/[A-Z]/.test(text)) return null;
  return text;
}

/** 从一段文字（可多行、可整段聊天记录）里挑出所有码，按出现顺序去重。 */
export function extractCodes(text) {
  const out = [];
  for (const token of String(text ?? '').match(/[A-Za-z0-9]{8,}/g) || []) {
    if (token.length !== 8) continue;
    const code = normalizeCode(token);
    if (code && !out.includes(code)) out.push(code);
  }
  return out;
}

/** 本地日期键。 */
export function dayKey(date = new Date()) {
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 干净的空状态（读不到存档时用它，字段缺失也能跑）。 */
export function emptyState() {
  return { myCode: '', codes: [] };
}

/** 把存档规整成可用状态，脏数据一律丢弃而不是抛错。 */
export function normalizeState(raw) {
  const state = emptyState();
  if (!raw || typeof raw !== 'object') return state;
  const mine = normalizeCode(raw.myCode);
  if (mine) state.myCode = mine;
  const seen = new Set();
  for (const item of Array.isArray(raw.codes) ? raw.codes : []) {
    const code = normalizeCode(item?.code);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    state.codes.push({
      code,
      note: typeof item?.note === 'string' ? item.note.slice(0, 40) : '',
      boundAt: /^\d{4}-\d{2}-\d{2}$/.test(String(item?.boundAt ?? '')) ? item.boundAt : '',
      addedAt: Number(item?.addedAt) || 0,
    });
  }
  return state;
}

/** 批量加入码，返回新增/重复/无效的明细，便于面板给出准确反馈。 */
export function addCodes(state, text, now = Date.now()) {
  const existing = new Set(state.codes.map(item => item.code));
  const added = [];
  let duplicates = 0;
  const all = extractCodes(text);
  for (const code of all) {
    if (existing.has(code) || code === state.myCode) {
      duplicates++;
      continue;
    }
    existing.add(code);
    state.codes.push({ code, note: '', boundAt: '', addedAt: now });
    added.push(code);
  }
  return { added, duplicates, invalid: String(text ?? '').trim() ? 0 : 1 };
}

/** 标记已绑；同一天重复标记不重复计数。 */
export function markBound(state, code, today = dayKey()) {
  const normalized = normalizeCode(code);
  const item = state.codes.find(entry => entry.code === normalized);
  if (!item) return { ok: false, reason: 'MISSING' };
  if (item.boundAt) return { ok: false, reason: 'ALREADY', boundAt: item.boundAt };
  item.boundAt = today;
  return { ok: true, boundAt: today };
}

/** 撤销「已绑」。 */
export function unmarkBound(state, code) {
  const item = state.codes.find(entry => entry.code === normalizeCode(code));
  if (!item) return false;
  item.boundAt = '';
  return true;
}

/** 删除一个码。 */
export function removeCode(state, code) {
  const normalized = normalizeCode(code);
  const index = state.codes.findIndex(entry => entry.code === normalized);
  if (index < 0) return false;
  state.codes.splice(index, 1);
  return true;
}

/** 今天已经绑了几个。 */
export function boundToday(state, today = dayKey()) {
  return state.codes.filter(item => item.boundAt === today).length;
}

/** 今天还剩几个名额。 */
export function remainingToday(state, today = dayKey()) {
  return Math.max(0, DAILY_LIMIT - boundToday(state, today));
}

/** 今天还能去绑的候选（排除已绑过的、以及自己的码）。 */
export function pendingCodes(state) {
  return state.codes.filter(item => !item.boundAt).map(item => item.code);
}

/** 复制到群里的互绑宣言。 */
export function shareText(state, today = dayKey()) {
  const mine = state.myCode || '（还没填我的码）';
  const remain = remainingToday(state, today);
  return `我的码 ${mine}，求互绑～今天还剩 ${remain}/${DAILY_LIMIT} 个名额，看到就绑，我回绑。`;
}

/** 待绑清单文本，方便一次贴给朋友。 */
export function pendingText(state) {
  const list = pendingCodes(state);
  if (!list.length) return '暂时没有待绑的码。';
  return [`待绑 ${list.length} 个：`, ...list.map((code, index) => `${index + 1}. ${code}`)].join('\n');
}
