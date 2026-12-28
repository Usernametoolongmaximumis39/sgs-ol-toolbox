import { gameId } from '../shared/game-id.js';
import { cardId, first, list, number, seatNumber } from './values.js';

// The observation journal also carries login, private deck lists and plugin
// events. Project the public fields explicitly, never forward event.payload.
const empty = new Set(['ClientLeavetableRep', 'MsgGameRoundNtf', 'ClientSitdownRep', 'MsgReconnectGame',
  'MsgReconnectGameHand', 'CsClientReconnectinfoNtf', 'toolbox:gap']);
const seats = data => list(data, 32).map(seatNumber).filter(x => x != null);
const publicZone = n => [2, 3, 6, 7].includes(n);
export function resultRows(players) {
  return list(players, 32).map(x => ({
    seat: seatNumber(first(x, 'SeatID')), result: number(first(x, 'Result'), 0, 255),
    escaped: !!first(x, 'IsEscape'),
  })).filter(x => x.seat != null);
}
export function visibleEvent({ type, at, seq, payload: p = {} }) {
  if (!p || p.isSend) return null;
  const event = { type, at, sourceSeq: seq };
  if (empty.has(type)) return event;
  const seat = seatNumber(p.SeatID);
  switch (type) {
    case 'MsgGamePlayCardNtf': return { ...event, resumed: !!p.IsResume };
    case 'MsgGameTurnNtf': return { ...event, seat, turn: number(p.TurnCnt) };
    case 'GsCGamephaseNtf': return { ...event, seat, phase: number(p.Round) };
    case 'MsgGameOver':
      return { ...event, gameId: gameId(p.GameId), results: resultRows(p.Players) };
    case 'PubGsCMoveCard': {
      const from = number(p.FromZone), to = number(p.ToZone), ids = list(p.CardIDs, 256);
      return { ...event, from, to, source: seatNumber(p.FromID), destination: seatNumber(p.ToID),
        count: number(p.CardCount) ?? ids.length,
        cards: publicZone(from) || publicZone(to) ? ids.map(cardId).filter(Boolean) : [] };
    }
    case 'PubGsCUseCard': return { ...event, seat, card: cardId(p.CardID), spell: number(p.SpellID) };
    case 'PubGsCUseSpell': return { ...event, seat: seat ?? seatNumber(p.SrcSeatID), spell: number(p.SpellID), targets: seats(p.DestSeatIDs) };
    case 'SmsgGamePlayerDead': return { ...event, seat, killer: seatNumber(p.MurSeatID) };
    case 'SmsgGameSetCharacter':
    case 'GsCGuoZhanSetCharacter':
    case 'GsCRoleOptTargetNtf':
    case 'MsgClientOperateInGameNtf':
    case 'GsCUpdateRoleDataExNtf': return { ...event, seat };
    default: return null;
  }
}
export const reconnect = e => /Reconnect/.test(e.type) || e.resumed;
export function advance(recent, e) {
  if (e.type === 'MsgGameTurnNtf') { recent.actor = e.seat; recent.round = e.turn; recent.phase = null; }
  if (e.type === 'GsCGamephaseNtf') { recent.actor = e.seat; recent.phase = e.phase; }
  if (e.type === 'MsgGameOver') { recent.result = e.results; recent.gameId = e.gameId; }
  if (e.type === 'PubGsCMoveCard') {
    for (const [zone, name] of [[2, 'discard'], [3, 'table']]) {
      if (e.from === zone || e.to === zone) {
        const cards = new Set(recent[name]);
        if (e.from === zone && e.count !== e.cards.length) cards.clear();
        for (const id of e.cards) e.to === zone ? cards.add(id) : cards.delete(id);
        recent[name] = [...cards].slice(-128);
      }
    }
  }
}
