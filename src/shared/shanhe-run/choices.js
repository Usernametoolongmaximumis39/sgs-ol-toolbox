import { guideGeneral } from './strategy.js';
import { findNativeListenerOwner } from '../native-manager.js';
import { read } from '../safe-read.js';
import { generalNames } from '../info-runtime.js';
import { payment } from './payment.js';

// Flat Laya buttons can be textures, so require a live owning window and check
// the native button flags separately instead of relying on DOM coordinates.
export function usable(b) {
  return !!b && !b.destroyed && b.visible !== false && b.alpha !== 0 && b.renderVisible !== false &&
    b.disabled !== true && b.enabled !== false && b._enabled !== false && !b.gray && !b.Gray &&
    b.keepGray !== true && b.background?.renderVisible !== false &&
    // Sprite buttons listen on their owner. Their decorative texture is intentionally inert.
    (b.mouseEnabled === true || b.background?.mouseEnabled !== false);
}
export const wait = status => ({ phase: 'loading', status, key: status });
export const stop = message => ({ stop: message });
export function action(phase, key, status, receiver, method, ...args) {
  if (typeof receiver?.[method] !== 'function') return stop('当前版本缺少 ' + method + '，请手动处理');
  return { phase, key, status, act: () => receiver[method](...args) };
}
export function choose(items, prefs, names) {
  for (const pref of prefs) {
    const hit = items.find(item => names(item).some(name => name != null && String(name).trim() === pref));
    if (hit) return hit;
  }
}

// 0 means ordinary/default, -1 follows the client's saved selection. IDs 1–100
// are the normal ladder. Never guess a season-specific label or click a locked tier.
export function targetDifficulty(m, config) {
  const chosen = config.difficulty;
  const current = Number(m.NowDiffType === 1 ? m.NowDesperateDiffId : m.NowDiffId);
  if (chosen === -1) return current;
  const unlocked = id => m.IsRogueLikeDiffOpen?.(id) === true;
  if (chosen > 0) return unlocked(chosen) ? chosen : 0;
  if (unlocked(1)) return 1;
  return m.NowDiffType === 0 && current > 0 && (typeof m.IsRogueLikeDiffOpen !== 'function' || unlocked(current)) ? current : 0;
}
export function difficultyWindow(w, name, m, s) {
  const id = targetDifficulty(m, s.config);
  if (!id) return stop('难度未解锁或未读取到当前难度');
  if (name === 'RogueDesperateSelectWindow') {
    if (id > 100) return stop('请先手动确认绝境难度');
    return action('difficulty', ['ordinary', s.runNo], '返回普通难度', w, 'backToDiffWindow');
  }
  if (w.isInGameStarted?.() || id > 100 || m.IsRogueLikeDiffOpen?.(id) !== true) return stop('本轮不能切换到指定难度');
  const key = [s.runNo, !!w.isStartSeason, id];
  if (Number(w.nowSelectDiffId) !== id) {
    if (!w.diffVoList?.some(row => Number(row.DifID) === id)) {
      return action('difficulty', [...key, 'tab'], '切换难度分组', w, 'selectTab', id);
    }
    return action('difficulty', [...key, 'select'], '选择难度 #' + id, w, 'itemClick', id);
  }
  if (!usable(w.sureBtn) || w.sureBtn.enabled !== true) return wait('等待难度确认按钮');
  return action('difficulty', [...key, 'confirm'], '确认难度 #' + id, w, 'sureBtnClick');
}

