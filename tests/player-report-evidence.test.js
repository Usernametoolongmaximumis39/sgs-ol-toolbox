import test from 'node:test';
import assert from 'node:assert/strict';
import { createPluginNative } from '../src/core/plugin-native.js';
import { ResourceScope } from '../src/core/resources.js';
import { createReportEvidence, downloadReportReplay } from '../src/plugins/player-info/report-evidence.js';
import { reportFixture, reportFixturePlayers } from './fixtures/report-replay.js';

// Native observation consumes once per task. A leave notification is then
// deferred for one more task so an already-captured settlement wins.
const flush = () => new Promise(resolve => setTimeout(() => setTimeout(resolve, 0), 0));
const all = ['烧条', '选垃圾武将', '故意坑队友', '刷牌烂', '素质差', '挂机', '菜比'];
const ranked = ['烧条', '武将框黑一片', '故意坑队友', '素质差', '挂机', '菜比'];
const solo = ['烧条', '素质差', '挂机', '菜比'];
const maxId = '18446744073709551615';
function setup(t, rawMode = 148) {
  const listeners = new Map(), settlements = [];
  const proxy = {
    on(type, _, handler) { listeners.set(type, handler); },
    off(type) { listeners.delete(type); },
  };
  const state = { account: 41, scene: {}, rawMode, rawGroup: rawMode === 160 ? 2 : 3, replay: false, refreshes: 0 };
  const classes = {
    GameContext: { LastGameID: 999, GetModeType: () => state.rawMode, GetGroupID: () => state.rawGroup,
      IsViewerOrReplay: () => state.viewer || state.replay },
    LoginManager: { LoginUserName: 'test-account', IsOnLine: true },
    MailManager: { AreaID: 23 },
  };
  const seats = reportFixturePlayers(rawMode).map(row => ({ Seat: { Index: row.seat, IsFull: true, Figure: row.figure,
    PlayerInfo: { ClientId: Number(row.userCode), OfficerLevel: row.officerLevel, Nickname: '同名' } } }));
  const ctx = { scope: new ResourceScope(), window: {}, game: {
    getSeatUIs: () => seats, getClass: name => classes[name], getServerProxy: () => proxy,
    getLoginAccount: () => state.login, getSelf: () => ({ ClientId: state.account, Nickname: '同名' }),
    isReplay: () => state.replay, getScene: () => state.scene,
  } };
  ctx.native = createPluginNative(ctx);
  const evidence = createReportEvidence(ctx, end => settlements.push(end), () => state.refreshes++);
  const update = () => evidence.update({ inGame: true, modeId: state.rawMode, isReplay: state.replay });
  const target = (seat = 1) => evidence.target(seats[seat]);
  const emit = (type, body) => listeners.get(type)?.({ Protocol: body });
  t.after(() => { ctx.scope.dispose(); assert.equal(listeners.size, 0); });
  return { state, classes, ctx, evidence, seats, emit, settlements, update, target };
}

function playback(bytes = reportFixture({ zip: false })) {
  return { IsReplaying: true, FileHead: { Tag: 'SanGuoShaServer' },
    Data: { Data: { buffer: new Uint8Array(bytes).buffer, length: bytes.length } } };
}

test('report evidence uses only current official rooms, player codes, officer levels and actual farmer roles', t => {
  const { state, seats, update, target, classes } = setup(t);
  update();
  assert.equal(target(0), null);
  assert.deepEqual(target().reporter, reportFixturePlayers()[0]);
  assert.deepEqual(target().target, reportFixturePlayers()[1]);
  assert.equal(target().gameId, null, 'LastGameID alone is never evidence');
  assert.deepEqual(target().reasons, all);
  assert.deepEqual(target(2).reasons, solo);
  seats[0].Seat.Figure = 0;
  assert.deepEqual(target().reasons, solo);
  seats[0].Seat.Figure = 1;
  assert.deepEqual(target().reasons, solo);
  seats[0].Seat.Figure = 3;
  for (const [mode, group, expected] of [[132, 3], [160, 2, solo], [149, 3, all], [148, 3, all],
    [160, 3], [175, 2], [26, 3], [132, 4], [149, undefined]]) {
    state.rawMode = mode; state.rawGroup = group;
    update();
    assert.deepEqual(target()?.reasons, expected);
  }
  state.rawMode = 148; state.rawGroup = 3; update();
  state.viewer = true;
  assert.equal(target(), null);
  state.viewer = false;
  classes.GameContext.IsMatchOB = true;
  assert.equal(target(), null);
  delete classes.GameContext;
  classes.RoomControler = { TableSetting: {}, TabbleSeatInfos: {}, TableId: 314800012 };
  update();
  assert.deepEqual(target().reasons, all);
  classes.RoomControler.TableId = 314800013;
  assert.equal(target(), null);
});

