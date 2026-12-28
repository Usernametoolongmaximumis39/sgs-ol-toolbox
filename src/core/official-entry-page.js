// The portal issues fresh entry credentials for these classic OL routes.
const GAME_PATH = /^\/220\/h5_2\/index(?:_\d+)?\.php$/;
const CLASSIC_PATH = '/login/air/client/h5/index';
export const CLASSIC_ENTRY = 'https://web.sanguosha.com' + CLASSIC_PATH + '?v=1';
export const REENTRY_KEY = 'sgstoolbox:refresh-reentry:v1';

export function prepareOfficialReentry(win) {
  win.sessionStorage.setItem(REENTRY_KEY, JSON.stringify({ version: 1, at: Date.now() }));
}

export function isRemasteredPage(win) {
  return win.location?.hostname === 'web.sanguosha.com' && win.location.pathname?.startsWith('/220/miniGame/');
}

export function officialEntryLocation(location) {
  if (location.hostname !== 'web.sanguosha.com') return null;
  if (location.pathname === CLASSIC_PATH) return 'classicPortal';
  if (location.pathname === '/login/index.html') return 'portal';
  return GAME_PATH.test(location.pathname) ? 'game' : null;
}

export function officialEntryPage(win) {
  return win.top === win.self ? officialEntryLocation(win.location) : null;
}

// A partner frame can report game startup without owning the login flow.
export function isEmbeddedClassicGamePage(win) {
  return win.top !== win.self && officialEntryLocation(win.location) === 'game';
}
