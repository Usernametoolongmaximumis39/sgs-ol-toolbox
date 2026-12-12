import assert from 'node:assert/strict';
import test from 'node:test';
import { installBattleSettlement } from '../src/core/battle-settlement.js';
import { ResourceScope } from '../src/core/resources.js';

function parallelEffects(t, { replay = false, shanhe = false } = {}) {
  const scope = new ResourceScope(), shown = [], queued = [];
  t.after(() => scope.dispose());
  let scene, change, refresh;
  const listeners = new Map();
  const manager = {
    on(type, owner, handler) { assert.equal(type, 'GAME_OVER_EVENT'); listeners.set(owner, handler); },
    off(type, owner, handler) { if (listeners.get(owner) === handler) listeners.delete(owner); },
  };
  class Battle {
    SceneName = shanhe ? 'RogueLikeGameScene' : 'GameScene';
    gameManager = manager;
    gameOverHandler(result) {
      this.isNormalOver = true;
      if (this.killEffect.IsPlaying()) this.killEffect.AddPlayEndEvent(() => this.gameOverHandler(result));
      else this.showGameResultWindow(result);
    }
    showGameResultWindow(result) { shown.push(result); }
    ReInit() { manager.GameOverData = null; }
  }
  scene = new Battle();
  const game = {
    getClass: name => name === 'RogueLikeGameScene' && shanhe ? Battle : null,
    getScene: () => scene, isReplay: () => replay, isInGame: () => true,
    onSceneChange(fn) { change = fn; return () => { change = undefined; }; },
  };
  installBattleSettlement(game, scope, { watch(fn) { refresh = fn; return () => {}; } });

  // The client can create the effect manager on the final hit, between polls.
  const effect = scene.killEffect = {
    parent: scene, killEffectDict: { count: 0 }, playQueue: [],
    IsPlaying() { return this.killEffectDict.count > 0 || this.playQueue.length > 0; },
    AddPlayEndEvent(fn) { this.playEndEvent ||= fn; },
    OnPlayEndEvent() {
      if (this.playQueue.length) { queued.push(this.playQueue.shift()); this.killEffectDict.count++; return; }
      // A new callback cannot enter this slot until the current callback returns.
      this.playEndEvent?.();
      this.playEndEvent = null;
    },
    finish() { this.killEffectDict.count--; this.OnPlayEndEvent(); },
    destroy() { this.killEffectDict.count = 0; this.OnPlayEndEvent(); this.parent = null; },
  };
  const original = effect.OnPlayEndEvent, destroy = effect.destroy;
  function over(count = 2) {
    effect.killEffectDict.count = count;
    const result = manager.GameOverData = {};
    scene.gameOverHandler(result);
    for (const listener of listeners.values()) listener(result);
    return result;
  }
  return { effect, original, destroy, scope, scene, shown, queued, listeners, over, refresh,
    unmount() { scene = null; change?.(scene); },
    leave() { scene = { SceneName: 'HallScene' }; change?.(scene); } };
}

test('simultaneous last-hit animations retain exactly one native result until the last one ends', t => {
  const f = parallelEffects(t), result = f.over();
  const pending = f.effect.playEndEvent;
  f.effect.finish();
  assert.deepEqual(f.shown, []);
  assert.equal(f.effect.playEndEvent, pending);
  f.effect.finish();
  assert.deepEqual(f.shown, [result]);
  assert.equal(f.effect.OnPlayEndEvent, f.original);
  assert.equal(f.effect.destroy, f.destroy);
});

test('a single effect, queued effects, ordinary callbacks and replay retain native behavior', t => {
  const f = parallelEffects(t);
  let ordinary = 0;
  f.effect.AddPlayEndEvent(() => ordinary++);
  f.effect.killEffectDict.count = 2;
  f.refresh();
  f.effect.finish();
  assert.equal(ordinary, 1);
  const first = f.over(1);
  f.effect.finish();
  assert.deepEqual(f.shown, [first]);
  f.effect.playQueue.push('next');
  const next = f.over(1);
  f.effect.finish();
  assert.deepEqual(f.queued, ['next']);
  assert.deepEqual(f.shown, [first]);
  f.effect.finish();
  assert.deepEqual(f.shown, [first, next]);
  const r = parallelEffects(t, { replay: true });
  r.over();
  r.refresh();
  assert.equal(r.effect.OnPlayEndEvent, r.original);
});

