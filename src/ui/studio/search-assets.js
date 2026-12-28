import {assetField,assetMetric,assetNotes,validAsset} from './asset-summary.js';
import {text} from './controls.js';
import {balanceTarget} from './search-focus.js';

export const assetScope='本号以当前游戏余额为准。';
export const yuanbaoScope='含普通、绑定和限时元宝。';

// Never invent an id for a missing or seasonal asset. The search may show
// a placeholder, but no drag or saved reference is created for that row.
export function matchedAssets(data,item){
  if(data?.status!=='ok')return [];
  const valid=(data.items||[]).filter(row=>Number.isSafeInteger(row?.id)&&validAsset(assetField(row)));
  const unique=[...new Map(valid.map(row=>[assetField(row),row])).values()];
  if(!item.wanted.length)return unique;
  return item.wanted.flatMap(name=>{
    const list=unique.filter(row=>row.name===name).sort((a,b)=>a.id-b.id);
    return list.length?list:[{name}];
  });
}

export function assetFields(info,item){
  if(!info.has('assets')||!item.directed&&!item.bar)return [];
  const rows=matchedAssets(info.read('assets'),item);
  if(rows.some(r=>!r.id))return [];
  return rows.map(assetField);
}

export function assetsAnswer({ctx,item,live,badge,tool,page,valid,say,listen,el,drag,visit,refresh}){
  const {info}=ctx;
  const grid=el('div','sq-cards'),scope=el('p','sq-note'),note=el('p','sq-caution');
  const entries=[];
  let previous,shape,single;
  const details=tool('今日流水',()=>{
    const data=info.read('assets');
    const current=matchedAssets(data,item);
    const id=item.directed&&current.length===1?current[0].id:undefined;
    if(!valid())return;
    if(data.status!=='ok'||id!==single||shape!==signature(current)){refresh();return;}
    if(!info.assets(page.owner,id)){say('暂时无法打开，请确认账号与账本状态。');return;}
    page.close(false);
  },'next');
  tool('前往账本',()=>{
    const current=matchedAssets(info.read('assets'),item);
    if(!valid())return;
    if(shape!==signature(current)){refresh();return;}
    visit('ledger','info',balanceTarget(single));
  },'next');
  live.append(grid,note,scope);
  const signature=rows=>JSON.stringify(rows.map(row=>[row.id,row.name]));

  function entry(row,duplicate){
    const node=el('div','sq-count-cell'),value=el('strong');
    node.append(el('span','',row.name),value);
    if(duplicate)node.append(el('small','','ID '+row.id));
    const field=row.id?assetField(row):undefined;
    if(field)node.dataset.asset=field;
    grid.append(node);
    return {node,value,field,duplicate};
  }
  function update(){
    const data=info.read('assets');
    if(!valid())return;
    const rows=matchedAssets(data,item),next=signature(rows);
    const token=JSON.stringify([next,data.status,rows.map(row=>row.count)]);
    if(previous===token)return;
    previous=token;
    // Quantities update in place. Only a change of actual item identifiers
    // can require a different picker, never an ordinary balance update.
    if(shape!==undefined&&shape!==next){refresh();return;}
    shape=next;
    const ready=data.status==='ok';
    single=item.directed&&rows.length===1?rows[0].id:undefined;
    details.hidden=!ready||item.directed&&!single;
    if(!entries.length){
      for(const row of rows)entries.push(entry(row,rows.filter(other=>other.name===row.name).length>1));
    }
    grid.hidden=!entries.length;
    const list=rows.length>2||entries.some(entry=>entry.duplicate)||rows.length>1&&rows.some(row=>String(row.count).length>6);
    grid.toggleAttribute('data-assets-list',list);
    const columns=rows.length<=1||list?'1':'2';
    if(grid.style.getPropertyValue('--sq-cols')!==columns)grid.style.setProperty('--sq-cols',columns);
    let missing=false,unknown=false;
    for(const {node,field,value} of entries){
      const metric=field&&assetMetric(field,data);
      const label=metric?.value||'—';
      missing||=!field;
      unknown||=!!field&&label==='—';
      text(value,label);
      node.toggleAttribute('data-wide',label.length>=8);
      node.toggleAttribute('data-long',label.length>=13);
      node.toggleAttribute('data-six',columns==='2'&&label.length===6);
      if(metric&&label!=='—'&&drag)drag.assign(node,field,metric.hint);
      else{
        drag?.remove(node);
        const hint=metric?.hint||'本号当前账本没有列出此项';
        if(node.title!==hint)node.title=hint;
      }
    }
    text(badge,item.directed?'本号':'');
    const message=!ready?assetNotes[data.status]||'暂时无法读取余额。':
      !entries.length?'尚未读到本号的资产。':
      missing?'— 表示账本未列出或游戏尚未确认。':
      unknown?'— 表示游戏尚未确认数量。':'';
    note.hidden=!message;
    note.className=ready&&(unknown||missing)||data.status==='error'?'sq-caution':'sq-note';
    text(note,message);
    text(scope,assetScope+(rows.some(row=>row.name==='元宝')?yuanbaoScope:''));
  }
  listen('assets',update);
  update();
}
