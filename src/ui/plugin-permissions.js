import { isolatedCapabilities, usesRuntimePermissions, validPluginPermissions } from '../shared/plugin-permissions.js';
import { officialPermissionGuide } from '../shared/official-permission-guide.js';
import { nativeCapabilities, nativePermissionsFor, nativeTiming } from '../shared/native-permissions.js';
import { userErrorMessage } from '../core/market-display.js';
import { styleSwitch } from './controls.js';

// The catalog can describe requested capabilities. Only the active manager
// knows which package is running, or whether the user approved that package.
const capabilities = new Map(Object.entries(isolatedCapabilities));

const PERMISSION_MANAGEMENT_STYLES = `
.trusted-permissions{font-size:var(--sm,11px);line-height:1.6;color:var(--sgs-muted);overflow-wrap:anywhere}
.trusted-permissions label.row{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:4px 0;color:var(--sgs-text);font-size:var(--md,12px)}
.trusted-permissions .row input.sgs-switch{flex:none;margin:0}
.trusted-permissions details{margin-top:4px}
.trusted-permissions summary{cursor:pointer;color:var(--sgs-accent);padding-block:6px}
.trusted-permissions summary:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:1px;border-radius:4px}
.trusted-permissions details>strong{display:block;font-size:var(--md,12px);color:var(--sgs-text);margin-top:5px}
.trusted-permissions .permission-list>div{padding-block:5px;border-bottom:1px solid var(--sgs-border)}
.trusted-permissions .permission-list strong{color:var(--sgs-text);font-weight:500;margin-right:6px;white-space:nowrap}
.trusted-permissions .permission-list{margin-bottom:9px}
.trusted-permissions .official-access{padding-block:7px;border-bottom:1px solid var(--sgs-border);text-wrap:pretty}
.trusted-permissions .official-access b{color:var(--sgs-text);font-weight:500}
.trusted-permissions .official-access span{display:inline-block;white-space:nowrap;margin-right:5px}
.trusted-permissions .official-access .optional{color:var(--sgs-accent)}
.plugin-permission-line{font-size:var(--sm,11px);line-height:1.65;color:var(--sgs-muted);overflow-wrap:anywhere;margin-top:3px}
.plugin-permission-line strong{display:block;font-weight:500;color:var(--sgs-accent)}
.plugin-permission-line span{display:inline-block;white-space:nowrap}
.content .plugin-card .plugin-status.is-pending{color:var(--sgs-accent)}
.plugin-card .plugin-bottom .plugin-tools .plugin-authorize{width:auto;min-width:max-content;white-space:nowrap;color:var(--sgs-accent);font-size:var(--sm,12px);padding-inline:6px;background:var(--hint,var(--sgs-raised))}
.plugin-maintenance.has-revoke,.plugin-maintenance.has-permissions{flex-wrap:wrap}
.plugin-maintenance.has-revoke .plugin-revoke{flex-basis:100%;color:var(--sgs-accent)}
.plugin-maintenance .permission-options{display:flex;gap:4px;flex:1 0 100%;border-top:1px solid var(--sgs-border);padding-top:3px}
.plugin-maintenance .permission-options .plugin-revoke{flex-basis:0}
.plugin-maintenance .plugin-manage-permissions[aria-expanded=true]{background:var(--sgs-raised);color:var(--sgs-accent)}
.plugin-permission-settings{flex:1 0 100%;min-width:0;color:var(--sgs-muted);font-size:var(--sm,11px);line-height:1.55;padding:0 3px 4px;box-sizing:border-box;overflow-wrap:anywhere}
.plugin-permission-settings[hidden]{display:none}
.plugin-permission-settings section{border-top:1px solid var(--sgs-border);padding:8px 0}
.plugin-permission-settings .permission-note span{display:inline-block;max-width:100%}
.plugin-permission-settings .permission-native{padding-block:5px 8px;text-wrap:balance}
.plugin-permission-settings .permission-native b{display:block;color:var(--sgs-accent);font-weight:500;margin-bottom:3px}
.plugin-permission-settings strong{display:flex;align-items:center;justify-content:space-between;gap:4px;color:var(--sgs-text);font-size:var(--md,12px)}
.plugin-permission-settings strong span{color:var(--sgs-accent);font-size:var(--sm,11px);font-weight:500}
.plugin-permission-settings [role=group]{display:flex;gap:2px;margin-top:6px;background:var(--sgs-bg);border-radius:9px;padding:2px}
.plugin-card .plugin-maintenance .plugin-permission-settings button[data-state]{font-size:var(--sm,11px);min-height:32px;padding-inline:1px;color:var(--sgs-muted)}
.plugin-card .plugin-maintenance .plugin-permission-settings button[aria-pressed=true]{background:var(--sgs-raised);color:var(--sgs-accent);font-weight:600;box-shadow:0 1px 4px #0002}
.plugin-permission-settings button:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:-2px}
`;

