import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { createPluginNative } from '../src/core/plugin-native.js';
import { ResourceScope } from '../src/core/resources.js';
import { createPlayerReports } from '../src/plugins/player-info/reports.js';
import { blacklistedCode } from '../src/plugins/player-info/report-blacklist.js';
import { reportFixturePlayers } from './fixtures/report-replay.js';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));
async function until(condition) {
  for (let i = 0; i < 100 && !condition(); i++) await flush();
  assert.ok(condition(), 'timed out waiting for warning lookup');
}
const digest = code => createHash('sha256').update('report.3gs.xyz:v1:' + code).digest('hex');

function setup(t, rawMode = 148) {
  const listeners = new Map(), requests = [], messages = [];
  const state = { id: 41, replay: false, now: 1, scene: {}, viewer: false };
  const players = reportFixturePlayers(rawMode);
  const roster = players.map(p => ({ SeatID: p.seat, ClientID: Number(p.userCode) }));
  const seats = players.map(p => ({ Seat: { Index: p.seat, Figure: p.figure, FixedViewId: players.length - p.seat,
    PlayerInfo: { ClientId: Number(p.userCode), Nickname: '昵称' + p.seat, OfficerLevel: p.officerLevel } } }));
  const proxy = { on(type, owner, fn) { listeners.set(type, fn); }, off(type) { listeners.delete(type); } };
  const classes = { GameContext: { GetModeType: () => rawMode, GetGroupID: () => rawMode === 160 ? 2 : 3,
    IsViewerOrReplay: () => state.viewer || state.replay } };
  const ctx = { scope: new ResourceScope(), now: () => state.now, game: {
    getScene: () => state.scene, getSeatUIs: () => seats, getSelf: () => ({ ClientId: state.id }),
    getClass: key => classes[key], isReplay: () => state.replay, getServerProxy: () => proxy,
    getDispatcher: () => ({ ShowTextPrompt: text => messages.push(text) }),
  }, window: { location: { hostname: 'web.sanguosha.com' }, crypto: webcrypto,
    async fetch(url, options) {
      requests.push({ url, ...options });
      return state.respond ? state.respond() : Response.json({ ok: true, levels: players.slice(1).map(() => 'red') });
    },
  } };
  ctx.native = createPluginNative(ctx);
  const reports = createPlayerReports(ctx, () => {});
  const emit = (type, packet = {}) => listeners.get(type)({ Protocol: packet });
  const start = extra => emit('GsCModifyUserseatNtf', { IsGameStart: true, Infos: roster, ...extra });
  const update = enabled => reports.update({ inGame: true, isReplay: state.replay, modeId: rawMode }, enabled);
  t.after(() => { ctx.scope.dispose(); assert.equal(listeners.size, 0); });
  return { ctx, state, classes, players, seats, reports, roster, messages, requests, emit, start, update };
}

function encounter(t, mode = 164) {
  const f = setup(t, mode);
  f.state.scene.SceneName = 'RogueLikeGameScene';
  // No boss tag, officer ranks, game number or replay. The NPC and the actor
  // have the same name; only the account and robot signals distinguish them.
  f.seats.forEach(({ Seat }, i) => {
    Seat.Index = [0, 5, 2][i]; Seat.Figure = [1, 4, 3][i];
    delete Seat.PlayerInfo.OfficerLevel;
    Seat.PlayerInfo.Nickname = '同名';
  });
  f.seats[2].Seat.PlayerInfo.ClientId = 4000000043;
  return f;
}

function tacticPacket(f, roles) {
  f.emit('decodeRogueAttrInfoPvPNtf', { Data: { ProtoObj: { roles } } });
}
async function actorBody(f, report = f.update(false).report) {
  f.state.respond = () => Response.json({ ok: true, status: 'received', level: 'none' });
  await report.submit();
  return JSON.parse(f.requests.at(-1).body);
}
const actorReport = { scope: 'shanhe', reporter: '0000000041', target: '0000000042' };

