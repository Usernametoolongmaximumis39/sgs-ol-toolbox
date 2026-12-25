import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DUAL_KINGDOM,
  activeFilterTags,
  computeFacets,
  createDefaultFilterState,
  filterGenerals,
  isFilterActive,
  isPresetActive,
  normalizeFilterState,
  removeFilterTag,
  togglePreset,
} from '../src/plugins/player-info/general-filter-model.js';

function sampleData() {
  const rows = [
    {
      Id: 101, ItemName: '曹操', TrueSpecifyName: '界', Country: 1, SecondCountry: 0,
      Quality: 2, Gender: 1, Hp: 4, GeneralSkillTechType: 1 | 2, officerPoint: 120,
      GeneralEnable: true, GeneralLampEnable: true, skillNames: ['奸雄', '护驾'],
    },
    {
      Id: 102, ItemName: '诸葛亮', TrueSpecifyName: '谋', Country: 2, SecondCountry: 0,
      Quality: 3, Gender: 1, Hp: 3, GeneralSkillTechType: 8 | 16, officerPoint: 260,
      GeneralEnable: true, GeneralLampEnable: true, skillNames: ['观星', '空城'],
    },
    {
      Id: 103, ItemName: '孙尚香', TrueSpecifyName: 'SP', Country: 3, SecondCountry: 2,
      Quality: 4, Gender: 2, Hp: 3, GeneralSkillTechType: 4 | 16, officerPoint: 300,
      GeneralEnable: true, GeneralLampEnable: true, skillNames: ['结姻', '枭姬'],
    },
    {
      Id: 104, ItemName: '关羽', TrueSpecifyName: '神', Country: 5, SecondCountry: 0,
      Quality: 5, Gender: 1, Hp: 5, GeneralSkillTechType: 1 | 4, officerPoint: 500,
      GeneralEnable: true, GeneralLampEnable: true, skillNames: ['武神', '武魂'],
    },
    {
      Id: 105, ItemName: '司马懿', TrueSpecifyName: '族', Country: 6, SecondCountry: 0,
      Quality: 3, Gender: 1, Hp: 4, GeneralSkillTechType: 8, officerPoint: 220,
      GeneralEnable: false, GeneralLampEnable: true, ShowState: 1, skillNames: ['反馈', '鬼才'],
    },
    {
      Id: 106, ItemName: '貂蝉', TrueSpecifyName: '', Country: 4, SecondCountry: 0,
      Quality: 0, Gender: 2, Hp: 3, GeneralSkillTechType: 16, officerPoint: 40,
      GeneralEnable: true, GeneralLampEnable: true, skillNames: ['离间', '闭月'],
    },
  ];
  const ownMap = new Map([
    [101, { CanUse: true, IsForever: true, Star: 3, IsMaxStar: false }],
    [102, { CanUse: true, IsForever: true, Star: 5, IsMaxStar: true, hasGuoRank: true, No1RankData: { Rank: 1 } }],
    [103, { CanUse: true, IsForever: false, IsFreeWeekly: true, Star: 4, IsMaxStar: false }],
    [104, { CanUse: false, IsForever: false, Star: 0, IsMaxStar: false }],
    [105, { CanUse: false, IsForever: false, Star: 0, IsMaxStar: false }],
    [106, { CanUse: true, IsForever: false, IsTry: true, Star: 1, IsMaxStar: false }],
  ]);
  const env = {
    getOwn: id => ownMap.get(id),
    hasGeneral: id => Boolean(ownMap.get(id)?.IsForever),
    canUseGeneral: id => Boolean(ownMap.get(id)?.CanUse),
    isUpcoming: g => g.Id === 105 || g.ShowState === 1,
    recentIds: new Set([101, 103]),
    matchPinyin: (id, q) => (id === 102 && q === 'zgl') || (id === 101 && q === 'cc'),
    getSkillNames: g => g.skillNames,
    usageOrder: new Map([[106, 0], [101, 1], [102, 2]]),
  };
  return { rows, env };
}

test('ownership modes separate forever, temp (weekly/trial), owned and unowned accurately', () => {
  const { rows, env } = sampleData();
  assert.deepEqual(filterGenerals(rows, { own: 'all' }, env).map(g => g.Id), [101, 102, 103, 104, 105, 106]);
  assert.deepEqual(filterGenerals(rows, { own: 'owned' }, env).map(g => g.Id), [101, 102, 103, 106]);
  assert.deepEqual(filterGenerals(rows, { own: 'forever' }, env).map(g => g.Id), [101, 102]);
  assert.deepEqual(filterGenerals(rows, { own: 'temp' }, env).map(g => g.Id), [103, 106]);
  assert.deepEqual(filterGenerals(rows, { own: 'unowned' }, env).map(g => g.Id), [104, 105]);
});

test('kingdom (including 神 and dual-kingdom), quality (including 祈福), star and notMaxStar', () => {
  const { rows, env } = sampleData();
  assert.deepEqual(filterGenerals(rows, { kingdoms: [5] }, env).map(g => g.Id), [104]);
  assert.deepEqual(filterGenerals(rows, { kingdoms: [2] }, env).map(g => g.Id), [102, 103]);
  assert.deepEqual(filterGenerals(rows, { kingdoms: [DUAL_KINGDOM] }, env).map(g => g.Id), [103]);
  assert.deepEqual(filterGenerals(rows, { qualities: [5] }, env).map(g => g.Id), [104]);
  assert.deepEqual(filterGenerals(rows, { own: 'forever', notMaxStar: true }, env).map(g => g.Id), [101]);
  assert.deepEqual(filterGenerals(rows, { own: 'unowned', notMaxStar: true }, env).map(g => g.Id), [104, 105]);
  assert.deepEqual(filterGenerals(rows, { stars: [4, 5] }, env).map(g => g.Id), [102, 103]);
});

