import {asPoint,asRatio,boundsFor,landing,overlap as area,protectPicker} from './floating-geometry.js';

const deskItems=win=>[...win.document.querySelectorAll('[data-sgs-toolbox^="widget-"],[data-sgs-toolbox^="bar-"],[data-sgs-toolbox^="rail-"]')]
  .filter(n=>!n.hidden&&!n.hasAttribute('data-st-temporary-hide')).map(n=>n.getBoundingClientRect());

// Only a group action packs folded titles. A single collapse keeps the
// title exactly where it was. On phones the open HUD may cover the entire
// screen, so reserve its compact toolbar and use the space below it.
function foldedSpace(box,b,hud){
  const left=hud.x-b.x,right=b.x+b.width-hud.x-hud.width;
  const narrow=Math.max(left,right)<box.width+6;
  const top=narrow&&hud.height>b.height*.6?{x:hud.x,y:hud.y,width:hud.width,height:Math.min(hud.height,46)}:hud;
  return {left,right,narrow,top};
}
function foldedGap(box,b,{narrow,top},count){
  if(!narrow||count<2)return 6;
  const above=Math.max(0,top.y-b.y),below=Math.max(0,b.y+b.height-top.y-top.height);
  // Compress the space *between* strips before allowing any overlap.
  // Their hit targets and readable labels keep their original size.
  for(let gap=6;gap>0;gap--){
    const height=box.height+gap;
    if(Math.floor(above/height)+Math.floor(below/height)>=count)return gap;
  }
  return 0;
}
export function foldedPosition(box,b,hud,obstacles,count=1){
  const space=foldedSpace(box,b,hud),{left,right,narrow,top}=space;
  const gap=foldedGap(box,b,space,count);
  const clamp=(x,y)=>asPoint(asRatio(x,y,box,b),box,b);
  const start=clamp(left>=right?hud.x-box.width-10:hud.x+hud.width+10,
    narrow?top.y+top.height+gap:hud.y);
  const xs=new Set([start.x,b.x,b.x+b.width-box.width]);
  const ys=new Set([start.y,b.y,b.y+b.height-box.height]);
  const blocks=[top,...obstacles].map(rect=>{
    xs.add(rect.x-box.width-gap);xs.add(rect.x+rect.width+gap);
    ys.add(rect.y-box.height-gap);ys.add(rect.y+rect.height+gap);
    return {x:rect.x-gap,y:rect.y-gap,width:rect.width+gap*2,height:rect.height+gap*2};
  });
  let best=start,cost=Infinity;
  for(const x of xs)for(const y of ys){
    const point=clamp(x,y),candidate={...point,width:box.width,height:box.height};
    const overlap=blocks.reduce((sum,other)=>sum+area(candidate,other),0);
    const score=overlap*1000+Math.abs(point.x-start.x)*12+Math.abs(point.y-start.y);
    if(score<cost){cost=score;best=point;}
  }
  return best;
}

export function packFolded(ctx,windows,selected,follow=false){
  if(!selected.size)return;
  const {win,viewport,shell}=ctx,b=boundsFor(viewport(win)),hud=shell.host.getBoundingClientRect();
  const obstacles=deskItems(win);
  const targets=[];
  for(const {id,frame} of windows.values()){
    if(frame.host.hidden)continue;
    if(frame.minimized&&selected.has(id)&&frame.canStack)targets.push(frame);
    else obstacles.push(frame.host.getBoundingClientRect());
  }
  for(const frame of targets){
    const box=frame.host.getBoundingClientRect();
    const point=foldedPosition(box,b,hud,obstacles,targets.length);
    frame.stack(point,follow);
    obstacles.push({...point,width:box.width,height:box.height});
  }
}

// A preset restored as a column of folded titles has no meaningful full
// layout yet. On “全部展开” use free space for the tallest panels first.
// Existing full layouts, individual expansions, locks and exact user
// positions remain untouched. No preference is written here.
export function spreadFolded(ctx,windows){
  const {win,viewport,shell}=ctx,b=boundsFor(viewport(win)),hud=shell.host.getBoundingClientRect();
  const room=Math.max(hud.x-b.x,b.x+b.width-hud.x-hud.width),obstacles=deskItems(win);
  const targets=[];
  for(const {frame} of windows.values()){
    if(frame.host.hidden)continue;
    const box=frame.host.getBoundingClientRect();
    if(frame.fromStrip&&frame.canStack&&!frame.fixed&&room>=box.width+12)targets.push({frame,box});
    else obstacles.push(box);
  }
  targets.sort((a,b)=>b.box.height-a.box.height);
  for(const {frame,box} of targets){
    const point=asPoint(landing(box,b,hud,obstacles),box,b);
    frame.offset(point,true);
    obstacles.push({...point,width:box.width,height:box.height});
  }
  avoidCollisions(ctx,windows,null,true);
}

