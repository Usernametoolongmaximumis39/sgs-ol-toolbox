import { ResourceScope } from '../../../core/resources.js';
import { read } from '../../../shared/safe-read.js';
import { createModelPilot } from './model-pilot.js';
import { modelObservation, describeMove } from './model-view.js';
export { modelObservation };
import { cloudCall, openCloudTable } from './cloud-records.js';
import { deviceLogin } from './cloud-device.js';
import { createCloudMatch } from './cloud-match.js';
import { createCloudSeries } from './cloud-series.js';
import { deliveryQueue } from './cloud-delivery.js';

export function createPokerAdvisor(ctx, isManaged = () => false) {
  // A session stays in memory and belongs to the current native account.
  let enabled = false, ready = false;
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
    if (round && !round.ended && !pilot.active()) round = null;
    publish(state);
  }, current);
  let missing = false, renewAt = 0;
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
      const credential = await deviceLogin(ctx,identity,signal,same,interactive ? publish : null);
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
    if (!delivery) {
      const credential = paired;
      delivery = deliveryQueue(ctx,credential,identity,result.channel,
        () => live() && paired === credential && identity === read(() => ctx.native.account()?.id),
        message => ctx.notify?.(message), undefined, due => {
          if (paired === credential && missing !== due) { missing = due; publish(state); }
        });
      missing = result.access === 'record_due';
      void delivery.sync();
    }
    return result;
  }
  const matcher = createCloudMatch(ctx, () => enabled && ready && !isManaged(), async (signal, valid, continuing) => {
    let token;
    let queued = false;
    const pause = ms => new Promise(resolve => {
      if (signal.aborted) return resolve();
      const wake = () => { clearTimeout(timer); signal.removeEventListener('abort',wake); resolve(); };
      const timer = setTimeout(wake,ms);
      signal.addEventListener('abort',wake,{once:true});
    });
    try {
      let check = await accountStatus(signal,valid,false);
      // The delivery queue owns replay requests and its own clock. Only poll
      // admission here. A delayed receipt must never start a game early.
      while (continuing && valid() && check?.access === 'record_due') {
        missing = true;
        publish({ status:'正在等候补交录像，收件后自动匹配' });
        await pause(5000);
        if (!valid()) return;
        check = await accountStatus(signal,valid,false);
      }
      if (!check || !valid()) return;
      token = paired;
      if (check.current || check.pending) throw Error('上一局尚未结算，已停止连打');
      if (check.access === 'exhausted') throw Error('额度已用完，已停止连打');
      if (check.access === 'record_due') {
        missing = true;
        void delivery?.sync();
        throw Error('请先补交逾期录像');
      }
      if (!['ok','capacity'].includes(check.access)) throw Error('云端暂不可用，已停止连打');
      while (valid()) {
        queued = true;
        const {position} = await cloudCall(ctx,token,'wait',[true],signal);
        if (!valid()) break;
        if (position === 0) { queued = false; return; }
        publish({ status:'云端排队第 ' + position + ' 位' });
        await pause(3000);
      }
    } finally {
      if (queued) void cloudCall(ctx,token,'wait',[false]).catch(() => {});
    }
  }, status => publish({ status }));
  function stop() {
    task?.dispose();
    task = lastKey = null;
  }
  function current() {
    if (!enabled || !ready || !live() || !session?.cloud) return null;
    const s = session?.read();
    if (!s?.adviceTurn || pilot.handled(s.adviceTurn.key)) return null;
    const input = modelObservation(s);
    const localKey = !input && pilot.passKey(s);
    if (localKey) return { key: localKey, localPass: true };
    return { input, key: input && JSON.stringify([s.adviceTurn.key, input]) };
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
    } else pilot.check();
    return changed;
  }
  function refresh() {
    if (!enabled || !ready || !live() || !pilot.active()) return;
    syncAccount();
    if (!enabled) return;
    pilot.observe();
    if (!pilot.active()) return stop();
    const turn = current();
    if (!turn?.input) { stop(); return; }
    if (turn.key === lastKey) return;
    stop();
    lastKey = turn.key;
    void call(turn);
  }
  function error(message, health) {
    round = null;
    pilot.fail(message);
    if (health) enabled = ready = false;
    publish({ status: message, error: true });
  }
  async function call(turn) {
    const health = !turn;
    const active = task = new ResourceScope();
    const validTask = () => live() && task === active && !active.closed;
    const fail = message => { if (validTask()) error(message, health); };
    publish({ busy: true, status: health ? '正在连接云端玄算' : '正在分析此手' });
    active.timeout(() => { fail('服务响应超时，请检查连接'); active.dispose(); }, health ? 125000 : 8500);
    try {
      if (health) {
        const result = await accountStatus(active.signal,validTask,true);
        if (!validTask() || syncAccount() || !result) return;
        if (result.updateRequired) return fail('请更新三国斗地主插件至 ' + result.minPluginVersion);
        if (!['ok','capacity'].includes(result.access)) return fail(({ exhausted:'请向魔孙权签到抵扣欠费', record_due:'待补交上一局录像',
          pending_settlement:'上一局尚待核实' })[result.access] || '云端暂不可用');
        model = 'cloud';
        cloudChannel = result.channel;
        ready = true;
        publish({status: '云端已连接 · 尾号 ' + result.self.slice(-4) +
          (result.signedToday === false ? '，可 @魔孙权 发送「签到」领取今日额度' : '') +
          '，匹配后自动连打，消耗欢乐豆和额度'});
        return;
      }
      const action = await session?.cloud?.decide(active.signal,turn.input);
      if (!validTask()) return;
      if (!pilot.active()) return;
      if (current()?.key !== turn.key) { stop(); refresh(); return; }
      const choice = describeMove(action, turn.input);
      if (!choice) return fail('云端返回的出牌与当前手牌不符');
      publish({status:'自动连打中'});
      if (validTask()) pilot.play(turn,{model,ranked:[action]},[choice.title,choice.cards].filter(Boolean).join(' '));
      return;
    } catch (e) {
      if (validTask() && e.message === '请重新配对云端服务') paired = null;
      return fail(/^(请|云端|暂时|额度|局面|本局|上一局)/.test(e.message) ? e.message : '云端连接失败');
    } finally {
      active.dispose();
      if (task === active) task = null;
    }
  }
  function disable() {
    round = null;
    matcher.stop();
    missing = false;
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
    if (!target.settled || !target.auto.same() || target.match.room?.TableId !== 0) {
      round = null;
      publish({status:'牌桌异常关闭，已停止连打',error:true});
      return;
    }
    publish({status:'正在确认本局结算'});
    const accepted = await target.cloud.flush();
    if (round !== target) return;
    round = null;
    if (!accepted) return publish({status:'结算待核实，已停止连打',error:true});
    if (session || !target.auto.same() || target.match.room.TableId !== 0)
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
    syncAccount,
    manual() {
      round = null;
      pilot.manual();
      publish(state);
    },
    canReturn(match) {
      return Boolean(round && round === session && round.match === match && round.auto.same());
    },
    onTableEvent(type, data, seat, snapshot) {
      if (type === 'end' && round && round === session) {
        series.settle(round, data);
        round.ended = true;
        round.settled ||= !!data.settled;
        stop();
        publish({status:round.settled ? '本局已结算，即将自动匹配' : '正在等待本局结算'});
      }
      pilot.event(type,data,seat);
      if (session?.cloud) session.cloud.event(type,data,type === 'turn' && data.seat === seat ? modelObservation(snapshot()) : null);
    },
    match(lobby, mode) {
      if (!syncAccount() && !session && !round && !pilot.active() && ready && !isManaged()) void matcher.start(lobby, mode);
    },
    stopMatch() {
      if (matcher.busy()) return matcher.stop();
      if (!round && !pilot.active()) return;
      const playing = pilot.active();
      round = null;
      stop();
      pilot.stop('已停止接管，请手动继续本局');
      publish({stopped:true,status:playing ? '已停止接管，请手动继续本局' : '已停止连打'});
    },
    attach(scope, readState, controls, native) {
      syncAccount();
      round = null;
      const auto = matcher.claim(native);
      pilot.attach(scope, controls);
      const target = session = { read: readState, auto, match:native?.match };
      if (native && enabled && ready && cloudChannel) {
        const credential = paired, identity = owner;
        const valid = () => live() && enabled && credential === paired && owner === identity
          && identity === read(() => ctx.native.account()?.id);
        target.cloud = openCloudTable(ctx, native.match, native.origin, cloudChannel,
          (name,args,signal) => cloudCall(ctx, credential, name, args, signal || ctx.scope.signal),
          valid, pilot.view, message => { if (valid() && session === target) error(message,false); }, delivery, true);
      }
      if (auto) {
        if (target.cloud && controls && pilot.begin(model,true)) {
          if (!auto.continuing) series.start();
          round = target;
          publish({status:'自动连打中'});
        }
        else publish({status:'未能自动接管，请手动操作',error:true});
      } else if (ready) publish({status:'当前牌桌手动操作'});
      scope.add(() => {
        if (target !== session) return;
        session = null;
        if (ready) {
          stop();
          if (round === target) void afterTable(target);
          else publish({status:'已离桌，可再次匹配'});
        }
      });
      return () => { if (session === target) refresh(); };
    },
    enable(on) {
      if (syncAccount()) return;
      disable();
      if (on && live() && !isManaged()) { enabled = true; void call(); }
    },
    subscribe(fn) {
      listeners.add(fn);
      fn();
      return () => listeners.delete(fn);
    },
    submitReplay(file) {
      if (syncAccount() || !delivery) return ctx.notify?.('请先开启云端玄算，再补交录像');
      void delivery.sync(file);
    },
    view: () => ({ ...state, enabled, series:series.view(), canUpload: Boolean(delivery && missing), connected: ready && enabled,
      matching: matcher.busy(), continuous: Boolean(round), inTable: Boolean(session), ...pilot.view() }),
  };
}
