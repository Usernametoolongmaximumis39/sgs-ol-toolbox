import {TITLES,windowIcon,windowPlugin} from './layouts.js';
import {assetsAnswer} from './search-assets.js';
import {resultsScope,resultLabels} from './search-matches.js';
import {label,pressed,text} from './controls.js';
import {selectionStop} from './search-keys.js';
import {keepDestination,partTarget,queryTarget,visitManagement} from './search-focus.js';
import {pluginNames as names} from './search-index.js';
import {savedMonitors} from './search-monitor.js';
import {metricLabels} from './search-metrics.js';
import {metricSource} from './metrics.js';
import {addPart,pluginShortcut} from './search-parts.js';
import {lookup} from './parts-catalog.js';
import {deckChoices} from './search-compare.js';
import {inLobby,openPrep} from './deck-prep.js';
import {combination,waitForQuery} from './search-combination.js';
import {openBackgroundFraming,supportsBackgroundFraming} from '../background-guide.js';

const tabs={market:'插件市场',appearance:'外观',settings:'设置',sync:'云同步'};
const updateHints={
  plugins:['package','检查或更新已安装的插件'],
  core:['toolbox','查看版本和安装入口'],
  auto:['refresh','设置启动时是否自动更新']
};
const paths={appearance:'管理 › 外观',game:'牌局',automation:'自动',tools:'工具',manage:'管理',info:'信息'};
const icons={parts:'layout',bars:'pin',access:'access',widgets:'windows',home:'star',origin:'info',settings:'settings',appearance:'palette',market:'package'};
const cardsLabel={name:'牌名',suit:'花色',number:'点数'};
const cardPriorities=['桃','闪','杀'];

