import { canAlert, integer, YUANBAO } from './model.js';
import { resourceName } from './assets.js';
import { walletInterrupted } from './daily.js';
import { itemNumbers, orderRows, showFlow } from './asset-display.js';

// Keep existing controls alive across common balance and flow changes. Never
// keep a prior account's draggable element, even if it uses the same item id.
export function assetRows(ctx,ui,target,format,time) {
  const { el }=ui, nodes=new Map();
  let owner;
  const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  function make(id) {
    const item=el('article','asset'),head=el('div','asset-head'),name=el('span','name');
    const image=el('img'),tag=el('span','asset-id');
    image.alt='';image.loading='lazy';image.hidden=true;
    image.onerror=()=>{image.hidden=true;};
    tag.title='物品 ID '+id;
    head.append(image,name);
    const count=el('div','balance'),prior=el('div','asset-change muted','上次同步');
    const flow=el('div','flow'),income=el('span','income'),expense=el('span','expense');
    const change=el('div','asset-change muted');
    flow.append(income,expense);
    item.append(head,count,flow);
    if(id===YUANBAO)item.title='元宝合计含普通、绑定和限时元宝，收支仅含已观察到的通知。';
    return {item,head,image,name,tag,count,prior,flow,income,expense,change};
  }
  function render(entry,row,number,observing) {
    const {item,head,image,name,tag,count,prior,flow,income,expense,change}=entry;
    const id=Number(row.ID),live=Boolean(owner)&&integer(row.count);
    const previous=owner&&!live&&integer(row.syncedBalance?.count)?row.syncedBalance:null;
    const zeroKnown=observing&&live;
    const values=[row.name,row.icon,row.count,row.income,row.expense,row.comparison?.delta,
      previous?.at,previous?.count,number,zeroKnown];
    if(entry.values&&values.every((value,i)=>entry.values[i]===value))return;
    entry.values=values;
    if(row.icon!==entry.icon){
      entry.icon=row.icon;
      image.hidden=!row.icon;
      if(row.icon)image.src=row.icon;
      else image.removeAttribute('src');
    }
    text(name,row.name);name.title=row.name+' · ID '+id;
    if(number){
      text(tag,number);
      if(!tag.parentNode)head.append(tag);
    }else tag.remove();
    const value=format(live?row.count:previous?.count??null);
    count.toggleAttribute('data-unconfirmed',!live);
    text(count,value);
    count.style.setProperty('--amount-length',String(value.length));
    item.toggleAttribute('data-long-count',value.length>10);
    if(previous){
      prior.title=time(previous.at);
      if(!prior.parentNode)item.insertBefore(prior,flow);
    }else prior.remove();
    if(typeof ctx.ui.registerAssetOverview==='function'&&owner&&integer(row.count)){
      count.dataset.assetBalance=String(id);
      count.dataset.assetName=resourceName(id,row.name);
      count.tabIndex=0;count.setAttribute('role','group');
      count.setAttribute('aria-keyshortcuts','Alt+Enter');
      count.title='拖出或按 Alt + Enter 单独显示余额';
      count.setAttribute('aria-label',row.name+(number?'（'+id+'）':'')+' · 当前余额 '+value+' · '+count.title);
    }else if(count.hasAttribute('data-asset-balance')){
      for(const key of ['data-asset-balance','data-asset-name','tabindex','role','aria-keyshortcuts','aria-label','title'])count.removeAttribute(key);
    }
    showFlow(income,'income',owner?row.income:null,zeroKnown,format);
    showFlow(expense,'expense',owner?row.expense:null,zeroKnown,format);
    const delta=row.comparison?.delta;
    if(delta){
      text(change,'较上次 '+(delta>0?'+':'−')+format(Math.abs(delta)));
      if(!change.parentNode)item.append(change);
    }else change.remove();
  }
  return (view,numbers=itemNumbers(view.items))=>{
    if(owner!==view.who.id){nodes.clear();target.replaceChildren();owner=view.who.id;}
    const rows=[...view.items].sort((a,b)=>Number(canAlert(b.ID,b.name))-Number(canAlert(a.ID,a.name)));
    const ids=new Set(rows.map(row=>Number(row.ID)));
    const observing=Boolean(owner&&view.session&&!view.loading);
    for(const [id,entry] of nodes)if(!ids.has(id)){entry.item.remove();nodes.delete(id);}
    const ordered=[];
    for(const row of rows){
      const id=Number(row.ID);
      if(!nodes.has(id))nodes.set(id,make(id));
      const entry=nodes.get(id);
      render(entry,row,numbers.get(id),observing && !(id===YUANBAO ? walletInterrupted(view.session) : view.session.incomplete));
      ordered.push(entry.item);
    }
    orderRows(target,ordered);
  };
}
