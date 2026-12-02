import { read } from '../../../shared/safe-read.js';

const OPTION = 'autoDisableTrialCards';
const OWNED = 'ClientSelfbuygeneralRep';
const TRIAL_COUNT = 'decodeGeneralTrailCntChangeNtf';
const POOL_CONFIG = 'sys_ss_gamelabel_config';
const EMPTY = { count: 0, end: 0 };
const positive = value => Number.isSafeInteger(value) && value > 0;
const nickname = value => String(value || '').replace(/\[[0-9]+\]/, '');

function trialState(count, end, goods, type) {
  return { count: positive(count) ? count : 0, end: positive(end) && (positive(goods) || type === 2) ? end : 0 };
}

function projectOwned({ Protocol: packet } = {}) {
  if (!packet || packet.errCode || ![0, 1].includes(packet.Type) || !Array.isArray(packet.GeneralIDList)
    || packet.GeneralIDList.length > 100) return null;
  return { name: nickname(packet.Nickname), query: packet.Type === 1, last: Boolean(packet.IsEnd),
    rows: packet.GeneralIDList.filter(row => positive(row?.ID)).map(row => [row.ID,
      trialState(row.trailCnt, row.EndTime, row.GoodsID, row.useType)]) };
}

function projectCounts({ Protocol: packet } = {}) {
  const rows = packet?.Data?.ProtoObj?.trail_info;
  if (packet?.errCode || !Array.isArray(rows) || rows.length > 10000) return null;
  return rows.filter(row => positive(row?.general_id)).map(row => [row.general_id, positive(row.cnt) ? row.cnt : 0]);
}

function ownManager(ctx) {
  return ctx.native.manager('GameGeneralManager', OWNED, m => typeof m.HasGeneral === 'function'
    && typeof m.SelfGeneralDict?.getNumberKey === 'function');
}

function shieldManager(ctx) {
  return ctx.native.manager('GameShieldGeneralManager', 'decodeShieldGeneralAllData', m => [
    'GetShieldGeneralGameModelNodeByIndex', 'GetNewGeneralPoolComplianceByModeIdAndSection',
    'GetHasGeneralNumByModeIdAndSectionByVO', 'GetBfHasClosedByVOCnt', 'GetShieldGeneralState',
    'SendClientShieldGeneralOperateReq',
  ].every(method => typeof m[method] === 'function'));
}

function findRequest(shield, rows, pending) {
  for (const row of rows) {
    if (typeof row?.gamemodel !== 'string' || !positive(Number(row.id))) continue;
    const binding = shield.GetShieldGeneralGameModelNodeByIndex(Number(row.id));
    const scheme = binding?.scheme_id;
    if (!positive(scheme) || binding.not_effect_why === 3) continue;
    for (const entry of row.gamemodel.split(';')) {
      const [mode, section] = entry.split(',').map(Number);
      if (!positive(mode) || !Number.isSafeInteger(section) || section < 0) continue;
      // The native compliance entry point resolves the current pool, including seasonal lists.
      const { pool, all } = shield.GetNewGeneralPoolComplianceByModeIdAndSection.call({
        GetNewGeneralPoolCompliance: (pool, all) => ({ pool, all }),
      }, mode, section) || {};
      const list = all ? pool?.InFactAllGeneralList : pool?.InFactGeneralList;
      if (pool?.Id !== Number(row.id) || pool.OnlyShowInfo || !Array.isArray(list)
        || !positive(pool.MinGOpen) || shield.GetHasGeneralNumByModeIdAndSectionByVO(pool, all) < pool.MinGOpen) continue;
      for (const [id, job] of pending) {
        if (job.sent.has(scheme) || !list.includes(id) || pool.CantCloseGeneralList?.includes(id)
          || shield.GetShieldGeneralState(id, scheme)) continue;
        if (pool.BfGList?.includes(id) && !(shield.GetBfHasClosedByVOCnt(scheme, pool, all) < pool.CanCloseBfAllCnt)) continue;
        return { scheme, id };
      }
    }
  }
  return null;
}

