import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { canonical } from '../package-integrity.js';
import { createPermissionApi } from '../../shared/permission-api.js';
import { isolatedCatalog } from '../../shared/plugin-permissions.js';

// Serialized into QuickJS. No references to the worker, native callbacks,
// DOM or handles cross into this realm. All return values remain untrusted.
function session(module, buildApi, input) {
  'use strict';
  const { permissions, saved, states, catalog } = JSON.parse(input);
  const ctx = Object.create(null);
  const listeners = new Set();
  const values = Object.assign(Object.create(null), saved);
  const requests = new Map();
  const granted = new Set(permissions.filter(name => !states || states[name] === 'allow'));
  const denied = new Set(permissions.filter(name => states?.[name] === 'deny'));
  const status = name => !permissions.includes(name) ? 'undeclared'
    : granted.has(name) ? 'granted' : denied.has(name) ? 'denied' : 'prompt';
  if (states) ctx.permissions = buildApi(permissions, catalog, status, (name, reason) => {
    if (requests.has(name)) return requests.get(name).promise;
    const pending = { name, reason, sent: false };
    pending.promise = new Promise(resolve => { pending.resolve = resolve; });
    requests.set(name, pending);
    return pending.promise;
  });
  function expose(name, key, api) {
    // The context is frozen before activation. Accessors become available
    // only after the host's reply, before the awaiting callback resumes.
    Object.defineProperty(ctx, key, { enumerable: true, get: () => granted.has(name) ? api : undefined });
  }
  let buttons = [], panel, dirty = false;
  const storageKey = key => {
    if (typeof key !== 'string' || !/^[a-zA-Z][\w.-]{0,63}$/.test(key)) throw Error('设置键名无效。');
    return key;
  };
  if (permissions.includes('storage')) {
    const storage = Object.freeze({
      get(key, fallback) { return storageKey(key) in values ? values[key] : fallback; },
      set(key, value) { values[storageKey(key)] = value; dirty = true; return value; },
    });
    expose('storage', 'settings', storage);
    expose('storage', 'storage', storage);
  }
  if (permissions.includes('panel')) expose('panel', 'ui', Object.freeze({
    showPanel(text, actions = []) {
      if (!Array.isArray(actions) || actions.some(action => typeof action?.onClick !== 'function')) throw Error('面板按钮无效。');
      buttons = actions.map(action => action.onClick);
      panel = { text, labels: actions.map(action => action.label) };
    },
  }));
  if (permissions.includes('events')) expose('events', 'subscribe', fn => {
    if (typeof fn !== 'function' || listeners.size >= 32) throw Error('订阅无效或过多。');
    listeners.add(fn);
    return () => listeners.delete(fn);
  });
  const operations = [];
  // A call returns data only after the host independently verifies it. No
  // host object, callback, promise or error is placed in the guest realm.
  if (states) {
    const methods = { game: 'snapshot', account: 'current', appearance: 'current',
      notify: '', clipboard: 'writeText', files: 'saveText', actions: 'refreshCards', spend: 'openCheckout',
      network: 'latestVersion', upload: 'feedback', audio: 'playCue', input: 'activation', navigation: 'openNews' };
    for (const [name, method] of Object.entries(methods)) {
      if (!permissions.includes(name)) continue;
      const invoke = (...args) => {
        if ((name === 'spend' && !granted.has('actions')) || (name === 'upload' && !granted.has('network')) ||
            !granted.has(name) || operations.length >= 16 || args.length > 2 ||
            args.some(arg => typeof arg !== 'string' || arg.length > 16384) ||
            JSON.stringify(args).length > 20000) return Promise.resolve(false);
        return new Promise(resolve => { operations.push({ name, args, resolve, sent: false }); });
      };
      expose(name, name, method ? Object.freeze({ [method]: invoke }) : invoke);
    }
  }
  if (typeof module?.activate !== 'function') throw Error('缺少插件启动方法。');
  let state, revision = 0, failure, callbacks = 0;
  ctx.getState = () => state;
  const synchronous = result => {
    if (typeof result?.then === 'function') throw Error('此接口仅支持同步回调。');
    return result;
  };
  function callback(result) {
    if (!states || typeof result?.then !== 'function') return synchronous(result);
    if (++callbacks > 64) throw Error('等待授权的回调过多。');
    Promise.resolve(result).then(() => { callbacks--; }, error => {
      callbacks--;
      failure = error || Error('插件异步回调失败。');
    });
  }
  return function dispatch(raw) {
    const request = JSON.parse(raw);
    if (request.kind === 'manifest') return JSON.stringify(module.manifest);
    if (request.kind === 'start') {
      state = synchronous(module.initialState?.()) ?? {};
      callback(module.activate(Object.freeze(ctx)));
    } else if (request.kind === 'click' && request.revision === revision) {
      callback(buttons[request.index]?.());
    } else if (request.kind === 'event') {
      const event = Object.freeze(request.event);
      if (module.reduce) state = states ? synchronous(module.reduce(state, event)) : module.reduce(state, event);
      for (const fn of [...listeners]) callback(fn(state, event));
    } else if (request.kind === 'operation-result') {
      const pending = operations.shift();
      if (!pending?.sent || pending.name !== request.name) throw Error('插件操作响应无效。');
      pending.resolve(request.value);
    } else if (request.kind === 'decision') {
      const { name, decision, saved } = request;
      const pending = requests.get(name);
      if (!pending?.sent) throw Error('插件权限响应无效。');
      requests.delete(name);
      if (decision === 'granted') {
        if (name === 'storage') Object.assign(values, saved);
        granted.add(name);
      } else if (decision === 'denied') denied.add(name);
      pending.resolve(decision === 'granted');
    }
    if (states && request.kind !== 'effects') return;
    if (failure) throw failure;
    if (callbacks && !requests.size && !operations.length) throw Error('隔离插件只能等待权限请求或已授权操作。');
    let permission, operation;
    const first = requests.values().next().value;
    const next = operations[0];
    if (first && !first.sent && !next?.sent) {
      first.sent = true;
      permission = { name: first.name, reason: first.reason };
    } else if (next && !next.sent && !first) {
      next.sent = true;
      operation = { name: next.name, args: next.args };
    }
    const result = JSON.stringify({ panel, revision: panel ? ++revision : revision, saved: dirty ? values : undefined, permission, operation });
    panel = undefined;
    dirty = false;
    return result;
  };
}

