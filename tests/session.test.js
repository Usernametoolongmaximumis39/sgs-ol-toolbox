import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionJournal, installMessageBridge } from '../src/core/session.js';
import { ResourceScope } from '../src/core/resources.js';
import { readNativeAccount } from '../src/core/plugin-native.js';

// Contract fixtures reconstructed from the observed userscript event adapter.
// These are synthetic packets, not captures of an authenticated game session.
function harness(t, targets = []) {
  const journal = new SessionJournal(), scope = new ResourceScope(), calls = [];
  const win = { console: { log(...args) { calls.push(args); return 'console-result'; } } };
  let current = targets;
  const bridge = installMessageBridge(win, journal, scope, () => {}, { getTargets: () => current });
  t.after(() => scope.dispose());
  return { journal, scope, win, bridge, calls, replaceTargets(value) { current = value; bridge.check(); } };
}

test('native dispatch records packets with prototype getters when console logging is silent', async t => {
  let nativeThis, nativeArgs;
  const target = { event(...args) { nativeThis = this; nativeArgs = args; return 'native-result'; } };
  const { journal, bridge, calls } = harness(t, [{ name: 'ServerProxy', target }]);
  const cards = new Uint32Array([10001, 10002]);
  class StartPacket {
    get ClassName() { return 'MsgGamePlayCardNtf'; }
    get CardList() { return cards; }
    get IsResume() { return false; }
    get UnrelatedBrokenGetter() { throw new Error('unused field'); }
  }
  const packet = new StartPacket(), receiver = {};
  Object.defineProperty(packet, 'SeatID', { value: 2, enumerable: false });
  assert.equal(target.event.call(receiver, 'MsgGamePlayCardNtf', packet, 'extra'), 'native-result');
  assert.equal(nativeThis, receiver); assert.deepEqual(nativeArgs, ['MsgGamePlayCardNtf', packet, 'extra']);
  cards[0] = 777;
  await bridge.flush();
  assert.equal(calls.length, 0); assert.equal(journal.events.length, 1); assert.equal(journal.incomplete, false);
  assert.deepEqual(journal.events[0].payload.CardList, [10001, 10002]);
  assert.equal(journal.events[0].payload.SeatID, 2);
  assert.deepEqual(journal.events[0].payload.CardList, [10001, 10002]);
  assert.equal(bridge.getStatus().native, 1);
  assert.deepEqual(bridge.getStatus().targets, ['ServerProxy']);
});

test('native event names identify classless payloads and unwrap Laya single-argument arrays', async t => {
  const originalArgs = [], target = { event(...args) { originalArgs.push(args); } };
  const { journal, bridge } = harness(t, [{ name: 'ActivityManager', target }]);
  const payload = { Protocol: { FromZone: 5, ToZone: 2, CardIDs: [10001] } }, args = [payload];
  target.event('PubGsCMoveCard', args);
  await bridge.flush();
  assert.equal(journal.events[0].type, 'PubGsCMoveCard');
  assert.deepEqual(journal.events[0].payload, payload.Protocol);
  assert.equal(originalArgs[0][1], args);
  target.event('not-a-protocol', { ClassName: 'decodeClientGetCardInfoResp', ProtoObj: { seatId: 2, cardList: [10002] } });
  await bridge.flush();
  assert.equal(journal.events[1].type, 'decodeClientGetCardInfoResp');
  assert.deepEqual(journal.events[1].payload, { SeatID: 2, CardIDs: [10002] });
});

test('console finds the protocol argument before trailing diagnostic values', async t => {
  const { win, journal, bridge } = harness(t);
  const packet = { ClassName: 'PubGsCMoveCard', CardIDs: [10001] };
  assert.equal(win.console.log('recv', packet, 'elapsed', 0), 'console-result');
  await bridge.flush();
  assert.equal(journal.events.length, 1);
  win.console.log('send', packet, 'elapsed', 0);
  await bridge.flush();
  assert.equal(journal.events.length, 1);
});

test('the same packet through console and two dispatchers is delivered only once', async t => {
  const proxy = { event() {} }, activity = { event() {} };
  const { win, journal, bridge } = harness(t, [{ name: 'ServerProxy', target: proxy }, { name: 'ActivityManager', target: activity }]);
  for (const reverse of [false, true]) {
    const packet = { ClassName: 'PubGsCMoveCard', CardIDs: [10001], ToZone: 2 };
    if (reverse) proxy.event(packet.ClassName, packet);
    win.console.log('recv', packet);
    if (!reverse) proxy.event(packet.ClassName, packet);
    activity.event(packet.ClassName, packet);
  }
  await bridge.flush();
  assert.equal(journal.events.length, 2);
});