export function renderAnswer(ctx,page,ui,root,item) {
  const {manager,info,shell,desk}=ctx;
  const {button,el,glyph,valid,refresh}=ui;
  const card=el('section','sq-card'),actions=el('div','sq-actions'),content=el('div','sq-body');
  const header=el('div','sq-title'),title=el('h4'),badge=el('small','sq-badge');
  card.dataset.answer=item.kind;
  if(item.plugin)card.dataset.plugin=item.plugin;
  if(item.kind==='plugin')card.dataset.plugin=item.id;
  header.append(title,badge);card.append(header,content,actions);root.append(card);
  function heading(name,icon,tag='') {
    title.replaceChildren(glyph(icon),el('span','',name));
    title.title=name;
    badge.textContent=tag;
  }
  const explain=(copy,cls='')=>content.append(el('p',cls,copy));
  function add(name,fn,primary=false,icon) {
    const btn=button(name,fn,'sq-action'+(primary?' sq-main':''),icon);
    actions.append(btn);
    return btn;
  }
  const get=id=>manager.list().find(x=>x.id===id);
  function visit(id,category,selector){
    if(!valid()||!get(id)?.active){refresh();return;}
    const target=shell.showPlugin(id,category,selector);
    keepDestination(ctx,id,selector,target);
    if(!target)shell.notify('当前没有这项设置，请核对插件版本或切换玩法后重试。');
    return target;
  }
  function problem(id,missingView=false) {
    const plugin=get(id),name=names[id]||plugin?.name||id;
    const message=manager.initializing?'正在加载，请稍后再试。'
      :!plugin?'尚未安装。':!plugin.enabled?'已停用，需由你决定是否启用。'
      :plugin.maintenance?'维护中，暂不可用。':!plugin.active?'启动异常，请检查依赖和插件状态。'
      :missingView?'当前版本暂不支持，请核对核心与插件版本。':'';
    if(!message)return false;
    explain(name+' · '+message,'sq-caution');
    if(!manager.initializing){
      if(shell.findPlugin)add('前往插件市场',()=>shell.findPlugin(id),true,'package');
      else explain('请在微端工具箱管理中查看已装插件。');
    }
    add('重新检查',refresh,false,'refresh');
    return true;
  }
  if(item.kind==='prep'){
    heading(item.defaults?'通用关注牌':'下局关注牌','cards','未见牌');
    if(problem('cards',!info.has('deck')))return;
    const hint=el('p');
    content.append(hint);
    const prepare=add(item.defaults?'设置通用关注':'打开下局准备',()=>openPrep(ctx,item.defaults?'defaults':'next'),true,'cards');
    const go=add('查看本局未见牌',()=>ui.setQuery('按牌名看未见牌'),true,'next');
    const update=()=>{
      const ready=inLobby(info);
      prepare.hidden=!ready;go.hidden=ready;
      text(hint,ready?item.defaults?'在大厅就能选牌名、花色和点数。单独设置过的布局保留原关注。':'选好后点「开局显示未见牌」。原有关注仍排在前面。':
        '回到大厅后可在卡牌里选下局关注牌。局中可以直接点未见牌的牌名。');
    };
    ui.listen('deck',update);update();
    return;
  }
  if(item.kind==='clarify'){
    heading(item.title,'info');
    explain(item.description);
    actions.classList.add('sq-options');
    for(const [title,query] of item.options)add(title,()=>ui.setQuery(query),false,'next');
    return;
  }
  if(item.kind==='sensitive'){
    heading('请在原界面确认','access');
    explain('搜索不会发起购买、抽取、消耗、登录、授权或删除。请勿在这里输入密码或验证码。');
    return;
  }
  if(item.kind==='desk') {
    const {target}=item;
    const hint=target==='market'&&updateHints[item.section];
    heading(item.title,hint?.[0]||icons[target]||'info');
    // Single destinations are one focusable row. Keep the heading for
    // announcements and leave cards with other controls entirely separate.
    function destination(open,caption=item.title,path=item.title){
      card.classList.add('sq-destination','sq-route');
      const link=button('',open,'sq-action');
      const direct=caption.includes(item.title);
      const copy=el('span','sq-route-name',direct?caption:item.title);
      if(!direct)copy.append(' ',el('small','',caption));
      link.append(title.firstElementChild,copy,glyph('next'));
      label(link,direct?caption:caption+' · '+item.title);
      link.title=path;
      title.replaceChildren(link);
      content.remove();
      actions.remove();
    }
    if(target==='changelog'){
      const log=shell.shadow.querySelector('[data-changelog]');
      if(!log){explain('当前版本没有随附更新日志。');return;}
      destination(()=>{if(log.isConnected){desk.close(false);log.click();}});
    }else if(tabs[target]){
      const tab=tabs[target],section=item.section;
      if(!shell.findPlugin){
        if(section==='core'||section==='素材检查'){explain('请打开微端的「核心」查看。');return;}
        if(section==='反馈'){explain('请打开微端的「工具箱反馈」。');return;}
        if(target==='market'){explain('请在微端的插件市场中查看。');return;}
      }
      const visit=()=>visitManagement(ctx,item,tab);
      const path='管理 › '+tab+(item.title===tab?'':' › '+item.title);
      if(hint){
        card.classList.add('sq-destination');
        explain(hint[1],'sq-path');
        const link=add('',visit,false,'next');
        label(link,'前往插件市场 · '+item.title);
        link.title=path;
      }else destination(visit,'前往'+tab,path);
    } else if(target==='bars'){
      const list=savedMonitors(ctx,ui,content,metricLabels);
      const open=()=>desk.open('widgets',{tab:'bars'});
      if(content.childElementCount)add('打开自选栏',open,!list,'next');
      else destination(open,'打开自选栏','信息窗 › 自选栏');
    }
    else if(target==='parts')destination(()=>desk.open('widgets',{tab:'parts'}),item.title,'信息窗 › 组件');
    else if(target==='home'&&item.section==='sort')destination(()=>desk.open('home',{sort:true}),item.title,'常用 › 整理常用');
    else destination(()=>desk.open(target));
    return;
  }
  if(item.kind==='part'){
    const entry=lookup.get(item.key);
    if(!entry||entry.id!==item.plugin){card.remove();return;}
    heading(entry.name,entry.icon);
    if(problem(entry.id))return;
    if(entry.id==='shanhetu'&&!shell.canShowPlugin(entry.id,entry.category)){
      explain('进入山河图后，可在牌局页查看。','sq-note');
      add('重新检查',refresh,false,'refresh');
      return;
    }
    const ready=addPart(ctx,ui,header,entry.id,null,entry.key);
    explain((paths[entry.category]||'插件')+' › '+entry.plugin,'sq-path');
    explain(entry.note);
    if(item.asset==='玉玺碎片'||item.asset==='传世玉玺')explain('玉玺和碎片合计预警，10 片折算为 1 枚。','sq-note');
    if(!ready)explain('此玩法暂不支持单独显示。','sq-note');
    const locate=()=>visit(entry.id,entry.category,partTarget(entry,item,info));
    actions.classList.add('sq-locate');
    if(entry.key==='cards.pile'){
      const message=el('p','sq-note');
      message.setAttribute('role','status');
      card.append(message);
      const link=add('定位',()=>{
        const prior=last;
        update();
        if(prior!==last)return;
        if(last==='disabled')visit('cards','game','[data-setting="deck"]');
        else if(last==='ok')locate();
      },true,'focus');
      let last;
      function update(){
        const status=info.has('deck')?info.read('deck','name').status:'unknown';
        if(last===status)return;
        last=status;
        const off=status==='disabled';
        link.disabled=!off&&status!=='ok';
        text(link.lastChild,off?'牌堆设置':'定位');
        label(link,off?'前往牌堆设置':'定位到'+entry.name);
        message.hidden=status==='ok';
        text(message,off?'请在卡牌设置中开启“牌堆顶底”。':'收到本局牌表后可定位。');
      }
      ui.listen('deck',update);
      update();
    }else label(add('定位',locate,true,'focus'),'定位到'+entry.name);
    return;
  }
  if(item.kind==='plugin'){
    const plugin=get(item.id),name=plugin?.name||names[item.id]||item.id,category=plugin?.categories?.[0];
    heading(name,plugin?.icon||'package',paths[category]||'');
    if(problem(item.id))return;
    const framing=item.id==='backgrounds'&&supportsBackgroundFraming(plugin.version);
    if(item.framing&&problem(item.id,!framing))return;
    const canAdjust=framing&&ctx.backgrounds?.framing;
    if(framing){
      explain('换肤 › 自定义背景 › 微调','sq-path');
      if(canAdjust){
        explain('脸被挡时，试试下移背景。');
        add('微调背景',()=>{if(valid())openBackgroundFraming(shell);},!item.panel,'focus');
        if(item.framing)return;
      }else explain('先选一张图片、视频或横版皮肤，再点名称旁的「微调」。');
    }
    if(item.reason==='scope')explain('快捷查询只汇总本机当前账号今天开局并结算的记录。其他日期、模式和筛选条件请到原插件核对。','sq-note');
    else if(plugin.description&&!framing)explain(plugin.description);
    if(category){
      const available=ctx.floating?.canOpen?.(item.id,category);
      if(available===false&&item.id==='shanhetu'){
        explain('进入山河图后，可在牌局页查看。','sq-note');
        add('重新检查',refresh,false,'refresh');
        return;
      }
      add(framing&&!canAdjust?'选择背景':'前往插件页面',()=>visit(item.id,category),!canAdjust&&(!available||!item.panel),'next');
      if(available)pluginShortcut(ctx,ui,add,item.id,category,item.panel);
      else if(item.panel)explain('当前玩法或插件暂不支持分离面板。','sq-note');
    }
    else if(item.id==='card-styles-extra')add('前往卡牌外观',()=>visitManagement(ctx,{
      target:'appearance',section:'core-card-style-workshop',title:'卡牌外观'
    },'外观'),true,'next');
    else if(item.id==='audio-schemes')explain('请打开游戏的声音设置。');
    else explain('请在管理中查看此插件的使用说明。');
    return;
  }
  if(item.kind==='book'){
    heading('账本','ledger','信息');
    if(problem('ledger'))return;
    if(item.reason==='period')explain('快捷收支只看北京时间今天，余额只看本号当前值。其他时段请到账本核对。');
    else if(item.reason==='owner')explain('只能查看本号的元宝记录，无法查询其他玩家的收支。');
    else if(item.reason==='scope')explain('快捷收支只统计本号今天的元宝总额。笔数、来源等请在本号账本里核对。');
    else if(item.reason==='assets')explain('快捷余额只显示本号游戏当前确认的项目。元宝包含普通、绑定和限时元宝，无法按类别拆分。');
    else if(item.reason==='currency')explain('快捷查询仅支持元宝，无法确认该项收支。');
    else explain('查看收支记录、背包与心愿进度。');
    // Keep the ledger available without suggesting it can resolve a
    // currency the quick view does not support.
    add('前往账本',()=>visit('ledger','info'),item.reason!=='currency','next');
    if(!item.reason)add('今日元宝',()=>ui.setQuery('今日元宝收支'));
    return;
  }
  if(item.kind==='slash'){
    heading('剩余出杀次数','cards');
    if(!addPart(ctx,ui,header,'cards',null,'cards.slash'))text(badge,'本回合');
    const stat=el('p','sq-slash');
    content.append(stat);
    const paint=ui.guard(()=>{
      const data=metricSource(ctx).metric('core:slash');
      text(stat,data.value==='—'?'当前局面暂时无法确认。':'本回合 '+(data.value==='∞'?'不限次数':data.value+' 次'));
      ui.drag?.assign(stat,/^\d+$/.test(data.value)?'core:slash':undefined,'剩余出杀 · '+stat.textContent);
    });
    paint();
    ui.listen('core',paint);
    return;
  }
  if(item.kind==='inventory'){
    heading('背包概况','package','本号');
    if(problem('ledger'))return;
    const record=el('p');
    content.append(record);
    const update=()=>{
      const value=info.inventorySize();
      text(record,value?.status==='ok'?value.types+' 种物品 · '+value.stacks+' 组，仅统计有数量的物品。':'暂时无法确认背包数量，请在账本里核对。');
    };
    ui.listen('ledger',update);
    update();
    add('前往账本',()=>visit('ledger','info'),true,'next');
    add('刷新',()=>{update();ui.say('已重新读取背包记录。');},false,'refresh');
    return;
  }
  if(['deck','ledger','results','assets'].includes(item.kind)){
    const key=item.kind,isDeck=key==='deck',plugin=windowPlugin(key);
    heading(TITLES[key],windowIcon(key));
    if(problem(plugin,!info.has(key)))return;
    if(key==='assets'&&!item.directed)addPart(ctx,ui,header,'ledger',null,'ledger.balance');
    if(item.mixed){
      heading('按条件查牌','cards','原牌表');
      const detachable=addPart(ctx,ui,header,'cards',queryTarget);
      if(detachable)text(badge,'');
      combination(ctx,ui,item,content,add,visit,detachable);
      return;
    }
    const live=el('div','sq-live');
    if(item.split)explain('暂不能单独核算。以下为所有元宝合计，含普通、绑定和限时元宝。','sq-caution');
    if(item.other)explain('仅统计元宝，其他货币或道具无法在此确认。','sq-caution');
    content.append(live);
    const more=el('div','sq-more'),tools=el('div','sq-tools');
    if(isDeck)live.before(tools);
    else content.append(tools);
    card.append(more);
    const link=(container,name,fn,icon)=>{
      const node=button(name,fn,'sq-link',icon);
      container.append(node);return node;
    };
    const options={...ui,ctx,item,live,badge,add,visit,page,actions,
      tool:(...args)=>link(tools,...args),more:(...args)=>link(more,...args)};
    if(isDeck)deckAnswer(options);
    else if(key==='results')resultsAnswer(options);
    else if(key==='assets')assetsAnswer(options);
    else ledgerAnswer(options);
    if(!item.moreCounts)windowActions(options);
    if(ui.compare)content.prepend(deckChoices(ctx,ui,item,{live,badge,actions,tools,more}));
    return;
  }
  if(item.kind==='setting'){
    heading(item.title,item.plugin==='effects'?'effects':'cards');
    if(problem(item.plugin))return;
    const group=item.group;
    const category=group==='cards'?'game':'tools';
    const path=item.id==='combination'?'牌局 › 卡牌 › 卡牌组合查询':group==='cards'?'牌局 › 卡牌 › 显示与操作设置':group==='battle'?'工具 › 特效屏蔽 › 对局特效 › 详情':'工具 › 特效屏蔽 › 其他屏蔽';
    explain(path,'sq-path');
    explain(item.description);
    if(group==='cards'&&item.id!=='combination'&&!ctx.game.isInGame?.())explain('可先调整，进牌局后查看效果。','sq-note');
    const selector=item.id==='combination'?queryTarget:item.id==='columns'?'[aria-label="明牌大小"] button[aria-pressed="true"]':item.id==='opacity'?'[aria-label="明牌不透明度"] button[aria-pressed="true"]':group==='cards'?'[data-setting="'+item.id+'"]':'[data-effect="'+item.id+'"]';
    const detachable=addPart(ctx,ui,header,item.plugin,selector);
    const levels=item.id==='opacity'||item.id==='columns';
    let ready;
    const jump=add(item.id==='combination'?'定位到组合查询':'定位到设置',()=>{
      if(!ready||ready())visit(item.plugin,category,selector);
    },!detachable&&!levels&&item.id!=='reveals','focus');
    if(item.id==='combination')ready=waitForQuery(ctx,ui,content,[jump],detachable);
    // Reuse the cards plugin’s own sample table. Opening the guide never
    // applies the draft from search or changes the plugin's preferences.
    const guide=()=>{
      const selector='.sgs-card-settings button.sgs-card-guide-open[aria-haspopup="dialog"]';
      const target=visit('cards','game',selector);
      if(!target||target.disabled||page.owner!==info.owner()||!target.isConnected||target.textContent.trim()!=='明牌设置向导')return;
      ctx.navigation.release?.();
      target.click();
    };
    if(levels){
      levelPreview({ctx,page,ui,item,content,add,visit,explain});
      const open=button('用示例牌试调',guide,'sq-link','cards');
      open.setAttribute('aria-haspopup','dialog');
      content.append(open);
    } else if(['reveals','fourColors'].includes(item.id)){
      const open=add('明牌向导',guide,item.id==='reveals','cards');
      open.setAttribute('aria-haspopup','dialog');
    }
  }
}

