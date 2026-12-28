import {label,pressed,text} from './controls.js';
import {lookup} from './parts-catalog.js';
import {observeSize} from './placement.js';
import {homeOptions} from './home-options.js';
import {sceneLinks} from './panel-history.js';
import {orderEditor} from './order-editor.js';
import {glance} from './glance.js';
import {viewFor} from './reading.js';

import {KEYS,TITLES,windowPlugin} from './layouts.js';
import {activate,draggable,launchLibrary,widgetShortcut,pluginShortcut,sceneHint} from './launch-library.js';
export {partKey} from './launch-library.js';
const wordBreaks=new Map([
  ['明牌不透明度',2],['显示技能次数',2],['过滤出货通知',2],
  ['领取与跳过',3],['本回合弃牌',3],['可辅助技能',3],
  ['好友与聊天',3],['自定义背景',3],['出框与战绩',3],
]);
export function tileCaption(el,name){
  const node=el('span','',name),at=wordBreaks.get(name);
  if(at)node.replaceChildren(el('bdi','',name.slice(0,at)),el('bdi','',name.slice(at)));
  return node;
}
export function shortcuts(ctx) {
  const key='studio.shortcuts.v1:'+ctx.info.owner();
  try {
    const raw=ctx.settings.storage?.getItem(ctx.settings.prefix+key);
    const value=raw==null?ctx.settings.get(key,[]):JSON.parse(raw);
    return Array.isArray(value)&&value.length<=24&&value.every(x=>typeof x==='string'&&x)
      &&new Set(value).size===value.length?value:null;
  } catch {return null;}
}
export const saved=ctx=>shortcuts(ctx)??[];
export function favorite(ctx,id,node) {
  if(!node.isConnected||ctx.info.layouts.sync())return;
  const account=ctx.info.owner(),stored=shortcuts(ctx);
  if(!account){ctx.shell.notify('登录后可收藏常用功能。');return;}
  if(!stored){ctx.shell.notify('无法读取常用列表，已保留原数据。');return;}
  const adding=!stored.includes(id);
  if(adding===(node.getAttribute('aria-pressed')==='true')){
    pressed(node,!adding);label(node,adding?'加入常用':'从常用移除');
    ctx.shell.notify('其他页面刚更新了常用列表，请再试一次。');return;
  }
  if(adding&&stored.length>=24){ctx.shell.notify('最多收藏 24 个功能。');return;}
  try{
    ctx.settings.set('studio.shortcuts.v1:'+account,adding?[...stored,id]:stored.filter(x=>x!==id));
    pressed(node,adding);label(node,adding?'从常用移除':'加入常用');
    ctx.shell.notify(adding?'已加入常用':'已从常用移除');return true;
  }catch{ctx.shell.notify('未能保存收藏，请检查本机存储空间。');}
}
export function availableShortcut(ctx,key,items){
  if(key.startsWith('window:')){
    const name=key.slice(7);
    return KEYS.includes(name)&&ctx.info.has(name)?widgetShortcut(name):undefined;
  }
  const part=key.startsWith('part:')&&lookup.get(key.slice(5));
  const plugin=items.get(part?.id||key);
  if(!plugin?.active||!plugin.categories?.length)return;
  if(!part)return pluginShortcut(ctx,plugin);
  if(!ctx.floating.canOpen(part.id,part.category))return;
  return {id:key,part,name:part.name,icon:plugin.icon};
}
// Never promote a different command into a saved slot when a plugin is
// stopped, reloading, waiting for its scene, or missing on this machine.
export function favoriteSlot(ctx,id,plugins){
  const live=availableShortcut(ctx,id,plugins);
  if(live)return live;
  const part=id.startsWith('part:')&&lookup.get(id.slice(5));
  const widget=id.startsWith('window:')&&KEYS.includes(id.slice(7))&&id.slice(7);
  const owner=part?.id||(widget?windowPlugin(widget):id);
  const plugin=plugins.get(owner);
  const name=part?.name||(widget&&TITLES[widget])||plugin?.name||'不可用';
  const reason=!plugin?'插件未安装':!plugin.enabled?'插件已停用':!plugin.active?'插件尚未就绪':sceneHint(owner);
  return {id,name,icon:plugin?.icon||part?.icon||'package',unavailable:name==='不可用'?reason+' · '+id:reason};
}
const valid=(ctx,page)=>page.live()&&!ctx.info.layouts.sync()&&ctx.info.owner()===page.owner;
// The shortcut shelf keeps one row even when empty. Adding a star must not
// move the list underneath it. Pager and edit actions live in the title row.
export function launchpad(ctx,root,page){
  const {ui,manager,info,win}=ctx,{el,button,glyph,icon}=ui;
  root.className='st-launchpad';
  const shelf=new Map(),favorites=el('div','st-favorites');
  const content=el('div','st-launch-content'),edit=el('div','st-shortcut-order');
  const title=root.previousElementSibling,tools=el('div','st-shelf-tools');
  const heading=title.querySelector('h3');
  const lead=el('span','st-mine'),suffix=title.ownerDocument.createTextNode('');
  heading.replaceChildren(lead,suffix);
  let offset=0,capacity=3,sorting=false,expanded=false;
  const sort=icon('整理常用','edit',()=>setMode(!sorting));
  const pin=icon('固定常用条','pin',null);
  pin.dataset.pinRail='';
  const stopPin=ctx.rail.pinButton(pin);
  const prev=icon('上一页常用','back',()=>turn(-1)),next=icon('下一页常用','next',()=>turn(1));
  const step=button('',()=>{
    if(!current())return;
    expanded=!expanded;
    paintShelf();
    root.parentElement.scrollTop=0;
  },'st-shelf-count');
  step.setAttribute('aria-live','polite');
  const pager=el('div','st-shelf-pages');
  pager.append(prev,step,next);tools.append(pager,pin,sort);
  title.lastElementChild.before(tools);
  const stopOptions=homeOptions(ctx,edit,page,pin);
  const orderBox=el('div','st-order-entries');
  edit.append(orderBox);
  const current=()=>valid(ctx,page);
  const order=orderEditor(ctx,orderBox,{
    current,read:()=>shortcuts(ctx),redraw:paint,
    identify:(id,plugins)=>{
      const item=favoriteSlot(ctx,id,plugins);
      if(item.unavailable&&item.name==='不可用')return {name:id,reason:'未安装'};
      return {name:item.name,reason:item.unavailable};
    }
  });
  function setMode(value){
    if(!current())return;
    sorting=value;
    scenes.editing(value);
    root.parentElement.scrollTop=0;
    pressed(sort,sorting);
    sort.replaceChildren(glyph(sorting?'check':'edit'));label(sort,sorting?'完成整理':'整理常用');
    paint();sort.focus({preventScroll:true});
  }
  function turn(dir){
    if(!current())return;
    expanded=false;
    offset=Math.max(0,offset+dir);
    paintShelf();
    if(dir<0&&prev.disabled)next.focus({preventScroll:true});
    if(dir>0&&next.disabled)prev.focus({preventScroll:true});
  }
  function release(item){
    item.detach();
    item.node.remove();
  }
  function refreshGlance(key){
    if(sorting||!page.live()||info.owner()!==page.owner)return;
    for(const {update,widget} of shelf.values()){
      if(update&&(!key||key===widget))update(viewFor(ctx,widget));
    }
  }
  function paintShelf(){
    if(!page.live())return;
    const all=new Map(manager.list().map(x=>[x.id,x]));
    const stored=shortcuts(ctx),keys=stored??[];
    const suggested=!sorting&&stored&&!keys.length&&!!page.owner&&KEYS.some(info.has);
    text(lead,suggested?'常用':'我的');
    text(suffix,suggested?'推荐':'常用');
    label(heading,suggested?'常用推荐 · 点下方星标添加自己的常用':'我的常用');
    favorites.toggleAttribute('data-suggested',!!suggested);
    edit.hidden=!sorting;content.hidden=sorting;
    if(sorting){pager.hidden=true;order.draw(keys,all);return;}
    order.clear();
    const entries=suggested?KEYS.filter(info.has).map(widgetShortcut):keys.map(id=>favoriteSlot(ctx,id,all));
    const pages=Math.max(1,Math.ceil(entries.length/capacity));
    offset=Math.min(offset,pages-1);
    pager.hidden=pages<2;
    if(pages<2)expanded=false;
    favorites.toggleAttribute('data-show-all',expanded);
    prev.hidden=next.hidden=expanded;
    prev.disabled=!offset;next.disabled=offset>=pages-1;
    text(step,expanded?'收起':(offset+1)+' / '+pages);
    label(step,expanded?'收起全部常用':'展开全部常用（'+entries.length+' 项），第 '+(offset+1)+' 页，共 '+pages+' 页');
    step.setAttribute('aria-expanded',String(expanded));
    const entriesHere=expanded?entries:entries.slice(offset*capacity,(offset+1)*capacity);
    scenes.shelf(entriesHere);
    const stamps=entriesHere.map(item=>JSON.stringify([item.id,item.name,item.icon,item.categories,item.openCategory,item.detachCategory,item.unavailable,!!suggested]));
    for(const [stamp,row] of shelf)if(!stamps.includes(stamp)){release(row);shelf.delete(stamp);}
    let before=favorites.firstChild;
    for(const [i,item] of entriesHere.entries()){
      const stamp=stamps[i];
      let row=shelf.get(stamp);
      if(!row){
        const entry=button('',()=>{if(current())activate(ctx,item);},'st-launch');
        if(suggested)entry.dataset.suggestion=item.widget;
        else entry.dataset.launchKey=item.id;
        if(!item.widget)entry.append(glyph(item.icon||'package'),tileCaption(el,item.name));
        entry.title=item.name;favorites.insertBefore(entry,before);
        if(item.unavailable){
          entry.disabled=true;
          label(entry,item.name+' · '+item.unavailable);
        }
        if(item.part){
          entry.dataset.part=item.part.key;
          entry.title=item.name+' · 点击或拖出独立显示';
        }
        if(item.widget)entry.dataset.windowShortcut=item.widget;
        const detach=draggable(ctx,entry,item);
        row={node:entry,outer:entry.closest('.st-launch-pair')||entry,detach,
          widget:item.widget,update:item.widget&&glance(ui,entry,item.widget,item.icon)};
        shelf.set(stamp,row);
      }else if(before!==row.outer)favorites.insertBefore(row.outer,before);
      if(!suggested)row.outer.dataset.favoriteIndex=keys.indexOf(item.id);
      before=row.outer.nextSibling;
    }
    if(entriesHere.length){
      favorites.querySelector('.st-no-stars')?.remove();
      refreshGlance();
    }
    else {
      const obstacle=stored==null;
      const empty=el('div','st-no-stars');
      const copy=el('div');
      copy.append(el('strong','',obstacle?'常用暂不可用':'把常用的放在手边'),
        el('span','',obstacle?'无法读取，已保留原数据':'点星收藏，图钉固定'));
      empty.append(glyph('star'),copy);
      favorites.replaceChildren(empty);
    }
  }
  function paint(){paintShelf();if(!sorting)library.draw();}
  function reflect(){paintShelf();library.reflect();}
  root.append(content,edit);
  content.append(favorites);
  const scenes=sceneLinks(ctx,page,content,edit);
  const library=launchLibrary(ctx,content,page,{
    current,starred:()=>saved(ctx),change:(id,star)=>favorite(ctx,id,star)
  });
  const resize=()=>{
    const size=root.clientWidth>=270?4:3;
    if(capacity===size)return;
    offset=Math.floor(offset*capacity/size);
    capacity=size;favorites.style.setProperty('--favorite-count',size);
    paintShelf();
  };
  const observe=observeSize(win,root,resize);
  resize();paint();
  if(page.args?.sort)setMode(true);
  const stop=info.subscribe((key,reason)=>{
    if(['removed','registered','scene'].includes(reason))paint();
    else refreshGlance(key);
  });
  ctx.shortcutsChanged.add(reflect);
  const refreshList=()=>{if(!sorting&&page.live())paint();};
  ctx.registryChanged.add(refreshList);
  return ()=>{
    observe?.disconnect();stopPin();stopOptions();scenes.destroy();stop();library.destroy();order.clear();
    ctx.registryChanged.delete(refreshList);
    ctx.shortcutsChanged.delete(reflect);
    for(const row of shelf.values())release(row);
    shelf.clear();
  };
}
