import {clamp} from './layouts.js';

// Short taps keep the existing action. A deliberate hold lets a player see
// underneath a window (or briefly consult a hidden counter) without moving it.
export function holdView(ctx,buttons,flip) {
  const {shell,scope,ui,win,info,viewport}=ctx;
  const {host,shadow}=shell;
  const hint=ui.el('div','st-peek-note');
  hint.setAttribute('role','status');
  hint.hidden=true;shadow.append(hint);
  const blocked=new WeakSet();
  let press;
  function finish(cancel=false) {
    if(!press)return;
    const {node,timer,held}=press;
    press=null;win.clearTimeout(timer);
    if(cancel||held)blocked.add(node);
    if(held){
      host.removeAttribute('data-st-peek');
      hint.hidden=true;hint.textContent='';
      flip(false);
    }
  }
  const cancel=()=>finish(true);
  function preview(){
    const p=press;
    if(!p)return;
    const {node}=p;
    if(scope.closed||!node.isConnected||!node.getClientRects().length||
       p.account!==info.owner()||info.layouts.sync()||p!==press)return cancel();
    if(p.pointer!=null){
      try{node.setPointerCapture(p.pointer);}catch{return cancel();}
    }
    const bounds=viewport(win),b=node.getBoundingClientRect();
    p.held=true;
    const hidden=host.hasAttribute('data-st-hidden');
    host.dataset.stPeek=hidden?'read':'game';
    flip(true);
    hint.textContent=hidden?'松开收起':'松开恢复';
    hint.hidden=false;
    const w=hint.offsetWidth,h=hint.offsetHeight;
    hint.style.left=clamp(b.left+b.width/2-w/2,bounds.x+3,bounds.x+bounds.width-w-3)+'px';
    hint.style.top=(b.top-bounds.y>h+10?b.top-h-6:b.bottom+6)+'px';
  }
  function start(node,event) {
    if(press||scope.closed||info.layouts.sync())return;
    blocked.delete(node);
    press={node,account:info.owner(),pointer:event.pointerId,x:event.clientX,y:event.clientY,timer:win.setTimeout(preview,370)};
  }
  for(const node of buttons){
    scope.listen(node,'pointerdown',e=>{
      if(e.button===0&&e.isPrimary!==false)start(node,e);
    });
    scope.listen(node,'pointermove',e=>{
      if(press&&!press.held&&press.node===node&&press.pointer===e.pointerId&&
          Math.hypot(press.x-e.clientX,press.y-e.clientY)>8)cancel();
    });
    scope.listen(node,'pointerleave',e=>{
      if(press?.node===node&&press.pointer===e.pointerId&&!press.held)cancel();
    });
    scope.listen(node,'lostpointercapture',e=>{
      if(press?.node===node&&press.pointer===e.pointerId)cancel();
    });
    scope.listen(node,'contextmenu',e=>{if(press?.node===node&&press.held)e.preventDefault();});
    scope.listen(node,'keydown',e=>{
      // Enter activates a native button on every repeat. Space already has a
      // hold gesture, so a second activation must not latch it on release.
      if(e.key==='Enter'&&(press||e.repeat)){
        e.preventDefault();e.stopPropagation();return;
      }
      if(e.repeat||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
      if(e.key===' ')start(node,e);
      if(e.key==='Enter')blocked.delete(node);
    });
    scope.listen(node,'blur',()=>{if(press?.node===node&&press.pointer==null)cancel();});
    scope.listen(node,'click',e=>{
      if(e.isTrusted&&blocked.delete(node)){e.preventDefault();e.stopImmediatePropagation();}
    },true);
  }
  scope.listen(win,'pointerup',e=>{if(press?.pointer===e.pointerId)finish();},true);
  scope.listen(win,'pointercancel',e=>{if(press?.pointer===e.pointerId)cancel();},true);
  scope.listen(win,'keyup',e=>{if(press&&press.pointer==null&&e.key===' ')finish();},true);
  scope.listen(win,'keydown',e=>{
    if(press?.held&&e.key==='Tab')return cancel();
    if(!press||e.key!=='Escape'||e.isComposing)return;
    e.preventDefault();e.stopImmediatePropagation();cancel();
  },true);
  scope.listen(win,'blur',cancel);
  scope.listen(win,'resize',cancel);
  scope.listen(win.document,'visibilitychange',()=>{if(win.document.hidden)cancel();});
  scope.add(()=>{cancel();hint.remove();});
  return cancel;
}
