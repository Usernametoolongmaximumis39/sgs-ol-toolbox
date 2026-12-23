import assert from 'node:assert/strict';
import { resolve, join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { nativeWallpaperFixture } from './native-wallpaper-fixture.mjs';

const { nativeClass, nativeMethod } = await nativeWallpaperFixture(process.env.SGS_COMPACT_SOURCE || '.tmp/tree-current.js');
const out = resolve('test-results/compact-wardrobe');
await mkdir(out, { recursive: true });
const source = await build({ stdin: { contents: `
  export { createNativeWallpaper } from './src/plugins/backgrounds/native-wallpaper.js';
  export { installNativeBubbles } from './src/plugins/social/bubbles-native.js';
  export { activate as extras } from './src/plugins/card-styles-extra/index.js';
  export { CardStyleRegistry } from './src/core/card-styles.js';
  export { createOfficialCardGallery } from './src/core/official-card-gallery.js';
  export { ResourceScope } from './src/core/resources.js';
`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', globalName: 'Check' });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 550 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const assets=process.env.SGS_GOLDEN_ASSETS || '.tmp/pr11-c1dfe09-1217/fixture';
  const requests=[];
  await page.route('**/*',route=>{
    const url=route.request().url();
    if(url==='https://wardrobe.fixture/') return route.fulfill({contentType:'text/html',body:'<body style="margin:0">'});
    const name=url.split('/').pop();
    requests.push(name);
    if(!['regular.webp','extended.webp','back.webp'].includes(name))return route.abort();
    return route.fulfill({path:resolve(assets,name),contentType:'image/webp',headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await page.goto('https://wardrobe.fixture/');
  for (const file of ['laya.core.min.js', 'laya.ui.min.js']) await page.addScriptTag({ path: join(tmpdir(), 'sgsres/game', file) });
  await page.addScriptTag({ content: source.outputFiles[0].text });
  await page.addScriptTag({ content: `
    Laya.init(390,550);
    Laya.stage.bgColor='#263338';
    class Ld extends Laya.Sprite {
      addDrawChild(node){return this.addChild(node)}
      addClick(){this.mouseEnabled=true}
      addMouseMoveEvent(){}
    }
    class Button extends Ld {
      constructor(){super();this.enabled=true;this.addClick()}
      init(){this.txt=this.addChild(new Laya.Text);Object.assign(this.txt,{color:'#e9d8ab',fontSize:13,align:'center',valign:'middle'})}
      set label(text){this.txt.text=text}
      set selected(v){this.chosen=v;this.layoutStaticTexX()}
      get selected(){return this.chosen}
      ShowLock(){} AfterInitUiByGroup(){} layoutSubLabelX(){}
      layoutStaticTexX(){this.graphics.clear();this.graphics.drawRect(0,0,this.width,this.height,this.chosen?'#864928':'#3d342e','#948265',1);this.txt.size(this.width,this.height)}
    }
    const Ji={GetInstanceByClassName:()=>new Button},NFt={wallPaperBtn1:'主题背景',wallPaperBtn2:'静态皮肤',wallPaperBtn3:'动态皮肤',
      POWERPICK_REWARD_TYPE1:'牌局背景',AVATAR_SHOW_WINDOW_17:'泡泡',AVATAR_SHOW_WINDOW_10:'卡牌'};
    const wg=window.rj=window.bN={I:()=>({LiveBgConfs:[1],AllCardVoList:[1],GetBarDataById:()=>({IsOpen:true})})},Evt={},$si={I:()=>({})};
    ${nativeClass('xO')}
    ${nativeClass('mai')}
    const counters=window.counters={equip:0,selection:{}};
    class Compact extends Ld {
      constructor(size){super();this.compactSize=size;this.size(size.width,size.height)}
      Reset(){}
      equipCard(){counters.equip++}
      equipBubble(){counters.equip++}
      item(panel,label){const b=new Button;b.init();b.size(68,70);b.label=label;b.layoutStaticTexX();panel.addChild(b);return b}
    }
    class Lai extends Compact {
      constructor(size){super(size);this.createCompactUI();const b=this.item(this.panelCells,'泡泡甲');this.itemArr=[b];
        b.Data={bubbleId:23,baseInfo:{ID:501}};b.uiReady=true;b.compact=true;
        b.lockContainer=b.addChild(new Ld);b.timeContainer=b.addChild(new Ld);b.timeContainer.pos(0,60);
        b.timeTxt=b.timeContainer.addChild(new Laya.Text);
        Object.assign(b.timeTxt,{width:68,fontSize:11,color:'#f7daa4',align:'center'});
        Object.defineProperties(b,{Owned:{get:()=>!!b.Data.goods},Expired:{get:()=>!!b.Data.goods?.expired},
          BubbleId:{get:()=>23},RemainSecond:{get:()=>30}});
        b.info=b.Data;b.updateTimeText=({${nativeMethod('Rai','updateTimeText')}}).updateTimeText;
        b.updateView=()=>{b.updateTimeText();Laya.timer.loop(1000,b,b.updateTimeText)};
        b.cardTextures=[{get height(){return b.height},set height(h){b.height=h;b.layoutStaticTexX()}}];
        b.SetInfo=()=>{b.cardTextures[0].height=61;b.updateView()};this.renderItems();
        b.onSelfClick=()=>counters.equip++;b.on('click',b,b.onSelfClick)}
      isExpired(goods){return !!goods.expired}
      renderItems(){this.itemArr[0].SetInfo()} recycleItem(){} select(){}
      ${nativeMethod('Lai','getPreviewGoodsId')}
      ${nativeMethod('Lai','createCompactUI')}
    }
    const qFt={TimeCountDownDesc:()=> '30秒'},lv=Ld,WFt={GetAtlasUrl:()=>''};
    class yai {}
    ${nativeClass('Uis')}
    class CardCell extends Uis {
      get Data(){return this.vo}
      ${nativeMethod('mLs','reset')}
      ${nativeMethod('mLs','updateRenderer')}
    }
    class Aai extends Compact {
      constructor({compactSize}){super(compactSize);this.tabList=this.addChild(new mai([{label:'卡面',value:2},{label:'卡背',value:1}],311));
        this.panel=this.addChild(new Ld);this.panel.pos(5,31);this.panel.drawRenderers=()=>{};
        const panel=this.panel;
        this.emptyTxt={};panel.CurDrawRenderers=[];panel.vScrollBar={};
        Object.defineProperty(panel,'ItemRendererFunction',{set(handler){this.itemRendererFunction=handler}});
        Object.defineProperty(panel,'DataProvider',{set:rows=>{
          panel.dataProvider=rows;
          for(const item of panel.CurDrawRenderers)item.showSprite.visible=false;
          panel.pool??=[];
          panel.CurDrawRenderers=rows.map((row,i)=>{
            let r=panel.pool[i];
            if(!r){
              const b=this.item(panel,'');b.pos(i%4*75,Math.floor(i/4)*142);b.size(68,132);b.layoutStaticTexX();
              const img=b.addChild(new Laya.Image);img.size(68,95);
              const text=y=>{const t=b.addChild(new Laya.Text);Object.assign(t,{width:68,fontSize:11,color:'#f7daa4',align:'center',y});return t};
              const cardui=b.addChild(new Ld);
              Object.assign(cardui,{theCard:{IsEmpty:false,ResName:'Sha'},isNewCardUI:true,
                bmpFace:{get texture(){return img.source},set texture(v){img.source=v}},
                SetCardFace(){},getCardFaceBaseTexture(){},updateNewCardFace(){}});
              r=panel.pool[i]=Object.assign(new CardCell(),{showSprite:b,cardui,lockSprite:{visible:true},nameTxt:text(98),timeTxt:text(115),
                it(v){b.selected=v;b.graphics.drawRect(1,1,66,130,null,v?'#ffcf6a':'#948265',v?2:1)},updateUI(){if(typeof this.Data.Id!=='number')throw Error('foreign game ID');
                  this.cardui.bmpFace.texture=null;this.nameTxt.text=this.Data.Title;
                  this.lockSprite.visible=!this.Data.IsUnlock||this.Data.IsOverTime;
                  this.timeTxt.visible=true;this.timeTxt.text=this.Data.IsOverTime?'已过期':this.Data.IsUnlock?'24天后到期':''},
                resetUI(){},showClickHandler:()=>counters.equip++});
              b.on('click',r,r.showClickHandler);
            }
            r.showSprite.visible=true;
            r.ResetRendererData();r.RendererIndex=i;
            r.ItemRendererFunction=panel.itemRendererFunction;
            r.RendererData=row;return r;
          });
          panel.drawRenderers();
        }});
        this.tabList.on('TAP_CLICKED',this,t=>{this.selectedTabVal=t;this.curCardVoArr=[
          {Type:t,Id:42,Title:'未拥有'},{Type:t,Id:43,Title:'可装备',IsUnlock:true},{Type:t,Id:44,Title:'已过期',IsUnlock:true,IsOverTime:true}];this.updateUi()})}
      ${nativeMethod('Aai','updateUi')}
      Init(){this.tabList.SelectTab(0)}
      ${nativeMethod('Aai','updateSelectState')}
    }
    class cO extends Ld {
      static PAGE_BACKGROUND=0;static PAGE_BUBBLE=1;static PAGE_CARD=2;static TAB_HEIGHT=25;
      static BACKGROUND_THEME=0;static BACKGROUND_SKIN=1;static BACKGROUND_LIVE=2;
      ${['createTabBtns','createTabGroup','createMainTabs','RefreList','setBackgroundVisible','onResetTabPos','onTabClick'].map(n=>nativeMethod('cO',n)).join('\n')}
      SettingAllModePaper(){}
      initList(){this.setBackgroundVisible(true);this.bg.height=380;this.onResetTabPos()}
    }
    const toolbar=Laya.stage.addChild(new Ld);toolbar.onClickSkin=toolbar.stageclickHandler=()=>{};
    const menu=window.menu=toolbar.wallPaperUI=toolbar.addChild(new cO);
    Object.assign(menu,{width:311,panelHeight:420,bg:new Ld,isOpenWallSkin:true,wallPaperItems:[],allmodeSelectBox:{},modeSelectTxt:{}});
    menu.pos(38,15);menu.addChild(menu.bg);menu.bg.graphics.drawRect(0,0,311,450,'#302d29');
    menu.createTabBtns();menu.createMainTabs();menu.RefreList();
  ` });
  await page.evaluate(() => {
    const scope = window.scope = new Check.ResourceScope(), game = { getClass() {} };
    const ctx = { window, document, scope, game, notify: m => { throw Error(m); },
      ui: { icon: () => document.createElement('span'), mountStyles() {}, nativeTheme: { watch(fn) {
        fn({ bg:'#26211c',text:'#efdfbc',raised:'#41392e',surface:'#302923',border:'#af985f',borderSoft:'#776648',accent:'#f6ce81',muted:'#c2b596' });
      } } }, backgrounds: { subscribe() {}, listHistory: async () => [] } };
    Check.createNativeWallpaper(ctx, {});
    const state={ ready:true,record:{} };
    Check.installNativeBubbles(ctx,()=>state,()=>true,choice=>{state.record.choice=choice;counters.bubble=choice?.bubbleId??null});
    const styles=[];
    Check.extras({cardStyles:{register:style=>styles.push(style)}});
    const registry=Object.create(Check.CardStyleRegistry.prototype);
    Object.assign(registry,{win:window,game,doc:document,pictures:new Map(),atlases:new Map(),
      insertions:new Map(),factories:new Map(),bindings:new Map(),bookFaces:new WeakSet()});
    window.scanPreviews=()=>{
      const cards=menu.cardView.panel.CurDrawRenderers.map(r=>r.cardui);
      const found=registry.discover();
      return {captured:cards.filter(ui=>found.has(ui)).length,distinct:new Set(cards.slice(3).map(ui=>ui.bmpFace.texture)).size};
    };
    scope.add(()=>{for(const s of registry.insertions.values())s.dispose()});
    window.gallery=Check.createOfficialCardGallery({win:window,scope,game,cardStyles:{
      list:()=>styles,listLocalBacks:()=>[],preview:(style,back)=>registry.preview(style,back),
      selection:counters.selection,selectSide:(k,v)=>counters.selection[k]=v}});
    window.styles=styles;
  });
  const click = async (x,y) => {
    await page.mouse.click(38+x,15+y);
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  };
  const pane = page.locator('.pane');
  await click(263,16);
  await pane.waitFor();
  assert.ok((await pane.boundingBox()).y >= 44);
  await page.screenshot({path:join(out,'background.png')});
  await click(40,16);
  await pane.waitFor({state:'hidden',timeout:1500});
  await click(263,16);
  await click(155,458);
  assert.equal(await pane.isVisible(),false);
  assert.equal(await page.evaluate(()=>menu.bubbleView.panelCells.y),5);
  await page.waitForTimeout(1100);
  assert.deepEqual(await page.evaluate(()=>{
    const b=menu.bubbleView.itemArr[0];return [b.lockContainer.visible,b.timeContainer.visible,b.timeTxt.text,b.height];
  }),[false,true,'本地使用',76]);
  await page.screenshot({path:join(out,'bubble.png')});
  await click(32,35);
  assert.equal(await page.evaluate(()=>counters.bubble),23);
  await click(32,35);
  assert.equal(await page.evaluate(()=>counters.bubble),null);
  await page.evaluate(()=>menu.bubbleView.itemArr[0].Data.goods={expired:true});
  await click(32,35);
  assert.equal(await page.evaluate(()=>counters.bubble),23);
  assert.equal(await page.evaluate(()=>counters.equip),0);
  await page.evaluate(()=>menu.bubbleView.itemArr[0].Data.goods.expired=false);
  await click(32,35);
  assert.equal(await page.evaluate(()=>counters.bubble),null);
  assert.equal(await page.evaluate(()=>counters.equip),1);
  assert.equal(await page.evaluate(()=>menu.bubbleView.itemArr[0].timeTxt.text),'30秒后过期');
  await click(250,458);
  const ids=()=>page.evaluate(()=>menu.cardView.panel.dataProvider.map(x=>x.Id));
  assert.deepEqual(await ids(),[42,43,44,...await page.evaluate(()=>styles.map(x=>x.id))]);
  const loaded=async()=>page.waitForFunction(()=>menu.cardView.panel.CurDrawRenderers.slice(3).every(r=>r.timeTxt.text==='本地使用'),null,{timeout:4000});
  const checkUsage=async()=>assert.deepEqual(await page.evaluate(()=>menu.cardView.panel.CurDrawRenderers.slice(0,3)
    .map(r=>[!!r.lockSprite.visible,r.timeTxt.text])),[[false,'本地使用'],[false,'24天后到期'],[false,'本地使用']]);
  await loaded();
  await checkUsage();
  await click(180,210);
  assert.equal(await page.evaluate(()=>counters.selection.face),'card-styles-extra.dafeiyu');
  assert.deepEqual(await page.evaluate(()=>scanPreviews()),{captured:0,distinct:6});
  await page.screenshot({path:join(out,'card.png')});
  await page.evaluate(()=>{
    const panel=menu.cardView.panel, saved=panel.CurDrawRenderers;
    panel.CurDrawRenderers=[];
    panel.drawRenderers();
    if (!saved[0].lockSprite.visible) throw Error("Native lock not restored on recycle");
    panel.CurDrawRenderers=saved;
    panel.drawRenderers();
  });
  await checkUsage();
  await click(32,64);
  await click(110,16);
  await click(32,64);
  assert.deepEqual(await page.evaluate(()=>counters.selection),{face:'local-official-card-face.42',back:'local-official-card-back.42'});
  assert.equal(await page.evaluate(()=>counters.equip),1);
  await click(32,64);
  assert.equal(await page.evaluate(()=>counters.selection.back),'');
  assert.deepEqual(await ids(),[42,43,44,...await page.evaluate(()=>styles.filter(x=>!x.atlas||x.atlas.backImage||x.atlas.backAsset).map(x=>x.id))]);
  await click(250,64);
  await loaded();
  await checkUsage();
  assert.deepEqual(requests.sort(),['back.webp','extended.webp','regular.webp']);
  assert.deepEqual(await page.evaluate(()=>scanPreviews()),{captured:0,distinct:3});
  await page.screenshot({path:join(out,'back.png')});
  assert.equal(await page.evaluate(()=>counters.selection.back),'card-styles-extra.gold');
  await click(40,16);
  await click(32,210);
  assert.equal(await page.evaluate(()=>counters.selection.face),'card-styles-extra.miao');
  await click(180,64);
  assert.equal(await page.evaluate(()=>counters.selection.face),'local-official-card-face.44');
  assert.equal(await page.evaluate(()=>counters.equip),1);
  await click(105,64);
  assert.deepEqual(await page.evaluate(()=>counters.selection),{face:'',back:'card-styles-extra.gold'});
  assert.equal(await page.evaluate(()=>counters.equip),2);
  await page.evaluate(()=>{window.installed=styles.splice(0);gallery.refresh()});
  assert.deepEqual(await ids(),[42,43,44]);
  await page.evaluate(()=>{styles.push(...installed);gallery.refresh()});
  assert.equal((await ids()).length,9);
  await click(50,458);
  assert.deepEqual(await ids(),[42,43,44]);
  await pane.waitFor({timeout:1500});
  await click(110,16);
  assert.equal(await page.evaluate(()=>menu.tabGroup.SelectedValue),1);
  await click(263,16);
  await click(155,458);
  await click(32,35);
  await page.evaluate(()=>{const b=menu.bubbleView.itemArr[0];delete b.Data.goods;menu.bubbleView.renderItems()});
  assert.equal(await page.evaluate(()=>menu.bubbleView.itemArr[0].timeTxt.text),'本地使用');
  assert.deepEqual(await page.evaluate(()=>scope.dispose().map(e=>e.message)),[]);
  assert.equal(await page.evaluate(()=>menu.bubbleView.panelCells.y),5);
  assert.deepEqual(await page.evaluate(()=>{
    const b=menu.bubbleView.itemArr[0];return [b.lockContainer.visible,b.timeContainer.visible,b.height];
  }),[true,false,61]);
  await click(32,35);
  assert.equal(await page.evaluate(()=>counters.equip),4);
  assert.deepEqual(errors,[]);
  console.log('Compact wardrobe replay passed');
} finally { await browser.close(); }
