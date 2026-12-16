import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { modelFixture } from './fixtures/poker-model.js';
import { checkedModelPlay } from '../src/plugins/poker-lobby/live/model-autoplay.js';
import { modelObservation } from '../src/plugins/poker-lobby/live/model-advisor.js';

const pause = () => new Promise(resolve => setImmediate(resolve));
const response = data => Response.json({ ok: true, model: 'test', ...data });
const face = id => ({ id, suit: Math.floor(id / 10000), rank: Math.floor(id / 100) % 100 });
const single = { type: 1, rank: 7, score: 7, cards: [face(30700)] };
const pass = { type: 0, rank: 0, score: 0, cards: [] };
const reply = move => ({ value: 0.6, ranked: [{ probability: 1, move }] });
const prompt = low => ({ opt_seat: 1, opt_time: 20, opt_index: { high: 8, low } });

async function start(t, settings = {}, answer = () => response(reply(single))) {
  const calls = [];
  const f = modelFixture({ performance, async fetch(url, opts) {
    if (opts.method === 'GET') return response();
    calls.push(JSON.parse(opts.body));
    return answer(opts);
  } }, settings);
  t.after(() => f.ctx.scope.dispose());
  f.advisor.enable(true);
  await pause();
  assert.equal(f.advisor.view().taking, false);
  f.advisor.takeover(true);
  assert.equal(f.advisor.view().taking, true);
  return { ...f, calls };
}

test('model-moves 同步自三国斗地主模型的纯 JS 规则，避免同名算法静默漂移', () => {
  const bytes = readFileSync(new URL('../src/plugins/poker-lobby/live/model-moves.js', import.meta.url), 'utf8');
  const digest = createHash('sha256').update(bytes.replaceAll('\r\n', '\n')).digest('hex');
  assert.equal(digest, '4d5fd50ef521d68884a6dcfa39c42856da6361d385fa26d9de552376c1354b23');
});

test('一次询问只发送一次，服务器拒绝后停止且不能靠重开再次发送', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = await start(t);
  f.turn();
  await pause();
  f.refresh();
  t.mock.timers.tick(800);
  assert.deepEqual(f.sent, []);
  t.mock.timers.tick(90);
  assert.deepEqual(f.sent, [201002]);
  assert.equal(f.advisor.view().plays, 1);
  assert.deepEqual(f.messages[0].body.putCards, [{ card_id: 30700, spell_num: 0, spell_suit: 0 }]);
  f.receive(201003, { result_id: 3 });
  assert.equal(f.advisor.view().taking, false);
  f.advisor.takeover(true);
  await pause();
  t.mock.timers.tick(1200);
  assert.deepEqual(f.sent, [201002]);
});

test('过牌只能跟牌，癞子混出走原生声明；模型无法伪造点数或强制领出', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = await start(t, {}, () => response(reply(pass)));
  f.played();
  f.follow();
  await pause();
  t.mock.timers.tick(1000);
  assert.deepEqual(f.sent, [201023]);
  const wild = { type: 2, rank: 4, score: 4,
    cards: [{ ...face(30700), wildSkill: 28, as: 4 }, face(10400)] };
  const g = await start(t, { wild: 30700 }, () => response(reply(wild)));
  g.turn();
  const input = modelObservation(g.state.view());
  assert.equal(checkedModelPlay(input, pass), null);
  assert.equal(checkedModelPlay({ ...input, requiredCardId: 20400 }, wild), null);
  for (const bad of [{ id: 10500 }, { suit: 4 }, { rank: 6 }, { virtual: true }, { as: 3 }, { wildSkill: 1 }]) {
    assert.equal(checkedModelPlay(input, { ...wild, cards: [{ ...wild.cards[0], ...bad }, face(10400)] }), null);
  }
  await pause();
  t.mock.timers.tick(1000);
  assert.deepEqual(g.sent, [201002]);
  assert.equal(g.messages[0].body.putCards[0].wild_num, 4);
});

test('连营按模型首选保留最小虚牌，只发一次已核对的技能请求', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const cards = [10400, 20500, 30600, 40700];
  const move = { type: 1005, rank: 7, score: 7, skill: 13,
    cards: [...cards.map(face), { ...face(10302), virtual: true }] };
  const f = await start(t, { skill: 13, cards }, () => response(reply(move)));
  f.turn();
  await pause();
  t.mock.timers.tick(1000);
  assert.deepEqual(f.sent, [201027], f.advisor.view().takeoverStatus);
  assert.equal(f.messages[0].body.spell_id, 13);
  assert.equal(f.messages[0].body.putCards.at(-1).spell_num, 3);
  f.receive(201028, { result_id: 0 });
  await pause();
  t.mock.timers.tick(1000);
  assert.deepEqual(f.sent, [201027]);
  assert.equal(f.calls.length, 1);
  assert.equal(f.advisor.view().taking, true);
});

