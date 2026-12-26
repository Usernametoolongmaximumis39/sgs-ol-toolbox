// Supported parts of the local trial. These selectors pick whole controls
// and their labels from a registered plugin. Never address rows by position.
export const catalog=[];
export const groups={
  cards:['game','卡牌','cards'],ledger:['info','账本','ledger'],
  shanhetu:['game','山河图','game'],
  effects:['tools','特效屏蔽','effects'],social:['tools','好友与聊天','chat'],
  'play-assist':['game','出牌辅助','game'],baisheng:['info','百胜战功','star'],
  appearances:['info','出框与战绩','info'],backgrounds:['appearance','游戏背景','appearance'],
  'daily-rewards':['automation','日常奖励','gift'],gaizhu:['automation','盖主','automation'],
  seckill:['automation','秒杀','automation'],recharge:['tools','旧卡提醒','info']
};
function part(id,suffix,name,selector,note='',also='') {
  const [category,plugin,icon]=groups[id];
  const key=id+'.'+suffix.toLowerCase();
  catalog.push({key,id,category,plugin,icon,name,selector,also,note});
}
part('cards','query','组合查询','details.sgs-card-query-section','按牌名、花色、点数或牌区查牌');
part('cards','pile','牌堆结构','.sgs-card-section:has(> .sgs-card-deck-header)','按牌名、花色或点数看牌堆统计');
part('cards','reveal','明牌调整','.sgs-card-setting:has([data-setting="reveals"]),.sgs-card-reveal-setting','显示、大小和不透明度');
part('cards','slash','剩余出杀','.sgs-card-slash','只显示本回合剩余次数');
part('ledger','balance','资产余额','.sgs-ledger > .assets','本次登录的余额与变动','.sgs-ledger > p.muted,.sgs-ledger > details.error');
part('ledger','alert','预警设置','.sgs-ledger > .alert-settings','查看或修改当前账号的减少预警','.sgs-ledger > details.error');
part('ledger','wishes','祈愿记录','.sgs-ledger > h3,.sgs-ledger > h3 + div','本次登录的祈愿结果','.sgs-ledger > details.error');
part('daily-rewards','status','领取进度','[data-daily-rewards] [data-rewards-status]','查看日常奖励的处理情况','[data-daily-rewards] [data-rewards-unconfirmed]');
part('daily-rewards','choices','领取与跳过','[data-daily-rewards] [data-reward-exclusions]','修改哪些日常奖励要领、哪些跳过','[data-daily-rewards] [data-rewards-status],[data-daily-rewards] [data-rewards-unconfirmed]');
part('effects','others','其他屏蔽','.sgs-effects > fieldset:has([data-effect="ads"])','广告、红点、进房、出货等','[data-effects-status]');
part('social','phrases','快捷台词','[data-panel-id="social:chat-phrases"]','点台词会直接发到当前频道');
part('social','notices','过滤出货通知','.sgs-social .social-filters','使用原来的聊天筛选设置');
part('social','bubbles','聊天泡泡','[data-panel-id="social:bubbles"]','本机气泡和图片设置');
part('play-assist','skills','可辅助技能','[data-play-assist] .pa-heading,[data-play-assist] .pa-skills','本局可辅助的技能与数量');
part('play-assist','help','支持技能','[data-play-assist] .pa-support','查看支持的武将与技能');
part('baisheng','progress','百胜进度','[data-panel-id="baisheng:main"] .stat','已完成的战功数量','[data-panel-id="baisheng:main"] .sgs-info > p,[data-panel-id="baisheng:main"] .error');
part('appearances','stats','战绩概览','[data-panel-id="appearances:main"] .stat','当前筛选合计的胜率和场次','[data-panel-id="appearances:main"] .sgs-info > p,[data-panel-id="appearances:main"] .error');
part('backgrounds','mode','背景播放','[data-sgs-backgrounds] .bg-mode:has([aria-label="背景播放"])','切换动态或静态显示','[data-sgs-backgrounds] .bg-name,[data-sgs-backgrounds] .bg-error');
part('backgrounds','global','全局背景','[data-sgs-backgrounds] .bg-global','是否在局外也显示背景','[data-sgs-backgrounds] .bg-name,[data-sgs-backgrounds] .bg-error');
part('gaizhu','status','盖主进度','[data-gaizhu] .gz-status,[data-gaizhu] .gz-meta','运行状态和已完成局数','[data-gaizhu] .gz-stop-status,[data-gaizhu] .gz-error');
part('seckill','status','商品状态','[data-seckill] .sk-status','只查看当前商品和同步状态','[data-seckill] .sk-note,[data-seckill] .error');
part('recharge','expiry','到期提醒','[data-sgs-recharge] > label:has(input[aria-label$="到期提醒"])','查看旧周卡和月卡提醒','[data-sgs-recharge] .pay-note,[data-sgs-recharge] .pay-error');
const settings={
  recent:['最近用牌','在快捷栏查看刚用过的牌'],
  deck:['牌堆顶底','在快捷栏显示已知的顶牌和底牌'],
  discard:['本回合弃牌','在快捷栏查看这回合弃掉的牌'],
  reveals:['他人明牌','在玩家旁显示已公开的手牌'],
  labels:['来源标签','标明顺手牵羊、技能等手牌来历'],
  fourColors:['四色花色','用四种颜色区分花色'],
  handSort:['扩展理牌','显示手牌排序和分组工具'],
  countdown:['出牌读秒','显示出牌或响应剩余时间'],
  skillCounts:['显示技能次数','查看已支持技能还可用几次'],
  skillHints:['技能提示','查看已支持技能的局内提示']
};
for(const [key,[title,note]] of Object.entries(settings))
  part('cards',key,title,'.sgs-card-setting:has(input[data-setting="'+key+'"])',note);
