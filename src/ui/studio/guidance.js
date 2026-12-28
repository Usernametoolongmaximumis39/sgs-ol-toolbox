import { read } from '../../shared/safe-read.js';
import { cachedNativeWindow, isMountedWindowNode } from '../../shared/window-cache.js';
import { DAY, readPreference } from './origin-data.js';

const LOBBY = /^(?:HallScene|ModeScene)$/;
const MODAL = /(?:window|popup|dialog|modal|reward|qifu|bless|wish|explore|tiangong|linlang|drawing|raffle|lottery|huijuan|祈福|祈愿|绘卷|抽奖)/i;
const DRAW = /(?:qifu|bless|wish|skinup|secretexplore|tiangong|linlang|drawing|raffle|lottery|huijuan|祈福|祈愿|绘卷|抽奖)/i;
const SETTLEMENT = /(?:battleend|gameover|settlement|gameresult|对局结算)/i;
const WINDOWS = ['BlessNewWindowView', 'BlessNewShopWindow', 'GeneralWishWindow', 'SkinUPMainWindow',
  'SecretExploreWindow', 'SecretExploreMainWindow', 'TianGongWindow', 'LinLangHuiJuanWindow'];
const shown = node => node && !node.destroyed && node.visible !== false;
const nameOf = node => String(node.WindowName || node.SceneName || node.sceneName || node.name || node.constructor?.name || '');
const children = node => Array.isArray(node?._children) ? node._children : [];

// Read the existing scene and window cache. Do not construct a game window
// to decide whether the player is free to see a suggestion.
export function lobbyState({ win, game }) {
  try {
    if (win.document.hidden || win.document.querySelector('dialog[open],[aria-modal="true"]:not([hidden])')) return 'busy';
    const scene = game.getScene();
    if (!shown(scene) || !LOBBY.test(nameOf(scene)) || scene.initialized === false || game.isInGame?.()) return 'away';
    const stage = (win.Laya || win.laya)?.stage, dispatcher = game.getDispatcher?.();
    if (!shown(stage) || !Array.isArray(stage._children)) return 'unknown';
    if (WINDOWS.some(name => isMountedWindowNode(stage, cachedNativeWindow(dispatcher, name)))) return 'activity';
    const layers = children(stage);
    if (layers.length > 96) return 'unknown';
    const nested = [scene];
    for (const layer of layers) {
      if (layer === scene || !shown(layer)) continue;
      const name = nameOf(layer);
      if (/(?:Window|Dialog|Popup|Modal|Float|Alert|Panel)Layer/i.test(name)) {
        const active = children(layer).filter(shown);
        if (active.length) return active.every(node => SETTLEMENT.test(nameOf(node))) ? 'busy' : 'activity';
      } else if (MODAL.test(name)) return SETTLEMENT.test(name) ? 'busy' : 'activity';
      else if (name === 'SceneLayer' || layer.layerOrder === 2) {
        if (children(layer).some(node => shown(node) && node !== scene && /Scene$/.test(nameOf(node)))) return 'busy';
      } else nested.push(layer);
    }
    let examined = 0;
    for (const node of nested) {
      for (const child of children(node)) {
        if (++examined > 256) return 'unknown';
        if (shown(child) && MODAL.test(nameOf(child))) return SETTLEMENT.test(nameOf(child)) ? 'busy' : 'activity';
      }
    }
    return 'idle';
  } catch { return 'unknown'; }
}

