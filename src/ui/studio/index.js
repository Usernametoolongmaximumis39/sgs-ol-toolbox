import {KEYS,TITLES,clamp} from './layouts.js';
import {fitWindowSlot} from './window-fit.js';
import {controls} from './controls.js';
import {viewFor} from './reading.js';
import {createWidget,relative} from './window.js';
import {createBars} from './bars.js';
import {workspace} from './workspace.js';
import {search} from './search.js';
import {enhance} from './shell.js';
import {createGestures} from './gestures.js';
import {beginCollect} from './shortcut-drop.js';
import {observeHUD} from './placement.js';
import {createMonitor} from './monitor.js';
import {createOverview} from './overview.js';
import {attachTactics,quickViews} from './quick-views.js';
import {fitPlugin} from './plugin-fit.js';
import {deckPrep} from './deck-prep.js';
import {createWhaleSkins} from './whale-skin.js';
import whaleStyles from './whale.css';
export {createLayouts} from './layouts.js';
export {renderDocument} from './reading.js';


export function mount(args) {
  const {win,scope,shell,themes,settings,info,desk,viewport}=args;
  const {bindDrag,cancel,cancelRemoved,guardEditors}=createGestures(args,node=>beginCollect(ctx,node));
  const {layouts}=info, widgets=new Map(), rendered=new Map(),listeners=new Set();
  const changed=(key,reason)=>{for(const fn of listeners)fn(key,reason);};
  const ui=controls(win.document,args);
  const separate=args.separateWindows({...args,getView:(key,group)=>{
    if(!group||key!=='deck')return viewFor(ctx,key);
    return viewFor(ctx,key,info.read(key,group),{...layouts.get(key),group});
  },changed,prepareDeck:(body,options)=>prepare(body,options)});
  function raiseLayer(layer) {
    if(layer!=='hud')ctx.visibility?.restore();
    if(layer!=='rail')ctx.rail?.lower();
    if(layer!=='floating')ctx.floating?.lower();
    if(layer!=='bar')ctx.bars?.lower();
    if(layer!=='widget')for(const view of widgets.values())view.host.style.zIndex='2147482900';
  }
  function depth(host) {
    const box=host.getBoundingClientRect(),hud=shell.host.getBoundingClientRect();
    const hits=r=>r&&box.left<r.right&&box.right>r.left&&box.top<r.bottom&&box.bottom>r.top;
    return (hud.width+box.width+18>viewport(win).width||hits(hud)||hits(ctx.workbench?.rect()))?'2147483001':'2147482990';
  }
  function raise(key) {
    raiseLayer('widget');
    for(const [id,item] of widgets)item.host.style.zIndex=id===key?
      (item.host.hasAttribute('data-menu')?'2147483001':depth(item.host)):'2147482900';
  }
  function slot(key,item,bounds,hud) {
    return fitWindowSlot(key,bounds,Object.fromEntries(KEYS.map(k=>[k,k===key?item:layouts.get(k)])),hud);
  }
  function refresh(key,reason) {
    if(scope.closed)return;
    if(['account','scene','layout'].includes(reason))cancel();
    else if(reason==='removed')cancelRemoved(key);
    if(reason==='account'){
      desk.checkOwner?.();
      separate.closeAll();
    }
    if(reason==='deal')widgets.get('deck')?.resetOrder();
    const dataOnly=reason==='data'||reason==='day';
    for(const k of key?[key]:KEYS) {
      const item=layouts.get(k);
      if(item.open&&!widgets.has(k))widgets.set(k,createWidget(ctx,k));
      if(reason==='removed')separate.close(k);
      const onScreen=item.open&&(!item.edge||item.edgeValue);
      const visible=onScreen||separate.has(k);
      if(!visible&&dataOnly)continue;
      const data=visible&&info.read(k),view=data&&viewFor(ctx,k,data,item);
      const token=view&&JSON.stringify(view);
      if(dataOnly&&rendered.get(k)===token)continue;
      if(visible)rendered.set(k,token);else rendered.delete(k);
      if(!dataOnly||onScreen)widgets.get(k)?.update(item,data,view,dataOnly);
      if(separate.has(k))separate.update(k,view);
    }
    if(key&&reason===key) for(const [k,w] of widgets) if(k!==key)w.position();
    if(listeners.size)changed(key,reason);
  }
  function pin(key,point) {
    if(scope.closed||layouts.sync())return false;
    if(!info.has(key)){shell.notify('请先安装、更新或启用对应插件。');return false;}
    const item=layouts.get(key);
    if((!item.open||item.edge||point&&!item.locked)&&
      !info.update(key,{open:true,edge:false,...item.locked?{}:point}))return false;
    if(key==='ledger')info.refreshLedger?.(info.owner());
    widgets.get(key)?.focus();
    return true;
  }
  function dragPin(node,key) {
    node.dataset.shortcutDrag='window:'+key;
    const old=node.onclick;
    let drag=false,ghost;
    node.title='点击显示，或按住拖到游戏中';
    node.onclick=e=>{
      if(drag&&e.detail>0){drag=false;return;}
      old?.(e);
    };
    const clear=()=>{ghost?.remove();ghost=null;};
    const stop=bindDrag({win,node,source:key,onStart(){
      drag=false;
      if(!node.isConnected||layouts.sync())return;
      return {rev:layouts.status().revision};
    },onMove(s,e){
      if(Math.hypot(e.clientX-s.x,e.clientY-s.y)<6)return;
      drag=true;
      if(!ghost) {
        ghost=ui.el('div','st-ghost',TITLES[key]);
        shell.shadow.append(ghost);
      }
      ghost.style.left=e.clientX-32+'px';ghost.style.top=e.clientY-15+'px';
    },onEnd(s,e,commit){
      clear();
      if(!commit||layouts.sync()||s.rev!==layouts.status().revision||Math.hypot(e.clientX-s.x,e.clientY-s.y)<6)return;
      drag=true;
      const source=node.getRootNode().host?.getBoundingClientRect();
      if(source&&e.clientX>=source.left&&e.clientX<=source.right&&e.clientY>=source.top&&e.clientY<=source.bottom)return;
      const item=layouts.get(key);
      if(item.locked){shell.notify('位置已锁定，可先在信息窗中解锁。');return;}
      if(!info.has(key)){pin(key);return;}
      // Measure a previously hidden or folded window before its first paint.
      // The drop must be one layout edit and one undo, including the opening.
      if(!widgets.has(key))widgets.set(key,createWidget(ctx,key));
      const widget=widgets.get(key);
      if(!item.open||item.edge){
        const next={...item,open:true,edge:false},data=info.read(key);
        widget.update(next,data,viewFor(ctx,key,data,next),false);
      }
      const box=widget.host.getBoundingClientRect(),bounds=viewport(win);
      if(!pin(key,relative(e.clientX-bounds.x-40,e.clientY-bounds.y-16,box,bounds)))refresh(key,'reset');
    }});
    return ()=>{stop();clear();};
  }
  const ctx={...args,widgets,ui,raise,raiseLayer,depth,separate,slot,pin,dragPin,listeners,bindDrag,guardEditors};
  const skins=createWhaleSkins(ctx,whaleStyles);
  ctx.bars=createBars(ctx);
  if(!args.microclient){
    ctx.monitor=createMonitor(ctx,changed);
    ctx.overview=createOverview(ctx,changed);
  }
  scope.listen(shell.host,'pointerdown',()=>raiseLayer('hud'),true);
  scope.listen(shell.host,'focusin',()=>raiseLayer('hud'));
  function restyle(){
    skins.refresh();
    ctx.rail?.restyle();
    ctx.bars.restyle();
    ctx.monitor?.restyle();
    ctx.overview?.restyle();
    for(const w of widgets.values())w.restyle();
    refresh(null,'style');
  }
  scope.add(info.subscribe(refresh));
  scope.add(themes.subscribe(restyle));
  if(settings.subscribe)scope.add(settings.subscribe(key=>{if(key===settings.prefix+'fontSize')scope.timeout(restyle,0);}));
  function reposition(){
    ctx.rail?.position();ctx.bars.position();
    ctx.workbench?.position();
    for(const w of widgets.values())w.position();
  }
  observeHUD(ctx,reposition);
  for(const target of [win,win.visualViewport]) if(target?.addEventListener){
    scope.listen(target,'resize',reposition);
    if(target!==win)scope.listen(target,'scroll',reposition);
  }
  const prepare=deckPrep(ctx,()=>widgets.get('deck')?.resetOrder());
  refresh(null,'init');
  desk.decorate=(panel,section)=>{
    quickViews(ctx,panel,section);
    fitPlugin(ctx,panel,section);
  };
  desk.afterPanel=(panel,body)=>{
    if(panel.id==='cards:cards'&&info.has('deck'))return prepare(body);
  };
  desk.attach=(panel,body)=>{
    const key=panel.id==='cards:cards'?'deck':panel.id==='ledger:main'?'ledger':panel.id==='appearances:main'?'results':null;
    if(!key||!info.has(key))return;
    const row=ui.el('div','st-attach'),show=ui.action('拖出'+TITLES[key],'pin',()=>pin(key));
    show.dataset.pinWidget=key;dragPin(show,key);
    row.append(show);
    if(key==='ledger'&&info.has('assets')){
      row.classList.add('st-attach-pair');
      show.lastChild.textContent='今日收支';
      const live=ui.action('看余额','wallet',()=>pin('assets'),'st-add-digits');
      live.dataset.pinWidget='assets';dragPin(live,'assets');
      row.append(live);
    }
    if(key==='deck'){
      if(ctx.parts)attachTactics(ctx,row);
      const bar=ui.action('自选栏','plus',()=>desk.open('widgets',{tab:'bars'}),'st-add-digits');
      bar.title='直接拖出牌堆数字，或选中后按 Alt + Enter';
      row.append(bar);
    }
    row.append(ui.icon('布局与开窗','windows',()=>desk.open('widgets',{key})));
    body.append(row);
  };
  desk.register('widgets','信息窗','信息窗与布局',(root,page)=>workspace(ctx,root,page));
  return {pin,separate,enhance(manager){ctx.manager=manager;enhance(ctx);skins.refresh();},search:opts=>search(ctx,opts)};
}
