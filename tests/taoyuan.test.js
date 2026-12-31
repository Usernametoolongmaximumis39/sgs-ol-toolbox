import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { panelUI } from '../src/shared/info-ui.js';
import { nativePermissionsFor, nativeTiming } from '../src/shared/native-permissions.js';
import { bundlePlugin, devBundledPackages, makePluginPackage, pluginReleases, publicMarketPluginIds } from '../tools/plugin-packages.mjs';
import { currentNativeDigest, issuedPackagePins } from '../tools/plugin-trust.mjs';
import { connect, parseStatus, supportsBridge } from '../src/plugins/taoyuan/bridge.js';
import { activate, manifest } from '../src/plugins/taoyuan/index.js';

const origin = 'https://web.sanguosha.com';
const microGame = origin + '/220/h5_2/index.php';
const reply = {
  version: 1, bound: true, expired: false, paused: false, running: false,
  day: '2026-12-29', signed: false, browse: { current: 0, target: 8 }, like: null,
  lastAt: 1798483200000, nextAt: 0, message: '已核对', reward: '待领取',
};

function fixture(t, url = origin) {
  const dom = new JSDOM('', { url, pretendToBeVisual: true });
  const { window } = dom, scope = new ResourceScope(), timers = new Map(), sent = [], draws = [];
  let serial = 0;
  scope.timeout = (fn, ms) => { timers.set(++serial, { fn, ms }); return serial; };
  scope.cancelTimer = id => timers.delete(id);
  window.postMessage = (packet, target) => {
    assert.equal(target, origin);
    assert.equal(packet.type, 'sgs-taoyuan-request');
    assert.deepEqual(Object.keys(packet).sort(), ['action', 'id', 'type']);
    assert.match(packet.id, /^[0-9a-f]{32}$/);
    sent.push(packet);
  };
  const ctx = { window, document: window.document, scope, core: { distribution: 'dev', platform: 'browser' } };
  const bridge = connect(ctx, (status, pending, error) => draws.push({ status, pending, error }));
  const respond = (patch = {}, event = {}) => window.dispatchEvent(new window.MessageEvent('message', {
    data: { type: 'sgs-taoyuan-response', id: sent.at(-1)?.id, status: reply, ...patch },
    source: window, origin, ...event,
  }));
  const tick = ms => {
    assert.equal(timers.size, 1);
    const [id, timer] = timers.entries().next().value;
    assert.equal(timer.ms, ms);
    timers.delete(id);
    timer.fn();
  };
  t.after(() => { scope.dispose(); window.close(); });
  return { sent, draws, respond, tick, timers, scope, window, ...bridge };
}

test('桃园用户脚本只在顶层经典服 HTTPS 与固定开发页通信', t => {
  const accepts = (url, distribution = 'dev', platform = 'browser', framed = false) => {
    const win = { location: new URL(url) };
    win.top = framed ? {} : win;
    return supportsBridge({ window: win, core: { distribution, platform } });
  };
  assert.ok(accepts(origin + '/220/play'));
  assert.ok(accepts('http://127.0.0.1:17321/dev/index.html'));
  for (const url of ['http://127.0.0.1:17321/', 'http://127.0.0.1:1337/dev/', 'https://xh.sanguosha.cn/pc/ol',
    origin + '.example.org/', 'http://web.sanguosha.com/', origin + '/10/play', origin + '/10th/index.html']) {
    assert.equal(accepts(url), false);
  }
  assert.equal(accepts('http://127.0.0.1:17321/dev/', 'full'), false);
  assert.equal(accepts(origin, 'dev', 'browser', true), false);
  assert.equal(accepts(origin, 'full', 'microclient'), false);
  assert.ok(accepts(microGame, 'lite', 'microclient'));
  assert.ok(accepts(origin + '/220/h5_2/index_10.php?test#game', 'full', 'microclient'));
  assert.equal(accepts(microGame, 'full', 'microclient', true), false);
  for (const url of [microGame.replace('https:', 'http:'), microGame + '/extra', microGame + '.html',
    origin + '/220/h5_2/index_test.php', 'https://xh.sanguosha.cn/220/h5_2/index.php', 'http://127.0.0.1:17321/dev/']) {
    assert.equal(accepts(url, 'dev', 'microclient'), false, url);
  }
  const f = fixture(t, 'https://example.org/');
  assert.equal(f.request('status'), false);
  assert.equal(f.timers.size, 0);
  assert.equal(f.draws.at(-1).status.state, 'disconnected');
});

