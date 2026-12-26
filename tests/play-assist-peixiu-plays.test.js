import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { createOverlay } from '../src/plugins/play-assist/peixiu/overlay.js';
import {
  isSlashCard, orderRoutes, planPicks, planRoutePicks, playable, readCard, shortCardName,
} from '../src/plugins/play-assist/peixiu/plays.js';

const hand = [
  { id: 11, suit: 1, number: 7, name: '桃' },
  { id: 12, suit: 1, number: 9, name: '火杀' },
  { id: 13, suit: 3, number: 10, name: '雷电杀' },
  { id: 14, suit: 2, number: 1, name: '闪' },
];
const ids = picks => picks.map(pick => pick.id);

test('uses familiar card abbreviations and limits unknown names to two Unicode characters', () => {
  const examples = [
    ['普通杀', '普杀'], ['火焰杀', '火杀'], ['过河拆桥', '过拆'], [' 顺手牵羊 ', '顺手'],
    ['乐不思蜀', '乐'], ['诸葛连弩', '连弩'], ['白银狮子', '白银'], ['联军盛宴', '盛宴'],
    ['杀', '杀'], ['桃', '桃'], ['闪', '闪'], ['酒', '酒'], ['火杀', '火杀'],
    ['未知长名', '未知'], ['𠮷牌新名', '𠮷牌'], ['constructor', 'co'], [null, ''],
  ];
  for (const [name, expected] of examples) assert.equal(shortCardName(name), expected);
});

test('reads native aliases and fills only missing card metadata', () => {
  assert.deepEqual(readCard({ CardNumber: '7', CardName: ' 桃 ' }), { number: 7, name: '桃' });
  assert.deepEqual(readCard({ Number: 12, cardName: '杀', Name: '闪' }), { number: 12, name: '杀' });
  assert.deepEqual(readCard({ number: 13, Name: '  闪  ' }), { number: 13, name: '闪' });
  assert.deepEqual(readCard({ CardNumber: 99, CardName: ' ' }), { number: 0, name: '' });
  assert.deepEqual(readCard(null, { number: '6', name: ' 过河拆桥 ' }), { number: 6, name: '过河拆桥' });
  assert.deepEqual(readCard({ number: 5 }, { number: 6, name: '无中生有' }), { number: 5, name: '无中生有' });
  assert.deepEqual(readCard({ name: '闪' }, { number: 7, name: '桃' }), { number: 7, name: '闪' });
  assert.deepEqual(readCard({}, { number: 7, name: '牌 #1', unknown: true }), { number: 0, name: '' });
  assert.deepEqual(readCard({}, { number: 3.5 }), { number: 0, name: '' });
});

test('recognizes regular and elemental slashes by name or their native skill id', () => {
  for (const name of ['杀', '普通杀', '火杀', '火焰杀', '雷杀', '雷电杀', '冰杀', '冰霜杀', '刺杀']) {
    assert.equal(isSlashCard(null, name), true, name);
  }
  for (const card of [{ FirstIndexSkillID: '1' }, { FirstSkillId: 1 }, { FirstSkill: { ID: 1 } }]) {
    assert.equal(isSlashCard(card), true);
  }
  assert.equal(isSlashCard({ FirstSkillId: 2 }, '借刀杀人'), false);
  assert.equal(isSlashCard({}, '杀闪'), false);
});

test('keeps suit, rank and name distinct and never reuses a card on one route', () => {
  const picks = planPicks([1, 1, 3, 3, 2], [...hand, hand[2]]);
  assert.deepEqual(ids(picks), [12, 11, 13, null, 14]);
  assert.deepEqual(picks.map(pick => pick.label), ['♥9火杀', '♥7桃', '♠10雷杀', '♠', '♦A闪']);
  assert.deepEqual(picks[2], { suit: 3, symbol: '♠', rank: '10', name: '雷电杀', shortName: '雷杀', number: 10,
    id: 13, missing: false, label: '♠10雷杀', aria: '黑桃10雷电杀' });
  assert.deepEqual(picks[3], { suit: 3, symbol: '♠', rank: '', name: '', shortName: '', number: 0,
    id: null, missing: true, label: '♠', aria: '缺黑桃' });
  assert.equal(playable(picks), false);
});

