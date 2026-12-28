// A training grant never follows implicitly from an older statistics permit.
import { developmentDay, sourceFields } from './source.js';
export const legacyTrainingRevision = '20261222.3-shanhe-ai-1';
export const boardRevision = '20261222.4-shanhe-ai-2';
export const trainingRevision = '20261222.5-shanhe-ai-3';
const notices = [legacyTrainingRevision, boardRevision, trainingRevision];
export const boardTraining = (p) => trains(p) && p.training.rev !== legacyTrainingRevision;
export const extendedTraining = (p) => trains(p) && p.training.rev === trainingRevision;
export function trains(p) {
  const a = p?.training;
  return (
    notices.includes(a?.rev) &&
    a.accept === true &&
    a.overseas === true &&
    a.training === true &&
    p.epoch === a.epoch &&
    p.usage === false &&
    p.battle === true &&
    p.shanhe === true &&
    p.accept === true &&
    p.overseas === true &&
    Number.isSafeInteger(a.at) &&
    a.at >= p.at
  );
}
export function grantTraining(s, at, epoch) {
  if (!s.permit || s.revoking || (s.permit.training && (!trains(s.permit) || extendedTraining(s.permit)))) return;
  // Rotate the local generation so other tabs rebind, preserving daily removal tokens.
  s.trainingDecision = trainingRevision;
  s.permit.epoch = epoch;
  s.permit.training = { rev: trainingRevision, accept: true, overseas: true, training: true, at, epoch };
}

