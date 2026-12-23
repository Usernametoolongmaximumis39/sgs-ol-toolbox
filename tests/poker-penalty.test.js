import test from 'node:test';
import assert from 'node:assert/strict';
import { mountPokerPenalty, pokerPenalty } from '../src/plugins/poker-lobby/penalty.js';

test('mode 175 uses server seconds and clears the centered native-style countdown on expiry', () => {
  let seconds = 3661, refresh;
  const nodes = [], cleanup = [];
  const scene = {
    startBtn: { x: 10, y: 100, width: 180 }, punishGap: 70, ttManager: { CurrentTTType: 4 },
    tmManager: { GetPunishLeftTime(mode, type) { assert.equal(mode, 175); assert.equal(type, 4); return seconds; } },
    addChild(node) { nodes.push(node); return node; }, punishTImeTxt: { alpha: 1 },
  };
  const Text = class {
    get textWidth() { return this.text.length * 10; }
    pos(x,y) { Object.assign(this,{x,y}); }
    destroy() { this.destroyed = true; }
  };
  mountPokerPenalty({ add(fn) { cleanup.push(fn); }, interval(fn) { refresh = fn; } },
    scene, { Text }, () => true, { automaticPhase: 'idle' });
  assert.equal(nodes.map(n => n.text).join(''), '禁赛时间：01小时01分钟01秒');
  assert.equal((nodes[0].x + nodes[1].x + nodes[1].textWidth) / 2, 100);
  assert.equal(nodes[1].y, 170);
  seconds = 3;
  refresh();
  assert.equal(nodes[1].text, '00小时00分钟03秒');
  seconds = 0;
  refresh();
  assert.ok(nodes.every(n => !n.visible));
  cleanup.reverse().forEach(fn => fn());
  assert.equal(scene.punishTImeTxt.alpha, 1);
  scene.tmManager = { PunishLeftTime: 120 };
  assert.equal(pokerPenalty(scene), '');
  scene.selectedVO = { ModeID: 175 };
  assert.equal(pokerPenalty(scene), '禁赛时间：00小时02分钟00秒');
});
