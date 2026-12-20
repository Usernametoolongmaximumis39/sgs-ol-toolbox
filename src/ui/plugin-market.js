import { marketServerLabel, userErrorMessage } from '../core/market-display.js';
import { officialPluginIds, planOfficialPlugins } from '../market/official.js';
import { DEVELOPMENT } from '../core/distribution.js';
import { planDependencies } from '../market/dependencies.js';
import { assertInstallVersion, findPluginUpdates } from '../market/updates.js';
import { updateInstalledPlugins } from '../market/bulk-updates.js';
import { comparePluginOrder } from '../core/plugin-contract.js';
import { helpTip, styleSwitch } from './controls.js';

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
.plugin-search:focus{border-color:var(--sgs-accent);box-shadow:inset 2px 0 var(--sgs-accent)}
`;

export function createPluginMarket({ doc, content, settings, scope, getHandlers, render, notify, el, button, svgIcon, iconButton, getRuntimePlugin,
  browseWhileLoading = false, waitingMessage = '正在读取已安装插件…' }) {
  let pluginSearch = '', marketPluginId = '';
  let officialBusy = false, officialStatus = '';
  let bulkBusy = false, bulkStatus = '', bulkFailures = [];
  let importing = false;
  const libraryBusy = () => bulkBusy || officialBusy || importing;
  const autoUpdateKey = 'marketAutoUpdate';
  let marketState = {}; let marketRequest = 0; const installing = new Set(); const dependencyPrompts = new Map();
  function currentMarketState() {
    const client = getHandlers().market?.();
    if (marketState.client !== client) { marketRequest++; marketState = { client }; dependencyPrompts.clear(); }
    return marketState;
  }
  const available = manager => manager && manager === getHandlers().manager && !manager.initializing && !manager.storageError;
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
  function pluginIdentity(card, item, fallbackDescription) {
    const heading = el('div', undefined, 'plugin-heading'), symbol = el('div', undefined, 'plugin-symbol');
    symbol.append(svgIcon(item.icon || 'package'));
    const name = el('strong', item.name, 'plugin-name'); name.title = item.name;
    const version = el('span', item.version, 'plugin-version');
    version.title = item.version;
    heading.append(symbol, name, version);
    const description = el('div', item.description || fallbackDescription || '此插件暂未提供简介', 'plugin-description'); description.title = description.textContent;
    heading.append(helpTip(doc, `${item.name} · ${item.version}\n${description.textContent}`, `${item.name}简介`));
    card.append(heading, description);
    if (item.dependencies?.length) {
      const installed = getHandlers().manager?.list() || [];
      const label = '前置：' + item.dependencies.map(id => installed.find(p => p.id === id)?.name || currentMarketState().catalog?.plugins.find(p => p.id === id)?.name || id).join('、');
      const dependency = el('div', label, 'plugin-prerequisites'); dependency.title = label; card.append(dependency);
    }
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
    if (manager?.loadIssues?.size) {
      const details = el('details', undefined, 'plugin-error'), summary = el('summary');
      summary.append(svgIcon('alert'), el('span', `${manager.loadIssues.size} 个插件加载异常`));
      const errors = [...manager.loadIssues].map(([id, issue]) => `${id}：${userErrorMessage(issue.message)}`);
      details.append(summary, el('pre', errors.join('\n')));
      content.append(details, el('p', '已保留安装记录。请刷新游戏重试。', 'notice'));
    } else if (!list.length) content.append(el('p', '暂无已安装插件。从下方市场安装，或导入插件包文件。', 'muted'));
    for (const saved of list) {
      const item = getRuntimePlugin?.(saved) ?? saved;
      const update = updates.get(item.id);
      const maintenance = { updating: '正在更新', waiting: '等待前置更新', restarting: '正在恢复' }[item.maintenance];
      const failed = !maintenance && (!!item.error || (item.enabled && !item.active && !item.runtimePending));
      const card = el('section', undefined, `card plugin-card${update?.status === 'update' ? ' has-update' : ''}${failed ? ' has-error' : ''}`); card.dataset.pluginId = item.id;
      if (maintenance) card.setAttribute('aria-busy', 'true');
      pluginIdentity(card, item, update?.entry?.description);
      const bottom = el('div', undefined, 'plugin-bottom');
      const status = el('span', maintenance || (failed ? '运行异常' : item.active ? '运行中' : item.runtimePending ? '已启用' : '已停用'), `plugin-status ${maintenance ? '' : failed ? 'is-error' : item.active ? 'is-running' : ''}`);
      status.title = `${status.textContent} · ${item.source}`; bottom.append(status);
      if (update && update.status !== 'update' && !failed) {
        const label = update.status === 'current' ? '已是市场最新正式版' : update.status === 'newer' ? `当前版本高于市场正式版 ${update.entry.version}` : '市场暂无此插件的正式版';
        const marker = el('span', undefined, 'plugin-current'); marker.title = label; marker.setAttribute('aria-label', label);
        marker.append(svgIcon(update.status === 'current' ? 'check' : 'info'), el('span', label, 'sr-only')); bottom.append(marker);
      }
      const actions = el('div', undefined, 'plugin-tools');
      actions.append(iconButton(item.enabled ? '停用' : '启用', item.enabled ? 'pause' : 'play', () => getHandlers().manager.enable(item.id, !item.enabled), item.enabled ? '' : 'is-enable'));
      if (item.canReload !== false) actions.append(iconButton('重载', 'reload', () => getHandlers().manager.reload(item.id)));
      if (item.hasPrevious) actions.append(iconButton('回退', 'rollback', () => getHandlers().manager.rollback(item.id)));
      actions.append(iconButton('卸载', 'trash', () => getHandlers().manager.uninstall(item.id), 'is-destructive'));
      if (maintenance || libraryBusy() || installing.has(item.id)) for (const action of actions.children) action.disabled = true;
      bottom.append(actions); card.append(bottom);
      if (failed) {
        const details = el('details', undefined, 'plugin-error'), summary = el('summary');
        summary.append(svgIcon('alert'), el('span', '插件运行异常')); details.append(summary, el('pre', userErrorMessage(item.error || '插件未能激活，请尝试重载。'))); card.append(details);
      }
      if (update?.status === 'update') {
        const notice = el('div', undefined, 'plugin-update'), info = el('div', undefined, 'plugin-update-info');
        info.append(svgIcon('update'), el('span', `发现更新：${item.version} → ${update.entry.version}`));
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
        await manager.install(dependencyPackage, { expectedVersion: null });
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
      await manager.install(pkg, { updateOnly, expectedVersion });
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
    };
    try {
      const catalog = startupCatalog || await fetchCatalog();
      checkCurrent();
      if (!catalog) throw new Error(state.error || '未能读取插件市场目录。');
      const result = await updateInstalledPlugins({ manager, client: state.client, catalog: catalog.plugins, checkCurrent,
        onProgress(index, total, name) { bulkStatus = `正在更新 ${index}/${total} · ${name}`; render(); },
      });
      bulkFailures = result.failures;
      bulkStatus = result.updated || bulkFailures.length
        ? `已更新 ${result.updated} 个插件${bulkFailures.length ? `，${bulkFailures.length} 个待处理` : ''}`
        : startup ? '' : '没有可更新的插件';
    } catch (error) { bulkStatus = startup && state.error ? '' : userErrorMessage(error); }
    finally { bulkBusy = false; if (!scope.closed) render(); }
  }
  function markSearchable(card, item) {
    card.dataset.searchId = item.id;
    card.dataset.searchText = [item.name, item.id, item.description].filter(Boolean).join(' ').toLocaleLowerCase();
  }
  function filterPlugins() {
    const onlyUninstalled = settings.get('marketOnlyUninstalled', true) === true;
    const terms = pluginSearch.trim().toLocaleLowerCase().split(/\s+/);
    const cards = [...content.querySelectorAll('[data-search-text]')];
    for (const card of cards) card.hidden = marketPluginId ? card.dataset.searchId !== marketPluginId
      : (onlyUninstalled && card.dataset.catalogInstalled === 'true') || !terms.every(term => card.dataset.searchText.includes(term));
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
    update.disabled = !!getHandlers().manager?.initializing || !state.client || libraryBusy() || !!installing.size;
    const check = button(state.loading ? '正在检测更新…' : '检测插件更新', () => fetchCatalog()); check.disabled = !state.client || !!state.loading || bulkBusy;
    actions.append(update, check); content.append(actions);
    const autoRow = el('label', undefined, 'row market-auto-update');
    const auto = styleSwitch(el('input')); auto.type = 'checkbox'; auto.checked = settings.get(autoUpdateKey, true) === true;
    auto.addEventListener('change', () => settings.set(autoUpdateKey, auto.checked));
    autoRow.append(el('span', '启动时自动更新插件'), auto); content.append(autoRow);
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
    if (!state.client) content.append(el('div', '市场连接已关闭，可在设置中选择本机或自定义地址。', 'notice'));
    else if (state.error) content.append(el('div', `检测失败：${state.error}`, 'notice error'));
    else if (state.catalog) {
      const results = findPluginUpdates(getHandlers().manager.list(), state.catalog.plugins);
      const count = results.filter(item => item.status === 'update').length;
      content.append(el('div', `上次检测 ${state.checkedAt.toLocaleTimeString()} · ${count ? `${count} 个插件可更新` : '未发现可更新的正式版'}${results.some(item => item.status === 'unavailable') ? '（部分插件暂无正式版）' : ''}`, `notice update-summary${count ? ' has-update' : ''}`));
    } else content.append(el('div', '点击检测，比较已安装插件与市场最新版本。', 'notice'));
  }
  function catalogCards(container) {
    const state = currentMarketState();
    if (!state.client) { container.append(el('div', '离线模式：可导入插件包文件，已安装插件照常运行。', 'notice')); return; }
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
    container.append(el('div', `${count} 个${onlyUninstalled ? '未安装' : '可用'}发布包`, 'muted'));
    if (!count && !marketPluginId) container.append(el('div', '目录中的插件均已安装', 'notice'));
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
      const status = el('span', unavailable ? '安装或加载异常' : current ? `已安装${same ? '此版本' : ' ' + current.version}` : '未安装', 'plugin-status');
      status.title = status.textContent; status.style.whiteSpace = 'normal'; bottom.append(status);
      const busy = installing.has(entry.id);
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
      for (const entry of plan) {
        if (scope.closed) return;
        checkLibrary(manager, client);
        if (manager.list().some(item => item.id === entry.id)) continue;
        officialStatus = `正在安装 ${completed + 1}/${plan.length}：${entry.name}`; render();
        requireReady(entry, manager.list(), catalog.plugins);
        const pkg = await client.getPackage(entry);
        if (scope.closed) return;
        checkLibrary(manager, client);
        const current = manager.list();
        if (current.some(item => item.id === entry.id)) continue;
        requireReady(entry, current, catalog.plugins);
        await manager.install(pkg, { expectedVersion: null }); completed++;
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
      await manager.install(pkg, { expectedVersion: versions.get(pkg?.manifest?.id) ?? null });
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
    if (DEVELOPMENT) content.append(el('div', getHandlers().market?.()?.baseUrl || '离线 · 未连接市场', 'muted'));
    else if (getHandlers().market?.()) content.append(el('div', '下载来源：' + marketServerLabel(getHandlers().market().baseUrl), 'muted'));
    content.append(actions, catalog);
    catalogCards(catalog);
  }
  return { currentMarketState, fetchCatalog, filterPlugins, pluginIdentity, renderMarket,
    selectPlugin(id) { marketPluginId = pluginSearch = id; },
    isSelected(id) { return marketPluginId === id; },
    async start() {
      const state = currentMarketState();
      const catalog = await fetchCatalog({ reuse: true });
      const manager = getHandlers().manager;
      if (catalog && state === currentMarketState() && settings.get(autoUpdateKey, true) === true && manager.list().length) {
        return updateAllPlugins(catalog);
      }
      return catalog;
    },
  };
}