const singleParty = () => ({ TeamUserCount: 1, TeamID: 0, UserTeamInfo: null });
const duo = () => ({ TeamUserCount: 2, TeamID: 23, UserTeamInfo: {
  TeamUserInfos: [{ userID: 41, userName: '同名' }, { userID: 42, userName: '同名' }],
} });

test('ranked live reports use actual first turn and solo party, even before the scene appears', async t => {
  const { classes, update, emit, target, seats } = setup(t, 132);
  classes.TeamManager = singleParty();
  emit('GsCModifyUserseatNtf', { IsGameStart: true });
  emit('GsCFirstPhaseRole', { SeatID: 0 });
  await flush(); update();
  assert.equal(target(3).rankRelation, 'teammate');
  assert.deepEqual(target(3).reasons, ranked);
  for (const id of [1, 2]) {
    assert.equal(target(id).rankRelation, 'opponent');
    assert.deepEqual(target(id).reasons, solo);
  }
  assert.equal(target(0), null);
  seats[0].Seat.FixedViewId = 4;
  assert.deepEqual(target(3).reasons, ranked);
  seats.forEach(({ Seat }, i) => { Seat.Figure = [2, 3, 3, 2][i]; });
  emit('GsCFirstPhaseRole', { SeatID: 1 }); await flush();
  assert.equal(target(3), null, 'conflicting openings cannot enable team reports');
});

test('ranked team manager snapshot blocks both partners even after the group disbands', async t => {
  const { ctx, update, emit, target, state } = setup(t, 132);
  const team = duo();
  ctx.game.getServerProxy()._events = { MsgRankTeamInfo: { caller: team } };
  emit('ClientSitdownRep', { Result: 1, TypeID: 132, GroupID: 3 });
  Object.assign(team, singleParty());
  emit('GsCModifyUserseatNtf', { IsGameStart: true });
  emit('GsCFirstPhaseRole', { SeatID: 1 });
  await flush(); update();
  assert.equal(target(1), null);
  assert.deepEqual(target(2).reasons, solo);
  state.account = 42;
  Object.assign(team, duo());
  update();
  emit('GsCFirstPhaseRole', { SeatID: 1 }); await flush();
  assert.equal(target(0), null);
  assert.deepEqual(target(3).reasons, solo);
});

test('late live ranked evidence checks native seat identities, roles and missing party information', async t => {
  const { classes, update, seats, target, state, emit } = setup(t, 132);
  update();
  assert.equal(target(1), null);
  classes.GameManager = { firstSeat: { Index: 1 }, UpdateSeatFixedViewID() {} };
  assert.equal(target(2), null, 'a stale manager seat cannot prove this round');
  classes.GameManager.firstSeat = seats[1].Seat;
  assert.equal(target(1), null, 'unknown party status blocks teammate reports');
  assert.deepEqual(target(2).reasons, solo);
  delete classes.GameManager;
  state.scene = {};
  classes.TeamManager = singleParty();
  update();
  seats.forEach(({ Seat }, i) => { Seat.Figure = [2, 3, 2, 3][i]; });
  assert.equal(target(2), null, 'opposite seats cannot prove a ranked team');
  seats.forEach(({ Seat }, i) => { Seat.Figure = [2, 2, 3, 3][i]; });
  assert.deepEqual(target(1).reasons, ranked);
  assert.deepEqual(target(3).reasons, solo);
  emit('GsCFirstPhaseRole', { SeatID: 0 }); await flush();
  assert.equal(target(1), null, 'conflicting native side evidence is rejected');
  emit('MsgReconnectGame', {}); await flush();
  state.scene = {}; update();
  assert.equal(target(1), null, 'a cleared team list on reconnect does not prove solo play');
  assert.deepEqual(target(2).reasons, solo);
});