function levelPreview({ctx,page,ui,item,content,add,visit,explain}) {
  const {el,button,valid}=ui;
  const settings=ctx.settings.namespace('cards');
  const size=item.id==='columns';
  const levels=size?[4,5,6,7,8]:[60,80,100],key=size?'revealColumns':'revealOpacity';
  const read=()=>{
    const value=settings.get(key);
    return levels.includes(value)?value:(size?7:80);
  };
  const label=value=>size?value+' 张':value+'%';
  const setting=size?'明牌每行':'明牌不透明度';
  let old=read();
  let draft=item.amount??old;
  if(settings.get('reveals',true)===false)explain('他人明牌已停用，仅调整档位不会重新开启。','sq-note');
  const summary=el('p','sq-preview'),segments=el('div','sq-levels');
  segments.setAttribute('role','group');
  segments.setAttribute('aria-label','预览'+setting);
  let confirm;
  function paint(){
    const changed=draft!==old;
    text(summary,changed?setting+' '+label(old)+' → '+label(draft):'当前 '+label(old)+' · 选档后需确认');
    for(const [i,b] of [...segments.children].entries())pressed(b,levels[i]===draft);
    selectionStop(segments);
    confirm?.remove();
    if(!changed)return;
    const expected=draft;
    const node=add('确认设为 '+label(expected),()=>{
      if(expected!==draft||!node.isConnected||!valid())return;
      if(read()!==old){
        old=draft=read();
        paint();
        ctx.shell.notify('原值已变，请重新核对后再确认。');
        return;
      }
      const value=size?'每行 '+label(expected):label(expected);
      const selector='[aria-label="'+item.title+'"] button[aria-label="'+value+'"]';
      const apply=target=>{
        if(!target||target.disabled||page.owner!==ctx.info.owner()||!target.isConnected||
          target.getAttribute('aria-label')!==value||read()!==old||
          !ctx.manager.list().some(p=>p.id==='cards'&&p.active&&!p.maintenance))return false;
        target.click();
        return read()===expected;
      };
      // Commit exactly one validated option through the native plugin. A
      // temporary view, if needed, must not displace the search or HUD.
      const saved=ctx.floating?.withPanel
        ?ui.stay(()=>ctx.floating.withPanel('cards','game',body=>valid()&&apply(body.querySelector(selector))))
        :apply(visit('cards','game',selector));
      if(!saved){ctx.shell.notify('未能保存，请在设置中检查。');return;}
      if(!valid())return;
      old=expected;
      text(summary,'当前 '+label(old)+' · 更改已保存');
      text(node,'已设为 '+label(old));
      node.classList.remove('sq-main');
      node.disabled=true;
    },true);
    confirm=node;
  }
  for(const level of levels){
    const option=button(size?String(level):label(level),()=>{draft=level;paint();},'sq-level');
    if(size)option.setAttribute('aria-label','每行 '+label(level));
    segments.append(option);
  }
  content.append(segments,summary);
  if(item.unsupported&&!item.cautious)explain('没有匹配的单一档位，请手动选择。','sq-caution');
  paint();
}

