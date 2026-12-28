import assert from 'node:assert/strict';
import test from 'node:test';
import { PluginScope } from '../src/core/plugin-scope.js';
import { PluginManager } from '../src/core/plugins.js';
import { ResourceScope } from '../src/core/resources.js';
import { Settings } from '../src/core/storage.js';
import { SessionJournal } from '../src/core/session.js';

// Scheduling uses Node's mock timers. The separate clock also lets a test
// simulate time spent inside a single synchronous callback.
function timers(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let now = 0;
  const refused = [], failed = [];
  const scope = new PluginScope({
    refused: message => refused.push(message), failed: (error, task) => failed.push([task, error.message]), now: () => now,
  });
  t.after(() => scope.dispose());
  return { scope, failed, refused, advance(ms) { now += ms; }, tick(ms) { t.mock.timers.tick(ms); } };
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('受管延时任务区分短延时和普通配额，自然完成与主动取消都释放资源', t => {
  const { scope, refused, failed, advance, tick } = timers(t);
  assert(scope instanceof ResourceScope);
  let count = 0;
  for (let i = 0; i < 48; i++) assert.notEqual(scope.timeout(() => count++, 15), undefined);
  assert.equal(scope.timeout(() => count++), undefined);
  assert.match(refused.pop(), /短延时任务.*48/);
  const normal = scope.timeout(() => count++, 16);
  assert.notEqual(normal, undefined);
  scope.cancelTimer(normal); scope.cancelTimer(normal);
  advance(21);
  assert.notEqual(scope.timeout(() => count++, -1), undefined);
  tick(20);
  assert.equal(count, 49);
  assert.equal(scope.timers.size, 0); assert.equal(scope.cleanups.length, 0);
  assert.deepEqual(failed, []);
  for (const args of [[null, 10], [() => {}, Infinity], [() => {}, NaN], [() => {}, 0x80000000]]) {
    assert.equal(scope.timeout(...args), undefined);
    assert.match(refused.pop(), /无效/);
  }
  assert.deepEqual(refused, []);
});

test('待执行总数与创建速度分别限制，每个插件独立，整组释放后无法再排任务', t => {
  const { scope, refused, advance, tick } = timers(t);
  let count = 0;
  const task = () => count++;
  for (let i = 0; i < 128; i++) assert.notEqual(scope.timeout(task, 30000), undefined);
  assert.equal(scope.timeout(task, 30000), undefined);
  assert.match(refused.pop(), /延时任务.*128/);
  advance(1000);
  for (let i = 0; i < 128; i++) assert.notEqual(scope.timeout(task, 30000), undefined);
  advance(1000);
  assert.equal(scope.timeout(task, 30000), undefined);
  assert.match(refused.pop(), /256/);
  for (let i = 0; i < 32; i++) assert.notEqual(scope.interval(task, 100), undefined);
  assert.equal(scope.interval(task, 100), undefined);
  assert.match(refused.pop(), /定时检查.*32/);
  advance(1000);
  for (let i = 0; i < 32; i++) assert.notEqual(scope.interval(task, 100), undefined);
  assert.equal(scope.interval(task, 100), undefined);
  assert.match(refused.pop(), /64/);
  assert.equal(scope.timers.size, 320);
  const peer = new PluginScope({ refused: assert.fail, failed: assert.fail });
  t.after(() => peer.dispose());
  peer.timeout(task, 25);
  scope.dispose();
  assert.equal(scope.timeout(task), undefined); assert.equal(scope.interval(task, 20), undefined);
  assert.equal(scope.timers.size, 0); assert.equal(scope.cleanups.length, 0);
  assert.equal(scope.repeating, 0);
  tick(30001); assert.equal(count, 1);
  assert.deepEqual(refused, []);
});

test('无效的定时检查不启动，只有连续三次阻塞的检查单独暂停', t => {
  const { scope, refused, failed, advance, tick } = timers(t);
  for (const args of [[null, 16], [() => {}, 15], [() => {}, -1], [() => {}, NaN], [() => {}, 0x80000000]]) {
    assert.equal(scope.interval(...args), undefined);
  }
  assert.equal(refused.length, 5);
  let other = 0;
  const durations = [81, 81, 80, 81, 81, 81];
  const slow = scope.interval(() => advance(durations.shift()), 16);
  const fast = scope.interval(() => other++, 16);
  tick(16 * 5); assert(scope.timers.has(slow));
  tick(16); assert(!scope.timers.has(slow));
  assert.match(refused.at(-1), /连续三次/);
  tick(32); assert.equal(other, 8); assert(scope.timers.has(fast));
  assert.deepEqual(failed, []);
});

test('异步定时检查不重叠，迟到的失败不能影响已取消或释放的任务', async t => {
  const { scope, refused, failed, tick, advance } = timers(t);
  const a = deferred(), b = deferred(), c = deferred();
  let runs = 0;
  const id = scope.interval(() => { runs++; return a.promise; }, 16);
  tick(100); assert.equal(runs, 1);
  advance(60000); a.resolve(); await Promise.resolve();
  tick(16); assert.equal(runs, 2);
  scope.cancelTimer(id);
  const active = scope.interval(() => b.promise, 20);
  tick(20); b.reject(new Error('仅停此项')); await Promise.resolve();
  assert.deepEqual(failed, [['定时检查', '仅停此项']]);
  assert.equal(scope.timers.has(active), false);
  const old = scope.interval(() => c.promise, 20);
  tick(20); scope.cancelTimer(old);
  c.reject(new Error('忽略迟到错误')); await Promise.resolve();
  const afterClose = deferred();
  scope.timeout(() => afterClose.promise); tick(1);
  scope.dispose();
  afterClose.reject(new Error('忽略已释放的回调')); await Promise.resolve();
  assert.equal(failed.length, 1); assert.equal(refused.length, 0);
});

// Simulate a browser that recycles cancelled numeric timer IDs. Keep
// callbacks callable here to exercise stale tasks already in an event queue.
function browserTimers(t) {
  const scheduled = new Map(), cleared = [], refused = [];
  let now = 0, next = 1;
  function register(fn) {
    const id = next++;
    assert(!scheduled.has(id));
    scheduled.set(id, fn);
    return id;
  }
  function clear(id) { scheduled.delete(id); cleared.push(id); }
  for (const name of ['setTimeout', 'setInterval']) t.mock.method(globalThis, name, register);
  for (const name of ['clearTimeout', 'clearInterval']) t.mock.method(globalThis, name, clear);
  const scope = () => {
    const result = new PluginScope({ refused: error => refused.push(error), failed: assert.fail, now: () => now });
    t.after(() => result.dispose());
    return result;
  };
  return { scheduled, cleared, refused, scope, advance(ms) { now += ms; }, reuse(id) { next = id; } };
}

test('原生编号被同一插件或下一激活期复用，旧任务、迟到的拒绝和释放都不影响新任务', async t => {
  const { scheduled, cleared, refused, scope, reuse } = browserTimers(t);
  const old = scope(), peer = scope(), pending = deferred();
  let count = 0;
  const id = old.interval(() => pending.promise, 25);
  const staleInterval = scheduled.get(id);
  staleInterval(); clearInterval(id); reuse(id);
  assert.equal(old.timeout(() => assert.fail('原延时任务应该失效'), 50), id);
  assert.equal(old.repeating, 0); assert.equal(old.timers.size, 1);
  pending.reject(new Error('旧轮次')); await Promise.resolve();
  const staleTimeout = scheduled.get(id);
  assert(staleTimeout); clearTimeout(id); reuse(id);
  assert.equal(peer.interval(() => count++, 60), id);
  old.dispose(); staleTimeout(); staleInterval();
  assert.deepEqual(cleared, [id, id]);
  const live = scheduled.get(id);
  live(); assert.equal(count, 1);
  peer.dispose(); live();
  assert.equal(count, 1); assert.equal(scheduled.size, 0);
  assert.deepEqual(cleared, [id, id, id]); assert.deepEqual(refused, []);
});

test('后台限流不按时间移除原生回调，旧插件直接清掉的任务只有在回调已释放后才回收', t => {
  const { scheduled, cleared, refused, scope, advance, reuse } = browserTimers(t);
  const active = scope();
  let count = 0;
  const delayed = active.timeout(() => count++, 20), tick = scheduled.get(delayed);
  const orphan = active.timeout(() => count++, 2000);
  clearTimeout(orphan); reuse(orphan);
  const other = () => count++;
  assert.equal(setTimeout(other, 2000), orphan);
  // Deterministically model garbage collection after a native cancellation.
  // Simultaneously keep all the background-throttled callbacks alive.
  active.timers.get(orphan).ref.deref = () => undefined;
  for (let i = 0; i < 320; i++) {
    const id = active.timeout(() => count++, 500);
    assert.notEqual(id, undefined);
    clearTimeout(id);
    active.timers.get(id).ref.deref = () => undefined;
    advance(60000);
  }
  assert(active.timers.size <= 32);
  assert.equal(active.cleanups.length, active.timers.size);
  assert(active.timers.has(delayed)); assert(!active.timers.has(orphan));
  assert.equal(cleared.length, 321);
  const second = active.timeout(() => count++, 100);
  const stale = scheduled.get(second);
  scheduled.delete(delayed); tick(); assert.equal(count, 1);
  active.dispose(); stale(); tick();
  assert.equal(count, 1);
  assert.equal(scheduled.size, 1); assert.equal(scheduled.get(orphan), other);
  assert.equal(cleared.length, 322); assert.equal(cleared.at(-1), second);
  assert.equal(active.timers.size, 0); assert.deepEqual(refused, []);
});

test('没有 WeakRef 的旧环境仍原生取消，无法证实释放的任务保留至销毁', t => {
  const { scheduled, cleared, refused, scope, advance } = browserTimers(t);
  const active = scope(), original = globalThis.WeakRef;
  try {
    globalThis.WeakRef = undefined;
    for (let i = 0; i < 256; i++) {
      const id = active.timeout(() => assert.fail('销毁后回调'), 20);
      if (!i) clearTimeout(id);
      advance(1000);
    }
    assert.equal(active.timeout(() => {}, 30), undefined);
    assert.match(refused[0], /256/);
    assert.equal(active.timers.size, 256);
    assert.equal(scheduled.size, 255);
    const stale = [...scheduled.values()][0];
    active.dispose(); stale();
    assert.equal(scheduled.size, 0); assert.equal(cleared.length, 257);
  } finally {
    globalThis.WeakRef = original;
  }
});

test('同步异常、拒绝的 Promise 和过深的嵌套均不会阻塞其他回调', async t => {
  const { scope, refused, failed, tick } = timers(t);
  let depth = 0, turns = 0, errors = 0;
  function nested() { depth++; scope.run(nested); }
  scope.run(nested); assert.equal(depth, 8);
  assert.match(refused.pop(), /超过 8 层/);
  function throwing() { errors++; throw new Error('同步'); }
  scope.run(throwing); scope.run(throwing);
  assert.equal(errors, 1);
  scope.timeout(async () => { throw new Error('异步'); }, 1);
  scope.interval(() => { throw new Error('周期'); }, 16);
  scope.interval(() => turns++, 16);
  tick(100); await Promise.resolve();
  assert.equal(turns, 6);
  assert.deepEqual(failed, [['延时或牌局回调', '同步'], ['定时检查', '周期'], ['延时或牌局回调', '异步']]);
  scope.run(() => turns++); assert.equal(turns, 7);
});

async function fixture(t, activate, infoSources, id = 'fixture') {
  const storage = new Map(), notices = [], writes = [], changes = [], contexts = [];
  const settings = new Settings({ getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) });
  const journal = new SessionJournal();
  const store = { async list() { return []; }, async put(row) { writes.push(structuredClone(row)); } };
  const context = { game: {}, document: {}, window: {}, ui: {}, infoSources, notify: message => notices.push(message) };
  const manager = new PluginManager({
    journal, settings, context, store, onChange: () => changes.push(manager.initializing),
  });
  manager.registerBuiltin({
    manifest: { id, name: '演练插件', version: '1.0.0', apiVersion: 1, categories: ['tools'] },
    activate(ctx) { contexts.push(ctx); return activate(ctx, contexts.length); },
  });
  t.after(() => manager.dispose());
  await manager.init();
  return { manager, settings, contexts, journal, notices, writes, changes };
}

