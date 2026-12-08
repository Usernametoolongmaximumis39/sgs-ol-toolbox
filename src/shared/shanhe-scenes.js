export const SHANHE_MAP_SCENES = new Set(['RogueLikeBigMapScene', 'RogueSmallMapScene']);
export const SHANHE_BATTLE_SCENE = 'RogueLikeGameScene';
export const SHANHE_MAP_LABEL_LAYER = 'sgs-shanhetu-labels-v2';

export function isShanheBattle(scene) {
  return (scene?.SceneName || scene?.sceneName || scene?.name) === SHANHE_BATTLE_SCENE;
}

// The scene sets initialized before creating its children. Hand cards and
// seat controllers can already exist while the Rogue fight data is pending.
export function isShanheBattlePending(scene) {
  if (!isShanheBattle(scene)) return false;
  try {
    if (scene.destroyed || scene.initialized === false || scene.waitFightId === true) return true;
    const manager = scene.gameManager;
    if ('gameManager' in scene && !manager) return true;
    if ((manager?.GameStartPlay ?? manager?.gameStartPlay) === false) return true;
    const ui = scene.SelfSeatUi ?? scene.selfSeatUI;
    if (!ui) return !scene.IsViewer && ('SelfSeatUi' in scene || 'selfSeatUI' in scene || 'seatContainer' in scene);
    const seat = ui.Seat ?? ui.seat;
    return ui.destroyed === true || seat?.destroyed === true || !seat?.General ||
      ('seatAvatar' in ui && (!ui.seatAvatar || ui.seatAvatar.destroyed || ui.seatAvatar.generalCard !== seat.General));
  } catch {
    // A native getter can depend on a seat container still being built.
    return true;
  }
}
