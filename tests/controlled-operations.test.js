import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_VERSION } from '../src/core/version.js';
import { createOperations } from '../src/core/isolation/operations.js';
import { checkedEffects } from '../src/core/isolation/runtime.js';
import { PluginScope } from '../src/core/plugin-scope.js';
import { isolatedCapabilities } from '../src/shared/plugin-permissions.js';
import { CARDS } from '../src/shared/privilege-cards.js';

const permissions = Object.keys(isolatedCapabilities);
function fixture(t) {
  const scope = new PluginScope({ refused: assert.fail, failed: assert.fail });
  t.after(() => scope.dispose());
  const prompts = [], checkouts = [], opened = [], requests = [], handlers = new Map();
  const state = { id: 72, inGame: false, live: true, clicked: true, confirmed: true, queries: 0, activated: false,
    price: 1200, latest: CORE_VERSION, scene: { SceneName: 'HallScene' } };
  const proxy = {
    on: (name, _, fn) => handlers.set(name, fn),
    off: name => handlers.delete(name),
    _events: { ClientDirectPurchaseRep: { caller: { WebDirectReq(...args) { checkouts.push(args); } } } },
  };
  const welfare = {
    SendClientPrivilegeInfoReq() {
      state.queries++;
      const cards = [2, 3].map(cardType => ({ cardType, cardId: CARDS[cardType].id, payType: 1,
        priceNum: cardType === 2 ? state.price : 2800 }));
      if (state.duplicate) cards.push(cards[0]);
      handlers.get('ClientPrivilegeInfoRep')({ Protocol: { cards } });
    },
    SendClientPrivilegeDataReq() {
      handlers.get('ClientPrivilegeDataRep')({ Protocol: { code: 0, datas: [2, 3].map(type => ({ type, bActive: state.activated })) } });
      state.onReply?.();
    },
  };
  const context = {
    game: {
      getSelf: () => ({ ClientId: state.id, NickName: '本人' }),
      isInGame: () => state.inGame, getScene: () => state.scene, getServerProxy: () => proxy,
      getClass: name => name === 'WelfareManger' ? welfare : null,
    },
    window: {
      setTimeout, clearTimeout, AbortController, crypto, open: (...args) => opened.push(args),
      async fetch(url, options) {
        requests.push({ url, options });
        state.onFetch?.();
        return { ok: true, status: 200, json: () => ({ latest: state.latest, ok: true, extra: '未公开' }) };
      },
    },
    ui: { confirmPluginOperation: async entry => {
      prompts.push(entry);
      state.onPrompt?.();
      return state.confirmed;
    } },
  };
  const manifest = { id: 'test.controls', permissions: [...permissions] };
  const invoke = createOperations({ context, scope, manifest, sha256: 'a'.repeat(64), current: () => state.live });
  const run = (name, ...args) => invoke(name, args, { eligible: () => state.clicked, activation: 'pointer' });
  return { run, state, checkouts, requests, prompts, opened, scope, handlers, manifest, context };
}

test('controlled operations require a real panel gesture and never accept a URL, raw command or product ID', async t => {
  const { run, state, checkouts, requests, prompts, opened } = fixture(t);
  state.clicked = false;
  for (const name of ['spend', 'actions', 'network', 'upload', 'audio', 'navigation', 'input']) {
    assert.equal(await run(name, ...({ spend: ['week'], upload: ['text'] }[name] || [])), false);
  }
  state.clicked = true;
  assert.equal(await run('input'), 'pointer');
  for (const name of ['spend', 'actions', 'network', 'navigation', 'input']) {
    assert.equal(await run(name, 'https://invalid.invalid'), false);
  }
  assert.equal(await run('upload', 'text\u202eabc'), false);
  assert.equal(await run('page'), false);
  assert.deepEqual([checkouts, requests, prompts, opened], [[], [], [], []]);
  for (const [name, args, missing] of [['spend', ['week'], 'actions'], ['upload', ['hello'], 'network']]) {
    assert.throws(() => checkedEffects(JSON.stringify({ operation: { name, args } }),
      permissions.filter(key => key !== missing), permissions), /权限/);
  }
});

