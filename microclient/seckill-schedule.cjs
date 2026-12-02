'use strict';

const path = require('path');
const { randomBytes } = require('crypto');
const { readJSON, writeJSON } = require('./runtime-cache.cjs');
const { fetchNews } = require('./seckill-news.cjs');

const loginWindow = 90_000;
const purchaseWindow = 180_000;
const updateInterval = 30 * 60_000;
const maxTasks = 240;
const terminal = new Set(['success', 'unconfirmed', 'unavailable', 'failed']);
const statuses = new Set(['queued', 'running', 'cancelled', 'missed', 'interrupted', 'login-failed', 'plugin-failed', ...terminal]);

function validTask(task) {
  const target = task?.target;
  return task && /^[a-f0-9]{32}$/.test(task.id) && /^[a-f0-9]{24}$/.test(task.accountId) && [1, 3].includes(task.channelId) &&
    statuses.has(task.status) && Number.isSafeInteger(task.startsAt) && Number.isSafeInteger(task.endsAt) && task.endsAt > task.startsAt &&
    typeof target?.name === 'string' && target.name.length > 0 && target.name.length <= 64 && [1, 2, 3].includes(target.currency) &&
    [target.count, target.price].every(value => Number.isSafeInteger(value) && value > 0) && typeof task.accountLabel === 'string';
}

function createSchedule({ directory, download, run, accountList, notify, now = Date.now }) {
  const file = path.join(directory, 'sgs-toolbox-seckill-tasks.json');
  const saved = readJSON(file, 256 * 1024);
  let tasks = saved?.version === 1 && Array.isArray(saved.tasks) ? saved.tasks.filter(validTask).slice(0, maxTasks) : [];
  let items = [], fetchedAt = 0, nextUpdate = 0, newsError = '', refreshWork, scheduleError = '';
  const active = new Set();
  const keyOf = ({ accountId, channelId }) => `${channelId}:${accountId}`;
  const detail = error => String(error?.message || error).slice(0, 180);

  function save(next) {
    writeJSON(file, { version: 1, tasks: next });
    tasks = next;
    scheduleError = '';
    notify();
  }
  function patchResults(ids, result) {
    const changed = new Set(ids);
    save(tasks.map(task => changed.has(task.id) ? { ...task, ...result, updatedAt: now() } : task));
  }
  function refresh() {
    if (refreshWork) return refreshWork;
    nextUpdate = now() + updateInterval;
    refreshWork = fetchNews(download, now()).then(value => {
      if (value.partial) {
        const merged = new Map(items.map(item => [item.id, item]));
        for (const item of value.items) merged.set(item.id, item);
        items = [...merged.values()].sort((a, b) => a.startsAt - b.startsAt);
      } else items = value.items;
      newsError = value.partial ? '部分官网公告暂时读取失败。' : '';
      fetchedAt = now();
    }).catch(error => { newsError = detail(error); }).finally(() => { refreshWork = null; notify(); });
    return refreshWork;
  }

  async function launch(group) {
    const ids = group.map(task => task.id);
    const key = keyOf(group[0]);
    try {
      const result = await run(group, {
        loginBy: group[0].startsAt + loginWindow,
        buyBy: Math.min(...group.map(task => task.endsAt), group[0].startsAt + purchaseWindow),
        record: (id, result) => patchResults([id], result),
      });
      const changed = new Set(ids);
      save(tasks.map(task => changed.has(task.id) ? { ...task, ...(result[task.id] || { status: 'interrupted', detail: '执行结果未保存' }), updatedAt: now() } : task));
    } catch (error) {
      try { patchResults(ids.filter(id => tasks.some(task => task.id === id && task.status === 'running')), { status: 'interrupted', detail: detail(error) }); }
      catch (failure) { scheduleError = detail(failure); notify(); }
    } finally { active.delete(key); }
  }

  function tick() {
    const time = now();
    if (time >= nextUpdate) void refresh();
    try {
      const missed = tasks.filter(task => task.status === 'queued' && (time >= task.endsAt || time >= task.startsAt + loginWindow));
      if (missed.length) patchResults(missed.map(task => task.id), { status: 'missed', detail: '微端未在开场后 90 秒内开始登录' });
      const groups = new Map();
      for (const task of tasks) {
        if (task.status !== 'queued' || task.startsAt > time || active.has(keyOf(task))) continue;
        const key = keyOf(task);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(task);
      }
      for (const [key, group] of groups) {
        patchResults(group.map(task => task.id), { status: 'running', detail: '正在登录或抢购' });
        active.add(key);
        void launch(group);
      }
    } catch (error) {
      if (scheduleError !== detail(error)) { scheduleError = detail(error); notify(); }
    }
  }
  const interrupted = tasks.filter(task => task.status === 'running');
  if (interrupted.length) patchResults(interrupted.map(task => task.id), { status: 'interrupted', detail: '微端在任务执行中退出，购买结果需在游戏内核实' });

  async function handle(request) {
    const { action } = request;
    if (action === 'seckill:refresh') await refresh();
    if (action === 'seckill:cancel') {
      if (!tasks.some(task => task.id === request.id && task.status === 'queued')) throw new Error('此预约已开始或已结束');
      patchResults([request.id], { status: 'cancelled', detail: '' });
    }
    if (action === 'seckill:add') {
      const item = items.find(entry => entry.id === request.itemId && entry.startsAt > now());
      const selected = request.accounts;
      if (!item || !Array.isArray(selected) || !selected.length || selected.length > 24 || new Set(selected).size !== selected.length) {
        throw new Error('请选择尚未开场的商品及已保存的账号');
      }
      const accounts = (await accountList()).filter(row => selected.includes(keyOf(row)));
      if (accounts.length !== selected.length || item.startsAt <= now()) throw new Error('商品已开场或所选账号已不可用');
      if (tasks.some(task => selected.includes(keyOf(task)) && task.startsAt === item.startsAt && ['queued', 'running'].includes(task.status) &&
        task.target.name.replace(/\s+/g, '') === item.target.name.replace(/\s+/g, '') && task.target.count === item.target.count)) throw new Error('所选账号已有本场同一商品的预约');
      const pending = tasks.filter(task => ['queued', 'running'].includes(task.status));
      if (pending.length + accounts.length > maxTasks) throw new Error('预约已达上限');
      const added = accounts.map(({ accountId, channelId, accountLabel }) => ({ accountId, channelId, accountLabel,
        id: randomBytes(16).toString('hex'), startsAt: item.startsAt, endsAt: item.endsAt, target: item.target, status: 'queued', detail: '', updatedAt: now() }));
      const history = tasks.filter(task => !pending.includes(task));
      save([...added, ...pending, ...history].slice(0, maxTasks));
    }
    const snapshot = { items: items.filter(item => item.startsAt > now()), fetchedAt, newsError, scheduleError, tasks };
    return { ...snapshot, accounts: await accountList() };
  }
  return { handle, tick };
}

module.exports = { createSchedule, terminal };
