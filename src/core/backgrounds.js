import { ResourceScope } from './resources.js';
import { createBackgroundMotion, createSkinBackgroundMotion, createWallpaperMotion } from './background-motion.js';
import { backgroundImageBlob, localBackgroundImage, readLocalBackground, readLocalBackgroundFile } from './background-local.js';
import { BackgroundHistory, backgroundHistoryId } from './background-history.js';
import { backgroundFraming } from '../shared/background-framing.js';
import { followOfficialBackground } from './background-official.js';
import { rememberBackground, prepareBackgroundImage } from './background-capture.js';
import { findBackgroundLayer, backgroundImageMethod } from '../shared/background-layer.js';
import { read } from '../shared/safe-read.js';
import { nativeSeat } from './seat.js';
import { isEmbeddedClassicGamePage } from './official-entry-page.js';
import { supportsSkinBackgroundAttack } from '../shared/skin-detail.js';
import { isShanheBattle, isShanheSeatPending, SHANHE_MAP_SCENES } from '../shared/shanhe-scenes.js';
import { isShanheWallpaperPending, shanheWallpaperSelection } from '../shared/shanhe-wallpaper.js';

const skinQualitySetting = 'backgrounds:skinQuality';
const globalBackgroundSetting = 'backgrounds:globalBackground';
const framingPrefix = 'backgrounds:framing:';
const startupScene = /(?:^|\.)(?:LoginScene|LoadingScene|CreateUserScene|CreateRoleScene|MainNullScene)$/;
const battleWallpaperMethods = ['SetWallPaperById', 'SetWallPaperByUrl', 'OnNormalWallPaperChange', 'onWallPaperChange'];

// The last hit, result, MVP and history windows belong to the same battle.
// Seats can disappear before those windows close, and the scene layer can
// briefly be empty. Only retain an existing binding, never start one here.
function settlingBattle(binding, current) {
  if (!binding || binding.global || current && current !== binding.scene) return false;
  const { scene } = binding;
  if (scene.destroyed) return false;
  const manager = read(() => scene.gameManager);
  if (manager && binding.manager && manager !== binding.manager) return false;
  // A result packet and the seat models can be cleared between windows.
  // Remember the transition on this binding only, including on late attachment.
  if (binding.settling) return true;
  if (read(() => scene.isNormalOver) === true || read(() => manager?.IsGameOver) === true ||
      read(() => manager?.GameOverData)) binding.settling = true;
  return binding.settling === true;
}

function watchBattleEnd(binding) {
  // Observe the same notification as the table, even if no poll sees the
  // packet. The result, MVP and history completion events do not leave it.
  const { scene, scope } = binding;
  const manager = read(() => scene.gameManager);
  if (!manager) return;
  binding.manager = manager;
  if (typeof manager.on !== 'function' || typeof manager.off !== 'function') return;
  const onOver = () => { binding.settling = true; };
  read(() => manager.on('GAME_OVER_EVENT', scope, onOver));
  scope.add(() => manager.off('GAME_OVER_EVENT', scope, onOver));
}

function findReplacement(binding, stage) {
  const layer = findBackgroundLayer(stage);
  return layer && layer !== binding.layer && layer.displayedInStage !== false;
}

function globalBackgroundGap(binding, scene, stage) {
  return binding && binding.stage === stage && !binding.layer.destroyed &&
    (!scene || binding.layer.displayedInStage === false && canUseGlobalBackground(scene)) &&
    !findReplacement(binding, stage);
}

function battleReplaced(binding, scene) {
  if (binding.global) return false;
  if (binding.scene.destroyed) return true;
  const manager = scene === binding.scene && read(() => scene.gameManager);
  return Boolean(manager && binding.manager && manager !== binding.manager);
}

// GameStartPlay can reset before GAME_OVER_EVENT. A disappearing seat is
// teardown evidence only on a table that previously had one. Do not latch
// settlement here: a reused table with live seats must check readiness again.
function shanheTableClosing(binding) {
  const { scene } = binding;
  if (!isShanheBattle(scene)) return false;
  const present = read(() => {
    const ui = scene.SelfSeatUi ?? scene.selfSeatUI;
    const seat = ui && (ui.Seat ?? ui.seat);
    return ui && !ui.destroyed && (seat ? !seat.destroyed : !('Seat' in ui || 'seat' in ui));
  });
  if (present) binding.hadSeat = true;
  return scene.initialized === false || (binding.hadSeat && !present);
}

function waitingForShanheWallpaper(scene, registry, binding = registry.binding) {
  if (!isShanheBattle(scene) || settlingBattle(binding, scene)) return false;
  // Seat and listener readiness gate entry only. A reused scene can go back
  // to pre-game on the same manager, in which case check readiness again.
  if (binding && binding === registry.binding && !binding.global && binding.scene === scene && !battleReplaced(binding, scene)) {
    const manager = read(() => scene.gameManager);
    if (shanheTableClosing(binding) || read(() => manager?.GameStartPlay ?? manager?.gameStartPlay) !== false) return false;
  }
  const { game, window } = registry;
  // The embedded client can send chapter wallpaper events while constructing
  // the seats. Leave the native callbacks in place through that handoff.
  if (read(() => isEmbeddedClassicGamePage(window)) &&
      isShanheSeatPending(scene, read(() => scene.SelfSeatUi ?? scene.selfSeatUI))) return true;
  const selection = read(() => shanheWallpaperSelection(scene, game.getDispatcher?.()));
  return isShanheWallpaperPending(scene, selection);
}

function lobby(scene) {
  return /(?:^|\.)(?:HallScene|ModeScene|ActivityModeScene|LobbyScene)$/.test(scene?.SceneName || scene?.sceneName || scene?.name);
}

function canUseGlobalBackground(scene) {
  if (!scene || scene.destroyed || scene.initialized === false || isShanheBattle(scene)) return false;
  const name = scene.SceneName || scene.sceneName || scene.name || scene.constructor?.name;
  return Boolean(name && name !== 'Object' && !startupScene.test(name));
}

function missingTexture(laya, url, texture) {
  return texture?.destroyed || (laya?.loader?.getRes && !laya.loader.getRes(url));
}

function fitBackground(width, height, viewportWidth, viewportHeight, scaleFor, framing) {
  if (![width, height, viewportWidth, viewportHeight].every(n => Number.isFinite(n) && n > 0)) return null;
  const scale = scaleFor(viewportWidth / width, viewportHeight / height) * ((framing?.zoom ?? 100) / 100);
  return { width, height, scale,
    x: (viewportWidth - width * scale) / 2 + viewportWidth * (framing?.x ?? 0) / 100,
    y: (viewportHeight - height * scale) / 2 + viewportHeight * (framing?.y ?? 0) / 100 };
}

