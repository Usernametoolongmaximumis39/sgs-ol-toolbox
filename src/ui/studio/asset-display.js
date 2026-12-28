import {attr,hidden,label,pressed,text} from './controls.js';

export function assetDisplay(doc,onPin,drag){
  function el(tag,cls,copy){
    const n=doc.createElement(tag);
    if(cls)n.className=cls;
    if(copy!=null)n.textContent=copy;
    return n;
  }
  const root=el('section','iw-reading iw-assets'),list=el('div','iw-asset-items');
  root.dataset.kind='assets';
  const blank=el('div','iw-wait'),title=el('strong'),help=el('span');
  const note=el('p','iw-note');
  blank.append(title,help);
  root.append(blank,list,note);
  const records=new Map();
  function make(id){
    const row=el(onPin?'button':'div','iw-asset');
    const key=el('span'),name=el('span'),extra=el('small'),count=el('b'),flag=el('i');
    flag.setAttribute('aria-hidden','true');
    key.append(name,extra);row.append(flag,key,count);
    row.dataset.field=id;
    if(onPin){
      row.type='button';
      row.onclick=()=>onPin(id);
      row.setAttribute('aria-keyshortcuts','Shift+Enter');
    }
    return {row,flag,name,extra,count,release:drag?.(row,()=>id)};
  }
  function remove(id){
    const entry=records.get(id);
    entry.release?.();entry.row.remove();records.delete(id);
  }
  function destroy(){for(const id of records.keys())remove(id);}
  function reset(){for(const entry of records.values())entry.release?.cancel?.();}
  function update(data,compact=data.compact){
    const ready=data.status==='ok'&&data.cells?.length>0;
    const saved=ready?data.cells.filter(cell=>cell.marked):[];
    const shown=!ready?[]:!compact?data.cells:saved.length?saved:data.hasPinned?[]:data.cells.slice(0,3);
    const gone=ready&&!shown.length;
    root.toggleAttribute('data-compact',!!compact);
    root.toggleAttribute('data-partial',!!data.partial);
    hidden(list,!shown.length);
    hidden(blank,!list.hidden);hidden(note,list.hidden||!!compact);
    text(note,note.hidden?'':data.note);
    if(list.hidden){
      destroy();
      text(title,gone?'关注的物品当前不可用':({loading:'正在读取',error:'读取失败',unavailable:'插件暂不可用'})[data.status]||'等待游戏确认余额');
      text(help,gone?'切换到全部，可重新选择。':data.note||'');
      return;
    }
    const stale=new Set(records.keys());
    for(const [index,cell] of shown.entries()){
      const id=cell.id;
      if(!records.has(id))records.set(id,make(id));
      const {row,name,extra,count,flag}=records.get(id);
      const caption=cell.name+(cell.duplicate?' · ID '+cell.itemId:'');
      text(name,cell.name);
      text(count,cell.value);
      hidden(extra,!cell.duplicate);text(extra,extra.hidden?'':'ID '+cell.itemId);
      hidden(flag,!onPin);
      attr(row,'data-label',cell.name);
      row.toggleAttribute('data-lead',!compact&&cell.name==='元宝');
      row.toggleAttribute('data-marked',cell.marked);
      row.toggleAttribute('data-missing',cell.value==='—');
      row.toggleAttribute('data-zero',cell.value==='0');
      row.toggleAttribute('data-dense',cell.value.length>10);
      row.style.setProperty('--digits',String(cell.value.length));
      if(onPin)pressed(row,cell.marked);
      label(row,caption+' · '+cell.hint+(onPin?' · '+(cell.marked?'取消关注':'点按关注')+'，拖出或按 Shift + Enter 建栏':''));
      if(list.children[index]!==row){
        const focus=row.matches(':focus');
        list.insertBefore(row,list.children[index]||null);
        if(focus)row.focus({preventScroll:true});
      }
      stale.delete(id);
    }
    for(const id of stale)remove(id);
  }
  return {root,update,reset,destroy};
}
