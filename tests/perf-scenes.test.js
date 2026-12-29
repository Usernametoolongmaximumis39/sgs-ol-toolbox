import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameAdapter } from '../src/core/game.js';

test('a mounted scene skips dispatcher discovery and stops at the foremost live scene', () => {
  let stageReads = 0, layerReads = 0, coveredReads = 0, dispatcherReads = 0, managerReads = 0;
  const stale = { SceneName: 'HallScene' };
  const manager = { get CurrentScene() { managerReads++; return stale; } };
  const ged = { _events: { SWITCH_SCENE: { caller: manager } } };
  const covered = { get visible() { coveredReads++; return true; } };
  const top = { SceneName: 'GameScene' };
  const nodes = [...Array(11).fill(covered), top, { visible: false }, { destroyed: true }];
  const layer = { name: 'SceneLayer', get _children() { layerReads++; return nodes; } };
  nodes.push(layer);
  const stage = { _children: [layer], get ged() { dispatcherReads++; return ged; } };
  const game = createGameAdapter({ Laya: { get stage() { stageReads++; return stage; } } });

  assert.equal(game.getScene(), top);
  assert.deepEqual([stageReads, layerReads, coveredReads, dispatcherReads, managerReads], [1, 1, 0, 0, 0]);
  top.visible = false;
  assert.equal(game.getScene(), covered);
  assert.equal(coveredReads, 1);
  nodes.length = 0;
  assert.equal(game.getScene(), stale);
  assert.equal(dispatcherReads, 1);
  assert.equal(managerReads, 1);
  top.visible = true;
  nodes.push(top);
  assert.equal(game.getScene(), top);
  assert.equal(managerReads, 1);
  assert.equal(game.getDispatcher(), ged);
});

test('a mounted scene does not scan unrelated native UI when no dispatcher exists', () => {
  let probes = 0;
  const scene = { SceneName: 'HallScene' };
  const layer = { layerOrder: 2, _children: [scene] };
  const unrelated = Array.from({ length: 500 }, () => ({ get ged() { probes++; return null; } }));
  const stage = { _children: [layer, ...unrelated] };
  const game = createGameAdapter({ Laya: { stage } }, null, null, { nativeOnly: true });
  assert.equal(game.getScene(), scene);
  assert.equal(probes, 0);
  const ged = { _events: {} };
  stage._children.push({ ged });
  assert.equal(game.getDispatcher(), ged);
  assert.equal(probes, 500);
});
