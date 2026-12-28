import {KEYS,GROUPS} from './layouts.js';

// Deliberately separate from the old positions, window open states, and
// plugin storage. A second monitor should never change the game layout.
const validList=value=>Array.isArray(value)&&value.length<=KEYS.length&&
  new Set(value).size===value.length&&value.every(k=>KEYS.includes(k));
export function boardState(value){
  if(value===undefined)return {version:1,order:KEYS.slice(),hidden:[],brief:[],group:'',zoom:0};
  if(value?.version!==1||!validList(value.order)||value.order.length!==KEYS.length||
    !validList(value.hidden)||value.hidden.length===KEYS.length||
    !validList(value.brief)||value.brief.includes('ledger')||
    !['',...GROUPS.map(([group])=>group)].includes(value.group)||
    ![0,1,2].includes(value.zoom))return null;
  return {...value,order:value.order.slice(),hidden:value.hidden.slice(),brief:value.brief.slice()};
}
export function changeBoard(prev,action,key,other){
  if(!prev)return null;
  const state=boardState(prev);
  if(!state)return null;
  if(action==='reset')return {...state,...boardState()};
  if(action==='zoom')state.zoom=(state.zoom+1)%3;
  else if(action==='group')state.group=key;
  else if(!KEYS.includes(key))return null;
  else if(action==='hidden'||action==='brief'){
    const list=state[action],at=list.indexOf(key);
    if(at>=0)list.splice(at,1);else list.push(key);
  }else if(action==='move'){
    const from=state.order.indexOf(key),to=state.order.indexOf(other);
    if(to<0||from===to)return null;
    state.order.splice(from,1);state.order.splice(to,0,key);
  }else return null;
  return boardState(state);
}

export function boardSettings(settings,owner){
  const key='studio.overview.v1:'+owner;
  const read=()=>{
    try{
      const raw=settings.storage?.getItem(settings.prefix+key);
      return boardState(raw==null?settings.get(key,undefined):JSON.parse(raw));
    }catch{return null;}
  };
  let saved=read(),value=saved||boardState(),temporary=!saved;
  function change(...args){
    const next=changeBoard(value,...args);
    if(!next)return false;
    // Preserve a future schema, a damaged value and a concurrent edit from
    // another game tab. The already-open view can still be customized.
    if(!temporary){
      try{
        if(JSON.stringify(read())!==JSON.stringify(saved))temporary=true;
        else{settings.set(key,next);saved=next;}
      }catch{temporary=true;}
    }
    value=next;
    return true;
  }
  return {change,get current(){return value;},get temporary(){return temporary;}};
}