test('桃园状态解析区分零与未知，拒绝非法日期并丢弃凭据和过期账号的进度', () => {
  assert.equal(parseStatus(null), null);
  assert.equal(parseStatus({ ...reply, version: 2 }), null);
  assert.equal(parseStatus({ ...reply, bound: 'false' }), null);
  for (const [patch, state] of [[{ bound: false }, 'unbound'], [{ expired: true }, 'expired']]) {
    assert.deepEqual(parseStatus({ ...reply, ...patch }), { state });
  }
  const data = parseStatus({ ...reply, token: 'test', uri: 'test', username: 'test',
    day: '2026-02-29', signed: 1, nextAt: 8639999999999999, like: { current: -1, target: 8 } });
  assert.deepEqual(data, { state: 'ready', day: '', signed: null, browse: { current: 0, target: 8 },
    like: null, nextAt: 0, lastAt: reply.lastAt, message: reply.message, reward: reply.reward, balance: '' });
  const rewards = parseStatus({ ...reply, reward: '已确认领取 1 项 · 粮饷 0' });
  assert.equal(rewards.reward, '已确认领取 1 项');
  assert.equal(rewards.balance, '0');
});

test('桃园桥接拒绝跨域、错窗口、错序回执，重复调用不发起新任务', t => {
  const f = fixture(t);
  const first = f.sent[0];
  f.respond({}, { source: null });
  f.respond({}, { origin: 'https://xh.sanguosha.cn' });
  f.respond({ id: 'x' });
  f.respond({ type: 'sgs-taoyuan-request' });
  f.respond({ status: { ...reply, paused: 'false' } });
  assert.equal(f.draws.length, 1);
  assert.equal(f.request('run'), false);
  f.respond();
  for (const action of ['reload', 'reset', 'redeem', 'settings', 'resume', 'like', 'comment', 'authorize', 'copy']) {
    assert.equal(f.request(action), false);
  }
  assert.ok(f.request('run'));
  assert.equal(f.request('run'), false);
  f.respond({ id: first.id });
  assert.equal(f.draws.at(-1).pending, 'run');
  f.respond({ status: { ...reply, running: true } });
  assert.equal(f.request('run'), false);
  f.tick(3000);
  f.respond({ status: { ...reply, running: true } });
  assert.ok(f.request('pause'));
  f.respond({ status: { ...reply, paused: true } });
  assert.equal(f.request('run'), false);
  assert.equal(f.request('pause'), false);
  f.tick(15000);
  f.respond({ status: { ...reply, expired: true } });
  assert.equal(f.request('run'), false);
  assert.deepEqual(f.sent.map(p => p.action), ['status', 'run', 'status', 'pause', 'status']);
});

test('桃园操作未知时只补查状态，卸载后不再轮询或重绘', t => {
  const f = fixture(t);
  f.respond();
  assert.ok(f.request('run'));
  f.tick(2500);
  assert.equal(f.draws.at(-1).status.state, 'disconnected');
  assert.match(f.draws.at(-1).error, /未收到回执/);
  assert.equal(f.request('pause'), false);
  f.tick(15000);
  assert.deepEqual(f.sent.map(p => p.action), ['status', 'run', 'status']);
  const count = f.draws.length;
  f.dispose(); f.dispose();
  f.window.dispatchEvent(new f.window.Event('focus'));
  f.respond();
  assert.equal(f.timers.size, 0);
  assert.equal(f.draws.length, count);
  assert.equal(f.scope.cleanups.length, 0);
  assert.equal(f.request('status'), false);
});

test('只有明确支持活动窗口的可用账号才能请求打开，消息不接受截图或发帖操作', t => {
  const f = fixture(t);
  for (const patch of [{}, { activitiesUI: 1 }, { activitiesUI: 'true' }, { activitiesUI: true, bound: false },
    { activitiesUI: true, expired: true }, { activitiesUI: true, paused: true }]) {
    f.respond({ status: { ...reply, ...patch } });
    assert.equal(f.request('activities'), false);
    assert.ok(f.request('status'));
  }
  for (const running of [true, false]) {
    f.respond({ status: { ...reply, running, activitiesUI: true, image: 'omit', text: 'omit' } });
    assert.equal(f.draws.at(-1).status.activitiesUI, true);
    assert.equal('image' in f.draws.at(-1).status, false);
    for (const command of ['capture', 'copy', 'reply', 'publish', 'upload', 'send']) {
      assert.equal(f.request(command), false);
    }
    assert.ok(f.request('activities'));
    assert.equal(f.request('activities'), false);
    assert.equal(f.sent.at(-1).action, 'activities');
  }
  f.respond({ status: reply, error: '请再次点击活动回帖' });
  assert.equal(f.draws.at(-1).error, '请再次点击活动回帖');
  assert.equal(f.request('activities'), false);
});

