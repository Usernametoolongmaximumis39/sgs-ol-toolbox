import {availableShortcut,tileCaption,favoriteSlot} from './shortcuts.js';
import {lookup} from './parts-catalog.js';
import {attr,pressed} from './controls.js';
import {activate,draggable} from './launch-library.js';
import {railReading} from './rail-reading.js';

function itemData(ctx,id,plugins){
  const item=favoriteSlot(ctx,id,plugins);
  const part=id.startsWith('part:')?lookup.get(id.slice(5)):undefined;
  const name=item.name,icon=item.icon||'package';
  if(item.unavailable)return {id,name,icon,verb:item.unavailable,disabled:true};
  if(item.widget){
    const {open,edge}=ctx.info.layouts.get(item.widget);
    const shown=open&&!edge;
    return {id,name,icon,shown,verb:shown?'隐藏':'显示',run:()=>shown?ctx.info.update(item.widget,{open:false}):ctx.pin(item.widget)};
  }
  const plugin=part?.id||id,frame=ctx.floating.frame(plugin);
  const chosen=ctx.parts.selected(plugin);
  const matches=!part||chosen.includes(part.key);
  const shown=!!frame&&!frame.host.hidden&&!frame.minimized&&matches;
  if(shown&&(!part||chosen.length===1))return {id,name,icon,shown,verb:'收起',run:()=>frame.collapse(true,false)};
  if(part&&frame&&matches)return {id,name,icon,shown,verb:shown?'定位':'展开',run(){
    frame.focus(undefined,true);frame.showPart(part.selector);
  }};
  return {id,name,icon,shown,verb:frame?.minimized?'展开':'打开',run(){
    activate(ctx,item,true);
    if(part)ctx.floating.frame(plugin)?.showPart(part.selector);
  }};
}

// The action is resolved once more at activation, including for keyboard
// events. A plugin reload, another tab, or a layout change can occur between
// pointerdown and click without a paint in between.
export function railItems(ctx,root,{current,keys,edit}){
  const {el,button,glyph}=ctx.ui;
  const source=()=>new Map(ctx.manager.list().map(item=>[item.id,item]));
  const caption=data=>[data.name,data.verb].join(' · ');
  const same=(entry,item)=>entry.id===item.id&&entry.icon===item.icon&&entry.name===item.name&&entry.disabled===item.disabled;
  let rows=[];
  function create(item,plugins){
    const node=button('',null,'rail-launch');
    node.dataset.favorite=item.id;
    const art=glyph(item.icon),title=tileCaption(el,item.name);
    node.append(art,title);
    const entry={...item,node,reading:railReading(ctx,node,item,title,art)};
    let held;
    const mark=()=>{held=entry.status;};
    node.addEventListener('pointerdown',mark,true);
    node.addEventListener('pointercancel',()=>{held=undefined;},true);
    node.onkeydown=e=>{
      if(e.key!==' '&&e.key!=='Enter')return;
      if(e.repeat)e.preventDefault();
      else mark();
    };
    node.onclick=()=>{
      const guard=held;
      held=undefined;
      if(!node.isConnected||!current()||guard&&guard!==entry.status)return;
      const fresh=keys();
      if(!entry.id){if(!fresh.length)edit();return;}
      if(fresh[entry.index]!==item.id)return;
      const next=itemData(ctx,item.id,source());
      if(caption(next)!==entry.status||next.disabled)return;
      next.run();
    };
    if(item.id&&!item.disabled){
      const shortcut=availableShortcut(ctx,item.id,plugins);
      entry.detach=draggable(ctx,node,shortcut);
      node.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown');
    }
    return entry;
  }
  function update(ids,start,capacity,figures){
    const plugins=source();
    const page=ids.slice(start,start+capacity).map(id=>itemData(ctx,id,plugins));
    if(!ids.length)page.push({id:'',name:'添加常用',icon:'plus',verb:'打开常用列表'});
    for(let i=0;i<page.length;i++){
      const data=page[i];
      let entry=rows[i];
      if(!entry||!same(entry,data)){
        const old=entry;
        rows[i]=entry=create(data,plugins);
        if(old){old.reading?.stop();old.detach?.();old.node.replaceWith(entry.node);}
        else root.append(entry.node);
      }
      entry.index=i+start;
      if(data.id&&entry.node.dataset.favoriteIndex!==String(entry.index))entry.node.dataset.favoriteIndex=String(entry.index);
      entry.status=caption(data);
      attr(entry.node,'aria-label',entry.status);
      const hint=entry.status+(entry.detach?' · 拖动排序或拖出显示 · Alt + 方向键排序':'');
      if(entry.reading)entry.reading.sync(figures,hint);
      else attr(entry.node,'title',hint);
      if(entry.node.disabled!==!!data.disabled)entry.node.disabled=!!data.disabled;
      if(data.disabled||!data.id)entry.node.removeAttribute('aria-pressed');
      else pressed(entry.node,data.shown);
    }
    clear(page.length);
  }
  function refreshFigures(key){
    for(const {reading} of rows)if(reading&&(!key||reading.key===key))reading.draw();
  }
  function clear(start=0){
    for(const row of rows.splice(start)){row.reading?.stop();row.detach?.();row.node.remove();}
  }
  return {update,clear,refreshFigures};
}
