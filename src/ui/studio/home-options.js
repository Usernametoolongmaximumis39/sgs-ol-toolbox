import {text} from './controls.js';

const pref=owner=>'studio.expandHome.v1:'+owner;
function read(ctx,owner){
  if(!owner)return false;
  try{
    const name=pref(owner),raw=ctx.settings.storage?.getItem(ctx.settings.prefix+name);
    const value=raw==null?ctx.settings.get(name,false):JSON.parse(raw);
    return typeof value==='boolean'?value:null;
  }catch{return null;}
}

// An explicit expand and an action that happens to need the HUD are different.
// In particular, a jump to a search result or a plugin must win over this setting.
export function expandHome(ctx){
  if(ctx.scope.closed||ctx.desk.active()||ctx.info.layouts.sync())return;
  if(read(ctx,ctx.info.owner())===true)ctx.desk.open('home');
}

export function homeOptions(ctx,container,page,pin){
  const {ui,win,info,settings,shell}=ctx,{el,toggle}=ui;
  const {owner}=page;
  const valid=()=>page.live()&&owner&&info.owner()===owner&&!info.layouts.sync();
  const box=el('div','st-home-prefs');
  function change(value){
    if(!valid())return false;
    const before=read(ctx,owner);
    if(before===null){shell.notify('无法读取展开偏好，已保留原数据。');return false;}
    if(before===value)return true;
    try{settings.set(pref(owner),value);return true;}
    catch{shell.notify('未能保存展开偏好，请检查本机存储空间。');return false;}
  }
  const first=toggle('展开时先看常用',read(ctx,owner)===true,change,()=>read(ctx,owner)===true);
  const visible=()=>!!ctx.rail.state()?.open;
  const rail=toggle('显示桌面常用条',visible(),value=>{
    if(!valid())return false;
    if(value!==visible())pin.click();
    return value===visible();
  },visible);
  const description=el('p','qd-small');
  first.prepend(ui.glyph('star'));
  rail.prepend(ui.glyph('pin'));
  const expand=first.querySelector('input'),strip=rail.querySelector('input');
  expand.dataset.expandHome='';strip.dataset.railVisible='';
  box.append(first,rail,description);
  container.append(box);
  function update(){
    if(!page.live())return;
    const pref=read(ctx,owner),available=ctx.rail.state();
    const status=info.layouts.status();
    expand.checked=pref===true;
    strip.checked=!!available?.open;
    expand.disabled=!owner||pref===null;
    strip.disabled=!owner||available===null;
    text(description,!owner?'登录后可以设置常用。':pref===null||available===null?'偏好无法读取，保留原数据。':
      '跟随「'+status.name+'」布局。'+(available?.open?'更多里可改方向和数量。':'收起后也能用。'));
  }
  const storage=e=>{if(e.storageArea===settings.storage&&e.key===settings.prefix+pref(owner))update();};
  win.addEventListener('storage',storage);
  const stop=info.layouts.subscribe(update);
  update();
  return ()=>{stop();win.removeEventListener('storage',storage);};
}
