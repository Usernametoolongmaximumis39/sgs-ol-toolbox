import assert from 'node:assert/strict';
import test from 'node:test';
import { installBattleSettlement } from '../src/core/battle-settlement.js';
import { ResourceScope } from '../src/core/resources.js';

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
