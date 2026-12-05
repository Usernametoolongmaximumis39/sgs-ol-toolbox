import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import plugin from '../src/plugins/invite-bind/index.js';
import { DatabaseSync } from 'node:sqlite';
import { initializePool, updatePool } from '../services/invite-bind/match-pool.mjs';
import handler from '../services/invite-bind/handler.mjs';

function database(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const sql = { exec(query, ...args) {
    if (query.includes('CREATE TABLE')) return db.exec(query);
    const stmt = db.prepare(query);
    if (query.trimStart().startsWith('SELECT')) return {toArray: () => stmt.all(...args)};
    return stmt.run(...args);
  }};
  initializePool(sql);
  return sql;
}

function queue(t) {
  const sql = database(t);
  let now = Date.UTC(2026,11,3,15,59,50);
  const send = (code, op, body) => updatePool(sql,{code,op,generation:1,...body},now);
  return {
    advance(ms) { now += ms; },
    poll: (code,remaining=3,generation=1) => send(code,'poll',{remaining,generation}),
    leave: code => send(code,'leave',{}),
    claim: (code,id) => send(code,'claim',{pair:id}),
    cancel: (code,id) => send(code,'cancel',{pair:id}),
    report: (code,id,result) => send(code,'report',{pair:id,result}),
  };
}

test('A contributes to B, B fails, C repays A across midnight although A has no quota', t => {
  const q = queue(t);
  q.poll('B');
  const ab = q.poll('A');
  assert.equal(ab.code,'B');
  assert.equal(q.claim('A',ab.pair).state,'claimed');
  assert.equal(q.report('A',ab.pair,'ok').owed,1);
  assert.equal(q.report('A',ab.pair,'ok').given,1);
  const ba = q.poll('B');
  assert.equal(ba.code,'A');
  q.claim('B',ba.pair);
  assert.equal(q.report('B',ba.pair,'rejected').given,0);
  q.advance(86_400_000);
  assert.equal(q.poll('A',0).owed,1);
  q.poll('B',0);
  const ca = q.poll('C');
  assert.equal(ca.code,'A');
  q.claim('C',ca.pair);
  q.report('C',ca.pair,'ok');
  assert.deepEqual(q.poll('A',0),{ok:true,state:'full',given:1,received:1,owed:0});
});

test('unknown results reserve the recipient and reconcile once, including late reports after leave', t => {
  const q = queue(t);
  q.poll('A');
  const {pair} = q.poll('B');
  assert.equal(q.claim('B',pair).state,'claimed');
  assert.equal(q.claim('B',pair).state,'stale');
  assert.equal(q.report('B',pair,'unknown').given,0);
  q.advance(76_000);
  q.poll('A');
  assert.equal(q.poll('C').state,'waiting');
  q.leave('B');
  assert.equal(q.report('B',pair,'ok').given,1);
  assert.equal(q.report('B',pair,'rejected').given,1);
  assert.equal(q.poll('A',0).received,1);
});

test('an expired offer is recyclable and close discards an unclaimed offer', t => {
  const q=queue(t);
  q.poll('A');
  const first=q.poll('B');
  q.advance(76_000);
  assert.equal(q.claim('B',first.pair).state,'stale');
  q.poll('A');
  const second=q.poll('B');
  assert.notEqual(first.pair,second.pair);
  q.leave('A');
  assert.equal(q.claim('B',second.pair).state,'stale');
  assert.equal(q.poll('A').state,'stale');
  assert.equal(q.poll('A',0,2).state,'full');
});

test('cancelling a claimed but unsent task permits a new assignment and never deletes a settled task', t => {
  const q = queue(t);
  q.poll('A');
  const first = q.poll('B');
  q.claim('B',first.pair);
  q.cancel('A',first.pair);
  assert.equal(q.poll('B').state,'waiting');
  q.cancel('B',first.pair);
  q.advance(86_400_000);
  q.poll('A');
  const next = q.poll('B');
  assert.equal(next.code,'A');
  assert.notEqual(next.pair,first.pair);
  q.claim('B',next.pair);
  q.report('B',next.pair,'ok');
  q.cancel('B',next.pair);
  assert.equal(q.report('B',next.pair,'ok').given,1);
});

test('another session recovers its own task with the original generation even at zero quota', t => {
  const q = queue(t);
  q.poll('A');
  const {pair} = q.poll('B');
  q.claim('B',pair);
  assert.equal(q.poll('B',0,2).state,'waiting');
  q.advance(60_001);
  assert.equal(q.poll('A',0).task,undefined);
  assert.deepEqual(q.poll('B',0,2).task,{pair,target:'A',generation:1});
  assert.equal(q.report('B',pair,'ok').given,1);
  assert.equal(q.poll('B',0,2).state,'full');
});

