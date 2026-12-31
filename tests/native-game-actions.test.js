import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { bindNewsLink } from '../src/plugins/stargazing/index.js';
import { shareTalentLink } from '../src/plugins/shanhetu/talent-preview.js';
import { createShopPurchaseGuard } from '../src/plugins/shanhetu/shop-button.js';
import { createTalentApplication } from '../src/plugins/shanhetu/talent-apply.js';
import { createController } from '../src/plugins/seckill/controller.js';
import { createRewardsController } from '../src/plugins/daily-rewards/controller.js';
import { createRewardPermissions } from '../src/plugins/daily-rewards/permissions.js';
import { createExchangeController, LANDLORD_BEAN } from '../src/plugins/daily-rewards/exchange.js';

const flush = () => new Promise(resolve => setImmediate(resolve));
function fixture(t, decide = () => false) {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const storage = new Map(), granted = new Set(), requests = [], sent = [];
  const settings = {
    get: (key, fallback) => structuredClone(storage.get(key) ?? fallback),
    set: (key, value) => storage.set(key, structuredClone(value)),
  };
  const permissions = {
    has: name => granted.has(name),
    async request(name, reason) {
      assert.ok(reason && reason.length <= 160);
      requests.push(name);
      if (!await decide(name)) return false;
      granted.add(name);
      return true;
    },
  };
  return { granted, requests, sent, scope, settings, permissions };
}

test('stargazing cannot follow an unapproved link or resume navigation after the report closes', async t => {
  for (const action of ['cancel', 'close', 'allow']) {
    const ctx = fixture(t, () => action !== 'cancel');
    ctx.window = { open: url => ctx.sent.push(url) };
    const link = Object.assign(new EventTarget(), { style: {}, setAttribute() {}, isConnected: true });
    const dialog = { open: true };
    bindNewsLink(ctx, link, dialog);
    assert.deepEqual(ctx.requests, []);
    assert.equal(link.href, undefined);
    link.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Enter' }));
    link.dispatchEvent(new Event('click'));
    if (action === 'close') dialog.open = false;
    await flush();
    assert.deepEqual(ctx.requests, ['navigation']);
    assert.deepEqual(ctx.sent, action === 'allow' ? ['https://www.sanguosha.com/news'] : []);
  }
});

test('sharing a Shanhe plan accepts clipboard and navigation independently and cancels stale work', async t => {
  for (const permitted of [[], ['clipboard'], ['navigation'], ['clipboard', 'navigation']]) {
    const ctx = fixture(t, key => permitted.includes(key));
    ctx.window = {
      navigator: { clipboard: { writeText: async () => { ctx.sent.push('clipboard'); } } },
      open: () => { ctx.sent.push('navigation'); },
      prompt: () => assert.fail('manual copy is not a fallback for denial'),
    };
    await shareTalentLink(ctx, 'test', () => true, () => {});
    assert.deepEqual(ctx.requests, ['clipboard', 'navigation']);
    assert.deepEqual(ctx.sent, permitted);
  }
  const ctx = fixture(t, () => true);
  let active = true;
  const job = shareTalentLink(ctx, 'test', () => active, () => {});
  active = false;
  await job;
  assert.deepEqual(ctx.requests, ['clipboard']);
});

test('consent never replays native Shanhe shop clicks or stale confirmations', async t => {
  const ctx = fixture(t, () => true);
  const guard = createShopPurchaseGuard(ctx, () => true);
  const manager = { SendClientRoguoLikeBuyShopItem: () => ctx.sent.push('send') };
  guard(manager, null);
  manager.SendClientRoguoLikeBuyShopItem();
  manager.SendClientRoguoLikeBuyShopItem();
  await flush();
  assert.deepEqual(ctx.requests, ['spend']);
  assert.deepEqual(ctx.sent, []);
  manager.SendClientRoguoLikeBuyShopItem();
  assert.deepEqual(ctx.sent, ['send']);
});

test('Shanhe plan rechecks permission at the actual point unlock', async t => {
  const ctx = fixture(t);
  const history = { talentTree: [], talentPoint: 100 };
  const manager = {
    GetHistroyNodeWithOutParam: () => history, GetTalentTreePLotBylevel() {}, IsRogueGaming: () => false,
    clientRogueLikeTalentTreeUnlockReq: () => ctx.sent.push('unlock'), clientRogueLikePlotSlotReplaceReq() {}, on() {}, off() {},
  };
  const owner = { SeasonData: {}, HistroyNode: history, onTabBoxClick() {}, unlockMask: {} };
  const application = createTalentApplication(owner, manager, null, [], () => true, ctx.scope.signal, () => false);
  const plan = { selected: [7], nodes: new Map([[7, { Cost: 1, Precondition: [], Preposition: [] }]]) };
  await assert.rejects(application.save(plan, { unlocks: [7], slots: [] }), /权限/);
  assert.deepEqual(ctx.sent, []);
});

test('seckill requests once for a matching offer and rechecks time before buying', async t => {
  for (const action of ['deny', 'expire', 'allow', 'disable']) {
    const decision = Promise.withResolvers();
    const ctx = fixture(t, () => decision.promise);
    let now = 1001;
    const rows = [{ key: '1|2|3|1000', startMs: 1000, endMs: 2000, name: '绘卷毛笔', stock: 1, count: 3,
      price: 100, currency: 2, valid: true, baseId: 3, bought: 0, limit: 1 }];
    const adapter = { account: () => 'A', now: () => now, rows: () => rows, ready: () => true, prepare() {},
      refresh: () => true, stock() {}, subscribe() {}, buy: (item, before) => { before(); ctx.sent.push(item.key); } };
    const controller = createController({ ...ctx, adapter });
    assert.deepEqual(ctx.requests, []);
    controller.options({ enabled: true, items: { huijuanmaobi: true } });
    await flush();
    controller.tick(); controller.tick();
    assert.deepEqual(ctx.sent, []);
    if (action === 'disable') controller.options({ enabled: false });
    if (action === 'expire') now = 2001;
    decision.resolve(action !== 'deny');
    await flush();
    assert.deepEqual(ctx.sent, []);
    controller.tick(); controller.tick();
    assert.deepEqual(ctx.requests, ['spend']);
    assert.deepEqual(ctx.sent, action === 'allow' ? [rows[0].key] : []);
  }
});

