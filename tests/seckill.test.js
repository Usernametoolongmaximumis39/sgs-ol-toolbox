import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanConfig, generalRule, matches, matchesGeneral, matchesTrial, rowKey, roundStart, blocked } from '../src/plugins/seckill/model.js';
import { createController } from '../src/plugins/seckill/controller.js';
import { createNativeAdapter, purchaseMethod } from '../src/plugins/seckill/native.js';
import { ResourceScope } from '../src/core/resources.js';

const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
function fixture(t, storage = new Map(), reservation) {
  const scope = new ResourceScope(); t.after(() => scope.dispose());
  let now = Date.parse('2026-11-14T04:00:01Z'), id = '41', callback;
  let rows = [product()]; const sent = [], errors = [];
  const settings = { get: (key, fallback) => structuredClone(storage.get(key) || fallback), set: (key, value) => storage.set(key, structuredClone(value)) };
  const adapter = { account: () => id, now: () => now, rows: () => rows, ready: () => true, prepare: async () => {},
    refresh: () => { sent.push(['list']); return true; }, stock: row => sent.push(['stock', row.key]),
    buy: (row, beforeSend) => { beforeSend(); sent.push(['buy', row.key]); }, subscribe: fn => { callback = fn; } };
  const controller = createController({ adapter, settings, scope, reportError: e => errors.push(e), reservation, wallClock: () => now });
  return { controller, adapter, scope, settings, sent, storage, errors, setAccount: s => { id = s; }, setRows: r => { rows = r; }, rows: () => rows,
    advance(ms) { now += ms; controller.tick(); }, response: p => callback(p), async enable(items = { huijuanmaobi: true }) { controller.options({ enabled: true, items }); await flush(); } };
}
function product(changes = {}) {
  const row = { actId: 2, itemId: 1001, baseId: 11, startMs: Date.parse('2026-11-14T04:00:00Z'), endMs: Date.parse('2026-11-15T04:00:00Z'),
    name: '绘卷毛笔', price: 100, currency: 2, count: 3, stock: 20, stockTotal: 20, bought: 0, limit: 1, valid: true, ...changes };
  row.key = rowKey(row); return row;
}
const buys = f => f.sent.filter(r => r[0] === 'buy');

const trialsOnly = { enabled: true, items: { gongxun: false, pifubao: false }, trialMode: 'all' };
const trial = (id, name, changes) => product({ itemId: 1000 + id, baseId: id, trialName: name, name: name + '(1天)',
  price: 500, currency: 3, count: 1, owned: false, ...changes });

test('trial cards require an explicit choice, one unowned general and exactly 500 silver', () => {
  const row = trial(21, '族诸葛果');
  for (const trialMode of [null, undefined, true, 'bad', 'named', 'off']) {
    assert.equal(matchesTrial(row, cleanConfig({ enabled: true, trialMode })), false);
  }
  const config = cleanConfig({ trialMode: 'named', trialNames: [null, 1, ' ', '（1天）', '族 诸葛果', ' 族诸葛果（１天）', '谋张星彩(1天)'] });
  assert.deepEqual(config.trialNames, ['族诸葛果', '谋张星彩']);
  assert.ok(matchesTrial(row, config));
  assert.equal(matchesTrial(trial(22, '诸葛果'), config), false);
  assert.equal(matchesGeneral({ ...row, general: true, currency: 2 }, generalRule(500, '')), false);
  for (const change of [{ trialName: '' }, { owned: true }, { owned: undefined }, { count: 2 }, { price: 499 }, { price: 501 }, { currency: 1 }, { currency: 2 }]) {
    assert.equal(matchesTrial({ ...row, ...change }, trialsOnly), false);
  }
});

