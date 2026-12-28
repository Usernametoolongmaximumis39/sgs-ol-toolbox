import {BLACK_GOLD,OPTIONAL_THEME_TOKENS} from '../../core/themes.js';
import {helpTip} from '../controls.js';
import {pressed,label,text} from './controls.js';
import styles from './appearance.css';

const widthKey='studio.font.keepWidth.v1';
export const holdFontWidth=ctx=>ctx.settings.get(widthKey,false)===true;

// Trial colors are scoped to this sample. Never call select or override on
// hover, focus, next or previous. A preview cannot change a running game.
function colorize(node,theme){
  const tokens={...BLACK_GOLD.tokens,...theme.tokens};
  for(const key of OPTIONAL_THEME_TOKENS)if(!tokens[key])node.style.setProperty('--sgs-'+key,'initial');
  for(const [key,value] of Object.entries(tokens))node.style.setProperty('--sgs-'+key,value);
  node.dataset.themeScheme=tokens.scheme;
}

export function appearance(ctx,content,switcher,cleanups){
  const {ui,scope,shell,win,themes,settings}=ctx,{el,button,icon,toggle,glyph}=ui;
  const body=content.querySelector('#core-font-settings');
  if(!body||!themes?.list||body.hasAttribute('data-customize'))return;
  body.dataset.customize='';
  const sizes=body.querySelector('.sgs-segments'),sample=body.querySelector('.font-preview'),note=body.querySelector('p.muted');
  const host=el('div','st-customize'),heading=el('div','st-size-heading');
  const live=()=>!scope.closed&&host.isConnected&&!body.hidden;
  const hold=toggle('保持宽度',holdFontWidth(ctx),checked=>{
    if(!live())return;
    try{settings.set(widthKey,checked);}
    catch{shell.notify('宽度偏好未保存，请检查本机存储。');}
  },()=>holdFontWidth(ctx));
  hold.dataset.keepWidth='';
  hold.title='开启后，调整字号不会改变工具箱宽度';
  const field=hold.querySelector('input');
  const syncWidth=()=>{field.checked=holdFontWidth(ctx);};
  const sizeTitle=el('span','st-size-title');
  const help=helpTip(body.ownerDocument,(note?.textContent||'字号只影响工具箱。')+' 开启保持宽度后，改字号不会改变面板宽度。','字号与宽度说明');
  sizeTitle.append(el('strong','','界面字号'),help);
  note?.remove();
  heading.append(sizeTitle,hold);
  const design=el('div','st-style-head'),identity=el('div','st-style-id');
  const description=el('span'),name=el('strong'),apply=button('应用配色',commit,'st-paint-apply');
  const undo=icon('撤销配色','reset',()=>{
    if(!live()||!lastApplied||previewId!==activeId)return;
    commitColor(lastApplied,true);
  });
  undo.dataset.undoColor='';
  identity.setAttribute('aria-live','polite');
  identity.append(description,name);design.append(identity,undo,apply);
  const ribbon=el('div','st-swatches'),tray=el('div','st-swatch-list');
  tray.setAttribute('role','group');tray.setAttribute('aria-label','预览配色');
  const previous=icon('预览上一套配色','back',()=>step(-1)),next=icon('预览下一套配色','next',()=>step(1));
  ribbon.append(previous,tray,next);
  sample.classList.add('st-color-sample');
  const bar=el('div','st-sample-title'),figures=el('div','st-sample-numbers');
  bar.append(glyph('cards'),el('strong','','未见牌'),el('span','','字号示例'));
  for(const [card,total] of [['杀',12],['闪',8],['桃',4]]){
    const item=el('p');item.append(el('span','',card),el('b','',String(total)));figures.append(item);
  }
  sample.replaceChildren(bar,figures);
  const links=el('div','st-style-links');
  for(const [caption,shape,destination] of [
    ['全部配色','palette','[aria-controls="core-theme-workshop"]'],
    ['卡牌外观','cards','[aria-controls="core-card-style-workshop"]'],
    ['游戏背景','landscape','[data-plugin-toggle="backgrounds"]']
  ]){
    const open=button('',()=>{
      if(!live())return;
      const target=switcher.querySelector(destination);
      if(!target||target.disabled)return;
      target.click();
      const chooser=content.querySelector('.st-choose');
      (chooser?.getClientRects().length?chooser:target).focus({preventScroll:true});
    },'st-style-link');
    open.append(glyph(shape),el('span','',caption));links.append(open);
    open.dataset.styleLink=destination.includes('backgrounds')?'background':shape;
  }
  const background=links.querySelector('[data-style-link=background]');
  function refreshLinks(){
    const show=!!switcher.querySelector('[data-plugin-toggle="backgrounds"]');
    background.hidden=!show;links.classList.toggle('st-pair',!show);
  }
  const colors=new Map();
  let previewId,activeId,signature,lastApplied,items=[];
  const index=()=>items.findIndex(item=>item.id===previewId);
  const selected=()=>items.find(item=>item.id===activeId);
  function resizeTray(){
    const available=tray.clientWidth;
    if(!available)return;
    const target=Number.parseFloat(win.getComputedStyle(host).getPropertyValue('--chip'))||34;
    const slots=String(Math.max(1,Math.floor(available/target)));
    if(slots!==tray.style.getPropertyValue('--slots'))tray.style.setProperty('--slots',slots);
    fit(colors.get(previewId));
  }
  function fit(node){
    if(!node||!tray.clientWidth)return;
    const a=node.getBoundingClientRect(),b=tray.getBoundingClientRect();
    if(a.left<b.left-0.5)tray.scrollLeft-=b.left-a.left;
    if(a.right>b.right+0.5)tray.scrollLeft+=a.right-b.right;
  }
  function paint(id,focus=false){
    const trial=items.find(item=>item.id===id)||selected()||items[0];
    if(!trial)return;
    previewId=trial.id;
    const dirty=previewId!==activeId;
    colorize(sample,dirty?trial:themes.current);
    text(description,dirty?'预览':'当前');
    text(name,trial.name);
    identity.title=trial.name+(trial.description?' · '+trial.description:'');
    text(apply,dirty?'应用配色':'使用中');
    apply.disabled=!dirty;label(apply,(dirty?'应用配色 · ':'正在使用 · ')+trial.name);
    const previousTheme=lastApplied&&items.find(theme=>theme.id===lastApplied);
    undo.hidden=dirty||!previousTheme;
    if(previousTheme)label(undo,'撤销配色，恢复'+previousTheme.name);
    for(const [key,node] of colors){
      pressed(node,key===previewId);
      node.tabIndex=key===previewId?0:-1;
      node.toggleAttribute('data-st-current',key===activeId);
      if(key===activeId)node.setAttribute('aria-current','true');
      else node.removeAttribute('aria-current');
    }
    const node=colors.get(previewId);
    if(focus)node?.focus({preventScroll:true});
    fit(node);
  }
  function commit(){
    commitColor(previewId,false);
  }
  function commitColor(id,revert){
    if(!live()||id===activeId||!colors.has(id))return;
    if(activeId!==themes.current.id||settings.get('theme',BLACK_GOLD.id)!==savedId){
      shell.notify('配色已在别处变化，请重新打开外观。');return;
    }
    try{
      const before=activeId===savedId?activeId:undefined;
      themes.select(id);
      lastApplied=revert?undefined:before;
      paint(activeId);
      colors.get(activeId)?.focus({preventScroll:true});
    }catch{shell.notify('未能保存配色，已保留原来的主题。');}
  }
  function step(delta,focus=false){
    if(!live()||!items.length)return;
    paint(items[(index()+delta+items.length)%items.length].id,focus);
  }
  tray.onkeydown=e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||!live())return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')step(e.key==='ArrowLeft'?-1:1,true);
    else if(e.key==='Home'||e.key==='End')paint((e.key==='Home'?items[0]:items.at(-1)).id,true);
    else return;
    e.preventDefault();e.stopPropagation();
  };
  host.onkeydown=e=>{
    if(e.key!=='Escape'||e.isComposing||previewId===activeId||!live())return;
    e.preventDefault();e.stopPropagation();paint(activeId,true);
  };
  let savedId;
  function refresh(){
    const current=themes.current.id;
    items=themes.list();
    if(current!==activeId)lastApplied=undefined;
    const wanted=current!==activeId?current:previewId;
    activeId=current;savedId=settings.get('theme',BLACK_GOLD.id);
    const token=JSON.stringify(items);
    const restore=token!==signature&&tray.contains(shell.shadow.activeElement);
    if(token!==signature){
      signature=token;colors.clear();
      const nodes=items.map(theme=>{
        const node=button('',()=>{if(live()&&node.isConnected)paint(theme.id);},'st-swatch');
        const chip=el('span','st-color-sample');
        colorize(chip,theme);
        node.dataset.tryColor=theme.id;
        label(node,'预览'+theme.name+'配色');
        node.setAttribute('aria-keyshortcuts','ArrowLeft ArrowRight Home End Escape');
        chip.append(glyph('check'));node.append(chip);
        colors.set(theme.id,node);
        return node;
      });
      tray.replaceChildren(...nodes);
      previous.disabled=next.disabled=items.length<2;
    }
    paint(wanted,restore);
  }
  const showcase=el('div','st-showcase');
  showcase.append(sample,ribbon,design);
  host.append(heading,sizes,showcase,links);
  ctx.planPicker?.(host,live,cleanups);
  body.append(el('style','',styles),host);
  const observer=new win.MutationObserver(records=>{
    if(records.some(r=>r.target===body))paint(activeId);
    refreshLinks();
  });
  observer.observe(body,{attributes:true,attributeFilter:['hidden']});
  observer.observe(switcher,{childList:true});
  const resize=win.ResizeObserver&&new win.ResizeObserver(resizeTray);
  resize?.observe(tray);
  const storage=e=>{if(e.storageArea===settings.storage&&e.key===settings.prefix+widthKey)syncWidth();};
  win.addEventListener('storage',storage);
  cleanups.push(themes.subscribe(refresh),()=>{
    observer.disconnect();resize?.disconnect();win.removeEventListener('storage',storage);
  });
  refreshLinks();refresh();resizeTray();
}