export const PERMISSION_DIALOG_STYLES = `
dialog.plugin-permissions{position:fixed;inset:0;margin:auto;padding:0;width:min(394px,calc(100vw - 24px));max-width:none;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow:hidden;box-sizing:border-box;pointer-events:auto;text-align:left;isolation:isolate;color:var(--sgs-text);background:var(--sgs-bg);border:1px solid var(--sgs-border);border-radius:14px;box-shadow:0 16px 50px #0005;font:400 calc(13px + var(--sgs-font-offset,0px))/1.6 var(--sgs-font)}
.plugin-permissions[open]{display:grid;grid-template-rows:minmax(0,1fr) auto}
.plugin-permissions::backdrop{background:rgba(7,10,14,.6)}
.plugin-permissions .permission-body{min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;padding:16px 18px;user-select:text}
.plugin-permissions .permission-title{display:flex;align-items:center;gap:7px;color:var(--sgs-accent);font-weight:600}
.plugin-permissions .permission-title svg{width:17px;height:17px;flex:none}
.plugin-permissions .permission-title button{margin-left:auto;min-height:32px;padding:3px 6px;background:none;box-shadow:none;border:0;color:var(--sgs-muted);font:inherit;white-space:nowrap;cursor:pointer}
.plugin-permissions .permission-title button:hover{background:var(--sgs-raised);color:var(--sgs-text)}
.plugin-permissions .permission-identity{display:block;margin-top:8px;font-size:1.16em}
.plugin-permissions .permission-meta,.plugin-permissions summary{font-size:.92em;color:var(--sgs-muted)}
.plugin-permissions summary{cursor:pointer;padding-block:4px}
.plugin-permissions code{display:block;white-space:normal;font-size:.88em}
.plugin-permissions .permission-list{margin:10px 0;padding:9px 12px;border-radius:9px;background:var(--sgs-surface)}
.plugin-permissions .permission-list>div+div{margin-top:8px}
.plugin-permissions .permission-list strong{display:block;font-weight:600}
.plugin-permissions .permission-list>div{text-wrap:balance}
.plugin-permissions .permission-reason{padding-left:10px;border-left:2px solid var(--sgs-border);margin:12px 0}
.plugin-permissions .permission-reason bdi{display:block;white-space:pre-wrap;text-wrap:pretty;overflow-wrap:anywhere}
.plugin-permissions .permission-guidance{margin-top:10px;color:var(--sgs-accent);text-wrap:balance}
.plugin-permissions .permission-note{text-wrap:balance}
.plugin-permissions .permission-note span{display:inline-block;white-space:nowrap}
.plugin-permissions .permission-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;padding:12px 16px;border-top:1px solid var(--sgs-border)}
.plugin-permissions .permission-actions button{font:inherit;min-height:36px;padding:5px 12px;border-radius:8px;border:1px solid transparent;white-space:nowrap;background:var(--sgs-surface);color:var(--sgs-text);cursor:pointer}
.plugin-permissions .permission-actions .permission-allow{background:var(--sgs-accent);color:var(--sgs-bg);font-weight:600}
.plugin-permissions .permission-actions button:hover{border-color:var(--sgs-text)}
.plugin-runtime-permission .permission-actions{display:grid;grid-template-columns:1fr 1fr 1.26fr;padding:12px;gap:6px}
.plugin-runtime-permission .permission-actions button{min-height:40px;padding-inline:2px}
.plugin-runtime-permission button[data-decision=deny]{color:var(--sgs-danger)}
.plugin-runtime-permission button[data-decision=allow]{color:var(--sgs-accent)}
.plugin-permissions :focus-visible{outline:2px solid var(--sgs-accent);outline-offset:2px}
`;
export const PERMISSION_STYLES = PERMISSION_MANAGEMENT_STYLES + PERMISSION_DIALOG_STYLES;