test('粮饷入口独立检查助手能力和授权，只允许请求开窗，不传商品、计划或交易', t => {
  const f = fixture(t);
  for (const patch of [{}, { activitiesUI: true }, { shopUI: 1 }, { shopUI: 'true' }, { shopUI: false },
    { shopUI: true, bound: false }, { shopUI: true, expired: true }, { shopUI: true, paused: true }]) {
    f.respond({ status: { ...reply, ...patch } });
    assert.equal(f.request('shop'), false);
    assert.ok(f.request('status'));
  }
  for (const running of [true, false]) {
    const data = { ...reply, running, shopUI: true };
    f.respond({ status: { ...data, products: [{}], plan: {}, orders: [{}], settings: {}, code: 'omit' } });
    assert.deepEqual(f.draws.at(-1).status, { ...parseStatus({ ...reply, running }), shopUI: true });
    for (const command of ['activities', 'buy', 'exchange', 'redeem', 'save', 'authorize', 'orders', 'refreshShop']) {
      assert.equal(f.request(command), false);
    }
    assert.ok(f.request('shop'));
    assert.equal(f.request('shop'), false);
    assert.equal(f.sent.at(-1).action, 'shop');
  }
  f.respond({ status: reply, error: '请再次点击粮饷兑换' });
  assert.equal(f.draws.at(-1).error, '请再次点击粮饷兑换');
  assert.equal(f.request('shop'), false);
});

test('桃园随附并使用各通道独立核验，按操作申请授权，不具备消费与上传权限', async () => {
  const { id, version } = manifest;
  const pkg = await makePluginPackage(await bundlePlugin(id));
  assert.equal(pluginReleases.find(spec => spec.id === id)?.localOnly, undefined);
  assert.equal(publicMarketPluginIds.includes(id), true);
  assert.deepEqual(devBundledPackages([pkg]), [pkg]);
  assert.equal(await currentNativeDigest(id, 'dev'), pkg.sha256);
  assert.equal(await currentNativeDigest(id, 'stable'), pkg.sha256);
  assert.equal(await currentNativeDigest(id, 'beta'), pkg.sha256);
  assert.equal(version, '0.1.8');
  assert.equal(manifest.minCoreVersion, '0.7.125');
  assert.deepEqual(nativePermissionsFor(id), ['page', 'panel', 'account', 'game', 'actions', 'network', 'clipboard', 'navigation']);
  for (const capability of ['account', 'game', 'actions', 'network', 'clipboard', 'navigation']) {
    assert.equal(nativeTiming(id, version, capability), 'action');
    assert.equal(nativeTiming(id, '0.1.7', capability), 'action');
    assert.equal(nativeTiming(id, '0.1.6', capability), 'action');
    assert.equal(nativeTiming(id, '0.1.5', capability), 'action');
    assert.equal(nativeTiming(id, '0.1.4', capability), 'action');
    assert.equal(nativeTiming(id, '0.1.3', capability), 'action');
    assert.equal(nativeTiming(id, '0.1.2', capability), 'action');
    assert.equal(nativeTiming(id, '0.1.1', capability), 'action');
    assert.equal(nativeTiming(id, '0.1.0', capability), 'action');
    assert.equal(nativeTiming(id, '9.9.9', capability), 'startup');
  }
  assert.ok(issuedPackagePins('dev').taoyuan.includes('8bd8f25db721f1ed8c19b2612ec23a71f8d181092f1afd6bf489a351fb290cb5'));
  assert.ok(issuedPackagePins('dev').taoyuan.includes('5725db84602854301d585bb356fdd8cf6ee5dc9a5247c39a5fc6e967049b3664'));
  assert.ok(issuedPackagePins('dev').taoyuan.includes('a7246028dd7904b3066e8f658854ffe116586a0f056eb15abc3782dfd104eef3'));
  assert.ok(issuedPackagePins('dev').taoyuan.includes('4cefb18b9c96b2fb0cc775a3f3a6b72be7e45ef1c00140691997834fa35e9b01'));
  assert.ok(issuedPackagePins('dev').taoyuan.includes('de133f476b12071d9f1222fdadf9dff8b772755b54200e60586b6fcebafe8e01'));
  const firstRelease = 'cc3298387efc491a8af882e93688604c8de67715d15ae4d1141c009fcffd15f9';
  assert.notEqual(pkg.sha256, firstRelease);
  assert.ok(issuedPackagePins('dev').taoyuan.includes(firstRelease));
  assert.deepEqual(issuedPackagePins('full').taoyuan, [firstRelease]);
  assert.deepEqual(issuedPackagePins('lite').taoyuan, [firstRelease]);
});

