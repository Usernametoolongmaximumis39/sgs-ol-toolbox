import { mountPluginUI } from '../src/ui/plugin-ui.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPluginNative } from '../src/core/plugin-native.js';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { Settings } from '../src/core/storage.js';
import { ThemeRegistry } from '../src/core/themes.js';
import { definitions, evaluate } from '../src/plugins/baisheng/model.js';
import { projectAchievementReply } from '../src/core/native-achievements.js';
import { createController as achievements, activate as activateAchievements } from '../src/plugins/baisheng/index.js';
import { createController as appearances, activate as activateAppearances } from '../src/plugins/appearances/index.js';
import { modeId, statistics, capture } from '../src/plugins/appearances/model.js';
import { bundlePlugin, makePluginPackage } from '../tools/plugin-packages.mjs';
import { PluginManager } from '../src/core/plugins.js';
import { createFixturePins } from './helpers/plugin-pins.js';
import { SessionJournal } from '../src/core/session.js';
import { verifyPackage } from '../src/core/packages.js';
import { eligibleMode, projectSettlement, winSummary, winStatistics, retainedScope } from '../src/plugins/appearances/battle.js';
import { BACKUP_FORMAT } from '../src/plugins/appearances/controller.js';
import { appearanceFixture } from './fixtures/poker-replay.js';
import { createDevAppearanceSync } from '../src/core/dev-appearance-sync.js';

const projectAchievements = packet => projectAchievementReply(packet)?.snapshot ?? null;
const ach = { AchievementAll: { Achievement: [
  { _attributes: { Id: 10, characterId: 1, flags: 2048 }, CriteriaEntry: [{ _attributes: { Id: 100, count: 40 } }, { _attributes: { Id: 101, count: 60 } }] },
  { _attributes: { Id: 11, characterId: 2, flags: 2048 }, CriteriaEntry: { _attributes: { Id: 102, count: 100 } } },
  { _attributes: { Id: 12, characterId: 1, flags: 1024 } },
] } };
const chars = { GameCharacters: { character: [{ a: 1, b: '刘备' }, { a: 2, b: '关羽' }] }, WuJiangs: { Zhangong: [{ id: 10, describe: '获得一百场胜利' }, { id: 12, describe: '技能战功说明' }] } };
const flush = () => new Promise(resolve => setTimeout(resolve, 8));
function fixture(t, id) {
  const dom = new JSDOM('<main></main>', { url: 'https://example.test/' }), scope = new ResourceScope();
  const handlers = new Map(), proxy = { _events: {}, on(type, caller, fn) { const a = handlers.get(type) || []; a.push({ caller, fn }); handlers.set(type, a); },
    off(type, caller, fn) { handlers.set(type, (handlers.get(type) || []).filter(row => row.caller !== caller || row.fn !== fn)); },
    event(type, packet) { for (const h of [...(handlers.get(type) || [])]) h.fn.call(h.caller, packet); } };
  let self = { ClientId: 41, NickName: '甲' }, mode = 148, group = 3, selfSeat = 0, replay = false, activeProxy = proxy;
  const requests = [], settings = new Settings(dom.window.localStorage).namespace(id), classes = {
    AchievementManager: { sendGetAchInfo(nick, type) { requests.push([nick, type]); } },
    GameGeneralManager: { HasGeneral: id => id === 1 },
    GameContext: { GetSeat: () => ({FixedViewId:1,Figure:1}), GetModeType: () => mode, GetGroupID: () => group, GetModeVO: () => ({ Model: mode }), IsViewerOrReplay: () => replay },
  };
  const ctx = { scope, storage: settings, settings, window: dom.window, document: dom.window.document, game: {
    getSelf: () => self, getServerProxy: () => activeProxy, getClass: name => classes[name], getSnapshot: () => ({ selfSeatId: selfSeat }),
    getScene: () => ({ SceneName: 'GameScene' }), getConfigData: name => name === 'character' ? chars : ach,
    loadConfigData: async name => name === 'character' ? chars : ach,
  } };
  ctx.native = createPluginNative(ctx);
  t.after(() => { scope.dispose(); dom.window.close(); });
  return { ctx, scope, proxy, handlers, requests, account: (id, nickname = id === 41 ? '甲' : '乙') => { self = { ClientId: id, NickName: nickname }; },
    proxyTo: next => { activeProxy = next; }, classes, mode: value => { mode = value; }, group: value => { group = value; },
    seat: value => { selfSeat = value; }, replay: value => { replay = value; } };
}
for (const id of ['baisheng', 'appearances']) test(`${id}: automatic initialization waits for login, retries, switches accounts and ignores disposed work`, async t => {
  const f = fixture(t, id), ticks = [], loads = [];
  f.ctx.scope.interval = fn => { ticks.push(fn); return () => {}; };
  f.account(0);
  let failLoad = true;
  f.ctx.game.getConfigData = () => null;
  f.ctx.game.loadConfigData = async name => {
    loads.push(name);
    if (failLoad) throw new Error('temporary config failure');
    return name === 'character' ? chars : ach;
  };
  const c = (id === 'baisheng' ? achievements : appearances)(f.ctx);
  await flush(); assert.equal(loads.length, 0);
  f.account(41); ticks.forEach(fn => fn()); await flush();
  assert.ok(c.view().error.includes('temporary config failure'));
  const failedCount = loads.length;
  ticks.forEach(fn => fn()); await flush();
  assert.equal(loads.length, failedCount, 'failed initialization is throttled');
  failLoad = false;
  if (id === 'baisheng') {
    await c.refresh();
    f.proxy.event('ClientDbsGetuserachinfoRep', { Protocol: { requestType: 0, NickName: '甲', Achs: [] } });
  } else await c.refreshNames();
  await flush(); assert.equal(c.view().error, '');
  const initializedCount = loads.length;
  ticks.forEach(fn => fn()); await flush(); assert.equal(loads.length, initializedCount);
  if (id === 'appearances') assert.equal(c.view().names[1], '刘备');
  else assert.deepEqual(f.requests, [['甲', 0]]);
  f.account(42); ticks.forEach(fn => fn()); await flush();
  assert.ok(loads.length > initializedCount);
  if (id === 'baisheng') assert.deepEqual(f.requests, [['甲', 0], ['乙', 0]]);
  f.scope.dispose();
  const disposedCount = loads.length;
  f.account(41); ticks.forEach(fn => fn()); await flush(); assert.equal(loads.length, disposedCount);
});

test('百胜与盖主的同账号战功查询共用请求和回包', async t => {
  const f = fixture(t, 'baisheng'), secondScope = new ResourceScope();
  t.after(() => secondScope.dispose());
  const first = f.ctx.native.achievements;
  const second = createPluginNative({ ...f.ctx, scope: secondScope }).achievements;
  const received = [], strict = [];
  first.subscribe((snapshot, id) => received.push([snapshot, id]));
  second.subscribe((snapshot, id) => strict.push([snapshot, id]), undefined, { strict: true });
  const request = first.query();
  assert.equal(second.query(), request);
  assert.deepEqual(f.requests, [['甲', 0]]);
  const reply = (NickName, detailInfo = 12) => ({ requestType: 0, NickName, Achs: [{ id: 100, type: 2, detailInfo }] });
  f.proxy.event('ClientDbsGetuserachinfoRep', reply('别人'));
  await flush();
  assert.equal(received.length, 0);
  f.proxy.event('ClientDbsGetuserachinfoRep', reply('甲'));
  await flush();
  assert.equal(received[0][1], request);
  assert.strictEqual(received[0][0], strict[0][0]);
  assert.equal(received[0][0].progress[100], 12);

  const old = first.query();
  f.proxy.event('ClientDbsGetuserachinfoRep', reply('甲'));
  f.account(42);
  const current = second.query();
  assert.notEqual(current, old);
  assert.deepEqual(f.requests, [['甲', 0], ['甲', 0], ['乙', 0]]);
  await flush();
  assert.equal(received.length, 1);
  secondScope.dispose();
  f.proxy.event('ClientDbsGetuserachinfoRep', reply('乙', ' '));
  await flush();
  assert.equal(received.at(-1)[0].progress[100], 0);
  assert.equal(strict.length, 1);
});

test('百胜：重连时等待昵称和战功接口，就绪后自行查询且不覆盖上一份快照', async t => {
  const f = fixture(t, 'baisheng'), ticks = [], reports = [];
  f.scope.interval = fn => { ticks.push(fn); };
  f.ctx.reportError = message => reports.push(message);
  f.account(41, '');
  const saved = { nickname: '甲', at: 1, finish: {}, progress: { 100: 23 } };
  f.ctx.storage.set('account:41:snapshot-v1', { schema: 1, snapshot: saved });
  const c = achievements(f.ctx), tick = () => ticks.forEach(fn => fn());
  await c.refresh();
  assert.equal(c.view().ready, false);
  assert.equal(c.view().snapshot, null, 'do not display a cached nickname before it is confirmed');
  assert.equal(c.view().error, '');
  assert.equal(f.requests.length, 0);
  f.account(41);
  f.proxy.IsOffline = true;
  tick(); await c.refresh();
  assert.equal(c.view().ready, false);
  assert.deepEqual(c.view().snapshot, saved);
  assert.equal(f.requests.length, 0);
  f.proxy.IsOffline = false;
  const manager = f.classes.AchievementManager;
  f.classes.AchievementManager = null;
  tick(); await c.refresh();
  assert.equal(c.view().ready, false);
  assert.deepEqual(c.view().snapshot, saved);
  f.classes.AchievementManager = manager;
  tick(); await flush();
  assert.deepEqual(f.requests, [['甲', 0]]);
  f.proxy.event('ClientDbsGetuserachinfoRep', { Protocol: { requestType: 0, NickName: '甲', Achs: [{ id: 100, type: 2, detailInfo: 26 }] } });
  await flush();
  assert.equal(c.view().snapshot.progress[100], 26);
  assert.equal(c.view().loading, false);
  assert.equal(reports.filter(Boolean).length, 0);
});

test('百胜：加载公共配置期间暂时失去连接，不计为失败或消耗自动重试', async t => {
  const f = fixture(t, 'baisheng'), ticks = [], reports = [];
  f.scope.interval = fn => { ticks.push(fn); };
  f.ctx.reportError = message => reports.push(message);
  const c = achievements(f.ctx), tick = () => ticks.forEach(fn => fn());
  for (let i = 0; i < 4; i++) {
    const loaders = [];
    f.ctx.game.loadConfigData = name => new Promise(resolve => loaders.push(() => resolve(name === 'character' ? chars : ach)));
    const first = c.refresh();
    assert.equal(loaders.length, 2);
    f.proxy.ConnId = i + 1;
    f.proxy.ConnectedSucess1 = false;
    loaders.forEach(done => done());
    await first;
    assert.equal(c.view().error, '');
    assert.equal(c.view().loading, false);
    f.proxy.ConnectedSucess1 = true;
  }
  f.ctx.game.loadConfigData = async name => name === 'character' ? chars : ach;
  tick(); await flush();
  assert.deepEqual(f.requests, [['甲', 0]]);
  assert.equal(reports.filter(Boolean).length, 0);
});

test('百胜：接口在配置加载后返回未就绪，仍不触发运行错误', async t => {
  const f = fixture(t, 'baisheng'), reports = [];
  f.ctx.reportError = message => reports.push(message);
  const native = f.ctx.native;
  f.ctx.native = { ...native, achievements: { ...native.achievements, query: () => null } };
  const c = achievements(f.ctx);
  await c.refresh();
  assert.equal(c.view().error, '');
  assert.equal(c.view().loading, false);
  assert.equal(reports.filter(Boolean).length, 0);
});

