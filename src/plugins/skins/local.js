import { read } from './native-model.js';
import { olVariant, bindOlRenderer } from './ol-variants.js';
import { isShanheBattle, isShanheBattlePending } from '../../shared/shanhe-scenes.js';
import { isNativePokerTable } from '../../shared/poker-table-mode.js';
import { localImageTransaction } from '../../shared/local-images.js';
import { readInventory } from './model.js';
import { resolveSkinManager, resolveSkinRuntime, SKIN_CONFIG } from './runtime.js';
import { bindPortraitAvatar, bindAvatarSkinTransition, bindSkinPresentation, bindLegacyKillEffects,
  clearOriginalRoundEntrance, clearSkinEffects, clearLegacyKillEffects } from './local-presentation.js';
import { indexFormSkills, indexOfficialFormRules, isRepeatingSkinRule, localSkinForm, skinFormInfo } from './local-forms.js';
import { createSkinPreviews } from './local-preview.js';
import { portraitLayers, hiddenPortraitLayers, rememberNativePortrait, revealNativePortrait, drawNativePortrait } from './original-portrait.js';
import { configuredCardSkills, createCrossVoice, isBindableVoice, loadCardSkills, normalizeMobileVoiceOptions,
  playCrossCard, playCrossDeath, playCrossVoice, voiceBindingsForForm, voiceClipKey } from './cross-voice.js';
import { createMobileMvpVoice } from './mobile-mvp-voice.js';
import { loadYjcmWindow } from './yjcm.js';
import { cropPortrait, yjcmSeatArtwork } from './yjcm-seat.js';
import { fitYjcmMotion, playYjcmSeatMotion, yjcmSeatTransform } from './yjcm-motion.js';
import { createSeatIdleRate } from './seat-idle-rate.js';
import { allowsSkinEffects, createYjcmEffects, normalizeYjcmEffectBindings, resolveYjcmEffect, yjcmBattleEvents } from './yjcm-effects.js';
import { createYjcmCatalogue } from './yjcm-catalogue.js';
import { createMobileCatalogue, loadMobileAudio, loadMobileMotion, loadMobilePreview, resizeMobileArtwork } from './mobile-skins.js';
import { playMobileBattleEffect } from './mobile-effects.js';
import { mobileArtworkGuide, mobileCardPreview, mobileSeatLayout, mobileSplitSubject, nativeMobilePortraitFocus, staticMobilePlacement } from './mobile-portrait-layout.js';
import { mobileClipOffset } from './mobile-seat-framing.js';
import { createPortraitCache } from './portrait-cache.js';
import { createUpcomingBattle, loadUpcomingSeat, upcomingGeneral } from './upcoming-battle.js';
import { bindUpcomingBattleVoice } from './upcoming-voice.js';
import { createUpcomingSeatMotion } from './upcoming-seat-motion.js';
import { createSeatFormButton } from './seat-form-button.js';
import { createSeatNameToggle } from './seat-name.js';
import { createChatRowToggle } from './chat-row.js';
import { createLocalGradeEffects } from './grade-effects.js';
import { createNativeGradeRecovery } from '../../shared/native-grade.js';
import { createNativeVoiceReader, defaultNativeVoices, normalizeNativeVoices } from './native-voice.js';
import { crossMotionKey } from './cross-cards.js';
import { CARD_SKILL_DETAILS, createFormProgress, defaultCrossFormRules, nativeConversionUpdate, normalizeFormRule } from './form-rules.js';

const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
const portraitName = 'sgs-local-skin-portrait';
const setting = (ctx, key) => ctx.settings.get(key, false) === true;
const seatAvatar = (ui, deputy) => deputy ? ui.seatAvatarFu ?? ui.fuSeatUI?.seatAvatar : ui.seatAvatar;
const isCrossSkin = kind => kind === 'cross' || kind === 'mobile';
const isImportedSkin = selection => selection?.kind === 'image' && Number.isSafeInteger(selection.id) && selection.id > 0;
const crossSkinKind = entry => entry.source === 'mobile' ? 'mobile' : 'cross';

function shanheMulliganReady(scene) {
  return isShanheBattle(scene) && read(() => {
    if (scene.destroyed || scene.initialized === false || scene.waitFightId === true) return false;
    const manager = scene.gameManager;
    // The native item prompt marks general selection complete before the first turn.
    return (manager?.GameStartPlay ?? manager?.gameStartPlay) === false &&
      (manager.ChooseGeneralComplete ?? manager.chooseGeneralComplete) === true;
  });
}

async function loadCrossWindow(win, entry, signal) {
  if (entry.source !== 'mobile') return loadYjcmWindow(win, entry, signal);
  const image = await loadMobilePreview(win, entry, signal);
  if (image) return resizeMobileArtwork(win.document, image);
}

function seatArtwork(win, entry, { image, focus, subjects, seat }) {
  if (entry.source !== 'mobile') return { image, seat };
  const { top, hasArtworkAbove, highCrest } = mobileSeatLayout(win.document, image, entry.nativePortrait);
  const artwork = resizeMobileArtwork(win.document, image);
  const seatTop = top ? top * (artwork.naturalHeight ?? artwork.height) / image.naturalHeight : 0;
  const guide = focus ?? (entry.nativePortrait ? nativeMobilePortraitFocus : mobileArtworkGuide(win.document, image));
  return { image: artwork, seatTop, hasArtworkAbove, highCrest, focus: subjects ? { ...guide, subjects } : guide };
}

function currentSkin(target) {
  const { general } = target;
  return { id: Number(general.SkinId ?? general.SkinItemId) || 0, dynamic: general.IsDynamic === true,
    form: Number(general.DySkinType) || 1 };
}

function sameSkin(left, right) {
  return left.id === right.id && left.variant === right.variant && left.dynamic === right.dynamic && left.form === right.form;
}

function animationLayer(avatar) {
  return [avatar.skinBigSps, avatar.spineSkeleon, avatar.skeleton].find(layer => layer && !layer.destroyed);
}

// The native skill callback runs on every seat, but its original-art SET always
// uses the current player's client ID and skin 0, changing future selections.
export function createOriginalFormGuard(scope, getManager) {
  const guards = new Map();
  return uis => {
    const seats = new Set(uis.map(ui => ui?.Seat ?? ui?.seat));
    for (const [seat, release] of guards) {
      if (seats.has(seat)) continue;
      release();
      guards.delete(seat);
    }
    for (const seat of seats) {
      if (guards.has(seat) || typeof seat?.changeServerOriSkinByState !== 'function' ||
          typeof seat.ChangeOriSkinByState !== 'function') continue;
      guards.set(seat, scope.patch(seat, 'changeServerOriSkinByState', original => function (id, form, ...rest) {
        if (this === seat) {
          // A self seat can still show skin 0 while its equipped skin is loading.
          const localOnly = seat.IsSelf === false || (seat.IsSelf === true && read(() => {
            const manager = getManager();
            const equipped = manager?.GetSelfUsingSkinID?.(id);
            return equipped > 0 && manager.GetSkinListBySkinID(equipped)?.length > 0;
          }));
          if (localOnly) return seat.ChangeOriSkinByState(id, form);
        }
        return Reflect.apply(original, this, [id, form, ...rest]);
      }));
    }
  };
}

