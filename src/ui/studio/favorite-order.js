// The target is a gap in the *original* saved list. Never reindex from a
// filtered display, where a disabled or missing plugin may not appear.
export function insertFavorite(keys,id,gap) {
  if(!id||!Array.isArray(keys)||keys.length>24)return {action:'invalid'};
  const from=keys.indexOf(id);
  if(from!==keys.lastIndexOf(id)
    ||gap!==undefined&&(!Number.isInteger(gap)||gap<0||gap>keys.length))return {action:'invalid'};
  if(from<0&&keys.length>=24)return {action:'full'};
  if(from>=0&&gap===undefined)return {action:'kept',at:from};
  const at=(gap??keys.length)-Number(from>=0&&from<gap);
  if(at===from)return {action:'kept',at};
  const next=keys.slice();
  if(from>=0)next.splice(from,1);
  next.splice(at,0,id);
  return {action:from<0?'add':'move',next,at};
}

// A gap between buttons belongs to the nearer slot, including the empty
// cells left at the end of a partial page.
export function insertionEdge(items,cursor) {
  if(!items.length)return;
  const item=items.find((row,i)=>!items[i+1]||cursor<(row.end+items[i+1].start)/2);
  const before=cursor<(item.start+item.end)/2;
  return {anchor:item.node,side:before?'before':'after',gap:item.index+Number(!before)};
}

// A successful step can recreate the focused button and even turn a page.
// Follow its identity and the exact order written, never its screen slot.
export function orderKeys({win,scope,info}) {
  let press;
  const clear=()=>{press=null;};
  scope.listen(win,'blur',clear);
  scope.listen(win,'pointerdown',clear,true);
  scope.listen(win,'keyup',e=>{if(press?.key===e.key)clear();},true);
  return (e,id,keys,next)=>{
    const previous=press;
    clear();
    if(info.layouts.syncLatest())return false;
    const root=e.currentTarget.getRootNode(),owner=info.owner(),revision=info.layouts.status().revision;
    if(e.repeat&&(previous?.key!==e.key||previous.id!==id||previous.root!==root||
      previous.owner!==owner||previous.revision!==revision||
      previous.expected.length!==keys.length||keys.some((k,i)=>previous.expected[i]!==k)))return false;
    press={key:e.key,id,root,owner,revision,expected:next};
    return true;
  };
}
