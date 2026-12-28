export const dwellTime=touch=>touch?350:260;
export const stillOver=(job,e)=>Math.hypot(e.clientX-job.x,e.clientY-job.y)<12;

// Ignore the dragged host only when a whole window is being moved. A launch
// from the workbench may not target windows behind the HUD or another tool.
export function titleTarget(ctx,windows,e,source){
  if(e.shiftKey||e.altKey||e.ctrlKey||e.metaKey)return;
  const x=e.clientX,y=e.clientY,doc=ctx.win.document;
  const target=source?doc.elementsFromPoint(x,y).find(node=>node!==source):doc.elementFromPoint(x,y);
  const key=target?.dataset?.floatId;
  if(!key||windows.get(key)?.frame.host!==target||target.hidden||target.hasAttribute('data-st-temporary-hide'))return;
  const title=target.shadowRoot.querySelector('.st-float-title').getBoundingClientRect();
  if(x>=title.left+2&&x<=title.right-2&&y>=title.top&&y<=title.bottom)return key;
}

// A quick pass over another window must still be a normal move. Require
// the actual unobscured drag handle and a short dwell, then check everything
// again on pointerup. Neither proximity nor a timer can commit the merge.
export function tabDrop(ctx,windows,canJoin){
  const {win}=ctx;
  let pending;
  function hit(id,e){
    if(windows.size<2)return;
    const key=titleTarget(ctx,windows,e,windows.get(id)?.frame.host);
    if(key&&canJoin(id,key))return key;
  }
  function clear(id){
    if(!pending||id&&id!==pending.source&&id!==pending.target)return;
    win.clearTimeout(pending.timer);
    pending.hint.remove();
    pending.from.removeAttribute('data-float-joining');
    pending.to.removeAttribute('data-float-accepting');
    pending=undefined;
  }
  function watch(source,s,e){
    const target=hit(source,e);
    if(!target||s.covered===target){clear();if(!target)s.covered=undefined;return;}
    if(pending?.target===target&&pending.source===source&&stillOver(pending,e))return;
    clear();
    const from=windows.get(source).frame.host,to=windows.get(target).frame.host;
    const hint=ctx.ui.el('div','st-float-join-hint');
    const name=ctx.ui.el('span','',windows.get(target).frame.description().short);
    const tip=ctx.ui.el('strong','','停留合并');
    hint.append(ctx.ui.glyph('layers'),tip,name);
    from.shadowRoot.append(hint);
    from.dataset.floatJoining=to.dataset.floatAccepting='wait';
    const job=pending={source,target,from,to,hint,x:e.clientX,y:e.clientY};
    job.timer=win.setTimeout(()=>{
      if(job!==pending)return;
      if(!from.isConnected||!to.isConnected||hit(source,e)!==target){clear();return;}
      job.ready=true;
      from.dataset.floatJoining=to.dataset.floatAccepting='ready';
      tip.textContent='松开合并';
    },dwellTime(s.touch));
  }
  function finish(source,e){
    const job=pending;
    clear();
    return job?.ready&&job.source===source&&stillOver(job,e)&&hit(source,e)===job.target?job.target:undefined;
  }
  return {hit,watch,finish,clear};
}
