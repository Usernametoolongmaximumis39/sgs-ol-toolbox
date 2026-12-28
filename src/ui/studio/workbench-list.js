import {entries,activate,draggable} from './launch-library.js';
import {benchCatalog,benchCategories} from './workbench-model.js';
import {favorite,saved} from './shortcuts.js';
import {KEYS,windowIcon} from './layouts.js';
import {glance} from './glance.js';
import {viewFor} from './reading.js';
import {label,pressed,text,hidden} from './controls.js';
import {catalog} from './parts-catalog.js';
import {normalize,partKeywords,searchText} from './search-index.js';
import {managementMatches} from './search-management.js';

// Navigation changes the list in the workbench only. Committing an actual
// open is explicit, so browsing never discards the user's current panel.
export function benchList(ctx,root,controls,draft,life){
  const {ui,manager,info}=ctx;
  const {el,button,glyph,icon,action}=ui;
  const {query,reset,categories,figures,main,count,status}=controls;
  const {live,closeOverlay}=life;
  const rail=el('div','wb-rail'),view=el('div','wb-view');
  rail.setAttribute('role','group');rail.setAttribute('aria-label','选择功能');
  const unavailable=el('div','wb-empty');
  const emptyHeading=el('strong'),emptyText=el('span');
  const again=button('查看全部',()=>{
    if(!live())return;
    query.value='';draft.category='all';draw('reset');
  });
  const find=button('在「找功能」中查看',()=>{
    if(!live())return;
    const value=query.value;
    ctx.workbench.close();
    ctx.desk.open('search',{query:value});
  });
  unavailable.append(glyph('search'),emptyHeading,emptyText,find,again);
  main.append(rail,view,unavailable);
  const groups=new Map(),rows=new Map(),launchers=new Map(),stars=new Map(),short=new Map();
  const cleaners=[],selectedClean=[],starred=new Set();
  let library,matches=[],selectedId=draft.selected,detailTag,syncTag,mainAction;
  query.value=draft.query||'';
  function keyFor(){return draft.category+'\n'+query.value.trim();}
  function remember(){
    draft.query=query.value;
    draft.selected=selectedId;
    draft.scroll=rail.scrollTop;draft.detailOffset=view.scrollTop;
  }
  function show(item,detach=false){
    if(!live()||!item||info.layouts.sync())return;
    if(item.unavailable){ctx.shell.notify(item.unavailable);return;}
    closeOverlay();
    activate(ctx,item,detach);
  }
  function place(node,item){
    const cleanup=draggable(ctx,node,item);
    node.dataset.wbDrag=item.id;
    node.setAttribute('aria-keyshortcuts','Shift+Enter');
    node.onkeydown=e=>{
      if(e.key!=='Enter'||!e.shiftKey||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
      e.preventDefault();e.stopPropagation();
      if(!e.repeat)show(item,true);
    };
    return ()=>{cleanup?.();node.onkeydown=null;};
  }
  function mark(node,item){
    const chosen=starred.has(item.id);
    pressed(node,chosen);
    label(node,chosen?'从常用移除'+item.name:'收藏'+item.name);
  }
  function favoriteControl(item){
    const star=icon('', 'star',()=>{
      if(!live()||!star.isConnected)return;
      if(favorite(ctx,item.id,star))reflect();
    });
    star.dataset.wbStar=item.id;
    mark(star,item);
    stars.set(star,item);
    selectedClean.push(()=>stars.delete(star));
    return star;
  }
  function reflect(){
    if(!live())return;
    starred.clear();
    for(const id of saved(ctx))starred.add(id);
    for(const [node,item] of stars)mark(node,item);
    for(const [id,{node}] of rows)node.toggleAttribute('data-saved',starred.has(id));
    // The saved tab is a snapshot while editing. Do not erase the row
    // between pointer releases when a player wants to restore a favorite.
    if(draft.category==='saved')text(status,'已更新常用 · 再点「常用」刷新列表');
  }
  function active(item){
    if(item.widget){
      const row=info.layouts.get(item.widget);
      return row.open&&!row.edge;
    }
    if(item.part)return ctx.parts.selected(item.part.id).includes(item.part.key);
    return !!item.detachCategory&&ctx.floating.has(item.id,item.detachCategory);
  }
  function describeAction(row){
    if(!row)return;
    const merge=!row.plugin.unavailable&&!query.value.trim()&&ctx.floating.list().some(item=>!item.minimized);
    text(status,row.plugin.unavailable?'点星标可提前放进常用':query.value.trim()?'回车打开所选 · Shift + 回车单独显示':
      merge?'拖到浮窗标题上稍停，即可合并':'拖出单独显示，拖到常用可收藏');
  }
  function syncStatus(){
    if(!live())return;
    if(draft.category!=='saved')describeAction(matches.find(row=>row.plugin.id===selectedId));
    if(mainAction){
      const {node,item}=mainAction;
      const detached=active(item);
      if(mainAction.detached!==detached){
        mainAction.detached=detached;
        node.firstChild.replaceWith(glyph(detached?'dock':'layout'));
        text(node.lastChild,detached?'收回主窗':'打开功能');
        label(node,(detached?'把浮窗收回主面板 · ':'在主面板打开 · ')+item.name);
      }
    }
    for(const [node,item] of launchers){
      const visible=active(item);
      if(visible===node.hasAttribute('data-wb-active')&&node.hasAttribute('data-wb-ready'))continue;
      node.dataset.wbReady='';
      node.toggleAttribute('data-wb-active',visible);
      let caption=visible?'定位':'单独显示';
      if(item.widget)caption=visible?'定位':'显示';
      if(!item.widget)label(node,caption+item.name+' · '+item.detail);
      if(!item.widget){
        const next=glyph(visible?'focus':'pop');
        if(item.part)node.lastChild.replaceWith(next);
        else{
          node.firstChild.replaceWith(next);
          text(node.lastChild,caption);
        }
      }
    }
  }
  const watch=(node,item,detach)=>{
    launchers.set(node,item);
    detach.push(()=>launchers.delete(node));
  };
  function figuresFor(key){
    if(!library||!live())return;
    for(const k of KEYS)if(!key||key===k){
      const link=short.get(k);
      if(link)link.refresh(viewFor(ctx,k));
    }
  }
  function prepareFigures(){
    const stamp=library.windows.map(w=>w.id).join(' ');
    if(syncTag===stamp)return;
    for(const entry of short.values())entry.dispose();
    short.clear();figures.replaceChildren();
    syncTag=stamp;
    figures.style.setProperty('--wb-count',String(Math.max(1,library.windows.length)));
    for(const item of library.windows){
      const node=button('',()=>show(item),'wb-figure');
      const refresh=glance(ui,node,item.widget,windowIcon(item.widget));
      const stops=[place(node,item)];
      watch(node,item,stops);
      node.dataset.wbWindow=item.widget;
      figures.append(node);
      short.set(item.widget,{node,refresh,dispose:()=>{for(const fn of stops)fn();}});
    }
    figures.hidden=!library.windows.length;
    figuresFor();
  }
  for(const [id,caption] of benchCategories){
    const node=button(caption,()=>{
      if(!live())return;
      draft.category=id;draw('reset');node.focus({preventScroll:true});
    });
    if(id==='saved')node.prepend(glyph('star'));
    node.dataset.wbCategory=id;
    categories.append(node);groups.set(id,node);
  }
  function releaseDetail(){
    for(const remove of selectedClean.splice(0))remove();
    mainAction=null;
    view.replaceChildren();
  }
  function describe(row,keep){
    const {plugin,parts,all}=row;
    const tag=JSON.stringify([plugin.id,plugin.name,plugin.detail,plugin.openCategory,plugin.detachCategory,plugin.unavailable,parts.map(p=>[p.id,p.name,p.detail])]);
    if(detailTag===tag)return;
    detailTag=tag;
    const scroll=keep?view.scrollTop:0;
    releaseDetail();
    const head=el('div','wb-feature-head'),copy=el('div','wb-copy');
    const title=el('h3','',plugin.name);
    copy.append(title,el('p','',plugin.detail));
    const asset=el('div','wb-feature-icon');asset.append(glyph(plugin.icon||'package'));
    head.append(asset,copy,favoriteControl(plugin));
    if(plugin.unavailable){
      const note=el('div','wb-none');
      note.append(glyph('info'),el('span','',plugin.unavailable));
      view.append(head,note);
    }else openActions(plugin,head);
    if(parts.length){
      const group=el('div','wb-components'),heading=el('div','wb-section');
      heading.append(el('strong','',plugin.unavailable?'可提前收藏':'可拆组件'),el('span','',String(parts.length)));
      group.append(heading);
      for(const item of parts){
        const line=el('div','wb-unit');
        const words=el('span');
        words.append(el('strong','',item.name),el('small','',item.part.note||'单独使用'));
        if(item.unavailable){
          const preview=el('div','wb-part wb-pending');
          preview.dataset.wbPending=item.part.key;
          preview.append(words);line.append(preview);
        }else{
          const open=button('',()=>show(item,true),'wb-part');
          open.dataset.wbPart=item.part.key;
          open.append(glyph('grip'),words,glyph('pop'));
          selectedClean.push(place(open,item));
          watch(open,item,selectedClean);
          line.append(open);
        }
        line.append(favoriteControl(item));group.append(line);
      }
      view.append(group);
    }
    if(parts.length<all.length){
      const reveal=button('查看全部 '+all.length+' 个组件',()=>{
        if(!live())return;
        query.value='';draft.category='all';draw('preserve');
        rows.get(plugin.id)?.node.focus();
      },'wb-show-all');
      view.append(reveal);
    }else if(!all.length&&!plugin.unavailable){
      const hint=el('div','wb-none');
      hint.append(glyph(plugin.detachCategory?'windows':'layout'),el('span','',plugin.detachCategory?'这项功能可整页拖出使用':'请在主窗使用这项功能'));
      view.append(hint);
    }
    view.scrollTop=scroll;
    syncStatus();
  }
  function openActions(plugin,head){
    const actions=el('div','wb-openers');
    let press;
    const go=action('打开功能','layout',()=>{
      const before=press;press=undefined;
      if(!live()||info.layouts.sync()||mainAction?.node!==go||!go.isConnected)return;
      const detached=active(plugin);
      if((before??mainAction.detached)!==detached)return;
      if(!detached)return show(plugin);
      closeOverlay();
      ctx.floating.dock(plugin.id);
    },'wb-primary');
    mainAction={node:go,item:plugin};
    go.onpointerdown=()=>{press=mainAction?.detached;};
    go.onpointercancel=()=>{press=undefined;};
    go.onkeydown=e=>{if(e.key===' '||e.key==='Enter')press=mainAction?.detached;};
    go.dataset.wbMain=plugin.id;
    actions.append(go);
    if(plugin.detachCategory){
      const lift=action('单独显示','pop',()=>show(plugin,true),'wb-detach');
      lift.dataset.wbLift=plugin.id;watch(lift,plugin,selectedClean);
      selectedClean.push(place(lift,plugin));actions.append(lift);
    }
    view.append(head,actions);
  }
  function select(row,reveal=false,keep=false){
    selectedId=row?.plugin.id;
    for(const [id,{node}] of rows){
      pressed(node,id===selectedId);
      node.tabIndex=id===selectedId?0:-1;
    }
    if(!row){
      detailTag=null;releaseDetail();return;
    }
    describeAction(row);
    describe(row,keep);
    if(reveal){
      const node=rows.get(selectedId)?.node;
      if(!node)return;
      const rect=node.getBoundingClientRect(),area=rail.getBoundingClientRect();
      if(rect.top<area.top+3)rail.scrollTop-=area.top+3-rect.top;
      else if(rect.bottom>area.bottom-3)rail.scrollTop+=rect.bottom-area.bottom+3;
    }
  }
  function rowFor(item){
    const id=item.id;
    let slot=rows.get(id);
    if(slot)return slot;
    const node=button('',()=>{
      if(live())select(matches.find(r=>r.plugin.id===id),true);
    },'wb-project');
    node.dataset.wbProject=id;
    const title=el('span'),badge=el('small');
    node.append(glyph(item.icon||'package'),title,badge);
    slot={node,title,badge};
    rows.set(id,slot);
    return slot;
  }
  let marked=[],filter='';
  function draw(cause){
    if(!live())return;
    const q=query.value.trim(),fresh=cause==='reset'||cause==='search';
    const loading=cause==='init';
    hidden(reset,!query.value);
    if(loading||cause==='registry'){
      library=entries(ctx,manager.list());
      // A known component can be bookmarked before its scene is loaded.
      // There is no placeholder panel and no game state to read yet.
      for(const plugin of library.plugins){
        if(!plugin.unavailable)continue;
        for(const part of catalog.filter(p=>p.id===plugin.id)){
          const id='part:'+part.key;
          library.parts.push({id,part,name:part.name,detail:part.note,unavailable:plugin.unavailable,
            match:searchText(partKeywords(part.key),part.note,id,plugin.name)});
        }
      }
      prepareFigures();
    }
    const seenCategories=new Set(library.plugins.flatMap(p=>p.categories));
    if(!groups.has(draft.category)||(!['all','saved'].includes(draft.category)&&!seenCategories.has(draft.category)))draft.category='all';
    for(const [id,node] of groups){
      hidden(node,!['all','saved'].includes(id)&&!seenCategories.has(id));
      pressed(node,id===draft.category);
    }
    if(loading||fresh)marked=[...starred];
    const old=filter;
    filter=keyFor();
    matches=benchCatalog(library,{query:q,category:draft.category,starred:marked});
    const retain=new Set(matches.map(row=>row.plugin.id));
    for(const [id,{node}] of rows){
      if(!retain.has(id)){node.remove();rows.delete(id);}
    }
    const top=fresh?0:loading?draft.scroll||0:rail.scrollTop;
    let before=rail.firstElementChild,parts=0,pending=0;
    for(const row of matches){
      const {plugin}=row,amount=plugin.unavailable?0:row.parts.length;
      const {node,title,badge}=rowFor(plugin);
      if(node!==before)rail.insertBefore(node,before);
      before=node.nextElementSibling;
      text(title,plugin.name);
      text(badge,amount?String(amount):'');
      badge.hidden=!amount;
      label(node,plugin.name+(amount?' · '+amount+' 个可拆组件':'')+' · '+(plugin.unavailable||plugin.detail));
      node.toggleAttribute('data-saved',starred.has(plugin.id));
      parts+=amount;
      if(plugin.unavailable)pending+=row.parts.length;
    }
    const empty=matches.length===0;
    hidden(rail,empty);hidden(view,empty);hidden(unavailable,!empty);
    if(empty){
      const favorites=!q&&draft.category==='saved';
      const links=q?managementMatches(normalize(q)):[];
      text(emptyHeading,links.length?'工具箱管理':q?'没有找到匹配的功能':favorites?'还没有可用的常用功能':'暂无可用功能');
      text(emptyText,links.length?links.map(x=>x.title).join('、'):q?'试试名称、用途或组件名':favorites?'选中一项功能，点星标收藏整页或单个组件':'在插件市场启用需要的插件后，就能在这里看到它们');
      find.hidden=!links.length;
      again.hidden=!!links.length||!q&&!favorites;
    }
    text(count,matches.length+' 项功能 · '+(pending&&!parts?pending+' 个待用组件':parts+' 个组件'));
    count.title=pending?'当前可用 '+parts+' 个组件，另有 '+pending+' 个组件可提前收藏':'';
    if(empty)text(status,'');
    rail.scrollTop=top;
    const previous=matches.find(r=>r.plugin.id===selectedId);
    const row=fresh?matches[0]:previous||matches[0];
    select(row,fresh||!previous||cause==='preserve',old===filter&&!fresh);
    if(loading&&previous)view.scrollTop=draft.detailOffset||0;
    if(fresh||!previous)view.scrollTop=0;
    syncStatus();
  }
  function step(e,fromInput=false){
    if(e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey||!live()||!matches.length)return;
    const go=e.key==='Enter'&&fromInput;
    const i=matches.findIndex(row=>row.plugin.id===selectedId);
    if(go){
      e.preventDefault();e.stopPropagation();
      if(e.repeat||i<0)return;
      const item=matches[i].best;
      show(item,e.shiftKey&&(!!item.part||!!item.widget||!!item.detachCategory));
      return;
    }
    if(e.shiftKey||(!['ArrowUp','ArrowDown'].includes(e.key)&&(fromInput||!['Home','End'].includes(e.key))))return;
    e.preventDefault();e.stopPropagation();
    const j=e.key==='Home'?0:e.key==='End'?matches.length-1:(i+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length;
    select(matches[j],true);
    if(!fromInput)rows.get(selectedId)?.node.focus({preventScroll:true});
  }
  function clear(){
    query.value='';draw('search');query.focus({preventScroll:true});
  }
  reset.onclick=clear;
  query.oninput=()=>draw('search');
  query.onkeydown=e=>step(e,true);
  rail.onkeydown=e=>step(e);
  const registry=()=>draw('registry');
  ctx.registryChanged.add(registry);
  ctx.shortcutsChanged.add(reflect);
  cleaners.push(()=>{ctx.registryChanged.delete(registry);ctx.shortcutsChanged.delete(reflect);});
  cleaners.push(ctx.parts.subscribe(syncStatus),ctx.floating.subscribe(syncStatus));
  cleaners.push(info.subscribe((key,reason)=>{
    if(!live())return;
    if(['scene','removed','opened','registered'].includes(reason))registry();
    if(!key||KEYS.includes(key))figuresFor(key);
    if(reason!=='data')syncStatus();
  }));
  reflect();
  draw('init');
  return {clear,remember,dispose(){
    releaseDetail();
    for(const entry of short.values())entry.dispose();
    for(const stop of cleaners)stop();
  }};
}
