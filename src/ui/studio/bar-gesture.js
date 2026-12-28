import {text} from './controls.js';
import {itemName} from './metrics.js';
import {planBarOrder} from './bar-order.js';

// Button activation still opens the reading. No stored change is made while
// the pointer travels. A drop on bare table space cancels instead of deleting.
export function barGesture(ctx,{current,views,get,hit,update,closeDetail}){
  const {info,shell,ui,bindDrag}=ctx;
  const {layouts}=info;
  const note=ui.el('div','st-ghost st-bar-ghost');
  note.setAttribute('aria-hidden','true');
  let source,target,preview;
  function highlight(id){
    const host=views.get(id)?.host;
    if(preview===host)return;
    preview?.removeAttribute('data-copy-target');
    preview=host;
    preview?.setAttribute('data-copy-target','');
  }
  function clear(){
    if(source)delete source.dataset.moving;
    if(target)delete target.dataset.insertion;
    target=source=null;note.remove();
  }
  function fieldAt(id,field){
    const root=views.get(id)?.host.shadowRoot;
    return [...root?.querySelectorAll('.bar-cell')||[]].find(b=>b.dataset.field===field);
  }
  const valid=revision=>current()&&!layouts.syncLatest()&&layouts.status().revision===revision;
  const options=(id,field)=>get().filter(r=>!r.hidden&&r.id!==id)
    .map(row=>({row,change:planBarOrder(get(),id,field,row.id)})).filter(x=>x.change);
  function apply(revision,id,field,to,index,restore=false){
    if(!valid(revision))return;
    const change=planBarOrder(get(),id,field,to,index);
    if(!change)return;
    if(change.reason){shell.notify('自选栏'+change.reason);return;}
    if(!update(to,{fields:change.fields}))return;
    const cell=fieldAt(to,field);
    if(!cell)return;
    if(change.action==='copy'){
      views.get(to).flash(true);
      cell.scrollIntoView({block:'nearest',inline:'nearest'});
      shell.notify(itemName(field)+'已加入第 '+to.slice(1)+' 栏，原栏保留。');
    }else if(restore){
      cell.focus({preventScroll:true});
      cell.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  }
  function over(id,field,e){
    const to=hit(e);
    if(!to)return {};
    const host=views.get(to).host;
    const cell=host.shadowRoot.elementFromPoint(e.clientX,e.clientY)?.closest('.bar-cell');
    const i=cell?[...cell.parentElement.children].indexOf(cell):-1;
    const change=planBarOrder(get(),id,field,to,i);
    return {to,i,change,node:id===to?cell:host};
  }
  function bind(cell,id){
    const field=cell.dataset.field;
    const locate=()=>get().find(row=>row.id===id&&!row.hidden);
    cell.setAttribute('aria-keyshortcuts','Control+ArrowLeft Control+ArrowRight Control+ArrowUp Control+ArrowDown');
    cell.setAttribute('aria-description','点击看详情，方向键切换数字。拖动或按 Ctrl 加方向键调整顺序，可拖到另一栏复制。');
    cell.onkeydown=e=>{
      const d={ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1}[e.key];
      if(!d||e.metaKey||e.shiftKey||e.altKey||e.isComposing)return;
      e.preventDefault();e.stopPropagation();
      if(!current()||layouts.syncLatest()||!cell.isConnected)return;
      const row=locate(),at=row?.fields.indexOf(field);
      if(!row||at<0||!row.fields[at+d])return;
      if(e.ctrlKey){
        if(!e.repeat)apply(layouts.status().revision,id,field,id,at+d,true);
      }else fieldAt(id,row.fields[at+d])?.focus();
    };
    const release=bindDrag({node:cell,handle:true,nativePan:true,
      onStart(e){
        if(e.pointerType==='touch'||e.shiftKey||e.altKey||e.ctrlKey||e.metaKey)return;
        if(!current()||layouts.syncLatest()||!cell.isConnected||!locate())return;
        return {revision:layouts.status().revision};
      },
      onMove(s,e){
        if(!current()||s.revision!==layouts.status().revision){clear();return;}
        if(!source){
          closeDetail();source=cell;cell.dataset.moving='';shell.shadow.append(note);
        }
        const {to,change,node}=over(id,field,e);
        const next=change?.action?node:null;
        if(target!==next){
          if(target)delete target.dataset.insertion;
          target=next;
        }
        if(target&&target.dataset.insertion!==(change.side||'copy'))target.dataset.insertion=change.side||'copy';
        const action=change?.reason||(change?.action==='move'?'移到第 '+(change.index+1)+' 位':
          change?.action==='copy'?'复制到第 '+to.slice(1)+' 栏':'松开取消');
        text(note,itemName(field)+' · '+action);
        note.style.left=Math.max(4,Math.min(e.clientX-40,ctx.win.innerWidth-note.offsetWidth-4))+'px';
        note.style.top=(e.clientY>note.offsetHeight+19?e.clientY-note.offsetHeight-11:e.clientY+16)+'px';
      },
      onEnd(s,e,commit){
        clear();
        if(!commit||!valid(s.revision))return;
        const {to,i}=over(id,field,e);
        if(to)apply(s.revision,id,field,to,i);
      }
    });
    return ()=>{if(source===cell)clear();release();};
  }
  return {bind,apply,options,clear,highlight};
}
