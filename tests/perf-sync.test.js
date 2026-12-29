import assert from 'node:assert/strict';
import test from 'node:test';
import { createDevLedgerSync } from '../src/core/dev-appearance-sync.js';
import { applySyncChangePage } from '../src/core/sync-change-cache.js';
import { ResourceScope } from '../src/core/resources.js';
import { createLedgerSync } from '../src/plugins/ledger/sync.js';
import { balance, hint, item, now } from './fixtures/ledger-sync.js';

const cursor = seq => ({ epoch: 'a'.repeat(43), seq });
const snapshot = events => ({ matches: [], ledger: { events, eventVersion: null, balances: [balance] } });
const change = (history, seq, record) => applySyncChangePage(history, cursor(seq - 1),
  { cursor: cursor(seq), more: false, records: [record] }).history;

test('ledger detail pages reuse confirmed events but refresh balances and expiration', async t => {
  let time = now;
  t.mock.method(Date, 'now', () => time);
  const events = Object.freeze([Object.freeze({ ...hint }), { ...hint, id: 'in-review', review: true }]);
  let history = snapshot(events);
  const sync = createDevLedgerSync({}, {}, { history: async () => history });
  const first = await sync.readHistory('41');
  assert.deepEqual(first.events.map(row => row.id), [hint.id]);
  const knot = { id: 123, name: '如意结', count: 3, at: now, expiresAt: now + 5000 };
  const updated = { ...balance, count: 17 };
  history = change(history, 1, ['ledger', 'details', { balances: [updated, knot] }]);
  assert.equal(history.ledger.events, events);
  const next = await sync.readHistory('41');
  assert.equal(next.events, first.events);
  assert.deepEqual(next.balances, [updated, knot]);
  time = knot.expiresAt;
  assert.deepEqual((await sync.readHistory('41')).balances, [updated]);
});

test('changes, deletions and replacement snapshots with matching versions cannot reuse old ledger rows', async () => {
  let history = snapshot([hint]);
  const other = snapshot([{ ...hint, id: 'different-account' }]);
  const sync = createDevLedgerSync({}, {}, { history: async id => id === '41' ? history : other });
  const first = await sync.readHistory('41');
  assert.deepEqual((await sync.readHistory('42')).events.map(row => row.id), ['different-account']);
  history = snapshot([{ ...hint, id: 'reconnected' }]);
  assert.deepEqual((await sync.readHistory('41')).events.map(row => row.id), ['reconnected']);
  history = change(history, 1, ['event', 'reconnected', { ...hint, items: [{ ...item, delta: 10 }] }]);
  const corrected = await sync.readHistory('41');
  assert.equal(corrected.events[0].items[0].delta, 10);
  history = change(history, 2, ['event', 'reconnected', null]);
  assert.deepEqual((await sync.readHistory('41')).events, []);
  assert.equal(first.events[0].items[0].delta, item.delta);
});

test('the ledger plugin projects private copies and leaves cached confirmed events intact', async t => {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  let history = snapshot([hint]);
  const transport = createDevLedgerSync({}, { cacheKey: id => id }, { canUpload: () => true, history: async () => history });
  const plugin = createLedgerSync({ scope, devLedgerSync: transport }, () => '41', () => {});
  const first = await transport.readHistory('41');
  await plugin.readCloud('41');
  const [row] = plugin.events();
  assert.notEqual(row, first.events[0]);
  assert.notEqual(row.items[0], first.events[0].items[0]);
  row.items[0].delta = 50;
  plugin.events().pop();
  history = change(history, 1, ['ledger', 'details', { balances: [] }]);
  await plugin.readCloud('41');
  assert.equal(plugin.events()[0].items[0].delta, item.delta);
  assert.equal(first.events[0].items[0].delta, item.delta);
});
