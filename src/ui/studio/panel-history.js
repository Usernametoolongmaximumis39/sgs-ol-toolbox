import {label,pressed} from './controls.js';
import {panelLabel} from './panel-label.js';
import {sceneEditor} from './scene-editor.js';

// Keep only panel IDs, in this tab. No search text, game data or account
// history goes into preferences, telemetry or synchronized layouts.
export function panelHistory(info,desk,scope){
  let owner=info.owner(),ids=[];
  function clear(){ids=[];owner=info.owner();}
  function sync(){if(owner!==info.owner())clear();}
  scope.add(info.subscribe((_,reason)=>{if(reason==='account')clear();}));
  desk.visited=id=>{
    sync();
    if(!id||id.startsWith('core:'))return;
    ids=[id,...ids.filter(key=>key!==id)].slice(0,6);
  };
  return {read(){sync();return ids.slice();},remove(id){sync();ids=ids.filter(key=>key!==id);},clear};
}

export function panelLinks(ctx,ui,ids,title,reset,removing=false){
  const {el,button,glyph}=ui;
  const group=el('section','st-panel-links'),heading=el('div','st-links-title',title);
  heading.prepend(glyph(reset?'history':'focus'));
  const grid=el('div','st-links-grid');
  let editing=false;
  const resolve=id=>{
    const item=ctx.manager.list().find(p=>p.id===id&&p.active);
    const category=item?.categories?.find(key=>ctx.shell.canShowPlugin(id,key));
    return category&&{name:item.name,icon:item.icon,category};
  };
  for(const id of ids){
    const entry=resolve(id);
    if(!entry)continue;
    const b=button('',()=>{
      if(!b.isConnected||ctx.info.layouts.sync())return;
      if(editing)return remove(b);
      const latest=resolve(id);
      if(!latest||!ctx.shell.showPlugin(id,latest.category))ctx.shell.notify('当前场景无法显示该功能。');
    },'st-panel-link');
    panelLabel(ui,b,entry.name,entry.icon);
    b.dataset.panelLink=id;
    if(reset)b.onkeydown=e=>{
      if(e.key!=='Delete'||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
      e.preventDefault();e.stopPropagation();
      if(b.isConnected&&!ctx.info.layouts.sync())remove(b);
    };
    grid.append(b);
  }
  if(!grid.children.length)return;
  const fit=()=>grid.style.gridTemplateColumns='repeat('+Math.min(3,grid.children.length)+',minmax(0,1fr))';
  fit();
  function remove(b){
    const next=b.nextElementSibling||b.previousElementSibling;
    ctx.history.remove(b.dataset.panelLink);b.remove();
    if(!next)return reset();
    fit();next.focus({preventScroll:true});
  }
  group.setAttribute('aria-label',title);
  group.append(heading,grid);
  // Keep the first keyboard stop on a destination, not on Clear.
  if(reset){
    const toolbar=el('div','st-links-tools');
    const edit=button('',()=>setEditing(!editing),'qd-icon st-edit-links');
    function setEditing(value){
      editing=value;
      pressed(edit,editing);
      label(edit,editing?'完成整理':'移除单项记录');
      edit.replaceChildren(glyph(editing?'check':'edit'));
      heading.lastChild.textContent=editing?'点选移除':title;
      grid.toggleAttribute('data-removing',editing);
      for(const b of grid.children){
        const entry=resolve(b.dataset.panelLink);
        if(!entry)continue;
        panelLabel(ui,b,entry.name,editing?'close':entry.icon);
        if(editing)label(b,'移除 '+entry.name);
      }
    }
    setEditing(removing);
    const clear=button('',reset,'qd-icon st-clear-links');
    label(clear,'清除最近使用');clear.append(glyph('trash'));
    toolbar.append(edit,clear);group.append(toolbar);
  }
  return group;
}

// Only add a shortcut row to Home. A changing scene must never open a
// window, move a pinned favorite or interrupt an edit in another panel.
export function sceneLinks(ctx,page,container,options){
  const {ui,info,settings,win,shell}=ctx;
  const key='studio.sceneLinks.v1:'+page.owner;
  const row=ui.el('div','st-scene-links');
  let visible=new Set(),editing=false;
  container.append(row);
  function read(){
    if(!page.owner)return false;
    try{
      const raw=settings.storage?.getItem(settings.prefix+key);
      const value=raw==null?settings.get(key,false):JSON.parse(raw);
      return typeof value==='boolean'?value:null;
    }catch{return null;}
  }
  const toggle=ui.toggle('场景快捷入口',read()===true,value=>{
    if(!page.live()||!page.owner||info.owner()!==page.owner||info.layouts.sync()||read()===null)return false;
    try{settings.set(key,value);paint();return true;}
    catch{shell.notify('场景入口设置未能保存。');return false;}
  },()=>read()===true);
  const field=toggle.querySelector('input');
  field.setAttribute('aria-label','按场景显示快捷入口');
  toggle.prepend(ui.glyph('focus'));
  field.dataset.sceneLinks='';
  options.querySelector('.st-home-prefs').append(toggle);
  const editor=sceneEditor(ctx,page,options,paint);
  function paint(){
    if(!page.live())return;
    const enabled=read();
    field.disabled=!page.owner||enabled===null;
    field.checked=enabled===true;
    editor.show(editing&&enabled===true);
    row.replaceChildren();
    if(enabled!==true)return;
    const [title,ids]=editor.view(info.sceneShortcut());
    const links=panelLinks(ctx,ui,ids.filter(id=>!visible.has(id)),title+'快捷入口');
    if(links)row.append(links);
  }
  function onStorage(e){
    if(e.storageArea!==settings.storage)return;
    if(!e.key||editor.owns(e.key))editor.refresh();
    if(!e.key||e.key===settings.prefix+key||editor.owns(e.key))paint();
  }
  win.addEventListener('storage',onStorage);
  const stop=info.subscribe((_,reason)=>{
    if(['layout','scene','deal','leave'].includes(reason))paint();
  });
  const registry=()=>{editor.refresh(true);paint();};
  ctx.registryChanged.add(registry);
  paint();
  return {
    editing(value){editing=value;paint();},
    shelf(entries){
      // A saved part or detached widget is a different destination. A full
      // panel on another page should stay reachable without paging back.
      const next=new Set(entries.filter(item=>!item.unavailable&&!item.widget&&!item.part).map(item=>item.id));
      if(visible.size===next.size&&[...visible].every(id=>next.has(id)))return;
      visible=next;
      paint();
    },
    destroy(){stop();win.removeEventListener('storage',onStorage);ctx.registryChanged.delete(registry);}
  };
}