test('百胜：已发送的查询在正常连接超时仍显示提示，掉线则保留快照等待', async t => {
  const f = fixture(t, 'baisheng');
  f.scope.timeout = () => {};
  f.scope.interval = () => {};
  const timers = new Map();
  f.ctx.window = { setTimeout: (fn, ms) => { timers.set(ms, fn); return ms; }, clearTimeout: id => timers.delete(id) };
  const saved = { nickname: '甲', at: 1, finish: {}, progress: { 100: 23 } };
  f.ctx.storage.set('account:41:snapshot-v1', { schema: 1, snapshot: saved });
  const c = achievements(f.ctx);
  await c.refresh();
  timers.get(12000)();
  assert.match(c.view().error, /战功查询超时/);
  assert.deepEqual(c.view().snapshot, saved);
  f.proxy.ConnId = 1;
  await c.refresh();
  assert.deepEqual(f.requests, [['甲', 0], ['甲', 0]]);
  f.proxy.IsOffline = true;
  timers.get(12000)();
  assert.equal(c.view().error, '');
  assert.deepEqual(c.view().snapshot, saved);
  assert.equal(c.view().loading, false);
  assert.equal(timers.size, 0);
});

test('百胜与盖主不会跨连接复用请求，也不会接受排队中的旧连接回复', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const f = fixture(t, 'baisheng'), other = fixture(t, 'gaizhu');
  f.proxy.ConnId = 1;
  const queries = f.ctx.native.achievements, received = [], gaps = [];
  queries.subscribe((snapshot, id) => received.push([snapshot.progress[100], id]), gap => gaps.push(gap.reason));
  const reply = detailInfo => ({ requestType: 0, NickName: '甲', Achs: [{ id: 100, type: 2, detailInfo }] });
  const old = queries.query();
  f.proxy.event('ClientDbsGetuserachinfoRep', reply(11));
  f.proxy.ConnId++;
  assert.notEqual(queries.query(), old);
  await flush();
  assert.deepEqual(received, []);
  f.proxyTo(other.proxy);
  assert.equal(queries.ready(), false, 'wait for observation to bind to the replacement proxy');
  assert.equal(queries.query(), null);
  f.proxy.event('ClientDbsGetuserachinfoRep', reply(22));
  await flush();
  assert.deepEqual(received, []);
  t.mock.timers.tick(500);
  assert.deepEqual(gaps, ['rebind']);
  assert.equal(queries.ready(), true);
  const latest = queries.query();
  other.proxy.event('ClientDbsGetuserachinfoRep', reply(33));
  await flush();
  assert.deepEqual(received, [[33, latest]]);
  assert.deepEqual(f.requests, [['甲', 0], ['甲', 0], ['甲', 0]]);
});

test('official achievement projection: request/nickname, flags, multiple criteria and completion time', () => {
  const snapshot = projectAchievements({ Protocol: { requestType: 0, NickName: '甲', Achs: [
    { ID: 100, type: 2, detailInfo: 35 }, { ID: 101, type: 2, detailInfo: 20 },
    { ID: 11, type: 1, detailInfo: 1700000000 }, { ID: 12, type: 1, detailInfo: 1700000001 }, { ID: 900, type: 4 },
  ] } });
  const rows = evaluate(definitions(ach, chars), snapshot, { 1: '刘备', 2: '关羽' });
  assert.equal(rows[0].value, 55); assert.equal(rows[0].required, 100); assert.equal(rows[0].completed, false); assert.equal(rows[0].skill.completed, true);
  assert.equal(rows[1].completed, true); assert.equal(rows[1].finishTime, 1700000000);
  assert.equal(projectAchievements({ requestType: 2, NickName: '甲', Achs: [] }), null);
  assert.equal(projectAchievements({ NickName: '甲', Achs: [] }), null);
  assert.equal(evaluate(definitions(ach, chars), null, {})[0].value, null);
});

