// Native CardBaseType is a bit mask (BASIC=2, JINNANG=4, EQUIP=8).
export const HAND_GROUP_NAMES = ['杀', '闪', '桃酒', '未知', '顺拆', '输出', '杂项', '兵乐', '未知', '装备'];
const groups = [
  ['杀', '普通杀', '火杀', '火焰杀', '雷杀', '雷电杀', '冰杀', '冰霜杀'], ['闪'], ['桃', '酒'], [],
  ['顺手牵羊', '过河拆桥', '无中生有', '铁索连环'],
  ['决斗', '南蛮入侵', '万箭齐发', '火攻'], ['无懈可击', '五谷丰登', '桃园结义', '借刀杀人'],
  ['乐不思蜀', '兵粮寸断', '闪电'], [], [],
];
export function handTypeKey(card = {}) {
  if (card.IsEquipCard || card.CardBaseType === 8) return [9, 0];
  const name = String(card.CardName ?? card.name ?? card.Name ?? '');
  // Attribute Sha can share the displayed name “杀”; the native subtype
  // comparator remains the tie breaker for the attribute variants.
  if (card.FirstIndexSkillID === 1 || groups[0].includes(name)) {
    const cls = String(card.ClassName ?? card.cardClass ?? '').split('.').at(-1);
    const attribute = /^(?:火|雷|冰)/.test(name) || ['HuoShaNCard', 'LeiShaNCard', 'BingShaNCard'].includes(cls) || Number(card.SubType) > 0;
    return [0, attribute ? 1 : 0];
  }
  for (let group = 1; group < groups.length; group++) {
    const rank = groups[group].indexOf(name);
    if (rank >= 0) return [group, rank];
  }
  return [card.IsJinNangCard || card.CardBaseType === 4 ? 8 : 3, 0];
}
export function compareHandTypes(a, b) {
  const left = handTypeKey(a), right = handTypeKey(b);
  return left[0] - right[0] || left[1] - right[1];
}
// Prefer whole-hand planning. Single-card conversions already highlight
// eligible cards in the client and should not change the sorting basis.
// Use skill IDs, since different editions of the same skill can differ.
const smartRules = [
  // 牌序、点数差与点数和
  ['number', [
    3686, 3685, 3948, 291, 227, 963, 965, 3238, // 诱阙、卸尾、讨怀、资援、枪舞、观潮、募兵、异兆
    3329, 3433, 3440, 3499, 3693, 3695, 7211, 14163, // 和衷、弹雀、易城、鸿图、苦渡、奋驽、笳音、恃才
    21053, 21054, 21114, // 行图、爵制、异兆
  ]],
  // 按牌名字数规划用牌次序、展示或组合手牌
  ['nameLength', [3188, 3267, 3320, 3322, 3482, 3483, 3785]], // 摧破、啸咏、捷谏、迂志、承启、诫厉、期期
  // 颜色组合与手牌结构
  ['color', [
    101, 3269, 14169, // 双雄：判定或弃牌决定本回合可作决斗的整组手牌
    4007, 14162, 490, 747, 976, 993, 3103, 3114, // 夏晟、乱击、秉壹、怀异、锦织、恪守、冰心、化木
    3125, 3462, 3511, 3726, 3746, 3777, 3855, // 秉壹、合讨、联句、抚宁、智绝、妙弦、知意
    3861, 4011, 21035, 21048, // 蹈火、竭勇、怀异、奋音
  ]],
  // 花色组合、收集与连续用牌
  ['suit', [
    102, 891, 2143, 317, 306, 849, 443, 771, // 乱击、乱击、乱击、龙魂、业炎、业炎、精策、瑰藻
    796, 814, 921, 961, 1203, 2127, 2147, 3029, // 通博、成略、魄袭、观微、寅虎、千幻、谋断、约俭
    3090, 3100, 3172, 3181, 3224, 3312, 3537, 3560, // 博图、清靓、点盏、驭衡、点盏、扫谷、历勇、精策
    3652, 3659, 3692, 3699, 3822, 3830, 3832, 3838, // 切议、捷悟、绝途、绝颜、移势、清绝、束统、绮武
    3872, 3886, 3944, 4018, 4021, 4022, 4025, 4031, // 拾昔、清靓、酉鸡、坚白、茂著、尽览、醉锋、霞举
    4032, 4058, 7011, 7014, 7106, 14220, 21026, 21040, // 承望、博图、权变、昭然、幻视、诈戾、秉清、同礼
    21045, 21047, 21067, 21140, // 擎北、横骛、清正、清正
  ]],
  // 点数衔接、响应和特殊点数
  ['number', [
    491, 901, 3137, 3140, 3337, 3369, 14164, 21003, // 渐营、过论、圣质、权道、侻失、跒倔、渐营、龙吟
    21060, 21074, // 渐营、渐营
  ]],
  // 连续拼点或一轮内多次选牌拼点
  ['number', [
    281, 455, 684, 791, 3307, 3394, 3416, 3594, // 激词、惴恐、奋钺、专对、激词、逐日、巧说、惴恐
    3618, 3771, 3882, 7195, 14037, // 愎果、孤城、承恩、孤城、妖王
  ]],
  ['nameLength', [3340, 3342]], // 沉雅、简远按字数重铸
  // 花色配合与多张牌的取舍
  ['suit', [
    713, 772, 865, 3091, 3096, 3245, 3338, 3519, // 反间、讥谀、法箓、诱言、婉嫕、天候、百出、立文
    3577, 3609, 3854, 3883, 3903, // 煮酒、弓骑、择行、酒诗、天候
  ]],
  // 颜色分布、批量弃置与连续用牌
  ['color', [
    270, 294, 424, 954, 1316, 2146, 3098, 3134, // 去疾、黠慧、智愚、断发、红莲、克己、烈节、飞白
    3163, 3200, 3268, 3480, 3549, 3559, 3655, 3850, // 正订、红莲、联诛、夺首、狡威、敬重、司兵、遁迹
    3851, 4008, 7030, 7032, 7108, 7123, 7177, 14142, // 云影、秋暮、才望、才望、弦思、连枝、征郡、烈节
    21038, 21079, // 偏宠、智愚
  ]],
];
const skillPriority = new Map();
smartRules.forEach(([, ids], rank) => {
  for (const id of ids) skillPriority.set(id, rank);
});

