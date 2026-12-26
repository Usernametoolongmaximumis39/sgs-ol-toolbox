import { read } from '../../shared/safe-read.js';

function quantity(value) {
  const count = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (Number.isSafeInteger(count) && count >= 0) return count;
}

function ownsSkin(list) {
  if (!Array.isArray(list) || list.length > 1000) return;
  let owned = false;
  for (const entry of list) {
    const count = quantity(entry?.Count);
    if (count == null) return;
    if (count) owned = true;
  }
  return owned;
}

// One synchronous render only. Watch snapshots and public rows never contain account data.
export function collection(native) {
  const loggedIn = !!native.account().id;
  const generals = loggedIn && native.manager('GameGeneralManager', 'ClientGeneralFromRep', m => typeof m.HasGeneral === 'function');
  const bag = loggedIn && native.manager('GameGoodsManager', 'DbsCcMovegoodsRep', m => typeof m.selfBagFinished === 'boolean');
  const skins = loggedIn && native.manager('GeneralSkinManager', 'ClientSkinFromRep', m => typeof m.GetSkinListBySkinID === 'function');
  const cache = new Map();
  function owned(kind, id) {
    if (!loggedIn || !Number.isSafeInteger(id) || id <= 0) return;
    if (kind === '武将') {
      if (!generals || generals.SelfGeneralDict?.count === 0 || generals.selfBuyGeneralLastIds?.length) return;
      return generals.HasGeneral(id);
    }
    if (bag?.selfBagFinished !== true) return;
    if (kind === '皮肤') return ownsSkin(skins?.GetSkinListBySkinID(id));
    // A crystal in the bag and an already upgraded skin are different things.
    const count = quantity(bag.GetGoodsNumByBaseID?.(id));
    if (count != null) return count > 0;
  }
  return item => {
    if (!item.kind) return [];
    const id = item.kind === '武将' ? item.hero / 100 : item.kind === '皮肤' ? item.hero : item.id;
    const key = item.kind + id;
    if (!cache.has(key)) {
      const value = read(() => owned(item.kind, id));
      cache.set(key, value === true ? '已拥有' : value === false ? '未拥有' : '待确认');
    }
    return item.launch ? ['上新', cache.get(key)] : [cache.get(key)];
  };
}