export function containBackground(width, height, viewportWidth, viewportHeight) {
  return fitBackground(width, height, viewportWidth, viewportHeight, Math.min);
}

function backgroundViewport(layer, win) {
  // The native layer's clipping rectangle already uses unscaled game units.
  const viewport = layer.scrollRect;
  if (viewport?.width > 0 && viewport.height > 0) return viewport;
  const { gameWidth: width, gameHeight: height } = win.SystemContext || {};
  return { width, height };
}

export function backgroundSpec(value) {
  if (!value || typeof value.name !== 'string' || !value.name.trim() || value.name.length > 160) throw new Error('背景名称无效');
  const url = String(value.url || '');
  if (url.length > 4096 || !/^(https?:\/\/|res\/)/.test(url)) throw new Error('背景须为游戏资源路径或 HTTP(S) 图片');
  if (/^https?:/.test(url)) { const parsed = new URL(url); if (parsed.username || parsed.password) throw new Error('背景地址不能包含凭据'); }
  const result = { name: value.name.trim(), url };
  if (value.officialWallpaper === true) {
    result.officialWallpaper = true;
    if (typeof value.officialWallpaperWide === 'boolean') result.officialWallpaperWide = value.officialWallpaperWide;
    if (value.wallpaperMotion) {
      const { kind, url } = value.wallpaperMotion;
      if (kind !== 'spine' && kind !== 'bone') throw new Error('官方动态背景类型无效');
      result.wallpaperMotion = Object.freeze({ kind, url: backgroundSpec({ name: '动态资源', url }).url });
    }
  }
  if (value.dynamic === null) result.dynamic = null;
  if (value.dynamic != null) {
    const d = value.dynamic;
    if (!['bone', 'spine', 'video'].includes(d.kind)) throw new Error('动态背景类型无效');
    const dynamicUrl = backgroundSpec({ name: '动态资源', url: d.url }).url;
    if (![d.width, d.height].every(n => Number.isFinite(n) && n > 0 && n <= 16384)) throw new Error('动态背景尺寸无效');
    if (d.parts != null && (!Array.isArray(d.parts) || d.parts.length > 16 || d.parts.some(p => !/^[\w-]{1,80}$/.test(p)) || new Set(d.parts).size !== d.parts.length || d.parts.includes('beijing'))) throw new Error('动态背景分层无效');
    result.dynamic = Object.freeze({ kind: d.kind, url: dynamicUrl.replace(/\/$/, ''), width: d.width, height: d.height, modern: d.modern === true, parts: Object.freeze([...(d.parts || [])]),
      ...(typeof d.attack === 'boolean' ? { attack: d.attack } : {}) });
  }
  result.animated = result.officialWallpaper ? Boolean(result.wallpaperMotion) : value.animated !== false;
  result.attackEffects = value.attackEffects !== false;
  return Object.freeze(result);
}

const ATTACK_SKILL = new Map([[1, 'slash'], [11111, 'slash'], [11112, 'slash'], [11114, 'slash'], [8, 'attack'], [9, 'attack'], [10, 'attack']]);
const ATTACK_CARDS = new Map([
  ['杀', 'slash'], ['火杀', 'slash'], ['雷杀', 'slash'], ['冰杀', 'slash'],
  ['火焰杀', 'slash'], ['雷电杀', 'slash'], ['冰霜杀', 'slash'],
  ['决斗', 'attack'], ['南蛮入侵', 'attack'], ['万箭齐发', 'attack'],
]);

function watchBackgroundAttack(game, scene, scope, play) {
  const currentSeat = () => {
    const seat = nativeSeat(game.getSelfSeatUI?.());
    return seat?.IsSelf === false ? null : seat;
  };
  let seat, release;
  const trigger = (kind, useType) => {
    if (kind === 'attack' || (kind === 'slash' && Number(useType) === 1)) play();
  };
  return enabled => {
    const next = enabled ? currentSeat() : null;
    if (next === seat) return;
    release?.(); seat = next;
    if (typeof seat?.on !== 'function' || typeof seat.off !== 'function') return;
    const bound = seat;
    const isCurrent = () => !scope.closed && game.getScene() === scene && game.isInGame() && currentSeat() === bound;
    // These are the same seat events the game's portrait animator listens to.
    const card = (id, useType) => {
      try {
        if (!isCurrent()) return;
        const meta = game.getCardMeta?.(id);
        trigger(meta?.firstSkillId > 0 ? ATTACK_SKILL.get(meta.firstSkillId) : ATTACK_CARDS.get(meta?.name), useType);
      } catch { /* Keep native USE_CARD listeners running during a scene handoff. */ }
    };
    const skillCard = (id, useType) => {
      try { if (isCurrent()) trigger(ATTACK_SKILL.get(Number(id)), useType); }
      catch { /* A retired animation may already be destroyed. */ }
    };
    release = scope.add(() => {
      bound.off('USE_CARD', scope, card);
      bound.off('USE_SKILL_CARD', scope, skillCard);
    });
    bound.on('USE_CARD', scope, card);
    bound.on('USE_SKILL_CARD', scope, skillCard);
  };
}

