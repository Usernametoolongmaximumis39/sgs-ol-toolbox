// Pick the nearest clear rectangle in viewport coordinates. A maximum of
// eight small strips share a layout, so checking every obstacle edge also
// finds narrow gaps between two rows without scanning the whole screen.
export function clearPosition(item,area,occupied) {
  const {x,y,width,height}=item;
  const right=area.x+area.width-width,bottom=area.y+area.height-height;
  const clear=(left,top,gap)=>occupied.every(r=>
    left+width+gap<=r.x||left>=r.x+r.width+gap||top+height+gap<=r.y||top>=r.y+r.height+gap);
  if(clear(x,y,0))return {x,y};
  for(const gap of [6,0]){
    const across=new Set([x]),down=new Set([y]);
    for(const r of occupied){
      across.add(Math.floor(r.x-width-gap)).add(Math.ceil(r.x+r.width+gap));
      down.add(Math.floor(r.y-height-gap)).add(Math.ceil(r.y+r.height+gap));
    }
    let best,distance=Infinity;
    for(const top of down){
      if(top<area.y||top>bottom)continue;
      for(const left of across){
        if(left<area.x||left>right)continue;
        const d=(x-left)**2+(y-top)**2;
        if(d<distance&&clear(left,top,gap)){best={x:left,y:top};distance=d;}
      }
    }
    if(best)return best;
  }
  return {x,y};
}

// Keep the anchors of existing rows when another strip is edited or
// hidden. Offsets are strictly visual and expire on a viewport change.
export function placeBars(rows,area,hud,previous=new Map()){
  const result=new Map();
  const occupied=hud?.width&&hud.height?[hud]:[];
  const ordered=rows.map(r=>{
    const prior=previous.get(r.id);
    const same=prior&&r.anchor===prior.anchor;
    return {...r,...(same?prior.point:{}),priority:r.locked?0:same?1:2};
  }).sort((a,b)=>a.priority-b.priority);
  for(const r of ordered){
    const point=r.locked?{x:r.x,y:r.y}:clearPosition(r,area,occupied);
    occupied.push({...point,width:r.width,height:r.height});
    result.set(r.id,{anchor:r.anchor,point});
  }
  return result;
}