test('订阅快照排除已取消的回调，本次新增回调从下一事件起生效', async t => {
  const calls = [];
  const { contexts: [ctx], journal, manager } = await fixture(t, () => {});
  const before = ctx.scope.cleanups.length;
  let offLate;
  const off = ctx.subscribe((state, event) => {
    calls.push(['first', event.seq, state === ctx.getState()]);
    remove();
    offLate ??= ctx.subscribe((_, e) => calls.push(['late', e.seq]));
  });
  const remove = ctx.subscribe(() => calls.push(['removed']));
  journal.push('sample', {}); journal.push('sample', {});
  assert.deepEqual(calls, [['first', 1, true], ['first', 2, true], ['late', 2]]);
  off(); remove(); offLate();
  assert.equal(ctx.scope.cleanups.length, before);
  assert.equal(manager.slots.get('fixture').listeners.size, 0);
  journal.push('sample', {}); assert.equal(calls.length, 3);
});

test('重复订阅只占一个清理位置，事件中取消再订阅同一函数从下次起生效', async t => {
  const { contexts: [ctx], journal, notices } = await fixture(t, () => {});
  const before = ctx.scope.cleanups.length;
  let deliveries = 0, current;
  const listener = () => deliveries++;
  const first = ctx.subscribe(() => {
    if (current) return;
    remove();
    current = ctx.subscribe(listener);
  });
  const remove = ctx.subscribe(listener);
  for (let i = 0; i < 512; i++) assert.equal(ctx.subscribe(listener), remove);
  assert.equal(ctx.scope.cleanups.length, before + 2);
  journal.push('sample', {}); assert.equal(deliveries, 0);
  remove(); journal.push('sample', {}); assert.equal(deliveries, 1);
  first(); current(); assert.equal(ctx.scope.cleanups.length, before);
  assert.deepEqual(notices, []);
});

