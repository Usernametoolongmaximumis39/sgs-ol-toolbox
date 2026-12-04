import assert from 'node:assert/strict';
import test from 'node:test';
import { installMicroMvpSettlement } from '../src/core/micro-mvp-settlement.js';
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
  installMicroMvpSettlement(game, scope, sceneWatch, () => now);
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
