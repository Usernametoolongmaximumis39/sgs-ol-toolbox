import { createChatShortcuts } from './chat-shortcuts.js';
import { createLocalEmoji } from './emoji.js';
import { read } from '../../shared/info-runtime.js';
import { watchNativeWindowEvents } from '../../shared/window-cache.js';
import { watchQuickVoiceMute } from './quick-voice-mute.js';

const USER_LINK = 'ATtextNickname*&.!**.%#';
export const ROOM_LINK = 'sgs-social-room:';
export const DROP_NOTICE_FILTER = 'filterDropNotices';
const DROP_NOTICE_TEXT = /^(?:恭喜|【[^】]+】\s*从)[^。！？\n]*?(?:抽[中到出得]|开出|(?:抽奖|抽取|祈[愿福]|开[启箱包]|打开|招募|转生|幸运)[^。！？\n]*?(?:获得|赢得|得到)|活动中获得[^。！？\n]+[*×]\s*\d+)/;
// Native SysNews templates for event rewards, boxes and counted draws.
const DROP_NEWS_IDS = new Set([14, 15, 22, 33]);
const BOX_DROP_TYPES = new Set([1025, 1031]);
const SYSTEM_CHAT_CHANNEL = 1;
const RANK_WAIT_MS = 10000;
const DISCOVERY_INTERVAL = 1600;
const DROP_NOTICES = 2;
const escapeAttr = value => String(value).replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const decodeHTML = value => String(value).replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
// Laya HTMLDivElement.innerHTML is setter-only in the shipped engine.
const htmlOf = item => read(() => item.htmlTxt.innerHTML) ?? read(() => item.htmlTxt._innerHTML);
const USER_TAG = /<(?:a|font)\b[^>]*\bhref\s*=\s*(['"])(.*?)\1[^>]*>/gi;

export function chatFilterEnabled(ctx, key) {
  return ctx.settings?.get(key, true) !== false;
}

function plainChatText(text) {
  return typeof text === 'string' ? decodeHTML(text.replace(/<br\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, '')) : '';
}

function isDropNotice(data) {
  if (data?.ChannelNum !== SYSTEM_CHAT_CHANNEL) return false;
  if (BOX_DROP_TYPES.has(data.MsgType) || data.isNewNotice && DROP_NEWS_IDS.has(Number(data.msgId))) return true;
  const matches = text => DROP_NOTICE_TEXT.test(plainChatText(text).replace(/&nbsp;|@\{[^}]*\}/g, ' ').trimStart());
  return matches(data.chatMsg) || matches(read(() => data.MessageHtml));
}

function blockedChatFilters(data, enabled) { return enabled && isDropNotice(data) ? DROP_NOTICES : 0; }

function chatChannel(view) {
  if (view.destroyed || !view.msgContainer || view.msgContainer.destroyed || typeof view.onChatUpdateMsg !== 'function') return;
  const channel = read(() => view.GetCurrentShowChanel());
  return Number.isInteger(channel) ? channel : undefined;
}

function chatRows(container) {
  if (!container || container.destroyed) return [];
  // Laya.Panel's display children include its internal content sprite. The
  // public child API returns its message rows, including scrolled-out history.
  const count = container.numChildren;
  const children = typeof container.getChildAt === 'function' && Number.isInteger(count)
    ? Array.from({ length: count }, (_, index) => container.getChildAt(index))
    : Array.isArray(container._children) ? container._children : [];
  return children.filter(row => row?.chatData && !row.destroyed);
}

function watchChatMethod(scope, target, key, wrap) {
  let binding;
  function release() { binding?.release(); binding = undefined; }
  function sync() {
    if (binding?.method === target[key]) return;
    release();
    if (typeof target[key] !== 'function') return;
    let method;
    const off = scope.patch(target, key, original => {
      const replacement = wrap(original);
      return function (...args) {
        const ownsMethod = this === target && binding?.method === method && target[key] === method;
        return Reflect.apply(ownsMethod ? replacement : original, this, args);
      };
    });
    method = target[key];
    binding = { method, release: off };
  }
  return { sync, release };
}

function installDecreeEnhancements(ctx, view, enhance) {
  let banner, update;
  function syncBanner() {
    const current = view.superZhaolingUI;
    const next = current && !current.destroyed ? current : null;
    if (next !== banner) {
      update?.release();
      banner = next;
      update = banner && watchChatMethod(ctx.scope, banner, 'updateData', original => function (...args) {
        const count = this.itemUIs?.length ?? 0;
        const result = original.apply(this, args);
        if (Array.isArray(this.itemUIs)) for (const row of this.itemUIs.slice(count)) enhance(row);
        return result;
      });
    }
    update?.sync();
  }
  // Native arrival creates the banner and lays it out before inserting the row.
  const layout = watchChatMethod(ctx.scope, view, 'layoutSuperZhao', original => function (...args) {
    const result = original.apply(this, args);
    syncBanner();
    return result;
  });
  return {
    sync() { layout.sync(); syncBanner(); },
    release() { layout.release(); update?.release(); },
  };
}

function linkName(raw, html='', offset=0) {
  const href=decodeHTML(raw);if(!href.startsWith(USER_LINK))return '';
  try {
    const name=decodeURIComponent(href.slice(USER_LINK.length));
    // Native filterWordDeal can encode an already encoded nickname. Resolve a
    // second layer only if it equals the visible link text, preserving literal %.
    const displayed=decodeHTML(html.slice(offset,html.indexOf('</',offset)).replace(/<[^>]*>/g,''));
    if(name!==displayed&&/%[\da-f]{2}/i.test(name)){try{const decoded=decodeURIComponent(name);if(decoded===displayed)return decoded;}catch{}}
    return name;
  } catch { return ''; }
}

const SHORT_ROOM_CONTEXT = /抗金|暗流|国战|置顶|一轮|军|(?:^|[^a-z])(?:kj|m)(?![a-z])/i;

export function roomNumbers(text) {
  const raw = decodeHTML(String(text || ''));
  // Native shares/invitations are MsgType 1 too. SPLITE_SP separates their
  // action from opaque parameters (general, skin, player IDs, etc.), not rooms.
  // Face payloads use a separate native delimiter and are opaque as well.
  if (raw.includes('*&.!**.%#') || raw.includes('*&.!.%#')) return [];
  const plain = raw
    .replace(/<(a|font)\b[^>]*\bhref\s*=\s*(['"])[\s\S]*?\2[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/(?:[a-z][a-z\d+.-]*:\/\/|www\.)[^\s<>"'，。！？；、]+/gi, ' ')
    // The native SM.chatReg1 extracts inline faces such as #25 before rendering.
    .replace(/#[1-6]\d/g, ' ');
  const allowShort = SHORT_ROOM_CONTEXT.test(plain);
  return [...new Set([...plain.matchAll(/(?:^|[^\d])(\d{1,5})(?!\d)/g)]
    .map(match => match[1]).filter(value => Number(value) > 0 && (value.length >= 4 || allowShort)))].slice(0, 8);
}
export function roomTableId(room, mode, group) {
  if (!/^\d{1,5}$/.test(String(room)) || Number(room) < 1 || !Number.isInteger(mode) || mode < 1 || mode > 999
      || !Number.isInteger(group) || group < 1 || group > 999) return null;
  return (group * 1000 + mode) * 100000 + Number(room);
}
export function linkedNames(html) {
  const names = [];
  for (const match of String(html || '').matchAll(USER_TAG)) {
    const name=linkName(match[2],String(html),match.index+match[0].length);if(name && name.length<=128)names.push(name);
  }
  return [...new Set(names)];
}
export function officerIcon(level, config) {
  const n = Number(level);
  if (!Number.isInteger(n) || n < 1) return '';
  const row = (config?.root?.officer || config?.officer || []).find(row => Number(row.ID) === n);
  const big = Number(row?.Officerid);
  if (!Number.isInteger(big) || big < 1 || big > 255) return '';
  // Exact native OfficerManager.GetOfficerChatIcon rule, including level 9 variants.
  return `res/assets/chat/officer/${big === 9 ? `${big}_${n}` : big}.png`;
}
function chatIcons(names, data, { lookup, config, robotIcon = '', getOfficerIcon }) {
  const speaker = String(data.SpokerMan || '');
  const icons = new Map();
  for (const name of names) {
    const user = lookup?.(name);
    const uid = Number(user?.ClientId);
    const robot = Number.isSafeInteger(uid) && uid > 4000000000;
    const profileReady = user?.BaseInfoInit === true || user?.IsUseBaseDataFull;
    const cachedLevel = user?.BaseInfoInit === false && !profileReady ? undefined : user?.OfficerLevel;
    const speakerLevel = name === speaker ? data.OfficerLv : undefined;
    const level = Number(cachedLevel) > 0 ? cachedLevel : Number(speakerLevel) > 0 ? speakerLevel : profileReady ? 0 : undefined;
    const icon = robot ? robotIcon : getOfficerIcon ? getOfficerIcon(level) : officerIcon(level, config);
    if (icon) icons.set(name, icon);
  }
  return icons;
}
function applyChatIcons(original, data, icons) {
  let result = original;
  // Native speaker rank sits before MessageHtml, while system mentions have no
  // rank. Move only a rank we can replace, preserving VIP/channel icons.
  if (icons.has(String(data.SpokerMan || ''))) result = result.replace(/<img\b[^>]*\bsrc\s*=\s*(['"])res\/assets\/chat\/officer\/[^'"]+\1[^>]*\/?\s*>/gi, '');
  result = result.replace(USER_TAG, (tag, quote, raw, offset, full) => {
    const name=linkName(raw,full,offset+tag.length);if(!name)return tag;
    const icon = icons.get(name);
    return icon ? `<img style="height:15px;width:18px;" src='${escapeAttr(icon)}'/>${tag}` : tag;
  });
  // Ordinary chat only: no links inferred from system rewards, markup, item
  // shares, or invitation payloads. Each candidate remains an explicit click.
  if (Number(data.MsgType) === 1 && typeof data.chatMsg === 'string') {
    for (const room of roomNumbers(data.chatMsg)) result += ` <a href='${ROOM_LINK}${room}'><font color='#FFCA56'>进入${room}</font></a>`;
  }
  return result;
}
export function decorateChatHTML(html, data, options = {}) {
  const original = String(html || '');
  if (!data || !original || data.isBigFace) return original;
  return applyChatIcons(original, data, chatIcons(linkedNames(original), data, options));
}
function sameIcons(a, b) {
  if (!b || a.size !== b.size) return false;
  for (const [name, icon] of a) if (b.get(name) !== icon) return false;
  return true;
}

function roomController(ctx) {
  for (const event of ['ClientTableinfoRep', 'GsCModifyUserseatNtf', 'ClientSitdownRep']) {
    const value = ctx.native.manager('RoomControler', event, value => typeof value.SendJoinTable === 'function');
    if (value) return value;
  }
  return null;
}
function* displayedNodes(stage) {
  if (!stage) return;
  const queue = [stage], seen = new Set(queue);
  for (const node of queue) {
    if (node.destroyed) continue;
    yield node;
    // The row's HTML and images cannot contain any other native chat views.
    if (node.chatData && node.htmlTxt) continue;
    for (const key of ['_children', 'contains']) {
      const children = node[key];
      if (!Array.isArray(children)) continue;
      for (const child of children) {
        if (!child || seen.has(child)) continue;
        seen.add(child);
        queue.push(child);
      }
    }
  }
}
function visibleChatItem(item, stage, Laya, held) {
  if (item.displayedInStage === false) return false;
  const point = (node, x, y) => read(() => node.localToGlobal(Laya?.Point ? new Laya.Point(x, y) : { x, y }));
  const rect = (node, x, y, w, h) => {
    const a = point(node, x, y), b = point(node, x+w, y+h);
    if (!a || !b || ![a.x,a.y,b.x,b.y].every(Number.isFinite)) return null;
    return { left: Math.min(a.x,b.x), right: Math.max(a.x,b.x), top: Math.min(a.y,b.y), bottom: Math.max(a.y,b.y) };
  };
  let bounds = Number(item.width)>0 && Number(item.height)>0 ? rect(item,0,0,Number(item.width),Number(item.height)) : null;
  const seen = new Set();
  for (let node=item; node && !seen.has(node) && seen.size<64; node=node.parent) {
    seen.add(node);
    if (node.destroyed || node.alpha===0 || (!(node === item && held) && (node.visible===false || node._visible===false))) return false;
    const clip = node.scrollRect || node._scrollRect;
    const clipping = clip ? rect(node,clip.x,clip.y,clip.width,clip.height)
      : node===stage && Number(node.width)>0 && Number(node.height)>0 ? rect(node,0,0,node.width,node.height) : null;
    if (bounds && clipping) {
      bounds = { left:Math.max(bounds.left,clipping.left), right:Math.min(bounds.right,clipping.right),
        top:Math.max(bounds.top,clipping.top), bottom:Math.min(bounds.bottom,clipping.bottom) };
      if (bounds.right<=bounds.left || bounds.bottom<=bounds.top) return false;
    }
  }
  return true;
}
function robotDataURL(doc, color) {
  // A local, self-owned bitmap. No external asset or unofficial user metadata.
  return read(() => {
    const canvas = doc.createElement('canvas'); canvas.width = 36; canvas.height = 30;
    const g = canvas.getContext('2d'); g.scale(2, 2); g.strokeStyle = color; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(9, 1); g.lineTo(9, 4); g.stroke();
    g.strokeRect(3, 4, 12, 9); g.strokeRect(1, 7, 2, 4); g.strokeRect(15, 7, 2, 4);
    g.fillStyle = color; g.fillRect(5, 7, 2, 2); g.fillRect(11, 7, 2, 2); g.fillRect(6, 11, 6, 1);
    return canvas.toDataURL('image/png');
  }) || '';
}

export function createChatEnhancements(ctx) {
  const emoji = createLocalEmoji(ctx), shortcuts = createChatShortcuts(ctx);
  let stopped = false, who = '', config = null, configRequested = false, pending = null, submitUntil = 0;
  let configAttempts = 0, configRetryAt = 0, robotColor = '', robotIcon = '';
  let robotGeneration = 0;
  const readFilterFlags = () => chatFilterEnabled(ctx, DROP_NOTICE_FILTER) ? DROP_NOTICES : 0;
  let filterFlags = readFilterFlags();
  let rankWaits = new WeakMap(), rankWakeAt = Infinity, clearRankWake;
  const views = new Map(), items = new Map(), requested = new Set(), robotAssets = new Set();
  const rankAssets = new Map(); let nativeOfficer = null, rowsSeen;
  let priorStage, priorScene, discoveryAt = -Infinity, discoveryQueued = false;
  let discoveredViews = [], discoveredRows = [], emojiHosts = [];
  const discoveryCaller = {};
  let discoveryDispatcher, releaseSceneEvent, stopScene, poll;
  const bindWindows = watchNativeWindowEvents(ctx.scope, null, queueDiscovery);
  const quickVoiceMute = watchQuickVoiceMute(ctx);
  const now = () => typeof ctx.now === 'function' ? ctx.now() : Date.now();
  const active = () => !stopped && !ctx.scope.signal.aborted;
  const self = () => read(() => ctx.game.getSelf());
  const lookup = name => {
    const user = self();
    return name === user?.Nickname || name === user?.NickNameForLocal
      ? user : read(() => user.constructor.GetNameInstance(name));
  };
  function rankIcon(level){
    if (level === undefined) return null;
    if (level === 0) return '';
    let url=read(()=>nativeOfficer.GetOfficerChatIcon(Number(level)))||officerIcon(level,config);
    if(!/^res\/assets\/chat\/officer\/(?:\d+)(?:_\d+)?\.png$/.test(url))return nativeOfficer||config?'':null;
    const loader=ctx.window.Laya?.loader;
    if(typeof loader?.load!=='function'||typeof ctx.window.Laya?.Handler?.create!=='function')return url;
    const texture=read(()=>loader.getRes(url));
    if(texture&&read(()=>typeof texture.getIsReady==='function'?texture.getIsReady():true))return url;
    if(!rankAssets.has(url)){
      rankAssets.set(url,'loading');
      try{loader.load(url,ctx.window.Laya.Handler.create(null,value=>{
        if(!active())return;
        const ready=value||read(()=>loader.getRes(url));rankAssets.set(url,ready?'ready':'failed');
        if(!ready)ctx.reportError?.('聊天官阶图片加载失败：'+url);tick(false);
      }),null,ctx.window.Laya.Loader?.IMAGE||'image');}catch(error){rankAssets.set(url,'failed');ctx.reportError?.(error);}
    }
    return rankAssets.get(url) === 'failed' ? '' : null;
  }
  function wakeForRankDeadline(deadline) {
    if (deadline >= rankWakeAt) return;
    clearRankWake?.();
    rankWakeAt = deadline;
    const timer = setTimeout(() => {
      clearRankWake?.();
      tick(false);
    }, Math.max(0, deadline - now()));
    clearRankWake = ctx.scope.add(() => {
      clearTimeout(timer); clearRankWake = null; rankWakeAt = Infinity;
    });
  }
  let joinAttempt=null,passwordJob=null;
  function clearAttempt(){const attempt=joinAttempt;joinAttempt=null;attempt?.release?.();}
  function validJob(job){const c=context();return active()&&ctx.native.account().id===job.account&&c.rc===job.rc&&c.mode===job.mode&&c.group===job.group&&!Number(c.rc?.TableId)&&read(()=>ctx.game.getSnapshot().inGame)!==true;}
  function showPassword(job){
    const gateway=job.rc?.Ged;
    if(typeof gateway?._!=='function')return false;
    passwordJob=job;
    gateway._('ShowPwdWindow',job,function(password){
      if(passwordJob!==job||!validJob(job)||typeof password!=='string'||!password)return;
      passwordJob=null;submitUntil=now()+2000;
      // Same arguments as native HallListItem.joinTableWithPwd. Never save it.
      job.rc.SendJoinTable(job.table,job.mode,255,0,password,0,1);
    });
    return true;
  }
  function releaseAsset(asset) {
    const loader = ctx.window.Laya?.loader;
    if (!asset.released) {
      asset.released = true;
      // Blob URLs are unique to this runtime; never cancel shared data URLs.
      if (asset.unique) loader?.cancelLoadByUrl?.(asset.url);
      if (asset.unique) ctx.window.URL.revokeObjectURL(asset.url);
    }
    const texture = read(() => loader.getRes(asset.url));
    if (texture && (asset.unique || !asset.previous && texture === asset.texture)) loader?.clearRes?.(asset.url);
    robotAssets.delete(asset);
  }
  function releaseUnusedAssets() {
    for (const asset of [...robotAssets]) if (asset.generation !== robotGeneration && asset.url !== robotIcon && ![...items.values()].some(entry => entry.applied.includes(escapeAttr(asset.url)))) releaseAsset(asset);
  }
  function prepareRobot(color) {
    robotColor = color; robotIcon = '';
    let url = robotDataURL(ctx.document, color); const generation = ++robotGeneration;
    if (!url) return;
    const laya = ctx.window.Laya;
    let unique = false;
    if (ctx.window.URL?.createObjectURL && ctx.window.Blob && ctx.window.atob) {
      const bytes = Uint8Array.from(ctx.window.atob(url.split(',')[1]), char => char.charCodeAt(0));
      url = ctx.window.URL.createObjectURL(new ctx.window.Blob([bytes], { type: 'image/png' })); unique = true;
    }
    const asset = { url, unique, generation, previous: read(() => laya.loader.getRes(url)), texture: null, released: false };
    robotAssets.add(asset);
    // Native HTMLImageElement initially lays out an uncached data URL at zero
    // width and does not reliably relayout after its asynchronous load. Make
    // the texture ready before inserting the image into native HTML.
    if (typeof laya?.loader?.load === 'function' && typeof laya?.Handler?.create === 'function') {
      const ready = () => {
        asset.texture = read(() => laya.loader.getRes(url));
        if (!active() || generation !== robotGeneration || asset.released) { releaseAsset(asset); return; }
        robotIcon = url; tick(false);
      };
      try { laya.loader.load(url, laya.Handler.create(null, ready), null, laya.Loader?.IMAGE || 'image'); }
      catch (error) { releaseAsset(asset); ctx.reportError?.(error); }
    } else robotIcon = url;
  }
  function notify(text) { ctx.notify?.(text); }
  function context() {
    const scene = read(() => ctx.game.getScene()), list = read(() => scene.roomListView), rc = roomController(ctx);
    const gc = read(() => ctx.game.getClass('GameContext'));
    const encoded = Math.floor(Number(read(() => rc.TableId)) / 100000);
    const mode = Number(read(() => list.modeId) || read(() => gc.GetModeType()) || (encoded > 0 ? encoded % 1000 : 0));
    const group = Number(read(() => list.groupId) || read(() => gc.GetGroupID()) || (encoded > 0 ? Math.floor(encoded / 1000) : 0));
    return { scene, rc, mode, group, gc };
  }
  function submit(job, current) {
    if (!active() || ctx.native.account().id !== job.account || !current.rc) return false;
    const table = roomTableId(job.room, job.mode, job.group); if (table === null) return false;
    if (current.gc) {
      // Same values used by the old extension and native hall navigation.
      current.gc.ReqEnterModeID = current.gc.HallEnterModeID = job.mode;
      current.gc.ReqEnterGroupID = current.gc.HallEnterGroupID = job.group;
      current.gc.SetModeType?.(job.mode, job.group);
    }
    pending = null; submitUntil = now() + 2000;clearAttempt();passwordJob=null;
    job={...job,table,rc:current.rc};
    const hall=read(()=>current.scene.roomListView.hallManager)||ctx.native.manager('HallManager','ClientSearchTableRep',v=>typeof v.getTableInfoByID==='function');
    if(read(()=>hall.getTableInfoByID(table).HasPass)===true && showPassword(job))return true;
    // Unknown rooms are checked by the server. Only the password event for our
    // own empty-password attempt opens the input instead of the failure dialog.
    const releases=[];let sending=true;
    const attempt={job,until:now()+8000,release:()=>{for(const off of releases.splice(0).reverse())off();}};
    if(typeof current.rc.event==='function'&&typeof current.rc.Ged?._==='function'){
      joinAttempt=attempt;
      releases.push(ctx.scope.patch(current.rc,'event',original=>function(type,...args){
        if(type==='PASSWORD_ERROR_EVENT'&&joinAttempt===attempt&&validJob(job)&&now()<=attempt.until){clearAttempt();if(showPassword(job))return true;}
        return original.call(this,type,...args);
      }));
      releases.push(ctx.scope.patch(current.rc,'SendJoinTable',original=>function(...args){if(!sending)clearAttempt();return original.apply(this,args);}));
      for(const key of ['SendViewTable','SendLeaveTable'])if(typeof current.rc[key]==='function')releases.push(ctx.scope.patch(current.rc,key,original=>function(...args){clearAttempt();return original.apply(this,args);}));
    }
    try { current.rc.SendJoinTable(table, job.mode);sending=false;return true; }
    catch (error) { clearAttempt();ctx.reportError?.(error); return false; }
  }
  function requestEnterRoom(room) {
    if (!active() || pending || now() < submitUntil) return false;
    const c = context(), accountId = ctx.native.account().id;
    // SendLeaveTable sends a protocol directly. A live game must keep the
    // native surrender/leave confirmation and its mode-specific restrictions.
    const inGame = read(() => ctx.game.getSnapshot().inGame);
    if (inGame === true || Number(c.rc?.TableId) > 0 && inGame !== false) { notify('请先通过游戏原生操作退出对局，再点击进房'); return false; }
    if (!accountId || roomTableId(room, c.mode, c.group) === null || !c.rc) { notify('当前房间模式未知，暂不能一键进房'); return false; }
    if (read(() => c.rc.joinOrViewTable.Value)) return false;
    const job = { room: String(room), mode: c.mode, group: c.group, account: accountId, until: now() + 8000 };
    if (c.scene?.SceneName === 'HallScene' && !Number(c.rc.TableId)) return submit(job, c);
    if (Number(c.rc.TableId) > 0 && typeof c.rc.SendLeaveTable === 'function') {
      pending = job;
      try { c.rc.SendLeaveTable(1, true); return true; } catch (error) { pending = null; ctx.reportError?.(error); return false; }
    }
    notify('请返回大厅后点击进房'); return false;
  }
  function revealItem(item, entry) {
    if (!entry.held) return;
    entry.held = false;
    if (!item.destroyed) item.visible = true;
  }
  ctx.ui?.onOriginalScreenshot?.(tx => {
    const changed = new Set();
    for (const [item, entry] of items) {
      if (item.destroyed || item.chatData !== entry.data || item.htmlTxt?.destroyed ||
          htmlOf(item) !== entry.applied || !visibleChatItem(item, ctx.window.Laya?.stage, ctx.window.Laya, entry.held)) continue;
      if (entry.held) tx.set(item, 'visible', true);
      if (entry.base === entry.applied) continue;
      // HTMLDivElement has a setter-only innerHTML. Restore the exact string,
      // flushing only this element's pending draw, never the game timer queue.
      const text = item.htmlTxt, { width, height } = item;
      const paint = (html, size) => {
        text.innerHTML = html;
        text.layout?.();
        if (typeof text._updateGraphicWork === 'function') text.runCallLater?.(text._updateGraphicWork);
        item.Size?.(width, size ?? item.contextHeight);
      };
      tx.defer(() => { if (!item.destroyed && !text.destroyed) paint(entry.applied, height); });
      paint(entry.base);
      changed.add(item);
    }
    if (!changed.size) return;
    for (const view of views.keys()) {
      if (view.destroyed) continue;
      let delta = 0;
      for (const row of chatRows(view.msgContainer)) {
        if (delta && Number.isFinite(row.y)) tx.set(row, 'y', row.y + delta);
        if (changed.has(row)) delta += (Number(row.contextHeight) - items.get(row).height) || 0;
      }
    }
  });
  function removeItem(item) {
    const entry = items.get(item); if (!entry) return;
    revealItem(item, entry);
    items.delete(item); entry.release?.();
    if (!item.destroyed && item.chatData === entry.data && htmlOf(item) === entry.applied) {
      item.htmlTxt.innerHTML = entry.base;
      item.htmlTxt.layout?.();
      item.Size?.(item.width, item.contextHeight);
    }
  }
  function clear(restore = false) {
    rowsSeen = undefined; nativeOfficer = null;
    priorStage = priorScene = undefined;
    discoveryAt = -Infinity; discoveredViews = []; discoveredRows = []; emojiHosts = [];
    clearRankWake?.(); rankWaits = new WeakMap();
    clearAttempt();passwordJob=null;
    pending = null; requested.clear(); submitUntil = 0;
    for (const item of [...items.keys()]) removeItem(item);
    for (const view of views.keys()) {
      relayout(view);
      releaseChatView(view, restore);
    }
  }
  function enhance(item, lookupProfile = lookup, getRankIcon = rankIcon) {
    if (!item || item.destroyed) return false;
    let entry = items.get(item);
    if (entry && entry.data !== item.chatData) { removeItem(item); entry = undefined; }
    if (!item.htmlTxt || !item.chatData || typeof item.chatData !== 'object' || item.isBigFace
      || (item.visible === false && !entry?.held)) return false;
    const html = htmlOf(item); if (typeof html !== 'string') return false;
    if (!entry) {
      entry = { base: html, applied: html, names: linkedNames(html), data: item.chatData, release: null }; items.set(item, entry);
      if (typeof item.htmlTxt.event === 'function') entry.release = ctx.scope.patch(item.htmlTxt, 'event', original => function (type, value, ...args) {
        const href = typeof value === 'string' ? value : Array.isArray(value) ? value[0] : value?.href;
        if (active() && type === (ctx.window.Laya?.Event?.LINK || 'link') && typeof href === 'string' && href.startsWith(ROOM_LINK)) {
          const room = href.slice(ROOM_LINK.length);
          // Only links generated for the currently displayed message are actionable.
          if (roomNumbers(item.chatData?.chatMsg).includes(room) && Number(item.chatData?.MsgType) === 1) requestEnterRoom(room);
          return true;
        }
        return original.call(this, type, value, ...args);
      });
    }
    const changedBase = html !== entry.applied;
    if (changedBase) { entry.base = html; entry.names = linkedNames(html); }
    const data = entry.data;
    let rankPending = false;
    const icons = data.isBigFace ? new Map() : chatIcons(entry.names, data, { lookup: lookupProfile, robotIcon, getOfficerIcon(level) {
      const icon = getRankIcon(level);
      if (icon === null) rankPending = true;
      return icon;
    } });
    if (changedBase || !sameIcons(icons, entry.icons) || entry.message !== data.chatMsg || entry.type !== data.MsgType ||
        entry.speaker !== data.SpokerMan || entry.bigFace !== data.isBigFace) {
      entry.applied = data.isBigFace ? entry.base : applyChatIcons(entry.base, data, icons);
      entry.icons = icons; entry.message = data.chatMsg; entry.type = data.MsgType;
      entry.speaker = data.SpokerMan; entry.bigFace = data.isBigFace;
    }
    const changed = html !== entry.applied;
    if (changed) { item.htmlTxt.innerHTML = entry.applied; item.htmlTxt.layout?.(); }
    // HTML layout may also finish later (image/font/width changes). Do not
    // assume unchanged markup means unchanged height, or the next row overlaps.
    const height=Number(item.contextHeight),resized=Number.isFinite(height)&&entry.height!==height;
    if(changed||resized){item.Size?.(item.width,item.contextHeight);entry.height=height;}
    const deadline = rankWaits.get(entry.data) ?? now() + RANK_WAIT_MS;
    if (rankPending && deadline > now()) {
      if (!entry.held) { entry.held = true; item.visible = false; }
      rankWaits.set(entry.data, deadline);
      wakeForRankDeadline(deadline);
    } else {
      rankWaits.set(entry.data, 0);
      revealItem(item, entry);
    }
    return changed||resized;
  }
  function enhanceNewRow(item) {
    if (active() && ctx.native.account().id === who) enhance(item);
  }
  function relayout(view, rows = chatRows(view.msgContainer)) {
    if (view.destroyed || !rows.length) return;
    const container = view.msgContainer, bar = container.vScrollBar;
    const atBottom = bar && Number.isFinite(bar.max) && Number.isFinite(bar.value) && bar.value >= bar.max - 2;
    let y = 0;
    for (const row of rows) { row.y = y; y += Number(row.height) || 0; }
    container.refresh?.(); container.UpdateDrawContent?.();
    if (atBottom) view.refreshMsgSize?.(true);
  }
  function bindDiscoveryEvents(dispatcher) {
    bindWindows(dispatcher);
    if (dispatcher === discoveryDispatcher) return;
    releaseSceneEvent?.();
    releaseSceneEvent = undefined;
    discoveryDispatcher = dispatcher;
    if (typeof dispatcher?.on !== 'function' || typeof dispatcher.off !== 'function') return;
    read(() => {
      dispatcher.on('EXECUTE_SWITCH_SCENE', discoveryCaller, queueDiscovery);
      releaseSceneEvent = ctx.scope.add(() => read(() => dispatcher.off('EXECUTE_SWITCH_SCENE', discoveryCaller, queueDiscovery)));
    });
  }
  function queueDiscovery() {
    if (discoveryQueued || !active()) return;
    discoveryQueued = true;
    ctx.scope.timeout(() => { discoveryQueued = false; tick(); }, 0);
  }
  function discover(stage, scene, force) {
    if (force || stage !== priorStage || scene !== priorScene || now() - discoveryAt >= DISCOVERY_INTERVAL) {
      priorStage = stage; priorScene = scene; discoveryAt = now();
      discoveredViews = []; discoveredRows = []; emojiHosts = [];
      for (const node of displayedNodes(stage)) {
        if (typeof node.showBigFaceUI === 'function' || node.bigFaceUI || node.emojiItems) emojiHosts.push(node);
        if (views.has(node) || typeof node.getHtmlBase === 'function' && node.msgContainer) discoveredViews.push(node);
        if (node.chatData && node.htmlTxt && typeof node.linkHandler === 'function') {
          discoveredRows.push({ node, hadParent: !!node.parent });
        }
      }
    }
    // displayedInStage tracks attachment. A hidden chat can still receive messages.
    discoveredViews = discoveredViews.filter(view => !view.destroyed && view.displayedInStage !== false);
    discoveredRows = discoveredRows.filter(({ node, hadParent }) =>
      !node.destroyed && (!hadParent || node.parent) && node.displayedInStage !== false);
    return new Set([read(() => scene.chatViewUI), read(() => scene.roomListView.chatViewUI), ...discoveredViews]);
  }
  function watchChatView(view) {
    const omitted = new Map();
    const factory = watchChatMethod(ctx.scope, view, 'getHtmlBase', original => function (data, ...args) {
      const channel = filterFlags && active() ? chatChannel(view) : undefined;
      const blocked = channel === undefined ? 0 : blockedChatFilters(data, filterFlags);
      if (blocked) {
        omitted.set(channel, (omitted.get(channel) ?? 0) | blocked);
        return null;
      }
      const row = original.call(this, data, ...args);
      enhanceNewRow(row);
      return row;
    });
    const decrees = installDecreeEnhancements(ctx, view, enhanceNewRow);
    const state = { omitted, factory, decrees, lastRebuild: null };
    views.set(view, state);
    return state;
  }
  function refreshChat(view, channel) {
    try { view.onChatUpdateMsg(channel); return true; }
    catch (error) { ctx.reportError?.(error); return false; }
  }
  function releaseChatView(view, restore) {
    const { omitted, factory, decrees } = views.get(view);
    views.delete(view);
    factory.release();
    decrees.release();
    if (!restore) return;
    const channel = chatChannel(view);
    // A cached view must be usable even when it next mounts with the plugin off.
    if (omitted.has(channel)) refreshChat(view, channel);
  }
  function reconcileHistory(view, state, rows, filteredRows) {
    const channel = chatChannel(view);
    if (channel === undefined) return false;
    const container = view.msgContainer;
    const cached = Array.isArray(container.contains) ? container.contains : [];
    const blocked = new Map();
    if (filterFlags) {
      for (const row of [...rows, ...cached]) {
        if (row?.destroyed || !blockedChatFilters(row?.chatData, filterFlags)) continue;
        blocked.set(row, row.chatData);
        filteredRows.set(row, row.chatData);
        removeItem(row);
      }
    }
    const omitted = state.omitted.get(channel) ?? 0;
    if (!blocked.size && !(omitted & ~filterFlags)) { state.lastRebuild = null; return false; }
    const previous = state.lastRebuild;
    // A view that has not finished native initialization can ignore a refresh.
    // Avoid clearing or trying to redraw the same unchanged projection on every tick.
    if (previous?.container === container && previous.channel === channel && previous.scene === priorScene &&
        previous.flags === filterFlags && previous.factory === view.getHtmlBase && previous.refresh === view.onChatUpdateMsg &&
        previous.count === blocked.size && [...blocked].every(([row, data]) => previous.rows.get(row) === data)) return false;
    state.lastRebuild = { container, channel, scene: priorScene, flags: filterFlags, factory: view.getHtmlBase,
      refresh: view.onChatUpdateMsg, count: blocked.size, rows: new WeakMap(blocked) };
    state.omitted.delete(channel);
    if (refreshChat(view, channel)) return true;
    if (omitted) state.omitted.set(channel, (state.omitted.get(channel) ?? 0) | omitted);
    return false;
  }
  function tick(forceDiscovery = true) {
    if (!active()) return;
    quickVoiceMute.refresh();
    const accountId = ctx.native.account().id;
    if (accountId !== who) { shortcuts.reset(); emoji.reset(); clear(!accountId); who = accountId; }
    if (!who) return;
    nativeOfficer=null;
    for(const event of ['ClientOfficerInfoRep','ClientOfficerUpgradeRep','ClientOfficerSimpleInfoRep']){
      nativeOfficer=ctx.native.manager('OfficerManager',event,v=>typeof v.GetOfficerChatIcon==='function');if(nativeOfficer)break;
    }
    if(joinAttempt&&(!validJob(joinAttempt.job)||now()>joinAttempt.until))clearAttempt();
    if(passwordJob&&!validJob(passwordJob))passwordJob=null;
    const color = ctx.themes?.current?.tokens?.text || '#e8ddc7';
    if (color !== robotColor) prepareRobot(color);
    if (!nativeOfficer && !configRequested && now() >= configRetryAt && configAttempts < 3) {
      config = read(() => ctx.game.getConfigData('h5_officer')) || config;
      if (!config && typeof ctx.game.loadConfigData === 'function') {
        configRequested = true; configAttempts++;
        Promise.resolve().then(() => active() ? ctx.game.loadConfigData('h5_officer') : null).then(value => { if (active()) config = value; }, error => {
          if (active()) { configRequested = false; configRetryAt = now() + 10000; ctx.reportError?.(error); }
        });
      }
    }
    if (pending) {
      if (pending.account !== who || now() > pending.until) { pending = null; notify('进房等待超时，结果未知，请核对当前房间'); }
      else {
        const c = context();
        if (c.mode > 0 && c.group > 0 && (c.mode !== pending.mode || c.group !== pending.group)) pending = null;
        else if (c.scene?.SceneName === 'HallScene' && !Number(c.rc?.TableId)) submit(pending, c);
      }
    }
    const stage = ctx.window.Laya?.stage, scene = read(() => ctx.game.getScene());
    bindDiscoveryEvents(stage ? read(() => ctx.game.getDispatcher?.()) ?? null : null);
    const candidates = discover(stage, scene, forceDiscovery);
    shortcuts.tick(read(() => scene.chatViewUI));
    try { emoji.tick([...candidates, ...emojiHosts]); } catch (error) { ctx.reportError?.(error); }
    const liveViews = new Map(), liveItems = new Set(), changedItems = new Set(), filteredRows = new Map();
    const profiles = new Map(), rankIcons = new Map();
    const lookupProfile = name => {
      if (!profiles.has(name)) profiles.set(name, lookup(name));
      return profiles.get(name);
    };
    const getRankIcon = level => {
      if (!rankIcons.has(level)) rankIcons.set(level, rankIcon(level));
      return rankIcons.get(level);
    };
    filterFlags = readFilterFlags();
    for (const view of candidates) {
      if (!view || view.destroyed) continue;
      let state = views.get(view);
      if (!state) {
        if (typeof view.getHtmlBase !== 'function' || !view.msgContainer) continue;
        state = watchChatView(view);
      }
      state.factory.sync();
      state.decrees.sync();
      let rows = chatRows(view.msgContainer);
      if (reconcileHistory(view, state, rows, filteredRows)) rows = chatRows(view.msgContainer);
      liveViews.set(view, rows);
    }
    for (const view of views.keys()) if (!liveViews.has(view)) releaseChatView(view, true);

    function syncItem(item) {
      if (!item?.chatData || item.destroyed || filteredRows.get(item) === item.chatData || liveItems.has(item)) return;
      liveItems.add(item);
      if (enhance(item, lookupProfile, getRankIcon)) changedItems.add(item);
    }
    for (const { node } of discoveredRows) syncItem(node);
    for (const [view, rows] of liveViews) {
      for (const row of rows.slice(0, 256)) syncItem(row);
      const decreeRows = view.superZhaolingUI?.itemUIs;
      if (Array.isArray(decreeRows)) for (const row of decreeRows) syncItem(row);
      if (rows.some(row => changedItems.has(row))) relayout(view, rows);
    }
    for (const item of [...items.keys()]) if (!liveItems.has(item)) removeItem(item);
    rowsSeen = liveItems.size;
    releaseUnusedAssets();
    // The native menu requests detail info even for a cached nickname. A cached
    // ClientId/default OfficerLevel is not proof that its profile was loaded.
    // Newest visible messages first; enqueue the whole viewport in one pass.
    // Native SendUserDetailReq still owns network pacing and per-name cooldown.
    {
      const ctor = self()?.constructor;
      if (typeof ctor?.SendUserDetailReq === 'function' || typeof ctor?.SendUserBaseInfo === 'function') {
        const trimRequests = requested.size > 512;
        const visibleNames = new Set();
        for (const item of [...liveItems].reverse()) {
          const entry = items.get(item);
          if (!entry?.names.length || !trimRequests && entry.names.every(name => requested.has(name))) continue;
          if (!visibleChatItem(item, stage, ctx.window.Laya, entry.held)) continue;
          for (let i = entry.names.length - 1; i >= 0; i--) visibleNames.add(entry.names[i]);
        }
        // Bound memory without letting old/offscreen history exhaust a lifetime quota.
        if(requested.size>512)for(const name of requested)if(!visibleNames.has(name))requested.delete(name);
        for (const name of visibleNames) {
          if (!active() || ctx.native.account().id!==who) break;
          if(requested.has(name)||name===self()?.Nickname||name===self()?.NickNameForLocal)continue;
          requested.add(name);
          try {
            if(!lookupProfile(name)&&typeof ctor.CreateNickNameInstance==='function'&&typeof ctor.SetInstance==='function')ctor.SetInstance(ctor.CreateNickNameInstance(name));
            if(typeof ctor.SendUserDetailReq==='function')ctor.SendUserDetailReq(name,false);
            else ctor.SendUserBaseInfo(name);
          } catch (error) { ctx.reportError?.(error); }
        }
      }
    }
  }
  function getDiagnostics() {
    if (rowsSeen === undefined) return {};
    const names = new Set([...items.values()].flatMap(entry => entry.names));
    return { rows: rowsSeen, links: names.size, profiles: [...names].filter(name => Number(lookup(name)?.OfficerLevel) > 0).length,
      nativeOfficer: Boolean(nativeOfficer), config: Boolean(config),
      inserted: [...items.values()].reduce((n, e) => n + (e.applied.match(/res\/assets\/chat\/officer\//g) || []).length, 0),
      loading: [...rankAssets.values()].filter(v => v === 'loading').length, failed: [...rankAssets.values()].filter(v => v === 'failed').length };
  }
  function dispose() {
    if (stopped) return;
    stopped = true;
    clearInterval(poll);
    stopScene?.();
    bindDiscoveryEvents(null);
    shortcuts.reset();
    quickVoiceMute.dispose();
    clear(!!who && ctx.native.account().id === who);
    robotGeneration++; robotIcon = '';
    for (const asset of [...robotAssets]) releaseAsset(asset);
  }
  stopScene = ctx.game.onSceneChange && ctx.scope.add(ctx.game.onSceneChange(queueDiscovery));
  ctx.scope.add(dispose);
  poll = ctx.scope.interval(() => tick(false), 400);
  tick();
  return { tick, dispose, requestEnterRoom, getDiagnostics };
}
