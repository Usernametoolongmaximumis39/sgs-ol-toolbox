// Interpret display names only. Item identifiers and quantities always come
// from the active account's registered ledger after the user has searched.
const token=/玉玺碎片|传世玉玺|玉玺|绘卷毛笔|毛笔(?!字)|祈福灯|如意结|秘钥|元宝(?!券)|金锭|(?<![a-z0-9_])yb(?![a-z0-9_])/g;
const alias={玉玺:'传世玉玺',毛笔:'绘卷毛笔',金锭:'元宝',yb:'元宝'};
export function alertItem(query){
  const names=new Set([...query.matchAll(token)].map(([word])=>alias[word]||word));
  return names.size===1?[...names][0]:undefined;
}
const all=/^(?:请你?|麻烦你?)?(?:帮我|给我|我想|我要)?(?:看看|看下|看一下|查查|查下|查一下|查询|查看|看|查)?(?:本号|这个?账号|当前账号)?的?(?:余额|资产)(?:还有|有|是)?(?:多少)?(?:呢|呀|吗)?$|资产余额|当前资产|背包余额|账本余额|账户余额|本次登录的?余额|我的资产|我的余额|当前余额|把余额|^(?:我的)?钱包$|^余额(?:$|放|固定|置顶|副屏|开窗|小窗|在哪)/;
const excluded=/预警|(?:减少|变少|花费|支出|消费)提醒|门槛|阈值|警报|赠送|兑换|显示来源|物品介绍|出货|概率|价格|卡面|南华|特效|写字|动画/;
const other=/别人|朋友|好友|对手|对面|对家|对方|其他[人号]|他人|他[的有]|她[的有]|[你他她]还|谁|排行榜|跨服|其他玩家|全服|小号|大号|云端|过期|到期|失效|结算后|未来|预计|预估|对比|还能[抽买用]|够不够|差多少|资料|授权|配对|同步/;
const stockBefore=/(?:我?手(?:里|头|上|中)(?:还[剩有]|有|剩余|剩下)?|余额|当前|现有|有|剩|剩下|剩余|余下|背包[中里]?|库存|持有|当前有|还有|还剩|现在有|现在剩下|我的|我有|我还有|我还剩)(?:多少|几)?[个枚盏支把颗种]?$/;
const stockAfter=/^(?:的)?(?:余额|还[剩有]|剩余数?|剩下|有多少|有几|数目|数量|库存|总量|还有多少|还有几|现在[有还]|共[有剩]|总共多少|目前|[几多][少个枚盏支把颗])/;
const flowBefore=/(?:花|扣|用|收入|支出|进账|入账|到账|开销|赚|消耗|消费|领取|赢|输|获得|送|拿|涨|增|减少|增加|买|收)(?:了|过|掉|走|掉了)?(?:多少|几)?[个枚盏支把颗]?$/;
const flowAfter=/^(?:的)?(?:今日|今天)?(?:变化|变动|增减|收入|支出|进账|入账|到账|开销|收支|赚|消耗|消费|使用|花了|用了|买了|领了|获取|获得|怎么[用拿]|在哪[得用拿])/;
const blank=word=>' '.repeat(word.length);
// “今天花了多少元宝，还剩多少” has one unit and two questions.
// Only split an unambiguous single-currency sentence. A remaining card,
// an unsupported currency or a second person's amount must not be inferred.
function balanceAndFlow(q,terms){
  if(terms.length!==1||(alias[terms[0][0]]||terms[0][0])!=='元宝')return;
  const balance=/(?:现在|目前|当前)?(?:还剩|剩下|剩余|还有|现有|余额(?:还[剩有]|有|剩下|剩余)?)(?:多少|几[个颗枚])?/;
  const flow=/(?:使用|用|消费|消耗|花|扣|收入|支出|进账|入账|到账|获得|收到|赚)(?:掉|出去)?(?:了)?(?:多少|几笔|几[个颗枚])/;
  const match=q.match(balance);
  if(!match||!flow.test(q))return;
  const rest=q.replace(match[0],blank);
  const other=rest.replace(flow,'').replace(token,'')
    .replace(/今天|今日|现在|目前|当前|总共|一共|已经|账户|本号|告诉|请问|帮我|给我|我|看看|查查|显示|副屏|自选栏?|放[在到进]?|一起|[有又还都已想要查问看和与及并个颗枚现在吗啊呀呢的]/g,'');
  if(!other.trim())return {position:match.index,rest};
}

// In a deck that contains 玉玺, the same word is also shorthand for the
// ledger item 传世玉玺. Prefer an explicit unit or source before asking.
export function sealKind(q,localNames,hasAsset){
  const word=/(?<!传世)玉玺(?!碎片)/.exec(q);
  if(!word)return;
  const before=q.slice(0,word.index),after=q.slice(word.index+2);
  if(/^牌/.test(after)||/(?:几|多少)张的?$/.test(before)||/^(?:还[剩有]|剩余|剩下|有)?(?:几|多少)张/.test(after))return 'card';
  if(/(?:背包[里中]?的?|我的|库存|余额|枚)$/.test(before)||/^(?:的?余额|还[有剩](?:几|多少)枚|库存)/.test(after))return 'asset';
  if(/牌堆|未见|牌表|卡牌|装备区|手牌|弃牌|(?:几|多少)张/.test(q))return 'card';
  if(/玉玺碎片|背包|余额|库存|[几多少]枚/.test(q)||!localNames?.()?.includes('玉玺'))return 'asset';
  return hasAsset('传世玉玺')?'both':'card';
}

