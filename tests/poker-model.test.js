import assert from 'node:assert/strict';
import test from 'node:test';
import { modelFixture } from './fixtures/poker-model.js';
import { modelObservation, DEFAULT_MODEL_URL } from '../src/plugins/poker-lobby/live/training-advisor.js';

const sleep = () => new Promise(resolve => setImmediate(resolve));
const response = data => Response.json({ ok: true, model: 'test', ...data });
const result = { value: 0.615, ranked: [
  { probability: 0.75, move: { type: 1, cards: [{ id: 30700, rank: 7 }] } },
  { probability: 0.25, move: { type: 0, cards: [] } },
] };
function start(t, answer = () => response(result)) {
  const calls = [];
  const table = modelFixture({ performance, async fetch(url, options) {
    calls.push({ url, ...options });
    return options.method === 'GET' ? response() : answer(options);
  } });
  t.after(() => table.ctx.scope.dispose());
  return { ...table, calls };
}

test('本次手动启用才分析，连接测试只查健康；身份、暗牌和询问令牌不出端', async t => {
  const f = start(t);
  f.played();
  f.follow();
  const key = 'A-valid-test-code';
  f.advisor.configure('http://192.168.0.10:17975/', key);
  assert.equal(f.advisor.view().plainLan, true);
  assert.equal(f.calls.length, 0);
  f.advisor.check();
  await sleep();
  assert.deepEqual(f.calls.map(c => c.method), ['GET']);
  assert.equal(f.advisor.view().enabled, false);
  f.advisor.enable(true);
  await sleep();
  f.refresh();
  assert.deepEqual(f.calls.map(c => c.method), ['GET', 'GET', 'POST']);
  for (const call of f.calls) {
    assert.equal(call.headers.Authorization, 'Bearer ' + key);
    assert.equal(call.credentials, 'omit');
    assert.equal(call.redirect, 'error');
    assert.equal(call.referrerPolicy, 'no-referrer');
    assert.equal(call.mode, 'cors');
    assert.equal(call.cache, 'no-store');
    assert.equal(call.url.includes(key), false);
  }
  const request = f.calls.at(-1);
  assert.equal(request.url, 'http://192.168.0.10:17975/v1/evaluate');
  assert.doesNotMatch(request.body, /7890123|217500000|SecretName|31300|999991|HiddenData|valid-test-code/);
  const input = JSON.parse(request.body);
  assert.deepEqual(input.heroes, [1, 2, 3]);
  assert.deepEqual(input.counts, [20, 5, 17]);
  assert.equal(input.hand.length, 5);
  assert.deepEqual(input.previous, { type: 1, score: 3, rank: 3, cards: [{ id: 10300, rank: 3, suit: 1 }] });
  assert.deepEqual(input.history, [{ seat: 0, type: 1, rank: 3, size: 1, ranks: [3] }]);
  assert.deepEqual(input.visibleRanks, [[], [], []]);
  assert.equal(input.remaining[4], 2);
  assert.equal(input.remaining[3], 3);
  assert.equal(input.next, 2);
  assert.equal(f.advisor.view().value, '61.5%');
  assert.deepEqual(f.advisor.view().choices.map(c => c.cards || c.title), ['♣7', '不出']);
  assert.deepEqual(f.sent, []);
  f.advisor.configure(DEFAULT_MODEL_URL, '');
  assert.equal(f.advisor.view().enabled, false);
  assert.equal(f.advisor.view().choices, undefined);
  f.turn();
  assert.equal(f.calls.length, 3);
});

test('缺牌权、未公开的上手、隐藏的出牌编号和非本人询问均不投影', async t => {
  const f = start(t);
  f.advisor.enable(true);
  await sleep();
  f.follow();
  assert.match(f.advisor.view().status, /暂不分析/);
  f.played({ hide_put: true });
  f.follow();
  f.played();
  f.follow({ predecessor_score: undefined });
  f.follow({ predecessor_score: 10 });
  f.turn({ predecessor_seat_id: 2 });
  f.follow({ predecessor_cards: [{ card_id: 31300 }] });
  f.turn({ opt_seat: 2 });
  assert.equal(f.transport.canAdvise(), false);
  f.player.replay = true;
  f.turn();
  f.player.replay = false;
  f.player.id = 'other';
  f.turn();
  assert.deepEqual(f.calls.map(c => c.method), ['GET']);
  assert.equal(f.advisor.view().enabled, false);
  assert.deepEqual(f.advisor.settings(), { url: DEFAULT_MODEL_URL, token: '' });
  assert.deepEqual(f.sent, []);
});

