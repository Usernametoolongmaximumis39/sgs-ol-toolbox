import assert from 'node:assert/strict';
import test from 'node:test';
import { ResourceScope } from '../src/core/resources.js';
import { createController } from '../src/plugins/ledger/controller.js';
import { watchArchive } from '../src/plugins/ledger/archive-watch.js';

const flush = () => new Promise(resolve => setImmediate(resolve));
const row = (id, delta, account = 'A') => ({
  id, account, at: Date.now(), session: 'earlier', source: 'DbsCUpdatauserYaunbaoNtf', kind: 'goods',
  items: [{id: 100016, name: '元宝', delta}],
});

// Simulate independent windows on one origin. The only shared state is
// committed storage and a channel which never echoes to its own sender.
function fixture(t) {
  let time = 0, id = 0;
  const timers = new Map(), channels = new Set(), posts = [], saved = new Map(), errors = [];
  class Channel extends EventTarget {
    constructor(name) { super(); this.name = name; channels.add(this); }
    close() { channels.delete(this); }
    postMessage(data) {
      assert(channels.has(this));
      posts.push(data);
      for (const other of channels) {
        if (other !== this && other.name === this.name) other.dispatchEvent(new MessageEvent('message', {data}));
      }
    }
  }
  async function advance(ms = 0) {
    await flush();
    const stop = time + ms;
    for (;;) {
      const first = [...timers.values()].sort((a, b) => a.when - b.when)[0];
      if (!first || first.when > stop) break;
      timers.delete(first.id);
      time = first.when;
      if (!first.scope.closed) Promise.resolve(first.fn()).catch(e => errors.push(e));
      await flush();
    }
    time = stop;
    assert.deepEqual(errors, []);
  }
  function page(options = {}) {
    const win = new EventTarget(), doc = new EventTarget(), scope = new ResourceScope();
    win.performance = {now: () => time};
    if (options.blocked) {
      Object.defineProperty(win, 'BroadcastChannel', {get() { throw new Error('privacy mode'); }});
    } else if (!options.legacy) win.BroadcastChannel = Channel;
    scope.interval = () => {};
    scope.timeout = (fn, delay) => { timers.set(++id, {id, fn, scope, when: time + delay}); return id; };
    scope.cancelTimer = token => timers.delete(token);
    const reads = [], writes = [], reported = [];
    let owner = options.account || 'A', consume, redraws = 0;
    const ctx = {
      window: win, document: doc, scope, reportError: message => reported.push(message),
      game: {getSelf: () => ({YuanBao: 600, BindYuanBao: 0, FreeLimitYuanBaoNum: 0})},
      settings: {get: (key, fallback) => fallback, set() {}},
      native: {
        account: () => ({id: owner}), observe: (projections, callback) => { consume = callback; },
        manager: () => ({selfBagFinished: true, goodsList: [], GetGoodsNumByBaseID: () => 0}),
      },
      devLedgerSync: options.sync,
    };
    const store = {
      read: options.read,
      async list(account) {
        reads.push(account);
        const snapshot = structuredClone([...saved.values()].filter(r => r.account === account));
        return store.read ? store.read(snapshot) : snapshot;
      },
      async put(record) {
        writes.push(record);
        if (store.write) await store.write(record);
        saved.set(record.id, structuredClone(record));
      },
      async insertMissing(rows, account, current) {
        const next = rows.filter(r => !saved.has(r.id));
        if (current()) for (const r of next) saved.set(r.id, structuredClone(r));
        return {inserted: next.length, snapshot: await store.list(account)};
      },
    };
    const controller = createController(ctx, {store, database: options.database, recordOnly: options.recordOnly});
    controller.subscribe(() => redraws++);
    t.after(() => scope.dispose());
    return {
      win, doc, scope, ctx, controller, reads, writes, reported, store, redraws: () => redraws,
      pay: delta => consume('DbsCUpdatauserYaunbaoNtf', {delta}, {id: owner}),
      setNativeAccount(account) { owner = account; },
      switchTo(account) { owner = account; controller.summary(); },
      foreground() {
        doc.hidden = false;
        doc.dispatchEvent(new Event('visibilitychange'));
        win.dispatchEvent(new Event('focus'));
        win.dispatchEvent(Object.assign(new Event('pageshow'), {persisted: true}));
      },
      today() { const {expense, income, count, partial} = controller.daily(); return [expense, income, count, partial]; },
    };
  }
  return {page, advance, saved, posts, channels};
}

