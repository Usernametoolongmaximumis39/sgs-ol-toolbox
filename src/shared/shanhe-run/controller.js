import { observe } from './native.js';

export const defaults = {
  unit: 'battle', target: 1, delay: 650, errors: 3, idle: 120, minutes: 15,
  policy: 'model', rebirth: 'auto', heroes: [], missing: 'once', swaps: 3, route: 'advance', difficulty: 0, chapters: '',
};

function integer(value, min, max) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error('请输入 ' + min + ' 到 ' + max + ' 的整数');
  return n;
}

export function options(input = {}) {
  const v = { ...defaults, ...input };
  if (!['auto','manual'].includes(v.rebirth) || !['model', 'basic'].includes(v.policy) || !['battle', 'run'].includes(v.unit) || !['battle', 'events', 'advance'].includes(v.route)
      || !['once', 'limit', 'first'].includes(v.missing)) throw new Error('选项无效，请重新选择');
  const parse = text => (Array.isArray(text) ? text.map(String) : String(text).split(/[,，、\n]/)).map(x => x.trim()).filter(Boolean);
  return {
    policy: v.policy, rebirth:v.rebirth, unit: v.unit, route: v.route, missing: v.missing, heroes: parse(v.heroes), chapters: parse(v.chapters),
    target: integer(v.target, 1, 100), delay: integer(v.delay, 400, 5000), errors: integer(v.errors, 1, 10),
    idle: integer(v.idle, 30, 600), minutes: integer(v.minutes, 1, 60), difficulty: integer(v.difficulty, -1, 100),
    swaps: integer(v.swaps, 1, 10),
  };
}

