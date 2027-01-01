import { read } from '../../shared/safe-read.js';
import { readSkinImage } from './yjcm.js';
import { allowsSkinEffects } from './yjcm-effects.js';
import { upcomingMotion } from './upcoming-motion.js';
import { SKIN_CONFIG } from './runtime.js';

const origin = 'https://web.sanguosha.com/220/h5_2/';
const actions = { attack: 'GongJi', skill: 'JiNeng' };
const idleLayers = ['beijing', 'daiji', 'qianjing'];

async function text(win, url, signal, limit) {
  const response = await win.fetch(url, { signal, credentials: 'omit', redirect: 'error' });
  if (!response.ok || Number(response.headers.get('content-length')) > limit) throw new Error('动态皮肤资源不可用');
  const bytes = await response.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > limit || signal.aborted) throw new Error('动态皮肤资源无效');
  return new TextDecoder().decode(bytes);
}

// Build private Laya templates. loadAni + destroy on the same public URL
// would clear textures still owned by the game's skin window or another seat.
async function loadLayer(win, laya, directory, name, signal) {
  const { TextureAtlas, AtlasAttachmentLoader, SkeletonJson } = win.spine;
  const [json, source] = await Promise.all([
    text(win, directory + name + '.json', signal, 8 * 1024 * 1024),
    text(win, directory + name + '.atlas', signal, 1024 * 1024),
  ]);
  const atlas = new TextureAtlas(source);
  if (!atlas.pages.length || atlas.pages.length > 8 || atlas.pages.some(page => !/^[a-zA-Z0-9_-]+\.png$/.test(page.name))) {
    throw new Error('动态皮肤图集无效');
  }
  const images = await Promise.all(atlas.pages.map(page =>
    readSkinImage(win, directory + page.name, signal, image => image, 'low')));
  if (signal.aborted || images.some(image => !image)) return;
  const template = new laya.SpineTemplet(laya.SpineVersion.v4_0), bitmaps = [];
  let actor;
  function dispose() {
    if (actor && !actor.destroyed) actor.destroy(true);
    const textures = template._textureDic;
    template._textureDic = {};
    template.destroy();
    for (const texture of Object.values(textures)) if (typeof texture?.destroy === 'function') texture.destroy();
    for (const bitmap of bitmaps) if (!bitmap.destroyed) bitmap.destroy();
  }
  try {
    template._textureDic.root = directory;
    for (const [index, page] of atlas.pages.entries()) {
      const image = images[index];
      const bitmap = new laya.Texture2D(image.naturalWidth, image.naturalHeight, undefined, false);
      bitmaps.push(bitmap);
      bitmap.loadImageSource(image, true);
      const texture = new laya.SpineGLTexture(bitmap);
      template._textureDic[page.name] = texture;
      page.setTexture(texture);
    }
    template.skeletonData = new SkeletonJson(new AtlasAttachmentLoader(atlas)).readSkeletonData(json);
    actor = template.buildArmature();
    actor.mouseEnabled = false;
    const has = action => template.skeletonData.animations.some(clip => clip.name === action && clip.duration > 0);
    return { actor, has, dispose, revision: template.skeletonData.hash };
  } catch (error) {
    dispose();
    throw error;
  }
}

function offset(raw) {
  const point = String(raw ?? '').split(',').map(Number);
  return point.length === 2 && point.every(Number.isFinite) ? point : [0, 0];
}

