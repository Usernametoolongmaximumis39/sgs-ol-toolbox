import { ResourceScope } from '../../core/resources.js';
import { createGeneralPreviews } from './general-previews.js';
import { LAMP_EVENTS } from './lamp-native.js';
import {
  createDefaultFilterState, filterGenerals, generalId,
  isCustomSort, isFilterActive, normalizeFilterState,
} from './general-filter-model.js';
import { createNativeGeneralFilterExtension } from './general-filter-native.js';
import { read } from '../../shared/safe-read.js';
import { cachedNativeWindow } from '../../shared/window-cache.js';

export const GENERAL_LIST_WINDOWS = ['GeneralBigWindow', 'NewGeneralBigWindow'];
const NEW_GENERALS = 11;
const DEFAULT_PREFS = { keepOnTabSwitch: true };
const NATIVE_COUNTRIES = [1, 2, 3, 4, 6];
const NATIVE_QUALITIES = [0, 1, 2, 3, 4];

// Only the two data notifications reuse the tab click callback. Keep the
// actual tab, reset and search listeners (and their native off keys) intact.
const notifications = [
  ['OfficerManager', 'ClientOfficerSimpleInfoRep', 'DATA_UPDATE', 'onFilterGeneralEvent', 'run'],
  ['GameGeneralManager', 'ClientSelfbuygeneralRep', 'FREE_WEEKLY_GENERAL_UPDATE', 'onFilterGeneralEvent', 'run'],
  ['GameGoodsManager', 'DbsCcMovegoodsRep', 'SHOP_BUY_HERO', 'updateModeBox', 'runWith'],
];

function listener(ctx, view, [name, packet, event, method]) {
  const owner = read(() => ctx.native.manager(name, packet, m => !!m._events?.[event]));
  const entries = owner?._events?.[event];
  return (Array.isArray(entries) ? entries : [entries]).find(h =>
    h?.caller === view && !h.once && typeof h.method === 'function' && h.method === view[method]);
}

function prefsKey(ctx) {
  const account = read(() => ctx.game.getSelf()?.ClientId);
  return account ? `generalFilterPrefs:${account}` : 'generalFilterPrefs:guest';
}

function loadPrefs(ctx) {
  const saved = read(() => ctx.storage?.get(prefsKey(ctx)));
  if (!saved || typeof saved !== 'object') return { ...DEFAULT_PREFS };
  return { keepOnTabSwitch: saved.keepOnTabSwitch !== false };
}

function savePrefs(ctx, prefs) {
  try { ctx.storage?.set(prefsKey(ctx), prefs); } catch {}
}

function layoutFlatSorted(view, sortedIds) {
  const panel = view.panel;
  const cells = Array.isArray(view.currentItemList) ? view.currentItemList : [];
  if (!panel || panel.destroyed || !cells.length || !sortedIds?.length) return;
  const headers = Array.isArray(view.lampItemsNow) ? view.lampItemsNow : [];
  for (const header of headers) {
    if (header && !header.destroyed) header.removeSelf?.();
  }
  if (Array.isArray(view.lampItemsNow)) view.lampItemsNow.length = 0;
  if (Array.isArray(view.lampItems)) view.lampItems.length = 0;

  const order = new Map(sortedIds.map((id, idx) => [id, idx]));
  cells.sort((a, b) => {
    const ia = order.has(generalId(a.generalInfo || { Id: a.GeneralID }))
      ? order.get(generalId(a.generalInfo || { Id: a.GeneralID })) : Number.MAX_SAFE_INTEGER;
    const ib = order.has(generalId(b.generalInfo || { Id: b.GeneralID }))
      ? order.get(generalId(b.generalInfo || { Id: b.GeneralID })) : Number.MAX_SAFE_INTEGER;
    return ia - ib;
  });

  const itemW = Number(view.ITEMW) || Number(cells[0]?.width) || 94;
  const itemH = Number(view.ITEMH) || Number(cells[0]?.height) || 131;
  const gapX = Number.isFinite(view.gapX) ? view.gapX : 24;
  const gapY = Number.isFinite(view.gapY) ? view.gapY : 15;
  const panelW = Number(panel.width) || 940;
  const cols = Math.max(1, Math.floor((panelW + gapX) / (itemW + gapX)));
  let totalH = 0;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    cell.x = (i % cols) * (itemW + gapX);
    cell.y = Math.floor(i / cols) * (itemH + gapY);
    totalH = cell.y + itemH + gapY;
  }
  if (panel.vScrollBar?.setScroll) panel.vScrollBar.setScroll(0, totalH, view.scrollValue || 0);
  panel.UpdateDrawContent?.();
  panel.refresh?.();
}

