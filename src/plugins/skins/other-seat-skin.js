import { read } from '../../shared/safe-read.js';
import { resolveSkinManager } from './runtime.js';

const furniture = ['infoBtn', 'propBtn', 'lookOnBtn', 'viewHandCardBtn', 'changeReplayBtn', 'voiceBtn'];

export function otherSeatSkinOwner(target) {
  return (target.deputy && target.ui.fuSeatUI?.topManager) || target.ui.otherTopManager;
}

export function canUseOtherSeatSkin(owner, target) {
  return owner?.seat === target.seat && !owner.destroyed && owner.visible !== false &&
    owner.canChangeSkin !== false && !owner.activated && !target.ui.activated && !target.ui.Activated &&
    !target.ui.fuSeatUI?.activated && target.avatar.visible !== false;
}

function originalHover(owner) {
  let hover;
  for (let candidate = owner; candidate; candidate = Object.getPrototypeOf(candidate)) {
    const method = Object.getOwnPropertyDescriptor(candidate, 'OnSomeTextureOver')?.value;
    if (typeof method === 'function') hover = method;
  }
  return hover;
}

function removeButton(owner, button) {
  if (button.destroyed) return;
  if (button.ToolTip) button.ToolTip = '';
  if (typeof owner.removeDrawChild === 'function') owner.removeDrawChild(button, true);
  else button.destroy?.(true);
}

function createNativeButton(ctx, owner, target, nativeHover) {
  const manager = resolveSkinManager(ctx.game);
  if (typeof manager?.HaveOnlineByGeneralId !== 'function') return;
  const { seat, isZhu, skinBtn } = owner;
  const hadSkinBtn = Object.hasOwn(owner, 'skinBtn');
  const view = Object.create(seat, {
    IsSelf: { value: true },
    GetStateValue: { value: key => seat.GetStateValue?.(key) ?? 0 },
  });
  // Els allocates qjt through its own textures and draw layer. Only its
  // synchronous hover call sees this view. The shared seat model is untouched.
  const off = ctx.scope.patch(manager, 'HaveOnlineByGeneralId', original => function (id, ...args) {
    if (this === manager && owner.seat === view) return true;
    return Reflect.apply(original, this, [id, ...args]);
  });
  let button;
  try {
    owner.seat = view;
    owner.isZhu = !target.deputy;
    owner.skinBtn = null;
    nativeHover.call(owner, null);
    button = owner.skinBtn;
    return button;
  } finally {
    const abandoned = !button && owner.skinBtn !== skinBtn && owner.skinBtn;
    owner.seat = seat;
    owner.isZhu = isZhu;
    if (hadSkinBtn) owner.skinBtn = skinBtn;
    else delete owner.skinBtn;
    off();
    if (abandoned) removeButton(owner, abandoned);
  }
}

function position(owner, target, { button, nativeX, nativeY }, Point) {
  const shared = owner === target.ui.otherTopManager &&
    target.ui.seatAvatarFu && !target.ui.fuSeatUI?.topManager;
  const width = Number(owner.overMask?.width || owner.width || 154);
  const height = Number(owner.overMask?.height || owner.height || 154);
  const left = shared && target.deputy ? width / 2 : 0;
  const right = shared && !target.deputy ? width / 2 : width;
  const w = button.width, h = button.height;
  if (!(w > 0 && h > 0 && right - left >= w + 8)) return false;
  const occupied = [];
  for (const top of [target.ui.otherTopManager, target.ui.fuSeatUI?.topManager]) {
    for (const key of furniture) {
      const node = top?.[key];
      if (node?.visible !== true) continue;
      // Flat textures and the Laya text-layer buttons share seat coordinates.
      let x = node.renderX, y = node.renderY;
      const parent = node.parent ?? top?.textSprite;
      if (!Number.isFinite(x) && parent?.localToGlobal && owner.render?.globalToLocal && Point) {
        const point = owner.render.globalToLocal(parent.localToGlobal(new Point(node.x, node.y)));
        x = point.x; y = point.y;
      }
      if (Number.isFinite(x) && Number.isFinite(y)) occupied.push([x, y, node.renderWidth ?? node.width, node.renderHeight ?? node.height]);
    }
  }
  const sx = owner.renderScaleX || 1, sy = owner.renderScaleY || 1;
  const originX = owner.renderX || 0, originY = owner.renderY || 0;
  const xs = shared && !target.deputy
    ? [right - w - 5, left + 5]
    : [Math.max(left + 5, Math.min(nativeX, right - w - 5)), right - w - 5, left + 5];
  for (const y of [nativeY, height - h - 5, 5]) {
    if (y < 0 || y + h > height) continue;
    for (const x of xs) {
      if (x < left || x + w > right) continue;
      const ax = originX + x * sx, ay = originY + y * sy;
      if (occupied.some(([bx, by, bw, bh]) =>
        ax < bx + bw + 2 && ax + w * sx + 2 > bx && ay < by + bh + 2 && ay + h * sy + 2 > by)) continue;
      button.x = Math.round(x);
      button.y = Math.round(y);
      return true;
    }
  }
  return false;
}

