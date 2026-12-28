import { selectCapture, selectOffer, unsafeReward } from './strategy.js';
import { action, choose, difficultyWindow, generalWindow, stop, usable, wait } from './choices.js';
import { isNativeNodeMounted } from '../native-tree.js';
import { payment } from './payment.js';

function identity(s, object) {
  if (!object || typeof object !== 'object') return null;
  if (!s.ids.has(object)) s.ids.set(object, s.nextId++);
  return s.ids.get(object);
}
const outcomes = d => d?.isWin?.() === true ? '胜利' : d?.isLose?.() === true ? '失败' : '战斗结束';
function settlement(name, w, s, stage) {
  if (w.isShare || w.shareMaskSp?.visible || w.shareSp?.visible) return stop('请手动处理分享窗口');
  if (name === 'RogueZhanJiWindow') {
    const r = w.resultData, view = w.mulEndingView;
    if (!r || w.isChangeScene !== true) return wait('等待本轮结算数据');
    const ending = isNativeNodeMounted(view, stage, 32, true) && view.resultData === r && typeof view.callback === 'function';
    const plan = { phase: ending ? 'ending' : 'score', key: identity(s, r), resolved: true,
      result: r.bWin ? '整轮胜利' : '整轮结束', status: ending ? '等待结局画面' : '等待最终评分' };
    if (ending) {
      if (usable(view.closeBtn) && view.closeBtn.enabled === true && typeof view.closeView === 'function')
        Object.assign(plan, { status: '关闭结局画面', act: () => view.closeView() });
    } else if (usable(w.closeNewBtn) && typeof w.onClickClose === 'function') {
      Object.assign(plan, { status: '关闭最终评分', closes: true, act: () => w.onClickClose() });
    }
    return plan;
  }
  const result = w.gameResult;
  if (!result?.SelfResult || w.isSelfRogue === false) return wait('等待本人战报');
  const report = name === 'GameZhanJiWindow';
  const plan = { phase: report ? 'report' : 'result', key: [s.battleNo, identity(s, result)],
    resolved: true, result: outcomes(result.SelfResult), status: report ? '关闭战绩' : '确认战斗结果' };
  if (w.contentSprite?.alpha < 0.95) return plan;
  if (report && w.closeLeaveScene !== true) return stop('请先关闭手动查看的战绩');
  const method = report ? 'onClickClose' : 'laterClose';
  if (typeof w[method] === 'function') plan.act = () => w[method]();
  return plan;
}

// Only permit the native "continue" callback of this fight's shop reminder.
// Generic OK / Cancel, revives, purchases and unrecognized prompts stop the runner.
export function confirmPlan(confirm, top, s) {
  const data = confirm?.confirmData;
  if (top?.name !== 'RogueFightWindow' || !top.win.isBoss || !s.startedFight ||
      s.startedFight !== top.win.fightId || data?.clickClose !== true ||
      data.content !== '当前可前往集市购买道具，是否先购买道具再挑战首领关？') return stop('遇到确认弹窗，请手动处理');
  const options = data.buttonArr, buttons = confirm.btnList;
  const matches = b => b?.label === '继续挑战';
  if (!Array.isArray(options) || !Array.isArray(buttons) || buttons.length !== options.length ||
      options.filter(matches).length !== 1 || buttons.filter(matches).length !== 1)
    return stop('无法确认首领挑战按钮');
  const i = options.findIndex(matches), callback = options[i], button = buttons[i];
  if (!matches(button) || !usable(button) || callback.thisObject !== top.win ||
      callback.callBack !== top.win.startbtnClick || typeof callback.callBack !== 'function' ||
      [confirm, data, callback, button, top.win, top.win.startBtn].some(payment))
    return stop('无法确认首领挑战按钮');
  return action('boss', [s.runNo, s.battleNo, s.startedFight], '跳过集市，继续挑战', confirm, 'btnClickHandler', { currentTarget: button });
}

