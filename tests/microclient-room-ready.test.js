import assert from 'node:assert/strict';
import test from 'node:test';
import roomHost from '../microclient/room-play-host.cjs';
import { createNativeRoomPlay } from '../microclient/room-play-native.js';

const ids = ['101', '202', '303', '404'];
const { createRoomPlay, roomPlay } = roomHost;

function hostFixture(t, active = '0', openCount = ids.length) {
  const frames = [], switches = [], rosterUpdates = [];
  let focused = true;
  const tabs = ids.map((_, i) => ({ id: String(i), open: i < openCount }));
  const guests = new Map(tabs.map(({ id }) => [id, { tabId: id, document: id, contents: {
    send: (channel, _, value) => frames.push({ tab: id, channel, value }),
  } }]));
  const host = createRoomPlay({ state: { guests, window: { isFocused: () => focused, isVisible: () => true, isMinimized: () => false } },
    current: () => ({ tabs, active }), select: id => { active = id; switches.push(id); }, ready: () => true,
    notify() {}, roster: value => rosterUpdates.push(value) });
  t.after(() => { for (const guest of guests.values()) host.clear(guest); });
  const update = (i, state) => host.update(guests.get(String(i)), { room: '845', seat: i, epoch: 1, roster: ids,
    nickname: `玩家${i}`, general: ['诸葛亮', '孙权', '刘备', '赵云'][i], ...state }, String(i));
  const view = () => frames.filter(row => row.channel === roomPlay.view).at(-1)?.value;
  const command = (type, fields = {}, from = active) => host.command(guests.get(from), { ...view(), type, ...fields });
  return { update, switches, rosterUpdates, view, command, tabs, cycle: () => host.cycle(), refresh: () => host.refresh(),
    setFocus(value) { focused = value; host.refresh(); }, refreshOtherHand: () => host.refreshOtherHand(),
    actions: () => frames.filter(row => row.channel === roomPlay.action && row.value.type !== 'live-media').map(({ tab, value }) => [tab, value.type]),
    media: () => frames.filter(row => row.value?.type === 'live-media').map(({ tab, value }) => [tab, value.enabled, value.background]) };
}

test('ordinary responses hand off immediately after the foreground prompt clears', t => {
  const f = hostFixture(t);
  f.update(0, { prompt: { id: 1, kind: 'play' } });
  f.update(1, { prompt: { id: 2, kind: 'play' } });
  assert.deepEqual(f.switches, []);
  f.update(0, { prompt: null });
  assert.deepEqual(f.switches, ['1']);
  f.update(2, { prompt: { id: 3, kind: 'wuxie', pass: true } });
  f.update(1, { prompt: null });
  assert.deepEqual(f.switches, ['1']);
});

test('a coordinated choice that reaches the background first yields to the foreground choice', t => {
  let now = 10000;
  t.mock.method(Date, 'now', () => now);
  const f = hostFixture(t, '0', 2);
  f.update(0, {});
  f.update(1, { prompt: { id: 8, kind: 'play', coordinated: true } });
  assert.deepEqual(f.actions(), [['0', 'rescan']]);
  assert.deepEqual(f.switches, []);
  now += 120;
  f.update(0, { prompt: { id: 3, kind: 'play', coordinated: true } });
  assert.deepEqual(f.switches, []);
  f.update(0, { prompt: null });
  assert.deepEqual(f.switches, ['1']);
  f.update(1, { prompt: null });
  assert.deepEqual(f.switches, ['1']);
});

test('a background-only choice still switches after the arrival window, with C remaining immediate', t => {
  let now = 10000;
  t.mock.method(Date, 'now', () => now);
  const f = hostFixture(t, '0', 2);
  f.update(0, {});
  f.update(1, { prompt: { id: 1, kind: 'play', coordinated: true } });
  assert.deepEqual(f.switches, []);
  now += 260;
  f.refresh();
  assert.deepEqual(f.switches, ['1']);
  f.update(1, { prompt: null });
  f.update(0, { prompt: { id: 2, kind: 'play', coordinated: true } });
  assert.equal(f.cycle(), true);
  assert.deepEqual(f.switches, ['1', '0']);
});