test('ranks equipment, general tricks, unknown and targeted tricks, slashes, collateral and defense', () => {
  const pool = ['桃', '借刀杀人', '冰杀', '过河拆桥', '无中生有', '大宛', '', '无懈可击']
    .map((name, index) => ({ name, id: index + 1, suit: 4, number: index + 1, equip: index === 5 }));
  assert.deepEqual(ids(planPicks(Array(8).fill(4), pool, { slashLeft: 1 })), [6, 5, 4, 7, 3, 2, 1, 8]);
  assert.deepEqual(ids(planPicks([4, 4], [pool[6], pool[3]])), [7, 4], 'equal priorities use hand order');
  const [trick] = planPicks([4], [pool[3]]);
  assert.equal(trick.label, '♣4过拆');
  assert.equal(trick.aria, '梅花4过河拆桥');
});

test('respects 0, 1, 2 and unlimited slashes and preserves the quota for a later step', () => {
  assert.deepEqual(ids(planPicks([1, 3], hand, { slashLeft: 0 })), [11, null]);
  assert.deepEqual(ids(planPicks([1, 3], hand, { slashLeft: 1 })), [11, 13]);
  assert.deepEqual(ids(planPicks([1, 3], hand, { slashLeft: 2 })), [12, 13]);
  assert.deepEqual(ids(planPicks([1, 3], hand, { slashLeft: Infinity })), [12, 13]);
  assert.deepEqual(ids(planPicks([1, 3], hand.slice(1, 3), { slashLeft: 1 })), [12, null]);
  const sameSuit = [...hand, { id: 16, suit: 1, number: 13, name: '冰杀' }];
  assert.deepEqual(ids(planPicks([1, 1, 1], sameSuit, { slashLeft: 1 })), [12, 11, null]);
  const long = planPicks([1, 3, 1, 3, 1, 3, 1, 3, 1], hand, { slashLeft: 1 });
  assert.equal(long.length, 9);
  assert.equal(long.filter(pick => isSlashCard(null, pick.name)).length, 1);
});

test('minimizes total priority after filling the maximum number of steps', () => {
  const pool = [...hand, { suit: 3, id: 21, name: '借刀杀人' }];
  assert.deepEqual(ids(planPicks([3, 1], pool, { slashLeft: 1 })), [21, 12],
    'the heart slash saves a peach and yields the better total despite the earlier collateral');
  assert.deepEqual(ids(planPicks([3, 1], [...hand, { suit: 3, id: 22, name: '闪' }], { slashLeft: 1 })), [13, 11],
    'when total priorities tie, prefer the earlier step');
});

test('sorts by missing steps, then original route order, and leaves both inputs intact', () => {
  const paths = [[4, 4], [1, 4], [3], [1], [3, 4]];
  const picks = planRoutePicks(paths, hand);
  const sorted = orderRoutes(paths, picks);
  assert.deepEqual(sorted.order, [2, 3, 1, 4, 0]);
  assert.deepEqual(sorted.paths, [[3], [1], [1, 4], [3, 4], [4, 4]]);
  assert.deepEqual(sorted.picks.map(playable), [true, true, false, false, false]);
  assert.deepEqual(paths, [[4, 4], [1, 4], [3], [1], [3, 4]]);
  assert.deepEqual(picks.map(route => route[0].suit), [4, 1, 3, 1, 3]);
  for (const mismatched of [null, picks.slice(1)]) {
    assert.deepEqual(orderRoutes(paths, mismatched), { paths, picks: mismatched, order: [0, 1, 2, 3, 4] });
  }
});

