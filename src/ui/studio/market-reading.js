// The shell remembers the page's scrollTop. The two lists on that page
// have different heights, filters and orders. Keep just their live reading
// positions here. Never persist a query or keep references to old controls.
const cards = '[data-plugin-id],[data-catalog-key]';
const identity = node => node?.dataset.catalogKey ?? node?.dataset.pluginId;
const visible = node => node?.getClientRects().length > 0;

function focusKey(node) {
  if (!node) return;
  const card = node.closest(cards);
  if (card) {
    let action;
    if (node.closest('.plugin-tools,.plugin-maintenance')) {
      const name = node.getAttribute('aria-label');
      action = ['停用', '启用', '授权并启用', '申请权限', '调整权限'].includes(name) ? 'toggle' : name;
    } else if (node.matches('[data-help-tip]')) action = 'info';
    else if (node.matches('.plugin-bundle-error summary')) action = 'bundle-error';
    else if (node.matches('.plugin-load-error summary')) action = 'load-error';
    else if (node.matches('.plugin-error summary')) action = 'error';
    else if (node.matches('.plugin-release-notes summary')) action = 'notes';
    else if (node.matches('.plugin-release-notes-text')) action = 'read';
    else if (node.closest('[data-dependency-prompt]')) action = 'prompt-' + node.textContent;
    else if (node.matches('.plugin-bottom button,.plugin-update button')) action = 'install';
    if (action) return 'card:' + JSON.stringify([identity(card), action]);
  }
  if (node.dataset.library) return 'nav-' + node.dataset.library;
  if (node.dataset.marketFilter) return 'filter-' + node.dataset.marketFilter;
  if (node.matches('[data-market-list-filter] input')) return 'filter-catalog';
  if (node.matches('.market-auto-update input')) return 'auto';
  if (node.matches('.st-market-head .qd-icon')) return node.getAttribute('aria-label');
  const row = node.closest('.market-install-actions,.market-update-actions');
  if (row) return (node.closest('.st-directory') ? 'dir-' : 'opts-') + row.className + '-' + [...row.children].indexOf(node);
}

