import {metricSource} from './metrics.js';
import {shortFigure} from './glance.js';
import {attr,label,pressed,text} from './controls.js';

const cells=[
  ['deck','未见','deck:total'],['slash','出杀','core:slash'],
  ['results','胜率','results:rate'],['ledger','支出','ledger:expense']
];
const slashPart='cards.slash';
// Four fixed cells for the middle of a game. They only read values that the
// information windows and the compact strip already show.
export function visorStrip(ctx,plans){
  const {shell,ui,scope,win,info,floating,parts}=ctx,{shadow,host}=shell,{el,button}=ui;
  const strip=el('div','plan-visor');
  strip.setAttribute('role','group');strip.setAttribute('aria-label','对局数据');
  const shown=key=>{const item=info.layouts.get(key);return item.open&&!item.edge;};
  const slashShown=()=>floating.has('cards')&&parts.selected('cards').includes(slashPart);
  const nodes=cells.map(([key,name,metric])=>{
    const value=el('b','','—');
    const node=button('',()=>{
      if(scope.closed||info.layouts.sync())return;
      if(key==='slash')parts.open(slashPart);
      else if(shown(key))info.update(key,{open:false});
      else ctx.pin(key);
      draw();
    });
    node.dataset.visorCell=key;
    node.append(value,el('small','',name));
    strip.append(node);
    return {key,name,metric,node,value};
  });
  let scheduled=false,watching=false;
  const visible=()=>!scope.closed&&plans.active()==='visor'&&!host.matches('[data-collapsed],[data-edge-hidden]');
  function draw(){
    scheduled=false;
    if(!visible())return;
    const source=metricSource(ctx);
    for(const {key,name,metric,node,value} of nodes){
      const item=source.metric(metric),copy=shortFigure(item.value.trim()||'—');
      text(value,copy);
      attr(value,'data-size',copy.replace(/[^\x00-\x7f]/g,'00').length>5?'long':'short');
      value.toggleAttribute('data-muted',copy==='—');
      const on=key==='slash'?slashShown():shown(key);
      pressed(node,on);
      label(node,name+' '+copy+' · '+item.hint+(key==='slash'?' · 点击单独显示':on?' · 点击收起信息窗':' · 点击显示信息窗'));
    }
  }
  function schedule(){
    if(scheduled||!visible())return;
    scheduled=true;win.queueMicrotask(draw);
  }
  const slash=new win.MutationObserver(schedule),state=new win.MutationObserver(schedule);
  function sync(){
    const on=plans.active()==='visor';
    if(on!==watching){
      watching=on;
      slash.disconnect();state.disconnect();
      if(on){
        const source=shadow.querySelector('[data-slash]');
        if(source)slash.observe(source,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['aria-label']});
        state.observe(host,{attributes:true,attributeFilter:['data-collapsed','data-edge-hidden']});
      }
    }
    draw();
  }
  scope.add(info.subscribe(schedule));
  scope.add(floating.subscribe(schedule));
  scope.add(parts.subscribe(schedule));
  scope.add(()=>{slash.disconnect();state.disconnect();strip.remove();});
  return {node:strip,sync};
}
