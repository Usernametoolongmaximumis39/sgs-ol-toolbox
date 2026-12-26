import { read } from '../../shared/safe-read.js';
// The client keeps newer activity/login rewards in a second quest manager.
// Discover its existing proxy caller; never create one or accept a new quest.
// Recharge progress is already completed and requires no payment at claim time.
const repeatableConditions = new Set([1, 2, 3, 4, 6, 7, 60, 61]);
// REQ_GET_REFINE_STONE is the main quest for owning five-star generals.
const refineStoneCondition = 128;
const conditionType = condition => Number(condition?.reqType ?? condition?._reqType);
const repeatClaimProgress = new WeakMap();
const infoEvents = ['decodeUserQuestInfoRep', 107009];
const claimEvents = ['decodeUserQuestOpRep', 107014];
function payload(event) {
  const protocol = event?.Protocol ?? event;
  return protocol?.errCode ? undefined : protocol?.Data?.ProtoObj;
}
const claimed = (record, before) => record?.rewarded === true || record?.rewarded === 1 ||
  (Number.isSafeInteger(record?.complete_cnt) && record.complete_cnt > before);
function isRefineQuest(task) {
  const conditions = task?.TaskConditions || task?.taskConditions;
  return task?.IsNewQusetType === true && Array.isArray(conditions) && conditions.length === 1 &&
    conditionType(conditions[0]) === refineStoneCondition;
}
export const managerSpecs = {
  ActivityQuestManager: {
    events: [...infoEvents, ...claimEvents, 'decodeUserQuestDelNtf', 107010],
    guard: value => typeof value?.getTaskListFromServer === 'function' && typeof value?.UpTaskState === 'function' && typeof value?.GetServerTaskDataByTaskID === 'function',
  },
};

// Daily login quests can remain absent/stale until the native daily page asks
// for the server list. Refresh the existing manager without accepting quests.
export async function prepareActivityQuests(adapter, selected) {
  if (!selected.tasks || adapter.signal?.aborted || adapter.valid?.() === false) return;
  const manager = adapter.manager('ActivityQuestManager'), proxy = adapter.proxy?.();
  if (typeof manager?.getTaskListFromServer !== 'function') return;
  return new Promise(resolve => {
    const caller = {}, records = new Map();
    const live = () => !adapter.signal?.aborted && adapter.valid?.() !== false &&
      adapter.manager('ActivityQuestManager') === manager && !manager.destroyed;
    const finish = () => {
      clearTimeout(timer);
      for (const event of infoEvents) proxy?.off?.(event, caller, collect);
      adapter.signal?.removeEventListener('abort', finish);
      if (!live() || !records.size) return resolve();
      resolve(id => live() ? records.get(id) : undefined);
    };
    // The tavern and daily list both return quest info, sometimes in several
    // packets. Collect by quest ID throughout the existing preparation window.
    const collect = event => {
      if (!live()) return finish();
      const info = payload(event)?.info;
      if (!Array.isArray(info)) return;
      // The client reuses the packet's condition objects and increments online
      // time every second. Freeze the server counts before that first tick.
      for (const item of info) {
        if (!Number.isSafeInteger(item?.quest_id) || item.quest_id <= 0) continue;
        const old = records.get(item.quest_id);
        if (old?.rewarded || old?.completed > (item.complete_cnt ?? 0)) continue;
        const counts = new Map();
        if (Array.isArray(item.condition_data)) for (const row of item.condition_data) {
          if (Number.isSafeInteger(row?.condition_cnt)) counts.set(row.condition_id ?? 0, row.condition_cnt);
        }
        records.set(item.quest_id, { rewarded: item.rewarded === true || item.rewarded === 1, completed: item.complete_cnt, counts });
      }
    };
    const timer = setTimeout(finish, 800);
    for (const event of infoEvents) proxy?.on?.(event, caller, collect);
    adapter.signal?.addEventListener('abort', finish, { once: true });
    if (adapter.signal?.aborted || adapter.valid?.() === false) return finish();
    try { manager.getTaskListFromServer(); }
    catch { finish(); }
  });
}