test('identical legitimate repeated packets are retained even when the client reuses an object', async t => {
  const target = { event() {} }, { win, journal, bridge } = harness(t, [{ name: 'ServerProxy', target }]);
  const packet = { ClassName: 'PubGsCMoveCard', CardIDs: [10001] };
  win.console.log('recv', packet); win.console.log('recv', packet);
  target.event(packet.ClassName, packet); target.event(packet.ClassName, packet);
  await bridge.flush();
  assert.equal(journal.events.length, 2);
  target.event(packet.ClassName, { ...packet }); target.event(packet.ClassName, { ...packet });
  await bridge.flush();
  assert.equal(journal.events.length, 4);
});

test('different console and native objects pair by normalized body despite wrappers and key ordering', async t => {
  const proxy = { event() {} }, activity = { event() {} };
  const { win, journal, bridge } = harness(t, [{ name: 'ServerProxy', target: proxy }, { name: 'ActivityManager', target: activity }]);
  win.console.log('recv', {
    ClassName: 'PubGsCMoveCard', CardIDs: new Uint32Array([10001]), FromZone: 5, ToZone: 2, CardCount: 1,
  });
  proxy.event('PubGsCMoveCard', {
    Protocol: { CardCount: 1, ToZone: 2, FromZone: 5, CardIDs: [10001] },
  });
  activity.event('PubGsCMoveCard', {
    ProtoObj: { FromZone: 5, CardCount: 1, CardIDs: [10001], ToZone: 2 },
  });
  await bridge.flush();
  assert.equal(journal.events.length, 1);
  assert.deepEqual(journal.events[0].payload.CardIDs, [10001]);
});

test('the native login wrapper and the console echo supply the same account observation', async t => {
  let nativeReply, privateReads = 0;
  const target = { event(_name, packet) { nativeReply = packet; } };
  const { win, journal, bridge } = harness(t, [{ name: 'ServerProxy', target }]);
  const protocol = { get UserID() { return 12345; }, get ticket() { privateReads++; } };
  const packet = { get Protocol() { return protocol; }, get Data() { privateReads++; } };
  target.event('ClientLoginRep', packet);
  win.console.log('recv', { ClassName: 'ClientLoginRep', UserID: 12345 });
  await bridge.flush();
  assert.equal(nativeReply, packet);
  assert.equal(privateReads, 0);
  assert.equal(journal.events.length, 1);
  assert.deepEqual(journal.events[0].payload, { userID: 12345 });
});

test('the hidden native login identity is synchronous, connection-bound and used only while online', t => {
  const manager = { IsOnLine: false, IsAccountLoggingOut: false };
  const target = { ConnectedSucess1: true, ConnId: 10, _events: { error: { caller: manager } }, event(type) {
    if (type === 'ClientLoginRep') {
      assert.equal(bridge.getLoginAccount(target), null, 'publish the identity only after the native callback');
      manager.IsOnLine = true;
    }
  } };
  const { bridge, scope } = harness(t, [{ name: 'ServerProxy', target }]);
  const ctx = { game: { getClass: () => null, getServerProxy: () => target, getSelf: () => null,
    getLoginAccount: () => bridge.getLoginAccount(target) } };
  const account = () => readNativeAccount(ctx).id;
  const login = { Id: 20202, Result: 2, UserID: 12345, Nickname: '甲', get token() { assert.fail('must not read credentials'); } };
  assert.equal(account(), '');
  target.event('ClientLoginRep', [{ Protocol: login }]);
  assert.deepEqual(readNativeAccount(ctx), { id: '12345', nickname: '甲' });
  ctx.game.getSelf = () => ({ ClientId: 12345 });
  assert.deepEqual(readNativeAccount(ctx), { id: '12345', nickname: '甲' });
  ctx.game.getSelf = () => ({ ClientId: 23456 });
  assert.deepEqual(readNativeAccount(ctx), { id: '23456', nickname: '' }, 'never fill another player’s nickname');
  ctx.game.getSelf = () => null;
  assert.equal(bridge.getLoginAccount({ ...target }), null);
  manager.IsOnLine = false;
  assert.equal(account(), '');
  manager.IsOnLine = true;
  manager.IsAccountLoggingOut = true;
  assert.equal(account(), '');
  manager.IsAccountLoggingOut = false;
  target.ConnId++;
  assert.equal(account(), '');
  target.event('ClientLoginRep', { Protocol: { Id: 20202, Result: 1, UserID: 23456 } });
  assert.equal(account(), '23456');
  target.event('close');
  assert.equal(account(), '');
  target.event('ClientLoginRep', { Protocol: { Id: 20202, Result: 1, UserID: 34567 } });
  scope.dispose();
  assert.equal(account(), '');
});

