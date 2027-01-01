import { mobileSkeletonLimit, readMobileSpine36 } from './mobile-spine36.js';
import { prepareMobileAtlasRegions } from './mobile-atlas-regions.js';
import { compositeCrops, createSeatBacking, insetTopStrip, mobileSeatLoss } from './mobile-seat-coverage.js';
import { seatPortraitPanel } from './yjcm.js';
import { attachmentFrame, checkedFrame, rotatedFrame } from './spine-layout.js';
import { spineIdleRate } from './seat-idle-rate.js';
import { measureMobileSeatFace, mobileActionFace, mobileSeatCandidates } from './mobile-seat-framing.js';
import { mobileEffectOffset } from './mobile-effect-framing.js';
import { coveredActionBackdrop } from './mobile-exit-framing.js';
import { guardMobileLayerComposite } from './mobile-layer-composite.js';
import { createMobileSeatEdge } from './mobile-seat-edge.js';
import { prepareWallpaperEdges } from './mobile-wallpaper-edges.js';
import { resizeAtlasPage, seatAtlasScales } from './motion-atlas.js';
import { planSeatAtlas, seatAtlasCanvas } from './mobile-seat-atlas.js';
import { foregroundSearchGuide, locateMobileHead } from './mobile-motion-reference.js';
import { createMobileOverhang, mobileOverflowRatio } from './mobile-overhang.js';
import { read } from '../../shared/safe-read.js';

