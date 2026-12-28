import {label} from './controls.js';
import {orderDrag} from './order-drag.js';
import {editSlots,editStep} from './order-slots.js';

export function orderEditor(ctx,box,{current,read,redraw,identify}){
  const {ui,info,settings,shell}=ctx,{el,button,glyph,icon}=ui;
  const releases=[];
  let slots;
  function release(){
    for(const end of releases.splice(0))end();
  }
  function draw(keys,plugins){
    const page=box.closest('.qd-page');
    const scroll=page?.scrollTop;
    release();
    const view=slots=editSlots(slots,keys);
    const hint=el('p','qd-small st-order-help','拖动或用上下键排序，点名称看详情。');
    const list=el('div','st-order-list');
    if(!view.length){
      hint.textContent='点名称旁的星标，收藏功能、组件或信息窗。';
      box.replaceChildren(hint,list);
      return;
    }
    const valid=()=>list.isConnected&&current()&&!!info.owner();
    const change=(index,action,to,event)=>{
      if(!valid())return;
      const fresh=read();
      if(!fresh||editSlots(view,fresh)!==view){
        shell.notify('常用列表刚刚变动，请再试一次。');redraw();return;
      }
      const step=editStep(view,index,action,to);
      if(!step)return;
      if(event&&!ctx.orderStep(event,view[index].id,fresh,step.keys))return;
      if(!valid())return;
      // settings.set broadcasts synchronously, including back to this list.
      slots=step.slots;
      try{settings.set('studio.shortcuts.v1:'+info.owner(),step.keys);}
      catch{
        slots=view;
        shell.notify('未能保存常用列表，请检查本机存储空间。');return;
      }
      const row=box.querySelector('.st-order-list')?.children[action==='move'?to:index];
      const changed=row?.querySelector('[data-order],[data-restore-favorite]');
      changed?.focus({preventScroll:true});
      if(action==='move')changed?.scrollIntoView({block:'nearest'});
    };
    const drag=orderDrag(ctx,list,view,page);
    releases.push(drag.reset);
    const live=view.map((row,i)=>row.removed?-1:i).filter(i=>i!==-1);
    for(const [i,{id,removed}] of view.entries()){
      const {name,reason}=identify(id,plugins);
      const row=el('div','st-order-row');
      const rank=live.indexOf(i);
      const grip=button('',()=>{
        if(valid())shell.notify(name+(reason?' · '+reason:'')+(removed?' · 已移除':' · 第 '+(rank+1)+' 位'));
      },'st-order-grip');
      const copy=el('span','st-order-name');
      const title=el('bdi','',name);
      if(name===id)title.className='st-order-id';
      copy.append(title);
      if(reason||removed)copy.append(el('small','',removed?'已移除':reason));
      grip.append(glyph(removed?'star':'grip'),copy);
      row.append(grip);
      list.append(row);
      if(removed){
        row.dataset.removed='';
        label(grip,name+' · 已移除');
        const undo=button('',()=>change(i,'restore'),'st-order-undo');
        undo.append(glyph('reset'),el('span','','撤回'));
        label(undo,'撤回移除 '+name);undo.dataset.restoreFavorite=id;
        row.append(undo);
        continue;
      }
      row.dataset.rank=String(rank);
      grip.dataset.order=id;
      label(grip,name+(reason?' · '+reason:'')+' · 第 '+(rank+1)+' 项 · 拖动或按上下方向键移动');
      grip.onkeydown=e=>{
        if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return;
        e.preventDefault();e.stopPropagation();
        change(i,'move',live[rank+(e.key==='ArrowUp'?-1:1)],e);
      };
      releases.push(ctx.bindDrag({node:grip,handle:true,keyHandle:false,onStart:e=>{
        if(!valid())return;
        e.preventDefault();return drag.start(i,name);
      },onMove:drag.draw,onEnd(s,e,commit){
        const target=drag.end(s,e,commit);
        if(target!==undefined)change(i,'move',target);
      }}));
      const up=icon('上移'+name,'up',()=>change(i,'move',live[rank-1]));
      const down=icon('下移'+name,'down',()=>change(i,'move',live[rank+1]));
      up.disabled=rank===0;down.disabled=rank===live.length-1;
      row.append(up,down,icon('移除收藏 '+name,'close',()=>change(i,'remove')));
    }
    // Emptying a live scroll container, even for part of a synchronous
    // update, can reset WebKit's scroll offset. Swap a complete list in.
    box.replaceChildren(hint,list);
    if(page&&page.scrollTop!==scroll)page.scrollTop=scroll;
  }
  function clear(){slots=null;release();box.replaceChildren();}
  return {draw,clear};
}
