import { CLASSIC_ENTRY, REENTRY_KEY, isRemasteredPage, officialEntryLocation, officialEntryPage, prepareOfficialReentry } from './official-entry-page.js';
import { cachedNativeWindow } from '../shared/window-cache.js';

// Only a short-lived route name crosses documents. Never keep or replay an
// entry URL. The native portal chooses the client and issues its own request.
const KEY = 'sgstoolbox:ol-entry:v1';
const INSTALLED = Symbol.for('sgs.ol.toolbox.ol-entry');
const CLASSIC = '1100', REMASTERED = '1100_unity';
const SELECTOR = 'https://web.sanguosha.com/login/index.html';

function mark(win, route) {
  try {
    if (route) win.sessionStorage.setItem(KEY, JSON.stringify({ route,
      at: route === 'playing' ? win.performance.timeOrigin : Date.now() }));
    else win.sessionStorage.removeItem(KEY);
    return true;
  } catch { return false; }
}

function pending(win) {
  try {
    const item = JSON.parse(win.sessionStorage.getItem(KEY));
    if (item?.route === 'playing' && isRemasteredPage(win)
      && (item.at === win.performance.timeOrigin || win.performance.getEntriesByType('navigation')[0]?.type === 'reload')) return 'manual';
    const age = Date.now() - item?.at;
    if (age >= 0 && age < 120_000) return item.route;
  } catch {}
}

export function watchNativeVersionChoice(win, game, sceneWatch, scope) {
  if (officialEntryPage(win) !== 'game') return;
  // The classic client resets the radio group while asking for confirmation.
  // Only Confirm commits both values to 0 and immediately starts logout.
  // Keep a reference through window teardown without creating any native UI.
  let view;
  const current = () => {
    try { return cachedNativeWindow(game.getDispatcher(), 'GameSettingWindow')?.systemView; } catch {}
  };
  scope.add(sceneWatch.watch(() => {
    const next = current();
    if (next?.pcwebTypeGroup) view = next;
    else if (view?.destroyed) view = null;
  }, 500, true));
  scope.listen(win, 'pagehide', () => {
    const settings = current() ?? view;
    if (settings?.pcwebTypeGroup?.SelectedValue === 0 && settings.setingData?.PcWebType === 0) mark(win, 'switch');
  });
}

function isOfficialRemastered(url) {
  if (url.hostname !== 'web.sanguosha.com' || url.port || !['https:', 'http:'].includes(url.protocol)
    || url.pathname !== '/220/miniGame/release/client/index_210077.php') return false;
  const params = new URLSearchParams(url.search);
  return !params.has('logout_url') && !params.has('cmFlag')
    && params.getAll('client').every(id => ['1100', '110074', '210000', '210077'].includes(id));
}

// A direct visit can try the dedicated entry once. If that entry itself
// selects remastered, give the official selector one chance to choose OL.
function redirect(win, route, trace, event) {
  if (route === 'selector' || route === 'manual' || route === 'switch') return false;
  const selector = route === 'dedicated' || officialEntryPage(win) === 'classicPortal';
  if (!mark(win, selector ? 'selector' : 'dedicated')) return false;
  try {
    if (selector) prepareOfficialReentry(win);
    event?.preventDefault();
    trace?.(win, event ? 'intercepted' : 'early');
    win.location.replace(selector ? SELECTOR : CLASSIC_ENTRY);
    return true;
  } catch {
    mark(win, null);
    try { win.sessionStorage.removeItem(REENTRY_KEY); } catch {}
    return false;
  }
}