test('trial-only queue buys all three items after opening, still enforces limits and carries pending results across reloads', async t => {
  const f = fixture(t), startMs = product().startMs + 2000;
  const rows = ['孙翎鸾', '谋张星彩', '族诸葛果'].map((name, i) => trial(21 + i, name, { startMs }));
  const others = [trial(24, '已抢过', { bought: 1 }), trial(25, '已售罄', { stock: 0 }), trial(26, '已拥有', { owned: true }),
    trial(27, '未知', { owned: undefined }), trial(28, '同价元宝', { currency: 2 }), product({ name: '同价皮肤(1天)', count: 1, price: 500, currency: 3 })];
  f.setRows([...rows, ...others]);
  f.controller.options({ ...trialsOnly, enabled: false });
  assert.deepEqual(f.sent, []);
  f.controller.options({ enabled: true }); await flush();
  f.advance(999); assert.deepEqual(buys(f), []);
  f.advance(1);
  for (const row of rows) {
    assert.deepEqual(buys(f).at(-1), ['buy', row.key]);
    f.response({ baseId: row.baseId, result: 1 });
    f.advance(3000);
  }
  assert.equal(buys(f).length, 3);
  const next = trial(21, '孙翎鸾', { actId: 3, startMs: startMs + 9000 });
  f.setRows([next]); f.advance(300);
  assert.deepEqual(buys(f)[3], ['buy', next.key]);
  f.scope.dispose();
  const g = fixture(t, f.storage); g.setRows([next]); await flush(); g.advance(40000);
  assert.equal(g.controller.snapshot().config.trialMode, 'all');
  assert.equal(buys(g).length, 0);
});

test('named trial list isolates accounts, suggestions and ordinary keyword matches, empty never means all', async t => {
  const f = fixture(t);
  const first = trial(21, '诸葛果'), second = trial(22, '族诸葛果');
  f.setRows([first, second, trial(23, '已拥有', { owned: true }), trial(24, '无库存', { stock: 0 })]);
  f.controller.options({ ...trialsOnly, trialMode: 'named' }); await flush();
  assert.deepEqual(f.sent, []);
  assert.deepEqual(f.controller.snapshot().trialSuggestions, ['诸葛果', '族诸葛果']);
  f.controller.options({ trialNames: ['族诸葛果'], custom: ['诸葛果'] }); await flush();
  assert.deepEqual(buys(f), [['buy', second.key]]);
  f.response({ baseId: 22, result: 1 }); f.advance(3100);
  assert.equal(f.controller.snapshot().rows[0].selected, false);
  f.controller.options({ trialNames: [] }); f.advance(5000);
  assert.equal(buys(f).length, 1);
  f.controller.options({ trialMode: 'off', trialNames: ['诸葛果'] }); f.advance(1000);
  assert.equal(buys(f).length, 1);
  f.setAccount('42'); f.advance(300);
  assert.equal(f.controller.snapshot().config.trialMode, 'off');
  assert.deepEqual(f.controller.snapshot().config.trialNames, []);
  f.controller.options({ trialMode: 'all' }, '41');
  assert.equal(f.controller.snapshot().config.trialMode, 'off');
  assert.equal(f.storage.has('account:42'), false);
  f.setAccount('41'); f.advance(300);
  assert.deepEqual(f.controller.snapshot().config.trialNames, ['诸葛果']);
});

test('general rules default empty and use exact yuanbao prices and optional complete names', () => {
  const config = cleanConfig({ generals: [null, { price: '6666', name: '' }, { price: 0, name: '' },
    generalRule(6666, '马承'), generalRule(6666, '马 承'), generalRule(3888, '')] });
  assert.deepEqual(cleanConfig({ enabled: true }).generals, []);
  assert.deepEqual(config.generals, [{ price: 6666, name: '马 承' }, { price: 3888, name: '' }]);
  const row = product({ name: '马承', price: 6666, count: 1, general: true, owned: false });
  assert.ok(matchesGeneral(row, config.generals[0]));
  for (const changed of [{ name: '界马承' }, { currency: 1 }, { count: 2 }, { general: false }, { owned: true }, { owned: undefined }, { price: 3888 }]) {
    assert.equal(matchesGeneral({ ...row, ...changed }, config.generals[0]), false);
  }
  assert.ok(matchesGeneral({ ...row, name: '杨艳', price: 3888 }, config.generals[1]));
});

