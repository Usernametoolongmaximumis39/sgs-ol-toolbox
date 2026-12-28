import {attr} from './controls.js';
import {observeSize} from './placement.js';
import {panelLabel} from './panel-label.js';

// Keep the original headings and their plugin lifecycle. When a title is
// active, its category list floats over the body without changing its height.
// With everything folded, the same titles form the page itself.
export function pluginMenu(ctx,content,header,choose,switcher,cleanups,category){
  const {win,ui}=ctx;
  // The dual layout keeps this same list open as a column beside the body.
  const pinnable=category!=='manage'&&category!=='appearance'&&header.parentElement===content;
  const shade=ui.el('div','st-picker-cover');
  shade.setAttribute('aria-hidden','true');
  shade.hidden=true;
  const siblings=ui.el('div','st-siblings');
  siblings.setAttribute('role','tablist');
  siblings.setAttribute('aria-label','当前分类功能');
  siblings.hidden=true;
  const catJump=ui.el('div','st-cat-jump');
  catJump.setAttribute('role','group');
  catJump.setAttribute('aria-label','切换分类');
  const navButtons=()=>[...ctx.shell.shadow.querySelectorAll('.nav button[data-category]')];
  function syncCategories(){
    const navs=navButtons();
    if(!navs.length){catJump.hidden=true;return;}
    catJump.replaceChildren(...navs.map(nav=>{
      const id=nav.dataset.category;
      const name=nav.querySelector('span:not(.nav-alert)')?.textContent.trim()||nav.title||id;
      const b=ui.button(name,()=>{
        if(open())expand(false);
        nav.click();
      },'st-cat-chip');
      b.dataset.catJump=id;
      const active=id===category||(category==='appearance'&&id==='manage');
      attr(b,'aria-current',active?'page':false);
      return b;
    }));
  }
  // The picker also lists unavailable plugins and the explicit collapse
  // action. Direct tabs must never redirect to the market or fold a panel.
  let restoreTab;
  function syncSiblings(){
    const list=buttons().filter(btn=>!btn.hasAttribute('data-market-placeholder'));
    const show=floating&&!pinned&&list.length>1;
    siblings.hidden=!show;
    if(!show){siblings.replaceChildren();return;}
    const current=list.find(btn=>btn.getAttribute('aria-current')==='true');
    const visible=list.length>6?list.slice(0,5):list;
    if(current&&!visible.includes(current))visible[4]=current;
    const chips=visible.map(btn=>{
      const title=btn.querySelector('.plugin-title')?.textContent?.trim()||btn.getAttribute('aria-label')||'';
      const chip=ui.button('',()=>{
        if(open())expand(false);
        if(btn.getAttribute('aria-current')==='true')return;
        restoreTab=btn;
        btn.click();
      },'st-sibling-chip');
      panelLabel(ui,chip,title,btn.querySelector('svg'));
      chip.setAttribute('role','tab');
      const body=btn.getAttribute('aria-controls');
      if(body)chip.setAttribute('aria-controls',body);
      const isCurrent=btn===current;
      attr(chip,'aria-selected',isCurrent);
      attr(chip,'aria-current',isCurrent?'true':false);
      chip.tabIndex=isCurrent||(!current&&btn===list[0])?0:-1;
      return chip;
    });
    if(list.length>6){
      const more=ui.button('全部 '+list.length,()=>expand(true,true),'st-sibling-chip');
      more.prepend(ui.glyph('more'));
      more.setAttribute('aria-controls',switcher.id);
      chips.push(more);
    }
    siblings.style.setProperty('--st-cols',chips.length===4||chips.length===2?2:3);
    const focused=siblings.getRootNode().activeElement;
    const oldTarget=siblings.contains(focused)&&focused.getAttribute('aria-controls');
    siblings.replaceChildren(...chips);
    if(restoreTab===current&&current)chips[visible.indexOf(current)].focus({preventScroll:true});
    else if(oldTarget)chips.find(chip=>chip.getAttribute('aria-controls')===oldTarget)?.focus({preventScroll:true});
    restoreTab=undefined;
  }
  siblings.onkeydown=e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
    const tabs=[...siblings.querySelectorAll('[role=tab]')],i=tabs.indexOf(e.target);
    if(i<0)return;
    const columns=Number(siblings.style.getPropertyValue('--st-cols'));
    const vertical=e.key==='ArrowUp'||e.key==='ArrowDown';
    const items=vertical?tabs.filter((_,j)=>i%columns===j%columns):tabs;
    const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1}[e.key];
    const index=e.key==='Home'?0:e.key==='End'?items.length-1:delta?(items.indexOf(e.target)+delta+items.length)%items.length:-1;
    if(index<0)return;
    e.preventDefault();e.stopPropagation();
    items[index].focus({preventScroll:true});
  };
  switcher.id='st-category-options';
  choose.setAttribute('aria-controls',switcher.id);
  switcher.before(catJump,siblings);
  header.append(shade);
  let floating=false,expanded=false,pinned=false;
  const open=()=>expanded&&floating&&!pinned;
  const buttons=()=>[...switcher.querySelectorAll('button.plugin-toggle:not(:disabled)')];
  function size(){
    if(!open())return;
    const remain=content.getBoundingClientRect().bottom-header.getBoundingClientRect().bottom;
    if(remain<=0)return;
    header.style.setProperty('--st-room',Math.floor(remain)+'px');
    header.toggleAttribute('data-tight',remain<196);
  }
  const resize=[observeSize(win,content,size),observeSize(win,header,size)];
  function describe(){
    const known=new Map(ctx.manager.list().map(item=>[item.id,item]));
    for(const btn of buttons()){
      const item=known.get(btn.dataset.pluginToggle);
      const description=item?.description;
      const title=btn.getAttribute('aria-label')||btn.querySelector('.plugin-title')?.textContent;
      if(description&&!btn.hasAttribute('data-market-placeholder')){
        attr(btn,'data-about',description);
        attr(btn,'aria-description',description);
        btn.title=title+' · '+description;
      }else{
        btn.removeAttribute('data-about');btn.removeAttribute('aria-description');
      }
    }
  }
  function visible(btn){
    const area=switcher.getBoundingClientRect(),rect=btn?.getBoundingClientRect();
    if(!rect)return;
    if(rect.top<area.top+4)switcher.scrollTop-=area.top+4-rect.top;
    else if(rect.bottom>area.bottom-4)switcher.scrollTop+=rect.bottom-area.bottom+4;
  }
  function focus(btn){
    if(!btn)return;
    btn.focus({preventScroll:true});visible(btn);
  }
  function expand(value,focusSelection=false){
    const wasOpen=open();
    // Opening replaces the sibling rows with a category strip (none in
    // port). Keep the panel underneath the floating menu in place.
    const before=value&&floating&&!pinned&&!wasOpen?header.offsetHeight:0;
    expanded=!!value||!floating||pinned;
    switcher.hidden=!expanded;
    attr(choose,'aria-expanded',expanded);
    header.toggleAttribute('data-selecting',open());
    shade.hidden=!open();
    if(!open())header.style.removeProperty('margin-bottom');
    else if(before)header.style.marginBottom=(before-header.offsetHeight)+'px';
    if(!expanded)return;
    describe();
    size();
    if(!wasOpen||focusSelection){
      const selected=switcher.querySelector('[aria-current=true]')||buttons()[0];
      if(focusSelection)focus(selected);
      else if(open())visible(selected);
    }
  }
  function sync(direct,current){
    // During a reload the selected title can disappear, then reappear in
    // a second batch of changes. Neither batch is a user's choice. Keep
    // the opener focusable and the menu in place across the entire gap.
    const keep=!direct&&open(),wasPinned=pinned;
    pinned=pinnable&&!direct&&!!ctx.plans?.pinned();
    content.toggleAttribute('data-plan-pinned',pinned);
    floating=!direct&&(!!current||keep);
    header.toggleAttribute('data-st-picker',!direct);
    header.toggleAttribute('data-inline-choices',!direct&&!floating&&!pinned);
    choose.disabled=!floating||pinned;
    syncCategories();
    syncSiblings();
    expand(keep);
    if(pinned&&!wasPinned)visible(current);
  }
  function close(){
    if(open())expand(false);
  }
  function dismiss(){
    if(!open())return;
    expand(false);
    choose.focus({preventScroll:true});
  }
  function outside(e){
    if(!open()||e.composedPath().includes(header))return;
    expand(false);
  }
  function escape(e){
    if(!open()||e.key!=='Escape'||e.defaultPrevented||e.isComposing)return;
    e.preventDefault();e.stopPropagation();dismiss();
  }
  function keys(e){
    if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
    const options=buttons();
    const i=options.indexOf(e.target);
    if(i<0)return;
    let target;
    if(e.key==='ArrowDown'||e.key==='ArrowRight')target=options[(i+1)%options.length];
    if(e.key==='ArrowUp'||e.key==='ArrowLeft')target=options[(i+options.length-1)%options.length];
    if(e.key==='Home')target=options[0];
    if(e.key==='End')target=options.at(-1);
    if(!target)return;
    e.preventDefault();e.stopPropagation();
    focus(target);
  }
  shade.onclick=dismiss;
  choose.onclick=e=>expand(!expanded,!expanded&&!e.detail);
  choose.onkeydown=e=>{
    if(!['ArrowDown','ArrowUp'].includes(e.key)||e.altKey||e.ctrlKey||e.metaKey)return;
    e.preventDefault();e.stopPropagation();
    expand(true);
    focus(e.key==='ArrowUp'?buttons().at(-1):buttons()[0]);
  };
  header.addEventListener('pointerdown',e=>{
    if(open()&&e.target.closest('.st-picker')&&!choose.contains(e.target))expand(false);
  },true);
  switcher.addEventListener('keydown',keys);
  switcher.addEventListener('click',e=>{if(e.target.closest('.plugin-toggle'))close();});
  switcher.addEventListener('focusin',e=>{if(open())visible(e.target);});
  win.addEventListener('pointerdown',outside,true);
  win.addEventListener('focusin',outside,true);
  win.addEventListener('keydown',escape,true);
  cleanups.push(()=>{
    win.removeEventListener('pointerdown',outside,true);
    win.removeEventListener('focusin',outside,true);
    win.removeEventListener('keydown',escape,true);
    for(const ob of resize)ob?.disconnect();
    siblings.remove();catJump.remove();
    content.removeAttribute('data-plan-pinned');
  });
  return {sync,close};
}
