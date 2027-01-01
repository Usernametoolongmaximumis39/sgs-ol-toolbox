import { cardFieldNames, cardPacketWrappers } from '../../shared/card-packet-fields.js';
import { field, flag, seat } from '../../shared/stats/recorder-events.js';

const off = v => v === false || v === 0 || v === '0';
const negative = ['IsHide', 'isHide', 'is_hide', 'IsHidden', 'isHidden', 'is_hidden', 'Hidden', 'hidden'];
const positive = ['IsVisible', 'isVisible', 'is_visible', 'visible', '_visible', 'IsShow', 'isShow', 'is_show'];
const viewer = ['IsViewer', 'isViewer', 'is_viewer', 'IsReplay', 'isReplay', 'is_replay'];
const resume = ['IsResume', 'isResume', 'is_resume', 'isReconnecting', 'IsReconnecting'];
const sent = ['isSend', 'IsSend', 'is_send'];
const any = (v, keys) => keys.some(k => v[k] != null && !off(v[k]));
const hidden = v => any(v, negative) || positive.some(k => v[k] != null && !flag(v[k])) ||
  v.destroyed || v.alpha === 0 || v.displayedInStage === false || v.renderVisible === false;
const unavailable = v => hidden(v) || any(v, viewer) || any(v, resume) || any(v, sent);
const concealed = v => any(v, ['IsHideGeneral', 'isHideGeneral', 'GeneralHidden', 'generalHidden', 'IsNameless']) ||
  [v.IsGeneralShow, v.isGeneralShow].some(x => x != null && !flag(x));
const fail = () => { throw Error('ambiguous study event'); };

// Check every named envelope before reading any identity. Do not enumerate
// native objects, follow arbitrary payload keys or inspect chat/hand_cards.
export function layers(packet) {
  const parts = new Set([packet]);
  for (const part of parts) {
    if (!part || typeof part !== 'object' || parts.size > 12) fail();
    for (const key of cardPacketWrappers) {
      const child = part[key];
      if (child && typeof child === 'object') parts.add(child);
    }
  }
  return [...parts];
}

export function masked(v) {
  return v != null && typeof v === 'object' && layers(v).some(unavailable);
}

export function concealedHero(v) {
  return v != null && typeof v === 'object' && layers(v).some(x => unavailable(x) || concealed(x));
}

const aliases = {
  CastSeatID: ['CastSeatID', 'castSeatId'], ItemID: ['ItemID', 'itemId'],
  error_id: ['error_id', 'errCode', 'errorId', 'ErrorID'], HP: ['HP', 'Hp', 'hp'],
  TypeID: ['TypeID', 'TypeId', 'typeID', 'typeId'], Result: ['Result', 'result'],
  Players: ['Players', 'players'], IsReset: ['IsReset', 'isReset'],
  isMaxHp: ['isMaxHp', 'IsMaxHp'], CharacterID: ['CharacterID', 'CharacterId', 'characterId'],
};

function targets(value) {
  if (!Array.isArray(value) && !(ArrayBuffer.isView(value) && Number.isInteger(value.BYTES_PER_ELEMENT) &&
      !(value instanceof Float32Array || value instanceof Float64Array))) fail();
  if (value.length > 8 || masked(value)) fail();
  const copy = Array.from({ length: value.length }, (_, i) => value[i]);
  if (!copy.every(seat)) fail();
  return copy;
}

function read(parts, name, keys = aliases[name] || cardFieldNames[name] || [name]) {
  let result;
  for (const part of parts) for (const key of keys) {
    const raw = part[key];
    if (raw == null) continue;
    const value = name === 'DestSeatIDs' ? targets(raw) : raw;
    if (result !== undefined && result !== value &&
        !(name === 'DestSeatIDs' && value.length === result.length && value.every((n, i) => n === result[i]))) fail();
    result = value;
  }
  return result;
}

function fields(parts, names) {
  const out = {};
  for (const key of names) {
    const value = read(parts, key);
    if (value != null) out[key] = value;
  }
  return out;
}

