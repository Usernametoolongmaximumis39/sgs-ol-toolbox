import test from 'node:test';
import assert from 'node:assert/strict';
import { createTodayHistory, dailyBattle } from '../src/plugins/appearances/daily.js';

const from = Date.UTC(2026, 10, 1, 16), day = 86400000, to = from + 600000;
const make = (time, result = 0, data = {}) => ({ time, mode: 35, figure: 1, result, ...data });
const view = (matches, fields = {}) => ({ matches, owner: '41', ...fields });
const read = (matches, fields = {}, now = to) => dailyBattle(view(matches, fields), '41', now);

test('today uses Beijing opening time, existing mode evidence, draw and unknown result semantics', () => {
  const rows = [
    make(from - 1, 1, { endedAt: from + 1 }),
    make(from, 1, { mode: 44, position: 2, rawMode: 160, rawGroup: 2 }),
    make(from + 1, 0, { mode: 26, position: 4 }),
    make(from + 2, 0, { figure: 3 }),
    make(from + 4, 255),
    make(to, null),
    make(to + 1, 0),
    make(from + 3, 1, { rawMode: 149, rawGroup: 2 }),
    make(from + 1, 1, { mode: 44, position: 4 }),
    make(from + 3, 1, { figure: null }),
    ...[undefined, null, NaN, Infinity, String(from), 0].map(time => make(time, 1)),
  ];
  assert.deepEqual(read(rows), { status: 'ok', played: 5, wins: 2, losses: 1, draws: 1, unknown: 1,
    rate: 2 / 3, partial: false, from, to, last: [1, 0, 0, 255, null] });
  assert.equal(read(rows, {}, to + 1).played, 6, 'future time crossing invalidates cached counts');
  assert.equal(read(rows, {}, from).played, 1, 'moving the system clock back recomputes the interval');
  const nextDay = read(rows, {}, from + day);
  assert.equal(nextDay.from, from + day);
  assert.equal(nextDay.status, 'empty');
  const unscored = read([make(from, 255), make(from + 1, null)]);
  assert.equal(unscored.played, 2);
  assert.equal(unscored.rate, null);
});

test('今日官方战绩按对局号及本地开局去重，在重新核对和北京时间跨日后刷新', () => {
  const history = createTodayHistory(), endedAt = to - 60000;
  const game = { label: 14803, gameId: '123', general: [9], duration: 90, ended: endedAt / 1000 + 28800, result: 0 };
  history.accept({ mode: 35, rows: [game, game, { ...game, gameId: '456', duration: 600 }] }, to);
  const empty = [], counts = read(empty, { history });
  assert.equal(counts.played, 1);
  assert.equal(counts.officialOnly, 1);
  assert.equal(read([make(from, 0, { gameId: '123' })], { history }).played, 1);
  assert.equal(read([make(endedAt - 90000, 0, { general: [9] })], { history }).played, 1);
  assert.equal(read([make(endedAt - 90000, 0, { general: [5], endedAt })], { history }).played, 1);
  assert.equal(read([make(from, 0, { general: [9] })], { history }).played, 2);
  assert.equal(read(empty, { history }, from + day).played, 0);
  assert.equal(read(empty, { history }).played, 1);
  history.accept({ mode: 35, rows: [] }, to);
  assert.equal(read(empty, { history }).played, 0);
});

test('today returns only the last ten outcomes in time order and never exposes raw rows', () => {
  const sequence = [0, 0, 255, 1, null, 1, 0, 0, 1, 255, 1, null, 0];
  const rows = sequence.map((code, i) => make(from + i, code, { id: 'private', nickname: 'hidden', gameId: 'secret' })).reverse();
  const actual = read(rows), last = sequence.slice(-10);
  assert.equal(actual.played, 13);
  assert.deepEqual(actual.last, last);
  assert.deepEqual(Object.keys(actual).sort(), ['status', 'played', 'wins', 'losses', 'draws', 'unknown', 'rate', 'partial', 'from', 'to', 'last'].sort());
  assert.doesNotMatch(JSON.stringify(actual), /private|hidden|secret/);
  assert.equal(rows[0].time, from + 12, 'the store retains insertion order');
  actual.last.reverse();
  actual.wins = -1;
  assert.deepEqual(read(rows).last, last);
  assert.equal(read(rows).wins, 5);
});

test('today attributes a gap only when the present day has evidence and isolates inactive accounts', () => {
  const rows = [make(from)];
  assert.equal(dailyBattle(view(rows), '', to).status, 'unknown');
  assert.equal(dailyBattle(view(rows), '42', to).status, 'loading');
  assert.deepEqual(dailyBattle(view(rows), '42', to).last, []);
  assert.equal(read(rows, { loading: true }).played, 0);
  assert.equal(read(rows, { blocked: true }).status, 'error');
  assert.equal(read([], { gaps: 1, startedAt: from - 1 }).status, 'empty');
  assert.equal(read([], { gaps: 1, startedAt: from }).status, 'incomplete');
  assert.equal(read(rows, { gaps: 3, startedAt: from - 1 }).partial, false);
  assert.equal(read(rows, { lastGapAt: from }).partial, true);
  assert.equal(read(rows, { lastGapAt: from - 1 }).partial, false);
  assert.equal(read(rows, { failed: true }).partial, true);
  assert.equal(read([], { failed: true }).status, 'error');
});

test('overview polls and capture-only notices reuse immutable rows without walking the archive again', () => {
  let accessed = 0;
  const rows = [make(from, 0), ...Array.from({ length: 512 }, (_, i) => ({ get time() { accessed++; return from - i - 1; } }))];
  assert.equal(read(rows).wins, 1);
  assert.equal(accessed, 512);
  for (let i = 0; i < 100; i++) {
    const aggregate = read(rows, { lastGapAt: i % 2 ? from : undefined }, to + i);
    assert.equal(aggregate.partial, !!(i % 2));
    assert.equal(aggregate.to, to + i);
  }
  assert.equal(accessed, 512);
  const replacement = [...rows];
  replacement[0] = make(from, 1);
  assert.equal(read(replacement).losses, 1);
  assert.equal(accessed, 1024);
});