export function generalWindow(ctx, w, m, s) {
  const o = s.config, diff = targetDifficulty(m, o);
  if (!diff) return stop('无法确认已解锁的难度');
  if (Number(w.diffId) !== diff) {
    if (!w.diffId) return wait('正在读取选将难度');
    return action('difficulty', ['general', s.runNo, diff], '打开难度选择', w, 'difficultyBtnClick');
  }
  const rows = w.generalUis;
  if (!Array.isArray(rows) || !rows.length || rows.length > 32) return wait('等待选将候选');
  const id = ui => Number(ui.GeneralID ?? ui.Card?.CardId);
  const available = rows.filter(ui => usable(ui) && id(ui) > 0 && ui.Card && ui.ServerCanUse !== false
    && ui.canSelect !== false && !payment(ui) && !payment(ui.Card));
  if (!available.length) return wait('等待可用武将');
  const signature = rows.map(ui => ui && id(ui)).join(',');
  const pool = s.pool ??= { count: 0, used: new Set() };
  const indexOf = ui => Number(ui.SelectIndex ?? rows.indexOf(ui));
  const changed = i => (w.swapPool?.change_index ?? w.generalChangelist)?.includes(i);
  // Only a change to the requested slot acknowledges the general, not a
  // redraw of another candidate. Inventory is acknowledged separately below.
  if (pool.pending) {
    const p = pool.pending;
    const slot = rows.find(ui => ui && indexOf(ui) === p.index);
    if (!slot || !id(slot) || (id(slot) === p.before && !changed(p.index)))
      return wait('等待换将回执，未重复刷新');
    pool.pending = null;
  }
  const guide = o.policy === 'model' && Number(m?.SeasonVo?.seasonId) === 3;
  if ((guide || o.heroes.length) && !s.names) s.names = generalNames(read(() => ctx.game.getConfigData('character')));
  // RogueSelectGeneralWindow displays getGeneralRank(id) + 1. It already accounts
  // for trial generals and event overrides. Quality and level are unrelated.
  const rank = ui => {
    const value = read(() => w.getGeneralRank(id(ui)));
    return Number.isInteger(value) && value >= 0 && value <= 4 ? value + 1 : undefined;
  };
  const fifth = available.filter(ui => rank(ui) === 5);
  const poolByRank = fifth.length ? fifth : available;
  const match = choose(poolByRank, o.heroes, ui => [id(ui), s.names?.[id(ui)], ui.Card?.CardName, ui.Card?.SpecifyName, ui.GeneralName]);
  const key = [s.runNo, diff, signature, pool.count];
  if (!fifth.length && o.heroes.length && !match && o.missing !== 'first') {
    const strict = o.missing === 'limit', limit = strict ? o.swaps : 1;
    if (pool.count < limit) {
      // Preserve the first fallback candidate whenever there is a later swappable slot.
      const swap = [...available].reverse().find(ui => ui.CanSwap === true && usable(ui.changeGeneralBtn)
        && Number.isSafeInteger(indexOf(ui)) && indexOf(ui) >= 0 && !changed(indexOf(ui))
        && !payment(ui.changeGeneralBtn) && !pool.used.has(indexOf(ui)) && typeof ui.changeGeneralEvent === 'function');
      const guard = x => typeof x?.GetGoodsNumByFourID === 'function';
      const proxy = s.owner?.proxy ?? ctx.game.getServerProxy();
      const goods = read(() => ctx.native.manager('GameGoodsManager', 'ClientUserDataCounterNtf', guard)) ||
        findNativeListenerOwner(proxy, ['ClientUserDataCounterNtf', 'DbsCcMovegoodsRep'], guard)
        || read(() => ctx.game.getClass('GameGoodsManager'));
      // Native HJK_ID 100401 belongs to item group 1004. Never trigger a purchase flow.
      const readStock = () => {
        const n = read(() => goods.GetGoodsNumByFourID(1004));
        return typeof n === 'string' && /^\d+$/.test(n) ? Number(n) : n;
      };
      const stock = readStock();
      const debit = s.swapDebit.get(proxy);
      if (debit != null && Number.isSafeInteger(stock) && stock >= 0 && stock < debit) s.swapDebit.delete(proxy);
      if (swap && Number.isSafeInteger(stock) && stock > 0) {
        if (debit != null && stock >= debit)
          return wait('等待换将卡库存扣减，未重复刷新');
        const index = indexOf(swap);
        return { phase: 'general', key: [...key, 'swap', index, stock], swap: true,
          status: '使用换将卡 ' + (pool.count + 1) + '/' + limit,
          act() {
            if (readStock() !== stock || payment(swap.changeGeneralBtn)) throw Error('换将状态已变化');
            pool.pending = { before: id(swap), index };
            // Reserve before dispatch, even if the native handler later throws.
            s.swapDebit.set(proxy, stock);
            pool.count++; pool.used.add(index);
            swap.changeGeneralEvent();
          } };
      }
      if (strict) return stop('未命中目标，换将卡不足、库存未知或没有可换位置');
    } else if (strict) return stop('已到刷新上限，未命中目标武将');
  }
  const selected = guide ? guideGeneral(poolByRank,id,rank,s.names,o.heroes) : match || poolByRank[0];
  const grade = rank(selected);
  const label = (grade ? grade + '阶 ' : '') + (s.names?.[id(selected)] || selected.Card.CardName || '#' + id(selected));
  if (w.curSelectGeneralCard !== selected)
    return action('general', [...key, 'pick', id(selected)], '选择 ' + label, w, 'onClickGeneralCard', selected);
  if (!usable(w.sureBtn) || w.sureBtn.enabled !== true) return wait('等待选将确认');
  const confirm=action('general', [...key, 'confirm', id(selected)], '确认 ' + label, w, 'sureBtnClick');
  if (!guide || !confirm.act) return confirm;
  const draft={run:s.runNo, battle:s.battleNo, hero:Number(id(selected)), rank:grade, initial:0};
  return {...confirm,act:()=>{confirm.act();s.draft=draft;}};
}

