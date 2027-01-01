import { ResourceScope } from '../../core/resources.js';
import { cachedNativeWindow, isMountedWindowNode, watchNativeWindowEvents } from '../../shared/window-cache.js';
import { read } from '../../shared/safe-read.js';
import { bindDrawInput } from './draw-input.js';

const pages = {
  TianGongWindow: { buttons: ['oneBtn', 'mutiBtn'], types: [2010], round: v => v.tabId },
  BlessNewWindowView: { buttons: ['blessOneBtn', 'blessTenBtn'], types: [2025, 2026], round: v => v.selectId },
  BlessNewWindow: { buttons: ['blessOneBtn', 'blessTenBtn'], types: [58, 65] },
  ChessWindow: { buttons: ['oneBtn', 'tenBtn'], types: [2005, 2013], round: v => v.vo?.Id },
  TreasureNewWindow: { buttons: ['oneBtnBG', 'allBtnBG'], types: [2000, 2001], round: v => v.activityVo?.SessionId },
  TreasureView: { buttons: ['sigleBtn', 'tenBtn'], types: [60] },
  Treasure2026View: { buttons: ['sigleBtn', 'tenBtn'], types: [2072], round: v => v.manager?.getRound(v.barID)?.round_id },
  XunBaoGeWindow: { buttons: ['troveOneBtn', 'troveTenBtn'], types: [2032, 2034], round: v => v.selectId },
};
const windows = [...Object.keys(pages).filter(name => name !== 'TreasureView' && name !== 'Treasure2026View'), 'ActivityWindow'];
export const DRAW_REWARD_TYPES = new Set(Object.values(pages).flatMap(page => page.types));

function position(name, [one, many], width) {
  // EO buttons use the coordinates of their draw layer, not stage pixels.
  const below = one.y + (one.height || 60) + 6;
  switch (name) {
    case 'TreasureNewWindow': return [(one.x + one.width + many.x - width) / 2, one.y + 14];
    case 'Treasure2026View': return [(one.x + many.x + many.width - width) / 2, below + 6];
    case 'TreasureView': return [one.x, one.y - 36];
    case 'ChessWindow': return [one.x - 20, 510];
    case 'BlessNewWindow': return [one.x, one.y - 38];
    // One-draw free-use text and the rate-up countdown occupy y+56..80.
    case 'BlessNewWindowView': return [one.x + 14, one.y + 83];
    default: return [one.x + (one.width - width) / 2, below];
  }
}

function addToggle(ctx, page, toggle) {
  const { scope, name, buttons, valid } = page;
  const L = ctx.window.Laya, theme = ctx.ui.nativeTheme;
  const root = new L.Sprite(), label = new L.Text(), width = 126, height = 30;
  root.name = 'sgs-draw-skip';
  root.size(width, height);
  root.mouseEnabled = true;
  root.zOrder = 90;
  label.name = 'sgs-draw-skip-label';
  Object.assign(label, { width, height, fontSize: 14, align: 'center', valign: 'middle', mouseEnabled: false });
  root.addChild(label);
  scope.add(() => { if (!root.destroyed) root.destroy(true); });
  page.layer.addChild(root);
  let hover = false;
  function paint() {
    if (scope.closed || root.destroyed) return;
    const { global, temporary, pending } = page;
    const selected = global || temporary;
    label.text = pending ? '取消待抽 ' + pending + ' 次' : global ? '全局已屏蔽' : temporary ? '本页已屏蔽' : '临时屏蔽出货动画';
    label.color = selected ? theme.palette.accent : theme.palette.text;
    root.mouseEnabled = !global || !!pending;
    theme.surface(root, { kind: 'button', selected, hover: hover || L.stage.focus === root, disabled: !root.mouseEnabled });
  }
  function layout() {
    if (scope.closed || root.destroyed) return;
    const [x, y] = position(name, buttons, width);
    root.pos(Math.round(Math.max(0, Math.min(x, (page.layer.width || Infinity) - width))),
      Math.round(Math.max(0, Math.min(y, (page.layer.height || Infinity) - height))));
  }
  root.on(L.Event.MOUSE_OVER, root, () => { hover = true; paint(); });
  root.on(L.Event.MOUSE_OUT, root, () => { hover = false; paint(); });
  root.on(L.Event.CLICK, root, event => {
    event?.stopPropagation?.();
    if (valid()) toggle();
  });
  if (ctx.window.addEventListener) scope.listen(ctx.window, 'keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || !root.mouseEnabled ||
      event.composedPath()[0]?.closest?.('input,select,textarea,button,[contenteditable]') || !valid()) return;
    if (L.stage.focus === root) {
      if (event.key === 'Escape' || event.key === 'Tab') { L.stage.focus = null; paint(); return; }
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (!event.repeat) toggle();
    } else {
      if (L.stage.focus || event.key !== 'Tab' || event.shiftKey) return;
      L.stage.focus = root;
      paint();
    }
    event.preventDefault();
    event.stopPropagation();
  }, true);
  scope.add(() => { if (L.stage.focus === root) L.stage.focus = null; });
  scope.add(theme.watch(paint, { target: root }));
  scope.add(ctx.ui.onOriginalScreenshot?.(tx => tx.hide(root)));
  page.paint = paint;
  page.layout = layout;
  page.root = root;
  layout();
}

