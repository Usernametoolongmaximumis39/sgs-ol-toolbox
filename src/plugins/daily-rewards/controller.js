import { isReturnTask } from './return-tasks.js';
import { freeBeanClaim } from '../../shared/free-beans.js';
import { confirmedQuestAttempt } from './quest-rewards.js';
import { planRewards, rows, nativeMethod, taskSkipReason } from './native.js';
import { planChoiceRewards } from './choice-rewards.js';
import { syncMilitaryLists } from './military-rewards.js';
import { DEFAULT_CODE_SERVER, codeServerUrl, mergeCodeText } from './code-sources.js';
import { rewardExclusions } from './exclusions.js';
import { DAILY_FREE_GIFT_KEY, DAILY_FREE_GIFT_LABEL } from './daily-free-gift.js';
import { spendReason } from './permissions.js';
import { shareableCode, reportableCode, parseCodes, parseClipboardCodes, codeAttemptLabel, withoutBindingCodes, CLIPBOARD_PARSER_VERSION } from './codes.js';

const defaults = { automatic: false, sign: true, mail: true, tasks: true, welfare: true, activities: true, autoFlip: false, codes: true, serverCodes: true, clipboardCodes: false, shareCodes: false, ...Object.fromEntries(rewardExclusions.map(([key]) => [key, key !== 'excludeBeans'])) };
const names = { sign: '签到', mail: '邮件', tasks: '任务', welfare: '福利', activities: '活动', codes: '兑换码' };
const safely = fn => { try { return fn(); } catch { return undefined; } };
const uncertainStatuses = new Set(['pending', 'unconfirmed', 'interrupted']);
const treeStep = key => key.startsWith('welfare:tree:');
const dailyFreeGiftRecoveryDelay = 60_000;
const giftAttempts = entry => entry ? Math.max(1, Number(entry.attempts) || 1) : 0;
const giftSettled = (entry, checkedAt) => Number.isFinite(entry.at) && checkedAt - entry.at >= dailyFreeGiftRecoveryDelay;
function canRetryDailyFreeGift(entry, checkedAt) {
  return (uncertainStatuses.has(entry?.status) || entry?.status === 'rejected') &&
    giftAttempts(entry) === 1 && giftSettled(entry, checkedAt);
}
const unconfirmedClaimText = '工具箱暂未确认领取状态，请以游戏内领取记录为准。不会自动重发。';
function savedAttemptText(entry) {
  return entry.text === '暂未确认领取，通常尚未满足领取条件；不会自动重发' ? unconfirmedClaimText : entry.text;
}
// Old ledgers have no explicit workflow group. Keep their dependent steps
// together, while independent task IDs, mails and activity awards can proceed.
const militaryTier = /^activity:(jd|new-jd|ddz-tll):tier:\d+:\d+:[01]$/;
const militaryKind = key => /^activity:(jd|new-jd):/.exec(key)?.[1];
const militaryNames = { jd: '军典', 'new-jd': '节钺令' };
function blockedByNewCardAttempt(key, items) {
  const card = /^welfare:new-card:(\d+)(?::(\d+))?$/.exec(key);
  if (!card) return false;
  const [, id, start] = card;
  const legacyKey = `welfare:new-card:${id}`;
  // If the term is unknown, a saved claim for any term might be for this one.
  if (!start) return Object.keys(items).some(key => key.startsWith(`${legacyKey}:`));
  const previous = items[legacyKey];
  if (!previous) return false;
  // The old entry left out the activation, so it only belongs to an earlier
  // term when its timestamp is strictly before the current term's start.
  return !(Number.isFinite(previous.at) && previous.at > 0 && previous.at < Number(start) * 1000);
}

export function rewardWorkflowGroup(action) {
  const key = String(action.key || '');
  // Old tier attempts used a pass-wide group. The key still identifies
  // the exact season, tier and free/premium track.
  if (militaryTier.test(key)) return key;
  if (typeof action.workflowGroup === 'string' && action.workflowGroup) return action.workflowGroup;
  const sign = /^sign:(\d+):/.exec(key);
  if (sign) return `sign:${sign[1]}`;
  if (treeStep(key)) return 'welfare:tree';
  if (/^mail-read(?:-v[23])?:/.test(key)) return 'mail-read';
  const drum = /^welfare:drum:([^:]+):/.exec(key);
  if (drum) return `welfare:drum:${drum[1]}`;
  if (key.startsWith('ranked:')) return 'ranked:daily';
  if (key.startsWith('free-beans:')) return 'free-beans';
  const bundle = /^activity:(jd|new-jd|ddz-tll):/.exec(key);
  if (bundle) return `activity:${bundle[1]}`;
  return key;
}