test('unacknowledged, secondary socket, and console replies cannot become the active account', t => {
  let action;
  const target = { ConnId: 10, ConnectedSucess1: true, event: type => { if (type === 'ClientLoginRep') action?.(); } };
  const { win, bridge } = harness(t, [{ name: 'ServerProxy', target }]);
  const replay = (Result, extra) => target.event('ClientLoginRep', { Protocol: { Id: 20202, Result, UserID: 200, ...extra } });
  const id = () => bridge.getLoginAccount(target)?.id || '';
  win.console.log('recv', { ClassName: 'ClientLoginRep', UserID: 200, Result: 1 });
  replay(1, { FromSocket2: true });
  assert.equal(id(), '');
  action = () => { throw new Error('native failed'); };
  assert.throws(() => replay(1), /native failed/);
  assert.equal(id(), '');
  action = () => { target.event('ClientLogoutRep'); };
  replay(1);
  assert.equal(id(), '', 'native logout during dispatch cannot resurrect the reply');
  action = null;
  replay(1);
  replay(1, { FromSocket2: true, UserID: 300 });
  assert.equal(id(), '200');
  replay(8);
  assert.equal(id(), '');
});

test('body pairing across independent wrapper objects preserves repeated same-source deliveries', async t => {
  const target = { event() {} }, { win, journal, bridge } = harness(t, [{ name: 'ServerProxy', target }]);
  const payload = () => ({ CardIDs: [10001], FromZone: 5, ToZone: 2 });
  // Two actual deliveries with equal contents; the native route sees its own
  // packet objects after the two console copies have already been observed.
  win.console.log('recv', { ClassName: 'PubGsCMoveCard', ...payload() });
  win.console.log('recv', { ClassName: 'PubGsCMoveCard', ...payload() });
  target.event('PubGsCMoveCard', { Protocol: payload() });
  target.event('PubGsCMoveCard', { ProtoObj: payload() });
  await bridge.flush();
  assert.equal(journal.events.length, 2);
  target.event('PubGsCMoveCard', { Protocol: payload() });
  await bridge.flush();
  assert.equal(journal.events.length, 3);
});

test('console and native initial-deck copies reset the session once when their wrappers differ', async t => {
  const target = { event() {} }, { win, journal, bridge } = harness(t, [{ name: 'ServerProxy', target }]);
  const sessionId = journal.sessionId;
  win.console.log('recv', { ClassName: 'MsgGamePlayCardNtf', CardList: [10001, 10002], IsResume: false });
  target.event('MsgGamePlayCardNtf', { Protocol: { IsResume: false, CardList: [10001, 10002] } });
  await bridge.flush();
  assert.equal(journal.sessionId, sessionId + 1);
  assert.equal(journal.events.length, 1);
});

test('packet reuse after a microtask and changed content are not mistaken for old duplicates', async t => {
  const target = { event() {} }, { win, journal, bridge } = harness(t, [{ name: 'ServerProxy', target }]);
  const packet = { ClassName: 'PubGsCMoveCard', CardIDs: [10001] };
  win.console.log('recv', packet); target.event(packet.ClassName, packet);
  await Promise.resolve();
  target.event(packet.ClassName, packet);
  packet.CardIDs = [10002];
  win.console.log('recv', packet); target.event(packet.ClassName, packet);
  await bridge.flush();
  assert.deepEqual(journal.events.map(e => e.payload.CardIDs), [[10001], [10001], [10002]]);
});

