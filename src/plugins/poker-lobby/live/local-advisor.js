import { ResourceScope } from '../../../core/resources.js';
import { requestNative } from '../../../shared/request-native.js';
import { read } from '../../../shared/safe-read.js';
import { createPokerAdvisor } from './model-advisor.js';
import { createModelPilot } from './model-pilot.js';
import { checkedModelPlay } from './model-autoplay.js';
import { describeMove, modelObservation } from './model-view.js';
import { openingFeatures } from './opening-model.js';
import { concealedPassKey } from './gu-huo.js';
import { connectPoker } from './local-connection.js';
import { createLocalMatch } from './cloud-match.js';
import { createLocalSeries } from './cloud-series.js';

// Keep native option keys, account state and labels on the game side.
function question(s, play, pilot) {
  const d = s?.decision;
  if (!s || s.pending || s.ended || s.leaving || s.trustee || s.trusteePending || s.hintPending ||
      s.selected.size || d?.selected.size || d?.selectedOptions.size || d?.local) return;
  const prompt = d?.key ?? s.adviceTurn?.key, kind = d?.kind ?? 'play';
  if (!prompt || pilot.handled(prompt, kind)) return;
  const bids = s.history.filter(e => e.type === 'bid');
  const grabs = bids.filter(e => e.bid).length;
  const options = d?.options.filter(o => o.enabled !== false);
  let op, q, input;
  const incomplete = { kind, prompt, incomplete:true, key:JSON.stringify([prompt, kind, 'manual']) };
  if (kind === 'general') {
    op = 'pick';
    q = options.map(o => o.id);
    if (q.length !== 3 || new Set(q).size !== 3 || !q.every(id => Number.isInteger(id) && id >= 8000 && id <= 8048)) return incomplete;
  } else if (kind === 'bid') {
    const general = s.seats.find(p => p.id === s.selfSeat)?.generalId;
    const grabTimes = s.bidding?.grabTimes ?? grabs;
    if (s.phase !== 103 || s.bidding?.seat !== s.selfSeat || !s.completeHand ||
        s.bidding.grab !== (grabTimes > 0) || grabTimes < grabs || grabTimes > 3 ||
        (grabTimes >= 2 && grabs !== grabTimes) || !openingFeatures(general, s.hand)) return incomplete;
    op = 'bid';
    q = { general, seat: s.selfSeat, hand: s.hand.map(({id,rank,suit}) => ({id,rank,suit})),
      grabTimes, later: bids.length === 3 };
  } else if (kind === 'play') {
    const turn = play();
    input = modelObservation(turn);
    if (!input) {
      const key = turn && pilot.passKey(turn);
      return key ? { key, localPass: true } : undefined;
    }
    // Use the same public history window and target shape as live cloud inference.
    const baseRate = grabs || s.baseRate || 1;
    const p = input.previous;
    op = 'play';
    q = { ...input, baseRate, rate: input.rate ?? baseRate, history: input.history.slice(-96),
      previous: p && { type:p.type, rank:p.rank, score:p.score, size:p.cards?.length ?? p.size } };
  } else return;
  const key = JSON.stringify([prompt, op, q, input?.previous, options?.map(o => o.id)]);
  return { key, prompt, kind, op, q, input, options };
}

function suggestion(turn, result) {
  if (turn.op !== 'play') {
    if (Object.keys(result).length !== 1 || !Number.isInteger(result.id)) return;
    const option = turn.options.find(o => o.id === result.id);
    return option && (turn.op === 'pick' ? '选将 · ' : '') + option.label;
  }
  if (!Number.isSafeInteger(result.reason) || result.reason < 0 ||
      !checkedModelPlay(turn.input, result.move)) return;
  const move = describeMove(result, turn.input);
  return move && [move.title, move.cards].filter(Boolean).join(' ');
}

function matches(move, event) {
  if (!move || event.hidden || event.cardType !== move.type || event.score !== move.score ||
      event.count !== move.cards.length || event.cards?.length !== move.cards.length) return false;
  return move.cards.every(c => event.cards.some(p => p.id === c.id && (p.wild || p.rank) === (c.as || c.rank)));
}

