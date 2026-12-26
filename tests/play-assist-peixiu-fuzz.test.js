import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { createOverlay } from '../src/plugins/play-assist/peixiu/overlay.js';
import { planPicks, planRoutePicks, playable, readCard, shortCardName } from '../src/plugins/play-assist/peixiu/plays.js';

function randomInt(seed) {
  let state = seed;
  return limit => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * limit);
  };
}

const SUITS = [1, 2, 3, 4];
const SYMBOLS = ['', '♥', '♦', '♠', '♣'];
const SUIT_NAMES = ['', '红桃', '方片', '黑桃', '梅花'];
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SLASHES = ['杀', '火杀', '雷电杀', '冰霜杀', '刺杀'];
const CARDS = [
  ['青釭剑', 0], ['仁王盾', 0], ['无中生有', 1], ['五谷丰登', 1],
  ['过河拆桥', 2], ['兵粮寸断', 2], ['铁索连环', 2], ['', 2], ['酒', 2],
  ...SLASHES.map(name => [name, 3]), ['借刀杀人', 4], ['桃', 5], ['闪', 5], ['无懈可击', 5],
];

function randomHand(int, size) {
  return Array.from({ length: size }, (_, index) => {
    const [name, priority] = CARDS[int(CARDS.length)];
    return { id: index + 1, suit: 1 + int(4), number: 1 + int(13), name, equip: priority === 0 };
  });
}

function maxFilled(path, hand, quota) {
  let filled = 0, slashSlots = 0;
  for (const suit of SUITS) {
    const demand = path.filter(step => step === suit).length;
    const supply = hand.filter(card => card.suit === suit);
    const slashes = supply.filter(card => SLASHES.includes(card.name)).length;
    const normal = Math.min(demand, supply.length - slashes);
    filled += normal;
    slashSlots += Math.min(demand - normal, slashes);
  }
  return filled + Math.min(slashSlots, quota);
}

test('checks six route invariants across 3000 seeded hands and slash limits', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const int = randomInt(seed);
    for (let round = 0; round < 500; round++) {
      const hand = randomHand(int, int(16));
      const path = Array.from({ length: int(9) }, () => 1 + int(4));
      const slashLeft = [0, 1, 2, Infinity][int(4)];
      const pool = hand.length && int(2) ? [...hand, hand[int(hand.length)]] : hand;
      const picks = planPicks(path, pool, { slashLeft });
      const kept = picks.filter(pick => !pick.missing);
      const example = `seed ${seed}, round ${round}, path ${path}, quota ${slashLeft}`;

      assert.deepEqual(picks.map(pick => [pick.suit, pick.symbol]), path.map(suit => [suit, SYMBOLS[suit]]), example);
      const used = new Set(kept.map(pick => pick.id));
      assert.equal(used.size, kept.length, example);
      assert.ok(kept.every(pick => hand.some(card => card.id === pick.id && card.suit === pick.suit)), example);
      assert.ok(kept.filter(pick => SLASHES.includes(pick.name)).length <= slashLeft, example);
      assert.equal(kept.length, maxFilled(path, hand, slashLeft), example);
      for (const pick of picks) {
        if (pick.missing) {
          assert.equal(pick.id, null, example);
          assert.equal(pick.label, pick.symbol, example);
          assert.equal(pick.aria, `缺${SUIT_NAMES[pick.suit]}`, example);
        } else {
          const { number, name } = hand.find(card => card.id === pick.id);
          assert.equal(pick.rank, RANKS[number], example);
          assert.equal(pick.name, name, example);
          assert.equal(pick.shortName, shortCardName(name), example);
          assert.ok([...pick.shortName].length <= 2, example);
          assert.equal(pick.label, `${pick.symbol}${RANKS[number]}${pick.shortName}`, example);
          assert.equal(pick.aria, `${SUIT_NAMES[pick.suit]}${RANKS[number]}${name}`, example);
        }
      }
      assert.equal(playable(picks), path.length > 0 && kept.length === path.length, example);
    }
  }
});

