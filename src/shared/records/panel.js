import { ResourceScope } from '../../core/resources.js';
import { requestNative } from '../request-native.js';
import { openDesk, node, number } from './desk.js';
import { balanceWorkbook } from './excel.js';
import { recordStyles } from './styles.js';

const panels = new WeakMap();
// The host page can set an arbitrary root font size. Resolve lengths relative
// to the toolbox instead, leaving line heights and control sizes consistent.
const panelStyles = `
:host {
  all:initial; position:fixed; inset:0; z-index:2147483646; display:block;
  --bg:var(--sgs-bg); --surface:var(--sgs-surface); --raised:var(--sgs-raised);
  --text:var(--sgs-text); --muted:var(--sgs-muted); --line:var(--sgs-border);
  --gold:var(--sgs-accent); --red:var(--sgs-danger); --green:#7cdab4;
  --faint:var(--surface); --faint:color-mix(in srgb,var(--line) 42%,var(--surface));
  --selected:var(--raised); --selected-line:var(--line); --canvas-highlight:var(--bg);
  color-scheme:var(--sgs-scheme); font:calc(15px + var(--sgs-font-offset, 0px))/1.5 var(--sgs-font);
  color:var(--text); background:var(--bg); font-variant-numeric:tabular-nums; text-align:left;
  overflow:auto; overscroll-behavior:contain; user-select:text; pointer-events:auto;
}
:host([data-light]) { --green:#146349; }
/* In quirks mode Chromium 85 resets table text to the page's default black. */
table { color:var(--text); }
:host(:not([data-light])) input::-webkit-calendar-picker-indicator { filter:brightness(0) invert(.85); }
main { min-height:100%; padding:0 clamp(12px,1.6vw,40px) 12px; }
main:focus { outline:0; }
.page-header { padding:10px 0; gap:8px 14px; }
.page-header h1 { font-size:1.22rem; white-space:nowrap; }
.page-header #view-tools { margin-left:auto; }
.page-header #view-tools:not([hidden]) + .actions { margin-left:0; }
#owner { min-width:0; white-space:nowrap; text-overflow:ellipsis; overflow:hidden; }
#close { min-width:34px; padding:6px; }
#close svg { width:17px; height:17px; }
#warning { color:var(--gold); margin-top:6px; font-size:.85rem; white-space:pre-wrap; overflow-wrap:anywhere; }
#wallet { display:flex; gap:8px 0; flex-wrap:wrap; padding:10px 0 4px; align-items:center; }
#wallet span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:.86rem; color:var(--muted);
  padding:0 15px; border-left:1px solid var(--line); }
#wallet span:first-child { padding-left:0; border-left:none; }
#wallet b { color:var(--gold); font-size:1.02rem; margin-left:7px; }
#wallet button { min-height:28px; font-size:.81rem; margin-left:auto; }
.history-header { display:none; }
.history { margin-top:3px; }
.filters { margin-top:8px; }
button.primary { background:var(--sgs-accent); border-color:var(--sgs-accent); color:var(--sgs-bg); }
button,select { user-select:none; }
@media(min-width:1280px) and (min-height:650px) {
  main { display:flex; flex-direction:column; height:100%; }
  .page-header, .filters, .result-header, #wallet { flex:none; }
  .history:not(.dense) { flex:none; }
}
@media(max-width:900px) {
  .page-header #view-tools { order:4; width:100%; margin-left:0; }
  .page-header #view-tools + .actions, .page-header #view-tools:not([hidden]) + .actions { margin-left:auto; width:auto; }
}
@media(max-width:540px) {
  header #owner { order:3; width:100%; }
  #summary { text-wrap:balance; }
  #wallet span { padding:0 8px; }
}
@media(max-width:340px) {
  #reload span { display:none; }
  #reload { min-width:34px; padding:6px; }
}
`;

function mountTheme(ctx, scope, host, root) {
  const style = ctx.document.createElement('style');
  style.textContent = (recordStyles + panelStyles).replace(/(\d*\.?\d+)rem\b/g,
    (_, n) => 'calc(' + n + ' * (15px + var(--sgs-font-offset, 0px)))');
  root.append(style);
  const update = theme => {
    for (const [key, value] of Object.entries(theme.tokens)) host.style.setProperty('--sgs-' + key, value);
    host.toggleAttribute('data-light', theme.tokens.scheme === 'light');
  };
  update(ctx.themes.current);
  scope.add(ctx.themes.subscribe(update));
  const shell = ctx.document.querySelector('[data-sgs-toolbox="core"]');
  if (shell) {
    const font = () => host.style.setProperty('--sgs-font-offset', shell.style.getPropertyValue('--sgs-font-offset'));
    font();
    const observer = new ctx.window.MutationObserver(font);
    observer.observe(shell, { attributes: true, attributeFilter: ['style'] });
    scope.add(() => observer.disconnect());
  }
}

