import {shortcuts,availableShortcut} from './shortcuts.js';
import {insertFavorite,insertionEdge} from './favorite-order.js';
import {avoidHUD} from './placement.js';

const collector='[data-quick-entry=home],[data-wb-category=saved]';
const labels={add:'松开加入常用',move:'松开调整顺序',kept:'已在常用',full:'常用已满',invalid:'列表暂不可用'};
const ignore=()=>{};

function positionNote(ctx,preview,area,event) {
  const rail=area.closest('.rail');
  const obstacle=(rail||area).getBoundingClientRect();
  const box=preview.getBoundingClientRect(),bounds=ctx.viewport(ctx.win);
  const x=event.clientX-box.width/2,y=event.clientY-box.height/2;
  const desired=rail?.hasAttribute('data-vertical')
    ?{x:obstacle.right+10,y}
    :{x,y:obstacle.top-box.height-10};
  const point=avoidHUD(desired,box,bounds,obstacle);
  preview.style.left=point.x+'px';
  preview.style.top=point.y+'px';
}

function target(ctx,event) {
  const {clientX:x,clientY:y}=event;
  const host=ctx.win.document.elementFromPoint(x,y);
  if(host!==ctx.shell.host&&host!==ctx.rail.host)return;
  const hit=host.shadowRoot.elementFromPoint?.(x,y);
  const button=hit?.closest(collector);
  if(button)return {area:button};
  const area=hit?.closest('.st-favorites,.rail-list');
  if(!area)return {blocked:true};
  if(area.hasAttribute('data-suggested'))return {area};
  const vertical=!!area.closest('[data-vertical]');
  let rows=[...area.querySelectorAll('[data-favorite-index]')].map(node=>{
    const b=node.getBoundingClientRect();
    return {node,index:Number(node.dataset.favoriteIndex),top:b.top,bottom:b.bottom,start:vertical?b.top:b.left,end:vertical?b.bottom:b.right};
  });
  // In the expanded shelf a horizontal gap only belongs to its own row.
  if(area.hasAttribute('data-show-all')&&rows.length){
    const row=rows.find((r,i)=>!rows[i+1]||y<(r.bottom+rows[i+1].top)/2);
    rows=rows.filter(r=>Math.abs(r.top-row.top)<1);
  }
  return {area,...insertionEdge(rows,vertical?y:x)};
}

function capture(ctx,id) {
  return {id,account:ctx.info.owner(),revision:ctx.info.layouts.status().revision,keys:shortcuts(ctx)};
}

function commit(ctx,node,snapshot,gap,event) {
  const {info,shell,scope,manager,settings}=ctx,{account,revision,keys,id}=snapshot;
  if(scope.closed||!node.isConnected||info.layouts.syncLatest()||account!==info.owner()
    ||revision!==info.layouts.status().revision)return;
  if(!account){shell.notify('登录后可收藏常用功能。');return;}
  if(!keys){shell.notify('无法读取常用列表，已保留原数据。');return;}
  if(JSON.stringify(shortcuts(ctx))!==JSON.stringify(keys)){
    shell.notify('常用列表刚刚变动，请再试一次。');return;
  }
  const item=availableShortcut(ctx,id,new Map(manager.list().map(item=>[item.id,item])));
  if(!item||item.unavailable){shell.notify('该功能暂不可用，常用列表未变动。');return;}
  const {action,next,at}=insertFavorite(keys,id,gap);
  if(action==='kept')return;
  if(!next){
    shell.notify(action==='full'?'最多收藏 24 个功能。':'常用列表无法调整，已保留原数据。');return;
  }
  if(event&&!ctx.orderStep(event,id,keys,next))return;
  try{settings.set('studio.shortcuts.v1:'+account,next);}
  catch{shell.notify('未能保存常用列表，请检查本机存储空间。');return;}
  shell.notify(action==='add'?item.name+'已加入常用':item.name+'已移到第 '+(at+1)+' 位');
  return at;
}

export function stepFavorite(ctx,event,delta) {
  const node=event.target;
  const press=capture(ctx,node.dataset.favorite),i=Number(node.dataset.favoriteIndex);
  if(press.keys?.[i]!==press.id||i+delta<0||i+delta>=press.keys.length)return;
  return commit(ctx,node,press,i+(delta>0?2:-1),event);
}

// The normal drag keeps ownership of the pointer and its preview. A drop
// on an explicit destination consumes it, even when the write is rejected.
// Run the write after release because subscribers can replace the source.
export function beginCollect(ctx,node) {
  const id=node.dataset.shortcutDrag||node.dataset.floatFavorite;
  if(!id)return;
  const start=capture(ctx,id),shell=ctx.shell.shadow;
  const tabs=id.startsWith('window:')?undefined:ctx.floating.collectTabs?.(node,id);
  let active,anchor,preview,ready=false;
  function clear(){
    tabs?.clear();
    if(active)delete active.dataset.collecting;
    if(anchor)delete anchor.dataset.inserting;
    if(preview)delete preview.dataset.collectNote;
    active=anchor=preview=null;
    if(ready){
      ctx.shell.host.removeAttribute('data-collecting');
      ctx.rail.host.removeAttribute('data-collecting');
      ready=false;
    }
  }
  function update(event){
    tabs?.update(event);
    if(!ready){
      ctx.shell.host.setAttribute('data-collecting','');
      ctx.rail.host.setAttribute('data-collecting','');
      ready=true;
    }
    const dest=target(ctx,event);
    if(active&&active!==dest?.area)delete active.dataset.collecting;
    if(anchor&&anchor!==dest?.anchor)delete anchor.dataset.inserting;
    active=dest?.area;
    anchor=dest?.anchor;
    if(!active){
      if(preview)delete preview.dataset.collectNote;
      return;
    }
    const {action}=insertFavorite(start.keys,id,dest.gap);
    if(active.dataset.collecting!==action)active.dataset.collecting=action;
    if(anchor&&anchor.dataset.inserting!==dest.side)anchor.dataset.inserting=dest.side;
    preview=shell.querySelector('.st-ghost');
    if(preview){
      if(preview.dataset.collectNote!==labels[action])preview.dataset.collectNote=labels[action];
      positionNote(ctx,preview,active,event);
    }
  }
  function finish(event){
    const dest=target(ctx,event);
    if(!dest)return tabs?.finish(event);
    if(dest.blocked||!node.isConnected)return ignore;
    return ()=>commit(ctx,node,start,dest.gap);
  }
  return {update,clear,finish};
}