test('提交成功才通知同号同库，跨页金额仅加入今日和全部登录，本次登录不串页', async t => {
  const f = fixture(t), a = f.page(), b = f.page(), c = f.page({account: 'B'}), d = f.page({database: 'isolated'});
  const pending = Promise.withResolvers();
  a.store.write = () => pending.promise;
  a.pay(-19);
  await f.advance(2000);
  assert.deepEqual(a.today(), [19,0,1,false]);
  assert.equal(b.controller.daily().status, 'empty');
  assert.equal(f.posts.length, 0);
  pending.resolve();
  await f.advance(400);
  assert.deepEqual(f.posts, ['commit']);
  assert.deepEqual(b.today(), [19,0,1,false]);
  assert.equal(b.controller.view({currentOnly:true}).records.length, 0);
  assert.deepEqual([a,b,c,d].map(p => p.reads.length), [1,2,1,1]);
  b.pay(4);
  await f.advance(400);
  assert.deepEqual(a.today(), [19,4,2,false]);
  assert.deepEqual(b.today(), [19,4,2,false]);
  assert.deepEqual(b.controller.view({currentOnly:true}).records.map(r => r.items[0].delta), [4]);
  assert.deepEqual(f.posts, ['commit','commit']);
  assert.deepEqual([a,b,c,d].map(p => p.writes.length), [1,1,0,0]);
});

test('密集通知、重复切回与主动打开合并，普通刷新不读库，无变化不重绘', async t => {
  const f = fixture(t), a = f.page(), b = f.page();
  await f.advance();
  for (let i = 0; i < 90; i++) a.pay(-1);
  await f.advance(400);
  assert.deepEqual(b.today(), [90,0,90,false]);
  assert.equal(b.reads.length, 2);
  const before = b.redraws();
  for (let i = 0; i < 90; i++) {
    b.controller.daily(); b.controller.view(); b.foreground(); b.controller.refreshOnOpen();
  }
  await f.advance(2000);
  assert.equal(b.reads.length, 3);
  assert.equal(b.redraws(), before);
  assert.equal(a.reads.length, 1);
  await f.advance(120000);
  assert.equal(b.reads.length, 3);
});

test('未请求历史、后台和停用不启动补读，回到前台只取一次', async t => {
  const f = fixture(t), a = f.page(), b = f.page();
  const scans = [];
  const idle = watchArchive(b.ctx, 'other-db', () => scans.push('read'));
  await f.advance();
  idle.reset('A'); idle.open(); b.foreground();
  await f.advance(2000);
  assert.deepEqual(scans, []);
  b.doc.hidden = true;
  a.pay(-11); a.pay(-8);
  await f.advance(60000);
  assert.equal(b.reads.length, 2);
  b.foreground();
  await f.advance(350);
  assert.equal(b.reads.length, 3);
  assert.deepEqual(b.today(), [19,0,2,false]);
  a.pay(2);
  await flush();
  b.scope.dispose();
  await f.advance(3000);
  assert.equal(b.reads.length, 3);
  assert.equal(f.channels.size, 1);
});

test('无跨页通知 API 或被浏览器拒绝时，切回和明确打开能读旧包写入的记录', async t => {
  for (const mode of ['legacy','blocked']) {
    const f = fixture(t), p = f.page({[mode]:true});
    await f.advance();
    f.saved.set('old',row('old',-19));
    p.foreground();
    await f.advance(400);
    assert.deepEqual(p.today(), [19,0,1,false]);
    f.saved.set('old',row('old',-17));
    p.controller.refreshOnOpen();
    await f.advance(750);
    assert.deepEqual(p.today(), [17,0,1,false]);
    assert.equal(f.channels.size, 0);
  }
});

