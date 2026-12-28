import assert from 'node:assert/strict';
import test from 'node:test';
import { preferClassicClient } from '../src/core/classic-entry-params.js';
import { installOlEntry } from '../src/core/ol-entry.js';
import { traceOlEntry } from '../src/core/ol-entry-trace.js';
import { CLASSIC_ENTRY } from '../src/core/official-entry-page.js';

const endpoint = 'https://gssdk-api.sanguosha.com/login/oneSdkNotify/205/0/110001';
const webEndpoint = 'https://gssdk-api.sanguosha.com/login/oneSdkNotify/205/0/210002';
const fields = { fixture: '保留字符串', channel_id: '110074', gameChannelId: '110074', appId: '205', channelId: '510005', timestamp: '123' };
const expected = { fixture: fields.fixture, channel_id: '210000', loginFrom: '1', game_id: '1', gameChannelId: '210000',
  appId: '205', channelId: '510005', gameType: '1', timestamp: '123' };
const body = JSON.stringify(fields);
const json = request => request.setRequestHeader('Content-type', 'application/json');

function fixture(trace) {
  class Request {
    sends = [];
    open(method, url) { this.url = url; this.headers = []; return 'opened'; }
    setRequestHeader(name, value) { this.headers.push([name.toLowerCase(), value]); }
    send(value) { this.sends.push({ url: this.url, headers: this.headers, value }); return value; }
  }
  const win = new EventTarget();
  win.XMLHttpRequest = Request;
  const original = Request.prototype.open;
  preferClassicClient(win, trace);
  return { win, Request, original };
}

test('report adding a preference only after send returns, without passing request data to diagnostics', () => {
  const events = [];
  const { win, Request } = fixture((...args) => events.push(args));
  const request = new Request();
  request.open('POST', endpoint);
  json(request);
  request.send(body);
  request.open('POST', endpoint);
  json(request);
  request.send('{"game_id":"2"}');
  Request.prototype.send = () => { throw Error('network'); };
  request.open('POST', endpoint);
  json(request);
  assert.throws(() => request.send(body), /network/);
  assert.equal(request.url, webEndpoint);
  assert.deepEqual(events, [[win, 'ready'], [win, 'webClassic'], [win, 'skipped']]);
});

test('dev route is bounded, consumed once and rejects stale or foreign fields', () => {
  let saved;
  const win = { sessionStorage: {
    getItem: () => saved, setItem: (_, data) => { saved = data; }, removeItem: () => { saved = undefined; },
  } };
  for (const id of ['dedicated', 'webClassic', 'otherTarget', 'redirected', 'mini', 'early', 'selector', 'classic']) traceOlEntry(win, id);
  assert.deepEqual(traceOlEntry(win), ['选版 OL 专用页 → 已发网页经典请求（210002） → 其他目标 → 浏览器报告重定向 → 互通文档 → 文档启动改道 → 统一选版页 → 经典文档']);
  assert.equal(saved, undefined);
  assert.deepEqual(traceOlEntry(win), []);
  for (const record of [{ at: Date.now() - 120_001, steps: ['mini', 'classic'] },
    { at: Date.now(), steps: ['private-test', 'classic'] },
    { at: Date.now(), steps: [['mini'], 'classic'] },
    { at: Date.now(), steps: ['__proto__', 'classic'] }]) {
    saved = JSON.stringify(record);
    assert.deepEqual(traceOlEntry(win), []);
  }
  for (let i = 0; i < 24; i++) traceOlEntry(win, i % 2 ? 'skipped' : 'webClassic');
  assert.equal(JSON.parse(saved).steps.length, 16);
  for (const id of ['dedicated', 'classic']) traceOlEntry(win, id);
  assert.deepEqual(traceOlEntry(win), ['选版 OL 专用页 → 经典文档']);
  assert.deepEqual(traceOlEntry({ get sessionStorage() { throw Error('blocked'); } }), []);
});

test('one native send uses the web button destination, Classic fields and JSON header', () => {
  const { win, Request, original } = fixture();
  const installed = Request.prototype.open;
  preferClassicClient(win);
  assert.equal(Request.prototype.open, installed);
  const request = new Request();
  assert.equal(request.open('POST', endpoint, true), 'opened');
  json(request);
  assert.equal(request.send(body), JSON.stringify(expected));
  assert.deepEqual(request.sends, [{ url: webEndpoint, headers: [['content-type', 'application/json']], value: JSON.stringify(expected) }]);
  assert.equal(request.send, Request.prototype.send);
  assert.equal(request.setRequestHeader, Request.prototype.setRequestHeader);
  win.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }));
  assert.equal(Request.prototype.open, installed);
  win.dispatchEvent(new Event('pagehide'));
  assert.equal(Request.prototype.open, original);
});