test('a queued ranked turn cannot bind a new game, and a reconnect cannot prove solo status', async t => {
  const { state, classes, update, target, emit } = setup(t, 132);
  classes.TeamManager = singleParty();
  update();
  emit('GsCFirstPhaseRole', { SeatID: 1 });
  state.scene = {}; update(); await flush();
  assert.equal(target(1), null);
  emit('GsCFirstPhaseRole', { SeatID: 1 }); await flush();
  assert.deepEqual(target(1).reasons, ranked);
  emit('MsgReconnectGameHand', {}); await flush();
  assert.equal(target(1), null);
  assert.deepEqual(target(2).reasons, solo);
});

test('report evidence rejects unknown, duplicate and swapped identities even before the next render', t => {
  const { state, seats, update, target } = setup(t);
  update();
  const user = seats[1].Seat.PlayerInfo;
  for (const field of ['ClientId', 'OfficerLevel']) {
    const saved = user[field];
    for (const invalid of [null, 0, undefined, -1, 0.5, 4000000001, 'na']) {
      user[field] = invalid;
      assert.equal(target(), null);
    }
    user[field] = saved;
  }
  user.IsRobot = true; assert.equal(target(), null);
  user.IsRobot = false;
  seats[2].Seat.PlayerInfo.ClientId = 42;
  assert.equal(target(), null);
  seats[2].Seat.PlayerInfo.ClientId = 43;
  state.login = { id: '44' }; assert.equal(target(), null);
  state.login = { id: '41' }; assert.ok(target());
  state.account = 43; assert.equal(target(), null);
  state.account = 41; state.rawMode = 160;
  assert.equal(target(), null);
});

test('when Classic hides GameContext only a matching, non-spectator native seat confirmation applies', async t => {
  const { state, classes, update, target, emit } = setup(t);
  delete classes.GameContext;
  state.rawMode = undefined;
  update();
  assert.equal(target(), null);
  const ticket = { Result: 1, TypeID: 148, GroupID: 3, IsViewer: false };
  emit('ClientSitdownRep', ticket);
  emit('GsCModifyUserseatNtf', { IsGameStart: true });
  await flush();
  update();
  assert.deepEqual(target().reasons, all);
  emit('ClientSitdownRep', { ...ticket, IsViewer: true });
  await flush();
  update();
  assert.equal(target(), null);
  emit('ClientSitdownRep', ticket);
  await flush();
  state.rawMode = 160;
  update();
  assert.equal(target(), null);
  emit('ClientLeavetableRep', {});
  await flush();
  state.rawMode = undefined;
  update();
  assert.equal(target(), null);
});

test('settlement survives a synchronous scene exit, retains all 64 bits and cannot attach to the next game', async t => {
  const { state, evidence, update, target, emit, settlements } = setup(t);
  update();
  const { session } = target();
  const game_id = { high: -1, low: -1 };
  emit('MsgGameOver', { ModeType: 148, GoupID: 3, Data: { ProtoObj: { game_id } } });
  game_id.high = 0;
  evidence.clear();
  state.scene = {}; update();
  assert.notEqual(target().session, session);
  await flush();
  assert.deepEqual(settlements, [{ mode: 35, rawMode: 148, rawGroup: 3, gameId: maxId, session, left: false }]);
  assert.equal(target().gameId, null);
  emit('MsgGameOver', { GameId: Number(maxId), ModeType: 148, GoupID: 3 });
  await flush();
  assert.equal(settlements[1].gameId, null);
  assert.equal(target(), null);
});