test('超限只提醒一次，初始化合并刷新，现有监听、启用状态及设置不变', async t => {
  const stops = [];
  let deliveries = 0;
  const { manager, journal, changes, writes, notices, contexts, settings } = await fixture(t, (ctx, activation) => {
    if (activation !== 1) return;
    ctx.settings.set('legacy', { untouched: true });
    for (let i = 0; i < 131; i++) stops.push(ctx.subscribe(() => deliveries++));
    ctx.scope.interval(() => {}, 1);
  });
  assert.deepEqual(changes, [false]);
  assert.equal(notices.length, 1); assert.match(notices[0], /演练插件.*128/);
  assert.match(manager.list()[0].error, /超过 128/);
  assert.equal(manager.list()[0].active, true); assert.equal(manager.list()[0].enabled, true);
  assert.equal(writes.length, 0);
  journal.push('sample', {}); assert.equal(deliveries, 128);
  stops[0](); contexts[0].subscribe(() => deliveries++);
  journal.push('sample', {}); assert.equal(deliveries, 256);
  await manager.disable('fixture');
  assert.equal(manager.list()[0].error, '');
  await manager.enable('fixture');
  assert.equal(contexts.length, 2); assert.equal(manager.list()[0].error, '');
  assert.equal(contexts[0].scope.closed, true);
  contexts[0].subscribe(() => assert.fail('旧插件不能重新订阅'))();
  assert.equal(manager.slots.get('fixture').listeners.size, 0);
  assert.deepEqual(settings.namespace('fixture').get('legacy'), { untouched: true });
});

