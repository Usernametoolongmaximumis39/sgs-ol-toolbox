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

test('retired Feihuo tabs keep their own sessions under the official login without a password link', t => {
  const directory = profile(t), other = 'a'.repeat(32);
  fs.writeFileSync(path.join(directory, 'sgs-toolbox-game-tabs.json'), JSON.stringify({
    version: 2, active: other, tabs: [
      { id: 'primary', channelId: 7, open: false },
      { id: other, channelId: 7, accountId: 'b'.repeat(24), open: true },
    ],
  }));
  const layout = createTabs(directory, channels, 1);
  assert.equal(layout.current().active, other);
  assert.deepEqual(layout.current().tabs.map(t => [t.channelId, t.accountId, partitionFor(t.id)]),
    [[1, null, ''], [1, null, 'persist:sgs-toolbox-game-' + other]]);
  assert.throws(() => layout.create(7));
  layout.select('primary');
  assert.deepEqual(createTabs(directory, channels, 1).current(), layout.current());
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
  assert.equal(layout.current().startupMode, 'restore');
  assert.equal(layout.current().audioMode, 'active');
  assert.deepEqual(openIds(layout), ['primary', other]);
  const last = layout.create(3).active;
  layout.select(other);
  layout.move('primary', last, 'after');
  assert.deepEqual(openIds(layout), [other, last, 'primary']);
  assert.equal(layout.current().active, other);
  assert.throws(() => layout.move(other, 'missing', 'after'), /排序位置无效/);
  const restored = createTabs(directory, channels, 1);
  assert.deepEqual(openIds(restored), [other, last, 'primary']);
  assert.equal(restored.current().active, other);
  restored.close(other);
  assert.equal(restored.current().active, last);
  restored.close('primary');
  restored.close(last);
  assert.equal(restored.current().active, null);
  const empty = createTabs(directory, channels, 1);
  assert.deepEqual(openIds(empty), []);
  assert.equal(empty.current().active, null);
  assert.deepEqual(empty.select('primary').tabs.find(tab => tab.id === 'primary'), { id: 'primary', channelId: 3, open: true, accountId });
  assert.equal(partitionFor('primary'), '');
  assert.equal(partitionFor(other), 'persist:sgs-toolbox-game-' + other);
});

test('blank startup keeps profiles recoverable and only changes the next launch', t => {
  const directory = profile(t);
  const layout = createTabs(directory, channels, 1);
  const other = layout.create(3).active;
  layout.setStartupMode('blank');
  assert.deepEqual(openIds(layout), ['primary', other]);
  const blank = createTabs(directory, channels, 1);
  assert.deepEqual(openIds(blank), []);
  assert.equal(blank.current().active, null);
  assert.equal(blank.current().tabs.length, 2);
  blank.select(other);
  assert.throws(() => blank.move(other, 'primary', 'before'), /排序位置无效/);
  assert.throws(() => blank.setStartupMode('unknown'), /启动方式无效/);
  blank.setStartupMode('restore');
  const restored = createTabs(directory, channels, 1);
  assert.deepEqual(openIds(restored), [other]);
  assert.equal(restored.current().active, other);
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
  assert.equal(restarted.current().active, original);
  assert.deepEqual(openIds(restarted), ['primary', original, otherChannel]);
  assert.ok(!restarted.current().tabs.some(tab => tab.id === empty));
  assert.equal(restarted.forAccount(1, savedId).id, original);
});
