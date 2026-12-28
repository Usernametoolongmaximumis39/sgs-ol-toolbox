import {lookup} from './parts-catalog.js';
import {preferences} from './floating-geometry.js';
import {dwellTime,stillOver,titleTarget} from './floating-tab-drop.js';
import {maxTabs} from './floating-tab-record.js';

const ignore=()=>{};
const labels={add:'添加',locate:'定位',join:'合并'};

// Workbench and shortcut drags keep their existing pointer capture and drop
// priority. A stationary title can consume the release after a preview. The
// launcher closes its ghost before calling the captured action.
export function tabLauncher(ctx,windows,{batch,valid,groupOf,join}){
  const {win,info,ui}=ctx;
  let pending;
  function hide(job){
    if(!job)return;
    win.clearTimeout(job.timer);
    job.hint.remove();
    job.ghost?.removeAttribute('data-float-preview');
    if(pending===job)pending=undefined;
  }
  function discard(id){
    if(pending&&(pending.id===id||pending.target===id)){
      pending.expired=true;
      hide(pending);
    }
  }
  function collect(node,key){
    if(!windows.size||!key||key.startsWith('window:'))return;
    const component=key.startsWith('part:'),part=component&&lookup.get(key.slice(5));
    if(component&&!part)return;
    const id=part?.id||key,source=windows.get(id);
    const owner=info.owner(),revision=info.layouts.status().revision;
    const current=()=>node.isConnected&&!ctx.scope.closed&&info.owner()===owner&&
      info.layouts.status().revision===revision&&windows.get(id)===source;
    let job;
    const clear=()=>{hide(job);job=undefined;};
    function inspect(target){
      const frame=windows.get(target)?.frame;
      if(!current()||!valid(target)||frame.host.hidden)return;
      const plugin=ctx.manager.list().find(p=>p.id===id);
      const category=part?.category||source?.category||plugin?.categories?.find(c=>ctx.floating.canOpen(id,c));
      const group=groupOf(target),from=groupOf(id);
      const inside=id===target||!!group&&group===from;
      const selected=part&&ctx.parts.selected(id);
      const add=part&&!selected.includes(part.key);
      const verb=inside?add?'add':'locate':'join';
      let reason;
      if(frame.minimized)reason='请先展开目标窗';
      else if(frame.locked)reason='请先解锁目标窗';
      else if(!category||!ctx.floating.canOpen(id,category))reason='当前无法打开';
      else if(source&&source.category!==category)reason='请先收回原面板';
      else if(from&&!inside)reason='请先从原组拆出';
      else if(!inside&&group?.ids.length>=maxTabs)reason='已满 '+maxTabs+' 页';
      else if(!inside&&(source?source.frame.locked:preferences(ctx,id,category,owner).initial.locked))reason='原面板已锁定';
      else if(add&&selected.length>=8)reason='已选满 8 项组件';
      else if(add&&source&&!source.frame.body.querySelector(part.selector))reason='该组件暂不可用';
      return {frame,group,category,verb,reason,name:part?.name||plugin?.name||id};
    }
    function same(plan,target){
      const next=inspect(target);
      return next&&!next.reason&&next.frame===plan.frame&&next.group===plan.group&&
        next.verb===plan.verb&&next.category===plan.category;
    }
    function update(event){
      const target=titleTarget(ctx,windows,event);
      if(!target){clear();return;}
      if(job&&!job.expired&&target===job.target&&stillOver(job,event))return;
      clear();
      const plan=inspect(target);
      if(!plan)return;
      const hint=ui.el('div','st-float-receive'),caption=ui.el('strong','',plan.reason||'稍停'+labels[plan.verb]);
      hint.setAttribute('aria-hidden','true');
      hint.append(ui.glyph('layers'),caption,ui.el('span','',plan.name));
      plan.frame.host.shadowRoot.querySelector('.st-float-bar').append(hint);
      const ghost=ctx.shell.shadow.querySelector('.st-ghost');
      ghost?.setAttribute('data-float-preview','');
      const item=pending=job={id,target,plan,hint,ghost,x:event.clientX,y:event.clientY};
      item.timer=win.setTimeout(()=>{
        if(pending!==item)return;
        if(!current()||titleTarget(ctx,windows,event)!==target){clear();return;}
        const blocked=plan.reason||(!same(plan,target)&&'窗口已变化');
        item.ready=true;
        item.blocked=!!blocked;
        caption.textContent=blocked||'松开'+labels[plan.verb];
        hint.dataset.floatReceive=blocked?'blocked':'ready';
      },dwellTime(event.pointerType==='touch'));
    }
    function commit(plan,target){
      if(info.layouts.sync()||!same(plan,target))return;
      batch(()=>{
        if(plan.verb==='locate')source.frame.focus(undefined,true);
        else if(plan.verb==='add')ctx.parts.open(part.key);
        else{
          if(!source){
            const opened=part?ctx.parts.open(part.key):ctx.floating.open(id,plan.category,undefined,{preservePage:true});
            if(!opened)return;
          }
          if(!join(id,target))return;
          if(source&&part&&!ctx.parts.selected(id).includes(part.key))ctx.parts.open(part.key);
        }
        if(part&&valid(id))windows.get(id).frame.showPart(part.selector);
      });
    }
    function finish(event){
      const ready=job;
      if(!ready?.ready||!stillOver(ready,event))return;
      if(ready.expired||!current())return ignore;
      if(titleTarget(ctx,windows,event)!==ready.target)return;
      if(ready.blocked)return ignore;
      return ()=>commit(ready.plan,ready.target);
    }
    return {update,finish,clear};
  }
  return {collect,discard};
}
