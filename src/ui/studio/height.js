import {clamp} from './layouts.js';

// The HUD is anchored at its top left. Only a user's drag / key action (or
// a viewport resize) changes its height, never a page or plugin refresh.
export function initHeight(ctx){
  const {win,scope,shell,settings,ui}=ctx;
  const {host,shadow}=shell;
  const panel=shadow.querySelector('.shell');
  // Each layout keeps its own height. The core layout owns the old key.
  const keyFor=id=>'studio.hudHeight.v1'+(id&&id!=='core'?'.'+id:'');
  let key=keyFor(ctx.plans?.active()),fullKey=settings.prefix+key;
  const handle=ui.el('div','st-height');
  const title='上下拖动调整面板高度，双击或按 Home 恢复默认';
  handle.tabIndex=0;handle.title=title;
  handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','horizontal');
  handle.setAttribute('aria-label',title);
  const unreadable=Symbol(), held=new Set();
  const valid=value=>Number.isInteger(value)&&value>=320&&value<=8192;
  let current=null,locked=false,dragging=false,raw,revision=0;
  const measure=()=>{
    const height=panel.getBoundingClientRect().height;
    const free=clamp(Math.floor(win.innerHeight-host.getBoundingClientRect().top),0,8192);
    // A 320–369px height from an older version must not grow on ArrowUp.
    return {height,min:Math.min(370,Math.round(height),free),max:free};
  };
  const describe=()=>{
    const {min,max,height}=measure(),now=Math.round(height);
    const values={valuemin:min,valuemax:Math.max(max,now),valuenow:now,valuetext:now+' 像素'};
    for(const [prop,value] of Object.entries(values))handle.setAttribute('aria-'+prop,value);
  };
  const render=height=>{
    if(height)host.style.setProperty('--st-height',height+'px');
    else host.style.removeProperty('--st-height');
    describe();
  };
  const invalidate=()=>{revision++;held.clear();};
  // Notifications may be delayed or superseded. Compare the raw value even
  // on cancel, a tap, or a repeated key that would otherwise be a no-op.
  function sync(){
    let next=unreadable;
    try{if(settings.storage)next=settings.storage.getItem(fullKey)??null;}catch{}
    if(next===raw)return false;
    raw=next;invalidate();
    locked=raw===unreadable;
    if(!locked)try{
      const value=raw===null?settings.get(key):JSON.parse(raw);
      locked=value!=null&&!valid(value);
      current=locked?null:value??null;
    }catch{current=null;locked=true;}
    render(current);
    return true;
  }
  const visible=()=>!scope.closed&&handle.getClientRects().length>0;
  function save(value){
    if(sync()&&raw!==unreadable){
      shell.notify('另一页已修改高度，请重新调整。');
      return false;
    }
    if(value!==null&&!valid(value))return false;
    const text=JSON.stringify(value);
    if(value===current&&(locked||(raw??'null')===text))return true;
    if(locked){shell.notify('原高度无法读取，调整仅在本页生效。');}
    else try{
      settings.set(key,value);
      raw=text;
    }catch{shell.notify('面板高度仅在本页生效。');}
    current=value;revision++;render(value);
    return true;
  }
  const height=(state,e)=>Math.round(clamp(state.height+e.clientY-state.y,state.min,state.max));
  const stop=ctx.bindDrag({win,node:handle,handle:'y',getTapStamp:()=>revision,onStart(e){
      // WebKit otherwise starts a native selection drag on the second press.
      e.preventDefault();
      if(!visible()||sync())return;
      held.clear();
      dragging=true;handle.focus({preventScroll:true});return {...measure(),revision};
    },
    onMove(s,e){if(s.revision===revision&&s.max>s.min)render(height(s,e));},
    onEnd(s,e,commit){
      dragging=false;
      const value=height(s,e);
      if(commit&&s.revision===revision&&s.max>s.min&&visible()&&value!==Math.round(s.height))save(value);
      else if(!sync())render(current);
    }});
  handle.ondblclick=()=>{if(!dragging&&visible())save(null);};
  handle.onkeydown=e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing||!['Home','End','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    if(!e.repeat)held.delete(e.key);
    if(dragging||!visible()){held.delete(e.key);return;}
    if(e.repeat&&!held.has(e.key)){sync();return;}
    const {min,max,height}=measure();
    if(max<=min&&e.key!=='Home'){sync();return;}
    const value=e.key==='Home'?null:e.key==='End'?max:
      Math.round(clamp(height+(e.key==='ArrowDown'?1:-1)*(e.shiftKey?1:20),min,max));
    if(save(value))held.add(e.key);
  };
  panel.append(handle);
  sync();
  ctx.planChanged.add(()=>{
    const next=keyFor(ctx.plans?.active());
    if(next===key)return;
    key=next;fullKey=settings.prefix+key;
    raw=Symbol();sync();
  });
  scope.listen(win,'storage',e=>{
    if(e.storageArea!==settings.storage||(e.key!==null&&e.key!==fullKey)||sync())return;
    // Two queued changes can put back the exact value we already displayed.
    // The older press still ended. Never replay the intermediate value.
    if(e.key===null||e.oldValue===raw&&e.newValue!==raw){
      invalidate();
      if(dragging)render(current);
    }
  });
  scope.listen(handle,'keyup',e=>held.delete(e.key));
  scope.listen(handle,'blur',()=>held.clear());
  scope.listen(win,'resize',describe);
  scope.listen(handle,'focus',describe);
  scope.add(()=>{stop();handle.remove();host.style.removeProperty('--st-height');});
}