// Five samples across the draggable part of the title, plus a point near the
// first letter. An exposed stretch of empty space isn't a useful identifier.
function points(box){
  const width=Math.max(20,Math.min(box.width-12,box.handle||box.width*.64));
  const y=box.y+Math.min(22,box.height*.5);
  const samples=[.10,.30,.50,.70,.90].map(f=>[box.x+(box.inset??10)+width*f,y,f===.5?'center':'']);
  samples.push([box.x+(box.lead||Math.min(44,width*.4)),y,'label']);
  return samples;
}
function readable(samples){
  return samples.length>=3&&samples.some(p=>p[2]==='label')&&samples.some(p=>p[2]==='center');
}
function covers(box,[x,y]){
  return x>=box.x&&x<box.x+box.width&&y>=box.y&&y<box.y+box.height;
}
function exposed(box,above){
  return points(box).filter(point=>!above.some(blocker=>covers(blocker,point)));
}

// Keep all usable anchors fixed on rotation. Move a new panel only when its
// proposed placement would make a title hard to grab. Locked windows and
// explicit drops bypass this function. Never write the offset to preferences.
export function alternatePosition(box,bounds,above,below,newWindow=false){
  const first=exposed(box,above);
  const usable=readable(first);
  // Never rearrange a usable window on rotation except when this would
  // cover a locked or hand-placed title that had higher user priority.
  if(!newWindow&&usable&&!below.some(other=>other.priority>box.priority))return;
  const anchors=[],cover=above.slice();
  for(const other of below){
    const visible=exposed(other,cover);
    if(readable(visible)&&(newWindow||!usable||other.priority>box.priority))anchors.push(visible);
    cover.push(other);
  }
  const blocked=position=>anchors.reduce((count,points)=>
    count+Number(!readable(points.filter(point=>!covers(position,point)))),0);
  const initial=Number(!usable)+blocked(box);
  if(!initial)return;
  // On first placement the HUD is the sole window above us. Keep the
  // picker clear unless it would make another panel unreachable on a
  // narrow display. A partial overlap is preferable to a lost title.
  const hasPanels=newWindow&&below.some(other=>other.handle);
  const clearHud=newWindow&&above[0]&&!area(box,above[0])&&protectPicker(box,bounds,above[0],hasPanels);

  const xs=new Set([box.x,bounds.x,bounds.x+bounds.width-box.width]);
  const ys=new Set([box.y,bounds.y,bounds.y+bounds.height-box.height]);
  for(const other of cover){
    xs.add(other.x);xs.add(other.x-box.width-8);xs.add(other.x+other.width+8);
    // A wide title can still be reached if the following window cascades
    // past its centre when two columns don't quite fit on a tablet.
    if(other.handle)xs.add(other.x+Math.ceil(other.handle*.5)+18);
    ys.add(other.y);ys.add(other.y-box.height-8);ys.add(other.y+other.height+8);
    ys.add(other.y+50);ys.add(other.y-50);
  }
  let best,cost=Infinity;
  const seen=new Set();
  for(const x of xs)for(const y of ys){
    const point=asPoint(asRatio(x,y,box,bounds),box,bounds),key=point.x+','+point.y;
    if(seen.has(key))continue;
    seen.add(key);
    const candidate={...box,...point};
    const own=exposed(candidate,above);
    if(!readable(own))continue;
    const lost=blocked(candidate);
    if(lost>=initial)continue;
    // Avoid creating a new obstruction to solve an existing one. When room
    // is limited prefer a short cascade, with each title still reachable.
    const overlap=cover.reduce((total,other)=>total+area(candidate,other),0);
    const touched=anchors.reduce((total,points)=>total+points.filter(p=>covers(candidate,p)).length,0);
    const distance=Math.hypot(point.x-box.x,point.y-box.y);
    const overHud=clearHud&&area(candidate,above[0])?1:0;
    if(overHud&&!hasPanels)continue;
    const score=lost*1e8+overHud*1e7+(6-own.length+touched)*1e5+overlap+distance*40;
    if(score<cost){cost=score;best=point;}
  }
  return best;
}

