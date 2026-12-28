export const PANEL_SWITCHER_STYLES = `
.content.has-plugin-panels{min-height:0;scrollbar-gutter:stable;overflow-anchor:none}
.plugin-header{margin:-12px -6px 0;padding:7px 0;border-bottom:1px solid var(--sgs-border)}
.plugin-header.is-pinned{position:sticky;top:-12px;z-index:9;background:var(--sgs-bg)}
.plugin-header .management-tabs{position:static;margin:0 6px 7px;box-shadow:none!important}
.plugin-switcher{display:flex;flex-wrap:wrap;gap:4px;max-height:28vh;overflow:auto;scrollbar-width:thin}
.appearance-page .plugin-switcher{max-height:max(40px,calc(28vh - 42px))}
.plugin-switcher .plugin-heading{flex:1 0 104px;min-width:0;max-width:100%;margin:0;font-size:12px}
.plugin-switcher .plugin-heading.is-wide{flex-basis:152px}
.plugin-switcher .plugin-toggle{display:flex;align-items:center;gap:3px;width:100%;min-width:0;min-height:36px;padding:6px 3px 6px 4px;border:0;border-radius:6px;background:transparent;box-shadow:none;text-align:left;color:var(--sgs-text);transition:background-color 150ms,color 150ms,box-shadow 150ms}
.plugin-switcher .plugin-toggle:hover{background-color:color-mix(in srgb,var(--sgs-accent) 8%,transparent);color:var(--sgs-accent)}
.plugin-switcher .plugin-toggle:focus-visible{outline-offset:-2px}
.plugin-switcher .plugin-toggle[aria-current=true]{background-color:color-mix(in srgb,var(--sgs-accent) 13%,transparent);box-shadow:inset 2px 0 var(--sgs-accent);color:var(--sgs-accent)}
.plugin-toggle svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.plugin-toggle>span[aria-hidden]{display:flex;flex:none}
.plugin-toggle .plugin-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.plugin-toggle .plugin-chevron{width:10px;height:10px;color:currentColor;transition:transform 180ms cubic-bezier(.2,.8,.2,1)}
.plugin-toggle:not([aria-current=true]) .plugin-chevron{color:var(--sgs-muted);transform:rotate(-90deg)}
.plugin-toggle .plugin-placeholder-state{flex:none;color:var(--sgs-muted);font-size:10px}
.plugin-toggle .plugin-placeholder-state.error{color:var(--sgs-danger)}
.plugin-group{min-width:0}
.plugin-body{padding:9px 2px 2px}
.plugin-body[hidden]{display:none!important}
.plugin-group.is-secondary .plugin-body::before{content:attr(aria-label);display:block;margin:6px 0 8px;padding-top:9px;border-top:1px solid var(--sgs-border);color:var(--sgs-muted);font-size:11px;overflow-wrap:anywhere}
@media(prefers-reduced-motion:reduce){.plugin-toggle .plugin-chevron{transition:none}}
`;

function reserveHeader(content, header, win, cleanups) {
  if (!header) return;
  const update = () => {
    const space = header.offsetHeight + 'px';
    if (content.style.scrollPaddingTop !== space) content.style.scrollPaddingTop = space;
  };
  // Startup, account changes and a quick rollback can replace a header several
  // times in one frame. Don't subscribe to those transient nodes, and never
  // write ancestor geometry during ResizeObserver delivery.
  let pending, closed = false;
  const schedule = run => {
    if (closed || pending != null) return;
    if (!win.requestAnimationFrame) { run(); return; }
    pending = win.requestAnimationFrame(() => {
      pending = undefined;
      if (!closed && content.contains(header)) run();
    });
  };
  update();
  const observer = win.ResizeObserver && new win.ResizeObserver(() => schedule(update));
  if (observer) schedule(() => { update(); observer.observe(header); });
  // A covered element can still be in the browser's scrollport. In particular,
  // Shift+Tab may focus a control hidden under a sticky row without scrolling.
  const revealFocus = ({ target }) => {
    if (header.contains(target) || target.closest('[role=tooltip]') || win.getComputedStyle(header).position !== 'sticky') return;
    const box = target.getBoundingClientRect(), top = header.getBoundingClientRect().bottom + 4;
    if (box.top < top && box.height && box.height <= content.getBoundingClientRect().bottom - top) {
      content.scrollTop -= Math.ceil(top - box.top);
    }
  };
  content.addEventListener('focusin', revealFocus);
  cleanups.push(() => {
    closed = true;
    if (pending != null) win.cancelAnimationFrame?.(pending);
    observer?.disconnect();
    content.removeEventListener('focusin', revealFocus);
    content.style.removeProperty('scroll-padding-top');
  });
}

