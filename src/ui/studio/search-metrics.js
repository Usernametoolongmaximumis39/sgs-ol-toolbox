import {canPreview,temporaryMonitor} from './search-monitor.js';
import {pressed,text} from './controls.js';
import {resultsScope,resultLabels} from './search-matches.js';
import {assetFields,assetScope,yuanbaoScope} from './search-assets.js';
import {FIELDS,itemName,fieldNames,metricOrigin,metricSource,validField} from './metrics.js';

// Only add fields that the player actually named. Keep the order of the
// question. Do not substitute totals for an unsupported currency or filter.
function fieldsFor(ctx,items){
  const fields=[];
  const add=(id,position=Infinity)=>fields.push({id,position});
  for(const item of items){
    if(item.kind==='slash')add('core:slash',item.at);
    if(item.kind==='assets'){
      const ids=assetFields(ctx.info,item);
      if(!ids.length)return [];
      for(const id of ids)add(id,item.order[itemName(id)]??item.broadAt);
    }
    if(['ledger','results'].includes(item.kind)&&!item.split&&!item.other&&ctx.info.has(item.kind)){
      for(const metric of item.metrics)add(item.kind+':'+metric,item.order[metric]);
    }
    if(item.kind!=='deck'||item.mixed||!ctx.info.has('deck'))continue;
    if(item.total)add('deck:total',item.totalAt);
    if(!item.wanted.length)continue;
    const data=ctx.info.read('deck',item.group);
    for(const [index,name] of item.wanted.entries()){
      const row=data.rows?.find(r=>r.label.replace(/^[♠♥♣♦]\s*/,'')===name);
      if(!row&&!FIELDS.includes(item.group+':'+name))continue;
      const id=item.group+':'+(row?.label||name);
      if(validField(id))add(id,item.order[index]);
    }
  }
  return [...new Set(fields.sort((a,b)=>a.position-b.position).map(x=>x.id))];
}

const title=id=>id==='deck:total'?'未见牌总数':id==='core:slash'?'剩余出杀':
  id.startsWith('results:')?'今日'+resultLabels[id.slice(8)]:id.startsWith('ledger:')?'元宝'+itemName(id):itemName(id);
function displayNames(fields){
  const assets=fieldNames(fields);
  return fields.map((id,i)=>metricOrigin(id)==='assets'?(assets[i]==='元宝'?'元宝余额':assets[i]):title(id));
}
export const metricLabels=fields=>displayNames(fields).join(' · ');

