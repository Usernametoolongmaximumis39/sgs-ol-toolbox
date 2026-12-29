import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { connectPoker } from '../src/plugins/poker-lobby/live/local-connection.js';

const server = 'a'.repeat(32), client = 'b'.repeat(32);
const ticket = 'sgspoker1.31234.' + server + '.' + client;
const hello = { type: 'hello', proof: server };
const health = { version: 'XS4.5-20261226-r1', model: 'xs4-f5c8122a3d27280e', modelVersion: 'v4.5', modelScheme: 'B' };
const welcome = { type: 'ready', health };
const reply = (id, result) => ({ id, ok: true, result });

function fixture(t) {
  const window = new EventTarget(), scope = new ResourceScope();
  const sockets = [], messages = [];
  window.WebSocket = class {
    constructor(url, protocol) {
      Object.assign(this, { url, protocol, sent: [], closed: 0, readyState: 1, bufferedAmount: 0 });
      sockets.push(this);
    }
    send(data) { this.sent.push(JSON.parse(data)); }
    receive(data) { this.onmessage({ data: JSON.stringify(data) }); }
    close() { this.closed++; this.readyState = 3; this.onclose?.(); }
  };
  t.after(() => scope.dispose());
  const connect = (input = ticket) => connectPoker({ window, scope }, input, message => messages.push(message));
  const pair = async () => {
    const channel = connect(), socket = sockets.at(-1);
    socket.receive(hello);
    socket.receive(welcome);
    assert.deepEqual(await channel.ready, health);
    return { channel, socket };
  };
  return { window, scope, sockets, messages, connect, pair };
}

test('本机推理只接受本次完整票据，连接固定回环地址，服务端先出示证明', async t => {
  const f = fixture(t);
  for (const invalid of [null, '', ticket.replace('31234', '1023'), ticket.replace('31234', '65536'),
    ticket.replace('31234', 'example.com:31234'), ticket + '/x', ticket.slice(0, -1), ticket.replace('sgspoker1', 'sgscli1')]) {
    assert.throws(() => f.connect(invalid), /完整配对码/);
  }
  assert.equal(f.sockets.length, 0);
  const channel = f.connect('  ' + ticket + '\n'), socket = f.sockets[0];
  assert.equal(socket.url, 'ws://127.0.0.1:31234/sgs/poker/v1');
  assert.equal(socket.protocol, 'sgs-poker-v1');
  assert.deepEqual(socket.sent, []);
  socket.receive(hello);
  assert.deepEqual(socket.sent, [{ type: 'pair', proof: client }]);
  await assert.rejects(channel.request('pick', []));
  assert.equal(socket.sent.length, 1);
  socket.receive(welcome);
  assert.deepEqual(await channel.ready, health);
  channel.close();
  channel.close();
  assert.equal(socket.closed, 1);
  assert.deepEqual(f.messages, []);
  assert.equal(f.scope.cleanups.length, 0);
});

test('拒绝错误子协议、证明、非预期或超大握手，错误不会回显服务或配对信息', async t => {
  const f = fixture(t);
  for (const invalid of [
    s => { s.protocol = ''; s.receive(hello); },
    s => s.receive({ ...hello, proof: 'wrong' }),
    s => s.receive(welcome),
    s => s.receive({ ...hello, name: ticket }),
    s => s.onmessage({ data: '密'.repeat(400) }),
    s => { s.receive(hello); s.receive(hello); },
    s => { s.receive(hello); s.receive({ ...welcome, health: { ...health, modelScheme: 'X' } }); },
    s => { s.receive(hello); s.receive({ ...welcome, health: { ...health, version: 'https://example.com/' } }); },
  ]) {
    const channel = f.connect(), socket = f.sockets.at(-1);
    invalid(socket);
    await assert.rejects(channel.ready, /配对失败|响应无效/);
    assert.equal(socket.closed, 1);
    assert.equal(f.messages.length, f.sockets.length);
    assert.ok(socket.sent.length <= 1);
  }
  assert.deepEqual(f.sockets.slice(0, 5).map(s => s.sent.length), [0, 0, 0, 0, 0]);
  assert.doesNotMatch(f.messages.join(''), /https?:|127\.0|sgspoker|aaaaa|bbbbb/);
  f.window.WebSocket = class { constructor() { throw Error(ticket); } };
  assert.throws(() => f.connect(), e => /配对失败/.test(e.message) && !e.message.includes(ticket));
});