export function createLocalSkins(ctx) {
  const guardForms = createOriginalFormGuard(ctx.scope, () => resolveSkinManager(ctx.game));
  const choices = new Map(), imports = new Map(), pending = new Map(), rememberedAttempts = new Map();
  const upcoming = createUpcomingBattle(ctx), upcomingRequests = new Map();
  const yjcm = createYjcmCatalogue(ctx);
  const mobile = createMobileCatalogue(ctx);
  const catalogueFor = kind => kind === 'mobile' ? mobile : yjcm;
  const artworkCache = createPortraitCache(ctx.window, ctx.scope);
  const seatIdleRate = createSeatIdleRate(ctx.window, ctx.scope);
  const updateSeatFormButton = createSeatFormButton(ctx);
  const updateSeatName = createSeatNameToggle(ctx);
  const updateChatRow = createChatRowToggle(ctx);
  const localGrade = createLocalGradeEffects(ctx);
  const recoverNativeGrade = ctx.game.recoverNativeGrade ?? createNativeGradeRecovery(ctx);
  const nativeVoiceURL = createNativeVoiceReader(ctx);
  const selfVoiceHistory = new Map();
  const presentations = new Map();
  const killPresentations = new Map();
  const renderingSkins = new Set();
  const formObservers = new Map();
  const formData = { skills: null, classicRows: null, rules: null, characters: null };
  const formSources = new Map(), requestedFormSources = new Map();
  let scene, inGame, lastAutoDynamic, owner = '', seatPreview;
  let motionAccount, motionModes = {}, hasModes = false;
  function loadMotionModes() {
    const account = ctx.native.account().id;
    if (motionAccount !== account) {
      motionAccount = account;
      motionModes = account && ctx.settings.get('cardMotion:' + account, null) || {};
      hasModes = Object.keys(motionModes).length > 0;
    }
    return motionModes;
  }
  function ownsMotion(id) {
    return readInventory(read(() => resolveSkinManager(ctx.game).GetSkinListBySkinID(id))).upgrade === true;
  }
  function cardMotion(id, native, auto = setting(ctx, 'unlockDynamic')) {
    const preferred = motionModes[id];
    if (!native && !auto && !(preferred === true && ownsMotion(id))) return false;
    return preferred !== false;
  }
  function setCardMotion(id, value) {
    const next = { ...loadMotionModes(), [id]: value };
    if (!motionAccount) return;
    ctx.settings.set('cardMotion:' + motionAccount, next);
    motionModes = next;
    hasModes = true;
    refresh();
  }
  let optimizedChoices = [], automaticCollapse;
  let entryStage, releaseEntry, entryLayer, releaseEntryLayer, lastEntry, lobbyPreload;
  const nextCatalogueRetry = new Map();
  const canRestore = kind => catalogueFor(kind).current || Date.now() >= (nextCatalogueRetry.get(kind) ?? 0);
  let failedAnimations = new WeakMap();
  let formUses = new WeakMap(), useOrder = 0;
  const refreshPreviews = createSkinPreviews(ctx.scope, ctx.window, () =>
    scene === ctx.game.getScene?.() && ctx.game.isInGame?.(), ctx.ui);
  ctx.ui?.onOriginalScreenshot?.(tx => {
    if (scene !== ctx.game.getScene?.()) return;
    const restoreLayers = target => {
      if (!target || !sameOccupant(target) || target.seat.IsFaceUp?.(Number(target.deputy)) === false) return false;
      revealNativePortrait(tx, target.avatar);
      return true;
    };
    if (seatPreview?.portrait) restoreLayers(seatPreview.target);
    for (const attempt of rememberedAttempts.values()) if (attempt.cover) restoreLayers(attempt.target);
    for (const choice of choices.values()) {
      choice.effects?.screenshot?.(tx);
      if (restoreLayers(choice.target) && !choice.portrait) drawNativePortrait(tx, ctx.window, choice, currentSkin(choice.target));
    }
  });
  function updatePreviews() {
    refreshPreviews([...choices.values()].filter(choice => choice.portrait ||
      (choice.option && (choice.applied.variant || choice.original.id !== choice.applied.id))));
  }
  function updateFormButton() {
    updateSeatFormButton([...choices.values()].filter(choice => choice.formControl));
  }
  async function loadPortraitPreview(choice, laya, loadPreview) {
    const controller = choice.previewRequest = new ctx.window.AbortController();
    const { signal } = controller;
    const { target } = choice;
    try {
      const image = await loadPreview(signal);
      if (!image || signal.aborted || choices.get(target.key) !== choice || !isCurrentPortrait(target)) return;
      choice.preview = createImageTexture(laya, image);
      updatePreviews();
    } catch {
      // Keep the native tooltip while the official window art is unavailable.
    } finally {
      if (choice.previewRequest === controller) choice.previewRequest = null;
    }
  }
  function targets(ready = ctx.game.isInGame?.() && !isShanheBattlePending(ctx.game.getScene?.()), roster) {
    if (!ready) return [];
    const activeScene = ctx.game.getScene?.();
    const self = ctx.game.getSelfSeatUI?.();
    return (roster ?? ctx.game.getSeatUIs?.() ?? []).flatMap((ui, index) => {
      const seat = ui.Seat ?? ui.seat;
      if (!seat || seat.IsFull === false || seat.IsNameless || seat.destroyed) return [];
      const isSelf = seat.IsSelf === true || ui === self;
      const results = [];
      for (const deputy of [false, true]) {
        const general = deputy ? seat.General2 : seat.General;
        const id = Number(deputy ? seat.General2Id : seat.GeneralId);
        // A face-down general has no public name or skin selection.
        if (!general || general.IsShibing || !Number.isSafeInteger(id) || id <= 0 || id === 65535) continue;
        if (typeof seat.IsFaceUp === 'function' && seat.IsFaceUp(deputy ? 1 : 0) !== true) continue;
        const avatar = seatAvatar(ui, deputy);
        if (!avatar || avatar.destroyed || avatar.generalCard !== general || typeof avatar.SetSkin !== 'function') continue;
        const key = (seat.Index ?? index) + ':' + Number(deputy);
        const name = general.CardName || general.Name || general.GeneralName || general.generalName || `武将 ${id}`;
        const label = `${isSelf ? '自己' : `${seat.FixedViewId || index + 1} 号位`} · ${deputy ? '副将 · ' : ''}${name}`;
        results.push({ key, scene: activeScene, ui, seat, general, id, name, label, isSelf, deputy, avatar, x: ui.seatX });
      }
      return results;
    });
  }

  function participant(active) {
    if (isNativePokerTable(active) || ctx.game.isReplay?.(active) || read(() => active.IsViewer) === true) return false;
    const mode = read(() => ctx.game.getClass('GameContext'));
    return !read(() => mode.IsViewerOrReplay()) && !read(() => mode.IsViewer);
  }
  function allowsOthers(active = ctx.game.getScene?.()) {
    return setting(ctx, 'otherPlayers') && participant(active);
  }
  function allows(target) {
    return target.isSelf ? setting(ctx, 'unlockSkin') : allowsOthers();
  }
  function allowsPortrait(target) {
    return setting(ctx, 'crossServer') && (target.isSelf || allowsOthers());
  }
  function allowsUpcoming(target) {
    if (!setting(ctx, 'unlockSkin') || !ctx.game.isInGame?.() || !participant(ctx.game.getScene?.())) return false;
    if (target) return target.isSelf && target.seat.IsSelf !== false;
    const ui = ctx.game.getSelfSeatUI?.();
    return (ui?.Seat ?? ui?.seat)?.IsSelf !== false;
  }
  const memoryKey = (id, accountId = owner) => 'localSkin.' + accountId + '.' + id;
  const remembered = id => owner && ctx.settings.get(memoryKey(id), null);
  const importedImages = (mode, operation) => localImageTransaction(ctx.window, 'sgs-toolbox-skin-imports', mode, operation);
  const discardImage = id => importedImages('readwrite', store => store.delete(id)).catch(() => {});
  function ruleKey(general, kind, skin, accountId = ctx.native.account().id) {
    return accountId && `formRule.${accountId}.${general}.${kind}.${skin}`;
  }
  function formRule(general, kind, skin, count = 2, transitions) {
    const key = ruleKey(general, kind, skin);
    return key ? normalizeFormRule(ctx.settings.get(key, null), count, transitions, { customTransitions: kind === 'mobile' }) : null;
  }
  function saveFormRule(general, kind, skin, config) {
    const key = ruleKey(general, kind, skin);
    if (key && (config || ctx.settings.get(key, null))) ctx.settings.set(key, config);
  }
  const nativeVoiceKey = (general, skin, accountId = ctx.native.account().id) => accountId && `nativeVoice.${accountId}.${general}.${skin}`;
  function targetFormRule(target, kind, skin, count, transitions) {
    if (target.isSelf) return formRule(target.id, kind, skin, count, transitions);
    const choice = choices.get(target.key);
    if (matchesTarget(choice?.target, target) && (kind === 'native' ? choice.option?.id === skin :
        choice.kind === kind && choice.ruleSkin === skin)) return choice.rule ?? null;
    return null;
  }
  function nativeVoiceBindings(general, skin, target) {
    if (target?.isSelf === false) {
      const choice = choices.get(target.key);
      return matchesTarget(choice?.target, target) && choice.option?.id === skin ? choice.nativeBindings : undefined;
    }
    const key = nativeVoiceKey(general, skin);
    const saved = key && ctx.settings.get(key, null);
    // A saved empty map means the player explicitly kept every original voice.
    return saved ? normalizeNativeVoices(saved) : undefined;
  }
  function effectBindingKey(general, entry, accountId = ctx.native.account().id) {
    if (!accountId || !Number.isSafeInteger(general) || general < 1 || !entry) return;
    const id = entry.id;
    const suffix = crossSkinKind(entry) === 'mobile' ?
      (/^cloud-(?:char-)?[1-9]\d*(?:#[1-9]\d*)?$/.test(id) ? 'mobile.' + id : undefined) :
      (Number.isSafeInteger(id) && id > 0 ? id : undefined);
    if (suffix) return `effectBindings.${accountId}.${general}.${suffix}`;
  }
  function effectBindings(recipient, entry) {
    if (recipient?.isSelf === false) {
      const choice = choices.get(recipient.key);
      return entry && matchesTarget(choice?.target, recipient) && choice.kind === crossSkinKind(entry) &&
        choice.selection?.id === entry.id && choice.selection.general === entry.general ? choice.effectRules ?? {} : {};
    }
    const key = effectBindingKey(recipient?.id, entry);
    if (!key) return {};
    const forms = entry.source === 'mobile' ? mobile.current?.skinForms(entry) : undefined;
    const config = normalizeYjcmEffectBindings(ctx.settings.get(key, null), forms?.length);
    // These variants had separate settings when they each occupied slot 1.
    if (entry.mobileFamily && entry.number !== entry.mobileFamily && config[1]) {
      const index = forms?.indexOf(entry) ?? -1;
      if (index >= 0) return { [index + 1]: config[1] };
    }
    return config;
  }
  function saveEffectBindings(general, entry, config, accountId) {
    const key = effectBindingKey(general, entry, accountId);
    if (!key || config === undefined) return;
    const previous = ctx.settings.get(key, null) ?? null;
    const next = Object.keys(config).length ? config : null;
    if (JSON.stringify(previous) !== JSON.stringify(next)) ctx.settings.set(key, next);
  }
  function save(id, selection, accountId = owner) {
    if (!accountId) return;
    upcomingRequests.get(id)?.abort();
    const key = memoryKey(id, accountId);
    const previous = ctx.settings.get(key, null);
    if (previous === selection) return;
    ctx.settings.set(key, selection);
    if (isImportedSkin(previous) && (!isImportedSkin(selection) || previous.id !== selection.id)) void discardImage(previous.id);
  }
  function portraitSelection(kind, entry, bindings, startingForm, voiceOptions) {
    return { kind, id: entry.id, general: entry.general, bindings, ...(startingForm !== undefined && { form: startingForm }),
      ...(kind === 'mobile' && { voiceOptions: normalizeMobileVoiceOptions(voiceOptions) }) };
  }
  function rememberYjcm(id, entry, bindings, config, effectConfig, startingForm, voiceOptions) {
    const accountId = ctx.native.account().id;
    if (!accountId) throw new Error('登录后可保存到下次对局。');
    const kind = crossSkinKind(entry);
    save(id, portraitSelection(kind, entry, bindings, startingForm, voiceOptions), accountId);
    const catalogue = catalogueFor(kind).current;
    const forms = catalogue?.skinForms(entry), transitions = catalogue?.skinTransitions?.(entry);
    const count = forms?.length;
    if (effectConfig !== undefined) {
      saveEffectBindings(id, entry, normalizeYjcmEffectBindings(effectConfig, kind === 'mobile' ? count : undefined), accountId);
    }
    if (count > 1) {
      const ruleId = forms[0].id;
      const rule = config === undefined ? formRule(id, kind, ruleId, count, transitions) :
        normalizeFormRule(config, count, transitions, { customTransitions: kind === 'mobile' });
      saveFormRule(id, kind, ruleId, rule);
    }
    if (!setting(ctx, 'crossServer') || artworkCache.get(entry)) return;
    lobbyPreload?.abort();
    const controller = lobbyPreload = new ctx.window.AbortController();
    void artworkCache.load(entry, controller.signal).catch(() => {}).finally(() => {
      if (lobbyPreload === controller) lobbyPreload = null;
    });
  }
  function cancelRemembered(target) {
    imports.delete(target.key);
    const previous = rememberedAttempts.get(target.key);
    previous?.controller?.abort();
    releaseCover(previous);
    rememberedAttempts.set(target.key, { target, manual: true });
  }
  function releaseCover(attempt) {
    if (!attempt?.cover) return;
    attempt.releaseAvatar?.();
    attempt.cover.dispose();
    attempt.cover = null;
    updatePresentation(attempt.target);
  }
  function catalogue(manager, target) {
    const items = read(() => manager.GetOnlineSKinList(target.id));
    return Array.isArray(items) ? items : [];
  }
  function supportsDynamic(target, id) {
    const skinId = id || read(() => target.avatar.defaultDynamicSkinId());
    if (!skinId) return false;
    const current = target.avatar.skinBaseVO;
    if (Number(current?.skinID) === skinId) return Boolean(read(() => current.SeatAnimateUrl));
    const manager = resolveSkinManager(ctx.game);
    const vo = read(() => manager.GetGeneralSkinBySkinID(skinId)) ??
      catalogue(manager, target).find(entry => Number(entry?.skinID) === skinId);
    return Boolean(read(() => vo.SeatAnimateUrl));
  }
  function officialForms(vo) {
    const forms = skinFormInfo(vo);
    return forms?.count === 2 && !forms.rule ? formData.rules?.get(Number(vo.skinID)) ?? forms : forms;
  }
  function sameNameSkins(generalId, nativeList, includeUpcoming = false) {
    const skins = new Map();
    if (includeUpcoming && allowsUpcoming()) {
      for (const option of upcoming.options(ctx.native.account().id, resolveSkinManager(ctx.game), generalId)) {
        skins.set(option.id, option);
      }
    }
    for (const vo of nativeList) {
      const option = olVariant(vo);
      if (option && Number(vo.generalID) === generalId) skins.set(option.id, option);
    }
    const rows = read(() => ctx.game.getConfigData('character').GameCharacters.character) ?? formData.characters;
    if (!Array.isArray(rows)) return skins;
    const current = rows.find(row => Number(row?.id ?? row?.a) === generalId);
    const baseName = current?.name ?? current?.b;
    if (typeof baseName !== 'string' || !baseName.trim()) return skins;
    const manager = resolveSkinManager(ctx.game);
    if (!manager) return skins;
    const included = new Set(nativeList.map(vo => Number(vo?.skinID)));
    for (const row of rows) {
      const sourceId = Number(row?.id ?? row?.a);
      if (!(sourceId > 0) || sourceId === generalId || (row.name ?? row.b) !== baseName) continue;
      const sourceName = (row.name_prefix ?? row.ai ?? '') + baseName;
      for (const vo of catalogue(manager, { id: sourceId })) {
        const id = Number(vo?.skinID);
        if (!Number.isSafeInteger(id) || id <= 0 || Number(vo.generalID) !== sourceId || included.has(id)) continue;
        included.add(id);
        skins.set(id, { id, vo, sourceId, sourceName, name: vo.skinname || `皮肤 ${id}`, owned: false,
          dynamic: Boolean(read(() => vo.SeatAnimateUrl)), forms: officialForms(vo) });
      }
    }
    return skins;
  }
  function options(target) {
    if (!allows(target)) return [];
    const runtime = target.isSelf ? resolveSkinRuntime(ctx.game) : null;
    const manager = runtime?.skinManager ?? resolveSkinManager(ctx.game);
    const results = new Map([[0, { id: 0, name: '经典形象', owned: true, dynamic: supportsDynamic(target, 0) }]]);
    for (const vo of catalogue(manager, target)) {
      const id = Number(vo?.skinID);
      if (!Number.isSafeInteger(id) || id <= 0 || results.has(id)) continue;
      const owned = runtime?.ready ? readInventory(read(() => manager.GetSkinListBySkinID(id))).owned : null;
      results.set(id, { id, name: vo.skinname || `皮肤 ${id}`, owned,
        dynamic: Boolean(read(() => vo.SeatAnimateUrl)), forms: officialForms(vo) });
      const variant = olVariant(vo);
      if (variant && Number(vo.generalID) === target.id) results.set(variant.id, variant);
    }
    return [...results.values()];
  }
  function matchesTarget(left, right) {
    return left && right && left.key === right.key && left.scene === right.scene && left.deputy === right.deputy &&
      left.ui === right.ui && left.seat === right.seat && left.general === right.general &&
      left.id === right.id && left.isSelf === right.isSelf && left.avatar === right.avatar;
  }
  function sameOccupant({ ui, seat, avatar, general, deputy, id }) {
    return !ui.destroyed && !seat.destroyed && (ui.Seat ?? ui.seat) === seat &&
      !avatar.destroyed && seatAvatar(ui, deputy) === avatar && avatar.generalCard === general &&
      (deputy ? seat.General2 : seat.General) === general && Number(deputy ? seat.General2Id : seat.GeneralId) === id;
  }
  function isCurrent(target, enabled = allows(target), allowDuringMulligan = false) {
    const { seat, deputy } = target;
    return !ctx.scope.signal.aborted && enabled && scene === ctx.game.getScene?.() && ctx.game.isInGame?.() &&
      (!isShanheBattlePending(scene) || (allowDuringMulligan && shanheMulliganReady(scene))) &&
      target.scene === scene && sameOccupant(target) &&
      (typeof seat.IsFaceUp !== 'function' || seat.IsFaceUp(Number(deputy)) === true);
  }
  function isCurrentPortrait(target) {
    return isCurrent(target, allowsPortrait(target), target.isSelf);
  }
  const changedNative = choice => choice.option && !sameSkin(choice.original, choice.applied);
  const currentNative = choice => changedNative(choice) && isCurrent(choice.target) &&
    choice.target.avatar.skinItemID === choice.applied.id && sameSkin(currentSkin(choice.target), choice.original);
  const currentPortrait = ({ target, kind }) => kind === 'upcoming' ?
    isCurrent(target, allowsUpcoming(target)) : isCurrentPortrait(target);
  function replacesRoundEntrance(ui, deputy) {
    const seat = ui.Seat ?? ui.seat;
    if (!seat || seat.IsFull === false || seat.IsNameless || seat.destroyed) return false;
    const general = deputy ? seat.General2 : seat.General;
    const id = Number(deputy ? seat.General2Id : seat.GeneralId);
    if (!general || general.IsShibing || !Number.isSafeInteger(id) || id <= 0 || id === 65535 ||
        (typeof seat.IsFaceUp === 'function' && !seat.IsFaceUp(Number(deputy)))) return false;
    const matches = ({ target }) => target.ui === ui && target.seat === seat && target.general === general && target.deputy === deputy;
    const choice = [...choices.values()].find(matches);
    if (choice?.portrait && currentPortrait(choice)) return true;
    if (choice && currentNative(choice)) return false;
    const attempt = [...rememberedAttempts.values()].find(matches);
    if (attempt) return !!attempt.cover && allowsPortrait(attempt.target);
    if (isShanheBattle(scene) || !owner || !(seat.IsSelf === true || ui === ctx.game.getSelfSeatUI?.())) return false;
    const selection = remembered(id);
    if (isCrossSkin(selection?.kind)) return setting(ctx, 'crossServer') && canRestore(selection.kind);
    return selection?.kind === 'native' && setting(ctx, 'unlockSkin') && selection.id !== currentSkin({ general }).id;
  }
  function clearWaitingRoundEntrance(ui) {
    if (!ui || ui.destroyed || (!ui.skinRoundEffect && !ui.spSkinRoundEffect && !ui.skinRoundEffectList?.length)) return;
    clearOriginalRoundEntrance(ui, deputy => replacesRoundEntrance(ui, deputy));
  }
  function killParticipants(index) {
    if (index == null) return [];
    return [...choices.values(), ...rememberedAttempts.values()].filter(choice => choice.target.seat.Index === index &&
      (choice.portrait || choice.cover ? currentPortrait(choice) : currentNative(choice)));
  }
  function updateKillPresentations() {
    const current = new Set(presentations.size ? ctx.game.getSeatUIs?.() ?? [] : []);
    for (const [ui, release] of killPresentations) {
      if (current.has(ui) && !ui.destroyed) continue;
      release();
      killPresentations.delete(ui);
    }
    for (const ui of current) {
      if (!ui.destroyed && !killPresentations.has(ui) && typeof ui.PlayKillEffect === 'function') {
        killPresentations.set(ui, bindLegacyKillEffects(ctx.scope, ui, killParticipants));
      }
    }
  }
  function clearPresentationEffects(target, previousSkin) {
    read(() => clearSkinEffects(target.ui, target, previousSkin));
    for (const ui of ctx.game.getSeatUIs?.() ?? []) read(() => clearLegacyKillEffects(ui, target, previousSkin));
  }
  function updatePresentation({ ui, seat }) {
    const selected = () => [...choices.values()].filter(choice => choice.target.ui === ui && choice.target.seat === seat);
    const covered = () => [...rememberedAttempts.values()].filter(({ target, cover }) => cover && target.ui === ui && target.seat === seat);
    const portraits = () => [...selected().filter(choice => choice.portrait), ...covered()].filter(currentPortrait);
    const findVoice = general => portraits().find(({ target, voice }) => voice && target.general === general) ??
      selected().find(choice => choice.voice && choice.target.general === general && currentNative(choice));
    const cardVoice = (name, event) => {
      const owner = Number(event?.GeneralID);
      const candidates = portraits();
      if (owner > 0) return candidates.find(({ target }) => target.id === owner)?.voice?.card?.(name);
      return candidates.find(({ target }) => !target.deputy)?.voice?.card?.(name) ??
        candidates.find(({ target }) => target.deputy)?.voice?.card?.(name);
    };
    const previous = presentations.get(ui);
    if (!covered().length && !selected().some(choice => choice.portrait || changedNative(choice))) {
      previous?.dispose();
      presentations.delete(ui);
    } else if (previous) previous.refreshEvents();
    else presentations.set(ui, bindSkinPresentation(ctx.scope, ui, seat, () => selected().filter(currentNative), portraits, {
      skillVoice: (play, args, damage) => damage || args[1] !== 'card' || args[0]?.IsGeneral !== false ?
        playCrossVoice(seat, findVoice, play, args, damage) : playCrossCard(seat, cardVoice, play, args),
      deathVoice: (play, args) => playCrossDeath(seat, findVoice, play, args),
      ...yjcmBattleEvents(ctx, seat, portraits),
    }));
    updateKillPresentations();
    clearWaitingRoundEntrance(ui);
  }
  function usesFor(target) {
    const record = formUses.get(target.general);
    return record?.id === target.id && record.seat === target.seat ? record.uses : undefined;
  }
  const refreshMvpVoice = createMobileMvpVoice(ctx, (seat, general) => {
    if (scene !== ctx.game.getScene?.() || owner !== ctx.native.account().id) return;
    return [...choices.values()].find(choice => {
      const { target, voice } = choice;
      return voice?.victory && Number(target.seat.Index) === seat && target.id === general && currentPortrait(choice);
    })?.voice.victory;
  });
  function formProgress(target, config, options) {
    let cardSkillIds, conversionSkillIds;
    const getCardSkillIds = () => {
      if (cardSkillIds) return cardSkillIds;
      const skills = read(() => configuredCardSkills(ctx, target.id));
      if (skills) cardSkillIds = new Set(skills.map(skill => skill.id));
      return cardSkillIds;
    };
    const getConversionSkillIds = () => {
      if (conversionSkillIds) return conversionSkillIds;
      const skills = read(() => configuredCardSkills(ctx, target.id, CARD_SKILL_DETAILS));
      if (skills) conversionSkillIds = new Set(skills.filter(skill => skill.conversion).map(skill => skill.id));
      return conversionSkillIds;
    };
    if (config?.rules?.some(rule => rule.skills) && !getCardSkillIds()) {
      void loadCardSkills(ctx, target.id).catch(() => {});
    } else if (config?.rules?.some(rule => rule.kind === 'conversion') && !getConversionSkillIds()) {
      void loadCardSkills(ctx, target.id, CARD_SKILL_DETAILS).catch(() => {});
    }
    return createFormProgress({ target, config, getCardSkillIds, getConversionSkillIds,
      getSkillCount: skill => usesFor(target)?.get(skill)?.cardCount ?? 0, ...options });
  }
  function refreshFormData() {
    for (const [name, key, parse] of [
      ['cha_spell', 'skills', indexFormSkills],
      [SKIN_CONFIG, 'classicRows', config => config?.generalskin?.specialgeneral ?? null],
      ['character', 'characters', config => config?.GameCharacters?.character ?? null],
    ]) {
      if (formData[key]) continue;
      const accept = config => {
        if (ctx.scope.signal.aborted || !config || formSources.get(name) === config) return;
        formSources.set(name, config);
        formData[key] = parse(config);
        if (name === SKIN_CONFIG) formData.rules = indexOfficialFormRules(config);
      };
      accept(read(() => ctx.game.getConfigData(name)));
      if (!formData[key] && (!requestedFormSources.has(name) || requestedFormSources.get(name) !== scene) &&
          typeof ctx.game.loadConfigData === 'function') {
        requestedFormSources.set(name, scene);
        Promise.resolve().then(() => ctx.scope.signal.aborted ? null : ctx.game.loadConfigData(name)).then(accept).catch(() => {});
      }
    }
  }
  function updateFormObservers(current) {
    const bySeat = new Map();
    // The same setting and replay policy apply to both generals on every
    // other seat. Recheck on each pass, never cache across scene changes.
    let selfEnabled, othersEnabled;
    for (const target of current) {
      const enabled = target.isSelf ? (selfEnabled ??= allows(target) || allowsPortrait(target)) :
        (othersEnabled ??= allowsOthers(scene));
      if (!enabled) continue;
      if (!bySeat.has(target.seat)) bySeat.set(target.seat, []);
      bySeat.get(target.seat).push(target);
    }
    for (const [seat, observer] of formObservers) {
      if (bySeat.has(seat)) continue;
      observer.dispose();
      formObservers.delete(seat);
    }
    for (const [seat, visibleTargets] of bySeat) {
      const existing = formObservers.get(seat);
      if (existing) { existing.targets = visibleTargets; continue; }
      const observer = { targets: visibleTargets };
      const release = [];
      if (typeof seat.OnChangeOriSkinBySkill === 'function') {
        release.push(ctx.scope.patch(seat, 'OnChangeOriSkinBySkill', original => function (...args) {
          const result = Reflect.apply(original, this, args);
          const generalId = Number(args[0]), skill = Number(args[1]);
          if (this === seat && Number.isSafeInteger(skill) && skill > 0) {
            // The client calls this after processing a confirmed skill use.
            const resolveOwner = () => read(() => seat.GetGeneralBySkillId(skill)) ??
              read(() => seat.GetGeneralBySkillIdOnlyId(skill));
            const owner = generalId > 0 ? null : resolveOwner();
            const targets = observer.targets.filter(target => isCurrent(target, allows(target) || allowsPortrait(target)));
            let matches = targets.filter(target =>
              (generalId > 0 ? target.id === generalId : target.general === owner));
            let cardMatch = matches.length === 1;
            if (!matches.length && generalId > 0 && typeof seat.inSkinGeneralId === 'function') {
              matches = targets.filter(target => read(() => seat.inSkinGeneralId(target.id, generalId)) === true);
              cardMatch = matches.length === 1 && matches[0].general === resolveOwner();
            }
            if (matches.length === 1) {
              const [target] = matches;
              const uses = usesFor(target) ?? new Map();
              if (!uses.has(skill) && uses.size >= 512) return result;
              const prior = uses.get(skill);
              uses.set(skill, { count: (prior?.count ?? 0) + 1, order: ++useOrder,
                cardCount: (prior?.cardCount ?? 0) + Number(cardMatch) });
              formUses.set(target.general, { seat, id: target.id, uses });
              const choice = choices.get(target.key);
              if (!matchesTarget(choice?.target, target)) return result;
              const event = cardMatch ? { skill } : undefined;
              if (choice.portrait && choice.progress && allowsPortrait(target)) syncPortraitForm(choice, event);
              else if (choice.option?.forms && allows(target)) syncSelectedSkin(target, choice, event);
            }
          }
          return result;
        }));
      }
      if (typeof seat.on === 'function' && typeof seat.off === 'function') {
        const update = event => {
          for (const target of observer.targets) {
            const choice = choices.get(target.key);
            if (!matchesTarget(choice?.target, target) || (event && !choice.progress?.hasConversion)) continue;
            if (choice.portrait && choice.progress && isCurrent(target, allowsPortrait(target))) syncPortraitForm(choice, event);
            else if (choice.option?.forms && isCurrent(target)) syncSelectedSkin(target, choice, event);
          }
        };
        const watch = (event, handler) => {
          seat.on(event, observer, handler);
          release.push(ctx.scope.add(() => seat.off(event, observer, handler)));
        };
        watch('GENERAL_HP_CHANGED', () => update());
        watch('GENERAL_SKIN_CHANGED', () => update());
        watch('SKILL_CHANGE', () => {
          for (const target of observer.targets) {
            const choice = choices.get(target.key);
            if (choice?.progress?.hasConversion && matchesTarget(choice.target, target)) choice.progress.rebaseConversion();
          }
        });
        watch('UPDATE_SWITCH_SKILL', () => {
          if (!observer.targets.some(target => choices.get(target.key)?.progress?.hasConversion)) return;
          const conversion = nativeConversionUpdate(seat);
          if (conversion) update({ conversion });
        });
      }
      observer.dispose = () => { for (const off of release) off(); };
      formObservers.set(seat, observer);
    }
  }
  function drawSkin(target, skin) {
    const { avatar, general, x } = target;
    // This avatar method reads and writes the awakening form on generalCard.
    // Give only the renderer a temporary view, never change the seat's model.
    if (avatar.generalCard !== general || renderingSkins.has(avatar)) throw new Error('头像正在切换。');
    const view = Object.create(general, {
      IsDynamic: { value: skin.dynamic },
      JueXingState: { value: skin.form, writable: true },
    });
    avatar.generalCard = view;
    renderingSkins.add(avatar);
    let release;
    try {
      if (skin.variant) release = bindOlRenderer(ctx.scope, avatar, skin.variant);
      avatar.SetSkin(skin.id, x ?? avatar.x, '', 0, skin.form, false, false);
      if (skin.variant && avatar.skinBaseVO?.olOriginal !== skin.variant) throw new Error('当前模式未加载本地皮肤。');
    }
    finally {
      release?.();
      renderingSkins.delete(avatar);
      if (avatar.generalCard === view) avatar.generalCard = general;
    }
    if (avatar.generalCard !== general) throw new Error('座位武将已变化。');
  }
  function animationChanged(target, choice) {
    const layer = animationLayer(target.avatar);
    if (!choice.animation && choice.applied.dynamic) choice.animation = layer;
    return Boolean(choice.animation && layer !== choice.animation);
  }
  function applySkin(target, original, applied, option = null, choice = {}) {
    const previous = choices.get(target.key);
    const nativePortrait = rememberNativePortrait(target, original, previous);
    const previousSkin = target.avatar.skinBaseVO ?? null;
    const releaseTransition = option && !choice.releaseTransition
      ? bindAvatarSkinTransition(ctx.scope, target.avatar, () => renderingSkins.has(target.avatar) ||
        (choices.get(target.key) === choice && !sameSkin(choice.original, choice.applied) && isCurrent(target)))
      : null;
    try {
      drawSkin(target, applied);
      if (target.avatar.skinItemID !== applied.id) throw new Error('当前模式未应用这款本地皮肤。');
    } catch (error) {
      if (target.avatar.generalCard !== target.general || renderingSkins.has(target.avatar)) {
        releaseTransition?.();
        throw error;
      }
      if (previous && !previous.portrait) {
        read(() => drawSkin(target, previous.applied));
        previous.animation = previous.applied.dynamic ? animationLayer(target.avatar) : null;
      } else read(() => drawSkin(target, original));
      releaseTransition?.();
      throw error;
    }
    if (releaseTransition) choice.releaseTransition = releaseTransition;
    if ((option || previous?.option) && !sameSkin(previous?.applied ?? original, applied)) {
      clearPresentationEffects(target, previousSkin);
    }
    imports.delete(target.key);
    const multiForm = applied.id > 0 && Number(target.avatar.skinBaseVO?.skinID) === applied.id &&
      Boolean(read(() => target.avatar.skinBaseVO.IsManyStateDyskin));
    Object.assign(choice, { target, original, applied, option, multiForm, nativePortrait, animation: applied.dynamic ? animationLayer(target.avatar) : null });
    choices.set(target.key, choice);
    updatePreviews();
    if (previous?.portrait) {
      disposePortrait(previous);
      if (target.isSelf) updateBattleChrome(scene);
    }
    if (previous !== choice) previous?.releaseTransition?.();
    if (option || previous?.option || previous?.portrait) updatePresentation(target);
    return choice;
  }
  function syncAnimation(target, original, applied, option, transition = false, choice) {
    const failed = failedAnimations.get(target.avatar);
    if (matchesTarget(failed?.target, target) && sameSkin(failed.original, original) && sameSkin(failed.applied, applied)) return;
    try { applySkin(target, original, applied, option, choice); }
    catch (error) {
      failedAnimations.set(target.avatar, { target, original, applied });
      ctx.window.console?.warn('皮肤管理：本地动态切换失败', error);
      return;
    }
    if (transition && applied.dynamic && !target.deputy) read(() => presentations.get(target.ui)?.playFormTransition());
    return true;
  }
  function selectedSkin(target, original, option, autoDynamic, previousForm, progress, event) {
    const same = original.id === option.id;
    const form = progress ? (event?.manual ? progress.current : progress.update(event))
      : localSkinForm(option, original, target, usesFor(target), formData, previousForm);
    return { id: option.variant ?? option.id, variant: option.variant, form,
      dynamic: cardMotion(option.id, Boolean(option.variant) || same && original.dynamic, autoDynamic && option.dynamic) };
  }
  function syncSelectedSkin(target, choice, event) {
    const original = currentSkin(target);
    const rendered = target.avatar.skinItemID;
    // The server can confirm the official edition after our local draw.
    // Adopt it as the new reset target, keeping the separate local rendering.
    const paired = target.isSelf && choice.applied.variant === original.id;
    if (!allows(target) || (original.id !== choice.original.id && !paired) ||
        (rendered !== choice.applied.id && rendered !== original.id)) {
      restore(target.key, target);
      return;
    }
    const applied = selectedSkin(target, original, choice.option, setting(ctx, 'unlockDynamic'), choice.applied.form, choice.progress, event);
    const formChanged = choice.applied.form !== applied.form;
    const nativeTransition = sameSkin(applied, original) && sameSkin(choice.applied, choice.original);
    const nativeRedraw = choice.progress && rendered === original.id && !sameSkin(choice.original, original) ||
      applied.variant && target.avatar.skinBaseVO?.olOriginal !== applied.variant;
    if (!nativeTransition && (!sameSkin(choice.applied, applied) || rendered !== applied.id || nativeRedraw || animationChanged(target, choice))) {
      return syncAnimation(target, original, applied, choice.option, formChanged, choice);
    } else if (!sameSkin(choice.original, original)) {
      choice.original = original;
      if (nativeTransition) {
        choice.applied = applied;
        choice.animation = animationLayer(target.avatar);
      }
      updatePresentation(target);
    }
    return true;
  }
  function restore(key, activeTarget) {
    imports.delete(key);
    const choice = choices.get(key);
    if (!choice) return;
    if (!activeTarget && !choice.target.isSelf && sameOccupant(choice.target)) activeTarget = choice.target;
    choices.delete(key);
    try {
      updatePreviews();
      if (choice.portrait) disposePortrait(choice);
      else if (matchesTarget(choice.target, activeTarget) && activeTarget.avatar.skinItemID === choice.applied.id &&
          (choice.option || !animationChanged(activeTarget, choice))) {
        const original = currentSkin(activeTarget);
        if (choice.option && !sameSkin(choice.applied, original)) clearPresentationEffects(activeTarget);
        drawSkin(activeTarget, original);
      }
    } finally {
      choice.releaseTransition?.();
      if (choice.option || choice.portrait) updatePresentation(choice.target);
      if (choice.formControl) updateFormButton();
    }
  }
  let refreshing = false;
  function refresh() {
    if (refreshing || renderingSkins.size) return [];
    refreshing = true;
    try { return ctx.game.withSceneCycle ? ctx.game.withSceneCycle(refreshSeats) : refreshSeats(); }
    finally { refreshing = false; }
  }
  function refreshSeats() {
    const nextScene = ctx.game.getScene?.();
    const playing = Boolean(ctx.game.isInGame?.());
    const roster = playing ? ctx.game.getSeatUIs?.() ?? [] : [];
    guardForms(roster);
    const ready = playing && !isShanheBattlePending(nextScene);
    const current = targets(ready, roster);
    const earlyPortraits = !ready && playing && setting(ctx, 'crossServer') && shanheMulliganReady(nextScene);
    const restoreTargets = earlyPortraits ? targets(true, roster).filter(target => target.isSelf) : current;
    const byKey = new Map(restoreTargets.map(target => [target.key, target]));
    const sameScene = scene === nextScene && playing === inGame;
    const nextOwner = ctx.native.account().id;
    const sameOwner = owner === nextOwner;
    if (upcomingRequests.size && (!sameOwner || !sameScene || !setting(ctx, 'unlockSkin'))) {
      for (const request of upcomingRequests.values()) request.abort();
    }
    if (!sameOwner) {
      selfVoiceHistory.clear();
      nextCatalogueRetry.clear();
    }
    if (!sameOwner || !setting(ctx, 'crossServer')) lobbyPreload?.abort();
    owner = nextOwner;
    if (motionAccount !== owner) loadMotionModes();
    scene = nextScene;
    inGame = playing;
    const self = ready ? ctx.game.getSelfSeatUI?.() : null;
    read(() => recoverNativeGrade(nextScene, self));
    localGrade.prepare(nextScene, self, nextOwner);
    if (seatPreview && (!sameScene || !sameOwner || !matchesTarget(seatPreview.target, byKey.get(seatPreview.target.key)) ||
        !isCurrent(seatPreview.target, allowsPortrait(seatPreview.target)))) seatPreview.release();
    watchEntry();
    for (const [key, attempt] of rememberedAttempts) {
      const portrait = attempt.kind === 'cross' || attempt.kind === 'image';
      const enabled = attempt.kind === 'upcoming' ? allowsUpcoming(attempt.target) :
        portrait ? allowsPortrait(attempt.target) : allows(attempt.target);
      if ((ready || portrait) && sameScene && sameOwner &&
          matchesTarget(attempt.target, byKey.get(key)) && (attempt.manual || enabled)) {
        attempt.cover?.refresh();
        continue;
      }
      attempt.controller?.abort();
      releaseCover(attempt);
      rememberedAttempts.delete(key);
    }
    if (!sameScene || !sameOwner) {
      seatIdleRate.reset();
      updateFormObservers([]);
      formUses = new WeakMap();
      useOrder = 0;
    }
    updateFormObservers(current);
    if (formObservers.size) refreshFormData();
    if (!sameScene || !sameOwner || !ctx.game.isInGame?.() || !setting(ctx, 'unlockSkin')) pending.clear();
    const autoDynamic = setting(ctx, 'unlockDynamic');
    if (autoDynamic !== lastAutoDynamic || !sameScene) failedAnimations = new WeakMap();
    lastAutoDynamic = autoDynamic;
    for (const [key, choice] of choices) {
      const target = sameScene && (ready || choice.portrait) ? byKey.get(key) : null;
      if (!sameOwner || !matchesTarget(choice.target, target)) {
        restore(key, target);
        continue;
      }
      if (choice.portrait) {
        if (choice.kind === 'upcoming' ? allowsUpcoming(target) : allowsPortrait(target)) {
          choice.portrait.refresh();
          choice.effects?.refresh();
          if (choice.kind === 'mobile' && !allowsSkinEffects(ctx, target, choice.mobileEffectKind)) choice.portrait.stopMobileEffect();
          if (choice.progress) syncPortraitForm(choice);
        }
        else restore(key, target);
        continue;
      }
      if (choice.option) {
        syncSelectedSkin(target, choice);
        continue;
      }
      if (!sameSkin(currentSkin(target), choice.original) || target.avatar.skinItemID !== choice.applied.id ||
          cardMotion(choice.original.id, choice.original.dynamic, autoDynamic) !== choice.applied.dynamic) {
        restore(key, target);
        continue;
      }
      if (animationChanged(target, choice)) choices.delete(key);
    }
    for (const target of restoreTargets) {
      if (!target.isSelf) continue;
      const previous = remembered(target.id);
      const imported = isImportedSkin(previous);
      const early = ready && previous?.kind === 'upcoming' && Number.isSafeInteger(previous.id) &&
        Math.floor(previous.id / 100) === target.id && allowsUpcoming(target);
      const choice = choices.get(target.key);
      if (choice && (!(imported || early) || choice.option || choice.portrait)) continue;
      const original = currentSkin(target);
      const option = ready && pending.get(target.id);
      if (option) {
        if (target.avatar.skinItemID !== original.id) continue;
        pending.delete(target.id);
        try { chooseNative(target, option); }
        catch (error) { ctx.notify?.(error.message); }
        continue;
      }
      if ((early || allowsPortrait(target)) && !rememberedAttempts.has(target.key) && !imports.has(target.key) &&
          target.avatar.skinTex && target.avatar.width > 0 && target.avatar.height > 0) {
        // A default dynamic skin can finish before the seat has dimensions.
        // Only a manual choice takes priority over the saved portrait.
        if (early && target.avatar.skinItemID === original.id) {
          restoreUpcoming(target, previous.id);
          continue;
        }
        if (imported) {
          restoreImportedPortrait(target, previous);
          continue;
        }
        if (isCrossSkin(previous?.kind) && canRestore(previous.kind)) {
          restoreCrossPortrait(target, previous);
          continue;
        }
      }
      if (!ready || choice) continue;
      if (target.avatar.skinItemID !== original.id) continue;
      if (imports.has(target.key) || rememberedAttempts.get(target.key)?.controller) continue;
      if (previous && !rememberedAttempts.has(target.key)) {
        if (previous.kind === 'native' && allows(target)) {
          const option = options(target).find(entry => entry.id === previous.id) ??
            sameNameSkins(target.id, catalogue(resolveSkinManager(ctx.game), target)).get(previous.id);
          if (option) {
            rememberedAttempts.set(target.key, { target, kind: 'native' });
            try { applyNativeChoice(target, original, option, formRule(target.id, 'native', option.id, option.forms?.count)); }
            catch (error) { ctx.notify?.(error.message); }
            continue;
          }
        }
      }
      const dynamic = cardMotion(original.id, original.dynamic, autoDynamic);
      if (dynamic === original.dynamic || dynamic && !supportsDynamic(target, original.id)) continue;
      syncAnimation(target, original, { ...original, dynamic });
    }
    seatPreview?.portrait?.refresh();
    for (const [ui, presentation] of presentations) {
      presentation.refreshEvents();
      if (playing && ui !== self) clearWaitingRoundEntrance(ui);
    }
    updateKillPresentations();
    clearWaitingRoundEntrance(self);
    localGrade.refresh();
    updatePreviews();
    updateFormButton();
    updateBattleChrome(ready ? nextScene : null);
    return current;
  }
  function updateBattleChrome(active) {
    if (isShanheBattlePending(active)) active = null;
    const self = active && (ctx.game.getSelfSeatUI?.() ?? active.SelfSeatUi ?? active.selfSeatUI);
    const optimize = self && active === scene && ctx.settings.get('yjcmDynamicOptimization', true) === true;
    const portraits = optimize ? [...choices.values()].filter(choice => choice.target.isSelf &&
      choice.target.ui === self && choice.portrait && isCrossSkin(choice.kind)) : [];
    const next = portraits.filter(choice => choice.portrait.needsChromeClearance);
    if (next.some(choice => !optimizedChoices.includes(choice))) automaticCollapse = {};
    else if (!next.length) automaticCollapse = undefined;
    optimizedChoices = next;
    const openFrame = portraits.some(({ target, portrait }) => !target.deputy && portrait.canOpenFrame);
    updateSeatName(self, active, automaticCollapse, openFrame);
    updateChatRow(active?.chatViewUI, active, automaticCollapse);
  }
  function refreshBattleChrome() {
    const active = ctx.game.isInGame?.() ? ctx.game.getScene?.() : null;
    read(() => recoverNativeGrade(active, active && ctx.game.getSelfSeatUI?.()));
    updateBattleChrome(active);
  }
  // Keep synchronous storage off the paint path. Local edits are observed
  // immediately, and the normal seat poll picks up other tabs' settings.
  let entryCrossServer, entryGradeEffects;
  if (ctx.settings.subscribe) ctx.scope.add(ctx.settings.subscribe(key => {
    if (key === ctx.settings.prefix + 'unlockFifthGradeEffects') entryGradeEffects = setting(ctx, 'unlockFifthGradeEffects');
    if (key === ctx.settings.prefix + 'crossServer') entryCrossServer = setting(ctx, 'crossServer');
  }));
  function watchEntry() {
    const { window: win, scope } = ctx;
    entryGradeEffects = setting(ctx, 'unlockFifthGradeEffects');
    entryCrossServer = setting(ctx, 'crossServer');
    const stage = (entryCrossServer || setting(ctx, 'unlockSkin') || entryGradeEffects) && (win.Laya ?? win.laya)?.stage;
    if (entryStage === stage) return;
    releaseEntry?.();
    entryStage = stage;
    lastEntry = null;
    releaseEntry = null;
    if (typeof stage?.render !== 'function') return;
    if (entryCrossServer) {
      void yjcm.warm();
      void artworkCache.warm();
    }
    let activeWatch = true, scratch = [];
    function paintingScene(layer) {
      // During SceneLayer.render the last visible child is already known
      // in the common case. Fall back to the adapter for all transitions.
      if (scene?.parent === layer && layer.parent === stage && !scene.destroyed && scene.visible !== false &&
          layer.numChildren > 0 && layer.getChildAt?.(layer.numChildren - 1) === scene) return scene;
      return ctx.game.getScene?.();
    }
    function beforePaint(active = ctx.game.getScene?.()) {
      if (refreshing || renderingSkins.size) return;
      const pendingBattle = isShanheBattlePending(active);
      if (pendingBattle && (!entryCrossServer || !shanheMulliganReady(active))) {
        const wasReady = lastEntry !== null;
        lastEntry = null;
        if (wasReady) refresh();
        return;
      }
      const ui = active?.SelfSeatUi ?? active?.selfSeatUI;
      const seat = ui?.Seat ?? ui?.seat;
      const state = scratch;
      state.length = 0;
      state.push(active, pendingBattle, seat, owner || ctx.native.account().id, seat?.General, seat?.General2, ui?.effectSprite,
        seat?.IsFaceUp?.(0), seat?.IsFaceUp?.(1), seat?.SkinID, seat?.Skin2ID);
      if (entryGradeEffects) state.push(seat?.General?.Gradation, seat?.General2?.Gradation, seat?.IsLegalOperable);
      for (const deputy of [false, true]) {
        const avatar = ui && seatAvatar(ui, deputy);
        state.push(avatar, avatar?.generalCard, avatar?.skinItemID, !!(avatar?.skinTex && avatar.width > 0 && avatar.height > 0));
      }
      if (!lastEntry || state.length !== lastEntry.length || !state.every((value, i) => value === lastEntry[i])) {
        scratch = lastEntry ?? [];
        scratch.length = 0;
        lastEntry = state;
        refresh();
      } else clearWaitingRoundEntrance(ui);
    }
    const unpatch = scope.patch(stage, 'render', original => function (...args) {
      let afterStage;
      if (activeWatch && this === stage && (!entryLayer?.parent || entryLayer.destroyed)) {
        read(() => {
          const active = ctx.game.getScene?.();
          const layer = active?.parent ?? stage.getChildByName?.('SceneLayer');
          if (typeof layer?.render === 'function' && layer !== stage && (layer.name === 'SceneLayer' || layer.layerOrder === 2)) {
            if (layer === entryLayer) return;
            releaseEntryLayer?.();
            entryLayer = layer;
            releaseEntryLayer = scope.patch(layer, 'render', paint => function (...drawArgs) {
              // CallLater runs inside Stage.render, before the scene layer draws.
              const active = activeWatch && this === layer && read(() => paintingScene(layer));
              if (!isShanheBattle(active)) {
                if (active) read(() => beforePaint(active));
                return Reflect.apply(paint, this, drawArgs);
              }
              const result = Reflect.apply(paint, this, drawArgs);
              if (activeWatch && active === read(() => paintingScene(layer))) read(() => beforePaint(active));
              return result;
            });
          } else if (isShanheBattle(active)) afterStage = active;
          else beforePaint(active);
        });
      }
      const result = Reflect.apply(original, this, args);
      if (activeWatch && afterStage && afterStage === read(() => ctx.game.getScene?.())) read(() => beforePaint(afterStage));
      return result;
    });
    releaseEntry = () => {
      activeWatch = false;
      releaseEntryLayer?.();
      releaseEntryLayer = entryLayer = null;
      unpatch();
    };
  }
  function installUpcoming(target, image, skinId) {
    const choice = installPortrait(target, image, { kind: 'upcoming', alignTop: true });
    const current = () => choices.get(target.key) === choice && currentPortrait(choice);
    bindUpcomingBattleVoice(ctx, choice, skinId, current);
    choice.effects = createUpcomingSeatMotion(ctx, choice, skinId, current, () => cardMotion(skinId, false));
    if (choice.effects) {
      choice.playYjcmEffect = choice.effects.play;
      choice.effects.refresh();
    }
    return choice;
  }
  function restoreUpcoming(target, id) {
    const controller = new ctx.window.AbortController(), account = owner;
    const attempt = { target, kind: 'upcoming', controller };
    rememberedAttempts.set(target.key, attempt);
    const valid = () => !controller.signal.aborted && account === ctx.native.account().id &&
      rememberedAttempts.get(target.key) === attempt && currentPortrait(attempt);
    void loadUpcomingSeat(ctx, id, controller.signal).then(image => {
      const current = remembered(target.id);
      if (valid() && current?.kind === 'upcoming' && current.id === id) {
        installUpcoming(target, image, id);
      }
    }).catch(error => { if (valid()) ctx.notify?.(error.message); })
      .finally(() => { attempt.controller = null; });
  }
  function restoreCrossPortrait(target, selection) {
    const controller = new ctx.window.AbortController();
    const attempt = { target, kind: 'cross', controller, selectedId: selection.id };
    rememberedAttempts.set(target.key, attempt);
    const source = catalogueFor(selection.kind);
    let catalogue = source.current ?? source.cached;
    const findEntry = () => catalogue?.findSkin(selection.id, selection.general);
    const timer = ctx.window.setTimeout(() => {
      cancelTimeout();
      if (controller.signal.aborted) return;
      controller.abort();
      releaseCover(attempt);
      attempt.controller = null;
      if (isCurrentPortrait(target)) ctx.notify?.('外服皮肤加载超时，已恢复原皮肤。');
    }, selection.kind === 'mobile' ? 60000 : 8000);
    const cancelTimeout = ctx.scope.add(() => ctx.window.clearTimeout(timer));
    async function apply() {
      const entry = findEntry();
      // Keep Rogue's native art visible until the replacement has decoded.
      if (!isShanheBattle(scene) && selection.kind !== 'mobile' && (!entry || !artworkCache.get(entry))) {
        attempt.cover = hidePortraitLayers(target.avatar);
        const active = () => attempt.cover && isCurrent(target, allowsPortrait(target));
        attempt.releaseAvatar = bindPortraitAvatar(ctx.scope, target, currentSkin(target), active, attempt.cover.refresh);
        attempt.cover.refresh();
        updatePresentation(target);
        clearPresentationEffects(target);
      }
      if (selection.kind === 'mobile') {
        const available = entry ?? await source.resolveSkin(selection.id, selection.general);
        if (!available || controller.signal.aborted) return;
        catalogue = available.download ? source.current : source.legacy;
        await applyYjcm(target, available, selection.bindings ?? {}, controller.signal, undefined, attempt, catalogue,
          undefined, selection.form, selection.voiceOptions);
        return;
      }
      if (!entry && !source.current) {
        await source.warm?.();
        if (controller.signal.aborted) return;
        catalogue = source.current ?? source.cached;
        if (!findEntry()) {
          try { catalogue = await source.load(); }
          catch (error) {
            if (!controller.signal.aborted) {
              nextCatalogueRetry.set(selection.kind, Date.now() + 30000);
              if (rememberedAttempts.get(target.key) === attempt) rememberedAttempts.delete(target.key);
            }
            throw error;
          }
        }
      }
      const available = entry ?? findEntry();
      if (!available || controller.signal.aborted) return;
      const config = selection.id === available.id ? undefined : formRule(target.id, selection.kind, selection.id);
      await applyYjcm(target, available, selection.bindings ?? {}, controller.signal, config, attempt, catalogue);
    }
    void apply().catch(error => {
      if (!controller.signal.aborted) ctx.notify?.(String(error?.message ?? error).split('\n', 1)[0]);
    }).finally(() => { cancelTimeout(); releaseCover(attempt); attempt.controller = null; });
  }
  function restoreImportedPortrait(target, selection) {
    const accountId = owner;
    const controller = new ctx.window.AbortController();
    const attempt = { target, kind: 'image', controller };
    rememberedAttempts.set(target.key, attempt);
    const active = () => {
      const selected = remembered(target.id);
      return !controller.signal.aborted && isCurrentPortrait(target) && ctx.native.account().id === accountId &&
        isImportedSkin(selected) && selected.id === selection.id;
    };
    async function apply() {
      const record = await importedImages('readonly', store => store.get(selection.id));
      if (!active()) return;
      if (!record?.file || record.key !== memoryKey(target.id, accountId)) throw new Error('找不到已保存的图片，请重新导入。');
      const image = await decodeImportedImage(record.file, controller.signal);
      if (active()) installPortrait(target, image);
    }
    void apply().catch(error => {
      if (active()) ctx.notify?.(`无法恢复自定义皮肤：${error?.message || '读取本机图片失败。'}`);
    }).finally(() => { attempt.controller = null; });
  }
  function liveTarget(target) {
    const current = refresh().find(entry => matchesTarget(entry, target));
    if (!current) throw new Error('座位或武将已变化，请重新选择。');
    return current;
  }
  function select(target, id, config = undefined) {
    target = liveTarget(target);
    const option = options(target).find(entry => entry.id === id);
    if (!option) throw new Error('当前皮肤选项不可用。');
    chooseNative(target, option, config);
    return option;
  }
  function applyNativeChoice(target, original, option, config, bindings = option.sourceId ? nativeVoiceBindings(target.id, option.id, target) : {}) {
    let progress;
    if (option.forms?.count > 1) {
      const official = previous => localSkinForm(option, currentSkin(target), target, usesFor(target), formData, previous);
      official.repeat = () => isRepeatingSkinRule(option, target, usesFor(target), formData);
      const form = config ? 1 : official(1);
      progress = formProgress(target, config, { form, official, count: option.forms.count });
    }
    const applied = selectedSkin(target, original, option, setting(ctx, 'unlockDynamic'), 1, progress, { initial: true });
    const choice = { progress, rule: config, nativeBindings: bindings };
    if (option.sourceId) {
      let selected = bindings;
      if (!selected) {
        const ids = [target.id, option.sourceId];
        const options = { includeDerived: true };
        const cards = ids.map(id => read(() => configuredCardSkills(ctx, id, options)));
        selected = defaultNativeVoices(option, ...cards);
        if (!cards.every(Boolean)) void Promise.all(ids.map(id => loadCardSkills(ctx, id, options)))
          .then(result => {
            if (choices.get(target.key) === choice && result.every(Boolean)) selected = defaultNativeVoices(option, ...result);
          }).catch(() => {});
      }
      choice.voice = { replaces: skill => Boolean(selected[skill]), next(skill) {
        const voice = selected[skill];
        return nativeVoiceURL(voice, voice?.skin === option.id ? choice.applied.form : 1);
      } };
    }
    applySkin(target, original, applied, option, choice);
    if (progress) {
      choice.formControl = { count: progress.count, get current() { return choice.applied.form; }, destinations: progress.destinations, advance(signal, to) {
        if (signal.aborted || choices.get(target.key) !== choice || !isCurrent(target)) return;
        progress.advance(to);
        if (!syncSelectedSkin(target, choice, { manual: true })) {
          progress.setForm(choice.applied.form);
          throw new Error('当前座位未能切换皮肤形态。');
        }
      } };
    }
    updateFormButton();
  }
  function chooseNative(target, option, config = targetFormRule(target, 'native', option.id, option.forms?.count), voice) {
    cancelRemembered(target);
    const original = currentSkin(target);
    const count = option.forms?.count;
    config = count > 1 ? normalizeFormRule(config, count) : null;
    applyNativeChoice(target, original, option, config, voice);
    if (target.isSelf && count > 1) saveFormRule(target.id, 'native', option.id, config);
    if (target.isSelf) save(target.id, option.owned === false || count > 1 ? { kind: 'native', id: option.id } : null);
  }
  function selectNative(generalId, option, waitForSeat, config, bindings) {
    const current = refresh();
    if (!scene || !ctx.game.isInGame?.() || !setting(ctx, 'unlockSkin')) throw new Error('当前牌局的本地换肤未启用。');
    const target = current.find(entry => entry.isSelf && entry.id === generalId);
    const voice = option.sourceId && bindings !== undefined ? normalizeNativeVoices(bindings) : undefined;
    if (!target) {
      if (!waitForSeat) throw new Error('当前武将无法本地换肤。');
      if (option.forms?.count > 1 && config !== undefined) saveFormRule(generalId, 'native', option.id, normalizeFormRule(config, option.forms.count));
      if (voice && nativeVoiceKey(generalId, option.id)) ctx.settings.set(nativeVoiceKey(generalId, option.id), voice);
      pending.set(generalId, option);
      return;
    }
    chooseNative(target, option, config, voice);
    if (voice && nativeVoiceKey(generalId, option.id)) ctx.settings.set(nativeVoiceKey(generalId, option.id), voice);
  }
  async function selectUpcoming(entry, waitForSeat = false, active = () => true) {
    const generalId = upcomingGeneral(entry), account = ctx.native.account().id;
    if (!account) throw new Error('请先登录游戏。');
    if (!setting(ctx, 'unlockSkin')) throw new Error('请先在皮肤管理中开启「本地解锁皮肤」。');
    if (!generalId || ctx.scope.signal.aborted || !active()) throw new Error('皮肤选择已失效。');
    const target = refresh().find(item => item.isSelf && item.id === generalId);
    const selectedScene = scene;
    if (!selectedScene || (!target && !waitForSeat) || !allowsUpcoming(target)) throw new Error('当前牌局不支持本地换肤。');
    const controller = new ctx.window.AbortController();
    upcomingRequests.get(generalId)?.abort();
    upcomingRequests.set(generalId, controller);
    try {
      // Confirm the exact seat resource is usable before replacing an earlier
      // selection (it might be a user-imported portrait) or touching the seat.
      const image = await loadUpcomingSeat(ctx, entry.skinId, controller.signal);
      if (controller.signal.aborted || ctx.scope.signal.aborted || !active() || account !== ctx.native.account().id ||
          selectedScene !== ctx.game.getScene?.() || !allowsUpcoming(target) || (target && !isCurrent(target))) {
        throw new Error('皮肤选择已失效，请重新选择。');
      }
      upcomingRequests.delete(generalId);
      pending.delete(generalId);
      if (target) {
        cancelRemembered(target);
        installUpcoming(target, image, entry.skinId);
        rememberedAttempts.set(target.key, { target, kind: 'upcoming' });
      }
      save(generalId, { kind: 'upcoming', id: entry.skinId }, account);
      return target ? 'applied' : 'saved';
    } finally {
      if (upcomingRequests.get(generalId) === controller) upcomingRequests.delete(generalId);
    }
  }
  function clearNative(generalId) {
    save(generalId, null, ctx.native.account().id);
    pending.delete(generalId);
    for (const target of refresh()) {
      const choice = choices.get(target.key);
      if (!target.isSelf || target.id !== generalId) continue;
      cancelRemembered(target);
      if (choice?.option || choice?.portrait) restore(target.key, target);
    }
  }
  function hasOwnGeneral(generalId) {
    return targets().some(target => target.isSelf && target.id === generalId);
  }
  function ownNativeTarget(generalId, deputy) {
    return targets().find(target => target.isSelf && target.id === generalId && target.deputy === deputy && allows(target));
  }
  function ownPortraitTarget(generalId, deputy) {
    return targets().find(target => target.isSelf && target.id === generalId &&
      (deputy === undefined || target.deputy === deputy) && allowsPortrait(target));
  }
  function otherTargets() {
    return allowsOthers() ? targets().filter(target => !target.isSelf) : [];
  }
  function otherTarget(target) {
    return otherTargets().find(entry => matchesTarget(entry, target));
  }
  function selectOtherNative(target, id, config, bindings) {
    target = liveTarget(target);
    if (target.isSelf || !allows(target)) throw new Error('当前座位的他人换肤未启用。');
    const own = options(target);
    const option = own.find(entry => entry.id === id) ?? sameNameSkins(target.id, own.map(item => ({ skinID: item.id }))).get(id);
    if (!option) throw new Error('当前皮肤选项不可用。');
    chooseNative(target, option, config, bindings === undefined ? undefined : normalizeNativeVoices(bindings));
  }
  async function previewMobileCard(entry, signal) {
    const artwork = artworkCache.get(entry) ?? await artworkCache.load(entry, signal);
    if (artwork && !signal.aborted) return mobileCardPreview(ctx.window.document, seatArtwork(ctx.window, entry, artwork));
  }

  async function previewYjcm(target, entry, signal, dynamic = true) {
    if (signal.aborted || ctx.scope.signal.aborted) return;
    target = liveTarget(target);
    if (!isCurrent(target, allowsPortrait(target))) return;
    seatPreview?.release();
    const controller = new ctx.window.AbortController();
    const accountId = owner;
    const preview = { target, release() {
      if (seatPreview !== preview) return;
      seatPreview = null;
      signal.removeEventListener('abort', preview.release);
      controller.abort();
      preview.portrait?.dispose();
    } };
    seatPreview = preview;
    signal.addEventListener('abort', preview.release, { once: true });
    try {
      const artwork = artworkCache.get(entry) ?? await artworkCache.load(entry, controller.signal);
      if (!artwork || controller.signal.aborted || ctx.native.account().id !== accountId || !isCurrent(target, allowsPortrait(target))) return;
      const { image, ...framing } = seatArtwork(ctx.window, entry, artwork);
      preview.portrait = preparePortrait(target, image, {
        trimPadding: !entry.nativePortrait, seatBounds: artwork.seatBounds, preview: true, alignTop: entry.nativePortrait, ...framing,
      });
      preview.portrait.refresh();
      if (dynamic) preview.portrait.animate(ctx.window, entry);
      return artwork.image;
    } catch (error) {
      preview.release();
      throw error;
    } finally {
      if (!preview.portrait) preview.release();
    }
  }
  function syncPortraitForm(choice, event) {
    choice.progress.update(event);
    void choice.renderForm();
  }
  async function applyYjcm(target, entry, bindings, signal, config, attempt, catalogue, effectConfig, startingForm, voiceOptions) {
    const kind = crossSkinKind(entry);
    const source = catalogueFor(kind);
    catalogue ??= source.current;
    if (!attempt) {
      target = liveTarget(target);
      cancelRemembered(target);
    }
    const accountId = owner;
    const startScene = scene;
    const request = {};
    const forms = catalogue.skinForms(entry);
    const count = forms.length;
    const initial = kind === 'mobile' ? Math.max(0, forms.findIndex(form =>
      (form.number ?? form.id) === (startingForm ?? entry.number ?? entry.id))) + 1 : 1;
    const initialForm = forms[initial - 1];
    if (!attempt) imports.set(target.key, request);
    let artwork;
    try {
      const preparation = catalogue.prepare?.(entry, bindings);
      if (preparation) await preparation;
      artwork = artworkCache.get(initialForm) ?? await artworkCache.load(initialForm, signal);
      if ((attempt ? rememberedAttempts.get(target.key) !== attempt : imports.get(target.key) !== request) ||
          !artwork || signal.aborted || startScene !== ctx.game.getScene?.() ||
          !isCurrentPortrait(target) || ctx.native.account().id !== accountId) return;
    } finally { if (imports.get(target.key) === request) imports.delete(target.key); }
    let updatedForms;
    function latestForm(index) {
      if (!source.current || source.current === catalogue) return forms[index];
      if (!updatedForms) {
        const updated = source.current.findSkin(entry.id, entry.general);
        updatedForms = updated ? source.current.skinForms(updated) : [];
      }
      return updatedForms[index] ?? forms[index];
    }
    const primary = forms[0];
    const transitions = catalogue.skinTransitions?.(entry);
    const customTransitions = kind === 'mobile';
    const rulesAvailable = count > 1;
    const rule = !rulesAvailable ? null : config === undefined ?
      targetFormRule(target, kind, primary.id, count, transitions) : normalizeFormRule(config, count, transitions, { customTransitions });
    const useDefaultRules = rulesAvailable && !rule;
    const audio = kind === 'mobile' ? normalizeMobileVoiceOptions(voiceOptions) : {};
    const formVoiceBindings = forms.map((form, index) => voiceBindingsForForm(bindings, form, index + 1));
    const hasBindings = formVoiceBindings.some(config => Object.keys(config).length);
    const needsVoiceSkills = hasBindings || (source.current ?? catalogue).hasVoices(entry) || source.needsRefresh;
    const needsSkillNames = useDefaultRules || needsVoiceSkills || forms.some(form => form.mobileMotion || form.effects?.actions.length);
    const skillOptions = useDefaultRules ? CARD_SKILL_DETAILS : { includeDerived: true };
    let skills = needsSkillNames ? read(() => configuredCardSkills(ctx, target.id, skillOptions)) : null;
    const makeProgress = form => formProgress(target, rule, { count, form, transitions, customTransitions,
      defaultRules: useDefaultRules ? defaultCrossFormRules(skills, target, count, transitions) : undefined });
    let progress = rulesAvailable ? makeProgress(initial) : null;
    const playback = target.isSelf ? selfVoiceHistory.get(target.id) ?? {} : {};
    const voiceFiles = new Map();
    function audible(voice) {
      if (!voice?.load) return voice;
      const clips = voice.urls.flatMap(path => voiceFiles.has(path) ? [[voiceFiles.get(path), voiceClipKey(voice, path)]] : []);
      return { ...voice, urls: clips.map(([url]) => url), clipKeys: new Map(clips) };
    }
    function voiceAt(index) {
      const voiceCatalogue = source.current ?? catalogue;
      const voiceEntry = voiceCatalogue === catalogue ? entry : voiceCatalogue.findSkin(entry.id, entry.general) ?? entry;
      if (!hasBindings && !audio.victory && !voiceCatalogue.hasVoices(voiceEntry)) return null;
      const form = count > 1 ? index : undefined;
      const sourceVoices = voiceCatalogue.skinVoices(voiceEntry, form, attempt?.selectedId ?? entry.id);
      return createCrossVoice(skills ?? [], sourceVoices.map(audible), formVoiceBindings[index - 1], playback,
        reference => audible(voiceCatalogue.findVoice(reference, form)), { ...audio, sourceVoices });
    }
    releaseCover(attempt);
    const { image, ...framing } = seatArtwork(ctx.window, initialForm, artwork);
    const choice = installPortrait(target, image, {
      kind, trimPadding: !initialForm.nativePortrait, seatBounds: artwork.seatBounds, alignTop: initialForm.nativePortrait, ...framing, voice: voiceAt(initial),
      loadPreview: signal => loadCrossWindow(ctx.window, initialForm, signal),
    });
    choice.selection = portraitSelection(kind, entry, bindings, startingForm, audio);
    if (attempt) choice.selection.id = attempt.selectedId;
    if (audio.victory) refreshMvpVoice();
    const active = () => choices.get(target.key) === choice && ctx.native.account().id === accountId &&
      isCurrentPortrait(target);
    if (entry.download && needsVoiceSkills) {
      const win = ctx.window;
      const controller = new win.AbortController();
      choice.disposeVoice = () => {
        controller.abort();
        for (const url of voiceFiles.values()) win.URL.revokeObjectURL(url);
        voiceFiles.clear();
      };
      const selectedVoices = new Set(formVoiceBindings.flatMap(config =>
        Object.values(config).flatMap(refs => Array.isArray(refs) ? refs : [])));
      const linked = [...selectedVoices].filter(ref => typeof ref === 'string').map(ref => catalogue.findVoice(ref));
      const clips = new Map();
      const formOrder = [initial, ...forms.map((_form, i) => i + 1).filter(form => form !== initial)];
      const localVoices = formOrder.flatMap(form => catalogue.skinVoices(entry, form))
        .filter(voice => voice.kind !== 'unidentified' || selectedVoices.has(voice.id) || voice.aliases?.some(id => selectedVoices.has(id)));
      const extra = voice => voice.kind === 'victory' && audio.victory || voice.kind === 'card' && audio.card;
      for (const voice of [...localVoices.filter(extra), ...localVoices.filter(isBindableVoice), ...linked]) {
        if (voice?.load) for (const path of voice.urls) clips.set(path, voice);
      }
      const queue = clips.entries();
      async function loadVoices() {
        for (const [path, voice] of queue) {
          if (controller.signal.aborted || !active()) return;
          const url = await loadMobileAudio(win, voice, path, controller.signal).catch(() => undefined);
          if (!url) continue;
          if (!active() || controller.signal.aborted) { win.URL.revokeObjectURL(url); return; }
          voiceFiles.set(path, url);
          choice.voice = voiceAt(choice.formControl?.current ?? initial);
        }
      }
      for (let i = 0; i < Math.min(4, clips.size); i++) void loadVoices();
    }
    const effects = choice.effects = kind === 'cross' ? createYjcmEffects(ctx, target, active) : null;
    const activeForm = () => latestForm((choice.formControl?.current ?? initial) - 1);
    const effectSpec = () => kind === 'mobile' ? choice.portrait.mobileEffects() : activeForm().effects;
    const effectRules = effectConfig === undefined ? effectBindings(target, entry) :
      normalizeYjcmEffectBindings(effectConfig, kind === 'mobile' ? count : undefined);
    choice.playYjcmEffect = (kind, skill, name, targets) => {
      const spec = effectSpec();
      const form = choice.formControl?.current ?? initial;
      const skillName = name || skills?.find(item => item.id === skill)?.name;
      const plan = kind === 'enter' || kind === 'transition' ? spec?.[effects ? kind : 'enter'] : resolveYjcmEffect(spec, skill, skillName, effectRules, form, skills)?.plan;
      if (effects) return effects.play(spec, plan, kind, choice.portrait, targets);
      return playMobileBattleEffect(ctx, choice, plan, kind);
    };
    function playIdle(form, action) {
      if (ctx.settings.get(crossMotionKey(accountId, kind, entry), true) === false) return;
      choice.portrait.animate(ctx.window, form, () => {
        if (action && kind === 'mobile' && active()) choice.playYjcmEffect(action);
        refreshBattleChrome();
      });
    }
    playIdle(latestForm(initial - 1), 'enter');
    if (kind === 'cross') choice.playYjcmEffect('enter');
    effects?.warm(effectSpec());
    if (source.needsRefresh) void source.load().then(() => {
      if (!active()) return;
      choice.voice = voiceAt(choice.formControl?.current ?? initial);
      playIdle(activeForm());
      effects?.warm(effectSpec());
    }).catch(() => {});
    if (progress) {
      choice.progress = progress;
      const control = choice.formControl = {
        current: initial, count,
        destinations: () => control.current === progress.current ? progress.destinations() : [],
        async advance(signal, to) {
          if (signal.aborted || !active() || control.current !== progress.current) return;
          progress.advance(to);
          await choice.renderForm();
        },
      };
      let requested;
      choice.renderForm = async () => {
        const next = progress.current;
        if (!active() || next === requested) return;
        choice.formRequest?.abort();
        if (next === control.current) {
          requested = null;
          choice.formRequest = null;
          return;
        }
        const controller = new ctx.window.AbortController();
        choice.formRequest = controller;
        requested = next;
        const form = forms[next - 1];
        try {
          const art = artworkCache.get(form) ?? await artworkCache.load(form, controller.signal);
          if (controller.signal.aborted || !active()) return;
          if (!art) throw new Error('当前形态的立绘暂不可用。');
          const { image, ...framing } = seatArtwork(ctx.window, form, art);
          const portrait = preparePortrait(target, image, {
            trimPadding: !form.nativePortrait, seatBounds: art.seatBounds, alignTop: form.nativePortrait, ...framing,
          });
          const { portrait: previousPortrait, preview: previousPreview } = choice;
          choice.previewRequest?.abort();
          choice.portrait = portrait;
          choice.preview = null;
          choice.voice = voiceAt(next);
          control.current = next;
          updatePreviews();
          if (previousPreview !== previousPortrait) previousPreview?.dispose();
          previousPortrait.dispose();
          portrait.refresh();
          if (target.isSelf) updateBattleChrome(scene);
          effects?.updatePortrait(portrait);
          playIdle(latestForm(next - 1), 'transition');
          if (kind === 'cross') choice.playYjcmEffect('transition');
          effects?.warm(effectSpec());
          seatPreview?.portrait?.refresh();
          void loadPortraitPreview(choice, ctx.window.Laya ?? ctx.window.laya, signal => loadCrossWindow(ctx.window, form, signal));
        } catch (error) {
          if (!controller.signal.aborted && active()) {
            progress.setForm(control.current);
            ctx.notify?.(error.message.split('\n', 1)[0]);
          }
        } finally {
          if (choice.formRequest === controller) {
            requested = null;
            choice.formRequest = null;
          }
        }
      };
      syncPortraitForm(choice, { initial: true });
      updateFormButton();
    }
    Object.assign(choice, { rule, ruleSkin: primary.id, effectRules });
    if (!attempt && target.isSelf && rulesAvailable) saveFormRule(target.id, kind, primary.id, rule);
    if (!attempt && target.isSelf && effectConfig !== undefined) saveEffectBindings(target.id, entry, effectRules, accountId);
    if (!attempt && target.isSelf) save(target.id, choice.selection);
    if (needsVoiceSkills && target.isSelf) selfVoiceHistory.set(target.id, playback);
    if (needsSkillNames && !skills) void loadCardSkills(ctx, target.id, skillOptions).then(result => {
      if (result && active()) {
        skills = result;
        if (useDefaultRules) choice.progress = progress = makeProgress(progress.current);
        if (needsVoiceSkills) choice.voice = voiceAt(choice.formControl?.current ?? initial);
      }
    }).catch(() => {});
    return true;
  }
  function preparePortrait(target, image, {
    trimPadding = false, seatBounds, seat, preview = false, alignTop = false, seatTop = 0, hasArtworkAbove = false, focus,
  } = {}) {
    const { window: win } = ctx;
    const laya = win.Laya ?? win.laya, { avatar } = target;
    if (!avatar?.skinTex || !laya?.Texture2D || !laya?.Texture || !laya?.Sprite || !laya?.Rectangle) throw new Error('当前座位不支持外服立绘。');
    const main = target.isSelf && !target.deputy;
    const header = main && !preview && (seat || seatBounds) && yjcmSeatArtwork(win.document, image, seatBounds, seat);
    const source = header ? header.image : seatBounds ? cropPortrait(win.document, image, seatBounds)
      : trimPadding && !focus ? trimPortraitPadding(win.document, image) : image;
    return createPortrait(laya, avatar, source, Boolean(header || seatBounds) || alignTop, preview,
      target.isSelf ? ctx.game.getScene?.() : null, {
        seatTop: header ? header.top : source === image ? seatTop : 0,
        hasArtworkAbove: Boolean(header) || source === image && hasArtworkAbove,
        focus: source === image ? focus : undefined, idleRate: main ? seatIdleRate : undefined,
      });
  }
  function installPortrait(target, image, { kind, loadPreview, voice, ...placement } = {}) {
    const portrait = preparePortrait(target, image, placement);
    const choice = { target, kind, portrait, preview: loadPreview ? null : portrait, voice };
    try {
      restore(target.key, target);
      portrait.refresh();
      choices.set(target.key, choice);
      choice.releaseAvatar = bindPortraitAvatar(ctx.scope, target, currentSkin(target),
        () => choices.get(target.key) === choice && currentPortrait(choice), () => choice.portrait.refresh());
      updatePresentation(target);
      clearPresentationEffects(target);
    } catch (error) {
      if (choices.get(target.key) === choice) restore(target.key, target);
      else portrait.dispose();
      throw error;
    }
    seatPreview?.portrait?.refresh();
    updatePreviews();
    if (target.isSelf) updateBattleChrome(scene);
    if (loadPreview) void loadPortraitPreview(choice, ctx.window.Laya ?? ctx.window.laya, loadPreview);
    return choice;
  }
  async function decodeImportedImage(file, cancelSignal) {
    const { window: win, scope } = ctx;
    const url = win.URL.createObjectURL(file), image = new win.Image();
    const release = scope.add(() => win.URL.revokeObjectURL(url));
    try {
      await new Promise((resolve, reject) => {
        const abort = () => finish(reject, new Error('已取消图片载入。'));
        function finish(done, value) {
          scope.signal.removeEventListener('abort', abort);
          cancelSignal?.removeEventListener('abort', abort);
          image.onload = image.onerror = null;
          done(value);
        }
        if (scope.signal.aborted || cancelSignal?.aborted) return abort();
        scope.signal.addEventListener('abort', abort, { once: true });
        cancelSignal?.addEventListener('abort', abort, { once: true });
        image.onload = () => finish(resolve);
        image.onerror = () => finish(reject, new Error('无法打开这张图片。'));
        image.src = url;
      });
      if (Math.max(image.naturalWidth, image.naturalHeight) > 4096) throw new Error('图片长边不能超过 4096 像素。');
      return image;
    } finally { release(); }
  }
  async function importPortrait(target, file, { signal } = {}) {
    if (ctx.scope.signal.aborted || signal?.aborted) return;
    target = liveTarget(target);
    if (!allowsPortrait(target)) throw new Error('当前座位的外服换肤未启用。');
    if (!imageTypes.has(file?.type) || !file.size || file.size > 12 * 1024 * 1024) throw new Error('请选择 12 MB 以内的 PNG、JPEG 或 WebP 图片。');
    cancelRemembered(target);
    const manual = rememberedAttempts.get(target.key);
    const accountId = owner, request = {};
    const active = () => !signal?.aborted && imports.get(target.key) === request &&
      isCurrentPortrait(target) && ctx.native.account().id === accountId;
    imports.set(target.key, request);
    let imageId;
    try {
      const image = await decodeImportedImage(file, signal);
      if (!active()) return;
      if (target.isSelf && accountId) {
        try { imageId = await importedImages('readwrite', store => store.add({ key: memoryKey(target.id, accountId), file })); }
        catch (error) { throw new Error(`无法保存自定义皮肤：${error?.message || '本机存储写入失败。'}`); }
        if (!active()) return;
      }
      installPortrait(target, image);
      if (imageId !== undefined) {
        try { save(target.id, { kind: 'image', id: imageId }, accountId); }
        catch (error) { restore(target.key, target); throw error; }
        imageId = undefined;
      }
      return true;
    } finally {
      if (imports.get(target.key) === request) imports.delete(target.key);
      if (rememberedAttempts.get(target.key) === manual) rememberedAttempts.delete(target.key);
      if (imageId !== undefined) await discardImage(imageId);
    }
  }
  const tick = () => {
    if (choices.size || pending.size || formObservers.size || localGrade.active() || ctx.game.isInGame?.() && (hasModes || motionAccount !== ctx.native.account().id) ||
        ['unlockDynamic', 'unlockSkin', 'otherPlayers', 'crossServer', 'unlockFifthGradeEffects'].some(key => setting(ctx, key))) refresh();
    else {
      guardForms(ctx.game.isInGame?.() ? ctx.game.getSeatUIs?.() ?? [] : []);
      refreshBattleChrome();
      watchEntry();
    }
  };
  const poll = () => ctx.game.withSceneCycle ? ctx.game.withSceneCycle(tick) : tick();
  ctx.scope.interval(poll, 300);
  ctx.scope.add(() => {
    seatPreview?.release();
    refreshPreviews([]);
    updateFormObservers([]);
    lobbyPreload?.abort();
    for (const request of upcomingRequests.values()) request.abort();
    upcomingRequests.clear();
    for (const attempt of rememberedAttempts.values()) { attempt.controller?.abort(); releaseCover(attempt); }
    rememberedAttempts.clear(); imports.clear(); pending.clear();
    const current = scene === ctx.game.getScene?.() ? targets() : [];
    for (const key of choices.keys()) restore(key, current.find(target => target.key === key));
  });
  poll();
  function has(target) {
    const choice = choices.get(target.key);
    return Boolean((choice?.option || choice?.portrait) && matchesTarget(choice.target, target));
  }
  function portraitBinding(recipient, kind, entry) {
    if (!recipient) return;
    const accountId = ctx.native.account().id;
    const choice = choices.get(recipient.key);
    const active = owner === accountId && choice?.selection && matchesTarget(choice.target, recipient) && currentPortrait(choice);
    const selection = active ? choice.selection :
      recipient.isSelf && accountId && ctx.settings.get(memoryKey(recipient.id, accountId), null);
    if (selection?.kind !== kind) return;
    if (!entry) return selection;
    const catalogue = catalogueFor(kind).current;
    const selected = catalogue?.findSkin(selection.id, selection.general);
    const base = selected && catalogue.skinForms(selected)[0];
    if (base && base.id === entry.id && base.general === entry.general) return selection;
  }
  return { yjcm, mobile, refresh, allows, options, select, selectNative, selectOtherNative, clearNative, sameNameSkins,
    selectUpcoming,
    cardMotion(id, native, auto) { loadMotionModes(); return cardMotion(id, native, auto); }, setCardMotion, ownsMotion,
    hasOwnGeneral, ownNativeTarget, ownPortraitTarget, otherTargets, otherTarget, allowsOthers, allowsPortrait,
    forgetOl(id, key) {
      const account = ctx.native.account().id;
      const stored = account && ctx.settings.get(memoryKey(id, account), null);
      if (stored?.kind === 'native' && stored.id === key) save(id, null, account);
    },
    rememberOl(vo) {
      const account = ctx.native.account().id;
      if (!account || !vo?.olOriginal) return;
      if (!setting(ctx, 'unlockSkin')) return ctx.notify?.('仅预览。开启本地换肤后可记住选择。');
      save(vo.generalID, { kind: 'native', id: 900000000 + vo.olOriginal }, account);
      ctx.notify?.('已记住' + vo.skinname + '，下次对局仅自己可见。');
    },
    importPortrait, previewMobileCard, previewYjcm, applyYjcm, rememberYjcm, has, formRule, targetFormRule, officialForms, effectBindings, nativeVoiceBindings, nativeVoiceURL,
    portraitBinding,
    bindings: (target, entry) => portraitBinding(target, crossSkinKind(entry), entry)?.bindings,
    voiceOptions: (target, entry) => entry.source === 'mobile' ?
      normalizeMobileVoiceOptions(portraitBinding(target, 'mobile', entry)?.voiceOptions) : { card: false, victory: false },
    canReset: target => has(target) || (target.isSelf && isImportedSkin(remembered(target.id))),
    reset(target) {
      target = liveTarget(target);
      cancelRemembered(target);
      if (target.isSelf) save(target.id, null);
      if (has(target)) {
        restore(target.key, target);
        if (target.isSelf) updateBattleChrome(scene);
      }
    } };
}

function trimPortraitPadding(doc, image) {
  const width = image.naturalWidth ?? image.width, height = image.naturalHeight ?? image.height;
  const sample = Math.min(1, 256 / Math.max(width, height));
  const canvas = doc.createElement('canvas');
  const w = canvas.width = Math.max(1, Math.round(width * sample));
  const h = canvas.height = Math.max(1, Math.round(height * sample));
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0, w, h);
  const pixels = g.getImageData(0, 0, w, h).data;
  const rows = new Uint16Array(h), columns = new Uint16Array(w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (pixels[(y * w + x) * 4 + 3] < 128) continue;
      rows[y]++;
      columns[x]++;
    }
  }
  // Ignore isolated pixels in the transparent margins of official illustrations.
  const left = columns.findIndex(count => count >= h * .05);
  const right = w - columns.reverse().findIndex(count => count >= h * .05);
  const top = rows.findIndex(count => count >= w * .05);
  const bottom = h - rows.reverse().findIndex(count => count >= w * .05);
  if (left < 0 || top < 0 || (left === 0 && top === 0 && right === w && bottom === h)) return image;
  const x = Math.round(left * width / w), y = Math.round(top * height / h);
  return cropPortrait(doc, image, { x, y,
    width: Math.max(1, Math.round(right * width / w) - x),
    height: Math.max(1, Math.round(bottom * height / h) - y) });
}

