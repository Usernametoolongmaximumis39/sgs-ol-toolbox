import { read } from '../../shared/safe-read.js';
import { getPracticeReplay, settlementId } from './training-replay.js';

const HOURS = 3600000;
const inHours = time => (time + 8 * HOURS) % (24 * HOURS) >= 10 * HOURS;
const readyScenes = new Set(['ModeScene', 'HallScene', 'ActivityModeScene', 'MatchServerScene', 'DouDiZhu2023Scene']);
const isTicket = value => typeof value === 'string' && /^r\d{3,6}-\d{2}$/.test(value);
const retries = [6000, 10000, 20000, 30000, 60000];
const lostSession = '账号或连接发生变化';

// In the landlord's opening exchange the server may choose a default action
// after timeout. Only its visible, complete card transfer can explain what
// happened. The previous local selection is not evidence of that transfer.
function openingHand(s, count, giver) {
  return s.completeHand && !s.leaving && !s.ended && !s.pending && !s.trustee && !s.trusteePending
    && !s.hintPending && !s.selected?.size && !s.decision?.selected?.size && !s.decision?.selectedOptions?.size
    && [0, 1, 2].includes(s.selfSeat) && s.seats.length === 3
    && [0, 1, 2].every(id => s.seats.some(p => p.id === id && (id === s.selfSeat
      ? p.role === 1 && p.count === count : p.role === 3 && p.count === (id === giver ? 16 : 17))))
    && s.hand.length === count && new Set(s.hand.map(c => c.id)).size === count
    && s.hand.every(c => !c.hidden && !c.virtual && Number.isSafeInteger(c.id) && c.id > 0
      && Number.isInteger(c.rank) && c.rank >= 3 && c.rank <= 17)
    && !s.history.some(e => e.type === 'play');
}
const transfer = e => e?.type === 'gain' && e.skill === 100 && e.count === 1 && e.cards?.length === 1
  && !e.cards[0].hidden && !e.cards[0].virtual && e.cards[0].id > 0;
const returning = d => d?.kind === 'skill-choice' && d.skill === 100 && !d.local && d.key && d.mode === 'cards'
  && d.giveFromHand && d.fromHand && d.min === 1 && d.max === 1;

export function prepareExchangeRecovery(s, plan) {
  const d = s.decision, seat = s.selfSeat;
  if (s.phase !== 2 || !d?.key || d.kind !== 'skill-choice' || d.skill !== 100 || d.local) return null;
  const last = s.history.at(-1);
  const taking = plan.kind === 'target' && d.mode === 'targets' && d.targetChoices;
  if (taking) {
    if (last?.type !== 'skill' || last.skill !== 100 || last.seat !== seat || !openingHand(s, 20)) return null;
  } else if (plan.kind !== 'give-card' || !returning(d) || !transfer(last) || last.seat !== seat
      || ![0, 1, 2].includes(last.from) || last.from === seat || !openingHand(s, 21, last.from)
      || !s.hand.some(c => c.id === last.cards[0].id)) return null;
  const generals = s.seats.map(p => [p.id, p.generalId]);
  const length = s.history.length;
  const before = new Map(s.hand.map(c => [c.id, c.rank]));
  return next => {
    const e = next.history.at(-1);
    if (next.selfSeat !== seat || next.history.length !== length + 1 || !transfer(e)
        || !generals.every(([id, g]) => next.seats.some(p => p.id === id && p.generalId === g))) return false;
    const card = e.cards[0];
    if (taking) {
      if (e.seat !== seat || ![0, 1, 2].includes(e.from) || e.from === seat || before.has(card.id)
          || next.phase !== 2 || !returning(next.decision) || next.decision.key === d.key
          || !openingHand(next, 21, e.from)) return false;
      return next.hand.every(c => c.id === card.id ? c.rank === card.rank : before.get(c.id) === c.rank);
    }
    return e.from === seat && e.seat === last.from && before.get(card.id) === card.rank
      && next.phase === 202 && next.turnSeat === seat && !next.decision && !next.canPass
      && !!next.adviceTurn?.key && next.adviceTurn.key !== d.key && next.adviceTurn.reference === null
      && openingHand(next, 20) && next.hand.every(c => c.id !== card.id && before.get(c.id) === c.rank);
  };
}

