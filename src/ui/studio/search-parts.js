// The catalog describes native plugin controls. Resolve stable IDs, never
// interpolate text supplied by the player into a selector or an operation.
import {lookup} from './parts-catalog.js';

const grip={paths:['M8 5h.7M15 5h.7M8 12h.7M15 12h.7M8 19h.7M15 19h.7']};

export function addPart(ctx,ui,header,plugin,selector,key){
  const {parts}=ctx;
  const resolve=()=>key?lookup.get(key):parts?.forSelector?.(plugin,selector);
  const part=resolve();
  if(!part?.key||part.id!==plugin||!parts?.available(plugin))return false;
  const node=ui.button('单独显示',()=>ui.stay(()=>{
    if(resolve()?.key!==part.key||!parts.available(plugin)){
      ui.say('这项功能暂不可用，请重新搜索。');return;
    }
    if(parts.open(part.key))ui.say(part.name+'已在局内显示。');
  }),'sq-part',grip);
  node.title=part.name+' · 点击显示，或拖到局内';
  node.dataset.sqDrag=part.key;
  node.setAttribute('aria-description',part.name+' · 也可按住拖到局内');
  ui.dispose(parts.attach(node,part.key));
  header.append(node);
  return true;
}

export function pluginShortcut(ctx,ui,add,id,category,primary){
  const {floating}=ctx;
  let opened=floating.has(id,category);
  const node=add(opened?'定位面板':'分离面板',()=>ui.stay(()=>{
    if(!floating.canOpen(id,category)){ui.refresh();return;}
    floating.open(id,category,undefined,{preservePage:true});
  }),primary,opened?'focus':'pop');
  node.dataset.sqDrag=id;
  ui.dispose(floating.attach(node,id,category));
  ui.dispose(floating.subscribe(ui.guard(()=>{
    const active=floating.has(id,category);
    if(active===opened)return;
    opened=active;
    const name=opened?'定位面板':'分离面板';
    node.replaceChildren(ui.glyph(opened?'focus':'pop'),ui.el('span','',name));
    node.title=name+' · 拖出可独立显示';
  })));
}