test('places the Peixiu host above revealed cards and below the toolbox shell', t => {
  const { window } = new JSDOM('<body></body>');
  const { document } = window;
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  createOverlay({ window, document, scope,
    ui: { mountStyles() {}, nativeTheme: { watch() {} } },
  }, () => {});

  const css = document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('style').textContent;
  const zIndex = Number(css.match(/:host\s*\{[^}]*\bz-index\s*:\s*(\d+)/u)?.[1]);
  assert.equal(zIndex, 2147482950);
  assert.ok(zIndex > 2147482900 && zIndex < 2147483000);
});

test('presents route status, first cards and missing slots even without cards in hand', t => {
  const { window } = new JSDOM('<body></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  const keys = ['bg', 'surface', 'text', 'border', 'accent', 'danger', 'selected'];
  const overlay = createOverlay({ window, document: window.document, scope,
    ui: { mountStyles() {}, nativeTheme: { watch(apply) {
      apply(Object.fromEntries(keys.map(key => [key, '#262626'])));
    } } },
  }, () => {});
  const host = window.document.querySelector('[data-sgs-peixiu]');
  for (const key of keys) assert.equal(host.style.getPropertyValue(`--sgs-${key}`), '#262626');
  const routes = host.shadowRoot.querySelector('.routes');
  let measurements = 0;
  Object.defineProperty(routes, 'offsetWidth', { get() { measurements++; return 120; } });
  const paths = [[4, 4], [1, 3], [2, 4]], plan = { paths, covered: 1 };
  const table = { left: 0, top: 0, right: 640, bottom: 400 };
  const boxes = { table, board: { left: 200, top: 120, right: 440, bottom: 260 } };
  const update = (picks, focus) => overlay.updateRoutes(boxes, plan, 1, [], picks, focus);
  const picks = planRoutePicks(paths, hand);
  update(picks);

  const rows = [...routes.querySelectorAll('li')];
  assert.ok(routes.querySelector('ol').hasAttribute('data-has-playable'));
  assert.deepEqual(rows.map(row => row.querySelector('.route-no').textContent), ['1', '2', '3']);
  assert.deepEqual(rows.map(row => row.querySelector('.route-status').textContent), ['可走', '缺1', '缺2']);
  assert.deepEqual(rows.map(row => row.querySelector('.route-need')?.textContent), [undefined, '♣', '♣×2']);
  assert.match(rows[2].querySelector('.route-head').title, /梅花×2/);
  assert.match(rows[2].querySelector('.route-head').getAttribute('aria-label'), /缺2 梅花×2/);
  assert.deepEqual(rows.map(row => row.hasAttribute('data-playable')), [true, false, false]);
  assert.equal(rows[0].getAttribute('aria-label'), '路线1（可走）：红桃9火杀、黑桃10雷电杀');
  const first = rows[0].querySelector('.slot[data-first-step]');
  assert.equal(first.textContent, '♥9火杀');
  assert.equal(first.title, '红桃9火杀');
  assert.equal(first.querySelector('.slot-suit').textContent, '♥');
  assert.equal(first.querySelector('.slot-rank').textContent, '9');
  assert.equal(first.querySelector('.slot-name').textContent, '火杀');
  const second = rows[0].querySelectorAll('.slot')[1];
  assert.equal(second.textContent, '♠10雷杀');
  assert.equal(second.title, '黑桃10雷电杀');
  assert.equal([...second.querySelector('.slot-name').textContent].length, 2);
  assert.ok([...routes.querySelectorAll('.slot-name')].every(node => [...node.textContent].length <= 2));
  assert.equal(rows[0].querySelector('.step-sep').getAttribute('aria-hidden'), 'true');
  assert.equal(rows[1].querySelector('.slot.missing').title, '缺梅花');
  assert.equal(rows[2].querySelector('.slot[data-first-step]'), null);
  assert.deepEqual([...rows[2].querySelectorAll('.slot.missing')].map(slot => slot.textContent), ['♣', '♣']);
  assert.ok([...rows[2].querySelectorAll('.slot.missing')].every(slot => slot.getAttribute('aria-label').includes('缺梅花')));

  const list = routes.querySelector('ol');
  const slots = rows.map(row => row.querySelector('.slot'));
  const initialMeasurements = measurements;
  const assertFocus = (ids, suits, expected) => {
    update(picks, { ids: new Set(ids), suits: new Set(suits) });
    assert.equal(routes.querySelector('ol'), list);
    assert.equal(list.hasAttribute('data-has-hit'), expected.some(Boolean));
    assert.equal(measurements, initialMeasurements, 'highlighting does not remeasure route placement');
    [...routes.querySelectorAll('li')].forEach((row, i) => {
      assert.equal(row, rows[i], 'the route row keeps its DOM identity');
      assert.equal(row.querySelector('.slot'), slots[i], 'the first slot keeps its DOM identity');
      assert.equal(row.hasAttribute('data-hit'), expected[i]);
      assert.equal(slots[i].hasAttribute('data-hit'), expected[i]);
      assert.equal(row.querySelectorAll('.slot[data-hit]').length, Number(expected[i]));
    });
  };
  assertFocus([12], [], [true, false, false]);
  assertFocus([99], [2], [false, true, false]);
  assertFocus([13], [3, 4], [false, false, false]);
  assertFocus([12, 99], [2], [true, true, false]);
  update(picks, null);
  assert.equal(list.hasAttribute('data-has-hit'), false);
  assert.equal(routes.querySelector('[data-hit]'), null);

  const auto = routes.querySelector('.route-auto');
  const current = () => routes.querySelector('li[data-current]');
  assert.equal(auto.getAttribute('aria-pressed'), 'true');
  rows[0].querySelector('.route-head').click();
  assert.equal(auto.getAttribute('aria-pressed'), 'false', 'pinning the first route is distinct from following the hand');
  assertFocus([14], [2], [false, true, false]);
  assert.equal(current(), rows[0]);
  auto.click();
  assert.equal(current(), rows[1], 'automatic mode immediately follows an already focused hand card');
  update(picks, null);
  assert.equal(current(), rows[0]);
  rows[0].querySelector('.slot-name').click();
  assert.equal(current().querySelector('.route-mode').textContent, '已选');
  assert.equal(current().querySelector('[data-preview]').dataset.step, '0');
  const renamedHand = hand.map(card => card.id === 13 ? { ...card, name: '雷杀' } : card);
  update(planRoutePicks(paths, renamedHand));
  assert.equal(routes.querySelectorAll('li:first-child .slot')[1].title, '黑桃10雷杀', 'a new full name refreshes the tooltip');
  const rowBeforeIdChange = routes.querySelector('li');
  update(planRoutePicks(paths, renamedHand.map(card => ({ ...card, id: card.id + 100 }))));
  assert.notEqual(routes.querySelector('li'), rowBeforeIdChange, 'changing a card id invalidates identical visible labels');
  update(planRoutePicks(paths, []));
  assert.equal(routes.querySelector('ol').hasAttribute('data-has-playable'), false);
  assert.equal(routes.querySelector('[data-playable]'), null);
  update(planRoutePicks(paths, []), { ids: new Set([12]), suits: new Set([1]) });
  assert.equal(routes.querySelector('[data-hit], [data-has-hit]'), null);
  assert.equal(routes.querySelector('li').getAttribute('aria-label'), '路线1（缺2）：缺梅花、缺梅花');
  assert.deepEqual([...routes.querySelectorAll('li:first-child .slot')].map(slot => slot.textContent), ['♣', '♣']);
  assert.equal(current().querySelector('.route-no').textContent, '2', 'the same selected path moved down with the empty hand');
  assert.equal(current().querySelector('.route-need').textContent, '♥♠');
  assert.deepEqual([...current().querySelectorAll('.need-suit')].map(icon => icon.classList.contains('red')), [true, false]);
  assert.match(current().querySelector('.route-head').title, /红桃 黑桃/);
  assert.equal(current().querySelector('.route-head').getAttribute('aria-pressed'), 'true');
  assert.equal(routes.querySelector('.route-picker [aria-pressed=true]').textContent, '2');
  routes.querySelector('.route-auto').click();
  assert.equal(current(), routes.querySelector('li'));
  assert.equal(routes.hasAttribute('data-manual'), false);
});