function resultsAnswer({ctx,item,live,badge,tool,page,valid,say,listen,el,drag}){
  const {info,reading}=ctx;
  const details=tool('战绩明细',()=>{
    if(!info.results(page.owner)){say('暂时无法打开，请确认账号与战绩插件状态。');return;}
    page.close(false);
  },'next');
  tool('刷新',()=>{update();say('已重新读取本机记录。');},'refresh');
  const grid=el('div','sq-cards'),summary=el('p'),note=el('p'),scope=el('p','sq-note',resultsScope);
  const cells=item.metrics.map(key=>{
    const cell=el('div','sq-count-cell'),value=el('strong');
    const id='results:'+key;
    cell.dataset.result=key;
    cell.toggleAttribute('data-first',item.directed||key==='rate');
    cell.append(el('span','',resultLabels[key]),value);
    grid.append(cell);
    return {id,cell,value};
  });
  const cols=cells.length===1?1:2;
  grid.style.setProperty('--sq-cols',String(cols));
  live.append(grid,summary,note,scope);
  let previous;
  function update(){
    const data=info.read('results');
    if(!valid())return;
    const ready=data.status==='ok';
    const signature=JSON.stringify([data.status,data.partial,data.played,data.wins,data.losses,data.draws,data.unknown,data.rate]);
    if(signature===previous)return;
    previous=signature;
    const view=reading('results',data);
    text(badge,ready?'本机 · '+data.played+' 场':'本机');
    details.hidden=!['ok','empty','incomplete'].includes(data.status);
    grid.hidden=!ready;
    summary.hidden=!ready||!item.directed;
    text(summary,summary.hidden?'':[data.wins+' 胜',data.losses+' 负',data.draws+' 平',data.unknown+' 未知'].join(' · '));
    const noRate=ready&&data.rate==null&&item.metrics.includes('rate');
    note.hidden=ready&&!data.partial&&!noRate;
    note.className=data.partial||['incomplete','error'].includes(data.status)?'sq-caution':'sq-note';
    text(note,!ready?view.note:(data.partial?'记录有缺口，仅计已有记录。':'')+(noRate?'暂无胜负，无法计算胜率。':''));
    const values=new Map(view.cells.map(value=>[value.id,value]));
    let wide=false;
    for(const {id,cell,value} of cells){
      const metric=values.get(id);
      text(value,metric?.value||'—');
      wide||=metric?.value.length>6;
      if(metric&&metric.value!=='—'&&drag)drag.assign(cell,id,'今日'+resultLabels[id.slice(8)]+' '+metric.value+' · '+metric.hint);
      else {
        drag?.remove(cell);
        const hint=metric?.hint||'';
        if(cell.title!==hint)cell.title=hint;
      }
    }
    const count=String(wide?1:cols);
    if(grid.style.getPropertyValue('--sq-cols')!==count)grid.style.setProperty('--sq-cols',count);
  }
  listen('results',update);
  update();
}

