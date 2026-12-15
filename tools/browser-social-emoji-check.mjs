import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const out=resolve('test-results/social');await mkdir(out,{recursive:true});
const sourcePath=resolve(process.env.SGS_SOCIAL_CLIENT_SOURCE||resolve(homedir(),'AppData/Local/Temp/sgs-client/game/sgsGame_a.sgs'));
const source=await readFile(sourcePath,'utf8');
const emojiClients=[
 {client:'classic',path:sourcePath,source,entry:/\.(?:_|A)\("SgxWindow",\w+\.EMO_SET,\w+\)/},
].map(({client,path,source,entry})=>{
 assert.ok(entry.test(source),`${client} must link to the native emoji page`);
 assert.ok(/\[\w+\.EMO_SET=1\]="EMO_SET"/.test(source));
 const start=source.indexOf('ShowWindowAfterCloseOther(t,i'),end=source.indexOf('ShowGiftWindow(',start);
 assert.ok(start>=0&&end>start,`${client} dispatcher not found`);
 const drawCall=source.indexOf('this.bigFaceView.PlaySoundOnLoop=');
 assert.ok(drawCall>0,`${client} emoji renderer not found`);
 const draw=source.slice(source.lastIndexOf('ShowBigFace(t',drawCall),source.indexOf('posBigFaceView(){',drawCall));
 const globals={
  animation:draw.match(/new ([\w$]+)\(!1,this\.seat\.Index/)?.[1],
  context:draw.match(/this\.seat\.Index==([\w$]+)\.SelfSeatIndex/)?.[1],
  layer:draw.match(/zOrder=([\w$]+)\.Lv10/)?.[1],
  catalog:draw.match(/([\w$]+)\.I\(\)\.GetBigFaceListById/)?.[1],
 };
 assert.ok(globals.animation&&globals.context&&globals.layer&&globals.catalog);
 const marker=source.indexOf('.GetAvailableBigFace(t.CommonEmojiIds)');
 const picker=source.slice(source.lastIndexOf('UpdateContent(){',marker),source.indexOf('updateOpenInfo(){}',marker));
 const cell=picker.match(/getItemByClass\("BigFaceItem",(\w+)\)/)?.[1];
 assert.ok(marker>0&&cell&&picker.includes('this.itemClick'));
 return {client,path,picker,cell,code:source.slice(start,end),draw,globals,sourceHash:createHash('sha256').update(source).digest('hex')};
});
const bundle=await build({stdin:{contents:"export {mountPluginUI} from './src/ui/plugin-ui.js';export {createLocalEmoji} from './src/plugins/social/emoji.js';export {renderHistory} from './src/plugins/social/index.js';export {ResourceScope} from './src/core/resources.js';",resolveDir:process.cwd()},bundle:true,write:false,format:'iife',globalName:'SocialCheck'});
const browser=await chromium.launch({channel:'chrome',headless:true});const errors=[];
try{
 const page=await browser.newPage({viewport:{width:1150,height:780}});page.on('pageerror',e=>errors.push(e.message));
 await page.setContent('<html><head><base href="http://social.fixture/"></head><body style="margin:0"></body></html>');
 for(const file of ['laya.core.min.js','laya.ui.min.js','laya.html.min.js']) await page.addScriptTag({path:resolve(process.env.SGS_LAYA_DIR||'C:/Users/Admin/AppData/Local/Temp/sgsres/game',file)});

 await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.evaluate(()=>{Laya.init(1150,780);window.ctx={game:{},window,native:{account:()=>({id:1})}}});
 for(const clientMethods of emojiClients){
  await page.evaluate(({code,draw,globals,picker,cell})=>{
   window.emojiWindows=[];
   window.localEmojiPlayed=[];
   const faces=[
    { EmojiID:37050890, Tp:'闭嘴', Data:'zhouyu_bizui' },
    { EmojiID:37050889, Tp:'夯', Data:'zhouyu_hang' },
    { EmojiID:37050888, Tp:'拉', Data:'zhouyu_la' },
   ].map((face,i)=>({...face,CanUse:()=>false,FaceName:'限时',CanShow:true,FaceWidth:128,FaceScale:1,
    FaceUrl:`http://social.fixture/emoji/classic-${i+1}.png`}));
   class EmojiView extends Laya.Sprite {}
   const wardrobe=new Laya.Sprite();
   const view=wardrobe.addChild(new EmojiView());
   wardrobe.viewStack={selectedChild:view};
   window.chooseFixtureEmoji=index=>{ view.crtEmojiData=faces[index]; };
   chooseFixtureEmoji(0);
   const mount=(...args)=>{emojiWindows.push(args);Laya.stage.addChild(wardrobe);};
   const cache={WindowInstanceDict:{getStringKey:name=>name==='SgxWindow'?wardrobe:null}};
   const dispatcher={A:mount,_:mount,_events:{OPEN_WINDOW:{caller:cache}}};
   const method=(code,name,values={})=>new Function(...Object.keys(values),'return ({'+code+'}).'+name)(...Object.values(values));
   dispatcher.ShowWindowAfterCloseOther=method(code,'ShowWindowAfterCloseOther');
   const effectLayer=Laya.stage.addChild(new Laya.Sprite());
   class Animation extends Laya.Sprite {
    RemoveAnimationWithClearTimer() {}
    UpdateFaceInfo(face,loops) {
     localEmojiPlayed.push({id:face.EmojiID,loops,parent:this.parent===effectLayer});
     this.graphics.drawCircle(37,36,28,'#be994d');
    }
   }
   const top={seat:{Index:1,IsSelf:true},textSprite:effectLayer,
    addBigChatBuble(){if(!this.bigFaceView.parent)effectLayer.addChild(this.bigFaceView)},
    posBigFaceView(){this.bigFaceView.pos(390,48)}};
   top.ShowBigFace=method(draw,'ShowBigFace',{
    [globals.animation]:Animation,[globals.context]:{SelfSeatIndex:1},[globals.layer]:{Lv10:10},
    [globals.catalog]:{I:()=>({GetBigFaceListById:id=>faces.find(face=>face.EmojiID===id)})},
   });
   const seatUI={Seat:top.seat,SpeechBubbleLocation:0,otherTopManager:top};
   ctx.game.getDispatcher=()=>dispatcher;
   ctx.game.getClass=name=>name==='SgxWindow'?Laya.Sprite:name==='EmojiSetView'?EmojiView:null;
   ctx.game.getSelfSeatUI=()=>seatUI;
   window.closeEmojiGallery=()=>wardrobe.removeSelf();
   window.disposeEmojiFixture=()=>{wardrobe.destroy(true);effectLayer.destroy(true);delete ctx.game.getSelfSeatUI};
   const scope=new SocialCheck.ResourceScope();
   const local=SocialCheck.createLocalEmoji({...ctx,scope});
   const btnPlayer=new Laya.Sprite();
   class Card extends Laya.Sprite {
    set EmojiId(id){this.id=id;this.emojiData=faces.find(f=>f.EmojiID===id)}
    get EmojiId(){return this.id}
    UpdateUI(){this.updateIsInUse?.()}
   }
   Object.assign(view,{btnPlayer,tabGroup:{SelectedValue:0},panel:{addChild(){},UpdateDrawContent(){}},
    getBtnState(){return 3},clickBtnPlayer(){throw Error('unexpected purchase')},
    updateBtn(){this.btnSt=this.getBtnState()},updateOftenEmojiTtl(){},
    updateList(tab){this.emojiItems=tab?[]:faces.map(f=>Object.assign(new Card(),{EmojiId:f.EmojiID}))},
    onClickTabBtn(tab){this.tabGroup.SelectedValue=tab;this.updateList(tab)}});
   btnPlayer.on('click',view,view.clickBtnPlayer);
   view.updateList(0);
   dispatcher.ShowWindowAfterCloseOther('SgxWindow',null,1);
   local.tick([view]);
   for(let i=0;i<3;i++){chooseFixtureEmoji(i);btnPlayer.event('click')}
   view.onClickTabBtn(1);
   const names=view.emojiItems.map(i=>i.emojiData.Tp);
   btnPlayer.event('click');
   const remaining=view.emojiItems.length;
   class Item extends Laya.Sprite {}
   const ui={width:280,visible:true,itemPanel:effectLayer,itemList:[],
    itemClick(){throw Error('unexpected native send')},
    removeItems(){for(const it of this.itemList)it.removeSelf();this.itemList=[]},
    UpdateContent:method(picker,'UpdateContent',{Laya,[cell]:Item,
      [globals.catalog]:{I:()=>({GetCommonBigFaceData:()=>[],GetAvailableBigFace:()=>[{EmojiID:1}]})}})};
   ui.UpdateContent();
   local.tick([{bigFaceUI:ui}]);
   const ids=ui.itemList.map(it=>it.Data.EmojiID);
   for(const i of [1,0]){const it=ui.itemList[i];it.event('click',{currentTarget:it})}
   scope.dispose();
   window.nativeResult={names,remaining,ids,after:ui.itemList.length};
   disposeEmojiFixture();
  },clientMethods);
  assert.deepEqual(await page.evaluate(()=>emojiWindows),[['SgxWindow',1]]);
  assert.deepEqual(await page.evaluate(()=>nativeResult),{names:['闭嘴','夯','拉'],remaining:2,ids:[37050890,37050889,1,37050888],after:1});
  assert.deepEqual(await page.evaluate(()=>localEmojiPlayed),[{id:37050889,loops:1,parent:true},{id:37050890,loops:1,parent:true}]);
 }
 await page.evaluate(()=>{delete ctx.game.getDispatcher;ctx.game.getClass=()=>null});
 await writeFile(resolve(out,'emoji-source-report.json'),JSON.stringify(emojiClients,null,2));

 assert.deepEqual(errors,[]);

 await page.evaluate(()=>{
   const scope=new SocialCheck.ResourceScope(),env={scope,document,window};
   env.ui=SocialCheck.mountPluginUI(env,()=>env);
   const panel=document.body.appendChild(document.createElement('main'));
   panel.style.cssText='position:absolute;top:0;left:0;background:#23231b;color:#e8dec7;--sgs-text:#e8dec7;--sgs-border:#665b40;--sgs-muted:#a59a80;--sgs-accent:#d4b268;--sgs-raised:#343125';
   SocialCheck.renderHistory(env,panel,{getRecord:()=>({accountId:'123',friends:{},changes:[],pins:[]})});
 });
 for(const width of [248,280,420]){
  const panel=page.locator('main');
  for(const size of [-2,-1,0,2])for(const light of [true,false]){
   assert.ok(await panel.evaluate((host,{width,size,light})=>{
    host.style.width=width+'px';
    host.style.setProperty('--sgs-font-offset',size+'px');
    host.style.background=light?'#f1eee7':'#23231b';
    host.style.setProperty('--sgs-text',light?'#302b22':'#e8dec7');
    return host.scrollWidth<=width&&!host.querySelector('[class*=social-emoji]');
   },{width,size,light}));
  }
  await panel.screenshot({path:resolve(out,'emoji-panel-'+width+'.png')});
 }
 console.log('native emoji passed')
} finally {await browser.close()}