// Only the current battle instance is wrapped. Native weather, URL-based skill
// backgrounds and SpecialBackground children (notably Pei Xiu) keep ownership.
export class BackgroundRegistry {
  constructor({ window, game, settings, scope, sceneWatch }) {
    Object.assign(this, { window, game, settings, scope });
    this.providers = new Set(); this.listeners = new Set(); this.binding = null;
    this.ready = null; this.loading = null; this.failed = null; this.ticket = 0;
    this.status = '跟随游戏背景';
    this.history = new BackgroundHistory(window, () => { if (!scope.closed) this.emit(); });
    const refresh = () => this.refresh();
    if (sceneWatch) scope.add(sceneWatch.watch(refresh, 500, true));
    else scope.interval(refresh, 500);
    scope.add(() => {
      this.cancelImport(); this.cancelLoad(); this.listeners.clear();
      try { this.detachOfficial(); this.detach(true); } finally { this.dropLocalImage(); }
    });
    if (window.addEventListener && settings.prefix) scope.listen(window, 'storage', event => {
      if (event.storageArea !== settings.storage) return;
      if (event.key === settings.prefix + 'battleBackground' || event.key === null) this.selectionChanged();
      if (event.key === settings.prefix + skinQualitySetting) { this.refresh(); this.emit(); }
      if (event.key === settings.prefix + globalBackgroundSetting) this.globalBackgroundChanged();
      if (event.key === settings.prefix + framingPrefix + this.currentHistoryId) this.framingChanged();
    });
  }
  get current() { return this.settings.get('battleBackground', null); }
  get globalBackground() { return this.settings.get(globalBackgroundSetting, false) === true; }
  get currentHistoryId() { return backgroundHistoryId(this.current); }
  get framing() {
    const choice = this.current;
    const id = !choice?.officialWallpaper && backgroundHistoryId(choice);
    return id ? backgroundFraming(this.settings.get(framingPrefix + id)) : null;
  }
  setFraming(owner, id, value) {
    if (owner !== 'backgrounds' || !this.providers.has(owner) || !id || id !== this.currentHistoryId || this.current.officialWallpaper) return;
    this.settings.set(framingPrefix + id, backgroundFraming(value));
    this.framingChanged();
  }
  framingChanged() {
    // Reposition the existing players. Re-selecting would restart playback,
    // rewrite history and take the layer back from active skill effects.
    this.binding?.reframe?.();
    this.emit('framing');
  }
  isActive(owner) { return this.providers.has(owner); }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(reason) { for (const fn of this.listeners) { try { fn(reason); } catch { /* subscriber isolation */ } } }
  state(text) { if (this.status !== text) { this.status = text; this.emit(); } }
  register(owner) {
    if (this.providers.has(owner)) throw new Error('背景提供方已注册');
    const current = this.current;
    if (current?.owner === owner) this.history.remember(current, null, { seed: true });
    this.providers.add(owner); this.refresh(); this.emit();
    let active = true;
    return () => {
      if (!active) return;
      active = false; this.providers.delete(owner);
      if (this.importing?.owner === owner) this.cancelImport();
      this.retryAt = 0; this.loadAttempts = 0; this.refresh(); this.emit();
    };
  }
  select(owner, spec) {
    if (!this.providers.has(owner)) throw new Error('背景提供方未启用');
    this.saveSelection(spec ? { ...backgroundSpec(spec), owner } : null);
  }
  registerSkinMotion(load, { quality = false } = {}) {
    this.skinMotion = load;
    this.skinQualityAvailable = quality;
    this.emit();
    return () => {
      if (this.skinMotion !== load) return;
      this.skinMotion = null;
      this.skinQualityAvailable = false;
      this.emit();
    };
  }
  setSkinQuality(owner, quality) {
    if (owner !== 'backgrounds' || !this.providers.has(owner) || !this.skinQualityAvailable || !['high', 'low'].includes(quality)) return;
    if (this.settings.get(skinQualitySetting, 'high') === quality) return;
    this.settings.set(skinQualitySetting, quality);
    this.refresh();
    this.emit();
  }
  setGlobalBackground(owner, enabled) {
    if (owner !== 'backgrounds' || !this.providers.has(owner) || this.globalBackground === (enabled === true)) return;
    this.settings.set(globalBackgroundSetting, enabled === true);
    this.globalBackgroundChanged();
  }
  globalBackgroundChanged() {
    this.retryAt = 0;
    this.refresh();
    if (!this.globalBackground) this.nativeBackground = null;
    this.emit();
  }
  setAnimated(owner, enabled) {
    const choice = this.current;
    if (choice?.owner !== owner || choice.officialWallpaper || !this.providers.has(owner)) return;
    if (choice.skinMotion !== true && !choice.localVideo) { if (!choice.localImageId) this.select(owner, { ...choice, animated: enabled }); return; }
    if (choice.animated === enabled) return;
    const next = { ...choice, animated: enabled };
    this.settings.set('battleBackground', next);
    if (choice.localVideo) this.history.remember(next, null, { archived: true });
    this.selectionChanged();
  }
  setAttackEffects(owner, enabled) {
    const choice = this.current;
    if (choice?.owner !== owner || !this.providers.has(owner) || !supportsSkinBackgroundAttack(choice.dynamic)) return;
    this.settings.set('battleBackground', { ...choice, attackEffects: enabled === true });
    if (!enabled) this.binding?.motion?.stopAttack();
    this.refresh(); this.emit();
  }
  selectLocal(owner, file, { skinKey, skinMotion, animated, isCurrent = () => true } = {}) {
    return this.selectPrepared(owner, isCurrent, async signal => {
      const image = owner === 'backgrounds' && !skinKey
        ? await readLocalBackgroundFile(this.window, file, signal)
        : await readLocalBackground(this.window, file, Boolean(skinKey));
      return { image, spec: {
        name: file.name?.trim().slice(0, 160) || (image.video ? '本地视频' : '本地图片'),
        animated: Boolean(image.video || skinMotion && animated), dynamic: null,
        ...(image.video && { localVideo: true }),
        ...(skinKey && { skinKey, skinMotion: Boolean(skinMotion) }),
      } };
    });
  }
  restoreHistory(owner, historyId, { animated, attackEffects, isCurrent = () => true } = {}) {
    return this.selectPrepared(owner, isCurrent, async () => {
      if (owner !== 'backgrounds' || typeof historyId !== 'string') throw new Error('背景记录无效');
      const { spec, image } = await this.history.restore(historyId);
      const playback = animated ?? spec.animated;
      return { image, archived: true, spec: { ...spec, attackEffects: attackEffects ?? spec.attackEffects,
        animated: spec.localVideo ? spec.animated !== false : image ? spec.skinMotion === true && playback : playback,
        ...(image && { historyId }) } };
    });
  }
  cancelImport() {
    const pending = this.importing;
    this.importing = null;
    pending?.controller.abort();
  }
  async selectPrepared(owner, isCurrent, prepare) {
    if (this.scope.closed || !this.providers.has(owner)) throw new Error('背景提供方未启用');
    this.cancelImport();
    const pending = this.importing = { owner, controller: new AbortController() };
    const canSave = () => this.importing === pending && isCurrent();
    let id;
    try {
      const { spec, image, archived } = await prepare(pending.controller.signal);
      if (!canSave()) return false;
      if (!image) {
        this.select(owner, spec);
        return true;
      }
      // IndexedDB stores the bytes directly for browsers without in-store Blob support.
      id = await localBackgroundImage(this.window, 'readwrite', store => store.add(image));
      if (!canSave()) return false;
      this.saveSelection({ ...spec, localImageId: id, owner }, image, archived);
      id = undefined;
      return true;
    } catch (error) {
      if (canSave()) throw error;
      return false;
    } finally {
      if (this.importing === pending) this.importing = null;
      this.removeLocalImage(id);
    }
  }
  removeLocalImage(id) {
    if (Number.isSafeInteger(id) && id > 0) void localBackgroundImage(this.window, 'readwrite', store => store.delete(id)).catch(() => {});
  }
  saveSelection(choice, image, archived) {
    const previous = this.current;
    const previousId = previous?.localImageId;
    this.settings.set('battleBackground', choice);
    this.history.remember(choice, archived ? null : image, { archived });
    const picked = !choice?.officialWallpaper && backgroundHistoryId(choice) !== backgroundHistoryId(previous);
    this.selectionChanged(picked && choice ? 'picked' : undefined, image && { id: choice.localImageId, image });
    if (previousId && previousId !== choice?.localImageId) {
      // Let the history copy finish before releasing a legacy active image.
      void this.history.pending.then(() => this.removeLocalImage(previousId));
    }
  }
  selectionChanged(reason, prepared) {
    this.cancelImport();
    this.yieldedScene = this.binding?.yielded ? this.binding.scene : this.yieldedScene;
    this.cancelLoad(); this.ready = this.failed = null;
    this.retryAt = 0; this.loadAttempts = 0;
    try { this.detach(true); } catch { /* The scene can disappear during a switch. */ }
    this.dropLocalImage(); this.refresh(false, prepared); this.emit(reason);
  }
  dropLocalImage() {
    const asset = this.localImage;
    this.localImage = null;
    this.imageTexture = this.imageSize = null;
    if (!asset?.objectUrl) return;
    try { asset.loader?.clearRes?.(asset.url); }
    catch { /* The native loader may already be tearing down. */ }
    finally {
      this.window.URL.revokeObjectURL(asset.objectUrl);
      if (asset.video) this.window.URL.revokeObjectURL(asset.video.url);
    }
  }
  localUrl(id, { localVideo, animated }, prepared) {
    if (this.localImage?.id !== id) {
      this.dropLocalImage();
      const asset = this.localImage = { id };
      // Reuse the committed import only during this refresh. Don't hold a
      // second copy of a large video while waiting in the lobby for a game.
      const source = prepared?.id === id ? Promise.resolve(prepared.image)
        : localBackgroundImage(this.window, 'readonly', store => store.get(id));
      source.then(image => {
        if (this.localImage !== asset) return;
        if (!image) throw new Error(localVideo ? '本地视频已丢失，请重新选择' : '本地图片已丢失，请重新选择');
        const blob = backgroundImageBlob(this.window, image);
        asset.objectUrl = this.window.URL.createObjectURL(blob);
        // The game sends URLs without :// through its resource path formatter.
        // An inert fragment keeps blob:null URLs local in the file-origin client.
        asset.url = asset.objectUrl.includes('://') ? asset.objectUrl : asset.objectUrl + '#://';
        if (localVideo && animated !== false && image.video?.bytes?.byteLength && image.video.width > 0 && image.video.height > 0) {
          const { width, height } = image.video;
          asset.video = { kind: 'video', width, height, url: this.window.URL.createObjectURL(backgroundImageBlob(this.window, image.video)) };
        }
        this.refresh();
      }).catch(error => {
        if (this.localImage !== asset) return;
        asset.error = error?.message || String(error);
        this.refresh();
      });
    }
    if (!this.localImage.url) this.state(this.localImage.error || (localVideo ? '正在读取本地视频' : '正在读取本地图片'));
    return this.localImage.url;
  }
  prepareOriginalScreenshot(tx) {
    const official = this.officialBinding;
    const native = official?.activeOverride;
    if (native && !official.layer.destroyed && official.layer.displayedInStage !== false) {
      const image = native.method === backgroundImageMethod(official.layer);
      prepareBackgroundImage(tx, official.layer, official.frame, this.window.Laya,
        image ? native.args : null, image ? null : native.args[0]);
    }
    const b = this.binding;
    if (!b || b.layer.destroyed || b.layer.displayedInStage === false) return;
    // Do not call show(false): that would pause players and abort attacks.
    for (const node of [b.fill, b.motion?.root]) if (node && !node.destroyed) tx.hide(node);
    for (const [node, visible] of b.covered) {
      if (!node.destroyed && node.visible === false) tx.set(node, 'visible', visible);
    }
    if (b.applied && b.layer.bg?.skin === b.url && !b.yielded && (b.global || !b.scene.currentWeatherWallPaper)) {
      prepareBackgroundImage(tx, b.layer, b.frame, this.window.Laya, b.nativeBackground?.args);
    }
  }
  detach(restore) {
    const b = this.binding; if (!b) return;
    this.binding = null; b.scope.dispose();
    if (b.global) {
      if (restore && (lobby(this.game.getScene()) || !this.game.isInGame())) {
        this.nativeBackground = null;
        if (b.applied && !b.layer.destroyed && b.layer.bg?.skin === b.url) {
          b.layer[b.imageMethod](...b.nativeBackground.args);
          b.layer.updateBgSize();
        }
      }
      return;
    }
    // The next room can request its image before the table closes. Replay it
    // after unpatching, unless another native write already took ownership.
    if (b.deferredImage && !b.layer.destroyed && b.stage === this.window.Laya?.stage &&
        b.layer.bg?.skin === b.url && (b.scene.destroyed || this.game.getScene() !== b.scene)) {
      b.layer[b.deferredImage](...b.handoffArgs);
    }
    // Never ask the game to refresh a skill-owned background on disable.
    if (restore && b.applied && !b.yielded && !b.scene.currentWeatherWallPaper && !b.scene.destroyed &&
        this.game.getScene() === b.scene && !waitingForShanheWallpaper(b.scene, this, b)) b.scene.onWallPaperChange();
  }
  refresh(restoreShanhe = false, prepared) {
    if (this.scope.closed) return;
    if (this.retryAt && Date.now() < this.retryAt) return;
    try { return this.refreshReady(restoreShanhe, prepared); }
    catch (error) { this.bindingFailed(this.binding, error); }
  }
  restoreBattleSelection(scene) {
    // True claims this restore for the selected provider, including an
    // outstanding load. A failed or disabled provider yields to the game.
    return this.providers.has(this.current?.owner) && isShanheBattle(scene) &&
      this.game.getScene() === scene && this.refresh(true) === true;
  }
  cancelLoad() {
    this.ticket++; this.loading = null;
    this.cancelTimeout?.();
    this.cancelTimeout = null;
  }
  bindingFailed(binding, error) {
    if (binding !== this.binding) return;
    this.cancelLoad();
    this.retryAt = Date.now() + 2000;
    try { this.detach(binding?.global === true); } catch { /* release partial attachment */ }
    this.state('背景接入暂未就绪，将自动重试：' + (error?.stack || error));
  }
  loadFailed(url, message) {
    this.cancelLoad(); this.failed = url;
    this.loadAttempts = (this.loadAttempts || 0) + 1;
    this.retryAt = Date.now() + Math.min(30000, 2000 * 2 ** (this.loadAttempts - 1));
    this.state(message + '；稍后自动重试');
  }
  detachOfficial(restore) {
    const binding = this.officialBinding;
    this.officialBinding = null;
    binding?.dispose(restore ?? !this.officialInBattle());
  }
  officialInBattle() {
    return !lobby(this.game.getScene()) && (this.game.isInGame() || read(() => this.window.GameContext.IsInGame) === true);
  }
  refreshOfficial() {
    const stage = this.window.Laya?.stage;
    const previous = this.officialBinding;
    const enabled = () => !this.current && this.globalBackground && this.providers.has('backgrounds');
    const eligible = () => enabled() && !this.officialInBattle() && canUseGlobalBackground(this.game.getScene());
    const scene = this.game.getScene();
    if (enabled() && globalBackgroundGap(previous, scene, stage) && (!scene || !this.officialInBattle())) return true;
    if (!eligible()) { this.detachOfficial(); return; }
    const dispatcher = this.game.getDispatcher?.();
    if (previous && previous.stage === stage && previous.dispatcher === dispatcher &&
        !previous.layer.destroyed && previous.layer.displayedInStage !== false) return true;
    const layer = findBackgroundLayer(stage);
    this.detachOfficial(previous?.layer === layer);
    if (!layer) return;
    const binding = followOfficialBackground({ game: this.game, layer, dispatcher, eligible,
      onApplied: () => this.state('官方背景已延用至全局') });
    if (!binding) return;
    binding.stage = stage;
    binding.frame = rememberBackground(layer);
    this.officialBinding = binding;
    this.state('等待官方背景就绪');
    try { binding.request(); }
    catch (error) { this.detachOfficial(true); throw error; }
    return true;
  }
  syncStartBackground(url) {
    const win = this.window, send = win.__SGS_TOOLBOX_USER_SETTINGS__;
    if (typeof send !== 'function' || typeof win.Image !== 'function' || this.startUrl === url || this.scope.closed) return;
    this.startUrl = url;
    const publish = image => {
      if (!this.scope.closed && this.startUrl === url) {
        Promise.resolve().then(() => send({ action: 'start-background', image })).catch(() => {});
      }
    };
    if (!url) return publish('');
    // Export only the selected artwork. Never capture the game canvas or UI.
    const img = new win.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.scope.closed || this.startUrl !== url) return;
      try {
        const canvas = win.document.createElement('canvas');
        const scale = Math.min(1, 1600 / img.naturalWidth, 1000 / img.naturalHeight);
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        publish(canvas.toDataURL('image/jpeg', 0.86));
      } catch { publish(''); }
    };
    img.onerror = () => publish('');
    try { img.src = this.localImage?.objectUrl || win.Laya?.URL?.formatURL?.(url) || url; }
    catch { publish(''); }
  }
  refreshReady(restoreShanhe, prepared) {
    let choice = this.current;
    const globalEnabled = this.globalBackground;
    if (!globalEnabled || !choice || !this.providers.has(choice.owner)) {
      if (this.providers.has('backgrounds') || this.startUrl) this.syncStartBackground('');
    }
    if (!choice || !this.providers.has(choice.owner)) {
      this.cancelLoad(); this.ready = null;
      try { this.detach(true); } finally { this.nativeBackground = null; this.dropLocalImage(); }
      if (!choice && globalEnabled && this.providers.has('backgrounds') && this.refreshOfficial()) return;
      this.detachOfficial();
      this.state(choice ? '背景插件已停用，跟随游戏背景' : '跟随游戏背景'); return;
    }
    this.detachOfficial();
    const localId = choice.localImageId;
    try {
      if (localId === undefined) backgroundSpec(choice);
      else if (!Number.isSafeInteger(localId) || localId < 1) throw new Error('本地背景编号无效');
    }
    catch (error) { this.detach(true); this.state('背景配置无效：' + error.message); return; }
    const scene = this.game.getScene();
    const laya = this.window.Laya;
    const previous = this.binding;
    if (previous && (previous.layer.destroyed || previous.stage !== laya?.stage || battleReplaced(previous, scene))) this.detach(false);
    if (this.binding && !previous.global && !previous.manager && previous.scene === scene) watchBattleEnd(previous);
    const settling = settlingBattle(this.binding, scene);
    if (this.binding?.global && globalEnabled && globalBackgroundGap(previous, scene, laya?.stage) &&
        (!scene || lobby(scene) || !this.game.isInGame())) return true;
    // Result events can arrive after the stage has already been hidden.
    // Retain a live table through this gap, but release on a real replacement.
    if (this.binding && !previous.global && (!scene || scene === previous.scene && previous.layer.displayedInStage === false)
        && !findReplacement(previous, laya.stage)) {
      previous.syncAttackSeat?.(false);
      return true;
    }
    if (this.binding && previous.layer.displayedInStage === false) this.detach(false);
    const shanhe = isShanheBattle(scene);
    if (shanhe && waitingForShanheWallpaper(scene, this)) {
      this.detach(false);
      this.yieldedScene = null;
      this.state('已保存，等待山河图背景就绪');
      return true;
    }
    // Seat teardown can precede GAME_OVER_EVENT. The mounted table still
    // owns its background, but cannot start a new one without a live game.
    const sameTable = this.binding && !previous.global && previous.scene === scene;
    const inGame = settling || shanhe || sameTable || !lobby(scene) && this.game.isInGame();
    const battle = inGame && !scene?.destroyed && battleWallpaperMethods.every(k => typeof scene?.[k] === 'function');
    const global = !inGame && globalEnabled && canUseGlobalBackground(scene);
    const preloadOnMap = !global && !inGame && SHANHE_MAP_SCENES.has(scene?.SceneName || scene?.sceneName || scene?.name);
    if (this.binding && (previous.global !== global || !global && previous.scene !== scene)) this.detach(!inGame && !global);
    if (!battle && !global && !preloadOnMap) {
      this.detach(!inGame);
      this.state(globalEnabled ? '已保存，等待游戏场景就绪' : '已保存，等待进入牌局'); return;
    }
    if (localId !== undefined) {
      const url = this.localUrl(localId, choice, prepared);
      if (!url) return !this.localImage?.error;
      choice = { ...choice, url };
      if (choice.localVideo) choice.dynamic = this.localImage.video;
    }
    if (globalEnabled) this.syncStartBackground(choice.url);
    const wallpaper = choice.officialWallpaper && choice.wallpaperMotion;
    // The native layer can evict an unused skin while a skill or another
    // scene owns the screen. Keep the binding and reload through the same ticket.
    if (!wallpaper && this.ready === choice.url && this.loading !== choice.url &&
        missingTexture(laya, choice.url, this.imageTexture)) {
      this.ready = this.imageTexture = null;
    }
    if (!wallpaper && this.ready !== choice.url) {
      if (this.loading === choice.url) return true;
      if (!laya?.loader?.load || !laya.Handler?.create) { this.state('等待游戏图片加载器'); return; }
      this.failed = null;
      this.cancelLoad();
      const ticket = this.ticket; this.loading = choice.url; this.state('正在加载背景');
      if (ticket !== this.ticket) return;
      const imageFailed = message => this.loadFailed(choice.url, message);
      const timer = setTimeout(() => {
        if (ticket !== this.ticket || this.loading !== choice.url) return;
        imageFailed('背景加载超时');
      }, 20000);
      this.cancelTimeout = this.scope.add(() => clearTimeout(timer));
      try {
        const asset = localId === undefined ? null : this.localImage;
        if (asset) asset.loader = laya.loader;
        laya.loader.load(choice.url, laya.Handler.create(null, texture => {
          if (ticket !== this.ticket || this.scope.closed) {
            if (asset && this.localImage !== asset) asset.loader.clearRes?.(choice.url);
            return;
          }
          this.cancelTimeout?.(); this.cancelTimeout = null;
          if (!texture || texture.destroyed) { imageFailed('背景加载失败'); return; }
          this.loadAttempts = 0; this.retryAt = 0;
          this.imageSize = { width: texture.sourceWidth || texture.width, height: texture.sourceHeight || texture.height };
          this.imageTexture = texture;
          // Keep the load marked through its own refresh. A freshly returned
          // texture need not be cached, and must not recursively start a load.
          this.ready = choice.url; this.refresh(shanhe);
          if (ticket === this.ticket) this.loading = null;
        }), null, laya.Loader?.IMAGE || 'image');
      } catch (error) { if (ticket === this.ticket) imageFailed('背景加载失败：' + error.message); }
      return this.loading === choice.url || (this.ready === choice.url && !this.retryAt);
    }
    if (preloadOnMap) { this.state('已保存，等待进入牌局'); return true; }
    if (choice.skinKey && !(this.imageSize?.width > this.imageSize?.height)) {
      this.detach(true); this.state('此皮肤没有可用的横版原画'); return;
    }
    const skinQuality = this.settings.get(skinQualitySetting) === 'low' ? 'low' : 'high';
    if (choice.skinMotion && choice.animated !== false && this.binding && this.binding.skinQuality !== skinQuality) this.detach(false);
    if (!this.binding) {
      const layer = findBackgroundLayer(laya?.stage);
      const viewport = layer && backgroundViewport(layer, this.window);
      if (!laya?.Sprite || !laya.Rectangle || !(viewport?.width > 0 && viewport.height > 0) || global && typeof layer[backgroundImageMethod(layer)] !== 'function') {
        this.state('等待游戏背景层与布局就绪'); return true;
      }
      const local = new ResourceScope(), b = { scene, layer, stage: laya.stage, scope: local, skinQuality, global, wallpaper,
        url: choice.url, applied: false, yielded: !global && this.yieldedScene === scene, writing: false };
      if (!wallpaper) {
        // Quality changes can recreate the player without a native repaint.
        const retained = previous?.layer === layer && previous.applied && layer.bg?.skin === previous.url;
        b.frame = retained ? (previous.scene === scene ? previous.frame : null) : rememberBackground(layer);
      }
      this.binding = b;
      const registry = this;
      const currentScene = () => read(() => global ? (lobby(registry.game.getScene()) || !registry.game.isInGame()) && canUseGlobalBackground(registry.game.getScene())
        : registry.game.getScene() === scene);
      const eligible = () => !local.closed && currentScene() &&
        (global || !scene.currentWeatherWallPaper && !b.yielded && !waitingForShanheWallpaper(scene, registry));
      const canShowMotion = () => eligible() && (Boolean(wallpaper) || layer.bg?.skin === choice.url);
      if (global && !wallpaper) {
        const pending = previous?.layer === layer && previous.handoffArgs;
        if (pending && pending[0] === layer.bg?.skin) this.nativeBackground = { layer, args: pending };
        else if (this.nativeBackground?.layer !== layer) {
          this.nativeBackground = { layer, args: [layer.bg?.skin, undefined, layer.isWideBg] };
        }
        b.nativeBackground = this.nativeBackground;
      }
      const imageMethod = b.imageMethod = backgroundImageMethod(layer);
      if (!wallpaper && typeof layer[imageMethod] === 'function') local.patch(layer, imageMethod, original => function (...args) {
        if (!b.writing && !b.nativeBattleWrite) {
          const current = read(() => registry.game.getScene());
          // Native room art may precede both the result packet and the next scene.
          const ending = settlingBattle(b, current) || !global && !scene.destroyed &&
            (!current || current === scene && (layer.displayedInStage === false || shanheTableClosing(b) || read(() => !registry.game.isInGame())));
          if (ending && b.applied && !b.yielded && !scene.currentWeatherWallPaper && layer.bg?.skin === b.url) {
            b.handoffArgs = args;
            b.deferredImage = imageMethod;
            return;
          }
          b.deferredImage = null;
          if (!read(() => registry.globalBackground)) return Reflect.apply(original, this, args);
          if (!ending && read(() => (lobby(current) || !registry.game.isInGame()) && canUseGlobalBackground(current))) {
            const background = registry.nativeBackground;
            if (background?.layer === layer) background.args = args;
            else registry.nativeBackground = { layer, args };
            if (global) return;
          } else if (!global) {
            // Scene creation can request its background before the rendered
            // scene switches. Keep that request only if its skin is still set.
            b.handoffArgs = args;
          }
        }
        return Reflect.apply(original, this, args);
      });
      const covered = b.covered = new Map();
      function cover(nodes) {
        for (const [node, visible] of covered) {
          if (nodes.includes(node) && !node.destroyed) continue;
          if (!node.destroyed && node.visible === false) node.visible = visible;
          covered.delete(node);
        }
        for (const node of nodes) {
          if (!node || node.destroyed) continue;
          if (!covered.has(node)) covered.set(node, node.visible);
          node.visible = false;
        }
      }
      local.add(() => cover([]));
      const showMotion = visible => {
        if (local.closed) return;
        b.motion?.show(visible);
        const playing = visible && b.motion?.loaded;
        // The game mounts its animated wallpapers above the still. Hide
        // those players while our animation runs and retain the still below it.
        cover(playing && wallpaper ? [layer.bgEffect, layer.lastEffect, layer.bgLiveEffect, layer.lastLiveEffect]
          : playing && choice.skinMotion ? [layer.bg] : []);
      };
      b.syncMotion = () => showMotion(canShowMotion());
      // bgLoadComplete calls updateBgSize before dispatching its completion.
      // Keep plugin rendering failures out of the native loader's call stack.
      const afterLayout = layout => local.patch(layer, 'updateBgSize', original => function (...args) {
        const result = Reflect.apply(original, this, args);
        if (!local.closed && currentScene()) {
          try { layout.call(this); }
          catch (error) { registry.bindingFailed(b, error); }
        }
        return result;
      });
      if (choice.officialWallpaper) {
        b.hideFill = () => showMotion(false);
        if (wallpaper) afterLayout(() => {
          if (canShowMotion()) b.motion?.layout();
          b.syncMotion();
        });
      } else {
        const fill = b.fill = new laya.Sprite();
        local.add(() => fill.destroy(true));
        fill.name = 'sgs-background-edge-fill'; fill.mouseEnabled = false; fill.mouseChildren = false;
        fill.zOrder = (layer.bgSprite.zOrder || 0) - 1;
        layer.addChildAt(fill, Math.max(0, layer.getChildIndex(layer.bgSprite)));
        const soften = new laya.Sprite(); soften.mouseEnabled = false; fill.addChild(soften);
        if (laya.BlurFilter) soften.filters = [new laya.BlurFilter(18)];
        b.hideFill = () => { fill.visible = false; showMotion(false); };
        let fillKey = '', fillTexture;
        let framing = registry.framing;
        function layoutImage() {
          const texture = registry.imageTexture;
          const customBackground = eligible() && this.bg?.skin === choice.url && texture && !texture.destroyed;
          fill.visible = false;
          if (!customBackground) { b.syncMotion(); return; }
          const size = registry.imageSize;
          const { width: w, height: h } = backgroundViewport(this, registry.window);
          const fit = fitBackground(size?.width, size?.height, w, h, choice.skinKey ? Math.max : Math.min, framing);
          if (!fit) return;
          fill.visible = !choice.skinKey || fit.x > 0.5 || fit.y > 0.5 ||
            fit.x + fit.width * fit.scale < w - 0.5 || fit.y + fit.height * fit.scale < h - 0.5;
          const key = `${w}:${h}`;
          if (fill.visible && (key !== fillKey || texture !== fillTexture)) {
            fillKey = key;
            fillTexture = texture;
            const scale = Math.max(w / fit.width, h / fit.height);
            const dw = fit.width * scale, dh = fit.height * scale;
            fill.size(w, h); fill.scrollRect = new laya.Rectangle(0, 0, w, h);
            soften.graphics.clear();
            soften.graphics.drawTexture(texture, (w - dw) / 2, (h - dh) / 2, dw, dh);
            soften.graphics.drawRect(0, 0, w, h, 'rgba(0,0,0,0.28)');
          }
          this.bg.size(fit.width, fit.height);
          // Native p$t uses a numeric scale property; Laya Sprite uses a method.
          if (typeof this.bg.scale === 'function') this.bg.scale(fit.scale, fit.scale);
          else this.bg.scale = fit.scale;
          this.bg.posInteger(fit.x, fit.y);
          if (choice.skinMotion) b.motion?.layout(w, h, fitBackground(w, h, w, h, Math.max, framing));
          else if (b.motion) b.motion.layout(fitBackground(choice.dynamic.width, choice.dynamic.height, w, h, Math.min, framing));
          b.syncMotion();
        }
        afterLayout(layoutImage);
        b.reframe = () => {
          framing = registry.framing;
          if (!local.closed && currentScene() && !layer.destroyed) {
            try { layoutImage.call(layer); }
            catch (error) { registry.bindingFailed(b, error); }
          }
        };
      }
      const apply = () => {
        if (localId !== undefined && laya.loader.getRes && !laya.loader.getRes(choice.url)) {
          // A synchronous loader can return a texture without caching it.
          // Resubmitting here would recurse inside the native wallpaper event.
          this.detach(false); this.ready = null;
          this.loadFailed(choice.url, '本地背景缓存已失效');
          return;
        }
        b.writing = true;
        try {
          if (global) {
            b.applied = true;
            layer[imageMethod](choice.url);
          } else {
            const size = this.imageSize, wideSize = layer.wideSize;
            // Older saved selections only have the URL. Match the native wide canvas in that case.
            const wide = choice.officialWallpaper && (choice.officialWallpaperWide
              ?? (!choice.wallpaperMotion && size && wideSize && size.width * wideSize.height === size.height * wideSize.width));
            const setNativeImage = layer[imageMethod];
            if (wide && typeof setNativeImage === 'function') Reflect.apply(setNativeImage, layer, [choice.url, false, true]);
            else scene.SetWallPaperByUrl(choice.url);
            b.applied = true;
          }
          if (!local.closed) layer.updateBgSize();
        }
        finally { b.writing = false; }
      };
      if (!wallpaper) b.reapply = apply;
      if (global) b.reapply?.();
      else this.bindBattle(b, b.reapply, eligible);
      if (this.binding !== b) return;
      const playSkinMotion = choice.skinMotion && !this.window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (choice.localVideo && choice.animated !== false && !choice.dynamic) b.motionError = '本地视频数据已丢失，请重新选择';
      if (wallpaper || (choice.dynamic || playSkinMotion) && choice.animated !== false) {
        const motionScope = new ResourceScope(); local.add(() => motionScope.dispose());
        const fail = message => {
          if (local.closed) return;
          b.motionError = message; motionScope.dispose(); b.motion = null;
          this.refresh();
        };
        try {
          const options = { window: this.window, layer, scope: motionScope,
            ready: () => { if (!local.closed) this.refresh(); }, fail };
          b.motion = wallpaper ? createWallpaperMotion({ ...options, spec: wallpaper })
            : choice.skinMotion ? createSkinBackgroundMotion({ ...options,
            load: (signal, referenceImage) => this.skinMotion?.(choice.skinKey, signal, {
              imageUrl: this.localImage?.objectUrl, referenceImage, quality: skinQuality }),
            imageUrl: this.localImage?.objectUrl })
            : createBackgroundMotion({ ...options, spec: choice.dynamic, size: choice.dynamic });
          if (motionScope.closed) b.motion = null;
          if (!global && b.motion && supportsSkinBackgroundAttack(choice.dynamic)) {
            b.syncAttackSeat = watchBackgroundAttack(this.game, scene, motionScope, () => {
              if (eligible() && layer.bg?.skin === choice.url) b.motion?.playAttack?.();
            });
          }
          layer.updateBgSize();
        } catch (error) { fail(error?.stack || String(error)); }
      }
    }
    const b = this.binding;
    const overridden = !global && (scene.currentWeatherWallPaper || b.yielded);
    if (overridden) b.hideFill?.();
    else {
      // Native scene startup can write directly to the shared layer after binding.
      if (b.reapply && (!shanhe || choice.officialWallpaper || restoreShanhe) && !b.writing &&
          b.layer.bg && b.layer.bg.skin !== b.url) b.reapply();
      if (this.binding !== b) return;
      b.syncMotion();
    }
    if (b.motion) b.syncAttackSeat?.(!settling && choice.attackEffects !== false);
    const place = global ? '全局' : '牌局';
    const fallback = wallpaper ? '游戏背景' : choice.localVideo ? '视频首帧' : '静态原画';
    this.state(overridden ? '技能背景优先'
      : b.motionError ? '动态背景失败，已显示' + fallback + '：' + b.motionError
      : b.motion?.unsuitableSize ? '当前窗口比例不适合动态构图，已显示静态原画'
      : b.motion ? (b.motion.loaded ? '动态' + place + '背景已启用' : '正在加载动态背景，暂显' + fallback)
      : '静态' + place + '背景已启用');
    return Boolean(overridden || !wallpaper || !b.motionError);
  }

  bindBattle(b, apply, eligible) {
    const { scene, scope: local } = b;
    const registry = this;
    watchBattleEnd(b);
    const originalById = scene.SetWallPaperById, originalNormal = scene.OnNormalWallPaperChange;
    const callNative = (method, receiver, args) => {
      const wasWriting = b.nativeBattleWrite;
      b.nativeBattleWrite = true;
      try { return Reflect.apply(method, receiver, args); }
      finally { b.nativeBattleWrite = wasWriting; }
    };
    const tryCustom = render => {
      if (local.closed) return false;
      try { render(); }
      catch (error) { registry.bindingFailed(b, error); }
      return !local.closed;
    };
    const restore = () => {
      // A normal wallpaper event can beat the first poll after eviction.
      if (b.applied && (registry.ready !== b.url || missingTexture(registry.window.Laya, b.url, registry.imageTexture))) {
        registry.refresh(true);
      } else apply();
    };
    const replaceNormal = (original, receiver, args) => {
      // A chapter wallpaper can be dispatched from UPDATE_ROGUE_INFO, before
      // other seats receive the same fight data. Always allow that event to finish.
      if (apply && !b.writing && eligible() && tryCustom(restore)) return;
      const result = callNative(original, receiver, args);
      if (b.wallpaper) tryCustom(b.syncMotion);
      return result;
    };
    if (typeof scene.OnWeatherWallPaperChange === 'function') local.patch(scene, 'OnWeatherWallPaperChange', original => function (...args) {
      tryCustom(b.hideFill);
      return callNative(original, this, args);
    });
    // UPDATE_ROGUE_INFO can fall back to the city image through the same URL
    // setter as a skill. Only the nested chapter fallback is a normal write.
    let updatingChapter = false;
    if (isShanheBattle(scene)) local.patch(scene, 'onWallPaperChange', original => function (...args) {
      const prior = updatingChapter;
      updatingChapter = true;
      try { return Reflect.apply(original, this, args); }
      finally { updatingChapter = prior; }
    });
    local.patch(scene, 'SetWallPaperByUrl', original => function (...args) {
      const current = !b.writing && read(() => registry.game.getScene());
      const chapter = updatingChapter && scene.waitFightId === true;
      if (chapter && !b.writing && settlingBattle(b, current)) return;
      if (current === scene && !waitingForShanheWallpaper(scene, registry)) {
        if (chapter) return;
        b.yielded = true; registry.yieldedScene = scene;
        if (tryCustom(b.hideFill)) registry.state('技能背景优先');
      }
      return callNative(original, this, args);
    });
    local.patch(scene, 'SetWallPaperById', original => function (...args) {
      if (!args[1]) return replaceNormal(original, this, args);
      b.yielded = true; registry.yieldedScene = scene;
      tryCustom(b.hideFill);
      return callNative(original, this, args);
    });
    local.patch(scene, 'OnNormalWallPaperChange', original => function (...args) {
      b.yielded = false; registry.yieldedScene = null;
      return replaceNormal(original, this, args);
    });
    // Laya keeps the method reference captured when the scene subscribed.
    // Retarget only that exact existing handler; never remove/re-add listeners.
    const dispatcher = this.game.getDispatcher?.();
    for (const [event, original, redirected] of [
      [dispatcher?.constructor?.BACKGROUND_USEDID_GOT || 'BACKGROUND_USEDID_GOT', originalById, scene.SetWallPaperById],
      ['SELECT_WALLPAPER', originalNormal, scene.OnNormalWallPaperChange],
    ]) {
      const entries = dispatcher?._events?.[event];
      for (const handler of Array.isArray(entries) ? entries : [entries]) {
        if (handler?.caller !== scene || handler.method !== original) continue;
        handler.method = redirected;
        local.add(() => {
          if (handler.caller === scene && handler.method === redirected) handler.method = original;
        });
      }
    }
    if (apply && !b.yielded) {
      // Rogue's onWallPaperChange rewrites waitFightId and can treat the
      // chapter's temporary city URL as a skill-owned background.
      if (!isShanheBattle(scene)) scene.onWallPaperChange();
      else if (eligible()) apply();
    }
  }
}
