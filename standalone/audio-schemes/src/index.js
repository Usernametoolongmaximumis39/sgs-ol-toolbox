import { musicTracks } from './music-tracks.js';
import { newThreeKingdomsVoice } from './new-three-kingdoms.js';

export const manifest = {
  id: 'audio-schemes',
  name: '音乐与配音',
  version: '0.1.9',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.337',
  description: '在游戏声音设置中增加牌局音乐和《新三国》快捷短语、卡牌及牌局事件配音。',
  releaseNotes: '启用自定义音乐或配音时，插件会从 GitHub 加载音频，不再需要本机素材服务。下载期间或下载失败时仍使用游戏原声。',
  icon: { paths: ['M9 18V5l12-2v13M9 9l12-2', 'M9 18c0 1.1-1.3 2-3 2s-3-.9-3-2 1.3-2 3-2 3 .9 3 2ZM21 16c0 1.1-1.3 2-3 2s-3-.9-3-2 1.3-2 3-2 3 .9 3 2Z'] },
  categories: [],
  priority: 32768,
};

export function activate(ctx) {
  for (const track of musicTracks) ctx.audio.registerMusic(track);
  ctx.audio.registerQuickVoice(newThreeKingdomsVoice);
}

export default { manifest, activate };
