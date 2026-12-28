import test from 'node:test';
import assert from 'node:assert/strict';
import {fitWindowSlot} from '../src/ui/studio/window-fit.js';
import {windowSlot} from '../src/ui/studio/layouts.js';
import {menuBox} from '../src/ui/studio/window-menu.js';

const names=['deck','assets','results','ledger'];
const layout=(side=.04,width=200)=>Object.fromEntries(names.map((id,i)=>
  [id,{open:true,x:side,y:[.08,.38,.62,.92][i],width,foreign:{order:i}}]));
const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
const bounds=(width,height)=>({x:8,y:12,width,height});
const hit=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;

test('small landscape uses a second column only while the original stack is unreadable',()=>{
  for(const side of [.04,.96])for(const width of [200,228,244,280,320,480]){
    const items=layout(side,width);
    const original=structuredClone(items);
    const large=bounds(1560,952);
    for(const key of names)assert.deepEqual(fitWindowSlot(key,large,items),windowSlot(key,large,items));
    for(const [w,h] of [[844,390],[667,375],[568,320],[812,280],[408,374],[390,568],[320,568],[248,560]]){
      const area=bounds(w,h),all=[];
      const hud=rect(area.x+area.width-154,area.y+24,154,41);
      for(const key of names){
        const slot=fitWindowSlot(key,area,items,hud),r=rect(slot.x,slot.y,slot.width,slot.height);
        assert.equal(slot.columns,w>=408?2:1);
        assert(r.left>=area.x&&r.top>=area.y&&r.right<=area.x+w&&r.bottom<=area.y+h);
        assert(slot.width>=200&&slot.width<=width&&slot.height>=95,JSON.stringify({w,h,width,side,slot}));
        for(const other of [hud,...all])assert(!hit(r,other));
        all.push(r);
      }
    }
    assert.deepEqual(items,original);
  }
});

test('mixed widths and a detached window keep their own size and location when space permits',()=>{
  const items=layout();
  items.deck.width=284;items.ledger.width=250;
  const small=bounds(1160,358);
  for(const key of names)assert.equal(fitWindowSlot(key,small,items).width,items[key].width);
  items.results.x=.86;
  assert.deepEqual(fitWindowSlot('results',small,items),windowSlot('results',small,items));
  for(const key of ['deck','assets','ledger'])assert(fitWindowSlot(key,small,items).x<440);
  items.ledger.edge=true;
  assert.deepEqual(fitWindowSlot('ledger',small,items),windowSlot('ledger',small,items));
});

test('narrow portrait merges an overlapping pair of columns without changing the selected layout',()=>{
  const view=bounds(320,654),items=layout(.04,244);
  items.results.x=.54;items.ledger.x=.56;
  const slots=names.map(key=>fitWindowSlot(key,view,items));
  for(let i=1;i<slots.length;i++)assert(slots[i].y>slots[i-1].y+slots[i-1].height);
  assert(slots.every(s=>s.columns===1&&s.x===slots[0].x));
});

test('the window popup stays reachable, without covering the second click on its title',()=>{
  for(const [w,h] of [[1440,812],[568,320],[320,214],[248,180]])for(const y of [0,.32,.5,.85,1])for(const x of [0,.5,1]){
    const area=bounds(w,h),header=rect(area.x+x*(w-200),area.y+y*(h-44),200,44);
    const width=214,height=188;
    const p=menuBox(header,width,height,area),box=rect(p.left,p.top,width,Math.min(p.maxHeight,height));
    assert(!hit(box,header));
    assert(box.width>=200&&box.height>=44);
    assert(box.left>=area.x&&box.top>=area.y&&box.right<=area.x+w&&box.bottom<=area.y+h);
  }
});
