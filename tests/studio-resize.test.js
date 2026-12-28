import test from 'node:test';
import assert from 'node:assert/strict';
import {Settings} from '../src/core/storage.js';
import {createLayouts,WINDOW_HEIGHT} from '../src/ui/studio/layouts.js';
import {sizeLimits,sizeFrame} from '../src/ui/studio/window-size.js';

const view={x:36,y:15,width:1200,height:760};
function frame(side,x,y,width,height,hud,slot=view) {
  const box={x,y,width,height,right:x+width,bottom:y+height};
  return {box,side,limit:sizeLimits(box,view,slot,hud,side)};
}

test('the far corner stays still on either side including viewport offsets and a partial column',()=>{
  const start=frame(1,785,222,244,175,null,{y:180,height:267});
  const end=frame(-1,80,222,244,175);
  assert.deepEqual(sizeFrame(start,800,650),{x:785,y:222,width:451,height:225,across:true,down:true});
  assert.deepEqual(sizeFrame(end,-800,0),{x:36,y:222,width:288,height:175,across:true,down:false});
  const left=sizeFrame(start,-451,-211);
  assert.equal(left.width,200);
  assert.equal(left.height,96);
  assert.equal(left.x,785);assert.equal(left.y,222);
});

test('small diagonal drift does not silently pin the height or width of a compact window',()=>{
  const compact=frame(1,224,166,270,76.25);
  assert.deepEqual(sizeFrame(compact,118,-8),{x:224,y:166,width:388,height:76,across:true,down:false});
  assert.equal(sizeFrame(compact,-10,0,true).down,false);
  assert.equal(sizeFrame(compact,0,1,true).down,true);
  assert.equal(sizeFrame(compact,3,215).across,false);
  assert.equal(sizeFrame({...compact,fixed:null},0,215).down,false);
  const tight=frame(1,82,692,202,82);
  assert.equal(sizeFrame(tight,0,41).down,false);
});

test('neither handle grows under an adjacent HUD and moving away from it remains possible',()=>{
  const hud={left:798,top:114,width:300,height:500,right:1098,bottom:614};
  assert.equal(sizeFrame(frame(1,461,203,244,226,hud),185,0).width,329);
  assert.equal(sizeFrame(frame(-1,461,203,244,226,hud),-185,0).width,429);
  hud.left=45;hud.right=345;
  const left=sizeFrame(frame(-1,461,203,244,226,hud),-185,0);
  assert.equal(left.x,353);assert.equal(left.width,352);
  hud.top=499;hud.bottom=999;
  assert.equal(sizeFrame(frame(1,231,168,233,200,hud),0,215).height,323);
});

function data(item) {
  const raw={schema:1,manual:'battle',auto:true,links:{},layouts:{battle:{items:{deck:item}}}};
  let text=JSON.stringify(raw);
  const settings=new Settings({getItem:()=>text,setItem:(k,v)=>{text=v;}});
  const l=createLayouts({settings,owner:()=>'88001',mode:()=>'battle'});
  return {l,read:()=>JSON.parse(text).layouts.battle.items.deck};
}
test('user height is optional, reversible and independent of unknown layout fields',()=>{
  const before={x:.58,y:.31,width:224,unknown:{old:1},open:true};
  const {l,read}=data(before);
  assert.equal(l.update('deck',{[WINDOW_HEIGHT]:291,width:324,x:.42,y:.4}),true);
  assert.deepEqual(read(),{...before,width:324,x:.42,y:.4,[WINDOW_HEIGHT]:291});
  assert.equal(l.undo(),true);assert.deepEqual(read(),before);
  assert.equal(l.redo(),true);assert.equal(l.get('deck')[WINDOW_HEIGHT],291);
  assert.equal(l.update('deck',{[WINDOW_HEIGHT]:0}),true);
  assert.deepEqual(read(),{...before,width:324,x:.42,y:.4});
  assert.equal(l.update('deck',{[WINDOW_HEIGHT]:-1}),false);
});
test('a newer height representation is left intact without blocking ordinary moves',()=>{
  for(const value of [{next:1},'automatic',null,42]){
    const before={[WINDOW_HEIGHT]:value,width:288,open:true}, {l,read}=data(before);
    assert.equal(l.get('deck')[WINDOW_HEIGHT],null);
    assert.equal(l.update('deck',{[WINDOW_HEIGHT]:280,x:.33}),false);
    assert.equal(l.update('deck',{[WINDOW_HEIGHT]:0}),false);
    assert.deepEqual(read(),before);
    assert.equal(l.update('deck',{width:324,x:.32}),true);
    assert.deepEqual(read(),{...before,width:324,x:.32});
  }
});
