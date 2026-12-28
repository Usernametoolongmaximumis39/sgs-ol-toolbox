import { inflateSync } from 'fflate';
import { normalizePanel } from '../plugin-contract.js';
import { operationPrerequisite, requiresPanelAction, usesRuntimePermissions, validPluginPermissions } from '../../shared/plugin-permissions.js';
import { createOperations } from './operations.js';

const operationArity = new Map([['game', 0], ['account', 0], ['appearance', 0], ['notify', 1], ['clipboard', 1], ['files', 2],
  ['actions', 0], ['spend', 1], ['network', 0], ['upload', 1], ['audio', 0], ['input', 0], ['navigation', 0]]);

let source;
function workerSource() {
  if (typeof __SGS_TOOLBOX_ISOLATION_WORKER__ === 'undefined') throw new Error('此核心缺少插件隔离组件，请更新核心。');
  if (!source) {
    const bytes = Uint8Array.from(atob(__SGS_TOOLBOX_ISOLATION_WORKER__), c => c.charCodeAt(0));
    const raw = inflateSync(bytes);
    const header = new DataView(raw.buffer, raw.byteOffset, raw.length);
    const start = 8 + header.getUint32(0, true), end = start + header.getUint32(4, true);
    if (end >= raw.length || start >= end) throw Error('插件隔离组件不完整。');
    let binary = '';
    for (let i = start; i < end; i += 8192) {
      binary += String.fromCharCode(...raw.subarray(i, Math.min(i + 8192, end)));
    }
    source = new Blob([raw.subarray(8, start), 'atob("', btoa(binary), '")', raw.subarray(end)], { type: 'text/javascript' });
  }
  return source;
}

// The guest can corrupt any of its own objects. Treat even "internal" output
// from the guest SDK as arbitrary JSON and confer no authority on its fields.
export function checkedEffects(raw, permissions, declared = []) {
  if (typeof raw !== 'string' || raw.length > 65536) throw Error('隔离插件输出超出限制。');
  const value = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !['saved', 'panel', 'revision', 'permission', 'operation'].includes(key))) throw Error('隔离插件请求无效。');
  const { saved, panel, revision, permission, operation } = value;
  if (permission !== undefined) {
    if (!permission || Array.isArray(permission) || !declared.includes(permission.name) ||
        Object.keys(permission).some(key => key !== 'name' && key !== 'reason') ||
        typeof permission.reason !== 'string' || permission.reason.length > 160 ||
        /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/.test(permission.reason)) throw Error('插件权限申请无效或超出声明范围。');
  }
  if (operation !== undefined) {
    if (permission || !operation || Array.isArray(operation) ||
        Object.keys(operation).some(key => key !== 'name' && key !== 'args') ||
        !operationArity.has(operation.name) || !permissions.includes(operation.name) || !declared.includes(operation.name) ||
        operationPrerequisite(operation.name) && !permissions.includes(operationPrerequisite(operation.name)) ||
        !Array.isArray(operation.args) || operation.args.length !== operationArity.get(operation.name) ||
        operation.args.some(arg => typeof arg !== 'string' || arg.length > 16384)) {
      throw Error('隔离插件操作无效或未获权限。');
    }
  }
  if (saved !== undefined) {
    if (!permissions.includes('storage')) throw Error('插件未获本机设置权限。');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved) || Object.keys(saved).length > 128 ||
        Object.keys(saved).some(key => !/^[a-zA-Z][\w.-]{0,63}$/.test(key)) ||
        JSON.stringify(saved).length > 32768) throw Error('隔离插件设置格式无效或超出容量。');
  }
  if (panel !== undefined) {
    if (!permissions.includes('panel')) throw Error('插件未获面板权限。');
    if (!Number.isSafeInteger(revision) || revision < 1 || typeof panel?.text !== 'string' || panel.text.length > 2048 ||
        !Array.isArray(panel.labels) || panel.labels.length > 6 || panel.labels.some(label =>
          typeof label !== 'string' || !label.trim() || label.length > 24 || /[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(label))) throw Error('隔离插件面板内容无效。');
  }
  return { saved, panel, revision, ...(permission && { permission }), ...(operation && { operation }) };
}

