import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { bundlePlugin, makePluginPackage } from './plugin-packages.mjs';

const pkg = await makePluginPackage(await bundlePlugin('match-study'));
const out = 'test-results/match-study/' + pkg.manifest.version;
await mkdir(out, { recursive: true });
const fixture = await build({ bundle:true, write:false, stdin:{ resolveDir:process.cwd(), contents:`
  import { CONTROL_STYLES } from './src/ui/controls.js';
  import { createMatchSessions } from './src/core/match-sessions.js';
  import { createPluginNative } from './src/core/plugin-native.js';
  import { ResourceScope } from './src/core/resources.js';
  import { openJournal, enable, hash, record, resultsRevision } from './src/shared/stats/store.js';
  import { grantTraining } from './src/shared/stats/training.js';
  window.start = async (dev, code) => {
    const scope = new ResourceScope(), main = document.querySelector('main');
    const plugin = new Function(code)();
    document.head.append(Object.assign(document.createElement('style'),{textContent:CONTROL_STYLES}));
    window.requests = []; window.observers = 0;
    window.fetch = async (url, init) => {
      requests.push({url, body: JSON.parse(init.body)});
      const body = requests.at(-1).body;
      return {ok:true,json:async()=>({ok:true,recorded:1,removed:1,complete:body.index+1===body.total})};
    };
    if (!dev) {
      const journal = await openJournal(window);
      const key = await hash(window,'shanhe-run-local-only','123456');
      const old = await journal.update(key, s => {
        enable(s,window,Date.now(),false,true,true,resultsRevision);
        s.permit.toolbox = true;
        grantTraining(s,Date.now(),'a'.repeat(64));
        record(s,window,Date.now(),s.permit.epoch,'presence');
        s.days[0].aiQueue = [{old:true}];
      });
      window.oldToken = old.days[0].token;
      journal.close();
    }
    const manager = { initializing:false, slots:new Map() };
    const host = createMatchSessions(fn=>{fn({state:'verified'});},()=>manager,window);
    const handlers = new Map(), scene = { SceneName:'Hall' };
    const seats = [0,1].map(Index => ({Seat:{Index, IsSelf:Index===0, IsFull:true, IsGeneralShow:true,
      General:{ GeneralID:Index+1 }, Hp:3 }}));
    const proxy = {
      on(type, caller, fn) {
        if (!handlers.has(type)) handlers.set(type,new Set());
        handlers.get(type).add(fn);
        observers++;
      },
      off(type, caller, fn) { if (handlers.get(type)?.delete(fn)) observers--; }
    };
    const game = {
      getScene:()=>scene, getSelf:()=>({ClientId:123456}), getServerProxy:()=>proxy,
      getClass:k=>k==='GameContext'?{GetSeatByUserId:()=>({Index:0})}:null,
      getSeatUIs:()=>seats, getSelfSeatUI:()=>seats[0],
      getSnapshot:()=>({inGame:true, selfSeatId:0, handCardIds:[42,43]}),
    };
    window.fight = deal => {
      const emit = (type,p) => handlers.get(type)?.forEach(fn=>fn(p));
      scene.SceneName = 'RogueLikeGameScene';
      if (deal) {
        seats[0].Seat.IsFull = false;
        emit('MsgGamePlayCardNtf',{Data:{Protocol:{card_list:[7123456]}}});
        seats[0].Seat.IsFull = true;
      }
      emit('MsgGameTurnNtf',{SeatID:0,TurnCnt:1});
      emit('PubGsCUseCard',{SeatID:0,CardID:42,DestSeatIDs:[1]});
      emit('MsgGameOver',{Players:[{SeatID:0,userId:123456,Result:0}]});
    };
    plugin.activate({ scope, window, document, core:{distribution:dev?'dev':window.fixtureEdition,version:'0.7.133'},
      permissions:{has:name=>name!=='notify'},
      openMatchSession:()=>{ if(dev) throw Error('unexpected session'); return host.open(scope); },
      game, native:createPluginNative({game,scope}),
      ui:{registerPanel(spec){scope.add(spec.render(main));}}
    });
    host.sync();
    window.stopStudy = () => scope.dispose();
  };
` } });
const browser = await chromium.launch({channel:process.env.SGS_BROWSER || 'chrome', headless:true});
try {
  for (const edition of ['rehearsal','dev','lite']) {
    const dev = edition === 'rehearsal';
    const page = await browser.newPage({viewport:{width:520,height:660},hasTouch:true});
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    const url = dev ? 'http://127.0.0.1:17321/dev/' : 'https://web.sanguosha.com/220/h5_2/index_210000.php';
    await page.route('**/*', r=>r.request().url()===url ? r.fulfill({contentType:'text/html', body:`
      <!doctype html><meta charset="utf-8"><style>
      body{background:#25241f;color:var(--sgs-text);font:14px/1.6 "Microsoft YaHei",sans-serif;
        --sgs-bg:#191915;--sgs-surface:#25241f;--sgs-raised:#35332c;--sgs-text:#f6f0db;--sgs-muted:#c7c2b5;
        --sgs-accent:#e9c47e;--sgs-border:#69604d;--sgs-danger:#ff9393}
      body.light{background:#fff;--sgs-surface:#fff;--sgs-raised:#f8f5ef;--sgs-text:#27241f;--sgs-muted:#655e52;--sgs-bg:#fff;--sgs-accent:#80591b;--sgs-border:#c0b9a7}
      main{width:420px;max-height:620px;overflow:auto;margin:auto}</style><main></main>`}) : r.abort());
    await page.goto(url);
    await page.evaluate(edition => { window.fixtureEdition = edition; },edition);
    await page.addScriptTag({content:fixture.outputFiles[0].text});
    await page.evaluate(([dev, code])=>window.start(dev,code), [dev,pkg.code]);
    const button = name=>page.getByRole('button',{name,exact:true});
    const diagnostics = page.locator('[data-study-diagnostics]');
    await page.getByText(dev ? '本地演练页不连接研习台' : '旧版授权已失效', {exact:false}).first().waitFor();
    if(!dev) await button('撤回旧版统计').waitFor();
    assert.deepEqual(await page.evaluate(()=>[requests.length,observers]), [0,0]);
    assert.equal(await diagnostics.isVisible(),false);
    const custom = page.getByText('自定义上报范围',{exact:true});
    await custom.click();
    assert.equal(await page.getByRole('switch').count(),5);
    assert(await page.getByRole('switch').evaluateAll(nodes => nodes.every(n => getComputedStyle(n).appearance==='none')));
    const checkLayouts = async () => {
      for(const width of [248,280,420]) for(const size of [12,14,16,18]) for(const light of [false,true]) {
        assert(await page.evaluate(([width,size,light])=>{
          document.body.classList.toggle('light',light);
          const m=document.querySelector('main');
          m.style.width=width+'px'; m.style.fontSize=size+'px';
          return m.scrollWidth<=m.clientWidth && [...m.querySelectorAll('button,summary')].filter(b=>b.offsetHeight)
            .every(b=>b.scrollWidth<=b.clientWidth+1 && b.offsetHeight>=32);
        },[width,size,light]),'overflow '+[edition,width,size,light]);
      }
    };
    await checkLayouts();
    await page.evaluate(()=>{document.body.classList.remove('light');document.querySelector('main').style.fontSize='14px';});
    await page.locator('main').screenshot({path:out+'/expanded.png'});
    await custom.click();
    await page.locator('main').evaluate(m=>m.scrollTop=0);
    await page.locator('main').screenshot({path:out+(dev?'/preview.png':'/retired.png')});
    await button('设置三项战绩上报').tap();
    await button('仅上报战绩').waitFor();
    if (!dev) await page.screenshot({path:out+'/consent.png'});
    await button('仅上报战绩').press('Enter');
    if(dev){
      await page.getByText(/仅上报战绩。未保存/).waitFor();
      assert.deepEqual(await page.evaluate(()=>[requests.length,observers]),[0,0]);
    } else {
      await page.waitForFunction(()=>requests.length===1 && observers>0);
      assert.equal(await diagnostics.isVisible(),false);
      assert(await page.evaluate(()=>requests[0].body.token!==oldToken && !requests[0].body.training && !requests[0].body.matches.length));
      if (edition === 'dev') {
        assert(await page.evaluate(()=>!('client' in requests[0].body)));
        await page.locator('main').screenshot({path:out+'/dev-active.png'});
      }
      await button('停止并撤回统计').click();
      await button('确认撤回').click();
      await page.waitForFunction(()=>requests.length===3 && observers===0);
      assert(await page.evaluate(()=>requests.slice(1).every(r=>r.url.endsWith('/withdraw')) && requests[2].body.keys[0].token===oldToken));
      if (edition === 'dev') {
        await button('设置三项战绩上报').click();
        await button('同意战绩与 AI 训练').click();
        await diagnostics.waitFor();
        await diagnostics.locator('summary').press('Enter');
        await page.evaluate(()=>{fight(true);fight(false);});
        await diagnostics.getByText(/完成 1 局，跳过 1 局/).waitFor();
        await diagnostics.getByText(/整局已收齐/).waitFor({timeout:15000});
        await page.getByText(/训练记录 · 今日已收 1 局/).waitFor();
        assert.match(await diagnostics.innerText(),/未识别到完整发牌/);
        const sent = await page.evaluate(()=>requests.filter(r=>r.body.training).map(r=>r.body));
        assert.equal(sent.length,1);
        assert.deepEqual(sent[0].events.at(-1),[12,0,0,2]);
        assert.doesNotMatch(JSON.stringify(sent),/诊断|未识别|7123456|录制完成/);
        await checkLayouts();
        await diagnostics.screenshot({path:out+'/diagnostics-light.png'});
        await page.evaluate(()=>{
          document.body.classList.remove('light');
          const m = document.querySelector('main');
          m.style.width='248px'; m.style.fontSize='16px'; m.scrollTop=m.scrollHeight;
        });
        await page.locator('main').screenshot({path:out+'/diagnostics-dark.png'});
        await diagnostics.locator('summary').tap();
        assert.equal(await diagnostics.locator('small').isVisible(),false);
        await button('停止并撤回统计').click();
        await button('确认撤回').click();
        await page.waitForFunction(()=>!observers && requests.at(-1).url.endsWith('/withdraw'));
        assert.equal(await diagnostics.isVisible(),false);
        assert.equal(await diagnostics.locator('small').textContent(),'');
      }
    }
    assert.deepEqual(await page.evaluate(()=>{stopStudy();return [observers,document.querySelectorAll('[data-shr-stats],[data-shr-offer]').length];}),[0,0]);
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('PASS: offline preview + dev + lite classic fixtures, 72 layouts + 24 diagnostic layouts, opt-in, wrapped deal, skipped deal, mock receipt, withdrawals, teardown',pkg.sha256);
} finally { await browser.close(); }
