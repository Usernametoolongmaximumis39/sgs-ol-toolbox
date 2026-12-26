const REFRESH = 'SEASON_LEVEL_REFRESH';
const HISTORY_SYNC = 'CLIENT_ROGUE_ALL_DATA_REP';
const HISTORY_REQUEST = 102006;
const ERROR_NOTICE = 102019;
const PLOT_REPLY = 102066, UNLOCK_REPLY = 102068;

export function missingTalentPoints(plan, history) {
  const paid = new Set(history.talentTree);
  let cost = 0;
  for (const id of plan.selected) if (!paid.has(id)) cost += plan.nodes.get(id)?.Cost ?? 0;
  return cost;
}

function orderUnlocks(plan, history) {
  const paid = new Set(history.talentTree), visiting = new Set(), unlocks = [];
  function visit(id) {
    if (paid.has(id)) return;
    const node = plan.nodes.get(id);
    if (!node || !plan.selected.has(id) || visiting.has(id) || !Number.isSafeInteger(node.Cost) || node.Cost < 0) {
      throw new Error('加点节点 ' + id + ' 缺少有效前置，请检查模拟方案');
    }
    visiting.add(id);
    for (const parent of [...node.Preposition, ...node.Precondition]) visit(parent);
    visiting.delete(id);
    paid.add(id);
    unlocks.push(id);
  }
  for (const id of plan.selected) visit(id);
  return unlocks;
}

function isUnlocked(owner, index) {
  const groups = owner.curTalentGroupVo;
  if (groups?.[index]?.Plan !== index) return false;
  // The classic client's tab handler evaluates each entitlement and only
  // sends a plan selection when SelectedValue differs from curTalent.
  const unlockMask = { visible: true, width: owner.unlockMask.width };
  owner.onTabBoxClick.call({
    AllDatas: owner.AllDatas, curTalent: index, curTalentGroupVo: groups, tabBox: { SelectedValue: index },
    unlockMask, unlockTxt: {}, unlockBtn: { pos() {} }, updateLeftPart() {},
  }, null);
  return !unlockMask.visible;
}

function liveSlots(history, index) {
  return (index === 0 ? history.slotData : history.slotExtendData?.find(set => set.id === index)?.slotData) || [];
}

function equippedPlot(history, index, id) {
  return liveSlots(history, index).find(slot => slot.id === id)?.plot || 0;
}

function waitForSave(manager, signal, operation, send, saved) {
  return new Promise((resolve, reject) => {
    const caller = {};
    const { label, id, replyId, verb } = operation;
    const proxy = manager.proxy;
    const observeReply = typeof proxy?.AddEventListener === 'function' && typeof proxy.RemoveEventListener === 'function';
    const mask = manager.constructor.RogueLikeHistroyType;
    let settled = false, queried = false, readBack = false, replied = false, notice = '';
    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(readTimer);
      clearTimeout(deadline);
      manager.off(REFRESH, caller, check);
      manager.off(HISTORY_SYNC, caller, sync);
      if (observeReply) {
        proxy.RemoveEventListener(replyId, caller, reply);
        proxy.RemoveEventListener(ERROR_NOTICE, caller, observeError);
      }
      signal.removeEventListener('abort', cancel);
      if (error) reject(error); else resolve();
    }
    function cancel() { finish(new Error('已离开当前山河册')); }
    function check() {
      if (settled) return;
      try { if (saved()) finish(); } catch (error) { finish(error); }
    }
    function sync(data) {
      if (queried && data?.allData?.histroyData && (data.dataMark & mask) &&
        (!data.orgId || data.orgId === HISTORY_REQUEST)) readBack = true;
      check();
    }
    function reply(event) {
      const protocol = event?.Protocol, data = protocol?.Data?.ProtoObj;
      if (!protocol || (data?.id && data.id !== id)) return;
      const error = protocol.errCode || data?.error_code;
      if (error) return finish(new Error(label + '，服务器拒绝' + verb + '（错误码 ' + error + '）'));
      replied = true;
      check();
    }
    function observeError(event) {
      const reason = event?.Protocol?.Data?.ProtoObj?.errorId;
      if (reason === 'operate_common_param') notice = '，山河图同时提示参数无效';
      if (reason === 'operate_common_lock') notice = '，山河图同时提示操作受限';
    }
    const readTimer = setTimeout(() => {
      check();
      if (settled || !Number.isInteger(mask) || mask <= 0 || typeof manager.RogueLikeDataReq !== 'function') return;
      queried = true;
      try { manager.RogueLikeDataReq(mask); } catch { queried = false; }
    }, 1800);
    const deadline = setTimeout(() => {
      check();
      if (settled) return;
      const reason = readBack ? '回读账号记录后仍未确认' + verb
        : replied ? '服务器已回执，账号记录尚未确认' + verb : '未收到' + verb + '确认';
      finish(new Error(label + '，' + reason + notice));
    }, 7000);
    manager.on(REFRESH, caller, check);
    manager.on(HISTORY_SYNC, caller, sync);
    if (observeReply) {
      proxy.AddEventListener(replyId, caller, reply);
      proxy.AddEventListener(ERROR_NOTICE, caller, observeError);
    }
    signal.addEventListener('abort', cancel, { once: true });
    try { send(); check(); } catch (error) { finish(error); }
  });
}

