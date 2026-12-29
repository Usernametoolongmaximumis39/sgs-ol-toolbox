import { copyPokerText } from './copy.js';
import { mountLocalPanel } from './local-panel.js';

const STYLES = `
  .sgs-info .poker-advice{margin-top:12px;padding-top:9px;border-top:1px solid var(--sgs-border);font-size:calc(12px + var(--sgs-font-offset,0px));font-variant-numeric:tabular-nums}
  .poker-advice-head,.poker-advice-line{display:flex;align-items:center;gap:6px;min-width:0}
  .poker-models{display:flex;align-items:center;gap:3px;margin:7px 0;white-space:nowrap}
  .poker-models span{margin-right:4px;color:var(--sgs-muted)}
  .sgs-info .poker-models button{flex:1;min-width:0;padding:4px 0;margin:0;font-weight:500}
  .sgs-info .poker-models button[aria-pressed=true]{background:var(--sgs-raised);color:var(--sgs-accent);box-shadow:inset 0 -2px var(--sgs-accent);font-weight:700}
  .poker-advice-head{white-space:nowrap}
  .poker-advice-head strong{font-weight:600;margin-right:auto}
  .sgs-info .poker-advice p{display:block;margin:5px 0 0;color:var(--sgs-muted);text-wrap:pretty}
  .sgs-info .poker-advice p[data-error]{color:var(--sgs-danger)}
  .sgs-info .poker-advice .poker-penalty{color:var(--sgs-accent);text-wrap:balance}
  .poker-advice [hidden]{display:none!important}
  .poker-advice p{overflow-wrap:anywhere}
  .poker-advice-form{padding-bottom:6px}
  .poker-advice-form button{margin-top:7px}
  .poker-advice-line{margin-top:8px}
  .sgs-info .poker-advice-line button{flex:1;min-height:34px;font-size:inherit;font-weight:600}
  .sgs-info .poker-advice-line button:first-child:enabled{color:var(--sgs-accent);border-color:var(--sgs-accent)}
  .sgs-info .poker-advice-line button:last-child:enabled{color:var(--sgs-danger);border-color:var(--sgs-danger)}
  .poker-series{margin-top:10px;padding-top:9px;border-top:1px solid var(--sgs-border);line-height:1.55}
  .poker-series-top,.poker-series-entry,.poker-series-rate{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:2px 6px}
  .poker-series-totals{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:8px 0}
  .poker-series-totals span,.poker-series details{color:var(--sgs-muted)}
  .poker-series strong,.poker-series-totals b{font-weight:600}
  .poker-series-totals b{display:block;font-size:1.15em;overflow-wrap:anywhere}
  .poker-series-rate strong,.poker-series [data-income]{color:var(--sgs-accent)}
  .poker-series summary{cursor:pointer;padding:6px 0;user-select:none}
  .poker-series-log{max-height:11em;overflow:auto;overscroll-behavior:contain}
  .poker-series-entry{padding:4px 0;border-top:1px solid var(--sgs-border);overflow-wrap:anywhere}
`;
function seriesPanel(el, local = false) {
  const box = el('section','poker-series');
  const title = local ? '本地战绩' : '本次战绩';
  box.setAttribute('aria-label',title);
  const body = local ? el('details','sgs-fold') : box;
  if (local) box.append(body);
  const head = el(local ? 'summary' : 'div','poker-series-top'), score = el('span');
  head.append(el('strong','',title),score);
  const totals = el('div','poker-series-totals');
  const [income,cost] = ['地主豆收入','欢乐豆消耗'].map(label => {
    const item = el('div'), value = el('b');
    item.append(el('span','',label),value);
    totals.append(item);
    return value;
  });
  const rate = el('div','poker-series-rate'), ratio = el('strong');
  rate.append(el('span','','洗豆率'),ratio);
  rate.title = '地主豆总收入 ÷ 欢乐豆总消耗。尚无消耗时显示 —。';
  const details = el('details'), log = el('div','poker-series-log');
  details.append(el('summary','','逐局流水'),log);
  body.append(head,totals,rate,details);
  if (local) body.append(el('p','','仅累计本页当前账号的战绩，切换账号或刷新后清空。'));
  const count = new Intl.NumberFormat('zh-CN');
  let last, wasConnected;
  return { box, render(stats, connected) {
    box.hidden = !stats;
    if (local && (wasConnected !== connected || !last || !stats)) {
      body.open = Boolean(stats && connected);
      wasConnected = connected;
    }
    if (stats === last) return;
    last = stats;
    log.replaceChildren();
    if (!stats) {
      score.textContent = income.textContent = cost.textContent = ratio.textContent = '';
      details.open = false;
      return;
    }
    const n = stats.rows.length;
    score.textContent = n + ' 局 · ' + stats.wins + ' 胜 ' + (n-stats.wins) + ' 负';
    income.textContent = count.format(stats.income);
    cost.textContent = count.format(stats.cost);
    ratio.textContent = stats.cost ? (stats.income * 100 / stats.cost).toFixed(2) + '%' : '—';
    details.hidden = !n;
    for (const row of stats.rows) {
      const line = el('div','poker-series-entry');
      const role = row.role === 1 ? '地主 ' : row.role === 3 ? '农民 ' : '';
      const value = el('span','',(row.beans > 0 ? '地主豆 +' : row.beans < 0 ? '欢乐豆 ' : '') + count.format(row.beans));
      value.toggleAttribute('data-income',row.beans > 0);
      const mode = local && row.mode ? ' · ' + row.mode : '';
      line.append(el('span','','第' + row.number + '局' + mode + ' · ' + role + (row.win ? '胜' : '负')),value);
      log.append(line);
    }
  }};
}
export function mountModelPanel(ctx, scope, { root, el, button }, advisor, lobby, mode) {
  const section = el('section', 'poker-advice');
  section.setAttribute('aria-label', '云端玄算');
  const head = el('div', 'poker-advice-head');
  const form = el('div', 'poker-advice-form');
  const toggle = el('input');
  toggle.type = 'checkbox';
  toggle.setAttribute('aria-label', '启用云端玄算');
  const quota = button('剩余额度', null, () => advisor.refreshQuota());
  quota.title = '点击刷新额度';
  head.append(el('strong', '', '云端玄算'), quota, ctx.ui.styleSwitch(toggle));
  scope.listen(toggle, 'change', () => advisor.enable(toggle.checked, scope));
  const copy = button('复制绑定指令', null, copyPokerText(ctx, scope, () => advisor.view().command,
    '将当前账号的云端绑定指令写入剪贴板。', '已复制，请在群里 @魔孙权 发送', '请手动复制下方的云端绑定指令'));
  const rules = el('p', '', '签到额度按两项相加，每项取最高档。工具箱自首次验证满 3、7、14 天分别加 10、30、100，连续两天无记录重新计算。云端推理与在线刷豆累计完成 0、1 万、10 万、20 万豆分别加 10、20、80、200。当天已签到的额度不变。');
  const delivery = el('p', 'poker-delivery');
  const history = button('同步历史', null, () => {
    if (ctx.window.confirm('向云端上传本人三国斗地主地主和农民的武将累计场次、胜场及最多 1000 个历史局号，用于统计和登记历史对局。是否继续？'))
      void advisor.syncHistory();
  });
  form.append(copy, history);
  const privacy = el('p', '', '开启后自动读取当前用户码，在本机记住该用户码的 QQ 确认。共用设备可向魔孙权发送「云端退出」撤销所有设备。对局期间上传三席用户码、本席手牌、公开操作、匹配分、用卡、余额、结算。无需提交录像。大模型可能抽查请求是否合法、对局上下文和时间是否合理。');
  const models = el('div','poker-models');
  models.setAttribute('role','group');
  models.setAttribute('aria-label','推理模型');
  const choices = ['A','B','C'].map(value => button(value,null,() => advisor.selectScheme(value)));
  models.append(el('span','','模型'), ...choices);
  const row = el('div','poker-advice-line');
  const match = button('匹配', null, () => advisor.match(lobby, mode));
  const stop = button('停止', null, () => advisor.stopMatch());
  row.append(match, stop);
  const penalty = el('p', 'poker-penalty');
  const status = el('p');
  status.setAttribute('role','status');
  const series = seriesPanel(el);
  section.append(el('style','',STYLES), head, models, row, penalty, status, rules, privacy, form, series.box);
  const local = advisor.local && mountLocalPanel(ctx, scope, { root, el, button }, advisor.local, lobby, mode, seriesPanel(el, true));
  root.append(section);
  function render() {
    const v = advisor.view();
    const localActive = local?.(v);
    models.hidden = rules.hidden = Boolean(localActive);
    series.render(v.connected ? v.series : null);
    quota.hidden = !v.connected || !Number.isSafeInteger(v.quota);
    quota.textContent = quota.hidden ? '' : (v.quota < 0 ? '欠费 ' : '剩余额度 ') + Math.abs(v.quota);
    for (const choice of choices) {
      choice.disabled = !!(v.matching || v.continuous || v.taking || v.inTable);
      choice.setAttribute('aria-pressed',String(choice.textContent === (v.scheme || 'B')));
    }
    toggle.checked = v.enabled;
    toggle.disabled = localActive || v.matching || v.continuous || (v.connected && v.inTable);
    row.hidden = !v.connected;
    const countdown = v.enabled && !v.inTable && lobby?.actions?.()?.penalty || '';
    penalty.hidden = !countdown;
    if (penalty.textContent !== countdown) penalty.textContent = countdown;
    match.disabled = Boolean(countdown) || v.matching || v.continuous || v.taking || v.inTable;
    stop.disabled = !v.matching && !v.taking && !v.continuous;
    copy.hidden = !v.command;
    history.hidden = !v.connected || v.inTable || v.matching || v.continuous;
    history.disabled = !!v.importing;
    history.textContent = v.importing ? '同步中…' : '同步历史';
    form.hidden = !v.command && history.hidden;
    privacy.hidden = v.enabled || localActive;
    const label = v.inTable && !v.taking && !v.continuous && !v.error && !v.stopped && v.takeoverStatus || v.status || '';
    status.hidden = !label;
    if (status.textContent !== label) status.textContent = label;
    status.toggleAttribute('data-error', Boolean(v.error));
  }
  scope.add(advisor.subscribe(render));
  if (local) scope.add(advisor.local.subscribe(render));
  return render;
}
