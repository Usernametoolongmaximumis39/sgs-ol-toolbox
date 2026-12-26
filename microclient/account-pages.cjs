'use strict';

const pages = {
  1: 'https://web.sanguosha.com/login/air/client/h5/index',
  3: 'https://my.4399.com/yxsgs/wd-home'
};
const kuaiwanRedirect = 'http://web.kuaiwan.com/kwsgsn/index.html';
const kuaiwanLogin = 'https://www.kuaiwan.com/gamedir/8268000/loginexe/index.html';
const nativeEntries = {
  5: kuaiwanLogin,
  9: 'https://wan.baidu.com/microend?gameId=19793595'
};
function entryChannel(value) {
  try {
    const url = new URL(value);
    if (url.username || url.password) return 0;
    // The shell appends a millisecond timestamp. Keep all routing parameters,
    // in particular Baidu's OL gameId, in the exact comparison.
    if (url.searchParams.getAll('t').length === 1 && /^\d+$/.test(url.searchParams.get('t'))) url.searchParams.delete('t');
    const id = Object.keys(nativeEntries).find(key => nativeEntries[key] === url.href);
    return Number(id) || loginChannel(url);
  } catch (_) { return 0; }
}
function channelURL(id, source) {
  const url = id === 5 && source === kuaiwanRedirect ? kuaiwanLogin : source;
  return entryChannel(url) === id ? url : null;
}

// Layout only. A Baidu login callback may change the query or fragment.
// The stricter webview attachment and credential checks are independent.
function isBaiduMicroend(value) {
  try {
    const url = new URL(value);
    const games = url.searchParams.getAll('gameId');
    return url.origin === 'https://wan.baidu.com' && !url.username && !url.password &&
      url.pathname === '/microend' && games.length === 1 && games[0] === '19793595';
  } catch (_) { return false; }
}

// Serialized into the original page. Both services draw the frames for their
// controls on a fixed background, so resize the whole canvas, never the form.
function fitNativeLogin(channel, entry, matchBaidu) {
  if (window.top !== window || ![5, 9].includes(channel)) return;
  const baidu = channel === 9;
  const matches = () => baidu ? matchBaidu(location.href) : location.href === entry;
  if (!matches()) return;
  const selector = baidu ? '.game-microend-wrap' : '#wrapper';
  const [width, height] = baidu ? [1400, 820] : [1000, 600];
  const style = document.createElement('style');
  const doc = document.documentElement;
  let current, frame;
  function update() {
    frame = 0;
    const root = document.querySelector(selector);
    // The same Baidu canvas contains either the login form or server choices.
    // React replaces the form and can also remount the entire canvas.
    if (!matches() || !root || (!baidu && !root.querySelector('input[type=password]')) ||
        root.offsetWidth !== width || root.offsetHeight !== height) {
      style.remove();
      current = null;
      return;
    }
    const w = innerWidth, h = innerHeight;
    if (!w || !h) return;
    // Cover the viewport while keeping all login controls in view on very
    // wide or narrow displays. Baidu's controls start at the top edge.
    const scale = Math.min(Math.max(1, w / width, h / height), w / (baidu ? 720 : 820), h / (baidu ? 430 : 510));
    const top = baidu ? Math.max(0, (h - height * scale) / 2) : (h - height * scale) / 2;
    const css = 'html,body{margin:0!important;overflow:hidden!important;height:100%!important;background-color:#191714!important}' +
      selector + '{position:fixed!important;left:50%!important;top:' + top + 'px!important;margin:0!important;' +
      'transform-origin:top center!important;transform:translateX(-50%) scale(' + scale + ')!important}';
    if (style.textContent !== css) style.textContent = css;
    if (!style.isConnected) (document.head || doc).append(style);
    if (current !== root) {
      current = root;
      window.scrollTo(0, 0);
    }
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  window.addEventListener('resize', schedule);
  window.addEventListener('popstate', schedule);
  window.addEventListener('pagehide', () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('popstate', schedule);
    style.remove();
  }, { once: true });
  update();
}
const partnerClassicEntry = pages[3] + '#sgs-toolbox-classic-reentry';
const ipc = {
  ready: 'sgs-toolbox:accounts-ready:v1',
  autoSave: 'sgs-toolbox:accounts-auto-save:v1',
  save: 'sgs-toolbox:accounts-save:v1',
  fill: 'sgs-toolbox:accounts-fill:v1',
  take: 'sgs-toolbox:accounts-take:v1',
  result: 'sgs-toolbox:accounts-result:v1',
  authenticated: 'sgs-toolbox:accounts-authenticated:v1'
};
function loginChannel(value) {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.searchParams.has('olCId')) return 0;
    if (url.searchParams.getAll('t').length === 1 && /^\d+$/.test(url.searchParams.get('t'))) url.searchParams.delete('t');
    for (const id of [5, 9]) if (url.href === nativeEntries[id]) return id;
    return Object.keys(pages).map(Number).find(id => pages[id] === url.origin + url.pathname) || 0;
  } catch (_) { return 0; }
}
function validCredentials(value) {
  return value && typeof value.username === 'string' && value.username.length <= 128 && !!value.username.trim() &&
    !/[\u0000-\u001f\u007f]/.test(value.username) && typeof value.password === 'string' &&
    value.password.length > 0 && value.password.length <= 256;
}

function partnerServerEntry(win) {
  const entry = win.document.querySelector('#pane2 a.server_link[sid="1"][onclick*="join._play"]');
  if (entry?.textContent.trim() === '三国杀OL' && entry.getClientRects().length &&
      typeof win.join?._play === 'function') return entry;
}

// Serialized into the channel's native login page after a version switch.
function resumePartnerSession(win, url, serverEntry) {
  if (win.top !== win.self || win.location.href !== url) return;
  const { document } = win;
  let timer;
  const stop = () => {
    win.clearInterval(timer);
    win.removeEventListener('pagehide', stop);
    document.removeEventListener('pointerdown', stop, true);
    document.removeEventListener('keydown', stop, true);
  };
  const deadline = Date.now() + 15_000;
  function check() {
    if (Date.now() >= deadline || win.location.href !== url) { stop(); return; }
    try {
      const entry = win.UniLogin?.getUid?.() && serverEntry(win);
      if (!entry) return;
      stop();
      entry.click();
    } catch (_) { stop(); }
  }
  timer = win.setInterval(check, 250);
  win.addEventListener('pagehide', stop, { once: true });
  document.addEventListener('pointerdown', stop, true);
  document.addEventListener('keydown', stop, true);
  check();
}

module.exports = { ipc, loginChannel, entryChannel, channelURL, fitNativeLogin, isBaiduMicroend, validCredentials, partnerClassicEntry, partnerServerEntry, resumePartnerSession };