test('首次读取或补读未完成时新增记录，只追加一次尾读，保留本页未提交行', async t => {
  const f = fixture(t), a = f.page();
  const initial = Promise.withResolvers(), delayed = Promise.withResolvers(), writing = Promise.withResolvers();
  const b = f.page({read: () => initial.promise});
  a.pay(-19);
  await f.advance(300);
  assert.equal(b.controller.daily().status, 'loading');
  b.store.read = snapshot => delayed.promise.then(() => snapshot);
  initial.resolve([]);
  await f.advance(500);
  b.store.write = () => writing.promise;
  b.pay(4); a.pay(-2);
  await f.advance(5000);
  assert.equal(b.reads.length, 2);
  b.store.read = null;
  delayed.resolve();
  await f.advance(500);
  assert.equal(b.reads.length, 3);
  assert.deepEqual(b.today(), [21,4,3,false]);
  assert.equal(f.saved.size, 2);
  writing.resolve();
  await f.advance(1500);
  assert.equal(f.saved.size, 3);
  assert.deepEqual(a.today(), b.today());
});

test('首次读取完成时原生账号短暂离线，同号恢复可重新读取且不保留旧结果', async t => {
  const f = fixture(t), delayed = Promise.withResolvers();
  const p = f.page({ read: () => delayed.promise });
  p.setNativeAccount('');
  delayed.resolve([row('discarded', -100)]);
  await f.advance();
  p.store.read = null;
  f.saved.set('current', row('current', -21));
  p.switchTo('A');
  p.controller.daily();
  await f.advance();
  assert.deepEqual(p.reads, ['A', 'A']);
  assert.deepEqual(p.today(), [21, 0, 1, false]);
});

test('首次读取期间绑定后补传本号历史一次，跳过仅在本机恢复的流水', async t => {
  const f = fixture(t), delayed = Promise.withResolvers(), sent = [];
  let key;
  const sync = {
    available: () => Boolean(key), cacheKey: () => key, localBackup: true,
    async readHistory() { return { version: null, events: [], balances: [] }; },
    async exchange(account, data) { sent.push(...data.events.map(r => r.id)); return { conflicts: 0 }; },
  };
  const p = f.page({ sync, read: () => delayed.promise });
  key = 'new-binding';
  assert.equal(p.controller.view().loading, true);
  delayed.resolve([{ ...row('local-one', -13), session: 'old-session' },
    { ...row('local-two', 22), session: 'old-session', restoredLocally: true }]);
  await f.advance();
  p.controller.syncLedger();
  await f.advance();
  assert.deepEqual(sent, ['local-one']);
  assert.deepEqual(p.today(), [13, 22, 2, false]);
});

test('旧绑定先读失败，本机读取期间新绑定已成功时不再报告旧错误', async t => {
  const f = fixture(t), local = Promise.withResolvers();
  let key = 'old';
  const p = f.page({ read: () => local.promise, sync: {
    available: () => true, cacheKey: () => key, localBackup: true,
    async readHistory() {
      if (key === 'old') throw Error('obsolete cache');
      return { version: null, balances: [], events: [{ ...row('remote-new', -22), session: 'old-session' }] };
    },
    async exchange() { return { conflicts: 0 }; },
  } });
  await f.advance();
  key = 'new'; p.controller.view(); await f.advance();
  local.resolve([{ ...row('local-one', -6), session: 'old-session' }]); await f.advance();
  assert.equal(p.controller.view().error, '');
  assert.deepEqual(p.today(), [28, 0, 2, false]);
  assert.ok(!p.reported.some(text => text?.includes('obsolete cache')));
});

test('旧绑定首次缓存未返回不阻塞本机账本和新绑定，新缓存就绪后仅上传一次', async t => {
  const f = fixture(t), old = Promise.withResolvers(), fresh = Promise.withResolvers(), sent = [];
  let key = 'old';
  f.saved.set('local-one', { ...row('local-one', -6), session: 'old-session' });
  const p = f.page({ sync: {
    available: () => true, cacheKey: () => key, localBackup: true,
    readHistory: () => key === 'old' ? old.promise : fresh.promise,
    async exchange(id, data) { sent.push(...data.events.map(r => r.id)); return { conflicts: 0 }; },
  } });
  await f.advance();
  key = 'new'; p.controller.view(); p.controller.syncLedger(); await f.advance();
  assert.deepEqual(sent, []);
  fresh.resolve({ version: null, events: [{ ...row('remote-new', 8), session: 'old-session' }], balances: [] });
  await f.advance();
  assert.equal(p.controller.view().loading, false);
  assert.deepEqual(p.today(), [6, 8, 2, false]);
  assert.deepEqual(sent, ['local-one']);
  old.resolve({ version: null, events: [{ ...row('remote-old', 99), session: 'old-session' }], balances: [] });
  await f.advance();
  assert.deepEqual(p.today(), [6, 8, 2, false]);
  assert.deepEqual(sent, ['local-one']);
});

