import { read } from '../../../shared/safe-read.js';
import { DIRECTIONS, onBoard } from './routes.js';

// Classic cha_spellextend.PXreward, 2026-12-02. The client consumes this array
// while indexing its bonuses. Keep only ID, name and skill description.
const REWARDS = {
  1: ['温县', '你加1点体力上限并回复1点体力，然后获得一张【虚妄之冕】。'],
  2: ['闻喜', '你每回合首次使用一个花色的牌后，你摸一张牌。'],
  3: ['弘农', '你可以重铸任意张装备牌并回复1点体力。'],
  4: ['司州', '你可以获得一名角色一张手牌。'],
  5: ['泰山', '将一张【螭纹玉佩】置入手牌。'],
  6: ['陈留', '你跳过弃牌阶段。'],
  7: ['鄄城', '你判定，若为黑色，你获得判定牌并重复此流程。'],
  8: ['句町', '你可以失去1点体力，然后摸三张牌。'],
  9: ['成都', '你对自己使用牌后，你摸一张牌（每回合限一次）。'],
  10: ['北海', '你将手牌摸至体力上限。'],
  11: ['临淄', '你获得弃牌堆中三张随机的梅花牌。'],
  12: ['兖州', '你回复体力后，你摸一张牌（每回合限一次）。'],
  13: ['合肥', '你可以弃置至多两张牌，然后摸等量的牌。'],
  14: ['青州', '你可以弃置所有手牌，然后摸等量的牌。'],
  15: ['平原', '你失去最后的手牌后，你摸一张牌（每回合限一次）。'],
  16: ['渤海', '你可以弃置一张武器牌，然后摸两张牌。'],
  17: ['巨鹿', '你失去黑桃2~9的牌后，你摸一张牌（每回合限一次）。'],
  18: ['冀州', '你从牌堆获得一张【万箭齐发】。'],
  19: ['邯郸', '你使用一张非伤害普通锦囊牌后，你令一名角色获得此牌（每回合限一次）。'],
  20: ['许昌', '你可令一名其他角色攻击范围增加至与你相同。'],
  21: ['广陵', '你可以将两张牌当一张【五谷丰登】使用。'],
  22: ['巴西', '你可以指定一名其他角色，其当前手牌无次数限制。'],
  23: ['豫州', '你可以进入连环状态，令一名体力值小于你的角色回复1点体力。'],
  24: ['彭城', '你可以令一名其他角色交给你一张牌，然后其回复1点体力。'],
  25: ['东海', '你令一名角色下个摸牌阶段多摸一张牌。'],
  26: ['徐州', '你可以指定一名其他角色，其于其的回合外使用牌后摸一张牌。'],
  27: ['琅琊', '你观看牌堆顶的五张牌，然后以任意顺序置于牌堆顶或牌堆底。'],
  28: ['扬州', '你可以令一名其他角色回复1点体力。'],
  29: ['南阳', '你可以重铸一张锦囊牌，与一名角色各回复1点体力。'],
  30: ['襄阳', '你可以移动场上一张牌。'],
  31: ['江夏', '你可以令一名其他角色摸两张牌，然后交给你一张牌。'],
  32: ['上庸', '你可以与一名其他角色各摸一张牌。'],
  33: ['荆州', '你可以交给一名角色任意张手牌。'],
  34: ['寿春', '你可令一名角色加1点体力上限。'],
  35: ['庐江', '你可以拼点，赢的角色摸两张牌。'],
  36: ['东莱', '你可令一名角色使用的下一张牌无次数和距离限制。'],
  37: ['陇西', '你从牌堆中获得一张防御坐骑牌。'],
  38: ['秦州', '你可选择一名其他角色，其使用的下一张牌对你无效。'],
  39: ['天水', '你可以弃置一名角色一张手牌，若不为【杀】，你摸两张牌。'],
  40: ['居巢', '你可以弃置你与一名角色各一张牌。'],
  41: ['阴平', '其他角色计算与你的距离+1。'],
  42: ['汉中', '你可以与一名其他角色交换手牌。'],
  43: ['梁州', '你成为【杀】的目标后，使用者弃置一张牌。'],
  44: ['益州', '你不能成为延时锦囊牌的目标。'],
  45: ['绵竹', '结束阶段，你观看牌堆顶三张牌，然后可以获得其中类型不同的牌各一张。'],
  46: ['涪陵', '你的装备牌不能被其他角色弃置。'],
  47: ['任城', '你每有一张【杀】，手牌上限便+1。'],
  48: ['常山', '你从牌堆中获得两张【闪】。'],
  49: ['朱提', '你受到属性伤害改为回复等量体力（每回合限一次）。'],
  50: ['牂牁', '你受到伤害后，你可以弃置你与伤害来源各一张牌。'],
  51: ['京兆', '若有角色本回合对你使用过：【杀】/伤害锦囊牌，伤害锦囊牌/【杀】对你无效。'],
  52: ['冯翊', '你可以回复1点体力。'],
  53: ['扶风', '你从牌堆获得一张你手牌中未拥有类型的牌。'],
  54: ['安定', '防止你因传导受到的属性伤害。'],
  55: ['范阳', '你可以对攻击范围内的一名角色造成1点伤害。'],
  56: ['北平', '你从牌堆中获得两张【杀】。'],
  57: ['玄菟', '有角色进入濒死状态时，你获得使其进入此濒死状态的牌（每回合限一次）。'],
  58: ['带方', '你的属性【杀】不能被响应。'],
  59: ['临邛', '你可以令任意名角色同时弃置一张牌。'],
  60: ['祁县', '你可以重铸一张装备牌，视为使用一张【杀】或【过河拆桥】（每回合限一次）。'],
  61: ['雁门', '你从牌堆中获得一张武器牌和一张进攻坐骑牌。'],
  62: ['九原', '你使用【杀】可以额外指定任意名目标。'],
  63: ['武乡', '你从牌堆中获得一张【火攻】。'],
  64: ['玉门', '已连环的角色不能响应你的牌。'],
  65: ['武威', '你使用伤害牌可以额外指定一个目标（每回合限一次）。'],
  66: ['居延', '你从牌堆中获得三张攻击范围各不相同的武器牌。'],
  67: ['敦煌', '你的【杀】被抵消后，你摸一张牌。'],
  68: ['宁州', '你使用的【杀】不能被抵消，且造成的伤害均视为体力流失。'],
  69: ['哀牢', '你可以令一名角色选择：其弃置两张牌，或其失去1点体力。'],
  70: ['滇池', '一名角色受到火焰伤害后，你可以令其失去1点体力（每回合限一次）。'],
  71: ['并州', '你可以视为使用一张【决斗】。'],
  72: ['南涪', '你可以失去1点体力，视为使用一张【杀】。'],
  73: ['雍州', '你可以摸两张牌，然后将手牌弃至手牌上限。'],
  74: ['幽州', '你加1点体力上限。'],
  75: ['凉州', '你可以将一张黑色牌当【杀】使用。'],
  76: ['乐安', '你从牌堆获得一张属性【杀】和一张【铁索连环】。'],
  77: ['沛县', '你的普通锦囊牌不能被响应。'],
  78: ['谯县', '你受到伤害后，可以摸一张牌。'],
  79: ['汝南', '你可以令一名角色摸等同于你手牌上限的牌。'],
  80: ['武都', '你使用牌无次数限制。'],
};

