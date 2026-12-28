import {catalog,groups,lookup} from './parts-catalog.js';
import {includesWords,partKeywords,searchText,searchWords} from './search-index.js';
import {label,pressed,text} from './controls.js';
import {favorite,partKey,saved} from './shortcuts.js';

export function partPicker(ctx,root,page){
  const {ui,parts,manager,info,floating}=ctx,{el,button,glyph,segments,icon}=ui;
  const search=el('input','qd-field');
  search.placeholder='查找组件或插件';search.type='search';search.setAttribute('aria-label',search.placeholder);
  search.autocomplete='off';
  const choice=page.args?.plugin;
  const filter=choice&&groups[choice]?choice:null;
  const labels=filter?[[filter,groups[filter][1]],['all','全部组件']]:[['all','全部'],['game','牌局'],['effects','特效'],['info','信息'],['more','其他']];
  let view=labels[0][0];
  const tabs=segments('筛选组件',labels,view,k=>{view=k;search.value='';draw();});
  const message=el('p','qd-small st-parts-hint','点击或拖出，同一插件的组件会合并。');
  const canPick=filter&&(parts.pick.available(filter)||floating.has(filter));
  const pickHere=ui.action('在原面板上挑选','focus',()=>{
    if(!current())return;
    if(floating.has(filter))floating.focus(filter);
    else if(!parts.pick.begin(filter))draw();
  },'st-pick-here');
  pickHere.dataset.pickHere='';
  pickHere.title='在原面板上挑选 · 也可按住 Alt 点击组件图标';
  pickHere.hidden=true;
  const list=el('div','st-part-list'),blank=el('p','st-no-parts','找不到可用组件，试试别的关键词。');
  const summary=el('div','st-parts-total');
  const heading=el('strong','','可用组件'),count=el('small');
  summary.append(heading,count);
  root.append(search,tabs,pickHere,message,summary,list,blank);
  const rows=new Map(),stops=[];
  let initialized=false;
  const current=()=>page.live()&&!info.layouts.sync();
  function row(part,plugin){
    const item=el('div','st-part-row');
    const launch=button('',()=>{if(current())parts.open(part.key);},'st-part-open');
    const title=el('span','st-part-name');
    title.append(el('strong','',part.name),el('small','',part.plugin));
    launch.append(glyph(plugin.icon||'package'),title);
    label(launch,part.name+' · '+part.note);
    launch.dataset.part=part.key;
    const star=icon('加入常用','star',()=>{
      if(current()&&favorite(ctx,partKey(part.key),star))reflect();
    });
    star.dataset.partStar=part.key;
    const pick=icon('加入浮窗','plus',()=>{
      if(!current())return;
      if(parts.selected(part.id).includes(part.key))parts.remove(part.key);
      else parts.open(part.key);
    });
    stops.push(parts.attach(launch,part.key));
    item.append(launch,star,pick);
    list.append(item);
    return {part,item,pick,launch,star};
  }
  function reflect(){
    if(!page.live())return;
    pickHere.hidden=!(canPick&&view===filter&&!search.value.trim());
    if(!pickHere.hidden){
      const detached=floating.has(filter);
      text(pickHere.lastChild,detached?'定位已打开的浮窗':'在原面板上挑选');
      pickHere.title=detached?'定位已打开的浮窗':'在原面板上挑选 · 也可按住 Alt 点击组件图标';
      pickHere.disabled=!detached&&!parts.pick.available(filter);
    }
    const favorites=saved(ctx);
    for(const {part,pick,item,star} of rows.values()){
      const marked=favorites.includes(partKey(part.key));
      if(star.getAttribute('aria-pressed')!==String(marked)){
        pressed(star,marked);label(star,(marked?'从常用移除':'加入常用')+part.name);
      }
      const chosen=parts.selected(part.id).includes(part.key);
      item.toggleAttribute('data-selected',chosen);
      if(pick.getAttribute('aria-pressed')===String(chosen))continue;
      pick.replaceChildren(glyph(chosen?'check':'plus'));
      pressed(pick,chosen);label(pick,(chosen?'从组件中移除':'加入浮窗')+part.name);
    }
  }
  function includes(part,words){
    if(words.length)return includesWords(searchText(partKeywords(part.key),part.plugin,part.note,part.id),words);
    if(filter&&view===filter)return part.id===view;
    if(view==='effects')return part.id==='effects';
    if(view==='more')return !['game','info'].includes(part.category)&&part.id!=='effects';
    return view==='all'||view===part.category;
  }
  function draw(){
    if(!page.live()||root.hidden)return;
    initialized=true;
    const available=new Map(manager.list().filter(p=>groups[p.id]&&p.active&&parts.available(p.id)).map(p=>[p.id,p]));
    const words=searchWords(search.value);
    let matches=0;
    for(const part of catalog){
      let entry=rows.get(part.key);
      const visible=available.has(part.id)&&includes(part,words);
      if(visible&&!entry){
        entry=row(part,available.get(part.id));rows.set(part.key,entry);
      }
      if(entry)entry.item.hidden=!visible;
      if(visible)matches++;
    }
    // Filtering must not move the selected items to the top. Keep their
    // original order as new rows are revealed.
    let previous;
    for(const part of catalog){
      const entry=rows.get(part.key);
      if(!entry)continue;
      if(previous&&entry.item.previousElementSibling!==previous)previous.after(entry.item);
      else if(!previous&&list.firstElementChild!==entry.item)list.prepend(entry.item);
      previous=entry.item;
    }
    const query=search.value.trim();
    for(const [i,btn] of [...tabs.children].entries())pressed(btn,!query&&labels[i][0]===view);
    text(heading,query?'搜索结果':'可用组件');text(count,String(matches));
    blank.hidden=!!matches;reflect();
  }
  search.oninput=draw;
  stops.push(parts.subscribe(reflect),floating.subscribe(()=>{if(initialized)reflect();}));
  const refresh=(_,reason)=>{if(['registered','removed','scene','account'].includes(reason))draw();};
  stops.push(info.subscribe(refresh));
  ctx.shortcutsChanged.add(reflect);
  ctx.registryChanged.add(draw);
  stops.push(()=>ctx.registryChanged.delete(draw));
  stops.push(()=>ctx.shortcutsChanged.delete(reflect));
  return {draw,destroy(){for(const stop of stops.splice(0))stop();rows.clear();}};
}

