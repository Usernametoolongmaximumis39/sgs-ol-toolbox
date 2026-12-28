import {KEYS,TITLES,modeLabel,clamp,defaultPosition,windowIcon,windowPlugin} from './layouts.js';
import {arrows,hidden,label,pressed,text} from './controls.js';
import {viewFor} from './reading.js';
import {barEditor} from './bar-editor.js';
import {partShortcuts} from './parts-picker.js';
import {arrangeDesktop} from './arranger.js';
import {mapPreview} from './arrange-map.js';
import {metricPreview} from './metric-preview.js';
import {summaryLine} from './glance.js';
import {chooseStarter} from './starter-picker.js';

export function workspace(ctx,root,page) {
  const {ui,info,win,shell,widgets,separate,dragPin,pin,listeners,bindDrag}=ctx;
  const {el,button,icon,glyph,action,toggle,segments}=ui;
  const {layouts}=info;
  const {live,args}=page;
  const clean=[];
  let tab=args?.tab||'windows',intent;
  const expandedRows=new Set(KEYS.filter(k=>k===args?.key));
  const valid=()=>live()&&!layouts.sync();
  const guard=fn=>()=>{if(valid())fn();};
  root.className='st-workspace';
  const choices=[['windows','信息窗'],['bars','自选栏'],['parts','组件'],['layout','布局']];
  const positions=new Map();
  function changeTab(k){
    if(tab===k)return;
    positions.set(tab,root.parentElement.scrollTop);
    tab=k;
    paint();
    root.parentElement.scrollTop=positions.get(k)||0;
  }
  const tabs=segments('桌面设置',choices,tab,changeTab);
  tabs.dataset.initialFocus='';
  tabs.tabIndex=-1;
  const title=root.previousElementSibling;
  title.querySelector('h3').replaceWith(tabs);
  let closeStarter;
  function showTemplates(trigger){
    if(!valid()||closeStarter)return;
    closeStarter=chooseStarter(ctx,trigger,()=>{closeStarter=undefined;});
  }
  clean.push(()=>closeStarter?.());
  const map=el('div','st-map'),empty=el('div','st-map-empty');
  const tryPlans=action('试用布局模板','layout',()=>showTemplates(tryPlans),'st-plan-try');
  tryPlans.dataset.openStarters='empty';
  const hintMap=el('span','','打开信息窗后，可在这里拖动调整位置');
  empty.append(hintMap,tryPlans);
  const create=action('从模板新建','plus',()=>showTemplates(create),'st-starter-open');
  create.dataset.openStarters='layout';
  create.append(glyph('next'));
  const board=el('div','st-board'),caption=el('div','st-map-caption'),name=button('',()=>changeTab('layout'),'st-map-name');
  const current=el('strong'),save=el('span');
  name.append(glyph('layout'),current,glyph('next'));
  const undo=icon('撤销上一步', 'reset',guard(layouts.undo));
  const redo=icon('重做','redo',guard(layouts.redo));
  let closePreview;
  function showDesktop(first){
    if(!valid())return;
    closePreview?.();
    closePreview=arrangeDesktop(ctx,arrange,first,changeTab,()=>{closePreview=undefined;});
  }
  const arrange=action('整理','focus',()=>showDesktop(),'st-arrange-open');
  label(arrange,'整理桌面');
  arrange.dataset.arrangeOpen='';
  clean.push(()=>closePreview?.());
  caption.append(name,arrange,undo,redo);
  map.setAttribute('role','group');map.setAttribute('aria-label','拖动缩略图调整信息窗位置');
  map.append(empty);
  const liveMap=mapPreview(ctx,map,empty,showDesktop);
  clean.push(liveMap.destroy);
  const hint=el('div','st-hint'),scene=el('span');
  hint.append(scene,save);board.append(caption,map,hint);
  const windows=el('div','st-windows'),layout=el('div','st-layout');
  const guide=args?.guide&&info.suggestions().lastPlayed;
  if(guide){
    const box=el('div','st-guide');
    box.append(el('strong','','上局 · '+modeLabel(guide)),action('下局固定未见牌','pin',guard(()=>{
      if(info.has('deck')&&info.update('deck',{open:true,edge:false},guide))box.replaceChildren(el('p','qd-accent','已为下局固定未见牌'));
    })));
    root.append(box);
  }
  const bars=el('div','st-bars');
  const paintBars=barEditor(ctx,bars,page);
  clean.push(paintBars.destroy);
  const parts=el('div','st-parts');
  root.append(windows,board,layout,bars,parts);
  const partPicker=ctx.parts.picker(parts,page);
  clean.push(partPicker.destroy);
  function mini(key) {
    let dragged=false;
    const node=button('',e=>{
      if (dragged&&e.detail){dragged=false;return;}
      if(tab==='layout')return;
      expandedRows.add(key);paint();
      windows.querySelector('[data-window='+key+'] .st-window-title')?.scrollIntoView({block:'nearest'});
    },'st-mini');
    node.dataset.mini=key;
    node.append(glyph(windowIcon(key)),el('span','',TITLES[key]));
    map.append(node);
    function place(item){
      const x=item.edge?Number(item.x>=.5):item.x;
      node.style.left=x*100+'%';node.style.top=item.y*100+'%';
      node.style.transform='translate('+(-x*100)+'%,'+(-item.y*100)+'%)';
    }
    function start(){
      dragged=false;
      const item=layouts.get(key);
      if(!valid()||item.locked)return;
      return {item,revision:layouts.status().revision,width:Math.max(1,map.clientWidth-node.offsetWidth),height:Math.max(1,map.clientHeight-node.offsetHeight)};
    }
    function point(s,e){
      return {x:clamp(s.item.x+(e.clientX-s.x)/s.width),y:clamp(s.item.y+(e.clientY-s.y)/s.height)};
    }
    clean.push(bindDrag({win,node,source:key,keyHandle:true,onStart:start,onMove(s,e){
      if(Math.hypot(e.clientX-s.x,e.clientY-s.y)>3) {dragged=true;place({...s.item,...point(s,e)});}
    },onEnd(s,e,commit){
      if(commit&&s.revision===layouts.status().revision&&Math.hypot(e.clientX-s.x,e.clientY-s.y)>3&&valid()){
        dragged=true;info.update(key,point(s,e));
      }
      place(layouts.get(key));
    }}));
    node.onkeydown=e=>{
      const d=arrows(e,6);if(!d)return;
      const s=start();if(s)info.update(key,{x:s.item.x+d[0]/s.width,y:s.item.y+d[1]/s.height});
    };
    return item=>{
      node.hidden=!item.open;
      if(!item.open)return;
      node.toggleAttribute('data-edge',item.edge);
      node.toggleAttribute('data-locked',item.locked);
      label(node,TITLES[key]+(item.locked?' · 位置已锁定':' · 拖动或用方向键移动'));
      pressed(node,expandedRows.has(key));place(item);
    };
  }
  function windowRow(key) {
    const deck=key==='deck',updateMini=mini(key);
    const row=el('section','st-row'),line=el('div','st-row-line'),more=el('div','st-row-more');
    row.dataset.window=key;
    const handle=button('',guard(()=>{
      if(expandedRows.has(key))expandedRows.delete(key);else expandedRows.add(key);
      paint();
    }),'st-window-title');
    const heading=el('span','st-window-name');
    heading.append(el('strong','',TITLES[key]),glyph('chevron'));
    const preview=el('span','st-preview');
    handle.append(glyph(windowIcon(key)),heading,preview);
    clean.push(dragPin(handle,key));
    const pop=icon('独立窗口','pop',guard(()=>separate.open(key)));
    const show=toggle('局内显示'+TITLES[key],false,value=>{
      if(!valid())return false;
      if(value){if(!pin(key))return false;show.querySelector('input').focus({preventScroll:true});}
      else return info.update(key,{open:false});
    },()=>layouts.get(key).open);
    const checkbox=show.querySelector('input');
    show.title='局内显示'+TITLES[key];show.classList.add('st-toggle');
    line.append(handle,pop,show);
    const chips=[0,1].map(()=>{const n=el('span');n.append(el('span'),el('b'));preview.append(n);return n;});
    const desc=el('small'),small=el('small','st-preview-compact');
    preview.append(desc,small);
    const tools=el('div','st-row-tools');
    const locate=action('定位','focus',guard(()=>pin(key)));
    const edge=action('收边','dock',guard(()=>info.update(key,{edge:true})));
    const badge=toggle('带数字',false,v=>valid()&&info.update(key,{edgeValue:v}),()=>layouts.get(key).edgeValue);
    badge.classList.add('st-edge-value');badge.title='收边时显示数字';
    badge.querySelector('input').setAttribute('aria-label','收边时显示数字');
    const reset=action('找回位置','reset',guard(()=>{info.update(key,{...defaultPosition(key),locked:false,edge:false,open:true});widgets.get(key)?.focus();}));
    const top=action('置顶小窗','pin',guard(()=>separate.open(key,'top')));
    const stop=action('关闭独立窗','close',guard(()=>separate.close(key)));
    const move=action('移至下一屏','pop',guard(()=>separate.move(key)));
    const recover=action('查看插件','package',guard(()=>shell.findPlugin?.(windowPlugin(key))));
    const lock=toggle('锁定位置',false,v=>valid()&&info.update(key,{locked:v}),()=>layouts.get(key).locked);
    const compact=toggle('只看重点',false,v=>valid()&&info.update(key,{compact:v}),()=>layouts.get(key).compact);
    const settings=el('div','st-row-options');settings.append(lock,compact);
    tools.append(locate,edge,badge,reset,top,move,stop,recover);
    const tip=el('p','qd-small');
    const figures=metricPreview(ctx,key,more,valid,clean);
    more.append(settings,tools,tip);
    if(info.share&&deck){
      const sharing=toggle('本局共享已见牌',info.share.enabled(),v=>{
        if(!valid()||!info.share.allow(v)){shell.notify('需要可确认的房间、本局开局牌表和座位。');return false;}
      },info.share.enabled);
      more.append(sharing,el('p','qd-small','本机同房两号都同意后，可切换 A、B 或合并。只交换已见牌编号和核对用牌表，换局需重新同意。'));
      sharing.dataset.sharing='';
    }
    row.append(line,more);
    windows.append(row);
    const sharing=row.querySelector('[data-sharing] input');
    return (dataOnly=false)=>{
      const item=layouts.get(key),available=info.has(key),remote=separate.has(key),expanded=expandedRows.has(key);
      const view=available?viewFor(ctx,key):null;
      const good=view?.status==='ok';
      const preferred=good&&view.cells.some(c=>c.marked)?view.cells.filter(c=>c.marked):view?.cells;
      let visible=key==='assets'?preferred?.slice(0,1):preferred?.slice(0,2);
      const summaryText=good?view.label:'';
      const long=visible?.reduce((w,c)=>w+c.name.length*2+c.value.length,0)>16;
      const status=!available?'需启用或更新插件':item.edge?'已收边':!good?({
        loading:'读取中…',unknown:deck?'等待开局':'等待登录',disabled:'统计已关闭',incomplete:'记录不完整',
        error:'读取失败',empty:key==='ledger'?'今日未记收支':'今日未记战绩'
      })[view.status]||view.note:view.partial?'部分记录待确认':'';
      const brief=status||(deck||long?summaryText:'');
      text(small,status||(!good||!visible?.length?brief:summaryLine(key,view,visible[0])));
      if(brief)visible=null;
      for(const [i,chip] of chips.entries()){
        const c=visible?.[i];
        hidden(chip,!c);
        text(chip.firstChild,c?.name||'');text(chip.lastChild,c?.value||'');
      }
      hidden(desc,!brief);text(desc,brief);
      figures(expanded&&available&&tab==='windows',view,brief);
      const overview=good?[summaryText,...(preferred||[]).slice(0,3).map(c=>c.name+' '+c.value),view.note].filter(Boolean).join(' · '):view?.note||brief;
      label(handle,TITLES[key]+' · '+overview+' · '+(expanded?'收起选项':'展开选项')+'，可拖动到游戏中');
      if(sharing)sharing.checked=info.share.enabled();
      // A change to a count must not snap an in-progress map drag back to
      // its last saved point or re-write every command in a collapsed row.
      if(dataOnly)return;
      updateMini(item);
      row.toggleAttribute('data-open',item.open);row.toggleAttribute('data-active',expanded);
      handle.setAttribute('aria-expanded',String(expanded));
      more.hidden=!expanded;
      checkbox.checked=item.open;checkbox.disabled=!available&&!item.open;
      pop.disabled=!available;label(pop,remote?'定位独立窗':'独立窗口');
      pressed(pop,remote);
      locate.hidden=!available||!item.open;
      text(locate.lastChild,item.edge?'展开':'定位');
      edge.hidden=!item.open||item.edge;
      badge.hidden=!available||!item.open||!item.edge;
      badge.querySelector('input').checked=item.edgeValue;
      reset.hidden=!available||!item.open;
      settings.hidden=!available;
      top.hidden=!separate.canTop||!available;
      stop.hidden=!remote;
      move.hidden=!separate.native||!remote;
      recover.hidden=available||!shell.findPlugin;
      lock.querySelector('input').checked=item.locked;
      compact.querySelector('input').checked=item.compact;
      text(tip,deck?'点牌名可优先显示。未见牌可能在他人手中。':key==='results'?'只统计本机已记录的今日开局。胜率只计算分出胜负的对局。':key==='assets'?'点物品关注，再选「只看重点」。余额以游戏当前读数为准。':'汇总今天已记录的所有元宝，支出和收入分开统计。');
    };
  }
  const rows=new Map(KEYS.map(key=>[key,windowRow(key)]));
  const summary=el('div','st-summary'),bulk=button('',guard(()=>{
    const open=KEYS.filter(k=>layouts.get(k).open),toEdge=open.some(k=>!layouts.get(k).edge);
    if(open.length)layouts.edit(Object.fromEntries(open.map(k=>[k,{edge:toEdge}])));
  }));
  const mainScreen=ctx.overview;
  const overview=action('副屏总览','layout',guard(()=>mainScreen?.open()),'st-overview');
  const always=icon('置顶总览','pin',guard(()=>mainScreen?.open('top')));
  const closeWindow=icon('关闭总览','close',guard(()=>mainScreen?.close()));
  overview.dataset.openOverview='window';always.dataset.openOverview='top';
  closeWindow.dataset.closeOverview='';
  if(mainScreen)summary.append(overview,always,closeWindow);
  else summary.append(el('span','','拖动标题可放到游戏中'));
  summary.append(bulk);
  bulk.classList.add('st-all-windows');
  windows.append(summary);
  const extra=el('div','st-more-parts');
  board.after(extra);
  clean.push(partShortcuts(ctx,extra,page,()=>changeTab('parts')));
  const remoteHint=el('p','qd-small st-hint-remote',separate.hint);
  root.append(remoteHint);
  const presets=el('div','st-presets');
  for(const [id,caption] of [['left','靠左'],['right','靠右'],['split','两侧']]) {
    const preset=action(caption,id,guard(()=>{
      const changes={};
      for(const key of KEYS) {
        const item=layouts.get(key);
        if(!item.locked&&item.open)changes[key]={x:id==='left'||(id==='split'&&['deck','assets'].includes(key))?.02:.98,
          y:({deck:.08,ledger:.92,assets:.38,results:.62})[key],edge:false};
      }
      if(Object.keys(changes).length)layouts.edit(changes);
      else shell.notify('请先打开信息窗并解除位置锁定。');
    }));
    preset.dataset.arrange=id;presets.append(preset);
  }
  const auto=toggle('随玩法自动切换',false,value=>valid()&&layouts.auto(value),()=>layouts.status().auto);
  const copy=icon('另存当前布局','plus',()=>form('copy'));
  const edit=icon('重命名','edit',()=>form('rename'));
  const remove=icon('删除此布局','trash',()=>form('remove'));
  const header=el('div','st-layout-head');header.append(el('strong','','我的布局'),copy,edit,remove);
  const options=el('div','st-options');
  const help=el('p','qd-small');
  const formBox=el('div','st-form'),prompt=el('p',''),field=el('input','qd-field');
  field.type='text';field.maxLength=18;field.placeholder='新布局名称（最多 18 字）';field.setAttribute('aria-label','新布局名称');
  const cancel=button('取消',()=>form(''));
  const commit=button('',guard(()=>{
    if(!currentForm(layouts.status()))return;
    const pending=intent,{mode,key,revision}=pending;
    if(mode!=='remove'&&!field.value.trim()){field.focus();return;}
    // Writes synchronously repaint this page. Don't report our own commit
    // as a stale confirmation, or hide a conflict behind the layout limit.
    intent=undefined;
    const done=mode==='remove'?layouts.remove(key):mode==='copy'?layouts.duplicate(field.value):layouts.rename(field.value);
    if(done||layouts.status().revision!==revision){form('');return;}
    intent=pending;
    shell.notify(mode==='copy'?'最多 12 个自定布局。':'当前布局无法修改，请重新选择。');
  }),'qd-primary');
  const buttons=el('div','qd-row');buttons.append(commit,cancel);
  formBox.append(prompt,field,buttons);
  field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();commit.click();}};
  function currentForm(state) {
    if(!intent)return false;
    if(intent.revision===state.revision&&intent.key===state.key&&intent.account===state.account)return true;
    const deleting=intent.mode==='remove';
    form('');
    shell.notify(deleting?'布局已有变化，未删除。请重新确认。':'布局已有变化，未保存旧名称。');
    return false;
  }
  function form(mode) {
    if(mode&&(!live()||layouts.syncLatest()))return;
    formBox.hidden=!mode;
    if(!mode){intent=undefined;field.value='';text(prompt,'');return;}
    const state=layouts.status(),deleting=mode==='remove';
    intent={mode,key:state.key,account:state.account,revision:state.revision};
    text(prompt,deleting?'删除“'+state.name+'”？使用它的玩法将恢复默认布局。':mode==='copy'?'保存为新布局并切换':'重命名当前布局');
    field.hidden=deleting;field.value=mode==='rename'?state.name:'';
    text(commit,deleting?'确认删除':mode==='copy'?'另存当前布局':'保存');
    commit.classList.toggle('st-danger',deleting);
    if(deleting)cancel.focus();else {field.focus();field.select();}
  }
  form('');
  if(args?.status)layout.append(el('p','st-status-note',args.status));
  layout.append(create,presets,auto,help,header,formBox,options);
  function paint(){
    if(!live())return;
    const state=layouts.status();
    currentForm(state);
    for(const [i,node] of [...tabs.children].entries())pressed(node,tab===choices[i][0]);
    layout.hidden=tab!=='layout';windows.hidden=tab!=='windows';bars.hidden=tab!=='bars';
    parts.hidden=tab!=='parts';board.hidden=!parts.hidden;remoteHint.hidden=extra.hidden=windows.hidden;
    if(!parts.hidden)partPicker.draw();
    map.hidden=hint.hidden=tab==='bars';
    if(tab==='bars')paintBars();
    text(current,state.name);name.title=state.name+' · 切换布局';
    undo.disabled=!state.canUndo;redo.disabled=!state.canRedo;
    const open=KEYS.filter(k=>layouts.get(k).open);
    empty.hidden=!!open.length;
    const possible=KEYS.some(k=>info.has(k));
    hidden(tryPlans,!possible||tab==='layout');
    hidden(hintMap,!tryPlans.hidden);
    hidden(create,!possible);
    map.hidden=tab==='bars';
    liveMap.show(!map.hidden&&!board.hidden);
    text(scene,modeLabel(state.environment)+(state.auto?' · 自动':' · 手动'));
    text(save,state.saved?'本机自动保存':'仅本页生效');
    save.classList.toggle('qd-accent',!state.saved);
    bulk.hidden=!open.length;
    if(mainScreen){
      const kind=mainScreen.kind;
      hidden(always,!mainScreen.canTop);
      hidden(closeWindow,!kind);
      label(overview,kind==='window'?'定位副屏总览':'打开副屏总览 · 多项数据在一个窗口中查看');
      label(always,kind==='top'?'定位置顶总览':'置顶总览');
      pressed(overview,kind==='window');
      pressed(always,kind==='top');
    }
    text(bulk,open.some(k=>!layouts.get(k).edge)?'全部收边':'全部展开');
    for(const row of rows.values())row();
    auto.querySelector('input').checked=state.auto;
    text(help,state.auto?'选择后绑定到'+modeLabel(state.environment)+'，下次进入自动切换。':'所有玩法共用选中的布局。');
    remove.hidden=edit.hidden=!state.key.startsWith('custom-');
    const token=JSON.stringify(state.choices);
    if(options.dataset.list!==token) {
      options.dataset.list=token;
      options.replaceChildren(...state.choices.map(([id,title])=>{
        const node=action(title,id.startsWith('custom-')?'layout':'windows',guard(()=>layouts.select(id)));
        node.dataset.layout=id;node.title=title;node.append(glyph('check'));
        return node;
      }));
    }
    for(const btn of options.children)pressed(btn,btn.dataset.layout===state.key);
  }
  function refresh(key,reason){
    if(!live())return;
    if(['day','data','pair','choice','deal','leave'].includes(reason)){
      if(tab==='bars')paintBars();
      if(tab==='windows'){
        if(key)rows.get(key)?.(true);else for(const row of rows.values())row(true);
      }
      return;
    }
    paint();
  }
  paint();listeners.add(refresh);
  return ()=>{listeners.delete(refresh);for(const fn of clean)fn();};
}