// A Classic reward tile also has a texture hit-test listener which reads
// event.currentTarget. A bare tile.event('click') fails before the window
// listener runs. Use only the current window's own binding and live candidates.
function rewardBinding(w, row, i, chosen) {
  const tile = w.ShowItemList?.[i];
  if (!usable(tile) || tile.mouseEnabled === false || (tile.msg && tile.msg !== w.msg) ||
      typeof w.ShowSelectItemList !== 'function') return null;
  const shown = tile.Data;
  // The game redraws completed groups with the selected item's icon.
  if (shown && Number(shown.id) !== Number(row.id) && !chosen?.has?.(shown.id)) return null;
  const handlers = tile._events?.click ?? tile.eventDispatcher?._events?.click;
  const bound = (Array.isArray(handlers) ? handlers : [handlers]).filter(h =>
    h?.caller === w && h.method === w.ShowSelectItemList &&
    h.args?.[1] === row.subData && h.args?.[2] === i);
  if (bound.length !== 1) return null;
  const vo = bound[0].args[0], limit = Number(vo?.Pra2);
  return Number.isSafeInteger(limit) && limit > 0 && limit <= row.subData.length ? { vo, limit } : null;
}

export function describeRewards(w) {
  if (w.selectPanel?.visible) {
    const group = w.curSelectedGroupIndex;
    const picked = w.selectedDataDic?.getNumberKey?.(group)?.count ?? 0;
    return '奖励候选 · 第 ' + (group + 1) + ' 张 · 已选 ' + picked + '/' + (w.selectMaxNum ?? '?');
  }
  const rows = [];
  for (const [i, row] of (w.msg?.data ?? []).entries()) {
    if (row?.type !== 6) continue;
    const chosen = w.selectedDataDic?.getNumberKey?.(i);
    const binding = rewardBinding(w, row, i, chosen);
    rows.push('第 ' + (i + 1) + ' 张 ' + (binding ? (chosen?.count ?? 0) + '/' + binding.limit : '待同步'));
  }
  return '奖励总览 · ' + (rows.join('、') || '固定奖励');
}

function rewardOverview(w, key) {
  if (w.panel?.visible === false || w.onlyone) return wait('等待奖励列表切换');
  for (const [i, row] of w.msg.data.entries()) {
    if (row?.type !== 6) continue;
    if (!row.subData?.length || typeof w.selectedDataDic?.getNumberKey !== 'function')
      return wait('等待奖励组数据');
    const chosen = w.selectedDataDic.getNumberKey(i);
    const binding = rewardBinding(w, row, i, chosen);
    if (!binding) return wait('等待第 ' + (i + 1) + ' 张奖励卡绑定选项');
    const count = Number(chosen?.count ?? 0);
    if (!Number.isSafeInteger(count) || count < 0 || count > binding.limit)
      return stop('无法确认奖励组数量，请手动处理');
    if (count && row.subData.filter(item => chosen.has?.(item.id)).length !== count)
      return wait('等待奖励组选择同步');
    if (count < binding.limit)
      return action('reward', [...key, 'open', i, count], '展开待选奖励组 · 第 ' + (i + 1) + ' 张',
        w, 'ShowSelectItemList', binding.vo, row.subData, i);
  }
  if (!usable(w.sureBtn) || w.sureBtn.enabled !== true) return wait('等待领取奖励');
  return action('reward', [...key, 'send'], '领取奖励', w, 'confimSendSelect');
}

