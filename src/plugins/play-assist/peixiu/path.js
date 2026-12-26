// The native board already applies its own perspective, animation and scale.
// Work in slot coordinates so the path follows the tiles, including on resize.
export function pathEdges(trace) {
  const edges = [];
  const lanes = new Map();
  trace.forEach(({ segments }, step) => {
    for (const { from, cells, arrow } of segments) {
      let id = from;
      cells.forEach((to, i) => {
        const key = Math.min(id, to) * 26 + Math.max(id, to);
        const lane = lanes.get(key) || [];
        edges.push({ from: id, to, step, auto: !!arrow, first: !arrow && !i, lane, index: lane.length });
        lane.push(step);
        lanes.set(key, lane);
        id = to;
      });
    }
  });
  return edges;
}

// A route can cross the same border four times. Reserve one lane per
// direction and let a card preview replace the earlier pass in that lane.
export function visibleEdges(edges, active) {
  const visible = new Map();
  for (const edge of edges) {
    const key = edge.from * 26 + edge.to;
    if (!visible.has(key) || (edge.step === active && visible.get(key).step !== active)) visible.set(key, edge);
  }
  return [...visible.values()].sort((a, b) => Number(a.step === active) - Number(b.step === active));
}

const PREVIEW_ALPHA = [.58, .36];
const MAX_PREVIEW_EDGES = 6;

function drawEdge(g, a, b, edge, scale, preview, returning) {
  const { auto, lane } = edge;
  const w = a.width, h = a.height;
  const x = a.x + w / 2, y = a.y + h / 2;
  const dx = b.x + b.width / 2 - x, dy = b.y + b.height / 2 - y;
  const length = Math.hypot(dx, dy);
  if (!length || !(w > 0 && h > 0)) return;
  const ux = dx / length, uy = dy / length;
  const size = Math.min(h / 3, Math.max(8, 6 / scale)) * (preview ? .7 : 1);
  const fraction = returning ? -.5 : lane.length > 1 ? (edge.from < edge.to ? .5 : -.5) : 0;
  // City medallions occupy the middle third. Cross the seam between
  // adjacent tiles, keeping vertical arrows to one side of the artwork.
  const mx = x + dx / 2 + (uy ? w * (fraction ? fraction * .55 : .27) : 0);
  const my = y + dy / 2 + (ux ? h * fraction * .49 : 0);
  const span = length * (ux ? .22 : .3) * (preview ? .75 : 1);
  const tip = Math.min(span * .85, size * 1.25);
  const wing = tip * .65;
  const sx = mx - ux * span, sy = my - uy * span;
  const tx = mx + ux * span, ty = my + uy * span;
  const ink = preview ? '#67441f' : auto ? '#fff3d2' : '#ffdc66';
  const border = '#653c12';
  const line = size * (auto ? .27 : .4);
  const stroke = Math.max(1.3, size * .15);
  const shaft = (start, end) => {
    const strokes = preview ? [[ink, line]] : [[border, line + stroke * 2], [ink, line]];
    for (const [color, width] of strokes) {
      g.drawLine(sx + ux * start, sy + uy * start, sx + ux * end, sy + uy * end, color, width);
    }
  };
  const body = 2 * span - tip * .75;
  if (auto) {
    shaft(0, body * .31);
    shaft(body * .55, body);
  } else shaft(0, body);
  g.drawPoly(tx, ty, [0, 0, -ux * tip - uy * wing, -uy * tip + ux * wing,
    -ux * tip + uy * wing, -uy * tip - ux * wing], ink, preview ? null : border, stroke);
}

export function createMapPath(ctx) {
  let sprite, lastTrace, lastKey;
  function clear() {
    if (sprite && !sprite.destroyed) sprite.destroy();
    sprite = lastTrace = lastKey = null;
  }
  ctx.scope.add(clear);
  return function show(boxes, trace, active = 0) {
    const map = boxes?.map, root = map?.boardRoot, slots = map?.boardCellSlots;
    const Sprite = ctx.window.Laya?.Sprite;
    const step = trace?.[active];
    if (!step || !root?.addChild || root.destroyed || !slots || !Sprite
      || map.isPlayingMoveTween || map.isScrollDisappearPlaying || map.manualMarkerPos) return clear();
    const scale = (boxes.table.right - boxes.table.left) / (map.getTableViewportWidth?.() || map.width) || 1;
    // A hidden future tile must never suppress the current move.
    const steps = [], geometry = [active, scale];
    for (const move of trace.slice(active, active + 1 + PREVIEW_ALPHA.length)) {
      const points = [move.from, ...move.cells].map(id => slots[id - 1]);
      if (points.some(n => !n || n.parent !== root || n.visible === false || n.destroyed)) break;
      steps.push(move);
      for (const n of points) geometry.push(n.x, n.y, n.width, n.height);
    }
    if (!steps.length) return clear();
    const key = geometry.join(',');
    if (!sprite || sprite.destroyed || sprite.parent !== root) {
      clear();
      sprite = new Sprite();
      sprite.name = 'sgs-peixiu-path';
      sprite.mouseEnabled = false;
      sprite.mouseThrough = true;
      root.addChild(sprite);
    } else if (lastTrace === trace && lastKey === key) return;
    const g = sprite.graphics;
    g.clear();
    // Compute lanes separately for each move. Future returns use the free
    // side of the seam without moving the current arrow or drawing over it.
    const seen = new Set();
    let left = MAX_PREVIEW_EDGES;
    for (const [i, move] of steps.entries()) {
      if (!left) break;
      const edges = visibleEdges(pathEdges([move]), 0)
        .filter(({ from, to }) => !seen.has(from * 26 + to));
      if (!edges.length) continue;
      if (i) {
        g.save();
        g.alpha(PREVIEW_ALPHA[i - 1]);
      }
      for (const edge of edges) {
        const { from, to } = edge;
        drawEdge(g, slots[from - 1], slots[to - 1], edge, scale, i > 0, seen.has(to * 26 + from));
        if (i && !--left) break;
      }
      if (i) g.restore();
      for (const { from, to } of edges) seen.add(from * 26 + to);
    }
    lastTrace = trace;
    lastKey = key;
  };
}
