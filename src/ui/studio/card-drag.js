import {validField,metricSource} from './metrics.js';
import {assetField,validAsset} from './asset-summary.js';

// Delegate to the plugin's stable grid. Cards can refresh the individual
// buttons on every observed card. A click, double click, right click, touch
// scroll or long press must continue to go through its existing handlers.
function source(event) {
  const path=event.composedPath();
  const balance=path.find(n=>n.dataset?.assetBalance);
  if(balance){
    const host=balance.getRootNode().host,grid=balance.closest('.sgs-ledger .assets');
    if(!grid?.closest('[data-panel-id="ledger:main"]')||!/^(?:core|floating-ledger)$/.test(host?.dataset?.sgsToolbox))return;
    const field=assetField({id:balance.dataset.assetBalance,name:balance.dataset.assetName});
    if(validAsset(field))return {field,node:balance,grid,host,asset:true};
    return;
  }
  const node=path.find(n=>n.matches?.('.sgs-card-cat-cell[data-card-category],.sgs-card-slash'));
  if(!node?.closest('[data-panel-id="cards:cards"]'))return;
  const host=node.getRootNode().host;
  if(!/^(?:core|floating-cards)$/.test(host?.dataset?.sgsToolbox))return;
  if(node.classList.contains('sgs-card-slash'))return {field:'core:slash',node,grid:node,host};
  const key=node.dataset.cardCategory;
  const group=key.split(':')[0];
  const name=node.getAttribute('aria-label')?.match(/^查看类别 (.+)$/)?.[1];
  const field=group+':'+name;
  const grid=node.closest('.sgs-card-composition');
  if(!grid||!name||!validField(field)||!['name','suit','number'].includes(group))return;
  return {field,node,grid,host};
}

export function cardDrag(ctx,{ghost,clear,hit,add}) {
  const {win,scope,info}=ctx;
  let press,suppress;
  function usable(item) {
    if(!item||scope.closed||!item.grid.isConnected||info.layouts.sync())return false;
    if(item.field==='core:slash')return true;
    if(item.asset)return item.node.isConnected&&item.node.hasAttribute('data-asset-balance')&&metricSource(ctx).metric(item.field).value!=='—';
    const group=item.field.split(':')[0];
    return metricSource(ctx).available(group).includes(item.field);
  }
  function remove(){
    const old=press;
    if(!old)return;
    press=null;
    for(const [type,fn] of tracking)win.removeEventListener(type,fn,true);
    win.document.removeEventListener('visibilitychange',cancel,true);
    if(!old.started)return;
    if(old.frame!=null)win.cancelAnimationFrame(old.frame);
    old.host.removeAttribute('data-st-drag-card');
    suppress=old;
    try{if(old.grid.hasPointerCapture?.(old.id))old.grid.releasePointerCapture(old.id);}catch{}
    clear();
  }
  function cancel(event){
    if(event?.type==='blur'&&event.target!==win)return;
    remove();
  }
  function escape(e){
    if(e.key!=='Escape'||!press?.started)return;
    e.preventDefault();
    e.stopPropagation();
    cancel();
  }
  const live=s=>s.account===info.owner()&&s.revision===info.layouts.status().revision&&s.grid.isConnected;
  function move(e){
    const s=press;
    if(!s||e.pointerId!==s.id)return;
    if(!(e.buttons&1)||!live(s)){cancel();return;}
    if(!s.started){
      // Leave the first eight pixels and a stationary long press to cards.
      if((!s.asset&&e.timeStamp-s.time>=430)||!s.node.isConnected){cancel();return;}
      if(Math.hypot(e.clientX-s.x,e.clientY-s.y)<=9)return;
      if(!usable(s)){cancel();return;}
      try{s.grid.setPointerCapture(s.id);}catch{cancel();return;}
      s.started=true;
      s.host.setAttribute('data-st-drag-card','');
    }
    s.last=e;
    if(s.frame!=null)return;
    s.frame=win.requestAnimationFrame(()=>{
      s.frame=null;
      if(s===press&&live(s))ghost(s.last,s.field);
    });
  }
  function up(e){
    const s=press;
    if(!s||s.id!==e.pointerId)return;
    remove();
    if(!s.started||!live(s)||!usable(s))return;
    const target=hit(e),r=s.host.getBoundingClientRect();
    if(target===null)return;
    // Dropping back on the panel cancels the drag without toggling a row.
    if(!target&&e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom)return;
    add([s.field],{x:e.clientX-27,y:e.clientY-22},target);
  }
  function lost(e){if(e.pointerId===press?.id)cancel();}
  const tracking=[['pointermove',move],['pointerup',up],['pointercancel',lost],['lostpointercapture',lost],['blur',cancel],['keydown',escape]];
  scope.listen(win,'pointerdown',e=>{
    cancel();
    suppress=null;
    if(e.button!==0||!e.isPrimary||e.pointerType!=='mouse'||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const item=source(e);
    if(!item||info.layouts.sync())return;
    if(item.asset){
      // WebKit can start selecting adjacent text before capture reaches
      // the grid. Limit this to the current balance, not the rest of the row.
      e.preventDefault();
      item.node.focus({preventScroll:true});
    }
    press={...item,id:e.pointerId,time:e.timeStamp,x:e.clientX,y:e.clientY,
      account:info.owner(),revision:info.layouts.status().revision};
    for(const [type,fn] of tracking)win.addEventListener(type,fn,true);
    win.document.addEventListener('visibilitychange',cancel,true);
  },true);
  scope.listen(win,'click',e=>{
    if(!suppress||!e.detail)return;
    const old=suppress;
    suppress=null;
    if(e.composedPath().includes(old.grid)){e.preventDefault();e.stopImmediatePropagation();}
  },true);
  scope.listen(win,'keydown',e=>{
    if(e.key!=='Enter'||!e.altKey||e.shiftKey||e.ctrlKey||e.metaKey||e.isComposing)return;
    const item=source(e);
    if(!usable(item))return;
    e.preventDefault();
    e.stopPropagation();
    if(!e.repeat)add([item.field],undefined,undefined,{keepFocus:true});
  },true);
  scope.add(info.subscribe((key,reason)=>{
    if(!press)return;
    if(['account','scene','layout','deal','leave'].includes(reason)||
      reason==='removed'&&(!press.grid.isConnected||key===(press.asset?'assets':'deck')))cancel();
  }));
  scope.add(cancel);
}
