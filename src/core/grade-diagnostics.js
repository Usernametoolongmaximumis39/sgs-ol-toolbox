import { nativeSeat, nativeSeatId } from './seat.js';
import { read } from '../shared/safe-read.js';

const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max ? value : undefined;
// A Laya atlas subtexture has its own URL. Never export a URL, atlas path
// or arbitrary texture name (a user may use a personal background).
function textureName(layer, allowed) {
  const texture = read(() => layer.texture);
  if (!texture) return null;
  const url = read(() => texture.url);
  const name = typeof url === 'string' && url.split(/[?#]/, 1)[0].split('/').pop()?.replace(/\.(?:png|webp)$/i, '');
  return name && allowed.test(name) ? name : 'unknown';
}

// Only run on export. Read the current self UI rather than an early snapshot
// taken before the native general-star handler repaints the seat.
export function readNativeGradeDisplay(game) {
  if (!game.isInGame()) return;
  const scene = game.getScene(), ui = game.getSelfSeatUI(), seat = nativeSeat(ui);
  if (!scene || !ui || ui.destroyed || !seat || seat.destroyed || seat.IsSelf !== true || scene.IsViewer || game.isReplay(scene)) return;
  const context = game.getClass('GameContext');
  if (read(() => context?.IsViewerOrReplay()) === true) return;
  const general = read(() => seat.General), cover = read(() => ui.otherTopManager.selfCover);
  return {
    seatIndex: nativeSeatId(ui), mode: integer(read(() => context.GetModeType()) ?? read(() => scene.ModeID), 0, 65535),
    hasPlayer: !!read(() => seat.PlayerInfo), generalId: integer(read(() => general.CardId), 1, 65534),
    queryGrade: integer(read(() => seat.grade), -2, 5), generalGrade: integer(read(() => general.RealGradation), 0, 5),
    effectiveGrade: integer(read(() => seat.Gradation), 0, 5),
    frame: textureName(cover, /^(?:self_general_frame|general_grade_border_[345])$/),
    generalBackground: textureName(read(() => ui.generalBg), /^self_general_bg[345]?$/),
    handBackground: textureName(read(() => ui.bg), /^self_seat_bg[345]?$/),
    frameVisible: typeof cover?.visible === 'boolean' ? cover.visible : undefined,
    frameAlpha: typeof cover?.alpha === 'number' ? cover.alpha : undefined,
  };
}
