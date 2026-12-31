import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import https from 'node:https';
import { Readable } from 'node:stream';
import test from 'node:test';
import { startRequest } from '../microclient/taoyuan-http.cjs';

const api = 'https://api-xh.sanguosha.cn';
const oss = 'https://cf-resources.oss-cn-hangzhou.aliyuncs.com';
const auth = 'Bearer fixture-only';
const get = path => ({ method: 'GET', url: api + path });
const post = (path, data) => ({ method: 'POST', url: api + path, data: JSON.stringify(data) });
const identify = post('/user/userInfo', {});
const rejected = job => assert.rejects(job.promise, { message: '桃园请求未完成' });

function offline(t) {
  const state = { calls: [], status: 200, response: Buffer.from('{"ok":true}'), headers: {} };
  t.mock.method(https, 'request', (url, options, receive) => {
    const req = new EventEmitter();
    state.calls.push({ url, options, req });
    req.destroy = () => { req.destroyed = true; };
    req.end = body => {
      req.body = body;
      if (state.wait) return;
      queueMicrotask(() => {
        if (state.error) return req.emit('error', Error(auth));
        const response = Readable.from([state.response]);
        response.statusCode = state.status;
        response.headers = state.headers;
        receive(response);
      });
    };
    return req;
  });
  return state;
}

test('桃园仅向固定接口送出经核实的授权与业务头，图片签名使用创作页配置', async t => {
  const state = offline(t);
  const requests = [identify, get('/user/getAllOtherGameUser'), get('/user/otherGame/signInfo?gameId=11'),
    get('/user/gameRoleInfo?gameId=11'), get('/task/olTenTask/taskList?gameId=11'),
    get('/card/shop/v2/channel/list'), get('/card/shop/logs?gameId=11&page=1'),
    get('/card/shop/list?exchangeType=3&gameId=11'), get('/card/shop/goodInfo?goodId=987&gameId=11'),
    post('/user/otherGame/sign', { gameId: 11 }),
    post('/user/userReplyList', { gameId: 11, keywords: '', page: 1, pageSize: 50, viewUserId: 36, lastId: -1 }),
    post('/postings/list/v2', { type: 1, page: 1, pageSize: 10, gameId: '11', labelId: 2022 }),
    post('/postings/getPostInfo', { gameId: 11, postId: 708 }),
    post('/postings/postLike', { gameId: 11, postId: '708', like: false }),
    post('/postings/v2/newCommentList', { gameId: '11', postId: '708', page: 1, pageSize: 20, lastDataId: null, sort: 2, onlyMaster: false }),
    post('/postings/releaseReply', { gameId: '11', postId: '708', replyCommenter: false, content: '测试' }),
    post('/postings/releaseReply', { gameId: 11, postId: 708, replyCommenter: false, content: '测试',
      images: [{ width: 24, height: 24, size: 500, url: oss + '/images/' + 'a'.repeat(32) + '.jpg' }] }),
    post('/task/sgxh-task/getReward', { taskProgressId: '123456789123456789' }),
    post('/card/shop/buy', { gameId: 11, goodId: 902, num: 1 })];
  for (const input of requests) {
    const result = await startRequest({ ...input, headers: { Authorization: auth, 'Channel-Key': 'xhpc' } }, auth).promise;
    assert.deepEqual(result, { status: 200, finalUrl: input.url, responseText: '{"ok":true}' });
    const { options, req } = state.calls.at(-1);
    assert.equal(options.headers.Authorization, auth);
    assert.equal(options.headers.Referer, 'https://xh.sanguosha.cn/');
    assert.equal(options.headers.Cookie, undefined);
    assert.equal(req.body?.toString(), input.data);
    if (input.data) assert.equal(options.headers['Content-Length'], Buffer.byteLength(input.data));
  }
  await startRequest(get('/postings/postSignature?type=web'), auth).promise;
  const { headers } = state.calls.at(-1).options;
  assert.equal(headers.Referer, 'https://xh.sanguosha.cn/creation/post?from=pc');
  assert.equal(headers['App-System'], 'pc');
  assert.equal(headers['Channel-Key'], undefined);
});

test('活动发帖只允许讨论板块的带话题图文，拒绝错位标签、非官方图片和额外字段', async t => {
  const state = offline(t);
  const url = oss + '/images/' + 'a'.repeat(32) + '.jpg';
  const file = { url, width: 320, height: 180, size: 1024 };
  const pic = { localId: 1001, id: 9005, url };
  const name = '#测试 ';
  const content = JSON.stringify([
    { type: 'paragraph', children: [{ text: '演练' }] },
    { type: 'paragraph', children: [{ text: '' }, { type: 'topic', data: { name }, children: [{ text: name }] }, { text: '' }] },
    { type: 'image', data: pic, children: [{ text: '[图片]' }] },
  ]);
  const body = { gameId: 11, labelId: 1014, title: '演练', creationType: null, content, h5Content: content,
    htmlContent: '<p>演练</p><p><span class="ui-editor-topic">#测试 </span></p><img src="' + url + '" alt="" />',
    contentStruct: '演练 #测试  [图片]', topicIds: [{ name, id: 0 }], image: [pic], audio: [], cailou: [],
    scheduledPost: null, collectIds: null };
  const send = data => startRequest(post('/postings/sendPost', data), auth);
  await startRequest(post('/postings/saveImage', file), auth).promise;
  await send(body).promise;
  await send({ ...body, creationType: 2 }).promise;
  await rejected(startRequest(post('/postings/saveImage', { ...file, url: 'https://example.invalid/x.png' }), auth));
  for (const change of [{ labelId: 1055 }, { gameId: 12 }, { topicIds: [] }, { topicIds: [{ name: '#其他 ', id: 0 }] },
    { image: [] }, { title: '' }, { extra: true }, { content: 'x' }, { h5Content: 'y' }, { htmlContent: '<img />' },
    { creationType: 1 }, { scheduledPost: {} }, { audio: [1] }]) await rejected(send({ ...body, ...change }));
  assert.equal(state.calls.length, 3);
  for (const call of state.calls) assert.equal(call.options.headers['App-System'], 'pc');
});

