import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadOfficialReplay } from '../src/shared/official-replay-download.js';
import { MAX_FILE_BYTES } from '../src/shared/replay-file.js';
import { getPracticeReplay } from '../src/plugins/poker-lobby/training-replay.js';
import { fetchFile } from '../src/plugins/poker-lobby/live/native-replay.js';
import { pokerFixture } from './fixtures/poker-replay.js';

const game = '18446744073709551615';
const url = 'https://olgamevideofile.sanguosha.com/abcd/sgs_replay_' + game + '_1700000000.sip';
const ok = address => ({code:'0', data:{record_url:address}});
const current = () => true;
function fixture() {
  const state = { calls: [], files: [], reply: ok(url), id: game };
  const manager = { RequestRecord(id, caller, callback) {
    state.calls.push(id);
    state.caller = caller;
    state.finish = () => callback.call(caller, state.reply, state.id);
    if (!state.defer) state.finish();
  } };
  const storage = new Map();
  const proxy = { ConnId: 1, _events: { error: [{caller: manager}] } };
  const ctx = { game: { getServerProxy: () => proxy }, window: {
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v) },
    navigator: { locks: { request: (_key, _options, run) => run() } },
    fetch(address, options) {
      state.files.push({address, options});
      return state.file ?? new Response(Uint8Array.of(42));
    },
  } };
  const controller = new AbortController();
  const get = (id = game) => downloadOfficialReplay(ctx, id, controller.signal, current);
  return { ctx, proxy, manager, state, controller, get, storage };
}

test('training retrieves the correct server recording via the native manager list without account or area parameters', async () => {
  const { ctx, state, proxy, manager, controller } = fixture();
  delete proxy._events;
  ctx.native = { manager: () => ({ constructor: {managerList: [{ destroyed:true, RequestRecord:assert.fail }, manager]} }) };
  const clientIds = [11, 12, 13], file = pokerFixture({clientIds, gameId:game});
  state.file = new Response(file);
  const match = { gameId: game, seat: 1, result: 1, seats: clientIds.map((clientId,id) => ({id,clientId})) };
  const bytes = await getPracticeReplay(ctx, match, controller.signal, current);
  assert.deepEqual(bytes, new Uint8Array(file));
  assert.deepEqual(state.calls, [game]);
  assert.deepEqual(state.files.map(f => f.address), [url]);
  assert.equal(match.issue, '');
});

test('native lookup never falls back to direct HTTP and rejects bad ids, failed replies and mismatched files', async () => {
  const { state, get, proxy } = fixture();
  for (const id of ['0', '01', '18446744073709551616', Number(game)]) assert.equal(await get(id), null);
  assert.deepEqual(state.calls, []);
  for (const reply of [null, { ...ok(url), code:1 }, ok(url.replace(game, '2')), ok('not a URL'),
    ok(url.replace('https:', 'http:')), ok(url.replace('//','//user@')), ok('blob:' + url)]) {
    state.reply = reply;
    assert.equal(await get(), null);
  }
  state.reply = ok(url);
  state.id = '2';
  assert.equal(await get(), null);
  proxy._events = {};
  assert.equal(await get(), null);
  assert.equal(state.calls.length, 8);
  assert.deepEqual(state.files, []);
});

test('abort, timeout, connection change and duplicate callbacks release the caller without fetching a stale file', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  for (const mode of ['abort', 'timeout', 'connect', 'offline']) {
    const { controller, proxy, state, get } = fixture();
    state.defer = true;
    const task = get();
    if (mode === 'abort') controller.abort();
    if (mode === 'timeout') t.mock.timers.tick(18000);
    if (mode === 'connect') proxy.ConnId++;
    if (mode === 'offline') proxy.IsOffline = true;
    if (mode === 'abort' || mode === 'timeout') assert.equal(state.caller.destroyed, true);
    state.finish();
    state.finish();
    assert.equal(await task, null);
    assert.equal(state.caller.destroyed, true);
    assert.deepEqual(state.files, []);
  }
});

test('native 405 cooldown applies to all lookup paths, respects Retry-After and restores Laya send', async () => {
  const {ctx, manager, state, storage, get, controller} = fixture();
  class HttpRequest {
    http = Object.assign(new EventTarget(), {readyState:4, status:405, getResponseHeader:() => '9000'});
    send() { this.http.dispatchEvent(new Event('readystatechange')); }
  }
  const original = HttpRequest.prototype.send;
  ctx.window.Laya = { HttpRequest };
  manager.RequestRecord = (id, caller, callback) => {
    state.calls.push(id);
    new HttpRequest().send('https://ol-video.sanguosha.com/api/video/getRecord?pw=fixture');
    callback.call(caller, null, id);
  };
  const start = Date.now();
  assert.equal(await get(), null);
  assert.ok(Number(storage.get('sgs:official-replay:next-v1:405')) >= start + 9000000);
  assert.equal(HttpRequest.prototype.send, original);
  assert.equal(await get(), null);
  assert.equal(await fetchFile(ctx, game, controller.signal, current), null);
  assert.deepEqual(state.calls, [game]);
  assert.deepEqual(state.files, []);
});

test('stream bounds, session changes and signed file addresses cannot publish invalid links', async () => {
  for (const mode of ['oversize', 'disconnect', 'signed', 'canonical']) {
    const { ctx, proxy, state, controller } = fixture();
    const links = [];
    if (mode === 'oversize') state.file = new Response('x', {headers:{'Content-Length': String(MAX_FILE_BYTES+1)}});
    if (mode === 'disconnect') state.file = new Response(new ReadableStream({
      pull(stream) { proxy.ConnId++; stream.enqueue(Uint8Array.of(42)); stream.close(); }
    }, {highWaterMark:0}));
    if (mode === 'signed') state.reply = ok(url+'?token=fixture');
    const task = fetchFile(ctx, game, controller.signal, current, link => links.push(link));
    if (mode === 'oversize') await assert.rejects(task, /录像暂不可用/);
    else if (mode === 'disconnect') assert.equal(await task, null);
    else assert.deepEqual(await task, Uint8Array.of(42));
    assert.deepEqual(links, mode === 'canonical' ? [url] : []);
  }
});
