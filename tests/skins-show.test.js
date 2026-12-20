import test from 'node:test';
import assert from 'node:assert/strict';
import { showCatalogue, enumerateShow, usableShowRow } from '../src/plugins/skins/local-show.js';

test('hide invalid wardrobe entries without dropping real unowned previews', () => {
  const suit = parts => ({ type: 2, data: { AvatarItemIDList: parts } });
  const item = name => ({ type: 3, data: { BaseID: 300201, Count: 0, baseInfo: { name } } });
  const rows = [null, suit([]), suit([3051609]), suit([0]), item(' 敬请期待… '),
    { type: 0, data: ['30516'] }, suit([300201, 400201, 500201]), item('得昌赠刀'), { type: 0, data: ['123'] }];
  assert.deepEqual(rows.filter(usableShowRow), rows.slice(-3));
});
import { cleanPreferences, syncPluginStorageKey, ACCOUNT_SYNC_KEYS } from '../src/shared/sync-preferences.js';

test('wardrobe only extends native enumeration, preferring permanent and preserving inventory', () => {
  const rows = [[300103, 14], [300105, 14], [300205, 14], [1450501, 36, '123;1']];
  const groups = showCatalogue({ root: { goodslist: { goods: rows.map(([ID, TypeID, usedeffect]) => ({ ID, TypeID, usedeffect })) } } },
    { encodeByIdAndNum(id, count) { this.BaseID = id; this.Count = count; this.baseInfo = { TypeID: rows.find(r => r[0] === id)[1], isForeverProp: id % 100 === 5 }; } });
  const list = [{ BaseID: 300203 }], goodsManager = { GetGoodsListByType: () => list };
  const skinManager = { GetSkinListBySkinID: () => [] };
  const manager = {
    getMySgxListOnlyoneByType(type) { return goodsManager.GetGoodsListByType(type); },
    GetBagSuitNum() { return [300101, 300201, 3051609].filter(id => this.hasItem(id)).map(id => ({ AvatarItemIDList: [id] })); },
    hasItem: () => false,
    getMySkinShowListByType() { return skinManager.GetSkinListBySkinID(123); },
  };
  const run = (key, action) => enumerateShow(key, manager, { goodsManager, skinManager }, groups, action);
  const items = run('updateOneShowView', () => manager.getMySgxListOnlyoneByType(14));
  assert.deepEqual(items.map(x => x.BaseID), [300203, 300105]);
  assert.equal(items[1].Count, 0);
  assert.equal(goodsManager.GetGoodsListByType(14), list);
  assert.deepEqual(run('updateSuitShowView', () => manager.GetBagSuitNum()).map(s => s.AvatarItemIDList), [[300101], [300201]]);
  assert.deepEqual(manager.GetBagSuitNum(), []);
  assert.equal(run('updateSkinShowView', () => manager.getMySkinShowListByType())[0].BaseID, 1450501);
  assert.deepEqual(skinManager.GetSkinListBySkinID(123), []);
  assert.throws(() => run('updateSuitShowView', () => { throw Error('renderer'); }), /renderer/);
  assert.deepEqual(manager.GetBagSuitNum(), []);
});

test('cloud preferences isolate show IDs by account and exclude malformed slots', () => {
  const pluginSettings = { 'skins:localShow': true, 'skins:show:@': [400101, 300101, 0], 'skins:showOriginals:@': [12300] };
  assert.deepEqual(cleanPreferences({ pluginSettings }), { pluginSettings });
  for (const key of ['skins:show:@', 'skins:showOriginals:@']) {
    assert.ok(ACCOUNT_SYNC_KEYS.includes(key));
    assert.notEqual(syncPluginStorageKey(key, '1'), syncPluginStorageKey(key, '2'));
  }
  for (const ids of [[1, 0, 2], [1, -1, 2], [1, 2], ['1', 2, 3], [0, 2 ** 32, 1]]) {
    assert.deepEqual(cleanPreferences({ pluginSettings: { 'skins:show:@': ids } }).pluginSettings, {});
  }
});
