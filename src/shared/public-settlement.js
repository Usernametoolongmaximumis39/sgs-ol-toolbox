import { field, read } from './info-runtime.js';
import { flagged, integer, positive, resultOf, seat } from './battle-observations.js';

// 0.6.344 was the first public release whose journal included Players and
// ClientSitdownRep. An unversioned host must not silently repair bad data.
export function needsPublicFallback(ctx) {
  const version = /^0\.6\.(\d+)$/.exec(ctx.core?.version || '');
  return !!version && Number(version[1]) < 344;
}

// Copy only the public, final outcome and revealed side. The observer's
// native packets may be recycled immediately after dispatch.
export function projectSides(packet) {
  if (flagged(field(packet, 'isSend')) || flagged(field(packet, 'IsResume'))) return null;
  const list = field(packet, 'Players') ?? field(packet, 'players');
  const length = read(() => list.length);
  if (!Number.isInteger(length) || length < 1 || length > 32) return null;
  const figures = {}, results = {}, Players = [];
  for (let i = 0; i < length; i++) {
    const row = list[i], id = seat(row?.SeatID);
    if (id === null || results[id]) return null;
    const player = { SeatID: id, Result: integer(row.Result), IsEscape: flagged(row.IsEscape) };
    const result = resultOf(player);
    if (result === '未知') return null;
    Players.push(player);
    results[id] = result;
    figures[id] = positive(read(() => row.Figure));
  }
  return { mode: positive(field(packet, 'ModeType')), figures, results, Players };
}

export function observeResults(ctx, consume, gap, extra = {}) {
  ctx.native?.observe?.({
    ...extra,
    MsgGameOver(packet) {
      const session = ctx.getState().sessionId;
      const sides = projectSides(packet);
      return sides && { session, sides };
    },
  }, (type, item, account) => {
    if (item.session == null || item.session !== ctx.getState().sessionId) return;
    if (type === 'MsgGameOver') consume(item.sides, account);
    else gap();
  }, gap);
}
