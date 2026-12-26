import { characters, flagged, integer, positive, positionsOf, resultOf, rows, seat, stale, stamp, startedClean } from './battle-observations.js';
import { read } from './safe-read.js';

export function table() {
  return {
    game: null, active: false, ended: false, viewer: false, partial: false,
    positions: {}, heroes: {}, dead: {}, self: null, roster: false,
    round: null, owner: null, phase: null, turn: 0, deaths: 0, result: null,
  };
}

export const interrupted = event => event.type === 'toolbox:gap' || flagged(event.payload?.IsResume);
export const ownGame = s => s.game != null && !s.viewer && !s.partial && s.self !== null;
export const played = d => integer(d.useType ?? 1) === 1;
export function skillAction(d) {
  const spell = positive(d.SpellID), n = integer(d.EffectIndex);
  return !!spell && (n === null || (spell === 3751 ? n === 2 : spell === 0xc12 ? n === 1 : true));
}
export function alive(s) {
  const entries = Object.values(s.dead);
  return s.roster && !s.partial && entries.length >= 2 && entries.every(v => typeof v === 'boolean') ?
    entries.filter(v => !v).length : null;
}
export function outcome(s, players) {
  if (!ownGame(s)) return null;
  const entries = rows(players);
  if (entries.length < 2 || entries.length > 32) return null;
  const seen = new Map();
  for (const row of entries) {
    const id = seat(row?.SeatID), result = resultOf(row);
    if (id === null || seen.has(id) || result === '未知') return null;
    seen.set(id,result);
  }
  if (Object.keys(s.dead).some(id => !seen.has(Number(id)))) return null;
  const result = seen.get(s.self);
  return ['胜', '负', '平'].includes(result) ? result : null;
}
function snapshot(s, d) {
  if (d.inGame === false) return;
  if (d.inGame === true && !s.active) { s.active = true; s.partial = true; }
  if (flagged(d.isReplay) || flagged(d.isViewer) || flagged(d.isSpectator)) s.viewer = true;
  const me = seat(d.selfSeatId);
  if (me !== null && s.self !== null && s.self !== me) s.partial = true;
  s.self = me ?? s.self;
  s.positions = positionsOf(s.positions, d);
  const dead = { ...s.dead };
  for (const id of rows(d.emptySeatIds)) if (seat(id) !== null) {
    delete dead[id];
    if (s.heroes[id]) { s.heroes = { ...s.heroes }; delete s.heroes[id]; }
    if (id === s.self) { s.self = null; s.partial = true; }
  }
  let size = 0;
  for (const item of rows(d.seats)) {
    const id = seat(item?.seatId);
    if (id === null) continue;
    size++;
    dead[id] = typeof item.dead === 'boolean' ? item.dead : dead[id] ?? null;
  }
  s.roster = s.roster || size >= 2;
  s.dead = dead;
}
function transition(s, type, d, id) {
  if (type === 'MsgGameTurnNtf') {
    const round = positive(d.TurnCnt);
    const changed = round && round !== s.round;
    if (round) s.round = round;
    if (id === null) {
      if (changed) { s.owner = null; s.phase = null; }
    } else if (s.owner !== id || (changed && s.phase !== 0) || (s.phase !== null && s.phase > 0)) {
      s.owner = id; s.phase = null; s.turn++;
    }
  } else {
    const phase = integer(d.Round);
    if (id === null || phase === null || phase > 7) return;
    if (id !== s.owner || (phase === 0 && s.phase !== null && s.phase !== 0)) s.turn++;
    s.owner = id; s.phase = phase;
  }
}