test('Shanhe confirmation reads late, seat-specific tactics and never sends skills, cards or the other roles', async t => {
  const f = encounter(t);
  delete f.classes.GameContext;
  const { report } = f.update(false);
  const actor = { seatId: 5, exTactic: [2197, 2120], disableTactic: [2001], exSpell: [3189], handcard: [42] };
  tacticPacket(f, [{ exTactic: [2104] }, { seatId: 2, exTactic: [2196] }, actor]);
  actor.exTactic.length = 0;
  actor.disableTactic[0] = 2042;
  f.seats.reverse();
  await flush();
  assert.equal(f.requests.length, 0);
  assert.deepEqual(await actorBody(f, report), { ...actorReport, tactics: [2197, 2120, 2001], disabledTactics: [2001] });
});

test('Shanhe distinguishes an empty actor snapshot from absent, malformed or ambiguous evidence', async t => {
  for (const [roles, expected] of [
    [[{ seatId: 5, exTactic: [] }], { tactics: [] }],
    [[{ seatId: 5, exSpell: [3189] }], { tactics: [] }],
    [[{ seatId: 5, disableTactic: [2196] }], { tactics: [2196], disabledTactics: [2196] }],
    [[{ seatId: 2, exTactic: [2196] }], {}],
    [[{ seatId: 5, exTactic: null }], {}],
    [[{ seatId: 5, exTactic: [2197, '2120'] }], {}],
    [[{ seatId: 5, exTactic: [2197] }, { seatId: 5 }], {}],
    [[{ seatId: 5, exTactic: [2197] }, { seatId: 2, exTactic: Array(34).fill(2001) }], { tactics: [2197] }],
  ]) {
    const f = encounter(t, 151);
    f.classes.GameContext.roguePvpAttrInfo = { roles };
    f.seats[1].Seat.GetAllZhanfaIds = () => [2120];
    assert.deepEqual(await actorBody(f), { ...actorReport, ...expected });
  }
  const f = encounter(t);
  f.seats[0].Seat.Index = 5;
  f.seats[1].Seat.Index = 0;
  tacticPacket(f, [{ exTactic: [2196, 2119] }, { seatId: 5, exTactic: [2001] }]);
  await flush();
  assert.deepEqual(await actorBody(f), { ...actorReport, tactics: [2196, 2119] });
});

test('Shanhe does not attribute general skills, self or arena decorations to an actor without a loadout snapshot', async t => {
  for (const ids of [[], undefined, [2196, 2119]]) {
    const f = encounter(t, 151);
    f.seats[0].Seat.GetAllZhanfaIds = () => [2001];
    f.seats[1].Seat.Rogue1v1Zhanfas = [2001];
    f.seats[1].Seat.GetAllZhanfaIds = () => ids;
    assert.deepEqual(await actorBody(f), actorReport);
  }
});

test('Shanhe preserves a snapshot preceding the start marker only in the same scene and session', async t => {
  for (const event of ['same', 'scene', 'session']) {
    const f = encounter(t);
    if (event === 'session') f.update(false);
    tacticPacket(f, [{ seatId: 5, exTactic: [2197, 2120] }]);
    if (event === 'session') {
      f.reports.update({ inGame: false }, false);
      f.update(false);
    } else {
      f.start();
      if (event === 'scene') f.state.scene = { SceneName: 'RogueLikeGameScene' };
    }
    await flush();
    assert.deepEqual(await actorBody(f), { ...actorReport, ...(event === 'same' && { tactics: [2197, 2120] }) }, event);
  }
});

test('Shanhe keeps opening information in the same encounter and drops it on actor change, reconnect or transition', async t => {
  for (const event of ['opening', 'actor', 'resume', 'leave', 'scene']) {
    const f = encounter(t);
    if (event === 'opening') f.start();
    else f.update(false);
    tacticPacket(f, [{ seatId: 5, exTactic: [2196] }]);
    await flush();
    if (event === 'actor') f.seats[1].Seat.PlayerInfo.ClientId = 44;
    if (event === 'resume') f.emit('MsgReconnectGame');
    if (event === 'leave') f.emit('ClientLeavetableRep');
    if (event === 'scene') f.state.scene = { SceneName: 'RogueLikeGameScene' };
    await flush();
    assert.deepEqual(await actorBody(f), { ...actorReport, ...(event === 'opening' && { tactics: [2196] }),
      ...(event === 'actor' && { target: '0000000044' }) }, event);
  }
});

