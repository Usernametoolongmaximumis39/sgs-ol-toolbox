import test from 'node:test';
import assert from 'node:assert/strict';
import {noticePosition} from '../src/ui/notice-position.js';

const area={left:0,top:0,right:1024,bottom:560};
const body={left:582,right:1002,top:8,bottom:552};
const size={width:452,height:44};
test('notifications keep the familiar baseline when no control is in the way',()=>{
  assert.deepEqual(noticePosition(area,size,[]),{x:286,y:494});
  assert.deepEqual(noticePosition(area,size,[],true),{x:286,y:22});
});
test('move to the nearest clear side and honor explicit top messages',()=>{
  for(const first of [false,true]){
    const p=noticePosition(area,size,[body],first);
    assert.equal(p.x+size.width,body.left-8);assert.equal(p.y,first?22:494);
    const left={left:22,right:442,top:8,bottom:552};
    const q=noticePosition(area,size,[left],first);
    assert.equal(q.x,left.right+8);assert.equal(q.y,first?22:494);
  }
});
test('where every horizontal position covers the panel, protect the buttons',()=>{
  const view={left:50,top:70,right:370,bottom:570};
  const protectedRows=[{...view,top:490,primary:true},{...view,bottom:155,primary:true}];
  const p=noticePosition(view,{width:300,height:55},[view,...protectedRows]);
  assert(p.x>=58&&p.x+300<=362);assert(p.y>155&&p.y+55<490);
});
test('a second floating window can push a message to the free top of the board',()=>{
  const row={left:5,right:572,top:425,bottom:537};
  const p=noticePosition(area,size,[body,row]);
  assert(p.y+size.height<row.top&&p.x+size.width<body.left);
});
