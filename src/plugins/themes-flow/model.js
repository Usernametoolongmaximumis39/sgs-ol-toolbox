import { seat, flagged, rows, stale, stamp, startedClean, positive } from '../../shared/battle-observations.js';

export function initialState() {
  return { active: false, ended: false, self: null, owner: null, partial: false, shanhe: false, first: false,
    opened: false, seats: {}, rosterKnown: false };
}

export function reduce(previous, event) {
  if (stale(previous, event)) return previous;
  const { type, payload: d = {} } = event;
  if (type === 'MsgGamePlayCardNtf') {
    const partial = !startedClean(d);
    return stamp({ ...initialState(), active: true, opened: partial, partial }, event);
  }
  if (type === 'ClientLeavetableRep' || type === 'MsgGameOver') {
    return stamp({ ...initialState(), ended: true, partial: previous.partial || flagged(d.IsResume) }, event);
  }
  const base = previous.sessionId === event.sessionId ? previous : initialState();
  const s = stamp({ ...base }, event);
  if (type === 'toolbox:gap' || flagged(d.IsResume)) {
    s.opened = s.partial = true;
    s.first = s.rosterKnown = s.shanhe = false;
    s.owner = null;
    s.seats = {};
    return s;
  }
  if (s.ended) return s;
  if (type === 'toolbox:snapshot') {
    if (d.inGame === false || d.isReplay || d.pokerReplay || d.pokerTable) {
      return stamp({ ...initialState(), partial: s.partial }, event);
    }
    if (d.inGame === true && !s.active) { s.active = s.partial = s.opened = true; }
    s.self = seat(d.selfSeatId) ?? s.self;
    if (d.sceneName) s.shanhe = /(^|\.)RogueLikeGameScene$/.test(d.sceneName);
    s.seats = { ...s.seats };
    for (const id of rows(d.emptySeatIds)) if (seat(id) !== null) delete s.seats[id];
    const present = new Set(), positions = new Set();
    for (const item of rows(d.seats)) {
      const id = seat(item?.seatId);
      if (id === null) continue;
      present.add(id);
      if (positive(item.position)) positions.add(positive(item.position));
      if (typeof item.dead === 'boolean') s.seats[id] = item.dead;
      else if (s.seats[id] === undefined) s.seats[id] = null;
    }
    // A partial snapshot must never shrink the roster. Accept a small opening
    // table only with explicit empty seats or an independent live seat count.
    const n = Object.keys(s.seats).length;
    if (present.size === n && n >= 2 && positions.size === n && Math.max(...positions) === n &&
        present.has(s.self) && (n >= 4 || rows(d.emptySeatIds).length)) s.rosterKnown = true;
    return s;
  }
  if (!s.active) return s;
  switch (type) {
    case 'MsgGameTurnNtf':
      s.owner = seat(d.SeatID);
      s.first = false;
      break;
    case 'SmsgGamePlayerDead': {
      const who = seat(d.SeatID), by = seat(d.MurSeatID);
      if (who === null || flagged(d.IsReset) || s.seats[who] === true) break;
      s.seats = { ...s.seats, [who]: true };
      if (!s.opened && by !== null && by !== who) { s.first = s.opened = true; s.firstAt = event.seq; }
      if (who === s.owner) s.owner = null;
      break;
    }
    case 'decodeRogueLikeItemEffectNtf':
      if (positive(d.ItemID) && !Number(d.error_id || 0)) s.shanhe = true;
      break;
  }
  return s;
}

export function situation(s, settings, verifiedRoster = false) {
  if (!s.active || !settings.enabled) return null;
  if (s.shanhe && settings.shanhe) return 'shanhe';
  if (s.first && settings.first) return 'first';
  if (settings.finale && !s.partial && (s.rosterKnown || verifiedRoster)) {
    const flags = Object.values(s.seats);
    const alive = flags.filter(dead => dead === false).length;
    if (flags.length >= 2 && flags.every(dead => typeof dead === 'boolean') && alive > 0 && alive <= 3) return 'finale';
  }
  if (settings.own && s.self !== null && s.owner === s.self && s.seats[s.self] !== true) return 'own';
  return null;
}