test('Shanhe only queries the other human once and never queues replay work, even on a delayed warning response', async t => {
  const f = encounter(t), slow = Promise.withResolvers();
  f.state.respond = () => f.requests.length === 1 ? slow.promise : Response.json({ ok: true, status: 'received', level: 'red' });
  const row = f.update();
  assert.equal(row.ui, f.seats[1]);
  assert.equal(row.name, '同名');
  assert.equal(f.reports.forSeat({ ui: row.ui }), null);
  assert.deepEqual(row.report.reasons, []);
  f.seats.reverse();
  assert.equal(f.update().report, row.report);
  await until(() => f.requests.length);
  const hash = createHash('sha256').update('report.3gs.xyz:shanhe:v1:0000000042').digest('hex');
  assert.equal(f.requests[0].url, 'https://report.3gs.xyz/api/reports/warnings');
  assert.deepEqual(JSON.parse(f.requests[0].body), { scope: 'shanhe', targets: [hash] });
  const submit = row.report.submit();
  await assert.rejects(row.report.submit(), /重复/);
  assert.match(await submit, /标红/);
  assert.equal(row.report.status, 'received');
  assert.equal(row.report.red, true);
  slow.resolve(Response.json({ ok: true, levels: ['none'] }));
  await flush();
  assert.equal(f.update().report.red, true);
  await assert.rejects(row.report.submit(), /重复/);
  assert.equal(f.requests[1].url, 'https://report.3gs.xyz/api/reports');
  assert.deepEqual(JSON.parse(f.requests[1].body), { scope: 'shanhe', reporter: '0000000041', target: '0000000042' });
  for (const req of f.requests) assert.deepEqual([req.credentials, req.referrerPolicy, req.cache, req.redirect],
    ['omit', 'no-referrer', 'no-store', 'error']);
  f.emit('MsgGameOver', { GameId: '44' }); await flush();
  assert.equal(f.update(), null);
  assert.equal(f.requests.length, 2);
  assert.deepEqual(f.messages, []);
});

test('Shanhe identifies the other human with private GameContext and disabled card queries', async t => {
  const f = encounter(t, 151);
  delete f.classes.GameContext;
  const row = f.update(false);
  await flush();
  assert.equal(row.ui, f.seats[1]);
  assert.equal(f.requests.length, 0);
  f.state.respond = () => Response.json({ ok: true, status: 'pending', token: 'a'.repeat(64) });
  await assert.rejects(row.report.submit(), /未能确认/);
  assert.equal(row.report.status, '');
  f.state.respond = () => Response.json({ ok: true, status: 'received', level: 'none' });
  await row.report.submit();
  assert.equal(row.report.red, false);
  assert.equal(f.requests.length, 2);
  f.state.scene = { SceneName: 'RogueLikeGameScene' };
  f.state.respond = () => Response.json({ ok: true, levels: ['red'] });
  const next = f.update();
  await until(() => next.report.red);
  f.update(); f.update();
  assert.equal(f.messages.length, 1);
  assert.match(f.messages[0], /山河图.*本局扮演者.*多人举报/);
  assert.equal(f.requests.length, 3);
});

test('Shanhe follows the other human across expedition modes, ignoring old boss tags and absent figures', async t => {
  for (const mode of [151, 164]) {
    const f = encounter(t, mode);
    f.classes.GameContext.IsPvpRoguelike = mode === 164;
    f.classes.GameContext.rogueFightInfo = { xinmo_boss_id: 2 };
    f.seats[2].figureManager = { rogueXinmoTag: { visible: true } };
    f.seats[2].Seat.PlayerInfo = { ClientId: 43, IsRobot: true };
    delete f.seats[0].Seat.Figure;
    delete f.seats[1].Seat.Figure;
    assert.equal(f.update(false).ui, f.seats[1]);
    f.seats[1].Seat.Figure = 2;
    const old = f.update(false);
    assert.equal(old.ui, f.seats[1]);
    f.seats[1].Seat.PlayerInfo.IsRobot = true;
    assert.equal(f.update(), null, 'a marked NPC is never an actor');
    f.seats[2].Seat.PlayerInfo.IsRobot = false;
    assert.equal(f.update(false).ui, f.seats[2]);
    await assert.rejects(old.report.submit(), /变化/);
    assert.deepEqual(f.requests, []);
  }
});