test('appearances: only a cloud binding triggers sync, and changing accounts or bindings discards stale responses', async t => {
  const f = fixture(t, 'appearances'), checks = [], exchanges = [];
  f.account(0);
  f.scope.interval = callback => { checks.push(callback); };
  const bindings = new Map();
  const transport = (account, matches, signal) => new Promise(resolve => {
    exchanges.push({ account, matches, signal, resolve });
  });
  transport.available = id => bindings.has(id);
  transport.cacheKey = id => bindings.get(id);
  f.ctx.devAppearanceSync = transport;
  const controller = appearances(f.ctx);
  await flush();
  assert.equal(exchanges.length, 0);
  const tick = () => checks.forEach(callback => callback());
  f.account(41); tick(); tick();
  assert.equal(exchanges.length, 0);
  bindings.set('41', 'private-41'); tick(); tick();
  assert.deepEqual(exchanges.map(({ account, matches }) => ({ account, matches })), [{ account: '41', matches: [] }]);
  bindings.set('42', 'private-42');
  f.account(42); tick();
  assert.deepEqual(exchanges.map(({ account }) => account), ['41', '42']);
  assert.equal(exchanges[0].signal.aborted, true);
  const row = { gameId: '123', mode: 35, rawMode: 148, rawGroup: 3, endedAt: Date.now(), general: [1], result: 0, duration: 100, figure: 1 };
  exchanges[0].resolve([row]); exchanges[1].resolve([]);
  await flush(); tick();
  assert.equal(controller.view().matches.length, 0);
  assert.equal(exchanges.length, 2);
  f.account(0); tick(); f.account(42); tick();
  assert.deepEqual(exchanges.map(({ account }) => account), ['41', '42', '42']);
  bindings.set('42', 'public-42'); tick();
  assert.equal(exchanges[2].signal.aborted, true);
  assert.equal(exchanges.length, 4);
  exchanges[2].resolve([row]); await flush();
  assert.equal(controller.view().matches.length, 0);
  exchanges[3].resolve([row]); await flush();
  assert.equal(controller.view().matches[0].gameId, '123');
  bindings.delete('42'); tick(); tick();
  assert.equal(exchanges.length, 4);
});
test('appearances: replay backfill waits for successful sync, skips older and synced games, and stays silent', async t => {
  const f = fixture(t, 'appearances'), ticks = [], exchanges = [], requests = [], downloads = [], errors = [];
  const realTimeout = f.scope.timeout.bind(f.scope);
  f.scope.timeout = (fn, ms) => realTimeout(fn, ms <= 800 ? 0 : ms);
  f.scope.interval = fn => { ticks.push(fn); };
  const tick = () => ticks.forEach(fn => fn());
  let now = Math.floor(Date.now() / 1000) * 1000, round = null;
  t.mock.method(Date, 'now', () => now);
  const anchor = now - 360000;
  f.ctx.storage.set('account:41:records-v1', { schema: 1, matches: [], records: [
    { id: 'first', time: anchor, mode: 26, selected: [1], general: [1], position: 1 },
  ] });
  Object.assign(f.classes.GameContext, { ServerID: 23, IsInGame: false });
  f.classes.LoginManager = { LoginUserName: 'test-account', IsOnLine: true };
  f.classes.UserInfoManger = { SendClientGameRecordInfoReq: (_, mode) => requests.push(mode) };
  f.ctx.reportError = value => { if (value) errors.push(value); };
  const transport = (_account, _records, _signal) => new Promise((resolve, reject) => exchanges.push({ resolve, reject }));
  transport.available = () => true;
  transport.backfillReady = () => round;
  transport.readOfficialReplay = createDevAppearanceSync(f.ctx.window, {}, {}).readOfficialReplay;
  f.ctx.devAppearanceSync = transport;
  let downloadGameId;
  f.proxy._events.close = [{ caller: { RequestRecord(id, caller, callback) {
    downloadGameId = id;
    downloads.push('native');
    callback.call(caller, { code: 0, data: { record_url: 'https://olgamevideofile.sanguosha.com/record.zip' } }, id);
  } } }];
  f.ctx.window.fetch = async url => {
    downloads.push(new URL(url).hostname);
    if (downloadGameId === '1004') return new Response(null, { status: 503 });
    return new Response(appearanceFixture({ gameId: downloadGameId }));
  };
  const reply = (mode, rows) => f.proxy.event('ClientGameRecordInfoRep', { Protocol: { query_uid: 41, id: mode, all_record: rows } });
  const controller = appearances(f.ctx);
  await flush();
  reply(26, []); reply(35, []); reply(44, []);
  await flush();
  exchanges[0].resolve([]);
  now += 12000;
  await flush(); tick();
  assert.equal(requests.length, 3, 'the existing local-only query does not start replay lookup');
  assert.deepEqual(downloads, []);
  round = {};
  tick();
  exchanges[1].reject(new Error('cloud unavailable'));
  await flush(); tick();
  assert.equal(requests.length, 3);
  assert.deepEqual(downloads, []);
  const synced = { gameId: '1002', mode: 35, rawMode: 148, rawGroup: 3, endedAt: anchor + 180000,
    duration: 60, figure: 3, general: [4], result: 0, frame: { time: anchor + 120000, general: [4, 5] } };
  controller.syncVerifiedMatches();
  exchanges[2].resolve([synced]);
  await flush(); tick(); await flush();
  assert.equal(requests.length, 6);
  const status = controller.view().historyStatus;
  assert.equal(controller.view().historyLoading, false);
  const row = (id, ended, label = 14803) => ({ label_mode: label, figure: 3, game_result: 0, game_time: 60,
    game_over_time: ended / 1000 + 28800, used_general: [4], game_id: id });
  reply(26, []);
  reply(35, [row('1000', anchor + 60000), row('1001', anchor + 120000, 15403), row('1002', synced.endedAt),
    row('1003', anchor + 240000), row('1004', anchor + 250000), row('1006', anchor + 320000)]);
  reply(44, [row('1005', anchor + 180000, 16004)]);
  await flush(); tick();
  for (let i = 0; i < 20 && controller.view().matches.length < 2; i++) await flush();
  assert.equal(downloadGameId, '1003');
  assert.deepEqual(downloads, ['native', 'olgamevideofile.sanguosha.com']);
  assert.deepEqual(controller.view().matches.map(match => match.gameId), ['1002', '1003']);
  assert.deepEqual(controller.view().records.at(-1).general, [1, 2, 3, 4]);
  assert.equal(controller.view().historyStatus, status);
  assert.deepEqual(errors, []);
  now += 39999;
  tick(); await flush();
  assert.equal(downloads.length, 2, 'no lookup before 40 seconds have elapsed');
  now += 1;
  f.classes.GameContext.IsInGame = true;
  tick(); await flush();
  assert.equal(downloads.length, 2);
  f.classes.GameContext.IsInGame = false;
  const syncedRound = round;
  round = null;
  tick(); await flush();
  assert.equal(downloads.length, 2);
  round = syncedRound;
  tick(); await flush();
  assert.equal(downloadGameId, '1004');
  assert.equal(downloads.length, 4);
  assert.deepEqual(controller.view().matches.map(match => match.gameId), ['1002', '1003']);
  now += 39999;
  tick(); await flush();
  assert.equal(downloads.length, 4, 'failed downloads also cool down for 40 seconds');
  now += 1;
  tick(); await flush();
  assert.equal(downloadGameId, '1006');
  assert.equal(downloads.length, 6);
  assert.deepEqual(errors, []);
});
test('achievement controller rejects another nickname and old-account responses; storage/reload and disposal', async t => {
  const f = fixture(t, 'baisheng'), c = achievements(f.ctx);
  assert.equal(f.requests.length, 0); await c.refresh(); assert.deepEqual(f.requests, [['甲', 0]]);
  const reply = (nick, value) => ({ Protocol: { requestType: 0, NickName: nick, Achs: [{ ID: 100, type: 2, detailInfo: value }] } });
  f.proxy.event('ClientDbsGetuserachinfoRep', reply('别人', 88)); await flush(); assert.equal(c.view().snapshot, null);
  f.proxy.event('ClientDbsGetuserachinfoRep', reply('甲', 23)); await flush(); assert.equal(c.view().snapshot.progress[100], 23);
  f.proxy.event('GsClientAchievementProgressUpdate', { Protocol: { CriteriaID: 100, Conut: 30 } }); await flush(); assert.equal(c.view().snapshot.progress[100], 30);
  f.proxy.event('ClientDbsGetuserachinfoRep', reply('甲', 40)); f.account(42); await flush(); assert.equal(c.view().snapshot, null);
  f.account(41); assert.equal(c.view().snapshot.progress[100], 30);
  f.scope.dispose(); assert.ok([...f.handlers.values()].every(a => a.length === 0));
});
test('appearance statistics deduplicate IDs and preserve unknown selection denominators', () => {
  let d = capture(null, { type: 'frame', mode: 148, general: [1, 1, 2], time: 100 });
  d = capture(d, { type: 'change', general: [2, 3] }); assert.deepEqual(d.general, [1, 2, 3]);
  assert.equal(capture(d, { type: 'select', selected: [4] }), null);
  const rows = statistics([{ ...d, selected: [1] }, { ...d, selected: null }]);
  assert.equal(rows[0].appear, 2); assert.equal(rows[0].selected, 1); assert.equal(rows[0].known, 1); assert.equal(rows[0].rate, 1);
  assert.equal(modeId(37), 0); assert.equal(modeId(160), 44);
});
test('appearance protocol lifecycle: change, opponents, duplicate, account, reconnect, replay and unsupported modes', async t => {
  const f = fixture(t, 'appearances'), c = appearances(f.ctx);
  const emit = async (type, packet = {}) => { f.proxy.event(type, { Protocol: packet }); await flush(); };
  await emit('MsgGameDealCharacter', { Type: 1, Datas: [1, 2] });
  await emit('MsgGameDealCharacter', { Type: 3, Datas: [3] });
  await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 1, CharacterID: 2 }] }); assert.equal(c.view().records.length, 0);
  await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 3 }] }); assert.equal(c.view().records.length, 1); assert.deepEqual(c.view().records[0].general, [1, 2, 3]);
  await emit('MsgEnterGameStageNtf'); assert.equal(c.view().records.length, 1);
  f.account(42); assert.equal(c.view().records.length, 0); f.account(41); assert.equal(c.view().records.length, 1);
  await emit('MsgGameDealCharacter', { Type: 1, Datas: [4, 5] }); await emit('MsgReconnectGame'); await emit('MsgEnterGameStageNtf'); assert.equal(c.view().records.length, 1);
  f.replay(true); await emit('MsgGameDealCharacter', { Type: 1, Datas: [4, 5] }); await emit('MsgEnterGameStageNtf'); assert.equal(c.view().records.length, 1);
  f.replay(false); f.mode(37); await emit('MsgGameDealCharacter', { Type: 1, Datas: [4, 5] }); await emit('MsgEnterGameStageNtf'); assert.equal(c.view().records.length, 1);
  f.scope.dispose(); assert.ok([...f.handlers.values()].every(a => a.length === 0));
});
test('appearance malformed list/gap discards draft, next clean frame works; failed storage keeps draft', async t => {
  const f = fixture(t, 'appearances'), c = appearances(f.ctx);
  const emit = async (type, packet = {}) => { f.proxy.event(type, { Protocol: packet }); await flush(); };
  await emit('MsgGameDealCharacter', { Type: 1, Datas: [1, 2] });
  await emit('MsgGameDealCharacter', { Type: 3, Datas: Array(257).fill(2) }); await emit('MsgEnterGameStageNtf'); assert.equal(c.view().records.length, 0); assert.equal(c.view().gaps, 1);
  await emit('MsgGameDealCharacter', { Type: 1, Datas: [4, 5] });
  const set = f.ctx.storage.set; f.ctx.storage.set = () => { throw new Error('QuotaExceededError'); };
  await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 4 }] }); assert.equal(c.view().records.length, 0); assert.ok(c.view().draft); assert.match(c.view().error, /QuotaExceeded/);
  f.ctx.storage.set = set; c.retry(); assert.equal(c.view().records.length, 1);
});
test('lobby rank labels cannot capture identity/training/AI frames as ranked or DDZ', async t => {
  const f = fixture(t, 'appearances'), c = appearances(f.ctx);
  const emit = async (type, packet = {}) => { f.proxy.event(type, { Protocol: packet }); await flush(); };
  for (const actualMode of [5, 26, 35, 44, 147]) {
    await emit('ClientEnterpageRep', { LabelModel: 26 }); f.mode(actualMode);
    await emit('MsgGameDealCharacter', { Type: 1, Datas: [1, 2, 3, 4, 5, 6, 7, 8] });
    await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 1 }] });
    assert.equal(c.view().records.length, 0);
  }
  f.mode(132); await emit('ClientTrainingRep', { Result: 1 });
  await emit('MsgGameDealCharacter', { Type: 1, Datas: [1, 2] }); await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 1 }] }); assert.equal(c.view().records.length, 0);
  await emit('ClientEnterpageRep', { LabelModel: 26 }); await emit('ClientSitdownRep', { Result: 1, TypeID: 5, GroupID: 1 });
  await emit('MsgGameDealCharacter', { Type: 1, Datas: [1, 2] }); await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 1 }] }); assert.equal(c.view().records.length, 0);
  await emit('ClientEnterpageRep', { LabelModel: 26 }); await emit('ClientSitdownRep', { Result: 1, TypeID: 132, GroupID: 3 });
  await emit('MsgGameDealCharacter', { Type: 1, Datas: [1, 2] });
  await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 1 }] });
  assert.equal(c.view().records.length, 1); assert.equal(c.view().records[0].rawMode, 132);
});
test('corrupt appearance storage is never overwritten by gap or retry, explicit clear recovers', async t => {
  const f = fixture(t, 'appearances'), key = 'account:41:records-v1', original = { schema: 999, records: ['unknown format'] };
  f.ctx.storage.set(key, original); const c = appearances(f.ctx); assert.equal(c.view().storageBlocked, true);
  f.proxy.event('MsgGameDealCharacter', { Protocol: { Type: 1, Datas: [0] } }); await flush(); c.retry();
  assert.deepEqual(f.ctx.storage.get(key), original);
  c.clear(); assert.equal(c.view().storageBlocked, false); assert.equal(f.ctx.storage.get(key).schema, 1);
});
test('recoverable plugin errors survive activation, clear explicitly, and ignore disposed callbacks', async t => {
  const f = fixture(t, 'errors'); let savedContext;
  const m = new PluginManager({ journal: new SessionJournal(), settings: new Settings(f.ctx.window.localStorage),
    store: { async list() { return []; }, async put() {} }, context: f.ctx }); t.after(() => m.dispose());
  m.registerBuiltin({ manifest: { id: 'error-demo', name: '异常演练', version: '0.1.0', apiVersion: 1, categories: [] }, activate(ctx) { savedContext = ctx; ctx.reportError('完整存储错误'); } });
  await m.init(); await m.tail; assert.equal(m.list()[0].error, '完整存储错误'); assert.equal(m.list()[0].active, true);
  savedContext.reportError(null); assert.equal(m.list()[0].error, '');
  await m.disable('error-demo'); savedContext.reportError('expired'); assert.equal(m.list()[0].error, '');
});
for (const id of ['baisheng', 'appearances']) test(`${id}: standalone package install, disable, reload, upgrade, rollback, uninstall`, async t => {
  const { nativePins, pin } = createFixturePins();
  const f = fixture(t, id), pkg = pin(await makePluginPackage(await bundlePlugin(id))); await verifyPackage(pkg);
  assert.doesNotMatch(pkg.code, /Uc1cryZVg|VIiR0YfvE4s|\bfetch\s*\(|\bWebSocket\s*\(/);
  if (id === 'appearances') assert.doesNotMatch(pkg.code, /SGS_TRACKER_DB|GAME_ANALYSIS_USER_KEYS|modeID\s*\?\?/);
  const mounted = new Map(), store = new Map();
  const m = new PluginManager({ nativePins, journal: new SessionJournal(), settings: new Settings(f.ctx.window.localStorage),
    store: { async list() { return []; }, async put(row) { store.set(row.id, row); } },
    context: { ...f.ctx, themes: new ThemeRegistry(new Settings(f.ctx.window.localStorage)), ui: { registerPanel(panel) { const node = f.ctx.document.createElement('div'); f.ctx.document.body.append(node); const off = panel.render(node); mounted.set(panel.id, node); return () => { off(); node.remove(); mounted.delete(panel.id); }; } } },
  }); t.after(() => m.dispose()); await m.init(); await m.install(pkg); assert.equal(mounted.size, 1);
  const scope = m.slots.get(id).scope; await m.disable(id); assert.equal(scope.closed, true); assert.equal(mounted.size, 0);
  await m.enable(id); await m.reload(id); assert.equal(mounted.size, 1);
  await m.install(pin(await makePluginPackage(await bundlePlugin(id), '0.1.2-local'))); await m.rollback(id); assert.equal(m.list()[0].version, pkg.manifest.version);
  await m.uninstall(id); assert.equal(mounted.size, 0); assert.equal(m.list().length, 0);
});

test('statistics whitelist requires exact native Model/Section and never accepts excluded variants', () => {
  for (const [m, g, expected] of [[132,3,26],[148,3,35],[149,3,35],[160,2,44],[160,3,0],[160,4,0]]) assert.equal(eligibleMode(m,g),expected);
  for (const m of [33,75,77,133,154,157,161,167,169,175,47,26,35,44]) assert.equal(eligibleMode(m,3),0);
  for (const g of [undefined,null,0,1,2,4,99]) assert.equal(eligibleMode(132,g),0);
  assert.equal(retainedScope({mode:26,rawMode:133,rawGroup:3}),false);
  assert.equal(retainedScope({mode:26,rawMode:132,rawGroup:3}),true);
});
test('win rates exclude draws and unknown results, and general counts deduplicate each match', () => {
  const matches=[0,1,255,null].map((result,i)=>({general:[1,1],result,duration:i===0?120:null}));
  assert.deepEqual(winSummary(matches),{played:4,wins:1,losses:1,draws:1,unknown:1,rate:.5,duration:120});
  assert.equal(winStatistics(matches)[0].played,4);
  assert.equal(winSummary([{result:null}]).rate,null);
  assert.equal(projectSettlement({Protocol:{Players:[{SeatID:1,Result:0}],SelfResult:{SeatID:0,Result:0}}},0).own,null);
});
test('own settlement, not global/opponent result, links to frames; duplicate settlement and fast next match are safe', async t => {
  const f=fixture(t,'appearances'),c=appearances(f.ctx);
  const emit=async(type,p={})=>{f.proxy.event(type,{Protocol:p});await flush();};
  for (const result of [0,1,255,2]) {
    await emit('MsgGameDealCharacter',{Type:1,Datas:[1,2]});
    await emit('SmsgGameSetCharacter',{Infos:[{SeatID:0,CharacterID:1}]});
    const over={ModeType:148,GoupID:3,GameModel:33,Result:1,time:90,Players:[{SeatID:1,Result:0,isRobot:false},{SeatID:0,userId:41,Result:result,Figure:1,isRobot:false}]};
    await emit('MsgGameOver',over);await emit('MsgGameOver',over);
  }
  assert.equal(c.view().records.length,4);assert.equal(c.view().matches.length,4);
  assert.deepEqual(c.view().matches.map(r=>r.result),[0,1,255,null]);
  assert.equal(winSummary(c.view().matches).rate,.5);
  assert.equal(c.view().records[0].id,c.view().matches[0].id);
  assert.equal(c.view().records[0].figure,1);
});
test('battle without frame is recorded separately; reconnect, wrong user, excluded mode and account change cannot add wins', async t=>{
  const f=fixture(t,'appearances'),c=appearances(f.ctx);
  const emit=async(type,p={})=>{f.proxy.event(type,{Protocol:p});await flush();};
  const selection=()=>emit('SmsgGameSetCharacter',{Infos:[{SeatID:0,CharacterID:1}]});
  const over=(extra={})=>emit('MsgGameOver',{ModeType:148,GoupID:3,GameModel:33,Players:[{SeatID:0,userId:41,Result:0}],...extra});
  await selection();await over();assert.equal(c.view().records.length,0);assert.equal(c.view().matches.length,1);
  await selection();await emit('MsgReconnectGame');await over();assert.equal(c.view().matches.length,1);
  await selection();await over({Players:[{SeatID:0,userId:42,Result:0}]});assert.equal(c.view().matches.length,1);
  await selection();await over({ModeType:157});assert.equal(c.view().matches.length,1);
  await emit('ClientSitdownRep',{Result:1,TypeID:77,GroupID:2});await selection();await over();assert.equal(c.view().matches.length,1);
  await emit('ClientEnterpageRep');
  await selection();f.account(42);c.view();await over();assert.equal(c.view().matches.length,0);
  f.account(41);assert.equal(c.view().matches.length,1);
  for(const m of [33,77,133,157,169,175]){f.mode(m);await emit('MsgGameDealCharacter',{Type:1,Datas:[1,2]});await selection();await over({ModeType:m});}
  assert.equal(c.view().records.length,0);assert.equal(c.view().matches.length,1);
});
test('single-rider matchmaking records results regardless of player flags and excludes training', async t=>{
  const f=fixture(t,'appearances'),c=appearances(f.ctx);f.mode(160);f.group(2);
  const emit=async(type,p={})=>{f.proxy.event(type,{Protocol:p});await flush();};
  const round=async()=>{await emit('MsgGameDealCharacter',{Type:1,Datas:[1,2]});await emit('SmsgGameSetCharacter',{Infos:[{SeatID:0,CharacterID:1}]});};
  await round();assert.equal(c.view().records.length,1);
  await emit('MsgGameOver',{ModeType:160,GoupID:2,GameModel:37,Players:[{SeatID:0,userId:41,Result:0,isRobot:false},{SeatID:1,Result:1,isRobot:true}]});
  assert.equal(c.view().records.length,1);assert.equal(c.view().matches.length,1);
  assert.equal(c.view().matches[0].result,0);
  await round();await emit('MsgGameOver',{ModeType:160,GoupID:2,GameModel:37,Players:[{SeatID:0,userId:41,Result:1},{SeatID:1,Result:0}]});
  await emit('ClientTrainingRep', { Result: 1 });
  await round(); await emit('MsgGameOver', { ModeType: 160, GoupID: 3, GameModel: 37,
    Players: [{ SeatID: 0, userId: 41, Result: 0, isRobot: false }, { SeatID: 1, Result: 1, isRobot: true }] });
  assert.equal(c.view().records.length,2);
  assert.deepEqual(c.view().matches.map(row => row.result), [0, 1]);
  assert.ok([...c.view().records, ...c.view().matches].every(row => !Object.hasOwn(row, 'isAiMatch')));
});

test('excluded rooms reject live capture and discard a provisional frame on settlement', async t => {
  const f = fixture(t, 'appearances'), c = appearances(f.ctx);
  const emit = async (type, Protocol) => { f.proxy.event(type, { Protocol }); await flush(); };
  const select = async () => {
    await emit('MsgGameDealCharacter', { Type: 1, Datas: [1, 2] });
    await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 1 }] });
  };
  const settle = (type, group, model) => emit('MsgGameOver', { ModeType: type, GoupID: group, GameModel: model,
    Players: [{ SeatID: 0, userId: 41, Result: 0 }, { SeatID: 1, userId: 99, Result: 1 }] });

  for (const [officialType, officialGroup, type, group, model] of [
    [160, 2, 160, 3, 37], [160, 2, 160, 4, 37],
    [132, 3, 133, 3, 14], [132, 3, 132, 4, 14],
    [148, 3, 154, 3, 33], [149, 3, 149, 4, 33],
  ]) {
    f.mode(officialType); f.group(officialGroup);
    await emit('ClientSitdownRep', { Result: 1, TypeID: type, GroupID: group, SeatID: 0 });
    await select(); await settle(type, group, model);
    assert.equal(c.view().records.length, 0);
    assert.equal(c.view().matches.length, 0);

    await emit('ClientEnterpageRep', { Result: 1 });
    await select();
    assert.equal(c.view().records.length, 1);
    await settle(type, group, model);
    assert.equal(c.view().records.length, 0);
    assert.equal(c.view().matches.length, 0);
    assert.deepEqual(f.ctx.storage.get('account:41:records-v1').records, []);
  }
});

