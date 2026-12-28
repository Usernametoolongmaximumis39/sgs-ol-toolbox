import {KEYS,TITLES,windowIcon} from './layouts.js';
import {label,pressed,text} from './controls.js';

const quiet=new Set(['data','day','deal','pair','choice','leave']);
// The dual layout's switcher for windows that are already on the desktop.
export function openedStrip(ctx,plans){
  const {ui,scope,info,floating}=ctx,{el,button,glyph}=ui;
  const strip=el('div','plan-opened'),list=el('div','plan-opened-list');
  strip.hidden=true;
  strip.setAttribute('role','group');strip.setAttribute('aria-label','已打开的窗口');
  strip.append(el('span','','已打开'),list);
  const rows=new Map();
  function entries(){
    if(plans.active()!=='dual')return [];
    const windows=floating.list().map(item=>({
      id:item.id,name:item.caption||item.name,icon:'windows',folded:item.minimized,
      on:!!floating.frame(item.id)?.host.hasAttribute('data-float-active'),
      detail:(item.minimized?'展开':item.background?'切换到':'定位')+item.name,open:()=>floating.focus(item.id)
    }));
    const readings=KEYS.filter(key=>info.layouts.get(key).open).map(key=>({
      id:'window:'+key,name:TITLES[key],icon:windowIcon(key),folded:info.layouts.get(key).edge,
      on:false,detail:'定位'+TITLES[key],open:()=>ctx.pin(key)
    }));
    return [...windows,...readings];
  }
  function draw(){
    if(scope.closed)return;
    const items=entries(),keep=new Set(items.map(item=>item.id));
    for(const [id,row] of rows)if(!keep.has(id)){row.node.remove();rows.delete(id);}
    // Keep each button alive while its neighbours change under a press.
    for(const [i,item] of items.entries()){
      let row=rows.get(item.id);
      if(!row){
        const name=el('span'),node=button('',()=>{
          if(scope.closed||info.layouts.sync())return;
          rows.get(item.id)?.open();draw();
        });
        node.dataset.openedWindow=item.id;
        node.append(glyph(item.icon),name);
        row={node,name};rows.set(item.id,row);
      }
      row.open=item.open;
      text(row.name,item.name);label(row.node,item.detail);
      pressed(row.node,item.on);row.node.toggleAttribute('data-folded',!!item.folded);
      if(list.children[i]!==row.node)list.insertBefore(row.node,list.children[i]||null);
    }
    strip.hidden=!items.length;
  }
  scope.add(floating.subscribe(draw));
  scope.add(ctx.parts.subscribe(draw));
  scope.add(info.subscribe((_,reason)=>{if(!quiet.has(reason))draw();}));
  scope.add(()=>strip.remove());
  return {node:strip,sync:draw};
}
