import {GROUPS,modeLabel} from './layouts.js';
import {controls,label,pressed,text} from './controls.js';
import {deckPicker,mergePins,pinKey} from './deck-choices.js';

export const inLobby=info=>info.layouts.status().environment==='hall'&&info.has('deck');

export function openPrep({scope,info,shell,raiseLayer},mode='next'){
  if(scope.closed||info.layouts.syncLatest()||!inLobby(info))return;
  raiseLayer('hud');
  const target=shell.showPlugin('cards','game','.st-prep');
  if(!target){shell.notify('卡牌暂不可用，请核对插件是否启用。');return;}
  const tab=target.querySelector('[data-prep-mode="'+mode+'"]');
  if(tab?.getAttribute('aria-pressed')==='false')tab.click();
  tab?.focus({preventScroll:true});
}

// Early builds used bare names. Never rewrite other names, suit/rank
// favorites, or the existing order just because the user selected a card.
export function prepareNames(pins,names,remove=false){
  return mergePins(pins,names,remove);
}

export function deckPrep(ctx,resetOrder){
  const {scope,info,shell}=ctx,{layouts}=info;
  const pages=new Set();
  let owner=info.owner(),hudMode='next',draft=[],armed=false,waiting;
  const redraw=()=>{for(const paint of pages)paint();};
  function reset(){
    armed=false;draft=[];waiting=undefined;owner=info.owner();hudMode='next';
  }
  function change(fields,target,opening=false){
    const dest=layouts.deckTarget(target);
    if(!dest.editable){shell.notify('该布局有无法识别的设置，原数据已保留。');return false;}
    if(fields.favorites===null){
      shell.notify('最多关注 30 项，请先取消一项。');return false;
    }
    // With an already-open layout the first frame may still show the old
    // favorites. Start a new ordering now, before further clicks lock it.
    if(opening)resetOrder();
    return info.update('deck',fields,target);
  }
  // A one-shot choice survives closing the HUD, but never a change of
  // login, disabling Cards or a page reload. Wait for a real new deal:
  // scene changes or stale snapshots by themselves cannot commit a draft.
  function applyNext(receipt){
    if(!receipt||receipt!==waiting||scope.closed||!armed||owner!==info.owner()||!owner)return;
    if(layouts.syncLatest())return;
    const state=layouts.status(),id=state.environment;
    if(receipt!==waiting||id==='hall'||id==='poker'||!info.has('deck')||owner!==state.account)return;
    const reading=info.read('deck','name');
    if(reading.status==='disabled'){
      reset();redraw();shell.notify('牌堆统计已关闭，下局准备已取消。');return;
    }
    if(reading.status!=='ok')return;
    const item=layouts.get('deck');
    const patch={open:true,edge:false};
    if(draft.length)Object.assign(patch,{favorites:prepareNames(item.favorites,draft),group:draft[0].split(':')[0]});
    armed=false;waiting=undefined;
    if(change(patch,id,true)){
      draft=[];
      shell.notify('未见牌已加入「'+state.name+'」布局，可以撤销。');
    }
    redraw();
  }
  scope.add(info.subscribe((key,reason)=>{
    if(reason==='account'||key==='deck'&&reason==='removed')reset();
    if(reason==='leave'&&waiting)reset();
    if(armed&&key==='deck'&&reason==='deal'){
      const receipt=waiting={};
      scope.timeout(()=>applyNext(receipt),150);
      scope.timeout(()=>{
        if(waiting!==receipt)return;
        applyNext(receipt);
        if(waiting!==receipt)return;
        reset();redraw();shell.notify('本局未读到牌表，下局准备已取消。');
      },6000);
    }
    if(waiting&&(reason==='scene'||reason==='layout'||reason==='data'&&key==='deck')){
      const receipt=waiting;
      scope.timeout(()=>applyNext(receipt),80);
    }
    if(!['data','day','choice','pair'].includes(reason))redraw();
  }));
  scope.add(()=>{pages.clear();reset();});

  function mount(body,remote){
    const ui=remote?controls(body.ownerDocument,ctx):ctx.ui;
    const {el,button,segments,glyph}=ui;
    const root=el('section','st-prep'),head=el('div','st-prep-head');
    let mode=remote?'defaults':hudMode,warning='';
    const setting=body.querySelector('input[data-setting="deck"]');
    const disabled=()=>setting?.checked===false;
    function onSetting(){
      if(disabled()&&armed){
        armed=false;waiting=undefined;
        shell.notify('牌堆统计已关闭，下局准备已取消。');
      }
      redraw();
    }
    setting?.addEventListener('change',onSetting);
    const line=el('div','st-prep-line'),note=el('p');
    const valid=()=>root.isConnected&&!root.hidden&&!scope.closed&&!layouts.syncLatest()
      &&owner&&owner===info.owner()&&info.has('deck')&&(remote?remote.valid():inLobby(info));
    const picker=deckPicker(ui,id=>{
      if(!valid()||mode!=='next'&&disabled())return;
      const pins=mode==='next'?draft:mode==='defaults'?layouts.deckDefaults().favorites:layouts.get('deck',mode).favorites;
      const next=mergePins(pins,[id],pins.some(pin=>pinKey(pin)===id));
      warning='';
      if(!next)warning='最多关注 30 项，请先取消一项。';
      else if(mode==='next')draft=next;
      else if(mode==='defaults')layouts.saveDeckDefaults(next);
      else change({favorites:next},mode);
      redraw();
    },group=>{
      if(group&&valid())remote?.group(group);
      paint();
    });
    head.append(glyph('cards'),el('strong','',remote?'关注牌':'未见牌准备'),picker.count);
    const submit=button('',()=>{
      if(!valid()||submit.hidden)return;
      if(disabled()){
        shell.showPlugin('cards','game','[data-setting="deck"]');
        return;
      }
      if(mode==='next'){
        armed=!armed;waiting=undefined;redraw();
        return;
      }
      const item=layouts.get('deck',mode);
      const group=picker.group();
      const active=item.open&&!item.edge&&item.group===group;
      change(active?{open:false}:{open:true,edge:false,group},mode);
    },'st-prep-apply');
    note.setAttribute('role','status');
    root.append(head,line,picker.tabs,picker.grid,submit,note);body.append(root);
    function paint(){
      const state=layouts.status();
      const show=remote?remote.valid():inLobby(info);
      if(root.hidden===show)root.hidden=!show;
      if(!show)return;
      const last=info.suggestions().lastPlayed;
      const primary=last?.startsWith('mode-')?last:'battle';
      if(!remote)mode=hudMode;
      const tabs=[['defaults','通用']];
      if(inLobby(info)){
        tabs.push(['next','下一局']);
        if(state.auto)tabs.push([primary,primary==='battle'?'普通牌局':'上局玩法'],['shanhe','山河图']);
        else tabs.push([state.key,'共用布局']);
      }else tabs.push([state.environment,'当前布局']);
      if(!tabs.some(([id])=>id===mode))mode=remote?'defaults':'next';
      const token=JSON.stringify(tabs);
      if(line.dataset.modes!==token){
        line.dataset.modes=token;
        const group=segments('关注牌的适用范围',tabs,mode,v=>{
          if(!valid())return;
          mode=v;warning='';
          if(!remote)hudMode=v;
          redraw();
        });
        tabs.forEach(([id],i)=>group.children[i].dataset.prepMode=id);
        line.replaceChildren(group);
      }
      for(const tab of line.firstChild.children){
        pressed(tab,tab.dataset.prepMode===mode);
        tab.disabled=!owner;
        tab.toggleAttribute('data-armed',armed&&tab.dataset.prepMode==='next');
      }
      const next=mode==='next',defaults=mode==='defaults',dest=next||defaults?undefined:mode;
      const target=layouts.deckTarget(dest),item=layouts.get('deck',dest),base=layouts.deckDefaults();
      const pins=next?draft:defaults?base.favorites:item.favorites;
      const allowed=!!owner&&(next||(defaults?base:target).editable);
      const off=disabled(),group=picker.group();
      picker.paint(pins,!allowed||!next&&off,JSON.stringify([owner,mode,target.key]));
      const active=next?armed:item.open&&!item.edge&&item.group===group;
      const caption=off?'前往牌堆设置':next?(armed?'取消下局准备':'开局显示未见牌'):active?'关闭此布局的未见牌':'按'+GROUPS.find(([id])=>id===group)[1]+'显示未见牌';
      submit.hidden=defaults&&!off;
      text(submit,caption);label(submit,caption);
      if(off)submit.removeAttribute('aria-pressed');else pressed(submit,active);
      submit.disabled=!allowed;
      const title=target.same?(state.auto&&inLobby(info)?'与大厅共用':state.auto?'当前布局':'所有玩法共用'):modeLabel(mode);
      const ownerTip=defaults?'点选即保存，开局后优先显示。\n已单独设置的玩法保留原关注。':
        next?(armed?'开局时保存到'+(state.auto?'对应布局':'共用布局')+'。开局前刷新或换号会取消。':
        '选好后点上方按钮。开局时追加到'+(state.auto?'对应':'共用')+'布局，已有关注保留。'):
        (title===target.name?title:title+' · '+target.name)+(target.inherited?'。当前沿用通用关注，选牌后单独保存。':'。选牌后单独保存。');
      text(note,!owner?'登录后可为下局准备。':!allowed?'此布局含无法识别的设置，原数据已保留。':
        off?'统计已关闭。请先开启「牌堆顶底」，再回来设置显示。':warning||(!next&&!state.saved?'当前调整仅在本页生效。':ownerTip));
    }
    pages.add(paint);paint();
    return ()=>{pages.delete(paint);setting?.removeEventListener('change',onSetting);root.remove();};
  }
  return mount;
}
