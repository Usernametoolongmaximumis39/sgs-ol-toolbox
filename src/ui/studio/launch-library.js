import {label,pressed,text} from './controls.js';
import {libraryFilter} from './launch-filter.js';
import {catalog} from './parts-catalog.js';
import {matchesPlugin,partKeywords,searchText,searchWords} from './search-index.js';
import {managementMatches} from './search-management.js';
import {KEYS,TITLES,windowIcon,windowPlugin} from './layouts.js';

const categories={game:'牌局',automation:'自动',tools:'工具',manage:'管理',info:'信息',appearance:'外观'};
const kinds=[['plugins','功能','home'],['parts','组件','layout'],['windows','信息窗','windows'],['floats','组合','layers']];
const descriptions={
  deck:'牌名、花色与点数',ledger:'今天的收入与消耗',
  results:'胜率与最近十场',assets:'元宝、玉玺和常用道具'
};
export const windowKey=key=>'window:'+key;
export const partKey=key=>'part:'+key;
export function widgetShortcut(key) {
  return {id:windowKey(key),widget:key,icon:windowIcon(key),name:TITLES[key],description:descriptions[key]};
}
export function sceneHint(id){
  if(id==='shanhetu')return '进入山河图后可用';
  if(id==='cards')return '返回牌局后可用';
  return '当前玩法暂不可用';
}
export function pluginShortcut(ctx,plugin){
  const detachCategory=plugin.categories.find(c=>ctx.floating.canOpen(plugin.id,c));
  const category=detachCategory===plugin.categories[0]?detachCategory:plugin.categories.find(c=>ctx.shell.canShowPlugin(plugin.id,c));
  return {...plugin,detachCategory,openCategory:category,unavailable:category?'':sceneHint(plugin.id)};
}
export function activate(ctx,item,detach=false){
  if(item.widget)return ctx.pin(item.widget);
  if(item.part)return ctx.parts.open(item.part.key);
  const category=item.openCategory||item.categories?.[0];
  if(!item.active||!category){ctx.shell.findPlugin?.(item.id);return;}
  if(!ctx.shell.canShowPlugin(item.id,category)){ctx.shell.notify(sceneHint(item.id));return;}
  if(detach&&item.detachCategory)return ctx.floating.open(item.id,item.detachCategory,undefined,{preservePage:true});
  if(!ctx.shell.showPlugin(item.id,category))ctx.shell.notify('当前场景无法显示该功能，请切换玩法后再试。');
}
export function draggable(ctx,node,item){
  if(item.unavailable)return ()=>{};
  node.dataset.shortcutDrag=item.id;
  if(item.widget)return ctx.dragPin(node,item.widget);
  if(item.part)return ctx.parts.attach(node,item.part.key);
  return ctx.floating.attach(node,item.id,item.detachCategory||item.categories[0]);
}

export function entries(ctx,all){
  const plugins=[],parts=[],windows=[];
  const active=new Map();
  for(const plugin of all){
    if(!plugin.active||!plugin.categories?.length)continue;
    const item=pluginShortcut(ctx,plugin);
    active.set(item.id,item);
    plugins.push({...item,detail:plugin.description||plugin.categories.map(c=>categories[c]).join(' · '),
      terms:plugin.categories.map(c=>categories[c])});
  }
  for(const part of catalog){
    const plugin=active.get(part.id);
    if(!plugin||plugin.detachCategory!==part.category&&!ctx.floating.canOpen(part.id,part.category))continue;
    parts.push({id:partKey(part.key),part,icon:plugin.icon||part.icon,name:part.name,
      detail:plugin.name+(part.note?' · '+part.note:''),terms:[part.plugin,categories[part.category]]});
  }
  for(const key of KEYS){
    if(!ctx.info.has(key))continue;
    windows.push({...widgetShortcut(key),detail:descriptions[key],terms:[active.get(windowPlugin(key))?.name]});
  }
  for(const item of [...plugins,...parts,...windows]){
    item.match=searchText(item.name,item.detail,item.id,...item.terms,partKeywords(item.part?.key));
  }
  return {plugins,parts,windows};
}

