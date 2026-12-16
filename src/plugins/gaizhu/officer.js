import { officerRows, officerPoint, officerUnlocked, officerClaim, canClaimOfficer } from '../../shared/officer-tasks.js';

// Match by the condition's general ID. Names in descriptions can include
// package suffixes or be shared by several versions of the same general.
export function specializationChain(officer, quests) {
  const tasks = new Map();
  for (const task of quests?.TaskAll?.Task || []) {
    const base = task._attributes ?? task;
    if (base.name !== '武将专精') continue;
    const condition = task.ConditionReq?._attributes ?? task.ConditionReq;
    if (condition?.reqType !== 2 || !Number.isSafeInteger(condition.param2) || condition.param2 <= 0
      || !Number.isSafeInteger(condition.count) || condition.count <= 0) throw new Error('无法识别武将专精条件');
    tasks.set(base.id, { general: condition.param2, wins: condition.count });
  }
  const chain = officerRows(officer).filter(row => row.type === 1 && tasks.has(row.taskid))
    .map(row => ({ ...row, ...tasks.get(row.taskid) }));
  const ordered = [];
  let previous = 0;
  while (ordered.length < chain.length) {
    const next = chain.filter(row => (row.preTask || 0) === previous);
    if (next.length !== 1 || ordered.includes(next[0])) throw new Error('无法确认武将专精任务顺序');
    ordered.push(next[0]);
    previous = next[0].id;
  }
  if (!ordered.length) throw new Error('没有可核对的官阶武将专精配置');
  return ordered;
}

export function createOfficerPlan(ctx, now, alive, note) {
  let chain, loading, pending, query, started = now(), error, requestedInfo;
  const manager = (name, event, code, guard) => ctx.native.manager(name, event, guard) ?? ctx.native.manager(name, code, guard);
  const officers = () => manager('OfficerManager', 'ClientGJTaskPointNtf', 23978, m => typeof m.TaskStatusDic?.get === 'function');
  const tasks = () => manager('TaskManager', 'SmsgUpdateTaskProgressToClient', 22011, m => typeof m.reqTaskProgressByIds === 'function');
  function load() {
    if (loading) return;
    const keys = ['h5_officer', 'gn_dbs_quest'];
    const configs = keys.map(key => ctx.game.getConfigData(key));
    if (configs.every(Boolean)) chain = specializationChain(...configs);
    else {
      loading = Promise.all(keys.map((key, i) => configs[i] || ctx.game.loadConfigData(key)))
        .then(values => { if (alive()) chain = specializationChain(...values); })
        .catch(() => { if (alive()) error = '读取官阶武将专精配置失败'; });
    }
  }
  function clearQuery() {
    query?.release();
    query = null;
  }
  function reset() {
    clearQuery();
    started = now();
  }
  function refresh(owner, row) {
    clearQuery();
    const proxy = ctx.game.getServerProxy();
    const job = { row, owner };
    const receive = packet => {
      const p = packet?.Protocol ?? packet;
      if (query !== job || !alive() || Number(p?.TaskID) !== row.taskid || !Number.isSafeInteger(p.Count) || p.Count < 0) return;
      if (p.CondtionID != null && Number(p.CondtionID) !== 1) return;
      job.count = Math.max(job.count ?? 0, p.Count);
    };
    const events = ['SmsgUpdateTaskProgressToClient', 22011];
    job.release = () => { for (const event of events) proxy.off(event, job, receive); };
    query = job;
    for (const event of events) proxy.on(event, job, receive);
    owner.reqTaskProgressByIds([row.taskid]);
  }
  function wait(message) {
    return now() - started >= 12000 ? { stop: message + '超时，请在官阶任务中核对' } : { wait: message };
  }
  function next(names, generals) {
    if (error) return { stop: error };
    if (!chain) load();
    const officer = officers();
    if (officer?.DataInited === false && requestedInfo !== officer) {
      requestedInfo = officer;
      officer.sendOfficerInfo?.();
    }
    if (!chain || !officer || officer.DataInited === false) return wait('等待官阶数据');
    if (pending) {
      if (pending.officer !== officer) return { stop: '官阶数据已切换，请核对领奖结果' };
      if (officerPoint(officer, pending.id) !== 0) return wait('等待确认官阶任务已领取');
      note('已确认领取官阶武将专精帅点');
      pending.claim.release();
      pending = null;
      reset();
    }
    const row = chain.find(item => officerPoint(officer, item.id) !== 0);
    if (!row) return { stop: '武将专精任务已全部领取' };
    const self = ctx.game.getSelf();
    if (!(Number(self?.OfficerLevel ?? officer.OfficerSLv) > 0)) return wait('等待当前官阶');
    if (!officerUnlocked(officer, self, row)) return { stop: '下一项武将专精尚未解锁' };
    const points = officerPoint(officer, row.id);
    if (points != null) {
      if (!canClaimOfficer(officer, self, row)) return wait('等待官阶任务领奖入口');
      reset();
      pending = { id: row.id, officer, claim: officerClaim(officer, row.id) };
      if (pending.claim.send() === false) return { stop: '官阶任务领取失败' };
      return wait('等待确认官阶任务已领取');
    }
    const owner = tasks();
    if (!owner) return wait('等待官阶任务查询入口');
    if (query?.row !== row || query.owner !== owner) refresh(owner, row);
    const task = owner.GetServerTaskDataByTaskID?.(row.taskid);
    if (task?.baseVo?.IsHideForCurrentForm) return { stop: '当前版本未开放这项武将专精' };
    if (query.count >= row.wins || task?.FirstNowCount >= row.wins || task?.CanAward || task?.HasAward) {
      return wait('等待官阶任务帅点同步');
    }
    if (officerPoint(officer, row.id) != null) return wait('等待官阶任务进度');
    const id = row.general, name = names[id];
    if (!name || !generals) return wait('等待武将数据');
    const owned = generals.HasGeneral(id);
    if (owned === false) return { stop: `未拥有官阶任务武将「${name}」` };
    if (owned !== true) return wait('等待武将归属确认');
    if (query.count == null) return wait('等待官阶任务进度');
    return { target: { id, name }, progress: `${name} · 武将专精 ${query.count}/${row.wins}` };
  }
  return { next, reset, dispose() { clearQuery(); pending?.claim.release(); } };
}
