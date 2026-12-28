import {catalog,lookup,forSelector} from './parts-catalog.js';
import {partPicker} from './parts-picker.js';
import {inPlace} from './pick-in-place.js';
import {label,text} from './controls.js';
import {isTactics} from './quick-views.js';

// A card query normally remembers the main panel's disclosure state. Showing
// this view is temporary. Run the plugin's unchanged read-only filter at its
// current value without asking the disclosure to save a new preference.
const disclosureJobs=new WeakMap();
function showDetails(win,node,view){
  const wasOpen=node.open,query=node.matches('.sgs-card-query-section');
  const set=value=>{
    if(node.open===value)return;
    if(query){
      // A browser can coalesce multiple toggle events within one task.
      // Never leave an older listener to consume the next manual click.
      if(!disclosureJobs.has(node)){
        const mute=e=>{
          if(e.target!==node)return;
          node.removeEventListener('toggle',mute,true);
          const expected=disclosureJobs.get(node);
          disclosureJobs.delete(node);
          if(node.open===expected)e.stopImmediatePropagation();
        };
        node.addEventListener('toggle',mute,true);
      }
      disclosureJobs.set(node,value);
    }
    node.open=value;
    if(query&&value)node.querySelector('.sgs-card-query select[aria-label="按牌名筛选"]')?.dispatchEvent(new win.Event('change'));
  };
  node.setAttribute('data-st-inline','');
  set(true);
  view.reset.push(()=>{node.removeAttribute('data-st-inline');set(wasOpen);});
}

