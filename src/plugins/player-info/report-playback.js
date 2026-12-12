import { read } from '../../shared/safe-read.js';
import { findNativeListenerOwner } from '../../shared/native-manager.js';
import { publicUserCode } from '../../shared/public-sync-account.js';
import { Reader, MAX_EVENTS, MAX_FILE_BYTES, SERVER_TAG, fields, messages, number } from '../../shared/replay-file.js';
import { readReportReplay, reportDuoSeat, reportFirstSeat, reportMode, validReportGameId } from '../../shared/report-replay.js';

export function playbackSource(ctx) {
  const playing = value => value?.IsReplaying === true && value.FileHead && value.Data?.Data;
  let manager = ctx.native?.manager?.('GameReplayManager', 'REPLAY_EVENT', playing);
  if (!manager) {
    // Classic's window, login and replay managers share a live manager list.
    // Limit this lookup to known owners instead of enumerating the dispatcher.
    const owner = findNativeListenerOwner(read(() => ctx.game.getDispatcher()),
      ['OPEN_WINDOW', 'HIDE_WINDOW', 'STAGE_VISIBILITY', 'SWITCH_SCENE'],
      caller => Array.isArray(caller?.constructor?.managerList));
    manager = owner?.constructor.managerList.find(playing);
  }
  if (!manager || !playing(manager)) return null;
  const head = manager.FileHead, data = manager.Data.Data;
  const key = [head.Tag, head.StartTime, head.EndTime, data.length, manager.CurGameID, manager.replayPos].join('/');
  // Byte.buffer can allocate a copy. Use the backing store only as an
  // identity marker, and read the actual payload via the public getter.
  const storage = data._u8d_ ?? Object.getOwnPropertyDescriptor(data, 'buffer')?.value;
  return { manager, head, data, key, storage };
}

export function samePlayback(a, b) {
  return !!a && !!b && a.key === b.key && a.manager === b.manager && a.head === b.head &&
    a.data === b.data && a.storage === b.storage;
}

// A local single-view recording may contain private chat. Read only the
// first turn, settlement and native roster, then request the official record by game ID.
// Never return this file's bytes to the uploader.
function localPlayback({ manager, head }, bytes) {
  const start = manager.replayPos, end = head.GameResultPosition;
  if (head.Completed !== true || !Number.isSafeInteger(start) || start <= 0 ||
    !Number.isSafeInteger(end) || end <= start || end > bytes.length) return null;
  const data = new Reader(bytes.subarray(start, end));
  let firstSeat, turnFrames = 0;
  for (let i = 0; i < MAX_EVENTS && data.remaining; i++) {
    data.take(4);
    const direction = data.uint32(), kind = data.uint32();
    data.take(4);
    if (data.uint32() <= 3440) return null; // Earlier local rosters lack officer levels.
    const protobuf = data.uint32();
    if (kind > 100000) data.take(8); // Local records retain the protobuf sequence.
    const packet = data.take(data.uint32());
    if (direction !== 1) continue;
    if (kind === 108031 || kind === 21272) {
      if (++turnFrames > 64 || packet.length > 65536 || kind === 108031 && protobuf !== 1) return null;
      const seat = reportFirstSeat(kind, packet);
      // Non-ranked tables can have seats outside the ranked range.
      firstSeat = firstSeat === undefined || firstSeat === seat ? seat : null;
      continue;
    }
    if (kind !== 108023) continue;
    if (data.remaining || protobuf !== 1 || packet.length > 65536) return null;
    const body = fields(packet), gameId = body.get(14);
    const rawMode = number(body, 15), rawGroup = number(body, 16), mode = reportMode(rawMode, rawGroup);
    if (!mode || gameId?.length !== 1 || typeof gameId[0] !== 'bigint' || !validReportGameId(String(gameId[0]))) return null;
    const rows = messages(body, 5);
    if (rows.length !== ({ 26: 4, 35: 3, 44: 2 })[mode] || rows.length !== body.get(5).length) return null;
    if (mode === 26 && firstSeat == null) return null;
    const rank = mode === 26 ? { firstSeat, duoSeats: [] } : null;
    const players = rows.map(row => {
      const indices = row.get(1) ?? [0n];
      if (indices.length !== 1 || typeof indices[0] !== 'bigint' || indices[0] >= (rank ? 4n : 8n)) return null;
      const seat = Number(indices[0]), user = manager.GetResumeUserData(seat);
      if (rank && reportDuoSeat(row)) rank.duoSeats.push(seat);
      return { seat, userCode: publicUserCode(String(user?.ClientId)), officerLevel: user?.OfficerLevel,
        figure: mode === 35 ? number(row, 2) : null };
    });
    if (players.includes(null) || new Set(players.map(p => p.seat)).size !== players.length) return null;
    return { mode, rawMode, rawGroup, gameId: String(gameId[0]), players, ...(rank && { rank }) };
  }
  return null;
}

export async function readPlayback(source, signal) {
  try {
    const { head, data, manager } = source;
    if (signal.aborted || ![SERVER_TAG, 'SanGuoSha'].includes(head.Tag) || data.length > MAX_FILE_BYTES) return null;
    const buffer = data.buffer;
    if (!buffer?.byteLength || buffer.byteLength > MAX_FILE_BYTES) return null;
    const bytes = new Uint8Array(buffer, 0, data.length);
    if (head.Tag === 'SanGuoSha') return localPlayback(source, bytes);
    // The player reuses its byte array on the next recording.
    const replayBytes = bytes.slice();
    const record = await readReportReplay(replayBytes, signal);
    if (!record || manager.CurGameID && manager.CurGameID !== '0' && record.gameId !== manager.CurGameID) return null;
    return { ...record, replayBytes };
  } catch { return null; }
}