function createPanel(ui, manifest, scope, send) {
  const mounted = new Set();
  let current, registered = false;
  function draw(node) {
    const { panel, revision } = current;
    const el = tag => node.ownerDocument.createElement(tag);
    const origin = el('div'), text = el('div');
    origin.className = 'muted';
    origin.textContent = '隔离插件 · ' + manifest.id;
    origin.style.overflowWrap = 'anywhere';
    text.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;max-height:15em;overflow:auto;padding-block:6px;line-height:1.6';
    text.textContent = panel.text;
    node.replaceChildren(origin, text);
    const row = el('div');
    row.style.cssText = panel.labels.length >= 4 && panel.labels.length % 2 === 0
      ? 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px'
      : 'display:flex;flex-wrap:wrap;gap:6px';
    panel.labels.forEach((label, index) => {
      const button = el('button');
      button.type = 'button';
      button.style.cssText = 'max-width:100%;white-space:normal;overflow-wrap:anywhere;min-height:32px';
      button.textContent = label;
      button.addEventListener('click', event => {
        if (!mounted.has(node) || revision !== current.revision || !node.contains(button)) return;
        // Keep evidence of a real click in the host. A serialized reply
        // from QuickJS can never mint, extend, or reuse this closure.
        const clicked = event.isTrusted && node.isConnected
          ? { activation: event.detail ? 'pointer' : 'non-pointer',
            valid: () => mounted.has(node) && node.isConnected && !node.closest('[hidden]') } : null;
        send({ kind: 'click', index, revision }, clicked);
      });
      row.append(button);
    });
    if (row.childElementCount) node.append(row);
  }
  return effects => {
    current = effects;
    if (registered) { for (const node of mounted) draw(node); return; }
    registered = true;
    const spec = normalizePanel({
      id: 'isolated',
      render(node) {
        mounted.add(node);
        draw(node);
        return () => { mounted.delete(node); node.replaceChildren(); };
      },
    }, manifest);
    scope.add(ui.registerPanel(spec));
  };
}

