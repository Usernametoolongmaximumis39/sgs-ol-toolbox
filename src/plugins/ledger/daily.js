import { YUANBAO } from './model.js';

const DAY = 86400000, OFFSET = 8 * 3600000;
// These notices also occur in existing local archives. They only concern
// the inventory / prayer streams. An unrecognized interruption stays visible.
export const itemGaps = {
  count: '收到未知物品实例的数量变动，无法计算该次收支；已重新读取背包基线。',
  remove: '移除通知包含未观察到基线的物品实例，无法还原其消耗数量。',
  prayer: '祈愿台成功回包缺少活动或次数，未推算次数。',
  invalid: '部分物品或祈愿消息无法处理，已重新读取背包基线。'
};
const unrelated = new Set(Object.values(itemGaps));

export function walletNotice(row) {
  return row.kind === 'notice' && !['ClientLoginRep', 'decodeClientSecretExploreRep'].includes(row.source)
    && !(row.source === '记录缺口' && unrelated.has(row.note));
}

export function walletInterrupted(session, from = 0, to = Infinity) {
  const at = session?.currencyGapAt;
  return at == null ? !!session?.incomplete : at > 0 && at >= from && at <= to;
}

// Game day boundaries are in Beijing time, regardless of the computer's zone.
export function todayRange(now = Date.now()) {
  return { from: Math.floor((now + OFFSET) / DAY) * DAY - OFFSET, to: now };
}

export function dailyYuanbao(view, owner, now = Date.now()) {
  const { from, to } = todayRange(now);
  if (!owner || view.who?.id !== owner) return { status: 'unknown' };
  if (view.loading) return { status: 'loading' };
  if (view.error && !view.records?.length) return { status: 'error' };
  let income = 0, expense = 0, count = 0, partial = !!view.error || walletInterrupted(view.session, from, to);
  const ids = new Set();
  for (const row of view.records || []) {
    if (row.account !== owner || !Number.isSafeInteger(row.at) || row.at < from || row.at > to) continue;
    if (row.id && ids.has(row.id)) continue;
    if (row.id) ids.add(row.id);
    if (walletNotice(row)) partial = true;
    for (const item of row.items || []) {
      if (Number(item.id) !== YUANBAO || item.delta === 0) continue;
      if (!Number.isSafeInteger(item.delta)) { partial = true; continue; }
      if (item.delta < 0) expense -= item.delta;
      else income += item.delta;
      if (!Number.isSafeInteger(income) || !Number.isSafeInteger(expense)) return { status: 'error' };
      count++;
    }
  }
  if (!count) return { from, to, status: partial ? 'incomplete' : 'empty' };
  return { status: 'ok', income, expense, count, partial, from, to };
}
