import { downloadOfficialReplay } from '../../shared/official-replay-download.js';
import { read } from '../../shared/safe-read.js';
import { readReplay, messages, number, signed } from './replay/reader.js';

// Some classic releases deliver a protobuf Long, others a decimal string.
// Never round an unsafe JS number and accidentally request another match.
export function recordingId(value) {
  if (typeof value === 'bigint' || Number.isSafeInteger(value)) value = String(value);
  if (value && [value.high, value.low].every(v => Number.isInteger(v) && v >= -2147483648 && v <= 4294967295))
    value = String((BigInt(value.high >>> 0) << 32n) | BigInt(value.low >>> 0));
  return typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) && BigInt(value) <= 0xffffffffffffffffn ? value : null;
}

export function settlementId(data) {
  const p = data?.protocol;
  return [data?.raw?.game_id, data?.raw?.gameId, p?.GameId, p?.GameID, p?.game_id,
    read(() => p.Data.ProtoObj.game_id), read(() => p.Data.ProtoObj.gameId)].map(recordingId).find(Boolean);
}

export function verifyPracticeReplay(record, match, gameId) {
  const end = record.events.findLast(e => e.kind === 108023);
  if (!end || recordingId(end.body.get(14)?.at(-1)) !== gameId || number(end.body, 1) !== 47
    || number(end.body, 15) !== 175 || number(end.body, 16, 2) !== 2 || !record.events.some(e => e.kind === 201005)
    || match.seats.length !== 3 || match.seats.some(s => record.seatClientIds.get(s.id) !== String(s.clientId))) return false;
  const row = messages(end.body, 5).find(r => number(r, 1) === match.seat);
  return Boolean(row && number(row, 4) === match.result && (match.beans == null || !row.has(28) || signed(row, 28) === match.beans));
}

// Fallback for native MsgGameOver conversions which omit the 64-bit game ID.
// Limit the query to the player's own mode, group and settlement time.
async function recent(ctx, match, signal, current) {
  const key = 'sys_ss_gamelabel_config', type = 'ClientGameRecordInfoRep';
  const config = ctx.game.getConfigData?.(key) || await ctx.game.loadConfigData?.(key, { signal });
  if (!current() || signal.aborted) return [];
  const id = Number(config?.Root?.winRate?.find(row => row.modelid === '175,2')?.id);
  const manager = ctx.native.manager('UserInfoManger', type, item => typeof item.SendClientGameRecordInfoReq === 'function');
  const proxy = ctx.game.getServerProxy(), uuid = Number(ctx.native.account().id);
  if (!Number.isSafeInteger(id) || id < 1 || !manager || !proxy?.on || !proxy.off || !uuid) return [];
  return new Promise(resolve => {
    const owner = {};
    const finish = (rows = []) => {
      proxy.off(type, owner, receive);
      signal.removeEventListener('abort', cancel);
      resolve(rows);
    };
    const cancel = () => finish();
    const receive = event => {
      const d = event?.Protocol;
      if (!current() || signal.aborted) return cancel();
      if (Number(d?.Uuid) !== uuid || Number(d.RecordId) !== id || Number(d.Tab) !== 0) return;
      const records = Array.isArray(d.RecordItems) ? d.RecordItems : [];
      finish(records.filter(row => Number(row?.ModeInfo?.ModeId ?? row?.Labelmodel) === 175
        && Number(row?.ModeInfo?.Section ?? row?.Sectionkind) === 2
        && Math.abs(Number(row.GameOverTime) * 1000 - match.finished) < 90000)
        .map(row => recordingId(row.GameId)).filter(Boolean).slice(0, 2));
    };
    signal.addEventListener('abort', cancel, { once: true });
    proxy.on(type, owner, receive);
    try { manager.SendClientGameRecordInfoReq(uuid, id, [{ ModeId: 175, Section: 2 }]); }
    catch { cancel(); }
  });
}

export async function getPracticeReplay(ctx, match, signal, current) {
  const active = () => !signal.aborted && current();
  if (!active()) return;
  const ids = match.gameId ? [match.gameId] : await recent(ctx, match, signal, current);
  if (!active() || !ids.length) { match.issue = 'no-id'; return; }
  const login = ctx.native.manager('LoginManager', 'error', item => 'LoginUserName' in item);
  const account = read(() => login.LoginUserName);
  const area = Number(read(() => ctx.game.getClass('GameContext').ServerID) ?? read(() =>
    ctx.native.manager('MailManager', 'decodeClientGetMailNtf', item => 'AreaID' in item).AreaID));
  if (typeof account !== 'string' || !account.trim() || !Number.isSafeInteger(area) || area < 1) {
    match.issue = 'no-area';
    return;
  }
  for (const id of ids) {
    if (!active()) return;
    match.issue = 'fetch';
    const bytes = await downloadOfficialReplay(ctx.window, { account, area }, id, signal, active);
    if (!active() || !bytes?.length) continue;
    match.issue = 'parse';
    const replay = await readReplay(bytes, signal);
    if (!active()) return;
    if (!verifyPracticeReplay(replay, match, id)) { match.issue = 'mismatch'; continue; }
    match.issue = '';
    return bytes;
  }
}