test('a deferred result cannot resume over another scene, a destroyed effect or a new Shanhe fight', t => {
  for (const reason of ['scene', 'destroy', 'shanhe']) {
    const f = parallelEffects(t, { shanhe: reason === 'shanhe' });
    f.over();
    f.effect.finish();
    if (reason === 'scene') { f.leave(); assert.equal(f.listeners.size, 0); }
    if (reason === 'destroy') f.effect.destroy();
    if (reason === 'shanhe') { f.scene.ReInit(); f.refresh(); }
    assert.equal(f.effect.OnPlayEndEvent, f.original);
    assert.equal(f.effect.destroy, f.destroy);
    if (reason !== 'destroy') f.effect.finish();
    assert.deepEqual(f.shown, []);
  }
});

test('a poll can recover an already pending result and disposal leaves the active callback native', t => {
  const f = parallelEffects(t);
  f.effect.killEffectDict.count = 2;
  const result = f.scene.gameManager.GameOverData = {};
  f.scene.gameOverHandler(result);
  f.refresh();
  f.effect.finish();
  f.scope.dispose();
  assert.equal(f.effect.OnPlayEndEvent, f.original);
  assert.equal(f.listeners.size, 0);
  f.effect.finish();
  assert.deepEqual(f.shown, [result]);
});

test('an empty scene layer between frames neither loses the result nor revives it in the lobby', t => {
  const same = parallelEffects(t), result = same.over();
  same.unmount();
  same.effect.finish();
  same.effect.finish();
  assert.deepEqual(same.shown, [result]);
  const switched = parallelEffects(t);
  switched.over();
  switched.effect.finish();
  switched.unmount();
  switched.leave();
  switched.effect.finish();
  assert.deepEqual(switched.shown, []);
});

test('replacement callbacks remain owned by the client and a reused scene can settle again', t => {
  const f = parallelEffects(t);
  f.over();
  f.effect.finish();
  let calls = 0;
  f.effect.playEndEvent = () => calls++;
  f.effect.finish();
  assert.equal(calls, 1);
  assert.deepEqual(f.shown, []);
  const next = f.over(3);
  f.effect.finish();
  f.refresh();
  f.effect.finish();
  assert.deepEqual(f.shown, []);
  f.effect.finish();
  assert.equal(f.shown.length, 1);
  assert.equal(f.shown[0], next);
});

function setup(t) {
  class MvpWindow {
    parent = {};
    gameResult = { MvpResult: {} };
    hasClickClose = false;
    animationRestarts = 0;
    results = [];
    closes = 0;
    modalBg = {};
    mount(result, finishDuringOpen = false) {
      this.parent = {};
      this.modalBg.parent = this.parent;
      this.gameResult = result;
      if (finishDuringOpen) this.laterClose();
    }

    enterWindow(...args) { this.mount(...args); }

    Close() {
      this.closes++;
      this.gameResult = this.parent = this.modalBg.parent = null;
    }

    onModalClick() {
      if (this.hasClickClose) return this.laterClose();
      this.animationRestarts++;
    }

    laterClose() {
      this.results.push(this.gameResult);
      this.gameResult = null;
    }
  }

  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  let now = 0;
  const battle = { battle: true }, lobby = { battle: false };
  let scene = battle, refresh;
  const game = { getClass: name => name === 'GameMvpWindow' ? MvpWindow : null,
    getScene: () => scene, isInGame: () => scene?.battle === true, isReplay: current => current?.replay === true };
  const sceneWatch = { watch: callback => { refresh = callback; return () => {}; } };
  installBattleSettlement(game, scope, sceneWatch, { autoCloseMvp: true, now: () => now });
  return { popup: new MvpWindow(), scope, setTime: ms => { now = ms; }, battle, lobby,
    setScene: next => { scene = next; }, refresh: () => refresh() };
}

test('MVP clicks exit through native settlement even when the shortened tween never completes', async t => {
  const { popup, setTime } = setup(t);
  const result = popup.gameResult;
  popup.onModalClick();
  popup.onModalClick(); // The same click reaches a second Laya listener.
  assert.equal(popup.animationRestarts, 1);
  assert.deepEqual(popup.results, []);

  await Promise.resolve();
  setTime(600);
  popup.onModalClick();
  assert.equal(popup.animationRestarts, 1);
  assert.deepEqual(popup.results, []);

  await Promise.resolve();
  setTime(1100);
  assert.deepEqual(popup.results, []); // Time alone never advances the result.
  popup.onModalClick();
  popup.onModalClick();
  assert.deepEqual(popup.results, [result]);

  await Promise.resolve();
  popup.gameResult = { MvpResult: {} };
  popup.onModalClick();
  assert.equal(popup.animationRestarts, 2);
  assert.deepEqual(popup.results, [result]);
});

