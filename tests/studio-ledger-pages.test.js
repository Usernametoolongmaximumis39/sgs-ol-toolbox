import assert from 'node:assert/strict';
import test from 'node:test';
import { ResourceScope } from '../src/core/resources.js';
import { createInfoSources } from '../src/core/info-sources.js';
import { createInformation } from '../src/ui/studio/information.js';

function fixture(t) {
  const scope = new ResourceScope(), sources = createInfoSources();
  t.after(() => scope.dispose());
  const events = [], reads = [], timers = [];
  const state = {owner:'88001', scenes:0, loads:0};
  scope.timeout = (fn, delay) => timers.push({fn,delay});
  const changed = sources.register('ledger', {
    read(hint) {
      reads.push([state.owner, hint]);
      return {status:'ok', expense:state.owner === '88001' ? 33 : 27};
    },
  }, scope);
  const info = createInformation({
    settings:{get() {state.loads++;}},
    owner:() => state.owner, scope, infoSources:sources, shell:{},
    game:{getScene() {state.scenes++;return {SceneName:'GameScene',ModeID:35};}},
    sceneWatch:{watch:() => () => {}}, journal:{subscribe:() => () => {}},
  });
  info.subscribe((key,reason) => events.push([key,reason,info.layouts.status().account]));
  return {scope, state, info, reads, events, timers, changed};
}

test('收支通知先清除前一账号的视图，已排队刷新随后交给新账号且同号不重查布局', t => {
  const {state,info,events,timers,changed} = fixture(t);
  const scenes = state.scenes, loads = state.loads;
  for (let i = 0; i < 60; i++) changed();
  assert.equal(state.scenes, scenes);
  assert.equal(state.loads, loads);
  assert.deepEqual(events, []);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].delay, 100);
  state.owner = '88002';
  assert.deepEqual(info.read('ledger'), {status:'unknown'});
  changed();
  assert.deepEqual(events, [[null,'account','88002']]);
  assert.equal(timers.length, 1);
  assert.equal(info.read('ledger').expense, 27);
  for (let i = 0; i < 60; i++) changed();
  assert.equal(state.scenes, scenes + 1);
  assert.equal(state.loads, loads + 1);
  timers.shift().fn();
  assert.deepEqual(events.at(-1), ['ledger','data','88002']);
  state.owner = '88001';
  changed();
  assert.deepEqual(events.at(-1), [null,'account','88001']);
  timers.shift().fn();
  assert.deepEqual(events.at(-1), ['ledger','data','88001']);
  assert.equal(info.read('ledger').expense, 33);
});

test('仅当前账号的主动刷新传入读取提示，静态读数、旧页与退出均不触发', t => {
  const {scope,state,info,reads,changed} = fixture(t);
  info.read('ledger');
  info.refreshLedger('88002');
  info.refreshLedger('88001');
  assert.deepEqual(reads, [['88001',undefined],['88001','refresh']]);
  state.owner = '88002';
  info.refreshLedger('88001');
  info.refreshLedger('88002');
  assert.equal(reads.length, 2);
  changed();
  info.refreshLedger('88002');
  assert.deepEqual(reads.at(-1), ['88002','refresh']);
  state.owner = '';
  changed();
  info.refreshLedger('');
  info.refreshLedger('88002');
  scope.dispose();
  state.owner = '88001';
  info.refreshLedger('88001');
  assert.equal(reads.length, 3);
});