test('遗计收回公开炸弹后仍按原出牌跟牌，暗牌、未知移出和不符的询问均暂停', t => {
  const ids = [10500, 20500, 30500, 40500];
  const cards = ids.map(card_id => ({ card_id }));
  function verify({ hidden, move = cards, skill = 18, fields, count = 4, again } = {}) {
    const f = start(t);
    f.played({ seat_id: 2, cards, put_typ: 9000, put_score: 40005, card_num: 4, hide_put: !!hidden });
    const back = (list, n) => f.receive(201005, { from_zone_info: { seat_id: 2, zone_type: 204 },
      to_zone_info: { seat_id: 2, zone_type: 201 }, spell_id: skill, card_num: n, card_ids: list });
    back(move, count);
    if (again) back(again, again.length);
    f.follow({ predecessor_seat_id: 2, predecessor_cards: cards.slice().reverse(), predecessor_typ: 9000,
      predecessor_score: 40005, ...fields });
    return modelObservation(f.state.view());
  }
  const observation = verify();
  assert.equal(observation?.previousSeat, 2);
  assert.equal(observation.previous.score, 40005);
  assert.deepEqual(observation.previous.cards.map(c => c.id), ids);
  assert.equal(verify({ count: 2, move: cards.slice(0, 2), again: cards.slice(2) })?.previous.type, 9000);
  assert.equal(verify({ hidden: true }), null);
  assert.equal(verify({ move: cards.slice(1) }), null);
  assert.equal(verify({ move: [...cards.slice(1), cards[1]] }), null);
  assert.equal(verify({ skill: 0 }), null);
  assert.equal(verify({ count: 1, move: cards.slice(0, 1), again: [{ card_id: 0 }] }), null);
  assert.equal(verify({ fields: { predecessor_cards: [...cards.slice(1), { card_id: 10900 }] } }), null);
  assert.equal(verify({ fields: { predecessor_typ: 4 } }), null);
  assert.equal(verify({ fields: { predecessor_score: 40006 } }), null);
});

test('明牌只取点数，换座按显示顺序，出牌技和领出约束按本席当前标记', t => {
  const f = start(t);
  f.receive(201038, { infos: [{ seat: 0, show_seat: 2 }, { seat: 2, show_seat: 0 }] });
  f.state.receive('visible-hand', { seat: 0, cards: [{ id: 20900, rank: 9, suit: 2 }], remembered: true });
  f.state.receive('visible-hand', { seat: 2, cards: [{ id: 30800, rank: 8, suit: 3 }], skill: 49 });
  f.turn();
  const s = f.state.view();
  s.seats[1].generalId = 8017;
  s.seats[1].skillStates = [{ id: 100018, cards: [10400] }];
  s.skills = [{ id: 18, enabled: true }, { id: 21, enabled: true }];
  const input = modelObservation(s);
  assert.equal(input.next, 0);
  assert.equal(input.previous, null);
  assert.equal(input.previousSeat, null);
  assert.equal(input.canPass, false);
  assert.deepEqual(input.visibleRanks, [[], [], [8]]);
  assert.doesNotMatch(JSON.stringify(input), /20900|30800/);
  assert.deepEqual(input.allowedSkills, [18]);
  assert.equal(input.hand.find(c => c.id === 10400).yiji, true);
  s.seats[1].skillStates = [{ id: 100022, cards: [10400] }];
  assert.equal(modelObservation(s).requiredCardId, 10400);
  assert.equal(modelObservation({ ...s, hand: s.hand.slice(1) }), null);
  assert.equal(modelObservation({ ...s, trustee: true }), null);
  assert.equal(modelObservation({ ...s, pending: true }), null);
});

test('公开底牌仅在地主仍持有且与公开授牌相符时发送点数，未知移出后失效', t => {
  const f = start(t);
  const cards = [10600, 30600, 40400].map(id => ({ id, rank: id / 100 % 100, suit: Math.floor(id / 10000) }));
  f.state.receive('move', { from: { zone: 104 }, to: { seat: 0, zone: 201 }, cards, count: 3 });
  f.turn();
  const view = () => modelObservation(f.state.view());
  assert.deepEqual(view().visibleRanks, [[6, 6, 4], [], []]);
  assert.doesNotMatch(JSON.stringify(view()), /10600|30600|40400/);
  const s = f.state.view();
  const landlord = s.seats.find(p => p.id === 0);
  landlord.visibleHand = [...landlord.visibleHand, ...landlord.visibleHand];
  assert.deepEqual(modelObservation(s).visibleRanks[0], [6, 6, 4]);
  s.bottom = [{ ...cards[0], suit: 2 }];
  assert.deepEqual(modelObservation(s).visibleRanks[0], []);
  f.state.receive('move', { from: { seat: 0, zone: 201 }, to: { zone: 204 }, cards: [cards[0]], count: 1 });
  assert.deepEqual(view().visibleRanks[0], [6, 4]);
  f.state.receive('move', { from: { seat: 0, zone: 201 }, to: { zone: 204 }, cards: [], count: 1 });
  assert.deepEqual(view().visibleRanks[0], []);
});

