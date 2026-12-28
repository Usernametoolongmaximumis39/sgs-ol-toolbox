import {benchBounds} from './workbench-model.js';
import {benchList} from './workbench-list.js';
import {attr,label} from './controls.js';
import styles from './workbench.css';

export function setupWorkbench(ctx){
  const {ui,shell,win,viewport,info,scope}=ctx;
  const {shadow,host}=shell;
  const {el,icon,button,glyph}=ui;
  const toggle=button('',()=>session?end(true):open(),'wb-toggle');
  toggle.dataset.workbenchToggle='';
  toggle.append(glyph('layout'),el('span','','工作台'));
  toggle.setAttribute('aria-haspopup','dialog');
  toggle.setAttribute('aria-controls','st-workbench');
  // The visibility button appears when the first window opens. Keep that
  // variable group to the left, so another click still targets this button.
  const anchor=shadow.querySelector('.brand [data-feedback],.brand [data-collapse]');
  if(!anchor)return;
  let session,draft={};
  function reflect(){
    attr(toggle,'aria-expanded',!!session);
    label(toggle,session?'关闭工作台':'打开工作台 · 挑选功能和组件');
    host.toggleAttribute('data-workbench',!!session);
  }
  function end(restore=false,reset=false){
    if(reset)draft={};
    if(!session)return;
    const {layer,list}=session;
    session=null;
    if(!reset)list?.remember();
    list?.dispose();
    if(layer.open)layer.close();
    layer.remove();
    reflect();
    if(restore&&toggle.isConnected&&!host.hasAttribute('data-collapsed'))toggle.focus({preventScroll:true});
  }
  function position(){
    if(!session)return;
    if(scope.closed||!host.isConnected||host.hasAttribute('data-collapsed')){end();return;}
    const hud=host.getBoundingClientRect(),target=benchBounds(viewport(win),hud);
    const {layer}=session;
    const modeChanged=session.overlay!==target.overlay;
    const focus=modeChanged&&layer.contains(shadow.activeElement)&&shadow.activeElement;
    if(modeChanged&&layer.open)layer.close();
    session.overlay=target.overlay;
    layer.dataset.side=target.overlay?'center':target.side;
    const left=target.x-(target.overlay?0:hud.left),top=target.y-(target.overlay?0:hud.top);
    Object.assign(layer.style,{left:left+'px',top:top+'px',width:target.width+'px',height:target.height+'px'});
    if(layer.open)return;
    try{
      if(target.overlay)layer.showModal();
      else layer.show();
    }catch{
      end(true);
      shell.notify('当前浏览器无法展开工作台，可从「常用」挑选组件。');
      return;
    }
    if(focus)focus.focus({preventScroll:true});
  }
  function open(){
    if(session||scope.closed||info.layouts.sync())return;
    const owner=info.owner();
    if(draft.owner!==owner)draft={owner};
    shell.reveal();
    const layer=el('dialog','wb-directory');
    layer.id='st-workbench';
    const title=el('h2','','工作台');
    title.id='st-workbench-title';
    layer.setAttribute('aria-labelledby',title.id);
    const head=el('div','wb-head'),bar=el('div','wb-search'),query=el('input');
    query.type='search';query.placeholder='查功能或组件';query.autocomplete='off';query.maxLength=90;
    query.setAttribute('aria-label','在工作台查找功能或组件');
    const reset=icon('清空搜索','close'),close=icon('收起工作台','close',()=>end(true));
    reset.hidden=true;
    reset.dataset.wbReset='';close.dataset.wbClose='';
    bar.append(glyph('search'),query,reset);
    const mobile=host.hasAttribute('data-mobile')||win.matchMedia?.('(pointer:coarse)').matches;
    (mobile?close:query).autofocus=true;
    head.append(glyph('layout'),title,bar,close);
    const figures=el('div','wb-figures'),categories=el('div','wb-categories'),main=el('div','wb-main');
    categories.setAttribute('role','group');categories.setAttribute('aria-label','功能分类');
    const foot=el('div','wb-foot'),count=el('span'),status=el('span');
    count.setAttribute('role','status');
    foot.append(count,status);
    layer.append(head,figures,categories,main,foot);
    session={layer};
    const live=()=>!scope.closed&&session?.layer===layer&&layer.isConnected&&owner===info.owner();
    const closeOverlay=()=>{if(session?.overlay)end();};
    layer.addEventListener('cancel',e=>{e.preventDefault();if(live())end(true);});
    layer.addEventListener('close',()=>{if(live()&&!layer.open)end();});
    layer.addEventListener('keydown',e=>{
      if(!live()||e.isComposing||e.defaultPrevented||e.keyCode===229)return;
      if(e.key==='Escape'){
        e.preventDefault();
        if(query.value)session.list.clear();
        else end(true);
      }else if(e.key==='/'&&e.target!==query&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
        e.preventDefault();query.focus({preventScroll:true});query.select();
      }
    });
    layer.addEventListener('click',e=>{
      if(e.target!==layer||!session?.overlay)return;
      const b=layer.getBoundingClientRect();
      if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)end(true);
    });
    for(const type of ['keydown','keyup','keypress','pointerdown','pointermove','pointerup','click','dblclick','wheel','touchstart','touchmove','touchend'])
      layer.addEventListener(type,e=>e.stopPropagation());
    shadow.append(layer);
    reflect();
    position();
    if(!live())return;
    session.list=benchList(ctx,layer,{query,reset,figures,categories,main,count,status},draft,{live,closeOverlay});
    (mobile?close:query).focus({preventScroll:true});
  }
  const style=el('style','',styles);
  shadow.append(style);
  anchor.before(toggle);
  reflect();
  scope.add(info.subscribe((_,reason)=>{if(reason==='account')end(false,true);}));
  scope.add(()=>{end();style.remove();toggle.remove();});
  return {open,close:()=>end(),position,rect:()=>session?.layer.getBoundingClientRect()};
}
