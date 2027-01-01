import {
  CRAFT_OPTIONS, DYNAMIC_GROUPS, FILTER_PRESETS, OWNERSHIP_OPTIONS, QUALITY_NAMES, SORT_OPTIONS, TRAIT_OPTIONS,
  activeFilterCount, dynamicFilterCount, emptyDynamicFilters, hasFilters, panelFilterCount, read, resetFilters,
  resolveOwnership, selectUpcomingTab, setOwnership,
} from './native-model.js';
import { badgePlacement, BADGE_WIDTH, BADGE_HEIGHT } from './badge.js';
import { TIERS, loadOrdinaryBadge } from './art.js';
import { DEFAULT_NATIVE_PALETTE } from '../../ui/native-theme.js';
import { createSkinGameChrome, skinWindowInk as ink } from './game-chrome.js';
import { nativeSearchButton } from './native-search.js';

export function textNode(laya, text, x, y, width, height = 24, color = DEFAULT_NATIVE_PALETTE.text, size = 12) {
  const node = new laya.Text();
  Object.assign(node, { text, x, y, width, height, color, fontSize: size, font: 'Microsoft YaHei', valign: 'middle', align: 'center', mouseEnabled: false });
  return node;
}
export function sectionTitle(laya, title, width = 790, palette = DEFAULT_NATIVE_PALETTE, labelWidth = 92) {
  const root = new laya.Sprite(), cx = width / 2;
  root.size(width, 46); root.mouseEnabled = false;
  const label = textNode(laya, title, cx - labelWidth / 2, 9, labelWidth, 28, palette.accent, 18);
  label.font = 'KaiTi'; label.bold = true; root.addChild(label);
  root.paintTheme = colors => {
    root.graphics.clear();
    const gap = labelWidth / 2 + 15;
    for (const [x1, x2] of [[25, cx - gap], [cx + gap, width - 25]]) {
      root.graphics.drawLine(x1, 23, x2, 23, colors.borderSoft, 1);
      root.graphics.drawLine(x1, 24, x2, 24, colors.shadow, 1);
    }
    label.color = colors.accent; label.bgColor = colors.bg;
  };
  root.paintTheme(palette);
  return root;
}
export function qualityTitle(laya, title, quality, width = 790, palette = DEFAULT_NATIVE_PALETTE) {
  const tier = TIERS[quality] || TIERS[2], root = new laya.Sprite();
  root.size(width, 46); root.mouseEnabled = false;
  const cx = width / 2, g = root.graphics;
  for (const side of [-1, 1]) {
    const gap = quality < 0 ? 61 : 49;
    const start = side < 0 ? 25 : cx + gap, end = side < 0 ? cx - gap : width - 25;
    g.drawLine(start, 23, end, 23, palette.borderSoft, 1); g.drawLine(start, 24, end, 24, palette.shadow, 1);
  }
  const art = new laya.Sprite(); art.name = 'quality-badge-art'; art.pos(cx - BADGE_WIDTH / 2, 6); art.size(BADGE_WIDTH, BADGE_HEIGHT); art.mouseEnabled = false; root.addChild(art);
  // Compact text is only a loading/empty-list fallback, never a larger frame.
  const label = textNode(laya, title, cx - 46, 9, 92, 28, tier.text, quality < 0 ? 18 : 16);
  label.font = 'KaiTi'; label.bold = true; label.stroke = 1; label.strokeColor = palette.shadow; root.addChild(label);
  const apply = (texture, native) => {
    if (root.destroyed || !(texture?.width > 8 && texture?.height > 8) || typeof texture.getIsReady === 'function' && !texture.getIsReady()) return false;
    const placement = badgePlacement(texture); if (!placement) return false;
    const d = placement.draw; art.graphics.clear(); art.graphics.drawTexture(texture, d.x, d.y, d.width, d.height); label.visible = false;
    root.badgeVisibleBounds = placement.visible;
    if (native) root.nativeQualityTexture = texture;
    else root.ordinaryQualityTexture = texture;
    return true;
  };
  root.setNativeTexture = texture => quality > 0 && apply(texture, true);
  if (quality === 0) loadOrdinaryBadge(laya, texture => apply(texture, false));
  return root;
}

