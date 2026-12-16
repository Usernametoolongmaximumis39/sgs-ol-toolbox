import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createPokerTraining, concealedPassKey, prepareExchangeRecovery } from '../src/plugins/poker-lobby/training.js';
import { modelFixture } from './fixtures/poker-model.js';
import { modelObservation } from '../src/plugins/poker-lobby/live/model-advisor.js';
import { recordingId, settlementId, verifyPracticeReplay } from '../src/plugins/poker-lobby/training-replay.js';

const model = 'sgddz-108f96defb7e';
const flush = () => new Promise(resolve => setImmediate(resolve));

async function exchangeFixture(t, training = true) {
  const cards = Array.from({ length: 20 }, (_, i) => (i < 12 ? 10000 : 20000) + (3 + i % 12) * 100);
  const one = { type: 1, rank: 7, score: 7, cards: [{ id: 10700, rank: 7, suit: 1 }] };
  const f = modelFixture({ performance, async fetch() {
    return Response.json({ ok: true, model, value: .5, ranked: [{ probability: 1, move: one }] });
  } }, { landlord: 1, cards });
  t.after(() => f.ctx.scope.dispose());
  f.receive(201021, { phase: 2, cur_seat_id: 1 });
  f.receive(201029, { seat: 1, spell_id: 100, is_use: true });
  f.advisor.enable(true);
  await flush();
  f.advisor.takeover(true, true, training ? concealedPassKey : undefined, training ? prepareExchangeRecovery : undefined);
  const prompt = (step, index = step) => f.receive(201030, {
    opt_seat: 1, opt_index: { high: 8, low: index }, opt_time: 20, opt_type: 3, spell_id: 100,
    options: [step], ...(step === 1 ? { targets: [0, 2] } : {}),
  });
  const transfer = (from, to, id, skill = 100) => f.receive(201005, {
    from_zone_info: { seat_id: from, zone_type: 201 }, to_zone_info: { seat_id: to, zone_type: 201 },
    spell_id: skill, card_num: 1, card_ids: [{ card_id: id }],
  });
  prompt(1);
  t.mock.timers.tick(1000);
  assert.deepEqual(f.sent, [201031], f.advisor.view().takeoverStatus);
  return { ...f, transfer, prompt };
}

test('训练专窗强易超时不重发，按实际牌张转移和全新的还牌、首出询问继续', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = await exchangeFixture(t);
  t.mock.timers.tick(20000);
  assert.equal(f.advisor.view().taking, true, f.advisor.view().takeoverStatus);
  f.refresh();
  f.prompt(1);
  assert.deepEqual(f.sent, [201031]);
  assert.deepEqual(f.messages[0].body.options, [0]);
  // The server may choose a different player than the previous local selection.
  f.transfer(2, 1, 41200);
  t.mock.timers.tick(3000);
  assert.deepEqual(f.sent, [201031]);
  f.prompt(2);
  t.mock.timers.tick(1000);
  assert.deepEqual(f.sent, [201031, 201031], f.advisor.view().takeoverStatus);
  assert.equal(f.advisor.view().recoveries, 1);
  t.mock.timers.tick(20000);
  f.transfer(1, 2, 11200);
  f.receive(201021, { phase: 202, cur_seat_id: 1 });
  assert.equal(f.advisor.view().taking, true);
  f.turn();
  await flush();
  t.mock.timers.tick(1200);
  assert.deepEqual(f.sent, [201031, 201031, 201002], f.advisor.view().takeoverStatus);
  assert.equal(f.advisor.view().recoveries, 2);
  assert.equal(f.advisor.view().plays, 1);
  t.mock.timers.tick(31000);
  assert.equal(f.advisor.view().taking, false);
});

test('强易超时仅限专窗，缺牌、错技能、已手动停、换连接、拒绝及换号均不能恢复', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reject = f => f.receive(201032, { result_id: 4 });
  for (const change of [null, () => {}, f => f.transfer(2, 1, 41200, 11),
    f => f.advisor.manual(), f => f.proxy.ConnId++, f => { f.player.id = 'another'; },
    f => f.receive(201026, { state_list: [{ seat:1, is_trust:true }] }),
    reject]) {
    const f = await exchangeFixture(t, !!change);
    if (change === reject) change(f);
    t.mock.timers.tick(20000);
    if (change !== reject) change?.(f);
    f.prompt(2);
    t.mock.timers.tick(1500);
    assert.deepEqual(f.sent, [201031], String(change));
    assert.equal(f.advisor.view().taking, false, String(change));
    f.ctx.scope.dispose();
  }
});