test('an action is a single confirmed native query. Checkout is a different decision with a fresh fixed quote', async t => {
  const { run, state, checkouts, prompts, handlers } = fixture(t);
  assert.equal(await run('actions'), true);
  assert.equal(state.queries, 1);
  assert.deepEqual(checkouts, []);
  assert.equal(await run('spend', 'week'), true);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1].subject, /72.*旧周卡.*1/);
  assert.match(prompts[1].detail, /1200[\s\S]*确认付款/);
  assert.equal(state.queries, 2);
  assert.deepEqual(checkouts, [[12981201, 1]]);
  assert.equal(handlers.size, 0);
  assert.equal(await run('spend', 'week'), false);
  assert.equal(prompts.length, 2);
  const monthly = fixture(t);
  assert.equal(await monthly.run('spend', 'month'), true);
  assert.deepEqual(monthly.checkouts, [[12981501, 1]]);
});

test('decline, active card, changed account, scene, permissions, quote and stale response cannot open checkout', async t => {
  for (const mode of ['decline', 'cancel', 'wrong-product', 'price', 'active', 'duplicate', 'changed', 'stale', 'revoked', 'game', 'moved', 'closed', 'no-prompt', 'prerequisite']) {
    const { run, state, checkouts, handlers, scope, context, manifest } = fixture(t);
    if (mode === 'decline') state.confirmed = false;
    if (mode === 'cancel') state.confirmed = 'true';
    if (mode === 'price') state.price = 1201;
    if (mode === 'active') state.activated = true;
    if (mode === 'duplicate') state.duplicate = true;
    if (mode === 'changed') state.onPrompt = () => state.id++;
    if (mode === 'stale') state.onReply = () => state.id++;
    if (mode === 'revoked') state.onReply = () => state.live = false;
    if (mode === 'game') state.onPrompt = () => state.inGame = true;
    if (mode === 'moved') state.onPrompt = () => state.scene = { SceneName: 'RoomScene' };
    if (mode === 'closed') state.onPrompt = () => scope.dispose();
    if (mode === 'no-prompt') delete context.ui.confirmPluginOperation;
    if (mode === 'prerequisite') manifest.permissions = permissions.filter(n => n !== 'actions');
    assert.equal(await run('spend', mode === 'wrong-product' ? '12981201' : 'week'), false, mode);
    assert.deepEqual(checkouts, [], mode);
    assert.equal(handlers.size, 0);
    if (!['price', 'active', 'duplicate', 'revoked', 'stale'].includes(mode)) assert.equal(state.queries, 0, mode);
  }
});

test('only a fixed public version, an approved single text and the official news link cross the network boundary', async t => {
  const { run, state, requests, opened, prompts } = fixture(t);
  assert.equal(await run('network'), CORE_VERSION);
  assert.equal(await run('upload', '文字反馈'), true);
  assert.equal(requests.length, 3);
  assert.deepEqual(requests.map(r => r.options.method), ['GET', 'GET', 'POST']);
  for (const entry of requests) {
    assert.equal(entry.url, 'https://redeem.3gs.xyz/feedback');
    assert.equal(entry.options.credentials, 'omit');
    assert.equal(entry.options.redirect, 'error');
    assert.equal(entry.options.referrerPolicy, 'no-referrer');
  }
  const body = JSON.parse(requests[2].options.body);
  assert.deepEqual(Object.keys(body).sort(), ['id', 'message', 'version']);
  assert.ok(prompts[0].detail.endsWith(body.message));
  assert.ok(body.message.endsWith('文字反馈'));
  assert.equal(await run('navigation'), true);
  assert.deepEqual(opened, [['https://www.sanguosha.com/news', '_blank', 'noopener,noreferrer']]);
  state.confirmed = false;
  assert.equal(await run('upload', '第二次'), false);
  for (const key of ['reject', 'outdated', 'hidden', 'revoked']) {
    const h = fixture(t);
    if (key === 'reject') h.state.confirmed = false;
    if (key === 'outdated') h.state.latest = '1.0.0';
    if (key === 'hidden') h.state.onPrompt = () => h.state.clicked = false;
    if (key === 'revoked') h.state.onFetch = () => h.state.live = false;
    assert.equal(await h.run('upload', '内容'), false);
    assert.equal(h.requests.some(r => r.options.method === 'POST'), false);
  }
});
