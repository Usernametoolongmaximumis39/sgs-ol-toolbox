import {dimensions} from './floating-geometry.js';

export const maxTabs=4;
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
const fields=(value,keys)=>plain(value)&&Object.keys(value).every(key=>keys.includes(key));
const between=(value,min,max)=>Number.isFinite(value)&&min<=value&&value<=max;
const validPoint=value=>between(value.x,0,1)&&between(value.y,0,1);
const key=value=>typeof value==='string'&&value.length>0;

// The rows are still a complete v1 combination on their own. Older readers
// can open them as independent windows. Bind optional groups to both plugin
// and category, so an edit in an older client cannot group unrelated rows.
// Unknown tab schemas are read-only, just like unknown combination schemas.
export function readGroups(record){
  const tabs=record?.tabGroups;
  if(tabs===undefined)return [];
  if(!fields(tabs,['version','groups'])||tabs.version!==1||!Array.isArray(tabs.groups))return null;
  const rows=new Map(record.rows.map(row=>[row.id,row]));
  const result=[],seen=new Set();
  for(const entry of tabs.groups){
    if(!fields(entry,['pages','active','width','height','x','y','locked','folded'])||
      !Array.isArray(entry.pages)||entry.pages.length<2||entry.pages.length>maxTabs||
      !validPoint(entry)||!between(entry.width,dimensions.minWidth,dimensions.maxWidth)||
      !between(entry.height,dimensions.minHeight,4096)||typeof entry.locked!=='boolean'||
      entry.folded!==undefined&&(!fields(entry.folded,['x','y'])||!validPoint(entry.folded)))return null;
    let stale=false;
    for(const page of entry.pages){
      if(!Array.isArray(page)||page.length!==2||!page.every(key)||seen.has(page[0]))return null;
      const [id,category]=page;
      seen.add(id);
      const row=rows.get(id);
      if(!row||row.category!==category||row.minimized!==!!entry.folded)stale=true;
    }
    if(!entry.pages.some(([id])=>id===entry.active))return null;
    if(!stale)result.push(entry);
  }
  return result;
}

export function recordFor(group,category){
  const {x,y,width,height,locked}=group.state;
  const entry={pages:group.ids.map(id=>[id,category(id)]),active:group.active,x,y,width,height,locked};
  if(group.minimized)entry.folded={...group.folded};
  return entry;
}

export function groupFor(entry){
  const {x,y,width,height,locked,active,folded}=entry;
  return {ids:entry.pages.map(([id])=>id),active,state:{x,y,width,height,locked},
    minimized:!!folded,folded:folded&&{...folded}};
}

const equalPages=(a,b)=>a.pages.length===b.pages.length&&a.pages.every(([id,category],i)=>
  b.pages[i][0]===id&&b.pages[i][1]===category);
export function sameGroup(a,b){
  return !!b&&equalPages(a,b)&&['active','width','height','x','y','locked'].every(key=>a[key]===b[key])&&
    a.folded?.x===b.folded?.x&&a.folded?.y===b.folded?.y;
}
