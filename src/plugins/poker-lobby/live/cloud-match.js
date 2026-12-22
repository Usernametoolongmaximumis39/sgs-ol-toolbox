import { read } from '../../../shared/safe-read.js';

// Only one assignment can be pending. A new attempt must obtain its own
// admission, including after a successful return to the lobby.
export function createCloudMatch(ctx, allowed, permit, publish) {
  let pending;
  const same = a => !ctx.scope.closed && allowed()
    && a.owner === ctx.native.account()?.id && a.proxy === ctx.game.getServerProxy()
    && a.proxy.ConnId === a.connection && a.proxy.ConnectedSucess1 && !a.proxy.IsOffline && !ctx.game.isReplay?.();
  const current = a => pending === a && !a.stopping && same(a);
  function finish(a, status) {
    if (pending !== a) return;
    pending = null;
    clearInterval(a.timer);
    a.controller.abort();
    if (status && !ctx.scope.closed) publish(status);
  }
  function cancel(a) {
    const phase = a.actions?.automaticPhase;
    if (phase === 'queued' && !a.sent) a.sent = read(() => a.actions.cancelAutomatic());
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
  function drive(a) {
    if (pending !== a) return;
    if (a.stopping) return cancel(a);
    if (!current(a)) return stop('账号或连接已变化');
    const actions = a.lobby.actions();
    if (!a.actions) {
      if (Date.now() - a.at > 16000) return finish(a, '大厅未就绪，请稍后重试');
      if (!actions) {
        if (!a.opened && a.lobby.entry().enabled) {
          a.opened = true;
          a.lobby.open(a.mode?.());
        }
        return;
      }
      if (!actions.canStartAutomatic) return;
      a.actions = actions;
      if (!actions.startAutomatic(() => current(a))) return finish(a, '未开始匹配');
      if (pending === a && !a.stopping) publish('匹配中，入桌后自动连打');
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
    if (Date.now() - a.at > (phase === 'queued' ? 180000 : 20000)) stop('匹配超时');
  }
  function tick(a) {
    try { drive(a); } catch { stop('匹配状态异常'); }
  }
  async function start(lobby, mode, continuing = false) {
    if (pending || !allowed()) return;
    const proxy = ctx.game.getServerProxy(), owner = ctx.native.account()?.id;
    if (!owner || !proxy?.ConnectedSucess1 || proxy.IsOffline) return publish('请先登录游戏');
    const a = pending = { lobby, mode, continuing, proxy, connection:proxy.ConnId, owner, controller:new AbortController() };
    publish('正在确认云端名额');
    try {
      await permit(a.controller.signal, () => current(a), continuing);
      if (!current(a)) return finish(a,'匹配已取消');
      a.at = Date.now();
      publish('正在准备匹配');
      a.timer = setInterval(() => tick(a),200);
      tick(a);
    } catch (e) { finish(a, e.message || '云端暂不可用'); }
  }
  function claim(native) {
    const a = pending;
    if (!a) return false;
    const m = native?.match;
    const valid = !!(m && current(a) && a.actions && native.matchActions === a.actions
      && a.actions.assignedTable === m.tableId && a.owner === m.account
      && m.proxy === a.proxy && m.connection === a.connection
      && m.seats.some(s => s.id === m.selfSeat && String(s.clientId) === String(a.owner)));
    finish(a, valid ? '' : '未接管这张牌桌，请手动操作');
    return valid && {
      continuing: a.continuing,
      same: () => read(() => same(a)) === true,
      resume: () => start(a.lobby, a.mode, true),
    };
  }
  ctx.scope.add(() => {
    if (pending) { stop(); if (pending) finish(pending); }
  });
  return { start, claim, stop, busy: () => !!pending };
}
