// WebKit can clamp the outer scrollTop while a plugin synchronously empties
// then refills its statistics and rows. Protect only this one dispatch, never
// a later frame, a different account, or a user's independent scroll.
const attached=new WeakSet();
export function fitPlugin(ctx,panel,section){
  if(!['baisheng:main','appearances:main'].includes(panel.id)||attached.has(section))return;
  const pending=new WeakMap();
  const before=event=>{
    const control=event.target.closest?.(event.type==='click'
      ?'.sgs-segments > button'
      :'.sgs-info > input[type=search],.filters input');
    const view=control?.closest('.content');
    if(!view||view.scrollTop<=0||!section.contains(control))return;
    pending.set(event,{control,view,top:view.scrollTop,owner:ctx.info.owner()});
  };
  const after=event=>{
    const saved=pending.get(event);
    if(!saved)return;
    pending.delete(event);
    const {control,view,top,owner}=saved;
    if(!control.isConnected||!section.contains(control)||control.closest('.content')!==view||
      owner!==ctx.info.owner()||!control.getClientRects().length)return;
    if(view.scrollTop<top)view.scrollTop=top;
  };
  const events=['click','input'];
  if(!ctx.floating?.capture(section,()=>{
    attached.delete(section);
    for(const type of events){
      section.removeEventListener(type,before,true);
      section.removeEventListener(type,after);
    }
  }))return;
  attached.add(section);
  for(const type of events){
    section.addEventListener(type,before,true);
    section.addEventListener(type,after);
  }
}
