import test from 'node:test';
import assert from 'node:assert/strict';
import { planRewards } from '../src/plugins/daily-rewards/native.js';
import { awaitClaim } from '../src/plugins/daily-rewards/controller.js';
import { confirmedWelfareAttempt } from '../src/plugins/daily-rewards/welfare.js';
import { freeShopEntries } from '../src/plugins/daily-rewards/free-welfare.js';

const options = { welfare: true, excludeRecruit: true, excludeCoupon: true, excludeTrial: true, excludeBeans: true };
const claim = action => awaitClaim(action, { valid: () => true, timeout: 40, poll: 1 });

function fixture() {
  const root = {}, managers = {}, sent = [];
  const adapter = {
    manager: name => managers[name],
    day: () => '2026-12-26',
    config: file => file === 'ff_dbs_pay_gift.sgs' ? { root } : null,
    goods: id => id === 42 ? { name: '抵价券' } : null,
  };
  const plan = () => planRewards(adapter, options).actions;
  return { adapter, root, managers, sent, plan };
}

test('legacy weekly and both monthly daily/accumulated rewards pass exclusions only with matching details', async () => {
  const { root, managers, sent, plan, adapter } = fixture();
  const states = [1, 2, 3].map(type => ({
    type, bActive: true, bReward: true, rewardDays: 7, days: type === 2 ? 7 : 30, claimed: [],
    AddAwardsCanAwardList() { return [false, true]; },
    HasGetAward(day) { return this.claimed.includes(day); },
  }));
  managers.WelfareManger = {
    GetCardDataByType: type => states[type - 1],
    SendClientPrivilegeRewardReq(day, type) { sent.push([day, type]); states[type - 1].claimed.push(day); },
  };
  assert.deepEqual(plan(), []);
  root.card_gift = { gift_content: [
    { type: 1, ID: 7, reward_n: '100016,1' },
    { type: 1, ID: 32, reward_spe: '100016,5' },
    { type: 2, ID: 7, reward_n: '100016,2' },
    { type: 3, ID: 7, reward_n: '100016,1', reward_spe: '42,1' },
    { type: 3, ID: 32, reward_n: '9020101,5' },
  ] };
  const pending = plan();
  assert.deepEqual(pending.map(item => item.key), ['welfare:card:1:7', 'welfare:card:1:32', 'welfare:card:2:7']);
  states[0].rewardDays = 8;
  assert.equal(pending[0].send(), false, 'a mutated native day must not authorize yesterday’s request');
  states[0].rewardDays = 7;
  root.card = { card_content: [{ type: 1, reward_m: '42,1' }] };
  assert.equal(pending[0].send(), false, 'the monthly FirstReward is also checked');
  root.card.card_content[0].reward_m = '100016,1';
  for (const item of pending) {
    assert.equal(confirmedWelfareAttempt(adapter, item.key), false);
    assert.equal((await claim(item)).status, 'confirmed');
    assert.equal(confirmedWelfareAttempt(adapter, item.key), true);
  }
  assert.deepEqual(sent, [[7, 1], [32, 1], [7, 2]]);
  assert.deepEqual(plan(), []);
});

test('card silver uses the specific card’s remaining eligibility, including when the reply is missing', async () => {
  const { managers, sent, plan } = fixture();
  const available = new Set([1, 2, 3]);
  managers.WelfareManger = {
    CanShowPrivilegeDaliyReward: type => available.has(type),
    PrivilegeCardDaliyRewardReq(type) { sent.push(type); },
    PrivilegeCardDaliyRewardInfoReq() { available.delete(2); },
  };
  const actions = plan();
  assert.deepEqual(actions.map(item => item.key), ['welfare:silver:2', 'welfare:silver:3']);
  assert.equal((await claim(actions[0])).status, 'confirmed');
  assert.equal((await claim(actions[1])).status, 'unconfirmed');
  assert.deepEqual(sent, [2, 3]);
});

test('active prayer card uses the daily entitlement only, rechecking reward, manager and activation', async () => {
  const { root, managers, plan, sent, adapter } = fixture();
  const row = { ID: 18, type: 3, open: 1, reward_e: '100016,300;' };
  root.new_card = { new_card_content: [row, { ...row, ID: 19, type: 4 }] };
  const state = { start_time: 800, claimed: false, active: true };
  const cards = managers.NewPrivilegeCardManager = {
    getSec: value => value, GetCardStateById: () => state, IsCardActive: () => state.active,
    IsClaimedToday: () => state.claimed, SendNewPrivilegeCardDailyRewardReq(id) { sent.push(id); state.claimed = true; },
  };
  const [action] = plan();
  assert.equal(action.key, 'welfare:new-card:18:800');
  assert.match(action.label, /祈福卡/);
  row.reward_e = '100016,1;42,1';
  assert.equal(action.send(), false);
  row.reward_e = '100016,1';
  state.active = false; assert.equal(action.send(), false);
  state.active = true;
  managers.NewPrivilegeCardManager = { ...cards }; assert.equal(action.send(), false);
  managers.NewPrivilegeCardManager = cards;
  assert.equal((await claim(action)).status, 'confirmed');
  assert.deepEqual(sent, [18]); assert.deepEqual(plan(), []);
  assert.equal(confirmedWelfareAttempt(adapter, action.key), true);
  state.start_time++;
  assert.equal(confirmedWelfareAttempt(adapter, action.key), false);
  assert.equal(confirmedWelfareAttempt(adapter, 'welfare:new-card:18'), false);
});