const schema = {
  MsgGameTurnNtf: ['SeatID', 'TurnCnt'],
  GsCGamephaseNtf: ['SeatID', 'Round'],
  PubGsCUseCard: ['SeatID', 'CardID', 'SpellID', 'useType', 'DestSeatIDs'],
  PubGsCUseSpell: ['SeatID', 'SrcSeatID', 'SpellID', 'EffectIndex', 'DestSeatIDs'],
  GsCUpdateHpNtf: ['SeatID', 'isMaxHp', 'HP'],
  SmsgGamePlayerDead: ['SeatID', 'MurSeatID', 'IsReset'],
  MsgNtfUseCardType: ['CastSeatID', 'SpellID', 'useType'],
  ClientTrainingRep: ['Result'],
  ClientSitdownRep: ['Result', 'TypeID', 'GroupID', 'SeatID'],
  MsgGameOver: ['Players', 'ModeType', 'GoupID', 'GroupID', 'GameModel', 'IsPveRoguelike'],
};

function roster(parts, hide, latest) {
  const infos = read(parts, 'Infos');
  if (!Array.isArray(infos) || infos.length > 8 || !infos.length) fail();
  if (!latest && field(parts[0], 'Infos') !== infos) fail();
  const covered = hide || masked(infos) || parts.some(concealed);
  return { IsHide: covered, Infos: infos.map(item => {
    const row = layers(item);
    const SeatID = read(row, 'SeatID');
    if (!latest && item.SeatID !== SeatID) fail();
    if (covered || row.some(v => unavailable(v) || concealed(v))) return { SeatID, IsHide: true };
    // The shared projector checks the visible seat before accessing this getter.
    return { SeatID, get CharacterID() {
      const id = read(row, 'CharacterID');
      if (!latest && item.CharacterID !== id) fail();
      return id;
    } };
  }) };
}

const moveKeys = ['CardIDs', 'CardIds', 'cardIDs', 'cardIds', 'card_ids'];
const moveFields = ['FromZone', 'ToZone', 'FromID', 'ToID', 'CardCount', 'MoveType'];
const visibleZone = zone => [2, 3, 6, 7].includes(zone);
const validId = n => Number.isInteger(n) && n > 0 && n <= 2147483647;
const numbers = ['CardID', 'CardId', 'cardId', 'cardID', 'Id', 'ID', 'id'];

export function faceId(item) {
  if (validId(item)) return item;
  if (!item || typeof item !== 'object' || masked(item)) return;
  let direct;
  for (const key of ['Card', 'card']) {
    const card = item[key];
    if (card == null) continue;
    if (masked(card)) return;
    const n = typeof card === 'object' ? read([card], 'CardID', numbers) : card;
    if (!validId(n) || (direct != null && direct !== n)) return;
    direct = n;
  }
  const n = read([item], 'CardID', numbers) ?? direct;
  if (validId(n) && (direct == null || direct === n)) return n;
}

