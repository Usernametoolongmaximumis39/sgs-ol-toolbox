'use strict';

const pages = {
  1: 'https://web.sanguosha.com/login/air/client/h5/index',
  3: 'https://my.4399.com/yxsgs/wd-home'
};
const partnerClassicEntry = pages[3] + '#sgs-toolbox-classic-reentry';
const ipc = {
  save: 'sgs-toolbox:accounts-save:v1',
  fill: 'sgs-toolbox:accounts-fill:v1',
  take: 'sgs-toolbox:accounts-take:v1',
  result: 'sgs-toolbox:accounts-result:v1',
  authenticated: 'sgs-toolbox:accounts-authenticated:v1'
};
function loginChannel(value) {
  try {
    const url = new URL(value);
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

module.exports = { ipc, loginChannel, validCredentials, partnerClassicEntry, partnerServerEntry, resumePartnerSession };
