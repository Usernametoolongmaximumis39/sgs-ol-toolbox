import {boundsFor} from './floating-geometry.js';

// A finger swipe changes pages. Reordering or tearing off a touch tab needs
// a deliberate hold first, so an iPad page swipe can never create a window.
export function tabDrag(ctx,host,tabs,id,actions){
  const {win,ui}=ctx;
  let live;
  const over=(x,y,r,margin=0)=>x>=r.left-margin&&x<=r.right+margin&&y>=r.top-margin&&y<=r.bottom+margin;
  const distance=(s,e)=>Math.hypot(e.clientX-s.x,e.clientY-s.y);
  function clearGhost(job){
    if(!job.ghost)return;
    job.ghost.remove();job.ghost=undefined;
    host.removeAttribute('data-float-tearing');
  }
  function clear(job){
    if(live!==job)return;
    win.clearTimeout(job.timer);
    job.node.removeAttribute('data-float-held');
    job.target?.removeAttribute('data-float-insert');
    job.hint?.remove();
    clearGhost(job);
    live=undefined;
  }
  function cancel(){
    if(!live)return;
    live.block();live.stop();clear(live);
  }
  function aim(job,s,e){
    const x=e.clientX,y=e.clientY;
    if(over(x,y,job.strip,8)){
      const node=[...tabs.children].find(n=>over(x,y,n.getBoundingClientRect(),1));
      if(node&&node!==job.node)return node;
    }
    if(!over(x,y,job.box,32)&&distance(s,e)>(s.touch?104:78))return 'split';
  }
  function draw(job,s,e){
    const destination=aim(job,s,e);
    if(job.destination!==destination){
      job.target?.removeAttribute('data-float-insert');
      job.target=undefined;
      job.destination=destination;
      if(destination&&destination!=='split'){
        job.target=destination;
        job.target.dataset.floatInsert=job.group.ids.indexOf(job.key)<job.group.ids.indexOf(destination.dataset.floatTab)?'after':'before';
      }
    }
    if(destination!=='split'){
      clearGhost(job);
      return;
    }
    if(!job.ghost){
      const box=job.ghost=ui.el('div','st-float-tab-ghost');
      box.setAttribute('aria-hidden','true');
      box.append(ui.glyph('split'),ui.el('strong','','松开拆出'),ui.el('span','',actions.describe(job.key).short));
      host.setAttribute('data-float-tearing','');
      host.shadowRoot.append(box);
      job.bounds=boundsFor(ctx.viewport(win));
      job.size=box.getBoundingClientRect();
    }
    const b=job.bounds,r=job.size;
    job.ghost.style.left=Math.max(b.x,Math.min(e.clientX-56,b.x+b.width-r.width))+'px';
    job.ghost.style.top=Math.max(b.y,Math.min(e.clientY-45,b.y+b.height-r.height))+'px';
  }
  function attach(node,key){
    let blocked=false;
    const stop=ctx.bindDrag({win,node,plugin:id,onStart:e=>{
      blocked=false;
      if(host.hidden||tabs.hidden||!actions.valid(id)||ctx.info.layouts.sync())return;
      const group=actions.groupOf(id);
      if(!group||group.active!==id)return;
      const touch=e.pointerType==='touch';
      if(group.state.locked&&!touch)return;
      const job=live={node,key,group,stop,block:()=>{blocked=true;},box:host.getBoundingClientRect(),strip:tabs.getBoundingClientRect()};
      if(touch&&!group.state.locked)job.timer=win.setTimeout(()=>{
        if(live!==job||!node.isConnected||job.moved)return;
        job.held=blocked=true;
        node.setAttribute('data-float-held','');
        const hint=job.hint=ui.el('div','st-float-receive','拖动换序，拖出拆分');
        hint.setAttribute('aria-hidden','true');
        host.shadowRoot.querySelector('.st-float-bar').append(hint);
      },340);
      return {job,touch};
    },onMove(s,e){
      const {job,touch}=s;
      if(live!==job)return;
      if(distance(s,e)<(touch?9:6)){
        if(job.destination)draw(job,s,e);
        return;
      }
      job.moved=blocked=true;
      if(touch&&!job.held)return;
      job.hint?.remove();job.hint=undefined;
      draw(job,s,e);
    },onEnd(s,e,commit){
      const {job,touch}=s;
      if(live!==job)return;
      clear(job);
      if(!commit||host.hidden||tabs.hidden||!actions.valid(id)||actions.groupOf(id)!==job.group)return;
      if(distance(s,e)<(touch?9:6))return;
      blocked=true;
      if(touch&&!job.held){
        const dx=e.clientX-s.x,dy=e.clientY-s.y;
        if(Math.abs(dx)>36&&Math.abs(dx)>Math.abs(dy)*1.5){
          const ids=job.group.ids;
          actions.select(ids[(ids.indexOf(id)+ids.length+(dx<0?1:-1))%ids.length]);
        }
        return;
      }
      if(!job.destination||job.destination!==aim(job,s,e))return;
      if(job.destination==='split')actions.split(key,{x:e.clientX,y:e.clientY});
      else actions.reorder(id,key,job.target.dataset.floatTab);
    }});
    node.addEventListener('click',e=>{
      if(blocked&&e.detail){e.preventDefault();e.stopImmediatePropagation();}
      blocked=false;
    },true);
  }
  return {attach,cancel};
}
