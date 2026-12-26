import { ResourceScope } from '../../core/resources.js';
import { nativeSeat, nativeSeatPosition } from '../../core/seat.js';
import { RED_REASONS, WARNING_ACCEPT, WARNING_REASONS } from '../../shared/report-replay.js';
import { read } from '../../shared/safe-read.js';
import { roomController } from './identity.js';
import { canUpload, warningPermission } from './report-permission.js';

const endpoint = 'https://report.3gs.xyz/api/reports/warnings';
const openingWindow = 10000;
const levels = ['none', 'yellow', 'orange', 'red'];

export async function hashCode(subtle, code, prefix = 'report.3gs.xyz:v1:') {
  const bytes = new TextEncoder().encode(prefix + code);
  const hash = new Uint8Array(await subtle.digest('SHA-256', bytes));
  if (hash.length !== 32) throw new Error();
  return Array.from(hash, n => n.toString(16).padStart(2, '0')).join('');
}

function label(ui, seats, count) {
  const position = nativeSeatPosition(ui);
  if (position <= count && seats.filter(item => nativeSeatPosition(item) === position).length === 1) return position + '号位';
  const seat = nativeSeat(ui), user = read(() => seat.PlayerInfo) ?? read(() => seat.playerInfo);
  const name = read(() => user.Nickname || user.NickName || user.NickNameForLocal);
  if (typeof name !== 'string') return '';
  const safe = [...name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>&「」]/gu, '').trim()].slice(0, 10).join('');
  return safe && '「' + safe + '」';
}

// The native roster can arrive before the UI is populated. Collect the whole
// table for one request and use the same identity checks as the report button.
function collect(ctx, start, target) {
  const seats = read(() => ctx.game.getSeatUIs());
  if (!Array.isArray(seats) || seats.length > 8 || read(() => ctx.game.isInGame?.()) === false
    || read(() => roomController(ctx)?.isReconnected)) return;
  const rows = [];
  for (const ui of seats) {
    const value = target(ui);
    if (value && !value.replay && value.reporter.userCode === start.owner) rows.push({ ui, ...value });
  }
  const count = ({ 26: 4, 35: 3, 44: 2 })[rows[0]?.mode];
  if (rows.length + 1 !== count || new Set(rows.map(row => row.target.userCode)).size !== rows.length) return;
  if (start.roster) {
    const players = [rows[0].reporter, ...rows.map(row => row.target)];
    if (start.roster.length !== count || players.some(player => !start.roster.some(
      item => item.seat === player.seat && item.userCode === player.userCode))) return;
  }
  return rows.map(row => ({ session: row.session, code: row.target.userCode, seat: row.target.seat,
    label: label(row.ui, seats, count) }));
}

function parseWarnings(receipt, rows) {
  const detailed = Object.hasOwn(receipt ?? {}, 'reasons');
  if (receipt?.ok !== true || Object.keys(receipt).length !== (detailed ? 3 : 2) || !Array.isArray(receipt.levels)
    || receipt.levels.length !== rows.length || !receipt.levels.every(level => levels.includes(level))) return;
  if (detailed && (!Array.isArray(receipt.reasons) || receipt.reasons.length !== rows.length)) return;
  const marked = [];
  for (const [index, row] of rows.entries()) {
    const level = receipt.levels[index], reasons = detailed ? receipt.reasons[index] : [];
    const allowed = level === 'red' ? RED_REASONS : level === 'orange' ? WARNING_REASONS : [];
    if (!Array.isArray(reasons) || reasons.length > allowed.length || new Set(reasons).size !== reasons.length
      || !reasons.every(reason => allowed.includes(reason))) return;
    if (allowed.length) marked.push({ ...row, level, reasons });
  }
  return marked;
}

function message(marked) {
  const parts = [];
  for (const [level, title] of [['red', '红色警告'], ['orange', '橙色警告']]) {
    const names = marked.filter(row => row.level === level).map(row => row.label || '同桌玩家');
    if (names.length) parts.push(title + ' ' + names.join('、'));
  }
  return parts.length ? '玩家举报提醒 · ' + parts.join(' · ') : '';
}

export function createReportWarnings(ctx, refresh, permit = warningPermission(ctx)) {
  let pending, marks = [];
  const now = ctx.now ?? Date.now;
  function cancel() { pending?.scope.dispose(); pending = null; }
  function clear() { cancel(); marks = []; }
  function forSeat(ui, target) {
    if (!marks.length || read(() => ctx.game.isInGame?.()) === false || read(() => roomController(ctx)?.isReconnected)) return;
    const pair = target(ui);
    return pair && marks.find(row => row.session === pair.session && row.code === pair.target.userCode && row.seat === pair.target.seat);
  }
  ctx.scope.add(clear);
  function open(owner, roster) {
    clear();
    if (!owner || ctx.scope.signal.aborted || ctx.window.location?.hostname !== 'web.sanguosha.com'
      || !ctx.window.crypto?.subtle?.digest) return;
    const scope = new ResourceScope();
    pending = { owner, roster, scope, expires: now() + openingWindow };
    scope.timeout(cancel, openingWindow);
  }
  async function lookup(start, rows, target) {
    const signal = start.scope.signal;
    function current() {
      if (pending !== start || signal.aborted || ctx.scope.signal.aborted || now() >= start.expires) return;
      const fresh = collect(ctx, start, target);
      if (fresh?.length !== rows.length) return;
      // UI order can change as seats are laid out. The response order is
      // bound to the original accounts and protocol seats, not UI offsets.
      const ordered = rows.map(row => fresh.find(item => row.session === item.session
        && row.code === item.code && row.seat === item.seat));
      if (ordered.every(Boolean)) return ordered;
    }
    const targets = await Promise.all(rows.map(row => hashCode(ctx.window.crypto.subtle, row.code)));
    if (!current() || new Set(targets).size !== rows.length) return;
    if (!canUpload(ctx) && (!await permit() || !current() || !canUpload(ctx))) return;
    const response = await ctx.window.fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: WARNING_ACCEPT }, body: JSON.stringify({ targets }), signal,
      credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
    });
    if (!response.ok || !current()) return;
    const receipt = await response.json(), fresh = current();
    const marked = fresh && parseWarnings(receipt, fresh);
    if (!marked?.length) return;
    marks = marked;
    refresh?.();
    ctx.game.getDispatcher().ShowTextPrompt(message(marked));
  }
  function update(target) {
    const start = pending;
    if (!start || start.sent) return;
    if (now() >= start.expires) { clear(); return; }
    const rows = collect(ctx, start, target);
    if (!rows) return;
    start.sent = true;
    // Fail closed: neither a failed hash nor a failed lookup is a reason to
    // send a plain user code, to retry mid-game or to interrupt game play.
    void lookup(start, rows, target).catch(() => {}).finally(() => { if (pending === start) cancel(); });
  }
  return { open, update, clear, forSeat };
}
