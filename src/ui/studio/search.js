import {intents,normalize,pluginMatches,monitorRequest,readOnlyQuery} from './search-intent.js';
import {asksForHelp} from './search-scope.js';
import {available,navigateResults,readingTarget,selectionStop} from './search-keys.js';
import {numberDrag} from './search-drag.js';
import {handoffFor} from './search-compare.js';
import {renderAnswer} from './search-results.js';
import {metricAction} from './search-metrics.js';
import {pressed,text} from './controls.js';
import styles from './search.css';
import cue from './search-cue.css';
import {panelLinks} from './panel-history.js';

const groups=[
  ['常问','点示例先看结果，不会修改设置。',[
    ['cards','桃、闪、杀还剩几张'],['ledger','今天花了多少元宝'],['record','今天赢了几场'],
    ['pop','把明牌透明度单独拖出'],['pin','把桃和闪放在一起'],
    ['windows','把牌堆放到副屏'],['layout','明牌挡住武将'],['effects','别让南华写字']
  ]],
  ['查牌','未见牌可能在其他玩家手中。',[
    ['cards','多选查牌'],['cards','还有几张无懈可击'],['cards','红桃闪还有几张'],['cards','哪种花色最多'],
    ['cards','按点数看未见牌'],['cards','这回合还能出几次杀'],['cards','卡牌组合查询'],
    ['cards','最近用牌'],['cards','本回合弃牌'],['cards','下局准备']
  ]],
  ['收支','今日元宝按北京时间汇总。',[
    ['wallet','我还有多少元宝'],['wallet','资产余额'],['wallet','玉玺和玉玺碎片各多少'],['ledger','今日元宝净收入'],['ledger','今天花了多少绑定元宝'],
    ['package','背包里有几种道具'],['ledger','昨天花了多少元宝'],
    ['ledger','账本预警设置'],['ledger','祈愿记录']
  ]],
  ['调整','先定位或预览，再决定是否更改。',[
    ['typography','明牌透明度 80%'],['layout','明牌每行几张'],['effects','屏幕一直晃动'],
    ['settings','手牌自动整理'],['info','出牌倒计时'],['palette','主题和字号'],
    ['settings','工具箱设置'],['package','插件市场'],['home','我的常用'],['access','本机授权'],['info','原版来源']
  ]],
  ['拖出','按住「单独显示」可以拖到局内。',[
    ['pop','单独显示明牌不透明度'],['cards','单独显示牌堆结构'],['layout','单项拖出'],['pop','把皮肤管理面板单独拖出来'],
    ['pin','把桃和闪放进自选栏'],['windows','把桃和闪放到副屏',true],['windows','把自选栏放到副屏',true],['record','把今日胜率放到副屏',true],['wallet','元宝余额和支出放副屏',true],['pin','未见牌固定到左上角'],['windows','把元宝支出放到副屏'],
    ['layout','找回信息窗']
  ]]
];

export function search(ctx,{manager,guidance,game}) {
  const {shell,scope,desk,ui}=ctx;
  const navigation={cue};
  scope.add(()=>navigation.release?.());
  const style=ui.el('style','',styles+cue);
  shell.shadow.append(style);
  scope.add(()=>style.remove());
  // Only handle this shortcut while the toolbox itself owns focus. Do not
  // consume keystrokes from the game, chat, or any active text field.
  const trigger=desk.register('search','找功能','用自己的话找功能',(root,page)=>{
    guidance.markUsed('search');
    navigation.release?.();
    return openSearch({...ctx,manager,game,navigation},root,page);
  });
  trigger.setAttribute('aria-keyshortcuts','/');
  scope.listen(shell.shadow,'keydown',event=>{
    const target=event.composedPath()[0];
    if(event.defaultPrevented||event.isComposing||event.repeat||event.ctrlKey||event.altKey||
       event.metaKey||event.shiftKey||event.key!=='/'||target?.isContentEditable||
       target?.matches?.('input,textarea,select,[role=textbox]'))return;
    // A modal or an independent plugin panel must keep its own focus.
    if(!target?.closest?.('.shell')||target.closest('dialog,[role=dialog]'))return;
    event.preventDefault();
    if(desk.active()==='search'){
      const input=shell.shadow.querySelector('.st-search input');
      input?.focus();
      input?.select();
    }
    else desk.open('search');
  });
}