export function marketReading(ctx, content, toolbar, search) {
  const {manage, shell, info, win} = ctx;
  const owner = info.owner();
  if (!manage.reading || manage.reading.owner !== owner) manage.reading = {owner, offsets: new Map()};
  const state = manage.reading;
  const {offsets} = state;
  let key = mode(), intent = state.focus, toolbarTop = 0;
  const rows = [...content.querySelectorAll(cards)];
  const controls = [...content.querySelectorAll('button,input,summary,.plugin-release-notes-text')];
  // The market can stay mounted across sign-out and account changes.
  // Discard the old reader once and then let the new account navigate.
  function syncOwner() {
    const next = info.owner();
    if (next === state.owner) return true;
    state.owner = next;
    offsets.clear();
    toolbarTop = 0;
    intent = state.focus = state.resume = undefined;
    return false;
  }
  const view = () => toolbar.isConnected && visible(content) && syncOwner();
  const stopAccount = info.subscribe((_, reason) => {
    if (reason === 'account' && !syncOwner() && toolbar.isConnected) content.scrollTop = 0;
  });
  function mode() {
    return (manage.catalog ? 'catalog' : manage.filter || 'all') + (search.value.trim() ? '-search' : '');
  }
  function mark() {
    if (!view() || manage.more) return;
    const top = content.scrollTop;
    // A short panel cannot pin the secondary toolbar. In that case preserve
    // the position of the visible filter when its new list has no history.
    toolbarTop = win.getComputedStyle(toolbar.parentElement).position !== 'sticky' &&
      toolbar.getBoundingClientRect().bottom > content.getBoundingClientRect().top ? top : 0;
    // While fetching, the directory is replaced by a progress message.
    // Do not overwrite a real position with that temporary blank page.
    if (manage.catalog && content.querySelector('[data-market-catalog="loading"]')) return;
    if (!top) return offsets.delete(key);
    const origin = content.getBoundingClientRect().top;
    const edge = Math.max(origin, toolbar.getBoundingClientRect().bottom);
    const active = shell.shadow.activeElement?.closest(cards);
    const row = visible(active) && active.getBoundingClientRect().bottom > edge &&
      active.getBoundingClientRect().top < content.getBoundingClientRect().bottom ? active :
      rows.find(card => visible(card) && card.getBoundingClientRect().bottom > edge);
    offsets.set(key, {top, id: identity(row), y: row?.getBoundingClientRect().top - origin});
  }
  function restore(fallback = 0) {
    const place = offsets.get(key);
    const row = place?.id && rows.find(card => identity(card) === place.id);
    if (!visible(row)) {
      content.scrollTop = fallback || place?.top || 0;
      return;
    }
    content.scrollTop = place.top;
    content.scrollTop += row.getBoundingClientRect().top - content.getBoundingClientRect().top - place.y;
  }
  function show(changedQuery = false) {
    key = mode();
    if (changedQuery) {
      for (const name of offsets.keys()) if (name.endsWith('-search')) offsets.delete(name);
    }
    if (view()) restore(toolbarTop);
  }
  // The original action disables itself before dispatching its promise.
  // Capture focus before that automatic blur. A later user gesture always wins.
  const reset = () => { intent = undefined; };
  const click = event => {
    const button = event.target.closest?.('button');
    if (button && shell.shadow.activeElement === button) intent = focusKey(button);
  };
  // The general panel header protects the management tabs. Its second,
  // market-only toolbar is sticky as well on taller displays. Shift+Tab
  // must not land under it even when the browser considers the row visible.
  const reveal = ({ target }) => {
    if (toolbar.contains(target) || target.closest('.management-tabs,[role=tooltip]') ||
        win.getComputedStyle(toolbar.parentElement).position !== 'sticky') return;
    const box = target.getBoundingClientRect(), edge = toolbar.getBoundingClientRect().bottom;
    if (box.height && box.top < edge && box.height <= content.getBoundingClientRect().bottom - edge) {
      content.scrollTop -= Math.ceil(edge - box.top + 3);
    }
  };
  win.addEventListener('pointerdown', reset, true);
  win.addEventListener('keydown', reset, true);
  content.addEventListener('click', click, true);
  content.addEventListener('focusin', reveal);
  const previous = state.resume;
  state.resume = state.focus = undefined;
  if (previous) {
    // Keep maintenance controls stable across reloads and catalog refreshes.
    // Uninstall confirmations are deliberately never carried into a new render.
    for (const card of rows) {
      if (!previous.open.has('more:' + identity(card))) continue;
      const toggle = card.querySelector('.plugin-more:enabled');
      if (!toggle) continue;
      toggle.setAttribute('aria-expanded', 'true');
      card.querySelector('.plugin-maintenance').hidden = false;
    }
    for (const details of content.querySelectorAll('.plugin-card details')) {
      const name = focusKey(details.querySelector('summary'));
      if (previous.open.has(name)) details.open = previous.open.get(name);
    }
    // The common shell restores its own page offset later in this render.
    win.queueMicrotask(() => {
      if (!view() || shell.host.hasAttribute('data-quick') || shell.host.hasAttribute('data-collapsed')) return;
      if (!manage.more && previous.key === key) restore();
      if (shell.shadow.activeElement || !intent) return;
      const target = controls.find(node => focusKey(node) === intent);
      if (!visible(target)) {
        // Enabling the last paused plugin, for example, removes its row.
        // Return to a safe selector instead of the next row's action.
        if (intent.startsWith('card:')) {
          toolbar.querySelector(manage.catalog ? '[data-library="catalog"]' : '[data-market-filter][aria-pressed="true"]')
            ?.focus({preventScroll:true});
        }
        return reset();
      }
      if (!target.disabled) {
        target.focus({preventScroll: true});
        reset();
      }
    });
  }
  function dispose() {
    stopAccount();
    win.removeEventListener('pointerdown', reset, true);
    win.removeEventListener('keydown', reset, true);
    content.removeEventListener('click', click, true);
    content.removeEventListener('focusin', reveal);
    if (!view()) return;
    mark();
    const open = new Map();
    for (const card of rows) {
      if (card.querySelector('.plugin-more[aria-expanded=true]')) open.set('more:' + identity(card), true);
    }
    for (const details of content.querySelectorAll('.plugin-card details')) {
      const name = focusKey(details.querySelector('summary'));
      if (name) open.set(name, details.open);
    }
    const active = shell.shadow.activeElement;
    state.focus = active ? focusKey(active) : intent;
    state.resume = {key, open};
    // A trip to another page can keep reading positions but not take focus
    // back from the new page. A same-render replacement consumes this first.
    win.queueMicrotask(() => { state.resume = state.focus = undefined; });
  }
  return {mark, show, dispose};
}
