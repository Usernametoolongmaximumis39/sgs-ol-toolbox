import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assetOverview} from '../src/plugins/ledger/assets.js';
import {assetField,assetMetric,assetSummary,validAsset} from '../src/ui/studio/asset-summary.js';
import {createInfoSources} from '../src/core/info-sources.js';
import {fieldNames,metricSource,metricOrigin,readBars} from '../src/ui/studio/metrics.js';
import {windowSlot} from '../src/ui/studio/layouts.js';

const resources=()=>[
  {ID:'100016',name:'元宝',syncedBalance:5888,threshold:5000,icon:'no'},
  {ID:21223901,name:'传世玉玺',comparison:{otherAccount:true}},
  {ID:79000001,name:'祈福灯'},{ID:79000002,name:'祈福灯'},{ID:79010001,name:'祈福灯'},
  {ID:79000001,name:'重复'},{ID:79000004,name:'密钥'},
  {ID:1024,name:'另一个物品'}, {ID:'bad',name:'秘钥'}
];
const native=(extra={})=>({
  account:()=>({id:'88001',nickname:'private'}),inventoryComplete:()=>true,yuanbao:()=>34,
  count:id=>({21223901:0,79000001:22,79000002:23,79010001:24,79000004:25})[id],...extra
});
const data=()=>assetOverview(native(),'88001',true,true,resources);

test('the resource window exposes current confirmed counts without cloud fields or account data',()=>{
  const view=data();
  assert.deepEqual(view,{status:'ok',partial:false,items:[
    {id:100016,name:'元宝',count:34},{id:21223901,name:'传世玉玺',count:0},
    {id:79000001,name:'祈福灯',count:22},{id:79000002,name:'祈福灯',count:23},{id:79010001,name:'祈福灯',count:24},
    {id:79000004,name:'秘钥',count:25}
  ]});
  assert.doesNotMatch(JSON.stringify(view),/private|Comparison|5888|88001|另一个物品/);
});

test('account switches, missing currency baselines and incomplete bag snapshots never read stale counts',()=>{
  const blocked=native({count:assert.fail,yuanbao:assert.fail});
  assert.equal(assetOverview(blocked,'88002',true,true,assert.fail).status,'loading');
  assert.equal(assetOverview(native({account:()=>({})}),'88001',true,true,assert.fail).status,'unknown');
  const missing=assetOverview(blocked,'88001',false,false,resources);
  assert(missing.partial&&missing.items.every(row=>row.count===null));
  const coinsOnly=assetOverview(native({inventoryComplete:()=>false,count:assert.fail}),'88001',true,true,resources);
  assert.equal(coinsOnly.items[0].count,34);
  assert(coinsOnly.partial&&coinsOnly.items.slice(1).every(row=>row.count===null));
  const summary=assetSummary({},coinsOnly,{});
  assert.equal(summary.label,'当前余额 · 已确认 1 项');
  assert.equal(summary.cells[1].value,'—');
  assert.match(summary.note,/—/);
  let id='88001';
  const changed=assetOverview(native({account:()=>({id}),yuanbao(){id='88002';return 720;}}),'88001',true,true,resources);
  assert.deepEqual(changed,{status:'loading',partial:false,items:[]});
  for(const invalid of [undefined,null,NaN,'0',-1,.1,Infinity,2**54]){
    const bad=assetOverview(native({count:()=>invalid,yuanbao:()=>invalid}),'88001',true,true,resources);
    assert(bad.partial&&bad.items.every(item=>item.count===null));
  }
});

test('same-name goods are independent, IDs stay unambiguous even when their last digits match',()=>{
  const items=data().items,ids=items.map(assetField);
  assert(ids.every(id=>validAsset(id)&&metricOrigin(id)==='assets'));
  for(const bad of ['assets:0:元宝','assets:01:元宝','assets:12345678901:秘钥','assets:1:元宝:9','assets:1:普通物品','assets:1:元宝\n'])assert(!validAsset(bad));
  assert.deepEqual(fieldNames(ids).slice(2,5),['祈福灯 79000001','祈福灯 0002','祈福灯 79010001']);
  const summary=assetSummary({},data(),{favorites:[ids[3]]});
  assert.equal(summary.cells.filter(cell=>cell.duplicate).length,3);
  assert.deepEqual(summary.cells.filter(cell=>cell.marked).map(cell=>cell.value),['23']);
  const next=data();
  next.items.splice(3,1);
  assert.equal(assetMetric(ids[3],next).value,'—');
  assert.equal(assetMetric(ids[2],next).value,'22');
  assert.equal(assetMetric(ids[2].replace('祈福灯','秘钥'),next).value,'—');
  assert.equal(assetMetric(ids[1],data()).value,'0');
  let calls=0;
  const source=metricSource({info:{read(key){calls++;assert.equal(key,'assets');return data();}}});
  assert.deepEqual(source.available('assets'),ids);
  assert.deepEqual(ids.map(source.metric).map(x=>x.value),['34','0','22','23','24','25']);
  assert.equal(calls,1);
  const row={id:'b1',fields:ids,x:.3,y:.65,tag:'keep'};
  assert.deepEqual(readBars({bars:()=>[row]}),[row]);
});

test('the asset overview is independent from ledger totals and never registered by an older package',()=>{
  const sources=createInfoSources(),listeners=[],stops=[];
  const scope={closed:false,add:fn=>stops.push(fn)};
  sources.register('ledger',{read:()=>({status:'ok',expense:75})},scope);
  assert.equal(sources.read('assets').status,'unavailable');
  assert.throws(()=>sources.register('cards',{read:data},scope,'assets'));
  assert.throws(()=>sources.register('ledger',{read:data},scope,'inventory'));
  sources.subscribe((key,reason)=>listeners.push([key,reason]));
  const changed=sources.register('ledger',{read:data,details:(owner,id)=>owner==='88001'&&id===79000002},scope,'assets');
  assert.deepEqual(sources.read('ledger'),{status:'ok',expense:75});
  assert(sources.details('assets','88001',79000002));
  changed();
  scope.closed=true;
  for(const stop of stops.reverse())stop();
  changed();
  assert.deepEqual(listeners,[['assets','registered'],['assets','changed'],['assets','removed'],['ledger','removed']]);
});

test('all four information windows stay ordered at the same edge even on a short screen',()=>{
  for(const height of [238,384,528,1000])for(const edge of [false,true]){
    const ids=['deck','assets','results','ledger'],area={y:15,height};
    const values=Object.fromEntries(ids.map((id,i)=>[id,{x:.02,y:.02+i*.3,edge,open:true}]));
    const slots=ids.map(id=>windowSlot(id,area,values));
    assert.equal(slots[0].y,15);
    for(let i=1;i<slots.length;i++)assert(slots[i].y>slots[i-1].y+slots[i-1].height);
    assert.equal(slots[3].y+slots[3].height,15+height);
  }
});