test('prefix, gender, skill tags bitmask, HP buckets, upcoming, recent and ranked filters', () => {
  const { rows, env } = sampleData();
  assert.deepEqual(filterGenerals(rows, { prefixes: ['界', 'SP'] }, env).map(g => g.Id), [101, 103]);
  assert.deepEqual(filterGenerals(rows, { gender: 'female' }, env).map(g => g.Id), [103, 106]);
  assert.deepEqual(filterGenerals(rows, { skillTags: [8] }, env).map(g => g.Id), [102, 105]);
  assert.deepEqual(filterGenerals(rows, { hpBuckets: ['low'] }, env).map(g => g.Id), [102, 103, 106]);
  assert.deepEqual(filterGenerals(rows, { hpBuckets: ['high'] }, env).map(g => g.Id), [104]);
  assert.deepEqual(filterGenerals(rows, { onlyUpcoming: true }, env).map(g => g.Id), [105]);
  assert.deepEqual(filterGenerals(rows, { onlyRecent: true }, env).map(g => g.Id), [101, 103]);
  assert.deepEqual(filterGenerals(rows, { onlyRanked: true }, env).map(g => g.Id), [102]);
  const mutual = normalizeFilterState({ onlyUpcoming: true, onlyRecent: true });
  assert.equal(mutual.onlyUpcoming, true);
  assert.equal(mutual.onlyRecent, false);
});

test('search supports name, prefix+name, pinyin, ID and skill keywords', () => {
  const { rows, env } = sampleData();
  assert.deepEqual(filterGenerals(rows, { query: '界曹操' }, env).map(g => g.Id), [101]);
  assert.deepEqual(filterGenerals(rows, { query: 'sp孙' }, env).map(g => g.Id), [103]);
  assert.deepEqual(filterGenerals(rows, { query: 'zgl' }, env).map(g => g.Id), [102]);
  assert.deepEqual(filterGenerals(rows, { query: '闭月' }, env).map(g => g.Id), [106]);
  assert.deepEqual(filterGenerals(rows, { query: '104' }, env).map(g => g.Id), [104]);
});

test('sorting by star, quality, officer points and usage frequency is deterministic', () => {
  const { rows, env } = sampleData();
  assert.deepEqual(filterGenerals(rows, { sort: 'star' }, env).map(g => g.Id), [102, 103, 101, 106, 104, 105]);
  assert.deepEqual(filterGenerals(rows, { sort: 'quality' }, env).map(g => g.Id), [104, 103, 102, 105, 101, 106]);
  assert.deepEqual(filterGenerals(rows, { sort: 'officer' }, env).map(g => g.Id), [104, 103, 102, 105, 101, 106]);
  assert.deepEqual(filterGenerals(rows, { sort: 'usage' }, env).map(g => g.Id).slice(0, 3), [106, 101, 102]);
});

test('presets, cross-filtered facets, active tags and single-tag removal work coherently', () => {
  const { rows, env } = sampleData();
  let state = createDefaultFilterState();
  assert.equal(isFilterActive(state), false);

  state = togglePreset(state, 'upgradable');
  assert.equal(isPresetActive(state, 'upgradable'), true);
  assert.deepEqual(filterGenerals(rows, state, env).map(g => g.Id), [101]);
  state = togglePreset(state, 'upgradable');
  assert.equal(isFilterActive(state), false);

  state = normalizeFilterState({ kingdoms: [2], qualities: [3, 4], sort: 'officer' });
  const facets = computeFacets(rows, state, env);
  assert.equal(facets.total, 6);
  assert.equal(facets.matched, 2);
  assert.equal(facets.hasDualKingdom, true);
  assert.equal(facets.hasQifu, true);
  assert.equal(facets.upcomingCount, 1);
  // Cross-filtered: kingdoms counts ignore kingdoms selection but respect qualities=[3,4]
  assert.equal(facets.kingdoms[2], 2);
  assert.equal(facets.kingdoms[6], 1);
  assert.equal(facets.kingdoms[1], 0);

  const tags = activeFilterTags(state);
  assert.deepEqual(tags.map(t => t.label), ['蜀', '传说', '限定', '按官阶分 ↓']);
  state = removeFilterTag(state, tags[0]);
  assert.deepEqual(state.kingdoms, []);
  assert.deepEqual(state.qualities, [3, 4]);
});

test('ownership facets maintain owned + unowned === all and forever <= owned even with mismatched env', () => {
  const { rows } = sampleData();
  const skewedEnv = {
    getOwn: id => id === 103 ? { CanUse: true, IsForever: true, Star: 5, IsMaxStar: true } : null,
    hasGeneral: () => false,
    canUseGeneral: () => false,
  };
  const facets = computeFacets(rows, createDefaultFilterState(), skewedEnv);
  assert.equal(facets.own.owned + facets.own.unowned, facets.own.all);
  assert.ok(facets.own.forever <= facets.own.owned);
  assert.equal(facets.own.forever, 1);
  assert.equal(facets.own.owned, 1);
  assert.equal(facets.own.unowned, rows.length - 1);
  assert.deepEqual(filterGenerals(rows, { own: 'owned' }, skewedEnv).map(g => g.Id), [103]);
  assert.equal(filterGenerals(rows, { own: 'unowned' }, skewedEnv).some(g => g.Id === 103), false);
});
