import {TITLES} from './layouts.js';
import {attr,label,text} from './controls.js';

// The full count stays available in the title, the accessible name and
// the window. Never round a large balance up to the next spending threshold.
export function shortFigure(copy) {
  if(!/^\d{7,}$/.test(copy))return copy;
  const unit=copy.length>=13?12:copy.length>=9?8:4;
  const tail=copy.slice(-unit);
  return copy.slice(0,-unit)+({4:'万',8:'亿',12:'万亿'})[unit]+(/^0+$/.test(tail)?'':'+');
}

// The 248px HUD leaves roughly 96px between the title icon and controls.
// Use one short, complete statistic instead of clipping both numbers.
export function summaryLine(key,view,first) {
  if(key==='deck'){
    const who=view.self?(view.source==='both'?'合并 ':view.source+' '):'';
    return who+(view.complete?'':'≤')+view.unseen+' / '+view.total;
  }
  if(key==='results'){
    const rate=view.cells.find(row=>row.id==='results:rate')?.value;
    const played=shortFigure(first.value)+'场';
    return rate&&rate!=='—'&&played.length+rate.length<=9?played+' · '+rate:played;
  }
  if(key==='ledger'){
    const income=view.cells[1]?.value;
    return income&&first.value.length+income.length<=6?
      '支 '+first.value+'  收 '+income:'支出 '+shortFigure(first.value);
  }
  return first.name+' '+shortFigure(first.value);
}

const statusLabels={
  loading:'读取中',incomplete:'有缺口',error:'读取失败',disabled:'已关闭',
  empty:'未记录',unavailable:'不可用'
};
export function glanceValue(key,view){
  if(view.status!=='ok'){
    const missing=statusLabels[view.status]||(key==='deck'?'等开局':'待确认');
    return {value:'',caption:missing,detail:view.note||missing};
  }
  if(key==='deck'){
    const value=(view.complete?'':'≤')+view.unseen;
    const caption=view.self?(view.source==='both'?'合并':view.source+' 号'):
      view.complete?'共 '+view.total+' 张':'仅为上限';
    return {value,caption,detail:[view.label,view.caption,view.note].filter(Boolean).join(' · ')};
  }
  if(key==='results'){
    const value=view.cells.find(c=>c.id==='results:rate');
    const wins=view.cells.find(c=>c.id==='results:wins')?.value;
    const losses=view.cells.find(c=>c.id==='results:losses')?.value;
    const split=wins+'胜'+losses+'负';
    return {title:'今日胜率',value:value.value,caption:view.partial?'有缺口':value.value==='—'?'未分胜负':split.length<=6?split:'只计胜负',
      detail:[view.label,'胜率 '+value.value,value.hint].join(' · ')};
  }
  if(key==='ledger'){
    const cell=view.cells.find(c=>c.primary);
    const income=view.cells.find(c=>c.name==='收入');
    return {title:'今日支出',value:shortFigure(cell.value),caption:view.partial?'记录有缺口':income?'收 '+shortFigure(income.value):'元宝',
      detail:[...view.cells.map(c=>c.name+' '+c.value),view.note].join(' · ')};
  }
  // Keep this a balance, not the ledger's expenditure. Never silently
  // replace an unknown balance with the first confirmed unrelated item.
  const cell=view.cells.find(c=>c.name==='元宝'&&!c.duplicate);
  return {value:cell?shortFigure(cell.value):'—',caption:'元宝',
    detail:cell?.hint||'未能确认当前元宝余额'};
}

// The edge and the starter preview must agree about the unit and source.
// Use the user's own headline unless an alternative deck was selected.
export function glanceBadge(key,view){
  const v=glanceValue(key,view);
  const caption=key==='assets'&&v.value?'元宝余额':
    key==='deck'&&view.self&&v.value?(view.source==='both'?'合并未见':view.source+'号未见'):
    (v.title||TITLES[key]);
  return {caption,value:v.value?v.value+(view.partial?'*':''):v.caption,
    detail:v.detail,warning:!!(view.partial||key==='deck'&&view.status==='ok'&&!view.complete)};
}

// A quick look is also a real window launcher. Live updates must not move
// the player's pointer target, rebuild the library or steal keyboard focus.
export function glance(ui,node,key,icon){
  const {el,glyph}=ui;
  const title=el('span','st-glance-title',TITLES[key]);
  const line=el('div','st-glance-line'),value=el('strong'),art=glyph(icon);
  const caption=el('small','st-glance-caption');
  line.append(value,art);
  node.replaceChildren(title,line,caption);
  node.dataset.glance=key;
  return view=>{
    const item=glanceValue(key,view);
    // The launcher has a separate caption. Keep balance out of the expense
    // badge, shortcuts and draggable metrics when no flows were observed.
    if(key==='ledger'&&view.balance!=null&&!item.value){
      const amount=shortFigure(view.balance);
      item.caption=(amount.length<=5?'余额 ':'余 ')+amount+(view.status==='incomplete'?'*':'');
    }
    if(key==='results'&&view.status==='empty')item.caption='暂无战绩';
    text(title,item.title||TITLES[key]);
    text(value,item.value);
    text(caption,item.caption);
    node.toggleAttribute('data-empty',!item.value);
    attr(node,'data-digits',item.value.length>5?'narrow':item.value.length>3?'medium':'normal');
    label(node,TITLES[key]+' · '+item.detail+' · 点击或拖到游戏中显示');
  };
}
