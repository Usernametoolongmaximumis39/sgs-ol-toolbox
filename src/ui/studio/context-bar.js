import {label,text} from './controls.js';
import {modeLabel} from './layouts.js';
import {arrangeDesktop} from './arranger.js';
import style from './context-bar.css';

// At rest show the active layout in the exact slot used for live game
// status. Keeping the organizer as one shared button prevents a press
// from being lost when game setup, deal and scene notifications overlap.
export function contextBar(ctx){
  const {shell,scope,info,desk,ui,win}=ctx;
  const {shadow}=shell;
  const status=shadow.querySelector('.status'),message=status.querySelector('span');
  const bar=ui.el('div','st-context');
  const open=()=>desk.open('widgets',{tab:'layout'});
  const current=ui.button('',open,'st-current');
  current.dataset.activeLayout='';
  current.append(ui.el('i'),ui.el('span'),ui.glyph('next'));
  const active=current.querySelector('span');
  const arrange=ui.action('整理','focus',()=>{
    if(scope.closed||info.layouts.sync()||close)return;
    close=arrangeDesktop(ctx,arrange,undefined,tab=>desk.open('widgets',{tab}),()=>{close=null;});
  },'st-arrange-now');
  arrange.lastChild.append(ui.el('bdi','','桌面'));
  arrange.dataset.desktopOpen='';
  label(arrange,'整理桌面上的浮窗和自选栏');
  let close;
  bar.append(current,arrange);
  status.after(bar);
  const link=ui.button('',()=>desk.open('widgets',{tab:'layout',status:message.textContent}),'st-live-link');
  link.setAttribute('aria-description','查看完整状态与当前布局');
  link.append(...status.childNodes);
  status.append(link);
  const css=ui.el('style','',style);
  shadow.append(css);
  function refresh(){
    const state=info.layouts.status();
    const where=modeLabel(state.environment);
    const source=state.key!==state.environment?where+' · '+state.name:where+' · '+(state.auto?'自动布局':'手动布局');
    text(active,source);
    label(current,'切换布局 · '+source);
  }
  const update=()=>{
    const content=message.textContent;
    if(link.title!==content)link.title=content;
  };
  const watcher=new win.MutationObserver(update);
  watcher.observe(message,{childList:true,characterData:true,subtree:true});
  refresh();update();
  scope.add(info.subscribe((_,reason)=>{if(['scene','layout','account'].includes(reason))refresh();}));
  scope.add(()=>{
    close?.();watcher.disconnect();css.remove();bar.remove();
    link.replaceWith(...link.childNodes);
  });
}
