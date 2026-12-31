import { read } from '../../shared/safe-read.js';
import { cachedNativeWindow } from '../../shared/window-cache.js';
import { isNativeNodeVisibleOnStage as shown } from '../../shared/native-tree.js';
import { readActivityStats } from './stats.js';

const stageOf = ctx => (ctx.window.Laya ?? ctx.window.laya)?.stage;
const active = node => !!node && !node.destroyed && !node.isClosing && node.visible !== false && node.alpha !== 0;
const child = win => win?.viewStack?.displayedChild ?? win?.viewStack?.selectedChild;
const sceneName = scene => scene?.SceneName || scene?.sceneName || scene?.name;
const normalize = text => String(text || '').replace(/\s/g, '').replace(/[·＊]/g, '*').toLowerCase();
const fail = message => { throw new Error(message); };
const find = (root, predicate, limit = 1800) => {
  const queue = [root];
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i];
    if (!active(node)) continue;
    if (predicate(node)) return node;
    if (Array.isArray(node._children)) queue.push(...node._children.slice(0, limit - queue.length));
  }
};
function windowOf(ctx, name) {
  const stage = stageOf(ctx);
  const win = cachedNativeWindow(ctx.game.getDispatcher(), name) ??
    find(stage, n => n.name === name || n._className_ === name);
  return active(win) && shown(win, stage) ? win : null;
}
function unobstructed(ctx, win) {
  const layer = stageOf(ctx)?.getChildByName?.('WindowLayer') ?? win?.parent;
  const windows = layer?._children?.filter(active) || [];
  return win ? active(win) && (!windows.includes(win) || windows.at(-1) === win) : !windows.length;
}
const windows = {
  skins: ['SkinWindow', 2], level: ['TaskWindow', 2, 1], beans: ['RankWindow', 40, 40],
  rank: ['UserInfoWindow', '', 0], wins: ['MyGuildWindow'],
};
function open(ctx, kind) {
  const [name, ...args] = windows[kind];
  const dispatcher = ctx.game.getDispatcher();
  if (typeof dispatcher?.ShowWindowAfterCloseOther !== 'function' || typeof ctx.game.getClass(name) !== 'function') {
    fail('当前客户端没有可用的活动入口，请手动打开后截图。');
  }
  dispatcher.ShowWindowAfterCloseOther(name, null, ...args);
}

// 只接受固定活动类型和纯文本参数。帖子不能指定类名、方法、坐标或任意游戏操作。
export function parsePlan(raw) {
  if (!raw || raw.length > 2048) return;
  const p = read(() => JSON.parse(raw));
  if (!p || !['skins','beans','level','rank','wins','jiange'].includes(p.kind)) return;
  if (!Array.isArray(p.terms) || p.terms.length > 24 || p.terms.some(term =>
    typeof term !== 'string' || !/^[\u3400-\u9fff]{2,12}\*[A-Za-z\u3400-\u9fff]{1,16}$/.test(term))) return;
  if ((p.kind === 'skins') !== !!p.terms.length || typeof p.shout !== 'string' ||
      p.shout.length > 32 || !['any','guild','public','either'].includes(p.channel)) return;
  if (typeof p.period !== 'string' || p.period && !/^\d{4}-(?:S\d{1,2}|\d{2})$/.test(p.period)) return;
  if (p.guild === true && (!['level','beans','wins','jiange','rank'].includes(p.kind) ||
      p.channel === 'public' || !/^(?=.*[\u3400-\u9fff])[\u3400-\u9fffA-Za-z0-9]{2,16}$/.test(p.shout))) return;
  return { kind:p.kind, terms:[...new Set(p.terms)], shout:p.shout, channel:p.channel, period:p.period, guild:p.guild === true };
}

const chatOf = ctx => {
  const scene = ctx.game.getScene();
  return scene?.chatViewUI ?? scene?.roomListView?.chatViewUI;
};

