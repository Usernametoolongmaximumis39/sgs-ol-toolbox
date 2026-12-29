import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { modelFixture } from './fixtures/poker-model.js';
import { openingOrder, weightBytes } from '../src/plugins/poker-lobby/live/opening-weights.js';
import { auctionEstimate, openingBid, pickOpening, openingFeatures } from '../src/plugins/poker-lobby/live/opening-model.js';
import { openingChoice } from '../src/plugins/poker-lobby/live/model-autoplay.js';
import { createModelPilot } from '../src/plugins/poker-lobby/live/model-pilot.js';

const ids = [11000, 10300, 21200, 41100, 10900, 41200, 21400, 10400, 51700, 30500, 41500, 21500, 21100, 30600, 40900, 20800, 31400];
const face = id => ({ id, suit: Math.floor(id / 10000), rank: Math.floor(id / 100) % 100 });
const hand = ids.map(face);
const bid = { selfSeat: 1, completeHand: true, hand, phase: 103, seats: [{ id: 1, generalId: 8008 }],
  bidding: { seat: 1, grab: true }, decision: { key: 'g', kind: 'bid', options: [{ id: 0 }, { id: 1 }] } };
const general = { selfSeat: 1, decision: { key: 'k', kind: 'general', options: [8000, 8012, 8008].map(id => ({ id })) } };
const prompt = low => ({ opt_seat: 1, opt_time: 20, opt_index: { high: 4, low } });

test('云端连打仅下调孙策到太史慈之后，其他武将和训练专窗保留原顺序', () => {
  const sun = 8039, after = 8031;
  const expected = openingOrder.filter(id => id !== sun);
  expected.splice(expected.indexOf(after) + 1, 0, sun);
  assert.equal(expected.indexOf(sun) + 1, 16);
  const choose = (ids, cloud) => openingChoice({ ...general,
    decision: { ...general.decision, options: ids.map(id => ({ id })) } }, true, cloud).id;
  for (const [i, id] of openingOrder.entries()) {
    for (const other of openingOrder.slice(i + 1)) {
      const pair = [other, id];
      assert.equal(choose(pair, false), id);
      assert.equal(choose(pair, true), expected.find(h => pair.includes(h)));
    }
  }
  assert.equal(choose([8040, sun, 8027], true), sun);
  assert.equal(choose([8046, sun, 8041], true), 8041);
  assert.equal(choose([sun, 8003, 8008], true), 8008);
  assert.equal(openingChoice({ ...general, decision: { ...general.decision,
    options: [{ id: sun }, { id: 8041, enabled: false }, { id: 8040 }] } }, true, true).id, sun);
  for (const list of [[], [sun, sun], [sun, 8049]]) assert.equal(pickOpening(list, true), null);
  assert.deepEqual(openingChoice(bid, true, true), openingChoice(bid, true));
});

test('云端自动连打收到孙策、赵云、钟会时，预选和确认都发赵云且只发一次', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = modelFixture({ performance }, { createAdvisor(ctx, managed) {
    const pilot = createModelPilot(ctx, managed, () => {}, () => null, () => false);
    return { onTableEvent: pilot.event, attach(scope, read, controls) {
      pilot.attach(scope, controls);
      return pilot.observe;
    }, start: () => pilot.begin('fixture', true) };
  } });
  t.after(() => f.ctx.scope.dispose());
  assert.ok(f.advisor.start());
  f.receive(201021, { phase: 101 });
  f.receive(201006, { ...prompt(7), general_ids: [8039, 8003, 8046] });
  f.refresh();
  t.mock.timers.tick(1000);
  f.refresh();
  t.mock.timers.tick(1000);
  assert.deepEqual(f.sent, [201007, 201010]);
  assert.deepEqual(f.messages.map(m => m.body.general_ids), [[8003], [8003]]);
});

