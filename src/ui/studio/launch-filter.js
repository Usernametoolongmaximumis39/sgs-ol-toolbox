import {attr,label,pressed,text} from './controls.js';
import {observeSize} from './placement.js';

const names={game:'牌局',automation:'自动',tools:'工具',manage:'管理',info:'信息',appearance:'外观'};
const groupName={plugins:'分类',parts:'插件'};

function folders(item,kind){
  if(kind==='parts')return [[item.part.id,item.part.plugin]];
  return (item.categories||[]).map(id=>[id,names[id]||id]);
}

export function groupChoices(items,kind){
  const choices=new Map();
  for(const item of items){
    for(const [id,name] of folders(item,kind)){
      if(!choices.has(id))choices.set(id,{id,name,count:0});
      choices.get(id).count++;
    }
  }
  return [{id:'',name:'全部'+groupName[kind],count:items.length},...choices.values()];
}

// Filtering is local to a single tab. Typing without an explicit group can
// still find a matching item in a different tab, as in the global search.
export function libraryFilter(ctx,root,{tabs,filter,hint,items,panel,current,draw}){
  const {ui,win}=ctx,{el,button,glyph}=ui;
  const scroller=root.closest('.qd-page');
  const nav=el('div','st-index'),form=el('div','st-index-filter'),scope=button('',toggle,'st-index-toggle');
  const caption=el('span'),area=el('div','st-index-body'),chooser=el('div','st-index-choices');
  const summary=el('span','st-index-count');
  const lens=el('span','st-index-lens');
  const menu=el('div','st-index-grid');
  chooser.setAttribute('role','group');
  lens.append(glyph('search'));
  scope.append(caption,glyph('chevron'));
  form.append(lens,filter,scope);
  nav.append(tabs,form);
  chooser.append(summary,menu);
  area.append(chooser,hint,items,panel);
  root.append(nav,area);
  const selected=new Map();
  let mode='',choices=[],open=false,remember=0,signature='',pinned=false;
  const active=()=>selected.get(mode)||'';
  const supports=kind=>Object.hasOwn(groupName,kind);
  const getTop=()=>scroller.getBoundingClientRect().top;
  function resize(){
    const h=scroller.clientHeight;
    if(!h||!nav.offsetHeight)return;
    nav.toggleAttribute('data-small',h<205);
    const reserve=(h<205?tabs.offsetHeight:nav.offsetHeight);
    const padding=(reserve+5)+'px';
    if(area.style.getPropertyValue('--st-scope-height')!==padding)area.style.setProperty('--st-scope-height',padding);
    area.style.minHeight=pinned?Math.max(0,h-nav.offsetHeight)+'px':'';
  }
  const observers=[observeSize(win,nav,resize),observeSize(win,scroller,resize)];
  function rememberPosition(){
    pinned=nav.getBoundingClientRect().top<=getTop()+1;
    if(pinned)resize();
    return scroller.scrollTop;
  }
  function showStart(){
    resize();
    const overflow=nav.getBoundingClientRect().bottom-area.getBoundingClientRect().top;
    if(overflow>0.5)scroller.scrollTop-=Math.round(overflow);
  }
  function renderChoices(){
    const next=JSON.stringify([mode,active(),choices]);
    if(signature===next)return;
    signature=next;
    const old=menu.getRootNode().activeElement?.dataset?.groupKey;
    const fragment=win.document.createDocumentFragment();
    for(const {id,name,count} of choices){
      const entry=button('',()=>{
        if(!current())return;
        selected.set(mode,id);
        open=false;draw();showStart();scope.focus({preventScroll:true});
      });
      entry.dataset.groupKey=id;
      entry.append(el('span','',name),el('small','',String(count)));
      pressed(entry,id===active());label(entry,name+' · '+count+' 项');
      fragment.append(entry);
    }
    menu.replaceChildren(fragment);
    if(old!=null)[...menu.children].find(n=>n.dataset.groupKey===old)?.focus({preventScroll:true});
  }
  function cancel(){
    open=false;draw();scroller.scrollTop=remember;scope.focus({preventScroll:true});
  }
  function toggle(e){
    if(!current())return;
    if(open){cancel();return;}
    remember=rememberPosition();
    open=true;draw();showStart();
    if(!e?.detail)menu.querySelector('[aria-pressed=true]')?.focus();
    else scope.focus({preventScroll:true});
  }
  function paint(kind,all,found){
    if(mode!==kind){mode=kind;open=false;}
    const supported=supports(kind);
    if(supported){
      choices=groupChoices(all,kind);
      if(!choices.some(c=>c.id===active()))selected.delete(kind);
    }
    scope.hidden=!supported;
    form.hidden=filter.hidden=kind==='floats';
    if(supported){
      const chosen=choices.find(c=>c.id===active());
      text(caption,active()?chosen.name:'按'+groupName[kind]);
      label(scope,(open?'收起':'展开')+'筛选 · '+chosen.name);
      attr(scope,'aria-expanded',String(open));
      scope.toggleAttribute('data-filtered',!!active());
    }
    chooser.hidden=!open;
    panel.hidden=open;
    hint.hidden=items.hidden=open||kind==='floats';
    if(open){
      const prompt='按'+groupName[kind]+'筛选'+(mode==='parts'?'组件':'功能');
      text(summary,prompt);
      chooser.setAttribute('aria-label',prompt);
      renderChoices();
    }
    resize();
    return active()?found.filter(x=>folders(x,mode).some(([id])=>id===active())):found;
  }
  function navigate(e){
    if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
    if(e.key==='Escape'&&open){
      e.preventDefault();e.stopPropagation();cancel();return;
    }
    const from=e.target;
    if(open&&menu.contains(from)&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
      const all=[...menu.children],index=all.indexOf(from);
      const delta={ArrowUp:-2,ArrowDown:2,ArrowLeft:-1,ArrowRight:1,Home:-index,End:all.length-1-index};
      e.preventDefault();e.stopPropagation();all[Math.max(0,Math.min(all.length-1,index+delta[e.key]))]?.focus();
      return;
    }
    if(open)return;
    if(from===filter&&e.key==='ArrowDown'){
      e.preventDefault();e.stopPropagation();items.querySelector('.st-launch-open')?.focus();return;
    }
    const row=from.closest('.st-launch-row');
    if(!row||!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    const columns=[...row.children],column=columns.indexOf(from);
    const next={ArrowUp:row.previousElementSibling,ArrowDown:row.nextElementSibling,
      Home:items.firstElementChild,End:items.lastElementChild}[e.key];
    if(!next){if(e.key==='ArrowUp')filter.focus();return;}
    const cell=next.children[column];
    (cell&&!cell.hidden?cell:next.firstElementChild).focus();
  }
  root.addEventListener('keydown',navigate);
  function reveal(e){
    if(!area.contains(e.target))return;
    const target=e.target.getBoundingClientRect(),top=nav.getBoundingClientRect().bottom+4;
    if(target.top<top&&target.height>0)scroller.scrollTop-=Math.ceil(top-target.top);
  }
  root.addEventListener('focusin',reveal);
  return {
    paint,showStart,
    beforeChange(){rememberPosition();open=false;},
    clearGroup(kind){selected.delete(kind);},
    scoped(){return !!active();},
    choosing(){return open;},
    destroy(){
      for(const observer of observers)observer?.disconnect();
      root.removeEventListener('keydown',navigate);
      root.removeEventListener('focusin',reveal);
    }
  };
}
