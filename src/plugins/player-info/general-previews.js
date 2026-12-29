import { ResourceScope } from '../../core/resources.js';
import { read } from '../../shared/safe-read.js';
import { LAMP_EVENTS } from './lamp-native.js';
import { previewFilter } from './general-preview-filter.js';
import { completeLampTitles, previewPortrait } from './general-preview-cards.js';

const STANDARD = 1, COUNTRY_WAR = 2, SP_LAMP = 11, RECOMMENDATIONS = 11;
const ONLINE = 2 ** 8, SPECIAL = 2 ** 18;

// The native dictionary indexes only enabled/test generals by expansion. Some
// pending releases are disabled entirely, or only have a country-war item type.
function extraIds(config) {
  const fields = new Map((config?.abbreviation?.field ?? []).map(f => [f.Long, f.Short]));
  const get = (row, key) => row[fields.get(key)] ?? row[key];
  const ids = [];
  for (const row of config?.GameCharacters?.character ?? []) {
    const enabled = String(get(row, 'GeneralEnable') ?? '0');
    if (enabled !== '0' && !(enabled === '2' && !Number(get(row, 'exType')))) continue;
    if (get(row, 'Class') === 'Mystery' || get(row, 'SpecifyName') === '改版') continue;
    if (enabled === '2' || String(get(row, 'DianJiangEnable')) === 'true' || Number(get(row, 'ShowState')) === 1)
      ids.push(Number(get(row, 'id')));
  }
  return ids;
}

function catalogue(manager, lamps, config) {
  const series = new Map(), ids = new Set(extraIds(config));
  for (const lamp of lamps?.originData?.GeneralSeries ?? []) {
    for (const id of String(lamp.generalList ?? '').split(',').map(Number)) {
      if (id > 0) { ids.add(id); series.set(id, Number(lamp.series)); }
    }
  }
  // Ask the game's reader to resolve IDs against its own character dictionary.
  // A local receiver avoids changing a real lamp or creating ownership records.
  const rows = [...manager.getGeneralListByExType(-1, null, true)];
  if (ids.size && lamps?.GetGeneralInfosByTwoId) {
    const list = { ShowGeneralList: [...ids] };
    rows.push(...lamps.GetGeneralInfosByTwoId.call({ GetLevelTwoLampInfoById: () => list }, 0));
  }
  const candidates = new Map();
  for (const g of rows) {
    if (!g?.Id || (g.ParentId && !g.IsContryWar) || g.GeneralEnable && g.GeneralLampEnable ||
        !g.ItemName || g.ItemName === '神秘武将' || g.IsMysticalGeneral ||
        !(g.IsContryWar || manager.IsBelongShenFenAll(g.ExType))) continue;
    const prefix = String(g.TrueSpecifyName || g.specifyName || g.GetSpecifyName || '').replace(/<[^>]+>/g, '').trim();
    if (/^(乐|改版|限时|试用|体验)$/.test(prefix) || /限时|体验|试用/.test(g.freetitle || '') ||
        /DDZ$/i.test(g.ClassName || '')) continue;
    candidates.set(g.Id, g);
  }
  return { manager, lamps, series, candidates };
}

function matchesPreviewMode(g, view, manager, tab, mode) {
  // The legacy “全部” query skips expansion checks. Country-war variants
  // still belong exclusively to the country-war tab, even with ExType zero.
  if (Boolean(g.IsContryWar) !== (view.firstFilterFlag === COUNTRY_WAR)) return false;
  if (g.IsContryWar && !Number(g.ExType)) return true;
  return (mode == null || manager.checkModeOne(g.ExType, mode)) && (!tab || manager.checkModeTwo(g.ExType, tab));
}