function selectVersion(win, fromSettings) {
  const doc = win.document;
  let chosen = fromSettings ? REMASTERED : null;
  function select() {
    const button = doc.getElementById('goInGameBtn');
    const current = button?.getAttribute('gid');
    const wanted = chosen ?? CLASSIC;
    if (current === wanted || ![CLASSIC, REMASTERED].includes(current)) return;
    const card = doc.querySelector('.game-item[gid="' + wanted + '"]');
    if (!card || !['0', '1'].includes(card.getAttribute('status'))) return;
    // The site's delegated click updates the highlight, server status,
    // nickname and the gid which its own Enter handler reads synchronously.
    card.click();
  }
  doc.addEventListener('click', event => {
    const target = event.target;
    if (event.isTrusted && target.matches?.('.game-item[gid]')) {
      const id = target.getAttribute('gid');
      chosen = [CLASSIC, REMASTERED].includes(id) ? id : null;
      mark(win, null);
    }
    if (target.id !== 'goInGameBtn') return;
    select(); // Also cover a late restore in the same task as the click.
    if (chosen === REMASTERED && target.getAttribute('gid') === REMASTERED) mark(win, 'manual');
  }, true);
  const observer = new win.MutationObserver(select);
  observer.observe(doc, { childList: true, subtree: true, attributes: true, attributeFilter: ['gid', 'status'] });
  select();
}

// Called by the small outer userscript at document-start, before either
// core, the download bridge, or the remastered client's lobby fallback.
export function installOlEntry(win, trace, early = false) {
  if (win.self !== win.top || win.location.hostname !== 'web.sanguosha.com') return;
  if (win[INSTALLED]) return win[INSTALLED].result;
  const state = win[INSTALLED] = {};
  const page = officialEntryPage(win);
  const route = pending(win);
  if (trace && (page === 'game' || isRemasteredPage(win))
    && win.performance?.getEntriesByType?.('navigation')?.[0]?.redirectCount > 0) trace(win, 'redirected');
  if (page === 'game') {
    trace?.(win, 'classic');
    mark(win, null);
    return;
  }
  if (isRemasteredPage(win)) {
    trace?.(win, 'mini');
    if (route === 'manual' || route === 'switch') {
      trace?.(win, 'manual');
      mark(win, 'playing');
      return state.result = 'manual';
    }
    // A late injection may already be on a live table. Preserve the
    // existing lobby-only fallback there and on unrecognized channels.
    if ((early || win.document.readyState === 'loading') && !win.Laya?.stage && isOfficialRemastered(win.location)
      && redirect(win, route, trace)) return state.result = 'leaving';
    return;
  }
  if (page !== 'portal' && page !== 'classicPortal') return;
  trace?.(win, page === 'classicPortal' ? 'dedicated' : 'selector');
  if (!win.navigation?.addEventListener) trace?.(win, 'unavailable');
  if (page === 'classicPortal' && win.location.origin === 'https://web.sanguosha.com'
    && !['manual', 'switch'].includes(route)) {
    const params = new URLSearchParams(win.location.search);
    if ([...params.keys()].every(key => key === 'v' || key === 't')
      && params.getAll('v').every(value => value === '1')) state.result = 'prefer-classic';
  }
  if (page === 'classicPortal' && !['manual', 'switch', 'selector'].includes(route)) mark(win, 'dedicated');
  if (page === 'portal' && !['switch', 'selector'].includes(route)) mark(win, null);
  if (page === 'portal') selectVersion(win, route === 'switch');

  // Respect the explicit version in the separate experimental launcher.
  // Only read the version selector on a real launch click.
  win.document.addEventListener('click', event => {
    if (!event.isTrusted || event.target.id !== 'sgs-ol-xiaomi-lab-host') return;
    const action = event.composedPath()[0]?.closest?.('button')?.dataset.act;
    if (!action?.startsWith('start')) return;
    const version = event.target.shadowRoot?.querySelector('select[data-cfg="gameId"]')?.value;
    mark(win, version === '2' ? 'manual' : null);
  }, true);

  // A dedicated client login can choose the remastered client server-side.
  // Prefer the selector's explicit OL choice before the document request.
  win.navigation?.addEventListener?.('navigate', event => {
    if (event.defaultPrevented || event.hashChange || event.downloadRequest != null) return;
    const url = new URL(event.destination.url);
    if (!isOfficialRemastered(url)) {
      if (!trace) return;
      const target = officialEntryLocation(url);
      if (target === 'game' || !target) trace(win, target === 'game' ? 'classicTarget' : 'otherTarget');
      return;
    }
    trace?.(win, 'miniTarget');
    if (!event.cancelable) { trace?.(win, 'locked'); return; }
    redirect(win, pending(win), trace, event);
  });
  return state.result;
}
