import { isNativeNodeMounted } from '../../../shared/native-tree.js';
import { cachedNativeWindow, watchNativeWindowEvents } from '../../../shared/window-cache.js';
import { ResourceScope } from '../../../core/resources.js';

// Ported from the local 2.6.8 implementation; never sends draw requests.
export function createWishProgress(ctx) {
const labels = new Map(), theme = ctx.ui.nativeTheme; let lastAccount = null;
ctx.ui.onOriginalScreenshot?.(tx => {
    for (const { label, saved, applied } of labels.values()) {
        if (label.destroyed) continue;
        for (const [key, value] of Object.entries(applied)) {
            if (label[key] === value) tx.set(label, key, saved[key]);
        }
        for (const key of ['color', 'strokeColor']) if (label[key] !== saved[key]) tx.set(label, key, saved[key]);
    }
});
var views = new Map();
const windows = new Map();
var managers = {};
var lastScan = 0;
var specs = {
    general: { view: 'GeneralWishWindow', read: 'GetCurUpGeneralDataByRound',
        send: 'OnSendDrawUpGeneralReq', data: 'onServerGeneralWishPoolDataResp',
        result: 'onServerDrawGeneralWishResp', change: 'OnSendClientChangeGeneralWishReq',
        update: 'updateGeneralItem' },
    skin: { view: 'SkinUPMainWindow', read: 'GetCurUpSkinDataByRound',
        send: 'OnSendDrawUpSkinReq', data: 'onServerSkinWishPoolDataResp',
        result: 'onServerDrawSkinWishResp', change: 'OnSendClientChangeSkinWishReq',
        update: 'updateSkinItem' }
};

function visible(v) {
    return isNativeNodeMounted(v, ctx.window.Laya?.stage);
}
function observe(fn) { try { fn(); } catch (e) { ctx.reportError?.(e); } }
function hook(scope, o, name, before, after, handlers) {
 if (!o || typeof o[name] !== 'function') return;
 const original = o[name];
 scope.patch(o, name, old => function (...args) {
   if (before) observe(() => before(this, args));
   const result = old.apply(this, args);
   if (after) observe(() => after(this, args));
   return result;
 });
 // ServerProxy can already have captured the original method.
 const wrapped = o[name];
 if (handlers) for (const h of handlers) {
   if (h.method === original) scope.patch(h, 'method', () => wrapped);
 }
}
function snapshot(kind, v) {
    var m = managers[kind]?.owner, sp = specs[kind];
    if (!m || !v.vo) return null;
    var d = m[sp.read](v.vo.RoundID);
    if (!d || typeof d.ratio !== 'number' || !Number.isFinite(d.ratio) || d.ratio < 0 || d.ratio > 10000) return null;
    var selected = m.GetSelectVoByRound(v.vo.RoundID, d.wish_item);
    var count = selected && Number(selected.SplitNum);
    if (!d.wish_item || !Number.isInteger(count) || count < 1) return null;
    return { key: String(v.vo.RoundID) + ':' + d.wish_item + ':' + count,
        round: v.vo.RoundID, ratio: d.ratio, count: count };
}
function releaseLabel(v) {
    const binding = labels.get(v);
    if (!binding) return;
    labels.delete(v);
    const { label, saved, applied, release } = binding;
    release();
    if (label.destroyed) return;
    for (const [key, value] of Object.entries(applied)) if (label[key] === value && label[key] !== saved[key]) {
        label[key] = saved[key];
    }
}
function reset(v) { views.delete(v); releaseLabel(v); }
function render(kind, v) {
    if (!visible(v)) { reset(v); return; }
    var d = snapshot(kind, v), label = v.proBar?.LabelField ?? v.proBar?.label;
    if (!label || label.destroyed || !d) { reset(v); return; }
    var state = views.get(v);
    if (!state || state.key !== d.key) {
        state = { kind: kind, key: d.key, current: d, delta: null, pending: null };
        views.set(v, state);
    }
    state.current = d;
    var p = state.pending;
    if (p && p.ok && p.after) {
        state.delta = p.after.ratio - p.before.ratio;
        state.pending = null;
    }
    var scale = kind === 'general' ? d.count / 10000 : 1 / 100;
    var text = kind === 'general' ? (d.ratio * scale).toFixed(3) + '/' + d.count
        : (d.ratio / 100).toFixed(2) + '%';
    if (state.delta !== null) {
        var delta = state.delta * scale;
        text += '（' + (delta >= 0 ? '+' : '-') + Math.abs(delta).toFixed(3)
            + (kind === 'skin' ? '%' : '') + '）';
    }
    const properties = { font: 'Arial', bold: true, stroke: 2, width: 270, height: 24,
        align: 'left', x: 18, y: v.proBar.height / 2 + 4, text };
    let binding = labels.get(v);
    if (binding?.label !== label) {
        releaseLabel(v);
        const saved = Object.fromEntries([...Object.keys(properties), 'color', 'strokeColor'].map(key => [key, label[key]]));
        // The game backdrop stays dark when the toolbox switches to a light palette.
        const light = () => ctx.themes?.current?.tokens?.scheme === 'light';
        const release = theme.bind(label, { color: p => light() ? p.surface : p.text, strokeColor: p => light() ? p.text : p.surface });
        binding = { label, saved, release, applied: {} };
        labels.set(v, binding);
    }
    // Laya schedules a full typeset even when the font, boldness or stroke is unchanged.
    for (const [key, value] of Object.entries(properties)) if (label[key] !== value) {
        if (label[key] !== binding.applied[key]) binding.saved[key] = label[key];
        label[key] = value;
        binding.applied[key] = label[key];
    }
}
function each(kind, fn) {
    views.forEach(function (state, v) {
        if (!visible(v)) { reset(v); return; }
        if (state.kind === kind) fn(state, v);
    });
}
function attachManager(kind, proxy, m, handlers) {
    const prior = managers[kind];
    if (prior?.owner === m && prior?.proxy === proxy) return;
    if (prior) {
        delete managers[kind];
        prior.scope.dispose();
        each(kind, (_, v) => reset(v));
    }
    if (!m) return;
    var sp = specs[kind];
    const scope = new ResourceScope();
    managers[kind] = { owner: m, scope, proxy };
    const bind = (name, before, after) => hook(scope, m, name, before, after, handlers);
    bind(sp.send, function (_, args) {
        each(kind, function (s, v) {
            render(kind, v);
            s = views.get(v);
            if (s && String(s.current.round) === String(args[0]) && (args[1] === 1 || args[1] === 5)) {
                s.pending = { before: s.current, ok: false, after: null };
            }
        });
    });
    bind(sp.data, null, function (_, args) {
        var data = args[0] && args[0].Protocol && args[0].Protocol.Data;
        var body = data && data.ProtoObj;
        if (!body || body.result || !Array.isArray(body.list)) return;
        each(kind, function (s, v) {
            var d = snapshot(kind, v);
            if (s.pending && d && d.key === s.key && body.list.some(function (row) {
                return String(row.round) === String(d.round);
            })) s.pending.after = d;
            render(kind, v);
        });
    });
    bind(sp.result, null, function (_, args) {
        var data = args[0] && args[0].Protocol && args[0].Protocol.Data;
        var body = data && data.ProtoObj;
        each(kind, function (s, v) {
            if (!s.pending) return;
            if (!body || body.result) s.pending = null;
            else s.pending.ok = true;
            render(kind, v);
        });
    });
    bind(sp.change, function () {
        each(kind, function (s) { s.pending = null; s.delta = null; });
    });
}
function detachView(v) {
    const scope = windows.get(v);
    windows.delete(v);
    scope?.dispose();
    reset(v);
}
function attachView(kind, v) {
    // A third party may wrap our patched methods. Never wrap them again on a rescan.
    if (windows.has(v)) return;
    const scope = new ResourceScope();
    windows.set(v, scope);
    if (typeof v.on === 'function' && ctx.window.Laya.Event) {
        const event = ctx.window.Laya.Event.UNDISPLAY || 'undisplay';
        const clear = () => {
            reset(v);
            // Laya may reparent the same window synchronously during a refresh.
            queueMicrotask(() => {
                if (windows.get(v) === scope && !visible(v)) {
                    detachView(v);
                    // Switching between general and skin tabs replaces the entire stack.
                    if (pageStack) scheduleScan();
                }
            });
        };
        v.on(event, v, clear);
        scope.add(() => v.off?.(event, v, clear));
    }
    hook(scope, v, specs[kind].update, null, target => render(kind, target));
    hook(scope, v, 'updateProgress', null, target => render(kind, target));
    ['Reset', 'Remove', 'Clear'].forEach(function (name) {
        hook(scope, v, name, reset);
    });
}
const kinds = Object.keys(specs);
const hostName = 'SkinOpenWindow';
const windowNames = [...kinds.map(k => specs[k].view), hostName];
const pageChanged = 'VIEW_STACK_SELECTED_PAGE_CHANGED';
let pageStack = null;
function bindStack(stack) {
    if (pageStack === stack) return;
    pageStack?.off(pageChanged, ctx.scope, scheduleScan);
    pageStack = null;
    if (typeof stack?.on === 'function' && typeof stack.off === 'function') {
        stack.on(pageChanged, ctx.scope, scheduleScan);
        pageStack = stack;
    }
}
function findViews(stage, dispatcher) {
    // The classic client caches only the parent window. Its tabs are embedded pages.
    const host = dispatcher && cachedNativeWindow(dispatcher, hostName);
    const stack = host && visible(host) ? host.viewStack : null;
    bindStack(stack);
    const cached = dispatcher && kinds.map(kind => cachedNativeWindow(dispatcher, specs[kind].view));
    const page = stack?.displayedChild ?? stack?.selectedChild;
    if (page && kinds.some(kind => typeof page[specs[kind].update] === 'function')) cached.push(page);
    // Clients without the dispatcher cache still need the bounded stage walk.
    const queue = !cached || cached.includes(undefined) ? [stage] : cached.filter(v => v && visible(v));
    const found = new Map(), seen = new Set();
    for (let i = 0; i < queue.length; i++) {
        const v = queue[i];
        if (!v || seen.has(v) || v.visible === false || v.destroyed) continue;
        seen.add(v);
        if (v.proBar && v.vo && typeof v.updateProgress === 'function') {
            const kind = kinds.find(k => typeof v[specs[k].update] === 'function');
            if (kind && visible(v)) { found.set(v, kind); continue; }
        }
        const children = v._children;
        if (children) for (let j = 0; j < children.length && queue.length < 5000; j++) queue.push(children[j]);
    }
    return found;
}
function syncManagers(found) {
    const active = new Set(found.values());
    const proxy = active.size ? ctx.game.getServerProxy() : null;
    const candidates = {};
    const collect = h => {
        const owner = h?.caller;
        if (typeof owner?.GetSelectVoByRound !== 'function') return;
        for (const kind of active) {
            if (typeof owner[specs[kind].read] !== 'function') continue;
            if (candidates[kind]?.owner !== owner) candidates[kind] = { owner, handlers: [] };
            candidates[kind].handlers.push(h);
        }
    };
    for (const raw of Object.values(proxy?._events ?? {})) {
        if (Array.isArray(raw)) raw.forEach(collect);
        else collect(raw);
    }
    for (const kind of kinds) attachManager(kind, proxy, candidates[kind]?.owner, candidates[kind]?.handlers);
}
let queued = false;
function scheduleScan() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; lastScan = 0; observe(tick); });
}
const bindWindows = watchNativeWindowEvents(ctx.scope, windowNames, scheduleScan);
function tick() {
    if (ctx.scope.signal.aborted) return;
    const self = ctx.game.getSelf?.(), id = self?.ClientId ?? self?.clientId ?? null;
    if (id !== lastAccount) { for (const v of views.keys()) reset(v); lastAccount = id; }
    if (Date.now() - lastScan < 1000) return;
    lastScan = Date.now();
    const stage = ctx.window.Laya?.stage;
    const dispatcher = ctx.game.getDispatcher?.();
    bindWindows(dispatcher);
    if (!stage) bindStack(null);
    const found = stage ? findViews(stage, dispatcher) : new Map();
    for (const v of windows.keys()) if (!found.has(v)) detachView(v);
    syncManagers(found);
    for (const [v, kind] of found) { attachView(kind, v); render(kind, v); }
}
ctx.scope.add(() => {
    bindStack(null);
    for (const v of windows.keys()) detachView(v);
    for (const manager of Object.values(managers)) manager.scope.dispose();
});
ctx.scope.interval(() => observe(tick),1000); observe(tick);
return { tick, current(owner) {
    if (!owner || String(lastAccount) !== String(owner)) return null;
    for (const [v, state] of views) if (visible(v) && state.current) {
        return { kind: state.kind, ...state.current };
    }
    return null;
} };
}
