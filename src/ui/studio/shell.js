import {pressed,label,text} from './controls.js';
import {createFloating} from './floating.js';
import {quickDock} from './compact.js';
import {createRail} from './rail.js';
import {expandHome} from './home-options.js';
import {pluginMenu} from './plugin-menu.js';
import {panelHistory} from './panel-history.js';
import chromeStyles from './chrome.css';
import surface from './surface.css';
import {visibility} from './visibility.js';
import {createParts} from './parts.js';
import partStyles from './parts.css';
import pluginStyles from './plugins.css';
import pluginFit from './plugin-fit.css';
import {initHeight} from './height.js';
import {shortPanel} from './short-panel.js';
import {contextBar} from './context-bar.js';
import {setupWorkbench} from './workbench.js';
import {appearance,holdFontWidth} from './appearance.js';
import palette from './palette.css';
import shellStyles from './shell.css';
import workspaceStyles from './workspace.css';
import previewStyles from './metric-preview.css';
import barStyles from './bar-editor.css';
import prepStyles from './deck-prep.css';
import {management,initManagement} from './management.js';
import manageStyles from './management.css';
import libraryStyles from './library.css';

import {favorite,saved,launchpad} from './shortcuts.js';
import {orderKeys} from './favorite-order.js';
import shortcutStyles from './shortcuts.css';