test('native training status excludes a room even if its join message reports an official mode', async t => {
  const f = fixture(t, 'appearances');
  const manager = f.ctx.native.manager;
  f.ctx.native.manager = (name, ...args) => name === 'RoomControler' ? { isTrainingGame: true } : manager(name, ...args);
  const c = appearances(f.ctx);
  const emit = async (type, Protocol) => { f.proxy.event(type, { Protocol }); await flush(); };
  await emit('ClientSitdownRep', { Result: 1, TypeID: 148, GroupID: 3, SeatID: 0 });
  await emit('MsgGameDealCharacter', { Type: 1, Datas: [1, 2] });
  await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 1 }] });
  await emit('MsgGameOver', { ModeType: 148, GoupID: 3, GameModel: 33, Players: [{ SeatID: 0, userId: 41, Result: 0 }] });
  assert.equal(c.view().records.length, 0);
  assert.equal(c.view().matches.length, 0);
});

test('existing excluded pairs are removed by the native mode evidence in either row', async t => {
  const f = fixture(t, 'appearances'), key = 'account:41:records-v1';
  const frame = id => ({ id, mode: 44, general: [1, 2], selected: [1], time: 1794000000000, position: 1 });
  const battle = id => ({ id, mode: 44, general: [1], result: 0, time: 1794000000000, position: 1 });
  const records = [frame('legacy'), frame('friends'), { ...frame('training'), rawMode: 160, rawGroup: 3 },
    { ...frame('matchmaking'), rawMode: 160, rawGroup: 2 }, { ...frame('rank-training'), mode: 26, rawMode: 133 },
    { ...frame('ddz-training'), mode: 35, figure: 3 }];
  const matches = [battle('legacy'), { ...battle('friends'), rawMode: 160, rawGroup: 4 }, battle('training'),
    { ...battle('matchmaking'), rawMode: 160, rawGroup: 2 }, { ...battle('rank-training'), mode: 26 },
    { ...battle('ddz-training'), mode: 35, figure: 3, rawMode: 154, rawGroup: 3 }];
  const lists = { records, matches };
  f.ctx.storage.set(key, { schema: 1, ...lists });
  const c = appearances(f.ctx);
  const retained = rows => rows.map(row => row.id);
  for (const snapshot of [c.view(), f.ctx.storage.get(key)]) {
    assert.deepEqual(retained(snapshot.records), ['legacy', 'matchmaking']);
    assert.deepEqual(retained(snapshot.matches), ['legacy', 'matchmaking']);
  }
  await c.restore({ size: 1200, text: async () => JSON.stringify({ format: BACKUP_FORMAT, schema: 1, accountId: '41', ...lists }) });
  assert.deepEqual(retained(c.view().records), ['legacy', 'matchmaking']);
  assert.deepEqual(retained(c.view().matches), ['legacy', 'matchmaking']);
});
test('failed frame and settlement save recover atomically and late retry cannot cross accounts',async t=>{
  const f=fixture(t,'appearances'),c=appearances(f.ctx);
  const emit=async(type,p={})=>{f.proxy.event(type,{Protocol:p});await flush();};
  await emit('MsgGameDealCharacter',{Type:1,Datas:[1,2]});
  const set=f.ctx.storage.set;f.ctx.storage.set=()=>{throw new Error('QuotaExceededError');};
  await emit('SmsgGameSetCharacter',{Infos:[{SeatID:0,CharacterID:1}]});
  await emit('MsgGameOver',{ModeType:148,GoupID:3,GameModel:33,Players:[{SeatID:0,userId:41,Result:0}]});
  assert.equal(c.view().records.length,0);assert.equal(c.view().matches.length,0);
  f.ctx.storage.set=set;c.retry();assert.equal(c.view().records.length,1);assert.equal(c.view().matches.length,1);
  f.account(42);c.retry();assert.equal(c.view().matches.length,0);
});
test('own backup restore is atomic/account-bound and old xiaochao formats are no longer accepted',async t=>{
  const f=fixture(t,'appearances'),c=appearances(f.ctx), row={id:'local-1',mode:26,position:1,general:[1,2],selected:[1],time:1791075017589};
  const file=value=>({size:100,text:async()=>JSON.stringify(value)});
  await c.restore(file({records:[{modeID:132,generalIDs:[1],selectedIDs:[1]}],accountKeys:{}}));
  assert.match(c.view().error,/只接受/);assert.equal(c.view().records.length,0);
  await c.restore(file({format:BACKUP_FORMAT,schema:1,accountId:'41',records:[row],matches:[]}));
  assert.equal(c.view().records.length,1);assert.equal(c.view().matches.length,0);
  await c.restore(file({format:BACKUP_FORMAT,schema:1,accountId:'42',records:[row]}));assert.equal(c.view().records.length,1);
  let finish;const late=c.restore({size:100,text:()=>new Promise(resolve=>{finish=resolve;})});
  f.account(42);c.view();finish(JSON.stringify({format:BACKUP_FORMAT,schema:1,accountId:'41',records:[row]}));await late;
  assert.equal(c.view().records.length,0);
});

test('native single-rider capture preserves valid old local records regardless of player flags',async t=>{
  const f=fixture(t,'appearances'),row={id:'already-local',mode:44,position:1,general:[1,2],selected:[1],time:1794000000000,source:'xiaochao'};
  f.ctx.storage.set('account:41:records-v1',{schema:1,records:[row],gaps:2});
  const context=f.ctx.game.getClass('GameContext');context.GetSeat=i=>({FixedViewId:i+1,IsRobot:i===1,PlayerInfo:{IsRobot:i===1}});
  const c=appearances(f.ctx);assert.deepEqual(c.view().records,[row]);assert.equal(c.view().matches.length,0);f.mode(160);f.group(2);
  f.proxy.event('MsgGameDealCharacter',{Protocol:{Type:1,Datas:[1,2]}});await flush();
  f.proxy.event('SmsgGameSetCharacter',{Protocol:{Infos:[{SeatID:0,CharacterID:1}]}});await flush();
  f.proxy.event('MsgGameOver',{Protocol:{ModeType:160,GoupID:2,GameModel:37,Players:[{SeatID:0,userId:41,Result:0},{SeatID:1,isRobot:true}]}});await flush();
  assert.equal(c.view().records.length,2);assert.deepEqual(c.view().records[0],row);assert.equal(c.view().matches.length,1);
  assert.deepEqual(c.view().records[1].selected,[1]);assert.equal(c.view().matches[0].result,0);
  c.clear();assert.equal(f.ctx.storage.get('account:41:records-v1').gaps,0);
});

test('old account data and restored backups discard the retired flag while preserving linked rows', async t => {
  const f = fixture(t, 'appearances'), key = 'account:41:records-v1';
  const time = 1794000000000;
  const frame = { id: 'legacy', mode: 44, position: 1, general: [1, 2], selected: [1], time, source: 'toolbox' };
  const match = { id: frame.id, mode: 44, position: 1, general: [1], time, result: 0, duration: 98, gameId: '123' };
  const legacy = { records: [{ ...frame, isAiMatch: true }], matches: [{ ...match, isAiMatch: null }] };
  f.ctx.storage.set(key, { schema: 1, startedAt: time, ...legacy });
  const c = appearances(f.ctx);
  assert.deepEqual(c.view().records, [frame]);
  assert.deepEqual(c.view().matches, [match]);
  assert.deepEqual(f.ctx.storage.get(key).records, [frame]);
  assert.deepEqual(f.ctx.storage.get(key).matches, [match]);
  const restore = () => c.restore({ size: 1000, text: async () => JSON.stringify({ format: BACKUP_FORMAT, schema: 1, accountId: '41', ...legacy }) });
  await restore();
  assert.equal(c.view().error, '');
  c.clear(); await restore();
  assert.deepEqual(f.ctx.storage.get(key).records, [frame]);
  assert.deepEqual(f.ctx.storage.get(key).matches, [match]);
});


