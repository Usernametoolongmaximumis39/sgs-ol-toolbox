import {windowPlugin} from './layouts.js';

// The same cancellation rules apply to a map handle, plugin, number or window.
// Track only the active pointer. A detached button can otherwise retain its
// ghost until another pointer event reaches the old shadow tree.
export function createGestures({scope,win,info,shell},collect) {
  let active;
  const cancel=()=>active?.cancel();
  function cancelRemoved(key){
    if(!active)return;
    if(!active.node.isConnected||key===active.source||active.plugin&&windowPlugin(key)===active.plugin)cancel();
  }
  scope.add(cancel);
  scope.listen(win,'blur',cancel);
  // A pointer may stay captured across iPad rotation, split-screen changes,
  // zoom or a soft keyboard. Never store a drop in the old coordinate space.
  const viewKey=()=>{
    const v=win.visualViewport;
    return [win.innerWidth,win.innerHeight,v?.width,v?.height,v?.offsetLeft,v?.offsetTop].join('|');
  };
  const viewportChanged=()=>{if(active&&active.view!==viewKey())cancel();};
  scope.listen(win,'resize',viewportChanged);
  if(win.visualViewport?.addEventListener){
    scope.listen(win.visualViewport,'resize',viewportChanged);
    scope.listen(win.visualViewport,'scroll',viewportChanged);
  }
  scope.listen(win.document,'visibilitychange',()=>{if(win.document.hidden)cancel();});
  scope.listen(win,'keydown',event=>{
    if(event.key!=='Escape'||event.isComposing||!active)return;
    event.preventDefault();event.stopPropagation();
    cancel();
  },true);
  // Some buttons persist across accounts and layouts. A click generated on
  // release must still belong to the context in which its press started.
  const pointers=new Map();
  const keyHandles=new WeakSet(),adjusting=new Map();
  const adjustKeys=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End']);
  let keyPress,epoch=0;
  function begin(event) {
    const host=event.composedPath().find(n=>n.dataset?.sgsToolbox);
    if(!host||!(/^(core|(?:widget|bar|rail|floating)-.+)$/.test(host.dataset.sgsToolbox)))return;
    return {host,epoch,owner:info.owner()};
  }
  function stale(event,press) {
    if(!press||!event.composedPath().includes(press.host))return false;
    if(press.epoch===epoch&&press.owner===info.owner())return false;
    event.preventDefault();event.stopImmediatePropagation();return true;
  }
  scope.add(info.subscribe((key,reason)=>{
    if(reason==='account'||reason==='scene'||reason==='layout')epoch++;
  }));
  scope.listen(win,'pointerdown',e=>{
    if(e.button!==0)return;
    const press=begin(e);
    keyPress=null;
    if(e.isPrimary)pointers.clear();
    if(press)pointers.set(e.pointerId,press);
  },true);
  scope.listen(win,'pointercancel',e=>pointers.delete(e.pointerId),true);
  scope.listen(win,'blur',()=>adjusting.clear());
  scope.listen(win,'keydown',e=>{
    if(adjustKeys.has(e.key)&&!e.isComposing){
      const target=e.composedPath().find(n=>keyHandles.has(n));
      const press=adjusting.get(e.key);
      if(!e.repeat)adjusting.delete(e.key);
      if(!target)return;
      // A repeated Home can be a local no-op, so the write path may never
      // run. Detect changes made by a second tab even in that case.
      if(info.layouts.syncLatest()||e.repeat&&(
          press?.target!==target||press.epoch!==epoch||press.owner!==info.owner())){
        adjusting.delete(e.key);
        e.preventDefault();e.stopImmediatePropagation();
      }else if(!e.repeat)adjusting.set(e.key,{target,epoch,owner:info.owner()});
      return;
    }
    if(e.key!==' '&&e.key!=='Enter')return;
    if(e.repeat&&e.key==='Enter'&&!e.isComposing){
      // Saving the picker restores the edit button at exactly the same
      // point. One held key must not then re-open (or cancel) that edit.
      const path=e.composedPath(),button=path.find(n=>n.tagName==='BUTTON');
      if(button&&(button.closest('.st-bars')||path.some(n=>n.dataset?.sgsToolbox?.startsWith('bar-')))){
        e.preventDefault();e.stopImmediatePropagation();return;
      }
    }
    if(!e.repeat)keyPress=begin(e);
    else stale(e,keyPress);
  },true);
  scope.listen(win,'keyup',e=>{
    adjusting.delete(e.key);
    if(e.key!==' '&&e.key!=='Enter')return;
    if(stale(e,keyPress))keyPress=null;
  },true);
  scope.listen(win,'click',e=>{
    if(!e.isTrusted)return;
    if(e.detail===0){stale(e,keyPress);keyPress=null;return;}
    const press=pointers.get(e.pointerId)||pointers.values().next().value;
    stale(e,press);
    if(pointers.size===1)pointers.clear();else pointers.delete(e.pointerId);
  },true);
  // In Chromium replaceChildren can commit a focused number field as part of
  // teardown. 'change' does not cross a shadow boundary. Attach the guard to
  // the actual field so it remains effective as the panel is detached.
  const editors=new WeakMap();
  const rememberEditor=e=>{
    const input=e.composedPath()[0];
    if(!input?.matches?.('input:not([type=checkbox],[type=radio],[type=button],[type=range]),textarea'))return;
    if(e.type==='input'&&editors.has(input))return;
    const owner=e.currentTarget===win?begin(e):{owner:info.owner()};
    if(!owner)return;
    if(!editors.has(input)){
      input.addEventListener('change',event=>{
        const started=editors.get(input);
        if(scope.closed||started!==info.owner()){
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      },true);
    }
    editors.set(input,owner.owner);
  };
  scope.listen(shell.shadow,'focus',rememberEditor,true);
  scope.listen(win,'input',rememberEditor,true);
  // Browsers do not dispatch focus outside a shadow tree when the previous
  // focus target was in the same tree. Detached panels use their own root.
  function guardEditors(root){
    root.addEventListener('focus',rememberEditor,true);
    return ()=>root.removeEventListener('focus',rememberEditor,true);
  }
  function bindDrag({node,onStart,onMove,onEnd,source,plugin,handle,keyHandle,getTapStamp,nativePan}) {
    // Reordering a favorite rebuilds the row. Its own key handler follows
    // the stable favorite ID and saved order instead of the moving element.
    if(keyHandle??handle)keyHandles.add(node);
    let state,frame,last,drop,moved,ignoreClick=false,firstTap,lastTap;
    const tapCurrent=tap=>tap?.clicked&&tap.epoch===epoch&&tap.owner===info.owner()
      &&tap.revision===info.layouts.status().revision&&tap.stamp===getTapStamp?.();
    const outsideDeadZone=e=>{
      const dx=e.clientX-state.x,dy=e.clientY-state.y;
      return handle==='x'?Math.abs(dx)>=5:handle==='y'?Math.abs(dy)>=5:Math.hypot(dx,dy)>=(handle?5:6);
    };
    function draw() {
      frame=null;
      if(!state)return;
      if(!node.isConnected)return finish(last,false);
      onMove(state,last);
      if(moved)drop?.update(last);
    }
    function release() {
      if(!state)return;
      const {id}=state;
      if(frame!=null)win.cancelAnimationFrame(frame);
      drop?.clear();
      frame=last=state=active=drop=null;
      try{if(node.hasPointerCapture?.(id))node.releasePointerCapture(id);}catch{/* removed or no longer held */}
    }
    function finish(event,commit) {
      if(!state||event.pointerId!==state.id)return;
      if(active?.view!==viewKey())commit=false;
      const saved=state,far=outsideDeadZone(event);
      // Losing the last animation frame on a very fast out-and-back must
      // still suppress the browser click. Never turn a drop into an open.
      if((drop||handle)&&moved&&!far)commit=false;
      const apply=commit&&far&&drop?.finish(event);
      if(apply)commit=false;
      if(commit&&far){
        const work=node.closest?.('.wb-directory')?.getBoundingClientRect();
        if(work&&event.clientX>=work.left&&event.clientX<=work.right&&event.clientY>=work.top&&event.clientY<=work.bottom)commit=false;
      }
      if(!commit||handle&&far)ignoreClick=true;
      release();
      onEnd(saved,event,commit&&(!handle||far)&&node.isConnected&&!scope.closed);
      if(apply)apply();
    }
    node.onpointerdown=event=>{
      ignoreClick=false;
      if(scope.closed||active||event.button!==0||event.isPrimary===false)return;
      if(node.ondblclick){
        firstTap=lastTap;
        lastTap={epoch,owner:info.owner(),revision:info.layouts.status().revision,stamp:getTapStamp?.(),clicked:false};
      }
      const data=onStart(event);
      if(!data)return;
      state={...data,id:event.pointerId,x:event.clientX,y:event.clientY};
      moved=false;drop=collect?.(node);
      last=event;active={node,view:viewKey(),source:data.source??source,plugin:data.plugin??plugin,cancel:()=>finish(last,false)};
      try{node.setPointerCapture?.(event.pointerId);}catch{finish(event,false);return;}
      event.stopPropagation();
    };
    node.onpointermove=event=>{
      if(event.pointerId!==state?.id)return;
      if((drop||handle)&&outsideDeadZone(event))moved=true;
      last=event;
      if(handle&&!moved)return;
      if(frame==null)frame=win.requestAnimationFrame(draw);
    };
    node.onpointerup=event=>finish(event,true);
    node.onpointercancel=node.onlostpointercapture=event=>finish(event,false);
    node.addEventListener('click',event=>{
      if(lastTap&&event.isTrusted&&event.detail>0)lastTap.clicked=!ignoreClick;
      if(ignoreClick&&event.detail>0){event.preventDefault();event.stopImmediatePropagation();}
      ignoreClick=false;
    },true);
    node.addEventListener('dblclick',event=>{
      if(!node.ondblclick||!event.isTrusted)return;
      // Cancelling click can't prevent a native dblclick on a reused node.
      // Both presses must target the same still-current account and layout.
      if(!tapCurrent(firstTap)||!tapCurrent(lastTap)||info.layouts.syncLatest()){
        event.preventDefault();event.stopImmediatePropagation();
      }
      firstTap=lastTap=null;
    },true);
    // Handles never pan the page, even when locked. Otherwise Chromium may
    // consume the next tap (for example Unlock) to cancel its pending fling.
    if(handle&&!nativePan)node.addEventListener('touchmove',event=>{
      if(event.cancelable&&event.touches.length===1)event.preventDefault();
    },{passive:false});
    return release;
  }
  return {bindDrag,cancel,cancelRemoved,guardEditors};
}
