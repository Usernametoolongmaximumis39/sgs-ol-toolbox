// No secondary effects or mutation. A move within a bar changes its order.
// Across bars leave the original alone, even if a duplicate or lock is found.
export function planBarOrder(rows,from,field,to,index) {
  if(!Array.isArray(rows))return;
  const source=rows.find(r=>r.id===from&&!r.hidden),target=rows.find(r=>r.id===to&&!r.hidden);
  if(!source||!target)return;
  const at=source.fields.indexOf(field);
  if(at<0)return;
  const fields=target.fields.slice();
  if(source===target){
    if(!Number.isInteger(index)||index<0||index>=fields.length||index===at)return;
    if(target.locked)return {reason:'已锁定'};
    fields.splice(at,1);
    fields.splice(index,0,field);
    return {id:to,action:'move',index,fields,side:index<at?'before':'after'};
  }
  if(fields.includes(field))return {reason:'已在栏中'};
  if(target.locked)return {reason:'已锁定'};
  if(fields.length>=6)return {reason:'已满'};
  fields.push(field);
  return {id:to,action:'copy',index:fields.length-1,fields};
}