test('leaving before settlement uses only an opening seen in this game, conflicting settlement is rejected', async t => {
  const { emit, settlements, update, target } = setup(t);
  emit('GsCModifyUserseatNtf', { IsGameStart: true, GameId: '42' });
  await flush(); update();
  assert.equal(target().gameId, '42');
  emit('ClientLeavetableRep', {});
  await flush();
  assert.equal(settlements[0].left, true);
  assert.equal(settlements[0].gameId, '42');
  update();
  assert.equal(target().gameId, null);
  emit('decodeGameRecordInitInfo', { Data: { ProtoObj: { gameId: { low: 43, high: 0 } } } });
  await flush(); assert.equal(target().gameId, '43');
  emit('MsgGameOver', { GameId: '44', ModeType: 148, GoupID: 3 });
  await flush();
  assert.equal(settlements[1].gameId, null);
});

test('multi-view playback verifies both seats against the file and ignores perspective, stale bytes and spectators', async t => {
  const { state, classes, seats, update, target, settlements, evidence } = setup(t);
  const manager = classes.GameReplayManager = playback();
  state.replay = true;
  seats[1].Seat.IsSelf = true;
  seats[1].Seat.Figure = 1;
  update();
  assert.equal(target(), null);
  await flush();
  assert.equal(target().gameId, maxId);
  assert.equal(target().reporter.userCode, '0000000041');
  assert.deepEqual(target().reasons, all);
  assert.deepEqual(target(2).reasons, solo);
  assert.deepEqual(target().replayBytes, new Uint8Array(manager.Data.Data.buffer));
  seats[1].Seat.Index = 5;
  assert.equal(target(), null);
  seats[1].Seat.Index = 1;
  manager.Data.Data.buffer = manager.Data.Data.buffer.slice(0);
  assert.equal(target(), null);
  update();
  assert.equal(target(), null);
  await flush();
  assert.ok(target());
  manager.CurGameID = '42';
  assert.equal(target(), null);
  update(); await flush();
  assert.equal(target(), null);
  manager.CurGameID = maxId;
  state.account = 55; update(); await flush();
  assert.equal(target(), null);
  evidence.clear(); await flush();
  assert.equal(settlements.length, 0);
});

test('a replay switch discards late reads and can discover Classic managers via the dispatcher', async t => {
  const { state, ctx, update, target } = setup(t);
  state.replay = true;
  const owner = { constructor: { managerList: [playback(reportFixture({ gameId: '55', compressed: true }))] } };
  let unrelatedReads = 0;
  ctx.game.getDispatcher = () => ({ _events: { get unrelated() { unrelatedReads++; }, SWITCH_SCENE: { caller: owner } } });
  update();
  owner.constructor.managerList[0] = playback(reportFixture({ gameId: '66', zip: false }));
  update();
  await flush();
  assert.equal(target().gameId, '66');
  assert.equal(unrelatedReads, 0);
  assert.equal(state.refreshes, 1);
  owner.constructor.managerList[0] = playback(reportFixture({ settlement: false, zip: false }));
  update(); await flush();
  assert.equal(target(), null);
});

function localManager(seats, options, turns = []) {
  const raw = reportFixture({ zip: false, ...options });
  const kind = raw.lastIndexOf(Buffer.from([0xf7, 0xa5, 1, 0])); // MsgGameOver = 108023
  assert.ok(kind > 0);
  const frames = turns.map(([id, payload, direction = 1]) => {
    const frame = Buffer.alloc(id === 108031 ? 36 : 28);
    frame.writeUInt32LE(direction, 4);
    frame.writeUInt32LE(id, 8);
    frame.writeUInt32LE(4110, 16);
    frame.writeUInt32LE(Number(id === 108031), 20);
    frame.writeUInt32LE(payload.length, frame.length - 4);
    return Buffer.concat([frame, Buffer.from(payload)]);
  });
  const local = Buffer.concat([Buffer.from('private'), ...frames, raw.subarray(kind - 12, kind - 4), raw.subarray(kind, kind + 16),
    Buffer.alloc(8), raw.subarray(kind + 18)]);
  const manager = playback(local);
  manager.FileHead = { Tag: 'SanGuoSha', Completed: true, GameResultPosition: local.length };
  manager.replayPos = 7;
  manager.GetResumeUserData = id => seats[id].Seat.PlayerInfo;
  return manager;
}

