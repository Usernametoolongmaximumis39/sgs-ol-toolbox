import {clamp} from './layouts.js';

// Reading the new geometry may constrain this same element (narrow windows,
// extra lines of text). Coalesce writes outside the observer's delivery loop.
// Callers still position the window synchronously on open or on a gesture.
export function observeSize(win,node,apply) {
  if (!win.ResizeObserver) return;
  let frame, closed=false;
  const observer=new win.ResizeObserver(()=>{
    if (closed||frame!=null) return;
    frame=win.requestAnimationFrame(()=>{
      frame=null;
      if (!closed&&node.isConnected) apply();
    });
  });
  observer.observe(node);
  return {disconnect(){
    closed=true;
    observer.disconnect();
    if (frame!=null) win.cancelAnimationFrame(frame);
  }};
}

// Account layouts store normalized positions in the entire visual viewport.
// The expanded HUD is only a temporary obstacle. Moving, folding or resizing it
// should never rewrite an old position, or create a new undo step.
export function avoidHUD(desired,box,area,hud,edge=false,gap=8) {
  const {width:w,height:h}=box;
  const right=area.x+area.width,bottom=area.y+area.height;
  const contain=({x,y})=>({
    x:clamp(Math.round(x),area.x,Math.max(area.x,right-w)),
    y:clamp(Math.round(y),area.y,Math.max(area.y,bottom-h))
  });
  const base=contain(desired);
  if(!hud?.width||!hud.height||hud.right<=area.x||hud.left>=right||hud.bottom<=area.y||hud.top>=bottom)return base;
  const crosses=({x,y})=>x+w>hud.left-gap&&x<hud.right+gap&&y+h>hud.top-gap&&y<hud.bottom+gap;
  if(!crosses(base))return base;
  const candidates=[
    {x:base.x,y:Math.floor(hud.top-h-gap)},
    {x:base.x,y:Math.ceil(hud.bottom+gap)},
    ...edge?[{x:area.x,y:base.y},{x:right-w,y:base.y}]:[
      {x:Math.floor(hud.left-w-gap),y:base.y},
      {x:Math.ceil(hud.right+gap),y:base.y}
    ]
  ];
  let best=base,distance=Infinity;
  for(const point of candidates) {
    const possible=contain(point);
    if(crosses(possible))continue;
    const delta=Math.hypot(possible.x-base.x,possible.y-base.y);
    if(delta<distance){best=possible;distance=delta;}
  }
  return best;
}

export function observeHUD({win,scope,shell},reposition) {
  const host=shell.host;
  let frame,last;
  const read=()=>host.getBoundingClientRect();
  const update=()=>{
    frame=null;
    if(scope.closed)return;
    const box=read();
    if(last&&['x','y','width','height'].every(k=>last[k]===box[k]))return;
    last=box;
    reposition();
  };
  const schedule=()=>{if(frame==null)frame=win.requestAnimationFrame(update);};
  const resize=win.ResizeObserver&&new win.ResizeObserver(schedule);
  resize?.observe(host);
  const style=new win.MutationObserver(schedule);
  style.observe(host,{attributes:true,attributeFilter:['data-collapsed','data-edge-fixed','data-edge-hidden','style']});
  scope.listen(host,'transitionend',schedule);
  scope.add(()=>{style.disconnect();resize?.disconnect();if(frame!=null)win.cancelAnimationFrame(frame);});
}
