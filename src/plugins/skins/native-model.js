import { readInventory, QUALITY_NAMES } from './model.js';

export { QUALITY_NAMES };
export const DYNAMIC_GROUPS = [
  { id: 'type', title: '动态类型', options: [['none', '无动态'], ['unlock', '需解锁动态'], ['innate', '自带动态']] },
  { id: 'ownership', title: '动态拥有', options: [['missing', '未拥有动态'], ['owned', '已有动态']] },
  { id: 'method', title: '解锁方式', options: [['cinnabar', '可朱砂升级'], ['crystalOnly', '仅水晶升级']] },
  { id: 'materials', title: '水晶准备', options: [['crystalReady', '已有水晶'], ['crystalMissing', '缺少水晶']] },
];
export const OWNERSHIP_OPTIONS = [['all', '全部'], ['owned', '已拥有'], ['missing', '未拥有']];
export const CRAFT_OPTIONS = [['all', '全部'], ['yes', '可朱砂制作'], ['no', '不可制作']];
export const TRAIT_OPTIONS = [
  ['duplicateOnly', '多余可分解'],
  ['temporaryOnly', '限时皮肤'],
  ['favoriteOnly', '已收藏'],
  ['multiFormOnly', '多形态'],
  ['qbanOnly', 'Q版'],
];
export const SORT_OPTIONS = [
  ['default', '默认顺序', '默认'],
  ['quality', '品质高→低', '品质↓'],
  ['favorite', '收藏优先', '收藏↑'],
  ['count', '持有数多→少', '数量↓'],
  ['price', '朱砂价低→高', '价低↑'],
];
export const read = fn => { try { return fn(); } catch { return undefined; } };
export const emptyDynamicFilters = () => Object.fromEntries(DYNAMIC_GROUPS.map(group => [group.id, []]));
export const dynamicFilterCount = filters => DYNAMIC_GROUPS.reduce((n, group) => n + (filters?.[group.id]?.length || 0), 0);

export function createFilterState(overrides = {}) {
  return {
    group: 'country', quality: 0, lastCountry: 1, sort: 'default',
    ownership: 'all', owned: true, missing: true, qualities: [], craft: 'all',
    backgroundOnly: false, duplicateOnly: false, temporaryOnly: false, favoriteOnly: false,
    multiFormOnly: false, qbanOnly: false, upcoming: false, upcomingTab: false,
    dynamic: emptyDynamicFilters(), query: '', searchOpen: false,
    ...overrides,
  };
}

export function setOwnership(state, ownership) {
  const value = ownership === 'owned' || ownership === 'missing' ? ownership : 'all';
  state.ownership = value;
  state.owned = value !== 'missing';
  state.missing = value !== 'owned';
  return state;
}

export function resolveOwnership(state) {
  if (state?.ownership === 'owned' || state?.ownership === 'missing' || state?.ownership === 'all') return state.ownership;
  if (state?.owned === true && state?.missing === false) return 'owned';
  if (state?.owned === false && state?.missing === true) return 'missing';
  if (state?.owned === false && state?.missing === false) return 'none';
  return 'all';
}

export function resetFilters(state, { keepTab = false } = {}) {
  setOwnership(state, 'all');
  state.qualities = [];
  state.craft = 'all';
  state.backgroundOnly = false;
  state.duplicateOnly = false;
  state.temporaryOnly = false;
  state.favoriteOnly = false;
  state.multiFormOnly = false;
  state.qbanOnly = false;
  state.upcomingTab = keepTab && state.upcomingTab === true;
  state.upcoming = state.upcomingTab;
  state.dynamic = emptyDynamicFilters();
  state.query = '';
  return state;
}

// The original preset is a removable filter. The dedicated tab uses the same
// catalogue, but clearing a search or filters must leave the tab selected.
export function selectUpcomingTab(state, selected) {
  if (selected && !state.upcoming) {
    const query = state.query;
    resetFilters(state);
    state.query = query;
  }
  state.upcoming = state.upcomingTab = selected;
}