const nativeRisk = '原生插件拥有完整页面访问能力。权限设置控制能否运行，无法隔离页面代码。';
export const isTrustedNative = item => item.isolation === 'native' && item.trusted === true;
export function nativePermissionStatus(item) {
  if (!item || item.maintenance || !isTrustedNative(item)) return '';
  if (typeof item.permissionDenied === 'string' && item.permissionDenied) return '权限不足';
  if (typeof item.permissionPending === 'string' && item.permissionPending) return '待授权';
  return '';
}
export function syncTrustedSetting(toggle, manager) {
  if (!toggle || toggle.hasAttribute('aria-busy')) return;
  toggle.checked = manager.trustedAutoAllow !== false;
  toggle.disabled = !!manager.initializing || !!manager.storageError;
}
export function trustedPermissionSetting({ el, manager, notify }) {
  const setting = el('div', undefined, 'trusted-permissions');
  setting.dataset.trustedAutoAllow = '';
  const row = el('label', undefined, 'row');
  const toggle = styleSwitch(el('input'));
  toggle.type = 'checkbox';
  syncTrustedSetting(toggle, manager);
  toggle.addEventListener('change', async () => {
    if (!toggle.isConnected || toggle.disabled) return;
    toggle.setAttribute('aria-busy', 'true');
    toggle.disabled = true;
    try { await manager.setTrustedAutoAllow(toggle.checked); }
    catch (error) { notify(userErrorMessage(error)); }
    finally {
      toggle.removeAttribute('aria-busy');
      syncTrustedSetting(toggle, manager);
    }
  });
  row.append(el('span', '受信任插件自动授权'), toggle);
  const guide = el('details');
  const basic = [...capabilities.keys()].filter(name => validPluginPermissions([name]));
  guide.append(el('summary', '常见权限说明'), el('strong', '原生插件'), el('div', nativeRisk),
    permissionList(el, Object.keys(nativeCapabilities), true),
    el('strong', '社区隔离插件 · 基础权限'), permissionList(el, basic),
    el('strong', '社区隔离插件 · 受限操作'),
    permissionList(el, [...capabilities.keys()].filter(name => !basic.includes(name))));
  const inventory = el('div');
  inventory.hidden = true;
  const expand = el('button', '查看官方插件权限清单');
  expand.type = 'button';
  expand.setAttribute('aria-expanded', 'false');
  expand.addEventListener('click', () => {
    inventory.hidden = !inventory.hidden;
    expand.setAttribute('aria-expanded', String(!inventory.hidden));
    expand.textContent = inventory.hidden ? '查看官方插件权限清单' : '收起官方插件权限清单';
  });
  inventory.append(el('div', '以下为当前版本的用途。已安装旧版请在插件市场的「更多操作 → 权限管理」查看。'));
  for (const [id, name, version] of officialPermissionGuide) {
    const item = el('div', undefined, 'official-access');
    item.dataset.officialAccess = id;
    item.append(el('b', name + ' · ' + version));
    for (const startup of [true, false]) {
      const keys = nativePermissionsFor(id).filter(key => (nativeTiming(id, version, key) === 'startup') === startup);
      if (!keys.length) continue;
      const line = el('div');
      line.append(el('span', startup ? '启动时' : '使用时', startup ? '' : 'optional'));
      for (const key of keys) line.append(el('span', nativeCapabilities[key][0]));
      item.append(line);
    }
    inventory.append(item);
  }
  setting.append(row, el('div', '仅限核心核对过插件包摘要的原生插件。开启后自动允许设为「默认」的权限，关闭后按需询问。手动拒绝优先，社区隔离插件不受此开关影响。'), guide, expand, inventory);
  return setting;
}

