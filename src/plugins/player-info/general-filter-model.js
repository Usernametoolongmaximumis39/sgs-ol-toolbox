export const KINGDOMS = [
  { id: 1, label: '魏' },
  { id: 2, label: '蜀' },
  { id: 3, label: '吴' },
  { id: 4, label: '群' },
  { id: 6, label: '晋' },
  { id: 5, label: '神' },
];
export const DUAL_KINGDOM = 'dual';

export const QUALITIES = [
  { id: 0, label: '普通' },
  { id: 1, label: '稀有' },
  { id: 2, label: '史诗' },
  { id: 3, label: '传说' },
  { id: 4, label: '限定' },
  { id: 5, label: '祈福' },
];

export const STARS = [
  { id: 1, label: '一阶' },
  { id: 2, label: '二阶' },
  { id: 3, label: '三阶' },
  { id: 4, label: '四阶' },
  { id: 5, label: '五阶' },
];

export const PREFIXES = [
  { id: '神', label: '神', searchEnum: 1 },
  { id: '界', label: '界', searchEnum: 4 },
  { id: '谋', label: '谋', searchEnum: 6 },
  { id: 'SP', label: 'SP', searchEnum: 2 },
  { id: '族', label: '族', searchEnum: 3 },
  { id: '闪', label: '闪', searchEnum: 5 },
  { id: '魔', label: '魔', searchEnum: 7 },
];

// Matches native Pv enum (JinGong=1, FangYu=2, BaoFa=4, KongZhi=8, FuZhu=16).
export const SKILL_TAGS = [
  { bit: 1, label: '进攻' },
  { bit: 2, label: '防御' },
  { bit: 16, label: '辅助' },
  { bit: 4, label: '爆发' },
  { bit: 8, label: '控制' },
];

export const HP_BUCKETS = [
  { id: 'low', label: '≤3血', match: hp => hp > 0 && hp <= 3 },
  { id: 'mid', label: '4血', match: hp => hp === 4 },
  { id: 'high', label: '≥5血', match: hp => hp >= 5 },
];

export const OWN_MODES = [
  { id: 'all', label: '全部' },
  { id: 'owned', label: '已拥有' },
  { id: 'forever', label: '永久' },
  { id: 'temp', label: '周免/体验' },
  { id: 'unowned', label: '未拥有' },
];

export const GENDER_MODES = [
  { id: 'all', label: '全部' },
  { id: 'male', label: '男将' },
  { id: 'female', label: '女将' },
];

export const SORT_MODES = [
  { id: 'default', label: '默认(将灯)' },
  { id: 'star', label: '等阶 ↓' },
  { id: 'quality', label: '品质 ↓' },
  { id: 'officer', label: '官阶分 ↓' },
  { id: 'usage', label: '常用度 ↓' },
];

export const PRESETS = [
  { id: 'upgradable', label: '可升阶', patch: { own: 'forever', notMaxStar: true } },
  { id: 'upcoming', label: '即将上线', patch: { onlyUpcoming: true, onlyRecent: false } },
  { id: 'temp', label: '周免/体验', patch: { own: 'temp' } },
  { id: 'core', label: '高阶主力', patch: { stars: [4, 5], qualities: [2, 3, 4] } },
  { id: 'recent', label: '最近获得', patch: { onlyRecent: true, onlyUpcoming: false } },
  { id: 'ranked', label: '国服/省服', patch: { onlyRanked: true } },
];

const OWN_SET = new Set(OWN_MODES.map(item => item.id));
const GENDER_SET = new Set(GENDER_MODES.map(item => item.id));
const SORT_SET = new Set(SORT_MODES.map(item => item.id));
const KINGDOM_SET = new Set([...KINGDOMS.map(item => item.id), DUAL_KINGDOM]);
const QUALITY_SET = new Set(QUALITIES.map(item => item.id));
const STAR_SET = new Set(STARS.map(item => item.id));
const PREFIX_SET = new Set(PREFIXES.map(item => item.id));
const SKILL_TAG_SET = new Set(SKILL_TAGS.map(item => item.bit));
const HP_SET = new Set(HP_BUCKETS.map(item => item.id));

