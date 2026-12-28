import {alertItem,assetQuery,sealKind} from './search-asset-intent.js';
import {dailyCashLimit,dailyResults} from './search-matches.js';
import {ownershipWords,requestedScope,ambiguousLevel,clarification,unsupportedGrouping} from './search-scope.js';
import {indexedFeature,mentionedPlugins,normalize,pluginMatches} from './search-index.js';
import {managementMatches} from './search-management.js';
export {normalize,pluginMatches};

// A small, deterministic intent index. Queries are never stored, sent to the
// market, interpolated into selectors, or interpreted as plugin commands.
const dangerous=/购买|[能想要会敢]买|帮我买|替我买|^买|买(?:什么|啥|礼包|道具|卡包|武将|皮肤)|开(?:[一二三四五六七八九十两\d]+个?)?(?:礼|卡|宝)?包(?!动画|特效)|开箱(?:子|$)|买[一二三四五六七八九十0-9个张套]|兑换|充[值钱]|付款|付费(?!吗|元宝)|支付|代抽|抽奖|连抽|单抽|抽[一二三四五六七八九十0-9]|帮我花|帮我用|清空|删除|重置|发[送放]道具|赠送|验证码|登录密码|代登录|密码|口令|密钥|登录码|授权码|配对码|(?:帮我|代我|直接|马上|现在|一键|替我)(?:领|抽|送|买|卖|赠|消费|消耗|开包|登录|扣|支付)|秒杀.{0,12}(?:抢|买)|(?:抽|开包|购买).{0,4}(?:十次|一次|一套|一包)|(?:送给|发给).{0,6}(?:元宝|道具|卡|礼包)|^[a-z0-9_-]{18,}$/;
const separate=/副屏|副显示|小屏|二屏|另[一外个].{0,5}(显示|屏|窗)|第[二2][块个台面]?(屏|显示)|显示器|外[接置]|置顶|独立窗|小窗|分离出来|脱离主窗|新窗|弹出|画中画|跨[窗屏]|浮窗|分屏|另开|投屏|旁边屏|多屏|第二台|窗口外/;
const pin=/固定|钉[在住到]|移到|拖[出到]|悬浮|常驻|挂[到在]|局内显示|摆在|置顶|关注|[左右][上下]角/;
const panel=/分离|拆[出开]|独立|悬浮|单独|拖[出到]|浮窗|浮动|另开|飘窗|弹出/;
const bars=/自选栏|^自选$|状态栏|悬浮条|快捷栏|小横条|组合栏|(?:拼|放|摆|钉|合|挂|固定)[在到成进]?(?:一[起块]|同一[个条]栏)|同一[个条]栏/;
// Numerals attached to a bar name identify its stable slot, not a card
// rank. Invalid or multiple slots are never silently redirected to another bar.
const barSlot=/第?([0-9]+|[零一二三四五六七八九十两]+)(?:个|条|号)?(?:自选)?栏|自选栏第?([0-9]+|[零一二三四五六七八九十两]+)(?![起块屏台])/g;
// Only plain questions can prefer a value when the panel is short.
// Explicit requests to place a window or visit a page keep their command.
export function readOnlyQuery(raw,item){
  if(!['deck','results','assets','ledger','slash'].includes(item?.kind)||
    item.mixed||item.split||item.other||item.separate||item.corner||item.bar)return false;
  const q=normalize(raw);
  return !pin.test(q)&&!separate.test(q)&&!panel.test(q)&&!bars.test(q)&&!/明细|详情|流水|设置|管理|定位|刷新/.test(q);
}
export function monitorRequest(raw){
  const original=normalize(raw);
  const q=original.replace(/(?:不(?:要|想|需(?:要)?)?|别|取消)(?:用|开|开启)?(?:置顶|画中画)/g,'');
  if(!separate.test(q)||/取消|关闭|收起|不要|不想|不需|不(?:开|放|移|拖|用|弹)|别(?:开|放|移|拖|把|弹|用)|关掉|停止|关了/.test(q))return;
  const slots=Array.from(q.matchAll(barSlot),m=>m[1]||m[2]);
  const token=slots[0]?.replace('两','二');
  const several=/[0-9零一二三四五六七八九十两](?:个|条|号)?(?:栏)?(?:和|与|及|或者?|至|到|\+|\/|~|-)第?[0-9零一二三四五六七八九十两](?![块个台面]?(?:屏|显示器))/.test(q);
  const slot=token===undefined?undefined:slots.length!==1||several?0:
    /^[1-8]$/.test(token)?Number(token):token.length===1?'零一二三四五六七八'.indexOf(token):0;
  return {top:/置顶|画中画/.test(q),avoidTop:q!==original,slot:slot===undefined?undefined:Math.max(0,slot)};
}
const slash=/(?:出杀的?次数|出杀(?:次数|机会|额度|上限)|(?:还[可有能剩]|剩[余下]?|能|可以)?再?(?:出|用|打)?(?:几|多少|[0-9]+)(?:次|下)(?:出|打|用)?杀|(?:还[能可]|可以|能不能|能)以?再?(?:出|打|用)?(?:(?:几|多少)张)?杀(?:(?:几|多少)(?:下|次)|吗)?|(?:出|打|用)?杀(?:还[剩有能]|可以|剩余|剩下|还)?[剩余能用出打]*(?:几|多少|[0-9]+)(?:次|下)|剩余出杀(?:次数)?)/;
const money=/元宝|金锭|金元|yb\b|绑元|账单|账目|账本|流水|收支|支出|收入|进账|花费|花销|开销|开支|净收|净赚/;
const cash=/元宝(?!券)|金锭|金元|yb\b|绑元/;
const otherAsset=/银两|银币|银票|银子|铜钱|铜币|铜板|金币|钻石|元宝券|欢乐豆|豆子|将魂|将印|雁翎|朱砂|灵宝|人民币|充值券|代金券|点券|碎片|体力|战令币|积分|金票|祈福灯|福袋|皮肤券/;
const separateCash=/普通|绑(?:定|元|[的金])|非绑|不绑|未绑|无绑|限时|临时|免费|付费|永久|各类|各种|充值的/;
const today=/今天|今日|今儿|本日|这一天|今个|当天|从零点|今早|今晨|今晚上?|今天早上/;
const notWholeDay=/昨日|昨天|昨晚|昨儿|前天|明天|后天|上个?月|本个?月|这个?月|每个?月|上周|本周|这周|[这本上下]个?(?:星期|礼拜|季度)|上个季度|上半年|下半年|近[几一二三四五六七八九十\d]|最近|过去|以前|历史|这几天|本年|今年|去年|上次|上回|上局|本局|这局|一周|一个月|这回合|余额|当前有|每[天日周月年]|早上|中午|下午|晚上?|今早|今晨|凌晨|上午|傍晚|小时前?|小时内|分钟|之前|以后|以来|[0-9]+[年月日号\/.-]|[0-9〇零一二三四五六七八九十两]点|[两一二三四五六七八九十\d]+天/;
const face=/明(?:手)?牌|亮[的出]?牌|亮出[来的手]*牌|展示[的出手]*牌|可见[的手]*牌|已知[的手]*牌|他人手牌|别人.{0,3}手牌|武将.{0,3}被牌|公开[的手]*牌|(?:摊|铺|翻|晾|摆|亮)[开出的着在了手]+牌|牌.{0,8}(?:挡|盖|遮|压).{0,4}(?:脸|头像|武将|角色|名字|技能)|(?:脸|头像|武将|角色|名字).{0,6}牌.{0,6}(?:挡|盖|遮|压)|(?:手牌|牌面).{0,5}(?:透明|太大|缩小|每行|一排)/;
const deck=/牌堆|牌库|余牌|剩牌|剩余的?牌|未见|没见过|未出现|记牌器?|牌池|闪桃杀|桃闪杀|开局牌表|牌表|牌组(?!合|件)|还没见|剩下的牌|剩(?:下|余)?(?:什么|哪些|哪几张|多少张?)牌|哪(?:些|种)牌(?:还|最|剩)/;
const browseCards=/^(?:我想|我要|帮我|给我|怎么|如何|想|能否)?(?:查牌|看牌|看一下牌|查看牌表|牌名|花色|查看花色|查花色|看花色|按花色|按牌名|看牌名|查牌名)(?:呢|吗|吧)?$/;
const compareCards=/多选|并排|对比|比较|一起看|一块儿?看|同时[查选看]|一次[查选看]|哪(?:一)?个(?:更|比较)?[多少]|谁(?:更|比较)?[多少]/;
const severalCards=/(?:几|多|两|不同|好几|若干)种(?:未见)?牌|多选(?:查|看|按)?(?:牌名|未见|牌)|并排(?:查|看|选)?牌/;
const remaining=/还[剩有留能]|剩[余下了几多]|几[个张枚]|多少[个张枚]?|有几|看一下|想看|统计|有无|没了|见过|还有没|还在|都剩|最多|最少|剩$|还有$|都有哪些|看哪些|牌还有|剩哪些|多到少|少到多|升序|降序/;
const cardNames=[
  ['无懈可击','无懈'],['过河拆桥','过拆'],['南蛮入侵','南蛮'],['顺手牵羊','顺手'],
  ['无中生有','无中'],['万箭齐发','万箭'],['乐不思蜀','乐不思'],['兵粮寸断','兵粮'],
  ['铁索连环','铁索'],['诸葛连弩','连弩'],['五谷丰登','五谷'],['桃园结义','桃园'],
  ['红杀','红色杀','红色的杀','红的杀'],['黑杀','黑色杀','黑色的杀','黑的杀'],['火杀','火焰杀'],['雷杀','雷电杀'],['普通杀','普杀','非属性杀','无属性杀','没有属性的杀'],['冰杀','冰霜杀'],['酒'],['桃'],['闪电'],
  ['闪'],['借刀杀人','借刀'],['杀'],['火攻'],['决斗'],['八卦阵','八卦'],['白银狮子','白银'],
  ['玉玺'],['雌雄双股剑','双股'],['木牛流马','木牛'],['联军盛宴','盛宴'],['爪黄飞电','爪黄'],
];
const builtins=new Set(cardNames.map(([name])=>name));
// Pick up equipment and mode-specific cards from this game's registered
// table. Only add a two-character abbreviation when it is unambiguous.
function cardIndex(q,localNames){
  if(!localNames||q.length<2)return cardNames;
  const labels=localNames();
  if(!labels?.length)return cardNames;
  const extras=[];
  for(const name of labels){
    if(builtins.has(name))continue;
    const word=normalize(name),shortcut=word.slice(0,2);
    if(!q.includes(shortcut))continue;
    const unique=word.length>2&&labels.filter(item=>normalize(item).startsWith(shortcut)).length===1;
    if(q.includes(word)||unique)extras.push([name,word,...(unique?[shortcut]:[])]);
  }
  return extras.length?[...extras,...cardNames].sort(([a],[b])=>b.length-a.length):cardNames;
}
const suits=[['黑桃','♠'],['红桃','♥','红心'],['梅花','♣','草花'],['方块','♦','方片']];
const number=/点数|点牌|按点|牌点/;
const quantitative=/支出|花|用|扣|开销|开支|消耗|消费|买|收入|进账|入账|收了|收到|收支|赚|到账|流入|转入|转出|净额|进出|收获|变动|损失/;
// “顺手” alone is a card name. A source question needs a cue such as
// “顺来的”, “谁给的” or the arrow printed on a known card.
const handSource=/来源标签|牌.{0,3}哪[里来]|牌(?:面上?|是|的)?(?:来源|来历|出处|怎么来|从哪儿?来|谁给)|(?:谁|技能)给(?:我)?的手?牌|顺(?:手(?:牵羊)?)?来的(?:手?牌|$)|顺手牵羊(?:拿到|获得|得到)的手?牌|(?:手?牌.{0,5}|浅?青色?)(?:小|左)?箭头|←顺手/;
export const SETTINGS = [
  ['tianshu','老仙动画',/南华|老仙|天书|太平要术|写[个天大毛笔]*[字书]|挥毫|墨迹|画符/,'屏蔽其他玩家南华老仙写天书的动画。','battle'],
  ['selection','选中特效',/选中特效|官阶光效|选中目标.*光效/,'调整选中目标时的官阶光效。','battle'],
  ['sha','杀特效',/(?<![击连秒])杀(?:的|命中|的命中)?(?:特效|动画)/,'控制杀的命中动画。','battle'],
  ['shan','闪特效',/闪的?(?:特效|动画)/,'控制闪的动画。','battle'],
  ['trick','锦囊特效',/锦囊的?(?:特效|动画|音效)/,'控制已识别的锦囊动画及配套音效。','battle'],
  ['equip','装备特效',/装备(?:发动|的)?(?:特效|动画)/,'控制已识别装备的发动动画。','battle'],
  ['shake','受击特效',/震[动荡]|振动|抖(?!音)|[别再不]晃|晃[动来得]|屏幕[晃震]|摇晃|受击/,'调整受击和场景震动。','battle'],
  ['kill','击杀特效',/连杀|击杀特效|击杀动画|高伤害动画/,'控制击杀、连杀与高伤害动画。','battle'],
  ['skill','武将特效',/武将[技能]*[动画特效]|技能动画|技能特效/,'控制武将技能与专用转场动画。','battle'],
  ['heal','回血特效',/回血动画|回血特效|桃特效/,'控制桃与回血动画。','battle'],
  ['otherSkin','他人动效',/别人.{0,3}皮肤.{0,3}(?:动画|动效)|他人动效/,'调整其他玩家皮肤的攻击、互动和技能动画。','battle'],
  ['selfSkin','己方动效',/自己.{0,3}皮肤.{0,3}(?:动画|动效)|己方动效/,'调整自己的皮肤动画。','battle'],
  ['ads','狗卡广告',/广告|弹幕|横幅|版本公告|轮播|滚动广播|喇叭/,'首页横幅、公告、开屏广告和滚动广播由同一项管理。','other'],
  ['redDot','任务红点',/红点|小红标|活动红标/,'调整任务、活动和更多菜单的红点提示。','other'],
  ['room','进房特效',/进房|入座|势力口号/,'调整进房动画和势力口号。','other'],
  ['emotion','动画表情',/表情动画|动画表情|屏蔽表情/,'调整其他玩家的动画表情。','other'],
  ['transition','过场结算',/过场|结算动画|mvp|关底动画/,'控制山河图过场和局后结算展示。','other'],
  ['draw','出货动画',/出货动画|开包动画|祈愿动画/,'只影响获得物品时的动画展示。','other'],
  ['handSort','扩展理牌',/手牌.{0,4}(?:排[列序]|整理|分组)|理牌|排手牌|整理手牌|分组手牌/,'调整手牌排列方式。'],
  ['countdown','出牌读秒',/读秒|倒计时|出牌时间|出牌剩余时间/,'显示当前回合的出牌倒计时。'],
  ['fourColors','四色花色',/四[种个]?色|区分花色|花色颜色|花色染色|花色不同颜色|^花色$/,'用不同颜色区分四种花色。'],
  ['labels','来源标签',handSource,'自己手牌上的浅青箭头标明原持有人或公开原因。随机摸牌或来源不明时留空。'],
  ['discard','本回合弃牌',/弃牌|弃掉的牌|扔了什么牌/,'查看本回合的弃牌。'],
  ['recent','最近用牌',/最近[用打出]+牌|刚[才刚].{0,4}[打出用].{0,3}牌|上张牌/,'查看最近打出的牌。'],
  ['skillCounts','显示技能次数',/技能[剩余使用]*次数|技能.{0,4}几次/,'显示已支持技能的次数。'],
  ['skillHints','技能提示',/技能提示|技能说明|技能注释/,'显示已支持技能的提示。'],
];
// Display-only and local preferences accepted as independently detachable
// sections. Keep this short list separate from commands and plugin actions.
export const PARTS=[
  ['cards.pile',/牌堆的?(?:结构|组成|构成|分布|分类表)|(?:拖出|单独显示|分离)(?:原始|原生)?牌堆(?:组件|面板)?$|牌堆(?:组件|面板)?(?:单独显示|单独拖出|分离)$/],
  ['cards.reveal',/明牌调整|调整明牌显示|明牌显示设置|明牌设置(?:单独|面板|组件)/],
  ['ledger.alert',/^预警(?:$|值|阈值|怎么|在哪|元宝|玉玺|祈福灯|毛笔|秘钥)|预警设置|(?:关闭|关掉|取消|开启|打开|设置|调整|修改|减少|支出|消费|花费|余额)预警|(?:元宝|余额|资产|账本|花费|玉玺|祈福灯|毛笔|秘钥).{0,5}(?:预警|阈值|警报|(?:减少|变少|花费|支出|消费)提醒)|大额(?:支出|消费)提醒|超支提醒|(?:元宝|账本|支出).{0,5}超支/],
  ['ledger.balance',/资产余额|当前资产|账本余额|账户余额|本次登录的?余额/],
  ['ledger.wishes',/祈愿(?:结果|记录|历史|明细)|历史祈愿/],
  ['effects.others',/其他屏蔽|其他界面屏蔽/],
  ['social.notices',/过滤出货通知|屏蔽出货通知|出货(?:消息|通知)过滤/],
  ['social.bubbles',/聊天(?:气泡|泡泡)|(?:气泡|泡泡)图片|本地(?:气泡|泡泡)/],
  ['social.phrases',/快捷台词|聊天台词|快捷聊天|常用语|快捷发言/],
  ['daily-rewards.choices',/领取与跳过|领奖排除|领奖设置|跳过邮件/],
  ['shanhetu.journey',/行军概况|行军月份|行军进度|山河图章节/],
  ['play-assist.help',/出牌辅助(?:的)?支持|支持的?技能(?:列表|有哪些|$)|出牌辅助有哪些技能|支持哪些技能/],
  ['play-assist.skills',/可辅助的?技能|(?:当前|本局|这局|这把)(?:能|可以|可)辅助(?:哪些|什么|啥)(?:技能)?/],
  ['daily-rewards.status',/(?:领奖|领取|日常奖励|日常领奖)(?:的)?(?:状态|进度)|日常(?:奖励|领奖)领到哪/],
  ['gaizhu.status',/盖主的?(?:进度|状态|运行情况)/],
  ['seckill.status',/秒杀(?:商品|列表)?的?(?:进度|状态)|^商品状态$/],
  ['baisheng.progress',/百胜(?:战功)?(?:的)?(?:完成)?进度|百胜完成了多少/],
  ['appearances.stats',/战绩概览|战绩总览|统计总览|胜率概览|出框概览|出场概览/],
  ['backgrounds.mode',/背景播放|背景(?:设为|切换为|改成)?(?:静态|动态)|(?:静态|动态)背景/],
  ['backgrounds.global',/全局背景|局外背景|局外.{0,4}显示背景/],
  ['recharge.expiry',/(?:周卡|月卡|周月卡).{0,5}(?:到期|过期).{0,3}提醒|到期提醒/],
];
const DESK = [
  ['widgets', /信息窗|布局|收边|找回窗口?|小窗|飘窗|悬浮窗|独立窗口?|窗口管理|分屏|副屏|置顶|浮窗/,'信息窗与布局'],
  ['home',/常用|收藏功能|快捷入口|收藏插件|按场景显示/,'我的常用'],
  ['access',/权限|授权|配对|本机|api|mcp|外部程序|连接程序/,'本机程序与权限'],
  ['origin',/连接检测|服务检测|数据收集|隐私|服务说明|原版|开源|github|仓库|收费吗|付费吗|被骗|正版|来源|版本核对|更新核对|推荐|引导|免费|下载/,'服务与说明'],
  ['market',/插件市场|插件管理|管理插件|卸载插件/,'插件市场'],
  ['appearance',/主题|外观|字号|字体|卡面|卡背|配色|颜色|浅色|深色/,'外观与字号'],
  ['settings',/工具箱设置|全局设置|系统设置|面板设置/,'工具箱设置'],
];