test('刚烈归还的公开 A 在另一张牌打出后仍按点数可见，暗牌、来源不符和不明离手均清除', t => {
  const pair = [{ card_id: 11400 }, { card_id: 31400 }];
  function position(hide = false, card = pair[0]) {
    const f = start(t);
    f.played({ seat_id: 2, cards: pair, put_typ: 2, put_score: 14, card_num: 2, hide_put: hide });
    f.receive(201005, { from_zone_info: { seat_id: 2, zone_type: 204 }, to_zone_info: { seat_id: 2, zone_type: 201 },
      spell_id: 16, card_num: 1, card_ids: [card] });
    f.played({ seat_id: 2, cards: [{ card_id: 11300 }], put_typ: 1, put_score: 13 });
    f.turn();
    return f;
  }
  const read = f => modelObservation(f.state.view()).visibleRanks[2];
  const f = position();
  assert.deepEqual(read(f), [14]);
  assert.doesNotMatch(JSON.stringify(modelObservation(f.state.view())), /11400|31400/);
  assert.deepEqual(read(position(true)), []);
  assert.deepEqual(read(position(false, { card_id: 31401 })), []);
  assert.deepEqual(read(position(false, { card_id: 11400, num: 8 })), []);
  f.state.receive('move', { from: { seat: 2, zone: 201 }, to: { zone: 204 }, cards: [], count: 1 });
  assert.deepEqual(read(f), []);
  const g = position();
  g.played({ seat_id: 2, cards: [pair[0]], put_typ: 1, put_score: 14 });
  g.turn();
  assert.deepEqual(read(g), []);
});

test('迟来的回包不覆盖新手，关桌和停用中止连接', async t => {
  const replies = [];
  const f = start(t, () => new Promise(resolve => replies.push(resolve)));
  f.played();
  f.follow();
  f.advisor.enable(true);
  await sleep();
  const old = f.calls.at(-1).signal;
  f.turn();
  assert.equal(old.aborted, true);
  replies[1](response({ value: 0.2, ranked: [result.ranked[0]] }));
  await sleep();
  replies[0](response(result));
  await sleep();
  assert.equal(f.advisor.view().value, '20.0%');
  f.turn();
  const next = f.calls.at(-1).signal;
  f.table.dispose();
  assert.equal(next.aborted, true);
  assert.equal(f.advisor.view().choices, undefined);
  f.ctx.scope.dispose();
  f.advisor.enable(true);
  assert.equal(f.advisor.view().enabled, false);
  assert.deepEqual(f.sent, []);
});

test('拒绝地址中的凭据、路径和非内网 HTTP，拒绝不在手中的建议及未授权技能', async t => {
  const f = start(t, () => response({ value: 1, ranked: [
    { probability: 1, move: { type: 1, cards: [{ id: 31300 }] } },
  ] }));
  f.turn();
  for (const url of ['http://example.org', 'file:///C:/', 'https://abc@host', 'https://host/path', 'https://host/?secret=1']) {
    f.advisor.configure(url, '');
    f.advisor.enable(true);
    assert.equal(f.advisor.view().enabled, false);
    assert.equal(f.advisor.view().error, true);
  }
  assert.equal(f.calls.length, 0);
  f.advisor.configure('https://example.org:17975', '');
  f.advisor.enable(true);
  await sleep();
  assert.match(f.advisor.view().status, /与当前手牌不符/);
  assert.equal(f.advisor.view().choices, undefined);
  assert.equal(f.calls[1].headers.Authorization, undefined);
  const g = start(t, () => response({ value: 1, ranked: [
    { probability: 1, move: { type: 1, skill: 13, cards: [{ id: 10400 }] } },
  ] }));
  g.turn();
  g.advisor.enable(true);
  await sleep();
  assert.equal(g.advisor.view().error, true);
  assert.deepEqual(g.sent, []);
});

test('cloud settlement retries without a replay list and rejects retired file routes', async () => {
  const { deliveryQueue } = await import('../src/plugins/poker-lobby/live/cloud-delivery.js');
  const { cloudCall } = await import('../src/plugins/poker-lobby/live/cloud-records.js');
  const token = 'a'.repeat(64), calls = [], store = new Map();
  const end = { kind:'end', game:'1234567890123456701', result:1, award:50 };
  const key = 'sgs:cloud:end:official:0000000405';
  store.set(key, JSON.stringify({id:'table',seq:3,end}));
  const ctx = {window:{
    localStorage:{getItem:k=>store.get(k),removeItem:k=>store.delete(k)},
    async fetch(url, options) {
      const route = url.split('/').pop();
      calls.push([route,JSON.parse(options.body)]);
      return {ok:true,status:200,json:async()=>route==='append' ? {seq:3} :
        {self:'0000000405',channel:'official',current:calls.length===1 ? {id:'table',seq:2} : null}};
    }
  }};
  const queue = deliveryQueue(ctx,token,405,'official',()=>true,()=>{});
  try {
    await queue.sync();
    assert.equal(store.has(key),false);
    for (const route of ['link','upload']) await assert.rejects(cloudCall(ctx,token,route,[]),/接口无效/);
    assert.deepEqual(calls,[['status',[]],['append',['table',3,end]],['status',[]]]);
  } finally { queue.close(); }
});