// Keep the live panel nodes in place. Only the heading buttons move, so tab order
// follows the displayed order and a switch never remounts a plugin.
export function mountPanelSwitcher(content, win, cleanups) {
  const readGroups = () => [...content.children].filter(node => node.classList.contains('plugin-group'));
  const groups = readGroups();
  const tabs = content.querySelector('.management-tabs');
  if (!groups.length) { reserveHeader(content, tabs, win, cleanups); return; }
  const doc = content.ownerDocument;
  const header = doc.createElement('div'), switcher = doc.createElement('div');
  header.className = 'plugin-header';
  switcher.className = 'plugin-switcher';
  switcher.setAttribute('role', 'group');
  switcher.setAttribute('aria-label', '子项');
  // Management extensions follow the built-in settings. Only appearance
  // consists entirely of foldable sections, so it shares one pinned header.
  if (tabs && content.classList.contains('appearance-page')) header.append(tabs);
  const pinned = content.firstElementChild === groups[0];
  header.classList.toggle('is-pinned', pinned);
  content.classList.add('has-plugin-panels');
  groups[0].before(header);
  header.append(switcher);
  const panels = [], rows = new Map();
  // Legacy layouts can show several panels. Clicking any later title should
  // bring that panel to the top on the first click, not hide it.
  const updateLabels = () => {
    const first = panels.find(panel => !panel.body.hidden);
    for (const { group, toggle, body, name } of panels) {
      const current = body === first?.body;
      group.classList.toggle('is-secondary', !body.hidden && !current);
      toggle.setAttribute('aria-current', String(current));
      toggle.title = (body.hidden ? '展开' : current ? '收起' : '切换到') + name;
      toggle.setAttribute('aria-label', toggle.title);
    }
  };
  // Keep the header, chooser and focused titles connected while a sibling
  // plugin is restarting. Only the incoming group still owns its heading.
  const sync = (current = readGroups()) => {
    for (const [group, row] of rows) {
      if (group.parentElement === content) continue;
      row.heading.remove();
      rows.delete(group);
    }
    panels.length = 0;
    let before = switcher.firstElementChild;
    for (const group of current) {
      let row = rows.get(group);
      if (!row) {
        const heading = group.firstElementChild, toggle = heading.querySelector('.plugin-toggle');
        const name = toggle.querySelector('.plugin-title').textContent;
        if (group.dataset.pluginGroup) toggle.dataset.pluginToggle = group.dataset.pluginGroup;
        heading.classList.toggle('is-wide', name.length > 5 || toggle.hasAttribute('data-market-placeholder'));
        switcher.insertBefore(heading, before);
        row = { group, heading, toggle, body: group.firstElementChild, name };
        rows.set(group, row);
      }
      before = row.heading.nextElementSibling;
      if (row.body) panels.push(row);
    }
    updateLabels();
  };
  sync(groups);
  reserveHeader(content, pinned ? header : tabs, win, cleanups);

  let resize, enter;
  const cancel = () => { resize?.cancel(); enter?.cancel(); };
  cleanups.push(cancel);
  const changePanel = (change, opening) => {
    const animate = content.animate && !win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const from = animate ? content.getBoundingClientRect().height : 0;
    cancel();
    change();
    updateLabels();
    if (pinned) content.scrollTop = 0;
    if (!animate) return;
    const to = content.getBoundingClientRect().height;
    const timing = { duration: 190, easing: 'cubic-bezier(.2,.8,.2,1)' };
    if (Math.abs(to - from) > 1) {
      resize = content.animate([{ height: from + 'px' }, { height: to + 'px' }], timing);
    }
    const incoming = opening || panels.find(panel => !panel.body.hidden)?.body;
    if (incoming) enter = incoming.animate([{ opacity: .64 }, { opacity: 1 }], { ...timing, duration: 105 });
  };
  changePanel.sync = sync;
  return changePanel;
}
