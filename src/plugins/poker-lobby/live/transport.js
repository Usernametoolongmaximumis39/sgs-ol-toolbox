import { read } from '../../../shared/safe-read.js';
import { isPokerReplayActive } from '../../../shared/poker-replay-mode.js';
import { pokerSkill } from '../poker-skills.js';
import { seatOrderUpdates } from '../seat-order.js';
import { cardFace, pokerMultiplier } from '../replay/model.js';
import { POKER_ZONE } from '../replay/remaining.js';
import { publicSkillPileName } from '../replay/skill-piles.js';
import { DUAN_LIANG, GU_HUO, PUBLIC_PLAY_RETURNS, TU_XI } from '../replay/skill-states.js';
import { createPokerSkillActions, GUAN_XING } from './skill-actions.js';
import { createGuHuoTracker, isGuHuoBroadcast } from './gu-huo.js';

const { BOTTOM, HAND, PLAYED, OUTSIDE, DISCARD } = POKER_ZONE;
const GENERAL_PHASE = 101;
const BID_PHASE = 103;
const PLAY_PHASE = 202;
const MOVE_DISCARD = 3;
const MAX_CARDS = 54;
const REVEAL_MS = 1700;
const TRUSTEE_TIMEOUT = 2000;
const HINT_TIMEOUT = 2500;
const SURRENDER_TIMEOUT = 5000;
const PROTOCOL = {
  start: 201000,
  turn: 201001,
  play: 201002,
  playReply: 201003,
  played: 201004,
  move: 201005,
  generalOptions: 201006,
  preselectGeneral: 201007,
  selectGeneral: 201010,
  generalReply: 201011,
  generalResult: 201013,
  bidTurn: 201014,
  bid: 201015,
  bidReply: 201016,
  bidResult: 201017,
  roles: 201019,
  multiplier: 201020,
  phase: 201021,
  over: 201022,
  pass: 201023,
  passReply: 201024,
  zone: 201025,
  playerState: 201026,
  skillUse: 201027,
  skillUseReply: 201028,
  skillUsed: 201029,
  skillPrompt: 201030,
  skillChoice: 201031,
  skillChoiceReply: 201032,
  rate: 201033,
  skillData: 201034,
  snapshot: 201035,
  trust: 201036,
  roleUpdate: 201037,
  seatSync: 201038,
  hint: 201069,
  hintReply: 201071,
  skin: 21448,
  surrender: 108042,
  surrenderReply: 108204,
  surrenderLegacyReply: 21289,
  settlement: 21228,
  settlementPb: 108023,
};

const values = (value, limit = MAX_CARDS) => Array.isArray(value) ? value.slice(0, limit) : [];
const integer = (value, fallback = 0) => Number.isSafeInteger(value) ? value : fallback;
const rate = value => Number.isSafeInteger(value) && value > 0 ? value : null;
const seatId = (value = 0) => Number.isInteger(value) && value >= 0 && value < 8 ? value : null;
const cardId = value => Number.isInteger(value) && value > 0 && value <= 0xffffffff;

function optionIndex(value) {
  if (!Number.isInteger(value?.low) || !Number.isInteger(value?.high)
      || (value.low | 0) !== value.low || (value.high | 0) !== value.high) return null;
  return { low: value.low, high: value.high, unsigned: value.unsigned === true };
}

function optionKey(value) {
  const index = optionIndex(value);
  return index && `${index.high}:${index.low}`;
}

const maskedCard = value => Boolean(value?.hidden) || value?.public === false;

// Keep opaque slots and their public pile tag. Never decode a face flagged
// as private, even on a nominally public bottom, pile, play or skill menu.
// The native picker consumes its own copy of these lists, so filter before
// both consumers. Ordinary packets retain their original object and shape.
function admittedCards(data, nested = true) {
  if (!data) return data;
  let clean = data;
  const allHidden = maskedCard(data);
  for (const key of ['card_ids', 'data_cards', 'predecessor_cards']) {
    if (!Array.isArray(data[key])) continue;
    const list = values(data[key]);
    if (!list.length || !allHidden && !list.some(maskedCard)) continue;
    const cards = list.map(card => allHidden || maskedCard(card)
      ? { hidden: true, spell_area_id: integer(card?.spell_area_id) } : card);
    clean = { ...clean, [key]: cards };
  }
  if (nested && Array.isArray(data.zone_data)) {
    const zones = values(data.zone_data, 128).map(row => admittedCards(allHidden && row ? { ...row, hidden: true } : row, false));
    if (zones.some((row, i) => row !== data.zone_data[i])) clean = { ...clean, zone_data: zones };
  }
  return clean;
}

function cardsFrom(value) {
  return values(value).map(raw => {
    if (maskedCard(raw)) return { id: 0, hidden: true, areaSkill: integer(raw?.spell_area_id) };
    const id = integer(raw?.card_id);
    const dynamicNumber = integer(raw?.num);
    const dynamicSuit = integer(raw?.suit);
    const wild = integer(raw?.wild_num);
    const wildSkill = integer(raw?.wild_spell_id);
    const virtual = raw?.is_virtual === true;
    const face = cardFace(id, dynamicSuit, dynamicNumber, wild, wildSkill, virtual);
    return { ...face, number: face.rank, dynamicNumber, dynamicSuit, ...(raw?.spell_area_id && { areaSkill: raw.spell_area_id }) };
  });
}

function visibleHandCards(value) {
  return values(value).flatMap(row => {
    if (maskedCard(row)) return [];
    const position = integer(row?.position_index, 0);
    const face = row?.card;
    if (position < 0 || position >= MAX_CARDS || maskedCard(face) || face?.is_virtual || !cardId(face?.card_id)) return [];
    return [{ ...cardsFrom([face])[0], position, ...(!Number.isInteger(row.position_index) && { positionKnown: false }) }];
  });
}

function location(value) {
  return value && { seat: seatId(value.seat_id), zone: integer(value.zone_type) };
}

function landlordSeat(value) {
  const row = values(value?.identities, 8).find(entry => entry.identity_type === 1);
  return row ? seatId(row.seat_id) : null;
}

function publicCount(data, cards) {
  return Math.max(0, integer(data.card_num) || cards.length);
}

function playSignature(cards) {
  return cards.map(card => card.id).sort((left, right) => left - right).join(',');
}

function putCard(card, wildRank) {
  return { card_id: card.id, spell_num: card.dynamicNumber, spell_suit: card.dynamicSuit,
    ...(wildRank !== undefined && { wild_num: wildRank }) };
}

