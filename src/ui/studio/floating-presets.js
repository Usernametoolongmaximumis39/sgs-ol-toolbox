import {label,text as setText} from './controls.js';
import {lookup} from './parts-catalog.js';
import {readGroups,sameGroup} from './floating-tab-record.js';

const key='studio.floats';
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
const validParts=parts=>Array.isArray(parts)&&parts.length<=8&&new Set(parts).size===parts.length&&
  parts.every(value=>typeof value==='string'&&/^[a-z0-9.-]{1,90}$/.test(value));
// Views keep the plugin's native order. Adding the same controls in another
// sequence is already the same view, and use() intentionally leaves it alone.
const sameParts=(a=[],b=[])=>a.length===b.length&&a.every(key=>b.includes(key));

// Combinations hold presentation choices only. Keep other layout items and
// extensions intact. A future format remains visible but cannot be replaced.
export function readCombination(record){
  if(record===undefined)return [];
  if(!plain(record)||record.version!==1||!Array.isArray(record.rows))return null;
  const ids=new Set();
  for(const row of record.rows){
    if(!plain(row)||typeof row.id!=='string'||!row.id||ids.has(row.id)||
      typeof row.category!=='string'||!row.category||typeof row.minimized!=='boolean'||
      row.parts!==undefined&&!validParts(row.parts))return null;
    ids.add(row.id);
  }
  return readGroups(record)?record.rows:null;
}

export function writeCombination(record,entries,groups){
  const previous=readCombination(record);
  if(!previous)return null;
  const rows=entries.map(({id,category,minimized,parts})=>{
    const existing=previous.find(row=>row.id===id&&row.category===category);
    const row={...existing,id,category,minimized};
    if(parts?.length)row.parts=parts.slice();else delete row.parts;
    return row;
  });
  const next={...record,version:1,rows};
  if(groups!==undefined){
    if(!Array.isArray(groups))return null;
    if(groups.length)next.tabGroups={version:1,groups};
    else delete next.tabGroups;
    if(readGroups(next)?.length!==groups.length)return null;
  }
  return readCombination(next)?next:null;
}