const backgroundClips = ['beijing', 'background', 'play', 'daiji'];
const idleClips = ['daiji', 'idle', 'standby', 'play'];
const imageLimit = 8 * 1024 * 1024;
const atlasLimit = 256 * 1024;
const archiveForms = new WeakMap();
// Reference portrait height when adapting the mobile composition to an OL seat.
const seatDesignHeight = 410;
const mobileWideWidth = 1534, mobileWideHeight = 750;
const minimumSeatCoverage = .84;
const maxEffectTime = 20000;
const mobileSoundName = /^effect_dynamicSkin_[1-9]\d{0,11}(?:#\d{1,3})?(?:_[A-Za-z0-9-]{1,30})?$/i;
const defaultAttackMargins = [300, 400, 650, 650];
const isPowerOfTwo = size => (size & (size - 1)) === 0;

async function imageFromBytes(win, bytes) {
  const url = win.URL.createObjectURL(new win.Blob([bytes], { type: 'image/png' }));
  try {
    const image = new win.Image();
    image.src = url;
    await image.decode();
    if (!(image.naturalWidth > 0 && image.naturalHeight > 0) ||
        Math.max(image.naturalWidth, image.naturalHeight) > 4096) throw new Error('移动版动画图集尺寸无效');
    return image;
  } finally {
    win.URL.revokeObjectURL(url);
  }
}

function paintedFrame(laya, actor, frame, rotation, minimumCoverage) {
  const root = new laya.Sprite();
  // Laya may cull attachments outside the host stage even on an off-stage
  // canvas. Keep the measurement inside the smallest preview stage.
  const scale = Math.min(1, 320 / frame.width, 216 / frame.height);
  let sample;
  try {
    root.addChild(actor);
    actor.scale(scale, scale);
    actor.pos(-frame.x * scale, -frame.y * scale);
    actor.rotation = rotation;
    const width = Math.ceil(frame.width * scale), height = Math.ceil(frame.height * scale);
    sample = root.drawToCanvas(width, height, 0, 0);
    const context = sample.source.getContext('2d', { willReadFrequently: true });
    const pixels = context.getImageData(0, 0, width, height);
    // Unlike the static PNG, a rotated scene can have a large transparent
    // margin on all sides of its opaque painted backdrop.
    const bounds = seatPortraitPanel(pixels, minimumCoverage);
    if (bounds) return checkedFrame(frame.x + bounds.x / scale, frame.y + bounds.y / scale, bounds.width / scale, bounds.height / scale);
  } catch {
    // Fall back to the rig or painted region if the browser cannot read pixels.
  } finally {
    actor.removeSelf();
    actor.scale(1, 1);
    actor.pos(0, 0);
    actor.rotation = 0;
    sample?.destroy();
    root.destroy(true);
  }
}

function measureBackdrop(laya, spine, actor, rotation, minimumCoverage) {
  const skeleton = actor.skeleton;
  const position = new spine.Vector2(), size = new spine.Vector2();
  skeleton.getBounds(position, size);
  const rig = checkedFrame(position.x, -position.y - size.y, size.x, size.y);
  const rotatedRig = rig && rotatedFrame(rig, rotation);
  const artwork = rotatedRig && paintedFrame(laya, actor, rotatedRig, rotation, minimumCoverage);
  if (artwork) return artwork;
  let plate, area = 0;
  // Particle and glow attachments may extend far outside the painted backdrop.
  // The backdrop itself can be a deformed mesh or a rectangular image.
  for (const slot of skeleton.drawOrder) {
    const frame = attachmentFrame(spine, slot);
    if (frame && frame.width * frame.height > area) {
      plate = frame;
      area = plate.width * plate.height;
    }
  }
  if (!plate) return rotatedRig;
  const rotatedPlate = rotatedFrame(plate, rotation);
  return rotation ? paintedFrame(laya, actor, rotatedPlate, rotation, minimumCoverage) ?? rotatedPlate : rotatedPlate;
}

function readSeatPixels(actor, width, height, area) {
  const visible = actor.visible;
  let sample;
  try {
    actor.visible = true;
    sample = actor.drawToCanvas(width, height, 0, 0);
    const [x, y, w, h] = area ?? [0, 0, width, height];
    return sample.source.getContext('2d', { willReadFrequently: true }).getImageData(x, y, w, h);
  } catch {
    // Some clients cannot read back the Spine canvas.
  } finally {
    actor.visible = visible;
    sample?.destroy();
  }
}

function opaqueFraction(pixels) {
  if (!pixels) return;
  let covered = 0;
  for (let i = 3; i < pixels.data.length; i += 4) if (pixels.data[i] >= 128) covered++;
  return covered / (pixels.width * pixels.height);
}

const coveragePhases = [0, .2, .4, .6, .8];

function createIdleSample(laya, spine, layers, rotation) {
  if (!laya.GraphicsSpine || !laya.SpineSkeletonRenderer) return;
  // A new seat size can be requested in the middle of a skill. Always
  // sample the idle pose, independent of the actor's current track.
  const animations = layers.map(layer => layer.template.skeletonData.findAnimation(layer.idle));
  if (animations.some(animation => !animation)) return;
  const root = new laya.Sprite();
  const tracks = [];
  try {
    for (const [i, layer] of layers.entries()) {
      const sprite = root.addChild(new laya.Sprite());
      sprite.graphics = new laya.GraphicsSpine();
      sprite.rotation = rotation;
      tracks.push({ sprite, renderer: guardMobileLayerComposite(new laya.SpineSkeletonRenderer(false)), textures: layer.textures,
        skeleton: new spine.Skeleton(layer.actor.skeleton.data), animation: animations[i] });
    }
  } catch (error) {
    root.destroy(true);
    throw error;
  }
  return {
    read(phase, x, y, scale, width, height, clock) {
      try {
        for (const { skeleton, animation, sprite, renderer, textures } of tracks) {
          skeleton.setToSetupPose();
          const time = phase * (clock ?? animation.duration);
          animation.apply(skeleton, -1, time, clock !== undefined && animation.duration > 0, null, 1,
            spine.MixBlend.setup, spine.MixDirection.mixIn);
          skeleton.updateWorldTransform();
          sprite.graphics.clear();
          renderer.draw(skeleton, -1, -1, sprite, textures);
          sprite.pos(x, y);
          sprite.scale(scale, scale);
        }
        // The root keeps the sample camera's translation in the render.
        return readSeatPixels(root, width, height);
      } catch {
        // A client can expose the renderer but lack off-stage drawing support.
      }
    },
    dispose() { root.destroy(true); },
  };
}

function coverageMask(read, candidates, width, height) {
  const rectangles = candidates.map(({ x, y, scale }) => {
    const w = width / scale, h = height / scale;
    return { left: x - w / 2, top: y - h / 2, right: x + w / 2, bottom: y + h / 2 };
  });
  const left = Math.min(...rectangles.map(box => box.left));
  const top = Math.min(...rectangles.map(box => box.top));
  const w = Math.max(...rectangles.map(box => box.right)) - left;
  const h = Math.max(...rectangles.map(box => box.bottom)) - top;
  const scale = Math.min(1, 288 / w, 216 / h);
  const columns = Math.ceil(w * scale), rows = Math.ceil(h * scale);
  const uncovered = new Uint8Array(columns * rows);
  for (const phase of [0, .35, .7]) {
    const pixels = read(phase, -left * scale, -top * scale, scale, columns, rows);
    if (!pixels) return;
    for (let i = 0; i < uncovered.length; i++) uncovered[i] |= Number(pixels.data[i * 4 + 3] < 240);
  }
  const stride = columns + 1;
  const holes = new Uint32Array(stride * (rows + 1));
  for (let y = 0; y < rows; y++) {
    let row = 0;
    for (let x = 0; x < columns; x++) {
      row += uncovered[y * columns + x];
      holes[(y + 1) * stride + x + 1] = holes[y * stride + x + 1] + row;
    }
  }
  return rectangles.map(rect => {
    const x1 = Math.max(0, Math.ceil((rect.left - left) * scale));
    const y1 = Math.max(0, Math.ceil((rect.top - top) * scale));
    const x2 = Math.min(columns, Math.floor((rect.right - left) * scale));
    const y2 = Math.min(rows, Math.floor((rect.bottom - top) * scale));
    if (x2 - x1 <= 2 || y2 - y1 <= 2) return { area: 1, edge: 1 };
    const count = (x1, y1, x2, y2) => holes[y2 * stride + x2] - holes[y2 * stride + x1] -
      holes[y1 * stride + x2] + holes[y1 * stride + x1];
    const cut = count(x1, y1, x2, y2);
    return {
      area: cut / ((x2 - x1) * (y2 - y1)),
      edge: (cut - count(x1 + 1, y1 + 1, x2 - 1, y2 - 1)) / (2 * (x2 - x1 + y2 - y1) - 4),
    };
  });
}

function filledViewport(pixels, camera) {
  if (!pixels) return false;
  const { data, width, height } = pixels;
  const limit = width * height * .004;
  let holes = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128 && ++holes > limit) return false;
  let openEdge = 0;
  const transparent = (x, y) => Number(data[(y * width + x) * 4 + 3] < 250);
  for (let x = 1; x < width - 1; x++) {
    openEdge += transparent(x, 1) + transparent(x, height - 2);
    if (openEdge > 1) return false;
  }
  for (let y = 2; y < height - 2; y++) {
    openEdge += transparent(1, y) + transparent(width - 2, y);
    if (openEdge > 1) return false;
  }
  if (holes) camera.cover = true;
  return true;
}

function backdropCoverage(frame, placement, width, height) {
  const { x, y, scale } = placement;
  const halfWidth = width / (2 * scale), halfHeight = height / (2 * scale);
  const overlapX = Math.min(x + halfWidth, frame.x + frame.width) - Math.max(x - halfWidth, frame.x);
  const overlapY = Math.min(y + halfHeight, frame.y + frame.height) - Math.max(y - halfHeight, frame.y);
  return Math.max(0, overlapX) * Math.max(0, overlapY) * scale * scale / (width * height);
}

