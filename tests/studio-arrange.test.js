import {test} from 'node:test';
import assert from 'node:assert/strict';
import {align,organize,obstruction,draftHistory,project} from '../src/ui/studio/arrange-layout.js';
import {createLayouts} from '../src/ui/studio/layouts.js';
import {readRail,railKey} from '../src/ui/studio/rail-model.js';
import {Settings} from '../src/core/storage.js';

const rect=(x,y,width,height)=>({x,y,width,height,left:x,top:y,right:x+width,bottom:y+height});
const viewport=rect(16,3,1510,884);
const hud=rect(1190,26,310,731);
const box=(id,kind,x=820,y=455,width=244,height=160,extra={})=>({id,kind,x,y,width,height,...extra});
const cards=box('cards','float',245,126),deck=box('deck','widget',102,153);
const pinned=box('ledger','widget',32,40,244,275,{locked:true});
const bar=box('b1','bar',80,104,256,44);

test('dragging projects onto zoomed viewport coordinates, snaps to frame edges and respects locks',()=>{
  assert.deepEqual(project(deck,{x:-199,y:-1000},viewport,hud),{x:16,y:3});
  assert.deepEqual(project(cards,{x:-1,y:-1},viewport,hud),{x:24,y:11});
  assert.deepEqual(project(pinned,{x:42,y:75},viewport,hud),{x:32,y:40});
  assert.deepEqual(project({...deck,edge:true},{x:224,y:20},viewport,hud),{x:16,y:20});
  assert.deepEqual(align(cards,{x:40,y:317},viewport,hud,[pinned]),{x:32,y:323});
  assert.deepEqual(align(cards,{x:40,y:317},viewport,hud,[pinned],0),{x:40,y:317});
  assert.equal(project(deck,{x:1210,y:200},viewport,hud).x,1190-8-deck.width);
});

test('automatic placement protects the HUD, keeps locked geometry and does not hide a window',()=>{
  const entries=[pinned,deck,cards,bar];
  assert.deepEqual([...obstruction(entries,hud)].sort(),['b1','cards','deck','ledger']);
  const proposal=organize(viewport,hud,entries);
  assert.deepEqual(proposal[0],pinned);
  assert.deepEqual(proposal.map(i=>i.id),entries.map(i=>i.id));
  assert.deepEqual([...obstruction(proposal,hud)],[]);
  for(const [i,row] of entries.entries()){
    assert.equal(proposal[i].width,row.width);
    assert.equal(proposal[i].height,row.height);
  }
  assert.deepEqual(organize(viewport,hud,entries),proposal);
});

test('desktop draft rejects layout conflicts and absorbs a bulk move into one history entry',()=>{
  const entries=[pinned,cards,bar],draft=draftHistory(entries);
  const moved=organize(viewport,hud,entries);
  assert(!draft.update([bar,cards,pinned]));
  assert(!draft.update([{...pinned,x:34},cards,bar]));
  assert(draft.update(moved));
  assert(!draft.update(moved));
  assert(draft.changes.length>=1);
  assert(!draft.canRedo);assert(draft.canUndo);
  assert.equal(draft.undo(),entries);
  assert.equal(draft.changes.length,0);
  assert(!draft.canUndo);
  assert.equal(draft.redo(),moved);
  draft.undo();assert(draft.canRedo);
  assert(draft.update([pinned,cards,{...bar,x:187}]));
  assert(!draft.canRedo);
});

test('draft locks block movement until unlocked, preserve other entries and rebase across a resize',()=>{
  const frozen={...pinned,lockable:true},fixed={...cards,lockable:false,locked:false};
  const entries=[frozen,fixed],draft=draftHistory(entries);
  assert(!draft.toggleLock(fixed.id));
  assert(!draft.update([{...frozen,locked:false,x:90},fixed]));
  assert(!draft.canUndo);
  assert(draft.toggleLock(frozen.id));
  assert.equal(draft.changes.length,1);
  assert.equal(draft.items[0].locked,false);
  assert.equal(draft.undoLock,true);
  assert(draft.update([{...draft.items[0],x:160},fixed]));
  assert.equal(draft.undoLock,false);
  assert(draft.toggleLock(frozen.id));
  assert.equal(draft.items[0].locked,true);
  assert(!draft.update([{...draft.items[0],x:190},fixed]));
  assert.equal(draft.items[1],fixed);
  assert.equal(frozen.locked,true);
  assert.equal(frozen.x,32);
  const latest=[{...frozen,x:16},fixed];
  assert(!draft.rebase([{...latest[0],locked:false},fixed],()=>assert.fail()));
  assert(draft.rebase(latest,(row,basis)=>{
    assert.equal(basis.locked,false);
    return {x:row.x/2};
  }));
  assert.equal(draft.items[0].x,80);
  assert.equal(draft.items[0].locked,true);
  assert.equal(draft.undo()[0].locked,false);
  assert.equal(draft.redoLock,true);
  assert.equal(draft.undo()[0].x,16);
  assert.equal(draft.undo()[0].locked,true);
  assert.equal(draft.changes.length,0);
  assert.equal(draft.redo()[0].locked,false);
  assert(draft.toggleLock(frozen.id));
  assert.equal(draft.changes.length,0);
  assert(!draft.canRedo);
});

