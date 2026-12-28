// A detached part may replace a disclosure with its own title. Aim at its
// first visible content in that case rather than a hidden summary.
const alert='.sgs-ledger > details.alert-settings';
const support='[data-play-assist] details.pa-support';
const query='details.sgs-card-query-section';
const summary=(section,inline)=>section+':not([data-st-inline]) > summary,'+section+'[data-st-inline] '+inline;
export const queryTarget=summary(query,'.sgs-card-query select[aria-label="按牌名筛选"]');
const targets={
  'cards.pile':'.sgs-card-deck-header > h3',
  'cards.reveal':'[data-setting="reveals"]',
  'ledger.balance':'.sgs-ledger > .assets .asset-head',
  'ledger.alert':summary(alert,'> p.muted'),
  'ledger.wishes':'.sgs-ledger > h3',
  'effects.others':'.sgs-effects > fieldset:has([data-effect="ads"]) > legend',
  'social.notices':'.sgs-social .social-filters .social-filter input[role="switch"]',
  'social.bubbles':'[data-panel-id="social:bubbles"] .sgs-chat-bubbles > label input[role="switch"]',
  'play-assist.help':summary(support,'> p'),
  'play-assist.skills':'[data-play-assist] .pa-heading',
  'backgrounds.global':'[data-sgs-backgrounds] .bg-global input[role="switch"]',
  'backgrounds.mode':'[data-sgs-backgrounds] [aria-label="背景播放"] button[aria-pressed="true"]',
  'recharge.expiry':'[data-sgs-recharge] > label input[aria-label$="到期提醒"]'
};

export function partTarget(entry,item,info){
  if(entry.key==='recharge.expiry'&&item.month)
    return '[data-sgs-recharge] > label input[aria-label$="月卡到期提醒"]';
  if(entry.key==='ledger.alert'&&item.asset&&info.has('assets')){
    const data=info.read('assets'),name=item.asset==='玉玺碎片'?'传世玉玺':item.asset;
    const rows=data?.status==='ok'&&data.items?.filter(row=>row.name===name);
    const id=rows?.length===1&&rows[0].id;
    // Only a unique identifier from the current ledger may name a field.
    // Versions predating row ids and duplicate names keep the whole form.
    if(Number.isSafeInteger(id)&&id>0){
      const row='.threshold[data-asset-id="'+id+'"] .threshold-caption';
      return alert+' '+row+','+summary(alert+':not(:has('+row+'))','> p.muted');
    }
  }
  return targets[entry.key]||entry.selector;
}

export function balanceTarget(id){
  if(!Number.isSafeInteger(id)||id<=0)return targets['ledger.balance'];
  const row='[data-asset-balance="'+id+'"]';
  return '.sgs-ledger > .assets '+row+',.sgs-ledger > .assets:not(:has('+row+')) .asset-head';
}

// Focus a heading or readout without leaving a new stop in the tab order.
// Only these two native disclosures are stateless. The card query, in
// particular, remembers its own open state and must stay as the user left it.
function land(ctx,target,remount=false) {
  if(!target?.isConnected||target.disabled||target.closest('[hidden],[data-st-omit]'))return;
  const details=target.closest('details.alert-settings,details.pa-support');
  if(details&&!details.open)details.open=true;
  const root=target.getRootNode();
  if(root.activeElement!==target){
    if(target.tabIndex<0&&!target.hasAttribute('tabindex')){
      const undo=()=>{
        target.removeEventListener('blur',undo);
        if(target.getAttribute('tabindex')==='-1')target.removeAttribute('tabindex');
      };
      target.tabIndex=-1;
      target.addEventListener('blur',undo,{once:true});
      target.focus({preventScroll:true});
      if(root.activeElement!==target)undo();
    }else target.focus({preventScroll:true});
  }
  if(remount)target.scrollIntoView?.({block:'center'});
  const area=target.closest('main.content,.st-float-content');
  if(!area)return;
  align(target,area);
  // Some panels apply the active theme or finish a local read in a
  // microtask. Correct the geometry before the first paint, never later
  // and never once the player has moved focus or started scrolling.
  const {win,scope,desk,info}=ctx;
  const owner=info.owner(),scene=info.layouts.status().environment,scroll=area.scrollTop;
  const frame=win.requestAnimationFrame(()=>{
    if(!scope.closed&&target.isConnected&&root.activeElement===target&&area.scrollTop===scroll&&
      !desk.active()&&info.owner()===owner&&info.layouts.status().environment===scene)align(target,area);
  });
  return ()=>win.cancelAnimationFrame(frame);
}

function align(target,area){
  const bounds=area.getBoundingClientRect();
  const pinned=area.querySelector(area.hasAttribute('data-plan-pinned')?'.st-picker':'.plugin-header.is-pinned,:scope > .management-tabs');
  const top=Math.max(bounds.top,pinned?.getBoundingClientRect().bottom||0)+5;
  const bottom=bounds.bottom-5;
  let box=target.getBoundingClientRect();
  if(bottom<=top||!box.height)return;
  const label=target.closest('label')?.getBoundingClientRect();
  if(label&&label.height<=bottom-top)box=label;
  const header=target.closest('details.alert-settings')?.querySelector('summary')||
    target.closest('.asset')?.querySelector('.asset-head');
  const context=header?.getBoundingClientRect();
  if(context?.height&&box.bottom-context.top<=bottom-top){
    area.scrollTop+=context.top-top;
    return;
  }
  // Reserve the space below a section title for the content it introduces.
  // A setting that the shell has already brought into view stays put.
  const heading=target.matches('h3,legend,.pa-heading,.pa-support>summary,[data-reward-exclusions],.st-accordion');
  if(heading||box.height>=bottom-top)area.scrollTop+=box.top-top;
  else if(box.top<top)area.scrollTop+=box.top-top;
  else if(box.bottom>bottom)area.scrollTop+=box.bottom-bottom;
}

