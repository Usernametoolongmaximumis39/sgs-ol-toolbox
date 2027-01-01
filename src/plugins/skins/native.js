import { resolveSkinRuntime } from './runtime.js';
import {
  activeFilterCount, createFilterState, hasFilters, matchesSkin, nativeSkinState, read, readCrystalCatalogue,
  readDynamicMaterials, resetFilters, skinTotals, sortSkinRows, SORT_OPTIONS,
} from './native-model.js';
import { bindOlAssets, markOlCard, olRows } from './ol-variants.js';
import { createSkinControls, sectionTitle, textNode } from './controls.js';
import { layoutSkinSearch, protectSkinSearch } from './native-search.js';
import { skinWindowInk } from './game-chrome.js';
import { artRow, bindUpcomingPanel, createUpcomingSource, upcomingRows } from './upcoming.js';
import { createUpcomingDetail } from './upcoming-detail.js';
import { beijing } from '../../shared/schedule.js';
import { cachedNativeWindow, isMountedWindowNode, watchNativeWindowEvents } from '../../shared/window-cache.js';

const SKIN_WINDOW = 'SkinWindow';
const DISCOVERY_INTERVAL = 1750;

const alive = node => node && !read(() => node.destroyed);
// lk.virtualDraw requires this interface on EVERY direct content child,
// including our ordinary Laya text and vector title nodes.
function virtualNode(node) {
  node.Drawed = true;
  node.Draw = function () { this.Drawed = true; };
  node.ClearDraw = function () { this.Drawed = false; };
  return node;
}
const visible = node => {
  for (let p = node, i = 0; p && i++ < 24; p = p.parent) if (p.visible === false || p.destroyed) return false;
  return Boolean(node?.parent);
};
function isSkinView(node) {
  return typeof node?.formData === 'function' && typeof node.selectGenerals === 'function'
    && typeof node.onCreateGeneralSkinPanelItem === 'function';
}
function isSkinWindow(node) {
  return isSkinView(node) && node.skinPanel && node.ownRadioBtn && node.typeRadioBtn && node.tabGroup;
}
function selectedSkinView(window) {
  if (isSkinView(window)) return window;
  const stack = window?.viewStack;
  // Hosts with a separate displayed child may still be loading the selected tab.
  const view = stack && ('displayedChild' in stack ? stack.displayedChild : stack.selectedChild);
  return isSkinView(view) ? view : null;
}
function isMountedSkinView(stage, window, view) {
  return isMountedWindowNode(stage, window) && isMountedWindowNode(window, view);
}
export function findSkinWindow(stage) {
  const queue = stage ? [stage] : [];
  for (let i = 0; i < queue.length && i < 4000; i++) {
    const node = queue[i];
    if (!alive(node)) continue;
    if (isSkinWindow(node) && visible(node)) return node;
    if (Array.isArray(node._children)) queue.push(...node._children.slice(0, 4000 - queue.length));
  }
  return null;
}

export function openNativeSkinWindow(ctx) {
  const stage = (ctx.window.Laya ?? ctx.window.laya)?.stage;
  const dispatcher = read(() => ctx.game.getDispatcher?.());
  const cached = cachedNativeWindow(dispatcher, SKIN_WINDOW);
  if (cached === undefined ? findSkinWindow(stage) : isMountedSkinView(stage, cached, selectedSkinView(cached))) return;
  if (!ctx.native.account().id) throw new Error('请登录本服后再打开皮肤管理。');
  if (typeof dispatcher?.ShowWindowAfterCloseOther !== 'function' || typeof ctx.game.getClass?.(SKIN_WINDOW) !== 'function') {
    throw new Error('本服皮肤管理暂不可用，请在游戏大厅重试。');
  }
  // The lobby opens SkinWindow on its skin tab (Ti.SKIN = 2).
  dispatcher.ShowWindowAfterCloseOther(SKIN_WINDOW, null, 2);
}