test('guild free drum cannot be confirmed by an uninitialized zero, a reset, or another guild', () => {
  const { adapter, managers, plan } = fixture();
  const guild = managers.GuildManager = {
    GuildID: 8, CanDrum: true, LeftFreeDrumTimes: 2, SelfGuildDetailInfo2: { guildid: 8, donateTimes1: 1 },
    SendGuildDonate() { this.LeftFreeDrumTimes = 0; this.SelfGuildDetailInfo2 = null; },
  };
  const [action] = plan(); action.send();
  assert.equal(action.done(), false);
  const confirmed = () => confirmedWelfareAttempt(adapter, action.key);
  assert.equal(confirmed(), false);
  guild.SelfGuildDetailInfo2 = { guildid: 8, donateTimes1: 0 }; assert.equal(confirmed(), false);
  guild.SelfGuildDetailInfo2 = { guildid: 9, donateTimes1: 2 }; assert.equal(confirmed(), false);
  guild.SelfGuildDetailInfo2.guildid = 8;
  guild.LeftFreeDrumTimes = 1; assert.equal(confirmed(), true); assert.equal(action.done(), true);
  guild.GuildID = 9; assert.equal(confirmed(), false);
});

function prayerFixture() {
  const f = fixture(), state = { roundId: 17, totalTimes: 8, timesAwardState: [1] };
  const tier = (id, count, goodId) => ({ id, count, awards: [{ goodId, goodCount: 1 }] });
  const tiers = [tier(1, 1, 100016), tier(2, 2, 100016), tier(3, 3, 42), tier(4, 4, 999999), tier(5, 10, 100016)];
  const manager = f.managers.NewBlessManager = {
    InfoIds: [17], IsInBlessTime: round => round === 17,
    GetQiFuCntReward: () => tiers, GetChangeInfoById: () => state,
    clientQifuRewardCntReq(round, id) { f.sent.push(['claim', round, id]); },
    clientQiFuNewDataReq(round) { f.sent.push(['query', round]); state.timesAwardState.push(2); },
    sendQifuDrawReq() { assert.fail('must never draw for a cumulative claim'); },
  };
  return { ...f, manager, state, tiers };
}

test('cumulative prayer skips unearned, excluded, unknown and already claimed tiers and verifies the exact tier', async () => {
  const f = prayerFixture(), actions = f.plan();
  assert.deepEqual(actions.map(action => action.key), ['welfare:bless-tier:17:2']);
  const [action] = actions;
  assert.equal(confirmedWelfareAttempt(f.adapter, action.key), false);
  assert.equal((await claim(action)).status, 'confirmed');
  assert.deepEqual(f.sent, [['claim', 17, 2], ['query', 17]]);
  assert.equal(confirmedWelfareAttempt(f.adapter, action.key), true);
  assert.deepEqual(f.plan(), []);
  f.state.roundId++;
  assert.equal(confirmedWelfareAttempt(f.adapter, action.key), false);
  assert.equal(action.done(), false);
});

test('prayer cumulative claim rechecks native round, time, count, state and every reward before sending', () => {
  for (const mutate of [
    f => f.state.roundId++, f => { f.manager.IsInBlessTime = () => false; },
    f => { f.state.totalTimes = 1; }, f => { f.state.timesAwardState = null; },
    f => { f.manager.GetHasAwardIds = () => [1, 2]; },
    f => f.state.timesAwardState.push(2), f => f.tiers[1].awards.push({ goodId: 42, goodCount: 1 }),
    f => { f.tiers[1].awards = []; }, f => f.tiers[1].count++, f => f.tiers.push({ ...f.tiers[1] }),
    f => { f.managers.NewBlessManager = { ...f.manager }; },
  ]) {
    const f = prayerFixture(), [action] = f.plan();
    mutate(f); assert.equal(action.eligible(), false); assert.equal(action.send(), false);
    assert.deepEqual(f.sent, []);
  }
});

test('a stale prayer round can neither trigger a draw nor confirm another round’s free use', () => {
  const f = prayerFixture();
  Object.assign(f.manager, { IsInDrawTime: () => true, FreeBlessItemEnough: true, CanFreeBless: () => true });
  const action = f.plan().find(item => item.key === 'welfare:free-bless-round:17:0');
  f.state.roundId = 18;
  assert.equal(action.send(), false);
  f.state.lastFreeTime = 500; f.manager.CanFreeBless = () => false;
  assert.equal(action.done(), false);
  action.refreshClaimState();
  assert.deepEqual(f.sent, []);
});

test('a free flip cannot reuse the former manager’s entitlement', () => {
  const { adapter, managers } = fixture();
  managers.BlessManager = { FreeBlessItemEnough: true };
  managers.ActivityManager = {
    TreasureInfoVo: { SessionId: 71, Time_Next_Free: 100, IsCanFreeOpen: true },
    TreasureCardVos: [1, 0, 0, 0, 0].map(Card => ({ Card })), TreasureNewCardFreeCard: true,
    SendOpenTreasureCard() { assert.fail('stale eligibility'); },
  };
  const action = planRewards(adapter, { activities: true, autoFlip: true }).actions.find(row => row.key.startsWith('free-flip:'));
  managers.BlessManager = { FreeBlessItemEnough: false };
  assert.equal(action.send(), false);
});

test('expired target sale row cannot mask the current row for the same free item', () => {
  const { managers, adapter } = fixture();
  const old = { goodsinfo: { ID: 15 }, IsInSellTime: () => false };
  const current = { goodsinfo: { ID: 15 }, IsInSellTime: () => true };
  managers.GameShopManager = { GetShopDataByType: () => [] };
  managers.Shop_json = { GetTargetSaleConfigs: () => [old, current, old] };
  assert.deepEqual(freeShopEntries(adapter), [current]);
});