export function confirmedQuestAttempt(questInfo, key) {
  const match = /^quest:(\d+):(\d+)$/.exec(key);
  if (!match || !questInfo) return false;
  const record = questInfo(Number(match[1]));
  return record?.rewarded === true || (Number.isSafeInteger(record?.completed) && record.completed > Number(match[2]));
}

// Single online rewards (e.g. 55602–55604) can look ready locally before
// the server agrees. Never spend an attempt on the timer alone.
function onlineCondition(task) {
  const conditions = task?.TaskConditions || task?.taskConditions;
  if (task?.IsNewQusetType === true && Number(task.baseVo?.maxComplete ?? task.baseVo?._maxComplete) === 1 &&
      Array.isArray(conditions) && (conditions.length === 1 ||
        Number(task.baseVo.reqConditionCount ?? task.baseVo._reqConditionCount) === conditions.length))
    return conditions.find(condition => conditionType(condition) === 6);
}

export function planActivityQuests(adapter, selected, { rows, nativeMethod, taskSkipReason, reservedIds = [], questInfo }) {
  if (!selected.tasks) return { actions: [], notes: [] };
  const manager = read(() => adapter.manager('ActivityQuestManager'));
  if (!manager) return { actions: [], notes: [] };
  // The ordinary task entry routes new quests to their manager and refreshes
  // special-condition state. Its unique native signature is already audited.
  const ordinary = read(() => adapter.manager('TaskManager'));
  const ordinaryRequest = nativeMethod(ordinary, 'RequestTaskAward', ['TaskRewardSelectWindow']);
  const request = ordinaryRequest ||
    nativeMethod(manager, 'RequestTaskAward', ['quest_id:', 'reward_idx:', 'CLIENT_QUEST_OP_REQ']);
  if (!request) return { actions: [], notes: [{ category: 'tasks', text: '活动任务已就绪，原生领奖入口尚未匹配' }] };
  const live = () => read(() => adapter.manager('ActivityQuestManager')) === manager && manager.destroyed !== true &&
    (!ordinaryRequest || (read(() => adapter.manager('TaskManager')) === ordinary && ordinary.destroyed !== true));
  const actions = [], seen = new Set(reservedIds);
  for (const task of rows(manager.allTasks, 10000)) {
    const id = Number(read(() => task?.id ?? task?._id ?? task?.baseVo?.id ?? task?.baseVo?._id));
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    const current = () => read(() => manager.GetServerTaskDataByTaskID(id));
    const initial = current();
    const before = Number(read(() => initial?.completeTimes));
    if (!Number.isSafeInteger(before) || before < 0) continue;
    const refineQuest = read(() => isRefineQuest(initial)) === true;
    const online = read(() => onlineCondition(initial));
    // CanAward honors alternative conditions, while CanRewardCount returns
    // zero as soon as ANY condition is unfinished. The daily UI uses count 0
    // for a single claim. Keep repeat/batch tasks on their old gate.
    const nativeSingle = value => value?.IsNewQusetType === true &&
      Number(value.baseVo?.maxComplete ?? value.baseVo?._maxComplete) === 1 &&
      Number(value.completeTimes) === 0 && value.CanRewardCount === 0;
    const safe = () => read(() => {
      const value = current();
      if (value?.HasServerData !== true || value.IsFromServer === false || value.CanAward !== true || value.HasAward === true || !live()) return false;
      const available = Number(value.CanRewardCount);
      if (!Number.isSafeInteger(available) || (available < 1 && !nativeSingle(value))) return false;
      const condition = onlineCondition(value), record = questInfo?.(id);
      // An already-claimed server record overrides a lagging native task row.
      if (record?.rewarded || record?.completed > before) return false;
      if (online || condition) {
        const target = Number(condition?.MaxCount), seconds = record?.counts.get(Number(condition?.reqId ?? 1) - 1);
        if (!record || (record.completed ?? 0) !== before ||
            !Number.isSafeInteger(target) || target <= 0 || !(seconds >= target)) return false;
      }
      // onOpCompleteTask increments completeTimes before its quest-info query
      // replaces condition_data. Do not claim that same progress a second time.
      const progress = value.condition_data;
      if (Array.isArray(progress) && repeatClaimProgress.get(value) === progress) return false;
      if (refineQuest) {
        return isRefineQuest(value) && available > 0 && Array.isArray(progress) && progress.length > 0 &&
          !taskSkipReason(value, { allowRepeat: true });
      }
      const reason = taskSkipReason(value);
      if (!reason) return true;
      if (reason !== '多次奖励需手动处理') return false;
      const originalConditions = value.TaskConditions || value.taskConditions;
      const conditions = rows(originalConditions, 64);
      if (!Array.isArray(originalConditions) || originalConditions.length > 64 || !conditions.length ||
          !conditions.every(condition => repeatableConditions.has(conditionType(condition)))) return false;
      return !taskSkipReason(value, { allowRepeat: true });
    }) === true;
    if (!safe()) continue;
    const eligible = () => read(() => {
      if (!safe() || Number(current()?.completeTimes) !== before) return false;
      const prev = Number(current()?.baseVo?.prevTask);
      return !prev || manager.GetServerTaskDataByTaskID(prev)?.HasAward === true || adapter.manager('TaskManager')?.GetServerTaskDataByTaskID(prev)?.HasAward === true;
    }) === true;
    const proxy = read(() => adapter.proxy?.());
    const matches = event => {
      const packet = payload(event);
      return packet && live() && Number(packet.quest_id) === id && packet.op_type === 1 ? packet : null;
    };
    const name = read(() => current()?.baseVo?.name ?? current()?.baseVo?._name);
    actions.push({ key: `quest:${id}:${before}`, category: 'tasks', workflowGroup: `quest:${id}`, label: typeof name === 'string' && name.trim() ? `${name.trim().slice(0, 120)}（任务 ${id}）` : `活动任务 ${id}`, manager,
      rewards: () => current()?.baseVo?.TaskRewardItem ?? current()?.baseVo?.taskRewardItem ?? current()?.TaskRewardItem,
      eligible,
      done: () => live() && read(() => current()?.HasAward === true || Number(current()?.completeTimes) > before) === true,
      refreshClaimState: () => { if (live()) manager.UpTaskState?.([id]); },
      send: () => {
        if (!eligible()) return false;
        const value = current();
        if (value.IsNewQusetType === true && Number(value.baseVo.maxComplete ?? value.baseVo._maxComplete) > 1 &&
            Array.isArray(value.condition_data)) repeatClaimProgress.set(value, value.condition_data);
        // Native single claims default to count 0. Batch-capable tasks still
        // submit one at a time so the next ordinal uses the updated progress.
        const single = nativeSingle(value) || (value.IsNewQusetType === true && value.baseVo.CanOneReceive === false);
        return request(id, 0, single || (refineQuest && !value.baseVo.CanOneReceive) ? 0 : 1);
      },
      confirmations: proxy ? [
        ...claimEvents.map(event => ({ manager: proxy, event, accept: e => matches(e)?.result === 0 })),
        ...infoEvents.map(event => ({ manager: proxy, event, accept: e => {
          const info = payload(e)?.info;
          return live() && Array.isArray(info) && info.some(row => row?.quest_id === id && claimed(row, before));
        } })),
      ] : [],
      rejections: proxy ? claimEvents.map(event => ({ manager: proxy, event,
        accept: e => { const result = matches(e)?.result; return Number.isInteger(result) && result > 0; },
        text: e => `任务领取失败（游戏错误码 ${matches(e)?.result}），请在游戏内核对`,
      })) : [],
    });
  }
  return { actions, notes: [] };
}
