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
  assert.equal(layout.current().active, null);
  assert.deepEqual(layout.current().tabs.map(t => [t.channelId, t.accountId, partitionFor(t.id)]),
    [[1, null, ''], [1, null, 'persist:sgs-toolbox-game-' + other]]);
  assert.throws(() => layout.create(7));
  layout.select('primary');
  assert.equal(createTabs(directory, channels, 1).current().active, null);
  assert.deepEqual(createTabs(directory, channels, 1).current().tabs.map(t => [t.id, t.channelId, t.open]),
    [['primary', 1, false], [other, 1, false]]);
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
  layout.restoreAll();
  assert.deepEqual(openIds(layout), ['primary', other]);
  const last = layout.create(3).active;
  layout.select(other);
  layout.move('primary', last, 'after');
  assert.deepEqual(openIds(layout), [other, last, 'primary']);
  assert.equal(layout.current().active, other);
  assert.throws(() => layout.move(other, 'missing', 'after'), /排序位置无效/);
  const restarted = createTabs(directory, channels, 1);
  assert.deepEqual(openIds(restarted), []);
  assert.equal(restarted.current().active, null);
  restarted.restoreAll();
  assert.deepEqual(openIds(restarted), [other, last, 'primary']);
  assert.equal(restarted.current().active, other);
  restarted.close(other);
  assert.equal(restarted.current().active, last);
  restarted.close('primary');
  restarted.close(last);
  assert.equal(restarted.current().active, null);
  const empty = createTabs(directory, channels, 1);
  assert.deepEqual(openIds(empty), []);
  assert.equal(empty.current().active, null);
  assert.deepEqual(empty.select('primary').tabs.find(tab => tab.id === 'primary'), { id: 'primary', channelId: 3, open: true, accountId });
  assert.equal(partitionFor('primary'), '');
  assert.equal(partitionFor(other), 'persist:sgs-toolbox-game-' + other);
});

test('startup always opens start page while keeping profiles recoverable', t => {
  const directory = profile(t);
  const layout = createTabs(directory, channels, 1);
  layout.select('primary');
  const other = layout.create(3).active;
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
  assert.deepEqual(openIds(restarted), []);
  assert.equal(restarted.current().active, null);
  restarted.restoreAll();
  assert.deepEqual(openIds(restarted), ['primary', other]);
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