function openSearch(ctx,root,page) {
  const {el,button,icon,glyph}=ctx.ui;
  const {info,win,manager}=ctx;
  const {live,owner}=page;
  let revision=0,composing=false,category=0,selection,reading;
  const updates=new Map(),disposers=[];
  let names;
  const localNames=()=>{
    if(names)return names;
    const data=info.has('deck')&&info.read('deck','name');
    const list=data?.status==='ok'?data.rows.map(row=>row.label):[];
    names=[...new Set(list.filter(name=>typeof name==='string'&&/^[\u3400-\u9fff]{2,24}$/.test(name)))].slice(0,256);
    return names;
  };
  function release(){
    updates.clear();
    for(const dispose of disposers.splice(0))dispose();
  }
  root.className='st-search';
  const parent=root.parentElement,title=root.previousElementSibling;
  const strip=el('div','sq-header'),box=el('div','sq-box'),input=el('input','sq-field');
  input.type='search';
  input.maxLength=140;
  input.spellcheck=false;
  input.autocomplete='off';
  input.enterKeyHint='search';
  input.placeholder='搜功能，或问一句';
  input.setAttribute('aria-label','找功能');
  const coarse=win.matchMedia('(pointer: coarse)');
  strip.setAttribute('role','search');
  strip.setAttribute('aria-label','找功能');
  strip.tabIndex=-1;
  // A touch user can explore the examples without the software keyboard
  // immediately covering the short results area.
  (coarse.matches?strip:input).dataset.initialFocus='';
  input.setAttribute('aria-controls','sgs-sq-results');
  const clear=icon('清空并取消','close',()=>setQuery('',true));
  const close=title.querySelector('button');
  title.hidden=true;
  clear.classList.add('sq-clear');
  close.classList.add('sq-close');
  box.append(glyph('search'),input,clear);
  close.replaceChildren(glyph('back'));
  strip.append(close,box);
  const result=el('div','sq-results'),status=el('p','sq-status');
  // Keep live announcements short. An unfolding table or repeated data
  // updates in a running game should never be read aloud in full.
  const announcement=el('span','sq-announcement');
  announcement.setAttribute('role','status');
  announcement.setAttribute('aria-live','polite');
  announcement.setAttribute('aria-atomic','true');
  result.id='sgs-sq-results';
  result.setAttribute('role','region');
  result.setAttribute('aria-label','搜索结果');
  status.setAttribute('role','status');
  const shortcut=el('p','sq-privacy');
  shortcut.append(glyph('access'),el('span','','本机匹配，不保存搜索词'));
  const keys=el('p','sq-keys','↑↓ 移动　←→ 切换　Esc 返回');
  keys.id='sgs-sq-keys';
  input.setAttribute('aria-describedby',keys.id);
  root.append(strip,announcement,result,status,shortcut,keys);
  function setQuery(q,focus=false,anchor,nextSelection) {
    if(!live())return;
    const previous=anchor?.getBoundingClientRect().top;
    composing=false;
    selection=nextSelection;
    input.value=q;
    render();
    if(q)input.setSelectionRange(0,q.length);
    if(anchor){
      const next=[...result.querySelectorAll('[data-sq-choice]')].find(node=>node.dataset.sqChoice===anchor.dataset.sqChoice);
      if(next){
        next.focus({preventScroll:true});
        parent.scrollTop+=next.getBoundingClientRect().top-previous;
        reveal({target:next});
        return;
      }
    }
    // A chosen example or a preview can put its first answer below the
    // fold. Never move the field while typing or changing a filter.
    if(!anchor&&!focus){
      const first=result.querySelector('.sq-pick');
      if(root.hasAttribute('data-shallow')&&first&&available(first)){
        const area=parent.getBoundingClientRect();
        if(first.getBoundingClientRect().bottom>area.bottom-3){
          first.focus({preventScroll:true});
          if(root.hasAttribute('data-flow')){
            const start=result.querySelector('.sq-back')||first.closest('.sq-bar');
            parent.scrollTop+=Math.max(0,start.getBoundingClientRect().top-area.top-2);
          }
          return;
        }
      }
      const answer=readingTarget(result,reading);
      if(answer){answer.focus({preventScroll:true});return;}
    }
    if(focus||!coarse.matches){
      input.focus({preventScroll:true});
      if(q)input.select();
    } else strip.focus({preventScroll:true});
  }
  function backToChoices(){
    if(!selection?.item)return;
    setQuery(selection.source,false,undefined,{draft:selection.draft});
    const target=result.querySelector('.sq-multi-key[aria-pressed=true]')||result.querySelector('.sq-mode');
    target?.focus({preventScroll:true});
  }
  function showGroups(actions) {
    const tabs=el('div','sq-tabs'),examples=el('div','sq-examples'),hint=el('p','sq-example-hint');
    tabs.setAttribute('role','group');
    tabs.setAttribute('aria-label','常见问题');
    const choose=i=>{
      category=i;
      for(const [index,tab] of [...tabs.children].entries())pressed(tab,index===i);
      selectionStop(tabs);
      examples.replaceChildren();
      text(hint,i===4&&!coarse.matches?'按住「单独显示」或拖动查到的数字，可放到局内。':groups[i][1]);
      for(const [shape,q,monitor] of groups[i][2]){
        if(monitor&&!ctx.monitor)continue;
        const entry=actions.button(q,()=>setQuery(q),'sq-entry');
        entry.replaceChildren(glyph(shape),el('span','',q),glyph('next'));
        entry.title=q;
        examples.append(entry);
      }
    };
    for(const [i,[name]] of groups.entries())tabs.append(actions.button(name,()=>choose(i),'sq-tab'));
    choose(category);
    result.append(tabs,hint,examples);
  }
  // A plugin registering or disappearing can change the available
  // controls. Keep the viewport and restore the same operation if present.
  function refresh(){
    if(!live())return;
    const top=parent.scrollTop;
    const focused=root.getRootNode().activeElement;
    const keep=focused&&result.contains(focused);
    render();
    if(!live())return;
    parent.scrollTop=top;
    if(keep){
      const visible=[...result.querySelectorAll('button:not(:disabled),summary')].filter(available);
      const next=visible.find(n=>n.className===focused.className&&n.textContent===focused.textContent&&
        n.getAttribute('aria-label')===focused.getAttribute('aria-label')&&n.dataset.sqDrag===focused.dataset.sqDrag);
      (next||strip).focus({preventScroll:true});
    }
  }
  function render(){
    if(!live())return;
    const version=++revision,q=input.value;
    const valid=()=>live()&&!composing&&revision===version&&input.value===q&&info.owner()===owner;
    const say=message=>{if(valid())text(status,message);};
    const guard=task=>(...args)=>{if(valid())return task(...args);};
    function makeButton(name,task,cls='sq-action',shape) {
      const b=button(name,guard(event=>{
        if(!b.isConnected||b.closest('[hidden],details:not([open])'))return;
        return task(event);
      }),cls);
      if(shape)b.prepend(glyph(shape));
      return b;
    }
    release();
    const listen=(key,fn)=>{
      const callbacks=updates.get(key)||[];
      callbacks.push(guard(fn));updates.set(key,callbacks);
    };
    const stay=task=>{
      if(!valid())return;
      const top=parent.scrollTop;
      const value=task();
      if(valid())parent.scrollTop=top;
      return value;
    };
    const actions={...ctx.ui,button:makeButton,guard,valid,say,listen,stay,dispose:fn=>disposers.push(fn),refresh,setQuery};
    reading=undefined;
    clear.hidden=!q;
    // A delayed registry refresh may rebuild the list between pressing the
    // pencil and tapping an item. Keep that tap a removal, never a launch.
    const removing=!!result.querySelector('.st-links-grid[data-removing]');
    result.replaceChildren();
    status.textContent='';
    parent.scrollTop=0;
    keys.hidden=false;
    if(composing||!normalize(q)){
      text(announcement,'');
      if(composing)return;
      const recent=panelLinks(ctx,actions,ctx.history.read(),'最近使用',()=>{
        ctx.history.clear();
        setQuery('',true);
      },removing);
      if(recent)result.append(recent);
      showGroups(actions);
      return;
    }
    if(asksForHelp(normalize(q))){
      const help=el('section','sq-empty');
      help.append(el('strong','','可以这样问'),el('p','','查牌、收支和战绩，找设置，或把常用项拖到局内。'));
      result.append(help);
      text(announcement,'可以这样问，选一个例子查看结果。');
      showGroups(actions);
      return;
    }
    const preview=selection?.item;
    const installed=manager.list();
    const candidates=preview?[preview]:intents(q,localNames,name=>
      info.has('assets')&&info.read('assets').items?.some(row=>row.name===name),installed);
    if(!candidates.length)candidates.push(...pluginMatches(installed,q));
    if(!candidates.length){
      const hint=el('section','sq-empty');
      hint.append(el('strong','','没找到匹配的功能'),el('p','','试试插件名，或从下面选一个问题。'));
      result.append(hint);
      text(announcement,'没找到匹配的功能');
      showGroups(actions);
      return;
    }
    if(ctx.monitor)actions.request=preview?(preview.separate?{top:false}:undefined):monitorRequest(q);
    if(preview){
      result.append(makeButton('继续多选',backToChoices,'sq-link sq-back','back'));
      actions.onPicked=chosen=>{selection.draft.selected[preview.group]=new Set(chosen);};
    }
    const {row:bar,temporary=false}=metricAction(ctx,actions,candidates)||{};
    actions.temporary=temporary;
    const visible=bar?candidates.filter(x=>x.target!=='bars'):candidates;
    const linked=temporary||candidates.some(x=>x.bar)||visible.length>1;
    if(bar&&linked)result.append(bar);
    let outlet=result;
    // An explicit request for a custom bar starts with a live, selectable
    // preview. Keep the underlying readings and their limitations available.
    if(bar&&(candidates.some(x=>x.bar)||temporary&&(visible.length>1||['deck','results','assets'].includes(visible[0]?.kind)))&&visible.every(x=>['deck','ledger','results','assets','slash'].includes(x.kind)&&!x.split&&!x.mixed&&!x.other)){
      outlet=el('details','sq-inspect');
      outlet.append(el('summary','',temporary?'查看详情或打开整窗':'查看统计详情与来源'));
      result.append(outlet);
    } else if(visible.length>1)result.append(el('p','sq-count','找到 '+visible.length+' 项'));
    const single=visible[0];
    if(!linked&&!preview&&!actions.request){
      actions.drag=numberDrag(ctx,actions,single);
      if(readOnlyQuery(q,single))reading=single;
    }
    if(!linked&&single?.kind==='deck'&&!single.mixed&&!single.corner&&!single.separate&&!single.total){
      actions.compare={
        bar,draft:selection?.draft,
        changed:draft=>{selection=draft?{draft}:undefined;},
        preview:(draft,mode)=>{
          const next=handoffFor(q,draft,mode);
          setQuery(next.display,false,undefined,next);
        }
      };
    }
    for(const item of visible)renderAnswer(ctx,page,actions,outlet,item);
    if(updates.has('core')&&win.MutationObserver){
      const source=ctx.shell.shadow.querySelector('[data-slash]');
      if(source){
        const observer=new win.MutationObserver(()=>updates.get('core')?.forEach(fn=>fn()));
        observer.observe(source,{childList:true,characterData:true,subtree:true});
        disposers.push(()=>observer.disconnect());
      }
    }
    if(bar&&!linked)result.append(bar);
    keys.hidden=!result.querySelector('button');
    const labels=[...result.querySelectorAll('h4')].map(n=>n.textContent);
    text(announcement,'找到 '+labels.length+' 项。'+labels.join('，'));
  }
  function keyboard(e) {
    if(e.defaultPrevented||e.isComposing||composing||e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||!live())return;
    if(e.key==='Escape'&&input.value){
      e.preventDefault();
      e.stopPropagation();
      const comparing=selection?.draft&&!selection.item&&result.querySelector('.sq-mode[aria-expanded=true]');
      if(selection?.item)backToChoices();
      else if(comparing){comparing.click();comparing.focus({preventScroll:true});}
      else setQuery('',true);
      return;
    }
    navigateResults(e,input,result,reading);
  }
  // A manual resize or a landscape keyboard may leave less space than a
  // sticky field and one complete result. Measure the page, not the display.
  function fit(){
    if(!live())return;
    const space=parent.clientHeight-strip.offsetHeight;
    const flow=space<98,shallow=space<190;
    if(root.hasAttribute('data-flow')===flow&&root.hasAttribute('data-shallow')===shallow)return;
    root.toggleAttribute('data-flow',flow);
    root.toggleAttribute('data-shallow',shallow);
    const target=root.getRootNode().activeElement;
    if(result.contains(target)&&target?.matches(':focus-visible'))reveal({target});
  }
  function reveal({target}){
    if(!live())return;
    if(strip.contains(target)){parent.scrollTop=0;return;}
    if(!result.contains(target))return;
    const area=parent.getBoundingClientRect(),pinned=!root.hasAttribute('data-flow');
    const top=(pinned?Math.max(area.top,strip.getBoundingClientRect().bottom):area.top)+3;
    const bottom=Math.min(area.bottom,win.innerHeight)-3;
    const box=target.getBoundingClientRect();
    if(box.height>bottom-top)parent.scrollTop+=(box.top+box.bottom-top-bottom)/2;
    else if(box.top<top)parent.scrollTop+=box.top-top;
    else if(box.bottom>bottom)parent.scrollTop+=box.bottom-bottom;
  }
  root.addEventListener('keydown',keyboard);
  root.addEventListener('focusin',reveal);
  input.addEventListener('input',e=>{selection=undefined;if(!e.isComposing&&!composing)render();});
  input.addEventListener('compositionstart',()=>{selection=undefined;composing=true;render();});
  input.addEventListener('compositionend',()=>{composing=false;render();});
  if(typeof page.args?.query==='string'){
    input.value=page.args.query.slice(0,140);
    input.setSelectionRange(0,input.value.length);
  }
  render();
  fit();
  const resize=win.ResizeObserver&&new win.ResizeObserver(fit);
  if(resize){resize.observe(parent);resize.observe(strip);}
  else win.addEventListener('resize',fit);
  function refreshRecent(){
    if(live()&&!composing&&!normalize(input.value)&&ctx.history.read().length)refresh();
  }
  ctx.registryChanged.add(refreshRecent);
  const unsubscribe=info.subscribe((key,reason)=>{
    if(!key||key==='deck')names=undefined;
    if(!live()||composing)return;
    if(reason==='registered'||reason==='removed'){
      const affected=key==='deck'?'[data-answer=deck],[data-plugin=cards]':
        key==='assets'?'[data-answer=assets],[data-plugin=ledger],[data-answer=book]':
        key==='results'?'[data-answer=results],[data-plugin=appearances]':
        key==='ledger'?'[data-answer=ledger],[data-plugin=ledger],[data-answer=book],[data-answer=inventory]':null;
      if(affected&&result.querySelector(affected))refresh();
      return;
    }
    const focused=root.getRootNode().activeElement;
    const card=focused&&result.contains(focused)&&focused.closest('.sq-card');
    const metric=card&&focused.hasAttribute('data-sq-metric');
    const readout=card&&focused.hasAttribute('data-sq-readout');
    if(key)for(const update of updates.get(key)||[])update();
    else for(const callbacks of updates.values())for(const update of callbacks)update();
    // A game ending or a new day can remove the current keyboard stop.
    // Move only when it disappeared. Retain the same search and result.
    if(card&&live()&&card.isConnected&&(!focused.isConnected||focused.disabled||focused.closest('[hidden]')||
        metric&&!focused.hasAttribute('data-sq-metric'))){
      const answer=readout&&readingTarget(result,reading,null,true);
      const next=answer||[...card.querySelectorAll('button:not(:disabled)')].find(available);
      (next||strip).focus({preventScroll:true});
    }
  });
  return ()=>{
    revision++;
    names=undefined;
    selection=undefined;
    unsubscribe();
    ctx.registryChanged.delete(refreshRecent);
    resize?.disconnect();
    if(!resize)win.removeEventListener('resize',fit);
    release();
    input.value='';result.replaceChildren();status.textContent='';announcement.textContent='';
  };
}