export function assetQuery(q,{bar,corner,separate,dated,split,skipSeal}){
  if(q.includes('秘钥')&&/登录|授权|配对|口令|api|验证|凭据|密[码文]|[a-z0-9_-]{6}/.test(q))return {kind:'sensitive'};
  if(excluded.test(q))return;
  const broad=q.match(all);
  const terms=[...q.matchAll(token)].filter(match=>!skipSeal||match[0]!=='玉玺');
  if(!terms.length&&!broad)return;
  const pair=balanceAndFlow(q,terms);
  if(pair&&!dated&&!split&&!other.test(q)){
    return {kind:'assets',wanted:['元宝'],order:{元宝:pair.position},directed:true,bar,corner,separate,rest:pair.rest};
  }
  const noncash=terms.some(([word])=>(alias[word]||word)!=='元宝');
  const wanted=[],order={};
  let rest=q;
  for(const {0:word,index} of terms){
    const before=q.slice(0,index),after=q.slice(index+word.length);
    const name=alias[word]||word;
    const left=before.match(stockBefore),right=after.match(stockAfter);
    if(flowAfter.test(after)||flowBefore.test(before)&&!/^的?余额/.test(after))continue;
    if(name==='元宝'&&split&&/余额|剩|有多少|还有/.test(q))return {kind:'book',reason:'assets'};
    if(!left&&!right&&name==='元宝'&&!noncash&&!broad)continue;
    if(name==='元宝'&&split)return {kind:'book',reason:'assets'};
    // Keep the offsets of the remaining words for mixed saved bars.
    const from=index-(left?.[0].length||0),to=index+word.length+(right?.[0].length||0);
    rest=rest.slice(0,from)+' '.repeat(to-from)+rest.slice(to);
    if(!wanted.includes(name)){wanted.push(name);order[name]=index;}
  }
  // “元宝支出和余额” names two different readings but only spells
  // the unit once. Keep the expense in the ledger's text and its own slot.
  const alongside=rest.match(/(?:^|和|及|与)(?:当前|实时|剩余|现在的?)?余额/);
  if(alongside&&/元宝/.test(rest)&&/支出|收入|收支|开销|用了|花了/.test(rest)&&!wanted.includes('元宝')){
    if(split)return {kind:'book',reason:'assets'};
    wanted.push('元宝');
    order.元宝=alongside.index;
    rest=rest.replace(alongside[0],blank);
  }
  if(!wanted.length&&!broad){
    if(noncash&&!/元宝/.test(q))return {kind:'book',reason:'currency'};
    return;
  }
  if(dated)return {kind:'book',reason:'period'};
  if(other.test(q))return {kind:'book',reason:'assets'};
  if(broad)rest=rest.replace(all,blank);
  // Do not let unrelated names, units, currencies, or labels turn an
  // incomplete or other-player request into this account's current total.
  if(!/元宝|支出|收入|收支/.test(rest))rest=rest.replace(/(?:今日|今天)?(?:流水|明细)|账本/g,blank);
  const extra=rest.replace(/^(?:请|麻烦)?你(?:能不能|可不可以|可以|能|帮我|知道)/,'').replace(/显示|桌面|副屏|置顶|窗口|独立窗|浮窗|分离|悬浮|小窗|画中画|第二[个台块]?屏|另[一外][台个]?显示器|单独|打开|局内|右上|右下|左上|左下|角|自选栏?|快捷栏|组合栏|放[在到进]?|挂[在到]?|在|钉[住在到]?|固定|移到|拖[到出]|成|同一[个条]?栏|一起|一块|组合|到|以及|加上|分别|跟|和|与|及|[+\/]/g,'')
    .replace(/三国杀(?:ol)?|今天|今日|现在|目前|实时|当前账号|当前|本机|本号|这个?账号|你知道|我的?|本人|自己|背包|账户|仓库|游戏|资产|道具|数量|余额|库存|查看|查一下|看看|看一下|一下|哪儿|哪里|哪|请问|告诉|查询|想知道|能否|可以|还有|还剩|多少|几个?|怎么|支(?!出)|[本现帮给还请要想的是各都余有剩下看查吗好吧啊呢呀了里中个枚盏把颗种]/g,'');
  const residue=skipSeal?extra.replace(/张?玉玺牌?/g,''):extra;
  if(residue.trim()&&!/胜率|战绩|赢|输|[场局盘]|收入|支出|收支|用了|花了|未见牌|牌堆|几张|[桃闪杀酒]|出杀|无懈|花色|点数/.test(residue)){
    return {kind:'book',reason:'assets'};
  }
  return {kind:'assets',wanted,order,directed:!!wanted.length,bar,corner,separate,rest,broadAt:broad?.index};
}
