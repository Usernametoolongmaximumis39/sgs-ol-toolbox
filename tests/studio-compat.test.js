import test from 'node:test';
import assert from 'node:assert/strict';
import { Settings } from '../src/core/storage.js';
import { ResourceScope } from '../src/core/resources.js';
import { createLayouts, normalize } from '../src/ui/studio/layouts.js';
import { readBars, metricSource } from '../src/ui/studio/metrics.js';

const key = id => 'sgstoolbox:infoLayouts.v1:' + id;
const raw = () => ({
  schema: 1, auto: true, manual: 'custom-7', next: {keep:true},
  links: {battle:'custom-7','mode-18':'custom-7',hall:'hall'},
  layouts: {
    'custom-7': {name:'以前的位置', included: [1,2,3], items:{
      deck:{open:true,x:0,y:1,favorites:['桃','suit:红桃','name:杀'],group:'name',extension:{enabled:true}},
      ledger:{open:true,edge:true,x:.9,y:.12,locked:true},
      third:{ordered:['夏','春']},
    }},
    hall:{items:{deck:{open:true,x:.75,y:0,group:'suit'}}}
  }
});

function fixture(t, value=raw()) {
  let owner='88001', mode='battle', blocked=false, cannotRead=false;
  const win=new EventTarget(), scope=new ResourceScope(), notes=[], writes=[];
  const db=new Map([[key(owner),typeof value==='string'?value:JSON.stringify(value)]]);
  const storage={
    getItem(k){if(cannotRead)throw Error('read');return db.get(k)??null;},
    setItem(k,v){if(blocked)throw Error('quota');db.set(k,v);writes.push(k);}
  };
  const settings=new Settings(storage);
  const options={win,scope,settings,owner:()=>owner,mode:()=>mode,notify:n=>notes.push(n)};
  const layouts=createLayouts(options);
  t.after(()=>scope.dispose());
  return {db,scope,settings,notes,writes,layouts,
    read:(id=owner)=>JSON.parse(db.get(key(id))),
    account(id){owner=id;},mode(value){mode=value;},
    blocked(value){blocked=value;},failReads(value){cannotRead=value;},
    reload:()=>createLayouts({...options,scope:undefined,win:undefined}),
    storageEvent(k=key(owner)){
      win.dispatchEvent(Object.assign(new Event('storage'),{key:k,storageArea:storage}));
    }
  };
}

test('studio v1 reads are side-effect free and only requested fields change on write', t=>{
  const f=fixture(t), l=f.layouts;
  assert.equal(l.status().key,'custom-7');
  assert.equal(l.status().name,'以前的位置');
  assert.equal(l.get('deck').x,0);assert.equal(l.get('deck').y,1);
  assert.deepEqual(l.get('deck').favorites,raw().layouts['custom-7'].items.deck.favorites);
  assert.equal(l.get('ledger').locked,true);assert.equal(l.get('ledger').edge,true);
  assert.equal(l.get('deck','hall').group,'suit');
  assert.deepEqual(f.writes,[]);
  l.get('deck').favorites.push('name:决斗');
  assert.equal(l.get('deck').favorites.length,3);
  assert.equal(l.update('deck',{x:.7,compact:true,width:301}),true);
  const expected=raw();
  Object.assign(expected.layouts['custom-7'].items.deck,{x:.7,compact:true,width:301});
  assert.deepEqual(f.read(),expected);
  assert.deepEqual(f.writes,[key(88001)]);
  assert.deepEqual(f.reload().get('deck'),l.get('deck'));
});

