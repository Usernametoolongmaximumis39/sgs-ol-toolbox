// The portal issues fresh entry credentials for these classic OL routes.
const GAME_PATH = /^\/220\/h5_2\/index(?:_\d+)?\.php$/;
const CLASSIC_PATH = '/login/air/client/h5/index';
export const CLASSIC_ENTRY = 'https://web.sanguosha.com' + CLASSIC_PATH + '?v=1';

// The partner redirects #mainFrame to a dedicated game document. Its signed
// query is disposable and is never needed to identify the channel.
export function isKuaiwanGame(win) {
  return win.location?.hostname === 'web.sanguosha.com' &&
    win.location.pathname === '/220/h5_2/index_220036.php';
}

export function isRemasteredPage(win) {
  return win.location?.hostname === 'web.sanguosha.com' && win.location.pathname?.startsWith('/220/miniGame/');
}

function entryPage(win) {
  if (win.location.hostname !== 'web.sanguosha.com') return null;
  if (win.location.pathname === CLASSIC_PATH) return 'classicPortal';
  if (win.location.pathname === '/login/index.html') return 'portal';
  return GAME_PATH.test(win.location.pathname) ? 'game' : null;
}

export function officialEntryPage(win) {
  return win.top === win.self ? entryPage(win) : null;
}

// A partner frame can report game startup without owning the login flow.
export function isEmbeddedClassicGamePage(win) {
  return win.top !== win.self && entryPage(win) === 'game';
}