part('cards','size','明牌大小','.sgs-card-reveal-setting:has([aria-label="明牌大小"])','调整每行张数');
part('cards','opacity','明牌不透明度','.sgs-card-reveal-setting:has([aria-label="明牌不透明度"])','调整明牌透明程度');
const effects={
  selection:'选中特效',sha:'杀特效',shan:'闪特效',trick:'锦囊特效',equip:'装备特效',shake:'受击特效',
  heal:'回血特效',kill:'击杀特效',skill:'武将特效',selfSkin:'己方动效',otherSkin:'他人动效',tianshu:'老仙动画',
  ads:'狗卡广告',redDot:'任务红点',room:'进房特效',emotion:'动画表情',draw:'出货动画',transition:'过场结算'
};
for(const [key,title] of Object.entries(effects))
  part('effects',key,title,'button[data-effect="'+key+'"]','特效屏蔽开关','[data-effects-status]');

// The chapter can be displayed before the rest of the data has arrived.
// Only this header owns the run's metadata. A school can have its own .sh-meta.
const journey='[data-shanhetu]>.sh-main-chrome>';
part('shanhetu','journey','行军概况',journey+'.sh-head .sh-chapter','山河图当前章节、难度、行军月份与铜钱',
  ['.sh-meta','.sh-muted','.sh-error'].map(item=>journey+item).join(','));

export const lookup=new Map(catalog.map(p=>[p.key,p]));
export function forSelector(id,selector=''){
  let suffix;
  if(id==='cards'){
    suffix=selector.match(/\[data-setting=["']?([a-zA-Z]+)["']?\]/)?.[1];
    if(!suffix&&selector.includes('明牌大小'))suffix='size';
    if(!suffix&&selector.includes('明牌不透明度'))suffix='opacity';
    if(!suffix&&selector.includes('sgs-card-query-section'))suffix='query';
  }
  if(id==='effects')suffix=selector.match(/\[data-effect=["']?([a-zA-Z]+)["']?\]/)?.[1];
  return suffix?lookup.get(id+'.'+suffix.toLowerCase()):undefined;
}