export function createGameAdvisor(ctx, isManaged = () => false) {
  const cloud = createPokerAdvisor(ctx, isManaged);
  let channel, health, owner, table, round, task, lastKey, enablingCloud = false;
  let status = '', error = false, advice = '';
  const listeners = new Set();
  const active = () => !!owner;
  const account = () => read(() => ctx.native.account()?.id);
  const proxy = () => read(() => ctx.game.getServerProxy());
  const alive = () => !ctx.scope.closed && !ctx.scope.signal.aborted;
  const current = () => alive() && owner && owner.id === account() && owner.proxy === proxy() &&
    owner.connection === owner.proxy.ConnId && owner.proxy.ConnectedSucess1 === true &&
    !owner.proxy.IsOffline && !ctx.game.isReplay?.() && !isManaged() &&
    (!channel || !ctx.permissions || ctx.permissions.has?.('upload') === true);
  const notify = () => { if (alive()) for (const fn of listeners) fn(); };
  const series = createLocalSeries();
  const matcher = createLocalMatch(ctx, () => !!health && current(), message => show(message));
  const pilot = createModelPilot(ctx, () => !current(), () => {
    // A failed delayed action must also revoke the right to start another game.
    if (round && !round.ended && !pilot.active()) round = null;
    notify();
  }, turn, undefined, true);
  function show(message, failed = false, label = '') {
    status = message;
    error = failed;
    advice = label;
    notify();
  }
  function cancel() {
    task?.dispose();
    task = lastKey = null;
    advice = '';
  }
  function disconnect(message = '') {
    round = null;
    matcher.stop('本地连打已停止');
    owner = health = null;
    cancel();
    channel?.close();
    channel = null;
    const taking = pilot.active();
    pilot.reset();
    if (table) table.expected = null;
    show(message, Boolean(message));
    if (taking && alive()) ctx.notify?.('本地接管已停止，请手动操作。');
  }
  function sync() {
    if (!owner) return false;
    if (current()) return true;
    disconnect('账号、连接或权限已变化，请重新配对。');
    return false;
  }
  async function connect(ticket) {
    if (active() || matcher.busy() || !alive()) return;
    const c = cloud.view();
    if (enablingCloud || c.enabled || c.taking || c.matching || c.continuous)
      return show('请先停止云端玄算。', true);
    const client = proxy();
    if (!client || !account()) return show('请先登录游戏。', true);
    const session = owner = { id:account(), proxy:client, connection:client.ConnId };
    if (!sync()) return;
    show('正在连接本机程序…');
    try {
      const allowed = await requestNative(ctx, 'upload', '仅向本机已配对的推理程序发送本席手牌、选将候选和公开局面。请只连接可信程序。',
        () => owner === session && sync());
      if (owner !== session || !sync()) return;
      if (!allowed) return disconnect('未允许向本机程序发送局面。');
      channel = connectPoker(ctx, ticket, message => { if (owner === session) disconnect(message); });
      const result = await channel.ready;
      if (owner !== session || !sync()) return;
      series.bind(session.id);
      health = result;
      show('已连接，等待本席操作。');
      refresh();
    } catch {
      if (owner === session) disconnect('连接失败，请检查本机网络权限并使用命令行显示的完整配对码。');
    }
  }
  function turn() {
    if (!current() || !health || !table?.controls || table.ended) return;
    return question(table.controls.read(), table.read, pilot);
  }
  function refresh() {
    if (!sync() || !health || !table || table.ended) return;
    pilot.observe();
    const next = !pilot.skillPending() && turn();
    if (next?.incomplete && table.controls.can(next.kind, next.prompt)) {
      if (lastKey !== next.key) {
        cancel();
        lastKey = next.key;
        pilot.fail('开局选项或手牌不完整');
        show('开局选项或手牌不完整，请手动操作。', true);
      }
      return;
    }
    if (next?.op && !table.controls.can(next.kind, next.prompt)) {
      cancel();
      pilot.fail('当前询问无法安全执行');
      show('当前询问不可用，请手动操作。', true);
      return;
    }
    if (!next?.op) {
      if (lastKey) { cancel(); show('等待本席操作。'); }
      return;
    }
    if (lastKey === next.key) return;
    cancel();
    lastKey = next.key;
    void decide(next);
  }
  async function decide(next) {
    const work = task = new ResourceScope();
    const target = table;
    const relevant = () => task === work && !work.closed && sync() && table === target && turn()?.key === next.key;
    const fresh = () => relevant() && target.controls.can(next.kind, next.prompt);
    const fail = reason => {
      if (!relevant()) return;
      work.dispose();
      pilot.fail(reason);
      show(reason + '，请手动操作。', true);
    };
    const budget = (target.controls.remainingMs?.(next.prompt) ?? 10000) - 1500;
    if (budget < 100) return fail('剩余时间不足');
    work.timeout(() => fail('本机推理超时'), Math.min(8500, budget));
    show('本机推理中…');
    try {
      const result = await channel.request(next.op, next.q, target.changed, work.signal);
      if (!fresh()) return fail('询问已失效');
      const label = suggestion(next, result);
      if (!label) return fail('模型建议与当前选项不符');
      if (next.op === 'play') target.expected = result.reason > 0 ? result.move : null;
      show('本机建议', false, label);
      if (!pilot.active() || !fresh()) return;
      if (next.op === 'play') pilot.play(next, { model:health.model, ranked:[result] }, label);
      else pilot.opening(next, result.id);
    } catch (e) {
      fail(e.code === 'UNSUPPORTED' ? '模型暂不支持此局面' : '本机推理失败');
    } finally {
      work.dispose();
      if (task === work) task = null;
    }
  }
  function takeover(on) {
    if (round || matcher.busy()) return;
    if (!on) { pilot.manual(); return; }
    if (!sync() || !health || pilot.active() || table && (!table.controls || table.ended)) return;
    cancel();
    if (!pilot.begin(health.model, true, concealedPassKey)) return show('无法接管，请检查牌桌状态。', true);
    if (table) table.mode = '单局';
    show('');
    refresh();
  }
  function match(lobby, mode) {
    if (!sync() || !health || table || pilot.active() || round || matcher.busy()) return;
    pilot.reset();
    matcher.start(lobby, mode);
  }
  function stopMatch() {
    if (matcher.busy()) return matcher.stop('已停止连打');
    if (!round) return;
    round = null;
    cancel();
    pilot.reset();
    show(table && !table.ended ? '已停止连打，请手动操作。' : '已停止连打。');
  }
  function afterTable(target) {
    if (round !== target) return;
    round = null;
    if (!sync()) return;
    if (table || !target.settled || !target.auto.same() || target.match.room?.TableId !== 0)
      return show('未确认本局结算或离桌，已停止连打。', true);
    pilot.reset();
    target.auto.resume();
  }
  ctx.scope.add(() => { listeners.clear(); disconnect(); table = null; });
  return {
    ...cloud,
    local: {
      connect, disconnect: () => disconnect(), takeover, match, stopMatch,
      subscribe(fn) { listeners.add(fn); fn(); return () => listeners.delete(fn); },
      view() {
        const { taking, takeoverStatus } = pilot.view();
        const matching = matcher.busy(), idle = !!health && !taking && !matching && !round;
        return { connected:!!health, connecting:active() && !health, modelVersion:health?.modelVersion,
          scheme:health?.modelScheme, taking, inTable:!!table,
          matching, continuous:!!round, series:series.view(account()), canMatch:idle && !table,
          canTake:idle && (!table || !!table.controls && !table.ended),
          status: error || matching || !table && !taking || table?.ended && round ? status : takeoverStatus || status,
          error, suggestion:advice };
      },
    },
    async enable(on, panel) {
      if (on && (active() || matcher.busy() || enablingCloud)) return;
      if (!on) return cloud.enable(false, panel);
      enablingCloud = true;
      try { return await cloud.enable(true, panel); }
      finally { enablingCloud = false; notify(); }
    },
    syncAccount() {
      if (!series.view(account())) series.bind(null);
      sync();
      return cloud.syncAccount();
    },
    reconnecting(match) {
      if (active()) disconnect('游戏连接已中断，请重新配对。');
      cloud.reconnecting(match);
    },
    manual() { stopMatch(); pilot.manual(); cloud.manual(); },
    canReturn(match) {
      return !!(round && round === table && round.match === match && round.auto.same()) || cloud.canReturn(match);
    },
    attach(scope, readState, controls, native) {
      const update = cloud.attach(scope, readState, controls, native);
      cancel();
      round = null;
      const auto = matcher.claim(native);
      const target = table = { read:readState, controls, changed:0, match:native?.match, auto, mode:'建议' };
      pilot.attach(scope, controls);
      if (auto) {
        if (controls && sync() && health && pilot.begin(health.model, true, concealedPassKey)) {
          target.mode = '连打';
          round = target;
          show('自动连打中');
        } else show('未能自动接管，请手动操作。', true);
      } else if (pilot.active()) target.mode = '单局';
      scope.add(() => {
        if (target !== table) return;
        table = null;
        cancel();
        // Native lobby restoration and pilot cleanup finish after this callback.
        if (round === target) queueMicrotask(() => afterTable(target));
        else if (health) show('已离桌，等待下一局。');
      });
      notify();
      return () => {
        update();
        if (table === target && active()) refresh();
      };
    },
    onTableEvent(type, data, seat, snapshot) {
      cloud.onTableEvent(type, data, seat, snapshot);
      if (!table) return;
      const closing = type === 'end' || type === 'surrender' && data.accepted && data.opponent;
      if (closing) { table.ended = true; cancel(); }
      if (!sync() || !health) return;
      if (type === 'sync' || type === 'snapshot') return disconnect('牌桌已重连，请重新配对。');
      if (type === 'end' && (!table.match || table.match.account === owner.id)) series.settle(table, data, seat);
      if (type === 'played' && data.seat === seat) {
        if (matches(table.expected, data)) table.changed++;
        table.expected = null;
      }
      if (type === 'turn' || type === 'start') table.expected = null;
      if (type === 'start') table.changed = 0;
      pilot.event(type, data, seat);
      if (closing) {
        if (table.conflict) {
          round = null;
          show('本局结算重复或不一致，未记入流水，已停止接管。', true);
        } else if (round) show(table.settled ? '本局已结算，即将自动匹配。' : '正在等待本局结算。');
        else show('本局已结束。');
      }
    },
  };
}
