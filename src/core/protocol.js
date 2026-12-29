import { gameId } from '../shared/game-id.js';
import { cardFieldNames, cardPacketWrappers } from '../shared/card-packet-fields.js';

// Only these public packet fields may cross into the observation journal.
// Never enumerate a native packet, its prototypes, a login model or a buffer.
const observationFieldNames = {
  Datas: [...cardFieldNames.Datas, 'data'], error_id: [...cardFieldNames.error_id, 'errCode'],
  CastSeatID: ['CastSeatID', 'castSeatId'], ItemID: ['ItemID', 'itemId'], ItemParams: ['ItemParams', 'param'],
  Figure: ['Figure', 'figure'], IsReset: ['IsReset', 'isReset'], Players: ['Players', 'players'],
  RealModel: ['RealModel', 'realModel'], TypeID: ['TypeID', 'TypeId', 'typeID', 'typeId'], Result: ['Result', 'result'],
};
const schemas = {
  MsgGamePlayCardNtf: ['CardList', 'IsResume', 'SeatID'],
  PubGsCMoveCard: ['FromID', 'FromZone', 'FromPosition', 'FromZoneParam', 'ToID', 'ToZone', 'ToPosition', 'ToZoneParam', 'MoveType', 'CardIDs', 'CardCount', 'SpellID', 'SrcSeatID'],
  PubGsCUseCard: ['SeatID', 'CardID', 'CardIDs', 'SpellID', 'useType'],
  MsgNtfUseCardType: ['CastSeatID', 'SpellID', 'useType'],
  decodeRogueLikeItemEffectNtf: ['ItemID', 'ItemParams', 'error_id'],
  PubGsCUseSpell: ['SeatID', 'SrcSeatID', 'SpellID', 'CardIDs', 'CardCount', 'EffectIndex', 'DestSeatIDs'],
  MsgGameTurnNtf: ['SeatID', 'TurnCnt', 'IsResume'], GsCGamephaseNtf: ['SeatID', 'Round'], MsgGameRoundNtf: ['isPassed'],
  MsgReconnectGame: [], MsgReconnectGameHand: ['SeatIndex', 'CardIDs', 'Count'],
  decodeClientGetCardInfoResp: ['SeatID', 'CardIDs', 'error_id'],
  decodeGameDealPileTopCardList: ['list_card_id', 'IsResume'],
  ClientHappyGetFriendHandcardRep: ['SeatID', 'CardIDs', 'error_id'],
  SmsgGameSetCharacter: ['Infos'], GsCGuoZhanSetCharacter: ['SeatID', 'GeneralData'],
  GsCRoleOptTargetNtf: ['SpellID', 'SeatID', 'SrcSeatID', 'TargetSeatID', 'Type', 'Param', 'Params'],
  CGsRoleSpellOptRep: ['SpellID', 'SeatID', 'Type', 'Datas'], SmsgGamePlayerDead: ['SeatID', 'MurSeatID', 'Figure', 'IsReset'],
  GsCUpdateRoleDataExNtf: ['SeatID', 'IsSpell', 'DataID', 'Datas'],
  MsgClientOperateInGameNtf: ['SeatID', 'Type', 'MsgID', 'MData'],
  MsgGameOver: ['Players', 'IsResume'], ClientLeavetableRep: [], ClientLoginRep: ['userID'],
  ClientRoleGeneralStarRep: ['SeatIndex', 'Star'],
  ClientSitdownRep: ['Result', 'RealModel'], CsClientReconnectinfoNtf: ['TypeID'],
};
const lists = new Set(['CardList', 'CardIDs', 'DestSeatIDs', 'list_card_id', 'Infos', 'GeneralData', 'Params', 'Datas', 'ItemParams', 'MData', 'Players']);
const shortLists = new Set(['Infos', 'GeneralData', 'DestSeatIDs', 'Players']);
// Resolve aliases and list handling once. Field order also determines the
// journal's duplicate signature. No native values are shared across packets.
for (const [type, fields] of Object.entries(schemas)) {
  if (fields.length) schemas[type] = [...fields, 'isSend'].map(key => ({
    key, names: observationFieldNames[key] || cardFieldNames[key] || [key], list: lists.has(key),
  }));
}
export const isObservedMessage = type => typeof type === 'string' && Object.hasOwn(schemas, type);
const get = (object, key) => { try { return object?.[key]; } catch { return undefined; } };
const scalar = value => typeof value === 'string' ? value.slice(0, 256)
  : value === null || typeof value === 'number' || typeof value === 'boolean' ? value : undefined;