async function loadLayer(win, laya, archive, stem, backdrop, signal, rotation, reference, backgroundQuality, share, allowPack = true) {
  const [skeletonBytes, atlasBytes] = await Promise.all([
    archive.read(stem + '.skel', { limit: mobileSkeletonLimit(backdrop) }),
    archive.read(stem + '.atlas', { limit: atlasLimit }),
  ]);
  if (signal.aborted) return;
  const atlas = new win.spine.TextureAtlas(new TextDecoder('utf-8', { fatal: true }).decode(atlasBytes));
  // Keep the two layers within 32 pages. Reserve more pages for the character
  // and cap raw texels as well as page size before allocating textures.
  if (!atlas.pages.length || atlas.pages.length > (backdrop ? 8 : 24) ||
      new Set(atlas.pages.map(page => page.name)).size !== atlas.pages.length ||
      atlas.pages.reduce((n, page) => n + page.width * page.height, 0) > 96 * 1024 * 1024 ||
      atlas.pages.some(page => !/^[\w#-]+\.png$/i.test(page.name) ||
      !(page.width > 0 && page.height > 0 && page.width <= 4096 && page.height <= 4096))) {
    throw new Error('移动版动画图集路径无效');
  }
  const data = readMobileSpine36(skeletonBytes, backdrop);
  const clips = backdrop ? backgroundClips : idleClips;
  const names = Object.keys(data.animations);
  const clip = clips.map(clip => names.find(name => name.toLowerCase() === clip)).find(Boolean);
  if (!clip) throw new Error(backdrop ? '移动版动态皮肤没有背景循环' : '移动版动态皮肤没有待机循环');
  const directory = stem.slice(0, stem.lastIndexOf('/') + 1);
  const template = new laya.SpineTemplet(laya.SpineVersion.v4_0), bitmaps = [], textures = [];
  let actor, packFailed = false;
  function dispose() {
    if (actor && !actor.destroyed) {
      actor.paused();
      actor.destroy(true);
    }
    template.destroy();
    for (const texture of textures) if (!texture.destroyed) texture.destroy();
    for (const bitmap of bitmaps) if (!bitmap.destroyed) bitmap.destroy();
  }
  try {
    // Mesh UVs need the original page dimensions during parsing. Bind the
    // GPU textures after identifying the idle subject and its atlas page.
    for (const page of atlas.pages) page.setTexture({ getImage: () => page, setFilters() {}, setWraps() {} });
    template.skeletonData = new win.spine.SkeletonJson(new win.spine.AtlasAttachmentLoader(atlas)).readSkeletonData(data);
    prepareMobileAtlasRegions(win.spine, template.skeletonData);
    const animation = template.skeletonData.findAnimation(clip);
    const duration = animation?.duration;
    if (!(Number.isFinite(duration) && (duration > 0 || (backdrop && duration === 0)))) throw new Error('移动版动画循环无效');
    const face = !backdrop && measureMobileSeatFace(win.spine, template.skeletonData, animation, rotation, reference);
    const guide = !backdrop && !backgroundQuality && !face && !reference &&
      foregroundSearchGuide(win.spine, template.skeletonData, animation, rotation);
    const inferred = guide?.detail && measureMobileSeatFace(win.spine, template.skeletonData, animation, rotation, guide.detail);
    const subject = face || inferred;
    let scales = seatAtlasScales(atlas.pages, !backgroundQuality && (subject?.anchorPage ?? subject?.page));
    let spare = 0;
    if (share) {
      if (backdrop) {
        const budget = 8 * 1024 ** 2;
        const raw = atlas.pages.reduce((n, p) => n + p.width * p.height, 0);
        // On backgrounds already reduced to fit the cap, allow at most
        // 1/16 of that allocation to move to small foreground details.
        // Never downsample an original-size page for this optimization.
        const free = Math.max(budget - raw, raw > budget ? budget / 16 : 0);
        share.report(free);
        if (raw > budget) {
          const used = await share.selected;
          if (used) scales = atlas.pages.map(() => Math.sqrt((budget - used) / raw));
        }
      } else if (subject?.page && Math.min(...scales) < .6) spare = Math.min(2 * 1024 ** 2, await share.available);
    }
    const detail = allowPack && !backgroundQuality && !backdrop &&
      read(() => planSeatAtlas(win.spine, template.skeletonData, animation, rotation, subject, atlas.pages, scales, spare));
    const packed = detail && read(() => {
      const gl = laya.LayaGL?.instance;
      const limit = gl?.getParameter?.(gl.MAX_TEXTURE_SIZE);
      if (limit && limit < Math.max(detail.width, detail.height)) return;
      return seatAtlasCanvas(win.document, detail);
    });
    if (!backdrop && share) share.reserve(packed && detail.extra ? detail.width * detail.height : 0);
    for (const [index, page] of atlas.pages.entries()) {
      const bytes = await archive.read(directory + page.name, { limit: imageLimit });
      if (signal.aborted) { dispose(); return; }
      const image = await imageFromBytes(win, bytes);
      if (signal.aborted) { dispose(); return; }
      if (image.naturalWidth !== page.width || image.naturalHeight !== page.height) throw new Error('移动版动画图集图片尺寸与索引不符');
      const scale = backgroundQuality === 'high' ? 1 : scales[index];
      if (packed) {
        packFailed = true;
        packed.add(page, image);
        packFailed = false;
        if (!detail.extra) continue;
      }
      const source = resizeAtlasPage(win.document, image, scale);
      if (subject?.page === page.name && !(packed && detail.items.some(i => i.part.landmark))) subject.texelWidth *= scale;
      // Older Laya allocates mip levels before loadImageSource can disable them
      // for NPOT pages, which makes Chromium 85 reject the texture on D3D11.
      const mipmap = Boolean(backgroundQuality) && isPowerOfTwo(source.width) && isPowerOfTwo(source.height);
      if (backdrop && mipmap && source === image) {
        read(() => prepareWallpaperEdges(win.spine, template.skeletonData, page, image, atlas, win.document));
      }
      const bitmap = new laya.Texture2D(source.width, source.height, undefined, mipmap);
      bitmaps.push(bitmap);
      bitmap.loadImageSource(source, true);
      const texture = new laya.SpineGLTexture(bitmap);
      // Spine computes mesh UVs from the original atlas page size and offsets.
      // A smaller GPU upload still covers the same normalized texture space.
      if (source !== image) {
        const atlasSize = { width: page.width, height: page.height };
        texture.getImage = () => atlasSize;
      }
      textures.push(texture);
      page.setTexture(texture);
      template._textureDic[page.name] = texture;
    }
    if (packed) {
      packFailed = true;
      const source = packed.canvas;
      const bitmap = new laya.Texture2D(source.width, source.height, undefined, false);
      bitmaps.push(bitmap);
      bitmap.loadImageSource(source, true);
      const texture = new laya.SpineGLTexture(bitmap);
      textures.push(texture);
      template._textureDic[packed.bind(texture)] = texture;
    }
    actor = template.buildArmature();
    guardMobileLayerComposite(actor.skeletonRenderer);
    actor.forceUpdate = true;
    // Laya runs an update inside play(). Construction time would advance
    // moving attachments before the bounds/painted-frame measurement.
    // Pin only this actor's first synchronous tick, never the live loop.
    const clock = actor.timeKeeper;
    const limit = clock && Object.getOwnPropertyDescriptor(clock, 'maxDelta');
    const pin = limit?.writable && Number.isFinite(limit.value) && limit.value > 0;
    if (pin) clock.maxDelta = 0;
    try {
      actor.play(clip, duration > 0, true, 0, 0, true, false);
    } finally {
      if (pin) clock.maxDelta = limit.value;
    }
    // Building one layer can finish well before the other layer's atlas.
    actor.paused();
    packFailed = false;
    const measureSeatBackdrop = backdrop && !backgroundQuality;
    const frame = measureSeatBackdrop ? measureBackdrop(laya, win.spine, actor, rotation, .6) : undefined;
    if (measureSeatBackdrop && !frame) throw new Error('移动版动画画幅不可用');
    return { actor, template, duration, frame, face, guide, inferred, idle: clip, bitmaps,
      data: backgroundQuality ? undefined : data, textures: template._textureDic, dispose };
  } catch (error) {
    dispose();
    // A small GPU or a failed canvas allocation must not cost a working
    // portrait. Retry only the atlas operation, never invalid archive data.
    if (packFailed && !signal.aborted) return loadLayer(win, laya, archive, stem, backdrop, signal, rotation, reference, backgroundQuality, undefined, false);
    throw error;
  }
}

// Some archives supply independent one-shot portraits without a seat rig.
// Reuse the bounded decoder; these layers may only be requested for preview.
export async function loadMobilePreviewLayer(win, archive, stem, signal) {
  const laya = win.Laya ?? win.laya;
  if (signal.aborted || !laya?.SpineTemplet || !laya.SpineVersion?.v4_0 || !laya.SpineGLTexture ||
      !win.spine?.SkeletonJson || !win.spine.RegionAttachment || win.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const layer = await loadLayer(win, laya, archive, stem, false, signal, 0);
  if (!layer) return;
  if (signal.aborted || layer.idle.toLowerCase() !== 'play' || Object.keys(layer.data.animations).length !== 1) {
    layer.dispose();
    return;
  }
  return layer;
}

function archiveLayer(archive, name, form) {
  const matches = archive.names.filter(path => path.split('/').at(-1).toLowerCase() === name + form + '.skel');
  if (matches.length !== 1) return;
  const stem = matches[0].slice(0, -5);
  if (archive.names.includes(stem + '.atlas')) return stem;
}

function effectLayers(archive, form) {
  if (form && (typeof form !== 'string' || !/^#\d+$/.test(form))) throw new Error('移动版动画形态编号无效');
  let forms = archiveForms.get(archive);
  if (!forms) archiveForms.set(archive, forms = new Map());
  if (!forms.has(form)) {
    const character = archiveLayer(archive, 'xingxiang', form), background = archiveLayer(archive, 'beijing', form);
    forms.set(form, character && background ? { character, background } : null);
  }
  return forms.get(form);
}

function hasTimedFrames(timeline) {
  if (!timeline || typeof timeline !== 'object') return false;
  if (timeline.time > 0) return true;
  return Object.values(timeline).some(hasTimedFrames);
}

export function isMobileAttack(plan) {
  return /^mobile:attack(?:_[1-3])?$/.test(plan?.key);
}

function mobileEffectSpec(character, background) {
  const names = data => new Map(Object.keys(data.animations).map(name => [name.toLowerCase(), name]));
  const characterNames = names(character), backgroundNames = names(background);
  function timedClips(candidates) {
    return candidates.map(name => characterNames.get(name)).filter(name => name && hasTimedFrames(character.animations[name]));
  }
  function plan(key, name, clip, pairedNames, id) {
    if (!clip) return;
    const paired = backgroundNames.get(clip.toLowerCase()) ?? pairedNames.map(n => backgroundNames.get(n)).find(Boolean);
    const sounds = new Map();
    for (const [data, animation] of [[character, clip], [background, paired]]) {
      for (const event of data.animations[animation]?.events ?? []) {
        if (event.name.toLowerCase() !== 'playaudio' || !(event.time >= 0) || event.time > maxEffectTime / 1000) continue;
        const file = event.string ?? data.events[event.name]?.string;
        if (mobileSoundName.test(file) && !sounds.has(file) && sounds.size < 4) sounds.set(file, event.time);
      }
    }
    return { key: 'mobile:' + key, id, name, character: clip, background: paired,
      bindable: key === 'special', sounds: [...sounds].map(([file, time]) => ({ path: 'audio/effect/' + file + '.mp3', time })) };
  }
  const enter = plan('enter', '入场', timedClips(['chuchang'])[0], []);
  const attacks = timedClips(['gongji', 'gongji_1', 'gongji_2', 'gongji_3']);
  const specials = ['teshu', 'tesu', 'tushu'];
  // A variant spelling is meaningful only when the paired rig identifies
  // this action as TeShu. Do not promote unrelated clips into skill bindings.
  const special = timedClips(backgroundNames.has('teshu') ? specials : ['teshu'])[0];
  const actions = [plan('attack', '攻击', attacks[0], ['gongji'], 1),
    plan('special', '特殊演出', special, specials)].filter(Boolean);
  // Only the preferred attack gets the Slash ID. Other numbered clips are
  // previewable but cannot override an automatic trigger or a saved skill.
  for (const clip of attacks.slice(1)) {
    const suffix = clip.slice(-1);
    actions.push(plan('attack_' + suffix, '攻击 ' + suffix, clip, ['gongji']));
  }
  return { enter, actions };
}

export async function readMobileMotionEffects(archive, form = '') {
  const formLayers = effectLayers(archive, form);
  if (!formLayers) return { actions: [] };
  const { character, background } = formLayers;
  const layers = await Promise.all([character, background].map(async (stem, i) =>
    readMobileSpine36(await archive.read(stem + '.skel', { limit: mobileSkeletonLimit(i === 1) }), i === 1)));
  return mobileEffectSpec(...layers);
}

function mountAttack(laya, viewport, character, layout) {
  const { host, x, y, width, height, origin } = viewport;
  if (host.destroyed || !checkedFrame(x, y, width, height) || ![origin.x, origin.y].every(Number.isFinite)) return;
  const scale = Math.min(width / mobileWideWidth, height / mobileWideHeight);
  const margins = layout?.attackMargins;
  const [top, bottom, left, right] = Array.isArray(margins) && margins.length === 4 &&
    margins.every(value => Number.isFinite(value) && value >= 0) ? margins : defaultAttackMargins;
  const clamp = (value, span, before, after) => {
    const unit = Math.min(scale, span / Math.max(1, before + after));
    return Math.max(before * unit, Math.min(value, span - after * unit));
  };
  const homeX = origin.x - x, homeY = origin.y - y;
  const layer = new laya.Sprite();
  let actor;
  try {
    layer.name = 'sgs-mobile-attack';
    layer.mouseEnabled = false;
    layer.zOrder = 100;
    layer.pos(x, y);
    layer.scrollRect = new laya.Rectangle(0, 0, width, height);
    // The attack rig shares the seat's decoded atlas and has its own pose.
    actor = layer.addChild(character.template.buildArmature());
    guardMobileLayerComposite(actor.skeletonRenderer);
    actor.name = 'sgs-mobile-attack-actor';
    actor.mouseEnabled = false;
    actor.forceUpdate = true;
    const attackScale = scale * (layout?.scale ?? .65);
    actor.scale(attackScale, attackScale);
    actor.pos(clamp(homeX, width, left, right), clamp(homeY, height, top, bottom));
    host.addChild(layer);
  } catch {
    layer.destroy(true);
    return;
  }
  const source = character.actor, visible = source.visible;
  source.visible = false;
  function reveal() {
    if (!layer.destroyed) layer.visible = false;
    if (!source.destroyed) source.visible = visible;
  }
  const cue = ({ name }) => {
    if (name === 'ZheZhao') reveal();
    if (name === 'GuiWei' && layer.visible) laya.Tween?.to?.(actor, { x: homeX, y: homeY }, 250);
  };
  actor.on(laya.Event.LABEL, layer, cue);
  return { actor, dispose() {
    reveal();
    laya.Tween?.clearAll?.(actor);
    if (!layer.destroyed) layer.destroy(true);
  } };
}

export async function createMobileMotion(win, archive, signal, form = '', layout, backgroundQuality, headReference,
  { shareAtlasBudget = false } = {}) {
  const laya = win.Laya ?? win.laya, spine = win.spine;
  if (signal.aborted || !laya?.SpineTemplet || !laya.SpineVersion?.v4_0 || !laya.SpineGLTexture ||
      !spine?.SkeletonJson || !spine.RegionAttachment || win.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const formLayers = effectLayers(archive, form);
  if (!formLayers) return;
  const { character, background } = formLayers;
  if (!(layout?.scale > 0) || ![layout.scale, layout.offsetX, layout.offsetY, layout.rotation].every(Number.isFinite)) layout = undefined;
  const rotation = layout?.rotation ?? 0;
  const reference = layout && { x: -layout.offsetX / layout.scale, y: layout.offsetY / layout.scale,
    scale: layout.scale * 172 / seatDesignHeight };
  const layers = [];
  const seatPlacements = new Map();
  let actor, effect, overhang, selectedParts, activeBacking, disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    signal.removeEventListener('abort', dispose);
    effect?.finish(false);
    overhang?.dispose();
    if (actor && !actor.destroyed && activeBacking) actor.graphics.clear();
    for (const placement of seatPlacements.values()) {
      placement?.backing?.dispose();
      placement?.action?.backing?.dispose();
    }
    seatPlacements.clear();
    for (const layer of layers.splice(0)) layer.dispose();
    actor?.destroy(true);
  }
  try {
    // Await both jobs so a successful sibling can still release its resources.
    // Standalone callers own two independent 8 Mi-texel allocations.
    // Only a caller budgeting the complete seat can transfer unused space.
    const share = shareAtlasBudget && !backgroundQuality && {};
    if (share) {
      share.available = new Promise(resolve => { share.report = resolve; });
      share.selected = new Promise(resolve => { share.reserve = resolve; });
    }
    const results = await Promise.allSettled([
      loadLayer(win, laya, archive, background, true, signal, rotation, reference, backgroundQuality, share)
        .finally(() => { if (share) share.report(0); }),
      loadLayer(win, laya, archive, character, false, signal, rotation, reference, backgroundQuality, share)
        .finally(() => { if (share) share.reserve(0); }),
    ]);
    for (const result of results) if (result.status === 'fulfilled' && result.value) layers.push(result.value);
    if (signal.aborted) { dispose(); return; }
    for (const result of results) if (result.status === 'rejected') throw result.reason;
    if (layers.length !== 2) throw new Error('移动版动画层不可用');
    actor = new laya.Sprite();
    actor.name = 'sgs-mobile-idle';
    actor.mouseEnabled = false;
    for (const layer of layers) {
      actor.addChild(layer.actor);
      if (layer.duration && !backgroundQuality) {
        layer.actor.timeKeeper?.update();
        layer.actor.resume();
      }
    }
    signal.addEventListener('abort', dispose, { once: true });
    function setPlaying(value) {
      for (const layer of layers) if (layer.duration) {
        if (value) { layer.actor.timeKeeper?.update(); layer.actor.resume(); }
        else layer.actor.paused();
      }
    }
    let measuredFace = layers[1].face;
    if (backgroundQuality) {
      const subject = measuredFace && checkedFrame(measuredFace.left, measuredFace.top,
        measuredFace.right - measuredFace.left, measuredFace.bottom - measuredFace.top);
      const preferredFrame = { x: -mobileWideWidth / 2, y: -mobileWideHeight / 2,
        width: mobileWideWidth, height: mobileWideHeight };
      return { actor, dispose, setPlaying, rotation, subject, preferredFrame };
    }
    overhang = read(() => createMobileOverhang(laya, spine, layers, rotation));
    const guide = reference ?? layers[1].guide;
    if (!measuredFace?.named && headReference && guide) {
      const sample = createIdleSample(laya, spine, layers, rotation);
      try {
        const matched = sample && locateMobileHead(sample.read, headReference, guide);
        if (matched && (!measuredFace || Math.hypot(measuredFace.x - matched.x, measuredFace.y - matched.y) > matched.width * .48 ||
            measuredFace.width < matched.width * .6 || measuredFace.width > matched.width * 1.8)) measuredFace = matched;
      } finally { sample?.dispose(); }
    }
    // Where neither the icon nor a named head identifies the subject, the
    // camera is only a candidate until the character is visible during idle.
    const verifySubject = !measuredFace;
    measuredFace ??= layers[1].inferred;
    const face = measuredFace ?? (guide && !guide.ambiguous && {
      left: guide.x - .28 * 146 / guide.scale, right: guide.x - .12 * 146 / guide.scale,
      top: guide.y + .03 * 172 / guide.scale, bottom: guide.y + .21 * 172 / guide.scale,
      width: .16 * 146 / guide.scale,
    });
    const fitEdges = read(() => createMobileSeatEdge(spine, layers, rotation, face));
    const effects = mobileEffectSpec(layers[1].data, layers[0].data);
    const actionFace = (effects.enter || effects.actions.some(plan => plan.key === 'mobile:special')) && mobileActionFace(face);
    for (const layer of layers) layer.data = undefined;
    const plans = [effects.enter, ...effects.actions].filter(Boolean);
    let viewportSeat;
    const setCharacterRate = spineIdleRate(layers[1].actor);
    let smoothIdle = false;
    function syncIdleRate() { if (!disposed) setCharacterRate?.(smoothIdle && !effect); }
    function playEffect(candidate, { kind, viewport, onFinish, onSound } = {}) {
      if (disposed) return false;
      const plan = plans.find(plan => plan.key === candidate?.key);
      const priority = { enter: 0, attack: 1, transition: 2, skill: 3 }[kind] ?? 1;
      if (!plan) return false;
      if (effect && effect.priority >= priority) return false;
      const [background, character] = layers;
      const tracks = [[background, plan.background], [character, plan.character]].flatMap(([layer, name]) => {
        const duration = name && layer.template.skeletonData.findAnimation(name)?.duration;
        return Number.isFinite(duration) && duration > 0 ? [{ layer, name, duration }] : [];
      });
      const characterTrack = tracks.find(({ layer }) => layer === character);
      if (!characterTrack) return false;
      effect?.finish(false);
      const attack = viewport && isMobileAttack(plan) ? mountAttack(laya, viewport, character, layout) : undefined;
      if (viewport?.requireMount && isMobileAttack(plan) && !attack) return false;
      for (const track of tracks) track.actor = track === characterTrack && attack ? attack.actor : track.layer.actor;
      const timers = [];
      const run = effect = { priority, finish, cover: !isMobileAttack(plan), plan };
      let unfinished = tracks.length;
      function finish(completed = true) {
        if (effect !== run) return;
        effect = null;
        // A host may destroy its display tree between STOPPED and this
        // microtask. Restore each remaining layer and always settle the preview.
        function restore(fn) {
          try { fn(); } catch { completed = false; }
        }
        for (const timer of timers) win.clearTimeout(timer);
        for (const { actor } of tracks) if (!actor.destroyed) restore(() => actor.off(laya.Event.STOPPED, run, stopped));
        if (attack) restore(() => attack.dispose());
        if (!disposed && run.offset) restore(syncSeatPosition);
        if (!disposed && run.cover) restore(syncSeatBacking);
        if (!disposed) for (const { layer, actor } of tracks) {
          if (actor !== layer.actor || actor.destroyed) continue;
          restore(() => {
            actor.play(layer.idle, layer.duration > 0, true, 0, 0, true, false);
            if (!layer.duration) actor.paused();
          });
        }
        if (smoothIdle && !disposed) queueMicrotask(syncIdleRate);
        onFinish?.(completed);
      }
      const stopped = () => { if (--unfinished === 0) queueMicrotask(() => finish()); };
      try {
        syncIdleRate();
        if (run.cover) syncSeatBacking();
        if (run.cover) syncSeatPosition();
        for (const { actor, name } of tracks) {
          actor.play(name, false, true, 0, 0, true, false);
          actor.once(laya.Event.STOPPED, run, stopped);
        }
        const duration = Math.max(...tracks.map(track => track.duration));
        timers.push(win.setTimeout(finish, Math.min(maxEffectTime, duration * 1000 + 150)));
        for (const { path, time } of plan.sounds) if (onSound) {
          timers.push(win.setTimeout(() => { if (effect === run) onSound(path); }, time * 1000));
        }
        return true;
      } catch {
        finish(false);
        return false;
      }
    }
    function positionLayers(x, y, scale) {
      for (const { actor: child } of layers) {
        child.rotation = rotation;
        child.scale(scale, scale);
        child.pos(x, y);
      }
    }
    function currentSeat() {
      const action = effect?.cover && viewportSeat?.placement.action;
      return action ? { ...viewportSeat, placement: action } : viewportSeat;
    }
    function syncSeatPosition() {
      if (!viewportSeat) return;
      const seat = currentSeat();
      const { placement, x, y, width, height } = seat;
      const delta = mobileEffectOffset(spine, layers[1], effect?.plan, rotation, face, seat,
        camera => coveredActionBackdrop(source => createIdleSample(laya, spine, source, rotation),
          layers[0], effect.plan, camera, width, height));
      const scale = placement.scale * (delta?.zoom ?? 1);
      if (effect) effect.offset = Boolean(delta || seat !== viewportSeat);
      fitEdges?.(placement, width, height);
      positionLayers(x + (width / 2 - placement.x * scale) + (delta?.x ?? 0),
        y + (height / 2 - placement.y * scale) + (delta?.y ?? 0), scale);
    }
    let seatCore;
    function sampleSeat(placement, width, height, layer) {
      const factor = Math.min(1, 172 / Math.max(width, height));
      const sampleWidth = Math.max(1, Math.round(width * factor));
      const sampleHeight = Math.max(1, Math.round(height * factor));
      const sampleScale = placement.scale * factor;
      positionLayers(sampleWidth / 2 - placement.x * sampleScale,
        sampleHeight / 2 - placement.y * sampleScale, sampleScale);
      const hidden = layer === 'character' ? layers[0].actor : layer === 'background' ? layers[1].actor : undefined;
      const visible = hidden?.visible;
      try {
        if (hidden) hidden.visible = false;
        const area = layer === 'character' ? [Math.floor(sampleWidth * .18), Math.floor(sampleHeight * .12),
          Math.ceil(sampleWidth * .64), Math.ceil(sampleHeight * .60)] : undefined;
        return opaqueFraction(readSeatPixels(actor, sampleWidth, sampleHeight, area));
      } finally {
        if (hidden) hidden.visible = visible;
      }
    }
    function backingFor(candidate, width, height, backdropSample) {
      const ratio = Math.min(1, 56 / Math.max(width, height)), scale = candidate.scale * ratio;
      const cols = Math.max(3, Math.round(width * ratio)), rows = Math.max(3, Math.round(height * ratio));
      const pixels = backdropSample?.read(0, cols / 2 - candidate.x * scale, rows / 2 - candidate.y * scale,
        scale, cols, rows);
      return createSeatBacking(win, laya, pixels);
    }
    function syncSeatBacking() {
      // An entrance or skill can move a formerly opaque part off the card.
      // Capture the idle scenery once, never the current effect or portrait.
      const { placement, x, y, width, height } = currentSeat() ?? {};
      const cover = placement && (placement.cover || effect?.cover);
      if (cover && !placement.backing && !placement.sampled) {
        placement.sampled = true;
        const sample = createIdleSample(laya, spine, [layers[0]], rotation);
        try { placement.backing = backingFor(placement, width, height, sample); }
        finally { sample?.dispose(); }
      }
      if (activeBacking || (cover && placement.backing)) {
        actor.graphics.clear();
        activeBacking = cover ? placement.backing : undefined;
        if (activeBacking) actor.graphics.drawTexture(activeBacking.texture, x, y, width, height);
      }
    }
    function planSeat(width, height, sample, face, tallCrop = false) {
      if (!face) return;
      const { frame } = layers[0];
      const camera = reference ?? (verifySubject && (guide?.detail ?? guide));
      const authored = camera && { x: camera.x, y: camera.y, scale: camera.scale * height / 172 };
      const baseScale = Math.max(width / frame.width, height / frame.height, authored?.scale ?? 0);
      const preferred = {
        x: authored?.x ?? frame.x + frame.width / 2,
        y: authored?.y ?? frame.y + frame.height / 2,
        scale: baseScale,
      };
      const candidates = mobileSeatCandidates(frame, width, height, preferred, face, authored, overhang?.companion, tallCrop);
      if (!candidates.length) return;
      const subjectSample = verifySubject && sample([layers[1]]);
      const backdropSample = sample([layers[0]]);
      function showsSubject(candidate) {
        if (!verifySubject) return true;
        if (!subjectSample) return reference && sampleSeat(candidate, width, height, 'character') >= .17;
        const factor = Math.min(1, 96 / height), scale = candidate.scale * factor;
        const left = width * .32 * factor - candidate.x * scale, top = height * .38 * factor - candidate.y * scale;
        const w = Math.max(1, Math.round(width * .64 * factor)), h = Math.max(1, Math.round(height * .60 * factor));
        for (const phase of [0, .5]) {
          const pixels = subjectSample.read(phase, left, top, scale, w, h);
          if (!pixels) return reference && sampleSeat(candidate, width, height, 'character') >= .17;
          if (opaqueFraction(pixels) < .17) return false;
        }
        return true;
      }
      function check(candidate) {
        if (backdropSample) {
          const factor = Math.min(1, 192 / Math.max(width, height));
          const columns = Math.max(3, Math.round(width * factor)), rows = Math.max(3, Math.round(height * factor));
          const scale = candidate.scale * factor;
          for (const phase of coveragePhases) {
            const pixels = backdropSample.read(phase, columns / 2 - candidate.x * scale,
              rows / 2 - candidate.y * scale, scale, columns, rows);
            if (!pixels) return sampleSeat(candidate, width, height, 'background') >= .999 &&
              showsSubject(candidate);
            if (!filledViewport(pixels, candidate)) return false;
          }
        } else if (!(sampleSeat(candidate, width, height, 'background') >= .999)) return false;
        return showsSubject(candidate);
      }
      if (check(candidates[0])) {
        const best = candidates[0];
        const lift = overhang && !overhang.companion && overhang.plan(face, best, width, height).lift;
        if (Math.abs(lift) > 1) {
          const shifted = { ...best, y: best.y + lift / best.scale };
          if (check(shifted)) return shifted;
        }
        return best;
      }
      const foreground = layers[1].actor, visible = foreground.visible;
      let losses;
      try {
        foreground.visible = false;
        const read = (phase, x, y, scale, columns, rows) => {
          const pixels = backdropSample?.read(phase, x, y, scale, columns, rows);
          if (pixels) return pixels;
          positionLayers(x, y, scale);
          return readSeatPixels(actor, columns, rows);
        };
        losses = coverageMask(read, candidates, width, height);
      } finally {
        foreground.visible = visible;
      }
      if (losses) {
        const sorted = candidates.map((candidate, index) => ({ candidate, loss: losses[index] }))
          .filter(({ loss }) => loss.area < .025)
          .map(({ candidate, loss }) => ({ candidate, score: candidate.score + loss.area * 8 + loss.edge * 3 }))
          .sort((a, b) => a.score - b.score);
        for (const { candidate } of sorted.slice(0, 16)) if (check(candidate)) return candidate;
      }
      if (backdropSample) {
        // Rank all crops against the registered composite. Use one clock for
        // the two loops; a short background may repeat during a long idle.
        const compositeSample = sample(layers);
        if (!compositeSample) return;
        const clock = layers[1].duration;
        const composite = (...args) => compositeSample.read(...args, clock);
        const compositeLosses = coverageMask(composite, candidates, width, height);
        if (!compositeLosses) return;
        const factor = Math.min(1, 225 / Math.max(width, height));
        const w = Math.max(3, Math.round(width * factor)), h = Math.max(3, Math.round(height * factor));
        let best;
        for (const candidate of compositeCrops(candidates, compositeLosses, width, height)) {
          const scale = candidate.scale * factor;
          if (!showsSubject(candidate)) continue;
          let full = true, worst = 0;
          for (const phase of coveragePhases) {
            const pixels = composite(phase, w / 2 - candidate.x * scale, h / 2 - candidate.y * scale, scale, w, h);
            if (!pixels) return;
            if (filledViewport(pixels, candidate)) continue;
            full = false;
            const loss = mobileSeatLoss(pixels);
            if (loss.area > .14 || loss.center > .003 || loss.longest > .08) { worst = Infinity; break; }
            worst = Math.max(worst, loss.area);
          }
          if (full) return candidate;
          const score = candidate.score + worst * 14;
          if (Number.isFinite(score) && (!best || score < best.score)) best = { candidate, score, worst };
        }
        if (best) {
          let { candidate } = best;
          if (best.worst > .008) {
            const scale = candidate.scale * factor, left = w / 2 - candidate.x * scale;
            const inset = insetTopStrip(candidate, face, height, composite(0, left, h / 2 - candidate.y * scale, scale, w, h));
            if (inset && showsSubject(inset) && coveragePhases.every(phase => {
              const image = composite(phase, left, h / 2 - inset.y * scale, scale, w, h);
              if (!image) return false;
              const loss = mobileSeatLoss(image);
              return loss.area < best.worst * .8 && loss.center <= .003 && loss.longest <= .08;
            })) candidate = inset;
          }
          const backing = backingFor(candidate, width, height, backdropSample);
          if (backing) return { ...candidate, cover: true, backing };
        }
        return;
      }
      // Some older clients cannot read back an off-stage canvas. Keep a
      // geometrically safe crop only when the measured plate covers the seat.
      if (!losses && (!verifySubject || reference) && backdropCoverage(frame, candidates[0], width, height) >= minimumSeatCoverage) return candidates[0];
    }
    function fit(x, y, width, height) {
      // Both skeletons share the same origin in the mobile client. Keep their
      // authored registration and adapt the viewport to OL's portrait clip.
      if (disposed || ![x, y, width, height].every(Number.isFinite) || !(width > 0 && height > 0)) return;
      const size = width + '/' + height;
      let seatPlacement = seatPlacements.get(size);
      if (!seatPlacements.has(size)) {
        // Share only validated numerical transforms across previews of the
        // same decoded archive and form. Artwork, quality, actor-specific
        // slots and GPU resources never escape their owner's lifetime.
        const renderers = formLayers.renderers ??= new WeakMap();
        let poses = renderers.get(laya);
        if (!poses) renderers.set(laya, poses = new Map());
        const poseKey = JSON.stringify([width, height, rotation, reference, face, layers[0].frame,
          verifySubject, overhang?.companion, guide?.detail]);
        const cached = poses.get(poseKey);
        const samples = new Map();
        const sample = source => {
          const key = source.length > 1 ? 'both' : source[0];
          if (!samples.has(key)) samples.set(key, createIdleSample(laya, spine, source, rotation));
          return samples.get(key);
        };
        try {
          seatPlacement = cached && { ...cached };
          if (!seatPlacement) seatPlacement = planSeat(width, height, sample, face);
          if (!seatPlacement && width < height * .8) seatPlacement = planSeat(width, height, sample, face, true);
          // Extra detail in idle poses must not crop an actor moving across
          // the stage. Validate the wider action camera against the same art.
          if (seatPlacement && actionFace) {
            const action = planSeat(width, height, sample, actionFace);
            if (action && action.scale < seatPlacement.scale) seatPlacement.action = action;
            else action?.backing?.dispose();
          }
          if (seatPlacement && !cached && samples.get(layers[0])) {
            const { x, y, scale, cover } = seatPlacement;
            if (poses.size >= 16) poses.delete(poses.keys().next().value);
            poses.set(poseKey, { x, y, scale, cover });
          }
          if (seatPlacement && overhang) seatPlacement.parts = overhang.plan(face, seatPlacement, width, height).selected;
        } catch (error) {
          seatPlacement?.backing?.dispose();
          seatPlacement?.action?.backing?.dispose();
          throw error;
        } finally {
          for (const value of samples.values()) value?.dispose();
        }
        if (!effect || seatPlacement) {
          if (seatPlacements.size === 4) {
            const first = seatPlacements.keys().next().value;
            const expired = seatPlacements.get(first);
            if (activeBacking && (activeBacking === expired?.backing || activeBacking === expired?.action?.backing)) {
              actor.graphics.clear();
              activeBacking = undefined;
            }
            expired?.backing?.dispose();
            expired?.action?.backing?.dispose();
            seatPlacements.delete(first);
          }
          seatPlacements.set(size, seatPlacement);
        }
      }
      seatCore = undefined;
      selectedParts = seatPlacement?.parts;
      viewportSeat = seatPlacement && { placement: seatPlacement, x, y, width, height };
      if (!seatPlacement) fitEdges?.(undefined, width, height);
      syncSeatBacking();
      if (!seatPlacement) return;
      const { x: centerX, y: centerY, scale } = seatPlacement;
      const originX = width / 2 - centerX * scale, originY = height / 2 - centerY * scale;
      seatCore = { left: originX + face.left * scale, right: originX + face.right * scale,
        top: originY + face.top * scale, bottom: originY + face.bottom * scale };
      syncSeatPosition();
      return selectedParts?.size ? height * mobileOverflowRatio : 0;
    }
    return { actor, dispose, effects, playEffect, fit, getSeatCore: () => seatCore, stopEffect: () => effect?.finish(false),
      setSmoothIdle: setCharacterRate && (smooth => { smoothIdle = smooth; syncIdleRate(); }),
      setPlaying,
      renderOverhang(context) {
        // Keep in-seat effects out of the narrow idle overhang.
        if (effect || disposed) return;
        overhang?.render(context, selectedParts);
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
