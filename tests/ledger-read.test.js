import assert from 'node:assert/strict';
import test from 'node:test';
import { Settings } from '../src/core/storage.js';
import { ResourceScope } from '../src/core/resources.js';
import { createController } from '../src/plugins/ledger/controller.js';

const gold = 100016, jade = 21223901;
const key = (account = 'A', id = gold) => 'ledger:threshold:' + account + ':' + id;
function setup(t, { denied = [], initial = 420, previous = 500, oldCore = false } = {}) {
  const locked = new Set(denied);
  const saved = new Map([
    [key(), JSON.stringify(initial)], [key('B'), '0'], [key('A', jade), '0.1'],
    ['ledger:balance:A', JSON.stringify({ [gold]: { count: previous, at: Date.now(), basis: 'all-yuanbao' } })],
  ]);
  const settings = new Settings({
    getItem(k) {
      if (locked.has(k)) throw new DOMException('test', 'SecurityError');
      return saved.get(k) ?? null;
    },
    setItem(k, v) { saved.set(k, v); },
  }, 'ledger:');
  if (oldCore) {
    const read = settings.get.bind(settings);
    settings.get = (k, fallback) => read(k, fallback);
  }
  let owner = 'A', tick;
  const scope = new ResourceScope(), warnings = [];
  scope.interval = fn => { tick = fn; };
  const ctx = {
    settings, scope, window: {}, notify: text => warnings.push(text),
    game: {
      getSelf: () => ({ YuanBao: 500, BindYuanBao: 0, FreeLimitYuanBaoNum: 0 }),
      getConfigData: () => ({ root: { goodslist: { goods: [{ ID: jade, name: '传世玉玺' }] } } }),
    },
    native: {
      account: () => ({ id: owner }), observe() {},
      manager: () => ({ selfBagFinished: true, goodsList: [], GetGoodsNumByBaseID: () => 0 }),
    },
  };
  const controller = createController(ctx, { store: { list: async () => [] } });
  t.after(() => scope.dispose());
  const row = (id = gold) => controller.summary().items.find(entry => entry.ID === id);
  return {
    saved, locked, warnings, controller, tick, row,
    switchTo(id) { owner = id; tick(); },
    state(id) { const r = row(id); return [r.threshold, r.thresholdUnavailable]; },
  };
}

test('首次拒读不会拿默认值误发预警，恢复后以实际配置判断一次', t => {
  const f = setup(t, { denied: [key()], previous: 10500 });
  assert.deepEqual(f.state(), [null, true]);
  assert.deepEqual(f.state(jade), [0.1, false]);
  assert.deepEqual(f.warnings, []);
  f.tick();
  let redraws = 0;
  f.controller.subscribe(() => redraws++);
  f.tick();
  assert.equal(redraws, 0, '故障持续时不应重复重绘');
  f.locked.clear(); f.tick();
  assert.equal(redraws, 1, '权限恢复不依赖新流水');
  assert.deepEqual(f.state(), [420, false]);
  assert.equal(f.warnings.length, 1);
  assert.match(f.warnings[0], /阈值 420/);
  f.tick();
  assert.equal(f.warnings.length, 1);
});

test('只有本次登录可复用确认值，切号不得跨用，键删除恢复原默认值', t => {
  const f = setup(t);
  assert.deepEqual(f.state(), [420, false]);
  f.locked.add(key()); f.locked.add(key('A', jade));
  assert.deepEqual(f.state(), [420, true]);
  assert.deepEqual(f.state(jade), [0.1, true]);
  f.switchTo('B');
  assert.deepEqual(f.state(), [0, false]);
  f.locked.add(key('B')); f.tick();
  assert.deepEqual(f.state(), [0, true]);
  assert.equal(f.controller.readThreshold(gold, 'A'), null);
  f.switchTo('A');
  assert.deepEqual(f.state(), [null, true]);
  f.locked.clear(); f.tick();
  assert.deepEqual(f.state(), [420, false]);
  f.saved.delete(key()); f.tick();
  assert.deepEqual(f.state(), [5000, false]);
  assert.equal(f.saved.has(key()), false);
});

test('保存成功但读取被拒时显示新确认值，暂停提醒直到恢复', t => {
  const f = setup(t, { initial: 0, previous: 10500 });
  f.locked.add(key());
  assert.deepEqual(f.state(), [0, true]);
  assert.equal(f.controller.setThreshold(gold, 200), true);
  assert.deepEqual(f.state(), [200, true]);
  assert.equal(f.saved.get(key()), '200');
  assert.equal(f.warnings.length, 0);
  f.saved.set(key(), '0');
  f.locked.clear(); f.tick();
  assert.deepEqual(f.state(), [0, false]);
  assert.equal(f.warnings.length, 0);
});

test('无效或破损数据不自动写回、不拿默认值误报，正常旧核心仍兼容', t => {
  const f = setup(t, { initial: 0, previous: 10500 });
  for (const invalid of ['{', 'null', 'false', '-2', '1.2', '{}', '"文字"']) {
    f.saved.set(key(), invalid); f.tick();
    assert.deepEqual(f.state(), [0, true]);
    assert.equal(f.saved.get(key()), invalid);
    assert.equal(f.warnings.length, 0);
  }
  const legacy = setup(t, { oldCore: true, initial: 0 });
  assert.deepEqual(legacy.state(), [0, false]);
  assert.equal(legacy.controller.setThreshold(gold, 677), true);
  assert.deepEqual(legacy.state(), [677, false]);
  legacy.saved.delete(key());
  assert.deepEqual(legacy.state(), [5000, false]);
});