async function hiddenFixture(t, { practice = true, bluff = true, hidden = true } = {}) {
  const calls = [];
  const f = modelFixture({ performance, async fetch(url, options) {
    calls.push(options.method);
    return Response.json({ ok: true, model });
  } });
  t.after(() => f.ctx.scope.dispose());
  if (bluff) f.receive(201013, { notify_generals: [{ seat_id: 0, generals: [{ id: 8028, skills: [29] }] }] });
  f.advisor.enable(true);
  await flush();
  f.advisor.takeover(true, true, practice ? concealedPassKey : undefined);
  const cards = [10300, 20400, 30500, 40600, 10700].map(card_id => ({ card_id }));
  f.played({ cards, card_num: 5, hide_put: hidden, put_typ: 0, put_score: 0 });
  f.follow({ predecessor_cards: cards, predecessor_typ: 32, predecessor_score: hidden ? 7 : undefined });
  return { ...f, calls };
}

test('训练专窗只给核实过的蛊惑盖牌过牌，暗牌不进模型，同一询问只过一次', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = await hiddenFixture(t);
  const s = f.state.view();
  assert.equal(modelObservation(s), null);
  assert(concealedPassKey(s));
  for (const patch of [{ canPass: false }, { completeHand: false }, { trustee: true }, { turnSeat: 2 },
    { hand: [] }, { pending: true }, { challenge: null }, { challenge: { ...s.challenge, count: 4 } },
    { challenge: { ...s.challenge, cards: [{}] } }, { adviceTurn: { ...s.adviceTurn, reference: null } }])
    assert.equal(concealedPassKey({ ...s, ...patch }), null);
  f.refresh(); t.mock.timers.tick(810); assert.deepEqual(f.sent, []);
  f.refresh(); t.mock.timers.tick(90); f.refresh(); t.mock.timers.tick(1000);
  assert.deepEqual(f.calls, ['GET']);
  assert.deepEqual(f.sent, [201023]);
  assert.equal(f.advisor.view().taking, true);
  assert.equal(f.advisor.view().concealedPasses, 1);
});

