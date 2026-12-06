import assert from 'node:assert/strict';
import test from 'node:test';
import { CardStyleRegistry } from '../src/core/card-styles.js';
import { ResourceScope } from '../src/core/resources.js';

function parent() {
  return {
    _children: [],
    addChild(child) {
      return this.addChildAt(child, this._children.length);
    },
    addChildAt(child, index) {
      this.beforeInsert?.(child);
      this._children.splice(index, 0, child);
      return child;
    },
  };
}

function createRegistry(t, stage, getScene) {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const data = new Map();
  const settings = { get: (k, d) => data.has(k) ? data.get(k) : d, set: (k, v) => data.set(k, v) };
  const face = { bitmap: {}, width: 93, height: 130 };
  const registry = new CardStyleRegistry({
    window: { Laya: { stage, Texture() {}, Texture2D() {}, loader: { getRes: () => face } } },
    document: {},
    game: { getScene },
    settings,
    scope,
  });
  registry.register({ id: 'test.style', name: 'test', native: { face: 'cardFace_0', back: 'cardBack_0' } }, 'test');
  return { registry, face };
}

test('card styles: inserting a scene defers discovery until native initialization returns', async t => {
  for (const kind of ['stage', 'SceneLayer', 'layerOrder']) {
    const stage = parent();
    const layer = kind === 'stage' ? stage : parent();
    if (kind === 'SceneLayer') layer.name = 'SceneLayer';
    if (kind === 'layerOrder') layer.layerOrder = 2;
    const nextScene = parent();
    let activeScene = null, sceneReads = 0;
    const initialized = [];
    const { registry } = createRegistry(t, stage, () => {
      sceneReads++;
      if (activeScene) initialized.push(activeScene.entered);
      return activeScene;
    });
    const captured = [];
    const origCaptureBranch = registry.captureBranch.bind(registry);
    registry.captureBranch = child => { captured.push(child); return origCaptureBranch(child); };

    registry.watchInsertions(layer);
    sceneReads = 0;
    activeScene = nextScene;
    assert.equal(layer.addChild(nextScene), nextScene);
    assert.equal(sceneReads, 0, kind);
    assert.deepEqual(captured, [], kind);

    nextScene.entered = true;
    await Promise.resolve();
    assert.equal(registry.scene, nextScene, kind);
    assert.ok(sceneReads >= 1, kind);
    assert.ok(initialized.every(Boolean), kind);
  }
});

test('card styles: nested insertions preserve distinct children and recover after a native error', async t => {
  const stage = parent();
  const scene = parent();
  const hand = parent();
  let sceneReads = 0;
  const { registry } = createRegistry(t, stage, () => {
    sceneReads++;
    return scene;
  });
  const captured = [];
  registry.scene = scene;
  registry.captureBranch = child => { captured.push(child); };
  registry.watchInsertions(scene);
  registry.watchInsertions(hand);

  const overlay = {};
  const card = {};
  const nestedOverlay = {};
  const failure = {};
  scene.beforeInsert = child => {
    if (child === failure) throw new Error('native insertion failed');
    if (child === overlay) {
      hand.addChild(card);
      scene.addChildAt(nestedOverlay, 0);
    }
  };

  sceneReads = 0;
  assert.throws(() => scene.addChild(failure), /native insertion failed/);
  assert.deepEqual(captured, []);
  assert.equal(sceneReads, 0);

  assert.equal(scene.addChild(overlay), overlay);
  assert.deepEqual(captured, [card, nestedOverlay, overlay]);
  assert.equal(sceneReads, 0);
  await Promise.resolve();
  assert.equal(sceneReads, 1);
});
