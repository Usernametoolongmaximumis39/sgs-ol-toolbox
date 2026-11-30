const mediaRoot = 'http://127.0.0.1:17321/audio/audio-schemes/';

function musicAsset(key, version, sha256) {
  return { url: mediaRoot + version + '/' + key + '.mp3', sha256 };
}

function musicTrack(key, name, version, sha256) {
  return {
    id: 'audio-schemes.' + key,
    name,
    src: musicAsset(key, version, sha256),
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

// The local market also serves the assets referenced by installed rollback packages.
export function previousMusicAssets() {
  return [
    musicAsset('genshin-dawn-winery', '1.0.0',
      'fac2d7e05f7c5be043d9f0cd1bfda418845547968f8803350d7414db78a89763'),
    musicAsset('genshin-liyue', '1.0.0',
      '5a526f54c20418cdc542fd6b7ed2d6b9d22ffaf925846328dfe8ed5970c96030'),
    musicAsset('genshin-rapid-as-wildfires', '1.0.0',
      '061fc33a2fcf6f70ef915ee3645ca34c96576b4e5583ee8deee892910f94adda'),
  ];
}
