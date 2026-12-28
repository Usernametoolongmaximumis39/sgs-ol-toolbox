import {glanceBadge} from './glance.js';
import {metricSource} from './metrics.js';
import {viewFor} from './reading.js';
import {attr,hidden,text} from './controls.js';

const sources=new Map([
  ['window:assets','assets'],['window:deck','deck'],['window:ledger','ledger'],
  ['window:results','results'],['part:cards.slash','core']
]);
const titles={results:'今日胜率',assets:'元宝余额',ledger:'今日支出'};

// Show only figures that match the action. A filtered record list is not
// today's win rate, and the composition of the deck is not a draw pile count.
function read(ctx,key){
  if(key==='core'){
    const slash=metricSource(ctx).metric('core:slash');
    return {caption:'剩余出杀',value:slash.value,detail:slash.hint};
  }
  const view=viewFor(ctx,key);
  const item=glanceBadge(key,view);
  if(titles[key])item.caption=titles[key];
  if(item.value==='—'&&key==='results'&&view.status==='ok')item.value='暂无胜负';
  return item;
}

export function railReading(ctx,node,item,title,art){
  const key=sources.get(item.id);
  if(!key||item.disabled)return;
  const value=ctx.ui.el('b','rail-reading');
  value.hidden=true;
  node.prepend(value);
  let enabled=false,observer,suffix;
  function draw(){
    if(!enabled||ctx.scope.closed||!node.isConnected)return;
    const current=read(ctx,key);
    text(value,current.value);
    // Reserve room for signs, Chinese units and the active-state mark.
    const units=current.value.replace(/[^\x00-\x7f]/g,'00').length;
    const compact=units>7&&(key==='assets'||key==='ledger');
    text(title,compact?(key==='assets'?'余额':'支出'):current.caption);
    attr(value,'data-size',compact?'amount':units>6?'long':units>4?'medium':'short');
    value.toggleAttribute('data-warning',!!current.warning);
    value.toggleAttribute('data-muted',!/[0-9∞]/.test(current.value));
    const detail=current.caption+' '+current.value+' · '+current.detail;
    attr(node,'aria-description',detail);
    attr(node,'title',detail+' · '+suffix);
  }
  function sync(show,hint){
    suffix=hint;
    if(enabled!==show){
      enabled=show;
      node.toggleAttribute('data-reading',show);
      art.style.display=show?'none':'';
      hidden(value,!show);
      if(show&&key==='core'){
        const source=ctx.shell.shadow.querySelector('[data-slash]');
        if(source){
          observer=new ctx.win.MutationObserver(draw);
          observer.observe(source,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['aria-label']});
        }
      }
      if(!show){
        stop();
        text(title,item.name);
        text(value,'');
        node.removeAttribute('aria-description');
      }
    }
    if(enabled)draw();
    else attr(node,'title',suffix);
  }
  function stop(){observer?.disconnect();observer=undefined;}
  return {key,sync,draw,stop};
}
