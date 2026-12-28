import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyYuanbao, todayRange} from '../src/plugins/ledger/daily.js';
import {parseLedgerBackup} from '../src/plugins/ledger/backup.js';
import {createLedgerSync} from '../src/plugins/ledger/sync.js';
import {ResourceScope} from '../src/core/resources.js';
import {balance, hint, prayer} from './fixtures/ledger-sync.js';

const owner='41', at=Date.UTC(2026,11,19,15,59,59,999);
const row=(id,delta,patch={})=>({
  account:owner, session:'session-1', at, id:'example-'+id, kind:'goods', source:'DbsCUpdatauserYaunbaoNtf',
  items:[{id:100016,name:'元宝',delta}],...patch
});
const backup=(...records)=>JSON.stringify({schema:1,account:{id:owner},exportedAt:new Date().toISOString(),records});
const daily=(records,view={})=>dailyYuanbao({who:{id:owner},records,...view},owner,at);

test('a game day changes at 16:00 UTC and counts local and synchronized copies once',()=>{
  const {from,to}=todayRange(at);
  assert.equal(to,at);
  assert.equal(from,Date.UTC(2026,11,18,16));
  assert.equal(todayRange(at+1).from,at+1);
  const events=[row(1,8),row(1,8),row(2,-4,{at:from}),row(3,100,{at:from-1}),row(4,200,{at:at+1}),row(5,400,{account:'42'})];
  assert.deepEqual(daily(events),{status:'ok',income:8,expense:4,count:2,partial:false,from,to});
  assert.equal(daily([]).status,'empty');
  assert.equal(daily([],{loading:true}).status,'loading');
  assert.equal(daily([],{error:'failed'}).status,'error');
  assert.equal(daily([],{who:{id:'42'}}).status,'unknown');
  const notice=row(6,0,{kind:'notice',source:'记录缺口',items:[]});
  assert.equal(daily([notice]).status,'incomplete');
  assert.equal(daily([...events,notice]).partial,true);
  assert.equal(daily([row(7,Number.MAX_SAFE_INTEGER),row(8,1)]).status,'error');
});

test('restore retains prayer events, deduplicates identical rows and rejects empty currency IDs',()=>{
  const event=row(1,-12),wish={...prayer,account:owner};
  const matched={...hint,type:2010,prayerReward:true,items:[],account:owner};
  const plan=parseLedgerBackup('\uFEFF'+backup(event,event,wish,matched),owner);
  assert.deepEqual(plan,{owner,expense:12,income:0,rows:[event,wish,matched].map(r=>({...r,restoredLocally:true}))});
  assert.throws(()=>parseLedgerBackup(backup({...event,items:[]}),owner),/未知或不完整/);
  assert.throws(()=>parseLedgerBackup(backup({...matched,prayerReward:false}),owner),/未知或不完整/);
  assert.throws(()=>parseLedgerBackup(backup({...matched,source:event.source}),owner),/未知或不完整/);
  assert.throws(()=>parseLedgerBackup(backup(event,row(1,99)),owner),/同编号/);
  assert.throws(()=>parseLedgerBackup(backup(event), '42'),/归属/);
  assert.throws(()=>parseLedgerBackup(backup(event,{...wish,account:'42'}),owner),/混有/);
  assert.throws(()=>parseLedgerBackup(backup(row(9,Number.MAX_SAFE_INTEGER),row(8,1)),owner),/金额/);
});

test('manual restore events never join the sync payload on retry, restart or a new binding',async t=>{
  const scope=new ResourceScope(), payloads=[];
  t.after(()=>scope.dispose());
  for(const localBackup of [true,false]){
    const sync=createLedgerSync({scope,devLedgerSync:{
      available:()=>true,localBackup,
      async exchange(id,data){payloads.push(data.events.map(event=>event.id));throw new Error('offline fixture');}
    }},()=>owner,()=>{});
    for (const historical of [true,false]){
      sync.queue({...hint,restoredLocally:true},historical);
      sync.queue({...prayer,restoredLocally:true},historical);
    }
    sync.queue({...hint,id:'observed-test'});
    await sync.run(owner,[balance],true);
    assert.deepEqual(payloads.at(-1),['observed-test']);
  }
});
