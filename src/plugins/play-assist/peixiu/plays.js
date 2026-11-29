import { DIRECTIONS } from './routes.js';

/** 花色符号，下标 = 花色编号 - 1（1 红桃 / 2 方片 / 3 黑桃 / 4 梅花）。 */
const SYMBOLS = DIRECTIONS.map(direction => direction.symbol);

/** 点数显示：1→A，11→J，12→Q，13→K，其余用数字。 */
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

/**
 * 从一张原生牌的模型里读名字和点数。
 *
 * 字段名在游戏各个版本里不统一，这里按 core/game.js 里 getCardName /
 * getCardProperties 的同一顺序兜底；读不到就返回空，渲染层会退回只显示花色。
 */
export function readCard(card) {
  const number = Number(card?.CardNumber ?? card?.Number ?? card?.number) || 0;
  const name = String(card?.CardName ?? card?.cardName ?? card?.Name ?? card?.name ?? '').trim();
  return { number: number >= 1 && number <= 13 ? number : 0, name };
}

/** 一步走位的显示文本：有牌就「♥7桃」，没牌就「♥缺」。 */
function label(suit, card) {
  const symbol = SYMBOLS[suit - 1] || '';
  if (!card) return `${symbol}缺`;
  return `${symbol}${RANKS[card.number] || ''}${card.name}`;
}

/** 无障碍文本：有牌「红桃7桃」，没牌「缺红桃」。 */
function accessibleLabel(suit, card) {
  const direction = DIRECTIONS[suit - 1];
  const suitName = direction ? direction.name : '';
  if (!card) return `缺${suitName}`;
  return `${suitName}${RANKS[card.number] || ''}${card.name}`;
}

/**
 * 同花色有多张牌时的取舍：越靠前越不容易白给。
 *
 * 不是判断「能不能出」（那是游戏自己的事，走线图只认 available()），
 * 而是在都允许出的情况下，优先选不依赖局面的牌——比如手里同花色有
 * 过河拆桥和借刀杀人时，场上没人装备武器，借刀杀人就是死路。
 */
const PRIORITY = [
  /^(无中生有|五谷丰登|桃园结义)$/,                                  // 不需要指定目标
  /^(过河拆桥|顺手牵羊|铁索连环|火攻|决斗|南蛮入侵|万箭齐发)$/,      // 要目标，通常有
  /^杀$/,
  /^借刀杀人$/,                                                      // 要有武器的人，最挑局面
  /^(桃|闪|无懈可击)$/,                                              // 平时留着救命的牌
];

/** 0 = 装备牌（最不心疼），1..5 见 PRIORITY，未知牌按「要目标」档。 */
function priorityOf(card) {
  if (card?.equip) return 0;
  const name = String(card?.name || '');
  for (let i = 0; i < PRIORITY.length; i++) if (PRIORITY[i].test(name)) return i + 1;
  return 2;
}

/**
 * 按路线顺序给每一步挑一张手牌。
 *
 * 同一条路线里一张牌只能用一次：第 3 步用了 ♥7，第 5 步的 ♥ 就换 ♥9。
 * 同花色有多张时按 priorityOf 排序挑（装备 → 无目标锦囊 → … → 借刀杀人 → 桃/闪），
 * 同档内维持手牌顺序，行为可预期。
 *
 * `slashLeft` 是这一回合还能出几张杀（`ctx.game.getRemainingSlash()`）：
 * 为 0 时不再把杀分给任何一步；有限次数时整条路线最多用这么多次。
 *
 * @param {number[]} path 花色编号序列，1–4
 * @param {{ id: number|string, suit: number, number?: number, name?: string, slash?: boolean, equip?: boolean }[]} hand
 * @param {{ slashLeft?: number }} [options]
 * @returns {{ suit:number, symbol:string, missing:boolean, id:any, name:string, number:number,
 *            label:string, aria:string }[]}
 */
export function planPicks(path, hand = [], { slashLeft = Infinity } = {}) {
  const used = new Set();
  let slashes = 0;
  const picks = [];
  for (const suit of path) {
    let found = null;
    let best = Infinity;
    for (const card of hand) {
      if (!card || used.has(card.id) || card.suit !== suit) continue;
      if (card.slash && slashes >= slashLeft) continue;
      const rank = priorityOf(card);
      if (rank >= best) continue;
      best = rank;
      found = card;
    }
    if (found) {
      used.add(found.id);
      if (found.slash) slashes++;
    }
    picks.push({
      suit,
      symbol: SYMBOLS[suit - 1] || '',
      missing: !found,
      id: found ? found.id : null,
      name: found ? found.name || '' : '',
      number: found ? found.number || 0 : 0,
      label: label(suit, found),
      aria: accessibleLabel(suit, found),
    });
  }
  return picks;
}

/** 一条路线是不是整条都能用手牌走完。 */
export function playable(picks) {
  return picks.length > 0 && picks.every(pick => !pick.missing);
}

/** 给一批路线同时算提示：返回每个路线一组 picks。 */
export function planRoutePicks(paths, hand, options) {
  return paths.map(path => planPicks(path, hand, options));
}
