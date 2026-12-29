import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { filterRecords } from '../src/plugins/ledger/model.js';
import { openDesk } from '../src/shared/records/desk.js';
import { createRecordNameMatcher } from '../src/shared/record-preview.js';

function countConversions(t) {
  const conversions = new Map();
  const lower = String.prototype.toLocaleLowerCase;
  t.mock.method(String.prototype, 'toLocaleLowerCase', function (...args) {
    if (args[0] === 'zh-CN') conversions.set(String(this), (conversions.get(String(this)) || 0) + 1);
    return lower.apply(this, args);
  });
  return name => conversions.get(name) || 0;
}

test('record searches memoize positive and negative matches per query, with a bounded fallback', t => {
  const count = countConversions(t);
  const matches = createRecordNameMatcher('sp');
  for (let i = 0; i < 100; i++) {
    assert.ok(matches('SP赵云'));
    assert.ok(!matches('赵云'));
  }
  assert.equal(count('SP赵云'), 1);
  assert.equal(count('赵云'), 1);
  for (let i = 2; i < 4096; i++) matches('物品' + i);
  assert.ok(matches('新SP武将'));
  assert.ok(matches('新SP武将'));
  assert.equal(count('新SP武将'), 2);
  assert.ok(!createRecordNameMatcher('abc')('SP赵云'));
  assert.equal(count('SP赵云'), 2);
});

test('ledger search preserves complete rows, prayer rewards, exact IDs and scope filters', t => {
  const count = countConversions(t);
  const items = [{ id: 41, name: '如意结' }, { id: 42, name: '元宝' }];
  const goods = { at: 20, kind: 'goods', session: 'a', items };
  const prayer = { at: 21, kind: 'prayer', session: 'a', items: [], rewards: [{ id: 43, name: '如意结' }],
    prayer: { name: 'SP祈愿', itemId: 44 } };
  const reward = { ...goods, at: 22, source: 'DbsCcUserGoodshintNtf', type: 2010 };
  const other = { ...goods, session: 'b' };
  const rows = [goods, prayer, reward, other];
  assert.deepEqual(filterRecords(rows, { item: '结' }), rows);
  assert.equal(count('如意结'), 1);
  assert.deepEqual(filterRecords(rows, { item: '41', to: 20, session: 'a' }), [goods]);
  assert.deepEqual(filterRecords(rows, { item: '4' }), []);
  assert.deepEqual(filterRecords(rows, { item: '43' }), [prayer]);
  assert.deepEqual(filterRecords(rows, { item: '44' }), [prayer]);
  assert.deepEqual(filterRecords(rows, { item: 'sp' }), [prayer]);
  assert.deepEqual(filterRecords(rows, { item: '结', kind: 'prayer', from: 21 }), [prayer, reward]);
  assert.deepEqual(filterRecords(rows), rows);
});

test('local desk reuses names for frames and ledger items without changing totals or result scope', async t => {
  const { window } = new JSDOM('<section id="desk"></section><div id="error"></div>');
  window.HTMLDialogElement.prototype.close = () => {};
  Object.assign(globalThis, {
    document: window.document,
    matchMedia: query => ({ matches: query.includes('min-width'), addEventListener() {}, removeEventListener() {} }),
    ResizeObserver: class { observe() {} disconnect() {} },
  });
  let desk, result;
  t.after(() => {
    desk?.dispose();
    window.close();
    for (const key of ['document', 'matchMedia', 'ResizeObserver']) delete globalThis[key];
  });
  const matches = Array.from({ length: 3 }, (_, i) => ({
    gameId: String(12340 + i), mode: '排位赛', modeId: 26, endedAt: i + 1, result: 0,
    generals: ['刘备'], generalIds: [1], frame: ['刘备', 'SP赵云'], frameIds: [1, 2],
  }));
  const items = [{ id: 11, name: '如意结', delta: 1 }, { id: 12, name: '元宝', delta: -2 }];
  const events = [{ at: 1, items, kind: 'goods' }, { at: 2, items, kind: 'goods' }];
  desk = openDesk({ records: { matches, events }, start: 'matches', draw: data => { result = data; } });
  const find = async query => {
    document.getElementById('search').value = query;
    result = undefined;
    desk.reload();
    await Promise.resolve();
    assert.ok(result, document.getElementById('error').textContent);
    assert.equal(document.getElementById('error').textContent, '');
    return result;
  };
  const count = countConversions(t);
  const battle = await find(' sp ');
  assert.equal(battle.count, 3);
  assert.deepEqual(battle.statistics.map(({ id, played }) => [id, played]), [[1, 3]]);
  for (const name of ['排位赛', '刘备', 'SP赵云']) assert.equal(count(name), 1);
  assert.equal((await find('2')).count, 3);
  assert.equal((await find('1234')).count, 0);
  assert.deepEqual((await find('12341')).rows, [matches[1]]);
  document.querySelector('[data-stream="events"]').click();
  const ledger = await find('如意');
  assert.equal(count('如意结'), 1);
  assert.deepEqual(ledger.rows, [events[1], events[0]]);
  assert.deepEqual(ledger.amounts.map(({ id, income, expense }) => [id, income, expense]), [[11, 2, 0], [12, 0, 4]]);
  assert.equal((await find('不存在')).count, 0);
  assert.equal((await find('')).count, 2);
});