export function createTalentApplication(owner, manager, Picker, levels, current, signal, canSpend = () => true) {
  const enabled = () => manager && typeof owner.onTabBoxClick === 'function' && owner.unlockMask &&
    ['GetHistroyNodeWithOutParam', 'GetTalentTreePLotBylevel', 'IsRogueGaming', 'on', 'off',
      'clientRogueLikeTalentTreeUnlockReq', 'clientRogueLikePlotSlotReplaceReq'].every(key => typeof manager[key] === 'function');
  function history() {
    if (signal.aborted || !current()) throw new Error('已离开当前山河册');
    if (!enabled()) throw new Error('当前客户端的山河册保存接口不可用');
    if (owner.isResult || manager.IsRogueGaming()) throw new Error('请结束本轮山河对局后再应用方案');
    const value = manager.GetHistroyNodeWithOutParam(owner.AllDatas);
    if (!value) throw new Error('当前山河册的账号记录尚未就绪');
    return value;
  }
  function prepare(plan) {
    const live = history();
    const unlocks = orderUnlocks(plan, live);
    const cost = missingTalentPoints(plan, live), short = cost - (live.talentPoint || 0);
    if (short > 0) throw new Error('保留已点节点后，还缺 ' + short + ' 图册');
    const slots = [], locked = [];
    const candidates = new Set(plan.candidates());
    const knownBoxes = new Map((live.ranTalentList || []).map(row => [row.id, row.itemId]));
    for (let index = 0; index < 6; index++) {
      if (!plan.includesLoadout(index)) continue;
      const set = plan.slots(index);
      const ids = new Set([...set.keys(), ...liveSlots(live, index).filter(slot => slot.plot).map(slot => slot.id)]);
      if (!ids.size) continue;
      if (!isUnlocked(owner, index)) { locked.push(index); continue; }
      for (const id of ids) {
        const plot = set.get(id) || 0;
        const level = levels.find(slot => slot?.Level === id);
        if (!level || (plot && ((live.totalCostTalentPoint || 0) + cost < level.Point || !candidates.has(plot)
          || !Picker.prototype.canSelect.call({ minQuilty: level.AddFirstCard }, plot)))) {
          throw new Error('方案 ' + (index + 1) + ' 的第 ' + id + ' 槽当前无法装备');
        }
        const available = !plot || [...plan.selected].some(nodeId => plan.nodes.get(nodeId)?.RandomPlot === plot &&
          (!plan.boxLabel(nodeId) || knownBoxes.get(nodeId) === plot));
        if (!available) throw new Error('方案 ' + (index + 1) + ' 的第 ' + id + ' 槽缺少本账号的盲盒奖励');
        slots.push({ index, id, plot });
      }
    }
    const changes = slots.map(slot => ({ ...slot, previous: equippedPlot(live, slot.index, slot.id) }))
      .filter(({ previous, plot }) => previous !== plot);
    return { unlocks, cost, slots, changes, locked };
  }
  async function save(plan, batch) {
    const { seasonId, roundId } = owner.SeasonData;
    let added = 0, changed = 0, removed = 0;
    try {
      for (const id of batch.unlocks) {
        const live = history(), paid = new Set(live.talentTree);
        if (paid.has(id)) continue;
        const node = plan.nodes.get(id);
        if (node.Cost > 0 && !canSpend()) throw new Error('消费与道具权限已收回');
        if (missingTalentPoints(plan, live) > (live.talentPoint || 0)
          || ![...node.Preposition, ...node.Precondition].every(parent => paid.has(parent))) {
          throw new Error('图册余额或已点节点发生变化，请重新应用');
        }
        await waitForSave(manager, signal, { label: '节点 ' + id, id, replyId: UNLOCK_REPLY, verb: '加点' },
          () => manager.clientRogueLikeTalentTreeUnlockReq({ id, seasonId, roundId }),
          () => (history().talentTree || []).includes(id));
        added++;
      }
      // Equipping an existing tactic can already vacate its original slot.
      const slots = [...batch.slots].sort((a, b) => Number(Boolean(b.plot)) - Number(Boolean(a.plot)));
      for (const slot of slots) {
        const { index, id, plot } = slot, live = history();
        if (!isUnlocked(owner, index)) throw new Error('方案 ' + (index + 1) + ' 当前未解锁');
        if (missingTalentPoints(plan, live)) throw new Error('已点节点发生变化，请重新应用');
        if (equippedPlot(live, index, id) === plot) continue;
        const level = levels.find(slot => slot?.Level === id);
        if (plot && ((live.totalCostTalentPoint || 0) < level.Point ||
          !manager.GetTalentTreePLotBylevel(level.AddFirstCard, owner.AllDatas).includes(plot))) {
          throw new Error('方案 ' + (index + 1) + ' 的第 ' + id + ' 槽当前无法装备');
        }
        await waitForSave(manager, signal, { label: '方案 ' + (index + 1) + ' 的第 ' + id + ' 槽',
          id, replyId: PLOT_REPLY, verb: plot ? '装备' : '卸装' },
          () => manager.clientRogueLikePlotSlotReplaceReq({ ...slot, seasonId, roundId }),
          () => equippedPlot(history(), index, id) === plot);
        changed++;
        if (!plot) removed++;
      }
      const live = history();
      const paid = new Set(live.talentTree);
      if ([...plan.selected].some(id => !paid.has(id)) ||
        batch.slots.some(({ index, id, plot }) => equippedPlot(live, index, id) !== plot)) {
        throw new Error('加点或装备在保存期间发生变化，请重新应用');
      }
      return { added, changed, removed };
    } catch (error) {
      throw new Error('应用中止，已确认 ' + added + ' 个新节点、' + changed + ' 个战法槽。' + error.message);
    } finally {
      if (!signal.aborted && current() && owner.HistroyNode !== manager.GetHistroyNodeWithOutParam(owner.AllDatas)) owner.UpdateWindow?.();
    }
  }
  return { prepare, save };
}