export const FILTER_PRESETS = [
  {
    id: 'crystalReady', label: '可水晶升动',
    isActive: state => resolveOwnership(state) === 'owned'
      && state.dynamic?.ownership?.length === 1 && state.dynamic.ownership[0] === 'missing'
      && state.dynamic?.materials?.length === 1 && state.dynamic.materials[0] === 'crystalReady',
    toggle(state) {
      if (this.isActive(state)) {
        setOwnership(state, 'all');
        state.dynamic.ownership = [];
        state.dynamic.materials = [];
      } else {
        resetFilters(state);
        setOwnership(state, 'owned');
        state.dynamic.ownership = ['missing'];
        state.dynamic.materials = ['crystalReady'];
      }
    },
  },
  {
    id: 'craftMissing', label: '可朱砂合成',
    isActive: state => resolveOwnership(state) === 'missing' && state.craft === 'yes',
    toggle(state) {
      if (this.isActive(state)) {
        setOwnership(state, 'all');
        state.craft = 'all';
      } else {
        resetFilters(state);
        setOwnership(state, 'missing');
        state.craft = 'yes';
      }
    },
  },
  {
    id: 'duplicates', label: '多余可分解',
    isActive: state => state.duplicateOnly === true,
    toggle(state) {
      const next = !state.duplicateOnly;
      if (next) resetFilters(state);
      state.duplicateOnly = next;
    },
  },
  {
    id: 'favorites', label: '已收藏',
    isActive: state => state.favoriteOnly === true,
    toggle(state) {
      const next = !state.favoriteOnly;
      if (next) resetFilters(state);
      state.favoriteOnly = next;
    },
  },
  {
    id: 'upcoming', label: '即将上线',
    isActive: state => state.upcoming === true,
    toggle(state) {
      const next = !state.upcoming;
      resetFilters(state);
      state.upcoming = next;
    },
  },
  {
    id: 'background', label: '横版背景', needsBackground: true,
    isActive: state => state.backgroundOnly === true,
    toggle(state) {
      const next = !state.backgroundOnly;
      if (next) resetFilters(state);
      state.backgroundOnly = next;
    },
  },
];

// Public type-124 goods metadata is independent of account inventory. A skin can
// support BOTH cinnabar and its matching crystal even when no crystal is owned.
const crystalCatalogues = new WeakMap();
export function readCrystalCatalogue(config) {
  if (!config || typeof config !== 'object') return { ready: false, skinIds: new Set() };
  if (crystalCatalogues.has(config)) return crystalCatalogues.get(config);
  const root = config.root || config, rows = read(() => root.goodslist.goods), fields = read(() => root.abbreviation.field);
  const result = { ready: false, skinIds: new Set() };
  if (!Array.isArray(rows) || !rows.length || rows.length > 200000) return result;
  const aliases = new Map(Array.isArray(fields) ? fields.map(field => [field.Long, field.Short]) : []);
  const field = (row, key) => read(() => row[key]) ?? read(() => row[aliases.get(key)]);
  result.ready = true;
  for (const row of rows) {
    if (Number(field(row, 'TypeID') ?? read(() => row.typeID)) !== 124) continue;
    const effect = field(row, 'usedeffect');
    const skinId = Number(read(() => row.firstUsedEffect) ?? (typeof effect === 'string' ? effect.split(';')[0].split(',')[0] : effect));
    if (Number(field(row, 'ID')) > 0 && Number.isSafeInteger(skinId) && skinId > 0) result.skinIds.add(skinId);
    else result.ready = false;
  }
  crystalCatalogues.set(config, result); return result;
}

export function readDynamicMaterials(runtime) {
  const result = { crystalCounts: new Map(), crystalsKnown: false };
  if (!runtime?.ready) return result;
  const entries = read(() => runtime.goodsManager.GetGoodsListByType(124));
  if (!Array.isArray(entries) || entries.length > 20000) return result;
  result.crystalsKnown = true;
  const seen = new Set();
  for (const item of entries) {
    const skinId = Number(read(() => item.baseInfo.firstUsedEffect)), count = read(() => item.Count), id = read(() => item.ID);
    if (!Number.isSafeInteger(skinId) || skinId <= 0 || !Number.isSafeInteger(count) || count < 0) { result.crystalsKnown = false; continue; }
    if (id != null) { if (seen.has(String(id))) continue; seen.add(String(id)); }
    result.crystalCounts.set(skinId, (result.crystalCounts.get(skinId) || 0) + count);
  }
  return result;
}

