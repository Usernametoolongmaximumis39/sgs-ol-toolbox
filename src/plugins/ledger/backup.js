import { YUANBAO } from './model.js';

export const BACKUP_LIMIT = 16 * 1024 * 1024;
const key = id => typeof id === 'string' && /^[a-z0-9-]{8,80}$/i.test(id);
const positive = n => Number.isSafeInteger(n) && n > 0;
const exported = s => typeof s === 'string' && positive(Date.parse(s)) && new Date(s).toISOString() === s;
const label = (s, max = 160) => typeof s === 'string' && s.length <= max;
const currency = 'DbsCUpdatauserYaunbaoNtf';
const reward = 'DbsCcUserGoodshintNtf';
const goods = [reward, 'DbsCcUpdategoodsAttribNtf', 'DbsCcUserDelgoodsNtf', currency];
const notice = ['记录缺口', 'ClientLoginRep', 'decodeClientSecretExploreRep'];
const items = list => Array.isArray(list) && list.length <= 4096 && list.every(row =>
  positive(row?.id) && Number.isSafeInteger(row.delta) && row.delta !== 0 && label(row.name));

function valid(row) {
  if (!key(row?.id) || !key(row.session) || !positive(row.at) || row.at > 8640000000000000 || !items(row.items)) return false;
  if (row.note != null && !label(row.note, 4096) || row.giver != null && !label(row.giver, 100)) return false;
  if (row.type != null && !Number.isSafeInteger(row.type) || row.rewards != null && !items(row.rewards)) return false;
  if (row.kind !== 'prayer' && row.prayer != null) return false;
  if (row.kind === 'notice') return !row.items.length && notice.includes(row.source);
  if (row.kind === 'prayer') return !row.items.length && row.source === 'decodeClientSecretExploreRep' &&
    positive(row.prayer?.secId) && positive(row.prayer.times) && label(row.prayer.name) &&
    (row.prayer.itemId == null || positive(row.prayer.itemId));
  if (row.kind !== 'goods' || !goods.includes(row.source)) return false;
  // Older exports can keep a matched prayer event after its item was
  // reconciled. An empty currency event would only occupy a real event's ID.
  if (!row.items.length) return row.prayerReward === true && row.type === 2010 && row.source === reward;
  return row.items.every(item => (item.id === YUANBAO) === (row.source === currency));
}

export function parseLedgerBackup(text, owner) {
  if (!owner || typeof text !== 'string' || text.length > BACKUP_LIMIT)
    throw Error('仅支持不超过 16 MB 的本号账本文件。');
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''), (name, value) => {
      if (['__proto__', 'constructor', 'prototype'].includes(name)) throw Error();
      return value;
    });
  } catch {
    throw Error('文件解析失败，请选择账本导出的 JSON，原文件已保留。');
  }
  if (data?.schema !== 1 || !Array.isArray(data.records) || !exported(data.exportedAt) || data.records.length > 50000)
    throw Error('无法识别此备份版本或超过 5 万条。已保留原数据。');
  if (data.account?.id !== owner) throw Error('备份归属与当前账号不一致，未导入。');
  const unique = new Map();
  let income = 0, expense = 0;
  for (const row of data.records) {
    if (row?.account !== owner) throw Error('备份中混有其他账号或缺少归属，未导入。');
    if (!valid(row)) throw Error('备份中含未知或不完整记录，未写入。请保留原文件。');
    if (unique.has(row.id)) {
      if (JSON.stringify(unique.get(row.id)) !== JSON.stringify(row)) throw Error('备份含同编号的冲突记录，未写入。');
      continue;
    }
    unique.set(row.id, row);
    for (const item of row.items) {
      if (item.id !== YUANBAO) continue;
      if (item.delta > 0) income += item.delta;
      else expense -= item.delta;
      if (!Number.isSafeInteger(income) || !Number.isSafeInteger(expense)) throw Error('元宝金额超出可核对范围，未写入。');
    }
  }
  return { owner, expense, income, rows: [...unique.values()].map(row => ({ ...row, restoredLocally: true })) };
}
