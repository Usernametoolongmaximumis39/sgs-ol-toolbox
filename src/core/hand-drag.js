import { ResourceScope } from './resources.js';

function gameCanvas(win) {
  const rendered = win?.Laya?.Render?.canvas;
  return rendered?.source ?? rendered ?? win?.document?.getElementById('layaCanvas');
}

// Laya listens on the canvas. A release over a DOM panel, a control that
// stops stage propagation, or outside the frame may never reach the hand.
function watchMouseRelease(hand, scope, win, canvas) {
  let press;
  const capture = { capture: true, passive: true };
  const mouse = event => event.isTrusted && !event.sourceCapabilities?.firesTouchEvents;
  function cancel() {
    const held = press;
    press = null;
    if (!held || hand.destroyed || hand.downPoint !== held.point ||
        hand.dragCardUi !== held.ui || held.ui.Card !== held.model) return;
    // Use the native no-card exit. Completing a drag here would move cards
    // according to the next hover and could synchronize an unintended order.
    const moving = hand.dragIng;
    hand.dragCardUi = null;
    hand.stopDragCard();
    if (!moving) return;
    // Native moves draw a flat face at the front. Layout alone restores
    // coordinates but leaves that face stealing clicks on overlapping cards.
    const { ui } = held;
    const index = hand.cardUis?.indexOf(ui);
    const before = index >= 0 ? hand.cardUis[index + 1]?.startIndex : undefined;
    if (ui.isFlat && !ui.destroyed && Number.isInteger(before) && before >= 0 &&
        ui.startIndex > before && typeof ui.clear === 'function' && typeof ui.Draw === 'function') {
      ui.clear(false);
      ui.Draw(hand, before);
    }
    hand.invalidateLayoutHandCard?.();
  }
  scope.listen(win, 'mousedown', event => {
    if (event.button !== 0 || !mouse(event)) return;
    if (press) cancel();
    // Classic skips the first mousedown after touchend, even if the browser
    // already suppressed the compatibility click. Only a confirmed physical
    // press on this canvas can consume that flag ahead of Laya.
    const manager = win.Laya?.MouseManager;
    if (canvas && event.target === canvas && event.sourceCapabilities?.firesTouchEvents === false &&
        manager?.enabled === true && manager._isTouchRespond === true && Number.isNaN(manager.instance?._curTouchID)) {
      manager._isTouchRespond = false;
    }
  }, capture);
  // Listen after Laya on the canvas itself. A channel page can stop the
  // event at the canvas or document before it bubbles to the frame window.
  scope.listen(canvas?.addEventListener ? canvas : win, 'mousedown', event => {
    if (event.button !== 0 || !mouse(event) || !hand.dragCardUi || !hand.downPoint) return;
    if (event.target !== canvas) return;
    press = { ui: hand.dragCardUi, model: hand.dragCardUi.Card, point: hand.downPoint,
      clientX: event.clientX, screenX: event.screenX };
  });
  scope.listen(win, 'mouseup', event => {
    if (press && event.button === 0 && mouse(event)) cancel();
  });
  scope.listen(win, 'pointercancel', event => {
    if (press && event.pointerType === 'mouse' && mouse(event)) cancel();
  }, capture);
  // A frame cannot observe a mouseup in its parent. On return, stop the
  // abandoned press before Laya treats a button-free move as a real drag.
  scope.listen(win, 'mousemove', event => {
    if (!press || !mouse(event) || !Number.isInteger(event.buttons)) return;
    if (!(event.buttons & 1)) return cancel();
    // A wrapper moving beneath a stationary pointer changes the game's
    // horizontal coordinate. Starting a native drag would deselect the card.
    if (!hand.dragIng && win.top !== win && Math.abs(event.screenX - press.screenX) <= 1 &&
        Math.abs(event.clientX - press.clientX) >= 5) cancel();
  }, capture);
  // A replaced canvas can no longer deliver the matching release.
  scope.add(() => { if (press && gameCanvas(win) !== canvas) cancel(); });
}

// Classic's stopDragCard removes the stage listeners, then returns early
// without resetting the drag if its flat card left cardUis mid-gesture.
export function watchHandDrag(game, scope, sceneWatch, win) {
  let hand, canvas, binding;
  const update = () => {
    const next = game.getSelfSeatUI?.()?.cardContainer;
    const surface = next && gameCanvas(win);
    if (next === hand && surface === canvas) return;
    binding?.dispose();
    hand = next;
    canvas = surface;
    if (typeof hand?.stopDragCard !== 'function' || typeof hand.ReturnNormalCardUi !== 'function' ||
        !Array.isArray(hand.cardUis)) return;
    binding = new ResourceScope();
    if (canvas) watchMouseRelease(hand, binding, win, canvas);
    binding.patch(hand, 'stopDragCard', original => function (...args) {
      if (this === next && this.dragIng && this.dragCardUi && Array.isArray(this.cardUis) && !this.cardUis.includes(this.dragCardUi)) {
        this.dragCardUi = null;
      }
      return Reflect.apply(original, this, args);
    });
    binding.patch(hand, 'ReturnNormalCardUi', original => function (card, ...args) {
      // Mouse down also claims the card before dragIng becomes true. Release
      // that gesture before the pool can lend the same object to a new card.
      if (this === next && card && this.dragCardUi === card) {
        this.dragCardUi = null;
        this.stopDragCard();
      }
      return Reflect.apply(original, this, [card, ...args]);
    });
  };
  scope.add(sceneWatch.watch(update, 300, true));
  scope.add(() => binding?.dispose());
}
