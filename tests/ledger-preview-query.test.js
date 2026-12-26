import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { startAppearanceSync } from '../tools/appearance-sync.mjs';
import { recordStyles } from '../src/shared/records/styles.js';
import { hint, item, now } from './fixtures/ledger-sync.js';

const account = 'a'.repeat(64);

async function preview(t) {
  const dir = await mkdtemp(join(tmpdir(), 'sgs-ledger-preview-')), file = join(dir, 'store.json');
  const server = await startAppearanceSync({ port: 0, file, catalogue: new Map() });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    for (const suffix of ['', '.tmp', '.ledger', '.ledger.tmp']) await rm(file + suffix, { force: true });
    await rmdir(dir);
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (path, body) => fetch(base + path, {
    method: 'POST', body: JSON.stringify({ account, ...body }),
    headers: { 'Content-Type': 'application/json', Origin: path === '/ledger/read' ? base : 'https://web.sanguosha.com' },
  });
  async function read(filters) {
    const response = await post('/ledger/read', filters);
    assert.equal(response.status, 200);
    return response.json();
  }
  return { base, post, read };
}

test('ledger preview serves the page and its local ES modules under the same origin policy', async t => {
  const { base } = await preview(t);
  for (const asset of ['', 'preview.css', 'preview.js', 'desk.js', 'excel.js', 'workbook.js', 'record-preview.js']) {
    const url = base + '/ledger/' + asset;
    const reply = await fetch(url);
    assert.equal(reply.status, 200, asset);
    const mime = asset.endsWith('.js') ? 'text/javascript' : asset ? 'text/css' : 'text/html';
    assert.equal(reply.headers.get('content-type').split(';')[0], mime);
    assert.equal(reply.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.equal(reply.headers.get('cache-control'), 'no-store');
    const folder = asset === 'record-preview.js' ? '../src/shared/' :
      ['desk.js', 'excel.js', 'workbook.js'].includes(asset) ? '../src/shared/records/' : '../tools/ledger-preview/';
    const expected = asset === 'preview.css' ? recordStyles : await readFile(new URL(folder + (asset || 'index.html'), import.meta.url), 'utf8');
    assert.equal(await reply.text(), expected);
    if (asset === 'preview.css') assert.match(expected, /\.dense\s+\.results\b/);
    assert.equal((await fetch(url, { headers: { Origin: 'https://web.sanguosha.com' } })).status, 403);
  }
});

test('battle preview sorts and summarizes the complete selection before paging and exporting', async t => {
  const { post, read } = await preview(t);
  const matches = Array.from({ length: 240 }, (_, i) => {
    const endedAt = now - i * 300000, duration = 1 + (i * 37) % 240;
    return {
      gameId: String(18446744073709551615n - BigInt(i)), endedAt, duration, rawGroup: 3,
      ...(i % 2 ? { mode: 35, rawMode: 148, figure: 3 } : { mode: 26, rawMode: 132, position: 4 }),
      result: [0, 1, 255][i % 3], general: [5], frame: { time: endedAt - duration * 1000, general: [3, 5] },
    };
  });
  const upload = await post('/appearances/sync', { matches, names: { 3: '关羽', 5: '刘备' }, uploadOnly: true });
  assert.equal(upload.status, 200);
  const battles = filters => read({ stream: 'matches', ...filters });
  const ids = rows => rows.map(row => row.gameId);
  const initial = await battles();
  assert.deepEqual(ids(initial.rows), ids(matches.slice(0, 30)));
  assert.equal(initial.summary.matches, 240);
  assert.equal(initial.summary.frames, 240);
  // The same played general is counted separately per mode. The other candidate never played.
  assert.deepEqual(initial.statistics, ['排位赛', '斗地主'].map(mode => ({
    mode, id: 5, name: '刘备', played: 120, wins: 40, losses: 40, draws: 40, unknown: 0,
  })));
  const shortest = [...matches].sort((a, b) => a.duration - b.duration);
  for (const [order, ordered] of [
    ['newest', matches], ['oldest', matches.toReversed()], ['shortest', shortest], ['longest', shortest.toReversed()],
  ]) for (const pageSize of [30, 100, 200]) {
    const page = await battles({ order, pageSize, page: 2 });
    assert.equal(page.count, matches.length);
    assert.equal(page.pages, Math.ceil(matches.length / pageSize));
    assert.equal(page.page, 2);
    assert.deepEqual(ids(page.rows), ids(ordered.slice(pageSize, 2 * pageSize)), order + ' ' + pageSize);
  }

  const query = matches[0].gameId;
  assert.deepEqual(ids((await battles({ query })).rows), [query]);
  assert.equal((await battles({ query: query.slice(0, -1) })).count, 0);
  const filter = { query: '关羽', battle: { mode: 35, result: 'loss', side: 'farmer', frame: 'with' },
    page: 2, pageSize: 30, order: 'longest' };
  const selected = shortest.filter(row => row.mode === 35 && row.result === 1).reverse();
  const page = await battles(filter);
  assert.equal(page.count, 40);
  assert.deepEqual(ids(page.rows), ids(selected.slice(30)));
  assert.deepEqual(page.statistics, [
    { mode: '斗地主', id: 5, name: '刘备', played: 40, wins: 0, losses: 40, draws: 0, unknown: 0 },
  ]);
  const exported = await battles({ ...filter, export: true });
  assert.deepEqual(ids(exported.rows), ids(selected));
  assert.deepEqual(exported.statistics, page.statistics);
  assert.deepEqual(exported.summary, page.summary);
  assert.deepEqual(exported.rows[0].generalIds, [5]);
  assert.deepEqual(exported.rows[0].frameIds, [3, 5]);
  assert.equal(exported.rows[0].frameAt, selected[0].frame.time);
});

test('ledger preview pages and exports filtered rows in time order with full income and expense totals', async t => {
  const { post, read } = await preview(t);
  const events = Array.from({ length: 72 }, (_, i) => ({
    ...hint, id: 'event-id-' + i, at: now - 1000 * i, items: [{ ...item, delta: i % 2 ? -2 : 1 }],
  }));
  assert.equal((await post('/ledger/sync', { events, balances: [], uploadOnly: true })).status, 200);
  const filter = { pageSize: 30, page: 2, order: 'oldest', query: item.name, from: events[65].at, to: events[2].at };
  const ordered = events.slice(2, 66).reverse().map(row => row.id);
  const page = await read(filter);
  assert.equal(page.count, ordered.length);
  assert.deepEqual(page.rows.map(row => row.id), ordered.slice(30, 60));
  assert.deepEqual(page.amounts, [{ id: item.id, name: item.name, income: 32, expense: 64 }]);
  const exported = await read({ ...filter, export: true });
  assert.deepEqual(exported.rows.map(row => row.id), ordered);
  assert.deepEqual(exported.amounts, page.amounts);
  assert.deepEqual((await read({ order: 'newest', pageSize: 100 })).rows.map(row => row.id), events.map(row => row.id));
});

test('ledger preview rejects unsupported page sizes and sort options even on exports', async t => {
  const { post } = await preview(t);
  for (const invalid of [{ pageSize: 0 }, { pageSize: 31 }, { pageSize: 201 }, { pageSize: '100' },
    { order: 'ascending' }, { order: null }, { order: ['newest'] }]) {
    const response = await post('/ledger/read', { stream: 'matches', export: true, ...invalid });
    assert.equal(response.status, 400, JSON.stringify(invalid));
    assert.deepEqual(await response.json(), { error: 'invalid_preview_request' });
  }
});
