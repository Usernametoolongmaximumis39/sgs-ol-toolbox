import { Reader, fields, expand, unwrap, MAX_FILE_BYTES, MAX_EVENT_BYTES, MAX_EVENTS, SERVER_TAG } from './replay-file.js';

const rooms = new Map([['132/3', 26], ['148/3', 35], ['149/3', 35], ['160/2', 44]]);
const models = { 26: [7, 14], 35: [33], 44: [37] };
const seatCounts = { 26: 4, 35: 3, 44: 2 };
const commonReasons = ['烧条', '素质差', '挂机', '菜比'];
export const REDRAW_REASON = '刷牌烂';
// Older clients reject the entire table if even one reason is unknown.
export const WARNING_ACCEPT = 'application/json; profile=warning-reasons-v2';
export const RED_REASONS = ['挂机', '烧条', '故意坑队友', '素质差'];
export const LEGACY_WARNING_REASONS = [...RED_REASONS, '武将框黑一片', '选垃圾武将', '菜比'];
export const WARNING_REASONS = [...LEGACY_WARNING_REASONS, REDRAW_REASON];

export function reportMode(rawMode, rawGroup) {
  return Number.isInteger(rawMode) && Number.isInteger(rawGroup) ? rooms.get(`${rawMode}/${rawGroup}`) || 0 : 0;
}

const rankedSeat = seat => Number.isInteger(seat) && seat >= 0 && seat < 4;

export function rankedReportRelation(rank, reporterSeat, targetSeat) {
  if (![rank?.firstSeat, reporterSeat, targetSeat].every(rankedSeat) || reporterSeat === targetSeat) return null;
  // In turn order the first and fourth players are teammates, as are the second and third.
  const firstSide = seat => [0, 3].includes((seat - rank.firstSeat + 4) % 4);
  if (firstSide(reporterSeat) !== firstSide(targetSeat)) return 'opponent';
  if (!Array.isArray(rank.duoSeats) || !rank.duoSeats.every(rankedSeat)) return null;
  return rank.duoSeats.includes(reporterSeat) || rank.duoSeats.includes(targetSeat) ? 'duo' : 'teammate';
}

export function reportReasons(mode, reporterFigure, targetFigure, rankRelation) {
  if (mode === 26 && !['teammate', 'opponent'].includes(rankRelation)) return [];
  if (mode === 26 && rankRelation === 'teammate')
    return ['烧条', '武将框黑一片', '故意坑队友', '素质差', '挂机', '菜比'];
  if (mode === 35 && reporterFigure === 3 && targetFigure === 3)
    return ['烧条', '选垃圾武将', '故意坑队友', REDRAW_REASON, '素质差', '挂机', '菜比'];
  return [26, 35, 44].includes(mode) ? commonReasons.slice() : [];
}

export function validReportGameId(value) {
  return typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) && BigInt(value) <= 0xffffffffffffffffn;
}

function shape(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(value, key));
}

export function validPlayer(player, mode) {
  if (!shape(player, ['userCode', 'officerLevel', 'seat', 'figure'])) return false;
  const { userCode, officerLevel, seat, figure } = player;
  return typeof userCode === 'string' && /^\d{10}$/.test(userCode) && Number(userCode) > 0 && Number(userCode) <= 4000000000
    && Number.isInteger(officerLevel) && (officerLevel >= 1 && officerLevel <= 38 || officerLevel === 255)
    && Number.isInteger(seat) && seat >= 0 && seat < (mode === 26 ? 4 : 8)
    && (figure === null || mode === 35 && (figure === 1 || figure === 3));
}

export function validReport(report) {
  const keys = ['mode', 'rawMode', 'rawGroup', 'reporter', 'target', 'reasons', 'gameId'];
  if (report?.mode === 26) keys.push('rankRelation');
  if (!shape(report, keys)) return false;
  const { mode, rawMode, rawGroup, reporter, target, reasons, rankRelation, gameId } = report;
  const allowed = reportReasons(mode, reporter?.figure, target?.figure, rankRelation);
  return mode === reportMode(rawMode, rawGroup) && mode !== 0 && (gameId === null || validReportGameId(gameId))
    && validPlayer(reporter, mode) && validPlayer(target, mode)
    && reporter.userCode !== target.userCode && reporter.seat !== target.seat
    && !(reporter.figure === 1 && target.figure === 1)
    && Array.isArray(reasons) && reasons.length > 0 && reasons.length <= allowed.length
    && new Set(reasons).size === reasons.length && Array.from(reasons).every(reason => allowed.includes(reason));
}

