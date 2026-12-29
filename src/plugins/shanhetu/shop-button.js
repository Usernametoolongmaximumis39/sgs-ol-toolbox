import { MAP_SCENES } from './model.js';
import { read } from '../../shared/safe-read.js';
import { requestNative } from '../../shared/request-native.js';

// Own only the map's existing button; keep server shop flags and click handling intact.
export function createShopButtonReveal(ctx) {
  let owner = null, button = null, prior = false, off = null;
  function restore() {
    off?.(); off = null;
    if (button && !button.destroyed && button.visible === true) button.visible = prior;
    owner = button = null;
  }
  function reveal() {
    if (!button || button.destroyed) return;
    if (button.visible !== true) { prior = button.visible; button.visible = true; }
  }
  ctx.ui?.onOriginalScreenshot?.(tx => {
    if (button && !button.destroyed && owner?.shopBtn === button && button.visible === true) {
      tx.set(button, 'visible', prior);
    }
  });
  function refresh(scene, enabled = true) {
    const left = enabled && MAP_SCENES.has(scene?.SceneName || scene?.sceneName || scene?.name) ? scene?.leftView : null;
    const next = left?.shopBtn;
    if (owner !== left || button !== next || next?.destroyed) {
      restore();
      if (!left || !next || next.destroyed) return;
      owner = left; button = next; prior = next.visible;
      if (typeof left.UpdateShopData === 'function') off = ctx.scope.patch(left, 'UpdateShopData', original => function (...args) {
        const result = original.apply(this, args);
        if (this === owner && this.shopBtn === button) { prior = button.visible; reveal(); }
        return result;
      });
    }
    reveal();
  }
  ctx.scope.add(restore);
  return { refresh, clear: restore };
}

export function createShopPurchaseGuard(ctx, canBuy) {
  const clicks = new Map();
  let owner, releaseSend, requesting = false;
  const guard = original => function (...args) {
    const open = canBuy();
    if (open && (ctx.permissions == null || ctx.permissions.has?.('spend') === true)) return original.apply(this, args);
    const ged = read(() => ctx.game.getDispatcher?.()) || read(() => ctx.game.getScene().ged);
    if (!open) return ged?.ShowTextPrompt?.('商店未开放');
    // Laya recycles purchase handlers, and the target or price may change
    // during consent. Never replay a click or a send after a permission dialog.
    if (requesting) return;
    requesting = true;
    const manager = owner;
    Promise.resolve(requestNative(ctx, 'spend', '山河商店购买会消耗局内铜钱，应用加点方案还可消耗图册。授权后请再次点击购买。', () => true))
      .then(ok => {
        if (!ctx.scope.signal.aborted && owner === manager && canBuy())
          ged?.ShowTextPrompt?.(ok ? '已授权，请核对商品后再次点击购买' : '未获得消费与道具权限，未购买');
      }).catch(error => ctx.reportError?.(error)).finally(() => { requesting = false; });
  };
  return (manager, win) => {
    // A confirmation can outlive the card. Recheck at the actual native send.
    if (owner !== manager) {
      releaseSend?.();
      owner = manager;
      releaseSend = typeof manager?.SendClientRoguoLikeBuyShopItem === 'function'
        ? ctx.scope.patch(manager, 'SendClientRoguoLikeBuyShopItem', guard) : null;
    }
    // Laya captures the callback when the card is created. Guard that exact
    // listener before balance checks or replacement dialogs, then release it
    // when the shop changes tabs or returns cards to the pool.
    const keep = new Set();
    const cards = win?.itemList;
    if (Array.isArray(cards) && cards.length <= 128) for (const card of cards) {
      const button = card?.tongqianBtn;
      if (!button || button.destroyed || button.parent !== card || typeof card.onBuyBtnClick !== 'function') continue;
      const handlers = button._events?.click;
      for (const h of Array.isArray(handlers) ? handlers.slice(0, 16) : [handlers]) {
        if (h?.caller !== card || h.once) continue;
        if (h.method === card.onBuyBtnClick) {
          // Laya may recycle the same Handler for another card before this sync.
          clicks.get(h)?.();
          clicks.set(h, ctx.scope.patch(h, 'method', guard));
        }
        if (clicks.has(h)) keep.add(h);
      }
    }
    for (const [handler, release] of clicks) if (!keep.has(handler)) {
      release();
      clicks.delete(handler);
    }
  };
}
