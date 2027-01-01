import { installStartFeedback } from './start-feedback.js';
import { CORE_VERSION } from '../src/core/version.js';
import { BETA, UPDATE_MIRROR } from '../src/core/distribution.js';
import { PublicMarketClient } from '../src/core/market-connection.js';
import { userErrorMessage } from '../src/core/market-display.js';
import { createFeedbackInbox } from '../src/core/feedback.js';
import { ResourceScope } from '../src/core/resources.js';
import { findPluginUpdates } from '../src/market/updates.js';
import { CONTROL_STYLES } from '../src/ui/controls.js';
import { createFeedbackReplies, FEEDBACK_STYLES } from '../src/ui/feedback.js';
import { createBetaForm, BETA_FEEDBACK_CSS } from '../src/ui/beta-feedback.js';
import { createIcon } from '../src/ui/icons.js';
import { createPluginMarket, MARKET_STYLES } from '../src/ui/plugin-market.js';
import { createPluginPermissionRequester, nativePermissionStatus, PERMISSION_STYLES } from '../src/ui/plugin-permissions.js';

const styles = `
:host{--sgs-bg:#231e16;--sgs-surface:#2d261b;--sgs-raised:#3a3020;--sgs-text:#f3e5c6;--sgs-muted:#c4b391;--sgs-accent:#edc577;--sgs-border:#675535;--sgs-danger:#ff9b8a;--sgs-font:"Microsoft YaHei",sans-serif;display:flex;gap:4px;color:var(--sgs-text);font:12px/1.55 var(--sgs-font);color-scheme:dark}
*{box-sizing:border-box}[hidden]{display:none!important}
button,input{font:inherit;color:inherit}button{border:1px solid var(--sgs-border);border-radius:6px;background:linear-gradient(var(--sgs-raised),var(--sgs-surface));cursor:pointer;padding:4px 8px;white-space:nowrap;min-height:28px}
button:hover:not(:disabled),button[aria-expanded=true]{border-color:var(--sgs-accent);color:var(--sgs-accent)}button:disabled{cursor:default;opacity:.52}button:focus,input:focus,summary:focus{outline:2px solid var(--sgs-accent);outline-offset:2px}
.market-install-actions .market-official-action:not(:disabled){color:var(--sgs-accent);border-color:#8b7145}
.market-install-actions button:disabled{opacity:1;color:var(--sgs-muted);background:var(--sgs-surface);cursor:not-allowed}
.trigger{display:flex;align-items:center;gap:4px;padding:0 6px;position:relative;min-height:24px;height:24px}.trigger .ui-icon{width:14px;height:14px}.trigger[data-badge]::after{content:'';width:5px;height:5px;background:var(--sgs-accent);border-radius:50%;position:absolute;right:2px;top:2px}.trigger[data-badge=error]::after{background:var(--sgs-danger)}
:host-context(html[data-sgs-footer-collapse~=labels]) .trigger span{display:none}
:host-context(html[data-sgs-footer-collapse~=labels]) .trigger{justify-content:center;width:26px;padding:0}
.shade{position:fixed;top:30px;right:0;bottom:48px;left:0;z-index:9800}.panel{position:fixed;right:8px;bottom:49px;width:min(380px,calc(100vw - 16px));max-height:calc(100vh - 86px);z-index:9801;display:flex;flex-direction:column;border:1px solid var(--sgs-border);border-radius:10px;background:var(--sgs-bg);box-shadow:0 14px 40px #0009;overflow:hidden}
.panel header{display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-bottom:1px solid var(--sgs-border);font-size:14px}.panel header button{min-height:24px;min-width:24px;padding:0;background:none;border-color:transparent;font-size:18px;line-height:1}
.panel header,.message{flex:none}.content{padding:12px;overflow:auto;min-height:0}.content::-webkit-scrollbar{width:6px}.content::-webkit-scrollbar-thumb{border-radius:4px;background:var(--sgs-border)}
.content .trusted-permissions details{margin-top:5px}
.notice,.muted{font-size:11px;color:var(--sgs-muted);overflow-wrap:anywhere}.notice{padding:5px 0}.error{color:var(--sgs-danger)}.message{padding:6px 12px;background:var(--sgs-raised);overflow-wrap:anywhere;white-space:pre-wrap}
.card{padding:10px;margin:0 0 8px;border:1px solid var(--sgs-border);border-radius:8px;background:var(--sgs-surface)}
h3{font-size:13px;margin:13px 0 6px}p{margin:5px 0 8px}.actions{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.row{display:flex;gap:9px;justify-content:space-between;align-items:center;margin:10px 0}
.plugin-search{border:1px solid var(--sgs-border);border-radius:6px}.plugin-update{background:#3b2e1b}.plugin-error{background:#392520}.plugin-update button{color:#231e16}.ui-icon{width:16px;height:16px;flex:none;vertical-align:middle}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.sgs-help-tip [role=tooltip]{z-index:10}
${CONTROL_STYLES}${MARKET_STYLES}${PERMISSION_STYLES}${FEEDBACK_STYLES}${BETA ? BETA_FEEDBACK_CSS : ''}
`;