test('MVP clicks retain the native immediate close and release on core disposal', async t => {
  const { popup, scope } = setup(t);
  const savedClick = popup.onModalClick;
  const result = popup.gameResult;
  popup.hasClickClose = true;
  popup.onModalClick();
  popup.onModalClick();
  assert.deepEqual(popup.results, [result]);

  await Promise.resolve();
  popup.gameResult = { MvpResult: {} };
  popup.hasClickClose = false;
  popup.onModalClick();
  scope.dispose();
  savedClick.call(popup);
  assert.equal(popup.animationRestarts, 2);
});

test('leaving the battle removes its residual MVP and modal from the next scene', async t => {
  const { popup, setScene, lobby, refresh } = setup(t);
  const result = { MvpResult: {} };
  popup.enterWindow(result);
  setScene(null);
  refresh();
  await Promise.resolve();
  assert.equal(popup.gameResult, result);
  assert.ok(popup.modalBg.parent);

  setScene(lobby);
  refresh();
  popup.laterClose(); // A resource callback saved before the window closed.
  assert.equal(popup.closes, 1);
  assert.equal(popup.modalBg.parent, null);
  assert.deepEqual(popup.results, []);
});

test('native completion arriving before the next poll closes the departed battle window', t => {
  const { popup, setScene, lobby } = setup(t);
  popup.enterWindow({ MvpResult: {} });
  setScene(lobby);
  popup.hasClickClose = true;
  popup.onModalClick();
  assert.equal(popup.closes, 1);
  assert.deepEqual(popup.results, []);
});

test('a late MVP opening in the lobby finishes native setup before dismissal', async t => {
  const { popup, setScene, lobby, battle } = setup(t);
  setScene(lobby);
  popup.enterWindow({ MvpResult: {} }, true);
  assert.ok(popup.modalBg.parent);
  assert.deepEqual(popup.results, []);
  await Promise.resolve();
  assert.equal(popup.modalBg.parent, null);

  setScene(battle);
  const next = { MvpResult: {} };
  popup.enterWindow(next, true);
  assert.deepEqual(popup.results, [next]);
  assert.equal(popup.closes, 1);
});

test('an active battle and replay retain native MVP settlement', async t => {
  const { popup, setScene, refresh } = setup(t);
  const result = { MvpResult: {} };
  popup.enterWindow(result);
  refresh();
  await Promise.resolve();
  popup.laterClose();
  assert.deepEqual(popup.results, [result]);

  setScene({ replay: true });
  const replay = { MvpResult: {} };
  popup.enterWindow(replay, true);
  assert.deepEqual(popup.results, [result, replay]);
  assert.equal(popup.closes, 0);
});

function resultHarness(t) {
  class Node {
    _events = {};
    on(type, caller, method) { (this._events[type] ??= []).push({ caller, method }); }
    off(type, caller, method) { this._events[type] = this._events[type]?.filter(item => item.caller !== caller || item.method !== method); }
    click() {
      const event = { target: this, currentTarget: this, stopPropagation() {} };
      for (const { caller, method } of [...(this._events.click || [])]) method.call(caller, event);
    }
  }
  class ResultWindow extends Node {
    closes = 0;
    results = [];
    modalBg = new Node();
    contentSprite = new Node();
    enterWindow(result) {
      this.parent = this.modalBg.parent = {};
      this.gameResult = result;
      this.modalBg.on('click', this, this.onModalClick);
    }
    onModalClick() { this.laterClose(); }
    laterClose() { this.results.push(this.gameResult); }
    Close() { this.closes++; this.gameResult = this.parent = this.modalBg.parent = null; }
  }
  class HistoryWindow extends ResultWindow {
    enterWindow(result, linked) { this.closeLeaveScene = linked; super.enterWindow(result); }
    onClickClose() { this.laterClose(); }
    laterClose() { this.closeLeaveScene ? super.laterClose() : this.Close(); }
  }
  class RogueWindow extends ResultWindow {
    baseInfoSp = new Node();
    footer = new Node();
    enterWindow(result) {
      super.enterWindow(result);
      this.msgGameOver = result;
      this.baseInfoSp.textureList = [this.footer];
      this.footer.on('click', this, this.onClickClose);
    }
    onClickClose() { this.results.push(this.msgGameOver); }
  }
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  class StandardWindow extends ResultWindow {}
  // Keep the foreign window base and each concrete class independently patchable.
  const classes = { GameResultWindow: StandardWindow, GameZhanJiWindow: HistoryWindow, RogueLike1v1ZhanJiWindow: RogueWindow };
  const battle = { fed: new Node() }, lobby = {}, result = { ModeType: 132 };
  const eventName = 'SHOW_GAME_RESULT_COMPLETE';
  const receive = () => {};
  const context = { IsInGame: true };
  const existing = new Map(), dispatcher = new Node();
  const owner = { GetWindowData: name => existing.get(name) };
  dispatcher.on('OPEN_WINDOW', owner, () => {});
  battle.fed.on(eventName, battle, receive);
  let scene = battle, refresh;
  const game = { getClass: name => name === 'GameContext' ? context : classes[name], getScene: () => scene,
    isInGame: () => Boolean(scene && scene !== lobby), isReplay: () => false, getDispatcher: () => dispatcher };
  const sceneWatch = { watch: callback => { refresh = callback; return () => {}; } };
  return { scope, classes, battle, lobby, result, context, existing, resultListener: () => battle.fed.off(eventName, battle, receive),
    install: () => installBattleSettlement(game, scope, sceneWatch), refresh: () => refresh(), setScene: next => { scene = next; } };
}

