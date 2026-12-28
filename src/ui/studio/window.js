import {TITLES, GROUPS, WINDOW_HEIGHT, clamp} from './layouts.js';
import {installSizing} from './window-size.js';
import {mountWindowMenu} from './window-menu.js';
import {display,windowStyles,applyTheme} from './reading.js';
import {arrows,attr,hidden,label,pressed,text} from './controls.js';
import {avoidHUD,observeSize} from './placement.js';
import {glanceBadge} from './glance.js';
import {inLobby,openPrep} from './deck-prep.js';

export function relative(x,y,box,bounds) {
  return {x:clamp(x/Math.max(1,bounds.width-box.width)),y:clamp(y/Math.max(1,bounds.height-box.height))};
}
export function locate(item,box,bounds) {
  const right=Math.max(0,bounds.width-box.width),bottom=Math.max(0,bounds.height-box.height);
  return {x:Math.round(bounds.x+(item.edge?Number(item.x>=.5):item.x)*right),y:Math.round(bounds.y+item.y*bottom)};
}
export function keepInside(host,item,bounds,box=host.getBoundingClientRect()) {
  const point=locate(item,box,bounds);
  host.style.left=point.x+'px';
  host.style.top=point.y+'px';
}
export function createWidget(ctx,key) {
  const {win,info,desk,themes,scope,shell,raise,ui,bindDrag,viewport,separate}=ctx;
  const doc=win.document,{el,button,icon,segments,glyph,action}=ui,{layouts}=info;
  const deck=key==='deck';
  const host=el('div');
  host.dataset.sgsToolbox='widget-'+key;
  host.hidden=true;
  const shadow=host.attachShadow({mode:'open'}),panel=el('section','iw-window');
  panel.setAttribute('aria-label',TITLES[key]+'信息窗');
  const bar=el('header'),body=el('div','iw-body');
  body.tabIndex=0;body.setAttribute('aria-label',TITLES[key]+'内容');
  let bound,dragging=false,resizing=false,anchor,pending=false,autoPoint;
  // Undo can return to an arrangement first painted before any cards were
  // dealt. Reproduce its original on-screen anchor, not today's row count.
  const anchors=new Map();
  const live=()=>bound&&!scope.closed&&bound.account===info.owner()&&bound.key===layouts.status().key;
  const change=patch=>live()&&info.update(key,patch);
  const edge=label(button('',()=>{if(change({edge:false}))move.focus({preventScroll:true});},'iw-edge'),'找回'+TITLES[key]);
  const edgeName=el('span','',TITLES[key]),edgeCount=el('b');
  edge.append(edgeName,edgeCount);edgeCount.hidden=true;
  function badge(view){
    const info=view&&glanceBadge(key,view);
    text(edgeName,info?.caption||TITLES[key]);
    text(edgeCount,info?.value||'');
    hidden(edgeCount,!info);
    edge.toggleAttribute('data-badge',!!info);
    edgeCount.toggleAttribute('data-long',(info?.value?.length||0)>=6);
    edgeCount.toggleAttribute('data-warning',!!info?.warning);
    attr(edge,'title',info?[info.caption+' '+info.value,info.detail,'点击展开'].filter(Boolean).join(' · '):'找回'+TITLES[key]);
    if(info)attr(edge,'aria-description',edge.title);else edge.removeAttribute('aria-description');
  }
  const move=button(TITLES[key],()=>{},'iw-move');
  const menu=el('div','iw-actions');
  const compact=icon('只看重点','compact',()=>change({compact:!layouts.get(key).compact}));
  const collapse=icon('收边','dock',()=>{if(change({edge:true}))edge.focus({preventScroll:true});});
  const more=icon('更多操作','more',e=>showMenu(menu.hidden,e?.detail===0));
  const {show:showMenu,align:alignMenu}=mountWindowMenu(ctx,key,{host,bar,menu,more});
  const lock=action('锁定','unlock',()=>change({locked:!layouts.get(key).locked}));
  const detach=kind=>{if(live()){showMenu(false);separate.open(key,kind);}};
  const open=action('独立窗','pop',()=>detach('window'));
  const settings=action('布局','layout',()=>{if(live()){showMenu(false);desk.open('widgets',{key,tab:'layout'});}});
  const close=action('关闭','close',()=>change({open:false}));
  const top=action('置顶','pin',()=>detach('top'));
  const back=action('收起','back',()=>{showMenu(false);more.focus();});
  menu.append(lock,open);
  if(separate.canTop)menu.append(top,back);
  menu.append(settings,close);
  bar.append(move,compact,collapse,more);
  const groups=segments('牌堆统计方式',GROUPS,'name',group=>{
    if (change({group})) body.scrollTop=0;
  });
  const choices=segments('同房视角',[['A','A 号'],['B','B 号'],['both','合并']],'A',source=>live()&&info.share?.choose(source));
  const battles=key==='results',assets=key==='assets';
  let details;
  function mountDetails(){
    // The entry lives on the fixed title row. A first receipt or a large
    // result can replace the entire scrolling body during pointerdown.
    // Invalidate the entry itself when the account or layout changes so a
    // delayed release can never open the next player's ledger.
    const full=battles?'查看对局记录':assets?'查看今日流水':'查看今日明细';
    const entry=label(button('',()=>{
      if(entry!==details||!entry.isConnected||entry.hidden||host.hidden||panel.hidden||!live()||layouts.sync())return;
      if(!(battles?info.results(bound.account):assets?info.assets(bound.account):info.details(bound.account)))
        shell.notify('暂时无法打开，请检查当前账号和'+(battles?'出框与胜率统计。':'账本。'));
    },'iw-detail'),full);
    entry.append(el('span','iw-detail-leading',full.slice(0,-2)),el('span','',full.slice(-2)),glyph('next'));
    if(details)details.replaceWith(entry);else move.after(entry);
    details=entry;
  }
  const reading=display(doc,key,name=>{
    const item=layouts.get(key),id=assets?name:item.group+':'+name;
    const match=f=>f===id||item.group==='name'&&f===name;
    const marked=item.favorites.some(match);
    if (!marked&&item.favorites.length>=30) {shell.notify('最多关注 30 项，请先取消一项。');return;}
    change({favorites:marked?item.favorites.filter(f=>!match(f)):[...item.favorites,id]});
  },ctx.bars.makeDraggable);
  const prepare=deck&&button('选下局关注牌',()=>{if(live())openPrep(ctx);},'iw-prepare');
  const defaults=deck&&button('通用关注',()=>{if(live())openPrep(ctx,'defaults');},'iw-defaults');
  const preview=deck&&el('div','iw-prep-preview');
  if(prepare){
    const actions=el('div','iw-prep-actions');
    actions.append(defaults,prepare);
    reading.root.querySelector('.iw-wait').append(preview,actions);
  }
  if(deck)body.append(groups,choices);
  body.append(reading.root);
  close.classList.add('iw-close');
  panel.append(bar,body);
  shadow.append(el('style','',windowStyles),panel,edge,menu);
  doc.documentElement.append(host);
  const restyle=()=>applyTheme(host,themes,shell);
  restyle();
  function position(item=layouts.get(key),point) {
    if(host.hidden||dragging||resizing)return;
    const bounds=viewport(win);
    const hud=shell.host.getBoundingClientRect();
    const slot=ctx.slot(key,item,bounds,hud);
    const width=slot.width??Math.min(Math.floor(bounds.width),item.width);
    const fixed=item[WINDOW_HEIGHT];
    const ref=[bound?.environment,bound?.key,bounds.x,bounds.y,bounds.width,bounds.height,slot.x,slot.y,slot.height,width,fixed,item.x,item.y,item.edge].join('|');
    if(point)anchor=null;
    else if(anchor?.ref!==ref)anchor=anchors.get(ref);
    // Preserve the actual top of the window, including the player's hit
    // target. A new count, longer list or filter should not move its tabs.
    const room=slot.y+slot.height-(point||anchor||slot).y;
    const limit=Math.min(fixed?bounds.height:bounds.height*.8,slot.height,Math.max(1,Math.ceil(room)));
    panel.style.width=width+'px';
    panel.style.maxHeight=Math.floor(limit)+'px';
    panel.style.height=fixed?fixed+'px':'';
    const space=Math.min(fixed||Infinity,limit);
    panel.toggleAttribute('data-low',space<215);
    panel.toggleAttribute('data-tight',space<145);
    edge.style.maxHeight=Math.floor(slot.height)+'px';
    edge.toggleAttribute('data-short',slot.height<54);
    const box=host.getBoundingClientRect();
    // Remember the preferred point before HUD avoidance. Folding the HUD
    // must not recalculate a window's top from a later, different height.
    if(!anchor){
      // Storage can resolve after the window has already painted. Reserve the
      // space a complete reading will need without showing a giant blank card
      // or moving the title out from under the pointer on the first update.
      let first=box;
      if(!point&&!fixed&&pending&&!item.edge&&!item.compact&&!deck){
        const offset=parseInt(host.style.getPropertyValue('--sgs-font-offset'))||0;
        const estimate=(battles||assets?328+offset*16:174+offset*10)+(width<235?30:0);
        first={width:box.width,height:Math.min(limit,Math.max(box.height,estimate))};
      }
      anchor={ref,reserved:first.height,...avoidHUD(point||locate(item,first,bounds),first,{...bounds,...slot},null,item.edge)};
      anchors.delete(ref);
      anchors.set(ref,anchor);
      if(anchors.size>32)anchors.delete(anchors.keys().next().value);
    }
    if(!fixed&&!item.edge)autoPoint={top:anchor.y,y:item.y};
    // Keep the same clearance until a deliberate move. Otherwise the
    // loading view can tuck underneath the HUD, only to jump sideways
    // once a second line makes the window taller by a few pixels.
    const clearance={width:box.width,height:Math.max(box.height,anchor.reserved)};
    const p=avoidHUD(anchor,clearance,{...bounds,...slot},hud,item.edge);
    host.style.left=p.x+'px';
    host.style.top=p.y+'px';
    alignMenu();
  }
  const observer=observeSize(win,host,position);
  function start() {
    if(!live()||layouts.syncLatest()||layouts.get(key).locked||host.hidden||panel.hidden)return null;
    if(!menu.hidden)showMenu(false);
    raise(key);
    return {box:host.getBoundingClientRect(),bounds:viewport(win),revision:layouts.status().revision};
  }
  function valid(state){
    if(!live()||state.revision!==layouts.status().revision)return false;
    const bounds=viewport(win);
    return ['x','y','width','height'].every(k=>bounds[k]===state.bounds[k]);
  }
  function placement(state,e) {
    const {box,bounds}=state;
    const snap=(v,max)=>e.altKey?v:v<12?0:max-v<12?max:v;
    const x=box.x-bounds.x+e.clientX-state.x,y=box.y-bounds.y+e.clientY-state.y;
    return relative(snap(x,bounds.width-box.width),snap(y,bounds.height-box.height),box,bounds);
  }
  const stopDrag=bindDrag({win,node:move,handle:'xy',source:key,onStart:start,onMove(state,e){
    dragging=true;keepInside(host,placement(state,e),state.bounds,state.box);
  },onEnd(state,e,commit){
    dragging=false;
    if(commit&&valid(state))change(placement(state,e));
    position();
  }});
  const size=installSizing(ctx,key,{host,panel,body,menu,more},{
    begin:start,valid,change,relative,
    restoreAuto(top){showMenu(false);return autoPoint?.top===top?autoPoint.y:undefined;},
    freeze(){resizing=true;},
    place(frame){resizing=false;position(undefined,frame);}
  });
  move.onkeydown=e=>{
    const delta=arrows(e);
    if(!delta)return;
    const state=start();if(!state)return;
    const {box,bounds}=state,item=layouts.get(key);
    // The visible title may still be anchored to a taller previous reading.
    // Nudge the saved ratio in the pressed direction, retaining that offset
    // on screen. Never rewrite the other axis or let a down key move up.
    const axis=delta[0]?'x':'y',step=delta[0]||delta[1];
    const room=axis==='x'?bounds.width-box.width:bounds.height-box.height;
    if(room<=0)return;
    const from=box[axis]-bounds[axis],to=clamp(from+step,0,room);
    if(Math.abs(from-to)<.5)return;
    const edge=step<0?0:room,goal=step<0?0:1;
    const ratio=clamp(item[axis]+(goal-item[axis])*(to-from)/(edge-from));
    if(change({[axis]:ratio}))position(undefined,{x:box.x,y:box.y,[axis]:bounds[axis]+to});
  };
  move.ondblclick=()=>compact.click();
  scope.listen(host,'pointerdown',()=>raise(key),true);
  scope.listen(body,'pointerdown',()=>{if(!menu.hidden)showMenu(false);},true);
  scope.listen(host,'focusin',()=>raise(key));
  // WebKit may retain keyboard focus on the opener after a pointer press.
  const cancelGesture=()=>{
    if(!dragging&&!resizing)return;
    stopDrag();size.stop();dragging=resizing=false;position();
  };
  scope.listen(win,'blur',cancelGesture);
  scope.listen(win,'keydown',e=>{
    if(e.key!=='Escape'||(!dragging&&!resizing))return;
    e.preventDefault();e.stopPropagation();cancelGesture();
  },true);
  scope.listen(shadow,'keydown',e=>{
    if(e.key!=='Escape')return;
    if(!menu.hidden){showMenu(false);more.focus();}
  });
  for(const type of ['keydown','keyup','keypress','wheel','pointerdown','pointermove','pointerup','click','dblclick','touchstart','touchmove','touchend'])scope.listen(host,type,e=>e.stopPropagation());
  function update(item,data,view,dataOnly) {
    const status=layouts.status();
    if(bound?.key!==status.key||bound?.account!==status.account||bound?.environment!==status.environment){
      if(bound?.account!==status.account)anchors.clear();
      anchor=autoPoint=null;
    }
    if(!deck&&(bound?.key!==status.key||bound?.account!==status.account||bound?.environment!==status.environment))
      mountDetails();
    if(item.open&&item.edge&&item.edgeValue&&dataOnly&&live()){
      badge(view);return;
    }
    if(item.locked)cancelGesture();
    if(bound?.key!==status.key||bound?.account!==status.account||!item.open||item.edge) {
      anchor=null;
      reading.reset();
      stopDrag();size.stop();dragging=resizing=false;body.scrollTop=0;showMenu(false);
    }
    bound=status;hidden(host,!item.open);
    pending=data?.status==='loading';
    host.toggleAttribute('data-handle',item.edge);hidden(edge,!item.edge);hidden(panel,item.edge);
    edge.toggleAttribute('data-right',item.x>=.5);
    if(!dataOnly)badge(item.open&&item.edge&&item.edgeValue&&view);
    if(!item.open||item.edge) {
      reading.update({status:'unknown',note:''});
      if(item.open)position();
      return;
    }
    if(!dataOnly){
      const locked=item.locked;
      move.toggleAttribute('data-locked',locked);
      attr(move,'title',locked?'位置已锁定':'拖动标题或用方向键移动，双击切换精简显示');
      size.update(item);
      if(lock.getAttribute('aria-pressed')!==String(locked)){
        lock.replaceChildren(glyph(locked?'lock':'unlock'),el('span','',locked?'解锁':'锁定'));
        more.replaceChildren(glyph(locked?'lock':'more'));
      }
      label(lock,locked?'解除锁定':'锁定位置');pressed(lock,locked);
      if(compact.getAttribute('aria-pressed')!==String(item.compact))compact.replaceChildren(glyph(item.compact?'full':'compact'));
      label(compact,item.compact?'显示全部':'只看重点');pressed(compact,item.compact);
      for(const [i,btn] of [...groups.children].entries())pressed(btn,GROUPS[i][0]===item.group);
    }
    open.disabled=top.disabled=!info.has(key);
    hidden(groups,item.compact||data.status!=='ok');
    hidden(choices,!data.self||item.compact);
    if(data.self)for(const [i,btn] of [...choices.children].entries())pressed(btn,['A','B','both'][i]===data.source);
    if(details)hidden(details,item.compact||!['ok','empty','incomplete'].includes(data.status));
    if(prepare){
      const show=view.status==='unknown'&&inLobby(info)&&!item.compact;
      hidden(prepare.parentNode,!show);
      reading.root.toggleAttribute('data-prep',show);
      const pins=show?layouts.deckDefaults().favorites:[];
      const names=pins.map(pin=>pin.slice(pin.indexOf(':')+1));
      hidden(preview,!names.length);
      text(preview,names.slice(0,3).join(' · ')+(names.length>3?' 等 '+names.length+' 项':''));
      attr(preview,'title',names.join(' · '));
    }
    reading.update(view);
    if(!dataOnly||!observer)position(item);
  }
  scope.add(()=>{stopDrag();size.stop();observer?.disconnect();reading.destroy();host.remove();});
  return {host,update,position,restyle,resetOrder:reading.reset,focus(){
    raise(key);
    move.focus({preventScroll:true});
    panel.classList.remove('iw-flash');void panel.offsetWidth;panel.classList.add('iw-flash');
  }};
}
