import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { codesIn, renderNotebook } from '../src/plugins/invite-bind/notebook.js';

test('binding code parser trims prefixes and deduplicates clipboard text', () => {
  assert.deepEqual(codesIn('我的码：abcd1234\n三国杀OL周年庆QQQQ2222\nABCD1234\nBAD'), ['ABCD1234', 'QQQQ2222']);
});

test('stored own code never appears in the notebook or consumes a mark', () => {
  const dom = new JSDOM('<main></main>');
  const { document } = dom.window;
  const current = new Date();
  const date = [current.getFullYear(), current.getMonth() + 1, current.getDate()]
    .map(n => String(n).padStart(2, '0')).join('-');
  const state = { myCode: 'MINE0001', history: { MINE0001: date }, codes: [
    { code: 'MINE0001', boundAt: date }, { code: 'ABCD1234' },
  ] };
  const cleanup = renderNotebook({ document, window: dom.window, storage: { get: () => state } },
    document.querySelector('main'));
  try {
    assert.equal(document.querySelector('[data-code="MINE0001"]'), null);
    assert.match(document.querySelector('main').textContent, /剩余 3\/3 次，待绑 1 个/);
  } finally {
    cleanup();
    dom.window.close();
  }
});
