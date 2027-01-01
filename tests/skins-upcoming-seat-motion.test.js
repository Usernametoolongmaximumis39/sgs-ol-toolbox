import test from 'node:test';
import assert from 'node:assert/strict';
import { createUpcomingSeatMotion } from '../src/plugins/skins/upcoming-seat-motion.js';

const settle = () => new Promise(resolve => setImmediate(resolve));

function seat(t, kind = 'ok') {
  const flags = { enabled: true, account: '31', active: true, reduced: false, ShowGameSkinEffects: true };
  const requests = [], layers = [], writes = [], instances = [];
  class Sprite {
    constructor() { instances.push(this); }
    pos(x, y) { Object.assign(this, { x, y }); }
    scale(x, y) { Object.assign(this, { scaleX: x, scaleY: y }); }
    destroy() { this.destroyed = true; }
    addChild(actor) { actor.parent = this; }
    play(name) { this.clip = name; }
    paused() {}
    on() {}
    off() {}
    removeSelf() { this.parent = null; }
  }
  class Template extends Sprite {
    _textureDic = {};
    buildArmature() { return new Sprite(); }
  }
  const laya = { Sprite, Event: { LABEL: 'label', STOPPED: 'stopped' }, Point: class { constructor(x, y) { Object.assign(this, { x, y }); } },
    SpineTemplet: Template, SpineVersion: { v4_0: 4 }, SpineGLTexture: Sprite, Texture2D: class extends Sprite { loadImageSource() {} } };
  const win = Object.assign(new EventTarget(), { Laya: laya, setTimeout, clearTimeout, URL, AbortController, CustomEvent,
    matchMedia: () => ({ matches: flags.reduced }),
    fetch: async (url, options) => {
      requests.push({ url, options });
      if (kind === 'pending') return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      });
      if (kind === 'missing' && url.endsWith('daiji.json') || kind === 'idle' && url.endsWith('xingxiang.json')) {
        return new Response(null, { status: 404 });
      }
      return new Response('page', { headers: { 'content-type': 'image/png' } });
    },
    Image: class { naturalWidth = 50; naturalHeight = 50; async decode() {} },
    spine: {
      TextureAtlas: class { pages = [{ name: kind === 'invalid' ? '../outside.png' : 'page.png', setTexture() {} }]; },
      AtlasAttachmentLoader: class {},
      SkeletonJson: class { readSkeletonData() {
        return { animations: ['DaiJi', 'GongJi', 'JiNeng'].map(name => ({ name, duration: 1 })) };
      } },
    },
  });
  const config = { generalskin: { speciaSkin: [{ skinID: '64602', isNewEffect: 1, place: '10,25', zoom: 100 }] } };
  const ctx = { window: win, native: { account: () => ({ id: flags.account }) },
    game: { getClass: () => flags, getConfigData: () => config } };
  const choice = {
    target: { isSelf: true, seat: { IsSelf: true }, ui: {}, avatar: { localToGlobal: p => p, width: 146, height: 172 },
      scene: { globalToLocal: p => p, addChild(actor) { layers.push(actor); actor.parent = this; } } },
    portrait: { setUpcomingMotion(animation) { animation?.fit(0, 0, 146, 172); writes.push(animation); } },
  };
  const motion = createUpcomingSeatMotion(ctx, choice, 64602, () => flags.active, () => flags.enabled);
  t.after(() => motion.dispose());
  return { win, flags, requests, layers, writes, instances, motion };
}

test('单卡静态、减少动态或原生关闭时不加载；恢复后遵守杀与技能特效开关，并在切号时释放', async t => {
  const { win, flags, requests, layers, writes, instances, motion } = seat(t);
  for (const key of ['enabled', 'reduced', 'ShowGameSkinEffects']) {
    flags[key] = !flags[key];
    motion.refresh();
    flags[key] = !flags[key];
  }
  assert.equal(requests.length, 0);
  motion.refresh();
  await settle();
  assert.equal(writes[0].actor.y, 111, '未验证版本不使用待机位置修正');
  assert.equal(requests.length, 12);
  assert.ok(requests.every(({ url, options }) =>
    url.startsWith('https://web.sanguosha.com/220/h5_2/res/runtime/pc/animate/skinEffectSmall/64602/') &&
    options.credentials === 'omit' && options.redirect === 'error'));
  win.addEventListener('sgs:before-battle-skin-effect', event => {
    if (event.detail === 'self/attack') event.preventDefault();
  });
  motion.play('attack');
  assert.equal(layers.length, 0);
  assert.ok(motion.play('skill'));
  assert.equal(layers[0].clip, 'JiNeng');
  flags.account = '32';
  motion.refresh();
  assert.equal(writes.at(-1), null);
  assert.ok(instances.every(node => node.destroyed));
});

test('无动作文件保留待机，缺少待机或图集路径不安全保留原静态，不在座位轮询中重试', async t => {
  for (const scenario of ['missing', 'invalid', 'idle']) {
    const { requests, writes, motion } = seat(t, scenario);
    motion.refresh();
    await settle();
    const count = requests.length;
    for (let i = 0; i < 12; i++) motion.refresh();
    assert.equal(requests.length, count);
    assert.equal(writes.length, scenario === 'idle' ? 1 : 0);
    assert.equal(motion.play('skill'), false);
    assert.ok(!requests.some(({ url }) => url.includes('outside.png')));
  }
});

test('卸载或换将立即中止未完成的骨骼请求', async t => {
  for (const leave of ['dispose', 'change']) {
    const { flags, requests, writes, motion } = seat(t, 'pending');
    motion.refresh();
    assert.equal(requests.length, 6);
    if (leave === 'dispose') motion.dispose();
    else { flags.active = false; motion.refresh(); }
    await settle();
    assert.ok(requests.every(({ options }) => options.signal.aborted));
    assert.deepEqual(writes, []);
  }
});
