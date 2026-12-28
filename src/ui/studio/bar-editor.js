import {arrows,label,pressed,text} from './controls.js';
import {metricSource,itemName,fieldNames,GROUP_NAMES} from './metrics.js';
import {GROUPS} from './layouts.js';
import {deckFields} from './deck-choices.js';
import {shortFigure} from './glance.js';

// Coordinates aren't part of the edit. Repositioning this bar or another
// one shouldn't discard a draft or restore an old position on save.
const contents=row=>JSON.stringify(row?[row.id,row.fields,!!row.stack,!!row.slim,!!row.locked,!!row.hidden]:null);

export function barEditor(ctx,root,page) {
  const {bars,ui,shell,info,monitor}=ctx;
  const {el,button,icon,action,toggle,segments}=ui;
  const valid=()=>page.live()&&!info.layouts.syncLatest();
  let edit=page.args?.edit||'',group='common',fields=[],stack=false,slim=true,locked=false;
  let activeKey='',snapshot='',choicesToken='',styleToken='',selection=-1;
  let saving=false,recovered=false,back;
  const help=el('p','qd-small','从局内信息窗拖出数字，或在这里选几项拼成一条。');
  const list=el('div','st-bar-list'),builder=el('div','st-builder');
  const add=action('新建自选栏','plus',()=>begin(),'st-new');
  const quick=el('div','st-bar-quick');
  quick.append(action('闪 · 桃 · 杀','cards',()=>{if(valid())bars.add(['name:闪','name:桃','name:杀']);}),action('今日收支','ledger',()=>{if(valid())bars.add(['ledger:expense','ledger:income']);}));
  const preview=el('div','st-bar-draft');
  preview.setAttribute('role','group');
  preview.setAttribute('aria-label','已选数字，拖动或按方向键调整顺序');
  const title=el('strong'),header=el('div','st-bar-head'),cancel=icon('取消编辑','close',()=>finish());
  header.append(title,cancel);
  const groups=[['common','常用'],...GROUPS,['results','战绩'],['assets','余额']];
  const modes=segments('选择统计范围',groups,group,v=>{group=v;paint();});
  modes.classList.add('st-metric-groups');
  const choices=el('div','st-field-choices');
  const controls=el('div','st-field-controls'),fieldName=el('span'),position=el('small');
  position.setAttribute('aria-live','polite');
  const shift=d=>{
    if(selection<0||selection+d<0||selection+d>=fields.length||!d){paint();return;}
    fields.splice(selection+d,0,...fields.splice(selection,1));
    selection+=d;paint();
  };
  const prev=icon('前移一位','back',()=>shift(-1)),next=icon('后移一位','next',()=>shift(1));
  const discard=icon('移除此项','trash',()=>{
    if(selection<0)return;
    const focus=discard.matches(':focus-visible');
    fields.splice(selection,1);selection=Math.min(selection,fields.length-1);paint();
    if(focus&&selection<0)modes.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  });
  controls.append(fieldName,position,prev,next,discard);
  const style=segments('排列方式',[['line','横排'],['slim','紧凑'],['stack','竖排']],'slim',v=>{
    stack=v==='stack';slim=v==='slim';paint();
  });
  style.classList.add('st-bar-arrange');
  const lock=toggle('锁定位置',false,v=>{locked=v;});
  const commit=button('',()=>{
    if(!valid())return;
    const id=edit;
    if(!id||!fields.length)return;
    saving=true;
    try{
      if(id==='new'){
        if(!bars.add(fields,undefined,undefined,{stack,slim,locked}))return;
      }else if(!bars.update(id,{fields:[...fields],stack,slim,locked,hidden:false}))return;
    }finally{saving=false;}
    finish(id==='new'?bars.read()?.at(-1)?.id:id);
  },'qd-primary');
  const remove=button('删除此栏',()=>{
    if(!valid()||!edit||edit==='new')return;
    saving=true;
    try{if(bars.remove(edit)){finish();shell.notify('已删除，可点上方撤销恢复。');}}
    finally{saving=false;}
  });
  const submit=el('div','st-bar-submit');
  submit.append(commit,remove);
  const screens=el('div','st-bar-screens');
  function display(kind){
    if(!monitor||!valid()||!fields.length)return;
    const row=bars.read()?.find(r=>r.id===edit);
    const linked=row&&JSON.stringify(row.fields)===JSON.stringify(fields);
    return monitor.open(linked?{id:row.id}:{fields:fields.slice()},kind);
  }
  const open=action('独立窗','pop',()=>display('window'));
  const top=action('置顶','pin',()=>display('top'));
  const close=icon('关闭此栏的独立窗','close',()=>{if(valid()&&edit!=='new')monitor?.close(edit);});
  screens.append(open,top,close);
  const about=el('p','qd-small st-screen-note');
  top.hidden=!monitor?.canTop;
  const foot=el('p','qd-small','未见牌可能在他人手中，≤ 是上限。元宝为今天已记录的全部收支，* 表示记录不全。— 表示未知。');
  const warning=el('p','qd-small st-draft-warning','原栏已更改。可将当前选择另存为新栏。');
  warning.setAttribute('role','status');
  const pane=el('div','st-builder-body');
  const layoutName=el('span','st-builder-layout');
  title.after(layoutName);
  pane.append(header,warning,preview,controls,modes,choices,style,lock);
  if(monitor)pane.append(screens,about);
  pane.append(foot.cloneNode(true));
  builder.append(pane,submit);
  root.append(list,add,help,quick,builder,foot);
  const releases=[];
  let target;
  function resetDrop(){
    if(target)delete target.dataset.drop;
    target=null;text(position,'');
  }
  function release(){
    for(const stop of releases.splice(0))stop();
    for(const b of preview.children)delete b.dataset.moving;
    resetDrop();
  }
  // The six slots stay put until release. Dropping on an empty slot
  // means "put last", never create a hole or a duplicate field.
  function dropAt(e){
    const hit=preview.getRootNode().elementFromPoint?.(e.clientX,e.clientY)?.closest('.st-bar-draft > *');
    if(!hit||hit.parentElement!==preview)return -1;
    return Math.min(fields.length-1,[...preview.children].indexOf(hit));
  }
  function sortCell(cell,i){
    cell.setAttribute('aria-keyshortcuts','ArrowLeft ArrowRight ArrowUp ArrowDown Home End');
    cell.onkeydown=e=>{
      if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
      const d=arrows(e,1),edge=e.key==='Home'?0:e.key==='End'?fields.length-1:null;
      if(!d&&edge===null||!cell.isConnected||!valid())return;
      e.preventDefault();e.stopPropagation();
      selection=i;
      shift(d?d[0]||d[1]*3:edge-i);
      preview.children[selection]?.focus({preventScroll:true});
    };
    releases.push(ctx.bindDrag({node:cell,handle:true,keyHandle:false,nativePan:true,
      onStart(e){
        if(e.pointerType==='touch'&&pane.clientHeight<=166)return;
        if(!valid()||fields.length<2)return;
        return {key:activeKey,editing:edit};
      },
      onMove(s,e){
        if(!cell.hasAttribute('data-moving'))cell.dataset.moving='';
        const to=dropAt(e);
        if(to>=0&&target===preview.children[to])return;
        resetDrop();
        if(to<0||to===i)return;
        target=preview.children[to];target.dataset.drop='';
        text(position,'移到第 '+(to+1)+' 位');
      },
      onEnd(s,e,commit){
        delete cell.dataset.moving;resetDrop();
        if(!commit||!valid()||s.key!==activeKey||edit!==s.editing)return;
        const to=dropAt(e);
        if(to<0||to===i)return;
        selection=i;shift(to-i);
      }
    }));
  }
  function finish(saved){
    const where=back;
    back=undefined;
    edit='';snapshot='';fields=[];selection=-1;styleToken='';choicesToken='';recovered=false;paint();
    const scroller=root.closest('.qd-page');
    if(!scroller||!page.live())return;
    const buttonFor=id=>[...list.querySelectorAll('[data-edit]')].find(b=>b.dataset.edit===id);
    const trigger=buttonFor(saved)||buttonFor(where?.id)||list.children[where?.index]?.firstElementChild||add;
    if(where)scroller.scrollTop=where.scroll;
    if(!trigger.hidden){
      trigger.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      trigger.focus({preventScroll:true});
    }
  }
  function begin(row){
    if(!valid())return;
    const scroller=root.closest('.qd-page');
    back={id:row?.id,scroll:scroller?.scrollTop||0,index:[...list.children].findIndex(b=>b.dataset.bar===row?.id)};
    edit=row?.id||'new';selection=row?0:-1;group='common';recovered=false;
    fields=row?[...row.fields]:[];
    stack=!!row?.stack;slim=row?!!row.slim:true;locked=!!row?.locked;
    snapshot=contents(row);
    choicesToken=styleToken='';
    lock.querySelector('input').checked=locked;
    paint();pane.scrollTop=0;choices.scrollTop=0;
    cancel.focus({preventScroll:true});
  }
  function choose(id){
    const i=fields.indexOf(id);
    if(i<0){
      if(fields.length>=6){shell.notify('一条最多 6 项，请先移除一项。');return;}
      fields.push(id);selection=fields.length-1;
    }else{fields.splice(i,1);selection=Math.min(i,fields.length-1);}
    paint();
  }
  function line(row){
    const entry=el('div','st-bar-line');
    const edit=button('',()=>begin(bars.read()?.find(r=>r.id===row.id)),'st-bar-edit');
    const title=fieldNames(row.fields).join(' · ');
    edit.append(el('strong','',title),el('small',''));
    edit.title=title+' · 编辑';edit.dataset.edit=row.id;
    const focus=icon('定位','focus',()=>{if(valid())bars.focus(row.id);});
    const show=toggle('显示'+title,!row.hidden,v=>valid()&&bars.update(row.id,{hidden:!v}),()=>bars.read()?.some(r=>r.id===row.id&&!r.hidden));
    show.classList.add('st-toggle');
    entry.append(edit,focus);
    if(monitor){
      const remote=icon('独立窗','pop',()=>{if(valid())monitor.open({id:row.id},monitor.kind(row.id)||'window');});
      remote.dataset.monitor=row.id;
      entry.append(remote);
    }
    entry.append(show);entry.dataset.bar=row.id;
    return entry;
  }
  function paint(){
    if(!page.live()||saving&&edit)return;
    const state=info.layouts.status();
    if(activeKey&&activeKey!==state.key){edit='';snapshot='';}
    activeKey=state.key;
    const rows=bars.read(),source=metricSource(ctx);
    if(!rows){
      release();edit='';builder.hidden=list.hidden=add.hidden=quick.hidden=true;help.hidden=foot.hidden=false;
      text(help,'无法读取以前的自选栏配置，已保留原数据。');return;
    }
    text(help,rows.length?'点数字看详情。栏内拖动排序，拖到另一栏复制。':'从局内信息窗拖出数字，或在这里选几项拼成一条。');
    let row=rows.find(r=>r.id===edit);
    if(edit&&edit!=='new'&&!row&&!snapshot)edit='';
    if(row&&!snapshot){begin(row);return;}
    if(edit&&edit!=='new'&&snapshot!==contents(row)){
      edit='new';snapshot='';recovered=true;row=undefined;
    }
    builder.hidden=!edit;list.hidden=help.hidden=add.hidden=foot.hidden=!!edit;quick.hidden=!!edit||rows.length>0;
    if(!edit) {
      if(releases.length)release();
      const token=JSON.stringify(rows.map(r=>[r.id,r.fields]));
      if(list.dataset.token!==token){list.dataset.token=token;list.replaceChildren(...rows.map(line));}
      add.disabled=rows.length>=8;
      for(const [i,node] of [...list.children].entries()){
        const item=rows[i];
        const readings=item.fields.map(id=>source.metric(id));
        text(node.querySelector('small'),item.hidden?'已隐藏':readings.map(m=>m.value+(m.warning?'*':'')).join('   ·   '));
        node.querySelector('input').checked=!item.hidden;
        const remote=node.querySelector('[data-monitor]');
        if(remote){
          const on=monitor.has(item.id);
          pressed(remote,on);
          label(remote,(on?'定位独立窗':'打开独立窗')+' · '+item.fields.map(itemName).join(' · '));
        }
      }
      return;
    }
    warning.hidden=!recovered;
    text(layoutName,state.name);
    if(layoutName.title!==state.name)layoutName.title=state.name;
    text(title,(recovered?'另存':edit==='new'?'新建':'编辑')+'自选栏 · '+fields.length+' / 6');
    const caption=recovered?'另存为新栏':edit==='new'?'放到局内':'保存并显示';
    text(commit,caption);label(commit,caption);
    if(commit.dataset.count!==String(fields.length))commit.dataset.count=String(fields.length);
    commit.disabled=!fields.length;remove.hidden=edit==='new';
    if(monitor){
      const linked=row&&JSON.stringify(row.fields)===JSON.stringify(fields);
      open.disabled=top.disabled=!fields.length;
      close.hidden=!row||!monitor.has(row.id);
      pressed(open,!!linked&&monitor.kind(row.id)==='window');
      pressed(top,!!linked&&monitor.kind(row.id)==='top');
      text(about,linked?'独立窗跟随编辑，切换布局或账号时关闭。':'可先在独立窗临时查看，不保存到布局。');
    }
    for(const [i,b] of [...style.children].entries())pressed(b,i===(stack?2:slim?1:0));
    for(const [i,b] of [...modes.children].entries())pressed(b,group===groups[i][0]);
    const live=source.available(group);
    const pregame=!live.length&&GROUPS.some(([id])=>id===group)&&info.has('deck')&&info.read('deck',group).status==='unknown';
    const values=pregame?deckFields(group):live,token=JSON.stringify([group,values,pregame]);
    if(token!==choicesToken) {
      if(choices.dataset.group!==group)choices.scrollTop=0;
      choices.dataset.group=group;
      choicesToken=token;
      const labels=fieldNames(values);
      choices.replaceChildren(...values.map((id,i)=>{
        const option=button(labels[i],()=>choose(id));
        option.dataset.field=id;option.title=group==='assets'?source.metric(id).hint:GROUP_NAMES[id.split(':')[0]]+' · '+itemName(id);return option;
      }));
      if(!values.length)choices.append(el('p','qd-small',group==='assets'?'需启用账本并等游戏读入余额。':'请先启用卡牌和牌堆统计。'));
    }
    for(const option of choices.querySelectorAll('button')){
      pressed(option,fields.includes(option.dataset.field));
      if(group==='assets')option.title=source.metric(option.dataset.field).hint;
    }
    const selected=selection>=0&&selection<fields.length;
    const fullNames=fieldNames(fields);
    text(fieldName,selected?fullNames[selection]:'选下方数字');
    fieldName.title=selected?source.metric(fields[selection]).hint:'最多选择六项';
    prev.disabled=!selected||selection===0;next.disabled=!selected||selection===fields.length-1;
    discard.disabled=!selected;
    const previewToken=JSON.stringify(fields);
    if(previewToken!==styleToken) {
      release();
      styleToken=previewToken;
      preview.replaceChildren(...fields.map((id,i)=>{
        const cell=button('',()=>{selection=i;paint();});
        cell.append(el('span','',fullNames[i]),el('b'));cell.dataset.field=id;
        sortCell(cell,i);
        return cell;
      }));
      for(let i=fields.length;i<6;i++){
        const slot=el('span','st-draft-slot',String(i+1));
        slot.setAttribute('aria-hidden','true');
        preview.append(slot);
      }
    }
    preview.dataset.mode=stack?'stack':slim?'slim':'line';
    for(const [i,cell] of [...preview.querySelectorAll('button')].entries()){
      const m=source.metric(fields[i]);
      pressed(cell,i===selection);label(cell,fullNames[i]+' · '+m.hint+'，拖动或按方向键调整顺序');
      const copy=shortFigure(m.value)+(m.warning?'*':'');
      if(copy!==cell.lastChild.textContent){
        text(cell.lastChild,copy);
        cell.lastChild.style.setProperty('--digits',String(Math.max(1,copy.length)));
      }
    }
  }
  paint.destroy=release;
  return paint;
}