test('Shanhe arena rejects the second human, including during a mode or scene transition', async t => {
  const arena = encounter(t, 176);
  assert.equal(arena.update(), null);
  arena.state.scene.SceneName = 'RaidTableGameScene';
  assert.equal(arena.update(), null);
  const f = encounter(t, 151);
  f.classes.GameContext.IsRaid = true;
  assert.equal(f.update(), null);
  f.classes.GameContext.IsRaid = false;
  f.state.scene.ModeID = 176;
  assert.equal(f.update(), null);
  delete f.state.scene.ModeID;
  f.classes.GameContext.GetModeVO = () => ({ ModeID: 176 });
  assert.equal(f.update(), null);
  delete f.classes.GameContext.GetModeVO;
  f.state.scene.SceneName = 'RaidTableGameScene';
  assert.equal(f.update(), null);
  await flush();
  assert.deepEqual([arena.requests, f.requests], [[], []]);
});

test('no Shanhe report for NPCs, ambiguous humans, unrelated games, spectators or unsafe seats', async t => {
  const changes = [
    f => { f.state.scene.SceneName = 'GameScene'; },
    f => { f.classes.GameContext.GetModeType = () => 154; },
    f => { f.seats[1].Seat.PlayerInfo.IsAnthropomorphicRobot = true; },
    f => { f.seats[1].Seat.PlayerInfo.IsDisguiseRobot = true; },
    f => { f.seats[1].Seat.PlayerInfo.IsUserImageRobot = true; },
    f => { f.seats[1].Seat.PlayerInfo.IsProtectRobot = true; },
    f => { f.seats[1].Seat.IsFull = false; },
    f => { f.seats[1].Seat.PlayerInfo.ClientId = 0; },
    f => { f.seats[2].Seat.PlayerInfo.ClientId = 43; },
    f => { f.seats[2].Seat.Index = 5; },
    f => { f.seats[2].Seat.PlayerInfo.ClientId = 42; },
    f => { f.seats[1].Seat.PlayerInfo.ClientId = 4000000001; },
    f => { f.seats[1].Seat.IsRobot = true; },
    f => { f.seats[1].Seat.IsSelf = true; },
    f => { f.seats[0].Seat.Figure = 3; },
    f => { f.seats[1].Seat.Figure = 1; },
    f => { f.state.id = 42; },
    f => { f.state.viewer = true; },
    f => { f.state.replay = true; },
    f => { f.state.scene.waitFightId = true; },
    f => { f.ctx.window.location.hostname = 'example.com'; },
  ];
  const fixtures = changes.map(change => { const f = encounter(t); change(f); f.start(); return f; });
  await flush();
  for (const f of fixtures) assert.equal(f.update(), null);
  await flush();
  for (const f of fixtures) assert.deepEqual(f.requests, []);
});

