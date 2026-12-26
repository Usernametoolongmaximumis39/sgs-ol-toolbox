import { ResourceScope } from '../../core/resources.js';
import { read } from '../../shared/safe-read.js';
import { publicUserCode } from '../../shared/public-sync-account.js';
import { SHANHE_REPORT_PREFIX } from '../../shared/shanhe-report.js';
import { matchesReportReplay, readReportReplay, validReport, validReportGameId } from '../../shared/report-replay.js';
import { createReportEvidence, downloadReportReplay } from './report-evidence.js';
import { createReportWarnings, hashCode } from './report-warnings.js';
import { createBlacklist } from './report-blacklist.js';
import { canUpload, permitReport, warningPermission } from './report-permission.js';

const endpoint = 'https://report.3gs.xyz/api/reports';
const received = '举报和本局录像已收齐';
const pending = '举报已登记，结算后将自动补传录像。录像收齐后才有效。';
const changed = '账号或本局资料已变化，请重新打开资料卡。';
const unavailable = '未取得本局完整录像，举报尚未生效。可稍后在录像中重新举报。';
const mismatch = '录像与举报资料不符，未提交录像。';
const waitTimes = [0, 5000, 15000, 30000, 60000];

function wait(scope, ms) {
  if (!ms || scope.closed) return;
  return new Promise(resolve => {
    const finish = scope.add(() => resolve());
    scope.timeout(finish, ms);
  });
}

async function timed(scope, ms, run) {
  if (scope.closed) throw new Error(changed);
  const request = new ResourceScope();
  const release = scope.add(() => request.dispose());
  request.timeout(release, ms);
  try {
    const value = await run(request.signal);
    if (request.closed) throw new Error(changed);
    return value;
  } finally { release(); }
}

// Only send the enumerated application fields. The native login name and video
// lookup URL belong exclusively to the game's own recording service.
function application(value, reasons) {
  const { mode, rawMode, rawGroup, reporter, target, gameId } = value;
  const player = ({ userCode, officerLevel, seat, figure }) => ({ userCode, officerLevel, seat, figure });
  return { mode, rawMode, rawGroup, reporter: player(reporter), target: player(target), gameId, reasons,
    ...(mode === 26 && { rankRelation: value.rankRelation }) };
}

async function post(win, scope, body, upload, path = upload ? '/replay' : '') {
  const headers = upload ? { 'Content-Type': 'application/octet-stream', Authorization: 'Bearer ' + upload.token,
    'X-Game-Id': upload.gameId } : { 'Content-Type': 'application/json' };
  try {
    return await timed(scope, upload ? 45000 : 15000, async signal => {
      const response = await win.fetch(endpoint + path, {
        method: 'POST', headers, body, signal, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
      });
      return { status: response.status, receipt: response.ok ? await response.json() : null };
    });
  } catch { return { status: 0 }; }
}

