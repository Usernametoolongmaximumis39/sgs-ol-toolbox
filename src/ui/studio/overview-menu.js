import {hidden,label,pressed,text} from './controls.js';
import {TITLES} from './layouts.js';

// Keyboard reordering uses the same move as a pointer drop. It affects
// the overview only, never the parent HUD or the game layout.
export function boardMenu({ui,doc,trigger,state,change,alive}){
  const {el,button,icon,glyph}=ui;
  const shade=el('div','ov-shade'),dialog=el('section','ov-custom');
  shade.hidden=true;
  dialog.id='ov-options';dialog.tabIndex=-1;
  dialog.setAttribute('role','dialog');
  dialog.setAttribute('aria-modal','true');
  dialog.setAttribute('aria-label','调整总览内容');
  trigger.setAttribute('aria-expanded','false');
  trigger.setAttribute('aria-controls',dialog.id);
  const title=el('div','ov-options-head'),finish=icon('完成调整','check',()=>toggle(false));
  const extra=el('div','ov-extra');
  const list=el('div','ov-list'),notice=el('p','ov-explain');
  const reset=button('恢复默认显示',()=>change('reset'),'ov-reset');
  title.append(el('h2','','显示与顺序'),finish);
  dialog.append(title,list,notice,extra,reset);shade.append(dialog);doc.body.append(shade);
  const rows=new Map();
  let gesture;
  function cancel(){
    if(!gesture)return;
    const previous=gesture;
    gesture=undefined;
    for(const {row} of rows.values()){
      row.removeAttribute('data-moving');row.removeAttribute('data-target');
    }
    if(previous.handle.hasPointerCapture?.(previous.id))previous.handle.releasePointerCapture(previous.id);
  }
  function toggle(on,focus=true){
    if(on&&!alive())return;
    cancel();hidden(shade,!on);trigger.setAttribute('aria-expanded',String(on));
    for(const node of [...doc.body.children])if(node!==shade)node.inert=on;
    if(on) {
      dialog.scrollTop=0;
      finish.focus({preventScroll:true});
    }else if(focus)trigger.focus({preventScroll:true});
  }
  function adjust(key,other){
    if(other&&key!==other&&change('move',key,other)){
      const handle=rows.get(key).handle;
      handle.focus({preventScroll:true});
      handle.scrollIntoView({block:'nearest'});
    }
  }
  function move(key,offset){
    const keys=state.current.order;
    adjust(key,keys[keys.indexOf(key)+offset]);
  }
  function mark(y){
    if(!gesture)return;
    const {key,handle}=gesture;
    if(!gesture.moving&&Math.abs(y-gesture.y)<5)return;
    gesture.moving=true;
    const bounds=dialog.getBoundingClientRect();
    if(y<bounds.top+22)dialog.scrollTop-=12;
    else if(y>bounds.bottom-22)dialog.scrollTop+=12;
    const order=state.current.order;
    const destination=order.find(id=>y<rows.get(id).row.getBoundingClientRect().bottom)||order.at(-1);
    gesture.other=destination;
    for(const [id,item] of rows){
      item.row.toggleAttribute('data-moving',item.handle===handle);
      if(id===destination&&id!==key)item.row.dataset.target=order.indexOf(id)<order.indexOf(key)?'up':'down';
      else item.row.removeAttribute('data-target');
    }
  }
  function rowFor(key){
    const name=TITLES[key],row=el('div','ov-row');
    row.dataset.item=key;
    const handle=button('',null,'ov-handle');
    handle.append(glyph('grip'),el('span','',name));
    label(handle,name+' · 拖动或按上下方向键调整顺序');
    handle.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown');
    handle.onkeydown=e=>{
      if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return;
      e.preventDefault();e.stopPropagation();
      if(!gesture)move(key,e.key==='ArrowUp'?-1:1);
    };
    handle.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary||gesture||!alive())return;
      handle.setPointerCapture(e.pointerId);
      gesture={handle,key,id:e.pointerId,y:e.clientY};
    };
    handle.onpointermove=e=>{if(gesture?.id===e.pointerId)mark(e.clientY);};
    handle.onpointerup=e=>{
      if(gesture?.id!==e.pointerId)return;
      mark(e.clientY);
      const {other,moving}=gesture;
      const rect=dialog.getBoundingClientRect();
      cancel();
      if(moving&&e.clientX>=rect.left&&e.clientX<=rect.right&&e.clientY>=rect.top&&e.clientY<=rect.bottom)adjust(key,other);
    };
    handle.onlostpointercapture=handle.onpointercancel=e=>{if(gesture?.id===e.pointerId)cancel();};
    const up=icon('上移'+name,'up',()=>move(key,-1)),down=icon('下移'+name,'down',()=>move(key,1));
    const visible=icon('显示'+name,'eye',()=>change('hidden',key));
    visible.dataset.show=key;
    row.append(handle,up,down,visible);
    return {row,up,down,visible,handle};
  }
  function render(){
    const {order,hidden:off}=state.current;
    for(const [index,key] of order.entries()){
      if(!rows.has(key))rows.set(key,rowFor(key));
      const {row,up,down,visible,handle}=rows.get(key),enabled=!off.includes(key);
      if(list.children[index]!==row)list.insertBefore(row,list.children[index]||null);
      up.disabled=index===0;down.disabled=index===order.length-1;
      visible.disabled=enabled&&off.length===order.length-1;
      row.toggleAttribute('data-off',!enabled);
      if(visible.getAttribute('aria-pressed')!==String(enabled)){
        visible.replaceChildren(glyph(enabled?'eye':'eyeOff'));pressed(visible,enabled);
      }
      label(visible,visible.disabled?'至少显示一项':(enabled?'隐藏':'显示')+TITLES[key]);
      handle.setAttribute('aria-description','第 '+(index+1)+' 项，'+(enabled?'已显示':'已隐藏'));
    }
    text(notice,state.temporary?'本次调整仅在此窗口生效。原设置已保留。':'拖动名称可调整顺序，点眼睛隐藏。本机按账号记住，不改变游戏内的窗口。');
  }
  function escape(){
    if(shade.hidden)return false;
    if(gesture)cancel();else toggle(false);
    return true;
  }
  dialog.onkeydown=e=>{
    if(e.key!=='Tab')return;
    const choices=[...dialog.querySelectorAll('button:not(:disabled)')];
    if(e.shiftKey&&doc.activeElement===choices[0]){e.preventDefault();choices.at(-1).focus();}
    if(!e.shiftKey&&doc.activeElement===choices.at(-1)){e.preventDefault();choices[0].focus();}
  };
  shade.onclick=e=>{if(e.target===shade)toggle(false);};
  trigger.onclick=()=>toggle(shade.hidden);
  render();
  return {escape,cancel,render,extra,destroy(){cancel();toggle(false,false);shade.remove();}};
}