export function metricAction(ctx,ui,items) {
  if(!ctx.bars||!items.some(item=>['ledger','results','assets','deck','slash'].includes(item.kind)))return;
  if(items.some(item=>item.reason==='scope'||item.kind==='results'&&!ctx.info.has('results')))return;
  const fields=fieldsFor(ctx,items);
  const temporary=!!ctx.monitor&&canPreview(ui.request,items,fields);
  const canSave=!!ctx.bars.read();
  if(!fields.length||(!temporary&&!canSave)||ui.request?.slot!==undefined)return;
  // A partial set of available names must not masquerade as the requested
  // combination. Keep the full readings and their missing-data explanation.
  if(ui.request&&!temporary&&items.some(x=>x.mixed||x.split||x.other||x.kind==='book'||x.kind==='deck'&&x.wanted.length))return;
  const {el,glyph,button,refresh,listen,say}=ui;
  const {bars,info}=ctx,labels=metricLabels;
  const hasAssets=fields.some(id=>metricOrigin(id)==='assets');
  if(hasAssets){
    ui.verifyAssets=()=>{
      if(JSON.stringify(fieldsFor(ctx,items))===JSON.stringify(fields))return true;
      refresh();
      ctx.shell.notify('当前物品已变化，请重新核对。');
      return false;
    };
  }
  const layout=info.layouts.status();
  const selected=new Set(fields);
  const row=el('section','sq-bar'),summary=el('span'),header=el('div','sq-bar-action');
  const detail=el('div','sq-bar-detail'),preview=el('div','sq-picks');
  const message=el('p','sq-tip'),targets=el('div','sq-targets');
  const explicit=items.some(x=>x.bar);
  let expanded=temporary||explicit||fields.length>6,target,previous='',warning='';
  // Undefined follows the best match. The empty string is an explicit
  // request to keep a separate bar, even if another contains these fields.
  const choice=()=>fields.filter(id=>selected.has(id));
  const toggle=button('',()=>{expanded=!expanded;paint();},'sq-edit');
  const submit=button('',()=>{
    if(info.layouts.sync()||info.layouts.status().key!==layout.key||info.owner()!==layout.account){refresh();return;}
    if(hasAssets&&!ui.verifyAssets())return;
    const before=previous,state=calculate();
    if(state.blocked||state.signature!==before){
      paint();
      if(state.signature!==before)say('已有栏已变化，请重新确认。');
      return;
    }
    if(state.existing)bars.focus(state.existing.id);
    else {
      if(!bars.add(state.chosen,undefined,target||undefined))return;
      if(!target){
        const created=bars.read()?.find(r=>!state.rows.some(old=>old.id===r.id));
        target=created?.id;
      }
    }
    paint();
  },'sq-bar-button');
  header.append(submit,summary,toggle);
  preview.setAttribute('role','group');
  preview.setAttribute('aria-label','选择自选栏的统计项');
  const display=displayNames(fields);
  const labelSize=Math.max(...display.map(name=>name.length));
  const capacity=Math.min(fields.length,fields.length===4||labelSize>4?2:3);
  targets.setAttribute('role','group');
  targets.setAttribute('aria-label','加入哪条自选栏');
  let monitor,saveNotice;
  if(temporary){
    monitor=temporaryMonitor(ctx,ui,layout,row,preview,message,choice,fields);
    if(explicit&&canSave){
      const save=el('details','sq-inspect');
      saveNotice=el('p','sq-tip');
      saveNotice.dataset.warning='';
      toggle.remove();
      save.append(el('summary','','保存到自选栏'),header,saveNotice,targets);
      row.append(save);
    }
  }else{
    // A longer warning or an unavailable live value must not shift the
    // selectable row under a pointer while the player edits the draft.
    detail.append(preview,message);
    const notes=[];
    if(fields.some(id=>metricOrigin(id)==='results'))notes.push(resultsScope);
    if(hasAssets)notes.push(assetScope+(fields.some(id=>metricOrigin(id)==='assets'&&itemName(id)==='元宝')?yuanbaoScope:''));
    if(notes.length){
      const scope=el('p','sq-tip',notes.join(''));
      scope.style.marginBlockStart='6px';
      detail.append(scope);
    }
    detail.append(targets);
    row.append(header,detail);
  }

  const cells=fields.map((id,index)=>{
    const cell=button('',()=>{
      if(selected.has(id))selected.delete(id);else selected.add(id);
      ui.onPicked?.(choice().map(id=>itemName(id).replace(/^[♠♥♣♦]\s*/,'')));
      paint();
    },'sq-pick');
    cell.append(el('span','',display[index]),el('b'));
    preview.append(cell);
    return {id,cell};
  });
  let targetKey;
  function calculate(){
    const saved=bars.read(),rows=saved||[],chosen=choice(),empty=chosen.length===0;
    const adding=target&&rows.find(r=>r.id===target);
    const existing=!empty&&rows.find(r=>(target===undefined||r.id===target)&&chosen.every(id=>r.fields.includes(id)));
    const length=new Set([...(adding?.fields||[]),...chosen]).size;
    const blocked=!saved?'无法读取旧的自选栏，请先核对布局。':empty?'至少选择一项。':length>6?(adding?'合并后有 ':'已选 ')+length+' 项，每条最多 6 项。':
      target&&!adding?'原自选栏已移除，请重新选择。':!existing&&adding?.locked?'这一栏已锁定，请先解锁。':
      !existing&&!target&&rows.length>=8?'已有 8 条，可加入已有栏。':'';
    const action=existing?(existing.hidden?'显示自选栏':'定位自选栏'):target?'并入已有栏':'加入自选栏';
    const signature=JSON.stringify([chosen,target,adding?.fields,existing?.id,existing?.hidden]);
    return {rows,chosen,existing,blocked,action,signature};
  }
  function showTargets(rows,existing){
    const active=target??(existing?.id||'');
    const key=JSON.stringify([rows.map(({id,locked,fields})=>[id,locked,fields]),active]);
    if(key===targetKey)return;
    targetKey=key;
    targets.hidden=!target&&!rows.length;
    const options=[['','新建一栏'],...rows.map(r=>[r.id,r.id.slice(1)+' · '+labels(r.fields)+(r.locked?'（已锁定）':'')])];
    const nodes=options.map(([id,name])=>{
      const b=button('',()=>{
        target=id;
        paint();
        targets.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
      },'sq-target');
      b.append(el('span','',name));
      b.title=name;
      pressed(b,id===active);
      return b;
    });
    targets.replaceChildren(...nodes);
  }
  function readings(){
    if(!expanded)return;
    const source=metricSource(ctx),notes=new Set();
    let longest=0;
    for(const {id,cell} of cells){
      const metric=source.metric(id);
      const record=metricOrigin(id)==='results';
      if(metric.value==='—')notes.add(record?'— '+metric.hint:metricOrigin(id)==='assets'?'— 余额待确认':'— 暂无数据');
      if(metric.value.startsWith('≤'))notes.add('≤ 未见上限');
      if(metric.warning)notes.add(record?'* 战绩记录有缺口':'* 收支记录有缺口');
      const hint=title(id)+' · '+metric.hint;
      if(cell.title!==hint)cell.title=hint;
      const string=metric.value+(metric.warning?'*':'');
      longest=Math.max(longest,string.length);
      text(cell.lastChild,string);
    }
    const columns=Math.min(capacity,longest>8?1:longest>5?2:3);
    if(preview.style.getPropertyValue('--sq-cols')!==String(columns))preview.style.setProperty('--sq-cols',String(columns));
    preview.toggleAttribute('data-long',longest>=4);
    preview.toggleAttribute('data-wide',longest>=9&&longest<=11&&labelSize<=5);
    text(message,warning||(notes.size?[...notes].join('，'):'点按统计项可调整选择。'));
  }
  function paintLocal(){
    const {rows,chosen,blocked,action,signature,existing}=calculate();
    previous=signature;
    row.toggleAttribute('data-expanded',expanded);
    detail.hidden=!expanded;
    submit.replaceChildren(glyph(action==='定位自选栏'||action==='显示自选栏'?'focus':'plus'),el('strong','',action));
    submit.title=action+' · '+labels(chosen);
    submit.disabled=!!blocked;
    const short=chosen.length===2&&chosen.every(x=>x.startsWith('ledger:'))?'元宝收支':labels(chosen);
    text(summary,expanded?chosen.length+' / 6':blocked?'请调整选择':short.length>8?chosen.length+' 项':short);
    summary.title=labels(chosen);
    if(saveNotice){
      text(saveNotice,blocked);
      saveNotice.hidden=!blocked;
    }else{
      warning=blocked;
      toggle.title=expanded?'收起自选栏预览':'预览并选择统计项';
      toggle.setAttribute('aria-label',toggle.title);
      toggle.setAttribute('aria-expanded',String(expanded));
      toggle.replaceChildren(glyph(expanded?'compact':'edit'));
    }
    if(expanded)showTargets(rows,existing);
  }
  function paint(){
    if(monitor){
      const chosen=choice();
      monitor(chosen);
      warning=!chosen.length?'至少选择一项。':chosen.length>6?'每个独立窗最多 6 项，请取消部分选择。':'';
    }
    if(!monitor||saveNotice)paintLocal();
    if(!expanded)return;
    message.toggleAttribute('data-warning',!!warning);
    for(const {id,cell} of cells)pressed(cell,selected.has(id));
    readings();
  }
  for(const key of new Set(fields.map(metricOrigin)))listen(key,readings);
  // A drag can add a field outside this row. Update the collapsed action
  // in place, leaving an expanded editor's explicit target untouched.
  if(!temporary)ui.dispose(info.layouts.subscribe(ui.guard(reason=>{
    if(!expanded&&(reason==='bars'||reason==='layout')&&info.layouts.status().key===layout.key)paintLocal();
  })));
  paint();
  return {row,temporary};
}