export function enhanceSkinWindow(ctx, owner, rememberVariant) {
  const laya = ctx.window.Laya ?? ctx.window.laya;
  const required = ['showGeneralSkinNew', 'onClearPanelItems', 'clearLineBackItem', 'ShowNewView', 'changeView', 'onSearchChange', 'refreshNewSkinEntryState'];
  if (!required.every(key => typeof owner[key] === 'function') || typeof owner.searchView?.on !== 'function') throw new Error('当前皮肤管理接口不兼容');
  const releases = [], decorations = [], itemPatches = [];
  const savedSort = ctx.settings.get('nativeSort', 'default');
  const validSort = SORT_OPTIONS.some(([key]) => key === savedSort) ? savedSort : 'default';
  const state = createFilterState({
    group: ctx.settings.get('nativeGroup', 'country') === 'quality' ? 'quality' : 'country',
    sort: validSort,
    lastCountry: owner.tabGroup.SelectedValue === owner.NEW_TYPE_VALUE ? 1 : owner.tabGroup.SelectedValue,
  });
  let running = false, disposed = false, runtime, controls, lastRuntime, pending = false, sourceKey = null, wasVisible = true;
  let watchedGoods, releaseGoods;
  let refreshReceipts, favoriteRank = new Map();
  let backgroundInstalled = ctx.backgrounds?.isInstalled?.() === true;
  let crystalCatalogue = readCrystalCatalogue(null), catalogueSource = null, catalogueAttempted = false;
  const GOODS_CONFIG = 'sys_gs_dbs_fs_goodsbaseinfo';
  const original = Object.fromEntries(['formData', 'showGeneralSkinNew', 'selectGenerals', 'ShowNewView', 'changeView', 'onSearchChange', 'refreshNewSkinEntryState', '_formLvData'].map(k => [k, owner[k]]));
  const saved = [];
  const nativeGray = new WeakMap();
  const observedEffects = new WeakSet();
  const remember = (obj, keys) => { if (obj) for (const key of keys) saved.push([obj, key, obj[key]]); };
  remember(owner.searchView, ['x', 'y', 'width', 'height', 'visible', 'text']);
  remember(owner.searchView.searchInput, ['maxChars']);
  remember(owner, ['isSearch']);
  remember(owner.tabGroup, ['visible']);
  remember(owner.breakSkinSp, ['y']);
  remember(owner.gsm, ['curSkinFilterType']);
  remember(owner.searchTab, ['visible']); remember(owner.typeRadioBtn, ['visible', 'SelectedValue']); remember(owner.ownRadioBtn, ['visible', 'SelectedValue']);
  const patch = (target, key, fn) => {
    const own = Object.getOwnPropertyDescriptor(target, key), old = target[key];
    // A later plugin may wrap this layer. After disposal it must transparently
    // call the native method even when that later wrapper still references it.
    const wrapper = function (...args) { return Reflect.apply(disposed ? old : fn, this, args); };
    target[key] = wrapper;
    const undo = () => { if (target[key] === wrapper) { if (own) Object.defineProperty(target, key, own); else delete target[key]; } };
    releases.push(undo); return old;
  };
  // 活动帖用半角星号，客户端资源也可能分开保存皮肤名和武将名。
  const normalize = text => String(text || '').replace(/\s+/g, '').replace(/[＊·]/g, '*').toLowerCase();
  const generalNames = new Map();
  const pair = () => normalize(state.query).match(/^([^*]+)\*([^*]+)$/);
  const newPage = () => !state.upcoming && owner.tabGroup.SelectedValue === owner.NEW_TYPE_VALUE && !pair();
  const allCountries = () => state.group === 'quality' || newPage() || !!pair();
  const statuses = new Map();
  const status = (vo, quality) => {
    if (vo.olOriginal) {
      const q = quality ?? read(() => vo.skinlevel1?.());
      return {
        owned: null, count: null, temporary: null, upgrade: null, craftable: false, craftPrice: null,
        quality: Number.isInteger(q) ? q : null, background: Boolean(read(() => vo.Is169 || vo.IsBanner)),
        multiForm: false, qban: false, duplicate: null, favorite: favoriteRank.has(vo.skinID),
        capable: true, innate: true, dynamicType: 'innate', dynamicOwned: null,
      };
    }
    if (!statuses.has(vo.skinID)) statuses.set(vo.skinID, nativeSkinState(vo, runtime, quality));
    return statuses.get(vo.skinID);
  };
  function rowMatcher(qualityTab, preview = false) {
    const target = pair();
    if (target && !preview) return row => {
      if (row.isGeneral || !row.skinBaseVo || row.skinBaseVo.olOriginal) return false;
      const name = normalize(row.skinBaseVo.skinname);
      return name === target[0] || name === target[1] && generalNames.get(row.generalID) === target[2];
    };
    const term = state.query.trim().toLocaleLowerCase(), normalizedTerm = normalize(term), generals = new Map();
    function search(row, query) {
      const { skinBaseVo: vo, generalID } = row;
      if (row.upcoming) {
        if (target) return [vo.skinname, row.upcoming.name].some(name => normalize(name) === target[0]);
        const entry = row.upcoming;
        if (row.motion && ('动态'.includes(term) || row.motion.actions.length && '动效'.includes(term))) return true;
        if (normalize(entry.name).includes(normalizedTerm) || String(entry.baseId || '').includes(term) ||
            entry.quality?.includes(term) || (!entry.start && '暂无排期'.includes(term)) || (entry.crystal && '有水晶配置'.includes(term))) return true;
      }
      if (`${vo.skinname || ''} ${vo.skinID} ${generalID} ${vo.painter || ''}`.toLocaleLowerCase().includes(term)) return true;
      if (!generals.has(generalID)) generals.set(generalID, read(() => owner.checkSearchGeneral?.(generalID, query)) === true);
      return generals.get(generalID);
    }
    return row => {
      if (!row.artOnly) return matchesSkin(row, status, state, search, qualityTab);
      // Special-skin metadata can confirm motion but not crafting costs,
      // upgrade eligibility or rarity.
      if (!row.upcoming.quality && state.qualities.length) return false;
      const info = { owned: runtime.ready ? false : null };
      if (row.motion) Object.assign(info, { capable: true, dynamicOwned: false, dynamicType: 'unknown', methodUnknown: true });
      return matchesSkin(row, info, state, search, qualityTab);
    };
  }
  const flatten = groups => groups.flatMap(([, rows]) => rows);
  const groups = () => { const result = []; owner.allSkinShows?.forEach((key, rows) => { if (Array.isArray(rows)) result.push([key, rows]); }); return result; };
  function clearDecorations() { for (const item of decorations.splice(0)) if (alive(item)) item.destroy(true); }
  function addTitle(panel, title, y, labelWidth) {
    const node = virtualNode(sectionTitle(laya, title, 790, ctx.ui?.nativeTheme?.palette, labelWidth));
    node.pos(25, y); panel.addChild(node); decorations.push(node);
    ctx.ui?.nativeTheme?.watch?.(palette => node.paintTheme(palette), { target: node });
    return node;
  }
  function emptyHint(panel, x, y, width, height, size = 12, message = '暂无符合条件的皮肤') {
    const node = virtualNode(textNode(laya, message, x, y, width, height, skinWindowInk.muted, size));
    node.stroke = 1; node.strokeColor = skinWindowInk.shadow;
    panel.addChild(node); decorations.push(node);
    if (hasFilters(state)) {
      const btn = virtualNode(new laya.Sprite());
      btn.name = 'skin-empty-reset';
      btn.size(96, 28);
      btn.pos(x + Math.round((width - 96) / 2), y + height + 10);
      btn.mouseEnabled = true;
      btn.graphics.drawRect(0.5, 0.5, 95, 27, '#2c251d', skinWindowInk.accent, 1);
      const label = textNode(laya, '重置筛选', 0, 0, 96, 28, skinWindowInk.accent, 12);
      btn.addChild(label);
      btn.on('click', controls.root, event => { event?.stopPropagation?.(); resetAll(); });
      panel.addChild(btn); decorations.push(btn);
    }
    return node;
  }
  function totals(rows, previews) {
    const t = skinTotals(rows.filter(row => !row.skinBaseVo?.olOriginal), status);
    const localCount = rows.filter(row => row.skinBaseVo?.olOriginal).length;
    const fCount = activeFilterCount(state);
    controls.stats.text = runtime.ready
      ? `筛选 ${t.total} 款 · 已有 ${t.owned} 款 · 动态 ${t.dynamic} 款 · 已有 ${t.dynamicOwned} 款${t.unknown ? ` · ${t.unknown} 未知` : ''}${fCount ? ` (${fCount}项条件)` : ''}`
      : runtime.message;
    if (runtime.ready && localCount) controls.stats.text += ` · 本地 ${localCount}`;
    if (previews.length) {
      const first = previews[0].upcoming;
      controls.stats.text = rows.length ? `常规 ${rows.length} 款 · 预览 ${previews.length} 款 · 预览不计入收藏`
        : previews.length > 1 ? `预览 ${previews.length} 款 · 不计入收藏`
        : `皮肤 #${first.skinId}${first.crystal ? ' · 有水晶配置' : ''} · 点击查看${previews[0].artOnly ? '原画' : '详情'}`;
    }
  }
  function layout() {
    owner.typeRadioBtn.visible = false; owner.ownRadioBtn.visible = false;
    owner.tabGroup.visible = false;
    if (owner.newSkinEffect) {
      if (!observedEffects.has(owner.newSkinEffect)) { observedEffects.add(owner.newSkinEffect); remember(owner.newSkinEffect, ['visible']); }
      owner.newSkinEffect.visible = false;
    }
    if (owner.searchTab) owner.searchTab.visible = false;
    layoutSkinSearch(owner.searchView, state);
    controls.root.visible = true; controls.paint();
    if (owner.breakSkinSp) owner.breakSkinSp.y = 494;
    const panel = owner.newView?.skinPanel;
    if (panel) {
      if (!saved.some(([node]) => node === panel)) remember(panel, ['height']);
      panel.height = 436;
    }
  }
  function sectionRows(rows, panel, y) {
    for (let i = 0; i < rows.length; i += 7) {
      owner.onCreateGeneralSkinPanelItem(25, y, rows.slice(i, i + 7));
      // The New tab has its own scrolling panel. Keep previews out of the
      // native "new"/"discount" data and its mark-as-read click handlers.
      if (panel !== owner.skinPanel) panel.addChild(owner.panelItem.at(-1));
      y += 183;
    }
    return y;
  }
  function renderQuality(source, previews) {
    owner.onClearPanelItems(); owner.clearLineBackItem(owner.lineItemUIs?.length || 0);
    if (state.query.trim()) owner.skinPanel.scrollTo?.(0);
    const rows = sortSkinRows(source, state.sort, status, favoriteRank);
    const y = sectionRows(rows, owner.skinPanel, 8);
    if (previews.length) appendPreviews(owner.skinPanel, previews, y);
    else if (!rows.length) emptyHint(owner.skinPanel, 25, 16, 790, 30);
    owner.skinPanel.UpdateDrawContent();
  }
  const wantsPreview = () => state.upcoming || Boolean(state.query.trim());
  const upcoming = createUpcomingSource(ctx, accountId => {
    if (!disposed && wantsPreview() && visible(owner) && resolveSkinRuntime(ctx.game).accountId === accountId) scheduleRefresh();
  });
  const detail = createUpcomingDetail(ctx, owner, message => {
    const dispatcher = read(() => ctx.game.getDispatcher());
    if (dispatcher?.ShowTextPrompt) dispatcher.ShowTextPrompt(message);
    else if (ctx.notify) ctx.notify(message);
    else controls.stats.text = message;
  });
  releases.push(upcoming.reset, detail.reset);
  function previewResults() {
    if (!wantsPreview()) { upcoming.reset(); return { selected: [] }; }
    const { scheduled, undated, pending } = upcoming.current(runtime.accountId, catalogueSource);
    const result = upcomingRows(scheduled || [], owner.gsm, undated || []);
    const rows = [...result.rows, ...result.art.map(entry => artRow(ctx, entry))];
    const selected = rows.filter(rowMatcher(undefined, true));
    const message = pending ? '正在读取皮肤配置…' : !scheduled ? '皮肤配置暂不可用，请切换到其他页后重新打开「预告」'
      : rows.length ? '暂无符合条件的皮肤' : !undated ? '暂无已排期皮肤，道具配置暂不可用' : '暂无即将上线的皮肤';
    return { selected, message };
  }
  function appendPreviews(panel, selected, y) {
    const times = new Map();
    for (const row of selected) {
      const start = row.upcoming.start ?? Infinity;
      if (!times.has(start)) times.set(start, []);
      times.get(start).push(row);
    }
    for (const [start, items] of [...times].sort(([a], [b]) => a - b)) {
      const title = start === Infinity ? '暂无排期 · 仅供参考' : '预计 ' + beijing(start).slice(0, 16).replace('T', ' ');
      y += addTitle(panel, title, y, 248).height;
      y = sectionRows(sortSkinRows(items, state.sort, status, favoriteRank), panel, y);
    }
  }
  function renderUpcoming({ selected, message }) {
    const panel = owner.skinPanel;
    owner.onClearPanelItems(); owner.clearLineBackItem(owner.lineItemUIs?.length || 0);
    panel.scrollTo?.(0);
    if (selected.length) appendPreviews(panel, selected, 6);
    else emptyHint(panel, 25, 60, 790, 40, 16, message);
    const dated = selected.filter(row => row.upcoming.start).length;
    controls.stats.text = `已排期 ${dated} 款 · 暂无排期 ${selected.length - dated} 款 · 以公告为准`;
    panel.UpdateDrawContent();
  }
  function clearNewPanel(panel) {
    for (const undo of itemPatches.splice(0)) undo();
    const nodes = [];
    for (let i = 0; i < panel.numChildren; i++) nodes.push(panel.getChildAt(i));
    panel.removeChildren(); for (const node of nodes) node?.destroy?.(true);
  }
  const receipts = accountId => {
    const value = accountId && ctx.settings.get('readRecent:' + accountId, []);
    return Array.isArray(value) ? value : [];
  };
  const activeRecent = () => new Set([...(owner.gsm?.skinNewList || []), ...(owner.gsm?.collectNewList || [])]);
  const unreadRecent = (readIds, active = activeRecent()) => [...active].filter(id => !readIds.has(id));
  function markRead(ids) {
    if (!runtime?.ready || disposed) return;
    const current = resolveSkinRuntime(ctx.game);
    if (!current.ready || current.accountId !== runtime.accountId || current.skinManager !== runtime.skinManager) {
      scheduleRefresh(); return;
    }
    const readIds = new Set(receipts(current.accountId));
    const selected = ids ?? unreadRecent(readIds);
    const count = readIds.size;
    for (const id of selected) readIds.add(id);
    const changed = readIds.size !== count;
    if (changed) ctx.settings.set('readRecent:' + current.accountId, [...readIds].slice(-30000));
    const nativeNew = new Set(owner.gsm?.skinNewList || []);
    let nativeChanged = false;
    for (const id of selected) if (nativeNew.has(id) && typeof owner.gsm?.deleteToNew === 'function') {
      owner.gsm.deleteToNew(id); nativeChanged = true;
    }
    if (changed || nativeChanged) scheduleRefresh();
  }
  function grayNewCard(card) {
    if (!card?.data?.skinID || typeof card.init !== 'function') return;
    const apply = () => {
      const value = status(card.data);
      if (card.generalTex) {
        nativeGray.set(card.generalTex, card.generalTex.Gray);
        card.generalTex.Gray = value.owned === false;
      }
      if (card.exTypeTet && value.capable === true) {
        nativeGray.set(card.exTypeTet, card.exTypeTet.Gray);
        card.exTypeTet.Gray = value.dynamicOwned === false;
      }
    };
    const clicked = () => markRead([card.data.skinID]);
    card.on('click', controls.root, clicked);
    itemPatches.push(() => card.off('click', controls.root, clicked));
    const own = Object.getOwnPropertyDescriptor(card, 'init'), init = card.init;
    const wrapper = function (...args) { const result = Reflect.apply(init, this, args); if (!disposed) apply(); return result; };
    card.init = wrapper;
    itemPatches.push(() => { if (!card.destroyed && card.init === wrapper) { if (own) Object.defineProperty(card, 'init', own); else delete card.init; } });
    apply();
  }
  const recentNodes = new WeakSet(), discountOffsets = new WeakMap();
  function renderNew(allGroups, matches, previews) {
    Reflect.apply(original.ShowNewView, owner, []);
    const view = owner.newView, panel = view?.skinPanel;
    if (!panel || typeof view.initItems !== 'function') throw new Error('新品皮肤布局接口不兼容');
    clearNewPanel(panel);
    const all = flatten(allGroups), byId = new Map(all.filter(row => row.skinBaseVo).map(row => [row.skinBaseVo.skinID, row.skinBaseVo]));
    for (const vo of [...(view.newSkinData || []), ...(view.discountSkinData || [])]) byId.set(vo.skinID, vo);
    const unreadIds = unreadRecent(refreshReceipts ?? new Set(receipts(runtime.accountId)));
    for (const id of unreadIds) if (!byId.has(id)) {
      const candidates = read(() => owner.gsm.GetGeneralSkinIncludeHide(Math.floor(id / 100), true));
      if (Array.isArray(candidates)) for (const vo of candidates) if (vo?.skinID === id) byId.set(id, vo);
    }
    const recent = unreadIds.map(id => byId.get(id)).filter(Boolean);
    const lists = [view.newSkinData || [], recent, view.discountSkinData || []];
    const rows = [], oldTitle = view.initTitle;
    view.initTitle = function (title, y) {
      if (title !== '__sgs_recent') return Reflect.apply(oldTitle, this, [title, y]);
      return addTitle(panel, '新获得', y);
    };
    const titles = view.titleStr;
    view.titleStr = [titles[0], '__sgs_recent', titles[1]];
    let y = 8, nativeDiscountY = 8;
    try {
      for (let i = 0; i < lists.length; i++) {
        const seen = new Set();
        const section = [];
        for (const vo of lists[i]) {
          if (seen.has(vo.skinID)) continue; seen.add(vo.skinID);
          const row = { isGeneral: false, generalID: vo.generalID, skinBaseVo: vo };
          if (!matches(row) || i === 1 && status(vo).owned !== true) continue;
          section.push(row);
        }
        const sorted = sortSkinRows(section, state.sort, status, favoriteRank);
        rows.push(...sorted);
        const vos = sorted.map(row => row.skinBaseVo);
        if (!vos.length) continue;
        const first = panel.numChildren;
        view.initItems(vos, i, i === 2, 123, y);
        if (i === 0 && panel.numChildren > first) {
          const last = panel.getChildAt(panel.numChildren - 1);
          nativeDiscountY = last.y + last.height + 29;
        }
        for (let n = first; n < panel.numChildren; n++) {
          if (i === 1) recentNodes.add(panel.getChildAt(n));
          if (i === 2) discountOffsets.set(panel.getChildAt(n), nativeDiscountY - y);
        }
        let bottom = y;
        for (let n = 0; n < panel.numChildren; n++) { const node = panel.getChildAt(n); bottom = Math.max(bottom, node.y + node.height); }
        y = bottom + (i === 2 ? 84 : 40);
      }
    } finally { view.initTitle = oldTitle; view.titleStr = titles; }
    for (let n = 0; n < panel.numChildren; n++) grayNewCard(panel.getChildAt(n));
    if (previews.length) {
      owner.onClearPanelItems();
      appendPreviews(panel, previews, y);
    } else if (!rows.length) emptyHint(panel, 30, 80, 760, 40, 16);
    panel.scrollTo(0); panel.UpdateDrawContent(); totals(rows, previews);
  }
  // Country and quality views both use the native virtualized panel. Its cards
  // are created lazily, sometimes only after a horizontal scroll.
  const panelHooks = [];
  function clearPanels() { for (const undo of panelHooks.splice(0)) undo(); }
  releases.push(clearPanels);
  if (typeof owner.onCreateGeneralSkinPanelItem === 'function') {
    const create = patch(owner, 'onCreateGeneralSkinPanelItem', function (x, y, rows) {
      const result = create.call(this, x, y, rows);
      const panel = this.panelItem?.at(-1);
      if (panel && rows?.some(row => row.upcoming)) {
        // The game sorts each batch by rarity, even when the original order
        // was chronological. Only override the preview panel's local copy.
        if (Array.isArray(panel.skinVos)) panel.skinVos = rows.slice();
        panelHooks.push(bindUpcomingPanel(ctx.scope, panel, detail.open));
        return result;
      }
      if (!rows?.some(row => row.skinBaseVo?.olOriginal) || !panel?.updateItemUIs) return result;
      const bound = new WeakSet();
      function markLocal() {
        for (const card of panel.items ?? []) {
          const row = card.baseData;
          if (!row?.skinBaseVo?.olOriginal) continue;
          if (rememberVariant && !bound.has(card) && card.on) {
            const choose = () => rememberVariant(card.baseData?.skinBaseVo);
            card.on('click', controls.root, choose);
            panelHooks.push(() => card.off('click', controls.root, choose));
            bound.add(card);
          }
          card.skinInfoParam = { hideComposeSection: true };
          markOlCard(card);
          // The details window consumes the real ID and the local art.
          if (row.skinBaseVo.olVisual) {
            card.baseData = Object.create(row, { skinBaseVo: { value: row.skinBaseVo.olVisual } });
          }
        }
      }
      panelHooks.push(ctx.scope.patch(panel, 'updateItemUIs', original => function (...args) {
        const value = Reflect.apply(original, this, args);
        markLocal();
        return value;
      }));
      markLocal();
      return result;
    });
  }
  let showingUpcoming = false, previewPanels = false;
  function draw() {
    detail.reset();
    clearPanels();
    clearDecorations();
    if (previewPanels || showingUpcoming) owner.onClearPanelItems();
    showingUpcoming = state.upcoming;
    const result = previewResults(), previews = result.selected;
    previewPanels = previews.length > 0;
    if (state.upcoming) {
      renderUpcoming(result);
      if (!running) layout();
      return;
    }
    const source = groups();
    if (newPage()) renderNew(source, rowMatcher(), previews);
    else {
      const matches = rowMatcher(state.group === 'quality' ? state.quality : undefined);
      const selected = source.map(([key, rows]) => {
        const filtered = olRows(rows).filter(matches);
        return [key, state.group === 'country' ? sortSkinRows(filtered, state.sort, status, favoriteRank) : filtered];
      }).filter(([, rows]) => rows.length);
      const rows = flatten(selected); totals(rows, previews);
      if (state.group === 'quality' && !pair()) renderQuality(rows, previews);
      else {
        const dictionary = owner.allSkinShows;
        owner.allSkinShows = { forEach(fn) { selected.forEach(([key, value]) => fn(key, value)); } };
        try { Reflect.apply(original.showGeneralSkinNew, owner, []); } finally { owner.allSkinShows = dictionary; }
        if (previews.length) {
          const last = owner.panelItem?.at(-1);
          appendPreviews(owner.skinPanel, previews, last ? last.y + 183 : 6);
          owner.skinPanel.UpdateDrawContent();
        } else if (!rows.length) { emptyHint(owner.skinPanel, 25, 60, 790, 40, 16); owner.skinPanel.UpdateDrawContent(); }
      }
    }
    // refresh() finishes layout after the native formData call returns.
    if (!running) layout();
  }
  function refresh(rebuild = true) {
    if (disposed || running || !alive(owner)) return;
    running = true;
    try {
      const config = read(() => ctx.game.getConfigData?.(GOODS_CONFIG));
      if (config && config !== catalogueSource) { catalogueSource = config; crystalCatalogue = readCrystalCatalogue(config); }
      const current = resolveSkinRuntime(ctx.game);
      if (lastRuntime && lastRuntime.accountId !== current.accountId) {
        controls.closeSearch();
        owner.searchView.text = state.query = '';
      }
      bindGoods(current.goodsManager);
      const savedFavs = current.accountId ? ctx.settings.get('cardFavorites:' + current.accountId, []) : [];
      const favIds = Array.isArray(savedFavs) ? savedFavs.filter(Number.isSafeInteger) : [];
      favoriteRank = new Map(favIds.map((id, i) => [id, i]));
      runtime = { ...current, crystalCatalogue, dynamicMaterials: readDynamicMaterials(current), favorites: new Set(favIds) };
      lastRuntime = runtime; statuses.clear();
      if (runtime.ready && !state.upcoming) {
        const activeIds = activeRecent();
        const old = receipts(runtime.accountId), active = old.filter(id => activeIds.has(id));
        if (active.length !== old.length) ctx.settings.set('readRecent:' + runtime.accountId, active);
        refreshReceipts = new Set(active);
      }
      // Keep native generation unfiltered, then filter its actual result in place.
      // isSearch stays false so search never resets the selected country/tab.
      owner.isSearch = false;
      owner.typeRadioBtn.SelectedValue = -1;
      const allValue = owner.ownRadioBtn.childList?.[0]?.value ?? 0;
      owner.ownRadioBtn.SelectedValue = allValue;
      if (owner.gsm) owner.gsm.curSkinFilterType = allValue;
      if (!state.upcoming && !newPage() && owner.tabGroup.SelectedValue <= 0) owner.tabGroup.SelectedValue = 1;
      if (owner.tabGroup.SelectedValue !== owner.NEW_TYPE_VALUE) state.lastCountry = owner.tabGroup.SelectedValue;
      Reflect.apply(original.changeView, owner, [!newPage()]);
      if (owner.newView) owner.newView.visible = newPage();
      const key = allCountries() ? 'all' : `country:${owner.tabGroup.SelectedValue}`;
      if (state.upcoming) {
        sourceKey = null;
        draw();
      } else if (rebuild || !owner.allSkinShows || key !== sourceKey) {
        Reflect.apply(original.formData, owner, []); sourceKey = key;
      } else draw();
      layout();
    } finally { refreshReceipts = undefined; running = false; }
  }
  function resetAll() {
    resetFilters(state, { keepTab: true });
    if (alive(owner.searchView)) owner.searchView.text = '';
    changed();
  }
  function changed() {
    ctx.settings.set('nativeGroup', state.group);
    ctx.settings.set('nativeSort', state.sort);
    refresh(false);
  }
  controls = createSkinControls(ctx, owner, state, changed, () => markRead(), resetAll);
  patch(owner, 'selectGenerals', function (value) {
    const all = allCountries(), sources = [Reflect.apply(original.selectGenerals, this, [all ? 0 : value])];
    // Native ALL loops countries 1..5; its OTHER branch also includes Jin.
    if (all) sources.push(Reflect.apply(original.selectGenerals, this, [4]));
    generalNames.clear();
    const merged = new Map();
    for (const source of sources) source?.forEach((key, generals) => {
      const rows = merged.get(key) || []; const seen = new Set(rows.map(g => g.ItemID));
      for (const general of generals) if (general && !general.Parent && !seen.has(general.ItemID)) {
        rows.push(general); seen.add(general.ItemID);
        generalNames.set(general.ItemID, normalize(general.ItemName));
      }
      merged.set(key, rows);
    });
    return { forEach(fn) { for (const [key, rows] of merged) fn(key, rows); } };
  });
  if (typeof original._formLvData === 'function') patch(owner, '_formLvData', function (value) {
    const result = Reflect.apply(original._formLvData, this, [value]);
    const q = owner.typeRadioBtn._childList?.[0]?.value;
    return value === -1 && Number.isInteger(q) && !result.includes(q) ? [...result, q] : result;
  });
  patch(owner, 'showGeneralSkinNew', draw);
  patch(owner, 'formData', refresh);
  patch(owner, 'ShowNewView', function () { Reflect.apply(original.ShowNewView, this, []); refresh(); });
  patch(owner, 'changeView', function (show) { Reflect.apply(original.changeView, this, [show]); layout(); });
  patch(owner, 'refreshNewSkinEntryState', function () {
    return Reflect.apply(original.refreshNewSkinEntryState, this, []) || Boolean(this.gsm?.skinNewList?.length || this.gsm?.collectNewList?.length);
  });
  // Native events retain the function reference registered before attachment.
  const releaseSearch = protectSkinSearch(owner.searchView, state, patch);
  if (releaseSearch) releases.push(releaseSearch);
  const event = owner.searchView.constructor.SEARCH || 'search';
  const onSearch = () => { state.query = String(owner.searchView.text || ''); refresh(false); };
  owner.searchView.off(event, owner, original.onSearchChange);
  owner.searchView.on(event, controls.root, onSearch);
  const inputEvent = owner.searchView.constructor.INPUT;
  if (inputEvent) owner.searchView.on(inputEvent, controls.root, onSearch);
  releases.push(() => {
    if (alive(owner.searchView)) {
      owner.searchView.off(event, controls.root, onSearch);
      if (inputEvent) owner.searchView.off(inputEvent, controls.root, onSearch);
      owner.searchView.on(event, owner, original.onSearchChange);
    }
  });
  function scheduleRefresh() {
    if (pending || disposed) return; pending = true;
    ctx.scope.timeout(() => { pending = false; if (!disposed && visible(owner)) refresh(false); }, 80);
  }
  const listen = (target, type) => {
    if (!type || typeof target?.on !== 'function') return;
    target.on(type, controls.root, scheduleRefresh);
    releases.push(() => { if (alive(target)) target.off(type, controls.root, scheduleRefresh); });
  };
  for (const key of ['NEW_SKIN_UPDATE_EVENT', 'SKIN_DYNAMIC_SUCCED', 'SKIN_COMPOSE_SUCCED', 'SKIN_DECOMPOSE_SUCCED']) listen(owner.gsm, owner.gsm?.constructor[key]);
  function bindGoods(manager) {
    if (watchedGoods === manager) return;
    releaseGoods?.();
    watchedGoods = manager;
    const event = manager?.constructor.PROP_REFRESH_NUM;
    if (!event || typeof manager.on !== 'function' || typeof manager.off !== 'function') { releaseGoods = undefined; return; }
    manager.on(event, controls.root, scheduleRefresh);
    releaseGoods = () => { if (alive(manager)) manager.off(event, controls.root, scheduleRefresh); };
  }
  // The new-acquisition section must also be reachable without current releases.
  const newTab = owner.tabGroup.GetButtonByValue?.(owner.NEW_TYPE_VALUE);
  const originalNewVisible = newTab?.visible;
  owner.tabGroup.SetTabVisableByTabValue?.(owner.NEW_TYPE_VALUE, true);
  const attachment = { owner, state, refresh, screenshot(tx) {
    if (disposed || !visible(owner)) return;
    if (detail.opened || showingUpcoming) throw new Error('请先退出「即将上线」预览，再截取原版画面。');
    tx.hide(controls.root);
    for (const node of decorations) tx.hide(node);
    // 可见性由当前页决定，不能沿用打开窗口时的页签。截图不调用切页、搜索或领用逻辑。
    const normal = !newPage(), searching = normal && !!state.query.trim();
    const search = owner.searchView;
    const width = search.width, height = search.height;
    if (search.SetActualSize) tx.defer(() => {
      if (alive(search)) {
        search.SetActualSize(width, height);
        tx.flush(search.searchInput, 'width');
      }
    });
    for (const [node, key, value] of saved) {
      if (key === 'visible' && [search, owner.typeRadioBtn, owner.ownRadioBtn, owner.searchTab].includes(node)) continue;
      if (['x', 'y', 'width', 'height', 'visible'].includes(key) && value !== undefined) tx.set(node, key, value);
    }
    search.SetActualSize?.(search.width, search.height);
    const input = search.searchInput;
    // 聚焦时 Laya 把文字交给 DOM 输入框，离屏画布只看得到空背景。
    // 只在这一帧排印输入框的实际文字，不写 text 或切换焦点，以免触发搜索事件。
    if (searching && input?.focus && input._text == null && input.text && '_text' in input) {
      tx.set(input, '_text', input.text);
    }
    tx.flush(input, 'width');
    for (const node of [search, owner.typeRadioBtn, owner.ownRadioBtn]) {
      tx.set(node, 'visible', normal);
      for (const radio of node._radioList ?? []) tx.flush(radio, 'visible');
    }
    tx.set(owner.searchTab, 'visible', searching);
    if (searching) tx.set(owner.tabGroup.lastTabButton, 'selected', false);
    if (normal && owner.tabGroup.SetTabVisableByTabValue && originalNewVisible === false && !owner.lastNewSkinNum && !owner.lastDiscountSkinNum && newTab?.visible) {
      tx.defer(() => { if (alive(owner.tabGroup)) owner.tabGroup.SetTabVisableByTabValue(owner.NEW_TYPE_VALUE, true); });
      owner.tabGroup.SetTabVisableByTabValue(owner.NEW_TYPE_VALUE, false);
    }
    if (searching && Number.isFinite(owner.tabGroup.x + owner.tabGroup.width)) tx.set(owner.searchTab, 'x', owner.tabGroup.x + owner.tabGroup.width);
    for (const group of owner.panelItem ?? []) {
      if (group.skinVos?.some(row => row.upcoming)) tx.hide(group);
      for (const card of group.items ?? []) if (card.baseData?.skinBaseVo?.olOriginal) tx.hide(card);
    }
    const panel = owner.newView?.skinPanel;
    for (let i = 0; i < panel?.numChildren; i++) {
      const card = panel.getChildAt(i);
      if (recentNodes.has(card)) tx.hide(card);
      if (discountOffsets.has(card)) tx.set(card, 'y', card.y + discountOffsets.get(card));
      for (const node of [card?.generalTex, card?.exTypeTet]) {
        if (nativeGray.has(node)) tx.set(node, 'Gray', nativeGray.get(node));
      }
    }
  },
    check(isVisible = visible(owner)) {
      if (!isVisible) { wasVisible = false; detail.reset(); controls.closeMenus(); controls.closeSearch(); return; }
      detail.check();
      const installed = ctx.backgrounds?.isInstalled?.() === true;
      if (installed !== backgroundInstalled) {
        backgroundInstalled = installed;
        if (!installed) state.backgroundOnly = false;
        refresh(); return;
      }
      if (!wasVisible) { wasVisible = true; refresh(); return; }
      const next = resolveSkinRuntime(ctx.game);
      if (upcoming.expired() || next.accountId !== lastRuntime?.accountId || next.ready !== lastRuntime?.ready || next.skinManager !== lastRuntime?.skinManager || next.goodsManager !== lastRuntime?.goodsManager) refresh();
    },
    dispose() {
      if (disposed) return; disposed = true;
      releaseGoods?.();
      for (const undo of itemPatches.splice(0)) undo();
      for (const off of releases.splice(0).reverse()) off();
      clearDecorations(); controls.dispose();
      if (!alive(owner)) return;
      if (showingUpcoming || previewPanels) owner.onClearPanelItems();
      for (const [obj, key, value] of saved) if (alive(obj)) obj[key] = value;
      owner.searchView.SetActualSize?.(owner.searchView.width, owner.searchView.height);
      owner.rebuildNewView?.();
      owner.refreshNewSkinEntry?.();
      if (owner.tabGroup.SelectedValue === owner.NEW_TYPE_VALUE) { original.changeView.call(owner, false); original.ShowNewView.call(owner); }
      else { original.changeView.call(owner, true); original.formData.call(owner); }
    } };
  try { refresh(); } catch (error) { attachment.dispose(); throw error; }
  // Only opening the native skin window may request public crystal metadata.
  // A missing catalogue stays unknown; it is never read as "no crystal path".
  if (!crystalCatalogue.ready && !catalogueAttempted && typeof ctx.game.loadConfigData === 'function') {
    catalogueAttempted = true;
    Promise.resolve().then(() => disposed ? null : ctx.game.loadConfigData(GOODS_CONFIG, { signal: ctx.scope.signal })).then(config => {
      if (!config || disposed || ctx.scope.signal.aborted) return;
      crystalCatalogue = readCrystalCatalogue(config); catalogueSource = config; refresh(false);
    }).catch(() => {});
  }
  return attachment;
}

