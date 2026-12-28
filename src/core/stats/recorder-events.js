import { nativeSeat, nativeSeatId } from '../seat.js';
import { cardFieldNames, cardPacketWrappers } from '../../shared/card-packet-fields.js';
import { isShanheBattle } from '../../shared/shanhe-scenes.js';

// A projection whitelist, not a general packet reader. Nothing below returns
// native objects, player identifiers, arbitrary operands or chat.
export const flag = (v) => v === true || v === 1 || v === '1';
const int = (v, max = 65535) => Number.isInteger(v) && v >= 0 && v <= max;
export const seat = (v) => int(v, 7);
const id = (v) => int(v, 2147483647) && v > 0;
const hp = (value) => Number.isInteger(value) && int(value + 32768);
const optionalSeat = (v) => (seat(v) ? v : 255);
function findField(p, keys) {
  for (const key of keys) {
    const value =
      p?.[key] ??
      p?.Protocol?.[key] ??
      p?.ProtoObj?.[key] ??
      p?.protoObj?.[key] ??
      p?.data?.protoObj?.[key] ??
      p?.data?.ProtoObj?.[key] ??
      p?.Protocol?.Data?.ProtoObj?.[key];
    if (value != null) return value;
  }
}
export const field = (p, name) => findField(p, cardFieldNames[name] || [name]);
const off = (v) => v === false || v === 0 || v === '0';
const hidden = (v) =>
  flag(v?.IsHide) ||
  flag(v?.isHide) ||
  flag(v?.IsHidden) ||
  off(v?.IsShow) ||
  off(v?.IsVisible) ||
  off(v?.visible) ||
  off(v?._visible) ||
  v?.destroyed ||
  v?.alpha === 0 ||
  v?.displayedInStage === false ||
  v?.renderVisible === false;
const parts = (p) => [
  p,
  p?.Protocol,
  p?.ProtoObj,
  p?.protoObj,
  p?.data?.ProtoObj,
  p?.data?.protoObj,
  p?.Protocol?.Data?.ProtoObj,
];
export const packetHidden = (p) => parts(p).some(hidden);
const bounded = (v, size) => Array.isArray(v) && v.length <= size;
const targets = (p) => {
  const ids = field(p, 'DestSeatIDs') ?? [];
  return bounded(ids, 8) && [...ids].every(seat) ? ids : null;
};

const concealed = (v) =>
  flag(v?.IsHideGeneral) || flag(v?.GeneralHidden) || flag(v?.IsNameless) || off(v?.IsGeneralShow);

// Zero is a public concealment, undefined means there is no new evidence.
// Never inspect the General getter or the packet's CharacterID under a mask.
function displayedHero(ui, model, reveal = true) {
  if (concealed(model) || hidden(ui)) return 0;
  const avatar = ui.seatAvatar ?? ui.SeatAvatar;
  if (hidden(avatar)) return 0;
  const shown = flag(model.IsGeneralShow);
  const general = shown && reveal ? model.General : Object.getOwnPropertyDescriptor(model, 'General')?.value;
  if (hidden(general)) return 0;
  if (!reveal || (!shown && !flag(general?.IsShow) && !flag(general?.IsVisible))) return;
  const n = avatar?.generalId ?? general?.GeneralID ?? general?.GeneralId ?? general?.ID ?? general?.Id;
  if (id(n)) return n;
}
export function visibleHeroes(game, reveal = true) {
  const items = game?.getSeatUIs?.() ?? [];
  const result = new Map();
  if (!bounded(items, 8)) return result;
  for (const ui of items) {
    const s = nativeSeatId(ui),
      model = nativeSeat(ui);
    if (!model || !seat(s) || model.IsFull === false || model.destroyed) continue;
    const n = displayedHero(ui, model, reveal);
    if (n !== undefined) result.set(s, n);
  }
  return result;
}
export function publicRoster(game, p, displayed = visibleHeroes(game, false)) {
  const items = field(p, 'Infos');
  if (!bounded(items, 8) || !items.length) return null;
  const mask = packetHidden(p) || parts(p).some(concealed);
  const rows = [];
  for (const v of items) {
    const s = v?.SeatID;
    if (!seat(s) || rows.some(([other]) => s === other)) return null;
    const n = mask || hidden(v) || concealed(v) || displayed.get(s) === 0 ? 0 : v.CharacterID;
    if (n !== 0 && !id(n)) return null;
    rows.push([s, n]);
  }
  return rows;
}