export function nativeSkinState(vo, runtime, rawQuality = read(() => vo.skinlevel1?.())) {
  const compose = read(() => vo.ComfromGoodsInfo), composeCost = Number(read(() => compose?.ItemNum));
  const craftable = compose && Number(read(() => compose.ItemID)) === 112101 && Number.isFinite(composeCost) && composeCost > 0 && composeCost < 999999 && read(() => vo.IsInComposeTime) === true ? true
    : !compose || read(() => vo.IsInComposeTime) === false || Number.isFinite(composeCost) ? false : null;
  const craftPrice = craftable === true ? composeCost : null;
  const quality = Number.isInteger(rawQuality) ? rawQuality : null;
  const background = Boolean(read(() => vo.Is169 || vo.IsBanner));
  const multiForm = read(() => vo.IsManyStateDyskin) === true;
  const qban = read(() => vo.IsQBan) === true;
  const entries = runtime?.ready ? read(() => runtime.skinManager.GetSkinListBySkinID(vo.skinID)) : undefined;
  const inv = runtime?.ready ? readInventory(entries) : { owned: null, upgrade: null, count: null, temporary: null };
  const duplicate = inv.count === null ? null : inv.count > 1;
  const favorite = runtime?.favorites instanceof Set ? runtime.favorites.has(vo.skinID) : false;
  const price = read(() => vo.UpdateInfo), rawUpdate = read(() => vo.update);
  const judge = read(() => vo.NewSkinJudge) ?? read(() => vo.newSkinJudge);
  const auto = read(() => vo.ResType) === 3 && [1, 2, 3, 100, 103].includes(judge) && Boolean(rawUpdate);
  const explicitInnate = auto || read(() => vo.IsClenitDynamic) === true || read(() => vo.IsChuChangOnlyDySkin) === true;
  const nativeCapable = read(() => vo.canUpdateDynamic?.());
  const builtInLevel = typeof vo.skinlevel === 'string' && vo.skinlevel.split(',')[0] === '1';
  // Missing upgrade metadata alone is not proof of an innate dynamic skin.
  const innate = explicitInnate || (builtInLevel && !price && !rawUpdate);
  const trialDynamic = Array.isArray(entries) && entries.some(item => read(() => item.Count) > 0
    && read(() => item.baseInfo?.isForeverProp) === false && String(read(() => item.baseInfo?.usingType)) === '1');
  const capable = innate || nativeCapable === true || Boolean(price) || inv.upgrade === true || trialDynamic ? true
    : nativeCapable === false && !rawUpdate ? false : null;
  const materials = runtime?.dynamicMaterials || readDynamicMaterials(runtime);
  const catalogue = runtime?.crystalCatalogue;
  const crystalCount = materials.crystalCounts.get(vo.skinID) ?? (materials.crystalsKnown ? 0 : null);
  const rawCost = read(() => price?.ItemNum), cost = rawCost == null || rawCost === '' ? null : Number(rawCost);
  const cinnabarKnown = Boolean(price) && Number.isFinite(cost) && cost >= 0 || !price && !rawUpdate;
  const supportsCinnabar = !innate && Boolean(price) && Number.isFinite(cost) && cost >= 0 && cost < 999999;
  const sentinelCrystal = Boolean(price) && Number.isFinite(cost) && Math.abs(cost) >= 999999;
  const knownCrystal = catalogue?.skinIds?.has(vo.skinID) || crystalCount > 0;
  // Domain rule: every cinnabar-upgradable dynamic also accepts its crystal.
  // This implication does not depend on a separate product row or inventory.
  const supportsCrystal = innate || capable === false ? false : supportsCinnabar || sentinelCrystal || knownCrystal ? true : catalogue?.ready ? false : null;
  const dynamicType = innate ? 'innate' : capable === false ? 'none' : capable === null ? 'unknown'
    : supportsCinnabar || supportsCrystal === true || inv.upgrade === true ? 'unlock' : 'unknown';
  const dynamicOwned = capable !== true ? null : inv.owned === null ? null : !inv.owned ? false : innate || trialDynamic ? true : inv.upgrade;
  const pending = capable === true && dynamicOwned === false;
  return { ...inv, craftable, craftPrice, quality, background, multiForm, qban, duplicate, favorite,
    capable, innate, dynamicType, dynamicOwned, cinnabarKnown, supportsCinnabar, supportsCrystal, crystalCount,
    methodUnknown: capable === true && !innate && (!cinnabarKnown || !supportsCinnabar && supportsCrystal !== true),
    crystalReady: pending && supportsCrystal === true && crystalCount > 0,
    crystalMissing: pending && supportsCrystal === true && crystalCount === 0 };
}

export function panelFilterCount(state) {
  if (!state) return 0;
  return Number(Boolean(state.upcoming && !state.upcomingTab))
    + (state.upcoming || state.group !== 'quality' ? (state.qualities?.length || 0) : 0)
    + Number(Boolean(state.craft && state.craft !== 'all'))
    + TRAIT_OPTIONS.reduce((n, [key]) => n + Number(Boolean(state[key])), 0);
}

