import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createMarketServer } from './market-server.mjs';

const market = await createMarketServer({ port: 0 });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
await mkdir('test-results/reward-issues', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 850 } });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    try { await route.fulfill({ body: await readFile(new URL('../release/market' + url.pathname, import.meta.url)), contentType: url.pathname.endsWith('.html') ? 'text/html' : url.pathname.endsWith('.json') ? 'application/json' : 'text/javascript' }); }
    catch { await route.abort(); }
  });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${market.url}/dev/round2.html?plugin=daily-rewards`);
  await page.waitForFunction(() => window[Symbol.for('sgs.ol.toolbox.core')]?.manager?.list().some(p => p.active));
  await page.evaluate(async () => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    // Real incident shape, without account or login data. Keep automation off.
    demo.task.baseVo = { _name: '回归登录-第四天', _rewardItem: { ReturnReward: {} } };
    api.settings.namespace('daily-rewards').set('account:41:attempts', { day: '2026-11-13', items: {
      'task:101': { status: 'unconfirmed', at: 1 },
      'task:other': { status: 'rejected', label: '长名称任务'.repeat(20), text: '任务领取失败（游戏错误码 23），请在游戏内核对。'.repeat(10) },
    } });
    api.settings.namespace('daily-rewards').set('account:41:permanent-attempts', {
      ['code:' + encodeURIComponent('已确认')]: { status: 'rejected' },
      ['code:' + encodeURIComponent('主播赴战局')]: { status: 'rejected', text: '兑换未成功（游戏结果码 7）' },
    });
    demo.tasks.allTasks.push({ id: 102, CanAward: true, HasAward: false, TaskCompeleMax: true, baseVo: { name: '开启1个招募令或1个皮肤包' } });
    const originalLookup = demo.tasks.GetServerTaskDataByTaskID.bind(demo.tasks);
    demo.tasks.GetServerTaskDataByTaskID = id => id === 102 ? demo.tasks.allTasks.find(t => t.id === 102) : originalLookup(id);
    // Exercise the release UI, where the development-only log is absent.
    delete demo.onlyPlugin;
    await api.manager.reload('daily-rewards');
  });
  const host = page.locator('[data-sgs-toolbox="core"]');
  await host.locator('[data-category=automation]').click();
  for (const selector of ['[data-rewards-attention]', '[data-rewards-code-history]', '[data-reward-choices]', '[data-rewards-log]']) assert.equal(await host.locator(selector).count(), 0);
  assert.doesNotMatch(await host.innerText(), /待选奖励|领取详情|兑换码历史|错误码 23/);
  assert.equal(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.sent.length), 0);
  await page.evaluate(async()=>{const api=window[Symbol.for('sgs.ol.toolbox.core')],demo=window.__SGS_TOOLBOX_DEMO__;demo.task.baseVo={name:'每日活跃奖励（未确认任务显示检查）'};await api.manager.reload('daily-rewards');});
  const pending=host.locator('[data-rewards-unconfirmed]');
  await pending.waitFor();assert.match(await pending.innerText(),/每日活跃奖励.*任务 101/);
  await page.evaluate(async()=>{const api=window[Symbol.for('sgs.ol.toolbox.core')],settings=api.settings.namespace('daily-rewards');const ledger=settings.get('account:41:attempts');ledger.items['activity:weekly:3']={status:'unconfirmed',label:'每周活动奖励',at:3};ledger.items['unknown:9']={status:'unconfirmed',at:4};settings.set('account:41:attempts',ledger);await api.manager.reload('daily-rewards');});
  assert.match(await pending.innerText(),/每周活动奖励/);assert.doesNotMatch(await pending.innerText(),/activity:weekly:3|unknown:9|记录：/);assert.match(await pending.innerText(),/未命名领奖项目/);
  const tier = 'activity:new-jd:tier:4:1:0';
  await page.evaluate(async key => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], settings = api.settings.namespace('daily-rewards');
    const demo = window.__SGS_TOOLBOX_DEMO__;
    const classes = window.Laya.ClassUtils, getClass = classes.getClass.bind(classes);
    const activity = { GetFestivalSignData() {}, NewJDHaveRewardList: [] };
    classes.getClass = name => name === 'ActivityManager' ? activity : getClass(name);
    demo.configs['ff_task_daily.sgs'] = { root: { newbp: [{ id: 4, reward: 201, stime: '20261111T000001', etime: '20270203T235959' }] } };
    settings.set('account:41:attempts', { day: '2026-11-13', items: {
      [key]: { status: 'unconfirmed', label: '节钺令第 1 档免费奖励', text: '暂未确认领取，通常尚未满足领取条件；不会自动重发' },
    } });
    settings.set('account:41:options', { schemaVersion: 2, automatic: true, sign: false, mail: false, tasks: false, welfare: false, activities: false, codes: false });
    await api.manager.reload('daily-rewards');
  }, tier);
  const status = host.locator('[data-rewards-status]');
  await status.filter({ hasText: '另有 1 项待核对（未重发）。以游戏内领取记录为准。' }).waitFor();
  assert.equal(await pending.innerText(), '待核对 · 节钺令第 1 档免费奖励');
  for (const background of ['#eee', '#181818']) for (const width of [248, 280, 420]) {
    await page.evaluate(color => { document.body.style.background = color; }, background);
    await host.evaluate((node, width) => { node.style.width = width + 'px'; node.style.top = '10px'; node.style.left = '20px'; node.style.maxHeight = '480px'; }, width);
    for (const offset of [-2, -1, 2, 0]) {
      await host.evaluate((node, offset) => node.style.setProperty('--sgs-font-offset', offset + 'px'), offset);
      for (const line of [status, pending]) assert.ok(await line.evaluate(node => node.clientWidth > 0 && node.scrollWidth <= node.clientWidth));
    }
    await host.screenshot({ path: 'test-results/reward-issues/' + (background === '#eee' ? 'light' : 'dark') + '-' + width + '.png' });
  }
  await page.evaluate(async () => {
    window.Laya.ClassUtils.getClass('ActivityManager').NewJDHaveRewardList.push(1);
    await window[Symbol.for('sgs.ol.toolbox.core')].manager.reload('daily-rewards');
  });
  await status.filter({ hasText: '本轮完成，已确认领取 0 项' }).waitFor();
  assert.equal(await pending.isHidden(), true);
  assert.equal(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.sent.length), 0);
  await page.evaluate(async () => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    const activity = window.Laya.ClassUtils.getClass('ActivityManager'), serverFree = [13, 14];
    demo.rewardWindows = [];
    demo.jieyueReplies = 0;
    const dispatcher = demo.scene.ged = {
      _events: {},
      A(name, ...args) { this.event('OPEN_WINDOW', { WindowName: name, Data: args }); },
      event(event, data) {
        if (event === 'OPEN_WINDOW') demo.rewardWindows.push(data.WindowName);
      },
    };
    demo.goods.GetGoodsNumByBaseID = id => id === 11987201 ? 4200 : 0;
    demo.configs['ff_task_daily.sgs'].root.newdailyreward = [
      { teamid: 201, id: 13, point: 3600, item: '100011,200' },
      { teamid: 201, id: 14, point: 3900, item: '9020101,100' },
      { teamid: 201, id: 15, point: 4200, item: '8100201,1' },
    ];
    Object.assign(activity, { HasNewJDRewardRed: true, NewJDHaveRewardList: [], hadBuyNewJD: false,
      SendGetNewJDInfoReq() { demo.sent.push('查询'); this.NewJDHaveRewardList = [...serverFree]; },
      SendGetNewJDRewardReq(id, high, all) {
        demo.sent.push([id, high, all]);
        serverFree.push(id);
        setTimeout(() => {
          dispatcher.A('OldbackOneClickDrawAwdWin', [], true, 2046);
          demo.jieyueReplies++;
        }, 30);
      },
    });
    const settings = api.settings.namespace('daily-rewards');
    settings.set('account:41:attempts', { day: '2026-11-13', items: {
      'activity:new-jd:tier:4:13:0': { status: 'unconfirmed', label: '节钺令第 13 档免费奖励' },
    } });
    settings.set('account:41:options', { ...settings.get('account:41:options'), activities: true,
      excludeRecruit: false, excludeCoupon: false, excludeTrial: false });
    await api.manager.reload('daily-rewards');
  });
  await status.filter({ hasText: '正在领取：节钺令第 15 档免费奖励' }).waitFor();
  assert.equal(await pending.isHidden(), true);
  await status.filter({ hasText: '本轮完成，已确认领取 1 项' }).waitFor({ timeout: 12000 }).catch(async error => {
    console.error('节钺令演练状态', await status.innerText(), await pending.innerText(), await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.sent));
    throw error;
  });
  assert.deepEqual(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.sent), ['查询', [15, false, false], '查询']);
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.jieyueReplies === 1);
  assert.deepEqual(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.rewardWindows), []);
  await host.screenshot({ path: 'test-results/reward-issues/jieyue-sync.png' });
  await page.evaluate(() => {
    window.__SGS_TOOLBOX_DEMO__.scene.ged.A('NewCodexBuyPopWindow');
    window.Laya.ClassUtils.getClass('ActivityManager').SendGetNewJDRewardReq(16, false, false);
  });
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.jieyueReplies === 2);
  assert.deepEqual(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.rewardWindows), ['NewCodexBuyPopWindow', 'OldbackOneClickDrawAwdWin']);
  await page.evaluate(async () => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    const settings = api.settings.namespace('daily-rewards'), classes = window.Laya.ClassUtils;
    classes.getClass('TimerManager').ServerDate = new Date(2026, 11, 4);
    demo.sent.length = 0;
    demo.goods.GetGoodsNumByBaseID = id => id === 11981101 ? 1840 : 0;
    Object.assign(demo.configs['ff_task_daily.sgs'].root, {
      dailytask: [{ id: 54, reward: 147, stime: '20261201T000000', etime: '20261231T235959' }],
      dailyreward: [
        { teamid: 147, id: 17, point: 1600, item: '112301,1', ffitem: '200501,1' },
        { teamid: 147, id: 18, point: 1700, item: '100011,200' },
        { teamid: 147, id: 19, point: 1800, item: '100401,3', ffitem: '8100201,1' },
      ],
    });
    const serverPremium = [17];
    Object.assign(classes.getClass('ActivityManager'), { HasNewJDRewardRed: false, HasJDRewardRed: true, hadBuyJD: true,
      JDHaveRewardList: [], JDHaveRewardList_bp: [],
      SendGetJDInfoReq() { demo.sent.push('军典查询'); this.JDHaveRewardList = [17, 18, 19]; this.JDHaveRewardList_bp = [...serverPremium]; },
      SendGetJDRewardReq(id, high, all) { demo.sent.push([id, high, all]); serverPremium.push(id); },
    });
    settings.set('account:41:attempts', { day: '2026-12-04', items: {
      'activity:jd:tier:54:17:1': { status: 'unconfirmed', label: '军典第 17 档豪华奖励' },
      'activity:jd:tier:54:18:1': { status: 'unconfirmed', label: '军典第 18 档豪华奖励' },
    } });
    settings.set('account:41:options', { ...settings.get('account:41:options'), automatic: false });
    await api.manager.reload('daily-rewards');
  });
  await pending.getByText('待核对 · 军典 16 级豪华奖励', { exact: true }).waitFor();
  assert.equal(await pending.getByText('17 级').count(), 0);
  await host.locator('[data-reward-option=automatic]').click();
  await status.filter({ hasText: '本轮完成，已确认领取 1 项' }).waitFor();
  assert.equal(await pending.isHidden(), true);
  assert.deepEqual(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.sent), ['军典查询', [19, true, false], '军典查询']);
  await host.screenshot({ path: 'test-results/reward-issues/judian-empty-tier.png' });
  await page.evaluate(() => {
    const classes = window.Laya.ClassUtils;
    classes.getClass('TimerManager').ServerDate = new Date(2026, 10, 13);
    classes.getClass('ActivityManager').HasJDRewardRed = false;
  });
  await page.evaluate(async () => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    const settings = api.settings.namespace('daily-rewards');
    const task = {
      id: 7003, IsNewQusetType: true, HasServerData: true, IsFromServer: true, completeTimes: 163,
      condition_data: [{ condition_id: 0, condition_cnt: 1 }], TaskConditions: [{ reqType: 128, MaxCount: 1 }],
      baseVo: { name: '拥有1个5阶武将', maxComplete: 607, CanOneReceive: false, HaveSelectReward: false, TaskRewardItem: [{ ItemID: 123, ItemNum: 4 }] },
      get CanRewardCount() { return this.condition_data[0].condition_cnt; },
      get CanAward() { return this.CanRewardCount > 0; },
    };
    const classes = window.Laya.ClassUtils, getClass = classes.getClass.bind(classes);
    const quests = { allTasks: [task], GetServerTaskDataByTaskID: id => id === task.id ? task : undefined,
      getTaskListFromServer() { demo.scene.proxy.event('decodeUserQuestInfoRep'); }, UpTaskState() {} };
    classes.getClass = name => name === 'ActivityQuestManager' ? quests : getClass(name);
    demo.tasks.allTasks = [];
    demo.ranked.NewPWDailyRewardId = 2;
    demo.tasks.RequestTaskAward = (id, choice, count) => {
      demo.sent.push([id, choice, count]);
      task.completeTimes++;
      setTimeout(() => { task.condition_data = [{ condition_id: 0, condition_cnt: 0 }]; }, 200);
    };
    demo.sent.length = 0;
    demo.refineTask = task;
    settings.set('account:41:attempts', { day: '2026-11-13', items: {} });
    settings.set('account:41:options', { ...settings.get('account:41:options'), tasks: true, activities: false });
    await api.manager.reload('daily-rewards');
  });
  await status.filter({ hasText: '本轮完成，已确认领取 1 项' }).waitFor();
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.refineTask.CanRewardCount === 0);
  assert.deepEqual(await page.evaluate(() => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    return [demo.sent, demo.refineTask.completeTimes, api.settings.namespace('daily-rewards').get('account:41:attempts').items['quest:7003:163'].status];
  }), [[[7003, 0, 0]], 164, 'confirmed']);
  await host.screenshot({ path: 'test-results/reward-issues/five-star-main-quest.png' });
  await host.evaluate(node => { node.style.maxHeight = '800px'; });
  await page.evaluate(async () => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    const settings = api.settings.namespace('daily-rewards');
    const quests = window.Laya.ClassUtils.getClass('ActivityQuestManager');
    const tiers = [600, 900].map((seconds, i) => ({
      id: 55602 + i, IsNewQusetType: true, HasServerData: true, IsFromServer: true,
      completeTimes: 0, CanRewardCount: 1, CanAward: true, HasAward: false,
      TaskConditions: [{ reqType: 6, reqId: 1, MaxCount: seconds }],
      baseVo: { name: i ? '在线奖励·二' : '在线奖励·一', prevTask: i ? 55602 : 0, maxComplete: 1,
        CanOneReceive: false, HaveSelectReward: false, TaskRewardItem: [{ ItemID: 11981101, ItemNum: 10 }] },
    }));
    // Receiving the dependent tier first must not delay it until the next
    // minute. A tavern-only packet must not finish the daily list either.
    quests.allTasks = [...tiers].reverse();
    quests.GetServerTaskDataByTaskID = id => tiers.find(task => task.id === id);
    quests.getTaskListFromServer = () => {
      if (demo.onlineClaimed) tiers[0].HasAward = true;
      const info = tiers.map(task => ({ quest_id: task.id, rewarded: task.HasAward,
        condition_data: [{ condition_id: 0, condition_cnt: task.TaskConditions[0].MaxCount }] }));
      for (const part of [[{ quest_id: 161114 }], ...info.map(row => [row])]) {
        demo.scene.proxy.event('decodeUserQuestInfoRep', { Protocol: { Data: { ProtoObj: { info: part } } } });
      }
    };
    demo.sent.length = 0;
    demo.tasks.RequestTaskAward = (...args) => {
      demo.sent.push(args);
      quests.GetServerTaskDataByTaskID(args[0]).HasAward = true;
    };
    settings.set('account:41:attempts', { day: '2026-11-13', items: {
      'quest:55602:0': { status: 'unconfirmed', label: '在线奖励·一（任务 55602）', workflowGroup: 'quest:55602' },
    } });
    await api.manager.reload('daily-rewards');
  });
  await status.filter({ hasText: '本轮已确认 0 项，另有 1 项待核对' }).waitFor();
  assert.equal(await pending.innerText(), '待核对 · 在线奖励·一（任务 55602）');
  assert.deepEqual(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.sent), []);
  await pending.scrollIntoViewIfNeeded();
  await host.screenshot({ path: 'test-results/reward-issues/online-pending.png' });
  await page.evaluate(async () => {
    window.__SGS_TOOLBOX_DEMO__.onlineClaimed = true;
    await window[Symbol.for('sgs.ol.toolbox.core')].manager.reload('daily-rewards');
  });
  await status.filter({ hasText: '本轮完成，已确认领取 1 项' }).waitFor();
  assert.equal(await pending.isHidden(), true);
  assert.deepEqual(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.sent), [[55603, 0, 0]]);
  await status.scrollIntoViewIfNeeded();
  await host.screenshot({ path: 'test-results/reward-issues/online-reconciled.png' });
  await host.evaluate(node => { node.style.maxHeight = '480px'; });
  await page.evaluate(async () => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    const settings = api.settings.namespace('daily-rewards');
    const [item, gift] = demo.mail.systemMailList;
    item.read = 1;
    gift.read = 1;
    demo.sent.length = 0;
    settings.set('account:41:attempts', { day: '2026-11-13', items: {
      'mail:1011': { status: 'unconfirmed', label: '邮件道具附件', at: 10, flowVersion: 3 },
      'mail:1012': { status: 'unconfirmed', label: '邮件礼包附件', at: 11, flowVersion: 3 },
    } });
    settings.set('account:41:options', { ...settings.get('account:41:options'), mail: true, tasks: false });
    await api.manager.reload('daily-rewards');
  });
  await status.filter({ hasText: '本轮已确认 1 项，另有 1 项待核对' }).waitFor();
  assert.deepEqual(await page.evaluate(() => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    const { items } = api.settings.namespace('daily-rewards').get('account:41:attempts');
    return [demo.sent, demo.mailReads, demo.mail.systemMailList.length, items['mail:1011'].status, items['mail:1012'].status];
  }), [[['邮件附件', '1011']], [], 2, 'confirmed', 'unconfirmed']);
  await host.screenshot({ path: 'test-results/reward-issues/read-unclaimed-mail.png' });
  await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].manager.reload('daily-rewards'));
  await status.filter({ hasText: '本轮已确认 0 项，另有 1 项待核对' }).waitFor();
  assert.equal(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.sent.length), 1);
  const rewardConfig = JSON.parse(await readFile('tests/fixtures/rewards-privilege-military-config.json', 'utf8'));
  const catalog = JSON.parse(await readFile('release/market/catalog.json', 'utf8'));
  const rewardPackage = JSON.parse(await readFile(`release/market/${catalog.plugins.find(item => item.id === 'daily-rewards').packageUrl}`, 'utf8'));
  const start = Date.parse('2026-11-13T16:00:00+08:00') / 1000;
  await page.evaluate(async ({ rewardConfig, rewardPackage, start }) => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    const settings = api.settings.namespace('daily-rewards'), proxy = demo.scene.proxy;
    demo.configs['ff_dbs_pay_gift.sgs'] = rewardConfig.pay;
    demo.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'] = rewardConfig.goods;
    demo.sent.length = 0;
    const cards = Object.assign(Object.create(Object.getPrototypeOf(demo.mail)), { _events: {}, proxy,
      IsCardActive: id => id === 2, IsClaimedToday: () => false,
      GetCardStateById: () => ({ start_time: { toNumber: () => start } }), getSec: value => value.toNumber(),
      SendNewPrivilegeCardDataReq() { this.event('UPDATE_NEW_PRIVILEGE_CARD_DATA'); },
      SendNewPrivilegeCardDailyRewardReq(id) {
        demo.sent.push(id);
        proxy.event(160121, { Protocol: { Data: { ProtoObj: { card_id: id, result: 1 } } } });
      },
    });
    proxy.on(160119, cards, () => {});
    await api.manager.install(rewardPackage);
    settings.set('account:41:attempts', { day: '2026-11-13', items: {
      'welfare:new-card:2': { status: 'confirmed', at: Date.parse('2026-11-13T08:00:00+08:00') },
    } });
    settings.set('account:41:options', { schemaVersion: 2, automatic: true, sign: false, mail: false, tasks: false, welfare: true, activities: false, codes: false });
    await api.manager.reload('daily-rewards');
  }, { rewardConfig, rewardPackage, start });
  await status.filter({ hasText: '本轮完成，已确认领取 1 项' }).waitFor();
  assert.deepEqual(await page.evaluate(start => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    const { items } = api.settings.namespace('daily-rewards').get('account:41:attempts');
    return [demo.sent, items['welfare:new-card:2'].status, items[`welfare:new-card:2:${start}`].status];
  }, start), [[2], 'confirmed', 'confirmed']);
  await host.screenshot({ path: 'test-results/reward-issues/weekly-card-renewal.png' });
  await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].manager.reload('daily-rewards'));
  await status.filter({ hasText: '本轮完成，已确认领取 0 项' }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.sent), [2]);

  await page.evaluate(async () => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    const settings = api.settings.namespace('daily-rewards'), dispatcher = demo.scene.ged;
    const classes = window.Laya.ClassUtils, getClass = classes.getClass.bind(classes);
    const free = [], paid = [];
    demo.sent.length = 0;
    demo.rewardWindows.length = 0;
    demo.shanheReplies = 0;
    class SpecialRewardWindow {
      UpdateWindow(_items, type) { demo.rewardWindows.push(`update:${type}`); }
    }
    classes.getClass = name => name === 'GetPropSpecialWindow' ? SpecialRewardWindow :
      name === 'ActivityManager' ? null : getClass(name);
    const activity = Object.assign(Object.create(Object.getPrototypeOf(demo.mail)), { _events: {},
      RogueBPPeriodId: 7, RogueBPQuerySucceeded: false, IsRogueBPInPeriod: () => true,
      RogueBPHaveRewardList: [], RogueBPHaveRewardList_bp: [], RogueBPScore: 100, HadBuyRogueBP: false,
      ReqRogueBPInfo() {
        demo.sent.push('行牒查询');
        this.RogueBPHaveRewardList = free.slice(); this.RogueBPHaveRewardList_bp = paid.slice();
        this.RogueBPQuerySucceeded = true;
        this.event('ROGUE_BP_INFO_SUC');
      },
      SendGetRogueBPRwdReq(id, high, all) {
        demo.sent.push([id, high, all]);
        (high ? paid : free).push(id);
        this.RogueBPHaveRewardList = free.slice(); this.RogueBPHaveRewardList_bp = paid.slice();
        this.event('ROGUE_BP_REWARD_REP');
        if (!this.HadBuyRogueBP) setTimeout(() => {
          dispatcher.A('OldbackOneClickDrawAwdWin', [], true, 2061);
          dispatcher.A('GetPropSpecialWindow', [], 2061);
          new SpecialRewardWindow().UpdateWindow([], 2061);
          demo.shanheReplies++;
        }, 30);
      },
    });
    demo.scene.proxy.on(102120, activity, () => {});
    demo.configs['ff_task_daily.sgs'] = { root: {
      roguebp: [{ id: 7, reward: 301, stime: '20261101T000000', etime: '20261130T235959' }],
      abbreviation: [{ Short: 'g', Long: 'teamid' }, { Short: 'p', Long: 'point' }],
      roguereward: [
        { g: 301, id: 1, p: 0, item: '100011,200', ffitem: '100011,200' },
        { g: 301, id: 2, p: 100, item: '9020101,100', ffitem: '100011,300' },
        { g: 301, id: 3, p: 1000, item: '100011,400' },
      ],
    } };
    settings.set('account:41:attempts', { day: '2026-11-13', items: {} });
    settings.set('account:41:options', { ...settings.get('account:41:options'), welfare: false, activities: true, excludeBeans: true });
    await api.manager.reload('daily-rewards');
  });
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.shanheReplies === 1);
  assert.deepEqual(await page.evaluate(() => {
    const demo = window.__SGS_TOOLBOX_DEMO__;
    return [demo.sent, demo.rewardWindows];
  }), [['行牒查询', [1, false, false]], []]);
  await host.screenshot({ path: 'test-results/reward-issues/shanhe-codex.png' });
  await page.evaluate(() => {
    const demo = window.__SGS_TOOLBOX_DEMO__;
    demo.scene.ged.A('GetPropCommonWindow', [], 2061);
    demo.scene.ged.A('RogueCodexBuyWindow');
    demo.scene.proxy._events[102120][0].caller.SendGetRogueBPRwdReq(2, false, false);
  });
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.shanheReplies === 2);
  assert.deepEqual(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.rewardWindows),
    ['GetPropCommonWindow', 'RogueCodexBuyWindow', 'OldbackOneClickDrawAwdWin', 'GetPropSpecialWindow', 'update:2061']);
  await page.evaluate(async () => {
    const demo = window.__SGS_TOOLBOX_DEMO__;
    demo.scene.proxy._events[102120][0].caller.HadBuyRogueBP = true;
    await window[Symbol.for('sgs.ol.toolbox.core')].manager.reload('daily-rewards');
  });
  await page.waitForFunction(() => {
    const settings = window[Symbol.for('sgs.ol.toolbox.core')].settings.namespace('daily-rewards');
    return settings.get('account:41:attempts').items['activity:shanhe:tier:7:2:1']?.status === 'confirmed';
  });
  assert.deepEqual(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.sent),
    ['行牒查询', [1, false, false], [2, false, false], '行牒查询', [2, true, false]]);

  await page.clock.install();
  await page.reload();
  await page.waitForFunction(() => window[Symbol.for('sgs.ol.toolbox.core')]?.manager?.list().some(p => p.active));
  await page.getByRole('button', { name: '准备扩展领奖演练', exact: true }).click();
  await page.evaluate(async () => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    const settings = api.settings.namespace('daily-rewards'), id = 12130101;
    const classes = window.Laya.ClassUtils, getClass = classes.getClass.bind(classes);
    const welfare = getClass('WelfareManger'), proxy = demo.scene.proxy;
    Object.assign(welfare.JbpUserData, {
      Status: 1, HasTriggerEvent: true, EventId: 1, PeachList: undefined,
      EventRewards: [{ goodId: 21277001, goodCnt: 3 }],
    });
    welfare.GetCardDataByType = () => null;
    getClass('GuildManager').LeftFreeDrumTimes = 0;
    demo.self.TotalYuanBao = 200;
    demo.configs['ff_jubaopen.sgs'].root.award[0].needMoney = 100;
    demo.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'] = { root: { goodslist: { goods: [
      { ID: id, name: '砍树道具', yuanbao: 100, tongqian: 0 }, { ID: 100016, name: '元宝' },
    ] } } };
    let stock = 0, attempts = 0;
    demo.goods.GetGoodsNumByBaseID = itemId => itemId === id ? stock : 0;
    const shop = Object.assign(Object.create(Object.getPrototypeOf(demo.mail)), { _events: {}, proxy,
      GetBuyMsg(itemId, count, discount, type, price) {
        return { GoodsCount: 1, BuyType: 1, UsingType: 0, IsSelfBuy: true, GoodsList: [
          { ItemID: itemId, ItemNum: count, Discount: discount, PriceYuanBao: price, PriceTongQian: 0 },
        ] };
      },
    });
    proxy.G = function (message) {
      if (this.useNewPB) message = message.OldProtocalToPb();
      if (this.cacheStarted) return this.addProtocolToCacheList(message, this.CACHE_TYPE_SEND);
      const item = message.GoodsList[0];
      if (++attempts === 1) {
        demo.sent.push(['购买无回执', item.ItemID]);
        return;
      }
      demo.sent.push(['购买回执', item.ItemID, item.PriceYuanBao]);
      shop.event('SHOP_BUY_ITEM', item.ItemID);
      setTimeout(() => { stock++; demo.sent.push(['道具到账', item.ItemID]); }, 180);
    };
    const collect = welfare.ReqJbpAwd.bind(welfare);
    welfare.ReqJbpAwd = itemId => {
      stock--;
      demo.treeEncounterGranted = welfare.JbpUserData.EventRewards.map(({ goodId, goodCnt }) => [goodId, goodCnt]);
      collect(itemId);
    };
    const bless = { FreeBlessItemEnough: true };
    classes.getClass = name => name === 'GameShopManager' ? shop : name === 'BlessManager' ? bless : getClass(name);
    demo.sent.length = 0;
    settings.set('account:41:attempts', { day: '2026-11-13', items: {
      'welfare:tree:item': { status: 'unconfirmed', treePurchase: `0:1:${id}` },
    } });
    settings.set('account:41:options', { schemaVersion: 2, automatic: true, welfare: true, sign: false, mail: false, tasks: false, activities: false, codes: false });
    await api.manager.reload('daily-rewards');
  });
  const freeTree = host.locator('[data-tree-paid=false]'), paidTree = host.locator('[data-tree-paid=true]');
  assert.equal(await freeTree.getAttribute('aria-pressed'), 'true');
  assert.match(await host.locator('.reward-tree-title').innerText(), /每次最多 200 元宝/);
  await page.clock.fastForward(3000);
  await status.filter({ hasText: '本轮完成，已确认领取 0 项' }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.sent), [], 'old attempts are not purchase consent');
  await paidTree.press('Enter');
  assert.equal(await paidTree.getAttribute('aria-pressed'), 'true');
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.sent.some(call => call[0] === '购买无回执'));
  await page.clock.fastForward(8500);
  await status.filter({ hasText: '发财树本轮未收到确认，下轮会按游戏状态继续' }).waitFor();
  const firstStatus = await status.innerText();
  for (const width of [248, 280, 420]) {
    await host.evaluate((el, value) => { el.style.width = value + 'px'; }, width);
    for (const offset of [-2, -1, 0, 2]) {
      await host.evaluate((el, value) => el.style.setProperty('--sgs-font-offset', value + 'px'), offset);
      assert.ok(await status.evaluate(el => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth));
    }
  }
  await host.evaluate(el => el.style.removeProperty('--sgs-font-offset'));
  await page.clock.fastForward(62000);
  await status.filter({ hasText: '本轮完成，已确认领取 2 项' }).waitFor();
  const tree = await page.evaluate(() => {
    const api = window[Symbol.for('sgs.ol.toolbox.core')], demo = window.__SGS_TOOLBOX_DEMO__;
    const { items } = api.settings.namespace('daily-rewards').get('account:41:attempts');
    return { operations: demo.sent, purchase: items['welfare:tree:item'].status,
      pickup: items['welfare:tree:claim'].status, encounterGranted: demo.treeEncounterGranted };
  });
  assert.deepEqual(tree, { operations: [['购买无回执', 12130101], ['购买回执', 12130101, 100], ['道具到账', 12130101], ['砍树领奖', 12130101]], purchase: 'confirmed', pickup: 'confirmed', encounterGranted: [[21277001, 3]] });
  await host.screenshot({ path: 'test-results/reward-issues/tree-purchase.png' });
  await writeFile('test-results/reward-issues/tree-purchase.json', JSON.stringify({ version: rewardPackage.manifest.version, firstStatus, status: await status.innerText(), ...tree }, null, 2));
  assert.deepEqual(errors, []);
  console.log('PASS: daily reward issues, Jieyue tier, Judian empty tier, five-star quest, online quest reconciliation, mail recovery, weekly card renewal, Shanhe Codex popup scope, tree purchase recovery, and automatic tree encounters.');
} finally { await browser.close(); await market.close(); }
