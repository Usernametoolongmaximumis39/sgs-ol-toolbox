import { marketServerLabel, userErrorMessage } from '../core/market-display.js';
import { officialPluginIds, planOfficialPlugins } from '../market/official.js';
import { DEVELOPMENT } from '../core/distribution.js';
import { planDependencies } from '../market/dependencies.js';
import { assertInstallVersion, compareVersions, findPluginUpdates } from '../market/updates.js';
import { updateInstalledPlugins } from '../market/bulk-updates.js';
import { comparePluginOrder } from '../core/plugin-contract.js';
import { helpTip, styleSwitch } from './controls.js';
import { watchUpdateActivity } from './update-activity.js';
import { matchesPlugin, searchText, searchWords } from './studio/search-index.js';
import { symbol } from './studio/controls.js';
import { askPluginPermissions, authorOf, isTrustedNative, nativePermissionStatus, permissionSettings, permissionSummary, trustedPermissionSetting } from './plugin-permissions.js';
import { nativeCapabilities } from '../shared/native-permissions.js';

export const MARKET_STYLES = `
.plugin-release-notes{margin:8px 0 0;min-width:0;color:var(--sgs-muted);font-size:11px}.plugin-release-notes summary{cursor:pointer;min-height:30px;padding:6px 2px;color:var(--sgs-text);overflow-wrap:anywhere}.plugin-release-notes summary:focus-visible,.plugin-release-notes-text:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:2px;border-radius:4px}.plugin-release-notes-text{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65;padding:2px 6px 4px 8px;border-left:2px solid var(--sgs-border);max-height:160px;overflow:auto;scrollbar-width:thin}.plugin-update .plugin-release-notes summary{color:var(--sgs-accent)}
.market-update-actions{margin-bottom:8px}.market-update-actions button{display:inline-flex;align-items:center;gap:4px;min-height:29px}
.market-update-actions button:first-child{color:var(--sgs-accent);border-color:color-mix(in srgb,var(--sgs-accent) 45%,var(--sgs-border))}
.market-update-actions svg{width:14px;height:14px;flex:none}.market-auto-update>span{font-size:12px}
label.row[data-market-list-filter][hidden]{display:none}
.plugin-card{padding:11px 10px 9px;border-color:color-mix(in srgb,var(--sgs-border) 65%,transparent);position:relative}.plugin-heading{display:flex;align-items:center;gap:8px;min-width:0}.plugin-symbol{display:grid;place-items:center;flex:none;width:29px;height:29px;border-radius:8px;background:var(--sgs-raised);color:var(--sgs-accent)}.plugin-symbol svg{width:18px;height:18px;stroke-width:1.5}.plugin-name{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1}.plugin-version{flex:none;font-size:10px;color:var(--sgs-muted);font-variant-numeric:tabular-nums}.plugin-description{margin:7px 0 9px;color:var(--sgs-muted);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.plugin-prerequisites{margin:-3px 0 9px;color:var(--sgs-muted);font-size:11px;line-height:1.5;overflow-wrap:anywhere}.plugin-bottom{display:flex;align-items:center;gap:6px;min-width:0}.plugin-status{display:flex;align-items:center;gap:4px;color:var(--sgs-muted);font-size:10px;white-space:nowrap}.plugin-status::before{content:'';width:5px;height:5px;border-radius:50%;background:currentColor}.plugin-status.is-running{color:var(--sgs-success,#a9cfac)}.plugin-status.is-error{color:var(--sgs-danger)}.plugin-tools{display:flex;align-items:center;gap:3px;margin-left:auto}.plugin-tools button{display:grid;place-items:center;width:27px;height:27px;padding:4px;border-color:transparent;background:transparent;color:var(--sgs-muted);border-radius:6px}.plugin-tools button:hover,.plugin-tools button:focus-visible{border-color:var(--sgs-border);background:var(--sgs-raised);color:var(--sgs-text)}.plugin-tools button.is-destructive:hover{color:var(--sgs-danger);border-color:var(--sgs-danger)}.plugin-tools button.is-enable{color:var(--sgs-success,#a9cfac)}.plugin-current{display:flex;align-items:center;color:var(--sgs-success,#a9cfac);margin-left:2px}.plugin-current svg{width:13px;height:13px}.plugin-card.has-update{border-color:var(--sgs-accent);box-shadow:inset 3px 0 var(--sgs-accent)}.plugin-card.has-error{border-color:var(--sgs-danger);box-shadow:inset 3px 0 var(--sgs-danger)}.plugin-update{margin-top:9px;padding:8px;background:color-mix(in srgb,var(--sgs-accent) 12%,transparent);border-radius:6px;color:var(--sgs-accent)}.plugin-update-info{display:flex;align-items:center;gap:5px;font-size:10px;overflow-wrap:anywhere}.plugin-update button{display:flex;align-items:center;justify-content:center;gap:5px;width:100%;margin-top:6px;padding:4px 6px;border-color:var(--sgs-accent);background:var(--sgs-accent);color:var(--sgs-bg);font-size:11px;font-weight:600}.plugin-error{margin-top:8px;padding:7px 8px;border-radius:6px;background:color-mix(in srgb,var(--sgs-danger) 12%,transparent);color:var(--sgs-danger);font-size:11px}.plugin-error summary{cursor:pointer;display:flex;align-items:center;gap:5px}.plugin-error summary span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.plugin-error summary::after{content:'详情';margin-left:auto;flex:none;font-size:10px}.plugin-error[open] summary::after{content:'收起'}.plugin-error pre{font:11px/1.6 var(--sgs-font);white-space:pre-wrap;overflow-wrap:anywhere;margin:7px 0 0}
.plugin-search{display:block;width:100%;min-width:0;margin-top:9px;padding:8px 10px;background:var(--sgs-surface)}.plugin-search::placeholder{color:var(--sgs-muted);font-size:11px}.plugin-card[hidden],.plugin-search-empty[hidden]{display:none!important}.update-summary.has-update{color:var(--sgs-accent);font-weight:600}
.plugin-card .plugin-heading{gap:6px}
.plugin-version{max-width:34%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.plugin-card .plugin-bottom{flex-wrap:wrap;row-gap:5px}
.plugin-status{min-width:0;overflow-wrap:anywhere}
.plugin-status::before,.plugin-tools{flex:none}
.plugin-update-info span,.plugin-update button{min-width:0;white-space:normal;overflow-wrap:anywhere}
.plugin-update-info svg,.plugin-update button svg{flex:none}
.plugin-tools button:focus-visible{outline-offset:-1px}
.plugin-tools .plugin-more[aria-expanded=true]{background:var(--sgs-raised);color:var(--sgs-accent)}
.plugin-maintenance,.plugin-remove{margin-top:5px;padding:4px;border-radius:8px;background:var(--sgs-surface);min-width:0}
.plugin-maintenance,.plugin-remove>div:last-child{display:flex;align-items:center;gap:4px}
.plugin-maintenance[hidden],.plugin-remove[hidden]{display:none!important}
.plugin-maintenance button,.plugin-remove button{display:flex;align-items:center;justify-content:center;gap:4px;flex:1;min-width:0;min-height:32px;padding:4px 2px;font-size:12px;white-space:nowrap;color:var(--sgs-text);background:none;border:0;box-shadow:none;border-radius:6px}
.plugin-maintenance button svg{width:14px;height:14px;flex:none}
.plugin-maintenance button:not(:disabled):is(:hover,:focus-visible),.plugin-remove button:not(:disabled):is(:hover,:focus-visible){background:var(--sgs-raised)}
.plugin-card .is-destructive{color:var(--sgs-danger)}
.plugin-remove{padding:8px;font-size:12px;line-height:1.6;overflow-wrap:anywhere;text-wrap:balance}
.plugin-remove>div{margin-top:6px}
.plugin-remove button.is-destructive,.plugin-card .is-destructive:not(:disabled):is(:hover,:focus-visible){background:color-mix(in srgb,var(--sgs-danger) 13%,transparent)}
@media(pointer:coarse){.plugin-maintenance button,.plugin-remove button{min-height:38px}}
.plugin-search:focus{border-color:var(--sgs-accent);box-shadow:inset 2px 0 var(--sgs-accent)}
.plugin-author{font-size:11px;line-height:1.6;color:var(--sgs-muted);overflow-wrap:anywhere}
`;

