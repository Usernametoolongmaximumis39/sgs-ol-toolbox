import { track } from './companions.js';
import { downloadJSON } from '../../shared/info-runtime.js';
import { requestNative } from '../../shared/request-native.js';
import { nativeFilePicker } from '../../shared/native-file-picker.js';
import { openRecordPanel } from '../../shared/records/panel.js';
import { backupRecords } from '../../shared/records/local-data.js';
import { MODES, filterRecords } from './model.js';
import { resultName, winSummary, retainedScope } from './battle.js';
import { groupedStatistics, sideOf, sideName } from './groups.js';
import { BEIJING_OFFSET } from './daily.js';
import { createController } from './controller.js';
import { showContributionPanel } from './contribution-panel.js';
import { attachMatchStats } from '../../shared/stats/index.js';
const percent = value => value == null ? '未知' : `${(value * 100).toFixed(1)}%`;
export function compareStats(a, b, key, direction = 'desc') {
  // Unknown rates always follow known rates in either direction.
  if (a[key] == null && b[key] != null) return 1;
  if (b[key] == null && a[key] != null) return -1;
  return (direction === 'asc' ? 1 : -1) * ((a[key] ?? 0) - (b[key] ?? 0)) || b.appear - a.appear || a.id - b.id;
}
export function activate(ctx) {
  const controller = createController(ctx, { onContributionInvite: async () => {
    const id = ctx.native.account().id;
    try {
      await requestNative(ctx, 'notify', '在大厅显示战绩统计邀请，是否参与仍由你决定。', () => {
        if (ctx.native.account().id !== id || !ctx.game.getScene() || ctx.game.isInGame()) return;
        const settings = controller.contribution.settings();
        if (!settings.neverInvite && settings.choice === 'off') openContribution(true);
      });
    } catch (error) { if (!ctx.scope.closed) ctx.reportError?.(error); }
  } });
  // Activate once, including when no settings view is open. recordOnly never enters this path.
  const study = controller.contribution && attachMatchStats(ctx, {
    settingsPath: '信息 → 胜率（出框与胜率统计）→ 战绩贡献设置 → 云端统计',
  });
  const companions = ctx.subscribe ? track(ctx) : null;
  let details = null, contributionPanel = null;
  function openContribution(invitation) {
    if (contributionPanel?.host.isConnected) {
      if (invitation || !contributionPanel.invitation) return;
      contributionPanel.close();
    }
    contributionPanel = showContributionPanel(ctx, controller, invitation, () => openDetails({ tab: 'history' }), study);
  }
  async function readBattles(owner, current) {
    // Use the same committed account snapshot as JSON export. No file is created.
    const file = await controller.exportBackup(current);
    if (!file || !current() || file.data.accountId !== owner) return null;
    const { names, gaps } = controller.view();
    const { rows } = backupRecords({ ...file.data, names });
    const warning = [file.warning, gaps ? '记录曾中断，部分对局或出框可能缺失。' : ''].filter(Boolean).join('\n');
    return { rows, warning };
  }
  const render = (container, { detailed = false, initial = {} } = {}) => {
    const ui = ctx.ui.panel(container), { root, el, listen, input, button, segments } = ui;
    let { tab = 'stats', mode = 26, search = '', sort = 'appear', min = 0, start = 0, end = 0, role = 'all', direction = 'desc' } = initial;
    const today = initial.today === true;
    let count = 50, alive = true, clearRequest = null;
    const note = el('p', 'muted'), summary = el('div', 'stat'), totals = el('p', 'muted'), state = el('p', 'muted'), bar = el('div', 'bar');
    bar.style.cssText = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;gap:6px';
    const refresh = button('刷新', 'refresh', () => { void controller.refreshNames(); controller.refreshHistory(); }); refresh.title = '刷新武将名称并补收官方七日战绩；登录和开始下一局时也会自动补收';
    let exporting, exportIssue;
    const exportButton = button('导出', 'download', async () => {
      const owner = controller.view().who.id;
      if (!owner || exporting || !alive || ctx.scope.signal.aborted) return;
      const request = exporting = { owner };
      const current = () => alive && exporting === request && !ctx.scope.signal.aborted &&
        ctx.native.account().id === owner && ctx.permissions?.has?.('files') !== false;
      exportButton.disabled = true;
      try {
        const permission = requestNative(ctx, 'files', '将当前账号的全部本机出框和战绩导出到本机，不限当前筛选。', () => true);
        if ((permission !== true && !await permission) || !current()) return;
        const file = await controller.exportBackup(current);
        if (!file || !current()) return;
        downloadJSON(ctx, `出框与胜率统计-${owner}.json`, file.data);
        exportIssue = file.warning ? { owner, title: '导出可能不完整 · 查看详情', message: file.warning } : null;
      } catch (problem) {
        if (current()) exportIssue = { owner, title: '导出失败 · 查看详情', message: '未能导出战绩。' + String(problem?.message || problem) };
      } finally {
        if (exporting === request) { exporting = null; draw(); }
      }
    });
    if (today) {
      exportButton.title = '导出本号的全部出框和战绩，不限当前筛选，不含仅在今日显示的官方记录';
      bar.dataset.today = '';
    }
    bar.append(refresh, exportButton);
    const heading = detailed && el('h1', '', '出框与胜率统计');
    if (!detailed) {
      const detailButton = button('查看详情', 'info', () => openDetails({ tab, mode, search, sort, min, start, end, role, direction }));
      detailButton.style.gridColumn = '1 / -1'; bar.append(detailButton);
    }
    else { root.dataset.appearanceDetails = ''; root.prepend(heading); }
    const wide = button('大屏战绩', 'expand', () => openRecordPanel(ctx, controller, { stream: 'matches', read: readBattles }));
    wide.title = '在工具箱内查看本号全部已保存战绩和出框，可筛选并导出 Excel（不含仅在今日显示的官方记录）';
    wide.style.cssText = 'grid-column:1/-1;white-space:nowrap';
    bar.append(wide);
    const syncButton = controller.view().canSyncMatches ? button('同步出框与战绩', 'refresh', () => controller.syncVerifiedMatches()) : null;
    if (syncButton) {
      syncButton.title = '与已绑定的服务器同步经官方对局编号核实的战绩与出框';
      syncButton.style.gridColumn = '1 / -1';
      bar.append(syncButton);
    }
    const contributionButton = controller.contribution && button('战绩贡献设置', 'share', () => openContribution(false));
    if (contributionButton) { contributionButton.style.gridColumn = '1 / -1'; bar.append(contributionButton); }
    const tabs = segments([['stats', '统计总览'], ['history', '对局历史']], tab, v => { tab = v; count = 50; draw(); });
    const modeOptions = [[26, '排位'], [35, '斗地主'], [44, '单骑']];
    if (mode === 0) modeOptions.unshift([0, '全部']);
    const modes = segments(modeOptions, mode, v => { mode = v; role = 'all'; count = 50; draw(); });
    const find = input('搜索武将'); find.value = search; listen(find, 'input', () => { search = find.value.trim(); count = 50; draw(); });
    const filters = el('details', 'sgs-fold'), fields = el('div', 'filters');
    const minimum = input('最少出框或出场次数', 'number'); minimum.min = '0'; minimum.value = String(min);
    minimum.style.width = '96px';
    const from = input('开始时间', 'datetime-local'), to = input('结束时间', 'datetime-local');
    // The overview's history dates and filter controls must use the same
    // time zone even on devices configured for a different local zone.
    const localDate = time => {
      if (!time) return '';
      const d = new Date(time + (today ? BEIJING_OFFSET : -new Date(time).getTimezoneOffset() * 60000));
      return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 16) : '';
    };
    from.value = localDate(start); to.value = localDate(end);
    const minRow = el('label', '', '最少次数');
    minRow.style.cssText = 'grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:8px';
    minRow.append(minimum);
    fields.append(minRow);
    for (const [label, node] of [['开始时间', from], ['结束时间', to]]) { const n = el('label', 'filter-full', label); n.append(node); fields.append(n); }
    listen(minimum, 'input', () => { min = Math.max(0, Number(minimum.value) || 0); count = 50; draw(); });
    const parseDate = value => value ? new Date(value + (today ? '+08:00' : '')).getTime() : 0;
    const dates = () => { start = parseDate(from.value); end = parseDate(to.value); count = 50; draw(); };
    listen(from, 'change', dates); listen(to, 'change', dates);
    const roles = el('div', 'side-options'), roleGroups=[];
    for(const id of [26,35,44]){
      const items=id===35?[['all','不限'],['landlord','地主'],['farmer','农民']]
        :[['all','不限'],['first','先手'],['second','后手']];
      const group=segments(items,role,v=>{role=v;count=50;draw();});group.setAttribute('aria-label',MODES[id]+'身份与先后手');
      roles.append(group);roleGroups.push({id,group,items});
    }
    const sideHelp=el('p','muted');roles.append(sideHelp);
    const sorts = segments([['rate', '胜率'], ['wins', '胜场数'], ['played', '出场数'], ['appear', '出框数']], sort, v => { sort = v; count = 50; draw(); });
    sorts.setAttribute('aria-label', '排序方式');
    const order = segments([['desc', '从高到低'], ['asc', '从低到高']], direction, value => { direction = value; draw(); });
    const filterLabel = el('summary', '', '筛选与排序');
    filters.append(filterLabel, fields, sorts, order);
    if (detailed && !today) filters.open = true;
    const captureState = el('details', 'sgs-fold'), captureSummary = el('summary'), captureText = el('p');
    const dismissCapture = button('知道了', 'check', () => controller.dismissCaptureNotice());
    captureState.append(captureSummary, captureText, dismissCapture);
    const historyState = el('p', 'muted'); historyState.setAttribute('role', 'status');
    const syncState = el('p', 'muted'); syncState.setAttribute('role', 'status');
    const error = el('details', 'error'), errText = el('p'), retry = button('重试保存', 'save', () => controller.retry());
    const errTitle = el('summary');
    errTitle.setAttribute('aria-live', 'polite');
    errText.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere';
    error.append(errTitle, errText, retry);
    const list = el('div', 'list'); list.setAttribute('aria-label', '出框与战绩记录');
    const more = button('加载更多', null, () => { count += 50; draw(); });
    const help = el('details', 'sgs-fold');
    help.append(el('summary', '', '统计口径与数据记录'), el('p', '', '仅统计正式排位、斗地主基础/高级场和单骑无双匹配。单骑训练房和好友对决不计入统计。自由欢乐22、排位演武、公会战22、赛事、扑克牌斗地主及其他训练局不采集。\n出框率＝出现局数/已采集候选的局数；选取率＝选中次数/选取结果已知的出框次数。胜率＝胜场/(胜场+败场)，平局及结果未知不计分母。相同武将每局只算一次。\n结算只认自己座位的结果。斗地主按地主/农民分开；排位1、4号位为先手，2、3号位为后手；单骑按先手/后手分开。座次读取客户端已确定的一基行动顺序，不把协议座位ID当成号位。缺少身份或先后手依据的数据不保存、不统计；旧数据及恢复备份中的此类记录会剔除。不限时合并同模式的先后手或地主/农民，按合计胜败场计算胜率；选择具体先后手或身份时仅统计对应记录。不同模式分别显示，出框率分母为同模式当前筛选候选局数。历史出框没有胜负信息，不补造胜率；未采到候选的已完成对局可只计战绩。平均时长来自官方结算。\n出框只在启用期间采集；断线、重连、消息缺口不补造出框，已有出框保留。登录、开始下一局及点击刷新时补收官方七日战绩（每模式最多100局）；官方尚未入库时需稍后刷新。现有出框可用来补齐结算。云同步成功后，后台会从官方录像补收第一条有效记录之后的遗漏对局。缺少可靠模式、出框或先后手依据的录像会跳过。出框和战绩按账号保存在本机，条数不限，容量取决于设备可用的存储空间。绑定云同步后，仅同步经官方对局编号核实的战绩及关联的出框。'));
    const restoreInput = input('恢复工具箱备份', 'file'); restoreInput.accept = '.json,application/json'; restoreInput.hidden = true;
    const picker = nativeFilePicker(ctx, restoreInput, '读取你选择的出框和战绩备份，核对账号后合并到本机记录。',
      () => alive && !restore.disabled ? controller.view().who.id : null);
    const restore = button('恢复工具箱备份', 'download', picker.open);
    listen(restoreInput, 'change', () => { const file = picker.take(); if (file) void controller.restore(file); });
    const askClear = () => { clearRequest = controller.prepareClear(); confirmation.hidden = !clearRequest; };
    const clear = button('清空本机记录', 'trash', askClear); clear.className = 'danger';
    const confirmation = el('div'); confirmation.hidden = true;
    const cancelClear = () => { confirmation.hidden = true; clearRequest = null; };
    const yes = button('确认清空', null, () => { const request = clearRequest; cancelClear(); if (request) controller.clear(request); }); yes.className = 'danger';
    const no = button('取消', null, cancelClear);
    listen(help, 'toggle', () => { if (!help.open) cancelClear(); });
    const confirmBar = el('div'); confirmBar.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:6px'; confirmBar.append(yes, no);
    const confirmText = el('p', 'muted');
    confirmation.append(confirmText, confirmBar);
    const helpActions = el('div'); helpActions.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(146px,100%),1fr));gap:6px;margin-top:8px'; helpActions.append(restore, clear);
    help.firstElementChild.after(helpActions, restoreInput, confirmation);
    let clearOwner = null;
    const feedback = el('details', 'sgs-fold'), feedbackTitle = el('summary'), feedbackText = el('p'), feedbackActions = el('div');
    feedback.setAttribute('data-clear-feedback', '');
    feedbackTitle.setAttribute('aria-live', 'polite');
    feedbackText.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;text-wrap:balance';
    feedbackActions.style.cssText = confirmBar.style.cssText;
    const retryClear = button('重试清空', null, () => {
      const owner = clearOwner;
      if (controller.view().who.id !== owner) return;
      controller.dismissClearFeedback(owner);
      help.open = true; askClear(); no.focus();
    });
    const retryCleanup = button('仅移除旧副本', null, () => controller.retryClearCleanup(clearOwner));
    const dismissFeedback = button('关闭提示', null, () => controller.dismissClearFeedback(clearOwner));
    feedbackActions.append(retryClear, retryCleanup, dismissFeedback);
    feedback.append(feedbackTitle, feedbackText, feedbackActions);
    function drawClearFeedback(v, busy) {
      const issue = v.clearFeedback;
      feedback.hidden = !issue;
      if (!issue) {
        if (clearOwner !== null) { clearOwner = null; feedbackTitle.textContent = feedbackText.textContent = ''; }
        return;
      }
      const changed = clearOwner !== v.who.id || feedbackText.textContent !== issue.message;
      clearOwner = v.who.id;
      retryClear.hidden = detailed || !issue.failed || Boolean(issue.stale);
      retryCleanup.hidden = !issue.retry;
      retryClear.disabled = busy || clear.disabled;
      retryCleanup.disabled = busy;
      if (!changed) return;
      feedbackTitle.textContent = issue.title || (issue.failed ? '清空失败' : issue.done ? '旧副本已移除' : '已清空 · 旧副本仍在');
      feedbackTitle.style.color = issue.failed ? 'var(--sgs-danger)' : 'var(--sgs-accent)';
      feedbackText.textContent = issue.message;
      feedback.open = true;
      // Keep the result beside the command, or above the list on a later visit.
      (help.open ? confirmation : state).after(feedback);
      if (help.open) feedback.scrollIntoView?.({ block: 'center' });
    }
    const companionView = companions?.(ui, () => controller.view().who.id);
    root.append(note, summary, totals, state, bar, historyState, syncState, captureState, feedback, tabs, modes, roles, find, filters, error, list, more, help);
    if (companionView) root.append(companionView.box);
    function metrics(node, values) { const m = el('div', 'metrics'); for (const [value, label] of values) { const n = el('span', '', label); n.prepend(el('b', '', String(value))); m.append(n); } node.append(m); }
    function draw() {
      if (!alive || ctx.scope.signal.aborted) return;
      const v = controller.view(), busy = v.openingStore || v.reviewing || v.restoring;
      if (clearRequest && clearRequest.owner !== v.who.id) cancelClear();
      confirmText.textContent = v.storageBlocked ? '当前账号有无法读取的记录。清空会删除这些记录和旧副本，无法撤销。'
        : '将删除当前账号的全部本机出框和战绩，请先导出备份。';
      note.hidden = Boolean(v.who.id);
      note.textContent = '等待登录当前账号';
      historyState.textContent = v.historyStatus; historyState.hidden = !v.historyStatus;
      const syncText = v.canSyncMatches && v.who.id && !v.syncBound ? '在「管理 → 云同步」绑定当前账号' : v.syncStatus;
      syncState.textContent = syncText; syncState.hidden = !syncText;
      if (syncButton) syncButton.disabled = !v.syncBound || v.syncLoading || busy || v.storageBlocked;
      if (exporting && exporting.owner !== v.who.id) exporting = null;
      if (exportIssue && exportIssue.owner !== v.who.id) exportIssue = null;
      refresh.disabled = !v.who.id || v.loading || v.historyLoading; exportButton.disabled = !v.who.id || busy || Boolean(exporting);
      wide.disabled = exportButton.disabled || v.storageBlocked;
      if (contributionButton) contributionButton.disabled = !v.who.id;
      if (detailed) clear.hidden = true;
      clear.disabled = !v.who.id || busy || (!v.records.length && !v.matches.length && !v.storageBlocked); restore.disabled = !v.who.id || busy || v.storageBlocked;
      roles.hidden = !mode;
      for(const {id,group,items} of roleGroups){group.hidden=id!==mode;[...group.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(items[i][0]===role)));}
      sideHelp.hidden=mode!==26;sideHelp.textContent='先手：1、4号位 · 后手：2、3号位';
      const matchesById = new Map(v.matches.map(m => [m.id, m]));
      const scoped = rows => filterRecords(rows.filter(r => retainedScope(r) && sideOf(r,matchesById.get(r.id))!=='unknown'), { mode, start, end }, v.names)
        .filter(r => !mode || role==='all' || sideOf(r,matchesById.get(r.id))===role);
      const frames = scoped(v.records), battles = scoped(v.matches);
      const extra = today && tab === 'history' ? filterRecords(controller.todayExtras(), { mode, start, end })
        .filter(r => !mode || role === 'all' || sideOf(r) === role) : [];
      battles.push(...extra);
      const overall = winSummary(battles);
      const stats = groupedStatistics(frames,battles,v.names,{ combineSides: !mode || role==='all' }).filter(r => Math.max(r.appear, r.played) >= min && (!search || r.name.includes(search)))
        .sort((a, b) => compareStats(a, b, sort, direction));
      const blocked = v.storageBlocked && !busy;
      summary.replaceChildren(el('strong', '', busy || blocked ? '—' : percent(overall.rate)),
        el('span', 'muted', blocked ? '暂时无法统计' : busy ? '核对本机数据中' : '当前筛选合计胜率'));
      totals.hidden = blocked;
      totals.textContent = blocked ? '' : busy ? '正在处理本机记录…' : `${frames.length} 局出框 · ${battles.length} 局战绩 · ${overall.wins}胜 ${overall.losses}负${overall.draws ? ` ${overall.draws}平` : ''}${overall.unknown ? ` · ${overall.unknown}局结果未知` : ''}`;
      state.textContent = blocked ? '未能读取本机战绩，原数据已保留' : v.openingStore ? '正在读取本机记录…' : busy ? '正在核对本机记录…' : v.saving ? '正在保存本机记录…' : v.canRetrySave ? '本机记录尚未全部保存' : `${v.records.length} 条出框 · ${v.matches.length} 条战绩已保存`;
      const singleDay = today && start && end && from.value.slice(0, 10) === to.value.slice(0, 10);
      if (today) {
        const history = tab === 'history';
        const [, month, day] = from.value.split('T')[0].split('-');
        heading.textContent = singleDay ? `${Number(month)}月${Number(day)}日战绩` : '战绩详情';
        filterLabel.textContent = history ? '时间筛选 · 北京时间' : '筛选与排序 · 北京时间';
        minRow.hidden = sorts.hidden = order.hidden = history;
        if (history && !busy && !blocked) {
          totals.textContent = `共 ${overall.played} 局 · ${overall.wins} 胜 ${overall.losses} 负 ${overall.draws} 平${overall.unknown ? ` ${overall.unknown} 未知` : ''}`;
          if (!v.saving && !v.canRetrySave) state.textContent = `本机累计保存 ${v.matches.length} 条战绩` +
            (extra.length ? `，另有 ${extra.length} 局来自官方战绩，仅在今日显示，不随备份导出。` : '');
        }
      }
      captureState.hidden = !v.captureNotice; captureSummary.textContent = v.captureNotice; captureText.textContent = v.captureDetail;
      retry.hidden = !v.canRetrySave;
      const title = exportIssue?.title || '记录异常 · 查看详情';
      const message = [exportIssue?.message, v.error !== v.clearFeedback?.message && v.error].filter(Boolean).join('\n\n');
      const anchor = exportIssue ? bar : filters;
      if (error.previousElementSibling !== anchor) anchor.after(error);
      error.hidden = !message;
      if (errTitle.textContent !== title) errTitle.textContent = title;
      if (errText.textContent !== message) errText.textContent = message;
      retry.disabled = !v.who.id || v.reviewing;
      list.replaceChildren();
      let show = stats;
      if (tab === 'history') {
        const history = new Map(frames.map(f => [f.id, { ...f, match: matchesById.get(f.id) }]));
        for (const b of battles) if (!history.has(b.id)) history.set(b.id, { ...b, selected: b.general, general: null, match: b });
        show = [...history.values()].filter(r => !search || [...(r.general || []), ...(r.selected || [])].some(id => (v.names[id] || `武将 #${id}`).includes(search))).sort((a, b) => b.time - a.time);
      }
      if (!busy) for (const row of show.slice(0, count)) {
        const node = el('article', 'row');
        if (tab === 'stats') {
          const name = el('span', 'name', row.name); name.title = row.name;
          const head = el('div', 'row-head'); head.append(name, el('span', 'number', `${row.frameCount ? (100 * row.appear / row.frameCount).toFixed(1) : '0.0'}% 出框率`)); node.append(head, el('div', 'muted stat-group', row.groupLabel));
          metrics(node, [[row.appear, '出框'], [row.selected, '选中'], [percent(row.selectionRate), '选取率'], [row.wins, '胜场'], [row.losses, '败场'], [percent(row.rate), '胜率']]);
          node.append(el('div', 'muted', `${row.played}局战绩${row.draws ? ` · ${row.draws}平` : ''}${row.unknown ? ` · ${row.unknown}局结果未知` : ''}${row.duration != null ? ` · 平均${Math.round(row.duration)}秒` : ''}${row.appear > row.known ? ` · ${row.appear - row.known}次选取未知` : ''}`));
        } else {
          const m = row.match, selected = row.selected;
          const when = today ? localDate(row.time).replace('T', ' ') : new Date(row.time).toLocaleString();
          const group = MODES[row.mode] + ' · ' + sideName(row.mode,sideOf(row,m));
          const head = el('div', 'row-head');
          if (today) {
            const date = el('span', 'muted', singleDay ? when.slice(-5) : when);
            date.title = when;
            head.style.cssText = 'flex-wrap:wrap;row-gap:0';
            head.append(date, el('span', '', group));
          } else head.textContent = when + ' · ' + group;
          node.append(head,
            el('div', '', row.source === 'today-history' ? '官方战绩 · 仅今日显示' : `出框：${row.general ? row.general.map(id => v.names[id] || `#${id}`).join('、') : '未采集候选'}`),
            el('div', '', `选中：${selected === null ? '未确认' : selected.map(id => v.names[id] || `#${id}`).join('、') || '未选取'}`),
            el('div', 'muted', `${resultName(m?.result)}${m?.duration != null ? ` · ${Math.round(m.duration)}秒` : ''}`));
        }
        list.append(node);
      }
      if (!show.length && !busy && !blocked) list.append(el('p', 'empty', v.who.id ? '没有符合筛选的记录' : '登录后开始记录'));
      more.hidden = busy || show.length <= count;
      companionView?.draw();
      drawClearFeedback(v, busy);
    }
    const off = controller.subscribe(draw); draw();
    return ctx.scope.add(() => { alive = false; companionView?.dispose(); off(); ui.dispose(); });
  };
  function openDetails(initial) {
    if (details) { details.root.focus(); return; }
    const doc = ctx.document, host = doc.createElement('div');
    host.dataset.sgsToolbox = 'appearance-details';
    const shadow = host.attachShadow({ mode: 'open' }), style = doc.createElement('style');
    const offStyles = ctx.ui.mountStyles(shadow);
    style.textContent = `
:host{position:fixed;top:12px;right:12px;bottom:12px;left:12px;z-index:2147483646;display:flex;justify-content:center;pointer-events:none}
main{box-sizing:border-box;position:relative;width:100%;max-width:1100px;min-width:0;padding:20px;overflow:auto;background:var(--sgs-bg);color:var(--sgs-text);border:1px solid var(--sgs-border);border-radius:12px;box-shadow:0 12px 40px #0006;pointer-events:auto;scrollbar-width:thin}
.sgs-info h1{font-size:20px;margin:0 36px 16px 0}.sgs-info .list{max-height:none;overflow:visible;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.sgs-info .row{padding:12px;background:var(--sgs-surface);border-radius:8px}.sgs-info .filters,.sgs-info .sgs-segments,.sgs-info>input.sgs-input{max-width:700px}.sgs-info>.bar{display:flex!important;flex-wrap:wrap;max-width:700px}.sgs-info>.bar>button{flex:0 1 160px}
.close{position:absolute;top:12px;right:12px;width:32px;height:32px;padding:7px;border:0;border-radius:6px;background:var(--sgs-surface);color:var(--sgs-text);cursor:pointer}.close:hover{background:var(--sgs-raised)}.close:focus-visible{outline:2px solid var(--sgs-accent)}
.sgs-info>.bar[data-today]>button{flex:1 0 auto}
@media(max-width:500px){main{padding:12px}.sgs-info .list{grid-template-columns:1fr}}
`;
    const main = doc.createElement('main'); main.tabIndex = -1;
    main.setAttribute('role', 'dialog'); main.setAttribute('aria-label', '出框与胜率统计详情');
    const close = doc.createElement('button'); close.className = 'close'; close.type = 'button';
    close.title = '关闭统计详情'; close.setAttribute('aria-label', close.title); close.append(ctx.ui.icon('close'));
    main.append(close); shadow.append(style, main); doc.body.append(host);
    const theme = current => { for (const [key, value] of Object.entries(current?.tokens || {})) host.style.setProperty('--sgs-' + key, value); };
    theme(ctx.themes?.current); const offTheme = ctx.themes?.subscribe(theme) || (() => {});
    const dispose = render(main, { detailed: true, initial });
    const previous = shadow.activeElement || doc.activeElement;
    let offClose = () => {}, offKey = () => {};
    const release = ctx.scope.add(() => {
      offClose(); offKey(); dispose(); offTheme(); offStyles(); host.remove(); details = null;
      if (previous?.isConnected) previous.focus?.();
    });
    offClose = ctx.scope.listen(close, 'click', release);
    offKey = ctx.scope.listen(ctx.window, 'keydown', event => { if (event.key === 'Escape') { event.preventDefault(); release(); } });
    details = { root: main, release }; main.focus();
  }
  const changed = ctx.ui.registerBattleOverview?.({
    read: controller.readBattleOverview,
    ...(ctx.core?.distribution === 'dev' && { localArchive: controller.localArchive }),
    details(owner) {
      if (!owner || ctx.scope.signal.aborted || ctx.native.account().id !== owner) return false;
      const { status, from, to } = controller.readBattleOverview();
      if (status === 'loading' || status === 'unknown') return false;
      openDetails({ tab: 'history', mode: 0, start: from, end: to, today: true });
      return true;
    }
  });
  if (typeof changed === 'function') ctx.scope.add(controller.subscribe(changed));
  ctx.ui.registerPanel({ id: 'main', category: 'info', render: container => render(container) });
}