test('a native timer stays quiet after the battle unregisters its result listener and a click closes the popup once', t => {
  const f = resultHarness(t);
  f.install();
  const popup = new f.classes.GameResultWindow();
  popup.enterWindow(f.result);
  f.resultListener();
  popup.laterClose();
  assert.deepEqual(popup.results, []);
  assert.ok(popup.modalBg.parent);
  popup.modalBg.click();
  popup.laterClose();
  assert.equal(popup.modalBg.parent, null);
  assert.equal(popup.closes, 1);
  assert.deepEqual(popup.results, []);
});

test('the native battle-exit flag covers a retained scene and a still-registered listener', t => {
  const f = resultHarness(t);
  f.install();
  const popup = new f.classes.GameResultWindow();
  popup.enterWindow(f.result);
  f.context.IsInGame = false;
  popup.modalBg.click();
  assert.equal(popup.closes, 1);
  assert.deepEqual(popup.results, []);
});

test('a transient empty scene preserves the native continuation while the original battle is still listening', t => {
  const f = resultHarness(t);
  f.install();
  const popup = new f.classes.GameResultWindow();
  popup.enterWindow(f.result);
  f.setScene(null);
  popup.modalBg.click();
  assert.equal(popup.closes, 0);
  assert.deepEqual(popup.results, [f.result]);
});

test('a late linked history window closes locally while standalone history retains the native Close path', t => {
  const f = resultHarness(t);
  f.install();
  const result = new f.classes.GameResultWindow();
  result.enterWindow(f.result);
  f.setScene({ fed: new (f.battle.fed.constructor)() });
  const history = new f.classes.GameZhanJiWindow();
  history.enterWindow(f.result, true);
  history.onClickClose();
  assert.equal(history.closes, 1);
  assert.deepEqual(history.results, []);
  history.enterWindow(f.result, false);
  history.laterClose();
  assert.equal(history.closes, 2);
});

test('the prebound single-rider footer can close a residual result after the core starts', t => {
  const f = resultHarness(t);
  const popup = new f.classes.RogueLike1v1ZhanJiWindow();
  popup.enterWindow(f.result);
  f.existing.set('RogueLike1v1ZhanJiWindow', popup);
  f.setScene(f.lobby);
  f.context.IsInGame = false;
  f.install();
  popup.shareMaskSp = { visible: true };
  popup.contentSprite.click();
  assert.equal(popup.closes, 0);
  popup.shareMaskSp.visible = false;
  popup.footer.click();
  assert.equal(popup.closes, 1);
  assert.deepEqual(popup.results, []);
});

function shanheHarness(t) {
  const f = resultHarness(t);
  const opened = [], advanced = [];
  class Battle {
    SceneName = 'RogueLikeGameScene';
    gameManager = { GameOverData: null };
    showGameResultWindow(result) { opened.push(result); }
    ReInit() { this.gameManager.GameOverData = null; }
    removeEventListener() {}
  }
  class Result extends f.classes.GameResultWindow {
    laterClose() { advanced.push(this.gameResult); }
  }
  class Ending {
    Show(data) { return data; }
  }
  Object.assign(f.classes, { RogueLikeGameScene: Battle, RogueZhanJiWindow: Ending, GameResultWindow: Result });
  const first = new Battle(), second = new Battle(), popup = new Result();
  f.existing.set('GameResultWindow', popup);
  f.setScene(first);
  f.install();
  const finish = scene => (scene.gameManager.GameOverData = { IsPveRoguelike: true });
  return { ...f, first, second, popup, finish, ending: new Ending(), opened, advanced };
}

