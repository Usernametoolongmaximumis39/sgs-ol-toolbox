import { chromium } from 'playwright';
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const output = 'test-results/daily-exchange'; await mkdir(output, { recursive:true });
const bundle = await build({ stdin:{contents:`export {createExchangeController} from './src/plugins/daily-rewards/exchange.js'; export {createExchangeUI} from './src/plugins/daily-rewards/exchange-ui.js'; export {ResourceScope} from './src/core/resources.js';`,resolveDir:process.cwd()},bundle:true,write:false,format:'iife',globalName:'ExchangeCheck' });
const browser = await chromium.launch({channel:'chrome',headless:true});
try {
 const page=await browser.newPage({viewport:{width:900,height:620},hasTouch:true});
 await page.setContent('<body style="margin:0;background:#20272b"></body>');
 await page.addScriptTag({path:process.env.SGS_LAYA_CORE||path.join(os.homedir(),'AppData/Local/Temp/sgsres/game/laya.core.min.js')});
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.evaluate(()=>{
  Laya.init(900,620); Laya.stage.bgColor='#20272b';
  const scope=new ExchangeCheck.ResourceScope(), store=new Map(), sent=[];
  let clock=0; const rows=[{id:1001,name:'祈福灯',price:2500,bought:0,limit:7,period:1,owned:false,unlocked:true},{id:1002,name:'武将体验',price:500,bought:0,limit:1,period:1,owned:false,unlocked:true}];
  const snapshot={ready:true,currency:9030201,balance:6000,rows};
  const adapter={account:()=> '41',day:()=> '2026-11-17',snapshot:()=>snapshot,invalidate(){},buy(r, beforeSend){beforeSend(); sent.push(r);}};
  const controller=ExchangeCheck.createExchangeController({adapter,settings:{get:(k,d)=>store.get(k)||d,set:(k,v)=>store.set(k,v)},now:()=>clock});
  const windowLayer = Laya.stage.addChild(new Laya.Sprite());
  const shopWindow = windowLayer.addChild(new Laya.Sprite());
  const shop=new Laya.Sprite(); shop.pos(100,90); shop.size(700,420); shop.graphics.drawRect(0,0,700,420,'#252420','#6d5e40',1); shop.itemList=[]; shop.ddzShopList=rows; shop.updateList=()=>{}; shopWindow.addChild(shop);
  for(let i=0;i<rows.length;i++) {
   const row=rows[i], item=new Laya.Sprite(); item.pos(35+i*330,80); item.size(300,220); item.graphics.drawRect(0,0,300,220,'#34312a','#6e6043',1);
   item.limitInfo={ItemID:row.id,MaxBuyType:1,MaxBuyCount:row.limit}; item.goodsinfo={name:row.name};
   const text=new Laya.Text(); text.text=`${row.name}\n\n${row.price} 地主豆\n每日限购 ${row.limit} 次`;text.fontSize=20;text.leading=10;text.color='#e4d5a0';text.pos(24,54);item.addChild(text);shop.addChild(item);shop.itemList.push(item);
  }
  const silverRows = [
    {id:9020201,name:'欢乐豆(500)',price:1000,limit:3,period:1},
    {id:952701,name:'三国秀锦囊',price:600,limit:5,period:2},
    {id:12131401,name:'菜篮子',price:50,limit:100,period:2},
    {id:2515701,name:'将魂',price:400,limit:10,period:2},
  ].map(row=>({...row,bought:0,owned:false,unlocked:true}));
  const money = {...adapter, currency:100011, snapshot:()=>({ready:true,currency:100011,balance:2500,rows:silverRows})};
  const auto = ExchangeCheck.createExchangeController({adapter:money,settings:{get:(k,d)=>store.get(k)||d,set:(k,v)=>store.set(k,v)},now:()=>clock});
  const silverView = shopWindow.addChild(new Laya.Sprite());
  silverView.name='ShopYLPropNormalView'; silverView.itemUIs=[]; silverView.visible=false;
  silverView.pos(26,60); silverView.size(848,491);
  silverView.graphics.drawRect(0,0,848,491,'#252420','#6d5e40',1);
  for(const [i,row] of [...silverRows,{id:200601,name:'飞鸽',price:10}].entries()){
    const item = {x:74+i%3*229,y:40+102*Math.floor(i/3), width:214,height:95, PriceType:1,
      ItemData:{item_id:row.id,goodsinfo:{ID:row.id,tongqian:row.price,name:row.name}}};
    silverView.itemUIs.push(item);
    const card=silverView.addChild(new Laya.Sprite()); card.pos(item.x,item.y);
    card.graphics.drawRect(0,0,214,95,'#34312a','#6e6043',1);
    card.graphics.drawRect(11,18,56,56,'#28251e','#88734a',1);
    const title=card.addChild(new Laya.Text());
    title.text=row.name+'\n'+row.price+' 银两'+(row.limit?'\n每'+(row.period===1?'日':'周')+'限购 0/'+row.limit:'');
    title.pos(73,15);title.width=140;title.align='center';title.color='#e4d5a0';title.fontSize=14;title.leading=7;
  }
  const guildView=shopWindow.addChild(new Laya.Sprite());
  guildView.name='GuildShopLingPaiView'; guildView.visible=false; guildView.pos(100,100);
  guildView.itemList=[]; guildView.updateLingPaiInfo=()=>{}; guildView.updateListCtn=()=>{};
  const offers=[
    [111001,'公会易名令',0,8888],[111031,'公会易名令',2000],[112801,'商店重置令',1000],
    [113001,'公会银两令',300,1500],[113101,'公会经验令',500,2500],[200401,'公会招募令',0,500],
    [200801,'公会招募令',100],[440101,'公会旗玉令',0,1000],[960101,'公会职位令',0,1000],
    [1414301,'公会旗玉令',200],[1414001,'公会职位令',200],[1414201,'商店重置令',0,10000],
  ];
  guildView.guildShopList=offers.map(([ID,name,gouyu,yuanbao=0])=>({item_id:ID,goodsinfo:{ID,name,gouyu,yuanbao}}));
  const tokenRows=offers.filter(r=>r[2]).map(([id,name,price,gold])=>({id,name,price,bought:0,owned:false,unlocked:true,period:gold?3:1,limit:gold?31:1}));
  const tokens={...adapter,currency:100019,snapshot:()=>({ready:true,officer:true,currency:100019,balance:2100,rows:tokenRows})};
  const guildAuto=ExchangeCheck.createExchangeController({adapter:tokens,settings:{get:(k,d)=>store.get(k)||d,set:(k,v)=>store.set(k,v)},now:()=>clock});
  for(let i=0;i<9;i++){
    const item={x:18+i%3*225,y:15+Math.floor(i/3)*108,width:214,height:95};
    guildView.itemList.push(item);
    guildView.graphics.drawRect(item.x,item.y,214,95,'#34312a','#6e6043',1);
    guildView.graphics.drawRect(item.x+6,item.y+9,65,63,'#221f1a','#927851',1);
    item.label=guildView.addChild(new Laya.Text());
    Object.assign(item.label,{width:141,align:'center',fontSize:13,color:'#e4d5a0',leading:8});
    item.label.pos(item.x+73,item.y+13);
  }
  function turn(page){
    guildView.itemList.forEach((item,i)=>{
      item.itemData=guildView.guildShopList[page*9+i]||null;
      if(item.itemData) item.goodsinfo=item.itemData.goodsinfo;
      const g=item.goodsinfo;
      item.label.text=item.itemData?g.name+'\n'+(g.gouyu?g.gouyu+' 令牌':g.yuanbao+' 元宝')+'\n\n点击兑换':'';
    });
  }
  turn(0);
  window.guildFixture={guildView,guildAuto,turn};
  const ctx={document,window,scope},ui=ExchangeCheck.createExchangeUI(ctx,controller,adapter,{controller:auto,adapter:money},{controller:guildAuto,adapter:tokens});ui.refresh();
  window.silverFixture={auto,silverView,advance:ms=>{clock+=ms;auto.tick();ui.refresh();}};
  const mask = new Laya.Sprite();
  mask.graphics.drawRect(0, 0, 900, 620, '#000000');
  mask.alpha = .35;
  const purchase = new Laya.Sprite();
  purchase.name = 'GuildShopExchangeWindow';
  purchase.pos(230, 115);
  purchase.graphics.drawRect(0, 0, 370, 340, '#332d23', '#b59b63', 2);
  const title = purchase.addChild(new Laya.Text());
  title.text = '兑换道具';
  title.fontSize = 24;
  title.color = '#f1d797';
  title.pos(135, 24);
  window.exchangeFixture={controller,ui,scope,snapshot,sent,shop,windowLayer,mask,purchase,advance:ms=>{clock+=ms;controller.tick();ui.refresh();}};
 });
 await page.waitForTimeout(150); await page.evaluate(()=>exchangeFixture.ui.refresh());
 const button=page.getByRole('checkbox',{name:'祈福灯自动兑换'});
 await button.click(); assert.equal(await button.getAttribute('aria-checked'),'true'); assert.match(await button.textContent(),/5秒/);
 await page.screenshot({path:`${output}/countdown.png`});
 await button.press('Space'); assert.equal(await button.getAttribute('aria-checked'),'false');
 await page.evaluate(()=>exchangeFixture.advance(6000)); assert.equal(await page.evaluate(()=>exchangeFixture.sent.length),0);
 await button.click(); await page.evaluate(()=>exchangeFixture.advance(5000));
 assert.equal(await page.evaluate(()=>exchangeFixture.sent[0].count),2);
 await page.evaluate(()=>{const f=exchangeFixture;f.snapshot.rows[0].bought=2;f.snapshot.balance=1000;f.controller.reply(1001,0);f.ui.refresh();});
 await page.screenshot({path:`${output}/selected-waiting.png`});
 const buttons = page.locator('[data-shop-auto-exchange] button');
 const firstButtonBounds = await button.boundingBox();
 const clickTarget = { x: firstButtonBounds.x + firstButtonBounds.width / 2, y: firstButtonBounds.y + firstButtonBounds.height / 2 };
 await page.evaluate(() => {
   const { windowLayer, mask, purchase } = exchangeFixture;
   windowLayer.addChild(mask);
   windowLayer.addChild(purchase);
   // Attempt an activation in the frame before the HTML controls are hidden.
   document.querySelector('[data-shop-auto-exchange] button').click();
 });
 await page.waitForFunction(() => [...document.querySelectorAll('[data-shop-auto-exchange] button')].every(button => button.hidden));
 assert.equal(await buttons.count(), 2);
 assert.equal(await buttons.nth(0).isVisible(), false);
 assert.equal(await buttons.nth(1).isVisible(), false);
 assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, clickTarget), 'CANVAS');
 await page.mouse.click(clickTarget.x, clickTarget.y);
 assert.equal(await page.evaluate(() => exchangeFixture.controller.selected(1001)), true);
 await page.screenshot({path:`${output}/purchase-modal.png`});
 await page.evaluate(() => { exchangeFixture.purchase.visible = false; exchangeFixture.mask.visible = false; });
 await button.waitFor({ state: 'visible' });
 await page.evaluate(() => { exchangeFixture.purchase.visible = true; exchangeFixture.mask.visible = true; exchangeFixture.ui.refresh(); });
 await buttons.nth(0).waitFor({ state: 'hidden' });
 await page.evaluate(() => { exchangeFixture.purchase.removeSelf(); exchangeFixture.mask.removeSelf(); });
 await button.waitFor({ state: 'visible' });
 assert.equal(await button.getAttribute('aria-checked'), 'true');
 await page.screenshot({path:`${output}/purchase-closed.png`});
 await page.evaluate(()=>exchangeFixture.advance(60000));assert.equal(await page.evaluate(()=>exchangeFixture.sent.length),1);
 await page.evaluate(async ()=>{exchangeFixture.shop.visible=false;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));}); assert.equal(await button.isVisible(),false);
 await page.evaluate(async ()=>{exchangeFixture.shop.visible=true;exchangeFixture.shop.alpha=.8;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));}); assert.equal(await button.isVisible(),false);
 await page.evaluate(()=>{exchangeFixture.shop.alpha=1;exchangeFixture.ui.refresh();});
 await page.evaluate(()=>{
   exchangeFixture.shop.visible=false; silverFixture.silverView.visible=true; exchangeFixture.ui.refresh(true);
 });
 const happy=page.getByRole('switch',{name:'欢乐豆(500)自动兑换'}), bag=page.getByRole('switch',{name:'三国秀锦囊自动兑换'});
 assert.equal(await page.getByRole('switch').count(),4);
 assert.match(await happy.getAttribute('title'),/每日限购 3 份，每份消耗 1000 银两/);
 assert.match(await bag.getAttribute('title'),/每周限购 5 份，每份消耗 600 银两/);
 await happy.click(); assert.match(await happy.textContent(), /5秒/);
 await page.screenshot({path:output+'/silver.png'});
 await happy.press('Space'); await page.evaluate(()=>silverFixture.advance(5000));
 assert.equal(await page.evaluate(()=>exchangeFixture.sent.length),1);
 await bag.press('Enter'); await page.evaluate(()=>silverFixture.advance(5000));
 assert.equal(await page.evaluate(()=>exchangeFixture.sent[1].count),4);
 await page.evaluate(()=>{
   const {windowLayer,purchase}=exchangeFixture; purchase.name='NormalShopBuyWindow'; windowLayer.addChild(purchase);
 });
 await bag.waitFor({state:'hidden'});
 await page.evaluate(()=>exchangeFixture.purchase.removeSelf());
 await bag.waitFor({state:'visible'});
 assert.equal(await bag.getAttribute('aria-checked'),'true');
 assert.equal(await page.evaluate(()=>{
   const item=silverFixture.silverView.itemUIs[0], old=item.ItemData;
   item.ItemData=silverFixture.silverView.itemUIs[3].ItemData;
   document.querySelector('[data-silver]').click();
   item.ItemData=old;
   return silverFixture.auto.selected(2515701);
 }),false);
 for(const offset of [-2,-1,0,2]){
   await page.evaluate(value=>document.body.style.setProperty('--sgs-font-offset',value+'px'),offset);
   assert.ok(await page.locator('[data-silver]').evaluateAll(nodes=>nodes.every(node=>node.scrollWidth<=node.clientWidth&&node.scrollHeight<=node.clientHeight)));
 }
 await page.evaluate(()=>{silverFixture.silverView.visible=false;guildFixture.guildView.visible=true;exchangeFixture.ui.refresh(true);});
 const tokenButtons=page.locator('[data-guild-token]');
 const tokenIds=()=>tokenButtons.evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.itemId)));
 assert.deepEqual(await tokenIds(),[111031,112801,113001,113101,200801]);
 const rename=page.getByRole('switch',{name:'公会易名令自动兑换'});
 assert.match(await rename.getAttribute('title'),/2000 公会令牌，不使用元宝/);
 await rename.tap(); assert.match(await rename.textContent(),/5秒/);
 await page.screenshot({path:output+'/guild-tokens.png'});
 await rename.press('Space'); assert.equal(await rename.getAttribute('aria-checked'),'false');
 await page.evaluate(()=>{const f=exchangeFixture; f.purchase.name='GuildShopExchangeWindow'; f.windowLayer.addChild(f.purchase);});
 await rename.waitFor({state:'hidden'});
 await page.evaluate(()=>exchangeFixture.purchase.removeSelf());
 await rename.waitFor({state:'visible'});
 assert.ok(await tokenButtons.evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth&&n.scrollHeight<=n.clientHeight)));
 await page.evaluate(()=>{
   const old=document.querySelector('[data-guild-token]');
   guildFixture.turn(1); old.click(); exchangeFixture.ui.refresh();
 });
 assert.equal(await page.evaluate(()=>guildFixture.guildAuto.selected(1414001)),false);
 assert.deepEqual((await tokenIds()).sort(),[1414001,1414301]);
 await page.screenshot({path:output+'/guild-page2.png'});
 await page.evaluate(()=>{exchangeFixture.shop.visible=true;exchangeFixture.ui.refresh();exchangeFixture.scope.dispose();}); assert.equal(await page.locator('[data-shop-auto-exchange]').count(),0);
 await writeFile(`${output}/report.json`,JSON.stringify({passed:true,checks:['Laya item positioning','purchase modal hides controls and receives input','controls and selection restored on close','5 second countdown','keyboard cancel','6000 buys two','insufficient balance waits','hidden window cleanup','scope cleanup','silver day/week limits','silver keyboard cancel','silver affordable quantity','normal purchase modal','recycled silver items','silver controls fit','guild tokens only on both pages','guild touch and keyboard','guild modal','guild recycled and empty items']},null,2));
 console.log('Exchange Laya/browser checks passed.');
} finally {await browser.close();}


