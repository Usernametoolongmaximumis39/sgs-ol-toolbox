import {assetScope,yuanbaoScope} from './search-assets.js';
import {itemName,metricOrigin} from './metrics.js';
import {resultsScope} from './search-matches.js';
import {label,text} from './controls.js';

// A temporary window must represent a full request. Unsupported intersections,
// currencies, net values or broad requests keep their original result cards.
export function canPreview(request, items, fields) {
  if(!request || request.slot!==undefined || !fields.length)return false;
  let count=0, specific=false;
  for(const item of items){
    if(item.target==='bars')continue;
    if(item.kind==='slash'){specific=true;count++;continue;}
    if(item.kind==='deck'){
      if(item.mixed||!item.total&&!item.wanted.length)return false;
      count+=Number(item.total)+item.wanted.length;
      specific=true;
    }else if(item.kind==='assets'){
      const assets=fields.filter(id=>metricOrigin(id)==='assets');
      if(!item.directed||item.wanted.some(name=>!assets.some(id=>itemName(id)===name)))return false;
      count+=assets.length;
      specific=true;
    }else if(item.kind==='ledger'||item.kind==='results'){
      if(item.split||item.other||item.net)return false;
      count+=item.metrics.length;
      specific||=item.directed;
    }else return false;
  }
  return specific&&count===fields.length;
}

function options({monitor},{request}){
  const primary=request.top&&monitor.canTop&&!request.avoidTop?'top':'window';
  return [primary,...(monitor.canTop&&!request.avoidTop?[primary==='top'?'window':'top']:[])];
}
const kindName=kind=>kind==='top'?'置顶':'独立窗';
const kindGlyph=kind=>kind==='top'?'pin':'pop';
const fallback=({monitor},{request})=>request.top&&!monitor.canTop?'当前浏览器不支持置顶，可开独立窗。':'';

function launch(ctx,ui,layout,kind,selection,signature) {
  const {info,bars,monitor,shell}=ctx;
  if(!ui.valid()||ui.verifyAssets&&!ui.verifyAssets())return;
  if(info.layouts.sync()||layout.key!==info.layouts.status().key||layout.account!==info.owner()||
    (selection.id&&signature!==JSON.stringify(bars.read()?.find(row=>row.id===selection.id)?.fields))){
    ui.refresh();
    shell.notify('自选栏或布局已变化，请重新确认。');
    return;
  }
  // Browsers require the original user activation for a detached window.
  // Preserve the current page and never wait for data before opening it.
  const opened=ui.stay(()=>monitor.open(selection,kind));
  opened?.then(ok=>{
    if(ok&&ui.valid())ui.say(kind==='top'?'已显示置顶小窗。':'已打开独立窗，可拖到副屏。');
  });
}

export function temporaryMonitor(ctx,ui,layout,row,preview,message,choice,fields){
  const {el,glyph,button}=ui;
  const heading=el('div','sq-title'),title=el('h4'),badge=el('small','sq-badge');
  const actions=el('div','sq-actions'),why=el('p','sq-note');
  title.append(glyph('windows'),el('span','','临时窗口'));
  heading.append(title,badge);
  const openers=options(ctx,ui).map((kind,index)=>{
    const caption=kind==='top'?'置顶显示':'只开所选项';
    const b=button(caption,()=>{
      const fields=choice();
      if(fields.length&&fields.length<=6)launch(ctx,ui,layout,kind,{fields});
    },'sq-action'+(index?'':' sq-main'),kindGlyph(kind));
    b.dataset.sqMonitor=kind;
    b.title=kind==='top'?'将所选项置顶显示':'在独立窗中只看所选项';
    actions.append(b);
    return b;
  });
  preview.setAttribute('aria-label','选择临时查看的统计项');
  row.classList.add('sq-monitor');
  row.append(heading,preview,message,actions,why);
  // These notes explain every displayed reading, even when temporarily
  // deselected. A toggle must not change the height or scroll position.
  const sources=new Set(fields.map(metricOrigin));
  const lines=[fallback(ctx,ui),'不保存到布局。',sources.has('ledger')&&'元宝按日统计。',
    sources.has('deck')&&'未见牌可能在他人手中。',sources.has('results')&&resultsScope,
    sources.has('assets')&&assetScope,fields.some(id=>metricOrigin(id)==='assets'&&itemName(id)==='元宝')&&yuanbaoScope];
  why.append(...lines.filter(Boolean).map(copy=>el('span','',copy)));
  // Keep a single preview mounted while counts change. Only explicit user
  // changes to the selection affect its buttons or selected count.
  return chosen=>{
    const count=chosen.length;
    text(badge,'已选 '+count+' / 6');
    for(const b of openers)b.disabled=!count||count>6;
  };
}

export function savedMonitors(ctx,ui,content,labels){
  if(!ui.request||!ctx.monitor||!ctx.bars)return false;
  const {el,glyph,button}=ui;
  const {slot}=ui.request,layout=ctx.info.layouts.status(),bars=ctx.bars.read();
  const rows=bars?.filter(row=>slot===undefined||row.id==='b'+slot);
  const note=copy=>content.append(el('p','sq-note',copy));
  if(!bars){note('无法读取以前的自选栏，已保留原数据。');return false;}
  if(!rows.length){
    note(!bars.length?'当前布局还没有自选栏。':slot?'当前布局没有第 '+slot+' 栏。':'请指定第 1 至 8 栏中的一栏。');
    const alt=bars.length?'查看所有自选栏':'试看桃和闪';
    const query=bars.length?(ui.request.top?'自选栏置顶':'自选栏副屏'):(ui.request.top?'桃和闪置顶':'把桃和闪放到副屏');
    content.append(button(alt,()=>ui.setQuery(query),'sq-link','next'));
    return false;
  }
  const kinds=options(ctx,ui);
  note(fallback(ctx,ui)+(kinds[0]==='top'?'点选一栏置顶':'点选一栏打开独立窗')+'，内容跟随编辑。');
  if(rows.some(row=>row.fields.some(id=>metricOrigin(id)==='results')))note(resultsScope);
  if(rows.some(row=>row.fields.some(id=>metricOrigin(id)==='assets')))note(assetScope);
  for(const {id,fields} of rows){
    const buttons=el('div','sq-saved'),signature=JSON.stringify(fields);
    const caption='第 '+id.slice(1)+' 栏',summary=labels(fields);
    buttons.setAttribute('role','group');
    buttons.setAttribute('aria-label',caption);
    for(const [i,kind] of kinds.entries()){
      const b=button('',()=>launch(ctx,ui,layout,kind,{id},signature),'sq-saved-button');
      b.dataset.sqMonitor=kind;
      b.dataset.sqSlot=id;
      b.append(glyph(kindGlyph(kind)));
      if(i===0){
        const name=el('span');
        const line=el('small');
        for(const [index,field] of fields.entries()){
          const part=el('span','',labels([field])+(index+1<fields.length?' · ':''));
          line.append(part);
        }
        name.append(el('strong','',caption),line);
        b.append(name);
      }
      label(b,caption+' · '+summary+' · '+kindName(kind));
      buttons.append(b);
    }
    content.append(buttons);
  }
  return true;
}
