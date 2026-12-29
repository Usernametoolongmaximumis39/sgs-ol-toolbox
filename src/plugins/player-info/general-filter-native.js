import { ResourceScope } from '../../core/resources.js';
import {
  DUAL_KINGDOM, PREFIXES, SKILL_TAGS, SORT_MODES,
  createDefaultFilterState, normalizeFilterState,
} from './general-filter-model.js';

const BASE_W = 435;
const BASE_H = 312;
const EXT_W = 492;
const EXT_H = 470;
const ROW_BG_W = 470;
const ROW_H = 36;

function drawPill(node, width, height, { selected, hover, accent = '#e8c474', textColor = '#d9cb98' } = {}) {
  const g = node.graphics;
  g.clear();
  const fill = selected ? '#3f321e' : hover ? '#332c22' : '#24201a';
  const border = selected ? accent : hover ? '#8a744e' : '#584b36';
  g.drawRect(0, 0, width, height, fill, border, 1);
  if (selected) {
    g.drawRect(1, 3, 2, height - 6, accent);
  }
  if (node._labelNode) {
    node._labelNode.color = selected ? '#ffe7ad' : hover ? '#f3e1b7' : textColor;
  }
}

function createLayaPill(laya, parent, { name, text, x, y, width, height = 22, selected = false, onClick }) {
  const node = new laya.Sprite();
  node.name = name;
  node.size(width, height);
  node.pos(x, y);
  node.mouseEnabled = true;

  const label = new laya.Text();
  label.text = text;
  label.font = 'SimSun';
  label.fontSize = 12;
  label.width = width;
  label.height = height;
  label.align = 'center';
  label.valign = 'middle';
  label.stroke = 1;
  label.strokeColor = '#000000';
  label.mouseEnabled = false;
  node.addChild(label);
  node._labelNode = label;

  let isSelected = Boolean(selected);
  let hover = false;
  const paint = () => drawPill(node, width, height, { selected: isSelected, hover });
  paint();

  node.on('click', node, () => onClick?.());
  node.on('mouseover', node, () => { hover = true; paint(); });
  node.on('mouseout', node, () => { hover = false; paint(); });

  parent.addChild(node);
  return {
    node,
    setSelected(next) { isSelected = Boolean(next); paint(); },
    setLabel(next) { label.text = next; },
    isSelected: () => isSelected,
  };
}

function createRowBox(laya, parent, title, y, height = ROW_H) {
  const box = new laya.Sprite();
  box.name = 'toolbox-filter-row-' + title;
  box.pos(11, y);
  box.size(ROW_BG_W, height);
  box.graphics.drawRect(0, 0, ROW_BG_W, height, '#1e1a15', '#4c3f2c', 1);
  box.graphics.drawLine(56, 6, 56, height - 6, '#3f3424', 1);

  const label = new laya.Text();
  label.text = title;
  label.font = 'SimSun';
  label.fontSize = 12;
  label.color = '#AA8253';
  label.stroke = 1;
  label.strokeColor = '#000000';
  label.width = 48;
  label.height = height;
  label.align = 'center';
  label.valign = 'middle';
  label.pos(4, 0);
  label.mouseEnabled = false;
  box.addChild(label);
  parent.addChild(box);
  return box;
}

function collectNativeContentNodes(popup, host) {
  // In SGSOL's custom j_ container, addDrawChild() stores z_/pkt in
  // host.textureList and UU checkboxes in host.drawContaniers instead of
  // host._children. Collect all three (plus known named refs) deduplicated.
  const seen = new Set();
  const push = node => {
    if (!node || node.destroyed || seen.has(node)) return;
    if (typeof node.name === 'string' && node.name.startsWith('toolbox-')) return;
    seen.add(node);
  };
  for (const list of [host._children, host.textureList, host.drawContaniers]) {
    if (Array.isArray(list)) for (const node of list) push(node);
  }
  for (const key of ['womenBtn', 'manBtn', 'hasBtn', 'notHasBtn', 'rankBtn', 'recentBtn']) {
    push(popup[key]);
  }
  return [...seen];
}

