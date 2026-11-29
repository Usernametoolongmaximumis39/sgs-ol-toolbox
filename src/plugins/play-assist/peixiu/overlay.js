import { cardBox, cardSuit, isSelectable, isSelected, nativeBox } from './native.js';
import { orderRoutes, playable } from './plays.js';
import { DIRECTIONS } from './routes.js';

const POSITION_GAP = 8;
const OBSTACLE_GAP = 4;
const BUTTON_GAP = 4;
const SUITS = [3, 1, 4, 2].map(id => DIRECTIONS[id - 1]);
const SCROLL_SLOTS = ['juanzhou_zhong', 'juanzhou_zuo', 'juanzhou_you'];

const styles = `
  /* Above .sgs-cards-overlay (2147482900) and below the toolbox shell (2147483000). */
  :host{position:fixed;inset:0;z-index:2147482950;pointer-events:none;
    color:var(--sgs-text,#eee3cc);font-family:var(--sgs-font,"Microsoft YaHei",sans-serif)}
  [hidden]{display:none!important}
  .routes,.suits,.lock{position:absolute;box-sizing:border-box}
  .routes{color:var(--sgs-text,#eee3cc);
    border-radius:6px;padding:3px 5px;font-size:calc(14px + var(--sgs-font-offset,0px));line-height:1.35;
    background:linear-gradient(var(--sgs-surface,#252721),
      color-mix(in srgb,var(--sgs-bg,#191a16) 28%,var(--sgs-surface,#252721)))}
  .routes ol{display:flex;flex-direction:column;align-items:stretch;gap:3px;margin:0;padding:0;list-style:none}
  .routes li{display:flex;box-sizing:border-box;flex-wrap:nowrap;align-items:center;gap:5px;max-width:100%;
    padding:3px 5px;border-radius:6px;white-space:nowrap}
  .route-no,.route-status{flex:none;display:inline-grid;place-items:center;white-space:nowrap;
    border-radius:4px;font-variant-numeric:tabular-nums;font-weight:600}
  .route-no{min-width:calc(15px + var(--sgs-font-offset,0px));padding:1px 3px;
    background:color-mix(in srgb,var(--sgs-border,#685535) 22%,var(--sgs-surface,#252721));
    font-size:calc(11px + var(--sgs-font-offset,0px))}
  .red{color:var(--sgs-danger,#f58980)}
  .route-head{flex:none;display:inline-flex;align-items:center;gap:4px;margin-top:0}
  .route-status{padding:1px 4px;border:1px solid color-mix(in srgb,var(--sgs-border,#685535) 65%,transparent);
    background:color-mix(in srgb,var(--sgs-border,#685535) 15%,var(--sgs-surface,#252721));
    font-size:calc(11px + var(--sgs-font-offset,0px))}
  .route-steps{display:flex;flex-wrap:nowrap;align-items:center;gap:2px;flex:none;white-space:nowrap}
  .route-step{display:inline-flex;align-items:center;gap:2px;flex:none}
  .step-sep{color:color-mix(in srgb,var(--sgs-text,#eee3cc) 62%,var(--sgs-surface,#252721));
    font-size:calc(13px + var(--sgs-font-offset,0px));line-height:1}
  .slot{display:inline-flex;align-items:baseline;gap:1px;padding:1px 5px;border-radius:5px;white-space:nowrap;pointer-events:auto;
    border:1px solid color-mix(in srgb,var(--sgs-border,#685535) 55%,transparent);
    color:var(--sgs-text,#eee3cc);background:color-mix(in srgb,var(--sgs-bg,#191a16) 42%,var(--sgs-surface,#252721))}
  .route-head,.slot{box-sizing:border-box;min-height:calc(25px + 1.35 * var(--sgs-font-offset,0px))}
  .slot.red{color:var(--sgs-danger,#f58980)}
  .slot-suit{font-family:"Segoe UI Symbol","Microsoft YaHei",sans-serif;font-variant-emoji:text;
    font-size:calc(15px + var(--sgs-font-offset,0px));line-height:1}
  .slot-rank{font-size:calc(12px + var(--sgs-font-offset,0px));font-variant-numeric:tabular-nums;font-weight:600}
  .slot-name{color:var(--sgs-text,#eee3cc)}
  .slot[data-first-step]{border-color:color-mix(in srgb,var(--sgs-accent,#d7b66d) 68%,transparent);
    background:color-mix(in srgb,var(--sgs-accent,#d7b66d) 12%,var(--sgs-surface,#252721))}
  .slot[data-first-step] .slot-name{font-weight:700}
  .slot.missing{border-style:dashed;background:transparent}
  .slot-miss{color:color-mix(in srgb,var(--sgs-text,#eee3cc) 78%,var(--sgs-surface,#252721))}
  .routes li[data-playable]{box-shadow:inset 3px 0 0 var(--sgs-accent,#d7b66d);
    background:linear-gradient(90deg,color-mix(in srgb,var(--sgs-accent,#d7b66d) 13%,var(--sgs-surface,#252721)),
      var(--sgs-surface,#252721))}
  li[data-playable] .route-no{background:var(--sgs-accent,#d7b66d);color:var(--sgs-surface,#252721)}
  li[data-playable] .route-status{border-color:color-mix(in srgb,var(--sgs-accent,#d7b66d) 68%,transparent);
    background:color-mix(in srgb,var(--sgs-accent,#d7b66d) 15%,var(--sgs-surface,#252721))}
  ol[data-has-playable] li:not([data-playable]){opacity:.72}
  ol[data-has-hit] li:not([data-hit]){opacity:.56}
  ol[data-has-hit] li[data-hit]{opacity:1;box-shadow:inset 4px 0 0 var(--sgs-accent,#d7b66d);
    background:linear-gradient(90deg,color-mix(in srgb,var(--sgs-accent,#d7b66d) 20%,var(--sgs-surface,#252721)),
      var(--sgs-surface,#252721))}
  .slot[data-hit]{animation:peixiu-hit-pulse 1.05s ease-in-out infinite}
  @keyframes peixiu-hit-pulse{
    0%,100%{border-color:var(--sgs-accent,#d7b66d);
      background:color-mix(in srgb,var(--sgs-accent,#d7b66d) 28%,var(--sgs-surface,#252721));
      box-shadow:0 0 0 1px color-mix(in srgb,var(--sgs-accent,#d7b66d) 82%,transparent),
        0 0 10px color-mix(in srgb,var(--sgs-accent,#d7b66d) 36%,transparent)}
    50%{border-color:color-mix(in srgb,var(--sgs-accent,#d7b66d) 55%,var(--sgs-text,#eee3cc));
      background:color-mix(in srgb,var(--sgs-accent,#d7b66d) 44%,var(--sgs-surface,#252721));
      box-shadow:0 0 0 2px color-mix(in srgb,var(--sgs-accent,#d7b66d) 95%,transparent),
        0 0 16px color-mix(in srgb,var(--sgs-accent,#d7b66d) 60%,transparent)}
  }
  @media (prefers-reduced-motion:reduce){
    .slot[data-hit]{animation:none;border-color:var(--sgs-accent,#d7b66d);
      background:color-mix(in srgb,var(--sgs-accent,#d7b66d) 34%,var(--sgs-surface,#252721));
      box-shadow:0 0 0 2px color-mix(in srgb,var(--sgs-accent,#d7b66d) 85%,transparent)}
  }
  .routes[data-scroll]{overflow:auto;pointer-events:auto;overscroll-behavior:contain}
  .routes[data-scroll]:focus-visible{outline:2px solid var(--sgs-accent,#d7b66d);outline-offset:-2px}
  .suits{display:flex;gap:var(--suit-gap,${BUTTON_GAP}px);pointer-events:none}
  .suits[data-vertical]{flex-direction:column}
  .suits button{flex:none;width:var(--suit-size);height:var(--suit-size);display:grid;place-items:center;
    padding:0;border:1px solid var(--sgs-border,#685535);border-radius:6px;
    pointer-events:auto;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-touch-callout:none;
    background:var(--sgs-surface,#252721);color:var(--sgs-text,#eee3cc);
    font:600 min(22px,calc(var(--suit-size) * .64)) / 1 "Segoe UI Symbol","Microsoft YaHei",sans-serif;
    box-shadow:0 2px 5px rgba(0,0,0,.32)}
  .suits button.red{color:var(--sgs-danger,#f58980)}
  .suits button:hover,.suits button:focus-visible{border-color:var(--sgs-accent,#d7b66d)}
  .suits button:focus-visible{outline:2px solid var(--sgs-accent,#d7b66d);outline-offset:2px}
  .suits button[aria-pressed=true],.suits button[aria-pressed=mixed]{background:var(--sgs-selected,#4b422d)}
  .suits button[aria-pressed=true]{border-color:var(--sgs-accent,#d7b66d);
    box-shadow:inset 0 -2px var(--sgs-accent,#d7b66d),0 2px 5px rgba(0,0,0,.32)}
  .suits button[aria-pressed=mixed]{border-style:dashed;border-color:var(--sgs-accent,#d7b66d)}
  .suits button:disabled{opacity:.48;cursor:default}
  .lock{display:grid;place-items:center;width:16px;height:16px;border-radius:4px;
    background:var(--sgs-surface,#252721);color:var(--sgs-accent,#d7b66d);
    border:1px solid currentColor;font-size:10px;line-height:1}
`;

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const width = box => box.right - box.left;
const height = box => box.bottom - box.top;
const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const shiftY = (box, pixels) => ({ ...box, top: box.top + pixels, bottom: box.bottom + pixels });

