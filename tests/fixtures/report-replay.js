import { deflateSync } from 'node:zlib';
import { zipSync } from 'fflate';

const join = (...parts) => Buffer.concat(parts.map(part => Buffer.from(part)));
const int = value => {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value);
  return buffer;
};
function variable(n) {
  let value = BigInt(n);
  const bytes = [];
  while (value > 127n) { bytes.push(Number(value & 127n) | 128); value >>= 7n; }
  return [...bytes, Number(value)];
}
const sized = value => join(variable(value.length), value);
const val = (id, n) => n == null ? [] : join(variable(id * 8), variable(n));
const nested = (id, ...fields) => join(variable(id * 8 + 2), sized(join(...fields)));
export function reportFrame(time, kind, body, compressed = false) {
  const payload = compressed ? deflateSync(Buffer.from(body)) : body;
  return join(int(time), int(1), int(15), int(kind), int(0), int(4110), kind > 100000 ? int(1) : [],
    [Number(compressed), 0], int(payload.length), payload);
}

export function reportFixturePlayers(rawMode = 148) {
  const count = rawMode === 132 ? 4 : rawMode === 160 ? 2 : 3;
  return Array.from({ length: count }, (_, seat) => ({
    userCode: String(41 + seat).padStart(10, '0'), officerLevel: [38, 31, 1, 255][seat], seat,
    figure: count === 3 ? [3, 3, 1][seat] : null,
  }));
}

export function reportFixture({ gameId = '18446744073709551615', rawMode = 148, rawGroup = rawMode === 160 ? 2 : 3,
  players = reportFixturePlayers(rawMode), zip = true, compressed = false, headerGameId = gameId,
  settlement = true, settledPlayers = players, model = rawMode === 132 ? 7 : rawMode === 160 ? 37 : 33,
  extraSeatFields = [], extraBytes = [], initGameIds = [], events, firstSeat = 1, duoSeats = [], names = [] } = {}) {
  const meta = join(val(2, headerGameId), val(3, model), val(4, rawMode), val(5, rawGroup), ...players.map(player =>
    nested(50, val(1, player.seat || null), val(2, player.userCode),
      names[player.seat] ? nested(3, Buffer.from(names[player.seat])) : [], val(6, player.officerLevel), extraSeatFields)));
  const bytes = join(sized('4.11.0'), sized('SanGuoShaServer'), int(0), int(0), int(60), [0, 0, 0, 0],
    int(0), int(0), int(rawMode), int(rawGroup), int(0), [0], int(meta.length), meta,
    ...initGameIds.map(id => reportFrame(0, 107012, val(1, id), compressed)),
    ...(events ?? [firstSeat === null ? [] : reportFrame(0, 108031, val(1, firstSeat), compressed),
      reportFrame(500, 108015, nested(3, val(1, players[0]?.seat), val(2, 1)))]),
    settlement ? reportFrame(60000, 108023, join(val(1, model), ...settledPlayers.map(player =>
      nested(5, val(1, player.seat), val(2, player.figure), val(10, duoSeats.includes(player.seat) ? 1 << 18 : null))),
    val(14, gameId), val(15, rawMode), val(16, rawGroup)), compressed) : [],
    extraBytes);
  return zip ? zipSync({ 'record.sgs': bytes }, { level: 6 }) : bytes;
}