// Match the seat's authored position. Only the character leaves the frame
// during an action, while the background and foreground continue looping.
export function createUpcomingSeatMotion(ctx, choice, skinId, current, enabled) {
  const { target, portrait } = choice, { window: win } = ctx;
  const laya = win.Laya ?? win.laya;
  if (!laya?.SpineTemplet || !laya.SpineVersion?.v4_0 || !laya.SpineGLTexture ||
      !win.spine?.SkeletonJson || !win.fetch || !target.isSelf) return;
  const account = ctx.native.account().id;
  let run, source, motion, disposed = false;
  const allowed = () => !disposed && current() && account === ctx.native.account().id && enabled() &&
    allowsSkinEffects(ctx, target);
  function stop() {
    if (!run) return;
    const previous = run;
    run = undefined;
    previous.controller.abort();
    win.clearTimeout(previous.timeout);
    previous.finish?.();
    if (previous.shown) portrait.setUpcomingMotion(null);
    for (const asset of previous.assets) asset.dispose();
    previous.actor.destroy(true);
  }
  async function start(motion, state) {
    const { actor, controller } = state, { signal } = controller;
    const directory = origin + motion.seat + '/';
    async function layer(name) {
      const asset = await loadLayer(win, laya, directory, name, signal);
      if (signal.aborted || !asset) { asset?.dispose(); return; }
      state.assets.push(asset);
      return asset;
    }
    const layers = await Promise.all(idleLayers.map(layer));
    if (signal.aborted || !allowed() || layers.some(asset => !asset?.has('DaiJi'))) return;
    const [x, y] = offset(motion.special.place);
    // This draft of 缚玺之蛸 has its head above the top of the 146×172
    // seat at the published offset. Retire the correction if either changes.
    const raiseOrigin = motion.skinId === 64602 && motion.special.place === '10,25' &&
      state.zoom === 1 && layers[1].revision === '/56JRQAUXPg' ? 72 : 0;
    state.role = layers[1].actor;
    for (const asset of layers) {
      actor.addChild(asset.actor);
      asset.actor.play('DaiJi', true, true, 0, 0, true, false);
    }
    state.shown = true;
    portrait.setUpcomingMotion({ actor, fit(left, top, width, height) {
      actor.pos(left + width / 2 + x, top + height / 2 + y + raiseOrigin);
      actor.scale(state.zoom, state.zoom);
      return 0;
    } });
    // A missing action file must not invalidate the three idle layers.
    state.action = await layer('xingxiang');
  }
  function play(kind) {
    const name = actions[kind], state = run;
    if (!name || !state?.action?.has(name) || !allowed()) return false;
    if (!allowsSkinEffects(ctx, target, kind)) return true;
    if (state.finish && (state.kind === 'skill' || kind === 'attack')) return true;
    const { avatar, scene, ui } = target;
    if (!scene?.addChild || !scene.globalToLocal || !avatar.localToGlobal || !laya.Point) return false;
    state.finish?.();
    const actor = state.action.actor, special = state.motion.special;
    const point = (x, y) => scene.globalToLocal(avatar.localToGlobal(new laya.Point(x, y)));
    const [dx, dy] = kind === 'skill' ? offset(special.skillPlace) : [0, 0];
    const home = point(avatar.width / 2 + dx, avatar.height / 2 + dy);
    const scale = state.zoom * Math.abs(point(0, 1).y - point(0, 0).y);
    const centered = Number(kind === 'attack' ? special.atackCenter : special.SkillCenter) === 1;
    actor.name = 'sgs-local-skin-upcoming-' + kind;
    actor.zOrder = 100;
    actor.pos(home.x, home.y);
    actor.scale(scale, scale);
    scene.addChild(actor);
    // Reuse the native play-area transform without replacing or publishing
    // the seat's real playingNewSpEffect and its private action state.
    const projection = Object.create(ui, { playingNewSpEffect: { value: actor }, playingNewSpHomePos: { value: home } });
    function label(event) {
      if (event?.name === 'GuiWei') {
        if (laya.Tween?.to) laya.Tween.to(actor, { x: home.x, y: home.y }, 200);
        else actor.pos(home.x, home.y);
      }
      if (event?.name === 'ChuKuang') {
        if (centered) read(() => projection.moveActionToCenter());
        else if (kind === 'attack') read(() => projection.moveAttackOnSeatToCenterLine());
      }
      if (event?.name === 'Bshow') state.role.visible = true;
      if (event?.name === 'Ahide') state.role.visible = false;
      if (event?.name === 'ZheZhao') finish();
    }
    function finish() {
      if (state.finish !== finish) return;
      state.finish = null;
      win.clearTimeout(state.timer);
      if (!state.role.destroyed) state.role.visible = true;
      if (actor.destroyed) return;
      actor.off(laya.Event.LABEL, state, label);
      actor.off(laya.Event.STOPPED, state, finish);
      laya.Tween?.clearAll?.(actor);
      actor.paused();
      actor.removeSelf();
    }
    state.finish = finish;
    state.kind = kind;
    state.timer = win.setTimeout(finish, 15000);
    state.role.visible = false;
    actor.on(laya.Event.LABEL, state, label);
    actor.on(laya.Event.STOPPED, state, finish);
    try { actor.play(name, false, true, 0, 0, true, false); }
    catch { finish(); return false; }
    return true;
  }
  function refresh() {
    if (!allowed()) { stop(); return; }
    if (run) {
      if (run.finish && !allowsSkinEffects(ctx, target, run.kind)) run.finish();
      return;
    }
    const config = read(() => ctx.game.getConfigData(SKIN_CONFIG));
    if (source !== config) {
      source = config;
      motion = upcomingMotion(ctx, skinId);
    }
    if (!motion) return;
    const state = run = { motion, controller: new win.AbortController(), actor: new laya.Sprite(),
      assets: [], zoom: Number(motion.special.zoom) / 100 || 1 };
    state.actor.name = 'sgs-local-skin-upcoming-idle';
    state.actor.mouseEnabled = false;
    state.timeout = win.setTimeout(() => state.controller.abort(), 20000);
    void start(motion, state).catch(() => {}).finally(() => {
      win.clearTimeout(state.timeout);
      if (state !== run || state.shown) return;
      // Keep the static card and avoid a new failed request every seat poll.
      state.controller.abort();
      for (const asset of state.assets.splice(0)) asset.dispose();
    });
  }
  return { play, refresh, screenshot(tx) {
    if (run?.action?.actor?.parent) tx.hide(run.action.actor);
  }, dispose() { disposed = true; stop(); } };
}
