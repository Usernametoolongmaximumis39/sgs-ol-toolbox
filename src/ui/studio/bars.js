import {clamp} from './layouts.js';
import {arrows,label,pressed,text} from './controls.js';
import {itemName,metricSource,readBars,validField,metricOrigin,fieldNames} from './metrics.js';
import {relative,keepInside,locate} from './window.js';
import {applyTheme} from './reading.js';
import palette from './palette.css';
import barStyles from './bars.css';
import {avoidHUD,observeSize} from './placement.js';
import {placeBars} from './bar-placement.js';
import {barDetail} from './bar-detail.js';
import {barGesture} from './bar-gesture.js';
import {barFlow} from './bar-flow.js';
import {cardDrag} from './card-drag.js';
import {shortFigure} from './glance.js';

// Size the numerals inside the field's slot. Reading a live value must
// never displace the neighbouring figures, drag grip or edit button.
function setFigure(node,m){
  const copy=shortFigure(m.value)+(m.warning?'*':'');
  if(copy===node.textContent)return;
  let units=.08;
  for(const ch of copy)units+=/[0-9]/.test(ch)?.63:ch==='.'?.35:ch==='*'?.56:ch==='+'?.8:1.03;
  const next=units.toFixed(2);
  if(node.style.getPropertyValue('--units')!==next)node.style.setProperty('--units',next);
  text(node,copy);
}

