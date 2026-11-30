import { nativeSeat, nativeSeatId } from './seat.js';
import { findNativeListenerOwner } from '../shared/native-manager.js';
import { isPokerReplayActive } from '../shared/poker-replay-mode.js';
import { read } from '../shared/safe-read.js';

const KEYS = new Set(['teammateDeath', 'killEnemy', 'killTeammate', 'selfDeath', 'victory']);
const IDENTITY = new Set([1, 2, 3, 4, 5, 7, 136, 141, 142, 156, 173, 837]);
const COUNTRY_WAR = new Set([28, 82, 85, 90, 95, 101, 104, 107, 112, 130]);
const LANDLORD = new Set([117, 118, 119, 131, 148, 149, 154, 161, 162, 167]);
const WARM_COOL = new Set([10, 27, 45, 61, 71, 72, 75, 80, 97, 108]);
const SAME_FIGURE = new Set([33, 132, 133, 300, 301]);
const WILD_COUNTRY = 106;
const validSeat = value => Number.isInteger(value) && value >= 0 && value < 255;
const validMode = value => Number.isInteger(value) && value > 0;
const accountId = value => ['string', 'number'].includes(typeof value) && /^\d{1,16}$/.test(String(value)) && Number(value) > 0 ? String(value) : null;
const occupiedPlayer = seat => read(() => (seat.PlayerInfo ?? seat.playerInfo).ClientId)
  ?? read(() => (seat.PlayerInfo ?? seat.playerInfo).clientId);
const validCountry = country => Number.isInteger(country) && country > 0 && country !== WILD_COUNTRY;
const flagged = value => value === true || value === 1;
const BATTLE_OWNER_EVENTS = ['SmsgGamePlayerDead', 'MsgGameOver', 'MsgGameTurnNtf'];
export const battleAudioKey = key => KEYS.has(key);

function publicRelation(mode, self, victim, figure, seats) {
  if (COUNTRY_WAR.has(mode)) {
    const own = read(() => self.FaceUpCountry), target = read(() => victim.FaceUpCountry);
    if (!validCountry(own) || !validCountry(target)) return;
    if (own === target) return 'teammate';
    const active = seats.filter(seat => seat === victim || read(() => seat.IsDead) === false);
    const countries = active.map(seat => read(() => seat.FaceUpCountry));
    if (countries.includes(own) && countries.includes(target) && countries.every(validCountry) && new Set(countries).size === 2) return 'enemy';
    return;
  }
  // The server's death packet reveals Figure. Ignore any display-side guess.
  const mine = read(() => self.Figure), theirs = figure;
  if (IDENTITY.has(mode) && [1, 2, 3].includes(mine) && [1, 2, 3].includes(theirs)) {
    return (mine === 3) === (theirs === 3) ? 'teammate' : 'enemy';
  }
  if (LANDLORD.has(mode)) {
    // Landlord and farmer are displayed for every seat after bidding. Some
    // encoded death notifications omit their Figure field once it is public.
    const publicFigure = [1, 3].includes(theirs) ? theirs : read(() => victim.Figure);
    if ([1, 3].includes(mine) && [1, 3].includes(publicFigure)) return mine === publicFigure ? 'teammate' : 'enemy';
  }
  if (WARM_COOL.has(mode) && [1, 2, 3, 4].includes(mine) && [1, 2, 3, 4].includes(theirs)) {
    return (mine <= 2) === (theirs <= 2) ? 'teammate' : 'enemy';
  }
  if (SAME_FIGURE.has(mode) && [1, 2, 3, 4].includes(mine) && [1, 2, 3, 4].includes(theirs)) {
    return mine === theirs ? 'teammate' : 'enemy';
  }
}

function isBattleOwner(owner) {
  return read(() => owner.IsGameManager) === true && typeof read(() => owner.GetSeat) === 'function';
}

function activePlayer(game, window, finishing) {
  const scene = game.getScene?.();
  if (!scene || game.isReplay?.(scene) || isPokerReplayActive(window.document)) return;
  const context = game.getClass?.('GameContext');
  if (read(() => context.IsViewerOrReplay()) === true) return;
  const sceneOwner = read(() => scene.gameManager);
  const owner = isBattleOwner(sceneOwner) ? sceneOwner
    : findNativeListenerOwner(read(() => game.getServerProxy()), BATTLE_OWNER_EVENTS, isBattleOwner);
  const provedTransition = finishing?.owner && owner === finishing.owner
    && (finishing.settlement ? read(() => owner.IsGameOver) === true : read(() => owner.GetSeat(finishing.victim).IsDead) === true);
  if (game.isInGame?.() !== true && !isBattleOwner(sceneOwner) && !provedTransition) return;
  const ui = game.getSelfSeatUI?.();
  const ownModel = read(() => owner.SelfSeat);
  const self = ownModel ?? nativeSeat(ui);
  const index = ownModel ? nativeSeatId({ Seat: ownModel }) : nativeSeatId(ui);
  // The normal self-seat UI holds a seat model. IsSelf is on that model;
  // a similarly named getter on some dialog/avatar classes is unrelated.
  const modelOwnsSeat = read(() => self.IsSelf), uiOwnsSeat = read(() => ui.IsSelf);
  if (!validSeat(index) || modelOwnsSeat === false || (!ownModel && uiOwnsSeat === false)
    || modelOwnsSeat !== true && uiOwnsSeat !== true) return;
  const account = accountId(read(() => game.getLoginAccount()?.id))
    ?? accountId(read(() => game.getSelf()?.ClientId) ?? read(() => game.getSelf()?.clientId));
  if (!account || accountId(occupiedPlayer(self)) !== account) return;
  return { scene, context, self, index, owner };
}

