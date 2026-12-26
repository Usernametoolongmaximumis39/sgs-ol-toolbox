import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { createPluginNative } from '../src/core/plugin-native.js';
import { connectNativeReplay } from '../src/plugins/poker-lobby/replay/native-entry.js';
import { createPokerAdvisor } from '../src/plugins/poker-lobby/live/model-advisor.js';
import { cloudCall } from '../src/plugins/poker-lobby/live/cloud-records.js';
import { copyPokerText } from '../src/plugins/poker-lobby/copy.js';
import { createPlayerReports } from '../src/plugins/player-info/reports.js';
import { pokerFixture } from './fixtures/poker-replay.js';
import { reportFixturePlayers } from './fixtures/report-replay.js';

function setup(t) {
  const state = { id: 41, scene: {}, granted: false };
  const calls = [], prompts = [];
  const ctx = {
    scope: new ResourceScope(), native: { account: () => ({ id: state.id }) },
    game: { getScene: () => state.scene, getSelf: () => ({ ClientId: state.id }) },
    window: { fetch: async url => { calls.push(url); return Response.json({}); } },
    permissions: {
      has: () => state.granted,
      request(name, reason) {
        assert.ok(reason.length > 0 && reason.length <= 160);
        prompts.push(name);
        return new Promise(resolve => {
          state.answer = allow => { state.granted = allow; resolve(allow); };
        });
      },
    },
  };
  t.after(() => ctx.scope.dispose());
  return { ctx, state, calls, prompts };
}

const tick = () => new Promise(resolve => setImmediate(resolve));

test('copying a poker command or match log waits for clipboard access and keeps its owner and value', async t => {
  const { ctx, state, calls, prompts } = setup(t);
  ctx.window.navigator = { clipboard: { writeText: async text => calls.push(text) } };
  let text = '绑定指令';
  const copy = copyPokerText(ctx, ctx.scope, () => text, '复制绑定指令', '成功', '失败');
  let done = copy();
  await copy();
  assert.deepEqual(prompts, ['clipboard']);
  state.answer(false);
  await done;
  done = copy();
  text = '匹配日志';
  state.answer(true);
  await done;
  assert.deepEqual(calls, []);
  await copy();
  assert.deepEqual(calls, ['匹配日志']);
  state.granted = false;
  done = copy();
  state.id++;
  state.answer(true);
  await done;
  assert.deepEqual(calls, ['匹配日志']);
});

test('the local recording hook never inspects a denied file and ignores superseded choices', async t => {
  const { ctx, state, calls, prompts } = setup(t);
  const { window } = new JSDOM('<input id="inputFile" type="file" accept=".sgs">');
  t.after(() => window.close());
  ctx.window = window;
  ctx.document = window.document;
  let inspected = false;
  const probe = { get [Symbol.toStringTag]() { inspected = true; return 'Unknown'; } };
  window.PlayLocalRecord = () => calls.push('stock');
  connectNativeReplay(ctx, (read, name) => calls.push(name));
  window.PlayLocalRecord(probe, 'denied.sip');
  assert.deepEqual(prompts, ['files']);
  state.answer(false);
  await tick();
  assert.equal(inspected, false);
  assert.deepEqual(calls, []);
  window.PlayLocalRecord(pokerFixture(), 'stale.sip');
  window.PlayLocalRecord(null, 'other.dat');
  state.answer(true);
  await tick();
  assert.deepEqual(calls, ['stock']);
  state.granted = false;
  window.PlayLocalRecord(pokerFixture(), 'approved.sip');
  state.answer(true);
  await tick();
  assert.deepEqual(calls, ['stock', 'approved.sip']);
});

