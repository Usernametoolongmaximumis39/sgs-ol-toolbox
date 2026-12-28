import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const out = 'test-results/social/shortcuts';
await mkdir(out, {recursive:true});
const game = await readFile(process.env.SGS_SOCIAL_CLIENT_SOURCE || resolve(process.env.TEMP,'sgs-client/game/sgsGame_a.sgs'),'utf8');
function take(start, end, from = 0) {
  const a = game.indexOf(start, from), b = game.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, start);
  return game.slice(a,b);
}
const classes = ['T$t','nJi','lk','DQt'].map(name => take('class '+name+' extends','}class ')+'}');
const native = [
  take('ShowFaceListUI(){return this.hideBigFace()', 'addStageClick(){'),
  take('chatJoinCheck(t){let i=this.chatInput.text+t;', 'mapTypeToChannel('),
  take('hideBigFace(){this.bigFaceUI&&','hideFaceListUi(){',game.indexOf('ShowFaceListUI(){return this.hideBigFace()')),
];
const codes = [...take('class mQt extends',';constructor').matchAll(/data:"(\d+)"/g)].map(m=>m[1]);
assert.ok(codes.includes('40'));
const bundle = await build({entryPoints:['src/plugins/social/chat-shortcuts.js'],bundle:true,write:false,format:'iife',globalName:'Shortcuts'});
const browser = await chromium.launch({channel:'chrome'});
try {
  const page = await browser.newPage({viewport:{width:390,height:394},hasTouch:true});
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  await page.setContent('<body style="margin:0"></body>');
  for (const lib of ['core','ui','html']) await page.addScriptTag({path:resolve(process.env.SGS_LAYA_DIR||resolve(process.env.TEMP,'sgsres/game'),'laya.'+lib+'.min.js')});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(({classes,native})=>{
    Laya.init(195,197);
    Laya.stage.scaleMode='exactfit';
    Laya.stage.bgColor='#211d1c';
    class gO extends Laya.Sprite {
      addDrawChild(n){this.addChild(n)}
      addClick(){}
      addMouseMoveEvent(){}
      onViewOut(){}
      addStageClick(){}
      stageClick(){}
    }
    class fO extends Laya.Sprite {
      constructor(skin){super();this.fill=skin==='chat_super_bg'?'#211d1c':'#413e29'}
      size(w,h){super.size(w,h);this.graphics.drawRect(0,0,w,h,this.fill);return this}
    }
    const api = {gO,fO,y$t:t=>class extends t {Dispose(){}},AM:{SIMSUN:'SimSun'},mNt:{GetRes:id=>id,GetAtlasUrl:()=>''},
      G$t:{GetFastPhrases:()=>['这波不亏','不好意思，刚才卡了','放开我的队友，冲我来','你随便杀，闪不了算我输','见证奇迹的时刻到了','注意铁索连环状态','注意控距离','注意我头上的延时锦囊','请收下我的膝盖'].map(text=>({text,IsPowerSlogan:()=>false}))},
      LV:{SELECT_FACE_ITEM:'select'},mQt:class extends gO{}};
    const {View,Chat}=new Function(...Object.keys(api),classes.join('\n')+';return {View:DQt,Chat:class extends gO{'+native.join('')+'}}')(...Object.values(api));
    const chat=window.chat=new Chat(), view=window.view=new View();
    Laya.stage.addChild(chat);
    chat.fastViewUI=chat.addChild(view);
    chat.chatInput=chat.addChild(new gO());
    chat.chatInput.mouseEnabled=true;chat.chatInput.text='草稿';
    chat.currentShowChanel=3;
    window.sends=[];window.messages=[];
    chat.sendHandler=()=>sends.push(chat.chatInput.text);
    const runtime=window.runtime=Shortcuts.createChatShortcuts({window,game:{getScene:()=>({chatViewUI:chat})},notify:t=>messages.push(t),reportError:e=>{throw e}});
    runtime.tick(chat);runtime.tick(chat);
  },{classes,native});
  await page.waitForTimeout(200);
  const shot = name=>page.screenshot({path:out+'/'+name+'.png'});
  await shot('game');
  await page.touchscreen.tap(278,30);
  assert.deepEqual(await page.evaluate(()=>{chat.faceListUI.event('select','40');return [view.visible,chat.chatInput.text,sends.length]}),[false,'草稿#40',0]);
  await page.evaluate(()=>{chat.faceListUI.visible=false;view.visible=true;view.UpdateUIInGameData()});
  await page.mouse.click(83,30);
  await page.mouse.move(385,390);
  await page.waitForTimeout(180);
  await shot('phrases');
  await page.mouse.click(80,74);
  assert.match(await page.evaluate(()=>messages[0]),/草稿/);
  await page.evaluate(()=>{chat.chatInput.text=''});
  await page.mouse.click(80,74);
  assert.deepEqual(await page.evaluate(()=>sends),['接着奏乐，接着舞！']);
  await page.evaluate(()=>{view.visible=true;view.UpdateUIInGameData()});
  await page.keyboard.press('Tab');await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>view.panel.visible),false);
  await page.keyboard.press('Shift+Tab');
  await page.waitForTimeout(100);
  assert.ok(await page.evaluate(()=>view.getChildAt(view.numChildren-1).vScrollBar.value>0));
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(()=>sends),['接着奏乐，接着舞！','昏君，昏君啊']);
  await page.evaluate(()=>{view.visible=true;view.UpdateUIInGameData()});
  await page.mouse.click(80,30);
  assert.equal(await page.evaluate(()=>view.panel.visible),false);
  await page.mouse.click(80,30);
  assert.equal(await page.evaluate(()=>view.panel.visible),true);
  assert.deepEqual(await page.evaluate(()=>{runtime.reset();return [view.panel.y,view.panel.height,view.panel.numChildren,view.numChildren]}),[5,187,9,2]);
  assert.deepEqual(errors,[]);
  console.log('Native shortcuts, keyboard, draft, #40 and cleanup passed');
} finally {await browser.close()}