function ledgerAnswer({ctx,item,live,badge,tool,page,valid,say,listen,el,drag}) {
  const {info,reading}=ctx;
  const details=tool('追到明细',()=>{
    if(!info.details(page.owner)){say('暂时无法打开，请确认账号与账本状态。');return;}
    page.close(false);
  },'next');
  tool('刷新',()=>{info.refreshLedger?.(page.owner);update();say('已刷新本页显示。');},'refresh');
  const values=el('div','sq-money');
  const numbers=['支出','收入'].map((label,i)=>{
    const cell=el('div',i?'sq-income':'sq-expense'),amount=el('strong');
    cell.append(el('span','',label+' '),amount,el('span','',' 元宝'));
    values.append(cell);
    return amount;
  });
  const net=el('p','sq-net'),caption=el('p','sq-note'),note=el('p');
  live.append(values,net,caption,note);
  let previous;
  function update(){
    const data=info.read('ledger'),view=reading('ledger',data);
    if(!valid())return;
    const signature=JSON.stringify([view,data.status,data.partial,data.expense,data.income]);
    if(signature===previous)return;
    previous=signature;
    text(badge,view.label||'本号');
    details.hidden=!['ok','empty','incomplete'].includes(data.status);
    const ready=data.status==='ok';
    values.hidden=!ready;
    net.hidden=!ready||!item.net;
    for(const [i,value] of [data.expense,data.income].entries()){
      text(numbers[i],ready?String(value):'');
      drag?.assign(numbers[i].parentElement,ready&&Number.isFinite(value)?(i?'ledger:income':'ledger:expense'):undefined,
        '今日元宝'+(i?'收入':'支出')+' '+value+(data.partial?'，记录有缺口':''));
    }
    if(ready){
      const digits=Math.max(String(data.expense).length,String(data.income).length);
      values.toggleAttribute('data-long',digits>=6);
      values.toggleAttribute('data-wide',digits>=9);
      values.toggleAttribute('data-huge',digits>=12);
    }
    const delta=data.income-data.expense;
    text(net,net.hidden?'':'净变动 '+(delta>0?'+':'')+delta+' 元宝');
    text(caption,view.caption||'');
    caption.hidden=!view.caption;
    note.hidden=ready&&!data.partial;
    note.className=data.partial?'sq-caution':'sq-note';
    text(note,note.hidden?'':view.note||'');
  }
  listen('ledger',update);update();
}

