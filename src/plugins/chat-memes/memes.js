import { read } from '../../shared/info-runtime.js';

// 沿用 0.1.1 的三国台词与网络梗清单。
export const MEMES = [
  '接着奏乐，接着舞！',
  '我吕布飘零半生，只恨未逢明主',
  '公若不弃，布愿拜为义父',
  '义父在上，请受孩儿一拜',
  '奉先我儿，何在',
  '三姓家奴，休走',
  '我儿奉先何在',
  '我从未见过如此厚颜无耻之人',
  '好你个诸葛村夫',
  '诸葛村夫，你敢',
  '丞相何故发笑',
  '我笑那周瑜无谋，诸葛亮少智',
  '丞相，我有一计',
  '此计可安天下',
  '主公，我有一计',
  '说出吾名，吓汝一跳',
  '我乃零陵上将邢道荣',
  '吾有上将潘凤，可斩华雄',
  '我部悍将刘三刀，三刀之内必取吕布首级',
  '末将愿往',
  '此乃驱虎吞狼之计',
  '宁教我负天下人，休教天下人负我',
  '大丈夫生于天地间，岂能郁郁久居人下',
  '我剑也未尝不利',
  '公不见丁建阳、董卓之事乎',
  '天下英雄，唯使君与操耳',
  '此间乐，不思蜀也',
  '我计不成，乃天命也',
  '天亡我也，非战之罪',
  '既生瑜，何生亮',
  '周郎妙计安天下，赔了夫人又折兵',
  '曹贼，奸贼，恶贼，逆贼',
  '国贼董卓，人人得而诛之',
  '苦肉计，一个愿打一个愿挨',
  '大耳贼，休走',
  '织席贩履之辈，也敢妄称皇叔',
  '我四世三公，门生故吏遍天下',
  '吾观颜良，如插标卖首耳',
  '关将军真乃神人也',
  '我虽年迈，尚能提刀',
  '老将出马，一个顶俩',
  '我乃常山赵子龙',
  '吾乃燕人张翼德，谁敢与我决一死战',
  '子龙一身都是胆',
  '不求同年同月同日生，但求同年同月同日死',
  '二弟三弟，随我杀出重围',
  '我乃中山靖王之后',
  '俺也一样',
  '军师，俺也一样',
  '哥哥，俺也一样',
  '主公，别开枪，自己人',
  '你可以打得再烂一点儿',
  '请收下我的膝盖',
  '孙十万，又来送人头了',
  '昏君，昏君啊',
];

function shown(node) {
  return node && !node.destroyed && node.visible !== false && node.displayedInStage !== false;
}

export function sendMeme(ctx, text) {
  const chat = read(() => ctx.game.getScene()?.chatViewUI);
  const input = read(() => chat?.chatInput);
  if (!shown(chat) || !shown(input)) return 'no-chat';
  const send = read(() => chat.sendHandler);
  const initial = read(() => input.text);
  if (typeof send !== 'function' || typeof initial !== 'string' || !text) return 'no-send';
  if (initial || read(() => chat.shareuiparm)) return 'has-draft';

  try {
    input.text = text;
    send.call(chat);
  } catch {
    return 'error';
  } finally {
    // The native handler takes the message synchronously. Preserve any text it replaces.
    if (read(() => input.text) === text) read(() => { input.text = initial; });
  }
  return null;
}
