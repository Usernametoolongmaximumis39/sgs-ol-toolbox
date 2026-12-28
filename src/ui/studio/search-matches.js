// Only the whole, local Beijing calendar day is available here. The
// plugin's own controls remain the destination for other dates or filters.
import {resultFields} from './result-summary.js';

export const resultsScope='本机开局日按北京时间算。平局和未知不计入胜率。';
export const resultLabels={played:'场次',rate:'胜率',wins:'胜场',losses:'负场',draws:'平局',unknown:'结果未知'};

const day=/今天|今日|今儿|今个|本日|从零点/;
const record=/战绩|战况|战果|比赛记录|对局(?:记录|情况)|战斗记录|打牌记录|输赢|胜负(?:场次)?/;
const metrics=[
  ['rate',/胜率|赢率|获胜比例|胜局占比/],
  ['unknown',/(?:多少|几)[场局把盘](?:结果|胜负)?(?:未知|不明)|(?:结果|胜负|战绩)?(?:未知|不明)(?:结果)?(?:的)?(?:场次|场数|局数|对局|记录|(?:有|是)?(?:多少|几)[场局把盘])/],
  ['draws',/几平(?!局)|平局(?:数|场次)?|平场|和局|打?平(?:了|过)?(?:多少|几)[场局把盘]|(?:多少|几)[场局把盘](?:是)?平局/],
  ['wins',/有没(?:有)?赢过|赢过吗|几胜(?!场|率|局)|胜场(?:数|次)?|赢的?[场局]数|胜局(?:数|场次)?|(?:获胜|赢|胜)(?:了|过)?(?:多少|几)[场局把盘]|(?:多少|几)[场局把盘](?:是)?(?:胜利|获胜|赢|胜)(?!率|场|局)(?:了)?/],
  ['losses',/有没(?:有)?输过|输过吗|几负(?!场|局)|负场(?:数|次)?|输的?[场局]数|败场(?:数|次)?|[负败]局(?:数|场次)?|(?:失败|输|败|负)(?:了|过)?(?:多少|几)[场局把盘]|(?:多少|几)[场局把盘](?:是)?(?:失败|输|败|负)(?:了)?/],
  ['played',/(?:对局|比赛|游戏|开局|完成|已结束|结算|打牌)?(?:场数|场次|局数|总局数|总场数)|(?:打|玩|完成|结算|结束|参加|开)(?:了|过)?(?:多少|几)[场局把盘]|(?:多少|几)[场局把盘](?:对局|比赛|游戏)/]
];
// Players often compare related outcomes in one short phrase. The order
// matters when the same request is also used to build a temporary monitor.
const outcomes=/[输赢胜负][得的]?多(?:还是|或是)[输赢胜负][得的]?多|(?:输赢平|赢输平|负胜平|胜负平)(?:各|分别)?(?:有|是)?(?:多少|几)[场局把盘]?/g;
const outcomeKey={赢:'wins',胜:'wins',输:'losses',负:'losses',平:'draws'};

// Match left to right, once per phrase. “未知场次” must not add the
// overall count, and “打了几局，胜率多少” must not add wins.
const terms=new RegExp(metrics.map(([key,pattern])=>'(?<'+key+'>'+pattern.source+')').join('|'),'g');
const neutral=/本号|这号|大概|大约|约为|请问|请|麻烦|帮我|给我|告诉我|我想|我要|想要|能不能|可以|能否|如何|怎么样|怎么|查询|查看|查查|查一下|看一下|看看|显示|本机|当前账号|这个账号|我自己|自己|本人|我|北京(?:时间)?|今天|今日|今儿|今个|本日|从零点|现在|当前|目前|一共|总共|总计|共|已经|已|三国杀(?:ol)?|打牌|打了|玩了|对局|游戏|比赛|开局|结算|记录|数据|详情|明细|统计|总览|概览|情况|怎样|多少|几成|百分之几|几|有|是|了|呢|啊|呀|吗|吧|的|在|能|到|把|查|看|下|想|还|这|个|得|都|为|只|各|次|数|上|里|场|局/g;
const link=/放到|放进|放在|摆在|挂在|放|挂|移到|单独|拖出|拖到|固定|钉住|悬浮|桌面|常驻|局内|右上|右下|左上|左下|角|副屏|小屏|二屏|另开|另[一外](?:个|台|块)?|第二屏|第二块屏|显示器|窗口|置顶|独立窗|小窗|分离|新窗|弹出|画中画|浮窗|分屏|多屏|自选栏?|状态栏|悬浮条|快捷栏|小横条|组合栏|一起|组合|一栏|同一[个条]?栏|打开|开|口|进|以及|分别|还有|加上|和|与|及|[+\/＆&]/g;
const assets=/今日元宝|元宝|金锭|金元|绑元|收入|支出|收支|花费|开销|消费|账本|赚了|花了/g;
const blank=word=>' '.repeat(word.length);
const remove=(q,pattern)=>q.replace(pattern,blank);
const unsupported=()=>({kind:'plugin',id:'appearances',reason:'scope'});

