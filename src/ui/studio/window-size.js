import {WINDOW_HEIGHT} from './layouts.js';
import {arrows,text} from './controls.js';

// Resizing is a pixel operation. Store ratios only after the new width has
// reflowed the content. Give up space to the HUD only on the side we drag.
export function sizeLimits(box,bounds,slot,hud,side) {
  let left=bounds.x,right=left+bounds.width,bottom=Math.min(bounds.y+bounds.height,slot.y+slot.height);
  if(hud?.width&&hud.height){
    if(hud.bottom>box.y-8&&hud.top<box.bottom+8){
      if(hud.left>=box.right+8)right=Math.min(right,hud.left-8);
      if(hud.right<=box.x-8)left=Math.max(left,hud.right+8);
    }
    if(hud.right>box.x-8&&hud.left<box.right+8&&hud.top>=box.bottom+8)bottom=Math.min(bottom,hud.top-8);
  }
  return {
    width:Math.min(480,Math.floor(Math.max(box.width,side<0?box.right-left:right-box.x))),
    height:Math.min(8192,Math.floor(Math.max(box.height,bottom-box.y)))
  };
}

export function sizeFrame({box,limit,side,fixed},dx,dy,keys=false) {
  // Ignore slight diagonal drift when a user is only widening a window.
  const across=keys?dx!==0:Math.abs(dx)>=Math.max(4,Math.abs(dy)*.1);
  const down=fixed!==null&&(box.height>=96||dy>0)&&(keys?dy!==0:Math.abs(dy)>=Math.max(6,Math.abs(dx)*.1));
  const w=across?Math.min(limit.width,Math.max(200,Math.round(box.width+dx*side))):box.width;
  const h=down?Math.min(limit.height,Math.max(96,Math.round(box.height+dy))):box.height;
  const width=Math.round(w),height=Math.round(h);
  return {width,height,x:side<0?box.right-width:box.x,y:box.y,
    across:width!==Math.round(box.width),down:height>=96&&height!==Math.round(box.height)};
}

export function installSizing(ctx,key,dom,helpers) {
  const {ui,info,bindDrag,shell}=ctx;
  const {host,panel,body,menu,more}=dom;
  const {begin,valid,place,change,relative}=helpers;
  const {layouts}=info,{icon,action,el}=ui;
  const readout=el('span','iw-size');
  readout.hidden=true;readout.setAttribute('aria-hidden','true');
  const handles=[],stops=[];
  const fit=action('自动高度','resize',()=>{if(reset()){more.focus({preventScroll:true});}});
  fit.classList.add('iw-fit');
  menu.append(fit);
  panel.append(readout);
  function start(side){
    const state=begin();
    if(!state)return;
    const item=layouts.get(key),{box,bounds}=state;
    const hud=shell.host.getBoundingClientRect();
    const slot=ctx.slot(key,item,bounds,hud);
    return {...state,side,scroll:body.scrollTop,fixed:item[WINDOW_HEIGHT],
      limit:sizeLimits(box,bounds,slot,hud,side)};
  }
  function draw(s,frame){
    panel.style.maxHeight=s.limit.height+'px';
    panel.style.height=frame.height+'px';
    panel.style.width=frame.width+'px';
    host.style.left=frame.x+'px';
    host.style.top=frame.y+'px';
    readout.hidden=false;
    text(readout,frame.width+' × '+frame.height);
  }
  function commit(s,frame,auto=false){
    if(!auto&&!frame.across&&!frame.down)return false;
    const patch={};
    if(frame.across)patch.width=frame.width;
    const savedY=auto?helpers.restoreAuto(frame.y):undefined;
    if(auto)patch[WINDOW_HEIGHT]=0;
    else if(frame.down)patch[WINDOW_HEIGHT]=frame.height;
    // An ordinary horizontal drag leaves auto height intact. Measure the
    // resulting rows, using the room below the original top as the limit.
    panel.style.width=frame.width+'px';
    panel.style.maxHeight=Math.min(s.limit.height,auto||!frame.down&&!s.fixed?s.bounds.height*.8:Infinity)+'px';
    panel.style.height=auto||!frame.down&&!s.fixed?'':frame.height+'px';
    const box=host.getBoundingClientRect();
    const point=relative(frame.x-s.bounds.x,frame.y-s.bounds.y,box,s.bounds);
    if(frame.across)patch.x=point.x;
    // Width alone does not change the saved vertical preference. It would
    // otherwise load at a different top before the first cards arrive.
    if(frame.down||auto)patch.y=savedY??point.y;
    return change(patch);
  }
  function end(s,frame,auto=false){
    const ok=frame&&valid(s)&&commit(s,frame,auto);
    readout.hidden=true;
    place(ok?frame:null);
    if(!ok&&s.revision===layouts.status().revision)body.scrollTop=s.scroll;
    return ok;
  }
  function reset(){
    const s=start(1);
    if(s?.fixed)return end(s,sizeFrame(s,0,0),true);
  }
  for(const side of [1,-1]){
    const grip=icon((side>0?'右':'左')+'下角 · 拖动或用方向键调整大小，双击或按 Home 自动高度','resize',e=>{
      if(!e.detail)reset();
    });
    grip.className=side>0?'iw-resize':'iw-resize-start';
    panel.append(grip);handles.push(grip);
    const frame=(s,e)=>sizeFrame(s,e.clientX-s.x,e.clientY-s.y);
    stops.push(bindDrag({node:grip,source:key,handle:'xy',onStart:()=>start(side),onMove(s,e){
      if(!valid(s))return;
      helpers.freeze();draw(s,frame(s,e));
    },onEnd(s,e,keep){
      end(s,keep?frame(s,e):null);
    }}));
    grip.ondblclick=reset;
    grip.onkeydown=e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      if(e.key==='Home'){e.preventDefault();reset();return;}
      const d=arrows(e);
      if(!d)return;
      const s=start(side);
      if(s)end(s,sizeFrame(s,...d,true));
    };
  }
  return {
    update(item){
      for(const grip of handles)grip.hidden=item.locked;
      fit.hidden=item.locked||!item[WINDOW_HEIGHT];
    },
    stop(){for(const fn of stops)fn();readout.hidden=true;}
  };
}
