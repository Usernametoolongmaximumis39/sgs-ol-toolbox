import {clamp} from './layouts.js';

export const dimensions = {minWidth:248, maxWidth:420, minHeight:132};
export function boundsFor(view) {
  const pad=Math.min(8,Math.max(0,(view.width-dimensions.minWidth)/2),Math.max(0,(view.height-dimensions.minHeight)/2));
  return {x:view.x+pad,y:view.y+pad,width:Math.floor(view.width-2*pad),height:Math.floor(view.height-2*pad)};
}

export function asRatio(left,top,box,bounds) {
  return {x:clamp((left-bounds.x)/Math.max(1,bounds.width-box.width)),
    y:clamp((top-bounds.y)/Math.max(1,bounds.height-box.height))};
}

export function asPoint(position,box,bounds) {
  return {x:Math.round(bounds.x+position.x*Math.max(0,bounds.width-box.width)),
    y:Math.round(bounds.y+position.y*Math.max(0,bounds.height-box.height))};
}

// A folded or component view can sit lower or farther right than the
// full-size panel. Keep the original x/y as the full panel's projection.
// Only remember the extra distance when that projection actually clips it.
const origin={width:0,height:0};
export const anchorPoint=(anchor,bounds)=>asPoint(anchor,origin,bounds);
export function viewAnchor(point,full,box,bounds){
  const projected=asPoint(full,box,bounds);
  if(projected.x===point.x&&projected.y===point.y)return null;
  return asRatio(point.x,point.y,origin,bounds);
}
const basis=state=>[state.x,state.y,state.width,state.height];
const knownAnchor=anchor=>anchor?.version===1&&Array.isArray(anchor.base)&&anchor.base.length===4&&
  [anchor.x,anchor.y].every(value=>Number.isFinite(value)&&value>=0&&value<=1)&&
  Object.keys(anchor).every(key=>['version','base','x','y'].includes(key));

// A narrow viewport can leave no room in one direction. Moving along the
// other axis must not overwrite the original position or the unclipped size.
export function afterMove(previous,left,top,box,bounds,dx=true,dy=true) {
  const next=asRatio(left,top,box,bounds);
  if(Number.isFinite(previous?.x)&&(!dx||box.width>=bounds.width))next.x=previous.x;
  if(Number.isFinite(previous?.y)&&(!dy||box.height>=bounds.height))next.y=previous.y;
  return next;
}

export function afterResize(state,fit,box,dx,dy,bounds){
  const {minWidth,maxWidth,minHeight}=dimensions;
  const width=dx&&(dx<0||box.width<bounds.width)
    ?clamp(Math.round(box.width+dx),minWidth,maxWidth):state.width;
  const height=dy&&(dy<0||box.height<bounds.height)
    ?clamp(Math.round(box.height+dy),minHeight,Math.max(bounds.height,minHeight)):state.height;
  const visible={width:Math.min(width,bounds.width),height:Math.min(height??fit,bounds.height)};
  return {width,height,...afterMove(state,box.x,box.y,visible,bounds,width!==state.width,height!==state.height)};
}

export function overlap(a,b){
  const dx=Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x));
  const dy=Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));
  return dx*dy;
}

export function protectPicker(box,bounds,hud,hasPanels){
  // On a narrow tablet, keeping a second full panel beside the HUD can
  // make an existing panel unreachable. Allow cascading in that case.
  return !hasPanels||bounds.width>=hud.width+2*box.width+24;
}

