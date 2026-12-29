import {PLANS,diagram,planFor,planIds,planKey,readPlan} from './plan-model.js';
import {trackUsage} from './plan-usage.js';
import {planMenu} from './plan-menu.js';
import {planPoll} from './plan-vote.js';
import {visorStrip} from './plan-visor.js';
import {openedStrip} from './plan-opened.js';
import {observeSize} from './placement.js';
import {attr,label,pressed,text} from './controls.js';
import styles from './ui-plans.css';
import layoutStyles from './plan-layouts.css';

// Commands that move into the [...] popover. 'all' takes the status with it.
const tucked={visor:'all',rail:'footer',port:'all',dual:'footer'};

// Every layout arranges the one real shell. This controller owns only the
// host attributes, two small helper rows, and the scroll offsets that a
// change of columns or a folded viewport would otherwise lose.
export function initPlans(ctx){
  const {shell,ui,scope,win,settings,desk}=ctx,{host,shadow}=shell;
  const panel=shadow.querySelector('.shell'),content=shadow.querySelector('.content');
  const page=shadow.querySelector('.qd-page'),bar=shadow.querySelector('.qd-bar');
  const views=[content,page],coarse=win.matchMedia?.('(pointer:coarse)');
  const style=ui.el('style','',styles+layoutStyles);
  shadow.append(style);
  const active=()=>host.dataset.uiPlan;
  const usage=ctx.postFeedback && trackUsage(ctx,active);
  // Docked to the edge there is a full column to fill, so nothing folds.
  const folded=()=>host.hasAttribute('data-plan-fold')&&!host.hasAttribute('data-edge-fixed');
  const notify=()=>{for(const fn of [...ctx.planChanged])fn();};
  function fit(){
    if(scope.closed)return;
    shell.fitHUD?.(true);shell.syncGameViewport?.();
  }
  let parked;
  function rearrange(change){
    const points=parked||views.map(node=>node.scrollTop);
    change();notify();fit();
    parked=folded()?points:undefined;
    if(!parked)views.forEach((node,i)=>{if(node.scrollTop!==points[i])node.scrollTop=points[i];});
  }
  function apply(id,fold=id==='visor'){
    usage?.flush();
    rearrange(()=>{
      host.dataset.uiPlan=id;
      host.toggleAttribute('data-plan-fold',id==='visor'&&fold);
    });
  }
  function setFold(value){
    if(active()!=='visor'||host.hasAttribute('data-plan-fold')===value)return;
    rearrange(()=>host.toggleAttribute('data-plan-fold',value));
  }
  const unfold=()=>setFold(false);
  function select(id,options={}){
    if(scope.closed||!planIds.includes(id))return false;
    if(id===active())return true;
    try{settings.set(planKey,id);}
    catch{shell.notify('座舱形态未保存，请检查本机存储。');return false;}
    apply(id,options.fold);
    return true;
  }
  const plans=ctx.plans={active,folded,unfold,select,
    tuck:()=>tucked[active()],
    pinned:()=>active()==='dual'&&host.dataset.planSize!=='narrow'&&!coarse?.matches&&!host.hasAttribute('data-mobile')
  };

  const visor=visorStrip(ctx,plans),opened=openedStrip(ctx,plans);
  bar.before(visor.node);
  shadow.querySelector('.footer').before(opened.node);
  const fold=ui.icon('展开面板','chevron',()=>setFold(!folded()));
  fold.classList.add('plan-fold');fold.dataset.planToggle='';
  bar.append(fold);
  function reflect(){
    const on=folded();
    fold.hidden=active()!=='visor'||host.hasAttribute('data-edge-fixed');
    label(fold,on?'展开面板':'收起面板，只留数据');
    attr(fold,'aria-expanded',!on);
  }
  ctx.planChanged.add(reflect);
  ctx.planChanged.add(visor.sync);
  ctx.planChanged.add(opened.sync);
  // Icon-only navigation still needs a name under the pointer.
  for(const node of shadow.querySelectorAll('.nav button'))
    if(!node.title)node.title=node.querySelector('span:not(.nav-alert)')?.textContent.trim()||'';

  // Open the viewport before a page or a feature tries to focus inside it.
  desk.beforeOpen=unfold;
  const restore=[];
  for(const name of ['showPlugin','findPlugin']){
    const original=shell[name];
    if(typeof original!=='function')continue;
    const wrapped=(...args)=>{unfold();return original.apply(shell,args);};
    try{shell[name]=wrapped;}catch{continue;}
    restore.push(()=>{if(shell[name]===wrapped)shell[name]=original;});
  }
  scope.listen(bar,'click',e=>{
    const key=e.target.closest?.('[data-quick-entry]')?.dataset.quickEntry;
    if(!key)return;
    // A page that is already current would close on this click. Behind the
    // folded visor it should appear, and the port keeps its home open.
    if(key===host.dataset.quick&&(folded()||active()==='port'&&key==='home')){
      e.preventDefault();e.stopPropagation();
      if(folded())unfold();
      else page.scrollTop=0;
    }else unfold();
  },true);
  scope.listen(shadow.querySelector('.brand'),'click',e=>{
    if(e.target.closest?.('[data-update-hint],[data-feedback],[data-sync-settings]'))unfold();
  },true);

  function measure(){
    if(host.hasAttribute('data-collapsed')||!panel.offsetWidth)return;
    const width=panel.offsetWidth,size=width<270?'narrow':width<380?'medium':'wide';
    if(host.dataset.planSize===size)return;
    host.dataset.planSize=size;notify();
  }
  host.dataset.planSize='medium';
  apply(readPlan(settings));
  measure();
  const resize=observeSize(win,panel,measure);
  if(coarse?.addEventListener)scope.listen(coarse,'change',notify);
  const state=new win.MutationObserver(notify);
  state.observe(host,{attributes:true,attributeFilter:['data-edge-fixed']});
  scope.listen(win,'storage',e=>{
    if(e.storageArea!==settings.storage||(e.key!==null&&e.key!==settings.prefix+planKey))return;
    const id=readPlan(settings);
    if(id!==active())apply(id);
  });
  const stopMenu=planMenu(ctx,plans);
  scope.add(()=>{
    stopMenu();resize?.disconnect();state.disconnect();
    for(const listener of [reflect,visor.sync,opened.sync])ctx.planChanged.delete(listener);
    for(const undo of restore)undo();
    delete desk.beforeOpen;
    fold.remove();style.remove();
    host.dataset.uiPlan='core';
    for(const name of ['data-plan-size','data-plan-fold'])host.removeAttribute(name);
  });

  return (container,live,cleanups)=>{
    const {el,button}=ui;
    const group=el('section','plan-picker'),head=el('div','plan-heading');
    head.append(el('strong','','座舱形态'));
    const grid=el('div','plan-grid'),note=el('div','plan-note');
    grid.setAttribute('role','group');grid.setAttribute('aria-label','座舱形态');
    note.setAttribute('aria-live','polite');
    const nodes=PLANS.map(({id,label:name,note:about,art})=>{
      const option=button('',()=>{
        // Keep these settings in view. Only the title menu and a new page
        // start the visor folded.
        if(!live()||!option.isConnected||!plans.select(id,{fold:false}))return;
        const view=group.closest('.content');
        if(!view)return;
        const area=view.getBoundingClientRect(),box=option.getBoundingClientRect();
        if(box.bottom>area.bottom)view.scrollTop+=Math.ceil(box.bottom-area.bottom)+4;
        else if(box.top<area.top)view.scrollTop-=Math.ceil(area.top-box.top)+4;
      },'plan-option');
      option.dataset.planChoice=id;
      option.title=name+' · '+about;
      option.append(diagram(win.document,art),el('span','',name));
      grid.append(option);return option;
    });
    grid.onkeydown=e=>{
      if(e.altKey||e.metaKey||e.ctrlKey||e.isComposing)return;
      const index=nodes.indexOf(e.target.closest('button'));
      const next=({ArrowRight:index+1,ArrowLeft:index-1,Home:0,End:nodes.length-1})[e.key];
      if(index<0||!Number.isInteger(next))return;
      e.preventDefault();e.stopPropagation();
      nodes[(next+nodes.length)%nodes.length].focus();
    };
    const poll=usage && planPoll(ctx,plans,usage,live);
    function paint(){
      const id=active();
      for(const node of nodes)pressed(node,node.dataset.planChoice===id);
      text(note,planFor(id).note);
      poll?.paint();
    }
    group.append(head,grid,note);
    if(poll)group.append(poll.root);
    container.append(group);
    ctx.planChanged.add(paint);
    const stopUsage=poll && usage.subscribe(poll.paint);
    cleanups.push(()=>{ctx.planChanged.delete(paint);stopUsage?.();});
    paint();
  };
}
