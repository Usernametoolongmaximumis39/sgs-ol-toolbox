import { read } from '../../shared/safe-read.js';
import { officerRows, officerPoint, canClaimOfficer, officerClaim } from '../../shared/officer-tasks.js';
import { isReturnTask } from './return-tasks.js';
import { managerSpecs as welfareSpecs, planWelfare, prepareWelfare, confirmedWelfareAttempt } from './welfare.js';
import { managerSpecs as activitySpecs, planActivities, prepareActivities, currentTavernTaskIds } from './activities.js';
import { managerSpecs as codeSpecs, planCodes } from './codes.js';
import { excludedReward, rewardExclusions } from './exclusions.js';
import { managerSpecs as questSpecs, planActivityQuests, prepareActivityQuests } from './quest-rewards.js';
import { managerSpecs as flipSpecs, planFreeFlip } from './free-flip.js';
import { managerSpecs as freeWelfareSpecs, planFreeWelfare, prepareFreeWelfare } from './free-welfare.js';
import { DAILY_FREE_GIFT_KEY, DAILY_FREE_GIFT_LABEL } from './daily-free-gift.js';
import { planMailClaims, confirmedMailAttempt } from './mail-claims.js';
import { createMilitaryPopupGuard } from './military-popup.js';
import { confirmedJieyueAttempt, confirmedJudianAttempt, confirmedShanheAttempt, confirmedTunliangAttempt, describeJudianAttempt } from './military-rewards.js';
import { managerSpecs as exchangeSpecs } from './exchange-native.js';
import { nativeMethod } from './native-method.js';
import { findNativeListenerOwner } from '../../shared/native-manager.js';
export { nativeMethod } from './native-method.js';
// Read only existing client objects. Never instantiate managers or load Xiaochao.
const live = object => object && object.destroyed !== true;
const events = {
  LoginManager: ['ClientLoginCheckinInfoRep', 'ClientLoginCheckinPrizeRep', 20322, 20324, 'error'],
  MailManager: ['decodeClientGetMailNtf', 'DbsClientGetgmawardRep', 20343],
  TaskManager: ['SmsgTaskFailed', 'SmsgClientTaskRewardResponse', 22007, 22010, 22011],
  GiftManager: ['ClientPickupgiftbagRep', 21705],
  TimerManager: ['ClientPingMsg', 20096],
  TianTiManager: ['ClientTTLevelAwardRep', 'decodeClientGetTTrankDailyRewardResp', 23041, 170026],
};
const guards = {
  LoginManager: value => 'signDataInit' in value,
  MailManager: value => Array.isArray(value.systemMailList),
  TaskManager: value => typeof value.GetServerTaskDataByTaskID === 'function',
  GiftManager: value => typeof value.SendMySingleGift === 'function',
  TimerManager: value => read(() => value.ServerDate) instanceof Date,
  TianTiManager: value => typeof value.reqDailyReward === 'function',
};
for (const specs of [welfareSpecs, activitySpecs, codeSpecs, questSpecs, flipSpecs, freeWelfareSpecs, exchangeSpecs]) for (const [name, spec] of Object.entries(specs)) {
  events[name] = [...new Set([...(events[name] || []), ...(spec.events || [])])];
  const previous = guards[name];
  guards[name] = value => Boolean(read(() => previous?.(value)) || read(() => spec.guard(value)));
}
export function rows(value, limit = 2048) {
  if (Array.isArray(value)) return value.slice(0, limit);
  const found = new Set();
  const map = read(() => value._maps);
  const append = list => {
    for (let i = 0; i < Math.min(list.length, limit) && found.size < limit; i++) {
      if (list[i] != null) found.add(list[i]);
    }
  };
  if (map && typeof map === 'object') for (const key of Object.keys(map).slice(0, limit)) {
    const item = map[key];
    append(Array.isArray(item) ? item : [item]);
    if (found.size >= limit) return [...found];
  }
  for (const key of ['datum', '_objDatum']) {
    const list = read(() => value[key]);
    if (Array.isArray(list)) append(list);
  }
  return [...found];
}
export function createNativeAdapter(ctx, ready = () => true) {
  let goodsRoot, goodsIndex = new Map();
  function manager(name) {
    const validate = value => live(value) && typeof value === 'object' && read(() => guards[name](value));
    const type = read(() => ctx.game.getClass(name));
    if (validate(type)) return type;
    if (name === 'ActivityGameDataManager') {
      const scene = read(() => ctx.game.getScene());
      if (scene?.SceneName === 'DouDiZhu2023Scene' && validate(scene.adManager) &&
          scene.adManager.proxy === ctx.game.getServerProxy?.()) return scene.adManager;
    }
    for (const key of ['instance', '_instance', 's_instance', 'Instance']) {
      const d = type && Object.getOwnPropertyDescriptor(type, key);
      if (d && 'value' in d && validate(d.value)) return d.value;
    }
    return findNativeListenerOwner(read(() => ctx.game.getServerProxy()), events[name] || [], validate);
  }
  function account() {
    if (!ready()) return '';
    const login = manager('LoginManager');
    if (read(() => login.IsAccountLoggingOut) || read(() => login.IsOnLine) === false) return '';
    const self = read(() => ctx.game.getSelf?.()) || read(() => ctx.game.getClass('UserData').Self);
    const value = read(() => self.ClientId) || read(() => login.LoginUserName);
    return typeof value === 'number' || typeof value === 'string' ? String(value).slice(0, 128) : '';
  }
  function day() {
    if (!ready()) return '';
    const date = read(() => manager('TimerManager').ServerDate);
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  function config(file) {
    const shared = read(() => ctx.game.getConfigData?.(file.replace(/\.sgs$/, '')));
    if (shared) return shared;
    for (const owner of [ctx.window.CtrUtil, ctx.window.SystemContext]) for (const key of ['AllDatas', 'allDatas']) {
      const value = read(() => owner[key][file]);
      if (value) return value;
    }
    return null;
  }
  function signRows() {
    const direct = read(() => config('gn_zonghe.sgs').root.bigprize);
    if (Array.isArray(direct) && direct.length) return direct.slice(0, 400);
    // Native monthly indexing consumes the raw array. Use an existing index
    // when exposed, without invoking a singleton constructor or opening a view.
    const type = read(() => ctx.game.getClass('ZongHeConfig_json'));
    const index = read(() => Object.getOwnPropertyDescriptor(type, 'instance')?.value) ?? type;
    const month = Number(day().split('-')[1]);
    const cached = read(() => index.loginPriceDict.get(month));
    if (Array.isArray(cached) && cached.length) return cached.slice(0, 40);
    // The already-open daily sign view owns the parsed monthly reward list.
    const login = manager('LoginManager'), SignView = read(() => ctx.game.getClass('DailySignNewView'));
    for (const key of ['GET_LOGIN_REWARD', 'GET_LOGIN_REWARD_NEW', 'LOGIN_SIGN_DATA_UPDATE']) {
      const handlers = read(() => login._events[key]);
      for (const entry of Array.isArray(handlers) ? handlers.slice(0, 32) : [handlers]) {
        const view = read(() => entry.caller);
        if (live(view) && typeof SignView === 'function' && view instanceof SignView && Array.isArray(view.rewardList)) return view.rewardList.slice(0, 40);
      }
    }
    return [];
  }
  const sendMilitaryQuietly = createMilitaryPopupGuard(ctx, account);
  const adapter = { manager, ready, account, day, config, signRows, sendMilitaryQuietly, shanheState: { snapshot: null },
    confirmedAttempt: (actionKey, _entry, syncedJudian) => {
      const sign = /^sign:(\d+):([125])$/.exec(actionKey);
      if (sign) {
        const login = manager('LoginManager');
        const field = { 1: 'SubCheckGetInfo', 2: 'VipPrizeGetInfo', 5: 'AddupprizeDays' }[sign[2]];
        return login?.signDataInit === true && has(login[field], sign[1]);
      }
      const ranked = /^ranked:([12])$/.exec(actionKey);
      if (ranked) return Number(manager('TianTiManager')?.NewPWDailyRewardId) >= Number(ranked[1]);
      const beans = /^free-beans:(\d+)$/.exec(actionKey);
      if (beans) return Number(manager('ActivityGameDataManager')?.DdzFreeBeanCount) > Number(beans[1]);
      const chapter = /^main-chapter:(\d+)$/.exec(actionKey);
      if (chapter) {
        const tasks = manager('TaskManager');
        return tasks?.mainRewardInfo != null && tasks.IsGetChapterReward?.(Number(chapter[1])) === true;
      }
      const tavern = /^tavern-task:(\d+)$/.exec(actionKey);
      if (tavern) {
        const id = Number(tavern[1]);
        if (!currentTavernTaskIds(adapter).includes(id)) return false;
        const task = manager('ActivityQuestManager')?.GetServerTaskDataByTaskID?.(id) ??
          manager('TaskManager')?.GetServerTaskDataByTaskID?.(id);
        return task?.HasAward === true;
      }
      const officer = /^officer-task:(\d+)$/.exec(actionKey);
      if (officer) return officerPoint(manager('OfficerManager'), Number(officer[1])) === 0;
      const task = /^task:(\d+)$/.exec(actionKey);
      if (task) return read(() => manager('TaskManager').GetServerTaskDataByTaskID(Number(task[1])).HasAward) === true;
      return confirmedJudianAttempt(adapter, actionKey, syncedJudian) || confirmedJieyueAttempt(adapter, actionKey) ||
        confirmedTunliangAttempt(adapter, actionKey) || confirmedShanheAttempt(adapter, actionKey) ||
        confirmedWelfareAttempt(adapter, actionKey) || confirmedMailAttempt(adapter, actionKey);
    },
    describeAttempt(actionKey) {
      if (actionKey === DAILY_FREE_GIFT_KEY) return { label: DAILY_FREE_GIFT_LABEL };
      if (actionKey.startsWith('activity:jd:tier:')) return describeJudianAttempt(adapter, actionKey);
      const match = /^task:(\d+)$/.exec(actionKey);
      if (!match) return null;
      const task = read(() => manager('TaskManager').GetServerTaskDataByTaskID(Number(match[1])));
      return { label: taskLabel(task, match[1]), reason: task ? taskSkipReason(task) : '', excluded: isReturnTask(task) };
    },
    goods(id) {
      const root = config('sys_gs_dbs_fs_goodsbaseinfo.sgs')?.root;
      if (goodsRoot !== root) {
        goodsRoot = root; goodsIndex = new Map();
        const fields = new Map(rows(root?.abbreviation?.field).map(field => [field.Short, field.Long]));
        for (const row of (Array.isArray(root?.goodslist?.goods) ? root.goodslist.goods.slice(0, 200000) : [])) {
          const expanded = Object.fromEntries(Object.entries(row).map(([key, value]) => [fields.get(key) || key, value]));
          goodsIndex.set(Number(expanded.ID), expanded);
        }
      }
      return goodsIndex.get(id) || null;
    },
    class: name => read(() => ctx.game.getClass(name)),
    proxy: () => read(() => ctx.game.getServerProxy()),
    signal: ctx.scope?.signal,
    loadConfig: (name, options) => ctx.game.loadConfigData?.(name.replace(/\.sgs$/, ''), options),
    self: () => read(() => ctx.game.getSelf?.()) || read(() => ctx.game.getClass('UserData').Self),
    async prepare(selected, context = {}) {
      const preparation = { ...adapter, signal: context.signal || adapter.signal, valid: context.valid || (() => !adapter.signal?.aborted) };
      const needsItems = (selected.sign || selected.mail || selected.tasks || selected.welfare || selected.activities) &&
        rewardExclusions.some(([key]) => selected[key]);
      const needsGiftTable = (selected.codes && selected.codeText?.trim()) ||
        (selected.mail && needsItems && [...rows(manager('MailManager')?.systemMailList), ...rows(manager('MailManager')?.friendMailList)].some(mail => Number(mail?.AttachmentType) === 1));
      const results = await Promise.allSettled([
        prepareFreeWelfare(preparation, selected),
        prepareWelfare(preparation, selected),
        needsItems ? adapter.loadConfig('sys_gs_dbs_fs_goodsbaseinfo') : null,
        needsGiftTable ? adapter.loadConfig('gn_dbs_giftbag', { signal: preparation.signal }) : null,
        selected.tasks && needsItems && manager('TianTiManager') ? adapter.loadConfig('mod_new_ttrank_config') : null,
        selected.sign && !signRows().length ? adapter.loadConfig('gn_zonghe') : null,
        selected.tasks && manager('OfficerManager')?.TaskStatusDic && !config('h5_officer.sgs') ? adapter.loadConfig('h5_officer') : null,
        prepareActivities(preparation, selected), prepareActivityQuests(preparation, selected),
      ]);
      return { dailyFreeGiftCount: results[0].value, treeReady: results[1].value === true, questInfo: results.at(-1).value,
        incomplete: results.some(result => result.status === 'rejected') };
    },
  };
  return adapter;
}

const has = (list, item) => Array.isArray(list) && list.some(value => Number(value) === Number(item));
const idOf = task => Number(task?._id ?? task?.id ?? task?.taskId ?? task?.baseVo?._id ?? task?.baseVo?.id);
const taskLabel = (task, id) => {
  const base = task?.baseVo, name = base?.name || base?.Name || base?._name;
  return typeof name === 'string' && name.trim() ? `${name.trim().slice(0, 120)}（任务 ${id}）` : `任务 ${id}`;
};
export function taskSkipReason(task, { allowSelection = false, allowRepeat = false } = {}) {
  const base = task?.baseVo;
  if (!base || task.CanAward !== true || task.HasAward === true) return '尚不可领取';
  if (task.HasExpired === true || task.hasExpired === true || base.IsEffectServerTimeStart === false || base.EffectClientTime === false) return '已过期或尚未开始';
  if (isReturnTask(task)) return '回归任务已排除，请在游戏内手动领取';
  // Modern G1t.TaskSelectReward enumerates ALL ordinary rewards as selectable
  // view rows even when SelectRewards=0. Its explicit native boolean, rather
  // than the presence of those rows, determines whether a choice is required.
  const ordinaryModernRewards = task.IsNewQusetType === true && base.HaveSelectReward === false;
  if (!allowSelection && (task.HaveSelectReward || base.HaveSelectReward || base.haveSelectReward ||
      (!ordinaryModernRewards && (rows(base.TaskSelectReward).length || rows(base.taskSelectReward).length || rows(task.taskSelectReward).length)))) return '需要选择奖励，请在待选奖励中选择';
  if (task.IsBuyTask || base.IsBuyTask) return '购买任务';
  const conditions = rows(task.TaskConditions || task.taskConditions, 64);
  // REQ_USE_ITEM_NUM records uses already made. Only accept the two matching
  // native counters, never an exchange, a second condition or a cost in Desc.
  const counter = conditions[0];
  const usedItem = task.IsNewQusetType === true && conditions.length === 1 &&
    Number(counter?.reqType ?? counter?._reqType) === 19 && Number(task.completeTimes) === 0 &&
    Number(base.maxComplete ?? base._maxComplete) === 1 && Array.isArray(task.condition_data) &&
    task.condition_data.some(row => (row?.condition_id ?? 0) === Number(counter.reqId) - 1 &&
      Number.isSafeInteger(row?.condition_cnt) && row.condition_cnt >= Number(counter.MaxCount));
  const progressTitle = value => {
    const match = usedItem && /^(?:累计)?消耗(\d+)个(招募令|皮肤包)$/.exec(value);
    return match && Number(match[1]) > 0 && Number(counter.MaxCount) === Number(match[1]) &&
      Number(counter.Param1) === (match[2] === '招募令' ? 8100201 : 435401);
  };
  const titles = [base.name, base.Name, base._name].filter(value => !progressTitle(value));
  const description = [...titles, base.desc, base.Desc, base._desc].filter(value => typeof value === 'string').join(' ');
  const claimDescription = description.replace(/累计消耗\s*\d+\s*银两/g, '');
  if (/兑换|兑取|换取|消耗|扣除|合成|盲盒/.test(claimDescription) || conditions.some(item => Number(item?.reqType ?? item?._reqType) === 30)) return '兑换或消耗任务';
  if (!allowRepeat && (Number(task.CanRewardCount) > 1 || Number(base.maxComplete ?? base._maxComplete) > 1)) return '多次奖励需手动处理';
  if (task.TaskCompeleMax === true) return '任务次数已满';
  if ([97, 98, 126, 127, 161114, 161115, 161116].includes(idOf(task))) return '特殊任务需手动处理';
  return '';
}

export function planRewards(adapter, selected = {}, { welfareValid, treeAuthorized, questInfo, beansOnly } = {}) {
  const actions = [], notes = [], cycle = adapter.day();
  const reservedIds = currentTavernTaskIds(adapter);
  const note = (category, text) => notes.push({ category, text });
  const section = (category, label, fn) => {
    try { fn(); }
    catch { notes.push({ category, text: label + '数据读取异常，请稍后重新检查', incomplete: true }); }
  };
  if (selected.sign) section('sign', '签到', () => {
    const manager = adapter.manager('LoginManager'), request = nativeMethod(manager, 'RequestLoginPrize', ['.bigdays=', '.reqtype=']);
    if (!manager?.signDataInit || !request || !Array.isArray(manager.CheckInfo) || !Array.isArray(manager.SubCheckGetInfo)) note('sign', '签到数据或领取接口尚未就绪');
    else {
      // CheckInfo.length is the client's signed-day count, not the date of month.
      const self = adapter.self(), month = Number(cycle.split('-')[1]);
      const config = adapter.signRows().filter(row => Number(row?.month ?? row?.Month) === month);
      const current = () => adapter.manager('LoginManager') === manager && !manager.destroyed && manager.signDataInit;
      for (let day = 1; day <= Math.min(manager.CheckInfo.length, 31); day++) if (!has(manager.SubCheckGetInfo, day)) actions.push({
        key: `sign:${day}:1`, category: 'sign', label: `签到第 ${day} 天`, manager,
        rewards: () => {
          const row = config.find(row => Number(row.loginday ?? row.LoginDay) === day);
          return row?.goods ?? row?.Goods;
        },
        eligible: () => current() && manager.CheckInfo.length >= day && !has(manager.SubCheckGetInfo, day),
        done: () => current() && has(manager.SubCheckGetInfo, day), send: () => request(day, 1),
      });
      if (!config.length) note('sign', '额外及累计签到配置未就绪；打开游戏签到页后再执行');
      for (const row of config) {
        const day = Number(row.loginday ?? row.LoginDay);
        if (!Number.isInteger(day) || day < 1 || day > 31) continue;
        const vip = Number(row.doubleVipLevel ?? row.DoubleVipLevel), officer = Number(row.officer ?? row.Officer);
        const extra = () => (vip > 0 && Number(self?.VipActiveLevel) >= vip) || (officer > 0 && Number(self?.OfficerLevel) >= officer);
        if (day <= manager.CheckInfo.length && extra() && Array.isArray(manager.VipPrizeGetInfo) && !has(manager.VipPrizeGetInfo, day)) actions.push({
          key: `sign:${day}:2`, category: 'sign', label: `签到第 ${day} 天额外奖励`, manager,
          rewards: () => row.goods ?? row.Goods,
          eligible: () => current() && day <= manager.CheckInfo.length && extra() && has(manager.SubCheckGetInfo, day) && !has(manager.VipPrizeGetInfo, day),
          done: () => current() && has(manager.VipPrizeGetInfo, day), send: () => request(day, 2),
        });
        if ((row.totalRewards || row.TotalGoods) && day <= Number(manager.TotalSignNum) && Array.isArray(manager.AddupprizeDays) && !has(manager.AddupprizeDays, day)) actions.push({
          key: `sign:${day}:5`, category: 'sign', label: `累计签到 ${day} 天`, manager,
          rewards: () => row.totalRewards ?? row.TotalGoods,
          eligible: () => current() && day <= Number(manager.TotalSignNum) && !has(manager.AddupprizeDays, day),
          done: () => current() && has(manager.AddupprizeDays, day), send: () => request(day, 5),
        });
      }
    }
  });
  section('mail', '邮件', () => {
    const mail = planMailClaims(adapter, selected, rows); actions.push(...mail.actions); notes.push(...mail.notes);
  });
  if (selected.tasks) section('tasks', '官阶任务', () => {
    const manager = adapter.manager('TaskManager');
    const officer = adapter.manager('OfficerManager');
    const officerTasks = officerRows(read(() => adapter.config('h5_officer.sgs')));
    for (const row of officerTasks) reservedIds.push(row.taskid);
    if (officer?.TaskStatusDic) {
      if (!officerTasks.length) note('tasks', '官阶任务配置尚未就绪');
      for (const row of officerTasks) {
        if (!(officerPoint(officer, row.id) > 0)) continue;
        const eligible = () => adapter.manager('OfficerManager') === officer && !officer.destroyed
          && canClaimOfficer(officer, adapter.self?.(), row)
          && manager?.GetServerTaskDataByTaskID?.(row.taskid)?.baseVo?.IsHideForCurrentForm !== true;
        if (!eligible()) continue;
        const claim = officerClaim(officer, row.id);
        const name = manager?.GetServerTaskDataByTaskID?.(row.taskid)?.baseVo?.name || row.typeName || '';
        actions.push({ key: `officer-task:${row.id}`, category: 'tasks', label: `官阶任务 · ${name}（${row.id}）`, manager: officer,
          rewards: [{ name: '帅点' }], eligible, done: () => adapter.manager('OfficerManager') === officer && officerPoint(officer, row.id) === 0,
          send: () => eligible() && claim.send(), releaseClaim: claim.release });
      }
    }
  });
  if (selected.tasks) section('tasks', '任务', () => {
    const manager = adapter.manager('TaskManager'), request = nativeMethod(manager, 'RequestTaskAward', ['TaskRewardSelectWindow']);
    if (!manager || !request) note('tasks', '任务数据或领奖接口尚未就绪');
    else {
      const all = [...rows(manager.allTasks, 10000), ...rows(manager.dailyTasks), ...rows(manager.taskLocalConditionDict), ...rows(manager.typeTaskDict)];
      const seen = new Set(reservedIds);
      for (const task of all) {
        const id = read(() => idOf(task));
        if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
        seen.add(id);
        const current = () => read(() => adapter.manager('TaskManager') === manager && !manager.destroyed && manager.GetServerTaskDataByTaskID?.(id));
        const initial = read(() => manager.GetServerTaskDataByTaskID?.(id));
        // A modern quest exposed in both lists must not bypass the quest
        // progress check or acquire a second, independent ledger key.
        if (!initial || read(() => initial.IsNewQusetType === true || initial.IsFromServer === false) !== false) continue;
        const reason = read(() => taskSkipReason(initial));
        if (reason === undefined) { note('tasks', '任务 ' + id + ' 数据尚未就绪'); continue; }
        if (reason) {
          if (initial.CanAward === true && initial.HasAward !== true) note('tasks', `${taskLabel(initial, id)}：${reason}`);
          continue;
        }
        const proxy = read(() => manager.proxy) || adapter.proxy?.();
        const reply = event => {
          const p = event?.Protocol ?? event;
          return !p?.errCode && Number(p?.TaskID) === id && adapter.manager('TaskManager') === manager ? p : null;
        };
        actions.push({ key: `task:${id}`, category: 'tasks', label: taskLabel(initial, id), manager,
          confirmations: proxy ? ['SmsgClientTaskRewardResponse', 22010].map(event => ({ manager: proxy, event,
            accept: message => { const count = reply(message)?.CompleteTimes; return Number.isSafeInteger(count) && count >= 0; } })) : [],
          rejections: proxy ? ['SmsgTaskFailed', 22007].map(event => ({ manager: proxy, event,
            accept: message => Number.isInteger(reply(message)?.ErrorCode),
            text: message => `任务领取失败（游戏错误码 ${reply(message)?.ErrorCode}），请在游戏内核对` })) : [],
          rewards: () => current()?.baseVo?.TaskRewardItem ?? current()?.baseVo?.taskRewardItem ?? current()?.TaskRewardItem,
          eligible: () => { const item = current(); const prev = Number(item?.baseVo?.prevTask); return !!item && item.IsFromServer !== false && !item.IsNewQusetType && !taskSkipReason(item) && (!prev || manager.GetServerTaskDataByTaskID(prev)?.HasAward === true); },
          done: () => current()?.HasAward === true,
          send: () => request(id, 0, current()?.baseVo?.CanOneReceive === false ? 0 : Math.max(0, Math.min(1, Number(current()?.CanRewardCount) || 0))),
        });
      }
    }
  });
  if (selected.tasks) section('tasks', '排位', () => {
    const ranked = adapter.manager('TianTiManager');
    if (ranked?.CanGetDailyReward === true && typeof ranked.reqDailyReward === 'function') {
      const before = Number(ranked.NewPWDailyRewardId);
      if (Number.isInteger(before) && before >= 0 && before < 2) actions.push({
        key: `ranked:${before + 1}`, category: 'tasks', label: before === 0 ? '排位每日首胜奖励' : '排位每日三胜奖励', manager: ranked,
        rewards: () => rows(adapter.config('mod_new_ttrank_config.sgs')?.root?.onethreeWin).find(row => Number(row.id) === before + 1)?.rewards,
        eligible: () => adapter.manager('TianTiManager') === ranked && ranked.CanGetDailyReward === true && Number(ranked.NewPWDailyRewardId) === before,
        done: () => adapter.manager('TianTiManager') === ranked && Number(ranked.NewPWDailyRewardId) > before, send: () => ranked.reqDailyReward(),
      });
    }
  });
  for (const [category, plan] of [['welfare', planWelfare], ['welfare', planFreeWelfare], ['activities', planActivities], ['activities', planFreeFlip], ['codes', planCodes]]) {
    try {
      const scopedAdapter = plan === planWelfare && welfareValid
        ? { ...adapter, treeAuthorized, valid: () => welfareValid() && adapter.valid?.() !== false }
        : adapter;
      const extra = plan(scopedAdapter, selected);
      actions.push(...extra.actions); notes.push(...extra.notes);
    }
    catch { notes.push({ category, text: '数据读取异常，请稍后重新检查', incomplete: true }); }
  }
  section('tasks', '活动任务', () => {
    const quests = planActivityQuests(adapter, selected, { rows, nativeMethod, taskSkipReason, reservedIds, questInfo });
    actions.push(...quests.actions); notes.push(...quests.notes);
  });
  const exclusionsEnabled = rewardExclusions.some(([key]) => selected[key]);
  const allowed = action => {
    if (beansOnly) {
      if (selected.excludeBeans || action.category === 'codes' || action.key.startsWith('welfare:tree:') ||
          action.exclusionMode === 'free-draw') return false;
      const items = read(() => typeof action.rewards === 'function' ? action.rewards() : action.rewards);
      if (read(() => excludedReward(adapter, { excludeBeans: true }, items)) !== '欢乐豆') return false;
    }
    if (!exclusionsEnabled || action.category === 'codes' || action.exclusionMode === 'free-draw') return true;
    if (action.key === 'free-general-pack') return !selected.excludeRecruit;
    if ((action.key.startsWith('free-beans:') || action.key.startsWith('activity:ddz-tll:') || action.key === 'officer:day') && selected.excludeBeans) return false;
    const rewards = read(() => typeof action.rewards === 'function' ? action.rewards() : action.rewards);
    const reason = (rewards == null ? null : read(() => excludedReward(adapter, selected, rewards))) ?? '奖励明细未就绪';
    if (reason) note(action.category, `${action.label}：已跳过（${reason}）`);
    return !reason;
  };
  return { actions: [...new Map(actions.filter(allowed).map(action => [action.key, {
    ...action, eligible: () => allowed(action) && action.eligible(),
    send: () => allowed(action) ? (adapter.sendMilitaryQuietly ? adapter.sendMilitaryQuietly(action.key, action.manager, action.send) : action.send()) : false,
  }])).values()], notes };
}