function bindList(ctx, view, scope, missing, isEnhancedEnabled) {
  let filterState = createDefaultFilterState();
  let prefs = loadPrefs(ctx);

  const previews = createGeneralPreviews(ctx, view, scope, reset => {
    if (reset) submitted = '';
    refresh(null);
  }, missing, {
    extraOnlyUpcoming: () => isEnhancedEnabled() && filterState.onlyUpcoming,
    skipPopupFilter: () => isEnhancedEnabled(),
  });

  const nativeExt = createNativeGeneralFilterExtension(ctx, view, scope, {
    getState: () => filterState,
    getPrefs: () => prefs,
    onCommit(nextState) {
      filterState = normalizeFilterState(nextState);
    },
    onReset() {
      filterState = createDefaultFilterState();
    },
    onPrefsChange(patch) {
      prefs = { ...prefs, ...patch };
      savePrefs(ctx, prefs);
    },
  });

  function findManager() {
    const fromPreviews = previews.getManager();
    if (fromPreviews) return fromPreviews;
    for (const event of LAMP_EVENTS) {
      const m = read(() => ctx.native.manager('GameGeneralManager', event,
        inst => typeof inst.GeneralfilterByFourInfo === 'function'));
      if (m) return m;
    }
    return null;
  }

  function buildEnv(manager, rows) {
    let recentIds = null;
    if (filterState.onlyRecent) {
      const list = read(() => typeof view.getRecentObtainList === 'function' ? view.getRecentObtainList(rows) : null);
      if (Array.isArray(list)) {
        recentIds = new Set(list.map(generalId).filter(Boolean));
      } else {
        const rawIds = read(() => manager?.NewGetGIds) || [];
        recentIds = new Set(rawIds.map(Number).filter(Boolean));
      }
    }
    let usageOrder = null;
    if (filterState.sort === 'usage') {
      const uuid = read(() => ctx.game.getSelf()?.Uuid) || 0;
      const winRateMgr = read(() => ctx.native.manager('UserInfoManger', 'ClientGameRecordInfoRep',
        m => typeof m.GetWinRateInfoByUuId === 'function'));
      const info = uuid ? read(() => winRateMgr?.GetWinRateInfoByUuId?.(uuid, 0)) : null;
      if (Array.isArray(info?.UseGenerals)) {
        usageOrder = new Map(info.UseGenerals.map((item, idx) => [Number(item.generalId), idx]));
      }
    }
    return {
      getOwn: id => read(() => manager?.getOwnGeneral?.(id)),
      hasGeneral: typeof manager?.HasGeneral === 'function' ? id => Boolean(read(() => manager.HasGeneral(id))) : undefined,
      canUseGeneral: typeof manager?.CanUseGeneral === 'function' ? id => Boolean(read(() => manager.CanUseGeneral(id))) : undefined,
      isUpcoming: g => previews.isCandidate(generalId(g)) || g.ShowState === 1 || g.GeneralEnable === false || g.GeneralLampEnable === false,
      recentIds,
      usageOrder,
    };
  }

  // filter() consumes searchText. Only commit the query on a completed draw:
  // the edit box may already contain a different, unsubmitted name.
  let pending, submitted = '';
  let lastTabKey = `${view.firstFilterFlag ?? ''}:${view.secondFilterFlag ?? ''}`;
  scope.patch(view, 'filter', original => function (...args) {
    pending = this.searchText;
    const tabKey = `${this.firstFilterFlag ?? ''}:${this.secondFilterFlag ?? ''}`;
    if (tabKey !== lastTabKey) {
      lastTabKey = tabKey;
      if (isEnhancedEnabled() && !prefs.keepOnTabSwitch && isFilterActive(filterState)) {
        filterState = createDefaultFilterState();
      }
    }
    const enhanced = isEnhancedEnabled() && this.secondFilterFlag !== NEW_GENERALS && !(this.starLvl > 0);
    const manager = enhanced ? findManager() : null;
    const drawScope = new ResourceScope();
    let sortedIds = null;
    try {
      if (manager && typeof manager.GeneralfilterByFourInfo === 'function' && isFilterActive(filterState)) {
        drawScope.patch(manager, 'GeneralfilterByFourInfo', origFilter => function (rows, filterArgs) {
          const list = Array.isArray(rows) ? rows : [];
          const env = buildEnv(manager, list);
          const nextArgs = Array.isArray(filterArgs) ? [...filterArgs] : filterArgs;
          const composed = { ...filterState };
          // Union native country checkboxes with extra 神/双势力 pills (OR within kingdom group)
          if (composed.kingdoms.length && Array.isArray(nextArgs?.[1])) {
            const nativeSelected = [];
            nextArgs[1].forEach((flag, idx) => { if (flag && NATIVE_COUNTRIES[idx]) nativeSelected.push(NATIVE_COUNTRIES[idx]); });
            if (nativeSelected.length) {
              composed.kingdoms = [...new Set([...nativeSelected, ...composed.kingdoms])];
              nextArgs[1] = [];
            }
          }
          // Union native quality checkboxes with extra 祈福 pill (OR within quality group)
          if (composed.qualities.length && Array.isArray(nextArgs?.[4])) {
            const nativeSelected = [];
            nextArgs[4].forEach((flag, idx) => { if (flag && idx in NATIVE_QUALITIES) nativeSelected.push(NATIVE_QUALITIES[idx]); });
            if (nativeSelected.length) {
              composed.qualities = [...new Set([...nativeSelected, ...composed.qualities])];
              nextArgs[4] = [];
            }
          }
          const matched = filterGenerals(list, composed, env);
          if (isCustomSort(composed)) sortedIds = matched.map(generalId);
          if (!matched.length) return [];
          const nativeFiltered = origFilter.call(this, matched, nextArgs);
          return Array.isArray(nativeFiltered) ? nativeFiltered : matched;
        });
      }
      const result = previews.draw(() => original.apply(this, args));
      if (sortedIds && sortedIds.length) layoutFlatSorted(this, sortedIds);
      return result;
    } finally {
      drawScope.dispose();
      pending = undefined;
    }
  });
  scope.patch(view, 'updatePanelView', original => function (...args) {
    if (pending !== undefined) submitted = pending;
    return original.apply(this, args);
  });

  if (typeof view.onResetFilterGeneral === 'function') {
    scope.patch(view, 'onResetFilterGeneral', original => function (...args) {
      filterState = createDefaultFilterState();
      return original.apply(this, args);
    });
  }

  function refresh(buy) {
    const panel = view.panel, bar = panel.vScrollBar;
    const offset = Math.max(0, bar.value);
    const { scrollValue, searchText } = view;
    const isNew = view.secondFilterFlag === NEW_GENERALS;
    try {
      view.scrollValue = offset;
      if (!isNew) view.searchText = submitted;
      // The officer shortcut caches the matching generals, including ones
      // which may just have advanced beyond the requested star level.
      if (view.starLvl > 0) view.filterList = null;
      if (buy) return buy();
      if (isNew) view.setNewGeneralContent();
      else view.filter();
      if (typeof view.updateCollectTxt === 'function') view.updateCollectTxt();
      else view.updateGuanJieUI?.();
    } finally {
      view.scrollValue = scrollValue;
      view.searchText = searchText;
      if (!panel.destroyed && panel.vScrollBar === bar) {
        // The recommendations tab unconditionally scrolls to zero. Let Laya
        // recalculate the range before restoring a possibly shorter last page.
        panel.refresh();
        bar.value = Math.max(0, Math.min(offset, bar.max));
      }
    }
  }

  const bindings = new Map();
  return popup => {
    previews.sync(popup);
    if (isEnhancedEnabled()) {
      nativeExt.sync(popup, previews.getCandidates(popup));
    } else {
      nativeExt.dispose();
      if (isFilterActive(filterState)) {
        filterState = createDefaultFilterState();
        refresh(null);
      }
    }
    for (const spec of notifications) {
      const [, , event, method, invoke] = spec;
      const handler = listener(ctx, view, spec);
      const previous = bindings.get(event);
      if (handler === previous?.handler && handler?._id === previous?.id) continue;
      previous?.release();
      bindings.delete(event);
      if (typeof handler?.[invoke] !== 'function') continue;
      const id = handler._id;
      const release = scope.patch(handler, invoke, original => function (...args) {
        const run = () => original.apply(this, args);
        if (this.caller !== view || this._id !== id || this.method !== view[method] ||
            view.destroyed || !view.ownStateFlag || view.panel?.destroyed ||
            !Number.isFinite(view.panel?.vScrollBar?.value) || typeof view.panel.refresh !== 'function') return run();
        return refresh(method === 'updateModeBox' ? run : null);
      });
      bindings.set(event, { handler, id, release });
    }
  };
}

