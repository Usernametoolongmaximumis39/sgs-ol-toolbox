import { findNativeListenerOwner } from '../shared/native-manager.js';
import { read } from '../shared/safe-read.js';
import { isShanheBattle, SHANHE_BATTLE_SCENE, SHANHE_MAP_SCENES } from '../shared/shanhe-scenes.js';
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
  const isViewer = (scene, context = game.getClass('GameContext')) => game.isReplay(scene) || read(() => context.IsViewerOrReplay()) === true;
  const shanheSources = new WeakMap(), finishedResults = new WeakSet(), runSummaries = new WeakSet();
  const shanhePrototypes = new WeakSet();
  let watchedScene, watchedManager, stopManager, pending;

  function releasePending(retire = false) {
    if (!pending) return;
    const { hooks, effect, callback, held } = pending;
    pending = null;
    hooks.dispose();
    // Only retire a continuation that we kept alive past its original call.
    if (retire && held && effect.playEndEvent === callback) read(() => { effect.playEndEvent = null; });
  }

  function watchFinalEffect(current) {
    // A temporarily empty scene layer is not evidence of a different fight.
    // Keep observing the old effect until it finishes or its owner changes.
    const scene = current ?? pending?.scene;
    const effect = scene?.killEffect, result = scene?.gameManager?.GameOverData;
    const callback = effect?.playEndEvent;
    if (pending) {
      if (pending.scene === scene && pending.effect === effect && pending.result === result &&
          pending.callback === callback && scene.isNormalOver && !scene.destroyed && effect.parent === scene) return;
      releasePending(true);
    }
    if (!current?.isNormalOver || scene.destroyed || !result || typeof result !== 'object' ||
        typeof callback !== 'function' || effect.playEndEvent !== callback || effect.parent !== scene || !Array.isArray(effect.playQueue) ||
        typeof effect.AddPlayEndEvent !== 'function' || typeof effect.OnPlayEndEvent !== 'function' ||
        typeof effect.IsPlaying !== 'function' || typeof scene.gameOverHandler !== 'function' || isViewer(scene)) return;

    const hooks = new ResourceScope();
    const state = { hooks, scene, effect, callback, result, held: false };
    pending = state;
    try {
      hooks.patch(effect, 'OnPlayEndEvent', original => function (...args) {
        if (this === effect && pending === state) {
          if (this.playEndEvent !== callback || isViewer(scene)) releasePending();
          else if (this.parent !== scene || scene.killEffect !== this || !scene.isNormalOver || fightDeparted(result, scene)) {
            // getScene() can synchronously notify us about a replacement.
            if (pending === state) releasePending(true);
          } else if (pending === state && this.playQueue?.length === 0) {
            // Native code clears its single completion slot AFTER calling it.
            // If another effect is playing, gameOverHandler tries to requeue in
            // that occupied slot and the result is lost. Let the last effect
            // consume the original callback. Never stall a nonempty play queue.
            if (read(() => this.killEffectDict?.count > 0 && this.IsPlaying()) === true) { state.held = true; return; }
            releasePending();
          }
        }
        return Reflect.apply(original, this, args);
      });
      if (typeof effect.destroy === 'function') hooks.patch(effect, 'destroy', original => function (...args) {
        if (this === effect && pending === state) releasePending(true);
        return Reflect.apply(original, this, args);
      });
    } catch { releasePending(); }
  }

  function watchGameOver(scene) {
    const manager = read(() => scene?.gameManager);
    if (watchedScene !== scene || watchedManager !== manager) {
      stopManager?.();
      stopManager = null;
      watchedScene = scene;
      watchedManager = manager;
      // The effect manager can first appear on the final hit between polls.
      if (typeof manager?.on === 'function' && typeof manager.off === 'function' && typeof scene.gameOverHandler === 'function') {
        const observe = () => {
          if (!scope.closed && watchedScene === scene && watchedManager === manager) read(() => watchFinalEffect(scene));
        };
        read(() => manager.on('GAME_OVER_EVENT', observe, observe));
        stopManager = () => read(() => manager.off('GAME_OVER_EVENT', observe, observe));
      }
    }
    if (pending || read(() => scene?.isNormalOver)) read(() => watchFinalEffect(scene));
  }

  function fightDeparted(result, scene) {
    if (scene.destroyed) return true;
    const current = game.getScene();
    if (current && current !== scene) return true;
    // ServerProxy_GameOver stores the exact packet before notifying the scene.
    const owned = read(() => scene.gameManager.GameOverData);
    return owned !== undefined && owned !== result;
  }

  function shanheResultExpired(result, scene) {
    return finishedResults.has(result) || runSummaries.has(scene) || fightDeparted(result, scene);
  }

  function windowManager() {
    return findNativeListenerOwner(game.getDispatcher?.(), ['OPEN_WINDOW', 'HIDE_WINDOW'], owner =>
      typeof owner?.GetWindowData === 'function' || typeof owner?.GetInstanceWindow === 'function');
  }

  function registeredWindow(manager, name) {
    return read(() => manager.GetWindowData(name)) || read(() => manager.GetInstanceWindow(name));
  }

  function retireShanheAnimation(scene) {
    // gameOverHandler queues itself here during the final kill animation. If
    // replayed it clears all windows before it even asks for the result popup.
    const effect = scene.killEffect;
    if (pending?.scene === scene) releasePending(true);
    if (scene.isNormalOver && effect?.parent === scene && typeof effect.AddPlayEndEvent === 'function' &&
        typeof effect.OnPlayEndEvent === 'function' && typeof effect.playEndEvent === 'function') effect.playEndEvent = null;
  }

  function bindShanheScenes() {
    const battle = game.getClass(SHANHE_BATTLE_SCENE)?.prototype;
    if (battle && !shanhePrototypes.has(battle) && typeof battle.showGameResultWindow === 'function') {
      shanhePrototypes.add(battle);
      scope.patch(battle, 'showGameResultWindow', original => function (result, ...args) {
        if (result && typeof result === 'object') {
          if (isViewer(this)) shanheSources.delete(result);
          else {
            if (shanheResultExpired(result, this)) return;
            shanheSources.set(result, this);
          }
        }
        return Reflect.apply(original, this, [result, ...args]);
      });
      for (const method of ['ReInit', 'removeEventListener']) {
        if (typeof battle[method] !== 'function') continue;
        scope.patch(battle, method, original => function (...args) {
          if (!isViewer(this)) {
            const prior = read(() => this.gameManager.GameOverData);
            if (prior && typeof prior === 'object') finishedResults.add(prior);
            retireShanheAnimation(this);
          }
          if (method === 'ReInit') runSummaries.delete(this);
          return Reflect.apply(original, this, args);
        });
      }
    }
    const ending = game.getClass('RogueZhanJiWindow')?.prototype;
    if (ending && !shanhePrototypes.has(ending) && typeof ending.Show === 'function') {
      shanhePrototypes.add(ending);
      scope.patch(ending, 'Show', original => function (...args) {
        const scene = game.getScene();
        const liveSummary = args[0] && !args[1] && isShanheBattle(scene) && !isViewer(scene);
        const shown = Reflect.apply(original, this, args);
        // The live run summary supersedes the battle result even while its art loads.
        if (liveSummary) {
          runSummaries.add(scene);
          retireShanheAnimation(scene);
        }
        return shown;
      });
    }
  }

  function capture(spec) {
    const scene = game.getScene();
    const context = game.getClass('GameContext');
    const viewer = isViewer(scene, context);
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
    const origin = !current.viewer && current.battle && sceneDeparted(previous) ? previous : current;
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
      if (name === 'GameResultWindow' && (shanheSources.has(result) || read(() => result.IsPveRoguelike) === true)) {
        let source = shanheSources.get(result);
        const scene = game.getScene();
        const live = !isViewer(scene);
        if (!source && live && isShanheBattle(scene)) {
          source = scene;
          shanheSources.set(result, source);
        }
        if (source ? shanheResultExpired(result, source) : live && SHANHE_MAP_SCENES.has(scene?.SceneName)) {
          // A slow native Show may call enterWindow after another fight starts.
          // Only reclaim the pending instance; a newer visible result owns its UI.
          if (!this.parent && !this.destroyed && registeredWindow(windowManager(), name) === this) this.Close();
          return;
        }
      }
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
        const result = this.gameResult ?? entries.get(this)?.result;
        const source = name === 'GameResultWindow' && shanheSources.get(result);
        if (source && (this.gameResult !== result || shanheResultExpired(result, source))) return;
        const entry = entryFor(this, binding);
        if (entry?.abandoned) return;
        if (entry?.result && !spec.standalone?.(this) && !this.isShare && obsolete(entry, spec)) {
          if (name === 'GameMvpWindow' && autoCloseMvp && sceneDeparted(entry.origin)) dismiss(this, binding, entry);
          return;
        }
        if (source) {
          finishedResults.add(result);
          try { return Reflect.apply(original, this, args); }
          catch (error) { finishedResults.delete(result); throw error; }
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
    watchGameOver(game.getScene());
    bindShanheScenes();
    for (const [name, spec] of Object.entries(WINDOWS)) bind(name, spec);
    const manager = windowManager();
    for (const binding of bindings.values()) {
      const { name } = binding;
      const existing = registeredWindow(manager, name);
      if (existing && Object.prototype.isPrototypeOf.call(binding.prototype, existing) && existing.parent) observe(existing, binding);
      const popup = binding.popup;
      if (!popup) continue;
      observeAreas(popup, binding);
      if (!popup.parent || popup.destroyed) { releaseInput(binding); binding.popup = undefined; continue; }
      const entry = entryFor(popup, binding);
      const source = name === 'GameResultWindow' && shanheSources.get(entry?.result);
      if (source && existing === popup && fightDeparted(entry.result, source)) dismiss(popup, binding, entry);
      if (entry && name === 'GameMvpWindow' && autoCloseMvp && sceneDeparted(entry.origin)) dismiss(popup, binding, entry);
    }
  }

  scope.add(() => { for (const binding of bindings.values()) binding.scope.dispose(); bindings.clear(); });
  scope.add(() => { stopManager?.(); releasePending(); });
  scope.add(game.onSceneChange?.(watchGameOver));
  refresh();
  scope.add(sceneWatch.watch(refresh, 500, true));
}
