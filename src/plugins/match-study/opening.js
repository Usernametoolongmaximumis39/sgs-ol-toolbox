import { nativeSeat, nativeSeatId } from '../../core/seat.js';
import { cardFieldNames, cardPacketWrappers } from '../../shared/card-packet-fields.js';
import { flag, frame, packetHidden, seat } from '../../shared/stats/recorder-events.js';

const off = value => value === false || value === 0 || value === '0';
const deny = ['IsResume', 'isResume', 'is_resume', 'isSend', 'IsSend', 'is_send',
  'IsViewer', 'isViewer', 'is_viewer', 'IsReplay', 'isReplay', 'is_replay',
  'IsHide', 'isHide', 'is_hide', 'IsHidden', 'isHidden', 'is_hidden', 'Hidden', 'hidden'];
const visible = ['IsShow', 'isShow', 'is_show', 'IsVisible', 'isVisible', 'is_visible', 'visible', '_visible'];

// The deck is an opening signal, not training data. Inspect lengths only, and
// check every named wrapper before accepting even a valid outer list.
export function cleanDeal(packet) {
  try {
    const parts = new Set([packet]);
    for (const part of parts) {
      if (!part || typeof part !== 'object' || parts.size > 12 || packetHidden(part)) return false;
      for (const key of deny) if (part[key] != null && !off(part[key])) return false;
      for (const key of visible) if (part[key] != null && !flag(part[key])) return false;
      for (const key of cardPacketWrappers) {
        const inner = part[key];
        if (inner && typeof inner === 'object') parts.add(inner);
      }
    }
    let size = 0;
    for (const part of parts) for (const key of cardFieldNames.CardList) {
      const list = part[key];
      if (list == null) continue;
      if (!Array.isArray(list) && !ArrayBuffer.isView(list)) return false;
      const n = list.length;
      if (!Number.isInteger(n) || n < 0 || n > 2048 || (size && n && size !== n)) return false;
      if (n) size = n;
    }
    return size > 0;
  } catch { return false; }
}

// Only an incomplete seat in a live Shanhe scene can defer a clean deal.
// false rejects a contradiction. Never retain the packet, hand or scene.
export function openingSeat(game, owner, at) {
  const view = frame(game, owner, true);
  if (!view) return false;
  if (!view.hill) return;
  const ui = game.getSelfSeatUI?.(), model = nativeSeat(ui);
  const own = nativeSeatId(ui), assigned = game.getClass?.('GameContext')?.GetSeatByUserId?.(Number(owner))?.Index;
  const player = model?.PlayerInfo ?? model?.playerInfo;
  const id = player?.ClientId ?? player?.clientId;
  const hand = ui?.cardContainer?.seat ?? ui?.cardContainer?.Seat;
  if (ui?.destroyed || model?.destroyed || model?.IsSelf === false || (hand && hand !== model) ||
      (id != null && String(id) !== owner) || (assigned != null && own != null && assigned !== own)) return false;
  if (model && model.IsFull !== false) return;
  const me = assigned ?? own;
  if (!seat(me) || (assigned == null && id == null && model?.IsSelf !== true)) return false;
  return { me, at, scenes: new WeakSet([game.getScene()]), draws: [] };
}

// Only keep numeric counts from early moves. A turn, play, or unknown
// state change before the owner is verified makes the sample incomplete.
export function advanceSeat(waiting, game, owner, at, type, rows, masked) {
  const elapsed = at - waiting.at;
  if (waiting.invalid || elapsed < 0 || elapsed > (waiting.verified ? 10000 : 3000) ||
      !waiting.scenes.has(game.getScene())) return 'reject';
  const pending = openingSeat(game, owner, at);
  if (pending === false || (pending && (pending.me !== waiting.me || waiting.verified))) return 'reject';
  if (!pending) waiting.verified = true;
  if (type === 'SmsgGameSetCharacter') return 'roster';
  if (!pending && !masked) return 'ready';
  if (type === 'GsCUpdateRoleDataExNtf' && !rows.length) return 'wait';
  // A six-field move can also be a discard, swap or masked action.
  // Only keep a positive draw from the deck (1) into a seated hand (5).
  const draw = rows[0];
  if (type !== 'PubGsCMoveCard' || rows.length !== 1 || draw.length !== 6 ||
      draw[3] !== 1 || draw[4] !== 5 || !seat(draw[2]) || !draw[5] || waiting.draws.length >= 16)
    return 'reject';
  waiting.draws.push(draw);
  return 'wait';
}

// A UI-only participant needs an occupied seat and an explicitly public
// general. Read the number only from the recorder's already filtered rows.
export function publicSeats(game, view) {
  const occupied = new Set(), seen = new Set();
  const visible = new Map(view.rows.filter(([kind, , id]) => kind === 2 && id > 0).map(row => [row[1], row[2]]));
  if (!visible.size) return occupied;
  const list = game.getSeatUIs?.();
  if (!Array.isArray(list) || list.length > 8) return occupied;
  for (const ui of list) {
    const model = nativeSeat(ui), s = nativeSeatId(ui);
    if (!seat(s) || !model || ui.destroyed || model.destroyed || model.IsFull === false) continue;
    if (seen.has(s)) return new Set();
    seen.add(s);
    if (!visible.has(s) || !flag(model.IsFull) || !flag(model.IsGeneralShow) ||
        flag(model.IsHideGeneral) || flag(model.IsNameless) || flag(model.GeneralHidden) || packetHidden(model)) continue;
    // A cached portrait can outlive the occupant of its seat.
    const general = Object.getOwnPropertyDescriptor(model, 'General')?.value;
    const id = general?.GeneralID ?? general?.GeneralId ?? general?.ID ?? general?.Id;
    if (id == null || id === visible.get(s)) occupied.add(s);
  }
  return occupied;
}

// Verify readiness during the original three seconds, even if the server is
// silent. A timer cannot create a deal, take a hand snapshot or begin a game.
export function seatWatch(valid, clock) {
  let timer;
  function cancel() {
    clearTimeout(timer);
    timer = undefined;
  }
  function start(game, owner, at) {
    cancel();
    const pending = openingSeat(game, owner, at);
    if (!pending) return pending;
    function check() {
      timer = undefined;
      if (pending.verified || pending.invalid) return;
      try {
        const now = clock();
        if (!valid() || now < at || now - at > 3000 || !pending.scenes.has(game.getScene())) {
          pending.invalid = true;
          return;
        }
        const next = openingSeat(game, owner, now);
        if (next === false || (next && next.me !== pending.me)) pending.invalid = true;
        else if (!next) pending.verified = true;
        else timer = setTimeout(check, 80);
      } catch { pending.invalid = true; }
    }
    timer = setTimeout(check, 80);
    return pending;
  }
  return { start, cancel };
}
