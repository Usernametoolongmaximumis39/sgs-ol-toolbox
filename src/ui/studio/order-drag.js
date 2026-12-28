import {text} from './controls.js';
import {liveTarget} from './order-slots.js';

// Only an insertion edge that can be seen inside the scrolling page is a
// destination. In particular the footer is not a shortcut for "move last".
export function orderDrag(ctx,list,slots,page) {
  const {ui,win,shell}=ctx;
  const note=ui.el('div','st-order-note'),name=ui.el('span'),rank=ui.el('strong');
  note.append(name,rank);
  note.setAttribute('aria-hidden','true');
  let source,target,frame,last;
  function reset(){
    if(frame!=null)win.cancelAnimationFrame(frame);
    frame=last=null;
    if(source)delete source.dataset.moving;
    if(target)delete target.dataset.drop;
    source=target=null;note.remove();
  }
  function find(s,e){
    if(!list.isConnected||!page||!s.dragged&&Math.abs(e.clientY-s.y)<5)return;
    const {clientX:x,clientY:y}=e;
    const clip=page.getBoundingClientRect(),box=list.getBoundingClientRect();
    if(x<box.left||x>=box.right||y<clip.top||y>=clip.bottom||y<box.top-4||y>box.bottom+4)return;
    const rows=list.children;
    let i=0,r;
    while(i<rows.length){
      r=rows[i].getBoundingClientRect();
      if(y<r.bottom||i===rows.length-1)break;
      i++;
    }
    // While auto-scrolling the row under the cursor can be half clipped.
    if(i>s.index&&r.bottom>clip.bottom+1)i--;
    else if(i<s.index&&r.top<clip.top-1)i++;
    return {i:liveTarget(slots,s.index,i),clip,box};
  }
  function draw(s,e){
    if(frame!=null)win.cancelAnimationFrame(frame);
    frame=null;
    const found=find(s,e);
    if(!found){reset();return;}
    const {i,clip,box}=found,rows=list.children;
    s.dragged=true;
    if(!source){
      source=rows[s.index];source.dataset.moving='';
      text(name,s.name);shell.shadow.append(note);
    }
    if(target&&target!==rows[i])delete target.dataset.drop;
    target=rows[i];
    if(i!==s.index)target.dataset.drop=i<s.index?'before':'after';
    text(rank,'第 '+(Number(target.dataset.rank)+1)+' 位');
    const time=win.performance.now();
    const step=Math.min(34,last==null?16:time-last);
    last=time;
    const d=e.clientY-clip.top,h=clip.bottom-e.clientY;
    const speed=t=>Math.ceil(step*(.1+.65*(1-t/36)));
    // Leave the full two-pixel insertion line visible even when the
    // browser rounds scrollTop to whole CSS pixels.
    const dy=d<36?-Math.min(Math.max(0,Math.ceil(clip.top-box.top+2)),speed(d)):
      h<36?Math.min(Math.max(0,Math.ceil(box.bottom-clip.bottom+2)),speed(h)):0;
    const left=box.right-note.offsetWidth-2;
    const y=e.clientY>clip.top+clip.height*.5?e.clientY-note.offsetHeight-21:e.clientY+21;
    note.style.left=Math.round(left)+'px';note.style.top=Math.round(y)+'px';
    if(!dy)return;
    frame=win.requestAnimationFrame(()=>{
      frame=null;
      if(!list.isConnected){reset();return;}
      const before=page.scrollTop;
      page.scrollTop+=dy;
      if(page.scrollTop!==before)draw(s,e);
    });
  }
  function end(s,e,commit){
    const to=commit?find(s,e)?.i:undefined;
    reset();
    if(to===undefined&&list.isConnected&&page)page.scrollTop=s.scroll;
    return to;
  }
  return {start:(index,name)=>({index,name,scroll:page?.scrollTop}),draw,end,reset};
}