function validRoster(players, mode) {
  if (!Array.isArray(players) || players.length !== seatCounts[mode]) return false;
  const users = new Set(), seats = new Set();
  for (const player of players) {
    if (!validPlayer(player, mode) || users.has(player.userCode) || seats.has(player.seat)) return false;
    users.add(player.userCode);
    seats.add(player.seat);
  }
  return true;
}

function validFigures(players, mode) {
  return mode !== 35 || players.every(row => row.figure !== null) && players.filter(row => row.figure === 1).length === 1;
}

export function matchesReportReplay(report, replay) {
  if (!validReport(report) || !validReportGameId(replay?.gameId) || !validRoster(replay.players, report.mode)
    || !validFigures(replay.players, report.mode)
    || report.mode === 26 && rankedReportRelation(replay.rank, report.reporter.seat, report.target.seat) !== report.rankRelation
    || report.gameId !== null && report.gameId !== replay.gameId
    || ['mode', 'rawMode', 'rawGroup'].some(key => report[key] !== replay[key])) return false;
  const players = [report.reporter, report.target].map(player => {
    const row = replay.players.find(item => item.userCode === player.userCode);
    if (!row || row.seat !== player.seat || row.officerLevel !== player.officerLevel
      || player.figure !== null && player.figure !== row.figure) return null;
    return row;
  });
  return validReport({ ...report, reporter: players[0], target: players[1] });
}

// Never truncate an oversized UID or choose among conflicting identity fields.
function integer(message, field, fallback) {
  const items = message.get(field);
  if (!items) return fallback;
  if (items.length !== 1 || typeof items[0] !== 'bigint') throw new Error('录像字段冲突');
  return items[0];
}

function rows(message, field, count) {
  const items = message.get(field);
  if (items?.length !== count || items.some(item => !(item instanceof Uint8Array))) throw new Error('录像座位不完整');
  return items.map(fields);
}

function readHeader(data) {
  const version = data.string();
  if (!/^\d+\.\d+\.\d+$/.test(version) || Number(version.replace(/\./g, '')) < 3310 || data.string() !== SERVER_TAG) return null;
  data.take(12);
  for (let i = 0; i < 4; i++) data.take(Number(data.varint()));
  data.take(8);
  const rawMode = data.uint32(), rawGroup = data.uint32(), mode = reportMode(rawMode, rawGroup);
  if (!mode) return null;
  data.take(4);
  data.take(Number(data.varint()));
  const size = data.uint32();
  // Limit the number of protobuf fields we ever materialize from an untrusted file.
  if (size > 65536) return null;
  const header = fields(data.take(size)), model = Number(integer(header, 3));
  if (!models[mode].includes(model) || Number(integer(header, 4)) !== rawMode || Number(integer(header, 5)) !== rawGroup) return null;
  const players = rows(header, 50, seatCounts[mode]).map(row => {
    const seat = Number(integer(row, 1, 0n)), uid = integer(row, 2, 0n), level = integer(row, 6, 0n);
    // ReplayRecordHeadInfo.seat_list contains uid and officeLevel. Do not infer either from a name or a default rank.
    const userCode = uid > 0n && uid <= 4000000000n ? String(uid).padStart(10, '0') : null;
    const officerLevel = level > 0n && level <= 38n || level === 255n ? Number(level) : null;
    return { seat, userCode, officerLevel, figure: null };
  });
  if (!validRoster(players, mode)) return null;
  return { mode, rawMode, rawGroup, model, players, gameId: integer(header, 2, 0n) };
}

// Look for an actual deal or a selected general before settlement. A nonempty
// notification (even one containing a game ID) alone is not gameplay evidence.
function hasGeneral(kind, bytes, players) {
  const seated = seat => players.some(row => row.seat === seat);
  if (kind === 21227) {
    // Legacy SMSG_GAME_SET_CHARACTER: count, param, then seat/u16 general/country.
    if (!bytes[0] || bytes.length !== 2 + bytes[0] * 4) return false;
    for (let i = 2; i < bytes.length; i += 4) {
      if (seated(bytes[i]) && (bytes[i + 1] || bytes[i + 2])) return true;
    }
    return false;
  }
  const body = fields(bytes), deal = kind === 108001;
  if (deal && integer(body, 1) !== 1n) return false;
  const entries = body.get(deal ? 5 : 3) ?? [];
  if (!deal && Number(integer(body, 1, entries.length)) !== entries.length) return false;
  return entries.some(item => {
    if (!(item instanceof Uint8Array)) return false;
    const row = fields(item), general = integer(row, deal ? 1 : 2);
    return general > 0n && general <= 0xffffffffn && (deal || seated(Number(integer(row, 1, 0n))));
  });
}

