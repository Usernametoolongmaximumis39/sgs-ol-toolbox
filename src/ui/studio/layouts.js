import {railKey,readRail,placeRail} from './rail-model.js';
import {starterItems} from './layout-starters.js';

export const TITLES = {deck:'未见牌',ledger:'今日元宝',results:'今日战绩',assets:'资产余额'};
export const windowIcon = key=>({deck:'cards',ledger:'ledger',results:'record',assets:'wallet'})[key];
export const windowPlugin = key=>({deck:'cards',ledger:'ledger',results:'appearances',assets:'ledger'})[key];
export const KEYS = Object.keys(TITLES);
export const GROUPS = [['name','牌名'],['suit','花色'],['number','点数']];
export const WINDOW_HEIGHT='studio.height';
const validHeight=n=>Number.isInteger(n)&&n>=96&&n<=8192;
const validFavorites=value=>Array.isArray(value)&&value.length<=30&&new Set(value).size===value.length&&
  value.every(x=>typeof x==='string'&&x.length<=70);
const defaultPins='studio.deckDefaults';
export const MODES = {hall:'大厅',battle:'普通牌局',shanhe:'山河图',poker:'三国斗地主'};
export const modeLabel = id => MODES[id] || (id?.startsWith('mode-') ? '玩法 '+id.slice(5) : '自定布局');
const valid = id => typeof id==='string' && /^(?:battle|hall|shanhe|poker|mode-\d{1,8}|custom-[1-9]\d?)$/.test(id);
const plain = obj => !!obj && typeof obj==='object' && !Array.isArray(obj);
export const clamp = (n,min=0,max=1)=>Math.max(min,Math.min(n,max));
export const defaultPosition = key=>key==='results'?{x:.295,y:.93}:key==='assets'?{x:.295,y:.12}:{x:.025,y:key==='deck'?.15:.86};
// Group aligned windows transitively. Avoid treating two close pairs as
// independent columns when a third window sits between them. The old deck
// and ledger split (62:38) remains unchanged for two-window layouts.
export function windowSlot(key,bounds,values){
  const item=values[key],group=[key];
  const aligned=(a,b)=>item.edge?(a.x<.5)===(b.x<.5):Math.abs(a.x-b.x)<.04;
  for(const id of group)for(const k of KEYS){
    const other=values[k];
    if(!group.includes(k)&&other?.open&&item.edge===other.edge&&aligned(values[id],other))group.push(k);
  }
  if(group.length===1)return {y:bounds.y,height:bounds.height};
  group.sort((a,b)=>values[a].y-values[b].y||KEYS.indexOf(a)-KEYS.indexOf(b));
  const weight=k=>item.edge?1:k==='deck'?62:k==='ledger'?38:k==='assets'?52:45;
  const sum=group.reduce((total,k)=>total+weight(k),0);
  const index=group.indexOf(key);
  const start=group.slice(0,index).reduce((n,k)=>n+weight(k),0);
  const gap=Math.min(4,Math.floor(bounds.height/(4*group.length)));
  const y0=Math.floor(bounds.height*start/sum)+(index?gap:0);
  const y1=Math.floor(bounds.height*(start+weight(key))/sum)-(index<group.length-1?gap:0);
  return {y:bounds.y+y0,height:Math.max(1,y1-y0)};
}
const empty = ()=>({schema:1,auto:true,manual:'battle',layouts:{},links:{}});
const title = value => typeof value==='string'||Number.isFinite(value)
  ?Array.from(String(value).trim()).slice(0,18).join(''):'';

export function normalize(key,stored={}) {
  const row = {open:false,edge:false,locked:false,...defaultPosition(key),group:'name',favorites:[],compact:false,width:244,edgeValue:false};
  if (!plain(stored)) return row;
  for (const flag of ['open','edge','locked','compact','edgeValue']) row[flag]=stored[flag]===true;
  for (const axis of ['x','y']) if (Number.isFinite(stored[axis])) row[axis]=clamp(stored[axis]);
  if (Number.isFinite(stored.width)) row.width=clamp(Math.round(stored.width),200,480);
  if(Object.hasOwn(stored,WINDOW_HEIGHT))row[WINDOW_HEIGHT]=validHeight(stored[WINDOW_HEIGHT])?stored[WINDOW_HEIGHT]:null;
  if (GROUPS.some(([id])=>id===stored.group)) row.group=stored.group;
  if (Array.isArray(stored.favorites)) row.favorites=[...new Set(stored.favorites.filter(x=>typeof x==='string'&&x.length<=70))].slice(0,30);
  return row;
}

