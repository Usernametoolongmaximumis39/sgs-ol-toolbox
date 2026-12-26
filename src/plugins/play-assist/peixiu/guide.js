import { forecastHint } from './forecast.js';

export const guideStyles = `
  .city-guide{box-sizing:border-box;position:absolute;display:flex;flex-direction:column;
    pointer-events:auto;overflow:hidden;border-radius:8px;color:var(--sgs-text,#eee3cc);
    background:var(--sgs-surface,#252721);border:1px solid var(--sgs-border,#685535);
    box-shadow:0 5px 18px rgba(0,0,0,.3);font-size:calc(13px + var(--sgs-font-offset,0px));line-height:1.5}
  .city-guide header{display:flex;align-items:center;gap:6px;padding:3px 5px 3px 11px;flex:none;
    border-bottom:1px solid var(--sgs-border,#685535)}
  .city-guide header strong{flex:1;color:var(--sgs-accent,#d7b66d);white-space:nowrap}
  .city-guide button{background:transparent;color:inherit;font:20px/1 sans-serif;cursor:pointer;
    border:0;border-radius:5px;flex:none;width:28px;height:28px;padding:0}
  .city-guide .views{flex:none;display:flex;gap:2px}
  .city-guide .views button{width:auto;font:inherit;padding:0 6px;white-space:nowrap}
  .city-guide .views button[aria-pressed=true]{color:var(--sgs-accent,#d7b66d);background:var(--sgs-selected,#4b422d);
    box-shadow:inset 0 -2px var(--sgs-accent,#d7b66d)}
  .city-guide button:hover{background:var(--sgs-selected,#4b422d)}
  .city-guide :focus-visible{outline:2px solid var(--sgs-accent,#d7b66d);outline-offset:-2px}
  .city-scroll{min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:4px 10px 7px}
  .city-scroll p{margin:0;overflow-wrap:anywhere}
  .city-scroll .forecast-summary{padding:2px 0 4px;font-weight:600;color:var(--sgs-accent,#d7b66d)}
  .city-scroll .forecast-note{padding-top:5px;font-size:.92em;color:var(--sgs-muted,var(--sgs-text,#eee3cc))}
  .city-skill small{color:var(--sgs-accent,#d7b66d)}
  .city-skill{display:grid;grid-template-columns:minmax(3em,max-content) minmax(0,1fr);gap:6px;padding:3px 0;overflow-wrap:anywhere}
  .city-skill+.city-skill{border-top:1px solid color-mix(in srgb,var(--sgs-border,#685535) 45%,transparent)}
  .city-skill small{display:block;white-space:nowrap;font-size:.92em}
  .city-skill b{margin-right:.55em}
  .city-skill .instant{color:var(--sgs-muted,var(--sgs-text,#eee3cc));font-size:.92em}
  .city-guide[data-narrow] header{padding:2px 4px;gap:3px}
  .city-guide[data-narrow] header strong{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .city-guide[data-narrow] .views{flex:1}
  .city-guide[data-narrow] .views button{flex:1;padding:0 2px}
  .city-guide[data-short] header{padding-block:0}
  .city-guide[data-short] .city-scroll{padding:1px 7px 4px;line-height:1.35}
  .city-guide[data-short] .forecast-summary,.city-guide[data-short] .city-skill{padding:1px 0}
  .city-guide[data-short] .city-skill p{display:inline;margin-left:.4em}
`;

// A single slide can pass several cities, including in reverse grid order.
export function routeCities(cities, trace) {
  const rest = new Map(cities.map(city => [city.cell, city]));
  const rows = [];
  trace.forEach((step, index) => {
    for (const id of step.cities) {
      if (rest.has(id)) rows.push({ city: rest.get(id), step: index + 1 });
      rest.delete(id);
    }
  });
  for (const city of rest.values()) rows.push({ city, step: null });
  return rows;
}

