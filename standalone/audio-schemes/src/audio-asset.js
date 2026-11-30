// Use the immutable commit that contains the MP3 files, not a mutable branch tip.
const mediaRoot = 'https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/';

export function audioAsset(version, key, sha256) {
  return { url: mediaRoot + version + '/' + key + '.mp3', sha256 };
}