test('C switches on the current room state without waiting for the overlay revision', t => {
  const f = hostFixture(t);
  f.update(0, {});
  f.update(1, {});
  f.update(2, { room: '987' });
  assert.equal(f.command('switch', { revision: -1 }, '1'), false);
  assert.equal(f.command('switch', { revision: -1, epoch: undefined, room: undefined }), true);
  assert.equal(f.cycle(), true);
  assert.deepEqual(f.switches, ['1', '0']);
});

test('C immediately rechecks a stale same-room peer and waits only for matching fresh state', t => {
  let now = 10000;
  t.mock.method(Date, 'now', () => now);
  const f = hostFixture(t);
  f.update(0, {});
  f.update(1, {});
  now += 2450;
  f.update(0, {});
  f.command('switch');
  assert.deepEqual(f.switches, []);
  assert.deepEqual(f.actions(), [['0', 'rescan'], ['1', 'rescan']]);
  f.update(1, { room: '786' });
  assert.deepEqual(f.switches, []);
  f.update(1, {});
  assert.deepEqual(f.switches, ['1']);
});

test('hand refresh checks the other tab at keypress during an exact dual-open battle', t => {
  const f = hostFixture(t, '0', 2);
  f.update(0, { round: 1 });
  f.update(1, { room: '999', round: 1 });
  f.command('mulligan');
  f.update(1, { round: 4 });
  assert.equal(f.command('mulligan', { revision: -1, epoch: undefined, room: undefined }), true);
  assert.deepEqual(f.actions(), [['1', 'mulligan']]);
  assert.deepEqual(f.switches, []);
  f.tabs[2].open = true;
  assert.equal(f.refreshOtherHand(), false);
  f.tabs[2].open = false;
  f.update(1, { phase: 'table', round: 4 });
  assert.equal(f.refreshOtherHand(), false);
  assert.deepEqual(f.actions(), [['1', 'mulligan']]);
});

test('foreground and background battles retain media independently of selecting either tab', t => {
  const f = hostFixture(t, '0', 2);
  f.update(0, {});
  f.update(1, {});
  assert.deepEqual(f.media(), [['0', true, false], ['1', true, true]]);
  assert.equal(f.cycle(), true);
  assert.deepEqual(f.media().slice(-2), [['0', true, true], ['1', true, false]]);
  f.setFocus(false);
  assert.deepEqual(f.media().slice(-2), [['0', false, false], ['1', false, false]]);
  f.setFocus(true);
  assert.deepEqual(f.media().slice(-2), [['0', true, true], ['1', true, false]]);
});

test('custom room prepares background guests once and routes confirmed manual ready to the local host', t => {
  const f = hostFixture(t);
  const table = { phase: 'table', master: ids[2], canReady: true };
  f.update(0, table);
  f.update(1, table);
  f.update(2, { ...table, canReady: false });
  f.update(3, { ...table, room: '12345' });
  f.update(1, table);
  assert.deepEqual(f.actions(), [['1', 'ready']]);
  assert.deepEqual(f.rosterUpdates.at(-1).map(row => [row.nickname, row.general, row.active, row.master]), [
    ['玩家0', '诸葛亮', true, false], ['玩家1', '孙权', false, false], ['玩家2', '刘备', false, true],
  ]);
  f.update(0, { ...table, canReady: false, ready: true, manualReady: 1 });
  assert.deepEqual(f.switches, ['2']);
  f.update(0, { ...table, canReady: false, ready: true, manualReady: 1 });
  assert.deepEqual(f.switches, ['2']);
});

test('room readiness follows both sides of settlement even when lobby seat ordering changes', t => {
  const f = hostFixture(t, '0', 3);
  const completed = { phase: 'settled', round: 1, master: ids[2], ended: true, playedRoom: '845', playedGame: 'round-1' };
  const table = { ...completed, phase: 'table', roster: [ids[2], ids[1], ids[0]], rank: true };
  f.update(0, { ...table, seat: 2 });
  f.update(1, { ...completed, rank: true, nextResult: 'GameResultWindow' });
  f.update(1, { ...table, canReady: true });
  f.update(0, { ...table, seat: 2, ready: true, manualReady: 1 });
  assert.deepEqual(f.actions(), [['1', 'settle'], ['1', 'ready']]);
  assert.deepEqual(f.switches, []);
  f.update(2, { ...completed, phase: 'battle', ended: false });
  assert.deepEqual(f.switches, []);
  f.update(2, completed);
  assert.deepEqual(f.switches, ['2']);
});