test('every operation requires the credential enrolled for the activity and code', async () => {
  const key='a'.repeat(64);
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))).toString('hex');
  let called=0;
  const env={ENROLLED_MEMBERS: JSON.stringify({123:{ABCD1234:hash}}),
    MATCH_POOL:{idFromName: name => name,get: () => ({exchange() {called++;return {ok:true};}})}};
  for (const op of ['poll','claim','cancel','report','leave']) {
    const body={op,act:123,code:'ABCD1234',generation:1,key,remaining:3,pair:crypto.randomUUID(),result:'ok'};
    const request = updates => new Request('https://example.org/v5/invite-bind',{method:'POST',body:JSON.stringify({...body,...updates})});
    assert.equal((await handler.fetch(request({}),{})).status,503);
    assert.equal((await handler.fetch(request({code:'OTHER123'}),env)).status,403);
    assert.equal((await handler.fetch(request({key:'b'.repeat(64)}),env)).status,403);
    assert.equal((await handler.fetch(request({}),env)).status,200);
  }
  assert.equal(called,5);
});


async function panelFixture(t, { sql = database(t), resultTarget, onClaim, initialValues = new Map() } = {}) {
  const dom = new JSDOM('<main></main>',{pretendToBeVisual:true});
  const scope = new AbortController();
  const values = initialValues;
  const code = 'DONOR123', target = 'RECV1234', key='c'.repeat(64);
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))).toString('hex');
  const env = { ENROLLED_MEMBERS:JSON.stringify({42:{[code]:digest},43:{[code]:digest}}), MATCH_POOL:{
    idFromName:name=>name, get:()=>({exchange:body=>updatePool(sql,body,Date.now())}),
  }};
  const operations = [];
  let busy=false, clock=Date.now();
  const handlers = new Map();
  const records = [];
  const list = { loaded:false, generation:0, list:[], hasMore:false };
  const calls=[];
  const manager = { GetConfig:()=>({dailyBindLimit:3}), IsBatchConfigLoaded:()=>true, IsOpen:()=>true,
    IsInTime:()=>true, GetCode:()=>code, GetDailyBindUsed:()=>0, IsBusy:()=>busy, isArchiveRequestActive:()=>false,
    on:(event,_caller,fn)=>handlers.set(event,fn), off:event=>handlers.delete(event),
    GetListState:()=>list,
    RequestList(act,direction,refresh) {
      assert.equal(direction,2);
      assert.equal(refresh,true);
      list.refreshing=list.loading=true;
      list.generation++;
      queueMicrotask(()=>{
        list.list=[...records]; list.loaded=true; list.loading=list.refreshing=false; list.generation++;
        handlers.get('INVITE2_LIST_CHANGE')?.(act,direction);
      });
    },
    RequestBind(act,to) {
      calls.push(to); busy=true;
      queueMicrotask(()=>{
        busy=false;
        if (resultTarget) records.push({bindCode:resultTarget});
        handlers.get('INVITE2_BIND_RESULT')?.(act,0);
        if (resultTarget !== to) handlers.get('INVITE2_BIND_RESULT')?.(act,123);
      });
    },
  };
  const dialog = {enterSt:1,inputtxt:{},bindProgressTxt:{},onBindBtnClick(){},isUnavailable(){},
    mgr:manager,ActId:42,Config:{dailyBindLimit:3}};
  const {document}=dom.window;
  const container=document.querySelector('main');
  let cleanup,tick;
  plugin.activate({document,window:{ Laya:{stage:{_children:[dialog]}},fetch:async (url,opts)=>{
    assert.equal(url, 'https://queue.example/v5/invite-bind');
    const body=JSON.parse(opts.body);
    operations.push(body);
    const response=await handler.fetch(new Request(url,opts),env);
    if (body.op==='claim') onClaim?.(document);
    return response;
  }},native:{account:()=>({id:'fixture'})},game:{},scope:{signal:scope.signal,interval(fn){tick=fn;}},
    storage:{get:(k,d)=>values.get(k)??d,set:(k,v)=>values.set(k,v)},
    ui:{registerPanel:spec=>{cleanup=spec.render(container);}}});
  t.after(()=>{scope.abort();cleanup();dom.window.close();});
  const eventually=async predicate=>{
    for(let i=0;i<100;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,5));}
    assert.fail('expected state transition');
  };
  container.querySelector('details').open=true;
  const input=container.querySelector('input[type=url]');
  const credential=container.querySelector('input[type=password]');
  const toggle=container.querySelector('details button');
  const startQueue = () => {
    input.value='https://queue.example';
    credential.value=key;
    toggle.click();
  };
  const config=(act=42)=>values.get('invite-contribution-v4:fixture:'+act);
  return {sql, code, target, key, dialog, input, credential, toggle, tick, startQueue, operations, calls,
    config, eventually, container, clock, values, records};
}