// Prefer space beside the toolbox. Only use the centre of the table when
// both sides are occupied. Never stack title bars at the same position.
export function landing(box,bounds,hud,obstacles,hasPanels=false) {
  const protect=protectPicker(box,bounds,hud,hasPanels);
  const candidates=[
    [hud.x-box.width-12,hud.y],[hud.x+hud.width+12,hud.y],
    [bounds.x,hud.y],[bounds.x+bounds.width-box.width,hud.y]
  ];
  if(protect)candidates.push([hud.x,hud.y+hud.height+12],[hud.x,hud.y-box.height-12]);
  for(const v of obstacles) candidates.push(
    [v.x,v.y+v.height+10],[v.x,v.y-box.height-10],[v.x-box.width-10,v.y],[v.x+v.width+10,v.y],
    [v.x+26,v.y+38],[v.x-26,v.y+38]
  );
  for(const x of [bounds.x,bounds.x+bounds.width-box.width]) {
    candidates.push([x,bounds.y],[x,bounds.y+bounds.height-box.height]);
  }
  let best=Infinity,result,clearHud=false;
  for(const [x,y] of candidates){
    const normalized=asRatio(x,y,box,bounds);
    const frame={...asPoint(normalized,box,bounds),width:box.width,height:box.height};
    const title={...frame,height:38};
    // The next action often lives in the same picker that opened this
    // window. Keep the entire HUD clickable whenever there is room.
    const covered=overlap(frame,hud);
    if(clearHud&&covered)continue;
    if(protect&&!covered&&!clearHud){clearHud=true;best=Infinity;}
    let cost=covered*1.8+overlap(title,hud)*8;
    for(const o of obstacles){
      const otherTitle={x:o.x,y:o.y,width:o.width,height:Math.min(38,o.height)};
      cost+=overlap(frame,o)+overlap(title,otherTitle)*16;
    }
    if(cost<best){best=cost;result=normalized;}
    if(!cost)break;
  }
  return result;
}

export function preferences(ctx,id,category,owner) {
  const {settings,shell}=ctx;
  const key='studio.floating.v1:'+owner+':'+category+':'+id;
  const fallbackWidth=clamp(parseFloat(shell.host.style.width)||280,dimensions.minWidth,dimensions.maxWidth);
  let raw,readOnly=false,warned=false,lastRaw=null;
  const read=()=>settings.storage?.getItem?.(settings.prefix+key)??null;
  if(owner) try {
    lastRaw=read();
    if(lastRaw!=null)raw=JSON.parse(lastRaw);
    if(raw!==undefined&&(raw?.schema!==1||Array.isArray(raw)))readOnly=true;
  } catch {readOnly=true;}
  const stored=readOnly?{}:raw||{};
  const number=(field,min,max,fallback)=>Number.isFinite(stored[field])?clamp(stored[field],min,max):fallback;
  const initial={width:number('width',dimensions.minWidth,dimensions.maxWidth,fallbackWidth),
    height:number('height',dimensions.minHeight,4096,null),
    locked:stored.locked===true};
  if(Number.isFinite(stored.x)&&Number.isFinite(stored.y)) {
    initial.x=clamp(stored.x);initial.y=clamp(stored.y);
  }
  // A previous build may have moved or resized the panel while preserving
  // unknown fields. In that case its core geometry takes precedence.
  const extra=stored.viewAnchor,known=knownAnchor(extra);
  const anchor=known&&basis(initial).every((value,i)=>value===extra.base[i])?{x:extra.x,y:extra.y}:null;
  function save({x,y,width,height,locked},point) {
    if(!owner||ctx.info.owner()!==owner||ctx.scope.closed)return false;
    try {
      // A second tab may have changed this position, or written a newer
      // schema, while a drag was in progress. Never replace its record.
      if(!readOnly&&lastRaw!==read())readOnly=true;
      if(readOnly) {
        if(!warned)shell.notify('已保留其他页面或版本的浮窗设置。本次调整只在本页生效。');
        warned=true;
        return false;
      }
      const next={...stored,schema:1,x,y,width,height,locked};
      if(point&&(extra===undefined||known))next.viewAnchor={version:1,base:basis(next),x:point.x,y:point.y};
      else if(point===null&&known)delete next.viewAnchor;
      settings.set(key,next);
      lastRaw=JSON.stringify(next);warned=false;
      return true;
    } catch {
      if(!warned)shell.notify('未能保存浮窗位置，调整仅在本页生效。');
      warned=true;
      return false;
    }
  }
  return {initial,anchor,save};
}
