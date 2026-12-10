import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createBackgroundPreference } from '../src/plugins/shanhetu/background.js';

const afterDispatch = () => Promise.resolve();

function fixture(t, { saved = true } = {}) {
  const dispatcher = {
    events: new Map(),
    on(event, caller, method) { this.events.set(event, [...(this.events.get(event) ?? []), { caller, method }]); },
    off(event, caller, method) {
      this.events.set(event, this.events.get(event).filter(row => row.caller !== caller || row.method !== method));
    },
    emit(event, ...args) {
      for (const row of this.events.get(event) ?? []) row.method.apply(row.caller, args);
    },
  };
  const scope = new ResourceScope(), calls = [];
  const battle = {
    SceneName: 'RogueLikeGameScene', image: 'chapter', nativeSelections: 0,
    OnNormalWallPaperChange() {
      this.nativeSelections++;
      dispatcher.emit('BACKGROUND_USEDID_GOT', 'saved', '');
    },
  };
  dispatcher.on('SELECT_WALLPAPER', battle, battle.OnNormalWallPaperChange);
  dispatcher.on('BACKGROUND_USEDID_GOT', battle, function (id) { this.image = id; });
  const state = { scene: battle, dispatcher, account: 1, result: true };
  const backgrounds = {
    current: saved ? { owner: 'backgrounds' } : null,
    restoreBattleSelection(scene) {
      calls.push(scene.image);
      if (state.error) throw state.error;
      if (state.result === true) scene.image = 'custom';
      state.onRestore?.();
      return state.result;
    },
  };
  const adapter = createBackgroundPreference({
    scope, backgrounds,
    game: { getScene: () => state.scene, getSelf: () => ({ ClientId: state.account }), getDispatcher: () => state.dispatcher },
  });
  t.after(() => scope.dispose());
  return { adapter, scope, dispatcher, state, battle, backgrounds, calls };
}

test('with no toolbox selection the game owns both the entry and later wallpaper restore', async t => {
  const f = fixture(t, { saved: false });
  await afterDispatch();
  assert.deepEqual(f.calls, []);
  assert.equal(f.battle.image, 'chapter');
  assert.equal(f.battle.nativeSelections, 0);
  f.dispatcher.emit('SELECT_WALLPAPER');
  f.dispatcher.emit('BACKGROUND_LOAD_COMPLETE');
  await afterDispatch();
  assert.equal(f.battle.image, 'saved');
  assert.equal(f.battle.nativeSelections, 1);
  assert.deepEqual(f.calls, []);
});

test('an existing toolbox selection applies once after the native listeners finish', async t => {
  const f = fixture(t);
  f.dispatcher.emit('SELECT_WALLPAPER');
  f.dispatcher.on('UPDATE_ROGUE_INFO', f, () => { f.battle.image = 'chapter from later listener'; });
  f.dispatcher.emit('UPDATE_ROGUE_INFO', { fight_id: 1 });
  f.dispatcher.emit('BACKGROUND_LOAD_COMPLETE');
  assert.equal(f.battle.image, 'chapter from later listener');
  f.state.onRestore = () => f.dispatcher.emit('BACKGROUND_LOAD_COMPLETE');
  await afterDispatch();
  await afterDispatch();
  assert.deepEqual(f.calls, ['chapter from later listener']);
  assert.equal(f.battle.image, 'custom');
  assert.equal(f.battle.nativeSelections, 1);
});

test('a late wallpaper load and a new fight reapply custom art without replaying the native choice', async t => {
  const f = fixture(t);
  await afterDispatch();
  f.dispatcher.emit('BACKGROUND_USEDID_GOT', 24);
  f.dispatcher.emit('UPDATE_ROGUE_INFO', { round_id: 16, fight_id: 1 });
  await afterDispatch();
  f.dispatcher.emit('UPDATE_ROGUE_INFO', { round_id: 16, fight_id: 1 });
  await afterDispatch();
  assert.deepEqual(f.calls, ['chapter', 24]);
  f.battle.image = 'late chapter texture';
  f.dispatcher.emit('BACKGROUND_LOAD_COMPLETE');
  await afterDispatch();
  f.dispatcher.emit('UPDATE_ROGUE_INFO', { round_id: 17, fight_id: 1 });
  await afterDispatch();
  assert.deepEqual(f.calls, ['chapter', 24, 'late chapter texture', 'custom']);
  assert.equal(f.battle.nativeSelections, 0);
});

test('weather takes priority and clearing a choice cancels a queued apply', async t => {
  const f = fixture(t);
  f.battle.currentWeatherWallPaper = 9;
  await afterDispatch();
  f.dispatcher.emit('BACKGROUND_LOAD_COMPLETE');
  await afterDispatch();
  assert.deepEqual(f.calls, []);
  f.battle.currentWeatherWallPaper = 0;
  f.adapter.refresh();
  await afterDispatch();
  assert.deepEqual(f.calls, ['chapter']);
  f.dispatcher.emit('SELECT_WALLPAPER');
  f.backgrounds.current = null;
  await afterDispatch();
  assert.deepEqual(f.calls, ['chapter']);
  assert.equal(f.battle.image, 'saved');
});

test('scene, account, dispatcher and unload invalidate the queued work', async t => {
  const f = fixture(t);
  f.state.account++;
  await afterDispatch();
  f.adapter.refresh();
  f.state.dispatcher = null;
  await afterDispatch();
  f.adapter.refresh();
  f.state.dispatcher = f.dispatcher;
  f.adapter.refresh();
  f.state.scene = { SceneName: 'HallScene' };
  await afterDispatch();
  f.adapter.refresh();
  f.state.scene = f.battle;
  f.adapter.refresh();
  f.scope.dispose();
  await afterDispatch();
  assert.deepEqual(f.calls, []);
  assert.equal(f.dispatcher.events.get('UPDATE_ROGUE_INFO').length, 0);
});

test('provider startup retries and a failed custom apply leaves the native wallpaper alone', async t => {
  const f = fixture(t);
  f.state.result = 'starting';
  await afterDispatch();
  f.state.result = false;
  f.adapter.refresh();
  await afterDispatch();
  assert.deepEqual(f.calls, ['chapter', 'chapter']);
  assert.equal(f.battle.nativeSelections, 0);
  f.state.error = new Error('custom renderer unavailable');
  f.dispatcher.emit('BACKGROUND_LOAD_COMPLETE');
  await afterDispatch();
  assert.match(f.adapter.error, /custom renderer unavailable/);
  assert.equal(f.battle.image, 'chapter');
  f.state.error = null;
  f.state.result = true;
  f.dispatcher.emit('UPDATE_ROGUE_INFO', { fight_id: 1 });
  await afterDispatch();
  assert.equal(f.adapter.error, '');
  assert.equal(f.battle.image, 'custom');
});
