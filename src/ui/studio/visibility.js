import {attr,hidden as setHidden,pressed} from './controls.js';
import {holdView} from './hold-view.js';

// Temporary, page-local visibility. Do not close a window, tear down a plugin,
// pause a counter, or persist new "open" flags when the player needs space.
export function visibility(ctx) {
  const {scope,shell,info,floating,ui,win}=ctx;
  const {host,shadow}=shell;
  const controls=[],muted=new Set();
  let hidden=false,holding=false;
  const dock=shadow.querySelector('[data-quick-dock]');
  const targets=()=>[...win.document.querySelectorAll('[data-sgs-toolbox^="widget-"],[data-sgs-toolbox^="bar-"],[data-sgs-toolbox^="rail-"],[data-sgs-toolbox^="floating-"]')].filter(n=>!n.hidden);
  function refresh() {
    const visible=targets();
    if(!visible.length)hidden=false;
    const hide=holding?!hidden:hidden;
    for(const node of muted)if(!hide||!visible.includes(node)){
      node.removeAttribute('data-st-temporary-hide');muted.delete(node);
    }
    if(hide)for(const node of visible){
      node.toggleAttribute('data-st-temporary-hide',true);muted.add(node);
    }
    host.toggleAttribute('data-st-hidden',hidden);
    host.toggleAttribute('data-st-has-windows',!!visible.length);
    const help=hidden?'按住查看浮窗，松开收起':'按住看牌桌，松开恢复';
    if(dock){
      attr(dock,'title','快捷操作 · '+help);
      attr(dock,'aria-description',help);
    }
    for(const button of controls) {
      setHidden(button,!visible.length);
      const caption=hidden?'恢复局内浮窗':'暂时隐藏局内浮窗';
      attr(button,'aria-label',caption);pressed(button,hidden);
      attr(button,'title',caption+' · '+help);
      attr(button,'aria-description',help);
      if(button.dataset.mode!==String(hidden)){
        button.replaceChildren(ui.glyph(hidden?'eyeOff':'eye'));
        button.dataset.mode=String(hidden);
      }
    }
  }
  function toggle(){
    if(scope.closed||info.layouts.sync())return;
    cancelHold();
    hidden=!hidden;refresh();
  }
  function restore(){cancelHold();if(hidden){hidden=false;refresh();}}
  for(const target of [shadow.querySelector('.brand [data-feedback]'),shadow.querySelector('.st-dock-head .qd-icon')]){
    if(!target)continue;
    const button=ui.icon('暂时隐藏局内浮窗','eye',toggle);
    button.dataset.temporaryHide='';
    controls.push(button);target.before(button);
  }
  const cancelHold=holdView(ctx,[...controls,dock].filter(Boolean),value=>{
    holding=value;if(!scope.closed)refresh();
  });
  scope.add(info.subscribe((key,reason)=>{
    if(['data','day','deal','pair','choice','leave'].includes(reason))return;
    if(['scene','account','layout','bars','deck','ledger','results','assets'].includes(reason)){
      hidden=false;cancelHold();
    }
    refresh();
  }));
  scope.add(floating.subscribe(refresh));
  refresh();
  scope.add(()=>{
    for(const node of muted)node.removeAttribute('data-st-temporary-hide');
    for(const button of controls)button.remove();
    controls.length=0;muted.clear();
    host.removeAttribute('data-st-hidden');host.removeAttribute('data-st-has-windows');
  });
  return {restore,refresh};
}