function reward(w, key, m, s) {
  if (!w.msg?.data?.length || !w.sureBtn) return wait('等候奖励列表');
  if (w.msg.loseData?.length) return stop('奖励会失去已有物品，请手动取舍');
  if (unsafeReward(w.msg) || w.curSelectItemDatas?.some?.(unsafeReward) ||
      w.ShowItemList?.some?.(payment) || w.SelectItemList?.some?.(payment))
    return stop('奖励涉及消耗或替换，请手动处理');
  // Native single-group and multiple-group panels use the same button with different callbacks.
  if (w.selectPanel?.visible === true) {
    if (!w.curSelectItemDatas?.length || w.panel?.visible === true) return wait('等待奖励候选列表');
    const n = Number(w.selectMaxNum), group = w.curSelectedGroupIndex;
    const row = w.msg.data[group];
    if (row?.type !== 6 || row.subData !== w.curSelectItemDatas ||
        typeof w.selectedDataDic?.getNumberKey !== 'function') return wait('等待奖励组与候选同步');
    const chosen = w.selectedDataDic.getNumberKey(group);
    const count = Number(chosen?.count ?? 0);
    if (!Number.isSafeInteger(n) || n < 1 || n > w.curSelectItemDatas.length ||
        !Number.isSafeInteger(count) || count < 0 || count > n) return stop('无法确认奖励数量');
    if (count < n) {
      if (count && typeof chosen?.has !== 'function') return stop('无法核对已选奖励');
      const items = w.curSelectItemDatas, selected = [], available = [];
      for (const [i, item] of items.entries()) {
        const ui = w.SelectItemList?.[i];
        if (!item?.id) continue;
        if (chosen?.has?.(item.id)) selected.push(item.id);
        else if (usable(ui) && ui.Selected !== true && (!ui.Data?.id || Number(ui.Data.id) === Number(item.id))) available.push(i);
      }
      if (selected.length !== count) return wait('等待已选奖励同步');
      if (!available.length) return wait('等候可选奖励');
      const draft=s.draft;
      const opening=draft && draft.run===s.runNo && draft.battle===s.battleNo &&
        draft.hero===Number(m.UserGameData?.myGeneral?.uGeneralId) && !Number(m.CurrenFightId);
      if (opening) {
        const groups=w.msg.data.filter(r=>r?.type===6 && r.subData?.length);
        if ([3,5].includes(groups.length)) draft.initial=groups.length;
        // Previous groups in one multi-pick panel are not in UserGameData
        // until the player confirms the whole panel.
        for (const [i,g] of w.msg.data.entries()) {
          if (i===group || g?.type!==6 || !Array.isArray(g.subData)) continue;
          const prior=w.selectedDataDic.getNumberKey(i);
          if (typeof prior?.has!=='function' || !prior.count) continue;
          const ids=g.subData.filter(r=>r?.id && prior.has(r.id)).map(r=>r.id);
          if (ids.length===prior.count) selected.push(...ids);
        }
      }
      const choice = selectOffer(m,s,items,available,selected,opening?'opening':'reward');
      if (choice.stop) return stop(choice.stop);
      const i = choice.index;
      return action('reward', [...key, group, count, i, items[i].id], '选择奖励 ' + (count + 1) + '/' + n +
        (choice.reason ? ' · ' + choice.reason : ''), w, 'clickSelectGroupItem', items[i]);
    }
    if (row.subData.filter(item => chosen?.has?.(item.id)).length !== n)
      return wait('等待已选奖励同步');
    if (!usable(w.sureBtn) || w.sureBtn.enabled !== true) return wait('等待确认奖励');
    return action('reward', [...key, group, 'finish'], '确认本组奖励', w, w.onlyone ? 'confimSendSelect' : 'confimSelectItems');
  }
  return rewardOverview(w, key);
}

export const settlements = new Set(['RogueZhanJiWindow', 'GameResultWindow', 'GameZhanJiWindow']);
export const supported = [...settlements, 'JudgeSkillWindow', 'ShouQiKaAskWindow', 'WuGuFengDengWindow', 'SelectCardWindow', 'MultipleChoiceWindow', 'RogueComChangeWindow', 'RogueSelectGeneralWindow', 'RogueDiffcultySelectWindow', 'RogueDesperateSelectWindow',
  'RogueFightWindow', 'RogueCampSelectWindow', 'RogueAdventureSelectWindow', 'RogueAwardSelectWindow',
  'RogueChapterStoryWindow', 'RogueScriptWindow', 'RogueSelectMultipleLinesWindow', 'RogueMultipleLinesWindow'];