test('cloud login requires upload authorization and every call checks for revocation', async t => {
  for (const scenario of ['deny', 'panel', 'account', 'stop', 'allow']) {
    const { ctx, state, calls, prompts } = setup(t);
    const advisor = createPokerAdvisor(ctx), panel = new ResourceScope();
    assert.deepEqual(prompts, []);
    const task = advisor.enable(true, panel);
    assert.deepEqual(prompts, ['upload']);
    assert.deepEqual(calls, []);
    if (scenario === 'panel') panel.dispose();
    if (scenario === 'account') state.id++;
    if (scenario === 'stop') await advisor.enable(false);
    state.answer(scenario !== 'deny');
    await task;
    if (scenario === 'allow') {
      assert.equal(calls.length, 1);
      assert.match(calls[0], /\/login$/);
      state.granted = false;
      await assert.rejects(cloudCall(ctx, null, 'login', [], ctx.scope.signal), /上传权限/);
      assert.equal(calls.length, 1);
    } else {
      assert.deepEqual(calls, []);
      assert.equal(advisor.view().enabled, false);
    }
    panel.dispose();
  }
});

function table(t, shanhe = false) {
  const f = setup(t), { ctx, state, calls } = f;
  const listeners = new Map();
  const seats = reportFixturePlayers().map(p => ({ Seat: { Index: p.seat, Figure: p.figure,
    PlayerInfo: { ClientId: Number(p.userCode), OfficerLevel: p.officerLevel } } }));
  if (shanhe) {
    state.scene.SceneName = 'RogueLikeGameScene';
    seats.forEach(({ Seat }, i) => { Seat.Index = [0, 5, 2][i]; Seat.Figure = [1, 4, 3][i]; });
    seats[2].Seat.PlayerInfo.ClientId = 4000000043;
  }
  const mode = shanhe ? 164 : 148;
  const proxy = { on(type, owner, fn) { listeners.set(type, fn); }, off(type) { listeners.delete(type); } };
  const classes = { GameContext: { GetModeType: () => mode, GetGroupID: () => 3 } };
  Object.assign(ctx.game, { getServerProxy: () => proxy, getSeatUIs: () => seats, getClass: key => classes[key] });
  Object.assign(ctx.window, { location: { hostname: 'web.sanguosha.com' }, crypto: globalThis.crypto,
    async fetch(url) {
      calls.push(url);
      return Response.json(shanhe ? { ok: true, status: 'received', level: 'none' }
        : { ok: true, status: 'pending', token: 'c'.repeat(64) });
    } });
  ctx.native = createPluginNative(ctx);
  const reports = createPlayerReports(ctx);
  const update = warnings => reports.update({ inGame: true, modeId: mode }, warnings);
  const report = update(false)?.report ?? reports.forSeat({ ui: seats[1] });
  return { ...f, report, update, reports };
}

test('ordinary and Shanhe reports do not upload on denial, a closed card or a changed table', async t => {
  for (const shanhe of [false, true]) {
    for (const scenario of ['deny', 'closed', 'scene', 'allow']) {
      const { report, state, calls, prompts } = table(t, shanhe);
      assert.deepEqual(prompts, []);
      const task = report.submit(['挂机'], () => scenario !== 'closed');
      assert.deepEqual(prompts, ['upload']);
      assert.deepEqual(calls, []);
      if (scenario === 'scene') state.scene = {};
      state.answer(scenario !== 'deny');
      if (scenario === 'allow') {
        assert.match(await task, /已提交|已登记/);
        assert.deepEqual(calls, ['https://report.3gs.xyz/api/reports']);
      } else {
        await assert.rejects(task, /未允许|变化/);
        assert.deepEqual(calls, []);
        assert.equal(report.status, '');
      }
    }
  }
});

test('background warning lookups recheck their scope and do not keep asking after dismissal', async t => {
  const { update, reports, state, calls, prompts } = table(t, true);
  const wait = () => new Promise(resolve => setTimeout(resolve, 5));
  update(true);
  for (let i = 0; !prompts.length && i < 50; i++) await wait();
  assert.deepEqual(prompts, ['upload']);
  reports.update(null);
  state.answer(false);
  await tick();
  state.scene = { SceneName: 'RogueLikeGameScene' };
  update(true);
  await wait();
  assert.deepEqual(prompts, ['upload']);
  assert.deepEqual(calls, []);
});
