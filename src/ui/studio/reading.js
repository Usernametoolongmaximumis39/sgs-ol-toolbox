import {attr,hidden,text,label,pressed} from './controls.js';
import {TITLES,GROUPS,clamp} from './layouts.js';
import palette from './palette.css';
import styles from './window.css';
import prepStyles from './deck-prep.css';
import remoteStyles from './deck-remote.css';
import {createIcon} from '../icons.js';
import {resultDisplay} from './result-display.js';
import resultStyles from './result-display.css';
import {assetDisplay} from './asset-display.js';
import assetStyles from './asset-display.css';

export const windowStyles=palette+styles+resultStyles+assetStyles;
export function viewFor(ctx,key,data=ctx.info.read(key),item=ctx.info.layouts.get(key)) {
  const value=ctx.reading(key,data,item);
  const {status,complete,source,self,partial,total,unseen}=data;
  if (key==='deck'&&status==='ok') {
    // Some early trial layouts used unqualified names. Keep their order until edited.
    const pins=item.favorites.map(f=>!f.includes(':')?'name:'+f:f);
    const rank=cell=>pins.indexOf(item.group+':'+cell.name);
    for(const cell of value.cells) cell.marked=rank(cell)>=0;
    value.cells.sort((a,b)=>(rank(a)<0?99:rank(a))-(rank(b)<0?99:rank(b)));
  }
  return {...value,status,complete,source,self,partial,total,unseen,group:item.group,compact:item.compact};
}