function rewards(ctx, result = 1) {
  const handlers = new Map(), grants = createRewardPermissions(ctx);
  const proxy = {
    on(type, caller, callback) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(callback);
    },
    off(type, caller, callback) { handlers.get(type).delete(callback); },
  };
  const gift = { SendGetGift(Type, CDKey, mid) {
    ctx.sent.push('redeem');
    for (const callback of handlers.get('ClientPickupgiftbagRep')) callback({ Protocol: { Type, CDKey, mid, Result: result } });
  } };
  const managers = { GiftManager: gift };
  const gifts = { bindingcode: [{ GiftId: 10001, BangDingMa: '测试绑定口令' }] };
  const adapter = { account: () => 'A', day: () => '2026-12-25', manager: name => managers[name], proxy: () => proxy, config: name => name === 'gn_dbs_giftbag.sgs' ? gifts : null };
  const sources = { communityConfirmations: true, readServer: async () => '三国杀周年快乐',
    readClipboard: async () => { ctx.sent.push('clipboard'); return ''; },
    shareCode: async () => ctx.sent.push('upload') };
  const controller = createRewardsController({ ...ctx, grants, adapter, sources, timeout: 50, poll: 2 });
  return { controller, adapter, managers };
}

test('主播绑定成功只记本机，开启共享也不申请上传权限', async t => {
  const ctx = fixture(t, () => true);
  const { controller } = rewards(ctx, 16);
  controller.options({ shareCodes: true });
  await controller.run();
  assert.equal(controller.snapshot().confirmed, 1);
  await controller.run();
  assert.deepEqual(ctx.requests, []);
  assert.deepEqual(ctx.sent, ['redeem']);
});

test('daily cancelled clipboard and upload never read or register, other redemptions continue', async t => {
  const ctx = fixture(t);
  const { controller } = rewards(ctx);
  controller.options({ clipboardCodes: true, shareCodes: true });
  await controller.run();
  await controller.run();
  assert.deepEqual(ctx.requests, ['clipboard', 'upload']);
  assert.deepEqual(ctx.sent, ['redeem']);
  assert.equal(controller.snapshot().running, false);
});

test('daily rechecks account and opt-in before clipboard and confirmed-code sharing', async t => {
  for (const action of ['switch', 'optOut', 'allowed']) {
    const ctx = fixture(t, name => {
      if (action === 'switch') adapter.account = () => 'B';
      if (action === 'optOut' && name === 'upload') controller.options({ shareCodes: false });
      return true;
    });
    const { controller, adapter } = rewards(ctx);
    controller.options({ clipboardCodes: true, shareCodes: true });
    await controller.run();
    assert.deepEqual(ctx.sent, action === 'switch' ? [] : action === 'optOut' ? ['clipboard', 'redeem'] : ['clipboard', 'redeem', 'upload']);
  }
});

test('daily spending denial skips the tree without stopping free welfare', async t => {
  const ctx = fixture(t);
  const { controller, managers } = rewards(ctx);
  managers.GuildManager = { GuildID: 1, LeftFreeDrumTimes: 1, CanDrum: true,
    SendGuildDonate() { this.LeftFreeDrumTimes--; ctx.sent.push('drum'); } };
  managers.WelfareManger = { JbpUserData: { Count: 0, Level: 1, Status: 0 }, GetKanShuPropID: () => 1,
    ReqJbpTreeUsing: () => ctx.sent.push('tree') };
  managers.BlessManager = { FreeBlessItemEnough: true };
  controller.options({ automatic: true, codes: false });
  await controller.run(); await controller.run();
  assert.deepEqual(ctx.requests, ['spend']);
  assert.deepEqual(ctx.sent, ['drum']);
  assert.deepEqual(Object.keys(ctx.settings.get('account:A:attempts').items), ['welfare:drum:1:1']);
  assert.ok(controller.snapshot().logs.some(item => item.text.includes('发财树') && item.text.includes('权限')));
});

test('automatic exchange countdown starts only after consent and is lost on withdrawal', async t => {
  const ctx = fixture(t, () => true);
  let clock = 0;
  const adapter = { account: () => 'A', day: () => 'today', invalidate() {},
    snapshot: () => ({ ready: true, currency: LANDLORD_BEAN, balance: 200, rows: [
      { id: 1, period: 1, price: 100, bought: 0, limit: 1, unlocked: true, owned: false },
    ] }),
    buy: (item, before) => { before(); ctx.sent.push(item.id); } };
  const controller = createExchangeController({ ...ctx, adapter, grants: createRewardPermissions(ctx), now: () => clock });
  controller.toggle(1, true);
  clock += 6000;
  await flush();
  controller.tick();
  assert.deepEqual(ctx.sent, []);
  assert.equal(controller.view().countdown.seconds, 5);
  ctx.granted.clear();
  clock += 6000;
  controller.tick();
  assert.equal(controller.view().countdown, null);
  assert.deepEqual(ctx.sent, []);
});