// Keep the whole list above the growing session manager. Opening another
// floating panel must not insert a row above the control under the pointer.
export function launchLibrary(ctx,root,page,{current,starred,change}){
  const {ui,info,manager,floating}=ctx,{el,icon,button,glyph}=ui;
  const filter=el('input','qd-field');
  filter.type='search';filter.placeholder='筛选名称或用途';filter.setAttribute('aria-label','筛选功能、组件和信息窗');
  const items=el('div','st-launch-list'),panel=el('div','st-launch-windows');
  const tabs=el('div','st-launch-tabs');
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label','按类型浏览');
  const byKind=new Map(),rows=new Map();
  const none=el('p','qd-small'),help=el('p','qd-small','先拖出一个功能或组件，就能把这组面板一起保存。');
  const alternatives=el('div','st-index-other');
  const hint=el('div','st-launch-hint'),note=el('span'),count=el('span');
  hint.append(glyph('pop'),note,count);
  let mode='plugins',groups={plugins:[],parts:[],windows:[]};
  for(const [kind,title,shape] of kinds){
    const tab=button('',()=>{
      if(!current())return;
      browser.beforeChange();
      mode=kind;
      draw();
      browser.showStart();
      tab.focus({preventScroll:true});
    });
    tab.dataset.launchMode=kind;
    const caption=el('span','',title);
    caption.prepend(glyph(shape));
    tab.append(caption,el('small'));
    tabs.append(tab);byKind.set(kind,tab);
  }
  const browser=libraryFilter(ctx,root,{tabs,filter,hint,items,panel,current,draw});
  const unmount=floating.mountList(panel);
  panel.append(help);
  const empty=()=>{
    const n=floating.list().length,tab=byKind.get('floats');
    const hasPreset=!!info.layouts.extension('studio.floats');
    help.hidden=!!n||hasPreset||mode!=='floats';
    text(tab.lastChild,n?String(n):'');
    label(tab,'浮窗组合 · 已分离 '+n+' 个面板');
    tab.toggleAttribute('data-occupied',!!n||hasPreset);
  };
  function renderRow(item){
    const row=el('div','st-launch-row'),open=button('',()=>current()&&activate(ctx,item),'st-launch-open');
    const copy=el('span','st-launch-copy');
    copy.append(el('strong','',item.name),el('small','',item.unavailable||item.detail));
    open.disabled=!!item.unavailable;
    open.append(glyph(item.icon||'package'),copy);
    const lift=icon('独立显示','pop',()=>current()&&activate(ctx,item,true));
    lift.classList.add('st-launch-lift');
    const star=icon('加入常用','star',()=>{
      if(current()&&change(item.id,star))reflect();
    });
    star.classList.add('st-launch-star');
    row.dataset.shortcut=item.id;
    row.append(open,lift,star);
    const detachable=item.widget||item.part||item.detachCategory;
    const clean=[];
    if(detachable){
      clean.push(draggable(ctx,open,item),draggable(ctx,lift,item));
      open.setAttribute('aria-keyshortcuts','Shift+Enter');
      open.onkeydown=e=>{
        if(e.key!=='Enter'||!e.shiftKey||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
        e.preventDefault();e.stopPropagation();
        if(current()&&!e.repeat)activate(ctx,item,true);
      };
      label(lift,'点击或拖出'+item.name);
    }else lift.hidden=true;
    label(open,[item.name,item.unavailable,item.detail,detachable?'拖出或按 Shift+Enter 独立显示':''].filter(Boolean).join(' · '));
    function reflect(keys=starred()){
      const chosen=keys.includes(item.id);
      pressed(star,chosen);label(star,chosen?'从常用移除':'加入常用');
    }
    function update(){
      if(!detachable)return;
      const shown=item.widget
        ?info.layouts.get(item.widget).open&&!info.layouts.get(item.widget).edge
        :item.part?ctx.parts.selected(item.part.id).includes(item.part.key)
          :floating.has(item.id,item.detachCategory);
      if(shown===lift.hasAttribute('data-located'))return;
      lift.toggleAttribute('data-located',shown);
      lift.replaceChildren(glyph(shown?'focus':'pop'));
      label(lift,shown?'定位'+item.name:'点击或拖出'+item.name);
    }
    return {row,reflect,update,remove(){for(const off of clean)off();row.remove();}};
  }
  function draw(search=false){
    if(!page.live())return;
    const query=searchWords(filter.value);
    const found={};
    for(const [kind,group] of Object.entries(groups))
      found[kind]=query.length?group.filter(x=>matchesPlugin(x.match,query,x.id)):group;
    if(search&&query.length&&!browser.scoped()&&!found[mode]?.length)
      mode=Object.keys(found).find(key=>found[key].length)||mode;
    for(const [key,tab] of byKind){
      pressed(tab,key===mode);
      if(!found[key])continue;
      const total=String(found[key].length);
      text(tab.lastChild,total);label(tab,tab.firstChild.textContent+' · '+total+' 项');
    }
    const view=browser.paint(mode,groups[mode]||[],found[mode]||[]);
    empty();
    text(note,mode==='plugins'?'拖出独立使用':'点按或拖出单独显示');
    text(count,view.length+' 项');
    if(browser.choosing())return;
    const keep=new Set(view.map(x=>x.id));
    for(const [id,entry] of rows)if(!keep.has(id)){entry.remove();rows.delete(id);}
    alternatives.remove();
    if(!view.length){
      text(none,manager.initializing?'正在载入插件…':query.length?'当前范围没有匹配项':'当前没有可用的'+byKind.get(mode).firstChild.textContent);
      items.append(none);
      if(query.length){
        alternatives.replaceChildren();
        const destinations=managementMatches(query.join(''));
        if(destinations.length){
          text(none,destinations.map(x=>x.title).join('、'));
          alternatives.append(button('在「找功能」中查看',()=>{
            if(current())ctx.desk.open('search',{query:filter.value});
          }));
        }
        for(const [kind,group] of Object.entries(found)){
          if(!group.length)continue;
          const title=(mode===kind?'全部':'')+byKind.get(kind).firstChild.textContent+' · '+group.length+' 项';
          const go=button(title,()=>{
            if(!current())return;
            browser.clearGroup(kind);
            byKind.get(kind).click();
            filter.focus({preventScroll:true});
          });
          go.dataset.indexMatch=kind;
          alternatives.append(go);
        }
        const clear=button('清空关键词',()=>{
          if(!current())return;
          filter.value='';filter.oninput();filter.focus({preventScroll:true});
        });
        alternatives.append(clear);items.append(alternatives);
      }
      return;
    }
    none.remove();
    const saved=starred();
    let before=items.firstChild;
    for(const item of view){
      const token=JSON.stringify([item.name,item.icon,item.detail,item.detachCategory,item.openCategory,item.categories,item.unavailable]);
      let entry=rows.get(item.id);
      if(entry&&entry.token!==token){
        if(before===entry.row)before=before.nextSibling;
        entry.remove();entry=null;
      }
      if(!entry){
        entry=renderRow(item);entry.token=token;rows.set(item.id,entry);
      }
      if(before!==entry.row)items.insertBefore(entry.row,before);
      before=entry.row.nextSibling;
      entry.reflect(saved);entry.update();
    }
  }
  function update(){
    if(!page.live())return;
    empty();
    for(const entry of rows.values())entry.update();
  }
  const stop=floating.subscribe(update);
  const stopParts=ctx.parts.subscribe(update);
  const stopLayout=info.subscribe((_,reason)=>{
    if(['layout','floats',...KEYS].includes(reason))update();
  });
  filter.oninput=()=>{browser.beforeChange();draw(true);browser.showStart();};
  filter.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&current()&&!browser.choosing()){
      e.preventDefault();e.stopPropagation();
      const first=items.querySelector('.st-launch-open');
      if(!first||e.repeat)return;
      if(e.shiftKey&&!first.nextElementSibling.hidden)first.nextElementSibling.click();
      else first.click();
    }
  };
  return {
    draw(){groups=entries(ctx,manager.list());draw();},
    reflect(){const saved=starred();for(const entry of rows.values())entry.reflect(saved);},
    destroy(){
      stop();stopParts();stopLayout();browser.destroy();unmount();
      for(const entry of rows.values())entry.remove();
      rows.clear();
    }
  };
}
