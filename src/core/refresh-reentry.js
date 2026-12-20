import { CLASSIC_ENTRY, officialEntryPage } from './official-entry-page.js';
import { isTyping, matchesShortcut } from '../shared/keyboard-shortcut.js';

// Refreshing the game reuses its single-use entry URL. Return through the
// official SSO page instead; only that page may issue a fresh entry credential.
const KEY = 'sgstoolbox:refresh-reentry:v1';
const MAX_AGE = 60_000;
const INSTALLED = Symbol.for('sgs.ol.toolbox.refresh-reentry');

export function installRefreshReentry(win, trace, scope) {
  if (win[INSTALLED] !== undefined) return win[INSTALLED];
  const handled = install(win, trace, scope);
  win[INSTALLED] = handled;
  if (!handled && scope && officialEntryPage(win) === 'game') {
    // A normal shortcut can leave the old entry URL before the browser requests it.
    // Browser controls and cache-bypassing reloads still use the navigation fallback.
    scope.listen(win, 'keydown', event => {
      if (!event.isTrusted || !event.cancelable || event.defaultPrevented || event.isComposing || event.repeat) return;
      if (!matchesShortcut(event, { code: 'F5' }) && !matchesShortcut(event, { code: 'KeyR', ctrl: true })
        && !matchesShortcut(event, { code: 'KeyR', meta: true })) return;
      if (!isTyping(event) && requestReentry(win, trace)) event.preventDefault();
    });
    scope.add(() => { delete win[INSTALLED]; });
  }
  return handled;
}

function clear(win) {
  try { win.sessionStorage.removeItem(KEY); } catch {}
}

function record(trace, step) {
  try { trace?.(step); } catch {}
}

function install(win, trace, scope) {
  const page = officialEntryPage(win);
  if (!page) return false;
  if (page === 'game') {
    if (win.performance?.getEntriesByType?.('navigation')?.[0]?.type === 'reload') return requestReentry(win, trace);
    clear(win);
    return false;
  }
  let pending;
  try { pending = JSON.parse(win.sessionStorage.getItem(KEY) || 'null'); } catch {}
  const valid = pending?.version === 1 && Number.isFinite(pending.at)
    && Date.now() >= pending.at && Date.now() - pending.at < MAX_AGE;
  // The dedicated OL page handles login and forwards to Classic itself.
  // Only a redirect to the web selector needs the legacy single-click fallback.
  if (!valid || page === 'classicPortal') {
    clear(win);
    if (valid) record(trace, 'P22');
    return true;
  }
  if (page === 'portal') {
    record(trace, 'P10');
    let timer;
    const cancel = () => { stop(); record(trace, 'P13'); };
    const stop = () => {
      win.clearInterval(timer); clear(win);
      win.removeEventListener('pagehide', stop);
      win.document.removeEventListener('pointerdown', cancel, true);
      win.document.removeEventListener('keydown', cancel, true);
    };
    const visible = el => el && el.getClientRects().length > 0
      && win.getComputedStyle(el).visibility !== 'hidden';
    const tick = () => {
      if (Date.now() - pending.at >= MAX_AGE) { stop(); record(trace, 'P12'); return; }
      const doc = win.document;
      const button = doc.querySelector('#goInGameBtn');
      const item = doc.querySelector('.game-item[gid="1100"]');
      // Never select a game, dismiss real-name/consent dialogs, or retry login.
      // Wait for the portal's existing SSO flow and normal OL selection.
      if (!button || button.getAttribute('gid') !== '1100' || button.disabled
        || typeof button.onclick !== 'function' || !visible(button) || !visible(item)
        || !['0', '1'].includes(item.getAttribute('status'))
        || !win.$$sgsPassApp || typeof win.$$sgsPassApp.makeTicket !== 'function') { record(trace, 'P10'); return; }
      if (['#realNameAuth', '.under18', '#accInvalidStr'].some(s => visible(doc.querySelector(s)))) { record(trace, 'P11'); return; }
      stop(); // Consume before clicking, even if the official request fails.
      record(trace, 'P20');
      button.click();
    };
    timer = win.setInterval(tick, 250);
    scope?.add(stop);
    win.addEventListener('pagehide', stop, { once: true });
    win.document.addEventListener('pointerdown', cancel, true);
    win.document.addEventListener('keydown', cancel, true);
    return true;
  }
  return false;
}

export function requestReentry(win, trace) {
  if (officialEntryPage(win) !== 'game') return false;
  try {
    if (win.localStorage.getItem('sgstoolbox:refreshReentryEnabled') === 'false') return false;
    // Do not carry unknown embedded/partner channels or Android channel accounts through the official site.
    const params = new URLSearchParams(win.location.search);
    if (params.has('logout_url') || params.has('cmFlag')) return false;
    if (/^(xiaomi|oppo|vivo|huawei|m?honor)_/i.test(params.get('account') || '')) return false;
    const client = params.get('client');
    if (client && !['1100', '110074', '210000'].includes(client)) return false;
    // A real new reload is a new user request, even if an earlier attempt left
    // a short-lived marker. Fresh game navigations above already break loops.
    win.sessionStorage.setItem(KEY, JSON.stringify({ version: 1, at: Date.now() }));
    record(trace, 'R10');
    win.location.replace(CLASSIC_ENTRY);
    return true;
  } catch { clear(win); record(trace, 'R11'); return false; }
}