const list = value => Array.isArray(value) ? value : [];
const text = value => typeof value === 'string' ? value.trim() : '';
const rewardId = value => typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;

function effectLabel(effect) {
  if (!effect) return '';
  const count = Number(effect.Param1), distance = Number(effect.Param2);
  if (Number.isSafeInteger(count) && count > 0) {
    switch (Number(effect.EffectID)) {
      case 1: return `摸${count}张`;
      case 2: return `回复${count}点`;
      case 3:
        if (DIRECTIONS[count - 1] && Number.isSafeInteger(distance) && distance > 0) {
          return `向${DIRECTIONS[count - 1].compass}移${distance}格`;
        }
    }
  }
  return '效果未知';
}

export function cityGuide(ctx, state, board) {
  const config = state?.mapConfig;
  const cells = board?.neighbors ?? new Set(list(config?.Cells).map(Number));
  const drawn = new Set(list(state?.drawnCells).map(value => onBoard(value, cells)));
  drawn.add(board?.start ?? onBoard(state?.currentPos || config?.PreCell, cells));

  const table = read(() => ctx.game?.getConfigData?.('cha_spellextend'));
  const rewards = list((table?.root ?? table)?.PXreward);
  const ids = new Map(), effects = new Map();
  for (const reward of list(config?.RewardCells)) {
    // 26 identifies the province bonus, outside the 5 × 5 board.
    const cell = Number(reward?.CellID) === 26 ? 26 : onBoard(reward?.CellID, cells);
    if (cell) ids.set(cell, rewardId(reward.RewardID));
  }
  for (const effect of list(config?.SpecialCells)) {
    const cell = onBoard(effect?.CellID, cells);
    if (cell && cell !== 26) effects.set(cell, effect);
  }

  function entry(cell) {
    const id = ids.get(cell);
    const live = Number.isSafeInteger(id) && id > 0 && rewards.find(item => rewardId(item?.ID) === id);
    const fallback = REWARDS[id];
    const name = text(live?.name) || fallback?.[0];
    const desc = text(live?.desc) || (name === fallback?.[0] && fallback?.[1]);
    return {
      cell, name: name || (cell === 26 ? text(config.name) || '州技能' : `第${cell}格`),
      desc: desc || '技能未知', effect: effectLabel(effects.get(cell)), drawn: cell !== 26 && drawn.has(cell),
    };
  }

  const province = ids.has(26) ? entry(26) : null;
  const locations = new Set([...ids.keys(), ...effects.keys()]);
  locations.delete(26);
  const cities = [...locations].sort((a, b) => a - b).map(entry);
  return { name: text(config?.name) || province?.name || '', province, cities };
}