function organize(ctx,content,cleanups,category) {
  management(ctx,content,cleanups);
  const {ui,win,scope}=ctx;
  const {el,icon,button,glyph}=ui;
  const header=content.querySelector('.plugin-header'),switcher=header?.querySelector('.plugin-switcher');
  if(!switcher||switcher.children.length<1)return;
  if(category==='appearance')appearance(ctx,content,switcher,cleanups);
  const row=el('div','st-picker');
  const choose=button('',null,'st-choose');
  const name=el('strong'),mark=el('span'),count=el('small');
  choose.append(mark,name,count,glyph('chevron'));
  let selected,presented,pressedFor;
  const star=icon('加入常用','star',()=>{
    const requested=pressedFor||presented;
    pressedFor=undefined;
    if(!star.isConnected||!selected||!requested||requested!==presented)return;
    if(ctx.info.layouts.sync()||ctx.info.owner()!==presented.account||selected!==presented.id)return;
    favorite(ctx,selected,star);
  });
  star.onpointerdown=()=>{pressedFor=presented;};
  star.onpointercancel=()=>{pressedFor=undefined;};
  star.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')pressedFor=presented;};
  const all=icon('单独显示组件','layout',()=>{
    if(!selected||!ctx.parts.available(selected))return;
    ctx.desk.open('widgets',{tab:'parts',plugin:selected});
  });
  all.dataset.chooseParts='';
  all.title='单独显示组件 · 按住 Alt 点击可在原面板挑选';
  row.append(choose,star,all);
  switcher.before(row);
  const detach=ctx.floating.picker(row,()=>selected,category);
  cleanups.push(detach.dispose);
  function refreshActions(){
    all.hidden=!selected||!ctx.parts.available(selected);
    const chosen=saved(ctx).includes(selected);
    star.hidden=!selected||!ctx.manager.list().some(i=>i.id===selected);
    pressed(star,chosen);label(star,chosen?'从常用移除':'加入常用');
    detach.refresh();
  }
  const menu=pluginMenu(ctx,content,header,choose,switcher,cleanups,category);
  function read(){
    // The empty skin slot may follow both built-ins before any UI plugin
    // is installed. Keep the font and theme tools directly accessible.
    const direct=content.classList.contains('appearance-page')&&switcher.children.length<=3&&!switcher.querySelector('[data-plugin-toggle]');
    if(direct)row.remove();
    else if(row.parentNode!==header)switcher.before(row);
    const bodies=[...content.querySelectorAll(':scope > .plugin-group > .plugin-body')];
    const current=switcher.querySelector('[aria-current=true]');
    const active=bodies.filter(body=>!body.hidden);
    selected=current?.dataset.pluginToggle;
    if(presented?.account!==ctx.info.owner()||presented?.id!==selected)presented={account:ctx.info.owner(),id:selected};
    mark.replaceChildren(current?.querySelector('svg')?.cloneNode(true)||glyph(category));
    text(name,current?.getAttribute('aria-controls')==='core-font-settings'?(ctx.planPicker?'字号、形态与配色':'字号与配色'):current?.querySelector('.plugin-title')?.textContent||'选择功能');
    label(choose,name.textContent+' · '+switcher.children.length+' 项功能'+(current?' · 点击切换':''));
    text(count,switcher.children.length+' 项');
    refreshActions();
    for(const body of bodies)body.parentElement.classList.toggle('st-background',!direct&&active.length>1&&body!==active[0]&&!body.hidden);
    menu.sync(direct,current);
  }
  read();
  const observer=new win.MutationObserver(read);
  observer.observe(switcher,{subtree:true,attributes:true,childList:true,attributeFilter:['aria-current','aria-expanded']});
  const stop=ctx.info.subscribe((_,reason)=>{if(reason==='account'){menu.close();read();}});
  ctx.shortcutsChanged.add(read);ctx.planChanged.add(read);
  cleanups.push(()=>{
    observer.disconnect();stop();
    ctx.shortcutsChanged.delete(read);ctx.planChanged.delete(read);
  });
  switcher.addEventListener('click',e=>{
    if(!e.target.closest('.plugin-toggle'))return;
    scope.timeout(()=>{
      if(row.isConnected&&switcher.hidden&&!header.getRootNode().activeElement?.matches('.st-sibling-chip'))choose.focus({preventScroll:true});
    },0);
  });
  return {refreshActions};
}
export function enhance(ctx) {
  ctx.history=panelHistory(ctx.info,ctx.desk,ctx.scope);
  ctx.orderStep=orderKeys(ctx);
  ctx.shortcutsChanged=new Set();
  ctx.planChanged=new Set();
  ctx.desk.holdFontWidth=()=>holdFontWidth(ctx);
  // A scene can change its registered panels after the layout notification
  // has already fired, or without changing layouts at all.
  ctx.registryChanged=new Set();
  let scheduled=false;
  ctx.desk.registryChanged=()=>{
    if(scheduled||ctx.scope.closed)return;
    scheduled=true;
    Promise.resolve().then(()=>{
      scheduled=false;
      if(ctx.scope.closed)return;
      for(const refresh of ctx.registryChanged)refresh();
    });
  };
  const reflect=key=>{
    if(key!==null&&key!==ctx.settings.prefix+'studio.shortcuts.v1:'+ctx.info.owner())return;
    for(const fn of [...ctx.shortcutsChanged])fn();
  };
  ctx.scope.add(ctx.settings.subscribe(reflect));
  ctx.scope.listen(ctx.win,'storage',e=>{if(e.storageArea===ctx.settings.storage)reflect(e.key);});
  const original=ctx.coreStyles;
  ctx.coreStyles=()=>original()+pluginStyles+pluginFit+partStyles;
  ctx.floating=ctx.desk.floating=createFloating(ctx);
  ctx.parts=createParts(ctx);
  quickDock(ctx,saved);
  ctx.visibility=visibility(ctx);
  ctx.rail=ctx.desk.rail=createRail(ctx,saved);
  initManagement(ctx);
  const {shell,ui,scope,desk}=ctx,{shadow,host}=shell;
  const marketStyles=typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__
    ? '' : ctx.microclient ? '' : libraryStyles;
  const style=ui.el('style','',palette+shellStyles+workspaceStyles+previewStyles+barStyles+manageStyles+marketStyles+shortcutStyles+pluginStyles+pluginFit+partStyles+chromeStyles+surface+prepStyles);
  shadow.append(style);
  const mark=shadow.querySelector('.mark');
  const update=shadow.querySelector('.brand [data-update-hint]');
  mark.replaceChildren(ui.glyph('layers'));
  host.dataset.uiPlan='core';
  function refreshPlan() {
    for(const notify of ctx.planChanged)notify();
    shell.render();
    shell.fitHUD(true);
    shell.syncGameViewport();
  }
  desk.mountPlans=(planScope,mount)=>{
    if(ctx.plans)throw Error('座舱形态已经加载');
    const planContext={...ctx,scope:planScope};
    planScope.add(()=>{
      delete ctx.plans;
      delete ctx.planPicker;
      host.dataset.uiPlan='core';
      if(!scope.closed)refreshPlan();
    });
    ctx.planPicker=mount(planContext);
    ctx.plans=planContext.plans;
    refreshPlan();
  };
  const nav=shadow.querySelector('.nav'),footer=shadow.querySelector('.footer'),brand=shadow.querySelector('.brand-name');
  const bar=shadow.querySelector('.qd-bar');
  const home=desk.register('home','常用','我的常用',(root,page)=>launchpad(ctx,root,page));
  desk.expanded=()=>{
    // The folded visor is a deliberate choice for the middle of a game.
    if(!ctx.plans?.folded())expandHome(ctx);
  };
  const titles={home:['常用','star'],widgets:['信息窗','windows'],search:['找功能','search'],access:['授权','access'],origin:['服务说明','info']};
  const aux=ui.el('div','st-aux');
  for(const [key,[title,shape]] of Object.entries(titles)){
    const btn=bar.querySelector('[data-quick-entry='+key+']');
    if(!btn)continue;
    btn.replaceChildren(ui.glyph(shape),ui.el('span','',title));
    label(btn,title);
    if(['origin','access'].includes(key))aux.append(btn);
  }
  bar.prepend(home);
  const find=bar.querySelector('[data-quick-entry=search]');
  if(find){
    const key=ui.el('kbd','','/');
    key.setAttribute('aria-hidden','true');
    find.append(key);
    find.setAttribute('aria-keyshortcuts','/');
    find.title='找功能 · 在工具箱内按 /';
    // Never intercept a chat message, game command, control or IME session.
    scope.listen(shadow,'keydown',event=>{
      if(event.key!=='/'||event.isComposing||event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||
        !event.target.closest?.('.shell')||event.target.isContentEditable||
        event.target.closest('input,textarea,select,dialog,[role=textbox],[role=combobox],[contenteditable]')||
        host.hasAttribute('data-collapsed')||host.hasAttribute('data-edge-hidden'))return;
      event.stopPropagation();event.preventDefault();
      if(event.repeat)return;
      const field=host.dataset.quick==='search'&&shadow.querySelector('.st-search input');
      if(field)field.focus();
      else desk.open('search');
    });
  }
  footer.prepend(aux);
  footer.before(nav);
  const title = ui.el('span','st-brand',ctx.beta ? '测试版' : '工具箱');
  if (ctx.beta) {
    title.style.cssText = 'display:inline-flex;white-space:nowrap;color:var(--gold);font-size:13px;letter-spacing:0';
    brand.style.minWidth = '40px';
  }
  brand.prepend(title);
  // The first catalog can arrive in the middle of a press. Let its
  // shortcut take space from the caption, never from another action.
  if(update)brand.after(update);
  desk.organize=(...args)=>organize(ctx,...args);
  host.setAttribute('data-studio','');
  initHeight(ctx);
  contextBar(ctx);
  shortPanel(ctx);
  ctx.workbench=setupWorkbench(ctx);
}