test('a delayed Shanhe victory or asset load cannot open over the map or the next battle', t => {
  const f = shanheHarness(t), old = f.finish(f.first);
  f.first.showGameResultWindow(old); // The window still has resources to load.
  f.setScene({ SceneName: 'RogueSmallMapScene' });
  f.first.showGameResultWindow(old); // Native surrender/timeout timer.
  assert.deepEqual(f.opened, [old]);
  f.setScene(f.second);
  f.popup.enterWindow(old); // Resource callback from the old request.
  assert.ok(!f.popup.parent);
  assert.ok(!f.popup.gameResult);
  const next = f.finish(f.second);
  f.second.showGameResultWindow(next);
  f.popup.enterWindow(next);
  f.popup.enterWindow(old); // Must not close or overwrite the new result.
  assert.equal(f.popup.gameResult, next);
  f.popup.laterClose();
  assert.deepEqual(f.advanced, [next]);
});

test('Shanhe run summary takes precedence over delayed battle results and permits the next fight on a reused scene', t => {
  const f = shanheHarness(t), old = f.finish(f.first);
  const data = {};
  assert.equal(f.ending.Show(data, null, {}), data);
  f.first.showGameResultWindow(old);
  assert.deepEqual(f.opened, []);
  f.first.ReInit();
  f.first.showGameResultWindow(old);
  const next = f.finish(f.first);
  f.first.showGameResultWindow(next);
  f.popup.enterWindow(next);
  f.popup.laterClose();
  f.popup.Close();
  f.popup.laterClose(); // A saved callback would emit a null result into the next scene.
  assert.deepEqual(f.opened, [next]);
  assert.deepEqual(f.advanced, [next]);
});

test('live Shanhe results advance once and replay keeps the original settlement sequence', t => {
  const f = shanheHarness(t), result = f.finish(f.first);
  f.first.showGameResultWindow(result);
  f.popup.enterWindow(result);
  f.popup.laterClose();
  f.popup.laterClose();
  f.first.showGameResultWindow(result);
  assert.deepEqual(f.opened, [result]);
  assert.deepEqual(f.advanced, [result]);
  f.context.IsViewerOrReplay = () => true;
  const replay = result; // Playing the same result again is valid in a replay.
  f.second.gameManager.GameOverData = replay;
  f.setScene(f.second);
  f.ending.Show({});
  f.second.showGameResultWindow(replay);
  f.popup.enterWindow(replay);
  f.popup.laterClose();
  assert.deepEqual(f.advanced, [result, replay]);
});

test('a mounted Shanhe result is reclaimed on departure without sending a completion to the new battle', t => {
  const f = shanheHarness(t), result = f.finish(f.first);
  f.first.showGameResultWindow(result);
  f.popup.enterWindow(result);
  f.setScene(f.second);
  f.refresh();
  assert.equal(f.popup.closes, 1);
  assert.equal(f.popup.modalBg.parent, null);
  f.popup.laterClose();
  assert.deepEqual(f.advanced, []);
});

test('an untracked pending native result on the Shanhe map only reclaims its own window', t => {
  const f = shanheHarness(t);
  f.setScene({ SceneName: 'RogueLikeBigMapScene' });
  const late = { IsPveRoguelike: true };
  const replaced = new f.classes.GameResultWindow();
  replaced.enterWindow(late);
  assert.equal(replaced.closes, 0);
  assert.ok(!replaced.parent);
  f.popup.enterWindow(late);
  assert.equal(f.popup.closes, 1);
  assert.ok(!f.popup.parent);
});

test('an outgoing Shanhe kill animation cannot clear the run summary or the next board', t => {
  const f = shanheHarness(t);
  const effect = { parent: f.first, AddPlayEndEvent(fn) { this.playEndEvent = fn; }, OnPlayEndEvent() { this.playEndEvent?.(); } };
  let cleared = 0;
  f.first.killEffect = effect;
  f.first.isNormalOver = true;
  const enqueue = () => effect.AddPlayEndEvent(() => cleared++);
  enqueue();
  f.ending.Show({}, null);
  effect.OnPlayEndEvent();
  enqueue();
  f.first.ReInit();
  effect.OnPlayEndEvent();
  enqueue();
  f.first.removeEventListener();
  effect.OnPlayEndEvent();
  assert.equal(cleared, 0);
  f.context.IsViewerOrReplay = () => true;
  enqueue();
  f.first.removeEventListener();
  effect.OnPlayEndEvent();
  assert.equal(cleared, 1);
});