export function createBars(ctx) {
  const {win,scope,shell,info,desk,ui,bindDrag,viewport,themes}=ctx;
  const {el,icon,button,glyph}=ui,{layouts}=info;
  const views=new Map();
  let rows=[],bound,slashObserver,drag,placed=new Map();
  const read=()=>readBars(layouts);
  const standalone=id=>{
    const matches=r=>r.fields.length===1&&r.fields[0]===id;
    return rows.find(r=>!r.hidden&&matches(r))||rows.find(matches);
  };
  function save(next) {
    if(scope.closed||layouts.sync())return false;
    if(!read()){shell.notify('无法读取以前的自选栏，原数据已保留。');return false;}
    return layouts.saveBars(next);
  }
  const current=()=>!scope.closed&&bound?.account===info.owner()&&bound?.key===layouts.status().key;
  const order=barGesture(ctx,{current,views,get:()=>rows,hit,update,closeDetail:()=>detail.close()});
  const detail=barDetail(ctx,{current,standalone,add,order});
  function update(id,patch) {
    if(!current()||!rows.some(row=>row.id===id))return false;
    return save(rows.map(row=>row.id===id?{...row,...patch}:row));
  }
  function remove(id) {
    return current()&&save(rows.filter(row=>row.id!==id));
  }
  function lower(){
    for(const view of views.values())view.host.style.zIndex='2147482960';
  }
  function position(){
    if(!views.size||scope.closed)return;
    const bounds=viewport(win),hud=shell.host.getBoundingClientRect(),visible=[];
    for(const row of rows){
      const view=views.get(row.id);
      if(!view||view.host.hidden)continue;
      if(view.moving())return;
      view.fit();
      const box=view.host.getBoundingClientRect();
      const {x,y}=avoidHUD(locate(row,box,bounds),box,bounds,hud);
      const anchor=[bounds.x,bounds.y,bounds.width,bounds.height,row.x,row.y,box.width,box.height,x,y].join('/');
      visible.push({id:row.id,locked:row.locked,x,y,width:box.width,height:box.height,anchor});
    }
    placed=placeBars(visible,bounds,hud,placed);
    for(const [id,{point}] of placed){
      const {style}=views.get(id).host;
      if(style.left!==point.x+'px')style.left=point.x+'px';
      if(style.top!==point.y+'px')style.top=point.y+'px';
    }
    detail.position();
  }
  function raise(id){
    ctx.raiseLayer('bar');
    for(const [key,view] of views)view.host.style.zIndex=key===id?ctx.depth(view.host):'2147482960';
  }
  function focus(id,keepFocus=false) {
    const row=rows.find(r=>r.id===id);
    if(!row||!current())return;
    if(row.hidden)update(id,{hidden:false});
    raise(id);
    views.get(id)?.flash(keepFocus);
  }
  function add(ids,point,target,appearance={}) {
    if(!current()||layouts.sync())return false;
    const fields=[...new Set(ids)];
    if(!fields.length||!fields.every(validField)||fields.length>6)return false;
    const row=target&&rows.find(r=>r.id===target);
    if(row){
      if(row.locked){shell.notify('请先解锁自选栏。');return false;}
      const merged=[...new Set([...row.fields,...fields])];
      if(merged.length>6){shell.notify('每条最多放 6 项，可以再建一条。');return false;}
      if(!update(target,{fields:merged}))return false;
      focus(target,appearance.keepFocus);return true;
    }
    // A keyboard shortcut has no new drop position. Pressing it twice
    // should find the original counter, including a previously hidden one.
    if(appearance.keepFocus&&!point&&fields.length===1){
      const existing=standalone(fields[0]);
      if(existing){
        if(existing.hidden&&!update(existing.id,{hidden:false}))return false;
        focus(existing.id,true);return true;
      }
    }
    if(rows.length>=8){shell.notify('此布局已有 8 条自选栏，可以编辑已有栏。');return false;}
    const id=Array.from({length:8},(_,i)=>'b'+(i+1)).find(k=>!rows.some(r=>r.id===k));
    const bounds=viewport(win);
    const w=Math.min(bounds.width,56*fields.length+49),h=46;
    const start=point||{x:bounds.x+Math.max(12,(bounds.width-w)/2),y:bounds.y+12+(Number(id.slice(1))-1)*51};
    const item={id,fields,stack:!!appearance.stack,slim:!!appearance.slim,locked:!!appearance.locked,...relative(start.x-bounds.x,start.y-bounds.y,{width:w,height:h},bounds)};
    if(!save([...rows,item]))return false;
    focus(id,appearance.keepFocus);
    return true;
  }
  // The topmost rendered element, not the order of saved bars, decides.
  // null is an occupied/invalid drop. Only open table space (undefined)
  // creates a new bar. A detail popover also belongs to the bar's host.
  function hit(e) {
    const front=win.document.elementFromPoint(e.clientX,e.clientY);
    if(!front)return null;
    for(const [id,view] of views){
      if(view.host!==front||view.host.hidden)continue;
      const r=view.host.getBoundingClientRect();
      if(e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=r.top&&e.clientY<r.bottom)return id;
    }
    if(front.closest('[data-sgs-toolbox]'))return null;
  }
  function clear() {
    drag?.ghost.remove();drag=null;
    for(const view of views.values())view.host.removeAttribute('data-drop');
  }
  function ghost(e,id,owner) {
    const target=hit(e);
    if(!drag) {
      const node=el('div','st-ghost');
      shell.shadow.append(node);drag={ghost:node,owner};
    }
    for(const [key,view] of views)view.host.toggleAttribute('data-drop',key===target);
    text(drag.ghost,(target===null?'取消 · ':target?'加入 · ':'')+itemName(id));
    drag.ghost.style.left=e.clientX-24+'px';drag.ghost.style.top=e.clientY-18+'px';
  }
  // Drag from a live metric. A normal click still toggles priority. No press
  // or hover writes anything, and cancelling a gesture cannot create a bar.
  function makeDraggable(node,field) {
    let moved=false,released=false;
    node.classList.add('iw-draggable');
    const stop=bindDrag({win,node,onStart(e){
      moved=false;
      if(released||!current()||e.pointerType==='touch')return;
      const id=field();
      if(!validField(id))return;
      const origin=metricOrigin(id);
      return {field:id,source:origin==='core'?'deck':origin,revision:bound.revision};
    },onMove(s,e){
      if(s.revision!==bound.revision||!current()||s.field!==field()){
        s.invalid=true;return clear();
      }
      if(Math.hypot(e.clientX-s.x,e.clientY-s.y)>6){
        moved=true;
        if(!s.invalid)ghost(e,s.field,node);
      }
    },onEnd(s,e,commit){
      clear();
      if(!commit||!current()||s.invalid||s.revision!==bound.revision||s.field!==field()||Math.hypot(e.clientX-s.x,e.clientY-s.y)<=6)return;
      moved=true;
      const target=hit(e),source=node.getRootNode().host?.getBoundingClientRect();
      if(target===null)return;
      // Releasing inside the source is a cancellation. An explicit drop
      // onto an existing bar in front of it is still a valid merge.
      if(!target&&source&&e.clientX>=source.left&&e.clientX<=source.right&&
          e.clientY>=source.top&&e.clientY<=source.bottom)return;
      add([s.field],{x:e.clientX-27,y:e.clientY-22},target);
    }});
    const clicked=e=>{
      if(moved&&e.detail>0){
        e.preventDefault();e.stopImmediatePropagation();moved=false;
      }
    };
    const keyed=e=>{
      if(e.shiftKey&&e.key==='Enter'&&!e.isComposing){
        e.preventDefault();e.stopPropagation();
        if(!e.repeat&&current()&&node.isConnected)add([field()],undefined,undefined,{keepFocus:true});
      }
    };
    node.addEventListener('click',clicked,true);
    node.addEventListener('keydown',keyed);
    const cancel=()=>{
      stop();
      if(drag?.owner===node)clear();
    };
    const release=()=>{
      released=true;cancel();
      node.removeEventListener('click',clicked,true);
      node.removeEventListener('keydown',keyed);
    };
    release.cancel=cancel;
    return release;
  }
  function make(row) {
    const {id}=row;
    const host=el('div');host.dataset.sgsToolbox='bar-'+id;
    const shadow=host.attachShadow({mode:'open'}),container=el('section','st-data-bar');
    const body=el('div','bar-values');
    container.setAttribute('aria-label','自选栏 '+id.slice(1));
    const item=()=>rows.find(r=>r.id===id);
    const alive=()=>host.isConnected&&current()&&views.get(id)?.host===host;
    const handle=button('',()=>{},'bar-handle');
    const more=icon('编辑自选栏','more',()=>{
      if(alive())desk.open('widgets',{tab:'bars',edit:id});
    });
    container.append(handle,body,more);
    shadow.append(el('style','',palette+barStyles),container);
    win.document.documentElement.append(host);
    host.addEventListener('pointerdown',()=>raise(id),true);
    host.addEventListener('focusin',()=>raise(id));
    let moving=false,signature='',last;
    function move(s,e){
      const {box,bounds}=s;
      return relative(box.x-bounds.x+e.clientX-s.x,box.y-bounds.y+e.clientY-s.y,box,bounds);
    }
    const stop=bindDrag({win,node:handle,handle:'xy',onStart(){
      if(!alive()||item()?.locked)return;
      return {revision:bound.revision,box:host.getBoundingClientRect(),bounds:viewport(win)};
    },onMove(s,e){
      moving=true;
      keepInside(host,move(s,e),s.bounds,s.box);
    },onEnd(s,e,commit){
      moving=false;
      if(commit&&s.revision===bound.revision)update(id,move(s,e));
      position();
    }});
    handle.onkeydown=e=>{
      const d=arrows(e);
      if(!d||item()?.locked||!alive())return;
      const box=host.getBoundingClientRect(),b=viewport(win);
      update(id,relative(box.x-b.x+d[0],box.y-b.y+d[1],box,b));
    };
    handle.ondblclick=()=>alive()&&!item().locked&&update(id,{stack:!item().stack});
    const cellReleases=[];
    function unbind(){for(const release of cellReleases.splice(0))release();}
    const flow=barFlow(win,host,body);
    const observer=observeSize(win,host,position);
    const restyle=()=>{applyTheme(host,themes,shell);flow.invalidate();};
    restyle();
    for(const type of ['keydown','keyup','keypress','wheel','pointerdown','pointermove','pointerup','click','dblclick','touchstart','touchmove','touchend'])host.addEventListener(type,e=>e.stopPropagation());
    function render(value,source,onlyData) {
      if(!onlyData){
        if(last!==bound.revision){stop();moving=false;}
        last=bound.revision;
        host.hidden=!!value.hidden;
        if(host.hasAttribute('data-stack')!==!!value.stack||host.hasAttribute('data-slim')!==!!value.slim)flow.invalidate();
        host.toggleAttribute('data-locked',!!value.locked);
        host.toggleAttribute('data-stack',!!value.stack);
        host.toggleAttribute('data-slim',!!value.slim);
        label(handle,value.locked?'位置已锁定':'拖动或用方向键移动，双击切换排列');
        handle.replaceChildren(...(value.locked?[glyph('lock')]:[]));
        const next=value.fields.join('\n');
        if(next!==signature){
          signature=next;flow.invalidate();unbind();body.replaceChildren();
          const labels=fieldNames(value.fields);
          for(const [i,field] of value.fields.entries()){
            const cell=button('',()=>detail.open(cell),'bar-cell');
            cell.dataset.field=field;
            cell.setAttribute('aria-expanded','false');
            cell.setAttribute('aria-haspopup','dialog');
            cell.append(el('span','',labels[i]),el('b'));
            body.append(cell);
            cellReleases.push(order.bind(cell,id));
          }
        }
      }
      if(host.hidden)return;
      for(const cell of body.children){
        const m=source.metric(cell.dataset.field);
        const message=m.name+' · '+m.hint;
        if(cell.title!==message)label(cell,message);
        setFigure(cell.lastChild,m);
        cell.toggleAttribute('data-missing',m.value==='—');
        detail.refresh(cell,m);
      }
    }
    return {host,moving:()=>moving,fit:flow.fit,restyle,render,flash(keepFocus){
      if(!keepFocus)more.focus({preventScroll:true});
      if(!win.matchMedia?.('(prefers-reduced-motion:reduce)').matches)container.animate?.([{outline:'2px solid var(--gold)'},{outline:'2px solid transparent'}],650);
    },destroy(){stop();unbind();observer?.disconnect();host.remove();}};
  }
  function paint(dataOnly=false,changed) {
    if(!dataOnly) {
      const status=layouts.status();
      if(bound?.revision!==status.revision){detail.close();order.clear();}
      if(bound?.account!==status.account||bound?.key!==status.key){
        for(const view of views.values())view.destroy();
        views.clear();placed.clear();clear();
      }
      bound=status;
      rows=read()||[];
      for(const [id,view] of views)if(!rows.some(r=>r.id===id)){view.destroy();views.delete(id);}
      const slash=rows.some(r=>!r.hidden&&r.fields.includes('core:slash'));
      if(slash&&!slashObserver) {
        slashObserver=new win.MutationObserver(()=>paint(true,'core'));
        slashObserver.observe(shell.shadow.querySelector('[data-slash]'),{childList:true,characterData:true,subtree:true});
      }
      if(!slash&&slashObserver){slashObserver.disconnect();slashObserver=null;}
    }
    if(!rows.length||!current())return;
    const source=metricSource(ctx);
    for(const row of rows){
      if(dataOnly&&changed&&!row.fields.some(id=>changed===metricOrigin(id)))continue;
      if(!views.has(row.id))views.set(row.id,make(row));
      views.get(row.id).render(row,source,dataOnly);
    }
    if(!dataOnly||!win.ResizeObserver)position();
  }
  cardDrag(ctx,{ghost,clear,hit,add});
  paint();
  scope.add(info.subscribe((key,reason)=>paint(['data','day','pair','choice','deal','leave'].includes(reason),key)));
  scope.add(()=>{clear();order.clear();slashObserver?.disconnect();for(const view of views.values())view.destroy();views.clear();});
  return {read,add,update,remove,focus,lower,makeDraggable,host:id=>views.get(id)?.host,
    standalone:id=>{const found=standalone(id);return !!found&&!found.hidden;},
    has:id=>rows.some(r=>!r.hidden&&r.fields.includes(id)),restyle(){for(const view of views.values())view.restyle();},position};
}