export function smartHandMode(seat) {
  // GetAllSkills includes both generals and acquired skills. HasSkill(id)
  // alone would also search every card in hand for every candidate ID.
  const skills = seat?.GetAllSkills?.();
  if (Array.isArray(skills)) {
    let best = smartRules.length;
    for (const skill of skills) {
      const id = Number(skill?.ID ?? skill?.SkillId ?? skill?.SpellId ?? skill);
      const rank = skillPriority.get(id);
      if (rank < best && seat.HasSkill?.(id, true) !== false) best = rank;
    }
    return smartRules[best]?.[0] ?? 'type';
  }
  if (typeof seat?.HasSkill === 'function') {
    for (const [mode, ids] of smartRules) {
      if (ids.some(id => seat.HasSkill(id, true))) return mode;
    }
  }
  return 'type';
}
export function handGroup(card, mode) {
  if (mode === 'nameLength') {
    // ChengQi uses the first skill name. The printed card title can differ.
    const skill = card?.FirstSkill;
    const name = skill?.SkillName || card?.CardName || card?.name || card?.Name;
    if (Number(skill?.ID ?? card?.FirstIndexSkillID) === 14 || name === '借刀杀人') return 2;
    return typeof name === 'string' && name.length ? name.length : Number.MAX_SAFE_INTEGER;
  }
  if (mode === 'color') {
    const suit = Number(card?.FlowerOnSeat ?? card?.CardFlower);
    return suit === 3 || suit === 4 ? 0 : suit === 1 || suit === 2 ? 1 : 2;
  }
  return mode === 'type' ? handTypeKey(card)[0] : mode === 'suit' ? Number(card?.FlowerOnSeat) || 0 : Number(card?.CardNumber) || 0;
}

// Consume spare width as group gaps first, then compress cards continuously.
// A hovered card retains the native full-width reveal before the next card.
export function groupedHandLayout(cards, mode, width, cardWidth, nativeGap = 2) {
  if (!cards.length || !(width >= cardWidth) || !(cardWidth > 0)) return null;
  const keys = cards.map(ui => handGroup(ui.Card, mode));
  const breaks = keys.map((key, i) => i > 0 && key !== keys[i - 1]);
  const count = breaks.filter(Boolean).length, n = cards.length;
  const normal = Math.max(0, nativeGap);
  const spare = width - n * cardWidth - (n - 1) * normal;
  const gap = count ? Math.max(0, Math.min(cardWidth * 0.25, spare / count)) : 0;
  const hovered = cards.slice(0, -1).filter(ui => ui.RollOvered).length;
  const compressible = n - 1 - hovered;
  const step = spare >= 0 ? cardWidth + normal : compressible > 0
    ? Math.max(0, (width - cardWidth - hovered * (cardWidth + normal)) / compressible) : cardWidth + normal;
  let x = 0;
  const positions = cards.map((ui, i) => {
    if (i) x += (cards[i - 1].RollOvered ? cardWidth + normal : step) + (breaks[i] ? gap : 0);
    return x;
  });
  return { positions, keys, gap, overlapping: step < cardWidth, width: x + cardWidth };
}
