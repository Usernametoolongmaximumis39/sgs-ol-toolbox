import { DOWNLOAD_UPDATE_URL } from './distribution.js';

// The already-published 0.1.9 package is immutable. Keep its pinned primary
// source and map only those official MP3 URLs to the versioned mirror path.
const STANDALONE_AUDIO_ROOT = 'https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/';
const AUDIO_PATH = /^audio\/audio-schemes\/\d+\.\d+\.\d+\/[a-z0-9-]+\.mp3$/;

export function officialAudioPath(url) {
  if (typeof url !== 'string' || !url.startsWith(STANDALONE_AUDIO_ROOT)) return null;
  const path = url.slice(STANDALONE_AUDIO_ROOT.length);
  return AUDIO_PATH.test(path) ? path : null;
}

export function withOfficialAudioMirror(source) {
  if (source.fallbackUrls.length) return source;
  const path = officialAudioPath(source.url);
  return path ? Object.freeze({ ...source, fallbackUrls: Object.freeze([DOWNLOAD_UPDATE_URL + '/' + path]) }) : source;
}