export function startIsolated({ pkg, scope, journal, ui, context, settings, permissions: session, authorized, failed }) {
  const { manifest, code, sha256 } = pkg;
  const { id, permissions } = manifest;
  if (!validPluginPermissions(permissions, manifest.minCoreVersion) || usesRuntimePermissions(manifest) !== !!session)
    throw Error('此核心不支持当前插件的权限模式。');
  const current = () => session ? session.valid() : authorized();
  const grants = () => session ? permissions.filter(session.allowed) : permissions;
  if (!current()) throw Error('此版本尚未授权，请在插件管理中确认权限。');
  if (typeof Worker !== 'function' || typeof WebAssembly !== 'object') throw Error('当前环境不支持插件隔离，已阻止运行。');
  const url = URL.createObjectURL(workerSource());
  let worker;
  try { worker = new Worker(url, { name: 'sgs-isolated-' + id }); }
  finally { URL.revokeObjectURL(url); }
  return new Promise((resolve, reject) => {
    let timer, running = false, busy = false, gesture, awaitingHost = false;
    const execute = session && createOperations({ context, manifest, sha256, scope, current });
    const queue = [];
    const key = '@isolated-data:' + id + ':' + sha256;
    scope.add(() => {
      clearTimeout(timer);
      queue.length = 0;
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
      if (!running) reject(Error('插件激活已取消'));
    });
    const stop = error => {
      if (scope.closed) return;
      if (!running) reject(error);
      else failed(error);
      scope.dispose();
    };
    function pump() {
      if (busy || scope.closed || !queue.length) return;
      if (!current()) return stop(Error('插件授权已失效。'));
      busy = true;
      timer = setTimeout(() => stop(Error('隔离插件执行超时，已停止。')), running ? 1500 : 6000);
      const next = queue.shift();
      gesture = next.clicked;
      try { worker.postMessage(next.message); } catch (error) { stop(error); }
    }
    function send(message, clicked = null) {
      if (scope.closed) return;
      if (queue.length >= 128) return stop(Error('隔离插件积压过多，已停止。'));
      queue.push({ message, clicked });
      pump();
    }
    const show = createPanel(ui, manifest, scope, (message, clicked) => {
      if (clicked) session?.userAction();
      send(message, clicked);
    });
    let subscribed = false;
    function subscribe() {
      if (subscribed || !grants().includes('events')) return;
      subscribed = true;
      const allowed = manifest.journalEvents && new Set(manifest.journalEvents);
      scope.add(journal.subscribe(({ type, seq }) => {
        if ((!allowed || allowed.has(type)) && typeof type === 'string' && /^[a-z][a-z0-9_:-]{0,63}$/i.test(type) && Number.isSafeInteger(seq))
          send({ kind: 'event', event: { type, seq } });
      }));
    }
    function readStorage() {
      if (!grants().includes('storage')) return undefined;
      const saved = settings.get(key, {});
      checkedEffects(JSON.stringify({ saved }), ['storage']);
      return saved;
    }
    async function ask(request, clicked) {
      if (!scope.allow('插件权限申请', 8)) throw Error('插件反复申请权限，已停止。');
      const decision = await session.request(request);
      if (scope.closed) return;
      if (!current()) throw Error('插件授权已失效。');
      const { name } = request;
      const saved = decision === 'granted' && name === 'storage' ? readStorage() : undefined;
      // The click may cross the prompt for exactly the matching operation.
      // Other replies, events and subsequent operations have no such right.
      const continueClick = clicked && (!clicked.name || operationPrerequisite(name) === clicked.name) &&
        requiresPanelAction(name) && decision === 'granted' ? { ...clicked, name } : null;
      awaitingHost = false;
      send({ kind: 'decision', name, decision, saved }, continueClick);
      // Put the grant ahead of the very first event it enables. Never replay
      // events from before the user chose to allow the subscription.
      if (decision === 'granted' && name === 'events') subscribe();
    }
    async function perform({ name, args }, clicked) {
      // A restored permanent grant still cannot run a side effect before
      // the installation/activation transaction has been committed.
      await session.ready();
      if (scope.closed) return;
      if (!current() || !session.allowed(name)) throw Error('插件授权已失效。');
      let value = false;
      // Bound the whole channel, including rejected calls. Otherwise a guest
      // can spin forever by awaiting fast negative replies across turns.
      if (!scope.allow('隔离插件操作', 24)) throw Error('隔离插件频繁请求操作，已停止。');
      const eligible = () => !requiresPanelAction(name) || (session.allowed('panel') && clicked?.valid() &&
        (!clicked.name || clicked.name === name || operationPrerequisite(name) === clicked.name));
      if (eligible() &&
          (name !== 'notify' || scope.allow('隔离插件提示', 2))) {
        value = await execute(name, args, { eligible, activation: clicked?.activation });
      }
      if (scope.closed) return;
      if (!current() || !session.allowed(name)) throw Error('插件授权已失效。');
      awaitingHost = false;
      send({ kind: 'operation-result', name, value });
    }
    worker.onerror = event => {
      event.preventDefault();
      stop(Error('无法启动或运行隔离组件，请检查浏览器的 Worker 和 WebAssembly 支持。'));
    };
    worker.onmessageerror = () => stop(Error('隔离插件通信失败。'));
    worker.onmessage = ({ data }) => {
      if (scope.closed) return;
      clearTimeout(timer);
      try {
        if (!busy || data.error) throw Error(data.error || '隔离插件响应无效。');
        if (!current()) throw Error('插件授权已失效。');
        const effects = checkedEffects(data.result, grants(), session ? permissions : []);
        if (awaitingHost && (effects.operation || effects.permission)) throw Error('隔离插件不能并行发起宿主请求。');
        const clicked = gesture;
        gesture = null;
        if (effects.panel) show(effects);
        if (effects.saved) settings.set(key, effects.saved);
        if (!running) { running = true; resolve(); }
        busy = false;
        if (effects.permission || effects.operation) {
          awaitingHost = true;
          const result = effects.permission ? ask(effects.permission, clicked) : perform(effects.operation, clicked);
          result.catch(stop);
        }
        pump();
      } catch (error) { stop(error); }
    };
    subscribe();
    send({ kind: 'start', code, manifest, saved: readStorage(), states: session?.states() });
  });
}
