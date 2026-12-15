import { read } from '../shared/safe-read.js';
import { isNativePokerTable } from '../shared/poker-table-mode.js';

// Classic removes the scene and announces animate_out_complete before it
// destroys the seat layer. If destruction fails the next table can reuse the
// same seat models. The old self then receives draw and APPLY_ROUND_STATE,
// starting a second, single-card play selector on the very same cards.
function detached(scene, layer, self) {
  return scene?.parent === null && scene.displayedInStage === false && scene.seatContainer === layer &&
    layer?.parent === scene && layer.SelfSeatUi === self && self?.parent === layer &&
    self.displayedInStage === false && self.cardContainer?.parent === self;
}

function releaseSelection(game, scene, layer, self) {
  if (!detached(scene, layer, self)) return;
  // Do not call EndSelector, ClearCards or ReconnectClear on shared models.
  // Even clearing the detached selector can deselect a live card or target.
  const hand = self.cardContainer;
  // These two listeners belong to the hand itself, outside the seat's
  // unbinder. The first one rebuilds conversion skills on the shared cards.
  const dispatcher = read(() => scene.ged ?? game.getDispatcher?.());
  if (typeof hand.skillOrStateDataChange === 'function')
    read(() => dispatcher?.off('CARD_LABLE_STATE_CHANGE', hand, hand.skillOrStateDataChange));
  if (typeof hand.onCardBasicAttributesChange === 'function')
    read(() => dispatcher?.off('CARD_BASIC_ATTRIBUTES_CHANGE', hand, hand.onCardBasicAttributesChange));
  for (const zone of [hand.cardUis, hand.equipCardUis, hand.muniuCardUis, hand.additionalCardUis,
    hand.stateCardUis, hand.virtualCardUis, hand.tempHandCardUis]) {
    if (!Array.isArray(zone)) continue;
    for (const ui of zone) read(() => {
      // A pooled face might already belong to a new hand. Unsubscribe the
      // old controller by identity, never the live model-to-face binding.
      if (typeof hand.CardUI_SelectedChanged === 'function') ui?.off?.('SELECTED_CHANGED', hand, hand.CardUI_SelectedChanged);
      if (typeof hand.CardUI_Click === 'function') ui?.off?.('CARD_CLICK', hand, hand.CardUI_Click);
    });
  }
  // Table seats are controllers with artwork on several layers. They need
  // not be children of the seat layer. Its own unbinder names the old caller.
  for (const ui of layer.seatUIs ?? []) read(() => layer.RemoveSeatUiEvent(ui));
  if (self.seat) read(() => self.removeSeatListener(self.seat));
}

function subscribed(handlers, ui, method) {
  return typeof ui?.[method] === 'function' && Array.isArray(handlers) &&
    handlers.some(h => h?.caller === ui && h.method === ui[method]);
}

// Also cover a table left behind before this instance of the core started.
// Require both native bindings on both controllers and distinct scene roots.
function releaseCompetingSeats(game, scene) {
  const self = scene.SelfSeatUi, seat = self?.seat;
  const draw = seat?._events?.draw, apply = seat?._events?.APPLY_ROUND_STATE;
  if (!subscribed(draw, self, 'seat_DrawCard') || !subscribed(apply, self, 'seat_ApplyRoundState') ||
      !seat.IsSelf || seat.IsAiControl || scene.displayedInStage !== true || self.displayedInStage !== true ||
      game.getRenderedScene() !== scene || game.getSelfSeatUI() !== self || game.isReplay(scene)) return;
  for (const old of new Set(draw.map(h => h?.caller))) {
    if (!old || old === self || old.seat !== seat || old.cardContainer === self.cardContainer ||
        !subscribed(draw, old, 'seat_DrawCard') || !subscribed(apply, old, 'seat_ApplyRoundState')) continue;
    const layer = old.parent, previous = layer?.parent;
    if (previous && previous !== scene && layer !== scene.seatContainer && !isNativePokerTable(previous)) {
      releaseSelection(game, previous, layer, old);
    }
  }
}

export function watchSelectionOwners(game, scope, sceneWatch) {
  let observed, stop;
  const update = () => {
    const scene = game.getScene();
    if (observed !== scene || (!stop && scene?.seatContainer)) {
      stop?.();
      stop = null;
      observed = scene;
      if (scene?.seatContainer && !scene.IsViewer && !game.isReplay(scene) && !isNativePokerTable(scene) && typeof scene.on === 'function' &&
          typeof scene.off === 'function') {
        const owner = {};
        const onExit = () => read(() => {
          const layer = scene.seatContainer, self = layer?.SelfSeatUi;
          if (!self?.cardContainer) return;
          // A normal synchronous destroy removes the layer before this runs.
          queueMicrotask(() => {
            if (!scope.closed) read(() => releaseSelection(game, scene, layer, self));
          });
        });
        scene.on('animate_out_complete', owner, onExit);
        stop = () => read(() => scene.off('animate_out_complete', owner, onExit));
      }
    }
    if (scene && !scene.IsViewer && !isNativePokerTable(scene)) releaseCompetingSeats(game, scene);
  };
  scope.add(sceneWatch.watch(update, 300, true));
  scope.add(() => stop?.());
}
