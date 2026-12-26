// Pure helpers for the small, already projected fields of the v1 journal.
// A seat identity can be zero. A position cannot. Never fall back to viewId.
import { nativeSeatId, nativeSeatPosition } from '../core/seat.js';
import { generalNames, read } from './info-runtime.js';

export function integer(value) {
  if (typeof value === 'string' && /^\d{1,10}$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function seat(value) {
  const id = integer(value);
  return id !== null && id < 255 ? id : null;
}

export const positive = value => integer(value) || null;
export const flagged = value => value === true || value === 1 || value === '1';
export const rows = value => Array.isArray(value) ? value : [];
export const cardId = value => positive(value?.CardId ?? value?.CardID ?? value?.cardId ?? value?.cardID ?? value?.id ?? value);
export const usedId = data => cardId(data.CardID) ?? (rows(data.CardIDs).length === 1 ? cardId(data.CardIDs[0]) : null);
export const startedClean = data => !flagged(data.IsResume) && rows(data.CardList).length > 0;

export function stale(state, event) {
  return !event || flagged(event.payload?.isSend) || (state.sessionId === event.sessionId &&
    Number.isSafeInteger(event.seq) && event.seq <= state.lastSeq);
}

export function stamp(state, event) {
  state.sessionId = event.sessionId;
  state.lastSeq = event.seq;
  return state;
}

export function positionsOf(previous, snapshot) {
  const positions = { ...previous };
  for (const id of rows(snapshot.emptySeatIds)) if (seat(id) !== null) delete positions[id];
  for (const item of rows(snapshot.seats)) {
    const id = seat(item?.seatId), position = positive(item?.position);
    if (id !== null && position && position <= 255) positions[id] = position;
  }
  return positions;
}

// Only fill missing labels while the same table is still live. The reducer
// never touches a native seat, even when rebuilding a truncated journal.
export function livePositions(ctx, state) {
  const positions = { ...state.positions };
  if (state.active) for (const ui of rows(read(() => ctx.game.getSeatUIs()))) {
    const id = nativeSeatId(ui), position = nativeSeatPosition(ui);
    if (id !== undefined && position && !positions[id]) positions[id] = position;
  }
  return positions;
}

export function seatLabel(positions, id) {
  if (seat(id) === null) return '未知';
  return positions[id] ? positions[id] + '号' : '席#' + id;
}

export function sortedSeats(seats, positions) {
  return Object.keys(seats).map(Number).sort((a, b) => (positions[a] || 256) - (positions[b] || 256) || a - b);
}

export function characters(previous, type, data) {
  const roster = { ...previous };
  if (type === 'SmsgGameSetCharacter') {
    for (const item of rows(data.Infos)) {
      const id = seat(item?.SeatID), hero = positive(item?.CharacterID);
      if (id !== null && hero) roster[id] = [hero];
    }
  } else {
    const id = seat(data.SeatID);
    if (id === null) return roster;
    const pair = [roster[id]?.[0] || null, roster[id]?.[1] || null];
    for (const item of rows(data.GeneralData)) {
      const index = integer(item?.index), hero = positive(item?.cardID);
      if ((index === 0 || index === 1) && hero) pair[index] = hero;
    }
    roster[id] = pair;
  }
  return roster;
}

export function heroLookup(ctx) {
  let source, names = {};
  return ids => {
    const next = read(() => ctx.game.getConfigData('character'));
    if (next && source !== next) {
      names = read(() => generalNames(next)) || {};
      source = next;
    }
    return rows(ids).map(id => !id ? '未知' : names[id] || '#' + id).join(' / ') || '待揭示';
  };
}

export function resultOf(row) {
  if (flagged(row?.IsEscape)) return '逃离';
  const code = integer(row?.Result);
  return code === 0 ? '胜' : code === 1 ? '负' : code === 255 ? '平' : '未知';
}
