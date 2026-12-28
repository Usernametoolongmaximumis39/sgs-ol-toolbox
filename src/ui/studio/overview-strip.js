import {fieldNames,metricSource,metricOrigin} from './metrics.js';
import {hidden,label,pressed,text,attr} from './controls.js';
import {shortFigure} from './glance.js';

// A player can keep one existing bar above the sheets. Which one is in
// view is intentionally temporary. Do not point a saved preference at an
// unrelated field after a layout switch or deletion and reuse of a bar id.
export function overviewStrip(ctx,ui,menu,grid,active){
  const {bars,win,shell}=ctx,{el,button,icon,glyph}=ui;
  const chooser=el('section','ov-choose-bar'),heading=el('div','ov-bar-heading');
  const list=el('div','ov-bar-list');
  heading.append(el('strong','','顶部自选栏'),el('small','','仅本窗口'));
  chooser.append(heading,list);
  menu.append(chooser);
  const strip=el('aside','ov-strip'),track=el('div','ov-track');
  strip.setAttribute('aria-label','顶部自选栏');
  const stop=icon('从总览隐藏自选栏','close',()=>select(null));
  strip.append(track,stop);
  grid.before(strip);
  strip.hidden=chooser.hidden=true;
  const choices=new Map();
  let layout,selected,last,signature,fields=[],slash,observer,metricsToken;
  function watch(){
    const node=fields.includes('core:slash')?shell.shadow.querySelector('[data-slash]'):null;
    if(node===slash)return;
    observer?.disconnect();
    slash=node;
    if(slash&&win.MutationObserver){
      observer=new win.MutationObserver(()=>{if(active())paint();});
      observer.observe(slash,{attributes:true,attributeFilter:['aria-label'],subtree:true,childList:true,characterData:true});
    }
  }
  function paint(){
    if(!fields.length)return;
    const metrics=fields.map(metricSource(ctx).metric);
    const token=JSON.stringify(metrics);
    if(token===metricsToken)return;
    metricsToken=token;
    const names=fieldNames(fields);
    for(const [index,m] of metrics.entries()){
      const item=track.children[index],[name,value]=item.children;
      const source=m.source&&m.source!=='本号'?m.source+' · ':'';
      const display=shortFigure(m.value)+(m.warning?'*':'');
      text(name,source+names[index]);text(value,display);
      label(item,names[index]+' · '+m.hint);
      attr(item,'data-length',display.length>5?'long':display.length>3?'medium':'short');
      attr(item,'data-origin',metricOrigin(m.id));
      item.toggleAttribute('data-unknown',m.value==='—');
      item.toggleAttribute('data-warn',!!m.warning);
    }
  }
  function show(rows){
    const row=rows.find(r=>r.id===selected);
    if(!row)selected=null;
    for(const [id,btn] of choices)pressed(btn,id===selected);
    const next=row?.fields||[];
    const token=JSON.stringify(next);
    if(last===token)return;
    last=token;fields=next.slice();metricsToken=null;watch();
    hidden(strip,!fields.length);
    track.replaceChildren(...fields.map(id=>{
      const item=el('div','ov-figure');
      item.dataset.field=id;
      item.append(el('small'),el('b'));
      return item;
    }));
    track.style.setProperty('--figures',fields.length);
    paint();
  }
  function select(id){
    if(!active())return;
    selected=id===selected?null:id;
    render();
  }
  function render(key,reason){
    if(reason==='data'||reason==='day'||reason==='pair'||reason==='choice'){
      if(!key||fields.some(id=>metricOrigin(id)===key))paint();
      return;
    }
    const current=ctx.info.layouts.status().key;
    const rows=bars.read()||[];
    if(current!==layout){selected=null;layout=current;}
    const next=JSON.stringify(rows.map(({id,fields})=>[id,fields]));
    if(next!==signature){
      signature=next;hidden(chooser,!rows.length);
      for(const [id,button] of choices){
        if(!rows.some(row=>row.id===id)){button.remove();choices.delete(id);}
      }
      for(const [i,row] of rows.entries()){
        const {id}=row;
        const caption=fieldNames(row.fields).join(' · ');
        if(!choices.has(id)){
          const btn=button('',()=>select(id));
          btn.dataset.useBar=id;btn.append(el('span'),glyph('check'));
          choices.set(id,btn);
        }
        const btn=choices.get(id);
        text(btn.firstChild,caption);label(btn,caption);
        if(list.children[i]!==btn)list.insertBefore(btn,list.children[i]||null);
      }
    }
    show(rows);
    if(fields.length){watch();paint();}
  }
  return {render,dispose(){observer?.disconnect();strip.remove();choices.clear();}};
}
