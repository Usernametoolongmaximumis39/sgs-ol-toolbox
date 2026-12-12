import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const out='test-results/player-info/settings';await mkdir(out,{recursive:true});
const bundle=await build({stdin:{contents:`export {renderPlayerSettings,createPlayerSettings} from './src/plugins/player-info/settings.js';
  export {createTrialCardShield} from './src/plugins/player-info/general-pools/trial-cards.js';
  export {ResourceScope} from './src/core/resources.js'; export {mountPluginUI} from './src/ui/plugin-ui.js';`,resolveDir:process.cwd()},bundle:true,format:'iife',globalName:'Check',write:false});
const browser=await chromium.launch({channel:'chrome',headless:true});const report=[];
try{
const page=await browser.newPage({viewport:{width:900,height:640},hasTouch:true});
await page.setContent('<body><aside></aside></body>');await page.addScriptTag({content:bundle.outputFiles[0].text});
await page.evaluate(()=>{
  let saved={cards:true,lamps:true};
  const values=new Map();
  const ctx={document,scope:new Check.ResourceScope(),storage:{get:()=>saved,set:(_key,value)=>{saved=value;}},
    settings:{get:(key,fallback)=>values.get(key)??fallback,set:(key,value)=>values.set(key,value)}};
  ctx.ui=Check.mountPluginUI(ctx,()=>ctx);window.poolsEnabled=true;
  window.mountSettings=()=>{
    const options=Check.createPlayerSettings(ctx,()=>{});
    window.dispose=Check.renderPlayerSettings(ctx,document.querySelector('aside'),options,{searchCatalogue:()=>new Map()},
      {enabled:()=>poolsEnabled,set:enabled=>{window.poolsEnabled=enabled;}},Check.createTrialCardShield(ctx));
  };
  mountSettings();
});
for(const theme of ['light','dark'])for(const width of [248,280,420])for(const size of [10,11,12,14]){
await page.evaluate(({theme,width,size})=>{const a=document.querySelector('aside');a.style.cssText=`box-sizing:border-box;width:${width}px;padding:12px;height:220px;overflow:auto;font:${size}px/1.6 sans-serif;--sgs-text:${theme==='light'?'#393327':'#eee3cc'};--sgs-muted:${theme==='light'?'#776d59':'#b7aa8c'};--sgs-accent:#aa8547;--sgs-border:#776642;--sgs-raised:${theme==='light'?'#eee8da':'#302c24'};--sgs-surface:${theme==='light'?'#f8f5ec':'#25221c'};--sgs-bg:${theme==='light'?'#f8f5ec':'#201e1a'};color:var(--sgs-text);background:var(--sgs-bg)`;},{theme,width,size});
const geometry=await page.evaluate(()=>{const a=document.querySelector('aside'),r=document.querySelector('[data-player-settings]'),title=document.querySelectorAll('.pi-toggle-title')[1],b=title.querySelector('button'),label=title.querySelector('label'),br=b.getBoundingClientRect(),lr=label.getBoundingClientRect();return {overflow:a.scrollWidth>a.clientWidth,inside:r.getBoundingClientRect().right<=a.getBoundingClientRect().right,aligned:Math.abs(br.y+br.height/2-lr.y-lr.height/2)<2,hit:br.width>=24&&br.height>=24,defaults:[...document.querySelectorAll('[role=switch]')].every(i=>i.checked)};});assert.ok(Object.values(geometry).every((v,k)=>k===0?!v:v),JSON.stringify(geometry));report.push({theme,width,size,...geometry});
const cardsLayout = await page.evaluate(() => {
  const group = document.querySelector('.pi-toggle'), title = group.querySelector('label').getBoundingClientRect();
  const help = group.querySelector('button').getBoundingClientRect(), control = group.querySelector('input').getBoundingClientRect();
  return help.width >= 24 && help.height >= 24 && Math.abs(help.y + help.height/2 - title.y - title.height/2) < 2
    && title.right <= help.left && help.right <= control.left;
});
assert.ok(cardsLayout, JSON.stringify({theme,width,size}));
if(width===248&&size===14)await page.screenshot({path:`${out}/${theme}-narrow.png`});
}
const cardsHelp = page.getByRole('button',{name:'玩家资料卡说明'});
await cardsHelp.focus();
await page.getByRole('tooltip').waitFor({state:'visible'});
const helpText = await page.getByRole('tooltip').textContent();
assert.match(helpText, /工具箱举报服务.*用户码的摘要.*橙色或红色.*举报理由.*游戏黑名单/);
assert.match(helpText, /举报时可选.*加入游戏黑名单.*每次默认关闭.*解除好友关系.*黑名单和用户码/);
assert.match(helpText, /山河图.*扮演者.*擂台除外.*至少 2 个不同账号举报且累计扣分达标才标红/);
assert.match(helpText, /扮演者战法.*仅战法交智谱 AI 评分.*防御战法较多时多扣.*没带时少扣/);
assert.doesNotMatch(helpText, /心魔/);
assert.doesNotMatch(helpText, /3gs\.xyz|https?:/i);
await page.screenshot({path:`${out}/report-help.png`});
await page.keyboard.press('Escape');
await page.getByRole('tooltip').waitFor({state:'hidden'});
const tip=page.getByRole('button',{name:'将灯检查说明'});await tip.focus();await page.getByRole('tooltip').waitFor({state:'visible'});await page.keyboard.press('Escape');await page.getByRole('tooltip').waitFor({state:'hidden'});await tip.tap();await page.getByRole('tooltip').waitFor({state:'visible'});await page.screenshot({path:`${out}/help-open.png`});await page.mouse.move(800,600);await page.evaluate(()=>document.activeElement.blur());await tip.hover();await page.getByRole('tooltip').waitFor({state:'visible'});
await page.getByRole('switch',{name:'玩家资料卡'}).uncheck();await assert.equal(await page.getByRole('switch',{name:'检查将灯'}).isDisabled(),true);
const trustee=page.getByRole('switch',{name:'显示托管'});
assert.equal(await trustee.isChecked(),true);
await trustee.focus();await page.keyboard.press('Space');assert.equal(await trustee.isChecked(),false);
await page.evaluate(()=>{dispose();mountSettings();});assert.equal(await trustee.isChecked(),false);
await trustee.check();assert.equal(await trustee.isChecked(),true);
const pools=page.getByRole('switch',{name:'拓展将池'});await pools.uncheck();assert.equal(await page.evaluate(()=>poolsEnabled),false);await pools.check();assert.equal(await page.evaluate(()=>poolsEnabled),true);
const trialCards=page.getByRole('switch',{name:'自动禁用体验卡'});
assert.equal(await trialCards.isChecked(),true);
await trialCards.focus();await page.keyboard.press('Space');assert.equal(await trialCards.isChecked(),false);
await page.evaluate(()=>{dispose();mountSettings();});assert.equal(await trialCards.isChecked(),false);
await page.evaluate(()=>dispose());assert.equal(await page.locator('[data-player-settings]').count(),0);await writeFile(`${out}/report.json`,JSON.stringify({report,interaction:'keyboard, Escape, touch, hover, dependency, setting persistence, cleanup passed'},null,2));console.log('24 layout combinations and setting interactions passed');
}finally{await browser.close()}
