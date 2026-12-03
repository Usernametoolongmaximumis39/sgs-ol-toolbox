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

test('every operation requires the credential enrolled for the activity and code', async () => {
  const key='a'.repeat(64);
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))).toString('hex');
  let called=0;
  const env={ENROLLED_MEMBERS: JSON.stringify({123:{ABCD1234:hash}}),
    MATCH_POOL:{idFromName: name => name,get: () => ({exchange() {called++;return {ok:true};}})}};
  for (const op of ['poll','claim','report','leave']) {
    const body={op,act:123,code:'ABCD1234',generation:1,key,remaining:3,pair:crypto.randomUUID(),result:'ok'};
    const request = updates => new Request('https://example.org/v4/invite-bind',{method:'POST',body:JSON.stringify({...body,...updates})});
    assert.equal((await handler.fetch(request({}),{})).status,503);
    assert.equal((await handler.fetch(request({code:'OTHER123'}),env)).status,403);
    assert.equal((await handler.fetch(request({key:'b'.repeat(64)}),env)).status,403);
    assert.equal((await handler.fetch(request({}),env)).status,200);
  }
  assert.equal(called,4);
});


test('panel opt-in binds once through the Worker and SQLite, then reconciles an unknown result', async t => {
  const sql = database(t);
  const dom = new JSDOM('<main></main>',{pretendToBeVisual:true});
  const scope = new AbortController();
  const values = new Map();
  const code = 'DONOR123', target = 'RECV1234', key='c'.repeat(64);
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))).toString('hex');
  const env = { ENROLLED_MEMBERS:JSON.stringify({42:{[code]:digest}}), MATCH_POOL:{
    idFromName:name=>name, get:()=>({exchange:body=>updatePool(sql,body,Date.now())}),
  }};
  const operations = [];
  let callback, busy=false;
  const calls=[];
  const manager = { GetConfig:()=>({dailyBindLimit:3}), IsBatchConfigLoaded:()=>true, IsOpen:()=>true,
    IsInTime:()=>true, GetCode:()=>code, GetDailyBindUsed:()=>0, IsBusy:()=>busy, isArchiveRequestActive:()=>false,
    on:(_e,_c,fn)=>{callback=fn;}, off:()=>{callback=null;}, RequestBind(_act,to) {
      calls.push(to); busy=true; queueMicrotask(()=>{busy=false;callback(42,-1);});
    }};
  const dialog = {enterSt:1,inputtxt:{},bindProgressTxt:{},onBindBtnClick(){},isUnavailable(){},
    mgr:manager,ActId:42,Config:{dailyBindLimit:3}};
  const {document}=dom.window;
  const container=document.querySelector('main');
  let cleanup;
  plugin.activate({document,window:{ Laya:{stage:{_children:[dialog]}},fetch:async (url,opts)=>{
    assert.equal(url, 'https://queue.example/v4/invite-bind');
    operations.push(JSON.parse(opts.body).op);
    return handler.fetch(new Request(url,opts),env);
  }},native:{account:()=>({id:'fixture'})},game:{},scope:{signal:scope.signal,interval(){}},
    storage:{get:(k,d)=>values.get(k)??d,set:(k,v)=>values.set(k,v)},
    ui:{registerPanel:spec=>{cleanup=spec.render(container);}}});
  t.after(()=>{scope.abort();cleanup();dom.window.close();});
  const eventually=async predicate=>{
    for(let i=0;i<100;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,5));}
    assert.fail('expected state transition');
  };
  assert.deepEqual(operations,[]);
  assert.equal(container.querySelector('input[type=url]').value, 'https://sgs-toolbox-contribution-queue.1062078978.workers.dev');
  assert.equal(container.querySelector('input[type=password]').value, '');
  updatePool(sql,{op:'poll',code:target,generation:1,remaining:3},Date.now());
  container.querySelector('details').open=true;
  container.querySelector('input[type=url]').value='https://queue.example';
  container.querySelector('input[type=password]').value=key;
  container.querySelector('details button').click();
  const config=()=>values.get('invite-contribution-v4:fixture');
  await eventually(()=>config()?.unresolved);
  assert.deepEqual(calls,[target]);
  assert.equal(config().totals.given,0);
  assert.equal(config().enabled,false);
  const confirm=[...container.querySelectorAll('button')].find(b=>b.textContent==='已核实游戏绑定成功');
  confirm.click();confirm.click();
  await eventually(()=>config().totals?.given===1);
  assert.equal(config().unresolved,null);
  assert.deepEqual(calls,[target]);
  assert.equal(operations.filter(op=>op==='claim').length,1);
});