test('a completed local replay supplies the settlement ID without sharing its private single-view data', async t => {
  const { state, classes, seats, update, target } = setup(t);
  state.replay = true;
  classes.GameReplayManager = localManager(seats, { gameId: '77' });
  update(); await flush();
  assert.equal(target().gameId, '77');
  assert.equal(target().replayBytes, null);
  assert.deepEqual(target().reasons, all);
});

test('ranked multi-view reporting follows the recorded first seat and duo flags, never the current party', async t => {
  const { state, classes, seats, update, target } = setup(t, 132);
  state.replay = true;
  seats[3].Seat.IsSelf = true;
  classes.TeamManager = duo();
  const open = async options => {
    classes.GameReplayManager = playback(reportFixture({ zip: false, rawMode: 132, ...options }));
    update(); await flush();
  };
  await open({ firstSeat: 1, duoSeats: [2, 3] });
  assert.equal(target(1).rankRelation, 'teammate');
  assert.deepEqual(target(1).reasons, ranked);
  assert.equal(target(3).rankRelation, 'opponent');
  assert.deepEqual(target(3).reasons, solo);
  classes.TeamManager = singleParty();
  await open({ firstSeat: 0, duoSeats: [0, 3] });
  assert.equal(target(3), null);
  assert.deepEqual(target(1).reasons, solo);
  await open({ firstSeat: null });
  assert.equal(target(1), null);
  assert.equal(target(3), null);
});

test('ranked single-view requires consistent native turn packets and reads settlement flag bit 18', async t => {
  const { state, classes, seats, update, target } = setup(t, 132);
  state.replay = true;
  const open = async (turns, duoSeats) => {
    classes.GameReplayManager = localManager(seats, { rawMode: 132, duoSeats }, turns);
    update(); await flush();
  };
  await open([[108031, []], [108031, [8, 1], 2]]);
  assert.deepEqual(target(3).reasons, ranked, 'omitted first seat decodes as 0 and outgoing frames are ignored');
  assert.deepEqual(target(1).reasons, solo);
  assert.equal(target(3).replayBytes, null);
  await open([[21272, [1]], [108031, [8, 1]]], [0, 1]);
  assert.equal(target(1), null);
  assert.deepEqual(target(2).reasons, solo);
  await open([[21272, [1]]], [2, 3]);
  assert.deepEqual(target(1).reasons, ranked);
  for (const turns of [[], [[21272, [4]]], [[108031, [8, 0, 8, 1]]], [[108031, [8, 0]], [21272, [1]]]]) {
    await open(turns);
    assert.equal(target(1), null);
    assert.equal(target(3), null);
  }
});

test('official replay downloader bounds the lookup, respects account changes and rejects other file origins', async t => {
  const { ctx, state } = setup(t);
  const urls = [], signal = ctx.scope.signal;
  let change = false, host = 'olgamevideofile.sanguosha.com';
  ctx.game.getServerProxy()._events = { error: { caller: { RequestRecord(id, caller, callback) {
    urls.push('native');
    assert.equal(id, maxId);
    if (change) state.account = 55;
    callback.call(caller, { code: 0, data: { record_url: 'https://' + host + '/record.zip' } }, id);
  } } } };
  ctx.window.fetch = async (url, options) => {
    const value = new URL(url);
    urls.push(value.hostname);
    assert.equal(options.credentials, 'omit'); assert.equal(options.redirect, 'error');
    assert.equal(value.hostname, 'olgamevideofile.sanguosha.com');
    assert.equal(value.search, '');
    return new Response(Uint8Array.of(1, 2));
  };
  const get = () => downloadReportReplay(ctx, maxId, signal);
  assert.deepEqual(await get(), Uint8Array.of(1, 2));
  host = 'unrelated.invalid';
  assert.equal(await get(), null);
  change = true; host = 'olgamevideofile.sanguosha.com';
  assert.equal(await get(), null);
  assert.equal(urls.length, 4);
  assert.equal(await downloadReportReplay(ctx, '18446744073709551616', signal), null);
  assert.equal(urls.length, 4);
});