function resizeNode(node, width, height) {
  if (typeof node.size === 'function') node.size(width, height);
  else {
    node.width = width;
    if (height != null) node.height = height;
  }
  node.invalidateUpdate?.();
}

function hasDualKingdomCandidate(rows) {
  return Array.isArray(rows) && rows.some(g => Number(g?.SecondCountry ?? 0) > 0);
}

function hasQifuCandidate(rows) {
  return Array.isArray(rows) && rows.some(g => Number(g?.Quality ?? g?.quality) === 5);
}

/**
 * In-place Laya extension of the native `GeneralFilterWin`.
 * Covers all native children across `_children`, `textureList`, and `drawContaniers`
 * so native row cards widen cleanly and ALL native bottom controls shift below
 * the inserted rows with zero overlap, restoring 100% on undisplay/disposal.
 */
export function createNativeGeneralFilterExtension(ctx, view, scope, {
  getState,
  getPrefs,
  onCommit,
  onReset,
  onPrefsChange,
}) {
  let current = null;
  let mounted = null;
  scope.add(() => mounted?.dispose());

  function sync(popup, candidates = []) {
    const laya = ctx.window?.Laya ?? ctx.window?.laya;
    const host = popup?.contentSprite;
    const listeners = popup && ctx.game.getDispatcher?.()?._events?.GENERAL_FILTERWIN_CLOSE;
    const confirm = (Array.isArray(listeners) ? listeners : [listeners]).find(h =>
      h?.caller === view && h.method === view.onRefreshFilterGeneral && typeof h.runWith === 'function');
    const resetListeners = popup && ctx.game.getDispatcher?.()?._events?.GENERAL_FILTERWIN_RESET;
    const resetHandler = (Array.isArray(resetListeners) ? resetListeners : [resetListeners]).find(h =>
      h?.caller === view && h.method === view.onResetFilterGeneral && typeof h.run === 'function');

    const active = Boolean(
      laya?.Sprite && laya?.Text &&
      popup?.parent && !popup.destroyed && host &&
      view.visible !== false && view.secondFilterFlag !== 11 && !view.starLvl &&
      (confirm || !listeners && typeof popup.onConfirmBtnClick === 'function')
    );

    if (current && (!active || current !== popup)) {
      mounted?.dispose();
    }
    if (!active || current) return;

    const child = mounted = new ResourceScope();
    current = popup;

    // --- 1. Snapshot ALL native geometry for 100% lossless restore ---
    const saved = {
      width: popup.width,
      height: popup.height,
      x: popup.x,
      y: popup.y,
      bgSprite: popup.bgSprite ? [popup.bgSprite.width, popup.bgSprite.height] : null,
      windowBg: popup.windowBg ? [popup.windowBg.width, popup.windowBg.height] : null,
      windowFrameBg: popup.windowFrameBg ? [popup.windowFrameBg.width, popup.windowFrameBg.height] : null,
      windowTilteBg: popup.windowTilteBg ? [popup.windowTilteBg.x, popup.windowTilteBg.width] : null,
      titleTexX: popup.titleTex ? popup.titleTex.x : null,
      contentSprite: [host.width, host.height],
      closeBtnX: popup.closeBtn ? popup.closeBtn.x : null,
      children: [],
    };
    const nativeNodes = collectNativeContentNodes(popup, host);
    for (const node of nativeNodes) {
      saved.children.push([node, Number(node.x) || 0, Number(node.y) || 0, Number(node.width) || 0, Number(node.height) || 0]);
    }

    // --- 2. Expand native GeneralFilterWin in-place ---
    const origW = Number(popup.width) || BASE_W;
    const origH = Number(popup.height) || BASE_H;
    const dx = Math.max(0, EXT_W - origW);
    const dy = Math.max(0, EXT_H - origH);
    const nextW = origW + dx;
    const nextH = origH + dy;
    const centerShiftX = Math.round(dx / 2);

    popup.width = nextW;
    popup.height = nextH;
    if (popup.bgSprite) resizeNode(popup.bgSprite, nextW, nextH);
    if (popup.windowBg) resizeNode(popup.windowBg, nextW, nextH);
    if (popup.windowFrameBg) resizeNode(popup.windowFrameBg, nextW, nextH);
    if (popup.windowTilteBg) {
      popup.windowTilteBg.width = nextW;
      popup.windowTilteBg.x = (nextW - popup.windowTilteBg.width) >> 1;
      popup.windowTilteBg.invalidateUpdate?.();
    }
    if (typeof popup.layoutTitleTex === 'function') popup.layoutTitleTex();
    else if (popup.titleTex && saved.titleTexX != null) popup.titleTex.x = saved.titleTexX + centerShiftX;
    host.size?.(nextW, nextH);
    if (popup.closeBtn && saved.closeBtnX != null) popup.closeBtn.x = saved.closeBtnX + dx;
    if (laya.stage?.height && dy > 0) popup.y = Math.max(8, Math.round(saved.y - dy / 2));
    if (laya.stage?.width && dx > 0) popup.x = Math.max(8, Math.round(saved.x - dx / 2));

    // Widen the 3 native row cards (CreateCommonBg at y=39/103/167, w=412) and
    // shift ALL native bottom controls (y >= 220) down by dy & centered by dx/2.
    for (const [node, ox, oy, ow, oh] of saved.children) {
      if (node.destroyed) continue;
      if (oy >= 35 && oy <= 180 && ow >= 380 && ow <= 425) {
        resizeNode(node, ROW_BG_W, oh);
      } else if (oy >= 220) {
        node.y = oy + dy;
        if (centerShiftX > 0) node.x = ox + centerShiftX;
        node.invalidateUpdate?.();
      }
    }
    host.invalidateSort?.();
    popup.bgSprite?.invalidateSort?.();

    // --- 3. Draft state initialized from current enhanced filter ---
    const draft = normalizeFilterState(getState?.() || createDefaultFilterState());
    const prefs = { keepOnTabSwitch: true, ...(getPrefs?.() || {}) };

    const overlay = new laya.Sprite();
    overlay.name = 'toolbox-general-filter-native';
    overlay.mouseEnabled = true;
    overlay.mouseThrough = true;
    host.addChild(overlay);

    const allRows = Array.isArray(popup.gInfoListAll) ? popup.gInfoListAll.concat(candidates) : candidates;
    const rowRightLimit = 11 + ROW_BG_W - 8; // 473 (8px clean inner margin inside row box)

    // 3a. Extend native 势力 row (y=39..99, box x=11..481) with 神 (and 双 when present)
    const countryRadios = Array.isArray(popup.countryRadio) ? popup.countryRadio : [];
    const countryY = countryRadios[0]?.y ?? 58;
    const toggleDraftArray = (key, value, pill) => {
      const list = draft[key];
      const next = list.includes(value) ? list.filter(v => v !== value) : [...list, value];
      draft[key] = next;
      pill.setSelected(next.includes(value));
    };
    const showDual = hasDualKingdomCandidate(allRows) || draft.kingdoms.includes(DUAL_KINGDOM);
    const shenX = showDual ? rowRightLimit - 66 : rowRightLimit - 34; // 407 or 439
    const shenPill = createLayaPill(laya, overlay, {
      name: 'toolbox-gf-kingdom-5',
      text: '神',
      x: shenX,
      y: countryY - 1,
      width: 34,
      height: 22,
      selected: draft.kingdoms.includes(5),
      onClick: () => toggleDraftArray('kingdoms', 5, shenPill),
    });

    if (showDual) {
      const dualPill = createLayaPill(laya, overlay, {
        name: 'toolbox-gf-kingdom-dual',
        text: '双',
        x: rowRightLimit - 28, // 445..473
        y: countryY - 1,
        width: 28,
        height: 22,
        selected: draft.kingdoms.includes(DUAL_KINGDOM),
        onClick: () => toggleDraftArray('kingdoms', DUAL_KINGDOM, dualPill),
      });
    }

    // 3b. Extend native 品质 row (y=167..227, box x=11..481) with 祈福 when present
    const qualityRadios = Array.isArray(popup.qualityRadio) ? popup.qualityRadio : [];
    if (hasQifuCandidate(allRows) || draft.qualities.includes(5)) {
      const qualityY = qualityRadios[0]?.y ?? 186;
      const qifuPill = createLayaPill(laya, overlay, {
        name: 'toolbox-gf-quality-5',
        text: '祈福',
        x: rowRightLimit - 44, // 429..473
        y: qualityY - 1,
        width: 44,
        height: 22,
        selected: draft.qualities.includes(5),
        onClick: () => toggleDraftArray('qualities', 5, qifuPill),
      });
    }

    // 3c. Row 3 (y=231..267): 前缀系列 (神 界 谋 SP 族 闪 魔)
    createRowBox(laya, overlay, '系列', 231, ROW_H);
    PREFIXES.forEach((p, idx) => {
      const pill = createLayaPill(laya, overlay, {
        name: 'toolbox-gf-prefix-' + p.id,
        text: p.label,
        x: 74 + idx * 56,
        y: 238,
        width: 50,
        height: 22,
        selected: draft.prefixes.includes(p.id),
        onClick: () => toggleDraftArray('prefixes', p.id, pill),
      });
    });

    // 3d. Row 4 (y=271..307): 定位标签 (进攻 防御 辅助 爆发 控制)
    createRowBox(laya, overlay, '定位', 271, ROW_H);
    SKILL_TAGS.forEach((t, idx) => {
      const pill = createLayaPill(laya, overlay, {
        name: 'toolbox-gf-skill-' + t.bit,
        text: t.label,
        x: 74 + idx * 78,
        y: 278,
        width: 70,
        height: 22,
        selected: draft.skillTags.includes(t.bit),
        onClick: () => toggleDraftArray('skillTags', t.bit, pill),
      });
    });

    // 3e. Row 5 (y=311..347): 排序方式 (默认(将灯) 等阶↓ 品质↓ 官阶分↓ 常用度↓)
    createRowBox(laya, overlay, '排序', 311, ROW_H);
    const sortPills = new Map();
    const shortSortLabels = { default: '默认(将灯)', star: '等阶↓', quality: '品质↓', officer: '官阶分↓', usage: '常用度↓' };
    SORT_MODES.forEach((m, idx) => {
      const pill = createLayaPill(laya, overlay, {
        name: 'toolbox-gf-sort-' + m.id,
        text: shortSortLabels[m.id] || m.label,
        x: 74 + idx * 78,
        y: 318,
        width: 72,
        height: 22,
        selected: draft.sort === m.id,
        onClick: () => {
          draft.sort = m.id;
          for (const [k, item] of sortPills) item.setSelected(k === m.id);
        },
      });
      sortPills.set(m.id, pill);
    });

    // 3f. Row 6 (y=351..387): 快捷状态 (可升阶 周免/体验 即将上线 切页保留)
    createRowBox(laya, overlay, '快捷', 351, ROW_H);
    const originalList = popup.gInfoListAll;
    const savedCounts = Array.isArray(originalList)
      ? {
        lists: [originalList, popup.gInfoListOwn, popup.gInfoListNotOwn],
        labels: [popup.womenBtn, popup.manBtn, popup.hasBtn, popup.notHasBtn].map(node => [node, node?.label]),
      }
      : null;

    function syncUpcomingCounts() {
      if (!Array.isArray(originalList)) return;
      const rows = draft.onlyUpcoming ? candidates : originalList.concat(candidates);
      const owned = typeof popup.searchGeneralInfos === 'function' ? popup.searchGeneralInfos(rows, 2) : [];
      const ids = new Set(owned.map(g => g.Id));
      const female = rows.filter(g => g.Gender === 2).length;
      popup.gInfoListAll = rows;
      popup.gInfoListOwn = owned;
      popup.gInfoListNotOwn = rows.filter(g => !ids.has(g.Id));
      for (const [node, count] of [
        [popup.womenBtn, female],
        [popup.manBtn, rows.length - female],
        [popup.hasBtn, owned.length],
        [popup.notHasBtn, rows.length - owned.length],
      ]) {
        if (node && typeof node.label === 'string') node.label = node.label.replace(/\d+$/, String(count));
      }
      popup.onClickHasBtn?.();
    }

    const upgradablePill = createLayaPill(laya, overlay, {
      name: 'toolbox-gf-upgradable',
      text: '可升阶',
      x: 74,
      y: 358,
      width: 82,
      height: 22,
      selected: draft.notMaxStar,
      onClick: () => {
        draft.notMaxStar = !draft.notMaxStar;
        if (draft.notMaxStar) {
          draft.own = 'forever';
          tempPill.setSelected(false);
        } else if (draft.own === 'forever') {
          draft.own = 'all';
        }
        upgradablePill.setSelected(draft.notMaxStar);
      },
    });
    const tempPill = createLayaPill(laya, overlay, {
      name: 'toolbox-gf-temp',
      text: '周免/体验',
      x: 164,
      y: 358,
      width: 90,
      height: 22,
      selected: draft.own === 'temp',
      onClick: () => {
        draft.own = draft.own === 'temp' ? 'all' : 'temp';
        if (draft.own === 'temp') {
          draft.notMaxStar = false;
          upgradablePill.setSelected(false);
        }
        tempPill.setSelected(draft.own === 'temp');
      },
    });
    const upcomingPill = createLayaPill(laya, overlay, {
      name: 'toolbox-gf-upcoming',
      text: '即将上线',
      x: 262,
      y: 358,
      width: 90,
      height: 22,
      selected: draft.onlyUpcoming,
      onClick: () => {
        draft.onlyUpcoming = !draft.onlyUpcoming;
        if (draft.onlyUpcoming && popup.recentBtn) popup.recentBtn.selected = false;
        upcomingPill.setSelected(draft.onlyUpcoming);
        syncUpcomingCounts();
      },
    });
    const keepPill = createLayaPill(laya, overlay, {
      name: 'toolbox-gf-keep-tab',
      text: '切页保留',
      x: 360,
      y: 358,
      width: 90,
      height: 22,
      selected: prefs.keepOnTabSwitch !== false,
      onClick: () => {
        prefs.keepOnTabSwitch = !prefs.keepOnTabSwitch;
        keepPill.setSelected(prefs.keepOnTabSwitch);
        onPrefsChange?.({ keepOnTabSwitch: prefs.keepOnTabSwitch });
      },
    });

    function onRecentChange() {
      if (popup.recentBtn?.selected && draft.onlyUpcoming) {
        draft.onlyUpcoming = false;
        upcomingPill.setSelected(false);
        syncUpcomingCounts();
      }
    }
    popup.recentBtn?.on?.('change', overlay, onRecentChange);
    child.add(() => popup.recentBtn?.off?.('change', overlay, onRecentChange));

    // --- 4. Hook native confirm & reset ---
    function commitDraft(result) {
      const recentChecked = Boolean(result?.[6]?.[0] ?? popup.recentBtn?.selected);
      draft.onlyRecent = draft.onlyUpcoming ? false : recentChecked;
      onCommit?.(normalizeFilterState(draft));
    }

    if (confirm) {
      child.patch(confirm, 'runWith', original => function (result) {
        if (this.caller === view && this.method === view.onRefreshFilterGeneral) {
          commitDraft(result);
        }
        return original.call(this, result);
      });
    } else if (typeof popup.onConfirmBtnClick === 'function') {
      child.patch(popup, 'onConfirmBtnClick', original => function (...args) {
        commitDraft(null);
        return original.apply(this, args);
      });
    }

    if (resetHandler) {
      child.patch(resetHandler, 'run', original => function (...args) {
        if (this.caller === view && this.method === view.onResetFilterGeneral) {
          onReset?.();
        }
        return original.apply(this, args);
      });
    }

    // --- 5. Full cleanup & 100% lossless native geometry restoration ---
    function close() { child.dispose(); }
    popup.on?.('undisplay', overlay, close);
    child.add(() => {
      current = null;
      popup.off?.('undisplay', overlay, close);
      if (!overlay.destroyed) overlay.destroy(true);
      if (popup.destroyed) return;
      popup.width = saved.width;
      popup.height = saved.height;
      popup.x = saved.x;
      popup.y = saved.y;
      if (popup.bgSprite && saved.bgSprite) resizeNode(popup.bgSprite, ...saved.bgSprite);
      if (popup.windowBg && saved.windowBg) resizeNode(popup.windowBg, ...saved.windowBg);
      if (popup.windowFrameBg && saved.windowFrameBg) resizeNode(popup.windowFrameBg, ...saved.windowFrameBg);
      if (popup.windowTilteBg && saved.windowTilteBg) {
        popup.windowTilteBg.x = saved.windowTilteBg[0];
        popup.windowTilteBg.width = saved.windowTilteBg[1];
        popup.windowTilteBg.invalidateUpdate?.();
      }
      if (typeof popup.layoutTitleTex === 'function') popup.layoutTitleTex();
      else if (popup.titleTex && saved.titleTexX != null) popup.titleTex.x = saved.titleTexX;
      if (!host.destroyed) host.size?.(...saved.contentSprite);
      if (popup.closeBtn && saved.closeBtnX != null) popup.closeBtn.x = saved.closeBtnX;
      for (const [node, ox, oy, ow, oh] of saved.children) {
        if (node.destroyed) continue;
        node.x = ox;
        node.y = oy;
        resizeNode(node, ow, oh);
      }
      host.invalidateSort?.();
      popup.bgSprite?.invalidateSort?.();
      if (savedCounts) {
        [popup.gInfoListAll, popup.gInfoListOwn, popup.gInfoListNotOwn] = savedCounts.lists;
        for (const [node, label] of savedCounts.labels) if (node) node.label = label;
        if (popup.parent) popup.onClickHasBtn?.();
      }
    });

    // Reuse the saved layout for a single draw. Do not invoke the native
    // filter, reset handlers, subscriptions or dismissal logic during capture.
    child.add(ctx.ui?.onOriginalScreenshot?.(tx => {
      if (popup.destroyed || !popup.parent) return;
      function place(node, values) {
        if (!node || node.destroyed) return;
        const changes = Object.entries(values).filter(([key, value]) => value != null && node[key] !== value);
        if (!changes.length) return;
        const refresh = () => {
          if (!node.destroyed && node.invalidateUpdate) { node.invalidateUpdate(); tx.flush?.(node); }
        };
        tx.defer(refresh);
        for (const [key, value] of changes) tx.set(node, key, value);
        refresh();
      }
      place(popup, { x: saved.x, y: saved.y, width: saved.width, height: saved.height });
      for (const key of ['bgSprite', 'windowBg', 'windowFrameBg', 'contentSprite']) {
        if (saved[key]) place(popup[key], { width: saved[key][0], height: saved[key][1] });
      }
      if (saved.windowTilteBg) place(popup.windowTilteBg, { x: saved.windowTilteBg[0], width: saved.windowTilteBg[1] });
      place(popup.titleTex, { x: saved.titleTexX });
      place(popup.closeBtn, { x: saved.closeBtnX });
      for (const [node, x, y, width] of saved.children) {
        if (y >= 35 && y <= 180 && width >= 380 && width <= 425) place(node, { width });
        else if (y >= 220) place(node, { x, y });
      }
      for (const [node, label] of savedCounts?.labels || []) place(node, { label });
    }));
    syncUpcomingCounts();
  }

  return { sync, dispose: () => mounted?.dispose() };
}
