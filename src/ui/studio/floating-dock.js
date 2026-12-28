import {catalog} from './parts-catalog.js';
import {label,pressed,text} from './controls.js';

// A dock is a remote control for the one mounted plugin. This view only
// chooses visible sections; all game actions stay on the original controls.
export function mountFloatingDock(ctx,slot,frame,actions){
  const {ui,parts,info,shell,floating}=ctx,{el,button,action,glyph}=ui;
  // The HUD group can remain mounted across a sign-in. A newly detached
  // window belongs to the account active at detach time.
  const {id,category,body,name}=slot,{owner}=frame;
  const box=el('div','st-dock-stub'),heading=el('div','st-dock-heading');
  const current=()=>box.isConnected&&!ctx.scope.closed&&!info.layouts.sync()&&
    owner===info.owner()&&floating.frame(id)===frame&&frame.host.isConnected;
  const status=el('strong'),locate=action('定位','focus',()=>{if(current())actions.focus(id);});
  const dock=action('收回','dock',()=>{if(current())actions.dock(id);});
  label(dock,'将'+name+'收回主面板');
  heading.append(glyph('windows'),status,locate,dock);box.append(heading);body.append(box);

  const entries=parts?catalog.filter(item=>item.id===id&&item.category===category):[];
  const rows=new Map();
  const modes=el('div','st-dock-modes'),grid=el('div','st-dock-grid');
  const all=button('全部内容',()=>apply([]));
  const custom=button('',()=>apply(frame.lastParts));
  const count=el('small');
  all.dataset.dockMode='all';custom.dataset.dockMode='parts';
  function supported(item){
    // Old packages and older Chromium builds may lack a control or selector.
    try{return !!item&&!!frame.body.querySelector(item.selector);}catch{return false;}
  }
  function apply(keys,added){
    if(!current())return;
    if(keys.length>8){shell.notify('一个浮窗最多显示 8 项，先移除一项再试。');return;}
    if(!keys.every(key=>supported(rows.get(key)?.item))){
      shell.notify('当前玩法或插件版本暂不支持这个组件。');return;
    }
    frame.focus(undefined,true);
    if(!parts.use(id,keys)){shell.notify('组件已变化，已显示完整插件。');return;}
    if(added)frame.showPart(added.selector);
    actions.keepControlsVisible();
  }
  function toggle(item){
    const keys=parts.selected(id);
    if(keys.includes(item.key))apply(keys.filter(key=>key!==item.key));
    else apply([...keys,item.key],item);
  }
  if(entries.length){
    modes.setAttribute('role','group');modes.setAttribute('aria-label',name+'浮窗内容');
    modes.append(all,custom);
    const helper=el('div','st-dock-caption');
    helper.append(el('span','','点选组件，可多选'),count);
    grid.setAttribute('role','group');grid.setAttribute('aria-label','选择浮窗组件');
    for(const item of entries){
      const node=button('',()=>toggle(item));
      node.dataset.dockPart=item.key;
      node.append(el('span','',item.name),glyph('plus'));
      grid.append(node);rows.set(item.key,{item,node});
    }
    box.append(modes,helper,grid);
  }
  function refresh(){
    if(!box.isConnected||owner!==info.owner())return;
    const folded=frame.minimized;
    text(status,folded?'已收起':'浮窗中');
    label(locate,(folded?'展开并定位':'定位')+name+'浮窗');
    if(!rows.size)return;
    const selected=parts.selected(id),saved=frame.lastParts;
    const full=!selected.length;
    pressed(all,full);pressed(custom,!full);
    label(all,'在浮窗显示完整'+name);
    text(custom,full&&saved.length?'恢复自选':'自选组件');
    custom.disabled=!saved.length;
    label(custom,!saved.length?'点选下方组件开始自选':(full?'恢复':'定位')+saved.length+' 个自选组件');
    text(count,selected.length+' / 8');
    for(const {item,node} of rows.values()){
      const chosen=selected.includes(item.key);
      const enabled=supported(item);
      node.disabled=!enabled;
      if(node.getAttribute('aria-pressed')!==String(chosen)){
        pressed(node,chosen);
        node.lastElementChild.replaceWith(glyph(chosen?'check':'plus'));
      }
      label(node,item.name+' · '+(!enabled?'当前不可用':chosen?'移出浮窗':'加入浮窗'));
    }
  }
  const stop=actions.subscribe(refresh),stopParts=parts?.subscribe(refresh);
  const stopInfo=info.subscribe((_,reason)=>{if(reason==='scene'||reason==='registered')refresh();});
  refresh();
  return ()=>{stop();stopParts?.();stopInfo();box.remove();};
}
