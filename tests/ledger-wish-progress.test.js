import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { originalFrame } from './helpers/native-original-frame.js';
import { createWishProgress } from '../src/plugins/ledger/wish-progress/native.js';

function fixture(t, cached = true) {
  let now = 100000, scanned = 0, proxies = 0, themed = 0;
  t.mock.method(Date, 'now', () => now);
  const scope = new ResourceScope(), stage = { _children: [{ get proBar() { scanned++; } }] };
  t.after(() => scope.dispose());
  const windows = new Map(), events = new Map();
  const dispatcher = {
    _events: { OPEN_WINDOW: { caller: { WindowInstanceDict: { getStringKey: name => windows.get(name) } } } },
    on(type, caller, fn) { events.set(type, fn); }, off(type) { events.delete(type); },
  };
  const handlers = {};
  const proxy = { get _events() { proxies++; return handlers; } };
  const ctx = { scope, game: { getSelf: () => ({ ClientId: 1 }), getServerProxy: () => proxy,
    getDispatcher: () => cached ? dispatcher : null },
    window: { Laya: { stage, Event: { UNDISPLAY: 'undisplay' } } },
    ui: { nativeTheme: { bind() { themed++; return () => themed--; } } },
    reportError(e) { throw e; } };
  const capture = originalFrame(ctx), progress = createWishProgress(ctx);
  const tick = () => { now += 1100; progress.tick(); };
  const view = () => ({
    parent: stage, vo: { RoundID: 1 }, proBar: { LabelField: { text: '原生' }, height: 20 },
    updateGeneralItem() {}, updateProgress() {}, Reset() {}, Clear() {}, Remove() {},
    on(type, caller, fn) { this.listener = fn; },
    off(type, caller, fn) { if (fn === this.listener) this.listener = null; },
  });
  return { ctx, windows, handlers, events, scope, stage, tick, view, progress, capture,
    counts: () => ({ scanned, proxies, themed }) };
}

test('原版截图取最新祈愿文本，保留截图前的进度展示', t => {
  const f = fixture(t), view = f.view(), label = view.proBar.LabelField;
  f.handlers.general = { caller: { GetSelectVoByRound: () => ({ SplitNum: 10 }),
    GetCurUpGeneralDataByRound: () => ({ ratio: 4321, wish_item: 1 }) } };
  f.windows.set('GeneralWishWindow', view);
  f.tick();
  assert.equal(label.text, '4.321/10');
  f.capture(() => assert.equal(label.text, '原生'));
  label.text = '新进度'; f.tick();
  f.capture(() => assert.equal(label.text, '新进度'));
  assert.equal(label.text, '4.321/10');
});

test('祈愿只查已知窗口缓存，未打开时不遍历舞台和协议，回包与管理器更换均不串用基线', async t => {
  const f = fixture(t);
  for (let i = 0; i < 100; i++) f.tick();
  assert.deepEqual(f.counts(), { scanned: 0, proxies: 0, themed: 0 });
  const owner = { ratio: 5000, GetSelectVoByRound: () => ({ SplitNum: 10 }),
    GetCurUpGeneralDataByRound() { return { ratio: this.ratio, wish_item: 1 }; },
    OnSendDrawUpGeneralReq() {}, onServerGeneralWishPoolDataResp() {}, onServerDrawGeneralWishResp() {} };
  const original = owner.onServerGeneralWishPoolDataResp;
  const pool = { caller: owner, method: original };
  const result = { caller: owner, method: owner.onServerDrawGeneralWishResp };
  f.handlers.draw = [pool, result];
  const v = f.view(), label = v.proBar.LabelField;
  f.windows.set('GeneralWishWindow', v);
  f.events.get('OPENED_WINDOW')({ WindowName: 'GeneralWishWindow' });
  f.events.get('UPDATE_WINDOW')('GeneralWishWindow');
  await Promise.resolve();
  assert.deepEqual(f.counts(), { scanned: 0, proxies: 1, themed: 1 });
  assert.equal(label.text, '5.000/10');
  const patched = v.updateProgress;
  f.tick();
  assert.equal(v.updateProgress, patched);
  const response = ProtoObj => ({ Protocol: { Data: { ProtoObj } } });
  owner.OnSendDrawUpGeneralReq(1, 1);
  owner.ratio += 500;
  pool.method.call(owner, response({ list: [{ round: 1 }] }));
  result.method.call(owner, response({ result: 0 }));
  assert.equal(label.text, '5.500/10（+0.500）');
  const next = { ...owner, ratio: 8000, OnSendDrawUpGeneralReq() {}, onServerGeneralWishPoolDataResp() {}, onServerDrawGeneralWishResp() {} };
  f.handlers.draw = { caller: next, method: next.onServerGeneralWishPoolDataResp };
  f.tick();
  assert.equal(pool.method, original);
  assert.equal(owner.onServerGeneralWishPoolDataResp, original);
  assert.equal(label.text, '8.000/10');
  f.ctx.window.Laya.stage = null;
  f.tick();
  assert.equal(label.text, '原生');
  assert.equal(f.counts().themed, 0);
  f.scope.dispose();
  assert.equal(f.events.size, 0);
});