// Only a fully concealed Gu Huo play with a native pass action. Use the
// original public event and its count. Never infer card faces from the prompt.
export function concealedPassKey(s) {
  const { selfSeat, challenge, adviceTurn, hand } = s;
  if (!adviceTurn?.key || adviceTurn.reference !== undefined || !s.canPass || s.phase !== 202
      || s.turnSeat !== selfSeat || !s.completeHand || s.leaving || s.ended || s.pending
      || s.trustee || s.trusteePending || s.decision || s.hintPending || s.selected?.size
      || !challenge || ![0, 1, 2].includes(challenge.seat) || challenge.seat === selfSeat
      || challenge.cards?.length !== 0 || !Number.isSafeInteger(challenge.count) || challenge.count < 1
      || challenge.count > 28 || !hand?.length || hand.length !== s.seats.find(p => p.id === selfSeat)?.count
      || !hand.every(c => !c.hidden && !c.virtual && Number.isSafeInteger(c.id) && c.id > 0 && c.rank >= 3 && c.rank <= 17)
      || new Set(hand.map(c => c.id)).size !== hand.length) return null;
  const last = s.history.findLast(e => e.type === 'play');
  if (last?.hidden !== true || last.seat !== challenge.seat || last.cards?.length !== 0
      || last.count !== challenge.count || s.seats.find(p => p.id === last.seat)?.generalId !== 8028) return null;
  return JSON.stringify(['concealed-pass', selfSeat, adviceTurn.key, last.seat, last.count, s.history.length,
    hand.map(c => [c.id, c.rank, c.wildSkill]), s.seats.map(p => [p.id, p.count, p.showSeat])]);
}