function scrollParts(window, effect) {
  if (!effect?.visible || !effect.parent) return [];
  // The other spine slots also paint the desk. Only the paper and the two
  // rollers reserve space for the open map.
  const textures = new Set(SCROLL_SLOTS.map(name => effect.getSlotByName?.(name)?.currTexture).filter(Boolean));
  const parts = [];
  for (const draw of effect.graphics?.cmds || []) {
    if (!textures.has(draw.texture) || draw.alpha === 0) continue;
    const { x, y, matrix, vertices } = draw;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    function include(px, py) {
      const tx = matrix ? matrix.a * px + matrix.c * py + matrix.tx : px;
      const ty = matrix ? matrix.b * px + matrix.d * py + matrix.ty : py;
      left = Math.min(left, tx); top = Math.min(top, ty);
      right = Math.max(right, tx); bottom = Math.max(bottom, ty);
    }
    if (vertices?.length) {
      for (let i = 0; i + 1 < vertices.length; i += 2) include(vertices[i] + x, vertices[i + 1] + y);
    } else if (draw.width > 0 && draw.height > 0) {
      include(x, y); include(x + draw.width, y);
      include(x, y + draw.height); include(x + draw.width, y + draw.height);
    }
    const bounds = nativeBox(window, effect, left, top, right - left, bottom - top);
    if (bounds) parts.push(bounds);
  }
  if (parts.length) return parts;
  const bounds = effect.getSelfBounds?.();
  const fallback = bounds && nativeBox(window, effect, bounds.x, bounds.y, bounds.width, bounds.height);
  return fallback ? [fallback] : [];
}

