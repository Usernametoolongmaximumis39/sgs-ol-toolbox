import test from 'node:test';
import assert from 'node:assert/strict';
import { createPluginNative } from '../src/core/plugin-native.js';
import { ResourceScope } from '../src/core/resources.js';
import { createPlayerReports } from '../src/plugins/player-info/reports.js';
import { reportFixture, reportFixturePlayers } from './fixtures/report-replay.js';

const gameId = '18446744073709551615';
const pending = { ok: true, status: 'pending', token: 'b'.repeat(64) };
const received = { ok: true, status: 'received' };
const post = 'https://report.3gs.xyz/api/reports';
const fileUrl = 'https://olgamevideofile.sanguosha.com/test.sip';
const flush = () => new Promise(resolve => setTimeout(resolve, 10));
async function until(condition) {
  for (let i = 0; i < 200; i++) {
    if (condition()) return;
    await flush();
  }
  assert.fail('timed out waiting for a report event');
}

function setup(t, replay = false) {
  const listeners = new Map(), prompts = [], requests = [];
  const state = { id: 41, scene: {}, bytes: reportFixture({ zip: !replay, compressed: true }) };
  const seats = reportFixturePlayers().map(p => ({ Seat: { Index: p.seat, Figure: p.figure,
    PlayerInfo: { ClientId: Number(p.userCode), NickName: '不应上传', OfficerLevel: p.officerLevel } } }));
  const classes = {
    GameContext: { GetModeType: () => 148, GetGroupID: () => 3, ServerID: 8 },
    LoginManager: { LoginUserName: 'only-for-game', IsOnLine: true },
    GameReplayManager: replay ? { IsReplaying: true, FileHead: { Tag: 'SanGuoShaServer' },
      Data: { Data: { buffer: new Uint8Array(state.bytes).buffer, length: state.bytes.length } } } : null,
  };
  const proxy = {
    _events: { close: { caller: { RequestRecord(id, caller, callback) {
      requests.push({ url: 'native', id });
      callback.call(caller, { code: 0, data: { record_url: fileUrl } }, id);
    } } } },
    on(type, owner, fn) { listeners.set(type, fn); }, off(type) { listeners.delete(type); },
  };
  const ctx = { scope: new ResourceScope(), game: {
    getClass: key => classes[key], getScene: () => state.scene, getSeatUIs: () => seats,
    getServerProxy: () => proxy, getSelf: () => ({ ClientId: state.id, NickName: '不应上传' }),
    getDispatcher: () => ({ ShowTextPrompt: text => prompts.push(text) }), isReplay: () => replay,
  }, window: { location: { hostname: 'web.sanguosha.com' }, async fetch(url, options) {
    requests.push({ url, ...options });
    if (url === post) return state.begin ? state.begin(options) : Response.json(pending, { status: 201 });
    if (url === post + '/replay') return state.upload ? state.upload(options) : Response.json(received);
    if (url === fileUrl) return new Response(state.bytes);
    throw new Error('Unknown route');
  } } };
  ctx.native = createPluginNative(ctx);
  const reports = createPlayerReports(ctx, () => {});
  const update = () => reports.update({ inGame: true, modeId: 148, isReplay: replay });
  update();
  t.after(() => ctx.scope.dispose());
  return { state, ctx, seats, requests, prompts, reports, update, at: (i = 1) => reports.forSeat({ ui: seats[i] }),
    settle: (id = gameId) => listeners.get('MsgGameOver')({ Protocol: { ModeType: 148, GoupID: 3, GameId: id } }) };
}

test('reporting sends only the confirmed choice and public identifiers, waits for settlement, then binds the exact recording', async t => {
  const f = setup(t), target = f.at();
  assert.equal(f.at(0), null);
  await assert.rejects(target.submit([]), /理由/);
  await assert.rejects(target.submit(['挂机', '挂机']), /理由/);
  await assert.rejects(target.submit(['挂机', '武将框黑一片']), /理由/);
  await assert.rejects(f.at(2).submit(['选垃圾武将']), /理由/);
  await assert.rejects(f.at(2).submit(['挂机', '刷牌烂']), /理由/);
  assert.equal(f.requests.length, 0);
  const sent = target.submit(['故意坑队友']);
  assert.equal(target.status, 'sending');
  await assert.rejects(target.submit(['烧条']), /重复/);
  assert.match(await sent, /登记/);
  assert.equal(f.at().status, 'pending');
  assert.equal(f.requests.length, 1);
  const [reporter, other] = reportFixturePlayers();
  assert.deepEqual(JSON.parse(f.requests[0].body), {
    mode: 35, rawMode: 148, rawGroup: 3, reporter, target: other, gameId: null, reasons: ['故意坑队友'],
  });
  f.settle(); f.settle();
  f.reports.update(null);
  await until(() => f.prompts.length);
  assert.match(f.prompts[0], /已收齐/);
  assert.equal(f.requests.length, 4);
  const [start, lookup, file, finish] = f.requests;
  assert.equal(start.url, post);
  assert.deepEqual(lookup, { url: 'native', id: gameId });
  assert.ok(f.requests.every(r => !r.url.includes('only-for-game')));
  assert.equal(file.url, fileUrl);
  assert.equal(finish.url, post + '/replay');
  assert.equal(finish.headers.Authorization, 'Bearer ' + pending.token);
  assert.equal(finish.headers['X-Game-Id'], gameId);
  assert.deepEqual(finish.body, f.state.bytes);
  for (const item of [start, file, finish]) {
    assert.equal(item.credentials, 'omit');
    assert.equal(item.redirect, 'error');
    assert.equal(item.referrerPolicy, 'no-referrer');
  }
});