function disposePortrait(choice) {
  choice.effects?.dispose();
  choice.disposeVoice?.();
  choice.releaseAvatar?.();
  choice.formRequest?.abort();
  choice.previewRequest?.abort();
  if (choice.preview !== choice.portrait) choice.preview?.dispose();
  choice.portrait.dispose();
}

function createImageTexture(laya, image) {
  const bitmap = new laya.Texture2D(image.naturalWidth ?? image.width, image.naturalHeight ?? image.height);
  let texture;
  try {
    // Match the native image loader's premultiplied alpha for Laya blending.
    bitmap.loadImageSource(image, true);
    texture = new laya.Texture(bitmap);
  } catch (error) {
    bitmap.destroy();
    throw error;
  }
  return { texture, dispose() { texture.destroy(); bitmap.destroy(); } };
}

function createPortraitOverhang(laya, avatar, portrait, name, paint) {
  const layer = new laya.Sprite();
  const origin = new laya.Point(), unitX = new laya.Point(), unitY = new laya.Point();
  layer.name = name;
  layer.mouseEnabled = false;
  layer.customRenderEnable = true;
  layer.customRender = (context, x, y) => {
    const parent = layer.parent;
    if (!layer.height || !parent || avatar.mask) return;
    let alpha = 1;
    for (let node = portrait; node !== parent; node = node.parent) {
      if (!node || node.destroyed || !node.visible) return;
      alpha *= node.alpha;
    }
    if (!alpha) return;
    const clipX = portrait.scrollRect?.x ?? 0, clipY = portrait.scrollRect?.y ?? 0;
    portrait.localToGlobal(origin.setTo(clipX, clipY), false, parent);
    portrait.localToGlobal(unitX.setTo(clipX + 1, clipY), false, parent);
    portrait.localToGlobal(unitY.setTo(clipX, clipY + 1), false, parent);
    context.save();
    try {
      context.transform(unitX.x - origin.x, unitX.y - origin.y, unitY.x - origin.x, unitY.y - origin.y, x + origin.x, y + origin.y);
      context.clipRect(0, -layer.height, portrait.width, layer.height);
      // OL's Laya replaces the current translation in an unscaled context.
      // Compose the crop offset so a split seat keeps its stage position.
      if (clipX || clipY) context.transform(1, 0, 0, 1, -clipX, -clipY);
      context.globalAlpha *= alpha;
      // The spine triangle batch can otherwise keep the clip of the card draw
      // even though this pass uses a different viewport.
      context.breakNextMerge?.();
      paint(context);
    } finally {
      context.restore();
      context.breakNextMerge?.();
    }
  };
  return layer;
}

