import { buildYjcmData, YJCM_MOTION_SCHEMA, YJCM_VOICE_SCHEMA } from './yjcm-data.js';
import { YJCM_EFFECT_SCHEMA } from './yjcm-effect-data.js';
import { createYjcmIndex } from './yjcm.js';
import { createSkinCacheStore } from './cache-store.js';
import { discoverYjcmVoices } from './yjcm-voice-discovery.js';

const freshness = 15 * 60 * 1000;
const retryDelay = 60 * 1000;

export function createYjcmCatalogue(ctx) {
  const { window: win, scope } = ctx;
  const { transaction, close } = createSkinCacheStore(win, scope.signal, {
    name: 'sgs-toolbox-yjcm-index-v1', store: 'catalogue', label: '皮肤索引缓存',
  });
  let current, cachedIndex, record, pending, warmed;
  let retryAt = 0;

  function currentSchema(data) {
    return data?.motion && data.dynamicSkins && data.effects && data.effectSchema === YJCM_EFFECT_SCHEMA &&
      data.motionSchema === YJCM_MOTION_SCHEMA && data.voiceSchema === YJCM_VOICE_SCHEMA;
  }

  function fresh() {
    const age = Date.now() - record?.savedAt;
    return currentSchema(record?.data) && age >= 0 && age < freshness;
  }

  function warm() {
    return warmed ??= transaction('readonly', store => store.get('latest')).then(saved => {
      if (!scope.signal.aborted && saved?.data) {
        const { data } = saved;
        const effectSchema = data.effectSchema;
        // Schema 2 plans remain playable while the added sound and clipping flags refresh.
        const hasEffects = data.motion && data.dynamicSkins && data.effects && (effectSchema === 2 || effectSchema === YJCM_EFFECT_SCHEMA);
        cachedIndex = createYjcmIndex(hasEffects ? data : { ...data, effects: undefined });
        record = saved;
      }
    }).catch(() => {});
  }

  async function initialize() {
    await warm();
    const { signal } = scope;
    if (signal.aborted) throw new Error('皮肤索引读取已取消');
    if (cachedIndex && fresh()) return current = cachedIndex;
    try {
      const knownVersion = currentSchema(record?.data) ? record.version : undefined;
      const source = await ctx.game.loadConfigData('yjcm-skins', { signal, knownVersion });
      if (signal.aborted) throw new Error('皮肤索引读取已取消');
      const projected = knownVersion && source.unchanged ? record.data : buildYjcmData(source);
      const data = await discoverYjcmVoices(win, projected, signal, record?.data.probedVoices);
      if (signal.aborted) throw new Error('皮肤索引读取已取消');
      if (data !== record?.data) cachedIndex = createYjcmIndex(data);
      current = cachedIndex;
      record = { savedAt: Date.now(), version: source.version, data };
      retryAt = 0;
      const saved = record;
      void transaction('readwrite', store => store.put(saved, 'latest')).catch(() => {});
      return current;
    } catch (error) {
      if (!signal.aborted && cachedIndex) {
        retryAt = Date.now() + retryDelay;
        return current = cachedIndex;
      }
      throw error;
    }
  }

  scope.add(() => {
    current = null;
    cachedIndex = null;
    record = null;
    close();
  });
  return {
    get current() { return current; },
    get cached() { return record?.data.motion && record.data.dynamicSkins ? cachedIndex : undefined; },
    get needsRefresh() { return Boolean(cachedIndex && !fresh() && Date.now() >= retryAt); },
    warm,
    load() {
      if (scope.signal.aborted) return Promise.reject(new Error('皮肤索引读取已取消'));
      if (current && (fresh() || Date.now() < retryAt)) return Promise.resolve(current);
      pending ??= initialize().finally(() => { pending = null; });
      return pending;
    },
  };
}
