import {catalog,groups} from './parts-catalog.js';
import {windowPlugin} from './layouts.js';
import {label,pressed,text} from './controls.js';

// A picker lives beside the existing render. Never clone plugin controls or
// dispatch events to them. Native form values, validators and game actions
// stay in the inert subtree until the player exits the picker.
export function inPlace(ctx,{openMany,attach,max}){
  const {shell,info,ui,win,scope,desk,floating}=ctx,{shadow,host}=shell;
  const {el,icon,button,glyph}=ui;
  let session;
  function target(id){
    if(!groups[id]||floating.has(id))return;
    const content=shadow.querySelector('.shell > .content');
    const row=content?.querySelector('.st-picker');
    const current=content?.querySelector('.plugin-switcher [aria-current="true"]');
    if(current?.dataset.pluginToggle!==id||!row)return;
    const group=[...content.children].find(node=>node.dataset.pluginGroup===id);
    const body=group?.querySelector(':scope > .plugin-body:not([hidden])');
    if(!body||body.inert||body.querySelector('.st-dock-stub'))return;
    const candidates=catalog.filter(item=>item.id===id&&body.querySelector(item.selector));
    if(candidates.length)return {row,body,group,candidates,content};
  }
  function end(focus=false){
    const old=session;
    session=undefined;
    old?.stop(focus);
  }
  function begin(id){
    if(scope.closed||info.layouts.sync())return false;
    end();
    const source=target(id);
    if(!source)return false;
    const {row,body,group,candidates,content}=source;
    const owner=info.owner(),revision=info.layouts.status().revision;
    const valid=()=>!scope.closed&&owner===info.owner()&&revision===info.layouts.status().revision&&
      !host.hasAttribute('data-quick')&&!host.hasAttribute('data-collapsed')&&
      row.isConnected&&body.isConnected&&!body.hidden&&!group.classList.contains('st-background')&&!floating.has(id);
    desk.close(false);
    if(!valid())return false;
    const scrollTop=content.scrollTop;
    const returnTo=row.querySelector('[data-choose-parts]');
    const settings=id==='cards'&&body.querySelector('details.sgs-card-settings:not([open])');
    const menu=content.querySelector('.plugin-switcher');
    const expanded=menu&&!menu.hidden;
    const tools=el('div','st-pick-tools'),layer=el('div','st-pick-layer');
    const count=el('span'),action=button('',()=>commit(),'st-pick-apply');
    const back=icon('返回组件列表','back',()=>{
      end();
      desk.open('widgets',{tab:'parts',plugin:id});
    });
    const exit=icon('取消挑选','close',()=>end(true));
    const status=el('span','st-pick-status');
    status.setAttribute('role','status');
    status.setAttribute('aria-live','polite');
    tools.setAttribute('role','group');
    tools.setAttribute('aria-label','挑选'+groups[id][1]+'组件');
    tools.append(back,status,action,exit);
    action.append(glyph('pop'),count);
    layer.setAttribute('role','group');
    layer.setAttribute('aria-label','点选或拖出组件');
    const picks=new Set(),entries=[],stops=[];
    const state={stop,id};
    session=state;
    const active=()=>session===state&&valid()&&!info.layouts.sync();
    body.inert=true;
    if(settings)settings.open=true;
    if(expanded)menu.hidden=true;
    row.classList.add('st-picking');
    group.classList.add('st-pick-source');
    row.append(tools);group.append(layer);

    function update(){
      for(const {item,node} of entries)pressed(node,picks.has(item.key));
      text(status,picks.size?'已选 '+picks.size+' 项':'点选或拖出');
      text(count,'浮出');
      action.disabled=!picks.size;
      label(action,picks.size?'浮出所选的 '+picks.size+' 项':'请先点选组件');
    }
    function toggle(key){
      if(!active())return;
      if(picks.has(key))picks.delete(key);
      else if(picks.size>=max){shell.notify('同一插件最多同时选择 '+max+' 项');return;}
      else picks.add(key);
      update();
    }
    function commit(key,point){
      if(!active())return;
      const keys=[...picks];
      if(key&&!picks.has(key))keys.push(key);
      if(!keys.length)return;
      if(keys.length>max){shell.notify('同一插件最多同时选择 '+max+' 项');return;}
      end();
      openMany(keys,point);
    }
    // Select the individual controls where a group and its children would
    // otherwise occupy exactly the same space. The list retains both.
    for(const item of candidates){
      if(['cards.reveal','effects.others'].includes(item.key))continue;
      const node=button('',()=>{
        // WebKit leaves focus on the document after clicking a button. Keep
        // Esc and the next arrow key within this temporary picker as well.
        node.focus({preventScroll:true});
        toggle(item.key);
      },'st-pick-hit');
      node.dataset.pickPart=item.key;
      label(node,'挑选'+item.name);
      const tag=el('span');
      tag.append(glyph('pop'),glyph('check'));
      node.append(tag);
      layer.append(node);
      entries.push({item,node});
      stops.push(attach(node,item.key,commit));
    }
    function stop(focus){
      if(task!==undefined)win.cancelAnimationFrame(task);
      mutations.disconnect();sizes?.disconnect();
      shadow.removeEventListener('keydown',keyEvent,true);
      for(const stop of stops)stop();
      tools.remove();layer.remove();
      group.classList.remove('st-pick-source');
      row.classList.remove('st-picking');
      body.inert=false;
      if(settings)settings.open=false;
      if(expanded&&menu.isConnected)menu.hidden=false;
      if(content.isConnected&&body.isConnected)content.scrollTop=scrollTop;
      if(focus&&returnTo?.isConnected)returnTo.focus({preventScroll:true});
    }
    let task;
    function schedule(){
      if(task===undefined)task=win.requestAnimationFrame(sync);
    }
    function sync(){
      task=undefined;
      if(session!==state)return;
      if(!valid()){end();return;}
      const origin=layer.getBoundingClientRect();
      const layout=entries.map(({item})=>{
        const rects=[...body.querySelectorAll(item.selector)].map(node=>node.getBoundingClientRect())
          .filter(r=>r.height&&r.width);
        if(!rects.length)return;
        const left=Math.min(...rects.map(r=>r.left)),top=Math.min(...rects.map(r=>r.top));
        const right=Math.max(...rects.map(r=>r.right)),bottom=Math.max(...rects.map(r=>r.bottom));
        const bleed=right-left>origin.width-10?4:0;
        return [left-origin.left-bleed,top-origin.top,right-left+bleed*2,bottom-top];
      });
      let removed=false;
      for(const [i,{node,item}] of entries.entries()){
        const rect=layout[i];
        node.hidden=!rect;
        if(!rect){removed=picks.delete(item.key)||removed;continue;}
        const [x,y,width,height]=rect;
        Object.assign(node.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
        node.toggleAttribute('data-tight',height<42||width<100);
      }
      if(removed)update();
      if(!layout.some(Boolean)){
        end();desk.open('widgets',{tab:'parts',plugin:id});
        shell.notify('这里暂时没有可挑选的内容，可以从列表中选择。');
      }
    }
    function keyEvent(e){
      if(e.isComposing||e.defaultPrevented)return;
      if(e.key==='Escape'){
        e.preventDefault();e.stopPropagation();end(true);return;
      }
      if(!layer.contains(e.target)&&!tools.contains(e.target))return;
      if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){
        e.preventDefault();e.stopPropagation();commit();return;
      }
      const dir=['ArrowDown','ArrowRight'].includes(e.key)?1:['ArrowUp','ArrowLeft'].includes(e.key)?-1:0;
      if(!dir)return;
      const visible=entries.map(o=>o.node).filter(n=>!n.hidden);
      if(!visible.length)return;
      e.preventDefault();e.stopPropagation();
      const at=visible.indexOf(e.target);
      visible[at<0?(dir>0?0:visible.length-1):(at+dir+visible.length)%visible.length].focus();
    }
    const mutations=new win.MutationObserver(()=>{
      if(!valid())end();else schedule();
    });
    mutations.observe(host,{attributes:true,attributeFilter:['data-collapsed','data-quick']});
    mutations.observe(content,{childList:true});
    mutations.observe(group,{attributes:true,attributeFilter:['class']});
    mutations.observe(body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden']});
    const sizes=win.ResizeObserver?new win.ResizeObserver(schedule):undefined;
    sizes?.observe(body);
    shadow.addEventListener('keydown',keyEvent,true);
    update();
    sync();
    if(session===state){
      exit.focus({preventScroll:true});
      const visible=entries.filter(({node})=>!node.hidden).map(({node})=>node);
      const area=content.getBoundingClientRect();
      const top=Math.max(area.top,row.getBoundingClientRect().bottom);
      if(!visible.some(node=>{
        const bounds=node.getBoundingClientRect();
        return bounds.bottom>top+15&&bounds.top<area.bottom-15;
      }))visible[0]?.scrollIntoView({block:'center',behavior:'instant'});
    }
    return true;
  }
  scope.listen(shadow,'click',e=>{
    const trigger=e.target.closest?.('[data-choose-parts]');
    if(!trigger||!e.altKey)return;
    const current=shadow.querySelector('.plugin-switcher [aria-current="true"]');
    if(begin(current?.dataset.pluginToggle)){e.preventDefault();e.stopImmediatePropagation();}
  },true);
  scope.add(info.subscribe((key,reason)=>{
    if(['account','scene','layout'].includes(reason)||reason==='removed'&&session?.id===windowPlugin(key))end();
  }));
  scope.add(floating.subscribe(()=>{if(session)end();}));
  scope.add(()=>end());
  return {begin,available:id=>!!target(id)};
}