test('general price rules participate in the normal purchase loop and avoid another purchase of the same general', async t => {
  const f = fixture(t);
  const first = product({ name: '马承', price: 6666, count: 1, general: true, owned: false });
  const second = product({ name: '杨艳', price: 3888, count: 1, general: true, owned: false, baseId: 12, itemId: 1003 });
  const duplicate = product({ ...first, itemId: 1002 });
  f.setRows([first, duplicate, second, product({ name: '祈福灯', count: 10, price: 6666, itemId: 1004, baseId: 13 })]);
  f.controller.options({ enabled: true, items: { gongxun: false, pifubao: false }, generals: [generalRule(6666, '马承'), generalRule(3888, '')] });
  await flush();
  assert.deepEqual(buys(f), [['buy', first.key]]);
  f.response({ baseId: 11, result: 1 });
  f.advance(3100);
  assert.deepEqual(buys(f), [['buy', first.key], ['buy', second.key]]);
  f.response({ baseId: 12, result: 1 });
  f.advance(3100);
  assert.equal(f.controller.snapshot().rows.find(row => row.key === duplicate.key).state, '已抢到同一武将');
  assert.equal(buys(f).length, 2);
  f.setAccount('42'); f.advance(300);
  assert.deepEqual(f.controller.snapshot().config.generals, []);
});

test('microclient reservation buys only the exact approved general and records unknown charges without repeating', async t => {
  const row = product({ name: '马承', count: 1, price: 6666, general: true, owned: false });
  const target = { id: 'booked', name: row.name, count: row.count, price: row.price, currency: row.currency, startsAt: row.startMs };
  const reservation = { id: 'run', deadline: row.startMs + 180000, targets: [target] };
  const f = fixture(t, new Map(), reservation);
  f.setRows([product({ name: '功勋' }), { ...row, currency: 1 }, { ...row, price: 8888 }, { ...row, startMs: row.startMs - 3600000 }]);
  await flush();
  assert.equal(buys(f).length, 0);
  f.setRows([row, { ...row, key: 'duplicate' }]);
  f.advance(300);
  assert.equal(buys(f).length, 0);
  f.setRows([row]);
  f.advance(300);
  assert.deepEqual(buys(f), [['buy', row.key]]);
  f.advance(181000);
  assert.deepEqual(f.controller.reservationResult().results, [{ id: 'booked', status: 'unconfirmed', detail: '已发出购买请求，游戏未确认结果' }]);
  assert.equal(buys(f).length, 1);
  f.setAccount('42');
  f.advance(300);
  assert.deepEqual(f.controller.reservationResult().results, []);
  assert.equal(buys(f).length, 1);
});

