import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reading} from '../src/ui/studio/summary.js';
import {createInfoSources} from '../src/core/info-sources.js';
import {rateText,resultFields} from '../src/ui/studio/result-summary.js';
import {windowSlot,createLayouts,windowPlugin} from '../src/ui/studio/layouts.js';
import {metricSource,metricOrigin,readBars,validField} from '../src/ui/studio/metrics.js';
import {Settings} from '../src/core/storage.js';

const data=()=>({status:'ok',played:5,wins:2,losses:1,draws:1,unknown:1,rate:2/3,partial:false,last:[0,1,null,0,255],
  to:Date.parse('2026-12-19T16:03:00Z'),owner:777,id:'never in a window',records:[{nick:'private'}]});
test('daily result overview has no match identities and never uses a zero to fill in a missing rate',()=>{
  const view=reading('results',data(),{});
  assert.equal(view.title,'今日战绩');
  assert.match(view.caption,/12-20 · 北京时间 00:03/);
  assert.deepEqual(view.cells.map(c=>c.value),['5','66.7%','2','1','1','1']);
  assert.deepEqual(view.last,[0,1,null,0,255]);
  assert.doesNotMatch(JSON.stringify(view),/private|never in|777/);
  for(const status of ['unknown','unavailable','loading','error','incomplete','empty']){
    const empty=reading('results',{...data(),status},{});
    assert.deepEqual(empty.cells,[]);
    assert(!empty.last&&empty.note);
  }
  assert.equal(rateText(0),'0%');
  assert.equal(rateText(1),'100%');
  for(const missing of [undefined,null,NaN,Infinity])assert.equal(rateText(missing),'—');
});

test('results fields are resolved once per render and preserve warnings across the window and counters',()=>{
  let reads=0,mode='ok';
  const info={read(key){
    assert.equal(key,'results');reads++;
    return {...data(),partial:true,status:mode};
  }};
  const selected=metricSource({info});
  assert.deepEqual(selected.available('results'),resultFields);
  const values=resultFields.map(selected.metric);
  assert(values.every(cell=>cell.warning&&/记录有缺口/.test(cell.hint)));
  assert.equal(reads,1);
  assert.equal(windowPlugin('results'),'appearances');
  for(const id of resultFields)assert(validField(id)&&metricOrigin(id)==='results');
  for(const id of ['results:raw','results:rate:2','results:owner','results:__proto__'])assert(!validField(id));
  mode='unavailable';
  assert.equal(metricSource({info}).metric('results:rate').value,'—');
  assert.equal(reads,2);
});

test('a previous plugin without an overview is unavailable, and callbacks stop on uninstall',()=>{
  const sources=createInfoSources(),events=[],stops=[];
  const scope={closed:false,add:fn=>stops.push(fn)};
  sources.subscribe((key,event)=>events.push([key,event]));
  assert.equal(sources.read('results').status,'unavailable');
  assert(!sources.has('results'));
  assert.throws(()=>sources.register('another',{read:data},scope));
  const changed=sources.register('appearances',{read:data,details:n=>n===88001},scope);
  assert(sources.has('results'));
  assert(sources.details('results',88001));assert(!sources.details('results',88002));
  assert(!sources.has('ledger'));
  changed();
  scope.closed=true;
  for(const stop of stops)stop();
  changed();assert(!sources.has('results'));assert(!sources.details('results',88001));
  assert.deepEqual(events,[['results','registered'],['results','changed'],['results','removed']]);
});

test('the original two windows keep their space and a third one can share either edge',()=>{
  const area={y:8,height:1000};
  const values={deck:{open:true,x:.01,y:.2},ledger:{open:true,x:.01,y:.8},results:{open:false,x:.02,y:.6}};
  const original=windowSlot('deck',area,values);
  assert.deepEqual(original,{y:8,height:616});
  assert.deepEqual(windowSlot('ledger',area,values),{y:632,height:376});
  values.results.open=true;
  for(const sign of [0,1])for(const edge of [false,true])for(const height of [200,375,770,1100]){
    const area={y:12,height};
    for(const [index,window] of Object.values(values).entries()){
      window.x=Math.abs(sign-index*.035);window.edge=edge;
    }
    const slots=['deck','results','ledger'].map(k=>windowSlot(k,area,values));
    assert.equal(slots[0].y,area.y);
    assert.equal(slots[2].y+slots[2].height,area.y+area.height);
    for(let i=1;i<slots.length;i++)assert(slots[i].y>slots[i-1].y+slots[i-1].height);
  }
});

test('opening a result window and adding its counters leave old window, layout, and unknown data intact',()=>{
  const original={schema:1,auto:true,links:{},manual:'battle',opaque:123,layouts:{
    battle:{tag:2,items:{deck:{x:.3,group:'number',favorites:['桃','闪']},ledger:{locked:true,y:.71},
      another:{nested:{ext:1}},'studio.bars':{version:1,note:'keep',rows:[{id:'b1',x:.5,y:.6,fields:['name:桃'],tag:4}]}}}}};
  let writes=0,raw=JSON.stringify(original);
  const settings=new Settings({getItem:()=>raw,setItem:(k,v)=>{writes++;raw=v;}});
  const model=createLayouts({owner:()=>'88001',mode:()=>'battle',settings});
  assert.equal(model.get('results').open,false);
  assert.equal(writes,0);
  assert(model.edit({results:{open:true}}));
  const rows=readBars(model);
  rows.push({id:'b2',x:.5,y:.6,fields:resultFields});
  assert(model.saveBars(rows));
  const expected=structuredClone(original);
  expected.layouts.battle.items.results={open:true};
  expected.layouts.battle.items['studio.bars'].rows=rows;
  assert.deepEqual(JSON.parse(raw),expected);
  assert(model.undo());assert(model.undo());
  assert.deepEqual(JSON.parse(raw),original);
});
