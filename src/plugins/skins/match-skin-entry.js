import { isNativePokerTable } from '../../shared/poker-table-mode.js';
import { cachedNativeWindow } from '../../shared/window-cache.js';
import { attachOtherSeatSkin, canUseOtherSeatSkin, otherSeatSkinOwner } from './other-seat-skin.js';
import { read } from '../../shared/safe-read.js';
import { resolveSkinManager } from './runtime.js';

const classicLists = new WeakSet();
export function classicOnly(view) { return classicLists.has(view.list); }

export function ensureClassicCard(view) {
  if (!classicOnly(view) || view.itemList.length) return;
  view.initDefultItem().pos(0, 16);
  view.pannelContent.size(view.pannel.width, 16 + 183);
  view.pannel.refresh();
}

function resolveWindowOpener(dispatcher) {
  if (typeof dispatcher?.ShowWindowAfterCloseOther === 'function') {
    return (name, ...args) => dispatcher.ShowWindowAfterCloseOther(name, null, ...args);
  }
  if (typeof dispatcher?.ShowWindow === 'function') {
    return (name, ...args) => dispatcher.ShowWindow(name, ...args);
  }
  if (typeof dispatcher?._ === 'function') {
    return (name, ...args) => dispatcher._(name, ...args);
  }
  if (typeof dispatcher?.event === 'function' && read(() => dispatcher._events.OPEN_WINDOW)) {
    return (name, ...args) => dispatcher.event('OPEN_WINDOW', { WindowName: name, Data: args });
  }
}