// The other human in a Shanhe expedition has one immediate receipt. Never create a
// pending replay job or include it in normal table warning queries.
function createShanheReports(ctx, evidence, refresh, blacklist, permitWarnings) {
  let entry;
  const current = item => entry === item && !item.scope.closed && !ctx.scope.signal.aborted
    && ctx.window.location?.hostname === 'web.sanguosha.com' && evidence.shanheTarget()?.key === item.key;
  function clear() { entry?.scope.dispose(); entry = null; }
  ctx.scope.add(clear);

  async function lookup(item, scope) {
    const key = await hashCode(ctx.window.crypto.subtle, item.body.target, SHANHE_REPORT_PREFIX);
    if (scope.closed || !current(item)) return;
    if (!canUpload(ctx) && (!await permitWarnings() || scope.closed || !current(item) || !canUpload(ctx))) return;
    const body = JSON.stringify({ scope: 'shanhe', targets: [key] });
    const { status, receipt } = await post(ctx.window, scope, body, null, '/warnings');
    if (scope.closed || !current(item) || item.red || status !== 200 || receipt?.ok !== true
      || Object.keys(receipt).length !== 2 || !Array.isArray(receipt.levels)
      || receipt.levels.length !== 1 || receipt.levels[0] !== 'red') return;
    item.red = true;
    refresh?.();
    read(() => ctx.game.getDispatcher().ShowTextPrompt('山河图 · 本局扮演者已被多人举报，仅供参考'));
  }
  async function submit(item, visible) {
    const changed = '本局或扮演者已变化，请重新确认。';
    if (!current(item)) throw new Error(changed);
    if (item.status) throw new Error('请勿重复举报。');
    item.status = 'sending';
    try {
      if (!canUpload(ctx)) {
        await permitReport(ctx, '向举报服务提交双方用户码及扮演者战法。开启提醒时还会发送同桌玩家的用户码摘要。');
        if (!current(item) || visible?.() === false || !canUpload(ctx)) throw new Error(changed);
      }
      // The native role snapshot often arrives after the button is mounted.
      const actor = evidence.shanheTarget(true);
      if (actor?.key !== item.key) throw new Error(changed);
      const { status, receipt } = await post(ctx.window, item.scope, JSON.stringify(actor.body));
      if (!current(item)) throw new Error(changed);
      if (status === 429) throw new Error('提交过于频繁，请稍后重试。');
      if (status !== 200 || receipt?.ok !== true || receipt.status !== 'received'
        || !['none', 'red'].includes(receipt.level)) throw new Error('未能确认山河图举报，请稍后重试。');
      item.status = 'received';
      item.red ||= receipt.level === 'red';
      refresh?.();
      return item.red ? '举报已提交 · 该扮演者已被多人举报，仅在山河图标红' : '已提交山河图扮演举报';
    } finally { if (item.status === 'sending') item.status = ''; }
  }
  return function update(warningsEnabled) {
    const actor = ctx.window.location?.hostname === 'web.sanguosha.com' && evidence.shanheTarget();
    if (!actor) { clear(); return null; }
    if (entry?.key !== actor.key) {
      clear();
      const item = entry = { key: actor.key, body: actor.body, scope: new ResourceScope(), status: '', red: false };
      item.report = { key: item.key, shanhe: true, reasons: [], submit: (_, visible) => submit(item, visible),
        get status() { return item.status; }, get red() { return item.red; } };
    }
    if (!warningsEnabled) entry.cancelLookup?.();
    else if (!entry.cancelLookup && !entry.red && ctx.window.crypto?.subtle?.digest) {
      const scope = new ResourceScope();
      const release = entry.cancelLookup = entry.scope.add(() => scope.dispose());
      void lookup(entry, scope).catch(() => {}).finally(release);
    }
    const item = entry;
    item.report.block = blacklist(actor.ui, actor.body.target, () => current(item) && evidence.shanheTarget()?.ui === actor.ui);
    const warning = item.red ? { level: 'red', shanhe: true, reasons: [], block: item.report.block } : null;
    return { ui: actor.ui, name: actor.name, report: item.report, warning };
  };
}

function checkReceipt({ status, receipt }, upload) {
  if (status === 429) throw new Error('提交过于频繁，请稍后在录像中重试。');
  if (status === 413) throw new Error('录像过大，举报未完成。');
  if (status === 401) throw new Error('补传凭证已失效，请在录像中重新举报。');
  if (status === 400 || status === 422 || status === 409) throw new Error('服务端未接受本次举报，请核对本局资料和录像。');
  if (receipt?.ok === true) {
    if (!upload && receipt.status === 'pending' && typeof receipt.token === 'string' && /^[0-9a-f]{64}$/.test(receipt.token)) return receipt.token;
    if (upload && receipt.status === 'received') return received;
  }
  throw new Error(upload ? '未确认录像是否收齐，请稍后在录像中重试。' : '未能确认举报登记，请稍后重试。');
}

