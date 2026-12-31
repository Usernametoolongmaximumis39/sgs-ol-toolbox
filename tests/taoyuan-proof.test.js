import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectProof, parsePlan, skinResult } from '../src/plugins/taoyuan/proof.js';

function fixture(kind) {
  const account = { id:'12345', nickname:'演练' }, name = account.nickname;
  const stage = {}, layer = { parent:stage, _children:[] }, scene = { name:'HallScene' };
  stage._children = [layer];
  stage.getChildByName = () => layer;
  const frames = [], opens = [], info = [];
  const entry = { nickname:name, rank_data:340 };
  const level = {level:18,star:6};
  const m = {NewParWeiOriData:{curCycData:{curRecord:{curLevel:level},roundId:3}}, NewTTrankData:{ttrankType:7},
    CurSessionVoById:{CycID:3,ShowCycID:12,EndTime:'20261231T235959'},CurRankTypeVo:{GetRankInfo:() => ({RankName:'主帅'})}};
  const chat = scene.chatViewUI = { parent:stage, _children:[] };
  const row = { parent:chat, htmlTxt:{}, chatData:{SpokerMan:name,chatMsg:'冬天来了',ChannelNum:2} };
  chat._children.push(row);
  const dispatcher = {_events:{SWITCH_SCENE:{caller:{SwitchSceneByModeId(mode,group) {
    opens.push([mode,group]);
    scene.teamListView = {modeId:mode,seatList:[{UserShow:{parent:stage,userData:{NickNameForLocal:name}}}]};
  }}}}, ShowWindowAfterCloseOther(type, other, ...args) {
    opens.push([type,other,...args]);
    const win = {name:type,parent:layer,selectIdx:args[0]};
    layer._children.push(win);
    if (kind === 'rank') {
      win.nickName = name; win.selectIdx = args[1];
      const userData = {IsSelf:true,NewHappyTTRankDataLevel:18,NewHappyTTRankDataStar:6};
      win.viewStack = { selectedChild:{dataViewTab:0,userData, newPaiWeiSp:{nameTex:{texture:{}}},
        viewStack:{selectedIndex:0}, ShowPwData() {
          const history = {parent:win,page:0,maxPage:1,sessionlist:[1,2,3],tRankUIs:[],clickNext(){
            this.page++;
            this.tRankUIs.push({parent:this,sessionTxt:{text:'2026-S12'},winTxt:{text:'胜场:51'},winRateTxt:{text:'胜率:68.9%'},
              data:m.NewParWeiOriData.curCycData.curRecord,nameTex:{texture:{}},flag:{texture:{}}});
          }};
          this.viewStack = {selectedIndex:1,selectedChild:{tabGroup:{SelectedValue:0},userData,tRankUI:history}};
        }} };
    }
    if (kind === 'level') win.viewStack = {selectedChild:{selectId:args[1],scoreTxt:{text:'42'},proView:{}}};
    if (kind === 'beans') Object.assign(win,{selectType:args[0],serverType:args[1],
      rlManager:{GetSelfDataByType:() => entry}, selfRankItem:{isSelf:true,rankVal:entry,serverType:40}});
    if (kind === 'wins') {
      win.matchBtn = {};
      win.matchBtnClick = () => {
        layer._children.length = 0;
        scene.guildWarInfoView = {parent:stage,selfWinNumTxt:{text:'4胜'}};
        scene.gmManager = {WinNum:4,HasSigned:true,UserRankDatas:[...Array(10).fill({}),{userName:name,winNum:4}]};
        scene.friendRankView = {parent:stage,curPage:0,maxPage:2,pageCtn:10,UpdateContent() {
          assert.equal(this.curPage,1); this.itemList=[{nameTxt:{text:name},rankNameTxt:{text:'4'}}];
        }};
      };
    }
  }};
  const ctx = {window:{document:{hidden:false}, Laya:{stage}, setTimeout:fn => setImmediate(fn)},
    game:{getScene:() => scene,getClass:() => class Window{},getDispatcher:() => dispatcher,getSelf:() => ({GuildID:14}),
      isReplay:() => false,isInGame:() => false,getActivityManager:() => ({JDPointLevel:42})},
    native:{account:() => account,manager:(key,event,valid) => valid(m) ? m : null}};
  const io = {guard(){}, progress:t => info.push(t),frame:(term,who) => frames.push([term,who.id])};
  const plan = { kind,period:kind==='rank'?'2026-S12':'',shout:'',channel:'any',terms:[] };
  return {ctx, account, plan, io, frames, opens, info, row, layer};
}