// Rows are numeric projections, never packets. Bound each request below the 16 KiB API limit.
const positive = (n) => n > 0;
const zone = (n) => [2, 3, 6, 7].includes(n);
const small = (n) => n <= 65535;
const other = (n) => n <= 7 || n === 255;
function validRow(row, seat, mode, notice) {
  const extended = notice === boardRevision || notice === trainingRevision;
  const latest = notice === trainingRevision;
  if (
    !Array.isArray(row) ||
    row.length < 2 ||
    row.length > 40 ||
    ![...row].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 2147483647)
  )
    return false;
  const [type, s, ...args] = row;
  if (s > 7 && !(s === 255 && (type === 5 || type === 11))) return false;
  const [a, b, c, d, ...tail] = args;
  switch (type) {
    case 1:
      return s === seat && !args.length;
    case 2:
      return args.length === 1 && (extended || a > 0);
    case 3:
      return args.length === 4 && args.slice(0, 3).every(small) && d <= 7;
    case 4:
      return s === seat && args.every(positive);
    case 5:
    case 6:
    case 9:
      return args.length === 1 && small(a);
    case 7:
      return args.length >= 3 && small(c) && args.slice(3).every((n) => n <= 7);
    case 8:
      return args.length >= 2 && a > 0 && small(b) && args.slice(2).every((n) => n <= 7);
    case 10:
      return args.length === 1 && other(a);
    case 11:
      return (
        args.length >= 4 &&
        other(a) &&
        [b, c, d].every(small) &&
        (!tail.length ||
          (extended &&
            (latest || zone(b)) &&
            zone(c) &&
            tail.length === d &&
            tail.every(positive) &&
            (!latest || new Set(tail).size === d)))
      );
    case 12:
      return s === seat && args.length === 2;
    case 13:
      return (extended || s === seat) && args.every(positive);
    case 14:
      return extended && args.every(positive);
    case 15:
      return extended && mode === 1 && s === seat && args.length === 3 && small(b);
    case 16:
      return (
        extended && mode === 1 && s === seat && args.length >= 2 && [1, 2, 3].includes(a) && args.every(positive)
      );
    case 17:
      return extended && [26, 35].includes(mode) && s === seat && args.length > 0 && args.every(positive);
    case 18: {
      const choices = args.slice(1);
      return (
        latest &&
        mode === 1 &&
        s === seat &&
        choices.length >= 1 &&
        choices.every(positive) &&
        choices.includes(a) &&
        new Set(choices).size === choices.length
      );
    }
    case 19:
      return latest && mode === 35 && s === seat && args.length === 1 && a > 0 && small(a);
    default:
      return false;
  }
}
export function split(events, seat, outcome, mode, notice) {
  return prepareChunks(events, seat, outcome, mode, notice)?.chunks;
}
function prepareChunks(events, seat, outcome, mode, notice) {
  if (!Array.isArray(events) || events.length < 3 || events.length > 4096) return;
  const start = events[0],
    end = events[events.length - 1];
  if (
    start?.length !== 2 ||
    start[0] !== 1 ||
    start[1] !== seat ||
    end?.length !== 4 ||
    end[0] !== 12 ||
    end[1] !== seat ||
    end[2] !== outcome ||
    (mode === 1 ? end[3] !== 2 : ![0, 1].includes(end[3]))
  )
    return;
  // IndexedDB preserves repeated references in a structured clone. Keep the
  // old array layout, sharing immutable rows only within this one game.
  const chunks = [], rows = new Map();
  let total = 1; // outer array, excluding the final chunk separator
  let block = [],
    bytes = 2;
  for (const [i, row] of events.entries()) {
    if (!validRow(row, seat, mode, notice) || (i && row[0] === 1) || (i !== events.length - 1 && row[0] === 12))
      return;
    const key = JSON.stringify(row);
    const cost = key.length + 1;
    if (block.length === 40 || bytes + cost > 14500) {
      chunks.push(block);
      block = [];
      bytes = 2;
    }
    if (!rows.has(key)) rows.set(key, row.slice());
    block.push(rows.get(key));
    total += cost;
    bytes += cost;
  }
  chunks.push(block);
  // Each nonempty chunk adds two brackets. Row costs include a separator.
  if (chunks.length <= 128) return { chunks, bytes: total + 2 * chunks.length };
}
function validGame({ mode, seat, outcome }) {
  return [1, 26, 35].includes(mode) && Number.isInteger(seat) && seat >= 0 && seat <= 7 &&
    [0, 1, 255].includes(outcome);
}
export function queueRecord(d, permit, at, datum, ref, build) {
  if (!trains(permit) || at < permit.training.at || !datum || !validGame(datum)) return;
  const { mode, seat, outcome, events, localMatch } = datum;
  if (localMatch && d.aiSeen?.includes(localMatch)) return false;
  const full = d.aiQueue?.length >= 24 || d.aiCount >= 180 || d.aiBlocks >= 2048;
  const { chunks, bytes } = (!full && prepareChunks(events, seat, outcome, mode, permit.training.rev)) || {};
  if (
    !chunks ||
    (d.aiBytes || 0) + bytes > 2097152 ||
    (d.aiBlocks || 0) + chunks.length > 2048
  ) {
    d.aiDropped = (d.aiDropped || 0) + 1;
    return;
  }
  if (!d.aiQueue) d.aiQueue = [];
  d.aiQueue.push({ ...sourceFields(permit, build), notice: permit.training.rev, mode, seat, outcome, ref, chunks, index: 0 });
  if (localMatch) {
    if (!d.aiSeen) d.aiSeen = [];
    d.aiSeen.push(localMatch);
  }
  d.aiCount = (d.aiCount || 0) + 1;
  d.aiBytes = (d.aiBytes || 0) + bytes;
  d.aiBlocks = (d.aiBlocks || 0) + chunks.length;
}
// Journal entries can outlive the client that wrote them. Skip unusable entries
// without relabelling a newer notice or blocking independent games.
function pendingGame(d, permit) {
  if (!Array.isArray(d?.aiQueue) || developmentDay(d)) return;
  return d.aiQueue.find((game) => {
    if (!game || !validGame(game)) return false;
    const { notice = legacyTrainingRevision, ref, chunks, index, seat, mode } = game;
    if (!notices.includes(notice) || notices.indexOf(notice) > notices.indexOf(permit.training.rev)) return false;
    if (typeof ref !== 'string' || !/^[a-f0-9]{64}$/.test(ref) ||
        !Array.isArray(chunks) || chunks.length > 128 ||
        !Number.isInteger(index) || index < 0 || index >= chunks.length) return false;
    const rows = chunks[index];
    return Array.isArray(rows) && rows.length > 0 && rows.length <= 40 &&
      [...rows].every((row) => validRow(row, seat, mode, notice));
  });
}
export function nextTraining(s, today) {
  if (!trains(s.permit)) return null;
  let d = s.days.find((day) => day.day === today);
  let game = pendingGame(d, s.permit);
  if (!game) {
    for (const day of s.days) {
      if (day === d) continue;
      game = pendingGame(day, s.permit);
      if (game) {
        d = day;
        break;
      }
    }
  }
  if (!game) return null;
  const { notice = legacyTrainingRevision, ref, mode, seat, outcome, chunks, index } = game;
  return {
    route: 'submit',
    ai: true,
    epoch: s.permit.epoch,
    body: {
      ...sourceFields(s.permit, game.client),
      notice,
      accept: true,
      overseas: true,
      training: true,
      day: d.day,
      token: d.token,
      ref,
      mode,
      seat,
      outcome,
      index,
      total: chunks.length,
      events: chunks[index].map((row) => row.slice()),
    },
  };
}
export function ackTraining(s, request, at, result) {
  if (!request.ai || !trains(s.permit) || s.permit.epoch !== request.epoch) return false;
  const d = s.days.find((d) => d.token === request.body.token);
  const game = pendingGame(d, s.permit);
  if (!game || game.ref !== request.body.ref || game.index !== request.body.index) return false;
  if (result === 'rejected') {
    d.aiQueue.splice(d.aiQueue.indexOf(game), 1);
    d.aiDropped = (d.aiDropped || 0) + 1;
    return;
  }
  if (result?.recorded !== 1 || typeof result.complete !== 'boolean') throw Error('receipt');
  if (result.complete) {
    d.aiQueue.splice(d.aiQueue.indexOf(game), 1);
    d.aiUploaded = (d.aiUploaded || 0) + 1;
  } else if (game.index + 1 < game.chunks.length) {
    game.index++;
  } else {
    // A missing receipt must never mark a partial game as usable.
    game.index = 0;
  }
  s.last = at;
}
