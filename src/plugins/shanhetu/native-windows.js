import { read } from '../../shared/safe-read.js';
import { isNativeNodeMounted } from '../../shared/native-tree.js';

const SHOP_WINDOW = 'RogueJiShiWindow';
const RESULT_WINDOW = 'RogueLike1v1ZhanJiWindow';
export const CHOICE_WINDOWS = ['RogueAwardSelectWindow', 'RogueCampSelectWindow'];

export function mounted(node, stage) {
  return isNativeNodeMounted(node, stage, 24);
}

export function nativeWindow(game, stage, name) {
  const handlers = read(() => game.getDispatcher()._events.OPEN_WINDOW);
  for (const handler of Array.isArray(handlers) ? handlers.slice(0, 32) : [handlers]) {
    const dict = read(() => handler.caller.WindowInstanceDict);
    const win = read(() => dict.getStringKey(name)) || read(() => dict.get(name));
    if (mounted(win, stage)) return win;
  }
  return null;
}

export function nativeTipManager(dispatcher) {
  const handlers = read(() => dispatcher._events.TIPS_OUT_EVENT);
  for (const handler of Array.isArray(handlers) ? handlers.slice(0, 16) : [handlers]) {
    const owner = handler?.caller;
    if (typeof owner?.ShowStaticTip === 'function') return owner;
  }
  return null;
}

export function nativeConfirmLayer(dispatcher) {
  const handlers = read(() => dispatcher._events.SHOW_COMFIRM_TIPS_EVENT);
  for (const handler of Array.isArray(handlers) ? handlers.slice(0, 32) : [handlers]) {
    const layer = handler?.caller;
    if (typeof layer?.HideConfirmWin === 'function') return layer;
  }
  return null;
}

export function createRogueResultDismiss(ctx) {
  let bound, release;
  const caller = {};
  ctx.scope.add(() => release?.());
  return () => {
    const stage = ctx.window.Laya?.stage;
    const win = stage && nativeWindow(ctx.game, stage, RESULT_WINDOW);
    if (bound === win) return;
    release?.();
    bound = release = undefined;
    if (!win || typeof win.onClickClose !== 'function') return;
    const { baseInfoSp, resultSp, modalBg } = win;
    const textures = baseInfoSp?.textureList;
    if (!Array.isArray(textures)) return;
    // The client installs its close target after revealing the footer hint.
    const closeTarget = textures.find(node => {
      const handlers = read(() => node._events.click);
      return (Array.isArray(handlers) ? handlers : [handlers])
        .some(handler => handler?.caller === win && handler.method === win.onClickClose);
    });
    if (!closeTarget) return;
    const areas = [baseInfoSp, resultSp, modalBg].filter(node => typeof node?.on === 'function' && typeof node.off === 'function');
    let lastResult, lastClick = 0;
    const click = event => {
      const area = event?.currentTarget;
      if (ctx.scope.closed || event?.target !== area || !areas.includes(area) || !mounted(win, stage)
        || !win.msgGameOver || win.loading || win.closeing || win.isShare || win.shareMaskSp?.visible
        || win.shareSp?.visible || baseInfoSp.visible === false || !closeTarget.mouseEnabled || closeTarget.renderVisible === false) return;
      // A flat button lives in its parent's texture list and can have the same
      // Laya event target as the background. Let the native hit test decide.
      if (area === modalBg ? win.closeOnClickModal
        : typeof area.getTextureByPosition !== 'function' || area.getTextureByPosition(event.stageX, event.stageY)) return;
      const now = Date.now();
      if (lastResult === win.msgGameOver && now - lastClick < 1000) return;
      lastResult = win.msgGameOver;
      lastClick = now;
      event.stopPropagation?.();
      win.onClickClose();
    };
    for (const area of areas) area.on('click', caller, click);
    bound = win;
    release = () => { for (const area of areas) area.off('click', caller, click); };
  };
}

