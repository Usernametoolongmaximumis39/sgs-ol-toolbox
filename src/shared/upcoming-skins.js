import { schedule } from './schedule.js';

const qualities = ['普通', '稀有', '史诗', '传说', '限定'];
export const skinName = value => typeof value === 'string'
  ? value.replace(/<[^>]*>/g, '').replace(/\s*[*＊]\s*/g, '*').trim() : '';
export const previewableSkin = (id, name) => Number.isSafeInteger(id) && id > 0 && id % 100 !== 0 &&
  !!name && !/测试|未配置|敬请期待|即将上线|暂未开放|占位|预留|待定|经典形象|体验卡|试用/.test(name);

// The game may already have consumed this optional display list.
export function displaySkinIds(config, hiddenOnly = false) {
  const keys = config?.root?.abbreviation?.field;
  const alias = name => Array.isArray(keys) && keys.find(field => field.Long === name)?.Short;
  const id = alias('skinID') || 'a', hidden = alias('hidefornormal') || 'i';
  const ids = new Set();
  const list = config?.generalskin?.items?.item;
  for (const row of Array.isArray(list) ? list : list ? [list] : []) {
    if (!hiddenOnly || +(row?.hidefornormal ?? row?.[hidden]) === 1) ids.add(+(row?.skinID ?? row?.[id]));
  }
  return ids;
}

// An undated old edition or a past opening for the same skin rules out a
// first release. A later shop offer or dynamic upgrade is not evidence.
export function scheduledSkins(config, now = Date.now()) {
  const raw = config?.root?.manu?.item;
  const rows = Array.isArray(raw) ? raw : raw ? [raw] : [];
  if (!rows.length || rows.length > 30000) return null;
  const byId = new Map(), hidden = displaySkinIds(config, true);
  for (const row of rows) {
    const skinId = +row?.skinID;
    if (!Number.isSafeInteger(skinId) || skinId <= 0) continue;
    if (byId.get(skinId) === null) continue;
    const period = schedule(row.SellTime, now);
    const name = skinName(row.name);
    if (!period || !previewableSkin(skinId, name) || +row.hidefornormal === 1 || hidden.has(skinId)) {
      byId.set(skinId, null);
      continue;
    }
    if (byId.get(skinId)?.start <= period.start) continue;
    const grade = /^0,([0-4])$/.exec(row.skinlevel)?.[1];
    const baseId = Number.isSafeInteger(+row.baseID) && +row.baseID > 0 ? +row.baseID : 0;
    byId.set(skinId, { skinId, name, baseId, ...period, quality: qualities[grade] || '' });
  }
  if (!byId.size) return null;
  return [...byId.values()].filter(Boolean).sort((a, b) => a.start - b.start || a.skinId - b.skinId);
}

// Only consider permanent skin items whose picture and effect identify the
// same skin. Trials, a second shop listing or a crystal alone are insufficient.
export function undatedSkins(config, goodsConfig) {
  const raw = config?.root?.manu?.item, root = goodsConfig?.root || goodsConfig;
  const catalogue = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const goods = root?.goodslist?.goods;
  if (!catalogue.length || catalogue.length > 30000 || !Array.isArray(goods) || !goods.length || goods.length > 200000) return null;
  const known = new Set(catalogue.map(row => +row?.skinID).filter(id => Number.isSafeInteger(id) && id > 0));
  if (!known.size) return null;
  for (const id of displaySkinIds(config)) known.add(id);
  const fields = root.abbreviation?.field;
  const aliases = new Map(Array.isArray(fields) ? fields.map(field => [field.Long, field.Short]) : []);
  const field = (row, key) => row[key] ?? row[aliases.get(key)];
  const candidates = new Map(), crystals = new Set();
  for (const row of goods) {
    if (!row) continue;
    const type = +field(row, 'TypeID');
    if (type !== 36 && type !== 124) continue;
    const baseId = +field(row, 'ID');
    if (!Number.isSafeInteger(baseId) || baseId <= 0) continue;
    const effect = +field(row, 'usedeffect');
    if (type === 124) { crystals.add(effect); continue; }
    const skinId = +field(row, 'PicID');
    if (known.has(skinId)) continue;
    if (field(row, 'SellTime')) {
      known.add(skinId);
      candidates.delete(skinId);
      continue;
    }
    if (effect !== skinId || +field(row, 'period') !== 315360000 || +field(row, 'PropPosID') !== 4 ||
        +field(row, 'clientControl') || +field(row, 'shoppresent') || +field(row, 'shopvisual') || +field(row, 'usingType')) continue;
    const name = skinName(field(row, 'name'));
    if (previewableSkin(skinId, name) && /^[^*]+\*[^*]+$/.test(name) && baseId > (candidates.get(skinId)?.baseId || 0)) {
      candidates.set(skinId, { skinId, baseId, name });
    }
  }
  return [...candidates.values()].sort((a, b) => b.baseId - a.baseId)
    .map(entry => ({ ...entry, crystal: crystals.has(entry.skinId) }));
}
