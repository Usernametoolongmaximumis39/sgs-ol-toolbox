import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { installBackgroundGuide } from '../src/ui/background-guide.js';
import { intents } from '../src/ui/studio/search-intent.js';

test('background position questions open the framing disclosure without hijacking playback, global or sensitive queries', () => {
  for (const query of ['背景位置', '微调', '背景被武将挡住了', '微調背景', '背景缩放', '壁纸往下移']) {
    assert.deepEqual(intents(query, () => []), [{ kind: 'plugin', id: 'backgrounds', framing: true }]);
  }
  assert.equal(intents('动态背景', () => [])[0].key, 'backgrounds.mode');
  assert.equal(intents('全局背景', () => [])[0].key, 'backgrounds.global');
  assert.equal(intents('删除背景微调数据', () => [])[0].kind, 'sensitive');
});

test('one discovery hint for an existing table, no repeats on skill recovery or stale actions on another picture', t => {
  const scope = new ResourceScope(), saved = new Map(), notices = [];
  t.after(() => scope.dispose());
  let change, timer, clicks = 0;
  const backgrounds = {
    subscribe(fn) { change = fn; return () => { change = undefined; }; },
    currentHistoryId: 'skin:1', framing: {}, isActive: () => true,
    binding: { applied: true, global: true, scene: {} },
  };
  const manager = { slots: new Map([['backgrounds', { module: { manifest: { version: '0.2.31' } } }]]) };
  const settings = { get: k => saved.get(k), set: (k,v) => saved.set(k,v) };
  const win = { setTimeout(fn) { timer = fn; }, clearTimeout() { timer = null; }, document: { querySelector: () => null } };
  const shell = { shadow: win.document, canShowPlugin: () => true,
    notify(message, options) {
      const notice = { message, options };
      notices.push(notice);
      return () => { notice.closed = true; };
    },
    showPlugin() { clicks++; return { getAttribute: () => 'true', closest: () => null }; },
  };
  const install = () => installBackgroundGuide({ backgrounds, manager, shell, settings, scope, window: win, suggestions: () => true });
  const flush = () => { const fn = timer; timer = null; fn?.(); };
  install();
  flush();
  assert.equal(notices.length, 0);
  backgrounds.binding.global = false;
  change();
  backgrounds.binding.yielded = true;
  flush();
  assert.equal(notices.length, 0);
  backgrounds.binding.yielded = false;
  change(); flush();
  assert.equal(notices.length, 1);
  change(); flush();
  assert.equal(notices.length, 1);
  backgrounds.currentHistoryId = 'skin:2';
  change('picked'); flush();
  assert.equal(notices.length, 2);
  assert.equal(notices[0].closed, true);
  notices[0].options.onClick();
  assert.equal(clicks, 0);
  notices[1].options.onClick();
  assert.equal(clicks, 1);
  change('framing'); flush();
  assert.equal(notices[1].closed, true);
  assert.equal(notices.length, 2);
  install(); flush();
  assert.equal(notices.length, 2);
  scope.dispose();
  assert.equal(change, undefined);
});
