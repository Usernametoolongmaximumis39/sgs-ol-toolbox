import { nativeSeat } from '../../core/seat.js';
import { nativeBox } from '../../shared/card-reveals.js';
import { singleRiderShopVisible } from '../../shared/native-shop.js';
import { read } from '../../shared/info-runtime.js';
import { isNativeNodeMounted } from '../../shared/native-tree.js';
import { watchNativeWindowEvents } from '../../shared/window-cache.js';
import { panelFits, panelViewport, reportPanelOverflow } from '../../shared/panel-viewport.js';
import { overlaps, placeDdzStats, placeShanheReport, placeStats, placeStatsMarker, statsToggleOffset, STATS_CARD_WIDTHS } from './stats-model.js';
import { isLightSurface, officerColor } from './officer-style.js';
import { createLampStrip } from './lamps-view.js';
import { createStatsToggle, STATS_TOGGLE_SIZE } from './stats-toggle.js';
import { createReportButton, createWarningStrip, warningStrip, REPORT_HEIGHT, REPORT_WIDTH } from './report-view.js';
import { drawRobotIcon } from './robot-icon.js';

export function displayRect(host, L) {
  if (!host || host.destroyed || host.visible === false || host.parent === null || !host.localToGlobal) return null;
  for (let n = host, i = 0; n && i < 64; n = n.parent, i++) if (n.visible === false || n.destroyed) return null;
  const a = host.localToGlobal(new L.Point(0, 0)), b = host.localToGlobal(new L.Point(host.width, host.height));
  return [a.x, a.y, b.x, b.y].every(Number.isFinite) && b.x > a.x && b.y > a.y
    ? { x: a.x - 5, y: a.y - 5, width: b.x - a.x + 10, height: b.y - a.y + 10 } : null;
}

// The current ranked BP UI lives inside the scene; older variants are windows.
// Return an attached display object, without creating a window or requiring bounds.
function rankedSelection(ctx, L, scene) {
  const visible = node => {
    for (let n = node, i = 0; n && i < 64; n = n.parent, i++) {
      if (n.destroyed || n.visible === false || n._visible === false || n.alpha === 0) return false;
      if (n === L.stage) return true;
    }
    return false;
  };
  if (scene?.selectGeneralView && visible(scene.selectGeneralView)) return scene.selectGeneralView;
  const names = ['SelectNewPaiWeiGeneralWindow', 'PWRandomSelectGeneralWindow', 'PWStandardSelectGenralWindow'];
  const types = names.map(name => { try { return ctx.game.getClass(name); } catch { return null; } });
  const queue = [...(L.stage._children || [])], seen = new Set();
  for (let i = 0; i < queue.length && i < 512; i++) {
    const node = queue[i];
    if (!node || seen.has(node) || !visible(node)) continue;
    seen.add(node);
    if (names.includes(node.name) || names.includes(node.ClassName) || types.some(Type => typeof Type === 'function' && node instanceof Type)) return node;
    if (Array.isArray(node._children)) queue.push(...node._children.slice(0, 512 - queue.length));
  }
  return null;
}

const DDZ_DRAFTS = ['SelectGeneralDdz2023Win', 'SelectGeneralNongMinWindow', 'SelectDiZhuGeneralWindow'];

function ddzSelection(stage, scene) {
  // Look only at existing windows. Bidding, spare generals and unrelated popups
  // must keep covering the cards. The opening animation starts at alpha zero.
  const windows = stage._children?.find(n => n.layerOrder === 4 || n.LayerOrder === 4 || n.name === 'WindowLayer');
  for (let i = (windows?.numChildren ?? 0) - 1; i >= 0; i--) {
    const node = windows.getChildAt(i);
    if (DDZ_DRAFTS.includes(node.name) && isNativeNodeMounted(node, stage, 64, !node.opening)) return node;
  }
  const inline = scene.selectGeneralView;
  return inline?.parent === scene && isNativeNodeMounted(inline, stage, 64, true) ? inline : null;
}

