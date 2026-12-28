import { CARD_SUITS } from '../../shared/card-miniatures.js';

// A local reading mode for the deck panel. The regular detail stays inline
// on old engines. In side view the same miniature nodes, including their
// tooltips, are presented once in a nonmodal top-layer popover.
export const DECK_READER_STYLES = `
.sgs-cards .sgs-card-deck-header{align-items:center;container-type:inline-size}
.sgs-cards .sgs-card-deck-header .sgs-card-deck-summary{margin-left:auto}
.sgs-cards .sgs-card-deck-header button.sgs-card-side-toggle{
 display:inline-flex;gap:4px;align-items:center;justify-content:center;flex:none;min-height:26px;
 margin:0;padding:2px 6px;border:0;border-radius:7px;color:var(--sgs-muted,#b7aa8c);
 background:transparent;box-shadow:none;font-size:calc(11px + var(--sgs-font-offset,0px)/2);line-height:1.35
}
.sgs-cards .sgs-card-deck-header button.sgs-card-side-toggle:is(:hover,[aria-pressed=true]){
 background:color-mix(in srgb,var(--sgs-accent,#dbba70) 13%,transparent);color:var(--sgs-accent,#dbba70)
}
.sgs-cards .sgs-card-side-toggle svg{width:14px;height:14px}
.sgs-cards .sgs-card-side-toggle:disabled{cursor:default;opacity:.5}
@container (max-width:237px){
 .sgs-cards .sgs-card-deck-header button.sgs-card-side-toggle{min-width:28px;padding-inline:2px}
 .sgs-cards .sgs-card-side-toggle svg{display:none}
}
.sgs-cards .sgs-card-reader[popover]{
 position:fixed;inset:auto;margin:0;padding:5px 11px 10px;box-sizing:border-box;
 color:var(--sgs-text,#eee3cc);background:var(--base,var(--sgs-bg,#211f1a));font:inherit;
 border-radius:15px;border:1px solid var(--sgs-border,#665b42);
 border-color:color-mix(in srgb,var(--sgs-border,#665b42) 64%,transparent);
 box-shadow:0 8px 26px #0004,0 2px 6px #0002;max-width:none;max-height:none;
 overflow:hidden;overscroll-behavior:contain;pointer-events:auto;container-type:inline-size
}
.sgs-cards .sgs-card-reader:popover-open{display:flex;flex-direction:column}
.sgs-cards .sgs-card-reader-head,.sgs-cards .sgs-card-reader-filter{
 display:flex;align-items:center;gap:5px;justify-content:space-between;flex:none
}
.sgs-cards .sgs-card-reader-head{margin:0 -5px 0 -4px}
.sgs-cards .sgs-card-reader button{border:0;min-height:30px;padding:3px 6px;border-radius:8px;line-height:1.4;color:var(--sgs-muted,#b7aa8c);background:transparent;box-shadow:none;font-size:calc(12px + var(--sgs-font-offset,0px)/2)}
.sgs-cards .sgs-card-reader button:hover{color:var(--sgs-accent,#dbba70);background:var(--sgs-raised,#383327)}
.sgs-cards .sgs-card-reader .sgs-card-reader-title{display:flex;align-items:center;gap:7px;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;min-width:0;flex:1;padding-left:4px;font-weight:650;font-size:calc(15px + var(--sgs-font-offset,0px));color:var(--sgs-text,#eee3cc)}
.sgs-cards .sgs-card-reader-title:before{content:"";width:6px;height:14px;background:radial-gradient(circle at center,currentColor 1px,transparent 1.4px) 0 0/3px 5px;color:var(--sgs-muted,#b7aa8c);opacity:.8;flex:none}
.sgs-cards .sgs-card-reader .sgs-card-reader-title:active{cursor:grabbing}
.sgs-cards .sgs-card-reader-title span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.sgs-cards .sgs-card-reader-close{display:grid;place-items:center;width:30px}
.sgs-cards .sgs-card-reader-close svg{width:16px;height:16px}
.sgs-cards .sgs-card-reader-head small{font-size:11px;color:var(--sgs-muted,#b7aa8c);white-space:nowrap}
.sgs-cards .sgs-card-reader-filter{padding:2px 0 6px}
.sgs-cards .sgs-card-reader-filter strong{color:var(--sgs-accent,#dbba70);font-variant-numeric:tabular-nums;white-space:nowrap;font-size:calc(13px + var(--sgs-font-offset,0px)/2)}
.sgs-cards .sgs-card-reader-filter strong:before{content:"未见";font-size:.88em;font-weight:500;color:var(--sgs-muted,#b7aa8c);margin-right:6px}
@container (max-width:228px){
 .sgs-cards .sgs-card-reader-filter strong:before{display:none}
}
.sgs-cards .sgs-card-reader-filter>div{display:flex;border-radius:9px;padding:2px;background:var(--layer,var(--sgs-surface,#2c2922))}
.sgs-cards .sgs-card-reader-filter button{min-height:26px;min-width:39px}
.sgs-cards .sgs-card-reader-filter button[aria-pressed=true]{background:var(--sheet,var(--sgs-raised,#383327));color:var(--sgs-accent,#dbba70);font-weight:650}
.sgs-cards .sgs-card-reader-suits{display:flex;gap:4px;flex:none;margin-bottom:6px}
.sgs-cards .sgs-card-reader-suits button{display:flex;align-items:center;justify-content:center;gap:5px;min-width:0;min-height:28px;padding:0;flex:1;box-shadow:inset 0 0 0 1px var(--line,var(--sgs-border,#665b42));color:var(--sgs-text,#eee3cc);font-variant-numeric:tabular-nums}
.sgs-cards .sgs-card-reader-suits button[aria-pressed=true]{box-shadow:inset 0 -2px var(--sgs-accent,#dbba70);background:color-mix(in srgb,var(--sgs-accent,#dbba70) 14%,transparent)}
.sgs-cards .sgs-card-reader-suits button[aria-pressed=false]:hover{background:var(--layer,var(--sgs-raised,#383327));color:var(--sgs-text,#eee3cc)}
.sgs-cards .sgs-card-reader-suits i{font:16px/1 Arial,sans-serif}
.sgs-cards .sgs-card-reader-suits button[data-suit="1"] i,.sgs-cards .sgs-card-reader-suits button[data-suit="2"] i{color:var(--sgs-danger,#ef968a)}
.sgs-cards .sgs-card-reader-suits.is-four button[data-suit="2"] i{color:color-mix(in srgb,#589cf0 65%,currentColor)}
.sgs-cards .sgs-card-reader-suits.is-four button[data-suit="4"] i{color:color-mix(in srgb,#54ac7e 65%,currentColor)}
.sgs-cards .sgs-card-reader-suits button.is-empty:not([aria-pressed=true]){color:var(--sgs-muted,#b7aa8c);opacity:.72}
@container (max-width:206px){
 .sgs-cards .sgs-card-reader-suits button{gap:2px;font-size:11px}
 .sgs-cards .sgs-card-reader-suits i{font-size:14px}
}
.sgs-cards .sgs-card-reader-body{min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;padding:3px 0}
.sgs-cards .sgs-card-reader .sgs-card-category-detail{border:none;padding:0}
.sgs-cards .sgs-card-reader .sgs-card-category-detail-title,.sgs-card-reader[data-unseen] .sgs-card-catalog-item.is-seen{display:none}
${[0,1,2,3,4].map(n => '.sgs-card-reader[data-only="'+n+'"] .sgs-card-catalog-item:not([data-suit="'+n+'"]){display:none}').join('')}
.sgs-cards .sgs-card-reader .sgs-card-category-cards{gap:6px;padding:0}
.sgs-cards .sgs-card-reader-empty{font-size:calc(12px + var(--sgs-font-offset,0px));margin:4px 0 1px;color:var(--sgs-muted,#b7aa8c)}
@media(pointer:coarse){
 .sgs-cards .sgs-card-deck-header button.sgs-card-side-toggle,.sgs-cards .sgs-card-reader button{min-height:33px}
}
`;