test('studio layout reads clamp impossible coordinates but do not silently rewrite unusual legacy data',t=>{
  const data=raw(),deck=data.layouts['custom-7'].items.deck;
  Object.assign(deck,{x:-7,y:91,group:'legacy',width:1200,favorites:['桃',2,'桃',null,'name:闪']});
  const f=fixture(t,data),l=f.layouts;
  assert.deepEqual([l.get('deck').x,l.get('deck').y,l.get('deck').group],[0,1,'name']);
  assert.deepEqual(l.get('deck').favorites,['桃','name:闪']);
  l.update('deck',{locked:true});
  deck.locked=true;
  assert.deepEqual(f.read(),data);
  assert.equal(l.update('other',{x:0}),false);
  assert.equal(l.edit({deck:{open:false},other:{open:true}}),false);
  assert.equal(l.update('deck',{favorites:['name:杀']}),false);
  assert.equal(l.select('custom-0'),false);
  assert.equal(l.remove('battle'),false);
  assert.deepEqual(f.read(),data);
  assert.deepEqual(normalize('deck',null),normalize('deck',{}));
  // A malformed name on an inactive layout still passes through status().
  // Fall back in the picker only. Retain the actual value across writes.
  for(const [name,display] of [[{toString:null},'自定布局'],[['旧名'],'自定布局'],[true,'自定布局'],
    [false,'自定布局'],[null,'自定布局'],[0,'0'],[2026,'2026'],['  旧版布局  ','旧版布局']]){
    const seed=raw();
    seed.layouts['custom-7'].name=name;
    seed.layouts.hall.name={toString:'bad',valueOf:null};
    const context=fixture(t,seed),state=context.layouts.status();
    assert.equal(state.name,display);
    assert.equal(Object.fromEntries(state.choices).hall,'大厅');
    assert.deepEqual(context.writes,[]);
    assert.equal(context.layouts.update('deck',{x:.5}),true);
    seed.layouts['custom-7'].items.deck.x=.5;
    assert.deepEqual(context.read(),seed);
    assert.equal(context.reload().status().name,display);
  }
});

test('studio grouped edits and undo retain raw items, linked selections and extra fields',t=>{
  const f=fixture(t),l=f.layouts;
  const before=f.read();
  assert.equal(l.edit({deck:{x:.33,y:.09},ledger:{x:.33,y:.88}}),true);
  const moved=f.read();
  assert.equal(f.writes.length,1);
  assert.equal(l.undo(),true);assert.deepEqual(f.read(),before);
  assert.equal(l.redo(),true);assert.deepEqual(f.read(),moved);
  assert.equal(l.duplicate('   '),false);
  assert.equal(l.duplicate('联动'),true);
  assert.equal(l.status().key,'custom-1');
  assert.equal(l.rename('✨'.repeat(30)),true);
  assert.equal(Array.from(l.status().name).length,18);
  assert.equal(l.update('deck',{favorites:['name:酒'],group:'number'}),true);
  assert.deepEqual(f.read().layouts['custom-7'],moved.layouts['custom-7']);
  assert.equal(l.remove('custom-1'),true);
  assert.equal(l.status().key,'battle');
  assert.equal(l.undo(),true);
  assert.equal(l.status().key,'custom-1');
  assert.deepEqual(l.get('deck').favorites,['name:酒']);
  assert.equal(l.redo(),true);
  assert.equal(l.update('ledger',{open:true}),true);
  assert.equal(l.status().canRedo,false);
  assert.equal(l.remove('custom-7'),true);
  assert.equal(f.read().links['mode-18'],undefined);
  assert.equal(f.read().links.hall,'hall');
});

test('studio restores automatic and manual selections across game scenes and refresh',t=>{
  const f=fixture(t),l=f.layouts;
  l.auto(false);l.update('deck',{width:299});
  f.mode('hall');assert.equal(l.sync(),true);
  assert.equal(l.status().key,'custom-7');assert.equal(l.get('deck').width,299);
  l.auto(true);assert.equal(l.status().key,'hall');
  assert.equal(l.get('deck').group,'suit');
  f.mode('mode-18');assert.equal(l.sync(),true);
  assert.equal(l.status().key,'custom-7');
  assert.equal(l.get('deck').width,299);
  assert.equal(l.undo(),false);
  l.select('poker');assert.equal(f.reload().status().key,'poker');
  f.mode('battle');l.sync();
  assert.equal(f.reload().status().key,'custom-7');
});

test('studio does not apply stale actions or history to a different account or a disposed page',t=>{
  const f=fixture(t),l=f.layouts;
  l.update('deck',{width:314});
  const first=f.read();
  f.account('88002');
  assert.equal(l.update('deck',{width:202}),false);
  assert.equal(l.status().account,'88002');
  assert.equal(l.status().canUndo,false);
  assert.equal(l.undo(),false);assert.equal(l.redo(),false);
  assert.equal(f.db.has(key(88002)),false);
  l.update('ledger',{open:true});
  assert.equal(f.read().layouts.battle.items.ledger.open,true);
  assert.deepEqual(f.read(88001),first);
  f.account('');l.sync();
  assert.equal(l.update('deck',{open:true}),true);
  assert.equal(l.status().saved,false);
  assert.equal(f.db.has(key('')),false);
  f.account('88001');l.sync();
  assert.equal(l.get('deck').width,314);
  assert.equal(l.status().canUndo,false);
  f.scope.dispose();
  assert.equal(l.update('deck',{width:200}),false);
  assert.deepEqual(f.read(),first);
});

