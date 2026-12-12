import { ResourceScope } from './resources.js';

// Laya listens on the canvas. A release over a DOM panel, a control that
// stops stage propagation, or outside the frame may never reach the hand.
function watchMouseRelease(hand, scope, win) {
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
    if (press && event.button === 0 && mouse(event)) cancel();
  }, capture);
  // Observe the press only after the native canvas handler has claimed it.
  scope.listen(win, 'mousedown', event => {
    if (event.button !== 0 || !mouse(event) || !hand.dragCardUi || !hand.downPoint) return;
    const canvas = win.Laya?.Render?.canvas;
    if (event.target !== (canvas?.source ?? canvas ?? win.document?.getElementById('layaCanvas'))) return;
    press = { ui: hand.dragCardUi, model: hand.dragCardUi.Card, point: hand.downPoint };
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
    if (press && event.buttons === 0 && mouse(event)) cancel();
  }, capture);
}

// Classic's stopDragCard removes the stage listeners, then returns early
// without resetting the drag if its flat card left cardUis mid-gesture.
export function watchHandDrag(game, scope, sceneWatch, win) {
  let hand, binding;
  const update = () => {
    const next = game.getSelfSeatUI?.()?.cardContainer;
    if (next === hand) return;
    binding?.dispose();
    hand = next;
    if (typeof hand?.stopDragCard !== 'function' || typeof hand.ReturnNormalCardUi !== 'function' ||
        !Array.isArray(hand.cardUis)) return;
    binding = new ResourceScope();
    if (win) watchMouseRelease(hand, binding, win);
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
