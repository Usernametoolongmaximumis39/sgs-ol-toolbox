import assert from 'node:assert/strict';
import test from 'node:test';
import { officialPluginIds } from '../src/market/official.js';
import { nativeCapabilities, nativePermissionsFor } from '../src/shared/native-permissions.js';
import { validPluginPermissions } from '../src/shared/plugin-permissions.js';
import { pluginReleases } from '../tools/plugin-releases.mjs';
import history from '../tools/plugin-trust-history.json' with { type: 'json' };

// Only identifiers from the build inventories are needed here. Never import
// or execute the plugins when loading the policy or checking its coverage.
const known = [...new Set([...officialPluginIds, ...pluginReleases.map(row => row.id),
  ...Object.values(history).flatMap(group => Object.keys(group))])];
const names = Object.keys(nativeCapabilities);

test('every maintained or previously issued native plugin has a frozen, ordered profile', () => {
  assert.equal(officialPluginIds.length, 24);
  assert.equal(known.length, 28);
  for (const id of known) {
    const profile = nativePermissionsFor(id);
    assert.ok(Object.isFrozen(profile), id);
    assert.ok(profile.length > 1, id + ' is missing its capability review');
    assert.equal(profile[0], 'page', id);
    assert.deepEqual(profile, names.filter(key => profile.includes(key)), id);
    assert.throws(() => profile.push('network'), TypeError);
  }
  for (const id of ['example.unknown', 'CARDS', 'cards ', 'constructor', '__proto__', null, undefined, ['cards']]) {
    const profile = nativePermissionsFor(id);
    assert.deepEqual(profile, ['page']);
    assert.ok(Object.isFrozen(profile));
  }
});

test('native disclosures have immutable labels and do not expand the isolated API', () => {
  assert.deepEqual(names, ['page', 'panel', 'storage', 'events', 'account', 'game', 'actions', 'spend', 'network',
    'upload', 'files', 'clipboard', 'audio', 'notify', 'appearance', 'input', 'navigation']);
  assert.ok(Object.isFrozen(nativeCapabilities));
  assert.match(nativeCapabilities.page[1], /不受隔离沙箱限制/);
  for (const [name, entry] of Object.entries(nativeCapabilities)) {
    assert.ok(Object.isFrozen(entry), name);
    assert.equal(entry.length, 2);
    for (const text of entry) assert.match(text, /[\u4e00-\u9fff]/);
    assert.equal(validPluginPermissions([name]), ['panel', 'storage', 'events'].includes(name), name);
  }
});

test('review sensitive uses explicitly, including standalone plugins and optional features', () => {
  const sets = {
    spend: ['daily-rewards', 'seckill', 'gaizhu', 'poker-lobby', 'recharge', 'shanhetu', 'shanhe-run'],
    upload: ['match-study', 'social', 'player-info', 'daily-rewards', 'poker-lobby', 'appearances', 'ledger', 'studio'],
    files: ['social', 'backgrounds', 'skins', 'poker-lobby', 'baisheng', 'appearances', 'ledger', 'battle-chronicle', 'caster-overlay', 'shanhe-run'],
    clipboard: ['daily-rewards', 'gaizhu', 'poker-lobby', 'shanhetu', 'battle-chronicle', 'caster-overlay', 'studio', 'taoyuan'],
    audio: ['social', 'audio-schemes', 'effects', 'skins', 'poker-lobby', 'focus-cockpit'],
    navigation: ['shanhetu', 'stargazing', 'appearances', 'studio', 'taoyuan'],
  };
  for (const [capability, expected] of Object.entries(sets)) {
    const ids = known.filter(id => nativePermissionsFor(id).includes(capability));
    assert.deepEqual(ids.sort(), expected.sort(), capability);
  }
  assert.deepEqual(nativePermissionsFor('card-styles-extra'), ['page', 'network', 'appearance']);
  assert.deepEqual(nativePermissionsFor('audio-schemes'), ['page', 'network', 'audio']);
  assert.deepEqual(nativePermissionsFor('skill-sandbox'), ['page', 'panel', 'events', 'game', 'input']);
  for (const id of known) {
    const profile = nativePermissionsFor(id);
    if (profile.includes('upload')) assert.ok(profile.includes('network'), id);
    if (profile.includes('spend')) assert.ok(profile.includes('actions'), id);
  }
});
