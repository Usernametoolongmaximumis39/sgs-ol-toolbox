import {clamp} from './layouts.js';

// Keep the entire title row clear, including the second tap on More.
// On a very short landscape display there's often more room alongside it.
export function menuBox(rect,width,height,bounds) {
  const left=bounds.x+4,top=bounds.y+4;
  const right=bounds.x+bounds.width-4,bottom=bounds.y+bounds.height-4;
  const before=rect.top-top-4,after=bottom-rect.bottom-4;
  const below=after>=height||after>=before;
  const east=right-rect.right-4,west=rect.left-left-4;
  if(Math.max(before,after)<height&&Math.max(east,west)>=width){
    return {left:east>=width?rect.right+4:rect.left-width-4,
      top:clamp(rect.top,top,Math.max(top,bottom-height)),maxHeight:bottom-top};
  }
  return {left:clamp(rect.right-width,left,right-width),
    top:below?rect.bottom+4:Math.max(top,rect.top-height-4),
    maxHeight:Math.max(1,Math.floor(below?after:before))};
}

export function mountWindowMenu(ctx,key,{host,bar,menu,more}) {
  const {viewport,scope,win,raise}=ctx;
  menu.id='iw-actions';
  menu.setAttribute('role','group');
  menu.setAttribute('aria-label','窗口操作');
  more.setAttribute('aria-controls',menu.id);
  function align(){
    if(menu.hidden)return;
    const bounds=viewport(win),rect=bar.getBoundingClientRect();
    const width=Math.min(bounds.width-8,clamp(Math.round(rect.width),214,270));
    menu.style.width=width+'px';
    const height=Math.ceil(menu.scrollHeight)+2;
    const box=menuBox(rect,width,height,bounds);
    for(const field of ['left','top','maxHeight'])menu.style[field]=box[field]+'px';
  }
  function show(open,focus=false){
    menu.hidden=!open;
    more.setAttribute('aria-expanded',String(open));
    host.toggleAttribute('data-menu',open);
    if(open){
      raise(key);align();menu.scrollTop=0;
      if(focus)menu.querySelector('button:enabled:not([hidden])')?.focus({preventScroll:true});
    }
  }
  show(false);
  const outside=e=>{if(!menu.hidden&&!e.composedPath().includes(host))show(false);};
  scope.listen(win,'pointerdown',outside,true);
  scope.listen(win,'focusin',outside,true);
  scope.listen(menu,'keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const buttons=[...menu.querySelectorAll('button:not([hidden])')];
    const index=buttons.indexOf(e.target);
    if(index<0)return;
    const shift={ArrowUp:-2,ArrowDown:2,ArrowLeft:-1,ArrowRight:1,Home:-buttons.length,End:buttons.length}[e.key];
    if(!shift)return;
    e.preventDefault();
    let next=clamp(index+shift,0,buttons.length-1);
    while(buttons[next]?.disabled)next+=Math.sign(shift);
    const node=buttons[next];
    if(!node)return;
    node.focus({preventScroll:true});
    node.scrollIntoView({block:'nearest',inline:'nearest'});
  });
  return {align,show};
}