// Reveal only the requested built-in section. Focus its heading or group,
// never an update button, installation link, file picker or live switch.
export function visitManagement(ctx,item,tab){
  const {shell,manage}=ctx;
  const {target,section}=item;
  const nav=shell.shadow.querySelector('[data-category="manage"]');
  if(!nav||nav.disabled)return;
  nav.click();
  const entry=[...shell.shadow.querySelectorAll('.management-tabs [data-management-tab]')]
    .find(node=>node.dataset.managementTab===target);
  if(!entry||entry.disabled){shell.notify('当前版本没有可用的「'+tab+'」入口。');return;}
  entry.click();
  if(!section)return;
  let destination;
  if(target==='market')destination=manage.openMarketSection?.(section);
  if(target==='settings')destination=manage.openPreference?.(section);
  if(target==='appearance'){
    const toggle=[...shell.shadow.querySelectorAll('.plugin-toggle[aria-controls]')]
      .find(node=>node.getAttribute('aria-controls')===section);
    if(toggle&&toggle.getAttribute('aria-current')!=='true')toggle.click();
    destination=shell.shadow.getElementById(section);
  }
  if(!destination?.isConnected||destination.closest('[hidden]')){
    shell.notify('当前版本没有可用的「'+item.title+'」入口。');return;
  }
  destination.setAttribute('data-quick-target','');
  keepDestination(ctx,null,section,destination);
}

// The marketplace can refresh several panel registrations while the player is
// navigating. Preserve only the requested, short-lived focus cue. Never click
// the destination control or call showPlugin a second time.
export function keepDestination(ctx,id,selector,initial) {
  const {shell,win,desk,scope,info,navigation}=ctx;
  navigation.release?.();
  if(!initial||!selector)return;
  const root=initial.getRootNode(),floating=root!==shell.shadow;
  if(floating&&root.host?.dataset.floatId!==id)return;
  const content=root.querySelector(floating?'.st-float-content':'main.content');
  if(!content?.contains(initial))return;
  // The floating window has its own shadow tree and does not remount with
  // the main page. Give it only the brief focus cue, never the search UI.
  const style=floating?ctx.ui.el('style','',navigation.cue):null;
  if(style)root.append(style);
  let cancelLayout=land(ctx,initial);
  const owner=info.owner(),scene=info.layouts.status().environment;
  let target=initial,timer;
  const watched=['pointerdown','keydown','wheel','touchstart'];
  const observer=floating||!win.MutationObserver?null:new win.MutationObserver(()=>{
    if(target.isConnected)return;
    if(scope.closed||owner!==info.owner()||scene!==info.layouts.status().environment||
       desk.active()||shell.host.hasAttribute('data-collapsed')||shell.host.hasAttribute('data-edge-hidden'))return stop();
    let body,replacement;
    if(!id){
      // A catalog response can replace the entire market while it is
      // opening. Reacquire the same group only, never replay its action.
      replacement=[...content.querySelectorAll('[data-search-section]')].find(node=>node.dataset.searchSection===selector);
    }else{
      const group=[...content.children].find(n=>n.dataset.pluginGroup===id);
      body=group?.querySelector('.plugin-body');
      if(!body||body.hidden||group.classList.contains('st-background'))return stop();
      replacement=body.querySelector(selector);
    }
    if(!replacement||replacement.disabled)return stop();
    if(id==='cards'){
      const details=replacement.closest('details.sgs-card-settings');
      if(details)details.open=true;
    } else if(id==='effects'&&replacement.closest('.effects-detail-grid')?.hidden){
      // Sole exception: the plugin's own harmless disclosure, not the switch.
      body.querySelector('[data-effects-details][aria-expanded="false"]')?.click();
    }
    if(!replacement.isConnected||replacement.closest('[hidden]'))return stop();
    target=replacement;
    target.setAttribute('data-quick-target','');
    cancelLayout?.();
    cancelLayout=land(ctx,target,true);
  });
  function stop(){
    cancelLayout?.();
    observer?.disconnect();
    style?.remove();
    win.removeEventListener('blur',stop);
    for(const type of watched)win.removeEventListener(type,stop,true);
    win.clearTimeout(timer);
    target.removeAttribute('data-quick-target');
    if(navigation.release===stop)navigation.release=null;
  }
  navigation.release=stop;
  observer?.observe(content,{childList:true});
  // Chromium also blurs the focused element during remount. Only a window
  // blur means the user really left this context.
  win.addEventListener('blur',stop);
  for(const type of watched)win.addEventListener(type,stop,{capture:true,passive:true});
  timer=win.setTimeout(stop,3500);
}