test('duo settlement follows the same pair and game, then switches only after the peer is ready', t => {
  const f = hostFixture(t);
  const pair = { rank: true, team: '266', teamMembers: ids.slice(0, 2), leader: ids[0] };
  const over = { ...pair, phase: 'settled', round: 1, ended: true, playedRoom: '845', playedGame: 'round-1', nextResult: 'GameResultWindow' };
  const lobby = { ...over, phase: 'team', room: 'team:266', epoch: 2, roster: ids.slice(0, 2), nextResult: '' };
  f.update(0, { ...over, phase: 'battle', ended: false, nextResult: '' });
  f.update(1, over);
  assert.deepEqual(f.actions(), []);
  f.update(0, { ...over, playedGame: 'unrelated' });
  assert.deepEqual(f.actions(), []);
  f.update(0, over);
  assert.deepEqual(f.actions(), [['1', 'settle']]);
  f.update(0, { ...lobby, manualReady: 1 });
  assert.deepEqual(f.switches, []);
  f.update(1, { ...lobby, canReady: true });
  assert.deepEqual(f.actions(), [['1', 'settle'], ['1', 'ready']]);
  f.update(1, { ...lobby, ready: true });
  assert.deepEqual(f.switches, ['1']);
});

test('native ready observer distinguishes manual gestures, waits for confirmation and scopes launches to the room epoch', () => {
  const handlers = new Map();
  const button = { visible: true, renderVisible: true, enabled: true, IsFlatButton: true,
    on: (_, owner, fn) => handlers.set(owner, fn), off: (_, owner) => handlers.delete(owner),
    event() { assert.fail('classic preparation uses the flat button click handler'); },
    onClick() { for (const fn of [...handlers.values()]) fn(); ++clicks; } };
  let clicks = 0;
  const readySeat = { SeatID: 0, ClientId: 101, IsReady: false, IsMaster: false };
  const room = { TableId: 845, TableSimpleInfo: { MasterUserId: 202 }, IsGameStart: false,
    TabbleSeatInfos: { forEach: fn => { fn(0, readySeat); fn(1, { SeatID: 1, ClientId: 202 }); } },
    GetTableSeatInfoByUserId: () => readySeat };
  const start = { rc: room, currentBtnStatue: 2, readyBtn: button };
  button.render = start;
  const scene = { SceneName: 'TableScene', startUI: start };
  const owner = { CurrentScene: scene };
  const win = { GameContext: { IsInGame: false, IsViewerOrReplay: () => false, CurrentPlayer: { ClientId: 101 } },
    GameEventDispatcher: { I: () => ({ _events: { SWITCH_SCENE: { caller: owner } } }) } };
  const native = createNativeRoomPlay(win);
  const snapshot = native.snapshot();
  assert.equal(snapshot.canReady, true);
  assert.equal(native.action({ type: 'ready', room: '999', epoch: snapshot.epoch, round: 0 }), null);
  assert.equal(native.action({ type: 'ready', room: snapshot.room, epoch: snapshot.epoch, round: 0 }), 'acted');
  assert.equal(clicks, 1);
  assert.equal(native.action({ type: 'ready', room: snapshot.room, epoch: snapshot.epoch, round: 0 }), null);
  assert.equal(native.snapshot().manualReady, 0);
  native.markGesture();
  button.onClick();
  assert.equal(native.snapshot().manualReady, 0);
  readySeat.IsReady = true;
  assert.equal(native.snapshot().manualReady, 1);
  room.TableId = 654;
  assert.equal(native.snapshot().manualReady, 0);
  native.dispose();
  assert.equal(handlers.size, 0);
});