// Classic keeps the non-pooled Tween on the view after a normal move. Only
// the locked-boss callback clears the field. Laya clears _target on completion.
// Never clear the tween ourselves or infer completion from a fixed delay.
function mapState(scene, m) {
  const chapter = m?.ChapterData ?? m?.AllDatas?.chapterData, view = scene.cityView ?? scene;
  const tween = view.moveTween, moving = !!tween && tween._target !== null;
  let blocked = '';
  if (!Array.isArray(chapter?.locations) || chapter.locations.length > 256 || view.isInit === false)
    blocked = '等待地图同步';
  else if (m.IsInAniTime || m.IsShowChapterAnim) blocked = '等待章节动画';
  else if (moving) blocked = '角色移动中';
  else if (m.InGrabEvent || view.destroyed || view.visible === false ||
           view.mouseEnabled === false || scene.mouseEnabled === false) blocked = '等待地图恢复操作';
  return { chapter, view, blocked, completed: !!tween && !moving };
}

export function describeMap(scene, m) {
  const { chapter, blocked, completed } = mapState(scene, m);
  const event = chapter?.curEventData;
  return ['节点 ' + (chapter?.locations?.length ?? '?'), '当前位置 ' + (chapter?.curLocation ?? '?'),
    event?.eventId && '事件 ' + event.eventType + '/' + event.eventId + (event.isSelect ? ' 已选' : ' 待选'),
    completed && '移动已结束', blocked || '地图可操作'].filter(Boolean).join(' · ');
}

export function mapNode(scene, m, s) {
  const { chapter, view, blocked } = mapState(scene, m);
  if (blocked) return wait(blocked);
  const rows = [];
  for (const loc of chapter.locations) {
    const id = Number(loc?.location);
    if (!(id > 0)) continue;
    const city = view.GetCityItemById?.(id) ?? scene.getCityItemById?.(id) ?? scene.cityItemDic?.getNumberKey?.(id);
    if (!city || city.destroyed || !city.parent || city.visible === false || city.mouseEnabled === false ||
        city.HasEvent !== true || (city.IsBoss && m.BossCanFight !== true)) continue;
    const event = Number(loc.event || city.RogueEventId), type = Number(city.EventType || loc.eventType);
    if (!(event > 0) || (city.RogueEventId && Number(city.RogueEventId) !== event) || ![1, 2, 3, 4].includes(type)) continue;
    const current = Number(chapter.curLocation) === id;
    // The resolved award id can differ from the city's original fight id.
    // Reclicking that location would only retrigger a finished event. The
    // native Replace flow (6) is the exception that permits a fresh move.
    const active = chapter.curEventData;
    if (current && active?.isSelect && Number(active.eventId) > 0 && Number(active.eventType) !== 6) continue;
    const fight = type === 3, pending = current && active?.eventId && !active.isSelect;
    const priority = pending ? -1 : s.config.route === 'events' ? Number(fight) :
      s.config.route === 'advance' && city.IsBoss ? 0 : fight ? 1 : 2;
    rows.push({ city, id, event, type, priority });
  }
  rows.sort((a, b) => a.priority - b.priority || a.id - b.id);
  if (!rows.length) return wait('等待可前往的山河节点');
  const { city, id, event, type } = rows[0];
  const method = typeof city.OnClickCity === 'function' ? 'OnClickCity' : 'onClickCity';
  return action('map', [s.runNo, chapter.chapterId, chapter.day, id, event],
    (type === 3 ? '前往战斗' : '前往事件') + ' #' + id, city, method);
}