const backupTime = Date.UTC(2024, 4, 10);
const backupFrame = { id: 'a', mode: 35, figure: 3, general: [1, 2], selected: [1], time: backupTime + 120000 };
const backupBattle = { ...backupFrame, result: 1, endedAt: backupFrame.time + 60000 };
const appearanceBackup = (fields = {}) => ({ text: async () => JSON.stringify({
  format: BACKUP_FORMAT, schema: 1, accountId: '41', startedAt: backupTime,
  records: [backupFrame], matches: [backupBattle], ...fields,
}) });

test('a failed clear keeps loaded history and offers account-bound feedback without restarting the plugin', async t => {
  const f = fixture(t, 'appearances'), errors = [];
  f.ctx.reportError = value => { if (value) errors.push(value); };
  const c = appearances(f.ctx), key = 'account:41:records-v1';
  await c.restore(appearanceBackup());
  const before = f.ctx.storage.get(key), set = f.ctx.storage.set;
  f.ctx.storage.set = () => { throw new Error('fixture clear failure'); };
  c.clear();
  assert.match(c.view().error, /fixture clear failure/);
  assert.equal(c.view().clearFeedback.failed, true);
  assert.equal(c.view().clearFeedback.retry, false);
  assert.deepEqual(c.view().records, before.records);
  assert.deepEqual(c.view().matches, before.matches);
  assert.equal(c.view().startedAt, before.startedAt);
  assert.deepEqual(f.ctx.storage.get(key), before);
  c.dismissClearFeedback('42');
  assert.ok(c.view().clearFeedback);
  c.dismissClearFeedback('41');
  assert.equal(c.view().clearFeedback, null);
  assert.equal(c.view().error, '');
  c.clear();
  f.account(42);
  assert.equal(c.view().clearFeedback, null);
  assert.equal(c.view().error, '');
  assert.deepEqual(f.ctx.storage.get(key), before);
  f.ctx.storage.set = set;
  f.account(41);
  c.clear();
  assert.equal(c.view().clearFeedback, null);
  assert.equal(c.view().error, '');
  assert.deepEqual(c.view().records, []);
  assert.deepEqual(c.view().matches, []);
  assert.deepEqual(errors, []);
});

test('confirming an earlier clear cannot remove games added while waiting or act after an account switch', async t => {
  const f = fixture(t, 'appearances'), c = appearances(f.ctx);
  await c.restore(appearanceBackup());
  const pending = c.prepareClear();
  await c.restore(appearanceBackup({ records: [{ ...backupFrame, id: 'later' }], matches: [] }));
  const latest = f.ctx.storage.get('account:41:records-v1');
  assert.equal(latest.records.length, 2);
  c.clear(pending);
  assert.match(c.view().clearFeedback.message, /确认期间记录发生变化/);
  assert.deepEqual(f.ctx.storage.get('account:41:records-v1'), latest);
  const next = c.prepareClear();
  f.account(42);
  c.clear(next);
  assert.equal(f.ctx.storage.get('account:42:records-v1', null), null);
  f.account(41);
  c.clear(next);
  assert.deepEqual(f.ctx.storage.get('account:41:records-v1'), latest);
  c.clear(c.prepareClear());
  assert.deepEqual(c.view().records, []);
  assert.deepEqual(c.view().matches, []);
});

test('appearance restore commits the earliest valid origin, including identical rows with an earlier start', async t => {
  const f = fixture(t, 'appearances'), c = appearances(f.ctx), key = 'account:41:records-v1';
  for (const delta of [0, 1000, -60000, 0]) {
    const before = c.view().startedAt;
    const fileStart = backupTime + delta, expected = Math.min(before ?? fileStart, fileStart);
    await c.restore(appearanceBackup({ startedAt: fileStart }));
    assert.equal(c.view().error, '');
    assert.equal(c.view().startedAt, expected);
    assert.equal(f.ctx.storage.get(key).startedAt, expected);
    assert.deepEqual(c.view().records, [backupFrame]);
    assert.deepEqual(c.view().matches, [backupBattle]);
  }
  f.account(42); assert.equal(c.view().startedAt, null);
  f.account(41); assert.equal(c.view().startedAt, backupTime - 60000);
  c.clear(); await c.restore(appearanceBackup());
  assert.equal(c.view().startedAt, backupTime);
  assert.equal(f.ctx.storage.get(key).startedAt, backupTime);
});

test('appearance restore reads older files without matches or start and excludes invalid origins', async t => {
  const f = fixture(t, 'appearances'), c = appearances(f.ctx);
  const earlier = { ...backupFrame, id: 'earlier', time: backupTime + 1 };
  const cases = [undefined, null, 0, -1, 3.8, '1', Number.MAX_SAFE_INTEGER, Date.now() + 86400000];
  for (const [i, startedAt] of cases.entries()) {
    const accountId = String(41 + i);
    f.account(Number(accountId));
    await c.restore(appearanceBackup({ accountId, startedAt, records: [backupFrame, earlier], matches: undefined }));
    assert.equal(c.view().error, '');
    assert.equal(c.view().startedAt, earlier.time);
    assert.deepEqual(c.view().matches, []);
    assert.deepEqual(f.ctx.storage.get('account:' + accountId + ':records-v1').records, [backupFrame, earlier]);
  }
  f.account(99);
  await c.restore(appearanceBackup({ accountId: '99', startedAt: null, records: [] }));
  assert.equal(c.view().startedAt, backupBattle.time);
});

test('archives without an origin use their earliest retained row immediately and persist only on the next save', async t => {
  const f = fixture(t, 'appearances'), key = 'account:41:records-v1';
  const first = { ...backupBattle, time: backupTime - 60000 };
  const old = { schema: 1, records: [backupFrame], matches: [first] };
  f.ctx.storage.set(key, old);
  const c = appearances(f.ctx);
  assert.equal(c.view().startedAt, first.time);
  assert.equal((await c.exportBackup()).data.startedAt, first.time);
  assert.deepEqual(f.ctx.storage.get(key), old);
  f.proxy.event('GsCModifyUserseatNtf', { Protocol: { IsGameStart: true, Infos: null } });
  await flush();
  assert.equal(f.ctx.storage.get(key).startedAt, first.time);
});

test('malformed on-device battle arrays are preserved without treating explicit null as an empty archive', async t => {
  const f = fixture(t, 'appearances'), c = appearances(f.ctx);
  for (const [i, matches] of [null, false, 0, '', {}, [null]].entries()) {
    const id = 50 + i, key = 'account:' + id + ':records-v1';
    const old = { schema: 1, records: [backupFrame], matches };
    f.ctx.storage.set(key, old);
    f.account(id);
    assert.equal(c.view().storageBlocked, true);
    assert.match(c.view().error, /未覆盖原数据/);
    await c.restore(appearanceBackup({ accountId: String(id) }));
    assert.deepEqual(f.ctx.storage.get(key), old);
  }
});

test('appearance restore validates the complete backup before writing or changing the origin', async t => {
  const f = fixture(t, 'appearances'), reports = [], key = 'account:41:records-v1';
  f.ctx.reportError = value => { if (value) reports.push(value); };
  const c = appearances(f.ctx);
  await c.restore(appearanceBackup());
  const baseline = f.ctx.storage.get(key), saved = f.ctx.storage.set;
  let writes = 0;
  f.ctx.storage.set = (...args) => { writes++; return saved.apply(f.ctx.storage, args); };
  const extra = { ...backupFrame, id: 'new' };
  const bad = [
    { accountId: '42' }, { format: 'unsupported' }, { schema: 2 },
    { records: [extra, extra] }, { records: [extra, { ...backupFrame, selected: [2] }] },
    { matches: [backupBattle, { ...backupBattle, id: 'bad', result: -1 }] },
    ...[null, false, 0, '', {}].map(matches => ({ matches })),
  ];
  for (const fields of bad) {
    await c.restore(appearanceBackup({ records: [extra], startedAt: backupTime - 60000, ...fields }));
    assert.ok(c.view().error);
    assert.equal(c.view().canRetrySave, false);
    assert.equal(c.view().startedAt, baseline.startedAt);
    assert.deepEqual(c.view().records, baseline.records);
    assert.deepEqual(c.view().matches, baseline.matches);
  }
  assert.equal(writes, 0);
  assert.deepEqual(reports, [], 'recoverable file errors must not restart the plugin');
  assert.deepEqual(f.ctx.storage.get(key), baseline);
  await c.restore(appearanceBackup());
  assert.equal(c.view().error, '');
});

test('appearance restore keeps the saved view on failure, re-merges on retry and releases retries on account change', async t => {
  const f = fixture(t, 'appearances'), key = 'account:41:records-v1';
  const stored = { schema: 1, startedAt: backupTime + 5000, records: [], matches: [], gaps: 2, discardedBaisheng: 3 };
  f.ctx.storage.set(key, stored);
  const c = appearances(f.ctx);
  const saved = f.ctx.storage.set;
  const refuse = () => { throw Error('quota'); };
  f.ctx.storage.set = refuse;
  await c.restore(appearanceBackup());
  await c.retry();
  assert.match(c.view().error, /quota/); assert.ok(c.view().canRetrySave);
  assert.equal(c.view().startedAt, stored.startedAt);
  assert.deepEqual(c.view().records, []); assert.deepEqual(c.view().matches, []);
  assert.deepEqual(f.ctx.storage.get(key), stored);
  f.ctx.storage.set = saved;
  const retry = c.retry();
  assert.equal(c.view().saving, true, 'retry remains busy while preparing the latest snapshot');
  await retry;
  assert.equal(c.view().saving, false);
  assert.equal(c.view().error, ''); assert.equal(c.view().canRetrySave, false);
  assert.deepEqual(f.ctx.storage.get(key), { ...stored, startedAt: backupTime, records: [backupFrame], matches: [backupBattle] });
  f.ctx.storage.set = refuse;
  await c.restore(appearanceBackup({ startedAt: backupTime - 60000 }));
  assert.ok(c.view().canRetrySave);
  f.ctx.storage.set = saved;
  f.account(42); assert.equal(c.view().canRetrySave, false);
  assert.equal(c.view().error, ''); assert.equal(c.view().startedAt, null);
  assert.deepEqual(c.view().records, []);
  f.account(41); assert.equal(c.view().startedAt, backupTime); assert.equal(c.view().canRetrySave, false);
});

test('appearance restore drops deferred reads after an account round trip or disposal', async t => {
  const f = fixture(t, 'appearances'), c = appearances(f.ctx);
  for (const action of ['switch', 'dispose']) {
    let resume;
    const reading = c.restore({ text: () => new Promise(resolve => { resume = resolve; }) });
    assert.ok(c.view().restoring);
    await c.restore(appearanceBackup());
    if (action === 'switch') {
      f.account(42); assert.equal(c.view().restoring, false);
      f.account(41); assert.equal(c.view().restoring, false);
    } else f.scope.dispose();
    resume(await appearanceBackup().text());
    await reading;
    assert.equal(f.ctx.storage.get('account:41:records-v1', null), null);
    assert.equal(f.ctx.storage.get('account:42:records-v1', null), null);
  }
});

test('appearance export captures the owning account and cancels on close, switch, clear or disposal', async t => {
  const f = fixture(t, 'appearances'), c = appearances(f.ctx);
  await c.restore(appearanceBackup());
  const expected = JSON.parse(await appearanceBackup().text());
  assert.deepEqual(await c.exportBackup(), { data: expected, warning: '' });
  let visible = true;
  const closed = c.exportBackup(() => visible);
  visible = false;
  assert.equal(await closed, undefined);
  const switched = c.exportBackup();
  f.account(42);
  assert.deepEqual(c.view().records, []);
  f.account(41);
  assert.equal(c.view().records.length, 1);
  assert.equal(await switched, undefined);
  const cleared = c.exportBackup();
  c.clear();
  assert.equal(await cleared, undefined);
  assert.deepEqual((await c.exportBackup()).data.records, []);
  const disposed = c.exportBackup();
  f.scope.dispose();
  assert.equal(await disposed, undefined);
});