export function createPokerTraining(ctx, { lobby, advisor, getActivityMode },
  { now = Date.now, download = getPracticeReplay } = {}) {
  const { scope, game } = ctx;
  let channel, session, attempt, blocked = '', generation = '', entering = 0, connecting = 0;
  let polling = false, lastPoll = 0, authorizedAt = 0, command, alerted = false;
  let reconnect, changedAccount = false;
  const observer = () => read(() => advisor.view()) || {};
  const active = () => !scope.closed && !scope.signal.aborted;
  const account = () => read(() => ctx.native.account().id);
  const proxy = () => read(() => game.getServerProxy());
  const connected = p => p && p.ConnectedSucess1 === true && !p.IsOffline;
  const same = () => active() && session && session.id === account() && proxy() === session.proxy
    && connected(session.proxy) && session.connection === session.proxy.ConnId;
  const notify = text => read(() => ctx.notify('斗地主训练 · ' + text));
  const enabled = () => same() && !blocked && command?.run === true && now() - authorizedAt < 15000
    && inHours(now()) && !game.isReplay?.();
  function stop(reason) {
    if (!blocked) {
      blocked = reason;
      notify(reason);
    }
  }
  function balance() {
    const n = read(() => lobby.happyBeans());
    if (!Number.isSafeInteger(n) || n < 0) return null;
    if (n < 20000 && !alerted) notify('欢乐豆剩余 ' + n + '，低于 20000，训练继续');
    alerted = n < 20000;
    return n;
  }

  function view() {
    const scene = read(() => game.getScene());
    const a = same() ? attempt : null, v = observer();
    const lobbyActions = same() ? read(() => lobby.actions()) : null;
    const state = !session ? 'login' : !same() ? 'disconnected'
      : a?.finished ? 'settled' : a?.table ? 'playing' : a ? a.actions.automaticPhase
      : !inHours(now()) ? 'closed' : connecting ? 'connecting' : lobbyActions ? 'lobby' : 'waiting';
    const sceneName = scene?.SceneName || scene?.sceneName;
    return {
      state, scene: /^[a-zA-Z0-9_]{1,60}$/.test(sceneName) ? sceneName : '',
      balance: same() ? balance() : null, ready: !!lobbyActions?.canStartAutomatic,
      blocked, model: advisor.serviceModel() || '', ticket: a?.ticket || '',
      taking: !!v.taking, plays: a?.plays ?? v.plays ?? 0, total: a?.total ?? v.total ?? 0,
      concealedPasses: a?.concealedPasses ?? v.concealedPasses ?? 0,
      recoveries: a?.recoveries ?? v.recoveries ?? 0,
      pilot: (v.takeoverStatus || '').slice(0, 65),
      ...(a?.finished && { end: { seat: a.seat, result: a.result, beans: a.beans, finished: a.finished,
        started: a.started, opened: a.opened, tries: a.tries, issue: a.issue, closed: !!a.closed } }),
    };
  }

  function begin(ticket) {
    const actions = lobby.actions(), opened = balance(), v = observer();
    if (!enabled() || attempt || !actions?.canStartAutomatic || !v.canTake || v.taking
        || !isTicket(ticket) || opened == null || opened <= 0 || advisor.serviceModel() !== command.model) return;
    const a = attempt = { actions, ticket, opened, phaseSince: now(), started: now(), phase: '', tries: 0 };
    const allow = () => enabled() && attempt === a && command.ticket === ticket && balance() > 0
      && advisor.serviceModel() === command.model && !observer().taking;
    if (!actions.startAutomatic(allow)) {
      attempt = null;
      stop('未确认匹配或当前不可匹配');
    }
  }

  function takeTable(match, actions) {
    const a = attempt;
    if (!same() || !a || a.table || a.actions !== actions || actions.assignedTable !== match.tableId
        || session.id !== match.account || match.proxy !== session.proxy || session.connection !== match.connection
        || !match.seats.some(s => s.id === match.selfSeat && String(s.clientId) === String(session.id))) return null;
    a.table = true;
    a.seat = match.selfSeat;
    a.seats = match.seats.map(({ id, clientId }) => ({ id, clientId }));
    // No takeover until this exact assignment has been checked. Never enable the
    // native trustee here. It would cede the decisions to the game instead.
    if (!blocked && command?.ticket === a.ticket && advisor.serviceModel() === command.model && !observer().taking)
      advisor.takeover(true, command.learned === true, concealedPassKey, prepareExchangeRecovery);
    if (!observer().taking) stop('本局未能启动模型接管');
    const current = () => active() && same() && attempt === a;
    return {
      manual() {
        if (current() && !a.finished) { a.manual = true; stop('已手动操作，后续匹配已暂停'); }
      },
      result(player, settlement) {
        if (!current() || player?.seat !== a.seat || !Number.isSafeInteger(player.result)) return;
        a.gameId ||= settlementId(settlement);
        if (a.finished) return;
        const v = observer();
        a.finished = now();
        a.plays = v.plays;
        a.concealedPasses = v.concealedPasses;
        a.recoveries = v.recoveries;
        a.total = v.total;
        a.result = player.result;
        a.beans = Number.isSafeInteger(player.beans) ? player.beans : null;
        a.due = a.finished + 2000;
        a.issue = '';
      },
      canReturn: () => current() && !!a.finished && !a.manual,
      close() {
        if (!current()) return;
        a.closed = true;
        if (!a.finished) stop('未收到本局正式结算，已暂停匹配');
      },
    };
  }

  async function recover(a) {
    const current = () => same() && attempt === a;
    a.downloading = true;
    const abort = new AbortController();
    const release = scope.add(() => abort.abort());
    const timer = scope.timeout(release, 22000);
    try {
      a.tries++;
      a.issue = 'waiting';
      const bytes = await download(ctx, a, abort.signal, current);
      if (current() && !abort.signal.aborted && bytes?.length) a.record = bytes;
    } catch { if (!a.issue) a.issue = 'download'; }
    finally {
      clearTimeout(timer);
      release();
      a.downloading = false;
      a.due = now() + (retries[a.tries - 1] || 60000);
    }
  }
  function advance(a) {
    if (a.finished) {
      if (!a.record && !a.downloading && a.tries <= retries.length && now() >= a.due) void recover(a);
      return;
    }
    if (a.table) {
      const v = observer();
      if (!v.taking && (/手动|托管冲突/.test(v.takeoverStatus) || !v.enabled)) {
        a.manual = true;
        stop('接管已手动停止，已暂停后续匹配');
      }
      return;
    }
    const phase = a.actions.automaticPhase;
    if (phase !== a.phase) { a.phase = phase; a.phaseSince = now(); }
    if (phase === 'seated' || phase === 'started') {
      if (now() - a.phaseSince > 35000) stop('等待入桌超时');
      else if (lobby.actions() === a.actions) a.actions.prepareAutomatic?.();
      return;
    }
    if (['idle', 'entered', 'failed'].includes(phase) || lobby.actions() !== a.actions) {
      stop(phase === 'failed' ? a.actions.status.slice(0, 90) : '匹配未完成');
      attempt = null;
      return;
    }
    if (phase === 'queued') {
      if ((!enabled() || now() - a.phaseSince > 180000) && !a.cancelSent) a.cancelSent = a.actions.cancelAutomatic();
    } else if (now() - a.phaseSince > 20000) stop('等待匹配回执超时');
  }
  // A transient logout can discard the native lobby bindings. Only a stable
  // return to the original, idle account may request a fresh authorization.
  function reconnectLobby() {
    const id = account(), p = proxy(), scene = game.getScene();
    if (id && id !== session.id) changedAccount = true;
    if (attempt || blocked !== lostSession || changedAccount || id !== session.id || !connected(p)
        || p.ConnId == null || (scene?.SceneName || scene?.sceneName) !== 'DouDiZhu2023Scene'
        || game.isReplay?.(scene) || game.isInGame?.() || scene.isMatching || scene.adManager?.IsMatching
        || scene.rc?.TableId > 0 || observer().taking) {
      reconnect = null;
      return;
    }
    if (p !== reconnect?.proxy || p.ConnId !== reconnect.connection) {
      reconnect = { proxy: p, connection: p.ConnId, since: now() };
      return;
    }
    if (now() - reconnect.since < 3000) return;
    // open() can reattach to this already visible native lobby without routing.
    if (!lobby.actions() && lobby.entry()?.enabled) lobby.open(getActivityMode?.());
    if (!lobby.actions()?.canStartAutomatic || balance() == null) return;
    advisor.enable(false);
    session = { id, proxy: p, connection: p.ConnId };
    reconnect = command = null;
    entering = connecting = authorizedAt = 0;
    blocked = '';
  }
  function drive() {
    if (!active() || !channel) return;
    if (!session) {
      const id = account(), p = proxy(), scene = game.getScene();
      if (!id || !connected(p) || !readyScenes.has(scene?.SceneName || scene?.sceneName)) return;
      session = { id, proxy: p, connection: p.ConnId };
    }
    if (!same() || blocked === lostSession) {
      command = null;
      authorizedAt = 0;
      stop(lostSession);
      reconnectLobby();
      return;
    }
    if (attempt) return advance(attempt);
    if (command?.run !== true || !enabled() || !isTicket(command.ticket)) return;
    if (!lobby.actions()) {
      if (entering && now() - entering > 18000) stop('大厅未就绪');
      if (!entering && lobby.entry().enabled) {
        entering = now();
        lobby.open(getActivityMode?.());
      }
      return;
    }
    entering = 0;
    if (balance() == null || !lobby.actions().canStartAutomatic) return;
    const v = observer();
    if (v.taking) return stop('已有其他单局接管');
    if (command.model !== advisor.serviceModel()) {
      if (!connecting) {
        connecting = now();
        advisor.configure(channel.modelURL, '');
        advisor.enable(true);
      } else if (now() - connecting > 8000) stop('模型连接失败或版本不一致');
      return;
    }
    connecting = 0;
    if (v.canTake) begin(command.ticket);
  }
  async function poll() {
    if (polling || !active() || !channel || now() - lastPoll < 1200) return;
    const a = attempt;
    const requestedSession = session;
    const snapshot = view();
    const sent = now();
    polling = true;
    lastPoll = sent;
    try {
      const next = await channel.exchange(snapshot, snapshot.end && a.record, scope.signal, same() ? session.id : null);
      if (!active() || session !== requestedSession || !same() || blocked === lostSession
          || now() - sent > 12000 || !next || !/^sgddz-[a-f0-9]{12}$/.test(next.model)) return;
      if (next.generation && generation !== next.generation) {
        if (!attempt) { blocked = ''; entering = connecting = 0; }
        generation = next.generation;
      }
      authorizedAt = sent;
      command = next;
      if (!same()) return;
      if (a && attempt === a && a.closed && a.finished && next.received === a.ticket) {
        attempt = null;
        if (!next.run) advisor.enable(false);
      }
      if (a && a.finished && next.retry === a.ticket && a.retry !== next.generation && !a.downloading) {
        a.tries = 0; a.due = now(); a.retry = next.generation;
      }
      if (next.run && next.ticket && next.ticket !== snapshot.ticket && !attempt && !snapshot.end) drive();
    } catch { /* A lost heartbeat cannot authorize a fresh match. */ }
    finally { polling = false; }
  }
  function tick() {
    if (!channel || !active()) return;
    try { drive(); } catch { stop('训练状态异常，已暂停匹配'); }
    void poll().catch(() => stop('训练状态不可读'));
  }
  function connect(adapter) {
    if (!active() || channel || typeof adapter?.exchange !== 'function' || adapter.modelURL !== 'http://127.0.0.1:17976') return false;
    channel = adapter;
    scope.interval(tick, 350);
    tick();
    return true;
  }
  return { connect, takeTable, view, tick };
}