test('普通接管、非蛊惑和缺失上手都不自动过牌，离桌或手动停止取消待发送动作', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const options of [{ practice: false }, { bluff: false }, { hidden: false }]) {
    const f = await hiddenFixture(t, options);
    t.mock.timers.tick(1100);
    assert.deepEqual(f.sent, []);
    assert.deepEqual(f.calls, ['GET']);
    assert.equal(f.advisor.view().taking, false);
  }
  for (const cancel of [f => f.advisor.manual(), f => f.table.dispose(), f => { f.proxy.ConnId++; },
    f => f.receive(201021, { phase: 203, cur_seat_id: 2 })]) {
    const f = await hiddenFixture(t);
    cancel(f); t.mock.timers.tick(1100);
    assert.deepEqual(f.sent, []);
    assert.deepEqual(f.calls, ['GET']);
  }
});
function fixture(balance = 20000, time = '16:00:00') {
  let stamp = Date.parse('2026-12-13T' + time + '+08:00'), id = '42', phase = 'idle', guard;
  const proxy = { ConnId: 42, ConnectedSucess1: true }, record = [], messages = [], snapshots = [];
  const scope = new ResourceScope();
  scope.interval = () => {};
  const ctx = { scope, notify: t => messages.push(t), native: { account: () => ({ id }) },
    game: { getScene: () => ({ SceneName: 'DouDiZhu2023Scene' }), getServerProxy: () => proxy } };
  const controls = { get canStartAutomatic() { return phase === 'idle'; }, get automaticPhase() { return phase; },
    startAutomatic(f) { guard = f; assert(f()); record.push('match'); phase = 'entering'; return true; },
    assignedTable: 123, cancelAutomatic() { record.push('cancel'); return true; } };
  const lobby = { actions: () => controls, happyBeans: () => balance };
  const settings = { enabled: false, taking: false, plays: 0, total: 0 };
  const advisor = { configure() {}, enable(on) { settings.enabled = settings.canTake = on; },
    serviceModel: () => settings.enabled ? model : null, view: () => ({ ...settings }),
    takeover(on, learned) { assert(learned); record.push('take'); settings.taking = on; } };
  const command = { run: true, model, generation: 'abc', ticket: 'r001-01', learned: true };
  const training = createPokerTraining(ctx, { advisor, lobby, automation: { view: () => ({ busy: false }) } },
    { now: () => stamp, download: async () => { record.push('get'); return Uint8Array.of(42); } });
  const adapter = { modelURL: 'http://127.0.0.1:17976', async exchange(data, bytes) {
    snapshots.push(data);
    if (bytes && data.end.closed) {
      record.push('saved');
      return { ...command, run: false, received: data.ticket };
    }
    return { ...command };
  } };
  assert(!training.connect({ ...adapter, modelURL: 'https://other.invalid' }));
  assert(training.connect(adapter));
  assert(!training.connect(adapter));
  const match = { account: id, proxy, connection: 42, tableId: 123, selfSeat: 1,
    seats: [1, 42, 55].map((clientId, id) => ({ id, clientId })) };
  return { training, record, messages, scope, snapshots, command, settings, proxy, controls, match, adapter, ctx,
    take: (m = match, a = controls) => training.takeTable(m, a), guarded: () => guard?.(),
    setBalance(n) { balance = n; }, setPhase(s) { phase = s; }, swap(value = '43') { id = value; },
    async tick(ms = 1500) { await flush(); stamp += ms; training.tick(); await flush(); } };
}