const clamp = (value, max) => Math.max(8, Math.min(Math.round(value), Math.floor(max) - 8));
const MIN_WIDTH = 196;

export function createDeckReader({ win, element, section, grid, icon, select }) {
  const header = section.querySelector('.sgs-card-deck-header');
  if (!header || typeof win.HTMLElement?.prototype?.showPopover !== 'function' || !win.ResizeObserver) return;
  function button(cls, text, label) {
    const node = element('button', cls, text);
    node.type = 'button';
    if (label) node.setAttribute('aria-label', label);
    return node;
  }
  const toggle = button('sgs-card-side-toggle', '侧看', '在旁边查看牌堆详情');
  toggle.prepend(icon('expand'));
  toggle.title = '侧看牌堆 · 逐项查看时牌表保持原位';
  toggle.setAttribute('aria-pressed', 'false');
  header.lastElementChild.before(toggle);
  const pane = element('div', 'sgs-card-reader');
  pane.setAttribute('popover', 'manual');
  pane.setAttribute('role', 'region');
  pane.setAttribute('aria-label', '牌堆侧看');
  const bar = element('div', 'sgs-card-reader-head');
  const drag = button('sgs-card-reader-title');
  const caption = element('span');
  drag.append(caption);
  const exit = button('sgs-card-reader-close', undefined, '退出侧看');
  exit.title = '退出侧看';
  exit.append(icon('close'));
  const incomplete = element('small','', '记录不全');
  incomplete.title = '遗漏记录可能会使未见数偏高';
  incomplete.hidden = true;
  bar.append(drag, incomplete, exit);
  const filter = element('div', 'sgs-card-reader-filter'), ratio = element('strong');
  const tabs = element('div');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', '查看范围');
  const unseen = button('', '未见'), all = button('', '全部');
  tabs.append(unseen, all);
  filter.append(ratio, tabs);
  const list = element('div', 'sgs-card-reader-body');
  list.tabIndex = 0;
  list.setAttribute('aria-label','类别牌');
  const empty = element('p', 'sgs-card-reader-empty', '这类牌已经全部见过');
  empty.hidden = true;
  const suits = element('div', 'sgs-card-reader-suits');
  suits.setAttribute('role','group');
  suits.setAttribute('aria-label','按花色查看，再点一次取消');
  const suitNames = ['未知花色','红桃','方块','黑桃','梅花'];
  const keys = [1,2,3,4,0];
  const fields = keys.map(n => {
    const node = button();
    node.dataset.suit = n;
    node.append(element('i','',CARD_SUITS[n] || '?'), element('span'));
    node.addEventListener('click', () => {
      selectedSuit = selectedSuit === n ? null : n;
      list.scrollTop = 0;
      counts();
    });
    suits.append(node);
    return node;
  });
  pane.append(bar, filter, suits, list, empty);
  section.append(pane);
  let active = false, onlyUnseen = true, selectedSuit = null, origin, manual, frame, anchor, previous;
  let stats;
  function counts() {
    if (!stats) return;
    const data = onlyUnseen ? stats.unseen : stats.all;
    const amount = selectedSuit == null ? data.reduce((sum,v) => sum + v,0) : data[selectedSuit];
    fields.forEach((node,i) => {
      const n = keys[i], count = data[n];
      const pressed = selectedSuit === n;
      const text = suitNames[n] + ' · ' + (onlyUnseen ? '未见 ' + (incomplete.hidden ? '' : '≤') : '共 ') + count + ' 张';
      if (node.getAttribute('aria-label') !== text) {
        node.setAttribute('aria-label',text);
        node.lastChild.textContent = count;
        node.classList.toggle('is-empty',!count);
      }
      if (node.getAttribute('aria-pressed') !== String(pressed)) {
        node.setAttribute('aria-pressed',String(pressed));
        node.title = pressed ? '取消花色筛选' : '只看' + suitNames[n];
      }
      const hide = !n && !stats.all[n];
      if (node.hidden !== hide) node.hidden = hide;
    });
    if (selectedSuit == null) pane.removeAttribute('data-only');
    else if (pane.dataset.only !== String(selectedSuit)) pane.dataset.only = selectedSuit;
    if (!amount) {
      const text = selectedSuit == null ? '这类牌已经全部见过' : stats.all[selectedSuit] ?
        suitNames[selectedSuit] + '已经全部见过' : '这类牌没有' + suitNames[selectedSuit];
      if (empty.textContent !== text) empty.textContent = text;
    }
    if (empty.hidden !== !!amount) empty.hidden = !!amount;
    if (list.hidden !== !amount) list.hidden = !amount;
  }
  function range(value) {
    onlyUnseen = value;
    unseen.setAttribute('aria-pressed', String(value));
    all.setAttribute('aria-pressed', String(!value));
    pane.toggleAttribute('data-unseen', value);
    counts();
    list.scrollTop = 0;
  }
  range(true);
  unseen.addEventListener('click', () => range(true));
  all.addEventListener('click', () => range(false));

  // A fixed upper edge and a height limit keep the controls stationary
  // when changing from a single remaining card to an entire suit.
  function place() {
    frame = null;
    if (!active) return;
    const host = grid.getRootNode()?.host;
    const rect = header.getBoundingClientRect();
    if (!rect.width || !rect.height || host !== anchor || !pane.matches(':popover-open') ||
        host?.matches('[hidden],[data-edge-hidden],[data-collapsed],[data-quick]') ||
        section.closest('[hidden],[inert],[data-st-omit]')) {
      close();
      return;
    }
    const screen = win.innerWidth, high = win.innerHeight;
    const bounds = (host || section).getBoundingClientRect();
    const left = bounds.left - 18, right = screen - bounds.right - 18;
    const width = Math.min(302, Math.max(MIN_WIDTH, left, right), screen - 16);
    const beside = Math.max(left, right) >= width;
    const limit = Math.min(high - 16, manual || beside ? 312 : Math.max(136, Math.min(rect.top - 12, 206)));
    const x = left >= right ? bounds.left - width - 10 : bounds.right + 10;
    const y = beside ? rect.top - 6 : 8;
    pane.style.width = width + 'px';
    pane.style.maxHeight = limit + 'px';
    pane.style.left = clamp(manual?.x ?? x, screen - width) + 'px';
    pane.style.top = clamp(manual?.y ?? y, high - limit) + 'px';
  }
  function schedule() {
    if (active && frame == null) frame = win.requestAnimationFrame(place);
  }
  const resize = new win.ResizeObserver(schedule);
  const watch = new win.MutationObserver(schedule);
  function open() {
    const first = grid.querySelector('.is-expanded') || grid.querySelector('.is-pinned') ||
      grid.querySelector('.sgs-card-cat-cell:not(.is-empty)') || grid.querySelector('.sgs-card-cat-cell');
    if (!first || !section.isConnected) return;
    try { pane.showPopover(); } catch { return; }
    active = true;
    anchor = grid.getRootNode()?.host;
    toggle.setAttribute('aria-pressed','true');
    if (anchor) {
      watch.observe(anchor, { attributes:true, attributeFilter:['hidden','style','data-quick','data-edge-hidden','data-collapsed'] });
      resize.observe(anchor);
    }
    resize.observe(header);
    win.addEventListener('resize', schedule);
    select(first.dataset.cardCategory);
    place();
  }
  function close(focus = false, silent = false) {
    if (!active) return;
    active = false;
    origin = manual = previous = anchor = selectedSuit = stats = null;
    if (frame != null) win.cancelAnimationFrame(frame);
    frame = null;
    win.removeEventListener('resize', schedule);
    resize.disconnect();
    watch.disconnect();
    if (pane.matches(':popover-open')) pane.hidePopover();
    list.replaceChildren();
    toggle.setAttribute('aria-pressed','false');
    if (!silent) select(null);
    if (focus && toggle.isConnected) toggle.focus({preventScroll:true});
  }
  toggle.addEventListener('click', () => active ? close() : open());
  exit.addEventListener('click', () => close(true));
  pane.addEventListener('toggle', () => { if (active && !pane.matches(':popover-open')) close(); });
  section.addEventListener('keydown', event => {
    if (!active || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') {
      if (section.querySelector('.sgs-help-tip:popover-open')) return;
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    const offset = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]}[event.key];
    if (!offset) return;
    if (event.target === drag) {
      event.preventDefault();
      event.stopPropagation();
      const rect = pane.getBoundingClientRect(), step = event.shiftKey ? 1 : 12;
      manual = {x:rect.left + offset[0] * step, y:rect.top + offset[1] * step};
      place();
      return;
    }
    if (event.shiftKey || !event.target.matches('.sgs-card-cat-cell')) return;
    event.preventDefault();
    event.stopPropagation();
    const current = event.target.getBoundingClientRect();
    const cells = [...grid.querySelectorAll('.sgs-card-cat-cell')].map(cell => ({cell,box:cell.getBoundingClientRect()}));
    // Dense CSS grids may back-fill a gap. Follow the visual reading order,
    // including wrapping to the next row and the next category group.
    cells.sort((a,b) => a.box.top - b.box.top || a.box.left - b.box.left);
    const index = cells.findIndex(row => row.cell === event.target);
    let nearest = offset[0] && cells[index + offset[0]]?.cell, score = Infinity;
    if (offset[1]) for (const {cell,box} of cells) {
      const x = box.left + box.width/2 - current.left - current.width/2;
      const y = box.top - current.top;
      const advance = x * offset[0] + y * offset[1];
      if (advance < 1) continue;
      const distance = advance + Math.abs(x * offset[1]) * .7;
      if (distance < score) { nearest = cell; score = distance; }
    }
    if (!nearest) return;
    nearest.focus({preventScroll:true});
    nearest.scrollIntoView({block:'nearest',inline:'nearest'});
    select(nearest.dataset.cardCategory);
  });
  drag.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.isPrimary === false) return;
    const box = pane.getBoundingClientRect();
    origin = {id:event.pointerId, x:event.clientX - box.left, y:event.clientY - box.top};
    drag.setPointerCapture(event.pointerId);
  });
  drag.addEventListener('pointermove', event => {
    if (!origin || origin.id !== event.pointerId) return;
    manual = {x:event.clientX - origin.x, y:event.clientY - origin.y};
    schedule();
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    drag.addEventListener(type, event => { if (origin?.id === event.pointerId) origin = null; });
  }
  drag.addEventListener('dblclick', () => { manual = null; place(); });

  return {
    get active() { return active; },
    setAvailable(value) {
      if (toggle.disabled === value) toggle.disabled = !value;
      if (!value) close(false, true);
    },
    update(view, title, {unseen:count, total}, fourColors, group, complete) {
      const {detail} = view;
      if (previous !== detail) {
        selectedSuit = null;
        list.replaceChildren(detail);
        list.scrollTop = 0;
        previous = detail;
      }
      if (caption.textContent !== title) {
        caption.textContent = title;
        drag.title = title + ' · 拖动或方向键移动，双击归位';
        drag.setAttribute('aria-label', '移动侧看窗 · ' + title);
      }
      if (incomplete.hidden !== complete) incomplete.hidden = complete;
      const progress = (complete ? '' : '≤') + count + ' / ' + total;
      if (ratio.textContent !== progress) {
        ratio.textContent = progress;
        ratio.title = (complete ? '未见 ' : '记录不全，未见最多 ') + count + ' 张，开局 ' + total + ' 张';
        ratio.setAttribute('aria-label', ratio.title);
      }
      stats = {all: [0,0,0,0,0], unseen: [0,0,0,0,0]};
      for (const face of view.list.children) {
        const suit = Number(face.dataset.suit);
        stats.all[suit]++;
        if (!face.classList.contains('is-seen')) stats.unseen[suit]++;
      }
      if (suits.hidden !== (group === 'suit')) suits.hidden = group === 'suit';
      suits.classList.toggle('is-four',fourColors);
      counts();
    },
    reset() { close(false, true); },
  };
}