for (const [kind,args] of Object.entries({level:['TaskWindow',null,2,1], beans:['RankWindow',null,40,40],
  rank:['UserInfoWindow',null,'',0], wins:['MyGuildWindow',null], jiange:[39,3]})) {
  test('活动界面 ' + kind + ' 通过原生入口并等到本人数据', async () => {
    const f = fixture(kind);
    await collectProof(f.ctx,f.plan,f.io);
    assert.deepEqual(f.opens,[args]);
    assert.deepEqual(f.frames,[['','12345']]);
  });
}
test('等待指定频道本人的可见口令，其他人的发言、错频道、隐藏消息均不截图',async () => {
  const f = fixture('level');
  Object.assign(f.plan,{shout:'冬天来了',channel:'guild'});
  f.row.chatData.SpokerMan = '其他人';
  let step = 0;
  f.io.guard = () => {
    if (!f.info.length) return;
    assert.ok(++step < 15);
    if (step === 2) Object.assign(f.row.chatData,{SpokerMan:'演练',ChannelNum:0});
    if (step === 4) { f.row.chatData.ChannelNum = 2; f.row.visible = false; }
    if (step === 6) f.row.visible = true;
    if (step <= 6) assert.equal(f.frames.length,0);
  };
  await collectProof(f.ctx,f.plan,f.io);
  assert.equal(f.frames.length,1);
});
test('回放、对局、换号、错赛季或军典等级不一致均不截图', async () => {
  for (const key of ['isReplay','isInGame','account','period','score']) {
    const f = fixture(key==='score'?'level':'rank');
    let n = 0;
    if (key==='period') f.plan.period='2026-S11';
    if (key.startsWith('is')) f.ctx.game[key] = () => true;
    if (key==='score') f.ctx.game.getActivityManager = () => ({JDPointLevel:41});
    f.io.guard = () => {
      if (++n > 9) throw Error('取消');
      if (key==='account' && n===2) f.account.id='56789';
    };
    await assert.rejects(collectProof(f.ctx,f.plan,f.io),/停止|期次|取消/);
    assert.deepEqual(f.frames,[]);
  }
});
test('搜索只接受固定活动和合法词，皮肤卡片必须显示实际数量和已加载的图', () => {
  const term='蝶剪春风*胡金定', p={...fixture('level').plan,kind:'skins',terms:[term,term]};
  assert.deepEqual(parsePlan(JSON.stringify(p)).terms,[term]);
  assert.equal(parsePlan(JSON.stringify({...p,kind:'openWindow'})),undefined);
  assert.equal(parsePlan(JSON.stringify({...p,terms:['命令']})),undefined);
  const vo={skinname:term,skinID:3},row={skinBaseVo:vo},card={baseData:row,skinNum:{text:'1'},iconTet:{}};
  const entry={Count:1,baseInfo:{isForeverProp:true}};
  const view={searchView:{text:term},skinPanel:{},panelItem:[{skinVos:[row],items:[card]}],gsm:{GetSkinListBySkinID:() => [entry]}};
  assert.equal(skinResult(view,term),undefined);
  card.iconTet.source={};
  assert.equal(skinResult(view,term),'持有');
  entry.Count=3;
  assert.equal(skinResult(view,term),undefined);
  card.isTry=true; entry.baseInfo.isForeverProp=false;
  assert.equal(skinResult(view,term),'试用中');
});

test('排位必须进入数据页，只有顶部徽章、错赛季或缺胜率都不截图',async () => {
  for (const mode of ['style','wrong','missing','ok']) {
    const f=fixture('rank');
    let count=0;
    f.io.guard=()=>{
      if (++count>18) throw Error('取消');
      const info=f.layer._children[0]?.viewStack.selectedChild;
      if (mode==='style' && info) info.ShowPwData=()=>{};
      const card=info?.viewStack.selectedChild?.tRankUI.tRankUIs.at(-1);
      if (card && mode==='wrong') card.sessionTxt.text='2026-S11';
      if (card && mode==='missing') card.winRateTxt.text='';
    };
    if (mode==='ok') await collectProof(f.ctx,f.plan,f.io);
    else await assert.rejects(collectProof(f.ctx,f.plan,f.io),/取消/);
    assert.equal(f.frames.length,mode==='ok'?1:0);
  }
});

function guildFixture() {
  const f=fixture('level'), chat=f.row.parent, sent=[];
  f.row.chatData.SpokerMan='其他玩家';
  Object.assign(f.plan,{shout:'冬天来了',channel:'any',guild:true});
  f.io.guildAttempts=new Map();
  Object.assign(chat,{currentShowChanel:0,chatInput:{text:'',parent:chat},guidChatBtn:{name:'2',parent:chat},
    selectChatChanel(tab){ assert.equal(tab,this.guidChatBtn);tab.selected=true;this.currentShowChanel=2; },
    sendHandler(){sent.push([this.currentShowChanel,this.chatInput.text]);f.row.chatData.SpokerMan='演练';}});
  return {...f,chat,sent};
}
test('只向原生公会频道发一次，检测到同一口令便直接截图',async()=>{
  const f=guildFixture();
  for(let i=0;i<2;i++) await collectProof(f.ctx,f.plan,f.io);
  assert.deepEqual(f.sent,[[2,'冬天来了']]);
  assert.equal(f.chat.chatInput.text,'');
  assert.equal(f.frames.length,2);
  f.row.visible=false;
  await assert.rejects(collectProof(f.ctx,f.plan,f.io),/重复/);
  assert.equal(f.sent.length,1);
});
test('无公会、旧草稿、待分享、切换失败或发送前跳回综合都不发言',async()=>{
  for(const mode of ['noGuild','draft','share','channel','race']) {
    const f=guildFixture();
    let steps=0;
    f.io.guard=()=>{
      if (++steps>18) throw Error('取消');
      if (mode==='race' && f.chat.chatInput.text) f.chat.currentShowChanel=0;
    };
    if(mode==='noGuild')f.ctx.game.getSelf=()=>({});
    if(mode==='draft')f.chat.chatInput.text='已输入';
    if(mode==='share')f.chat.shareuiparm='待分享';
    if(mode==='channel')f.chat.selectChatChanel=()=>{};
    await assert.rejects(collectProof(f.ctx,f.plan,f.io),/公会|聊天|取消/);
    assert.deepEqual(f.sent,[]);
    assert.equal(f.chat.chatInput.text,mode==='draft'?'已输入':'');
    assert.deepEqual(f.frames,[]);
  }
  const p=guildFixture().plan;
  for(const change of [{channel:'public'},{shout:'GM:命令'},{shout:'多行\n消息'},{shout:''}])
    assert.equal(parsePlan(JSON.stringify({...p,...change})),undefined);
});
