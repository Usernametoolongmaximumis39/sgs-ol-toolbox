import { ResourceScope } from '../../core/resources.js';
import { groupedHandLayout, HAND_GROUP_NAMES } from './hand-order.js';

const owners = new WeakMap();
export function setHandGroupingMode(container, mode) { owners.get(container)?.setMode(mode); }

export function createHandGrouping(ctx) {
  const theme = ctx.ui.nativeTheme;
  let container = null, resources = null, root = null, mode = null, labels = [], lastLayout = null;
  ctx.ui.onOriginalScreenshot?.(tx => {
    if (!lastLayout || container.destroyed || container.dragIng || container.dragCardUi || container.switchIng) return;
    const { order, layout, start, nativeX } = lastLayout;
    if (order.length !== container.cardUis?.length || order.some((ui, i) => ui !== container.cardUis[i])) return;
    // Only move settled sprites for the frame. EndX drives the game tween.
    order.forEach((ui, i) => {
      if (!ui.destroyed && Math.abs(ui.x - start - layout.positions[i]) <= .5) tx.set(ui, 'x', nativeX[i]);
    });
  });
  function hide() { if (root) root.visible = false; lastLayout = null; }
  function draw() {
    if (!root || !lastLayout) return;
    const { layout, start, y, cardWidth, order } = lastLayout;
    if (order && (container.dragIng || container.dragCardUi || container.switchIng ||
        order.length !== container.cardUis?.length || order.some((ui, i) =>
          ui !== container.cardUis[i] || Math.abs(ui.EndX - start - layout.positions[i]) > 0.5))) {
      hide(); return;
    }
    root.visible = mode === 'type' && layout.overlapping &&
      [start, y, cardWidth, layout.width, start + layout.width].every(Number.isFinite) &&
      layout.positions.every(Number.isFinite);
    root.graphics.clear();
    let used = 0;
    const laneEnds = [];
    const shown = new Set();
    const dense = layout.width < 350;
    const controls = root.visible ? container.getChildByName?.('sgs-toolbox-hand-sort') : null;
    let controlBounds;
    if (controls?.visible) {
      const { x, y, width, height } = controls;
      const right = x + width, top = y - 2, bottom = y + height + 2;
      if ([x, y, width, height, right, top, bottom].every(Number.isFinite) && width >= 0 && height >= 0) {
        controlBounds = { left: x, right, top, bottom };
      }
    }
    if (root.visible) for (let i = 0; i < layout.keys.length; i++) {
      if (i && layout.keys[i] === layout.keys[i - 1]) continue;
      let end = i + 1;
      while (end < layout.keys.length && layout.keys[end] === layout.keys[i]) end++;
      const left = start + layout.positions[i];
      const right = start + (end < layout.keys.length ? layout.positions[end] : layout.positions.at(-1) + cardWidth);
      const title = HAND_GROUP_NAMES[layout.keys[i]];
      // New unsorted draws can split a group into many fragments. Avoid
      // stacking duplicate captions up the screen while waiting for a sort.
      if (!title || shown.has(layout.keys[i])) continue;
      const width = title.length * 11 + (dense ? 4 : 8);
      const target = Math.max(start, Math.min(left + 2, start + layout.width - width));
      const dividerWidth = Math.max(1, right - left - 3);
      if (![left, right, target, dividerWidth].every(Number.isFinite)) continue;
      let lane = -1, x = Infinity;
      for (let row = 0; row < 2; row++) {
        const top = y - 19 - row * 17;
        const candidate = Math.max(target, (laneEnds[row] ?? -Infinity) + 2);
        if (candidate + width > start + layout.width || candidate >= x) continue;
        if (controlBounds && candidate < controlBounds.right && candidate + width > controlBounds.left &&
            top < controlBounds.bottom && top + 16 > controlBounds.top) continue;
        lane = row; x = candidate;
      }
      if (lane < 0) continue;
      shown.add(layout.keys[i]);
      laneEnds[lane] = x + width;
      let label = labels[used++];
      if (!label) {
        label = new (ctx.window.Laya ?? ctx.window.laya).Text();
        label.font = 'Microsoft YaHei'; label.fontSize = 11; label.mouseEnabled = false;
        label.height = 16; label.align = 'center'; label.valign = 'middle';
        root.addChild(label); labels.push(label);
      }
      label.visible = true; label.text = title; label.width = width;
      label.color = theme.palette.accent; label.bgColor = theme.palette.bg;
      label.pos(x, y - 19 - lane * 17);
      root.graphics.drawRect(left + 1, y - 2, dividerWidth, 1, theme.palette.border);
    }
    for (let i = used; i < labels.length; i++) labels[i].visible = false;
  }
  function apply() {
    if (ctx.settings.get('handGroupSpacing', true) === false || !mode || !container || container.destroyed || container.dragIng || container.dragCardUi || container.switchIng) { hide(); return; }
    const cards = container.cardUis, rect = container.HandCardRect ?? container.handCardRect;
    const cardWidth = Number((container.CardUiSize ?? container.cardUiSize)?.width);
    const y = container.NORMAL_Y;
    // Virtual cards use a separate native stack. Keep that interaction intact.
    if (!cards?.length || container.virtualCardUis?.length || container.virtualGeneralUis?.length ||
        !rect || ![rect.x, rect.width, y, cardWidth].every(Number.isFinite) ||
        !(cardWidth > 0) || !cards.every(ui => Number.isFinite(ui.EndX))) { hide(); return; }
    const start = cards[0].EndX;
    if (start < rect.x - 0.5 || start + cardWidth > rect.x + rect.width + 0.5) { hide(); return; }
    let right = rect.x + rect.width;
    const additional = container.additionalCardUis;
    if (additional?.length && Number.isFinite(additional[0].EndX)) right = Math.min(right, additional[0].EndX);
    const availableWidth = right - start;
    if (!Number.isFinite(availableWidth)) { hide(); return; }
    const layout = groupedHandLayout(cards, mode, availableWidth, cardWidth, container.MAX_HGAP ?? 2);
    if (!layout || !Number.isFinite(layout.width) || layout.width > availableWidth + 0.5 ||
        !layout.positions.every(position => Number.isFinite(position) && Number.isFinite(start + position))) { hide(); return; }
    const nativeX = cards.map(ui => ui.EndX);
    cards.forEach((ui, i) => { ui.EndX = start + layout.positions[i]; });
    lastLayout = { layout, start, cardWidth, y, order: cards.slice(), nativeX };
    draw();
  }
  function detach() {
    const previous = container;
    if (previous) owners.delete(previous);
    resources?.dispose(); resources = null;
    root?.destroy?.(true); root = null; labels = []; container = null; mode = null; lastLayout = null;
    if (previous && !previous.destroyed) previous.invalidateLayoutHandCard?.();
  }
  const controller = {
    setMode(value) { mode = value; container?.invalidateLayoutHandCard?.(); },
    update(next) {
      if (next === container) { draw(); return; }
      detach();
      if (!next || typeof next.layoutHandCard !== 'function' || typeof next.addChild !== 'function') return;
      const laya = ctx.window.Laya ?? ctx.window.laya;
      if (!laya?.Sprite || !laya?.Text || owners.has(next)) return;
      container = next; resources = new ResourceScope();
      root = new laya.Sprite(); root.name = 'sgs-hand-groups'; root.mouseEnabled = false; root.visible = false;
      container.addChild(root); owners.set(container, controller);
      resources.patch(container, 'layoutHandCard', original => function (...args) {
        const result = original.apply(this, args); apply(); return result;
      });
      resources.add(theme.watch(draw, { target: root }));
    },
    detach, dispose: detach,
  };
  ctx.scope.add(detach);
  return controller;
}
