import { currentChoices } from './choices.js';
import { advance, reconnect, visibleEvent } from './events.js';
import { nativeFrame, visibleBoard } from './scene.js';
import { fail } from './protocol.js';
import { nonce } from './values.js';

const same = (left, right) => left.length === right.length && right.every((x, i) => left[i] === x);
const promptEvents = /^(?:MsgGameTurnNtf|GsCGamephaseNtf|MsgClientOperateInGameNtf|GsCRoleOptTargetNtf|SmsgGameSetCharacter|GsCGuoZhanSetCharacter|MsgGameOver)$/;
const inRound = stage => ['playing', 'settlement', 'selecting'].includes(stage);
const settle = ms => new Promise(resolve => setTimeout(resolve, ms));

// One reader per authorised live connection. The event bus never retains
// native nodes. A polling timer exists only during an explicit recording.
export function createReader(ctx, { now = Date.now, wait = settle } = {}) {
  const { win, game, journal, owner, current } = ctx;
  const account = owner();
  let recent = {}, version = 0, previous, cursor, pending = [], drops = 0;
  let watch, timer, stopped = false, busy = false, epoch = 1, deal = 0;
  let latestSeq = journal.seq, lastHash, captureAt = 0, settlementAt;
  const used = new Set();
  function check() {
    if (stopped || !current() || !account || owner() !== account) fail('ACCOUNT_CHANGED');
  }
  function clearState() {
    recent = {};
    cursor = null;
    version++;
  }
  function queue(event) {
    if (!watch) return;
    if (pending.length < 256) pending.push(event);
    else drops++;
    schedule(0);
  }
  function observe(raw) {
    if (stopped || !current() || owner() !== account || ctx.deckEvents?.accepts(raw) === false) return;
    const event = visibleEvent(raw);
    latestSeq = raw.seq;
    if (!event) return;
    if (event.type === 'MsgGamePlayCardNtf' && !event.resumed) { clearState(); deal++; }
    if (event.type === 'ClientLeavetableRep' || event.type === 'ClientSitdownRep') { clearState(); epoch++; }
    if (event.type === 'toolbox:gap' || reconnect(event)) { clearState(); epoch++; }
    if (promptEvents.test(event.type)) version++;
    advance(recent, event);
    queue(event);
  }
  const release = journal.subscribe(observe);

  function frame() {
    check();
    const f = nativeFrame(ctx), s = f.status;
    const changed = previous && (f.proxy !== previous.proxy || f.proxy?.ConnId !== previous.connection ||
      s.roomId !== previous.roomId || s.connected !== previous.connected ||
      (s.gameId && previous.gameId && s.gameId !== previous.gameId) ||
      (!inRound(s.stage) && inRound(previous.stage)));
    if (changed) {
      clearState();
      epoch++;
      queue({ type: 'connection-or-table', at: now(), previousStage: previous.stage, stage: s.stage });
    }
    previous = { roomId: s.roomId, gameId: s.gameId, proxy: f.proxy, connection: f.proxy?.ConnId, stage: s.stage, connected: s.connected };
    if (recent.gameId && s.gameId && recent.gameId !== s.gameId) clearState();
    if (recent.result && s.stage === 'playing') { s.stage = 'settlement'; s.stageName = '结算'; }
    if (s.stage === 'settlement' && recent.gameId) s.gameId ??= recent.gameId;
    Object.assign(s, { epoch, deal, at: now() });
    check();
    return f;
  }
  function sample(withBoard = true) {
    return game.withSceneCycle(() => {
      const f = frame(), status = f.status;
      const { state, objects, actions, remaining } = currentChoices(f);
      const key = JSON.stringify([version, status.window, status.account, status.server, status.roomId, status.mode,
        status.gameId, status.stage, status.seat, status.epoch, status.deal, state]);
      const at = now();
      const restarted = remaining > 0 && cursor?.remaining != null && remaining > cursor.remaining + 1;
      if (!cursor || cursor.key !== key || !same(cursor.objects, objects) || restarted) {
        cursor = { key, objects, id: nonce(win), deadline: remaining > 0 ? at + remaining * 1000 : null };
      } else if (remaining > 0) {
        cursor.deadline = Math.min(cursor.deadline ?? Infinity, at + remaining * 1000);
      }
      cursor.remaining = remaining;
      if (cursor.deadline != null && cursor.deadline <= at) {
        state.blocked = '提示已过期'; state.choices = [];
      }
      const prompt = { ...state, id: state.choices.length ? cursor.id : null, remaining, deadline: cursor.deadline };
      if (used.has(prompt.id)) {
        prompt.blocked = '本提示已处理，等待游戏更新'; prompt.choices = []; prompt.id = null;
      }
      const data = { status, ...(withBoard && { board: visibleBoard(f, recent) }), prompt };
      check();
      return { data, actions, key, context: f };
    });
  }
  function schedule(ms = 240) {
    if (!watch || stopped) return;
    if (timer && ms) return;
    if (timer) win.clearTimeout(timer);
    timer = win.setTimeout(() => {
      timer = null;
      try { flush(); } catch { drops++; }
      schedule();
    }, ms);
  }
  function flush(force = false, provided) {
    if (!watch || stopped || !current()) return;
    const data = provided ?? sample().data;
    const { at, ...status } = data.status;
    const { remaining, deadline, ...prompt } = data.prompt;
    // The native result window can appear a task before the journal delivers
    // the roster. Keep recording until the result and any input reply arrive.
    if (status.stage !== 'settlement') settlementAt = null;
    else settlementAt ??= at;
    const settling = status.stage === 'settlement' &&
      (busy || !data.board.result?.length && at - settlementAt < 1500);
    const hash = JSON.stringify([status, data.board, prompt, settling]);
    if (!force && !pending.length && !drops && lastHash === hash && at - captureAt < 5000) return;
    const events = pending.splice(0);
    const missing = drops;
    drops = 0;
    const active = ['playing', 'settlement'].includes(status.stage);
    if (active) watch.playingAt ??= at;
    if (events.some(e => e.type === 'MsgGamePlayCardNtf')) watch.seenDeal = true;
    const partial = active && !!journal.incomplete &&
      (watch.seenDeal || at - watch.playingAt >= 1000 || status.stage === 'settlement' && !settling);
    const sent = watch.send({
      type: 'frame', watchId: watch.id, at, journal: latestSeq, seq: ++watch.seq,
      events, missing, settling, partial, ...data,
    });
    if (!sent) drops += missing + events.length + 1;
    else { captureAt = at; lastHash = hash; }
  }
  function begin(id, send) {
    if (watch) fail('ALREADY_WATCHING');
    check();
    watch = { id, seq: 0, send };
    try { flush(true); schedule(); }
    catch (error) { stop(); throw error; }
    return { watchId: id, recording: true };
  }
  function stop(id) {
    if (id && (!watch || id !== watch.id)) fail('NOT_WATCHING');
    if (id && current()) flush(true);
    if (timer) win.clearTimeout(timer);
    const summary = { watchId: watch?.id, frames: watch?.seq, missing: drops };
    pending = []; lastHash = null; settlementAt = null; timer = watch = null; drops = 0;
    return summary;
  }
  async function act(params, authorised) {
    if (busy) fail('BUSY');
    check();
    if (used.has(params.prompt)) fail('DUPLICATE');
    const { data, actions, context, key } = sample(!!watch);
    if (data.prompt.id !== params.prompt) fail('STALE');
    const step = actions.get(JSON.stringify([params.action, params.args]));
    if (!step) fail('INVALID_CHOICE');
    // The selection is checked again on this turn, after native reads. No
    // promise, timer or second delivery is allowed before consuming the ID.
    if (watch) flush(false, data);
    if (!authorised()) fail('REVOKED');
    check();
    busy = true;
    used.add(params.prompt);
    if (used.size > 256) used.delete(used.values().next().value);
    const action = { ...step.descriptor, prompt: params.prompt, at: now() };
    queue({ type: 'input', ...action });
    let outcome = 'unknown';
    try {
      const reply = step.run();
      if (reply === false) outcome = 'rejected';
      else {
        if (reply?.then) Promise.resolve(reply).catch(() => {});
        for (const ms of [0, 40, 110, 250]) {
          if (ms) await wait(ms);
          if (stopped || !current() || owner() !== account) break;
          const after = sample(false);
          const before = data.status, next = after.data.status;
          if (before.epoch !== next.epoch || before.roomId !== next.roomId || before.gameId && next.gameId && before.gameId !== next.gameId ||
              !next.connected || after.context.proxy !== context.proxy) break;
          const offered = after.actions.has(JSON.stringify([params.action, params.args]));
          const advanced = next.stage === 'settlement' || before.stage === 'selecting' && next.stage === 'playing';
          const transitioned = !after.data.prompt.blocked && !offered && after.key !== key;
          if (step.observed?.() || advanced || transitioned) {
            outcome = 'applied';
            break;
          }
        }
      }
    } catch {
      // The native callback could have sent before throwing. Never retry it.
      outcome = 'unknown';
    } finally { busy = false; }
    queue({ type: 'input-result', ...action, at: now(), outcome });
    try { flush(); } catch { drops++; }
    return { ...action, outcome };
  }
  function inspect(part) {
    if (part === 'status' && !watch) return game.withSceneCycle(() => frame().status);
    const { data } = sample(!!watch || part === 'show');
    // Include even a short state seen between two polling intervals.
    if (watch) flush(false, data);
    return part === 'status' ? data.status : part === 'choices' ? { status: data.status, prompt: data.prompt } : data;
  }
  function dispose() { stopped = true; stop(); release(); cursor = previous = null; used.clear(); }
  return { status: () => inspect('status'), show: () => inspect('show'),
    choices: () => inspect('choices'), act, begin, stop, dispose, get watching() { return watch?.id; } };
}