test('native duo retains the completed game through the return to the team and uses its ready method once', () => {
  let closed = 0, requests = 0;
  const result = { parent: {}, name: 'GameResultWindow', visible: false, gameResult: {},
    LaterClose() { closed++; this.visible = false; } };
  const windows = { CurrentGameWindow: null, GetInstanceWindow: name => name === result.name ? result : null };
  const team = { TeamID: 266, IsSelfReady: false, SendTTrankReady: () => requests++,
    UserTeamInfo: { LeaderUserID: 202, TeamUserInfos: [{ userID: 101 }, { userID: 202 }] } };
  const model = { TableId: 845, TabbleSeatInfos: {} };
  const proxy = { _events: { MsgRankTeamJoinRep: { caller: team }, ClientSitdownRep: { caller: model } }, on() {}, off() {} };
  const seat = { Index: 0, IsSelf: true, GeneralNames: '关羽,张飞', PlayerInfo: { ClientId: 101 } };
  const scene = { SelfSeatUi: { Seat: seat } };
  const manager = { proxy, GameControler: { GameScene: scene }, GameStartPlay: true, IsGameOver: false };
  const sceneOwner = { CurrentScene: scene };
  const gc = { IsInGame: true, IsViewerOrReplay: () => false, IsTianTiNotCross: true, CurrentPlayer: seat.PlayerInfo,
    Seats: [seat, { PlayerInfo: { ClientId: 202 } }], GameManager: manager };
  const win = { GameContext: gc, GameEventDispatcher: { I: () => ({ _events: {
    SWITCH_SCENE: { caller: sceneOwner }, HIDE_WINDOW: { caller: windows },
  } }) } };
  const native = createNativeRoomPlay(win);
  assert.equal(native.snapshot().phase, 'battle');
  result.visible = true;
  windows.CurrentGameWindow = result;
  const ended = native.snapshot();
  assert.equal(ended.phase, 'settled');
  assert.equal(ended.nextResult, result.name);
  const leave = { type: 'settle', room: ended.room, epoch: ended.epoch, round: ended.round, result: ended.nextResult };
  assert.equal(native.action(leave), 'acted');
  assert.equal(native.action(leave), null);
  assert.equal(closed, 1);

  gc.IsInGame = false;
  gc.GameManager = null;
  sceneOwner.CurrentScene = { SceneName: 'NewPaiWeiScene', tmManager: team, startBtn: { parent: {}, visible: true, enabled: true } };
  const lobby = native.snapshot();
  assert.equal(lobby.room, 'team:266');
  assert.equal(lobby.round, ended.round);
  assert.equal(lobby.general, '关羽 / 张飞');
  const prepare = { type: 'ready', room: lobby.room, epoch: lobby.epoch, round: lobby.round };
  assert.equal(native.action(prepare), 'acted');
  assert.equal(native.action(prepare), null);
  assert.equal(requests, 1);
  native.dispose();
});

test('desktop battle uses the mounted native scene without GameContext and rejects replays and other players’ seats', () => {
  const player = { ClientId: 101, Nickname: '本机玩家' };
  const own = { Index: 3, IsSelf: true, PlayerInfo: player, GeneralNames: '黄盖,赵云',
    General: { TrueSpecifyName: '界', CardName: '黄盖' }, General2: { TrueSpecifyName: 'SP', CardName: '赵云' } };
  const peer = { Seat: { Index: 0, PlayerInfo: { ClientId: 202 } } };
  const self = { Seat: own };
  const scene = { SelfSeatUi: self };
  const model = { TableId: 11376756, TabbleSeatInfos: {} };
  const proxy = { _events: { ClientTableinfoRep: { caller: model } }, on() {}, off() {} };
  scene.Manager = { GameControler: { GameScene: scene }, proxy };
  let replay = false;
  const game = { getScene: () => scene, getSelf: () => player, getSeatUIs: () => [self, peer], isReplay: () => replay };
  const native = createNativeRoomPlay({ [Symbol.for('sgs.ol.toolbox.core')]: { game } });
  const state = native.snapshot();
  assert.equal(state.room, '11376756');
  assert.equal(state.roster[0], '202');
  assert.equal(state.roster[state.seat], '101');
  assert.equal(state.general, '界黄盖 / SP赵云');
  assert.equal(state.rank, true);
  replay = true;
  assert.equal(native.snapshot(), null);
  replay = false;
  own.PlayerInfo = peer.Seat.PlayerInfo;
  assert.equal(native.snapshot(), null);
  native.dispose();
});

