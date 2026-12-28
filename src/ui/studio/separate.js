import {TITLES} from './layouts.js';
import {renderDocument} from './reading.js';

export function viewport(win) {
  const view = win.visualViewport;
  return {width:view?.width || win.innerWidth, height:view?.height || win.innerHeight,
    x:view?.offsetLeft || 0, y:view?.offsetTop || 0};
}

export function separateWindows({win, scope, info, themes, shell, getView, changed,prepareDeck, microclient}) {
  const windows = new Map();
  const native = microclient && typeof win.__SGS_TOOLBOX_INFO_WINDOW__ === 'function';
  const pip = !microclient && typeof win.documentPictureInPicture?.requestWindow === 'function';
  const request = async args => win.__SGS_TOOLBOX_INFO_WINDOW__(args);
  const active = entry => !scope.closed && entry.account === info.owner() && windows.get(entry.key) === entry;
  function close(key, entry = windows.get(key)) {
    if (!entry || entry.closed) return;
    entry.closed = true;
    if (entry.id) request({action:'close', id:entry.id, key}).catch(() => {});
    try { entry.render?.clear?.(); } catch {}
    try { entry.target?.close(); } catch {}
    if (windows.get(key) === entry) {
      windows.delete(key);
      changed(key);
    }
  }
  function closeAll() {
    for (const key of [...windows.keys()]) close(key);
  }
  function frame(value) {
    return {value, colors:themes.current?.tokens, size:parseInt(shell.host.style.getPropertyValue('--sgs-font-offset')) || 0};
  }
  async function update(key, value, heartbeat = false) {
    const entry = windows.get(key);
    if (!entry || entry.opening) return;
    if (!active(entry)) return close(key, entry);
    try {
      if (!entry.id) return entry.render(value || getView(key));
      if (entry.wait) {
        if (!heartbeat) entry.pending = true;
        return;
      }
      entry.wait = true;
      const result = await request({action:heartbeat ? 'keep' : 'update', key, id:entry.id,
        ...!heartbeat && {frame:frame(value || getView(key))}});
      if (!result?.alive) return close(key, entry);
      entry.wait = false;
      if (entry.pending && active(entry)) {
        entry.pending = false;
        update(key);
      }
    } catch { close(key, entry); }
  }
  function fallback(key, text) {
    if (info.update(key, {open:true, edge:false})) shell.notify(text + '。已保留局内信息窗，可拖动或收边。');
    else shell.notify(text + '。请在信息窗中重新打开。');
    return false;
  }
  async function open(key, kind = 'window') {
    if (scope.closed || !Object.hasOwn(TITLES,key) || !info.has(key) || info.layouts.sync()) return false;
    const previous = windows.get(key);
    if (previous?.opening) return false;
    if (previous && kind === previous.kind) {
      try {
        if (previous.id) {
          if (!(await request({action:'focus', id:previous.id, key}))?.alive) throw Error();
        } else {
          if (previous.target.closed) throw Error();
          previous.target.focus();
        }
        return active(previous);
      } catch {
        close(key, previous);
        return false;
      }
    }
    if (previous) close(key, previous);
    const entry = {key, kind, opening:true, account:info.owner()};
    windows.set(key, entry);
    try {
      if (native) {
        const result = await request({action:'open', key, top:kind === 'top', frame:frame(getView(key))});
        if (!result?.alive || !result.id) throw Error();
        if (!active(entry)) {
          request({action:'close', key, id:result.id}).catch(() => {});
          return false;
        }
        entry.id = result.id;
      } else {
        if (microclient || kind === 'top' && !pip) throw Error();
        const height = key === 'deck' ? 435 : key === 'results' ? 360 : key === 'assets' ? 448 : 215, width = key==='deck'?340:320;
        const target = kind === 'top' ? await win.documentPictureInPicture.requestWindow({width,height})
          : win.open('', '_blank', 'popup,width=' + width + ',height=' + height + ',resizable=yes,scrollbars=yes');
        if (!target || target === win) throw Error();
        if (!active(entry)) {
          target.close();
          return false;
        }
        entry.target = target;
        const doc=target.document;
        const live=()=>active(entry)&&!entry.closed&&!target.closed&&target.document===doc;
        entry.render = renderDocument(target, key, themes, shell, kind === 'top', group => live() && getView(key,group),
          key==='deck'&&prepareDeck?{mount:prepareDeck,valid:()=>live()&&info.has('deck')&&info.layouts.status().environment!=='poker'}:null);
        target.addEventListener('pagehide', () => close(key, entry), {once:true});
      }
      entry.opening = false;
      if (key === 'deck') info.markViewed();
      changed(key);
      await update(key);
      return active(entry);
    } catch {
      const live = active(entry);
      close(key, entry);
      return live && fallback(key, kind === 'top' ? '系统未允许置顶小窗' : '平台未允许开窗');
    }
  }
  async function move(key) {
    const entry = windows.get(key);
    if (!entry?.id || !active(entry)) return;
    try {
      const result = await request({action:'move',key,id:entry.id});
      if (active(entry) && !result?.moved) shell.notify('未找到其他显示器，可继续使用当前屏幕。');
    } catch { close(key, entry); }
  }
  scope.listen(win, 'pagehide', closeAll);
  scope.add(closeAll);
  scope.interval(() => {
    for (const [key,entry] of windows) {
      if (entry.opening) continue;
      if (!active(entry) || entry.target?.closed) close(key,entry);
      else if (native) update(key,undefined,true);
    }
  }, 2000);
  const hint = native ? '独立窗可置顶。接入副屏后可移到下一屏，拔出后自动找回。'
    : microclient ? '当前微端缺少开窗支持，请使用局内信息窗。'
    : '可将独立窗拖到副屏。' + (pip ? '置顶需浏览器允许画中画。' : '普通窗口不保证置顶。') + '若打开新标签或受限，可用局内固定。';
  return {open, close, closeAll, update, move, native, canTop:native || pip,
    has:key => windows.has(key), kind:key => windows.get(key)?.kind, hint};
}