test('选将仅预选并确认、叫牌、强易、拒绝加倍均走可见菜单，未知询问停手', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = await start(t);
  const run = (id, data) => { f.receive(id, data); t.mock.timers.tick(1000); };
  run(201021, { phase: 101 });
  run(201006, { ...prompt(1), general_ids: [8000, 8012, 8001] });
  assert.deepEqual(f.sent, [201007, 201010]);
  assert.deepEqual(f.messages.at(-1).body.general_ids, [8012]);
  run(201011, { result_id: 0 });
  run(201014, { ...prompt(2), grab_times: 1 });
  assert.equal(f.messages.at(-1).body.grab, 0);
  run(201016, { result_id: 0 });
  run(201019, { identities: [{ seat_id: 1, identity_type: 1 }] });
  run(201030, { ...prompt(3), opt_type: 3, spell_id: 100, options: [1], targets: [2] });
  assert.deepEqual(f.messages.at(-1).body.options, [2], f.advisor.view().takeoverStatus);
  run(201032, { result_id: 0 });
  run(201030, { ...prompt(4), opt_type: 3, spell_id: 100, options: [2] });
  assert.deepEqual(f.messages.at(-1).body.options, [30700]);
  run(201032, { result_id: 0 });
  run(201030, { ...prompt(5), opt_type: 6, options: [0, 1] });
  assert.deepEqual(f.messages.at(-1).body.options, [0]);
  run(201032, { result_id: 0 });
  run(201030, { ...prompt(6), opt_type: 9, spell_id: 1900 });
  assert.equal(f.advisor.view().taking, false);
  assert.deepEqual(f.sent, [201007, 201010, 201015, 201031, 201031, 201031]);
  assert.equal(f.calls.length, 0);
});

test('停止、断线、手动操作、接管冲突、换号、失效或被篡改的候选绝不出牌', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const change of [
    f => f.advisor.takeover(false), f => f.advisor.enable(false), f => f.ctx.scope.dispose(),
    f => f.table.dispose(), f => f.advisor.manual(), f => { f.proxy.ConnectedSucess1 = false; },
    f => { f.proxy.ConnId = 50; }, f => { f.player.id = 'switched'; }, f => { f.player.replay = true; },
    f => { f.room.IsGameStart = false; }, f => { f.proxy.CacheStarted = true; },
    f => f.state.toggleCard(10400), f => f.advisor.onTableEvent('end', {}, 1),
    f => f.advisor.onTableEvent('trustee', { seat: 1, enabled: true }, 1),
    f => f.advisor.onTableEvent('prompt-expired', {}, 1),
    f => f.receive(201020, { current_multiplier: 8 }),
    f => f.turn({ opt_seat: 2 }), f => { f.conflict = true; },
  ]) {
    let f;
    f = await start(t, { managed: () => f?.conflict === true });
    f.turn();
    await pause();
    change(f);
    t.mock.timers.tick(1000);
    assert.deepEqual(f.sent, [], String(change));
    assert.equal(f.advisor.view().taking, false, String(change));
    f.ctx.scope.dispose();
  }
  for (const data of [{ ...reply(single), model: 'different' }, reply({ ...single, score: 5 }),
    reply({ ...single, type: 31 }), reply({ ...single, skill: 21 }), reply({ ...single, extra: 1 })]) {
    const f = await start(t, {}, () => response(data));
    f.turn();
    await pause();
    t.mock.timers.tick(1000);
    assert.deepEqual(f.sent, []);
    assert.equal(f.advisor.view().taking, false);
  }
});

test('迟到、超时或切换回合前的回包都不会授权提交', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const late of [false, true]) {
    let resolve;
    const f = await start(t, {}, () => new Promise(done => { resolve = done; }));
    f.turn();
    await pause();
    const replyFirst = resolve;
    if (late) t.mock.timers.tick(5200);
    else f.turn();
    replyFirst(response(reply(single)));
    resolve(response(reply(single)));
    await pause();
    t.mock.timers.tick(1200);
    assert.equal(f.advisor.view().taking, false);
    assert.deepEqual(f.sent, []);
  }
});