// Each plugin provides its own snapshot. No cross-plugin access, server or file
// permission is needed to view it. File access is requested only on export.
export function openRecordPanel(ctx, controller, { stream, read }) {
  const account = ctx.native.account(), owner = account.id;
  if (!owner || ctx.scope.signal.aborted) return;
  const prior = panels.get(controller);
  if (prior?.owner === owner) return prior.main.focus();
  prior?.close();
  const scope = new ResourceScope(), doc = ctx.document;
  const previous = doc.activeElement?.shadowRoot?.activeElement || doc.activeElement;
  const host = doc.createElement('div');
  host.dataset.sgsToolbox = 'records-panel';
  const surface = host.attachShadow({ mode: 'open' });
  scope.add(ctx.ui.mountStyles(surface));
  mountTheme(ctx, scope, host, surface);
  const title = stream === 'events' ? '大屏账本' : '大屏战绩';
  const label = () => [account.nickname, owner].filter(Boolean).join(' · ');
  const main = doc.createElement('main');
  main.tabIndex = -1;
  main.setAttribute('role', 'dialog');
  main.setAttribute('aria-label', title);
  main.innerHTML = `<header class="page-header">
    <h1></h1><p class="muted" id="owner"></p>
    <div class="actions" id="view-tools" hidden></div>
    <div class="actions">
      <button id="reload" aria-label="刷新记录" title="重新读取当前账号的本机记录"><span>刷新记录</span></button>
      <button id="close" aria-label="关闭${title}" title="关闭${title} (Esc)"></button>
    </div></header>
    <p id="error" role="alert" hidden></p>
    <p id="warning" role="status"></p>
    <div id="wallet" hidden></div>
    <section class="history" id="desk" hidden></section>`;
  surface.append(main);
  const get = id => surface.getElementById(id);
  main.querySelector('h1').textContent = title;
  get('owner').textContent = label();
  get('owner').title = label();
  get('close').append(ctx.ui.icon('close'));
  get('reload').prepend(ctx.ui.icon('refresh'));
  doc.body.append(host);
  let desk, revision = 0;
  const records = { owner, [stream]: [] };
  const close = ctx.scope.add(() => {
    const focused = doc.activeElement === host;
    scope.dispose();
    desk?.dispose();
    host.remove();
    panels.delete(controller);
    if (focused && previous?.isConnected) previous.focus?.();
  });
  panels.set(controller, { owner, main, close });
  function current() {
    if (scope.closed || ctx.scope.signal.aborted) return false;
    if (ctx.native.account().id === owner && host.isConnected) return true;
    close();
    return false;
  }
  scope.add(controller.subscribe(current));
  scope.listen(get('close'), 'click', close);
  scope.listen(main, 'keydown', event => {
    event.stopPropagation();
    if (event.key !== 'Escape') return;
    event.preventDefault();
    const detail = get('detail');
    if (detail?.open) detail.close();
    else close();
  });
  scope.listen(main, 'keyup', event => event.stopPropagation());
  const authorize = () => current() && requestNative(ctx, 'files',
    '将当前账号筛选出的' + (stream === 'matches' ? '战绩与出框' : '账本记录') + '导出为本机 Excel 文件。', current);
  function saveFile(blob, name) {
    if (!current() || ctx.permissions?.has?.('files') === false) return false;
    const url = ctx.window.URL.createObjectURL(blob);
    const release = ctx.scope.add(() => ctx.window.URL.revokeObjectURL(url));
    ctx.scope.timeout(release, 15000);
    const link = doc.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    return true;
  }
  function problem(error) {
    get('error').textContent = error.message || String(error);
    get('error').hidden = false;
  }
  function drawBalances(balances, token) {
    const wallet = get('wallet');
    if (!balances?.length) return;
    for (const row of balances) {
      const duplicate = balances.some(other => other.name === row.name && other.id !== row.id);
      const item = node('span', duplicate ? row.name + ' #' + row.id : row.name);
      item.title = row.name + ' · ID ' + row.id + (row.at ? ' · ' + new Date(row.at).toLocaleString() : '');
      item.append(node('b', number.format(row.count)));
      wallet.append(item);
    }
    const save = node('button', '余额 Excel');
    save.title = '单独导出当前显示的余额';
    save.onclick = async () => {
      save.disabled = true;
      const live = () => current() && token === revision;
      try {
        if (!await requestNative(ctx, 'files', '将当前账号已知的物品余额导出为本机 Excel 文件。', live) || !live()) return;
        const blob = await balanceWorkbook(balances, label());
        if (live()) saveFile(blob, '重要物品余额-' + owner + '.xlsx');
      } catch (error) { if (live()) problem(error); }
      finally { if (live()) save.disabled = false; }
    };
    wallet.append(save);
    wallet.hidden = false;
  }
  async function refresh() {
    if (!current()) return;
    const token = ++revision;
    const live = () => token === revision && current();
    get('error').hidden = get('desk').hidden = get('wallet').hidden = get('view-tools').hidden = true;
    get('wallet').replaceChildren();
    get('reload').disabled = true;
    get('warning').hidden = false;
    get('warning').textContent = '正在读取本机记录…';
    records[stream] = [];
    desk?.reload({ resetPage: true });
    try {
      const snapshot = await read(owner, live);
      if (!live()) return;
      if (!snapshot) throw new Error('暂时无法读取当前账号的记录，请稍后刷新。');
      records[stream] = snapshot.rows;
      records.warning = snapshot.warning || '';
      get('warning').textContent = records.warning;
      get('warning').hidden = !records.warning;
      drawBalances(snapshot.balances, token);
      get('desk').hidden = false;
      if (desk) desk.reload({ resetPage: true });
      else {
        desk = openDesk({ surface, records, label, start: stream, authorize, saveFile });
        // Each plugin owns one stream. Keep one toolbar and leave room for rows.
        get('view-tools').append(...get('desk').querySelector('.history-header .actions').children);
      }
      get('view-tools').hidden = false;
    } catch (error) {
      if (live()) { get('warning').hidden = true; problem(error); }
    } finally { if (live()) get('reload').disabled = false; }
  }
  scope.listen(get('reload'), 'click', refresh);
  main.focus();
  void refresh();
}
