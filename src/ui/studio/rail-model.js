// The strip keeps only presentation in the active layout. Favorite IDs live
// in the existing account list, so a reorder works everywhere, including v1.
export const railKey='studio.rail';
export const slots=[3,4,6,8];
// Existing strips omitted figures. Don't reveal a balance on a screen that
// was already configured to show only icons. Set it on new strips only.
const defaults=Object.freeze({version:1,open:false,vertical:true,locked:false,figures:true,slots:4,x:.014,y:.36});
const unit=n=>Number.isFinite(n)&&n>=0&&n<=1;
export function readRail(value){
  if(value===undefined)return {...defaults};
  if(!value||typeof value!=='object'||Array.isArray(value)||value.version!==1||!slots.includes(value.slots)
    ||(Object.hasOwn(value,'figures')&&typeof value.figures!=='boolean')
    ||!unit(value.x)||!unit(value.y)||['open','vertical','locked'].some(key=>typeof value[key]!=='boolean'))return null;
  return {...value};
}
export function placeRail(items,point){
  const current=readRail(items[railKey]);
  if(!current?.open||!point||typeof point!=='object')return false;
  const hasLock=typeof point.locked==='boolean',move='x' in point||'y' in point;
  if(!hasLock&&(current.locked||!move||'locked' in point))return false;
  if(move&&(!unit(point.x)||!unit(point.y)))return false;
  items[railKey]={...current,...move&&{x:point.x,y:point.y},...hasLock&&{locked:point.locked}};
  return true;
}

// Include unavailable entries when paginating. A plugin reloading or a game
// changing mode must never replace an action under a finger with another one.
export function railPage(state,count,area,font=12,touch=false,offset=0){
  const {vertical,slots}=state;
  const pad=12,step=touch?37:29,handle=touch?42:36,gap=3;
  const axis=Math.floor(vertical?area.height:area.width);
  const size=vertical?Math.max(38,Math.ceil(font*2.6+9)):Math.max(66,Math.ceil(font*4+13));
  const fit=Math.max(1,Math.floor((axis-pad-handle)/(size+gap)));
  const capacity=Math.min(slots,fit);
  const pagesNeeded=count>capacity;
  const pageSize=pagesNeeded?Math.max(1,Math.min(slots,Math.floor((axis-pad-handle-2*(step+gap))/(size+gap)))):Math.max(1,count);
  const pages=Math.max(1,Math.ceil(count/pageSize));
  const page=Math.min(pages-1,Math.max(0,Math.floor(offset/pageSize)));
  const room=Math.max(1,axis-pad-handle-(pages>1?2*(step+gap):0)-gap*pageSize);
  const extent=Math.min(size,Math.floor(room/pageSize));
  const cross=vertical?Math.max(104,Math.ceil(font*5+46)):Math.max(56,Math.ceil(font*2.6+26));
  return {extent,cross,step,handle,gap,pageSize,pages,page,start:page*pageSize};
}
