import { activeChoice } from './model-skills.js';
import { ResourceScope } from '../../../core/resources.js';
import { read } from '../../../shared/safe-read.js';
import { checkedModelPlay, openingChoice, promptType } from './model-autoplay.js';

const playable = s => !s.pending && !s.leaving && !s.ended && !s.trustee && !s.trusteePending;
const selected = s => s.selected.size || s.hintPending || s.decision?.selected.size || s.decision?.selectedOptions.size;
const keyOf = s => s.decision?.key ?? s.adviceTurn?.key;
const dialogKey = s => JSON.stringify([s.selfSeat, s.phase, s.selectionContext, s.decision, s.hand, s.bidding, s.bidStage,
  s.completeHand, s.seats.map(p => [p.id, p.count, p.role, p.showSeat, p.generalId])]);

export function createModelPilot(ctx, isManaged, notify, getTurn, onDisconnect, local = false) {
  const continuous = !!onDisconnect;
  let run, pending, table, status = '', last = '', total = 0, plays = 0, submitting = false, finished = false;
  const used = new Set();
  let concealedPasses = 0, recoveries = 0;
  const active = () => Boolean(run && !run.scope.closed && !ctx.scope.closed);
  // The cloud series keeps its admission, counters and consumed keys even
  // while the native trustee plays. Training remains a single fail-stop run.
  function hold(key) {
    if (!active() || !continuous) return;
    run.held = true;
    pending = null;
    if (key != null) used.add('play/' + key);
    status = '等待云端恢复';
    notify();
  }
  function resume() {
    if (!active() || !run.held || !check()) return false;
    run.held = false;
    status = '本局接管中';
    notify();
    return true;
  }
  function discard(reason, unique) {
    if (!active()) return;
    if (!continuous) return fail(reason);
    if (unique) used.add(unique);
    pending = null;
    status = reason + '，等待新询问';
    notify();
  }
  function stop(reason = '') {
    const previous = run;
    if (!previous) return;
    run = pending = null;
    previous.scope.dispose();
    status = reason;
    notify();
  }
  function fail(reason) {
    if (!active()) return;
    stop(reason + '，接管已停止');
    read(() => ctx.notify(status));
  }
  function check() {
    if (!active()) return false;
    const connected = read(() => {
      const proxy = ctx.game.getServerProxy();
      return run.proxy === proxy && proxy.ConnectedSucess1 === true && !proxy.IsOffline
        && run.connection === proxy.ConnId && run.account === ctx.native.account()?.id
        && ctx.game.isReplay?.() !== true && !isManaged();
    });
    // An action timer may see the disconnect before the next native render.
    if (!connected && !(continuous && read(() => onDisconnect()) === true)) fail('账号、连接或托管状态变化');
    return Boolean(connected);
  }
  function begin(model, learned = false, passKey, prepareRecovery) {
    if (active() || ctx.scope.closed) return false;
    const proxy = read(() => ctx.game.getServerProxy());
    const account = read(() => ctx.native.account()?.id);
    if (!proxy || !account || !model || (table && !table.controls)) return false;
    const scope = new ResourceScope();
    run = { scope, account, proxy, connection: proxy.ConnId, model, learned: learned === true, passKey, prepareRecovery };
    if (!table?.rejoin) total = plays = concealedPasses = recoveries = 0;
    else run.held = true;
    finished = false;
    last = '';
    if (!check()) return false;
    if (!table) scope.timeout(() => { if (!table) fail('等待牌桌超时'); }, 180000);
    status = table ? '本局接管中' : '等待手动进入一局';
    notify();
    return true;
  }
  function attach(scope, controls, rejoin = false) {
    if (table || !controls) stop('牌桌已改变，接管已停止');
    const target = table = { controls, rejoin };
    if (!rejoin) used.clear();
    finished = false;
    if (active()) { status = '本局接管中'; notify(); }
    scope.add(() => {
      if (table !== target) return;
      table = null;
      stop('已离桌，接管结束');
    });
  }
  function event(type, data, seat) {
    if (type === 'surrender' && data.accepted && data.opponent && active()) {
      stop(data.message);
      finished = true;
      return;
    }
    if (type === 'end' && (active() || finished)) {
      if (!finished) stop('本局已结束');
      finished = true;
      const player = data.player;
      if (data.settled && player?.seat === seat && Number.isSafeInteger(player.beans)) {
        if (player.result === 0 && player.beans > 0) status = '胜利 · 地主豆 +' + player.beans;
        if (player.result !== 0 && player.beans < 0) status = '失败 · 欢乐豆 ' + player.beans;
        notify();
      }
      return;
    }
    if (!active() || run.held) return;
    if (type === 'ack' && !data.accepted) discard('服务器未接受操作');
    else if (type === 'trustee' && data.seat === seat && (data.enabled || data.pending)) fail('原生托管冲突');
    else if (type === 'general-options' && data.replacement) fail('选将已变化');
    else if (type === 'ack' && run.submitted?.key === data.optionKey) run.submitted = null;
    else if (type === 'prompt-expired') {
      if (continuous) {
        if (!pending || pending.key === data.optionKey) discard('询问已过期',pending?.unique);
        return;
      }
      const sent = run.submitted;
      if (!sent || !data.optionKey || data.optionKey !== sent.key || seat !== sent.seat ||
          pending || submitting || plays || !sent.verify || run.waiting || !check()) return fail('询问已过期');
      // The native prompt is gone. Never resubmit it. Only an explicitly
      // supported transition to a different server prompt can release this wait.
      run.submitted = null;
      run.waiting = sent;
      status = '询问已过期，等待服务器确认下一步';
      notify();
    }
    else if (['unavailable', 'snapshot', 'surrender'].includes(type)) fail('牌桌状态变化');
  }
  function queue(s, plan, turn) {
    const controls = table.controls;
    const key = keyOf(s), kind = promptType(s), unique = kind + '/' + key;
    if (used.has(unique)) return;
    if (!plan || !key || !controls.can(kind, key)) return discard('此项需手动操作',unique);
    const recovery = run.waiting;
    if (recovery && (key === recovery.key || read(() => recovery.verify(s)) !== true))
      return fail('未确认新的手牌或询问');
    const stamp = turn ? turn.key : dialogKey(s);
    if (pending) {
      if (pending.stamp !== stamp || pending.unique !== unique) fail('当前询问或手牌已变化');
      return;
    }
    const task = pending = { stamp, unique, key, independent: plan.kind === 'active' };
    const owner = run;
    status = '即将' + plan.label;
    notify();
    owner.scope.timeout(() => {
      if (run !== owner || pending !== task || !check()) return;
      pending = null;
      const next = read(controls.read);
      if (!next || !playable(next) || selected(next) || keyOf(next) !== key || promptType(next) !== kind
        || !read(() => controls.can(kind, key)) || used.has(unique)
        || (turn ? getTurn()?.key : dialogKey(next)) !== stamp) return discard('询问已失效',unique);
      if (owner.waiting !== recovery || (recovery && read(() => recovery.verify(next)) !== true))
        return fail('未确认新的手牌或询问');
      if (task.independent) {
        const checked = read(() => activeChoice(next, getTurn()?.input, controls.preview));
        if (JSON.stringify(checked) !== JSON.stringify(plan)) return discard('技能选项已变化', unique);
      }
      const verify = !turn && owner.learned && !plays && read(() => owner.prepareRecovery?.(next, plan));
      owner.submitted = typeof verify === 'function' ? { key, seat: next.selfSeat, verify } : null;
      owner.waiting = null;
      // Set before submit: native confirmation can re-enter render synchronously.
      used.add(unique);
      submitting = true;
      const success = read(() => controls.send(plan, kind, key));
      submitting = false;
      if (!success) return fail('未能确认所选动作');
      if (run && owner !== run) return;
      total++;
      if (turn) plays++;
      if (turn?.localPass) concealedPasses++;
      if (recovery) recoveries++;
      last = plan.label;
      if (run === owner) status = '本局接管中';
      notify();
    }, continuous ? Math.max(0,Math.min(task.independent ? 350 : 850,(controls.remainingMs?.(key) ?? 1600)-700)) : 850);
  }
  function observe() {
    if (submitting || !check() || run.held || !table?.controls) return;
    const s = table.controls.read();
    if (!s) {
      if (pending) discard('牌桌连接已变化',pending.unique);
      return;
    }
    if (s.trustee || s.trusteePending || s.leaving || s.ended) return stop('当前牌桌已停止接管');
    if (!playable(s) || used.has(promptType(s) + '/' + keyOf(s))) return;
    if (selected(s)) return fail('检测到手动选择');
    if (pending && (pending.unique !== promptType(s) + '/' + keyOf(s)
      || pending.stamp !== (s.decision || pending.independent ? dialogKey(s) : getTurn()?.key))) {
      if (!continuous) return fail('当前局面已变化');
      pending = null;
    }
    if (s.decision) {
      if (local && ['general', 'bid'].includes(s.decision.kind)) return;
      queue(s, openingChoice(s, run.learned, continuous || local));
    }
    else if (s.adviceTurn) {
      if (pending) return;
      const turn = getTurn();
      const skill = (continuous || local) && read(() => activeChoice(s, turn?.input, table.controls.preview));
      if (skill) queue(s, skill);
      else if (turn?.localPass) queue(s, { kind: 'pass', label: '不出' }, turn);
      else if (!turn?.input && !continuous) fail('牌面或牌权不明');
    }
  }
  function opening(turn, id) {
    if (!local || !check() || !table?.controls) return;
    const s = table.controls.read(), d = s?.decision;
    const option = d?.options.find(o => o.id === id && o.enabled !== false);
    if (!option || !['general','bid'].includes(d.kind) || !playable(s) || selected(s) ||
        getTurn()?.key !== turn.key) return fail('开局选项已变化');
    queue(s, { kind: d.kind === 'general' ? 'general' : 'choose', id, label: option.label });
  }
  function play(turn, reply, label) {
    if (!check() || run.held || !table?.controls) return;
    const s = table.controls.read();
    if (!s || !playable(s) || selected(s) || !s.adviceTurn || getTurn()?.key !== turn.key
      || reply.model !== run.model) return fail('模型或局面已变化');
    const plan = checkedModelPlay(turn.input, reply.ranked[0].move);
    if (!plan) return fail('首选无法校验');
    queue(s, { ...plan, label }, turn);
  }
  return {
    check, active, begin, attach, event, observe, play, skillPending: () => !!pending?.independent || submitting, stop, fail, hold, resume, discard,
    passKey: s => active() && run.passKey && read(() => run.passKey(s)),
    opening, handled: (key, kind = 'play') => active() && used.has(kind + '/' + key),
    reset() { stop(); status = last = ''; plays = total = concealedPasses = recoveries = 0; finished = false; },
    manual: () => stop('已手动操作，接管已停止'),
    view: () => ({ taking: active() && !run.held, learned: active() && run.learned, takeoverStatus: status, last, total, plays, concealedPasses, recoveries }),
  };
}
