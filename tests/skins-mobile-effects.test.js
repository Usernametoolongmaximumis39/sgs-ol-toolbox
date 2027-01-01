import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { zipSync } from 'fflate';

// Keep the actual attack classification, ZIP reader and preview lifecycle.
// Only replace the GPU-backed rig so failures are reproducible without WebGL.
async function loadPreview() {
  const dynamic = new URL('../src/plugins/skins/mobile-dynamic.js', import.meta.url);
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier !== './mobile-dynamic.js' || !context.parentURL?.endsWith('/mobile-effects.js?preview')) {
        return next(specifier, context);
      }
      const stub = `export * from '${dynamic.href}'; export const createMobileMotion = win => win.motion;`;
      return { url: 'data:text/javascript,' + encodeURIComponent(stub), shortCircuit: true };
    },
  });
  try { return (await import('../src/plugins/skins/mobile-effects.js?preview')).previewMobileEffect; }
  finally { hooks.deregister(); }
}

const preview = await loadPreview();
const archive = zipSync({}).buffer;
function run(t, key, fit, { failMount, failDraw } = {}) {
  const nodes = [], calls = [], controller = new AbortController();
  class Sprite {
    visible = true;
    constructor() { nodes.push(this); }
    addChild(child) { this.child = child; return child; }
    pos() {}
    drawToCanvas() {
      calls.push('frame');
      return { destroy() { calls.push('release'); } };
    }
    destroy(recursive) { this.destroyed = true; if (recursive) this.child?.destroy(true); }
  }
  let finish;
  const motion = {
    actor: new Sprite(),
    fit(x, y, width, height) {
      calls.push(['fit', width, height]);
      if (fit instanceof Error) throw fit;
      return fit;
    },
    playEffect(plan, { viewport, onFinish }) {
      calls.push(['play', viewport?.requireMount, viewport?.host.child.visible]);
      if (viewport?.requireMount && failMount) return false;
      finish = onFinish;
      queueMicrotask(() => onFinish(true));
      return true;
    },
    stopEffect() { calls.push('stop'); finish(false); },
    dispose() { calls.push('dispose'); },
  };
  const win = { AbortController, motion, spine: { SkeletonJson: class {} },
    Laya: { Sprite, SpineTemplet: class {}, Rectangle: class {} },
    requestAnimationFrame() { return 0; },
    cancelAnimationFrame(id) { calls.push(['cancel', id]); },
  };
  const canvas = { width: 400, height: 225, getContext: () => ({
    clearRect() {}, drawImage() { if (failDraw) throw new Error('读取帧失败'); },
  }) };
  const entry = { mobileMotion: 'motion.zip', download: async () => archive };
  t.after(() => {
    controller.abort();
    assert.equal(calls.filter(call => call === 'dispose').length, 1);
    assert.ok(nodes.length === 3 && nodes.every(node => node.destroyed));
  });
  const done = preview(win, canvas, entry, { key }, controller.signal, () => calls.push('start'));
  return { calls, done };
}

for (const key of ['mobile:enter', 'mobile:special']) {
  test(key + ' 预览无有效取景时不播放也不显示错误构图', async t => {
    const { done, calls } = run(t, key, undefined);
    await assert.rejects(done, /取景/);
    assert.deepEqual(calls, [['fit', 191.25, 225], 'dispose']);
  });
}

test('手杀预览取景返回 0 表示无需出框，可正常播放和释放', async t => {
  const { done, calls } = run(t, 'mobile:enter', 0);
  await done;
  assert.deepEqual(calls, [['fit', 191.25, 225], ['play', undefined, undefined],
    'frame', 'release', 'start', ['cancel', 0], 'dispose']);
});

for (const key of ['mobile:attack', 'mobile:attack_2']) {
  test(key + ' 附卡无法取景时仅显示独立攻击层', async t => {
    const { done, calls } = run(t, key, undefined);
    await done;
    assert.deepEqual(calls[0], ['fit', 225 * .46 * .85, 225 * .46]);
    assert.deepEqual(calls[1], ['play', true, false]);
    assert.ok(calls.includes('start'));
  });
}

test('手杀预览独立攻击层挂载失败且附卡无效时不显示空白画布', async t => {
  const { done, calls } = run(t, 'mobile:attack', undefined, { failMount: true });
  await assert.rejects(done, /未找到可播放/);
  assert.ok(!calls.includes('start') && !calls.includes('frame'));
});

test('手杀预览取景抛错会释放原生节点并保留错误', async t => {
  const { done } = run(t, 'mobile:special', new Error('取样失败'));
  await assert.rejects(done, /取样失败/);
});

test('手杀预览首帧失败不会通知开始或保留画布引用', async t => {
  const { done, calls } = run(t, 'mobile:special', 30, { failDraw: true });
  await assert.rejects(done, /读取帧失败/);
  assert.deepEqual(calls.slice(2), ['frame', 'release', 'stop', 'dispose']);
});