// Page lifetime is independent of the persisted options. With every option
// off, only known entries of the native window cache are needed.
export function createDrawPages(ctx, persistent, refresh, warn) {
  let current, dispatcher, queued = false, closed = false, replay = false;
  function schedule() {
    if (closed || queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (!closed && !ctx.scope.signal.aborted) refresh();
    });
  }
  const watch = watchNativeWindowEvents(ctx.scope, windows, schedule);
  function release() {
    const page = current;
    current = null;
    page?.scope.dispose().forEach(warn);
  }
  function leave() { release(); schedule(); }
  function cancelTemporary() {
    if (!current?.temporary) return false;
    current.temporary = false;
    current.cancel();
    current.paint();
    return true;
  }
  function find(stage) {
    for (const key of windows) {
      const host = cachedNativeWindow(dispatcher, key);
      if (!host || !isMountedWindowNode(stage, host)) continue;
      let name = key, view = host;
      if (key === 'TianGongWindow') view = host.awardUI;
      if (key === 'ActivityWindow') {
        view = host.viewStack?.displayedChild ?? host.viewStack?.selectedChild;
        if (!view) continue;
        name = typeof view.sendDraw === 'function' ? 'Treasure2026View' : 'TreasureView';
        const View = read(() => ctx.game.getClass(name));
        if (typeof View !== 'function' || !(view instanceof View)) continue;
      }
      if (!isMountedWindowNode(stage, view)) continue;
      const spec = pages[name], buttons = spec.buttons.map(key => view[key]);
      if (buttons.every(b => b && !b.destroyed && typeof b.event === 'function')) return { name, view, host, spec, buttons };
    }
  }
  function sync() {
    const L = ctx.window.Laya;
    if (closed || !L?.stage || !L.Sprite || !L.Text || !ctx.ui?.nativeTheme) return;
    const next = read(() => ctx.game.getDispatcher());
    if (dispatcher !== next) { release(); replay = false; dispatcher = next; watch(next); }
    if (!dispatcher) return;
    const found = find(L.stage);
    replay = found?.view.mode === 1;
    if (!found || replay) { release(); return; }
    const { view, host, spec, name, buttons } = found;
    const layer = name === 'TianGongWindow' ? view.btnsSp : view.btnSp || view.conSps || view.contentSprite || view;
    const round = spec.round?.(view);
    if (current && (current.view !== view || current.layer !== layer || current.root?.destroyed ||
      current.buttons.some((b, i) => b !== buttons[i]) || current.round !== round || !current.valid())) release();
    if (current) {
      if (current.global !== persistent()) {
        current.global = persistent();
        current.temporary = false;
        current.cancel();
        current.paint();
      }
      current.layout();
      return;
    }
    if (!layer?.addChild || layer.destroyed) return;
    const scope = new ResourceScope();
    const page = current = { ...found, layer, scope, round, pending: 0, temporary: false, global: persistent() };
    page.valid = () => {
      if (scope.closed || ctx.scope.signal.aborted || view.mode === 1 || !isMountedWindowNode(L.stage, view)
        || !isMountedWindowNode(L.stage, host) || round !== spec.round?.(view)) return false;
      if (host === view) return true;
      if (name === 'TianGongWindow') return host.awardUI === view;
      return (host.viewStack?.displayedChild ?? host.viewStack?.selectedChild) === view;
    };
    page.active = () => (page.global || page.temporary) && page.valid();
    function listen(node, event, fn) {
      if (!node?.on || !node.off || !event) return;
      node.on(event, page, fn);
      scope.add(() => node.off(event, page, fn));
    }
    try {
      addToggle(ctx, page, () => {
        if (page.pending) return page.cancelWaiting();
        if (page.global) return;
        if (!cancelTemporary()) { page.temporary = true; page.paint(); }
        refresh();
      });
      listen(view, L.Event.REMOVED, leave);
      listen(view, L.Event.UNDISPLAY, leave);
      if (host !== view) listen(host, L.Event.REMOVED, leave);
      listen(L.stage, L.Event.RESIZE, schedule);
      listen(host.viewStack, 'VIEW_STACK_SELECTED_PAGE_CHANGED', schedule);
      listen(host.tabGroup, 'TAP_CLICKED', () => { if (!page.valid()) leave(); else schedule(); });
      bindDrawInput(ctx, page, warn);
    } catch (error) { release(); warn(error); }
  }
  return {
    sync, cancelTemporary, dispose() { closed = true; watch(null); release(); },
    temporary: () => !!current?.temporary && current.valid(),
    accepts: type => !replay && current?.view.mode !== 1 && (persistent() || (!!current?.temporary && current.spec.types.includes(type) && current.valid())),
    active: view => persistent() || (current?.view === view && current.active()),
    viewFor: type => current?.spec.types.includes(type) && current.active() ? current.view : null,
    settled: (view, reset) => { if (current?.view === view) current.settled?.(reset); },
  };
}