// Search the gaps between the actual native controls. A whole side can be
// occupied by an avatar even when the space above or below it is usable.
function placeGuide({ viewport, table, board, city, suits, obstacles }, strip) {
  const gap = 5;
  const left = Math.ceil(Math.max(table.left, viewport.left)) + gap;
  const right = Math.floor(Math.min(table.right, viewport.right)) - gap;
  const top = Math.ceil(viewport.top) + gap, bottom = Math.floor(viewport.bottom) - gap;
  const center = (strip.left + strip.right) / 2;
  const blocked = [...new Set([board, city, suits, strip, ...obstacles].filter(Boolean))].map(box => ({
    left: Math.floor(box.left) - gap, right: Math.ceil(box.right) + gap,
    top: Math.floor(box.top) - gap, bottom: Math.ceil(box.bottom) + gap, portrait: box.portrait,
  })).filter(b => b.left < right && b.right > left && b.top < bottom && b.bottom > top)
    .sort((a, b) => a.left - b.left);

  function findSpace(boxes) {
    let best;
    const starts = new Set([top, ...boxes.map(b => b.bottom).filter(y => y > top)]);
    const ends = new Set([bottom, ...boxes.map(b => b.top).filter(y => y < bottom)]);
    for (const start of starts) for (const end of ends) {
      const height = Math.min(370, end - start);
      if (height < 70) continue;
      const y = Math.max(start, Math.min(end - height, Math.round(strip.top)));
      let from = left;
      function consider(to) {
        const width = Math.min(410, to - from);
        if (width < 196) return;
        const x = Math.max(from, Math.min(to - width, Math.round(center - width / 2)));
        // Compare the space available for descriptions after the step labels
        // and tabs, preferring a nearby panel for equal reading space.
        const area = (width - 60) * (height - 32);
        const distance = Math.abs(x + width / 2 - center) + Math.abs(y - strip.top);
        if (!best || area > best.area || (area === best.area && distance < best.distance)) {
          best = { x, y, width, height, area, distance };
        }
      }
      for (const box of boxes) {
        if (box.bottom <= start || box.top >= end) continue;
        consider(box.left);
        from = Math.max(from, box.right);
        if (from >= right) break;
      }
      consider(right);
    }
    return best;
  }
  // On a very short eight-player table only the portraits may be covered.
  // The grid, stamp, route picker, hand and action controls stay usable.
  return findSpace(blocked) || findSpace(blocked.filter(b => !b.portrait));
}