function chatPresent(ctx, name, plan) {
  if (!plan.shout) return true;
  const chat = chatOf(ctx);
  if (!shown(chat, stageOf(ctx))) return false;
  return !!find(chat.msgContainer ?? chat, n => {
    const data = n.chatData;
    if (!data || data.SpokerMan !== name || data.chatMsg?.trim() !== plan.shout || !active(n.htmlTxt)) return false;
    const channel = data.ChannelNum;
    if (plan.channel === 'guild' && channel !== 2 || plan.channel === 'public' && channel !== 0 ||
        plan.channel === 'either' && ![0, 2].includes(channel)) return false;
    const box = chat.msgContainer;
    if (box?.height > 0 && Number.isFinite(n.y)) {
      const y = n.y - (box.vScrollBar?.value ?? box.scrollRect?.y ?? 0);
      if (y < 0 || y + n.height > box.height) return false;
    }
    return shown(n, chat);
  }, 600);
}

// 只使用原生公会页签与原生发送按钮的处理流程。频道 0 会走诏令，绝不回退。
async function guildShout(ctx, plan, account, io, task, valid) {
  const chat = chatOf(ctx), stage = stageOf(ctx), tab = chat?.guidChatBtn, input = chat?.chatInput;
  const guild = ctx.game.getSelf()?.GuildID;
  const clear = () => input?.text === '' && !chat.shareuiparm && !chat.shareTxt && !input.focus;
  const ready = () => valid() && ctx.game.getSelf()?.GuildID === guild && chatOf(ctx) === chat &&
    shown(chat, stage) && shown(tab, stage) && !tab.disabled && tab.mouseEnabled !== false && String(tab.name) === '2';
  if (!(guild > 0) || !chat || !tab || !ready() || !clear()) fail('请确认已加入公会、聊天已展开且没有未发草稿。未自动喊话。');
  const selected = () => ready() && chat.currentShowChanel === 2 && tab.selected === true &&
    !chat.IsAllChannel && !chat.IsSysChannel && !chat.DisableViwerTalk && !chat.IsChatInputDisabled &&
    chat.chatInput === input && shown(input, stage) && input.mouseEnabled !== false && input.editable !== false;
  if (!selected()) {
    if (typeof chat.selectChatChanel !== 'function') fail('无法切换公会频道，未发送。');
    chat.selectChatChanel(tab);
  }
  if (!await task.wait(selected, 1800)) fail('无法确认公会频道，未发送。');
  task.check();
  if (chatPresent(ctx, account.nickname, plan)) return;
  if (!selected() || !clear() || typeof chat.sendHandler !== 'function' ||
      chat.maxChars > 0 && plan.shout.length > chat.maxChars) fail('请检查公会发言权限、草稿和口令长度。');
  const key = [account.id, guild, plan.shout].join('/');
  for (const [k, at] of io.guildAttempts) if (Date.now() - at >= 60000) io.guildAttempts.delete(k);
  if (io.guildAttempts.has(key)) fail('刚刚已尝试公会喊话，未重复发送。请检查聊天记录。');
  try {
    input.text = plan.shout;
    task.check();
    if (!selected() || input.text !== plan.shout || chat.shareuiparm || chat.shareTxt) fail('聊天状态变化，未发送。');
    io.guildAttempts.set(key, Date.now());
    chat.sendHandler();
  } finally {
    if (input.text === plan.shout) input.text = '';
  }
}

// 在原生搜索结果中核对永久库存和真正显示的数量，不能把试用、本地预览或未加载当作持有。
export function skinResult(view, term) {
  if (view.searchView.text !== term || !active(view.skinPanel)) return;
  const groups = view.panelItem ?? [];
  const rows = groups.flatMap(group => group.skinVos ?? []).filter(row => !row.isGeneral);
  if (rows.length !== 1) return;
  const vo = rows[0].skinBaseVo;
  if (!vo || vo.olOriginal || !vo.skinID) return;
  const name = normalize(vo.skinname), target = normalize(term);
  if (name !== target && name !== target.split('*')[0]) return;
  const card = groups.flatMap(group => group.items ?? []).find(node =>
    active(node) && node.baseData?.skinBaseVo === vo && node.Drawed !== false);
  if (!card) return;
  const inventory = view.gsm?.GetSkinListBySkinID?.(vo.skinID);
  if (!Array.isArray(inventory)) return;
  const permanent = inventory.find(item => item?.baseInfo?.isForeverProp === true && Number(item.Count) > 0);
  if (!permanent) {
    if (inventory.some(item => !Number.isSafeInteger(Number(item?.Count)) || Number(item.Count) > 0 &&
        item.baseInfo?.isForeverProp !== false)) return;
    if (card.isTry || card.skinPer?.visible) return '试用中';
    if (Number(card.skinNum?.text) === 0) return '未拥有';
    return;
  }
  if (card.isTry || card.skinPer?.visible || !active(card.skinNum) || !Number.isSafeInteger(Number(permanent.Count)) ||
      Number(card.skinNum.text) !== Number(permanent.Count) || !active(card.iconTet) || !card.iconTet.source) return;
  return '持有';
}