export function partShortcuts(ctx,host,page,more){
  const {ui,parts,manager}=ctx,{el,button,glyph}=ui;
  const heading=el('div','st-parts-total'),list=el('div','st-part-shortcuts');
  const all=button('',more,'st-part-all');
  all.append(el('span','','全部组件'),glyph('next'));
  heading.append(el('strong','','单独显示'),all);
  host.append(heading,list);
  const specs=['cards.query','ledger.balance','cards.reveal','appearances.stats','daily-rewards.status','effects.others','social.phrases','baisheng.progress','gaizhu.status'];
  const stops=[];
  function draw(){
    if(!page.live())return;
    for(const fn of stops.splice(0))fn();
    const active=new Map(manager.list().map(item=>[item.id,item]));
    const available=specs.map(key=>lookup.get(key)).filter(x=>parts.available(x.id)).slice(0,4);
    heading.hidden=list.hidden=!available.length;
    list.replaceChildren(...available.map(part=>{
      const open=button('',()=>page.live()&&parts.open(part.key));
      open.dataset.part=part.key;
      label(open,'单独显示'+part.name);
      open.append(glyph(active.get(part.id)?.icon||'package'),el('span','',part.name));
      stops.push(parts.attach(open,part.key));
      return open;
    }));
  }
  draw();
  const stop=ctx.info.subscribe((_,reason)=>{if(reason==='registered'||reason==='removed'||reason==='scene')draw();});
  return ()=>{stop();for(const fn of stops.splice(0))fn();};
}