function face(item) {
  if (!item || hidden(item)) return;
  const card = item.Card ?? item.card ?? item;
  if (hidden(card)) return;
  const n = card.CardId ?? card.CardID ?? card.cardId ?? card.cardID ?? card.ID ?? card.Id ?? card.id ?? card;
  if (id(n)) return n;
}

// ZONE_NAMES in plugins/cards/model.js: discard, processing, equipment and
// judgement. AI-2 requires both endpoints. AI-3 checks the actual destination.
const publicZone = (zone) => [2, 3, 6, 7].includes(zone);
// Never use the generic CardIDs aliases here. They also contain hand_cards.
const moveLists = ['CardIDs', 'CardIds', 'cardIDs', 'cardIds', 'card_ids'];
const hideKeys = ['IsHide', 'isHide', 'is_hide', 'IsHidden', 'isHidden', 'is_hidden', 'Hidden', 'hidden'];
const showKeys = ['IsShow', 'isShow', 'is_show', 'IsVisible', 'isVisible', 'is_visible', 'visible', '_visible'];
function moveHidden(v) {
  if (hidden(v)) return true;
  for (const key of hideKeys) {
    const value = v[key];
    if (value != null && !off(value)) return true;
  }
  for (const key of showKeys) {
    const value = v[key];
    if (value != null && !flag(value)) return true;
  }
  return false;
}

function movedFace(item) {
  if (id(item)) return item;
  if (!item || moveHidden(item)) return;
  let value;
  for (const source of [item, item.Card, item.card]) {
    if (source == null) continue;
    if (moveHidden(source)) return;
    const values =
      typeof source === 'object'
        ? [source.CardId, source.CardID, source.cardId, source.cardID, source.ID, source.Id, source.id]
        : [source];
    if (source !== item && values.every((n) => n == null)) return;
    for (const n of values) {
      if (n == null) continue;
      if (!id(n) || (value != null && n !== value)) return;
      value = n;
    }
  }
  return value;
}

function movement(p, extended, ai3) {
  let row;
  try {
    // Walk only the decoder's named wrappers. A concealed or contradictory
    // inner field vetoes identities even if the outer packet appears public.
    const sources = new Set([p]);
    const values = {};
    let masked = false,
      conflict = false;
    for (const part of sources) {
      if (!part || typeof part !== 'object') continue;
      if (sources.size > 32) {
        conflict = true;
        break;
      }
      for (const key of cardPacketWrappers) {
        const child = part[key];
        if (child && typeof child === 'object') sources.add(child);
      }
      if (moveHidden(part)) masked = true;
      for (const name of ['FromZone', 'ToZone', 'FromID', 'ToID', 'CardCount', 'MoveType']) {
        for (const key of cardFieldNames[name]) {
          const n = part[key];
          if (n == null) continue;
          if (values[name] != null && values[name] !== n) conflict = true;
          values[name] ??= n;
        }
      }
    }
    const { FromZone: from, ToZone: to, FromID: a, ToID: b, MoveType: type, CardCount: explicit } = values;
    let count = explicit;
    if (count == null) {
      // Legacy packets may only supply a list. Preserve the count without
      // invoking any card getter. An inferred count never qualifies for IDs.
      countOnly: for (const part of sources) {
        if (!part) continue;
        for (const key of moveLists) {
          const list = Object.getOwnPropertyDescriptor(part, key)?.value;
          if (Array.isArray(list)) {
            count = list.length;
            break countOnly;
          }
        }
      }
    }
    if (!int(from) || !int(to) || !int(count)) return masked ? [] : null;
    row = [11, optionalSeat(a), optionalSeat(b), from, to, count];
    if (
      extended !== true ||
      masked ||
      conflict ||
      !publicZone(to) ||
      !explicit ||
      count > 34 ||
      (type != null && (!int(type) || type === 21))
    )
      return [row];
    // Old AI-2 grants never acquire new sources or packet shapes.
    if (
      ai3 !== true &&
      (!publicZone(from) ||
        field(p, 'FromZone') !== from ||
        field(p, 'ToZone') !== to ||
        field(p, 'CardCount') !== count)
    )
      return [row];
    const original = ai3 === true ? null : new Set(parts(p));
    let ids,
      permitted = !original;
    for (const part of sources) {
      if (!part) continue;
      for (const key of moveLists) {
        const cards = part[key];
        if (cards == null) continue;
        if (!bounded(cards, 34) || cards.length !== count) return [row];
        const next = [];
        for (const card of cards) {
          const n = movedFace(card);
          if (!n || next.includes(n) || (ids && ids[next.length] !== n)) return [row];
          next.push(n);
        }
        if (original?.has(part)) permitted = true;
        ids = next;
      }
    }
    return ids && permitted ? [[...row, ...ids]] : [row];
  } catch {
    return row ? [row] : null;
  }
}