export function createNativeSkins(ctx, remember) {
  let assetLoader, releaseAssets;
  let attachment = null, message = '等待打开游戏的皮肤管理。';
  ctx.ui?.onOriginalScreenshot?.(tx => attachment?.screenshot(tx));
  let stageBefore, dispatcherBefore, lastDiscovery = -Infinity, queued = false;
  const bindWindows = watchNativeWindowEvents(ctx.scope, [SKIN_WINDOW], queueCheck);
  function queueCheck() {
    if (queued || ctx.scope.signal.aborted) return;
    queued = true;
    ctx.scope.timeout(() => { queued = false; check(true); }, 0);
  }
  function check(forceDiscovery) {
    if (ctx.scope.signal.aborted) return;
    try {
      const laya = ctx.window.Laya ?? ctx.window.laya;
      if (assetLoader !== laya?.loader) {
        releaseAssets?.();
        assetLoader = laya?.loader;
        releaseAssets = bindOlAssets(ctx, laya);
      }
      if (ctx.settings.get('advanced', true) !== true) {
        const previous = attachment; attachment = null; previous?.dispose();
        bindWindows(null);
        lastDiscovery = -Infinity;
        message = '高级皮肤整理已关闭。';
        return;
      }
      if (ctx.document?.hidden) return;
      const stage = (ctx.window.Laya ?? ctx.window.laya)?.stage;
      const dispatcher = stage ? read(() => ctx.game.getDispatcher?.()) ?? null : null;
      bindWindows(dispatcher);
      if (stage !== stageBefore || dispatcher !== dispatcherBefore) {
        stageBefore = stage; dispatcherBefore = dispatcher; lastDiscovery = -Infinity;
      }
      const cached = cachedNativeWindow(dispatcher, SKIN_WINDOW);
      const selected = selectedSkinView(cached);
      const ready = isMountedSkinView(stage, cached, selected) && selected.loading !== true;
      if (attachment && (!alive(attachment.owner) || !attachment.owner.parent
        || (cached !== undefined && selected !== attachment.owner))) {
        const previous = attachment; attachment = null; previous.dispose(); lastDiscovery = -Infinity;
      }
      let owner = null;
      if (cached === undefined) {
        if ((!attachment || !visible(attachment.owner)) && (forceDiscovery || Date.now() - lastDiscovery >= DISCOVERY_INTERVAL)) {
          lastDiscovery = Date.now();
          owner = findSkinWindow(stage);
        }
      } else if (!attachment && ready && isSkinWindow(selected) && typeof selected.searchView?.on === 'function') {
        owner = selected;
      }
      if (owner && owner !== attachment?.owner) {
        attachment?.dispose(); attachment = enhanceSkinWindow(ctx, owner, remember);
      }
      attachment?.check(cached === undefined ? undefined : ready);
      message = attachment ? '已接入游戏皮肤管理。' : '等待打开游戏的皮肤管理。';
    } catch (error) {
      attachment?.dispose(); attachment = null;
      message = `皮肤界面接入失败：${String(error?.message || error).slice(0, 140)}`;
    }
  }
  if (ctx.game.onSceneChange) ctx.scope.add(ctx.game.onSceneChange(queueCheck));
  if (ctx.document?.addEventListener) ctx.scope.listen(ctx.document, 'visibilitychange', queueCheck);
  ctx.scope.interval(() => check(false), 700); check(true);
  ctx.scope.add(() => { attachment?.dispose(); attachment = null; });
  return { check: () => check(true), getStatus: () => message };
}
