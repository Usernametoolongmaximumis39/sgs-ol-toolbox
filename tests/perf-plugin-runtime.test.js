import assert from 'node:assert/strict';
import test from 'node:test';
import { PluginManager } from '../src/core/plugins.js';
import { SessionJournal } from '../src/core/session.js';
import { Settings } from '../src/core/storage.js';

async function fixture(t) {
  const journal = new SessionJournal();
  const manager = new PluginManager({
    journal, settings: new Settings({ getItem: () => null, setItem() {} }),
    context: { game: {}, document: {}, window: {}, ui: {} },
    store: { async list() { return []; }, async put() {} },
  });
  t.after(() => manager.dispose());
  let ctx;
  manager.registerBuiltin({
    manifest: { id: 'observer', name: '事件订阅', apiVersion: 1, version: '1.0.0', categories: [] },
    activate(context) { ctx = context; },
  });
  await manager.init();
  return { journal, manager, ctx, slot: manager.slots.get('observer') };
}

test('牌局事件仅在订阅变化后重建一次快照，停用时释放引用', async t => {
  const { journal, manager, ctx, slot } = await fixture(t);
  let snapshots = 0, delivered = 0;
  const listeners = slot.listeners;
  listeners[Symbol.iterator] = function () {
    snapshots++;
    return Map.prototype.entries.call(this);
  };
  const listener = () => delivered++;
  const off = ctx.subscribe(listener);
  const burst = () => {
    for (let i = 0; i < 256; i++) journal.push(i % 2 ? 'PubGsCUseCard' : 'PubGsCMoveCard', {});
  };
  burst();
  assert.equal(ctx.subscribe(listener), off);
  burst();
  assert.equal(delivered, 512);
  assert.equal(snapshots, 1);
  ctx.subscribe(() => delivered++);
  burst();
  assert.equal(delivered, 1024);
  assert.equal(snapshots, 2);
  off();
  burst();
  assert.equal(delivered, 1280);
  assert.equal(snapshots, 3);
  await manager.disable('observer');
  burst();
  assert.equal(delivered, 1280);
  assert.equal(slot.listenerSnapshot, null);
  assert.equal(listeners.size, 0);
});

test('嵌套派发读取新订阅，外层仍按原顺序跳过已取消再订阅的回调', async t => {
  const { journal, ctx } = await fixture(t);
  const seen = [];
  const listener = (_, event) => seen.push('B' + event.seq);
  ctx.subscribe((_, event) => {
    seen.push('A' + event.seq);
    if (event.seq !== 1) return;
    off();
    ctx.subscribe(listener);
    journal.push('PubGsCMoveCard', {});
  });
  const off = ctx.subscribe(listener);
  ctx.subscribe((_, event) => seen.push('C' + event.seq));
  journal.push('PubGsCMoveCard', {});
  journal.push('PubGsCMoveCard', {});
  assert.deepEqual(seen, ['A1', 'A2', 'C2', 'B2', 'C1', 'A3', 'C3', 'B3']);
});