test('拒绝越界地址、方法、字段、头和超限请求，拒绝未核实的授权', async t => {
  const state = offline(t);
  for (const input of [get('/user/userInfo'), get('/user/getAllOtherGameUser#test'),
    get('/card/shop/list?exchangeType=2&gameId=11'), get('/card/shop/goodInfo?goodId=1&gameId=10'),
    get('/user/../user/getAllOtherGameUser'), { ...get('/user/getAllOtherGameUser'), data: '{}' },
    { ...identify, url: api + '.example.org/user/userInfo' }, { ...identify, url: api + '@example.org/user/userInfo' },
    { ...identify, method: 'PUT' }, { ...identify, data: '{' }, { ...identify, data: 'x'.repeat(262145) },
    { ...identify, headers: { Cookie: auth } }, { ...identify, headers: { Authorization: 'Bearer other' } },
    { ...identify, headers: { Host: 'example.org' } }, post('/user/otherGame/sign', { gameId: 1 }),
    post('/card/shop/buy', { gameId: 11, goodId: 902, num: 2 }),
    post('/card/shop/buy', { gameId: 11, goodId: 902, num: 1, other: true })]) await rejected(startRequest(input, auth));
  for (const value of [null, '', 'Bearer a\r\nb', 'Bearer a b', 'Bearer ' + 'x'.repeat(8193)]) await rejected(startRequest(identify, value));
  assert.equal(state.calls.length, 0);
});

test('只接受助手生成的单图表单，图床不接收咸话授权及其他请求头', async t => {
  const state = offline(t);
  const form = new FormData();
  const name = 'a'.repeat(32) + '.png';
  form.append('key', 'test/' + name);
  form.append('OSSAccessKeyId', 'mock');
  form.append('policy', 'mock');
  form.append('Signature', 'mock');
  form.append('success_action_status', '200');
  form.append('file', new Blob([Buffer.from('89504e470d0a1a0a', 'hex')], { type: 'image/png' }), name);
  const response = new Response(form);
  const data = { bytes: await response.arrayBuffer(), contentType: response.headers.get('content-type') };
  const upload = { url: oss, method: 'POST', data };
  await startRequest(upload, null).promise;
  assert.deepEqual(state.calls[0].options.headers, { 'Content-Type': data.contentType, 'Content-Length': data.bytes.byteLength });
  assert.deepEqual(state.calls[0].req.body, Buffer.from(data.bytes));
  await rejected(startRequest(upload, auth));
  for (const patch of [{ url: oss + '/other' }, { headers: { Authorization: auth } },
    { data: { ...data, contentType: data.contentType + '\n' } }, { data: { ...data, bytes: data.bytes.slice(1) } },
    { data: { ...data, bytes: new ArrayBuffer(6 * 1024 * 1024) } }]) await rejected(startRequest({ ...upload, ...patch }, null));
  assert.equal(state.calls.length, 1);
});

test('不跟随跳转、不重试，保留账号失效和限流状态，拒绝截断、过大、取消和网络失败', async t => {
  const state = offline(t);
  for (const status of [401, 403, 429, 503]) {
    state.status = status;
    assert.equal((await startRequest(identify, auth).promise).status, status);
  }
  state.status = 307;
  state.headers = { location: 'https://example.org' };
  await rejected(startRequest(identify, auth));
  state.status = 200;
  for (const size of ['1234', '8000000']) {
    state.headers = { 'content-length': size };
    await rejected(startRequest(identify, auth));
  }
  state.headers = {};
  state.response = Buffer.alloc(4 * 1024 * 1024 + 1);
  await rejected(startRequest(identify, auth));
  state.error = true;
  await rejected(startRequest(identify, auth));
  state.wait = true;
  const job = startRequest(identify, auth);
  job.cancel();
  job.cancel();
  await rejected(job);
  assert.ok(state.calls.at(-1).req.destroyed);
  assert.equal(state.calls.length, 10);
});

test('连接无响应时按总时限中止，超时后不再重发', async t => {
  const state = offline(t);
  state.wait = true;
  let deadline;
  t.mock.method(globalThis, 'setTimeout', (run, ms) => { deadline = { run, ms }; });
  const job = startRequest(identify, auth);
  assert.equal(deadline.ms, 11000);
  deadline.run();
  await rejected(job);
  assert.equal(state.calls.length, 1);
  assert.ok(state.calls[0].req.destroyed);
});
