import { createPluginNative } from '../core/plugin-native.js';
import { simulated } from './values.js';
import { createReader } from './reader.js';
import { inventory, queryArchive, datasets } from './archive.js';
import { fail, failure, MAX_REQUEST, MAX_REPLY, operations, rights, validate, VERSION } from './protocol.js';

export function cliBridge(context) {
  return {
    prefix: 'sgscli1.', modules: rights,
    open(channel, ready) {
      if (ready.version !== VERSION || !/^w-[a-f0-9]{12}$/.test(ready.window)) fail('BAD_RESPONSE');
      return createCliSession({ ...context, ...channel, windowId: ready.window, native: createPluginNative(context) });
    },
  };
}

export function createCliSession(options) {
  const { live, owner, changed, send, close, infoSources, now = Date.now } = options;
  const account = owner();
  let ended = false, serial = 0, reader, credits = 24, at = now(), working = 0;
  const grants = new Map(Object.keys(rights).map(key => [key, { mode: 'off' }]));
  const current = () => !ended && !!account && owner() === account && live();
  const ctx = { ...options, current };
  const connected = () => {
    if (!current()) { disconnect(); return false; }
    return true;
  };
  const usable = key => key === 'flow' || key === 'bag' ? infoSources.has('ledger') :
    key === 'history' ? infoSources.has('results') : true;
  function state() {
    return Object.fromEntries([...grants].map(([key, g]) => [key, {
      mode: g.mode, expires: g.expires || 0, watching: key === 'view' && !!reader?.watching,
      usable: usable(key), pending: g.busy === true,
    }]));
  }
  function disconnect() {
    if (ended) return;
    ended = true; reader?.dispose(); reader = null; grants.clear(); close();
  }
  const allowed = key => grants.has(key) && grants.get(key).mode !== 'off' && usable(key);
  function announce() {
    changed();
    if (current()) send({ type: 'grants', modules: Object.fromEntries([...grants].map(([k, g]) => [k, g.mode])) });
  }
  function grant(key, mode) {
    if (!connected() || !grants.has(key) || !['off', 'once', key === 'input' ? 'allow' : 'read'].includes(mode)) return false;
    if (mode !== 'off' && (!usable(key) || key === 'input' && grants.get('view').mode !== 'read')) return false;
    if (key === 'view') {
      if (reader?.watching) send({ type: 'stop', watchId: reader.watching, reason: 'REVOKED' });
      reader?.dispose(); reader = null;
      grants.set('input', { mode: 'off' });
    }
    grants.set(key, { mode, expires: mode === 'once' ? now() + 60000 : 0 });
    announce();
    return true;
  }
  function tick() {
    if (!connected()) return;
    const time = now();
    for (const [key, g] of grants) {
      if (g.mode !== 'off' && (!usable(key) || g.expires && (g.expires <= time || g.expires - time > 60000))) grant(key, 'off');
    }
  }
  function getReader() { return reader ??= createReader(ctx, { now }); }
  function post(data) {
    if (!connected()) return;
    if (send(data) === false) disconnect();
  }
  async function run(op, params, right, permission) {
    const authorised = () => current() && (!right || grants.get(right) === permission && allowed(right)) &&
      (!permission?.expires || permission.expires > now());
    switch (op) {
      case 'datasets': return datasets(ctx, allowed);
      case 'status': return getReader().status();
      case 'show': return getReader().show();
      case 'choices': return getReader().choices();
      case 'watch': {
        if (permission.mode !== 'read') fail('DENIED');
        const result = getReader().begin(params.watchId, event =>
          authorised() && JSON.stringify(event).length < MAX_REPLY / 3 && send(event));
        changed();
        return result;
      }
      case 'unwatch': {
        const result = getReader().stop(params.watchId);
        changed();
        return result;
      }
      case 'act':
        if (grants.get('view')?.mode !== 'read') fail('DENIED');
        return getReader().act(params, authorised);
      case 'inventory': return inventory(ctx, params);
      case 'records':
      case 'ledger': return queryArchive(ctx, op, params);
      default: fail('USAGE');
    }
  }
  async function receive(raw) {
    if (!connected()) return;
    const time = now();
    credits = Math.min(24, credits + Math.max(0, time - at) * 0.012);
    at = time;
    if (typeof raw !== 'string' || raw.length > MAX_REQUEST) return disconnect();
    let request;
    try { request = JSON.parse(raw); } catch { return disconnect(); }
    const id = request?.id;
    if (!Number.isSafeInteger(id) || id < 1) return disconnect();
    let right, permission, started;
    try {
      if (id <= serial) fail('DUPLICATE');
      serial = id;
      if (credits < 1) fail('RATE_LIMIT');
      credits--;
      const { op, params } = request;
      if (Object.keys(request).length !== 3) fail('USAGE');
      validate(op, params);
      tick();
      if (!connected()) return;
      right = operations[op];
      permission = grants.get(right);
      if (right && !usable(right) && allowed('view')) fail('DISABLED');
      if (right && !allowed(right)) fail('DENIED');
      if (right && permission.mode === 'once' && op === 'watch') fail('DENIED');
      if (permission?.busy || working >= 6) fail('BUSY');
      if (params.account && params.account !== account) fail('ACCOUNT_CHANGED');
      if (permission?.mode === 'once') permission.busy = true;
      started = true; working++;
      const value = await run(op, params, right, permission);
      if (!connected()) return;
      if (right && (permission !== grants.get(right) || !allowed(right) || permission.expires && now() >= permission.expires))
        fail(op === 'act' ? 'UNKNOWN_RESULT' : 'REVOKED');
      if (['inventory', 'records', 'ledger', 'datasets', 'act'].includes(op)) value.simulated = simulated(options.win);
      if (JSON.stringify(value).length > MAX_REPLY / 3) fail('LIMIT');
      post({ type: 'reply', id, ok: true, value });
    } catch (error) {
      post({ type: 'reply', id, ok: false, error: failure(error).code });
    } finally {
      if (started) {
        working--;
        if (permission?.mode === 'once' && permission === grants.get(right)) grant(right, 'off');
      }
    }
  }
  return { state, receive, grant, tick, signal: tick, disconnect };
}
