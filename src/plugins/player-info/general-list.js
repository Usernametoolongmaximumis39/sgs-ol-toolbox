import { ResourceScope } from '../../core/resources.js';
import { read } from '../../shared/safe-read.js';
import { cachedNativeWindow } from '../../shared/window-cache.js';

export const GENERAL_LIST_WINDOWS = ['GeneralBigWindow', 'NewGeneralBigWindow'];
const NEW_GENERALS = 11;

// Only the two data notifications reuse the tab click callback. Keep the
// actual tab, reset and search listeners (and their native off keys) intact.
const notifications = [
  ['OfficerManager', 'ClientOfficerSimpleInfoRep', 'DATA_UPDATE', 'onFilterGeneralEvent', 'run'],
  ['GameGeneralManager', 'ClientSelfbuygeneralRep', 'FREE_WEEKLY_GENERAL_UPDATE', 'onFilterGeneralEvent', 'run'],
  ['GameGoodsManager', 'DbsCcMovegoodsRep', 'SHOP_BUY_HERO', 'updateModeBox', 'runWith'],
];

function listener(ctx, view, [name, packet, event, method]) {
  const owner = read(() => ctx.native.manager(name, packet, m => !!m._events?.[event]));
  const entries = owner?._events?.[event];
  return (Array.isArray(entries) ? entries : [entries]).find(h =>
    h?.caller === view && !h.once && typeof h.method === 'function' && h.method === view[method]);
}

function bindList(view, scope) {
  // filter() consumes searchText. Only commit the query on a completed draw:
  // the edit box may already contain a different, unsubmitted name.
  let pending, submitted = '';
  scope.patch(view, 'filter', original => function (...args) {
    pending = this.searchText;
    try { return original.apply(this, args); }
    finally { pending = undefined; }
  });
  scope.patch(view, 'updatePanelView', original => function (...args) {
    if (pending !== undefined) submitted = pending;
    return original.apply(this, args);
  });

  function refresh(buy) {
    const panel = view.panel, bar = panel.vScrollBar;
    const offset = Math.max(0, bar.value);
    const { scrollValue, searchText } = view;
    const isNew = view.secondFilterFlag === NEW_GENERALS;
    try {
      view.scrollValue = offset;
      if (!isNew) view.searchText = submitted;
      // The officer shortcut caches the matching generals, including ones
      // which may just have advanced beyond the requested star level.
      if (view.starLvl > 0) view.filterList = null;
      if (buy) return buy();
      if (isNew) view.setNewGeneralContent();
      else view.filter();
      if (typeof view.updateCollectTxt === 'function') view.updateCollectTxt();
      else view.updateGuanJieUI?.();
    } finally {
      view.scrollValue = scrollValue;
      view.searchText = searchText;
      if (!panel.destroyed && panel.vScrollBar === bar) {
        // The recommendations tab unconditionally scrolls to zero. Let Laya
        // recalculate the range before restoring a possibly shorter last page.
        panel.refresh();
        bar.value = Math.max(0, Math.min(offset, bar.max));
      }
    }
  }

  const bindings = new Map();
  return ctx => {
    for (const spec of notifications) {
      const [, , event, method, invoke] = spec;
      const handler = listener(ctx, view, spec);
      const previous = bindings.get(event);
      if (handler === previous?.handler && handler?._id === previous?.id) continue;
      previous?.release();
      bindings.delete(event);
      if (typeof handler?.[invoke] !== 'function') continue;
      const id = handler._id;
      const release = scope.patch(handler, invoke, original => function (...args) {
        const run = () => original.apply(this, args);
        if (this.caller !== view || this._id !== id || this.method !== view[method] ||
            view.destroyed || !view.ownStateFlag || view.panel?.destroyed ||
            !Number.isFinite(view.panel?.vScrollBar?.value) || typeof view.panel.refresh !== 'function') return run();
        return refresh(method === 'updateModeBox' ? run : null);
      });
      bindings.set(event, { handler, id, release });
    }
  };
}

export function createGeneralLists(ctx) {
  const active = new Map();
  ctx.scope.add(() => { for (const entry of active.values()) entry.scope.dispose(); active.clear(); });
  return dispatcher => {
    for (const name of GENERAL_LIST_WINDOWS) {
      const view = cachedNativeWindow(dispatcher, name);
      let entry = active.get(name);
      if (entry && (entry.view !== view || view.destroyed || !view.parent)) {
        entry.scope.dispose();
        active.delete(name);
        entry = null;
      }
      if (!view?.parent || view.destroyed || typeof view.filter !== 'function' ||
          typeof view.updatePanelView !== 'function' || typeof view.setNewGeneralContent !== 'function') continue;
      if (!entry) {
        const scope = new ResourceScope();
        entry = { view, scope, sync: bindList(view, scope) };
        active.set(name, entry);
      }
      entry.sync(ctx);
    }
  };
}
