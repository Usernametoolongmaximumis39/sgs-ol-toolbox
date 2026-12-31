import { canSend, connect, MANAGE_URL, requestId, supportsBridge } from './bridge.js';
import { collectProof, parsePlan } from './proof.js';
import { readActivityStats } from './stats.js';

export const manifest = {
  id: 'taoyuan', name: '桃园联动', version: '0.1.8',
  apiVersion: 1, contractVersion: 1, minCoreVersion: '0.7.125',
  description: '查看日常进度、运行或暂停任务，协助活动回帖和粮饷兑换。微端内置桃园助手，浏览器需另装。',
  releaseNotes: 'Windows 微端可从「核心 → 管理桃园」登录并授权，需更新底层后重启。浏览器请另装或更新桃园助手。活动支持带话题发帖，确认公开发帖才上传所选原图。确认兑换计划可能立即消耗粮饷。',
  icon: { paths: [
    'M12 8C8 4 2 7 2 12c0 5 5 9 10 9s10-4 10-9c0-4-3-6-6-6',
    'M12 8C12 4 15 2 20 2c-1 4-4 6-8 6Zm0 0C11 5 9 3 7 2M12 8c3 3 3 8 1 10',
  ] },
  priority: 23500, categories: ['automation'],
};

const styles = `
.sgs-info[data-taoyuan]{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;font-size:calc(12px + var(--sgs-font-offset,0px));line-height:1.55;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
[data-taoyuan] .ty-head,[data-taoyuan] .ty-row,[data-taoyuan] .ty-actions{display:flex;align-items:center;gap:6px}
[data-taoyuan] .ty-head strong{font-size:1.05em;color:var(--sgs-accent);white-space:nowrap}
[data-taoyuan] .ty-head [data-state=expired]{color:var(--sgs-danger)}
[data-taoyuan] .ty-head span{margin-left:auto;color:var(--sgs-muted);font-size:.92em}
[data-taoyuan] .ty-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:var(--sgs-surface);border-radius:var(--sgs-radius,8px);padding:8px 0;text-align:center}
[data-taoyuan] .ty-stats div+div{border-left:1px solid var(--sgs-border)}
[data-taoyuan] .ty-stats div{color:var(--sgs-muted);font-size:.94em}
[data-taoyuan] .ty-stats b{display:block;font-weight:600;font-size:1.15em;color:var(--sgs-text)}
[data-taoyuan] .ty-stats b[data-done=true]{color:var(--sgs-accent)}
[data-taoyuan] .ty-records{display:grid;gap:3px;font-size:.94em}
[data-taoyuan] .ty-row{align-items:baseline;justify-content:space-between}
[data-taoyuan] .ty-row span:first-child{color:var(--sgs-muted);flex:none}
[data-taoyuan] .ty-row span+span{min-width:0;text-align:right}
[data-taoyuan] .ty-note{color:var(--sgs-muted);font-size:.94em}
[data-taoyuan] .ty-message{user-select:text}
[data-taoyuan] .ty-message:empty,[data-taoyuan] .ty-note:empty,[data-taoyuan] .error:empty{display:none}
.sgs-info[data-taoyuan] button{white-space:nowrap;font:inherit;min-height:32px;gap:4px;padding:4px 7px}
.sgs-info[data-taoyuan] button svg{margin:0;flex:none}
.sgs-info[data-taoyuan] [data-action=status]{width:30px;min-width:30px;padding:0;background:transparent;border-color:transparent;box-shadow:none;color:var(--sgs-muted)}
.sgs-info[data-taoyuan] [data-action=run]{flex:1}
.sgs-info[data-taoyuan] .ty-tools{flex-wrap:wrap}
.sgs-info[data-taoyuan] .ty-tools button{flex:1 0 auto;min-width:80px;padding-inline:3px}
.sgs-info[data-taoyuan] .primary:not(:disabled){background:color-mix(in srgb,var(--sgs-accent) 11%,var(--sgs-surface));border-color:color-mix(in srgb,var(--sgs-accent) 48%,transparent)}
.sgs-info[data-taoyuan] [data-action=manage]:not(.primary){background:transparent;box-shadow:none;border-color:transparent;color:var(--sgs-muted)}
.sgs-info[data-taoyuan] button:hover:not(:disabled){color:var(--sgs-accent);border-color:var(--sgs-accent)}
`;
const labels = {
  querying: '连接中', disconnected: '未连接', unbound: '待授权',
  expired: '授权失效', paused: '已暂停', running: '运行中', ready: '已授权',
};
const notes = {
  disconnected: '未检测到桃园助手。请在同一浏览器的脚本管理器中安装并启用「三国桃园 · 工具箱助手」（taoyuan.user.js），允许在游戏和咸话网站运行，再刷新两个页面。已安装可点右上角刷新按钮重试。',
  unbound: '请先打开桃园，登录咸话并授权本机自动化。',
  expired: '请在桃园重新登录并核对授权账号。',
  paused: '请到桃园管理页恢复自动化。',
};
const permissions = {
  manage: [['navigation'], '打开咸话桃园管理页，登录并管理本机授权。'],
  activities: [['actions', 'network'], '请已授权的桃园助手在游戏页打开活动列表。确认公开回复后，助手才会上传图片并发送。'],
  shop: [['actions', 'network'], '打开桃园助手的粮饷商品列表。确认自动兑换后，有货时可能立即扣除粮饷，后续按计划执行。'],
  run: [['actions', 'network'], '请本机已授权的桃园脚本联网执行签到、浏览和临时点赞。'],
  pause: [['actions'], '暂停本机桃园脚本的自动任务。'],
  copy: [['account', 'game', 'clipboard'], '将当前游戏 ID 和原版游戏截图复制到剪贴板。截图可能含聊天和账号信息，请核对后再粘贴。'],
  proof: [['account','game','actions','network','clipboard'], '打开活动界面并逐张复制本人原版截图和 ID 到回帖草稿。按钮注明公会喊话时会向公会发送所示口令，不会匹配、上传或回帖。'],
  capture: [['account', 'game', 'clipboard'], '将原版截图和游戏 ID 写入剪贴板，并在回帖时预填本人资料和成绩。截图可能含聊天和账号信息。'],
};
const clock = timestamp => {
  if (!timestamp) return '—';
  const stamp = new Date(timestamp + 28800000).toISOString();
  return stamp.slice(5, 10) + ' ' + stamp.slice(11, 16);
};