test('a stale game success for another target cannot settle the claimed task', async t => {
  const f = await panelFixture(t, {resultTarget:'SOME0001'});
  assert.deepEqual(f.operations,[]);
  assert.equal(f.input.value, 'https://sgs-toolbox-contribution-queue.1062078978.workers.dev');
  assert.equal(f.credential.value, '');
  updatePool(f.sql,{op:'poll',code:f.target,generation:1,remaining:3},f.clock);
  f.startQueue();
  await f.eventually(()=>f.config()?.unresolved);
  assert.deepEqual(f.calls,[f.target]);
  assert.equal(f.config().totals.given,0);
  assert.equal(f.config().enabled,false);
  const confirm=[...f.container.querySelectorAll('button')].find(b=>b.textContent==='已核实游戏绑定成功');
  confirm.click();confirm.click();
  await f.eventually(()=>f.config().totals?.given===1);
  assert.equal(f.config().unresolved,null);
  assert.equal(f.operations.filter(({op})=>op==='claim').length,1);
});

test('the newly added target in the game record automatically settles exactly once', async t => {
  const f = await panelFixture(t, {resultTarget:'RECV1234'});
  updatePool(f.sql,{op:'poll',code:f.target,generation:1,remaining:3},f.clock);
  f.startQueue();
  await f.eventually(()=>f.config()?.totals?.given===1);
  assert.deepEqual(f.calls,[f.target]);
  assert.equal(f.config().unresolved,null);
  assert.equal(f.operations.filter(r=>r.op==='report' && r.result==='ok').length,1);
});

test('backgrounding after claim uses cancel, with no native bind or rejected report', async t => {
  const f=await panelFixture(t,{onClaim:doc=>Object.defineProperty(doc,'hidden',{value:true})});
  updatePool(f.sql,{op:'poll',code:f.target,generation:1,remaining:3},f.clock);
  f.startQueue();
  await f.eventually(()=>f.operations.some(({op})=>op==='cancel'));
  await f.eventually(()=>f.config().pending===null);
  assert.deepEqual(f.calls,[]);
  assert.equal(f.operations.some(({op})=>op==='report'),false);
  const next=updatePool(f.sql,{op:'poll',code:f.code,generation:f.config().generation,remaining:3},Date.now());
  assert.equal(next.code,f.target);
});

test('an existing binding for the exact target does not consume quota or earn contribution', async t => {
  const f=await panelFixture(t);
  f.records.push({bindCode:f.target.toLowerCase()});
  updatePool(f.sql,{op:'poll',code:f.target,generation:1,remaining:3},f.clock);
  f.startQueue();
  await f.eventually(()=>f.operations.some(({op})=>op==='cancel') && f.config().pending===null);
  assert.deepEqual(f.calls,[]);
  assert.equal(f.config().totals.given,0);
});

test('a fresh browser renders the authenticated task and reports against its original generation', async t => {
  const f = await panelFixture(t);
  updatePool(f.sql,{op:'poll',code:f.target,generation:1,remaining:3},f.clock);
  const task=updatePool(f.sql,{op:'poll',code:f.code,generation:1,remaining:3},f.clock);
  updatePool(f.sql,{op:'claim',code:f.code,generation:1,pair:task.pair},f.clock);
  updatePool(f.sql,{op:'report',code:f.code,generation:1,pair:task.pair,result:'unknown'},f.clock);
  f.startQueue();
  await f.eventually(()=>f.config()?.unresolved);
  const confirm=[...f.container.querySelectorAll('button')].find(b=>b.textContent==='已核实游戏绑定成功');
  await f.eventually(()=>!confirm.parentElement.hidden);
  assert.match(confirm.parentElement.textContent,/RECV1234/);
  confirm.click();
  await f.eventually(()=>f.config().totals?.given===1);
  assert.equal(f.operations.find(r=>r.op==='report').generation,1);
  assert.deepEqual(f.calls,[]);
});

test('opening another activity switches the saved scope and requires a fresh opt-in', async t => {
  const f=await panelFixture(t);
  f.startQueue();
  await f.eventually(()=>f.config()?.totals);
  f.dialog.ActId=43;
  await f.eventually(()=>{
    f.tick();
    return f.values.get('invite-contribution-v4:activity:fixture')===43 && !f.credential.value;
  });
  assert.equal(f.config(42).enabled,false);
  assert.equal(f.config(42).key,f.key);
  assert.equal(f.config(43),undefined);
  assert.equal(f.operations.some(r=>r.act===43),false);
  f.startQueue();
  await f.eventually(()=>f.operations.some(r=>r.act===43 && r.op==='poll'));
  assert.equal(f.config(43).enabled,true);
  assert.equal(f.config(42).enabled,false);
});