export function createPluginMarket({ doc, content, settings, scope, getAccount, getHandlers, render, notify, el, button, svgIcon, iconButton, getRuntimePlugin,
  browseWhileLoading = false, waitingMessage = '正在读取已安装插件…', showTrustedSetting = false }) {
  let pluginSearch = '', marketPluginId = '';
  const openPermissions = new Map();
  let officialBusy = false, officialStatus = '';
  let bulkBusy = false, bulkStatus = '', bulkFailures = [];
  let importing = false;
  const libraryBusy = () => bulkBusy || officialBusy || importing;
  const autoUpdateKey = 'marketAutoUpdate';
  // A press can precede the delayed startup check. End the observation as
  // soon as the batch finishes, including when offline or opted out.
  const observeActivity = () => watchUpdateActivity(doc, scope, { content, getAccount });
  let activity = observeActivity(), startupCheck;
  let marketState = {}; let marketRequest = 0; const installing = new Set(); const dependencyPrompts = new Map();
  function currentMarketState() {
    const client = getHandlers().market?.();
    if (marketState.client !== client) { marketRequest++; marketState = { client }; dependencyPrompts.clear(); }
    return marketState;
  }
  const available = manager => manager && manager === getHandlers().manager && !manager.initializing && !manager.storageError;
  function permissionOptions(manager, source, client) {
    // The legacy microclient proxy serializes its method arguments over IPC.
    if (typeof manager.revokePermissions !== 'function') return {};
    const current = () => !scope.closed && available(manager) && (!client || getHandlers().market() === client);
    return { requestPermissions: async ({ manifest, sha256 }) => {
      if (!current()) return false;
      const allowed = await askPluginPermissions({ scope, content, el, svgIcon, source, manifest, sha256 });
      return allowed && current();
    } };
  }
  function checkLibrary(manager, client) {
    if (!available(manager)) throw new Error('插件库状态已改变，请重试。');
    if (getHandlers().market() !== client) throw new Error('市场地址已改变，请重新检测更新。');
  }
  function requireReady(entry, installed, catalog) {
    if (planDependencies(entry, installed, catalog).length) throw new Error('前置插件已变化，请重新确认安装。');
  }
  function releaseNotesBlock(item, expanded = false) {
    if (DEVELOPMENT) return [];
    const details = el('details', undefined, 'plugin-release-notes');
    details.open = expanded;
    const text = el('div', item.releaseNotes || '作者未提供此版本的更新内容。', 'plugin-release-notes-text');
    text.tabIndex = 0; text.setAttribute('role', 'region'); text.setAttribute('aria-label', `${item.version} 更新内容`);
    details.append(el('summary', `最近更新 · ${item.version}`), text);
    return [details];
  }
  function pluginIdentity(card, item, fallbackDescription, installed = false) {
    const heading = el('div', undefined, 'plugin-heading'), symbol = el('div', undefined, 'plugin-symbol');
    symbol.append(svgIcon(item.icon || 'package'));
    const name = el('strong', item.name, 'plugin-name'); name.title = item.name;
    const version = el('span', item.version, 'plugin-version');
    version.title = item.version;
    heading.append(symbol, name, version);
    const description = el('div', item.description || fallbackDescription || '此插件暂未提供简介', 'plugin-description'); description.title = description.textContent;
    const author = authorOf(item);
    const permissions = permissionSummary(item, installed);
    const attribution = permissions.state ? '作者未核验 · ' + (author || '未署名') : author && '作者 ' + author;
    heading.append(helpTip(doc, [`${item.name} · ${item.version}`, attribution, description.textContent, permissions.tip].filter(Boolean).join('\n'), `${item.name}简介`));
    card.append(heading, description);
    if (attribution) {
      const byline = el('div', attribution, 'plugin-author');
      byline.title = byline.textContent;
      card.append(byline);
    }
    if (permissions.state) {
      const line = el('div', undefined, 'plugin-permission-line');
      line.append(el('strong', permissions.state));
      permissions.titles.forEach((title, i, all) => line.append(el('span', title + (i + 1 < all.length ? '、' : ''))));
      if (installed && item.source) line.append(el('div', '来源 · ' + item.source));
      card.append(line);
    }
    if (item.dependencies?.length) {
      const installed = getHandlers().manager?.list() || [];
      const label = '前置：' + item.dependencies.map(id => installed.find(p => p.id === id)?.name || currentMarketState().catalog?.plugins.find(p => p.id === id)?.name || id).join('、');
      const dependency = el('div', label, 'plugin-prerequisites'); dependency.title = label; card.append(dependency);
    }
  }
  function pluginActions(card, bottom, item, manager, issue, maintenance, needsApproval, nativeStatus) {
    const actions = el('div', undefined, 'plugin-tools');
    const tools = el('div', undefined, 'plugin-maintenance');
    const prompt = el('div', undefined, 'plugin-remove');
    tools.id = 'plugin-maintenance-' + item.id;
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', item.name + '的维护操作');
    tools.hidden = prompt.hidden = true;
    let editor, manage, revoke;
    function showPermissions(open) {
      if (!manage) return;
      // A full library can have hundreds of permission rows. Build the
      // controls only for the native cards whose editor is actually open.
      if (!editor && (open || revoke)) {
        editor = permissionSettings({ el, button, item, autoAllow: manager.trustedAutoAllow !== false, change: (name, state, digest) => {
          if (!available(manager) || tools.hidden || libraryBusy() || installing.has(item.id)) return;
          return manager.setPermission(item.id, name, state, digest);
        } });
        tools.append(editor);
      }
      if (editor) editor.hidden = !open;
      manage.setAttribute('aria-expanded', String(open));
      if (open) openPermissions.set(item.id, item.sha256);
      else openPermissions.delete(item.id);
    }
    const more = iconButton('更多操作', symbol('more'), () => {
      const show = tools.hidden;
      prompt.hidden = true;
      tools.hidden = !show;
      more.setAttribute('aria-expanded', String(show));
      if (!show) showPermissions(false);
      if (show) tools.querySelector('button')?.focus();
      else doc.defaultView?.requestAnimationFrame?.(() => {
        if (more.isConnected && !more.getRootNode().activeElement) more.focus({ preventScroll: true });
      });
    }, 'plugin-more');
    more.setAttribute('aria-expanded', 'false');
    more.setAttribute('aria-controls', tools.id);
    more.title = item.name + ' · 更多操作';
    const disable = () => manager.enable(item.id, false);
    const enable = () => manager.enable(item.id, true, permissionOptions(manager, '启用插件'));
    const editable = item.permissionStates && item.sha256 && item.permissions?.length && typeof manager.setPermission === 'function';
    const pending = nativeStatus === '待授权' && item.sha256 && typeof manager.requestPendingPermission === 'function';
    const denied = nativeStatus === '权限不足' && editable;
    if (item.isolation === 'blocked') {
      actions.append(more);
    } else if (needsApproval || pending || denied) {
      const label = pending ? '申请权限' : denied ? '调整权限' : '授权并启用';
      const authorize = button(label, () => {
        if (!card.isConnected || !available(manager) || libraryBusy() || installing.has(item.id)) return;
        if (pending) return manager.requestPendingPermission(item.id, item.sha256);
        if (!denied) return enable();
        tools.hidden = false;
        prompt.hidden = true;
        more.setAttribute('aria-expanded', 'true');
        showPermissions(true);
        const row = [...editor.querySelectorAll('[data-permission]')].find(node => node.dataset.permission === item.permissionDenied);
        (row?.querySelector('[aria-pressed=true]') || manage).focus();
      });
      authorize.className = 'plugin-authorize';
      if (pending) authorize.classList.add('plugin-request-permission');
      if (denied) authorize.classList.add('plugin-adjust-permission');
      authorize.setAttribute('aria-label', label);
      authorize.title = label + '「' + item.name + '」';
      actions.append(authorize, more);
    } else {
      actions.append(item.enabled ? iconButton('停用', 'pause', disable) : iconButton('启用', 'play', enable, 'is-enable'), more);
    }
    function action(label, icon, run) {
      const node = button(label, run);
      node.setAttribute('aria-label', label);
      node.title = label + '「' + item.name + '」';
      node.prepend(svgIcon(icon));
      tools.append(node);
      return node;
    }
    if (needsApproval || pending || denied) action('停用', 'pause', disable);
    else if (item.isolation !== 'blocked' && item.canReload !== false && !issue) action('重载', 'reload', () => manager.reload(item.id));
    if (item.hasPrevious) action('回退', 'rollback', () => manager.rollback(item.id, permissionOptions(manager, '回退版本')));
    const remove = action('卸载', 'trash', () => {
      for (const other of content.querySelectorAll('.plugin-remove:not([hidden])')) other.hidden = true;
      showPermissions(false);
      prompt.hidden = false;
      cancel.focus();
    });
    remove.classList.add('is-destructive');
    if (item.isolation === 'isolated' && item.authorized && typeof manager.revokePermissions === 'function') {
      tools.classList.add('has-revoke');
      revoke = action('撤销授权', 'pause', () => {
        showPermissions(false);
        return manager.revokePermissions(item.id);
      });
      revoke.title = '撤销授权并停用「' + item.name + '」';
      revoke.classList.add('plugin-revoke');
    }
    if ((revoke || isTrustedNative(item)) && editable) {
      tools.classList.add('has-permissions');
      manage = action('权限管理', 'settings', () => showPermissions(!editor || editor.hidden));
      manage.classList.add('plugin-manage-permissions');
      manage.setAttribute('aria-controls', 'plugin-permissions-' + item.id);
      const options = el('div', undefined, 'permission-options');
      options.append(manage);
      if (revoke) options.append(revoke);
      tools.append(options);
      // A change redraws every card. Only reopen the matching version.
      showPermissions(openPermissions.get(item.id) === item.sha256);
      if (editor && !editor.hidden) {
        tools.hidden = false;
        more.setAttribute('aria-expanded', 'true');
      }
    }
    const dismiss = () => { prompt.hidden = true; remove.focus(); };
    const cancel = button('取消', dismiss);
    const confirm = button('确认卸载', () => {
      if (prompt.hidden || !prompt.isConnected || !available(manager) || libraryBusy() || installing.has(item.id)) return;
      dismiss();
      return manager.uninstall(item.id);
    });
    confirm.classList.add('is-destructive');
    confirm.title = '确认卸载「' + item.name + '」';
    cancel.title = '取消卸载';
    const question = '卸载「' + item.name + '」？';
    prompt.setAttribute('role', 'group');
    prompt.setAttribute('aria-label', question);
    const choices = el('div');
    choices.append(cancel, confirm);
    prompt.append(el('strong', question), el('div', '移除插件和回退包，保留设置。'), choices);
    card.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.isComposing || tools.hidden) return;
      event.preventDefault(); event.stopPropagation();
      if (!prompt.hidden) dismiss();
      else if (editor && !editor.hidden) { showPermissions(false); manage.focus(); }
      else { tools.hidden = true; more.setAttribute('aria-expanded', 'false'); more.focus(); }
    });
    if (maintenance || libraryBusy() || installing.has(item.id)) {
      for (const group of [actions, tools, choices]) for (const control of group.querySelectorAll('button')) control.disabled = true;
    }
    bottom.append(actions);
    card.append(bottom, tools, prompt);
  }
  function problem(card, label, message, type = '') {
    const details = el('details', undefined, 'plugin-error' + type), summary = el('summary');
    summary.append(svgIcon('alert'), el('span', label));
    details.append(summary, el('pre', userErrorMessage(message)));
    card.append(details);
  }
  function offerRepair(card, issue, entry) {
    const original = issue.record?.active?.manifest?.version;
    const notice = el('div', undefined, 'plugin-update plugin-repair');
    const version = typeof original === 'string' ? original : '';
    notice.append(el('div', issue.fallback ? `已保留原包${version ? ' ' + version : ''}，暂停自动更新。` : '已保留安装记录，批量更新会跳过此插件。'));
    // A temporary fallback can make an older market build look like an
    // upgrade. Never present a downgrade as a one-click repair.
    let safe = false;
    if (entry && version) {
      try { safe = compareVersions(entry.version, version) >= 0; } catch {}
    }
    if (safe) {
      const repair = button(`重新安装 ${entry.version}`, () => installEntry(entry));
      repair.prepend(svgIcon('reload')); repair.disabled = libraryBusy() || installing.has(entry.id);
      notice.append(repair);
    } else notice.append(el('div', '请刷新重试，或手动选择兼容的插件包。'));
    card.append(notice);
    problem(card, issue.fallback ? '原版本加载失败' : '插件加载异常', issue.message, ' plugin-load-error');
  }
  function pluginCards() {
    const manager = getHandlers().manager;
    const list = [...(manager?.list() || [])].sort(comparePluginOrder);
    const state = currentMarketState();
    const updates = new Map((state.catalog ? findPluginUpdates(list, state.catalog.plugins) : []).map(item => [item.id, item]));
    list.sort((a, b) => Number(updates.get(b.id)?.status === 'update') - Number(updates.get(a.id)?.status === 'update') || comparePluginOrder(a, b));
    content.append(el('h3', '已安装插件'));
    if (manager?.initializing) { content.append(el('p', waitingMessage, 'notice')); return; }
    if (manager?.storageError) {
      const error = el('p', userErrorMessage(manager.storageError), 'notice error');
      error.setAttribute('role', 'alert'); content.append(error); return;
    }
    // A broken installation without a running fallback still needs a row
    // in the error filter. Never render metadata from an unverified package.
    const problems = new Set([...(manager?.loadIssues?.keys() || []), ...(manager?.bundledInstallIssues?.keys() || [])]);
    for (const item of list) problems.delete(item.id);
    for (const id of problems) {
      const issue = manager.loadIssues?.get(id);
      const original = issue?.record?.active?.manifest?.version;
      let entry;
      if (state.catalog && typeof original === 'string') {
        // Use the same stable-release selection as normal updates. Corrupt
        // version metadata must not prevent the rest of the list rendering.
        try { entry = findPluginUpdates([{ id, version: original }], state.catalog.plugins)[0].entry; } catch {}
      }
      const item = { id, name: entry?.name || id, version: '未知', description: issue ? '本机插件未能加载' : '随附插件未能安装' };
      const card = el('section', undefined, 'card plugin-card has-error');
      card.dataset.pluginId = id;
      pluginIdentity(card, item);
      const bottom = el('div', undefined, 'plugin-bottom');
      bottom.append(el('span', issue ? '加载异常' : '安装异常', 'plugin-status is-error'));
      // Only a matching installation record can be removed. A bare load
      // diagnostic or unverified manifest is not an uninstall target.
      if (issue?.record?.id === id && typeof manager.uninstall === 'function') {
        pluginActions(card, bottom, { ...item, isolation: 'blocked' }, manager, issue);
      } else card.append(bottom);
      if (issue) offerRepair(card, issue, entry);
      if (manager.bundledInstallIssues?.has(id)) problem(card, '随附插件安装异常', manager.bundledInstallIssues.get(id));
      renderDependencyPrompt(card, entry || item); markSearchable(card, item); content.append(card);
    }
    if (!list.length && !problems.size) content.append(el('p', '暂无已安装插件。从下方市场安装，或导入插件包文件。', 'muted plugin-library-empty'));
    for (const saved of list) {
      const item = getRuntimePlugin?.(saved) ?? saved;
      const update = updates.get(item.id);
      const maintenance = { updating: '正在更新', waiting: '等待前置更新', restarting: '正在恢复' }[item.maintenance];
      const needsApproval = item.isolation === 'isolated' && item.enabled && !item.active && !item.authorized && typeof manager.revokePermissions === 'function';
      const nativeStatus = nativePermissionStatus(item);
      const failed = !maintenance && !nativeStatus && (!!item.error || (item.enabled && !item.active && !item.runtimePending));
      const issue = !maintenance && manager.loadIssues?.get(item.id);
      const bundled = !maintenance && manager.bundledInstallIssues?.has(item.id);
      const temporary = issue?.fallback && item.active;
      const card = el('section', undefined, `card plugin-card${update?.status === 'update' && !issue ? ' has-update' : ''}${failed || issue ? ' has-error' : ''}`); card.dataset.pluginId = item.id;
      if (maintenance) card.setAttribute('aria-busy', 'true');
      pluginIdentity(card, item, update?.entry?.description, isTrustedNative(item) || typeof manager.revokePermissions === 'function');
      const bottom = el('div', undefined, 'plugin-bottom');
      const status = el('span', maintenance || nativeStatus || (needsApproval ? '待授权' : failed ? '运行异常' : temporary ? '临时运行' : item.active ? '运行中' : item.runtimePending ? '已启用' : '已停用'), `plugin-status ${maintenance ? '' : failed || issue || nativeStatus === '权限不足' ? 'is-error' : nativeStatus ? 'is-pending' : item.active ? 'is-running' : ''}`);
      const missing = nativeStatus && nativeCapabilities[item.permissionDenied || item.permissionPending]?.[0];
      status.title = [status.textContent, missing, item.source].filter(Boolean).join(' · '); bottom.append(status);
      if (update && update.status !== 'update' && !failed && !nativeStatus && !issue) {
        const label = update.status === 'current' ? '已是市场最新正式版' : update.status === 'newer' ? `当前版本高于市场正式版 ${update.entry.version}` : '市场暂无此插件的正式版';
        const marker = el('span', undefined, 'plugin-current'); marker.title = label; marker.setAttribute('aria-label', label);
        marker.append(svgIcon(update.status === 'current' ? 'check' : 'info'), el('span', label, 'sr-only')); bottom.append(marker);
      }
      pluginActions(card, bottom, item, manager, issue, maintenance, needsApproval, nativeStatus);
      if (failed && needsApproval) problem(card, '需要重新授权', item.error || '授权后才能运行此版本，也可在更多操作中停用。');
      else if (failed) problem(card, '插件运行异常', item.error || '插件未能激活，请尝试重载。');
      if (bundled) {
        card.classList.add('has-error');
        problem(card, '随附插件安装异常', manager.bundledInstallIssues.get(item.id), ' plugin-bundle-error');
      }
      if (issue) offerRepair(card, issue, update?.entry);
      else if (update?.status === 'update') {
        const notice = el('div', undefined, 'plugin-update'), info = el('div', undefined, 'plugin-update-info');
        info.append(svgIcon('update'), el('span', `发现更新：${item.version} → ${update.entry.version}`));
        if (item.rolledBack) notice.append(el('small', '已回退，仅手动更新。', 'muted'));
        const upgrade = button(`更新至 ${update.entry.version}`, () => installEntry(update.entry, true)); upgrade.prepend(svgIcon('update')); upgrade.disabled = libraryBusy() || installing.has(item.id) || !!maintenance;
        notice.append(info, ...releaseNotesBlock(update.entry, true), upgrade); card.append(notice);
      }
      else card.append(...releaseNotesBlock(item));
      renderDependencyPrompt(card, update?.entry || item); markSearchable(card, item); content.append(card);
    }
  }
  async function installEntry(entry, updateOnly = false, confirmed = false) {
    const client = getHandlers().market(), manager = getHandlers().manager;
    if (scope.closed || !client || !available(manager) || libraryBusy() || installing.has(entry.id)) return;
    const list = manager.list();
    const expectedVersion = list.find(item => item.id === entry.id)?.version ?? null;
    const catalog = currentMarketState().catalog?.plugins || [];
    let dependencies;
    try { dependencies = planDependencies(entry, list, catalog); }
    catch (error) { dependencyPrompts.set(entry.id, { entry, error: userErrorMessage(error), updateOnly }); render(); return; }
    const previous = dependencyPrompts.get(entry.id);
    const signature = JSON.stringify([expectedVersion, ...[entry, ...dependencies].map(item => [item.id, item.version, item.sha256])]);
    if (dependencies.length && (!confirmed || previous?.signature !== signature || previous?.client !== client)) {
      dependencyPrompts.set(entry.id, { entry, dependencies, signature, client, updateOnly }); render(); return;
    }
    dependencyPrompts.delete(entry.id);
    const locked = [entry.id, ...dependencies.map(item => item.id)];
    if (locked.some(id => installing.has(id))) throw new Error('前置插件正在安装，请稍后重试。');
    for (const id of locked) installing.add(id);
    render();
    try {
      for (const dependency of dependencies) {
        if (scope.closed) return;
        checkLibrary(manager, client);
        if (manager.list().some(item => item.id === dependency.id)) continue;
        const dependencyPackage = await client.getPackage(dependency);
        if (scope.closed) return;
        checkLibrary(manager, client);
        const current = manager.list();
        if (current.some(item => item.id === dependency.id)) continue;
        requireReady(dependency, current, catalog);
        await manager.install(dependencyPackage, { expectedVersion: null, ...permissionOptions(manager, '安装前置', client) });
      }
      // Recheck disabled/failed prerequisites after asynchronous installs.
      if (scope.closed) return;
      checkLibrary(manager, client);
      requireReady(entry, manager.list(), catalog);
      const pkg = await client.getPackage(entry);
      if (scope.closed) return;
      checkLibrary(manager, client);
      const current = manager.list();
      assertInstallVersion(current.find(item => item.id === entry.id)?.version, entry.version, { expectedVersion, updateOnly });
      requireReady(entry, current, catalog);
      await manager.install(pkg, { updateOnly, expectedVersion, ...permissionOptions(manager, updateOnly ? '市场更新' : '市场安装', client) });
      if (!scope.closed && available(manager)) notify(`${entry.name} ${entry.version} 已安装`);
    } catch (error) {
      if (!scope.closed) dependencyPrompts.set(entry.id, { entry, error: userErrorMessage(error), updateOnly });
      throw error;
    } finally { for (const id of locked) installing.delete(id); if (!scope.closed) render(); }
  }
  function renderDependencyPrompt(card, entry) {
    const prompt = dependencyPrompts.get(entry.id);
    if (!prompt || prompt.entry.version !== entry.version) return;
    const box = el('div', undefined, 'plugin-update'); box.dataset.dependencyPrompt = entry.id;
    box.setAttribute('role', 'status');
    const message = el('div', (prompt.error ? userErrorMessage(prompt.error) : '') || '需要先安装并启用：' + prompt.dependencies.map(item => `${item.name} ${item.version}`).join('、') + '。是否继续？');
    message.style.overflowWrap = 'anywhere'; box.append(message);
    if (!prompt.error) {
      const confirm = button('安装前置并继续', () => installEntry(entry, prompt.updateOnly, true));
      confirm.disabled = libraryBusy() || installing.has(entry.id);
      box.append(confirm);
    }
    box.append(button(prompt.error ? '关闭提示' : '取消', () => { dependencyPrompts.delete(entry.id); render(); }));
    card.append(box);
  }
  // A core notice can arrive even when none of the catalog routes work.
  // Never use this text as a plugin manifest or as an installation proof.
  function checkCore(state, reuse) {
    if (!state.client?.checkCore || state.checkingCore) return;
    state.checkingCore = true;
    state.client.checkCore({ reuse }).catch(() => undefined).then(version => {
      state.checkingCore = false;
      if (scope.closed || state !== currentMarketState()) return;
      state.coreHint = version;
      render();
    });
  }
  if (doc.defaultView) scope.listen(doc.defaultView, 'online', () => {
    const state = currentMarketState();
    if (state.client?.checkCore && state.error && !state.loading) void fetchCatalog();
  });
  async function fetchCatalog({ reuse = false } = {}) {
    const state = currentMarketState();
    if (!state.client) return;
    if (state.loading) return state.loading;
    if (reuse && state.catalog) return state.catalog;
    checkCore(state, reuse);
    const request = ++marketRequest;
    state.error = '';
    state.loading = (async () => {
      try {
        const catalog = await Promise.resolve().then(() => state.client.getCatalog());
        if (scope.closed || request !== marketRequest || getHandlers().market() !== state.client) return;
        state.catalog = catalog; state.checkedAt = new Date();
        return catalog;
      } catch (e) {
        if (scope.closed || request !== marketRequest || getHandlers().market() !== state.client) return;
        state.catalog = null; state.checkedAt = null; state.error = userErrorMessage(e);
      } finally {
        state.loading = null;
        if (!scope.closed && request === marketRequest) render();
      }
    })();
    render();
    return state.loading;
  }
  async function updateAllPlugins(startupCatalog) {
    const manager = getHandlers().manager, state = currentMarketState();
    if (scope.closed || !state.client || manager.initializing || manager.storageError || libraryBusy() || installing.size) return;
    const startup = !!startupCatalog;
    bulkBusy = true; bulkStatus = '正在检测插件更新…'; bulkFailures = []; render();
    const checkCurrent = () => {
      if (scope.closed) throw new Error('插件更新已取消。');
      checkLibrary(manager, state.client);
      if (startup && settings.get(autoUpdateKey, true) !== true) throw new Error('已关闭自动更新，尚未替换的插件保留原版本。');
    };
    try {
      const catalog = startupCatalog || await fetchCatalog();
      checkCurrent();
      if (!catalog) throw new Error(state.error || '未能读取插件市场目录。');
      const result = await updateInstalledPlugins({ manager, client: state.client, catalog: catalog.plugins, checkCurrent, startup, activity,
        ...(!startup && permissionOptions(manager, '一键更新插件', state.client)),
        onWaiting(count) {
          const message = `${count} 个插件使用中，操作结束后自动更新。`;
          if (bulkStatus !== message) { bulkStatus = message; render(); }
        },
        onProgress(index, total, name) { bulkStatus = `正在更新 ${index}/${total} · ${name}`; render(); },
      });
      bulkFailures = result.failures;
      bulkStatus = result.updated || bulkFailures.length
        ? `已更新 ${result.updated} 个插件${bulkFailures.length ? `，${bulkFailures.length} 个待处理` : ''}`
        : startup ? '' : '没有可更新的插件';
      if (!startup && manager.loadIssues?.size) bulkStatus += `。已跳过 ${manager.loadIssues.size} 个加载异常的插件。`;
    } catch (error) { bulkStatus = startup && state.error ? '' : userErrorMessage(error); }
    finally { bulkBusy = false; if (!scope.closed) render(); }
  }
  function markSearchable(card, item) {
    card.dataset.searchId = item.id;
    card.dataset.searchText = searchText(item.name, item.id, item.description, authorOf(item));
  }
  function filterPlugins() {
    const onlyUninstalled = settings.get('marketOnlyUninstalled', true) === true;
    const terms = searchWords(pluginSearch);
    const cards = [...content.querySelectorAll('[data-search-text]')];
    for (const card of cards) {
      const matches = marketPluginId ? card.dataset.searchId === marketPluginId : matchesPlugin(card.dataset.searchText, terms, card.dataset.searchId);
      const installed = !marketPluginId && onlyUninstalled && card.dataset.catalogInstalled === 'true';
      card.toggleAttribute('data-market-excluded', matches && installed);
      card.hidden = !matches || installed;
      if (card.hidden) {
        const prompt = card.querySelector('.plugin-remove');
        if (prompt) prompt.hidden = true;
      }
    }
    const empty = content.querySelector('.plugin-search-empty');
    if (empty) empty.hidden = !pluginSearch.trim() || cards.some(card => !card.hidden);
    const filter = content.querySelector('[data-market-list-filter]');
    if (filter) filter.hidden = !!marketPluginId;
    const missing = content.querySelector('[data-market-target-missing]');
    if (missing) missing.hidden = !marketPluginId;
  }
  function updateControls() {
    const state = currentMarketState();
    const actions = el('div', undefined, 'actions market-update-actions');
    const update = button(bulkBusy ? '正在更新插件…' : '一键更新插件', () => updateAllPlugins());
    update.prepend(svgIcon('update'));
    if (bulkBusy) update.setAttribute('aria-busy', 'true');
    update.disabled = !!getHandlers().manager?.initializing || !state.client || libraryBusy() || !!installing.size;
    const check = button(state.loading ? '正在检测更新…' : '检测插件更新', () => fetchCatalog()); check.disabled = !state.client || !!state.loading || bulkBusy;
    if (state.loading) check.setAttribute('aria-busy', 'true');
    actions.append(update, check); content.append(actions);
    const autoRow = el('label', undefined, 'row market-auto-update');
    const auto = styleSwitch(el('input')); auto.type = 'checkbox'; auto.checked = settings.get(autoUpdateKey, true) === true;
    auto.addEventListener('change', () => settings.set(autoUpdateKey, auto.checked));
    autoRow.append(el('span', '启动时自动更新插件'), auto); content.append(autoRow);
    const manager = getHandlers().manager;
    if (showTrustedSetting && typeof manager?.setTrustedAutoAllow === 'function') content.append(trustedPermissionSetting({ el, manager, notify }));
    if (bulkStatus) {
      const status = el('div', bulkStatus, 'notice'); status.setAttribute('role', 'status'); content.append(status);
    }
    if (bulkFailures.length) {
      const details = el('details', undefined, 'plugin-error');
      details.append(el('summary', '查看未更新的插件'), el('pre', bulkFailures.map(({ entry, error }) => `${entry.name} · ${userErrorMessage(error)}`).join('\n')));
      content.append(details);
    }
    const search = el('input', undefined, 'plugin-search'); search.type = 'search'; search.placeholder = '搜索插件名称、简介或 ID'; search.setAttribute('aria-label', '搜索插件'); search.value = pluginSearch;
    search.addEventListener('input', () => { marketPluginId = ''; pluginSearch = search.value; filterPlugins(); }); content.append(search);
    const empty = el('div', '没有匹配的插件', 'notice plugin-search-empty'); empty.setAttribute('role', 'status'); empty.hidden = true; content.append(empty);
    if (!state.client) content.append(el('div', '市场连接已关闭，可在设置中选择本机或自定义地址。', 'notice market-check-note'));
    else if (state.error) content.append(el('div', `检测失败：${state.error}`, 'notice error'));
    else if (state.loading) content.append(el('div', '正在读取插件目录…', 'notice market-check-note'));
    else if (state.catalog) {
      const results = findPluginUpdates(getHandlers().manager.list(), state.catalog.plugins);
      const issues = getHandlers().manager.loadIssues;
      const count = results.filter(item => item.status === 'update' && !issues?.has(item.id)).length;
      const hint = count ? `${count} 个插件可更新` : issues?.size ? `${issues.size} 个插件加载异常` : '未发现可更新的正式版';
      const summary = el('div', undefined, `notice update-summary${count ? ' has-update' : ''}`);
      const checkedAt = el('time', '上次检测 ' + state.checkedAt.toLocaleTimeString());
      checkedAt.dateTime = state.checkedAt.toISOString();
      summary.append(checkedAt, el('span', ' · ' + hint + (results.some(item => item.status === 'unavailable') ? '（部分插件暂无正式版）' : '')));
      content.append(summary);
    } else content.append(el('div', '点击检测，比较已安装插件与市场最新版本。', 'notice market-check-note'));
  }
  function catalogCards(container) {
    const state = currentMarketState();
    // An unrequested or offline catalog and a successfully loaded empty one
    // are different. Installed-only filtering must not change this total.
    container.dataset.marketCatalog = !state.client ? 'offline' : state.loading ? 'loading' : state.error ? 'error' : state.catalog ? 'ready' : 'idle';
    if (!state.client) { container.append(el('div', '离线时已安装插件照常运行，可导入本地插件包。', 'notice')); return; }
    if (state.loading) { container.append(el('div', '正在读取插件目录…', 'notice')); return; }
    if (state.error) { container.append(el('div', DEVELOPMENT ? '请检查目录地址、网络与跨域权限。' : '请检查网络后重试，已安装插件可继续使用。', 'muted')); return; }
    if (!state.catalog) { container.append(el('div', '点击连接后读取静态目录。目录离线不会停止已安装插件。', 'notice')); return; }
    const onlyUninstalled = settings.get('marketOnlyUninstalled', true) === true;
    const installed = new Map((getHandlers().manager?.list() || []).map(item => [item.id, item]));
    const loadIssues = getHandlers().manager?.loadIssues, bundleIssues = getHandlers().manager?.bundledInstallIssues;
    const filter = el('label', undefined, 'row');
    filter.dataset.marketListFilter = '';
    const toggle = styleSwitch(el('input')); toggle.type = 'checkbox'; toggle.checked = onlyUninstalled;
    toggle.addEventListener('change', () => { settings.set('marketOnlyUninstalled', toggle.checked, true); render(); });
    filter.append(el('span', '只显示未安装'), toggle);
    container.append(filter);
    const count = state.catalog.plugins.filter(entry => !onlyUninstalled || (!installed.has(entry.id) && !loadIssues?.has(entry.id))).length;
    container.append(el('div', `${count} 个${onlyUninstalled ? '未安装' : '可用'}发布包`, 'muted plugin-catalog-count'));
    if (!count && !marketPluginId) container.append(el('div', state.catalog.plugins.length ? '目录中的插件均已安装' : '目录中尚无发布包', 'notice plugin-catalog-empty'));
    if (marketPluginId && !state.catalog.plugins.some(entry => entry.id === marketPluginId)) {
      const missing = el('div', '当前市场暂无此插件。', 'notice'); missing.dataset.marketTargetMissing = ''; container.append(missing);
    }

    for (const entry of [...state.catalog.plugins].sort(comparePluginOrder)) {
      const card = el('section', undefined, 'card plugin-card'); pluginIdentity(card, entry);
      card.dataset.catalogKey = JSON.stringify([entry.id, entry.version]);
      const current = installed.get(entry.id), same = current?.version === entry.version;
      const unavailable = loadIssues?.has(entry.id) || bundleIssues?.has(entry.id) || (!!current?.error && !current.maintenance);
      card.dataset.catalogInstalled = String(!!current || !!unavailable);
      const bottom = el('div', undefined, 'plugin-bottom');
      const status = el('span', unavailable ? '安装或加载异常' : current ? `已安装${same ? '此版本' : ' ' + current.version}` : '未安装', 'plugin-status' + (unavailable ? ' is-error' : ''));
      status.title = status.textContent; status.style.whiteSpace = 'normal'; bottom.append(status);
      const busy = installing.has(entry.id);
      if (same && !unavailable && !busy) card.dataset.marketCurrent = '';
      const install = button(busy ? '正在安装…' : same && !unavailable ? '已安装' : current || unavailable ? '重新安装' : '安装此版本', () => installEntry(entry));
      install.disabled = !!getHandlers().manager?.initializing || libraryBusy() || busy || (same && !unavailable); install.style.marginLeft = 'auto'; install.style.flexShrink = '0';
      if (busy) card.setAttribute('aria-busy', 'true');
      bottom.append(install); card.append(bottom, ...releaseNotesBlock(entry)); renderDependencyPrompt(card, entry); markSearchable(card, entry); container.append(card);
    }
  }
  async function completeOfficialPlugins() {
    const client = getHandlers().market(), manager = getHandlers().manager;
    if (scope.closed || !client || !available(manager) || libraryBusy() || installing.size) return;
    officialBusy = true; officialStatus = '正在准备官方插件套装…'; render();
    let completed = 0;
    try {
      const catalog = await fetchCatalog();
      if (scope.closed) return;
      checkLibrary(manager, client);
      if (!catalog) throw new Error(currentMarketState().error || '未能读取插件市场目录。');
      const installed = manager.list();
      const saved = [...(manager.loadIssues?.keys() || [])].filter(id => !installed.some(item => item.id === id));
      const { packages: plan, pending } = planOfficialPlugins([...installed, ...saved.map(id => ({ id, name: id, enabled: false, active: false }))], catalog.plugins, catalog.core?.version);
      let ahead;
      for (const entry of plan) {
        if (scope.closed) return;
        checkLibrary(manager, client);
        if (manager.list().some(item => item.id === entry.id)) continue;
        officialStatus = `正在安装 ${completed + 1}/${plan.length}：${entry.name}`; render();
        requireReady(entry, manager.list(), catalog.plugins);
        let pkg;
        if (!(typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__) && client.accelerated?.()) {
          const currentDownload = ahead?.entry === entry ? ahead.download : client.getPackage(entry);
          const next = plan[plan.indexOf(entry) + 1];
          ahead = null;
          if (next && !manager.list().some(item => item.id === next.id)) {
            const download = client.getPackage(next);
            // A failed prerequisite can end this batch before the next await.
            download.catch(() => {});
            ahead = { entry: next, download };
          }
          pkg = await currentDownload;
        } else pkg = await client.getPackage(entry);
        if (scope.closed) return;
        checkLibrary(manager, client);
        const current = manager.list();
        if (current.some(item => item.id === entry.id)) continue;
        requireReady(entry, current, catalog.plugins);
        await manager.install(pkg, { expectedVersion: null, ...permissionOptions(manager, '市场补装', client) }); completed++;
      }
      officialStatus = pending.length ? `已补齐 ${completed} 个官方插件；市场尚未同步 ${pending.length} 个新上架插件，请稍后刷新再试。`
        : completed ? `已补齐 ${completed} 个官方插件` : '官方插件已齐全';
    } catch (error) { officialStatus = `已安装 ${completed} 个，补齐未完成：${userErrorMessage(error)}`; }
    finally { officialBusy = false; if (!scope.closed) render(); }
  }
  async function importFile(file, manager) {
    if (!file || scope.closed) return;
    if (libraryBusy() || installing.size) return notify('请等待当前插件操作完成。');
    const versions = new Map(manager.list().map(item => [item.id, item.version]));
    importing = true;
    try {
      render();
      const text = await file.text();
      if (scope.closed) return;
      if (!available(manager)) throw new Error('插件库状态已改变，请重新导入。');
      const pkg = JSON.parse(text);
      await manager.install(pkg, { fromFile: true, expectedVersion: versions.get(pkg?.manifest?.id) ?? null, ...permissionOptions(manager, '导入文件') });
      if (!scope.closed && available(manager)) notify('插件包已安装');
    } catch (error) {
      if (!scope.closed) notify(userErrorMessage(error));
    } finally {
      importing = false;
      if (!scope.closed) render();
    }
  }
  function renderMarket() {
    const manager = getHandlers().manager;
    const waiting = !!manager?.initializing;
    if (manager?.storageError || (waiting && !browseWhileLoading)) { pluginCards(); return; }
    const pack = el('section', undefined, 'card');
    pack.append(el('strong', '官方插件套装'), el('div', `一键补齐 ${officialPluginIds.length} 个官方插件；保留已有版本、设置和停用状态。`, 'notice'));
    if (waiting) {
      const status = el('div', waitingMessage, 'notice');
      status.setAttribute('role', 'status'); pack.append(status);
    }
    const packActions = el('div', undefined, 'actions market-install-actions');
    const complete = button(officialBusy ? '正在补齐…' : '一键补齐官方插件', completeOfficialPlugins);
    if (officialBusy) complete.setAttribute('aria-busy', 'true');
    complete.className = 'market-official-action';
    complete.disabled = waiting || libraryBusy() || !!installing.size || !currentMarketState().client;
    packActions.append(complete);
    pack.append(packActions); if (officialStatus) { const status = el('div', officialStatus, 'notice'); status.setAttribute('role', 'status'); pack.append(status); } content.append(pack);
    updateControls();
    if (!waiting) pluginCards();
    content.append(el('h3', '插件目录'));
    const catalog = el('div'); const actions = el('div', undefined, 'actions market-install-actions');
    const refresh = button('连接 / 刷新市场', () => fetchCatalog()); refresh.disabled = bulkBusy || !currentMarketState().client || !!currentMarketState().loading;
    const importPackage = button(importing ? '正在导入…' : '导入插件包', () => {
      const file = doc.createElement('input'); file.type = 'file'; file.accept = '.json';
      file.onchange = () => importFile(file.files[0], manager);
      file.click();
    });
    importPackage.disabled = waiting || libraryBusy() || !!installing.size;
    actions.append(refresh, importPackage);
    if (getHandlers().manager?.builtins?.has('cards') && !getHandlers().manager.list().some(p => p.id === 'cards')) {
      const restore = button('恢复内置卡牌', () => getHandlers().manager.restoreBuiltin('cards')); restore.disabled = libraryBusy() || installing.has('cards'); actions.append(restore);
    }
    if (DEVELOPMENT) content.append(el('div', getHandlers().market?.()?.baseUrl || '离线 · 未连接市场', 'muted market-directory-source'));
    else if (getHandlers().market?.()) content.append(el('div', '下载来源：' + marketServerLabel(getHandlers().market().baseUrl), 'muted'));
    content.append(actions, catalog);
    catalogCards(catalog);
  }
  return { currentMarketState, fetchCatalog, filterPlugins, pluginIdentity, renderMarket,
    selectPlugin(id) { marketPluginId = pluginSearch = id; },
    isSelected(id) { return marketPluginId === id; },
    start() {
      if (startupCheck) return startupCheck;
      activity ??= observeActivity();
      startupCheck = (async () => {
        const state = currentMarketState();
        const catalog = await fetchCatalog({ reuse: true });
        const manager = getHandlers().manager;
        if (catalog && state === currentMarketState() && settings.get(autoUpdateKey, true) === true && manager.list().length) {
          return updateAllPlugins(catalog);
        }
        return catalog;
      })().finally(() => {
        activity.dispose();
        activity = startupCheck = undefined;
      });
      return startupCheck;
    },
  };
}
