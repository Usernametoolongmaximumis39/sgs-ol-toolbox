import { ResourceScope } from '../../core/resources.js';
import { mountModelPanel } from './model-panel.js';

const STYLES = `
  .poker-tools-status{margin:0 0 8px;color:var(--sgs-muted);overflow-wrap:anywhere}
  .sgs-info .poker-tools-actions{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
  .sgs-info .poker-tools-actions button{white-space:nowrap;min-height:30px;padding:4px 6px;font-size:calc(11px + var(--sgs-font-offset,0px))}
  .poker-tools-actions .poker-tools-primary{font-weight:600;border-color:var(--sgs-accent)}
  .poker-tools-actions .poker-tools-copy{background:transparent;border-color:transparent}
`;

export function registerPokerToolsPanel(ctx, lobby, getActivityMode, advisor) {
  ctx.scope.add(ctx.ui.registerPanel({
    id: 'main', title: '三国斗地主', category: 'tools',
    render(container) {
      const scope = new ResourceScope();
      const panel = ctx.ui.panel(container);
      const { root, el, button, dispose } = panel;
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
      const refreshCloud = advisor && mountModelPanel(ctx, scope, panel, advisor, lobby, getActivityMode);
      if (advisor) scope.add(advisor.subscribe(() => {
        const hide = advisor.view().enabled;
        for (const node of [status,actions]) node.style.display = hide ? 'none' : '';
      }));

      function update(node, value) {
        if (node.textContent !== value) node.textContent = value;
      }
      function refresh() {
        const state = lobby.actions() || lobby.entry();
        refreshCloud?.();
        const { status: message, label } = state;
        update(status, message);
        update(match, label);
        match.hidden = state.showAction === false;
        match.disabled = !state.enabled;
        table.disabled = !lobby.canSwitchTable();
        copy.disabled = !lobby.hasMatchLog();
      }
      refresh();
      scope.interval(refresh, 400);
      return ctx.scope.add(() => scope.dispose());
    },
  }));
}