// CardList is the opening deck signal, never a player's hand.
export function action(type, p, extended = false, game, ai3 = false) {
  if (type === 'PubGsCMoveCard') return movement(p, extended, ai3);
  if (type === 'SmsgGameSetCharacter') {
    const rows = publicRoster(game, p);
    if (!rows || (!extended && rows.some(([, n]) => !n))) return null;
    return rows.map(([s, n]) => [2, s, n]);
  }
  if (packetHidden(p)) return ['MsgGamePlayCardNtf', 'MsgGameOver'].includes(type) ? null : [];
  const s = field(p, 'SeatID');
  switch (type) {
    case 'MsgGamePlayCardNtf': {
      const deck = field(p, 'CardList');
      return bounded(deck, 2048) && deck.length ? [] : null;
    }
    case 'MsgGameTurnNtf': {
      const turn = field(p, 'TurnCnt') ?? 0;
      return int(turn) ? [[5, optionalSeat(s), turn]] : null;
    }
    case 'GsCGamephaseNtf': {
      const phase = field(p, 'Round');
      return seat(s) && int(phase) ? [[6, s, phase]] : null;
    }
    case 'PubGsCUseCard': {
      const card = field(p, 'CardID') ?? 0,
        skill = field(p, 'SpellID') ?? 0;
      const kind = field(p, 'useType') ?? 1,
        to = targets(p);
      if (
        !seat(s) ||
        !to ||
        hidden(p) ||
        !int(kind) ||
        (!card && !skill) ||
        !(id(card) || card === 0) ||
        !(id(skill) || skill === 0)
      )
        return null;
      return [[7, s, card, skill, kind, ...to]];
    }
    case 'PubGsCUseSpell': {
      const who = s ?? field(p, 'SrcSeatID'),
        skill = field(p, 'SpellID');
      const effect = field(p, 'EffectIndex') ?? 0,
        to = targets(p);
      return seat(who) && id(skill) && int(effect) && to && !hidden(p) ? [[8, who, skill, effect, ...to]] : null;
    }
    case 'GsCUpdateHpNtf': {
      // The decoder reports an absolute HP value. isMaxHp instead updates the cap.
      if (flag(field(p, 'isMaxHp'))) return [];
      const value = field(p, 'HP');
      return seat(s) && hp(value) ? [[9, s, value + 32768]] : null;
    }
    case 'SmsgGamePlayerDead':
      if (flag(field(p, 'IsReset'))) return [];
      return seat(s) ? [[10, s, optionalSeat(field(p, 'MurSeatID'))]] : null;
    default:
      return [];
  }
}