// Keep the live plugin DOM, callbacks and validation. Only siblings outside
// the selected branches are hidden. No duplicated controller, account data,
// synthetic setting events, or independent copies of switch state.
export function createParts(ctx) {
  const {ui,scope,info,shell,win,floating}=ctx;
  const {el,button}=ui;
  const views=new Map(),listeners=new Set();
  const available=id=>catalog.some(x=>x.id===id&&floating.canOpen(id,x.category));
  const selected=id=>views.get(id)?.keys.slice()||[];
  const subscribe=fn=>{listeners.add(fn);return ()=>listeners.delete(fn);};
  const changed=()=>{for(const fn of [...listeners])fn();};
  const max=8;
  function clear(id,notify=true,restoring=true){
    const old=views.get(id);
    if(!old)return;
    views.delete(id);old.observer?.disconnect();
    old.bar.remove();old.waiting.remove();
    for(const node of old.hidden)node.removeAttribute('data-st-omit');
    for(const undo of old.reset)undo();
    old.frame.body.removeAttribute('data-st-parts');
    if(restoring)old.frame.fitPart?.(false);
    if(notify)changed();
  }
  function reveal(id,selector) {
    const active=views.get(id);
    if(!active)return;
    if(selector&&active.frame.body.querySelector(selector)?.closest('[data-st-omit]'))clear(id);
  }
  function availability(view){
    // Hidden by the plugin itself (e.g. between deals) is different from a
    // zero value. The window stays in place and keeps its real controls.
    const shown=node=>{
      for(let n=node;n&&n!==view.frame.body;n=n.parentElement)if(n.hidden)return false;
      return true;
    };
    const missing=[...view.sections].filter(([,nodes])=>!nodes.some(shown)).map(([part])=>part);
    view.waiting.hidden=!missing.length;
    if(!missing.length)return;
    const duringPlay=missing.every(p=>['cards.query','cards.slash'].includes(p.key));
    const pile=missing.length===1&&missing[0].key==='cards.pile';
    view.waiting.toggleAttribute('data-alone',missing.length===view.sections.size);
    text(view.waiting.firstChild,missing.map(p=>p.name).join('、'));
    text(view.waiting.lastChild,pile?'开局后显示，请在卡牌设置里开启牌堆顶底':duringPlay?'进入牌局后自动显示':'当前场景暂不可用，恢复后会自动显示');
  }
  function filter(view,items){
    const {frame,hidden,observer}=view,{body}=frame;
    const paths=new Map(),keep=new Set(),sections=new Map();
    for(const item of items){
      const original=body.querySelectorAll(item.selector);
      if(!original.length)return false;
      sections.set(item,[...original]);
      for(const node of original)keep.add(node);
      if(item.also)for(const node of body.querySelectorAll(item.also))keep.add(node);
    }
    observer.disconnect();
    for(const node of hidden)node.removeAttribute('data-st-omit');
    hidden.clear();
    for(const node of keep){
      let step=node;
      while(step!==body){
        const parent=step.parentElement;
        if(!parent)return false;
        if(!paths.has(parent))paths.set(parent,new Set());
        paths.get(parent).add(step);
        step=parent;
      }
    }
    for(const [parent,branches] of paths){
      if(keep.has(parent))continue;
      observer.observe(parent,{childList:true,attributes:true,attributeFilter:['hidden']});
      for(const child of parent.children){
        if(branches.has(child)||child.matches('style,link,script,dialog,[popover],[role=alert],.error,.sgs-help-tip'))continue;
        hidden.add(child);child.setAttribute('data-st-omit','');
      }
    }
    for(const node of keep)observer.observe(node,{attributes:true,attributeFilter:['hidden']});
    view.sections=sections;
    availability(view);
    return true;
  }
  function use(id,keys){
    const frame=floating.frame?.(id);
    if(!frame||!frame.host.isConnected||scope.closed||frame.owner!==info.owner()||!Array.isArray(keys)||keys.length>max)return false;
    if(!keys.length){clear(id);return true;}
    const items=[...new Set(keys)].map(key=>lookup.get(key));
    if(items.some(item=>item?.id!==id))return false;
    // Re-focusing an open view must not tear down its disclosure, filter,
    // scrolling element, or a field in the middle of an edit.
    const previousView=views.get(id);
    if(previousView?.frame===frame&&previousView.keys.length===items.length&&
      items.every(item=>previousView.keys.includes(item.key)))return true;
    // Changing the selection keeps the compact frame's real top edge.
    // A transient full-height restore here would bump it up the screen.
    clear(id,false,false);
    const bar=el('div','st-part-bar');
    const waiting=el('div','st-part-wait');
    waiting.setAttribute('role','status');waiting.hidden=true;
    waiting.append(el('strong'),el('span'));
    frame.body.after(waiting);
    const view={frame,keys:items.map(i=>i.key),bar,waiting,hidden:new Set(),reset:[]};
    const current=()=>views.get(id)===view&&!scope.closed&&frame.owner===info.owner();
    view.observer=new win.MutationObserver(mutations=>{
      if(!current())return;
      if(!mutations.some(m=>m.type==='childList')){availability(view);return;}
      if(!filter(view,items)){
        clear(id);
        shell.notify('内容已变化，已显示完整插件。');
      }
    });
    views.set(id,view);
    if(!filter(view,items)){clear(id);return false;}
    const body=frame.body;
    body.dataset.stParts=id;
    // Open only purely visual wrappers. Never toggle a remembered query,
    // a checkbox, an auto-action or an operation that spends resources.
    const settings=body.querySelector('details.sgs-card-settings:not([data-st-omit])');
    if(settings&&!settings.open){
      settings.open=true;view.reset.push(()=>{if(settings.isConnected)settings.open=false;});
    }
    for(const section of body.querySelectorAll('details.sgs-card-query-section,details.sgs-social-phrases,details.alert-settings,details.pa-support')){
      if(!section.closest('[data-st-omit]'))showDetails(win,section,view);
    }
    const grid=body.querySelector('.effects-detail-grid');
    if(grid?.hidden&&!grid.closest('[data-st-omit]')){
      const toggle=body.querySelector('[data-effects-details][aria-expanded="false"]');
      if(toggle){
        toggle.click();
        view.reset.push(()=>{if(toggle.isConnected&&!grid.hidden)toggle.click();});
      }
    }
    const name=items.length===1?items[0].name:isTactics(view.keys)?'出杀与牌堆':items[0].plugin+' · '+items.length+' 项';
    const move=frame.host.shadowRoot.querySelector('.st-float-title');
    const title=move.querySelector('span'),previous=title.textContent;
    title.classList.add('st-part-label');
    title.replaceChildren(el('strong','',name));
    const original=move.title;
    label(move,name+' · '+original);
    view.reset.push(()=>{
      title.classList.remove('st-part-label');title.textContent=previous;
      label(move,original);
    });
    const all=button('全部',()=>{
      if(!current())return;
      clear(id);if(!frame.fitPart)frame.fit?.();
      frame.host.shadowRoot.querySelector('.st-float-title')?.focus({preventScroll:true});
    });
    label(all,'显示完整插件');
    bar.append(all);
    move.after(bar);
    body.parentElement.scrollTop=0;
    if(frame.fitPart)frame.fitPart(true);
    else frame.fit?.();
    changed();return true;
  }
  function open(key,point) {
    return openMany([key],point);
  }
  function openMany(requested,point){
    const part=lookup.get(requested[0]);
    if(!part||scope.closed||info.layouts.sync())return false;
    const {id,category}=part;
    if(requested.some(k=>lookup.get(k)?.id!==id))return false;
    if(!floating.canOpen(id,category)){shell.notify('此功能暂不可用，请检查当前玩法和插件。');return false;}
    const keys=[...new Set([...selected(id),...requested])],owner=info.owner();
    if(keys.length>max){shell.notify('一个插件浮窗最多选 8 项，可以先移除一项。');return false;}
    // A dragged component may fit where its full plugin cannot. Place and
    // persist exactly once, after the final controls have been measured.
    floating.open(id,category,undefined,{preservePage:true});
    if(owner!==info.owner()||!floating.has(id,category))return false;
    if(!use(id,keys)){
      shell.notify('当前版本未提供这一项，已显示完整插件。');return false;
    }
    if(point)floating.frame?.(id)?.positionAt?.(point);
    return true;
  }
  function remove(key){
    const {id}=lookup.get(key);
    const remaining=selected(id).filter(x=>x!==key);
    if(remaining.length)use(id,remaining);
    else {clear(id);const frame=floating.frame?.(id);if(!frame?.fitPart)frame?.fit?.();}
  }
  function attach(node,key,drop=open,caption){
    if(drop===open)node.dataset.shortcutDrag='part:'+key;
    let moved=false,ghost;
    const clear=()=>{ghost?.remove();ghost=null;};
    const stop=ctx.bindDrag({node,win,plugin:lookup.get(key)?.id,onStart:()=>{
      moved=false;
      if(!node.isConnected||info.layouts.sync())return;
      return {account:info.owner(),rev:info.layouts.status().revision};
    },onMove(s,e){
      if(Math.hypot(e.clientX-s.x,e.clientY-s.y)<6)return;
      moved=true;
      if(!ghost){
        ghost=el('div','st-ghost',caption||lookup.get(key).name);
        ghost.setAttribute('aria-hidden','true');shell.shadow.append(ghost);
      }
      ghost.style.left=e.clientX-30+'px';ghost.style.top=e.clientY-14+'px';
    },onEnd(s,e,commit){
      clear();
      if(Math.hypot(e.clientX-s.x,e.clientY-s.y)<6)return;
      moved=true;
      if(!commit||s.account!==info.owner()||s.rev!==info.layouts.status().revision)return;
      const box=shell.host.getBoundingClientRect();
      if(e.clientX>=box.left&&e.clientX<=box.right&&e.clientY>=box.top&&e.clientY<=box.bottom)return;
      drop(key,{x:e.clientX,y:e.clientY});
    }});
    node.addEventListener('click',e=>{
      if(moved&&e.detail){e.stopImmediatePropagation();e.preventDefault();}
      moved=false;
    },true);
    return ()=>{stop();clear();};
  }
  scope.add(()=>{listeners.clear();for(const id of [...views.keys()])clear(id,false);});
  const pick=inPlace(ctx,{openMany,attach,max});
  return {available,forSelector,selected,subscribe,open,openMany,use,remove,clear,reveal,attach,pick,
    picker:(root,page)=>partPicker(ctx,root,page)};
}