function render(ctx, container) {
  const { root, el, button, dispose } = ctx.ui.panel(container);
  root.dataset.taoyuan = '';
  const supported = supportsBridge(ctx);
  const micro = ctx.core?.platform === 'microclient';
  let current, command, authorizing = false, closed = false;
  const alive = () => !closed && !ctx.scope.signal.aborted;
  const head = el('div', 'ty-head'), state = el('strong'), day = el('span');
  state.setAttribute('role', 'status');
  const stats = el('div', 'ty-stats'), records = el('div', 'ty-records');
  const message = el('div', 'ty-message'), note = el('div', 'ty-note'), error = el('div', 'error');
  note.setAttribute('role', 'status');
  error.setAttribute('role', 'alert');
  function field(parent, label) {
    const row = el('div', parent === records ? 'ty-row' : '');
    const value = el(parent === records ? 'span' : 'b');
    row.append(el('span', '', label), value);
    parent.append(row);
    return value;
  }
  const sign = field(stats, '签到'), browse = field(stats, '浏览'), like = field(stats, '点赞');
  const last = field(records, '上次运行'), next = field(records, '下次检查'), reward = field(records, '任务奖励');
  const balance = field(records, '粮饷余额');
  const make = (id, text, icon, title) => {
    const node = button(text, icon, event => {
      if (event.type !== 'click' || event.isTrusted !== true || node.disabled || !alive()) return;
      if (id === 'capture' && (editor.hidden || !node.dataset.draft)) return;
      if (id === 'proof' && (authorizing || editor.hidden || !node.dataset.job || !node.getClientRects().length)) return;
      if (id === 'status') bridge.request(id);
      else act(id, event);
    });
    node.dataset.action = id;
    node.title = title;
    if (!text) node.setAttribute('aria-label', title);
    return node;
  };
  const refresh = make('status', '', 'refresh', '刷新状态');
  const run = make('run', '运行日常', 'play', '按助手设置执行签到、浏览和临时点赞');
  const pause = make('pause', '暂停', 'pause', '暂停本机桃园自动化，恢复请到桃园管理页');
  const activities = make('activities', '活动回帖', 'gift', '在当前游戏页查看桃园活动要求、准备和确认回复');
  const shop = make('shop', '粮饷兑换', 'package', '查看商品和价格，选择补货后自动兑换的商品');
  const shopHost = el('div');
  shopHost.dataset.taoyuanShop = '';
  shopHost.hidden = true;
  const copy = make('copy', '复制截图和 ID', 'camera', '复制原版画面和当前游戏 ID。截图可能含聊天和账号信息，请核对后再粘贴。');
  // The companion owns the editor in a closed shadow root. Its slot projects
  // this plugin's actual button, keeping the original click and permission gate.
  const editor = el('div');
  editor.dataset.taoyuanEditor = '';
  editor.hidden = true;
  const capture = make('capture', '截图并填入', 'camera', permissions.capture[1]);
  capture.slot = 'capture';
  capture.dataset.stats = '1';
  const proof = make('proof', '打开界面并自动截图', 'camera', permissions.proof[1]);
  proof.slot = 'proof';
  proof.dataset.guild = '1';
  const guildAttempts = new Map();
  editor.append(capture, proof);
  // Only the active draft can read. The event carries no clipboard or submission authority.
  function readStats(event) {
    if (!alive() || event.target !== capture || capture.disabled || editor.hidden || !capture.isConnected ||
        !capture.getClientRects().length || !canSend(current, 'activities') ||
        !ctx.permissions.has('account') || !ctx.permissions.has('game') ||
        typeof event.detail !== 'string' || event.detail.length > 128) return;
    let request;
    try { request = JSON.parse(event.detail); } catch { return; }
    const { draft, kind } = request || {};
    if (!draft || draft !== capture.dataset.draft || !['name','level','wins','beans','rank'].includes(kind)) return;
    const data = readActivityStats(ctx, kind);
    capture.dispatchEvent(new ctx.window.CustomEvent('taoyuan-stats', {
      detail: JSON.stringify({ draft, kind, ...data }),
    }));
  }
  capture.addEventListener('taoyuan-read', readStats);
  const manage = make('manage', '管理桃园', 'expand', (micro ? '在微端内' : '在新标签页') + '管理授权、任务和自动领取设置');
  const actions = el('div', 'ty-actions'), tools = el('div', 'ty-actions ty-tools');
  head.append(state, day, refresh);
  actions.append(run, pause);
  tools.append(activities, shop);
  root.append(el('style', '', styles), head, stats, records, message, note, error, actions, tools, copy, manage, editor, shopHost);

  function controls() {
    const busy = !!command || authorizing;
    refresh.disabled = !supported || busy;
    run.disabled = busy || !canSend(current, 'run');
    pause.disabled = busy || !canSend(current, 'pause');
    const available = canSend(current, 'activities'), shopAvailable = canSend(current, 'shop');
    activities.disabled = busy || !available;
    shop.disabled = busy || !shopAvailable;
    copy.disabled = authorizing || typeof ctx.ui.copyTaoyuanScreenshot !== 'function';
    capture.disabled = copy.disabled || !available;
    proof.disabled = capture.disabled;
    manage.disabled = authorizing || (micro && !supported);
    activities.classList.toggle('primary', available);
    shop.classList.toggle('primary', shopAvailable);
    run.classList.toggle('primary', current.state === 'ready' && !available && !shopAvailable);
    manage.classList.toggle('primary', !canSend(current, 'pause'));
  }
  async function collect(event) {
    const job = proof.dataset.job, draft = capture.dataset.draft;
    const plan = parsePlan(proof.dataset.plan);
    const guildLabel = plan?.guild ? '公会喊话「' + plan.shout + '」并截图' : '';
    const labeled = () => proof.textContent.trim() === guildLabel && proof.getAttribute('aria-label') === guildLabel;
    delete proof.dataset.plan;
    const [keys, reason] = permissions.proof, api = ctx.permissions;
    const currentJob = () => alive() && job && proof.dataset.job === job && draft && draft === capture.dataset.draft &&
      !editor.hidden && proof.isConnected && proof.getClientRects().length && canSend(current, 'activities');
    if (!currentJob()) {
      if (job) proof.dispatchEvent(new ctx.window.CustomEvent('taoyuan-complete', {
        detail:JSON.stringify({ job, text:'请重新打开当前活动后再试。' }),
      }));
      return;
    }
    authorizing = true;
    controls();
    const emit = (type, data) => proof.dispatchEvent(new ctx.window.CustomEvent('taoyuan-' + type,
      { detail: JSON.stringify({ job, ...data }) }));
    const guard = () => {
      if (guildLabel && !labeled()) throw Error("公会口令已变化，请重新查看活动。");
      if (!currentJob() || ctx.permissions !== api || keys.some(key => !api.has(key))) throw Error('任务已停止，请检查游戏状态和权限。');
    };
    const progress = text => emit('progress', { text });
    let text;
    try {
      if (!plan) throw Error('无法核实活动要求，请手动截图。');
      if (keys.some(key => !api.has(key))) await api.requestAll(keys, reason);
      guard();
      text = await collectProof(ctx, plan, { guard, progress, guildAttempts, frame: async (term, account) => {
        guard();
        progress('正在截图' + (term ? ' · ' + term : '') + '…');
        if (!await ctx.ui.copyTaoyuanScreenshot(event)) throw Error('未完成截图，请检查剪贴板权限。');
        guard();
        // 图片只经过现有的剪贴板通道。读完并校验前不能覆盖下一张。
        const ticket = requestId(ctx.window);
        delete proof.dataset.receipt;
        emit('frame', { ticket, term, id:String(account.id), name:account.nickname });
        const end = Date.now() + 10000;
        while (!proof.dataset.receipt && Date.now() < end) {
          await new Promise(resolve => ctx.window.setTimeout(resolve, 60));
          guard();
        }
        if (proof.dataset.receipt !== ticket) throw Error('未能核实截图，请手动粘贴。');
      } });
    } catch (e) {
      text = /^[\u3400-\u9fff]/.test(e?.message) ? e.message : '未能核实当前界面，请手动打开后截图。';
    } finally {
      authorizing = false;
      if (alive()) {
        controls();
        if (proof.dataset.job === job) emit('complete', { text });
      }
    }
  }
  async function act(id, event) {
    if (id === 'proof') return collect(event);
    const [keys, reason] = permissions[id], api = ctx.permissions;
    const before = current;
    const screenshot = id === 'copy' || id === 'capture';
    const draft = id === 'capture' ? capture.dataset.draft : null;
    const sameDraft = () => !editor.hidden && draft === capture.dataset.draft &&
      canSend(current, 'activities');
    let copied = false;
    authorizing = true;
    controls();
    error.textContent = '';
    try {
      if (keys.some(key => !api.has(key))) await api.requestAll(keys, reason);
      if (!alive()) return;
      if (api !== ctx.permissions || keys.some(key => !api.has(key))) {
        error.textContent = '未获操作权限，可在插件权限管理中调整。';
      } else if (screenshot) {
        // A permission prompt can outlive the selected article.
        if (id === 'capture' && !sameDraft()) return;
        copied = await ctx.ui.copyTaoyuanScreenshot(event);
        if (!copied && alive()) error.textContent = '未能复制，请检查游戏画面和剪贴板权限。';
      } else if (id === 'manage') {
        if (!micro) ctx.window.open(MANAGE_URL, '_blank', 'noopener,noreferrer');
        else if (!await bridge.openInClient() && alive()) {
          error.textContent = '未能打开桃园，请在「核心」更新微端底层并重启。';
        }
      } else if (before !== current || !bridge.request(id)) {
        error.textContent = '状态已更新，请核对后重试。';
      }
    } catch {
      if (alive()) error.textContent = screenshot ? '未能复制，请检查游戏画面和剪贴板权限。' : '操作未完成，请到桃园检查授权和进度。';
    } finally {
      authorizing = false;
      if (alive()) {
        controls();
        if (id === 'capture') capture.dispatchEvent(new ctx.window.Event(copied && sameDraft() ? 'taoyuan-copied' : 'taoyuan-copy-failed'));
      }
    }
  }
  function paint(status, pending, failure) {
    current = status;
    command = pending;
    controls();
    const mode = status.state;
    state.dataset.state = mode;
    state.textContent = labels[mode];
    day.textContent = status.day || '';
    stats.hidden = records.hidden = !['ready', 'running', 'paused'].includes(mode);
    sign.textContent = status.signed == null ? '未知' : status.signed ? '已签' : '未签';
    sign.dataset.done = String(status.signed === true);
    for (const [node, value] of [[browse, status.browse], [like, status.like]]) {
      node.textContent = value ? value.current + '/' + value.target : '未知';
      node.dataset.done = String(!!value && value.target > 0 && value.current >= value.target);
    }
    last.textContent = clock(status.lastAt);
    next.parentElement.hidden = mode === 'paused';
    next.textContent = clock(status.nextAt);
    reward.textContent = status.reward || '未知';
    balance.parentElement.hidden = !status.balance;
    balance.textContent = status.balance || '';
    message.textContent = pending === 'shop' ? '正在打开粮饷兑换…' : pending === 'activities' ? '正在打开活动…'
      : pending === 'run' ? '正在请求执行日常…' : pending === 'pause' ? '正在请求暂停…'
      : status.message === labels[mode] ? '' : status.message || '';
    note.textContent = !supported ? '请打开官服经典版游戏页使用。'
      : micro && mode === 'disconnected' ? '未连接到内置桃园助手，请在「核心」更新微端底层并重启。'
      : micro && mode === 'unbound' ? '点「管理桃园」，在微端内登录咸话，核对账号并授权。'
      : canSend(status, 'pause') && !status.activitiesUI ? '活动回帖需要桃园助手 1.2.0 或更高版本。请更新至 1.3.0 或更高版本并刷新游戏页，即可同时使用粮饷兑换。'
      : canSend(status, 'pause') && !status.shopUI ? '粮饷兑换需要桃园助手 1.3.0 或更高版本，请更新助手并刷新游戏页。'
      : notes[mode] || '';
    error.textContent = failure;
  }
  const bridge = connect(ctx, paint);
  return ctx.scope.add(() => {
    closed = true;
    capture.removeEventListener('taoyuan-read', readStats);
    editor.dispatchEvent(new ctx.window.Event('taoyuan-dispose'));
    shopHost.dispatchEvent(new ctx.window.Event('taoyuan-dispose'));
    bridge.dispose();
    dispose();
  });
}

export function activate(ctx) {
  ctx.ui.registerPanel({ id: 'main', category: 'automation', render: container => render(ctx, container) });
}

export default { manifest, activate };
