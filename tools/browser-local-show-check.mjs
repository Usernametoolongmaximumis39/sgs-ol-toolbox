import { build } from 'esbuild';
import { chromium } from 'playwright';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
const out = 'test-results/local-show';
await mkdir(out, { recursive: true });
const source = await readFile('test-results/reference/client-static/sgsGame_a.js', 'utf8');
const method = (name, key) => {
  const start = source.indexOf('}' + key + '(', source.indexOf('class ' + name + ' ')) + 1;
  assert.ok(start);
  let pos = source.indexOf('{', start), depth = 1;
  while (depth) { const c = source[++pos]; if (c === '{') depth++; if (c === '}') depth--; }
  return source.slice(start, pos + 1);
};
const {outputFiles} = await build({ stdin: { resolveDir: process.cwd(), contents: `
export { createLocalShow } from './src/plugins/skins/local-show.js';
export { ResourceScope } from './src/core/resources.js';
export { mountPluginUI } from './src/ui/plugin-ui.js';
export { renderSkinPanel } from './src/plugins/skins/panel.js';
export function nativePreview() {
 const _kt={TYPE_SGS_XING_XIANG:14,TYPE_SGS_BEI_JING:12,TYPE_SGS_BIAN_KUANG:13,TYPE_GENERAL_SKIN:36};
 const b8t={I:()=>({GetSameTypeGoodsByFour:id=>[{TypeID:id===11001?36:14}]})};
 const W9t={I:()=>({GoodMaxTimeHaveByFourId:()=>null})};
 const preview={${method('eP','SetGray')},${method('eP','SetSkinShowGray')},
   avatarShowRender:{SetGray(value){preview.gray=value}},
   skinShowRender:{SetGray(value){preview.skinGray=value}}};
 return {userAvatar:preview,${method('p7i','setGrayAndTimeByFourId')}};
}
export function nativeLists(manager, bag, skins) {
 const vsi = { I:()=>manager }, W9t = { I:()=>bag }, KD={ALL:0}, JD=KD, Jt={ONE:3,SKINSHOW:1,SUIT:2,COLLECT:0};
 const _kt={TYPE_SGS_XING_XIANG:14,TYPE_SGS_BEI_JING:12,TYPE_SGS_BIAN_KUANG:13};
 const b8t={I:()=>({GetSameTypeGoodsByFour:()=>[]})};
 const iX={I:()=>({GetAllSpecialSuit:()=>[],GetSuitGroupList:()=>[
   {AvatarShowSuitList:[{AvatarItemIDList:[300201,400201,500201],SetMaxActiveTime(){}},
   {name:'敬请期待',AvatarItemIDList:[3051609],SetMaxActiveTime(){}},{AvatarItemIDList:[],SetMaxActiveTime(){}}]}]})};
 const O8t={I:()=>skins}, Zri={}, DOt={}, general={ItemID:9};
 const uhi={I:()=>({getGeneralListByCountry:()=>[general],getGeneralListByExType:()=>[general]})};
 const M8t={I:()=>({GetGeneralSkinByDynamic:()=>[{skinID:103,skinname:'秀',skinlevel1:()=>4}],
   GetGeneralSkinByAnyBaseID:()=>({generalID:9,skinID:103})})};
 class HOt extends Map {
   addNumberKey(k,v){this.set(k,v)} getNumberKey(k){return this.get(k)}
   addStringKey(k,v){this.set(k,v)} add(k,v){this.set(k,v)}
   forEach(fn){super.forEach((v,k)=>fn(k,v))}
 }
 class us { constructor(data,type){Object.assign(this,{data,type})} }
 manager.getMySgxListOnlyoneByType=({${method('vsi','getMySgxListOnlyoneByType')}}).getMySgxListOnlyoneByType;
 Object.assign(manager,{${method('vsi','GetBagSuitNum')},${method('vsi','getMySkinShowListByType')}});
 return {${['updateOneShowView','updateSkinShowView','updateSuitShowView','UpdateCollectShowView','updateItems'].map(k=>method('IBt',k)).join(',')}};
}
`}, bundle: true, write:false, format:'iife', globalName:'Check' });
const browser = await chromium.launch({channel:'chrome'});
try {
  const page = await browser.newPage({viewport:{width:500,height:680}});
  await page.setContent('<style>body{background:#201e1a;color:#eee3cc;font:14px sans-serif;--sgs-border:#665b42;--sgs-muted:#b7aa8c;--sgs-accent:#dbba70}main{width:248px}</style><main></main>');
  await page.addScriptTag({path:process.env.SGS_LAYA_CORE || path.join(process.env.LOCALAPPDATA,'Temp/sgsres/game/laya.core.min.js')});
  await page.addScriptTag({content:outputFiles[0].text});
  const report = await page.evaluate(() => {
    const { ResourceScope, createLocalShow, mountPluginUI, renderSkinPanel, nativeLists } = Check;
    const scope = new ResourceScope(), values = new Map(), click=Laya.Event.CLICK;
    const check = (ok, msg) => { if (!ok) throw Error(msg); };
    const self = new Laya.EventDispatcher(), view = {}, avatar = {}, box = {}, other = {};
    Object.assign(self,{ClientId:41,BackgroundShopItemID:400101,AvatarShopItemID:300101,BorderShopItemID:500101});
    let sends=0, collections=0, user=self;
    const rows=[[400101,12],[400201,12],[300101,14],[300201,14],[3051609,14],[500101,13],[500201,13],[1100101,36,103]];
    const goods=rows.map(([ID,TypeID,usedeffect])=>({ID,TypeID,usedeffect,name:'秀'+ID,FourID:Math.floor(ID/100),isForeverProp:true}));
    class Entry { encodeByIdAndNum(id,n){ Object.assign(this,{BaseID:id,Count:n,baseInfo:goods.find(g=>g.ID===id)}) } }
    const sample=new Entry();sample.encodeByIdAndNum(300101,1);
    const bag={selfBagFinished:true,GetGoodsByBaseID:()=>sample,GetGoodsListByType:type=>type===14?[sample]:[]};
    const skins={GetSkinListBySkinID:()=>[]};
    const manager={isNewSgx:()=>false,IsSkinShow:id=>id===1100101||id===12300,hasItem:()=>false,
      getMySgxListByType:()=>[],getMyOriSkinShowByGeneral:()=>null,IsOriSkinGeneral:()=>false,
      removeDuplicateOriSkins:items=>[...new Set(items)],
      GetOriSkinGeneralId:id=>id===12300?123:0,createOriSkinBaseInfo:(id,name)=>({name}),getFavoList:[]};
    const proxy={_events:{ClientSanguoxiuTypeCountRep:{caller:manager},ClientSkinFromRep:{caller:skins},DbsCcMovegoodsRep:{caller:bag}}};
    Object.assign(box,{userData:self,saveBtn:new Laya.EventDispatcher(),collectionBtn:new Laya.EventDispatcher(),
      onClickSaveBtn(){sends++},WearTempShow(){sends++},onClickCollectBtn(){collections++},ShowDress(){},
      getSkin(){return manager.IsSkinShow(this.avatarId)},UpdateBtnState(){this.saveBtn.visible=this.ExistChange()},
      ExistChange(){return this.avatarId!==self.AvatarShopItemID},initAvatarShow(){this.avatarId=self.AvatarShopItemID}});
    Object.defineProperties(box,{IsSkinShow:{get:box.getSkin},IsOriSkinShow:{get(){return this.avatarId===12300}}});
    box.saveBtn.label='保存形象';box.collectionBtn.InitSkin=skin=>box.icon=skin;
    box.saveBtn.on(click,box,box.onClickSaveBtn);box.collectionBtn.on(click,box,box.onClickCollectBtn);
    const row=Check.nativePreview(),preview=row.userAvatar;
    const panel={vScrollBar:{},CurDrawRenderers:[row],drawRenderers(){row.setGrayAndTimeByFourId(3002);row.setGrayAndTimeByFourId(11001)},
      set DataProvider(items){this.items=items;this.drawRenderers()}};
    Object.assign(view,nativeLists(manager,bag,skins),{sgxUserShowObj:box,bagDatas:[],tabGroup:{SelectedIndex:3},pageIndex:3,
      panel,onClickTabBtn(){this.updateOneShowView()}});
    Object.assign(avatar,{data:self,RefreshShow(){this.ids=null},UpdateAvatarShow(...ids){this.ids=ids},UpdateSkinShow(id){this.ids=[id]}});
    Object.assign(other,avatar,{data:{}});
    for(const obj of [view,avatar,other])self.on('UPDATE_SGX_SHOW',obj,()=>{});
    const ctx={scope,window,document,native:{account:()=>({id:String(user.ClientId)})},
      settings:{get:(k,f)=>values.has(k)?values.get(k):f,set:(k,v)=>values.set(k,v)},
      game:{getSelf:()=>user,getServerProxy:()=>proxy,getConfigData:()=>({goodslist:{goods}})}};
    ctx.ui=mountPluginUI(ctx,()=>ctx);
    const refresh=createLocalShow(ctx);
    renderSkinPanel(ctx,{},refresh,document.querySelector('main'),()=>{},null,()=>{});
    const input=[...document.querySelectorAll('label')].find(l=>l.textContent==='本地三国秀').querySelector('input');
    check(input.checked,'default');refresh();
    check(box.saveBtn.label==='本地使用','native button');
    check(preview.gray===false&&preview.skinGray===false,'first color');
    row.setGrayAndTimeByFourId(3002);
    row.setGrayAndTimeByFourId(11001);
    check(!preview.gray&&!preview.skinGray,'hover out');
    panel.drawRenderers();
    check(!preview.gray&&!preview.skinGray,'scroll');
    const counts=[];
    for(const tab of [3,4,5,2,1]) {
      view.pageIndex=view.tabGroup.SelectedIndex=tab;
      if(tab===1)view.updateSkinShowView();else if(tab===2)view.updateSuitShowView();else view.updateOneShowView();
      counts.push(view.bagDatas.length);
    }
    check(counts.join()==='2,2,2,1,1','lists '+counts);
    Object.assign(box,{bgId:400201,avatarId:300201,borderId:500201});
    box.saveBtn.event(click);box.WearTempShow();box.collectionBtn.event(click);
    check(!sends&&collections===1&&avatar.ids.join()==='400201,300201,500201'&&!other.ids,'local equip');
    check(self.AvatarShopItemID===300101&&bag.GetGoodsListByType(14).length===1,'unmodified user');
    box.avatarId=1100101;box.saveBtn.event(click);check(avatar.ids[0]===1100101,'skin');
    box.avatarId=12300;box.collectionBtn.event(click);view.pageIndex=0;view.UpdateCollectShowView();
    check(view.bagDatas[0].data.BaseID===12300&&collections===1,'original favorite');
    box.collectionBtn.event(click);check(!view.bagDatas.length,'unfavorite');
    user={ClientId:42};refresh();check(!avatar.ids&&box.saveBtn.label==='保存形象','account change');
    user=self;refresh();check(avatar.ids[0]===1100101,'restore');
    input.click();refresh();check(preview.gray&&preview.skinGray,'restore tint');check(!avatar.ids&&box.avatarId===300101,'disable');box.saveBtn.event(click);check(sends===1,'handler restored');
    input.click();window.cleanup=()=>scope.dispose();
    return {counts,collections,localSends:sends-1,defaultOn:true,fullColor:['initial','mouseOut','scroll'],nativeTintRestored:true};
  });
  for (const width of [248,280,420]) for (const font of [12,14,16,18]) {
    const overflow=await page.evaluate(([width,font])=>{
      const root=document.querySelector('main');root.style.width=width+'px';root.style.fontSize=font+'px';
      return root.scrollWidth-root.clientWidth;
    },[width,font]);
    assert.ok(overflow<=1, JSON.stringify({width,font,overflow}));
    if(font===14)await page.locator('main').screenshot({path:out+'/panel-'+width+'.png'});
  }
  await page.evaluate(()=>window.cleanup());
  await writeFile(out+'/browser.json',JSON.stringify(report,null,2));console.log(report);
} finally {await browser.close()}