test('studio treats corrupt or newer layouts as read-only, including writes during recovery',t=>{
  for(const data of ['{','null',{...raw(),schema:2},{...raw(),links:[]},{...raw(),layouts:{battle:{items:{deck:null}}}},{...raw(),layouts:{invalid:{items:{}}}}]){
    const f=fixture(t,data),old=f.db.get(key(88001)),l=f.layouts;
    assert.equal(l.status().saved,false);
    assert.equal(l.update('ledger',{open:true}),true);
    assert.equal(l.get('ledger').open,true);
    l.duplicate('临时');l.rename('临时副本');l.undo();
    assert.equal(f.db.get(key(88001)),old);
    assert.equal(f.writes.length,0);
    assert.ok(f.notes.length>=1);
    f.db.set(key(88001),JSON.stringify(raw()));f.storageEvent();
    assert.equal(l.status().saved,true);assert.equal(l.status().key,'custom-7');
    assert.equal(l.status().canUndo,false);
  }
});

test('studio quota failures retain the original and retry the in-memory edits together',t=>{
  const f=fixture(t),l=f.layouts;
  f.blocked(true);
  assert.equal(l.update('deck',{compact:true}),true);
  l.update('ledger',{edge:false});
  assert.equal(l.status().saved,false);
  assert.equal(f.notes.length,1);
  assert.deepEqual(f.read(),raw());
  assert.equal(l.get('deck').compact,true);
  assert.equal(l.get('ledger').edge,false);
  f.blocked(false);l.update('deck',{width:280});
  assert.equal(l.status().saved,true);
  assert.equal(f.reload().get('deck').compact,true);
  assert.equal(f.reload().get('ledger').edge,false);
  f.failReads(true);const isolated=f.reload();f.failReads(false);
  assert.equal(isolated.status().saved,false);
  isolated.update('deck',{width:375});
  assert.equal(f.reload().get('deck').width,280);
});

test('studio ignores unrelated storage events, refreshes a peer change and forgets stale undo',t=>{
  const f=fixture(t),l=f.layouts;
  l.update('deck',{compact:true});
  const updated=f.read();
  updated.layouts['custom-7'].items.deck.group='number';
  f.db.set(key(88001),JSON.stringify(updated));
  f.storageEvent(key(88002));assert.equal(l.get('deck').group,'name');
  assert.equal(l.status().canUndo,true);
  f.storageEvent();assert.equal(l.get('deck').group,'number');
  assert.equal(l.undo(),false);
  f.settings.set('infoLayouts.v1:88001',raw());
  assert.equal(l.get('deck').compact,false);
  assert.equal(l.get('deck').group,'name');
});

test('studio rechecks persisted text when a peer commit has not yet delivered its storage event',t=>{
  const f=fixture(t),l=f.layouts;
  const second=f.reload();
  assert.equal(l.update('deck',{width:308}),true);
  const updated=f.read();
  assert.equal(second.update('ledger',{edge:false}),false);
  assert.deepEqual(f.read(),updated);
  assert.equal(second.get('deck').width,308);
  assert.equal(second.update('ledger',{edge:false}),true);
  assert.equal(l.undo(),false);
  assert.equal(l.status().canUndo,false);
  assert.equal(l.status().canRedo,false);
  assert.equal(l.get('ledger').edge,false);
  assert.equal(l.get('deck').width,308);
  assert.equal(l.update('deck',{compact:true}),true);
  f.storageEvent();
  assert.equal(l.status().canUndo,true);
  assert.equal(l.undo(),true);
  assert.equal(f.read().layouts['custom-7'].items.deck.width,308);
  assert.equal(f.read().layouts['custom-7'].items.ledger.edge,false);
});