export function attachOtherSeatSkin(ctx, owner, laya, seats, open) {
  const click = laya.Event?.CLICK ?? 'click', stage = laya.stage;
  const nativeHover = originalHover(owner);
  const actions = new Map();
  // The native draw layer already tracks the hovered texture when the switch is enabled.
  let stock, hovered = owner.render?.lastRolloverTexute?.parentContainer === owner;
  function release(deputy) {
    const action = actions.get(deputy);
    if (!action) return;
    actions.delete(deputy);
    const { button, choose } = action;
    if (stage.focus === button) stage.focus = null;
    const { render, overMask } = owner;
    if (render?.lastRolloverTexute === button) {
      // Keep the native exit event attached to the portrait after removing the hovered button.
      render.lastRolloverTexute = overMask?.parentContainer === owner ? overMask : null;
      if (!render.lastRolloverTexute) hovered = false;
    }
    button.off(click, owner, choose);
    button.visible = false;
    removeButton(owner, button);
  }
  function hide(restoreStock = true) {
    for (const deputy of actions.keys()) release(deputy);
    if (stock && owner.skinBtn === stock && !stock.destroyed) stock.visible = restoreStock;
    stock = null;
  }
  function update() {
    if (!hovered) return;
    const targets = seats().filter(({ target }) => canUseOtherSeatSkin(owner, target));
    for (const [deputy, action] of actions) {
      if (!targets.some(({ target }) => target.deputy === deputy && target.general === action.target.general &&
          target.avatar === action.target.avatar && target.seat === action.target.seat)) release(deputy);
    }
    for (const { target } of targets) {
      let action = actions.get(target.deputy);
      if (!action) {
        const button = read(() => createNativeButton(ctx, owner, target, nativeHover));
        if (!button) continue;
        button.off(click, owner, owner.onSKinClick);
        button.name = target.deputy ? 'sgs-other-deputy-skin' : 'sgs-other-main-skin';
        button.ToolTip = '更换' + (target.deputy ? '副将' : '主将') + '皮肤 · ' + target.name;
        const choose = event => {
          if (!button.visible || !canUseOtherSeatSkin(owner, target)) return;
          if (open(owner, target)) event?.stopPropagation?.();
        };
        button.on(click, owner, choose);
        action = { button, target, choose, stage, nativeX: button.x ?? 90, nativeY: button.y ?? 27, paint: focused => {
          if (focused) button.onBtnRollOver?.();
          else button.onBtnRollOut?.();
        } };
        actions.set(target.deputy, action);
      }
      action.button.visible = position(owner, target, action, laya.Point);
      if (!action.button.visible && stage.focus === action.button) stage.focus = null;
    }
    if (stock && ![...actions.values()].some(action => action.button.visible)) {
      stock.visible = !owner.activated;
      stock = null;
    }
    if (owner.skinBtn?.visible && [...actions.values()].some(action => action.button.visible)) {
      stock = owner.skinBtn;
      stock.visible = false;
    }
  }
  const offOver = ctx.scope.patch(owner, 'OnSomeTextureOver', original => function (...args) {
    const result = Reflect.apply(original, this, args);
    if (this === owner) { hovered = true; update(); }
    return result;
  });
  const offOut = ctx.scope.patch(owner, 'OnSomeTextureOut', original => function (...args) {
    if (this === owner) { hovered = false; hide(); }
    return Reflect.apply(original, this, args);
  });
  const offTextOver = typeof owner.OnTextSpriteOver === 'function'
    ? ctx.scope.patch(owner, 'OnTextSpriteOver', original => function (...args) {
        const result = Reflect.apply(original, this, args);
        if (this === owner && hovered) update();
        return result;
      })
    : () => {};
  // The stock seat setter runs synchronously when a card starts selecting targets.
  const activated = Object.getOwnPropertyDescriptor(owner, 'Activated');
  let inherited = activated;
  for (let proto = Object.getPrototypeOf(owner); proto && !inherited; proto = Object.getPrototypeOf(proto)) {
    inherited = Object.getOwnPropertyDescriptor(proto, 'Activated');
  }
  let setActivated;
  if (inherited?.set && (!activated || activated.configurable)) {
    setActivated = function (value) {
      inherited.set.call(this, value);
      if (this === owner && value) hide(false);
    };
    Object.defineProperty(owner, 'Activated', { ...inherited, configurable: true, set: setActivated });
  }
  return { stage, actions, update, screenshot(tx) {
    for (const { button } of actions.values()) if (!button.destroyed) tx.hide(button);
    if (stock && stock === owner.skinBtn && !stock.destroyed && !owner.activated) tx.set(stock, 'visible', true);
  }, dispose() {
    hide(); offTextOver(); offOut(); offOver();
    if (setActivated && Object.getOwnPropertyDescriptor(owner, 'Activated')?.set === setActivated) {
      if (activated) Object.defineProperty(owner, 'Activated', activated);
      else delete owner.Activated;
    }
  } };
}