function addPreviews(data, view, original, args, all, groups, only) {
  const { manager, lamps, candidates, series } = data;
  const [mode, tab, query, ownership] = all ? [null, null, ...args] : args;
  // Let the client's search parser supply the stripped text and prefix enum.
  let key = query, prefix = 0;
  const receiver = Object.create(manager);
  receiver.matchGeneralBySearchState = function (dest, row, text, state, own) {
    key = text; prefix = state;
    return manager.matchGeneralBySearchState(dest, row, text, state, own);
  };
  const native = original.apply(receiver, args);
  const rows = only ? [] : native;
  const ids = new Set(native.map(g => g.Id)), standard = new Map(), big = new Map();
  for (const [id, g] of candidates) {
    if (ids.has(id) || g.GeneralEnable && g.GeneralLampEnable || g.IsBanAndShow(view.comboBoxIndex)) continue;
    if (!matchesPreviewMode(g, view, manager, tab, mode)) continue;
    const matched = [];
    manager.matchGeneralBySearchState(matched, g, key, prefix, ownership);
    if (!matched.length) continue;
    const type = Number(g.ExType), lamp = series.get(id) || Number(g.GeneralItemType);
    if (Number(tab) === STANDARD && !all) {
      // Standard compares reference identity against GetGeneralInfo(id).
      if (!lamp) continue;
      if (!standard.has(lamp)) standard.set(lamp, []);
      standard.get(lamp).push(id);
      rows.push(g);
    } else {
      const preview = Object.create(g);
      preview.ShowState = 1;
      if (type === ONLINE || type === SPECIAL) {
        const parent = series.has(id) && lamps?.GetLevelOneLampIdByTwoId?.(lamp);
        big.set(id, parent || (lamp === 25 || manager.GeneralIsCCXH(lamp) ? 0 : SP_LAMP));
      } else if (series.has(id) && !g.IsContryWar) preview.GeneralItemType = lamp;
      rows.push(preview);
    }
  }
  if (standard.size && lamps?.GetLevelTwoLampInfoById) {
    groups.patch(lamps, 'GetLevelTwoLampInfoById', get => function (id) {
      const real = get.call(this, id), extra = standard.get(Number(id));
      if (!real || !extra) return real;
      const ShowGeneralList = [...new Set([...real.ShowGeneralList, ...extra])];
      return Object.create(real, { ShowGeneralList: { value: ShowGeneralList } });
    });
  }
  if (big.size && lamps?.GetBigLampTypeByGeneralId) {
    groups.patch(lamps, 'GetBigLampTypeByGeneralId', get => function (id) {
      return big.get(id) ?? get.call(this, id);
    });
  }
  return rows;
}