export function mapBoxes(window, map) {
  // The native root includes empty rows and columns in its 5×5 grid.
  const cells = (map.boardCellSlots || []).map(node => nativeBox(window, node)).filter(Boolean);
  const root = nativeBox(window, map.boardRoot);
  const panel = nativeBox(window, map.panel);
  const board = cells.length ? {
    left: Math.min(...cells.map(box => box.left)), right: Math.max(...cells.map(box => box.right)),
    top: Math.min(...cells.map(box => box.top)), bottom: Math.max(...cells.map(box => box.bottom)),
  } : root ?? panel;
  const city = nativeBox(window, map.cityNameRoot);
  const boxes = [
    ...[panel, root, city].filter(Boolean),
    ...scrollParts(window, map.scrollEffect),
  ];
  const stage = nativeBox(window, map, 0, 0, map.getTableViewportWidth?.() ?? map.width, map.height);
  if (!boxes.length || !stage) return null;
  const view = viewportBox(window);
  return {
    parts: boxes, board, city,
    table: { left: Math.max(stage.left, view.left), top: Math.max(stage.top, view.top),
      right: Math.min(stage.right, view.right), bottom: Math.min(stage.bottom, view.bottom) },
  };
}

const overlapArea = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
  * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
function viewportBox(window) {
  const view = window.visualViewport;
  if (view?.width > 0 && view.height > 0) {
    return { left: view.offsetLeft, top: view.offsetTop, right: view.offsetLeft + view.width, bottom: view.offsetTop + view.height };
  }
  return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
}

function rotateBox(box, turn) {
  if (turn === 90) return { left: -box.bottom, right: -box.top, top: box.left, bottom: box.right };
  if (turn === 270) return { left: box.top, right: box.bottom, top: -box.right, bottom: -box.left };
  if (turn === 180) return { left: -box.right, right: -box.left, top: -box.bottom, bottom: -box.top };
  return box;
}

