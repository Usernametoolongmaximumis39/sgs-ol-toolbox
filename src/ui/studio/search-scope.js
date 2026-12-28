// An unseen count cannot tell us which player holds a card, which cards
// have been played, or how often someone has used a card.
const opponent=/对面|对手|对方|[我你咱]们|对家|别人|其他玩家|其他人|他人|队友|敌方|敌人|上家|下家|主公|忠臣|内奸|反贼|(?<!斗)地主|农民|有人|谁|哪位|[一二三四五六七八九十\d]+号位?|[你他她](?:们|手|还|有|拿|的|打|出|用|能|剩)/;
const held=/手(?:里|上|中)|手牌(?:中|里|有|还)|持有|拿着|藏着|(?:我|自己)(?:这把|这局|现在|目前|就|共|总)?(?:还)?(?:有|拿|持|剩|留|的)/;
const past=/(?:打出?|出|使?用|弃(?:掉|置)?|丢|消耗|耗|交|吃|喝|出现)(?:过|掉|完|去|出|了)|已经(?:打|出|用|弃|见)|(?<![没未])见过|已用|已出|已打|已见|用过|弃过/;
const quantity=/几(?:张|次|下|个)|多少|总共|一共|次数|张数|数量|统计/;

// Catch an unknown name such as “刘备还有几张闪” without reading names or
// any account data. Do not treat “桃还有几张” or “请问还有几张闪” as a name.
function subject(q,cards){
  const prefix=q.match(/^([\u3400-\u9fff]{2,7}?)(?:现在|目前|总共|一共)?还?(?:有|剩|能出|能用)(?:几|多少|没|.{1,6}(?:吗|吧|么)$)/)?.[1];
  if(!prefix||/我|杀|场上|开局|本局|这局|这把|本场|场内|局内|局里|本回合|这回合|当前|现在|目前|局面|牌|全局|多少|知道|请问|看|查|想问|告诉|一下|算|数量|剩下|今天|今日|还有|未见|能否|可以|三国|游戏|回合|总共|自己|本人/.test(prefix))return false;
  return !cards.some(x=>x.order.some(at=>at<prefix.length));
}

export const ownershipWords=q=>opponent.test(q)||held.test(q)||past.test(q)||/^[\u3400-\u9fff]{2,7}有.{1,6}(?:吗|吧|么)$/.test(q);
export function requestedScope(q,cards,slash){
  const card=cards.length===1&&cards[0].wanted.length===1&&!cards[0].mixed?cards[0]:null;
  const name=card?.group==='name'?card.wanted[0]:'';
  const named=cards.some(x=>x.wanted.length);
  const hand=/手牌|手里|手中|手上|[你我他她]的牌(?:吗|呢|还|有|没|$)/.test(q);
  const asksAboutCards=named||hand||/明牌|手里|手中|手上|几张牌|多少张牌|什么牌|的牌(?:还|有|剩)/.test(q);
  if(!asksAboutCards&&!slash)return;
  const compared=cards.some(item=>item.compare&&item.wanted.length>1);
  const other=opponent.test(compared?q.replace(/谁(?:更|比较)?[多少]/g,''):q)||subject(q,cards);
  const all=/全局|未见|没见过|剩余牌堆|未出现/.test(q);
  const report=name?['查未见的'+name,'全局未见牌里还有几张'+name]:['查全局未见牌','未见牌'];
  if(other&&slash){
    return {kind:'clarify',title:'无法按玩家查出杀次数',description:'这里只能查本回合显示的剩余次数。',options:[['本回合剩余次数','剩余出杀次数'],report]};
  }
  if((named||quantity.test(q)||other&&/什么牌/.test(q))&&past.test(q)&&!all&&!(slash&&/还(?:能|可)/.test(q))){
    const options=[['最近用牌','最近用牌'],['本回合弃牌','本回合弃牌']];
    if(slash||name==='杀')options.unshift(['剩余出杀次数','剩余出杀次数']);
    else options.unshift(report);
    return {kind:'clarify',title:quantity.test(q)?'无法汇总已用次数':'请查看本回合记录',description:'未见数无法说明哪些牌已经打出或弃置。',options};
  }
  if(!asksAboutCards||all||!other&&!/我|自己/.test(q)&&cards.some(x=>x.criteria?.zone==='手牌'))return;
  const asksCount=quantity.test(q);
  if(/标签|整理|排序|不透明|透明度|理牌|倒计时|每行|一排|设置|显示方式|调整大小/.test(q)||!asksCount&&/明牌|可见牌|公开牌/.test(q))return;
  if(!(other||held.test(q))||!(asksCount||hand||named||/谁有|谁的/.test(q)))return;
  const self=/(?:^|[^诉给帮替])我(?:这把|这局|现在|目前|还|手|有|的|剩|拿)|自己/.test(q)&&!other;
  return {kind:'clarify',title:'不能据此判断手牌',
    description:self?'请在游戏手牌区查看自己的牌。全局未见数无法按玩家统计。':'全局未见数无法说明某位玩家手里有什么牌。明牌只显示已经公开的信息。',
    options:self?[report]:[report,['了解明牌显示','他人明牌']]};
}