test('招募窗口只缓存 SkinOpenWindow，切换心愿子页时及时恢复旧标签并显示新进度', async t => {
  const f = fixture(t);
  const host = { parent: f.stage };
  const general = { ...f.view(), parent: host };
  const skin = { ...f.view(), parent: host, updateGeneralItem: undefined, updateSkinItem() {} };
  const label = v => v.proBar.LabelField.text;
  for (const kind of ['General', 'Skin']) {
    f.handlers[kind] = { caller: {
      GetSelectVoByRound: () => ({ SplitNum: 10 }),
      ['GetCurUp' + kind + 'DataByRound']: () => ({ ratio: 4321, wish_item: 1 }),
    } };
  }
  const event = 'VIEW_STACK_SELECTED_PAGE_CHANGED';
  const stack = host.viewStack = {
    displayedChild: general,
    on(type, caller, fn) { assert.equal(type, event); this.changed = fn; },
    off(type, caller, fn) { assert.equal(type, event); assert.equal(this.changed, fn); this.changed = null; },
  };
  f.windows.set('SkinOpenWindow', host);
  f.events.get('OPENED_WINDOW')('SkinOpenWindow');
  await Promise.resolve();
  assert.equal(label(general), '4.321/10');
  assert.equal(f.progress.current(1).kind, 'general');
  stack.displayedChild = skin;
  stack.changed();
  await Promise.resolve();
  assert.equal(label(general), '原生');
  assert.equal(label(skin), '43.21%');
  assert.equal(f.progress.current(1).kind, 'skin');
  host.viewStack = { selectedChild: general };
  f.tick();
  assert.equal(stack.changed, null);
  assert.equal(label(general), '4.321/10');
  assert.equal(label(skin), '原生');
  host.visible = false;
  f.tick();
  assert.equal(label(general), '原生');
  assert.equal(f.progress.current(1), null);
  assert.equal(f.counts().scanned, 0);
  assert.equal(f.counts().themed, 0);
  host.visible = true;
  host.viewStack = stack;
  f.tick();
  assert.equal(label(skin), '43.21%');
  f.scope.dispose();
  assert.equal(stack.changed, null);
  assert.equal(label(skin), '原生');
});

test('无窗口缓存时有界查找，复用窗口不叠加包装，关闭时释放无进度数据的窗口', async t => {
  const f = fixture(t, false);
  const baseline = f.scope.cleanups.length;
  for (let i = 0; i < 10; i++) {
    const v = f.view(), original = v.updateProgress;
    f.stage._children = [v];
    f.tick();
    const patched = v.updateProgress;
    assert.notEqual(patched, original);
    v.parent = null;
    v.listener();
    v.parent = f.stage;
    await Promise.resolve();
    assert.equal(v.updateProgress, patched);
    v.Clear();
    v.parent = null;
    v.listener();
    await Promise.resolve();
    assert.equal(v.listener, null);
    assert.equal(v.updateProgress, original);
    assert.equal(f.scope.cleanups.length, baseline);
  }
  const stale = f.view(), clear = stale.Clear;
  f.stage._children = [stale];
  f.tick();
  stale.destroyed = true;
  f.tick();
  assert.equal(stale.listener, null);
  assert.equal(stale.Clear, clear);
  f.stage._children = Array.from({ length: 6000 }, () => ({ get proBar() { return null; } }));
  const outside = f.view();
  f.stage._children.push(outside);
  f.tick();
  assert.equal(outside.listener, undefined);
});
