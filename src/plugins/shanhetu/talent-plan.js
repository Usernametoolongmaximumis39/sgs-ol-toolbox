import { createShanheShare } from './share-plan.js';

// Window-local projection. In particular, never read RandomPlot on a random
// node. Only the season history can tell us what the player actually opened.
export function createTalentPlan(tree, history, levels = []) {
  const initial = new Set(history.talentTree || []);
  const revealed = new Map((history.ranTalentList || []).filter(row => initial.has(row.id))
    .map(row => [row.id, row.itemId]));
  const nodes = new Map(), dependents = new Map(), knownBoxes = new Map(), boxTypes = new Map();
  let sharedCount = 1;
  // An imported link can omit loadouts. Resetting explicitly clears every loadout.
  let coveredLoadouts = null;
  const slotPoints = new Map(levels.filter(Boolean).map(slot => [slot.Level, slot.Point]));
  tree.TalentNodes.forEach((_, vo) => {
    const random = Boolean(vo.RandomType), id = vo.TalentID;
    const plot = random ? revealed.get(id) || 0 : vo.Plot;
    if (random) boxTypes.set(id, { type: vo.RandomType, grade: Number(vo.RandomGroup?.[0]) });
    if (random && plot) knownBoxes.set(id, plot);
    for (const parent of new Set([...vo.Preposition, ...vo.Precondition])) {
      if (!dependents.has(parent)) dependents.set(parent, []);
      dependents.get(parent).push(id);
    }
    nodes.set(id, {
      TalentID: id, Level: vo.Level, Type: vo.Type, Cost: vo.Cost,
      Preposition: [...vo.Preposition], Precondition: [...vo.Precondition],
      RandomType: random && !plot ? vo.RandomType : 0,
      RandomPlot: plot || 0,
      RandomAwardType: vo.RandomAwardType, RandomGroupTips: vo.RandomGroupTips,
      IsShowInTree: true, // The renderer receives only the current visible subset.
    });
  });
  const rewardRows = new Map();
  tree.GetZhanFaTree().forEach((key, list) => rewardRows.set(Number(key), list.map(vo => nodes.get(vo.TalentID)).filter(Boolean)));
  const selected = new Set(initial), loadouts = new Map();
  function copySlots(index, slots) {
    loadouts.set(index, new Map((slots || []).filter(slot => slot.plot).map(slot => [slot.id, slot.plot])));
  }
  copySlots(0, history.slotData);
  for (const plan of history.slotExtendData || []) copySlots(plan.id, plan.slotData);
  let cost = history.totalCostTalentPoint || 0;
  const budget = cost + (history.talentPoint || 0);
  const changes = [];
  function remember() {
    changes.push({ cost, selected: [...selected], loadouts: [...loadouts].map(([index, slots]) => [index, new Map(slots)]),
      coveredLoadouts: coveredLoadouts && new Set(coveredLoadouts) });
    if (changes.length > 80) changes.shift();
  }
  const visible = node => node.Precondition.every(id => selected.has(id));
  function route(target) {
    const added = new Set(), visiting = new Set();
    function visit(id) {
      if (selected.has(id) || added.has(id)) return true;
      const node = nodes.get(id);
      if (!node || !visible(node) || visiting.has(id) || !Number.isSafeInteger(node.Cost) || node.Cost < 0) return false;
      visiting.add(id);
      if (!node.Preposition.every(visit)) return false;
      visiting.delete(id);
      added.add(id);
      return true;
    }
    if (!visit(target)) return null;
    return { added, cost: [...added].reduce((sum, id) => sum + nodes.get(id).Cost, 0) };
  }
  function candidates() {
    const plots = new Set();
    for (const row of rewardRows.values()) for (const node of row) {
      if (selected.has(node.TalentID) && node.RandomPlot) plots.add(node.RandomPlot);
    }
    return [...plots];
  }
  const slots = index => loadouts.get(index) || new Map();
  function catalogue(seasonData, tables) {
    if (!tables?.Roundid?.length) throw new Error('山河图轮次表尚未就绪，请稍后重试');
    // SeasonData.roundId identifies a round within this scenario (findroundid).
    // Shared links use the schedule row's global roundid.
    const season = Number(seasonData?.seasonId), nativeRound = Number(seasonData?.roundId);
    const entry = tables.Roundid.find(row => Number(row.useSeason) === season && Number(row.findroundid) === nativeRound);
    if (!entry) throw new Error('轮次表未收录剧本 ' + season + ' 的期号 ' + nativeRound);
    const round = Number(entry.roundid);
    if (season !== 3 || round !== 16) throw new Error('当前为剧本 ' + season + '、全局第 ' + round + ' 轮；Toy 支持妖剧本第 16 轮');
    const rows = tables.Tactics;
    if (!rows?.length) throw new Error('本期战法表尚未就绪，请稍后重试');
    const byId = new Map(), fixed = new Set();
    for (const [id, node] of nodes) {
      const box = boxTypes.get(id)?.grade || 0;
      byId.set(id, { parents: node.Preposition, reveals: node.Precondition, cost: node.Cost, itemId: node.RandomPlot, box });
      if (!box) fixed.add(node.RandomPlot);
    }
    const tactics = new Map();
    for (const row of rows) {
      if (!String(row.seasonID).split(';').includes(String(season)) && !fixed.has(row.plot)) continue;
      tactics.set(row.plot, { grade: row.level, box: fixed.has(row.plot) ? 0 : row.level });
    }
    const gates = [];
    for (const slot of levels.filter(Boolean)) gates[slot.Level - 1] = [slot.Point, slot.AddFirstCard];
    return { byId, tactics, slots: gates, season, round };
  }
  function loadoutCount(group) {
    const indices = [...loadouts].filter(([, set]) => set.size).map(([i]) => i + 1);
    return Math.max(sharedCount, group + 1, ...indices);
  }
  return {
    nodes, selected, rewardRows, budget, visible, route, candidates, slots, catalogue, loadoutCount,
    includesLoadout: index => !coveredLoadouts || coveredLoadouts.has(index),
    boxLabel(id) {
      if (!boxTypes.has(id)) return '';
      return knownBoxes.has(id) ? '盲盒 · 已知奖励' : '盲盒 · 奖励未知';
    },
    get cost() { return cost; },
    unlock(id) {
      const step = route(id);
      if (!step?.added.size) return false;
      remember();
      for (const next of step.added) selected.add(next);
      cost += step.cost;
      return true;
    },
    equip(index, slot, plot, canSelect) {
      if (!slot || cost < slot.Point || !candidates().includes(plot) || !canSelect(plot)) return false;
      const equipped = slots(index);
      if (equipped.get(slot.Level) === plot) return false;
      remember();
      for (const [id, prior] of equipped) if (prior === plot) equipped.delete(id);
      equipped.set(slot.Level, plot);
      loadouts.set(index, equipped);
      coveredLoadouts?.add(index);
      return true;
    },
    refund(id) {
      if (!selected.has(id) || !nodes.has(id)) return false;
      const branch = new Set([id]);
      // Set iteration also visits newly appended descendants. Only the
      // target's dependency closure is touched, independent of config order.
      for (const parent of branch) for (const child of dependents.get(parent) || []) branch.add(child);
      remember();
      const before = cost, removedPlots = new Set();
      for (const target of branch) {
        if (!selected.delete(target)) continue;
        const node = nodes.get(target);
        cost -= node.Cost;
        if (node.RandomPlot) removedPlots.add(node.RandomPlot);
      }
      cost = selected.size ? Math.max(0, cost) : 0;
      for (const retained of candidates()) removedPlots.delete(retained);
      for (const equipped of loadouts.values()) for (const [slot, plot] of equipped) {
        const threshold = slotPoints.get(slot);
        if (removedPlots.has(plot) || (before >= threshold && cost < threshold)) equipped.delete(slot);
      }
      return true;
    },
    reset() {
      if (!coveredLoadouts && !cost && !selected.size && ![...loadouts.values()].some(slots => slots.size)) return false;
      remember();
      selected.clear(); loadouts.clear(); cost = 0;
      coveredLoadouts = null;
      return true;
    },
    undo() {
      const prior = changes.pop();
      if (!prior) return false;
      cost = prior.cost;
      coveredLoadouts = prior.coveredLoadouts;
      selected.clear(); loadouts.clear();
      for (const id of prior.selected) selected.add(id);
      for (const [index, slots] of prior.loadouts) loadouts.set(index, slots);
      return true;
    },
    importData(data, currentCatalogue) {
      const imported = createShanheShare().validate(data, currentCatalogue);
      const equipped = new Set(imported.sets.flat());
      const clearBoxSlots = [...imported.boxes].some(([id, item]) => equipped.has(item) && knownBoxes.get(id) !== item);
      const removed = clearBoxSlots ? new Set(imported.boxes.values()) : new Set();
      // The link determines points and loadouts. Only account history supplies
      // the reward shown on a game node, including after refund and re-open.
      selected.clear(); loadouts.clear();
      changes.length = 0;
      for (const id of imported.paid) selected.add(id);
      sharedCount = imported.sets.length;
      coveredLoadouts = new Set(imported.sets.keys());
      imported.sets.forEach((set, i) => loadouts.set(i, new Map(set.flatMap((item, j) =>
        item === null || removed.has(item) ? [] : [[j + 1, item]]))));
      cost = imported.cost;
      return { active: imported.active, clearBoxSlots };
    },
    shareData(season, round, group, minGroups = 1) {
      const ids = [...selected].sort((a, b) => a - b);
      const count = Math.max(minGroups, loadoutCount(group));
      if (!Number.isInteger(group) || group < 0 || count > 6) throw new Error('支持分享第 1 至第 6 套装备');
      const sets = Array.from({ length: count }, (_, i) => Array.from({ length: 6 }, (_, j) => slots(i).get(j + 1) ?? null));
      const data = { v: 2, source: 'game', season, round, nodes: ids, boxes: ids.filter(id => knownBoxes.has(id)).map(id => [id, knownBoxes.get(id)]),
        equipped: sets[group], cost };
      if (count > 1) { data.active = group; data.loadouts = sets; }
      return data;
    },
  };
}