test('scene target replacement stops observing the old instance and disposal restores descriptors', async t => {
  const oldTarget = { event() { return 'old'; } }, nextTarget = { event() { return 'next'; } };
  const oldDescriptor = Object.getOwnPropertyDescriptor(oldTarget, 'event'), nextDescriptor = Object.getOwnPropertyDescriptor(nextTarget, 'event');
  const { journal, scope, bridge, replaceTargets } = harness(t, [{ name: 'ServerProxy', target: oldTarget }]);
  const packet = { ClassName: 'PubGsCMoveCard' };
  oldTarget.event(packet.ClassName, packet);
  replaceTargets([{ name: 'ServerProxy', target: nextTarget }]);
  assert.deepEqual(Object.getOwnPropertyDescriptor(oldTarget, 'event'), oldDescriptor);
  oldTarget.event(packet.ClassName, {}); nextTarget.event(packet.ClassName, {});
  await bridge.flush();
  assert.equal(journal.events.length, 2);
  scope.dispose();
  assert.deepEqual(Object.getOwnPropertyDescriptor(nextTarget, 'event'), nextDescriptor);
  nextTarget.event(packet.ClassName, {});
  await bridge.flush();
  assert.equal(journal.events.length, 2);
});

test('disposing the bridge only visits current targets after repeated scene switches', t => {
  const { scope, replaceTargets } = harness(t);
  const native = () => 'native';
  let releasedReads = 0, previous;
  for (let i = 0; i < 128; i++) {
    const state = { event: native, detached: false };
    const target = new Proxy(state, {
      get(obj, key) {
        if (key === 'event' && obj.detached) releasedReads++;
        return obj[key];
      },
    });
    replaceTargets([{ name: 'GameScene', target }]);
    if (previous) {
      assert.equal(previous.event, native);
      previous.detached = true;
    }
    previous = state;
  }
  assert.notEqual(previous.event, native);
  scope.dispose();
  assert.equal(previous.event, native);
  assert.equal(releasedReads, 0);
});

test('a hook restoring an earlier bridge wrapper before teardown leaves the original method intact', t => {
  const native = () => 'native', target = { event: native };
  const { bridge, scope } = harness(t, [{ name: 'ServerProxy', target }]);
  const earlier = target.event;
  target.event = () => earlier.call(target);
  bridge.check();
  target.event = earlier;
  scope.dispose();
  assert.equal(target.event, native);
});

test('a later native wrapper remains intact and retained bridge wrappers become inert on disposal', async t => {
  const native = () => 'native', target = { event: native };
  const { bridge, journal, scope } = harness(t, [{ name: 'ServerProxy', target }]);
  const first = target.event;
  const thirdParty = function (...args) { return Reflect.apply(first, this, args); };
  target.event = thirdParty; bridge.check();
  assert.equal(target.event('PubGsCMoveCard', {}), 'native');
  await bridge.flush();
  assert.equal(journal.events.length, 1);
  scope.dispose();
  assert.equal(target.event, thirdParty);
  target.event('PubGsCMoveCard', {});
  await bridge.flush();
  assert.equal(journal.events.length, 1);
});

test('the bridge observes a complete replacement of the native event method', async t => {
  const target = { event: () => 'initial' };
  const { bridge, journal, scope } = harness(t, [{ name: 'ServerProxy', target }]);
  const replacement = () => 'replacement';
  target.event = replacement;
  bridge.check();
  assert.equal(target.event('PubGsCMoveCard', {}), 'replacement');
  await bridge.flush();
  assert.equal(journal.events.length, 1);
  scope.dispose();
  assert.equal(target.event, replacement);
});