// GeneralFilterWin is a sibling of the list. Native Remove unbinds the
// confirm handler before undisplay, so remember ownership while both are open.
function trackListFilter(dispatcher, view, scope) {
  let current;
  function release() {
    current?.off?.('undisplay', scope, release);
    current = null;
  }
  function ownsFilter() {
    const handlers = dispatcher._events?.GENERAL_FILTERWIN_CLOSE;
    if (!handlers) return undefined;
    return (Array.isArray(handlers) ? handlers : [handlers]).some(h =>
      h?.caller === view && typeof h.method === 'function' && h.method === view.onRefreshFilterGeneral);
  }
  function close() {
    const popup = current;
    release();
    if (!popup?.parent || popup.destroyed || popup.closeing ||
        cachedNativeWindow(dispatcher, 'GeneralFilterWin') !== popup || ownsFilter() === false) return;
    popup.Close?.(true);
  }
  view.on?.('undisplay', scope, close);
  scope.add(() => {
    view.off?.('undisplay', scope, close);
    release();
  });
  function sync(popup) {
    if (view.visible === false || view.closeing) return close();
    if (!popup?.parent || popup.destroyed || popup.closeing) return release();
    const owned = ownsFilter();
    if (current === popup && owned !== false) return;
    release();
    if (!owned) return;
    current = popup;
    popup.on?.('undisplay', scope, release);
  }
  return { close, sync };
}

