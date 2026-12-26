import {catalog} from './parts-catalog.js';

const aliases = {
  檢:'检',測:'测',級:'级',裝:'装',載:'载',補:'补',齊:'齐',饋:'馈',問:'问',斷:'断',
  圖:'图',擇:'择',濾:'滤',組:'组',軟:'软',檔:'档',語:'语',歡:'欢',連:'连',繫:'系',導:'导',
  誌:'志',務:'务',離:'离',緩:'缓',報:'报',
  寶:'宝',綁:'绑',時:'时',開:'开',將:'将',個:'个',帳:'账',賬:'账',擊:'击',額:'额',
  這:'这',幾:'几',張:'张',閃:'闪',殺:'杀',舊:'旧',變:'变',異:'异',單:'单',銀:'银',
  錠:'锭',顯:'显',關:'关',閉:'闭',設:'设',覽:'览',臉:'脸',擋:'挡',蓋:'盖',
  華:'华',書:'书',寫:'写',數:'数',點:'点',動:'动',畫:'画',費:'费',見:'见',沒:'没',
  來:'来',還:'还',賺:'赚',獨:'独',買:'买',贈:'赠',儲:'储',獎:'奖',
  換:'换',碼:'码',證:'证',錄:'录',資:'资',擴:'扩',權:'权',頂:'顶',餘:'余',庫:'库',
  滿:'满',攤:'摊',擺:'摆',邊:'边',紅:'红',塊:'块',無:'无',題:'题',專:'专',
  贏:'赢',領:'领',禮:'礼',郵:'邮',戰:'战',過:'过',場:'场',總:'总',棄:'弃',賽:'赛',
  經:'经',細:'细',進:'进',僅:'仅',從:'从',類:'类',給:'给',購:'购',發:'发',幣:'币',
  隱:'隐',啟:'启',鈕:'钮',鍵:'键',體:'体',條:'条',該:'该',臺:'台',螢:'屏',
  錢:'钱',頓:'顿',獲:'获',結:'结',別:'别',選:'选',欄:'栏',擾:'扰',舉:'举',
  髮:'发',覺:'觉',說:'说',錯:'错',幫:'帮',當:'当',顏:'颜',聽:'听',觀:'观',備:'备',
  匯:'汇',趕:'赶',會:'会',雲:'云',號:'号',幹:'干',沖:'冲',種:'种',
  側:'侧',與:'与',風:'风',寬:'宽',禱:'祷',
  產:'产',傳:'传',璽:'玺',繪:'绘',筆:'笔',祕:'秘',鑰:'钥',盞:'盏',項:'项',
  兒:'儿',勝:'胜',敗:'败',負:'负',績:'绩',輸:'输',盤:'盘',況:'况',
  頭:'头',鎖:'锁',強:'强',彈:'弹',簡:'简',樂:'乐',
  對:'对',裡:'里',誰:'谁',敵:'敌',隊:'队',歷:'历',麼:'么',應:'应',復:'复',燈:'灯',樣:'样',
  順:'顺',牽:'牵',標:'标',籤:'签',預:'预',閾:'阈',減:'减',狀:'状',態:'态',願:'愿',記:'记',輔:'辅',調:'调',縮:'缩',
};
export function normalize(raw) {
  return String(raw??'').slice(0,140).normalize('NFKC').toLowerCase()
    .replace(/[\s?!，,。、！？：:~…“”‘’「」]/gu,'')
    .replace(/[\u3400-\u9fff]/g,c=>aliases[c]||c);
}

// Keep field boundaries. Joining adjacent keywords can manufacture matches
// (e.g. the last character of a title and the first of its description).
export const searchText=(...fields)=>fields.filter(Boolean).flatMap(field=>String(field).split(/\s+/)).map(normalize).join(' ');
export const searchWords=raw=>searchText(raw).split(' ').filter(Boolean);
export function includesWords(text,words){
  return words.every(word=>text.includes(word))||words.length>1&&text.includes(words.join(''));
}