// Same key and schema as the trial. Keep extensions and unrecognised items intact.
// A damaged or newer layout is read-only for the entire session.
export function createLayouts({settings,owner,mode,notify=()=>{},scope,win}) {
  let account, environment, state, locked, temporary, lastRaw, writing=false, revision=0;
  const undo=[], redo=[], listeners=new Set();
  const storageKey=()=>'infoLayouts.v1:'+account;
  const current=()=>bound(environment);
  function bound(target) {
    const key=state.auto===false?state.manual:state.links[target];
    return valid(key)?key:state.auto!==false && valid(target)?target:environment;
  }
  const label=key=>title(state.layouts[key]?.name)||modeLabel(key);
  // Explicit lists (including an empty list) belong to the layout. Inherit
  // defaults at read time, never by copying them into every known mode.
  function deckDefaults(){
    const raw=state[defaultPins];
    const valid=raw===undefined||validFavorites(raw);
    return {favorites:valid&&raw?raw.slice():[],editable:!locked&&valid};
  }
  function saveDeckDefaults(pins){
    if(!account||!deckDefaults().editable||!validFavorites(pins))return false;
    return write({...state,[defaultPins]:pins.slice()},'deck');
  }
  function get(key,target=environment){
    const stored=state.layouts[bound(target)]?.items[key];
    const item=normalize(key,stored);
    if(key==='deck'&&stored?.favorites===undefined){
      item.favorites=deckDefaults().favorites;
      const first=item.favorites[0]?.split(':')[0];
      if(stored?.group===undefined&&GROUPS.some(([id])=>id===first))item.group=first;
    }
    return item;
  }
  function deckTarget(target){
    const key=bound(target),stored=state.layouts[key]?.items.deck;
    const favorites=stored?.favorites;
    // Preserve future pins without silently trimming or converting them.
    const editable=favorites===undefined?deckDefaults().editable:!locked&&validFavorites(favorites);
    return {key,name:label(key),same:key===current(),editable,inherited:favorites===undefined};
  }
  function load() {
    state=empty();
    lastRaw=null;
    undo.length=redo.length=0;
    temporary=locked=false;
    if (!account) return;
    try {
      const key=storageKey(),raw=settings.storage?.getItem?.(settings.prefix+key);
      lastRaw=raw??null;
      const value=raw==null?settings.get(key):JSON.parse(raw);
      if (value===undefined) return;
      if (!plain(value)||value.schema!==1||!plain(value.layouts)||!plain(value.links)) throw Error();
      for (const [id,row] of Object.entries(value.layouts)) {
        if (!valid(id)||!plain(row)||!plain(row.items)||Object.values(row.items).some(item=>!plain(item))) throw Error();
      }
      state=value;
    } catch {
      locked=true;
      notify('布局无法读取，原数据已保留。调整仅在本页生效。');
    }
  }
  function status() {
    const key=current();
    const keys=new Set([...Object.keys(MODES),...Object.keys(state.layouts),environment,key]);
    return {key,name:label(key),environment,account,auto:state.auto!==false,revision,
      saved:!!account&&!locked&&!temporary,canUndo:undo.length>0,canRedo:redo.length>0,
      choices:[...keys].filter(valid).map(k=>[k,label(k)]),
      linked:Object.entries(state.links).filter(([id,to])=>valid(id)&&to===key).map(([id])=>modeLabel(id))};
  }
  function emit(reason) {
    revision++;
    for (const fn of [...listeners]) fn(reason);
  }
  function sync() {
    const id=String(owner()||''), changed=id!==account;
    const target=mode()||(!changed&&environment)||'battle';
    const next=valid(target)?target:'battle';
    if (!changed&&next===environment) return false;
    const previous=changed?'':current();
    account=id; environment=next;
    if (changed) load();
    else undo.length=redo.length=0;
    emit(changed?'account':previous===current()?'scene':'layout');
    return true;
  }
  sync();
  function external(key) {
    if (writing||!account) return;
    const ownKey=settings.prefix+storageKey();
    // Storage.clear() is reported as a single event with a null key.
    if ((key!==null&&key!==ownKey)||sync()) return;
    try {
      if (!locked&&settings.storage?.getItem(ownKey)===lastRaw) return;
    } catch { /* load() preserves unreadable data below. */ }
    load();
    emit('layout');
  }
  if (scope&&settings.subscribe) scope.add(settings.subscribe(external));
  if (scope&&win?.addEventListener) scope.listen(win,'storage',e=>{
    if (e.storageArea===settings.storage) external(e.key);
  });
  // Check on explicit actions only. A storage event from the other tab may
  // still be queued when we open a saved group or commit a new layout.
  function syncLatest() {
    if (scope?.closed||sync()) return true;
    if (account&&!locked&&settings.storage?.getItem) {
      try {
        if (settings.storage.getItem(settings.prefix+storageKey())!==lastRaw) {
          load(); emit('layout');
          if (!locked) notify('另一页刚刚更新了布局，已同步。请重试刚才的调整。');
          return true;
        }
      } catch {
        locked=true;
        notify('暂时无法读取存储，原数据已保留。调整仅在本页生效。');
      }
    }
    return false;
  }
  function write(next,reason='layout',record=true) {
    if (syncLatest()) return false;
    if (record) {
      undo.push(state); if (undo.length>30) undo.shift();
      redo.length=0;
    }
    if (account&&!locked) {
      try {
        writing=true;
        settings.set(storageKey(),next);
        lastRaw=JSON.stringify(next);
        temporary=false;
      } catch {
        if (!temporary) notify('布局未能保存，原数据已保留。本页可继续调整。');
        temporary=true;
      } finally {writing=false;}
    }
    state=next;
    emit(reason);
    return true;
  }
  function step(from,to) {
    if (!from.length||sync()||scope?.closed) return false;
    to.push(state);
    return write(from.pop(),'layout',false);
  }
  function edit(changes,target=environment,reason='layout',positions,rail) {
    const id=bound(target), row=state.layouts[id]||{}, items={...row.items};
    for (const [key,patch] of Object.entries(changes)) {
      if (!KEYS.includes(key)||!plain(patch)) return false;
      const normalized=normalize(key,{...get(key,target),...patch});
      items[key]={...items[key]};
      // Never normalise unrelated legacy preferences on a move or resize.
      for (const field of Object.keys(patch)) {
        if(field==='favorites'){
          // Never replace newer entries with a list derived from a lossy
          // display fallback. Moving and locking the same item still work.
          if(items[key].favorites!==undefined&&!validFavorites(items[key].favorites)){
            notify('此布局的关注格式无法编辑。原有关注已保留。');
            return false;
          }
          if(!validFavorites(patch[field]))return false;
          items[key][field]=[...patch[field]];
        }else if(field===WINDOW_HEIGHT){
          // Absence means auto. A future object in this slot is read-only.
          if(Object.hasOwn(items[key],field)&&!validHeight(items[key][field]))return false;
          if(patch[field]===0)delete items[key][field];
          else if(validHeight(patch[field]))items[key][field]=patch[field];
          else return false;
        }else if (Object.hasOwn(normalized,field)) items[key][field]=normalized[field];
      }
    }
    if(positions?.size){
      const source=items['studio.bars'];
      if(source?.version!==1||!Array.isArray(source.rows))return false;
      const rows=source.rows.slice();
      for(const [key,point] of positions){
        const index=rows.findIndex(r=>r?.id===key);
        if(index<0||!plain(point)||rows[index].hidden)return false;
        const hasLock=typeof point.locked==='boolean',move='x' in point||'y' in point;
        if(!hasLock&&(rows[index].locked||!move||'locked' in point))return false;
        if(move&&(!Number.isFinite(point.x)||!Number.isFinite(point.y)))return false;
        rows[index]={...rows[index],...move&&{x:clamp(point.x),y:clamp(point.y)},...hasLock&&{locked:point.locked}};
      }
      items['studio.bars']={...source,rows};
    }
    if(rail!==undefined&&!placeRail(items,rail))return false;
    return write({...state,layouts:{...state.layouts,[id]:{...row,items}}},reason);
  }
  function select(key,layouts=state.layouts) {
    if (!valid(key)) return false;
    const links=state.auto!==false?{...state.links,[environment]:key}:state.links;
    return write({...state,manual:key,links,layouts});
  }
  function addCustom(input,row) {
    const name=title(input);
    if (!name) return false;
    // An older client may have a saved link with an unloaded layout.
    // Don't claim a referenced id merely because it has no item list.
    const referenced=new Set([state.manual,...Object.values(state.links)]);
    for (let n=1;n<=12;n++) {
      const id='custom-'+n;
      if (!state.layouts[id]&&!referenced.has(id))return select(id,{...state.layouts,[id]:{...row,name,items:{...row?.items}}});
    }
    return false;
  }
  function duplicate(input){return addCustom(input,state.layouts[current()]);}
  function fromStarter(input,id,options){
    const items=starterItems(id,options);
    return !!items&&addCustom(input,{items});
  }
  function rename(input) {
    const key=current(),name=title(input);
    if (!name||!key.startsWith('custom-')||!state.layouts[key]) return false;
    return write({...state,layouts:{...state.layouts,[key]:{...state.layouts[key],name}}});
  }
  function remove(key) {
    if (!valid(key)||!key.startsWith('custom-')||!state.layouts[key]) return false;
    const layouts={...state.layouts};
    delete layouts[key];
    const links=Object.fromEntries(Object.entries(state.links).filter(([,to])=>to!==key));
    return write({...state,layouts,links,manual:state.manual===key?environment:state.manual});
  }
  // 0.7.0 preserves object-valued, unknown items on save and duplicate.
  // Only the definition of each bar lives here. Never persist live readings.
  function bars() {
    const source=state.layouts[current()]?.items['studio.bars'];
    if(source===undefined)return [];
    if(source?.version!==1||!Array.isArray(source.rows))return null;
    return source.rows.map(row=>({...row,fields:Array.isArray(row?.fields)?row.fields.slice():[]}));
  }
  function saveBars(rows) {
    const key=current(),row=state.layouts[key]||{},source=row.items?.['studio.bars'];
    if(bars()===null)return false;
    const items={...row.items,'studio.bars':{...source,version:1,rows}};
    return write({...state,layouts:{...state.layouts,[key]:{...row,items}}},'bars');
  }
  // A saved combination belongs to this layout just like its counter bars.
  // Never return references to an undo snapshot to the floating UI.
  function extension(name) {
    if(name!=='studio.floats'&&name!==railKey)return;
    const value=state.layouts[current()]?.items[name];
    return value===undefined?undefined:JSON.parse(JSON.stringify(value));
  }
  function saveExtension(name,value) {
    if((name!=='studio.floats'&&name!==railKey)||(value!==undefined&&!plain(value)))return false;
    const key=current(),row=state.layouts[key]||{},items={...row.items};
    if(name===railKey){
      const previous=readRail(items[name]);
      if(!previous||!value||!readRail(value))return false;
      value={...previous,...value};
    }
    if(value===undefined) delete items[name];
    else items[name]=JSON.parse(JSON.stringify(value));
    return write({...state,layouts:{...state.layouts,[key]:{...row,items}}},name===railKey?'rail':'floats');
  }
  return {sync,syncLatest,get,status,deckTarget,deckDefaults,saveDeckDefaults,edit,select,duplicate,fromStarter,rename,remove,bars,saveBars,extension,saveExtension,
    // Applying a desktop preview is one history step, even if it moves a
    // counter and an information window together. Preserve unknown fields.
    arrange:(updates,positions,rail)=>edit(updates,environment,'layout',positions,rail),
    update:(key,patch,target)=>edit({[key]:patch},target,key),
    auto:value=>write({...state,auto:!!value,manual:current()}),
    undo:()=>step(undo,redo),redo:()=>step(redo,undo),
    subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);}};
}