export function placeSuits({ table, confirm, turn = 0, controls = [] }, viewport, obstacles) {
  // Position in the table's axes so "left of confirm" works after rotation.
  const orient = box => rotateBox(box, (360 - turn) % 360);
  const area = orient(table), view = orient(viewport), ok = orient(confirm);
  const intersection = {
    left: Math.max(area.left, view.left), right: Math.min(area.right, view.right),
    top: Math.max(area.top, view.top), bottom: Math.min(area.bottom, view.bottom),
  };
  const visible = width(intersection) > 0 && height(intersection) > 0 ? intersection : view;
  const pad = Math.min(POSITION_GAP, Math.floor(Math.min(width(visible), height(visible)) / 10));
  const left = Math.ceil(visible.left + pad), right = Math.floor(visible.right - pad);
  const top = Math.ceil(visible.top + pad), bottom = Math.floor(visible.bottom - pad);
  const anchorRight = Math.min(right, Math.floor(ok.left - POSITION_GAP));
  const center = (ok.top + ok.bottom) / 2;
  const occupied = [...obstacles, ...controls].map(orient).map(box => ({
    left: Math.floor(box.left - OBSTACLE_GAP), right: Math.ceil(box.right + OBSTACLE_GAP),
    top: Math.floor(box.top - OBSTACLE_GAP), bottom: Math.ceil(box.bottom + OBSTACLE_GAP),
  })).filter(box => overlaps(box, { left, right: anchorRight, top, bottom }));
  const preferredSize = Math.round(clamp(width(area) / 16, 26, 39));
  const gap = Math.min(BUTTON_GAP, Math.floor((right - left) / (2 * SUITS.length)));
  const gapWidth = gap * (SUITS.length - 1);
  const span = size => size * SUITS.length + gapWidth;
  const maxSize = edge => Math.min(preferredSize, bottom - top, Math.floor((edge - left - gapWidth) / SUITS.length));
  const centeredTop = size => clamp(Math.round(center - size / 2), top, bottom - size);
  const makeBox = (x, y, size) => ({ left: x, top: y, right: x + span(size), bottom: y + size });
  const placement = (box, size) => {
    const fit = rotateBox(box, turn);
    return { left: fit.left, top: fit.top, size, gap, vertical: turn % 180 !== 0 };
  };
  const largest = maxSize(anchorRight);
  for (let size = largest; size >= 18; size--) {
    const y = centeredTop(size);
    const xs = [anchorRight - span(size), ...occupied.map(box => box.left - span(size))].sort((a, b) => b - a);
    for (const x of xs) {
      if (x < left || x + span(size) > anchorRight) continue;
      const box = makeBox(x, y, size);
      if (!occupied.some(other => overlaps(box, other))) return placement(box, size);
    }
  }
  // Keep the shortcut on the confirm line when all collision checks fail.
  // If clipping removes the left strip, fit the row into the visible table.
  const size = largest >= 18 ? largest : Math.max(1, maxSize(right));
  const x = clamp(anchorRight - span(size), left, right - span(size));
  return placement(makeBox(x, centeredTop(size), size), size);
}

const routeArea = table => ({
  left: Math.ceil(table.left + POSITION_GAP), right: Math.floor(table.right - POSITION_GAP),
  top: Math.ceil(table.top + POSITION_GAP), bottom: Math.floor(table.bottom - POSITION_GAP),
});
const centeredLeft = (board, area, panelWidth) =>
  clamp(Math.round((board.left + board.right - panelWidth) / 2), area.left, area.right - panelWidth);
const crosses = (box, left, right) => box.right > left && box.left < right;

function topLimit(board, top, left, right, obstacles, gap) {
  for (const box of obstacles) {
    if (box.top < board.top && box.bottom <= board.bottom && crosses(box, left, right)) {
      top = Math.max(top, Math.ceil(box.bottom + gap));
    }
  }
  return top;
}

function padRouteObstacles(board, obstacles, city = null) {
  return [city, ...obstacles].filter(Boolean).map(box => ({
    left: Math.floor(box.left - OBSTACLE_GAP), right: Math.ceil(box.right + OBSTACLE_GAP),
    top: Math.floor(box.top - OBSTACLE_GAP),
    bottom: Math.ceil(box.bottom + (box !== city && box.top < board.top && box.bottom <= board.bottom
      ? POSITION_GAP : OBSTACLE_GAP)),
  }));
}

