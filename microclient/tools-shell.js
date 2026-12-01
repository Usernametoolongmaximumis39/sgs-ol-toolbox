import { CORE_VERSION } from '../src/core/version.js';
import { UPDATE_MIRROR } from '../src/core/distribution.js';
import { PublicMarketClient } from '../src/core/market-connection.js';
import { userErrorMessage } from '../src/core/market-display.js';
import { createFeedbackInbox } from '../src/core/feedback.js';
import { ResourceScope } from '../src/core/resources.js';
import { findPluginUpdates } from '../src/market/updates.js';
import { CONTROL_STYLES } from '../src/ui/controls.js';
import { createFeedbackForm, createFeedbackReplies, FEEDBACK_STYLES } from '../src/ui/feedback.js';
import { createIcon } from '../src/ui/icons.js';
import { createPluginMarket, MARKET_STYLES } from '../src/ui/plugin-market.js';

const styles = `
:host{--sgs-bg:#231e16;--sgs-surface:#2d261b;--sgs-raised:#3a3020;--sgs-text:#f3e5c6;--sgs-muted:#c4b391;--sgs-accent:#edc577;--sgs-border:#675535;--sgs-danger:#ff9b8a;--sgs-font:"Microsoft YaHei",sans-serif;display:flex;gap:4px;color:var(--sgs-text);font:12px/1.55 var(--sgs-font);color-scheme:dark}
*{box-sizing:border-box}[hidden]{display:none!important}
button,input{font:inherit;color:inherit}button{border:1px solid var(--sgs-border);border-radius:6px;background:linear-gradient(var(--sgs-raised),var(--sgs-surface));cursor:pointer;padding:4px 8px;white-space:nowrap;min-height:28px}
button:hover:not(:disabled),button[aria-expanded=true]{border-color:var(--sgs-accent);color:var(--sgs-accent)}button:disabled{cursor:default;opacity:.52}button:focus,input:focus,summary:focus{outline:2px solid var(--sgs-accent);outline-offset:2px}
.trigger{display:flex;align-items:center;gap:4px;padding:0 6px;position:relative;min-height:24px;height:24px}.trigger .ui-icon{width:14px;height:14px}.trigger[data-badge]::after{content:'';width:5px;height:5px;background:var(--sgs-accent);border-radius:50%;position:absolute;right:2px;top:2px}.trigger[data-badge=error]::after{background:var(--sgs-danger)}
:host-context(html[data-sgs-footer-collapse~=labels]) .trigger span{display:none}
:host-context(html[data-sgs-footer-collapse~=labels]) .trigger{justify-content:center;width:26px;padding:0}
.shade{position:fixed;top:30px;right:0;bottom:48px;left:0;z-index:9800}.panel{position:fixed;right:8px;bottom:49px;width:min(380px,calc(100vw - 16px));max-height:calc(100vh - 86px);z-index:9801;display:flex;flex-direction:column;border:1px solid var(--sgs-border);border-radius:10px;background:var(--sgs-bg);box-shadow:0 14px 40px #0009;overflow:hidden}
.panel header{display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-bottom:1px solid var(--sgs-border);font-size:14px}.panel header button{min-height:24px;min-width:24px;padding:0;background:none;border-color:transparent;font-size:18px;line-height:1}
.panel header,.message{flex:none}.content{padding:12px;overflow:auto;min-height:0}.content::-webkit-scrollbar{width:6px}.content::-webkit-scrollbar-thumb{border-radius:4px;background:var(--sgs-border)}
.notice,.muted{font-size:11px;color:var(--sgs-muted);overflow-wrap:anywhere}.notice{padding:5px 0}.error{color:var(--sgs-danger)}.message{padding:6px 12px;background:var(--sgs-raised);overflow-wrap:anywhere;white-space:pre-wrap}
.card{padding:10px;margin:0 0 8px;border:1px solid var(--sgs-border);border-radius:8px;background:var(--sgs-surface)}
h3{font-size:13px;margin:13px 0 6px}p{margin:5px 0 8px}.actions{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.row{display:flex;gap:9px;justify-content:space-between;align-items:center;margin:10px 0}
.plugin-search{border:1px solid var(--sgs-border);border-radius:6px}.plugin-update{background:#3b2e1b}.plugin-error{background:#392520}.plugin-update button{color:#231e16}.ui-icon{width:16px;height:16px;flex:none;vertical-align:middle}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.sgs-help-tip [role=tooltip]{z-index:10}
${CONTROL_STYLES}${MARKET_STYLES}${FEEDBACK_STYLES}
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
  marketButton.prepend(svgIcon('package'));
  feedbackButton.prepend(svgIcon({ paths: ['M20 16h-8l-5 4v-4H4V4h16z', 'M8 8h8M8 12h6'] }));
  const call = async data => {
    try { return await request(data); }
    catch (error) { throw new Error(String(error?.message || error).replace(/^Error invoking remote method 'sgs-toolbox:channel-shell:v1': (?:Error: )?/, '')); }
  };
  const client = new PublicMarketClient(async (url, options) => {
    const text = await call({ action: 'desktop:market', url, probe: probing });
    if (options.signal.aborted) throw new Error('插件市场请求已超时');
    return new win.Response(text);
  }, { mirror: UPDATE_MIRROR && UPDATE_MIRROR + '/plugins' });
  let probing = false, marketStarted = false;
  function startMarket() {
    if (marketStarted) return;
    marketStarted = probing = true;
    void client.start().finally(() => { probing = false; });
  }
  const post = (path, data) => call({ action: 'desktop:feedback', path, data });
  const contexts = new Map();
  let page = '', current, refreshing, refreshAgain, noticeTimer;
  let startupUpdates = Promise.resolve();
  const notify = text => {
    clearTimeout(noticeTimer);
    message.textContent = text; message.hidden = false;
    noticeTimer = setTimeout(() => { message.hidden = true; }, 4500);
  };

  function makeContext(tabId, initial) {
    const scope = new ResourceScope();
    const marketBody = el('div'), feedbackBody = el('div');
    const prefsPending = new Map(), waitingPreferences = {};
    const { sequence = 0, ...firstState } = initial || {};
    let latest = sequence;
    const context = { scope, state: initial ? firstState : null, marketBody, feedbackBody };
    const redraw = () => { if (current === context) render(); };
    const run = (operation, ...args) => {
      if (scope.closed || !initial?.session) return Promise.reject(new Error('游戏页尚未就绪，请稍后重试。'));
      return call({ action: 'desktop:guest', operation, tabId, session: initial.session, args });
    };
    const mutate = async (operation, ...args) => {
      await run(operation, ...args);
      const snapshot = await call({ action: 'desktop:guest', operation: 'snapshot', tabId });
      if (snapshot.state?.session !== initial.session) throw new Error('游戏页已切换，请重试。');
      context.update(snapshot.state);
    };
    const button = (label, fn) => {
      const node = el('button', label); node.type = 'button';
      node.addEventListener('click', async () => {
        node.disabled = true;
        try { await fn(); }
        catch (error) { if (current === context) notify(userErrorMessage(error)); }
        finally { node.disabled = false; }
      });
      return node;
    };
    const iconButton = (label, icon, fn, cls = '') => {
      const node = button('', fn); node.className = cls; node.title = label;
      node.setAttribute('aria-label', label); node.append(svgIcon(icon)); return node;
    };
    const settings = {
      get: (key, fallback) => (context.state?.preferences || waitingPreferences)[key] ?? fallback,
      set(key, value) {
        const preference = context.state?.preferences || waitingPreferences;
        const previous = preference[key];
        preference[key] = value;
        if (!context.state) return;
        const write = run('preference', key, value);
        prefsPending.set(key, write);
        void write.catch(error => {
          if (prefsPending.get(key) !== write) return;
          if (context.state?.preferences[key] === value) context.state.preferences[key] = previous;
          if (current === context) notify(userErrorMessage(error));
        }).finally(() => { if (prefsPending.get(key) === write) { prefsPending.delete(key); redraw(); } });
      },
    };
    const manager = {
      list: () => context.state?.plugins || [],
      get initializing() { return !context.state; },
      get storageError() { return context.state?.storageError; },
      get loadIssues() { return new Map(context.state?.issues); },
      get bundledInstallIssues() { return new Set(context.state?.bundledIssues); },
      get builtins() { return new Set(context.state?.builtins); },
      install: (pkg, { updateOnly = false } = {}) => mutate('install', pkg, updateOnly),
    };
    for (const operation of ['enable', 'reload', 'rollback', 'uninstall', 'restoreBuiltin']) {
      manager[operation] = (...args) => mutate(operation, ...args);
    }
    const handlers = { market: () => client, manager };
    context.market = createPluginMarket({ doc, content: marketBody, settings, scope, getHandlers: () => handlers, render: redraw,
      notify: text => { if (current === context) notify(text); }, el, button, svgIcon, iconButton, browseWhileLoading: true,
      waitingMessage: '游戏页就绪后可安装和管理插件。' });
    context.renderMarket = () => {
      const search = marketBody.querySelector('input[type=search]');
      const selection = search && search === root.activeElement && [search.selectionStart, search.selectionEnd];
      const scroll = body.scrollTop;
      marketBody.textContent = '';
      context.market.renderMarket(); context.market.filterPlugins();
      body.scrollTop = scroll;
      if (selection) {
        const field = marketBody.querySelector('input[type=search]');
        field?.focus({ preventScroll: true }); field?.setSelectionRange(...selection);
      }
    };

    const getAccount = () => context.state?.account || {};
    const inbox = createFeedbackInbox({ win, scope, getAccount, post,
      storage: { get: (...args) => run('mail-read', ...args), set: (...args) => run('mail-write', ...args) },
      onChange(entry) { context.unread = entry.unread; replies.update(entry); updateBadges(); },
      onUnread() {},
    });
    const replies = createFeedbackReplies(doc, scope, inbox);
    const form = createFeedbackForm(win, doc, scope, getAccount, inbox.tokenFor, {
      version: () => initial.version,
      async post(path, data) {
        const account = data.userId || '';
        await run('mail-read', `token:${account || 'guest'}`, null, account);
        return post(path, data);
      },
    });
    if (initial) feedbackBody.append(replies.root, form);
    else feedbackBody.append(el('p', '游戏页就绪后可提交反馈并查看回复。', 'notice'));
    context.focusFeedback = () => {
      if (context.unread) replies.reveal();
      else if (initial) form.elements.message.focus({ preventScroll: true });
      else find('header button').focus();
    };
    context.update = ({ sequence: incoming, ...state }) => {
      if (incoming <= latest) return;
      latest = incoming;
      for (const key of prefsPending.keys()) state.preferences[key] = context.state.preferences[key];
      if (JSON.stringify(context.state) === JSON.stringify(state)) return;
      context.state = state;
      inbox.check(); redraw();
    };
    if (initial) inbox.check();
    return context;
  }

  function updateBadges() {
    const catalog = current?.market.currentMarketState().catalog;
    const upgrades = catalog ? findPluginUpdates(current.state?.plugins || [], catalog.plugins).filter(item => item.status === 'update').length : 0;
    const failed = current?.state && (current.state.storageError || current.state.issues.length || current.state.bundledIssues.length ||
      current.state.plugins.some(item => !item.maintenance && (item.error || (item.enabled && !item.active))));
    const marketLabel = failed ? '插件市场，有插件异常' : upgrades ? `插件市场，${upgrades} 个插件可更新` : '插件市场';
    const feedbackLabel = current?.unread ? '工具箱反馈，有新回复' : '工具箱反馈';
    for (const [trigger, label, badge] of [[marketButton, marketLabel, failed ? 'error' : upgrades], [feedbackButton, feedbackLabel, current?.unread]]) {
      trigger.title = label; trigger.setAttribute('aria-label', label);
      if (badge) trigger.dataset.badge = badge === 'error' ? 'error' : '';
      else delete trigger.dataset.badge;
    }
  }
  function render() {
    updateBadges();
    if (!page || !current) return;
    const node = page === 'market' ? current.marketBody : current.feedbackBody;
    if (body.firstChild !== node) { body.textContent = ''; body.append(node); }
    if (page === 'market') current.renderMarket();
  }
  const waiting = makeContext(null, null);
  current = waiting;
  function refresh() {
    if (refreshing) { refreshAgain = true; return refreshing; }
    refreshing = (async () => {
      try {
        const { tabId, state } = await call({ action: 'desktop:guest', operation: 'snapshot' });
        if (refreshAgain) return;
        let next = contexts.get(tabId);
        if (next?.state.session !== state?.session) {
          next?.scope.dispose(); contexts.delete(tabId); next = null;
        }
        if (state && !next) {
          next = makeContext(tabId, state); contexts.set(tabId, next);
          const context = next;
          startMarket();
          startupUpdates = startupUpdates.catch(() => {}).then(() => { if (!context.scope.closed) return context.market.start(); });
        } else if (state) next.update(state);
        next ||= waiting;
        if (current !== next) {
          current = next; message.hidden = true; render();
          if (page === 'market') void current.market.fetchCatalog({ reuse: true });
        }
      } catch (error) {
        if (current !== waiting) { current = waiting; render(); }
        if (page) notify(userErrorMessage(error));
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
      close(false);
      page = name; panel.hidden = shade.hidden = false;
      find('header strong').textContent = title;
      button.setAttribute('aria-expanded', 'true');
      render();
      if (page === 'market') {
        startMarket();
        find('header button').focus({ preventScroll: true });
        void current.market.fetchCatalog({ reuse: true });
      } else current.focusFeedback();
      void refresh();
    });
  }
  find('header button').addEventListener('click', () => close(true));
  shade.addEventListener('click', () => close(true));
  doc.addEventListener('click', event => { if (!event.composedPath().includes(host)) close(false); }, true);
  doc.addEventListener('keydown', event => { if (event.key === 'Escape' && page) { event.preventDefault(); close(true); } });
  win.addEventListener('sgs-toolbox-accounts-state', () => void refresh());
  setInterval(() => { if (!refreshing) void refresh(); }, 1200);
  render(); void refresh();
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
