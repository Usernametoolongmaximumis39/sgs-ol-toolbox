import { action, field, flag, frame, packetHidden, seat } from './recorder-events.js';
import { createRewards } from './rewards.js';
import { openingMultiplier } from './landlord.js';
import { hillContext, ownDraft } from './features.js';

const start = 'MsgGamePlayCardNtf',
  heroes = 'SmsgGameSetCharacter',
  end = 'MsgGameOver';
const maxAge = 15 * 60000;
const drafts = ['MsgGameDealCharacter', 'MsgGameDealCharacterPaiwei'];
const modeOf = (model, group) => (group !== 3 ? 0 : model === 132 ? 26 : [148, 149].includes(model) ? 35 : 0);

// Bind the participant's result to this precise dispatch, even if the game
// number is supplied by official history later. Never match by time alone.
function finish(p, owner, view) {
  const rows = field(p, 'Players') ?? field(p, 'players');
  if (!Array.isArray(rows) || !rows.length || rows.length > 8) return;
  const seats = new Set();
  let outcome;
  for (const row of rows) {
    if (!seat(row.SeatID) || seats.has(row.SeatID)) return;
    seats.add(row.SeatID);
    if (row.SeatID !== view.me) continue;
    if (flag(row.IsEscape) || (row.userId != null && String(row.userId) !== owner)) return;
    outcome = row.Result;
  }
  if (![0, 1, 255].includes(outcome)) return;
  const model = field(p, 'ModeType'),
    group = field(p, 'GoupID') ?? field(p, 'GroupID');
  const style = field(p, 'GameModel'),
    pve = field(p, 'IsPveRoguelike');
  if ([model, group, style].some((v) => v != null && !Number.isInteger(v))) return;
  if (view.hill ? (pve != null && !flag(pve)) || [132, 148, 149, 160].includes(model) : flag(pve)) return;
  return { outcome, model, group, style, seats };
}

function complete(live, data) {
  const { result, at } = data;
  if (!live || !result || at < live.at || at - live.at > 4 * 3600000) return;
  const { me, hill, roster, events, room } = live;
  const { outcome, model, group, style, seats } = result;
  const mode = hill ? 1 : modeOf(model ?? room?.model, group ?? room?.group);
  if (!mode || !roster.has(me) || roster.size < 2 || !live.turn || !live.play || !live.hand) return;
  for (const s of seats) if (!roster.has(s)) return;
  const known = (s) => s === 255 || roster.has(s);
  for (const row of events) {
    if (!known(row[1]) || ([10, 11].includes(row[0]) && !known(row[2]))) return;
    if ((row[0] === 7 || row[0] === 8) && !row.slice(row[0] === 7 ? 5 : 4).every(known)) return;
  }
  if (!hill) {
    if (
      room &&
      ((room.model != null && model != null && model !== room.model) ||
        (room.group != null && group != null && group !== room.group) ||
        (room.me != null && room.me !== me))
    )
      return;
    if (style != null && !(mode === 26 ? [7, 14] : [33]).includes(style)) return;
    if (roster.size !== (mode === 26 ? 4 : 3) || seats.size !== roster.size) return;
  }
  return { mode, seat: me, outcome, events };
}

function append(live, row) {
  const [kind, s] = row;
  if (kind === 2) live.roster.add(s);
  if (kind === 4) live.hand = true;
  if (kind === 5 || kind === 6) live.turn = true;
  if (kind === 7 || kind === 8) live.play = true;
  // Only board/hand snapshots can be elided. Repeated actions matter.
  if ([2, 3, 4, 13, 14].includes(kind)) {
    const key = kind * 8 + s,
      old = live.last.get(key);
    if (old?.length === row.length && row.every((n, i) => n === old[i])) return true;
    live.last.set(key, row);
  }
  if (live.events.length >= 4095) return false; // reserve the terminal row
  live.events.push(row);
  return true;
}

function snapshot(live, row, publicSeats) {
  if (row[0] === 2) {
    // An old visible avatar must not undo a concealed packet. Accept a UI
    // reveal only after this same seat has actually shown the masked state.
    if (row[2] === 0) live.masks.add(row[1]);
    else if (!live.masks.delete(row[1]) && (live.roster.has(row[1]) || !publicSeats?.has(row[1]))) return true;
  }
  return append(live, row);
}

