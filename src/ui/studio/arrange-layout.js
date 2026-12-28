import {clamp} from './layouts.js';
import {boundsFor,overlap} from './floating-geometry.js';
import {avoidHUD} from './placement.js';

// All coordinates in a draft are visual viewport CSS pixels. A browser can
// be zoomed and its visual viewport need not start at the document origin.
const right=r=>r.x+r.width;
const bottom=r=>r.y+r.height;
const point=(x,y)=>({x,y});
export const moved=(a,b)=>Math.abs(a.x-b.x)>=.5||Math.abs(a.y-b.y)>=.5;
export function project(item,at,area,hud){
  if(item.locked)return point(item.x,item.y);
  const b=item.kind==='float'?boundsFor(area):area;
  const endX=Math.max(b.x,right(b)-item.width),endY=Math.max(b.y,bottom(b)-item.height);
  const x=item.edge?(at.x>=b.x+(endX-b.x)/2?endX:b.x):clamp(Math.round(at.x),b.x,endX);
  const y=clamp(Math.round(at.y),b.y,endY);
  return item.kind==='float'?point(x,y):avoidHUD({x,y},item,b,hud,item.edge);
}

function nearest(value,candidates,threshold){
  let match=value,delta=threshold;
  for(const target of candidates){
    const d=Math.abs(target-value);
    if(d<=delta){match=target;delta=d;}
  }
  return match;
}

// Prioritize aligned edges and a small gap between adjacent windows.
// Snapping is purely visual until Apply, and Alt bypasses it on desktop.
export function align(item,at,area,hud,others,threshold=10){
  if(!threshold||item.locked)return project(item,at,area,hud);
  const x=[area.x,right(area)-item.width],y=[area.y,bottom(area)-item.height];
  for(const rect of [hud,...others]){
    if(rect.id===item.id)continue;
    x.push(rect.x,right(rect)-item.width,rect.x-8-item.width,right(rect)+8);
    y.push(rect.y,bottom(rect)-item.height,rect.y-8-item.height,bottom(rect)+8);
  }
  return project(item,point(nearest(at.x,x,threshold),nearest(at.y,y,threshold)),area,hud);
}

const title=r=>({...r,height:Math.min(38,r.height)});
const padded=r=>({x:r.x-6,y:r.y-6,width:r.width+12,height:r.height+12});
export function obstruction(items,hud){
  const occupied=[hud],collisions=new Set();
  for(const item of items){
    for(const earlier of occupied)if(overlap(earlier,item)>1){
      collisions.add(item.id);
      if(earlier!==hud)collisions.add(earlier.id);
    }
    occupied.push(item);
  }
  return collisions;
}

// Greedy placement on actual window bounds. Try the corners of every shelf,
// price overlap first (especially a covered title), and reserve the middle
// of the table when possible. No window is hidden or shrunk to make it fit.
export function organize(area,hud,items){
  const occupied=[hud,...items.filter(item=>item.locked)];
  const sorted=items.filter(item=>!item.locked).sort((a,b)=>
    Number(b.edge)-Number(a.edge)||b.width*b.height-a.width*a.height);
  const middle={x:area.x+.24*area.width,y:area.y+.14*area.height,width:.52*area.width,height:.72*area.height};
  const positions=new Map();
  for(const item of sorted){
    const {width:w,height:h}=item;
    const startX=area.x+8,endX=right(area)-w-8;
    const startY=area.y+8,endY=bottom(area)-h-8;
    const xs=new Set([startX,endX,item.x]),ys=new Set([startY,endY,item.y]);
    const obstacles=occupied.map(box=>({box,bar:title(box),buffer:padded(box)}));
    for(const box of occupied){
      for(const x of [box.x-w-8,right(box)+8])if(x>=area.x&&x+w<=right(area))xs.add(x);
      for(const y of [box.y-h-8,bottom(box)+8,box.y+42])if(y>=area.y&&y+h<=bottom(area))ys.add(y);
    }
    const size=Math.max(1,w*h);
    let best=Infinity,selected=point(item.x,item.y);
    for(const x of xs)for(const y of ys){
      const p=project(item,{x,y},area,hud);
      const frame={...p,width:w,height:h},bar=title(frame);
      const central=overlap(middle,frame)/size;
      const edgeDistance=Math.min(Math.abs(startX-p.x),Math.abs(p.x-endX),Math.abs(startY-p.y),Math.abs(p.y-endY));
      let score=central*400+edgeDistance/Math.max(area.width,area.height)*18+
        Math.hypot(p.x-item.x,p.y-item.y)/Math.max(area.width,area.height);
      for(const blocker of obstacles){
        score+=overlap(frame,blocker.box)/size*1e5;
        if(overlap(bar,blocker.bar)>0)score+=1e6;
        if(overlap(frame,blocker.buffer)>0)score+=15;
        if(score>best)break;
      }
      if(score<best){best=score;selected=p;}
    }
    occupied.push({...item,...selected});
    positions.set(item.id,selected);
  }
  return items.map(i=>positions.has(i.id)?{...i,...positions.get(i.id)}:i);
}

export function draftHistory(original){
  let state=original;
  const previous=[],future=[];
  const changed=(item,before)=>item.locked!==before.locked||moved(item,before);
  const swap=(from,to)=>{
    if(!from.length)return state;
    to.push(state);
    return state=from.pop();
  };
  return {
    get items(){return state;},
    get changes(){return state.filter((item,i)=>changed(item,original[i]));},
    get canUndo(){return previous.length>0;},get canRedo(){return future.length>0;},
    get undoLock(){return previous.at(-1)?.some((item,i)=>item.locked!==state[i].locked);},
    get redoLock(){return future.at(-1)?.some((item,i)=>item.locked!==state[i].locked);},
    toggleLock(id){
      return this.update(state.map(item=>item.id===id&&item.lockable?{...item,locked:!item.locked}:item));
    },
    update(next){
      if(next.length!==state.length||next.some((item,i)=>{
        const before=state[i];
        return item.id!==before.id||item.lockable!==before.lockable||
          item.locked!==before.locked&&(!before.lockable||typeof item.locked!=='boolean')||
          (before.locked||item.locked)&&moved(item,before);
      }))return false;
      if(!next.some((item,i)=>changed(item,state[i])))return false;
      previous.push(state);
      if(previous.length>50)previous.shift();
      future.length=0;
      state=next;return true;
    },
    // A rotation or browser resize does not count as an edit. Rebase the
    // same operations against the real, resized windows. Keep undo/redo.
    rebase(latest,remap){
      if(latest.length!==original.length||latest.some((item,i)=>item.id!==original[i].id||
        item.host!==original[i].host||item.grouped!==original[i].grouped||
        item.locked!==original[i].locked||item.lockable!==original[i].lockable))return false;
      const convert=items=>items.map((row,i)=>{
        const basis=latest[i];
        // A move may precede a lock or follow an unlock. Project that move
        // without either lock, then restore the lock of this history step.
        const position=moved(row,original[i])?remap(row,{...basis,locked:false}):null;
        return {...basis,...position,locked:row.locked};
      });
      state=convert(state);
      for(const stack of [previous,future])for(let i=0;i<stack.length;i++)stack[i]=convert(stack[i]);
      original=latest;
      return true;
    },
    undo:()=>swap(previous,future),redo:()=>swap(future,previous)
  };
}
