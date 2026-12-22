import { downloadOfficialReplay } from '../../shared/official-replay-download.js';
import { read } from '../../shared/safe-read.js';
import { readReplay, messages, number, signed } from './replay/reader.js';

import { recordingId, recentGameIds as recent } from './recording-id.js';
export { recordingId, settlementId } from './recording-id.js';

export function verifyPracticeReplay(record, match, gameId) {
  const end = record.events.findLast(e => e.kind === 108023);
  if (!end || recordingId(end.body.get(14)?.at(-1)) !== gameId || number(end.body, 1) !== 47
    || number(end.body, 15) !== 175 || number(end.body, 16, 2) !== 2 || !record.events.some(e => e.kind === 201005)
    || match.seats.length !== 3 || match.seats.some(s => record.seatClientIds.get(s.id) !== String(s.clientId))) return false;
  const row = messages(end.body, 5).find(r => number(r, 1) === match.seat);
  return Boolean(row && number(row, 4) === match.result && (match.beans == null || !row.has(28) || signed(row, 28) === match.beans));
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