test('appearance recovery queues native notifications during the file read and applies them after commit', async t => {
  const f = fixture(t, 'appearances'), c = appearances(f.ctx);
  let release;
  const restore = c.restore({ text: () => new Promise(resolve => { release = resolve; }) });
  f.proxy.event('GsCModifyUserseatNtf', { Protocol: { IsGameStart: true, Infos: null } });
  assert.equal(c.view().gaps, 0);
  assert.equal(await c.exportBackup(), undefined);
  release(await appearanceBackup().text());
  await restore;
  await flush();
  assert.equal(c.view().gaps, 1);
  const saved = f.ctx.storage.get('account:41:records-v1');
  assert.equal(saved.gaps, 1);
  assert.equal(saved.startedAt, backupTime);
  assert.deepEqual(saved.records, [backupFrame]);
  assert.deepEqual(saved.matches, [backupBattle]);
});

test('battle overview reads only the current local account, tolerates reentrant subscribers and ends with its scope', async t => {
  const f = fixture(t, 'appearances');
  const time = Date.UTC(2026, 11, 19, 4, 0);
  t.mock.method(Date, 'now', () => time);
  const ticks = [];
  f.ctx.scope.interval = fn => { ticks.push(fn); return () => {}; };
  for (const id of [41, 42]) {
    const row = { ...backupBattle, time: time - 1000, result: id === 41 ? 0 : 1 };
    f.ctx.storage.set('account:' + id + ':records-v1', { schema: 1, records: [], matches: [row] });
  }
  let source, panel, calls = 0;
  f.ctx.ui = { ...mountPluginUI(f.ctx, () => f.ctx),
    registerPanel(value) { panel = value; },
    registerInfoSource() { assert.fail('the old core only accepts the cards and ledger plugins'); },
    registerBattleOverview(value) {
      source = value;
      return () => { calls++; assert.ok(calls < 100); source.read(); };
    },
  };
  activateAppearances(f.ctx);
  assert.ok(panel);
  await flush();
  assert.ok(calls > 0);
  const before = calls, requests = [...f.requests];
  const get = f.ctx.storage.get, set = f.ctx.storage.set, config = f.ctx.game.loadConfigData;
  f.ctx.storage.get = f.ctx.storage.set = f.ctx.game.loadConfigData = () => assert.fail('a read must not touch storage or load config');
  for (let i = 0; i < 30; i++) assert.deepEqual(source.read().last, [0]);
  assert.equal(source.details('42'), false);
  assert.equal(f.ctx.document.querySelector('[data-sgs-toolbox="appearance-details"]'), null);
  f.account(42);
  assert.equal(source.details('41'), false);
  assert.equal(source.details('42'), false);
  assert.deepEqual(source.read().last, []);
  assert.equal(calls, before);
  assert.deepEqual(f.requests, requests);
  f.ctx.storage.get = get; f.ctx.storage.set = set; f.ctx.game.loadConfigData = config;
  ticks.forEach(fn => fn()); await flush();
  assert.deepEqual(source.read().last, [1]);
  assert.equal(source.details('42'), true);
  const selector = '[data-sgs-toolbox="appearance-details"]';
  const detail = f.ctx.document.querySelector(selector).shadowRoot;
  const pressed = [...detail.querySelectorAll('button[aria-pressed=true]')].map(button => button.textContent);
  assert.ok(pressed.includes('对局历史') && pressed.includes('全部'));
  assert.match(detail.querySelector('.list').textContent, /失败/);
  assert.equal(source.details('42'), true);
  assert.equal(f.ctx.document.querySelectorAll(selector).length, 1);
  f.scope.dispose();
  assert.equal(f.ctx.document.querySelector(selector), null);
  assert.equal(source.read().status, 'unknown');
  assert.equal(source.details('42'), false);
});

test('battle overview is optional on a legacy core and never falls back to registerInfoSource', async t => {
  const f = fixture(t, 'appearances');
  let registered = 0;
  f.ctx.ui = {
    registerInfoSource() { assert.fail('unexpected registration on 0.7.0'); },
    registerPanel() { registered++; }
  };
  activateAppearances(f.ctx);
  await flush();
  assert.equal(registered, 1);
});

test('battle overview records a real gap for today, ignores old cumulative gaps and resets on explicit clear', async t => {
  const f = fixture(t, 'appearances');
  let now = Date.UTC(2026, 11, 19, 4, 0);
  t.mock.method(Date, 'now', () => now);
  f.ctx.storage.set('account:41:records-v1', { schema: 1, startedAt: backupTime, records: [], matches: [], gaps: 2 });
  const c = appearances(f.ctx);
  await flush();
  assert.equal(c.readBattleOverview().status, 'empty');
  const gap = () => f.proxy.event('GsCModifyUserseatNtf', { Protocol: { IsGameStart: true, Infos: null } });
  gap(); await flush();
  assert.equal(c.readBattleOverview().status, 'incomplete');
  c.dismissCaptureNotice();
  assert.equal(c.readBattleOverview().partial, true);
  now += 86400000;
  assert.equal(c.readBattleOverview().status, 'empty');
  gap(); await flush();
  assert.equal(c.readBattleOverview().partial, true);
  c.clear();
  assert.equal(c.readBattleOverview().status, 'empty');
});

test('今日战绩展示本号官方回包，未采集开局的结果不进入出框库、同步或导出', async t => {
  let now = Date.UTC(2026, 11, 19, 4);
  t.mock.method(Date, 'now', () => now);
  const f = fixture(t, 'appearances'), calls = [];
  f.classes.UserInfoManger = { SendClientGameRecordInfoReq: (...args) => calls.push(args) };
  const c = appearances(f.ctx);
  await flush();
  const ended = now / 1000 + 28800 - 30;
  const row = { Label: 13203, GameId: '123', GameResult: 0, GameOverTime: ended, GameTime: 150, UsedGenerals: [1] };
  const reply = (Uuid, RecordId, RecordItems) => f.proxy.event('ClientGameRecordInfoRep', { Protocol: { Uuid, RecordId, RecordItems } });
  reply(42, 26, [row]); await flush();
  assert.equal(c.todayExtras().length, 0);
  reply(41, 26, [row, row, { ...row, GameId: '456', GameOverTime: ended - 86400 }]);
  reply(41, 35, [{ ...row, GameId: '789', GameResult: 1, Label: 14803, Figure: 3 }]);
  reply(41, 44, [{ ...row, GameId: '111', Label: 16003 }]);
  await flush();
  const summary = c.readBattleOverview();
  assert.equal(summary.played, 2); assert.equal(summary.rate, 0.5);
  assert.equal(summary.officialOnly, 2);
  assert.equal(c.todayExtras().length, 2);
  assert.deepEqual(c.view().matches, []);
  assert.deepEqual((await c.exportBackup()).data.matches, []);
  assert.doesNotMatch(JSON.stringify(summary), /gameId|general|account/);
  const before = calls.length;
  for (let n = 0; n < 10; n++) c.readBattleOverview();
  assert.equal(calls.length, before);
  now += 86400000;
  assert.equal(c.readBattleOverview().status, 'empty');
  f.account(42);
  assert.deepEqual(c.todayExtras(), []);
  assert.equal(c.readBattleOverview().status, 'loading');
  c.view(); assert.equal(c.readBattleOverview().status, 'empty');
});

test('side capture persists real play order across selection/start/settlement and backups',async t=>{
  const f=fixture(t,'appearances'),c=appearances(f.ctx);let position=0,figure=0;
  f.ctx.game.getClass('GameContext').GetSeat=()=>({FixedViewId:position,Figure:figure,IsRobot:false});
  const emit=async(type,p={})=>{f.proxy.event(type,{Protocol:p});await flush();};
  for(const spec of [
    {raw:148,model:33,seat:2,position:1,figure:1},
    {raw:148,model:33,seat:0,position:3,figure:3},
    {raw:132,model:14,seat:0,position:4,figure:0},
    {raw:132,model:14,seat:3,position:2,figure:0},
    {raw:160,model:37,seat:1,position:1,figure:0},
    {raw:160,model:37,seat:0,position:2,figure:0},
  ]){
    const group = spec.raw === 160 ? 2 : 3;
    f.mode(spec.raw);f.group(group);f.seat(spec.seat);position=0;figure=spec.figure;
    await emit('MsgGameDealCharacter',{Type:1,Datas:[1,2]});
    await emit('SmsgGameSetCharacter',{Infos:[{SeatID:spec.seat,CharacterID:1}]});
    position=spec.position;await emit('MsgEnterGameStageNtf');
    assert.equal(c.view().records.at(-1).position,spec.position);
    // A later native object change must not rewrite the captured order at settlement.
    position=4;
    await emit('MsgGameOver',{ModeType:spec.raw,GoupID:group,GameModel:spec.model,
      Players:[{SeatID:spec.seat,userId:41,Figure:spec.figure,Result:0,isRobot:false},
        {SeatID:(spec.seat+1)%4,Result:1,isRobot:false}]});
    assert.equal(c.view().matches.at(-1).position,spec.position);
    assert.equal(c.view().records.at(-1).position,spec.position);
  }
  const before=c.view();assert.equal(before.matches.length,6);
  const backup={format:BACKUP_FORMAT,schema:1,accountId:'41',records:before.records,matches:before.matches};
  c.clear();await c.restore({size:1000,text:async()=>JSON.stringify(backup)});
  assert.deepEqual(c.view().matches.map(r=>r.position),[1,3,4,2,1,2]);
  assert.deepEqual(c.view().records.slice(0,2).map(r=>r.figure),[1,3]);
});


test('unclassified legacy/imported rows are discarded, same-game evidence is preserved, cleanup retries',async t=>{
  const f=fixture(t,'appearances'),key='account:41:records-v1';
  const row=(id,mode,extra={})=>({id,mode,general:[1],selected:[1],time:1794000000000,...extra});
  const records=[row('drop-rank',26,{seat:0}),row('drop-ddz',35),row('drop-single',44),
    row('linked-ddz',35),row('linked-rank',26,{position:4})];
  const matches=[row('drop-rank',26,{result:0}),row('linked-ddz',35,{figure:3,result:1}),row('linked-rank',26,{result:0})];
  f.ctx.storage.set(key,{schema:1,records,matches});
  const originalSet=f.ctx.storage.set;f.ctx.storage.set=()=>{throw Error('quota');};
  const c=appearances(f.ctx);
  assert.deepEqual(c.view().records.map(r=>r.id),['linked-ddz','linked-rank']);
  assert.equal(c.view().records[0].figure,3);assert.equal(c.view().matches[1].position,4);
  assert.match(c.view().error,/quota/);
  f.ctx.storage.set=originalSet;c.retry();
  assert.equal(f.ctx.storage.get(key).records.length,2);assert.equal(f.ctx.storage.get(key).matches.length,2);
  c.clear();await c.restore({size:1000,text:async()=>JSON.stringify({format:BACKUP_FORMAT,schema:1,accountId:'41',records,matches})});
  assert.equal(c.view().records.length,2);assert.equal(c.view().matches.length,2);
  f.account(42);assert.equal(c.view().records.length,0);f.account(41);assert.equal(c.view().records.length,2);
});

