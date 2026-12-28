import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clearPosition,placeBars} from '../src/ui/studio/bar-placement.js';

const area={x:60,y:45,width:420,height:480};
const row=(id,x,y,changes={})=>({id,x,y,width:125,height:44,anchor:[id,x,y].join('/'),...changes});
const pos=(set,id)=>set.get(id).point;

test('自选栏在空白位置、没有空位时均维持原坐标，边缘无需强行留缝',()=>{
  const item=row('b1',140,72);
  assert.deepEqual(clearPosition(item,area,[]),{x:140,y:72});
  assert.deepEqual(clearPosition(item,area,[area]),{x:140,y:72});
  assert.deepEqual(clearPosition(item,area,[row('b2',265,72)]),{x:140,y:72});
});

test('局部重叠只挪最短距离，避开按钮，锁定栏优先',()=>{
  const a=row('b1',88,73),b=row('b2',202,101);
  const first=placeBars([a,b],area);
  assert.deepEqual(pos(first,'b1'),{x:88,y:73});
  assert.deepEqual(pos(first,'b2'),{x:219,y:101});
  const locked=placeBars([a,{...b,locked:true}],area);
  assert.deepEqual(pos(locked,'b1'),{x:71,y:73});
  assert.deepEqual(pos(locked,'b2'),{x:202,y:101});
  assert.equal(b.x,202);
  assert.deepEqual(pos(placeBars([a],area,null,locked),'b1'),pos(locked,'b1'));
  assert.deepEqual(pos(placeBars([a],area),'b1'),{x:88,y:73});
});

test('八条相同位置的横栏自动排开，避开主窗，隐藏其中一条时其余不跳',()=>{
  const rows=Array.from({length:8},(_,i)=>row('b'+i,60,45,{width:223}));
  const hud={x:60,y:45,width:420,height:56};
  const first=placeBars(rows,area,hud);
  for(let i=0;i<8;i++)assert.deepEqual(pos(first,'b'+i),{x:60,y:107+i*50});
  const second=placeBars(rows.filter((_,i)=>i!==2),area,hud,first);
  for(const [id,data] of second)assert.deepEqual(data.point,pos(first,id));
});

test('斜对角唯一空位可用，空间紧张时允许紧贴相邻窗口',()=>{
  const box={x:19,y:24,width:300,height:200};
  const item={x:39,y:80,width:125,height:44};
  const taken=[{x:19,y:24,width:175,height:200},{x:194,y:24,width:125,height:156}];
  assert.deepEqual(clearPosition(item,box,taken),{x:194,y:180});
});