test('a lock-only preview preserves exact coordinates and an explicit unlock and move share one layout write',()=>{
  const base={schema:1,auto:true,links:{},layouts:{battle:{items:{
    deck:{open:true,x:.154379,y:.87642,opaque:1},
    ledger:{open:true,x:.3,y:.2,locked:true},
    [railKey]:{...readRail(),open:true,locked:true,extra:42},
    'studio.bars':{version:1,rows:[
      {id:'b1',x:.12,y:.4,locked:true,fields:['name:桃']},
      {id:'b2',x:.9,y:.66,fields:['name:杀'],unknown:true},
      {id:'b3',hidden:true,x:.5,y:.75,fields:['name:闪']}
    ]}
  }}}};
  let raw=JSON.stringify(base),writes=0;
  const settings=new Settings({getItem:()=>raw,setItem:(_,value)=>{writes++;raw=value;}});
  const layouts=createLayouts({owner:()=>'42',mode:()=>'battle',settings});
  for(const invalid of [{},{locked:1},{locked:true,x:.2},{locked:false,y:.4}]){
    assert(!layouts.arrange({},new Map([['b1',invalid]])));
    assert(!layouts.arrange({},undefined,invalid));
  }
  assert(!layouts.arrange({},new Map([['b3',{locked:true}]])));
  assert.equal(writes,0);
  const changes=new Map([['b1',{locked:false,x:.5,y:.12}],['b2',{locked:true}]]);
  assert(layouts.arrange({deck:{locked:true}},changes,{locked:false}));
  assert.equal(writes,1);
  const expected=structuredClone(base),items=expected.layouts.battle.items;
  items.deck.locked=true;
  items[railKey].locked=false;
  for(const [i,patch] of [...changes.values()].entries())Object.assign(items['studio.bars'].rows[i],patch);
  assert.deepEqual(JSON.parse(raw),expected);
  assert(layouts.undo());
  assert.deepEqual(JSON.parse(raw),base);
  assert(layouts.redo());
  assert.deepEqual(JSON.parse(raw),expected);
});

test('short screens, zoom and many windows produce finite bounded rectangles, never negative sizes',()=>{
  for(const [width,height] of [[296,423],[900,375],[1600,900],[1920,1040],[3440,1400]]){
    const area=rect(12,9,width,height),menu=rect(21,20,247,Math.min(328,height-29));
    const items=Array.from({length:23},(_,i)=>box('f-'+i,i<2?'widget':i<6?'bar':'float',
      24+i,12+i,183+i%3*43,i<6?57:185+i%4*44,{edge:i===0}));
    const next=organize(area,menu,items);
    for(const row of next){
      assert(row.x>=area.left&&row.y>=area.top);
      assert(row.x+row.width<=area.right&&row.y+row.height<=area.bottom);
    }
    assert.equal(next.length,items.length);
  }
});

test('moving widgets and bars commits once and preserves old, unknown and hidden items on undo',()=>{
  const original={schema:1,auto:true,links:{battle:'custom-3'},manual:'custom-3',opaque:{v:1},
    layouts:{'custom-3':{name:'长标题',tag:'x',items:{
      deck:{x:.4,open:true,unknown:2},
      'studio.bars':{version:1,note:'k',rows:[
        {id:'b1',x:.15,y:.3,fields:['name:闪'],future:1},
        {id:'b2',x:.1,y:.5,fields:['name:桃'],locked:true},
        {id:'b3',x:.2,y:.4,fields:['name:杀'],hidden:true}
      ]}}}}};
  let raw=JSON.stringify(original),writes=0;
  const store=new Settings({getItem:()=>raw,setItem:(k,v)=>{writes++;raw=v;}});
  const layouts=createLayouts({owner:()=>'42',mode:()=>'battle',settings:store});
  const map=id=>new Map([[id,{x:.77,y:.06}]]);
  assert(!layouts.arrange({deck:{y:.99}},map('b2')));
  assert(!layouts.arrange({deck:{y:.99}},map('b8')));
  assert.equal(writes,0);
  assert(layouts.arrange({deck:{y:.99}},map('b1')));
  assert.equal(writes,1);
  const expected=structuredClone(original),changed=expected.layouts['custom-3'].items;
  changed.deck.y=.99;Object.assign(changed['studio.bars'].rows[0],{x:.77,y:.06});
  assert.deepEqual(JSON.parse(raw),expected);
  assert(layouts.undo());assert.deepEqual(JSON.parse(raw),original);
  assert(layouts.redo());assert.deepEqual(JSON.parse(raw),expected);
  raw=JSON.stringify({...original,external:true});
  assert(!layouts.arrange({deck:{y:.99}},map('b1')));
  assert.deepEqual(JSON.parse(raw),{...original,external:true});
});
