// Reading positions belong to the currently displayed plugin, not to the
// category shared by all its siblings. This never persists input values,
// settings or DOM references. Forget everything on an account transition.
export function createPanelPositions({ content, host, page, account }) {
  let owner = account()?.id;
  const offsets = new Map();
  const key = () => {
    const tab = content.querySelector('.plugin-switcher .plugin-toggle[aria-current="true"]');
    return JSON.stringify([page(), tab?.dataset.pluginToggle ?? tab?.getAttribute('aria-controls') ?? '']);
  };
  function sync() {
    const next = account()?.id;
    if (next === owner) return true;
    offsets.clear();
    owner = next;
    return false;
  }
  function visible() {
    return page() && !host.hasAttribute('data-collapsed') && !host.hasAttribute('data-quick');
  }
  function remember() {
    if (!sync() || !visible()) return;
    const id = key();
    offsets.delete(id);
    if (content.scrollTop > 0) offsets.set(id, content.scrollTop);
    if (offsets.size > 128) offsets.delete(offsets.keys().next().value);
    return id;
  }
  function restore(expected) {
    if (!sync() || !visible()) return;
    const id = key();
    if (expected != null && id !== expected) return;
    const top = offsets.get(id) || 0;
    if (content.scrollTop !== top) content.scrollTop = top;
    return true;
  }
  return { remember, restore };
}
