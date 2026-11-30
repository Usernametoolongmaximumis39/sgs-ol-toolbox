import { nativeSeat } from '../../core/seat.js';
import { nativeBox } from '../../shared/card-reveals.js';
import { singleRiderShopVisible } from '../../shared/native-shop.js';
import { read } from '../../shared/info-runtime.js';
import { panelFits, panelViewport, reportPanelOverflow } from '../../shared/panel-viewport.js';
import { overlaps, placeDdzStats, placeStats, placeStatsMarker, STATS_CARD_WIDTHS } from './stats-model.js';
import { officerColor } from './officer-style.js';
import { createLampStrip } from './lamps-view.js';
import { createStatsToggle, STATS_TOGGLE_SIZE } from './stats-toggle.js';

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

function ddzTable(stage, scene, L) {
  const sidebar = scene?.rightView;
  if (!sidebar?.parent || sidebar.visible === false || sidebar.destroyed || sidebar.displayedInStage === false
      || typeof sidebar.localToGlobal !== 'function') return stage;
  const edge = sidebar.localToGlobal(new L.Point(0, 0)).x;
  return edge > 0 && edge < stage.width ? { width: edge, height: stage.height } : stage;
}

export function createStatsView(ctx, requestUpdate) {
  const entries = new Map(), cardPositions = new Map(), collapsed = new Set(), theme = ctx.ui.nativeTheme;
  const reportOverflow = reportPanelOverflow(ctx);
  const beforeLandlord = new Map();
  let palette = theme.palette, refresh = null;
  let landlordSeen = false, landlordLayoutFixed = false, layoutRetryQueued = false;
  function disposeEntry(e) { e.toggle.remove(); e.lamps.remove(); e.root.destroy(true); for (const part of e.parts) part.mask.destroy(true); }
  function removeEntries() { for (const e of entries.values()) disposeEntry(e); entries.clear(); }
  function clear() {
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
  ctx.scope.add(clear);
  ctx.scope.add(theme.watch(p => { palette = p; refresh?.(); }));
  const refreshLayout = () => refresh?.();
  ctx.scope.listen(ctx.window, 'resize', refreshLayout);
  if (ctx.window.visualViewport?.addEventListener) {
    ctx.scope.listen(ctx.window.visualViewport, 'resize', refreshLayout);
    ctx.scope.listen(ctx.window.visualViewport, 'scroll', refreshLayout);
  }
  const view = { scene: null, clear, update(rows, seats = rows.map(row => row.ui), mode = null) {
    refresh = () => render(rows, seats, mode);
    refresh();
  } };
  function render(rows, seats, mode) {
    const L = ctx.window?.Laya ?? ctx.window?.laya, stage = L?.stage;
    if (!stage || !L.Sprite || !L.Text || !L.Point || !L.Rectangle || singleRiderShopVisible(ctx.window, ctx.game)) {
      removeEntries(); reportOverflow(false); return;
    }
    const table = mode === 'ddz' ? ddzTable(stage, view.scene, L) : stage;
    const selection = mode === 'rank' ? rankedSelection(ctx, L, view.scene) : null;
    const occluders = selectionRects(selection, L);
    const mapped = rows.flatMap(row => {
      const rect = portraitRect(row.ui, L);
      if (!rect) return [];
      const height = (row.roles ? 110 : 86) + (row.lamps ? 94 : 0);
      return [{ ...row, id: row.id ?? row.ui, rect, height, layoutHeight: row.reserveLamps && !row.lamps ? height + 94 : height }];
    });
    if (mode === 'ddz' && !settleLandlordLayout(mapped, seats)) return;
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
    const size = STATS_TOGGLE_SIZE, markers = new Map(), markerObstacles = [...obstacles, ...occluders];
    function findMarker(row) {
      const otherCards = [...cards].filter(([id]) => id !== row.id && !collapsed.has(id)).map(([, card]) => card);
      return placeStatsMarker(row.rect, [...markerObstacles, ...otherCards], table, size);
    }
    // Pin the dots to their own seats before larger cards claim free space.
    for (const row of mapped) {
      if (!collapsed.has(row.id)) continue;
      const marker = findMarker(row);
      if (marker) { markers.set(row.id, marker); markerObstacles.push(marker); }
    }
    const cardObstacles = [...obstacles, ...cards.values(), ...markers.values()];
    for (const row of mapped) {
      if (cards.has(row.id)) continue;
      const marker = markers.get(row.id);
      const placementObstacles = marker ? cardObstacles.filter(rect => rect !== marker) : cardObstacles;
      let card;
      if (mode === 'ddz') {
        card = placeDdzStats(row.rect, placementObstacles, table, row.layoutHeight);
        if (!card && row.layoutHeight > row.height) card = placeDdzStats(row.rect, placementObstacles, table, row.height);
      } else {
        for (const width of STATS_CARD_WIDTHS) {
          card = placeStats(row.rect, placementObstacles, stage, width, row.height);
          if (card) break;
        }
      }
      if (!card) continue;
      cardPositions.set(row.id, card);
      cards.set(row.id, card);
      cardObstacles.push(card);
    }
    const active = new Set();
    const viewport = panelViewport(ctx.window);
    const fitsViewport = position => {
      if (!panelFits({ left: position.x, top: position.y, right: position.x + position.width, bottom: position.y + position.height },
        { left: 0, top: 0, right: table.width, bottom: table.height })) return false;
      const box = nativeBox(ctx.window, stage, position.x, position.y, position.width, position.height);
      return !box || panelFits(box, viewport);
    };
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
          entry.lamps.remove();
        }
        continue;
      }
      active.add(row.ui);
      const toggle = compact ? { x: 0, y: 0 } : { x: card.width - size - 2, y: 2 };
      const corner = { x: position.x + toggle.x, y: position.y + toggle.y, width: size, height: size };
      const marker = !compact && !occluders.some(r => overlaps(corner, r)) && findMarker(row);
      const canCollapse = marker && fitsViewport(marker);
      if (!entry || entry.root.destroyed || entry.id !== id) {
        if (entry) disposeEntry(entry);
        const wrapper = new L.Sprite(); wrapper.name = 'sgs-player-stats'; wrapper.mouseEnabled = true; wrapper.mouseThrough = true; wrapper.zOrder = 90;
        const makePart = alpha => {
        const root = new L.Sprite(); root.name = 'sgs-player-stats-content'; root.mouseEnabled = false; root.alpha = alpha;
        const background = new L.Sprite(); background.name = 'sgs-player-stats-background'; background.alpha = .76;
        background.mouseEnabled = false; root.addChild(background);
        const lines = Array.from({ length: 4 }, (_, i) => {
          const t = new L.Text(); t.font = 'Microsoft YaHei'; t.fontSize = 12; t.height = 23;
          t.pos(12, [9, 35, 61, 85][i]); root.addChild(t); return t;
        });
        const badge = new L.Sprite(); root.addChild(badge);
        const badgeText = new L.Text(); badgeText.width = 85; badgeText.height = 18; badge.addChild(badgeText);
        const mask = new L.Sprite(); wrapper.addChild(root);
        return { root, background, lines, badge, badgeText, mask };
        };
        entry = { id, root: wrapper, parts: [makePart(1), makePart(.5)], lamps: createLampStrip(ctx),
          toggle: createStatsToggle(ctx, L, wrapper, () => {
            if (collapsed.has(id)) collapsed.delete(id); else collapsed.add(id);
            refresh?.();
          }) };
        stage.addChild(wrapper); entries.set(row.ui, entry);
      }
      entry.root.visible = true;
      entry.root.pos(position.x, position.y); entry.root.size(position.width, position.height);
      entry.toggle.update(toggle,
        { name: row.name, compact, visible: compact || Boolean(canCollapse), canExpand: Boolean(card && (!compact || fitsViewport(card))), colors: palette });
      entry.parts[0].root.visible = !compact;
      if (compact) {
        entry.parts[1].root.visible = false;
        entry.lamps.remove();
        continue;
      }
      entry.lamps.update(row.lamps, { ...position, height, label: row.name }, L, entry.root);
      maskOverlap(entry, position, occluders, L);
      const badgeX = position.width - size - 91;
      for (const e of entry.parts) {
      const { root, lines, badge } = e, p = palette;
      root.size(position.width, height);
      e.background.size(position.width, height); theme.surface(e.background, { kind: 'panel' });
      lines[0].text = row.name; lines[0].bold = true; lines[0].color = p.text;
      lines[1].text = row.second; lines[2].text = row.roles || row.third; lines[3].text = row.roles ? row.third : ''; lines[3].visible = Boolean(row.roles);
      for (const line of lines) { line.width = position.width - 24; line.fontSize = 12; line.wordWrap = false; line.overflow = 'hidden'; }
      lines[0].fontSize = 14; lines[1].fontSize = row.second.length > 22 ? 12 : 14;
      lines[1].bold = true;
      if (row.roles) while (lines[2].textWidth > lines[2].width && lines[2].fontSize > 10) lines[2].fontSize--;
      lines[0].width = badgeX - 20;
      while (lines[0].textWidth > lines[0].width && lines[0].text.length > 2) lines[0].text = lines[0].text.replace(/…$/, '').slice(0, -1) + '…';
      root.ToolTip = row.name;
      lines[1].color = p.text; lines[2].color = row.roles ? p.text : row.streakState === 'win' ? p.accent : row.streakState === 'loss' ? p.danger : p.muted;
      lines[3].color = row.streakState === 'win' ? p.accent : row.streakState === 'loss' ? p.danger : p.muted;
      badge.graphics.clear();
      badge.pos(badgeX, 10); e.badgeText.visible = !row.robot;
      if (row.robot) {
        // Compact line icon, not a font-dependent emoji.
        badge.graphics.drawRect(5, 3, 18, 12, null, p.accent, 1.5);
        badge.graphics.drawLine(14, 0, 14, 3, p.accent, 1.5);
        badge.graphics.drawCircle(10, 8, 1.3, p.accent); badge.graphics.drawCircle(18, 8, 1.3, p.accent);
        badge.graphics.drawLine(10, 12, 18, 12, p.accent, 1); badge.graphics.drawLine(2, 6, 2, 12, p.accent, 1.5);
        badge.graphics.drawLine(26, 6, 26, 12, p.accent, 1.5);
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