function measureAbove(routes, board, area, obstacles) {
  routes.removeAttribute('data-scroll');
  routes.style.width = 'max-content';
  const natural = routes.offsetWidth + 2;
  const bottom = Math.min(area.bottom, Math.floor(board.top - POSITION_GAP));
  const center = clamp((board.left + board.right) / 2, area.left, area.right);
  const upperObstacles = obstacles.filter(box => box.top < bottom && box.bottom > area.top);
  const clearTop = (left, right) => upperObstacles.reduce((top, box) =>
    crosses(box, left, right) ? Math.max(top, box.bottom) : top, area.top);
  const topAtCenter = clearTop(center, center);
  const clear = { left: area.left, right: area.right };
  // Keep the free interval around the board's center. Side portraits can
  // narrow this interval even though they do not set its vertical limit.
  if (topAtCenter < bottom) {
    for (const box of upperObstacles) {
      if (box.bottom <= topAtCenter) continue;
      if (box.right <= center) clear.left = Math.max(clear.left, box.right);
      if (box.left >= center) clear.right = Math.min(clear.right, box.left);
    }
  }
  const span = natural <= width(clear) ? clear : area;
  const panelWidth = Math.min(natural, width(span));
  setPixel(routes, 'width', panelWidth);
  // Include the native scrollbar in the measured height on desktop.
  routes.toggleAttribute('data-scroll', natural > panelWidth);
  const left = centeredLeft(board, span, panelWidth);
  const top = clearTop(left, left + panelWidth);
  return { left, bottom, panelHeight: routes.offsetHeight, available: bottom - top };
}

function shiftForRoutes(routes, board, table, obstacles, { map, shift }) {
  const area = routeArea(table);
  if (width(area) <= 0 || height(area) <= 0) return shift.apply(map, 0);
  routes.style.maxHeight = '';
  const { available, panelHeight } = measureAbove(routes, board, area, padRouteObstacles(board, obstacles));
  const deficit = Math.max(0, Math.ceil(panelHeight - available));
  if (!deficit) return shift.apply(map, 0);
  let bottom = area.bottom;
  for (const box of obstacles) {
    if (box.bottom > board.bottom && box.top >= board.bottom - 12
      && crosses(box, board.left - OBSTACLE_GAP, board.right + OBSTACLE_GAP)) {
      bottom = Math.min(bottom, Math.floor(box.top - POSITION_GAP));
    }
  }
  const maxShift = Math.max(0, bottom - board.bottom);
  const afterMax = available + maxShift;
  const firstRowHeight = routes.querySelector('li')?.offsetHeight ?? 0;
  if (maxShift <= 0 || (maxShift < deficit && afterMax < firstRowHeight + 8)) {
    return shift.apply(map, 0);
  }
  return shift.apply(map, Math.min(deficit, maxShift), maxShift);
}