test('stale Shanhe lookups and confirmation callbacks cannot cross targets, accounts or scene boundaries', async t => {
  const fixtures = [f => { f.state.id = 77; }, f => { f.state.scene = {}; },
    f => { f.seats[1].Seat.PlayerInfo.ClientId = 88; }, f => { f.state.viewer = true; },
    f => { f.classes.GameContext.IsRaid = true; }, f => { f.state.scene.SceneName = 'RaidTableGameScene'; },
    f => { f.seats[1].Seat.PlayerInfo.IsRobot = true; }, f => { f.seats[1].Seat.Index = 6; },
    f => f.emit('ClientLeavetableRep'), f => f.emit('MsgGameOver'), f => f.ctx.scope.dispose()].map(change => {
    const f = encounter(t), slow = Promise.withResolvers();
    f.state.respond = () => slow.promise;
    return { f, slow, change, row: f.update() };
  });
  await until(() => fixtures.every(({ f }) => f.requests.length === 1));
  for (const { f, change } of fixtures) change(f);
  await flush();
  for (const { slow, row } of fixtures) {
    slow.resolve(Response.json({ ok: true, levels: ['red'] }));
    await assert.rejects(row.report.submit(), /变化/);
  }
  await flush();
  for (const { f, row } of fixtures) {
    assert.equal(row.report.red, false);
    assert.deepEqual(f.messages, []);
    assert.equal(f.requests.length, 1);
  }
});

test('only a real opening requests one hash batch and prompts once for orange and red in native order', async t => {
  const f = setup(t, 132);
  f.state.respond = () => Response.json({ ok: true, levels: ['orange', 'yellow', 'red'] });
  f.update(); f.update();
  f.start({ SeatSwitch: true }); f.start({ IsGameStart: false });
  f.emit('decodeGameRecordInitInfo', { GameId: '88' });
  await flush(); f.update(); await flush();
  assert.equal(f.requests.length, 0);
  f.start(); f.start(); f.emit('decodeGameRecordInitInfo', { GameId: '88' });
  await flush(); f.update(); f.update();
  await until(() => f.messages.length);
  f.start({ GameId: '88' }); await flush(); f.update(); await flush();
  assert.equal(f.requests.length, 1);
  const request = f.requests[0];
  assert.equal(request.url, 'https://report.3gs.xyz/api/reports/warnings');
  assert.deepEqual([request.method, request.credentials, request.cache, request.redirect, request.referrerPolicy],
    ['POST', 'omit', 'no-store', 'error', 'no-referrer']);
  assert.deepEqual(request.headers, { 'Content-Type': 'application/json', Accept: 'application/json; profile=warning-reasons-v2' });
  assert.deepEqual(JSON.parse(request.body), { targets: f.players.slice(1).map(p => digest(p.userCode)) });
  assert.deepEqual(f.messages, ['玩家举报提醒 · 红色警告 1号位 · 橙色警告 3号位']);
  f.emit('MsgGameOver', { GameId: '88' }); await flush();
  f.start({ GameId: '89' }); await flush(); f.update();
  await until(() => f.messages.length === 2);
  assert.equal(f.requests.length, 2);
});

test('opening can precede the scene and the last seat, and the native roster is copied before reuse', async t => {
  const f = setup(t, 149);
  f.start();
  f.roster[1].ClientID = 999;
  await flush();
  f.reports.update(null);
  const last = f.seats.pop();
  f.update(); await flush();
  f.seats.push(last);
  last.Seat.PlayerInfo.ClientId = 44;
  f.update(); await flush();
  assert.equal(f.requests.length, 0);
  last.Seat.PlayerInfo.ClientId = 43;
  f.seats[1].Seat.FixedViewId = undefined;
  f.seats[1].Seat.PlayerInfo.Nickname = '<甲>\n乙&\u202e';
  f.update(); await until(() => f.messages.length);
  assert.deepEqual(f.messages, ['玩家举报提醒 · 红色警告 「甲乙」、1号位']);
  assert.equal(f.requests.length, 1);
});

test('the response follows its account when native UI order changes, and never uses a protocol seat as a position', async t => {
  const f = setup(t);
  const deferred = Promise.withResolvers();
  f.state.respond = () => deferred.promise;
  f.start(); await flush(); f.update();
  await until(() => f.requests.length);
  f.seats[1].Seat.FixedViewId = 1;
  f.seats[2].Seat.FixedViewId = 2;
  f.seats.reverse();
  deferred.resolve(Response.json({ ok: true, levels: ['orange', 'none'] }));
  await until(() => f.messages.length);
  assert.deepEqual(f.messages, ['玩家举报提醒 · 橙色警告 1号位']);
  assert.deepEqual(f.reports.warningFor(f.seats[1]), { level: 'orange', reasons: [], block: null });
});

