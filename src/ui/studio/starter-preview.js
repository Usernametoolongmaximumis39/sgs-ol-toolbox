import {TITLES,windowIcon} from './layouts.js';
import {text,attr} from './controls.js';
import {glanceBadge,shortFigure} from './glance.js';
import {metricOrigin,metricSource,itemName} from './metrics.js';
import {viewFor} from './reading.js';

// The diagram lives wholly within the modal. Use real observations, and
// never mount the actual widgets in order to calculate a starter preview.
export function starterPreview(ctx){
  const {el,glyph}=ctx.ui;
  const stage=el('div','st-plan-stage');
  stage.setAttribute('role','group');stage.setAttribute('aria-label','位置示意图');
  const sample=el('div','st-plan-sample'),center=el('div','st-plan-center');
  center.append(glyph('focus'),el('span','','位置示意'));
  const reference=el('div','st-plan-hud');
  reference.setAttribute('aria-hidden','true');
  reference.append(glyph('layers'),el('i'),el('i'),el('i'));
  stage.append(reference,center,sample);
  const cells=new Map();
  let token,plan;
  function tile(key,strip){
    const node=el('div','st-plan-tile');
    node.dataset.readout=key;
    const caption=el('span'),value=el('b');
    if(!strip)node.append(glyph(windowIcon(key)));
    node.append(caption,value);
    return {node,caption,value};
  }
  function render(source){
    const metrics=plan.fields&&metricSource(ctx);
    for(const [id,{node,caption,value}] of cells){
      if(source&&(plan.fields?metricOrigin(id):id)!==source)continue;
      let name,number,note;
      if(plan.fields){
        const m=metrics.metric(id);
        name=itemName(id);
        number=shortFigure(m.value)+(m.warning?'*':'');
        note=m.hint;
      }else{
        const v=glanceBadge(id,viewFor(ctx,id));
        name=plan.id==='edges'&&!plan.edgeValue?TITLES[id]:v.caption;
        number=v.value;
        note=v.detail;
      }
      text(value,number);
      text(caption,name);
      attr(node,'title',name+' · '+note);
      node.toggleAttribute('data-long',number.length>4);
    }
  }
  function draw(next,hudSide){
    plan=next;
    const keys=next.windows||next.fields;
    stage.dataset.side=next.right?'right':'left';
    stage.dataset.hud=hudSide;
    stage.dataset.kind=next.id;
    stage.toggleAttribute('data-bottom',next.bottom);
    stage.toggleAttribute('data-brief',next.brief);
    stage.toggleAttribute('data-titles',next.id==='edges'&&!next.edgeValue);
    const mark=JSON.stringify([next.id,keys]);
    if(mark!==token){
      token=mark;cells.clear();
      for(const k of keys)cells.set(k,tile(k,!!next.fields));
      sample.replaceChildren(...[...cells.values()].map(entry=>entry.node));
      sample.style.setProperty('--amount',keys.length||1);
    }
    render();
  }
  return {stage,draw,render};
}