test('unknown side remains only a draft, can resolve at settlement, and never enters saved history',async t=>{
  const f=fixture(t,'appearances'),c=appearances(f.ctx);
  f.ctx.game.getClass('GameContext').GetSeat=()=>({FixedViewId:0,Figure:0});
  const emit=async(type,p={})=>{f.proxy.event(type,{Protocol:p});await flush();};
  for(const [raw,model,figure,expected] of [[148,33,undefined,0],[132,14,1,0],[160,37,1,0],[148,33,3,1]]){
    const group = raw === 160 ? 2 : 3;
    f.mode(raw);f.group(group);await emit('MsgGameDealCharacter',{Type:1,Datas:[1,2]});
    await emit('SmsgGameSetCharacter',{Infos:[{SeatID:0,CharacterID:1}]});await emit('MsgEnterGameStageNtf');
    assert.equal(c.view().records.length,0);assert.ok(c.view().draft);
    await emit('MsgGameOver',{ModeType:raw,GoupID:group,GameModel:model,Players:[{SeatID:0,userId:41,Figure:figure,Result:0,isRobot:false},{SeatID:1,isRobot:false}]});
    assert.equal(c.view().records.length,expected);assert.equal(c.view().matches.length,expected);assert.equal(c.view().draft,null);
  }
  assert.equal(c.view().records[0].figure,3);
});

 test('ranked dedicated candidates and late first-seat event retain own frame and completed match', async t => {
  const f = fixture(t, 'appearances'); f.mode(132);
  let position = 0;
  f.ctx.game.getClass('GameContext').GetSeat = () => ({ FixedViewId: position, Figure: 1 });
  const c = appearances(f.ctx);
  const emit = async (type, data = {}) => { f.proxy.event(type, { Protocol: data }); await flush(); };
  await emit('MsgGameDealCharacterPaiwei', { randomHt: new Map([[0, { Datas: [1, 2] }], [1, { Datas: [3, 4] }]]) });
  await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 1 }] });
  await emit('MsgEnterGameStageNtf');
  assert.equal(c.view().records.length, 0);
  position = 4;
  await emit('GsCFirstPhaseRole', { SeatID: 1 });
  assert.equal(c.view().records.length, 1);
  assert.deepEqual(c.view().records[0].general, [1, 2]);
  assert.equal(c.view().records[0].position, 4);
  await emit('MsgGameOver', { Players: [{ SeatID: 0, Result: 0, userId: 41 }], ModeType: 132, GoupID: 3, GameModel: 14, time: 300 });
  assert.equal(c.view().matches.length, 1);
  assert.equal(c.view().matches[0].result, 0);
 });
 test('ranked side-select type 9 is captured only in eligible ranked mode', async t => {
  const f = fixture(t, 'appearances'); f.mode(132); const c = appearances(f.ctx);
  f.proxy.event('MsgGameDealCharacter', { Protocol: { Type: 9, Datas: [1, 2] } }); await flush();
  f.proxy.event('SmsgGameSetCharacter', { Protocol: { Infos: [{ SeatID: 0, CharacterID: 1 }] } }); await flush();
  assert.equal(c.view().records.length, 1);
 });

for (const spec of [{ raw:132, model:14, figure:0, position:4, type:9 }, { raw:148, model:33, figure:3, position:2 }, { raw:160, model:37, figure:0, position:2 }])
test(`closed GameContext: table evidence collects ${spec.raw}, replacements, result and native position`, async t => {
  const f=fixture(t,'appearances');
  const original=f.ctx.game.getClass;
  f.ctx.game.getClass=name=>name==='GameContext'?undefined:original(name);
  const ui={seat:{SeatID:0,FixedViewId:spec.position,Figure:spec.figure}};
  f.ctx.game.getSelfSeatUI=()=>ui;f.ctx.game.getSeatUIs=()=>[ui];
  const c=appearances(f.ctx), emit=async(type,p)=>{f.proxy.event(type,{Protocol:p});await flush();};
  // Native events can arrive in the same turn before the deferred consumer runs.
  const group = spec.raw === 160 ? 2 : 3;
  f.proxy.event('ClientSitdownRep',{Protocol:{Result:1,TypeID:spec.raw,GroupID:group,IsViewer:false}});
  await emit('MsgGameDealCharacter',{Type:spec.type ?? 1,Datas:[1,2]});
  await emit('MsgGameDealCharacter',{Type:3,Datas:[2,3]});
  await emit('SmsgGameSetCharacter',{Infos:[{SeatID:0,CharacterID:3}]});
  assert.deepEqual(c.view().records[0].general,[1,2,3]);
  await emit('MsgGameOver',{ModeType:spec.raw,GoupID:group,GameModel:spec.model,
    Players:[{SeatID:0,userId:41,Figure:spec.figure,Result:1},{SeatID:1,Result:0}]});
  assert.equal(c.view().matches.length,1);assert.equal(c.view().matches[0].result,1);
  assert.equal(c.view().records[0].position,spec.position);
  assert.equal(c.view().records[0].figure,spec.figure);
});


for (const early of [true, false]) test(`single-rider native table seat and ${early ? 'early' : 'late'} first-role survive unavailable scene seats`, async t => {
  const f = fixture(t, 'appearances');
  const getClass = f.ctx.game.getClass;
  f.ctx.game.getClass = name => name === 'GameContext' ? undefined : getClass(name);
  f.ctx.game.getSnapshot = () => ({ selfSeatId: early ? null : 0 });
  f.ctx.game.getSeatUIs = () => []; f.ctx.game.getSelfSeatUI = () => null;
  const c = appearances(f.ctx);
  const emit = async (type, Protocol) => { f.proxy.event(type, { Protocol }); await flush(); };
  await emit('ClientSitdownRep', { Result: 1, TypeID: 160, GroupID: 2, SeatID: 1, IsViewer: false });
  if (early) await emit('GsCFirstPhaseRole', { SeatID: 0 });
  await emit('MsgGameDealCharacter', { Type: 1, Datas: [1, 2] });
  await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 2 }, { SeatID: 1, CharacterID: 1 }] });
  if (!early) {
    assert.equal(c.view().records.length, 0);
    await emit('GsCFirstPhaseRole', { SeatID: 1 });
  }
  assert.equal(c.view().records.length, 1);
  assert.equal(c.view().records[0].seat, 1);
  assert.equal(c.view().records[0].position, early ? 2 : 1);
  const over = { ModeType: 160, GoupID: 2, GameModel: 37, time: 200,
    Players: [{ SeatID: 0, userId: 99, Result: 1 }, { SeatID: 1, userId: 41, Result: 0 }] };
  await emit('MsgGameOver', over);
  assert.equal(c.view().matches.length, 1);
  assert.equal(c.view().matches[0].result, 0);
  assert.equal(c.view().matches[0].position, early ? 2 : 1);
  assert.deepEqual(c.view().matches[0].general, [1]);
  await emit('MsgGameOver', over); assert.equal(c.view().matches.length, 1);
  // A following game without first-role evidence must not inherit the last one.
  await emit('MsgGameDealCharacter', { Type: 1, Datas: [1, 2] });
  await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 1, CharacterID: 1 }] });
  await emit('MsgGameOver', over);
  assert.equal(c.view().matches.length, 1);
  assert.equal(c.view().records.length, 1);
  // Official matchmaking with a bot at settlement also counts.
  await emit('MsgGameDealCharacter', { Type: 1, Datas: [1, 2] });
  await emit('GsCFirstPhaseRole', { SeatID: 1 });
  await emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 1, CharacterID: 1 }] });
  await emit('MsgGameOver', { ...over, Players: [{ SeatID: 0, Result: 1, isRobot: true }, over.Players[1]] });
  assert.equal(c.view().matches.length, 2); assert.equal(c.view().records.length, 2);
  assert.equal(c.view().matches[1].result, 0);
});

test('百胜只在导出时申请文件权限，拒绝不妨碍查询，迟到的同意不能导出新快照或其他账号', async t => {
  const f = fixture(t, 'baisheng');
  let panel, scene = {}, resolve;
  const decisions = [], files = [];
  f.ctx.game.getScene = () => scene;
  f.ctx.permissions = { request: (...args) => new Promise(done => { decisions.push(args); resolve = done; }) };
  f.ctx.ui = { ...mountPluginUI(f.ctx, () => f.ctx), registerPanel(spec) { panel = spec; } };
  f.ctx.window.URL.createObjectURL = () => 'blob:demo';
  f.ctx.window.URL.revokeObjectURL = () => {};
  f.ctx.window.HTMLAnchorElement.prototype.click = function () { files.push(this.download); };
  activateAchievements(f.ctx);
  const root = f.ctx.document.querySelector('main');
  const dispose = panel.render(root);
  const [refresh, save] = root.querySelectorAll('.bar button');
  const reply = async value => {
    f.proxy.event('ClientDbsGetuserachinfoRep', { requestType: 0, NickName: '甲', Achs: [{ ID: 100, type: 2, detailInfo: value }] });
    await flush();
  };
  await flush(); await reply(17);
  assert.deepEqual(decisions, []);
  for (const denied of [false, null, 'allow']) {
    save.click(); save.click(); resolve(denied); await flush();
    assert.equal(save.disabled, false);
    assert.deepEqual(files, []);
  }
  assert.equal(decisions.length, 3);
  assert.ok(decisions.every(([name, reason]) => name === 'files' && /战功/.test(reason)));
  assert.match(root.querySelector('[role=status]').textContent, /未获导出权限/);
  refresh.click(); await flush();
  assert.equal(f.requests.length, 2);
  await reply(18);
  assert.equal(root.querySelector('[role=status]').hidden, true);
  save.click(); await reply(19); resolve(true); await flush();
  save.click(); scene = {}; resolve(true); await flush();
  save.click(); f.account(42); resolve(true); await flush();
  assert.deepEqual(files, []);
  f.account(41); await reply(20);
  save.click(); resolve(true); await flush();
  assert.deepEqual(files, ['百胜战功-41.json']);
  save.click(); dispose(); resolve(true); await flush();
  assert.equal(files.length, 1);
  delete f.ctx.permissions;
  panel.render(root);
  root.querySelector('.bar button:last-child').click();
  assert.deepEqual(files, ['百胜战功-41.json', '百胜战功-41.json']);
});

test('achievement initializes without a mounted panel and remount does not query again', async t => {
  const f = fixture(t, 'baisheng'); let panel;
  f.ctx.ui = { registerPanel(value) { panel = value; }, icon() { return f.ctx.document.createElement('i'); } };
  Object.assign(f.ctx.ui, mountPluginUI(f.ctx, () => f.ctx));
  activateAchievements(f.ctx);
  const root = f.ctx.document.querySelector('main');
  await flush();
  assert.equal(f.requests.length, 1);
  let dispose = panel.render(root); await flush();
  assert.equal(f.requests.length, 1);
  f.proxy.event('ClientDbsGetuserachinfoRep', { requestType: 0, NickName: '甲', Achs: [{ ID: 100, type: 2, detailInfo: 17 }] });
  await flush(); assert.match(root.textContent, /17 \/ 100/);
  // No local refresh in flight: a different caller's authoritative reply updates immediately.
  f.proxy.event('ClientDbsGetuserachinfoRep', { requestType: 0, NickName: '甲', Achs: [{ ID: 100, type: 2, detailInfo: 29 }] });
  await flush(); assert.match(root.textContent, /29 \/ 100/);
  assert.equal(f.requests.length, 1);
  dispose(); dispose = panel.render(root); await flush();
  assert.equal(f.requests.length, 1); dispose();
});


test('single-rider training remains excluded even when matchmaking bots are accepted', async t => {
  const f=fixture(t,'appearances'), c=appearances(f.ctx); f.mode(160);
  const emit=async(type,p={})=>{f.proxy.event(type,{Protocol:p});await flush();};
  await emit('ClientTrainingRep',{Result:1});
  await emit('MsgGameDealCharacter',{Type:1,Datas:[1,2]});
  await emit('SmsgGameSetCharacter',{Infos:[{SeatID:0,CharacterID:1}]});
  await emit('GsCFirstPhaseRole',{SeatID:0});
  await emit('MsgGameOver',{ModeType:160,GoupID:3,GameModel:37,Players:[{SeatID:0,userId:41,Result:0},{SeatID:1,isRobot:true}]});
  assert.equal(c.view().records.length,0);assert.equal(c.view().matches.length,0);
});