function nativeFriends(f) {
  const calls = [], blocked = new Set();
  const manager = { IsInBlackFriendsList: name => blocked.has(name), BecomeBlackFriend: name => calls.push(name) };
  f.ctx.game.getServerProxy()._events = { FsCAddFriendsNtf: [{ caller: {} }, { caller: manager }] };
  return { calls, blocked, manager };
}

test('card membership is private and independent of public warnings, report eligibility and friend list indices', t => {
  const f = setup(t, 132), { manager, blocked, calls } = nativeFriends(f);
  const ui = f.seats[1], user = ui.Seat.PlayerInfo;
  user.NickNameForLocal = '游戏昵称';
  const code = () => blacklistedCode(f.ctx, ui, user.ClientId);
  f.update(false);
  assert.equal(f.reports.forSeat({ ui }), null);
  assert.equal(f.reports.warningFor(ui), null);
  blocked.add(user.Nickname);
  assert.equal(code(), null);
  blocked.add('游戏昵称');
  manager.GetFriendByNickName = () => ({ friendID: 8, userData: { ClientId: 42 } });
  assert.equal(code(), '0000000042');
  f.seats.reverse();
  assert.equal(code(), '0000000042');
  f.seats[0].Seat.PlayerInfo.NickNameForLocal = '游戏昵称';
  assert.equal(code(), null);
  delete f.seats[0].Seat.PlayerInfo.NickNameForLocal;
  user.ClientId = 77;
  assert.equal(code(), null);
  user.ClientId = 42;
  ui.Seat.IsHide = true;
  assert.equal(code(), null);
  ui.Seat.IsHide = false;
  assert.equal(code(), '0000000042');
  blocked.clear();
  assert.equal(code(), null);
  assert.deepEqual([calls, f.requests], [[], []]);
});

test('report and red warning share one pending game operation and require current native membership', async t => {
  const f = setup(t, 160), { calls, blocked } = nativeFriends(f);
  const ui = f.seats[1];
  f.start(); await flush(); f.update();
  await until(() => f.messages.length);
  const report = f.reports.forSeat({ ui }), warning = f.reports.warningFor(ui);
  assert.equal(report.block.status, '');
  assert.deepEqual(calls, []);
  report.block.run();
  assert.equal(warning.block.status, 'pending');
  assert.equal(blacklistedCode(f.ctx, ui, 42), null);
  warning.block.run();
  assert.deepEqual(calls, ['昵称1']);
  blocked.add('昵称1');
  assert.equal(report.block.status, 'blocked');
  assert.equal(blacklistedCode(f.ctx, ui, 42), '0000000042');
});

test('report option is available without a public mark, but cannot follow a stale target on the same seat', t => {
  for (const change of [
    f => { f.seats[1].Seat.PlayerInfo.ClientId = 88; },
    f => { f.seats[1].Seat.PlayerInfo.Nickname = '改名'; },
    f => { f.seats[0].Seat.PlayerInfo.Nickname = '昵称1'; },
    f => { f.state.id = 99; },
    f => { f.state.scene = {}; },
    f => { f.reports.update(null); f.update(false); },
    f => f.ctx.scope.dispose(),
  ]) {
    const f = setup(t, 160), { calls } = nativeFriends(f);
    f.update(false);
    const ui = f.seats[1], action = f.reports.forSeat({ ui }).block;
    assert.equal(f.reports.warningFor(ui), null);
    assert.equal(action.status, '');
    change(f);
    assert.equal(action.status, 'unavailable');
    action.run();
    assert.deepEqual([calls, f.requests], [[], []]);
  }
});