function deckAnswer({ctx,item,live,badge,tool,visit,listen,el,valid,compare,drag}){
  const {info,reading}=ctx;
  let open=false,previous;
  const expand=tool('显示更多',()=>{open=!open;update();});
  const setting=tool('牌堆设置',()=>visit('cards','game','[data-setting="deck"]'));
  const prepare=tool('选下局关注牌',()=>openPrep(ctx));
  const short=label=>label.replace(/^[♠♥♣♦]\s*/,'');
  const grid=el('div','sq-cards'),note=el('p','sq-note'),waiting=el('p');
  const missing=el('p','sq-caution','— 表示本局牌表未找到该项，不能确认为零。');
  const partial=el('p','sq-caution','记录不全，≤ 表示未见张数上限。');
  live.append(grid,missing,partial,note,waiting);
  const cells=[];
  // Keep the grid, controls, and visible cells mounted when only a count
  // changes. Keep one keyboard stop per grid, even if its rows reorder.
  function writeRow(row,i,prefix,first){
    if(!cells[i]){
      const cell=el('div','sq-count-cell'),label=el('span'),count=el('strong'),total=el('small');
      cell.append(label,count,total);
      grid.append(cell);
      cells.push({cell,label,count,total});
    }
    const {cell,label,count,total}=cells[i];
    text(label,row.label);
    text(count,row.missing?'—':prefix+row.unseen);
    const hint=row.missing?'当前牌表中未找到 '+row.label:row.label+' · 开局 '+row.total+' 张';
    if(drag&&!row.missing&&Number.isFinite(row.unseen))drag.assign(cell,item.group+':'+row.label,
      row.label+' · 未见 '+prefix+row.unseen+' / '+row.total+' 张');
    else {
      drag?.remove(cell);
      if(cell.title!==hint)cell.title=hint;
    }
    cell.toggleAttribute('data-sub',!!row.subgroup);
    cell.toggleAttribute('data-red',/^[♥♦]/.test(row.label));
    cell.toggleAttribute('data-first',first);
    const showTotal=!!(row.total&&!row.missing&&item.wanted.length);
    total.hidden=!showTotal;
    text(total,showTotal?'开局 '+row.total:'');
  }
  function trim(size){
    while(cells.length>size){
      const {cell}=cells.pop();
      drag?.remove(cell);cell.remove();
    }
  }
  function update(){
    const data=info.read('deck',item.group);
    if(!valid())return;
    const lobby=data.status==='unknown'&&inLobby(info);
    const signature=JSON.stringify([open,lobby,data.status,data.complete,data.self,data.source,data.total,data.unseen,data.rows]);
    if(signature===previous)return;
    previous=signature;
    setting.hidden=data.status!=='disabled';
    prepare.hidden=!lobby;
    waiting.hidden=data.status!=='unknown';
    text(waiting,waiting.hidden?'':'可以先固定，收到本局牌表后自动更新。');
    grid.hidden=data.status!=='ok';
    if(grid.hidden){
      trim(0);
      missing.hidden=partial.hidden=expand.hidden=true;
      text(badge,'待确认');
      text(note,reading('deck',data,{group:item.group,favorites:[]}).note);
      return;
    }
    const source=data.self?(data.source==='both'?'合并':data.source+' 号'):'本号';
    const sorted=item.rank&&!item.wanted.length;
    const scope=!data.complete?'未见上限':sorted?(item.rank<0?'从多到少':'从少到多'):!compare?cardsLabel[item.group]:'';
    text(badge,scope?source+' · '+scope:source);
    const all=data.rows.slice();
    const pick=item.wanted;
    const col=item.group==='suit'?2:3;
    let rows;
    if(pick.length){
      rows=pick.map(name=>all.find(row=>short(row.label)===name)??{label:name,missing:true});
    } else {
      rows=all;
      if(item.rank)rows=rows.filter(row=>!row.subgroup).sort((a,b)=>item.rank*(a.unseen-b.unseen));
      else if(item.group==='name'){
        const order=row=>{const ix=cardPriorities.indexOf(row.label);return ix<0?100:ix;};
        rows.sort((a,b)=>order(a)-order(b));
      }
    }
    const longName=pick.length&&rows.some(row=>row.label.length>4);
    const columns=String(Math.min(rows.length||1,longName?2:col));
    if(grid.style.getPropertyValue('--sq-cols')!==columns)grid.style.setProperty('--sq-cols',columns);
    const limit=item.group==='name'?6:15;
    expand.hidden=rows.length<=limit;
    text(expand,open?'收起':'全部 '+rows.length+' 项');
    expand.setAttribute('aria-expanded',String(open));
    const prefix=data.complete?'':'≤';
    const visible=open?rows:rows.slice(0,limit);
    visible.forEach((row,i)=>writeRow(row,i,prefix,!!(sorted&&data.complete&&row.unseen===rows[0].unseen)));
    trim(visible.length);
    missing.hidden=!rows.some(r=>r.missing);
    partial.hidden=!!data.complete;
    text(note,'全局未见 '+prefix+data.unseen+' / '+data.total+'，可能含他人手牌。'+(rows.some(r=>r.subgroup)?'子类已计入总数。':''));
  }
  listen('deck',update);update();
}