const loginUserId = packet => get(packet, 'userID') ?? get(packet, 'UserID') ?? get(packet, 'userId');
function smallList(value, key) {
  const length = get(value, 'length'), cap = shortLists.has(key) ? 32 : 2048;
  if (!Number.isInteger(length) || length < 0 || length > cap) throw new Error(`${key} 长度超限或无效`);
  const result = [];
  for (let i = 0; i < length; i++) {
    const item = get(value, i);
    if (item && typeof item === 'object') {
      const fields = key === 'Infos' ? ['SeatID', 'CharacterID'] : key === 'GeneralData' ? ['index', 'cardID']
        : key === 'Players' ? ['SeatID', 'Result', 'IsEscape'] : ['CardId', 'CardID', 'cardId', 'cardID', 'id'];
      const record = {};
      for (const field of fields) { const val = scalar(get(item, field)); if (val !== undefined) record[field] = val; }
      result.push(record);
    } else result.push(scalar(item));
  }
  return result;
}
export function projectMessage(type, payload) {
  if (!isObservedMessage(type)) return null;
  if (type === 'ClientRoleGeneralStarRep') {
    // Both native decoders populate these two scalars on the decoded reply.
    // Do not touch Data (its getter can allocate/serialize) or the wire buffer.
    const reply = get(payload, 'Protocol') ?? payload;
    const seat = get(reply, 'SeatIndex'), star = get(reply, 'Star');
    return { ...(Number.isInteger(seat) && seat >= 0 && seat < 255 && { SeatIndex: seat }),
      ...(Number.isInteger(star) && star >= 0 && star <= 5 && { Star: star }),
      ...((get(reply, 'isSend') || get(payload, 'isSend')) && { isSend: true }) };
  }
  if (type === 'ClientLoginRep') {
    // The native dispatcher wraps the reply in an object with a Protocol getter.
    const userID = scalar(loginUserId(payload) ?? loginUserId(get(payload, 'Protocol')));
    return userID === undefined ? {} : { userID };
  }
  const fields = schemas[type];
  if (!fields.length) return {};
  const result = {}, sources = [], queue = [payload];
  // At most twelve wrapper objects, never their arbitrary nested properties.
  for (let i = 0; i < queue.length && i < 12; i++) {
    const source = queue[i];
    if (!source || typeof source !== 'object' || sources.includes(source)) continue;
    sources.push(source);
    for (const key of cardPacketWrappers) { const value = get(source, key); if (value && typeof value === 'object' && queue.length < 12) queue.push(value); }
  }
  for (const { key, names, list } of fields) {
    let empty;
    outer: for (const source of sources) for (const name of names) {
      const value = get(source, name);
      if (value === undefined || value === null) continue;
      // `data` also names a protocol wrapper, not necessarily the PB integer list.
      if (key === 'Datas' && name === 'data' && !Array.isArray(value) && !ArrayBuffer.isView(value)) continue;
      // Other journal consumers still need the settlement signal with no roster.
      if (key === 'Players' && (!Array.isArray(value) || get(value, 'length') > 32)) continue;
      const projected = list ? smallList(value, key) : scalar(value);
      if (projected === undefined) continue;
      if (Array.isArray(projected) && !projected.length) { empty = projected; continue; }
      result[key] = projected; break outer;
    }
    if (empty && !(key in result)) result[key] = empty;
  }
  // The development recorder may learn the game number only at settlement.
  // Keep other versions and login packets on their existing field lists.
  if (typeof __SGS_TOOLBOX_DEVELOPMENT__ !== 'undefined' && __SGS_TOOLBOX_DEVELOPMENT__ && type === 'MsgGameOver') {
    for (const source of sources) {
      const id = get(source, 'GameId') ?? get(source, 'game_id') ?? get(source, 'GameID');
      const value = gameId(id && typeof id === 'object' ? { high: get(id, 'high'), low: get(id, 'low') } : id);
      if (value) { result.GameId = value; break; }
    }
  }
  if (type === 'SmsgGamePlayerDead') {
    const pb = sources.map(source => get(source, 'ProtoObj')).find(value => value && typeof value === 'object');
    if (pb) {
      const decoded = sources.find(source => get(source, 'ClassName') === type
        && (get(source, 'ProtoObj') === pb || get(get(source, 'Data'), 'ProtoObj') === pb));
      // The native decoded death wrapper maps omitted seat scalars to 0.
      // The game uses those seats for the death and kill record. It uses an
      // invalid seat to omit the attacker, so preserve proved decoded zero.
      for (const [field, wire] of [['SeatID', 'src_seat_id'], ['MurSeatID', 'mur_seat_id']]) {
        if (!Object.hasOwn(pb, wire) && (result[field] !== 0 || get(decoded, field) !== 0)) delete result[field];
      }
    }
  }
  return result;
}
