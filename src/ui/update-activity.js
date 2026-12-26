// Only watch during the initial market check. An automatic replacement can
// unmount the live form, including one in a detached plugin's shadow root.
// Never collect, copy, submit or replay field values on behalf of the user.
const quietMs = 450;

function ownerOf(node) {
  let panel, group;
  for (let current = node; current; current = current.parentNode || current.host) {
    const data = current.dataset;
    if (!data) continue;
    panel ||= data.panelId?.split(':')[0];
    group ||= data.pluginGroup || data.pluginToggle || data.floatId;
    if (data.sgsToolbox) return group || panel || '*';
  }
}

function activeElement(doc) {
  let node = doc.activeElement;
  while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement;
  return node;
}

function editorOwner(node) {
  if (!node?.isConnected || node.disabled) return;
  if (!node.isContentEditable && !node.matches('textarea,select,input:not([type=button],[type=checkbox],[type=radio],[type=reset],[type=submit],[type=image],[type=hidden])')) return;
  const id = ownerOf(node);
  // A toolbox search outside a plugin panel is not owned by any plugin.
  return id === '*' ? undefined : id;
}

export function watchUpdateActivity(doc, scope, { content, getAccount } = {}) {
  const win = doc.defaultView;
  const held = new Map(), recent = new Map(), listeners = [];
  let reading, pending, stopped = false, gesture = 0;
  const now = () => win.performance.now();
  const listen = (target, type, fn) => {
    target.addEventListener(type, fn, true);
    listeners.push(() => target.removeEventListener(type, fn, true));
  };
  const cooldown = id => { if (id) recent.set(id, now() + quietMs); };
  const target = event => event.composedPath()[0];
  function press(key, event) {
    gesture++;
    reading = undefined;
    const id = ownerOf(target(event));
    if (id) held.set(key, id);
    else held.delete(key);
    cooldown(id);
  }
  function release(key) {
    if (!held.has(key)) return;
    cooldown(held.get(key));
    held.delete(key);
    pending?.();
  }
  function reset() {
    for (const id of held.values()) cooldown(id);
    held.clear();
    reading = undefined;
    pending?.();
  }

  listen(win, 'pointerdown', event => press(event.pointerId, event));
  for (const type of ['pointerup', 'pointercancel']) listen(win, type, event => release(event.pointerId));
  listen(win, 'keydown', event => {
    if (event.repeat) return;
    gesture++;
    reading = undefined;
    if (event.key === 'Enter' || event.key === ' ') press(event.code || event.key, event);
    else cooldown(ownerOf(target(event)));
  });
  listen(win, 'keyup', event => release(event.code || event.key));
  listen(win, 'click', event => {
    gesture++;
    const node = target(event), id = ownerOf(node);
    cooldown(id);
    // WebKit does not necessarily focus a clicked summary. Remember the
    // actual disclosure until the next gesture, not a saved preference.
    const summary = id && id !== '*' && node?.closest?.('summary');
    reading = summary ? { id, details: summary.closest('details'), focus: activeElement(doc) } : undefined;
  });
  listen(win, 'input', event => {
    gesture++;
    // An IME, screen reader or direct focus can enter an editor without
    // another pointerdown. The active field now owns the interaction.
    reading = undefined;
    cooldown(ownerOf(target(event)));
  });
  listen(win, 'focusout', event => {
    const id = ownerOf(target(event));
    if (!id) return;
    cooldown(id);
    pending?.();
  });
  listen(win, 'blur', event => { if (event.target === win) reset(); });
  listen(doc, 'visibilitychange', reset);
  const dispose = scope.add(() => {
    stopped = true;
    reset();
    recent.clear();
    for (const off of listeners.splice(0)) off();
  });

  function busy(affected) {
    if (stopped) return false;
    const matches = id => id === '*' || affected.has(id);
    const focus = activeElement(doc);
    // Focus can move directly within one shadow tree without any focus
    // event reaching the window. An old disclosure cannot hold that page.
    if (reading && (focus !== reading.focus || !reading.details?.isConnected || !reading.details.open)) reading = undefined;
    if (matches(editorOwner(focus))) return true;
    for (const id of held.values()) if (matches(id)) return true;
    const time = now();
    for (const [id, until] of recent) {
      if (time >= until) recent.delete(id);
      else if (matches(id)) return true;
    }
    return !!(reading && matches(reading.id) && reading.details.getClientRects().length);
  }

  // A detached input can disappear without firing blur. Also recheck the
  // current market, account-independent installation and opt-out while idle.
  function wait() {
    if (stopped) return Promise.resolve();
    return new Promise(resolve => {
      const timer = win.setTimeout(done, quietMs + 50);
      function done() { win.clearTimeout(timer); pending = undefined; resolve(); }
      pending = done;
    });
  }
  // A star, page control or account change can end the gesture while the
  // player is still looking at the ledger. This particular disclosure is
  // presentation-only. Never restore arbitrary details: others can save a
  // preference or fetch data on opening. Do not dispatch a click or change.
  function preserve(id) {
    if (id !== 'ledger' || stopped || !content?.isConnected) return;
    const selector = '[data-panel-id="ledger:main"] .sgs-ledger > details.alert-settings';
    const before = content.querySelector(selector);
    if (!before?.open || !before.getClientRects().length) return;
    const owner = getAccount?.()?.id, start = gesture;
    if (!owner) return;
    const observer = new win.MutationObserver(() => {
      if (stopped || start !== gesture || !content.isConnected || getAccount()?.id !== owner) return stop();
      const next = content.querySelector(selector);
      if (!next || next === before) return;
      stop();
      if (next.open || !next.getClientRects().length) return;
      // Native toggle can be coalesced with a user's immediate close.
      // Silence only this automatic opening, never the user's close.
      next.addEventListener('toggle', event => {
        if (event.target === next && next.open) event.stopImmediatePropagation();
      }, { capture: true, once: true });
      next.open = true;
    });
    const stop = scope.add(() => observer.disconnect());
    observer.observe(content, { childList: true, subtree: true });
    return stop;
  }
  return { busy, wait, preserve, dispose };
}
