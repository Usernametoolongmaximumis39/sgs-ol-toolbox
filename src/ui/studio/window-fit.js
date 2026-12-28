import {clamp,windowSlot} from './layouts.js';

const order=['deck','assets','results','ledger'];
const gap=8;
const overlaps=(start,size,left,right)=>start+size>left-gap&&start<right+gap;

function availableY(bounds,x,width,hud,count){
  const top=bounds.y,end=top+bounds.height;
  if(!hud?.width||!hud.height||hud.height>90||!overlaps(x,width,hud.left,hud.right)||
      !overlaps(top,bounds.height,hud.top,hud.bottom))return {y:top,height:bounds.height};
  const above=Math.floor(hud.top-gap-top),below=Math.floor(end-hud.bottom-gap);
  // A collapsed HUD may sit just inside a phone's top or bottom edge.
  // Don't tuck the title of the first (or last) window under it.
  const min=Math.max(count*66,bounds.height*.6);
  if(below>=min)return {y:end-below,height:below};
  if(above>=min)return {y:top,height:above};
  return {y:top,height:bounds.height};
}

// The saved normalized desktop is unchanged. Only borrow a neighbouring
// column if a title or the first reading would otherwise be unreachable.
export function fitWindowSlot(key,bounds,values,hud) {
  const normal=windowSlot(key,bounds,values),item=values[key];
  if(!item.open||item.edge||!bounds.width)return normal;
  let entries=order.filter(id=>values[id]?.open&&!values[id].edge);
  const widthOf=id=>Math.min(values[id].width,Math.floor(bounds.width));
  const originalX=id=>Math.round(bounds.x+(bounds.width-widthOf(id))*values[id].x);
  const slots=entries.map(id=>windowSlot(id,bounds,values));
  const short=slots.some(s=>s.height<132&&s.height<bounds.height);
  const collision=entries.some((a,i)=>entries.some((b,j)=>i<j&&
    slots[i].y<slots[j].y+slots[j].height&&slots[j].y<slots[i].y+slots[i].height&&
    overlaps(originalX(a),widthOf(a),originalX(b),originalX(b)+widthOf(b))));
  const narrow=bounds.width<Math.max(...entries.map(widthOf))*2+gap;
  const columnsOverlap=collision&&slots.every(slot=>slot.height<bounds.height);
  if(!short&&!columnsOverlap&&!(collision&&narrow)){
    if(hud?.width&&bounds.width<widthOf(key)+hud.width+gap){
      const area=availableY(bounds,originalX(key),widthOf(key),hud,entries.length);
      if(area.height!==bounds.height)return windowSlot(key,{...bounds,...area},values);
    }
    return normal;
  }
  // A player can pull one window away from a crowded column. Its new
  // location must not become the anchor for the remaining stack.
  if(!narrow&&short){
    entries=entries.filter((id,i)=>slots[i].height<bounds.height);
    if(!entries.includes(key))return normal;
  }

  const compare=(a,b)=>values[a].y-values[b].y||order.indexOf(a)-order.indexOf(b);
  const byX=[...entries].sort((a,b)=>values[a].x-values[b].x||compare(a,b));
  const min=values[byX[0]].x,max=values[byX.at(-1)].x;
  const right=min+max>1;
  const columns=bounds.width>=408?2:1;
  const ordered=entries.slice().sort(compare);
  const split=Math.ceil(entries.length/2);
  const separate=max-min>=.1&&values[byX[split]].x-values[byX[split-1]].x>=.04;
  const sequence=separate?byX:ordered;
  const groups=columns===1?[ordered]:[sequence.slice(0,split),sequence.slice(split)].map(g=>g.sort(compare));
  if(columns===2&&right&&!separate)groups.reverse();
  const widths=groups.map(g=>Math.max(...g.map(widthOf)));
  const room=Math.floor(bounds.width)-gap*(columns-1);
  if(columns===2&&widths[0]+widths[1]>room){
    widths[0]=clamp(Math.floor(room/2),room-widths[1],widths[0]);
    widths[1]=room-widths[0];
  }
  const block=widths.reduce((a,b)=>a+b,0)+gap*(columns-1);
  const start=bounds.x,limit=start+bounds.width-block;
  let base=Math.round(start+(limit-start)*(right?max:min));
  if(hud?.width&&hud.height&&overlaps(base,block,hud.left,hud.right)){
    const west=Math.floor(hud.left-gap-block),east=Math.ceil(hud.right+gap);
    if(west>=start&&(east>limit||Math.abs(west-base)<=Math.abs(east-base)))base=west;
    else if(east<=limit)base=east;
  }
  const col=groups.findIndex(g=>g.includes(key)),ids=groups[col],i=ids.indexOf(key);
  const x0=base+(col?widths[0]+gap:0);
  const width=Math.min(widthOf(key),widths[col]);
  const x=x0+(right?widths[col]-width:0);
  const area=availableY(bounds,x0,widths[col],hud,ids.length);
  const gutter=Math.min(gap,Math.floor(area.height/ids.length/9));
  const unit=(area.height+gutter)/ids.length;
  const y=area.y+Math.floor(i*unit);
  return {x,y,width,height:Math.max(1,area.y+Math.floor((i+1)*unit)-gutter-y),columns};
}
