import githubRoutes from '../shared/github-routes.cjs';
const STANDALONE_AUDIO_ROOT = new URL('../9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/', githubRoutes.policy.root).href;
const AUDIO_PATH = /^audio\/audio-schemes\/\d+\.\d+\.\d+\/[a-z0-9-]+\.mp3$/;

export function officialAudioPath(url) {
  if (typeof url !== 'string' || !url.startsWith(STANDALONE_AUDIO_ROOT)) return null;
  const path = url.slice(STANDALONE_AUDIO_ROOT.length);
  return AUDIO_PATH.test(path) ? path : null;
}