// Preserve offsets even for a short form such as 无懈, a suit symbol,
// or a mode-specific name. Only mask spans that the card parser matched.
function withoutCards(q,cards,slash){
  let rest=remove(q,slash);
  for(const card of cards){
    for(const [index,name] of card.wanted.entries()){
      const at=card.order[index],length=card.lengths?.[index]||name.length;
      rest=rest.slice(0,at)+' '.repeat(length)+rest.slice(at+length);
    }
  }
  if(cards.length)rest=rest.replace(/未见牌?|牌堆|总数|剩余|还剩|张/g,blank);
  return rest;
}
const remainder=q=>q.replace(link,'').replace(neutral,'').trim();

// Amounts cover this account's entire day. A count of transactions,
// a particular source, or another player's name cannot be answered by it.
const otherOwner=/他人|别人|好友|朋友|其他[号人]|[你他她]们?|对面|对方|对手|敌方|谁|小号|大号|全服|跨服|全区|其他玩家|所有账号/;
const specificFlow=/几[笔次]|多少[笔次]|笔数|次数|哪[一几]笔|每[一笔次]|单笔|最多|最大|最少|最小|来源|用途|领取|返利|活动|签到|奖励|抽奖|赢了|输了|输赢/;
const cashTerms=/三国杀(?:ol)?|元宝|金锭|金元|yb|绑元|普通|[非未不无]?绑定?|限时|临时|永久|免费|付费|各种|各类|总额|金额|汇总|总和|累计|合共|全天|整天|账本|账单|账目|流水|收入|进账|入账|收支|收了|收到|到账|获得|领了|收获|流入|转入|转出|支出|开销|开支|消耗|消费|买了东西|花销|花费|花|扣|使用|用|掉|出去|去了|损失|净变动|变动|差额|结余|净额|净增|净减|净|盈利|盈亏|赚|亏|挣|支取|都加到|加到|分开|合计|共计|实时|大约|大概|问下|知道|并|又|总|颗|枚|还剩|剩下|从|至/g;
export function dailyCashLimit(q,{cards,games,slash,otherAsset}){
  const source=withoutCards(games?.scope||q,cards,slash)
    .replace(/^(?:请问|麻烦|请)?你(?:知道|能不能|可以|能否|能|帮我|给我)/,blank);
  if(otherOwner.test(source))return 'owner';
  if(/刚才|刚刚|刚[花用收扣买]|上一?笔|这一?笔|这次|上一?次|最新|近来|前面|一会儿|前[几一二三四五六七八九十0-9]+笔/.test(q))return 'period';
  if(games&&games.kind!=='results')return 'scope';
  if(specificFlow.test(source))return 'scope';
  const rest=source.replace(new RegExp(otherAsset.source,'g'),blank).replace(cashTerms,blank);
  if(remainder(rest))return 'scope';
}

export function dailyResults(q,{cards,slash,limited,bar,corner,separate}){
  const today=day.test(q),show=bar||corner||separate;
  const positions=new Map();
  const remember=(key,at)=>positions.set(key,Math.min(at,positions.get(key)??Infinity));
  let scope=q.replace(outcomes,(phrase,start)=>{
    for(const [i,c] of [...phrase].entries())if(outcomeKey[c])remember(outcomeKey[c],start+i);
    return blank(phrase);
  });
  scope=remove(scope,record);
  for(const term of scope.matchAll(terms)){
    const key=Object.keys(term.groups).find(key=>term.groups[key]);
    remember(key,term.index);
  }
  const general=q.search(record);
  const specific=positions.size>0;
  if(!specific&&general<0)return;
  if(/(?:输赢|胜负)(?:了|多少|的|几枚)?(?:元宝|金[锭元]|欢乐豆|豆子)|(?:元宝|金[锭元]|欢乐豆|豆子)(?:的)?输赢/.test(q))return;
  // Keep an unqualified “战绩”, “胜率” or “胜场” linked to the original
  // panel. In a bar or a window, label individual readings as today's.
  if(!today&&!show&&!/(?:打|玩|赢|输|平|胜|负)(?:了|过)?(?:多少|几)[场局把盘]/.test(q))return;
  if(limited)return unsupported();
  scope=remove(scope,terms);
  const rest=withoutCards(scope,cards,slash).replace(assets,blank);
  if(remainder(rest))return unsupported();
  const chosen=specific?[...positions.keys()].sort((a,b)=>positions.get(a)-positions.get(b)):resultFields.map(id=>id.slice(8));
  const order=Object.fromEntries(chosen.map(key=>[key,positions.get(key)??general]));
  return {kind:'results',metrics:chosen,order,directed:specific,bar,corner,separate,scope};
}
