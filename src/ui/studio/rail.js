import {CONTROL_STYLES} from '../controls.js';
import {readRail,railKey,railPage} from './rail-model.js';
import {railMenu} from './rail-menu.js';
import {railItems} from './rail-items.js';
import {stepFavorite} from './shortcut-drop.js';
import {arrows,label,pressed} from './controls.js';
import {applyTheme} from './reading.js';
import {relative,keepInside,locate} from './window.js';
import {avoidHUD,observeSize} from './placement.js';
import palette from './palette.css';
import css from './rail.css';

export function createRail(ctx,saved){
  const {ui,info,scope,win,shell,desk,themes,bindDrag,viewport}=ctx;
  const {el,button,icon,glyph}=ui,{layouts}=info;
  const host=el('div'),shadow=host.attachShadow({mode:'open'});
  host.dataset.sgsToolbox='rail-favorites';
  host.hidden=true;
  const content=el('section','rail'),tools=el('div','rail-tools'),list=el('div','rail-list');
  content.setAttribute('aria-label','常用条');
  const move=button('',null,'rail-move'),settingsButton=icon('常用条设置','more',null);
  tools.append(move,settingsButton);
  const previous=icon('上一页常用','back',()=>turn(-1)),next=icon('下一页常用','next',()=>turn(1));
  const status=el('span','rail-page');
  status.setAttribute('aria-live','polite');
  previous.dataset.step='prev';next.dataset.step='next';
  content.append(tools,previous,list,next,status);
  shadow.append(el('style','',CONTROL_STYLES+palette+css),content);
  let bound,state,shape,moving=false,offset=0,observer,signature,queued=false;
  const read=()=>readRail(layouts.extension(railKey));
  function current(){
    return !scope.closed&&!host.hidden&&host.isConnected&&!layouts.sync()&&bound?.account===info.owner()
      &&bound.key===layouts.status().key&&state?.open;
  }
  function save(patch){
    if(!current())return false;
    return layouts.saveExtension(railKey,{...state,...patch});
  }
  const edit=()=>current()&&desk.open('home');
  const menu=railMenu(ctx,host,shadow,settingsButton,{state:()=>state||readRail(),current,save});
  const keys=()=>saved(ctx);
  const items=railItems(ctx,list,{current,keys,edit});
  function lower(){if(host.isConnected)host.style.zIndex='2147482960';}
  function raise(){
    ctx.raiseLayer('rail');
    host.style.zIndex='2147483002';
  }
  function place(){
    if(host.hidden||moving||!state?.open)return;
    const box=host.getBoundingClientRect(),bounds=viewport(win);
    const point=avoidHUD(locate(state,box,bounds),box,bounds,shell.host.getBoundingClientRect());
    const x=point.x+'px',y=point.y+'px';
    if(host.style.left!==x)host.style.left=x;
    if(host.style.top!==y)host.style.top=y;
    menu.place();
  }
  function paint(){
    if(!state?.open||scope.closed||host.hidden)return;
    const all=keys(),font=parseFloat(win.getComputedStyle(content).fontSize)||12;
    shape=railPage(state,all.length,viewport(win),font,win.matchMedia?.('(pointer:coarse)').matches,offset);
    const {cross,extent,step,handle,gap,page,pageSize,pages,start}=shape;
    const nextSignature=[cross,extent,step,handle,gap,page,pageSize,pages,state.vertical,state.locked].join('/');
    if(signature!==nextSignature){
      signature=nextSignature;
      content.toggleAttribute('data-vertical',state.vertical);
      content.toggleAttribute('data-locked',state.locked);
      const length=12+handle+pageSize*(extent+gap)+(pages>1?2*(step+gap):0);
      const outline={cross,extent,step,handle,gap,length};
      for(const [key,value] of Object.entries(outline))content.style.setProperty('--rail-'+key,value+'px');
      content.style.setProperty('--rail-size',String(pageSize));
      move.replaceChildren(glyph(state.locked?'lock':'grip'));
      label(move,state.locked?'常用条已锁定，可在设置中解锁':'拖动常用条 · 方向键移动');
      move.disabled=state.locked;
      previous.hidden=next.hidden=status.hidden=pages===1;
      if(pages>1){
        const meter=(page+1)+' / '+pages;
        status.textContent=meter;
        label(previous,'上一页常用 · '+meter);
        label(next,'下一页常用 · '+meter);
        previous.disabled=page===0;next.disabled=page===pages-1;
      }
    }
    offset=start;
    items.update(all,start,pageSize,state.figures===true);
    menu.refresh();place();
  }
  function turn(delta,jump=false){
    if(!current()||!shape)return;
    const target=shape.page+delta;
    if(target<0||target>=shape.pages)return;
    const focused=shadow.activeElement;
    offset=target*shape.pageSize;
    paint();
    if(jump){
      const active=list.querySelectorAll('button:not(:disabled)');
      const option=delta>0?active[0]:active[active.length-1];
      (option||(delta>0?previous:next)).focus({preventScroll:true});
    }
    else if(focused===previous&&previous.disabled)next.focus({preventScroll:true});
    else if(focused===next&&next.disabled)previous.focus({preventScroll:true});
  }
  function restyle(){
    if(host.hidden)return;
    applyTheme(host,themes,shell);
    paint();
  }
  function refresh(){
    if(scope.closed)return;
    const next=layouts.status();
    if(!bound||bound.account!==next.account||bound.key!==next.key){
      offset=0;menu.hide();moving=false;
    }
    bound=next;
    state=read();
    if(!state?.open){
      if(!host.hidden){
        host.hidden=true;menu.hide();observer?.disconnect();items.clear();host.remove();lower();
        ctx.visibility?.refresh();
      }
      return;
    }
    if(!host.isConnected){
      win.document.documentElement.append(host);
      host.hidden=false;
      observer=observeSize(win,host,place);
      applyTheme(host,themes,shell);
      lower();
    }
    paint();ctx.visibility?.refresh();
  }
  function invalidate(){
    if(!state?.open||queued||scope.closed)return;
    queued=true;
    win.queueMicrotask(()=>{queued=false;if(!scope.closed)refresh();});
  }
  function dragPoint(s,e){
    return relative(s.box.x-s.bounds.x+e.clientX-s.x,s.box.y-s.bounds.y+e.clientY-s.y,s.box,s.bounds);
  }
  const release=bindDrag({win,node:move,handle:'xy',onStart(e){
    if(!current()||state.locked)return;
    menu.hide();
    return {box:host.getBoundingClientRect(),bounds:viewport(win),revision:bound.revision};
  },onMove(s,e){
    if(!current()||state.locked||s.revision!==bound.revision)return;
    moving=true;keepInside(host,dragPoint(s,e),s.bounds,s.box);
  },onEnd(s,e,commit){
    moving=false;
    if(commit&&current()&&!state.locked&&s.revision===bound.revision)save(dragPoint(s,e));
    place();
  }});
  move.onkeydown=e=>{
    const d=arrows(e);
    if(!d||!current()||state.locked)return;
    const b=viewport(win),r=host.getBoundingClientRect();
    save(relative(r.x-b.x+d[0],r.y-b.y+d[1],r,b));
  };
  list.onkeydown=e=>{
    if(e.ctrlKey||e.metaKey||!current())return;
    const cards=[...list.children].filter(n=>!n.disabled);
    const delta={ArrowUp:-1,ArrowLeft:-1,ArrowRight:1,ArrowDown:1}[e.key];
    if(e.altKey){
      if(delta&&!e.shiftKey&&e.target.dataset.favorite){
        e.preventDefault();
        const index=stepFavorite(ctx,e,delta);
        if(index!==undefined){
          offset=index;paint();
          list.querySelector('[data-favorite-index="'+index+'"]')?.focus({preventScroll:true});
        }
      }
      return;
    }
    let destination;
    if(delta)destination=cards[cards.indexOf(e.target)+delta];
    else if(e.key==='Home')destination=cards[0];
    else if(e.key==='End')destination=cards.at(-1);
    else if(e.key==='PageUp'||e.key==='PageDown')turn(e.key==='PageUp'?-1:1,true);
    else return;
    e.preventDefault();
    if(destination)destination.focus({preventScroll:true});
    else if(delta)turn(delta,true);
  };
  for(const button of [previous,next])button.onkeydown=e=>{
    if(e.key!=='PageDown'&&e.key!=='PageUp'||e.altKey||e.ctrlKey||e.metaKey)return;
    e.preventDefault();turn(e.key==='PageUp'?-1:1,true);
  };
  host.addEventListener('pointerdown',raise,true);
  host.addEventListener('focusin',raise);
  // There is no scrolling inside the strip. Explicitly consume the move
  // during a drag, or Chromium may use the next tap to cancel a fling.
  content.addEventListener('touchmove',e=>{
    if(e.cancelable&&e.touches.length===1&&e.target.closest('.rail-launch[data-shortcut-drag]:enabled'))e.preventDefault();
  },{passive:false});
  content.addEventListener('pointerdown',e=>{if(!settingsButton.contains(e.target))menu.hide();},true);
  for(const type of ['keydown','keyup','keypress','wheel','pointerdown','pointermove','pointerup','click','dblclick','touchstart','touchmove','touchend'])
    host.addEventListener(type,e=>e.stopPropagation());
  scope.add(info.subscribe((key,reason)=>{
    if(['data','day','deal','leave','pair','choice'].includes(reason)){
      if(!host.hidden&&state?.figures)items.refreshFigures(key);
      return;
    }
    refresh();
  }));
  scope.add(ctx.parts.subscribe(invalidate));
  scope.add(ctx.floating.subscribe(invalidate));
  ctx.shortcutsChanged.add(invalidate);
  scope.add(()=>{
    ctx.shortcutsChanged.delete(invalidate);menu.hide();release();items.clear();observer?.disconnect();host.remove();
  });
  function pinButton(button){
    const show=()=>{
      const item=read();
      pressed(button,!!item?.open);
      label(button,item?.open?'从当前布局移除常用条':'将常用条固定到当前布局');
    };
    const stop=layouts.subscribe(show);
    button.onclick=()=>{
      if(scope.closed||!button.isConnected||layouts.sync())return;
      const item=read();
      if(!item){shell.notify('无法读取常用条，已保留原来的布局。');return;}
      if(!info.owner()){shell.notify('登录后可固定常用条。');return;}
      if(!layouts.saveExtension(railKey,{...item,open:!item.open}))return;
      if(!item.open){
        ctx.visibility?.restore();raise();
        shell.notify(keys().length?'常用条已固定，可拖动把手摆放。':'常用条已固定，点星标就能添加功能。');
      }
    };
    show();
    return stop;
  }
  refresh();
  return {host,state:read,pinButton,refresh,invalidate,restyle,position:paint,lower};
}
