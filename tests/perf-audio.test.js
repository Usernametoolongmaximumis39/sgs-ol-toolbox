import test from 'node:test';
import assert from 'node:assert/strict';
import { attachNativeAudioSchemes } from '../src/core/native-audio-schemes.js';
import { ResourceScope } from '../src/core/resources.js';

test('audio discovery stops at the first matching listener and follows manager replacements', t => {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const first = { soundFileList: ['first'] }, second = { soundFileList: ['second'] };
  const owner = SoundSets => ({ constructor: { managerList: [{ SoundSets }] } });
  let tailReads = 0, dispatcherReads = 0, scene;
  const tail = [];
  Object.defineProperty(tail, 0, { get() { tailReads++; return { caller: owner(second) }; } });
  const events = {
    A: { caller: { get constructor() { throw new Error('disposed'); } } },
    B: [null, {}, { caller: owner(first) }],
    C: tail,
  };
  const game = {
    getScene: () => scene,
    getDispatcher() { dispatcherReads++; return { _events: events }; },
  };
  const cue = 'sgs-toolbox-test';
  const { refresh } = attachNativeAudioSchemes({
    window: {}, game, scope, sceneWatch: { watch: () => () => {} }, current: () => undefined,
    schemes: { music: new Map([['test', { cue }]]), voice: new Map() },
  });
  refresh();
  assert.deepEqual(first.soundFileList, ['first', cue]);
  assert.equal(tailReads, 0);
  events.A = { caller: owner(second) };
  refresh();
  assert.deepEqual(first.soundFileList, ['first']);
  assert.deepEqual(second.soundFileList, ['second', cue]);
  assert.equal(tailReads, 0);
  scene = { gameManager: owner(first) };
  refresh();
  assert.equal(dispatcherReads, 2);
  assert.deepEqual(first.soundFileList, ['first', cue]);
  assert.deepEqual(second.soundFileList, ['second']);
});