// Mask longer names before looking for short names. A suit such as 黑桃
// is not also 桃, and the final character of 借刀杀人 is not a request for 杀.
// Spaces preserve the order in which the player named each statistic.
function candidates(q,groups) {
  const matches=[];
  let mask=q;
  for(const [name,...aliases] of groups){
    const match=[name,...aliases].find(word=>mask.includes(word));
    if(!match)continue;
    matches.push({name,at:mask.indexOf(match),end:mask.indexOf(match)+match.length});
    mask=mask.replaceAll(match,' '.repeat(match.length));
  }
  return {matches:matches.sort((a,b)=>a.at-b.at),mask};
}
function separators(raw) {
  // Preserve the exact boundaries of an enumerated list. A comma in the
  // introduction (“请问，梅花A还有几张”) does not separate 梅花 and A.
  const marked=normalize(String(raw).replace(/[、，,]/gu,'\ue000'));
  const positions=new Set();
  let index=0;
  for(const c of marked){
    if(c==='\ue000')positions.add(index);
    else index+=c.length;
  }
  return positions;
}
function pips(q,bySuit,breaks){
  const direct=number.test(q)||bySuit||deck.test(q);
  const seen=new Set(),matches=[];
  for(const match of q.matchAll(/10|[ajqk2-9]/g)){
    const at=match.index,word=match[0],end=at+word.length;
    const before=q.slice(0,at),after=q.slice(end);
    if(/[a-z0-9]$/.test(before)&&!breaks.has(at)||/^[a-z0-9%]/.test(after)&&!breaks.has(end)||seen.has(word))continue;
    // Exclude clock times, opacity levels, and other unrelated numbers.
    if(/^[笔个张次小时年月日]/.test(after)||/第$/.test(before))continue;
    const explicit=/点数(?:为|是|等于)?$/.test(before)||/^点(?:数|牌)?/.test(after);
    if(!direct&&!explicit&&!/^[ajqk]$/.test(word))continue;
    if(!direct&&money.test(q))continue;
    if(!explicit&&(!direct||money.test(q))&&!/牌|几张|多少张/.test(q))continue;
    matches.push({name:word.toUpperCase(),at,end});seen.add(word);
  }
  return matches;
}
function cornerFor(q){
  if(separate.test(q)||/不要|别放|别把|取消|找回|不是/.test(q))return;
  const corners=q.match(/[左右][上下]/g);
  if(corners?.length!==1||!/[左右][上下]角|[放钉摆拖移挂固定在][到在]?[左右][上下]/.test(q))return;
  const name=corners[0];
  return {name,point:{x:name[0]==='左'?.02:.98,y:name[1]==='上'?.03:.97}};
}
function cardZone(q){
  const options=[
    ['弃牌',/弃牌堆|弃牌区|弃牌里/],['手牌',/手牌区|手牌里|手牌中/],
    ['装备',/装备区/],['判定',/判定区/],['武将牌',/武将牌区/],['临时区',/临时区/],
    ['牌堆',/(?<!弃)牌堆(?:区|里|中)|只查牌堆|仅牌堆/]
  ];
  const zones=options.filter(([,pattern])=>pattern.test(q));
  if(zones.length>1)return null;
  return zones[0]?.[0]||'';
}
function deckIntents(q,raw,localNames){
  const suit=candidates(q,suits);
  const masked=suit.mask.replace(slash,m=>' '.repeat(m.length))
    .replace(/秒杀|三国杀|击杀|连杀|杀特效|闪特效|桃特效|闪屏|杀死|白银币/g,m=>' '.repeat(m.length));
  const card=candidates(masked,cardIndex(q,localNames));
  const bySuit=!!suit.matches.length||/花色|哪种花/.test(q);
  const breaks=separators(raw);
  const ranks=pips(q,bySuit,breaks);
  const byPip=!!ranks.length||number.test(q);
  const primary=bySuit?'suit':byPip?'number':'name';
  const sets={suit:suit.matches,number:ranks,name:card.matches};
  const entries=Object.entries(sets).flatMap(([group,items])=>items.map(x=>({...x,group}))).sort((a,b)=>a.at-b.at);
  const shortName=entries.length>0&&/^(?:和|与|及|或|的|呢|吗|有|几张|查|看|还有|剩余|未见|数量)*$/.test(card.mask.replaceAll(' ',''));
  const zone=cardZone(q),region=!!zone&&zone!=='牌堆'||zone===null;
  const compare=compareCards.test(q)&&(entries.length>0||bySuit||byPip||deck.test(q)||severalCards.test(q))&&
    !/设置|透明|皮肤|明牌|颜色|特效|自动|组合查询|武将/.test(q);
  const browse=browseCards.test(q);
  const explicit=compare||browse||shortName||deck.test(q)||cornerFor(q)||byPip&&(/点数|点牌|牌点/.test(q)||bySuit)||
    entries.length&&(/组合查询|交叉筛选|[红黑]色的?|[红黑](?:闪|酒|无懈)/.test(q)||region)||
    (entries.length||bySuit||byPip)&&(remaining.test(q)||bars.test(q)||pin.test(q)||separate.test(q)||ownershipWords(q)||/查询|查查/.test(q));
  if(!explicit||!entries.length&&!bySuit&&!byPip&&!deck.test(q)&&!compare&&!browse)return [];
  const mixed=region&&entries.length>0||bySuit&&byPip||primary!=='name'&&card.matches.length>0;
  // Co-requests use distinct counts. Never imply an intersection when the
  // source only provides single-axis totals (e.g. “红桃闪” or “梅花A”).
  const combine=mixed&&!region&&entries.length>1&&entries.every((entry,i)=>{
    const previous=entries[i-1];
    if(!previous||previous.group===entry.group)return true;
    return /和|与|及|还有|加上|以及|\+|分别|各自/.test(q.slice(previous.end,entry.at))||
      [...breaks].some(i=>i>=previous.end&&i<=entry.at);
  });
  const groups=combine?[...new Set(entries.map(x=>x.group))]:[primary];
  // A plugin query accepts a single value per filter. Only offer prefill
  // when every dimension is unambiguous; the plugin owns all counting.
  const exact=mixed&&!combine&&zone!==null&&Object.values(sets).every(list=>list.length<=1)&&
    (!bySuit||suit.matches.length)&&(!byPip||ranks.length);
  const criteria=exact?{name:card.matches[0]?.name||'',suit:suit.matches[0]?.name||'',number:ranks[0]?.name||'',zone}:undefined;
  return groups.map((group,i)=>{
    const entries=sets[group],wanted=entries.map(x=>x.name);
    return {kind:'deck',group,wanted,criteria,compare:compare&&!mixed,order:entries.map(x=>x.at),lengths:entries.map(x=>x.end-x.at),mixed:mixed&&!combine,
      separate:separate.test(q),corner:cornerFor(q),moreCounts:i+1<groups.length,
      rank:/最多|多到少|降序/.test(q)?-1:/最少|少到多|升序/.test(q)?1:0,bar:bars.test(q),
      total:(!wanted.length&&/共|总[数计量]|全局|合计/.test(q))||/(?:未见牌?|牌堆)(?:的)?总[数计量]|总未见/.test(q),
      totalAt:q.search(/全局|总数|总计|总未见|未见牌总|牌堆总/)};
  });
}

