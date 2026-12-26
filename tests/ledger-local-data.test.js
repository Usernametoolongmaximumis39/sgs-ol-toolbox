import test from 'node:test';
import assert from 'node:assert/strict';
import { backupRecords, sharedRecords } from '../src/shared/records/local-data.js';
import { vaultRecords } from '../src/core/sync-vault-records.js';
import { observedLedgerEvents } from '../src/shared/ledger-sync-records.js';
import { sideOf, sideName } from '../src/plugins/appearances/groups.js';
import { MODES } from '../src/shared/match-sync-records.js';
import { hint, item, now, prayer, removed } from './fixtures/ledger-sync.js';

const gameId = '18446744073709551615';
const frame = { id: 'frame-a', mode: 26, time: now - 10000, general: [2, 1], selected: [1], position: 4 };
const match = { id: frame.id, mode: 26, gameId, time: frame.time, endedAt: now, general: [1], result: 0, duration: 10 };
const battle = { schema: 1, format: 'sgs-toolbox-appearances-v1', accountId: '41', records: [frame], matches: [match] };
const ledger = { schema: 1, account: { id: '41', nickname: '演练' }, records: [{ ...hint, account: '41' }] };

test('local ledger preserves signed amounts, explicit zero and gaps, without double-counting linked rewards', () => {
  const { stream, owner, label, rows } = backupRecords({ ...ledger, records: [
    ...ledger.records, { ...prayer, at: now + 1, account: '41' },
    { ...hint, id: 'debit', account: '41', at: now - 1, items: [{ ...item, delta: -1, after: 0 }] },
    { id: 'gap', account: '41', at: now - 2, kind: 'notice', items: [], source: '记录缺口', note: '期间收支可能不完整' },
  ] });
  assert.equal(stream, 'events');
  assert.equal(owner, '41');
  assert.equal(label, '演练 · 41');
  assert.equal(rows[0].prayer.times, 50);
  assert.deepEqual(rows.flatMap(row => row.items), [item, { ...item, delta: -1, balance: 0 }]);
  assert.equal(rows[3].note, '期间收支可能不完整');
});

test('backup links frames by record ID while preserving frame-only rows, unknown results and long IDs', () => {
  const { stream, rows } = backupRecords({ ...battle, names: { 1: '刘备' },
    records: [frame, { ...frame, id: 'frame-b', selected: null }],
    matches: [match, { ...match, gameId: undefined, observedGameId: '42', id: 'orphan', result: null, endedAt: now - 5 }] });
  assert.equal(stream, 'matches');
  assert.equal(rows.length, 3);
  assert.equal(rows[0].gameId, gameId);
  assert.equal(rows[0].sideId, 'first');
  assert.deepEqual(rows[0].generalIds, [1]);
  assert.deepEqual(rows[0].frame, ['武将 #2', '刘备']);
  assert.equal(rows[1].gameIdSource, 'settlement');
  assert.equal(rows[1].frame, null);
  assert.equal(rows[1].result, null);
  assert.equal(rows[2].frameOnly, true);
  assert.equal(rows[2].frameAt, frame.time);
  assert.equal(rows[2].endedAt, null);
  assert.equal(rows[2].result, null);
  assert.deepEqual(rows[2].generals, []);
  assert.deepEqual(backupRecords({ ...battle, matches: undefined }).rows[0].generalIds, frame.selected);
});

test('mode and side labels follow plugin conventions and never use a protocol seat as play order', () => {
  for (const mode of [26, 35, 44]) for (const n of [null, 1, 2, 3, 4]) {
    const record = { ...match, mode, seat: 1, figure: n, position: n };
    const [row] = backupRecords({ ...battle, records: [], matches: [record] }).rows;
    assert.equal(row.mode, MODES[mode]);
    assert.equal(row.sideId, sideOf(record));
    assert.equal(row.side, sideName(mode, sideOf(record)));
  }
});

test('public vault projection resolves nested frames and separates overlaps without exposing private metadata', () => {
  const shared = vaultRecords({
    ledger: { profile: { name: 'private' }, names: { 1: 'private' }, events: [
      { ...hint, note: 'private', items: [{ ...item, name: '加密前历史演练物品', delta: 7 }] },
      { ...prayer, rewards: [{ ...item, name: 'private' }] }, removed,
      { ...hint, id: 'a' }, { ...hint, id: 'b', session: 'another-session' },
    ] },
    preferences: { theme: 'private' },
    matches: [{ gameId, mode: 35, figure: 3, endedAt: now, duration: 10, general: [1], result: 255,
      frame: { time: frame.time, general: frame.general } }],
  });
  const data = sharedRecords(shared, observedLedgerEvents);
  assert.deepEqual(data.review.map(row => row.id), ['a', 'b']);
  assert.deepEqual(data.events.map(row => row.id), [hint.id, prayer.id]);
  assert.equal(data.events[0].items[0].name, '加密前历史演练物品');
  assert.equal(data.matches[0].gameId, gameId);
  assert.equal(data.matches[0].side, '农民');
  assert.deepEqual(data.matches[0].frameIds, [2, 1]);
  assert.doesNotMatch(JSON.stringify(data), /private|session/);
});

test('unsupported, mixed-owner, duplicate and corrupt imports fail before any results are returned', () => {
  assert.throws(() => backupRecords({ ...ledger, schema: 2 }), /备份/);
  assert.throws(() => backupRecords({ ...ledger, records: [{ ...hint, account: '42' }] }), /账号/);
  assert.throws(() => backupRecords({ ...battle, records: [{ ...frame, account: '45' }] }), /账号/);
  assert.throws(() => backupRecords({ ...battle, records: [frame, frame] }), /重复/);
  assert.throws(() => backupRecords({ ...battle, matches: [{ ...match, gameId: Number(gameId) }] }), /对局编号/);
  assert.throws(() => backupRecords({ ...battle, matches: [{ ...match, mode: 35 }] }), /模式/);
  assert.throws(() => backupRecords({ ...ledger, records: [{ ...hint, account: '41', items: [{ ...item, delta: '1' }] }] }), /数量/);
});