export function createPokerTransport(ctx, scope, match, consume, { acceptsLateResult, knowsHandCard, awaitSnapshot = false } = {}) {
  if (!match || typeof consume !== 'function' || scope.closed) return null;
  const { proxy, account, connection, tableId, selfSeat, room } = match;
  if (!proxy || typeof proxy.M !== 'function' || typeof proxy.AddEventListener !== 'function'
      || typeof proxy.RemoveEventListener !== 'function' || !account || !room
      || !Number.isSafeInteger(tableId) || tableId <= 0 || seatId(selfSeat) !== selfSeat) return null;

  let ended = false;
  let bufferedSeatOrder;
  let prompt = null;
  let countdown = null;
  let pending = null;
  let hint = null;
  let phase = null;
  let landlord = null;
  let observedTarget = null;
  let trustee = false;
  let pendingTrustee = null;
  let surrendering = null;
  const playerTrustees = new Map();
  const lastOptions = new Map();
  const replacedGeneralOptions = new Set();
  const visiblePlayed = new Map();
  let responseSeat = null;
  const guHuo = createGuHuoTracker();
  let currentCover = null;
  const discarded = new Map();
  let hand = new Map();
  let expectedHandCount = null;
  const owner = {};
  const now = () => ctx.window?.performance?.now?.() ?? Date.now();
  const sameConnection = () => read(() => !scope.closed && proxy.ConnectedSucess1 === true
    && ctx.game.getServerProxy() === proxy && proxy.ConnId === connection
    && String(ctx.native.account().id) === String(account) && !isPokerReplayActive(ctx.document)
    && ctx.game.isReplay?.() !== true) === true;
  const sameTable = () => read(() => {
    if (Number(room.TableId) !== tableId || !sameConnection()) return false;
    const game = ctx.game.getClass?.('GameContext');
    return game?.IsViewerOrReplay?.() !== true && (game?.GetModeType?.() ?? 175) === 175 && (game?.GetGroupID?.() ?? 2) === 2;
  }) === true;
  if (!sameTable()) return null;

  // A picker can select a subset of the previous play, but its payload is
  // not a new source of faces. Only a verified stack can restore a face.
  function publicSelection(skill, data, candidates) {
    if (responseSeat === null || responseSeat === selfSeat || !candidates.length) return null;
    const targets = values(data.targets, 8);
    if ((skill !== TU_XI || targets.length) && (targets.length !== 1 || targets[0] !== responseSeat)) return null;
    const play = visiblePlayed.get(responseSeat);
    if (!play) return null;
    const available = play.guHuo ? guHuo.revealedCards(play)
      : (play.complete || play.publicReturn) && !play.hiddenCount ? play.publicCards : null;
    if (!available?.length || new Set(available.map(c => c.id)).size !== available.length) return null;
    const faces = candidates.map(c => available.find(a => !a.virtual && a.id === c.id && play.remainingIds.has(a.id)));
    return faces.every(c => c && !hand.has(c.id) && (skill !== 26 || c.suit === 2)) ? faces : null;
  }
  const skillActions = createPokerSkillActions({
    publicSelection,
    send: sendSkill,
    publish(type, event) {
      if (type === 'skill-options' && event.copyCard && !event.fromHand && observedTarget !== null) {
        const cards = event.cards.filter(card => !card.hidden && !card.virtual);
        if (cards.length) emit('visible-hand', { seat: observedTarget, cards, skill: GUAN_XING, remembered: true, fresh: true });
        observedTarget = null;
      }
      emit(type, event);
    },
    getSelfSeat: () => selfSeat,
    getLandlord: () => landlord,
    getHand: () => [...hand.values()],
    getSeats: () => match.seats || [],
    getSkill: id => pokerSkill(ctx, id),
    publicPlayedCard(id) {
      for (const play of visiblePlayed.values()) {
        if (!play.complete || play.hiddenCount || !play.remainingIds.has(id)) continue;
        const card = play.publicCards.find(c => c.id === id && !c.virtual);
        if (card) return card;
      }
    },
    getCurrentOption: () => prompt && now() < prompt.expiresAt ? { kind: prompt.kind, optionKey: prompt.key } : null,
  });
  scope.add(() => skillActions.reset());

  function ownSeatStillMatches(allowTrustee = false) {
    return read(() => {
      if (awaitSnapshot || room.IsGameStart !== true || proxy.CacheStarted === true || proxy.IsOffline === true) return false;
      const game = ctx.game.getClass?.('GameContext');
      const seat = game?.SelfSeat;
      if (game?.CanOperationInGame?.() === false || (!allowTrustee && seat?.IsAiControl === true)) return false;
      const player = seat?.PlayerInfo?.ClientId;
      if (Number.isInteger(game?.SelfSeatIndex) && player != null) {
        return game.SelfSeatIndex === selfSeat && String(player) === String(account);
      }
      const self = room.GetTableSeatInfoByUserId(account);
      return String(self?.ClientId) === String(account) && Number(self?.SeatID) === selfSeat && !self.IsViewer;
    }) === true;
  }

  function canUseTableActions() {
    return !ended && !surrendering && sameTable() && ownSeatStillMatches(true);
  }

  const isLandlord = () => landlord === selfSeat;
  const canSurrender = () => isLandlord() && canUseTableActions();

  function surrender() {
    if (!canSurrender()) return false;
    const request = surrendering = {};
    emit('surrender', { waiting: true, message: '正在等待投降确认' });
    if (!send(PROTOCOL.surrender, { type: 0 })) {
      surrendering = null;
      emit('surrender', { message: '投降请求未能发送' });
      return false;
    }
    scope.timeout(() => {
      if (surrendering !== request || request.accepted) return;
      surrendering = null;
      if (sameTable() && !ended) emit('surrender', { message: '投降未获确认' });
    }, SURRENDER_TIMEOUT);
    return true;
  }

  function updateTrustees(data) {
    for (const row of values(data?.state_list, 8)) {
      if (!row) continue;
      const seat = seatId(row.seat);
      if (seat === null || !match.seats?.some(player => player.id === seat)) continue;
      const enabled = row?.is_trust === true || row?.is_trust === 1;
      const changed = (playerTrustees.get(seat) ?? false) !== enabled;
      playerTrustees.set(seat, enabled);
      if (seat === selfSeat) {
        trustee = enabled;
        if (pendingTrustee?.desired === enabled) pendingTrustee = null;
      }
      if (changed || seat === selfSeat) emit('trustee', { seat, enabled, changed, pending: pendingTrustee !== null });
    }
  }

  function clearPrompt() {
    prompt = null;
    countdown = null;
    pending = null;
    hint = null;
    skillActions.clearPrompt();
  }

  function emit(type, event) {
    read(() => consume(type, event));
  }

  function receive(id, handler) {
    const isResult = id === PROTOCOL.settlement || id === PROTOCOL.settlementPb;
    const surrenderReply = id === PROTOCOL.surrenderReply || id === PROTOCOL.surrenderLegacyReply;
    const resetsSeatOrder = id === PROTOCOL.start || id === PROTOCOL.over;
    const callback = event => {
      const protocol = event?.Protocol;
      if (protocol?.Id !== id || awaitSnapshot && id !== PROTOCOL.snapshot && id !== PROTOCOL.seatSync
          && !resetsSeatOrder && !isResult) return;
      if (!sameTable() && !((isResult || surrenderReply && surrendering)
        && room.TableId === 0 && sameConnection() && acceptsLateResult?.())) return;
      if (resetsSeatOrder) bufferedSeatOrder = undefined;
      if (awaitSnapshot && resetsSeatOrder) return;
      const data = protocol.Data?.ProtoObj ?? protocol.ProtoObj;
      if (surrendering?.accepted && !isResult && id !== PROTOCOL.over) return;
      if (isResult || surrenderReply || id === PROTOCOL.over || id === PROTOCOL.skin || (data && typeof data === 'object')) {
        read(() => handler(data, protocol));
      }
    };
    proxy.AddEventListener(id, owner, callback);
    scope.add(() => proxy.RemoveEventListener(id, owner, callback));
  }

  function receiveWithSkill(id, handler) {
    receive(id, (data, protocol) => {
      const clean = admittedCards(data);
      if (handler?.(clean, protocol) !== false) skillActions.accept(id, clean === data ? protocol
        : { Id: id, ProtoObj: clean, errCode: protocol.errCode });
    });
  }

  function offer(kind, data, details = {}) {
    const seat = seatId(data.opt_seat);
    const index = optionIndex(data.opt_index);
    const seconds = Math.max(0, integer(data.opt_time));
    const backupSeconds = Math.max(0, integer(data.backup_time));
    const key = optionKey(index);
    if (kind === 'general' && replacedGeneralOptions.has(key)) return null;
    if (kind === 'general' && data.is_replace === true) {
      if (seat !== selfSeat || prompt?.kind !== kind || now() >= prompt.expiresAt) return null;
      if (key && key !== prompt.key) {
        replacedGeneralOptions.add(prompt.key);
        prompt.key = key;
        prompt.index = index;
        lastOptions.set(kind, key);
      }
      Object.assign(prompt, details);
      if (pending?.request === PROTOCOL.selectGeneral && !prompt.candidates.includes(pending.general)) pending = null;
      return { seat, seconds, backupSeconds, actionable: true, optionKey: prompt.key, replacement: true,
        awaitingConfirmation: pending?.request === PROTOCOL.selectGeneral };
    }
    if (key && lastOptions.get(kind) === key) return null;
    if (key) lastOptions.set(kind, key);
    clearPrompt();
    if (!ended && seat !== null && (seat !== selfSeat || index) && seconds + backupSeconds > 0) {
      const timeout = (seconds + backupSeconds) * 1000;
      const startsAt = now();
      countdown = { kind, seat, startsAt, regularUntil: startsAt + seconds * 1000, expiresAt: startsAt + timeout };
      if (seat !== selfSeat) return { seat, seconds, backupSeconds, actionable: false, optionKey: key };
      const offered = prompt = { kind, index, key, expiresAt: countdown.expiresAt, ...details };
      scope.timeout(() => {
        if (prompt !== offered) return;
        if (sameTable()) emit('prompt-expired', { optionKey: offered.key });
        clearPrompt();
      }, timeout);
    }
    return { seat, seconds, backupSeconds, actionable: Boolean(prompt), optionKey: key };
  }

  function acknowledge(request, data, protocol) {
    if (!pending || pending.request !== request) return false;
    const { action } = pending;
    const key = optionKey(data.req_msg?.opt_index);
    if (key && optionKey(pending.index) !== key) return false;
    if (action === 'general' && Array.isArray(data.req_msg?.general_ids)
        && !data.req_msg.general_ids.includes(pending.general)) return false;
    if (pending.spell != null && data.req_msg?.spell_id != null && data.req_msg.spell_id !== pending.spell) return false;
    const acknowledgedKey = optionKey(pending.index);
    const code = integer(data.result_id) || integer(protocol.errCode);
    if (code && pending.spell === GUAN_XING) observedTarget = null;
    const keepPlay = pending.kind === 'play' && (action === 'skill' || action === 'skill-choice');
    pending = null;
    if (!code && !keepPlay) {
      if (action === 'skill-choice') clearPrompt();
      else prompt = countdown = null;
    }
    emit('ack', { action, optionKey: acknowledgedKey, accepted: code === 0, code,
      message: typeof data.error_msg === 'string' ? data.error_msg : '' });
    return true;
  }

  function canDispatch(kind) {
    return !ended && !surrendering && !trustee && !pendingTrustee && sameTable() && ownSeatStillMatches()
      && !pending && prompt?.kind === kind && now() < prompt.expiresAt;
  }

  function send(id, message) {
    try {
      proxy.M(id, message);
      return true;
    } catch { return false; }
  }

  const hasCompleteHand = () => hand.size > 0 && hand.size === expectedHandCount;
  function handKey() {
    const cards = [...hand.values()].sort((a, b) => a.id - b.id);
    return JSON.stringify(cards.map(({ id, dynamicNumber, dynamicSuit, wild, wildSkill }) =>
      [id, dynamicNumber, dynamicSuit, wild, wildSkill]));
  }
  function showNextHint(current, waited = false) {
    const choice = current.choices[current.next];
    if (choice) current.next = (current.next + 1) % current.choices.length;
    emit('hint', { optionKey: current.key, choice, waited });
  }

  function requestHint() {
    if (!canDispatch('play') || !hasCompleteHand()) return false;
    const { key, index } = prompt;
    const cards = handKey();
    if (hint?.key === key && hint.cards === cards) {
      if (hint.choices) showNextHint(hint);
      return true;
    }
    const request = { key, cards, next: 0 };
    hint = request;
    emit('hint-pending', { optionKey: key });
    const timeout = () => {
      if (hint !== request || request.choices) return;
      hint = null;
      if (sameTable() && prompt?.key === key) emit('hint', { optionKey: key, waited: true });
    };
    if (!send(PROTOCOL.hint, { opt_index: index })) timeout();
    else scope.timeout(timeout, HINT_TIMEOUT);
    return true;
  }

  function dispatch(action, kind, id, payload, observedSeat = null) {
    if (!canDispatch(kind)) return false;
    const message = payload(prompt);
    if (!message) return false;
    pending = { action, kind, request: id, index: prompt.index, ...(action === 'general' && { general: message.general_ids[0] }),
      ...(id === PROTOCOL.skillUse && { spell: message.spell_id }) };
    if (observedSeat !== null) observedTarget = observedSeat;
    if (send(id, message)) return true;
    if (observedSeat !== null) observedTarget = null;
    pending = null;
    return false;
  }

  function sendSkill(id, body, action) {
    if (!body || typeof body !== 'object') return false;
    if (id === PROTOCOL.skillUse && cardId(body.spell_id)) {
      if (action === 'skill') return dispatch(action, 'play', id, ({ index }) => ({ ...body, opt_index: index }));
      if (action === 'skill-choice' && (prompt?.kind === 'play' || prompt?.kind === 'skill')) {
        const target = body.spell_id === GUAN_XING ? observationTarget(body.targets) : null;
        return dispatch(action, prompt.kind, id, ({ index }) => ({ ...body, opt_index: index }), target);
      }
    }
    if (action === 'skill-choice' && (id === PROTOCOL.skillChoice || id === PROTOCOL.pass)) {
      return dispatch(action, 'skill', id, ({ index }) => ({ ...body, opt_index: index }));
    }
    return false;
  }

  function observationTarget(targets) {
    return targets?.length === 1 && targets[0] !== selfSeat && match.seats?.some(seat => seat.id === targets[0])
      ? targets[0] : null;
  }

  receive(PROTOCOL.start, data => {
    if (ended) return;
    hand.clear();
    visiblePlayed.clear();
    responseSeat = null;
    currentCover = null;
    guHuo.reset();
    discarded.clear();
    expectedHandCount = 0;
    phase = null;
    landlord = null;
    observedTarget = null;
    trustee = false;
    pendingTrustee = null;
    surrendering = null;
    playerTrustees.clear();
    lastOptions.clear();
    replacedGeneralOptions.clear();
    clearPrompt();
    skillActions.reset();
    emit('start', { baseScore: integer(data.base_score, null), multiplier: rate(data.base_multiplier) });
  });
  receive(PROTOCOL.multiplier, data => {
    if (ended) return;
    emit('multiplier', { score: integer(data.base_score, null), rate: rate(pokerMultiplier(integer(data.current_multiplier))),
      reason: integer(data.change_reason) });
  });
  receive(PROTOCOL.rate, data => {
    if (!ended && rate(data.rate) !== null) emit('base-rate', { rate: data.rate });
  });
  receive(PROTOCOL.hintReply, data => {
    if (!canDispatch('play') || optionKey(data.opt_index) !== prompt.key
        || data.table_id && data.table_id !== tableId || data.uid && String(data.uid) !== String(account)
        || data.seat_id != null && data.seat_id !== selfSeat) return;
    const { key } = prompt;
    const cards = handKey();
    const waiting = hint?.key === key && !hint.choices;
    if (waiting && (!hasCompleteHand() || hint.cards !== cards)) {
      hint = null;
      emit('hint', { optionKey: key, waited: true });
      return;
    }
    if (!hasCompleteHand() || hint?.key === key && hint.cards === cards && hint.choices) return;
    const choices = data.success === true ? values(data.reqs, 128).flatMap(request => {
      const picked = values(request?.putCards);
      if (picked.some(maskedCard)) return [];
      const ids = picked.map(card => card?.card_id);
      if (!ids.length || new Set(ids).size !== ids.length || !ids.every(id => hand.has(id))) return [];
      return [{ ids, wildRanks: new Map(picked.filter(card => card.wild_num >= 3 && card.wild_num <= 15)
        .map(card => [card.card_id, card.wild_num])) }];
    }) : [];
    // The server usually sends this with the turn, before the user asks.
    hint = { key, cards, choices, next: 0 };
    if (waiting) showNextHint(hint, true);
  });
  receive(PROTOCOL.skin, (_data, protocol) => {
    if (ended || !Array.isArray(protocol.GeneralSkinList)) return;
    // The native game update can address a seat directly, or a player by account.
    const player = match.seats?.find(({ id, clientId }) => protocol.Type === 5
      ? protocol.ClientID === id : protocol.ClientID === clientId);
    if (!player) return;
    for (const skin of values(protocol.GeneralSkinList, 8)) {
      if (!cardId(skin?.GeneralID) || !Number.isSafeInteger(skin.SkinID) || skin.SkinID < 0) continue;
      emit('skin', { seat: player.id, general: skin.GeneralID, skin: skin.SkinID, skinDynamic: skin.IsDynamic === true,
        skinType: Math.max(1, integer(skin.SkinType)), lookup: [0, 2, 5].includes(protocol.Type),
        ...(cardId(skin.RealGeneralID) && { realGeneral: skin.RealGeneralID }) });
    }
  });
  // A final vote can arrive while a local pass is queued. Refresh
  // only this offer's evidence, never its option key, deadline or send slot.
  function refreshCoveredTurn() {
    const slot = prompt?.covered;
    if (!slot || pending || ended || now() >= prompt.expiresAt) return;
    const { turn, seat, signature, type, score, count } = slot;
    const play = visiblePlayed.get(seat);
    const proof = guHuo.target(seat, play, signature, type, score);
    if (slot.ready === Boolean(proof)) return;
    slot.ready = Boolean(proof);
    const reference = proof?.guHuo === 'carried' ? { seat, type, score, size: count, guHuo: 'carried' } : proof || undefined;
    const challenge = proof ? null : { seat, count, cards: [], cardType: type, ...(play?.guHuo && { guHuo: true }) };
    const index = prompt.index;
    emit('turn', { ...turn, canPass: true, challenge, reference });
    // Skill eligibility must use the verified faces too. In particular, the
    // prompt must not be able to substitute a rank or suit for a covered card.
    const cards = proof?.cards.map(c => ({ card_id: c.id, suit: c.suit, num: c.rank, wild_num: c.wild }));
    skillActions.accept(PROTOCOL.turn, { Id: PROTOCOL.turn, ProtoObj: {
      opt_index: index, opt_seat: turn.seat, predecessor_typ: type,
      predecessor_cards: cards ?? Array(count).fill({})
    } });
  }
  receiveWithSkill(PROTOCOL.turn, data => {
    if (ended) return false;
    // Prompt IDs can corroborate the stack, but cannot supply faces.
    const predecessorCards = values(data.predecessor_cards).map(raw =>
      ({ id: maskedCard(raw) ? 0 : integer(raw?.card_id) }));
    const canPass = predecessorCards.length > 0;
    const turn = offer('play', data, { canPass });
    if (!turn) return false;
    responseSeat = null;
    observedTarget = null;
    if (!canPass) {
      visiblePlayed.clear();
      currentCover = null;
      guHuo.reset();
    }
    const predecessorSeat = seatId(data.predecessor_seat_id);
    let challenge = null;
    let reference;
    const type = integer(data.predecessor_typ);
    const score = integer(data.predecessor_score);
    const previous = visiblePlayed.get(predecessorSeat);
    const signature = playSignature(predecessorCards);
    guHuo.turn(turn.seat, previous, signature, type, score);
    if (!canPass && !type && !score && !data.predecessor_seat_id) reference = null;
    if (turn.actionable && canPass && predecessorSeat !== null) {
      if (previous?.hiddenCount || previous?.guHuo) {
        prompt.covered = { turn, seat: predecessorSeat, signature, type, score, count: predecessorCards.length };
        refreshCoveredTurn();
        return false;
      }
      const matches = previous?.signature === signature;
      // Use only faces from a public play, even if a prompt contains raw
      // concealed ids. An absent reference means insufficient information.
      const recovered = previous?.publicReturn && previous.type === type && previous.score === score;
      if (matches && (previous.complete || recovered) && previous.publicCards?.length === predecessorCards.length
        && type > 0 && score > 0 && (!previous.type || type === previous.type)
        && (!previous.score || score === previous.score)) {
        reference = { seat: predecessorSeat, type, score, cards: previous.publicCards };
      }
      if (!reference && (!matches || !previous.complete)) {
        // Compare with cards already disclosed to this perspective. A new prompt
        // can identify a predecessor after its cards leave the table or while it is concealed.
        challenge = { seat: predecessorSeat, count: predecessorCards.length, cards: matches ? previous.publicCards : [],
          cardType: integer(data.predecessor_typ) };
      }
    }
    emit('turn', { ...turn, canPass, challenge, reference });
    // Skill eligibility must share the same evidence as the ordinary move
    // generator. In particular a substituted prompt rank must not disable
    // 无双 or change a 连营 response. A summary has no physical card IDs.
    const count = predecessorCards.length;
    const faces = reference?.cards?.map(c => ({ card_id: c.id, suit: c.suit, num: c.rank, wild_num: c.wild }));
    const summary = turn.actionable && canPass && !faces && predecessorSeat !== null &&
      predecessorSeat !== selfSeat && (!previous || reference?.size === count);
    const rank = score % 10000;
    const width = ({ 1: 1, 2: 2, 30: 3, 31: 4, 32: 5 })[type];
    skillActions.accept(PROTOCOL.turn, { Id: PROTOCOL.turn, ProtoObj: {
      opt_index: data.opt_index, opt_seat: turn.seat, predecessor_typ: type,
      predecessor_cards: faces ?? Array(count).fill({})
    }, ...(summary && width === count && rank >= 3 && rank <= (type === 1 ? 17 : 15) && { provenRank: rank }),
    ...(summary && type === 1005 && count === 5 && rank >= 7 && rank <= 14 && { provenStart: rank - 4 }) });
    return false;
  });
  receive(PROTOCOL.phase, data => {
    const next = integer(data.phase);
    const seat = seatId(data.cur_seat_id);
    const valid = (countdown?.kind === 'general' && next === GENERAL_PHASE) || (countdown?.kind === 'bid' && next === BID_PHASE)
      || (countdown?.kind === 'play' && next === PLAY_PHASE && seat === countdown.seat)
      || (countdown?.kind === 'skill' && (phase === null || phase === next));
    phase = next;
    if (phase === 201 || phase === 280) {
      responseSeat = null;
      currentCover = null;
      guHuo.reset();
    }
    if (!valid) clearPrompt();
    emit('phase', { seat, phase });
  });
  receiveWithSkill(PROTOCOL.move, data => {
    const from = location(data.from_zone_info);
    const to = location(data.to_zone_info);
    const fromSelf = from?.seat === selfSeat && from.zone === HAND;
    const toSelf = to?.seat === selfSeat && to.zone === HAND;
    const opponentHand = [from, to].some(place => place?.zone === HAND && place.seat !== selfSeat);
    const opponentPile = [from, to].some(place => place?.zone === OUTSIDE && place.seat !== selfSeat);
    const skill = integer(data.spell_id);
    const playReturn = from?.zone === PLAYED && to?.zone === HAND;
    const publicPlayReturn = playReturn && PUBLIC_PLAY_RETURNS.has(skill);
    const bluffReturn = playReturn && skill === GU_HUO && from.seat === to.seat;
    const discardReturn = from?.zone === DISCARD && to?.zone === HAND && skill === DUAN_LIANG;
    const toVisible = to?.zone === HAND && !maskedCard(data) ? visibleHandCards(data.to_visible_hand_cards) : [];
    const sentCards = cardsFrom(data.card_ids);
    const played = from?.zone === PLAYED ? visiblePlayed.get(from.seat) : null;
    const incoming = publicPlayReturn && toVisible.length && !sentCards.some(card => cardId(card.id)) ? toVisible.slice() : sentCards;
    // For a public return, bind the physical ID to the face actually played
    // or confirmed. A transfer to another hand must not rewrite that face.
    const originals = played?.guHuo ? guHuo.revealedCards(played) : played?.publicCards;
    const cards = publicPlayReturn && !toSelf && originals?.length ? incoming.map(c => {
      const face = played.remainingIds?.has(c.id) && !c.virtual && originals.find(p => p.id === c.id && !p.virtual);
      // A revealed and adjudicated 蛊惑 already has an independent proof
      // of its real face, regardless of any later declaration fields.
      if (face && played.guHuo) return face;
      // A conflicting ordinary transfer cannot corroborate the return.
      if (!face || (c.dynamicNumber && c.dynamicNumber !== face.rank) || (c.dynamicSuit && c.dynamicSuit !== face.suit)
          || (c.wild && c.wild !== face.wild)) return { id: 0, hidden: true };
      return face;
    }) : incoming;
    const count = publicCount(data, cards);
    const known = cards.filter(card => cardId(card.id) && !card.virtual);
    const realCount = to?.zone === PLAYED ? Math.max(0, count - cards.filter(card => card.virtual).length) : count;
    const publicGains = publicPlayReturn ? known
      : bluffReturn ? known.filter(card => played?.unveiledFaces?.has(card.id))
      : discardReturn ? known.filter(card => discarded.has(card.id)) : [];
    // Recovered card identities can establish a public return. Only the face
    // originally shown in the discard or public reveal is evidence.
    const proof = bluffReturn ? played?.unveiledFaces : discardReturn ? discarded : null;
    const verifiedReturns = proof && !toSelf ? publicGains.map(c => proof.get(c.id))
      .filter(c => c && !toVisible.some(row => row.id === c.id)) : [];
    let removedPlayedIds;
    if (from?.zone === PLAYED) {
      // Disclose only cards already visible in this perspective, even if the
      // move packet includes private cards entering an opposing hand.
      const visible = played?.remainingIds;
      removedPlayedIds = [...new Set(incoming.map(card => card.id).filter(id => visible?.has(id)))];
      for (const id of removedPlayedIds) visible.delete(id);
      if (removedPlayedIds.length < count) visible?.clear();
      if (played?.unveiledFaces) {
        for (const card of known) played.unveiledFaces.delete(card.id);
        if (new Set(known.map(card => card.id)).size < count) played.unveiledFaces.clear();
      }
      if (played && count > 0) {
        // A public return (e.g. 遗计) empties the desk but need not end
        // the trick. Only an unbroken chain of verified public moves can
        // keep the original 201004 as the reference. Never use prompt faces.
        const verifiedReturn = publicPlayReturn && (!played.guHuo || !!originals) && match.seats.some(s => s.id === to.seat) &&
          known.length === count && cards.length === count && removedPlayedIds.length === count;
        played.publicReturn = !!((played.complete || played.publicReturn) && verifiedReturn &&
          !played.hiddenCount && played.publicCards?.length);
        played.complete = false;
        if (played.hiddenCount || played.guHuo) {
          guHuo.remove(played, count, verifiedReturn);
          played.hiddenCount = Math.max(0, played.hiddenCount - count);
          refreshCoveredTurn();
        }
      }
    }
    if (fromSelf) {
      if (known.length === realCount) {
        for (const card of known) hand.delete(card.id);
      } else hand.clear();
      if (expectedHandCount !== null) expectedHandCount = Math.max(0, expectedHandCount - realCount);
    }
    if (toSelf) {
      for (const card of known) hand.set(card.id, card);
      if (expectedHandCount !== null) expectedHandCount += count;
    }
    const publicDiscard = from?.zone === HAND && to?.zone === DISCARD && data.move_type === MOVE_DISCARD;
    const publicBottom = from?.zone === BOTTOM && landlord !== null;
    const sweep = from?.zone === PLAYED && to?.zone === DISCARD;
    // 破军 and 权计 are public even when moving cards to or from a private hand.
    // Keep the disclosed return IDs so only the outgoing pile cards are removed.
    const inPublicPile = card => publicSkillPileName(card.areaSkill || skill);
    const publicPileMove = (from?.zone === OUTSIDE || to?.zone === OUTSIDE) && cards.some(inPublicPile);
    const shown = sweep ? cards.filter(card => removedPlayedIds.includes(card.id))
      : publicPlayReturn ? publicGains
      : !opponentHand && !opponentPile || fromSelf || toSelf || publicDiscard || publicBottom ? cards
      : bluffReturn ? publicGains
      : from?.zone === DISCARD ? cards.filter(card => discarded.has(card.id))
      : publicPileMove ? cards.map(card => inPublicPile(card) ? card : { id: 0, areaSkill: card.areaSkill }) : [];
    if (from?.zone === DISCARD) {
      if (known.length < count) discarded.clear();
      else for (const card of known) discarded.delete(card.id);
    }
    if (to?.zone === DISCARD) {
      for (const card of shown.filter(card => cardId(card.id) && !card.virtual)) {
        if (discarded.size >= 108) discarded.delete(discarded.keys().next().value);
        discarded.set(card.id, card);
      }
    }
    const fromVisible = from?.zone === HAND && !maskedCard(data) ? visibleHandCards(data.from_visible_hand_cards) : [];
    // Keep authoritative positions when the same face was also sent explicitly.
    const explicitIds = new Set(toVisible.map(card => card.id));
    toVisible.push(...publicGains.filter(card => !explicitIds.has(card.id)));
    const removedVisibleIds = new Set(fromVisible.map(card => card.id));
    let confirmedDepartures = false;
    if (knowsHandCard && from?.zone === HAND && (to?.zone !== HAND || from.seat !== to.seat)) {
      // Private move faces may retire an already-known card. Never disclose
      // a new face, or its destination, merely because it is in this packet.
      for (const card of known) if (knowsHandCard(from.seat, card.id)) removedVisibleIds.add(card.id);
      confirmedDepartures = new Set(known.map(card => card.id)).size === realCount;
    }
    emit('move', { from, to, count, cards: shown, realCount, skill,
      ...(removedPlayedIds && { removedPlayedIds }),
      ...(removedVisibleIds.size && { removedVisibleIds: [...removedVisibleIds] }),
      ...(confirmedDepartures && { confirmedDepartures }),
      ...(verifiedReturns.length && { verifiedReturns }),
      ...(toVisible.length && { toVisible, ...((publicPlayReturn || bluffReturn || discardReturn) && { visibleSkill: skill }) }) });
  });
  function projectPile(data) {
    const place = location(data.from_zone_info);
    if (place?.seat === null || place?.zone !== OUTSIDE || data.is_all !== true) return;
    const skill = integer(data.spell_id);
    // Both a live refresh and a reconnect feed the remaining-card counter.
    // Mask private piles before reading their faces, not just before display.
    const cards = values(data.card_ids).map(raw => {
      const areaSkill = integer(raw?.spell_area_id);
      if (maskedCard(raw) || raw?.is_virtual || (place.seat !== selfSeat && !publicSkillPileName(areaSkill || skill)))
        return { id: 0, areaSkill };
      return cardsFrom([raw])[0];
    });
    emit('skill-pile', { seat: place.seat, skill, cards, count: publicCount(data, cards) });
  }

  function exposedBottom(data) {
    if (landlord === null) return [];
    return cardsFrom(data?.card_ids).filter(card => cardId(card.id) && !card.virtual).slice(0, 3);
  }

  receiveWithSkill(PROTOCOL.zone, data => {
    const place = location(data.from_zone_info);
    if (place?.zone === BOTTOM) {
      const cards = exposedBottom(data);
      if (cards.length) emit('bottom', { cards });
      return;
    }
    if (place?.zone === PLAYED && data.is_all === true && data.opt_seat_id === 255) {
      // A challenged 蛊惑 is turned face up with a broadcast of the whole play.
      // Remember these IDs only for this play, not from private move or prompt data.
      const play = visiblePlayed.get(place.seat);
      if (play?.hiddenCount > 0) {
        const cards = cardsFrom(data.card_ids);
        guHuo.reveal(place.seat, cards, data);
        refreshCoveredTurn();
        const ids = new Set(cards.filter(card => cardId(card.id) && !card.virtual).map(card => card.id));
        if (ids.size === cards.length && ids.size === play.hiddenCount && publicCount(data, cards) === ids.size) {
          if (currentCover === play && !play.unveiledFaces) emit('cover-open', { seat: place.seat, cards });
          play.unveiledFaces = new Map(cards.map(card => [card.id, card]));
        }
      }
    }
    if (place?.zone === OUTSIDE) projectPile(data);
    if (place?.zone !== HAND || place.seat === null) return;
    const visible = maskedCard(data) ? [] : visibleHandCards(data.visible_hand_cards);
    const count = publicCount(data, values(data.card_ids));
    if (visible.length || data.is_all === true && (!count || Array.isArray(data.visible_hand_cards))) {
      emit('visible-hand', { seat: place.seat, cards: visible, full: data.is_all === true, skill: integer(data.spell_id), fresh: true });
    }
    if (place.seat !== selfSeat) return;
    const cards = cardsFrom(data.card_ids).filter(card => card.id && !card.virtual);
    if (data.is_all === true) {
      hand = new Map(cards.map(card => [card.id, card]));
      expectedHandCount = publicCount(data, cards);
    } else if (data.spell_id) {
      for (const card of cards) if (hand.has(card.id)) hand.set(card.id, card);
    } else return;
    emit('hand', { cards: [...hand.values()], count: expectedHandCount,
      ...(data.is_all === true && { complete: cards.length === hand.size && hand.size === expectedHandCount }) });
  });
  receive(PROTOCOL.played, data => {
    const seat = seatId(data.seat_id);
    if (seat === null) return;
    clearPrompt();
    const cards = maskedCard(data) || data.hide_put === true && seat !== selfSeat
      ? values(data.cards).map(() => ({ id: 0, hidden: true })) : cardsFrom(data.cards);
    const hidden = data.hide_put === true || maskedCard(data) || cards.some(card => card.hidden);
    const shown = hidden && seat !== selfSeat ? [] : cards;
    const count = publicCount(data, cards);
    const complete = shown.length > 0 && shown.length === count && shown.every(card => cardId(card.id) || card.virtual);
    visiblePlayed.set(seat, { publicCards: hidden ? [] : shown, complete, signature: complete ? playSignature(shown) : null,
      type: integer(data.put_typ), score: integer(data.put_score),
      remainingIds: new Set(shown.map(card => card.id).filter(cardId)), ...(hidden && { hiddenCount: count }) });
    responseSeat = count > 0 && match.seats.some(p => p.id === seat) ? seat : null;
    guHuo.played(seat, visiblePlayed.get(seat), count);
    if (count) currentCover = visiblePlayed.get(seat)?.guHuo ? visiblePlayed.get(seat) : null;
    emit('played', { seat, cards: shown, count,
      cardType: integer(data.put_typ), score: integer(data.put_score), hidden });
  });
  receive(PROTOCOL.playReply, (data, protocol) => acknowledge(PROTOCOL.play, data, protocol));
  receiveWithSkill(PROTOCOL.passReply, (data, protocol) => acknowledge(PROTOCOL.pass, data, protocol));

  receive(PROTOCOL.generalOptions, data => {
    if (ended || seatId(data.opt_seat) !== selfSeat) return;
    const ids = values(data.general_ids, 32);
    const details = new Map(values(data.generals, 32).map(general => [general?.id, general]));
    const candidates = [...new Set((ids.length ? ids : [...details.keys()]).filter(cardId))];
    if (!candidates.length) return;
    const replaceable = new Set(candidates.filter(id => !(details.get(id)?.replaceTimes >= 1)));
    const offered = offer('general', data, { candidates, replaceable });
    if (offered) emit('general-options', { ...offered,
      candidates: candidates.map(id => {
        const skills = details.get(id)?.skills;
        return { id, ...(!replaceable.has(id) && { canSwap: false }),
          ...(Array.isArray(skills) && { skills: values(skills, 32).filter(cardId) }) };
      }) });
  });
  receive(PROTOCOL.generalReply, (data, protocol) => acknowledge(PROTOCOL.selectGeneral, data, protocol));
  function projectGenerals(data, snapshot = false) {
    for (const row of values(data?.notify_generals, 8)) {
      const seat = seatId(row?.seat_id);
      const general = row?.generals?.[0];
      if (seat === null || !cardId(general?.id)) continue;
      if (seat === selfSeat && prompt?.kind === 'general') clearPrompt();
      const hasSkin = Object.hasOwn(general, 'skin') && Number.isSafeInteger(general.skin) && general.skin >= 0;
      emit('general', { seat, general: general.id, ...(hasSkin && {
        skin: general.skin, ...(Object.hasOwn(general, 'skin_dynamic') && {
          skinDynamic: general.skin_dynamic === 1 || general.skin_dynamic === true,
        }),
      }), skills: values(general.skills, 32).filter(cardId),
        ...(snapshot && { snapshot: true }) });
    }
  }
  receiveWithSkill(PROTOCOL.generalResult, data => projectGenerals(data));
  receive(PROTOCOL.bidTurn, data => {
    if (ended) return;
    const offered = offer('bid', data);
    if (offered) emit('bid-turn', { ...offered, grab: integer(data.grab_times) > 0,
      grabTimes: integer(data.grab_times, null) });
  });
  receive(PROTOCOL.bidReply, (data, protocol) => acknowledge(PROTOCOL.bid, data, protocol));
  receive(PROTOCOL.bidResult, data => {
    const seat = seatId(data.seat_id);
    if (seat === null) return;
    if (countdown?.kind === 'bid' && countdown.seat === seat) clearPrompt();
    emit('bid', { seat, bid: integer(data.grab) > 0, grabTimes: integer(data.grab_times, null) });
  });
  receive(PROTOCOL.roles, data => {
    const seat = landlordSeat(data);
    if (seat !== null) {
      landlord = seat;
      if (countdown?.kind === 'bid') clearPrompt();
      emit('landlord', { seat });
    }
  });
  receiveWithSkill(PROTOCOL.skillPrompt, data => {
    if (ended) return false;
    if (data.opt_type === 6 && values(data.data_cards).length) {
      const key = optionKey(data.opt_index);
      if (key && lastOptions.get('skill') === key) return false;
      if (key) lastOptions.set('skill', key);
      lastOptions.delete('play');
      clearPrompt();
      emit('action-closed', {});
      const seat = seatId(data.opt_seat);
      if (data.spell_id !== TU_XI || seat === null) return false;
      // The native show-card notice draws these faces on the table for all recipients.
      const cards = cardsFrom(data.data_cards).map((card, index) =>
        cardId(card.id) ? card : { id: -index - 1, hidden: true });
      const reveal = { seat, cards };
      emit('reveal', reveal);
      scope.timeout(() => { if (sameTable()) emit('reveal-ended', reveal); }, REVEAL_MS);
      return false;
    }
    const includesSelf = values(data.opt_seat_list, 8).includes(selfSeat);
    const offered = offer('skill', includesSelf ? { ...data, opt_seat: selfSeat } : data);
    if (!offered) return false;
    if (offered.actionable && data.opt_type === 2 && data.spell_id === GUAN_XING) {
      // Recover a missing activation from an unambiguous prompt. A target
      // that conflicts with the activation must never inherit its owner.
      const targets = [...new Set([...values(data.spell_targets, 8), ...values(data.targets, 8)])];
      if (targets.length) {
        const seat = observationTarget(targets);
        observedTarget = observedTarget === null || observedTarget === seat ? seat : null;
      }
    }
    lastOptions.delete('play');
    emit('action-closed', {});
  });
  receiveWithSkill(PROTOCOL.skillUseReply, (data, protocol) => acknowledge(PROTOCOL.skillUse, data, protocol));
  receiveWithSkill(PROTOCOL.skillUsed, data => {
    const seat = seatId(data.seat);
    // is_use is absent on many confirmed triggered and locked skills. The
    // native client plays the voice from the activation broadcast itself.
    if (!ended && seat !== null && match.seats?.some(player => player.id === seat) && cardId(data.spell_id)) {
      if (data.spell_id === GU_HUO && data.is_use !== false) guHuo.use(seat);
      const targets = values(data.targets, 8).filter(id => Number.isInteger(id) && seatId(id) !== null);
      if (seat === selfSeat && data.spell_id === GUAN_XING && data.is_use !== false) {
        observedTarget = observationTarget(targets) ?? observedTarget;
      }
      emit('skill-used', { seat, skill: data.spell_id, effect: integer(data.spell_effect), targets });
    }
    if (pending?.request === PROTOCOL.skillUse && pending.spell === data.spell_id
        && seatId(data.seat) === selfSeat && data.is_use === true) {
      acknowledge(PROTOCOL.skillUse, {}, {});
    }
  });
  receiveWithSkill(PROTOCOL.skillChoiceReply, (data, protocol) => {
    if (!isGuHuoBroadcast(data, protocol.errCode)) return acknowledge(PROTOCOL.skillChoice, data, protocol);
    const [stage, yes, seat, other] = data.options;
    const actor = stage === 1 ? other : seat;
    const active = visiblePlayed.get(actor);
    if (!maskedCard(data) && currentCover && active === currentCover) {
      const notices = active.notices ??= new Set();
      const key = data.options.join(',');
      if (!notices.has(key)) {
        notices.add(key);
        emit('cover-notice', { stage, seat, other, enabled: yes === 1 });
      }
    }
    if (maskedCard(data)) return false;
    const open = guHuo.notice(data.options);
    if (open) {
      const play = visiblePlayed.get(open.seat);
      if (play?.guHuo && play.hiddenCount === open.cards.length) {
        play.remainingIds = new Set(open.cards.map(c => c.id));
        emit('play-revealed', open);
      }
    }
    refreshCoveredTurn();
    return false;
  });
  receiveWithSkill(PROTOCOL.skillData);
  receiveWithSkill(PROTOCOL.roleUpdate);
  receive(PROTOCOL.playerState, updateTrustees);
  receive(PROTOCOL.seatSync, data => {
    if (ended) return;
    const rows = values(data.infos, 8).filter(row => row && typeof row === 'object' && !Array.isArray(row));
    const updates = seatOrderUpdates(rows.map(row => ({
      seat: row.seat === undefined ? 0 : row.seat,
      showSeat: row.show_seat === undefined ? 0 : row.show_seat,
    })), match.seats || []);
    if (!updates.length) return;
    const order = { updates, skill: integer(data.spell_id), seat: seatId(data.spell_seat), targets: values(data.spell_targets, 8) };
    if (awaitSnapshot) bufferedSeatOrder = order;
    else emit('seat-order', order);
  });

  receiveWithSkill(PROTOCOL.snapshot, data => {
    const base = data.base_data;
    if (base?.table_id !== tableId || base.model_id !== 175 || base.sec_id !== 2 || ended) return false;
    awaitSnapshot = false;
    const seatOrder = bufferedSeatOrder;
    bufferedSeatOrder = undefined;
    clearPrompt();
    observedTarget = null;
    lastOptions.clear();
    replacedGeneralOptions.clear();
    visiblePlayed.clear();
    responseSeat = null;
    currentCover = null;
    guHuo.reset();
    discarded.clear();
    phase = integer(base.phase);
    landlord = landlordSeat(data.role_data);
    let own = null;
    let bottom = [];
    const tableCards = [];
    const visibleHands = [];
    const counts = {};
    for (const row of values(data.zone_data, 128)) {
      const place = location(row.from_zone_info);
      if (!place || row.is_all !== true) continue;
      if (place.zone === BOTTOM) bottom = exposedBottom(row);
      if (place.zone === PLAYED) {
        // The native reconnect handler draws these stack entries directly.
        const cards = row.hide_put === true ? [] : cardsFrom(row.card_ids);
        const count = publicCount(row, values(row.card_ids));
        if (count > 0) {
          if (row.hide_put === true || maskedCard(row) || cards.some(card => card.hidden)) {
            tableCards.push({ seat: place.seat, cards: [], count, hidden: true });
            visiblePlayed.set(place.seat, { remainingIds: new Set(), hiddenCount: count });
            continue;
          }
          const shown = cards.filter(card => cardId(card.id));
          tableCards.push({ seat: place.seat, cards: shown, count, combination: integer(row.put_typ) });
          visiblePlayed.set(place.seat, { remainingIds: new Set(shown.map(card => card.id)) });
        }
      }
      if (place.zone === DISCARD) {
        for (const card of cardsFrom(row.card_ids)) if (cardId(card.id) && !card.virtual) discarded.set(card.id, card);
      }
      if (place.zone === HAND && place.seat !== null) {
        counts[place.seat] = publicCount(row, values(row.card_ids));
        if (place.seat === selfSeat) own = cardsFrom(row.card_ids).filter(card => card.id && !card.virtual);
        const cards = maskedCard(row) ? [] : visibleHandCards(row.visible_hand_cards);
        if (cards.length) visibleHands.push({ seat: place.seat, cards, skill: integer(row.spell_id) });
      }
    }
    hand = new Map((own ?? []).map(card => [card.id, card]));
    expectedHandCount = counts[selfSeat] ?? null;
    emit('sync', { seat: seatId(base.cur_player_seat), phase, hand: own, counts,
      landlord, ...(rate(data.game_data?.rate) !== null && { rate: data.game_data.rate }),
      ...(bottom.length && { bottom }), ...(tableCards.length && { tableCards }),
      ...(discarded.size && { discarded: [...discarded.keys()] }), ...(visibleHands.length && { visibleHands }) });
    if (seatOrder) emit('seat-order', seatOrder);
    projectGenerals(data.general_data, true);
    for (const row of values(data.zone_data, 128)) projectPile(row);
    updateTrustees(data.player_state);
  });
  receive(PROTOCOL.over, () => {
    if (ended) return;
    ended = true;
    clearPrompt();
    skillActions.reset();
    emit('end', {});
  });
  function surrenderReply(data, protocol) {
    if (ended || surrendering?.accepted) return;
    // Proto3 omits zero fields, including seat 0 and success. Legacy replies carry both bytes.
    if (protocol.Id === PROTOCOL.surrenderLegacyReply
        && ((protocol.SeatId ?? data?.seatId) == null || (protocol.Result ?? data?.result) == null)) return;
    const seat = protocol.SeatId ?? data?.seatId ?? (data ? 0 : null);
    if (seat === null || seat !== landlord || seat === selfSeat && !surrendering) return;
    const result = protocol.Result ?? data?.result ?? protocol.errCode ?? (data ? 0 : null);
    if (!Number.isSafeInteger(result)) return;
    if (seat !== selfSeat) {
      if (protocol.errCode || result !== 0 || !match.seats?.some(player => player.id === seat)) return;
      surrendering = { accepted: true };
      clearPrompt();
      skillActions.reset();
      emit('surrender', { seat, opponent: true, accepted: true, waiting: true, message: '对方地主已投降，等待结算' });
      return;
    }
    if (result === 0) {
      surrendering.accepted = true;
      clearPrompt();
      emit('surrender', { accepted: true, waiting: true, message: '已投降，等待结算' });
      return;
    }
    surrendering = null;
    emit('surrender', { message: result === 3 ? '当前未到可投降时间' : '服务器未接受投降' });
  }
  receive(PROTOCOL.surrenderReply, surrenderReply);
  receive(PROTOCOL.surrenderLegacyReply, surrenderReply);
  function settle(data, protocol) {
    // Classic can dispatch the protobuf as either raw data or the native
    // MsgGameOver conversion. Both represent the authoritative result.
    const model = protocol.GameModel ?? data?.gamemodel;
    const mode = protocol.ModeType ?? data?.label_model;
    const section = protocol.GoupID ?? data?.section;
    const table = protocol.TableID ?? data?.table_id;
    if (model !== 47 || mode && mode !== 175 || section && section !== 2 || table && Number(table) !== tableId) return;
    const legacy = !Array.isArray(data?.game_results);
    const own = values(legacy ? protocol.Players : data?.game_results, 8).find(row =>
      row && seatId(legacy ? row.SeatID : row.seat_id) === selfSeat);
    if (!own) return;
    const result = integer(legacy ? own.Result : own.result ?? 0, null);
    if (result === null) return;
    const beans = integer(legacy ? own.Param1 : own.param1, null);
    ended = true;
    bufferedSeatOrder = undefined;
    surrendering = null;
    clearPrompt();
    skillActions.reset();
    const player = { seat: selfSeat, result, beans, role: integer(legacy ? own.Figure : own.figure, null) };
    const raw = legacy ? null : { ...data, playercnt: 1, game_results: [own] };
    emit('end', { settled: true, player, settlement: { raw, protocol, beans } });
  }
  receive(PROTOCOL.settlement, settle);
  receive(PROTOCOL.settlementPb, settle);

  function setTrustee(desired) {
    if (desired === trustee || !canUseTableActions() || pendingTrustee || pending) return false;
    const request = { desired };
    pendingTrustee = request;
    if (!send(PROTOCOL.trust, { open_trust: request.desired })) {
      if (pendingTrustee === request) pendingTrustee = null;
      return false;
    }
    if (pendingTrustee === request) emit('trustee', { seat: selfSeat, enabled: trustee, pending: true });
    scope.timeout(() => {
      if (pendingTrustee !== request) return;
      pendingTrustee = null;
      if (sameTable()) emit('trustee', { seat: selfSeat, enabled: trustee, pending: false });
    }, TRUSTEE_TIMEOUT);
    return true;
  }

  return {
    isSynchronized: () => !awaitSnapshot,
    canAdvise: () => canDispatch('play') && hasCompleteHand(),
    remainingMs: key => prompt && prompt.key === key && sameTable() ? Math.max(0,prompt.expiresAt - now()) : 0,
    canAutomate(kind, key) {
      return Boolean(key && canDispatch(kind) && prompt.key === key && prompt.expiresAt - now() > 500
        && (kind !== 'play' || hasCompleteHand()));
    },
    canUseTableActions,
    isLandlord,
    canSurrender,
    surrender,
    requestHint,
    setTrustee,
    toggleTrustee: () => setTrustee(!trustee),
    countdown() {
      return countdown && now() < countdown.expiresAt && sameTable() ? countdown : null;
    },
    play(ids, wildRanks = new Map()) {
      if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_CARDS || ids.length !== new Set(ids).size) return false;
      return dispatch('play', 'play', PROTOCOL.play, ({ index }) => {
        if (expectedHandCount !== null && hand.size !== expectedHandCount) return null;
        const selected = ids.map(id => hand.get(id));
        if (selected.some(card => !card) || !(wildRanks instanceof Map)) return null;
        const wildCards = selected.filter(card => card.wildSkill || card.wild);
        if ([...wildRanks.keys()].some(id => !wildCards.some(card => card.id === id))) return null;
        const allWild = wildCards.length === selected.length;
        const assignments = new Map();
        for (const card of wildCards) {
          const rank = wildRanks.get(card.id);
          if (allWild && (rank === undefined || rank === card.baseRank || rank === card.number)) continue;
          if (allWild || !Number.isInteger(rank) || rank < 3 || rank > 15) return null;
          assignments.set(card.id, rank);
        }
        return { opt_index: index, putCards: selected.map(card => putCard(card, assignments.get(card.id))) };
      });
    },
    pass() {
      return dispatch('pass', 'play', PROTOCOL.pass, ({ index, canPass }) => canPass ? { opt_index: index } : null);
    },
    canSwapGeneral: id => canDispatch('general') && prompt.replaceable.has(id),
    preselectGeneral(id) {
      return canDispatch('general') && prompt.candidates.includes(id) && send(PROTOCOL.preselectGeneral, { general_ids: [id] });
    },
    selectGeneral(id) {
      return dispatch('general', 'general', PROTOCOL.selectGeneral, ({ candidates }) => candidates.includes(id) ? { general_ids: [id] } : null);
    },
    bid(value) {
      if (typeof value !== 'boolean') return false;
      return dispatch('bid', 'bid', PROTOCOL.bid, ({ index }) => ({ opt_index: index, grab: value ? 1 : 0 }));
    },
    previewSkill: id => canDispatch('play') && hasCompleteHand() ? skillActions.previewSkill(id) : null,
    activateSkill: id => skillActions.activateSkill(id),
    submitSkillChoice: choice => skillActions.submitSkillChoice(choice),
  };
}