for (const effectsFirst of [false, true]) {
  test(`the draw observer keeps one native event entry across 20 refreshes (effects first: ${effectsFirst})`, async t => {
    const { nativeEventPatchTarget } = await import('../src/shared/native-event-hooks.js?effects');
    const replyEvent = 'PubGsCMoveCard';
    let nativeCalls = 0;
    const native = function (name) {
      assert.equal(this, proxy);
      assert.equal(name, replyEvent);
      nativeCalls++;
      return 'native';
    };
    const proxy = { event: native };
    const patchTarget = nativeEventPatchTarget(proxy);

    function refresh(manager) {
      assert.equal(nativeEventPatchTarget(proxy), patchTarget);
      const descriptor = Object.getOwnPropertyDescriptor(patchTarget, 'event');
      const original = patchTarget.event;
      const wrapper = function (...args) {
        assert.equal(this, proxy);
        Reflect.apply(original, this, args);
        if (args[0] === replyEvent) manager.replies.push(args[1]);
      };
      if (effectsFirst) Object.defineProperty(patchTarget, 'event', { ...descriptor, value: wrapper });
      else patchTarget.event = wrapper;
      return () => {
        assert.equal(patchTarget.event, wrapper);
        if (effectsFirst) Object.defineProperty(patchTarget, 'event', descriptor);
        else patchTarget.event = original;
      };
    }

    const firstManager = { replies: [] };
    let release = effectsFirst ? refresh(firstManager) : null;
    const { bridge, journal, scope } = harness(t, [{ name: 'ServerProxy', target: proxy }]);
    const entry = proxy.event;
    if (!release) release = refresh(firstManager);
    assert.equal(proxy.event, entry);

    for (let cycle = 0; cycle < 20; cycle++) {
      release();
      if (cycle % 2 === 0) bridge.check();
      const manager = { replies: [] };
      release = refresh(manager);
      bridge.check();
      assert.equal(proxy.event, entry);
      const reply = {};
      assert.equal(proxy.event(replyEvent, reply), 'native');
      assert.deepEqual(manager.replies, [reply]);
    }
    await bridge.flush();
    assert.equal(nativeCalls, 20);
    assert.equal(journal.events.length, 20);
    assert.deepEqual(firstManager.replies, []);

    const lastManager = { replies: [] };
    release();
    assert.equal(proxy.event, entry);
    proxy.event(replyEvent, {});
    await bridge.flush();
    assert.equal(journal.events.length, 21);

    release = refresh(lastManager);
    const thirdParty = function (...args) { return Reflect.apply(entry, this, args); };
    proxy.event = thirdParty;
    bridge.check();
    assert.equal(proxy.event(replyEvent, {}), 'native');
    await bridge.flush();
    assert.equal(lastManager.replies.length, 1);
    assert.equal(journal.events.length, 22);

    scope.dispose();
    assert.equal(proxy.event(replyEvent, {}), 'native');
    assert.equal(lastManager.replies.length, 2);
    release();
    assert.equal(proxy.event, thirdParty);
    assert.equal(proxy.event(replyEvent, {}), 'native');
    assert.equal(lastManager.replies.length, 2);
    await bridge.flush();
    assert.equal(journal.events.length, 22);
    assert.equal(nativeCalls, 24);
  });
}

test('native errors and an unavailable console do not block game delivery or the other capture route', async t => {
  const target = { event() { throw new Error('native-handler-failure'); } };
  const journal = new SessionJournal(), scope = new ResourceScope(), win = { console: {} };
  Object.defineProperty(win.console, 'log', { get: () => () => {}, configurable: false });
  const bridge = installMessageBridge(win, journal, scope, () => {}, { getTargets: () => [{ name: 'ServerProxy', target }] });
  t.after(() => scope.dispose());
  assert.throws(() => target.event('PubGsCMoveCard', {}), /native-handler-failure/);
  await bridge.flush();
  assert.equal(journal.events.length, 1); assert.equal(bridge.error, '');
  assert.equal(bridge.getStatus().errors.length, 1);
});

test('all supported nested packet wrappers reset the journal on a new initial deck', () => {
  const wrappers = [
    body => body, body => ({ Protocol: body }), body => ({ ProtoObj: body }),
    body => ({ Data: body }), body => ({ msg: body }),
    body => ({ Data: { Protocol: body } }), body => ({ Msg: { data: { protoObj: body } } }),
  ];
  for (const wrap of wrappers) {
    const journal = new SessionJournal(); journal.push('PubGsCMoveCard', { CardIDs: [999] });
    const before = journal.sessionId;
    journal.push('MsgGamePlayCardNtf', wrap({ CardList: [10001], IsResume: false }));
    assert.equal(journal.sessionId, before + 1, JSON.stringify(wrap({ CardList: [10001] })));
    assert.equal(journal.events.length, 1);
    assert.equal(journal.incomplete, false);
  }
  const journal = new SessionJournal();
  journal.push('MsgGamePlayCardNtf', { CardList: [] }); assert.equal(journal.incomplete, true);
  journal.push('MsgGamePlayCardNtf', { CardList: [], Protocol: { card_list: [10001] } }); assert.equal(journal.incomplete, false);
});
