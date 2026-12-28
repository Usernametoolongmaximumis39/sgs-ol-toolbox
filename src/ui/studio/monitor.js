import palette from './palette.css';
import styles from './monitor.css';
import {applyTheme} from './reading.js';
import {validField,metricSource,metricOrigin,fieldNames} from './metrics.js';
import {label, pressed, text} from './controls.js';

const isDeck = id => metricOrigin(id)==='deck';
const slots = count => count <= 2 ? count : count === 4 ? 2 : 3;
const isValid = fields => Array.isArray(fields) && fields.length > 0 && fields.length <= 6
  && new Set(fields).size === fields.length && fields.every(validField);

// Build a new read-only view from primitive readings. Never transplant game
// elements or plugin actions into a secondary browsing context.
function monitorPage(ctx, target, pip, linked) {
  const {themes,shell} = ctx;
  if (!pip && target.location.href !== 'about:blank') throw Error('窗口已切换');
  if (!pip) target.opener = null;
  const doc=target.document;
  doc.documentElement.lang='zh-CN';
  const el=(tag,name)=>{
    const node=doc.createElement(tag);
    if(name)node.textContent=name;
    return node;
  };
  const style=el('style',palette+styles);
  doc.head.append(style);
  const page=doc.body;
  page.className='st-remote st-monitor';
  const head=el('header'), title=el('h1','自选栏'), scale=el('button','A+'), density=el('button','紧凑');
  const linkedState=el('span',linked?'跟随编辑':'临时');
  linkedState.title=linked?'与当前布局的自选栏同步，切换布局时关闭':'临时查看，关闭后不会保留';
  title.append(linkedState);
  let zoom=0, slim=false;
  label(scale,'放大显示，仅此窗口');
  label(density,'紧凑显示，仅此窗口');
  pressed(density,false);
  scale.type=density.type='button';
  scale.onclick=()=>{
    zoom=(zoom+1)%3;
    page.dataset.zoom=zoom;
    text(scale,['A+','A++','1×'][zoom]);
    label(scale,zoom===2?'恢复原始字号':'放大显示，仅此窗口');
  };
  density.onclick=()=>{
    slim=!slim;
    page.toggleAttribute('data-slim',slim);
    text(density,slim?'详细':'紧凑');
    label(density,(slim?'详细':'紧凑')+'显示，仅此窗口');
    pressed(density,slim);
    fit();
  };
  const body=el('main'), foot=el('footer');
  const deckNote=el('p'), ledgerNote=el('p'), resultNote=el('p'), missing=el('p');
  foot.append(deckNote,ledgerNote,resultNote,missing);
  head.append(title,scale,density);
  page.replaceChildren(head,body,foot);
  let signature, amount=4;
  function fit() {
    const count=body.childElementCount;
    if(!count)return;
    const gap=slim?5:target.innerWidth>=560?10:7;
    const minimum=slim?Math.max(64,amount*9+14):Math.max(96,amount*9+24);
    const available=Math.max(1,Math.floor((body.clientWidth+gap)/(minimum+gap)));
    let columns=Math.min(available,slim?count:slots(count));
    // A five-plus-one split leaves the last number floating alone. Spread
    // across even rows when the whole strip doesn't fit on one line.
    columns=Math.ceil(count/Math.ceil(count/columns));
    body.style.setProperty('--cols',String(columns));
  }
  target.addEventListener('resize',fit);
  function cell(field,name) {
    const node=el('section');
    node.dataset.field=field;
    node.dataset.kind=isDeck(field)?'deck':field.split(':')[1];
    node.append(el('h2',name),el('b'),el('small'),el('i'));
    return node;
  }
  const note=(node,copy,warn=false)=>{
    node.hidden=!copy;
    node.toggleAttribute('data-warning',warn);
    text(node,copy);
  };
  function render(metrics) {
    if (target.closed || target.document!==doc || !body.isConnected) throw Error('窗口已关闭');
    applyTheme(page,themes,shell);
    const ids=metrics.map(row=>row.id),token=JSON.stringify(ids);
    const fresh=signature!==token;
    if (fresh) {
      signature=token;
      const names=fieldNames(ids);
      doc.title=names.join(' · ')+' · 自选栏';
      body.replaceChildren(...ids.map((id,i)=>cell(id,names[i])));
    }
    const decks=metrics.filter(m=>isDeck(m.id));
    const ledger=metrics.filter(m=>m.id.startsWith('ledger:'));
    const results=metrics.filter(m=>m.id.startsWith('results:'));
    // Reserve room for a long balance even when its starting value is zero.
    // Widen the track as a unit instead of breaking a number across lines.
    const digits=Math.max(ledger.length||metrics.some(m=>m.id.startsWith('assets:'))?9:4,...metrics.map(m=>m.value.length+Number(m.warning)));
    if(fresh||amount!==digits){amount=digits;fit();}
    const limited=decks.some(m=>m.value.startsWith('≤'));
    const gap=ledger.some(m=>m.warning);
    note(deckNote,!decks.length?'':limited?'记录不全，≤ 表示上限。未见牌可能在他人手中。':'未见牌可能在他人手中。',limited);
    note(ledgerNote,!ledger.length?'':gap?'* 今日元宝记录有缺口，仅汇总已有变动。':'今日元宝仅含已记录的收支。',gap);
    const partial=results.some(m=>m.warning);
    note(resultNote,!results.length?'':(partial?'* 仅已有记录。':'')+'按北京时间开局日统计，平局和未知不计入胜率。',partial);
    const unknown=metrics.filter(m=>m.value==='—');
    note(missing,[...new Set(unknown.map(m=>m.hint))].join(' '));
    missing.toggleAttribute('data-status',!!unknown.length);
    for(const [index,node] of [...body.children].entries()) {
      const m=metrics[index];
      const [,value,caption,level]=node.children;
      text(value,m.value+(m.warning?'*':''));
      node.style.setProperty('--digits',String(value.textContent.length));
      node.title=m.hint;
      node.setAttribute('aria-label',m.name+' · '+m.hint);
      node.toggleAttribute('data-zero',/^(?:≤)?0$/.test(m.value));
      node.toggleAttribute('data-unknown',m.value==='—');
      const source=m.source||'本号';
      caption.toggleAttribute('data-required',!!m.source&&source!=='本号');
      text(caption,isDeck(m.id)?m.total!=null?(source==='本号'?'':source+' · ')+'共 '+m.total+' 张':'未见牌'
        :m.id==='core:slash'?'本回合剩余':m.id.startsWith('results:')?'今日战绩':m.id.startsWith('assets:')?'当前余额':'今日元宝');
      level.hidden=!m.total;
      if(m.total)level.style.setProperty('--portion',String(Math.min(100,100*m.unseen/m.total))+'%');
    }
  }
  return {render,clear(){
    target.removeEventListener('resize',fit);
    // If the platform refuses a scripted close, do not leave a stale balance.
    if (body.isConnected) {
      doc.title='自选栏';
      page.replaceChildren(el('p','此自选栏已关闭。'));
    }
  }};
}