function selectionRects(selection, L) {
  if (!selection) return [];
  const parts = [selection.selectGeneralItem0, selection.selectGeneralItem1, selection.selectGeneralBpItem].filter(Boolean);
  return (parts.length ? parts : [selection]).flatMap(node => {
    if (node.destroyed || node.visible === false || node.alpha === 0) return [];
    const bounds = node.getBounds();
    // getBounds is in parent coordinates, including children of zero-sized containers.
    const parent = node.parent;
    if (!parent || !bounds || bounds.width <= 0 || bounds.height <= 0) return [];
    const a = L.stage.globalToLocal(parent.localToGlobal(new L.Point(bounds.x, bounds.y)));
    const b = L.stage.globalToLocal(parent.localToGlobal(new L.Point(bounds.x + bounds.width, bounds.y + bounds.height)));
    return [{ x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }];
  });
}

function maskOverlap(entry, position, rects, L) {
  const w = position.width, h = position.height;
  const overlaps = rects.map(r => ({ x: Math.max(0, r.x - position.x), y: Math.max(0, r.y - position.y),
    right: Math.min(w, r.x + r.width - position.x), bottom: Math.min(h, r.y + r.height - position.y) }))
    .filter(r => r.right > r.x && r.bottom > r.y);
  const normal = entry.parts[0], faded = entry.parts[1];
  normal.root.mask = overlaps.length ? normal.mask : null;
  faded.root.visible = overlaps.length > 0;
  if (!overlaps.length) return;
  faded.root.mask = faded.mask;
  normal.mask.graphics.clear(); faded.mask.graphics.clear();
  const xs = [...new Set([0, w, ...overlaps.flatMap(r => [r.x, r.right])])].sort((a,b) => a-b);
  const ys = [...new Set([0, h, ...overlaps.flatMap(r => [r.y, r.bottom])])].sort((a,b) => a-b);
  for (let x = 0; x < xs.length - 1; x++) for (let y = 0; y < ys.length - 1; y++) {
    const hit = overlaps.some(r => xs[x] >= r.x && xs[x+1] <= r.right && ys[y] >= r.y && ys[y+1] <= r.bottom);
    (hit ? faded.mask : normal.mask).graphics.drawRect(xs[x], ys[y], xs[x+1]-xs[x], ys[y+1]-ys[y], '#fff');
  }
}

export function portraitRect(ui, L) {
  if (!ui || ui.destroyed || ui.visible === false) return null;
  const avatar = ui.seatAvatar ?? ui.SeatAvatar, clip = avatar?.scrollRect;
  const host = avatar || ui.seatBaseSprite;
  if (!host || host.destroyed || host.parent === null || host.displayedInStage === false || typeof host.localToGlobal !== 'function') return null;
  for (let n = host, i = 0; n && i < 64; n = n.parent, i++) if (n.visible === false || n.destroyed) return null;
  const x = avatar ? clip?.x || 0 : ui.seatX, y = avatar ? clip?.y || 0 : ui.seatY;
  const w = avatar ? clip?.width || avatar.width : ui.ScaledWidth;
  const h = avatar ? clip?.height || avatar.height : ui.ScaledHeight;
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  const a = host.localToGlobal(new L.Point(x, y)), b = host.localToGlobal(new L.Point(x + w, y + h));
  return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
}

function tableBounds(scene, mode, L) {
  const bounds = { left: 0, top: 0, right: L.stage.width, bottom: L.stage.height };
  const host = scene.parent, clip = host.scrollRect;
  if (clip?.width > 0 && clip.height > 0) {
    const a = host.localToGlobal(new L.Point(clip.x, clip.y));
    const b = host.localToGlobal(new L.Point(clip.x + clip.width, clip.y + clip.height));
    bounds.left = Math.max(0, a.x); bounds.top = Math.max(0, a.y);
    bounds.right = Math.min(bounds.right, b.x); bounds.bottom = Math.min(bounds.bottom, b.y);
  }
  const sidebar = mode === 'ddz' && scene.rightView;
  if (sidebar?.parent && sidebar.visible !== false && !sidebar.destroyed && sidebar.displayedInStage !== false && sidebar.localToGlobal) {
    const edge = sidebar.localToGlobal(new L.Point(0, 0)).x;
    if (edge > bounds.left) bounds.right = Math.min(bounds.right, edge);
  }
  return bounds;
}

