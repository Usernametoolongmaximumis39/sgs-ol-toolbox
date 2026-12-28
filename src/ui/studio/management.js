import {label,pressed,text} from './controls.js';
import {marketReading} from './market-reading.js';
import {marketSearchOptions} from './search-management.js';
const settingsMeta={
  'HUD 靠边行为':['dock','面板靠边','拖到屏幕右侧时的动作',1],
  '收起栏不透明度':['layout','收起栏','调节悬浮条的透明程度',2],
  '截图':['camera','截图','复制截图和隐藏界面',3],
  '素材检查':['package','素材管理','本机检查、补齐和更新',4],
  '插件权限':['settings','插件权限','受信任插件自动授权和常见权限说明',4],
  '反馈':['share','反馈','网页反馈、工单绑定与回复',5],
  'GitHub 下载':['download','下载线路','公共加速节点',6],
  '插件市场目录地址':['windows','市场来源','选择目录和连接方式',7],
  '工具箱来源':['info','关于工具箱','原版地址与版本核对',8],
  '服务与说明':['info','服务与说明','连接检测、数据使用与开源信息',8],
  '启动诊断':['alert','启动诊断','查看状态和诊断码',9],
  '记牌诊断':['cards','记牌诊断','导出本局记录到本机',10]
};
function settings(ctx,content) {
  const {ui,manage}=ctx,{el,button,glyph}=ui;
  const sections=[];
  function reveal(entry,active){
    if(!entry)return;
    if(active)manage.opened.add(entry.id);
    else manage.opened.delete(entry.id);
    entry.body.hidden=!active;
    entry.section.toggleAttribute('data-expanded',active);
    entry.trigger.setAttribute('aria-expanded',String(active));
  }
  for(const [index,section] of [...content.querySelectorAll(':scope > .settings-group')].entries()){
    const heading=section.querySelector(':scope > h3');
    if(!heading)continue;
    const title=[...heading.childNodes].find(n=>n.nodeType===3),id=title?.textContent.trim();
    if(!id)continue;
    const [shape,name,caption,order]=settingsMeta[id]||['settings',id,'',11+index];
    if(name!==id)heading.setAttribute('aria-label',name+' · '+id);
    const body=el('div','st-settings-body');
    body.id='st-pref-'+index;
    for(const child of [...section.childNodes])if(child!==heading)body.append(child);
    section.append(body);
    const entry={section,body,id,order};
    const trigger=button('',()=>{
      reveal(entry,body.hidden);
    },'st-accordion');
    trigger.setAttribute('aria-controls',body.id);
    trigger.setAttribute('aria-label',name);
    trigger.dataset.searchSection=id;
    const copy=el('span'),summary=el('small');
    copy.append(el('strong','',name),summary);
    // Read the actual controls so a failed write or a channel-specific
    // setting never shows an optimistic or unsupported value.
    const summarize=()=>{
      let value='';
      if(['HUD 靠边行为','收起栏不透明度','插件市场目录地址'].includes(id))
        value=body.querySelector('.sgs-segments [aria-pressed=true]')?.textContent||'';
      if(id==='截图')value=body.querySelector('[aria-label="截图快捷键"]')?.value||'';
      text(summary,value);
      trigger.title=[name,value,caption].filter(Boolean).join(' · ');
      trigger.setAttribute('aria-description',[value,caption].filter(Boolean).join(' · '));
    };
    summarize();
    if(summary.textContent){
      body.addEventListener('click',summarize);
      body.addEventListener('focusout',summarize);
    }
    trigger.append(glyph(shape),copy,glyph('chevron'));
    entry.trigger=trigger;sections.push(entry);
    title.replaceWith(trigger);
    section.classList.add('st-preference');
  }
  // Keep core preferences before any separately registered plugin group.
  const plugins=content.querySelector(':scope > .plugin-header, :scope > [data-plugin-group]');
  for(const entry of sections.sort((a,b)=>a.order-b.order))content.insertBefore(entry.section,plugins);
  for(const entry of sections)reveal(entry,manage.opened.has(entry.id));
  manage.openPreference=id=>{
    const entry=sections.find(x=>x.id===id);
    reveal(entry,true);
    return entry?.trigger;
  };
}
function market(ctx,content) {
  const {ui,manage}=ctx,{el,button,icon,glyph,segments}=ui;
  const search=content.querySelector('.plugin-search');
  const installed=[...content.querySelectorAll(':scope > [data-plugin-id]')];
  const catalog=content.querySelector('[data-market-catalog]');
  const packages=[...content.querySelectorAll('[data-catalog-key]')];
  const core=content.querySelector('[data-core-upgrade]');
  const pack=content.querySelector('.market-official-action')?.closest('section');
  const updates=content.querySelector('.market-update-actions');
  const auto=content.querySelector('.market-auto-update');
  if(!search||!core||!pack||!updates||!auto||!catalog)return;
  const browse=[...content.children].find(n=>n.tagName==='H3'&&n.textContent==='插件目录');
  const heading=[...content.children].find(n=>n.tagName==='H3'&&n.textContent.startsWith('已安装插件'));
  if(!browse)return;
  // Keep the shared market's event handlers, busy states and accessible
  // action names. Only the browser panel needs these compact captions.
  function compact(node,shape,caption=node.textContent){
    const name=node.getAttribute('aria-label')||node.textContent;
    node.title ||= name;
    node.setAttribute('aria-label',name);
    node.replaceChildren(glyph(shape));
    if(caption)node.append(caption);
    else node.classList.add('st-glyph-only');
  }
  const [batch,check]=updates.children;
  compact(batch,'update',batch.hasAttribute('aria-busy')?'更新中…':'全部更新');
  compact(check,'refresh','');
  const complete=pack.querySelector('.market-official-action');
  compact(complete,'layers',complete.hasAttribute('aria-busy')?'补齐中…':'补齐官方插件');
  const head=el('div','st-market-head'),toolbar=el('div','st-market-toolbar');
  const actions=el('div','st-market-options');
  actions.id='st-market-options';
  const expand=icon('更新、套装与核心','settings',()=>{
    const top=ctx.win.getComputedStyle(anchor).position==='sticky'?0:content.scrollTop;
    if(actions.hidden)reading.mark();
    open(actions.hidden);
    apply();
    if(actions.hidden)reading.show();
    else content.scrollTop=top;
  });
  expand.setAttribute('aria-controls',actions.id);
  const open=visible=>{
    manage.more=visible;actions.hidden=!visible;
    pressed(expand,visible);expand.setAttribute('aria-expanded',String(visible));
  };
  const anchor=el('div','st-market');
  core.before(anchor);
  const clear=icon('清除插件搜索','close',()=>{
    search.focus({preventScroll:true});
    search.value='';search.dispatchEvent(new ctx.win.Event('input',{bubbles:true}));
  });
  const field=el('div','st-market-field');
  field.append(glyph('search'),search,clear);
  head.append(field,expand);
  search.placeholder='插件、功能或更新';
  search.autocomplete='off';
  search.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||!search.value||event.isComposing)return;
    event.preventDefault();event.stopPropagation();
    clear.click();
  });
  const group=el('div','st-market-tools');
  const scopeNote=el('div','st-batch-scope','一键更新会重新检测所有已安装插件，不受搜索范围限制。');
  group.append(updates,scopeNote,auto);
  actions.append(group,core,pack);
  anchor.append(toolbar,actions);
  open(manage.more??core.classList.contains('has-update'));
  const controls=el('div','st-market-filters'),directory=el('div','st-directory');
  const nav=el('div','st-library-nav');
  const viewCount=el('small'),marketCount=el('small');
  const active=button('',()=>select(false),'st-library-tab');
  const directoryBtn=button('',()=>select(true),'st-library-tab');
  active.append(el('span','','已安装'),viewCount);
  directoryBtn.append(glyph('package'),el('span','','插件目录'),marketCount);
  label(directoryBtn,'前往插件目录与导入');
  active.dataset.library='installed';directoryBtn.dataset.library='catalog';
  nav.append(active,directoryBtn);
  toolbar.append(head,nav,controls);
  for(let n=browse.nextElementSibling;n;){
    const after=n.nextElementSibling;
    directory.append(n);n=after;
  }
  browse.hidden=true;
  content.append(directory);
  const [refresh,importPackage,restore]=directory.querySelectorAll(':scope > .market-install-actions button');
  compact(refresh,'refresh','');
  compact(importPackage,'package');
  if(restore)compact(restore,'rollback');
  if(heading)heading.hidden=true;
  // A compact pair of rows on a wide panel. On the smallest panels the
  // status and actions share their own row so names keep their width.
  for(const card of installed){
    const lead=el('div','st-market-lead'),state=el('div','st-market-state');
    const bottom=card.querySelector('.plugin-bottom');
    state.append(...bottom.querySelectorAll('.plugin-status,.plugin-current'));
    lead.append(card.querySelector('.plugin-heading'),state);
    bottom.prepend(card.querySelector('.plugin-description'));
    card.prepend(lead,bottom);
    const remove=card.querySelector('.plugin-maintenance .is-destructive');
    if(remove){
      compact(remove,'trash','');
      compact(card.querySelector('.plugin-remove .is-destructive'),'trash');
    }
    const change=card.querySelector('.plugin-update-info');
    if(change){
      const upgrade=change.parentElement.querySelector('button');
      upgrade.title=change.textContent;
      compact(upgrade,'update','更新');
      change.querySelector('svg')?.remove();
      change.parentElement.classList.add('st-version-change');
    }
  }
  for(const card of packages){
    const install=card.querySelector('.plugin-bottom button');
    if(!card.hasAttribute('data-market-current')){
      compact(install,card.dataset.catalogInstalled==='true'?'reload':'download');
      continue;
    }
    // The button and status would otherwise say "installed" twice.
    const status=card.querySelector('.plugin-status'),button=card.querySelector('.plugin-bottom button');
    button.title=status.title;status.hidden=true;
    button.prepend(glyph('check'));
  }
  const empty=el('p','st-market-empty');
  empty.setAttribute('role','status');
  const failed=installed.filter(card=>card.classList.contains('has-error'));
  const outdated=installed.filter(card=>card.classList.contains('has-update'));
  const disabled=new Set(ctx.manager.list().filter(item=>!item.enabled).map(item=>item.id));
  const groups={all:installed,paused:installed.filter(card=>disabled.has(card.dataset.pluginId)),updates:outdated,failed};
  const filters=[['all','全部'],['paused','停用'],['updates','更新'],['failed','异常']];
  const tabs=segments('已安装插件筛选',filters,manage.filter||'all',v=>{
    if(v===(manage.filter||'all')&&!manage.catalog)return;
    reading.mark();manage.filter=v;open(false);apply();reading.show();
  });
  for(const [i,[key]] of filters.entries())tabs.children[i].dataset.marketFilter=key;
  for(const [id,set] of [['updates',outdated],['failed',failed]])if(set.length){
    const index=filters.findIndex(([key])=>key===id);
    const badge=el('small','',String(set.length));
    tabs.children[index].append(badge);tabs.children[index].dataset.attention=id;
  }
  controls.append(tabs);
  (installed[0]||browse).before(empty);
  // Keep errors and installation prompts in the main flow. Ordinary scan
  // timestamps belong beside the controls that triggered the check.
  const notice=content.querySelector(':scope > .notice:is(.update-summary,.market-check-note)');
  if(notice){
    const time=notice.querySelector('time');
    if(time){
      time.title=time.textContent;
      time.setAttribute('aria-label',time.title);
      time.replaceChildren(glyph('history'),new Date(time.dateTime).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}));
    }
    group.append(notice);
  }
  const searchEmpty=content.querySelector('.plugin-search-empty');
  if(searchEmpty)searchEmpty.classList.add('st-search-source');
  content.querySelector('.plugin-library-empty')?.classList.add('st-search-source');
  const state=catalog.dataset.marketCatalog;
  if(state==='offline')directory.querySelector('.market-directory-source')?.classList.add('st-search-source');
  const pending={offline:'离线',idle:'未连接',loading:'读取中',error:'失败'}[state];
  const emptyStatus={
    failed:'未发现运行异常',
    paused:'没有停用的插件',
    updates:pending?'尚无可用的检测结果':'暂无可用更新',
    all:'没有匹配的已安装插件'
  };
  const count=catalog.querySelector('.plugin-catalog-count');
  const originalEmpty=catalog.querySelector('.plugin-catalog-empty');
  if(originalEmpty)originalEmpty.classList.add('st-search-source');
  const directoryEmpty=el('div','st-market-empty');
  directoryEmpty.setAttribute('role','status');
  const title=el('strong');
  const showAll=button('',()=>filter?.querySelector('input:checked')?.click(),'st-show-packages');
  directoryEmpty.append(title,showAll);
  catalog.append(directoryEmpty);
  const filter=catalog.querySelector('[data-market-list-filter]');
  if(filter&&count){
    const row=el('div','st-catalog-filter');
    filter.before(row);row.append(filter,count);
  }
  directoryBtn.dataset.read=state;
  const reading=marketReading(ctx,content,toolbar,search);
  function select(value){
    if(!!manage.catalog===value)return;
    reading.mark();manage.catalog=value;open(false);
    apply();
    reading.show();
  }
  function apply(){
    const mode=manage.filter||'all',browse=!!manage.catalog;
    const keys=groups[mode];
    const showing=new Set(keys);
    for(const card of installed){
      if(card.toggleAttribute('data-filtered',browse||!showing.has(card))){
        const prompt=card.querySelector('.plugin-remove');
        if(prompt)prompt.hidden=true;
      }
    }
    for(const [i,b] of [...tabs.children].entries())pressed(b,mode===filters[i][0]);
    const visible=keys.filter(card=>!card.hidden).length;
    const query=!!search.value.trim();
    const showingOptions=query&&!actions.hidden&&marketSearchOptions(search.value);
    // Reuse the real batch actions and status here, outside the sticky
    // toolbar so the list can still scroll into view on small screens.
    if(!browse&&mode==='updates'&&actions.hidden){
      if(group.parentNode!==content)anchor.after(group);
    }else if(group.parentNode!==actions)actions.prepend(group);
    scopeNote.hidden=!query||showingOptions;
    const matches=installed.filter(card=>!card.hidden).length;
    const inCatalog=packages.filter(card=>!card.hidden).length;
    const excluded=packages.filter(card=>card.hasAttribute('data-market-excluded')).length;
    const total=query?inCatalog+excluded:packages.length;
    text(viewCount,String(matches));
    text(marketCount,pending||String(total));
    directoryBtn.title=pending?'插件目录 · '+pending:'共 '+total+' 个发布包，当前筛选显示 '+inCatalog+' 个';
    if(count)text(count,'显示 '+inCatalog+' / '+total);
    directoryEmpty.hidden=showingOptions||!browse||!!pending||!!inCatalog||!!catalog.querySelector('[data-market-target-missing]:not([hidden])');
    if(!directoryEmpty.hidden){
      const issue=catalog.querySelector('[data-market-excluded] .plugin-status.is-error');
      const reason=issue?'部分插件安装或加载异常':query?'匹配的插件均已安装':'目录中的插件均已安装';
      text(title,!packages.length?'目录中尚无发布包':excluded?reason:'没有匹配的插件');
      showAll.hidden=!excluded;
      text(showAll,query?'查看匹配的 '+excluded+' 项':'查看全部 '+excluded+' 项');
    }
    pressed(active,!browse);pressed(directoryBtn,browse);
    if(directory.hidden===browse)directory.hidden=!browse;
    controls.hidden=browse||!installed.length;
    const checkedEmpty=mode==='updates'&&!query&&!outdated.length&&notice?.classList.contains('update-summary');
    empty.hidden=checkedEmpty||showingOptions||browse||visible>0||!!ctx.manager.initializing||(!installed.length&&!!ctx.manager.loadIssues?.size);
    if(!empty.hidden){
      const message=matches?'当前筛选没有匹配项，可切换到「全部」。':emptyStatus.all;
      if(!installed.length)text(empty,'还没有安装插件，可从「插件目录」安装或导入。');
      else text(empty,query?message:emptyStatus[mode]);
    }
    clear.hidden=!search.value;
    if(!browse&&visible!==installed.length){
      viewCount.title='当前筛选显示 '+visible+' 项';
    }else viewCount.removeAttribute('title');
  }
  search.addEventListener('input',reading.mark,true);
  search.addEventListener('input',event=>{
    const options=!event.isComposing&&marketSearchOptions(search.value);
    open(options);apply();
    if(options)content.scrollTop=0;
    else reading.show(true);
  });
  const sections={core,plugins:updates,auto,pack,catalog:directoryBtn};
  for(const [key,node] of Object.entries(sections))node.dataset.searchSection=key;
  manage.openMarketSection=key=>{
    if(key==='catalog'){
      select(true);
      open(false);
      content.scrollTop=0;
      return directoryBtn;
    }
    if(actions.hidden)reading.mark();
    open(true);apply();
    return sections[key];
  };
  manage.focusMarket=id=>{
    const match=installed.find(item=>item.dataset.pluginId===id);
    manage.filter='all';manage.catalog=!match;open(false);apply();reading.show(true);
    content.scrollTop=0;
    search.focus({preventScroll:true});search.select();
    return true;
  };
  manage.focusMarketUpdates=()=>{
    manage.filter=outdated.length?'updates':'all';
    manage.catalog=false;
    open(core.classList.contains('has-update'));
    apply();reading.show(true);
    return updates;
  };
  apply();
  return ()=>{reading.dispose();manage.focusMarket=manage.focusMarketUpdates=manage.openMarketSection=null;};
}
export function initManagement(ctx) {
  const {shell,scope}=ctx;
  const manage=ctx.manage={opened:new Set()};
  // Activation may itself be part of "complete official plugins" or a
  // permission change. Keep the originating control and its result visible.
  if(shell.shadow.querySelector('.market-official-action[aria-busy=true]'))manage.more=true;
  if(shell.shadow.querySelector('[data-trusted-auto-allow]'))manage.opened.add('插件权限');
  ctx.desk.focusMarket=id=>manage.focusMarket?.(id);
  ctx.desk.focusMarketUpdates=()=>manage.focusMarketUpdates?.();
  const feedback=shell.shadow.querySelector('[data-feedback]');
  if(feedback)scope.listen(feedback,'click',()=>{
    manage.opened.add('反馈');
    manage.openPreference?.('反馈');
  },true);
}
export function management(ctx,content,cleanups) {
  const tabs=content.querySelector('.management-tabs');
  if(tabs){
    const shapes={settings:'settings',market:'package',appearance:'palette',sync:'refresh'};
    tabs.toggleAttribute('data-many',tabs.children.length>3);
    for(const tab of tabs.querySelectorAll('[data-management-tab]')){
      const shape=shapes[tab.dataset.managementTab];
      if(shape&&!tab.querySelector('svg'))tab.prepend(ctx.ui.glyph(shape));
    }
  }
  const active=content.querySelector('.management-tabs .active')?.dataset.managementTab;
  if(active==='settings'){
    settings(ctx,content);
    cleanups.push(()=>{ctx.manage.openPreference=null;});
  }
  if((typeof __SGS_TOOLBOX_MICROCLIENT__ === 'undefined' || !__SGS_TOOLBOX_MICROCLIENT__)&&!ctx.microclient&&active==='market'){
    const destroy=market(ctx,content);
    if(destroy)cleanups.push(destroy);
  }
}
