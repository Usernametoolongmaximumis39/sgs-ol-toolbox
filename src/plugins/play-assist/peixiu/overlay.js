import { panelFits, panelViewport, reportPanelOverflow } from '../../../shared/panel-viewport.js';
import { canvasTurn, nativeBox } from '../../../shared/card-reveals.js';
import { cardBox, cardSuit, isSelectable, isSelected } from './native.js';
import { orderRoutes, playable } from './plays.js';
import { DIRECTIONS } from './routes.js';
import { createGuide, guideStyles } from './guide.js';
import { createMapPath } from './path.js';
import { forecastHint } from './forecast.js';

const POSITION_GAP = 8;
const BUTTON_GAP = 4;
const SUITS = [3, 1, 4, 2].map(id => DIRECTIONS[id - 1]);

// Count the actual gaps in this allocation, after target and slash limits.
function missingSuits(route) {
  const counts = new Map();
  let missing = 0;
  for (const pick of route) if (pick.missing) {
    counts.set(pick.suit, (counts.get(pick.suit) || 0) + 1);
    missing++;
  }
  const groups = [...counts].map(([suit, n]) => ({
    direction: DIRECTIONS[suit - 1], count: n > 1 ? '×' + n : '',
  }));
  const full = groups.map(({ direction, count }) => direction.name + count).join(' ');
  return { missing, full, groups };
}