export function createMonitor(ctx, changed) {
  const {win,scope,info,bars,shell}=ctx;
  const canTop=typeof win.documentPictureInPicture?.requestWindow==='function';
  const entries=new Map(), opening=new Map();
  let slash, heartbeat;
  const keyFor=({id,fields})=>id||'preview:'+JSON.stringify(fields);
  function values(entry) {
    if (!entry || scope.closed || entry.account!==info.owner()) return null;
    const status=info.layouts.status();
    if(status.account!==entry.account) return null;
    if(!entry.id)return entry.fields;
    if(entry.layout!==status.key)return null;
    const fields=bars.read()?.find(r=>r.id===entry.id)?.fields;
    return isValid(fields)?fields:null;
  }
  function watch(){
    const needsSlash=[...entries.values()].some(entry=>entry.fields.includes('core:slash'));
    if(needsSlash&&!slash){
      const node=shell.shadow.querySelector('[data-slash]');
      if(node){
        slash=new win.MutationObserver(()=>refresh('core','data'));
        slash.observe(node,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['aria-label']});
      }
    }
    if(!needsSlash&&slash){slash.disconnect();slash=undefined;}
    if(entries.size&&heartbeat==null){
      heartbeat=win.setInterval(()=>{
        for(const entry of [...entries.values()])if(!values(entry)||entry.target.closed)close(entry.key);
      },1500);
    }
    if(!entries.size&&heartbeat!=null){win.clearInterval(heartbeat);heartbeat=undefined;}
  }
  function discard(entry) {
    if (!entry) return;
    try { entry.page?.clear(); } catch {}
    try { entry.target?.close(); } catch {}
  }
  function close(key) {
    const entry=entries.get(key);
    opening.delete(key);
    if (!entry) return;
    entries.delete(key);
    discard(entry);
    watch();
    if(!scope.closed)changed(null,'monitor');
  }
  function closeAll() {
    opening.clear();
    for(const key of [...entries.keys()])close(key);
  }
  function paint(entry,fields,source,force) {
    const metrics=fields.map(source.metric);
    const token=JSON.stringify(metrics);
    if (!force&&token===entry.token) return;
    entry.page.render(metrics);
    entry.token=token;
    entry.fields=fields.slice();
  }
  function refresh(key,reason) {
    if(reason==='account'){closeAll();return;}
    for(const [id,entry] of opening)if(!values(entry))opening.delete(id);
    if(!entries.size)return;
    const source=metricSource(ctx);
    for(const entry of [...entries.values()]){
      const fields=values(entry);
      if(!fields||entry.target.closed){close(entry.key);continue;}
      if(key&&reason==='data'&&!fields.some(id=>key===metricOrigin(id)))continue;
      try{paint(entry,fields,source,reason==='style');}catch{close(entry.key);}
    }
    watch();
  }
  async function open(selection={},kind='window'){
    if(scope.closed||info.layouts.sync()||!selection||!['window','top'].includes(kind))return false;
    const {id}=selection;
    const fields=id?bars.read()?.find(r=>r.id===id)?.fields:selection.fields;
    if(!isValid(fields))return false;
    if(kind==='top'&&!canTop){shell.notify('浏览器不支持置顶，可以打开独立窗。');return false;}
    const key=keyFor({id,fields});
    if(opening.has(key))return false;
    const old=entries.get(key);
    if(old&&old.kind===kind&&values(old)){
      try{
        if(!old.target.closed&&old.target.document===old.doc){old.target.focus();return true;}
      }catch{}
      close(key);
    }
    const entry={key,id,kind,fields:fields.slice(),account:info.owner(),layout:info.layouts.status().key};
    opening.set(key,entry);
    const width=Math.max(240,slots(fields.length)*109+28),height=118+Math.ceil(fields.length/slots(fields.length))*100;
    try{
      // Stay within the original click. Popup blockers will reject a delayed request.
      const target=kind==='top'?await win.documentPictureInPicture.requestWindow({width,height})
        :win.open('','_blank','popup,width='+width+',height='+height+',resizable=yes,scrollbars=yes');
      if(!target||target===win)throw Error('未获准开窗');
      entry.target=target;
      if(opening.get(key)!==entry||!values(entry)){discard(entry);return false;}
      entry.doc=target.document;
      entry.page=monitorPage(ctx,target,kind==='top',!!id);
      paint(entry,values(entry),metricSource(ctx),true);
      entries.set(key,entry);
      target.addEventListener('pagehide',()=>{if(entries.get(key)===entry)close(key);},{once:true});
      discard(old);
      watch();
      changed(null,'monitor');
      return true;
    }catch{
      if(entries.get(key)===entry)entries.delete(key);
      discard(entry);
      if(opening.get(key)===entry&&!scope.closed)shell.notify(kind==='top'?'置顶未获允许，可改用独立窗。':'浏览器未允许弹窗，请允许后重试。');
      return false;
    }finally{
      if(opening.get(key)===entry)opening.delete(key);
    }
  }
  scope.add(info.subscribe(refresh));
  scope.listen(win,'pagehide',closeAll);
  scope.add(closeAll);
  return {open,close,closeAll,canTop,restyle:()=>refresh(null,'style'),
    kind:id=>entries.get(id)?.kind, has:id=>entries.has(id)};
}
