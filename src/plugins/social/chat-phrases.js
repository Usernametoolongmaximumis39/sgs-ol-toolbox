import { isNativeNodeMounted } from '../../shared/native-tree.js';
import { read } from '../../shared/safe-read.js';

// 台词清单来自 dafeiyu-6668 的聊天热梗投稿（#7，MIT）。
export const CHAT_PHRASES = Object.freeze([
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
]);

// The classic client's chat view uses these channel IDs for the native send handler.
const CHANNEL = { WORLD: 0, SYSTEM: 1, GUILD: 2, ROOM: 3, PRIVATE: 4, TEAM: 6, CAMP: 7 };
const TEXT_CHANNELS = new Set([CHANNEL.GUILD, CHANNEL.ROOM, CHANNEL.PRIVATE, CHANNEL.TEAM, CHANNEL.CAMP]);

export function sendChatPhrase(ctx, phrase) {
  const stage = read(() => ctx.window.Laya.stage);
  const chat = read(() => ctx.game.getScene().chatViewUI);
  const channel = read(() => chat.currentShowChanel);
  if (!read(() => isNativeNodeMounted(chat, stage, 64, true))) return '请先打开游戏聊天。';
  if (channel === CHANNEL.SYSTEM || read(() => chat.IsSysChannel)) return '系统频道不能发言。';

  const input = read(() => chat.chatInput);
  if (!read(() => isNativeNodeMounted(input, stage, 64, true))) return '请先展开游戏聊天的输入栏。';
  if (channel === CHANNEL.WORLD || read(() => chat.IsAllChannel)) return '世界频道可能消耗诏令，请使用游戏原生发送。';
  if (!TEXT_CHANNELS.has(channel) || !read(() => !chat.DisableViwerTalk && input.mouseEnabled !== false && input.editable !== false)) {
    return '当前频道无法快捷发言。';
  }
  if (channel === CHANNEL.PRIVATE && !read(() => {
    const title = chat.pTitleView;
    return isNativeNodeMounted(title, stage, 64, true) && title.NickName.trim();
  })) return '请先在游戏聊天里选定私聊对象。';

  const send = read(() => chat.sendHandler);
  const initial = read(() => input.text);
  if (typeof send !== 'function' || typeof initial !== 'string') return '游戏聊天暂时无法发送。';
  if (initial || read(() => chat.shareuiparm)) return '请先处理游戏聊天里的草稿或待发送的分享。';

  const maxChars = read(() => chat.maxChars);
  if (maxChars > 0 && phrase.length > maxChars) return '这句台词超过了当前频道的字数限制。';
  try {
    input.text = phrase;
    if (input.text !== phrase) {
      input.text = initial;
      return '当前输入框无法完整接收这句台词。';
    }
    send.call(chat);
    return '';
  } catch (error) {
    ctx.reportError?.(error);
    return '游戏聊天调用失败。';
  } finally {
    if (read(() => input.text) === phrase) read(() => { input.text = initial; });
  }
}

const styles = `
.sgs-social-phrases{min-width:0;color:var(--sgs-text);font:calc(12px + var(--sgs-font-offset,0px))/1.55 var(--sgs-font,sans-serif)}
.sgs-social-phrases summary{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:32px;padding:0 3px;list-style:none;cursor:pointer}
.sgs-social-phrases summary::-webkit-details-marker{display:none}
.sgs-social-phrases summary svg{width:14px;height:14px;flex:none;color:var(--sgs-muted);transform:rotate(-90deg)}
.sgs-social-phrases[open] summary svg{transform:none}
.sgs-social-phrases p{margin:3px 3px 7px;color:var(--sgs-muted);overflow-wrap:anywhere}
.sgs-social-phrases .phrase-status{color:var(--sgs-danger)}
.sgs-social-phrases .phrase-status:empty{margin:0}
.sgs-social-phrases .phrase-list{max-height:min(260px,40vh);overflow:auto;overscroll-behavior:contain}
.sgs-social-phrases .phrase-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(166px,100%),1fr));gap:5px;padding:3px 0}
.sgs-social-phrases button{appearance:none;min-width:0;min-height:32px;padding:5px 8px;border:1px solid var(--sgs-border);
  border-radius:7px;background:var(--sgs-raised);color:var(--sgs-text);text-align:left;font:inherit;white-space:normal;overflow-wrap:anywhere;cursor:pointer}
.sgs-social-phrases button:hover,.sgs-social-phrases summary:hover{color:var(--sgs-accent)}
.sgs-social-phrases button:hover{border-color:var(--sgs-accent)}
.sgs-social-phrases button:focus-visible,.sgs-social-phrases summary:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:-2px}
`;

export function renderChatPhrases(ctx, container) {
  const doc = ctx.document;
  const details = doc.createElement('details');
  details.className = 'sgs-social-phrases';
  const heading = doc.createElement('summary');
  heading.append('快捷台词', ctx.ui.icon('chevron'));

  const style = doc.createElement('style');
  style.textContent = styles;
  const help = doc.createElement('p');
  help.textContent = '点击台词立即发到游戏当前频道。世界频道请在游戏内发送。';
  const status = doc.createElement('p');
  status.className = 'phrase-status';
  status.setAttribute('role', 'status');
  const list = doc.createElement('div');
  list.className = 'phrase-list';
  const grid = doc.createElement('div');
  grid.className = 'phrase-grid';

  for (const [index, phrase] of CHAT_PHRASES.entries()) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.dataset.phrase = String(index);
    button.textContent = phrase;
    grid.append(button);
  }
  list.append(grid);
  const stopClick = ctx.scope.listen(list, 'click', event => {
    const button = event.target.closest('button[data-phrase]');
    if (!button || !list.contains(button)) return;
    status.textContent = sendChatPhrase(ctx, CHAT_PHRASES[Number(button.dataset.phrase)]);
  });
  const stopRepeat = ctx.scope.listen(list, 'keydown', event => {
    if (event.repeat && event.key === 'Enter') event.preventDefault();
  });
  details.append(heading, style, help, status, list);
  container.append(details);
  return () => { stopClick(); stopRepeat(); details.remove(); };
}
