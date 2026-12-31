import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { createPluginNative } from '../src/core/plugin-native.js';
import { trainingRevision, legacyTrainingRevision, boardRevision, grantTraining } from '../src/shared/stats/training.js';
import { createClient } from '../src/shared/stats/client.js';
import { clientBuild } from '../src/shared/stats/source.js';
import {
  ack,
  beginRemoval,
  stopSharingBuild,
  clean,
  dayAt,
  enable,
  enrolled,
  nextSend,
  origin as configuredOrigin,
  panelInteraction,
  record,
  revision,
  resultsRevision,
  rejectRound,
  send,
} from '../src/shared/stats/store.js';
import { countHill, emptyHill } from '../src/shared/stats/hill.js';

const noon = Date.parse('2026-12-22T12:10:00+08:00');
const day = 86400000;
const win = { crypto: webcrypto };
const options = { accept: true, overseas: true, shanhe: true, battle: true, usage: true };
const blank = () => ({ days: [], ticket: null, permit: null, revoking: false, delivered: 0 });
function sharing(choices = options) {
  const s = blank();
  enable(s, win, noon, choices.usage, choices.battle, choices.shanhe);
  return s;
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(fn) {
  for (let i = 0; i < 150; i++) {
    if (fn()) return;
    await wait(10);
  }
  assert.fail('expected receipt or UI state did not arrive');
}

class Signal {
  events = new Map();
  on(name, owner, fn) {
    if (!this.events.has(name)) this.events.set(name, new Map());
    this.events.get(name).set(fn, owner);
  }
  off(name, owner, fn) {
    if (this.events.get(name)?.get(fn) === owner) this.events.get(name).delete(fn);
  }
  fire(name, p = {}) {
    for (const [fn, owner] of this.events.get(name) || []) fn.call(owner, p);
  }
  get size() {
    return [...this.events.values()].reduce((x, m) => x + m.size, 0);
  }
}

function environment(
  t,
  {
    site = 'https://web.sanguosha.com/220/h5_2/index.php',
    denied = false,
    request,
    before,
    canWrite = () => true,
    canAccess = () => true,
    bank = new Map(),
  } = {}
) {
  const { window: w } = new JSDOM('<body><div data-sgs-toolbox="core"></div></body>', {
    url: site,
    pretendToBeVisual: true,
  });
  Object.defineProperty(w, 'crypto', { value: webcrypto });
  w.fetch = () => {
    throw Error('the offline test never uses the public service');
  };
  const root = w.document.querySelector('div').attachShadow({ mode: 'open' });
  root.innerHTML =
    '<button data-plugin-toggle="shanhe-run">R</button><div data-plugin-group="shanhe-run"><button>Play</button><div data-shr-stats><button>Stats</button></div></div>';
  const proxy = new Signal(),
    manager = new Signal(),
    scope = new ResourceScope();
  const scene = { SceneName: 'Lobby' },
    self = { ClientId: 978632155, NickName: 'neverUpload' };
  const data = {
    seasonData: { seasonId: 6, roundId: 2, difficulty: 1, uniqueLogId: 22558891 },
    gameData: { myGeneral: { uGeneralId: 1 } },
  };
  Object.assign(manager, {
    AllDatas: data,
    RogueLikeDataReq() {
      throw Error('no game calls');
    },
  });
  const game = {
    getScene: () => scene,
    getSelf: () => self,
    getServerProxy: () => proxy,
    isReplay: () => !!scene.replay,
    getClass: (k) =>
      k === 'RogueLikePveManager'
        ? manager
        : k === 'GameContext'
          ? { GetSeatByUserId: () => ({ Index: 0, FixedViewId: 1 }), IsViewerOrReplay: () => false }
          : null,
    getSnapshot: () => ({ selfSeatId: 0 }),
  };
  const ctx = { window: w, document: w.document, scope, game, core: { platform: 'browser' } };
  ctx.native = createPluginNative(ctx);
  const sent = [];
  let time = noon;
  // A controllable timer with the ordinary native observer and a transactional in-memory store.
  let opened = 0;
  const storage = async () => {
    if (denied) throw Error('storage disabled');
    const connection = ++opened;
    return {
      async update(key, fn) {
        if (!canAccess(connection)) throw Error('connection closed');
        const next = structuredClone(bank.get(key) || blank());
        if (fn) {
          if (!canWrite()) throw Error('storage');
          fn(next);
          bank.set(key, structuredClone(next));
        }
        return next;
      },
      close() {},
    };
  };
  const transport = async (_win, req, signal) => {
    sent.push(structuredClone(req));
    if (request) return request(req, signal);
    return { ok: true, recorded: 1, removed: 1 };
  };
  before?.(ctx);
  let owner;
  const leadership = {
    acquire(k) {
      owner = k;
      return true;
    },
    owns(k) {
      return k && owner === k;
    },
    release() {
      owner = null;
    },
  };
  const client = createClient(ctx, { clock: () => time, transport, storage, leadership });
  t.after(() => {
    if (!scope.closed) assert.deepEqual(scope.dispose(), []);
    assert.equal(proxy.size, 0);
    assert.equal(manager.size, 0);
    w.close();
  });
  async function enroll(which = options) {
    await until(() => client.view().ready);
    await client.apply(which);
    await until(() => client.view().last > 0);
    await wait(5);
  }
  const turn = (result = 0, id = self.ClientId) => {
    proxy.fire('MsgGameTurnNtf');
    proxy.fire('MsgGameOver', { Players: [{ SeatID: 0, userId: id, Result: result }] });
  };
  return {
    client,
    ctx,
    root,
    scene,
    self,
    proxy,
    manager,
    bank,
    sent,
    scope,
    enroll,
    turn,
    async advance(ms = 5000) {
      time += ms;
      await client.tick(true);
      await wait(10);
    },
  };
}

const choice = (client, action) => {
  const { epoch, decision } = client.view();
  return { epoch, decision, action };
};

const beta = { version: '0.7.55', channel: 'beta' };
const stable = { version: '0.7.55', channel: 'standard' };

test('build metadata only allows bounded package versions and known distribution channels', () => {
  assert.deepEqual(clientBuild({ ...beta, user: 1, platform: 'browser', secret: 'private' }), beta);
  for (const version of ['1', '1.2', '01.2.3', '0.7.55.1', '0.7.55-alpha', '0.7.55\n', '99999.0.0', 123])
    assert.equal(clientBuild({ ...beta, version }), undefined);
  for (const channel of ['test', 'Beta', 'production', {}, null])
    assert.equal(clientBuild({ ...beta, channel }), undefined);
});

test('old permission and old batches are not relabelled by upgrades, retries or new opt-in', () => {
  const s = blank();
  enable(s, win, noon, false, true, true, resultsRevision);
  const add = (key, build) =>
    record(s, win, noon, s.permit.epoch, 'battle', { ref: key.repeat(64), mode: 26, rows: [[0, 1, 35, 0]] }, build);
  add('a', beta);
  s.permit.shareBuild = true;
  add('b', { ...beta, user: 1 });
  add('c', stable);
  add('d', { ...stable, version: '0.7.56' });
  const get = () => nextSend(s, 'microclient', dayAt(noon));
  const token = s.days[0].token;
  for (const client of [undefined, beta, stable, { ...stable, version: '0.7.56' }]) {
    const batch = get();
    assert.deepEqual(batch, get());
    assert.deepEqual(batch.body.client, client);
    assert.equal('client' in batch.body, !!client);
    assert.equal(batch.body.token, token);
    assert.equal(batch.body.matches.length, 1);
    assert.deepEqual(Object.keys(batch.body.matches[0]).sort(), ['mode', 'ref', 'rows']);
    ack(s, batch, noon);
  }
  assert.equal(get(), null);
  assert.equal(s.delivered, 4);
  beginRemoval(s);
  assert.deepEqual(get().body, { keys: [{ day: dayAt(noon), token }] });
});

test('mixed offline days never attribute hill totals to a queued match or a later opt-in', () => {
  for (const [first, second, fightFirst, mixed] of [
    [beta, beta, true, false], [beta, stable, true, true], [stable, beta, false, true],
    [undefined, beta, false, true], [undefined, beta, true, true],
  ]) {
    const s = blank();
    enable(s, win, noon, false, true, true, resultsRevision);
    const add = (rank, build) => {
      s.permit.shareBuild = !!build;
      if (rank) record(s, win, noon, s.permit.epoch, 'battle', {
        ref: 'c'.repeat(64), mode: 26, rows: [[0, 1, 35, 0]],
      }, build);
      else record(s, win, noon, s.permit.epoch, 'hill', { kind: 'w' }, build);
    };
    add(fightFirst, first);
    add(!fightFirst, second);
    add(false, second);
    const get = () => nextSend(structuredClone(s), 'browser', dayAt(noon));
    const q = get();
    assert.equal(q.body.hill.w, 2);
    assert.deepEqual(q.body.client, fightFirst ? first : second);
    assert.equal(q.body.mixedDay, mixed ? true : undefined);
    ack(s, q, noon);
    add(false, second);
    assert.equal(get().body.mixedDay, mixed ? true : undefined);
    assert.deepEqual(get().body.client, mixed ? undefined : beta);
  }
});

test('disabling version sharing strips unsent match and AI labels, preserving evidence for withdrawal', () => {
  const s = blank();
  enable(s, win, noon, false, true, true, resultsRevision);
  grantTraining(s, noon, '1'.repeat(64));
  s.permit.shareBuild = true;
  record(s, win, noon, s.permit.epoch, 'hill', { kind: 'w' }, beta);
  record(s, win, noon, s.permit.epoch, 'battle', {
    ref: 'c'.repeat(64), mode: 26, rows: [[0, 1, 35, 0]],
  }, stable);
  record(s, win, noon, s.permit.epoch, 'training', {
    mode: 1, seat: 0, outcome: 0, events: [[1, 0], [5, 0, 1], [12, 0, 0, 2]],
  }, beta);
  const token = s.days[0].token;
  const get = () => nextSend(s, 'browser', dayAt(noon));
  assert(get().body.mixedDay);
  assert.deepEqual(s.days[0].aiQueue[0].client, beta);
  stopSharingBuild(s);
  assert(!get().body.mixedDay);
  s.permit.shareBuild = true;
  assert.equal(get().body.client, undefined);
  ack(s, get(), noon);
  assert.equal(get().ai, true);
  assert.equal(get().body.client, undefined);
  beginRemoval(s);
  assert.deepEqual(get().body.keys, [{ day: dayAt(noon), token }]);
});

test('all training fragments keep the original build across queue reloads and earlier permissions', () => {
  const s = blank();
  enable(s, win, noon, false, true, true, resultsRevision);
  grantTraining(s, noon, '1'.repeat(64));
  for (const share of [false, true]) {
    s.permit.shareBuild = share;
    record(s, win, noon, s.permit.epoch, 'training', {
      mode: 1, seat: 0, outcome: 0,
      events: [[1, 0], ...Array.from({ length: 65 }, (_, i) => [4, 0, i + 1]), [12, 0, 0, 2]],
    }, beta);
  }
  const next = () => nextSend(structuredClone(s), 'browser', dayAt(noon));
  ack(s, next(), noon);
  for (const source of [undefined, beta]) {
    const { ref, total } = next().body;
    assert(total > 1);
    for (let i = 0; i < total; i++) {
      const block = next();
      assert.equal(block.body.index, i);
      assert.equal(block.body.ref, ref);
      assert.deepEqual(block.body.client, source);
      ack(s, block, noon, { recorded: 1, complete: i === total - 1 });
    }
  }
  assert.equal(next(), null);
});

test('only an explicit current decision adds version disclosure to an existing grant', async (t) => {
  const first = environment(t);
  await until(() => first.client.view().offer);
  await first.enroll(choice(first.client, 'training'));
  first.scope.dispose();
  const h = environment(t, { bank: first.bank, before(ctx) { Object.assign(ctx.core, beta); } });
  await until(() => h.client.view().canShareBuild);
  await h.advance(day);
  assert(h.sent.length && h.sent.every((r) => !('client' in r.body)));
  await h.client.apply({ ...choice(h.client, 'shareBuild'), decision: -1 });
  assert(!h.client.view().sharesBuild);
  await h.client.apply(choice(h.client, 'shareBuild'));
  assert(h.client.view().sharesBuild);
  await h.advance(0); // Finish the immediate settings refresh before moving to another day.
  await h.advance(day);
  await until(() => h.sent.some((r) => r.body.client));
  assert.equal(h.sent.at(-1).body.day, dayAt(noon + 2 * day));
  assert.deepEqual(h.sent.at(-1).body.client, beta);
  await h.client.apply('withdraw');
  await until(() => h.sent.some((r) => r.route === 'withdraw'));
  assert.deepEqual(Object.keys(h.sent.find((r) => r.route === 'withdraw').body), ['keys']);
});

test('0.7.54 withdrawal messages recheck the local grant without storage events or credentials', async (t) => {
  let channel;
  const history = [];
  const h = environment(t, { before(ctx) {
    ctx.window.BroadcastChannel = class {
      constructor(name) { this.name = name; channel = this; }
      postMessage(data) { history.push(data); }
      close() { this.closed = true; }
    };
  } });
  await h.enroll();
  assert.equal(channel.name, 'sgs-core-stats-withdraw-v1');
  const stored = [...h.bank.values()][0];
  await channel.onmessage({ data: 'withdraw' });
  assert(h.client.view().active);
  beginRemoval(stored);
  await channel.onmessage({ data: { action: 'withdraw' } });
  assert(h.client.view().active);
  await channel.onmessage({ data: 'withdraw' });
  assert(!h.client.view().active);
  assert.equal(h.proxy.size, 0);
  assert.equal(h.manager.size, 0);
  assert.deepEqual(history, []);
  await h.advance(3500);
  assert.deepEqual(h.sent.map(r => r.route), ['submit', 'withdraw']);
  h.scope.dispose();
  assert(channel.closed);
});

test('tabs opt out of version sharing without disabling results, and only signal invalidations', async (t) => {
  const messages = [], channels = [], bank = new Map();
  function before(ctx) {
    Object.assign(ctx.core, beta);
    ctx.window.BroadcastChannel = class {
      constructor() { channels.push(this); }
      postMessage(data) { messages.push(data); }
      close() {}
    };
  }
  const h = environment(t, { before, bank });
  await until(() => h.client.view().offer);
  await h.enroll(choice(h.client, 'training'));
  const other = environment(t, { before, bank });
  await until(() => other.client.view().canHideBuild);
  const grant = structuredClone([...bank.values()][0].permit);
  const stale = choice(h.client, 'hideBuild');
  await h.client.apply(stale);
  await channels[1].onmessage({ data: messages.at(-1) });
  assert(!other.client.view().sharesBuild);
  assert(other.client.view().active);
  const changed = [...bank.values()][0].permit;
  assert.deepEqual({ ...changed, shareBuild: true }, grant);
  const sent = h.sent.length;
  await h.advance(0); // Finish the immediate settings refresh before moving to another day.
  await h.advance(day);
  await until(() => h.sent.length > sent);
  assert(h.sent.slice(sent).every((r) => !('client' in r.body)));
  await h.client.apply(choice(h.client, 'shareBuild'));
  await h.client.apply(stale);
  assert(h.client.view().sharesBuild);
  await h.client.apply('withdraw');
  await channels[1].onmessage({ data: messages.at(-1) });
  assert(!other.client.view().active);
  assert.deepEqual(messages, ['build-settings', 'build-settings', 'withdraw']);
});

test('a pre-guard dev queue cannot be relabelled or block a real day or withdrawal', () => {
  for (const tag of ['daily', 'battle', 'training']) {
    const s = blank();
    enable(s, win, noon, false, true, true, resultsRevision);
    grantTraining(s, noon, '1'.repeat(64));
    s.permit.shareBuild = true;
    record(s, win, noon, s.permit.epoch, 'battle',
      { ref: 'b'.repeat(64), mode: 26, rows: [[0, 1, 35, 0]] }, beta);
    record(s, win, noon, s.permit.epoch, 'training', {
      mode: 1, seat: 0, outcome: 0, events: [[1, 0], [5, 0, 1], [12, 0, 0, 2]],
    }, beta);
    const old = s.days[0], dev = { ...beta, channel: 'dev' };
    const item = { daily: old, battle: old.queue[0], training: old.aiQueue[0] }[tag];
    item.client = dev;
    const get = () => nextSend(s, 'browser', dayAt(noon + day));
    assert.equal(get(), null);
    stopSharingBuild(s);
    assert.equal(item.client, undefined);
    assert.equal(get(), null);
    record(s, win, noon + day, s.permit.epoch, 'presence', null, dev);
    assert.equal(s.days.length, 1);
    record(s, win, noon + day, s.permit.epoch, 'presence', null, stable);
    assert.equal(get().body.day, dayAt(noon + day));
    ack(s, get(), noon + day);
    assert.equal(get(), null);
    beginRemoval(s);
    assert.equal(get().body.keys.length, 2);
    assert.equal(get().body.keys[0].token, old.token);
  }
});

test('dev cannot send even when reusing an old unlabelled grant', async (t) => {
  const first = environment(t);
  await first.enroll();
  first.scope.dispose();
  const h = environment(t, { bank: first.bank, before(ctx) { ctx.core.channel = 'dev'; } });
  await h.advance(day);
  assert(!h.client.view().ready);
  assert.equal(h.sent.length, 0);
  assert.equal(h.proxy.size, 0);
});

test('desktop verification gates invitations and collection, but not withdrawal', async (t) => {
  let publish;
  const h = environment(t, {
    before(ctx) {
      ctx.observeVerification = (fn) => {
        publish = (state) => fn({ state });
        publish('pending');
        return () => { publish = null; };
      };
    },
  });
  await until(() => h.client.view().ready);
  for (const status of ['pending', 'temporary']) {
    publish(status);
    await h.advance();
    await h.client.requestOffer();
    assert(!h.client.view().offer);
    await h.client.apply(choice(h.client, 'training'));
    assert(!h.client.view().granted);
    assert.equal(h.sent.length, 0);
  }
  publish('verified');
  await until(() => h.client.view().offer);
  await h.enroll(choice(h.client, 'training'));
  assert(h.client.view().active);
  publish('temporary');
  assert(!h.client.view().active);
  assert.equal(h.proxy.size, 0);
  h.turn();
  await h.advance(40000);
  assert.deepEqual(h.sent.map((x) => x.route), ['submit']);
  await h.client.apply('withdraw');
  await until(() => !h.client.view().pending && !h.client.view().granted);
  assert.deepEqual(h.sent.map((x) => x.route), ['submit', 'withdraw']);
  h.scope.dispose();
  assert.equal(publish, null);
});

test('stored desktop grant waits for verification on reload and does not replay earlier games', async (t) => {
  const first = environment(t);
  await until(() => first.client.view().offer);
  await first.enroll(choice(first.client, 'training'));
  first.scope.dispose();
  let verify;
  const h = environment(t, {
    bank: first.bank,
    before(ctx) {
      ctx.observeVerification = (fn) => {
        verify = () => fn({ state: 'verified' });
        fn({ state: 'temporary' });
      };
    },
  });
  await until(() => h.client.view().granted);
  await h.advance(day);
  h.turn();
  assert(!h.client.view().active);
  assert.equal(h.proxy.size, 0);
  assert.equal(h.sent.length, 0);
  verify();
  await until(() => h.sent.length === 1);
  assert(h.client.view().active);
  assert.deepEqual(h.sent[0].body.matches, []);
  assert.deepEqual(h.sent[0].body.hill, emptyHill());
  verify();
  await h.advance();
  assert.equal(h.sent.length, 1);
});

test('verification during the first journal read resumes an existing grant without waiting for the next interval', async t => {
  const first = environment(t);
  await until(() => first.client.view().offer);
  await first.enroll(choice(first.client, 'training'));
  first.scope.dispose();
  let publish, firstRead = true;
  const h = environment(t, {
    bank: first.bank,
    before(ctx) {
      ctx.scope.interval = () => {}; // The retry timer must not be needed.
      ctx.observeVerification = fn => {
        publish = fn;
        fn({ state: 'pending' });
      };
    },
    canAccess() {
      if (firstRead) {
        firstRead = false;
        publish({ state: 'verified' });
      }
      return true;
    },
  });
  await until(() => h.client.view().active);
  assert(h.proxy.size > 0);
  assert.equal(h.sent.length, 0, 'do not replay the existing daily receipt');
  publish({ state: 'temporary' });
  assert(!h.client.view().active);
  assert.equal(h.proxy.size, 0);
});

test('a hidden unconfigured tab leaves the initial prompt to a visible logged-in game', async (t) => {
  const h = environment(t, {
    before(ctx) {
      Object.defineProperty(ctx.document, 'hidden', { value: true, configurable: true });
    },
  });
  await until(() => h.client.view().ready);
  assert(!h.client.view().offer);
  assert(!h.sent.length);
  delete h.ctx.document.hidden;
  await h.advance();
  assert(h.client.view().offer);
});

test('wait for plugin discovery, pause for a standalone reporter and retain core withdrawal', async (t) => {
  let ready = false,
    standalone = true;
  const h = environment(t, {
    before(ctx) {
      ctx.pluginsReady = () => ready;
      ctx.standaloneEnabled = () => standalone;
    },
  });
  await h.advance();
  assert(!h.client.view().ready && !h.client.view().offer);
  ready = true;
  await h.advance();
  assert(h.client.view().standalone && !h.client.view().offer);
  await h.client.apply(options);
  assert(!h.sent.length);
  standalone = false;
  await h.advance();
  await h.enroll(choice(h.client, 'training'));
  assert.equal(h.sent.length, 1);
  standalone = true;
  assert(!h.client.view().active);
  await h.advance();
  assert.equal(h.proxy.size, 0);
  assert(h.client.view().granted);
  await h.client.apply('withdraw');
  await until(() => h.sent.length === 2);
  assert.equal(h.sent.at(-1).route, 'withdraw');
});

test('a fresh grant in another tab survives a stale withdrawal button', async (t) => {
  const h = environment(t);
  await h.enroll();
  const s = [...h.bank.values()][0];
  beginRemoval(s);
  s.revoking = false;
  enable(s, win, noon, false, true, true, resultsRevision);
  s.permit.toolbox = true;
  const next = s.permit.epoch;
  await h.client.apply('withdraw');
  await h.advance();
  assert.equal([...h.bank.values()][0].permit.epoch, next);
  assert(!h.sent.some((r) => r.route === 'withdraw'));
});

test('separate toolbox consent preserves each legacy training scope, daily credentials and old refusal', async (t) => {
  for (const rev of [legacyTrainingRevision, boardRevision, trainingRevision]) {
    const h = environment(t);
    await until(() => h.client.view().offer);
    await h.enroll(choice(h.client, 'training'));
    const stored = () => [...h.bank.values()][0];
    const s = stored();
    delete s.permit.toolbox;
    s.permit.training.rev = rev;
    const token = s.days[0].token;
    const expected = structuredClone(s.permit);
    await h.advance();
    assert(h.client.view().legacy && !h.client.view().active && !h.client.view().offer);
    assert.equal(h.proxy.size, 0);
    const stale = choice(h.client, 'toolbox');
    s.decision++;
    await h.client.apply(stale);
    await h.advance();
    assert.deepEqual(stored().permit, expected);
    await h.client.apply(choice(h.client, 'toolbox'));
    await h.advance();
    assert.deepEqual(stored().permit, { ...expected, toolbox: true });
    assert.equal(stored().days[0].token, token);
    assert(h.client.view().active && !h.client.view().offer);
    assert.equal(h.sent.length, 1);
    await h.client.apply('withdraw');
    await until(() => !h.client.view().pending);
    assert.equal(h.sent.at(-1).body.keys[0].token, token);
    await h.client.apply(stale);
    assert(!h.client.view().offer && !h.client.view().granted);
  }
});

test('first use: one choice grants just presence, hill and own results; withdrawal never reopens it', async (t) => {
  const h = environment(t);
  await until(() => h.client.view().offer);
  const stale = choice(h.client, 'results');
  assert.equal(h.sent.length, 0);
  await h.enroll(stale);
  assert(h.client.view().resultsOnly);
  assert(!h.client.view().offer);
  assert.equal(h.sent[0].body.notice, resultsRevision);
  assert.deepEqual(h.sent[0].body.plugins, {});
  assert(!h.sent[0].body.usage && h.sent[0].body.battle && h.sent[0].body.shanhe);
  await h.client.apply('withdraw');
  await until(() => !h.client.view().pending);
  assert(!h.client.view().offer);
  await h.client.requestOffer();
  await h.client.apply(stale);
  assert(!h.client.view().active);
  assert(h.client.view().offer);
  await h.client.apply(choice(h.client, 'local'));
  await h.advance(12000);
  assert(!h.client.view().offer);
  assert.deepEqual(
    h.sent.map((x) => x.route),
    ['submit', 'withdraw']
  );
});

test('first use: switching players and concurrent declines invalidate earlier consent buttons', async (t) => {
  const h = environment(t);
  await until(() => h.client.view().offer);
  const stale = choice(h.client, 'results');
  h.self.ClientId++;
  await h.advance();
  await h.client.apply(stale);
  assert(h.client.view().offer);
  h.self.ClientId--;
  await h.advance();
  await h.client.apply(choice(h.client, 'local'));
  h.self.ClientId++;
  await h.advance();
  assert(h.client.view().offer);
  h.self.ClientId--;
  await h.advance();
  assert(!h.client.view().offer);
  await h.client.requestOffer();
  const old = choice(h.client, 'results');
  for (const s of h.bank.values()) s.decision++;
  await h.client.apply(old);
  assert(!h.client.view().active);
  assert.equal(h.sent.length, 0);
});

test('first use: storage failure cannot silently enroll or trap the player in a prompt', async (t) => {
  const h = environment(t, { canWrite: () => false });
  await until(() => h.client.view().offer);
  await h.client.apply(choice(h.client, 'results'));
  await h.advance(18000);
  assert(!h.client.view().offer && !h.client.view().active);
  assert.equal(h.sent.length, 0);
});

test('participant reports: reject other modes, rosters and clicks, count results once per receipt', () => {
  const s = blank();
  enable(s, win, noon, false, true, true, resultsRevision);
  const push = (n, mode, rows) =>
    record(s, win, noon, s.permit.epoch, 'battle', { ref: String(n).repeat(64), mode, rows });
  const self = [[0, 0, 1, 0]];
  push(0, 44, self);
  push(1, 26, [...self, [1, 1, 2, 1], [2, 0, 3, 0], [3, 1, 4, 1]]);
  record(s, win, noon, s.permit.epoch, 'plugin', ['shanhe-run', 1]);
  push(2, 26, self);
  push(3, 35, [[1, 0, 5, 1]]);
  push(4, 35, [[2, 1, 6, 255]]);
  const request = nextSend(s, 'browser');
  assert.equal(request.body.matches.length, 3);
  assert.deepEqual(request.body.plugins, {});
  assert(!s.days[0].results);
  ack(s, request, noon);
  ack(s, request, noon);
  push(2, 26, self);
  assert.equal(nextSend(s, 'browser'), null);
  assert.deepEqual(s.days[0].results, { 26: [1, 0, 0], 35: [0, 1, 1] });
  assert.equal(s.delivered, 3);
  clean(s, noon + 3 * day);
  assert(!s.days[0].received);
});

test('runner stats: defaults, one-sided approval and dismissing settings emit nothing', async (t) => {
  const h = environment(t);
  await until(() => h.client.view().ready);
  for (const bad of [{}, { ...options, accept: false }, { ...options, overseas: false }, null]) {
    await h.client.apply(bad);
    await h.advance(11001);
  }
  h.scene.SceneName = 'RogueLikeGameScene';
  h.turn();
  assert.equal(h.proxy.size, 0);
  assert.equal(h.manager.size, 0);
  assert.equal(h.sent.length, 0);
  assert.equal(h.bank.size, 0);
});
test('runner stats: unsupported origin never opens the reporting path', async (t) => {
  const h = environment(t, { site: 'https://example.invalid' });
  await h.client.apply(options);
  await h.advance();
  assert.equal(h.client.view().host, false);
  assert.equal(h.sent.length, 0);
});
test('runner stats: blocked local database prevents enrollment and cannot affect gameplay', async (t) => {
  const h = environment(t, { denied: true });
  await until(() => h.client.view().storageFault);
  await h.client.apply(options);
  await h.advance();
  assert.equal(h.sent.length, 0);
  assert.equal(h.proxy.size, 0);
});
test('runner stats: basic participation has no usage or settlement listeners', async (t) => {
  const h = environment(t);
  await h.enroll({ accept: true, overseas: true });
  h.turn();
  await h.advance(31000);
  assert.equal(h.sent.length, 1);
  assert.equal(h.proxy.size, 0);
  assert.equal(h.manager.size, 0);
  const b = h.sent[0].body;
  assert.deepEqual(
    [b.usage, b.battle, b.shanhe, b.hill, b.plugins, b.matches],
    [false, false, false, null, {}, []]
  );
  assert.match(b.token, /^[a-f0-9]{64}$/);
  assert.equal(b.notice, revision);
  assert.equal(b.day, dayAt(noon));
});
test('runner stats: different day or account has an independent scope, no backfill', async (t) => {
  const h = environment(t);
  h.scene.SceneName = 'RogueLikeGameScene';
  h.turn();
  await h.enroll();
  assert.equal(h.sent[0].body.hill.w, 0);
  await h.advance(day);
  await until(() => h.sent.some((r) => r.body.day === dayAt(noon + day)));
  assert.notEqual(h.sent[0].body.token, h.sent.at(-1).body.token);
  const n = h.sent.length,
    first = h.self.ClientId;
  h.self.ClientId = 9876123;
  h.turn();
  await h.advance(32000);
  assert.equal(h.client.view().active, false);
  assert.equal(h.sent.length, n);
  h.self.ClientId = first;
  await h.advance();
  assert.ok(h.client.view().active);
});
test('runner stats: one fight and one run are different events, duplicate reports ignored', async (t) => {
  const h = environment(t);
  h.scene.SceneName = 'RogueLikeGameScene';
  await h.enroll({ ...options, usage: false, battle: false });
  await h.advance();
  h.turn();
  h.proxy.fire('MsgGameOver', { Players: [{ SeatID: 0, userId: h.self.ClientId, Result: 0 }] });
  h.manager.GameOverData = { seasonId: 6, bWin: true, score: 2468 };
  h.manager.fire('CLIENT_ROGUE_GAMEOVER_REP');
  h.manager.fire('CLIENT_ROGUE_GAMEOVER_REP');
  await wait(25);
  await h.advance();
  assert.deepEqual(h.sent.at(-1).body.hill, {
    seen: 1,
    w: 1,
    l: 0,
    d: 0,
    clear: 1,
    fail: 0,
    scored: 1,
    points: 2468,
  });
  const json = JSON.stringify(h.sent);
  for (const value of [h.self.ClientId, h.self.NickName, 22558891, 'ClientId', 'chat', 'GameId'])
    assert(!json.includes(String(value)));
});
test('runner stats: spectator, escaped, unrelated seat, reconnect and unverified score excluded', async (t) => {
  const h = environment(t);
  h.scene.SceneName = 'RogueLikeGameScene';
  await h.enroll();
  h.scene.replay = true;
  h.turn(0);
  h.scene.replay = false;
  h.turn(1, 10000);
  h.proxy.fire('MsgGameTurnNtf');
  h.proxy.fire('MsgGameOver', { Players: [{ SeatID: 0, userId: h.self.ClientId, IsEscape: 1, Result: 0 }] });
  h.proxy.fire('MsgGameTurnNtf');
  h.proxy.fire('MsgReconnectGame');
  h.proxy.fire('MsgGameOver', { Players: [{ SeatID: 0, userId: h.self.ClientId, Result: 1 }] });
  h.manager.GameOverData = { seasonId: 9, bWin: true, score: 111 };
  h.manager.fire('CLIENT_ROGUE_GAMEOVER_REP');
  await wait(15);
  await h.advance(40000);
  assert.deepEqual(h.sent.at(-1).body.hill, { ...emptyHill(), seen: 1 });
});
test('runner stats: trusted button allowlist excludes stats UI, input text, placeholders and replayed clicks', async (t) => {
  const h = environment(t);
  const [toggle, action, stats] = h.root.querySelectorAll('button');
  const click = (target, isTrusted = true) => panelInteraction({ target, isTrusted });
  assert.deepEqual(click(toggle), ['shanhe-run', 0]);
  assert.deepEqual(click(action), ['shanhe-run', 1]);
  assert.equal(click(stats), null);
  assert.equal(click(toggle, false), null);
  toggle.setAttribute('aria-current', 'true');
  assert.equal(click(toggle), null);
  toggle.removeAttribute('aria-current');
  toggle.setAttribute('data-market-placeholder', '1');
  assert.equal(click(toggle), null);
  toggle.removeAttribute('data-market-placeholder');
  toggle.dataset.pluginToggle = 'personalText';
  assert.equal(click(toggle), null);
  action.disabled = true;
  assert.equal(click(action), null);
});
test('runner stats: withdraw while offline, retry only with removal proof, never resume by itself', async (t) => {
  let offline = false;
  const h = environment(t, {
    request: async () => {
      if (offline) throw Error('offline');
      return { ok: true };
    },
  });
  await h.enroll();
  const token = h.sent[0].body.token;
  offline = true;
  await h.client.apply('withdraw');
  await until(() => h.client.view().fault);
  assert.equal(h.client.view().active, false);
  assert.equal(h.proxy.size, 0);
  h.turn();
  offline = false;
  await h.client.retry();
  await h.advance(60000);
  assert.deepEqual(
    h.sent.map((r) => r.route),
    ['submit', 'withdraw', 'withdraw']
  );
  assert.deepEqual(h.sent[1].body, { keys: [{ day: dayAt(noon), token }] });
  assert.equal(h.client.view().pending, false);
  assert.match(h.client.view().info, /已确认撤回/);
});
test('runner stats: dispose cancels pending receipt and cannot resurrect subscription', async (t) => {
  let cancelled = false;
  const h = environment(t, {
    request: (_, signal) =>
      new Promise((resolve) =>
        signal.addEventListener(
          'abort',
          () => {
            cancelled = true;
            resolve({ ok: true });
          },
          { once: true }
        )
      ),
  });
  await until(() => h.client.view().ready);
  await h.client.apply(options);
  await until(() => h.sent.length > 0);
  assert.deepEqual(h.scope.dispose(), []);
  await wait(5);
  assert(cancelled);
  assert.equal(h.proxy.size, 0);
  assert.equal(h.manager.size, 0);
  assert.equal(h.client.view().active, false);
  assert.equal(h.client.view().last, 0);
  await h.advance(61000);
  assert.equal(h.sent.length, 1);
});
test('runner stats: earlier acknowledgement cannot consume a newer counter or undo withdrawal', () => {
  const s = sharing(),
    auth = s.permit.epoch;
  record(s, win, noon, auth, 'plugin', ['shanhe-run', 0]);
  const first = nextSend(s, 'browser');
  record(s, win, noon, auth, 'plugin', ['shanhe-run', 1]);
  ack(s, first, noon + 1);
  const second = nextSend(s, 'browser');
  assert.deepEqual(first.body.plugins, { 'shanhe-run': [1, 0] });
  assert.deepEqual(second.body.plugins, { 'shanhe-run': [1, 1] });
  beginRemoval(s);
  ack(s, second, noon + 2);
  assert.equal(enrolled(s), false);
  const removal = nextSend(s, 'browser');
  assert.equal(removal.route, 'withdraw');
  assert.deepEqual(Object.keys(removal.body.keys[0]).sort(), ['day', 'token']);
  ack(s, removal, noon + 3);
  assert.equal(s.days.length, 0);
  enable(s, win, noon + 5, true, true, true);
  record(s, win, noon + 6, auth, 'presence', null);
  assert.equal(nextSend(s, 'browser'), null);
});
test('runner stats: three-day resend limit and 30-day withdrawal window', () => {
  const s = sharing();
  for (let i = 0; i < 31; i++) record(s, win, noon + i * day, s.permit.epoch, 'hill', { kind: 'd' });
  clean(s, noon + 30 * day);
  assert.equal(s.days.filter((d) => d.dirty).length, 3);
  assert.equal(s.days.length, 30);
  beginRemoval(s);
  assert.equal(nextSend(s, 'browser').body.keys.length, 30);
});
test('runner stats: opt-outs and score boundaries are enforced before network transmission', () => {
  const s = sharing({ ...options, usage: false, battle: false });
  record(s, win, noon, s.permit.epoch, 'plugin', ['shanhe-run', 1]);
  record(s, win, noon, s.permit.epoch, 'battle', {});
  assert.equal(nextSend(s, 'browser'), null);
  record(s, win, noon, s.permit.epoch, 'hill', { kind: 'fail', score: -1 });
  const packet = nextSend(s, 'browser').body;
  assert.equal(packet.hill.scored, 0);
  assert.equal(packet.hill.fail, 1);
  assert.deepEqual(packet.plugins, {});
  assert.deepEqual(packet.matches, []);
  const h = emptyHill();
  for (let i = 0; i < 1200; i++) assert(countHill(h, { kind: 'w' }));
  assert(!countHill(h, { kind: 'w' }));
  assert(!countHill(h, { kind: 'unknown' }));
});
test('runner stats: a second tab that has withdrawn prevents new submissions from stale state', async (t) => {
  const h = environment(t);
  await h.enroll();
  const stored = [...h.bank.values()][0];
  beginRemoval(stored);
  h.scene.SceneName = 'RogueLikeGameScene';
  await h.advance(500);
  h.turn();
  await h.advance(30000);
  assert.deepEqual(
    h.sent.map((r) => r.route),
    ['submit', 'withdraw']
  );
  assert(!h.client.view().active);
  assert.equal(h.proxy.size, 0);
  assert.equal(h.manager.size, 0);
});
test('runner stats: a failed withdrawal write pauses observation and retries only removal', async (t) => {
  let good = true;
  const h = environment(t, { canWrite: () => good });
  await h.enroll();
  good = false;
  await h.client.apply('withdraw');
  assert(h.client.view().failedStop);
  assert(!h.client.view().active);
  h.turn();
  await h.advance(35000);
  assert.equal(h.sent.length, 1);
  assert.equal(h.proxy.size, 0);
  good = true;
  await h.client.retry();
  await until(() => !h.client.view().pending);
  assert.deepEqual(
    h.sent.map((r) => r.route),
    ['submit', 'withdraw']
  );
});
test('unknown notices stop collection and preserve removal credentials until explicit withdrawal', async (t) => {
  const h = environment(t);
  await h.enroll();
  const stored = [...h.bank.values()][0];
  stored.permit.rev = 'retired';
  await h.advance(11000);
  await h.advance(60000);
  assert.equal(h.sent.length, 1);
  assert(h.client.view().unsupported);
  assert(!h.client.view().offer);
  await h.client.apply('withdraw');
  await until(() => h.sent.length === 2);
  assert.deepEqual(
    h.sent.map((r) => r.route),
    ['submit', 'withdraw']
  );
  assert.equal(h.proxy.size, 0);
  assert(!h.client.view().active);
});

test('a failed stop on a dead journal reopens storage and retries with the original proof', async (t) => {
  let closed = false;
  const h = environment(t, { canAccess: (id) => !closed || id > 1 });
  await h.enroll();
  closed = true;
  await h.client.apply('withdraw');
  assert(h.client.view().pending && !h.client.view().active);
  assert.equal(h.proxy.size, 0);
  await h.client.retry();
  await h.advance();
  assert.deepEqual(
    h.sent.map((r) => r.route),
    ['submit', 'withdraw']
  );
  assert.equal(h.sent[1].body.keys[0].token, h.sent[0].body.token);
  assert(!h.client.view().pending && !h.client.view().granted);
});

test('a failed stop survives switching away and back without cancelling a different player', async (t) => {
  let good = true;
  const h = environment(t, { canWrite: () => good });
  await h.enroll();
  good = false;
  await h.client.apply('withdraw');
  assert(h.client.view().failedStop);
  good = true;
  h.self.ClientId++;
  await h.advance();
  assert(!h.client.view().pending);
  await h.enroll();
  h.self.ClientId--;
  await h.advance();
  await h.client.retry();
  await h.advance();
  assert.deepEqual(
    h.sent.map((r) => r.route),
    ['submit', 'submit', 'withdraw']
  );
  assert.equal(h.sent[2].body.keys[0].token, h.sent[0].body.token);
  assert.notEqual(h.sent[2].body.keys[0].token, h.sent[1].body.token);
  assert(!h.client.view().active);
});

test('a stale tab withdraws a changed decision on the same grant, never a replacement grant', async (t) => {
  for (const replace of [false, true]) {
    const h = environment(t);
    await h.enroll();
    const s = [...h.bank.values()][0];
    s.decision++;
    if (replace) s.permit.epoch = 'b'.repeat(64);
    const grant = s.permit.epoch;
    await h.client.apply('withdraw');
    await h.advance();
    const current = [...h.bank.values()][0];
    assert.equal(h.sent.filter((req) => req.route === 'withdraw').length, replace ? 0 : 1);
    assert.equal(current.permit?.epoch, replace ? grant : undefined);
    assert.equal(h.client.view().active, replace);
    assert.equal(h.ctx.window.localStorage.length, 0);
  }
});

test('a reload between the stop click and journal commit can only withdraw', async (t) => {
  let snapshot;
  const h = environment(t, {
    canWrite() {
      if (snapshot) snapshot();
      return true;
    },
  });
  await h.enroll();
  const marker = 'sgs-stats-stop:' + [...h.bank.values()][0].permit.epoch;
  let bank, flag;
  snapshot = () => {
    snapshot = null;
    flag = h.ctx.window.localStorage.getItem(marker);
    bank = structuredClone(h.bank);
  };
  await h.client.apply('withdraw');
  assert.equal(flag, '1');
  h.client.dispose();
  const fresh = environment(t, {
    bank,
    before(ctx) {
      ctx.window.localStorage.setItem(marker, flag);
    },
  });
  await until(() => fresh.sent.length && !fresh.client.view().pending);
  assert.deepEqual(fresh.sent.map((r) => r.route), ['withdraw']);
  assert.equal(fresh.ctx.window.localStorage.length, 0);
  assert(!fresh.client.view().active);
});

test('failure to commit the withdrawal receipt reopens the journal on the first retry', async (t) => {
  let closed = false;
  const h = environment(t, {
    canAccess: (id) => !closed || id > 1,
    request(req) {
      if (req.route === 'withdraw') closed = true;
      return { ok: true };
    },
  });
  await h.enroll();
  await h.client.apply('withdraw');
  await until(() => h.client.view().fault);
  assert(h.client.view().pending && !h.client.view().active);
  await h.client.retry();
  assert(!h.client.view().pending);
  assert.deepEqual(
    h.sent.map((r) => r.route),
    ['submit', 'withdraw', 'withdraw']
  );
  assert.deepEqual(h.sent[1].body, h.sent[2].body);
  assert.equal(h.ctx.window.localStorage.length, 0);
});

test('reloading after a failed stop fences the stored grant before observation and clears its marker', async (t) => {
  let good = true;
  const h = environment(t, { canWrite: () => good });
  await until(() => h.client.view().offer);
  await h.enroll(choice(h.client, 'training'));
  const s = [...h.bank.values()][0];
  queueTraining(h);
  assert.equal(h.ctx.window.localStorage.length, 0);
  good = false;
  await h.client.apply('withdraw');
  const marker = 'sgs-stats-stop:' + s.permit.epoch;
  assert.deepEqual(Object.entries(h.ctx.window.localStorage), [[marker, '1']]);
  h.client.dispose();
  const fresh = environment(t, {
    bank: h.bank,
    before(ctx) {
      ctx.window.localStorage.setItem(marker, '1');
    },
  });
  await until(() => fresh.sent.length && !fresh.client.view().pending);
  assert.deepEqual(
    fresh.sent.map((r) => r.route),
    ['withdraw']
  );
  assert.equal(fresh.sent[0].body.keys[0].token, s.days[0].token);
  assert.equal(fresh.ctx.window.localStorage.length, 0);
  assert.equal(fresh.proxy.size, 0);
  assert(!fresh.client.view().active && !fresh.client.view().offer);
});

test('a stop marker from another tab acts only on its grant and ignores unrelated storage events', async (t) => {
  const h = environment(t);
  await h.enroll();
  const w = h.ctx.window;
  const marker = 'sgs-stats-stop:' + [...h.bank.values()][0].permit.epoch;
  const other = 'sgs-stats-stop:' + 'f'.repeat(64);
  const announce = (key) => w.dispatchEvent(new w.StorageEvent('storage', { key, newValue: '1' }));
  w.localStorage.setItem(other, '1');
  announce(other);
  announce(marker); // A synthetic event with no persisted marker is harmless.
  assert(h.client.view().active);
  w.localStorage.setItem(marker, '1');
  announce(marker);
  assert(!h.client.view().active && h.client.view().pending);
  await until(() => !h.client.view().pending);
  assert.deepEqual(
    h.sent.map((r) => r.route),
    ['submit', 'withdraw']
  );
  assert.deepEqual(Object.entries(w.localStorage), [[other, '1']]);
});

test('retry pressed during a pending withdrawal runs once when that attempt fails', async (t) => {
  let rejectFirst;
  const h = environment(t, {
    request(req) {
      if (req.route === 'withdraw' && !rejectFirst) {
        return new Promise((_, reject) => {
          rejectFirst = reject;
        });
      }
      return { ok: true };
    },
  });
  await h.enroll();
  await h.client.apply('withdraw');
  await until(() => rejectFirst);
  h.client.retry();
  h.client.retry();
  rejectFirst(Error('offline'));
  await until(() => !h.client.view().pending);
  assert.deepEqual(
    h.sent.map((r) => r.route),
    ['submit', 'withdraw', 'withdraw']
  );
  assert.deepEqual(h.sent[1].body, h.sent[2].body);
});

test('retaining results only invalidates stale training clicks on the same grant', async (t) => {
  const h = environment(t);
  await until(() => h.client.view().offer);
  await h.enroll(choice(h.client, 'results'));
  await h.client.requestOffer();
  const stale = choice(h.client, 'training');
  await h.client.apply(choice(h.client, 'local'));
  await h.advance();
  await h.client.requestOffer();
  await h.client.apply(stale);
  await h.advance();
  assert(h.client.view().offer && !h.client.view().training && h.client.view().active);
});

function queueTraining(h, count = 2) {
  const s = [...h.bank.values()][0];
  for (let i = 0; i < count; i++) {
    record(s, win, noon, s.permit.epoch, 'training', {
      mode: 1,
      seat: 0,
      outcome: 0,
      events: [
        [1, 0],
        [4, 0, i + 1],
        [12, 0, 0, 2],
      ],
    });
  }
  assert.equal(s.days[0].aiQueue.length, count);
}

test('a rejected training grant halts later games and keeps only removal proof until confirmation', async (t) => {
  let offline = true;
  const h = environment(t, {
    request(req) {
      if (req.ai) throw Error('consent');
      if (req.route === 'withdraw' && offline) throw Error('offline');
      return { ok: true };
    },
  });
  await until(() => h.client.view().offer);
  await h.enroll(choice(h.client, 'training'));
  queueTraining(h);
  await h.advance();
  assert(!h.client.view().active && h.client.view().pending && !h.client.view().training);
  assert.equal(h.proxy.size, 0);
  const s = [...h.bank.values()][0];
  assert.equal(s.permit, null);
  assert.deepEqual(s.days, [{ day: dayAt(noon), token: h.sent[0].body.token }]);
  h.turn();
  await h.advance(30000);
  offline = false;
  await h.client.retry();
  await h.advance();
  assert.equal(h.sent.filter((r) => r.ai).length, 1);
  assert(h.sent.slice(2).length && h.sent.slice(2).every((r) => r.route === 'withdraw'));
  assert(!h.client.view().pending && !h.client.view().offer);
});

test('authorization rejection pauses a broken journal before further training can leave', async (t) => {
  let good = true;
  const h = environment(t, {
    canWrite: () => good,
    request(req) {
      if (req.ai) {
        good = false;
        return { ok: false, error: 'consent' };
      }
      return { ok: true };
    },
  });
  await until(() => h.client.view().offer);
  await h.enroll(choice(h.client, 'training'));
  queueTraining(h);
  await h.advance();
  assert(h.client.view().pending && !h.client.view().active);
  await h.advance(60000);
  assert.equal(h.sent.filter((r) => r.ai).length, 1);
  good = true;
  await h.client.retry();
  await h.advance();
  assert.deepEqual(
    h.sent.map((r) => r.route),
    ['submit', 'submit', 'withdraw']
  );
  assert(!h.client.view().granted && !h.client.view().pending);
});

test('a malformed game is isolated without revoking the permit for a valid next game', async (t) => {
  let sent = 0;
  const h = environment(t, {
    request(req) {
      if (req.ai && ++sent === 1) throw Error('events');
      return { ok: true, recorded: 1, complete: true };
    },
  });
  await until(() => h.client.view().offer);
  await h.enroll(choice(h.client, 'training'));
  queueTraining(h);
  await h.advance();
  await h.advance();
  const view = h.client.view();
  assert(view.active && view.training && !view.pending);
  assert.equal(view.trainingPending, 0);
  assert.equal(view.trainingSkipped, 1);
  assert.equal(view.trainingSent, 1);
  assert.equal(sent, 2);
});

test('a delayed rejection cannot clear a new grant made elsewhere', async (t) => {
  let fresh;
  const h = environment(t, {
    request(req) {
      if (!req.ai) return { ok: true };
      const s = [...h.bank.values()][0];
      beginRemoval(s);
      s.revoking = false;
      enable(s, win, noon, false, true, true, resultsRevision);
      s.permit.toolbox = true;
      fresh = s.permit.epoch;
      throw Error('consent');
    },
  });
  await until(() => h.client.view().offer);
  await h.enroll(choice(h.client, 'training'));
  queueTraining(h);
  await h.advance();
  await h.advance();
  assert(fresh);
  assert.equal([...h.bank.values()][0].permit.epoch, fresh);
  assert(h.client.view().active && !h.client.view().training);
  assert(!h.sent.some((r) => r.route === 'withdraw'));
});
test('runner stats: a new Beijing day takes priority over an interrupted previous day', () => {
  const s = sharing(),
    yesterday = Date.parse('2026-12-22T15:59:59.500Z'),
    today = yesterday + 1000;
  record(s, win, yesterday, s.permit.epoch, 'hill', { kind: 'w' });
  record(s, win, today, s.permit.epoch, 'presence', null);
  const req = nextSend(s, 'browser', dayAt(today));
  assert.equal(req.body.day, '2026-12-23');
  assert.equal(req.body.hill.w, 0);
  ack(s, req, today);
  const retry = nextSend(s, 'browser', dayAt(today));
  assert.equal(retry.body.day, '2026-12-22');
  assert.equal(retry.body.hill.w, 1);
  assert.notEqual(req.body.token, retry.body.token);
});
test('runner stats: malformed or conflicting matches cannot block later valid records', () => {
  const s = sharing();
  const add = (m) => record(s, win, noon, s.permit.epoch, 'battle', m);
  const r = { ref: 'a'.repeat(64), mode: 26, rows: [[0, 1, 35, 0]] };
  for (const bad of [
    { ...r, mode: 0 },
    { ...r, ref: 'raw' },
    { ...r, rows: [[4, 0, 1, 0]] },
    { ...r, rows: [[1, 0, 'nickname', 0]] },
    { ...r, rows: [[0, 0, 35, 1, 'extra']] },
  ])
    add(bad);
  assert.equal(nextSend(s, 'browser'), null);
  add(r);
  add(r);
  add({ ...r, ref: 'b'.repeat(64) });
  const first = nextSend(s, 'browser');
  assert.equal(first.body.matches.length, 2);
  rejectRound(s, first);
  const retry = nextSend(s, 'browser');
  assert.deepEqual(retry.body.matches, [r]);
  rejectRound(s, retry);
  const last = nextSend(s, 'browser');
  assert.equal(last.body.matches[0].ref, 'b'.repeat(64));
  ack(s, last, noon + 1);
  assert.equal(s.skipped, 1);
  assert.equal(s.delivered, 1);
  assert.equal(nextSend(s, 'browser'), null);
});
test('runner stats: HTTPS only, no cookies, referer, redirect, account or unconfirmed success', async () => {
  const s = sharing();
  record(s, win, noon, s.permit.epoch, 'presence', null);
  const req = nextSend(s, 'microclient');
  let code = 0;
  const env = {
    setTimeout,
    clearTimeout,
    fetch: async (url, init) => {
      assert.equal(new URL(url).protocol, 'https:');
      assert.equal(url, origin + '/v1/submit');
      assert.equal(init.credentials, 'omit');
      assert.equal(init.redirect, 'error');
      assert.equal(init.referrerPolicy, 'no-referrer');
      assert.equal(init.mode, 'cors');
      assert.equal(JSON.parse(init.body).platform, 'microclient');
      return { ok: true, json: async () => (code ? { ok: true, recorded: 0 } : { ok: true }) };
    },
  };
  await assert.rejects(() => send(env, req, new AbortController().signal, origin), /reply/);
  code = 1;
  assert.equal((await send(env, req, new AbortController().signal, origin)).recorded, 0);
  env.fetch = async () => ({ ok: true, json: async () => ({ ok: false, error: 'consent' }) });
  await assert.rejects(() => send(env, req, new AbortController().signal, origin), /consent/);
});
test('each old training account is prompted once; keep does not rotate consent or affect another account', async (t) => {
  const h = environment(t);
  const active = () => [...h.bank.values()].at(-1);
  for (const rev of [legacyTrainingRevision, boardRevision]) {
    await until(() => h.client.view().offer);
    await h.enroll(choice(h.client, 'training'));
    // Recreate a stored decision from an older installation. Switch away
    // and back to exercise the ordinary login path, not requestOffer().
    const s = active();
    s.permit.training.rev = rev;
    delete s.trainingDecision;
    const prior = structuredClone(s.permit);
    h.self.ClientId += 40;
    await h.advance();
    h.self.ClientId -= 40;
    await h.advance();
    assert(h.client.view().training && h.client.view().offer && !h.client.view().extendedTraining);
    const stale = choice(h.client, 'training');
    await h.client.apply(choice(h.client, 'local'));
    await h.advance(16000);
    assert.equal(active().trainingDecision, trainingRevision);
    assert.deepEqual(active().permit, prior);
    assert(!h.client.view().offer && h.client.view().active);
    h.self.ClientId += 40;
    await h.advance();
    h.self.ClientId -= 40;
    await h.advance();
    assert(!h.client.view().offer);
    h.client.requestOffer();
    await h.client.apply(stale);
    assert.deepEqual(active().permit, prior);
    assert(h.client.view().offer);
    await h.client.apply(choice(h.client, 'training'));
    await h.advance();
    assert(h.client.view().extendedTraining && !h.client.view().offer);
    assert.equal(active().permit.training.rev, trainingRevision);
    assert.notEqual(active().permit.epoch, prior.epoch);
    await h.client.apply('withdraw');
    await h.advance();
    assert(!h.client.view().active && !h.client.view().offer);
    h.self.ClientId++;
    await h.advance();
  }
});
test('retaining a prior training grant in a different tab closes a stale upgrade without extending it', async (t) => {
  const h = environment(t);
  await until(() => h.client.view().offer);
  await h.enroll(choice(h.client, 'training'));
  const s = [...h.bank.values()][0];
  s.permit.training.rev = boardRevision;
  delete s.trainingDecision;
  h.self.ClientId++;
  await h.advance();
  h.self.ClientId--;
  await h.advance();
  assert(h.client.view().offer);
  const stale = choice(h.client, 'training');
  s.trainingDecision = trainingRevision;
  s.decision++;
  await h.client.apply(stale);
  await h.advance();
  assert(!h.client.view().offer && !h.client.view().extendedTraining && h.client.view().training);
});

import { requireStatsDomain } from '../src/shared/stats/endpoint.js';
const origin = 'https://stats.invalid';
test('statistics require an HTTPS domain before any request', async () => {
  for (const bad of ['', 'https://127.0.0.1', 'https://0x7f000001', 'https://[::1]', 'http://stats.invalid', 'https://user@stats.invalid'])
    assert.throws(() => requireStatsDomain(bad));
  if (!configuredOrigin) await assert.rejects(send({}, {}, new AbortController().signal), /Invalid URL/);
});

test('another tab can commit the matching withdrawal receipt before our retry', async (t) => {
  const h = environment(t, {
    request(req) {
      if (req.route === 'withdraw') throw Error('offline');
      return { ok: true };
    },
  });
  await h.enroll();
  await h.client.apply('withdraw');
  await until(() => h.client.view().fault);
  assert(h.client.view().pending);
  const saved = [...h.bank.values()][0];
  ack(saved, h.sent.at(-1), noon, { ok: true, removed: 1 });
  await h.advance();
  assert.equal(h.client.view().pending, false);
  assert.equal(h.client.view().fault, '');
  assert.match(h.client.view().info, /服务器已确认撤回/);
  assert.deepEqual(h.sent.map(r => r.route), ['submit', 'withdraw']);
});

for (const old of ['legacy', 'toolbox', 'custom']) test('independent study retires ' + old + ' grants and never resends their queues', async t => {
  const first = environment(t);
  await until(() => first.client.view().offer);
  await first.enroll(old === 'custom' ? options : choice(first.client, 'training'));
  first.scope.dispose();
  const saved = [...first.bank.values()][0];
  if (old === 'legacy') delete saved.permit.toolbox;
  const token = saved.days[0].token;
  saved.days[0].dirty = true;
  saved.days[0].aiQueue = [{ secret: 'old' }];
  const setup = { bank: first.bank, before(ctx) { ctx.study = true; ctx.runnerEnabled = () => true; } };
  const h = environment(t, setup);
  await until(() => h.client.view().ready);
  await h.advance();
  assert.equal(h.proxy.size, 0);
  assert.equal(h.sent.length, 0);
  assert(!h.client.view().granted && h.client.view().retired);
  assert.deepEqual([...h.bank.values()][0].days, []);
  assert(!JSON.stringify([...h.bank.values()]).includes('aiQueue'));
  await h.client.apply(choice(h.client, 'toolbox'));
  assert(!h.client.view().active);
  if (old !== 'legacy') {
    // The rejected legacy action schedules a journal refresh. Finish that
    // event turn before simulating a separate click to open the new offer.
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.sent.length, 0);
    assert.equal(h.client.view().granted, false);
    await h.client.requestOffer();
    await until(() => h.client.view().offer);
    await h.enroll(choice(h.client, 'results'));
    assert(!h.client.view().training);
    assert.equal(h.sent.length, 1);
    assert.notEqual(h.sent[0].body.token, token);
    assert.deepEqual(h.sent[0].body.matches, []);
    h.scope.dispose();
    const next = environment(t, setup);
    await until(() => next.client.view().active);
    assert(!next.client.view().training);
    await next.client.apply('withdraw');
    await next.advance();
    await next.advance();
    assert.deepEqual(next.sent.map(r => r.route), ['withdraw','withdraw']);
    assert.equal(next.sent[1].body.keys[0].token, token);
    assert(!next.client.view().pending && !next.client.view().retired);
  } else {
    await h.client.apply('withdraw');
    await until(() => !h.client.view().pending);
    assert.deepEqual(h.sent.map(r => r.route), ['withdraw']);
    assert.equal(h.sent[0].body.keys[0].token, token);
  }
});