function captureFixture(t, alreadyAllowed = false, micro = false) {
  const dom = new JSDOM('<main></main>', { url: micro ? microGame : origin, pretendToBeVisual: true });
  const { window } = dom, scope = new ResourceScope(), doc = window.document;
  const grants = new Set(alreadyAllowed ? ['account','game','clipboard'] : []);
  const decision = Promise.withResolvers();
  const requests = [], copies = [], messages = [];
  let copyHandler, captureHandler, shopHandler, manageHandler, close, requestId;
  window.postMessage = message => { requestId = message.id; messages.push(message.action); };
  const respond = status => window.dispatchEvent(new window.MessageEvent('message', {
    data: { type: 'sgs-taoyuan-response', id: requestId, status: { ...reply, ...status } }, source: window, origin,
  }));
  const ctx = { window, document: doc, scope, core: { platform: micro ? 'microclient' : 'browser' },
    permissions: {
      has: key => grants.has(key),
      async requestAll(keys) {
        requests.push(...keys);
        for (const key of await decision.promise) grants.add(key);
      },
    },
    ui: {
      registerPanel({ render }) { close = render(doc.querySelector('main')); },
      panel(container) {
        const panel = panelUI(ctx, container);
        return { ...panel, button(text, icon, cb) {
          if (text === '复制截图和 ID') copyHandler = cb;
          if (text === '截图并填入') captureHandler = cb;
          if (text === '粮饷兑换') shopHandler = cb;
          if (text === '管理桃园') manageHandler = cb;
          return panel.button(text, icon, cb);
        } };
      },
      async copyTaoyuanScreenshot(event) { copies.push(event); return true; },
    },
  };
  activate(ctx);
  t.after(() => { scope.dispose(); window.close(); });
  return { copyHandler, captureHandler, shopHandler, manageHandler, respond, ctx, close, requests, copies, messages, decision, doc };
}

test('管理桃园只在真实点击并通过导航授权后开窗，微端绝不调用浏览器入口', async t => {
  for (const mode of ['denied', 'replace', 'close', 'browser', 'micro']) {
    const f = captureFixture(t, false, mode !== 'browser');
    const { window } = f.ctx, calls = [], external = [];
    window.open = (...args) => external.push(args);
    window.postMessage = (...args) => calls.push(args);
    assert.deepEqual(f.messages, ['status']);
    f.respond({ bound: false });
    const button = f.doc.querySelector('[data-action=manage]');
    button.click();
    f.manageHandler({ type: 'keydown', isTrusted: true });
    assert.deepEqual(f.requests, []);
    const click = { type: 'click', isTrusted: true };
    f.manageHandler(click);
    f.manageHandler(click);
    assert.ok(button.disabled);
    assert.deepEqual(f.requests, ['navigation']);
    assert.deepEqual([calls, external], [[], []]);
    if (mode === 'replace') f.ctx.permissions = { has: () => true };
    if (mode === 'close') f.close();
    f.decision.resolve(mode === 'denied' ? [] : ['navigation']);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(external, mode === 'browser' ? [['https://xh.sanguosha.cn/pc/ol#taoyuan', '_blank', 'noopener,noreferrer']] : []);
    if (mode !== 'micro') { assert.deepEqual(calls, []); continue; }
    assert.match(f.doc.querySelector('.ty-note').textContent, /微端内登录咸话/);
    const id = calls[0][0].id;
    assert.match(id, /^[a-f0-9]{32}$/);
    assert.deepEqual(calls, [[{ type: 'sgs-taoyuan-open', id }, origin]]);
    const result = { type: 'sgs-taoyuan-open-result', id, ok: true };
    const ack = options => window.dispatchEvent(new window.MessageEvent('message', {
      data: result, origin, source: window, ...options,
    }));
    for (const event of [{ source: null }, { origin: 'https://xh.sanguosha.cn' },
      { data: { ...result, id: 'other' } }, { data: { ...result, ok: 1 } }]) ack(event);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(button.disabled);
    ack();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(button.disabled, false);
    assert.equal(f.doc.querySelector('.error').textContent, '');
    assert.equal(f.doc.querySelector('[data-state]').dataset.state, 'unbound');
  }
});

