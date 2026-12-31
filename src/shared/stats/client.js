import { trains, grantTraining, extendedTraining, trainingRevision } from './training.js';
import { observeChoices } from './observe.js';
import { clientBuild, developmentDay } from './source.js';
import { createLeadership } from './leadership.js';
import {
  openJournal,
  retirePreviousGrant,
  studyScope,
  hash,
  random,
  dayAt,
  enrolled,
  resultsRevision,
  resultsOnly,
  clean,
  enable,
  record,
  beginRemoval,
  stopSharingBuild,
  nextSend,
  ack,
  rejectRound,
} from './store.js';

// Partner launchers (including 4399) embed the same classic game origin.
// Never authorize the login portal, parent frame, referrer or a wildcard.
export const classicOrigins = Object.freeze(['https://web.sanguosha.com']);
export const classicFrame = (loc) =>
  classicOrigins.includes(loc?.origin) && /^\/220\/h5_2\/index(?:_\d+)?\.php$/.test(loc.pathname);

export function createClient(
  ctx,
  {
    clock = Date.now,
    transport,
    storage = openJournal,
    leadership = createLeadership(ctx.window),
    // The signed Android overlay supplies its own exact document check and
    // observes confirmed projections over its local bridge. Never infer a
    // second host from user input, URL parameters or the user agent.
    checkFrame = classicFrame,
    observe = observeChoices,
  } = {}
) {
  const win = ctx.window,
    doc = ctx.document,
    owner = ctx.scope;
  const development = ctx.core?.channel === 'dev';
  // Only the independent, host-verified plugin can opt in on a real dev game
  // page. Keep development build labels and all legacy dev queues local.
  const devStudy = development && ctx.study === true && typeof ctx.observeVerification === 'function';
  const build = development ? undefined : clientBuild(ctx.core);
  const platform = ctx.core?.platform === 'microclient' ? 'microclient' : 'browser';
  const listeners = new Set();
  // Keep an uncommitted stop tied to its local account and grant, even across
  // disconnects. Never let a failed write fall back to the last saved permit.
  const stops = new Map();
  const failedStop = () => stops.has(key);
  // Persist the stop before starting the journal write. The random
  // local grant epoch is unrelated to the account and daily deletion tokens.
  const stopKey = (auth) =>
    typeof auth === 'string' && /^[a-f0-9]{64}$/.test(auth) ? 'sgs-stats-stop:' + auth : '';
  function stopMarker(auth, operation) {
    const name = stopKey(auth);
    if (!name) return false;
    try {
      if (operation === 'write') win.localStorage.setItem(name, '1');
      else if (operation === 'clear') win.localStorage.removeItem(name);
      else return win.localStorage.getItem(name) === '1';
    } catch {
      // The in-memory fence still holds if both storage mechanisms fail.
    }
    return false;
  }
  // The earlier standalone plugin owns a different journal and withdrawal
  // keys. Leave it intact and pause the core while that plugin is running.
  const standalone = () => ctx.standaloneEnabled?.() === true;
  // The desktop shell can mount while the current login is still being
  // verified. The Android bridge has its own document and session checks.
  let verified = !ctx.observeVerification;
  // The old notice covered only time spent with shanhe-run enabled. Do not
  // infer consent for an always-on core from the existence of its journal.
  const inScope = (s) =>
    verified &&
    !standalone() &&
    enrolled(s) &&
    (ctx.study ? s.permit.toolbox === studyScope : s.permit.toolbox === true || (s.permit.toolbox == null && ctx.runnerEnabled?.() === true));
  // Migrate in the very same transaction as every read or edit. This also
  // handles another tab writing an old permit after this page was opened.
  async function openStudyStorage() {
    const journal = await storage(win);
    return {
      close: () => journal.close(),
      update: (slot, edit) => journal.update(slot, s => {
        const retired = retirePreviousGrant(s);
        const save = edit && edit(s) !== false;
        return retired || !!save;
      }),
    };
  }
  const withdrawalEpoch = s => (s?.permit ?? (ctx.study && !s?.revoking ? s?.retired : null))?.epoch;
  const owns = () => leadership.owns(key);
  let db = null,
    key = '',
    account = '',
    state = null,
    epoch = 0,
    closed = false,
    ticking = false,
    active = false,
    stopping = false;
  let opening = null,
    observer = null,
    pending = null,
    labelled = false,
    talk = null,
    attempt = 0,
    next = 0,
    lastCheck = 0;
  let info = '',
    fault = '',
    ticketState = '',
    lastDay = '',
    editing = false,
    contactBusy = false,
    retryStop = false;
  let lastSent = 0,
    wired = null,
    urgent = false,
    storageFault = false,
    manualOffer = false,
    suppressed = false;
  const accountId = () => {
    try {
      return String(ctx.native.account()?.id || '');
    } catch {
      return '';
    }
  };
  const current = (n) => !closed && !owner.signal?.aborted && n === epoch && account && account === accountId();
  const hasPending = (d) => d.dirty || !!d.aiQueue?.length;
  const sendable = (d) => hasPending(d) && !developmentDay(d);
  const respectBuildChoice = (s) => {
    if (labelled && s.permit?.shareBuild !== true) pending?.abort();
  };
  const valid = () =>
    !failedStop() && !stopping && active && current(epoch) && allowedHost() && owns() && inScope(state);
  const refresh = () => {
    for (const fn of listeners) {
      try {
        fn();
      } catch {
        /* A stale panel cannot affect the game or delivery. */
      }
    }
  };
  const error = (msg) => {
    fault = msg;
    refresh();
  };
  const log = (msg) => {
    info = msg;
    refresh();
  };
  const noStorage = '本机存储不可用，未开启新上报。请先允许本站使用本地存储。';
  const allowedHost = () => (!development || (devStudy && classicFrame(win.location))) && checkFrame(win.location);
  const wire = () => {
    if (!valid() || !allowedHost()) return unplug();
    const n = epoch,
      auth = state.permit.epoch;
    if (wired !== auth) unplug();
    if (observer) {
      try {
        observer.probe();
      } catch {
        unplug();
        error('当前游戏场景无法读取，将稍后重试。');
      }
      return;
    }
    const authorized = () => current(n) && valid() && state.permit.epoch === auth && wired === auth;
    wired = auth;
    try {
      observer = observe(ctx, state.permit, authorized, add, log, clock);
    } catch {
      unplug();
      error('当前版本无法读取部分统计，工具箱其他功能仍可使用。');
    }
  };
  function unplug() {
    wired = null;
    observer?.dispose();
    observer = null;
  }
  function detach() {
    active = false;
    pending?.abort();
    talk?.abort();
    unplug();
  }
  function switchAccount(id) {
    epoch++;
    detach();
    leadership.release();
    account = id;
    manualOffer = suppressed = false;
    key = '';
    state = null;
    stopping = false;
    attempt = 0;
    next = 0;
    lastDay = '';
    lastCheck = 0;
    fault = info = ticketState = '';
    urgent = storageFault = retryStop = false;
    lastSent = 0;
    refresh();
  }
  function journalFailure() {
    detach();
    // A version change can permanently close the IDB handle. Reopen on
    // retry instead of issuing another transaction on the same connection.
    opening = null;
    db?.close();
    db = null;
    storageFault = true;
    if (failedStop() || state?.revoking) {
      next = clock() + Math.min(300000, 5000 * 2 ** Math.min(6, attempt++));
      error('已停止发送。撤回状态未能写入本机，请保留本页并重试撤回。');
    } else error(noStorage);
  }
  function pauseForStop(intent) {
    stops.set(key, intent);
    manualOffer = false;
    detach();
  }
  async function saveStop(n, intent) {
    const slot = key;
    if (intent) {
      pauseForStop(intent);
      stopMarker(intent.epoch, 'write');
    } else intent = stops.get(slot);
    const saved = await db.update(slot, (s) => {
      // A settings change keeps the grant. A fresh opt-in gets a different epoch.
      if (s.revoking || !intent.epoch || withdrawalEpoch(s) !== intent.epoch) return false;
      beginRemoval(s);
    });
    if (!saved.permit) signalChange('withdraw');
    stopMarker(intent.epoch, 'clear');
    if (stops.get(slot) === intent) stops.delete(slot);
    if (!current(n)) return;
    state = saved;
    next = attempt = lastCheck = 0;
    storageFault = false;
    fault = '';
    info = saved.permit
      ? '授权已在其他页面更改，请核对后重新撤回。'
      : saved.revoking
        ? intent.denied
          ? '授权状态已变化，已停止并请求撤回。'
          : '已停用，正在撤回已上报数据…'
        : '已停止，当前没有待撤回的统计。';
    refresh();
  }
  async function add(topic, item, when) {
    if (!valid() || !key) return;
    const n = epoch,
      auth = state.permit.epoch;
    try {
      const changed = await db.update(key, (s) => {
        if (!current(n) || !valid() || !inScope(s) || stopMarker(auth)) return false;
        return record(s, win, when, auth, topic, item, build);
      });
      if (!current(n) || stopping || editing) return;
      respectBuildChoice(changed);
      state = changed;
      if (!enrolled(state)) {
        detach();
        refresh();
        return;
      }
      if (topic === 'battle') log('已记录一场结算，等待发送。');
      if (topic === 'plugin' || topic === 'hill' || topic === 'training') refresh();
      if (topic === 'training' || topic === 'battle' || (topic === 'hill' && item.kind !== 'seen')) {
        urgent = true;
        if (!ticking) void tick(true);
      }
    } catch {
      if (current(n)) {
        storageFault = true;
        lastCheck = 0;
        error(noStorage);
      }
    }
  }
  const withdrawn = '已停止，服务器已确认撤回本设备当前账号的统计。';
  function syncWithdrawal(fresh) {
    // Another tab can commit the server receipt while this one is waiting to send.
    if (!state?.revoking || fresh.revoking || fresh.permit || fresh.days.length ||
        fresh.decision !== state.decision) return false;
    info = withdrawn;
    fault = '';
    return true;
  }
  async function transmit(n) {
    if (!current(n) || pending || stopping || clock() < next || !state || !allowedHost()) return;
    if (!state.revoking && !state.days.some(sendable)) return;
    // Skip polls inside the daily rate limit. Never defer a pending training
    // block, withdrawal or stop marker. Recheck the actual request below.
    if (!state.revoking && lastSent && !stopMarker(state.permit?.epoch) &&
        !state.days.some(d => d.aiQueue?.length) &&
        clock() - lastSent < (urgent || state.days.some(d => d.queue?.length) ? 2500 : 30000)) return;
    // Re-read immediately before transmit. Another tab may have stopped sharing.
    const fresh = await db.update(key);
    if (!current(n) || stopping || editing) return;
    if (state.permit?.epoch !== fresh.permit?.epoch || state.revoking !== fresh.revoking) {
      syncWithdrawal(fresh);
      detach();
      state = fresh;
      lastCheck = 0;
      refresh();
      return;
    }
    state = fresh;
    if (stopMarker(state.permit?.epoch)) {
      await saveStop(n, { epoch: state.permit.epoch });
      if (current(n) && state.revoking) retryStop = true;
      return;
    }
    const req = nextSend(state, platform, dayAt(clock()));
    if (!req) return;
    if (
      req.route === 'submit' &&
      (!valid() ||
        (!req.ai && lastSent && clock() - lastSent < (urgent || req.body.matches.length ? 2500 : 30000)))
    )
      return;
    const controller = new AbortController();
    pending = controller;
    labelled = !!(req.body.client || req.body.mixedDay);
    let confirmingStop = false;
    try {
      const res = await transport(win, req, controller.signal);
      if (!current(n) || controller.signal.aborted) return;
      if (res?.ok !== true) throw Error(res?.error || 'reply');
      confirmingStop = req.route === 'withdraw';
      const saved = await db.update(key, (s) => ack(s, req, clock(), res));
      if (!current(n) || stopping) return;
      state = saved;
      attempt = 0;
      next = 0;
      fault = '';
      lastSent = clock();
      urgent = saved.days.some(sendable);
      if (req.route === 'withdraw') info = saved.revoking ? '正在撤回旧版记录…' : withdrawn;
      else if (req.ai) info = res.complete ? '云端已收到整局训练记录。' : '对局记录正在分段上传。';
      else info = req.body.matches.length ? '云端已收到这局战绩。' : '云端服务已确认接收。';
      refresh();
    } catch (e) {
      if (!current(n) || controller.signal.aborted) return;
      if (confirmingStop) throw e; // Reopen a broken journal before the next retry.
      next = clock() + Math.min(300000, 5000 * 2 ** Math.min(6, attempt++));
      // A consent failure invalidates the grant, not just the current game.
      // Fence the observer and all queued chunks before awaiting storage.
      if (
        req.route === 'submit' &&
        (['withdrawn', 'notice_changed', 'consent'].includes(e.message) || /_consent$/.test(e.message))
      ) {
        await saveStop(n, { epoch: req.epoch, denied: true });
        if (current(n) && state.revoking) retryStop = true;
      } else if (
        req.ai &&
        ['conflict', 'invalid', 'fields', 'events', 'training_limit', 'expired', 'length'].includes(e.message)
      ) {
        const saved = await db.update(key, (s) => ack(s, req, clock(), 'rejected'));
        if (!current(n) || stopping) return;
        state = saved;
        next = 0;
        error('本局记录未通过核对或已达上限，已跳过。后续战绩照常上报。');
      } else if (
        req.route === 'submit' &&
        req.body.matches?.length &&
        ['conflict', 'roster', 'report_limit', 'daily_limit'].includes(e.message)
      ) {
        const saved = await db.update(key, (s) => rejectRound(s, req));
        if (!current(n) || stopping) return;
        state = saved;
        next = 0;
        lastSent = 0;
        error(
          req.body.matches.length > 1
            ? '将逐局核对待发送队列。'
            : '一条结算冲突或超过上限，已跳过并继续处理其他记录。'
        );
      } else
        error(
          req.route === 'withdraw'
            ? '已停止。撤回未确认，联网后将自动重试。'
            : '本次上报未成功，稍后重试。不会影响游戏。'
        );
    } finally {
      if (pending === controller) {
        pending = null;
        labelled = false;
      }
    }
  }
  async function tick(force = false) {
    if (closed || owner.signal?.aborted || ctx.pluginsReady?.() === false) return;
    if ((!verified || standalone()) && !state?.revoking) {
      if (active) detach();
      leadership.release();
    }
    const id = accountId();
    if (id !== account) switchAccount(id);
    if (ticking) return;
    const startEpoch = epoch, startedVerified = verified;
    ticking = true;
    try {
      if (!id || !allowedHost() || !win.crypto?.subtle) {
        leadership.release();
        detach();
        return;
      }
      const n = epoch,
        ts = clock();
      if (failedStop() && ts < next) return;
      if (!opening) {
        opening = ctx.study ? openStudyStorage() : storage(win);
        lastCheck = 0;
      }
      db = await opening;
      if (closed) {
        db.close();
        return;
      }
      if (!current(n)) return;
      if (!key) {
        const k = await hash(win, 'shanhe-run-local-only', id);
        if (!current(n)) return;
        key = k;
      }
      if (editing || stopping) return;
      if (failedStop()) {
        await saveStop(n);
        if (!current(n) || editing || stopping || failedStop()) return;
      }
      const hadLock = owns();
      if (
        !verified ||
        standalone() ||
        (!hadLock && doc.hidden) ||
        (state &&
          !inScope(state) &&
          (doc.hidden || (!manualOffer && (state.permit || state.decision || state.revoking))))
      ) {
        leadership.release();
      } else await leadership.acquire(key);
      if (!current(n) || editing || stopping || failedStop()) return;
      const changedOwner = hadLock !== owns();
      if (
        !state ||
        force ||
        changedOwner ||
        active !== (owns() && inScope(state)) ||
        ts - lastCheck >= 10000 ||
        dayAt(ts) !== lastDay
      ) {
        const changed = await db.update(key);
        if (!current(n) || stopping || editing) return;
        const was = state?.permit?.epoch;
        const previousDecision = state?.decision;
        const receivedWithdrawal = syncWithdrawal(changed);
        respectBuildChoice(changed);
        state = changed;
        if (stopMarker(withdrawalEpoch(state))) {
          await saveStop(n, { epoch: withdrawalEpoch(state) });
          if (!current(n) || stopping || editing) return;
        }
        const recovered = storageFault;
        if (fault === noStorage) fault = '';
        storageFault = false;
        lastCheck = ts;
        lastDay = dayAt(ts);
        if (was && (state.permit?.epoch !== was || !owns() || !inScope(state))) detach();
        if (
          state.days.some((x) => x.day < dayAt(ts - 29 * 86400000)) ||
          state.days.some((x) => hasPending(x) && x.day < dayAt(ts - 2 * 86400000))
        ) {
          const saved = await db.update(key, (s) => {
            if (s.permit && !enrolled(s)) return;
            clean(s, ts);
            if (!s.days.length && s.revoking) beginRemoval(s);
          });
          if (!current(n) || stopping) return;
          state = saved;
        }
        active = owns() && inScope(state);
        if (extendedTraining(state.permit) || state.revoking || state.decision !== previousDecision)
          manualOffer = false;
        if (active && !doc.hidden && !state.days.some((d) => d.day === lastDay)) {
          lastSent = 0;
          await add('presence', null, ts);
        }
        if (!current(n) || stopping) return;
        if (
          was !== state.permit?.epoch ||
          receivedWithdrawal ||
          previousDecision !== state.decision ||
          force ||
          changedOwner ||
          !was ||
          recovered
        )
          refresh();
      }
      if (!current(n) || stopping || editing) return;
      wire();
      if (valid() || state.revoking) await transmit(n);
    } catch {
      if (!closed) journalFailure();
    } finally {
      ticking = false;
      // Account or verification may have changed during the journal read.
      // A verified login that missed the lock check needs one fresh pass.
      const resume = !startedVerified && verified && !owns();
      if (!closed && account && (startEpoch !== epoch || resume)) void tick(true);
      else if (retryStop) {
        retryStop = false;
        if (state?.revoking || failedStop()) void retry();
      }
    }
  }
  async function apply(options) {
    if (!state || !key || !current(epoch) || editing || !allowedHost()) return;
    if (failedStop()) return options === 'withdraw' ? retry() : undefined;
    if (!db && options !== 'withdraw') return;
    const choice = options?.action;
    if ((!verified || standalone()) && options !== 'withdraw' && choice !== 'hideBuild') return;
    const quick = ['training', 'results', 'local'].includes(choice);
    if (quick && (options.epoch !== epoch || (state.decision || 0) !== options.decision || !view().offer)) return;
    const n = epoch;
    editing = true;
    try {
      if (choice === 'shareBuild' || choice === 'hideBuild') {
        const enableBuild = choice === 'shareBuild';
        if (options.epoch !== n || !(enableBuild ? view().canShareBuild : view().canHideBuild)) return;
        const auth = state.permit.epoch;
        if (!enableBuild && labelled) pending?.abort();
        let changed = false;
        const saved = await db.update(key, (s) => {
          if (!current(n) || !enrolled(s) || s.permit.epoch !== auth ||
              stopMarker(auth) || (s.decision || 0) !== options.decision ||
              (s.permit.shareBuild === true) === enableBuild) return;
          if (enableBuild) {
            if (!valid() || !inScope(s)) return;
            s.permit.shareBuild = true;
          } else stopSharingBuild(s);
          s.decision = (s.decision || 0) + 1;
          changed = true;
        });
        if (changed) signalChange('build-settings');
        if (!current(n)) return;
        state = saved;
        info = !changed ? '其他页面已更改设置，请核对当前选择。' : enableBuild
          ? '今后的统计会附带工具箱版本和发布渠道。'
          : '已停止附带版本和渠道，其他统计照常。已接收的历史记录不变。';
      } else if (choice === 'toolbox') {
        if (ctx.study) return;
        const saved = await db.update(key, (s) => {
          if (
            !current(n) ||
            !enrolled(s) ||
            stopMarker(s.permit.epoch) ||
            s.permit.toolbox != null ||
            options.epoch !== n ||
            (s.decision || 0) !== options.decision
          )
            return;
          // Preserve the existing training revision, daily credentials,
          // receipts and pending chunks. Only the run condition changes.
          s.permit.toolbox = true;
          s.decision = (s.decision || 0) + 1;
        });
        if (!current(n)) return;
        state = saved;
        if (saved.permit?.toolbox === true) info = '工具箱将按原有范围自动上报。';
      } else if (quick) {
        manualOffer = false;
        suppressed = true;
        const saved = await db.update(key, (s) => {
          // A delayed click from another tab cannot undo a later refusal or withdrawal.
          if (!current(n) || s.revoking || (s.decision || 0) !== options.decision) return;
          if (s.permit) {
            // Upgrading an existing result grant requires a new, explicit training choice.
            if (!enrolled(s) || stopMarker(s.permit.epoch) || !resultsOnly(s.permit) || extendedTraining(s.permit))
              return;
            if (choice === 'local') {
              // Keeping results only also invalidates every stale consent dialog.
              if (trains(s.permit)) s.trainingDecision = trainingRevision;
              s.decision = (s.decision || 0) + 1;
              return;
            }
            if (choice !== 'training') return;
            s.decision = (s.decision || 0) + 1;
          } else if (choice === 'local') {
            s.decision = (s.decision || 0) + 1;
            return;
          } else {
            enable(s, win, clock(), false, true, true, resultsRevision);
            if (build) s.permit.shareBuild = true;
            s.permit.toolbox = ctx.study ? studyScope : true;
          }
          if (choice === 'training') grantTraining(s, clock(), random(win));
        });
        if (!current(n)) return;
        state = saved;
        lastSent = 0;
        active = owns() && inScope(saved);
        info = enrolled(saved)
          ? choice === 'local'
            ? '已保留原有上报范围。'
            : '已开启云端自动上报。'
          : '仅本机使用。可随时在这里重新选择。';
      } else if (options === 'withdraw') {
        stopping = true;
        await saveStop(n, { epoch: withdrawalEpoch(state) });
        if (!current(n)) return;
      } else {
        if (!options || options.accept !== true || options.overseas !== true || state.revoking || state.permit)
          return;
        const saved = await db.update(key, (s) => {
          if (!current(n) || s.revoking || s.permit || s.decision !== state.decision) return;
          enable(s, win, clock(), options.usage === true, options.battle === true, options.shanhe === true);
          if (build) s.permit.shareBuild = true;
          s.permit.toolbox = ctx.study ? studyScope : true;
        });
        if (!current(n)) return;
        unplug();
        state = saved;
        lastSent = 0;
        active = owns() && inScope(saved);
        info = enrolled(saved) ? '已开启云端自动上报，等待今天的首条记录。' : '设置已在其他页面更改，请重新检查。';
      }
      next = 0;
      attempt = 0;
      storageFault = false;
      fault = '';
      lastCheck = 0;
    } catch {
      if (current(n)) {
        if (options === 'withdraw') return journalFailure();
        detach();
        error('本机保存失败，请重试。若无法撤回，请先停用工具箱。');
      }
    } finally {
      editing = false;
      if (current(n)) {
        stopping = false;
        refresh();
        if (ticking && state?.revoking) retryStop = true;
        else void tick(true);
      }
    }
  }
  async function contact(op, topic) {
    if (
      !current(epoch) ||
      !db ||
      !key ||
      !state ||
      contactBusy ||
      !allowedHost() ||
      !['read', 'new', 'erase'].includes(op)
    )
      return;
    const n = epoch;
    contactBusy = true;
    const controller = new AbortController();
    talk = controller;
    try {
      if (op === 'new' && !state.ticket) {
        const code = random(win);
        const saved = await db.update(key, (s) => {
          if (!s.ticket) s.ticket = { code, topic };
        });
        if (!current(n)) return;
        state = saved;
      }
      const t = state.ticket;
      if (!t) return;
      const body = op === 'new' ? { op, code: t.code, topic: t.topic, consent: true } : { op, code: t.code };
      const r = await transport(win, { route: 'feedback', body }, controller.signal);
      if (!current(n) || controller.signal.aborted) return;
      if (!r.ticket) {
        const saved = await db.update(key, (s) => {
          if (s.ticket?.code === t.code) s.ticket = null;
        });
        if (!current(n)) return;
        state = saved;
      }
      ticketState =
        op === 'erase'
          ? '反馈已删除。'
          : r.ticket
            ? r.ticket.reply || '反馈已送达，稍后可查询答复。'
            : '没有找到这条反馈，可能已过期。';
    } catch {
      if (current(n)) ticketState = '反馈服务暂不可用。可点击查询确认是否送达。';
    } finally {
      contactBusy = false;
      talk = null;
      if (current(n)) refresh();
    }
  }
  function view() {
    const ok = !!db && !!key && !!state && !!current(epoch) && allowedHost();
    const today = state?.days?.find((x) => x.day === dayAt(clock()));
    const mayUpgrade = ok && valid() && resultsOnly(state.permit) && !extendedTraining(state.permit);
    const newTrainingScope = mayUpgrade && trains(state.permit) && state.trainingDecision !== trainingRevision;
    return {
      ready: ok,
      devStudy,
      canShareBuild: !!(build && ok && valid() && !state.permit?.shareBuild),
      canHideBuild: !!(ok && enrolled(state) && !failedStop() && !stopping && state.permit.shareBuild === true),
      sharesBuild: !!(ok && state.permit?.shareBuild === true),
      waitingForVerification: !verified,
      standalone: standalone(),
      manualOffer,
      decision: state?.decision || 0,
      offer: !!(
        ok &&
        verified &&
        !standalone() &&
        !state.revoking &&
        !failedStop() &&
        !storageFault &&
        owns() &&
        !doc.hidden &&
        (manualOffer
          ? !state.permit || mayUpgrade
          : !suppressed && (newTrainingScope || (!state.permit && !state.decision && state.last === undefined)))
      ),
      training: trains(state?.permit),
      extendedTraining: extendedTraining(state?.permit),
      trainingSent: today?.aiUploaded || 0,
      trainingSkipped: today?.aiDropped || 0,
      trainingPending: state?.days.reduce((n, d) => n + (d.aiQueue?.length || 0), 0) || 0,
      resultsOnly: resultsOnly(state?.permit),
      results: today?.results,
      storageFault,
      active: !!(ok && valid()),
      retired: !!(ctx.study && ok && state.retired && !state.revoking),
      granted: !!(ok && state.permit),
      legacy: !!(ok && enrolled(state) && state.permit.toolbox == null),
      unsupported: !!(
        ok &&
        state.permit &&
        (!enrolled(state) || (ctx.study ? state.permit.toolbox !== studyScope : state.permit.toolbox != null && state.permit.toolbox !== true))
      ),
      standby: !!(ok && inScope(state) && !owns()),
      pending: !!state?.revoking || failedStop(),
      failedStop: failedStop(),
      shanhe: !!state?.permit?.shanhe,
      usage: !!state?.permit?.usage,
      battle: !!state?.permit?.battle,
      today: today?.hill,
      dirty: !!state?.days.some(sendable),
      disabled: editing,
      account: !!account,
      host: allowedHost() && !!win.crypto?.subtle,
      epoch,
      info: today && developmentDay(today) ? '当天含旧开发版记录，已留在本机，其他日期仍可正常上报和撤回。' : info,
      fault,
      ticket: state?.ticket?.topic || '',
      delivered: state?.delivered || 0,
      skipped: state?.skipped || 0,
      queued: state?.days?.reduce((n, v) => n + (v.queue?.length || 0), 0) || 0,
      clicks: Object.values(today?.plugins || {}).reduce((n, v) => n + v[0] + v[1], 0),
      last: state?.last,
      contactBusy,
      ticketState,
    };
  }
  function retry() {
    if (editing || closed) return;
    if (ticking && (state?.revoking || failedStop())) {
      retryStop = true;
      return;
    }
    if (pending) return;
    next = 0;
    lastSent = 0;
    return tick(true);
  }
  // Use the same minimal invalidation message as the 0.7.54 beta. No
  // account, token or preference is broadcast. Only local storage can
  // confirm a change, including when the other tab has a different account.
  let updates;
  function signalChange(kind) {
    try {
      updates?.postMessage(kind);
    } catch {
      // Storage events and periodic journal reads remain in effect.
    }
  }
  async function reconcileTab({ data }) {
    if (!['withdraw', 'build-settings'].includes(data) || !key || !db || !state?.permit || closed) return;
    const n = epoch, auth = state.permit.epoch, journal = db;
    const same = () => current(n) && db === journal && state?.permit?.epoch === auth && !stopping;
    try {
      const fresh = await journal.update(key);
      if (!same()) return;
      if (fresh.permit?.epoch !== auth) {
        detach();
        manualOffer = false;
        // Leave the initiating tab time to finish its withdrawal.
        if (fresh.revoking) next = clock() + 3000;
      } else {
        respectBuildChoice(fresh);
        if (fresh.permit.shareBuild === state.permit.shareBuild ||
            (fresh.decision || 0) <= (state.decision || 0)) return;
      }
      state = fresh;
      lastCheck = 0;
      info = '';
      refresh();
    } catch {
      if (same()) journalFailure();
    }
  }
  try {
    updates = new win.BroadcastChannel('sgs-core-stats-withdraw-v1');
    updates.onmessage = reconcileTab;
  } catch {
    // Some embedded browsers only support the storage fallback.
  }
  function dispose() {
    if (closed) return;
    closed = true;
    try { updates?.close(); } catch { /* Always release the journal and listeners. */ }
    epoch++;
    detach();
    leadership.release();
    db?.close();
    listeners.clear();
  }
  owner.add(dispose);
  if (ctx.observeVerification) {
    owner.add(ctx.observeVerification(({ state: status }) => {
      const next = status === 'verified';
      if (closed || next === verified) return;
      verified = next;
      if (!verified) {
        manualOffer = false;
        if (active && !state?.revoking) detach();
        leadership.release();
      }
      refresh();
      void tick(true);
    }));
  }
  owner.interval(() => void tick(), 2000);
  owner.listen(doc, 'visibilitychange', () => void tick(true));
  owner.listen(win, 'online', () => void retry());
  owner.listen(win, 'storage', (event) => {
    const auth = withdrawalEpoch(state);
    if (!current(epoch) || failedStop() || event.key !== stopKey(auth) || !stopMarker(auth)) return;
    pauseForStop({ epoch: auth });
    refresh();
    void retry();
  });
  void tick();
  return {
    view,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async requestOffer() {
      if (
        !verified ||
        !view().ready ||
        (state.permit && (!resultsOnly(state.permit) || extendedTraining(state.permit))) ||
        state.revoking ||
        editing
      )
        return;
      manualOffer = true;
      if (!owns()) await tick(true);
      refresh();
    },
    apply,
    contact,
    tick,
    retry,
    dispose,
  };
}