// The existing training validator is still the last gate. A count inferred
// from a list must never turn into permission to read its contents.
function move(parts, hide, latest, board) {
  const out = { IsHide: hide };
  let conflict = false;
  for (const key of moveFields) {
    for (const part of parts) for (const field of cardFieldNames[key]) {
      const n = part[field];
      if (n == null) continue;
      if (out[key] != null && out[key] !== n) conflict = true;
      out[key] ??= n;
    }
  }
  if (out.CardCount == null) {
    for (const part of parts) for (const key of moveKeys) {
      const list = Object.getOwnPropertyDescriptor(part, key)?.value;
      if (Array.isArray(list)) { out.CardCount = list.length; return out; }
    }
    return out;
  }
  if (hide || conflict || !visibleZone(out.ToZone) || !Number.isInteger(out.FromZone) ||
      !Number.isInteger(out.CardCount) || out.CardCount < 1 || out.CardCount > 34 ||
      (out.MoveType != null && (!Number.isInteger(out.MoveType) || out.MoveType < 0 ||
        out.MoveType > 65535 || out.MoveType === 21))) return out;
  // Never expand older permissions to additional wrappers or source zones.
  if (!board || (!latest && !visibleZone(out.FromZone))) return out;
  try {
    // Preserve the AI-2 shape gate *before* flattening the packet. Otherwise
    // a list from a newly supported wrapper would look like a direct list.
    const p = parts[0];
    if (!latest && ['FromZone','ToZone','CardCount'].some(k => field(p, k) !== out[k])) return out;
    const allowed = latest ? null : new Set([p,p.Protocol,p.ProtoObj,p.protoObj,
      p.data?.ProtoObj,p.data?.protoObj,p.Protocol?.Data?.ProtoObj]);
    let ids;
    for (const part of parts) for (const key of moveKeys) {
      if (allowed && !allowed.has(part)) {
        if (key in part) return out;
        continue;
      }
      const list = part[key];
      if (list == null) continue;
      if (!Array.isArray(list) || list.length !== out.CardCount || masked(list)) return out;
      const next = [];
      for (const item of list) {
        const n = faceId(item);
        if (!n || next.includes(n) || (ids && ids[next.length] !== n)) return out;
        next.push(n);
      }
      ids = next;
    }
    if (ids) out.CardIDs = ids;
  } catch { /* A concealed or inconsistent face leaves only the count. */ }
  return out;
}

// The shared draft projector checks room, self seat and offer type before
// touching a candidate list. Keep the getters lazy and never iterate a map.
function draft(type, packet, parts, board) {
  const out = fields(parts, ['SeatID', 'Type']);
  if (!board) return out;
  if (out.SeatID !== field(packet, 'SeatID') || out.Type !== field(packet, 'Type')) return {};
  const allowed = list => Array.isArray(list) && !masked(list) ? list : undefined;
  if (type === 'MsgGameDealCharacter')
    return { ...out, get Datas() { return allowed(field(packet, 'Datas')); } };
  return { ...out, randomHt: { get(me) {
    const map = field(packet, 'randomHt');
    if (!map || masked(map)) return;
    const own = map.get?.(me);
    if (!own || masked(own)) return;
    const owner = read(layers(own), 'SeatID');
    if (owner != null && owner !== me) return;
    return { SeatID: me, get Datas() { return allowed(own.Datas); } };
  } } };
}

// Called synchronously inside the permit-bound observer. No packet or getter
// escapes the native projection. Hidden internal notifications have no action.
export function projectPacket(type, packet, latest, board = true) {
  const parts = layers(packet);
  const has = keys => parts.some(p => any(p, keys));
  if (has(viewer) || has(resume)) fail();
  if (has(sent)) return null;
  const hide = parts.some(hidden);
  if (type === 'SmsgGameSetCharacter') return roster(parts, hide, latest);
  if (type === 'PubGsCMoveCard') return move(parts, hide, latest, board);
  if (hide) return null;
  if (type === 'MsgGamePlayCardNtf') return packet;
  if (type === 'decodeRogueLikeItemEffectNtf') {
    const output = fields(parts, ['ItemID', 'error_id']);
    const params = read(parts, 'ItemParams', ['ItemParams', 'param']);
    if (!Array.isArray(params) || params.length !== 1 || masked(params) || !seat(params[0])) return null;
    return { ...output, SeatID: params[0] };
  }
  if (type === 'MsgGameDealCharacter' || type === 'MsgGameDealCharacterPaiwei') {
    return draft(type, packet, parts, board);
  }
  const keys = schema[type];
  if (!keys) return packet;
  const out = fields(parts, keys);
  if (!latest && type !== 'MsgGameOver') for (const key of keys) {
    const old = field(packet, key);
    if (key === 'DestSeatIDs' && Array.isArray(old)) continue;
    if (out[key] !== old) fail();
  }
  if (type === 'PubGsCUseSpell' && out.SeatID != null && out.SrcSeatID != null && out.SeatID !== out.SrcSeatID) fail();
  if (type === 'MsgGameOver') {
    if (out.GoupID != null && out.GroupID != null && out.GoupID !== out.GroupID) fail();
    out.GoupID ??= out.GroupID;
  }
  return out;
}
