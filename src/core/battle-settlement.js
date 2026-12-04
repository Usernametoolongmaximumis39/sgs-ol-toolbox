import { findNativeListenerOwner } from '../shared/native-manager.js';
import { read } from '../shared/safe-read.js';
import { ResourceScope } from './resources.js';

const RESULT_COMPLETE = 'SHOW_GAME_RESULT_COMPLETE';
const MVP_COMPLETE = 'SHOW_GAME_MVP_COMPLETE';
const HISTORY_COMPLETE = 'SHOW_GAME_ZHANJI_COMPLETE';
const CLICK_GRACE_MS = 1000;
const STANDARD_RESULT = {
  field: 'gameResult', event: RESULT_COMPLETE, click: ['onModalClick'], advance: ['laterClose'], areas: ['contentSprite'],
};
const WINDOWS = {
  GameResultWindow: STANDARD_RESULT,
  TTResultWindow: { ...STANDARD_RESULT, click: ['onModalClick', 'onClickClose'], advance: ['laterClose', 'LaterClose'] },
  GameMvpWindow: { field: 'gameResult', event: MVP_COMPLETE, click: ['onModalClick'], advance: ['laterClose'], areas: ['mvpSprite'] },
  GameZhanJiWindow: { field: 'gameResult', event: HISTORY_COMPLETE, click: ['onClickClose', 'onModalClick'],
    advance: ['laterClose'], areas: ['contentSprite'], standalone: popup => popup.closeLeaveScene !== true },
  RogueLike1v1ZhanJiWindow: { field: 'msgGameOver', event: HISTORY_COMPLETE,
    click: ['onClickClose', 'onClickAgain', 'onModalClick'], advance: [], areas: ['baseInfoSp', 'resultSp'] },
};

function mounted(popup) {
  return Boolean(popup.parent && !popup.destroyed && popup.visible !== false && !popup.loading && !popup.isClosing && !popup.closeing);
}

function canDismiss(popup, spec) {
  return mounted(popup) && !popup.isShare && !spec.standalone?.(popup) && !popup.shareMaskSp?.visible && !popup.shareSp?.visible;
}

function nativeListener(dispatcher, type, scene) {
  return Boolean(scene && dispatcher && findNativeListenerOwner(dispatcher, [type], owner => owner === scene) === scene);
}

function backgroundClick(event, area) {
  return event?.target === area && event.currentTarget === area &&
    !area.getTextureByPosition?.(event.stageX, event.stageY);
}

