// Selection rules ported from 小抄的拓展 2.6.8 (SK_ITEMS / SK_RULES).
export const ITEMS = [
  ['huijuanmaobi', '绘卷毛笔', '毛笔', '仅 3 支装'], ['gongxun', '功勋', '功勋', '不限数量'],
  ['pifubao', '皮肤包', '皮肤包', '不限数量'], ['qizhenduobaoquan', '奇珍夺宝券', '奇珍夺宝券', '仅 10 张装'],
  ['duobaoquan', '夺宝券', '夺宝券', '仅 10 张装，不含奇珍夺宝券'], ['zhaomuling', '招募令', '招募令', '不限数量'],
  ['qifulideng', '祈福灯', '祈福灯', '仅 6666 元宝的 10 个装'], ['longzhu', '龙珠', '龙珠', '仅 5 个装，匹配各期名称'],
];
export const normalize = text => String(text ?? '').replace(/[\s\u00a0]+/g, '').toLowerCase();
const exactName = value => normalize(String(value ?? '').normalize('NFKC'));
export const GENERAL_RULE_LIMIT = 20;
export const TRIAL_PRICE = 500;

// A pasted shop label may include the duration. Keep qualifiers such as 界 and 谋.
export function trialName(value) {
  if (typeof value !== 'string') return '';
  const name = value.normalize('NFKC').trim().replace(/\(\s*1\s*天\s*\)$/, '').trim();
  return name.length <= 24 ? name : '';
}
export const trialKey = value => exactName(trialName(value));

export function generalRule(price, name) {
  if (typeof price !== 'number' || !Number.isSafeInteger(price) || price <= 0 || typeof name !== 'string') return null;
  return { price, name: name.trim().slice(0, 24) };
}

export const generalRuleKey = rule => `${rule.price}:${exactName(rule.name)}`;

export function cleanConfig(value = {}) {
  const generals = (Array.isArray(value.generals) ? value.generals : []).map(rule => generalRule(rule?.price, rule?.name)).filter(Boolean);
  const trials = (Array.isArray(value.trialNames) ? value.trialNames : []).map(trialName).filter(Boolean);
  return { enabled: value.enabled === true, items: Object.fromEntries(ITEMS.map(([id]) => [id, (value.items?.[id] ?? ['gongxun', 'pifubao'].includes(id)) === true])),
    trialMode: value.trialMode === 'all' || value.trialMode === 'named' ? value.trialMode : 'off',
    trialNames: [...new Map(trials.map(name => [trialKey(name), name])).values()].slice(0, GENERAL_RULE_LIMIT),
    custom: [...new Map((Array.isArray(value.custom) ? value.custom : []).filter(s => typeof s === 'string').map(s => s.trim().slice(0, 24)).filter(Boolean).map(s => [normalize(s), s])).values()].slice(0, 20),
    generals: [...new Map(generals.map(rule => [generalRuleKey(rule), rule])).values()].slice(0, GENERAL_RULE_LIMIT) };
}
export function keywords(config) { return [...ITEMS.filter(([id]) => config.items[id]).map(([, , kw]) => kw), ...config.custom]; }
export function matches(row, keyword) {
  const kw = normalize(keyword), text = normalize(row.name);
  if (!kw || !text.includes(kw) || (kw === '夺宝券' && text.includes('奇珍夺宝券'))) return false;
  if (/龙珠/.test(kw) && row.count !== 5) return false;
  if (/毛笔/.test(kw) && row.count !== 3) return false;
  if (/夺宝券/.test(kw) && row.count !== 10) return false;
  if (/祈福灯/.test(kw) && (row.count !== 10 || row.price !== 6666 || row.currency !== 2)) return false;
  return true;
}
export function matchesGeneral(row, rule) {
  return !row.trialName && row.general === true && row.owned === false && row.count === 1 && row.currency === 2 && row.price === rule.price &&
    (!rule.name || exactName(row.name) === exactName(rule.name));
}
export function isTrialOffer(row) {
  return Boolean(row.trialName) && row.owned === false && row.count === 1 && row.currency === 3 && row.price === TRIAL_PRICE;
}
export function matchesTrial(row, config) {
  return isTrialOffer(row) &&
    (config.trialMode === 'all' || config.trialMode === 'named' && config.trialNames.some(name => trialKey(name) === trialKey(row.trialName)));
}
export function matchesReservation(row, target) {
  const label = exactName(row.name), name = exactName(target.name);
  const counted = /^(.*?)[*×x](\d+)$/.exec(label);
  const sameName = label === name || (counted?.[1] === name && Number(counted[2]) === target.count);
  return sameName && row.count === target.count && row.price === target.price && row.currency === target.currency && row.startMs === target.startsAt;
}
export function roundStart(now) {
  // Official rounds use China time, independent of the computer's timezone.
  const shifted = now + 8 * 3600000, date = new Date(shifted), hour = date.getUTCHours();
  const pick = [0, 8, 12, 19].filter(h => h <= hour).at(-1);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), pick) - 8 * 3600000;
}
export const rowKey = row => [row.actId, row.itemId, row.baseId, row.startMs].join('|');
export function blocked(row, now) {
  if (!row.valid) return '数据未就绪';
  if (row.endMs <= now) return '已结束';
  if ((row.general === true || row.trialName) && row.owned !== false) return row.owned === true ? '已拥有武将' : '等待同步武将持有状态';
  if (row.limit > 0 && row.bought >= row.limit) return '限购已满';
  if (row.stock <= 0) return '已售罄';
  return '';
}
export function rowLabel(row) { return `${row.price} ${['', '通用元宝', '元宝', '银两'][row.currency] || '未知货币'} · ${row.name} ×${row.count}`; }