test('opening a saved object checks pending peer edits without writing or inventing history',t=>{
  const f=fixture(t),l=f.layouts,peer=f.read();
  const revision=l.status().revision;
  assert.equal(l.syncLatest(),false);
  peer.layouts['custom-7'].items.deck.width=346;
  f.db.set(key(88001),JSON.stringify(peer));
  assert.equal(l.syncLatest(),true);
  assert.equal(l.status().revision,revision+1);
  assert.equal(l.get('deck').width,346);
  assert.equal(l.status().canUndo,false);
  assert.equal(l.syncLatest(),false);
  f.storageEvent();
  assert.equal(l.status().revision,revision+1);
  f.mode('hall');assert.equal(l.syncLatest(),true);
  assert.equal(l.status().key,'hall');
  f.account('88002');assert.equal(l.syncLatest(),true);
  assert.equal(l.status().account,'88002');
  assert.deepEqual(f.writes,[]);
});

test('a peer clearing storage also drops stale custom layouts and their undo history',t=>{
  const f=fixture(t),l=f.layouts;
  l.update('deck',{width:372});
  assert.equal(l.status().canUndo,true);
  f.db.clear();
  f.storageEvent(null);
  assert.equal(l.status().key,'battle');
  assert.equal(l.status().canUndo,false);
  assert.equal(l.remove('custom-7'),false);
  assert.equal(l.get('deck').open,false);
  assert.equal(l.syncLatest(),false);
  assert.equal(f.db.size,0);
  assert.equal(f.writes.length,1);
});

test('studio cannot replace a newly invalid peer record or a layout that becomes unreadable',t=>{
  const f=fixture(t),l=f.layouts;
  f.db.set(key(88001),'{');
  assert.equal(l.update('deck',{open:false}),false);
  assert.equal(l.status().saved,false);
  l.update('ledger',{open:true});
  assert.equal(f.db.get(key(88001)),'{');
  const original=JSON.stringify(raw());
  f.db.set(key(88001),original);
  f.storageEvent();
  assert.equal(l.status().saved,true);
  f.failReads(true);
  l.update('deck',{compact:true});
  f.failReads(false);
  assert.equal(l.status().saved,false);
  assert.equal(l.get('deck').compact,true);
  assert.equal(f.db.get(key(88001)),original);
});

test('studio custom bars remain isolated across layout copies, history, stale tabs and accounts',t=>{
  const f=fixture(t),l=f.layouts,previous=raw();
  const row={id:'b1',x:0,y:1,fields:['name:桃','ledger:expense','core:slash'],extra:'keep'};
  assert.deepEqual(readBars(l),[]);
  assert.equal(l.saveBars([row]),true);
  const saved=f.read();
  const expected=structuredClone(previous);
  expected.layouts['custom-7'].items['studio.bars']={version:1,rows:[row]};
  assert.deepEqual(saved,expected);
  const view=readBars(l);
  view[0].fields[0]='name:杀';
  assert.deepEqual(readBars(l),[row]);
  assert.equal(l.duplicate('另一套'),true);
  assert.deepEqual(readBars(l),[row]);
  l.saveBars(view);
  assert.deepEqual(readBars(l),view);
  assert.deepEqual(f.read().layouts['custom-7'],saved.layouts['custom-7']);
  l.undo();assert.deepEqual(readBars(l),[row]);
  l.redo();assert.deepEqual(readBars(l),view);
  const peer=f.reload();
  l.saveBars([]);
  assert.equal(peer.saveBars([row]),false);
  assert.deepEqual(readBars(peer),[]);
  f.account('88002');
  assert.equal(l.saveBars([row]),false);
  assert.deepEqual(readBars(l),[]);
  assert.equal(f.db.has(key(88002)),false);
  f.account('88001');l.sync();l.select('custom-7');
  assert.deepEqual(readBars(l),[row]);
});