export function installBattleSettlement(game, scope, sceneWatch, { window: win, autoCloseMvp = false, now = () => performance.now() } = {}) {
  const bindings = new Map(), entries = new WeakMap(), origins = new WeakMap(), clicks = new WeakMap();
  const nativeInGame = () => read(() => game.getClass('GameContext').IsInGame);

  function capture(spec) {
    const scene = game.getScene();
    const context = game.getClass('GameContext');
    const viewer = game.isReplay(scene) || read(() => context.IsViewerOrReplay()) === true;
    const dispatcher = read(() => scene.fed);
    const listening = nativeListener(dispatcher, spec.event, scene);
    const nativeActive = read(() => context.IsInGame) === true;
    return { scene, viewer, dispatcher, listening, nativeActive, battle: listening || game.isInGame() || nativeActive };
  }

  function sceneDeparted(origin) {
    if (!origin || origin.viewer) return false;
    const scene = game.getScene();
    if (origin.battle) return origin.scene?.destroyed === true || Boolean(origin.scene && scene && scene !== origin.scene);
    return Boolean(scene && !game.isInGame() && nativeInGame() !== true);
  }

  function obsolete(entry, spec) {
    const { origin } = entry;
    if (!origin || origin.viewer) return false;
    if (sceneDeparted(origin)) return true;
    if (origin.listening && !nativeListener(origin.dispatcher, spec.event, origin.scene)) return true;
    const scene = game.getScene();
    const inGame = nativeInGame();
    if (inGame === false && (origin.nativeActive || !nativeListener(origin.dispatcher, spec.event, origin.scene))) return true;
    return origin.battle && scene === origin.scene && Boolean(scene) && !game.isInGame() && inGame !== true;
  }

  function remember(popup, binding, suppliedResult) {
    const { spec } = binding;
    const result = suppliedResult ?? popup[spec.field];
    const current = capture(spec);
    const previous = result && origins.get(result);
    // The same result object is passed through the regular, MVP and history windows.
    const origin = current.battle && sceneDeparted(previous) ? previous : current;
    const entry = { result, origin, opening: false, abandoned: false };
    entries.set(popup, entry);
    return entry;
  }

  function rememberOrigin(popup, binding, entry) {
    const { result, origin } = entry;
    if (result && typeof result === 'object' && !origin.viewer && canDismiss(popup, binding.spec)) {
      if (!origins.get(result)?.battle) origins.set(result, origin);
    }
  }

  function entryFor(popup, binding) {
    const entry = entries.get(popup);
    if (entry?.opening || entry?.abandoned || entry?.result && entry.result === popup[binding.spec.field]) return entry;
    if (popup[binding.spec.field] && canDismiss(popup, binding.spec)) {
      const detected = remember(popup, binding);
      rememberOrigin(popup, binding, detected);
      return detected;
    }
  }

  function dismiss(popup, binding, entry) {
    if (scope.closed || !entry || entry.opening || entry.abandoned || !entry.result ||
        entry.result !== popup[binding.spec.field] || !canDismiss(popup, binding.spec)) return false;
    entry.abandoned = true;
    try {
      // A timer registered before binding still holds the original Laya handler.
      for (const original of binding.advances) win?.Laya?.timer?.clear?.(popup, original);
      popup.Close();
    } catch (error) {
      if (mounted(popup)) entry.abandoned = false;
      throw error;
    }
    if (mounted(popup) && popup[binding.spec.field] === entry.result) entry.abandoned = false;
    return true;
  }

  function observeAreas(popup, binding) {
    const { spec, areas } = binding;
    const targets = new Set([popup, popup.modalBg, ...spec.areas.map(key => popup[key])]);
    for (const [area, stop] of areas) if (!popup.parent || !targets.has(area)) { stop(); areas.delete(area); }
    if (!popup.parent) return;
    for (const area of targets) {
      if (!area?.on || !area.off || areas.has(area)) continue;
      const click = event => {
        if (!backgroundClick(event, area) || !canDismiss(popup, spec)) return;
        const entry = entryFor(popup, binding);
        if (entry && obsolete(entry, spec) && dismiss(popup, binding, entry)) event.stopPropagation?.();
      };
      area.on('click', binding, click);
      areas.set(area, () => area.off('click', binding, click));
    }
  }

  function redirectExistingClicks(popup, binding) {
    // Some preloaded windows bind instance callbacks before the core starts.
    // Redirect only the native close callbacks on known result input targets.
    const { spec, nativeClicks } = binding;
    const textures = popup.baseInfoSp?.textureList;
    const controls = [popup, popup.modalBg, popup.closeNewBtn, popup.againBtn, ...spec.areas.map(key => popup[key]),
      ...(Array.isArray(textures) ? textures.slice(0, 128) : [])];
    for (const node of new Set(controls)) {
      if (!node?.on || !node.off) continue;
      for (const handler of [node._events?.click].flat()) {
        const method = nativeClicks.get(handler?.method);
        if (!method || handler.caller !== popup || handler.once || handler.args?.length) continue;
        const original = handler.method, replacement = popup[method];
        if (typeof replacement !== 'function' || replacement === original) continue;
        node.off('click', popup, original);
        node.on('click', popup, replacement);
        binding.redirects.push(() => {
          if (![node._events?.click].flat().some(item => item?.caller === popup && item.method === replacement)) return;
          node.off('click', popup, replacement);
          node.on('click', popup, original);
        });
      }
    }
  }

  function releaseInput(binding) {
    for (const stop of binding.areas.values()) stop();
    binding.areas.clear();
    for (const restore of binding.redirects.splice(0)) restore();
  }

  function observe(popup, binding) {
    if (!popup || binding.popup === popup) return;
    releaseInput(binding);
    binding.popup = popup;
    redirectExistingClicks(popup, binding);
  }

  function clickMvp(popup, result, invoke) {
    let click = clicks.get(popup);
    if (click?.result !== result) {
      click = { result, dispatching: false, retryAt: undefined };
      clicks.set(popup, click);
    }
    click.dispatching = true;
    queueMicrotask(() => { click.dispatching = false; });
    if (popup.hasClickClose !== false) return invoke();

    // Let the first click finish the skin animation. A subsequent click can
    // continue if the shortened tween lost its completion callback.
    const time = now();
    if (click.retryAt === undefined) {
      click.retryAt = time + CLICK_GRACE_MS;
      return invoke();
    }
    if (time >= click.retryAt) return popup.laterClose();
  }

  function bind(name, spec) {
    const prototype = game.getClass(name)?.prototype;
    const previous = bindings.get(name);
    if (prototype === previous?.prototype) return;
    previous?.scope.dispose();
    bindings.delete(name);
    if (typeof prototype?.enterWindow !== 'function' || typeof prototype.Close !== 'function') return;
    const binding = { name, spec, prototype, scope: new ResourceScope(), areas: new Map(), redirects: [], advances: [], nativeClicks: new Map() };
    const { scope: hooks } = binding;
    bindings.set(name, binding);
    hooks.add(() => releaseInput(binding));
    hooks.patch(prototype, 'enterWindow', original => function (result, ...args) {
      clicks.delete(this);
      const entry = remember(this, binding, spec.field === 'msgGameOver' ? args[0] : result);
      entry.opening = true;
      try { return Reflect.apply(original, this, [result, ...args]); }
      finally {
        entry.opening = false;
        entry.result = this[spec.field];
        if (this.parent) {
          rememberOrigin(this, binding, entry);
          observe(this, binding);
          observeAreas(this, binding);
          // Native window registration continues after enterWindow returns.
          if (name === 'GameMvpWindow' && autoCloseMvp) queueMicrotask(() => {
            if (entries.get(this) === entry && sceneDeparted(entry.origin)) dismiss(this, binding, entry);
          });
        }
      }
    });
    for (const method of spec.advance) {
      if (typeof prototype[method] !== 'function') continue;
      binding.advances.push(prototype[method]);
      hooks.patch(prototype, method, original => function (...args) {
        const entry = entryFor(this, binding);
        if (entry?.abandoned) return;
        if (entry?.result && !spec.standalone?.(this) && !this.isShare && obsolete(entry, spec)) {
          if (name === 'GameMvpWindow' && autoCloseMvp && sceneDeparted(entry.origin)) dismiss(this, binding, entry);
          return;
        }
        return Reflect.apply(original, this, args);
      });
    }
    for (const method of spec.click) {
      if (typeof prototype[method] !== 'function') continue;
      binding.nativeClicks.set(prototype[method], method);
      hooks.patch(prototype, method, original => function (...args) {
        // One Laya click can reach both the MVP sprite and its popup, even
        // after the first listener has synchronously cleared the result.
        if (name === 'GameMvpWindow' && clicks.get(this)?.dispatching) return;
        const entry = entryFor(this, binding);
        if (entry?.abandoned) return;
        const invoke = () => Reflect.apply(original, this, args);
        if (entry && canDismiss(this, spec)) {
          const event = args[0], area = event?.currentTarget;
          if (obsolete(entry, spec) && (method !== 'onModalClick' || !area || backgroundClick(event, area)) && dismiss(this, binding, entry)) {
            event?.stopPropagation?.();
            return;
          }
          if (name === 'GameMvpWindow' && this.gameResult?.MvpResult) return clickMvp(this, this.gameResult, invoke);
        }
        return invoke();
      });
    }
  }

  function refresh() {
    for (const [name, spec] of Object.entries(WINDOWS)) bind(name, spec);
    const manager = findNativeListenerOwner(game.getDispatcher?.(), ['OPEN_WINDOW', 'HIDE_WINDOW'], owner =>
      typeof owner?.GetWindowData === 'function' || typeof owner?.GetInstanceWindow === 'function');
    for (const binding of bindings.values()) {
      const { name } = binding;
      const existing = read(() => manager.GetWindowData(name)) || read(() => manager.GetInstanceWindow(name));
      if (existing && Object.prototype.isPrototypeOf.call(binding.prototype, existing) && existing.parent) observe(existing, binding);
      const popup = binding.popup;
      if (!popup) continue;
      observeAreas(popup, binding);
      if (!popup.parent || popup.destroyed) { releaseInput(binding); binding.popup = undefined; continue; }
      const entry = entryFor(popup, binding);
      if (entry && name === 'GameMvpWindow' && autoCloseMvp && sceneDeparted(entry.origin)) dismiss(popup, binding, entry);
    }
  }

  scope.add(() => { for (const binding of bindings.values()) binding.scope.dispose(); bindings.clear(); });
  refresh();
  scope.add(sceneWatch.watch(refresh, 500, true));
}
