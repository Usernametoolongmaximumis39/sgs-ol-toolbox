import assert from 'node:assert/strict';
import test from 'node:test';
import { createPokerAutoTrustee, formatPokerStopTime } from './fixtures/legacy-poker-trustee.js';

function fixture(time = '10:00:00', balance = 100_500, distribution = 'full') {
  const proxy = { ConnId: 3, ConnectedSucess1: true };
  let account = '42', tick;
  let now = Date.parse(`2026-12-02T${time}+08:00`);
  let phase = 'idle', authorize, assignedTable = 0;
  const requests = [];
  const actions = {
    get canStartAutomatic() { return ['idle', 'entered'].includes(phase); },
    get automaticPhase() { return phase; },
    get assignedTable() { return assignedTable; },
    startAutomatic(guard) {
      assert.equal(guard(), true);
      authorize = guard;
      requests.push('enter');
      phase = 'entering';
      return true;
    },
    cancelAutomatic() {
      requests.push('cancel');
      phase = 'cancelling';
      return true;
    },
  };
  const ctx = { core: { distribution }, scope: { interval(callback) { tick = callback; } }, native: { account: () => ({ id: account }) },
    game: { getServerProxy: () => proxy } };
  const lobby = { actions: () => actions, happyBeans: () => balance };
  const automation = createPokerAutoTrustee(ctx, lobby, () => now);
  return {
    automation, actions, requests, proxy, tick: () => tick(),
    advance(ms) { now += ms; tick(); },
    setBalance(value) { balance = value; },
    setAccount(value) { account = value; },
    entryReply() {
      phase = authorize() ? 'matching' : 'entered';
      if (phase === 'matching') requests.push('match');
    },
    queue() { phase = 'queued'; },
    cancelReply() { phase = 'entered'; },
    seat(tableId) {
      phase = 'seated';
      assignedTable = tableId;
      return { account, proxy, connection: proxy.ConnId, tableId };
    },
  };
}

test('automatic trusteeship opens at GMT+8 10:00 and requires 100,000 verified happy beans', () => {
  const f = fixture('09:59:59', 99_999);
  assert.match(f.automation.start(), /10:00–24:00/);
  f.advance(1000);
  assert.match(f.automation.start(), /低于 10 万/);
  f.setBalance(null);
  assert.match(f.automation.start(), /无法读取欢乐豆/);
  f.setBalance(100_000);
  assert.match(f.automation.start('09:00'), /尚未到达/);
  assert.match(f.automation.start('24:20'), /尚未到达/);
  assert.equal(f.automation.start(), '');
  assert.equal(formatPokerStopTime(f.automation.view().deadline), '24:00');
  assert.match(f.automation.start(), /已有托管/);
  assert.deepEqual(f.requests, ['enter']);
});

test('dev can start below 100,000 and match again after losing more beans', () => {
  const f = fixture('09:59:59', null, 'dev');
  assert.match(f.automation.start(), /10:00–24:00/);
  f.advance(1000);
  assert.match(f.automation.start(), /无法读取欢乐豆/);
  f.setBalance(99_999);
  assert.equal(f.automation.start(), '');
  f.entryReply();
  const table = f.automation.takeTable(f.seat(11), f.actions);
  table.result({ beans: -500, result: 1 });
  table.close();
  f.cancelReply();
  f.setBalance(99_499);
  f.tick();
  f.entryReply();
  assert.equal(f.automation.view().lost, 500);
  assert.deepEqual(f.requests, ['enter', 'match', 'enter', 'match']);
});

test('midnight or manual stop during entry prevents a pending entry from launching a match', () => {
  for (const timed of [false, true]) {
    const f = fixture('23:59:59');
    f.automation.start();
    if (timed) f.advance(1000);
    else f.automation.stop();
    f.entryReply();
    f.tick();
    assert.deepEqual(f.requests, ['enter']);
    assert.equal(f.automation.view().busy, false);
    assert.match(f.automation.view().status, timed ? /24:00/ : /手动停止/);
  }
});

test('scheduled stop cancels an acknowledged queue once and does not resume the next day', () => {
  const f = fixture('18:29:58');
  assert.equal(f.automation.start('18:30'), '');
  assert.equal(formatPokerStopTime(f.automation.view().deadline), '18:30');
  f.entryReply();
  f.queue();
  f.advance(1999);
  assert.deepEqual(f.requests, ['enter', 'match']);
  f.advance(1);
  f.advance(1000);
  assert.deepEqual(f.requests, ['enter', 'match', 'cancel']);
  assert.equal(f.automation.view().stopping, true);
  f.cancelReply();
  f.advance(24 * 3600_000);
  assert.equal(f.automation.view().busy, false);
  assert.match(f.automation.view().status, /定时停止/);
});

test('only the assigned table counts and confirmed losses cap stale native balance across rounds', () => {
  const f = fixture();
  f.automation.start();
  f.entryReply();
  const match = f.seat(11);
  assert.equal(f.automation.takeTable({ ...match, tableId: 12 }, f.actions), null);
  assert.equal(f.automation.takeTable(match, {}), null);
  const first = f.automation.takeTable(match, f.actions);
  first.result({ beans: 375, result: 0 });
  first.result({ beans: 375, result: 0 });
  assert.equal(f.automation.view().won, 375);
  assert.equal(f.automation.view().lost, 0);
  f.tick();
  assert.deepEqual(f.requests, ['enter', 'match']);
  first.close();
  f.cancelReply();
  f.tick();
  f.entryReply();
  const second = f.automation.takeTable(f.seat(12), f.actions);
  second.result({ beans: -500, result: 1 });
  second.close();
  f.cancelReply();
  f.tick();
  f.entryReply();
  const third = f.automation.takeTable(f.seat(13), f.actions);
  third.result({ beans: -1, result: 1 });
  third.close();
  f.cancelReply();
  f.tick();
  assert.equal(f.automation.view().won, 375);
  assert.equal(f.automation.view().lost, 501);
  assert.match(f.automation.view().status, /低于 10 万/);
  assert.deepEqual(f.requests, ['enter', 'match', 'enter', 'match', 'enter', 'match']);
});

test('an assigned round still reports its result when manual cancellation races with seating', () => {
  const f = fixture();
  f.automation.start();
  f.entryReply();
  f.queue();
  f.automation.stop();
  // The forced-matching adapter can return to queued after a late-assignment reply.
  f.queue();
  f.tick();
  assert.deepEqual(f.requests, ['enter', 'match', 'cancel']);
  const table = f.automation.takeTable(f.seat(17), f.actions);
  table.result({ beans: -200, result: 1 });
  assert.match(f.automation.view().status, /等待本局结束/);
  table.close();
  f.cancelReply();
  f.tick();
  assert.equal(f.automation.view().lost, 200);
  assert.deepEqual(f.requests, ['enter', 'match', 'cancel']);
});

test('a new account cannot inherit the active run, totals or pending authorization', () => {
  const f = fixture();
  f.automation.start();
  f.setAccount('99');
  f.entryReply();
  f.tick();
  assert.deepEqual(f.requests, ['enter']);
  assert.equal(f.automation.view().busy, false);
  assert.equal(f.automation.view().lost, 0);
  assert.equal(f.automation.view().won, 0);
});
