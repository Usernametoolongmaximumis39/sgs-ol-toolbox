import { isKuaiwanGame } from './official-entry-page.js';

// Kuaiwan owns the login and creates #mainFrame after account verification.
// Only exchange UI state. Never copy the signed frame URL into another window.
const partner = /^https?:\/\/(?:www\.)?kuaiwan\.com$/;
const gameOrigin = 'https://web.sanguosha.com';
const probe = 'sgs-toolbox:kuaiwan:probe';
const ready = 'sgs-toolbox:kuaiwan:ready';
const remastered = 'sgs-toolbox:kuaiwan:remastered';
const away = 'sgs-toolbox:kuaiwan:away';
const expand = 'sgs-toolbox:kuaiwan:expand';

export function kuaiwanPage(win) {
  const { origin, pathname } = win.location;
  if (!partner.test(origin)) return null;
  if (win.top !== win.self) return 'skip';
  if (pathname === '/game/main/8268000/' || pathname === '/game/server/8268000/') return 'portal';
  if (pathname !== '/start/game.html') return 'skip';
  const ids = new URLSearchParams(win.location.search).getAll('game_id');
  return ids.length === 1 && ids[0] === '8268000' ? 'launcher' : 'skip';
}

export function kuaiwanParent(win) {
  if (win.top === win.self) return;
  try {
    const ancestors = win.location.ancestorOrigins;
    const origin = ancestors?.length ? ancestors[ancestors.length - 1] : new URL(win.document.referrer).origin;
    if (partner.test(origin)) return origin;
  } catch { /* The browser may omit the referrer. */ }
}

function inGameFrame(source, frame) {
  if (!frame || !source) return false;
  try { return source === frame || source.parent === frame; } catch { return false; }
}

export function installKuaiwanBar(win, page) {
  const doc = win.document;
  if (doc.getElementById('sgs-toolbox-kuaiwan')) return;
  const portal = page === 'portal';
  const bar = doc.querySelector(portal ? '.server-current' : '#top_toolbar .now_sever');
  if (!bar) return;
  const label = doc.createElement(portal ? 'span' : 'button');
  label.id = 'sgs-toolbox-kuaiwan';
  if (portal) {
    label.textContent = '工具箱已安装 · 请进入经典版';
    label.style.cssText = 'margin-left:auto;font-size:12px;color:#e5ca82';
    bar.append(label);
    return;
  }
  label.type = 'button';
  label.style.cssText = 'margin-left:8px;vertical-align:middle;font:12px/18px sans-serif;padding:0 6px;border:1px solid currentColor;border-radius:4px;background:white';
  bar.append(label);
  let peer;
  function update(state, next) {
    peer = next;
    label.textContent = next ? '展开工具箱' : state === remastered ? '请切换经典版' : '工具箱待连接';
    label.title = next ? '在游戏内展开三国杀OL工具箱' : state === remastered
      ? '请在游戏设置中切换到经典版，再从快玩进入'
      : '请进入三国杀OL经典版，并允许篡改猴访问快玩和 web.sanguosha.com';
    label.disabled = !next;
    label.style.color = next ? '#185b48' : '#686868';
    label.style.cursor = next ? 'pointer' : 'default';
  }
  update();
  const main = () => doc.getElementById('mainFrame')?.contentWindow;
  // Some browsers omit both ancestorOrigins and the referrer on the 302.
  // The top page can still identify itself to the final game document.
  const frame = doc.getElementById('mainFrame');
  frame?.addEventListener('load', () => {
    if (!peer && frame.matches('[src]:not([src=""])')) main()?.postMessage(probe, gameOrigin);
  });
  win.addEventListener('message', event => {
    if (![ready, remastered, away].includes(event.data) ||
        event.origin !== gameOrigin ||
        !inGameFrame(event.source, main())) return;
    if (event.data === away && peer && event.source !== peer.source) return;
    update(event.data, event.data === ready ? { source: event.source, origin: event.origin } : undefined);
  });
  label.addEventListener('click', () => {
    if (peer && inGameFrame(peer.source, main())) peer.source.postMessage(expand, peer.origin);
    else update();
  });
}

export function notifyKuaiwanRemastered(win) {
  const origin = kuaiwanParent(win);
  if (origin) win.top.postMessage(remastered, origin);
}

export function connectKuaiwanGame(win, scope, expandPanel) {
  if (win.top === win.self || !isKuaiwanGame(win)) return;
  let origin = kuaiwanParent(win), mounted = false;
  const report = () => { if (origin && mounted) win.top.postMessage(ready, origin); };
  const leave = () => { if (origin && mounted) win.top.postMessage(away, origin); };
  scope.listen(win, 'message', event => {
    if (event.source !== win.top || !partner.test(event.origin)) return;
    if (event.data === probe) {
      origin = event.origin;
      report();
    } else if (mounted && event.origin === origin && event.data === expand) expandPanel();
  });
  scope.listen(win, 'pagehide', leave);
  scope.listen(win, 'pageshow', report);
  scope.add(leave);
  return () => { mounted = true; report(); };
}
