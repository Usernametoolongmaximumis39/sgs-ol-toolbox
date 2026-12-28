// Keep access restricted to this closed list. Do not forward information
// objects, plugin data, raw events or the owner's identity to the peer.
export const LOCAL_MODULES = Object.freeze({
  deck: Object.freeze({
    title: '未见牌窗', control: true,
    read: '显示、展开状态和分组。无牌面、手牌或同房数据。',
  }),
  ledger: Object.freeze({
    title: '今日元宝', control: true,
    read: '显示、展开状态及今日已记录的元宝收支、笔数、起始时间与完整性。',
  }),
  inventory: Object.freeze({
    title: '背包概况', control: false,
    read: '仅背包中有数量的物品种类数和堆叠数。无道具明细、元宝或账号资料。',
  }),
});

const ids = Object.keys(LOCAL_MODULES);
const modes = ['off', 'once', 'read', 'allow'];
const integer = n => Number.isSafeInteger(n) && n >= 0;
const status = value => ['ok', 'empty', 'loading', 'unknown', 'error', 'incomplete', 'unavailable'].includes(value) ? value : 'unknown';
const allowedToRead = permission => permission.mode === 'read' || permission.mode === 'allow';
const fresh = () => ({ mode: 'off', expires: 0 });
const ONCE_MS = 60000;

export const available = (info, key) => info.has(key === 'inventory' ? 'ledger' : key);

export function projectLocal(info, key) {
  if (!ids.includes(key) || !available(info, key)) return null;
  if (key === 'inventory') {
    const result = info.inventorySize();
    if (result.status !== 'ok') return { status: status(result.status) };
    if (!integer(result.types) || !integer(result.stacks)) return { status: 'unknown' };
    return { status: 'ok', types: result.types, stacks: result.stacks };
  }
  const item = info.layouts.get(key);
  const state = { visible: !!item.open, expanded: !!item.open && !item.edge };
  if (key === 'deck') {
    const group = ['name', 'suit', 'number'].includes(item.group) ? item.group : 'name';
    return { ...state, group };
  }
  const data = info.read('ledger');
  state.status = status(data.status);
  if (state.status !== 'ok') return state;
  const { income, expense, count, from, partial } = data;
  if (![income, expense, count, from].every(integer)) return { ...state, status: 'unknown' };
  return { ...state, income, expense, count, from, partial: !!partial };
}

function validMessage(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !integer(value.id) || value.id < 1) return false;
  if (!ids.includes(value.module) || !['read', 'subscribe', 'unsubscribe', 'setExpanded'].includes(value.op)) return false;
  if (value.op !== 'setExpanded') return Object.keys(value).length === 3;
  return typeof value.expanded === 'boolean' && Object.keys(value).length === 4 && LOCAL_MODULES[value.module].control;
}