async function skins(ctx, plan, task) {
  const { progress, wait, shot, check } = task;
  const get = () => {
    const win = windowOf(ctx, 'SkinWindow');
    const view = win?.searchView ? win : child(win);
    return win && unobstructed(ctx, win) && active(view) && view.searchView?.event && view.gsm ? view : null;
  };
  const existing = windowOf(ctx, 'SkinWindow');
  if (!existing) open(ctx, 'skins');
  else if (!existing.searchView && existing.tabGroup && existing.selectIdx !== 2 && unobstructed(ctx, existing)) {
    existing.tabGroup.SelectedValue = 2;
  }
  const view = await wait(get);
  if (!view) fail('请打开皮肤管理的「皮肤」页，关闭遮挡后重试。');
  const ready = await wait(() => ctx.native.manager('GameGoodsManager', 'DbsCcMovegoodsRep',
    m => typeof m.selfBagFinished === 'boolean')?.selfBagFinished === true);
  if (!ready) fail('背包还未加载完成，请打开背包后重试。');
  const search = view.searchView, original = search.text || '';
  check();
  const input = text => {
    search.text = text;
    search.event(search.constructor.SEARCH || 'search', text);
  };
  let last, count = 0;
  const skipped = [];
  try {
    for (const term of plan.terms) {
      check();
      if (get() !== view || last && search.text !== last) fail('皮肤页面或搜索已改变，已停止自动截图。');
      progress('正在核对 ' + term);
      last = term;
      input(term);
      const inspect = () => {
        if (get() !== view || search.text !== term) fail('皮肤页面或搜索已改变，已停止自动截图。');
        return skinResult(view, term);
      };
      const result = await wait(inspect, 3200);
      if (result !== '持有') { skipped.push(term + '（' + (result || '未能确认') + '）'); continue; }
      await shot(term, () => inspect() === '持有');
      count++;
    }
  } finally {
    if (!ctx.scope?.closed && task.sameAccount() && get() === view && last && search.text === last) input(original);
  }
  return '已添加 ' + count + ' 张皮肤截图。' + (skipped.length ? '跳过 ' + skipped.join('、') : '');
}

async function openScene(ctx, kind, task) {
  const scene = ctx.game.getScene();
  const guild = kind === 'wins';
  const ready = () => {
    const current = ctx.game.getScene();
    return (guild ? current?.guildWarInfoView : current?.teamListView?.modeId === 39) && current;
  };
  if (ready()) return ready();
  if (ctx.game.getSelf()?.IsMatching || read(() => ctx.game.getClass('GameContext').IsMatching === true)) {
    fail('当前正在匹配，请结束后再试。');
  }
  if (!['HallScene','ModeScene','ActivityModeScene'].includes(sceneName(scene))) fail('请先回到大厅再打开活动模式。');
  if (guild) {
    if (!ctx.game.getSelf()?.GuildID) fail('当前角色没有可核实的公会。');
    if (!windowOf(ctx, 'MyGuildWindow')) open(ctx, 'wins');
    const win = await task.wait(() => {
      const w = windowOf(ctx, 'MyGuildWindow');
      return w && active(w.matchBtn) && !w.matchBtn.disabled && unobstructed(ctx, w) && w;
    });
    if (!win?.matchBtnClick) fail('未找到公会战入口，请手动进入公会战后重试。');
    win.matchBtnClick();
  } else {
    const handlers = ctx.game.getDispatcher()?._events?.SWITCH_SCENE;
    const manager = [ctx.game.getClass('SceneManager'), ...[handlers].flat().map(h => h?.caller)]
      .find(v => typeof v?.SwitchSceneByModeId === 'function');
    if (!manager) fail('未找到剑阁组队入口，请手动进入后重试。');
    manager.SwitchSceneByModeId(39, 3);
  }
  return await task.wait(ready, 10000) || fail('活动模式未打开，请检查开放时间和游戏提示。');
}