// This is a read-only itinerary. The native skill-choice window submits a
// choice to the game, so it must never be opened for a preview.
export function createGuide({ document, scope }, routes, make) {
  const panel = make('section', 'city-guide');
  panel.id = 'peixiu-city-guide';
  panel.hidden = true;
  panel.setAttribute('aria-labelledby', 'peixiu-city-title');
  const header = make('header'), title = make('strong'), close = make('button', '', '×');
  title.id = 'peixiu-city-title';
  close.type = 'button';
  close.title = '收起回合末预览';
  close.setAttribute('aria-label', close.title);
  const views = make('div', 'views'), skills = make('button', '', '现在结束'), steps = make('button', '', '继续绘制');
  views.setAttribute('role', 'group');
  views.setAttribute('aria-label', '茂著回合末技能预览');
  skills.type = steps.type = 'button';
  views.append(skills, steps);
  header.append(title, views, close);
  const body = make('div', 'city-scroll');
  body.tabIndex = 0;
  const bonuses = make('div', 'unlocked'), future = make('div', 'upcoming');
  body.append(bonuses, future);
  panel.append(header, body);
  let anchor, bounds;
  function selectView(showSteps) {
    bonuses.hidden = showSteps;
    future.hidden = !showSteps;
    skills.setAttribute('aria-pressed', String(!showSteps));
    steps.setAttribute('aria-pressed', String(showSteps));
    body.scrollTop = 0;
    layout(bounds);
  }
  scope.listen(skills, 'click', () => selectView(false));
  scope.listen(steps, 'click', () => selectView(true));
  function hide(returnFocus = false) {
    if (!anchor) return;
    panel.hidden = true;
    anchor.setAttribute('aria-expanded', 'false');
    if (returnFocus) anchor.focus({ preventScroll: true });
    anchor = null;
  }
  scope.listen(close, 'click', () => hide(true));
  scope.listen(document, 'keydown', event => {
    if (!anchor || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    hide(true);
  }, true);
  scope.listen(document, 'pointerdown', event => {
    if (anchor && !event.composedPath().some(node => node === panel || node === routes || node === anchor)) hide();
  }, true);

  function layout(next) {
    bounds = next;
    if (!anchor || !bounds) return;
    const fit = placeGuide(bounds, (routes.hidden ? anchor : routes).getBoundingClientRect());
    if (!fit) { hide(); return; }
    const { x, y, width, height } = fit;
    panel.toggleAttribute('data-narrow', width < 300 && !views.hidden);
    panel.toggleAttribute('data-short', height < 150);
    panel.style.width = width + 'px';
    panel.style.maxHeight = height + 'px';
    panel.style.left = x + 'px';
    panel.style.top = y + 'px';
  }

  function render({ head, guide, trace = [], number, status }, showSteps) {
    if (anchor && anchor !== head) anchor.setAttribute('aria-expanded', 'false');
    anchor = head;
    head.setAttribute('aria-expanded', 'true');
    title.textContent = '回合末 · 茂著';
    title.title = `${title.textContent}　${status}`;
    const candidates = guide.candidates || [];
    const next = routeCities(guide.cities, trace).filter(({ city }) => !city.drawn
      && !candidates.some(c => c.source === guide.name && c.cell === city.cell));
    const count = candidates.length;
    bonuses.replaceChildren(make('p', 'forecast-summary', count ? forecastHint(count) : '暂无已知候选'));
    if (count === 3 && next.length) {
      bonuses.append(make('p', 'threshold', '再绘一城将随机出 3 项，当前技能可能不再出现。'));
    }
    function entry(parent, city, label) {
      const item = make('div', 'city-skill');
      const info = make('div');
      info.append(make('b', '', city.name));
      if (parent === future && city.effect) info.append(make('span', 'instant', '绘制时' + city.effect));
      if (city.source && city.source !== guide.name && !city.province) info.append(make('span', 'instant', city.source));
      info.append(make('p', '', city.desc));
      item.append(make('small', '', label), info);
      parent.append(item);
    }
    for (const city of candidates) {
      entry(bonuses, city, city.inferred ? '推测' : city.source !== guide.name ? '前图' : city.province ? '本州' : '已绘');
    }
    bonuses.append(make('p', 'forecast-note', '按本回合见过的地图估算，实际以游戏选项为准。'));
    const threshold = next[3 - count];
    const hint = threshold ? (threshold.step ? `第${threshold.step}步起随机出 3 项`
      : `再绘 ${4 - count} 城将随机出 3 项`) : `每绘一城增加一项候选`;
    future.replaceChildren(make('p', 'forecast-summary', (number ? `路线 ${number} · ` : '') + hint));
    for (const { city, step } of next) entry(future, city, step ? `第${step}步` : '未绘');
    future.append(make('p', 'forecast-note', '全绘后展开新图，新州技能也会加入候选。'));
    views.hidden = !next.length;
    panel.hidden = false;
    selectView(showSteps && !views.hidden);
  }
  function show(detail) {
    if (anchor === detail.head) { hide(); return; }
    render(detail, false);
    if (!panel.hidden && anchor.matches(':focus')) (views.hidden ? body : skills).focus({ preventScroll: true });
  }
  function refresh(detail) {
    if (!anchor) return;
    render(detail, !future.hidden);
  }
  return { panel, show, refresh, hide, layout };
}
