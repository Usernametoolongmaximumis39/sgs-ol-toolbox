import {PLANS,diagram,planFor} from './plan-model.js';
import {attr,label,text} from './controls.js';
import {clamp} from './layouts.js';

const caption='切换座舱形态';
// Lives beside the shell, not inside it: the visor is shorter than the list.
export function planMenu(ctx,plans){
  const {shell,ui,scope,win,viewport}=ctx,{shadow,host}=shell,{el,button,glyph}=ui;
  const mark=shadow.querySelector('.brand .mark');
  if(!mark)return ()=>{};
  const popup=el('div','plan-menu');
  popup.id='st-plan-menu';popup.hidden=true;
  popup.setAttribute('role','menu');popup.setAttribute('aria-label','座舱形态');
  mark.removeAttribute('aria-hidden');
  mark.setAttribute('role','button');mark.tabIndex=0;
  mark.setAttribute('aria-haspopup','menu');mark.setAttribute('aria-expanded','false');
  mark.setAttribute('aria-controls',popup.id);
  label(mark,caption);
  const badge=el('span','plan-badge-name');
  const arrow=glyph('chevron');
  arrow.classList.add('plan-badge-arrow');
  mark.append(badge,arrow);
  function syncBadge(){
    const current=planFor(plans.active());
    text(badge,current.label);
    label(mark,`${caption}（当前：${current.label}）`);
  }
  syncBadge();
  ctx.planChanged.add(syncBadge);
  const rows=PLANS.map(({id,label:name,note,art})=>{
    const row=button('',()=>{close(true);plans.select(id);},'plan-row');
    row.dataset.planOption=id;row.tabIndex=-1;
    row.setAttribute('role','menuitemradio');
    const copy=el('span','plan-copy');
    copy.append(el('strong','',name),el('small','',note));
    row.append(diagram(win.document,art),copy,glyph('check'));
    popup.append(row);
    return row;
  });
  shadow.append(popup);
  let observer;
  function paint(){
    for(const row of rows)attr(row,'aria-checked',row.dataset.planOption===plans.active());
  }
  function place(){
    const area=viewport(win),box=mark.getBoundingClientRect();
    const below=area.y+area.height-box.bottom,above=box.top-area.y;
    popup.style.maxHeight='';
    const down=below>=popup.offsetHeight+12||below>=above;
    popup.style.maxHeight=Math.max(80,Math.floor((down?below:above)-12))+'px';
    popup.style.left=clamp(box.left-5,area.x+4,Math.max(area.x+4,area.x+area.width-popup.offsetWidth-4))+'px';
    popup.style.top=(down?box.bottom+6:box.top-6-popup.offsetHeight)+'px';
  }
  function close(focus=false){
    if(popup.hidden)return;
    popup.hidden=true;attr(mark,'aria-expanded',false);
    observer?.disconnect();observer=undefined;
    win.removeEventListener('pointerdown',outside,true);
    if(focus)mark.focus({preventScroll:true});
  }
  function outside(e){
    const path=e.composedPath();
    if(!path.includes(popup)&&!path.includes(mark))close();
  }
  function show(){
    if(scope.closed||!popup.hidden||!mark.getClientRects().length)return;
    paint();
    popup.hidden=false;attr(mark,'aria-expanded',true);
    place();
    win.addEventListener('pointerdown',outside,true);
    observer=new win.MutationObserver(()=>{
      if(host.matches('[data-collapsed],[data-edge-hidden]'))close();else place();
    });
    observer.observe(host,{attributes:true,attributeFilter:['style','data-collapsed','data-edge-hidden']});
    (rows.find(row=>row.getAttribute('aria-checked')==='true')||rows[0]).focus({preventScroll:true});
  }
  // A drag started here would capture the pointer and swallow the click.
  scope.listen(mark,'pointerdown',e=>e.stopPropagation());
  scope.listen(mark,'click',()=>popup.hidden?show():close(true));
  scope.listen(mark,'keydown',e=>{
    if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||!['Enter',' ','ArrowDown'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    if(!e.repeat)show();
  });
  scope.listen(popup,'keydown',e=>{
    if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='Tab'){close(true);return;}
    const index=rows.indexOf(e.target.closest('.plan-row'));
    const next={ArrowDown:index+1,ArrowUp:index-1,Home:0,End:rows.length-1}[e.key];
    if(e.key!=='Escape'&&next===undefined)return;
    e.preventDefault();e.stopPropagation();
    if(e.key==='Escape')close(true);
    else rows[(next+rows.length)%rows.length].focus({preventScroll:true});
  });
  scope.listen(win,'resize',()=>close());
  scope.listen(win,'blur',()=>close());
  return ()=>{
    close();popup.remove();
    ctx.planChanged.delete(syncBadge);
    badge.remove();arrow.remove();
    for(const name of ['role','tabindex','aria-haspopup','aria-expanded','aria-controls','aria-label','title'])mark.removeAttribute(name);
    mark.setAttribute('aria-hidden','true');
  };
}