export function createPlayerReports(ctx, refresh) {
  const jobs = new Map(), downloads = new Map(), complete = new Map();
  const permitWarnings = warningPermission(ctx);
  const warnings = createReportWarnings(ctx, refresh, permitWarnings);
  const evidence = createReportEvidence(ctx, settle, refresh, warnings);
  const blacklist = createBlacklist(ctx, refresh);
  const updateShanhe = createShanheReports(ctx, evidence, refresh, blacklist, permitWarnings);
  const account = () => publicUserCode(String(read(() => ctx.native.account().id)));
  const current = job => !ctx.scope.signal.aborted && !job.scope.closed && jobs.get(job.key) === job
    && account() === job.report.reporter.userCode;
  function ensure(job) {
    if (!current(job)) throw new Error(changed);
    if (!canUpload(ctx)) throw new Error('数据上传权限已收回，未能确认举报。');
  }
  function release(job) {
    if (jobs.get(job.key) === job) jobs.delete(job.key);
    job.scope.dispose();
  }
  function notify(job, text) {
    if (current(job)) read(() => ctx.game.getDispatcher().ShowTextPrompt(text));
  }
  ctx.scope.add(() => {
    for (const job of jobs.values()) release(job);
    downloads.clear(); complete.clear();
  });

  // Multiple reports in a single game share the official download, but never
  // the upload token. Don't retain credentials or recordings in plugin storage.
  async function download(job, gameId) {
    const key = job.report.reporter.userCode + ':' + gameId;
    if (!downloads.has(key)) {
      const fetchReplay = async () => {
        for (const delay of waitTimes) {
          await wait(job.scope, delay);
          ensure(job);
          const bytes = await timed(job.scope, 25000, signal =>
            downloadReportReplay(ctx, gameId, signal, () => current(job) && !signal.aborted)).catch(() => null);
          ensure(job);
          if (bytes?.length) return { bytes, parsed: await readReportReplay(bytes, job.scope.signal) };
        }
        throw new Error(unavailable);
      };
      const task = fetchReplay().finally(() => downloads.delete(key));
      downloads.set(key, task);
    }
    return downloads.get(key);
  }
  async function finish(job, replayBytes) {
    ensure(job);
    const { gameId } = job.end;
    if (!validReportGameId(gameId) || job.report.gameId && job.report.gameId !== gameId
      || ['mode', 'rawMode', 'rawGroup'].some(k => job.end[k] !== job.report[k])) throw new Error(unavailable);
    const { bytes, parsed } = replayBytes
      ? { bytes: replayBytes, parsed: await readReportReplay(replayBytes, job.scope.signal) }
      : await download(job, gameId);
    ensure(job);
    if (parsed?.gameId !== gameId || !matchesReportReplay(job.report, parsed)) throw new Error(mismatch);
    const upload = { token: job.token, gameId };
    let result = await post(ctx.window, job.scope, bytes, upload);
    ensure(job);
    // Reusing the exact token, game and bytes is idempotent on the receiver.
    if (!result.status || result.status >= 500) {
      await wait(job.scope, 5000);
      ensure(job);
      result = await post(ctx.window, job.scope, bytes, upload);
      ensure(job);
    }
    const text = checkReceipt(result, true);
    complete.set(job.key, job.report.reasons);
    return text;
  }
  function settle(end) {
    for (const job of jobs.values()) {
      if (!current(job) || job.replay || job.end || job.session !== end.session) continue;
      job.end = end;
      // An in-flight registration takes responsibility for uploading the latest
      // confirmed set, even if the table closes before its response arrives.
      if (!job.registering) void finish(job).then(text => notify(job, text), e => notify(job, e.message)).finally(() => release(job));
    }
  }
  function submitted(key) {
    const job = jobs.get(key);
    return job?.token ? job.report.reasons : complete.get(key) ?? [];
  }
  async function submit(ui, key, reasons, visible) {
    const value = evidence.target(ui);
    if (!value || identity(value) !== key || account() !== value.reporter.userCode || ctx.scope.signal.aborted) throw new Error(changed);
    const report = application(value, reasons);
    if (!validReport(report) || !reasons.every(reason => value.reasons.includes(reason))) throw new Error('请至少选择一个可用的举报理由。');
    if (ctx.window.location?.hostname !== 'web.sanguosha.com') throw new Error('请在游戏内提交举报。');
    const previous = jobs.get(key);
    if (previous?.registering || previous?.end) throw new Error('正在提交，请勿重复举报。');
    const prior = submitted(key);
    if (reasons.every(reason => prior.includes(reason))) throw new Error('这些理由已提交，请勿重复举报。');
    report.reasons = [...new Set([...prior, ...reasons])];
    if (!validReport(report)) throw new Error(changed);
    const job = previous ?? { key, report, session: value.session, scope: new ResourceScope(), replay: value.replay,
      end: value.replay ? report : null };
    jobs.set(key, job);
    job.registering = true;
    try {
      // Keep the prior receipt usable until the server accepts its replacement.
      try {
        if (!canUpload(ctx)) {
          await permitReport(ctx, '向举报服务提交双方资料、原因及本局录像。开启提醒时还会发送同桌玩家的用户码摘要。');
          ensure(job);
          const live = evidence.target(ui);
          if (!live || identity(live) !== key || visible?.() === false || (!job.replay && job.end)
            || !report.reasons.every(reason => live.reasons.includes(reason))
            || JSON.stringify(application(live, report.reasons)) !== JSON.stringify(report)) throw new Error(changed);
        }
        const result = await post(ctx.window, job.scope, JSON.stringify(report));
        ensure(job);
        job.token = checkReceipt(result, false);
        job.report = report;
      } catch (error) {
        if (job.token && job.end && current(job)) {
          await finish(job).then(() => notify(job, '先前登记的举报和录像已收齐'), e => notify(job, e.message));
        }
        throw error;
      }
      if (!job.end) return pending;
      return await finish(job, value.replayBytes);
    } finally {
      job.registering = false;
      if (!job.token || job.end) release(job);
    }
  }
  function identity(value) {
    const { session, replay, reporter, target } = value;
    return [session, replay, reporter.userCode, target.userCode, reporter.seat, target.seat].join(':');
  }
  return {
    get rawMode() { return evidence.rawMode; },
    update(snapshot, warningsEnabled = true) {
      for (const job of jobs.values()) if (!current(job)) release(job);
      if (snapshot) evidence.update(snapshot);
      else { evidence.clear(); complete.clear(); }
      if (!warningsEnabled || evidence.shanhe || snapshot?.isReplay || snapshot?.pokerReplay || snapshot?.pokerTable) warnings.clear();
      else if (snapshot?.inGame) warnings.update(evidence.warningTarget);
      return updateShanhe(warningsEnabled);
    },
    warningFor(ui) {
      const current = () => warnings.forSeat(ui, evidence.warningTarget);
      const mark = current();
      if (!mark) return null;
      return { level: mark.level, reasons: mark.reasons.slice(),
        block: mark.level === 'red' ? blacklist(ui, mark.code, () => current() === mark) : null };
    },
    forSeat({ ui }) {
      const value = evidence.target(ui);
      if (!value?.reasons.length) return null;
      const key = identity(value);
      return { key, replay: value.replay, reasons: value.reasons,
        block: blacklist(ui, value.target.userCode, () => {
          const now = evidence.target(ui);
          return now && identity(now) === key;
        }),
        get submitted() { return submitted(key).slice(); },
        get status() {
          const job = jobs.get(key);
          return job ? job.registering || job.end ? 'sending' : 'pending' : complete.has(key) ? 'received' : '';
        },
        submit: (reasons, visible) => submit(ui, key, reasons, visible) };
    },
  };
}
