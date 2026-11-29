import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { createOverlay } from '../src/plugins/play-assist/peixiu/overlay.js';
import { planPicks, planRoutePicks, playable, readCard } from '../src/plugins/play-assist/peixiu/plays.js';

/** 固定种子的 PRNG：同一 seed 永远重现同一批用例，出错可复现。 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SUITS = [1, 2, 3, 4];
const SYMBOLS = ['', '♥', '♦', '♠', '♣'];
const NAMES = [
  ['杀', true], ['桃', false], ['闪', false], ['酒', false],
  ['借刀杀人', false], ['决斗', false], ['过河拆桥', false], ['顺手牵羊', false],
  ['无中生有', false], ['五谷丰登', false], ['火攻', false], ['铁索连环', false],
  ['青釭剑', false, true], ['八卦阵', false, true], ['仁王盾', false, true], ['赤兔', false, true],
  ['兵粮寸断', false], ['闪电', false], ['藤甲', false, true],
];
const RANK = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function randomHand(random, size) {
  const hand = [];
  for (let i = 0; i < size; i++) {
    const [name, slash, equip] = NAMES[Math.floor(random() * NAMES.length)];
    hand.push({
      id: 1000 + i,
      suit: SUITS[Math.floor(random() * 4)],
      number: 1 + Math.floor(random() * 13),
      name,
      slash: Boolean(slash),
      equip: Boolean(equip),
    });
  }
  return hand;
}

test('随机压测：路线分配的六条不变量在 3000 组随机局面下都成立', () => {
  let scenarios = 0;
  let slashScenarios = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const random = mulberry32(seed);
    for (let round = 0; round < 500; round++) {
      const hand = randomHand(random, Math.floor(random() * 13));
      const pathLength = Math.floor(random() * 7);
      const path = Array.from({ length: pathLength }, () => SUITS[Math.floor(random() * 4)]);
      const slashLeft = [0, 1, 2, Infinity][Math.floor(random() * 4)];
      const picks = planPicks(path, hand, { slashLeft });
      scenarios++;
      if (slashLeft !== Infinity) slashScenarios++;

      // 1) 每一步都有一份结果，且花色与步骤一致
      assert.equal(picks.length, path.length, `seed ${seed} 步数应等于路线长度`);
      picks.forEach((pick, i) => {
        assert.equal(pick.suit, path[i], '花色必须对齐步骤');
        assert.equal(pick.symbol, SYMBOLS[pick.suit], '符号必须对齐花色');
      });

      // 2) 同一张牌不会被两步同时占用
      const used = picks.filter(pick => !pick.missing).map(pick => pick.id);
      assert.equal(new Set(used).size, used.length, `seed ${seed} 一张牌被用了两次`);

      // 3) 杀的数量不超过本回合剩余次数
      const slashes = picks.filter(pick => !pick.missing && pick.name === '杀').length;
      assert.ok(slashes <= slashLeft, `seed ${seed} 提示了 ${slashes} 张杀，剩余 ${slashLeft}`);

      // 4) 标「缺」的步骤，手里确实没有该花色且未被占用的牌（杀还要算配额是否已用完）
      picks.forEach((pick, i) => {
        if (!pick.missing) return;
        const before = picks.slice(0, i).filter(p => !p.missing);
        const taken = new Set(before.map(p => p.id));
        const slashUsed = before.filter(p => p.name === '杀').length;
        const available = hand.some(card => card.suit === path[i] && !taken.has(card.id)
          && (!card.slash || slashUsed < slashLeft));
        assert.equal(available, false, `seed ${seed} 第 ${i} 步谎报缺牌（配额已用 ${slashUsed}/${slashLeft}）`);
      });

      // 5) 标签要么是「花色+点数+牌名」，要么是「花色+缺」
      picks.forEach(pick => {
        if (pick.missing) {
          assert.equal(pick.label, `${pick.symbol}缺`);
        } else {
          assert.ok(pick.label.startsWith(pick.symbol), '标签要以花色符号开头');
          assert.ok(pick.label.endsWith(pick.name), '标签要以牌名结尾');
          assert.ok(pick.label.includes(RANK[pick.number] || ''), '标签要含点数');
        }
      });

      // 6) playable 的判定与 missing 完全一致
      assert.equal(playable(picks), picks.length > 0 && picks.every(pick => !pick.missing));
    }
  }
  assert.ok(scenarios >= 3000, `应跑满 3000 组，实际 ${scenarios}`);
  assert.ok(slashScenarios > 500, `有限出杀次数的用例应足够多，实际 ${slashScenarios}`);
});

test('随机压测：优先级的四条取向在随机同花色候选里保持', () => {
  const random = mulberry32(99);
  for (let round = 0; round < 500; round++) {
    const suit = SUITS[Math.floor(random() * 4)];
    const equip = { id: 1, suit, number: 13, name: '仁王盾', equip: true };
    const trick = { id: 2, suit, number: 7, name: '过河拆桥' };
    const slash = { id: 3, suit, number: 9, name: '杀', slash: true };
    const knife = { id: 4, suit, number: 12, name: '借刀杀人' };
    const peach = { id: 5, suit, number: 8, name: '桃' };
    const pool = [peach, knife, slash, trick, equip];
    // 打乱顺序，验证结果与手牌顺序无关
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const order = planPicks([suit], pool, { slashLeft: 1 }).flatMap(pick => (pick.missing ? [] : [pick.name]));
    if (!order.length) continue;
    assert.equal(order[0], '仁王盾', '装备应最先被选中');
    // 去掉装备后，目标锦囊应在杀/借刀/桃之前
    const rest = planPicks([suit], pool.filter(card => !card.equip), { slashLeft: 1 });
    if (!rest[0].missing) assert.equal(rest[0].name, '过河拆桥', '目标锦囊应优先于杀/借刀/桃');
  }
});

test('随机压测：渲染层在 1~3 条路线、0~6 步下都能产出带序号的合法 DOM', t => {
  const { window } = new JSDOM('<body></body>');
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  const overlay = createOverlay({
    window, document: window.document, scope,
    ui: { mountStyles() {}, nativeTheme: { watch() {} } },
  }, () => {});
  const routes = window.document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.routes');
  Object.defineProperties(routes, {
    offsetWidth: { get: () => Number.parseFloat(routes.style.width) || 120 },
    offsetHeight: { value: 40 },
  });
  window.innerWidth = 640;
  window.innerHeight = 400;
  const map = { table: { left: 0, top: 0, right: 640, bottom: 400 }, board: { left: 200, top: 120, right: 440, bottom: 260 } };

  const random = mulberry32(7);
  for (let round = 0; round < 300; round++) {
    const hand = randomHand(random, Math.floor(random() * 10));
    const paths = Array.from({ length: 1 + Math.floor(random() * 3) }, () =>
      Array.from({ length: Math.floor(random() * 6) }, () => SUITS[Math.floor(random() * 4)]));
    const plan = { paths, covered: 1 };
    overlay.updateRoutes(map, plan, 1, [], planRoutePicks(paths, hand));
    const rows = routes.querySelectorAll('li');
    assert.equal(rows.length, paths.length, '路线数量应与求解结果一致');
    rows.forEach((row, index) => {
      assert.equal(row.querySelector('.route-no').textContent, String(index + 1), '序号必须从 1 连续递增');
      assert.ok(row.getAttribute('aria-label').startsWith(`路线${index + 1}：`), '无障碍标签带路线序号');
      assert.equal(row.querySelectorAll('.slot').length, paths[index].length, '每步一个槽位');
    });
  }
});

test('随机压测：readCard 在残缺/异常牌对象上不抛错且不臆造点数', () => {
  const random = mulberry32(5);
  const weird = [null, undefined, {}, { CardNumber: 0 }, { CardNumber: 14 }, { Number: '7' }, { name: 42 }];
  for (let round = 0; round < 300; round++) {
    const source = random() < 0.5 ? weird[Math.floor(random() * weird.length)] : { CardName: '杀', CardNumber: 1 + round % 13 };
    const meta = readCard(source);
    assert.ok(Number.isInteger(meta.number));
    assert.ok(meta.number === 0 || (meta.number >= 1 && meta.number <= 13), '点数只允许 0 或 1~13');
    assert.equal(typeof meta.name, 'string');
  }
});