// Only public built-ins have a fallback destination when absent. Other
// plugins must come from the current registry or the visible market list.
export const pluginNames={
  cards:'卡牌',ledger:'账本',effects:'特效屏蔽',skins:'皮肤管理',social:'好友与聊天',shanhetu:'山河图',
  backgrounds:'自定义背景','play-assist':'出牌辅助','player-info':'资料与将池','daily-rewards':'日常领奖',
  'audio-schemes':'音乐与配音','poker-lobby':'三国斗地主',stargazing:'自助观星',recharge:'旧周月卡',
  appearances:'出框与胜率统计',baisheng:'百胜战功',gaizhu:'盖主速刷',seckill:'自动秒杀',
  'themes-flow':'流彩主题包','card-styles-extra':'卡面卡背拓展'
};
const pluginTerms={
  cards:'记牌 记牌器 查牌 牌表 牌堆 牌区 手牌 未见牌',
  ledger:'背包 包裹 道具 心愿 祈愿 明细 流水 出结率 如意结 抵价券角标 物品流水',
  'player-info':'将池 武将池 资料 玩家信息 个人信息 玩家资料 举报 拉黑 一键拉黑 红标玩家 将灯 斗地主将灯 人机 托管 禁将 禁用体验卡 自动禁用体验卡 武将列表 武将筛选 增强武将筛选 身份提示 自选将池',
  effects:'特效 动画 动效 屏蔽 闪屏 跳过动画 关闭动画 屏蔽动画',
  'poker-lobby':'斗地主 牌桌 录像 扑克 玄算 云端玄算 云端推理 连打 切换牌桌 ddz',
  shanhetu:'山河 战法 奇遇 结局 敌军 地图标注 流派进度 事件标注 战绩分 算分 sht',
  'play-assist':'长按技能 自动确定 自动确认 技能连按 记住技能 许劭 许邵 评鉴 裴秀 绘图 采风 权御 魔孙权 权道 天书辅助 济宇 魔张飞 焯魂 孙寒华 孙寒华辅助 华光 彩莲 采莲 荡魔 王明山 族王明山 王明山辅助 弹雀 点数差 弹雀点数差 自动火攻 跳过无懈 跳过他人求桃 跳过应变助战',
  'daily-rewards':'每日 领奖 领奖励 自动领奖 签到 任务 邮件 日常 日常奖励 自动领取 军典 节钺令 发财树 砍树 连胜奖励 山河行牒 欢乐豆商店 剪贴板 免费礼盒 免费礼包 免费福利',
  social:'好友 聊天 私聊 联系人 黑名单 房号 公屏 置顶好友 好友置顶 好友进房 昵称变化 黄豆表情 快捷语音',
  skins:'皮肤 换肤 原画 武将图 立绘 皮肤同步 同步皮肤 自选皮肤 三国秀 动皮 动态皮肤 多形态 形态规则 跨服配音 外服配音 本地解锁动态 本地解锁五阶特效 五阶特效 切换他人皮肤 皮肤显示优化 原图下载',
  stargazing:'观星 未公告 活动提醒 活动预告 新活动 活动爆料 官网公告',
  'audio-schemes':'配音 声音 音乐 语音 音效 背景音乐 游戏音乐 牌局音乐 新三国 bgm',
  baisheng:'百胜 战功 技能战功',
  appearances:'出框 胜率 战绩 胜场 选取率 出场率 对局历史 录像补收 战绩贡献 个人战绩',
  recharge:'周卡 月卡 到期 旧周卡 旧月卡',
  backgrounds:'背景 壁纸 桌布 牌桌背景 游戏背景 视频背景 换背景 自定义壁纸',
  gaizhu:'盖主 自动盖主 双号 黄盖 刷百胜 武将专精 官阶任务 国战挂机',
  seckill:'秒杀 秒杀商品',
  'themes-flow':'流彩 渐变主题 按局势动态换色',
  'card-styles-extra':'大肥鱼 一将成名 黄金卡面 金色底纹 卡面拓展 卡背拓展',
  'shanhe-run':'山河挂机 自动山河图 离线推演'
};
const partTerms={
  'cards.query':'交叉筛选 查牌',
  'cards.handsort':'手牌整理 整理手牌 手牌排序 排手牌 手牌分组 分组理牌 自动理牌',
  'cards.labels':'手牌来源 手牌来历 小箭头 浅青箭头',
  'cards.countdown':'倒计时 出牌时间 出牌倒计时 响应时间',
  'cards.deck':'顶牌 底牌 已知顶牌 已知底牌 牌堆顶 牌堆底',
  'cards.fourcolors':'四色 花色颜色',
  'cards.opacity':'明牌透明度',
  'cards.skillcounts':'技能次数 剩余技能次数',
  'effects.tianshu':'南华 南华老仙 写天书',
  'effects.shake':'震屏 屏幕震动 震动 抖动',
  'effects.ads':'屏蔽广告 开屏广告 公告 横幅 喇叭',
  'effects.reddot':'红点 红标',
  'social.bubbles':'聊天气泡 气泡图片',
  'social.notices':'屏蔽出货通知 过滤出货消息',
  'social.phrases':'常用语 聊天常用语 快捷聊天 快捷消息 快捷发言 聊天台词 快捷台词',
  'daily-rewards.choices':'领奖排除 领奖设置 跳过邮件 免费翻翻 免费招募令 领取设置 领奖选项',
  'daily-rewards.status':'领奖进度 领奖状态',
  'shanhetu.journey':'行军进度 山河图章节 行军月份',
  'ledger.alert':'消费预警 余额提醒 超支提醒'
};
const pluginIndex=new Map(),partIndex=new Map(),named=new Map(),sections=new Map();
for(const [id,words] of Object.entries(pluginTerms)){
  pluginIndex.set(id,searchText(words));
  if(!Object.prototype.hasOwnProperty.call(pluginNames,id))continue;
  for(const key of [id,pluginNames[id],...words.split(' ')])named.set(key,id);
}
for(const part of catalog){
  const keywords=searchText(part.name,partTerms[part.key]);
  partIndex.set(part.key,keywords);
  pluginIndex.set(part.id,[pluginIndex.get(part.id),keywords].filter(Boolean).join(' '));
  for(const key of keywords.split(' '))sections.set(key,part);
}
export const pluginKeywords=id=>pluginIndex.get(id)||'';
export const partKeywords=key=>partIndex.get(key)||'';
export function matchesPlugin(text,words,id){
  if(includesWords(text,words))return true;
  // Keep literal name, description and author hits. An alias like “五阶特效”
  // should find skins without making every search for “特效” list skins.
  const term=words.join('');
  const owner=sections.get(term)?.id||named.get(term);
  if(owner)return id===owner;
  return includesWords(text+' '+pluginKeywords(id),words);
}