// The observer never sends actions. A plan is valid only during the poll that produced it.
// The controller owns all counters, timers and duplicate suppression for one manual start.
export function createRunner(ctx, { now = Date.now, inspect = observe } = {}) {
  let session, timer, disposed = false, polling = false, settings = {};
  let state = { running: false, battles: 0, runs: 0, moves: 0, swaps: 0, status: '未启动', last: '', result: '' };
  const listeners = new Set();
  // Pending debits outlive a manual stop/start or round transition on this runner.
  const swapDebit = new WeakMap();
  const snapshot = () => ({ ...state, settings: { ...settings } });
  function publish(change) {
    if (Object.keys(change).every(key => change[key] === state[key])) return;
    Object.assign(state, change);
    for (const listener of [...listeners]) {
      try { listener(snapshot()); } catch (e) { ctx.reportError?.(e); }
    }
  }
  function halt(status) {
    if (timer != null) ctx.window.clearInterval(timer);
    session = timer = null;
    publish({ running: false, status });
  }
  function stop() { if (session) halt('已手动停止'); }
  function step(s, f, t) {
    const o = s.config;
    if (f.stop) return halt(f.stop);
    if (!s.owner) {
      if (!f.owner) return halt('请先登录并进入大厅或山河图');
      s.owner = f.owner;
    }
    const final = f.phase === 'ending' || f.phase === 'score';
    const settlement = final || f.phase === 'result' || f.phase === 'report';
    const reached = () => (o.unit === 'battle' ? state.battles : state.runs) >= o.target;

    // A battle can have an ordinary result, an optional report and a final run sheet.
    // Only a new live battle rearms the battle latch. A newly entered map rearms the run.
    if (settlement && !s.entered) return halt('请先手动关闭上一局结算');
    if (f.phase === 'battle' && !s.inBattle && !s.battleDone && !reached()) {
      s.inBattle = true;
      s.battleAt = t;
      s.battleNo++;
    }
    if (settlement && f.resolved) {
      if (s.inBattle && !s.battleDone) {
        s.battleDone = true;
        s.inBattle = false;
        publish({ battles: state.battles + 1, result: f.result || '已结算' });
      }
      if (final && !s.runDone) {
        s.runDone = true;
        s.noBattle = state.battles === (s.previousBattles ?? 0);
        s.previousBattles = state.battles;
        s.advanced = false;
        s.pool = null;
        publish({ runs: state.runs + 1, result: f.result || state.result });
      }
    }
    if (session !== s) return;
    if (!settlement && reached()) {
      // A second sheet sometimes mounts a few frames after the first closes.
      // Never dispatch another map action while waiting for the final score.
      if (f.phase === 'loading' && t - s.lastAt < 4000) {
        publish({ status: '已达到目标，等待结算退出' });
        return;
      }
      if (o.unit === 'battle' && f.phase === 'reward')
        return halt('已完成节点 ' + state.battles + '/' + o.target + '，按设置停在奖励前');
      return halt('已达到目标');
    }
    if (final && f.resolved && s.noBattle && o.unit === 'battle') return halt('本轮未观察到战斗，请确认当前进度');
    if (f.phase === 'lobby' && s.entered) return halt('已返回大厅，停止挂机');
    if (['map', 'start', 'general', 'fight', 'chapter', 'camp', 'reward', 'adventure'].includes(f.phase)) {
      if (s.inBattle) return halt('未观察到本场结算，请核对进度');
      s.battleDone = false;
      if (f.phase !== 'start') s.runDone = false;
    }
    if (!['lobby', 'loading'].includes(f.phase)) s.entered = true;
    if (s.inBattle && !settlement && t - s.battleAt >= o.minutes * 60000) return halt('战斗达到时长上限');
    // Changes in countdown text and animations must never refresh the watchdog.
    const progress = JSON.stringify([f.phase, f.phase === 'battle' ? s.battleNo : null, f.key]);
    if (progress !== s.progress) {
      s.progress = progress;
      s.since = t;
    }
    const timeout = f.phase === 'battle' ? o.idle * 1000 : 20000;
    const question = f.choiceId && JSON.stringify([f.choice,s.battleNo,f.choiceId]);
    const submission = question || progress;
    const waiting = s.sent.has(submission);
    // Countdown choices are local interruptions. Never stop the entire run
    // for a delayed menu, nor click through it to the ordinary card bar.
    // Account, mode, connection and the absolute battle limit still apply.
    if (f.choice !== s.choice) {
      s.choice = f.choice;
      s.choiceSince = t;
    }
    if (!f.choice && t - s.since >= timeout) return halt('无进展，已停止 · ' + f.status);
    const delayed = f.choice && t - s.choiceSince >= 2000 && (!f.act || waiting);
    const current = waiting ? '等待游戏确认 · ' + (question ? f.choice+'已提交' : f.status) : f.status;
    publish({ status: delayed ? current+' · 提示更新后自动继续' : current,
      ...(delayed ? {lastConflict:current} : {}) });
    // Require two stable polls even on the fast path. Long travel / normal
    // card delays must not consume the short skill countdown.
    const delay = f.choice ? 250 : o.delay;
    if (!f.act || waiting || t - s.since < delay || t - s.lastAt < delay || session !== s) return;
    if (disposed || ctx.scope.closed || ctx.scope.signal?.aborted) return stop();
    // A status observer can redraw an ordinary confirmation or change its
    // price in the same tick. Recheck every dispatch, including non-skill UI.
    if (f.choice && (!question || !f.choiceButton || !f.choiceOwner)) return;
    const fresh = inspect(ctx,s);
    if (fresh.stop || !fresh.act || fresh.phase !== f.phase || fresh.choice !== f.choice ||
        fresh.choiceOwner !== f.choiceOwner || fresh.choiceButton !== f.choiceButton || fresh.status !== f.status ||
        JSON.stringify(fresh.choiceId) !== JSON.stringify(f.choiceId) ||
        JSON.stringify(fresh.key) !== JSON.stringify(f.key) || session !== s ||
        disposed || ctx.scope.closed || ctx.scope.signal?.aborted) return;
    f = fresh;
    // Mark before dispatch. If a handler throws after submission its effects are uncertain.
    s.sent.add(submission);
    if (question) s.choiceSince = t;
    s.lastAt = t;
    const announced={last:f.status, moves:state.moves+Number(f.phase==='battle'), swaps:state.swaps+Number(!!f.swap)};
    try { f.act(); } catch { return halt('操作结果不明，已停止 · ' + f.status); }
    if (s===session) publish(announced);
    if (session === s && f.phase==='battle' && /^(发动技能|选择技能|奔袭 · |自救|无可用闪|确认龙胆|响应 )/.test(f.status)) {
      // Keep the last few issued decisions across the result and score sheets.
      // Do not retain player names or arbitrary on-screen text.
      const issued=f.status.startsWith('响应 ') ? '响应出牌' : f.status;
      publish({reactions:[...(state.reactions || []),issued].slice(-5)});
    }
    if (session === s && f.closes && reached()) halt('已达到目标');
  }

  function poll(s) {
    if (disposed || polling || s !== session || !s) return;
    polling = true;
    try {
      if (ctx.scope.closed || ctx.scope.signal?.aborted) return stop();
      const t = now();
      if (t - s.lastPoll > 20000) return halt('计时器长时间暂停，请核对进度后重启');
      s.lastPoll = t;
      let f;
      try {
        f = inspect(ctx, s);
        s.failures = 0;
      } catch {
        if (++s.failures >= s.config.errors) return halt('连续读取异常，已停止');
        publish({ status: '重新读取界面 · ' + s.failures + '/' + s.config.errors });
        return;
      }
      if (s === session) step(s, f, t);
    } catch { halt('状态检查失败，已停止'); }
    finally { polling = false; }
  }
  function start(input) {
    if (disposed || session || ctx.scope.closed) return;
    let config;
    try { config = options(input); } catch (e) { return halt(e.message); }
    settings = { ...config, heroes: config.heroes.join('，'), chapters: config.chapters.join('，') };
    const s = session = { config, swapDebit, sent: new Set(), lastAt: -Infinity, lastPoll: now(), failures: 0,
      ids: new WeakMap(), nextId: 1, battleNo: 0, runNo: 0 };
    publish({ running: true, battles: 0, runs: 0, moves: 0, swaps: 0, status: '读取山河图', reactions: [], result: '', last: '', lastConflict:'' });
    if (s !== session) return;
    timer = ctx.window.setInterval(() => poll(s), 250);
    poll(s);
  }
  ctx.scope.add(() => { disposed = true; stop(); listeners.clear(); });
  return { start, stop, snapshot, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); } };
}
