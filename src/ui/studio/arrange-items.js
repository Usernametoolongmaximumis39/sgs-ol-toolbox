import {KEYS,TITLES,windowIcon} from './layouts.js';
import {lookup} from './parts-catalog.js';
import {itemName} from './metrics.js';
import {relative} from './window.js';
import {moved} from './arrange-layout.js';

function boxOf(host){
  const {x,y,width,height}=host.getBoundingClientRect();
  return {x,y,width,height};
}
export function visibleItems(ctx){
  const {info,widgets,bars,floating}=ctx;
  const all=[];
  const add=(kind,key,host,name,icon,flags={})=>{
    if(!host?.isConnected||host.hidden)return;
    const rect=boxOf(host);
    if(!rect.width||!rect.height)return;
    const lockable=kind==='float'?flags.lockable===true:['widget','rail','bar'].includes(kind);
    const grouped=kind==='float'&&host.hasAttribute('data-float-grouped');
    all.push({kind,key,id:kind+'-'+key,host,name,icon,...rect,grouped,lockable,locked:!!flags.locked,edge:!!flags.edge});
  };
  for(const key of KEYS){
    const row=info.layouts.get(key);
    if(row.open)add('widget',key,widgets.get(key)?.host,TITLES[key],windowIcon(key),row);
  }
  for(const row of bars.read()||[])if(!row.hidden){
    add('bar',row.id,bars.host(row.id),row.fields.map(itemName).join(' · '),'compact',row);
  }
  if(ctx.rail?.state()?.open)add('rail','favorites',ctx.rail.host,'常用条','star',ctx.rail.state());
  for(const row of floating.list()){
    const frame=floating.frame(row.id);
    const names=row.parts.map(k=>lookup.get(k)?.name).filter(Boolean);
    add('float',row.id,frame?.host,row.stackLabel||(names.length?names.join(' · '):row.name),'windows',frame);
  }
  return all;
}

// Never serialize a draft host or account reading. The two stores have
// different lifetimes (per-layout windows, per-plugin frame geometry).
export function applyPositions(ctx,area,updates,original){
  const {info,floating}=ctx;
  const windows={},bars=new Map(),frames=[];
  let rail;
  if(info.layouts.syncLatest())return {stale:true};
  const actual=visibleItems(ctx);
  for(const item of updates){
    const row=actual.find(entry=>entry.id===item.id);
    const before=original.find(entry=>entry.id===item.id);
    if(!row||!before||row.host!==before.host||row.host!==item.host||row.grouped!==before.grouped||row.locked!==before.locked||
       row.lockable!==before.lockable||!Number.isFinite(item.x)||!Number.isFinite(item.y))return {stale:true};
    const move=moved(item,before);
    // A locked window can only move after an explicit draft unlock. If it
    // was re-locked after moving, the final position and lock commit together.
    const setLock=row.locked!==item.locked||move&&row.locked;
    if(setLock&&(!row.lockable||typeof item.locked!=='boolean'))return {stale:true};
    if(row.kind==='float'){
      frames.push({row,point:move?item:null,locked:item.locked});continue;
    }
    const value=move?relative(item.x-area.x,item.y-area.y,row,area):{};
    if(setLock)value.locked=item.locked;
    if(row.kind==='rail')rail=value;
    else if(row.kind==='bar')bars.set(row.key,value);
    else windows[row.key]=value;
  }
  const changed=!!rail||bars.size||Object.keys(windows).length;
  if(changed&&!info.layouts.arrange(windows,bars,rail))return {stale:true};
  const missed=frames.filter(({row,point,locked})=>{
    const frame=floating.frame(row.key);
    return frame?.host!==row.host||frame.locked!==row.locked||!frame.placeAt(point?.x,point?.y,locked);
  });
  return {total:updates.length-missed.length,missed,temporary:!!changed&&!info.layouts.status().saved};
}