test('微端打开桃园独立于助手状态查询，拒绝、超时或卸载后均不跳外部浏览器', async t => {
  for (const mode of ['refused', 'timeout', 'dispose']) {
    const f = captureFixture(t, false, true);
    const { window, scope } = f.ctx;
    const external = [], calls = [], timers = new Map();
    window.open = (...args) => external.push(args);
    window.postMessage = packet => calls.push(packet);
    scope.timeout = (fn, ms) => { timers.set(fn, ms); return fn; };
    scope.cancelTimer = fn => timers.delete(fn);
    f.manageHandler({ type: 'click', isTrusted: true });
    f.decision.resolve(['navigation']);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.length, 1);
    const { id } = calls[0];
    const timeout = [...timers.keys()][0];
    assert.equal(timers.get(timeout), 2500);
    f.respond({ bound: false });
    if (mode === 'dispose') f.close();
    if (mode === 'timeout') timeout();
    window.dispatchEvent(new window.MessageEvent('message', {
      data: { type: 'sgs-taoyuan-open-result', id, ok: mode !== 'refused' }, origin, source: window,
    }));
    await new Promise(resolve => setImmediate(resolve));
    if (mode !== 'dispose') {
      assert.match(f.doc.querySelector('.error').textContent, /更新微端底层并重启/);
      assert.equal(f.doc.querySelector('[data-action=manage]').disabled, false);
    }
    assert.equal(timers.has(timeout), false);
    f.close();
    assert.equal(timers.size, 0);
    assert.equal(scope.cleanups.length, 0);
    assert.deepEqual(external, []);
    assert.equal(calls.length, 1);
  }
});

test('粮饷开窗权限等待期间拦截重复点击，授权或助手状态变化后不补发', async t => {
  const needed = ['actions', 'network'];
  for (const mode of [...needed, 'close', 'replace', 'expired', 'allow']) {
    const f = captureFixture(t);
    f.respond({ shopUI: true });
    const click = { type: 'click', isTrusted: true };
    const button = f.doc.querySelector('button[data-action=shop]');
    button.click();
    f.shopHandler({ type: 'keydown', isTrusted: true });
    assert.deepEqual(f.requests, []);
    f.shopHandler(click);
    assert.ok(button.disabled);
    f.shopHandler(click);
    assert.deepEqual(f.requests, needed);
    if (mode === 'close') f.close();
    if (mode === 'replace') f.ctx.permissions = { has: () => true };
    if (mode === 'expired') {
      f.ctx.window.dispatchEvent(new f.ctx.window.Event('focus'));
      f.respond({ shopUI: true, expired: true });
    }
    f.decision.resolve(needed.filter(key => key !== mode));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.messages, mode === 'allow' ? ['status', 'shop'] :
      mode === 'expired' ? ['status', 'status'] : ['status'], mode);
    assert.deepEqual(f.copies, []);
  }
});

test('回帖读数只响应有权限的可见草稿，不调用剪贴板、不广播数据、不申请新权限', t => {
  for (const mode of ['allow', 'unbound', 'denied', 'hidden', 'expired', 'mismatch', 'closed']) {
    const f = captureFixture(t, mode !== 'denied');
    const capture = f.doc.querySelector('button[slot=capture]');
    f.ctx.native = { account: () => ({ id: '123456', nickname: '本机模拟' }) };
    f.respond({ activitiesUI: true, bound: mode !== 'unbound', expired: mode === 'expired' });
    capture.parentElement.hidden = mode === 'hidden';
    capture.getClientRects = () => [{}];
    capture.dataset.draft = crypto.randomUUID();
    const replies = [];
    capture.addEventListener('taoyuan-stats', e => {
      assert.ok(!e.bubbles && !e.composed);
      replies.push(JSON.parse(e.detail));
    });
    const draft = mode === 'mismatch' ? 'other' : capture.dataset.draft;
    const ask = kind => capture.dispatchEvent(new f.ctx.window.CustomEvent('taoyuan-read', {
      detail: JSON.stringify({ draft, kind }),
    }));
    if (mode === 'closed') f.close();
    ask('submit');
    ask('name');
    assert.deepEqual(replies, mode === 'allow' ? [{ draft, kind: 'name', gameName: '本机模拟' }] : []);
    assert.deepEqual(f.messages, ['status']);
    assert.deepEqual([...f.requests, ...f.copies], []);
  }
});