test('study retries an archived withdrawal after storage failure, reload and network failure', async t => {
  const original = environment(t);
  await until(() => original.client.view().offer);
  await original.enroll(choice(original.client, 'training'));
  original.scope.dispose();
  const bank = original.bank;
  const old = [...bank.values()][0], marker = 'sgs-stats-stop:' + old.permit.epoch;
  const token = old.days[0].token;
  let writable = true, offline = true;
  const first = environment(t, {bank, before(ctx){ ctx.study = true; }, canWrite:()=>writable});
  await until(() => first.client.view().retired);
  writable = false;
  await first.client.apply('withdraw');
  assert.equal(first.ctx.window.localStorage.getItem(marker), '1');
  first.scope.dispose();
  const second = environment(t, {bank,
    before(ctx){ ctx.study = true; ctx.window.localStorage.setItem(marker,'1'); },
    request(){ if(offline) throw Error('offline'); return {ok:true,removed:1}; },
  });
  await until(() => second.sent.length && second.client.view().pending);
  assert.equal(second.proxy.size,0);
  offline = false;
  await second.client.retry();
  await until(() => !second.client.view().pending);
  assert.equal(second.ctx.window.localStorage.getItem(marker), null);
  assert.deepEqual(second.sent.map(r=>[r.route,r.body.keys[0].token]), [['withdraw',token],['withdraw',token]]);
});

test('study accepts a new explicit training choice but the old core cannot reuse it', async t => {
  const h = environment(t,{ before(ctx){ctx.study = true;} });
  await until(() => h.client.view().offer);
  await h.enroll(choice(h.client,'training'));
  queueTraining(h);
  await h.advance();
  assert(h.sent.some(r=>r.ai));
  h.scope.dispose();
  const older = environment(t,{bank:h.bank});
  await until(()=>older.client.view().ready);
  await older.advance();
  assert(!older.client.view().active);
  assert.equal(older.sent.length,0);
  assert.equal(older.proxy.size,0);
});