export function attachBattleAudio({ window, game, journal, scope, cueEnabled, play }) {
  let session, frame, roomMode, ended = false, cold = false, awaitingTurn = false;
  const deaths = new Set();
  scope.add(journal.subscribe(({ type, payload, sessionId }) => {
    if (sessionId !== session) {
      session = sessionId; frame = null; ended = cold = awaitingTurn = false; deaths.clear();
    }
    if (type === 'MsgGamePlayCardNtf') cold = flagged(payload?.IsResume);
    if (type === 'ClientSitdownRep' && payload?.Result === 1) {
      roomMode = validMode(payload.RealModel) ? payload.RealModel : undefined;
      frame = null; ended = awaitingTurn = true;
    } else if (type === 'CsClientReconnectinfoNtf') {
      roomMode = validMode(payload?.TypeID) ? payload.TypeID : undefined;
      frame = null; ended = awaitingTurn = false; cold = true;
    } else if (type === 'ClientLeavetableRep' || type === 'ClientLoginRep') {
      roomMode = undefined; frame = null; ended = true; awaitingTurn = false;
    }
    if (type === 'MsgReconnectGame' || type === 'toolbox:gap') cold = true;
    if (type === 'MsgGameTurnNtf') {
      cold = flagged(payload?.IsResume);
      if (!cold && (!ended || awaitingTurn) && (awaitingTurn || cueEnabled()) &&
          Number.isInteger(payload?.TurnCnt) && payload.TurnCnt >= 1) {
        const player = activePlayer(game, window);
        if (player && read(() => player.owner.IsGameOver) !== true) {
          // Live turns and the native deck list are separate dispatches.
          if (awaitingTurn) { ended = awaitingTurn = false; deaths.clear(); }
          if (!frame || frame.scene === player.scene || (frame.owner && frame.owner === player.owner)) frame = player;
        }
      }
    }
    if (cold || ended || !['SmsgGamePlayerDead', 'MsgGameOver'].includes(type)) return;
    if (!cueEnabled()) return;
    const finishing = frame?.owner && (type === 'MsgGameOver' ? { owner: frame.owner, settlement: true }
      : payload?.SeatID === frame.index ? { owner: frame.owner, victim: frame.index } : null);
    const player = activePlayer(game, window, finishing);
    if (!player || (frame && frame.scene !== player.scene && (!frame.owner || frame.owner !== player.owner))) return;
    frame = player;
    if (type === 'MsgGameOver') {
      if (flagged(payload?.IsResume)) return;
      const rows = Array.isArray(payload?.Players) ? payload.Players.filter(row => row?.SeatID === player.index) : [];
      if (rows.length !== 1 || !Number.isInteger(rows[0].Result)) return;
      ended = true;
      if (rows[0].Result === 0 && !flagged(rows[0].IsEscape)) play('victory');
      return;
    }
    const { SeatID: victimId, MurSeatID: killer, Figure: figure, IsReset: resting } = payload ?? {};
    if (flagged(resting) || !validSeat(victimId) || deaths.has(victimId)) return;
    const roster = game.getSeatUIs?.() ?? [];
    const victim = victimId === player.index ? player.self
      : read(() => player.owner.GetSeat(victimId)) ?? nativeSeat(roster.find(ui => nativeSeatId(ui) === victimId));
    if (read(() => victim.IsDead) !== true) return;
    deaths.add(victimId);
    if (victimId === player.index) { play('selfDeath'); return; }
    const mode = [read(() => player.context.GetModeType()), read(() => player.scene.ModeID), read(() => player.scene.modeId), roomMode].find(validMode);
    const nativeRoster = read(() => player.owner.Seats);
    const seats = Array.isArray(nativeRoster) ? nativeRoster : roster.map(nativeSeat);
    const relation = publicRelation(mode, player.self, victim, figure, seats.filter(seat => seat && read(() => seat.IsFull) !== false));
    if (relation === 'teammate') play(killer === player.index ? 'killTeammate' : 'teammateDeath');
    else if (relation === 'enemy' && killer === player.index) play('killEnemy');
  }));
}