test('redraw is an independent farmer reason in live play and replay, including supplements', async t => {
  for (const replay of [false, true]) {
    const f = setup(t, replay);
    await until(() => f.at());
    const farmer = f.at();
    await farmer.submit(['刷牌烂']);
    assert.deepEqual(farmer.submitted, ['刷牌烂']);
    await assert.rejects(farmer.submit(['刷牌烂']), /重复/);
    await farmer.submit(['故意坑队友']);
    assert.deepEqual(f.requests.filter(r => r.url === post).map(r => JSON.parse(r.body).reasons),
      [['刷牌烂'], ['刷牌烂', '故意坑队友']]);
  }
});

test('matching replay can be reported after the game without fetching it again or using the viewed player as self', async t => {
  const f = setup(t, true);
  f.seats[1].Seat.IsSelf = true;
  await until(() => f.at());
  assert.equal(f.requests.length, 0);
  assert.equal(f.at().replay, true);
  assert.match(await f.at().submit(['素质差']), /已收齐/);
  assert.equal(f.at().status, 'received');
  assert.deepEqual(f.requests.map(r => r.url), [post, post + '/replay']);
  const first = JSON.parse(f.requests[0].body);
  assert.equal(first.gameId, gameId);
  assert.equal(first.reporter.userCode, '0000000041');
  assert.equal(first.target.userCode, '0000000042');
  assert.deepEqual(Buffer.from(f.requests[1].body), f.state.bytes);
  await assert.rejects(f.at().submit(['素质差']), /重复/);
  assert.deepEqual(f.at().submitted, ['素质差']);
  assert.match(await f.at().submit(['菜比', '挂机']), /已收齐/);
  assert.deepEqual(f.at().submitted, ['素质差', '菜比', '挂机']);
  assert.deepEqual(JSON.parse(f.requests[2].body).reasons, f.at().submitted);
  assert.deepEqual(f.requests.map(r => r.url), [post, post + '/replay', post, post + '/replay']);
  f.state.upload = () => Response.json({}, { status: 422 });
  await assert.rejects(f.at().submit(['烧条']), /未接受/);
  assert.deepEqual(f.at().submitted, ['素质差', '菜比', '挂机']);
  assert.equal(f.at().status, 'received');
});

test('a replay report can only block a verified participant on the same recording and account', async t => {
  const f = setup(t, true), calls = [];
  const friends = { IsInBlackFriendsList: () => false, BecomeBlackFriend: name => calls.push(name) };
  f.ctx.game.getServerProxy()._events = { FsCAddFriendsNtf: { caller: friends } };
  await until(() => f.at());
  assert.equal(f.at().block.status, 'unavailable', 'ambiguous native names');
  f.seats[1].Seat.PlayerInfo.NickNameForLocal = '录像玩家';
  const action = f.at().block;
  assert.equal(action.status, '');
  await f.at().submit(['挂机']);
  assert.deepEqual(calls, [], 'reporting alone is never consent');
  f.reports.update(null);
  action.run();
  assert.deepEqual(calls, []);
  assert.doesNotMatch(f.requests[0].body, /录像玩家|block|blacklist/i);
});

