import { read } from '../../shared/safe-read.js';
import { DEATH_VOICE } from './cross-voice.js';

const skillNumber = id => Number.isSafeInteger(id) && (id > 0 || id === DEATH_VOICE);

export function defaultNativeVoices(option, targets, available) {
  const source = { general: option.sourceId, skin: option.id, ...(option.forms?.count > 1 && { multi: true }) };
  const bindings = { [DEATH_VOICE]: { ...source, skill: DEATH_VOICE } };
  const remaining = [], reserved = new Set();
  const key = skill => skill.name.normalize('NFKC').trim();
  for (const target of targets ?? []) {
    const match = available?.find(voice => key(voice) === key(target));
    if (match) {
      reserved.add(match.id);
      bindings[target.id] = { ...source, skill: match.id };
    } else remaining.push(target.id);
  }
  const pool = available?.filter(voice => !reserved.has(voice.id));
  if (pool?.length) remaining.forEach((id, i) => {
    bindings[id] = { ...source, skill: pool[i % pool.length].id };
  });
  return bindings;
}

export function normalizeNativeVoices(value) {
  const result = {};
  for (const [key, item] of Object.entries(value ?? {})) {
    const id = Number(key);
    if (!skillNumber(id) || !Number.isSafeInteger(item?.general) || item.general <= 0 ||
        !Number.isSafeInteger(item.skin) || item.skin < 0 || !skillNumber(item.skill)) continue;
    result[id] = { general: item.general, skin: item.skin, skill: item.skill, ...(item.multi && { multi: true }) };
  }
  return result;
}

export function createNativeVoiceReader(ctx) {
  const cards = new Map();
  const skillIndices = new Map();
  return function url(binding, form = 1) {
    if (!binding || ctx.scope.signal.aborted) return;
    const { general, skin, skill, multi } = binding;
    let card = cards.get(general);
    if (!card) {
      card = read(() => ctx.game.getClass('GeneralCard').GetInstance(general, false, null, false));
      if (!card) return;
      cards.set(general, card);
    }
    const style = multi ? form : 0;
    return read(() => {
      if (skill === DEATH_VOICE) {
        const preview = Object.create(card, {
          skinId: { value: skin }, jueXingState: { value: style },
          soundIndex: { value: card.soundIndex ?? 0, writable: true },
        });
        const sound = preview.DeadSoundUrl;
        card.soundIndex = preview.soundIndex;
        return sound;
      }
      const native = ctx.game.getClass('Skill').GetInstance(skill);
      if (typeof native?.GetSoundUrl !== 'function') return;
      const key = `${general}:${skin}:${skill}:${style}`;
      const voice = Object.create(native, {
        SoundGeneralID: { value: () => card.SoundCardID || general },
        SoundSkinID: { value: () => skin },
        soundIndex: { value: skillIndices.get(key) ?? native.soundIndex ?? 0, writable: true },
      });
      const source = { CardId: general, SoundCardID: card.SoundCardID || general, SkinId: skin };
      const sound = voice.GetSoundUrl({ GetGeneralBySkillIdOnlyId: () => source, GetSkinStyleByGeneralID: () => style });
      skillIndices.set(key, voice.soundIndex);
      return sound;
    });
  };
}