// One session per paired connection. Grants belong to this session only.
// A one-time grant permits either one aggregate inventory read or one
// expand/collapse request for a pinned window. It never grants a subscription.
export function createAccessSession({
  info, owner, send, close, changed, now = Date.now, schedule = setTimeout, cancel = clearTimeout, live = () => true,
}) {
  const account = owner(), grants = new Map(ids.map(key => [key, fresh()]));
  const watches = new Map(), pending = new Map(), dirty = new Set(), lastRead = new Map();
  let serial = 0, ended = false, credits = 24, last = now(), timer = null, lastCommand = -Infinity;

  function disconnect() {
    if (ended) return;
    ended = true;
    if (timer !== null) cancel(timer);
    for (const task of pending.values()) cancel(task.timer);
    pending.clear();
    dirty.clear();
    watches.clear();
    grants.clear();
    close();
  }

  function active() {
    if (!ended && (!account || account !== owner() || !live())) disconnect();
    return !ended;
  }

  function post(message) {
    if (!active()) return;
    try { if (send(message) === false) disconnect(); }
    catch { disconnect(); }
  }

  const fail = (id, error) => post({ type: 'reply', id, ok: false, error });
  const success = (id, value) => post({ type: 'reply', id, ok: true, ...(value !== undefined ? { value } : {}) });
  function unwatch(key) {
    dirty.delete(key);
    watches.delete(key);
  }

  function grant(key, mode) {
    if (!active() || !ids.includes(key) || !modes.includes(mode)) return false;
    if (mode === 'allow' && !LOCAL_MODULES[key].control) return false;
    if (mode !== 'off' && !available(info, key)) return false;
    const task = pending.get(key);
    unwatch(key);
    grants.set(key, { mode, expires: mode === 'once' ? now() + ONCE_MS : 0 });
    if (task) {
      cancel(task.timer);
      pending.delete(key);
      fail(task.id, 'REVOKED');
    }
    changed();
    return !ended;
  }

  function tick() {
    if (!active()) return;
    const time = now();
    for (const [key, permission] of grants) {
      if (permission.mode === 'off') continue;
      const until = permission.expires;
      if (!available(info, key) || until && (until <= time || until - time > ONCE_MS)) grant(key, 'off');
    }
  }

  function state() {
    return Object.fromEntries([...grants].map(([key, { mode, expires }]) => [key, {
      mode, expires, watching: watches.has(key), pending: pending.has(key),
    }]));
  }

  function project(key) {
    if (!active()) return null;
    try { return projectLocal(info, key); }
    catch { return null; }
  }

  function flush() {
    timer = null;
    if (!active()) return;
    const keys = [...dirty];
    dirty.clear();
    for (const key of keys) {
      const sub = watches.get(key);
      if (!sub || !allowedToRead(sub.grant) || sub.grant !== grants.get(key)) continue;
      const value = project(key);
      if (!active() || watches.get(key) !== sub) continue;
      if (!value) { grant(key, 'off'); continue; }
      const token = JSON.stringify(value);
      if (token === sub.last) continue;
      sub.last = token;
      post({ type: 'change', module: key, subscription: sub.id, value });
    }
  }

  function signal(key, reason) {
    if (!active()) return;
    if (reason === 'account') { disconnect(); return; }
    if (reason === 'layout' || reason === 'scene') {
      for (const [module, task] of pending) {
        cancel(task.timer);
        pending.delete(module);
        if (task.grant.used) grants.set(module, fresh());
        fail(task.id, 'LAYOUT_CHANGED');
        changed();
      }
    }
    for (const module of ids) {
      if (key && module !== key && !(key === 'ledger' && module === 'inventory')) continue;
      if (reason === 'removed') { grant(module, 'off'); continue; }
      if (!watches.has(module)) continue;
      // The existence or timing of a card event isn't part of the projection.
      if (module === 'deck' && ['data', 'pair', 'choice'].includes(reason)) continue;
      dirty.add(module);
    }
    if (dirty.size && timer === null) timer = schedule(flush, 125);
  }

  function control(request, permission) {
    const { module: key, expanded, id } = request;
    if (!['once', 'allow'].includes(permission.mode) || permission.used) return fail(id, 'DENIED');
    if (pending.has(key)) return fail(id, 'BUSY');
    if (now() - lastCommand < 250) return fail(id, 'RATE_LIMIT');
    lastCommand = now();
    if (permission.mode === 'once') permission.used = true;
    const layout = info.layouts.status().key, task = { grant: permission, id };
    pending.set(key, task);
    task.timer = schedule(() => {
      if (!active() || pending.get(key) !== task) return;
      tick();
      if (!active() || pending.get(key) !== task || grants.get(key) !== permission) return;
      pending.delete(key);
      if (permission.used) grants.set(key, fresh());
      try {
        if (info.layouts.sync() || layout !== info.layouts.status().key) return fail(id, 'LAYOUT_CHANGED');
        if (!active() || !available(info, key)) return fail(id, 'UNAVAILABLE');
        if (!info.layouts.get(key).open) return fail(id, 'NOT_PINNED');
        if (!info.update(key, { edge: !expanded })) return fail(id, 'LAYOUT_CHANGED');
        success(id);
      } catch { fail(id, 'UNAVAILABLE'); }
      finally { changed(); }
    }, 50);
    changed();
  }

  function receive(raw) {
    if (!active()) return;
    const at = now();
    credits = Math.min(24, credits + Math.max(0, at - last) * 0.012);
    last = at;
    if (--credits < 0 || typeof raw !== 'string' || raw.length > 1024) return disconnect();
    let message;
    try { message = JSON.parse(raw); }
    catch { return disconnect(); }
    const id = message?.id;
    if (!integer(id) || id < 1) return fail(null, 'BAD_REQUEST');
    if (id <= serial) return fail(id, 'DUPLICATE');
    serial = id;
    if (!validMessage(message)) return fail(id, 'BAD_REQUEST');
    const { module: key, op } = message;
    tick();
    if (!active()) return;
    if (op === 'unsubscribe') {
      unwatch(key);
      success(id);
      changed();
      return;
    }
    const permission = grants.get(key);
    if (op === 'setExpanded') return control(message, permission);
    const oneRead = op === 'read' && permission.mode === 'once' && !LOCAL_MODULES[key].control;
    if (!oneRead && !allowedToRead(permission)) return fail(id, 'DENIED');
    if (key !== 'deck') {
      if (at - (lastRead.get(key) ?? -Infinity) < 100) return fail(id, 'RATE_LIMIT');
      lastRead.set(key, at);
    }
    if (oneRead) grants.set(key, fresh());
    const value = project(key);
    if (!active()) return;
    if (!value) {
      fail(id, 'UNAVAILABLE');
      changed();
      return;
    }
    if (!oneRead && grants.get(key) !== permission) return fail(id, 'REVOKED');
    if (op === 'subscribe') watches.set(key, { grant: permission, last: JSON.stringify(value), id });
    success(id, value);
    if (oneRead || op === 'subscribe') changed();
  }

  return { grant, receive, disconnect, signal, state, tick, active };
}
