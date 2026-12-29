import { field } from '../../shared/info-runtime.js';
import { DEFAULT_NATIVE_PALETTE } from '../../ui/native-theme.js';
import { ResourceScope } from '../../core/resources.js';
import { userId, normalizeRecord, normalizeDeletions, applyManualDeletions, captureFriends, pinnedFirst } from './model.js';
const read = fn => { try { return fn(); } catch { return undefined; } };
const FRIEND_LIST = 'FsCAddFriendsNtf';
const FRIEND_UPDATE = 'FsCUpdateUserfriendinfoNtf';
const USER_BASE_INFO = ['ClientUserbaseinfoRep', 'decodeClientUserBaseInfoRep', '21405', '180053'];
const IDLE_REFRESH_MS = 2000;
// These are display-tree fields used by native Laya and the client's DrawSprite.
export function socialNodes(stage) {
  const queue = stage ? [stage] : [], seen = new Set(), result = [];
  for (let i = 0; i < queue.length && i < 2048; i++) {
    const n = queue[i]; if (!n || n.destroyed || seen.has(n)) continue;
    seen.add(n); result.push(n);
    for (const key of ['_children', 'contains']) if (Array.isArray(n[key])) queue.push(...n[key].slice(0, Math.max(0,2048-queue.length)));
  }
  return result;
}
export function friendManager(ctx, nodes) {
  const proxy = read(() => ctx.game.getServerProxy());
  for (const event of [FRIEND_LIST, FRIEND_UPDATE]) {
    const h = read(() => proxy._events[event]);
    for (const e of Array.isArray(h) ? h : [h]) {
      const c = e?.caller;
      if (typeof c?.GetGoodFriendsList === 'function' && typeof c?.GetFriendArrBygroupID === 'function') return c;
    }
  }
  return nodes.find(n => typeof n.manager?.GetGoodFriendsList === 'function' && Array.isArray(n.goodFriendsList))?.manager || null;
}
export function createFriendManagement(ctx, banner = null) {
  const root = new ResourceScope(); ctx.scope.add(() => root.dispose());
  let account = null, record = normalizeRecord(null), manager = null, child = new ResourceScope(), nativeSort;
  let storageError = null, storageReadable = true;
  const deletionListeners = new Set(), pendingDeletions = new Map();
  let manualDeletions = [], listStamp = new Map(), listSince = 0;
  let rows = new Map(), menus = new Map(), menuHosts=new Map(), requested = new Set(), lastSave = 0, refresh = false;
  let nextPriorityRequest = 0;
  let lastStage, lastScene, nextIdleRefresh = 0, waitingRequests = false;
  const currentId = () => userId(ctx.native.account().id);
  const ctor = () => read(() => ctx.game.getSelf().constructor);
  function dataFor(f) { const u=read(() => f.userData); return userId(read(()=>u.ClientId)) ? u : read(() => ctor().GetNameInstance(f.FriendNickname)); }
  function idFor(f) { return userId(read(() => dataFor(f).ClientId)); }
  function save(key, value, success, retry, companion) {
    if (!account || currentId() !== account || root.signal.aborted || !storageReadable) return false;
    const owner = account, name = key + owner, active = child;
    const current = () => !active.closed && !root.closed && owner === account && currentId() === owner;
    function failed(error) {
      storageError = String(error?.message || error);
      ctx.reportError?.(error);
    }
    try {
      let write;
      if (companion) write = ctx.storage.setRecords([[name, value], ['friends:' + owner, companion]]);
      else {
        ctx.storage.set(name, value);
        write = ctx.storage.whenSaved?.(name);
      }
      storageError = null;
      if (write) write.then(() => { if (current()) success?.(); }, error => {
        retry?.();
        if (!current()) return;
        reset(owner);
        failed(error);
      });
      else success?.();
      return true;
    } catch (error) { failed(error); return false; }
  }
  const persist = candidate => save('friends:', candidate);
  function restoreOrder(){for(const n of socialNodes(ctx.window.Laya?.stage))if(Array.isArray(n.goodFriendsList)&&typeof n.itemResizeHandler==='function'&&typeof manager?.sortFriend==='function'){n.goodFriendsList.sort((a,b)=>manager.sortFriend(a.data,b.data));n.itemResizeHandler();}}
  function reset(next) {
    banner?.clear();
    listStamp.clear(); listSince = 0; nextPriorityRequest = 0;
    nextIdleRefresh = 0; waitingRequests = false;
    record.pins=[]; child.dispose(); restoreOrder(); child = new ResourceScope(); rows = new Map(); menus = new Map(); manager = null; requested.clear(); lastSave = 0;
    menuHosts = new Map(); account = next; storageError = null; storageReadable = true;
    record = normalizeRecord(null); manualDeletions = [];
    try {
      if (next) {
        manualDeletions = normalizeDeletions(ctx.storage.get('friend-deletions:' + next));
        record = applyManualDeletions(normalizeRecord(ctx.storage.get('friends:' + next)), manualDeletions);
      }
    } catch (error) { storageReadable = false; storageError = String(error?.message || error); ctx.reportError?.(error); }
    refresh = true;
  }
  function rememberDeletion(id, name) {
    const pending = pendingDeletions.get(account) ?? [];
    if (pending.some(row => id ? row.id === id : row.name === name)) return;
    pendingDeletions.set(account, [...pending, { id, name, at: Date.now() }]);
    if (id) for (const listener of deletionListeners) listener(id);
    flushDeleted();
  }
  function flushDeleted() {
    const owner = account, pending = pendingDeletions.get(owner);
    if (!pending) return true;
    const combined = normalizeDeletions([...manualDeletions.filter(row => !pending.some(entry =>
      row.id === entry.id && row.name === entry.name && row.at === entry.at)), ...pending]);
    const candidate = applyManualDeletions(normalizeRecord(record), combined);
    const atomic = ctx.storage.records && ctx.storage.setRecords;
    // Older cores use the deletion log to recover a failed snapshot write.
    if (!save('friend-deletions:', combined, null, () => {
      pendingDeletions.set(owner, pending.concat(pendingDeletions.get(owner) || []));
    }, atomic ? candidate : undefined)) return false;
    manualDeletions = combined;
    if (!atomic && !persist(candidate)) return false;
    record = candidate; pendingDeletions.delete(account); refresh = true; return true;
  }
  function togglePin(id) {
    id = userId(id); if (!account || currentId() !== account || !id || !record.friends[id]) return false;
    const candidate={...record,pins:record.pins.includes(id) ? record.pins.filter(x => x !== id) : [...record.pins, id]}; if(!persist(candidate))return false; record=candidate; refresh = true; tick(); return true;
  }
  function decorateRow(row, refreshed = false) {
    const state = rows.get(row); if (!state || row.destroyed) return;
    const pinned = row.data?.GroupID===1 && record.pins.includes(idFor(row.data));
    const wasPinned=state.pin.visible; state.pin.visible = pinned;
    if(!pinned && wasPinned)read(()=>row.updateVipCrown());
    if (pinned) {
      if (refreshed || !wasPinned || state.data !== row.data) {
        state.data = row.data;
        state.icon = row.vipIcon.visible;
        state.sprite = row.vipSprite.visible;
      }
      state.pin.x = row.vipIcon.x; state.pin.y = row.vipIcon.y;
      row.vipIcon.visible = false; row.vipSprite.visible = true;
    }
  }
  function bindRow(row) {
    if (rows.has(row) || !row.vipIcon || !row.vipSprite || typeof ctx.window.Laya?.Sprite !== 'function') return;
    const owned=new ResourceScope(), release=child.add(()=>owned.dispose());
    const pin = new ctx.window.Laya.Sprite(); pin.mouseEnabled = false; pin.size(18,18);
    const paint = (p=DEFAULT_NATIVE_PALETTE) => {if(pin.destroyed)return;pin.graphics.clear?.();pin.graphics.drawLines(0,0,[5,1,13,1,11,6,14,9,4,9,7,6,5,1],p.accent,1.5);pin.graphics.drawLine(9,9,9,16,p.accent,1.5);};
    if(ctx.ui?.nativeTheme?.watch)owned.add(ctx.ui.nativeTheme.watch(paint,{target:pin}));else paint();
    row.addChild(pin); rows.set(row,{pin,release});
    for (const key of ['updateVipCrown','updateGameStatus','initData']) if (typeof row[key] === 'function') owned.patch(row,key,original => function(...args) { const value=original.apply(this,args); decorateRow(this, key === 'updateVipCrown'); return value; });
    owned.add(() => { rows.delete(row); pin.destroy(true); if (!row.destroyed) { read(() => row.updateVipCrown()); read(() => row.updateGameStatus()); } });
    decorateRow(row);
  }
  function menuTarget(menu) {
    if (![5,503].includes(menu.useType)) return null;
    const f = read(() => manager.GetFriendByNickName(menu.userName));
    return f?.GroupID===1 ? idFor(f) : null;
  }
  function bindMenu(menu) {
    if (menus.has(menu)) return;
    const owned=new ResourceScope(), release=child.add(()=>owned.dispose());
    const button = menu.getBtn('置顶好友'); button.visible = false;
    // A menu first found by polling may already be painted. Wait for its next
    // native ShowOptMenu instead of growing and relocating that visible menu.
    let opening=typeof menu.ShowOptMenu!=='function';
    if(typeof menu.ShowOptMenu==='function')owned.patch(menu,'ShowOptMenu',original=>function(...args){opening=true;return original.apply(this,args);});
    const click = () => { const id=menuTarget(menu); if(id && togglePin(id)) { read(() => menu.removeSelf()); } };
    // getBtn installs the native catch-all click handler. Our button owns its click.
    button.off('click',menu,menu.btnClickHandler); button.off('mouseover',menu,menu.btnOverHandler);
    button.on('click',menu,click); menus.set(menu,{button,release,layout:menu.layoutBtn});
    const update = () => {
      const id=menuTarget(menu); button.visible=opening&&[5,503].includes(menu.useType);
      button.enabled=Boolean(id&&record.friends[id]);
      menu.showBtnList=menu.showBtnList.filter(b=>b!==button);
      if(button.visible) { const label=record.pins.includes(id)?'取消置顶':'置顶好友'; if(button.label!==label)button.label=label; menu.showBtnList.unshift(button); }
    };
    owned.patch(menu,'layoutBtn',original=>function(...args){ update(); return original.apply(this,args); });
    owned.add(()=>{
      menus.delete(menu);button.off('click',menu,click);
      menu.showBtnList=menu.showBtnList.filter(b=>b!==button);menu.allBtnList=menu.allBtnList.filter(b=>b!==button);
      // Native getBtn returns an EO flat button, not a Laya Sprite. Its text
      // commands belong to menu.graphics and only removeDrawChild clears them.
      if(typeof menu.removeDrawChild==='function')menu.removeDrawChild(button,true);
      else { button.removeSelf?.();button.destroy?.(true); }
      if(!menu.destroyed)read(()=>menu.layoutBtn());
    });
    if(typeof menu.ShowOptMenu!=='function')read(()=>menu.layoutBtn());
  }
  function bindMenuHost(host){
    if(menuHosts.has(host))return;
    // Native ShowUserOptMenu adds optMenu before positioning and ShowOptMenu.
    // Install on that exact instance at addChild, before the first visible frame.
    const release=child.patch(host,'addChild',original=>function(node,...args){
      if(node===this.optMenu&&typeof node?.ShowOptMenu==='function'&&typeof node?.getBtn==='function')bindMenu(node);
      return original.call(this,node,...args);
    });menuHosts.set(host,release);
  }

  root.add(ctx.ui?.onOriginalScreenshot?.(tx => {
    for (const [menu, { button, layout }] of menus) {
      if (menu.destroyed || !button.visible || !menu.showBtnList.includes(button)) continue;
      tx.hide(button);
      const list = menu.showBtnList, { x, y } = menu;
      tx.defer(() => {
        if (menu.destroyed) return;
        menu.showBtnList = list;
        layout.call(menu);
        if (x != null) menu.x = x;
        if (y != null) menu.y = y;
      });
      menu.showBtnList = list.filter(item => item !== button);
      layout.call(menu);
    }
    if (!record.pins.length) return;
    for (const [row, state] of rows) {
      if (row.destroyed || !state.pin.visible || row.data !== state.data) continue;
      tx.hide(state.pin);
      tx.set(row.vipIcon, 'visible', state.icon);
      tx.set(row.vipSprite, 'visible', state.sprite);
    }
    if (!nativeSort || !manager) return;
    for (const view of socialNodes(ctx.window.Laya?.stage)) {
      const list = view.goodFriendsList;
      if (!Array.isArray(list) || !list.length || !Number.isFinite(list[0]?.y) || !Number.isFinite(view.gap)) continue;
      // Restore row positions only. Do not replace, sort or refresh the live friend model.
      let y = list[0].y;
      for (const row of [...list].sort((a,b) => nativeSort.call(manager, a.data, b.data))) {
        tx.set(row, 'y', y);
        y += row.height + view.gap;
      }
    }
  }));

  function requestFriendInfo(unresolved, knownIds, background, now) {
    if (!unresolved.size) return;
    const User = ctor();
    if (typeof User?.SendUserBaseInfo !== 'function') return;
    const priority = new Set();
    for (const id of record.pins) {
      const name = record.friends[id]?.name;
      // A saved name only prioritizes an existing list entry. Sorting and
      // persistent records still require the ClientId from the native cache.
      if (unresolved.has(name) && !knownIds.has(id)) priority.add(name);
    }
    if (priority.size && now < nextPriorityRequest) return;
    const names = priority.size ? [...priority].slice(0, 5) : background ? [unresolved.values().next().value] : [];
    if (priority.size) nextPriorityRequest = now + 800; // Native queue drains five requests every 800 ms.
    for (const name of names) {
      requested.add(name);
      read(() => User.SendUserBaseInfo(name));
    }
  }

  function syncFriends(background, scheduled = false) {
    if(root.signal.aborted) return;
    const next=currentId(); if(next!==account)reset(next); if(!account)return;
    const stage = ctx.window.Laya?.stage, scene = read(() => ctx.game.getScene());
    const knownManager = friendManager(ctx, []), now = Date.now();
    if (scheduled && stage === lastStage && scene === lastScene && (!knownManager || knownManager === manager) &&
        !rows.size && !menus.size && !waitingRequests && !pendingDeletions.has(account) && now < nextIdleRefresh) return;
    lastStage = stage; lastScene = scene; nextIdleRefresh = now + IDLE_REFRESH_MS;
    const nodes = socialNodes(stage), live = new Set(nodes), found = knownManager || friendManager(ctx, nodes);
    // The native prompt layer removes itself from stage when empty. Its
    // existing dispatcher subscriptions still identify it before the first click.
    const dispatcher = scene?.ged;
    for(const event of ['SHOW_TEXT_PROMPT','SHOW_COMFIRM_TIPS_EVENT']){
      const handlers=read(()=>dispatcher._events[event]);
      for(const handler of Array.isArray(handlers)?handlers:[handlers]){
        const host=handler?.caller;
        if(host&&!host.destroyed&&typeof host.ShowUserOptMenu==='function'&&typeof host.ResetOptMenuPos==='function'&&typeof host.addChild==='function'&&!live.has(host)){nodes.push(host);live.add(host);}
      }
    }
    for(const [row,state] of rows)if(!live.has(row))state.release();
    for(const [menu,state] of menus)if(!live.has(menu))state.release();
    for(const [host,release] of menuHosts)if(!live.has(host)){release();menuHosts.delete(host);}
    for(const node of nodes)if(typeof node.ShowUserOptMenu==='function'&&typeof node.ResetOptMenuPos==='function'&&typeof node.addChild==='function')bindMenuHost(node);
    if(found && found!==manager) {
      manager=found;
      nativeSort = typeof manager.sortFriend === 'function' ? manager.sortFriend : null;
      listStamp.clear(); listSince = now;
      if (typeof manager.friendListResponse === 'function') child.patch(manager, 'friendListResponse', original => function(...args) {
        listSince = Date.now(); return original.apply(this, args);
      });
      // Native success callback runs only for this client's successful operations.
      // Capture the stable ID before the native handler removes the friend.
      if (typeof manager.operatorFriendSuccess === 'function') child.patch(manager, 'operatorFriendSuccess', original => function(packet, ...args) {
        const name = packet?.FriendName;
        if (packet?.Type !== 2 || packet.GroupID !== 1 || typeof name !== 'string' || !name || name.length > 128 || currentId() !== account) {
          return original.call(this, packet, ...args);
        }
        const owner = account, friend = read(() => this.GetFriendByNickName(name));
        const id = idFor(friend) || Object.keys(record.friends).find(id => record.friends[id].name === name) || null;
        const alreadyDeleted = !friend && !id && manualDeletions.some(row => row.name === name);
        const value = original.call(this, packet, ...args);
        if (!alreadyDeleted && account === owner && currentId() === owner && !root.signal.aborted) rememberDeletion(id, name);
        return value;
      });
      // Use the manager comparator for the exact native GOODFRIENDS constant,
      // avoiding reliance on its numeric value when GetFriendArr is invoked.
      if (typeof manager.sortFriend === 'function') child.patch(manager, 'sortFriend', original => function(a, b) {
        if (record.pins.length) {
          const x = a?.GroupID === 1 && record.pins.includes(idFor(a));
          const y = b?.GroupID === 1 && record.pins.includes(idFor(b));
          if (x !== y && currentId() === account) return Number(y) - Number(x);
        }
        return original.call(this, a, b);
      });
      refresh=true;
    }
    const list=read(()=>manager.GetGoodFriendsList());
    waitingRequests = false;
    if(Array.isArray(list)) {
      if (!flushDeleted()) return;
      const namesById = new Map(), stamp = new Map(), unresolved = new Set();
      let resolved = 0;
      for(const f of list) {
        const id=idFor(f), name=f.FriendNickname;
        const key = (id ?? '') + '\0' + (typeof name === 'string' ? name : '');
        stamp.set(key, (stamp.get(key) || 0) + 1);
        if (id) {
          resolved++;
          // The native list is keyed by nickname and can contain both names for one ID.
          namesById.set(id, namesById.has(id) && namesById.get(id) !== name ? null : name);
        }
        else if(typeof name==='string' && name && !requested.has(name)) unresolved.add(name);
      }
      requestFriendInfo(unresolved, new Set(namesById.keys()), background, now);
      waitingRequests = [...unresolved].some(name => !requested.has(name));
      if (stamp.size !== listStamp.size || [...stamp].some(([key, count]) => listStamp.get(key) !== count)) {
        listStamp = stamp; listSince = now;
      }
      // Friend pages arrive incrementally; never infer absence from unresolved IDs
      // or from the manager's initial empty list before its first response.
      const complete = manager?.firstPageCome === true && resolved === list.length && now - listSince >= 5000;
      const missing = complete ? Object.entries(record.friends).filter(([id, f]) => !namesById.has(id) && !f.missingAt) : [];
      const known = [];
      for (const [id, name] of namesById) {
        if (typeof name !== 'string' || !name || name.length > 128 || (!complete && record.friends[id]?.missingAt)) continue;
        known.push({ id, name });
      }
      if (missing.length || known.length && (now - lastSave >= 60000 ||
          known.some(f => record.friends[f.id]?.name !== f.name || record.friends[f.id]?.missingAt))) {
        const captured = captureFriends(record, known, now);
        for (const [id] of missing) if (captured.record.friends[id]) captured.record.friends[id].missingAt = now;
        if (save('friends:', captured.record, () => {
          const show = message => banner ? banner.showMessage(message) : ctx.notify?.(message);
          if(captured.changes.length) show(captured.changes.length+'位好友可能改名，前往好友与聊天查看');
          if (missing.length) {
            const messages = missing.map(([id, f]) => `好友「${f.name}」（ID：${id}）消失了，可能你将其删除了或者被删除。`);
            if (banner) messages.forEach(show); else show(messages.join('\n'));
          }
        })) {
          record = captured.record; lastSave = now; refresh = true;
        }
      }
    }
    for(const node of nodes) {
      if(node.data?.GroupID===1 && node.data?.FriendNickname && node.vipIcon && node.vipSprite) {
        if (rows.has(node)) decorateRow(node);
        else bindRow(node);
      }
      if(typeof node.updateOptMenu==='function' && typeof node.layoutBtn==='function' && typeof node.getBtn==='function' && Array.isArray(node.showBtnList)&&Array.isArray(node.allBtnList))bindMenu(node);
      if(Array.isArray(node.goodFriendsList) && typeof node.itemResizeHandler==='function') {
        const nativeOrder=[...node.goodFriendsList];if(typeof manager?.sortFriend==='function')nativeOrder.sort((a,b)=>manager.sortFriend(a.data,b.data));
        const ordered=pinnedFirst(nativeOrder,record.pins,row=>idFor(row.data));
        if(ordered.some((r,i)=>r!==node.goodFriendsList[i])) {node.goodFriendsList.splice(0,node.goodFriendsList.length,...ordered);node.itemResizeHandler();}
      }
    }
    if(refresh){for(const menu of menus.keys())if(menu.parent)read(()=>menu.layoutBtn());refresh=false;}
  }
  const tick = () => syncFriends(true);
  root.add(()=>{record.pins=[];child.dispose();restoreOrder();account=null;record=normalizeRecord(null);});
  const projectPinnedProfile = packet => {
    if (!record.pins.length) return null;
    const id = userId(field(packet, 'clientID') ?? field(packet, 'nickname_usertempid')
      ?? read(() => packet.Protocol.Data.ProtoObj.nickname_usertempid));
    return record.pins.includes(id) ? true : null;
  };
  ctx.native.observe({
    [FRIEND_LIST]: () => true,
    [FRIEND_UPDATE]: () => true,
    ...Object.fromEntries(USER_BASE_INFO.map(type => [type, projectPinnedProfile])),
  }, type => {
    if (type === FRIEND_LIST) listSince = Date.now();
    syncFriends(false);
  }, undefined, { scope: root });
  root.interval(() => syncFriends(true, true), 500); tick();
  root.add(() => deletionListeners.clear());
  return {tick,dispose:()=>root.dispose(),getRecord:()=>structuredClone({...record,manualDeletions,accountId:account,savedAt:lastSave,error:storageError}),togglePin,
    // Internal read-only views avoid copying the full history on every timer tick.
    current: () => record, status: () => storageError,
    reload: () => reset(currentId()),
    onDeleted(listener) { deletionListeners.add(listener); return () => deletionListeners.delete(listener); }};
}
