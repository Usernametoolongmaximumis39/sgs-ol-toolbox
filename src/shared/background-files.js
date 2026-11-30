const videoExtensions = {
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
};
const videoTypes = new Set([...Object.values(videoExtensions), 'video/x-m4v']);

export const backgroundVideoMaxBytes = 100 * 1024 * 1024;
export const backgroundVideoMaxEdge = 4096;
export const backgroundVideoMaxPixels = 4096 * 2160;
export const backgroundFileAccept = [
  '.png', '.jpg', '.jpeg', '.webp', '.bmp', 'image/png', 'image/jpeg', 'image/webp', 'image/bmp',
  ...Object.keys(videoExtensions).map(extension => '.' + extension), ...videoTypes,
].join(',');
export const backgroundFileHint = '图片支持 PNG、JPG、WebP、BMP，最大 20 MB。视频支持 MP4、WebM、M4V、MOV，最大 100 MB，最长边 4096 像素，总像素不超过 4096 × 2160，须能在当前客户端播放。';

export function backgroundVideoType(file) {
  const extension = /\.([a-z0-9]+)$/i.exec(file?.name)?.[1].toLowerCase();
  if (Object.hasOwn(videoExtensions, extension)) return videoExtensions[extension];
  const type = file?.type?.toLowerCase();
  if (videoTypes.has(type)) return type === 'video/x-m4v' ? 'video/mp4' : type;
  if (type?.startsWith('video/')) throw new Error('请选择 MP4、WebM、M4V 或 MOV 视频');
  return '';
}