export function windowPlan(ctx, { name, win: w }, m, s, stage) {
  if (w.loading || w.closeing || w.isClosing || w.alpha === 0) return wait('等待窗口动画');
  if (settlements.has(name)) return settlement(name, w, s, stage);
  if ([w, w.msg, w.sureBtn, w.enterBtn, w.startBtn].some(payment)) return stop('操作涉及消耗，请手动处理');
  const key = [s.runNo, identity(s, w.msg || w.data || w), w.msg?.eventId];
  switch (name) {
    case 'RogueSelectGeneralWindow': return generalWindow(ctx, w, m, s);
    case 'RogueDiffcultySelectWindow': case 'RogueDesperateSelectWindow': return difficultyWindow(w, name, m, s);
    case 'RogueScriptWindow':
      return w.isComplete && w.tipsText?.visible ? action('story', key, '关闭剧本序章', w, 'Close') : wait('等待剧本序章');
    case 'RogueChapterStoryWindow':
      if (!w.descStrs?.length || !w.descStrIndex) return wait('等待章节剧情');
      return action('story', [...key, w.descStrIndex, w.descTxtIndex >= (w.descStrs[w.descStrIndex - 1] || '').length],
        '推进章节剧情', w, 'OnBgBackClick');
    case 'RogueSelectMultipleLinesWindow': {
      const rows = w.chapterVos?.filter(row => row.UniqueID > 0);
      if (!rows?.length || !w.data || w.itemSpr?.alpha === 0 || w.enterBtnSpr?.alpha === 0) return wait('等待章节分支');
      const chapter = choose(rows, s.config.chapters, row => [row.UniqueID, row.CityName]) || rows[0];
      if (w.nowSelectId !== chapter.UniqueID)
        return action('chapter', [...key, 'select'], '选择章节 #' + chapter.UniqueID, w, 'itemClick', chapter.UniqueID);
      return usable(w.enterBtn) ? action('chapter', [...key, 'enter'], '进入章节', w, 'enterBtnClick') : wait('等待章节确认');
    }
    case 'RogueMultipleLinesWindow':
      return w.chapterVo?.UniqueID && w.data && usable(w.enterBtn)
        ? action('chapter', key, '进入已选章节', w, 'onClickEnter') : wait('等待章节信息');
    case 'RogueFightWindow': {
      if (!w.fightId || !usable(w.startBtn) || w.isBoss && m.BossCanFight !== true) return wait('等待可挑战状态');
      const plan = action('fight', [s.runNo, s.battleNo, w.fightId], '开始战斗 #' + w.fightId, w, 'checkStart');
      if (plan.act) {
        const start = plan.act;
        plan.act = () => { s.startedFight = w.fightId; s.fightManager = m; start(); };
      }
      return plan;
    }
    case 'RogueCampSelectWindow': {
      if (w.msg?.loseData?.length) return stop('营地存在损失项，请手动选择');
      if (unsafeReward(w.msg)) return stop('营地需要消耗或替换，请手动选择');
      const items = w.msg?.data;
      if (!Array.isArray(items)) return wait('等待营地奖励');
      const available = [];
      for (const [i,item] of items.entries()) {
        const ui = w.ShowItemList?.[i];
        if (item?.id && usable(ui) && !payment(ui) && Number(ui.Data?.id)===Number(item.id)) available.push(i);
      }
      if (w.curSelectItemData) {
        if (!available.some(i => items[i] === w.curSelectItemData) || unsafeReward(w.curSelectItemData))
          return stop('营地选项未核实，请手动处理');
        if (!usable(w.sureBtn) || w.sureBtn.enabled !== true) return wait('等待营地确认');
        return action('camp', [...key, 'confirm', w.curSelectItemData.id], '确认营地奖励', w, 'sureBtnClick');
      }
      if (!available.length) return wait('等待营地奖励');
      const choice = selectOffer(m,s,items,available,[],'camp');
      if (choice.stop) return stop(choice.stop);
      const row=items[choice.index];
      return action('camp', [...key, choice.index,row.id], '选择营地奖励' + (choice.reason ? ' · ' + choice.reason : ''), w, 'ClickHandler', row);
    }
    case 'RogueAwardSelectWindow': return reward(w, key, m, s);
    case 'RogueAdventureSelectWindow': {
      if (!w.showItemList?.length) return wait('等待奇遇选项');
      if (unsafeReward(w.msg)) return stop('奇遇涉及消耗或替换，请手动处理');
      const free = w.showItemList.filter(item => !unsafeReward(item) && !payment(item.btn) &&
        !w.vo?.OptionData?.some?.(row => Number(row?.effect) === Number(item.id) && payment(row)) &&
        usable(item) && usable(item.btn) && !item.bg?.Gray &&
        item.id > 0 && String(item.effectValue?.text).trim() === '免费');
      const choice = selectCapture(w,m,s,free);
      if (choice?.stop) return stop(choice.stop);
      if (choice) return action('adventure', [...key,choice.item.id], '收妖 · '+choice.reason, choice.item, 'clickConfirmBtn');
      const item = free[0];
      return item ? action('adventure', key, '选择免费奇遇', item, 'clickConfirmBtn') : stop('无明确免费选项，请手动处理奇遇');
    }
    default: return stop('需要手动处理窗口 · ' + name);
  }
}
