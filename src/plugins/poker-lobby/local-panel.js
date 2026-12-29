import { read } from '../../shared/safe-read.js';

const STYLES = `
  .sgs-info .poker-local{border-top:1px solid var(--sgs-border);margin-top:12px;font-size:calc(12px + var(--sgs-font-offset,0px))}
  .sgs-info .poker-local:not([open])+.poker-advice{margin-top:0}
  .sgs-info .poker-local>summary{font-size:inherit;min-height:38px;white-space:nowrap}
  .poker-local>summary strong{color:var(--sgs-text);font-weight:600;margin-right:auto}
  .poker-local>summary::after{flex:none;margin-left:0}
  .poker-local p{text-wrap:pretty}
  .sgs-info .poker-local [data-error]{color:var(--sgs-danger)}
  .sgs-info .poker-local .poker-local-choice{background:var(--sgs-raised);border-radius:7px;padding:6px 9px;color:var(--sgs-accent);font-weight:600;text-wrap:balance}
  .sgs-info .poker-local .sgs-input{min-height:34px;font-size:inherit}
  .sgs-info .poker-local button{min-width:0;padding:5px;white-space:nowrap}
  .sgs-info .poker-local button:enabled{color:var(--sgs-accent);border-color:var(--sgs-accent)}
  .sgs-info .poker-local button.danger{color:var(--sgs-danger);border-color:var(--sgs-border)}
  .sgs-info .poker-local .poker-local-end{flex:none;padding-inline:7px}
  .sgs-info .poker-local .poker-series{padding-top:0;color:var(--sgs-text);font-variant-numeric:tabular-nums}
  .sgs-info .poker-local .poker-series details{font-size:inherit}
  .sgs-info .poker-local .poker-series summary{min-height:34px;font-size:inherit}
  .sgs-info .poker-local .poker-series-top{display:grid;grid-template-columns:auto 1fr auto;align-items:center;column-gap:4px}
  .poker-local .poker-series-top span{text-align:right;overflow-wrap:anywhere}
  .poker-local .poker-series-top strong,.poker-local .poker-series-totals b{color:var(--sgs-text)}
  .poker-local .poker-series-totals b{overflow-wrap:anywhere}
  .poker-local .poker-series-entry span:last-child{margin-left:auto}
  @media(pointer:coarse){.sgs-info .poker-local :is(button,.sgs-input){min-height:40px}}
`;

export function mountLocalPanel(ctx, scope, { root, el, button }, local, lobby, mode, series) {
  const box = el('details', 'sgs-fold poker-local');
  const title = el('summary'), badge = el('span');
  title.append(el('strong', '', '本地玄算'), badge);
  box.setAttribute('aria-label', '本地玄算');
  const hint = el('p', '', '启动本地推理程序，粘贴命令行显示的一次性配对码。只连接你信任的程序。');
  const privacy = el('p', '', '插件只将候选武将、你的手牌和公开局面发给本机程序，不上传到云端玄算。');
  const risk = el('p');
  const status = el('p'), suggestion = el('p', 'poker-local-choice');
  status.setAttribute('role', 'status');
  suggestion.setAttribute('aria-live', 'polite');
  const blocked = el('p', '', '请先关闭云端玄算，再连接本地程序。');
  const input = el('input', 'sgs-input');
  Object.assign(input, { type: 'password', placeholder: '一次性配对码', autocomplete: 'off', maxLength: 128 });
  input.setAttribute('aria-label', '本地玄算一次性配对码');
  const line = el('div', 'poker-advice-line');
  const account = () => read(() => ctx.native.account()?.id);
  const update = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  let owner;
  function clear() {
    input.value = '';
    owner = undefined;
    connect.disabled = true;
  }
  const connect = button('连接', null, () => {
    const ticket = input.value.trim();
    const same = owner && owner === account();
    clear();
    if (same && ticket) void local.connect(ticket);
  });
  const take = button('接管一局', null, () => local.takeover(!local.view().taking));
  const auto = button('自动连打', null, () => local.match(lobby, mode));
  const stop = button('停止连打', null, () => local.stopMatch());
  stop.className = 'danger';
  const end = button('断开', null, () => local.disconnect());
  end.className = 'poker-local-end danger';
  line.append(connect, take, auto, stop, end);
  box.append(title, el('style', '', STYLES), blocked, hint, privacy, input, status, suggestion, risk, line, series.box);
  root.append(box);
  const initial = local.view();
  box.open = Boolean(initial.connected || initial.connecting || initial.matching || initial.continuous);
  scope.listen(input, 'input', () => {
    owner = account();
    connect.disabled = !owner || !input.value.trim();
  });
  scope.listen(input, 'keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); connect.click(); }
  });
  scope.listen(title, 'click', () => { if (box.open) clear(); });
  scope.add(clear);
  return cloud => {
    const v = local.view();
    const running = Boolean(v.matching || v.continuous);
    const active = Boolean(v.connected || v.connecting || v.taking || running);
    const busy = Boolean(cloud.enabled || cloud.matching || cloud.continuous || cloud.taking);
    root.toggleAttribute('data-poker-auto', running);
    series.render(v.series, v.connected);
    if (input.value && (active || busy || owner !== account())) clear();
    update(badge, running ? '连打中' : v.connecting ? '连接中' : v.taking ? '接管中' :
      v.connected ? '仅建议' : v.series?.rows.length ? '查看流水' : '未连接');
    badge.toggleAttribute('data-error', Boolean(v.error));
    blocked.hidden = !busy;
    hint.hidden = input.hidden = connect.hidden = busy || active;
    line.hidden = busy;
    connect.disabled = active || busy || !owner || !input.value.trim();
    end.hidden = !v.connected && !v.connecting;
    update(end, v.connecting ? '取消连接' : '断开');
    const penalty = v.connected && !v.inTable && read(() => lobby.actions()?.penalty);
    auto.hidden = !v.connected || v.taking || running || v.inTable;
    auto.disabled = !v.canMatch || !!penalty;
    stop.hidden = !running;
    take.hidden = !v.connected || running;
    update(take, v.taking ? '停止接管' : '接管一局');
    take.disabled = !v.taking && !v.canTake;
    take.classList.toggle('danger', Boolean(v.taking));
    privacy.hidden = busy || active;
    risk.hidden = busy || !v.connected;
    update(risk, running ? '停止会取消匹配或立即交还操作。已入桌请手动继续本局。'
      : v.taking ? '仅接管一局，可能损失欢乐豆。停止或断开后请手动操作。'
      : '接管会自动选将、叫抢和出牌，不换将，不调用云端。对局会消耗欢乐豆。' +
        (v.inTable ? '' : '单局请手动匹配。连打会自动匹配，余额为零时尝试领取免费豆。'));
    const model = v.connected ? [v.modelVersion, v.scheme].filter(Boolean).join(' ') : '';
    const label = [model, v.status || (!account() && '请先登录游戏。'), penalty].filter(Boolean).join(' · ');
    status.hidden = busy || !label;
    status.toggleAttribute('data-error', Boolean(v.error));
    update(status, label);
    suggestion.hidden = busy || !v.connected || !v.suggestion;
    const choice = suggestion.hidden ? '' : '建议　' + v.suggestion;
    update(suggestion, choice);
    return active;
  };
}
