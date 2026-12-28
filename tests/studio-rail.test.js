import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Settings} from '../src/core/storage.js';
import {createLayouts} from '../src/ui/studio/layouts.js';
import {readRail,slots,railKey,railPage} from '../src/ui/studio/rail-model.js';

function store(value){
  const doc={schema:1,auto:true,links:{battle:'custom-2'},unknown:['保留'],layouts:{
    'custom-2':{note:'原文',name:'我的布局',items:{
      ...(value===undefined?{}:{[railKey]:value}),deck:{open:true,x:.32,y:.55,extra:{untouched:1}},
      'studio.bars':{version:1,extra:'原状',rows:[{id:'b1',fields:['name:桃'],x:.5,y:.88,zoom:7}]},
      other:{id:9}
    }}}};
  let raw=JSON.stringify(doc),writes=0;
  const settings=new Settings({getItem:()=>raw,setItem:(_,v)=>{writes++;raw=v;}});
  const layouts=createLayouts({owner:()=>'11',mode:()=>'battle',settings});
  return {layouts,original:doc,get writes(){return writes;},get doc(){return JSON.parse(raw);},external(v){raw=JSON.stringify(v);}};
}
test('reading an old layout never inserts a strip or changes favorites',()=>{
  const s=store();
  const prefs=readRail(s.layouts.extension(railKey));
  assert(!prefs.open);
  assert.equal(s.writes,0);
  assert(s.layouts.saveExtension(railKey,{...prefs,open:true}));
  const next=structuredClone(s.original);
  next.layouts['custom-2'].items[railKey]={...prefs,open:true};
  assert.deepEqual(s.doc,next);
  assert(s.layouts.undo());assert.deepEqual(s.doc,s.original);
  assert(s.layouts.redo());assert.deepEqual(s.doc,next);
});
test('numeric shortcuts start only on new strips and follow the active layout',()=>{
  const next=readRail();
  assert.equal(next.figures,true);
  const legacy={...next,open:true,hint:{code:17}};
  delete legacy.figures;
  const s=store(legacy);
  assert.deepEqual(readRail(s.layouts.extension(railKey)),legacy);
  assert.equal(s.writes,0);
  assert(s.layouts.saveExtension(railKey,{...legacy,figures:true}));
  assert.deepEqual(s.layouts.extension(railKey),{...legacy,figures:true});
  assert(s.layouts.undo());assert.deepEqual(s.layouts.extension(railKey),legacy);
  assert(s.layouts.redo());assert.equal(s.layouts.extension(railKey).figures,true);
  for(const figures of ['yes',2,null,{}]){
    const bad=store({...next,figures});
    assert.equal(readRail(bad.layouts.extension(railKey)),null);
    assert(!bad.layouts.saveExtension(railKey,next));
    assert.equal(bad.writes,0);
  }
});
test('a desktop move applies widgets, strip and metrics in a single edit with lossless undo',()=>{
  const s=store({...readRail(),open:true,opaque:{v:1}});
  assert(s.layouts.arrange({deck:{x:.41}},new Map([['b1',{x:.6,y:.72}]]),{x:0,y:1}));
  assert.equal(s.writes,1);
  const doc=structuredClone(s.original),items=doc.layouts['custom-2'].items;
  items.deck.x=.41;Object.assign(items['studio.bars'].rows[0],{x:.6,y:.72});
  Object.assign(items[railKey],{x:0,y:1});
  assert.deepEqual(s.doc,doc);
  const snapshot=s.layouts.extension(railKey);
  snapshot.opaque.v=2;
  assert.deepEqual(s.layouts.extension(railKey),items[railKey]);
  assert(s.layouts.undo());
  assert.deepEqual(s.doc,s.original);
  assert(s.layouts.redo());
  assert.deepEqual(s.doc,doc);
});
test('unknown versions, malformed positions and locked layouts are left intact',()=>{
  const value={...readRail(),open:true};
  for(const invalid of [{version:3},{version:0},{slots:9},{vertical:2},{x:-.2},{x:2},{y:null},{open:'false'}, {locked:'true'}]){
    const s=store({...value,...invalid});
    assert.equal(readRail(s.layouts.extension(railKey)),null);
    assert(!s.layouts.saveExtension(railKey,value));
    assert(!s.layouts.saveExtension(railKey,undefined));
    assert(!s.layouts.arrange({deck:{x:0}},undefined,{x:.9,y:.2}));
    assert.equal(s.writes,0);
  }
  for(const bad of [{locked:true},{open:false}]){
    const s=store({...value,...bad});
    assert(!s.layouts.arrange({deck:{x:0}},undefined,{x:.9,y:.2}));
    assert.equal(s.writes,0);
  }
  const s=store(value);
  const peer={...s.original,otherPage:'added'};
  s.external(peer);
  assert(!s.layouts.saveExtension(railKey,{...value,vertical:false}));
  assert.equal(s.writes,0);assert.deepEqual(s.doc,peer);
});
test('paging always fits, including an incomplete final page at maximum font and touch size',()=>{
  for(const axis of [220,240,272,360,425,680,768,1024,1920])
    for(const count of [0,1,2,3,4,5,8,9,17,24])for(const n of slots)
      for(const vertical of [true,false])for(const touch of [true,false])for(const font of [10,12,14,16]){
        const options={vertical,slots:n},area={width:axis,height:axis};
        const first=railPage(options,count,area,font,touch,0);
        const last=railPage(options,count,area,font,touch,23);
        const {pageSize,pages,gap,extent,step,handle}=first;
        assert(pageSize>=1&&pageSize<=n&&extent>=38);
        assert(12+handle+pageSize*(extent+gap)+(pages>1?2*(step+gap):0)<=axis);
        assert.equal(first.page,0);
        assert.equal(last.page,pages-1);
        assert.equal(first.pageSize,last.pageSize);
        assert(last.start<count||!count);
        assert(last.start+pageSize>=count);
      }
});
