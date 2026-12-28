import {observeSize} from './placement.js';

// With an on-screen keyboard, even a landscape tablet can have less than
// 300px available. Keep both command bars, and put the lower-frequency
// footer commands and status in a single popover. Reuse the actual controls.
// Layouts without a footer row ask for the same popover at any height.
export function shortPanel(ctx){
  const {shell,scope,ui,win}=ctx,{shadow,host}=shell;
  const panel=shadow.querySelector('.shell'),bar=shadow.querySelector('.qd-bar');
  const footer=shadow.querySelector('.footer'),status=shadow.querySelector('.status');
  const restore=()=>shadow.querySelector('.brand').after(status);
  const more=ui.icon('更多 · 状态、授权和版本信息','more',()=>toggle(!open));
  more.className='st-overflow';
  more.dataset.stMore='';
  more.hidden=true;
  more.setAttribute('aria-expanded','false');
  footer.id='st-footer';
  more.setAttribute('aria-controls',footer.id);
  bar.append(more);
  let open=false,short=false,tucked=false,moved=false;
  const position=()=>{
    if(!open)return;
    const area=panel.getBoundingClientRect(),row=bar.getBoundingClientRect(),own=more.getBoundingClientRect();
    // The commands may sit in a side column, or in a bar at the bottom.
    const side=row.width<60,up=!side&&row.top-area.top>area.height/2;
    const top=Math.ceil((side?own.top:row.bottom)-area.top)+(side?0:2),bottom=Math.ceil(area.bottom-row.top)+2;
    for(const [name,value] of Object.entries({
      top:up?'auto':top+'px',bottom:up?bottom+'px':'auto',
      side:side?Math.ceil(area.right-row.left)+3+'px':'7px',
      room:Math.max(60,Math.floor(area.height-(up?bottom:top)-8))+'px'
    }))footer.style.setProperty('--st-menu-'+name,value);
  };
  function focusAction(){
    // A changing scene can add an earlier status action. Start from the
    // same stable footer command, leaving status reachable with Shift+Tab.
    const buttons=[...footer.querySelectorAll('button:enabled:not([hidden])')].filter(node=>node.getClientRects().length);
    const first=buttons.find(node=>node.dataset.quickEntry==='access')||buttons[0];
    first?.focus({preventScroll:true});
  }
  function toggle(value,restore=false){
    if(value)ctx.plans?.unfold();
    open=tucked&&value;
    host.toggleAttribute('data-st-more',open);
    more.setAttribute('aria-expanded',String(open));
    if(open){
      position();
      footer.scrollTop=0;
      focusAction();
    }else if(restore&&tucked)more.focus({preventScroll:true});
  }
  function size(){
    if(host.hasAttribute('data-collapsed')){if(open)toggle(false);return;}
    // A folded visor is low by design, not because the screen is short.
    const mode=ctx.plans?.tuck(),compact=!ctx.plans?.folded()&&panel.clientHeight>0&&panel.clientHeight<450;
    const tuck=compact||!!mode,inside=compact||mode==='all';
    if(short===compact&&tucked===tuck&&moved===inside){position();return;}
    const wasMore=shadow.activeElement===more,wasFooter=footer.contains(shadow.activeElement),changed=tucked!==tuck;
    short=compact;tucked=tuck;
    host.toggleAttribute('data-st-short',short);
    host.toggleAttribute('data-st-tuck',tucked);
    more.hidden=!tucked;
    if(moved!==inside){
      moved=inside;
      if(moved)footer.prepend(status);
      else restore();
    }
    if(!changed){position();return;}
    if(tucked){
      if(wasFooter)more.focus({preventScroll:true});
    }else{
      toggle(false);
      if(wasMore)focusAction();
    }
  }
  const inside=e=>e.composedPath().some(n=>n===more||n===footer);
  const dismiss=e=>{if(open&&!inside(e))toggle(false);};
  scope.listen(win,'pointerdown',dismiss,true);
  scope.listen(win,'focusin',dismiss,true);
  scope.listen(win,'blur',()=>{if(open)toggle(false);});
  scope.listen(shadow,'keydown',e=>{
    if(!open||e.key!=='Escape'||e.isComposing)return;
    e.preventDefault();e.stopPropagation();toggle(false,true);
  },true);
  scope.listen(footer,'click',e=>{
    if(open&&e.target.closest('button'))toggle(false,footer.contains(shadow.activeElement));
  });
  const observer=observeSize(win,panel,size);
  size();
  ctx.planChanged.add(size);
  scope.listen(win,'resize',size);
  scope.add(()=>{
    observer?.disconnect();restore();more.remove();toggle(false);
    host.removeAttribute('data-st-short');host.removeAttribute('data-st-tuck');footer.removeAttribute('id');
  });
}
