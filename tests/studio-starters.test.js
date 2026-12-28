import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Settings} from '../src/core/storage.js';
import {createLayouts} from '../src/ui/studio/layouts.js';
import {starterName,starterItems,starters,starterFields} from '../src/ui/studio/layout-starters.js';
import {readBars,validField} from '../src/ui/studio/metrics.js';

function archive(changes={}){
  const original={schema:1,auto:true,manual:'custom-2',links:{shanhe:'custom-1',battle:'old',hall:'custom-4'},
    extra:{name:'unrelated'},layouts:{battle:{items:{'studio.rail':{version:5,order:['a','b']},
      'studio.bars':{version:1,rows:[{id:'b1',fields:['name:酒'],x:.63,y:.5,extra:'原文'}]},
      deck:{open:true,locked:true,favorites:['杀'],legacy:{flag:0}}},note:'保留'},
    'custom-4':{name:'预留布局',items:{other:{opaque:2}}}},...changes};
  let raw=JSON.stringify(original),writes=0,blocked=false,account='88001',mode='battle';
  const storage={getItem:()=>raw,setItem:(_,value)=>{if(blocked)throw Error('full');writes++;raw=value;}};
  const layouts=createLayouts({owner:()=>account,mode:()=>mode,settings:new Settings(storage)});
  return {original,layouts,get writes(){return writes;},get doc(){return JSON.parse(raw);},
    lock(){blocked=true;},change(value){raw=JSON.stringify(value);},owner(value){account=value;},mode(value){mode=value;}};
}
test('every starter only stores legacy layout fields, an atomic new layout and its binding',()=>{
  for(const starter of starters){
    const {id,name}=starter,s=archive(),l=s.layouts;
    const items=starterItems(id);
    assert(l.fromStarter(name,id));
    assert.equal(s.writes,1);
    assert.equal(l.status().key,'custom-3');
    const next=structuredClone(s.original);
    next.manual=next.links.battle='custom-3';
    next.layouts['custom-3']={name,items};
    assert.deepEqual(s.doc,next);
    assert(!JSON.stringify(items).includes('88001'));
    if(id==='strip'){
      assert.deepEqual(readBars(l)[0].fields,starterFields.slice(0,4));
      assert(readBars(l)[0].fields.every(validField));
    }else for(const key of starter.windows){
      const item=l.get(key);
      assert(item.open);assert(!item.locked);assert.equal(item.edge,id==='edges');
    }
    assert(l.undo());assert.deepEqual(s.doc,s.original);
    assert(l.redo());assert.deepEqual(s.doc,next);
    const first=s.doc.layouts['custom-3'];
    // Selecting the template released the earlier manual-only reference.
    assert(l.duplicate(name+' 副本'));assert.equal(l.status().key,'custom-2');
    assert.deepEqual(s.doc.layouts['custom-2'].items,first.items);
    assert.equal(s.doc.links.shanhe,'custom-1');
    assert(!s.doc.layouts['custom-1']);
  }
});
test('six choices remain in the player’s order, position and density survive a read',()=>{
  const s=archive({auto:false}),l=s.layouts;
  const fields=['deck:total','name:杀','core:slash','results:rate','ledger:expense','name:桃'];
  assert(l.fromStarter('甲','strip',{fields,right:true,bottom:true}));
  const snapshot=fields.slice();fields[0]='name:任意牌';
  const bar=readBars(l)[0];
  assert.deepEqual(bar.fields,snapshot);
  assert(bar.x>.94&&bar.y>.94);
  assert.deepEqual(s.doc.links,s.original.links);
  assert(l.fromStarter('右边','battle',{right:true,brief:true,windows:['results']}));
  assert(!l.get('deck').open);
  assert(l.get('results').x>.94&&l.get('results').compact);
  assert(l.fromStarter('贴边','edges',{windows:['ledger','results'],brief:true}));
  assert(!l.get('ledger').compact&&l.get('results').compact);
  assert(l.get('ledger').edge&&l.get('results').edge);
  assert(l.get('ledger').y<l.get('results').y);
  assert.equal(l.get('ledger').x,0);
  s.mode('hall');assert(l.sync());
  assert.equal(l.status().name,'贴边');assert(!l.undo());
});
test('missing, duplicate and unrelated fields and unknown templates do not consume a slot',()=>{
  const s=archive(),l=s.layouts;
  for(const fields of [[],{},['name:闪','name:闪'],['unknown'],starterFields.slice(0,7)])
    assert(!l.fromStarter('测试','strip',{fields}));
  for(const windows of [[],42,['deck','deck'],['results'],['unknown']])
    assert(!l.fromStarter('测试','spending',{windows}));
  for(const id of ['unknown','constructor','__proto__',undefined])assert(!l.fromStarter('测试',id));
  assert(!l.fromStarter('  ','strip'));
  assert.deepEqual(s.doc,s.original);
  assert.equal(s.writes,0);assert(!l.status().canUndo);
  assert.equal(starterName('自选',['自选','自选 2','自选 4']),'自选 3');
});
test('full, readonly, stale and switching profiles never overwrite an earlier player’s rows',()=>{
  const links=Object.fromEntries(Array.from({length:12},(_,i)=>['mode-'+i,'custom-'+(i+1)]));
  const s=archive({links});
  assert(!s.layouts.fromStarter('第十三','strip'));assert(!s.layouts.duplicate('副本'));assert.equal(s.writes,0);
  for(const opt of [{schema:4},{layouts:{wrong:null}},{}]){
    const b=archive(opt);b.lock();
    assert(b.layouts.fromStarter('临时','edges'));
    assert.equal(b.layouts.status().saved,false);
    assert.deepEqual(b.doc,b.original);assert.equal(b.writes,0);
    assert(b.layouts.undo());assert.deepEqual(b.doc,b.original);
  }
  const t=archive(),other={...t.original,imported:'另一标签页'};
  t.change(other);assert(!t.layouts.fromStarter('过时','strip'));assert.deepEqual(t.doc,other);
  t.owner('88002');assert(!t.layouts.fromStarter('上一位','battle'));
  assert.equal(t.writes,0);assert.deepEqual(t.doc,other);
});