export function display(doc,key,onPin,drag) {
  if(key==='results')return resultDisplay(doc,drag);
  if(key==='assets')return assetDisplay(doc,onPin,drag);
  const create=(tag,cls,copy)=>{
    const node=doc.createElement(tag);
    node.className=cls;
    if(copy!=null)node.textContent=copy;
    return node;
  };
  const deck=key==='deck';
  const root=create('section','iw-reading');
  const head=create('div','iw-summary'), total=create('b',''),from=create('span','');
  const meter=create('div','iw-meter'),level=create('i','');
  const caption=create('p','iw-caption'),grid=create('div','iw-list'),note=create('p','iw-note');
  const count=create('span'),until=create('span');
  const empty=create('div','iw-wait'),title=create('strong',''),description=create('span','');
  const art=create('div','iw-art');
  art.setAttribute('aria-hidden','true');
  for (let i=0;i<3;i++) art.append(create('i',''));
  empty.append(art,title,description);
  head.append(from,total);meter.append(level);
  root.append(empty,head,meter,caption,grid,note);
  root.dataset.kind=key;
  let reference;
  const dragHandlers=new Map();
  const reset=()=>{
    reference=undefined;
    for(const handler of dragHandlers.values())handler?.cancel?.();
  };
  function remove(node){
    dragHandlers.get(node)?.();
    dragHandlers.delete(node);
    node.remove();
  }
  const destroy=()=>{for(const node of [...grid.children])remove(node);};
  function update(value,compact=value.compact) {
    const waiting=value.status!=='ok',partial=deck?!value.complete:value.partial;
    root.toggleAttribute('data-compact',!!compact);
    root.toggleAttribute('data-partial',!waiting&&!!partial);
    attr(root,'data-group',value.group);
    hidden(empty,!waiting);
    hidden(head,waiting||compact||!deck);
    hidden(meter,waiting||compact||!deck);
    hidden(grid,waiting);
    hidden(note,waiting||compact&&!partial);
    hidden(caption,waiting||compact&&!value.self);
    if(waiting) {
      reset();
      const unknown=value.status==='unknown';
      text(title,unknown&&deck?'等待开局':({disabled:'牌堆统计已关闭',unavailable:'插件暂不可用',empty:'今天还没有记录',incomplete:'记录不完整',loading:'读取中…',error:'读取失败'})[value.status]||'等待账号信息');
      text(description,unknown&&deck?'收到本局牌表后自动更新':value.note);
      destroy();text(from,'');text(total,'');text(note,'');text(caption,'');
      if(!deck){caption.removeAttribute('title');text(count,'');text(until,'');}
      level.style.width='0%';
      return;
    }
    if (deck) {
      text(from,value.self?(value.source==='both'?'合并':value.source+' 号')+'未见':'本号未见');
      text(total,(partial?'≤':'')+value.unseen+' / '+value.total);
      const ratio=value.total?value.unseen/value.total:0;
      level.style.width=clamp(ratio)*100+'%';
      text(caption,value.self?value.caption:'');
      text(note,partial?'记录不全，≤ 表示上限，可能含他人手牌。':'可能含他人手牌，子类已计入总数。');
    } else {
      text(from,'');text(total,'');
      if(!count.parentNode)caption.append(count,until);
      text(count,value.label);
      text(until,value.caption.replace(/^.*至 (\d{2}:\d{2}) · 北京时间$/,'截至北京时间 $1'));
      attr(caption,'title',value.caption);
      text(note,partial?'记录有缺口，仅汇总已有变动。':'');
      attr(grid,'aria-label','所有元宝合计，收入与支出分开统计');
    }
    const cells=value.cells;
    const selected=cells.filter(row=>row.marked);
    let shown=deck&&compact?(selected.length?selected:cells.slice(0,value.group==='suit'?4:3)):cells;
    // A click changes the pin, not the hit target under the pointer. Apply
    // the new priority order when the player next opens this group or enters
    // the focused view. Remote read-only screens can reorder immediately.
    if(onPin&&!compact){
      const rows=new Map(cells.map(row=>[row.name,row]));
      if(reference?.group===value.group&&reference.order.length===rows.size&&reference.order.every(k=>rows.has(k))){
        shown=reference.order.map(k=>rows.get(k));
      }else {
        const featured=selected.length?selected:value.group==='name'?cells.slice(0,3):[];
        reference={group:value.group,order:cells.map(row=>row.name),featured:new Set(featured.map(row=>row.name))};
      }
    }else reference=undefined;
    grid.style.setProperty('--cols',String(deck?(shown.length===4&&value.group==='suit'&&!compact?2:Math.min(value.group==='suit'?4:3,shown.length)||1):2));
    grid.toggleAttribute('data-wide',deck&&shown.length>=6);
    // The first row is a fixed set of targets while a player marks cards.
    // Base its geometry on the visible order, never on a live count.
    const leading=reference?reference.featured.size:selected.length||((value.group==='name')?Math.min(shown.length,3):0);
    attr(grid,'data-leading',leading);
    // Distribute the last four favorites over two complete rows when
    // groups of three would leave one large card beside an unrelated row.
    const pairs=leading%3===2?2:leading>3&&leading%3===1?4:0;
    const live=new Map([...grid.children].map(n=>[n.dataset.label,n]));
    for (const [i,row] of shown.entries()) {
      const name=String(row.name),interactive=deck&&onPin;
      let node=live.get(name);
      if (!node) {
        node=create(interactive?'button':'div','iw-cell');
        node.dataset.label=name;
        node.toggleAttribute('data-long',Array.from(name).length+(row.sub?0.4:0)>4);
        node.append(create('span','',name),create('b',''));
        if (interactive) {node.type='button';node.onclick=()=>onPin(name);}
        if (drag) {
          if(!interactive){node.tabIndex=0;node.setAttribute('role','group');}
          node.setAttribute('aria-keyshortcuts','Shift+Enter');
          dragHandlers.set(node,drag(node,()=>deck?root.dataset.group+':'+name:'ledger:'+(name==='收入'?'income':'expense')));
        }
      }
      text(node.lastChild,String(row.value));
      node.toggleAttribute('data-priority',reference?reference.featured.has(name):!!row.marked||deck&&i<3&&value.group==='name'&&!selected.length);
      node.toggleAttribute('data-paired',deck&&value.group==='name'&&i<leading&&i>=leading-pairs);
      node.toggleAttribute('data-marked',!!row.marked);
      node.toggleAttribute('data-sub',!!row.sub);
      node.toggleAttribute('data-zero',/^≤?0$/.test(row.value));
      node.style.setProperty('--digits',String(String(row.value).length));
      if (deck) {
        node.style.setProperty('--ratio',100*clamp(Number(String(row.value).replace('≤',''))/(row.total||1))+'%');
        if (interactive) {
          label(node,name+' · 未见 '+row.value+' / '+row.total+' 张 · '+(row.marked?'取消关注':'优先显示')+'，拖出或按 Shift + Enter 建栏');
          pressed(node,row.marked);
        } else attr(node,'title',name+' · 开局 '+row.total+' 张');
      } else if(drag)label(node,'今日全部元宝'+name+' '+row.value+'，拖出或按 Shift + Enter 建栏');
      if (grid.children[i]!==node) {
        const focus=node.matches(':focus');
        grid.insertBefore(node,grid.children[i]||null);
        if(focus)node.focus({preventScroll:true});
      }
      live.delete(name);
    }
    for(const stale of live.values())remove(stale);
  }
  return {root,update,reset,destroy};
}