function extras(rows, me, hill) {
  if (!Array.isArray(rows) || rows.length > 32) return [];
  const result = [];
  for (const row of rows) {
    if (
      !Array.isArray(row) ||
      row.length < 3 ||
      row.length > 40 ||
      row[1] !== me ||
      !(hill ? [15, 16].includes(row[0]) : row[0] === 17) ||
      ![...row].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 2147483647)
    )
      return [];
    result.push(row.slice());
  }
  return result;
}

export function createRecorder(ctx, valid, onRecord, clock = Date.now, extended = false, ai3 = false) {
  const full = extended === true;
  const latest = full && ai3 === true;
  const owner = String(ctx.native.account()?.id || '');
  let closed = false,
    serial = 0,
    generation = 0,
    reading = false,
    blocked = false;
  let live, room, prefix, selection, draft, opening;
  const recent = new Map(), missed = new Map();
  function remember(at, skip) {
    // Diagnostic-only settlements cannot evict a ranked battle awaiting proof.
    const slots = skip ? missed : recent;
    for (const [id, slot] of slots) if (at - slot.at > maxAge) slots.delete(id);
    if (slots.size >= 8) slots.delete(slots.keys().next().value);
    slots.set(serial, { at, skip });
  }
  // Only the independent study plugin provides this adapter, after AI-3 consent.
  const study = latest && ctx.study ? ctx.recording?.begin() : null;
  let waiting, failure;
  const current = () =>
    !closed && !ctx.scope?.signal?.aborted && owner && valid() && String(ctx.native.account()?.id) === owner;
  // Only the newest, explicit grant installs the optional reward listener.
  const rewards = latest ? createRewards(ctx, current, clock) : null;
  function clear() {
    rewards?.clear();
    opening = null;
    waiting = failure = null;
    generation++;
    reading = false;
    live = room = prefix = selection = draft = null;
    recent.clear();
    missed.clear();
  }
  function deliver(id) {
    const slot = recent.get(id);
    if (!slot?.proof || (!slot.game && !slot.skip)) return;
    recent.delete(id);
    const { mode, seat, outcome, at, side, localMatch } = slot.proof;
    if (slot.skip) return study?.result(mode, slot.skip);
    const game = slot.game;
    if (
      !current() ||
      clock() - slot.at > maxAge ||
      !Number.isSafeInteger(at) ||
      Math.abs(at - slot.at) > 3000 ||
      mode !== game.mode ||
      seat !== game.seat ||
      outcome !== game.outcome ||
      (mode === 1 ? side !== 2 : ![0, 1].includes(side))
    )
      return study?.result(mode, 'result');
    game.events.push([12, seat, outcome, side]);
    if (typeof localMatch === 'string' && /^[0-9a-f]{64}$/.test(localMatch)) game.localMatch = localMatch;
    onRecord(game, at, id);
    study?.result(mode);
  }
  function settle(id, mode, seat, outcome, at, side, localMatch) {
    if (!current()) return clear();
    const loss = missed.get(id);
    if (loss) {
      missed.delete(id);
      if (clock() - loss.at <= maxAge && Math.abs(at - loss.at) <= 3000) study?.result(mode, loss.skip);
      return;
    }
    const slot = recent.get(id);
    if (!slot || slot.proof) return;
    slot.proof = { mode, seat, outcome, at, side, localMatch };
    deliver(id);
  }

  function projectOne(type, packet) {
    // The observers share this monotonically increasing *local* number. Advance
    // even on malformed packets, duplicates, reconnects or spectators.
    if (type === end) serial++;
    if (!current()) return clear();
    if (type === 'ClientLoginRep' || type.includes('Reconnect')) return clear();
    if (latest && flag(field(packet, 'IsResume'))) rewards.clear();
    const at = clock();
    const boundary = (reason) => {
      if (study) {
        if (type === end) {
          remember(at, failure || reason || (waiting ? 'seat' : 'opening'));
          failure = null;
        } else if (reason) failure ||= reason;
        else failure = null;
        // An abandoned deal still consumes this fight's reward choices.
        if (waiting) rewards.clear();
        waiting = null;
      }
      reading = false;
      selection = draft = opening = null;
      return { reset: true, generation };
    };
    if (type === 'ClientEnterpageRep' || type === 'ClientLeavetableRep') {
      blocked = false;
      return boundary();
    }
    if (type === 'ClientTrainingRep') {
      if (field(packet, 'Result') !== 1) return;
      blocked = true;
      return boundary();
    }
    if (type === 'ClientSitdownRep') {
      if (field(packet, 'Result') !== 1) return;
      blocked = flag(field(packet, 'IsViewer'));
      const model = field(packet, 'TypeID'),
        group = field(packet, 'GroupID'),
        me = field(packet, 'SeatID');
      if ([model, group, me].some((v) => v != null && !Number.isInteger(v))) blocked = true;
      const reset = boundary();
      if (blocked) return reset;
      if (latest && modeOf(model, group) === 35 && seat(me)) opening = { me, model };
      if (full && modeOf(model, group) && seat(me)) selection = { mode: modeOf(model, group), me };
      return { ...reset, room: { model, group, me } };
    }
    if (type === 'GsCModifyUserseatNtf') {
      if (flag(field(packet, 'IsGameStart'))) {
        const sameRoom = selection,
          initial = opening;
        const reset = boundary();
        selection = sameRoom;
        opening = initial;
        return { ...reset, keepRoom: true };
      }
      return;
    }
    if (blocked) return;
    if (drafts.includes(type)) {
      if (flag(field(packet, 'IsResume'))) return boundary();
      if (
        reading ||
        !selection ||
        draft ||
        flag(field(packet, 'isSend')) ||
        packetHidden(packet) ||
        field(packet, 'Type') === 3
      )
        return;
      // Only the first private offer in an identified, seated room. Changes
      // and rerolls cannot replace it and it is consumed at most once.
      const offer = ownDraft(ctx, owner, type, packet, selection);
      if (offer && offer.mode === selection.mode && offer.seat === selection.me) {
        const rows = extras(offer.rows, offer.seat, false);
        if (rows.length) draft = { rows, at, mode: offer.mode, me: offer.seat };
      }
      return;
    }
    // Even an unrecordable settlement closes the pre-deal roster buffer.
    if (!reading && type === end) return boundary();
    if (!reading && !waiting && type !== start && type !== heroes) return;
    const deal = type === start;
    if (study && deal) {
      failure = null;
      if (waiting) rewards.clear();
      if (!study.cleanDeal(packet)) {
        rewards.clear();
        return boundary('opening');
      }
      waiting = study.openingSeat(ctx.game, owner, at);
      if (waiting === false) {
        rewards.clear();
        return boundary('seat');
      }
      if (waiting) {
        reading = false;
        return { waiting: true, generation };
      }
    }
    if (flag(field(packet, 'IsResume'))) return boundary('interrupted');
    if (flag(field(packet, 'isSend'))) return type === end ? boundary('interrupted') : null;
    const rows = study && deal ? [] : action(type, packet, full, ctx.game, latest);
    if (!rows) return boundary('interrupted');
    const masked =
      packetHidden(packet) ||
      (type === heroes && rows.some((r) => r[2] === 0)) ||
      (full && type === 'PubGsCMoveCard' && rows[0]?.length === 6);
    if (masked && !rows.length && !waiting) return;
    // A genuine Shanhe deal may precede the seat. Never infer one from a turn.
    const step = waiting && study.advanceSeat(waiting, ctx.game, owner, at, type, rows, masked);
    if (step === 'reject') return boundary('seat');
    if (step === 'wait') return;
    const deferred = step === 'ready';
    const view = frame(ctx.game, owner, masked || (type === heroes && !reading), full);
    if (!view || (deferred && (!view.hill || !view.verified || view.me !== waiting.me))) {
      if (deal || deferred) rewards?.clear();
      return boundary(deal || deferred ? 'seat' : 'interrupted');
    }
    const data = { generation, at, rows, view, masked };
    if (study && view.hill && view.verified && !masked &&
        ['MsgGameTurnNtf', 'GsCGamephaseNtf', 'GsCUpdateRoleDataExNtf', 'PubGsCUseCard', 'PubGsCUseSpell'].includes(type))
      data.publicSeats = study.publicSeats(ctx.game, view);
    if (type === heroes) {
      selection = null;
      // An explicit concealed announcement overrides stale on-screen data.
      view.rows = view.rows.filter((r) => r[0] !== 2 || !rows.some((x) => x[1] === r[1]));
    }
    if (deal || deferred) {
      data.open = true;
      if (deferred) data.draws = waiting.draws;
      waiting = null;
      reading = true;
      // Consume transient context at this deal, even if identity turns out
      // unverifiable. No subsequent window ever holds up MsgGameOver.
      if (latest) {
        try {
          if (view.hill && view.verified) {
            data.choices = rewards.take(view.me);
          } else {
            rewards.clear();
            if (view.verified && opening?.me === view.me)
              data.multiplier = openingMultiplier(ctx, view.me, opening.model);
          }
        } catch {
          /* Missing optional context must not corrupt the battle. */
        }
        opening = null;
      }
      if (full && view.verified) {
        if (view.hill) data.extra = extras(hillContext(ctx, view.me), view.me, true);
        else if (draft && draft.me === view.me && at >= draft.at && at - draft.at <= 60000) data.draft = draft;
      }
      selection = draft = null;
    }
    if (type === end) {
      reading = false;
      data.result = finish(packet, owner, view);
      data.id = serial;
      if (data.result || study) remember(at, data.result ? null : 'result');
      failure = null;
    }
    return data;
  }
  function accept(type, data, account) {
    if (!current() || (account?.id && String(account.id) !== owner)) return clear();
    if (data.generation !== generation) return;
    if (data.waiting) { live = null; return; }
    if (data.reset) {
      live = prefix = null;
      if (!data.keepRoom) room = data.room;
      return;
    }
    const { view, rows, at } = data;
    const { me, hill } = view;
    if (type === heroes && !live) {
      // Some clients announce public characters before the clean deal.
      if (!prefix || prefix.hill !== hill || at - prefix.at > 60000) prefix = { hill, at, rows: [] };
      if (prefix.rows.length + rows.length <= 8) prefix.rows.push(...rows);
      else prefix = null;
      return;
    }
    if (data.open) {
      live = { me, hill, at, room, events: [[1, me]], roster: new Set(), masks: new Set(), last: new Map() };
      if (data.draft && room?.me === me && data.draft.mode === modeOf(room.model, room.group))
        for (const row of data.draft.rows) append(live, row);
      if (data.extra) for (const row of data.extra) append(live, row);
      if (hill && data.choices) for (const row of data.choices) append(live, row);
      if (!hill && data.multiplier && room?.me === me && modeOf(room.model, room.group) === 35)
        for (const row of data.multiplier) append(live, row);
      if (prefix && prefix.hill === hill && at - prefix.at <= 60000)
        for (const row of prefix.rows) {
          const masked = view.rows.some((r) => r[0] === 2 && r[1] === row[1] && r[2] === 0);
          append(live, masked ? [2, row[1], 0] : row);
        }
      prefix = null;
      if (data.draws) for (const row of data.draws) append(live, row);
    }
    if (live) {
      if (
        (!data.masked && live.me !== me) ||
        live.hill !== hill ||
        !view.rows.every((r) => snapshot(live, r, data.publicSeats)) ||
        !rows.every((r) => append(live, r))
      )
        live = null;
    }
    if (type === end) {
      const game = complete(live, data);
      const slot = recent.get(data.id);
      if (study && slot && !game)
        slot.skip ||= !live ? 'interrupted' :
          !live.hand ? 'hand' : !live.turn || !live.play ? 'turn' : 'roster';
      live = room = prefix = null;
      if (!slot) return;
      if (!game) return study ? deliver(data.id) : recent.delete(data.id);
      slot.game = game;
      deliver(data.id);
    }
  }
  const project = {};
  for (const type of [
    'ClientLoginRep',
    'ClientEnterpageRep',
    'ClientLeavetableRep',
    'ClientTrainingRep',
    'ClientSitdownRep',
    'GsCModifyUserseatNtf',
    'MsgReconnectGame',
    'MsgReconnectGameHand',
    'CsClientReconnectinfoNtf',
    ...(full ? drafts : []),
    start,
    heroes,
    'MsgGameTurnNtf',
    'GsCGamephaseNtf',
    'PubGsCUseCard',
    'PubGsCUseSpell',
    'GsCUpdateHpNtf',
    'SmsgGamePlayerDead',
    'PubGsCMoveCard',
    'GsCUpdateRoleDataExNtf',
    end,
  ])
    project[type] = (packet) => projectOne(type, packet);
  let stop;
  try {
    stop = ctx.native.observe(project, accept, clear);
  } catch (error) {
    rewards?.dispose();
    study?.dispose();
    throw error;
  }
  return {
    mark: () => serial,
    settle,
    dispose() {
      closed = true;
      clear();
      stop?.();
      rewards?.dispose();
      study?.dispose();
    },
  };
}
