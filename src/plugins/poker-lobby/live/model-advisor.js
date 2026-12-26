import { ResourceScope } from '../../../core/resources.js';
import { requestNative } from '../../../shared/request-native.js';
import { read } from '../../../shared/safe-read.js';
import { concealedPassKey } from './gu-huo.js';
import { createModelPilot } from './model-pilot.js';
import { modelObservation, recordedTurn, describeMove } from './model-view.js';
export { modelObservation };
import { cloudCall, openCloudTable, collectCloudHistory } from './cloud-records.js';
import { deviceLogin } from './cloud-device.js';
import { createCloudMatch } from './cloud-match.js';
import { createCloudSeries } from './cloud-series.js';
import { deliveryQueue } from './cloud-delivery.js';
import { pauseCloud, retryCloud } from './cloud-retry.js';
import { createCloudFallback } from './cloud-fallback.js';

function nativeHand(s) {
  if (s?.phase !== 202 || !s.completeHand || !s.hand?.length || s.seats?.length !== 3 ||
      s.seats.some(p => !Number.isInteger(p.count) || !p.generalId || !p.role) ||
      s.hand.length !== s.seats.find(p => p.id === s.selfSeat)?.count) return;
  return { cards:new Set(s.hand.map(c => c.id)), players:s.seats.map(p => [p.id,p.generalId,p.role]) };
}
function consistentHand(previous, current) {
  return previous && current && current.players.every(([id,hero,role]) =>
    previous.players.some(([i,h,r]) => i === id && h === hero && r === role)) &&
    [...current.cards].every(id => previous.cards.has(id));
}

