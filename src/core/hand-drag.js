import { ResourceScope } from './resources.js';

// Classic's stopDragCard removes the stage listeners, then returns early
// without resetting the drag if its flat card left cardUis mid-gesture.
export function watchHandDrag(game, scope, sceneWatch) {
  let hand, binding;
  const update = () => {
    const next = game.getSelfSeatUI?.()?.cardContainer;
    if (next === hand) return;
    binding?.dispose();
    hand = next;
    if (typeof hand?.stopDragCard !== 'function' || typeof hand.ReturnNormalCardUi !== 'function' ||
        !Array.isArray(hand.cardUis)) return;
    binding = new ResourceScope();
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
