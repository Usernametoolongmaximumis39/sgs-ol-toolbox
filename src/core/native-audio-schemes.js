import { ResourceScope } from './resources.js';
import { createAudioAssets } from './audio-assets.js';
import { isNativeNodeMounted } from '../shared/native-tree.js';
import { read } from '../shared/safe-read.js';
import { SHANHE_BATTLE_SCENE } from '../shared/shanhe-scenes.js';

const MUSIC_CUE = /\/voice\/bgm\/(sgs-toolbox-[a-z0-9.-]+)(?:~ready)?(\.[a-z0-9]+)([?#].*)?$/i;
const VOICE_CLIP = /^(?:[^?#]*\/)?voice\/(chat|spell\/card)\/([\w.-]+)\.(?:mp3|ogg)(?:[?#].*)?$/i;
const VOICE_OFFSET = 3;
const VOICE_DOWNLOAD_LIMIT = 1024 * 1024;
const VOICE_PRELOAD_CONCURRENCY = 4;
const NATIVE_BGM = /((?:^|\/)voice\/bgm\/)([\w-]+)(\.[a-z0-9]+)([?#].*)?$/i;
// The three chapter battle cues used by the native RogueLikeGameScene.
const SHANHE_BATTLE_BGM = new Set(['bgm_huangjinzhiluan', 'bgm_zhangqiandianbing', 'bgm_dandaofuhui']);

function isShanheBattle(scene) {
  return (scene?.SceneName || scene?.sceneName || scene?.name) === SHANHE_BATTLE_SCENE;
}

function soundSetsFrom(caller) {
  const managers = read(() => caller?.constructor?.managerList);
  return Array.isArray(managers) && managers.find(manager => manager.SoundSets?.soundFileList)?.SoundSets;
}

function findSoundSets(game, scene) {
  const sceneSettings = soundSetsFrom(read(() => scene?.gameManager));
  if (sceneSettings) return sceneSettings;
  const dispatcher = game.getDispatcher();
  // Laya stores either one listener or an array. Stop before reading unrelated arrays.
  for (const group of Object.values(dispatcher?._events ?? {})) {
    if (Array.isArray(group)) {
      for (const listener of group) {
        const settings = soundSetsFrom(listener?.caller);
        if (settings) return settings;
      }
    } else {
      const settings = soundSetsFrom(group?.caller);
      if (settings) return settings;
    }
  }
}

function findPanel(stage) {
  const nodes = stage ? [stage] : [];
  for (let remaining = 4000; nodes.length && remaining > 0; remaining--) {
    const node = nodes.pop();
    if (!node || node.destroyed || node.visible === false) continue;
    if (soundPane(node)) return node;
    for (const child of node._children ?? []) nodes.push(child);
  }
  return null;
}

function descriptor(target, key) {
  for (let cursor = target; cursor; cursor = Object.getPrototypeOf(cursor)) {
    const property = Object.getOwnPropertyDescriptor(cursor, key);
    if (property) return property;
  }
}

function overlaySetting(scope, target, key, get, suppressWrite) {
  const original = descriptor(target, key);
  if (!original?.get || !original.set) return;
  const own = Object.getOwnPropertyDescriptor(target, key);
  const getter = function () { return get(() => original.get.call(this)); };
  const setter = function (value) { if (!suppressWrite()) original.set.call(this, value); };
  Object.defineProperty(target, key, { configurable: true, get: getter, set: setter });
  scope.add(() => {
    const property = Object.getOwnPropertyDescriptor(target, key);
    if (property?.get !== getter || property.set !== setter) return;
    if (own) Object.defineProperty(target, key, own);
    else delete target[key];
  });
}

function sameRows(current, rows) {
  return current.length === rows.length && rows.every((row, index) =>
    row.value === current[index].value && row.label === current[index].label);
}

function syncCombo(combo, rows, selected) {
  if (!combo || combo.destroyed) return;
  const changed = !sameRows(combo._data, rows);
  if (!changed && combo.SelectedValue === selected) return;
  const handler = combo.selectHandler;
  combo.selectHandler = null;
  try {
    if (changed) {
      if (combo._isOpen) combo.isOpen = false;
      combo.data = rows;
    }
    combo.SelectedValue = selected;
  } finally { combo.selectHandler = handler; }
}

const soundPane = node => Array.isArray(node.bgComBox?._data) && Array.isArray(node.chatFastComBox?._data)
  && typeof node.onComBoxSelect === 'function' && typeof node.onChatFastComBoxSelect === 'function';

export function attachNativeAudioSchemes({ window, game, sceneWatch, scope, schemes, current, select, notify }) {
  let stage, stageScope, sound, soundScope, sets, setsScope, musicBinding, shanheBinding;
  let panel;
  const assets = createAudioAssets(window);
  let voicePreload;
  let selection = null, stockView = 0, nativeAudio, lastClassic;
  const musicRows = () => [...schemes.music.values()];
  const voiceRows = () => [...schemes.voice.values()];
  const stockMusic = () => sets?.bgMusicName;
  const stockVoice = () => sets?.chatFastType ?? 1;
  const cueFor = scheme => typeof scheme.src === 'object' && assets.ready(scheme.src) ? scheme.cue + '~ready' : scheme.cue;
  const actualUrl = url => read(() => window.Laya.URL.formatURL(url)) ?? url;
  const defaultTrack = () => stockMusic() && sets?.soundFileList?.includes(stockMusic()) ? stockMusic() : 'BackGroundMusic02';
  const replaceCue = (url, cue) => url.replace(MUSIC_CUE, (_, _old, ext, suffix = '') => '/voice/bgm/' + cue + ext + suffix);

  function syncAssets() {
    const voice = current('voice');
    assets.keep(current('music'), voice);
    if (voicePreload?.voice === voice) return;
    const run = { voice };
    voicePreload = run;
    if (!voice?.preload?.length) return;
    const sources = voice.preload.values();
    async function load() {
      while (voicePreload === run) {
        const next = sources.next();
        if (next.done) return;
        await assets.request(voice, next.value, { limit: VOICE_DOWNLOAD_LIMIT });
      }
    }
    for (let i = 0; i < Math.min(voice.preload.length, VOICE_PRELOAD_CONCURRENCY); i++) void load();
  }

  function requestMusic(scheme) {
    assets.request(scheme, scheme.src, {
      limit: 8 * 1024 * 1024,
      loaded() {
        updatePlayList();
        const pending = musicBinding;
        const active = pending?.scheme === scheme && !pending.custom && pending.channel && !pending.channel.isStopped
          && sound?._bgMusic === actualUrl(pending.source);
        if (active && !sound.muted && !sound.musicMuted && !sets?.BgClose && !sets?.MainClose) {
          const volume = pending.channel.volume;
          replayMusic(pending);
          if (musicBinding === pending) {
            const channel = sound.playMusic(replaceCue(pending.url, cueFor(scheme)), ...pending.args);
            if (channel && Number.isFinite(volume)) channel.volume = volume;
          }
        }
        refresh();
      },
      failed(error) {
        if (current('music') !== scheme) return;
        select('music', null);
        refresh();
        notify?.(`《${scheme.name}》下载失败，已保留原音乐。可重新选择重试。\n${error.message}`);
      },
    });
  }

  function playBattleCue(key) {
    const voice = current('voice'), clip = voice?.battleClips.get(key);
    if (!clip || !sound || sound.muted || sound.soundMuted) return;
    const source = assets.ready(clip);
    if (!source) {
      assets.request(voice, clip, { limit: VOICE_DOWNLOAD_LIMIT });
      return;
    }
    if (typeof nativeAudio?.PlaySkillSound === 'function') {
      nativeAudio.PlaySkillSound(source, 1);
      return;
    }
    if (!sets || sets.CardClose || sets.MainClose) return;
    const volume = Math.min(sets.MainVol, sets.CardVol) / 100;
    if (!(volume > 0 && volume <= 1)) return;
    const channel = sound.playSound(source, 1);
    if (channel) channel.volume = volume;
  }

  function shanheSource(url) {
    if (!sets || !isShanheBattle(game.getScene?.())) return;
    const path = NATIVE_BGM.exec(url);
    if (!path) return;
    const [, root, cue, extension, suffix = ''] = path;
    if (!SHANHE_BATTLE_BGM.has(cue) && !sets.soundFileList?.includes(cue)) return;
    const active = current('music');
    if (active) requestMusic(active);
    return assets.ready(active?.src) || url.slice(0, path.index) + root + defaultTrack() + extension + suffix;
  }

  function syncShanheMusic() {
    const playing = sound?._bgMusic;
    const previous = shanheBinding && actualUrl(shanheBinding.src) === playing ? shanheBinding : null;
    const channel = sound?._musicChannel;
    if (!channel || channel.isStopped || sound.muted || sound.musicMuted || sets?.BgClose || sets?.MainClose) return;
    const url = previous?.url ?? playing;
    const source = shanheSource(url);
    if (!source || actualUrl(source) === playing) return;
    const volume = channel.volume;
    const next = sound.playMusic(url, ...(previous?.args ?? [channel.loops ?? 0, channel.completeHandler]));
    if (next && Number.isFinite(volume)) next.volume = volume;
  }

  function releaseShanheMusic() {
    const previous = shanheBinding;
    shanheBinding = undefined;
    const channel = sound?._musicChannel;
    if (!previous || sound._bgMusic !== actualUrl(previous.src) || !channel || channel.isStopped || previous.url === previous.src) return;
    // If the next scene has already played its own cue, the binding has been cleared.
    const volume = channel.volume;
    const next = sound.playMusic(previous.url, ...previous.args);
    if (next && Number.isFinite(volume)) next.volume = volume;
  }

  function replayMusic(previous) {
    if (nativeAudio?.lastUrl === previous.url) {
      read(() => nativeAudio.PlayMainBGM());
    }
    if (sound._bgMusic !== actualUrl(previous.source)) return;
    const pane = lastClassic?.deref();
    if (pane && pane.manger === sets && !pane.destroyed) {
      const prior = selection;
      selection = { kind: 'music', scheme: previous.scheme };
      try { read(() => pane.onComBoxSelect()); }
      finally { selection = prior; }
    }
  }

  function restoreMusic() {
    const previous = musicBinding;
    musicBinding = undefined;
    if (!previous?.custom || sound?._bgMusic !== actualUrl(previous.source) || previous.channel?.isStopped) return;
    const volume = previous.channel?.volume;
    replayMusic(previous);
    if (sound?._bgMusic !== actualUrl(previous.source)) return;
    const channel = sound.playMusic(replaceCue(previous.url, defaultTrack()), ...previous.args);
    if (channel && Number.isFinite(volume)) channel.volume = volume;
  }

  function connectSound(next) {
    if (next === sound) return;
    restoreMusic();
    soundScope?.dispose();
    releaseShanheMusic();
    sound = next;
    if (typeof sound?.playMusic !== 'function' || typeof sound.playSound !== 'function') return;
    soundScope = new ResourceScope();
    soundScope.patch(sound, 'playMusic', original => function (url, ...args) {
      const source = shanheSource(url);
      if (source) {
        musicBinding = undefined;
        shanheBinding = { url, args, src: source };
        // Switching chapters can request another native cue while the chosen track is already playing.
        if (this._bgMusic === actualUrl(source) && this._musicChannel && !this._musicChannel.isStopped) return this._musicChannel;
        return Reflect.apply(original, this, [source, ...args]);
      }
      shanheBinding = undefined;
      const active = current('music');
      if (!active || MUSIC_CUE.exec(url)?.[1] !== active.cue) {
        musicBinding = undefined;
        return Reflect.apply(original, this, [url, ...args]);
      }
      requestMusic(active);
      const custom = assets.ready(active.src);
      const sourceUrl = custom || replaceCue(url, defaultTrack());
      const before = this._musicChannel;
      const channel = !custom && before && !before.isStopped && this._bgMusic === actualUrl(sourceUrl)
        ? before : Reflect.apply(original, this, [sourceUrl, ...args]);
      musicBinding = { scheme: active, url, args, channel, source: sourceUrl, custom };
      return channel;
    });
    soundScope.patch(sound, 'playSound', original => function (url, ...args) {
      const voice = current('voice');
      const match = voice && typeof url === 'string' ? VOICE_CLIP.exec(url) : null;
      const clip = match && (match[1].toLowerCase() === 'chat' ? voice.clips : voice.cardClips).get(match[2]);
      if (clip) assets.request(voice, clip, { limit: VOICE_DOWNLOAD_LIMIT });
      return Reflect.apply(original, this, [assets.ready(clip) || url, ...args]);
    });
  }

  function connectSettings(next) {
    if (next === sets) return;
    updatePlayList(true);
    setsScope?.dispose();
    sets = next;
    if (!sets) return;
    setsScope = new ResourceScope();
    overlaySetting(setsScope, sets, 'BgMusicName',
      stock => stockView || !current('music') ? stock() : cueFor(current('music')),
      () => selection?.kind === 'music' && selection.scheme);
    overlaySetting(setsScope, sets, 'ChatFastType',
      stock => stockView || !current('voice') ? stock() : 1,
      () => selection?.kind === 'voice' && selection.scheme);
    for (const key of ['updateInitialValues', 'hasValuesChanged']) {
      if (typeof sets[key] !== 'function') continue;
      setsScope.patch(sets, key, original => function (...args) {
        stockView++;
        try { return Reflect.apply(original, this, args); }
        finally { stockView--; }
      });
    }
  }

  function updatePlayList(stockOnly = false) {
    const list = sets?.soundFileList;
    if (!Array.isArray(list)) return;
    const originals = list.filter(name => !String(name).startsWith('sgs-toolbox-'));
    const next = !stockOnly && originals.length ? originals.concat(musicRows().map(cueFor)) : originals;
    if (next.length !== list.length || next.some((name, index) => name !== list[index])) list.splice(0, list.length, ...next);
  }

  function selectFromNative(kind, scheme, action) {
    const prior = selection;
    select(kind, scheme?.id ?? null);
    if (kind === 'music' && scheme) requestMusic(scheme);
    selection = { kind, scheme };
    try { return action(); }
    finally {
      selection = prior;
      syncAssets();
    }
  }

  function patchCombo(panelScope, box, kind) {
    const handler = box.selectHandler;
    if (typeof handler?.method !== 'function') return;
    panelScope.patch(handler, 'method', original => function (...args) {
      const index = box.SelectedValue;
      const scheme = kind === 'music'
        ? musicRows().find(row => cueFor(row) === sets?.soundFileList?.[index])
        : voiceRows()[index - VOICE_OFFSET];
      return selectFromNative(kind, scheme, () => Reflect.apply(original, this, args));
    });
  }

  function renderMusic(box, stockOnly) {
    const bg = sets?.soundbgVoList, files = sets?.soundFileList;
    if (!Array.isArray(bg) || !bg.length || !Array.isArray(files)) return;
    const rows = bg.filter(Boolean).map(row => ({ value: row.pram2, label: row.pram }));
    if (!stockOnly) for (const music of musicRows()) {
      const index = files.indexOf(cueFor(music));
      if (index >= 0) rows.push({ value: index, label: music.name });
    }
    const index = files.indexOf(stockOnly ? stockMusic() : sets.BgMusicName);
    syncCombo(box, rows, index < 0 ? 1 : index);
  }

  function voiceOptions(currentRows, stockOnly) {
    const rows = currentRows.filter(row => Number(row.value) < VOICE_OFFSET);
    const voices = stockOnly ? [] : voiceRows();
    voices.forEach((voice, index) => rows.push({ value: VOICE_OFFSET + index, label: voice.name }));
    const index = voices.indexOf(current('voice'));
    return { rows, selected: index < 0 ? stockVoice() : VOICE_OFFSET + index };
  }

  function attachPanel(pane) {
    const panelScope = new ResourceScope();
    if (typeof WeakRef === 'function') lastClassic = new WeakRef(pane);
    const { bgComBox, chatFastComBox } = pane;
    const width = bgComBox.width;
    patchCombo(panelScope, bgComBox, 'music');
    patchCombo(panelScope, chatFastComBox, 'voice');
    const render = stockOnly => {
      renderMusic(bgComBox, stockOnly);
      const { rows, selected } = voiceOptions(chatFastComBox._data, stockOnly);
      syncCombo(chatFastComBox, rows, selected);
      if (Number.isFinite(width) && Number.isFinite(pane.width) && Number.isFinite(bgComBox.x)) {
        const longest = Math.max(0, ...musicRows().map(row => row.name.length));
        const next = stockOnly ? width : Math.max(width, Math.min(pane.width - bgComBox.x - 16, longest * 13 + 36));
        if (bgComBox.width !== next) bgComBox.Width = next;
      }
    };
    panelScope.add(() => { if (!pane.destroyed) render(true); });
    return { pane, render, dispose: () => panelScope.dispose() };
  }

  function updatePanel(next) {
    if (next !== panel?.pane) {
      panel?.dispose();
      panel = next ? attachPanel(next) : null;
    }
    panel?.render(false);
  }

  function rememberNativeAudio() {
    const listeners = stage?._events?.click;
    for (const listener of Array.isArray(listeners) ? listeners : [listeners]) {
      const caller = listener?.caller;
      const ctor = caller?.constructor;
      if (typeof caller?.stageClickHandler === 'function' && typeof ctor?.PlayMainBGM === 'function') nativeAudio = ctor;
    }
  }

  function refresh() {
    if (scope.closed) return;
    const nextStage = window.Laya?.stage;
    if (stage !== nextStage) {
      stageScope?.dispose();
      nativeAudio = lastClassic = null;
      stage = nextStage;
      if (typeof stage?.on === 'function' && typeof stage.off === 'function') {
        stageScope = new ResourceScope();
        const currentStage = stage;
        const clicked = () => queueMicrotask(refresh);
        currentStage.on('click', stageScope, clicked);
        const owner = stageScope;
        owner.add(() => currentStage.off('click', owner, clicked));
      }
    }
    if (!nativeAudio) rememberNativeAudio();
    const providers = schemes.music.size || schemes.voice.size;
    const scene = game.getScene?.();
    const shanheBattle = isShanheBattle(scene);
    const currentPane = panel?.pane;
    const visible = !providers ? null : isNativeNodeMounted(currentPane, stage) ? currentPane : findPanel(stage);
    if (!providers) {
      updatePlayList(true);
      updatePanel(visible);
    }
    const native = visible?.manger;
    connectSound(providers || shanheBattle ? window.Laya?.SoundManager : null);
    connectSettings(providers || shanheBattle ? native ?? findSoundSets(game, scene) ?? sets : null);
    updatePlayList();
    if (musicBinding && current('music') !== musicBinding.scheme) restoreMusic();
    if (shanheBattle) syncShanheMusic();
    else releaseShanheMusic();
    syncAssets();
    updatePanel(visible);
  }

  scope.add(sceneWatch.watch(refresh, 500, true));
  scope.add(() => {
    updatePanel(null);
    stageScope?.dispose();
    updatePlayList(true);
    restoreMusic();
    connectSettings(null);
    connectSound(null);
    voicePreload = undefined;
    assets.keep();
    stage = nativeAudio = lastClassic = null;
  });
  return { refresh, playBattleCue };
}
