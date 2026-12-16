// The officer window uses the officer row ID for points, not the quest ID.
// A missing key means unfinished. Only an explicit zero confirms collection.
export const officerPoint = (manager, id) => manager?.TaskStatusDic?.get?.(id);

export function officerRows(config) {
  const rows = config?.root?.task;
  return Array.isArray(rows) ? rows.filter(row => Number.isSafeInteger(row?.id) && row.id > 0
    && Number.isSafeInteger(row.taskid) && row.taskid > 0) : [];
}

export function officerUnlocked(manager, self, row) {
  return (!row.preTask || officerPoint(manager, row.preTask) === 0)
    && (!row.lockLevel || Number(self?.UserLevel) >= row.lockLevel)
    && Number(self?.OfficerLevel ?? manager?.OfficerSLv) >= (row.officer || 1);
}

export function canClaimOfficer(manager, self, row) {
  const point = officerPoint(manager, row.id);
  return Number.isSafeInteger(point) && point > 0 && officerUnlocked(manager, self, row)
    && (row.id !== 2401 || manager.TaskHasClick === true)
    && typeof manager.SendClientGJGetTaskPointReq === 'function';
}

// Both plugins may observe the same reward in a single frame. Use a scoped
// listener on this account's native dispatcher as the in-flight marker.
export function officerClaim(manager, id) {
  const event = 'sgs.toolbox.officer.pending.' + id, caller = {}, marker = () => {};
  let bound = false;
  return {
    send() {
      if (manager.hasListener?.(event)) return;
      if (manager.on && manager.off && manager.hasListener) {
        manager.on(event, caller, marker);
        bound = true;
      }
      return manager.SendClientGJGetTaskPointReq(id);
    },
    release() {
      if (bound) manager.off(event, caller, marker);
      bound = false;
    },
  };
}
