import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSafeGradient } from '../src/core/themes.js';
import { ResourceScope } from '../src/core/resources.js';
import { schedule } from '../src/shared/panel-session.js';
import plugin from '../src/plugins/themes-flow/index.js';
import { palette } from '../src/plugins/themes-flow/palette.js';
import { simulate, mountPlugin as mount, oldClient, start, lateMount } from './helpers/observed-plugin.js';

const mountPlugin = (t, plugin, setup) => mount(t, plugin, fixture => {
  fixture.settings.set('enabled', true);
  setup?.(fixture);
});

function luminance(hex) {
  return [1, 3, 5].reduce((value, key, index) => {
    const c = parseInt(hex.slice(key, key + 2), 16) / 255;
    return value + [0.2126, 0.7152, 0.0722][index] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }, 0);
}

test('所有战况、两种强度与浅深色下前景对实色和渐变端点均达到 4.5，渐变通过核心校验', t => {
  let minimum = Infinity;
  for (const scheme of ['light', 'dark']) for (const mode of ['own', 'first', 'finale', 'shanhe']) {
    for (const strength of ['soft', 'vivid']) {
      const tokens = palette(mode, scheme, strength, true);
      assert.equal(tokens.motion, '0ms');
      assert.equal(tokens.scheme, undefined);
      const gradients = [tokens.card, tokens.backdrop, tokens.compact];
      assert.ok(gradients.join('').length <= 1200);
      assert.ok(gradients.join('').match(/gradient\(/g).length <= 8);
      assert.ok(gradients.every(isSafeGradient));
      assert.doesNotMatch(gradients.join(''), /url|image-set|animation|[;{}]/i);
      for (const front of ['text', 'muted', 'accent', 'accent2', 'danger']) {
        for (const back of ['bg', 'bg2', 'surface', 'raised']) {
          const a = luminance(tokens[front]), b = luminance(tokens[back]);
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          minimum = Math.min(minimum, ratio);
          assert.ok(ratio >= 4.5, [mode, scheme, strength, front, back, ratio].join(' '));
        }
      }
    }
  }
  t.diagnostic('最低对比度 ' + minimum.toFixed(2) + ' 比 1');
});

test('首次真实击杀与本人回合独立，缺口不推断首杀或残余人数，山河图优先', async t => {
  const f = await mountPlugin(t, plugin);
  const original = f.themes.current;
  assert.equal(f.themes.layers.size, 0);
  start(f);
  f.send('MsgGameTurnNtf', { SeatID: 0, TurnCnt: 1 });
  assert.match(f.host.textContent, /琥珀金锋/);
  f.send('SmsgGamePlayerDead', { SeatID: 2, MurSeatID: 0, IsReset: true });
  assert.equal(f.state.first, false);
  f.send('SmsgGamePlayerDead', { SeatID: 2, MurSeatID: 0 });
  assert.ok(f.state.first);
  assert.match(f.host.textContent, /赤焰残局 · 首杀/);
  f.send('MsgGameTurnNtf', { SeatID: 1, TurnCnt: 1 });
  assert.match(f.host.textContent, /赤焰残局 · 决胜/);
  f.host.querySelector('input[aria-label="决胜残局"]').click();
  assert.equal(f.themes.layers.size, 0);
  f.send('SmsgGamePlayerDead', { SeatID: 3, MurSeatID: 1 });
  assert.equal(f.state.first, false);
  f.send('decodeRogueLikeItemEffectNtf', { ItemID: 2100, error_id: 0 });
  assert.match(f.host.textContent, /青黛水墨/);
  f.send('toolbox:gap', { replayOnly: true });
  assert.match(f.host.textContent, /部分记录缺失/);
  assert.equal(f.themes.layers.size, 0);
  f.send('toolbox:snapshot', { inGame: true, sceneName: 'RogueLikeGameScene' });
  assert.equal(f.themes.layers.size, 1);
  f.send('MsgGameOver');
  assert.deepEqual(f.themes.current, original);
  assert.equal(f.themes.layers.size, 0);
});

test('仅有轮次时由明确公开阶段切换氛围，缺口或发送方向不能激活', async t => {
  const f = await mountPlugin(t, plugin, fixture => { oldClient(fixture); fixture.core.version = '0.6.304'; });
  start(f, 0, [0, 1, 2, 3, 4]);
  f.send('MsgGameTurnNtf', { TurnCnt: 1 });
  assert.equal(f.themes.layers.size, 0);
  const phase = payload => f.native('GsCGamephaseNtf', { Round: 0, ...payload });
  await phase({ SeatID: 0, isSend: true });
  assert.equal(f.themes.layers.size, 0);
  await phase({ SeatID: 0 });
  assert.match(f.host.textContent, /琥珀金锋/);
  f.send('SmsgGamePlayerDead', { SeatID: 4, MurSeatID: 0 });
  assert.match(f.host.textContent, /赤焰残局/);
  await phase({ SeatID: 1 });
  assert.equal(f.themes.layers.size, 0);
  f.send('toolbox:gap', { replayOnly: true });
  await phase({ SeatID: 0 });
  assert.equal(f.themes.layers.size, 0);
});

test('只有部分席位时不误判残局，快照缺席不是出局', () => {
  const f = simulate(plugin);
  start(f, 0, [0, 2]);
  assert.equal(f.state.rosterKnown, false);
  start(f);
  f.send('toolbox:snapshot', { seats: [{ seatId: 0, position: 2, dead: false }] });
  assert.equal(Object.keys(f.state.seats).length, 4);
  f.send('MsgGamePlayCardNtf', { CardList: [1], IsResume: true });
  assert.ok(f.state.partial);
  f.send('SmsgGamePlayerDead', { SeatID: 2, MurSeatID: 1 });
  assert.equal(f.state.first, false);
});

test('连续 100 次切换、浅色换肤和停用时没有残留覆盖，用户选择保持不变', async t => {
  const f = await mountPlugin(t, plugin);
  f.themes.register({ id: 'core.paper', tokens: { scheme: 'light', bg: '#ffffff' } });
  start(f);
  const initial = f.slot.scope.cleanups.length;
  for (let i = 0; i < 100; i++) {
    f.send('MsgGameTurnNtf', { SeatID: i % 2, TurnCnt: 1 });
    assert.equal(f.themes.layers.size, i % 2 ? 0 : 1);
  }
  assert.equal(f.slot.scope.cleanups.length, initial);
  f.send('MsgGameTurnNtf', { SeatID: 0, TurnCnt: 2 });
  f.themes.select('core.paper');
  assert.equal(f.themes.current.tokens.scheme, 'light');
  assert.equal(f.themes.current.tokens.bg, palette('own', 'light', 'soft', true).bg);
  f.button('鲜明').click();
  assert.equal(f.themes.current.tokens.bg, palette('own', 'light', 'vivid', true).bg);
  await f.manager.disable(f.id);
  assert.equal(f.themes.layers.size, 0);
  assert.equal(f.themes.current.id, 'core.paper');
  assert.equal(f.themes.current.tokens.bg, '#ffffff');
});

test('3 秒预览精确回退，动态减少动画，面板关闭与离桌撤销所有定时器', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let motion;
  const f = await mountPlugin(t, plugin, fixture => {
    motion = new fixture.window.EventTarget();
    motion.matches = false;
    fixture.window.matchMedia = () => motion;
  });
  const baseline = f.slot.scope.cleanups.length;
  f.button('本人回合').click();
  for (let i = 0; i < 15; i++) { f.button('山河图').click(); f.button('首杀破局').click(); }
  assert.equal(f.themes.layers.size, 1);
  motion.matches = true;
  motion.dispatchEvent(new f.window.Event('change'));
  assert.equal(f.themes.current.tokens.motion, '0ms');
  t.mock.timers.tick(2999);
  assert.equal(f.themes.layers.size, 1);
  t.mock.timers.tick(1);
  assert.equal(f.themes.layers.size, 0);
  assert.equal(f.slot.scope.cleanups.length, baseline);
  f.button('本人回合').click();
  f.remount();
  assert.equal(f.themes.layers.size, 0);
  f.button('山河图').click();
  f.send('ClientLeavetableRep');
  assert.equal(f.themes.layers.size, 0);
  assert.equal(f.slot.scope.cleanups.length, baseline);
  f.button('首杀破局').click();
  await f.manager.disable(f.id);
  t.mock.timers.tick(5000);
  assert.equal(f.themes.layers.size, 0);
});

test('支持 cancelTimer 的宿主通过自身作用域计时，取消、自然到时和停用均无残留', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const scope = new ResourceScope(), timers = new Set();
  scope.timeout = (fn, ms) => { const handle = setTimeout(fn, ms); timers.add(handle); return handle; };
  scope.cancelTimer = handle => { clearTimeout(handle); timers.delete(handle); };
  let fired = 0;
  const launch = () => schedule({ scope }, () => { fired++; }, 3000);
  const cancel = launch();
  assert.equal(timers.size, 1);
  cancel(); cancel();
  assert.equal(timers.size, 0);
  launch();
  t.mock.timers.tick(3000);
  assert.equal(fired, 1);
  assert.equal(timers.size, 0);
  assert.equal(scope.cleanups.length, 0);
  launch();
  scope.dispose();
  t.mock.timers.tick(3000);
  assert.equal(fired, 1);
  assert.equal(timers.size, 0);
});

test('themes-flow 在 2048 条历史截断后重新挂载会明确提示缺失，换局恢复', t => lateMount(t, plugin));