async function preparePage(ctx, kind, task, account, period) {
  if (kind === 'wins' || kind === 'jiange') {
    const scene = await openScene(ctx, kind, task);
    if (kind === 'jiange') return () => ctx.game.getScene() === scene && unobstructed(ctx) &&
      scene.teamListView?.modeId === 39 && scene.teamListView.seatList?.some(seat => {
        const view = seat.UserShow || seat.userShow;
        return shown(view, stageOf(ctx)) && view.userData?.NickNameForLocal === account.nickname;
      });
    let changed = false;
    return () => {
      const rank = scene.friendRankView, info = scene.guildWarInfoView, m = scene.gmManager;
      if (ctx.game.getScene() !== scene || !unobstructed(ctx) || !shown(info, stageOf(ctx)) ||
          !shown(rank, stageOf(ctx)) || !Array.isArray(m.UserRankDatas) || !(rank.pageCtn > 0)) return false;
      const index = m.UserRankDatas.findIndex(row => row.userName === account.nickname && row.winNum === m.WinNum);
      if (index < 0) return false;
      const page = Math.floor(index / rank.pageCtn);
      if (rank.curPage !== page && !changed && page < rank.maxPage) {
        changed = true;
        rank.curPage = page;
        rank.UpdateContent();
        return false;
      }
      return rank.curPage === page && rank.itemList?.some(row => active(row) && row.nameTxt?.text === account.nickname &&
        Number(row.rankNameTxt?.text) === m.WinNum) && /^(?:胜场[：:]?\d+|\d+胜)$/.test(info.selfWinNumTxt?.text?.replace(/\s/g, ''));
    };
  }
  const name = windows[kind][0];
  if (!windowOf(ctx, name)) open(ctx, kind);
  const win = await task.wait(() => windowOf(ctx, name));
  if (!win) fail('未能打开对应窗口，请回到大厅再试。');
  if (kind === 'rank' && win.nickName === account.nickname && win.selectIdx !== 0 && win.tabGroup) {
    win.tabGroup.SelectedValue = 0;
  }
  let switched = false;
  return () => {
    if (windowOf(ctx, name) !== win || !unobstructed(ctx, win)) return false;
    const view = child(win);
    if (kind === 'beans') {
      if (win.selectType !== 40 && !switched && win.typeGroup?.GetButtonByValue?.(40)?.visible) {
        switched = true;
        win.typeGroup.SelectedValue = 40;
        return false;
      }
      const row = win.selfRankItem;
      return win.selectType === 40 && [40,42].includes(win.serverType) && active(row) && row.isSelf &&
        row.serverType === win.serverType && row.rankVal?.nickname === account.nickname;
    }
    if (!active(view)) return false;
    if (kind === 'level') {
      // TaskDailyView 的等级来自军典积分。第 5 页使用独立的节约令积分。
      if (win.selectIdx !== 2 || view.selectId !== 1) {
        if (!switched) {
          switched = true;
          if (win.selectIdx !== 2) win.tabGroup.SelectedValue = 2;
          else if (view.tabGroup) view.tabGroup.SelectedValue = 1;
        }
        return false;
      }
      return active(view.proView) && active(view.scoreTxt) && !!view.scoreTxt.text &&
        String(view.scoreTxt.text) === readActivityStats(ctx, 'level').value;
    }
    if (win.nickName !== account.nickname || win.selectIdx !== 0 || !view.userData?.IsSelf) return false;
    // 顶部段位徽章也出现在“风格”页。用原生入口切到下方“数据 → 排位”。
    if (!switched) {
      if (typeof view.ShowPwData !== 'function') fail('无法切到个人信息的数据页，请手动打开数据 → 排位。');
      switched = true;
      view.ShowPwData();
      return false;
    }
    const data = child(view), history = data?.tRankUI;
    if (view.viewStack?.selectedIndex !== 1 || data?.tabGroup?.SelectedValue !== 0 ||
        !data.userData?.IsSelf || !shown(history, stageOf(ctx))) return false;
    if (history.page < history.maxPage && typeof history.clickNext === 'function') {
      history.clickNext();
      return false;
    }
    const card = history.tRankUIs?.at(-1);
    if (!card || !shown(card, stageOf(ctx)) || history.page !== history.maxPage ||
        !card.nameTex?.texture || !card.flag?.texture || !card.winTxt?.text || !card.winRateTxt?.text) return false;
    const model = ctx.native.manager('TianTiManager','ClientTTLevelAwardRep', m => m.NewTTrankData?.ttrankType === 7);
    const cycle = model?.NewParWeiOriData?.curCycData;
    const level = cycle?.curRecord?.curLevel;
    if (!cycle || card.data !== cycle.curRecord || Number(history.sessionlist?.at(-1)) !== cycle.roundId ||
        card.sessionTxt?.text !== period) return false;
    return view.dataViewTab === 0 && active(view.newPaiWeiSp) && view.newPaiWeiSp.nameTex?.texture &&
      level?.level > 0 && view.userData.NewHappyTTRankDataLevel === level.level && view.userData.NewHappyTTRankDataStar === level.star;
  };
}