test('keep explicit selections, other requests, other channels and non-JSON bodies unchanged', () => {
  const { Request } = fixture();
  for (const [method, url] of [['GET', endpoint], ['POST', endpoint + '/extra'], ['POST', endpoint + '?v=1'],
    ['POST', endpoint.replace('110001', '210002')], ['POST', endpoint.replace('https:', 'http:')]]) {
    const request = new Request();
    request.open(method, url);
    assert.equal(request.send, Request.prototype.send);
    assert.equal(request.send(body), body);
  }
  for (const value of [null, '', new Uint8Array(3), 'plain', '{}', body.replace('110074', '120116'),
    body.replace('205', '900'), body.replace('510005', '510006'), body.replace('gameChannelId":"110074', 'gameChannelId":"210000'),
    JSON.stringify({ nested: fields }), body.replace('{', '{"channel_id":"210000",'),
    ...[{ game_id: '1' }, { gameType: 2 }, { game_id: '2', gameType: '2' }, { loginFrom: 0 }, { keyChannelId: 'other' }]
      .map(choice => JSON.stringify({ ...fields, ...choice }))]) {
    const request = new Request();
    request.open('POST', endpoint);
    json(request);
    assert.equal(request.send(value), value);
    assert.equal(request.url, endpoint);
    assert.equal(request.sends.length, 1);
  }
});

test('custom headers and nonstandard open arguments are never changed or discarded', () => {
  const { Request } = fixture();
  for (const [extra, headers] of [
    [[], []], [[], [['Content-type', 'text/plain']]], [[], [['Content-Type', 'application/json'], ['X-Other', 'keep']]],
    [[], [['X-Other', 'keep'], ['Content-type', 'application/json']]], [[false], [['Content-type', 'application/json']]],
    [[true, null], [['Content-type', 'application/json']]],
  ]) {
    const request = new Request();
    request.open('POST', endpoint, ...extra);
    for (const args of headers) request.setRequestHeader(...args);
    request.send(body);
    assert.deepEqual(request.sends, [{ url: endpoint, headers: headers.map(([key, value]) => [key.toLowerCase(), value]), value: body }]);
  }
});

test('reopened, sealed and independently wrapped native requests retain their behavior', () => {
  const { win, Request } = fixture();
  const request = new Request();
  request.open('POST', endpoint);
  json(request);
  request.open('POST', endpoint + '/other');
  assert.equal(request.setRequestHeader, Request.prototype.setRequestHeader);
  assert.equal(request.send(body), body);
  Object.preventExtensions(request);
  request.open('POST', endpoint);
  assert.equal(request.send(body), body);
  const other = new Request();
  other.send = value => value;
  other.open('POST', endpoint);
  json(other);
  assert.equal(other.send(body), body);
  const wrapped = new Request();
  wrapped.setRequestHeader = () => {};
  wrapped.open('POST', endpoint);
  json(wrapped);
  assert.equal(wrapped.send(body), body);
  assert.equal(wrapped.url, endpoint);
  const nextOpen = Request.prototype.open = () => {};
  win.dispatchEvent(new Event('pagehide'));
  assert.equal(Request.prototype.open, nextOpen);
});

test('enable the version parameters only on the official default top-level portal', () => {
  for (const [url, expected, route, frame] of [
    [CLASSIC_ENTRY, true], [CLASSIC_ENTRY + '&t=123', true], [CLASSIC_ENTRY.split('?')[0], true],
    [CLASSIC_ENTRY + '&olCId=120116', false], [CLASSIC_ENTRY + '&cmFlag=1', false],
    [CLASSIC_ENTRY.replace('https:', 'http:'), false], [CLASSIC_ENTRY.replace('v=1', 'v=2'), false],
    [CLASSIC_ENTRY, false, 'manual'], [CLASSIC_ENTRY, false, 'switch'], [CLASSIC_ENTRY, false, null, true],
  ]) {
    const win = { location: new URL(url), document: new EventTarget(), sessionStorage: {
      getItem: () => JSON.stringify({ route, at: Date.now() }), setItem() {}, removeItem() {},
    } };
    win.self = win;
    win.top = frame ? {} : win;
    assert.equal(installOlEntry(win) === 'prefer-classic', expected, url);
  }
});
