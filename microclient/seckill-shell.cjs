'use strict';

function mountSeckillSchedule(panel, request) {
  if (!panel) return null;
  panel.innerHTML = `
    <div class="sgs-schedule-heading"><strong>预约商品</strong><button type="button" data-refresh aria-label="刷新官网公告" title="刷新官网公告">刷新公告</button></div>
    <label class="sgs-schedule-field"><span>开场时间 · 北京时间</span><select data-round></select></label>
    <label class="sgs-schedule-field"><span>商品</span><select data-item></select></label>
    <div class="sgs-schedule-accounts" role="group" aria-label="预约账号"></div>
    <small>需安装「自动秒杀」插件并保持微端运行。抢到后会扣除所示游戏货币。</small>
    <button type="button" class="sgs-schedule-book">预约购买</button>
    <span data-notice role="status"></span>
    <div class="sgs-schedule-heading"><strong>任务记录</strong></div>
    <div class="sgs-schedule-history" aria-label="任务记录"></div>`;

  const find = selector => panel.querySelector(selector);
  const round = find('[data-round]'), item = find('[data-item]'), accounts = find('.sgs-schedule-accounts');
  const book = find('.sgs-schedule-book'), refresh = find('[data-refresh]'), notice = find('[data-notice]');
  const history = find('.sgs-schedule-history');
  const time = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const states = { queued: '待执行', running: '执行中', cancelled: '已取消', missed: '错过开场', interrupted: '执行中断',
    'login-failed': '登录失败', 'plugin-failed': '插件未就绪', success: '已抢到', unconfirmed: '结果未确认', unavailable: '商品不可买', failed: '未抢到' };
  const selected = new Set();
  let snapshot, working = false, error = '', confirmation = '', refreshing = false, generation = 0;
  const accountKey = row => `${row.channelId}:${row.accountId}`;
  const label = target => `${target.name} ×${target.count} · ${target.price} ${['', '通用元宝', '元宝', '银两'][target.currency]}`;
  const el = (tag, value) => { const node = document.createElement(tag); node.textContent = value; return node; };
  function options(control, values, empty) {
    const value = control.value;
    control.textContent = '';
    control.append(...(values.length ? values.map(([id, title]) => new Option(title, id)) : [new Option(empty, '')]));
    if (values.some(([id]) => String(id) === value)) control.value = value;
  }
  function renderItems() {
    const choices = snapshot?.items.filter(entry => String(entry.startsAt) === round.value) || [];
    options(item, choices.map(entry => [entry.id, label(entry.target)]), '暂无可预约商品');
    round.disabled = item.disabled = !choices.length || working;
    book.disabled = working || !item.value || selected.size === 0;
  }
  function render() {
    const entries = snapshot?.items || [];
    options(round, [...new Set(entries.map(entry => entry.startsAt))].map(value => [value, time.format(value)]), '暂无可预约场次');
    const saved = snapshot?.accounts || [];
    for (const key of selected) if (!saved.some(row => accountKey(row) === key)) selected.delete(key);
    const focused = accounts.contains(document.activeElement) && document.activeElement.dataset.account;
    accounts.textContent = '';
    accounts.append(el('span', '预约账号 · 可多选'));
    for (const row of saved) {
      const key = accountKey(row);
      const control = el('button', '');
      control.type = 'button';
      control.dataset.account = key;
      control.title = row.accountLabel + ' · ' + row.channel;
      control.append(el('span', row.accountLabel), el('small', row.channel), el('small', selected.has(key) ? '已选' : ''));
      control.disabled = working;
      control.setAttribute('aria-pressed', String(selected.has(key)));
      control.addEventListener('click', () => {
        if (selected.has(key)) selected.delete(key); else selected.add(key);
        render();
      });
      accounts.append(control);
      if (focused === key) control.focus();
    }
    if (snapshot && !saved.length) accounts.append(el('small', '请先通过顶部「账号」保存账号。'));
    renderItems();
    refresh.disabled = refreshing || working;
    refresh.textContent = refreshing ? '刷新中…' : '刷新公告';
    const warning = error || snapshot?.scheduleError || snapshot?.newsError;
    notice.toggleAttribute('data-error', !!warning);
    notice.textContent = warning || confirmation || (!snapshot?.fetchedAt ? '正在读取官网资讯…' : entries.length ? '' : '近期官网公告暂无可预约场次。');
    history.textContent = '';
    const jobs = [...(snapshot?.tasks || [])].sort((a, b) => {
      const pending = row => row.status === 'queued' || row.status === 'running';
      if (pending(a) !== pending(b)) return Number(pending(b)) - Number(pending(a));
      return pending(a) ? a.startsAt - b.startsAt : b.updatedAt - a.updatedAt;
    });
    if (!jobs.length) history.append(el('small', '还没有预约记录。'));
    for (const job of jobs) {
      const row = el('div', '');
      row.className = 'sgs-schedule-job';
      const copy = el('div', '');
      const result = el('span', states[job.status]);
      result.dataset.jobStatus = job.status;
      copy.append(el('strong', label(job.target)), el('small', `${time.format(job.startsAt)} · ${job.channelId === 3 ? '4399' : '官服'} · ${job.accountLabel}`), result);
      if (job.detail && job.status !== 'running') copy.append(el('small', job.detail));
      row.append(copy);
      if (job.status === 'queued') {
        const cancel = el('button', '取消');
        cancel.type = 'button';
        cancel.disabled = working;
        cancel.setAttribute('aria-label', `取消 ${job.accountLabel} 的 ${job.target.name} 预约`);
        cancel.addEventListener('click', () => void change('cancel', { id: job.id }));
        row.append(cancel);
      }
      history.append(row);
    }
  }
  async function change(action = 'list', fields = {}) {
    if (action === 'list' && (working || refreshing)) return;
    const current = ++generation;
    working = ['add', 'cancel'].includes(action);
    refreshing = action === 'refresh';
    if (action !== 'list') { error = confirmation = ''; render(); }
    try {
      const result = await request({ action: 'seckill:' + action, ...fields });
      if (current !== generation) return;
      snapshot = result;
      if (action === 'add') { confirmation = `已为 ${fields.accounts.length} 个账号预约。`; selected.clear(); }
    } catch (failure) {
      if (current === generation) error = String(failure.message || failure).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
    } finally {
      if (current === generation) { working = refreshing = false; render(); }
    }
  }
  round.addEventListener('change', renderItems);
  book.addEventListener('click', () => void change('add', { itemId: item.value, accounts: [...selected] }));
  refresh.addEventListener('click', () => void change('refresh'));
  render();
  return () => change();
}

module.exports = { mountSeckillSchedule };