function portraitFrame(avatar) {
  const clip = avatar.scrollRect;
  const { x = 0, y = 0, width = avatar.width, height = avatar.height } = clip ?? {};
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0 ||
      !(avatar.width > 0 && avatar.height > 0)) return;
  // OL ShowType shrinks the display width to a half-seat but still clips the full card.
  const split = clip && (avatar.showType === 2 || avatar.showType === 3);
  const declaredWidth = avatar.constructor?.AVATAR_MAX_WIDTH;
  const restoredWidth = split || (x > 0 && avatar.width === width) ?
    (Number.isFinite(declaredWidth) && declaredWidth > 0 ? declaredWidth : split ? width * 2 : width + x * 2) : 0;
  const fullWidth = Math.max(avatar.width, x + width, restoredWidth);
  const fullHeight = Math.max(avatar.height, y + height);
  return { x, y, width, height, fullWidth, fullHeight };
}

function createPortrait(laya, avatar, image, alignTop, preview, scene, { seatTop, hasArtworkAbove, focus, idleRate }) {
  const art = createImageTexture(laya, image);
  const { texture } = art;
  const sourceWidth = texture.width, bodyHeight = texture.height - seatTop;
  let sprite, lastBounds, frameTransform, clipped, motion, motionSpec, motionRequest, activeMotion, overhang, overhangAnchor;
  let staticDraw, releaseIdleRate, motionVisible = false;
  let effectHidden = false;
  const layers = hidePortraitLayers(avatar, preview);
  function paintOverhang(context) {
    if (motionVisible && motion.renderOverhang) motion.renderOverhang(context);
    else if (motionVisible) motion.actor.render(context, 0, 0);
    else context.drawTexture(texture, ...staticDraw);
  }
  function draw() {
    const frame = portraitFrame(avatar);
    if (!frame) return false;
    const { x, y, width, height, fullWidth, fullHeight } = frame;
    const key = [x, y, width, height, fullWidth, fullHeight].join('/');
    if (lastBounds === key) return true;
    const placement = focus && staticMobilePlacement(fullWidth, fullHeight, sourceWidth, texture.height, seatTop, focus);
    const scale = placement?.scale ?? Math.max(fullWidth / sourceWidth, fullHeight / bodyHeight);
    const imageWidth = sourceWidth * scale, imageHeight = bodyHeight * scale;
    // Seat artwork places faces near the top. Crop excess height below them.
    const imageY = alignTop ? 0 : (fullHeight - imageHeight) / 2;
    sprite.pos(x, y);
    sprite.size(width, height);
    sprite.graphics.clear();
    frameTransform = yjcmSeatTransform(-x, -y, fullWidth, fullHeight);
    clipped = x !== 0 || y !== 0 || width < fullWidth || height < fullHeight;
    let heightAbove, core;
    if (motion) {
      heightAbove = motion.fit ? motion.fit(-x, -y, fullWidth, fullHeight)
        : fitYjcmMotion(motion, -x, -y, fullWidth, fullHeight);
      motionVisible = heightAbove !== undefined;
      if (motionVisible) core = motion.getSeatCore?.();
      if (motion.actor.visible !== motionVisible) {
        motion.actor.visible = motionVisible;
        if (!motionVisible) motion.stopEffect?.();
        motion.setPlaying?.(motionVisible);
      }
    }
    if (!motionVisible) {
      heightAbove = seatTop * scale;
      staticDraw = [(placement?.x ?? (fullWidth - imageWidth) / 2) - x,
        (placement?.y ?? imageY - heightAbove) - y, imageWidth, texture.height * scale];
      if (placement) {
        const subject = mobileSplitSubject(focus, x, width, fullWidth);
        const cx = placement.x + (subject ?? focus).x * imageWidth, cy = placement.y + focus.y * texture.height * scale;
        const rx = subject ? width / 2 : .31 * focus.width * imageWidth, ry = .31 * focus.height * texture.height * scale;
        core = { left: cx - rx, right: cx + rx, top: cy - ry, bottom: cy + ry };
      }
      if (placement && heightAbove) {
        // Only draw the portion of the authored headdress that meets the card edge.
        heightAbove = !hasArtworkAbove || placement.y < -heightAbove - .5 ? 0 :
          Math.max(0, Math.min(heightAbove, -placement.y));
      }
      if (placement?.underlayScale) {
        const cover = placement.underlayScale;
        sprite.graphics.drawTexture(texture, (fullWidth - sourceWidth * cover) / 2 - x,
          -seatTop * cover - y, sourceWidth * cover, texture.height * cover);
      }
      sprite.graphics.drawTexture(texture, ...staticDraw);
    }
    const clipX = core ? mobileClipOffset(x, width, fullWidth, core.left, core.right) : 0;
    const clipY = core ? mobileClipOffset(y, height, fullHeight, core.top, core.bottom) : 0;
    sprite.scrollRect = new laya.Rectangle(clipX, clipY, width, height);
    if (heightAbove && !overhang) {
      const name = focus || motion?.getSeatCore ? 'sgs-mobile-seat-overhang' : 'sgs-yjcm-idle-overhang';
      overhang = createPortraitOverhang(laya, avatar, sprite, name, paintOverhang);
    }
    if (overhang) overhang.height = y === 0 ? heightAbove : 0;
    lastBounds = key;
    return true;
  }
  function dispose() {
    releaseIdleRate?.();
    motionRequest?.abort();
    activeMotion?.abort();
    overhang?.destroy();
    layers.dispose();
    sprite?.destroy(true);
    art.dispose();
  }
  function refresh() {
    const drawable = draw();
    sprite.visible = drawable && !effectHidden && !hiddenPortraitLayers.has(sprite);
    if (!sprite.visible) motion?.stopEffect?.();
    if (overhang) {
      // Mobile character artwork sits behind the chat controls.
      const chat = scene?.chatViewUI;
      const anchor = chat?.parent === scene && scene?.contains?.(avatar) ? chat : avatar;
      const parent = anchor.parent;
      if (parent && (overhang.parent !== parent || overhangAnchor !== anchor)) {
        overhang.removeSelf();
        overhang.zOrder = anchor.zOrder;
        const behindChat = (focus || motion?.getSeatCore) && anchor === chat;
        parent.addChildAt(overhang, parent.getChildIndex(anchor) + (behindChat ? 0 : 1));
        overhangAnchor = anchor;
      }
    }
    if (drawable) layers.refresh();
    else layers.dispose();
  }
  try {
    sprite = new laya.Sprite();
    sprite.name = preview ? 'sgs-local-skin-seat-preview' : portraitName;
    sprite.mouseEnabled = false;
    if (!draw()) throw new Error('当前座位立绘区域不可用。');
    avatar.addChildAt(sprite, 0);
  } catch (error) { dispose(); throw error; }
  return { texture, dispose, get canOpenFrame() {
    return !clipped && !avatar.mask && !sprite.destroyed;
  }, get needsChromeClearance() {
    return !avatar.mask && overhang?.height > 0 && Boolean(motionVisible || hasArtworkAbove);
  },
    mobileEffects() { return motion?.effects; },
    setUpcomingMotion(animation) {
      if (sprite.destroyed) return;
      motion?.actor.removeSelf();
      motion = animation;
      motionVisible = false;
      if (motion) sprite.addChild(motion.actor);
      lastBounds = null;
      refresh();
    },
    stopMobileEffect() { motion?.stopEffect?.(); },
    playMobileEffect(plan, options) { return motionVisible && (motion.playEffect?.(plan, options) ?? false); },
    effectAnchor(host) {
    if (sprite.destroyed || !draw()) return;
    const actor = motionVisible ? motion.actor : undefined;
    // Entry clips can start while their idle is loading. Use the same authored card frame in that case.
    const { x, y, scaleX, scaleY } = actor?.parent === sprite ? actor : frameTransform;
    const point = host.globalToLocal(sprite.localToGlobal(new laya.Point(x, y)));
    const lower = host.globalToLocal(sprite.localToGlobal(new laya.Point(x, y + scaleY)));
    const right = host.globalToLocal(sprite.localToGlobal(new laya.Point(x + scaleX, y)));
    return { x: point.x, y: point.y, scale: Math.abs(lower.y - point.y), scaleX: Math.abs(right.x - point.x) };
  }, effectClip(host) {
    if (sprite.destroyed || !draw() || !clipped) return;
    const first = host.globalToLocal(sprite.localToGlobal(new laya.Point(0, 0)));
    const last = host.globalToLocal(sprite.localToGlobal(new laya.Point(sprite.width, sprite.height)));
    return new laya.Rectangle(Math.min(first.x, last.x), Math.min(first.y, last.y),
      Math.abs(last.x - first.x), Math.abs(last.y - first.y));
  }, setEffectHidden(hidden) {
    if (sprite.destroyed) return;
    effectHidden = hidden;
    refresh();
  }, animate(win, entry, onStarted) {
    const spec = entry.mobileMotion ? `${entry.mobileMotion}:${entry.mobileForm ?? ''}` : entry.motion;
    if (!spec || spec === motionSpec || win.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    motionSpec = spec;
    motionRequest?.abort();
    const controller = motionRequest = new win.AbortController();
    function show(animation) {
      if (sprite.destroyed) { controller.abort(); return; }
      releaseIdleRate?.();
      const started = activeMotion !== controller;
      if (started) {
        activeMotion?.abort();
        activeMotion = controller;
        motionRequest = null;
      }
      animation.actor.name = entry.mobileMotion ? 'sgs-mobile-idle' : 'sgs-yjcm-idle';
      sprite.addChild(animation.actor);
      motion = animation;
      lastBounds = null;
      refresh();
      releaseIdleRate = idleRate?.watch(animation.setSmoothIdle, () =>
        animation.actor.parent === sprite && animation.actor.visible && sprite.visible &&
        sprite.displayedInStage && sprite.realVisible !== false);
      if (started && idleRate) controller.signal.addEventListener('abort', () => {
        releaseIdleRate?.();
        releaseIdleRate = undefined;
      }, { once: true });
      if (started) onStarted?.();
    }
    const loading = entry.mobileMotion ? loadMobileMotion(win, entry, controller.signal).then(animation => {
      if (animation) show(animation);
    }) : playYjcmSeatMotion(win, spec, controller.signal, show);
    void loading.catch(() => controller.abort());
  }, refresh };
}

function hidePortraitLayers(avatar, preview) {
  // The seat preview, selected portrait and loading cover can overlap.
  const hidden = new Set();
  function release(node) {
    hidden.delete(node);
    const state = hiddenPortraitLayers.get(node);
    if (--state.count > 0) return;
    hiddenPortraitLayers.delete(node);
    if (!node.destroyed) node.visible = state.visible;
  }
  return { refresh() {
    for (const node of hidden) if (node.destroyed) release(node);
    const nodes = portraitLayers.map(key => avatar[key]);
    if (preview) nodes.push(avatar.getChildByName(portraitName));
    for (const node of nodes) {
      if (!node || node.destroyed) continue;
      let state = hiddenPortraitLayers.get(node);
      if (!state) hiddenPortraitLayers.set(node, state = { count: 0, visible: node.visible });
      if (!hidden.has(node)) { hidden.add(node); state.count++; }
      if (node.visible !== false) state.visible = node.visible;
      node.visible = false;
    }
  }, dispose() {
    for (const node of hidden) release(node);
  } };
}