export function reportFirstSeat(kind, bytes) {
  const seat = kind === 108031 ? Number(integer(fields(bytes), 1, 0n)) : kind === 21272 ? bytes[0] : null;
  return rankedSeat(seat) ? seat : null;
}

export function reportDuoSeat(row) {
  return (integer(row, 10, 0n) & (1n << 18n)) !== 0n;
}

function readSettlement(bytes, header) {
  const { mode, rawMode, rawGroup, model, players } = header;
  const body = fields(bytes), gameId = integer(body, 14);
  if (!gameId || Number(integer(body, 1)) !== model
    || Number(integer(body, 15)) !== rawMode || Number(integer(body, 16)) !== rawGroup) return null;
  const seen = new Set(), duoSeats = [];
  for (const row of rows(body, 5, players.length)) {
    const seat = Number(integer(row, 1, 0n)), player = players.find(item => item.seat === seat);
    if (!player || seen.has(seat)) return null;
    seen.add(seat);
    if (mode === 26 && reportDuoSeat(row)) duoSeats.push(seat);
    if (mode === 35) {
      const figure = Number(integer(row, 2));
      if (![1, 3].includes(figure) || player.figure !== null && player.figure !== figure) return null;
      player.figure = figure;
    }
  }
  if (mode === 26) {
    duoSeats.sort();
    if (header.duoSeats && header.duoSeats.join() !== duoSeats.join()) return null;
    header.duoSeats = duoSeats;
  }
  return validFigures(players, mode) ? gameId : null;
}

export async function readReportReplay(bytes, signal) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > MAX_FILE_BYTES || signal?.aborted) return null;
  try {
    const data = new Reader(await unwrap(bytes));
    if (data.bytes[0] > 24 || data.bytes[data.bytes[0] + 1] !== SERVER_TAG.length) return null;
    const header = readHeader(data);
    if (!header) return null;
    let last = 0, gameId = header.gameId, settlements = 0, hasPlay = false, checkedFrames = 0;
    // Some official records end with a final timestamp, with no following frame.
    for (let count = 0; data.remaining > 4; count++) {
      if (count >= MAX_EVENTS || signal?.aborted) return null;
      if (count && count % 512 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      const time = data.uint32(), direction = data.uint32();
      data.take(4);
      const kind = data.uint32();
      data.take(4);
      if (time < last || data.uint32() < 3310) return null;
      last = time;
      const protobuf = kind > 100000 ? data.uint32() : 0;
      const compressed = data.uint16() > 0, size = data.uint32();
      if (size > MAX_EVENT_BYTES) return null;
      const payload = data.take(size);
      if (direction !== 1) continue;
      const opening = !hasPlay && (kind === 108001 || kind === 108015 || kind === 21227);
      const first = header.mode === 26 && (kind === 108031 || kind === 21272);
      if (!opening && !first && kind !== 107012 && kind !== 108023) continue;
      // Bound decompression and protobuf allocations across all inspected frames.
      if (++checkedFrames > 64 || size > 65536 || kind > 100000 && protobuf !== 1) return null;
      const decoded = compressed ? await expand(payload, 'deflate', 65536) : payload;
      if (first) {
        const seat = reportFirstSeat(kind, decoded);
        if (seat === null || header.firstSeat !== undefined && header.firstSeat !== seat) return null;
        header.firstSeat = seat;
        continue;
      }
      if (opening) {
        hasPlay = hasGeneral(kind, decoded, header.players);
        continue;
      }
      if (kind === 108023 && (!hasPlay || ++settlements > 8)) return null;
      const id = kind === 107012 ? integer(fields(decoded), 1, 0n) : readSettlement(decoded, header);
      if (id === null || id && gameId && gameId !== id) return null;
      if (id) gameId = id;
    }
    if (!settlements || signal?.aborted || data.remaining !== 0 && data.remaining !== 4) return null;
    const { mode, rawMode, rawGroup, players } = header;
    if (mode === 26 && !rankedSeat(header.firstSeat)) return null;
    const rank = mode === 26 ? { firstSeat: header.firstSeat, duoSeats: header.duoSeats } : undefined;
    return { mode, rawMode, rawGroup, gameId: String(gameId), players, ...(rank && { rank }) };
  } catch { return null; }
}