test('marks follow the verified players, persist beyond lookup and only red offers a standalone blacklist action', async t => {
  const f = setup(t, 132), { calls, blocked } = nativeFriends(f);
  const [, red, orange, other] = f.seats;
  red.Seat.PlayerInfo.NickNameForLocal = '游戏昵称';
  f.state.respond = () => Response.json({ ok: true, levels: ['red', 'orange', 'yellow'],
    reasons: [['烧条', '挂机'], ['菜比', '刷牌烂'], []] });
  f.start(); await flush(); f.update();
  await until(() => f.messages.length);
  f.state.now += 30000;
  f.seats.reverse(); f.update();
  const warning = f.reports.warningFor(red);
  assert.equal(warning.level, 'red');
  assert.deepEqual(warning.reasons, ['烧条', '挂机']);
  assert.deepEqual(f.reports.warningFor(orange), { level: 'orange', reasons: ['菜比', '刷牌烂'], block: null });
  assert.equal(f.reports.warningFor(other), null);
  assert.equal(f.reports.forSeat({ ui: red }), null, 'unknown team relationship cannot enable reporting');
  assert.equal(warning.block.status, '');
  assert.deepEqual(calls, []);
  warning.block.run(); f.reports.warningFor(red).block.run();
  assert.equal(warning.block.status, 'pending');
  assert.deepEqual(calls, ['游戏昵称']);
  blocked.add('游戏昵称');
  assert.equal(warning.block.status, 'blocked');
  assert.equal(f.requests.length, 1);
  f.emit('MsgGameOver'); await flush();
  assert.equal(f.reports.warningFor(red), null);
});

test('stale red actions cannot cross names, seats, games, accounts or plugin lifetime', async t => {
  const fixtures = [
    f => { f.seats[1].Seat.PlayerInfo.ClientId = 88; },
    f => { f.seats[1].Seat.PlayerInfo.Nickname = '变更'; },
    f => { f.seats[1].Seat.Index = 5; },
    f => { f.seats[0].Seat.PlayerInfo.Nickname = '昵称1'; },
    f => { f.state.viewer = true; },
    f => { f.state.id = 77; },
    f => { f.state.scene = {}; },
    f => { f.state.replay = true; },
    f => f.update(false), f => f.emit('ClientLeavetableRep'), f => f.emit('MsgGameOver'),
    f => f.emit('MsgReconnectGame'), f => f.ctx.scope.dispose(),
    f => { f.ctx.game.getServerProxy()._events.CcDbsMarriageDetailRep = { caller: { CheckCanDeleteFriend: () => false } }; },
  ].map(change => { const f = setup(t, 160); f.start(); return { f, change, ...nativeFriends(f) }; });
  await flush();
  for (const { f } of fixtures) f.update();
  await until(() => fixtures.every(({ f }) => f.messages.length === 1));
  for (const item of fixtures) {
    item.action = item.f.reports.warningFor(item.f.seats[1]).block;
    item.change(item.f);
  }
  await flush();
  for (const { action, calls } of fixtures) { action.run(); assert.deepEqual(calls, []); }
});

test('red Shanhe actor uses the same blacklist and rechecks the current human seat', async t => {
  const f = encounter(t), { calls } = nativeFriends(f);
  f.state.respond = () => Response.json({ ok: true, levels: ['red'] });
  const row = f.update();
  await until(() => row.report.red);
  const { warning } = f.update();
  assert.deepEqual(warning.reasons, []);
  warning.block.run();
  assert.deepEqual(calls, [], 'ambiguous native nickname');
  f.seats[1].Seat.PlayerInfo.Nickname = '扮演者';
  const action = f.update().warning.block;
  f.seats[1].Seat.PlayerInfo.IsRobot = true;
  action.run();
  assert.deepEqual(calls, []);
});

