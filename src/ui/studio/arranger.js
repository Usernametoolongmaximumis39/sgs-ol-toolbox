import {align,draftHistory,obstruction,organize,project} from './arrange-layout.js';
import {relative,locate} from './window.js';
import {applyPositions,visibleItems} from './arrange-items.js';
import {arrows,pressed,label,text} from './controls.js';
import {observeSize} from './placement.js';
import styles from './arranger.css';

const kindName={widget:'信息窗',bar:'自选栏',float:'插件',rail:'常用条'};
const noScroll={preventScroll:true};
export function arrangeDesktop(ctx,trigger,first,add,released){
  const {win,info,ui,scope,shell,viewport,floating,bindDrag}=ctx;
  const {layouts}=info;
  const {button,icon,glyph,action,el,toggle}=ui;
  if(scope.closed||layouts.sync())return;
  const state=layouts.status();
  let area=viewport(win),original=visibleItems(ctx),folding=false;
  const history=draftHistory(original);
  function toolbox(){
    const box=shell.host.getBoundingClientRect();
    if(!folding)return box;
    const anchored=shell.host.style.left;
    return new win.DOMRect(anchored&&anchored!=='auto'?box.x:box.right-156,box.y,156,42);
  }
  let hud=toolbox();
  const layer=el('dialog','st-arranger');
  layer.setAttribute('aria-labelledby','st-arrange-title');
  layer.setAttribute('aria-describedby','st-arrange-guide');
  const css=el('style','',styles);
  const header=el('header'),heading=el('div');
  const title=el('strong','','整理桌面');
  title.id='st-arrange-title';
  const scene=el('span','',state.name);
  heading.append(glyph('layout'),title,scene);
  const undo=icon('撤销移动','reset',()=>walk(false)),redo=icon('重做移动','redo',()=>walk(true));
  const close=icon('关闭整理桌面','close',()=>finish());
  header.append(heading,undo,redo,close);
  const main=el('div','st-arr-main'),stage=el('div','st-arr-stage'),surface=el('div','st-arr-surface');
  const board=el('div','st-arr-board'),dock=el('div','st-arr-hud');
  board.setAttribute('role','group');board.setAttribute('aria-label','窗口位置预览');
  dock.setAttribute('aria-hidden','true');
  dock.append(glyph('package'),el('span','','工具箱'));
  const guide=el('div','st-arr-guide');
  guide.id='st-arrange-guide';
  const guides=el('span','','拖动排布 · 方向键微调');
  const dimensions=el('span');
  guide.append(guides,dimensions);
  const fold=toggle('应用后收起工具箱',false,checked=>{
    if(!valid()||moving)return false;
    folding=checked;
    hud=toolbox();
    fit();
  });
  fold.dataset.arrangeFold='';
  // Docked HUDs have their own restore coordinates and the fixed microclient
  // sidebar controls a real game viewport. Neither can be guessed here.
  if(original.length&&!shell.host.matches('[data-collapsed],[data-edge-fixed],[data-edge-docked]'))guide.prepend(fold);
  board.append(dock);surface.append(board);stage.append(surface,guide);
  const sidebar=el('div','st-arr-side'),list=el('div','st-arr-list');
  const listName=el('div','st-arr-count');
  listName.append(el('strong','','已显示'),el('span','',String(original.length)));
  sidebar.append(listName,list);
  const footer=el('footer'),note=el('div','st-arr-note');
  note.setAttribute('role','status');
  const smart=action('自动排布','layout',()=>update(organize(area,hud,history.items)));
  smart.dataset.arrangeSmart='';
  label(smart,'自动排布 · 尽量避开中央和工具箱');
  const cancel=button('取消',()=>finish());
  const apply=button('应用位置',submit,'st-arr-apply');
  apply.dataset.arrangeApply='';
  footer.append(smart,note,cancel,apply);
  main.append(stage,sidebar);layer.append(header,main,footer);
  const choose=original.some(i=>i.id===first)?first:original.find(i=>!i.locked)?.id||original[0]?.id;
  let active=choose,scale=1,ended=false,applying=false,moving;
  const entries=new Map(),stops=[];
  const valid=()=>!ended&&!scope.closed&&state.account===info.owner()&&
    state.revision===layouts.status().revision&&trigger.isConnected&&!layouts.sync();
  function finish(message){
    if(ended)return;
    ended=true;
    for(const stop of stops.splice(0))stop();
    if(layer.open)layer.close();
    layer.remove();css.remove();
    entries.clear();released?.();
    if(trigger.isConnected&&!scope.closed)trigger.focus(noScroll);
    if(message&&!scope.closed)shell.notify(message);
  }
  function submit(){
    if(!valid()||!history.changes.length||moving)return;
    applying=true;
    const changes=history.changes;
    const result=applyPositions(ctx,area,changes,original);
    if(result.stale)return finish('窗口或布局已变化，请按最新位置重新整理。');
    if(result.missed.length)return finish('已调整 '+result.total+' 项。'+result.missed.length+' 个插件浮窗未能保存，已保留原设置。');
    if(result.temporary)return finish('已应用调整，当前布局只在本页生效。');
    finish('已调整 '+result.total+' 个窗口。');
    if(folding&&!scope.closed)shell.shadow.querySelector('[data-collapse]')?.click();
  }
  function walk(redo){
    if(moving||!valid())return;
    if(redo)history.redo();else history.undo();
    draw();
  }
  function update(next){
    if(!valid()||moving)return;
    history.update(next);draw();
  }
  function select(id,scroll=false){
    if(moving)return;
    active=id;
    for(const [key,{node,row,entry}] of entries){
      pressed(node,key===id);
      pressed(row,key===id);
      entry.toggleAttribute('data-selected',key===id);
      if(key===id&&scroll)entry.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  }
  function toggleLock(id){
    if(moving||!valid())return;
    select(id,true);
    if(history.toggleLock(id))draw();
  }
  function position(node,item){
    const x=(item.x-area.x)*scale,y=(item.y-area.y)*scale;
    const w=item.width*scale,h=item.height*scale;
    Object.assign(node.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
    node.toggleAttribute('data-tiny',w<49||h<19);
    node.toggleAttribute('data-narrow',w<88||h<34);
  }
  function draw(items=history.items){
    if(ended)return;
    const collisions=obstruction(items,hud);
    for(const item of items){
      const {node,row,lock,detail}=entries.get(item.id);
      position(node,item);
      row.toggleAttribute('data-overlap',collisions.has(item.id));
      if(row.hasAttribute('data-locked')!==item.locked||!detail.textContent){
        const {locked,name}=item;
        row.toggleAttribute('data-locked',locked);
        node.toggleAttribute('data-locked',locked);
        node.firstElementChild.replaceWith(glyph(locked?'lock':item.icon));
        // Keep the state and the overlap warning visible together in the
        // compact list. The full type and action remain in the row hint.
        text(detail,locked?'已锁定':item.edge?'已收边':kindName[item.kind]);
        const hint=locked?'解锁位置':'锁定位置';
        if(lock){
          lock.replaceChildren(glyph(locked?'lock':'unlock'));
          pressed(lock,locked);
          lock.title=hint+(item.grouped?' · 全部页签':'')+' · L';
        }
        label(node,name+(locked?' · 位置已锁定':' · 拖动或用方向键调整'));
        if(lock)node.title+=' · L '+hint;
        row.title=kindName[item.kind]+' · '+node.title;
      }
      const pos='横向 '+Math.round(item.x-area.x)+'，纵向 '+Math.round(item.y-area.y);
      node.setAttribute('aria-description',pos);
      row.setAttribute('aria-description',pos+(collisions.has(item.id)?'，与其他窗口重叠':''));
    }
    if(moving)return;
    const size=history.changes.length,over=collisions.size;
    apply.disabled=!size;
    text(apply,items.some((item,i)=>item.locked!==original[i].locked)?'应用调整':'应用位置');
    undo.disabled=!history.canUndo;redo.disabled=!history.canRedo;
    label(undo,history.undoLock?'撤销锁定调整':'撤销移动');
    label(redo,history.redoLock?'重做锁定调整':'重做移动');
    smart.disabled=!items.some(i=>!i.locked);
    text(note,over?over+' 个窗口有重叠':size?'已调整 '+size+' 项':'预览中');
    note.toggleAttribute('data-overlap',!!over);
  }
  function fit(){
    if(ended)return;
    scale=Math.max(.001,Math.min((surface.clientWidth-4)/area.width,(surface.clientHeight-4)/area.height));
    board.style.width=(area.width*scale)+'px';
    board.style.height=(area.height*scale)+'px';
    position(dock,hud);draw();
  }
  function move(items,id,x,y,snap){
    const original=items.find(item=>item.id===id);
    const next=align(original,{x,y},area,hud,items,snap);
    return items.map(item=>item===original?{...item,...next}:item);
  }
  function keys(e,id){
    if(e.isComposing||e.defaultPrevented||moving)return;
    if(e.key.toLowerCase()==='l'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&entries.get(id)?.lock){
      e.preventDefault();
      if(!e.repeat)toggleLock(id);
      return;
    }
    const dir=arrows(e,8);
    if(!dir)return;
    const item=history.items.find(item=>item.id===id);
    select(id);
    if(item.locked)return;
    const dx=item.edge&&dir[0]?dir[0]*area.width:dir[0];
    update(move(history.items,id,item.x+dx,item.y+dir[1],0));
  }
  function addItem(item,index){
    const {id,name,kind}=item;
    const node=button('',()=>select(id,true),'st-arr-tile');
    node.dataset.arrangeItem=id;
    node.dataset.kind=kind;
    node.append(glyph(item.icon),el('span','',name),el('b','',String(index+1)));
    node.onfocus=()=>select(id,true);
    node.onkeydown=e=>keys(e,id);
    const row=button('',()=>select(id),'st-arr-row'),labelText=el('span');
    const entry=el('div','st-arr-entry'),detail=el('small');
    entry.dataset.kind=kind;
    labelText.append(el('strong','',name),detail);
    row.dataset.arrangeRow=id;row.dataset.kind=kind;
    row.append(el('b','',String(index+1)),labelText);
    row.onkeydown=e=>keys(e,id);
    row.onfocus=()=>select(id);
    entry.append(row);
    let lock;
    if(item.lockable){
      lock=icon('锁定「'+name+'」'+(item.grouped?'全部页签':'')+'位置','unlock',()=>toggleLock(id));
      lock.dataset.arrangeLock=id;
      lock.onfocus=()=>select(id);
      lock.onkeydown=e=>{
        if(e.repeat&&e.key==='Enter')e.preventDefault();
        else keys(e,id);
      };
      for(const target of [row,node,lock])target.setAttribute('aria-keyshortcuts','L');
      entry.append(lock);
    }
    entries.set(id,{node,row,entry,detail,lock});
    list.append(entry);board.append(node);
    const next=(s,e)=>{
      const threshold=e.altKey?0:Math.min(40,5/s.scale);
      if(!s.source)return move(s.items,id,s.item.x+(e.clientX-s.x)/s.scale,s.item.y+(e.clientY-s.y)/s.scale,threshold);
      const r=board.getBoundingClientRect();
      if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)return s.items;
      return move(s.items,id,area.x+(e.clientX-r.left)/s.scale-s.item.width/2,
        area.y+(e.clientY-r.top)/s.scale-Math.min(s.item.height/2,18),threshold);
    };
    for(const source of [node,row])stops.push(bindDrag({node:source,onStart(){
      if(!valid())return;
      select(id,source===node);
      const current=history.items.find(i=>i.id===id);
      if(current.locked)return;
      moving=id;node.toggleAttribute('data-moving',true);
      return {items:history.items,item:current,scale,area,source:source===row};
    },onMove(s,e){if(area===s.area)draw(next(s,e));},onEnd(s,e,commit){
      moving=null;node.removeAttribute('data-moving');
      if(commit&&s.area===area&&Math.hypot(e.clientX-s.x,e.clientY-s.y)>=2)update(next(s,e));
      else draw();
    }}));
  }
  original.forEach(addItem);
  if(!original.length){
    const empty=el('div','st-arr-empty');
    empty.append(el('p','','先把常用的内容放到桌面。'));
    for(const [tab,copy] of [['windows','打开信息窗'],['bars','创建自选栏'],['parts','挑选组件']])
      empty.append(button(copy,()=>{finish();add(tab);}));
    list.append(empty);
    text(guides,'窗口会按实际位置预览');
  }
  layer.addEventListener('cancel',e=>{e.preventDefault();finish();});
  layer.addEventListener('close',()=>finish());
  layer.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.isComposing)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish();return;}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
      e.preventDefault();walk(e.shiftKey);
    }
  });
  for(const type of ['keydown','keyup','keypress','pointerdown','pointermove','pointerup','click','dblclick','wheel','touchstart','touchmove','touchend'])
    layer.addEventListener(type,e=>e.stopPropagation());
  function check(){
    if(ended||applying)return;
    const list=visibleItems(ctx);
    if(!valid()||list.length!==original.length||original.some(a=>!list.some(b=>b.id===a.id&&b.host===a.host&&
      b.locked===a.locked&&b.lockable===a.lockable&&b.grouped===a.grouped)))
      finish(state.account===info.owner()?'布局已更新，未应用预览中的调整。':undefined);
  }
  shell.shadow.append(css,layer);
  try{layer.showModal();}
  catch{finish('当前浏览器无法打开大图。可用小图调整信息窗，或直接拖动标题。');return;}
  function resize(){
    if(ended||!valid())return;
    const a=viewport(win),h=toolbox();
    if(['x','y','width','height'].some(d=>a[d]!==area[d]||h[d]!==hud[d])){
      const latest=visibleItems(ctx);
      if(!history.rebase(latest,(old,basis)=>{
        const normalized=relative(old.x-area.x,old.y-area.y,old,area);
        return project(basis,locate({...normalized,edge:old.edge},basis,a),a,h);
      }))return finish('窗口已变化，请重新整理。');
      area=a;hud=h;original=latest;
    }
    text(dimensions,Math.round(area.width)+' × '+Math.round(area.height));
    fit();
  }
  let pending;
  function queue(){
    if(pending!==undefined)win.cancelAnimationFrame(pending);
    pending=win.requestAnimationFrame(()=>{
      pending=win.requestAnimationFrame(()=>{pending=undefined;resize();});
    });
  }
  for(const target of [win,win.visualViewport])if(target?.addEventListener){
    target.addEventListener('resize',queue);
    stops.push(()=>target.removeEventListener('resize',queue));
  }
  stops.push(()=>{if(pending!==undefined)win.cancelAnimationFrame(pending);});
  select(active);resize();
  const observer=observeSize(win,surface,fit);
  stops.push(()=>observer?.disconnect(),layouts.subscribe(check),floating.subscribe(check));
  const focus=entries.get(active)?.node||list.querySelector('button')||close;
  focus.focus(noScroll);
  return ()=>finish();
}