test('native Pindian selection is actionable even when its public fight window hides the button bar', () => {
  const player = { ClientId: 101 };
  const seat = { Index: 0, IsSelf: true, PlayerInfo: player };
  const hand = {};
  const popup = { visible: true, parent: {} };
  const windows = { CurrentGameWindow: popup, GetInstanceWindow: name => name === 'PinDianWindow' ? popup : null };
  const scene = { SelfSeatUi: { Seat: seat, CardContainer: hand, getButtonBar: () => ({ visible: false }) } };
  const manager = { GameControler: { GameScene: scene }, proxy: { _events: { ClientTableinfoRep: { caller: { TableId: 845, TabbleSeatInfos: {} } } } } };
  const win = { GameContext: { CurrentPlayer: player, Seats: [seat], IsInGame: true, IsViewerOrReplay: () => false, GameManager: manager },
    GameEventDispatcher: { I: () => ({ _events: { HIDE_WINDOW: { caller: windows } } }) } };
  const native = createNativeRoomPlay(win);
  assert.equal(native.snapshot().busy, false);
  assert.equal(native.snapshot().prompt, null);
  seat.IsCurrentPindianSeat = true;
  hand.SelectContext = { Purpose: 'pindian', CardSelector: {} };
  assert.equal(native.snapshot().prompt.kind, 'play');
  hand.SelectContext = null;
  assert.equal(native.snapshot().prompt, null);
  native.dispose();
});

test('only the local recipient’s Quanyu multicheck window holds a prompt until confirmation', () => {
  const player = { ClientId: 101 };
  const seat = { Index: 0, IsSelf: true, PlayerInfo: player };
  const other = { Index: 1, PlayerInfo: { ClientId: 202 } };
  const popup = { visible: true, parent: {}, skill: { ID: 3793 }, seat: other,
    btnList: [{ visible: true, enabled: true }, { visible: true, enabled: true }], btnDatas: [{ sendID: 1 }, { sendID: 2 }] };
  const windows = { CurrentGameWindow: popup, GetInstanceWindow: name => name === 'MultipleChoiceWindow' ? popup : null };
  const scene = { SelfSeatUi: { Seat: seat } };
  const manager = { GameControler: { GameScene: scene }, proxy: { _events: { ClientTableinfoRep: { caller: { TableId: 845, TabbleSeatInfos: {} } } } } };
  const win = { GameContext: { CurrentPlayer: player, Seats: [seat, other], IsInGame: true, IsViewerOrReplay: () => false, GameManager: manager },
    GameEventDispatcher: { I: () => ({ _events: { HIDE_WINDOW: { caller: windows } } }) } };
  const native = createNativeRoomPlay(win);
  assert.equal(native.snapshot().busy, false);
  assert.equal(native.snapshot().prompt, null);
  popup.seat = seat;
  const { id } = native.snapshot().prompt;
  assert.equal(native.snapshot().prompt.kind, 'play');
  popup.btnList[0].selected = true;
  assert.equal(native.snapshot().prompt.id, id);
  popup.closeing = true;
  assert.equal(native.snapshot().prompt, null);
  assert.equal(native.snapshot().busy, false);
  native.dispose();
});