function windowActions({ctx,item,add,valid,say,el,live,more,refresh,stay,temporary}) {
  const {separate,pin,desk,info}=ctx;
  const key=item.kind,corner=item.corner,layout=info.layouts.status();
  const locked=!!corner&&info.layouts.get(key).locked;
  if(locked)live.after(el('p','sq-note','位置已锁定。先在信息窗中解锁，即可移到'+corner.name+'角。'));
  add(corner&&!locked?'放到'+corner.name+'角':'固定到局内',()=>{
    if(!info.has(key))return;
    if(info.layouts.sync()||info.layouts.status().key!==layout.key||
      info.layouts.status().account!==layout.account||!!corner&&info.layouts.get(key).locked!==locked){
      refresh();ctx.shell.notify('布局已变化，请重新确认位置。');return;
    }
    if(stay(()=>pin(key,!locked&&corner?corner.point:undefined)))say(TITLES[key]+'已在局内显示。');
  },!item.separate&&(key!=='ledger'||!!corner),'pin');
  add('打开独立窗',async()=>{
    if(!info.has(key))return;
    const opened=await separate.open(key);
    if(!valid())return;
    say(opened?'已打开，可将窗口拖到副屏。':'请检查弹窗许可，或使用局内信息窗。');
  },item.separate&&!temporary,'pop');
  if(separate.canTop)more('置顶小窗',()=>separate.open(key,'top'));
  if(separate.native)more('移到下一屏',async()=>{
    if(!separate.has(key)&&!await separate.open(key))return;
    if(valid())await separate.move(key);
  });
  more('调整布局',()=>desk.open('widgets',{key,tab:'layout'}));
  if(item.separate&&!temporary)live.after(el('p','sq-note',separate.native?separate.hint:'独立窗可拖到副屏。浏览器不允许时会改为局内显示。'));
}