export function createGeneralLists(ctx, options = {}) {
  const isEnhancedEnabled = options.isEnhancedEnabled || (() => ctx.settings?.get('enhancedGeneralFilter', true) !== false);
  const active = new Map(), missing = new Map();
  ctx.scope.add(() => { for (const entry of active.values()) entry.scope.dispose(); active.clear(); });
  return dispatcher => {
    for (const name of GENERAL_LIST_WINDOWS) {
      const view = cachedNativeWindow(dispatcher, name);
      let entry = active.get(name);
      if (entry && (entry.view !== view || view.destroyed || !view.parent)) {
        if (!entry.view.parent || entry.view.destroyed) entry.filter.close();
        entry.scope.dispose();
        active.delete(name);
        entry = null;
      }
      if (!view?.parent || view.destroyed || typeof view.filter !== 'function' ||
          typeof view.updatePanelView !== 'function' || typeof view.setNewGeneralContent !== 'function') continue;
      if (!entry) {
        const scope = new ResourceScope();
        entry = { view, scope, filter: trackListFilter(dispatcher, view, scope),
          sync: bindList(ctx, view, scope, missing, isEnhancedEnabled) };
        active.set(name, entry);
      }
      const popup = cachedNativeWindow(dispatcher, 'GeneralFilterWin');
      entry.filter.sync(popup);
      entry.sync(popup);
    }
  };
}