function placeRoutes(routes, board, table, viewport, obstacles) {
  const area = routeArea(table);
  // The game can be letterboxed in portrait. Use the empty space at the
  // canvas edge when the tabletop itself has no room for the complete list.
  const regions = [
    { ...area, top: Math.max(area.top, Math.ceil(board.bottom + POSITION_GAP)), edge: 'below' },
    { ...area, top: viewport.top + POSITION_GAP, bottom: Math.floor(table.top - POSITION_GAP), edge: 'above' },
    { ...area, top: Math.ceil(table.bottom + POSITION_GAP), bottom: viewport.bottom - POSITION_GAP, edge: 'below' },
  ];
  const firstRowHeight = routes.querySelector('li')?.offsetHeight ?? 0;
  routes.style.maxHeight = '';
  routes.removeAttribute('data-scroll');
  if (width(area) > 0) {
    const stacked = measureAbove(routes, board, area, obstacles);
    if (stacked.panelHeight <= stacked.available) return { left: stacked.left, top: stacked.bottom - stacked.panelHeight };
    if (stacked.available >= firstRowHeight + 8) {
      setPixel(routes, 'maxHeight', stacked.available);
      routes.setAttribute('data-scroll', '');
      return { left: stacked.left, top: stacked.bottom - stacked.available };
    }
  }
  routes.removeAttribute('data-scroll');
  routes.style.width = 'max-content';
  const natural = routes.offsetWidth + 2;
  let scrollFit = null;
  for (const region of regions) {
    if (width(region) <= 0 || height(region) <= 0) continue;
    const panelWidth = Math.min(natural, width(region));
    setPixel(routes, 'width', panelWidth);
    routes.toggleAttribute('data-scroll', natural > panelWidth);
    const panelHeight = routes.offsetHeight;
    const left = centeredLeft(board, region, panelWidth);
    const center = left + panelWidth / 2;
    if (region.edge === 'below' && (center < board.left || center > board.right)) continue;
    const relevant = obstacles.filter(box => overlaps(box, { ...region, left, right: left + panelWidth }));
    const starts = [region.top, ...relevant.map(box => box.bottom)];
    let best = null;
    for (const start of starts) {
      if (start < region.top || start >= region.bottom) continue;
      const end = relevant.reduce((bottom, box) => box.bottom <= start ? bottom : Math.min(bottom, box.top), region.bottom);
      const visibleHeight = Math.min(panelHeight, end - start);
      if (visibleHeight <= 0) continue;
      const top = region.edge === 'above' ? end - visibleHeight : start;
      const distance = region.edge === 'above' ? region.bottom - end : start - region.top;
      if (!best || visibleHeight > best.height || visibleHeight === best.height && distance < best.distance) {
        best = { left, top, width: panelWidth, height: visibleHeight, distance };
      }
    }
    if (best?.height === panelHeight) return best;
    if (!scrollFit && best?.height >= firstRowHeight + 8) scrollFit = best;
  }
  if (scrollFit) {
    setPixel(routes, 'width', scrollFit.width);
    setPixel(routes, 'maxHeight', scrollFit.height);
    routes.setAttribute('data-scroll', '');
    return scrollFit;
  }
  // Even when the grid and native UI leave no complete band, keep the
  // directions readable inside the window.
  const safe = width(area) >= 90 && height(area) > 0 ? area : {
    left: viewport.left, right: viewport.right, top: viewport.top, bottom: viewport.bottom,
  };
  if (width(safe) <= 0 || height(safe) <= 0) return null;
  const w = Math.min(natural, width(safe));
  setPixel(routes, 'width', w);
  routes.toggleAttribute('data-scroll', natural > w);
  const left = centeredLeft(board, safe, w);
  const freeTop = topLimit(board, Math.ceil(viewport.top + POSITION_GAP), left, left + w, obstacles, 0);
  const freeBottom = Math.min(Math.floor(viewport.bottom), Math.floor(board.top - POSITION_GAP));
  if (freeBottom - freeTop >= firstRowHeight + 8) {
    const h = Math.min(routes.offsetHeight, freeBottom - freeTop);
    if (h < routes.offsetHeight) {
      setPixel(routes, 'maxHeight', h);
      routes.setAttribute('data-scroll', '');
    }
    return { left, top: freeBottom - h };
  }
  const bandHeight = Math.floor(Math.max(board.top - POSITION_GAP - viewport.top,
    viewport.bottom - board.bottom - POSITION_GAP));
  const useBand = bandHeight >= firstRowHeight + 8;
  const screen = useBand ? { ...safe, top: viewport.top, bottom: viewport.bottom } : safe;
  const h = Math.min(routes.offsetHeight, useBand ? bandHeight : height(screen));
  if (routes.offsetHeight > h) {
    setPixel(routes, 'maxHeight', h);
    routes.toggleAttribute('data-scroll', true);
  }
  const top = clamp(board.top - POSITION_GAP - h, screen.top, screen.bottom - h);
  const below = clamp(board.bottom + POSITION_GAP, screen.top, screen.bottom - h);
  const overlap = y => [board, ...obstacles].reduce((sum, box) => sum + overlapArea(box, {
    left, right: left + w, top: y, bottom: y + h,
  }), 0);
  return { left, top: overlap(top) <= overlap(below) ? top : below };
}

function setPixel(node, name, value) {
  const rounded = `${Math.round(value)}px`;
  if (node.style[name] !== rounded) node.style[name] = rounded;
}

function position(node, left, top) {
  setPixel(node, 'left', left);
  setPixel(node, 'top', top);
}