export function authorOf(item) {
  const name = typeof item.author === 'string' ? item.author : item.author?.name;
  return typeof name === 'string' ? name.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, ' ').trim() : '';
}

export function permissionSummary(item, installed) {
  if (installed && item.isolation === 'native') {
    const tip = '拥有游戏页面权限，可读取页面信息、联网或执行游戏操作。';
    if (!isTrustedNative(item)) return { tip };
    const names = item.permissions?.map(id => nativeCapabilities[id]?.[0]).filter(Boolean).join('、');
    return { tip: ['受信任的原生插件 · ' + tip, names && '所需权限 · ' + names, '可在「更多操作」中管理权限。'].filter(Boolean).join('\n') };
  }
  const isolated = installed && item.isolation === 'isolated';
  if (!isolated && !Array.isArray(item.permissions)) return {};
  const titles = (item.permissions || []).map(id => capabilities.get(id)?.[0] || '未知权限');
  const state = isolated ? '隔离插件 · ' + (item.authorized ? (item.permissionStates ? '已允许启动' : '已授权') : '未授权') : '声明权限';
  if (!titles.length) titles.push('无额外权限');
  return { state, titles, tip: state + ' · ' + titles.join('、') };
}

const choices = { ask: '下次询问', allow: '始终允许', deny: '不允许' };
const nativeChoices = { auto: '默认', ask: '询问', allow: '允许', deny: '拒绝' };
export function permissionSettings({ el, button, item, change, autoAllow }) {
  const editor = el('div', undefined, 'plugin-permission-settings');
  editor.id = 'plugin-permissions-' + item.id;
  const { sha256, permissionStates } = item;
  const trusted = isTrustedNative(item);
  const inherited = autoAllow ? '自动允许' : '按需询问';
  if (trusted) {
    const notice = el('div', undefined, 'permission-native');
    notice.append(el('b', '受信任 · 默认' + inherited), el('div', nativeRisk));
    editor.append(notice);
  }
  for (const name of item.permissions) {
    const [label, detail] = trusted ? nativeCapabilities[name] : capabilities.get(name);
    const state = permissionStates[name] ?? (trusted ? 'auto' : 'ask');
    const row = el('section');
    row.dataset.permission = name;
    const heading = el('strong', label);
    heading.append(el('span', state === 'auto' ? inherited : state === 'once' ? '仅本次' : choices[state]));
    const buttons = el('div');
    buttons.setAttribute('role', 'group');
    buttons.setAttribute('aria-label', label);
    for (const [key, text] of Object.entries(trusted ? nativeChoices : choices)) {
      const control = button(text, async () => {
        if (!editor.isConnected || editor.hidden || editor.hasAttribute('aria-busy') || key === state) return;
        editor.setAttribute('aria-busy', 'true');
        const controls = editor.querySelectorAll('button');
        for (const b of controls) b.disabled = true;
        try { await change(name, key, sha256); }
        finally {
          editor.removeAttribute('aria-busy');
          for (const b of controls) b.disabled = false;
        }
      });
      control.dataset.state = key;
      control.title = label + ' · ' + (key === 'auto' ? '恢复默认（' + inherited + '）' : choices[key]);
      control.setAttribute('aria-label', control.title);
      control.setAttribute('aria-pressed', String(key === state));
      buttons.append(control);
    }
    const timing = trusted && nativeTiming(item.id, item.version, name);
    const when = { startup: '启动时', action: '使用功能时', panel: '打开面板时', notify: '有提醒时' }[timing];
    row.append(heading, el('div', when ? when + ' · ' + detail : detail), buttons);
    editor.append(row);
  }
  const note = el('div', undefined, 'permission-note');
  if (trusted) note.append('「默认」跟随受信任插件自动授权开关。选择「询问」会收回当前权限。缺少启动权限时插件会暂停，拒绝单项操作只影响该功能。');
  else note.append(el('span', '「下次询问」收回此项权限。'), el('span', '修改会重启正在运行的插件，'), el('span', '结束所有「仅本次」授权。'));
  editor.append(note);
  return editor;
}

