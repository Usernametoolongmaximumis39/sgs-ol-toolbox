import { ResourceScope } from './resources.js';
import { attachNativeAudioSchemes } from './native-audio-schemes.js';
import { attachBattleAudio, battleAudioKey } from './battle-audio.js';
import { validateHashedResource } from './verified-resource.js';
import { DEVELOPMENT } from './distribution.js';
import { withOfficialAudioMirror } from './official-audio-mirror.js';

const ASSET_KEY = /^[\w.-]{1,64}$/;
const CARD_AUDIO_KEY = /^\d{1,8}(?:\.\d{1,8}){0,3}$/;
const MP3 = /^data:audio\/mpeg;base64,[A-Za-z0-9+/]+={0,2}$/;

function audioSource(src, useOfficialMirror) {
  if (src && typeof src === 'object') {
    const source = validateHashedResource(src, '音频');
    return useOfficialMirror ? withOfficialAudioMirror(source) : source;
  }
  // Existing installed and rollback packages still use string sources.
  if (typeof src === 'string' && src.length <= 8 * 1024 * 1024 && MP3.test(src)) return src;
  const url = new URL(src);
  if (url.protocol !== 'https:' || url.username || url.password) throw new TypeError('音频需要 HTTPS 地址或内嵌 MP3');
  return url.href;
}

export function createAudioSchemes({ window, game, settings, sceneWatch, scope, notify, journal }) {
  const preferences = settings.namespace('audio-schemes');
  const schemes = { music: new Map(), voice: new Map() };
  const selected = { music: preferences.get('music', null), voice: preferences.get('voice', null) };
  const current = kind => schemes[kind].get(selected[kind]);
  function select(kind, id) {
    selected[kind] = id;
    try { preferences.set(kind, id); }
    catch { notify?.('音频方案已切换，本次选择无法保存'); }
  }

  function register(owner, kind, spec) {
    const entries = schemes[kind];
    if (!entries || typeof spec?.id !== 'string' || !spec.id.startsWith(owner + '.') || !/^[a-z][a-z0-9.-]{0,63}$/.test(spec.id)
      || typeof spec.name !== 'string' || !spec.name.trim() || /[,，\r\n]/.test(spec.name) || spec.name.length > 40
      || entries.has(spec.id)) throw new TypeError('音频方案的 ID 或名称无效');
    const scheme = { id: spec.id, name: spec.name.trim() };
    const useOfficialMirror = !DEVELOPMENT && owner === 'audio-schemes';
    if (kind === 'music') {
      scheme.src = audioSource(spec.src, useOfficialMirror);
      scheme.cue = 'sgs-toolbox-' + spec.id;
    } else {
      // Aliases share a resource identity so an asset is verified only once.
      const sources = new Map();
      const clipMap = (clips, validKey, label) => new Map(Object.entries(clips ?? {}).map(([key, src]) => {
        if (!validKey(key)) throw new TypeError(label + '音频标识无效');
        if (!sources.has(src)) sources.set(src, audioSource(src, useOfficialMirror));
        return [key, sources.get(src)];
      }));
      scheme.clips = clipMap(spec.clips, key => ASSET_KEY.test(key), '快捷短语');
      scheme.cardClips = clipMap(spec.cardClips, key => CARD_AUDIO_KEY.test(key), '卡牌');
      scheme.battleClips = clipMap(spec.battleClips, battleAudioKey, '牌局事件');
      if (spec.preload !== undefined) {
        if (!Array.isArray(spec.preload) || spec.preload.some(src => !sources.has(src))) {
          throw new TypeError('预加载音频须引用方案已声明的音频');
        }
        scheme.preload = [...new Set(spec.preload.map(src => sources.get(src)))];
      }
    }
    entries.set(scheme.id, scheme);
    function release() {
      if (entries.get(scheme.id) !== scheme) return;
      entries.delete(scheme.id);
      runtime.refresh();
    }
    try {
      runtime.refresh();
    } catch (error) {
      release();
      throw error;
    }
    return release;
  }
  const runtimeScope = new ResourceScope();
  const runtime = attachNativeAudioSchemes({ window, game, sceneWatch, scope: runtimeScope, schemes, current, select, notify });
  if (journal) attachBattleAudio({ window, game, journal, scope: runtimeScope,
    cueEnabled: () => current('voice')?.battleClips.size > 0, play: runtime.playBattleCue });
  scope.add(() => {
    schemes.music.clear();
    schemes.voice.clear();
    runtimeScope.dispose();
  });
  return { register };
}