// Strip conversational edges only. "设置" and "插件" on their own are
// destinations, and "自动" in the middle of a title matters.
export function subject(q){
  const term=q.replace(/^(?:请问|麻烦|我想知道|我想要?|我要|想要?|给我|帮我|怎么|如何|怎样|能不能|可以|有没有|在哪里|在哪儿?|找一下|找找|找到|查看|打开|查一下|使用|关闭|开启|取消|设置|调整|修改|搜索|搜一下|搜|找|把)+(?=..)/,'');
  return term.replace(/(?:在哪里|在哪儿?|怎么用|怎么弄|怎么开|怎么关|如何使用|的?功能|的?插件|的?入口|呢|吗|啊|呀)+$/,'')||term;
}

// A complete name or a feature phrase outranks a generic word like
// “免费” or “常用”. Never use untrusted plugin metadata as UI commands.
export function indexedFeature(q,installed=[]){
  const term=subject(q);
  const part=sections.get(term);
  if(part)return {kind:'part',plugin:part.id,key:part.key};
  const id=named.get(term)||installed.find(item=>normalize(item.id)===term||normalize(item.name)===term||
    !Object.prototype.hasOwnProperty.call(pluginNames,item.id)&&pluginKeywords(item.id).split(' ').includes(term))?.id;
  if(id)return {kind:'plugin',id};
}

// Prefer the longest phrase at each position, so “牌桌背景” does not
// accidentally add the poker table as a second result. Keep separate topics.
const phrases=[...named].filter(([word])=>!word.includes('-')).sort(([a],[b])=>b.length-a.length);
export function mentionedPlugins(q){
  const ids=new Set();
  for(const [word,id] of phrases){
    if(!q.includes(word))continue;
    ids.add(id);
    q=q.replaceAll(word,' ');
  }
  return [...ids];
}

export function pluginMatches(list,query){
  const q=subject(normalize(query));
  if(!q)return [];
  const terms=searchWords(query);
  const results=[];
  for(const item of list){
    const id=normalize(item.id),name=normalize(item.name),keywords=pluginKeywords(item.id);
    const detail=searchText(item.description);
    const text=[name,id,keywords,detail].join(' ');
    const score=name===q||id===q?100:keywords.split(' ').includes(q)?90:
      name.startsWith(q)?80:name.includes(q)?70:keywords.includes(q)?60:
      id.includes(q)||detail.includes(q)?50:includesWords(text,terms)?40:0;
    if(score)results.push({score,id:item.id,kind:'plugin'});
  }
  results.sort((a,b)=>b.score-a.score);
  return results[0]?.score>=90?results.filter(r=>r.score===results[0].score):results.slice(0,5);
}