export function createOverlay(ctx, onSuit) {
  const { document, window, scope } = ctx;
  const make = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content) node.textContent = content;
    return node;
  };
  const host = make('div');
  host.dataset.sgsPeixiu = '';
  const shadow = host.attachShadow({ mode: 'open' });
  const routes = make('section', 'routes'), suits = make('div', 'suits'), locks = make('div');
  routes.hidden = suits.hidden = true;
  routes.setAttribute('aria-label', '地图走法');
  suits.setAttribute('role', 'group');
  suits.setAttribute('aria-label', '采风花色快捷选牌');
  locks.setAttribute('aria-hidden', 'true');
  const buttons = new Map();
  for (const suit of SUITS) {
    const button = make('button', suit.suit <= 2 ? 'red' : '', suit.symbol);
    const label = `单击选中或取消${suit.name}，可叠加其他花色。右键、长按或 Shift+Enter 选其余花色。`;
    button.type = 'button';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', 'false');
    button.dataset.suit = String(suit.suit);
    scope.listen(button, 'click', event => onSuit(suit.suit, false, event));
    scope.listen(button, 'keydown', event => {
      if (!event.shiftKey || event.key !== 'Enter' || event.repeat) return;
      event.preventDefault();
      onSuit(suit.suit, true, event);
    });
    buttons.set(button, suit.suit);
    suits.append(button);
  }
  shadow.append(make('style', '', styles), routes, suits, locks);
  (document.body || document.documentElement).append(host);
  scope.add(ctx.ui.mountStyles(shadow));
  scope.add(() => host.remove());
  scope.add(ctx.ui.nativeTheme.watch(palette => {
    for (const key of ['bg', 'surface', 'text', 'border', 'accent', 'danger', 'selected']) {
      const color = palette[key];
      if (color) host.style.setProperty(`--sgs-${key}`, color);
    }
  }, { target: host }));
  const badges = new Map();
  let routeKey = '';
  let layoutKey = '';
  let layoutMap = null, layoutShift = 0;
  let list, detailedRows = [];
  let suitAnchorKey = '';
  let lockedSuitFit = null;

  function updateRoutes(boxes, plan, count, battleBoxes, routePicks, activeFocus = null, shifter = null) {
    if (!boxes?.board || !count || plan?.covered !== count || !routePicks?.length) {
      shifter?.shift.reset();
      routes.hidden = true; layoutKey = ''; return;
    }
    const { picks } = orderRoutes(plan.paths, routePicks);
    const canWalk = picks.map(playable);
    const key = JSON.stringify(picks.map(route => route.map(({ id, label, aria, missing }) => [id, label, aria, missing])));
    if (!routes.firstChild || key !== routeKey) {
      routeKey = key;
      routes.replaceChildren();
      list = make('ol');
      detailedRows = [];
      list.setAttribute('role', 'list');
      list.toggleAttribute('data-has-playable', canWalk.some(Boolean));
      picks.forEach((route, index) => {
        const row = make('li');
        const number = String(index + 1);
        const badge = make('span', 'route-no', number);
        badge.setAttribute('aria-hidden', 'true');
        const missing = route.filter(pick => pick.missing).length;
        const status = canWalk[index] ? '可走' : `缺${missing}`;
        row.toggleAttribute('data-playable', canWalk[index]);
        row.setAttribute('aria-label', `路线${number}（${status}）：${route.map(pick => pick.aria).join('、')}`);
        const head = make('span', 'route-head');
        head.append(badge, make('span', 'route-status', status));
        const steps = make('span', 'route-steps');
        route.forEach((pick, step) => {
          const group = make('span', 'route-step');
          if (step) {
            const separator = make('span', 'step-sep', '›');
            separator.setAttribute('aria-hidden', 'true');
            group.append(separator);
          }
          const slot = make('span', 'slot');
          if (step === 0) detailedRows.push({ row, firstSlot: slot, firstPick: pick });
          slot.classList.toggle('red', pick.suit <= 2);
          slot.classList.toggle('missing', pick.missing);
          slot.toggleAttribute('data-first-step', step === 0 && !pick.missing);
          slot.title = pick.aria;
          slot.append(make('span', 'slot-suit', pick.symbol));
          if (pick.rank) slot.append(make('span', 'slot-rank', pick.rank));
          if (pick.missing) slot.append(make('span', 'slot-miss', '缺'));
          else if (pick.shortName || pick.name) slot.append(make('span', 'slot-name', pick.shortName || pick.name));
          group.append(slot);
          steps.append(group);
        });
        row.append(head, steps);
        list.append(row);
      });
      routes.append(list);
    }
    let anyHit = false;
    for (const { row, firstSlot, firstPick } of detailedRows) {
      const isHit = Boolean(!firstPick.missing && activeFocus
        && (activeFocus.ids.has(firstPick.id) || activeFocus.suits.has(firstPick.suit)));
      row.toggleAttribute('data-hit', isHit);
      firstSlot.toggleAttribute('data-hit', isHit);
      anyHit ||= isHit;
    }
    list.toggleAttribute('data-has-hit', anyHit);
    const { table } = boxes;
    const map = shifter?.map ?? null;
    const currentShift = shifter?.shift.screenShift(map) ?? 0;
    const unshiftedBoard = shiftY(boxes.board, -currentShift);
    const unshiftedCity = boxes.city ? shiftY(boxes.city, -currentShift) : null;
    const staticObstacles = suits.hidden ? battleBoxes : [...battleBoxes, suits.getBoundingClientRect()];
    const core = document.querySelector('[data-sgs-toolbox="core"]');
    const offset = core?.style.getPropertyValue('--sgs-font-offset') || '0px';
    const viewport = viewportBox(window);
    // Cancel our own map translation before caching the geometry. Suppress
    // floating-point noise from converting between screen and native pixels.
    const geometry = [viewport, unshiftedBoard, table, unshiftedCity, ...staticObstacles].filter(Boolean)
      .flatMap(({ left, top, right, bottom }) => [left, top, right, bottom].map(value => Math.round(value * 1024)));
    const layout = [key, offset, ...geometry].join('|');
    if (layout === layoutKey && map === layoutMap && Math.abs(currentShift - layoutShift) < .001) return;
    layoutKey = layout;
    layoutMap = map;
    if (host.style.getPropertyValue('--sgs-font-offset') !== offset) host.style.setProperty('--sgs-font-offset', offset);
    routes.hidden = false;
    layoutShift = map ? shiftForRoutes(routes, unshiftedBoard, table, staticObstacles, shifter) : 0;
    const board = shiftY(unshiftedBoard, layoutShift);
    const city = unshiftedCity ? shiftY(unshiftedCity, layoutShift) : null;
    const obstacles = padRouteObstacles(board, staticObstacles, city);
    const fit = placeRoutes(routes, board, table, viewport, obstacles);
    if (routes.hasAttribute('data-scroll')) routes.tabIndex = 0;
    else routes.removeAttribute('tabindex');
    if (fit) position(routes, fit.left, fit.top);
    else routes.hidden = true;
  }

  function updateSuits(geometry, cards, locked, map, obstacles = []) {
    if (!geometry) { suits.hidden = true; return; }
    const viewport = viewportBox(window);
    const anchorKey = [geometry.turn, geometry.scaleKey || '', ...Object.values(geometry.table), ...Object.values(viewport)].join('|');
    if (!lockedSuitFit || suitAnchorKey !== anchorKey) {
      suitAnchorKey = anchorKey;
      lockedSuitFit = placeSuits(geometry, viewport, [map?.board, ...obstacles].filter(Boolean));
    }
    const { left, top, size, gap, vertical } = lockedSuitFit;
    suits.toggleAttribute('data-vertical', vertical);
    position(suits, left, top);
    if (suits.style.getPropertyValue('--suit-gap') !== `${gap}px`) suits.style.setProperty('--suit-gap', `${gap}px`);
    if (suits.style.getPropertyValue('--suit-size') !== `${size}px`) suits.style.setProperty('--suit-size', `${size}px`);
    const eligible = cards.filter(entry => !locked.has(entry.id) && isSelectable(entry.ui));
    for (const [control, suit] of buttons) {
      const matching = eligible.filter(({ ui }) => cardSuit(ui) === suit);
      const selected = matching.filter(({ ui }) => isSelected(ui)).length;
      const state = selected === 0 ? 'false' : selected === matching.length ? 'true' : 'mixed';
      if (control.getAttribute('aria-pressed') !== state) control.setAttribute('aria-pressed', state);
      control.disabled = !eligible.length;
    }
    suits.hidden = false;
  }

  function updateLocks(cards, locked) {
    const drawn = new Set();
    for (const { id, ui, inHand } of cards) {
      if (!locked.has(id)) continue;
      const box = cardBox(window, ui);
      if (!box || width(box) < 12 || height(box) < 12) continue;
      let badge = badges.get(id);
      if (!badge) {
        badge = make('span', 'lock', '锁');
        locks.append(badge);
        badges.set(id, badge);
      }
      drawn.add(id);
      if (inHand) position(badge, box.left + 3, box.bottom - 18);
      else position(badge, box.right - 19, box.top + Math.max(0, (height(box) - 16) / 2));
    }
    for (const [id, badge] of badges) if (!drawn.has(id)) { badge.remove(); badges.delete(id); }
  }

  const canPick = control => !suits.hidden && buttons.has(control) && !control.disabled;
  return { updateRoutes, updateSuits, updateLocks, canPick, suitHit(event) {
    const control = event.composedPath().find(node => buttons.has(node));
    return canPick(control) ? { control, suit: buttons.get(control) } : null;
  } };
}
