import {planIds} from './plan-model.js';

const usageKey='studio.uiPlan.usage.v1';
const maxStep=15;
export const CURRENT_SECONDS=600,TRIED_SECONDS=120,TRIED_PLANS=3;

function normalize(value){
  return Object.fromEntries(planIds.map(id=>{
    const seconds=value?.[id];
    return [id,Number.isFinite(seconds)&&seconds>0?Math.min(1e9,Math.floor(seconds)):0];
  }));
}
export function eligibility(usage,style){
  const current=usage[style]||0;
  const qualified=planIds.filter(id=>usage[id]>=TRIED_SECONDS).length;
  return {current,qualified,ok:current>=CURRENT_SECONDS&&qualified>=TRIED_PLANS};
}
export function formatDuration(seconds){
  if(seconds<60)return seconds+' 秒';
  const minutes=Math.floor(seconds/60),rest=seconds%60;
  if(minutes>=60)return Math.floor(minutes/60)+' 小时 '+minutes%60+' 分';
  return minutes+' 分'+(rest?' '+rest+' 秒':'钟');
}

// Count only the time this page was really on screen. A sleeping laptop or
// a throttled timer yields one long gap, so no single step exceeds 15s.
export function trackUsage({win,scope,settings},active){
  const doc=win.document,listeners=new Set();
  const shown=()=>doc.visibilityState==='visible';
  let last=win.performance.now(),visible=shown(),carry=0,unsaved;
  const read=()=>normalize(unsaved||settings.get(usageKey,null));
  function flush(){
    const now=win.performance.now(),step=Math.min(maxStep,Math.max(0,(now-last)/1000));
    // At visibilitychange the document is already hidden. The interval that
    // just ended is judged by the state it was spent in.
    const counted=visible&&!scope.closed;
    last=now;visible=shown();
    if(!counted)return;
    carry+=step;
    const whole=Math.floor(carry);
    if(!whole)return;
    carry-=whole;
    // Read again first: another tab may have added its own time.
    const next=read(),id=active();
    next[id]+=whole;
    try{settings.set(usageKey,next);unsaved=undefined;}
    catch{unsaved=next;}
    for(const fn of [...listeners])fn();
  }
  scope.interval(flush,5000);
  scope.listen(doc,'visibilitychange',flush);
  return {read,flush,subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);}};
}
