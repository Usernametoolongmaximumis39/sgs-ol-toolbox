// DdzFreeBeanCount counts claims already used. The game also checks
// opening hours, inventory and server limits in CanGetDdzFreeBean.
export function freeBeanClaim(manager) {
  if (typeof manager?.SendClientGetWeekFreeBeanReq !== 'function') return;
  const before = Number(manager.DdzFreeBeanCount);
  if (![0, 1].includes(before)) return;
  const eligible = () => !manager.destroyed && manager.CanGetDdzFreeBean === true &&
    Number(manager.DdzFreeBeanCount) === before;
  return {
    key: `free-beans:${before}`, manager, eligible,
    done: () => Number(manager.DdzFreeBeanCount) > before,
    send: () => eligible() ? manager.SendClientGetWeekFreeBeanReq() : false,
  };
}
