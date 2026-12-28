import {matchesPlugin,normalize,partKeywords,searchWords} from './search-index.js';

// The open directory takes the empty side of the HUD. Never enlarge or
// persist the underlying panel just to show a second column.
export function benchBounds(area,hud){
  const pad=10,gap=10;
  // Pinch-zoom and an on-screen keyboard can move the whole HUD outside
  // the visual viewport. The workbench itself still needs to stay inside.
  const edgeLeft=Math.min(area.x+area.width-pad,hud.left-gap);
  const edgeRight=Math.max(area.x+pad,hud.right+gap);
  const left=edgeLeft-area.x-pad;
  const right=area.x+area.width-edgeRight-pad;
  const room=Math.max(left,right),side=left>=right?'left':'right';
  const available=Math.max(1,Math.floor(area.height-2*pad));
  if(room<415||available<338){
    const margin=area.width<400?6:pad;
    const width=Math.min(668,Math.max(1,Math.floor(area.width-2*margin)));
    const height=Math.min(790,Math.max(1,Math.floor(area.height-2*margin)));
    return {overlay:true,x:Math.round(area.x+(area.width-width)/2),y:Math.round(area.y+(area.height-height)/2),width,height};
  }
  const width=Math.min(624,Math.floor(room));
  const height=Math.min(available,Math.max(500,Math.min(800,Math.round(hud.height))));
  const x=side==='left'?Math.floor(edgeLeft-width):Math.ceil(edgeRight);
  const y=Math.round(Math.min(area.y+area.height-pad-height,Math.max(area.y+pad,hud.top)));
  return {overlay:false,x,y,width,height,side};
}

export const benchCategories=[
  ['all','全部'],['game','牌局'],['automation','自动'],['tools','工具'],['info','信息'],['appearance','外观'],['saved','常用']
];
const weights=(item,term)=>{
  const title=normalize(item.name);
  if(title===term||item.id===term)return 0;
  if(title.startsWith(term))return 1;
  if(title.includes(term))return 2;
  if(item.part&&partKeywords(item.part.key).split(' ').includes(term))return 2;
  return 3;
};

export function benchCatalog(library,{category='all',query='',starred=[]}={}){
  const term=normalize(query),tokens=searchWords(query);
  const match=item=>matchesPlugin(item.match,tokens,item.id);
  const marked=new Set(starred),result=[];
  for(const plugin of library.plugins){
    if(!['saved','all'].includes(category)&&!plugin.categories.includes(category))continue;
    const all=library.parts.filter(item=>item.part.id===plugin.id);
    const star=category==='saved';
    const direct=(!star||marked.has(plugin.id))&&match(plugin);
    let parts=all.filter(item=>(!star||marked.has(item.id))&&match(item));
    if(!parts.length&&!direct)continue;
    if(direct&&(!term||!parts.length))parts=all.filter(item=>!star||marked.has(item.id));
    let best=plugin,rank=direct?weights(plugin,term):Infinity;
    if(term)parts.sort((a,b)=>weights(a,term)-weights(b,term));
    if(parts.length&&(!direct||term&&weights(parts[0],term)<rank)){
      best=parts[0];rank=weights(best,term);
    }
    result.push({plugin,parts,all,best,rank});
  }
  if(term)result.sort((a,b)=>a.rank-b.rank);
  return result;
}
