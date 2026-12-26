import assert from 'node:assert/strict';
import test from 'node:test';
import { ResourceScope } from '../src/core/resources.js';
import { createGaiZhu } from '../src/plugins/gaizhu/runtime.js';
import { RoomSettingsWindow, attachRoomSettings } from './fixtures/gaizhu-room.js';

function fixture(t, training = false) {
  const scope = new ResourceScope(), calls = [], prompts = [];
  t.after(() => scope.dispose());
  const proxy = { ConnId: 1 }, state = { id: '41', time: 1000, granted: false };
  const room = { name: 'TableScene', startUI: {}, seatListView: { seatList: [] } };
  attachRoomSettings(room);
  const slots = [];
  room.dianjiangView = {
    manger: {
      clearFigureState() { calls.push('clear'); slots.fill(0); },
      updateAllFigureState(id) { slots[this.figureId] = id; },
      getfigureState: i => slots[i] || 0,
      canDianJiang: () => true,
    },
    onOpenDJClick() { calls.push('submit'); },
  };
  const shop = { name: 'RogueLike1v1GameShopWindow', ShopView: { ShowItemList: [
    { Id: 2009, hufuNum: 1, Requestbuy() { calls.push('buy'); } },
  ] } };
  state.scene = training ? { name: 'GameScene', _children: [shop] } : room;
  const classes = training ? { GameContext: { GetModeVO: () => ({ ModeID: 160, Section: 3 }) } }
    : { CreateTableWindow: RoomSettingsWindow };
  const ctx = {
    scope, now: () => state.time, window: { Laya: { stage: {} } },
    settings: { set() {}, get: (_, fallback) => fallback },
    native: {
      account: () => ({ id: state.id, nickname: '演练' }),
      achievements: { subscribe() {}, query() { return null; } }, observe() {}, manager() {},
    },
    game: { getScene: () => state.scene, getServerProxy: () => proxy, getClass: name => classes[name],
      getConfigData: key => key === 'character' ? { GameCharacters: { character: [{ id: 1, name: '黄盖' }] } } : null },
    permissions: {
      has: name => name === 'spend' && state.granted,
      request: (name, reason) => {
        prompts.push({ name, reason });
        return new Promise(resolve => { state.answer = allow => { state.granted = allow; resolve(allow); }; });
      },
    },
  };
  return { state, proxy, room, scope, prompts, calls, controller: createGaiZhu(ctx) };
}

test('Gaizhu checks spend only when starting a role that may point or buy', async t => {
  for (const [role, autoMode, pick, ask] of [
    ['host', 'identity', 'off', true], ['auto', 'nation', 'on', false], ['auto', 'training', 'off', true],
    ['rebel', 'identity', 'off', false], ['auto', 'identity', 'off', false],
    ['rebel', 'identity', 'on', true], ['auto', 'identity', 'officer', true],
  ]) {
    const f = fixture(t, autoMode === 'training');
    f.controller.setOptions({ pick, autoMode });
    assert.deepEqual(f.prompts, []);
    const start = f.controller.setOptions({ role });
    assert.deepEqual(f.prompts.map(p => p.name), ask ? ['spend'] : []);
    if (!ask) continue;
    assert.match(f.prompts[0].reason, autoMode === 'training' ? /局内货币/ : /点将卡/);
    f.controller.tick();
    assert.equal(f.controller.snapshot().role, 'off');
    f.state.answer(false);
    await start;
    assert.equal(f.controller.snapshot().role, 'off');
    assert.deepEqual(f.calls, []);
    assert.match(f.controller.snapshot().status, /未获消费与道具权限/);
  }
});

test('Gaizhu discards late approvals after role, panel, room, owner or connection changes', async t => {
  for (const action of ['stop', 'config', 'close', 'room', 'scene', 'account', 'connection', 'dispose', 'approve']) {
    const f = fixture(t);
    let mounted = true;
    const start = f.controller.setOptions({ role: 'host' }, () => mounted);
    f.controller.setOptions({ role: 'host' });
    assert.equal(f.prompts.length, 1);
    assert.deepEqual(f.calls, []);
    if (action === 'stop') f.controller.setOptions({ role: 'off' });
    if (action === 'config') f.controller.setOptions({ wait: true });
    if (action === 'close') mounted = false;
    if (action === 'room') f.room.startUI.rc.TableSetting.TableID++;
    if (action === 'scene') f.state.scene = { ...f.room };
    if (action === 'account') f.state.id = '42';
    if (action === 'connection') f.proxy.ConnId++;
    if (action === 'dispose') f.scope.dispose();
    f.state.answer(true);
    await start;
    assert.deepEqual(f.calls, action === 'approve' ? ['clear', 'submit'] : [], action);
  }
});

test('an already authorized training run still checks access at the native purchase', t => {
  for (const revoked of [false, true]) {
    const f = fixture(t, true);
    f.state.granted = true;
    f.controller.setOptions({ role: 'auto', autoMode: 'training' });
    assert.equal(f.controller.snapshot().training, true);
    assert.deepEqual(f.prompts, []);
    f.state.granted = !revoked;
    f.state.time += 1200;
    f.controller.tick();
    assert.deepEqual(f.calls, revoked ? [] : ['buy']);
    if (revoked) assert.equal(f.controller.snapshot().role, 'off');
  }
});