test('自弈开局仅依赖固化参数、本人候选与十七张手牌，普通模式保持原选择', () => {
  assert.equal(createHash('sha256').update(Buffer.from(weightBytes, 'base64')).digest('hex'),
    '3cb5aea1e935018132e22e8d48807504db7aef86ee42c0bd02ce2f6c1234c541');
  assert.equal(new Set(openingOrder).size, 46);
  assert.equal(openingChoice(general).id, 8012);
  assert.equal(openingChoice(general, true).id, 8008);
  assert.equal(openingChoice(bid).id, 0);
  assert.equal(openingChoice(bid, true).id, 1);
  assert.equal(openingChoice(bid, 'yes').id, 0);
  assert.equal(openingChoice({ ...bid, seats: [{ id: 1, generalId: 8008 }, { id: 0,
    get hand() { throw Error('其他席手牌'); } }] }, true).id, 1);
  assert.ok(Math.abs(auctionEstimate(8008, hand).gap - 0.12326601042190577) < 1e-10);
  assert.deepEqual(openingFeatures(8008, hand), openingFeatures(8008, hand.toReversed()));
  assert.equal(openingBid(8008, hand, false), true);
  assert.equal(openingBid(8008, hand, true), true);
  const decline = [10300, 20400, 30500, 40600, 30700, 10800, 20900, 41000, 31100, 31200, 31300, 41400, 11500, 21500, 31500, 51600, 51700].map(face);
  assert.equal(openingBid(8008, decline, true), false);
});

test('开局菜单受限、选择变化或缺少牌面时拒绝推断', () => {
  for (const list of [[], [8008, 8008], [7999], [8049]]) assert.equal(pickOpening(list), null);
  assert.equal(openingBid(8008, hand, null), null);
  for (const bad of [hand.slice(1), [...hand, face(51700)], [...hand.slice(1), hand[1]], [null, ...hand.slice(1)],
    ...[{ rank: 17, suit: 1 }, { rank: 2, suit: 1 }, { wildSkill: 7 }, { hidden: true }, { virtual: true }]
      .map(k => [{ ...hand[0], ...k }, ...hand.slice(1)])]) {
    assert.equal(openingChoice({ ...bid, hand: bad }, true), null);
  }
  for (const change of [{ seats: [] }, { completeHand: false }, { phase: 202 }, { pending: true },
    { bidding: { seat: 0, grab: true } }, { decision: { ...bid.decision, options: [{ id: 0 }, { id: 1, enabled: false }] } }]) {
    assert.equal(openingChoice({ ...bid, ...change }, true), null);
  }
  assert.equal(openingChoice({ ...general, decision: { ...general.decision, options: [{ id: 8012 }, { id: 8008, enabled: false }] } }, true).id, 8012);
});

test('仅本局启用自弈选将和叫抢，走可见询问且不向出牌服务发送开局数据', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [];
  const f = modelFixture({ performance, async fetch(url, opts) {
    calls.push(opts.method);
    return Response.json({ ok: true, model: 'test' });
  } }, { skill: 9, cards: ids });
  t.after(() => f.ctx.scope.dispose());
  f.advisor.enable(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.advisor.view().learned, false);
  f.advisor.takeover(true, true);
  assert.equal(f.advisor.view().learned, true);
  const run = (id, data) => { f.receive(id, data); t.mock.timers.tick(1000); };
  run(201021, { phase: 101 });
  run(201006, { ...prompt(7), general_ids: [8000, 8012, 8008] });
  assert.deepEqual(f.sent, [201007, 201010]);
  assert.deepEqual(f.messages.at(-1).body.general_ids, [8008]);
  run(201011, { result_id: 0 });
  run(201013, { notify_generals: [{ seat_id: 1, generals: [{ id: 8008, skills: [9] }] }] });
  run(201014, { ...prompt(8), grab_times: 1 });
  assert.deepEqual(f.sent, [201007, 201010, 201015], f.advisor.view().takeoverStatus);
  assert.equal(f.messages.at(-1).body.grab, 1);
  assert.deepEqual(calls, ['GET']);
  run(201016, { result_id: 0 });
  f.advisor.takeover(false);
  assert.equal(f.advisor.view().learned, false);
  f.advisor.takeover(true);
  assert.equal(f.advisor.view().learned, false);
  assert.equal(f.advisor.view().taking, true);
});