test('training starts one owned game below 20k but never trusts a different assignment or foreign connection', async t => {
  const f = fixture(19999); t.after(() => f.scope.dispose());
  await f.tick();
  assert.deepEqual(f.record, ['match']);
  assert(f.guarded());
  assert.equal(f.messages.length, 1);
  assert.equal(f.take({ ...f.match, connection: 3 }), null);
  assert.equal(f.take({ ...f.match, tableId: 4 }), null);
  assert.equal(f.take({ ...f.match, selfSeat: 0 }), null);
  assert.equal(f.take(f.match, {}), null);
  const own = f.take();
  assert.equal(f.take(), null);
  assert.equal(own.canReturn(), false);
  own.result({ seat: 2, result: 1, beans: -100 });
  assert.equal(own.canReturn(), false);
  f.settings.plays = 5;
  own.result({ seat: 1, result: 1, beans: -100 });
  own.result({ seat: 1, result: 0, beans: 200 });
  assert.equal(own.canReturn(), true);
  f.settings.taking = false;
  await f.tick(3000);
  assert.equal(f.training.view().end.beans, -100);
  assert.deepEqual(f.record, ['match', 'take', 'get']);
  own.close();
  await f.tick();
  assert.deepEqual(f.record, ['match', 'take', 'get', 'saved']);
  assert.equal(f.snapshots.at(-1).plays, 5);
  assert.equal(f.training.view().ticket, '');
  assert.equal(f.messages.length, 1);
  assert(!JSON.stringify(f.snapshots).includes('clientId'));
});
test('20k boundary and a new threshold crossing issue only the required alerts', async t => {
  const f = fixture(); t.after(() => f.scope.dispose());
  await f.tick(); assert.equal(f.messages.length, 0);
  for (const n of [19999, 19000, 19000, 20000, 10000]) { f.setBalance(n); await f.tick(1500); }
  assert.equal(f.messages.length, 2);
  assert.deepEqual(f.record, ['match']);
});
test('offline, midnight or unknown balance does not start a match and a stale ticket cannot match', async t => {
  for (const f of [fixture(0), fixture(null), fixture(100, '09:00:00')]) {
    t.after(() => f.scope.dispose()); await f.tick(); assert.deepEqual(f.record, []);
  }
  const f = fixture(30000, '23:59:55'); t.after(() => f.scope.dispose());
  await f.tick(); assert(f.guarded()); f.setPhase('queued');
  await f.tick(6000); assert(!f.guarded());
  await f.tick(); assert.deepEqual(f.record, ['match', 'cancel']);
});
test('manual stop, account switch, and disconnect do not rearm a game', async t => {
  for (const change of [f => f.swap(), f => f.proxy.ConnId++, f => f.scope.dispose()]) {
    const f = fixture(); t.after(() => f.scope.dispose());
    await f.tick(); const observer = f.take();
    change(f); assert(!f.guarded()); observer.result({ seat: 1, result: 1, beans: -100 });
    assert(!observer.canReturn()); assert.equal(f.training.view().ticket, '');
  }
  const f = fixture(); t.after(() => f.scope.dispose());
  await f.tick(); const own = f.take();
  own.manual(); own.result({ seat: 1, result: 0, beans: 46 }); assert(!own.canReturn());
  assert.match(f.training.view().blocked, /手动/);
});
test('同账号空闲大厅重连需稳定三秒，并作废迟到的旧指令，重新核验再匹配', async t => {
  const f = fixture(0); t.after(() => f.scope.dispose());
  await f.tick();
  const receive = f.adapter.exchange;
  let release;
  f.adapter.exchange = () => new Promise(resolve => { release = resolve; });
  await f.tick();
  f.proxy.ConnId++;
  f.setBalance(30000);
  await f.tick();
  await f.tick(2700);
  assert.equal(f.training.view().state, 'disconnected');
  await f.tick(400);
  assert.equal(f.training.view().state, 'lobby');
  f.adapter.exchange = receive;
  f.command.run = false;
  release({ ...f.command, run: true });
  await f.tick();
  await f.tick();
  assert.deepEqual(f.record, []);
  assert.equal(f.settings.enabled, false);
  f.command.run = true;
  await f.tick(); await f.tick();
  assert.deepEqual(f.record, ['match']);
});
test('短暂登出后原账号可恢复，出现其他账号、正在牌桌或已有对局时不自动续接', async t => {
  for (const cause of ['transient', 'foreign', 'table', 'assigned', 'otherPilot']) {
    const assigned = cause === 'assigned';
    const f = fixture(assigned ? 30000 : 0); t.after(() => f.scope.dispose());
    await f.tick();
    if (assigned) f.take();
    f.swap(cause === 'foreign' ? '43' : null);
    await f.tick();
    f.swap('42');
    f.setBalance(30000);
    if (cause === 'table') f.ctx.game.isInGame = () => true;
    if (cause === 'otherPilot') f.settings.taking = true;
    await f.tick();
    await f.tick(3100);
    await f.tick();
    assert.deepEqual(f.record, assigned ? ['match', 'take'] : cause === 'transient' ? ['match'] : [], cause);
    if (cause !== 'transient') assert.match(f.training.view().blocked, /连接/, cause);
  }
});
test('game IDs preserve 64 bits, official replay must agree with roster, seat result and payout', () => {
  const id = '18446744073709551615';
  assert.equal(recordingId({ high: -1, low: -1 }), id);
  assert.equal(settlementId({ protocol: { GameId: BigInt(id) } }), id);
  for (const n of [0, null, -1, Number(id), '18446744073709551616', '01']) assert.equal(recordingId(n), null);
  const body = new Map([[1, [47n]], [15, [175n]], [14, [BigInt(id)]],
    [5, [Uint8Array.of(8, 1, 32, 1, 224, 1, 99)]]]);
  const match = { seat: 1, result: 1, beans: 99, seats: [1, 42, 55].map((clientId, id) => ({ id, clientId })) };
  const r = { seatClientIds: new Map([[0, '1'], [1, '42'], [2, '55']]), events: [{ kind: 201005 }, { kind: 108023, body }] };
  assert(verifyPracticeReplay(r, match, id));
  assert(!verifyPracticeReplay(r, match, '1'));
  assert(!verifyPracticeReplay(r, { ...match, beans: 98 }, id));
  assert(!verifyPracticeReplay(r, { ...match, result: 0 }, id));
  r.seatClientIds.set(0, '123'); assert(!verifyPracticeReplay(r, match, id));
});
