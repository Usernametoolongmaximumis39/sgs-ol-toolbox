import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { nativeWallpaperFixture } from './native-wallpaper-fixture.mjs';

// Local replay. Read the game's selfCover and texture atlas from the test
// environment only. Never include these assets in the plugin or the repo.
const dir = process.env.SGS_SKIN_FRAME_FIXTURES ?? '.tmp/skin-frame';
const output = resolve(process.env.SGS_SKIN_FRAME_OUTPUT ?? 'test-results/skin-frame');
const engine = process.env.SGS_LAYA_CORE ?? join(process.env.TEMP, 'sgsres/game/laya.core.min.js');
const { nativeClass, nativeMethod } = await nativeWallpaperFixture();
const atlas = JSON.parse(await readFile(join(dir, 'seat.atlas'), 'utf8'));
const resources = new Map([
  ['/seat.png', 'seat.png'], ['/90001.png', 'mobile/90001.png'],
  ...['5133801', '6133801', '6123201'].flatMap(id => [
    ['/seat/static/' + id + '.png', 'static-' + id + '.png'],
    ['/big/static/' + id + '.png', 'big-' + id + '.png'],
  ]),
  ...['7133801', '8133801', '8123201'].flatMap(id => ['sk', 'png'].map(ext =>
    ['/dynamic/' + id + '/daiji2.' + ext, id + '-daiji2.' + ext])),
]);
const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: [
  "export { createLocalSkins } from './src/plugins/skins/local.js';",
  "export { createPortraitCache } from './src/plugins/skins/portrait-cache.js';",
  "export { yjcmSeatArtwork } from './src/plugins/skins/yjcm-seat.js';",
  "export { ResourceScope } from './src/core/resources.js';",
  "export { createPluginNative } from './src/core/plugin-native.js';",
].join('\n') }, bundle: true, write: false, globalName: 'FrameCheck', format: 'iife' });
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 356, height: 436 } });
  const errors = [];
  const requests = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error); });
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<body style="margin:0;background:#1f2929">' });
    const file = [...resources].find(([key]) => path.endsWith(key))?.[1];
    if (file) requests.push(file);
    return file ? route.fulfill({ path: join(dir, file), headers: { 'access-control-allow-origin': '*' } })
      : route.fulfill({ status: 404, body: '' });
  });
  await page.goto('https://fixture.test/');
  for (const path of [engine, join(dirname(engine), 'laya.ani.min.js')]) await page.addScriptTag({ path });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.addScriptTag({ content: `(() => {
    Laya.superGetter ??= (c,o,k) => Reflect.get(Object.getPrototypeOf(c.prototype), k, o);
    const EM = { TOP: 0 };
    class hj { constructor(value) { this.value = value; } }
    const y$t = base => class extends base {
      constructor() { super(); this._rWidth = new hj(0); this._rHeight = new hj(0); this.x = this.y = 0; }
      get visible() { return true; }
    };
    ${nativeClass('fO').split('!function')[0]}
    window.DrawSlice = fO;
    window.setGrade = ({ ${nativeMethod('Nds', 'SetGeneralGrade')} }).SetGeneralGrade;
  })()` });
  await page.evaluate(async atlas => {
    Laya.init(innerWidth, innerHeight);
    Laya.stage.bgColor = '#1f2929';
    const scene = Laya.stage.addChild(new Laya.Sprite());
    scene.scale(2, 2);
    const image = new Image();
    image.src = '/seat.png';
    await image.decode();
    const sheet = new Laya.Texture2D(image.width, image.height);
    sheet.loadImageSource(image, true);
    const textures = new Map();
    function texture(name) {
      if (textures.has(name)) return textures.get(name);
      const { frame: { x, y, w, h }, scale } = atlas.frames[name + '.png'];
      const t = Laya.Texture.create(sheet, x, y, w, h);
      t.width = t.sourceWidth = w / scale;
      t.height = t.sourceHeight = h / scale;
      t.xScale = scale;
      t.url = 'seat/' + name + '.png';
      textures.set(name, t);
      return t;
    }
    window.mNt = { GetRes: texture };
    const sprite = (parent = scene, x = 16, y = 35) => parent.addChild(new Laya.Sprite()).pos(x, y);
    class SeatAvatar extends Laya.Sprite {
      static AVATAR_MAX_WIDTH = 146;
      SetSkin() {}
    }
    const avatar = scene.addChild(new SeatAvatar()).pos(16, 35).size(146, 172);
    avatar.skinTex = avatar.addChild(new Laya.Sprite());
    const general = avatar.generalCard = { SkinId: 0, CardName: '乐貂蝉' };
    const seat = Object.assign(new Laya.EventDispatcher(), { Index: 0, General: general, GeneralId: 101,
      IsSelf: true, Gradation: 4, IsFaceUp: () => true, GetGeneralBySkillIdOnlyId: () => general });
    const layer = sprite();
    layer.RequestDrawRefresh = () => layer.repaint();
    const frame = new DrawSlice(texture('self_general_frame'));
    frame.size(152, 178);
    frame.sizeGrid = '20,20,20,20';
    frame.size(146, 172);
    const manager = { render: layer, selfCover: frame, SetGeneralGrade: setGrade };
    manager.SetGeneralGrade(seat.Gradation);
    frame.draw(layer);
    const hp = sprite(scene, 137, 115);
    hp.graphics.drawTexture(texture('blood_bg_b'), 0, 0, 24, 89);
    for (let i = 0; i < 3; i++) hp.graphics.drawTexture(texture('blood_green_b'), 1, 3 + i * 29, 21, 24);
    const host = sprite();
    const bar = { textSprite: host, countryBg: sprite(host, 0, 0).size(120, 20),
      generalNameTxt: sprite(host, 20, 0).size(90, 20), countryName: sprite(host, 0, 0).size(20, 20) };
    const ui = { Seat: seat, seatAvatar: avatar, countryUI: bar, otherTopManager: manager,
      General_GradationChanged() { manager.SetGeneralGrade(this.Seat.Gradation); } };
    const scope = new FrameCheck.ResourceScope();
    const values = new Map([['crossServer', true]]);
    const ctx = { window, document, scope,
      settings: { get: (key, fallback) => values.get(key) ?? fallback, set: (key, value) => values.set(key, value) },
      game: { getScene: () => scene, isInGame: () => true, getSeatUIs: () => [ui], getSelfSeatUI: () => ui,
        getSelf: () => ({ ClientId: 101 }), getClass: name => name === 'GameContext' ? { ShowGameSkinEffects: true } : null } };
    ctx.native = FrameCheck.createPluginNative(ctx);
    const local = FrameCheck.createLocalSkins(ctx);
    const catalogue = { skinForms: skin => [skin], hasVoices: () => false, skinVoices: () => [] };
    const portrait = () => avatar.getChildByName('sgs-local-skin-portrait');
    const actor = () => portrait()?.getChildByName('sgs-yjcm-idle');
    const original = frame.createTextrue;
    window.fixture = {
      frame, layer, local, scope, actor, avatar, seat, bar,
      toggle() { host.getChildByName('sgs-seat-name-toggle').event('click'); },
      optimize(on) { values.set('yjcmDynamicOptimization', on); local.refresh(); },
      fifth(on) { values.set('unlockFifthGradeEffects', on); local.refresh(); frame.update(); },
      grade(rank) { seat.Gradation = seat.General.Gradation = rank; manager.SetGeneralGrade(rank); frame.update(); },
      async apply([id, motion, paired = false]) {
        const mobile = id === '90001';
        const entry = { id, name: id, assets: paired ? [[0, id], [1, id]] : [[0, id]], general: general.CardName,
          ...mobile && { source: 'mobile', art: 'https://fixture.test/90001.png', nativePortrait: true },
          ...motion && { motion: { resource: motion, files: ['daiji2.sk'] } } };
        await local.applyYjcm(local.refresh()[0], entry, {}, scope.signal, undefined, undefined, catalogue);
        if (!portrait()) throw Error('Missing portrait ' + id);
      },
      state() {
        return { source: frame.texture.url, original: frame.createTextrue === original,
          atlas: frame.texture.bitmap === sheet && !sheet.destroyed,
          native: frame.Cmds.every(c => c.texture.bitmap === sheet),
          masked: frame.Cmds.every(c => c.texture.bitmap !== sheet && !c.texture.bitmap.destroyed),
          alpha: frame.alpha, commands: frame.Cmds.length, name: bar.countryBg.alpha,
          hp: hp.visible && hp.alpha === 1, motion: !!actor(), portrait: !!portrait(),
          overhang: scene._children.find(o => o.name?.includes('overhang'))?.height ?? 0 };
      },
    };
    local.refresh();
  }, atlas);
  const checks = {};
  async function verify(name, masked, rank, plate, motion = false) {
    const state = checks[name] = await page.evaluate(() => fixture.state());
    const resource = rank < 3 ? 'self_general_frame' : 'general_grade_border_' + rank;
    assert.deepEqual(state, { ...state, source: 'seat/' + resource + '.png', original: !masked, atlas: true,
      native: !masked, masked, alpha: 1, commands: 9, name: plate, hp: true, motion }, name);
    if (masked) assert.ok(state.portrait && state.overhang > 0, name);
  }
  const shot = name => page.screenshot({ path: join(output, name + '.png') });
  await page.evaluate(() => fixture.toggle());
  await verify('ol-manual-fold', false, 4, 0);
  await page.evaluate(() => fixture.toggle());
  await page.evaluate(() => fixture.apply(['5133801']));
  await verify('static-gold', true, 4, 0);
  await shot('static-gold');
  await page.evaluate(() => fixture.apply(['6133801', null, true]));
  await verify('paired-idle-poster', true, 4, 0);
  await shot('jinnian-static');
  await page.evaluate(() => fixture.apply(['6133801', '8133801', true]));
  await page.waitForFunction(() => !!fixture.actor());
  await page.evaluate(() => { fixture.actor().index = 0; });
  await verify('motion-gold', true, 4, 0, true);
  assert.ok(Math.abs(checks['paired-idle-poster'].overhang - checks['motion-gold'].overhang) < 2);
  const optimized = await shot('gold');
  await page.evaluate(() => { fixture.layer.visible = false; });
  const bare = await shot('unframed');
  await page.evaluate(() => { fixture.layer.visible = true; fixture.toggle(); });
  await verify('expanded', false, 4, 1, true);
  const full = await shot('gold-old');
  const difference = await page.evaluate(async urls => {
    const canvas = document.createElement('canvas');
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const [open, bare, full] = await Promise.all(urls.map(async url => {
      const image = new Image();
      image.src = url;
      await image.decode();
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, innerWidth, innerHeight).data;
    }));
    function changed(a, b, from, until) {
      let count = 0;
      for (let i = from * innerWidth * 4; i < until * innerWidth * 4; i += 4) {
        if ([0, 1, 2].some(c => Math.abs(a[i + c] - b[i + c]) > 2)) count++;
      }
      return count;
    }
    return { upper: changed(open, bare, 0, 290), bottom: changed(open, bare, 374, 414),
      originalTop: changed(full, bare, 70, 110) };
  }, [optimized, bare, full].map(bytes => 'data:image/png;base64,' + bytes.toString('base64')));
  assert.equal(difference.upper, 0, 'no frame pixels across the face or shoulders');
  assert.ok(difference.bottom > 500 && difference.originalTop > 500, 'ornament retained and native top restored');
  await page.evaluate(() => { fixture.toggle(); fixture.grade(3); });
  await verify('silver', true, 3, 0, true);
  await shot('silver');
  const reused = await page.evaluate(() => {
    const { frame, local, grade } = fixture;
    const bitmap = frame.Cmds[0].texture.bitmap;
    const commands = frame.Cmds.slice();
    for (let i = 0; i < 10; i++) { grade(4); local.refresh(); grade(3); local.refresh(); }
    return frame.Cmds.every((c, i) => c === commands[i] && c.texture.bitmap === bitmap);
  });
  assert.equal(reused, true, 'reuse existing commands and the same silver texture');
  await page.evaluate(() => { fixture.bar.visible = false; fixture.local.refresh(); });
  await verify('hidden-strip', true, 3, 1, true);
  await page.evaluate(() => {
    fixture.bar.visible = true;
    fixture.avatar.showType = 2;
    fixture.avatar.scrollRect = new Laya.Rectangle(36, 0, 73, 172);
    fixture.local.refresh();
  });
  await verify('split-seat', false, 3, 0, true);
  await page.evaluate(() => {
    fixture.avatar.showType = 0;
    fixture.avatar.scrollRect = null;
    fixture.local.refresh();
    fixture.fifth(true);
  });
  await verify('local-fifth', true, 4, 0, true);
  assert.equal(await page.evaluate(() => fixture.seat.Gradation), 3);
  await page.evaluate(() => fixture.fifth(false));
  await verify('restored-silver', true, 3, 0, true);
  await page.evaluate(() => fixture.apply(['6123201', null, true]));
  await verify('static-silver', true, 3, 0);
  await shot('static');
  await page.evaluate(() => fixture.optimize(false));
  await verify('optimization-disabled', false, 3, 1);
  await shot('static-old');
  await page.evaluate(() => { fixture.optimize(true); fixture.grade(1); });
  await verify('standard', true, 1, 0);
  await shot('standard');
  await page.evaluate(() => { fixture.grade(3); fixture.local.reset(fixture.local.refresh()[0]); });
  await verify('reset', false, 3, 1);
  assert.equal(checks.reset.portrait, false);
  await page.evaluate(() => fixture.apply(['90001']));
  await verify('mobile', true, 3, 0);
  await shot('mobile');
  await page.evaluate(() => fixture.toggle());
  await shot('mobile-old');
  await page.evaluate(() => fixture.toggle());
  const released = await page.evaluate(() => {
    const bitmap = fixture.frame.Cmds[0].texture.bitmap;
    const errors = fixture.scope.dispose();
    return { errors: errors.map(e => e.message), destroyed: bitmap.destroyed };
  });
  assert.deepEqual(released, { errors: [], destroyed: true });
  await verify('dispose', false, 3, 1);
  assert.equal(checks.dispose.portrait, false);
  // A new cache instance must be able to reconstruct the same silhouette
  // from IndexedDB without requesting either half of the pair again.
  const count = requests.length;
  const cached = await page.evaluate(async () => {
    const scope = new FrameCheck.ResourceScope();
    const cache = FrameCheck.createPortraitCache(window, scope);
    const results = [];
    try {
      for (const id of ['6133801', '6123201']) {
        const item = await cache.load({ assets: [[0, id], [1, id]] }, scope.signal);
        const header = FrameCheck.yjcmSeatArtwork(document, item.image, item.seatBounds, item.seat);
        results.push({ width: header.image.width, overhang: header.top * 146 / header.image.width });
      }
    } finally { scope.dispose(); }
    return results;
  });
  assert.equal(requests.length, count);
  assert.ok(cached[0].width === 186 && cached[1].width > 186, 'unmatched wide art falls back, matched art retains detail');
  assert.ok(Math.abs(cached[0].overhang - checks['paired-idle-poster'].overhang) < .01);
  assert.ok(Math.abs(cached[1].overhang - checks['static-silver'].overhang) < .01);
  assert.deepEqual(errors, []);
  await writeFile(join(output, 'result.json'), JSON.stringify({ checks, difference, reused, released, cached, requests }, null, 2));
  console.log('Native seat frame checks passed', { difference, reused, released, output });
} finally {
  await browser.close();
}
