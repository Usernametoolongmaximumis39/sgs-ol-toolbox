import bank from './new-three-kingdoms-assets.json' with { type: 'json' };

const mediaRoot = 'http://127.0.0.1:17321/audio/audio-schemes/1.0.2/';
const assets = new Map(Object.entries(bank.sha256).map(([key, sha256]) => {
  if (!/^voice-[a-z0-9-]+$/.test(key) || !/^[a-f0-9]{64}$/.test(sha256)) {
    throw new TypeError('新三国配音素材清单无效：' + key);
  }
  return [key, { url: mediaRoot + key + '.mp3', sha256 }];
}));

function sourcesByClip(clips) {
  return Object.fromEntries(Object.entries(clips).map(([id, key]) => {
    const source = assets.get(key);
    if (!source) throw new Error('新三国配音缺少素材：' + id);
    return [id, source];
  }));
}

const clips = sourcesByClip(bank.clips);
const cardClips = sourcesByClip(bank.cardClips);
const battleClips = sourcesByClip(bank.battleClips ?? {});
const quickIds = [1, 34, 25, 26, 28, 27, 19, 23, ...Array.from({ length: 36 }, (_, i) => i + 1)];
const quick = quickIds.flatMap(id => [clips['boy' + id], clips['girl' + id]]).filter(Boolean);
const cardIds = [1, 2, 3, 82, 13, 4, 5, 8, 83, 84, 85, 6, 7, 9, 10, 11, 12, 14, 15];
const cards = cardIds.flatMap(id => Object.entries(cardClips)
  .filter(([key]) => key.startsWith(id + '.')).map(([, asset]) => asset));
const preload = new Set(Object.values(battleClips));
for (let i = 0; i < Math.max(quick.length, cards.length); i++) {
  if (cards[i]) preload.add(cards[i]);
  if (quick[i]) preload.add(quick[i]);
}
for (const asset of [...Object.values(clips), ...Object.values(cardClips)]) preload.add(asset);

export const newThreeKingdomsVoice = {
  id: 'audio-schemes.standard-test',
  name: '新三国短语配音',
  clips,
  cardClips,
  battleClips,
  preload: [...preload],
};

export const newThreeKingdomsAssets = [...assets.values()];