export function createSkinControls(ctx, owner, state, changed, markAllRead, resetAll) {
  const laya = ctx.window.Laya ?? ctx.window.laya;
  const chrome = createSkinGameChrome(ctx.window, owner, () => ctx.ui?.nativeTheme?.palette ?? DEFAULT_NATIVE_PALETTE);
  const root = new laya.Sprite(); root.name = 'sgs-toolbox-skin-controls'; root.zOrder = 40;
  root.mouseEnabled = true; root.mouseThrough = true; owner.addChild(root);
  const stage = laya.stage;
  const buttons = [], popups = [];
  let paintVersion = 0;
  const doReset = () => {
    if (resetAll) resetAll();
    else { resetFilters(state, { keepTab: true }); changed(); }
  };
  const caption = (text, x, y, width, height, role = 'muted', size = 11) => {
    const label = textNode(laya, text, x, y, width, height, ink[role], size);
    label.stroke = 1; label.strokeColor = ink.shadow;
    return label;
  };
  const button = (name, title, x, y, width, action, selected = () => false, parent = root, options = {}) => {
    const height = options.height || 27, node = new laya.Sprite();
    node.name = name; node.size(width, height); node.pos(x, y); node.mouseEnabled = true;
    const pad = options.kind === 'option' ? 14 : 0;
    const label = textNode(laya, title, pad, 0, width - (options.kind === 'option' ? 20 : 0), height, ink.muted, options.fontSize || 12);
    if (options.kind === 'option') label.align = 'left';
    node.addChild(label); parent.addChild(node);
    const marker = new laya.Sprite(); node.addChild(marker); marker.mouseEnabled = false;
    const item = { node, label, marker, width, height, selected, hover: false, options }; buttons.push(item);
    node.on('click', root, event => {
      event?.stopPropagation?.();
      if (stage) stage.focus = node;
      // Filter actions already repaint synchronously via the window refresh.
      const before = paintVersion;
      action();
      if (before === paintVersion) paint();
    });
    node.on('mouseover', root, () => { item.hover = true; paint(); });
    node.on('mouseout', root, () => { item.hover = false; paint(); });
    return node;
  };
  const popup = (x, y, width, height) => {
    const p = new laya.Sprite(); p.pos(x, y); p.size(width, height); p.visible = false; p.mouseEnabled = true; p.zOrder = 100;
    root.addChild(p); popups.push(p); return p;
  };
  const closeMenus = () => popups.forEach(p => {
    if (stage?.focus?.parent === p) stage.focus = p.trigger;
    p.visible = false;
  });

  // Top bar: group selector, category tabs, search, mark-all-read
  const grouping = popup(714, 44, 118, 77);
  function selectGroup(group) {
    selectUpcomingTab(state, false); state.group = group;
    closeMenus(); changed();
  }
  button('skin-group-country', '按势力划分', 7, 7, 104, () => selectGroup('country'), () => state.group === 'country', grouping, { kind: 'option', height: 29 });
  button('skin-group-quality', '按品质划分', 7, 40, 104, () => selectGroup('quality'), () => state.group === 'quality', grouping, { kind: 'option', height: 29 });
  const groupBtn = button('skin-group', '', 724, 11, 108, () => { const next = !grouping.visible; closeMenus(); grouping.visible = next; }, () => grouping.visible, root, { kind: 'dropdown' });
  grouping.trigger = groupBtn;
  const groupArrow = new laya.Sprite(); groupBtn.addChild(groupArrow);
  const categoryNav = new laya.Sprite(); categoryNav.name = 'skin-category-tabs'; categoryNav.pos(30, 4); categoryNav.height = 38; root.addChild(categoryNav);
  const tabStep = 67;
  const tabs = [];
  const tab = (name, title, index, mode, action, selected, count = () => 0, nativeValue = null) => {
    const node = new laya.Sprite(); node.name = name; node.size(69, 38); node.pos(index * tabStep, 0); node.mouseEnabled = true; categoryNav.addChild(node);
    const label = textNode(laya, title, 4, 6, 61, 31, ink.muted, title.length === 1 ? 23 : 18);
    label.font = 'KaiTi'; label.bold = true; label.strokeColor = ink.shadow; node.addChild(label);
    const mark = new laya.Sprite(); mark.mouseEnabled = false; node.addChild(mark);
    const number = textNode(laya, '', 54, 0, 13, 13, '#ffedc6', 8); node.addChild(number);
    const item = { node, label, mark, number, mode, selected, count, nativeValue, hover: false }; tabs.push(item);
    node.on('click', root, event => {
      event?.stopPropagation?.();
      if (stage) stage.focus = node;
      closeMenus(); selectUpcomingTab(state, item === upcomingTab); action?.(); changed();
    });
    node.on('mouseover', root, () => { item.hover = true; paint(); }); node.on('mouseout', root, () => { item.hover = false; paint(); });
    return item;
  };
  tab('skin-quality-new', '新品', 0, null, () => { owner.tabGroup.SelectedValue = owner.NEW_TYPE_VALUE; }, () => owner.tabGroup.SelectedValue === owner.NEW_TYPE_VALUE,
    () => read(() => owner.gsm.SkinNewRedNode) ? -1 : 0, owner.NEW_TYPE_VALUE);
  for (const [i, title, value] of [[1, '魏', 1], [2, '蜀', 2], [3, '吴', 3], [4, '群', 4]]) {
    tab(`skin-country-${value}`, title, i, 'country', () => { owner.tabGroup.SelectedValue = value; }, () => owner.tabGroup.SelectedValue === value,
      () => read(() => owner.gsm.GetNewSkinNumInCountry(value)) || 0, value);
  }
  QUALITY_NAMES.forEach((title, i) => {
    tab(`skin-quality-${i}`, title, i + 1, 'quality', () => { state.quality = i; owner.tabGroup.SelectedValue = state.lastCountry; },
      () => owner.tabGroup.SelectedValue !== owner.NEW_TYPE_VALUE && state.quality === i);
  });
  // Use the same category control and game textures as the neighbouring tabs.
  // The game has no country/rarity ID for this page. Leave its selection alone.
  const upcomingTab = tab('skin-upcoming', '预告', 0, null, null, () => state.upcoming);
  const search = owner.searchView, magnifier = nativeSearchButton(search);
  function closeSearch() {
    if (!state.searchOpen) return;
    if (search.searchInput?.focus) search.searchInput.focus = false;
    state.searchOpen = search.visible = false;
  }
  const searchBtn = button('skin-search', '', 686, 11, 29, () => {
    closeMenus();
    if (state.searchOpen) {
      closeSearch();
      search.event?.(search.constructor.SEARCH || 'search');
    } else {
      state.searchOpen = search.visible = true;
      if (search.searchInput) search.searchInput.focus = true;
    }
  }, () => state.searchOpen || Boolean(state.query));
  // The native click handler already dispatched SEARCH. Collapse without
  // clearing its results. Enter and incremental input leave the editor open.
  function submitted() { closeSearch(); paint(); }
  magnifier?.on('click', root, submitted);
  const searchIcon = new laya.Sprite(); searchIcon.mouseEnabled = false; searchBtn.addChild(searchIcon);
  const readBtn = button('skin-read-all', '一键已读', 440, 11, 90, () => { if (readBtn.visible) markAllRead?.(); });
  const upcomingHint = caption('未排期仅供参考 · 点击查看原画', 440, 11, 242, 27, 'accent', 12);
  upcomingHint.name = 'sgs-skin-upcoming-hint';
  root.addChild(upcomingHint);

  // Bottom Row 1: 3-way ownership segmented control + unified filter popover + dynamic popover + sort dropdown
  // Starts at x=330 to stay strictly clear of native breakSkinSp (x=30, width=300 -> right edge 330).
  const ownershipCoords = [['all', 'skin-own-all', 330, 46], ['owned', 'skin-owned', 378, 52], ['missing', 'skin-missing', 432, 52]];
  for (const [value, name, x, width] of ownershipCoords) {
    const label = OWNERSHIP_OPTIONS.find(([key]) => key === value)[1];
    button(name, label, x, 491, width, () => {
      setOwnership(state, value);
      changed();
    }, () => resolveOwnership(state) === value, root, { height: 24, kind: 'segment', fontSize: 11.5 });
  }

  // Unified Advanced Filter Popover (presets + quality + craft + traits)
  const filterHeight = 324;
  const filterMenu = popup(360, 484 - filterHeight, 376, filterHeight);
  const filterTitle = caption('高级筛选', 16, 8, 120, 22, 'accent', 13); filterTitle.align = 'left'; filterMenu.addChild(filterTitle);
  button('skin-filter-reset', '重置全部', 298, 7, 66, () => { doReset(); }, () => !hasFilters(state), filterMenu, { kind: 'tab', height: 23, fontSize: 11 });

  const presetHeading = caption('快捷预设', 16, 36, 100, 18); presetHeading.align = 'left'; filterMenu.addChild(presetHeading);
  const presetNodes = new Map();
  FILTER_PRESETS.forEach((preset, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const node = button(`skin-preset-${preset.id}`, preset.label, 12 + col * 119, 57 + row * 27, 114, () => {
      preset.toggle(state);
      if (preset.id === 'upcoming') {
        owner.searchView.text = '';
        closeMenus();
      }
      changed();
    }, () => preset.isActive(state), filterMenu, { kind: 'option', height: 24, fontSize: 11.5 });
    presetNodes.set(preset.id, node);
  });

  const qualityHeading = caption('品质筛选', 16, 116, 100, 18); qualityHeading.align = 'left'; filterMenu.addChild(qualityHeading);
  const qualityClearBtn = button('skin-quality-filter-clear', '不限', 322, 115, 42, () => {
    state.qualities = []; changed();
  }, () => !state.qualities.length, filterMenu, { kind: 'tab', height: 20, fontSize: 11 });
  const qualityButtons = QUALITY_NAMES.map((title, q) => button(`skin-filter-quality-${q}`, title, 12 + q * 71, 138, 67, () => {
    state.qualities = state.qualities.includes(q) ? state.qualities.filter(v => v !== q) : [...state.qualities, q];
    changed();
  }, () => state.qualities.includes(q), filterMenu, { kind: 'segment', height: 24, fontSize: 11.5 }));
  const qualityModeHint = caption('当前按品质分页浏览，切换势力分类后可多选品质', 16, 140, 344, 20, 'muted', 11);
  qualityModeHint.align = 'left'; filterMenu.addChild(qualityModeHint);

  const craftHeading = caption('朱砂制作', 16, 170, 100, 18); craftHeading.align = 'left'; filterMenu.addChild(craftHeading);
  CRAFT_OPTIONS.forEach(([key, title], i) => {
    button('skin-craft-' + key, title, 12 + i * 119, 191, 114, () => {
      state.craft = key; changed();
    }, () => state.craft === key, filterMenu, { kind: 'segment', height: 24, fontSize: 11.5 });
  });

  const traitHeading = caption('背包与外观特征', 16, 224, 140, 18); traitHeading.align = 'left'; filterMenu.addChild(traitHeading);
  button('skin-trait-clear', '不限', 322, 223, 42, () => {
    for (const [key] of TRAIT_OPTIONS) state[key] = false;
    changed();
  }, () => TRAIT_OPTIONS.every(([key]) => !state[key]), filterMenu, { kind: 'tab', height: 20, fontSize: 11 });
  TRAIT_OPTIONS.forEach(([key, title], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    button(`skin-trait-${key}`, title, 12 + col * 119, 245 + row * 27, 114, () => {
      state[key] = !state[key]; changed();
    }, () => state[key] === true, filterMenu, { kind: 'option', height: 24, fontSize: 11.5 });
  });
  const filterRule = caption('品质组内满足任一项 · 不同条件同时满足', 16, filterHeight - 22, 344, 16, 'muted', 10);
  filterMenu.addChild(filterRule);

  const filterBtn = button('skin-filter', '', 492, 490, 132, () => {
    const next = !filterMenu.visible; closeMenus(); filterMenu.visible = next;
  }, () => panelFilterCount(state) > 0 || filterMenu.visible, root, { kind: 'dropdown', height: 26, fontSize: 11.5 });
  filterMenu.trigger = filterBtn;
  const filterArrow = new laya.Sprite(); filterBtn.addChild(filterArrow);

  // Dynamic 4-group Popover
  const menuHeight = 62 + DYNAMIC_GROUPS.reduce((height, group) => height + 27 + Math.ceil(group.options.length / 2) * 26, 0);
  const dynamicMenu = popup(546, 484 - menuHeight, 286, menuHeight);
  const menuTitle = caption('动态筛选', 16, 7, 130, 22, 'accent', 13); menuTitle.align = 'left'; dynamicMenu.addChild(menuTitle);
  const dynamicBtn = button('skin-dynamic', '', 630, 490, 120, () => {
    const next = !dynamicMenu.visible; closeMenus(); dynamicMenu.visible = next;
  }, () => dynamicFilterCount(state.dynamic) > 0 || dynamicMenu.visible, root, { kind: 'dropdown', height: 26, fontSize: 11.5 });
  dynamicMenu.trigger = dynamicBtn;
  const dynamicArrow = new laya.Sprite(); dynamicBtn.addChild(dynamicArrow);
  button('skin-dynamic-all', '重置', 219, 7, 53, () => { state.dynamic = emptyDynamicFilters(); changed(); }, () => !dynamicFilterCount(state.dynamic), dynamicMenu, { kind: 'tab', height: 23 });
  let menuY = 36;
  for (const group of DYNAMIC_GROUPS) {
    const title = caption(group.title, 16, menuY, 100, 18); title.align = 'left'; dynamicMenu.addChild(title);
    button(`skin-dynamic-clear-${group.id}`, '不限', 228, menuY - 1, 42, () => { state.dynamic[group.id] = []; changed(); }, () => !state.dynamic[group.id].length, dynamicMenu, { kind: 'tab', height: 20 });
    group.options.forEach(([key, label], i) => button(`skin-dynamic-${group.id}-${key}`, label, 9 + i % 2 * 135, menuY + 21 + Math.floor(i / 2) * 26, 130, () => {
      const selected = state.dynamic[group.id];
      state.dynamic[group.id] = selected.includes(key) ? selected.filter(value => value !== key) : [...selected, key]; changed();
    }, () => state.dynamic[group.id].includes(key), dynamicMenu, { kind: 'option', height: 25 }));
    menuY += 27 + Math.ceil(group.options.length / 2) * 26;
  }
  const rule = caption('同组满足任一项 · 不同组同时满足', 16, menuHeight - 26, 254, 18, 'muted', 10); dynamicMenu.addChild(rule);

  // Sort Popover
  const sortHeight = 14 + SORT_OPTIONS.length * 29;
  const sortMenu = popup(698, 484 - sortHeight, 134, sortHeight);
  SORT_OPTIONS.forEach(([key, title], i) => {
    button('skin-sort-' + key, title, 7, 7 + i * 29, 120, () => {
      state.sort = key; closeMenus(); changed();
    }, () => state.sort === key, sortMenu, { kind: 'option', height: 27, fontSize: 11.5 });
  });
  const sortBtn = button('skin-sort', '', 756, 490, 76, () => {
    const next = !sortMenu.visible; closeMenus(); sortMenu.visible = next;
  }, () => state.sort !== 'default' || sortMenu.visible, root, { kind: 'dropdown', height: 26, fontSize: 11.5 });
  sortMenu.trigger = sortBtn;
  const sortArrow = new laya.Sprite(); sortBtn.addChild(sortArrow);

  // Bottom Row 2: summary stats + one-click reset + background-only toggle
  const stats = caption('', 330, 520, 372, 15, 'muted', 10.5); stats.name = 'skin-summary'; stats.align = 'left'; root.addChild(stats);
  const resetBtn = button('skin-reset-all', '重置筛选', 634, 518, 68, () => { closeMenus(); doReset(); }, () => true, root, { height: 21, kind: 'tab', fontSize: 11 });
  const backgroundBtn = button('skin-background-only', '可作为牌局背景', 708, 518, 124, () => {
    state.backgroundOnly = !state.backgroundOnly; changed();
  }, () => state.backgroundOnly, root, { height: 21, kind: 'segment', fontSize: 11 });

  function arrow(node, x, y, open) {
    node.graphics.clear();
    node.graphics.drawLines(x, y, open ? [0, 3, 3, 0, 6, 3] : [0, 0, 3, 3, 6, 0], ink.accent, 1.2);
  }
  let keyboardFocus = false;
  function drawFocus(node, graphics) {
    if (keyboardFocus && stage?.focus === node) {
      graphics.drawRect(1, 1, node.width - 2, node.height - 2, null, ink.accent, 1.5);
    }
  }
  function paint() {
    if (root.destroyed) return;
    paintVersion++;
    chrome.begin();
    const bgInstalled = ctx.backgrounds?.isInstalled?.() === true;
    const filtered = hasFilters(state);
    backgroundBtn.visible = bgInstalled;
    resetBtn.visible = filtered;
    if (bgInstalled) {
      resetBtn.pos(634, 518);
      stats.width = filtered ? 298 : 372;
    } else {
      resetBtn.pos(764, 518);
      stats.width = filtered ? 428 : 502;
    }
    const bgPreset = presetNodes.get('background');
    if (bgPreset) bgPreset.visible = bgInstalled;
    const qualityMode = state.group === 'quality' && !state.upcoming;
    qualityClearBtn.visible = !qualityMode;
    for (const qBtn of qualityButtons) qBtn.visible = !qualityMode;
    qualityModeHint.visible = qualityMode;

    upcomingTab.node.x = (state.group === 'quality' ? QUALITY_NAMES.length + 1 : 5) * tabStep;
    categoryNav.width = upcomingTab.node.x + upcomingTab.node.width;
    readBtn.x = upcomingHint.x = categoryNav.x + categoryNav.width + 6;
    upcomingHint.width = searchBtn.x - upcomingHint.x - 4;
    searchBtn.visible = !state.searchOpen || !nativeSearchButton(search);
    readBtn.visible = !state.upcoming && owner.tabGroup.SelectedValue === owner.NEW_TYPE_VALUE && !state.searchOpen;
    upcomingHint.visible = state.upcoming && !state.searchOpen;
    for (const popup of popups) if (popup.visible) chrome.surface(popup, 'panel');
    for (const item of buttons) {
      if (!item.node.visible || item.node.parent?.visible === false) continue;
      const { node, options } = item, selected = item.selected(), kind = options.kind || 'button';
      const nativeSearch = node === searchBtn && chrome.search(node, item.hover);
      if (node === searchBtn) searchIcon.visible = !nativeSearch;
      if (kind === 'dropdown') {
        const hasNativeArrow = chrome.dropdown(node, selected, item.hover);
        if (node === groupBtn) groupArrow.visible = !hasNativeArrow;
        else if (node === filterBtn) filterArrow.visible = !hasNativeArrow;
        else if (node === dynamicBtn) dynamicArrow.visible = !hasNativeArrow;
        else if (node === sortBtn) sortArrow.visible = !hasNativeArrow;
      } else if (!nativeSearch) chrome.surface(node, kind, selected, item.hover);
      item.label.color = selected ? ink.accent : item.hover ? ink.text : ink.muted;
      const g = item.marker.graphics; g.clear();
      if (selected) {
        if (kind === 'option') g.drawLine(4, 6, 4, item.height - 6, ink.accent, 2);
        else if (kind === 'tab' || kind === 'segment' || node === searchBtn) {
          g.drawLine(6, item.height - 2, item.width - 6, item.height - 2, ink.accent, 1);
        }
      }
      drawFocus(node, g);
    }

    const group = buttons.find(b => b.node === groupBtn);
    group.label.text = `${state.group === 'country' ? '势力' : '品质'}分类`; group.label.width = 89;
    arrow(groupArrow, 92, 12, grouping.visible);

    const pCount = panelFilterCount(state);
    const filterItem = buttons.find(b => b.node === filterBtn);
    filterItem.label.text = state.upcoming && !state.upcomingTab ? '即将上线' : pCount ? `筛选 (${pCount})` : '筛选 · 预设';
    filterItem.label.width = 114;
    arrow(filterArrow, 116, 11, filterMenu.visible);

    const names = DYNAMIC_GROUPS.flatMap(group => group.options.filter(([key]) => state.dynamic[group.id].includes(key)).map(([, label]) => label));
    const dynamicItem = buttons.find(b => b.node === dynamicBtn);
    dynamicItem.label.text = names.length > 1 ? `动态 (${names.length})` : names.length ? names[0] : '全部动态';
    dynamicItem.label.width = 102;
    arrow(dynamicArrow, 104, 11, dynamicMenu.visible);

    const sortEntry = SORT_OPTIONS.find(([key]) => key === state.sort) || SORT_OPTIONS[0];
    const sortItem = buttons.find(b => b.node === sortBtn);
    sortItem.label.text = sortEntry[2];
    sortItem.label.width = 58;
    arrow(sortArrow, 61, 11, sortMenu.visible);

    tabs.forEach(item => {
      item.node.visible = !item.mode || item.mode === state.group;
      if (!item.node.visible) return;
      const active = (!state.upcoming || item === upcomingTab) && item.selected();
      const artwork = chrome.tab(item.node, item.nativeValue, active, item.hover);
      item.label.visible = !artwork;
      item.label.color = active ? ink.accent : item.hover ? ink.text : ink.muted;
      item.label.stroke = 1;
      item.label.y = active || item.hover ? 2 : 6;
      const count = item.count(), g = item.mark.graphics; g.clear(); item.number.visible = count > 0;
      if (count) { g.drawCircle(60, 7, count > 0 ? 7 : 3.5, '#7c2420', ink.accent, 0.8); item.number.text = count > 99 ? '99' : String(count); }
      drawFocus(item.node, g);
    });
  }
  searchIcon.graphics.drawCircle(12, 11, 4, null, ink.accent, 1.3);
  searchIcon.graphics.drawLine(15, 14, 19, 18, ink.accent, 1.6);
  const ownsFocus = () => [root, categoryNav, ...popups].includes(stage?.focus?.parent);
  const outside = event => {
    keyboardFocus = false;
    for (let p = event?.target; p; p = p.parent) if (p === root) { paint(); return; }
    if (ownsFocus()) stage.focus = null;
    closeMenus(); paint();
  };
  function keydown(event) {
    const target = event.composedPath?.()[0] ?? event.target;
    if (event.ctrlKey || event.altKey || event.metaKey || event.repeat
      || target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target?.tagName || '')) return;
    const focused = stage?.focus;
    for (let node = owner; node; node = node.parent) if (!node.visible || node.destroyed) return;
    if (!owner.parent || !ownsFocus()) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      keyboardFocus = true;
      focused.event('click');
    } else if (event.key === 'Escape' && popups.some(p => p.visible)) {
      event.preventDefault(); closeMenus(); paint();
    } else if (event.key === 'Tab') {
      const menu = popups.find(p => p.visible), items = [...tabs, ...buttons].map(item => item.node)
        .filter(node => node.visible && (menu ? node.parent === menu : node.parent === root || node.parent === categoryNav))
        .map(node => ({ node, x: node.x + node.parent.x, y: node.y + node.parent.y }))
        .sort((a, b) => a.y - b.y || a.x - b.x);
      const index = items.findIndex(item => item.node === focused);
      const next = index < 0 ? (event.shiftKey ? items.at(-1) : items[0]) : items[index + (event.shiftKey ? -1 : 1)];
      if (next) { event.preventDefault(); stage.focus = next.node; keyboardFocus = true; }
      else { stage.focus = menu?.trigger ?? null; keyboardFocus = false; }
      paint();
    }
  }
  stage?.on('mousedown', root, outside);
  const offKeys = ctx.scope.listen(ctx.window, 'keydown', keydown);
  const offTheme = ctx.ui?.nativeTheme?.watch?.(() => paint(), { target: root });
  return { root, paint, closeMenus, closeSearch, stats, dispose() {
    if (magnifier && !magnifier.destroyed) magnifier.off('click', root, submitted);
    offTheme?.(); offKeys(); stage?.off('mousedown', root, outside);
    if (ownsFocus()) stage.focus = null;
    root.destroy(true); chrome.dispose();
  } };
}