// The client inserts/removes layers at fixed stage indices. A sibling of
// SceneLayer can end up above a newly opened window, even at zOrder zero.
// Convert stage-space layout and hit areas to the actual parent of the cards.
function sceneTransform(scene, L) {
  if (!scene?.parent || scene.destroyed || scene.displayedInStage === false || !scene.globalToLocal) return null;
  const { width, height } = L.stage;
  const a = scene.globalToLocal(new L.Point(0, 0)), b = scene.globalToLocal(new L.Point(width, height));
  const sx = (b.x - a.x) / width, sy = (b.y - a.y) / height;
  return [a.x, a.y, sx, sy].every(Number.isFinite) && sx > 0 && sy > 0 ? { x: a.x, y: a.y, sx, sy } : null;
}

// Share the table coordinate system and report control, without creating
// stats cards, collapse dots, lamp strips or an extra profile lookup.
export function createShanheReportView(ctx) {
  let layer, button, block, paintStrip, markedName, restoreName, unwatch, nativeColor;
  ctx.ui?.onOriginalScreenshot?.(tx => {
    if (markedName && !markedName.destroyed && markedName.color === ctx.ui.nativeTheme.palette.danger) {
      tx.set(markedName, 'color', nativeColor);
    }
  });
  function clear() {
    restoreName?.(); markedName = restoreName = null;
    unwatch?.(); unwatch = null;
    button?.remove(); button = null;
    block?.remove(); block = paintStrip = null;
    if (layer && !layer.destroyed) layer.destroy(true);
    layer = null;
  }
  ctx.scope.add(clear);
  function update(row, scene, seats) {
    if (!row || ctx.scope.signal.aborted) { clear(); return; }
    const L = ctx.window.Laya ?? ctx.window.laya;
    const transform = L?.stage && L.Point && sceneTransform(scene, L);
    const avatar = transform && portraitRect(row.ui, L);
    if (!avatar || !L.Sprite || !L.Text || !L.Rectangle) { clear(); return; }
    const table = tableBounds(scene, 'shanhe', L), viewport = panelViewport(ctx.window);
    const obstacles = seats.flatMap(ui => [portraitRect(ui, L), displayRect(ui.otherTopManager?.handCardSpr, L),
      displayRect(ui.otherTopManager?.proptip, L), displayRect(ui.otherTopManager?.playerNameBg, L)]).filter(Boolean);
    const strip = warningStrip(row.warning);
    const width = strip ? 184 : REPORT_WIDTH, height = strip ? strip.height + REPORT_HEIGHT + 5 : REPORT_HEIGHT;
    const fits = rect => {
      const box = nativeBox(ctx.window, L.stage, rect.x, rect.y, rect.width, rect.height);
      return !box || panelFits(box, viewport);
    };
    const placement = placeShanheReport(avatar, obstacles, table, width, height, fits);
    const position = placement || (strip && placeShanheReport(avatar, obstacles, table, REPORT_WIDTH, REPORT_HEIGHT, fits));
    if (!layer || layer.destroyed || layer.parent !== scene) {
      clear();
      layer = new L.Sprite();
      layer.name = 'sgs-shanhe-report';
      layer.mouseEnabled = layer.mouseThrough = true;
      scene.addChild(layer);
      paintStrip = createWarningStrip(L, layer);
      button = createReportButton(ctx, L, layer);
      unwatch = ctx.ui.nativeTheme.watch(() => { button.paint(); block?.paint(); });
    }
    const name = row.report.red && row.ui.otherTopManager?.playerNameTxt;
    if (name !== markedName) {
      restoreName?.();
      markedName = name;
      nativeColor = name?.color;
      restoreName = name && !name.destroyed ? ctx.ui.nativeTheme.bind(name, { color: 'danger' }) : null;
    }
    layer.scale(transform.sx, transform.sy);
    layer.pos(transform.x + (position?.x ?? 0) * transform.sx, transform.y + (position?.y ?? 0) * transform.sy);
    paintStrip(placement && strip, 0, width);
    if (placement && strip) {
      button.update(row, 5, strip.height);
      block ??= createReportButton(ctx, L, layer, true);
      block.update(row, width - 5 - REPORT_WIDTH, strip.height);
    } else {
      block?.hide();
      if (position) button.update(row, 0, 0);
      else button.hide();
    }
  }
  return { update, clear };
}