export function createGuidance({ settings, getOwner, now = Date.now }) {
  let owner, generation = 0, session, readySince, lastState;
  let opens = 0, lastOpen = -Infinity, lastInput = now(), blockedUntil = 0, suggested = false;
  const key = () => 'discovery.v1:' + owner;
  const preferences = () => readPreference(settings, key()) ?? { schema: -1, off: true };

  function updateOwner() {
    const next = String(getOwner() || '');
    if (owner === next) return;
    owner = next;
    generation++;
    session = readySince = lastState = undefined;
    suggested = false;
    lastOpen = -Infinity;
    opens = blockedUntil = 0;
    lastInput = now();
  }

  function save(changes) {
    if (!owner) return false;
    const prefs = preferences();
    if (prefs.schema != null && prefs.schema !== 1) return false;
    try { settings.set(key(), { ...prefs, schema: 1, ...changes }); return true; }
    catch { return false; }
  }

  function observeDeck(gameKey) {
    updateOwner();
    if (!gameKey || !owner || preferences().off) return;
    if (session !== gameKey) {
      session = gameKey;
      opens = 0;
      lastOpen = -Infinity;
    }
    const time = now();
    if (time - lastOpen < 900) return;
    opens = Math.min(3, opens + 1);
    lastOpen = time;
  }

  function input() { lastInput = now(); }

  function markUsed(kind) {
    updateOwner();
    if (['deck', 'search'].includes(kind) && !preferences()[kind]) save({ [kind]: 'used' });
  }

  function evaluate(state) {
    updateOwner();
    const time = now();
    if (state !== 'idle') {
      readySince = undefined;
      if (state === 'activity') {
        opens = 0;
        blockedUntil = time + 5 * 60000;
      }
      lastState = state;
      return false;
    }
    if (lastState !== 'idle') readySince = time;
    lastState = state;
    return !!owner && time - readySince >= 12000 && time - lastInput >= 12000 && time >= blockedUntil;
  }

  function suggest({ canPin, pinned }) {
    updateOwner();
    if (lastState !== 'idle' || !evaluate('idle') || suggested) return;
    const prefs = preferences(), time = now();
    if (prefs.off || prefs.shown && time - prefs.shown < 7 * DAY) return;
    if (!prefs.first) save({ first: time });
    const offerDeck = canPin && !pinned && !prefs.deck && opens >= 3 && time - lastOpen <= 30 * 60000;
    const offerSearch = !prefs.search && prefs.first && time - prefs.first >= 3 * DAY;
    const kind = offerDeck ? 'deck' : offerSearch ? 'search' : null;
    if (!kind || !save({ [kind]: 'shown', shown: time })) return;
    suggested = true;
    const account = owner, issued = generation;
    return {
      kind, account,
      answer(choice) {
        updateOwner();
        if (generation !== issued || !['accept', 'decline', 'off'].includes(choice)) return false;
        return save({ [kind]: choice, ...(choice === 'off' ? { off: true } : {}) });
      },
    };
  }

  function enabled() { updateOwner(); return !!owner && !preferences().off; }
  function setEnabled(value) { updateOwner(); opens = 0; return save({ off: !value }); }
  return { evaluate, suggest, observeDeck, markUsed, enabled, setEnabled, input };
}

export function watchGuidance({ win, game, scope, sceneWatch, owner, guidance, origin, canSuggest, show, isBusy, now = Date.now }) {
  const draws = new Set();
  let current, dispatcher, release, lastOwner, nextOrigin = 0;
  const windowName = packet => read(() => typeof packet === 'string' ? packet : packet.WindowName);

  function dismiss() {
    const prompt = current;
    current = undefined;
    prompt?.close?.();
  }
  function windowOpened(packet) {
    dismiss();
    const name = windowName(packet);
    if (typeof name === 'string' && DRAW.test(name) && draws.size < 32) draws.add(name);
    guidance.evaluate(draws.size || !name ? 'activity' : 'busy');
  }
  function windowClosed(packet) {
    if (draws.delete(windowName(packet))) guidance.evaluate('activity');
  }

  function sync() {
    const next = read(() => game.getDispatcher?.());
    if (dispatcher === next) return;
    release?.();
    release = undefined;
    dispatcher = next;
    if (!next?.on || !next.off) return;
    const caller = {};
    const events = [
      ['OPEN_WINDOW', windowOpened], ['OPENED_WINDOW', windowOpened],
      ['SWITCH_SCENE', () => { dismiss(); guidance.evaluate('away'); }],
      ['CLOSE_WINDOW', windowClosed], ['windowClosed', windowClosed],
    ];
    release = () => {
      for (const [type, fn] of events) {
        try { next.off(type, caller, fn); } catch { /* A disposed dispatcher may no longer respond. */ }
      }
    };
    for (const [type, fn] of events) {
      try { next.on(type, caller, fn); } catch { /* The scene watcher still checks visible windows. */ }
    }
  }

  function tick() {
    if (scope.closed) return;
    sync();
    const account = owner();
    if (lastOwner !== account) {
      lastOwner = account;
      nextOrigin = 0;
      dismiss();
    }
    const state = draws.size ? 'activity' : lobbyState({ win, game });
    const busy = state === 'idle' && isBusy();
    const free = guidance.evaluate(busy ? 'busy' : state);
    if (current && (current.owner !== account || state !== 'idle' || busy || current.expires < now())) dismiss();
    if (current || !free || !account || now() < nextOrigin) return;
    const source = origin.claim(true);
    const suggestion = !source && guidance.suggest(canSuggest());
    if (!source && !suggestion) return;
    nextOrigin = now() + 10 * 60000;
    const prompt = { owner: account, expires: now() + 25000 };
    current = prompt;
    prompt.close = show({
      source, suggestion,
      dismiss: () => { if (current === prompt) dismiss(); },
      valid: () => current === prompt && account === owner() && !scope.closed && !draws.size && lobbyState({ win, game }) === 'idle',
    });
  }

  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
    scope.listen(win, type, guidance.input, { passive: true, capture: true });
  }
  scope.listen(win.document, 'visibilitychange', () => {
    guidance.input();
    if (win.document.hidden) dismiss();
  });
  scope.add(sceneWatch.watch(tick, 1000, true));
  return scope.add(() => { release?.(); dismiss(); });
}