test('seckill: defaults off; custom keywords deduplicate and cap; presets enforce quantity/price/currency', () => {
  assert.equal(cleanConfig().enabled, false); assert.deepEqual(Object.entries(cleanConfig().items).filter(([, v]) => v).map(([key]) => key), ['gongxun', 'pifubao']);
  assert.equal(cleanConfig({ items: { gongxun: false, pifubao: false } }).items.gongxun, false);
  assert.deepEqual(cleanConfig({ custom: [' 毛笔 ', '毛 笔', '', null] }).custom, ['毛 笔']);
  assert.equal(cleanConfig({ custom: Array.from({ length: 30 }, (_, i) => String(i)) }).custom.length, 20);
  for (const [name, kw, count] of [['锦鲤龙珠', '龙珠', 5], ['绘卷毛笔', '毛笔', 3], ['奇珍夺宝券', '奇珍夺宝券', 10], ['夺宝券', '夺宝券', 10]]) {
    assert.equal(matches(product({ name, count }), kw), true); assert.equal(matches(product({ name, count: 1 }), kw), false);
  }
  assert.equal(matches(product({ name: '奇珍夺宝券', count: 10 }), '夺宝券'), false);
  assert.equal(matches(product({ name: '祈福灯', count: 10, price: 6666 }), '祈福灯'), true);
  for (const changes of [{ currency: 1 }, { currency: 3 }, { count: 1 }, { price: 8888 }]) assert.equal(matches(product({ name: '祈福灯', count: 10, price: 6666, ...changes }), '祈福灯'), false);
});
test('seckill: Chinese 0/8/12/19 round boundaries independent of host timezone', () => {
  for (const hour of [0, 8, 12, 19]) { const stamp = Date.parse(`2026-11-14T${String(hour).padStart(2, '0')}:00:00+08:00`); assert.equal(roundStart(stamp + 1), stamp); assert.ok(roundStart(stamp - 1) < stamp); }
});
test('seckill: unknown, expired, zero stock and positive limit full block; zero limit means unlimited', () => {
  const now = Date.parse('2026-11-14T04:00:01Z');
  assert.equal(blocked(product({ limit: 0 }), now), '');
  for (const changes of [{ valid: false }, { stock: 0 }, { bought: 1 }, { endMs: now }]) assert.ok(blocked(product(changes), now));
});
test('seckill: install, panel-less ticks and selected-but-off never query or buy', async t => {
  const f = fixture(t); f.advance(20000); f.controller.options({ items: { huijuanmaobi: true } }); await flush(); assert.deepEqual(f.sent, []);
});
test('seckill: the panel follows valid current and upcoming offers, independent of selection and stock', t => {
  const f = fixture(t);
  for (const [rows, status] of [
    [null, '等待商品列表同步'], [[], '秒杀列表暂无商品'],
    [[product({ valid: false })], '商品数据未就绪'],
    [[product({ endMs: product().startMs + 1000 })], '本场秒杀已结束'],
  ]) {
    f.setRows(rows); f.controller.tick();
    const s = f.controller.snapshot();
    assert.equal(s.hasGoods, false);
    assert.equal(s.status, status);
  }
  const future = product({ startMs: product().startMs + 5000, endMs: product().startMs + 10000 });
  f.setRows([product({ valid: false }), future]); f.controller.tick();
  assert.equal(f.controller.snapshot().hasGoods, true);
  f.advance(9000);
  assert.equal(f.controller.snapshot().hasGoods, false);
  f.setRows([product({ stock: 0 })]); f.controller.tick();
  assert.equal(f.controller.snapshot().hasGoods, true);
  assert.deepEqual(f.sent, []);
});
test('seckill retries a failed preflight and processes an in-flight reply after disabling', async t => {
  const f = fixture(t), key = product().key, send = f.adapter.buy;
  f.adapter.buy = () => { throw new Error('preflight failed'); };
  await f.enable();
  assert.equal(buys(f).length, 0);
  assert.equal(f.storage.get('account:41').records[key]?.pending ?? null, null);
  f.adapter.buy = send;
  f.advance(3000);
  assert.equal(buys(f).length, 1);
  assert.ok(f.storage.get('account:41').records[key].pending);
  f.controller.options({ enabled: false });
  f.response({ baseId: 11, result: 2 });
  assert.equal(f.storage.get('account:41').records[key].pending, null);
});
test('seckill: future targets wait; available targets beat future ones; exact native row is sent', async t => {
  const f = fixture(t), future = product({ itemId: 1002, startMs: Date.parse('2026-11-14T05:00:00Z') });
  f.setRows([future, product()]); await f.enable(); assert.deepEqual(buys(f), [['buy', product().key]]);
  f.response({ baseId: 11, result: 1 }); f.advance(3100); assert.equal(buys(f).length, 1);
  f.advance(3600000); assert.equal(buys(f).length, 2);
});
test('seckill: matching result alone confirms success; unrelated and malformed replies ignored; cooldown 3 seconds', async t => {
  const f = fixture(t); f.setRows([product(), product({ actId: 3, itemId: 1002, baseId: 12 })]); await f.enable();
  f.response({ baseId: 999, result: 1 }); f.response({ baseId: 11, result: '1' }); assert.match(f.controller.snapshot().rows[0].state, /等待/);
  f.response({ baseId: 11, result: 1 }); assert.equal(f.controller.snapshot().rows[0].state, '本场已抢到');
  f.advance(2999); assert.equal(buys(f).length, 1); f.advance(1); assert.equal(buys(f).length, 2);
});
test('seckill: a missing reply leaves the next distinct item eligible on the next poll, even within one activity', async t => {
  const f = fixture(t), endMs = product().startMs + 1600;
  const first = product({ name: '功勋', endMs }), second = product({ name: '皮肤包', itemId: 1002, baseId: 12, endMs });
  f.setRows([first, second]);
  await f.enable({});
  f.controller.refresh(); f.advance(299);
  assert.deepEqual(buys(f), [['buy', first.key]]);
  f.advance(1);
  assert.deepEqual(buys(f), [['buy', first.key], ['buy', second.key]]);
  f.response({ baseId: second.baseId, result: 1 });
  f.advance(900);
  assert.match(f.controller.snapshot().rows[0].state, /未确认/);
  assert.equal(f.controller.snapshot().rows[1].state, '本场已抢到');
  assert.equal(f.sent.filter(([type, key]) => type === 'stock' && key === first.key).length, 2);
  f.response({ baseId: first.baseId, result: 1 });
  f.advance(31000);
  assert.deepEqual(f.controller.snapshot().rows.map(row => row.state), ['本场已抢到', '本场已抢到']);
  assert.equal(buys(f).length, 2);
});
test('seckill: a failed first item lets a new item through before retrying', async t => {
  const f = fixture(t), first = product(), second = product({ itemId: 1002, baseId: 12 });
  f.setRows([first, second]); await f.enable();
  f.response({ baseId: first.baseId, result: 0 });
  f.advance(300);
  assert.deepEqual(buys(f), [['buy', first.key], ['buy', second.key]]);
  f.advance(300);
  assert.deepEqual(buys(f).at(-1), ['buy', first.key]);
  assert.equal(f.storage.get('account:41').records[first.key].attempts, 2);
});
test('seckill: stock recheck errors do not block an unrelated offer or release an uncertain debit', async t => {
  const f = fixture(t), first = product(), duplicate = product({ actId: 3, itemId: 1002 });
  const other = product({ actId: 4, itemId: 1003, baseId: 12, startMs: first.startMs + 2200 });
  f.setRows([first, duplicate, other]); await f.enable();
  const stock = f.adapter.stock;
  f.adapter.stock = row => { if (row.key === first.key) throw new Error('first stock unavailable'); stock(row); };
  f.advance(1200);
  assert.deepEqual(buys(f), [['buy', first.key], ['buy', other.key]]);
  assert.ok(f.errors.some(message => message.includes('first stock unavailable')));
  assert.match(f.controller.snapshot().rows[1].state, /同一物品.*未确认/);
  f.advance(31000);
  assert.equal(buys(f).length, 2);
});
test('seckill: two reservations keep separate results if the first never replies', async t => {
  const first = trial(21, '孙翎鸾'), second = trial(22, '谋张星彩');
  const targets = [first, second].map(row => ({ id: String(row.baseId), name: row.name, count: row.count,
    price: row.price, currency: row.currency, startsAt: row.startMs }));
  const f = fixture(t, new Map(), { id: 'pair', targets, deadline: first.startMs + 2000 });
  f.setRows([first, second]); await flush();
  f.advance(300);
  assert.deepEqual(buys(f), [['buy', first.key], ['buy', second.key]]);
  second.bought++;
  f.advance(300);
  assert.deepEqual(f.controller.reservationResult().results.map(row => row.id), ['22']);
  f.advance(1600);
  assert.deepEqual(f.controller.reservationResult().results.map(row => [row.id, row.status]), [['21', 'unconfirmed'], ['22', 'success']]);
  assert.equal(buys(f).length, 2);
});
test('seckill: explicit failures use three attempts per round, wait 30 seconds, cap nine even after reload', async t => {
  const f = fixture(t); await f.enable();
  for (let i = 1; i <= 9; i++) {
    assert.equal(buys(f).length, i); f.response({ baseId: 11, result: 0 });
    if (i < 9) { f.advance(i % 3 ? 299 : 29999); assert.equal(buys(f).length, i); f.advance(1); }
  }
  f.advance(60000); assert.equal(buys(f).length, 9); assert.equal(f.controller.snapshot().rows[0].state, '已试满 3×3 次');
  f.scope.dispose(); const g = fixture(t, f.storage); await flush(); g.advance(31000); assert.equal(buys(g).length, 0);
});
test('seckill: timeout never assumes failure or blindly repeats a debit; persisted request survives reload', async t => {
  const f = fixture(t); await f.enable(); f.advance(1201); f.advance(60000); assert.equal(buys(f).length, 1); assert.match(f.controller.snapshot().rows[0].state, /未确认/);
  f.scope.dispose(); const g = fixture(t, f.storage); await flush(); g.advance(5000); assert.equal(buys(g).length, 0);
  g.rows()[0].bought = 1; g.advance(300); assert.equal(g.controller.snapshot().rows[0].state, '本场已抢到');
});
test('seckill: stock follows the order, quick checks back off, refresh checks immediately without a second debit', async t => {
  const f = fixture(t); await f.enable();
  assert.deepEqual(f.sent.map(r => r[0]), ['list', 'buy', 'stock']);
  const count = () => f.sent.filter(r => r[0] === 'stock').length;
  f.advance(1200); assert.equal(count(), 2);
  f.advance(3000); assert.equal(count(), 3);
  f.advance(1500); f.controller.refresh(); assert.equal(count(), 4);
  f.controller.refresh(); assert.equal(count(), 4);
  f.advance(30000); const n = count();
  for (let i = 0; i < 90; i++) f.advance(300);
  assert.equal(count(), n); assert.equal(buys(f).length, 1);
});
test('seckill: one activity check covers multiple pending items even when removed; only exact personal count confirms', async t => {
  const f = fixture(t), one = product(), two = product({ baseId: 12, itemId: 1002 });
  f.setRows([one, two]); await f.enable(); f.advance(300);
  f.setRows([]); f.advance(1600);
  assert.equal(f.sent.filter(r => r[0] === 'stock').length, 3);
  f.response({ counts: [{ key: product({ startMs: one.startMs + 1 }).key, bought: 1 }, { key: one.key, bought: 0 }] });
  assert.ok(f.storage.get('account:41').records[one.key].pending);
  f.response({ counts: [{ key: one.key, bought: 1 }] });
  const saved = f.storage.get('account:41').records;
  assert.equal(saved[one.key].done, true); assert.ok(saved[two.key].pending);
  f.advance(3000); assert.equal(buys(f).length, 2);
});
test('seckill: reconcile personal count when disabled, never send queries or retry on stock error', async t => {
  const f = fixture(t); f.adapter.stock = () => { throw new Error('stock failed after buy'); };
  await f.enable(); assert.equal(buys(f).length, 1); assert.match(f.controller.snapshot().error, /stock failed/);
  f.controller.options({ enabled: false }); const n = f.sent.length;
  f.rows()[0].bought++; f.advance(3500);
  assert.equal(f.controller.snapshot().rows[0].state, '本场已抢到'); assert.equal(f.sent.length, n);
});
test('seckill: recover a saved missing offer without fabricating success; stale account and stale action rejected', async t => {
  const f = fixture(t); await f.enable(); f.setRows([]); f.advance(16000);
  const [order] = f.controller.snapshot().unresolved;
  assert.match(order.label, /绘卷毛笔/);
  f.setAccount('42'); f.controller.resolve(order, 'skip'); assert.equal(f.controller.snapshot().unresolved.length, 0);
  assert.ok(f.storage.get('account:41').records[order.key].pending);
  f.setAccount('41'); f.advance(300);
  f.controller.resolve(order, 'skip');
  assert.equal(f.controller.snapshot().unresolved.length, 0);
  f.scope.dispose();
  const g = fixture(t, f.storage); await flush(); g.advance(22000);
  assert.equal(buys(g).length, 0); assert.match(g.controller.snapshot().rows[0].state, /跳过/);
  assert.equal(f.storage.get('account:41').records[order.key].done, false);
  g.setRows([product({ actId: 3 })]); g.advance(300);
  assert.equal(buys(g).length, 1);
  g.advance(16000); const [next] = g.controller.snapshot().unresolved;
  g.controller.resolve(next, 'retry'); g.advance(300);
  assert.equal(buys(g).length, 2);
  g.advance(16000); g.controller.resolve(next, 'retry'); g.advance(300);
  assert.equal(buys(g).length, 2);
});
test('seckill: manual recovery rechecks personal count and keeps the lock on save failure', async t => {
  const f = fixture(t); await f.enable(); f.advance(16000);
  const [order] = f.controller.snapshot().unresolved;
  const save = f.settings.set; f.settings.set = () => { throw new Error('quota'); };
  f.controller.resolve(order, 'retry'); f.advance(300);
  assert.equal(buys(f).length, 1); assert.equal(f.controller.snapshot().unresolved.length, 1);
  f.settings.set = save; f.rows()[0].bought++;
  f.controller.resolve(order, 'retry'); f.advance(4000);
  assert.equal(buys(f).length, 1); assert.equal(f.controller.snapshot().rows[0].state, '本场已抢到');
});
test('seckill: old v1 orders are silent on reload and manual refresh, never block a later same-item sale', async t => {
  const today = product({ startMs: Date.parse('2026-11-14T04:01:00Z') });
  const old = product({ actId: 8, startMs: today.startMs - 7 * 86400000 });
  const prior = { attempts: 1, pending: { at: old.startMs + 1000, bought: 0 } };
  const storage = new Map([['account:41', { v: 1, config: { enabled: true, items: { huijuanmaobi: true } }, records: { [old.key]: prior } }]]);
  const f = fixture(t, storage); f.setRows([today]); await flush();
  f.controller.refresh(); f.advance(3000);
  assert.match(f.controller.snapshot().status, /等待开抢/);
  assert.deepEqual(f.controller.snapshot().unresolved, []);
  assert.equal(f.sent.filter(r => r[0] === 'stock').length, 0);
  f.advance(56000);
  assert.deepEqual(buys(f), [['buy', today.key]]);
  assert.ok(storage.get('account:41').records[old.key].pending);
  f.response({ baseId: today.baseId, result: 1 });
  f.advance(4000);
  assert.doesNotMatch(f.controller.snapshot().status, /未确认|核实/);
  assert.equal(storage.get('account:41').records[today.key].done, true);
  assert.ok(storage.get('account:41').records[old.key].pending);
});
test('seckill: expired orders leave the live queue after the grace period; refresh never probes them', async t => {
  const f = fixture(t), first = product({ endMs: product().startMs + 3000 });
  f.setRows([first]); await f.enable(); f.advance(3000); f.setRows([]); f.advance(60000);
  const n = f.sent.filter(r => r[0] === 'stock').length;
  f.controller.refresh(); f.advance(31000);
  assert.equal(f.sent.filter(r => r[0] === 'stock').length, n);
  assert.equal(f.controller.snapshot().status, '秒杀列表暂无商品');
  assert.deepEqual(f.controller.snapshot().unresolved, []);
  const next = product({ actId: 4, startMs: first.endMs });
  f.setRows([next]); f.advance(300);
  assert.deepEqual(buys(f), [['buy', first.key], ['buy', next.key]]);
});
test('seckill: stop automatic polling after one minute without unlocking the original or overlapping offer', async t => {
  const f = fixture(t); await f.enable();
  f.advance(61000); f.advance(60000);
  assert.equal(f.sent.filter(r => r[0] === 'stock').length, 1);
  f.setRows([product({ actId: 3 })]); f.advance(60000); f.controller.refresh();
  assert.equal(f.sent.filter(r => r[0] === 'stock').length, 1);
  assert.match(f.controller.snapshot().rows[0].state, /同一物品/);
  f.setRows([product()]); f.advance(300);
  assert.match(f.controller.snapshot().rows[0].state, /未确认/);
  assert.equal(buys(f).length, 1);
});
test('seckill: same-base future activity cannot consume an earlier unconfirmed purchase', async t => {
  const f = fixture(t); f.setRows([product(), product({ actId: 3, itemId: 1002 })]); await f.enable(); f.advance(16000);
  f.response({ baseId: 11, result: 1 }); f.advance(300); assert.equal(buys(f).length, 1); assert.match(f.controller.snapshot().rows[0].state, /未确认/);
});
test('seckill: stock count increment confirms without reply; done survives row rebuild, new round and reload', async t => {
  const f = fixture(t); await f.enable(); f.setRows([product({ bought: 1, limit: 0 })]); f.advance(300); assert.equal(f.controller.snapshot().rows[0].state, '本场已抢到');
  f.advance(8 * 3600000); assert.equal(buys(f).length, 1);
  f.scope.dispose(); const g = fixture(t, f.storage); await flush(); g.advance(4000); assert.equal(buys(g).length, 0);
});
test('seckill: cross-round list refresh and 10-second supplement occur without incoming events', async t => {
  const f = fixture(t); await f.enable(); const initial = f.sent.filter(s => s[0] === 'list').length;
  f.advance(8 * 3600000); assert.equal(f.sent.filter(s => s[0] === 'list').length, initial + 1);
  f.advance(10000); assert.equal(f.sent.filter(s => s[0] === 'list').length, initial + 2);
});
test('seckill: changed product signature resets failures; unchanged stock updates do not reset attempts', async t => {
  const f = fixture(t); await f.enable(); f.response({ baseId: 11, result: 0 }); f.rows()[0].stock--; f.advance(300); assert.equal(buys(f).length, 2);
});
test('seckill: account switch defaults off and clears private UI; return restores that account only', async t => {
  const f = fixture(t); await f.enable(); f.setAccount('42'); f.advance(300); assert.equal(f.controller.snapshot().config.enabled, false);
  f.response({ baseId: 11, result: 1 }); assert.equal(buys(f).length, 1); f.setAccount('41'); f.advance(300); assert.match(f.controller.snapshot().rows[0].state, /等待/);
});
test('seckill: disabling/disposing prevents queries, writes and async preparation from triggering business requests', async t => {
  const f = fixture(t); let resolve; f.adapter.prepare = () => new Promise(r => { resolve = r; });
  f.controller.options({ enabled: true, items: { huijuanmaobi: true } }); await flush(); f.scope.dispose(); resolve(); await flush(); f.advance(100000); assert.deepEqual(f.sent, []);
});
test('seckill: manual priority precedes presets; cancellation pauses for ten minutes', async t => {
  const f = fixture(t), second = product({ actId: 3, itemId: 1002, name: '其它物品', baseId: 12 }); f.setRows([product(), second]);
  f.controller.manual(second.key); await f.enable(); assert.equal(buys(f)[0][1], second.key);
  f.controller.manual(second.key); f.response({ baseId: 12, result: 0 }); f.advance(599999); assert.equal(buys(f).length, 1); f.advance(1); assert.equal(buys(f).length, 2);
});
test('seckill: purchase exception retains complete diagnostic and does not repeat', async t => {
  const f = fixture(t); await f.enable(); f.response({ baseId: 11, result: 0 });
  f.adapter.buy = () => { throw new Error('fixture purchase error with full details'); }; f.advance(300); assert.match(f.controller.snapshot().error, /fixture purchase error with full details/);
});
test('seckill: storage failure before sending prevents purchase', async t => {
  const f = fixture(t); f.settings.set = () => { throw new Error('fixture quota failure'); }; await f.enable(); assert.deepEqual(buys(f), []); assert.match(f.controller.snapshot().error, /fixture quota failure/);
});
test('seckill: unresolved removed activity blocks same-base future purchases', async t => {
  const f = fixture(t); await f.enable(); f.setRows([product({ actId: 3, itemId: 1002 })]); f.advance(18000); assert.equal(buys(f).length, 1);
});
test('seckill: unique obfuscated native method accepted; ambiguous candidates rejected; no getter scans', () => {
  const calls = [];
  class Manager { tt(goods, id) { const p = { newSecKill_baseID: id, newSecKill_ItemID: goods.itemId, GoodsCount: 1 }; calls.push(p); } }
  const m = new Manager(); Object.defineProperty(m, 'trap', { get() { throw new Error('must not enumerate getters'); } });
  purchaseMethod(m)({ itemId: 11 }, 42); assert.deepEqual(calls[0], { newSecKill_baseID: 42, newSecKill_ItemID: 11, GoodsCount: 1 });
  m.other = function() { return { newSecKill_baseID: 1, newSecKill_ItemID: 2, GoodsCount: 1 }; }; assert.equal(purchaseMethod(m), null);
});
test('seckill: native adapter gets existing manager by event caller, expands official goods config and removes subscriptions', t => {
  const scope = new ResourceScope(); t.after(() => scope.dispose()); let calls = 0;
  const g = { itemId: 1, baseId: 11, count: 3, price: 100, price_type: 2, StockNow: 2, StockTotal: 2, LimitSelfCount: 0, limitSumCount: 0 };
  const activity = { ActID: 2, BuyTime: 100, BuyEndTime: 200, GoodsDataDic: { datum: [g], getNumberKey: () => g } };
  const m = { CurrentSecKills: [activity], SendNewSecKillInfoReq() {}, ReqBuySeckillGoods(goods, id) { assert.equal(goods, g); assert.equal(id, 2); calls++; } };
  const proxy = { _events: { decodeClientNewSeckillInfoRep: { caller: m } }, on() { calls++; }, off() { calls--; } };
  const adapter = createNativeAdapter({ scope, game: { getSelf: () => ({ ClientId: 41 }), getClass: name => name === 'TimerManager' ? { LocalStaticServerTime: 101 } : null, getServerProxy: () => proxy,
    getConfigData: () => ({ root: { abbreviation: { field: [{ Short: 'a', Long: 'ID' }, { Short: 'b', Long: 'name' }] }, goodslist: { goods: [{ a: 11, b: '毛笔' }] } } }) } });
  assert.equal(adapter.account(), '41'); const row = adapter.rows()[0]; assert.equal(row.valid, true); assert.equal(row.name, '毛笔'); adapter.buy(row); assert.equal(calls, 1);
  const off = adapter.subscribe(() => {}); assert.equal(calls, 4); off(); assert.equal(calls, 1);
});
