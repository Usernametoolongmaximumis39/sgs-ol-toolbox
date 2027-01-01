import assert from 'node:assert/strict';
import test from 'node:test';
import { scheduledSkins, undatedSkins } from '../src/shared/upcoming-skins.js';

const now = Date.parse('2026-12-16T15:00:00+08:00');
const duration = '20261219T000000,20261231T235959';
const futureSkin = { name: '雾隐狸颜*清河公主', skinID: 49805, baseID: 6197509, skinlevel: '0,3',
  SellTime: '20261218T150000;20301231T235959' };
const unlisted = { a: 6200009, b: '力撼天地*神典韦', TypeID: 36, PicID: 22901, usedeffect: '22901',
  period: 315360000, PropPosID: 4, returngoods: '0' };

test('皮肤首发只看图鉴，重复取最早，过去或无日期的旧版、显式隐藏、经典形象与无效档期不补入', () => {
  const config = { root: { manu: { item: [
    { ...futureSkin, SellTime: duration }, futureSkin,
    { ...futureSkin, skinID: 30001, SellTime: '20261216T150000;20301231T235959' },
    { ...futureSkin, skinID: 30001 }, { ...futureSkin, skinID: 30002 }, { skinID: 30002 },
    { ...futureSkin, skinID: 30003, name: '测试皮肤*清河公主' },
    { ...futureSkin, skinID: 30004, SellTime: '20270230;20301231' },
    { ...futureSkin, skinID: 30005, SellTime: '20990101;20991231' },
    { ...futureSkin, skinID: 30006, SellTime: '20261223;20261220' },
    { ...futureSkin, skinID: 30007 }, { ...futureSkin, skinID: 30000 },
    { ...futureSkin, skinID: 30008, SellTime: '', UpdateTime: '2;20261218T150000;0' },
  ] }, abbreviation: { field: [{ Long: 'skinID', Short: 'id' }, { Long: 'hidefornormal', Short: 'hide' }] } },
  generalskin: { items: { item: [{ id: 30007, hide: '1' }] } } };
  const copy = structuredClone(config);
  assert.equal(scheduledSkins(null, now), null);
  assert.equal(scheduledSkins({ root: { manu: { item: [] } } }, now), null);
  const start = Date.parse('2026-12-18T15:00:00+08:00');
  assert.deepEqual(scheduledSkins(config, now), [
    { name: futureSkin.name, skinId: 49805, baseId: 6197509, quality: '传说', start, end: null },
  ]);
  assert.deepEqual(scheduledSkins(config, start), []);
  assert.deepEqual(config, copy);
});

test('未排期皮肤按道具和使用效果交叉核对，排除返场、体验、旧图鉴、动态水晶及不匹配项', () => {
  const config = { root: { manu: { item: [futureSkin, { skinID: 22601 }] } },
    generalskin: { items: { item: [{ a: 22602 }] } } };
  const goods = [];
  const table = { root: { abbreviation: { field: [{ Short: 'a', Long: 'ID' }, { Short: 'b', Long: 'name' }] },
    goodslist: { goods } } };
  const other = (id, extra) => ({ ...unlisted, a: 7000000 + id, PicID: id, usedeffect: String(id), ...extra });
  goods.push(unlisted, { ...unlisted, a: 6200008 }, other(22601), other(22602), other(49805),
    other(22603, { usedeffect: '22602' }), other(22604, { period: 86400 }), other(22605, { shoppresent: 2 }),
    other(22606, { b: '预留*曹操' }), other(22607, { TypeID: 124 }), other(22608, { clientControl: 1 }),
    other(22609, { SellTime: '2;20191216T120000;20211231T235959' }), other(22610, { PropPosID: 0 }),
    { a: 7074701, b: unlisted.b, TypeID: 124, usedeffect: '22901' });
  const copy = structuredClone([config, table]);
  const clues = undatedSkins(config, table);
  assert.deepEqual(clues, [{ skinId: 22901, name: unlisted.b, baseId: 6200009, crystal: true }]);
  assert.deepEqual([config, table], copy);

  // Once a skin gets its own catalogue entry it must never reappear as undated.
  config.root.manu.item.push({ ...futureSkin, name: unlisted.b, skinID: 22901, baseID: 6200009 });
  assert.deepEqual(undatedSkins(config, table), []);
  const scheduled = scheduledSkins(config, now).filter(row => row.skinId === 22901);
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].start, Date.parse('2026-12-18T15:00:00+08:00'));
  assert.deepEqual(scheduledSkins(config, scheduled[0].start), []);
  assert.deepEqual(undatedSkins(config, table), []);
  assert.equal(clues[0].start, undefined);
});

test('图鉴或道具表缺失不生成前瞻，展示表被清空仍按缩写字段核对道具和水晶', () => {
  const aliases = Object.keys(unlisted).map((key, i) => ({ Long: ({ a: 'ID', b: 'name' })[key] || key, Short: 'p' + i }));
  const encode = row => Object.fromEntries(Object.keys(unlisted).map((key, i) => ['p' + i, row[key]]));
  const config = { root: { manu: { item: { skinID: 49805 } } }, generalskin: { items: { item: [] } } };
  const other = { ...unlisted, a: 6200020, b: '春日＊郭嘉', PicID: 30301, usedeffect: '30301' };
  const root = { abbreviation: { field: aliases }, goodslist: { goods: [
    encode(unlisted), encode(other), encode({ ...unlisted, a: 7074701, TypeID: 124 }),
  ] } };
  assert.equal(undatedSkins(null, root), null);
  assert.equal(undatedSkins({ root: { manu: { item: [{}] } } }, root), null);
  assert.equal(undatedSkins(config, null), null);
  assert.equal(undatedSkins(config, { goodslist: { goods: [] } }), null);
  assert.deepEqual(undatedSkins(config, root), [
    { skinId: 30301, name: '春日*郭嘉', baseId: other.a, crystal: false },
    { skinId: 22901, name: unlisted.b, baseId: unlisted.a, crystal: true },
  ]);

  // A dated listing for either skin rules it out, regardless of row order.
  const dated = row => ({ ...encode(row), SellTime: '2;20191216T120000;20211231T235959' });
  root.goodslist.goods.unshift(dated({ ...other, a: 6100000 }));
  root.goodslist.goods.push(dated({ ...unlisted, a: 6100001 }));
  assert.deepEqual(undatedSkins(config, root), []);
});