// Subtypes and intersections may sound like a single card name in Chinese.
// Offer the original table or individual counts, never the parent's total.
export function unsupportedGrouping(q, cards) {
  if (/动画|特效|主题|背景|皮肤|明牌|牌面|卡面|牌背|颜色设置/.test(q)) return;
  if (/(?<![非无没])属性的?杀/.test(q) && !/没有属性/.test(q)) {
    return {kind:'clarify',title:'请按杀的种类查看',description:'未见牌没有合并的属性杀统计。可以分别查牌名。',
      options:[['查火杀','火杀'],['查雷杀','雷杀'],['查看所有牌名','按牌名看未见牌']]};
  }
  const color=q.match(/([红黑])(?:色的?|的)(?=.)|([红黑])(?=牌|闪|酒|无懈)/);
  const names=cards.find(item=>item.group==='name')?.wanted||[];
  if (color&&names.length===1&&!['红杀','黑杀'].includes(names[0])) {
    const suits=(color[1]||color[2])==='红'?['红桃','方块']:['黑桃','梅花'];
    const name=names[0];
    return {kind:'clarify',title:'请选择具体花色',description:'未见牌不能按颜色和牌名交叉统计。可在原牌表按花色筛选。',
      options:[...suits.map(suit=>[suit+' · '+name,suit+'的'+name+'还有几张']),['卡牌组合查询','卡牌组合查询']]};
  }
  if (/红牌|黑牌|[红黑无]色的?牌/.test(q) || color&&names.some(name=>!['红杀','黑杀'].includes(name))) {
    return {kind:'clarify',title:'按花色分别查看',description:'没有合并的颜色统计。可以分别查看各花色，或去原牌表筛选。',
      options:[['按花色看未见牌','按花色看未见牌'],['卡牌组合查询','卡牌组合查询']]};
  }
}