function board(game, me, extended) {
  const rows = [];
  const seats = game.getSeatUIs?.() ?? [];
  if (!bounded(seats, 8)) return null;
  for (const ui of seats) {
    const model = nativeSeat(ui),
      s = nativeSeatId(ui);
    if (model?.IsFull === false || !model || !seat(s) || ui.destroyed || model.destroyed) continue;
    const general = displayedHero(ui, model);
    if (!extended && general === 0) return null;
    if (extended && general !== undefined) rows.push([2, s, general]);
    const value = model.Hp ?? model.HP,
      max = model.MaxHp ?? model.MaxHP,
      count = model.HandCardCount;
    if (hp(value)) {
      const flags =
        (flag(model.IsDead) ? 1 : 0) |
        (flag(model.IsLinked) || flag(model.IsChain) ? 2 : 0) |
        (flag(model.IsTurnOver) ? 4 : 0);
      rows.push([3, s, value + 32768, int(max) ? max : 65535, int(count) ? count : 65535, flags]);
    }
    if (!extended && s !== me) continue;
    if (s === me && model.IsSelf === false) return null;
    const container = ui.cardContainer;
    if (hidden(ui) || hidden(container)) continue;
    for (const kind of extended ? [13, 14] : [13]) {
      const items =
        kind === 13
          ? (container?.equipCardUis ?? container?.EquipCardUis ?? model.EquipCards)
          : (container?.judgeCardUis ?? container?.JudgeCardUis ?? model.JudgeCards ?? model.DelayCards);
      if (items == null) continue;
      if (!bounded(items, 38)) return null;
      const row = [kind, s];
      for (const c of items) {
        const n = face(c);
        if (n) row.push(n);
      }
      rows.push(row);
    }
  }
  return rows;
}

// Read ownership at dispatch time. A followed seat may be presented as
// SelfSeatUi during spectating. Never treat its card container as our hand.
export function frame(game, owner, predeal, extended = false) {
  const scene = game.getScene(),
    context = game.getClass?.('GameContext');
  const proxy = game.getServerProxy?.();
  if (
    !scene ||
    scene.destroyed ||
    flag(scene.IsViewer) ||
    flag(scene.IsReplay) ||
    flag(context?.IsViewer) ||
    flag(context?.IsViewerOrReplay?.()) ||
    flag(game.isReplay?.(scene)) ||
    flag(scene.isReconnecting) ||
    flag(scene.IsReconnecting) ||
    flag(proxy?.IsOffline) ||
    (proxy?.ConnectedSucess1 ?? proxy?.ConnectedSuccess ?? proxy?.connected) === false
  )
    return null;
  const hill = isShanheBattle(scene);
  // The opening roster can arrive before the hand exists. Only the
  // subsequently observed clean deal may introduce participant state.
  if (predeal) return { hill, rows: [] };
  const ui = game.getSelfSeatUI?.(),
    model = nativeSeat(ui);
  const assigned = context?.GetSeatByUserId?.(Number(owner))?.Index,
    own = nativeSeatId(ui);
  const player = model?.PlayerInfo ?? model?.playerInfo;
  const account = player?.ClientId ?? player?.clientId;
  const hand = ui?.cardContainer?.seat ?? ui?.cardContainer?.Seat;
  if (
    model?.IsSelf === false ||
    model?.IsFull === false ||
    (hand && hand !== model) ||
    (account != null && String(account) !== owner) ||
    (own != null && assigned != null && own !== assigned)
  )
    return null;
  const trusted = seat(assigned) || (seat(own) && (account != null || model?.IsSelf === true));
  const snap = game.getSnapshot(null, { visibleOnly: true, publicOnly: !trusted });
  if (!snap || flag(snap.isReplay) || snap.pokerReplay || snap.pokerTable || (snap.inGame === false && !hill))
    return null;
  const me = assigned ?? own ?? snap.selfSeatId;
  if (!seat(me) || (snap.selfSeatId != null && snap.selfSeatId !== me)) return null;
  const rows = board(game, trusted ? me : undefined, extended);
  if (!rows) return null;
  if (trusted && snap.selfSeatId === me && snap.handCardIds != null) {
    const cards = snap.handCardIds;
    if (!bounded(cards, 38) || ![...cards].every(id)) return null;
    rows.push([4, me, ...cards]);
  }
  return { me, hill, rows, verified: trusted && snap.selfSeatId === me };
}
