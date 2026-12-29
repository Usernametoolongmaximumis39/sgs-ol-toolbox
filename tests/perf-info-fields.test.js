import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createRuntime } from '../src/plugins/play-assist/runtime.js';
import { field } from '../src/shared/info-runtime.js';

test('packet fields honor all six sources and preserve zero, false and empty strings', () => {
  const packet = { Protocol: {}, ProtoObj: {}, protoObj: {}, data: { protoObj: {}, ProtoObj: {} } };
  const sources = [packet, packet.Protocol, packet.ProtoObj, packet.protoObj, packet.data.protoObj, packet.data.ProtoObj];
  const values = [0, false, '', 4, 5, [6]];
  sources.forEach((node, i) => { node.value = values[i]; });
  for (const node of sources) {
    assert.equal(field(packet, 'value'), node.value);
    node.value = null;
  }
  for (const empty of [packet, {}, null, undefined, { data: null }]) assert.equal(field(empty, 'value'), undefined);
});

test('native wrapper getters keep their order and a failed getter only skips that source', () => {
  const trace = [];
  const packet = {
    get Protocol() { trace.push('Protocol'); throw Error('expired'); },
    get ProtoObj() { trace.push('ProtoObj'); return { get id() { trace.push('nested'); throw Error('expired'); } }; },
    get protoObj() { trace.push('protoObj'); },
    get data() {
      trace.push('data');
      return {
        get protoObj() { trace.push('lower'); throw Error('expired'); },
        get ProtoObj() { trace.push('upper'); return { id: 12 }; },
      };
    },
    get id() { trace.push('direct'); return this.current; },
  };
  const first = ['Protocol', 'ProtoObj', 'protoObj', 'data', 'lower', 'data', 'upper', 'direct'];
  assert.equal(field(packet, 'id'), 12);
  assert.deepEqual(trace, [...first, 'nested']);
  trace.length = 0;
  packet.current = 0;
  assert.equal(field(packet, 'id'), 0);
  assert.deepEqual(trace, first);
});

test('play assist handles absent native state and still checks viewer and operation guards on every tick', t => {
  const scope = new ResourceScope(), calls = [];
  t.after(() => scope.dispose());
  let context, updates = 0;
  const seat = { Index: 0, GetSkillBuffInfo(id) { calls.push(['buff', this.Index, id]); return null; } };
  const self = { seat, cardContainer: {}, getButtonBar: () => bar, stateContainer: { visible: true } };
  const bar = { btns: [] }, scene = { SelfSeatUi: self, ged: {} };
  const ctx = {
    scope, window: { Laya: { Sprite: class {}, Text: class {}, Point: class {} } },
    ui: { nativeTheme: { palette: {} } }, settings: { get: (_, fallback) => fallback },
    game: { getClass: () => context, getServerProxy: () => null, getScene: () => scene,
      isInGame: () => true, isReplay: () => false },
    reportError(error) { throw error; },
  };
  const runtime = createRuntime(ctx, () => ({ quanyuAssist: true }), () => updates++);
  assert.equal(updates, 1);
  assert.deepEqual(calls, [['buff', 0, 3793]]);
  context = {
    viewer: true, allowed: false,
    IsViewerOrReplay() { return this.viewer; },
    CanOperationInGame() { return this.allowed; },
  };
  runtime.tick();
  assert.equal(calls.length, 1);
  context.viewer = false;
  runtime.tick();
  assert.equal(calls.length, 2); // Read-only hints survive temporary operation restrictions.
  assert.equal(updates, 1);
  context.allowed = true;
  seat.GetSkillBuffInfo = () => [2];
  seat.GetSeatState = function (id) { calls.push(['state', this.Index, id]); return null; };
  runtime.tick();
  assert.equal(updates, 2);
  assert.deepEqual(calls.at(-1), ['state', 0, 3793]);
  context.IsViewerOrReplay = () => { throw Error('expired'); };
  seat.GetSkillBuffInfo = () => { throw Error('expired'); };
  runtime.tick();
  assert.equal(updates, 3);
});
