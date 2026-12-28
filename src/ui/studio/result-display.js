import {attr,hidden,text,label} from './controls.js';
import {resultFields,resultNames} from './result-summary.js';

// The in-game window and its read-only companion show the same aggregate.
// No match id, nickname, replay or account object enters this view.
export function resultDisplay(doc,drag){
  function el(tag,cls,copy){
    const n=doc.createElement(tag);
    if(cls)n.className=cls;
    if(copy!=null)n.textContent=copy;
    return n;
  }
  const root=el('section','iw-reading iw-results');
  root.dataset.kind='results';
  const blank=el('div','iw-wait'),title=el('strong'),description=el('span');
  blank.append(title,description);
  const body=el('div','iw-scores'),caption=el('p','iw-caption');
  const totals=el('div','iw-score-totals'),groups=el('div','iw-score-ratios');
  const meter=el('div','iw-score-meter');
  const recap=el('div','iw-recap'),tally=el('span'),dots=el('div');
  const note=el('p','iw-note');
  const values=new Map(),segments=[],handlers=[];
  const trail=[];
  const outcome=code=>code===0?'胜':code===1?'负':code===255?'平':'?';
  for(const [index,id] of resultFields.entries()){
    const node=el('div','iw-score'),value=el('b');
    node.dataset.label=resultNames[id];
    node.dataset.field=id;
    node.append(el('span','',resultNames[id]),value);
    values.set(id,node);
    if(drag){
      node.tabIndex=0;node.setAttribute('role','group');node.setAttribute('aria-keyshortcuts','Shift+Enter');
      handlers.push(drag(node,()=>id));
    }
    if(index<2)totals.append(node);
    else{
      groups.append(node);
      const segment=el('i');
      segment.dataset.field=id;segments.push(segment);meter.append(segment);
    }
  }
  meter.setAttribute('aria-hidden','true');
  for(let i=0;i<10;i++){
    const dot=el('span');dots.append(dot);trail.push(dot);
  }
  recap.append(tally,dots);
  body.append(caption,totals,meter,groups,recap,note);
  root.append(blank,body);
  function reset(){for(const release of handlers)release?.cancel?.();}
  function destroy(){for(const release of handlers.splice(0))release?.();}
  function update(data,compact=data.compact){
    const ready=data.status==='ok'&&data.cells?.length===resultFields.length;
    root.toggleAttribute('data-compact',!!compact);
    root.toggleAttribute('data-partial',!!data.partial);
    hidden(blank,ready);hidden(body,!ready);
    if(!ready){
      reset();
      text(title,({loading:'正在读取',empty:'今天还没有战绩',error:'读取失败',incomplete:'记录不完整',unavailable:'插件暂不可用'})[data.status]||'等待账号信息');
      text(description,data.note||'');
      for(const node of values.values()){
        text(node.lastChild,'');node.removeAttribute('title');node.removeAttribute('aria-label');
      }
      for(const node of trail){text(node,'');node.removeAttribute('data-result');}
      for(const segment of segments)segment.style.removeProperty('flex-grow');
      for(const node of [tally,note,caption])text(node,'');
      recap.removeAttribute('aria-label');recap.removeAttribute('title');
      return;
    }
    text(caption,data.caption);
    text(note,data.note);
    hidden(note,!!compact&&!data.partial);
    for(const container of [caption,groups,meter])hidden(container,compact);
    for(const [index,metric] of data.cells.entries()){
      const node=values.get(metric.id);
      if(!node)continue;
      text(node.lastChild,metric.value);
      node.style.setProperty('--digits',String(metric.value.length||1));
      label(node,metric.hint+(drag?' · 拖出或按 Shift + Enter 建栏':''));
      node.toggleAttribute('data-zero',metric.value==='0');
      if(index>=2)segments[index-2].style.flexGrow=metric.value;
    }
    const list=Array.isArray(data.last)?data.last.slice(-10):[];
    hidden(recap,!!compact||!list.length);
    text(tally,'近 '+list.length+' 场');
    label(recap,'从早到晚 · '+list.map(code=>code==null?'未知':outcome(code)).join('、'));
    for(const [i,chip] of trail.entries()){
      hidden(chip,i>=list.length);
      if(!chip.hidden){
        const letter=outcome(list[i]);
        attr(chip,'data-result',letter);
        text(chip,letter);
      }else{text(chip,'');chip.removeAttribute('data-result');}
    }
  }
  return {root,update,reset,destroy};
}
