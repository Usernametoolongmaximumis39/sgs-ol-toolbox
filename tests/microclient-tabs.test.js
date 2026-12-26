import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTabs, partitionFor } from '../microclient/tabs-state.cjs';

const channels = [{ id: 1 }, { id: 3 }];
const openIds = layout => layout.current().tabs.filter(tab => tab.open).map(tab => tab.id);

function profile(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sgs-microclient-tabs-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('retired Feihuo tabs discard unlinked history under the official login without a password link', t => {
  const directory = profile(t), other = 'a'.repeat(32);
  fs.writeFileSync(path.join(directory, 'sgs-toolbox-game-tabs.json'), JSON.stringify({
    version: 2, active: other, tabs: [
      { id: 'primary', channelId: 7, open: false },
      { id: other, channelId: 7, accountId: 'b'.repeat(24), open: true },
    ],
  }));
  const layout = createTabs(directory, channels, 1);
  assert.equal(layout.current().active, null);
  assert.deepEqual(layout.current().tabs.map(t => [t.channelId, t.accountId, partitionFor(t.id)]),
    [[1, null, '']]);
  assert.throws(() => layout.create(7));
  layout.select('primary');
  assert.equal(createTabs(directory, channels, 1).current().active, null);
  assert.deepEqual(createTabs(directory, channels, 1).current().tabs.map(t => [t.id, t.channelId, t.open]),
    [['primary', 1, false]]);
});

test('a legacy session keeps account links and partitions when reordered, closed and restored', t => {
  const directory = profile(t);
  const other = 'a'.repeat(32);
  const accountId = 'b'.repeat(24);
  fs.writeFileSync(path.join(directory, 'sgs-toolbox-game-tabs.json'), JSON.stringify({
    version: 1, active: other, audioMode: 'active', tabs: [
      { id: 'primary', channelId: 3, accountId }, { id: other, channelId: 1, open: true },
    ],
  }));
  const layout = createTabs(directory, channels, 1);
  assert.equal(layout.current().startupMode, 'blank');
  assert.equal(layout.current().audioMode, 'active');
  assert.deepEqual(openIds(layout), []);
  layout.select('primary');
  const fresh = layout.create(1).active;
  assert.notEqual(fresh, other);
  layout.setStartupMode('restore');
  assert.deepEqual(openIds(layout), ['primary', fresh]);
  const last = layout.create(3).active;
  layout.select(fresh);
  layout.move('primary', last, 'after');
  assert.deepEqual(openIds(layout), [fresh, last, 'primary']);
  assert.equal(layout.current().active, fresh);
  assert.throws(() => layout.move(fresh, 'missing', 'after'), /排序位置无效/);
  const restarted = createTabs(directory, channels, 1);
  assert.equal(restarted.current().startupMode, 'restore');
  assert.deepEqual(openIds(restarted), [fresh, last, 'primary']);
  assert.equal(restarted.current().active, fresh);
  restarted.close(fresh);
  assert.equal(restarted.current().active, last);
  restarted.close('primary');
  restarted.close(last);
  assert.equal(restarted.current().active, null);
  const empty = createTabs(directory, channels, 1);
  assert.deepEqual(openIds(empty), []);
  assert.equal(empty.current().active, null);
  assert.deepEqual(empty.select('primary').tabs.find(tab => tab.id === 'primary'), { id: 'primary', channelId: 3, open: true, accountId });
  assert.equal(partitionFor('primary'), '');
  assert.equal(partitionFor(fresh), 'persist:sgs-toolbox-game-' + fresh);
});

test('startup defaults to the start page and restores only the explicit open set when selected', t => {
  const directory = profile(t);
  const layout = createTabs(directory, channels, 1);
  layout.select('primary');
  const other = layout.create(3).active;
  layout.link(other, 'c'.repeat(24));
  assert.deepEqual(openIds(layout), ['primary', other]);
  const next = createTabs(directory, channels, 1);
  assert.deepEqual(openIds(next), []);
  assert.equal(next.current().active, null);
  assert.equal(next.current().tabs.length, 2);
  next.select(other);
  assert.throws(() => next.move(other, 'primary', 'before'), /排序位置无效/);
  assert.throws(() => next.setStartupMode('unknown'), /启动方式无效/);
  next.setStartupMode('restore');
  const restarted = createTabs(directory, channels, 1);
  assert.deepEqual(openIds(restarted), [other]);
  assert.equal(restarted.current().active, other);
  assert.equal(restarted.restoreAll, undefined);
  assert.deepEqual(openIds(restarted), [other]);
  assert.equal(restarted.current().active, other);
});

test('preferences and unlink on an empty start page cannot revive closed tabs', t => {
  const directory = profile(t);
  const make = () => createTabs(directory, [...channels, { id: 5 }, { id: 9 }, { id: 'vivo' }], 1);
  const layout = make();
  const partner = layout.create(3).active;
  const old = layout.create(1).active;
  layout.close(old);
  const b = layout.create(9).active;
  const k = layout.create(5).active;
  const mobile = layout.create('vivo').active;
  layout.link(partner, 'a'.repeat(24));
  layout.move(b, partner, 'before');
  layout.select(k);
  const next = make();
  assert.deepEqual(openIds(next), []);
  assert.equal(next.lastSession, undefined);
  assert.ok(!next.current().tabs.some(t => [b,k,old,mobile].includes(t.id)));
  next.setAudioMode('muted');
  next.setAutoSave(3, false);
  next.unlink(3, 'a'.repeat(24));
  assert.equal(next.autoSave(1), true);
  next.setAutoSave(9, false);
  assert.throws(() => next.setAutoSave(7, true));
  assert.throws(() => next.setAutoSave(3, 'false'));
  const manual = make();
  assert.equal(manual.autoSave(3), false);
  assert.equal(manual.current().audioMode, 'muted');
  assert.equal(manual.forAccount(3, 'a'.repeat(24)), undefined);
  assert.equal(manual.autoSave(9), false);
  assert.deepEqual(openIds(manual), []);
  const fromStart = make();
  fromStart.setStartupMode('restore');
  assert.equal(fromStart.current().active, null);
  const auto = make();
  assert.deepEqual(openIds(auto), []);
  assert.equal(auto.current().active, null);
  assert.equal(make().current().startupMode, 'restore');
});

test('an Android last selection falls back to the first open PC tab, never a closed profile', t => {
  const directory = profile(t);
  const make = () => createTabs(directory, [...channels, { id: 'xiaomi' }], 1);
  const layout = make();
  layout.setStartupMode('restore');
  assert.deepEqual(openIds(make()), []);
  const first = layout.create(3).active;
  layout.create('xiaomi');
  const restored = make();
  assert.deepEqual(openIds(restored), [first]);
  assert.equal(restored.current().active, first);
  restored.close(first);
  restored.create('xiaomi');
  assert.equal(make().current().active, null);
});

test('account launch reuses the open tab after a manual account switch left another profile closed', t => {
  const directory = profile(t);
  const saved = 'c'.repeat(24);
  const layout = createTabs(directory, channels, 1);
  layout.setStartupMode('restore');
  layout.select('primary');
  layout.link('primary', saved);
  layout.close('primary');
  const current = layout.create(1).active;
  layout.link(current, 'b'.repeat(24));
  layout.link(current, saved);
  assert.equal(layout.forAccount(1, saved).id, current);
  const restarted = createTabs(directory, channels, 1);
  assert.equal(restarted.forAccount(1, saved).id, current);
  restarted.close(current);
  assert.equal(restarted.forAccount(1, saved).id, 'primary');
});

test('account reuse opens the original channel profile and retires a new empty tab in one write', t => {
  const directory = profile(t);
  const savedId = 'c'.repeat(24);
  const layout = createTabs(directory, channels, 1);
  const original = layout.create(1).active;
  layout.link(original, savedId);
  layout.close(original);
  const otherChannel = layout.create(3).active;
  layout.link(otherChannel, savedId);
  const empty = layout.create(1).active;

  assert.equal(layout.forAccount(1, savedId).id, original);
  assert.equal(layout.forAccount(3, savedId).id, otherChannel);
  layout.reuse(empty, original, { activate: true, discard: true });
  const restarted = createTabs(directory, channels, 1);
  assert.equal(restarted.current().active, null);
  assert.deepEqual(openIds(restarted), []);
  assert.ok(!restarted.current().tabs.some(tab => tab.id === empty));
  assert.equal(restarted.forAccount(1, savedId).id, original);
});