let vm, dispatch, deadline, dynamic;
function take(result) {
  if (!result.error) return result.value;
  const error = result.error;
  let message;
  try { message = vm.getString(error).slice(0, 500); } catch {}
  error.dispose();
  throw Error(message || '插件执行失败或超出限制。');
}

function call(fn, message, ...handles) {
  const argument = vm.newString(JSON.stringify(message));
  try { return take(vm.callFunction(fn, vm.undefined, ...handles, argument)); }
  finally { argument.dispose(); }
}

function deliver(message) {
  const result = call(dispatch, message);
  try {
    if (vm.typeof(result) !== 'string') throw Error('隔离插件输出无效。');
    const value = vm.getString(result);
    if (value.length > 65536) throw Error('隔离插件输出超出限制。');
    return value;
  } finally { result.dispose(); }
}

async function start({ code, manifest, saved, states }) {
  dynamic = !!states;
  const engine = await newQuickJSWASMModuleFromVariant(variant);
  vm = engine.newContext();
  vm.runtime.setMemoryLimit(16 * 1024 * 1024);
  vm.runtime.setMaxStackSize(384 * 1024);
  vm.runtime.setInterruptHandler(() => performance.now() > deadline);
  deadline = performance.now() + 250;
  const evaluate = source => take(vm.evalCode(source, 'plugin.js', { type: 'global' }));
  const factory = evaluate('(' + session.toString() + ')');
  const api = evaluate('(' + createPermissionApi.toString() + ')');
  const module = evaluate('(function(){"use strict";\n' + code + '\n})()');
  try { dispatch = call(factory, { permissions: manifest.permissions, saved, states, catalog: isolatedCatalog(manifest.minCoreVersion) }, module, api); }
  finally { factory.dispose(); module.dispose(); api.dispose(); }
  if (canonical(JSON.parse(deliver({ kind: 'manifest' }))) !== canonical(manifest)) throw Error('插件代码与清单不匹配。');
}

self.onmessage = async ({ data }) => {
  try {
    if (data.kind === 'start') await start(data);
    deadline = performance.now() + 75;
    const message = data.kind === 'start' ? { kind: 'start' } : data;
    if (dynamic) {
      call(dispatch, message).dispose();
      // Pump jobs only in the guest. User deliberation consumes no execution
      // budget, and the guest never receives a native Promise or callback.
      take(vm.runtime.executePendingJobs(128));
      if (vm.runtime.hasPendingJob()) throw Error('隔离插件异步任务超出限制。');
    }
    self.postMessage({ result: deliver(dynamic ? { kind: 'effects' } : message) });
  } catch (error) {
    self.postMessage({ error: String(error?.message || '隔离运行失败').slice(0, 500) });
    self.close();
  }
};