export function createGeneralPreviews(ctx, view, scope, redraw, missing = new Map(), {
  extraOnlyUpcoming = () => false,
  skipPopupFilter = () => false,
} = {}) {
  const filter = previewFilter(ctx, view, scope);
  const onlyUpcoming = () => Boolean(filter.only() || extraOnlyUpcoming());
  let data, config, loading = false, retryAt = 0, icons;
  const displayed = new WeakSet();
  scope.add(ctx.ui?.onOriginalScreenshot?.(tx => {
    if (!view.parent || view.destroyed || !Array.isArray(view.currentItemList)) return;
    for (const cell of view.currentItemList) if (displayed.has(cell.generalInfo)) tx.hide(cell);
  }));
  scope.add(() => {
    icons?.dispose();
    if (!ctx.scope.closed || !view.parent || view.destroyed || view.panel?.destroyed ||
        (!onlyUpcoming() && !view.currentItemList?.some(cell => displayed.has(cell.generalInfo)))) return;
    // Native search leaves the last draw intact on zero hits. If only preview
    // rows matched, clear the query before returning the list to the game.
    const reset = view.currentItemList.every(cell => displayed.has(cell.generalInfo));
    if (reset) {
      view.searchText = '';
      if (view.searchView) view.searchView.text = '';
    }
    redraw(reset);
  });
  if (typeof view.clearPanel === 'function') scope.patch(view, 'clearPanel', original => function (...args) {
    icons?.dispose();
    return original.apply(this, args);
  });

  function bindCards(candidates) {
    for (const cell of view.currentItemList) {
      const g = cell.generalInfo, source = candidates.get(g?.Id);
      if (!source || source.GeneralEnable && source.GeneralLampEnable || displayed.has(g)) continue;
      if (g === source) cell.updateGeneralInfo(Object.assign(Object.create(g), { ShowState: 1 }));
      displayed.add(cell.generalInfo);
      previewPortrait(ctx, icons, cell, missing);
      if (!source.IsContryWar || !source.ParentId || typeof cell.loadIcon !== 'function') continue;
      // A country-war child inherits IsForever from its parent. Suppress just
      // the inherited badge during icon paint, never change the ownership VO.
      icons.patch(cell, 'loadIcon', original => function (...args) {
        const own = this.generalData;
        if (!own?.IsForever || this.generalInfo !== g) return original.apply(this, args);
        this.generalData = null;
        try { return original.apply(this, args); }
        finally { this.generalData = own; }
      });
      if (cell.drawed) cell.showIcon?.();
    }
  }
  function sync(popup) {
    if (!view.ownStateFlag || !Array.isArray(view.currentItemList) || !view.panel?.vScrollBar) return;
    let manager;
    for (const event of LAMP_EVENTS) {
      manager = read(() => ctx.native.manager('GameGeneralManager', event,
        m => typeof m.getGeneralListByExType === 'function' && typeof m.matchGeneralBySearchState === 'function'));
      if (manager) break;
    }
    if (!manager || read(() => ctx.game.getClass('GameContext').IsMatchServer)) { data = null; return; }
    const table = read(() => ctx.game.getConfigData('character'));
    if (!table && ctx.game.loadConfigData && !loading && Date.now() >= retryAt) {
      loading = true;
      retryAt = Date.now() + 10000;
      ctx.game.loadConfigData('character', { signal: scope.signal }).then(() => {
        if (!scope.closed && view.parent && !view.destroyed) sync(popup);
      }).catch(e => { if (!scope.closed) ctx.reportError?.(e); }).finally(() => { loading = false; });
    }
    if (data?.manager !== manager || config !== table || !data.lamps) {
      const lamps = read(() => ctx.game.getClass('NewGenShareWindowBase').prototype.lampConfiger);
      if (data?.manager !== manager || config !== table || data.lamps !== lamps) {
        const next = read(() => catalogue(manager, lamps, table));
        if (!next) return;
        data = next; config = table;
        if (data.candidates.size && view.secondFilterFlag !== RECOMMENDATIONS && !view.starLvl &&
            typeof view.panel.refresh === 'function') redraw();
      }
    }
    const candidates = popup ? getCandidates(popup) : [];
    filter.sync(skipPopupFilter() ? null : popup, candidates);
  }
  function getCandidates(popup) {
    if (!popup || !data?.candidates?.size) return [];
    const { manager } = data;
    return [...data.candidates.values()].filter(g => {
      if (g.GeneralEnable && g.GeneralLampEnable || g.IsBanAndShow(view.comboBoxIndex)) return false;
      return matchesPreviewMode(g, view, manager, view.secondFilterFlag);
    });
  }

  function draw(run) {
    if (!data || !data.candidates.size && !onlyUpcoming() || view.starLvl > 0 || view.recentFilter?.[0] ||
        ![1, 2, 4].includes(view.firstFilterFlag)) return run();
    const groups = new ResourceScope(), { manager, candidates } = data;
    let tabs;
    const tabScope = new ResourceScope();
    try {
      // The list completes grouping before clearPanel. Restore the real lists
      // before native lamp headers, points and ownership counters are built.
      groups.patch(view, 'clearPanel', original => function (...args) {
        groups.dispose();
        const result = original.apply(this, args);
        icons = new ResourceScope();
        return result;
      });
      if (typeof view.createRightTab === 'function') tabScope.patch(view, 'createRightTab', original => function (items) {
        tabs = items;
        completeLampTitles(ctx, icons, view, data.lamps, items);
        return original.call(this, items);
      });
      for (const key of ['getGeneralListByGameMode', 'getAllTabGeneralList']) {
        if (typeof manager[key] !== 'function') continue;
        groups.patch(manager, key, original => function (...args) {
          return addPreviews(data, view, original, args, key === 'getAllTabGeneralList', groups, onlyUpcoming());
        });
      }
      const result = run();
      if (groups.closed) {
        if (!tabs) completeLampTitles(ctx, icons, view, data.lamps);
        bindCards(candidates);
      }
      return result;
    } finally { groups.dispose(); tabScope.dispose(); }
  }
  return {
    sync,
    draw,
    getCandidates,
    isCandidate: id => Boolean(data?.candidates?.has(id)),
    getManager: () => data?.manager || null,
  };
}
