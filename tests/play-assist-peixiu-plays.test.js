import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { createOverlay } from '../src/plugins/play-assist/peixiu/overlay.js';
import { planPicks, planRoutePicks, playable, readCard } from '../src/plugins/play-assist/peixiu/plays.js';

const hand = [
  { id: 11, suit: 1, number: 7, name: '桃' },
  { id: 12, suit: 1, number: 9, name: '杀' },
  { id: 13, suit: 3, number: 10, name: '杀' },
  { id: 14, suit: 2, number: 1, name: '闪' },
];

test('reads card name and number from the field names the game actually uses', () => {
  assert.deepEqual(readCard({ CardNumber: 7, CardName: '桃' }), { number: 7, name: '桃' });
  assert.deepEqual(readCard({ Number: 12, name: '杀' }), { number: 12, name: '杀' });
  assert.deepEqual(readCard({ CardNumber: 99, CardName: ' ' }), { number: 0, name: '' });
  assert.deepEqual(readCard(null), { number: 0, name: '' });
});

test('labels every step with the concrete hand card to play', () => {
  // 同花色里杀排在桃前面（桃是救命牌，留给局面用），所以 ♥ 两步先杀后桃。
  const picks = planPicks([1, 1, 3], hand);
  assert.deepEqual(picks.map(pick => pick.label), ['♥9杀', '♥7桃', '♠10杀']);
  assert.deepEqual(picks.map(pick => pick.id), [12, 11, 13]);
  assert.deepEqual(picks.map(pick => pick.aria), ['红桃9杀', '红桃7桃', '黑桃10杀']);
  assert.equal(playable(picks), true);
});

test('one card is never promised to two steps of the same route', () => {
  const picks = planPicks([1, 1, 1], [{ id: 21, suit: 1, number: 3, name: '桃' }]);
  assert.deepEqual(picks.map(pick => pick.label), ['♥3桃', '♥缺', '♥缺']);
  assert.deepEqual(picks.map(pick => pick.missing), [false, true, true]);
  assert.equal(playable(picks), false);
});

test('reports a missing suit instead of guessing a card', () => {
  const picks = planPicks([4], hand);
  assert.equal(picks[0].label, '♣缺');
  assert.equal(picks[0].aria, '缺梅花');
  assert.equal(picks[0].missing, true);
  assert.equal(picks[0].id, null);
});

test('prefers the card that will not dead-end when the suit has several', () => {
  const club = [
    { id: 51, suit: 4, number: 12, name: '借刀杀人' },
    { id: 52, suit: 4, number: 4, name: '过河拆桥' },
  ];
  assert.equal(planPicks([4], club)[0].label, '♣4过河拆桥', '同样花色先挑不挑局面的牌');
  assert.equal(planPicks([4], [...club].reverse())[0].label, '♣4过河拆桥', '与手牌顺序无关');
  const equip = [
    { id: 53, suit: 4, number: 13, name: '大宛', equip: true },
    ...club,
  ];
  assert.equal(planPicks([4], equip)[0].label, '♣K大宛', '装备牌最不心疼，排最前');
  assert.equal(planPicks([4], [{ id: 54, suit: 4, number: 5, name: '借刀杀人' }])[0].label,
    '♣5借刀杀人', '没有更好选择时仍然给出它，而不是谎报「缺」');
});

test('matches the one-slash-per-turn limit instead of promising two', () => {
  const slashes = [
    { id: 41, suit: 3, number: 4, name: '杀', slash: true },
    { id: 42, suit: 3, number: 9, name: '杀', slash: true },
  ];
  assert.deepEqual(planPicks([3, 3], slashes, { slashLeft: 1 }).map(pick => pick.label), ['♠4杀', '♠缺']);
  assert.deepEqual(planPicks([3, 3], slashes, { slashLeft: 0 }).map(pick => pick.label), ['♠缺', '♠缺']);
  assert.deepEqual(planPicks([3, 3], slashes, { slashLeft: 2 }).map(pick => pick.label), ['♠4杀', '♠9杀']);
  assert.deepEqual(planPicks([3, 3], slashes).map(pick => pick.label), ['♠4杀', '♠9杀'], '默认不限次数');
});

test('plans every offered route against the same hand', () => {
  const routes = planRoutePicks([[1, 3], [1, 1]], hand);
  assert.deepEqual(routes.map(route => route.map(pick => pick.label)), [['♥9杀', '♠10杀'], ['♥9杀', '♥7桃']]);
  assert.deepEqual(routes.map(playable), [true, true]);
});

test('renders card text in the route panel and marks playable and missing steps', t => {
  const { window } = new JSDOM('<body></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  const overlay = createOverlay({
    window, document: window.document, scope,
    ui: { mountStyles() {}, nativeTheme: { watch() {} } },
  }, () => {});
  const routes = window.document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.routes');
  Object.defineProperties(routes, {
    offsetWidth: { get: () => Number.parseFloat(routes.style.width) || 80 },
    offsetHeight: { value: 35 },
  });
  const table = { left: 0, top: 0, right: 320, bottom: 180 };
  window.innerWidth = table.right;
  window.innerHeight = table.bottom;
  const map = { table, board: { left: 90, top: 53, right: 230, bottom: 128 } };
  const plan = { paths: [[1, 3]], covered: 1 };

  overlay.updateRoutes(map, plan, 1, [], planRoutePicks(plan.paths, hand));
  const row = routes.querySelector('li');
  assert.equal(row.querySelector('.route-no').textContent, '1', '每条路线带可见序号');
  assert.equal(row.textContent, '1♥9杀♠10杀');
  assert.equal(row.getAttribute('aria-label'), '路线1：红桃9杀、黑桃10杀');
  assert.equal(row.hasAttribute('data-playable'), true);
  assert.equal(row.querySelectorAll('.slot.missing').length, 0);

  const poor = [{ id: 31, suit: 1, number: 3, name: '桃' }];
  overlay.updateRoutes(map, plan, 1, [], planRoutePicks(plan.paths, poor));
  const next = routes.querySelector('li');
  assert.equal(next.textContent, '1♥3桃♠缺');
  assert.equal(next.hasAttribute('data-playable'), false);
  assert.equal(next.querySelectorAll('.slot.missing').length, 1);
  assert.equal(next.querySelector('.slot.missing').title, '缺黑桃');
});