test('live supplements upload only the latest confirmed union when settlement races a registration', async t => {
  for (const accepted of [true, false]) {
    const f = setup(t), first = ['烧条', '选垃圾武将'];
    await f.at().submit(first);
    assert.deepEqual(f.at().submitted, first);
    const next = { ...pending, token: 'c'.repeat(64) };
    const deferred = Promise.withResolvers();
    f.state.begin = () => deferred.promise;
    const task = f.at().submit(['烧条', '菜比', '挂机']);
    assert.deepEqual(JSON.parse(f.requests[1].body).reasons, [...first, '菜比', '挂机']);
    assert.equal(f.at().status, 'sending');
    assert.deepEqual(f.at().submitted, first);
    f.settle(); await flush();
    assert.equal(f.requests.length, 2);
    deferred.resolve(accepted ? Response.json(next) : Response.json({}, { status: 400 }));
    if (accepted) assert.match(await task, /已收齐/);
    else {
      await assert.rejects(task, /未接受/);
      assert.match(f.prompts[0], /先前登记/);
    }
    assert.deepEqual(f.requests.filter(r => r.url.endsWith('/replay')).map(r => r.headers.Authorization),
      ['Bearer ' + (accepted ? next : pending).token]);
  }
});

test('a rejected supplement can be retried without losing the earlier pending registration', async t => {
  const f = setup(t);
  await f.at().submit(['菜比']);
  f.state.begin = () => Response.json({}, { status: 429 });
  await assert.rejects(f.at().submit(['烧条']), /频繁/);
  assert.deepEqual(f.at().submitted, ['菜比']);
  assert.equal(f.at().status, 'pending');
  f.state.begin = null;
  await f.at().submit(['挂机']);
  assert.deepEqual(f.at().submitted, ['菜比', '挂机']);
  assert.deepEqual(JSON.parse(f.requests[2].body).reasons, f.at().submitted);
});

test('unconfirmed receipts do not report success, and eligibility is rechecked at the click', async t => {
  const f = setup(t), target = f.at();
  f.seats[1].Seat.Figure = 1;
  await assert.rejects(target.submit(['故意坑队友']), /理由/);
  await assert.rejects(target.submit(['刷牌烂']), /理由/);
  f.seats[1].Seat.PlayerInfo.ClientId = 45;
  await assert.rejects(target.submit(['挂机']), /变化/);
  f.seats[1].Seat.PlayerInfo.ClientId = 42;
  assert.equal(f.requests.length, 0);
  for (const receipt of [received, { ...pending, token: '' }, { ...pending, ok: false }]) {
    f.state.begin = () => Response.json(receipt);
    await assert.rejects(target.submit(['挂机']), /确认/);
    assert.equal(target.status, '');
  }
  f.settle();
  await flush();
  assert.equal(f.requests.length, 3);
});

test('settlement before registration response is not lost or sent twice', async t => {
  const f = setup(t);
  let send;
  f.state.begin = () => new Promise(resolve => { send = () => resolve(Response.json(pending)); });
  const task = f.at().submit(['烧条']);
  f.settle(); await flush();
  assert.equal(f.requests.length, 1);
  send();
  assert.match(await task, /已收齐/);
  assert.equal(f.requests.length, 4);
});

test('two reports share one official download but require independent confirmations', async t => {
  const f = setup(t);
  await f.at().submit(['烧条']);
  f.state.begin = () => Response.json({ ...pending, token: 'a'.repeat(64) });
  await f.at(2).submit(['挂机']);
  f.settle();
  await until(() => f.prompts.length === 2);
  assert.equal(f.requests.filter(r => r.url === fileUrl).length, 1);
  assert.equal(new Set(f.requests.filter(r => r.url.endsWith('/replay')).map(r => r.headers.Authorization)).size, 2);
});

test('wrong game or officer level never reaches the upload endpoint, and a missing game ID never starts a lookup', async t => {
  for (const [id, bytes] of [['6', reportFixture()], [gameId, reportFixture({ players:
    reportFixturePlayers().map(p => ({ ...p, officerLevel: 3 })) })], [null, null]]) {
    const f = setup(t);
    f.state.bytes = bytes;
    await f.at().submit(['素质差']);
    f.settle(id);
    await until(() => f.prompts.length);
    assert.doesNotMatch(f.prompts[0], /已收齐/);
    assert.equal(f.requests.length, id ? 3 : 1);
    assert.ok(!f.requests.some(r => r.url === post + '/replay'));
  }
});

test('switching accounts and disabling abort pending work without posting under a different account', async t => {
  for (const change of [f => { f.state.id = 42; f.update(); }, f => f.ctx.scope.dispose()]) {
    const f = setup(t);
    let send;
    f.state.begin = () => new Promise(resolve => { send = () => resolve(Response.json(pending)); });
    const task = f.at().submit(['烧条']);
    change(f);
    assert.equal(f.requests[0].signal.aborted, true);
    send();
    await assert.rejects(task, /变化/);
    assert.equal(f.requests.length, 1);
    assert.deepEqual(f.prompts, []);
  }
});