for (const spec of [{group:2,first:1,training:false,count:1}, {group:3,first:0,training:true,count:0}, {group:99,first:0,training:false,count:0}])
test(`missing native mode waits for settlement: group=${spec.group} training=${spec.training}`, async t => {
  const f=fixture(t,'appearances'), original=f.ctx.game.getClass;
  f.ctx.game.getClass=name=>name==='GameContext'?undefined:original(name);
  const c=appearances(f.ctx), emit=async(type,p={})=>{f.proxy.event(type,{Protocol:p});await flush();};
  if(spec.training)await emit('ClientTrainingRep',{Result:1});
  await emit('MsgGameDealCharacter',{Type:1,Datas:[374,393,498,709,437]});
  await emit('MsgGameDealCharacter',{Type:3,Datas:[715]});
  await emit('SmsgGameSetCharacter',{Infos:[{SeatID:0,CharacterID:709}]});
  await emit('GsCFirstPhaseRole',{SeatID:spec.first});
  assert.equal(c.view().records.length,0,'no unverified mode is persisted');
  await emit('MsgGameOver',{ModeType:160,GoupID:spec.group,GameModel:37,time:142,Players:[{SeatID:0,Result:0,isRobot:false},{SeatID:1,Result:1,isRobot:false}]});
  assert.equal(c.view().records.length,spec.count);assert.equal(c.view().matches.length,spec.count);
  if(spec.count){assert.equal(c.view().matches[0].position,2);assert.equal(c.view().matches[0].result,0);assert.deepEqual(c.view().records[0].general,[374,393,498,709,437,715]);}
});


test('observed training then matchmaking sequence saves only the last single-rider win',async t=>{
  const {readFile}=await import('node:fs/promises');
  const rows=JSON.parse(await readFile(new URL('./fixtures/appearance-single-rider-missing-mode.json',import.meta.url),'utf8'));
  const f=fixture(t,'appearances'),original=f.ctx.game.getClass;
  f.ctx.game.getClass=name=>name==='GameContext'?undefined:original(name);
  const c=appearances(f.ctx);
  for(const row of rows){f.proxy.event(row.type,{Protocol:row.packet});await flush();}
  assert.equal(c.view().records.length,1);assert.equal(c.view().matches.length,1);
  assert.deepEqual(c.view().records[0].general,[374,393,498,709,437]);
  assert.deepEqual(c.view().matches[0].general,[709]);
  assert.equal(c.view().matches[0].position,2);assert.equal(c.view().matches[0].result,0);
  assert.equal(c.view().matches[0].duration,142);
});


for(const variant of ['observed','wrong-model','incomplete-roster','duplicate-roster','missing-first'])
test(`ranked real event replay with unavailable native positions: ${variant}`, async t=>{
 const {readFile}=await import('node:fs/promises');
 const rows=JSON.parse(await readFile(new URL('./fixtures/appearance-ranked-missing-mode.json',import.meta.url),'utf8'));
 const f=fixture(t,'appearances'),original=f.ctx.game.getClass;
 f.ctx.game.getClass=name=>name==='GameContext'?undefined:original(name);
 const c=appearances(f.ctx);
 for(const row of rows){
  if(variant==='missing-first'&&row.type==='GsCFirstPhaseRole')continue;
  if(row.type==='SmsgGameSetCharacter'&&row.packet.Infos.length===4){
   if(variant==='incomplete-roster')row.packet.Infos.pop();
   if(variant==='duplicate-roster')row.packet.Infos[3].SeatID=2;
  }
  if(variant==='wrong-model'&&row.type==='MsgGameOver')row.packet.GameModel=37;
  f.proxy.event(row.type,{Protocol:row.packet});await flush();
 }
 const count=variant==='observed'?1:0;
 assert.equal(c.view().records.length,count);assert.equal(c.view().matches.length,count);
 if(count){assert.equal(c.view().matches[0].position,2);assert.equal(c.view().matches[0].result,1);assert.equal(c.view().matches[0].duration,387);assert.deepEqual(c.view().matches[0].general,[543]);assert.equal(c.view().records[0].general.length,12);}
});


test('ranked rematch uses the opening roster instead of the old table and UI seat for candidates, selection and settlement', async t => {
  const f = fixture(t, 'appearances'), c = appearances(f.ctx);
  f.mode(132);
  const emit = (type, Protocol) => f.proxy.event(type, { Protocol });
  const roster = ownSeat => [0, 1, 2, 3].map(SeatID => ({ SeatID, ClientID: SeatID === ownSeat ? 41 : 90 + SeatID }));
  emit('ClientSitdownRep', { Result: 1, TypeID: 132, GroupID: 3, SeatID: 0 });
  emit('GsCModifyUserseatNtf', { IsGameStart: true, Infos: roster(3) });
  emit('MsgGameDealCharacterPaiwei', { randomHt: new Map([[0, { Datas: [2, 4] }], [3, { Datas: [1, 2] }]]) });
  emit('GsCFirstPhaseRole', { SeatID: 0 });
  emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 2 }] });
  await flush();
  assert.equal(c.view().records[0].selected, null);
  emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 3, CharacterID: 1 }] });
  await flush();
  assert.deepEqual(c.view().records[0].selected, [1]);
  emit('MsgGameOver', { ModeType: 132, GoupID: 3, GameModel: 7, time: 141, Players: [
    { SeatID: 1, Result: 1 }, { SeatID: 0, userId: 90, Result: 0 }, { SeatID: 3, userId: 41, Result: 0 }, { SeatID: 2, Result: 1 },
  ] });
  await flush();
  const { records, matches } = c.view();
  assert.equal(records.length, 1);
  assert.deepEqual(records[0].general, [1, 2]);
  assert.deepEqual(records[0].selected, [1]);
  assert.equal(records[0].position, 4);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, records[0].id);
  assert.equal(matches[0].result, 0);
  assert.equal(matches[0].duration, 141);

  // The next game has its own seat map, and a spectator/absent account cannot
  // inherit the previous seat, even if it is still the UI's self seat.
  emit('GsCModifyUserseatNtf', { IsGameStart: true, Infos: roster(-1) });
  emit('MsgGameDealCharacter', { Type: 1, Datas: [2, 3] });
  emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 2 }] });
  await flush();
  assert.equal(c.view().records.length, 1);
  assert.equal(c.view().matches.length, 1);
});

test('appearances: official history requests on login and next opening; deduplicates, isolates account and disposes', async t => {
  const f = fixture(t, 'appearances'), calls = [];
  f.ctx.game.getClass = ((original) => name => name === 'UserInfoManger'
    ? { SendClientGameRecordInfoReq: (...args) => calls.push(args) } : original(name))(f.ctx.game.getClass);
  const ended = Math.floor(Date.now()/1000) + 28800 - 60;
  f.ctx.storage.set('account:41:records-v1', {schema:1,records:[{id:'missed',mode:35,general:[1,2],selected:[1],time:(ended-28800)*1000-310000,figure:3}],matches:[]});
  const c = appearances(f.ctx);
  for (let i=0; i<30 && !calls.length; i++) await flush();
  assert.equal(calls[0][1], 26);
  const row = { label_mode: 14803, figure: 3, game_result: 0, game_time: 300,
    game_over_time: ended, used_general: [1], game_id: '123456789' };
  const reply = (mode, rows) => f.proxy.event('ClientGameRecordInfoRep', { Protocol: { query_uid: 41, id: mode, all_record: rows } });
  reply(35, [null, row]); reply(26, []); reply(44, []); await flush();
  assert.equal(c.view().matches.length, 1);
  assert.equal(c.view().matches[0].figure, 3);
  assert.equal(c.view().historyStatus, '已补收 1 局战绩');
  // Start another query after the request throttle without waiting in real time.
  const originalNow = Date.now; Date.now = () => originalNow() + 11000;
  try {
    f.proxy.event('SmsgGameSetCharacter', { Protocol: { Infos: [{ SeatID: 0, CharacterID: 1 }] } }); await flush();
    assert.ok(c.view().historyLoading);
    reply(35, [row]); reply(26, []); reply(44, []); await flush();
    assert.equal(c.view().matches.length, 1);
    Date.now = () => originalNow() + 22000; c.refreshHistory(); f.account(42);
    reply(35, [{ ...row, game_id: '999' }]); await flush();
    assert.equal(c.view().matches.length, 0);
  } finally { Date.now = originalNow; }
  f.scope.dispose(); assert.equal([...f.handlers.values()].flat().length, 0);
});

test('ranked official history uses the native 排位 tab and repairs a binary-list record after clicking 战绩', async t => {
  const f = fixture(t, 'appearances'), requests = [];
  const manager = { SendClientGameRecordInfoReq() {}, SendGetLastModeHighScore(...args) { requests.push(args); } };
  const getClass = f.ctx.game.getClass;
  f.ctx.game.getClass = name => name === 'UserInfoManger' ? manager : getClass(name);
  const endedAt = Math.floor(Date.now() / 1000) * 1000 - 60000;
  const frame = { id: 'teammate-was-recorded', mode: 26, rawMode: 132, rawGroup: 3, source: 'toolbox',
    seat: 0, position: 1, selected: [102], general: [101, 102, 103], time: endedAt - 150000 };
  const key = 'account:41:records-v1';
  f.ctx.storage.set(key, { schema: 1, records: [frame], matches: [] });
  const c = appearances(f.ctx);
  for (let i = 0; i < 15 && !requests.length; i++) await flush();
  assert.deepEqual(requests, [[41, 100, 1, false]]);
  const recordId = { high: 1, low: 2 };
  const row = { GameId: recordId, Label: 13203, GameTime: 141,
    GameResult: 0, GameOverTime: endedAt / 1000 + 28800, UsedGenerals: [101] };
  const list = (uuid, tab = 1) => f.proxy.event('ClientGameRecordInfoRep',
    { Protocol: { Uuid: uuid, RecordId: 9999, Tab: tab, RecordItems: [row] } });
  const detail = (ownAccount, gameid = recordId) => f.proxy.event('decodeClientGameOverRecordResp', {
    Protocol: { Data: { ProtoObj: { gameid, info: { info: { gamemodel: 7, label_model: 132, section: 3 },
      player_list: [
        { uid: 90, general_id: [102, 0] }, { seatid: 1, uid: 91, general_id: [4] },
        { seatid: 2, uid: 92, general_id: [5] }, { seatid: 3, uid: ownAccount, general_id: [101, 0] },
      ] } } } },
  });
  list(42); detail(41); await flush();
  assert.equal(c.view().matches.length, 0, 'another account’s list is ignored');
  list(41); detail(42); detail(41, '42'); await flush();
  assert.deepEqual(c.view().records, [frame], 'the list, another player or another game ID alone cannot overwrite a frame');
  detail(41); await flush();
  const saved = f.ctx.storage.get(key);
  assert.deepEqual(saved.records, [{ ...frame, seat: 3, position: 4, selected: [101] }]);
  assert.equal(saved.matches[0].id, frame.id);
  assert.equal(saved.matches[0].result, 0);
  assert.equal(saved.matches[0].duration, 141);
  assert.equal(c.view().historyStatus, '已补收 1 局战绩');
  list(41, 0); detail(41); await flush();
  assert.equal(c.view().matches.length, 1, 'opening the same official record cannot duplicate it');
});

test('appearances: capture notices are separate from save failures and idle proxy changes do not count gaps', async t => {
 t.mock.timers.enable({ apis: ['setInterval'] });
 const f=fixture(t,'appearances');
 const c=appearances(f.ctx); await flush();
 const proxy=f.ctx.game.getServerProxy();
 f.ctx.game.getServerProxy=()=>({...proxy});
 t.mock.timers.tick(500); await flush(); assert.equal(c.view().gaps,0); assert.equal(c.view().error,'');
 // Rebind to a stable native proxy, then provoke a malformed candidate packet.
 f.ctx.game.getServerProxy=()=>proxy; t.mock.timers.tick(500);
 f.proxy.event('MsgGameDealCharacter',{Protocol:{Type:1,Datas:[1,2]}}); await flush();
 f.proxy.event('MsgGameDealCharacter',{Protocol:{Type:3,Datas:Array(257).fill(2)}}); await flush();
 assert.equal(c.view().gaps,1); assert.match(c.view().captureNotice,/采集中断/);
 assert.match(c.view().captureDetail,/MsgGameDealCharacter/);
 assert.equal(c.view().error,''); assert.equal(c.view().canRetrySave,false);
 c.dismissCaptureNotice(); assert.equal(c.view().captureNotice,'');
 assert.equal(c.view().gaps,1);
});