test('no lookups on playback, reconnect, invalid seats, untrusted origins, disabled cards or absent crypto', async t => {
  const scenarios = [
    f => { f.state.replay = true; },
    f => { f.state.viewer = true; },
    f => { f.ctx.window.location.hostname = 'example.com'; },
    f => { f.ctx.window.crypto = {}; },
    f => { f.ctx.window.crypto = { subtle: { digest() { throw new Error(); } } }; },
    f => { f.seats[1].Seat.PlayerInfo.IsRobot = true; },
    f => { f.seats[1].Seat.PlayerInfo.ClientId = 41; },
    f => { f.seats[1].Seat.PlayerInfo.OfficerLevel = undefined; },
    f => { f.emit('MsgReconnectGame'); },
    f => { f.emit('MsgGamePlayCardNtf', { IsResume: true }); },
    f => { f.start({ IsResume: true }); },
    f => { f.state.earlyEnd = true; },
    f => { f.state.disabled = true; },
    f => { f.state.delay = 11000; },
  ];
  const fixtures = scenarios.map(change => {
    const f = setup(t, 160);
    change(f); f.start();
    if (f.state.earlyEnd) f.emit('MsgGameOver');
    return f;
  });
  await flush();
  for (const f of fixtures) {
    f.state.now += f.state.delay || 0;
    f.update(!f.state.disabled); f.update(true);
  }
  await flush(); await flush();
  for (const f of fixtures) { assert.deepEqual(f.requests, []); assert.deepEqual(f.messages, []); }
});

test('invalid receipts, wrong lengths, failures, none and yellow never prompt or retry', async t => {
  const fixtures = [
    () => Response.json({ ok: true, levels: ['yellow', 'none'] }),
    () => Response.json({ ok: false, levels: ['red', 'red'] }),
    () => Response.json({ ok: true, levels: ['red', 'green'] }),
    () => Response.json({ ok: true, levels: ['orange'] }),
    () => Response.json({ ok: true, levels: ['orange', 'red'], extra: true }),
    () => Response.json({ ok: true, levels: ['orange', 'red'], reasons: [['挂机']] }),
    () => Response.json({ ok: true, levels: ['orange', 'red'], reasons: [['<b>'], []] }),
    () => Response.json({ ok: true, levels: ['orange', 'red'], reasons: [['挂机'], ['菜比']] }),
    () => Response.json({ ok: true, levels: ['orange', 'red'], reasons: [['挂机'], ['刷牌烂']] }),
    () => Response.json({ ok: true, levels: ['yellow', 'red'], reasons: [['挂机'], ['烧条']] }),
    () => Response.json({ ok: true, levels: ['orange', 'red'], reasons: [['挂机', '挂机'], ['烧条']] }),
    () => Response.json({ ok: true, levels: ['orange', 'red'] }, { status: 503 }),
    () => new Response('unavailable'),
    () => { throw new Error(); },
  ].map(respond => {
    const f = setup(t);
    f.state.respond = respond; f.start();
    return f;
  });
  await flush();
  for (const f of fixtures) f.update();
  await until(() => fixtures.every(f => f.requests[0]?.signal.aborted));
  for (const f of fixtures) { f.update(); f.start(); }
  await flush();
  for (const f of fixtures) f.update();
  await flush();
  for (const f of fixtures) { assert.equal(f.requests.length, 1); assert.deepEqual(f.messages, []); }
});

test('late warning replies are ignored after a change of account, match, seat, settings or lifetime', async t => {
  const fixtures = [
    f => { f.state.id = 42; },
    f => { f.state.scene = {}; },
    f => { f.seats[1].Seat.PlayerInfo.ClientId = 77; },
    f => { f.state.now += 11000; },
    f => { f.state.viewer = true; },
    f => { f.state.replay = true; },
    f => f.emit('ClientLeavetableRep'),
    f => f.emit('MsgGameOver', { GameId: '99' }),
    f => f.emit('MsgReconnectGameHand'),
    f => f.reports.update(null),
    f => f.update(false),
    f => f.ctx.scope.dispose(),
  ].map(change => {
    const f = setup(t, 160);
    const deferred = Promise.withResolvers();
    f.state.respond = () => deferred.promise;
    f.start();
    return { f, change, deferred };
  });
  await flush();
  for (const { f } of fixtures) f.update();
  await until(() => fixtures.every(({ f }) => f.requests.length));
  for (const { f, change } of fixtures) change(f);
  await flush();
  for (const { deferred } of fixtures) deferred.resolve(Response.json({ ok: true, levels: ['red'] }));
  await until(() => fixtures.every(({ f }) => f.requests[0].signal.aborted));
  for (const { f } of fixtures) assert.deepEqual(f.messages, []);
});
