import {arrows,label,pressed,text} from './controls.js';
import {lookup} from './parts-catalog.js';
import {isTactics} from './quick-views.js';
import {applyTheme} from './reading.js';
import {tabControls} from './floating-tab-controls.js';
import {afterMove,afterResize,anchorPoint,asPoint,asRatio,boundsFor,dimensions,landing,preferences,viewAnchor} from './floating-geometry.js';

const inputEvents=['keydown','keyup','keypress','pointerdown','pointerup','pointermove','click','dblclick','wheel','touchstart','touchmove','touchend','input','change'];
const noScroll={preventScroll:true};
// A title, the tab strip, touch padding and at least one full control.
const minTabHeight=184;

export function createFrame(ctx,session,manager) {
  const {win,shell,ui,info,bindDrag,viewport,themes,scope}=ctx;
  const {id,name,panel}=session;
  const {el,icon,button,glyph}=ui;
  const doc=win.document, owner=info.owner();
  const {initial,anchor:initialAnchor,save}=preferences(ctx,id,session.category,owner);
  let state=initial,group,single;
  const hasPosition=state.x!==undefined;
  let anchor=initialAnchor;
  const host=manager.hostFor(panel);
  host.dataset.sgsToolbox='floating-'+id;
  host.dataset.floatId=id;
  const root=host.shadowRoot||host.attachShadow({mode:'open'});
  const stopEditors=ctx.guardEditors(root);
  const frame=el('section','st-float-frame'),bar=el('header','st-float-bar'),content=el('div','content st-float-content'),body=el('div','plugin-body');
  frame.setAttribute('role','region');frame.setAttribute('aria-label',name+'浮窗');
  content.tabIndex=0;content.setAttribute('aria-label',name+'内容');
  const unmount=manager.styles(root);
  const release=ctx.acquirePluginStyles(root,doc);
  let minimized=false,disposed=false,activeGesture='',dragged=false,indicator,expandedByTitle=false,foldedScroll=0;
  let fittedHeight=null,minimizedPosition,whole,offsetPoint,preferredOffset,handPlaced=false,lastParts=[];
  let foldedOffset,stackedAt,followStack=false;
  const current=()=>!disposed&&!scope.closed&&info.owner()===owner;
  const bounds=()=>boundsFor(viewport(win));
  const move=button('',e=>{
    if(!current()||dragged&&e.detail)return;
    if(e.detail===1)expandedByTitle=minimized;
    if(minimized||!e.detail)collapse(!minimized);
  },'st-float-title');
  const caption=el('span','',name);
  move.setAttribute('aria-keyshortcuts','Escape');
  const extra=el('small','st-float-extra');
  const dropHint=el('em','st-float-return','松开收回');
  const identity=panel.pluginIcon||'package';
  let shownIcon=identity,shownLock=false,shownFold=false;
  move.append(glyph(identity),caption,extra);
  move.ondblclick=()=>{if(!minimized&&!expandedByTitle&&!dragged)collapse(true);};
  const lock=icon('锁定位置','unlock',()=>commitPlacement({locked:!state.locked},false));
  lock.dataset.floatLock='';
  const shrink=icon('收起','collapse',()=>collapse(!minimized));
  shrink.dataset.floatShrink='';
  const dock=icon('收回主面板','dock',()=>{if(current())manager.dock(id);});
  dock.dataset.floatDock='';
  const resize=icon('拖动或用方向键调整大小，双击、轻触或按回车适应内容','resize',e=>{
    if(!e.detail&&!state.locked)resetSize();
  });
  resize.className='st-float-resize';
  resize.ondblclick=()=>{if(!state.locked)resetSize();};
  const readout=el('div','st-float-dimensions');
  readout.hidden=true;readout.setAttribute('aria-hidden','true');
  bar.append(move,lock,shrink,dock);
  content.append(body);frame.append(bar,content,resize,readout);root.append(frame);
  const navigation=tabControls(ctx,id,{host,bar,move,content,identity},manager.tabs);
  doc.documentElement.append(host);
  function restyle() {
    if(disposed)return;
    for(const name of [...host.style])if(name.startsWith('--sgs-'))host.style.removeProperty(name);
    applyTheme(host,themes,shell);
  }
  restyle();
  function description(){
    const parts=ctx.parts?.selected(id)||[];
    const names=parts.map(key=>lookup.get(key)?.name).filter(Boolean);
    const tactics=isTactics(parts);
    const short=tactics?'出杀与牌堆':names[0]||name,more=names.length>1&&!tactics?'+'+(names.length-1):'';
    return {parts,icon:identity,caption:short+(more?' '+more:''),short,more,
      detail:names.length?name+' · '+names.join('、'):name};
  }
  function paintBar() {
    if(shownLock!==state.locked){
      shownLock=state.locked;
      lock.replaceChildren(glyph(state.locked?'lock':'unlock'));
    }
    label(lock,(state.locked?'解除位置锁定':'锁定位置')+(group?' · 全部页签':''));pressed(lock,state.locked);
    label(dock,group?'仅将当前页收回主面板':'收回主面板');
    lock.hidden=minimized;
    move.toggleAttribute('data-locked',state.locked);
    const view=description(),multi=caption.querySelector('strong');
    // A tab already carries its component name. Use the header to identify
    // the plugin. The folded strip has no tabs and needs the actual control.
    if(multi)text(multi,!minimized&&(group||view.more)?name:view.short);
    // Keep the item count readable even when a long plugin name is clipped.
    const pages=minimized&&group?group.ids.length+' 页':'';
    extra.hidden=!view.more&&!pages;
    extra.textContent=pages||(!view.more?'':minimized?view.more:view.parts.length+' 项');
    const icon=minimized&&state.locked?'lock':identity;
    if(icon!==shownIcon){shownIcon=icon;move.firstElementChild.replaceWith(glyph(icon));}
    move.toggleAttribute('data-condensed',minimized&&(view.short.length+(view.more||pages?2:0)>5));
    move.toggleAttribute('data-many',!!view.more||!!pages);
    const steps=group?' · '+group.ids.length+' 页，PageUp 和 PageDown 切页':'';
    label(move,view.detail+steps+' · '+(minimized?'点击展开':'双击收起')+(state.locked?' · 位置已锁定':' · 拖动或用方向键移动')+' · Esc 回工具箱');
    move.setAttribute('aria-expanded',String(!minimized));
    if(shownFold!==minimized){
      shownFold=minimized;
      shrink.replaceChildren(glyph(minimized?'expand':'collapse'));
    }
    label(shrink,(minimized?'展开':'收起')+(group?'全部页签':name));
    shrink.setAttribute('aria-expanded',String(!minimized));
    host.toggleAttribute('data-float-minimized',minimized);
    resize.hidden=minimized||state.locked;
    // Plugins observe their own .plugin-body, just as they do in the HUD.
    // Keep the panel mounted and its data live, but skip hidden redraws.
    // On return, the same observer paints the latest state before display.
    const covered=minimized||host.hidden;
    if(body.hidden!==covered)body.hidden=covered;
    content.hidden=minimized;
    navigation.render(group,manager.hasPeers());
  }
  function dimensionsFor(next,b) {
    const width=minimized?Math.min(group?216:188,next.width):next.width;
    host.style.width=Math.min(width,b.width)+'px';
    frame.style.maxHeight=b.height+'px';
    const height=next.height??fittedHeight;
    frame.style.height=minimized||height==null?'auto':Math.min(b.height,height)+'px';
  }
  // Measure once on first open or an explicit fit request. Live counters,
  // disclosure sections and loading states must never move the title bar.
  function measure(b,automatic=false) {
    dimensionsFor(state,b);
    if(minimized||state.height!=null||fittedHeight!=null)return;
    const minimum=automatic?(id==='cards'?300:dimensions.minHeight):84;
    fittedHeight=Math.max(minimum,Math.ceil(host.getBoundingClientRect().height));
    // A full-height first measurement pins all later component views to
    // the top row, including a locked, folded view restored next session.
    // Leave room for a strip and its grab handle. Explicit fits and user
    // sizes can still use all available height.
    if(automatic)fittedHeight=Math.min(fittedHeight,Math.max(300,b.height-64));
    dimensionsFor(state,b);
  }
  function movedTo(x,y,box,b,dx=true,dy=true){
    if(minimized){
      minimizedPosition=afterMove(minimizedPosition,x,y,box,b,dx,dy);
      box={width:Math.min(state.width,b.width),height:Math.min(state.height??fittedHeight,b.height)};
    }
    Object.assign(state,afterMove(state,x,y,box,b,dx,dy));
  }
  function adoptOffset(){
    // A folded title may have a temporary avoidance offset even when the
    // full frame has none. A horizontal nudge must keep its visible row.
    if(!offsetPoint&&!(minimized&&foldedOffset))return false;
    const box=host.getBoundingClientRect();
    manualPosition();
    movedTo(box.x,box.y,box,bounds());
    return true;
  }
  function persist(moved=false){
    // A tab group's geometry belongs to an explicit combination snapshot.
    // Never overwrite a page's own coordinates, size, lock, or future fields.
    if(group){
      group.folded=minimized?minimizedPosition:undefined;
      manager.changed();
      return true;
    }
    // Preserve the exact point of a manually moved short view when the
    // full-size panel has to be clamped to fit. All movement paths (title,
    // keyboard and the desktop preview) share the same persistence rules.
    if(moved){
      const b=bounds();
      const size=entry=>({width:Math.min(entry.width,b.width),height:Math.min(entry.height??entry.fittedHeight,b.height)});
      const live=size({...state,fittedHeight});
      const point=minimized?asPoint(minimizedPosition,host.getBoundingClientRect(),b):asPoint(state,live,b);
      if(whole)Object.assign(whole,afterMove(whole,point.x,point.y,size(whole),b));
      anchor=(whole&&viewAnchor(point,whole,size(whole),b))||(minimized&&viewAnchor(point,state,live,b))||null;
    }
    return save(whole?{...whole,locked:state.locked}:state,anchor);
  }
  function place(point) {
    host.style.left=point.x+'px';host.style.top=point.y+'px';
  }
  function arrange() {
    if(activeGesture||disposed||host.hidden||state.x===undefined)return;
    const b=bounds();
    dimensionsFor(state,b);
    const box=host.getBoundingClientRect();
    const position=minimized?foldedOffset||minimizedPosition:
      offsetPoint?asRatio(b.x+offsetPoint.x,b.y+offsetPoint.y,box,b):state;
    place(asPoint(position,box,b));
    navigation.arrange();
    manager.tabs.updateFolded();
    // A component first opens its full plugin and is placed again only
    // after filtering. Its final location can overlap the open workbench.
    if(host.hasAttribute('data-float-active')&&ctx.workbench?.rect())host.style.zIndex=ctx.depth(host);
  }
  function initialGroup(){
    const b=bounds(),box=host.getBoundingClientRect();
    const width=state.width;
    // Retain the title's anchor while leaving space for the new tab strip.
    // A short component should not force every subsequent page into a sliver.
    const desired=Math.min(4096,Math.max(234,(state.height??fittedHeight)+38));
    const room=Math.floor(b.y+b.height-box.y);
    const height=box.y>b.y+1?Math.max(minTabHeight,Math.min(desired,room)):desired;
    const visible={width:Math.min(width,b.width),height:Math.min(height,b.height)};
    return {width,height,locked:false,...asRatio(box.x,box.y,visible,b)};
  }
  // Only swap presentation state. Editors, nested shadow roots, observers,
  // plugin callbacks and the actual scrolling element stay mounted in place.
  function applyGroup(next,stay=false){
    if(!current())return;
    if(!host.hidden&&!minimized)foldedScroll=content.scrollTop;
    const was=group;
    group=next;
    let refit=false;
    if(group){
      single??={state,anchor,whole,fittedHeight,minimized,minimizedPosition,
        offsetPoint,preferredOffset,handPlaced,foldedOffset,stackedAt,followStack};
      state=group.state;
      anchor=whole=fittedHeight=preferredOffset=stackedAt=undefined;
      offsetPoint=group.shift;foldedOffset=group.foldedShift;
      handPlaced=true;followStack=false;
      minimized=group.minimized;minimizedPosition=group.folded;
    }else if(stay){
      // The other plugin was disabled or docked. Do not jump away just as
      // the player is about to press the surviving page's next control.
      if(ctx.parts?.selected(id)?.length)whole=single.whole||{...single.state,fittedHeight:single.fittedHeight};
      state={...was.state};minimized=was.minimized;minimizedPosition=was.folded;
      offsetPoint=was.shift;foldedOffset=was.foldedShift;
    }else{
      ({state,anchor,whole,fittedHeight,minimized,minimizedPosition,
        offsetPoint,preferredOffset,handPlaced,foldedOffset,stackedAt,followStack}=single);
      refit=single.refit;
    }
    if(!group)single=undefined;
    const background=!!group&&group.active!==id;
    host.inert=background;
    host.hidden=background;
    host.toggleAttribute('data-float-grouped',!!group);
    paintBar();
    if(background)return;
    arrange();
    if(refit)fitPart(!!ctx.parts?.selected(id)?.length);
    if(!minimized)content.scrollTop=foldedScroll;
  }
  function manualPosition(){
    if(group)group.shift=group.foldedShift=undefined;
    preferredOffset=offsetPoint=undefined;
    foldedOffset=stackedAt=undefined;
    followStack=false;
    if(!minimized&&!whole)anchor=null;
    handPlaced=true;
  }
  function offset(point,initial=false){
    // Preserve the first clear spot across rotation, without remembering a
    // transient correction made for split screen or touching the stored data.
    if(!point){
      if(group)group.shift=group.foldedShift=undefined;
      offsetPoint=preferredOffset;foldedOffset=undefined;return;
    }
    const b=bounds();
    if(minimized){
      foldedOffset=asRatio(point.x,point.y,host.getBoundingClientRect(),b);
      if(group)group.foldedShift=foldedOffset;
      place(point);return;
    }
    offsetPoint={x:point.x-b.x,y:point.y-b.y};
    if(group)group.shift=offsetPoint;
    if(initial)preferredOffset=offsetPoint;
    place(point);
  }
  function stack(point,follow){
    if(!minimized||!current()||state.locked||activeGesture||handPlaced||hasPosition)return;
    const b=bounds();
    foldedOffset=undefined;
    minimizedPosition=stackedAt=asRatio(point.x,point.y,host.getBoundingClientRect(),b);
    // On initial restoration there has never been a visible expanded
    // window. Open it at its title, clamped only as needed to stay onscreen.
    if(follow)followStack=true;
    if(followStack)preferredOffset=offsetPoint={x:point.x-b.x,y:point.y-b.y};
    place(point);
  }
  function collapse(value,focus=true,notify=true) {
    if(group&&group.active!==id)return manager.frame(group.active)?.collapse(value,focus,notify);
    if(!current()||minimized===value)return;
    cancelGesture();
    const before=host.getBoundingClientRect();
    if(value)foldedScroll=content.scrollTop;
    minimized=value;
    paintBar();
    if(minimized){
      const b=bounds();
      dimensionsFor(state,b);
      const strip=host.getBoundingClientRect();
      // A temporary portrait correction follows the visible title into
      // the strip, without becoming its saved position on the larger screen.
      const shifted=group&&offsetPoint;
      const target=shifted?asPoint(state,before,b):anchor?anchorPoint(anchor,b):before;
      foldedOffset=shifted?asRatio(before.x,before.y,strip,b):undefined;
      minimizedPosition=stackedAt||asRatio(target.x,target.y,strip,b);
    }else if(group&&foldedOffset&&!offsetPoint){
      const b=bounds();
      offsetPoint=group.shift={x:before.x-b.x,y:before.y-b.y};
    }
    if(group){
      group.minimized=minimized;
      group.folded=minimized?minimizedPosition:undefined;
      group.foldedShift=minimized?foldedOffset:undefined;
    }
    arrange();
    if(!minimized){
      if(notify)followStack=false;
      content.scrollTop=foldedScroll;
    }
    if(focus)shrink.focus(noScroll);
    if(notify)manager.changed();
  }
  function positionAt(point,awaitShelf=false) {
    if(group){
      if(point)shell.notify('已定位到页签。拆出后可单独移动。');
      return;
    }
    const b=bounds();
    measure(b,true);
    // The group will immediately place this folded title. Its live full
    // panel must be measured once, but a full landing search (including
    // measuring all previous windows) would be discarded before paint.
    if(awaitShelf&&state.x===undefined){state.x=state.y=0;return;}
    const box=host.getBoundingClientRect();
    if(point&&!state.locked) {
      manualPosition();
      movedTo(point.x-58,point.y-19,box,b);
      persist(true);
    } else if(state.x===undefined) {
      const others=[...doc.querySelectorAll('[data-float-id],[data-sgs-toolbox^="widget-"],[data-sgs-toolbox^="bar-"],[data-sgs-toolbox^="rail-"]')]
        .filter(n=>n!==host&&!n.hidden&&!n.hasAttribute('data-st-temporary-hide'));
      const occupied=others.map(n=>n.getBoundingClientRect()),bench=ctx.workbench?.rect();
      if(bench)occupied.push(bench);
      Object.assign(state,landing(box,b,shell.host.getBoundingClientRect(),occupied,
        others.some(n=>n.hasAttribute('data-float-id'))));
    }
    arrange();
  }
  // A desktop miniature supplies the exact top-left of the visible frame,
  // not a pointer on its title. Keep the live frame untouched on a conflict
  // with another tab or if this account can no longer persist the move.
  function commitPlacement({x:left,y:top,locked},rollback=true){
    if(!current()||host.hidden||!host.isConnected||activeGesture)return false;
    const move=left!==undefined||top!==undefined;
    if(move&&(!Number.isFinite(left)||!Number.isFinite(top)))return false;
    if(locked===undefined?(state.locked||!move):typeof locked!=='boolean')return false;
    const lockChanged=locked!==undefined&&locked!==state.locked;
    const original={...state},expanded=whole&&{...whole},folded=minimizedPosition,preferred=anchor;
    // A lock adopts a temporary avoidance offset, just like the title bar.
    // Otherwise keep the saved ratios even on a clipped or folded window.
    const adopt=move||!!offsetPoint||minimized&&!!(foldedOffset||stackedAt);
    if(adopt){
      const box=host.getBoundingClientRect();
      movedTo(move?left:box.x,move?top:box.y,box,bounds());
    }
    if(lockChanged)state.locked=locked;
    if(!persist(adopt)&&rollback){
      Object.assign(state,original);whole=expanded;minimizedPosition=folded;anchor=preferred;
      return false;
    }
    if(adopt)manualPosition();
    if(lockChanged){paintBar();if(!group)manager.changed();}
    arrange();return true;
  }
  const observer=win.ResizeObserver&&new win.ResizeObserver(arrange);
  observer?.observe(host);
  const aim=(s,e)=>{
    const point=asRatio(s.box.x+e.clientX-s.x,s.box.y+e.clientY-s.y,s.box,s.bounds);
    return asPoint(point,s.box,s.bounds);
  };
  function returning(e) {
    if(shell.host.hasAttribute('data-edge-hidden'))return false;
    const r=shell.host.getBoundingClientRect();
    return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
  }
  function begin(kind,event) {
    dragged=false;
    if(!current()||activeGesture||state.locked||host.hidden)return null;
    activeGesture=kind;
    manager.raise(id);
    // On small screens the title bar may already be above the HUD. Moving
    // inside that overlap is a normal drag, not an implicit dock request.
    const canDock=kind==='move'&&!returning(event);
    const covered=kind==='move'&&!group?manager.tabs.drop.hit(id,event):undefined;
    return {box:host.getBoundingClientRect(),bounds:bounds(),canDock,covered,touch:event.pointerType==='touch'};
  }
  const moved=(s,e)=>Math.hypot(e.clientX-s.x,e.clientY-s.y)>4;
  function indicateDrop(over){
    if(host.hasAttribute('data-float-returning')===over)return;
    shell.host.toggleAttribute('data-float-drop',over);
    host.toggleAttribute('data-float-returning',over);
    if(over){
      dropHint.textContent=group?'松开收回本页':'松开收回';
      move.append(dropHint);
    }else dropHint.remove();
  }
  const stopMove=bindDrag({win,node:move,plugin:id,handle:'xy',onStart:e=>begin('move',e),onMove(s,e){
    if(!current())return;
    if(!moved(s,e)){
      if(dragged){place(s.box);indicateDrop(false);manager.tabs.drop.clear(id);}
      return;
    }
    dragged=true;place(aim(s,e));
    const over=returning(e);
    if(!over)s.canDock=true;
    indicateDrop(s.canDock&&over);
    if(s.canDock&&over)manager.tabs.drop.clear(id);
    else if(!group)manager.tabs.drop.watch(id,s,e);
  },onEnd(s,e,commit){
    const join=commit&&current()&&!group?manager.tabs.drop.finish(id,e):undefined;
    endGesture();
    if(commit&&current()&&moved(s,e)){
      dragged=true;
      if(s.canDock&&returning(e)){manager.dock(id);return;}
      if(join&&manager.tabs.join(id,join))return;
      const {x,y}=aim(s,e);
      const shifted=minimized?!!foldedOffset:!!offsetPoint;manualPosition();
      movedTo(x,y,s.box,s.bounds,shifted||e.clientX-s.x,shifted||e.clientY-s.y);persist(true);
    }
    arrange();
  }});
  function adjusted(box,dx,dy,b) {
    const previous=offsetPoint?{...state,...afterMove(state,box.x,box.y,box,b)}:state;
    if(group&&dy<0)dy=Math.min(0,Math.max(dy,minTabHeight-box.height));
    return afterResize(previous,fittedHeight,box,dx,dy,b);
  }
  function resetSize() {
    if(!current()||minimized||state.locked)return;
    adoptOffset();fit();if(!whole)persist();
  }
  function fit(keepTop=false,restore=false) {
    if(!current()||minimized||activeGesture||host.hidden)return;
    const before=host.getBoundingClientRect(),b=bounds();
    state.height=fittedHeight=null;measure(b);
    if(group){
      state.height=Math.min(4096,Math.max(minTabHeight,fittedHeight));
      dimensionsFor(state,b);
    }
    // Adding a component near the lower edge should add a scrollbar, not
    // pull the title and every existing control up towards the pointer.
    if(keepTop){
      fittedHeight=Math.min(fittedHeight,Math.max(84,Math.floor(b.y+b.height-before.y)));
      dimensionsFor(state,b);
    }
    const target=restore&&anchor?anchorPoint(anchor,b):before;
    if(!offsetPoint)movedTo(target.x,target.y,host.getBoundingClientRect(),b);
    arrange();
  }
  function fitPart(enabled){
    if(!current())return;
    cancelGesture();
    if(enabled){
      const keys=ctx.parts?.selected(id);
      if(keys?.length)lastParts=keys.slice();
    }
    if(group){
      single.refit=true;
      paintBar();
      manager.tabs.refresh();
      return;
    }
    if(enabled){
      if(minimized)collapse(false,false);else paintBar();
      const entering=!whole;
      whole??={...state,fittedHeight};
      fit(true,entering);return;
    }
    if(!whole)return;
    const before=host.getBoundingClientRect(),b=bounds();
    fittedHeight=whole.fittedHeight;
    state.height=whole.height;state.width=whole.width;
    whole=undefined;
    paintBar();
    dimensionsFor(state,b);
    if(!offsetPoint)movedTo(before.x,before.y,host.getBoundingClientRect(),b);
    arrange();
  }
  function showPart(selector){
    if(!current()||minimized)return;
    const target=[...body.querySelectorAll(selector)].find(node=>node.getBoundingClientRect().height>0);
    if(!target)return;
    const view=content.getBoundingClientRect(),item=target.getBoundingClientRect();
    if(item.top<view.top||item.bottom>view.bottom)content.scrollTop+=item.top-view.top-8;
  }
  function updateSize(s,e) {
    let dx=e.clientX-s.x,dy=e.clientY-s.y;
    // A little sideways travel is common on a long vertical touch drag.
    // Don't silently resize the other dimension (especially in split view).
    const noise=s.touch?9:4;
    if(Math.abs(dx)<=noise&&Math.abs(dx)*3<Math.abs(dy))dx=0;
    if(Math.abs(dy)<=noise&&Math.abs(dy)*3<Math.abs(dx))dy=0;
    return adjusted(s.box,dx,dy,s.bounds);
  }
  const stopResize=bindDrag({win,node:resize,plugin:id,keyHandle:true,onStart:e=>begin('resize',e),onMove(s,e){
    if(!current())return;
    if(!moved(s,e)){
      if(s.resizing){dimensionsFor(state,s.bounds);place(s.box);readout.hidden=true;}
      return;
    }
    s.resizing=true;
    const next=updateSize(s,e);
    dimensionsFor(next,s.bounds);
    const box=host.getBoundingClientRect();
    place(asPoint(next,box,s.bounds));
    readout.textContent=Math.round(box.width)+' × '+Math.round(box.height);
    readout.hidden=false;
  },onEnd(s,e,commit){
    endGesture();
    if(commit&&current()&&moved(s,e)){
      Object.assign(state,updateSize(s,e));manualPosition();
      if(!whole)persist();
    }else if(commit&&s.touch&&!s.resizing){
      // A tap fits the content without a native dblclick. Apply the same
      // last-moment layout check while another page's event may be pending.
      if(!info.layouts.syncLatest())resetSize();
    }
    arrange();
  }});
  function endGesture(){
    activeGesture='';
    readout.hidden=true;
    manager.tabs.drop.clear(id);
    indicateDrop(false);
  }
  function cancelGesture() {
    navigation.cancelDrag();
    if(!activeGesture)return;
    stopMove();stopResize();endGesture();dragged=true;
    arrange();
  }
  move.onkeydown=e=>{
    if(!current()||activeGesture||state.locked)return;
    const delta=arrows(e);if(!delta)return;
    const box=host.getBoundingClientRect();
    adoptOffset();
    manualPosition();
    movedTo(box.x+delta[0],box.y+delta[1],box,bounds(),...delta);
    arrange();persist(true);
  };
  resize.onkeydown=e=>{
    if(!current()||activeGesture||state.locked)return;
    const delta=arrows(e);if(!delta)return;
    Object.assign(state,adjusted(host.getBoundingClientRect(),...delta,bounds()));
    manualPosition();
    arrange();if(!whole)persist();
  };
  // An expanded window may cover the toolbar on a phone. Only the frame
  // controls yield to Esc. Inputs, menus and plugin dialogs keep their keys.
  frame.onkeydown=e=>{
    if(e.defaultPrevented||e.isComposing||!(e.key==='Escape'||e.repeat&&e.key==='Enter'))return;
    if(!bar.contains(e.target)&&!navigation.contains(e.target)&&e.target!==content&&e.target!==resize)return;
    if(!current())return;
    // A title transfers focus to the expand control, and a split transfers
    // it to the new title. A held Enter must not operate that second button.
    if(e.repeat&&e.key==='Enter'&&e.target!==content){e.preventDefault();return;}
    if(e.key!=='Escape'||e.repeat||activeGesture)return;
    // An auto-hidden side panel has no focusable content. Returning from
    // the frame explicitly reveals it, without changing a compact HUD.
    if(shell.host.hasAttribute('data-edge-hidden'))shell.reveal?.();
    const row=[...shell.shadow.querySelectorAll('[data-float-entry]')].find(node=>node.dataset.floatEntry===id);
    const slot=[...shell.shadow.querySelectorAll('[data-plugin-group]')].find(node=>node.dataset.pluginGroup===id);
    const targets=[shell.shadow.querySelector('[data-quick-dock]'),row?.querySelector('button'),
      slot?.querySelector('.st-dock-heading button'),shell.shadow.querySelector('[data-float-open]'),
      shell.shadow.querySelector('.st-choose'),shell.shadow.querySelector('[data-quick-entry=home]')];
    const target=targets.find(node=>{
      if(!node||node.disabled)return false;
      const r=node.getBoundingClientRect(),clip=node.closest('.qd-page,.content')?.getBoundingClientRect();
      return r.height&&(!clip||r.top+r.height/2>=clip.top&&r.top+r.height/2<=clip.bottom);
    });
    if(!target)return;
    ctx.raiseLayer('hud');
    target.focus(noScroll);
    e.preventDefault();e.stopPropagation();
  };
  // Reject input from a stale account before underlying plugin handlers run,
  // including the short time before the shell observes an account change.
  function guard(e){
    if(!current()){
      e.stopImmediatePropagation();
      if(e.cancelable)e.preventDefault();
      if(!disposed)manager.ownerChanged();
    }
  }
  const stop=e=>e.stopPropagation();
  const raise=()=>{if(!host.hidden)manager.raise(id);};
  for(const type of inputEvents) {
    host.addEventListener(type,guard,{capture:true,passive:false});
    host.addEventListener(type,stop);
  }
  host.addEventListener('pointerdown',raise,true);
  host.addEventListener('focusin',raise);
  function focus(selector,preserveFocus=false) {
    if(!current()||!manager.tabs.select(id,false))return null;
    manager.raise(id);
    if(minimized)collapse(false,false);
    arrange();
    const target=selector?body.querySelector(selector):body;
    if(!target)return null;
    if(selector){
      const details=target.closest('details');
      if(details?.classList.contains('sgs-card-settings'))details.open=true;
      if(target.closest('.effects-detail-grid')?.hidden)body.querySelector('[data-effects-details]')?.click();
      if(target.closest('[hidden]'))return null;
      target.setAttribute('data-quick-target','');
      scope.timeout(()=>target.removeAttribute('data-quick-target'),3500);
      target.focus(noScroll);
      target.scrollIntoView?.({block:'center'});
    } else if(!preserveFocus)move.focus(noScroll);
    win.clearTimeout(indicator);
    host.setAttribute('data-float-indicate','');
    indicator=win.setTimeout(()=>host.removeAttribute('data-float-indicate'),620);
    return target;
  }
  function dispose() {
    if(disposed)return;
    disposed=true;stopEditors();navigation.dispose();
    cancelGesture();observer?.disconnect();win.clearTimeout(indicator);
    for(const type of inputEvents){
      host.removeEventListener(type,guard,true);
      host.removeEventListener(type,stop);
    }
    host.removeEventListener('pointerdown',raise,true);
    host.removeEventListener('focusin',raise);
    if(panel.id==='stargazing:main'){
      const dialog=root.querySelector('[data-stargazing]')?.shadowRoot?.querySelector('dialog.report[open]');
      dialog?.dispatchEvent(new win.Event('cancel',{cancelable:true}));
    }
    release();unmount();host.remove();frame.remove();
    host.hidden=false;host.inert=false;
    host.removeAttribute('data-float-grouped');host.removeAttribute('data-float-menu-ready');
    host.removeAttribute('data-float-active');host.removeAttribute('data-float-indicate');
    host.removeAttribute('data-float-minimized');host.removeAttribute('style');
  }
  paintBar();
  return {body,host,arrange,offset,fit,fitPart,showPart,restyle,positionAt,focus,collapse,dispose,cancelGesture,description,stack,
    placeAt:(x,y,locked)=>commitPlacement({x,y,locked}),
    navigation,applyGroup,initialGroup,get busy(){return !!activeGesture;},
    get canStack(){return !state.locked&&!activeGesture&&!handPlaced&&!hasPosition;},
    get stacked(){return !!stackedAt;},
    get fromStrip(){return followStack;},
    get lastParts(){return lastParts.slice();},
    lockable:true,get locked(){return state.locked;},
    get fixed(){return !!(group||state.locked||activeGesture||root.activeElement?.matches('input,textarea,[contenteditable=true]'));},
    get handPlaced(){return handPlaced;},
    get owner(){return owner;},get minimized(){return group?.minimized??minimized;}};
}