test('keeps all six priorities and stable hand order across 500 shuffled same-suit pools', () => {
  const int = randomInt(99);
  const ordered = [
    ['藤甲', 0], ['桃园结义', 1], ['未知牌', 2], ['过河拆桥', 2], ['决斗', 2],
    ['冰杀', 3], ['借刀杀人', 4], ['桃', 5],
  ];
  for (let round = 0; round < 500; round++) {
    const suit = 1 + int(4);
    const cards = ordered.map(([name, priority], i) => ({ name, priority, suit, id: i + 1, equip: priority === 0 }));
    for (let i = cards.length - 1; i > 0; i--) {
      const j = int(i + 1);
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    const picks = planPicks(Array(cards.length).fill(suit), cards, { slashLeft: 1 });
    const expected = cards.slice().sort((a, b) => a.priority - b.priority);
    assert.deepEqual(picks.map(pick => pick.id), expected.map(card => card.id), `round ${round}`);
  }
});

test('checks detailed route lists for 300 randomized hands and 300 empty hands', t => {
  const { window } = new JSDOM('<body></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  const overlay = createOverlay({ window, document: window.document, scope,
    ui: { mountStyles() {}, nativeTheme: { watch() {} } },
  }, () => {});
  const routes = window.document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.routes');
  const table = { left: 0, top: 0, right: 640, bottom: 400 };
  const boxes = { table, board: { left: 200, top: 120, right: 440, bottom: 260 } };
  const int = randomInt(7);
  for (let round = 0; round < 300; round++) {
    const hand = randomHand(int, int(11));
    const paths = Array.from({ length: 1 + int(3) }, () => Array.from({ length: 1 + int(6) }, () => 1 + int(4)));
    const slashLeft = [0, 1, 2, Infinity][int(4)];
    const plan = { paths, covered: 1 };
    const picks = planRoutePicks(paths, hand, { slashLeft });
    const order = paths.map((path, index) => ({
      index, missing: path.length - maxFilled(path, hand, slashLeft),
    })).sort((a, b) => a.missing - b.missing || a.index - b.index);
    overlay.updateRoutes(boxes, plan, 1, [], picks);
    const rows = [...routes.querySelectorAll('li')];
    assert.equal(rows.length, paths.length);
    assert.equal(routes.querySelector('ol').hasAttribute('data-has-playable'), order[0].missing === 0);
    rows.forEach((row, index) => {
      const expected = order[index], route = picks[expected.index];
      const status = expected.missing ? `缺${expected.missing}` : '可走';
      assert.equal(row.querySelector('.route-no').textContent, String(index + 1));
      assert.equal(row.querySelector('.route-status').textContent, status);
      assert.equal(row.hasAttribute('data-playable'), expected.missing === 0);
      assert.equal(row.getAttribute('aria-label'), `路线${index + 1}（${status}）：${route.map(pick => pick.aria).join('、')}`);
      const slots = [...row.querySelectorAll('.slot')];
      assert.deepEqual(slots.map(slot => slot.textContent), route.map(pick => pick.label));
      assert.deepEqual(slots.map(slot => slot.title), route.map(pick => pick.aria));
      assert.ok([...row.querySelectorAll('.slot-name')].every(node => [...node.textContent].length <= 2));
      assert.equal(row.querySelectorAll('.slot.missing').length, expected.missing);
      const needed = route.filter(pick => pick.missing).map(pick => pick.symbol);
      assert.deepEqual([...row.querySelectorAll('.need-group')].map(group => group.textContent),
        [...new Set(needed)].map(suit => {
          const count = needed.filter(s => s === suit).length;
          return suit + (count > 1 ? '×' + count : '');
        }));
      assert.equal(row.querySelectorAll('[data-first-step]').length, Number(!route[0].missing));
    });

    overlay.updateRoutes(boxes, plan, 1, [], planRoutePicks(paths));
    assert.equal(routes.querySelector('[data-has-playable]'), null);
    assert.deepEqual([...routes.querySelectorAll('li')].map(row => [...row.querySelectorAll('.slot.missing')]
      .map(slot => slot.textContent)), paths.slice().sort((a, b) => a.length - b.length)
      .map(path => path.map(suit => SYMBOLS[suit])));
  }
});

test('accepts 300 incomplete or malformed card models without inventing metadata', () => {
  const int = randomInt(5);
  const cards = [
    [null, 0, ''], [undefined, 0, ''], [{}, 0, ''], [{ CardNumber: 0 }, 0, ''],
    [{ CardNumber: 14 }, 0, ''], [{ Number: '7' }, 7, ''], [{ name: 42 }, 0, '42'],
    [{ number: NaN }, 0, ''], [{ CardNumber: 2.5, CardName: '   ' }, 0, ''],
    [{ CardNumber: Symbol('rank'), CardName: ' 冰杀 ' }, 0, '冰杀'],
    [{ CardNumber: 13, CardName: { toString() { throw new Error('invalid name'); } } }, 13, ''],
    [{ get CardNumber() { throw new Error('invalid number'); }, Name: ' 酒 ' }, 0, '酒'],
  ];
  for (let round = 0; round < 300; round++) {
    const [source, number, name] = cards[int(cards.length)];
    const unknown = Boolean(int(2));
    const fallbackMeta = { number: 1 + int(13), name: ' 闪 ', unknown };
    assert.deepEqual(readCard(source, fallbackMeta), {
      number: number || (unknown ? 0 : fallbackMeta.number),
      name: name || (unknown ? '' : '闪'),
    });
  }
});
