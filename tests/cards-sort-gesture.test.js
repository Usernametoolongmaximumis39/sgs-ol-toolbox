import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createSortControls } from '../src/plugins/cards/sort-controls.js';

// Reproduce the missing stage move deterministically, independently of display
// refresh rate. Real browser events are exercised in tools/studio/source-sort.
class Surface {
  listeners = new Map();
  addEventListener(type, fn, options) {
    if (type === 'mousemove') assert.equal(options.passive,true);
    if (!this.listeners.has(type)) this.listeners.set(type,new Set());
    this.listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  send(type,event) { for (const fn of this.listeners.get(type)||[]) fn(event); }
  count(type='mousemove') { return this.listeners.get(type)?.size || 0; }
}

class Node {
  children = [];
  events = new Map();
  graphics = { clear(){}, drawRect(){} };
  size(width,height) { Object.assign(this,{width,height}); }
  pos(x,y) { Object.assign(this,{x,y}); }
  addChild(child) { this.children.push(child); child.parent=this; }
  on(type,owner,fn) { this.events.set(type,{owner,fn}); }
  off(type,owner,fn) { if (this.events.get(type)?.fn===fn) this.events.delete(type); }
  send(type,event) { this.events.get(type)?.fn(event); }
  destroy() { this.destroyed=true; this.events.clear(); }
}

function fixture(t,{degree=0,width=1000,height=800,scale=1}={}) {
  const scope=new ResourceScope(), settings=new Map(), canvas=new Surface(), win=new Surface();
  canvas.getBoundingClientRect=()=>({left:0,top:0,width,height});
  const stage=Object.assign(new Node(),{width:1000,height:800,canvasDegree:degree,mouseX:380,mouseY:552});
  const hand=Object.assign(new Node(),{parent:{},HandCardRect:{x:163},NORMAL_Y:32,
    globalToLocal(point){return {x:point.x/scale,y:(point.y-560)/scale}}});
  const Point=class {constructor(x,y){this.x=x;this.y=y}};
  Object.assign(win,{innerWidth:width,innerHeight:height,Laya:{Render:{canvas:{source:canvas}},stage,Point,Sprite:Node,Text:Node}});
  const context={scope,settings,window:win,ui:{nativeTheme:{palette:{},watch(){}}}};
  let sorts=0,locks=0;
  const controls=createSortControls(context,{sort(){sorts++},lock(){locks++}});
  assert.ok(controls.update(hand,null));
  const bar=hand.children[0], button=bar.children.find(node=>node.name==='number');
  const origin=()=>[bar.x,bar.y];
  const input=(type,dx=0,dy=0,extra={})=>({type,target:canvas,isTrusted:true,button:0,buttons:type==='mouseup'?0:1,
    timeStamp:type==='mousedown'?100:150,clientX:300+dx,clientY:500+dy,...extra});
  const stageEvent=nativeEvent=>({nativeEvent,target:button,stopPropagation(){}});
  const press=(extra={})=>bar.send('mousedown',stageEvent(input('mousedown',0,0,extra)));
  const move=(dx,dy=0,extra={})=>canvas.send('mousemove',input('mousemove',dx,dy,extra));
  const release=(dx=0,dy=0)=>{
    const event=stageEvent(input('mouseup',dx,dy));
    bar.send('mouseup',event); button.send('click',event);
  };
  const close=()=>{ controls.dispose(); scope.dispose(); };
  t.after(close);
  return {stage,controls,win,canvas,settings,origin,input,stageEvent,press,move,release,close,
    get actions(){return [sorts,locks]}};
}

test('a single dropped out-and-back move cannot be a sort or start a double click',t=>{
  const f=fixture(t),base=f.origin();
  for(let i=0;i<50;i++){
    f.press();
    assert.equal(f.canvas.count(),1);
    f.move(18);
    assert.deepEqual(f.origin(),[base[0]+18,base[1]]);
    f.move(0); f.release();
    assert.equal(f.canvas.count(),0);
    assert.deepEqual(f.origin(),base);
    assert.deepEqual(f.actions,[0,0]);
  }
  f.press(); f.move(3); f.release();
  assert.deepEqual(f.actions,[1,0]);
});

test('the native stage owns delivered movements, and unrelated or untrusted input has no effect',t=>{
  const f=fixture(t),base=f.origin();
  for(const extra of [{isTrusted:false},{target:{}},{sourceCapabilities:{firesTouchEvents:true}},{changedTouches:[{clientX:300,clientY:500}]}]){
    f.press(extra);
    assert.equal(f.canvas.count(),0);
    f.controls.hide();
  }
  const g=fixture(t);
  g.press();
  g.move(18,0,{target:{}});
  g.move(18,0,{isTrusted:false});
  assert.deepEqual(g.origin(),base);
  const input=g.input('mousemove',18);
  // A native transform can choose a different local point. The fallback
  // must not overwrite it when the DOM event later bubbles on the canvas.
  g.stage.mouseX+=11;
  g.stage.send('mousemove',g.stageEvent(input));
  g.canvas.send('mousemove',input);
  assert.deepEqual(g.origin(),[base[0]+11,base[1]]);
  g.release(18);
  assert.deepEqual(g.settings.get('nativeSortOffset'),{x:11,y:0});
});

test('supplemental movement respects CSS sizing, the game scale and quarter turns',t=>{
  for(const [degree,width,height,scale,dx,dy] of [
    [0,1000,800,1,20,10],[0,500,400,1.25,12.5,6.25],[90,800,1000,1,-10,20],
    [180,1000,800,1,-20,-10],[270,800,1000,1,10,-20],[-90,800,1000,1,10,-20],
    [90,400,500,1.5,-7.5,15],[270,1200,1500,1.5,22.5,-45],
  ]){
    const f=fixture(t,{degree,width,height,scale}),[x,y]=f.origin();
    f.press();
    f.move(dx,dy);
    const [movedX,movedY]=f.origin();
    assert.ok(Math.hypot(movedX-x-20,movedY-y-10)<1e-10,JSON.stringify({degree,width,height,scale}));
    f.release();
    assert.equal(f.canvas.count(),0);
    assert.deepEqual(f.actions,[0,0]);
  }
});

test('outside release, cancellation, focus loss, hand hiding and disposal stop following the pointer',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const finish of ['outside','blur','cancel','hover','hide','dispose']){
    const f=fixture(t),base=f.origin();
    f.press(); f.move(17,12);
    assert.equal(f.canvas.count(),1);
    if(finish==='outside'){
      f.win.send('pointerup',{isPrimary:true,pointerType:'mouse',button:0,target:{}});
      t.mock.timers.tick(55);
    }
    if(finish==='blur')f.win.send('blur',{});
    if(finish==='cancel')f.win.send('pointercancel',{isPrimary:true,pointerType:'mouse'});
    if(finish==='hover')f.move(111,0,{buttons:0});
    if(finish==='hide')f.controls.hide();
    if(finish==='dispose')f.close();
    assert.equal(f.canvas.count(),0,finish);
    const held=f.origin();
    if(finish==='cancel')assert.deepEqual(held,base);
    if(['outside','blur','hover'].includes(finish))assert.deepEqual(f.settings.get('nativeSortOffset'),{x:17,y:12});
    f.move(80,0);
    assert.deepEqual(f.origin(),held);
    assert.deepEqual(f.actions,[0,0]);
  }
});