const styles = `
  /* Above .sgs-cards-overlay (2147482900) and below the toolbox shell (2147483000). */
  :host{position:fixed;left:0;right:0;top:0;bottom:0;z-index:2147482950;pointer-events:none;
    color:var(--sgs-text,#eee3cc);font-family:var(--sgs-font,"Microsoft YaHei",sans-serif)}
  [hidden]{display:none!important}
  .routes,.suits,.lock{position:absolute;box-sizing:border-box}
  .routes{color:var(--sgs-text,#eee3cc);
    width:max-content;
    border-radius:6px;padding:3px 5px;font-size:calc(14px + var(--sgs-font-offset,0px));line-height:1.35;
    background-color:var(--sgs-surface,#252721);
    background-image:linear-gradient(var(--sgs-surface,#252721),
      color-mix(in srgb,var(--sgs-bg,#191a16) 28%,var(--sgs-surface,#252721)))}
  .routes ol{display:flex;flex-direction:column;align-items:stretch;gap:3px;margin:0;padding:0;list-style:none}
  .routes li{display:flex;box-sizing:border-box;flex-wrap:nowrap;align-items:center;gap:5px;max-width:100%;
    padding:3px 5px;border-radius:5px;white-space:nowrap;pointer-events:auto;cursor:pointer}
  .route-no,.route-status{flex:none;display:inline-grid;place-items:center;white-space:nowrap;
    border-radius:4px;font-variant-numeric:tabular-nums;font-weight:600}
  .route-no,.route-mode,.route-summary{font-size:calc(11px + var(--sgs-font-offset,0px))}
  .route-no{min-width:1em}
  .route-summary,.route-need,.need-group{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}
  .route-summary{margin-left:3px}
  .route-need{font-weight:600;font-variant-numeric:tabular-nums}
  .need-group{gap:1px}
  .need-total{display:none}
  .red{color:var(--sgs-danger,#f58980)}
  .route-head,.city-overview{flex:none;display:inline-flex;align-items:center;gap:4px;margin:0;color:inherit;
    padding:0;border:0;border-radius:4px;background:none;font:inherit}
  button.route-head,.city-overview{pointer-events:auto;cursor:pointer;touch-action:manipulation}
  .routes li:hover,.city-overview:hover,.city-overview[aria-expanded=true]{
    background:var(--sgs-selected,#4b422d)}
  button.route-head:focus-visible,.city-overview:focus-visible,.slot:focus-visible{outline:1px solid var(--sgs-accent,#d7b66d);outline-offset:1px}
  .city-link{display:inline-flex;align-items:center;gap:4px;color:var(--sgs-accent,#d7b66d);
    font-size:calc(12px + var(--sgs-font-offset,0px));padding:0 3px 0 1px}
  .city-link::after{content:"";width:5px;height:5px;border:solid currentColor;border-width:0 1px 1px 0;
    transform:translateY(-1px) rotate(45deg)}
  [aria-expanded=true] .city-link::after{transform:translateY(1px) rotate(225deg)}
  .route-status{font-size:calc(11px + var(--sgs-font-offset,0px));font-weight:500}
  .routes li[data-playable] .route-status{color:var(--sgs-accent,#d7b66d)}
  .route-steps{display:flex;flex-wrap:nowrap;align-items:center;flex:none;white-space:nowrap}
  .step-sep{width:4px;flex:none}
  .route-step{display:inline-flex;align-items:center;flex:none}
  .routes{display:flex;align-items:center;gap:5px}
  .routes ol{min-width:0}
  @supports (grid-template-columns:subgrid){
    .routes:not([data-mode]) ol{display:grid;grid-template-columns:auto 1fr;column-gap:0}
    .routes:not([data-mode]) li{grid-column:1/-1;display:grid;grid-template-columns:subgrid;justify-items:start}
  }
  .route-actions{display:flex;flex-direction:column;gap:3px;padding-left:4px;border-left:1px solid var(--sgs-border,#685535)}
  .route-actions button{flex:none;display:flex;align-items:center;justify-content:center;
    box-sizing:border-box;min-height:28px;cursor:pointer;pointer-events:auto;white-space:nowrap;
    background:none;border:0;border-radius:4px;touch-action:manipulation;
    color:var(--sgs-accent,#d7b66d);padding:0 5px;font:calc(12px + var(--sgs-font-offset,0px))/1.4 var(--sgs-font,sans-serif)}
  .route-actions button:hover,.route-actions button[aria-expanded=true],.route-actions button[aria-pressed=true]{
    background:var(--sgs-selected,#4b422d)}
  .route-actions button[aria-pressed=true]{box-shadow:inset 0 -2px currentColor}
  .route-actions button:focus-visible{outline:1px solid currentColor;outline-offset:-1px}
  .routes li[data-current] .route-mode,.routes li[data-current] .route-no{color:var(--sgs-accent,#d7b66d);font-weight:700}
  .routes li[data-current]{box-shadow:inset 2px 0 var(--sgs-accent,#d7b66d);
    background:linear-gradient(90deg,color-mix(in srgb,var(--sgs-accent,#d7b66d) 12%,transparent),transparent)}
  .routes .slot[data-preview]{border-color:var(--sgs-accent,#d7b66d);background:var(--sgs-selected,#4b422d)}
  .slot{display:inline-flex;align-items:center;gap:1px;padding:1px 4px;border-radius:4px;white-space:nowrap;pointer-events:auto;
    border:1px solid transparent;font:inherit;cursor:pointer;touch-action:manipulation;
    color:var(--sgs-text,#eee3cc);background:transparent}
  .route-head,.slot{box-sizing:border-box;min-width:24px;min-height:max(24px,calc(25px + 1.35 * var(--sgs-font-offset,0px)))}
  .slot.red{color:var(--sgs-danger,#f58980)}
  .slot-suit,.need-suit{font-family:"Segoe UI Symbol","Microsoft YaHei",sans-serif;font-variant-emoji:text;
    font-size:calc(15px + var(--sgs-font-offset,0px));line-height:1}
  .slot-rank{font-size:calc(12px + var(--sgs-font-offset,0px));font-variant-numeric:tabular-nums;font-weight:600}
  .slot-name{color:var(--sgs-text,#eee3cc)}
  li[data-current] .slot[data-step="0"]{border-color:color-mix(in srgb,var(--sgs-accent,#d7b66d) 68%,transparent);
    background:color-mix(in srgb,var(--sgs-accent,#d7b66d) 12%,var(--sgs-surface,#252721))}
  .slot[data-first-step] .slot-name{font-weight:700}
  .slot.missing{justify-content:center;border:1px dashed var(--sgs-border,#685535);background:transparent}
  ol[data-has-playable] li:not([data-playable]){opacity:.72}
  .routes:not([data-manual]) ol[data-has-hit] li:not([data-hit]){opacity:.56}
  ol[data-has-hit] li[data-hit],.routes[data-manual] ol li[data-current]{opacity:1}
  .route-picker{display:none}
  .routes[data-mode]{padding:2px 3px;line-height:1.2}
  .routes[data-mode] ol{gap:2px}
  .routes[data-mode] li{gap:4px;padding:0 4px;border-radius:4px}
  .routes[data-mode] .route-head,.routes[data-mode] .slot{min-height:24px}
  .routes button.route-head{min-height:max(24px,calc(25px + 1.35 * var(--sgs-font-offset,0px)))}
  .routes[data-mode] button.route-head{min-height:24px}
  .routes[data-mode] .slot{padding:0 3px;align-items:center}
  .routes[data-mode] .step-sep{width:2px}
  .routes[data-mode=wrap] .route-steps{flex:1;min-width:0;flex-wrap:wrap;row-gap:3px}
  .routes[data-mode=wrap] li{align-items:flex-start;padding:3px 4px}
  .route-end{display:contents}
  .routes[data-mode=wrap] .route-end{display:flex}
  .routes[data-mode=inline] ol{flex-direction:row;gap:6px}
  .routes[data-mode=page]{display:flex;align-items:center;gap:4px}
  .routes[data-mode=page] .slot{padding:0 2px}
  .routes[data-mode=page] .route-no,.routes[data-mode=page] .route-mode{display:none}
  .routes[data-mode=page] .route-actions,.routes[data-mode=inline] .route-actions,.routes[data-single] .route-actions{display:contents}
  .routes[data-mode=page] .route-auto,.routes[data-mode=inline] .route-auto{order:-1}
  .routes[data-mode=page] button.forecast-button,.routes[data-mode=inline] button.forecast-button{
    border-radius:0;border-left:1px solid var(--sgs-border,#685535)}
  .routes[data-mode=page] .route-picker{display:flex;gap:2px}
  .route-picker button{display:grid;place-items:center;min-width:28px;height:28px;padding:0;
    border:0;border-radius:4px;background:transparent;color:var(--sgs-text,#eee3cc);
    font:600 calc(13px + var(--sgs-font-offset,0px))/1 var(--sgs-font,sans-serif);
    cursor:pointer;pointer-events:auto;touch-action:manipulation;user-select:none}
  .route-picker button:hover{background:var(--sgs-selected,#4b422d)}
  .route-picker button[data-current]{background:var(--sgs-selected,#4b422d);color:var(--sgs-accent,#d7b66d)}
  .route-picker button[aria-pressed=true]{background:var(--sgs-accent,#d7b66d);color:var(--sgs-surface,#252721);
    text-decoration:underline;text-underline-offset:3px}
  .route-picker button:focus-visible{outline:2px solid var(--sgs-text,#eee3cc);outline-offset:-2px}
  /* Share a single grid track so changing the active path never shifts the controls or map. */
  .routes[data-mode=page] ol{display:grid}
  .routes[data-mode=page] li{grid-area:1/1;opacity:1}
  .routes[data-mode=page] li:not([data-current]){visibility:hidden}
  .routes[data-brief] .slot:not([data-first-step]) .slot-name{display:none}
  .routes[data-brief] .slot{padding:0 1px;gap:0}
  .routes[data-brief] .route-picker button{min-width:24px}
  .routes[data-brief] .route-head{gap:2px}
  .routes[data-brief] .route-summary{margin:0;gap:2px}
  .routes[data-symbols] .route-need,.routes[data-symbols] .need-group{gap:0}
  .routes[data-symbols] .need-suit{font-size:calc(13px + var(--sgs-font-offset,0px))}
  .routes[data-symbols] .route-summary{flex-direction:column;line-height:1;gap:0}
  .routes[data-symbols] .step-sep{width:1px}
  .routes[data-symbols][data-mode=page]{gap:2px}
  .routes[data-symbols][data-mode=page] li{padding-inline:2px;gap:2px}
  /* Long routes in a single narrow row already show each missing suit in
     step order. Drop the duplicate breakdown before giving up the controls. */
  .routes[data-tight] .route-need,.routes[data-tight] .step-sep{display:none}
  .routes[data-tight] .need-total{display:inline}
  .routes[data-tight] .route-status{display:inline-flex}
  .routes[data-tight][data-single] .route-mode,.routes[data-tight][data-single] .route-no{display:none}
  .routes[data-tight] .route-picker{gap:0}
  .routes[data-brief] .route-auto{padding:0 2px}
  .routes[data-brief] button.forecast-button{padding:0 2px 0 5px}
  .routes[data-brief] .city-link::after{display:none}
  button.city-overview{position:absolute;min-height:28px;padding:3px 8px;gap:7px;
    color:var(--sgs-text,#eee3cc);background:var(--sgs-surface,#252721);
    font:calc(13px + var(--sgs-font-offset,0px))/1.4 var(--sgs-font,sans-serif)}
  ${guideStyles}
  .slot[data-hit]{animation:peixiu-hit-pulse 1.5s ease-in-out infinite}
  @keyframes peixiu-hit-pulse{
    0%,100%{border-color:var(--sgs-accent,#d7b66d);
      background:color-mix(in srgb,var(--sgs-accent,#d7b66d) 16%,var(--sgs-surface,#252721))}
    50%{border-color:color-mix(in srgb,var(--sgs-accent,#d7b66d) 55%,var(--sgs-text,#eee3cc));
      background:color-mix(in srgb,var(--sgs-accent,#d7b66d) 26%,var(--sgs-surface,#252721))}
  }
  @media (prefers-reduced-motion:reduce){
    .slot[data-hit]{animation:none;border-color:var(--sgs-accent,#d7b66d);
      background:color-mix(in srgb,var(--sgs-accent,#d7b66d) 34%,var(--sgs-surface,#252721));
      box-shadow:0 0 0 2px color-mix(in srgb,var(--sgs-accent,#d7b66d) 85%,transparent)}
  }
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

const width = box => box.right - box.left;
const height = box => box.bottom - box.top;
const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

export function mapBoxes(window, map) {
  // Measure the occupied cells. The native grid root includes empty rows and columns.
  const cells = (map.boardCellSlots || []).map(node => nativeBox(window, node)).filter(Boolean);
  const board = cells.length ? {
    left: Math.min(...cells.map(box => box.left)), right: Math.max(...cells.map(box => box.right)),
    top: Math.min(...cells.map(box => box.top)), bottom: Math.max(...cells.map(box => box.bottom)),
  } : nativeBox(window, map.boardRoot) ?? nativeBox(window, map.panel);
  const table = nativeBox(window, map, 0, 0, map.getTableViewportWidth?.() ?? map.width, map.height);
  if (!board || !table) return null;
  return { board, table, city: nativeBox(window, map.cityNameRoot), map };
}

function rotateBox(box, turn) {
  if (turn === 90) return { left: -box.bottom, right: -box.top, top: box.left, bottom: box.right };
  if (turn === 270) return { left: box.top, right: box.bottom, top: -box.right, bottom: -box.left };
  if (turn === 180) return { left: -box.right, right: -box.left, top: -box.bottom, bottom: -box.top };
  return box;
}

export function placeSuits({ table, confirm, turn = 0, controls = [] }, viewport, obstacles) {
  const orient = box => rotateBox(box, (360 - turn) % 360);
  const area = orient(table), ok = orient(confirm);
  const initial = Math.round(Math.max(26, Math.min(39, width(area) / 16)));
  const right = Math.floor(ok.left - POSITION_GAP);
  const occupied = [...obstacles, ...controls].map(orient);
  function row(size, top, bounds) {
    const gap = size < 30 ? 3 : BUTTON_GAP;
    const span = size * SUITS.length + gap * (SUITS.length - 1);
    const edge = bounds === area ? right : Math.floor((area.left + area.right + span) / 2);
    const blockers = occupied.filter(box => box.top < top + size && box.bottom > top);
    const edges = [edge, ...blockers.map(box => Math.floor(box.left - gap)).filter(x => x < edge)]
      .sort((a, b) => b - a);
    for (const x of edges) {
      const slot = { left: x - span, right: x, top, bottom: top + size };
      if (!panelFits(slot, bounds) || blockers.some(box => overlaps(slot, box))) continue;
      const box = rotateBox(slot, turn);
      if (panelFits(box, viewport)) return { left: box.left, top: box.top, size, gap, vertical: turn % 180 !== 0 };
    }
    return null;
  }
  const inline = size => row(size, Math.round((ok.top + ok.bottom - size) / 2), area);
  const original = inline(initial);
  if (original) return original;
  // In a letterboxed window the space below the canvas can hold full-size buttons.
  const gutter = { ...area, top: Math.ceil(area.bottom + POSITION_GAP), bottom: orient(viewport).bottom };
  const size = Math.min(39, Math.floor(height(gutter)));
  const below = size >= 26 && row(size, gutter.top, gutter);
  if (below) return below;
  for (let smaller = initial - 1; smaller >= 24; smaller--) {
    const fit = inline(smaller);
    if (fit) return fit;
  }
  return null;
}

const lower = (box, dy) => box && ({ ...box, top: box.top + dy, bottom: box.bottom + dy });

function placeRoutes(routes, board, table, viewport, obstacles, city, movable) {
  const rect = routes.getBoundingClientRect();
  const panelWidth = Math.ceil(rect.width || routes.offsetWidth);
  const panelHeight = Math.ceil(rect.height || routes.offsetHeight);
  if (panelWidth > width(table) || routes.scrollWidth > routes.clientWidth + 1) return null;
  const margin = Math.min(BUTTON_GAP, Math.floor((width(table) - panelWidth) / 2));
  const left = Math.max(Math.ceil(table.left + margin), Math.min(Math.floor(table.right - panelWidth - margin),
    Math.round((board.left + board.right - panelWidth) / 2)));
  const bottom = Math.floor(board.top - POSITION_GAP);
  const box = { left, right: left + panelWidth, top: bottom - panelHeight, bottom };
  const area = { left: Math.max(table.left, viewport.left), right: Math.min(table.right, viewport.right),
    top: viewport.top, bottom: Math.min(table.bottom, viewport.bottom) };
  const clear = candidate => panelFits(candidate, area) && !(city && overlaps(candidate, city))
    && !obstacles.some(other => overlaps(candidate, other));
  if (box.top >= table.top && clear(box)) return { ...box, dy: 0 };
  const gutter = lower(box, Math.floor(table.top - POSITION_GAP) - box.bottom);
  if (clear(gutter)) return { ...gutter, dy: 0 };
  // The stamp moves with the cells. Leave it visible even when the board shifts down.
  if (city && overlaps(box, city)) {
    const x = city.left < (board.left + board.right) / 2
      ? Math.ceil(city.right + BUTTON_GAP) : Math.floor(city.left - BUTTON_GAP - panelWidth);
    box.left = x;
    box.right = x + panelWidth;
  }
  // Off-centre maps may put one end of the strip over a side portrait.
  // Clamp before finding a free row beneath the top portraits.
  if (routes.hasAttribute('data-tight')) {
    for (const other of obstacles) {
      if (!other.portrait || !overlaps(box, other)) continue;
      if (other.right <= board.left) box.left = Math.ceil(other.right + BUTTON_GAP);
      else if (other.left >= board.right) box.left = Math.floor(other.left - BUTTON_GAP - panelWidth);
      box.right = box.left + panelWidth;
    }
  }
  if (clear(box)) return { ...box, dy: 0 };
  if (!movable || box.left < area.left || box.right > area.right || (city && overlaps(box, city))) return null;
  // Try the first free strip below the portraits. The seal follows the board.
  let top = Math.max(box.top, Math.ceil(area.top));
  for (const other of [...obstacles].sort((a, b) => a.top - b.top)) {
    if (overlaps({ ...box, top, bottom: top + panelHeight }, other)) top = Math.ceil(other.bottom + BUTTON_GAP);
  }
  const dy = top - box.top;
  const moved = lower(board, dy), seal = lower(city, dy);
  if (dy <= 0 || moved.bottom + POSITION_GAP > area.bottom || (seal && seal.bottom > area.bottom)) return null;
  const swept = { ...board, bottom: moved.bottom + POSITION_GAP };
  if (obstacles.some(other => overlaps(swept, other) || (seal && overlaps(seal, other)))) return null;
  return { ...lower(box, dy), dy };
}

function fitRoutes(routes, count, board, table, viewport, obstacles, city, movable) {
  const modes = ['', 'compact'];
  if (table.top - viewport.top > POSITION_GAP) modes.push('wrap');
  if (count > 1) modes.push('inline', 'page');
  modes.push('brief', 'symbols');
  if (table.top - viewport.top > POSITION_GAP) modes.push('wrap-brief');
  modes.push('tight');
  for (const mode of modes) {
    const symbols = mode === 'symbols' || mode === 'wrap-brief' || mode === 'tight';
    const brief = mode === 'brief' || symbols;
    const wrap = mode === 'wrap' || mode === 'wrap-brief';
    if (mode) routes.dataset.mode = wrap ? 'wrap' : brief ? (count > 1 ? 'page' : 'compact') : mode;
    else delete routes.dataset.mode;
    routes.toggleAttribute('data-brief', brief);
    routes.toggleAttribute('data-symbols', symbols);
    routes.toggleAttribute('data-tight', mode === 'tight');
    routes.style.width = wrap ? `${Math.floor(width(table)) - 8}px` : '';
    const fit = placeRoutes(routes, board, table, viewport, obstacles, city, movable);
    if (fit) return fit;
  }
  return null;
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
  const reportRoutes = reportPanelOverflow(ctx), reportSuits = reportPanelOverflow(ctx);
  const make = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content) node.textContent = content;
    return node;
  };
  const host = make('div');
  host.dataset.sgsPeixiu = '';
  host.dataset.sgsToolbox = 'peixiu';
  const shadow = host.attachShadow({ mode: 'open' });
  const routes = make('section', 'routes'), suits = make('div', 'suits'), locks = make('div');
  const guide = createGuide(ctx, routes, make);
  const draw = createMapPath(ctx);
  const forecast = make('button', 'forecast-button', '回合末');
  forecast.type = 'button';
  forecast.setAttribute('aria-controls', guide.panel.id);
  forecast.setAttribute('aria-expanded', 'false');
  const overview = make('button', 'city-overview');
  const progress = make('span', 'route-status');
  overview.append(progress, make('span', 'city-link', '回合末'));
  overview.type = 'button';
  overview.hidden = true;
  overview.setAttribute('aria-controls', guide.panel.id);
  overview.setAttribute('aria-expanded', 'false');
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
  shadow.append(make('style', '', styles), routes, overview, suits, locks, guide.panel);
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
  let shift = null;
  function restoreMap() {
    if (!shift) return;
    for (const layer of shift.layers) {
      if (!layer.destroyed && layer.y === shift.target) layer.y = shift.origin;
    }
    shift = null;
    layoutKey = '';
  }
  scope.add(restoreMap);
  let list, currentPlan, pathBoxes, detailedRows = [];
  let currentIndex = 0, preview = null;
  function renderPath() {
    const detail = detailedRows[currentIndex];
    draw(pathBoxes, detail?.trace, preview ? Number(preview.dataset.step) : 0);
  }
  scope.listen(forecast, 'click', () => {
    const detail = detailedRows[currentIndex];
    if (detail) guide.show({ ...detail, head: forecast });
  });
  scope.listen(overview, 'click', () => {
    if (!overview.hidden) guide.show({ head: overview, guide: currentPlan.guide, status: progress.textContent });
  });
  const picker = make('div', 'route-picker');
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', '切换地图走法');
  const auto = make('button', 'route-auto', '自动');
  auto.type = 'button';
  auto.title = '自动推荐缺牌最少的方案，临时跟随手牌';
  auto.setAttribute('aria-label', '自动推荐路线');
  let chosen = null, focused = -1;
  function showRoute(index, rebuilt = false) {
    const changed = index !== currentIndex || rebuilt;
    currentIndex = index;
    routes.toggleAttribute('data-manual', !!chosen);
    auto.setAttribute('aria-pressed', String(!chosen));
    preview?.removeAttribute('data-preview');
    preview = null;
    detailedRows.forEach(({ row, button, head, mode }, i) => {
      row.toggleAttribute('data-current', i === index);
      button.toggleAttribute('data-current', i === index);
      const pinned = !!chosen && i === index;
      mode.textContent = pinned ? '已选' : '方案';
      button.setAttribute('aria-pressed', String(pinned));
      head.setAttribute('aria-pressed', String(pinned));
    });
    if (changed) guide.refresh({ ...detailedRows[index], head: forecast });
    renderPath();
  }
  scope.listen(auto, 'click', () => {
    chosen = null;
    showRoute(Math.max(0, focused));
  });
  scope.listen(routes, 'click', event => {
    const row = event.target.closest('li');
    const index = detailedRows.findIndex(entry => entry.row === row || entry.button === event.target);
    if (index < 0) return;
    chosen = detailedRows[index].path;
    showRoute(index);
    previewStep(event.target.closest('.slot'));
  });
  scope.listen(routes, 'keydown', event => {
    const slot = event.target.closest('.slot');
    if (!slot || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const slots = [...slot.closest('li').querySelectorAll('.slot')];
    const i = event.key === 'Home' ? 0 : event.key === 'End' ? slots.length - 1
      : slots.indexOf(slot) + (event.key === 'ArrowLeft' ? -1 : 1);
    slots[i]?.focus({ preventScroll: true });
  });
  function previewStep(slot) {
    if (preview === slot) return;
    preview?.removeAttribute('data-preview');
    preview = slot;
    if (preview) preview.setAttribute('data-preview', '');
    renderPath();
  }
  scope.listen(routes, 'pointerover', event => {
    if (event.pointerType === 'touch') return;
    const slot = event.target.closest('li[data-current] .slot');
    previewStep(slot);
  });
  scope.listen(routes, 'focusin', event => {
    const slot = event.target.closest('li[data-current] .slot');
    if (slot) previewStep(slot);
  });
  scope.listen(routes, 'focusout', event => {
    if (event.target === preview) previewStep(null);
  });
  scope.listen(routes, 'pointerleave', event => {
    if (event.pointerType !== 'touch') previewStep(null);
  });
  let suitAnchorKey = '', lockedSuitFit = null;

  function updateRoutes(boxes, plan, count, battleBoxes, routePicks, activeFocus = null) {
    // Keep the incomplete path hidden. City skills can still be inspected
    // without offering any of its cards or shifting the native board.
    if (boxes?.board && count && plan?.covered < count && plan.guide?.cities.length) {
      pathBoxes = null;
      draw();
      if (plan !== currentPlan) {
        guide.hide();
        chosen = null;
        currentPlan = plan;
        layoutKey = '';
        progress.textContent = `未绘 ${count}`;
        overview.title = '暂无全绘路线，查看回合末候选技能';
      }
      return layoutStrip(overview, boxes, battleBoxes, 'cities', 0);
    }
    if (!boxes?.board || !count || plan?.covered !== count || !routePicks?.length) {
      pathBoxes = null;
      draw();
      guide.hide();
      restoreMap();
      overview.hidden = true;
      routes.hidden = true; layoutKey = ''; reportRoutes(false); return;
    }
    pathBoxes = boxes;
    const { picks, paths, order } = orderRoutes(plan.paths, routePicks);
    const canWalk = picks.map(playable);
    const key = JSON.stringify(picks.map(route => route.map(({ id, label, aria, missing }) => [id, label, aria, missing])));
    if (plan !== currentPlan || key !== routeKey) {
      if (plan !== currentPlan) {
        guide.hide();
        chosen = plan.preferred ?? null;
      }
      currentPlan = plan;
      layoutKey = '';
      routeKey = key;
      routes.replaceChildren();
      picker.replaceChildren();
      focused = -1;
      list = make('ol');
      detailedRows = [];
      list.setAttribute('role', 'list');
      list.toggleAttribute('data-has-playable', canWalk.some(Boolean));
      const needs = picks.map(missingSuits);
      picks.forEach((route, index) => {
        const row = make('li');
        const number = String(index + 1);
        const badge = make('span', 'route-no', number);
        badge.setAttribute('aria-hidden', 'true');
        const { missing, full, groups } = needs[index];
        const status = canWalk[index] ? '可走' : `缺${missing}`;
        row.toggleAttribute('data-playable', canWalk[index]);
        row.setAttribute('aria-label', `路线${number}（${status}）：${route.map(pick => pick.aria).join('、')}`);
        const button = make('button', '', number);
        button.type = 'button';
        button.title = `选定方案 ${number}，${missing ? '缺可出的' + full : status}。点「自动」恢复推荐`;
        button.setAttribute('aria-label', `选定方案${number}，${status} ${full}`);
        picker.append(button);
        const trace = plan.traces?.[order[index]];
        const head = make('button', 'route-head');
        const mode = make('span', 'route-mode', '方案');
        const summary = make('span', 'route-summary');
        const label = make('span', 'route-status', missing ? '缺' : status);
        summary.append(label);
        if (missing) {
          label.append(make('span', 'need-total', String(missing)));
          const need = make('span', 'route-need');
          need.setAttribute('aria-hidden', 'true');
          for (const { direction, count } of groups) {
            const group = make('span', 'need-group');
            const suit = make('span', 'need-suit', direction.symbol);
            suit.classList.toggle('red', direction.suit <= 2);
            group.append(suit);
            if (count) group.append(make('span', 'need-count', count));
            need.append(group);
          }
          summary.append(need);
        }
        head.type = 'button';
        head.title = button.title;
        head.setAttribute('aria-label', button.getAttribute('aria-label'));
        head.append(mode, badge, summary);
        const steps = make('span', 'route-steps');
        const end = make('span', 'route-end');
        route.forEach((pick, step) => {
          const group = make('span', 'route-step');
          const slot = make('button', 'slot');
          slot.type = 'button';
          slot.tabIndex = step === 0 ? 0 : -1;
          if (step === 0) detailedRows.push({ row, button, head, mode, path: paths[index], trace, guide: plan.guide,
            route, number, status, firstSlot: slot, firstPick: pick });
          const direction = DIRECTIONS[pick.suit - 1];
          slot.dataset.step = String(step);
          slot.setAttribute('aria-label', `方案${number}第${step + 1}步，${pick.aria}，向${direction.compass}，选定并预览`);
          slot.classList.toggle('red', pick.suit <= 2);
          slot.classList.toggle('missing', pick.missing);
          slot.toggleAttribute('data-first-step', step === 0 && !pick.missing);
          slot.title = pick.aria;
          slot.append(make('span', 'slot-suit', pick.symbol));
          if (pick.rank) slot.append(make('span', 'slot-rank', pick.rank));
          if (!pick.missing && (pick.shortName || pick.name)) slot.append(make('span', 'slot-name', pick.shortName || pick.name));
          if (step > 0) {
            const gap = make('span', 'step-sep');
            gap.setAttribute('aria-hidden', 'true');
            group.append(gap);
          }
          group.append(slot);
          if (step >= route.length - 2 && step > 0) end.append(group);
          else steps.append(group);
        });
        if (end.firstChild) steps.append(end);
        row.append(head, steps);
        list.append(row);
      });
      const actions = make('div', 'route-actions');
      routes.toggleAttribute('data-single', paths.length === 1);
      actions.append(auto);
      routes.append(picker, list, actions);
      if (plan.guide) {
        forecast.title = '回合末技能预览 · ' + forecastHint(plan.guide.candidates?.length);
        actions.append(forecast);
      }
      if (!paths.includes(chosen)) chosen = null;
      showRoute(chosen ? paths.indexOf(chosen) : 0, true);
    }
    let firstHit = -1;
    for (const [index, { row, firstSlot, firstPick }] of detailedRows.entries()) {
      const isHit = Boolean(!firstPick.missing && activeFocus
        && (activeFocus.ids.has(firstPick.id) || activeFocus.suits.has(firstPick.suit)));
      row.toggleAttribute('data-hit', isHit);
      firstSlot.toggleAttribute('data-hit', isHit);
      if (isHit && firstHit === -1) firstHit = index;
    }
    list.toggleAttribute('data-has-hit', firstHit !== -1);
    if (focused !== firstHit) {
      focused = firstHit;
      if (!chosen && Math.max(0, focused) !== currentIndex) showRoute(Math.max(0, focused));
    }
    layoutStrip(routes, boxes, battleBoxes, key, picks.length);
    renderPath();
  }

  function layoutStrip(strip, boxes, battleBoxes, key, count) {
    const { map, table } = boxes;
    const layers = [map?.boardLayer, map?.selfLayer, map?.boardEffectLayer];
    const scale = map && !canvasTurn(window) ? height(table) / map.height : 0;
    // Native layout can reset the roots between frames. Never add a second offset.
    if (shift && (map !== shift.map || layers.some((layer, i) => layer !== shift.layers[i]
      || layer.destroyed || layer.y !== shift.target))) restoreMap();
    const applied = shift ? (shift.target - shift.origin) * scale : 0;
    const board = lower(boxes.board, -applied), city = lower(boxes.city, -applied);
    const movable = Number.isFinite(scale) && scale > 0 && layers.every(layer => layer && !layer.destroyed
      && layer.parent === map && Number.isFinite(layer.y) && layer.y === layers[0].y);
    const obstacles = [...battleBoxes, suits.hidden ? null : suits.getBoundingClientRect()].filter(Boolean);
    const core = document.querySelector('[data-sgs-toolbox="core"]');
    const offset = core?.style.getPropertyValue('--sgs-font-offset') || '0px';
    const viewport = panelViewport(window);
    const geometry = [viewport, board, table, city, ...obstacles].filter(Boolean)
      .flatMap(({ left, top, right, bottom }) => [left, top, right, bottom].map(value => Math.round(value * 1024)));
    const layout = [key, offset, movable, scale, ...geometry].join('|');
    if (layout === layoutKey) return;
    restoreMap();
    layoutKey = layout;
    if (host.style.getPropertyValue('--sgs-font-offset') !== offset) host.style.setProperty('--sgs-font-offset', offset);
    routes.hidden = strip !== routes;
    overview.hidden = strip !== overview;
    const fit = strip === overview ? placeRoutes(strip, board, table, viewport, obstacles, city, false)
      : fitRoutes(strip, count, board, table, viewport, obstacles, city, movable);
    if (fit?.dy) {
      const origin = layers[0].y, target = origin + fit.dy / scale;
      shift = { map, layers, origin, target };
      for (const layer of layers) layer.y = target;
    }
    if (fit) {
      position(strip, fit.left, fit.top);
      const seal = lower(city, fit.dy);
      guide.layout({ viewport, table, city: seal, board: lower(board, fit.dy), suits: suits.hidden ? null : suits.getBoundingClientRect(),
        obstacles: seal ? [...obstacles, seal] : obstacles });
    } else {
      guide.hide();
      strip.hidden = true;
    }
    reportRoutes(!fit);
  }

  function updateSuits(geometry, cards, locked, map, obstacles = []) {
    if (!geometry) { suits.hidden = true; reportSuits(false); return; }
    const viewport = panelViewport(window);
    const anchor = [geometry.turn, geometry.scaleKey, ...Object.values(geometry.table), ...Object.values(viewport)].join('|');
    if (anchor !== suitAnchorKey || !lockedSuitFit) {
      suitAnchorKey = anchor;
      lockedSuitFit = placeSuits(geometry, viewport, [map?.board, map?.city, ...obstacles].filter(Boolean));
    }
    const fit = lockedSuitFit;
    const span = fit && fit.size * SUITS.length + fit.gap * (SUITS.length - 1);
    const visible = Boolean(fit && panelFits({ left: fit.left, top: fit.top,
      right: fit.left + (fit.vertical ? fit.size : span), bottom: fit.top + (fit.vertical ? span : fit.size) }, viewport));
    suits.hidden = !visible;
    reportSuits(!visible);
    if (!visible) return;
    const { left, top, size, gap, vertical } = fit;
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
  const chosenTrace = () => chosen && detailedRows[currentIndex]?.trace;
  return { updateRoutes, updateSuits, updateLocks, canPick, chosenTrace, suitHit(event) {
    const control = event.composedPath().find(node => buttons.has(node));
    return canPick(control) ? { control, suit: buttons.get(control) } : null;
  } };
}
