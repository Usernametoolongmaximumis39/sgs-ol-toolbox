import { MAP_SCENES } from './model.js';
import { read } from '../../shared/safe-read.js';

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
  let owner, releaseSend;
  const guard = original => function (...args) {
    if (canBuy()) return original.apply(this, args);
    const ged = read(() => ctx.game.getDispatcher?.()) || read(() => ctx.game.getScene().ged);
    ged?.ShowTextPrompt?.('商店未开放');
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