export function activeFilterCount(state) {
  if (!state) return 0;
  return Number(resolveOwnership(state) !== 'all')
    + panelFilterCount(state)
    + dynamicFilterCount(state.dynamic)
    + Number(Boolean(state.backgroundOnly))
    + Number(Boolean(state.query?.trim()));
}

export function hasFilters(state) {
  return activeFilterCount(state) > 0;
}

function matchesDynamic(group, key, status) {
  if (group === 'type') return status.dynamicType === key;
  if (group === 'ownership') return key === 'unknown' ? status.capable !== false && status.dynamicOwned === null
    : status.capable === true && status.dynamicOwned === (key === 'owned');
  if (group === 'method') return status.capable === true && !status.innate && (key === 'unknown' ? status.methodUnknown
    : key === 'cinnabar' ? status.supportsCinnabar : status.cinnabarKnown === true && !status.supportsCinnabar && status.supportsCrystal === true);
  return status[key] === true;
}

export function matchesSkin(row, status, state, search, qualityTab) {
  if (row.isGeneral) return state.group === 'country' && !hasFilters(state);
  const vo = row.skinBaseVo;
  if (!vo) return false;
  // The native window supplies a lazy status reader. Exclude other tabs and
  // search misses before touching inventory or computing dynamic eligibility.
  const qualities = (state.upcoming || state.group !== 'quality') && state.qualities;
  let quality;
  if (qualityTab !== undefined || qualities?.length) {
    quality = status.quality ?? read(() => vo.skinlevel1?.());
    if (qualityTab !== undefined ? quality !== qualityTab : !qualities.includes(quality)) return false;
  }
  const query = state.query?.trim();
  if (query && !search(row, query)) return false;
  if (typeof status === 'function') status = status(vo, quality);
  if (state.backgroundOnly && !(status.background ?? read(() => vo.Is169 || vo.IsBanner))) return false;
  const ownership = resolveOwnership(state);
  if (ownership === 'none') return false;
  if (ownership === 'owned' && status.owned !== true) return false;
  if (ownership === 'missing' && status.owned !== false) return false;
  if (state.craft && state.craft !== 'all' && status.craftable !== (state.craft === 'yes')) return false;
  if (state.duplicateOnly && status.duplicate !== true) return false;
  if (state.temporaryOnly && status.temporary !== true) return false;
  if (state.favoriteOnly && status.favorite !== true) return false;
  if (state.multiFormOnly && status.multiForm !== true) return false;
  if (state.qbanOnly && status.qban !== true) return false;
  return DYNAMIC_GROUPS.every(group => !state.dynamic?.[group.id]?.length
    || state.dynamic[group.id].some(key => matchesDynamic(group.id, key, status)));
}

export function sortSkinRows(rows, sort, statusFn, favoriteRank) {
  if (!Array.isArray(rows) || rows.length < 2 || !sort || sort === 'default') return rows;
  const items = rows.map((row, index) => ({
    row, index,
    status: row.skinBaseVo ? statusFn(row.skinBaseVo) : null,
  }));
  const fav = item => {
    const id = item.row.skinBaseVo?.skinID;
    return favoriteRank?.has(id) ? favoriteRank.get(id) : Number.MAX_SAFE_INTEGER;
  };
  items.sort((a, b) => {
    if (a.row.isGeneral !== b.row.isGeneral) return a.row.isGeneral ? -1 : 1;
    let diff = 0;
    if (sort === 'quality') diff = (b.status?.quality ?? -1) - (a.status?.quality ?? -1);
    else if (sort === 'favorite') diff = fav(a) - fav(b);
    else if (sort === 'count') diff = (b.status?.count ?? -1) - (a.status?.count ?? -1);
    else if (sort === 'price') {
      const ap = a.status?.craftPrice ?? Infinity, bp = b.status?.craftPrice ?? Infinity;
      diff = ap - bp;
    }
    return diff || a.index - b.index;
  });
  return items.map(item => item.row);
}

export function skinTotals(rows, status) {
  const seen = new Set(), result = { total: 0, owned: 0, dynamic: 0, dynamicOwned: 0, unknown: 0 };
  for (const row of rows) {
    const vo = row.skinBaseVo;
    if (!vo || row.isGeneral || seen.has(vo.skinID)) continue;
    seen.add(vo.skinID);
    const value = status(vo); result.total++;
    if (value.owned === true) result.owned++;
    if (value.owned === null) result.unknown++;
    if (value.capable) result.dynamic++;
    if (value.dynamicOwned === true) result.dynamicOwned++;
  }
  return result;
}