export function createStatsView(ctx, requestUpdate) {
  const entries = new Map(), cardPositions = new Map(), collapsed = new Set(), theme = ctx.ui.nativeTheme;
  const reportOverflow = reportPanelOverflow(ctx);
  const beforeLandlord = new Map();
  let palette = theme.palette, refresh = null, layer = null;
  let sceneIndex = -1, tableTransform = null;
  let landlordSeen = false, landlordLayoutFixed = false, layoutRetryQueued = false;
  function disposeEntry(e) { e.toggle.remove(); e.report?.remove(); e.block?.remove(); e.lamps.remove(); e.root.destroy(true); for (const part of e.parts) part.mask.destroy(true); }
  function removeEntries() {
    for (const e of entries.values()) disposeEntry(e);
    entries.clear();
    if (layer && !layer.destroyed) layer.destroy(true);
    layer = null; sceneIndex = -1; tableTransform = null;
  }
  function clear() {
    bindDraft(null);
    removeEntries(); cardPositions.clear(); collapsed.clear(); beforeLandlord.clear();
    landlordSeen = landlordLayoutFixed = false; refresh = null;
    reportOverflow(false);
  }
  function settleLandlordLayout(rows, seats) {
    if (landlordLayoutFixed) return true;
    landlordSeen ||= seats.some(ui => read(() => nativeSeat(ui).Figure) === 1);
    if (!landlordSeen) {
      if (rows.length) {
        beforeLandlord.clear();
        for (const { id, ui, rect } of rows) beforeLandlord.set(id, { location: ui.DisplayLocation, ...rect });
      }
      return true;
    }
    // The native seat tween moves the avatar before committing its final position.
    if (seats.some(ui => ui.seatMoveTween)) {
      if (requestUpdate && !layoutRetryQueued) {
        layoutRetryQueued = true;
        ctx.scope.timeout(() => { layoutRetryQueued = false; if (refresh) requestUpdate(); }, 80);
      }
      return false;
    }
    const previous = rows.filter(row => beforeLandlord.has(row.id));
    if (previous.length !== beforeLandlord.size) return true;
    const reseated = previous.some(({ id, ui, rect }) => {
      const before = beforeLandlord.get(id);
      const dy = Math.abs(before.y - rect.y);
      if (before.location && ui.DisplayLocation) {
        return before.location !== ui.DisplayLocation && (dy > 4 || Math.abs(before.x - rect.x) > 4);
      }
      return dy > Math.min(before.height, rect.height) / 2;
    });
    if (reseated) cardPositions.clear();
    if (reseated || !previous.length) {
      landlordLayoutFixed = true;
      beforeLandlord.clear();
    }
    return true;
  }
  const refreshLayout = () => refresh?.();
  const bindDraft = watchNativeWindowEvents(ctx.scope, DDZ_DRAFTS, () => ctx.scope.timeout(refreshLayout, 0));
  ctx.scope.add(clear);
  ctx.scope.add(theme.watch(p => { palette = p; refresh?.(); }));
  ctx.scope.listen(ctx.window, 'resize', refreshLayout);
  if (ctx.window.visualViewport?.addEventListener) {
    ctx.scope.listen(ctx.window.visualViewport, 'resize', refreshLayout);
    ctx.scope.listen(ctx.window.visualViewport, 'scroll', refreshLayout);
  }
  const view = { scene: null, clear, update(rows, seats = rows.map(row => row.ui), mode = null) {
    bindDraft(mode === 'ddz' ? read(() => ctx.game.getDispatcher?.()) : null);
    refresh = () => render(rows, seats, mode);
    refresh();
  } };
  function render(rows, seats, mode) {
    const L = ctx.window?.Laya ?? ctx.window?.laya, stage = L?.stage;
    const scene = view.scene;
    const transform = stage && L.Point && sceneTransform(scene, L);
    if (!transform || !L.Sprite || !L.Text || !L.Rectangle || !rows.length || singleRiderShopVisible(ctx.window, ctx.game)) {
      removeEntries(); reportOverflow(false); return;
    }
    const table = tableBounds(scene, mode, L);
    const selection = mode === 'rank' ? rankedSelection(ctx, L, scene) : null;
    if (!layer || layer.destroyed || (sceneIndex < 0 && layer.parent !== scene)) {
      removeEntries();
      layer = new L.Sprite();
      layer.name = 'sgs-player-stats-layer';
      layer.mouseEnabled = layer.mouseThrough = true;
      scene.addChild(layer);
    } else if (Math.abs(tableTransform.sx - transform.sx) > 1e-6 || Math.abs(tableTransform.sy - transform.sy) > 1e-6) {
      // A native zoom moves every seat. Ordinary popups and viewport clipping
      // leave this transform unchanged and must not disturb pinned cards.
      cardPositions.clear();
    }
    tableTransform = transform;
    const draft = mode === 'ddz' ? ddzSelection(stage, scene) : null;
    const host = draft?.parent;
    const draftTransform = host && sceneTransform(host, L);
    if (draftTransform) {
      // Use the slot directly after the draft, below all later windows. Do not
      // inherit the draft's own animation or drag offset, or rebuild the lamps.
      if (sceneIndex < 0) sceneIndex = scene.getChildIndex(layer);
      const index = host.getChildIndex(draft), current = host.getChildIndex(layer);
      if (current < 0) host.addChildAt(layer, index + 1);
      else if (current !== index + 1) host.setChildIndex(layer, current < index ? index : index + 1);
    } else if (sceneIndex >= 0) {
      if (layer.parent !== scene) scene.addChildAt(layer, Math.min(sceneIndex, scene.numChildren));
      else scene.setChildIndex(layer, Math.min(sceneIndex, scene.numChildren - 1));
      sceneIndex = -1;
    }
    const parentTransform = draftTransform || transform;
    layer.pos(parentTransform.x, parentTransform.y);
    layer.scale(parentTransform.sx, parentTransform.sy);
    // In-scene BP has an opaque table background. Retain its partial masks
    // without ever lifting the cards into the separate native window layer.
    if (selection?.parent === scene && scene.getChildIndex(selection) > scene.getChildIndex(layer)) {
      scene.setChildIndex(layer, scene.getChildIndex(selection));
    }
    const occluders = selectionRects(selection, L);
    const mapped = rows.flatMap(row => {
      const rect = portraitRect(row.ui, L);
      if (!rect) return [];
      const strip = warningStrip(row.warning);
      // Tighten only the vertical gaps when three lines of reasons share the
      // top DDZ seats with both role win rates and the hand strip below.
      const base = row.roles ? (strip?.lines.length >= 3 ? 96 : 110) : 86;
      const height = base + (strip?.height ?? 0) + (row.lamps ? 94 : 0);
      return [{ ...row, id: row.id ?? row.ui, rect, height, base, strip, layoutHeight: row.reserveLamps && !row.lamps ? height + 94 : height }];
    });
    if (mode === 'ddz' && !settleLandlordLayout(mapped, seats)) return;
    // Opening replies can arrive after the first layout. Re-place the table
    // once on a change in warning height, keeping each player's fold state.
    if (mapped.some(row => {
      const fixed = cardPositions.get(row.id);
      return fixed && (fixed.warningHeight !== (row.strip?.height ?? 0) || row.strip && row.height > fixed.height);
    })) cardPositions.clear();
    const portraits = seats.map(ui => ({ ui, rect: portraitRect(ui, L) })).filter(row => row.rect);
    const obstacles = portraits.flatMap(({ rect: r }) => [r,
      // Reserve the entire strip below each portrait for teammate/public hands.
      { x: r.x - 180, y: r.y + r.height - 2, width: r.width + 360, height: 110 }]);
    for (const { ui } of portraits) for (const node of [ui.otherTopManager?.handCardSpr, ui.otherTopManager?.proptip]) {
      const r = displayRect(node, L); if (r) obstacles.push(r);
    }
    // Reserve each placement while its seat layout is active, including while collapsed.
    const cards = new Map();
    for (const row of mapped) {
      const fixed = cardPositions.get(row.id);
      if (fixed) cards.set(row.id, { ...fixed, height: Math.max(row.height, Math.min(row.layoutHeight, fixed.height)) });
    }
    const viewport = panelViewport(ctx.window);
    const fitsViewport = position => {
      if (!panelFits({ left: position.x, top: position.y, right: position.x + position.width, bottom: position.y + position.height }, table)) return false;
      const box = nativeBox(ctx.window, stage, position.x, position.y, position.width, position.height);
      return !box || panelFits(box, viewport);
    };
    const size = STATS_TOGGLE_SIZE, markers = new Map(), markerObstacles = [...obstacles, ...occluders];
    function findMarker(row) {
      const otherCards = [...cards].filter(([id]) => id !== row.id).map(([, card]) => card);
      return placeStatsMarker(row.rect, [...markerObstacles, ...otherCards, ...markers.values()], table, size, cards.get(row.id)?.side, fitsViewport);
    }
    // Pin the dots to their own seats before larger cards claim free space.
    for (const row of mapped) {
      if (!collapsed.has(row.id)) continue;
      const marker = findMarker(row);
      if (marker) markers.set(row.id, marker);
    }
    const cardObstacles = [...obstacles, ...cards.values(), ...markers.values()];
    for (const row of mapped) {
      if (cards.has(row.id)) continue;
      const marker = markers.get(row.id);
      const placementObstacles = marker ? cardObstacles.filter(rect => rect !== marker) : cardObstacles;
      let card;
      if (mode === 'ddz') {
        card = placeDdzStats(row.rect, placementObstacles, table, row.layoutHeight, Boolean(row.strip));
        if (!card && row.layoutHeight > row.height) card = placeDdzStats(row.rect, placementObstacles, table, row.height, Boolean(row.strip));
      } else {
        for (const width of STATS_CARD_WIDTHS) {
          card = placeStats(row.rect, placementObstacles, table, width, row.height, Boolean(row.strip));
          if (card) break;
        }
      }
      if (!card) continue;
      // Remember the original side through small portrait motion and zoom.
      card.side = card.x >= row.rect.x + row.rect.width ? 'right' : card.x + card.width <= row.rect.x ? 'left' : 'above';
      card.warningHeight = row.strip?.height ?? 0;
      cardPositions.set(row.id, card);
      cards.set(row.id, card);
      cardObstacles.push(card);
      if (marker) {
        // A reseated player may already be collapsed before the new side is known.
        markers.delete(row.id);
        const aligned = findMarker(row) || marker;
        markers.set(row.id, aligned);
        cardObstacles[cardObstacles.indexOf(marker)] = aligned;
      }
    }
    const active = new Set();
    let overflow = false;
    for (const row of mapped) {
      const { id, height } = row, compact = collapsed.has(id);
      const card = cards.has(id) ? { ...cards.get(id), height } : null;
      const position = compact ? markers.get(id) : card;
      let entry = entries.get(row.ui);
      if (!position || !fitsViewport(position)) {
        overflow = true;
        if (entry?.id === id && !entry.root.destroyed) {
          active.add(row.ui);
          entry.root.visible = false;
          entry.toggle.hide();
          entry.report?.hide();
          entry.block?.hide();
          entry.lamps.remove();
        }
        continue;
      }
      active.add(row.ui);
      const toggle = compact ? { x: 0, y: 0 } : statsToggleOffset(card, size);
      const corner = { x: position.x + toggle.x, y: position.y + toggle.y, width: size, height: size };
      const canCollapse = !compact && !occluders.some(r => overlaps(corner, r)) && findMarker(row);
      if (!entry || entry.root.destroyed || entry.id !== id) {
        if (entry) disposeEntry(entry);
        const wrapper = new L.Sprite(); wrapper.name = 'sgs-player-stats'; wrapper.mouseEnabled = true; wrapper.mouseThrough = true;
        const makePart = alpha => {
        const root = new L.Sprite(); root.name = 'sgs-player-stats-content'; root.mouseEnabled = false; root.alpha = alpha;
        const background = new L.Sprite(); background.name = 'sgs-player-stats-background'; background.alpha = .76;
        background.mouseEnabled = false; root.addChild(background);
        const lines = Array.from({ length: 4 }, (_, i) => {
          const t = new L.Text(); t.font = 'Microsoft YaHei'; t.fontSize = 12; t.height = 23;
          t.pos(12, [9, 35, 61, 85][i]); root.addChild(t); return t;
        });
        const blacklist = new L.Text();
        blacklist.name = 'sgs-player-blacklisted'; blacklist.font = 'Microsoft YaHei';
        blacklist.fontSize = 12; blacklist.bold = true; blacklist.wordWrap = false; blacklist.mouseEnabled = false;
        root.addChild(blacklist);
        const badge = new L.Sprite(); root.addChild(badge);
        const badgeText = new L.Text(); badgeText.width = 85; badgeText.height = 18; badge.addChild(badgeText);
        const mask = new L.Sprite(); wrapper.addChild(root);
        return { root, background, lines, blacklist, badge, badgeText, mask, paintStrip: createWarningStrip(L, root) };
        };
        entry = { id, root: wrapper, parts: [makePart(1), makePart(.5)], lamps: createLampStrip(ctx),
          toggle: createStatsToggle(ctx, L, wrapper, () => {
            if (collapsed.has(id)) collapsed.delete(id); else collapsed.add(id);
            refresh?.();
          }) };
        layer.addChild(wrapper); entries.set(row.ui, entry);
      }
      entry.root.visible = true;
      entry.root.pos(position.x, position.y); entry.root.size(position.width, position.height);
      const blacklistText = row.blocked ? '游戏黑名单 · ' + row.blocked : '';
      const title = blacklistText ? row.name + '（' + blacklistText + '）' : row.name;
      entry.toggle.update(toggle,
        { name: title, blocked: Boolean(row.blocked), compact, visible: compact || Boolean(canCollapse), canExpand: Boolean(card && (!compact || fitsViewport(card))),
          tipRight: position.x >= row.rect.x + row.rect.width, colors: palette, strip: row.strip });
      entry.parts[0].root.visible = !compact;
      if (compact) {
        entry.parts[1].root.visible = false;
        entry.report?.hide();
        entry.block?.hide();
        entry.lamps.remove();
        continue;
      }
      const reportX = position.width - REPORT_WIDTH - 9, reportY = row.base - REPORT_HEIGHT - 5;
      const unobstructed = y => !occluders.some(rect => overlaps(rect, {
        x: position.x + reportX, y: position.y + y, width: REPORT_WIDTH, height: REPORT_HEIGHT,
      }));
      const showReport = row.report && unobstructed(reportY);
      if (row.warning?.block && unobstructed(row.base + 3)) {
        entry.block ??= createReportButton(ctx, L, entry.root, true);
        entry.block.update(row, reportX, row.base + 3);
      } else if (!row.warning?.block && entry.block) {
        entry.block.remove();
        entry.block = null;
      } else entry.block?.hide();
      if (showReport) {
        entry.report ??= createReportButton(ctx, L, entry.root);
        entry.report.update(row, reportX, reportY);
      } else if (!row.report && entry.report) {
        entry.report.remove();
        entry.report = null;
      } else entry.report?.hide();
      entry.lamps.update(row.lamps, { ...position, height, label: row.name }, L, entry.root);
      maskOverlap(entry, position, occluders, L);
      const leading = toggle.x < size ? size : 0;
      const badgeX = position.width - size - 91 + leading;
      // Fit the private mark under the name without moving cards, public
      // warnings, report hit areas or the lamp strip when membership changes.
      const lineY = row.blocked
        ? (row.base === 96 ? [6, 38, 53, 74] : row.roles ? [6, 42, 61, 85] : [6, 40, 62, 85])
        : (row.base === 96 ? [8, 30, 51, 71] : [9, 35, 61, 85]);
      for (const e of entry.parts) {
      const { root, lines, badge, blacklist } = e, p = palette;
      e.paintStrip(row.strip, row.base, position.width);
      root.size(position.width, height);
      e.background.size(position.width, height); theme.surface(e.background, { kind: 'panel' });
      lines[0].text = row.name; lines[0].bold = true; lines[0].color = p.text;
      lines[1].text = row.second; lines[2].text = row.roles || row.third; lines[3].text = row.roles ? row.third : ''; lines[3].visible = Boolean(row.roles);
      for (const [i, line] of lines.entries()) {
        line.y = lineY[i];
        const fitDdz = row.roles && (i === 1 || i === 2);
        line.x = fitDdz && position.width === 208 ? 8 : 12;
        line.width = position.width - line.x * 2; line.fontSize = 12; line.wordWrap = false;
        // Laya truncates hidden text before reporting textWidth. Measure both DDZ lines in full.
        line.overflow = fitDdz ? 'visible' : 'hidden';
      }
      if (showReport) lines[row.roles ? 3 : 2].width = reportX - 16;
      lines[0].fontSize = 14; lines[1].fontSize = row.second.length > 22 ? 12 : 14;
      lines[1].bold = true;
      if (row.roles) for (const line of [lines[1], lines[2]]) {
        while (line.textWidth > line.width && line.fontSize > 10) line.fontSize--;
      }
      lines[0].x = 12 + leading;
      lines[0].width = badgeX - lines[0].x - 8;
      while (lines[0].textWidth > lines[0].width && lines[0].text.length > 2) lines[0].text = lines[0].text.replace(/…$/, '').slice(0, -1) + '…';
      root.ToolTip = title;
      blacklist.visible = Boolean(row.blocked);
      blacklist.text = blacklistText;
      blacklist.color = isLightSurface(p.surface) ? '#9b2825' : p.danger;
      blacklist.pos(lines[0].x, 24);
      blacklist.width = position.width - 24 - size;
      lines[1].color = p.text; lines[2].color = row.roles ? p.text : row.streakState === 'win' ? p.accent : row.streakState === 'loss' ? p.danger : p.muted;
      lines[3].color = row.streakState === 'win' ? p.accent : row.streakState === 'loss' ? p.danger : p.muted;
      badge.graphics.clear();
      badge.pos(badgeX, row.blocked ? 4 : 10); e.badgeText.visible = !row.robot;
      if (row.robot) {
        drawRobotIcon(badge.graphics, p.accent);
      } else {
        const native = row.ui.otherTopManager, texture = native?.officerIcon?.texture;
        if (texture) badge.graphics.drawTexture(texture, 0, -1, 23, 20);
        const label = e.badgeText; label.text = native?.officerText?.text || '官阶未知';
        label.font = native?.officerText?.font || 'Microsoft YaHei'; label.fontSize = 12; label.bold = true;
        label.color = officerColor(label.text, p.surface, p.muted); label.pos(texture ? 27 : 0, 1);
        label.width = texture ? 56 : 83; label.wordWrap = false; label.overflow = 'hidden';
      }
      }
    }
    for (const [ui, e] of entries) if (!active.has(ui)) { disposeEntry(e); entries.delete(ui); }
    reportOverflow(overflow);
  }
  return view;
}