export function awaitClaim(action, { signal, valid, timeout = 8000, poll = 100 }) {
  return new Promise(resolve => {
    let ended = false, sendStarted = false, interval, deadline, refreshTimer, deferredReply;
    const caller = {}, manager = action.manager, bindings = [];
    const events = ['GET_LOGIN_REWARD', 'GET_LOGIN_REWARD_NEW', 'LOGIN_SIGN_DATA_UPDATE', 'GET_GIFT_SUCCESS', 'READ_MAIL_SUCCESS', 'MAIL_LIST_UPDATE', 'REWARD_REP', 'TASK_HAS_AWARD', 'NEWTTRANKDATA_CHANGE'];
    const finish = result => {
      if (ended) return;
      ended = true; clearInterval(interval); clearTimeout(deadline); clearTimeout(refreshTimer);
      if (action.releaseClaim) safely(action.releaseClaim);
      signal?.removeEventListener('abort', abort);
      for (const event of events) safely(() => manager?.off?.(event, caller, check));
      for (const [target, event, handler] of bindings) safely(() => target.off(event, caller, handler));
      resolve(result);
    };
    const notSent = () => finish({ status: 'not-sent' });
    const abort = () => action.skipUnsent && !sendStarted ? notSent() :
      finish({ status: 'interrupted', text: '已停止等待；已发出的请求需在游戏内核对' });
    const check = () => {
      if (signal?.aborted || !valid()) return abort();
      if (safely(action.done) === true) finish({ status: 'confirmed', text: action.stateConfirmedText || '游戏状态已确认领取' });
    };
    if (signal?.aborted || !valid()) return abort();
    if (typeof manager?.on === 'function' && typeof manager?.off === 'function') for (const event of events) safely(() => manager.on(event, caller, check));
    for (const [rules, status, text] of [
      [action.confirmations, 'confirmed', '游戏回复已确认领取'],
      [action.rejections, 'rejected', '游戏回复领取失败，未记为成功'],
    ]) for (const rule of rules || []) {
      const target = rule.manager || manager;
      if (typeof target?.on !== 'function' || typeof target?.off !== 'function' || typeof rule.accept !== 'function') continue;
      const handler = (...args) => {
        if (signal?.aborted || !valid()) return abort();
        if (safely(() => rule.accept(...args)) === true) {
          const detail = safely(() => typeof rule.text === 'function' ? rule.text(...args) : rule.text);
          const result = { status, text: typeof detail === 'string' && detail ? detail.slice(0, 160) : text };
          if (status === 'confirmed' && action.category === 'codes') {
            result.shareGuard = safely(() => action.shareGuard(...args));
            if (!result.shareGuard) result.text = '游戏已确认领取，未确认为通用兑换码，不共享';
          }
          if (action.waitForStateAfterReply) {
            // A success or a limit rejection can arrive before the bag update.
            // Keep waiting for the actionable game state within this deadline.
            if (deferredReply?.status !== 'confirmed') deferredReply = result;
            check();
          } else finish(result);
        }
      };
      bindings.push([target, rule.event, handler]);
      safely(() => target.on(rule.event, caller, handler));
    }
    signal?.addEventListener('abort', abort, { once: true });
    interval = setInterval(check, poll);
    deadline = setTimeout(() => {
      check();
      if (!ended) finish(deferredReply || { status: 'unconfirmed', text: action.unconfirmedText || unconfirmedClaimText });
    }, timeout);
    const requestFailed = () => finish({ status: 'unconfirmed', text: action.unconfirmedText || '请求异常，结果未确认；不会自动重发' });
    try {
      if (!valid() || signal?.aborted) return abort();
      sendStarted = true;
      const result = action.send();
      if (result === false) return action.skipUnsent ? notSent() : finish({ status: 'rejected', text: '游戏拒绝请求，未记为成功' });
      if (result && typeof result.then === 'function') Promise.resolve(result).catch(requestFailed);
      check();
      if (!ended && action.refreshClaimState) refreshTimer = setTimeout(() => {
        check();
        if (!ended) { safely(action.refreshClaimState); check(); }
      }, Math.min(1000, timeout / 2));
    } catch {
      requestFailed();
    }
  });
}

