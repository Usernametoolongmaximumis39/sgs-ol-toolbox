import {assetMetric,validAsset} from './asset-summary.js';
import {validField} from './metrics.js';

const description='拖到局内新建自选栏，或拖到已有栏。Shift + Enter 可新建一栏。';
const metric='[data-sq-metric]';

// Enable only the ordinary readout. The selection editor and temporary
// window preview keep their own non-persistent click and scroll behavior.
export function numberDrag(ctx,ui,item){
  const {bars,info}=ctx;
  if(!bars?.makeDraggable||!['deck','ledger','results','assets','slash'].includes(item?.kind)||
    item.bar||item.separate||item.corner||item.mixed||item.split||item.net||item.other||!bars.read())return;
  const sources=new Map(),layout=info.layouts.status();

  function remove(node){
    const source=sources.get(node);
    if(!source)return;
    source.release();
    sources.delete(node);
    node.removeEventListener('mousedown',preventFocus);
    node.classList.remove('iw-draggable');
    for(const attr of ['data-sq-metric','tabindex','role','aria-label','aria-description','aria-keyshortcuts','title'])node.removeAttribute(attr);
  }

  // A pointer press must not make the scroll container chase a partially
  // visible result. Keyboard users can tab into each group and use arrows.
  function preventFocus(event){
    if(event.button===0)event.preventDefault();
  }

  function assign(node,id,caption){
    if(!validField(id)){remove(node);return;}
    let source=sources.get(node);
    if(!source){
      source={id};
      const field=()=>{
        if(!ui.valid()||!node.isConnected||node.closest('[hidden]')||
          info.layouts.status().key!==layout.key||info.owner()!==layout.account)return;
        // A live ranking can reuse the same numeric cell for a different
        // card. The shared drag controller rechecks this value on drop.
        if(validAsset(source.id)&&assetMetric(source.id,info.read('assets')).value==='—')return;
        return source.id;
      };
      source.release=bars.makeDraggable(node,field);
      sources.set(node,source);
      node.addEventListener('mousedown',preventFocus);
      node.setAttribute('role','group');
      node.setAttribute('aria-description',description);
      node.setAttribute('aria-keyshortcuts','Shift+Enter');
    }
    if(source.id!==id)source.id=id;
    if(node.dataset.sqMetric!==id)node.dataset.sqMetric=id;
    const index=node.parentElement.querySelector(metric)===node?0:-1;
    if(node.tabIndex!==index||!node.hasAttribute('tabindex'))node.tabIndex=index;
    if(node.getAttribute('aria-label')!==caption)node.setAttribute('aria-label',caption);
    const title=caption+' · '+description;
    if(node.title!==title)node.title=title;
  }

  ui.dispose(()=>{for(const node of sources.keys())remove(node);});
  return {assign,remove};
}
