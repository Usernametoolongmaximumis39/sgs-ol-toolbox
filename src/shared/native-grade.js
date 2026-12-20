import { isShanheBattle } from './shanhe-scenes.js';

// Classic sets its "pending" marker before checking PlayerInfo. If that check
// fails it sends nothing, and later native calls also return at the marker.
export function createNativeGradeRecovery(ctx, now = Date.now) {
  let waiting;
  return function check(scene, ui) {
    const seat = ui?.Seat ?? ui?.seat;
    if (waiting && (scene !== waiting.scene || (seat && (seat !== waiting.seat || seat.grade !== -1)))) waiting = null;
    if (!scene || scene.destroyed || !seat || ui.destroyed || seat.destroyed || seat.IsSelf !== true || scene.IsViewer ||
        ctx.game.isReplay?.(scene) ||
        typeof seat.ReqGeneralGradation !== 'function' || !('Grade' in seat) || seat.grade !== -1) return;
    if (isShanheBattle(scene)) {
      // A retained seat can predate the fight. Once the model is ready, the
      // player query does not depend on wallpaper or avatar rendering.
      const manager = scene.gameManager;
      if (scene.initialized === false || ('gameManager' in scene && !manager) ||
          (manager?.GameStartPlay ?? manager?.gameStartPlay) === false) return;
    }
    const context = ctx.game.getClass?.('GameContext');
    if (context?.IsViewer || context?.IsReplay || context?.IsViewerOrReplay?.() || context?.IsPersonalChallenge) return;
    waiting ??= { scene, seat };
    if (waiting.retried) return;
    const player = seat.PlayerInfo;
    if (!player) { waiting.missingPlayer = true; waiting.readySince = null; return; }
    const self = player.constructor?.self ?? ctx.game.getSelf?.();
    if (self ? self !== player : !player.ClientId || String(player.ClientId) !== String(ctx.native.account().id)) return;
    if (!seat.IsLegalOperable) return;
    const position = [0, 1].find(i => {
      const general = i ? seat.General2 : seat.General, id = i ? seat.General2Id : seat.GeneralId;
      return general && !general.IsShibing && Number.isSafeInteger(id) && id > 0 && id !== 65535 &&
        (typeof seat.IsFaceUp !== 'function' || seat.IsFaceUp(i));
    });
    if (position === undefined) return;
    // When attaching late, a legitimate request may still be in flight. A
    // normal reply, including a first-rank reply (0), cancels the retry.
    const time = now();
    waiting.readySince ??= time;
    if (!waiting.missingPlayer && time - waiting.readySince < 5000) return;
    // Classic drops outbound requests while its socket is offline. Keep the
    // one retry available until the proxy can actually send it.
    if (ctx.game.getServerProxy?.()?.IsOffline === true) return;
    waiting.retried = true;
    const id = position ? seat.General2Id : seat.GeneralId;
    // Rearm only the outstanding query. The native method still applies its
    // own replay/mode rules. Only the game's reply supplies the rank.
    seat.Grade = -2;
    try { seat.ReqGeneralGradation(id); }
    finally { if (seat.grade === -2) seat.Grade = -1; }
  };
}