test('Xuanhuo reports a local popup for taking the other seat’s face-down card', () => {
  const player = { ClientId: 101 };
  const seat = { Index: 0, IsSelf: true, PlayerInfo: player };
  const other = { Index: 1, IsSelf: false, PlayerInfo: { ClientId: 202 } };
  const card = { visible: true, CanBeSelected: false, Card: { CardId: 0 } };
  const popup = { visible: true, parent: {}, Skill: { ID: 461 }, TargetSeat: other,
    handCardUis: [card], onTouchCard() { assert.fail('scanning must not select a card'); } };
  const windows = { CurrentGameWindow: popup, GetInstanceWindow: name => name === 'SelectCardWindow' ? popup : null };
  const scene = { SelfSeatUi: { Seat: seat, getButtonBar: () => ({ visible: false }) } };
  const manager = { GameControler: { GameScene: scene }, proxy: { _events: { ClientTableinfoRep: { caller: { TableId: 845, TabbleSeatInfos: {} } } } } };
  const win = { GameContext: { CurrentPlayer: player, Seats: [seat, other], IsInGame: true, IsViewerOrReplay: () => false, GameManager: manager },
    GameEventDispatcher: { I: () => ({ _events: { HIDE_WINDOW: { caller: windows } } }) } };
  const native = createNativeRoomPlay(win);
  assert.equal(native.snapshot().prompt, null);
  card.CanBeSelected = true;
  const prompt = native.snapshot().prompt;
  assert.equal(prompt.kind, 'play');
  assert.equal(prompt.coordinated, false);
  assert.deepEqual(prompt.cards, []);
  card.Selected = true;
  assert.equal(native.snapshot().prompt.id, prompt.id);
  windows.CurrentGameWindow = { visible: true, parent: {}, modal: true };
  assert.equal(native.snapshot().prompt, null);
  windows.CurrentGameWindow = popup;
  popup.closeing = true;
  assert.equal(native.snapshot().prompt, null);
  assert.equal(native.snapshot().busy, false);
  native.dispose();
});

test('an unnamed fight window uses its running local-seat timer to announce a response', () => {
  const player = { ClientId: 101 };
  const seat = { Index: 0, IsSelf: true, PlayerInfo: player };
  const other = { Index: 1, PlayerInfo: { ClientId: 202 } };
  const popup = { visible: true, parent: {}, isFightWindow: true, isActionClearWindow: true };
  const timer = { visible: true, parent: popup, seat: other, RemainValue: 12, countTween: {} };
  popup.countdownTimer = timer;
  const windows = { CurrentGameWindow: popup, GetInstanceWindow: () => null };
  const scene = { SelfSeatUi: { Seat: seat } };
  const manager = { GameControler: { GameScene: scene }, proxy: { _events: { ClientTableinfoRep: { caller: { TableId: 845, TabbleSeatInfos: {} } } } } };
  const win = { GameContext: { CurrentPlayer: player, Seats: [seat, other], IsInGame: true, IsViewerOrReplay: () => false, GameManager: manager },
    GameEventDispatcher: { I: () => ({ _events: { HIDE_WINDOW: { caller: windows } } }) } };
  const native = createNativeRoomPlay(win);
  assert.equal(native.snapshot().prompt, null);
  timer.seat = seat;
  const prompt = native.snapshot().prompt;
  assert.equal(prompt.kind, 'play');
  assert.equal(prompt.coordinated, true);
  timer.RemainValue = 11;
  assert.equal(native.snapshot().prompt.id, prompt.id);
  seat.LastAskSkill = { ID: 13 };
  assert.equal(native.snapshot().prompt, null);
  seat.LastAskSkill = null;
  timer.countTween = null;
  assert.equal(native.snapshot().prompt, null);
  timer.onReserveTime = true;
  timer.reserveTime = 15;
  timer.skeleton = { visible: true };
  assert.equal(native.snapshot().prompt.kind, 'play');
  popup.countDownEnd = true;
  assert.equal(native.snapshot().prompt, null);
  native.dispose();
});