function boxFor(frame,exact=false){
  const box=frame.host.getBoundingClientRect();
  const title=frame.host.shadowRoot.querySelector('.st-float-title');
  const handle=title?.getBoundingClientRect();
  const label=title?.querySelector('span')?.getBoundingClientRect();
  return {x:box.x,y:box.y,width:box.width,height:box.height,
    handle:handle?.width,inset:exact&&handle?handle.left-box.left:undefined,
    lead:label?.width?label.left-box.left+Math.min(6,label.width*.5):0,
    priority:frame.fixed?2:frame.handPlaced?1:0};
}

// The original target usually has exactly the group's coordinates. On a
// menu split, avoid hiding the remaining pages under their former host.
// An explicit tear-off follows the pointer and does not use this offset.
export function clearOnSplit(ctx,windows,frame,peer){
  if(!peer||frame.fixed)return;
  const box=boxFor(frame),other=boxFor(peer);
  if(readable(exposed(other,[box])))return;
  const bounds=boundsFor(ctx.viewport(ctx.win)),above=[ctx.shell.host.getBoundingClientRect()];
  const bench=ctx.workbench?.rect();
  if(bench)above.push(bench);
  const below=[other];
  for(const {frame:next} of windows.values()){
    if(next!==frame&&next!==peer&&!next.host.hidden)below.push(boxFor(next));
  }
  // On a phone the HUD might occupy the whole display. A cascade with
  // both titles visible is still preferable to completely stacking them.
  const point=alternatePosition(box,bounds,above,below.concat(deskItems(ctx.win)),true)
    ||alternatePosition(box,bounds,[],[other],true);
  if(point){
    frame.offset(point);
    frame.arrange();
  }
}
// On rotation a tall window can wall off an entire column. If the lower
// title has no free position, try moving just one automatic window above
// it. Accept only a placement that keeps every other usable title intact.
export function clearHiddenTitle(index,boxes,bounds,canMove,others=[]){
  const visible=(list,i)=>readable(exposed(list[i],list.slice(0,i)));
  const hidden=boxes[index];
  if(visible(boxes,index))return;
  for(let j=index-1;j>0;j--){
    const cover=boxes[j];
    if(!canMove(j)||!points(hidden).some(p=>covers(cover,p)))continue;
    if(!readable(exposed(hidden,boxes.slice(0,index).filter(rect=>rect!==cover))))continue;
    const point=alternatePosition(cover,bounds,boxes.slice(0,j),boxes.slice(j+1).concat(others),true);
    if(!point)continue;
    const next=boxes.slice();next[j]={...cover,...point};
    if(visible(next,index)&&next.every((_,i)=>i<=j||!visible(boxes,i)||visible(next,i)))return {j,point};
  }
}

