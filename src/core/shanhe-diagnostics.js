import { isShanheBattle, isShanheSeatPending } from '../shared/shanhe-scenes.js';
import { read } from '../shared/safe-read.js';
import { nativeSeat, nativeSeatId, nativeSeatOccupied } from './seat.js';

const events = new Set(['decodeRougeBaseInfoRep', 'SmsgGameSetCharacter', 'MsgGamePlayCardNtf',
  'GsCUpdateHpNtf', 'GsCRoleOptNtf']);
const flag = value => typeof value === 'boolean' ? value : undefined;

// The character event can precede the deck that starts a new journal session.
// Keep only aggregate dispatch results, scoped to the mounted battle.
export function createShanheDiagnostics(game, backgrounds) {
  const records = new WeakMap();
  function observe(type, outcome) {
    if (!events.has(type)) return;
    // getScene() can notify subscribers. Never do that inside native dispatch.
    const scene = game.getRenderedScene();
    if (!isShanheBattle(scene) || scene.destroyed || scene.IsViewer) return;
    const key = scene.gameManager ?? scene;
    let counts = records.get(key);
    if (!counts) records.set(key, counts = {});
    const entry = counts[type] ??= { returned: 0, threw: 0 };
    if (outcome === 'threw') entry.threw++;
    else entry.returned++;
  }

  function snapshot() {
    const scene = game.getRenderedScene();
    if (!isShanheBattle(scene) || scene.destroyed || scene.IsViewer || game.isReplay?.(scene)) return;
    const manager = scene.gameManager, self = scene.SelfSeatUi ?? scene.selfSeatUI;
    const seats = scene.seatContainer?.seatUIs ?? scene.seatUIs;
    const roster = Array.isArray(seats) ? seats.slice(0, 32) : [];
    const hand = read(() => self.cardContainer.cardUis);
    const cards = Array.isArray(hand) ? hand.slice(0, 256).filter(ui => ui && !ui.destroyed) : [];
    return {
      dispatch: records.get(manager ?? scene) ?? {},
      initialized: flag(scene.initialized), waitingForFight: flag(scene.waitFightId),
      generalSelectionComplete: flag(manager?.ChooseGeneralComplete ?? manager?.chooseGeneralComplete),
      gameStarted: flag(manager?.GameStartPlay ?? manager?.gameStartPlay),
      customBackground: !!backgrounds?.current, backgroundAttached: backgrounds?.binding?.scene === scene,
      selfPending: isShanheSeatPending(scene, self),
      seats: [...new Set([self, ...roster])].filter(ui => ui && !ui.destroyed && nativeSeatOccupied(ui)).map(ui => {
        const seat = nativeSeat(ui), general = read(() => seat.General);
        return { index: nativeSeatId(ui), self: ui === self, general: !!general,
          avatarBound: !!general && read(() => ui.seatAvatar.generalCard) === general,
          hpReady: read(() => seat.MaxHp > 0) };
      }),
      hand: { rendered: cards.length, gray: cards.filter(ui => read(() => ui.Gray) === true).length,
        active: cards.filter(ui => read(() => ui.Activated ?? ui.activated) === true).length },
    };
  }
  return { tracks: type => events.has(type), observe, snapshot };
}
