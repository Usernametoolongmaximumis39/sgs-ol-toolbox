import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { bundleCore } from './distribution-build.mjs';
import { validateRepositoryPlugins } from './plugin-validation.mjs';
const root = process.cwd();
const {packages} = await validateRepositoryPlugins({root});
const studio = packages.find(pkg=>pkg.manifest.id==='studio');
const scripts = new Map(await Promise.all(['full','lite'].map(async edition =>
  [edition,(await bundleCore({root,edition,packages})).code])));
const out = 'test-results/studio-frame';
mkdirSync(out,{recursive:true});
const browser = await chromium.launch({channel:'chrome',headless:true});
const game = 'https://web.sanguosha.com/220/h5_2/index_1100.php';
try {
  for (const first of ['full','lite']) {
    const page = await browser.newPage({viewport:{width:1200,height:820},serviceWorkers:'block'});
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror', e=>{errors.push(e.message);console.error(e.stack?.slice(0,500))});
    await page.route('**/*', r=>{
      if(r.request().url()===game)return r.fulfill({contentType:'text/html',body:'<!doctype html><body style="background:#252f33"></body>'});
      if(r.request().url()==='https://redeem.3gs.xyz/toolbox/access')return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{nonce:r.request().postDataJSON().nonce,allowed:true}});
      return r.abort();
    });
    async function boot(edition) {
      await page.goto(game);
      await page.evaluate(()=>{
        window.Laya={stage:{_children:[{SceneName:'HallScene'}]}};
        window.UserData={self:{ClientId:123,NickName:'测试'}};
        window.api=()=>window[Symbol.for('sgs.ol.toolbox.core')];
        localStorage.setItem('sgstoolbox:marketAutoUpdate','false');
        localStorage.setItem('sgstoolbox:githubDirectNodes','false');
        window.GM_getValue=k=>localStorage.getItem('manager:'+k)??undefined;
        window.GM_setValue=(k,v)=>localStorage.setItem('manager:'+k,v);
        window.GM_xmlhttpRequest=()=>{};
      });
      await page.addScriptTag({content:scripts.get(edition)});
      await page.waitForFunction(()=>api()?.manager);
      await page.evaluate(async()=>{await api().ready;api().shell.reveal()});
    }
    async function check(on, plan = 'core') {
      const s=await page.evaluate(()=>{
        const {manager:m,shell:{host,shadow}}=api(), item=m.list().find(p=>p.id==='studio');
        return {active:!!item?.active,errors:m.errors,error:item?.error,studio:host.hasAttribute('data-studio'),
          count:['.qd-bar','.st-brand','.st-aux','.st-height','[data-quick-entry=search]'].map(sel=>shadow.querySelectorAll(sel).length),
          plan:host.dataset.uiPlan, menus:shadow.querySelectorAll('.plan-menu').length,
          fold:host.hasAttribute('data-plan-fold'),
          navBelowContent:!!(shadow.querySelector('.content').compareDocumentPosition(shadow.querySelector('.nav')) & Node.DOCUMENT_POSITION_FOLLOWING)};
      });
      console.log(first,on,JSON.stringify(s).slice(0,600));
      assert.deepEqual(s.errors,[]);assert.ok(!s.error,s.error);assert.equal(s.active,on);assert.equal(s.studio,true);
      assert.deepEqual(s.count,[+on,1,+on,+on,+on]);
      assert.equal(s.plan,plan);assert.equal(s.menus,+on);
      assert.equal(s.fold,plan==='visor');
      assert.equal(s.navBelowContent,true);
    }
    const change=method=>page.evaluate(async method=>{await api().manager[method]('studio')},method);
    await boot(first);
    await check(first==='full');
    if(first==='lite') {
      await page.screenshot({path:out+'/core-without-plugin.png'});
      await page.locator('[data-open-market]').click();
      await page.locator('.plugin-search').waitFor();
      await page.locator('[data-category=info]').click();
      await page.locator('[data-plugin-group="core:connections"]').waitFor();
      await page.locator('[data-category=game]').click();
      await page.evaluate(async pkg=>{await api().manager.install(pkg)},studio);
      await check(true);
    }
    await page.evaluate(()=>api().settings.set('studio.hudHeight.v1',465));
    await change('reload');
    await check(true);
    await page.locator('[data-quick-entry=widgets]').click();
    await page.locator('.qd-page:visible').waitFor();
    await page.screenshot({path:out+'/'+first+'-layout.png'});
    const floating=page.locator('[data-sgs-toolbox=widget-deck]');
    if (first==='full') {
      await page.locator('[data-window=deck] .st-row-line .st-toggle').click();
      await floating.waitFor({state:'visible'});
      await page.screenshot({path:out+'/floating.png'});
    }
    await page.locator('[data-quick-entry=search]').click();
    await page.locator('.st-search input').first().fill('卡牌');
    await page.screenshot({path:out+'/'+first+'-search.png'});
    for (const width of [248,280,420]) for(const font of [-2,-1,0,2]) {
      await page.evaluate(([width,font])=>{
        const {shell:{host}}=api();
        host.style.width=width+'px';
        host.style.setProperty('--sgs-font-offset',font+'px');
      },[width,font]);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const overflow = await page.locator('.st-search').first().evaluate(node => node.scrollWidth-node.clientWidth);
      assert.ok(overflow<=1, first+' '+width+' '+font+' overflow '+overflow);
      if(font===2&&first==='full')await page.screenshot({path:out+'/search-'+width+'.png'});
    }
    async function selectPlan(id) {
      await page.locator('.brand .mark').press('Enter');
      await page.locator('[data-plan-option='+id+']').click();
    }
    for(const id of ['rail','port','dual','visor']) {
      await selectPlan(id);
      await check(true,id);
    }
    await page.screenshot({path:out+'/'+first+'-visor.png'});
    await change('disable');
    await check(false);
    await floating.waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>api().settings.get('studio.uiPlan.v2')),'visor');
    await page.screenshot({path:out+'/'+first+'-disabled.png'});
    await boot('full'); await check(false);
    await change('enable'); await check(true,'visor');
    if(first==='full')await floating.waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>api().settings.get('studio.hudHeight.v1')),465);
    await boot('lite'); await check(true,'visor');
    await change('uninstall'); await check(false);
    await boot('full'); await check(false);
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally { await browser.close() }
