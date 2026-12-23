import { read } from '../../../shared/safe-read.js';

// Only one assignment can be pending. A new attempt must obtain its own
// admission, including after a successful return to the lobby.
export function createCloudMatch(ctx, allowed, permit, publish) {
  let pending;
  const bound = a => !ctx.scope.closed && allowed()
    && a.owner === ctx.native.account()?.id && a.proxy === ctx.game.getServerProxy()
    && a.proxy.ConnId === a.connection && !ctx.game.isReplay?.();
  const same = a => bound(a) && a.proxy.ConnectedSucess1 && !a.proxy.IsOffline;
  const current = a => pending === a && !a.stopping && same(a);
  function finish(a, status, claimed = false) {
    if (pending !== a) return;
    pending = null;
    clearInterval(a.timer);
    a.controller.abort();
    if (!claimed) a.release?.();
    if (status && !ctx.scope.closed) publish(status);
  }
  function cancel(a) {
    const phase = a.actions?.automaticPhase;
    if (phase === 'queued' && !a.sent) {
      a.sent = true;
      // Only an explicit no-send (e.g. native cancel delay) allows another
      // attempt. A throw or an unknown reply must not resend the command.
      if (read(() => a.actions.cancelAutomatic()) === false) a.sent = false;
    }
    if (!a.actions || ['failed','idle','entered','seated','started'].includes(phase)) {
      finish(a, phase === 'seated' || phase === 'started' ? '已停止接管，请手动操作' : a.stopping);
    } else if (Date.now() - a.cancelAt > 15000) finish(a,'已停止接管，请检查原生匹配状态');
  }
  function stop(reason = '已停止匹配') {
    const a = pending;
    if (!a || a.stopping) return;
    a.stopping = reason;
    a.cancelAt = Date.now();
    a.controller.abort();
    publish('正在停止匹配');
    cancel(a);
  }
  function offline(a) {
    if (pending !== a || a.stopping || !bound(a)) return false;
    if (a.offlineAt == null) {
      a.offlineAt = Date.now();
      if (!a.actions) a.controller.abort();
      publish(a.actions ? '等待游戏恢复并确认原匹配' : '游戏连接中断，恢复后自动匹配');
    }
    if (Date.now() - a.offlineAt > 90000 || a.actions && Date.now() >= a.until)
      stop('未能确认游戏连接，已停止匹配');
    return true;
  }
  async function admit(a, actions) {
    a.admitting = true;
    publish('正在确认云端名额');
    try {
      const signal = a.controller.signal;
      const grant = await permit(signal, () => current(a) && !signal.aborted, a.continuing);
      if (!current(a) || signal.aborted) {
        grant?.release?.();
        if (a.offlineAt != null || offline(a)) return;
        return finish(a,'匹配已取消');
      }
      a.release = grant?.release;
      if (a.lobby.actions() !== actions || !actions.canStartAutomatic)
        return finish(a,'大厅状态已变化，未发起匹配');
      a.actions = actions;
      a.at = Date.now();
      a.until = grant?.until ?? a.at + 290000;
      // The native entry and match requests can be separated by a callback
      // or a user confirmation. Both must still belong to this attempt.
      if (!actions.startAutomatic(() => current(a) && Date.now() < a.until))
        return finish(a, '未开始匹配');
      if (pending === a && !a.stopping) publish('匹配中，入桌后自动连打');
    } catch (e) {
      if (!a.actions && (a.offlineAt != null || !current(a) && offline(a))) return;
      if (a.actions && pending === a) stop('匹配状态待核实');
      else finish(a, e.message || '云端暂不可用');
    } finally { a.admitting = false; }
  }
  function drive(a) {
    if (pending !== a) return;
    if (a.stopping) return cancel(a);
    if (!current(a)) {
      if (!offline(a)) stop('账号或连接已变化');
      return;
    }
    if (a.admitting) return;
    if (a.offlineAt != null) {
      // No new start after an uncertain native dispatch. Resume observing
      // the same attempt, or reacquire a seat if nothing was sent.
      a.offlineAt = null;
      if (!a.actions) {
        a.controller = new AbortController();
        a.at = Date.now();
      } else publish('正在确认原匹配');
    }
    const actions = a.lobby.actions();
    if (!a.actions) {
      if (Date.now() - a.at > 60000) return finish(a, '大厅未就绪，请稍后重试');
      if (!actions) {
        if (!a.opened && a.lobby.entry().enabled) {
          a.opened = true;
          a.lobby.open(a.mode?.());
        }
        return;
      }
      if (!actions.canStartAutomatic) return;
      void admit(a,actions);
      return;
    }
    const phase = a.actions.automaticPhase;
    if (phase !== a.phase) { a.phase = phase; a.at = Date.now(); }
    if (phase === 'seated' || phase === 'started') {
      if (Date.now() - a.at > 35000) return finish(a,'入桌超时，请手动检查牌桌');
      if (actions === a.actions) actions.prepareAutomatic?.();
      return;
    }
    if (['idle','failed','entered'].includes(phase)) return finish(a,phase === 'failed' ? a.actions.status : '匹配已取消');
    if (Date.now() >= a.until || Date.now() - a.at > (phase === 'queued' ? 180000 : 20000)) stop('匹配超时');
  }
  function tick(a) {
    try { drive(a); } catch { stop('匹配状态异常'); }
  }
  function start(lobby, mode, continuing = false) {
    if (pending || !allowed()) return;
    const proxy = ctx.game.getServerProxy(), owner = ctx.native.account()?.id;
    if (!owner || !proxy || !continuing && (!proxy.ConnectedSucess1 || proxy.IsOffline)) return publish('请先登录游戏');
    const a = pending = { lobby, mode, continuing, proxy, connection:proxy.ConnId, owner, controller:new AbortController() };
    a.at = Date.now();
    publish('正在准备匹配');
    a.timer = setInterval(() => tick(a),200);
    tick(a);
  }
  function claim(native) {
    const a = pending;
    if (!a) return false;
    const m = native?.match;
    const valid = !!(m && current(a) && a.actions && native.matchActions === a.actions
      && a.actions.assignedTable === m.tableId && a.owner === m.account
      && m.proxy === a.proxy && m.connection === a.connection
      && m.seats.some(s => s.id === m.selfSeat && String(s.clientId) === String(a.owner)));
    finish(a, valid ? '' : '未接管这张牌桌，请手动操作', valid);
    const roster = valid && m.seats.map(({id,clientId}) => [id,String(clientId)]);
    const table = m?.tableId, seat = m?.selfSeat;
    return valid && {
      continuing: a.continuing,
      releaseReservation: () => a.release?.(true),
      same: () => read(() => same(a)) === true,
      bound: () => read(() => bound(a)) === true,
      rejoin(next) {
        // Never transfer a click to another game, even at a recycled table.
        // Called only from the native reconnect path, before a new snapshot.
        if (!next || next.account !== a.owner || next.tableId !== table || next.selfSeat !== seat ||
            next.room?.TableId !== table || !next.room.IsGameStart || next.seats?.length !== 3 ||
            roster.length !== 3 || !roster.every(([id,code]) => next.seats.some(s => s.id === id && String(s.clientId) === code)) ||
            !same({owner:a.owner,proxy:next.proxy,connection:next.connection})) return false;
        a.proxy = next.proxy;
        a.connection = next.connection;
        return true;
      },
      resume: () => start(a.lobby, a.mode, true),
    };
  }
  ctx.scope.add(() => {
    if (pending) { stop(); if (pending) finish(pending); }
  });
  return { start, claim, stop, busy: () => !!pending };
}