test('握手超时只通知一次，成功后撤销计时', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(t);
  const a = f.connect();
  const b = await f.pair();
  t.mock.timers.tick(12001);
  await assert.rejects(a.ready, /配对失败/);
  assert.equal(f.sockets[0].closed, 1);
  assert.equal(b.socket.closed, 0);
  assert.equal(f.messages.length, 1);
});

test('请求编号连续，乱序响应按编号分发，不支持只拒绝当前手，撤销后的回包不会串手', async t => {
  const f = fixture(t);
  const { channel, socket } = await f.pair();
  const before = AbortSignal.abort();
  await assert.rejects(channel.request('pick', [], 0, before), { name: 'AbortError' });
  await assert.rejects(channel.request('status', {}), /参数/);
  await assert.rejects(channel.request('pick', [], -1), /参数/);
  await assert.rejects(channel.request('play', { hand: '测'.repeat(45000) }), /过大/);
  const controller = new AbortController();
  const first = channel.request('pick', [8001, 8002, 8003], 0, controller.signal);
  const second = channel.request('bid', { general: 8002 });
  controller.abort();
  await assert.rejects(first, { name: 'AbortError' });
  const third = channel.request('opening', { bidOrder: 1 });
  const fourth = channel.request('play', { hand: [] }, 2);
  assert.deepEqual(socket.sent.slice(1), [
    { id: 1, op: 'pick', q: [8001, 8002, 8003], changed: 0 },
    { id: 2, op: 'bid', q: { general: 8002 }, changed: 0 },
    { id: 3, op: 'opening', q: { bidOrder: 1 }, changed: 0 },
    { id: 4, op: 'play', q: { hand: [] }, changed: 2 },
  ]);
  socket.receive(reply(3, { id: 8001 }));
  socket.receive(reply(1, { id: 8003 }));
  socket.receive({ id: 2, ok: false, error: 'UNSUPPORTED' });
  socket.receive(reply(4, { move: { type: 0 } }));
  assert.deepEqual(await third, { id: 8001 });
  await assert.rejects(second, { code: 'UNSUPPORTED' });
  assert.deepEqual(await fourth, { move: { type: 0 } });
  assert.equal(socket.closed, 0);
  assert.deepEqual(f.messages, []);
  socket.receive(reply(1, { id: 8003 }));
  assert.equal(socket.closed, 1);
  assert.equal(f.messages.length, 1);
});

test('未知、超大和非文本响应及连接中断会拒绝全部在途请求，后续事件无效', async t => {
  const f = fixture(t);
  for (const invalid of [
    s => s.receive(reply(9, {})), s => s.receive(reply('1', {})), s => s.receive(reply(1, null)),
    s => s.receive({ id: 1, ok: false, error: ticket }), s => s.receive({ ...reply(1, {}), extra: true }),
    s => s.onmessage({ data: '{' }), s => s.onmessage({ data: new Uint8Array(1) }),
    s => s.receive(reply(1, { label: '密'.repeat(22000) })),
    s => s.onerror(Error(ticket)), s => s.onclose({ reason: ticket }),
    () => f.window.dispatchEvent(new Event('pagehide')),
  ]) {
    const { channel, socket } = await f.pair();
    const pending = [channel.request('pick', []), channel.request('play', {})];
    const late = socket.onmessage;
    invalid(socket);
    late({ data: JSON.stringify(reply(1, {})) });
    for (const job of pending) await assert.rejects(job, /响应无效|连接已断开/);
    await assert.rejects(channel.request('bid', {}), /断开/);
    assert.equal(socket.closed, 1);
    assert.equal(f.messages.length, f.sockets.length);
    assert.equal(f.scope.cleanups.length, 0);
  }
  assert.ok(f.messages.every(message => !message.includes(ticket)));
});

test('手动关闭或卸载会释放握手和请求，无错误通知；发送失败隐藏底层错误', async t => {
  const f = fixture(t);
  const starting = f.connect();
  starting.close();
  await assert.rejects(starting.ready, /断开/);
  const a = await f.pair();
  const job = a.channel.request('pick', []);
  a.channel.close();
  await assert.rejects(job, /断开/);
  const b = await f.pair();
  b.socket.send = () => { throw Error(ticket); };
  await assert.rejects(b.channel.request('play', {}), /断开/);
  assert.equal(f.messages.length, 1);
  assert.ok(!f.messages[0].includes(ticket));
  const c = await f.pair();
  const pending = c.channel.request('play', {});
  f.scope.dispose();
  await assert.rejects(pending, /断开/);
  assert.throws(() => f.connect(), /断开/);
  assert.equal(f.messages.length, 1);
  assert.ok(f.sockets.every(s => s.closed === 1));
});