function permissionDialog({ el, svgIcon }, { manifest, sha256 }, heading, trusted = false) {
  const dialog = el('dialog', undefined, 'plugin-permissions');
  dialog.setAttribute('aria-label', heading);
  const body = el('div', undefined, 'permission-body');
  const title = el('div', undefined, 'permission-title');
  title.append(svgIcon('package'), el('span', heading));
  const name = el('strong', undefined, 'permission-identity');
  name.append(el('bdi', manifest.name), ' · ', el('bdi', manifest.version));
  const author = el('div', undefined, 'permission-meta');
  if (trusted) author.append('受信任的原生插件 · 核心已核对插件包');
  else author.append('作者未核验 · ', el('bdi', authorOf(manifest) || '未署名'));
  const digest = el('details');
  digest.append(el('summary', '查看插件包摘要'), el('code', 'SHA-256 ' + sha256));
  body.append(title, name, el('div', manifest.id, 'permission-meta'), author, digest);
  const actions = el('div', undefined, 'permission-actions');
  dialog.append(body, actions);
  function action(decision, text, accent = false) {
    const btn = el('button', text, accent ? 'permission-allow' : '');
    btn.type = 'button';
    btn.dataset.decision = decision;
    return btn;
  }
  const cancel = action('dismiss', '取消');
  cancel.autofocus = true;
  return { dialog, body, title, actions, action, cancel };
}

function permissionList(el, permissions, trusted = false) {
  const list = el('div', undefined, 'permission-list');
  for (const id of permissions) {
    const [label, detail] = trusted ? nativeCapabilities[id] : capabilities.get(id);
    const row = el('div');
    row.dataset.capability = id;
    row.append(el('strong', label), el('span', detail));
    list.append(row);
  }
  if (!permissions.length) list.append('此插件没有申请额外权限。');
  return list;
}

// Installation and runtime prompts share one queue per shell. A queued
// request also owns a cleanup so an unload can dismiss it immediately.
const queues = new WeakMap();
function present({ scope, content }, { dialog, cancel }, signal) {
  const root = content.getRootNode();
  if (!root.host || !content.isConnected || scope.closed || signal?.aborted) return Promise.resolve('dismiss');
  const queue = queues.get(root) || [];
  queues.set(root, queue);
  return new Promise(resolve => {
    let decision = 'dismiss';
    const finish = scope.add(() => {
      signal?.removeEventListener('abort', finish);
      const active = queue.indexOf(show);
      queue.splice(active, 1);
      const valid = !scope.closed && !signal?.aborted && dialog.isConnected && dialog.open;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(valid ? decision : 'dismiss');
      if (!queue.length) queues.delete(root);
      else if (active === 0) queueMicrotask(() => queue[0]?.());
    });
    function show() {
      if (scope.closed || signal?.aborted || !root.host.isConnected) return finish();
      if (dialog.open) return;
      // Outside the foldable shell and the list that is rebuilt on refresh.
      root.append(dialog);
      dialog.addEventListener('cancel', finish);
      dialog.addEventListener('close', finish);
      dialog.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || event.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        finish();
      });
      for (const button of dialog.querySelectorAll('button[data-decision]')) {
        const value = button.dataset.decision;
        button.onclick = event => {
          if (value === 'confirm-operation' && !event.isTrusted) return;
          decision = value;
          finish();
        };
      }
      try { dialog.showModal(); cancel.focus({ preventScroll: true }); }
      catch { finish(); }
    }
    signal?.addEventListener('abort', finish, { once: true });
    queue.push(show);
    if (queue.length === 1) show();
  });
}