export function createDefaultFilterState() {
  return {
    query: '',
    own: 'all',
    kingdoms: [],
    qualities: [],
    stars: [],
    notMaxStar: false,
    prefixes: [],
    gender: 'all',
    skillTags: [],
    hpBuckets: [],
    onlyUpcoming: false,
    onlyRecent: false,
    onlyRanked: false,
    sort: 'default',
  };
}

function uniqueValid(list, validSet) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const item of list) {
    if (validSet.has(item) && !seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

export function normalizeFilterState(raw) {
  const base = createDefaultFilterState();
  if (!raw || typeof raw !== 'object') return base;
  const own = OWN_SET.has(raw.own) ? raw.own : 'all';
  const onlyUpcoming = Boolean(raw.onlyUpcoming);
  const onlyRecent = onlyUpcoming ? false : Boolean(raw.onlyRecent);
  return {
    query: typeof raw.query === 'string' ? raw.query : '',
    own,
    kingdoms: uniqueValid(raw.kingdoms, KINGDOM_SET),
    qualities: uniqueValid(raw.qualities, QUALITY_SET),
    stars: uniqueValid(raw.stars, STAR_SET),
    notMaxStar: Boolean(raw.notMaxStar),
    prefixes: uniqueValid(raw.prefixes, PREFIX_SET),
    gender: GENDER_SET.has(raw.gender) ? raw.gender : 'all',
    skillTags: uniqueValid(raw.skillTags, SKILL_TAG_SET),
    hpBuckets: uniqueValid(raw.hpBuckets, HP_SET),
    onlyUpcoming,
    onlyRecent,
    onlyRanked: Boolean(raw.onlyRanked),
    sort: SORT_SET.has(raw.sort) ? raw.sort : 'default',
  };
}

export function isFilterActive(state) {
  const s = normalizeFilterState(state);
  return Boolean(
    s.query.trim() ||
    s.own !== 'all' ||
    s.kingdoms.length ||
    s.qualities.length ||
    s.stars.length ||
    (s.notMaxStar && s.own !== 'unowned') ||
    s.prefixes.length ||
    s.gender !== 'all' ||
    s.skillTags.length ||
    s.hpBuckets.length ||
    s.onlyUpcoming ||
    s.onlyRecent ||
    s.onlyRanked ||
    s.sort !== 'default'
  );
}

export function isCustomSort(state) {
  return SORT_SET.has(state?.sort) && state.sort !== 'default';
}

export function generalId(g) {
  return Number(g?.Id ?? g?.ItemID ?? 0) || 0;
}

export function cleanPrefix(raw) {
  const text = String(raw ?? '').replace(/<[^>]+>/g, '').trim();
  if (!text) return '';
  if (/^sp$/i.test(text)) return 'SP';
  return text;
}

export function generalPrefix(g) {
  const direct = cleanPrefix(g?.TrueSpecifyName || g?.specifyName || g?.GetSpecifyName);
  if (PREFIX_SET.has(direct)) return direct;
  if (typeof g?.IsHaveSpecifyName === 'function') {
    for (const item of PREFIXES) {
      try { if (g.IsHaveSpecifyName(item.searchEnum)) return item.id; } catch {}
    }
  }
  const name = String(g?.ItemName || g?.itemName || '');
  if (direct && PREFIX_SET.has(direct[0])) return direct[0];
  if (/^sp/i.test(name)) return 'SP';
  for (const item of PREFIXES) {
    if (item.id !== 'SP' && name.startsWith(item.id) && name.length > 1) return item.id;
  }
  return direct;
}

export function readOwnState(g, env = {}) {
  const id = generalId(g);
  const own = typeof env.getOwn === 'function' ? env.getOwn(id) : null;
  const hasRaw = typeof env.hasGeneral === 'function' ? Boolean(env.hasGeneral(id)) : Boolean(own?.IsForever || own?.CanUse);
  const canUseRaw = typeof env.canUseGeneral === 'function' ? Boolean(env.canUseGeneral(id)) : Boolean(own?.CanUse || hasRaw);
  const isForever = own && 'IsForever' in own ? Boolean(own.IsForever) : hasRaw && !own?.IsFreeWeekly && !own?.IsTry;
  const has = hasRaw || isForever;
  const canUse = canUseRaw || has || Boolean(own?.CanUse);
  const isTemp = Boolean(own?.IsFreeWeekly || own?.IsTry || (canUse && !isForever && !has));
  const star = canUse || has ? Number(own?.Star ?? g?.star ?? 0) || 0 : 0;
  let isMaxStar = false;
  if (own && typeof own.IsMaxStar === 'boolean') {
    isMaxStar = own.IsMaxStar;
  } else if (star > 0) {
    const starMax = typeof env.getStarMax === 'function' ? Number(env.getStarMax(id)) || 4 : 4;
    isMaxStar = star >= starMax + 1 || star >= 5;
  }
  const hasRank = Boolean(
    own?.hasGuoRank ||
    own?.hasShengRank ||
    (own?.No1RankData && Number(own.No1RankData.Rank) > 0)
  );
  return { own, has, canUse, isForever, isTemp, star, isMaxStar, hasRank };
}

function matchOwn(info, mode) {
  const owned = info.has || info.canUse || info.isForever;
  if (mode === 'all') return true;
  if (mode === 'owned') return owned;
  if (mode === 'forever') return info.isForever;
  if (mode === 'temp') return info.isTemp;
  if (mode === 'unowned') return !owned;
  return true;
}

function matchKingdom(g, kingdoms) {
  if (!kingdoms.length) return true;
  const primary = Number(g?.Country ?? 0);
  const secondary = Number(g?.SecondCountry ?? 0);
  for (const target of kingdoms) {
    if (target === DUAL_KINGDOM) {
      if (secondary > 0) return true;
    } else if (primary === target || (secondary > 0 && secondary === target)) {
      return true;
    }
  }
  return false;
}

function matchQuality(g, qualities) {
  if (!qualities.length) return true;
  const q = Number(g?.Quality ?? g?.quality);
  return Number.isFinite(q) && qualities.includes(q);
}

function matchStars(info, stars, notMaxStar, ownMode) {
  const checkNotMax = notMaxStar && ownMode !== 'unowned';
  if (!stars.length && !checkNotMax) return true;
  if (!info.canUse && !info.has) return false;
  if (stars.length && !stars.includes(info.star)) return false;
  if (checkNotMax && info.isMaxStar) return false;
  return true;
}

function matchPrefixes(g, prefixes) {
  if (!prefixes.length) return true;
  const p = generalPrefix(g);
  return Boolean(p) && prefixes.includes(p);
}

function matchGender(g, gender) {
  if (gender === 'all') return true;
  const value = Number(g?.Gender ?? 0);
  if (gender === 'male') return value === 1;
  if (gender === 'female') return value === 2;
  return true;
}

function matchSkillTags(g, skillTags) {
  if (!skillTags.length) return true;
  const mask = Number(g?.GeneralSkillTechType ?? 0);
  if (!mask) return false;
  return skillTags.some(bit => Boolean(mask & bit));
}

function matchHp(g, hpBuckets) {
  if (!hpBuckets.length) return true;
  const hp = Number(g?.Hp ?? g?.MaxHP ?? 0);
  if (!Number.isFinite(hp) || hp <= 0) return false;
  return hpBuckets.some(id => HP_BUCKETS.find(b => b.id === id)?.match(hp));
}

function normalizeQuery(text) {
  return String(text ?? '').trim().toLowerCase().replace(/\s+/g, '');
}

export function matchQuery(g, query, env = {}) {
  const q = normalizeQuery(query);
  if (!q) return true;
  const id = generalId(g);
  const name = String(g?.ItemName || g?.itemName || g?.title || '').toLowerCase();
  const seat = String(g?.seatName || '').toLowerCase();
  const prefix = generalPrefix(g).toLowerCase();
  const full = prefix + name;
  if (name.includes(q) || seat.includes(q) || full.includes(q)) return true;
  if (String(id) === q) return true;
  // Prefix + partial name (e.g. "界陆逊" or "sp赵云")
  for (const item of PREFIXES) {
    const token = item.id.toLowerCase();
    if (q.startsWith(token) && q.length > token.length) {
      const rest = q.slice(token.length);
      if (prefix === token && (name.includes(rest) || (typeof env.matchPinyin === 'function' && env.matchPinyin(id, rest)))) {
        return true;
      }
    }
  }
  if (typeof env.matchPinyin === 'function') {
    try { if (env.matchPinyin(id, q)) return true; } catch {}
  }
  if (typeof env.getSkillNames === 'function') {
    const skills = env.getSkillNames(g);
    if (Array.isArray(skills) && skills.some(skill => String(skill).toLowerCase().includes(q))) return true;
  }
  return false;
}

export function matchesGeneral(g, state, env = {}, omit = null) {
  if (!g) return false;
  const id = generalId(g);
  const info = readOwnState(g, env);
  if (omit !== 'query' && !matchQuery(g, state.query, env)) return false;
  if (omit !== 'own' && !matchOwn(info, state.own)) return false;
  if (omit !== 'kingdoms' && !matchKingdom(g, state.kingdoms)) return false;
  if (omit !== 'qualities' && !matchQuality(g, state.qualities)) return false;
  if (omit !== 'stars' && !matchStars(info, state.stars, state.notMaxStar, state.own)) return false;
  if (omit !== 'prefixes' && !matchPrefixes(g, state.prefixes)) return false;
  if (omit !== 'gender' && !matchGender(g, state.gender)) return false;
  if (omit !== 'skillTags' && !matchSkillTags(g, state.skillTags)) return false;
  if (omit !== 'hpBuckets' && !matchHp(g, state.hpBuckets)) return false;
  if (omit !== 'onlyUpcoming' && state.onlyUpcoming) {
    const upcoming = typeof env.isUpcoming === 'function'
      ? Boolean(env.isUpcoming(g))
      : Boolean(g.ShowState === 1 || !g.GeneralEnable || !g.GeneralLampEnable);
    if (!upcoming) return false;
  }
  if (omit !== 'onlyRecent' && state.onlyRecent) {
    if (!env.recentIds?.has(id)) return false;
  }
  if (omit !== 'onlyRanked' && state.onlyRanked) {
    if (!info.hasRank) return false;
  }
  return true;
}

export function sortGenerals(rows, sortMode, env = {}) {
  if (!Array.isArray(rows) || sortMode === 'default' || !SORT_SET.has(sortMode)) return rows;
  const indexed = rows.map((row, index) => {
    const id = generalId(row);
    const info = readOwnState(row, env);
    let primary = 0;
    if (sortMode === 'star') primary = info.star;
    else if (sortMode === 'quality') primary = Number(row?.Quality ?? row?.quality ?? -1);
    else if (sortMode === 'officer') primary = Number(row?.officerPoint ?? row?.officerSPoint ?? 0);
    else if (sortMode === 'usage') {
      const rank = env.usageOrder?.get(id);
      primary = rank === undefined ? -1 : 1_000_000 - rank;
    }
    return { row, index, primary, star: info.star, quality: Number(row?.Quality ?? row?.quality ?? -1) };
  });
  indexed.sort((a, b) =>
    (b.primary - a.primary) ||
    (b.quality - a.quality) ||
    (b.star - a.star) ||
    (a.index - b.index)
  );
  return indexed.map(item => item.row);
}

export function filterGenerals(rows, rawState, env = {}) {
  if (!Array.isArray(rows)) return [];
  const state = normalizeFilterState(rawState);
  const filtered = rows.filter(g => matchesGeneral(g, state, env));
  return sortGenerals(filtered, state.sort, env);
}

export function computeFacets(rows, rawState, env = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const state = normalizeFilterState(rawState);
  const counts = {
    total: list.length,
    matched: 0,
    own: Object.fromEntries(OWN_MODES.map(m => [m.id, 0])),
    kingdoms: Object.fromEntries([...KINGDOMS.map(k => [k.id, 0]), [DUAL_KINGDOM, 0]]),
    qualities: Object.fromEntries(QUALITIES.map(q => [q.id, 0])),
    stars: Object.fromEntries(STARS.map(s => [s.id, 0])),
    prefixes: Object.fromEntries(PREFIXES.map(p => [p.id, 0])),
    gender: Object.fromEntries(GENDER_MODES.map(g => [g.id, 0])),
    skillTags: Object.fromEntries(SKILL_TAGS.map(t => [t.bit, 0])),
    hpBuckets: Object.fromEntries(HP_BUCKETS.map(b => [b.id, 0])),
    hasDualKingdom: false,
    hasQifu: false,
    upcomingCount: 0,
  };
  for (const g of list) {
    if (!g) continue;
    if (Number(g.SecondCountry ?? 0) > 0) counts.hasDualKingdom = true;
    if (Number(g.Quality ?? g.quality) === 5) counts.hasQifu = true;
    const isUp = typeof env.isUpcoming === 'function'
      ? Boolean(env.isUpcoming(g))
      : Boolean(g.ShowState === 1 || !g.GeneralEnable || !g.GeneralLampEnable);
    if (isUp) counts.upcomingCount++;
    if (matchesGeneral(g, state, env)) counts.matched++;

    const info = readOwnState(g, env);
    if (matchesGeneral(g, state, env, 'own')) {
      for (const m of OWN_MODES) if (matchOwn(info, m.id)) counts.own[m.id]++;
    }
    if (matchesGeneral(g, state, env, 'kingdoms')) {
      const c1 = Number(g.Country ?? 0), c2 = Number(g.SecondCountry ?? 0);
      for (const k of KINGDOMS) {
        if (c1 === k.id || (c2 > 0 && c2 === k.id)) counts.kingdoms[k.id]++;
      }
      if (c2 > 0) counts.kingdoms[DUAL_KINGDOM]++;
    }
    if (matchesGeneral(g, state, env, 'qualities')) {
      const q = Number(g.Quality ?? g.quality);
      if (q in counts.qualities) counts.qualities[q]++;
    }
    if (matchesGeneral(g, state, env, 'stars')) {
      if ((info.canUse || info.has) && info.star in counts.stars) counts.stars[info.star]++;
    }
    if (matchesGeneral(g, state, env, 'prefixes')) {
      const p = generalPrefix(g);
      if (p in counts.prefixes) counts.prefixes[p]++;
    }
    if (matchesGeneral(g, state, env, 'gender')) {
      for (const item of GENDER_MODES) if (matchGender(g, item.id)) counts.gender[item.id]++;
    }
    if (matchesGeneral(g, state, env, 'skillTags')) {
      const mask = Number(g.GeneralSkillTechType ?? 0);
      for (const tag of SKILL_TAGS) if (mask & tag.bit) counts.skillTags[tag.bit]++;
    }
    if (matchesGeneral(g, state, env, 'hpBuckets')) {
      const hp = Number(g.Hp ?? g.MaxHP ?? 0);
      for (const b of HP_BUCKETS) if (b.match(hp)) counts.hpBuckets[b.id]++;
    }
  }
  return counts;
}

export function isPresetActive(rawState, presetId) {
  const preset = PRESETS.find(p => p.id === presetId);
  if (!preset) return false;
  const s = normalizeFilterState(rawState);
  for (const [key, value] of Object.entries(preset.patch)) {
    if (Array.isArray(value)) {
      if (s[key].length !== value.length || !value.every(v => s[key].includes(v))) return false;
    } else if (s[key] !== value) {
      return false;
    }
  }
  return true;
}

export function togglePreset(rawState, presetId) {
  const preset = PRESETS.find(p => p.id === presetId);
  const current = normalizeFilterState(rawState);
  if (!preset) return current;
  const defaults = createDefaultFilterState();
  if (isPresetActive(current, presetId)) {
    const next = { ...current };
    for (const key of Object.keys(preset.patch)) next[key] = defaults[key];
    return normalizeFilterState(next);
  }
  return normalizeFilterState({ ...current, ...preset.patch });
}

export function activeFilterTags(rawState) {
  const s = normalizeFilterState(rawState);
  const tags = [];
  if (s.query.trim()) tags.push({ key: 'query', value: s.query.trim(), label: `搜:${s.query.trim()}` });
  if (s.own !== 'all') {
    const item = OWN_MODES.find(m => m.id === s.own);
    if (item) tags.push({ key: 'own', value: s.own, label: item.label });
  }
  for (const id of s.kingdoms) {
    const label = id === DUAL_KINGDOM ? '双势力' : KINGDOMS.find(k => k.id === id)?.label;
    if (label) tags.push({ key: 'kingdoms', value: id, label });
  }
  for (const id of s.qualities) {
    const label = QUALITIES.find(q => q.id === id)?.label;
    if (label) tags.push({ key: 'qualities', value: id, label });
  }
  for (const id of s.stars) {
    const label = STARS.find(st => st.id === id)?.label;
    if (label) tags.push({ key: 'stars', value: id, label });
  }
  if (s.notMaxStar && s.own !== 'unowned') tags.push({ key: 'notMaxStar', value: true, label: '未满阶' });
  for (const id of s.prefixes) tags.push({ key: 'prefixes', value: id, label: `${id}系列` });
  if (s.gender !== 'all') {
    const label = GENDER_MODES.find(g => g.id === s.gender)?.label;
    if (label) tags.push({ key: 'gender', value: s.gender, label });
  }
  for (const bit of s.skillTags) {
    const label = SKILL_TAGS.find(t => t.bit === bit)?.label;
    if (label) tags.push({ key: 'skillTags', value: bit, label });
  }
  for (const id of s.hpBuckets) {
    const label = HP_BUCKETS.find(b => b.id === id)?.label;
    if (label) tags.push({ key: 'hpBuckets', value: id, label });
  }
  if (s.onlyUpcoming) tags.push({ key: 'onlyUpcoming', value: true, label: '即将上线' });
  if (s.onlyRecent) tags.push({ key: 'onlyRecent', value: true, label: '最近获得' });
  if (s.onlyRanked) tags.push({ key: 'onlyRanked', value: true, label: '国服/省服' });
  if (s.sort !== 'default') {
    const label = SORT_MODES.find(m => m.id === s.sort)?.label;
    if (label) tags.push({ key: 'sort', value: s.sort, label: `按${label}` });
  }
  return tags;
}

export function removeFilterTag(rawState, tag) {
  const s = normalizeFilterState(rawState);
  if (!tag) return s;
  const defaults = createDefaultFilterState();
  if (Array.isArray(s[tag.key])) {
    return normalizeFilterState({ ...s, [tag.key]: s[tag.key].filter(v => v !== tag.value) });
  }
  if (tag.key in defaults) {
    return normalizeFilterState({ ...s, [tag.key]: defaults[tag.key] });
  }
  return s;
}
