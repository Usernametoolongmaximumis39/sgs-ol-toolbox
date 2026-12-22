import { ResourceScope } from '../../core/resources.js';
import { formatPokerStopTime } from './auto-trustee.js';
import { mountModelPanel } from './model-panel.js';

const STYLES = `
  .poker-tools-status{margin:0 0 8px;color:var(--sgs-muted);overflow-wrap:anywhere}
  .sgs-info .poker-tools-actions{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
  .sgs-info .poker-tools-actions button{white-space:nowrap;min-height:30px;padding:4px 6px;font-size:calc(11px + var(--sgs-font-offset,0px))}
  .poker-tools-actions .poker-tools-primary{font-weight:600;border-color:var(--sgs-accent)}
  .poker-tools-actions .poker-tools-copy{background:transparent;border-color:transparent}
  .sgs-info .poker-auto{margin-top:12px;padding:10px 0 2px;border-top:1px solid var(--sgs-border);font-size:calc(12px + var(--sgs-font-offset,0px))}
  .poker-auto-head,.poker-auto-time,.poker-auto-stat{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}
  .poker-auto-head strong{font-weight:600}
  .sgs-info .poker-auto-start{white-space:nowrap;border-color:var(--sgs-accent);color:var(--sgs-accent);font-weight:600}
  .sgs-info .poker-auto-start[data-running]{border-color:var(--sgs-danger);color:var(--sgs-danger)}
  .poker-auto-time{margin-top:7px;color:var(--sgs-muted);flex-wrap:wrap}
  .poker-auto-time span{white-space:nowrap}
  .sgs-info .poker-auto-time input.sgs-input{width:5.5em;max-width:100%;min-height:30px;padding:4px 6px;text-align:center;font:inherit;font-variant-numeric:tabular-nums}
  .sgs-info .poker-auto p{margin:6px 0;color:var(--sgs-muted)}
  .sgs-info .poker-auto p[data-error]{color:var(--sgs-danger)}
  .poker-auto-stats{margin:7px 0 0}
  .poker-auto-stat + .poker-auto-stat{margin-top:2px}
  .poker-auto-stat dt{color:var(--sgs-muted)}
  .poker-auto-stat dd{min-width:0;margin:0;text-align:right;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
`;

export function registerPokerToolsPanel(ctx, lobby, automation, getActivityMode, advisor) {
  const startHint = ctx.core?.distribution === 'dev'
    ? '留空则于 24:00 停止。'
    : '欢乐豆满 10 万可开启，留空则于 24:00 停止。';
  ctx.scope.add(ctx.ui.registerPanel({
    id: 'main', title: '三国斗地主', category: 'tools',
    render(container) {
      const scope = new ResourceScope();
      const panel = ctx.ui.panel(container);
      const { root, el, button, input, dispose } = panel;
      scope.add(dispose);
      const status = el('p', 'poker-tools-status');
      status.setAttribute('role', 'status');
      const actions = el('div', 'poker-tools-actions');
      const match = button('进入大厅', null, () => {
        const state = lobby.actions();
        if (state) state.match();
        else lobby.open(getActivityMode?.());
        refresh();
      });
      match.classList.add('poker-tools-primary');
      const table = button('切换牌桌', null, () => { lobby.switchTable(); refresh(); });
      const copy = button('复制日志', null, async () => {
        const log = lobby.matchLog();
        if (!log) return;
        try {
          await ctx.window.navigator.clipboard.writeText(log);
          if (!scope.closed) ctx.notify('匹配日志已复制。');
        } catch {
          if (!scope.closed) ctx.notify('无法复制匹配日志，请检查剪贴板权限。');
        }
      });
      copy.classList.add('poker-tools-copy');
      actions.append(match, table, copy);
      root.append(el('style', '', STYLES), status, actions);


      const auto = el('section', 'poker-auto');
      auto.setAttribute('aria-label', '一键托管');
      const head = el('div', 'poker-auto-head');
      let inputError = '';
      const start = button('开启托管', null, () => {
        if (automation.view().busy) automation.stop();
        else if (!advisor?.view().taking) inputError = automation.start(time.value);
        refresh();
      });
      start.classList.add('poker-auto-start');
      head.append(el('strong', '', '一键托管'), start);
      const schedule = el('label', 'poker-auto-time');
      const time = input('定时停止（GMT+8）', 'text');
      time.placeholder = '如 22:30';
      time.maxLength = 5;
      time.autocomplete = 'off';
      scope.listen(time, 'input', () => { inputError = ''; refresh(); });
      schedule.append(el('span', '', '定时停止 GMT+8'), time);
      const runStatus = el('p', 'poker-auto-status');
      runStatus.setAttribute('aria-live', 'polite');
      const metrics = el('dl', 'poker-auto-stats');
      const values = ['欢乐豆损失', '地主豆收入', '洗豆率'].map(label => {
        const row = el('div', 'poker-auto-stat');
        const value = el('dd');
        row.append(el('dt', '', label), value);
        metrics.append(row);
        return value;
      });
      auto.append(head, schedule, runStatus, metrics);
      root.append(auto);
      const refreshCloud = advisor && mountModelPanel(ctx, scope, panel, advisor, lobby, getActivityMode, automation);
      if (advisor) scope.add(advisor.subscribe(() => {
        const hide = advisor.view().enabled;
        for (const node of [status,actions,auto]) node.style.display = hide ? 'none' : '';
      }));
      const count = new Intl.NumberFormat('zh-CN');
      const rate = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 2 });
      metrics.title = '洗豆率 = 地主豆收入 ÷ 欢乐豆损失。没有欢乐豆损失时不计算。';

      function update(node, value) {
        if (node.textContent !== value) node.textContent = value;
      }
      function refresh() {
        const state = lobby.actions() || lobby.entry();
        const run = automation.view();
        refreshCloud?.();
        const { status: message, label } = state;
        update(status, message);
        update(match, label);
        match.hidden = state.showAction === false;
        match.disabled = run.busy || !state.enabled;
        table.disabled = !lobby.canSwitchTable();
        copy.disabled = !lobby.hasMatchLog();
        update(start, run.busy ? (run.stopping ? '正在停止' : '停止托管') : '开启托管');
        start.toggleAttribute('data-running', run.busy);
        start.disabled = run.stopping || (!run.busy && (!run.canStart || advisor?.view().taking));
        time.disabled = run.busy;
        const note = run.deadline ? ` · ${formatPokerStopTime(run.deadline)} 停止` : '';
        update(runStatus, inputError || (run.status ? run.status + note : startHint));
        runStatus.toggleAttribute('data-error', Boolean(inputError));
        update(values[0], count.format(run.lost));
        update(values[1], count.format(run.won));
        update(values[2], run.lost ? rate.format(run.won / run.lost) : '—');
      }
      refresh();
      scope.interval(refresh, 400);
      return ctx.scope.add(() => scope.dispose());
    },
  }));
}
