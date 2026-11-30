import { audioAsset } from './audio-asset.js';

function musicTrack(key, name, version, sha256) {
  return {
    id: 'audio-schemes.' + key,
    name,
    src: audioAsset(version, key, sha256),
  };
}

export const musicTracks = [
  musicTrack('guan-yu', '关羽之歌（新三国）', '1.0.0',
    '5ac8329bf5f38375d382e41cdffaec8b444bb8e4d9600db9a256ddf947fc4159'),
  musicTrack('genshin-dawn-winery', '晨曦酒庄（原神）', '1.0.1',
    'f13a2ef1f4b19bac8a4e90f0f47d9139dc47c68638d9a4d1a1185728cba90d94'),
  musicTrack('genshin-liyue', '璃月（原神）', '1.0.1',
    'eee87621a1cf6cf28e058e89dbd23908256073240a7c6d67f4549719f77ff70a'),
  musicTrack('genshin-rapid-as-wildfires', '疾如猛火（原神）', '1.0.1',
    '39cd5d4f28fe8f26d47374456c15e733f0b82d1b8640eb728d947b31d6c08c39'),
];
