// Removed favorites stay put while the editor is open. Only live IDs are
// saved. A fresh order from another page invalidates the local undo slots.
const same=(a,b)=>a.length===b.length&&a.every((id,i)=>id===b[i]);

export function editSlots(slots,keys){
  return slots&&same(slots.filter(row=>!row.removed).map(row=>row.id),keys)
    ?slots:keys.map(id=>({id}));
}
export function editStep(slots,at,action,to){
  const source=slots[at];
  if(!source)return;
  const next=slots.slice();
  if(action==='remove'&&!source.removed)next[at]={id:source.id,removed:true};
  else if(action==='restore'&&source.removed)next[at]={id:source.id};
  else if(action==='move'&&!source.removed&&at!==to&&slots[to]&&!slots[to].removed){
    const live=slots.filter(row=>!row.removed);
    const index=live.indexOf(slots[to]);
    live.splice(live.indexOf(source),1);
    live.splice(index,0,source);
    // Never slide the next close button into the place of a removed one.
    let cursor=0;
    for(const [i,row] of slots.entries())if(!row.removed)next[i]=live[cursor++];
  }else return;
  return {slots:next,keys:next.filter(row=>!row.removed).map(row=>row.id)};
}
export function liveTarget(slots,from,to){
  const direction=to<from?1:-1;
  while(to!==from&&slots[to]?.removed)to+=direction;
  return to;
}
