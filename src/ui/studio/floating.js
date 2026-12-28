import {label,pressed,text} from './controls.js';
import {createFrame} from './floating-frame.js';
import {mountCombinations} from './floating-presets.js';
import {mountFloatingDock} from './floating-dock.js';
import {createTabs} from './floating-tabs.js';
import {avoidCollisions,packFolded,recoverGroupTitles,spreadFolded} from './floating-avoid.js';
import palette from './palette.css';
import workspace from './workspace.css';
import styles from './floating.css';
import prepStyles from './deck-prep.css';

// Main-panel renders have a short lifetime. Keep each registered plugin group
// under exactly one owner: a dock while attached, the floating host otherwise.
// No cached plugin HTML or cloned controls. Disabled/removed slots lose their
// subscriptions synchronously, including when a different category is showing.
export function createFloating(ctx) {
  const {shell,scope,win,ui,info,bindDrag,settings,themes}=ctx;
  const {el,icon,button,glyph}=ui;
  const docks=new Map(),windows=new Map(),sessions=new WeakMap(),skipBodies=new WeakSet();
  const scopedHosts=new WeakMap(),borrowed=new Map();
  const listeners=new Set();
  const tabs=createTabs(ctx,windows,{raise,changed,batch});
  const inactiveLayer='2147482910';
  let batching=0,pending=false;
  let transferring=null,cache,sharedSheet,disposed=false,temporary,registered,appendPanel,active,pendingCards;
  const remember=(page,id)=>{temporary={page,id,owner:info.owner()};};
  const forget=()=>{temporary=null;};
  function page(key) {
    if(pendingCards&&(pendingCards.owner!==info.owner()||
      !registered?.('game').includes(pendingCards.panel)))pendingCards=null;
    if(temporary&&(temporary.page!==key||temporary.owner!==info.owner()||
      !ctx.manager.list().some(p=>p.id===temporary.id&&p.enabled)))forget();
  }
  function selection(key) {
    return temporary?.page===key?temporary.id:undefined;
  }
  const sourceStyle=el('style','',styles);
  shell.shadow.append(sourceStyle);
  function mountStyles(root) {
    cache??=ctx.coreStyles()+palette+workspace+styles+prepStyles;
    if('adoptedStyleSheets' in root&&win.CSSStyleSheet?.prototype.replaceSync)try{
      if(!sharedSheet){
        const sheet=new win.CSSStyleSheet();
        sheet.replaceSync(cache);sharedSheet=sheet;
      }
      root.adoptedStyleSheets=[sharedSheet];
      return ()=>{root.adoptedStyleSheets=[];};
    }catch{/* Fall back to an ordinary shadow stylesheet on older engines. */}
    const node=el('style','',cache);root.append(node);
    return ()=>node.remove();
  }
  function changed() {
    if(disposed)return;
    if(batching){pending=true;return;}
    tabs.refresh();
    for(const fn of [...listeners])fn();
  }
  // Opening a stored group can cause separate open, select and collapse
  // notifications for each member. The launcher only needs the final list.
  function batch(fn){
    batching++;
    try{return fn();}
    finally{
      batching--;
      if(!batching&&pending){pending=false;changed();}
    }
  }
  function subscribeParts(fn){
    return ctx.parts?.subscribe?.(()=>{if(batching)pending=true;else fn();});
  }
  function subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
  function list(){
    const groups=new Map();
    for(const id of windows.keys()){
      const group=tabs.groupOf(id);
      if(group&&!groups.has(group))groups.set(group,groups.size+1);
    }
    return [...windows.values()].map(s=>({id:s.id,name:s.name,category:s.category,minimized:s.frame.minimized,
      ...s.frame.description(),...tabs.summary(s.id),stackNumber:groups.size>1?groups.get(tabs.groupOf(s.id)):undefined}));
  }
  function raise(id,explicit=true){
    if(id&&explicit)ctx.raiseLayer?.('floating');
    const reordered=active!==id;
    active=id;
    for(const {id:key,frame} of windows.values()){
      const top=key===id;
      // Narrow devices may have no room for a complete panel beside the HUD.
      // Keep the focused title bar operable; tapping the HUD raises it again.
      frame.host.style.zIndex=top?ctx.depth(frame.host):inactiveLayer;
      frame.host.toggleAttribute('data-float-active',top);
    }
    // Tab can surface a covered strip without moving either window. The
    // shortcut for the newly hidden title must follow that change of layer.
    if(reordered)tabs.updateFolded();
  }
  function lower(){if(active)raise(null);}
  function keepControlsVisible(){
    // Batch open and multi-select both expect another tap on the same row.
    // Leave overlapping windows reachable through their locate buttons.
    const frame=windows.get(active)?.frame;
    if(!frame)return;
    const a=frame.host.getBoundingClientRect(),b=shell.host.getBoundingClientRect();
    if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)ctx.raiseLayer('hud');
  }
  function releaseRender(session){
    for(const stop of session.releases.splice(0))try{stop();}catch(error){win.console.warn('[工具箱浮窗] 面板清理失败',error);}
  }
  function disposeSession(session) {
    if(!session||session.disposed)return;
    session.disposed=true;
    sessions.delete(session.body);
    releaseRender(session);
    session.frame?.dispose();
  }
  function remove(id){
    const session=windows.get(id);if(!session)return;
    ctx.parts?.clear(id,true,false);
    tabs.discard(id);
    if(active===id)active=null;
    windows.delete(id);disposeSession(session);changed();
  }
  function ownerChanged(){
    let refresh=!!temporary&&temporary.owner!==info.owner();
    if(refresh)forget();
    for(const [id,s] of windows)if(s.frame.owner!==info.owner()){remove(id);refresh=true;}
    if(refresh&&!scope.closed)shell.render();
  }
  function invalidate(panel){
    const id=panel.groupWith||panel.pluginId,session=windows.get(id);
    // A background restart may unregister and immediately re-register all
    // panels. Keep navigation while the plugin is still enabled. page()
    // rejects a disabled or removed plugin on the next rendering pass.
    if(session?.category===panel.category)remove(id);
    const loan=borrowed.get(id);
    if(loan?.category===panel.category)disposeSession(loan);
  }
  function gameChanged(available){
    for(const [id,s] of windows)if(s.category==='game'&&s.members.some(spec=>!available.includes(spec)))remove(id);
  }
  function sessionFor(node){
    for(let parent=node;parent;parent=parent.parentElement)if(sessions.has(parent))return sessions.get(parent);
  }
  function capture(node,stop) {
    const session=sessionFor(node);
    if(!session||session.disposed)return false;
    session.releases.push(stop);
    if(pendingCards&&node.dataset.panelId==='cards:cards'){
      const saved=pendingCards;pendingCards=null;
      if(saved.panel===session.panel&&saved.owner===info.owner()){
        for(const selector of saved.open){
          const details=node.querySelector(selector);
          if(details)details.open=true;
        }
        restoreCardQuery(node,session,saved.filters);
      }
    }
    return true;
  }
  function owns(node){return !!sessionFor(node);}
  function stub(slot){
    slot.unmount?.();
    slot.unmount=mountFloatingDock(ctx,slot,windows.get(slot.id).frame,{focus,dock,subscribe,keepControlsVisible});
  }

  // The bundled card viewer keeps these four read-only filters in its render
  // closure. Names are populated lazily when the query is visible. Never
  // replay clicks or input events on any other plugin or settings field.
  let deferredFilters=new WeakMap();
  const cardSelect=(section,label)=>section.querySelector('.sgs-card-query select[aria-label="'+label+'"]');
  function readCardQuery(section){
    const labels=['按牌名筛选','按花色筛选','按点数筛选','按牌区筛选'];
    return labels.map(label=>{
      const select=cardSelect(section,label);
      return [label,select?.options.length?select.value:deferredFilters.get(select)];
    }).filter(([,value])=>value);
  }
  function restoreCardQuery(section,session,filters){
    for(const [label,value] of filters){
      const select=cardSelect(section,label);
      if(!select)continue;
      const restore=()=>{
        if(!select.options.length)return false;
        if([...select.options].some(o=>o.value===value)&&!select.value){
          select.value=value;
          select.dispatchEvent(new win.Event('change'));
        }
        return true;
      };
      if(restore())continue;
      // A component may return to a deliberately folded query, then detach
      // again before the plugin creates its name options. Carry its pending
      // choice to the next host without forcing the disclosure open.
      deferredFilters.set(select,value);
      const observer=new win.MutationObserver(()=>{
        if(session.disposed||!select.isConnected||deferredFilters.get(select)!==value||restore()){
          deferredFilters.delete(select);observer.disconnect();
        }
      });
      observer.observe(select,{childList:true});
      session.releases.push(()=>{deferredFilters.delete(select);observer.disconnect();});
    }
  }
  function transfer(session,target){
    const source=session.body;
    if(session.panel.id==='backgrounds:main'){
      // The background picker mounts its scoped CSS outside the panel. Carry
      // that stylesheet in either direction, including direct opens from the
      // launchpad, without remounting the file input or changing its value.
      const find=root=>[...root.querySelectorAll('style')].find(node=>
        node.textContent.includes('[data-sgs-backgrounds] .bg-mode')&&
        node.textContent.includes('[data-sgs-backgrounds] .bg-actions'));
      const root=target.getRootNode(),style=find(source.getRootNode());
      if(style&&!find(root)){
        const copy=el('style','',style.textContent);
        root.append(copy);session.releases.push(()=>copy.remove());
      }
    }
    sessions.delete(source);sessions.set(target,session);session.body=target;
    const cards=session.id==='cards'&&session.panel.id==='cards:cards';
    // The trial cards renderer captures its original host and scroll container
    // in visibility observers. Moving those nodes alone freezes card updates as
    // soon as the old HUD collapses. Rebind this renderer only, without running
    // a second instance or writing any settings. Keep native disclosure state.
    const cardSection=cards&&source.querySelector('[data-panel-id="cards:cards"]');
    const disclosures=cardSection?[...cardSection.querySelectorAll('details')].map(n=>n.open):[];
    const filters=cardSection&&readCardQuery(cardSection);
    if(cardSection)releaseRender(session);
    target.replaceChildren();
    while(source.firstChild)target.append(source.firstChild);
    if(cardSection) {
      cardSection.replaceChildren();
      try{
        const release=session.panel.render(cardSection,{groupTabs:[]});
        if(typeof release==='function')session.releases.push(release);
        afterPanel(session,session.panel,target);
        for(const [i,details] of [...cardSection.querySelectorAll('details')].entries()){
          if(i<disclosures.length&&details.open!==disclosures[i])details.open=disclosures[i];
        }
        restoreCardQuery(cardSection,session,filters);
      }catch(error){
        cardSection.append(el('div','error','卡牌面板载入失败，请收回后重试。'));
        win.console.warn('[工具箱浮窗]',error);
      }
    }
  }
  function returnTo(session,slot) {
    ctx.parts?.clear(session.id,true,false);
    tabs.discard(session.id);
    if(active===session.id)active=null;
    windows.delete(session.id);
    slot.session=session;
    const frame=session.frame;
    session.frame=undefined;
    // Direct opens subscribed to the detached root's shared control style.
    // When the HUD has no other live panels it needs its own subscription.
    if(session.needsHudStyles&&session.panel.id!=='cards:cards'){
      session.releases.push(ctx.acquirePluginStyles(shell.shadow,win.document));
      session.needsHudStyles=false;
    }
    transfer(session,slot.body);
    frame.dispose();
    changed();
  }
  function bind(panel,body,cleanups,available) {
    if(!panel.pluginId||panel.placeholder||disposed)return;
    const id=panel.pluginId,name=panel.pluginName||panel.title||id,category=panel.category;
    const members=available.filter(p=>p.groupWith===id||!p.groupWith&&p.pluginId===id);
    const slot={id,name,category,panel,body,owner:info.owner()};
    docks.set(id,slot);
    cleanups.push(()=>{
      slot.unmount?.();
      if(docks.get(id)===slot)docks.delete(id);
      if(slot.session&&panel.id==='cards:cards'&&!scope.closed){
        const filters=readCardQuery(body);
        // A newly mounted cards panel deliberately starts with its display
        // settings folded. Preserve the current hand query across categories.
        const open=['details.sgs-card-possibilities'].filter(selector=>body.querySelector(selector)?.open);
        pendingCards=filters.length||open.length?{panel,owner:slot.owner,filters,open}:null;
      }
      disposeSession(slot.session);
    });
    let session=windows.get(id);
    if(session?.category===category&&(session.frame.owner!==info.owner()||session.members.length!==members.length||members.some(p=>!session.members.includes(p)))) {
      remove(id);session=null;
    }
    if(session?.category===category){
      skipBodies.add(body);
      if(transferring===session)returnTo(session,slot);
      else stub(slot);
      return;
    }
    slot.session={id,name,category,panel,body,members,releases:[]};
    sessions.set(body,slot.session);
  }
  function has(id,category){
    const session=windows.get(id);
    return !!session&&session!==transferring&&(!category||session.category===category);
  }
  function focus(id,selector){
    if(disposed)return null;
    ownerChanged();
    if(selector)ctx.parts?.reveal(id,selector);
    const target=windows.get(id)?.frame.focus(selector)||null;
    if(target&&!batching)ctx.desk.visited?.(id);
    return target;
  }
  function dock(id) {
    if(disposed||transferring)return;
    ownerChanged();
    const session=windows.get(id);if(!session)return;
    // showPlugin creates a fresh dock even after a category change. bind()
    // moves the live group back before the shell would render a second copy.
    transferring=session;
    try{
      if(!shell.showPlugin(id,session.category)&&windows.has(id))shell.notify('当前场景没有可用面板，请稍后重试。');
    }finally{transferring=null;}
  }
  function hostFor(panel) {
    if(!['cards:cards','backgrounds:main'].includes(panel.id))return el('div');
    // These renderers install a stylesheet once per ShadowRoot with a
    // plugin-scope cleanup. Reuse their empty host across detach/return
    // cycles so each owns only one style and cleanup per registration.
    if(!scopedHosts.has(panel))scopedHosts.set(panel,el('div'));
    return scopedHosts.get(panel);
  }
  const frames={styles:mountStyles,raise,ownerChanged,dock,changed,hostFor,tabs,
    hasPeers:()=>windows.size>1,frame:id=>windows.get(id)?.frame};
  const membersFor=(id,category)=>registered(category).filter(p=>p.groupWith===id||!p.groupWith&&p.pluginId===id);
  function canOpen(id,category) {
    if(!id||!category||disposed||scope.closed||!registered)return false;
    const group=membersFor(id,category);
    if(!group.some(p=>!p.groupWith&&!p.placeholder))return false;
    if(id==='cards'&&(group.length!==1||group[0].id!=='cards:cards'))return false;
    return ctx.manager.list().some(item=>item.id===id&&item.active&&!item.maintenance);
  }
  function capable(slot){
    return !!slot&&canOpen(slot.id,slot.category);
  }
  function standalone(id,category){
    const members=membersFor(id,category),panel=members.find(p=>!p.groupWith);
    const name=panel.pluginName||panel.title||id;
    return {id,name,category,panel,members,releases:[],needsHudStyles:true};
  }
  function afterPanel(session,panel,body){
    const after=ctx.desk.afterPanel?.(panel,body);
    if(typeof after==='function')session.releases.push(after);
  }
  function mount(session,body){
    const {members}=session,tabHosts=new Map();
    const render=appendPanel;
    session.body=body;sessions.set(body,session);
    for(const panel of members)if(panel.groupTabs&&!tabHosts.has(panel.pluginId))tabHosts.set(panel.pluginId,panel);
    const external={members,tabHosts};
    for(const panel of members){
      if(session.disposed)return;
      if(panel.groupWith)continue;
      ctx.desk.attach?.(panel,body);
      render(panel,body,external);
      afterPanel(session,panel,body);
    }
    for(const panel of members){
      if(session.disposed)return;
      if(panel.groupWith&&(!panel.groupTab||!tabHosts.has(panel.groupWith)))render(panel,body,external);
    }
  }
  // Synchronous actions (e.g. a reveal-size preset) need the real plugin
  // controls but must not switch categories or leave a spare panel running.
  function withPanel(id,category,callback){
    if(!appendPanel||!canOpen(id,category)||transferring||typeof callback!=='function')return;
    ownerChanged();
    const account=info.owner();
    const existing=[windows.get(id),docks.get(id)?.session,borrowed.get(id)]
      .find(s=>s?.category===category&&!s.disposed&&s.body?.isConnected);
    if(existing)return callback(existing.body);
    if(borrowed.has(id))return;
    const holder=el('div','content'),body=el('div','plugin-body');
    holder.hidden=true;holder.inert=true;holder.style.display='none';
    holder.append(body);shell.shadow.append(holder);
    const session=standalone(id,category);borrowed.set(id,session);
    try{
      mount(session,body);
      if(!session.disposed&&account===info.owner())return callback(body);
    }finally{
      borrowed.delete(id);disposeSession(session);holder.remove();
    }
  }
  function open(id,category,point,{preservePage=false,folding=false}={}) {
    if(!id||disposed||scope.closed||transferring||borrowed.has(id))return;
    ownerChanged();
    const existing=windows.get(id);
    if(existing) {
      if(existing.category!==category){shell.notify('该插件已分离，收回后可切换分类。');focus(id);return;}
      existing.frame.focus(undefined,preservePage);
      if(!batching)ctx.desk.visited?.(id);
      if(point)existing.frame.positionAt(point);
      return existing.frame;
    }
    const account=info.owner();
    if(!canOpen(id,category)){
      // A restore shows one summary, including unavailable windows.
      if(!batching)shell.notify('当前场景没有可分离的面板。');
      return;
    }
    if(!preservePage&&docks.get(id)?.category!==category)shell.showPlugin(id,category);
    const slot=docks.get(id)?.category===category?docks.get(id):null;
    if(account!==info.owner()||(slot?!slot.session||!capable(slot):!preservePage||!appendPanel)) {
      shell.notify('当前场景没有可分离的面板。');return;
    }
    const session=slot?.session||standalone(id,category);
    const frame=createFrame(ctx,session,frames);
    session.frame=frame;windows.set(id,session);
    try{
      if(slot){
        slot.session=null;
        transfer(session,frame.body);stub(slot);
      }else mount(session,frame.body);
    }catch(error){
      remove(id);shell.notify('面板无法载入，请稍后重试。');win.console.warn('[工具箱浮窗]',error);return;
    }
    if(session.disposed||windows.get(id)!==session)return;
    if(account!==info.owner()){ownerChanged();return;}
    const initiallyFolded=folding&&!point&&frame.canStack;
    frame.positionAt(point,initiallyFolded);
    if(!point&&!initiallyFolded)avoidCollisions(ctx,windows,session);
    // Locating a single window should mark it. Restoring a group should
    // not steal focus or flash every border at once.
    if(batching)frame.host.style.zIndex=inactiveLayer;
    else {
      frame.focus(undefined,preservePage);
      ctx.desk.visited?.(id);
    }
    changed();
    return frame;
  }

  // A drag commits only after pointer-up. A click on a favorite retains its
  // usual navigation behavior; a click on the detach icon opens a new panel.
  function drag(node,getId,category) {
    if(!node)return ()=>{};
    node.dataset.floatDrag='';
    let dragged=false,ghost;
    const clear=()=>{ghost?.remove();ghost=undefined;};
    const moved=(s,e)=>Math.hypot(e.clientX-s.x,e.clientY-s.y)>6;
    const stop=bindDrag({win,node,onStart(){
      dragged=false;
      const plugin=getId();
      if(!canOpen(plugin,category))return;
      return {plugin,account:info.owner()};
    },onMove(s,e){
      if(!moved(s,e)||!node.isConnected)return;
      dragged=true;
      if(!ghost){
        const item=ctx.manager.list().find(i=>i.id===s.plugin);
        ghost=el('div','st-ghost',item?.name||'拖出功能');
        ghost.setAttribute('aria-hidden','true');
        shell.shadow.append(ghost);
      }
      ghost.style.left=e.clientX-36+'px';ghost.style.top=e.clientY-18+'px';
    },onEnd(s,e,commit){
      clear();
      if(!moved(s,e))return;
      dragged=true;
      if(!commit||s.account!==info.owner()||s.plugin!==getId()||!node.isConnected)return;
      const r=shell.host.getBoundingClientRect();
      if(e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom)return;
      open(s.plugin,category,{x:e.clientX,y:e.clientY},{preservePage:true});
    }});
    const prevent=e=>{
      if(dragged&&e.detail){e.stopImmediatePropagation();e.preventDefault();}
      dragged=false;
    };
    node.addEventListener('click',prevent,true);
    return ()=>{clear();stop();node.removeEventListener('click',prevent,true);};
  }
  function attach(node,id,category){
    if(!canOpen(id,category))return ()=>{};
    const stop=drag(node,()=>id,category);
    if(!node.classList.contains('st-launch'))return stop;
    const name=node.title||node.textContent,owner=info.owner();
    const pair=el('div','st-launch-pair');
    const launch=()=>{
      if(node.isConnected&&!info.layouts.sync()&&owner===info.owner())open(id,category,undefined,{preservePage:true});
    };
    const mark=icon('分离'+name,'pop',launch);
    mark.className='st-launch-drag';mark.dataset.floatFavorite=id;
    node.replaceWith(pair);pair.append(node,mark);
    const dragMark=drag(mark,()=>id,category);
    node.title=name+' · 拖出或按 Shift+Enter 独立显示';
    node.setAttribute('aria-keyshortcuts','Shift+Enter');
    let shown;
    const update=()=>{
      const active=has(id,category);
      if(active===shown)return;
      shown=active;
      label(mark,(active?'定位':'点击或拖出')+name+'浮窗');
      mark.replaceChildren(glyph(active?'focus':'pop'));pressed(mark,active);
    };
    update();
    const unsubscribe=subscribe(update);
    function separate(event){
      if(!event.shiftKey||event.key!=='Enter'||event.altKey||event.ctrlKey||event.metaKey||event.isComposing)return;
      event.preventDefault();event.stopPropagation();
      if(!event.repeat)launch();
    }
    node.addEventListener('keydown',separate);
    return ()=>{
      stop();dragMark();unsubscribe();node.removeEventListener('keydown',separate);
      node.title=name;node.removeAttribute('aria-keyshortcuts');pair.replaceWith(node);
    };
  }
  function picker(row,getSelection,category){
    const detach=icon('拖出功能','pop',()=>open(getSelection(),category));
    detach.dataset.floatOpen='';
    row.querySelector('.st-choose')?.after(detach);
    const stop=drag(detach,getSelection,category);
    let shown;
    function render(){
      const id=getSelection(),slot=docks.get(id);
      detach.hidden=!capable(slot);
      if(detach.hidden)return;
      const active=has(id,category);
      const caption=(active?'定位':'点击或拖出')+slot.name+'浮窗';
      if(shown===active&&detach.title===caption)return;
      shown=active;
      label(detach,caption);
      pressed(detach,active);
      detach.replaceChildren(glyph(active?'focus':'pop'));
    }
    const unsubscribe=subscribe(render);
    return {refresh:render,dispose(){unsubscribe();stop();}};
  }
  function mountList(node){
    const box=el('section','st-float-list');
    const title=el('div','st-subtitle'),count=el('span');
    const toggle=button('',()=>{
      const minimize=list().some(entry=>!entry.minimized);
      const folding=new Set();
      for(const s of windows.values()){
        if(s.frame.host.hidden)continue;
        if(minimize&&!s.frame.minimized)folding.add(s.id);
        s.frame.collapse(minimize,false,false);
      }
      if(minimize)packFolded(ctx,windows,folding);
      else spreadFolded(ctx,windows);
      changed();
    });
    const heading=el('strong','','独立面板');
    title.append(heading,count,toggle);
    const help=el('p','st-float-help');
    box.append(title,help);
    const placeFolded=ids=>packFolded(ctx,windows,ids,true);
    const recoverTitles=opened=>recoverGroupTitles(ctx,windows,opened);
    const stopPresets=mountCombinations(ctx,node,{has,list,canOpen,subscribe,batch,subscribeParts,keepControlsVisible,placeFolded,recoverTitles,tabs,restore({id,category,minimized,parts}){
      if(windows.has(id))return true;
      open(id,category,undefined,{preservePage:true,folding:minimized});
      const session=windows.get(id);
      if(!session||session.category!==category)return false;
      const full=parts?.length&&!ctx.parts?.use(id,parts);
      if(minimized)session.frame.collapse(true,false);
      return full?'full':true;
    }});
    // The preset button must stay under the pointer while its live window
    // rows appear. In a short viewport it used to drop below the fold.
    node.append(box);
    const rows=new Map();
    // Show pages together in their live tab order. Keep the public list
    // and the v1 combination rows in the original plugin opening order.
    function displayOrder(entries){
      const groups=new Map(),order=[];
      for(const entry of entries){
        if(!entry.pages){order.push(entry);continue;}
        const key=entry.stackNumber||1;
        if(!groups.has(key)){const members=[];order.push(members);groups.set(key,members);}
        groups.get(key)[entry.pageIndex-1]=entry;
      }
      return order.flat();
    }
    function refresh(){
      const entries=list();
      box.hidden=!entries.length;
      const visible=entries.filter(item=>!item.background).length,grouped=visible!==entries.length;
      toggle.hidden=visible<2;
      text(heading,grouped?'面板与页签':'独立面板');
      text(count,grouped?visible+' 窗':String(entries.length));
      text(help,grouped?'点浮窗左上角图标管理页签':entries.length<2?
        '拖另一个功能到浮窗标题，稍停合并':'拖到另一扇浮窗的标题上，稍停合并');
      text(toggle,entries.some(entry=>!entry.minimized)?'全部收起':'全部展开');
      for(const [id,item] of rows)if(!windows.has(id)){item.row.remove();rows.delete(id);}
      let added;
      const ordered=grouped?displayOrder(entries):entries;
      for(const {id,name,minimized,caption:short,detail:description,pageIndex,pages,background,stackNumber} of ordered){
        if(!rows.has(id)){
          const row=el('div','st-float-row'),locate=button('',()=>focus(id));
          const caption=el('span'),detail=el('small'),number=el('em','st-float-number');
          row.dataset.floatEntry=id;
          locate.append(number,caption,detail);
          row.append(locate,icon('收回'+name,'dock',()=>dock(id)));
          added??=win.document.createDocumentFragment();added.append(row);
          rows.set(id,{row,locate,caption,detail,number});
        }
        const {row,locate,caption,detail,number}=rows.get(id);
        const mode=minimized?'expand':'focus';
        if(locate.dataset.locate!==mode){
          locate.dataset.locate=mode;
          locate.querySelector('svg')?.remove();locate.prepend(glyph(mode));
        }
        text(caption,short);
        const group=stackNumber?stackNumber+' 组 · ':'';
        row.toggleAttribute('data-float-page',!!pages);
        row.toggleAttribute('data-float-current',!!pages&&!background);
        row.toggleAttribute('data-float-first',pageIndex===1);
        row.toggleAttribute('data-float-last',!!pages&&pageIndex===pages);
        row.toggleAttribute('data-float-numbered',!!stackNumber);
        number.toggleAttribute('hidden',!stackNumber);
        text(number,stackNumber?stackNumber+' 组':'');
        text(detail,pages?(minimized?'收起':background?'切换':'当前')+' '+pageIndex+'/'+pages:minimized?'已收起':'已展开');
        const action=(minimized?'展开并定位':background?'切换到页签':'定位')+group+description;
        if(locate.title!==action)label(locate,action);
      }
      if(added)box.append(added);
      let prior=help;
      for(const {id} of ordered){
        const row=rows.get(id).row;
        if(row!==prior.nextElementSibling){
          const active=shell.shadow.activeElement;
          box.insertBefore(row,prior.nextSibling);
          if(active&&row.contains(active))active.focus({preventScroll:true});
        }
        prior=row;
      }
    }
    refresh();
    const unsubscribe=subscribe(refresh);
    const stopParts=subscribeParts(refresh);
    return ()=>{unsubscribe();stopParts?.();stopPresets();box.remove();};
  }
  function arrange(){
    if(!windows.size)return;
    for(const s of windows.values())s.frame.arrange();
    if(active)raise(active,false);
  }
  let screenWidth=win.innerWidth,screenHeight=win.innerHeight;
  function viewportChanged(){
    const changed=screenWidth!==win.innerWidth||screenHeight!==win.innerHeight;
    screenWidth=win.innerWidth;screenHeight=win.innerHeight;
    // The shared gesture manager cancels pointer captures before relayout.
    if(changed)for(const {frame} of windows.values())frame.offset(null);
    arrange();
    if(changed){
      avoidCollisions(ctx,windows);
      packFolded(ctx,windows,new Set([...windows.values()].filter(s=>s.frame.stacked).map(s=>s.id)));
      recoverGroupTitles(ctx,windows);
      if(active)raise(active,false);
    }
  }
  function restyle(){for(const s of windows.values())s.frame.restyle();}
  for(const target of [win,win.visualViewport])if(target?.addEventListener) {
    scope.listen(target,'resize',viewportChanged);
    if(target!==win)scope.listen(target,'scroll',arrange);
  }
  const observer=win.ResizeObserver&&new win.ResizeObserver(arrange);
  observer?.observe(shell.host);
  scope.add(()=>observer?.disconnect());
  scope.add(info.subscribe((key,reason)=>{
    if(reason==='scene'||reason==='layout')for(const {frame} of windows.values()){
      frame.cancelGesture();frame.navigation.close();
    }
    if(['account','scene','deal','leave'].includes(reason)||key==='deck'&&reason==='removed'){
      pendingCards=null;deferredFilters=new WeakMap();
    }
    if(reason==='account')ownerChanged();
  }));
  scope.add(themes.subscribe(restyle));
  if(settings.subscribe)scope.add(settings.subscribe(key=>{if(key===settings.prefix+'fontSize')scope.timeout(restyle,0);}));
  scope.add(()=>{
    disposed=true;listeners.clear();sourceStyle.remove();
    for(const id of [...windows.keys()])remove(id);
  });
  return {bind,skip:body=>skipBodies.has(body),capture,owns,invalidate,gameChanged,has,open,focus,dock,picker,attach,list,subscribe,mountList,
    page,selection,remember,forget,canOpen,lower,withPanel,changed,frame:id=>windows.get(id)?.frame,
    collectTabs:tabs.collectTabs,joinTab:tabs.join,
    isReturning:id=>transferring?.id===id,
    registry:fn=>{registered=fn;},renderer:fn=>{appendPanel=fn;}};
}