// 只轮询当前页面的就绪条件，连续两次一致才截图。每次读剪贴板确认后才能切换下一张。
export async function collectProof(ctx, plan, io) {
  const account = { ...ctx.native.account() }, start = ctx.game.getScene();
  if (!account?.id || !account.nickname || !start || !stageOf(ctx)) fail('请登录游戏并回到大厅。');
  const sameAccount = () => {
    const now = ctx.native.account();
    return now?.id === account.id && now.nickname === account.nickname;
  };
  const check = () => {
    io.guard();
    if (!sameAccount() || ctx.game.isInGame() || ctx.game.isReplay() || read(() => ctx.game.getClass('GameContext').IsViewerOrReplay()) ||
        ctx.window.document.hidden) fail('账号或游戏状态已变化，已停止自动截图。');
    if (!['wins','jiange'].includes(plan.kind) && ctx.game.getScene() !== start) fail('当前界面已切换，已停止自动截图。');
  };
  const wait = async (readState, timeout = 6200) => {
    let prior;
    const end = Date.now() + timeout;
    do {
      check();
      const value = readState();
      if (value && value === prior) return value;
      prior = value;
      await new Promise(resolve => ctx.window.setTimeout(resolve, 120));
    } while (Date.now() < end);
    check();
  };
  const shot = async (term, valid) => {
    check();
    if (plan.shout && !chatPresent(ctx, account.nickname, plan)) {
      if (plan.guild) {
        io.progress('正在核实公会频道…');
        await guildShout(ctx, plan, account, io, task, valid);
        check();
        io.progress('等待本人公会口令显示…');
      } else io.progress('请在指定频道发送「' + plan.shout + '」并保持可见，正在等待本人喊话…');
      if (!await wait(() => valid() && chatPresent(ctx, account.nickname, plan), plan.guild ? 6500 : 45000)) {
        fail('未核实本人喊话和活动画面，请核对频道并手动截图。');
      }
    }
    check();
    if (!valid() || !chatPresent(ctx, account.nickname, plan)) fail('画面已变化，未截图。');
    await io.frame(term, account);
    check();
  };
  const task = { check, wait, shot, sameAccount, progress:io.progress };
  check();
  if (plan.kind === 'skins') return skins(ctx, plan, task);
  const ready = await preparePage(ctx, plan.kind, task, account, plan.period);
  const valid = () => {
    if (!ready()) return false;
    if (plan.kind === 'jiange') return true;
    const stats = readActivityStats(ctx, plan.kind);
    if (plan.period && stats.period && stats.period !== plan.period) fail('游戏期次与原帖不同，未截图。');
    return !!stats.value && (!plan.period || stats.period === plan.period);
  };
  if (!await wait(valid)) fail('未能核实活动界面和本人成绩，请核对后手动截图。');
  await shot('', valid);
  return '已添加活动截图，请核对原图和回帖内容。';
}