// Grade the part the player can actually use. A single exposed scanline
// through the middle of a clipped name does not make the title readable.
function titleRoom(box,above){
  const clear=exposed(box,above);
  if(!readable(clear))return 0;
  for(const [x,y,kind] of clear){
    if(!kind)continue;
    if(above.some(rect=>covers(rect,[x,y-8])||covers(rect,[x,y+8])))return 0;
  }
  const controls=[box.x+17,box.x+box.width-18,box.x+box.width-50];
  if(box.height>60)controls.push(box.x+box.width-83);
  return controls.some(x=>above.some(rect=>covers(rect,[x,box.y+20])))?1:2;
}
// A crowded single column can still expose all headers by cascading in
// paint order. Keep unrelated, locked and ordinary windows as fixed anchors.
// Accept only a strict improvement over the primary free-space placement.
function cascadeTitles(original,boxes,bounds,movable){
  const grades=list=>list.slice(1).map((box,i)=>titleRoom(box,list.slice(0,i+1)));
  const previous=grades(boxes);
  if(previous.every(grade=>grade===2))return;
  const involved=new Set();
  for(let i=2;i<original.length;i++)for(let j=1;j<i;j++){
    if(titleRoom(original[i],[original[j]])<2){involved.add(i);involved.add(j);}
  }
  const canShift=i=>involved.has(i)&&movable(i);
  const next=boxes.slice(),bottom=bounds.y+bounds.height;
  for(let back=boxes.length-1;back>0;){
    if(!canShift(back)){back--;continue;}
    let front=back;
    while(front>1&&canShift(front-1))front--;
    const last=next[back+1],first=front>1?next[front-1]:null;
    const start=last?.y??bounds.y,end=first?.y??bottom;
    const index=i=>back-i+Number(!!last);
    const section=original.slice(front,back+1);
    const natural=6+Math.max(last?.height||0,...section.map(r=>r.height));
    let step=Math.min(natural,(end-start)/(index(front)+1));
    for(let i=back;i>=front;i--)if(index(i))step=Math.min(step,(bottom-start-original[i].height)/index(i));
    if(step>=36){
      const center=section.reduce((sum,box)=>sum+box.y,0)/section.length;
      let y=last?start:first?end-step*section.length:center-step*index(front)/2;
      for(let i=back;i>=front;i--)y=Math.min(y,bottom-original[i].height-step*index(i));
      for(let i=back;i>=front;i--)next[i]={...original[i],y:Math.round(Math.max(start,y)+step*index(i))};
    }
    back=front-1;
  }
  const improved=grades(next);
  if(previous.some((grade,i)=>grade&&!improved[i]))return;
  const score=values=>values.reduce((sum,value)=>sum+(value?values.length+value:0),0);
  if(score(improved)>score(previous))return next;
}
function inPaintOrder(windows){
  return [...windows.values()].filter(s=>!s.frame.host.hidden).reverse()
    .sort((a,b)=>Number(b.frame.host.style.zIndex)-Number(a.frame.host.style.zIndex));
}
// Only plugin windows participate. Looking at the desktop through an open
// HUD or a dialog must not make every page appear to be inaccessible.
export function coveredTitles(windows){
  const above=[],covered=[];
  for(const {id,frame} of inPaintOrder(windows)){
    const box=boxFor(frame,true);
    if(above.length&&!titleRoom(box,above))covered.push(id);
    above.push(box);
  }
  return covered;
}
// Two groups from different desktop columns can have identical positions
// in portrait. A tab switch must never run this pass. Use it only on a new
// screen size and for groups that the player has just opened from a preset.
export function recoverGroupTitles(ctx,windows,opened){
  const order=inPaintOrder(windows);
  if(order.length<2)return;
  const eligible=order.map(({id,frame})=>(!opened||opened.has(id))&&frame.host.hasAttribute('data-float-grouped')
    &&!frame.locked&&!frame.busy&&!frame.host.shadowRoot.activeElement?.matches('input,textarea,[contenteditable=true]'));
  if(!eligible.some(Boolean))return;
  const {win,shell,viewport}=ctx,bounds=boundsFor(viewport(win)),hud=shell.host.getBoundingClientRect();
  const panels=order.map(({frame})=>boxFor(frame,true));
  const boxes=[foldedSpace(panels[0],bounds,hud).top,...panels];
  const original=boxes.map(box=>({...box}));
  const others=deskItems(win),bench=ctx.workbench?.rect();
  if(bench)others.push(bench);
  const movable=i=>eligible[i-1];
  for(let i=2;i<boxes.length;i++){
    const current=boxes[i];
    // A title obscured solely by an open HUD is still at the right place
    // once the HUD closes. Don't move it in response to that transient UI.
    if(readable(exposed(current,boxes.slice(1,i))))continue;
    if(movable(i)){
      const point=alternatePosition(current,bounds,boxes.slice(0,i),boxes.slice(i+1).concat(others));
      if(point){Object.assign(current,point);continue;}
    }
    // The obscured frame may be locked. Move its blocker only if every
    // previously usable title remains available.
    const correction=clearHiddenTitle(i,boxes,bounds,movable,others);
    if(correction)Object.assign(boxes[correction.j],correction.point);
  }
  const result=cascadeTitles(original,boxes,bounds,movable)||boxes;
  for(let i=1;i<boxes.length;i++){
    const point=result[i];
    if(point.x!==original[i].x||point.y!==original[i].y)order[i-1].frame.offset(point);
  }
}
export function avoidCollisions(ctx,windows,newSession,onlyAuto=false){
  if(!windows.size||newSession?.frame.fixed)return;
  const {win,shell,viewport}=ctx,bounds=boundsFor(viewport(win));
  const hud=shell.host.getBoundingClientRect();
  const others=deskItems(win);
  const order=inPaintOrder(windows);
  if(newSession){order.splice(order.indexOf(newSession),1);order.unshift(newSession);}
  const above=[hud],below=order.map(s=>boxFor(s.frame)).concat(others);
  for(const {frame} of order){
    const box=below.shift();
    if(!frame.fixed&&(!onlyAuto||frame.canStack)){
      const point=alternatePosition(box,bounds,above,below,!!newSession);
      if(point){frame.offset(point,!!newSession);Object.assign(box,point);}
    }
    if(newSession)break;
    above.push(box);
  }
  if(newSession)return;
  const canMove=j=>order[j-1].frame.canStack&&!order[j-1].frame.fixed;
  for(let i=2;i<above.length;i++){
    const correction=clearHiddenTitle(i,above,bounds,canMove,others);
    if(!correction)continue;
    const {j,point}=correction;
    order[j-1].frame.offset(point);Object.assign(above[j],point);
  }
}
