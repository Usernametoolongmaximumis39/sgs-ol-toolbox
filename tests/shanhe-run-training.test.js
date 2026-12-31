import assert from 'node:assert/strict';
import test from 'node:test';
import { webcrypto } from 'node:crypto';
import {
  ack,
  beginRemoval,
  clean,
  enable,
  enrolled,
  nextSend,
  record,
  resultsRevision,
} from '../src/shared/stats/store.js';
import { officialEntryLocation } from '../src/core/official-entry-page.js';
import { classicFrame } from '../src/shared/stats/client.js';
import {
  grantTraining,
  trains,
  trainingRevision,
  boardRevision,
  legacyTrainingRevision,
  extendedTraining,
} from '../src/shared/stats/training.js';
const win = { crypto: webcrypto },
  at = Date.parse('2026-12-22T12:30:00+08:00');
function scene(choose = true) {
  const s = { days: [], permit: null, revoking: false };
  enable(s, win, at, false, true, true, resultsRevision);
  if (choose) grantTraining(s, at + 1, 'b'.repeat(64));
  return s;
}
const body = (n = 50) => ({
  mode: 26,
  seat: 0,
  outcome: 0,
  localMatch: 'a'.repeat(64),
  events: [
    [1, 0],
    [2, 0, 1],
    [2, 1, 2],
    [4, 0, 31, 42],
    [5, 0, 1],
    ...Array.from({ length: n }, (_, i) => [7, 0, 31, 0, 1, i % 4]),
    [12, 0, 0, 0],
  ],
});
const add = (s, v = body(), when = at + 2) => record(s, win, when, s.permit.epoch, 'training', v);
const next = (s) => nextSend(s, 'browser');
const submit = (s) => {
  const x = next(s);
  assert(!x.ai);
  ack(s, x, at + 3);
};
const accept = (s, x, complete = false) => ack(s, x, at + 4, { ok: true, recorded: 1, complete });
test('training is independent of the existing results permit, cannot collect earlier play', () => {
  const s = scene(false);
  assert(!trains(s.permit));
  add(s);
  assert.equal(next(s), null);
  const before = s.permit.epoch;
  grantTraining(s, at + 10, 'c'.repeat(64));
  record(s, win, at + 11, before, 'training', body());
  add(s);
  assert.equal(next(s), null);
  assert(trains(s.permit));
  s.permit.training.rev = 'unknown';
  assert(!trains(s.permit));
  assert(!enrolled(s));
});
test('chunks preserve order, retry with stable id, count complete games once and never include private fields', () => {
  const s = scene(),
    v = body();
  add(s, { ...v, account: 91234, chat: 'hidden', name: 'unknown' });
  add(s, v);
  submit(s);
  const x = next(s);
  assert.equal(x.body.notice, trainingRevision);
  assert.deepEqual(x, next(s));
  assert.deepEqual(
    Object.keys(x.body).sort(),
    'notice accept overseas training day token ref mode seat outcome index total events'.split(' ').sort()
  );
  assert.equal(x.body.total, 2);
  assert.equal(x.body.index, 0);
  assert(!JSON.stringify(x).includes(v.localMatch));
  assert.throws(() => accept(s, x, null));
  accept(s, x);
  accept(s, x);
  const y = next(s);
  assert.equal(y.body.index, 1);
  assert.equal(x.body.ref, y.body.ref);
  assert.deepEqual([...x.body.events, ...y.body.events], v.events);
  accept(s, y, true);
  accept(s, y, true);
  add(s, v);
  assert.equal(next(s), null);
  assert.equal(s.days[0].aiUploaded, 1);
  assert.equal(s.days[0].aiQueue.length, 0);
});
test('withdrawal clears local events and shares one token, late confirmation cannot resurrect them', () => {
  const s = scene();
  add(s);
  submit(s);
  const x = next(s);
  beginRemoval(s);
  const w = next(s);
  assert.deepEqual(w.body.keys, [{ day: x.body.day, token: x.body.token }]);
  accept(s, x, true);
  assert.deepEqual(next(s), w);
  assert(!s.days[0].aiQueue);
  ack(s, w, at + 9);
  assert.equal(s.days.length, 0);
});
test('malformed, partial, unsupported and over-limit records never leave the device', () => {
  for (const change of [
    { mode: 44 },
    { seat: 1 },
    {
      events: [
        [1, 0],
        [7, 0, 1],
      ],
    },
    {
      events: [
        [1, 0],
        [4, 1, 31],
        [12, 0, 0, 0],
      ],
    },
    {
      events: [
        [1, 0],
        [7, 0, 'secret'],
        [12, 0, 0, 0],
      ],
    },
    { events: body(4096).events },
  ]) {
    const s = scene();
    add(s, { ...body(), ...change });
    if (next(s)) submit(s);
    assert.equal(next(s), null);
  }
});
test('chunk size stays below reverse proxy limit and pending raw records expire after the retry window', () => {
  const s = scene(),
    v = body(1);
  v.events.splice(1, 0, ...Array.from({ length: 120 }, () => [4, 0, ...Array(38).fill(2147483647)]));
  add(s, v);
  submit(s);
  const x = next(s);
  assert(x.body.total >= 4 && JSON.stringify(x.body).length < 16384);
  clean(s, at + 86400000 * 3);
  assert.equal(next(s), null);
  assert(!s.days[0].aiQueue);
});
test('official and partner classic frames use the actual game origin and route', () => {
  for (const u of [
    'https://web.sanguosha.com/220/h5_2/index.php',
    'https://web.sanguosha.com/220/h5_2/index_120116.php?client=120116',
    'https://web.sanguosha.com/220/h5_2/index_210000.php',
  ]) {
    assert.equal(officialEntryLocation(new URL(u)), 'game');
    assert(classicFrame(new URL(u)));
  }
  for (const u of [
    'http://web.sanguosha.com/220/h5_2/index.php',
    'https://web.sanguosha.com/220/miniGame/index.php',
    'https://web.sanguosha.com/login/air/client/h5/index',
    'https://my.4399.com/220/h5_2/index.php',
    'https://web.sanguosha.com.evil.invalid/220/h5_2/index.php',
    'https://web.sanguosha.com:8081/220/h5_2/index.php',
  ])
    assert(!classicFrame(new URL(u)));
});
test('old grants never expand, pending v1 chunks keep their notice after explicit ai-3 opt-in', () => {
  const s = scene();
  s.permit.training.rev = legacyTrainingRevision;
  assert(trains(s.permit) && !extendedTraining(s.permit));
  add(s);
  submit(s);
  const first = next(s);
  assert.equal(first.body.notice, legacyTrainingRevision);
  delete s.days[0].aiQueue[0].notice;
  accept(s, first);
  const token = s.days[0].token;
  const oldEpoch = s.permit.epoch;
  grantTraining(s, at + 8, 'c'.repeat(64));
  assert(extendedTraining(s.permit));
  assert.notEqual(oldEpoch, s.permit.epoch);
  const last = next(s);
  assert.equal(last.body.notice, legacyTrainingRevision);
  assert.equal(last.body.index, 1);
  accept(s, last, true);
  const game = body(1);
  game.localMatch = 'd'.repeat(64);
  game.events.splice(1, 0, [17, 0, 123], [2, 1, 0], [13, 1, 15], [14, 2, 33], [11, 1, 255, 6, 2, 1, 15]);
  add(s, game, at + 9);
  assert.equal(next(s).body.notice, trainingRevision);
  beginRemoval(s);
  assert.deepEqual(next(s).body.keys, [{ day: s.days[0].day, token }]);
  assert(!s.days[0].aiQueue);
});
test('training queue rejects expanded rows under v1, private move ids, non-self and wrong mode features', () => {
  for (const legacy of [true, false]) {
    const forbidden = [
      [4, 1, 123],
      [15, 0, 6, 2, 4084],
      [16, 0, 3, 99],
      [17, 1, 22],
      [17, 0],
      [11, 1, 0, 2, 1, 1, 5],
      [11, 0, 1, 2, 5, 1, 4],
      [11, 255, 1, 3, 2, 2, 123],
      [13, 1, 0],
    ];
    if (legacy) forbidden.push([2, 1, 0], [13, 1, 34], [14, 0, 45], [17, 0, 22], [11, 255, 255, 3, 2, 1, 4]);
    for (const row of forbidden) {
      const s = scene(),
        game = body(1);
      if (legacy) s.permit.training.rev = legacyTrainingRevision;
      game.events.splice(1, 0, row);
      add(s, game);
      assert(!s.days[0].aiQueue, JSON.stringify(row));
    }
  }
});
test('three notice versions coexist, unchanged v2 chunks survive the explicit upgrade', () => {
  const s = scene();
  s.permit.training.rev = boardRevision;
  const g = body();
  g.events.splice(1, 0, [2, 1, 0], [13, 2, 16], [14, 3, 24], [11, 2, 3, 6, 2, 1, 42], [17, 0, 33, 44]);
  add(s, g);
  submit(s);
  const first = next(s);
  assert.equal(first.body.notice, boardRevision);
  accept(s, first);
  grantTraining(s, at + 8, 'c'.repeat(64));
  const last = next(s);
  assert.equal(last.body.index, 1);
  assert.equal(last.body.notice, boardRevision);
  assert.equal(last.body.token, first.body.token);
  accept(s, last, true);
  assert.equal(next(s), null);
});
test('the same row is gated by training notice, public destination, mode and verified actor', () => {
  function queued(rev, mode, row) {
    const s = scene(),
      g = body(1);
    s.permit.training.rev = rev;
    g.mode = mode;
    if (mode === 1) g.events.at(-1)[3] = 2;
    g.events.splice(1, 0, row);
    add(s, g);
    if (!s.days[0].aiQueue) return false;
    submit(s);
    const sent = next(s);
    assert.equal(sent.body.notice, rev);
    assert.deepEqual(sent.body.events[1], row);
    return true;
  }
  for (const rev of [legacyTrainingRevision, boardRevision, trainingRevision]) {
    const v3 = rev === trainingRevision;
    for (const [from, to] of [
      [5, 2],
      [1, 3],
      [5, 6],
      [5, 7],
    ])
      assert.equal(queued(rev, 26, [11, 0, 255, from, to, 2, 44, 77]), v3);
    assert.equal(queued(rev, 35, [11, 0, 255, 6, 2, 1, 42]), rev !== legacyTrainingRevision);
    assert.equal(queued(rev, 1, [18, 0, 25, 23, 25, 29]), v3);
    assert.equal(queued(rev, 35, [19, 0, 3]), v3);
    for (const dest of [1, 5, 8, 10]) {
      assert(!queued(rev, 26, [11, 255, 0, 3, dest, 1, 6]));
      assert(queued(rev, 26, [11, 255, 0, 3, dest, 1]));
    }
    for (const row of [
      [18, 0, 17, 18, 19],
      [18, 1, 17, 17, 20],
      [18, 0, 1, 1, 1],
      [18, 0, 5],
      [18, 0, 0, 0],
      [19, 0, 2],
      [20, 0, 2],
    ])
      assert(!queued(rev, 1, row));
    for (const row of [
      [18, 0, 5, 5, 7],
      [19, 1, 2],
      [19, 0, 0],
      [19, 0, 65536],
      [19, 0, 2, 3],
    ])
      assert(!queued(rev, 35, row));
    assert(!queued(rev, 26, [19, 0, 2]));
    assert(!queued(rev, 35, [11, 1, 255, 5, 2, 2, 72, 72]));
    assert(!queued(rev, 35, [11, 1, 255, 5, 2, 1, 72, 73]));
  }
});