export function createTrialCardShield(ctx) {
  const { scope } = ctx;
  const pending = new Map();
  const enabled = () => ctx.settings?.get(OPTION, true) !== false;
  const control = { enabled, set(value) { ctx.settings?.set(OPTION, value); if (!value) pending.clear(); } };
  if (!ctx.native?.observe) return control;

  const now = ctx.now ?? Date.now;
  let account = '', known = new Map(), snapshot = new Map(), ready = false;
  let scheduled = false, inFlight = null, configRequested = false;
  function reset(id = '') {
    account = id; known.clear(); snapshot.clear(); ready = false; pending.clear(); inFlight = null; configRequested = false;
  }
  function update(rows, allowNew) {
    const time = now();
    for (const [id, state] of rows) {
      const old = known.get(id) ?? EMPTY;
      known.set(id, state);
      if (!state.count && state.end <= time / 1000) pending.delete(id);
      else if (allowNew && enabled() && (state.count > old.count || state.end > Math.max(old.end, time / 1000))) {
        if (!pending.size) configRequested = false;
        if (!pending.has(id)) pending.set(id, { until: time + 15000, sent: new Set() });
      }
    }
    schedule();
  }

  function schedule() {
    if (!scheduled && (inFlight || pending.size)) {
      scheduled = true;
      scope.timeout(() => {
        scheduled = false;
        try { flush(); } catch (error) { pending.clear(); inFlight = null; ctx.reportError?.(error); }
        schedule();
      }, 250);
    }
  }

  function flush() {
    if (account !== ctx.native.account().id) { reset(); return; }
    const time = now();
    const shield = shieldManager(ctx);
    if (inFlight) {
      if (time < inFlight.until && !shield?.GetShieldGeneralState(inFlight.id, inFlight.scheme)) return;
      inFlight = null;
    }
    if (!enabled()) { pending.clear(); return; }
    const generals = ownManager(ctx);
    for (const [id, job] of pending) {
      if (time >= job.until || generals?.HasGeneral(id)) pending.delete(id);
    }
    if (!pending.size || !shield || !generals || shield.ShieldGeneralBatchState || shield.IsShielding) return;
    const rows = ctx.game.getConfigData?.(POOL_CONFIG)?.Root?.TongYongJinJiang;
    if (!Array.isArray(rows)) {
      if (!configRequested && ctx.game.loadConfigData) {
        configRequested = true;
        const requestAccount = account;
        ctx.game.loadConfigData(POOL_CONFIG, { signal: scope.signal }).catch(error => {
          if (!scope.closed && enabled() && requestAccount === ctx.native.account().id && pending.size) ctx.reportError?.(error);
        });
      }
      return;
    }
    const active = new Map([...pending].filter(([id]) => {
      const item = generals.SelfGeneralDict.getNumberKey(id);
      return item?.IsTry === true && (item.TrailCnt > 0 || item.EndTime > time / 1000);
    }));
    if (!active.size) return;
    const request = findRequest(shield, rows, active);
    if (!request) {
      for (const id of active.keys()) pending.delete(id);
      return;
    }
    const { scheme, id } = request;
    pending.get(id).sent.add(scheme);
    inFlight = { ...request, until: time + 5000 };
    shield.SendClientShieldGeneralOperateReq(false, scheme, id);
  }

  // Seed an already logged-in client without acting on trials it already owns.
  const initial = ctx.native.account();
  const manager = initial.id ? ownManager(ctx) : null;
  if (manager?.SelfGeneralDict?.count > 0 && !manager.selfBuyGeneralLastIds?.length) {
    account = initial.id;
    manager.SelfGeneralDict.forEach((id, row) => {
      if (positive(Number(id)) && row) known.set(Number(id), trialState(row._trailCnt, row._endTime, row.GoodsID, row._useType));
    });
    ready = true;
  }
  ctx.native.observe({ [OWNED]: projectOwned, [TRIAL_COUNT]: projectCounts, ClientLoginRep: () => true,
    ClientLogoutRep: () => true, close: () => true, SOCKET2_CLOSED: () => true }, (type, data, self) => {
    if (account !== self.id) reset(self.id);
    if (type === OWNED) {
      const name = nickname(read(() => ctx.game.getSelf().NickNameForLocal) || self.nickname);
      if (!name || data.name !== name) return;
      if (!data.query) { update(data.rows, true); return; }
      for (const [id, state] of data.rows) snapshot.set(id, state);
      if (!data.last) return;
      update(snapshot, ready);
      for (const id of known.keys()) if (!snapshot.has(id)) { known.delete(id); pending.delete(id); }
      snapshot.clear();
      ready = true;
    } else if (type === TRIAL_COUNT) {
      update(data.map(([id, count]) => [id, { ...(known.get(id) ?? EMPTY), count }]), ready);
    } else reset(self.id);
  }, () => reset());
  scope.add(() => reset());
  return control;
}
