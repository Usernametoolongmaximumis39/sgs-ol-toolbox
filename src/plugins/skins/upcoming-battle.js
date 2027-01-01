import { read } from '../../shared/safe-read.js';
import { previewableSkin } from '../../shared/upcoming-skins.js';
import { officialAssetUrl } from './upcoming-assets.js';
import { artRow, createUpcomingSource, upcomingRows } from './upcoming.js';

const GOODS = 'sys_gs_dbs_fs_goodsbaseinfo';

// The match picker and avatar use the game's seat illustration. This path
// must never be used as a substitute for an unavailable full-size painting.
export function upcomingSeatUrl(ctx, skinId) {
  if (!Number.isSafeInteger(skinId) || skinId <= 100 || skinId % 100 === 0) return '';
  return officialAssetUrl(ctx, 'res/runtime/pc/general/seat/static/' + skinId + '.png');
}

export function loadUpcomingSeat(ctx, skinId, signal) {
  const url = upcomingSeatUrl(ctx, skinId);
  if (!url || signal.aborted) return Promise.reject(new Error('皮肤选择已失效。'));
  return new Promise((resolve, reject) => {
    const win = ctx.window, image = new win.Image();
    const timer = win.setTimeout(fail, 15000);
    function finish(message) {
      win.clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      image.onload = image.onerror = null;
      if (message) {
        image.removeAttribute?.('src');
        reject(new Error(message));
      } else resolve(image);
    }
    function cancel() { finish('皮肤选择已取消。'); }
    function fail() { finish('这款皮肤的座位图暂不可用，已保留原装扮。'); }
    signal.addEventListener('abort', cancel, { once: true });
    image.crossOrigin = 'anonymous';
    image.onload = () => image.naturalWidth > 1 && image.naturalHeight > 1 ? finish() : fail();
    image.onerror = fail;
    image.src = url;
  });
}

// Keep display-only models local to the picker. Stable identity is important
// because a new VO makes the game rebuild its grid and reset keyboard focus.
export function createUpcomingBattle(ctx) {
  const source = createUpcomingSource(ctx, () => {});
  let visit;
  function options(account, manager, generalId) {
    if (!account || !manager || ctx.scope.signal.aborted) return [];
    if (visit?.account !== account) visit = { account, cards: new Map() };
    const current = visit;
    const goods = read(() => ctx.game.getConfigData?.(GOODS)) || current.loaded;
    if (!goods && !current.requested && ctx.game.loadConfigData) {
      current.requested = true;
      void (async () => {
        try { current.loaded = await ctx.game.loadConfigData(GOODS, { signal: ctx.scope.signal }); }
        catch { /* Scheduled skins do not require the goods table. */ }
      })();
    }
    const { scheduled, undated } = source.current(account, goods);
    const matching = entry => Math.floor(entry.skinId / 100) === generalId;
    const { rows, art } = upcomingRows((scheduled || []).filter(matching), manager, (undated || []).filter(matching));
    return [...rows.map(row => row.upcoming), ...art].map(upcoming => {
      const id = upcoming.skinId;
      if (current.cards.get(id)?.upcoming !== upcoming) {
        const { skinBaseVo: vo, motion } = artRow(ctx, upcoming);
        vo.SkinSeatUrl = upcomingSeatUrl(ctx, id);
        if (motion) vo.SeatAnimateUrl = motion.seat + '/daiji.json';
        current.cards.set(id, { id, vo, name: vo.skinname, upcoming, owned: false, dynamic: Boolean(motion) });
      }
      return current.cards.get(id);
    });
  }
  return { options };
}

export function upcomingGeneral(entry) {
  if (typeof entry?.name !== 'string' || !previewableSkin(entry.skinId, entry.name)) return 0;
  return Math.floor(entry.skinId / 100);
}