test('studio unsupported bars survive ordinary deck edits exactly, without being rendered as healthy data',t=>{
  const row={id:'b2',x:0,y:1,fields:['name:杀']};
  for (const data of [{version:2,rows:[row]},{version:1,rows:[row,row]},{version:1,rows:[null]},
    {version:1,rows:[{...row,id:['b2']}]},{version:1,rows:[row,{...row,id:['b2']}]},
    {version:1,rows:[{...row,id:{toString:null}}]},
    {version:1,rows:[{...row,fields:['ledger:expense','ledger:expense']}]},
    ...['hidden','locked','slim','stack'].flatMap(flag=>['false',0,null,{}].map(value=>({
      version:1,rows:[{...row,[flag]:value}]
    }))),
    {version:1,rows:[{...row,fields:['unknown:id']}]},{version:1,rows:[{...row,x:'0'}]},
    {version:1,rows:[{...row,fields:[]}]},{version:1,rows:[{...row,fields:Array(7).fill('name:闪')}]}]){
    const seed=raw();
    seed.layouts['custom-7'].items['studio.bars']=data;
    const f=fixture(t,seed),l=f.layouts;
    assert.equal(readBars(l),null);
    assert.equal(l.update('deck',{x:.5}),true);
    assert.deepEqual(f.read().layouts['custom-7'].items['studio.bars'],data);
    if(data.version===2)assert.equal(l.saveBars([]),false);
  }
  // 071 writes booleans when present. Do not require optional flags or
  // prohibit two different bars from tracking the same metric.
  const valid=[row,{...row,id:'b1',hidden:false,locked:true,slim:false,stack:true}];
  const source=raw();
  source.layouts['custom-7'].items['studio.bars']={version:1,rows:valid};
  const f=fixture(t,source);
  assert.deepEqual(readBars(f.layouts),valid);
  assert.equal(f.layouts.update('deck',{x:.5}),true);
  assert.deepEqual(f.read().layouts['custom-7'].items['studio.bars'],{version:1,rows:valid});
});

test('studio floating combinations keep nested part selections isolated across older layout edits, copies and undo',t=>{
  const f=fixture(t),l=f.layouts,key='studio.floats';
  const combination={version:1,rows:[
    {id:'cards',category:'game',minimized:false,parts:['cards.query','cards.reveal'],extension:{keep:true}},
    {id:'ledger',category:'info',minimized:true}
  ]};
  const pending=structuredClone(combination);
  assert.equal(l.saveExtension('unsupported',pending),false);
  assert.equal(l.saveExtension(key,[]),false);
  assert.equal(l.saveExtension(key,pending),true);
  pending.rows[0].parts.pop();
  const read=l.extension(key);
  read.rows[0].extension.keep=false;
  assert.deepEqual(l.extension(key),combination);
  assert.equal(l.duplicate('副本'),true);
  assert.equal(l.saveExtension(key,pending),true);
  assert.deepEqual(f.read().layouts['custom-7'].items[key],combination);
  assert.deepEqual(l.extension(key),pending);
  assert.equal(l.undo(),true);
  assert.deepEqual(l.extension(key),combination);
  assert.equal(l.saveExtension(key,undefined),true);
  assert.equal(l.extension(key),undefined);
  assert.equal(l.undo(),true);
  assert.deepEqual(l.extension(key),combination);
  const peer=f.reload();
  assert.equal(l.update('deck',{compact:true}),true);
  assert.equal(peer.saveExtension(key,pending),false);
  assert.deepEqual(peer.extension(key),combination);
  assert.equal(peer.get('deck').compact,true);
  f.account('88002');
  assert.equal(l.saveExtension(key,pending),false);
  assert.equal(l.extension(key),undefined);
  f.account('88001');l.sync();
  assert.deepEqual(l.extension(key),combination);
});

test('studio custom metrics preserve the distinction between confirmed zero, unknown, incomplete and unlimited',()=>{
  let calls=0;
  const info={read:(key,group)=>{
    calls++;
    if(key==='ledger')return {status:'ok',expense:0,income:111,partial:true};
    if(group==='suit')return {status:'unknown'};
    return {status:'ok',complete:false,total:48,unseen:42,rows:[{label:'桃',unseen:6,total:12}]};
  },layouts:{get:()=>({})}};
  const shell={shadow:{querySelector:()=>({textContent:'∞',getAttribute:()=>''})}};
  const src=metricSource({info,shell,reading:()=>({note:'未知'})});
  assert.equal(src.metric('ledger:expense').value,'0');
  assert.equal(src.metric('ledger:income').value,'111');
  assert.equal(src.metric('ledger:income').warning,true);
  assert.equal(src.metric('name:桃').value,'≤6');
  assert.equal(src.metric('name:闪').value,'—');
  assert.equal(src.metric('suit:红桃').value,'—');
  assert.equal(src.metric('deck:total').value,'≤42');
  assert.equal(src.metric('core:slash').value,'∞');
  assert.equal(calls,3);
});
