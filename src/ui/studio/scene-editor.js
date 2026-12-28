import {label,pressed} from './controls.js';
import {panelLabel} from './panel-label.js';

const presets={
  hall:['大厅',['daily-rewards','ledger','skins']],
  battle:['牌局',['cards','play-assist','player-info']],
  results:['结算',['appearances','ledger','baisheng']],
  shanhe:['山河图',['shanhetu','play-assist','shanhe-run']],
  poker:['斗地主',['poker-lobby','ledger','appearances']]
};

// Persist only the chosen destinations, independently of the enable switch,
// the user's pinned favorites and the behavior of a particular game mode.
export function sceneEditor(ctx,page,container,changed) {
  const {ui,settings,info,shell}=ctx,{el,button,icon}=ui;
  const prefix='studio.scenePanels.v1:'+page.owner+':';
  const valid=()=>page.live()&&page.owner&&info.owner()===page.owner&&!info.layouts.sync();
  const root=el('div','st-scene-editor');
  container.querySelector('.st-home-prefs').after(root);
  root.hidden=true;
  let scene=info.sceneShortcut(),slot=-1;
  function read(key){
    try{
      const name=prefix+key,raw=settings.storage?.getItem(settings.prefix+name);
      const value=raw==null?settings.get(name,presets[key][1]):JSON.parse(raw);
      return Array.isArray(value)&&value.length<=3&&new Set(value).size===value.length&&
        value.every(id=>typeof id==='string'&&id.length>0)?value:null;
    }catch{return null;}
  }
  const scenes=ui.segments('设置场景入口',Object.entries(presets).map(([id,[title]])=>[id,title]),scene,id=>{
    if(!valid())return;
    scene=id;slot=-1;draw();
  });
  for(const [i,key] of Object.keys(presets).entries())scenes.children[i].dataset.scene=key;
  const slots=el('div','st-links-grid'),choices=el('div','st-scene-options');
  const row=el('div','st-scene-head'),note=el('span');
  const reset=icon('恢复本场景默认入口','reset',()=>save(presets[scene][1]));
  const remove=icon('移除这个入口','trash',()=>save(snapshot.filter((_,i)=>i!==slot)));
  row.append(note,remove,reset);
  root.append(scenes,slots,row,choices);
  let snapshot=null;
  function save(ids){
    if(!valid()||!snapshot||root.hidden)return;
    if(JSON.stringify(snapshot)!==JSON.stringify(read(scene))){
      slot=-1;draw();shell.notify('入口已在其他窗口更改，请重新选择。');return;
    }
    const index=slot;
    try{settings.set(prefix+scene,ids.slice());}
    catch{shell.notify('场景入口未能保存。');return;}
    slot=-1;draw();changed();
    (slots.children[Math.max(0,Math.min(index,ids.length))]||reset).focus({preventScroll:true});
  }
  function draw(){
    if(root.hidden||!page.live())return;
    const items=ctx.manager.list(),defaults=presets[scene][1];
    snapshot=read(scene);
    slots.replaceChildren();choices.replaceChildren();
    for(const tab of scenes.children)pressed(tab,tab.dataset.scene===scene);
    remove.hidden=true;
    reset.disabled=!snapshot||JSON.stringify(snapshot)===JSON.stringify(defaults);
    if(!snapshot){note.textContent='入口读取失败，已保留原设置';return;}
    const ids=snapshot;
    if(slot>ids.length)slot=-1;
    for(let i=0;i<3;i++){
      const item=items.find(p=>p.id===ids[i]);
      const b=button('',()=>{
        if(!valid()||!b.isConnected)return;
        slot=slot===i?-1:i;draw();slots.children[i].focus({preventScroll:true});
      },'st-panel-link');
      b.dataset.sceneSlot=i;
      const title=item?.name||(ids[i]?'未安装':'添加入口');
      if(ids[i])panelLabel(ui,b,title,item?.icon);
      else b.append(ui.glyph('plus'));
      label(b,'第 '+(i+1)+' 个入口 · '+title+(ids[i]&&!item?.active?' · 暂不可用':''));
      if(ids[i]&&!item?.active)b.dataset.unavailable='';
      b.disabled=i>ids.length;pressed(b,slot===i);
      slots.append(b);
    }
    note.textContent=slot<0?'点入口替换，最多 3 项':ids[slot]?'替换「'+slots.children[slot].textContent+'」':'选择要添加的功能';
    note.title=slot<0?'每个场景单独保存，当前页已有的收藏不重复显示':'选择已在本场景的功能会交换位置';
    if(slot<0)return;
    remove.hidden=!ids[slot];
    for(const item of items){
      if(!item.active||!item.categories?.length||item.id.startsWith('core:'))continue;
      const b=button('',()=>{
        if(!b.isConnected||!valid()||slot<0)return;
        const next=ids.slice(),from=next.indexOf(item.id);
        if(from!==-1)next[from]=next[slot];
        next[slot]=item.id;
        save(next);
      },'st-panel-link');
      panelLabel(ui,b,item.name,item.icon);
      b.dataset.sceneChoice=item.id;
      b.disabled=ids[slot]===item.id||(!ids[slot]&&ids.includes(item.id));
      if(ids.includes(item.id))b.dataset.chosen='';
      choices.append(b);
    }
  }
  root.onkeydown=e=>{
    if(e.key!=='Escape'||slot<0)return;
    e.preventDefault();e.stopPropagation();
    const old=slot;slot=-1;draw();slots.children[old]?.focus();
  };
  return {
    view(key){return [presets[key][0],read(key)||[]];},
    owns(key){return key?.startsWith(settings.prefix+prefix);},
    show(enabled){
      if(!enabled){root.hidden=true;slot=-1;return;}
      if(root.hidden)scene=info.sceneShortcut();
      if(root.hidden){root.hidden=false;draw();}
    },
    refresh(keepSelection=false){
      if(!keepSelection)slot=-1;
      const active=root.getRootNode().activeElement;
      const locator=active?.dataset.sceneSlot;
      const key=active?.dataset.sceneChoice;
      draw();
      if(locator!=null)slots.children[Number(locator)]?.focus({preventScroll:true});
      if(key)[...choices.children].find(b=>b.dataset.sceneChoice===key)?.focus({preventScroll:true});
    }
  };
}
