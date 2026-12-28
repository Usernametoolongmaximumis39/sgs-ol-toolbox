import { budget } from './budget.js';
import { sourceName, reasonName } from './sources.js';
import { downloadJSON } from '../../shared/info-runtime.js';
import { requestNative } from '../../shared/request-native.js';
import { openRecordPanel } from '../../shared/records/panel.js';
import { backupRecords } from '../../shared/records/local-data.js';
import { JADE_SEAL, YUANBAO, filterRecords, totals, canAlert } from './model.js';
import { walletNotice, walletInterrupted } from './daily.js';
import { thresholdEditor } from './thresholds.js';
import { assetRows } from './asset-rows.js';
import { logRows } from './log-rows.js';
import { itemNumbers, showFlow, signedChange } from './asset-display.js';
import { mountLedgerRestore } from './restore.js';
const detailPanels = new WeakMap();
const STYLES = `
.sgs-ledger .ledger-restore[hidden],.sgs-ledger .ledger-restore [hidden],.sgs-ledger input[type=file][hidden]{display:none!important}
.sgs-ledger .ledger-restore{border-left:2px solid var(--sgs-accent);border-radius:4px 10px 10px 4px;background:var(--sgs-surface);padding:8px 12px;margin:10px 0;overflow-wrap:anywhere}
.sgs-ledger .ledger-restore[data-problem]{border-left-color:var(--sgs-danger)}
.sgs-ledger .ledger-restore p{line-height:1.65;margin:0;color:var(--sgs-text)}
.sgs-ledger .ledger-restore .bar{margin:8px 0 0}
.sgs-ledger .ledger-restore button:first-child{color:var(--sgs-accent)}
.sgs-ledger .alert-settings{margin:8px 0}.sgs-ledger .alert-settings summary{color:var(--sgs-accent);padding:5px 0}.sgs-ledger .threshold{display:grid;grid-template-columns:minmax(0,1fr) min(148px,67%);align-items:center;gap:8px;font-size:10px;color:var(--sgs-muted);margin-top:6px}.sgs-ledger .threshold input{width:100%;min-width:0;padding:5px 40px 5px 9px;text-align:right;appearance:textfield;-moz-appearance:textfield;font-variant-numeric:tabular-nums}.sgs-ledger .threshold input::-webkit-inner-spin-button,.sgs-ledger .threshold input::-webkit-outer-spin-button{appearance:none;margin:0}
.sgs-ledger .threshold-caption{display:grid;min-width:0;line-height:1.35;overflow-wrap:anywhere}
.sgs-ledger .threshold-name{font-size:11px;color:var(--sgs-text)}
.sgs-ledger .threshold-id{font-size:10px;color:var(--sgs-muted);font-variant-numeric:tabular-nums}
.sgs-ledger .alert-settings .threshold[data-save-error] input.sgs-input{border-color:var(--sgs-danger)}
.sgs-ledger .alert-settings [data-save-error] .threshold-name,
.sgs-ledger .alert-settings summary>.setting-status[data-save-error],
.sgs-ledger .alert-settings .threshold-issue{color:var(--sgs-danger)}
.sgs-ledger .alert-settings .threshold-issue{margin:6px 0 0;line-height:1.55}
.sgs-ledger .threshold-issue>span,.sgs-ledger .threshold-unavailable>span{display:inline-block;max-width:100%;overflow-wrap:anywhere}
.sgs-ledger .alert-settings .threshold-unavailable{margin:6px 0 0;line-height:1.55;overflow-wrap:anywhere}
.sgs-ledger .alert-settings [data-read-error]:not([data-save-error]) .threshold-name,.sgs-ledger .alert-settings summary>.setting-status[data-read-error]:not([data-save-error]),.sgs-ledger .alert-settings .threshold-unavailable{color:var(--sgs-accent)}
.sgs-ledger .alert-settings .threshold[data-read-error] input:disabled::placeholder{color:var(--sgs-muted);opacity:1}
.sgs-ledger .threshold-field{position:relative;min-width:0}.sgs-ledger .threshold-unit{position:absolute;right:8px;top:50%;transform:translateY(-50%);font-size:10px;pointer-events:none;color:var(--sgs-muted)}
.sgs-ledger .alert-settings{border-top:1px solid var(--sgs-border);border-bottom:1px solid var(--sgs-border);padding:5px 0}.sgs-ledger .alert-settings summary{display:flex;align-items:center;gap:7px;list-style:none;min-height:32px}.sgs-ledger .alert-settings summary::-webkit-details-marker{display:none}.sgs-ledger .alert-settings summary:before{content:'';width:5px;height:5px;border-right:1px solid currentColor;border-bottom:1px solid currentColor;transform:rotate(-45deg);transition:transform var(--sgs-motion,0s)}.sgs-ledger .alert-settings[open] summary:before{transform:rotate(45deg)}.sgs-ledger .setting-status{margin-left:auto;font-size:10px;color:var(--sgs-muted)}.sgs-ledger .rules{font-size:10px;color:var(--sgs-muted);margin:10px 0 5px}.sgs-ledger .thresholds{padding-bottom:2px}
.sgs-ledger-alert{box-sizing:border-box;position:fixed;z-index:2147483647;top:15%;left:50%;right:auto;bottom:auto;transform:translateX(-50%);width:420px;max-width:calc(100vw - 32px);padding:20px;background:var(--sgs-bg);border:1px solid var(--sgs-danger);border-radius:12px;box-shadow:0 12px 48px #0008;max-height:70vh;overflow:auto;overflow-wrap:anywhere}
.sgs-ledger .assets{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 10px}
.sgs-ledger .asset{padding:8px 0;min-width:0;border-bottom:1px solid color-mix(in srgb,var(--sgs-border) 50%,transparent)}
.sgs-ledger .assets .asset:only-child{grid-column:1/-1}
.sgs-ledger .asset-head{display:flex;flex-wrap:wrap;gap:2px 5px;align-items:center;min-width:0}
.sgs-ledger .asset img{width:24px;height:24px;object-fit:contain;flex:none}.sgs-ledger .asset .name{font-size:11px}
.sgs-ledger .balance{font-size:19px;line-height:1.5;font-variant-numeric:tabular-nums;color:var(--sgs-text)}
.sgs-ledger .flow{font-size:10px;font-variant-numeric:tabular-nums;display:flex;flex-wrap:wrap;gap:2px 9px}
.sgs-ledger .income{color:var(--sgs-accent)}.sgs-ledger .expense{color:var(--sgs-text)}
.sgs-ledger .assets .asset .balance[data-unconfirmed],
.sgs-ledger .assets .asset .flow>[data-flow-state]:not([data-flow-state=observed]),
.sgs-ledger .total-flow>[data-flow-state]:not([data-flow-state=observed]){color:var(--sgs-muted)}
.sgs-ledger .flow>span,.sgs-ledger .total-flow>span{max-width:100%;overflow-wrap:anywhere}
.sgs-ledger .asset-id{font-size:9px;color:var(--sgs-muted);margin-left:auto;font-variant-numeric:tabular-nums;flex:none}.sgs-ledger h3{font:600 12px var(--sgs-font);margin:16px 0 8px}
.sgs-ledger .ledger-prayer-title{display:flex;align-items:baseline;justify-content:space-between;gap:6px;flex-wrap:wrap;color:var(--sgs-text)}
.sgs-ledger .ledger-prayer-title .muted{font-weight:400}
.sgs-ledger .ledger-prayers[data-empty]{border-left:2px solid var(--sgs-border);padding-left:9px;margin-bottom:10px}
.sgs-ledger .ledger-prayers[data-empty]>p{margin:0 0 3px}
.sgs-ledger .ledger-prayers .prayer-empty{font-size:11px;color:var(--sgs-text)}
.sgs-ledger .ledger-prayers .prayer-info{font-size:10px}
.sgs-ledger .ledger-session-note[data-partial]{color:var(--sgs-accent)}
.sgs-ledger .reward-list{font-size:11px;overflow-wrap:anywhere}.sgs-ledger .warning{border-left:2px solid var(--sgs-accent);padding-left:8px;color:var(--sgs-muted)}
.sgs-ledger .ledger-sync{padding-top:8px;border-top:1px solid var(--sgs-border);margin-top:8px}
.sgs-ledger .ledger-sync .bar{display:flex;flex-wrap:wrap;gap:6px}
.sgs-ledger .ledger-sync .bar button{white-space:nowrap}
.sgs-ledger-detail{box-sizing:border-box;margin:0;position:fixed;z-index:2147483646;width:min(620px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:18px;background:var(--sgs-bg);border:1px solid var(--sgs-border);border-radius:12px;box-shadow:0 12px 40px #0006}
.sgs-ledger-detail .detail-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px}.sgs-ledger-detail h1{font-size:19px;font-weight:600;margin:0}.sgs-ledger-detail .detail-heading button{width:30px;padding:5px}.sgs-ledger-detail .detail-heading button span{display:none}
.sgs-ledger-detail .list{max-height:none;overflow:visible}.sgs-ledger-detail .warning{font-size:11px;line-height:1.7}
.sgs-ledger-detail .filters{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.sgs-ledger-detail .filters label.filter-full{grid-column:1/-1}.sgs-ledger-detail .filters label:has(input[type=search]){grid-column:1/-1}.sgs-ledger-detail .filters label.filter-half{grid-column:auto}.sgs-ledger-detail .filters label:has(input[type=datetime-local]){grid-column:auto}
.sgs-ledger-detail .filters input{display:block;min-width:0;margin-top:4px}.sgs-ledger-detail .summary-items{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:8px 0 16px;max-height:220px;overflow:auto;scrollbar-width:thin}
.sgs-ledger-detail .total-item{padding:8px 10px;background:var(--sgs-surface);border-radius:6px;min-width:0}.sgs-ledger-detail .total-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;margin-bottom:3px}.sgs-ledger-detail .total-flow{display:flex;flex-wrap:wrap;gap:3px 9px;font-size:11px;font-variant-numeric:tabular-nums}
.sgs-ledger-detail .total-heading{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:2px 5px;margin-bottom:3px}
.sgs-ledger-detail .total-heading .total-name{max-width:100%;white-space:normal;overflow:visible;overflow-wrap:anywhere;margin:0}
.sgs-ledger-detail .total-id{max-width:100%;overflow-wrap:anywhere;color:var(--sgs-muted);font-size:10px;font-variant-numeric:tabular-nums}
.sgs-ledger-detail .row-head{align-items:baseline;flex-wrap:wrap}.sgs-ledger-detail .row p{margin:5px 0}.sgs-ledger-detail .log-items{display:flex;flex-wrap:wrap;gap:4px 14px;margin:6px 0;font-variant-numeric:tabular-nums}.sgs-ledger-detail .row details{margin-top:7px}.sgs-ledger-detail .row details p{padding:8px;background:var(--sgs-surface);border-radius:6px}.sgs-ledger-detail .bar:last-child{justify-content:center}
@media(max-width:600px){.sgs-ledger-detail{padding:12px}.sgs-ledger-detail .summary-items{grid-template-columns:repeat(2,minmax(0,1fr))}} 

`;
const time = at => new Date(at).toLocaleString('zh-CN', { hour12: false });
const format = n => n === null ? '未知' : n.toLocaleString('zh-CN');
const rewardsText = items => items.map(i => `${i.name} × ${format(i.delta)}`).join('、');
function setup(ctx, container) {
  const ui = ctx.ui.panel(container); ui.root.classList.add('sgs-ledger');
  const style = ui.el('style'); style.textContent = STYLES; ui.root.append(style); return ui;
}
function errorBlock(ui) {
  const node = ui.el('details', 'error'), summary = ui.el('summary'), text = ui.el('p');
  summary.setAttribute('aria-live', 'polite');
  node.append(summary, text);
  return { node, update(error, title = '账本异常 · 查看完整详情') {
    if (node.hidden !== !error) node.hidden = !error;
    if (summary.textContent !== title) summary.textContent = title;
    if (text.textContent !== (error || '')) text.textContent = error || '';
  } };
}
function ledgerScreenButton(ctx, controller, ui) {
  async function read(owner, current) {
    const snapshot = await controller.screenSnapshot(owner, current);
    if (!snapshot || !current()) return null;
    const { records, balances, warning } = snapshot;
    const { rows } = backupRecords({ schema: 1, account: { id: owner }, records });
    return { rows, balances, warning };
  }
  const button = ui.button('大屏账本', 'expand', () => openRecordPanel(ctx, controller, { stream: 'events', read }));
  button.title = '在工具箱内查看本号全部已记录流水和余额，可筛选并导出 Excel';
  button.style.whiteSpace = 'nowrap';
  return button;
}
export function renderPanel(ctx, container, controller, wish) {
  const ui = setup(ctx, container), { el, root } = ui;
  const account = el('p', 'muted', '登录后显示资产与收支'), assets = el('div', 'assets'), note = el('p', 'muted ledger-session-note'), bar = el('div', 'bar'), error = errorBlock(ui);
  const refreshButton = ui.button('刷新配置', 'refresh', () => controller.load(true));
  const wide = ledgerScreenButton(ctx, controller, ui);
  wide.style.flex = '1 0 100%';
  bar.append(ui.button('详细账本', 'info', () => openDetails(ctx, controller)), refreshButton, wide);
  const prayerTitle = el('h3', 'ledger-prayer-title', '祈愿台'), prayers = el('div', 'ledger-prayers'), help = el('p', 'muted');
  prayerTitle.append(el('span', 'muted', '本次登录'));
  const syncSection = el('div', 'ledger-sync'), syncBar = el('div', 'bar'), syncStatus = el('p', 'muted'), syncError = errorBlock(ui);
  syncStatus.setAttribute('role', 'status');
  const syncButton = ui.button('同步账本', 'refresh', () => controller.syncLedger());
  syncBar.append(syncButton); syncSection.append(syncBar, syncStatus, syncError.node);
  const settings = el('details', 'alert-settings'), settingsBody = el('div', 'thresholds'), settingsHelp = el('p', 'muted', '仅比较 7 天内记录 · 0 为关闭'), settingSummary = el('summary'), settingStatus = el('span', 'setting-status');
  settingSummary.append(el('span', '', '预警设置'), settingStatus);
  const rules = el('p', 'rules', '元宝含绑定、限时；玉玺含碎片（10 片 = 1 枚）。如意结仅记录收支。');
  settings.append(settingSummary, settingsHelp, settingsBody, rules);
  const updateThresholds = thresholdEditor(ctx, ui, controller, settingsBody, settingStatus);
  let lastPrayers;
  const planner = budget(ui, wish);
  root.append(account, note, assets, settings, bar, planner.box, syncSection, error.node, prayerTitle, prayers, help);
  const updateAssets = assetRows(ctx, ui, assets, format, time);
  // WebKit can shorten the scroll range while text nodes are replaced. Keep
  // unchanged lines (including a long sync notice) intact on balance updates.
  function write(node, property, value) {
    if (node[property] !== value) node[property] = value;
  }
  function draw() {
    const v = controller.view({ currentOnly: true });
    planner.draw(v);
    write(refreshButton, 'disabled', Boolean(v.loadingConfig));
    write(wide, 'disabled', !v.who.id || Boolean(v.loading));
    write(refreshButton.lastChild, 'textContent', v.loadingConfig ? '读取中…' : '刷新配置');
    write(account, 'hidden', Boolean(v.who.id));
    write(note, 'hidden', !v.who.id);
    note.toggleAttribute('data-partial', Boolean(v.session?.incomplete));
    write(syncSection, 'hidden', !v.sync);
    write(syncButton, 'disabled', !v.sync?.bound || Boolean(v.loading || v.sync?.busy));
    const statusText = v.sync?.status || (!v.who.id ? '登录后可同步余额和流水'
      : v.sync?.bound ? '等待云同步' : '在「管理 → 云同步」绑定当前账号');
    write(syncStatus, 'textContent', statusText);
    syncError.update(v.sync?.error);
    write(help, 'textContent', v.sync?.bound ? '登录后及在线时每分钟向已绑定服务器同步账号资料、余额与流水' : '收支分别累计 · 日志保存在本机');
    const missing = walletInterrupted(v.session) ? '记录曾中断，收支不完整' : '物品或祈愿记录不完整';
    write(note, 'textContent', v.session ? '本次登录 · ' + (v.session.incomplete ? missing : '仅含已观察收支') : '等待本次登录记录');
    write(note, 'title', v.session ? '观察起于 ' + time(v.session.at) : '');
    const enabled = v.items.filter(row => canAlert(row.ID, row.name) && row.threshold > 0).length;
    const statusLabel = !v.who.id ? '等待登录' : enabled ? enabled + ' 项启用' : '全部关闭';
    const numbers = itemNumbers(v.items);
    error.update(v.error); updateAssets(v, numbers);
    updateThresholds(v, numbers, statusLabel);
    const prayersKey = JSON.stringify([v.who.id, v.knotsKnown, v.loading,
      v.prayers.map(p => [p.name, p.times, p.pending, [...p.rewards.values()]]), v.unmatched.map(r => r.items)]);
    if (prayersKey === lastPrayers) return;
    lastPrayers = prayersKey;
    const lines = prayers.ownerDocument.createDocumentFragment();
    if (!v.prayers.length) lines.append(el('p', 'prayer-empty',
      !v.who.id ? '登录后显示祈愿记录' : v.loading ? '正在读取本机记录…' : '暂无已确认的祈愿记录'));
    if (v.who.id && !v.knotsKnown) lines.append(el('p', 'muted prayer-info', '活动资料未就绪，暂不显示如意结'));
    for (const p of v.prayers) {
      const row = el('article', 'row'); row.append(el('strong', '', `${p.name} ${format(p.times)} 次`), el('p', 'reward-list', `获得：${p.rewards.size ? rewardsText([...p.rewards.values()]) : '奖励待核对'}`));
      if (p.pending) row.append(el('p', 'muted', `${p.pending} 笔未关联奖励通知`)); lines.append(row);
    }
    for (const r of v.unmatched) lines.append(el('p', 'warning reward-list', `未关联次数的祈愿台奖励：${rewardsText(r.items)}`));
    prayers.toggleAttribute('data-empty', !v.prayers.length && !v.unmatched.length);
    prayers.replaceChildren(lines);
  }
  const off = controller.subscribe(draw); draw(); controller.load();
  return ctx.scope.add(() => { off(); ui.dispose(); });
}
export function openDetails(ctx, controller, initial) {
  controller.refreshOnOpen?.();
  const existing = detailPanels.get(controller);
  if (existing && !initial) { existing.root.focus(); return existing; }
  existing?.dispose();
  const win = ctx.window, doc = ctx.document, child = ctx;
  const ui = setup(ctx, doc.body), { el, root } = ui;
  root.classList.add('sgs-ledger-detail'); root.tabIndex = -1;
  root.setAttribute('role', 'region'); root.setAttribute('aria-label', '详细账本');
  function theme(current) {
    for (const [key, value] of Object.entries(current?.tokens || {})) root.style.setProperty(`--sgs-${key}`, value);

  }
  theme(ctx.themes.current); const offTheme = ctx.themes.subscribe(theme);
  let period = 'all', kind = 'all', page = 0, alive = true;
  const title = el('h1', '', '账本'), who = el('p', 'muted'), status = el('p', 'warning'), filters = el('div', 'filters');
  const from = ui.input('开始时间', 'datetime-local'), to = ui.input('结束时间', 'datetime-local'), item = ui.input('物品名称或完整 ID');
  if (initial) {
    const local = ms => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 23);
    from.step = to.step = '0.001';
    from.value = local(initial.from); to.value = local(initial.to); item.value = initial.item;
  }
  for (const [name, input, cls] of [['开始时间', from, 'filter-half'], ['结束时间', to, 'filter-half'], ['物品名称或完整 ID', item, 'filter-full']]) { const label = el('label', cls, name); label.append(input); filters.append(label); ui.listen(input, 'input', () => { page = 0; draw(); }); }
  const periodControl = ui.segments([['all', '全部登录'], ['session', '本次登录']], period, v => { period = v; page = 0; draw(); });
  const kindControl = ui.segments([['all', '全部日志'], ['goods', '物品流水'], ['prayer', '祈愿台']], kind, v => { kind = v; page = 0; draw(); });
  const bar = el('div', 'bar'), count = el('p', 'muted'), summary = el('div', 'summary-items'), logs = el('div', 'list'), error = errorBlock(ui), nav = el('div', 'bar');
  const prepareLogs = logRows(root, logs, el);
  const prev = ui.button('上一页', null, () => { page--; draw(); }), next = ui.button('下一页', null, () => { page++; draw(); }), pageText = el('span', 'muted'); nav.append(prev, pageText, next);
  const live = () => alive && !ctx.scope.signal.aborted;
  const restore = mountLedgerRestore(ui, ctx, controller, live);
  let exporting, exportIssue;
  // Keep the last file's limitations visible across filter and live updates.
  // A new account or a successful export supersedes this dialog-local notice.
  function showErrors(v) {
    if (exportIssue && exportIssue.owner !== v.who.id) exportIssue = null;
    error.update([exportIssue?.message, v.error].filter(Boolean).join('\n\n'), exportIssue?.title);
  }
  const exportButton = ui.button('导出筛选日志', 'download', async () => {
    const view = controller.view(), id = view.who.id;
    if (!id || view.loading || exporting || restore.pending() || !live()) return;
    const filters = selection(view), request = { owner: id };
    const current = () => live() && exporting === request && ctx.native.account().id === id && ctx.permissions?.has?.('files') !== false;
    exporting = request;
    exportButton.disabled = true;
    try {
      const permission = requestNative(ctx, 'files', '将当前账号筛选出的账本流水导出到本机。', () => true);
      if ((permission !== true && !await permission) || !current() || restore.pending()) return;
      let warning = '';
      if (controller.refreshLocal) {
        try {
          if (!await controller.refreshLocal(id, current)) return;
        } catch (problem) {
          // Storage can be unavailable in private browsing. Retain the
          // original ability to save observations held only in this tab.
          warning = '未能重新读取本机历史。文件仅包含当前窗口已加载且符合筛选的记录，可能缺少其他窗口的新流水。请稍后重新导出。\n' + (problem?.message || String(problem));
        }
      }
      if (!current() || restore.pending()) return;
      const v = controller.view();
      if (v.loading || v.who.id !== id) return;
      downloadJSON(child, `账本-${id}.json`, { schema: 1, account: v.who, exportedAt: new Date().toISOString(), records: selected(v, filters) });
      exportIssue = warning ? { owner: id, title: '导出可能不完整 · 查看详情', message: warning } : null;
      showErrors(v);
    } catch (problem) {
      if (current()) {
        exportIssue = { owner: id, title: '账本导出失败 · 查看详情', message: '未能导出账本。' + (problem?.message || String(problem)) };
        showErrors(controller.view());
      }
    } finally {
      if (exporting === request) {
        exporting = null;
        if (live()) exportButton.disabled = !ctx.native.account().id;
      }
    }
  });
  const wide = ledgerScreenButton(ctx, controller, ui);
  bar.append(wide, exportButton, restore.choose, restore.field,
    ui.button('清除筛选', 'reset', () => {
      from.value = to.value = item.value = ''; period = kind = 'all'; page = 0;
      for (const group of [periodControl, kindControl]) [...group.children].forEach((button, index) => button.setAttribute('aria-pressed', String(index === 0)));
      draw();
    }));
  const heading = el('div', 'detail-heading'), close = ui.button('关闭账本', 'close', () => cleanup());
  close.replaceChildren(close.querySelector('svg')); close.title = '关闭账本'; close.setAttribute('aria-label', '关闭账本'); heading.append(title, close);
  root.append(heading, who, status, filters, periodControl, kindControl, bar, restore.box, error.node, count, summary, logs, nav);
  function selection(v) {
    return { from: from.value ? new Date(from.value).getTime() : 0, to: to.value ? new Date(to.value).getTime() : Infinity,
      item: item.value.trim(), kind, session: period === 'session' ? v.session?.id || 'none' : '' };
  }
  function selected(v, values = selection(v)) {
    return filterRecords(v.records, values).filter(r => r.items.length || r.kind !== 'goods' || r.prayerReward);
  }
  function draw(automatic = false) {
    if (!alive || win.closed || ctx.scope.signal.aborted) return;
    if (initial?.owner && ctx.native.account().id !== initial.owner) { cleanup(); return; }
    const v = controller.view(), range = selection(v), rows = selected(v, range).sort((a, b) => b.at - a.at);
    const pages = Math.max(1, Math.ceil(rows.length / 100)); page = Math.max(0, Math.min(page, pages - 1));
    const updateLogs = prepareLogs(v.who.id, automatic);
    // A failed read can return after switching away and back to the same ID.
    // Retire the request on the first switch, even if a new export has begun.
    if (exporting && exporting.owner !== v.who.id) exporting = null;
    exportButton.disabled = Boolean(exporting) || v.loading || !v.who.id;
    wide.disabled = !v.who.id || Boolean(v.loading);
    restore.accountChanged(v.who.id);
    who.textContent = v.who.id ? `${v.who.nickname || '当前账号'} · ${v.who.id} · ${v.sync?.bound ? '含云同步记录' : '仅保存在当前浏览器'}` : '等待登录';
    const walletOnly = range.item === String(YUANBAO);
    const walletMissing = walletInterrupted(v.session, range.from, range.to) ||
      v.records.some(r => walletNotice(r) && r.at >= range.from && r.at <= range.to && (!range.session || r.session === range.session));
    const warning = walletInterrupted(v.session) ? '本次登录记录曾中断，收支不完整。' : '本次登录的物品或祈愿记录不完整。';
    status.textContent = walletOnly
      ? '元宝含普通、绑定和限时元宝，仅统计观察到的变动。' + (walletMissing ? '所选时段记录有缺口，收支可能不完整。' : '')
      : '仅记录插件运行期间观察到的流水，首次背包快照不计为收入。' + (v.session?.incomplete ? warning : '');
    showErrors(v); count.textContent = `${v.loading ? '正在读取本机历史… · ' : ''}筛选结果 ${rows.length} 条 · 收入与消耗分别统计`;
    prev.disabled = page === 0; next.disabled = page + 1 >= pages; pageText.textContent = `${page + 1} / ${pages} 页`; summary.replaceChildren();
    const names = new Map(rows.flatMap(r => r.items.map(i => [i.id, i.name])));
    const numbers = itemNumbers(Array.from(names, ([ID, name]) => ({ ID, name })));
    const loaded = Boolean(v.who.id && !v.loading && !v.archiveUnavailable);
    for (const [id, total] of totals(rows)) {
      const zeroKnown = loaded && !(id === YUANBAO ? walletMissing : v.session?.incomplete);
      const card = el('div', 'total-item'), name = el('strong', 'total-name', names.get(id) || String(id)); name.title = `${names.get(id)} · ID ${id}`;
      const number = numbers.get(Number(id));
      if (number) {
        const heading = el('div', 'total-heading'), tag = el('span', 'total-id', number);
        tag.title = '物品 ID ' + id;
        heading.append(name, tag); card.append(heading);
      } else card.append(name);
      const flow = el('div', 'total-flow');
      for (const direction of ['income', 'expense']) {
        const amount = el('span', direction);
        showFlow(amount, direction, total[direction], zeroKnown, format);
        flow.append(amount);
      }
      card.append(flow); summary.append(card);
    }
    updateLogs(rows.slice(page * 100, (page + 1) * 100), (article, row) => {
      const head = el('div', 'row-head');
      const label = row.kind === 'prayer' ? `${row.prayer.name} ${format(row.prayer.times)} 次` : row.kind === 'notice' ? '记录说明' : row.prayerReward ? '祈愿台奖励到账' : '物品变动';
      head.append(el('strong', '', label), el('time', 'muted', time(row.at))); article.append(head);
      if (row.restoredLocally === true) article.append(el('p', 'muted', '从本人备份补入 · 仅限本机'));
      const items = el('div', 'log-items');
      for (const i of row.items) { const n = el('span', i.delta > 0 ? 'income' : 'expense', `${i.name} ${signedChange(i.delta,format)}`); n.title = `物品 ID ${i.id}`; items.append(n); }
      article.append(items);
      if (row.prayer) article.append(el('p', 'reward-list', row.synced ? '奖励到账见道具流水' : row.prayer.matched ? `获得：${rewardsText(row.rewards)}` : '奖励通知未关联，待核对'));
      if (row.note) article.append(el('p', '', row.note));
      const reason = reasonName(row.source, row.type);
      article.append(el('p', 'muted', `${row.synced ? '同步记录 · ' : ''}${sourceName(row.source)}${reason ? ` · ${reason}` : ''}${row.giver ? ` · 赠送者 ${row.giver}` : ''}${row.reconciled ? ' · 已与到账通知去重' : ''}${row.linkedPrayer ? ' · 已关联祈愿台成功回包' : ''}`));
    });
  }
  const anchor = doc.querySelector('[data-sgs-toolbox="core"]');
  const position = () => {
    const r = anchor?.getBoundingClientRect(), width = root.getBoundingClientRect().width, vw = win.innerWidth;
    const left = r && r.left >= width + 20 ? r.left - width - 8 : r && vw - r.right >= width + 20 ? r.right + 8 : Math.max(12, vw - width - 12);
    root.style.left = `${left}px`; root.style.top = `${Math.max(12, Math.min(r?.top || 12, win.innerHeight - 160))}px`;
    root.style.maxHeight = `${Math.max(100, win.innerHeight - parseFloat(root.style.top) - 12)}px`;
  };
  const off = controller.subscribe(() => draw(true)), offResize = ctx.scope.listen(win, 'resize', position);
  const observer = anchor ? new win.MutationObserver(position) : null;
  observer?.observe(anchor, { attributes: true, attributeFilter: ['style', 'hidden'] });
  const trigger = doc.activeElement;
  const cleanup = ctx.scope.add(() => { if (!alive) return; alive = false; off(); offTheme(); offResize(); observer?.disconnect(); detailPanels.delete(controller); ui.dispose(); if (trigger?.isConnected) trigger.focus(); });
  ui.listen(root, 'keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); cleanup(); } });
  const handle = { root, dispose: cleanup }; detailPanels.set(controller, handle);
  draw(); position(); root.focus(); controller.load(); return handle;
}