// Reducers operate on projected journal fields only. Every nested collection
// shared with the previous version is copied before writing. No native models.
export function step(previous, event, initial, apply) {
  if (stale(previous, event)) return previous;
  const { type, payload: d = {} } = event;
  const prior = previous.sessionId != null && event.sessionId !== previous.sessionId ? initial() : previous;
  if (type === 'ClientLeavetableRep') return stamp(initial(), event);
  if (type === 'ClientLoginRep' || type === 'ClientSitdownRep') {
    return stamp({ ...initial(), partial:prior.active || prior.partial && !prior.ended }, event);
  }
  if (type === 'MsgGamePlayCardNtf') {
    return stamp({ ...initial(), game: event.seq ?? event.at ?? 1, active: true, partial: !startedClean(d) }, event);
  }
  const s = stamp({ ...prior }, event);
  if (type === 'toolbox:snapshot' && d.inGame === false && s.active && (s.roster || s.self !== null)) {
    return stamp({ ...initial(), partial:true }, event);
  }
  const gap = interrupted(event);
  if (gap) {
    s.partial = true;
    s.owner = s.round = s.phase = s.result = null;
    s.self = null;
    s.roster = false;
    s.dead = {};
    s.heroes = {};
    s.positions = {};
  }
  if (s.ended && !gap) return s;
  if (!s.active && type !== 'toolbox:snapshot' && type !== 'toolbox:gap') { s.active = true; s.partial = true; }
  const id = seat(d.SeatID);
  let death = false;
  if (type === 'toolbox:snapshot') snapshot(s, d);
  else if (type === 'GsCGuoZhanSetCharacter' || type === 'SmsgGameSetCharacter') {
    const heroes = characters(s.heroes, type, d);
    const dead = { ...s.dead };
    for (const who of Object.keys(heroes)) {
      const pair = heroes[who].map(hero => hero && hero < 65535 ? hero : null);
      if (!pair.some(Boolean)) { delete heroes[who]; continue; }
      heroes[who] = pair;
      if (!(who in dead)) dead[who] = null;
    }
    s.heroes = heroes; s.dead = dead;
  } else if (type === 'MsgGameTurnNtf' || type === 'GsCGamephaseNtf') transition(s, type, d, id);
  else if (type === 'SmsgGamePlayerDead' && id !== null && flagged(d.IsReset)) {
    // A rest is not a recorded kill and is not proof of the live headcount.
    s.dead = { ...s.dead, [id]: null };
  } else if (type === 'SmsgGamePlayerDead' && id !== null && s.dead[id] !== true) {
    s.dead = { ...s.dead, [id]: true };
    death = true; s.deaths++;
  } else if (type === 'MsgGameOver') {
    s.active = false; s.ended = true;
    s.result = outcome(s, d.Players);
  }
  apply?.(s, prior, event, d, { id, death, gap, start: prior.turn !== s.turn, end: !prior.ended && s.ended });
  return s;
}
export const reduceTable = (state, event) => step(state, event, table);

export function publicFace(ctx, id) {
  const m = id && read(() => ctx.game.getCardMeta(id));
  const name = read(() => m.name), suit = integer(read(() => m.suit)), rank = integer(read(() => m.number));
  return { name: typeof name === 'string' && name && !m.unknown ? name.slice(0, 24) : id ? '#' + id : '未知牌',
    suit: suit > 0 && suit <= 4 ? suit : null, rank: rank > 0 && rank <= 13 ? rank : null };
}

export function heroCatalog(ctx) {
  let config, byId = {};
  const clean=value=>typeof value==='string' ? value.slice(0,144).replace(/<[^>]*>|[<>\u0000-\u001f\u007f]/g,'').trim() : '';
  return id => {
    const source = read(() => ctx.game.getConfigData('character')?.GameCharacters?.character);
    if (Array.isArray(source) && source !== config) {
      config = source; byId = {};
      for (const row of source) {
        const key = positive(read(() => row.id ?? row.a));
        const name = clean(read(() => row.name ?? row.b)).slice(0,24);
        if (!key || !name) continue;
        const prefix = clean(read(() => row.name_prefix ?? row.ai)).slice(0,8);
        const kingdom = read(() => row.country ?? row.Country);
        const side = ['魏', '蜀', '吴', '群', '晋', '野'].includes(kingdom) ? kingdom :
          ({ 1:'魏', 2:'蜀', 3:'吴', 4:'群', 6:'晋' })[integer(kingdom)];
        byId[key] = { name, label: name.startsWith(prefix) ? name : prefix + name, side };
      }
    }
    return byId[id] || { label: '#' + id, name: '#' + id, side: null };
  };
}
export function publicHeroes(s, id, hero) {
  return rows(s.heroes[id]).filter(Boolean).map(n => hero(n).label).join(' / ') || '未亮将';
}
export function moveSize(d) {
  const n = integer(d.CardCount);
  return n !== null && n <= 2048 ? n : null;
}
export function shuffle(d) {
  const from = integer(d.FromZone), to = integer(d.ToZone);
  return from === 9 || to === 9 || (from === 2 && to === 1 && integer(d.MoveType) === 255);
}