test('Zhitian card inspection is passive and keeps a covered native prompt detectable', () => {
  const player = { ClientId: 101 };
  const seat = { Index: 0, IsSelf: true, PlayerInfo: player };
  const hand = {};
  const popup = { visible: true, parent: {}, skillId: 3744 };
  const windows = { CurrentGameWindow: popup, GetInstanceWindow: name => name === 'CheckSeatCardWindow' ? popup : null };
  const scene = { SelfSeatUi: { Seat: seat, CardContainer: hand, getButtonBar: () => ({ visible: false }) } };
  const manager = { GameControler: { GameScene: scene }, proxy: { _events: { ClientTableinfoRep: { caller: { TableId: 845, TabbleSeatInfos: {} } } } } };
  const win = { GameContext: { CurrentPlayer: player, Seats: [seat], IsInGame: true, IsViewerOrReplay: () => false, GameManager: manager },
    GameEventDispatcher: { I: () => ({ _events: { HIDE_WINDOW: { caller: windows } } }) } };
  const native = createNativeRoomPlay(win);
  assert.equal(native.snapshot().busy, false);
  assert.equal(native.snapshot().prompt, null);
  hand.SelectContext = { Purpose: 'discard', CardSelector: {}, SelectResultCallback() {} };
  assert.equal(native.snapshot().prompt.kind, 'play');
  hand.SelectContext.Skill = { ID: 13 };
  assert.equal(native.snapshot().prompt.kind, 'wuxie');
  assert.equal(native.snapshot().prompt.pass, false);
  hand.AreChoosingCard = false;
  assert.equal(native.snapshot().prompt, null);
  windows.CurrentGameWindow = { visible: true, parent: {} };
  assert.equal(native.snapshot().busy, true);
  native.dispose();
});

test('native hand refresh discovers late inventory and rechecks the mounted window on demand', () => {
  class NativeEvent {
    static CLICK = 'click';
    setTo(type, currentTarget, target) { return Object.assign(this, { type, currentTarget, target }); }
  }
  const player = { ClientId: 101 };
  const seat = { Index: 0, IsSelf: true, PlayerInfo: player, HandCardCount: 4 };
  const popup = { visible: true, parent: {}, reqUseTimes: 0, maxUseTimes: 4 };
  let count = 2, clicks = 0;
  popup.useBtn = { parent: popup, visible: true, enabled: true, event: (type, event) => {
    assert.equal(type, 'click');
    assert.ok(event instanceof NativeEvent);
    assert.equal(event.target, popup.useBtn);
    assert.equal(event.currentTarget, popup.useBtn);
    clicks++;
    popup.reqUseTimes++;
    return true;
  } };
  const windows = { CurrentGameWindow: { parent: {}, visible: true, modal: false }, GetInstanceWindow: name => name === 'ShouQiKaAskWindow' ? popup : null };
  const events = new Map();
  const proxy = { _events: { ClientTableinfoRep: { caller: { TableId: 845, TabbleSeatInfos: {} } } },
    on: (name, _, fn) => events.set(name, fn), off: name => events.delete(name) };
  const scene = { SelfSeatUi: { Seat: seat } };
  const manager = { GameControler: { GameScene: scene }, proxy };
  const win = { Laya: { Event: NativeEvent }, GameContext: { CurrentPlayer: player, Seats: [seat], IsInGame: true,
    IsViewerOrReplay: () => false, CanOperationInGame: () => false, GameManager: manager },
    GameEventDispatcher: { I: () => ({ _events: { HIDE_WINDOW: { caller: windows } } }) } };
  const native = createNativeRoomPlay(win);
  const { room, round } = native.snapshot();
  const request = { type: 'mulligan', room, round };
  assert.equal(native.action(request), null);
  popup.disSQKLabel = { innerHTML: "剩余手气卡：<font color='#01DE2D'>2</font>" };
  windows.CurrentGameWindow.modal = true;
  assert.equal(native.action(request), null);
  windows.CurrentGameWindow.modal = false;
  assert.equal(native.action(request), 'acted');
  assert.equal(native.action(request), null);
  events.get('CcUserUsingGoodsRep')({ Protocol: { GoodsBaseID: 100301 } });
  proxy._events.CcUserUsingGoodsRep = { caller: { GetGoodsNumByFourID: id => { assert.equal(id, 1003); return count; } } };
  count = 0;
  assert.equal(native.action(request), null);
  count = 1;
  assert.equal(native.action({ ...request, round: round + 1 }), null);
  popup.useBtn.keepGray = true;
  assert.equal(native.action(request), null);
  popup.useBtn.keepGray = false;
  assert.equal(native.action(request), 'acted');
  popup.visible = false;
  events.get('CcUserUsingGoodsRep')({ Protocol: { GoodsBaseID: 100301 } });
  assert.equal(native.action(request), null);
  assert.equal(clicks, 2);
  native.dispose();
});