// Ambiguous short queries only lead to more specific searches. Nothing
// from an arbitrary input is reinterpreted as a destination or action.
const choices=[
  [/^(?:怎么|如何|我想|我要)?多选(?:功能|模式)?$/,'想同时查看什么？','可以并排看几种牌，也可以组合不同数据。',
    [['多选未见牌','多选查牌'],['统计项放在一起','自选栏'],['组合条件筛牌','卡牌组合查询']]],
  [/^(?:怎么|如何|我想|我要)?(?:拖出|分离|单独显示|拆出|拆开)(?:功能|面板)?$/,'想单独显示什么？','可以选择一个控件、一个面板或一组统计。',
    [['单独显示一个控件','单项拖出'],['分离插件面板','把皮肤管理面板单独拖出来'],['选择几项统计','自选栏']]],
  [/^(?:查|查看|查询|看)?手牌(?:查询|设置)?$/,'想看哪项手牌功能？','全局未见数不能用来判断某位玩家手里有什么牌。',
    [['手牌整理','手牌自动整理'],['已公开的明牌','他人明牌'],['按牌区筛选','卡牌组合查询']]],
  [/^(?:出杀|用杀|打杀|出杀记录|出杀信息)$/,'想看哪一种杀？','次数按本回合统计，张数按全局未见统计。',
    [['剩余出杀次数','剩余出杀次数'],['查未见的杀','未见牌里还有几张杀'],['最近用牌','最近用牌']]],
  [/^(?:历史|历史记录|查看历史|查历史|历史数据)$/,'想看哪种记录？','可以分别查看收支、战绩和牌局内的记录。',
    [['收支账本','账本'],['战绩概览','战绩概览'],['最近用牌','最近用牌']]],
  [/^(?:自动|自动化|自动功能|自动设置|自动操作)$/,'想找哪项设置？','选择要查找的功能。搜索不会自动操作游戏。',
    [['手牌整理','手牌自动整理'],['工具箱设置','工具箱设置'],['管理插件','插件管理']]],
  [/^(?:来源|查看来源|哪里来的)$/,'想了解哪种来源？','选择工具箱的出处或牌面上的来源说明。',
    [['工具箱原版来源','原版来源'],['牌面来源标签','牌来源标签']]],
  [/^(?:颜色|颜色设置|换颜色|改颜色)$/,'想调整哪里的颜色？','可以调整工具箱外观，或让四种花色更好分辨。',
    [['工具箱主题','主题和字号'],['四色花色','四色花色']]],
  [/^(?:我|我想看|帮我查|查看|请问)?(?:今天|今日|今儿|本日)(?:我|总共|一共|都|总计)*(?:花|用|扣|赚|付|消费|支出|收入|进账|入账|到账|收到|消耗|花销|开销|开支)(?:掉|了|掉了|出去|去了)?(?:多少|几笔|多少笔|明细|多少次)(?:钱|块钱|钱了|了|呀|啊)?$/,'想查哪笔收支？','今日汇总只算元宝。其他货币、道具请到账本里看明细。',
    [['今日元宝收支','今日元宝收支'],['查看账本','账本']]],
  [/(?:牌桌|桌上|桌面|屏幕|东西).{0,4}(?:太挡|挡人|挡住|遮住|遮挡)|^太挡[人了]*$/,'什么挡住了画面？','可以调整明牌、信息窗或工具箱的位置。',
    [['明牌挡住武将','明牌挡住武将'],['找回信息窗','找回信息窗'],['工具箱贴边','工具箱贴边']]],
];
export function clarification(q){
  const match=choices.find(([pattern])=>pattern.test(q));
  if(match)return {kind:'clarify',title:match[1],description:match[2],options:match[3]};
}
export const asksForHelp=q=>/^(?:帮助|搜索|找功能|使用帮助|怎么用|怎么搜索|查什么|支持什么|怎么找功能|有什么功能|有啥功能|示例|举个例子|help|(?:我|你|这里|搜索|我在这里|你都)?(?:能|可以)(?:问你|问|查|搜|找|做|帮我做)(?:什么|啥|哪些)(?:问题|功能|事情|东西|事|呢|吗)?)$/.test(q);

// An interrogative or a negated number must never select a preset. “不透明度”
// and “完全不透明” are the names of a property and a supported level.
export function ambiguousLevel(q,raw){
  return /[?？]/.test(String(raw).slice(0,140))||
    /别(?!人)|勿|禁止|防止|避免|以免|不(?!透明|透光)|取消|并非|难道|为什么|为何|哪个|什么|是不是|是否|能否|吗|怎么|怎样|如何|原来|本来|刚才|当前|现在是|原本|只有|查(?:一下|看|询)|恢复|默认|至少|至多|最多|最少|最低|最高|上下|左右|大约|约为|差不多|接近|似乎|几张|多少|以上|以下|小于|大于|低于|高于|超过|之间|或者|还是|如果|建议/.test(q);
}