test('异步配置返回时已切号，不能将新号元宝保存到原账号', async t => {
  const f = fixture(t), p = f.page(), delayed = Promise.withResolvers(), writes = [];
  await f.advance();
  p.ctx.game.loadConfigData = () => delayed.promise;
  p.ctx.settings.set = (key, value) => writes.push([key, value[100016]?.count]);
  const load = p.controller.load();
  p.setNativeAccount('B');
  p.ctx.game.getSelf = () => ({ YuanBao: 42, BindYuanBao: 0, FreeLimitYuanBaoNum: 0 });
  delayed.resolve({}); await load;
  assert.deepEqual(writes, []);
});

test('解绑后首次读取即排除旧云端流水和余额，本机流水保持可见', async t => {
  const f = fixture(t);
  let key = 'bound';
  const sync = {
    available: () => Boolean(key), cacheKey: () => key, localBackup: true,
    async readHistory() { return {version: null,
      events: [{...row('remote-one', -21), session: 'old-session'}],
      balances: [{id: 100016, at: Date.now(), name: '元宝', count: 731, basis: 'all-yuanbao'}]}; },
    async exchange() { return {conflicts: 0}; },
  };
  const p = f.page({sync});
  p.pay(-8);
  await f.advance();
  assert.deepEqual(p.today(), [29, 0, 2, false]);
  assert.equal(p.controller.summary().items[0].syncedBalance.count, 731);
  key = undefined;
  assert.deepEqual(p.today(), [8, 0, 1, false]);
  assert.equal(p.controller.summary().items[0].syncedBalance, undefined);
});

test('补读失败明确标示未确认，保留已见收支，成功后清除本次读取错误', async t => {
  const f = fixture(t), p = f.page({read: () => { throw Error('denied'); }});
  await f.advance();
  assert.equal(p.controller.daily().status, 'error');
  assert.match(p.controller.view().error, /denied/);
  assert.equal(p.reported.at(-1), '', '临时只读故障不能重启插件');
  p.pay(4);
  await f.advance();
  assert.deepEqual(p.today(), [0,4,1,true]);
  p.store.read = null; f.saved.set('later',row('later',-19));
  p.controller.refreshOnOpen();
  await f.advance(200);
  assert.deepEqual(p.today(), [19,4,2,false]);
  assert.equal(p.reported.at(-1), '');
  p.store.read = () => { throw Error('blocked'); };
  p.foreground(); await f.advance(2000);
  assert.deepEqual(p.today(), [19,4,2,true]);
  assert.match(p.controller.view().error, /blocked/);
  assert(p.controller.view().archiveUnavailable);
  assert.equal(p.reported.at(-1), '');
  p.store.read = null;
  p.controller.refreshOnOpen(); await f.advance(1000);
  assert.deepEqual(p.today(), [19,4,2,false]);
  assert.equal(p.controller.view().error, '');
});

test('A → B → A 或卸载后的补读结果和失败均丢弃，不留旧账号通道', async t => {
  for (const failure of [true,false]) {
    const f = fixture(t), p = f.page();
    await f.advance();
    const delayed = Promise.withResolvers();
    p.store.read = () => delayed.promise;
    p.controller.refreshOnOpen(); await f.advance();
    p.store.read = null;
    f.saved.set('b', row('b',-101,'B'));
    p.switchTo('B'); await f.advance();
    assert.deepEqual(p.today(), [101,0,1,false]);
    f.saved.set('a', row('a',-11));
    p.switchTo('A'); await f.advance();
    assert.equal(f.channels.size, 1);
    if (failure) delayed.reject(Error('old generation'));
    else delayed.resolve([row('fake',-100)]);
    await f.advance(3000);
    assert.deepEqual(p.today(), [11,0,1,false]);
    assert.equal(p.controller.view().error, '');
  }
});