test('仅真实点击可请求截图，在未连接桃园脚本时仍可本机复制，截图不会通过桥发送', async t => {
  const f = captureFixture(t, true);
  const button = f.doc.querySelector('[data-action="copy"]');
  button.click();
  f.copyHandler({ type: 'keydown', isTrusted: true });
  assert.equal(f.copies.length, 0);
  const event = { type: 'click', isTrusted: true };
  f.copyHandler(event);
  assert.equal(f.copies[0], event, 'already allowed must preserve the original click synchronously');
  f.copyHandler(event);
  assert.equal(f.copies.length, 1);
  assert.deepEqual(f.requests, []);
  assert.deepEqual(f.messages, ['status']);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(button.disabled, false);
});

test('截图授权等待期间拒绝任意一项、关闭面板或切换授权实例，均不可将画面写入剪贴板', async t => {
  const needed = ['account', 'game', 'clipboard'];
  for (const mode of [...needed, 'close', 'replace', 'allow']) {
    const f = captureFixture(t);
    const event = { type: 'click', isTrusted: true };
    f.copyHandler(event);
    assert.deepEqual(f.requests, needed);
    assert.deepEqual(f.copies, []);
    if (mode === 'close') f.close();
    if (mode === 'replace') f.ctx.permissions = { has: () => true };
    f.decision.resolve(needed.filter(key => key !== mode));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.copies, mode === 'allow' ? [event] : [], mode);
    assert.deepEqual(f.messages, ['status']);
  }
});

test('活动截图只在可见的编辑器接收真实点击，授权后仅把复制成功或失败通知按钮，销毁后不再通知', async t => {
  const needed = ['account', 'game', 'clipboard'];
  for (const mode of [...needed, 'allow', 'close', 'hidden', 'failure', 'changed', 'cleared']) {
    const f = captureFixture(t);
    const editor = f.doc.querySelector('[data-taoyuan-editor]');
    const capture = editor.querySelector('button[slot=capture][data-action=capture]');
    const events = [];
    for (const name of ['taoyuan-copied', 'taoyuan-copy-failed', 'taoyuan-dispose']) {
      (name === 'taoyuan-dispose' ? editor : capture).addEventListener(name, e => {
        assert.equal(e.bubbles, false);
        assert.equal(e.detail, undefined);
        events.push(name);
      });
    }
    assert.ok(editor.hidden && capture.disabled);
    f.respond({ activitiesUI: true });
    assert.equal(capture.disabled, false);
    const click = { type: 'click', isTrusted: true };
    f.captureHandler(click);
    editor.hidden = false;
    f.captureHandler(click);
    capture.dataset.draft = crypto.randomUUID();
    capture.click();
    f.captureHandler({ type: 'keydown', isTrusted: true });
    assert.deepEqual(f.requests, []);
    f.captureHandler(click);
    assert.deepEqual(f.requests, needed);
    assert.deepEqual(f.copies, []);
    if (mode === 'close') f.close();
    if (mode === 'hidden') editor.hidden = true;
    if (mode === 'changed') capture.dataset.draft = crypto.randomUUID();
    if (mode === 'cleared') delete capture.dataset.draft;
    if (mode === 'failure') f.ctx.ui.copyTaoyuanScreenshot = async () => { throw Error('denied'); };
    f.decision.resolve(needed.filter(key => key !== mode));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.copies, mode === 'allow' ? [click] : [], mode);
    assert.deepEqual(events, [mode === 'close' ? 'taoyuan-dispose' : mode === 'allow' ? 'taoyuan-copied' : 'taoyuan-copy-failed'], mode);
    assert.deepEqual(f.messages, ['status']);
    f.close();
    assert.equal(events.filter(name => name === 'taoyuan-dispose').length, 1);
  }
});
