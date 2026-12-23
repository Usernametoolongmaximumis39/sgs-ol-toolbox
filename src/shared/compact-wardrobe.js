import { ResourceScope } from '../core/resources.js';
import { isNativeNodeMounted } from './native-tree.js';

// The in-game wardrobe creates its two compact views lazily and reuses them.
// Keep the native list, its scrolling and its ordinary equip path intact.
export function watchCompactWardrobe(win, scope, key, options) {
  const cards = key === 'cardView';
  let owner, binding, frame;
  function locate(stage) {
    const queue = stage ? [stage] : [];
    for (let i = 0; i < queue.length; i++) {
      const node = queue[i];
      if (!node || node.destroyed || node.visible === false) continue;
      if (node.mainTabs && node.parent?.wallPaperUI === node) return node;
      if (Array.isArray(node._children)) for (const child of node._children) {
        if (queue.length >= 4000) break;
        queue.push(child);
      }
    }
  }
  function refresh(discover = false) {
    if (scope.closed) return;
    const stage = (win.Laya ?? win.laya)?.stage;
    if (!isNativeNodeMounted(owner, stage, 64, true) || owner.parent?.wallPaperUI !== owner) {
      owner = discover ? locate(stage) : null;
    }
    const view = owner?.[key];
    const active = view?.compactSize && view.parent === owner && view.visible !== false &&
      owner.mainTabs.SelectedValue === (cards ? 2 : 1) && options.enabled();
    if (binding && (!active || binding.view !== view)) { binding.dispose(); binding = null; }
    if (!active) return;
    binding ??= mount(view);
    binding?.sync();
  }
  function mount(view) {
    const panel = cards ? view.panel : view.panelCells;
    if (!panel || !options.supports(view)) return;
    const local = new ResourceScope();
    const listeners = new Map();
    const refreshList = options.extend?.(view, local);
    function restore() {
      for (const release of listeners.values()) release();
      listeners.clear();
    }
    function sync() {
      if (local.closed || view.destroyed) return;
      if (!options.enabled()) { restore(); return; }

      const items = new Set(options.items(view) ?? []);
      let relayout = false;
      for (const [item, release] of listeners) {
        if (!items.has(item) || item.destroyed) { release(); listeners.delete(item); }
      }
      for (const item of items) {
        const target = cards ? item.showSprite : item;
        const original = cards ? item.showClickHandler : item.onSelfClick;
        if (!target?.on || !target.off || typeof original !== 'function' || item.destroyed) continue;
        if (!listeners.has(item)) {
          relayout ||= options.needsLayout?.(view, item);
          const releaseItem = options.bind?.(view, item, local);
          const releaseInit = !cards && !item.uiReady && typeof item.init === 'function'
            ? local.patch(item, 'init', originalInit => function (...args) {
              const result = Reflect.apply(originalInit, this, args);
              target.off('click', item, original);
              sync();
              return result;
            }) : null;
          const click = (...args) => {
            if (local.closed || !options.enabled() ||
                !isNativeNodeMounted(view, (win.Laya ?? win.laya)?.stage, 64, true)) return;
            if (!item.Data) return;
            if (options.owned(view, item.Data)) {
              options.clear(view, item.Data);
              Reflect.apply(original, item, args);
            } else options.apply(view, item.Data);
            sync();
          };
          target.off('click', item, original);
          target.on('click', item, click);
          listeners.set(item, () => {
            releaseInit?.();
            releaseItem?.();
            if (target.destroyed || item.destroyed) return;
            target.off('click', item, click);
            if (cards || item.uiReady !== false) target.on('click', item, original);
            options.restore(view, item);
          });
        }
        options.mark(view, item);
      }
      if (relayout) view.renderItems();
    }
    local.add(() => {
      restore();
      if (!view.destroyed) options.restoreLayout?.(view);
    });
    // Rebind on recycling, including renderers first drawn after scrolling.
    const after = original => function (...args) {
      const result = Reflect.apply(original, this, args);
      sync();
      return result;
    };
    if (cards) {
      local.patch(panel, 'drawRenderers', after);
      local.patch(view, 'updateSelectState', after);
    } else {
      local.patch(view, 'renderItems', after);
      local.patch(view, 'select', after);
      local.patch(view, 'recycleItem', original => function (item, ...args) {
        listeners.get(item)?.();
        listeners.delete(item);
        return Reflect.apply(original, this, [item, ...args]);
      });
    }
    if (refreshList && typeof view.updateUi === 'function') {
      local.patch(view, 'updateUi', original => function (...args) {
        const result = Reflect.apply(original, this, args);
        refreshList();
        sync();
        return result;
      });
    }
    return { view, sync() { refreshList?.(); sync(); }, dispose: () => local.dispose() };
  }
  function schedule() {
    if (frame != null || !win.requestAnimationFrame) return;
    frame = win.requestAnimationFrame(() => { frame = null; refresh(true); });
  }
  if (win.document?.addEventListener) scope.listen(win.document, 'pointerup', schedule, true);
  scope.add(() => {
    if (frame != null) win.cancelAnimationFrame(frame);
    binding?.dispose();
  });
  refresh(true);
  return () => refresh();
}