export function renderAlerts(ctx, controller) {
  const ui = setup(ctx, ctx.document.body); ui.root.classList.remove('sgs-ledger'); ui.root.classList.add('sgs-ledger-alert');
  ui.root.setAttribute('role', 'alertdialog'); ui.root.setAttribute('aria-label', '重要物品减少预警');
  const messages = ui.el('div');
  ui.root.append(ui.el('h3', '', '重要物品减少预警'), messages, ui.button('知道了，立即检查', 'check', () => controller.dismissAlerts()));
  const theme = current => { for (const [key, value] of Object.entries(current?.tokens || {})) ui.root.style.setProperty('--sgs-' + key, value); };
  theme(ctx.themes.current); const offTheme = ctx.themes.subscribe(theme);
  let previousAlerts, alive = true;
  const draw = async () => {
    const alerts = controller.getAlerts();
    if (alerts === previousAlerts) return;
    previousAlerts = alerts;
    ui.root.hidden = true;
    messages.replaceChildren();
    if (!alerts.length) return;
    const owner = ctx.native.account().id;
    try {
      await requestNative(ctx, 'notify', '提醒你当前账号的重要物品或余额减少。', () => {
        if (!alive || alerts !== controller.getAlerts() || owner !== ctx.native.account().id) return;
        messages.replaceChildren(...alerts.map(text => ui.el('p', '', text)));
        ui.root.hidden = false;
      });
    } catch (error) { if (alive) ctx.reportError?.(error); }
  };
  const off = controller.subscribe(draw); draw();
  return ctx.scope.add(() => { alive = false; off(); offTheme(); ui.dispose(); });
}