test('失败写入不广播，后续补读不能清除写入错误或覆盖本页记录', async t => {
  const f = fixture(t), p = f.page();
  await f.advance();
  p.store.write = () => { throw Error('no space'); };
  p.pay(-3);
  await f.advance(1000);
  assert.deepEqual(f.posts, []);
  f.saved.set('other', row('other',4));
  p.controller.refreshOnOpen(); await f.advance(1000);
  assert.deepEqual(p.today(), [3,4,2,true]);
  assert.match(p.controller.view().error,/no space/);
});

test('本机备份仅在确实补入时通知，接收页不重复落盘、不触发同步', async t => {
  const calls = [];
  const sync = {available: () => false, cacheKey: () => undefined, readHistory: () => calls.push('read'), sync: () => calls.push('upload')};
  const f = fixture(t), a = f.page(), b = f.page({sync});
  await f.advance();
  const rows = [{...row('backup',-19), restoredLocally:true}];
  assert.equal(await a.controller.restoreLocal({owner:'A',rows}, () => true), 1);
  assert.equal(await a.controller.restoreLocal({owner:'A',rows}, () => true), 0);
  await f.advance(400);
  assert.deepEqual(b.today(), [19,0,1,false]);
  assert.equal(b.controller.view().records[0].restoredLocally,true);
  assert.equal(b.writes.length,0);
  assert.deepEqual(f.posts,['commit']);
  assert.deepEqual(calls,[]);
});

test('已模拟绑定的页面补读不交换数据，明确同步也不把补读当作本页新通知', async t => {
  const calls = [];
  const sync = {
    available: () => true, cacheKey: () => 'test', localBackup: true,
    async readHistory() { calls.push('cache'); return {version:null,events:[],balances:[]}; },
    async exchange(account, data) { calls.push(data.events); return {conflicts:0}; },
  };
  const f = fixture(t), a = f.page(), b = f.page({sync});
  await f.advance();
  assert(calls.includes('cache') && calls.some(Array.isArray));
  calls.length = 0;
  a.pay(-19);
  await f.advance(500);
  assert.deepEqual(b.today(), [19,0,1,false]);
  assert.deepEqual(calls, []);
  b.controller.syncLedger();
  await f.advance();
  assert.deepEqual(calls.filter(Array.isArray), [[]]);
});

test('旧补读迟于导出或恢复完成时，以较新事务为准', async t => {
  for (const action of ['export', 'restore']) {
    const f = fixture(t), p = f.page({legacy:true});
    await f.advance();
    const delayed = Promise.withResolvers();
    p.store.read = () => delayed.promise;
    p.controller.refreshOnOpen(); await f.advance();
    p.store.read = null;
    if (action === 'export') {
      f.saved.set('same',row('same',-19));
      assert(await p.controller.refreshLocal('A', () => true));
    } else {
      assert.equal(await p.controller.restoreLocal({owner:'A',rows:[{...row('same',-19), restoredLocally:true}]}, () => true),1);
    }
    delayed.resolve([row('same',-99)]);
    await f.advance(3000);
    assert.deepEqual(p.today(), [19,0,1,false]);
  }
});

test('停用后延迟返回的读写都不再发通知，单纯记录模式不创建跨页监听', async t => {
  const f = fixture(t), writer = f.page(), reader = f.page(), recorder = f.page({recordOnly:true});
  assert.equal(f.channels.size, 2);
  await f.advance();
  const reading = Promise.withResolvers(), writing = Promise.withResolvers();
  reader.store.read = () => reading.promise;
  writer.store.write = () => writing.promise;
  reader.controller.refreshOnOpen(); writer.pay(-7); await f.advance();
  writer.scope.dispose(); reader.scope.dispose();
  const before = reader.redraws();
  writing.resolve(); reading.resolve([row('late',-100)]);
  recorder.foreground(); await f.advance(5000);
  assert.deepEqual(f.posts, []);
  assert.equal(reader.redraws(),before);
  assert.equal(recorder.reads.length,1);
  assert.equal(f.channels.size,0);
});