function opacityIntent(q,rawQuery) {
  const pattern=/-?\d+(?:\.\d+)?|[一二三四五六七八九十]成|百分之(?:百|[一二三四五六七八九]?十[一二三四五六七八九]?)|完全不透明/g;
  const matches=q.match(pattern)||[],raw=matches[0];
  const amount=({'八成':80,'百分之八十':80,'六成':60,'百分之六十':60,'十成':100,'百分之百':100,'完全不透明':100})[raw]??Number(raw);
  const cautious=ambiguousLevel(q,rawQuery);
  const explicit=!cautious&&matches.length===1&&[60,80,100].includes(amount)&&!/第|每行|[张秒]|[+-]|或者|还是|到[0-9]+张|不要|别调|别设|不想|不需要|不改/.test(q);
  return {id:'opacity',title:'明牌不透明度',description:'数值越小，明牌越淡。',amount:explicit?amount:undefined,unsupported:matches.length>0&&!explicit,cautious};
}

function setting(id,title,description,group='cards') {
  return {kind:'setting',id,title,description,group,plugin:group==='cards'?'cards':'effects'};
}
export function intents(raw,localNames,hasAsset=()=>true,installed=[]) {
  const q=normalize(raw);
  if(!q)return [];
  if(dangerous.test(q))return [{kind:'sensitive'}];
  if(q==='微调'||/(?:背景(?!音乐)|壁纸|桌布)/.test(q)&&/微调|位置|遮挡|[挡遮]住|[挡遮]脸|缩放|放大|缩小|大小|平移|[上下左右]移|挪动|(?:移动|调整)(?:自定义)?(?:背景|壁纸|桌布)$/.test(q))
    return [{kind:'plugin',id:'backgrounds',framing:true}];
  const choice=clarification(q);
  if(choice)return [choice];
  const results=[];
  const wantsBar=bars.test(q)||monitorRequest(q)?.slot!==undefined;
  const request={bar:wantsBar,corner:cornerFor(q),separate:separate.test(q)};
  const seal=sealKind(q,localNames,hasAsset);
  const asset=assetQuery(q,{...request,skipSeal:seal==='card',split:separateCash.test(q.replaceAll('普通杀','')),
    dated:notWholeDay.test(q.replace(/余额|当前有/g,''))||/[0-9]{1,2}:[0-9]{1,2}/.test(String(raw).slice(0,140).normalize('NFKC'))});
  if(asset?.kind==='sensitive')return [asset];
  if(/记牌诊断|导出记牌/.test(q))return managementMatches(q);
  const feature=indexedFeature(q,installed);
  if(/跳过他人求桃|天书辅助|好友进房|点数差/.test(q)&&feature?.kind==='plugin')return [feature];
  if(/^(?:如何|怎么|在哪[里儿]?)?(?:设置|编辑|修改|选择|打开)?(?:通用关注牌?|关注牌名?)(?:设置|在哪[里儿]?|怎么设置|如何设置)?$/.test(q)){
    return [{kind:'prep',plugin:'cards',defaults:true}];
  }
  if(/(?:未见牌准备|(?:下(?:一)?局|下把|开局前|发牌前|提前)(?:怎么|如何|要|想|先|设置|自动|可以|的|把){0,3}(?:准备(?:未见牌|关注牌|牌堆)?|关注(?:牌名?|未见牌)|选好?(?:牌名?|关注牌)|(?:固定|显示|打开|设置)未见牌))(?:在哪[里儿]?|怎么用|吗)?$/.test(q)){
    return [{kind:'prep',plugin:'cards'}];
  }
  for(const [key,pattern] of PARTS){
    if(asset&&key==='ledger.balance')continue;
    if(!pattern.test(q))continue;
    const item={kind:'part',plugin:key.split('.')[0],key};
    if(key==='ledger.alert')item.asset=alertItem(q);
    if(key==='recharge.expiry'&&/月卡/.test(q)&&!/周/.test(q))item.month=true;
    results.push(item);
  }
  if(seal==='both'&&asset?.wanted?.includes('传世玉玺'))return [{
    kind:'clarify',title:'想看哪一种玉玺？',description:'本局有同名牌，可以分别看未见张数或资产余额。',
    options:[['未见的玉玺','未见牌里还有几张玉玺'],['传世玉玺余额','传世玉玺余额']]
  }];
  const source=asset?.rest||q;
  const namedSource=/(?:[这那]张|手[里中上]的).{1,8}(?:谁给|怎么来|哪来的)/.test(q)
    &&cardIndex(q,localNames).some(([name])=>q.includes(name));
  const asksSource=(handSource.test(q)||namedSource)&&!deck.test(q)&&!/还有|剩|几张|多少|数量|统计|次数/.test(q);
  const cards=asksSource?[]:deckIntents(source,raw,localNames);
  const wantsMoney=money.test(source),other=otherAsset.test(source);
  const games=!results.some(x=>x.plugin==='appearances')&&dailyResults(source,{
    ...request,cards,slash,limited:notWholeDay.test(source)
  });
  // A colloquial “手里有多少元宝” may name the player's balance.
  // If the same question asks about cards, retain the hand-scope guard.
  const scopeQuery=cards.length&&/手里|手上|手中|手牌/.test(q)?q:games?.scope||source;
  // The “谁” in “这张手牌谁给的” asks about the arrow. Keep explicit
  // opponent words in the guard, even in questions about card origins.
  const guardedScope=asksSource?scopeQuery.replace(/谁给/g,'给')
    .replace(/(?:我|自己)(?:的?手[里中上]的|的(?=手?牌))/g,''):scopeQuery;
  const limited=requestedScope(guardedScope,cards,slash.test(q))||unsupportedGrouping(q,cards);
  if(limited)return [limited];
  if(asset?.kind==='book')return [asset];
  if(asset)results.push(asset);
  if(games)results.push(games);
  if(slash.test(q))results.push({kind:'slash',bar:wantsBar,at:q.search(slash)});
  if(!results.some(x=>x.plugin==='ledger')&&(wantsMoney||other&&(today.test(q)||quantitative.test(q)))){
    const q=source;
    const cashQuery=cash.test(q)||wantsMoney&&!other;
    const activity=quantitative.test(q);
    const scope=q.replace(slash,'').replace(/(?:这局|本局|这回合)的?(?=桃|闪|杀|牌堆|未见牌|剩余出杀|和今天|和今日)/g,'');
    const balance=!activity&&/(?:(?<!所)有|剩|余额|余下).{0,5}(?:元宝|金锭|yb)|(?:元宝|金锭|yb).{0,4}(?:还剩|还有|剩[余下]|余额|数目)/.test(scope);
    const supported=cashQuery&&!balance&&!notWholeDay.test(scope)&&!/[0-9]{1,2}:[0-9]{1,2}/.test(String(raw).slice(0,140).normalize('NFKC'));
    if(supported&&(wantsBar||today.test(q)||separate.test(q)||pin.test(q)||activity)){
      const limit=dailyCashLimit(q,{cards,games,slash,otherAsset});
      if(limit)return [{kind:'book',reason:limit}];
      const inAt=q.search(/收入|进账|收到|入账|获得|到账|领了|收了|流入|转入|收获/);
      const outAt=q.replace(/梅花|草花|花色/g,'  ').search(/花|支出|开销|扣|用掉|用了|使用|消费|开支|消耗|转出|损失/);
      const income=inAt>=0,expense=outAt>=0;
      const net=/净[额收入增减赚支出]|差额|结余|盈亏|挣|赚|净变动/.test(q);
      const metrics=net||income===expense?['expense','income']:[income?'income':'expense'];
      const order={income:income?inAt:q.search(money),expense:expense?outAt:q.search(money)};
      results.push({kind:'ledger',split:separateCash.test(q.replaceAll('普通杀','')),other,net,directed:income||expense||/收支/.test(q),separate:separate.test(q),corner:cornerFor(q),metrics,order,bar:wantsBar});
    } else results.push({kind:'book',reason:!cashQuery?'currency':!supported?'period':''});
  }
  if(face.test(q)&&!results.some(x=>x.key==='cards.reveal')){
    if(/透明|透光|[变调相]淡|半透|浅一点|不透|淡化|浓度|[一二三四五六七八九十]成|百分之|%/.test(q)) {
      const opacity=opacityIntent(q,raw);
      results.push({...setting(opacity.id,opacity.title,opacity.description),...opacity});
    } else if(/每行|一排|一行|大小|太大|放大|缩小/.test(q)) {
      const matches=q.match(/-?\d+(?:\.\d+)?|[一二三四五六七八九十](?=张|列)/g)||[];
      const amount=({四:4,五:5,六:6,七:7,八:8})[matches[0]]??Number(matches[0]);
      const cautious=ambiguousLevel(q,raw);
      const explicit=!cautious&&matches.length===1&&[4,5,6,7,8].includes(amount)&&/每行|一排|一行/.test(q)&&!/不要|别设|不想|不改|[+-]|至少|最多|最低|至多|以上|以下|或者|还是/.test(q);
      results.push({...setting('columns','明牌大小','每行张数越多，单张越小。'),
        amount:explicit?amount:undefined,unsupported:!!matches.length&&!explicit,cautious});
    } else results.push(setting('reveals','他人明牌','可用示例牌试调大小和不透明度，点应用后才会修改。'));
  }
  if(/卡牌组合|组合查询|交叉筛选/.test(q)&&!cards.some(x=>x.mixed)){
    results.push(setting('combination','卡牌组合查询','按牌名、花色、点数和牌区组合筛选。'));
  } else if(cards.length&&(!results.some(x=>x.key==='cards.pile')||cards.some(x=>x.mixed||x.wanted.length||x.total||x.separate))){
    if(/牌堆[顶底]|顶底|开关|牌堆功能|设置/.test(q)&&!cards[0].separate)results.push(setting('deck','牌堆顶底','开启后可查看开局牌表和未见统计。'));
    else results.push(...cards);
  }
  for(const [id,title,pattern,description,group] of SETTINGS){
    if(id==='discard'&&cards.some(x=>x.criteria?.zone==='弃牌'))continue;
    if(pattern.test(q)||id==='labels'&&namedSource&&asksSource)results.push(setting(id,title,description,group));
  }
  if(/背包概况|背包里有多少种|背包种类|背包里有几种/.test(q))results.push({kind:'inventory'});
  if(!results.length){
    const pages=managementMatches(q);
    if(pages.length&&(!feature||pages.some(item=>item.target==='market')))return pages;
    if(feature)return [feature];
  }
  if(wantsBar)results.push({kind:'desk',target:'bars',title:'自选栏'});
  const plugins=results.length?[]:mentionedPlugins(q);
  if(!results.length&&panel.test(q)){
    for(const id of plugins)results.push({kind:'plugin',id,panel:true});
  }
  if(!results.length&&/单独显示|单项拖出|拖出单项|单个设置|拆出|选择组件|独立组件|组件库/.test(q)){
    results.push({kind:'desk',target:'parts',title:'单独显示组件'});
  }
  for(const [target,pattern,title] of DESK){
    if(!pattern.test(q))continue;
    if(target==='home'&&results.some(r=>r.key==='social.phrases'))continue;
    if(target==='access'&&(games||asset)&&/本机/.test(q)&&!/权限|授权|配对|api|mcp|外部程序|连接程序/.test(q))continue;
    if(target==='widgets'&&(wantsBar||results.some(r=>['deck','ledger','results','assets','plugin','part','slash'].includes(r.kind))&&!/布局|收边|找回/.test(q)))continue;
    if(target==='origin'&&/免费|来源|下载|推荐/.test(q)&&(results.length||plugins.length))continue;
    if(target==='appearance'&&/花色/.test(q))continue;
    if(target==='home'&&/整理常用|展开时先看常用|按场景显示|场景快捷入口|常用设置/.test(q)){
      results.push({kind:'desk',target,title:'整理常用',section:'sort'});
    }else results.push({kind:'desk',target,title});
  }
  if(!results.length) for(const id of plugins)results.push({kind:'plugin',id});
  return results.slice(0,4);
}
