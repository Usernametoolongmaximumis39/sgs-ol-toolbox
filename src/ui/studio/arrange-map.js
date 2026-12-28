import {visibleItems} from './arrange-items.js';
import {clamp} from './layouts.js';
import {label} from './controls.js';

// The small map is an entry into the full editor. Keep the draggable
// information window handles, and draw non-interfering footprints for
// counters and plugins behind them. No timer when the page is not visible.
export function mapPreview(ctx,map,empty,open){
  const {win,ui,bars,floating,parts,viewport}=ctx;
  const marks=new Map();
  const stage=ui.button('',e=>{
    const key=e.target.closest?.('[data-map-item]')?.dataset.mapItem;
    open(key);
  },'st-map-stage');
  label(stage,'放大并整理桌面');
  map.prepend(stage);
  let visible=false,frame,watched=new Set();
  function queue(){
    if(visible&&frame===undefined)frame=win.requestAnimationFrame(update);
  }
  const watch=new win.MutationObserver(queue);
  const resize=win.ResizeObserver?new win.ResizeObserver(queue):null;
  function update(){
    frame=undefined;
    if(!visible||!map.isConnected)return;
    const area=viewport(win);
    const items=visibleItems(ctx),wanted=new Set();
    empty.hidden=!!items.length;
    const targets=new Set(items.filter(i=>i.kind!=='widget').map(i=>i.host));
    if(targets.size!==watched.size||[...targets].some(node=>!watched.has(node))){
      watch.disconnect();resize?.disconnect();watched=targets;
      for(const node of watched){
        watch.observe(node,{attributes:true,attributeFilter:['style','hidden','data-float-minimized']});
        resize?.observe(node);
      }
    }
    for(const item of items){
      if(item.kind==='widget')continue;
      const {id,kind,name}=item;
      wanted.add(id);
      if(!marks.has(id)){
        const mark=ui.el('span');
        mark.setAttribute('aria-hidden','true');
        mark.dataset.mapItem=id;mark.dataset.kind=kind;
        mark.append(ui.glyph(item.icon));stage.append(mark);marks.set(id,mark);
      }
      const mark=marks.get(id);
      mark.title=name+' · 打开大图调整';
      const x=clamp((item.x-area.x)/Math.max(1,area.width-item.width));
      const y=clamp((item.y-area.y)/Math.max(1,area.height-item.height));
      Object.assign(mark.style,{
        left:x*100+'%',top:y*100+'%',width:clamp(item.width/area.width)*100+'%',height:clamp(item.height/area.height)*100+'%',
        transform:'translate('+(-x*100)+'%,'+(-y*100)+'%)'
      });
    }
    for(const [id,node] of marks)if(!wanted.has(id)){marks.delete(id);node.remove();}
    stage.hidden=!marks.size;
    map.toggleAttribute('data-many',items.length>=4);
  }
  function hide(){
    visible=false;
    if(frame!==undefined)win.cancelAnimationFrame(frame);
    frame=undefined;
    resize?.disconnect();watch.disconnect();watched.clear();
  }
  const stop=floating.subscribe(queue),partStop=parts.subscribe(queue);
  win.addEventListener('resize',queue);
  return {show(open){
    if(!open){hide();return;}
    visible=true;
    if(!bars.read()?.some(row=>!row.hidden)&&!floating.list().length&&!marks.size)stage.hidden=true;
    queue();
  },destroy(){hide();stop();partStop();win.removeEventListener('resize',queue);}};
}