function mountTools(slot, win, doc, request) {
  if (slot.querySelector('#sgs-toolbox-desktop-tools')) return;
  const host = doc.createElement('div');
  host.id = 'sgs-toolbox-desktop-tools';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${styles}</style>
    <button class="trigger" data-open="market" aria-expanded="false" aria-controls="sgs-desktop-tools-panel"><span>插件市场</span></button>
    <button class="trigger" data-open="feedback" aria-expanded="false" aria-controls="sgs-desktop-tools-panel"><span>工具箱反馈</span></button>
    <div class="shade" hidden></div>
    <section id="sgs-desktop-tools-panel" class="panel" aria-labelledby="sgs-desktop-tools-title" hidden>
      <header><strong id="sgs-desktop-tools-title"></strong><button type="button" aria-label="关闭面板" title="关闭面板">×</button></header>
      <div class="message" role="status" hidden></div><div class="content"></div>
    </section>`;
  slot.prepend(host);
  const find = selector => root.querySelector(selector);
  const marketButton = find('[data-open=market]'), feedbackButton = find('[data-open=feedback]');
  const panel = find('.panel'), shade = find('.shade'), body = find('.content'), message = find('.message');
  const el = (tag, text, cls) => {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const svgIcon = name => createIcon(doc, name, 'ui-icon');
  const scope = new ResourceScope();
  const askPermission = createPluginPermissionRequester({ scope, content: body, el, svgIcon });
  const prompts = new Map();
  win.__SGS_TOOLBOX_PLUGIN_PERMISSION__ = async ({ token, data, cancel }) => {
    if (cancel) { prompts.get(token)?.abort(); return; }
    if (prompts.has(token)) return 'dismiss';
    const controller = new AbortController();
    prompts.set(token, controller);
    try { return await askPermission({ ...data, signal: controller.signal }); }
    finally { prompts.delete(token); }
  };
  marketButton.prepend(svgIcon('package'));
  feedbackButton.prepend(svgIcon({ paths: ['M20 16h-8l-5 4v-4H4V4h16z', 'M8 8h8M8 12h6'] }));
  const call = async data => {
    try { return await request(data); }
    catch (error) { throw new Error(String(error?.message || error).replace(/^Error invoking remote method 'sgs-toolbox:channel-shell:v1': (?:Error: )?/, '')); }
  };
  const openStart = () => {
    if (win.dispatchEvent(new win.CustomEvent('sgs-open-start-feedback', { cancelable:true }))) return false;
    close(false);
    return true;
  };
  installStartFeedback(doc, call);
  const client = new PublicMarketClient(async (url, options) => {
    const text = await call({ action: 'desktop:market', url, probe: probing });
    if (options.signal.aborted) throw new Error('插件市场请求已超时');
    return new win.Response(text);
  }, { nativeTransport: true, fallback: !UPDATE_MIRROR, mirror: UPDATE_MIRROR && UPDATE_MIRROR + '/plugins' });
  let probing = false, marketStarted = false;
  function startMarket() {
    if (marketStarted) return;
    marketStarted = probing = true;
    void client.start().finally(() => { probing = false; });
  }
  const post = (path, data) => call({ action: 'desktop:feedback', path: BETA ? '/beta' + path : path, data });
  const contexts = new Map();
  let page = '', current, refreshing, refreshAgain, noticeTimer;
  let marketState, marketSignature, marketRefresh, marketSequence = 0, marketApplied = 0;
  const notify = text => {
    clearTimeout(noticeTimer);
    message.textContent = text; message.hidden = false;
    noticeTimer = setTimeout(() => { message.hidden = true; }, 4500);
  };

  const button = (label, fn) => {
    const node = el('button', label); node.type = 'button';
    node.addEventListener('click', async () => {
      node.disabled = true;
      try { await fn(); }
      catch (error) { if (page === 'market') notify(userErrorMessage(error)); }
      finally { node.disabled = false; }
    });
    return node;
  };
  const iconButton = (label, icon, fn, cls = '') => {
    const node = button('', fn); node.className = cls; node.title = label;
    node.setAttribute('aria-label', label); node.append(svgIcon(icon)); return node;
  };
  const marketBody = el('div'), prefsPending = new Map();
  function setMarketState(next, sequence) {
    if (sequence < marketApplied) return;
    marketApplied = sequence;
    const signature = JSON.stringify(next);
    if (signature === marketSignature) return;
    marketSignature = signature;
    const first = !marketState?.plugins && next.plugins;
    marketState = next;
    render();
    if (first) { startMarket(); void market.start(); }
  }
  async function mutate(operation, ...args) {
    const sequence = ++marketSequence;
    const state = await call({ action: 'desktop:plugins', operation, args });
    setMarketState(state, sequence);
  }
  async function changePackage(operation, key, options, requestPermissions) {
    if (typeof requestPermissions !== 'function') return mutate(operation, key, options);
    // The prompt stays in this shell. IPC carries only a request flag and
    // the digest + revision returned after validation by the desktop host.
    const sequence = ++marketSequence;
    const state = await call({ action: 'desktop:plugins', operation, args: [key, { ...options, requestPermissions: true }] });
    if (!state.permissionRequest) return setMarketState(state, sequence);
    const { manifest, sha256, revision } = state.permissionRequest;
    if (await requestPermissions({ manifest, sha256 }) !== true) throw new Error('已取消插件授权。');
    return mutate(operation, key, { ...options, approvedDigest: sha256, approvedRevision: revision });
  }
  function refreshMarket() {
    if (marketRefresh) return marketRefresh;
    const sequence = ++marketSequence;
    marketRefresh = call({ action: 'desktop:plugins', operation: 'snapshot', poll: true })
      .then(state => { if (!state.parked) setMarketState(state, sequence); }, error => {
        setMarketState({ storageError: '无法读取本机插件库。' + userErrorMessage(error) }, sequence);
      }).finally(() => { marketRefresh = null; });
    return marketRefresh;
  }
  const marketSettings = {
    get: (key, fallback) => prefsPending.get(key)?.value ?? marketState?.preferences?.[key] ?? fallback,
    set(key, value) {
      const pending = { value };
      prefsPending.set(key, pending);
      void mutate('preference', key, value).catch(error => {
        if (page === 'market') notify(userErrorMessage(error));
      }).finally(() => {
        if (prefsPending.get(key) === pending) { prefsPending.delete(key); render(); }
      });
    },
  };
  const manager = {
    list: () => (marketState?.plugins || []).map(item => ({ ...item, canReload: marketState.running })),
    get initializing() { return !marketState; },
    get storageError() { return marketState?.storageError; },
    get builtins() { return new Set(marketState?.builtins); },
    get trustedAutoAllow() { return marketState?.trustedAutoAllow !== false; },
    setTrustedAutoAllow: enabled => mutate('preference', 'trustedAutoAllow', enabled),
    async requestPendingPermission(id, sha256) {
      if (!current?.requestPendingPermission) throw new Error('游戏页尚未就绪，请稍后重试。');
      const result = await current.requestPendingPermission(id, sha256);
      await Promise.all([refresh(), refreshMarket()]);
      return result;
    },
    install: (pkg, { updateOnly = false, expectedVersion, requestPermissions, fromFile = false } = {}) =>
      changePackage('install', pkg, { updateOnly, expectedVersion, fromFile }, requestPermissions),
    enable: (id, enabled, { requestPermissions } = {}) => changePackage('enable', id, { enabled }, requestPermissions),
    rollback: (id, { requestPermissions } = {}) => changePackage('rollback', id, {}, requestPermissions),
    revokePermissions: id => mutate('enable', id, { enabled: false, revoke: true }),
    setPermission: (id, name, state, sha256) => mutate('permission', id, { name, state, sha256 }),
  };
  for (const operation of ['reload', 'uninstall', 'restoreBuiltin']) {
    manager[operation] = (...args) => mutate(operation, ...args);
  }
  const handlers = { market: () => client, manager };
  const market = createPluginMarket({ doc, content: marketBody, settings: marketSettings, scope, showTrustedSetting: true,
    getHandlers: () => handlers, render, notify: text => { if (page === 'market') notify(text); },
    el, button, svgIcon, iconButton, browseWhileLoading: true, waitingMessage: '正在读取本机插件库…',
    getRuntimePlugin(item) {
      const runtime = current?.state?.plugins?.find(plugin => plugin.id === item.id && plugin.version === item.version &&
        plugin.enabled === item.enabled && (!item.permissionStates || plugin.sha256 === item.sha256));
      const issue = current?.state?.issues?.find(([id]) => id === item.id)?.[1].message;
      if (!runtime && !issue) return item;
      const permissionStates = item.permissionStates && Object.fromEntries(item.permissions.map(name => {
        const decision = item.permissionStates[name] ?? (item.trusted ? 'auto' : 'ask');
        const once = runtime?.permissionStates?.[name] === 'once' && (decision === 'ask' || decision === 'auto');
        return [name, once ? 'once' : decision];
      }));
      return { ...item, permissionStates, active: runtime?.active, runtimePending: false,
        permissionPending: item.trusted ? runtime?.permissionPending : undefined,
        permissionDenied: item.trusted ? runtime?.permissionDenied : undefined,
        error: issue || runtime?.error || item.error, maintenance: runtime?.maintenance };
    }
  });
  let displayedPackages = new Map();
  function renderMarket() {
    const search = marketBody.querySelector('input[type=search]');
    const selection = search && search === root.activeElement && [search.selectionStart, search.selectionEnd];
    // Desktop and guest snapshots arrive separately. A redraw between
    // opening More and choosing Permissions must not hide the controls.
    // Only carry the menu for the same package, never an uninstall prompt.
    const opened = new Map();
    for (const more of marketBody.querySelectorAll('.plugin-more[aria-expanded=true]')) {
      const card = more.closest('[data-plugin-id]');
      const id = card?.dataset.pluginId;
      if (!displayedPackages.has(id) || !card.querySelector('.plugin-manage-permissions')) continue;
      const focused = card.contains(root.activeElement) && !root.activeElement.closest('.plugin-remove')
        ? root.activeElement.getAttribute('aria-label') : null;
      opened.set(id, { key: displayedPackages.get(id), focused });
    }
    displayedPackages = new Map(manager.list().filter(item => item.sha256 && item.permissionStates)
      .map(item => [item.id, [item.sha256, item.authorized, item.enabled].join('/')]));
    const scroll = body.scrollTop;
    marketBody.textContent = '';
    market.renderMarket(); market.filterPlugins();
    for (const card of marketBody.querySelectorAll('[data-plugin-id]')) {
      const id = card.dataset.pluginId, previous = opened.get(id);
      if (!previous || displayedPackages.get(id) !== previous.key || !card.querySelector('.plugin-manage-permissions')) continue;
      card.querySelector('.plugin-maintenance').hidden = false;
      card.querySelector('.plugin-more').setAttribute('aria-expanded', 'true');
      if (previous.focused && !card.hidden) {
        const button = [...card.querySelectorAll('button')].find(el => el.getAttribute('aria-label') === previous.focused);
        button?.focus({ preventScroll: true });
      }
    }
    body.scrollTop = scroll;
    if (selection) {
      const field = marketBody.querySelector('input[type=search]');
      field?.focus({ preventScroll: true }); field?.setSelectionRange(...selection);
    }
  }

  const pendingFeedback = () => el('p', '请在主窗口的起始页提交反馈，登录游戏后会自动绑定工单并提醒新回复。', 'notice');
  function makeContext(tabId, initial) {
    const scope = new ResourceScope();
    const feedbackBody = el('div');
    const { sequence = 0, ...firstState } = initial;
    const { session, grant, version } = firstState;
    let latest = sequence, signature = JSON.stringify(firstState);
    const context = { scope, state: firstState, feedbackBody };
    const redraw = () => { if (current === context) render(); };
    const run = (operation, ...args) => {
      if (scope.closed || !session) return Promise.reject(new Error('游戏页尚未就绪，请稍后重试。'));
      return call({ action: 'desktop:guest', operation, tabId, session, args });
    };
    context.requestPendingPermission = (id, sha256) => run('requestPendingPermission', id, sha256);
    const getAccount = () => context.state?.account || {};
    const webPost = (path,data) => call({ action:'desktop:feedback', path, data });
    const inbox = createFeedbackInbox({ win, scope, getAccount, post, webPost,
      storage: { get: (...args) => run('mail-read', ...args), set: (...args) => run('mail-write', ...args) },
      onChange(entry) { context.unread = entry.unread; replies.update(entry); updateBadges(); },
      onUnread() {},
    });
    const replies = createFeedbackReplies(doc, scope, inbox);
    const transport = {
      async post(path, data) {
        if (path === '' && data === undefined) return post(path, data);
        const account = data.userId || '';
        await run('mail-read', `token:${account || 'guest'}`, null, account);
        return post(path, data);
      },
    };
    const form = el('div', undefined, 'feedback-form feedback-ticket');
    const launch = el('button', '前往起始页反馈', 'main');
    const defaultNote = '初审通过后，微端会自动绑定工单。有新回复时，这里会提醒你。';
    const note = el('p', defaultNote, 'muted');
    note.setAttribute('role','status');
    form.append(launch,note);
    launch.addEventListener('click', () => {
      if (!openStart()) notify('请在微端主窗口的起始页提交反馈。');
    });
    context.ticketNotice = status => {
      if (status === 'added') inbox.refresh();
      note.textContent = ({
        added:'工单已自动绑定。有新回复时，这里会提醒你。',
        retry:'工单暂未绑定，微端会自动重试。',
        conflict:'工单已绑定其他收件箱，请在原设备和账号查看回复。',
        storage:'无法读取本机工单记录，请检查磁盘和目录权限。',
      })[status];
    };
    const renewal = BETA ? grant && createBetaForm(win, doc, scope, getAccount, inbox.tokenFor, grant, null,
      { ...transport, version: version.replace(/-(full|lite)$/, '-beta-$1') })
      : null;
    feedbackBody.append(replies.root, form);
    if (BETA) feedbackBody.append(el('h3','公测续期建议'), renewal || pendingFeedback());
    context.focusFeedback = () => {
      renewal?.refreshBeta?.();
      if (context.unread) replies.reveal();
      else launch.focus({ preventScroll: true });
    };
    context.update = ({ sequence: incoming, ...state }) => {
      if (incoming <= latest) return;
      latest = incoming;
      const incomingSignature = JSON.stringify(state);
      if (incomingSignature === signature) return;
      signature = incomingSignature;
      if (state.account?.id !== getAccount().id) note.textContent = defaultNote;
      context.state = state;
      inbox.check(); redraw();
    };
    inbox.check();
    return context;
  }

  function updateBadges() {
    const catalog = market.currentMarketState().catalog;
    const upgrades = catalog ? findPluginUpdates(manager.list(), catalog.plugins).filter(item => item.status === 'update').length : 0;
    const plugins = current?.state?.plugins || [];
    const permissions = plugins.filter(nativePermissionStatus).length;
    const failed = manager.storageError || current?.state?.storageError || current?.state?.issues?.length || current?.state?.bundledIssues?.length ||
      plugins.some(item => !item.maintenance && !nativePermissionStatus(item) && (item.error || (item.enabled && !item.active)));
    const marketLabel = failed ? '插件市场，有插件异常' : permissions ? `插件市场，${permissions} 个插件需要授权` :
      upgrades ? `插件市场，${upgrades} 个插件可更新` : '插件市场';
    const feedbackLabel = current?.unread ? '工具箱反馈，有新回复' : '工具箱反馈';
    for (const [trigger, label, badge] of [[marketButton, marketLabel, failed ? 'error' : permissions || upgrades], [feedbackButton, feedbackLabel, current?.unread]]) {
      trigger.title = label; trigger.setAttribute('aria-label', label);
      if (badge) trigger.dataset.badge = badge === 'error' ? 'error' : '';
      else delete trigger.dataset.badge;
    }
  }
  function render() {
    updateBadges();
    if (!page || !current) return;
    const node = page === 'market' ? marketBody : current.feedbackBody;
    if (body.firstChild !== node) { body.textContent = ''; body.append(node); }
    if (page === 'market') renderMarket();
  }
  const waiting = { feedbackBody: el('div'), focusFeedback: () => find('header button').focus() };
  waiting.feedbackBody.append(pendingFeedback());
  current = waiting;
  function releaseContext(id, context) {
    context.scope.dispose();
    context.feedbackBody.remove();
    contexts.delete(id);
  }
  function refresh() {
    if (refreshing) { refreshAgain = true; return refreshing; }
    refreshing = (async () => {
      try {
        const { tabId, state, openTabIds, parked, ticketNotice } = await call({ action: 'desktop:guest', operation: 'snapshot', poll: true });
        if (refreshAgain || parked) return;
        // Only a fresh host snapshot can distinguish a closed tab from a
        // background tab whose form and unread state must survive a switch.
        if (Array.isArray(openTabIds)) {
          const open = new Set(openTabIds);
          for (const [id, context] of contexts) if (!open.has(id)) releaseContext(id, context);
        }
        let next = contexts.get(tabId);
        if (next && (next.state.session !== state?.session || BETA && next.state.grant?.ticket !== state?.grant?.ticket)) {
          releaseContext(tabId, next); next = null;
        }
        if (state && !next) {
          next = makeContext(tabId, state); contexts.set(tabId, next);
        } else if (state) next.update(state);
        if (ticketNotice) next?.ticketNotice(ticketNotice);
        next ||= waiting;
        if (current !== next) {
          current = next;
          if (page === 'feedback') message.hidden = true;
          render();
        }
      } catch (error) {
        if (current !== waiting) { current = waiting; render(); }
        if (page === 'feedback') notify(userErrorMessage(error));
      }
    })().finally(() => {
      refreshing = null;
      if (refreshAgain) { refreshAgain = false; void refresh(); }
    });
    return refreshing;
  }

  function close(focus) {
    if (!page) return;
    if (focus) (page === 'market' ? marketButton : feedbackButton).focus();
    page = ''; panel.hidden = shade.hidden = message.hidden = true;
    marketButton.setAttribute('aria-expanded', 'false'); feedbackButton.setAttribute('aria-expanded', 'false');
  }
  for (const [button, name, title] of [[marketButton, 'market', '插件市场'], [feedbackButton, 'feedback', '工具箱反馈']]) {
    button.addEventListener('click', () => {
      if (page === name) { close(true); return; }
      if (name === 'feedback' && current === waiting && openStart()) return;
      close(false);
      page = name; panel.hidden = shade.hidden = false;
      find('header strong').textContent = title;
      button.setAttribute('aria-expanded', 'true');
      render();
      if (page === 'market') {
        startMarket();
        find('header button').focus({ preventScroll: true });
        void refreshMarket();
        void market.fetchCatalog({ reuse: true });
      } else current.focusFeedback();
      void refresh();
    });
  }
  find('header button').addEventListener('click', () => close(true));
  shade.addEventListener('click', () => close(true));
  doc.addEventListener('click', event => { if (!event.composedPath().includes(host)) close(false); }, true);
  doc.addEventListener('keydown', event => {
    if (event.key === 'Escape' && page && !root.querySelector('dialog[open]')) { event.preventDefault(); close(true); }
  });
  win.addEventListener('sgs-toolbox-accounts-state', () => void refresh());
  setInterval(() => { if (!refreshing) void refresh(); void refreshMarket(); }, 1200);
  render(); void refresh(); void refreshMarket();
}

const request = window.__SGS_TOOLBOX_CHANNEL__;
if (typeof request === 'function') {
  const attach = () => {
    const slot = document.getElementById('sgs-window-core');
    if (!slot) return false;
    mountTools(slot, window, document, request);
    return true;
  };
  if (!attach()) {
    const observer = new MutationObserver(() => { if (attach()) observer.disconnect(); });
    observer.observe(document.body, { childList: true, subtree: true });
  }
}
