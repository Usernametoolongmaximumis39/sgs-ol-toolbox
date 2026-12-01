import { localImageTransaction, withLocalImage } from './local-images.js';
import { ResourceScope } from './resources.js';
import { backgroundVideoMaxBytes, backgroundVideoMaxEdge, backgroundVideoMaxPixels, backgroundVideoType } from '../shared/background-files.js';

const MAX_TEXTURE_EDGE = 4096;

export function backgroundThumbnail(win, image) {
  const naturalWidth = image.naturalWidth ?? image.width, naturalHeight = image.naturalHeight ?? image.height;
  if (!(naturalWidth > 0 && naturalHeight > 0)) return '';
  const canvas = win.document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 162;
  const scale = Math.max(canvas.width / naturalWidth, canvas.height / naturalHeight);
  const width = naturalWidth * scale, height = naturalHeight * scale;
  canvas.getContext('2d').drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  return canvas.toDataURL('image/webp', .82);
}

export function backgroundImageBlob(win, image) {
  return image instanceof win.Blob ? image : new win.Blob([image.bytes], { type: image.type });
}

export async function storedBackgroundThumbnail(win, asset) {
  const url = win.URL.createObjectURL(backgroundImageBlob(win, asset));
  try {
    const image = new win.Image();
    image.src = url;
    await image.decode();
    return backgroundThumbnail(win, image);
  } finally { win.URL.revokeObjectURL(url); }
}

export function readLocalBackground(win, file, landscape = false) {
  return withLocalImage(win, file, async (image, original) => {
    const { naturalWidth: width, naturalHeight: height } = image;
    if (landscape && width <= height) throw new Error('只有横版皮肤可以设为牌局背景');
    const preview = backgroundThumbnail(win, image);
    const scale = MAX_TEXTURE_EDGE / Math.max(width, height);
    if (scale >= 1) return { ...original, preview };
    const canvas = win.document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const resized = await new Promise((resolve, reject) => canvas.toBlob(
      resized => resized ? resolve(resized) : reject(new Error('无法缩小这张图片')),
      original.type === 'image/jpeg' ? 'image/jpeg' : 'image/png',
    ));
    return { bytes: await resized.arrayBuffer(), type: resized.type, preview };
  });
}

export async function readLocalBackgroundFile(win, file, signal) {
  const type = backgroundVideoType(file);
  if (!type) return readLocalBackground(win, file);
  if (!file.size || file.size > backgroundVideoMaxBytes) throw new Error('请选择不超过 100 MB 的视频文件');
  if (!win.document || !win.URL?.createObjectURL || typeof file.arrayBuffer !== 'function') throw new Error('当前环境无法读取本地视频');
  const scope = new ResourceScope();
  const video = win.document.createElement('video');
  const url = win.URL.createObjectURL(file.type === type ? file : new win.Blob([file], { type }));
  scope.add(() => win.URL.revokeObjectURL(url));
  scope.add(() => { video.removeAttribute('src'); video.load(); });
  video.preload = 'auto';
  video.muted = video.playsInline = true;
  const abortReason = () => signal.reason ?? new DOMException('Video import aborted', 'AbortError');
  try {
    await new Promise((resolve, reject) => {
      if (signal.aborted) { reject(abortReason()); return; }
      scope.listen(signal, 'abort', () => reject(abortReason()));
      scope.listen(video, 'error', () => reject(new Error('无法打开视频，文件可能损坏或当前客户端不支持其编码')));
      scope.listen(video, 'loadedmetadata', () => {
        const { videoWidth: width, videoHeight: height } = video;
        if (!(width > 0 && height > 0)) reject(new Error('文件中没有可播放的视频画面'));
        else if (Math.max(width, height) > backgroundVideoMaxEdge || width * height > backgroundVideoMaxPixels) {
          reject(new Error('视频分辨率过大，最长边须不超过 4096 像素，总像素须不超过 4096 × 2160'));
        }
      });
      scope.listen(video, 'loadeddata', resolve);
      scope.timeout(() => reject(new Error('读取视频首帧超时')), 20000);
      video.src = url;
      video.load();
    });
    // The microclient's Chromium 85 exposes aborted but not throwIfAborted().
    if (signal.aborted) throw abortReason();
    const { videoWidth: width, videoHeight: height } = video;
    const canvas = win.document.createElement('canvas');
    const scale = Math.min(1, 1920 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    const preview = backgroundThumbnail(win, canvas);
    const poster = await new Promise((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new Error('无法生成视频封面')), 'image/jpeg', .92,
    ));
    if (signal.aborted) throw abortReason();
    const [bytes, videoBytes] = await Promise.all([poster.arrayBuffer(), file.arrayBuffer()]);
    if (signal.aborted) throw abortReason();
    return { bytes, type: poster.type, preview, video: { bytes: videoBytes, type, width, height } };
  } finally { scope.dispose(); }
}

export function localBackgroundImage(win, mode, operation) {
  return localImageTransaction(win, 'sgs-toolbox-backgrounds', mode, operation);
}
