import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import { ack, clean, dayAt, enable, nextSend, record, resultsRevision } from '../src/shared/stats/store.js';
import { grantTraining } from '../src/shared/stats/training.js';

const win = { crypto: webcrypto };
const noon = Date.parse('2026-12-22T12:00:00+08:00');
const tomorrow = noon + 86400000;
const next = (s, at = noon) => nextSend(structuredClone(s), 'browser', dayAt(at));

test('custom battle receipts survive a reload without counting as participant results', () => {
  const s = { days: [] };
  enable(s, win, noon, false, true, true);
  const add = (state, id) => record(state, win, noon, state.permit.epoch, 'battle', {
    ref: id.repeat(64), mode: 35, rows: [[0, 0, 10, 0], [1, 1, 12, 1], [2, 1, 14, 1]],
  });
  add(s, 'a');
  const receipt = next(s);
  ack(s, receipt, noon);
  const resumed = structuredClone(s);
  add(resumed, 'a');
  assert.equal(next(resumed), null);
  add(resumed, 'b');
  ack(resumed, receipt, noon);
  ack(resumed, next(resumed), noon);
  assert.equal(resumed.days[0].dailyGames, 2);
  assert.equal(resumed.delivered, 2);
  assert.equal(resumed.days[0].results, undefined);
  clean(resumed, noon + 3 * 86400000);
  assert.equal(resumed.days[0].received, undefined);
});

function trainingJournal() {
  const s = { days: [] };
  enable(s, win, noon, false, true, true, resultsRevision);
  grantTraining(s, noon, 'b'.repeat(64));
  for (const at of [noon, tomorrow, tomorrow]) {
    record(s, win, at, s.permit.epoch, 'training', {
      mode: 26, seat: 0, outcome: 0,
      events: [[1, 0], ...Array.from({ length: 42 }, () => [2, 0, 1]), [12, 0, 0, 0]],
    });
    if (s.days.at(-1).dirty) ack(s, next(s, at), at);
  }
  return s;
}

test('training keeps legacy sizes, independent games, retry data and detached transmitted rows', () => {
  const s = structuredClone(trainingJournal());
  const today = s.days[1], [game, other] = today.aiQueue;
  assert.equal(today.aiBytes, today.aiQueue.reduce((n, g) => n + JSON.stringify(g.chunks).length, 0));
  assert.equal(game.chunks[0][1], game.chunks[1][0]);
  assert.notEqual(game.chunks[0][1], other.chunks[0][1]);
  const request = nextSend(s, 'browser', dayAt(tomorrow));
  request.body.events[1][2] = 2;
  assert.equal(request.body.events[2][2], 1);
  assert.equal(game.chunks[0][1][2], 1);
  const receipt = { recorded: 1, complete: false };
  ack(s, request, tomorrow, receipt);
  assert.equal(ack(s, request, tomorrow, receipt), false);
  assert.equal(game.index, 1);
  const old = JSON.parse(JSON.stringify(s));
  assert.deepEqual(next(s, tomorrow), next(old, tomorrow));
  ack(old, next(old, tomorrow), tomorrow, receipt);
  assert.equal(next(old, tomorrow).body.index, 0);
  assert.deepEqual(next(old, tomorrow).body.events, game.chunks[0]);
});

test('bad training rows cannot block subsequent chunks or an older pending day', () => {
  const s = trainingJournal();
  const [yesterday, today] = s.days;
  const [broken, good] = today.aiQueue;
  broken.chunks[0][1] = [2, 0, 'invalid'];
  const first = next(s, tomorrow);
  assert.equal(first?.body.ref, good.ref);
  ack(s, first, tomorrow, { recorded: 1, complete: false });
  ack(s, first, tomorrow, { recorded: 1, complete: false });
  const last = next(s, tomorrow);
  assert.equal(last.body.index, 1);
  assert.equal(last.body.ref, good.ref);
  ack(s, last, tomorrow, { recorded: 1, complete: true });
  assert.equal(today.aiUploaded, 1);
  const pending = next(s, tomorrow);
  assert.equal(pending.body.ref, yesterday.aiQueue[0].ref);
  ack(s, pending, tomorrow, 'rejected');
  assert.equal(yesterday.aiDropped, 1);
  assert.equal(next(s, tomorrow), null);
});

test('never send malformed training metadata or relabel an unknown training notice', () => {
  const s = trainingJournal();
  const [bad, good] = s.days[1].aiQueue;
  for (const data of [{ ref: 'private' }, { mode: 'private' }, { index: '0' }, { notice: 'future' }, null]) {
    s.days[1].aiQueue[0] = data && { ...bad, ...data };
    const request = next(s, tomorrow);
    assert.equal(request?.body.ref, good.ref);
    assert.equal(JSON.stringify(request).includes('private'), false);
  }
});