export function createPokerAdvisor(ctx, isManaged = () => false) {
  // A session stays in memory and belongs to the current native account.
  let scheme = 'B';
  let enabled = false, ready = false, activation = 0;
  let state = {}, session, task, lastKey, owner, model, cloudChannel, delivery, paired;
  const listeners = new Set();
  const series = createCloudSeries();
  const live = () => !ctx.scope.closed && !ctx.scope.signal.aborted;
  function publish(next) {
    state = next;
    if (live()) for (const fn of listeners) fn();
  }
  // Keep the authorization alive across the two native end notifications,
  // table disposal and the asynchronous ledger acknowledgement.
  let round;
  const pilot = createModelPilot(ctx, isManaged, () => {
    if (round && !round.ended && !round.link && !pilot.active()) round = null;
    publish(state);
  }, current, () => {
    if (!round || round !== session || round.ended || round.auto.same()) return false;
    lostLink(round);
    return !!round.link;
  });
  let importing = false;
  let quota, refreshing = false, deliveryStatus = '', renewAt = 0;
  async function accountStatus(signal, valid, interactive) {
    const identity = owner;
    const same = () => valid() && owner === identity && identity === read(() => ctx.native.account()?.id);
    let result;
    if (paired && Date.now() < renewAt) {
      try { result = await cloudCall(ctx,paired,'status',[],signal,interactive); }
      catch (e) {
        if (!same() || e.message !== '请重新配对云端服务') throw e;
        paired = null;
      }
    }
    if (!same()) return;
    if (!result) {
      // A failed pairing attempt is not a repeatable status request.
      const credential = await deviceLogin(ctx,identity,signal,same,interactive ? publish : null)
        .catch(e => { throw Error(e.message); });
      if (!credential || !same()) return;
      paired = credential;
      renewAt = Date.now()+23*3600000;
      result = await cloudCall(ctx,credential,'status',[],signal,interactive);
      if (!same()) return;
      delivery?.close();
      delivery = null;
    }
    if (!identity || result.self !== String(identity).padStart(10,'0') ||
        !['official','4399','baidu'].includes(result.channel) || !interactive && cloudChannel !== result.channel) {
      paired = null;
      throw Error('请核对当前游戏账号并重新配对');
    }
    quota = Number.isSafeInteger(result.quota) ? result.quota : undefined;
    if (!delivery) {
      const credential = paired;
      delivery = deliveryQueue(ctx,credential,identity,result.channel,
        () => live() && paired === credential && identity === read(() => ctx.native.account()?.id),
        message => ctx.notify?.(message), undefined, message => {
          if (paired === credential && deliveryStatus !== message) { deliveryStatus = message; publish(state); }
        }, value => {
          if (paired === credential && value !== quota) { quota = value; publish(state); }
        });
      deliveryStatus = '';
      void delivery.sync();
    }
    return result;
  }
  let releasing;
  const matcher = createCloudMatch(ctx, () => enabled && ready && !isManaged(), async (signal, valid) => {
    let token, reservation;
    let queued = false, promoted = false;
    const release = (exact = false) => {
      if (exact && !reservation) return;
      const value = reservation ? {release:reservation} : false;
      queued = false;
      promoted = false;
      reservation = null;
      if (live() && token && paired === token)
        releasing = cloudCall(ctx,token,'wait',[value],ctx.scope.signal).catch(() => {});
      return releasing;
    };
    const waitForFilm = async () => {
      if (queued) await release();
      if (!valid()) return false;
      delivery?.wake();
      publish({ status:'等待录像确认，收件后自动匹配' });
      await pauseCloud(2000,signal);
      return false;
    };
    const waitForCloud = run => retryCloud(run,valid,signal,7200000,
      () => publish({ status:'云端连接中断，恢复后自动匹配' }));
    try {
      if (releasing) await releasing;
      while (valid()) {
        const granted = await waitForCloud(async () => {
          // Recheck access after an outage. Only the delivery queue may make
          // replay requests. Waiting for it must not accelerate its clock.
          const check = await accountStatus(signal,valid,false);
          if (!check || !valid()) throw Error('匹配已取消');
          token = paired;
          if (check.current || check.pending) throw Error('上一局尚未结算，已停止连打');
          if (check.access === 'exhausted') throw Error('额度已用完，已停止连打');
          if (check.access === 'record_due') return waitForFilm();
          if (!['ok','capacity'].includes(check.access)) throw Error('云端暂不可用，已停止连打');
          if (check.inferenceReady === false) {
            if (queued) await release();
            if (!valid()) return false;
            publish({ status:'推理服务恢复后自动匹配' });
            await pauseCloud(2000,signal);
            return false;
          }
          if (!queued || !reservation || !promoted) {
            queued = true;
            const reply = await cloudCall(ctx,token,'wait',[true],signal);
            reservation = reply.reservation;
            if (!valid()) return false;
            const {position} = reply;
            if (!Number.isSafeInteger(position) || position < 0) throw Error('云端排队状态异常');
            if (position > 0) {
              publish({ status:'云端排队第 ' + position + ' 位' });
              await pauseCloud(3000,signal);
              return false;
            }
            if (!reservation) return {release,until:Date.now()+290000};
            promoted = true;
          }
          const start = Date.now();
          const ack = await cloudCall(ctx,token,'wait',[{match:reservation}],signal);
          if (!valid()) return false;
          if (ack.expired || start + ack.remainingMs - Date.now() < 260000) {
            await release();
            return false;
          }
          if (ack.position !== 0 || !Number.isSafeInteger(ack.remainingMs) || ack.remainingMs > 300000)
            throw Error('云端名额未确认');
          return {release,until:start + ack.remainingMs - 10000};
        }).catch(e => {
          // A film can become overdue between status and the seat reservation.
          if (e.code === 'record_due' && valid()) return waitForFilm();
          throw e;
        });
        if (valid() && granted) { queued = false; return granted; }
      }
    } finally {
      if (queued) release();
    }
  }, status => publish({ status }));
  function stop() {
    task?.dispose();
    task = lastKey = null;
  }
  function current() {
    if (!enabled || !ready || !live() || !session?.cloud || session.link || session.fallback?.busy()) return null;
    const s = session?.read();
    if (!s?.adviceTurn || pilot.handled(s.adviceTurn.key)) return null;
    const input = modelObservation(s);
    const localKey = !input && pilot.passKey(s);
    if (localKey) return { key: localKey, localPass: true };
    return { input, prompt:s.adviceTurn.key, key: input && JSON.stringify([s.adviceTurn.key, input]) };
  }
  function abandon(target) {
    if (!target || target.abandoned || target.hasResult) return;
    target.abandoned = true;
    // The native seat may have arrived while begin was still offline.
    // Release only this reservation. After a committed begin this is a no-op.
    target.auto?.releaseReservation?.();
  }
  function clearLink(target) {
    if (!target?.link) return;
    if (target !== session) abandon(target);
    const link = target.link;
    target.link = null;
    clearTimeout(link.timer);
    link.controller.abort();
  }
  function lostLink(target, remount = false) {
    if (!target || target !== round || target.ended || !live() || !enabled ||
        !owner || owner !== read(() => ctx.native.account()?.id) || isManaged() || ctx.game.isReplay?.()) return;
    if (target.link) {
      if (!remount && !target.link.checking) return;
      target.link.controller.abort();
      target.link.controller = new AbortController();
      target.link.checking = false;
      if (remount) target.link.needSnapshot = true;
      return;
    }
    const link = target.link = { controller:new AbortController(), owned:target.fallback?.owns(), needSnapshot:remount };
    stop();
    target.fallback?.close();
    pilot.hold(target.lastPrompt);
    link.timer = setTimeout(() => {
      if (round === target && target.link === link) error('未能核实重连牌桌，已停止连打',false);
    },90000);
    publish({status:'游戏连接中断，等待原账号回到本局'});
  }
  function canRejoin(match) {
    return Boolean(round?.link && !session && !round.ended && enabled && ready && live() &&
      match?.account === owner && match.tableId === round.match.tableId && match.selfSeat === round.match.selfSeat);
  }
  async function restoreLink(target) {
    const link = target?.link;
    if (!link || link.checking || link.needSnapshot || !target.auto.same() || !pilot.active()) return;
    const {controller} = link, mount = target.mount;
    const valid = () => live() && session === target && round === target && !target.ended &&
      target.mount === mount && !mount.closed && !link.needSnapshot && controller === link.controller &&
      target.link === link && target.auto.same();
    link.checking = true;
    try {
      while (valid()) {
        const s = read(target.controls.read);
        if (!s || s.pending || s.trusteePending || s.leaving || s.ended || s.selfSeat !== target.match.selfSeat) return;
        // The status check is not a substitute for a usable native hand.
        // Snapshot cards never directly authorize an operation.
        if (link.snapshot) {
          const proof = nativeHand(s);
          if (!proof || !target.lastHand) return;
          if (!consistentHand(target.lastHand,proof)) return error('重连后的牌局与原局不符，已停止连打',false);
        }
        let ready = false;
        try { ready = await target.check(controller.signal); }
        catch (e) {
          if (!valid()) return;
          if (!e.transient) return error(e.message,false);
        }
        if (!valid()) return;
        if (ready) {
          const now = read(target.controls.read);
          if (!now || now.pending || now.trusteePending || now.trustee !== s.trustee) continue;
          if (link.snapshot && !consistentHand(target.lastHand,nativeHand(now))) return;
          clearLink(target);
          if (now.trustee && !link.owned) target.fallback.observe();
          else if (now.trustee) target.fallback.rejoin();
          else if (pilot.resume()) { publish({status:'已恢复原局，自动连打中'}); refresh(); }
          return;
        }
        await pauseCloud(1000,controller.signal);
      }
    } finally { if (controller === link.controller) link.checking = false; }
  }
  function syncAccount() {
    if (!live()) return;
    const id = read(() => ctx.native.account()?.id);
    const changed = Boolean(owner && owner !== id);
    owner = id;
    if (changed) {
      series.clear();
      paired = null;
      disable();
      publish({ reset: true, status: '账号已变更，请重新开启云端玄算' });
    } else if (round && !round.ended && (isManaged() || ctx.game.isReplay?.())) {
      error('牌桌控制已变化，已停止连打',false);
    } else if (round && !round.ended && !round.auto.same()) lostLink(round);
    else if (round?.link) {
      if (round === session) void restoreLink(round);
    } else pilot.check();
    return changed;
  }
  function refresh() {
    if (!enabled || !ready || !live() || !pilot.active() || session?.fallback?.busy()) return;
    syncAccount();
    if (!enabled || session?.link) return;
    if (session && session === round && !session.ended) {
      const hand = nativeHand(read(session.controls.read));
      if (hand) session.lastHand = hand;
    }
    pilot.observe();
    if (!pilot.active() || pilot.skillPending()) return stop();
    const turn = current();
    if (!turn?.input) { stop(); return; }
    if (turn.key === lastKey) return;
    stop();
    lastKey = turn.key;
    void call(turn);
  }
  function error(message, health) {
    clearLink(round);
    round?.fallback?.stop();
    round = null;
    stop();
    pilot.fail(message);
    if (health) enabled = ready = false;
    publish({ status: message, error: true });
  }
  async function call(turn) {
    const health = !turn;
    const target = session;
    const active = task = new ResourceScope();
    const validTask = () => live() && task === active && !active.closed && (health || session === target && round === target && !target.ended);
    const fail = message => { if (validTask()) error(message, health); };
    publish({ busy: true, status: health ? '正在连接云端玄算' : '正在分析此手' });
    const budget = health ? 125000 : Math.max(300,Math.min(8500,(target.controls.remainingMs?.(turn.prompt) ?? 11000)-2300));
    function fallback() {
      if (!validTask()) return;
      if (health) return fail('服务响应超时，请检查连接');
      stop();
      if (!pilot.active() || !target.auto.same() || current()?.key !== turn.key) return refresh();
      if (read(() => target.controls.can('play',turn.prompt)) !== true) {
        pilot.discard('询问已过期','play/' + turn.prompt);
        return publish({status:'等待下一手'});
      }
      pilot.hold(turn.prompt);
      if (!target.fallback.start(turn.prompt)) {
        pilot.resume();
        publish({status:'本手未能接入托管，等待新询问'});
      }
    }
    active.timeout(fallback,budget);
    try {
      if (health) {
        const result = await accountStatus(active.signal,validTask,true);
        if (!validTask() || syncAccount() || !result) return;
        if (result.updateRequired) return fail('请更新三国斗地主插件至 ' + result.minPluginVersion);
        if (!['ok','capacity','record_due'].includes(result.access)) return fail(({ exhausted:'请向魔孙权签到抵扣欠费',
          pending_settlement:'上一局尚待核实' })[result.access] || '云端暂不可用');
        model = 'cloud';
        cloudChannel = result.channel;
        ready = true;
        publish({status: '云端已连接 · 尾号 ' + result.self.slice(-4) +
          (result.signedToday === false ? '，可 @魔孙权 发送「签到」领取今日额度' : '') +
          '。匹配后自动连打，消耗欢乐豆和额度。云端持续无响应时由游戏临时托管，恢复后自动接回。'});
        return;
      }
      const action = await target.cloud.decide(active.signal,turn.input,budget,
        () => publish({ busy:true,status:'云端连接不稳，正在重试本手' }));
      if (!validTask()) return;
      if (!pilot.active()) return;
      if (current()?.key !== turn.key) { stop(); refresh(); return; }
      const choice = describeMove(action, turn.input);
      if (!choice) return fail('云端返回的出牌与当前手牌不符');
      publish({status:'自动连打中'});
      if (validTask()) pilot.play(turn,{model,ranked:[action]},[choice.title,choice.cards].filter(Boolean).join(' '));
      return;
    } catch (e) {
      if (!health && validTask()) {
        if (current()?.key !== turn.key) { stop(); refresh(); return; }
        if (e.transient) return fallback();
        if (e.code === 'stale') {
          pilot.discard('询问已变化','play/' + turn.prompt);
          publish({status:'等待下一手'});
          return;
        }
      }
      if (validTask() && e.message === '请重新配对云端服务') paired = null;
      return fail(/^(请|云端|暂时|额度|局面|本局|上一局)/.test(e.message) ? e.message : '云端连接失败');
    } finally {
      active.dispose();
      if (task === active) task = null;
    }
  }
  function disable() {
    activation++;
    clearLink(round);
    abandon(session);
    session?.fallback?.stop();
    round = null;
    matcher.stop();
    deliveryStatus = '';
    delivery?.close();
    delivery = null;
    pilot.reset();
    stop();
    model = cloudChannel = null;
    if (session) session.cloud = null;
    enabled = ready = false;
    publish({});
  }
  async function afterTable(target) {
    if (round !== target) return;
    if (!target.settled || !target.auto.bound() || target.match.room?.TableId !== 0) {
      round = null;
      publish({status:'牌桌异常关闭，已停止连打',error:true});
      return;
    }
    publish({status:'正在确认本局结算'});
    const accepted = await target.cloud.flush();
    if (round !== target) return;
    round = null;
    if (!accepted) return publish({status:'结算待核实，已停止连打',error:true});
    if (session || !target.auto.bound() || target.match.room.TableId !== 0)
      return publish({status:'账号或牌桌已变化，已停止连打'});
    void target.auto.resume();
  }
  ctx.scope.add(() => {
    listeners.clear();
    disable();
    session = null;
    paired = null;
  });
  return {
    syncAccount, canRejoin,
    reconnecting(next) {
      if (next && round && round === session && next.account === owner && next.tableId === round.match.tableId)
        lostLink(round,true);
    },
    manual() {
      clearLink(round);
      session?.fallback?.close();
      round = null;
      stop();
      pilot.manual();
      publish(state);
    },
    canReturn(match) {
      return Boolean(round && round === session && round.match === match && round.auto.same());
    },
    onTableEvent(type, data, seat, snapshot) {
      if (round && round === session && !round.ended) {
        if (!round.auto.same()) { syncAccount(); return; }
        if (type === 'turn' && data.seat === seat) round.lastPrompt = data.optionKey;
        if (type === 'sync') {
          lostLink(round,true);
          if (round?.link) { round.link.needSnapshot = false; round.link.snapshot = true; }
        }
      }
      // Mark the round before pilot.stop() notifies subscribers, so an accepted
      // surrender keeps the same authorization until the actual settlement.
      const opponentQuit = type === 'surrender' && data.accepted && data.opponent;
      if ((type === 'end' || opponentQuit) && round && round === session) {
        clearLink(round);
        round.fallback?.close();
        if (!opponentQuit) series.settle(round, data);
        round.ended = true;
        round.settled ||= !!data.settled;
        stop();
        publish({status:opponentQuit ? data.message : round.settled ? '本局已结算，即将自动匹配' : '正在等待本局结算'});
      }
      if (session?.cloud) {
        if (type === 'end' && data.settled) session.hasResult = true;
        session.cloud.event(type,data,type === 'turn' && data.seat === seat ? recordedTurn(snapshot?.(),data) : null);
      }
      if (type === 'trustee' && data.seat === seat && data.enabled && !data.pending && data.changed != null &&
          round && round === session && !round.link && !round.ended && round.fallback?.observe()) {
        stop();
        pilot.hold(round.lastPrompt);
      }
      if (session?.fallback?.busy() && type === 'turn' && data.seat === seat) pilot.hold(data.optionKey);
      if (session?.fallback?.event(type,data,seat)) return;
      pilot.event(type,data,seat);
    },
    match(lobby, mode) {
      if (!syncAccount() && !session && !round && !pilot.active() && ready && !isManaged()) void matcher.start(lobby, mode);
    },
    stopMatch() {
      if (matcher.busy()) return matcher.stop();
      if (!round && !pilot.active()) return;
      const playing = pilot.active();
      clearLink(round);
      round?.fallback?.stop();
      round = null;
      stop();
      pilot.stop('已停止接管，请手动继续本局');
      publish({stopped:true,status:playing ? '已停止接管，请手动继续本局' : '已停止连打'});
    },
    attach(scope, readState, controls, native) {
      syncAccount();
      const rejoin = native?.rejoin && canRejoin(native.match) && round.auto.rejoin(native.match);
      const previous = rejoin && round;
      if (!rejoin) { clearLink(round); round = null; }
      const auto = rejoin ? previous.auto : matcher.claim(native);
      pilot.attach(scope, controls, !!rejoin);
      const target = session = Object.assign(previous || {},{ read: readState, auto, match:native?.match, controls, mount:scope });
      if (rejoin) target.link.needSnapshot = true;
      if (native && (!native.rejoin || rejoin) && enabled && ready && cloudChannel) {
        const credential = paired, identity = owner, epoch = activation;
        const valid = () => live() && enabled && epoch === activation && !target.abandoned && credential === paired && owner === identity
          && identity === read(() => ctx.native.account()?.id);
        const status = message => {
          if (valid() && round === target && !target.ended && session === target) publish({status:message});
        };
        target.cloud ??= openCloudTable(ctx, native.match, native.origin, cloudChannel,
          (name,args,signal,fresh) => cloudCall(ctx, credential, name, args, signal || ctx.scope.signal,false,fresh || valid),
          valid, pilot.view, message => { if (valid() && round === target) error(message,false); }, delivery, true,
          message => { if (!target.fallback?.busy()) status(message); }, scheme);
        if (auto && controls && target.cloud) {
          target.check = async signal => {
            const before = target.cloud.checkpoint();
            if (!before) return false;
            const s = await cloudCall(ctx,credential,'status',[],signal);
            const after = target.cloud.checkpoint();
            if (!after || before.id !== after.id || before.seq !== after.seq) return false;
            if (s.self !== String(identity).padStart(10,'0') || s.channel !== cloudChannel ||
                s.current?.id !== before.id || s.current.seq !== before.seq || s.access !== 'ok' || s.pending)
              throw Error('本局云端授权已变化，已停止连打');
            return s.inferenceReady !== false;
          };
          target.fallback = createCloudFallback(scope,controls,{
            same:() => live() && session === target && !target.ended && auto.same(),
            authorized:() => valid() && round === target && pilot.active(),
            status, check:target.check,
            restored() {
              if (pilot.resume()) { status('云端已恢复，自动连打中'); refresh(); }
            },
            failed(e) { error(e.message,false); },
          });
        }
      }
      if (auto) {
        if (target.cloud && controls && pilot.begin(model,true,concealedPassKey)) {
          if (!rejoin && !auto.continuing) series.start();
          round = target;
          publish({status:rejoin ? '正在核实重连牌桌' : '自动连打中'});
        }
        else publish({status:'未能自动接管，请手动操作',error:true});
      } else if (ready) publish({status:'当前牌桌手动操作'});
      scope.add(() => {
        if (target !== session || target.mount !== scope) return;
        if (target === round && !target.ended && (target.link || !target.auto.same())) lostLink(target,true);
        if (!target.link) abandon(target);
        session = null;
        if (ready) {
          stop();
          if (round === target && target.link) target.link.needSnapshot = true;
          else if (round === target) void afterTable(target);
          else publish({status:'已离桌，可再次匹配'});
        }
      });
      return () => { if (session === target && target.mount === scope && !scope.closed) refresh(); };
    },
    async enable(on, panel) {
      if (syncAccount()) return;
      disable();
      if (!on || !live() || isManaged()) return;
      const epoch = activation, identity = owner, table = session;
      const current = () => live() && epoch === activation && !panel?.closed && !isManaged()
        && owner === identity && identity === read(() => ctx.native.account()?.id) && session === table;
      const denied = () => { if (current()) publish({ status:'未允许上传数据，云端玄算未开启。', error:true }); };
      try {
        const accepted = await requestNative(ctx, 'upload',
          '云端玄算需发送用户码、手牌、操作、余额、结算和整局录像及其官方地址。手动同步还会上传武将统计和历史局号。',
          () => {
            if (!current()) return false;
            enabled = true;
            void call();
            return true;
          });
        if (!accepted) denied();
      } catch { denied(); }
    },
    subscribe(fn) {
      listeners.add(fn);
      fn();
      return () => listeners.delete(fn);
    },
    async refreshQuota() {
      if (syncAccount() || !ready || !enabled || !paired || refreshing) return;
      const token = paired, generation = activation;
      refreshing = true;
      try {
        const data = await cloudCall(ctx,token,'status',[],ctx.scope.signal);
        if (live() && paired === token && generation === activation && !syncAccount() &&
            data.self === String(owner).padStart(10,'0') && Number.isSafeInteger(data.quota)) {
          quota = data.quota;
          publish(state);
        }
      } catch {
        if (live() && generation === activation) ctx.notify?.('额度刷新失败，请稍后重试');
      } finally { refreshing = false; }
    },
    async syncHistory() {
      const identity = owner, credential = paired, epoch = activation;
      const idle = () => live() && ready && enabled && epoch === activation && credential && paired === credential &&
        owner === identity && identity === read(() => ctx.native.account()?.id) &&
        !round && !session && !matcher.busy();
      if (importing || !idle()) return;
      importing = true;
      publish(state);
      try {
        const status = await cloudCall(ctx,credential,'status',[],ctx.scope.signal,false,idle);
        if (!status.historySync) throw Error('unsupported');
        const data = await collectCloudHistory(ctx,idle);
        if (!idle()) return;
        const r = await cloudCall(ctx,credential,'history',[data],ctx.scope.signal,false,idle);
        if (idle()) ctx.notify?.('已同步武将统计，登记历史局号 ' + r.games + ' 条。录像需另行核验。');
      } catch {
        if (live() && epoch === activation) ctx.notify?.('历史同步未完成，请确认服务已支持并回到大厅重试');
      } finally { importing = false; publish(state); }
    },
    selectScheme(value) {
      if (!['A','B','C'].includes(value) || session || round || matcher.busy() || pilot.active()) return;
      scheme = value;
      publish(state);
    },
    view: () => ({ ...state, scheme, enabled, quota, importing, series:series.view(), deliveryStatus, connected: ready && enabled,
      matching: matcher.busy(), continuous: Boolean(round), inTable: Boolean(session), ...pilot.view() }),
  };
}