export function mountCombinations(ctx,parent,api){
  const {ui,info,shell,manager}=ctx;
  const {layouts}=info;
  if(!layouts.extension||!layouts.saveExtension)return ()=>{};
  const {el,button,icon,glyph}=ui;
  const box=el('section','st-float-preset');
  box.setAttribute('aria-label','当前布局的面板组合');parent.append(box);
  let page='',expanded=false,prompt='',disposed=false,header,registryChanged,releaseSpace;
  const mark=(name,button)=>{button.dataset.floatPreset=name;return button;};
  function show(name,scroll=false){
    let node=box.querySelector('[data-float-preset="'+name+'"],[data-float-status="'+name+'"]');
    if(!node||node.disabled)node=box.querySelector('[data-float-preset=more]');
    if(!node&&!box.hidden){
      // A deleted combination has no menu to return to. Focus the region
      // only for this hand-off. A permanent focusable ancestor would make
      // WebKit scroll it into view between a button's press and release.
      box.tabIndex=-1;
      box.addEventListener('blur',()=>box.removeAttribute('tabindex'),{once:true});
      node=box;
    }
    node?.focus({preventScroll:true});
    if(scroll)node?.scrollIntoView?.({block:'nearest'});
  }
  function holdSpace(){
    // Unrelated packages can temporarily leave the list above this panel
    // while restarting. Keep its current extent until the user answers the
    // prompt. Otherwise the browser may clamp scrollTop even after the row
    // returns. The separate combinations tab has no list to reserve.
    const list=parent.previousElementSibling;
    if(releaseSpace||!list?.matches('.st-launch-list:not([hidden])'))return;
    const height=list.getBoundingClientRect().height;
    if(!height)return;
    const nav=parent.parentElement?.previousElementSibling;
    const previous=list.style.minHeight;
    list.style.minHeight=height+'px';
    const held=list.style.minHeight;
    const release=()=>{
      if(list.style.minHeight===held)list.style.minHeight=previous;
      nav?.removeEventListener('input',release,true);
      nav?.removeEventListener('click',release,true);
      ctx.win.removeEventListener('resize',release);
      releaseSpace=undefined;
    };
    nav?.addEventListener('input',release,true);
    nav?.addEventListener('click',release,true);
    ctx.win.addEventListener('resize',release);
    releaseSpace=release;
  }
  function change(open,confirm='',focus='more'){
    if(confirm)holdSpace();
    expanded=open;prompt=confirm;render();show(focus,true);
  }
  // Keep the header mounted while windows change. Temporarily emptying
  // this box can make WebKit clamp the surrounding list's scrollTop before
  // the next button is inserted. It also drops an in-flight pointer click.
  function controls(identity,saved){
    if(header?.identity===identity&&header.saved===saved)return header;
    const top=el('div','st-preset-head'),context=el('small');
    const next={identity,saved,top,context};
    if(saved){
      const caption=el('span');
      const open=mark('open',button('',()=>{if(header===next)next.open();}));
      const more=mark('more',icon('查看或编辑组合','more',()=>{if(header===next&&next.canAct(more))change(!expanded);}));
      more.setAttribute('aria-expanded','false');
      open.append(glyph('windows'),caption,context);
      top.append(open,more);
      Object.assign(next,{caption,primary:open,more});
    }else{
      const save=mark('save',button('',()=>{if(header===next)next.commit(save);}));
      save.append(glyph('pin'),el('span','','记住这组'),context);
      top.append(save);next.primary=save;
    }
    return header=next;
  }
  function present(top,body){
    if(box.firstElementChild!==top){
      if(body)box.replaceChildren(top,body);else box.replaceChildren(top);
    }else if(!body)top.nextElementSibling?.remove();
    else if(top.nextElementSibling)top.nextElementSibling.replaceWith(body);
    else box.append(body);
  }
  function applyView(row){
    const {id,category,minimized,parts=[]}=row;
    const frame=ctx.floating.frame(id);
    if(!frame||!api.has(id,category)||frame.owner!==info.owner())return;
    if(!sameParts(ctx.parts?.selected(id),parts)){
      // A mode-specific selector can disappear between opening the menu
      // and clicking it. Keep the old view intact if its replacement is gone.
      const valid=parts.every(key=>{
        const spec=lookup.get(key);
        return spec?.id===id&&frame.body.querySelector(spec.selector);
      });
      if(!valid||!ctx.parts?.use(id,parts)){
        shell.notify('当前玩法或插件版本暂不支持这个组件。');
        return;
      }
    }
    // A saved single-page view cannot fold a different live tab group.
    // Group-wide presentation is only restored by its dedicated action.
    const grouped=frame.host.hasAttribute('data-float-grouped');
    if(!grouped)frame.collapse(minimized,false);
    show('more');
    // Restore keyboard focus to the persistent menu button first. Focusing
    // the HUD also raises it, and could otherwise hide the view just applied.
    if(!frame.minimized)frame.focus(undefined,true);
  }
  function restore(rows,status,groups){
    // Recheck account and layout between panels. The next registered view can
    // synchronously trigger a registry or scene change.
    const missing=rows.filter(row=>!api.has(row.id));
    let count=0,skipped=0,full=0;
    const folded=new Set(),opened=new Set();
    const ready=missing.some(row=>api.canOpen(row.id,row.category));
    if(!ready){
      shell.notify(missing.length?'其余面板当前不可用。可展开组合查看原因。':'组合中的面板已全部打开。');
      return;
    }
    for(const row of missing){
      if(ctx.scope.closed||layouts.sync()||String(info.owner()||'')!==status.account||layouts.status().key!==status.key)return;
      if(api.has(row.id))continue;
      const outcome=api.restore(row);
      if(!outcome){skipped++;continue;}
      if(outcome==='full')full++;
      if(row.minimized)folded.add(row.id);
      opened.add(row.id);
      count++;
    }
    if(count&&!disposed&&box.isConnected){
      api.placeFolded(folded);
      for(const group of groups)if(group.pages.every(([id])=>opened.has(id)))api.tabs.restore(group);
      if(groups.length)api.recoverTitles(opened);
      api.keepControlsVisible();
    }
    if(skipped||full){
      const text=['打开了 '+count+' 个面板'];
      if(skipped)text.push('跳过 '+skipped+' 个暂不可用的面板');
      if(full)text.push(full+' 个组件已变更，改为显示完整插件');
      shell.notify(text.join('，')+'。');
    }
  }
  function render(){
    if(disposed)return;
    registryChanged=undefined;
    const status=layouts.status();
    const identity=JSON.stringify([status.account,status.key]);
    if(identity!==page){page=identity;expanded=false;prompt='';}
    const record=layouts.extension(key),rows=readCombination(record),entries=api.list();
    // Reuse the header during changes to live windows. A different saved
    // combination, even under the same account and layout key, is a new
    // click target. Do not retarget a pending press to that combination.
    const source=rows?JSON.stringify([identity,record]):'';
    const stale=header&&header.identity!==source;
    if(stale)prompt='';
    if(!prompt)releaseSpace?.();
    const focus=box.querySelector('button:focus')?.dataset.floatPreset;
    const previous=focus&&stale?'more':focus;
    box.hidden=!status.account||!entries.length&&rows?.length===0;
    if(box.hidden){header=undefined;box.replaceChildren();return;}
    if(!rows){
      header=undefined;
      box.replaceChildren(el('p','qd-small','其他版本的面板组合已保留。'));return;
    }
    const savedGroups=readGroups(record),liveGroups=api.tabs.snapshot();
    const canAct=button=>{
      if(disposed||!button.isConnected||!box.contains(button)||layouts.syncLatest())return false;
      const current=layouts.status();
      return current.key===status.key&&current.account===status.account&&String(info.owner()||'')===status.account;
    };
    const commit=(button,remove=false)=>{
      if(!canAct(button))return;
      const next=remove?undefined:writeCombination(record,entries,liveGroups);
      if(next===null||!layouts.saveExtension(key,next))return;
      if(!layouts.status().saved)shell.notify('这次组合调整只在本页生效。');
      change(false,'',remove?'save':'more');
    };
    const next=controls(source,!!rows.length);
    next.canAct=canAct;
    const {top,context,primary,more}=next;
    setText(context,status.name);
    if(context.title!==status.name)context.title=status.name;
    if(!rows.length){
      next.commit=commit;
      label(primary,'在“'+status.name+'”布局记住这组面板、页签和收起状态');
      present(top);
      if(previous)show(stale?'more':'save');
      return;
    }
    const missing=rows.filter(row=>!api.has(row.id));
    if(missing.length){
      // A panel can be registered after the plugin's enable notification.
      // Keep a disabled "open" button current without disturbing the live
      // menu or focus on unrelated registry churn.
      const signature=()=>{
        const all=new Map(manager.list().map(item=>[item.id,item]));
        return missing.map(row=>{
          const plugin=all.get(row.id);
          return api.canOpen(row.id,row.category)?'1':!plugin?'2':!plugin.enabled?'3':!plugin.active||plugin.maintenance?'4':'5';
        }).join('');
      };
      const previous=signature();
      registryChanged=()=>{if(signature()!==previous)render();};
    }
    const savedPages=new Set(savedGroups.flatMap(group=>group.pages.map(([id])=>id)));
    const mismatched=rows.filter(row=>entries.some(item=>row.id===item.id&&row.category===item.category&&
      (!item.pages&&!savedPages.has(row.id)&&item.minimized!==row.minimized||!sameParts(item.parts,row.parts))));
    const differentGroups=savedGroups.filter(group=>!['missing','same'].includes(api.tabs.status(group)));
    const ready=missing.some(row=>api.canOpen(row.id,row.category));
    next.open=()=>{
      if(!canAct(primary))return;
      if(ready)api.batch(()=>restore(rows,status,savedGroups));
      else if(mismatched.length)change(true,'','apply-0');
      else if(differentGroups.length)change(true,'','tabs-'+savedGroups.indexOf(differentGroups[0]));
    };
    const text=ready?'打开组合 · '+rows.length:mismatched.length?'视图不同 · '+mismatched.length:
      differentGroups.length?'页签不同 · '+differentGroups.length:
      !missing.length?'组合已打开':rows.length===missing.length?'组合暂不可用':'可用项已打开';
    setText(next.caption,text);
    const disabled=!ready&&!mismatched.length&&!differentGroups.length;
    if(primary.disabled!==disabled)primary.disabled=disabled;
    label(primary,status.name+' · '+(ready?'打开组合里尚未显示的面板':mismatched.length?'查看与当前组合不同的视图':text));
    if(more.getAttribute('aria-expanded')!==String(expanded)){
      label(more,expanded?'收起组合详情':'查看或编辑组合');
      more.setAttribute('aria-expanded',String(expanded));
    }
    if(!expanded){present(top);if(previous)show(previous);return;}
    const body=el('div','st-preset-details');
    const list=el('ul'),installed=new Map(manager.list().map(item=>[item.id,item]));
    for(const entry of rows){
      const {id,category,minimized,parts}=entry;
      const item=installed.get(id);
      const difference=mismatched.indexOf(entry);
      const state=difference>=0?'视图不同':api.has(id)?'已打开':!item?'未安装':!item.enabled?'已停用':!item.active||item.maintenance?'暂不可用':
        !api.canOpen(id,category)?'玩法不符':minimized?'收起显示':'展开显示';
      const partNames=parts?.map(key=>lookup.get(key)?.name||'未知组件').join('、');
      const row=el('li'),name=el('span','',(item?.name||id)+(partNames?' · '+partNames:''));
      name.title=name.textContent;
      row.append(name,el('small','',state));
      if(difference>=0){
        row.className='st-preset-different';
        const use=mark('apply-'+difference,button('使用本组视图',()=>{if(canAct(use))applyView(entry);}));
        use.dataset.floatPresetFor=id;
        const mode=ctx.floating.frame(id)?.host.hasAttribute('data-float-grouped')?'只换组件':minimized?'收起显示':'展开显示';
        label(use,'将'+name.textContent+'切换到本组视图，'+mode);
        row.append(el('small','',mode),use);
      }
      list.append(row);
    }
    body.append(list);
    for(const [index,group] of savedGroups.entries()){
      const row=el('div','st-preset-tab-group');
      const names=group.pages.map(([id])=>installed.get(id)?.name||id).join('、');
      const active=installed.get(group.active)?.name||group.active;
      const heading=el('span','','同窗 · '+names);
      heading.title=names+' · 停在'+active+(group.locked?' · 锁定':'');
      row.append(heading);
      const state=api.tabs.status(group);
      if(state==='ready'){
        const use=mark('tabs-'+index,button('恢复页签',()=>{
          if(!canAct(use)||!api.tabs.restore(group))return;
          show('more');api.keepControlsVisible();
        }));
        label(use,'恢复'+names+'的页签、位置和锁定状态，停在'+active);
        row.append(use);
      }else{
        const hint={missing:'未开齐',same:'已合并',locked:'请先解锁',conflict:'请先拆出'}[state];
        const status=el('small','',hint);status.dataset.floatStatus='tabs-'+index;status.tabIndex=-1;
        label(status,names+' · '+hint);row.append(status);
      }
      body.append(row);
    }
    if(differentGroups.length)body.append(el('p','qd-small','恢复页签会使用保存的窗口位置、大小和锁定状态。其他组中的页签请先拆出。'));
    body.append(el('p','qd-small',mismatched.length?'打开组合只补开缺少的面板。已有窗口可单独切换视图。':'只补开缺少的面板，已有面板保持不变。'));
    const actions=el('div','st-preset-actions');
    if(prompt){
      const remove=prompt==='delete';
      const confirm=mark('confirm',button(remove?'删除':'替换',()=>commit(confirm,remove)));
      confirm.dataset.kind=prompt;
      const cancel=mark('cancel',button('取消',()=>{if(box.contains(cancel))change(true,'',prompt);}));
      body.append(el('strong','',remove?'删除这个组合？':'替换为当前 '+entries.length+' 个面板？'));
      if(!remove&&liveGroups.length)body.append(el('p','qd-small','同时保存页签顺序、位置、大小和锁定状态。'));
      actions.append(cancel,confirm);
    }else{
      const different=savedGroups.length!==liveGroups.length||savedGroups.some(group=>!liveGroups.some(live=>sameGroup(group,live)))||
        rows.length!==entries.length||rows.some(row=>!entries.some(item=>
        item.id===row.id&&item.category===row.category&&item.minimized===row.minimized&&sameParts(item.parts,row.parts)));
      if(entries.length&&different){
        const replace=mark('replace',button('用当前面板替换',()=>{if(canAct(replace))change(true,'replace','cancel');}));
        actions.append(replace);
      }
      const drop=mark('delete',button('删除组合',()=>{if(canAct(drop))change(true,'delete','cancel');}));
      actions.append(drop);
    }
    body.append(actions);present(top,body);
    if(previous)show(previous);
  }
  box.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.isComposing||!expanded)return;
    e.preventDefault();e.stopPropagation();
    if(prompt)change(true,'',prompt);else change(false);
  });
  const refresh=()=>{prompt='';render();};
  const changed=()=>registryChanged?.();
  ctx.registryChanged?.add(changed);
  const stopWindows=api.subscribe(refresh);
  const stopParts=api.subscribeParts(refresh);
  const stopLayout=info.subscribe((_,reason)=>{
    // A ledger or results source may restart in the background. Only the
    // availability of missing rows can change here. Keep the actual button
    // held by the player when the saved record and current draft are intact.
    if(reason==='registered'||reason==='removed')changed();
    else if(['account','layout','scene','floats'].includes(reason))refresh();
  });
  render();
  return ()=>{disposed=true;releaseSpace?.();ctx.registryChanged?.delete(changed);stopWindows();stopLayout();stopParts?.();box.remove();};
}
