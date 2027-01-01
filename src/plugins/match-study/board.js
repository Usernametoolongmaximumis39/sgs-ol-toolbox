import { nativeSeat, nativeSeatId } from '../../core/seat.js';
import { flag, seat } from '../../shared/stats/recorder-events.js';
import { concealedHero, faceId, masked } from './packets.js';

// Keep the verified self-seat controller intact for the ownership check.
// Provide only whitelisted public fields when looking at the entire board.
function visible(items) {
  if (!Array.isArray(items) || items.length > 38 || masked(items)) return;
  const ids = [];
  for (const item of items) {
    let id;
    try { id = faceId(item); } catch { continue; }
    if (!id || ids.includes(id)) continue;
    ids.push(id);
  }
  if (!items.length || ids.length) return ids;
}

function publicSeat(ui) {
  const model = nativeSeat(ui), index = nativeSeatId(ui);
  if (!model || !seat(index) || model.IsFull === false || ui.destroyed || model.destroyed) return;
  const info = { Index: index, IsFull: model.IsFull, IsSelf: model.IsSelf };
  const result = { Seat: info };
  if (masked(ui) || masked(model)) {
    info.IsHideGeneral = true;
    return result;
  }
  const portrait = ui.seatAvatar ?? ui.SeatAvatar;
  if (concealedHero(model) || concealedHero(ui) || concealedHero(portrait)) info.IsHideGeneral = true;
  else {
    info.IsGeneralShow = model.IsGeneralShow;
    const data = Object.getOwnPropertyDescriptor(model, 'General');
    // A getter must not run on a hidden/pre-deal path. Discard a stale avatar
    // if the model and portrait disagree, rather than guessing a general.
    const general = () => {
      const g = model.General;
      if (concealedHero(g)) return { IsHide: true };
      if (!flag(model.IsGeneralShow) && !flag(g?.IsShow) && !flag(g?.IsVisible)) return {};
      const n = g?.GeneralID ?? g?.GeneralId ?? g?.ID ?? g?.Id;
      const icon = portrait?.generalId;
      if (icon != null && n != null && icon !== n) return {};
      return { GeneralID: n ?? icon, IsShow: g?.IsShow, IsVisible: g?.IsVisible };
    };
    if (data && 'value' in data) {
      const g = data.value;
      if (concealedHero(g)) info.IsHideGeneral = true;
      else info.General = {
        IsShow: g?.IsShow, IsVisible: g?.IsVisible, get GeneralID() { return general().GeneralID; },
      };
    }
    else if (flag(model.IsGeneralShow)) Object.defineProperty(info, 'General', { get: general });
  }
  for (const key of ['Hp','HP','MaxHp','MaxHP','HandCardCount','IsDead','IsLinked','IsChain','IsTurnOver'])
    Object.defineProperty(info, key, { get: () => model[key] });
  Object.defineProperty(result, 'cardContainer', { get() {
    const c = ui.cardContainer;
    if (masked(c) || (c?.seat ?? c?.Seat ?? model) !== model) return;
    return {
      get equipCardUis() { return visible(c?.equipCardUis ?? c?.EquipCardUis ?? model.EquipCards); },
      get judgeCardUis() { return visible(c?.judgeCardUis ?? c?.JudgeCardUis ?? model.JudgeCards ?? model.DelayCards); },
    };
  } });
  return result;
}

export function studyGame(game) {
  return Object.create(game, { getSeatUIs: { value() {
    const all = game.getSeatUIs?.() ?? [];
    if (!Array.isArray(all) || all.length > 8) return null;
    return all.map(publicSeat).filter(Boolean);
  } } });
}
