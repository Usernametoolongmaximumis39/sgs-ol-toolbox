import {groupFor,maxTabs,recordFor,sameGroup} from './floating-tab-record.js';
import {tabDrop} from './floating-tab-drop.js';
import {clearOnSplit,coveredTitles} from './floating-avoid.js';
import {tabLauncher} from './floating-tab-launch.js';

export function createTabs(ctx,windows,{raise,changed,batch}){
  const membership=new Map();
  const frame=id=>windows.get(id)?.frame;
  const category=id=>windows.get(id)?.category;
  const describe=id=>frame(id).description();
  const groupOf=id=>membership.get(id);
  const valid=id=>!ctx.scope.closed&&frame(id)?.host.isConnected&&frame(id).owner===ctx.info.owner();
  const unlocked=id=>valid(id)&&!frame(id).locked&&!frame(id).host.hidden;
  const canJoin=(id,target)=>id!==target&&unlocked(id)&&unlocked(target)&&!groupOf(id)&&
    !frame(target).minimized&&(groupOf(target)?.ids.length||1)<maxTabs;
  const drop=tabDrop(ctx,windows,canJoin);
  const launcher=tabLauncher(ctx,windows,{batch,valid,groupOf,join});
  const serialize=group=>recordFor(group,category);
  const snapshot=()=>[...new Set(membership.values())].map(serialize);
  function summary(id){
    const group=groupOf(id);
    if(!group)return;
    return {stackLabel:describe(group.active).short+' 等 '+group.ids.length+' 页',
      pageIndex:group.ids.indexOf(id)+1,pages:group.ids.length,background:id!==group.active};
  }
  let scheduled=false;
  function updateFolded(){
    if(scheduled||windows.size<2)return;
    scheduled=true;
    ctx.win.queueMicrotask(()=>{
      scheduled=false;
      if(ctx.scope.closed)return;
      const folded=[...windows.values()].filter(s=>!s.frame.host.hidden&&s.frame.minimized);
      if(!folded.length)return;
      const covered=coveredTitles(windows);
      for(const {frame,id} of folded)frame.navigation.access(covered.some(key=>key!==id));
    });
  }
  function refresh(){
    const available=windows.size>1;
    for(const {id,frame} of windows.values())frame.navigation.render(groupOf(id),available);
    updateFolded();
  }
  function choices(id){
    const group=groupOf(id),choices=[];
    let full=false,otherGroup=false;
    for(const target of windows.values()){
      const key=target.id;
      const other=groupOf(key);
      if(other&&other!==group&&other.active===key){
        otherGroup=true;
        if(other.ids.length===maxTabs&&!other.minimized&&!other.state.locked)full=true;
      }
      if(group?!canJoin(key,id):!canJoin(id,key))continue;
      const {caption,icon,detail}=describe(key);
      choices.push({id:key,frame:target.frame,caption,icon,detail,count:groupOf(key)?.ids.length||1});
    }
    const covered=coveredTitles(windows).filter(key=>key!==id&&valid(key)).map(key=>({
      id:key,frame:frame(key),...describe(key),count:groupOf(key)?.ids.length||1
    }));
    return {group,choices,full,otherGroup,covered,locked:frame(id).locked};
  }
  function locate(target){
    const {id,frame:page}=target;
    if(page===frame(id)&&valid(id)&&!page.host.hidden&&!page.busy)page.focus();
  }
  function install(group){
    const front=group.ids.some(key=>frame(key).host.hasAttribute('data-float-active'));
    for(const key of group.ids)membership.set(key,group);
    for(const key of group.ids)if(key!==group.active)frame(key).applyGroup(group);
    frame(group.active).applyGroup(group);
    if(front)raise(group.active,false);
  }
  function select(id,focus=true){
    if(!valid(id))return false;
    const group=groupOf(id);
    if(!group)return true;
    if(group.active!==id){
      const last=frame(group.active);
      if(!last||last.busy)return false;
      group.active=id;
      last.applyGroup(group);frame(id).applyGroup(group);
      changed();
    }
    if(focus){
      raise(id);
      frame(id).navigation.focus();
    }
    return true;
  }
  function join(id,target){
    if(ctx.info.layouts.sync()||!canJoin(id,target)||frame(id).busy||frame(target).busy)return false;
    const group=groupOf(target)||{ids:[target],state:frame(target).initialGroup(),minimized:false};
    group.ids.push(id);
    group.active=id;
    install(group);
    changed();
    select(id);
    return true;
  }
  function merge(id,target){
    if(target.frame!==frame(target.id))return;
    return groupOf(id)?join(target.id,id):join(id,target.id);
  }
  function discard(id,manual=false,tear=false){
    drop.clear(id);
    launcher.discard(id);
    const group=groupOf(id);
    if(!group)return;
    const index=group.ids.indexOf(id),front=group.active===id;
    const focused=front&&frame(id).host.hasAttribute('data-float-active');
    membership.delete(id);
    group.ids.splice(index,1);
    if(front)group.active=group.ids[Math.min(index,group.ids.length-1)];
    const next=group.active;
    const single=group.ids.length===1;
    if(single)membership.delete(next);
    if(manual)frame(id).applyGroup(null);
    if(!valid(next))return;
    if(single)frame(next).applyGroup(null,!manual||tear);
    else frame(next).applyGroup(group);
    if(focused&&!manual)raise(next,false);
  }
  function split(id,point){
    const group=groupOf(id);
    if(ctx.info.layouts.sync()||!group||!valid(id)||!unlocked(group.active)||frame(group.active).busy)return;
    discard(id,true,!!point);
    if(point){
      frame(id).collapse(false,false,false);
      frame(id).positionAt(point);
    }
    changed();
    frame(id).focus();
    if(!point)clearOnSplit(ctx,windows,frame(id),frame(group.active));
  }
  function reorder(id,key,target){
    const group=groupOf(id);
    if(ctx.info.layouts.sync()||!group||group.active!==id||!unlocked(id)||frame(id).busy)return;
    const from=group.ids.indexOf(key),to=group.ids.indexOf(target);
    if(from<0||to<0||from===to)return;
    group.ids.splice(from,1);
    group.ids.splice(to,0,key);
    changed();
    frame(id).navigation.focus();
  }

  // Opening a stored combination only arranges newly created pages. Applying
  // its layout to live windows is separate and explicit. Never pull a page
  // from a different tab group or silently override a position lock.
  function status(saved){
    const ids=saved.pages.map(([id])=>id);
    if(!saved.pages.every(([id,cat])=>valid(id)&&category(id)===cat))return 'missing';
    const existing=groupOf(ids[0]),live=existing&&serialize(existing);
    if(live&&sameGroup(saved,live))return 'same';
    if(ids.some(id=>frame(id).busy))return 'locked';
    // Choosing another page is always allowed on a locked window. Require
    // an exact match on order, size, both positions and the lock itself.
    if(live&&sameGroup(saved,{...live,active:saved.active}))return 'ready';
    if(ids.some(id=>frame(id).locked))return 'locked';
    if(ids.some(id=>groupOf(id)!==existing)||existing&&existing.ids.length!==ids.length)return 'conflict';
    return 'ready';
  }
  function restore(saved){
    if(ctx.info.layouts.sync()||status(saved)!=='ready')return false;
    const group=groupFor(saved);
    install(group);
    changed();
    return true;
  }
  return {drop,collectTabs:launcher.collect,refresh,updateFolded,summary,choices,locate,join,merge,split,reorder,discard,select,valid,describe,groupOf,snapshot,status,restore};
}