export function createRewardsController({ adapter, settings, scope, sources, grants, timeout = 8000, poll = 100, now = () => Date.now() }) {
  const listeners = new Set();
  const pendingActions = new Map();
  // Shared by plugin activations in the same game page, not by accounts/days.
  const serverSession = sources ? (sources.serverSession ||= { checked: false, text: '', url: '', promise: null }) : null;
  const appliedServer = new Set();
  let verifiedCodes = new Set();
  let running = null, aborter = null, sourceAborter = null, nextAutoAt = 0, nextClipboardAt = 0, seenAccount = '', logs = [];
  let state = { running: false, sourceLoading: false, sourceStatus: '', sourceError: '', status: '自动领取默认关闭', confirmed: 0, pending: 0, capabilities: [], lastRun: null };
  const account = () => safely(adapter.account) || '';
  const day = () => safely(adapter.day) || '';
  const key = owner => `account:${encodeURIComponent(owner)}:`;
  const choicePlans = () => safely(() => planChoiceRewards(adapter, { rows, nativeMethod, taskSkipReason })) || [];
  function config() {
    const owner = account();
    const saved = owner ? settings.get(key(owner) + 'options', {}) : {};
    return { ...defaults, codeText: '', codeServerUrl: sources?.defaultUrl || DEFAULT_CODE_SERVER, ...saved,
      ...(saved.schemaVersion !== 2 ? { sign: true, mail: true, tasks: true, welfare: true, activities: true, serverCodes: true } : {}),
      ...(saved.codeServerUrl === 'http://127.0.0.1:17321' && sources?.defaultUrl === DEFAULT_CODE_SERVER ? { codeServerUrl: DEFAULT_CODE_SERVER } : {}),
      schemaVersion: 2, ...(!owner ? { automatic: false } : {}) };
  }
  state.status = config().automatic ? '自动领取已开启，等待检查' : state.status;
  const excludedAttempt = (id, entry) => treeStep(id) || /^lamp:/.test(id) ||
    (/^(?:task:|quest:|activity:jd:tier:)/.test(id) && safely(() => adapter.describeAttempt?.(id)?.excluded) === true) ||
    (/^(?:task|quest):/.test(id) && isReturnTask({ baseVo: { name: entry?.label } }));
  const snapshot = () => {
    const owner = account(), date = day(), issues = [], codeHistory = [];
    if (owner) {
      const ledger = settings.get(key(owner) + 'attempts', {});
      const daily = ledger?.day === date ? ledger.items || {} : {};
      const permanent = settings.get(key(owner) + 'permanent-attempts', {});
      for (const records of [daily, permanent]) for (const [id, entry] of Object.entries(records || {})) {
        if (!uncertainStatuses.has(entry?.status) && entry?.status !== 'rejected') continue;
        if (state.running && entry.status === 'pending' && pendingActions.get(id)?.owner === owner && pendingActions.get(id)?.date === date) continue;
        if (excludedAttempt(id, entry)) continue;
        const detail = safely(() => adapter.describeAttempt?.(id));
        const history = id.startsWith('code:') && entry.status === 'rejected';
        (history ? codeHistory : issues).push({ key: id, status: entry.status, at: entry.at,
          label: codeAttemptLabel(id) || detail?.label || entry.label || id,
          text: savedAttemptText(entry) || (entry.status === 'rejected' ? '历史兑换未成功；当时未保存具体结果码，不再自动尝试' : '历史请求结果未确认；不会自动重发'),
          reason: detail?.reason || '' });
      }
    }
    const ledger = owner ? settings.get(key(owner) + 'attempts', {}) : {};
    const choices = owner && date ? choicePlans().map(({ action, ...item }) => {
      const attempt = ledger.day === date ? ledger.items?.[item.key] : null;
      if (!attempt) return item;
      return { ...item, reason: attempt.status === 'confirmed' ? '已确认领取，等待列表刷新' : savedAttemptText(attempt) || '已有领取记录，请在游戏内核对' };
    }) : [];
    return { ...state, choices, date, account: owner, accountReady: !!owner, dateReady: !!date, config: config(), logs: logs.slice(), issues, codeHistory };
  };
  const emit = () => { for (const fn of listeners) fn(snapshot()); };
  function log(category, text, status = 'info') {
    logs = [{ at: now(), category, text, status }, ...logs].slice(0, 12); emit();
  }
  function options(change) {
    const owner = account();
    if (!owner) { state.status = '等待登录账号就绪'; emit(); return false; }
    const next = config();
    for (const name of Object.keys(defaults)) if (typeof change[name] === 'boolean') next[name] = change[name];
    if (typeof change.codeText === 'string') { next.codeText = change.codeText; next.codeInputVersion = 1; }
    if (typeof change.codeServerUrl === 'string') {
      try { next.codeServerUrl = codeServerUrl(change.codeServerUrl); }
      catch (error) { state.sourceStatus = error.message; emit(); return false; }
    }
    if (change.codeServerUrl !== undefined) verifiedCodes.clear();
    try { settings.set(key(owner) + 'options', next); }
    catch { state.status = '设置保存失败，仍按原设置执行'; emit(); return false; }
    if (change.clipboardCodes === false || change.serverCodes === false || change.codes === false || change.shareCodes === false || change.codeServerUrl !== undefined) sourceAborter?.abort();
    if (change.clipboardCodes === true) { grants?.retry('clipboard'); sources?.resumeClipboard?.(); nextClipboardAt = 0; }
    if (change.shareCodes === true) grants?.retry('upload');
    if (change.automatic === true || change.autoFlip === true) grants?.retry('spend');
    if (Object.keys(change).some(name => name !== 'codeText')) nextAutoAt = 0;
    if (typeof change.automatic === 'boolean') state.status = change.automatic ? '自动领取已开启，等待检查' : '自动领取已关闭';
    emit(); return true;
  }
  function stop() {
    options({ automatic: false }); aborter?.abort(); sourceAborter?.abort(); state.status = '已停止，自动领取关闭'; emit();
  }
  async function importCodes(kind, { duringRun = false, signal } = {}) {
    if (!['server', 'clipboard'].includes(kind) || !sources || state.sourceLoading || (running && !duringRun) || scope.signal.aborted) return false;
    const owner = account(), before = config();
    if (!owner || !before.codes || (kind === 'clipboard' && (!before.clipboardCodes || sources.canReadClipboard?.() === false)) || (kind === 'server' && (!before.serverCodes || appliedServer.has(owner)))) return false;
    if (kind === 'clipboard' && grants?.blocked('clipboard')) return false;
    if (seenAccount !== owner) { seenAccount = owner; logs = []; }
    const control = new AbortController(); sourceAborter = control;
    const cancel = () => control.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    const valid = () => {
      if (control.signal.aborted || scope.signal.aborted || account() !== owner) return false;
      // Another window can disable this source without aborting our local request.
      const current = config();
      return current.codes && (kind === 'server'
        ? current.serverCodes && current.codeServerUrl === before.codeServerUrl
        : current.clipboardCodes);
    };
    state.sourceLoading = true; state.sourceStatus = kind === 'server' ? '正在读取服务器兑换码' : '正在读取剪贴板'; emit();
    let timer, abortListener;
    try {
      if (!valid()) return false;
      if (kind === 'clipboard' && grants && !grants.has('clipboard')) {
        const allowed = await grants.request('clipboard', '在游戏窗口获得焦点时定期读取剪贴板文字，识别并兑换新口令。');
        if (!valid() || sources.canReadClipboard?.() === false) return false;
        if (!allowed || !grants.has('clipboard')) {
          state.sourceStatus = '未获得剪贴板权限，已跳过读取';
          return false;
        }
      }
      const cancelled = new Promise((_, reject) => {
        abortListener = () => reject(new Error('读取已取消'));
        control.signal.addEventListener('abort', abortListener, { once: true });
      });
      timer = setTimeout(cancel, 10000);
      if (kind === 'server' && !serverSession.checked) {
        // Mark BEFORE fetching. Errors, toggles, reloads and account changes
        // cannot turn one page startup check into repeated server polling.
        serverSession.checked = true; serverSession.url = before.codeServerUrl;
        serverSession.promise = Promise.resolve().then(() => sources.readServer(before.codeServerUrl)).then(text => {
          serverSession.text = text; return text;
        });
      }
      if (kind === 'server' && serverSession.url !== before.codeServerUrl) {
        state.sourceStatus = '本次游戏已检查服务器，新地址将在下次打开游戏时使用'; return false;
      }
      const work = kind === 'server' ? serverSession.promise : sources.readClipboard();
      const incoming = await Promise.race([work, cancelled]);
      if (!valid() || kind === 'clipboard' && grants?.has('clipboard') === false) { state.sourceStatus = ''; return false; }
      let fingerprint;
      if (kind === 'clipboard') {
        if (typeof incoming !== 'string' || incoming.length > 16000) throw new Error('剪贴板文本过长或不是文本，已跳过');
        fingerprint = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(incoming)))].map(value => value.toString(16).padStart(2, '0')).join('');
        if (!valid() || grants?.has('clipboard') === false) return false;
        if (settings.get(key(owner) + 'last-clipboard', '') === fingerprint && settings.get(key(owner) + 'clipboard-parser-version', 0) === CLIPBOARD_PARSER_VERSION) {
          state.sourceStatus = '剪贴板未变化，已跳过'; return false;
        }
      }
      const attempts = settings.get(key(owner) + 'permanent-attempts', {});
      const fresh = text => parseCodes(text).codes.filter(code => !attempts[`code:${encodeURIComponent(code)}`]).join('\n');
      // Validate complete input before filtering; never redeem a truncated key.
      const clipboard = kind === 'clipboard' ? parseClipboardCodes(incoming, new Set(parseCodes(serverSession?.text || '').codes)) : null;
      if (clipboard && !clipboard.text) {
        settings.set(key(owner) + 'last-clipboard', fingerprint);
        settings.set(key(owner) + 'clipboard-parser-version', CLIPBOARD_PARSER_VERSION);
        state.sourceStatus = clipboard.reason; return false;
      }
      const validated = mergeCodeText('', clipboard ? clipboard.text : incoming);
      const merged = mergeCodeText(config().codeInputVersion === 1 ? fresh(config().codeText) : '', fresh(validated.text));
      if (kind === 'server') verifiedCodes = new Set(parseCodes(incoming).codes.filter(shareableCode));
      if (!options({ codeText: merged.text })) return false;
      if (kind === 'clipboard') {
        settings.set(key(owner) + 'last-clipboard', fingerprint);
        settings.set(key(owner) + 'clipboard-parser-version', CLIPBOARD_PARSER_VERSION);
      }
      else appliedServer.add(owner);
      state.sourceStatus = `${kind === 'server' ? '服务器' : '剪贴板'}读取 ${merged.count} 个，新增 ${merged.added} 个${merged.invalid ? `；跳过 ${merged.invalid} 个格式无效项` : ''}${clipboard?.skipped ? `；跳过 ${clipboard.skipped} 行无法识别内容` : ''}`;
      log('codes', state.sourceStatus); return merged.added > 0;
    } catch (error) {
      if (account() === owner && !scope.signal.aborted) { state.sourceStatus = control.signal.aborted ? '读取已取消或超时' : error.message; state.sourceError = state.sourceStatus; log('codes', state.sourceStatus, 'error'); }
      if (kind === 'server' && !control.signal.aborted) appliedServer.add(owner);
      return false;
    } finally {
      clearTimeout(timer); signal?.removeEventListener('abort', cancel);
      control.signal.removeEventListener('abort', abortListener);
      if (sourceAborter === control) { sourceAborter = null; state.sourceLoading = false; emit(); }
    }
  }
  function inspect(selected = config(), context) {
    let plan;
    try { plan = adapter.ready?.() === false ? { actions: [], notes: [] } : planRewards(adapter, selected, context); }
    catch { plan = { actions: [], notes: [{ category: 'system', text: '读取游戏数据失败，请稍后重试', incomplete: true }] }; }
    state.pending = plan.actions.length;
    state.capabilities = plan.notes;
    return plan;
  }
  async function refreshChoices() {
    const owner = account();
    if (adapter.ready?.() === false) return;
    try { await adapter.loadConfig?.('sys_gs_dbs_fs_goodsbaseinfo'); }
    catch { if (!scope.signal.aborted && account() === owner) { state.status = '物品资料加载失败，可稍后刷新待选奖励'; emit(); } return; }
    if (!scope.signal.aborted && account() === owner) emit();
  }
  function claimChoice({ account: expectedOwner, day: expectedDay, key: choiceKey, fingerprint, optionId }) {
    const owner = account(), date = day();
    if (running || state.sourceLoading || scope.signal.aborted || !owner || !date || owner !== expectedOwner || date !== expectedDay) return Promise.resolve(false);
    const choice = choicePlans().find(c => c.key === choiceKey && c.fingerprint === fingerprint);
    const action = choice?.action(optionId);
    if (!action) { state.status = '任务或奖励已变化，请重新选择'; emit(); return Promise.resolve(false); }
    const storageKey = key(owner) + 'attempts', saved = settings.get(storageKey, {});
    const ledger = saved.day === date ? { day: date, items: { ...saved.items } } : { day: date, items: {} };
    if (ledger.items[action.key] || Object.keys(ledger.items).length >= 1000) { state.status = '已有领取记录或记录已满，请在游戏内核对'; emit(); return Promise.resolve(false); }
    const entry = { status: 'pending', at: now(), label: action.label, workflowGroup: rewardWorkflowGroup(action), optionId, fingerprint };
    try { ledger.items[action.key] = entry; settings.set(storageKey, ledger); }
    catch { state.status = '无法保存领取记录，本次未发送'; emit(); return Promise.resolve(false); }
    if (seenAccount !== owner) seenAccount = owner;
    aborter = new AbortController();
    const signal = aborter.signal;
    const valid = () => !scope.signal.aborted && !signal.aborted && account() === owner && day() === date;
    state.running = true; state.status = `正在领取：${action.label}`;
    pendingActions.set(action.key, { action, owner, date });
    const currentChoiceLedger = () => {
      const latest = valid() && settings.get(storageKey, {});
      if (latest?.day === date && JSON.stringify(latest.items?.[action.key]) === JSON.stringify(entry)) return latest;
      pendingActions.delete(action.key);
      if (valid()) state.status = '领取记录已变化，请在游戏内核对';
      return null;
    };
    // Queue into a microtask so running locks both manual clicks and automation
    // before native code can synchronously emit a reply.
    running = Promise.resolve().then(async () => {
      if (!currentChoiceLedger()) return false;
      const result = await awaitClaim(action, { signal, valid, timeout, poll });
      const latest = currentChoiceLedger();
      if (!latest) return false;
      settings.set(storageKey, { ...latest, items: { ...latest.items, [action.key]: { ...entry, ...result, at: now() } } });
      if (!uncertainStatuses.has(result.status)) pendingActions.delete(action.key);
      if (valid()) { state.status = `${action.label}：${result.text}`; log('tasks', state.status, result.status); }
      return result.status === 'confirmed';
    }).catch(() => { if (valid()) state.status = '领取结果未确认，请在游戏内核对；不会重复发送'; return false; })
      .finally(() => { running = null; aborter = null; state.running = false; if (!scope.signal.aborted) emit(); });
    emit(); return running;
  }
  // A one-shot scan shares the daily ledger and never enables the timer.
  // Let an in-flight scan finish first, including a codes-only scan.
  async function claimBeans(owner, needed) {
    const date = day();
    if (!date || account() !== owner || config().excludeBeans) return;
    if (running) {
      const count = safely(() => adapter.manager('ActivityGameDataManager').DdzFreeBeanCount);
      await running;
      // The counter may update before the wallet. Don't consume the next
      // allowance if the overlapping cycle just obtained one.
      if (safely(() => adapter.manager('ActivityGameDataManager').DdzFreeBeanCount) > count) return;
    }
    if (!needed() || account() !== owner || date !== day() || config().excludeBeans) return;
    await run('beans', needed);
  }
  function run(source = 'automatic', needed) {
    const beansOnly = source === 'beans';
    if (running) return running;
    if (state.sourceLoading && !beansOnly) return Promise.resolve(snapshot());
    const owner = account(), date = day();
    if (!owner || !date || scope.signal.aborted) {
      state.status = !owner ? '等待登录账号就绪' : !date ? '等待游戏服务器日期就绪' : '插件已停用'; emit(); return Promise.resolve(snapshot());
    }
    const initial = config();
    if (!beansOnly && !initial.automatic && !initial.codes) return Promise.resolve(snapshot());
    // A first run can start before the account monitor's first tick.
    // Adopt its owner now so that tick cannot abort this same-account run.
    if (seenAccount !== owner) { seenAccount = owner; logs = []; }
    aborter = new AbortController();
    const signal = aborter.signal;
    const valid = () => !scope.signal.aborted && !signal.aborted && account() === owner && day() === date;
    const ordinaryRewards = () => beansOnly || source !== 'clipboard' && config().automatic;
    const enabled = category => config()[category] && (category === 'codes' || ordinaryRewards());
    const planContext = {
      beansOnly,
      welfareValid: () => valid() && enabled('welfare'),
      treeAuthorized: () => !grants || grants.has('spend'),
    };
    const storageKey = key(owner) + 'attempts';
    const previous = settings.get(storageKey, {});
    const ledger = previous?.day === date && previous?.items && typeof previous.items === 'object' ? { day: date, items: { ...previous.items } } : { day: date, items: {} };
    const permanentKey = key(owner) + 'permanent-attempts';
    const saved = settings.get(permanentKey, {});
    const permanent = saved && typeof saved === 'object' && !Array.isArray(saved) ? { ...saved } : {};
    const record = action => action.permanent ? permanent : ledger.items;
    // Preparation and native replies can yield to a second window. Never replace
    // its newer pending intents with our earlier snapshot, even on the same day.
    let dailyRevision = JSON.stringify(previous), permanentRevision = JSON.stringify(saved);
    function persist(storage, value, revision) {
      if (!valid() || JSON.stringify(settings.get(storage, {})) !== revision) throw new Error('领取记录已变化');
      settings.set(storage, value);
      return JSON.stringify(value);
    }
    function write(records) {
      if (!records || records === ledger.items) dailyRevision = persist(storageKey, ledger, dailyRevision);
      if (!records || records === permanent) permanentRevision = persist(permanentKey, permanent, permanentRevision);
    }
    let completeRun, failRun;
    const runResult = new Promise((resolve, reject) => { completeRun = resolve; failRun = reject; });
    running = runResult;
    state = { ...state, running: true, sourceError: '', status: '正在检查可领取奖励', confirmed: 0, lastRun: now() }; emit();
    (async () => {
      const noted = new Set(), skipped = new Set(), treeSentThisRun = new Set();
      let count = 0, unresolved = 0, rejected = 0, lastFailure = '', incomplete = false;
      let dailyFreeGiftCount, giftCheckedAt, treeReady = !adapter.prepare, treeWaiting = false;
      const newPermanentUnresolved = new Set();
      const militaryLists = new Map(), waitingForMilitary = new Set();
      const previousRecoveries = new Set(Object.entries(ledger.items)
        .filter(([id, entry]) => id.startsWith('mail-legacy:') && entry?.status === 'superseded')
        .map(([id]) => `mail:${id.slice('mail-legacy:'.length, id.lastIndexOf(':'))}`));
      // Give a request from this run time to settle before considering recovery.
      const recoverableMails = Object.entries(ledger.items).filter(([id, entry]) => id.startsWith('mail:') &&
        uncertainStatuses.has(entry?.status) && (!entry.flowVersion || entry.flowVersion === 2 ||
          (entry.flowVersion === 3 && !previousRecoveries.has(id))));
      // A late authoritative state update can settle an earlier request in
      // this activation. Never resend it merely to discover its result.
      function reconcile() {
        let reconciled = false;
        const giftEntry = ledger.items[DAILY_FREE_GIFT_KEY];
        const currentGiftCount = dailyFreeGiftCount?.current() ? dailyFreeGiftCount.count : null;
        const giftConfirmed = giftEntry?.status !== 'confirmed' && currentGiftCount === 1;
        if (giftConfirmed) {
          ledger.items[DAILY_FREE_GIFT_KEY] = { ...giftEntry, status: 'confirmed', at: now(), label: DAILY_FREE_GIFT_LABEL, text: '游戏限购记录显示今日已领' };
          reconciled = true;
        }
        if (currentGiftCount === 0 && uncertainStatuses.has(giftEntry?.status)) {
          if (!Number.isFinite(giftEntry.at)) {
            ledger.items[DAILY_FREE_GIFT_KEY] = { ...giftEntry, at: now() };
            reconciled = true;
          } else if (giftSettled(giftEntry, giftCheckedAt)) {
            const text = giftAttempts(giftEntry) >= 2 ? '游戏限购记录显示今日未领，自动补领次数已用完。' :
              '游戏限购记录显示今日未领，礼包可领时会补领一次。';
            ledger.items[DAILY_FREE_GIFT_KEY] = { ...giftEntry, status: 'rejected', text };
            reconciled = true;
          }
        }
        for (const [actionKey, entry] of Object.entries(ledger.items)) {
          if (treeStep(actionKey) || !uncertainStatuses.has(entry?.status)) continue;
          if (safely(() => confirmedQuestAttempt(planContext.questInfo, actionKey) ||
              adapter.confirmedAttempt?.(actionKey, entry, militaryLists.get('jd'))) === true) {
            ledger.items[actionKey] = { ...entry, status: 'confirmed', at: now() }; reconciled = true;
          }
        }
        for (const [actionKey, pending] of pendingActions) {
          if (pending.owner !== owner || pending.date !== date) { pendingActions.delete(actionKey); continue; }
          const records = record(pending.action), savedRecord = records[actionKey];
          if (!uncertainStatuses.has(savedRecord?.status)) { pendingActions.delete(actionKey); continue; }
          if (safely(pending.action.done) === true) {
            records[actionKey] = { ...savedRecord, status: 'confirmed', at: now() };
            pendingActions.delete(actionKey); reconciled = true;
          }
        }
        if (reconciled) write();
        if (giftConfirmed && giftEntry) {
          state.confirmed++;
          log('welfare', `${DAILY_FREE_GIFT_LABEL}：游戏限购记录显示今日已领`, 'confirmed');
        }
      }
      const selection = () => {
        const selected = config();
        if (beansOnly) Object.assign(selected, { codes: false, autoFlip: false });
        if (!ordinaryRewards()) Object.assign(selected, { sign: false, mail: false, tasks: false, welfare: false, activities: false, autoFlip: false });
        // Pre-fix clipboard queues lack provenance and may contain private prose.
        // Preserve their stored value until import, but never send that old queue.
        if (selected.codeInputVersion !== 1) selected.codeText = '';
        selected.recoverableMailAttempts = Object.fromEntries(recoverableMails.filter(([id, entry]) => ledger.items[id] === entry));
        selected.dailyFreeGiftAttempt = ledger.items[DAILY_FREE_GIFT_KEY];
        selected.dailyFreeGiftCount = dailyFreeGiftCount;
        // Previously sent keys (including failed/uncertain ones) never re-enter
        // the queue or block unrelated new codes in a later automatic cycle.
        const parsed = parseCodes(selected.codeText);
        if (!parsed.tooLong && !parsed.overflow) selected.codeText = parsed.codes.filter(code => !permanent[`code:${encodeURIComponent(code)}`]).join('\n');
        return selected;
      };
      if (source !== 'clipboard' && valid() && selection().codes && selection().clipboardCodes && sources && sources.canReadClipboard?.() !== false) await importCodes('clipboard', { duringRun: true, signal });
      if (valid() && selection().codes && selection().serverCodes && sources) await importCodes('server', { duringRun: true, signal });
      try {
        // Native relief already has all the eligibility data it needs.
        // Don't delay that claim on unrelated configuration or list replies.
        const relief = beansOnly && initial.activities && safely(() => freeBeanClaim(adapter.manager('ActivityGameDataManager')));
        if (valid() && !(relief && !ledger.items[relief.key] && safely(relief.eligible))) {
          giftCheckedAt = now();
          const prepared = await adapter.prepare?.(selection(), { signal, valid: beansOnly ? () => valid() && needed() : valid });
          planContext.questInfo = prepared?.questInfo;
          dailyFreeGiftCount = prepared?.dailyFreeGiftCount;
          treeReady = prepared?.treeReady !== false;
          incomplete = !!prepared?.incomplete;
        }
      }
      catch { incomplete = true; }
      if (incomplete && valid()) log('system', '部分奖励配置加载失败，仍检查已就绪的领取项目');
      if (valid()) reconcile();
      const firstPlan = inspect(selection(), planContext);
      const codeTotal = firstPlan.actions.filter(item => item.category === 'codes').length;
      const bindingNotice = firstPlan.notes.find(note => note.bindingNotice);
      if (valid() && bindingNotice && !bindingNotice.incomplete) {
        const saved = config();
        const codeText = withoutBindingCodes(adapter, saved.codeText);
        if (saved.codeInputVersion === 1 && codeText !== saved.codeText) options({ codeText });
      }
      let codeAttempted = 0;
      let freeBeanSent = false;
      while (valid() && count < 200 && (!beansOnly || needed())) {
        const selected = selection();
        const plan = inspect(selected, planContext);
        const syncKind = enabled('activities') && Object.keys(militaryNames).find(kind => !militaryLists.has(kind) &&
          (plan.actions.some(item => militaryKind(item.key) === kind) || Object.entries(ledger.items).some(([key, entry]) =>
            !beansOnly && militaryKind(key) === kind && uncertainStatuses.has(entry?.status) && !excludedAttempt(key, entry))));
        if (syncKind) {
          const lists = await syncMilitaryLists(adapter, syncKind, { signal, valid: () => valid() && enabled('activities'), timeout: Math.min(timeout, 2500) });
          if (!valid()) break;
          militaryLists.set(syncKind, lists);
          reconcile();
          continue; // Re-plan with the refreshed lists before selecting a tier.
        }
        for (const note of plan.notes) {
          if (note.incomplete) incomplete = true;
          const id = note.category + note.text;
          if (!noted.has(id)) { noted.add(id); log(note.category, note.text); }
        }
        const blockedGroups = new Set();
        const blockedMilitaryBatches = new Set();
        for (const records of [ledger.items, permanent]) for (const [actionKey, entry] of Object.entries(records)) {
          if (excludedAttempt(actionKey, entry) || !uncertainStatuses.has(entry?.status)) continue;
          blockedGroups.add(rewardWorkflowGroup({ key: actionKey, workflowGroup: entry.workflowGroup }));
          const tier = militaryTier.exec(actionKey);
          if (tier) blockedMilitaryBatches.add(`activity:${tier[1]}`);
        }
        unresolved = Object.entries(ledger.items).filter(([id, entry]) => !excludedAttempt(id, entry) && uncertainStatuses.has(entry?.status)).length + newPermanentUnresolved.size;
        const canClaim = item => {
          if (beansOnly && freeBeanSent && item.key.startsWith('free-beans:')) return false;
          if (treeStep(item.key)) {
            // Plan each step from the current tree and bag, including after a reload.
            return treeReady && !treeSentThisRun.has('welfare:tree:claim') && !treeSentThisRun.has(item.key) && !skipped.has(item.key);
          }
          if (blockedByNewCardAttempt(item.key, ledger.items)) return false;
          const group = rewardWorkflowGroup(item);
          const tier = militaryTier.exec(item.key);
          const recovery = item.mailRecovery;
          const canRecover = recovery && ledger.items[item.key] === recovery.previous &&
            (!recovery.readKey || ledger.items[recovery.readKey]?.status === 'confirmed');
          // Only a new server count of zero, requested after the preceding
          // attempt had time to settle, may reopen this once-a-day free gift.
          const canRetryGift = item.key === DAILY_FREE_GIFT_KEY && dailyFreeGiftCount?.count === 0 &&
            canRetryDailyFreeGift(ledger.items[item.key], giftCheckedAt);
          const kind = militaryKind(item.key), lists = militaryLists.get(kind);
          if (lists && !record(item)[item.key]) {
            const premium = tier ? item.key.endsWith(':1') : item.manager?.[kind === 'jd' ? 'hadBuyJD' : 'hadBuyNewJD'];
            if (item.manager !== lists.manager || !lists.free || (premium && !lists.premium)) { waitingForMilitary.add(kind); return false; }
          }
          return (!record(item)[item.key] || canRecover || canRetryGift) && !skipped.has(item.key) &&
            (!blockedGroups.has(group) || canRecover || canRetryGift) && !blockedMilitaryBatches.has(group) &&
            !(tier && blockedGroups.has(`activity:${tier[1]}`));
        };
        // A prerequisite can be further down in the native list. Revisit
        // blocked rows after a real action changes the state, without
        // spending the 200-send budget or permanently skipping that key.
        const ready = item => canClaim(item) && safely(item.eligible);
        const gift = plan.actions.find(item => item.key === DAILY_FREE_GIFT_KEY);
        const low = beansOnly && plan.actions.find(item => item.key.startsWith('free-beans:') && ready(item));
        const action = low || (gift && ready(gift) ? gift :
          plan.actions.find(item => item.category !== 'codes' && !treeStep(item.key) && ready(item)) ||
          plan.actions.find(ready));
        if (!action) break;
        if (!valid()) break;
        if (!enabled(action.category)) { skipped.add(action.key); continue; }
        const records = record(action);
        const prior = records[action.key];
        const isDailyGift = action.key === DAILY_FREE_GIFT_KEY, isTree = treeStep(action.key);
        const attemptData = isDailyGift ? { attempts: giftAttempts(prior) + 1 } : {};
        if (safely(action.done) === true) { skipped.add(action.key); continue; }
        if (isTree && grants && !grants.has('spend')) {
          const allowed = await grants.request('spend', action.label + '。' + spendReason);
          if (!valid()) break;
          if (!allowed || !grants.has('spend')) {
            skipped.add(action.key);
            log(action.category, action.label + '：未获得消费与道具权限，已跳过');
          }
          // Re-plan from current game state and settings after any prompt.
          continue;
        }
        if (!isTree && Object.keys(records).length >= (action.permanent ? 5000 : 1000)) { state.status = '领取记录已达上限，请手动领取剩余奖励'; break; }
        let priorKey;
        if (action.mailRecovery) {
          const { previous, readKey } = action.mailRecovery;
          priorKey = `mail-legacy:${action.key.slice(5)}:${Number(previous.at) || 0}`;
          records[priorKey] = { ...previous, priorStatus: previous.status, status: 'superseded', reason: readKey ? 'native-read-first-repair' : 'read-unclaimed-item' };
        }
        // Persist intent before sending. Any permitted recovery must first
        // bring independent, current evidence back from the game.
        records[action.key] = { status: 'pending', at: now(), label: action.label, workflowGroup: rewardWorkflowGroup(action), ...attemptData, ...(action.flowVersion ? { flowVersion: action.flowVersion } : {}) };
        try { write(records); }
        catch { state.status = '无法保存领取记录，本轮未继续发送请求'; log('system', state.status, 'error'); break; }
        pendingActions.set(action.key, { action, owner, date });
        count++; state.status = action.category === 'codes'
          ? `正在兑换 ${++codeAttempted}/${codeTotal}：${action.code}`
          : `正在领取：${action.label}`; emit();
        // A settings edit while the intent is being saved/displayed must
        // not turn a skipped operation into a day-long pending claim.
        const current = config();
        const cancelled = beansOnly && !needed() || !enabled(action.category) || (action.category !== 'codes' &&
          (rewardExclusions.some(([key]) => current[key] !== selected[key]) ||
           (action.key.startsWith('free-flip:') && !current.autoFlip) || (isTree && grants?.has('spend') === false)));
        const result = cancelled || !safely(action.eligible) ? { status: 'not-sent' } :
          await awaitClaim(action, { signal, valid: () => valid() && (!isTree || grants?.has('spend') !== false) &&
            (action.category === 'codes' || enabled(action.category)), timeout, poll });
        if (!valid()) break;
        if (result.status === 'not-sent') {
          if (priorKey) delete records[priorKey];
          if (prior) records[action.key] = prior;
          else delete records[action.key];
          pendingActions.delete(action.key);
          skipped.add(action.key);
          write(records);
          continue;
        }
        if (action.key.startsWith('free-beans:')) freeBeanSent = true;
        if (isTree) {
          if (action.key === 'welfare:tree:claim' && result.status === 'confirmed') {
            // The refreshed tree may expose another cut or another pending reward.
            treeSentThisRun.clear();
            for (const key of skipped) if (treeStep(key)) skipped.delete(key);
          } else treeSentThisRun.add(action.key);
          treeWaiting = uncertainStatuses.has(result.status);
        }
        records[action.key] = { status: result.status, at: now(), label: action.label, text: result.text, workflowGroup: rewardWorkflowGroup(action), ...attemptData, ...(action.flowVersion ? { flowVersion: action.flowVersion } : {}) };
        if (!uncertainStatuses.has(result.status)) pendingActions.delete(action.key);
        try { write(records); }
        catch { /* A saved pending intent is reconciled on a later run. */ }
        log(action.category, `${action.label}：${result.text}`, result.status);
        if (result.status === 'confirmed') {
          if (!action.auxiliary) state.confirmed++;
          if (action.category === 'codes' && result.shareGuard && safely(result.shareGuard) === true &&
              (sources?.communityConfirmations ? reportableCode(action.code) : verifiedCodes.has(action.code) && shareableCode(action.code)) &&
              config().codes && config().shareCodes && sources?.shareCode && valid()) {
            const sharing = new AbortController(); sourceAborter = sharing;
            const cancel = () => sharing.abort(); signal.addEventListener('abort', cancel, { once: true });
            const url = config().codeServerUrl;
            const current = () => {
              if (!valid() || sharing.signal.aborted || grants?.has('upload') === false) return false;
              const live = config();
              return live.codes && live.shareCodes && live.codeServerUrl === url && safely(result.shareGuard) === true;
            };
            try {
              if (grants && !grants.has('upload')) {
                const allowed = await grants.request('upload', '共享游戏确认成功的普通兑换码。官方服务会收到账号摘要、共享身份、工具箱版本类型和日常领奖插件版本。');
                if (!allowed) {
                  if (valid()) log('codes', '未获得上传权限，未共享兑换码');
                  continue;
                }
              }
              if (current()) await sources.shareCode(url, action.code, { signal: sharing.signal, account: owner, current });
            }
            catch { log('codes', '共享未完成；本机兑换结果已保存', 'error'); }
            finally { signal.removeEventListener('abort', cancel); if (sourceAborter === sharing) sourceAborter = null; }
          }
        }
        else if (result.status === 'rejected') { rejected++; lastFailure = result.text; }
        else if (uncertainStatuses.has(result.status)) {
          if (action.permanent) newPermanentUnresolved.add(action.key);
          state.status = '正在检查其他独立奖励';
        }
      }
      if (!valid()) state.status = '本轮已停止；账号或日期变化、停用后不再发送请求';
      else if (state.status.startsWith('正在')) {
        const unconfirmed = uncertainStatuses.has(ledger.items[DAILY_FREE_GIFT_KEY]?.status) ? '' : '（未重发）';
        state.status = unresolved ? `本轮已确认 ${state.confirmed} 项，另有 ${unresolved} 项待核对${unconfirmed}。以游戏内领取记录为准。` : `本轮完成，已确认领取 ${state.confirmed} 项`;
      }
      if (valid() && treeWaiting) state.status = state.status.replace(/。?$/, '。发财树本轮未收到确认，下轮会按游戏状态继续。');
      if (valid() && waitingForMilitary.size) state.status += ` 等待游戏同步${[...waitingForMilitary].map(kind => militaryNames[kind]).join('、')}领取记录。`;
      if (valid() && rejected) state.status += `；${rejected} 项失败：${lastFailure}`;
      if (count >= 200) state.status = `本轮已达 200 项上限，已确认 ${state.confirmed} 项`;
      if (valid() && bindingNotice) state.status += '。' + bindingNotice.text;
      if (valid() && incomplete) state.status = state.status.replace(/。?$/, '。部分奖励数据未就绪，下轮再检查。');
      return snapshot();
    })().catch(() => { state.status = '读取或领取发生异常，本轮已停止'; log('system', state.status, 'error'); return snapshot(); }).finally(() => {
      state.running = false; running = null; aborter = null;
      if (source !== 'clipboard' && !beansOnly) nextAutoAt = valid() ? now() + 60000 : 0;
      nextClipboardAt = now() + 1000; emit();
    }).then(completeRun, failRun);
    return runResult;
  }
  const refresh = () => { inspect(); emit(); };
  scope.add(() => { aborter?.abort(); sourceAborter?.abort(); pendingActions.clear(); listeners.clear(); });
  scope.interval(() => {
    const owner = account();
    if (owner !== seenAccount) { seenAccount = owner; aborter?.abort(); sourceAborter?.abort(); verifiedCodes.clear(); logs = []; nextAutoAt = 0; state.confirmed = 0; state.sourceStatus = ''; state.sourceError = ''; state.status = owner ? '已切换账号，使用该账号独立设置' : '等待登录账号就绪'; emit(); }
    const selected = config();
    if (!running && !state.sourceLoading && owner && (selected.automatic || selected.codes) && now() >= nextAutoAt) void run('automatic');
    else if (!running && !state.sourceLoading && owner && selected.codes && selected.clipboardCodes && now() >= nextClipboardAt && sources?.canReadClipboard?.() !== false) {
      nextClipboardAt = now() + 1000;
      void importCodes('clipboard').then(changed => { if (changed && config().codes) void run('clipboard'); });
    }
  }, 2000);
  return { snapshot, automaticEnabled: () => config().automatic, options, run, claimBeans, stop, refresh, refreshChoices, claimChoice, importCodes,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); } };
}

export { names as rewardCategoryNames };