test('异步异常沿用一次自动重启，已失效激活期的结果不影响下一轮', async t => {
  const stale = deferred();
  const { manager, notices, contexts, journal } = await fixture(t, (ctx, count) => {
    ctx.subscribe(async () => { throw new Error('异常轮次 ' + count); });
    if (count === 1) ctx.subscribe(() => stale.promise);
  });
  journal.push('sample', {}); await Promise.resolve(); await manager.tail;
  assert.equal(contexts.length, 2); assert.equal(contexts[0].scope.closed, true);
  assert.equal(manager.list()[0].error, '');
  stale.reject(new Error('过期任务')); await Promise.resolve();
  assert.equal(manager.list()[0].error, '');
  journal.push('sample', {}); await Promise.resolve(); await manager.tail;
  assert.equal(contexts.length, 2);
  assert.match(manager.list()[0].error, /延时或牌局回调发生异常[\s\S]*异常轮次 2/);
  assert.doesNotMatch(manager.list()[0].error, /过期任务/);
  assert.equal(notices.length, 0);
});

test('插件仅以本插件身份注册信息来源，停用后不能留下或重新挂载来源', async t => {
  const registrations = [], released = [];
  const source = { read: () => ({ status: 'ok' }) };
  const register = (id, value, scope) => {
    registrations.push({ id, value, scope }); scope.add(() => released.push(id));
    return () => 'available';
  };
  const { contexts: [ctx], manager } = await fixture(t, () => {}, { register, read: assert.fail }, 'cards');
  assert.equal('infoSources' in ctx, false);
  assert.equal(ctx.ui.registerInfoSource(source)(), 'available');
  assert.equal(registrations.length, 1);
  assert.equal(registrations[0].id, 'cards'); assert.equal(registrations[0].value, source);
  assert.equal(registrations[0].scope, ctx.scope);
  await manager.disable('cards');
  assert.deepEqual(released, ['cards']);
  assert.equal(ctx.ui.registerInfoSource(source), undefined); assert.equal(registrations.length, 1);
  const standalone = await fixture(t, () => {});
  assert.equal(standalone.contexts[0].ui.registerInfoSource(source), undefined);
});