// The full-run ending illustration precedes the score sheet. Its native
// footer calls closeView to reveal that sheet, without leaving the run window.
export function createRogueEndingDismiss(ctx) {
  const caller = {};
  let bound, release;
  ctx.scope.add(() => release?.());
  return () => {
    if (ctx.scope.closed) return;
    const stage = ctx.window.Laya?.stage;
    const win = stage && nativeWindow(ctx.game, stage, 'RogueZhanJiWindow');
    const view = win?.mulEndingView, modal = win?.modalBg;
    if (bound && bound.view === view && bound.win === win && bound.modal === modal) return;
    release?.();
    bound = release = undefined;
    if (!view?.on || !view.off || !view.globalToLocal || !view.getTextureByPosition) return;
    const areas = [view];
    if (modal?.on && modal.off) areas.push(modal);
    const click = event => {
      const area = event?.currentTarget, button = view.closeBtn, bg = view.bg;
      if (ctx.scope.closed || event?.target !== area || !areas.includes(area)
        || win.mulEndingView !== view || !mounted(view, stage) || !mounted(win, stage)
        || win.loading || win.closeing || !view.resultData || view.resultData !== win.resultData
        || typeof view.callback !== 'function' || typeof view.closeView !== 'function'
        || !button?.enabled || !button.background?.mouseEnabled || !button.background.renderVisible || !bg
        || (area === modal && (win.modalBg !== modal || win.closeOnClickModal))) return;
      const handlers = read(() => button._events.click);
      if (!(Array.isArray(handlers) ? handlers : [handlers])
        .some(h => h?.caller === view && h.method === view.closeView)) return;
      // At wide aspect ratios the illustration extends beyond the view's hit
      // box. Only accept its painted rectangle on this window's own backdrop.
      const point = view.globalToLocal(new ctx.window.Laya.Point(event.stageX, event.stageY));
      if (!(point.x >= bg.x && point.y >= bg.y && point.x < bg.x + bg.width && point.y < bg.y + bg.height)) return;
      const hit = view.getTextureByPosition(event.stageX, event.stageY);
      if (hit && !(area === modal && hit === button.background)) return;
      event.stopPropagation?.();
      view.closeView();
    };
    for (const area of areas) area.on('click', caller, click);
    bound = { win, view, modal };
    release = () => { for (const area of areas) area.off('click', caller, click); };
  };
}

export function createSchoolWindowSync(ctx, sync) {
  const caller = {};
  let dispatcher = null, win = null, refreshButton = null, tabGroup = null;
  let queued = false;

  function schedule() {
    if (queued) return;
    queued = true;
    // Read after the native listeners finish mounting or rebuilding the window.
    Promise.resolve().then(() => {
      queued = false;
      if (!ctx.scope.signal.aborted) sync();
    });
  }
  const onWindow = name => { if (name === SHOP_WINDOW || CHOICE_WINDOWS.includes(name)) schedule(); };
  const onOpen = event => onWindow(event?.WindowName);
  const windowEvents = [['OPEN_WINDOW', onOpen], ['OPENED_WINDOW', onWindow], ['windowClosed', onWindow]];
  function setDispatcher(next) {
    if (dispatcher === next) return;
    for (const [event, handler] of windowEvents) {
      dispatcher?.off(event, caller, handler);
      next?.on(event, caller, handler);
    }
    dispatcher = next;
  }
  function setRefreshButton(next) {
    if (refreshButton === next) return;
    refreshButton?.off('click', caller, schedule);
    next?.on('click', caller, schedule);
    refreshButton = next;
  }
  function setTabGroup(next) {
    if (tabGroup === next) return;
    tabGroup?.off('TAP_CLICKED', caller, schedule);
    next?.on('TAP_CLICKED', caller, schedule);
    tabGroup = next;
  }
  function update(enabled) {
    const stage = enabled && ctx.window?.Laya?.stage;
    const ged = stage && ctx.game.getDispatcher?.();
    setDispatcher(typeof ged?.on === 'function' && typeof ged.off === 'function' ? ged : null);
    const candidate = stage ? nativeWindow(ctx.game, stage, SHOP_WINDOW) : null;
    const next = candidate?.panel && !candidate.panel.destroyed ? candidate : null;
    const button = next?.refreshBtn;
    setRefreshButton(typeof button?.on === 'function' && typeof button.off === 'function' ? button : null);
    const tabs = next?.tabGroup;
    setTabGroup(typeof tabs?.on === 'function' && typeof tabs.off === 'function' ? tabs : null);
    const opened = Boolean(next && next !== win);
    win = next;
    return { win, opened };
  }

  ctx.scope.add(() => { setTabGroup(null); setRefreshButton(null); setDispatcher(null); });
  return { update };
}

export function windowByClass(game, stage, name) {
  const cls = read(() => game.getClass(name));
  if (typeof cls !== 'function') return null;
  const stack = [stage];
  for (let i = 0; i < 768 && stack.length; i++) {
    const node = stack.pop();
    if (!node || node.destroyed || node.visible === false) continue;
    if (node instanceof cls) return node;
    if (Array.isArray(node._children)) stack.push(...node._children.slice(0, 256));
  }
  return null;
}