export function applyTheme(host,themes,shell) {
  const tokens=themes.current?.tokens||{};
  for(const key of ['bg2','accent2','backdrop','card','compact'])if(!tokens[key])host.style.removeProperty('--sgs-'+key);
  for (const [k,v] of Object.entries(tokens)) if(host.style.getPropertyValue('--sgs-'+k)!==v)host.style.setProperty('--sgs-'+k,v);
  const scheme=tokens.scheme||shell.host.dataset.themeScheme||'dark';
  if(host.dataset.themeScheme!==scheme)host.dataset.themeScheme=scheme;
  host.style.setProperty('--sgs-font-offset',shell.host.style.getPropertyValue('--sgs-font-offset')||'0px');
}

// Only the pre-game picker can edit preferences. No game actions, account
// identifiers, HTML from data sources, or window.opener reach this display.
export function renderDocument(target,key,themes,shell,pip,read,prep) {
  const doc=target.document;
  if (!pip&&target.location.href!=='about:blank')throw Error('窗口已切换');
  if (!pip)target.opener=null;
  doc.title=TITLES[key]+' · 三国杀 OL 工具箱';
  doc.documentElement.lang='zh-CN';
  const style=doc.createElement('style');
  style.textContent=windowStyles+(prep?prepStyles+remoteStyles:'');
  doc.head.append(style);
  doc.body.className=prep?'st-remote iw-deck-remote':'st-remote';
  const head=doc.createElement('header'),name=doc.createElement('h1'),badge=doc.createElement('span'),toggle=doc.createElement('button');
  name.textContent=TITLES[key];badge.textContent='只读';
  const reading=display(doc,key);
  const groups=doc.createElement('div');
  groups.className='qd-segments';
  groups.setAttribute('role','group');
  groups.setAttribute('aria-label','独立窗统计方式');
  let compact=false,current,group='',scale=0,unmount;
  const zoom=doc.createElement('button');
  zoom.type='button';zoom.textContent='A+';
  label(zoom,'放大显示，仅此窗口');
  zoom.onclick=()=>{
    scale=(scale+1)%3;
    if(scale)doc.body.dataset.zoom=scale;else delete doc.body.dataset.zoom;
    zoom.textContent=['A+','A++','1×'][scale];
    label(zoom,scale===2?'恢复原始字号':'放大显示，仅此窗口');
  };
  const options=[['','跟随'],...GROUPS];
  for(const [id,name] of options) {
    const option=doc.createElement('button');
    option.type='button';option.textContent=name;
    option.title=id?'仅调整这个窗口的分组':'跟随主页面的分组';
    option.onclick=()=>{group=id;paint();};
    groups.append(option);
  }
  toggle.type='button';
  toggle.onclick=()=>{compact=!compact;paint();};
  function paint(){
    if(!current)return;
    const view=group?read(group):current;
    if(!view)return;
    text(toggle,compact?'看全部':'只看重点');
    toggle.hidden=key==='ledger'||current.status!=='ok';
    pressed(toggle,compact);
    const preparing=prep&&current.status==='unknown'&&prep.valid();
    if(prep){
      text(badge,preparing?'待开局':view.status==='ok'?view.complete?'局中':'记录不全':'暂停');
      badge.toggleAttribute('data-live',view.status==='ok'&&!!view.complete);
      doc.body.toggleAttribute('data-preparing',preparing);
      if(preparing&&!unmount){
        unmount=prep.mount(reading.root,{valid:()=>current?.status==='unknown'&&prep.valid(),group:id=>{group=id;}});
        doc.documentElement.scrollTop=0;
      }else if(!preparing&&unmount){
        unmount();unmount=undefined;
        doc.documentElement.scrollTop=0;
      }
    }
    groups.hidden=key!=='deck'||compact||current.status!=='ok';
    for(const [i,option] of [...groups.children].entries())pressed(option,options[i][0]===group);
    reading.update(view,compact);
  }
  head.append(name,badge,zoom,toggle);
  if(prep)head.prepend(createIcon(doc,'cards'));
  doc.body.replaceChildren(head,groups,reading.root);
  const render=value=>{
    if(target.closed||target.document!==doc||!reading.root.isConnected)throw Error('窗口已关闭');
    applyTheme(doc.body,themes,shell);
    current=value;paint();
  };
  render.clear=()=>{
    // A window can remain open for a frame while the browser processes
    // close(), or refuse to close at all. Never edit a navigated document.
    current=undefined;
    unmount?.();unmount=undefined;
    if(target.closed||target.document!==doc||!reading.root.isConnected)return;
    reading.destroy();
    doc.title='信息窗';
    const closed=doc.createElement('p');
    closed.textContent='此信息窗已关闭。';
    doc.body.replaceChildren(closed);
  };
  return render;
}
