import { POKER_TABLE_SCENE } from '../../src/shared/poker-table-mode.js';
import { read } from '../../src/shared/safe-read.js';

const MIN_BEANS = 100_000;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const OFFSET = 8 * 60 * MINUTE;
const OPEN = 10 * 60 * MINUTE;
const LOW_BALANCE = '欢乐豆余额低于 10 万';
const UNKNOWN_BALANCE = '暂时无法读取欢乐豆余额';
const AFTER_HOURS = '托管仅在 10:00–24:00（GMT+8）开放';
const MATCH_TIMEOUT = 15_000;
const TABLE_TIMEOUT = 35_000;

function today(now) {
  return Math.floor((now + OFFSET) / DAY) * DAY - OFFSET;
}

function stopTime(text, now) {
  if (!text) return today(now) + DAY;
  if (!/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/.test(text)) return null;
  const [hours, minutes] = text.split(':').map(Number);
  const deadline = today(now) + (hours * 60 + minutes) * MINUTE;
  return deadline > now ? deadline : null;
}

export function formatPokerStopTime(deadline) {
  const minute = Math.floor((deadline + OFFSET) % DAY / MINUTE) || 24 * 60;
  return [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, '0')).join(':');
}

export function createPokerAutoTrustee(ctx, lobby, now = Date.now) {
  const minimumBeans = ctx.core?.distribution === 'dev' ? 0 : MIN_BEANS;
  let run;
  const account = () => ctx.native.account().id;
  const proxy = () => ctx.game.getServerProxy();
  const sameSession = current => current.account === account() && current.proxy === proxy()
    && current.proxy.ConnectedSucess1 === true && current.proxy.IsOffline !== true
    && current.proxy.ConnId === current.connection;

  function balanceIssue(current) {
    const balance = lobby.happyBeans();
    if (balance === null) return UNKNOWN_BALANCE;
    // The inventory notification can arrive after the result. Keep a ceiling
    // until the native balance reflects the deduction.
    if (current && balance <= current.balanceCeiling) current.balanceCeiling = Infinity;
    return Math.min(balance, current?.balanceCeiling ?? Infinity) < minimumBeans ? LOW_BALANCE : '';
  }

  function startIssue() {
    const timestamp = now();
    if (timestamp < today(timestamp) + OPEN) return AFTER_HOURS;
    const source = proxy();
    if (!account() || source?.ConnectedSucess1 !== true || source.IsOffline === true
      || ctx.game.getClass?.(POKER_TABLE_SCENE) || !lobby.actions()?.canStartAutomatic) {
      return '请在可匹配的经典版三国斗地主大厅开启';
    }
    return balanceIssue();
  }

  function stop(current, reason) {
    current.reason ||= reason;
  }

  function authorize(current) {
    if (run !== current || current.reason || !sameSession(current)) return false;
    const timestamp = now();
    const reason = timestamp >= current.deadline
      ? (current.deadline === current.midnight ? '已到 24:00' : '已到定时停止时间')
      : timestamp < current.opens ? AFTER_HOURS : '';
    if (reason) stop(current, reason);
    return !reason;
  }

  function begin(current, actions) {
    const attempt = current.attempt = { actions, phase: '', phaseSince: now(), openingBalance: lobby.happyBeans() };
    const allowMatch = () => {
      if (!authorize(current) || current.attempt !== attempt) return false;
      const issue = balanceIssue(current);
      if (issue) stop(current, issue);
      return !issue;
    };
    if (!actions.startAutomatic(allowMatch)) {
      current.attempt = null;
      stop(current, '未能开始匹配');
    }
  }

  function tick() {
    const current = run;
    if (!current || current.reason && !current.attempt) return;
    if (!sameSession(current)) {
      stop(current, '账号或连接已变化');
      current.attempt = null;
      return;
    }
    authorize(current);
    const attempt = current.attempt;
    if (attempt?.table) return;
    const actions = lobby.actions();
    if (attempt) {
      const phase = attempt.actions.automaticPhase;
      if (phase !== attempt.phase) {
        attempt.phase = phase;
        attempt.phaseSince = now();
      }
      if (phase === 'seated' || phase === 'started') {
        if (now() - attempt.phaseSince >= TABLE_TIMEOUT) {
          stop(current, '牌桌未能接管，请手动继续');
          current.attempt = null;
        } else if (actions === attempt.actions) actions.prepareAutomatic?.();
        return;
      }
      if (actions !== attempt.actions || ['idle', 'entered', 'failed'].includes(phase)) {
        stop(current, phase === 'failed' ? attempt.actions.status : '本次匹配已结束');
        current.attempt = null;
        return;
      }
      const issue = balanceIssue(current);
      if (issue) stop(current, issue);
      if (phase === 'queued' && current.reason && !attempt.cancelSent) {
        attempt.cancelSent = actions.cancelAutomatic();
      }
      if (phase !== 'queued' && now() - attempt.phaseSince >= MATCH_TIMEOUT) {
        stop(current, '等待匹配确认超时');
        if (phase === 'entering') current.attempt = null;
      }
      return;
    }
    if (current.reason) return;
    if (actions?.canStartAutomatic) {
      const issue = balanceIssue(current);
      if (issue) stop(current, issue);
      else begin(current, actions);
    } else if (now() >= current.returnBy) stop(current, '未能返回可匹配的三国斗地主大厅');
  }

  ctx.scope.interval(tick, 250);

  return {
    start(time = '') {
      if (run && (!run.reason || run.attempt)) return '已有托管正在运行或收尾';
      const issue = startIssue();
      if (issue) return issue;
      const timestamp = now();
      const deadline = stopTime(time.trim(), timestamp);
      if (deadline === null) return '请输入今天尚未到达的 GMT+8 时间（HH:MM）';
      const source = proxy();
      run = {
        account: account(), proxy: source, connection: source.ConnId, deadline,
        opens: today(timestamp) + OPEN, midnight: today(timestamp) + DAY,
        lost: 0, won: 0, balanceCeiling: Infinity, returnBy: timestamp + MATCH_TIMEOUT,
      };
      tick();
      return '';
    },
    stop() {
      if (run) { stop(run, '已手动停止'); tick(); }
    },
    view() {
      const current = run?.account === account() ? run : null;
      const busy = Boolean(current && (!current.reason || current.attempt));
      const issue = busy ? '' : startIssue();
      const attempt = current?.attempt;
      const reason = current?.reason;
      const status = reason && attempt ? `${reason} · ${attempt.table ? '等待本局结束' : '等待匹配结束'}`
        : reason || attempt?.status || (busy ? (attempt ? '正在自动匹配' : '正在返回大厅') : issue);
      return { busy, stopping: Boolean(busy && reason), canStart: !busy && !issue, status,
        deadline: busy && !reason ? current.deadline : null,
        lost: current?.lost ?? 0, won: current?.won ?? 0 };
    },
    takeTable(match, matchActions) {
      const current = run, attempt = current?.attempt;
      if (!attempt || attempt.table || attempt.actions !== matchActions
        || attempt.actions.assignedTable !== match.tableId || match.account !== current.account
        || match.proxy !== current.proxy || match.connection !== current.connection || !sameSession(current)) return null;
      attempt.table = true;
      attempt.status = '正在进入牌局';
      return {
        status(message) { attempt.status = message; },
        fail(reason) { stop(current, reason); },
        result({ beans, result }) {
          if (current.attempt !== attempt || attempt.settled || !sameSession(current)
            || !Number.isSafeInteger(beans) || (beans > 0 && result !== 0) || (beans < 0 && result === 0)) return;
          attempt.settled = true;
          attempt.status = '已结算，正在返回大厅';
          if (beans > 0) current.won += beans;
          if (beans < 0) {
            current.lost -= beans;
            current.balanceCeiling = Math.max(0, Math.min(current.balanceCeiling, attempt.openingBalance) + beans);
            if (current.balanceCeiling < minimumBeans) stop(current, LOW_BALANCE);
          }
        },
        close() {
          if (current.attempt !== attempt) return;
          if (!attempt.settled) stop(current, '未收到本局豆数结算，请核对战绩');
          current.attempt = null;
          current.returnBy = now() + MATCH_TIMEOUT;
        },
      };
    },
  };
}