// Transaction confirmation is never a persistent permission. Only the host
// builds the operation description; the package cannot set its own labels.
export function createOperationConfirmation(options) {
  const { el } = options;
  return async request => {
    const { signal, title, subject, detail, button, name } = request;
    if (signal?.aborted || options.scope.closed) return false;
    const prompt = permissionDialog(options, request, title);
    const { body, actions, cancel, action, dialog } = prompt;
    dialog.dataset.operation = name;
    body.append(el('div', subject, 'permission-guidance'));
    const note = el('div', undefined, 'permission-reason');
    note.append(el('bdi', detail));
    body.append(note, el('div', '仅确认本次操作。下次仍需确认。', 'permission-meta'));
    actions.append(cancel, action('confirm-operation', button, true));
    return await present(options, prompt, signal) === 'confirm-operation';
  };
}

export async function askPluginPermissions(options) {
  const { el, manifest, source } = options;
  if (!validPluginPermissions(manifest.permissions, manifest.minCoreVersion)) return false;
  const runtime = usesRuntimePermissions(manifest);
  const prompt = permissionDialog(options, options, (runtime ? '确认插件启动' : '确认插件权限') + ' · ' + source);
  const { body, actions, cancel, action } = prompt;
  if (runtime && manifest.permissions.length) body.append(el('div', '只允许此版本启动。以下权限不会自动授予，插件使用时将逐项询问。', 'permission-guidance'));
  body.append(permissionList(el, manifest.permissions), el('div', '此插件将隔离运行。插件内容可能误导你，请勿泄露账号信息或转账。'),
    el('div', '可在「更多操作」中撤销授权并停用。', 'permission-meta'));
  actions.append(cancel, action('allow', runtime ? '允许启动' : '允许本版本', true));
  return await present(options, prompt) === 'allow';
}

export function createPluginPermissionRequester(options) {
  const { el } = options;
  return async request => {
    const { manifest, name, reason, signal } = request;
    // Only the host can opt in. Neither a package's manifest nor a catalog
    // entry can select native descriptions or grant itself a trust label.
    const trusted = request.trusted === true;
    if (signal?.aborted || options.scope.closed || !Array.isArray(manifest?.permissions) || !manifest.permissions.includes(name)) return 'dismiss';
    if (trusted ? !Object.prototype.hasOwnProperty.call(nativeCapabilities, name) :
      !validPluginPermissions(manifest.permissions, manifest.minCoreVersion) || !usesRuntimePermissions(manifest)) return 'dismiss';
    const prompt = permissionDialog(options, request, '插件申请权限', trusted);
    const { dialog, title, body, actions, cancel, action } = prompt;
    dialog.classList.add('plugin-runtime-permission');
    dialog.dataset.permission = name;
    dialog.toggleAttribute('data-trusted', trusted);
    title.append(cancel);
    body.append(permissionList(el, [name], trusted));
    if (trusted) body.append(el('div', name === 'page'
      ? '允许后，插件可访问完整页面。拒绝后，插件会暂停。'
      : nativeRisk + '缺少启动权限时插件会暂停，拒绝单项操作只影响该功能。', 'permission-guidance'));
    if (typeof reason === 'string' && reason.trim()) {
      const note = el('div', undefined, 'permission-reason');
      note.append(el('div', trusted ? '申请原因' : '插件提供的理由 · 未核验', 'permission-meta'), el('bdi', reason));
      body.append(note);
    }
    const duration = el('div', undefined, 'permission-note');
    duration.append(el('span', '「仅本次」限这次运行。'), el('span', '「始终允许」限当前版本。'));
    const denied = el('div', undefined, 'permission-note permission-meta');
    denied.append(el('span', '「不允许」后不再询问。'), '可在', el('span', '「更多操作」'), '的', el('span', '「权限管理」'), '中修改。');
    body.append(duration, denied);
    actions.append(action('deny', '不允许'), action('once', '仅本次', true), action('allow', '始终允许'));
    return present(options, prompt, signal);
  };
}