export function createMatchSkinEntry(ctx, local, open, enterOther) {
  const { game, scope, settings, window: win } = ctx;
  const entries = new Map(), others = new Map();
  ctx.ui?.onOriginalScreenshot?.(tx => {
    for (const entry of entries.values()) if (entry.button && !entry.button.destroyed) tx.hide(entry.button);
    for (const entry of others.values()) entry.screenshot(tx);
  });
  const tokens = new WeakSet();
  let picker, nativeRequest, otherRequest, nativeType, offEnter;
  const crossEnabled = () => Boolean(open && settings.get('crossServer', false) === true);
  function enabled(scene) {
    return !scope.signal.aborted && ((offEnter && settings.get('unlockSkin', false) === true) || crossEnabled()) &&
      !isNativePokerTable(scene) && !game.isReplay?.(scene);
  }
  function targetFor(owner, scene) {
    if (!enabled(scene) || !game.isInGame?.() || game.getScene() !== scene ||
        owner.destroyed || owner.visible === false || owner.activated || owner.canChangeSkin === false || !owner.seat?.IsSelf) return;
    const deputy = owner.isZhu === false;
    const id = Number(deputy ? owner.seat.General2Id : owner.seat.GeneralId);
    const target = offEnter && local.ownNativeTarget(id, deputy) || crossEnabled() && local.ownPortraitTarget(id, deputy);
    const currentOwner = deputy ? target?.ui.fuSeatUI?.topManager : target?.ui.otherTopManager;
    if (currentOwner === owner && target.seat === owner.seat) return target;
  }
  function matches(owner, scene, target) {
    const current = targetFor(owner, scene);
    return current?.general === target.general && current?.avatar === target.avatar;
  }
  function invalidateOther() {
    const request = otherRequest;
    otherRequest = undefined;
    if (!request) return;
    const owner = cachedNativeWindow(request.dispatcher, 'ChangeSkinWindow');
    if (owner?.isShowWait && owner.args?.[1] === request) {
      owner.isShowWait = false;
      owner.args = [];
    }
  }
  function currentOther(owner, target) {
    if (scope.signal.aborted || target.scene !== game.getScene() || !canUseOtherSeatSkin(owner, target)) return;
    const current = local.otherTarget(target);
    if (current && otherSeatSkinOwner(current) === owner) return current;
  }
  function getOtherEntry(target) {
    const dispatcher = read(() => game.getDispatcher());
    const manager = resolveSkinManager(game);
    const stock = read(() => manager.GetOnlineSKinList(target.id)) ?? [];
    const hasOL = stock.length || local.sameNameSkins(target.id, stock).size;
    if (hasOL || crossEnabled() && local.allowsPortrait(target)) {
      const openWindow = resolveWindowOpener(dispatcher);
      if (offEnter && openWindow) return { target, native: true, dispatcher, openWindow };
      if (!hasOL) return { target, native: false };
    }
  }
  function openOther(owner, target) {
    const current = currentOther(owner, target);
    const entry = current && getOtherEntry(current);
    if (!entry) return false;
    closePicker();
    invalidateOther();
    const account = ctx.native.account().id;
    const valid = () => ctx.native.account().id === account && currentOther(owner, target);
    if (entry.native) {
      const request = otherRequest = { ...entry, valid };
      tokens.add(request);
      entry.openWindow('ChangeSkinWindow', target.id, request);
      scope.timeout(() => { if (otherRequest === request) invalidateOther(); }, 8000);
    } else {
      picker = { valid: () => valid() && crossEnabled(),
        close: open({ target: current, chooseSource: true }) };
    }
    return true;
  }
  function withBorrowedList(owner, id, enter, allowBorrowed = true) {
    const manager = resolveSkinManager(game), view = owner.selectView;
    if (typeof view?.updateContent !== 'function' || typeof manager?.GetOnlineSKinList !== 'function') return enter();
    const rows = allowBorrowed && local.sameNameSkins(Number(id), []);
    if (!rows?.size && (!crossEnabled() || typeof view.initDefultItem !== 'function')) return enter();
    // Both native size checks close on an empty list. Discard the sizing row before drawing.
    const fallbackList = rows?.size ? [...rows.values()].map(option => option.vo) : [{ skinID: 0 }];
    const substituted = new WeakSet();
    const offList = scope.patch(manager, 'GetOnlineSKinList', get => function (general, includeHidden, ...rest) {
      const own = Reflect.apply(get, this, [general, includeHidden, ...rest]);
      if (this !== manager || Number(general) !== Number(id) || includeHidden || own?.length) return own;
      const list = fallbackList.slice(); substituted.add(list);
      return list;
    });
    // Let the native window size itself. The selector adds the borrowed cards.
    const offDraw = scope.patch(view, 'updateContent', draw => function (...drawArgs) {
      if (this === view && substituted.has(view.list)) {
        view.list = [];
        if (!rows?.size) classicLists.add(view.list);
      }
      const result = Reflect.apply(draw, this, drawArgs);
      if (this === view) ensureClassicCard(view);
      return result;
    });
    try { return enter(); }
    finally { offDraw(); offList(); }
  }
  function enterWide(owner, enter) {
    const view = owner.selectView;
    if (!crossEnabled() || typeof owner.calculateSize !== 'function' || typeof view?.calculateSize !== 'function') return enter();
    // OL switches both the frame and the grid to four columns at seven cards including classic.
    const offFrame = scope.patch(owner, 'calculateSize', size => function (count, ...rest) {
      return size.call(this, count > 1 && count < 7 ? 7 : count, ...rest);
    });
    const offGrid = scope.patch(view, 'calculateSize', size => function (...args) {
      const list = this.list;
      if (!list?.length || list.length >= 6) return size.apply(this, args);
      // Only the layout method reads this length. Keep the real list for drawing and ownership.
      this.list = new Array(6);
      try { return size.apply(this, args); }
      finally { this.list = list; }
    });
    try { return enter(); }
    finally { offGrid(); offFrame(); }
  }
  function watchNativeWindow(scene) {
    const type = scene && (crossEnabled() || settings.get('unlockSkin', false) === true || local.allowsOthers?.(scene)) &&
      read(() => game.getClass('ChangeSkinWindow'));
    if (type === nativeType) return;
    invalidateOther();
    offEnter?.(); offEnter = undefined; nativeType = type;
    if (typeof type?.prototype?.enterWindow !== 'function') return;
    offEnter = scope.patch(type.prototype, 'enterWindow', original => function (id, ...args) {
      const enter = () => enterWide(this, () => Reflect.apply(original, this, [id, ...args]));
      const token = args[0];
      if (tokens.has(token)) {
        if (token !== otherRequest || Number(id) !== token.target.id || !token.valid()) return;
        otherRequest = undefined;
        return enterOther(this, token, () => withBorrowedList(this, id, enter));
      }
      const request = nativeRequest;
      if (!request || Number(id) !== request.target.id || request.account !== ctx.native.account().id ||
          !matches(request.owner, request.scene, request.target)) return enter();
      nativeRequest = undefined;
      return withBorrowedList(this, id, enter, settings.get('unlockSkin', false) === true);
    });
  }
  function closePicker() {
    picker?.close?.();
    picker = null;
  }
  function attach(owner, scene, laya) {
    const click = laya.Event?.CLICK ?? 'click';
    const stage = laya.stage;
    let fallback;
    function release() {
      if (!fallback) return;
      const { button, nativeClick } = fallback;
      fallback = null;
      if (stage.focus === button) stage.focus = null;
      if (button.destroyed) return;
      button.off(click, owner, choose);
      button.on(click, owner, nativeClick);
      button.visible = false;
    }
    function choose(event) {
      if (!fallback?.button.visible || !matches(owner, scene, fallback.target)) return;
      event?.stopPropagation?.();
      closePicker();
      const { target, native, nativeClick } = fallback;
      if (native) {
        if (!offEnter) return;
        nativeRequest = { owner, scene, target, account: ctx.native.account().id };
        const request = nativeRequest;
        scope.timeout(() => { if (nativeRequest === request) nativeRequest = undefined; }, 8000);
        return nativeClick.call(owner, event);
      }
      if (!crossEnabled() || !local.ownPortraitTarget(target.id, target.deputy)) return;
      picker = { owner, scene, target, account: ctx.native.account().id, close: open({ target, chooseSource: true }) };
    }
    const offOver = scope.patch(owner, 'OnSomeTextureOver', original => function (...args) {
      if (this !== owner) return Reflect.apply(original, this, args);
      release();
      const target = targetFor(owner, scene);
      const manager = target && resolveSkinManager(game);
      const method = 'HaveOnlineByGeneralId';
      if (typeof manager?.[method] !== 'function') return Reflect.apply(original, owner, args);
      let missingSkin = false;
      // Let the game create and position its seat button through the usual hover path.
      // The catalogue itself stays available to every other caller with its real data.
      const restore = read(() => scope.patch(manager, method, stock => function (id, ...rest) {
        const hasSkin = Reflect.apply(stock, this, [id, ...rest]);
        if (this !== manager || hasSkin !== false || Number(id) !== target.id) return hasSkin;
        const portrait = crossEnabled() && local.ownPortraitTarget(target.id, target.deputy);
        const native = Boolean(offEnter && (portrait || local.ownNativeTarget(target.id, target.deputy) && local.sameNameSkins(target.id, []).size));
        if (!native && !portrait) return hasSkin;
        missingSkin = { native };
        return true;
      }));
      let result;
      try { result = Reflect.apply(original, owner, args); }
      finally { restore?.(); }
      const button = owner.skinBtn;
      if (missingSkin && button?.visible && !button.destroyed && typeof button.on === 'function' && typeof button.off === 'function') {
        const nativeClick = owner.onSKinClick;
        button.off(click, owner, nativeClick);
        button.on(click, owner, choose);
        fallback = { button, nativeClick, target, ...missingSkin };
      }
      return result;
    });
    const offOut = scope.patch(owner, 'OnSomeTextureOut', original => function (...args) {
      if (this === owner) release();
      return Reflect.apply(original, this, args);
    });
    return {
      scene, stage, choose,
      get button() { return fallback?.button; },
      update() {
        if (fallback && (fallback.button !== owner.skinBtn || !matches(owner, scene, fallback.target))) release();
      },
      dispose() { release(); offOut(); offOver(); },
    };
  }
  function update(scene) {
    if (nativeRequest && (nativeRequest.scene !== scene || nativeRequest.account !== ctx.native.account().id)) nativeRequest = undefined;
    watchNativeWindow(scene);
    const laya = win.Laya ?? win.laya;
    const ui = scene && laya?.stage && enabled(scene) && game.getSelfSeatUI?.();
    const owners = ui ? [ui.otherTopManager, ui.fuSeatUI?.topManager] : [];
    const otherOwners = new Set();
    if (scene && laya?.stage && local.allowsOthers?.(scene)) {
      const self = game.getSelfSeatUI?.();
      for (const seatUI of game.getSeatUIs?.() ?? []) {
        if (!seatUI || seatUI === self || (seatUI.Seat ?? seatUI.seat)?.IsSelf) continue;
        otherOwners.add(seatUI.otherTopManager);
        otherOwners.add(seatUI.fuSeatUI?.topManager);
      }
    }
    for (const [owner, entry] of others) {
      if (entry.scene === scene && entry.stage === laya?.stage && otherOwners.has(owner) && !owner.destroyed) continue;
      entry.dispose();
      others.delete(owner);
    }
    for (const owner of otherOwners) {
      if (!owner || owner.destroyed || others.has(owner) || typeof owner.onSKinClick !== 'function' ||
          typeof owner.OnSomeTextureOver !== 'function' || typeof owner.OnSomeTextureOut !== 'function' ||
          typeof owner.addDrawChild !== 'function') continue;
      const seats = () => local.otherTargets().filter(target => otherSeatSkinOwner(target) === owner)
        .map(getOtherEntry).filter(Boolean);
      others.set(owner, { scene, ...attachOtherSeatSkin(ctx, owner, laya, seats, openOther) });
    }
    for (const entry of others.values()) entry.update();
    if (otherRequest && !otherRequest.valid()) invalidateOther();
    for (const [owner, entry] of entries) {
      if (entry.scene !== scene || entry.stage !== laya?.stage || owner.destroyed || !owners.includes(owner)) {
        entry.dispose();
        entries.delete(owner);
      }
    }
    for (const owner of owners) {
      if (!owner || owner.destroyed || entries.has(owner) || typeof owner.onSKinClick !== 'function' ||
          typeof owner.OnSomeTextureOver !== 'function' || typeof owner.OnSomeTextureOut !== 'function') continue;
      entries.set(owner, attach(owner, scene, laya));
    }
    for (const entry of entries.values()) entry.update();
    if (picker && (picker.valid ? !picker.valid() : !entries.has(picker.owner) ||
        picker.account !== ctx.native.account().id || !matches(picker.owner, picker.scene, picker.target))) closePicker();
  }
  scope.listen(win, 'keydown', event => {
    if ((!entries.size && !others.size) || event.defaultPrevented ||
        event.composedPath()[0]?.closest?.('input,select,textarea,button,[contenteditable],dialog')) return;
    const available = [...entries.values(), ...[...others.values()].flatMap(entry => [...entry.actions.values()])]
      .filter(entry => entry.button?.visible);
    if (!available.length) return;
    const { stage } = available[0];
    const index = available.findIndex(entry => entry.button === stage.focus);
    if (index >= 0 && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) available[index].choose(event);
    } else if (event.key === 'Tab' && (index >= 0 || !stage.focus)) {
      const next = available[index < 0 ? (event.shiftKey ? available.length - 1 : 0) : index + (event.shiftKey ? -1 : 1)];
      stage.focus = next?.button ?? null;
      available[index]?.paint?.(false);
      next?.paint?.(true);
      if (next) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
  }, true);
  scope.add(() => { invalidateOther(); closePicker(); update(null); });
  return update;
}
