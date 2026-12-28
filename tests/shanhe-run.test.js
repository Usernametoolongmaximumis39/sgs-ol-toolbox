import test from 'node:test';
import assert from 'node:assert/strict';
import { mixedRewardFixture } from '../tools/shanhe-reward-fixture.js';
import { ResourceScope } from '../src/core/resources.js';
import { describe } from '../src/shared/shanhe-run/native.js';
import { createRunner, options } from '../src/shared/shanhe-run/controller.js';

function fixture(t) {
  let now = 0, tick, user = 17;
  const scope = new ResourceScope(), stage = {}, calls = [], windows = new Map(), cities = new Map();
  const record = name => () => calls.push(name);
  const router = { SwitchSceneByModeId(...args) { calls.push(args.join('/')); } };
  const layer = { HideConfirmWin() {} }, wm = { WindowInstanceDict: windows };
  const dispatcher = { _events: { OPEN_WINDOW: { caller: wm }, SWITCH_SCENE: { caller: router }, SHOW_COMFIRM_TIPS_EVENT: { caller: layer } } };
  const proxy = { ConnectedSucess1: true, ConnId: 100, _events: {} };
  const context = { IsPveRoguelike: true, IsPvpRoguelike: false };
  const m = { SeasonVo: { seasonId: 6 }, CommonData: { power: 3 }, NowDiffType: 0, NowDiffId: 1,
    IsRogueLikeDiffOpen: id => id >= 1 && id <= 4, ChapterData: { locations: [], chapterId: 1, day: 1 } };
  const scene = { parent: stage, SceneName: 'RogueLikeBigMapScene', PveMgr: m, startBtn: {}, joinBtnClick: record('start'),
    cityView: { GetCityItemById: id => cities.get(id) } };
  const ctx = { scope, window: { Laya: { stage }, GameContext: context,
      setInterval(fn) { tick = fn; return 1; }, clearInterval() { tick = undefined; } },
    game: { getScene: () => scene, getDispatcher: () => dispatcher, getServerProxy: () => proxy,
      getSelf: () => ({ ClientId: user }), getClass: () => null } };
  const runner = createRunner(ctx, { now: () => now });
  t.after(() => scope.dispose());
  function poll(ms = 0) { now += ms; tick?.(); }
  function step() { poll(); poll(1000); }
  function show(name, data = {}) {
    windows.clear();
    if (!name) return;
    const w = { parent: stage, ...data };
    windows.set(name, w);
    return w;
  }
  function hero(id, name) {
    return { GeneralID: id, Card: { CardName: name }, CanSwap: true, changeGeneralBtn: {}, changeGeneralEvent: record('swap' + id) };
  }
  function generals(...generalUis) {
    return show('RogueSelectGeneralWindow', { diffId: 1, generalUis, sureBtn: { enabled: true },
      onClickGeneralCard(ui) { calls.push('pick' + ui.GeneralID); this.curSelectGeneralCard = ui; },
      sureBtnClick: record('confirm') });
  }
  function city(location, type, boss = false) {
    m.ChapterData.locations.push({ location, event: location + 50 });
    cities.set(location, { parent: scene, HasEvent: true, EventType: type, IsBoss: boss, OnClickCity: record('city' + location) });
  }
  function battle() {
    show(); scene.SceneName = 'RogueLikeGameScene';
    const seat = { General: {}, IsSelf: true, IsAiControl: false, PlayerInfo: { ClientId: 17 } };
    scene.SelfSeatUi = { seat };
    scene.gameToolbar = { trusteeshipBtn: {}, seat, onTrusteeshipClick: record('trust') };
    return seat;
  }
  function result() {
    return show('GameResultWindow', { gameResult: { SelfResult: { isWin: () => true } }, laterClose: record('result') });
  }
  function score() {
    const w = show('RogueZhanJiWindow', { resultData: { bWin: false }, isChangeScene: true, closeNewBtn: {},
      onClickClose: record('score') });
    w.mulEndingView = { resultData: w.resultData, parent: w, callback() {}, closeBtn: { enabled: true },
      closeView() { calls.push('ending'); this.visible = false; } };
    return w;
  }
  return { scope, ctx, runner, poll, step, show, scene, stage, layer, proxy, m, cities, context, calls, wm, windows,
    hero, generals, city, battle, result, score, start: runner.start, snap: runner.snapshot, oldTimer: () => tick,
    account: id => { user = id; }, stock: n => { proxy._events.ClientUserDataCounterNtf = { caller: { GetGoodsNumByFourID: id => id === 1004 ? n : 0 } }; } };
}

test('Classic without GameContext checks native map and routes clicks through the owner of a flat texture', t => {
  for (const invalid of ['none', 'replay', 'disabled', 'pvp', 'missing', 'battle']) {
    const h = fixture(t);
    delete h.ctx.window.GameContext;
    h.scene.startBtn = { enabled: true, mouseEnabled: true, background: { mouseEnabled: false, renderVisible: true } };
    if (invalid === 'replay') h.ctx.game.isReplay = () => true;
    if (invalid === 'disabled') h.scene.startBtn.enabled = false;
    if (invalid === 'pvp') h.scene.IsPvpRoguelike = true;
    if (invalid === 'missing') delete h.m.SeasonVo;
    if (invalid === 'battle') h.battle();
    h.start({ difficulty: -1 });
    h.step();
    assert.deepEqual(h.calls, invalid === 'none' ? ['start'] : []);
  }
});

test('Classic hard 1 handles the chapter animation, redraw countdown and skill judgment without clicks', t => {
  const h = fixture(t);
  delete h.ctx.window.GameContext;
  h.m.NowDiffId = 11;
  h.m.UserGameData = { myGeneral: { uGeneralId: 12 } };
  h.m.ChapterData.curEventData = { eventId: 4084, eventType: 3 };
  h.scene.SceneName = 'RogueSmallMapScene';
  h.show('RogueComChangeWindow'); h.start({ difficulty: -1 }); h.step();
  h.show('RogueFightWindow', { fightId: 4084, startBtn: {}, checkStart: () => h.calls.push('fight') }); h.step();
  const seat = h.battle();
  h.m.CurrenFightId = 4084;
  h.show('ShouQiKaAskWindow'); h.step(); h.poll(15000); h.poll(15000);
  assert.deepEqual(h.calls, ['fight']);
  h.show(); h.step(); seat.InActiveState = true; h.step();
  h.show('JudgeSkillWindow'); h.step(); h.show(); h.step();
  assert.equal(h.snap().running, true);
  h.result(); h.step(); h.step(); h.show(); h.scene.SceneName = 'RogueSmallMapScene'; h.step();
  h.poll(4000); // Empty map during the final-score grace period.
  assert.equal(h.snap().battles, 1);
  assert.equal(h.snap().running, false);
  assert.deepEqual(h.calls, ['fight', 'result']);
});

test('rank five wins before ordered preferences, never spending a refresh on a lower rank', t => {
  for (const [grades, heroes, winner] of [
    [[0,4,4], [], 2], [[0,4,4], ['甲','丙'], 3], [[0,4,4], ['甲'], 2], [[3,2,1], ['丙','甲'], 3],
  ]) {
    const h = fixture(t); h.stock(2);
    const win = h.generals(h.hero(1, '甲'), h.hero(2, '乙'), h.hero(3, '丙'));
    win.getGeneralRank = id => grades[id - 1];
    h.start({ heroes }); h.step(); h.step();
    assert.deepEqual(h.calls, ['pick' + winner, 'confirm']);
  }
});

function combat(t, ids, purpose = 'deal', min = 1) {
  const h = fixture(t), me = h.battle(), ui = h.scene.SelfSeatUi;
  Object.assign(me, { InActiveState: purpose === 'deal', Index: 0, Figure: 1, Hp: 3, MaxHp: 4 });
  const sel = { SelectedCount: 0, SelectCountMin: min, SelectCountMax: min };
  const ctx = { Purpose: purpose, CardSelector: sel };
  const cards = ids.map((id, i) => ({ Activated: true, Card: { CardId: i + 20, FirstSkillId: id } }));
  const ok = { name: 'btnOK', enabled: false }, end = { name: 'btnDiscard', enabled: true };
  ui.buttonBar = { btns: [ok, end, { name: 'btnCancel', enabled: true }], Button_Click(b) { h.calls.push(b.name); } };
  const target = (n, team, hp) => ({ Activated: true, seat: { Index: n, Figure: team, Hp: hp },
    seatClickHandler() { this.seat.Selected = true; ok.enabled = true; ui.SelectSeatContext.SelectComplete = true; h.calls.push('target' + n); } });
  h.scene.seatContainer = { seatUIs: [ui, target(1, 2, 1), target(2, 3, 4), target(3, 3, 2)] };
  ui.cardContainer = { SelectContext: ctx, cardUis: cards, CardUI_Click({ Card: c }) {
    h.calls.push(c.FirstSkillId); c.Selected = true; sel.SelectedCount++; sel.FirstSelectedCard ??= c;
    if (purpose === 'deal' && c.FirstSkillId === 1) ui.SelectSeatContext = { Card: c, SelectComplete: false };
    else ok.enabled = sel.SelectedCount === min;
  } };
  return { ...h, toolContext:h.ctx, ui, cards, me, ctx, sel };
}

test('local turn selects a valid enemy before confirming, never toggles AI, no duplicate submission', t => {
  const h = combat(t, [1,2]); h.start();
  for (let i = 0; i < 6; i++) h.step();
  assert.deepEqual(h.calls, [1, 'target3', 'btnOK']);
  assert.equal(h.snap().moves, 3);
  h.me.IsDead = true; h.me.IsAiControl = false; h.step();
  const result = h.result(); result.gameResult.SelfResult = { isLose: () => true };
  h.step(); h.step(); h.show(); h.poll(4500);
  assert.equal(h.snap().result, '失败'); assert.equal(h.snap().battles, 1);
  assert.equal(h.snap().running, false); assert.equal(h.calls.at(-1), 'result');
});
test('prioritize healing and draw, finish an empty play, decline optional skills and defend with dodge', t => {
  for (const [ids, purpose, expected] of [
    [[1,7,3], 'deal', [3, 'btnOK']], [[1,7], 'deal', [7, 'btnOK']], [[2], 'deal', ['btnDiscard']],
    [[2], 'response', [2, 'btnOK']], [[13], 'response', ['btnCancel']],
  ]) {
    const h = combat(t, ids, purpose); h.start(); h.step(); h.step(); h.step();
    assert.deepEqual(h.calls, expected);
  }
});
test('discard the requested number and keep defensive cards', t => {
  const h = combat(t, [3,1,8,2], 'discard', 2);
  for (const b of h.ui.buttonBar.btns) b.enabled = false;
  h.start();
  h.step(); h.step(); h.step(); h.step();
  assert.deepEqual(h.calls, [8,1,'btnOK']);
});
test('stale target contexts and an active ally cannot authorize an attack', t => {
  const h = combat(t, [1]); h.start(); h.step();
  h.scene.seatContainer.selectContext = {};
  h.step(); h.step(); assert.deepEqual(h.calls, [1]);
  delete h.scene.seatContainer.selectContext;
  h.scene.seatContainer.seatUIs[1].seat.Selected = true; h.ui.buttonBar.btns[0].enabled = true;
  h.step(); assert.ok(!h.calls.includes('btnOK'));
});

test('a second identical optional prompt is accepted only after the previous bar disappears', t => {
  const h = combat(t, [2], 'general'); delete h.ui.cardContainer.SelectContext;
  h.start(); h.step(); h.step(); h.step();
  assert.deepEqual(h.calls, ['btnCancel']);
  h.ui.buttonBar.visible = false; h.step(); h.ui.buttonBar.visible = true; h.step(); h.step();
  assert.deepEqual(h.calls, ['btnCancel', 'btnCancel']);
});

test('Classic uses a deal context with a preselected Dodge when attacked', t => {
  const h = combat(t, [2], 'deal');
  h.me.InActiveState = false;
  h.ctx.Message = '成为杀的目标，请打出一张闪';
  h.ui.buttonBar.btns[0].enabled = true;
  h.sel.FirstSelectedCard = h.cards[0].Card;
  h.cards[0].Card.Selected = true; h.sel.SelectedCount = 1;
  h.start(); h.step(); h.step();
  assert.deepEqual(h.calls, ['btnOK']);
});

test('preselected nullification preserves an enemy debuff and protects self', t => {
  for (const [to, expected] of [['穷奇', 'btnCancel'], ['界钟会(您)', 'btnOK']]) {
    const h = combat(t, [13], 'deal');
    h.me.InActiveState = false;
    h.ctx.Message = '抵消兵粮寸断对' + to + '的效果';
    h.ui.buttonBar.btns[0].enabled = true;
    h.sel.FirstSelectedCard = h.cards[0].Card;
    h.cards[0].Card.Selected = true; h.sel.SelectedCount = 1;
    h.start(); h.step(); h.step();
    assert.deepEqual(h.calls, [expected]);
  }
});

test('defaults and invalid inputs', () => {
  const o = options();
  assert.deepEqual(o.heroes, []); assert.equal(o.unit, 'battle'); assert.equal(o.target, 1);
  assert.equal(o.missing, 'once'); assert.equal(o.route, 'advance'); assert.equal(o.difficulty, 0);
  assert.deepEqual(options({ heroes: '甲，乙\n301' }).heroes, ['甲', '乙', '301']);
  for (const inputs of [{ delay: -1 }, { target: 0 }, { target: 3.5 }, { missing: 'unknown' }, { swaps: 0 }, { difficulty: 200 }])
    assert.throws(() => options(inputs));
});

test('lobby → map → general → node → battle → result counts only once, then stops before next node', t => {
  const h = fixture(t);
  h.scene.SceneName = 'ModeScene'; h.start(); h.step();
  h.scene.SceneName = 'RogueLikeBigMapScene'; h.step(); h.step();
  h.stock(3); h.generals(h.hero(12, '甲'), h.hero(13, '乙')); h.step(); h.step();
  h.show(); h.scene.SceneName = 'RogueSmallMapScene'; h.city(1, 2); h.city(2, 3); h.step();
  h.show('RogueFightWindow', { fightId: 52, startBtn: {}, checkStart: () => h.calls.push('fight') }); h.step();
  const seat = h.battle(); h.step(); h.step(); seat.InActiveState = true; h.step();
  h.result(); h.step(); h.step(); h.step();
  assert.equal(h.snap().battles, 1); assert.equal(h.snap().runs, 0);
  h.show(); h.scene.SceneName = 'RogueSmallMapScene'; h.step();
  assert.equal(h.snap().running, false);
  assert.deepEqual(h.calls, ['151/3', 'start', 'pick12', 'confirm', 'city2', 'fight', 'result']);
});

test('double settlement and score, then a second run including a loss', t => {
  const h = fixture(t); h.battle(); h.start({ unit: 'run', target: 2 }); h.step();
  h.result(); h.step(); h.score(); h.step(); h.step(); h.step();
  assert.equal(h.snap().battles, 1); assert.equal(h.snap().runs, 1);
  h.show(); h.scene.SceneName = 'RogueLikeBigMapScene'; h.step();
  h.generals(h.hero(4, '甲')); h.step(); h.step();
  h.battle(); h.step(); h.score(); h.step(); h.step();
  assert.equal(h.snap().battles, 2); assert.equal(h.snap().runs, 2); assert.equal(h.snap().running, false);
  assert.deepEqual(h.calls, ['result', 'ending', 'score', 'start', 'pick4', 'confirm', 'ending', 'score']);
});

test('priority list matches names or IDs, and no-list or first policy never refreshes', t => {
  for (const [heroes, missing, selected] of [[['乙', 12], 'once', 13], [['13'], 'limit', 13], [[], 'once', 12], [['丙'], 'first', 12]]) {
    const h = fixture(t); h.stock(3); h.generals(h.hero(12, '甲'), h.hero(13, '乙'));
    h.start({ heroes, missing }); h.step(); h.step();
    assert.deepEqual(h.calls, ['pick' + selected, 'confirm']);
  }
});

test('one refresh is acknowledged by candidate change. no duplicate clicks while pending', t => {
  for (const match of [true, false]) {
    const h = fixture(t); h.stock(2);
    const w = h.generals(h.hero(1, '甲'), h.hero(2, '乙'));
    h.start({ heroes: '丙' }); h.step(); h.step(); h.step();
    assert.deepEqual(h.calls, ['swap2']);
    w.generalUis[1] = h.hero(3, match ? '丙' : '丁'); h.step(); h.step();
    assert.deepEqual(h.calls, ['swap2', match ? 'pick3' : 'pick1', 'confirm']);
  }
});

test('limited refresh stops at configured cap and fails closed on zero inventory', t => {
  const h = fixture(t); h.stock(2);
  const w = h.generals(h.hero(1, '甲'), h.hero(2, '乙'));
  h.start({ heroes: '无', missing: 'limit', swaps: 2 }); h.step();
  w.generalUis[1] = h.hero(3, '丙'); h.stock(1); h.step();
  w.generalUis[0] = h.hero(4, '丁'); h.step();
  assert.deepEqual(h.calls, ['swap2', 'swap1']); assert.match(h.snap().status, /上限/);
  h.stock(0); h.start({ heroes: '无', missing: 'limit' }); h.step();
  assert.match(h.snap().status, /换将卡/); assert.equal(h.calls.length, 2);
});

test('a changed hero or change marker alone cannot spend stale swap stock', t => {
  for (const ack of ['changed', 'marker', 'swapPool']) {
    const h = fixture(t); h.stock(1);
    const w = h.generals(h.hero(1, '甲'), h.hero(2, '乙'));
    h.start({ heroes: '无', missing: 'limit', swaps: 3 }); h.step();
    if (ack === 'changed') w.generalUis[1] = h.hero(3, '丙');
    else if (ack === 'swapPool') w.swapPool = { change_index: [1] };
    else w.generalChangelist = [1];
    h.step(); h.step();
    assert.deepEqual(h.calls, ['swap2'], ack);
    h.stock(0); h.step();
    assert.equal(h.snap().swaps, 1);
    assert.equal(h.snap().running, false);
  }
});

test('repeated swaps require both the exact slot receipt and a fresh debit, in either order', t => {
  for (const order of ['slot', 'debit']) {
    const h = fixture(t); h.stock(2);
    const w = h.generals(h.hero(1, '甲'), h.hero(2, '乙'));
    h.start({ heroes: '无', missing: 'limit', swaps: 2 }); h.step();
    w.generalUis[0] = h.hero(4, '丁');
    if (order === 'slot') w.generalUis[1] = h.hero(3, '丙');
    else h.stock(1);
    h.step(); h.step();
    assert.deepEqual(h.calls, ['swap2'], order);
    w.generalUis[1] = h.hero(3, '丙'); h.stock(1);
    h.step(); h.step();
    assert.deepEqual(h.calls, ['swap2', 'swap4']);
  }
});

test('a paid starting, selection or refresh button never triggers the native method', t => {
  for (const where of ['start', 'select', 'swap']) {
    const h = fixture(t); h.stock(1);
    if (where === 'start') h.scene.startBtn.label = '消耗元宝补充';
    else {
      const card = h.hero(2, '乙');
      const w = h.generals(card);
      if (where === 'select') {
        w.curSelectGeneralCard = card;
        w.sureBtn.Data = { price: 10 };
      } else card.changeGeneralBtn.label = '购买换将卡';
    }
    h.start(where === 'swap' ? { heroes: '无', missing: 'limit' } : {});
    h.step(); h.step();
    assert.deepEqual(h.calls, [], where);
  }
});

test('manual restarts cannot spend a pending debit again; unknown counts do not authorize purchases', t => {
  for (const n of [true, false, {}, [], null, -1, 1.25, '1 张', NaN, Infinity]) {
    const h = fixture(t); h.stock(n); h.generals(h.hero(1, '甲'));
    h.start({ heroes: '无', missing: 'limit' }); h.step();
    assert.deepEqual(h.calls, []);
  }
  const h = fixture(t); h.stock(2); h.generals(h.hero(1, '甲'));
  const config = { heroes: '无', missing: 'limit' };
  h.start(config); h.step(); h.runner.stop();
  h.generals(h.hero(2, '乙'));
  h.start(config); h.step(); h.step();
  assert.deepEqual(h.calls, ['swap1']);
  h.stock(1); h.step(); h.step();
  assert.deepEqual(h.calls, ['swap1', 'swap2']);
});

test('a price appearing during native redraw vetoes a pending normal confirmation', t => {
  const h = fixture(t);
  const card = h.hero(1, '甲'), w = h.generals(card);
  w.curSelectGeneralCard = card;
  h.start();
  Object.defineProperty(w.sureBtn, 'enabled', { get() { this.price = 10; return true; } });
  h.poll(1000); h.step();
  assert.deepEqual(h.calls, []);
  assert.equal(h.snap().running, false);
});

test('a paid camp selection, reward button or adventure row cannot be confirmed as free', t => {
  for (const kind of ['camp', 'stale', 'button', 'award', 'adventure', 'message']) {
    const h = fixture(t); h.scene.SceneName = 'RogueSmallMapScene';
    const item = { id: 7 }, sureBtn = { enabled: true };
    const base = { msg: { data: [item] }, sureBtn, ShowItemList: [{ Data: item }] };
    const paid = () => h.calls.push('paid');
    if (kind === 'adventure' || kind === 'message') {
      const btn = { enabled: true };
      if (kind === 'adventure') btn.price = 100;
      else base.msg.data[0].cost = 100;
      h.show('RogueAdventureSelectWindow', { ...base, showItemList: [
        { id: 7, effectValue: { text: '免费' }, btn, clickConfirmBtn: paid },
      ] });
    } else if (kind === 'award') {
      sureBtn.label = '支付 10 元宝领取';
      h.show('RogueAwardSelectWindow', { ...base, confimSendSelect: paid });
    } else {
      const picked = kind === 'camp' ? { id: 7, needPay: true } : kind === 'stale' ? { id: 8 } : item;
      if (kind === 'button') sureBtn.price = 10;
      h.show('RogueCampSelectWindow', { ...base, curSelectItemData: picked, sureBtnClick: paid });
    }
    h.start(); h.step(); h.step();
    assert.deepEqual(h.calls, [], kind);
  }
});

test('payment veto precedes fallback draw, preselected dodge, and their generic OK buttons', t => {
  for (const where of ['caption', 'payload', 'prompt', 'ctx', 'ok', 'data']) {
    const h = combat(t, [2], 'response');
    const warn = '消耗 <font>元</font>&nbsp;宝';
    if (where === 'caption' || where === 'payload') {
      const b = { enabled: true, data: { label: '摸一张牌' } };
      if (where === 'payload') b.data.needPay = true;
      h.ui.spellSelector = { btnList: [b], txtOptMsg: { text: where === 'caption' ? warn : '' },
        btnClick() { h.calls.push('draw'); } };
    } else {
      const bar = h.ui.buttonBar, ok = bar.btns[0];
      bar.txtOptMsg = { text: where === 'prompt' ? warn : '请打出闪' };
      if (where === 'ctx') h.ctx.Message = warn;
      if (where === 'ok') ok.label = warn;
      if (where === 'data') ok.Data = { costNum: 10 };
      ok.enabled = true;
      h.sel.FirstSelectedCard = h.cards[0].Card;
      h.cards[0].Card.Selected = true; h.sel.SelectedCount = 1;
    }
    h.start(); h.step(); h.step();
    assert.deepEqual(h.calls, [], where);
    assert.equal(h.snap().running, false, where);
  }
});

test('route policy, locked boss and mobile node shape', t => {
  for (const [route, expected] of [['advance', 5], ['battle', 2], ['events', 1]]) {
    const h = fixture(t);
    h.scene.SceneName = 'RogueSmallMapScene'; h.city(1, 1); h.city(2, 3); h.city(5, 3, true); h.m.BossCanFight = true;
    h.start({ route }); h.step(); assert.deepEqual(h.calls, ['city' + expected]);
  }
  const h = fixture(t); h.scene.SceneName = 'RogueSmallMapScene'; h.city(5, 3, true); h.city(2, 3);
  h.ctx.mobile = true; h.scene.pveMgr = h.m; delete h.scene.PveMgr; delete h.scene.cityView;
  h.scene.getCityItemById = id => h.cities.get(id); const node = h.cities.get(2);
  node.onClickCity = node.OnClickCity; delete node.OnClickCity;
  h.start(); h.step(); assert.deepEqual(h.calls, ['city2']);
});

test('difficulty preference uses unlocked tiers, respects existing runs and resource checks', t => {
  const h = fixture(t); h.start({ difficulty: 9 }); h.step(); assert.match(h.snap().status, /难度/);
  h.start({ difficulty: 2 }); h.step(); assert.match(h.snap().status, /changeBtnClick/);
  h.m.NowDiffId = 3; h.m.CommonData.power = 0; h.start({ difficulty: -1 }); h.step();
  assert.match(h.snap().status, /不足/); assert.deepEqual(h.calls, []);
  h.m.UserGameData = { myGeneral: { uGeneralId: 7 } }; h.start(); h.step(); assert.deepEqual(h.calls, ['start']);
});

test('select difficulty through native window only after validating unlock', t => {
  const h = fixture(t);
  h.scene.rightBottomView = { changeBtnClick() { h.show('RogueDiffcultySelectWindow', {
    diffVoList: [{ DifID: 3 }], nowSelectDiffId: 1, sureBtn: { enabled: true },
    itemClick(id) { this.nowSelectDiffId = id; h.calls.push('id' + id); },
    sureBtnClick() { h.m.NowDiffId = this.nowSelectDiffId; h.show(); },
  }); } };
  h.start({ difficulty: 3 }); h.step(); h.step(); h.step(); h.step();
  assert.deepEqual(h.calls, ['id3', 'start']);
});

test('unknown windows, generic confirmation, mismatched seats and PvP stop without submitting', t => {
  for (const setup of [h => h.show('RogueJiShiWindow'), h => { h.context.IsConfirmShow = true; },
    h => { h.context.IsPvpRoguelike = true; }, h => { h.scene.IsViewer = true; },
    h => { h.battle().PlayerInfo.ClientId = 99; }, h => { h.scene.SceneName = 'GameScene'; },
    h => { h.scene.SceneName = 'RogueLike1v1GameScene'; }, h => { h.battle(); h.result(); }]) {
    const h = fixture(t); setup(h); h.start(); h.step();
    assert.equal(h.snap().running, false); assert.deepEqual(h.calls, []);
  }
});

test('manual stop, scope disposal, connection and identity changes cannot dispatch an old timer', t => {
  for (const interrupt of [h => h.runner.stop(), h => h.scope.dispose(), h => h.account(8),
    h => { h.proxy.ConnId++; }, h => { h.proxy.ConnectedSucess1 = false; }]) {
    const h = fixture(t); h.start(); const old = h.oldTimer(); interrupt(h);
    h.step(); old(); assert.deepEqual(h.calls, []); assert.equal(h.snap().running, false);
  }
});


test('never enable native AI, stop if already in AI, detect idle and maximum combat time', t => {
  const h = fixture(t); h.battle().IsAiControl = true; h.start(); h.step();
  assert.deepEqual(h.calls, []); assert.match(h.snap().status, /取消托管/);
  const a = fixture(t); a.battle(); a.start({ idle: 30 }); a.poll(15000); a.poll(15000);
  assert.match(a.snap().status, /无进展/); assert.deepEqual(a.calls, []);
  const b = fixture(t); b.battle(); b.start({ minutes: 1 });
  for (let i = 1; i <= 4; i++) { b.scene.GameRound = i; b.poll(15000); }
  assert.match(b.snap().status, /时长/);
});

test('ordinary stage timeout and consecutive read exceptions stop with no resubmission', t => {
  const h = fixture(t); h.start(); h.step(); h.poll(19000);
  assert.match(h.snap().status, /无进展/); assert.deepEqual(h.calls, ['start']);
  const a = fixture(t); a.ctx.game.getScene = () => { throw Error(); };
  a.start({ errors: 2 }); assert.equal(a.snap().running, true); a.poll(250);
  assert.match(a.snap().status, /连续读取/); assert.deepEqual(a.calls, []);
});

test('camp and multiple-choice reward wait for actual selection; non-free encounters stop', t => {
  const h = fixture(t); h.scene.SceneName = 'RogueSmallMapScene';
  const item = { id: 10 }, items = [{ id: 11 }, { id: 12 }];
  h.show('RogueCampSelectWindow', { msg: { data: [item] }, ShowItemList: [{ Data: item }], sureBtn: { enabled: true },
    ClickHandler(data) { this.curSelectItemData = data; }, sureBtnClick() { h.calls.push('camp'); } });
  h.start(); h.step(); h.step();
  const chosen = new Set();
  h.show('RogueAwardSelectWindow', { msg: { data: [{type: 6, subData: items}] }, selectPanel: { visible: true }, selectMaxNum: 2, onlyone: true,
    curSelectItemDatas: items, SelectItemList: [{}, {}], curSelectedGroupIndex: 0, sureBtn: { enabled: true },
    selectedDataDic: { getNumberKey: () => ({ count: chosen.size, has: id => chosen.has(id) }) },
    clickSelectGroupItem(data) { chosen.add(data.id); h.calls.push(data.id); }, confimSendSelect() { h.calls.push('send'); } });
  h.step(); h.step(); h.step(); h.step();
  h.show('RogueAdventureSelectWindow', { showItemList: [{ id: 20, btn: {}, effectValue: { text: '20铜钱' } }] });
  h.step(); assert.match(h.snap().status, /免费/); assert.deepEqual(h.calls, ['camp', 11, 12, 'send']);
});

test('a delayed run ending still closes after the battle target without starting another run', t => {
  const h = fixture(t); h.battle(); h.start();
  h.result(); h.step(); h.show(); h.poll(1000);
  assert.equal(h.snap().running, true);
  h.score(); h.step(); h.step();
  assert.equal(h.snap().running, false); assert.equal(h.snap().battles, 1); assert.equal(h.snap().runs, 1);
  assert.deepEqual(h.calls, ['result', 'ending', 'score']);
});

test('boss shop reminder needs both the native caller and specific callback', t => {
  for (const trusted of [true, false]) {
    const h = fixture(t); h.scene.SceneName = 'RogueSmallMapScene'; h.m.BossCanFight = true;
    const w = h.show('RogueFightWindow', { isBoss: true, startBtn: {}, fightId: 7, startbtnClick() {}, checkStart() {} });
    h.start(); h.step();
    const choice = { label: '继续挑战', thisObject: w, callBack: trusted ? w.startbtnClick : () => {} };
    h.layer.confirmWin = { parent: h.stage, btnList: [{ label: '继续挑战' }], btnClickHandler() { h.calls.push('skip'); },
      confirmData: { clickClose: true, content: '当前可前往集市购买道具，是否先购买道具再挑战首领关？', buttonArr: [choice] } };
    h.step(); h.step();
    assert.deepEqual(h.calls, trusted ? ['skip'] : []);
  }
});

test('boss shop reminder cannot dispatch a misaligned, duplicate or paid continue action', t => {
  for (const kind of ['misaligned', 'duplicate', 'control', 'callback']) {
    const h = fixture(t); h.scene.SceneName = 'RogueSmallMapScene'; h.m.BossCanFight = true;
    const w = h.show('RogueFightWindow', { isBoss: true, startBtn: {}, fightId: 7, startbtnClick() {}, checkStart() {} });
    h.start(); h.step();
    const choice = { label: '继续挑战', thisObject: w, callBack: w.startbtnClick };
    const buttons = [{ label: '去购买' }, { label: '继续挑战' }];
    const actions = [{ label: '去购买' }, choice];
    if (kind === 'misaligned') buttons.reverse();
    if (kind === 'duplicate') buttons[0].label = '继续挑战';
    if (kind === 'control') buttons[1].Data = { needPay: true };
    if (kind === 'callback') choice.price = 20;
    h.layer.confirmWin = { parent: h.stage, btnList: buttons, btnClickHandler() { h.calls.push('skip'); },
      confirmData: { clickClose: true, content: '当前可前往集市购买道具，是否先购买道具再挑战首领关？', buttonArr: actions } };
    h.step(); h.step();
    assert.deepEqual(h.calls, [], kind);
  }
});

test('unacknowledged refresh and action exceptions never cause a repeated item charge', t => {
  for (const throws of [true, false]) {
    const h = fixture(t); h.stock(3);
    const slot = h.hero(7, '甲'); slot.changeGeneralEvent = () => { h.calls.push('swap'); if (throws) throw Error(); };
    h.generals(slot); h.start({ heroes: '乙', missing: 'limit', swaps: 3 }); h.step(); h.step(); h.poll(10000); h.poll(10000);
    assert.deepEqual(h.calls, ['swap']); assert.equal(h.snap().running, false);
  }
});

test('native mobile mode and group are both required without the two classic flags', t => {
  for (const group of [3, 4]) {
    const h = fixture(t); h.ctx.mobile = true; h.ctx.window.GameContext = { GetModeType: () => 151, GetGroupID: () => group };
    h.start(); h.step(); assert.deepEqual(h.calls, group === 3 ? ['start'] : []);
  }
});

function group(t,ids,limit=1) {
  const h=fixture(t);
  h.scene.SceneName='RogueSmallMapScene';
  Object.assign(h.m,{SeasonVo:{seasonId:3}, CurrenFightId:4097,
    UserGameData:{myGeneral:{uGeneralId:173,uMaxHp:4,uHpSave:3},itemId:[2104]}});
  const items=ids.map(id=>({id})), picked=new Set();
  const w=h.show('RogueAwardSelectWindow',{
    msg:{data:[{type:6,subData:items}]},selectPanel:{visible:true},selectMaxNum:limit,onlyone:true,
    curSelectItemDatas:items,SelectItemList:items.map(Data=>({Data})),curSelectedGroupIndex:0,
    sureBtn:{enabled:true},selectedDataDic:{getNumberKey:()=>({count:picked.size,has:id=>picked.has(id)})},
    clickSelectGroupItem(item){assert.ok(items.includes(item));picked.add(item.id);h.calls.push(item.id);},
    confimSendSelect(){h.calls.push('confirm');}
  });
  return {...h,items,w};
}
test('3.0 rewards: armor before Sea, skill synergy, original callbacks and multi-select acknowledgment',t=>{
  const h=group(t,[2079,2070],2);
  h.start();h.step();assert.match(h.snap().last,/护甲/);
  h.step();h.step();h.step();assert.deepEqual(h.calls,[2070,2079,'confirm']);
  const u=group(t,[3287,3387]);u.start();u.step();
  assert.deepEqual(u.calls,[3387]);assert.match(u.snap().last,/神龙摆尾/);
});
test('3.0 rewards: reject costs, item losses and replacement even with active native buttons',t=>{
  for(const f of [h=>{h.w.msg.loseData=[{}];},h=>{h.items[1].cost=1;},h=>{h.items[1].replaceArea=3;},
    h=>{h.w.msg.data[0].needPay=true;},h=>{h.w.msg.price=8;}]){
    const h=group(t,[2069,2070]);f(h);h.start();h.step();h.step();
    assert.deepEqual(h.calls,[]);assert.equal(h.snap().running,false);
  }
});
test('3.0 rewards: no disabled, stale, duplicate, unowned companion or retired options',t=>{
  const h=group(t,[2070,2104,2199,2069]);h.w.SelectItemList[0].disabled=true;h.start();h.step();
  assert.deepEqual(h.calls,[2069]);
  const u=group(t,[2070,2069]);u.w.SelectItemList[0].Data={id:10};u.start();u.step();assert.deepEqual(u.calls,[2069]);
  const v=group(t,[2029,2156]);v.start();v.step();assert.equal(v.snap().running,false);assert.deepEqual(v.calls,[]);
});
test('3.0 rewards: basic switch and unrecognized season retain original reward order',t=>{
  for(const alt of [true,false]){
    const h=group(t,[2079,2070]);if(alt)h.m.SeasonVo.seasonId=6;
    h.start({policy:alt?'model':'basic'});h.step();assert.deepEqual(h.calls,[2079]);
  }
  assert.throws(()=>options({policy:'other'}));
});
test('3.0 handles paid camp, confirmed free ranking and stopping at the configured node boundary',t=>{
  for(const unsafe of [true,false]){
    const h=group(t,[2079,2070]);h.items[0].costNum=unsafe?1:0;
    h.show('RogueCampSelectWindow',{msg:{data:h.items},ShowItemList:h.items.map(Data=>({Data})),sureBtn:{enabled:true},
      ClickHandler(row){h.calls.push(row.id);this.curSelectItemData=row;},sureBtnClick(){h.calls.push('ok');}});
    h.start();h.step();h.step();assert.deepEqual(h.calls,unsafe?[]:[2070,'ok']);
  }
  const h=group(t,[2079,2070]);h.battle();h.start();h.step();h.result();h.step();h.scene.SceneName='RogueSmallMapScene';
  h.show('RogueAwardSelectWindow',h.w);h.step();h.step();assert.deepEqual(h.calls,['result']);assert.equal(h.snap().running,false);
});
test('Shu focus never chooses an ally and keeps a legal finishing move', t=>{
  for(const hp of [1,4]){
    const h=combat(t,[1]); const seats=h.scene.seatContainer.seatUIs;
    Object.assign(seats[2].seat,{name:'关羽',Hp:hp});Object.assign(seats[3].seat,{name:'关平',Hp:4});
    h.start();h.step();h.step();h.step();assert.deepEqual(h.calls,[1,hp===1?'target2':'target3','btnOK']);
  }
});
test('Sea avoids confirmed fire slashes in normal play without suppressing legal responses',t=>{
  for(const [purpose,ids,first] of [['deal',[11111,1],1],['deal',[11111],'btnDiscard'],['response',[11111],11111]]){
    const h=combat(t,ids,purpose); h.m.SeasonVo.seasonId=3;h.m.CurrenFightId=2555;
    h.start();h.step();assert.deepEqual(h.calls,[first]);
  }
});

function zoneCombat(t,ids,counts,policy='model') {
  const h=combat(t,ids);
  const seats=h.scene.seatContainer.seatUIs;
  const foes=seats.slice(2);
  Object.assign(seats[1].seat,{HandCardCount:6,EquipCardCount:1}); // ally, never loot
  for(const [i,ui] of foes.entries()){
    const [hand,equip,judges]=counts[i]||[0,0,0];
    Object.assign(ui.seat,{HandCardCount:hand,EquipCardCount:equip,JudgeCardCount:judges});
  }
  const bar=h.ui.buttonBar, hand=h.ui.cardContainer;
  h.ctx.Message='出牌阶段';
  function clear(){
    for(const c of h.cards)c.Card.Selected=false;
    for(const ui of foes)ui.seat.Selected=false;
    h.sel.SelectedCount=0;h.sel.FirstSelectedCard=null;
    h.ui.SelectSeatContext=null;bar.btns[0].enabled=false;bar.btns[1].enabled=true;
  }
  hand.CardUI_Click=({Card:c})=>{
    if(c.Selected){h.calls.push('unpick');clear();return;}
    h.calls.push(c.FirstSkillId);c.Selected=true;
    h.sel.SelectedCount=1;h.sel.FirstSelectedCard=c;
    h.ui.SelectSeatContext={Card:c,SelectComplete:false};bar.btns[1].enabled=false;
  };
  bar.Button_Click=b=>{
    h.calls.push(b.name);
    if(b.name==='btnOK'){
      const c=h.sel.FirstSelectedCard, f=foes.find(x=>x.seat.Selected);
      if(c.FirstSkillId===15||c.FirstSkillId===84) f.seat.JudgeCardCount++;
      else if(f.seat.HandCardCount>0) f.seat.HandCardCount--;
      else if(f.seat.EquipCardCount>0) f.seat.EquipCardCount--;
      h.cards.splice(h.cards.findIndex(x=>x.Card===c),1);
    }
    clear();
  };
  return {...h,foes,clear,go(n=10){h.start({policy});for(let i=0;i<n;i++)h.step();}};
}

test('19212: three Snatches and Dismantle skip empty foes before and after Indulgence',t=>{
 for(const policy of ['model','basic']){
   const h=zoneCombat(t,[15,4,4,4,5],[[0,0,0],[0,0,0]],policy);
   h.go(16);
   assert.deepEqual(h.calls,[15,'target3','btnOK','btnDiscard']);
   assert.equal(h.foes[1].seat.JudgeCardCount,1);
 }
});
test('19212: only a delayed trick, no hand or equipment, no removal attempt',t=>{
 const h=zoneCombat(t,[4,4,4,5],[[0,0,1],[0,0,2]]);h.go();
 assert.deepEqual(h.calls,['btnDiscard']);
});
test('a nonempty higher HP enemy is the only removal target, then stop when its last card is gone',t=>{
 for(const zone of [[1,0,0],[0,1,1]]){
   const h=zoneCombat(t,[4,4,4,5,15],[zone,[0,0,1]]);h.go(14);
   assert.deepEqual(h.calls.slice(0,3),[4,'target2','btnOK']);
   assert.deepEqual(h.calls.filter(x=>[4,5].includes(x)),[4]);
   assert.ok(h.calls.includes(15));
 }
});
test('a vanished target after selection cannot authorize a stale OK',t=>{
 const h=zoneCombat(t,[5,5],[[0,0,1],[1,0,0]]);h.go(2);
 h.foes[1].seat.HandCardCount=0;h.foes[1].seat.JudgeCardCount=1;
 h.step();h.step();h.step();
 assert.deepEqual(h.calls,[5,'target3','unpick','btnDiscard']);
});
test('no target for Snatch is remembered across context refresh, Dismantle is independent',t=>{
 const h=zoneCombat(t,[4,4,4,5],[[1,0,0],[0,0,1]]);h.foes[0].Activated=false;
 h.go(2);h.foes[0].Activated=true;
 h.ui.cardContainer.SelectContext={...h.ctx};
 for(let i=0;i<7;i++)h.step();
 assert.deepEqual(h.calls,[4,'unpick',5,'target2','btnOK','btnDiscard']);
});
test('unknown public counts are not permission to touch judgement cards, equipment array remains supported',t=>{
 const h=zoneCombat(t,[5],[[0,0,1],[0,0,1]]);
 for(const ui of h.foes){delete ui.seat.HandCardCount;delete ui.seat.EquipCardCount;}
 h.foes[0].seat.EquipCards=[{CardId:3}];h.go(2);assert.deepEqual(h.calls,[5,'target2']);
 const u=zoneCombat(t,[4,5],[[0,0,0],[0,0,1]]);
 for(const ui of u.foes){delete ui.seat.HandCardCount;delete ui.seat.EquipCardCount;}
 u.go();assert.deepEqual(u.calls,['btnDiscard']);
});
test('never confirm a preselected judgement card or an unrecognized zone in SelectCardWindow', t=>{
 for(const from of ['judge','unknown','hand','equip']){
   const h=zoneCombat(t,[4],[[1,1,1],[0,0,0]]);h.go(0);
   const card={CanBeSelected:true,Selected:true};
   h.show('SelectCardWindow',{Skill:{ID:4},TargetSeat:h.foes[0].seat,selectCardUis:[card],confirm_btn:{enabled:true},
     judgeCardUis:from==='judge'?[card]:[],handCardUis:from==='hand'?[card]:[],equipCardUis:from==='equip'?[card]:[],
     confirmClick:()=>h.calls.push('windowOK')});
   h.step();h.step();assert.deepEqual(h.calls,['hand','equip'].includes(from)?['windowOK']:[]);
 }
});

test('19212: deal with only btnCancel withdraws our own selection, then continues playing', t=>{
 for(const id of [4,5]){
   const h=zoneCombat(t,[id,id,id,15],[[1,0,0],[0,0,1]]);
   h.ctx.Message='';h.go(1);
   assert.deepEqual(h.calls,[id]);
   assert.match(h.snap().last,/选牌/);
   h.foes[0].seat.HandCardCount=0;
   h.step();
   assert.deepEqual(h.calls,[id,'unpick']);
   for(let i=0;i<7;i++)h.step();
   assert.deepEqual(h.calls,[id,'unpick',15,'target3','btnOK','btnDiscard']);
 }
});
test('an unreachable enemy is not retried after placing Indulgence, but can be tried after drawing', t=>{
 for(const draw of [true,false]){
   const h=zoneCombat(t,[4,4,4,15],[[1,0,0],[0,0,0]]);
   h.foes[0].Activated=false;h.go(2);
   assert.deepEqual(h.calls,[4,'unpick']);
   if(draw){
     h.foes[0].seat.HandCardCount++;h.foes[0].Activated=true;
     h.step();h.step();
     assert.deepEqual(h.calls,[4,'unpick',4,'target2']);
   }else{
     for(let i=0;i<7;i++)h.step();
     assert.deepEqual(h.calls,[4,'unpick',15,'target3','btnOK','btnDiscard']);
   }
 }
});
test('SelectCardWindow touches only a known hand or equipment card, never the delay', t=>{
 for(const available of ['hand','equip','none']){
   const h=zoneCombat(t,[5],[[1,1,1],[0,0,0]]);h.go(0);
   const judge={CanBeSelected:true},safe={CanBeSelected:true};
   h.show('SelectCardWindow',{Skill:{ID:5},TargetSeat:h.foes[0].seat,selectCardUis:[],
     judgeCardUis:[judge],handCardUis:available==='hand'?[safe]:[],equipCardUis:available==='equip'?[safe]:[],
     onTouchCard:({target})=>h.calls.push(target===safe?'safe':'judge')});
   h.step();h.step();
   assert.deepEqual(h.calls,available==='none'?[]:['safe']);
   if(available==='none')assert.equal(h.snap().running,false);
 }
});

function mixed(t, config = {}) {
  const h = fixture(t);
  delete h.ctx.window.GameContext;
  Object.assign(h.m, { SeasonVo:{seasonId:3}, CurrenFightId:4097,
    UserGameData:{myGeneral:{uGeneralId:173,uMaxHp:4,uHpSave:3},itemId:[2104]} });
  h.city(12, 3);
  const w = mixedRewardFixture({...h, ...config});
  return {...h, w, tick(n) { for(let i=0;i<n;i++)h.step(); }};
}
test('0.6.559 mixed reward: +200 coins and tactic group, disabled footer, claim once and resume map', t => {
  const h = mixed(t);
  h.start({ target: 2 });
  h.tick(9);
  assert.deepEqual(h.calls, ['open1',2070,'group1','claim','city12']);
  assert.equal(h.snap().running, true);
});
test('mixed rewards survive the win transition; final node still stops before claiming', t => {
  for (const target of [1,2]) {
    const h = fixture(t);
    h.battle();h.start({target});h.step();h.result();h.step();
    h.city(12,3);mixedRewardFixture(h);
    for(let i=0;i<9;i++)h.step();
    assert.equal(h.snap().battles,1);
    assert.deepEqual(h.calls, target===1 ? ['result'] : ['result','open1',2079,'group1','claim','city12']);
  }
});
test('two groups, multiple selections, one inner confirm per group and one final claim', t => {
  const h = mixed(t, { groups:[[2079,2070],[3287,3387]], limits:[2,1] });
  h.start();h.tick(13);
  assert.deepEqual(h.calls, ['open1',2070,2079,'group1','open2',3387,'group2','claim','city12']);
});
test('reward group ignores stale, hidden, foreign or incomplete bindings even with an enabled footer', t => {
  for(const change of [
    (w,item,b)=>{b.caller={};}, (w,item,b)=>{b.method=()=>{};}, (w,item,b)=>{b.args[2]=0;},
    (w,item,b)=>{b.args[1]=[...b.args[1]];}, (w,item,b)=>{b.args[0].Pra2=3;},
    (w,item)=>{item.Data={...item.Data,id:234};}, (w,item)=>{item.mouseEnabled=false;},
    (w,item)=>{item.msg={};}, (w,item)=>{item._events.click=[];}, w=>{w.panel.visible=false;}
  ]) {
    const h=mixed(t),item=h.w.ShowItemList[1];
    change(h.w,item,item._events.click[1]);
    Object.assign(h.w.sureBtn,{enabled:true,_enabled:true,mouseEnabled:true});
    h.start();h.tick(3);assert.deepEqual(h.calls,[]);
  }
});
test('native single click handler is accepted after delayed binding without any synthetic event', t=>{
  const h=mixed(t),item=h.w.ShowItemList[1],binding=item._events.click[1];
  item._events.click=null;
  h.start();h.tick(2);assert.deepEqual(h.calls,[]);
  item._events.click=binding;h.tick(7);
  assert.deepEqual(h.calls,['open1',2070,'group1','claim','city12']);
});
test('incomplete selection panel cannot send or reopen a reward while rendering', t=>{
  const h=mixed(t);
  h.start();h.step();
  const items=h.w.curSelectItemDatas;
  h.w.curSelectItemDatas=[];h.tick(2);
  assert.deepEqual(h.calls,['open1']);
  h.w.curSelectItemDatas=items;h.tick(5);
  assert.deepEqual(h.calls,['open1',2070,'group1','claim','city12']);
});
test('never open a mixed reward containing costs or loss, even before the choice panel opens', t=>{
  for(const edit of [w=>{w.msg.loseData=[{}];},w=>{w.msg.data[1].subData[0].costNum=1;}]){
    const h=mixed(t);edit(h.w);h.start();h.tick(3);
    assert.deepEqual(h.calls,[]);assert.equal(h.snap().running,false);
  }
});

test('resume an already opened or partially chosen group, including its redrawn overview tile',t=>{
  const h=mixed(t,{limits:[2]});
  const {w}=h, tile=w.ShowItemList[1];
  w.ShowSelectItemList(...tile._events.click[1].args);
  w.clickSelectGroupItem(w.curSelectItemDatas[0]);
  w.confimSelectItems();
  tile.Data=w.curSelectItemDatas[0];
  h.calls.length=0;
  h.start();h.tick(8);
  assert.deepEqual(h.calls,['open1',2070,'group1','claim','city12']);
});
test('fixed-only coins and pending claims are never submitted twice',t=>{
  for(const groups of [[],[[2079,2070]]]){
    const h=mixed(t,{groups});
    if(!groups.length) Object.assign(h.w.sureBtn,{enabled:true,_enabled:true,mouseEnabled:true});
    h.w.confimSendSelect=()=>h.calls.push('claim');
    h.start();h.tick(10);
    assert.deepEqual(h.calls,groups.length?['open1',2070,'group1','claim']:['claim']);
  }
});

test('manual claim, stop and restart in the same small map with a completed Classic tween', t=>{
  const h=mixed(t), view=h.scene.cityView;
  view.playerPoint={x:200,y:50};
  const retained=view.moveTween={_target:null,_props:null};
  h.start({target:3});h.step();h.runner.stop();
  h.w.clickSelectGroupItem(h.w.curSelectItemDatas[0]);
  h.w.confimSelectItems();h.w.confimSendSelect();
  h.calls.length=0;
  h.start({target:2});h.tick(4);
  assert.deepEqual(h.calls,['city12']);
  assert.equal(view.moveTween,retained);
  assert.equal(h.snap().battles,0);
  assert.match(describe(h.ctx),/移动已结束/);
  h.show('RogueFightWindow',{fightId:62,startBtn:{},checkStart:()=>h.calls.push('fight')});
  h.tick(3);
  assert.deepEqual(h.calls,['city12','fight']);
});
test('completed movement and live movement must not be conflated during automatic reward claim',t=>{
  const h=mixed(t), view=h.scene.cityView;
  view.playerPoint={};view.moveTween={_target:view.playerPoint};
  h.start({target:2});h.tick(7);
  assert.deepEqual(h.calls,['open1',2070,'group1','claim']);
  assert.match(describe(h.ctx),/移动中/);
  view.moveTween._target=null;
  h.tick(3);
  assert.deepEqual(h.calls,['open1',2070,'group1','claim','city12']);
});
test('an unknown tween, a locked view, a mask or a chapter animation still blocks movement',t=>{
  for(const block of [
    (h,v)=>{v.moveTween={};}, (h,v)=>{v.moveTween=true;}, (h,v)=>{v.mouseEnabled=false;},
    (h,v)=>{v.visible=false;}, h=>{h.m.IsInAniTime=true;},h=>{h.m.IsShowChapterAnim=true;},
    h=>{h.layer.fullMaskUI={parent:h.stage};}
  ]){
    const h=mixed(t),view=h.scene.cityView;
    h.show();view.moveTween={_target:null};block(h,view);
    h.start();h.tick(4);
    assert.deepEqual(h.calls,[]);
  }
});
test('completed current city with a separate award event id cannot win route selection',t=>{
  const h=mixed(t);
  h.show();h.city(1,3);
  Object.assign(h.m.ChapterData,{curLocation:1,curEventData:{eventType:4,eventId:4351,isSelect:true}});
  h.start();h.tick(3);assert.deepEqual(h.calls,['city12']);
});
test('a pending current event can still be reopened; a completed one cannot trigger another click',t=>{
  for(const done of [true,false]){
    const h=mixed(t);h.show();h.city(21,3);
    Object.assign(h.m.ChapterData,{curLocation:21,curEventData:{eventType:3,eventId:71,isSelect:done}});
    h.start();h.tick(3);assert.deepEqual(h.calls,[done?'city12':'city21']);
  }
});
test('the node limit at the reward window explains the stop and never claims a second node',t=>{
  const h=fixture(t);h.battle();h.start({target:1});h.step();h.result();h.step();
  mixedRewardFixture(h);h.city(12,3);
  h.step();h.step();assert.equal(h.snap().running,false);
  assert.deepEqual(h.calls,['result']);assert.match(h.snap().status,/1\/1.*奖励/);
});

function sea41(t,ids,phase='deal',count=6) {
  const h = combat(t,ids,phase);
  h.m.SeasonVo.seasonId=3;h.m.CurrenFightId=2555;
  h.scene.seatContainer.seatUIs.length=3;
  Object.assign(h.scene.seatContainer.seatUIs[2].seat,{GeneralName:'海和尚',HandCardCount:count});
  return h;
}
test('4.1 Sea uses the effective slash before Duel and holds an unsafe Duel unless opponent is empty', t=>{
  for (const [ids,n,expected] of [[[8,11111,1],6,1],[[8],6,'btnDiscard'],[[8],0,8],[[8],undefined,'btnDiscard']]) {
    const h=sea41(t,ids,'deal',n);
    if(n===undefined) delete h.scene.seatContainer.seatUIs[2].seat.HandCardCount;
    h.start();h.step();assert.deepEqual(h.calls,[expected]);
  }
  const basic=sea41(t,[8]);basic.start({policy:'basic'});basic.step();assert.deepEqual(basic.calls,[8]);
});
test('4.1 Sea uses fire Slash as response and discards it before an ordinary Slash',t=>{
  for(const phase of ['response','discard']){
    const h=sea41(t,phase==='response'?[1,11111]:[3,13,2,1,11111],phase);
    h.start();h.step();assert.deepEqual(h.calls,[11111]);
  }
});
test('4.1 saves a sole Nullification only against an explicit self Duel with Slash available',t=>{
  for(const [name,hasSlash,expected] of [['决斗',true,'btnCancel'],['决斗',false,'btnOK'],['乐不思蜀',true,'btnOK']]){
    const h=sea41(t,hasSlash?[13,1]:[13],'response');
    h.ctx.Message='抵消'+name+'对你的效果';
    h.sel.FirstSelectedCard=h.cards[0].Card;h.sel.SelectedCount=1;h.cards[0].Card.Selected=true;
    h.ui.buttonBar.btns[0].enabled=true;
    h.start();h.step();assert.deepEqual(h.calls,[expected]);
  }
});
test('4.1 Shu maps Classic suits and recomputes legal targets after selection',t=>{
  for(const [flower,disable,expected] of [[3,false,2],[4,false,2],[2,false,3],[1,false,3],[1,true,2]]){
    const h=combat(t,[1]),seats=h.scene.seatContainer.seatUIs;
    Object.assign(seats[2].seat,{name:'关羽',Hp:4,HandCardCount:3});
    Object.assign(seats[3].seat,{name:'关平',Hp:4,HandCardCount:3});
    h.cards[0].Card.FlowerOnSeat=flower;
    h.start();h.step();seats[3].Activated=!disable;h.step();h.step();
    assert.deepEqual(h.calls,[1,'target'+expected,'btnOK']);
  }
});
test('4.1 guide tiers only break fifth-rank ties, manual preferences work within a tier and without fifth ranks',t=>{
  for(const [ranks,heroes,expected] of [[[4,4,4],'典韦',2],[[4,4,4],'3',3],[[4,3,3],'界关羽',1],[[3,3,3],'典韦',1]]){
    const h=fixture(t);h.m.SeasonVo.seasonId=3;
    const w=h.generals(h.hero(1,'典韦'),h.hero(2,'界关羽'),h.hero(3,'界孙权'));
    w.getGeneralRank=id=>ranks[id-1];
    h.start({heroes,missing:'first'});h.step();assert.deepEqual(h.calls,['pick'+expected]);
  }
});
function capture41(t,slots,items=[]) {
  const h=fixture(t);
  h.scene.SceneName='RogueSmallMapScene';
  Object.assign(h.m,{SeasonVo:{seasonId:3},CurrenFightId:2555,UserGameData:{myGeneral:{uGeneralId:173,uMaxHp:4,uHpSave:3},itemId:items}});
  if(slots!=null)h.m.GetAllSkillInfo=()=>({userSkills:[],exCtn:slots,maxEx:4});
  const row=(id,text)=>({id,title:{text},btn:{enabled:true},effectValue:{text:'免费'},clickConfirmBtn(){h.calls.push(text);}});
  const w=h.show('RogueAdventureSelectWindow',{msg:{eventId:10380003},showItemList:[
    row(103800194,'获得铜币'),row(103800214,'收为己用'),row(103800005,'习得技能')]});
  return {...h,w};
}
test('4.1 capture compares real free effects despite reordering, respects full or unknown slots and companions',t=>{
  // With a free slot both are legal. The trained policy scores the ally 15
  // and 先率 13. With an existing ally the skill must still be usable.
  for(const [slots,items,expected] of [[1,[],'收为己用'],[1,[2219],'习得技能'],[0,[],'收为己用'],[undefined,[],'收为己用'],[0,[2219],'获得铜币'],[1,[3369],'收为己用']]){
    const h=capture41(t,slots,items);h.start();h.step();assert.deepEqual(h.calls,[expected]);
  }
});
test('4.1 capture rejects mismatched, disabled, paid or stale options',t=>{
  const h=capture41(t,2);
  h.w.showItemList[2].effectValue.text='100铜币';h.w.showItemList[1].btn.enabled=false;
  h.start();h.step();assert.deepEqual(h.calls,['获得铜币']);
  const u=capture41(t,2);
  u.w.showItemList.forEach(row=>row.id=999);
  u.start();u.step();assert.deepEqual(u.calls,[]);assert.equal(u.snap().running,false);
});

test('4.1 capture cannot learn another skill from a mismatching native reward payload',t=>{
  const h=capture41(t,1);
  h.w.vo={OptionData:[{effect:103800005},{effect:103800214},{effect:103800194}]};
  h.w.msg.data=[{id:0,subData:[{id:3370}]}];
  h.start();h.step();assert.deepEqual(h.calls,['收为己用']);
});

// Native checkbox clicks update both the checkbox and the owning window.
// No test writes directly to a live client, network or server API.
function benxiWindow(h, order=[0,1,2,3]) {
  const skill={ID:482,Name:'奔袭',Seat:h.me};
  const labels=['目标+1','无视防具','不能被抵消','造成伤害后摸\n一张牌'];
  const rows=order.map(n=>({sendData:n,label:labels[n],enabled:n!==0,thisObject:skill,callBack:null}));
  const w=h.show('MultipleChoiceWindow',{seat:h.me,skill,btnDatas:rows,selectPreNum:2,
    selectBtnList:[],maxSelectNum:Number.MAX_VALUE,canSelectAll:false,isActiveUse:false,sendList:false,
    confirm_btn:{enabled:false},DescText:'<font>奔袭</font> 请为杀选择至多两项效果',
    confirmBtmClick(){
      assert.equal(arguments.length,0);assert.equal(this.confirm_btn.enabled,true);
      h.calls.push('confirm:'+this.selectBtnList.map(b=>this.btnDatas[b.flag].sendData).join(','));
    }});
  w.btnList=rows.map((data,flag)=>({flag,enabled:data.enabled,mouseEnabled:data.enabled,label:data.label,selected:false,
    onClick(e){
      assert.equal(this.enabled,true);assert.equal(e.type,'click');assert.equal(e.target,this);
      assert.equal(this.selected,false,'never toggle a previously selected box');
      h.calls.push('effect:'+data.sendData);this.selected=true;w.selectBtnList.push(this);
      assert.ok(w.selectBtnList.length<=w.selectPreNum);
      w.confirm_btn.enabled=true;
    }}));
  return w;
}
function polls(h,n=8,ms=250){for(let i=0;i<n;i++)h.poll(ms);}

test('028: Benxi takes two safe effects and confirms exactly once, even at a 5s normal delay',t=>{
  const h=combat(t,[3,7]),w=benxiWindow(h);
  w.btnList[0].enabled=w.btnList[0].mouseEnabled=w.btnDatas[0].enabled=true;
  h.start({delay:5000});assert.deepEqual(h.calls,[]);
  h.poll(249);assert.deepEqual(h.calls,[]);
  h.poll(1);assert.deepEqual(h.calls,['effect:2']);
  polls(h,4);assert.deepEqual(h.calls,['effect:2','effect:3','confirm:2,3']);
  assert.match(describe(h.toolContext),/奔袭 · 本人 true · 已选 2 · 选项 4 · 上限 2/);
  assert.ok(h.snap().reactions.at(-1).includes('奔袭 · 确认2项效果'));
  h.poll(12000);assert.equal(h.snap().running,true);
  assert.equal(h.snap().moves,3);assert.equal(h.calls.length,3);
  h.show();h.poll();h.poll(5000);h.poll();h.poll(5000);
  assert.deepEqual(h.calls,['effect:2','effect:3','confirm:2,3',3,'btnOK']);
});
test('028: Benxi respects effect identities, disabled rows, available safe choices and the native cap',t=>{
  for(const [disabled,cap,expected] of [
    [[],2,[2,3]],[[2],2,[3,1]],[[3],2,[2,1]],[[1,2],2,[3]],[[2,3],2,[1]],
    [[],1,[2]],[[1,2,3],2,[]]]){
    const h=combat(t,[1]),w=benxiWindow(h,[3,2,0,1]);
    w.maxSelectNum=cap;
    w.btnDatas.forEach((row,i)=>{
      if(row.sendData===2)row.label=w.btnList[i].label='不能被响应';
      if(row.sendData===3)row.label=w.btnList[i].label='造成伤害摸牌';
      w.btnList[i].enabled=w.btnList[i].mouseEnabled=row.enabled=!disabled.includes(row.sendData);
    });
    h.start();polls(h,15);
    assert.deepEqual(h.calls,expected.length?[...expected.map(i=>'effect:'+i),'confirm:'+expected.join(',')]:[]);
    assert.equal(h.snap().running,true);
  }
});
test('028: a pending Benxi checkbox waits for both native signals, then continues without toggling twice',t=>{
  const h=combat(t,[7]),w=benxiWindow(h);
  const b=w.btnList[2];
  b.onClick=()=>{h.calls.push('requested');b.selected=true;};
  h.start();polls(h);h.poll(9200);assert.deepEqual(h.calls,['requested']);
  assert.match(h.snap().status,/勾选.*自动继续/);
  w.selectBtnList.push(b);polls(h,2);
  assert.deepEqual(h.calls,['requested','effect:3']);
  w.confirm_btn.enabled=false;polls(h);assert.equal(h.calls.length,2);
  w.confirm_btn.enabled=true;polls(h);
  assert.deepEqual(h.calls,['requested','effect:3','confirm:2,3']);
});
test('028: never accept a manual, mixed, replaced or unacknowledged Benxi selection',t=>{
  for(const scenario of ['manual','conflict','duplicate','old list','rebound','manually undone','closed','frozen']){
    const h=combat(t,[7]),w=benxiWindow(h);
    if(scenario==='manual'){
      w.btnList[2].selected=true;w.selectBtnList.push(w.btnList[2]);w.confirm_btn.enabled=true;
    }
    h.start();h.poll(250);
    if(scenario==='conflict'){w.btnList[1].selected=true;w.selectBtnList.push(w.btnList[1]);}
    if(scenario==='duplicate')w.selectBtnList.push(w.btnList[2]);
    if(scenario==='old list')w.btnDatas=w.btnDatas.slice();
    if(scenario==='rebound')w.btnList[2]={...w.btnList[2]};
    if(scenario==='manually undone'){w.selectBtnList=[];w.btnList[2].selected=false;}
    if(scenario==='closed')w.isClosing=true;
    if(scenario==='frozen')w.btnList[3].gray=true;
    polls(h,42);assert.deepEqual(h.calls,scenario==='manual'?[]:['effect:2'],scenario);
    assert.equal(h.snap().running,true);
    h.show();h.step();h.step();assert.deepEqual(h.calls.slice(-2),[7,'btnOK']);
  }
});
test('028: incomplete, foreign or unrelated multiple-choice windows never click the card bar or a checkbox',t=>{
  const cases=[
    w=>w.loading=true, w=>w.seat={Index:1}, w=>w.skill.Seat={Index:0}, w=>w.skill.ID=3293,
    w=>w.skill.Name='其他技能',w=>w.skill=null, w=>w.selectPreNum=3, w=>w.maxSelectNum=0,
    w=>w.isActiveUse=true,w=>w.canSelectAll=true,w=>w.sendList=true,w=>w.activeUseCallBack=()=>{},
    w=>w.btnList.pop(),w=>w.btnDatas.pop(),w=>w.btnList[1].flag=0,w=>w.btnDatas[3].sendData=1,
    w=>w.btnDatas[2].thisObject={},w=>w.btnDatas[2].callBack=()=>{},w=>w.btnDatas[2].label='改选目标',
    w=>w.btnList[2].label='其他',w=>w.btnList[2].onClick=null,w=>w.btnList[2].mouseEnabled=false,
    w=>w.btnList[2].background={renderVisible:false},w=>w.btnList[2].displayedInStage=false,
    w=>w.selectBtnList=null,w=>w.confirm_btn=null,w=>w.confirmBtmClick=undefined,
    w=>w.alpha=0,w=>w.confirm_btn.name='btnCancel',
  ];
  for(const edit of cases){
    const h=combat(t,[7]),w=benxiWindow(h);edit(w);
    h.start();polls(h,36);assert.deepEqual(h.calls,[],String(edit));assert.equal(h.snap().running,true,String(edit));
    h.show();h.step();h.step();assert.deepEqual(h.calls,[7,'btnOK']);
  }
});
test('028: Benxi retains payment, account, disconnect and explicit stop boundaries between actions',t=>{
  for(const edit of [(w,h)=>w.price=2,w=>w.btnDatas[0].costNum=1,w=>w.btnList[3].needPay=true,
    w=>w.DescText='消耗元宝选择',w=>w.confirm_btn.label='购买',w=>w.skill.isPaid=true,
    (w,h)=>h.account(99),(w,h)=>h.proxy.ConnId++,(w,h)=>h.proxy.ConnectedSucess1=false,
    (w,h)=>h.context.IsPvpRoguelike=true,(w,h)=>h.me.IsAiControl=true,(w,h)=>h.runner.stop()]){
    const h=combat(t,[1]),w=benxiWindow(h);
    h.start();h.poll(250);edit(w,h);polls(h);
    assert.deepEqual(h.calls,['effect:2'],String(edit));assert.equal(h.snap().running,false,String(edit));
  }
});
test('028: a second Benxi question after a close is independent, including cached window objects',t=>{
  const h=combat(t,[7]),w=benxiWindow(h);h.start();polls(h);
  w.visible=false;h.poll();
  const next=benxiWindow(h);Object.assign(w,next,{visible:true});
  h.windows.set('MultipleChoiceWindow',w);polls(h,10);
  assert.deepEqual(h.calls,Array(2).fill(['effect:2','effect:3','confirm:2,3']).flat());
});

// Classic reuses both the selector and the button widgets across questions.
// These are synthetic ids. Only the current trigger tells us what is mandatory.
function firstSkill(h, marks=[0,3], titles=['纵乱','聚袭']) {
  const ui=h.ui;
  ui.buttonBar.visible=false;
  ui.onTriggerMultiSpell=()=>assert.fail('use only the visible button');
  const rows=ui.lastTriggerSpellMultiBtnList=marks.map((Mark,Idx)=>({
    enabled:true,label:titles[Idx],thisObject:ui,callBack:ui.onTriggerMultiSpell,
    callBackParams:[{TriggerSeatId:0,FirstTriggerParam:{Idx,SpellId:50000+Idx,SeatId:0,Mark}},null,!!(Mark&1)]
  }));
  const menu=ui.spellSelector={seat:h.me,spell:null,visible:true,
    txtOptMsg:{_innerHTML:'选择<font>率先发动</font>的技能'},
    btnList:rows.map(Data=>({Data,enabled:true})),btnClick(b){h.calls.push(b.Data.label);}};
  return menu;
}
test('026: required order picks the mandatory skill once, then returns to regular play',t=>{
  const h=combat(t,[1,1,3,7]),menu=firstSkill(h);
  h.start();h.step();h.step();h.step();
  assert.deepEqual(h.calls,['聚袭']);
  assert.match(h.snap().reactions.at(-1),/选择技能.*聚袭/);
  menu.visible=false;h.ui.buttonBar.visible=true;
  h.step();h.step();assert.deepEqual(h.calls,['聚袭',3,'btnOK']);
});
test('026: order follows mandatory flags, not position, doubled clicks or recycled buttons',t=>{
  const h=combat(t,[],'response'),menu=firstSkill(h,[2,0],['必选甲','可选乙']);
  h.start();h.step();h.step();assert.deepEqual(h.calls,['必选甲']);
  const next=firstSkill(h,[0,2],['可选丙','必选丁']);
  menu.btnList.forEach((button,i)=>{button.Data=next.btnList[i].Data;});
  h.ui.spellSelector=menu;
  h.step();h.step();assert.deepEqual(h.calls,['必选甲','必选丁']);
});
test('026: skip disabled mandatory buttons and never select a voluntary skill as a fallback',t=>{
  const h=combat(t,[],'response'),menu=firstSkill(h,[2,0,2],['锁定甲','可选乙','锁定丙']);
  menu.btnList[0].enabled=false;
  h.start();h.step();h.step();assert.deepEqual(h.calls,['锁定丙']);
});
test('026: an order prompt never consents to a payment, mismatched trigger or unrelated choice',t=>{
  for(const edit of ['cost','paidPrompt','detached','otherSeat','wrongMenu','wrongCaller','missing','stale','dead','gray','disabled','optional','busy','input']){
    const h=combat(t,[],'response'),m=firstSkill(h),b=m.btnList[1],data=b.Data;
    if(edit==='cost')data.price=100;
    if(edit==='paidPrompt')m.txtOptMsg={text:'消耗元宝选择率先发动的技能'};
    if(edit==='detached')m.visible=false;
    if(edit==='otherSeat')data.callBackParams[0].TriggerSeatId=2;
    if(edit==='wrongMenu')m.txtOptMsg={text:'请选择一个技能代替手牌'};
    if(edit==='wrongCaller')data.callBack=()=>{};
    if(edit==='missing')delete data.callBackParams[0].FirstTriggerParam;
    if(edit==='stale')h.ui.lastTriggerSpellMultiBtnList=[];
    if(edit==='dead')h.me.IsDead=true;
    if(edit==='gray')b.gray=true;
    if(edit==='disabled')b.enabled=false;
    if(edit==='optional')data.callBackParams[0].FirstTriggerParam.Mark=1;
    if(edit==='busy')h.sel.SelectedCount=1;
    if(edit==='input')m.seat={Index:2};
    h.start();h.step();h.step();assert.deepEqual(h.calls,[],edit);
  }
});
function orderCancel(h,m){
  const Data={enabled:true,label:'取消',callBackParams:[null,null,false],thisObject:h.ui,callBack:h.ui.onTriggerMultiSpell};
  h.ui.lastTriggerSpellMultiBtnList.push(Data);
  m.btnList.push({enabled:true,Data});
}
test('028: confirmed zero-target contexts may differ, but any pending selection has priority',t=>{
  const empty=()=>({SelectedTargetCount:0,SelectedTargetSeatIDs:[],SelectCountMin:0,SelectCountMax:0,SelectComplete:true});
  for (const edit of [x=>x.SelectedTargetCount=1,x=>x.SelectedTargetSeatIDs=[1],x=>x.TargetSeatIDs=[2],
    x=>x.SelectCountMax=1,x=>x.SelectCallback=()=>{},x=>x.Skill={ID:3},x=>x.Card={CardId:1},
    x=>delete x.SelectCountMin,x=>delete x.SelectedTargetCount]){
    const h=combat(t,[1,1,2,7]),m=firstSkill(h);
    h.ui.buttonBar.visible=true;
    h.ui.SelectSeatContext=empty();h.scene.seatContainer.SelectContext=empty();
    edit(h.ui.SelectSeatContext);h.start();h.poll(9000);
    assert.equal(h.snap().running,true);assert.deepEqual(h.calls,[],String(edit));
    h.ui.SelectSeatContext=empty();
    h.poll();h.poll(250);assert.deepEqual(h.calls,['聚袭'],String(edit));
    m.visible=false;h.ui.SelectSeatContext=h.scene.seatContainer.SelectContext=null;
    h.step();h.step();assert.deepEqual(h.calls,['聚袭',7,'btnOK']);
  }
});
test('028: pooled order widgets with fresh wrappers do not starve or duplicate a choice',t=>{
  const h=combat(t,[7]),m=firstSkill(h);
  h.start({delay:5000});
  for(let j=0;j<44;j++){
    const rows=h.ui.lastTriggerSpellMultiBtnList=h.ui.lastTriggerSpellMultiBtnList.map(row=>({...row}));
    m.btnList=rows.map(Data=>({Data,enabled:true,parent:m}));
    h.poll(250);
    assert.deepEqual(h.calls,['聚袭']);
  }
  assert.equal(h.snap().running,true);
});
test('028: optional order requires a bound cancel or a safe effect, with the same deadline protections',t=>{
  for(const kind of ['unknown','benxi','cancel disabled','cancel alone','mixed','detached','foreign','paid','reused message']){
    const h=combat(t,[7]),m=firstSkill(h,[0,1],['纵乱',kind==='benxi'?'奔袭':'聚袭']);
    if(kind==='benxi')m.btnList[1].Data.callBackParams[0].FirstTriggerParam.SpellId=482;
    orderCancel(h,m);const cancel=m.btnList[2];
    if(kind==='cancel disabled')cancel.enabled=false;
    if(kind==='cancel alone')h.ui.lastTriggerSpellMultiBtnList.pop();
    if(kind==='mixed')m.btnList[0].Data.callBackParams[0].FirstTriggerParam.Mark=3;
    if(kind==='detached')cancel.parent=null;
    if(kind==='foreign')cancel.Data.thisObject={};
    if(kind==='paid')cancel.Data.price=3;
    if(kind==='reused message')m.btnList[1].Data.callBackParams[0]=m.btnList[0].Data.callBackParams[0];
    h.start({delay:5000});h.poll(250);h.poll(8900);
    assert.deepEqual(h.calls,kind==='benxi'?['奔袭']:kind==='unknown'?['取消']:[],kind);
    assert.equal(h.snap().running,kind!=='paid',kind);
  }
});
test('028: a covered skill window yields only until it becomes the verified front window',t=>{
  const h=combat(t,[3]),w=benxiWindow(h),old={parent:h.stage};
  h.windows.set('SelectCardWindow',old);h.wm.LastWindow=old;
  h.start();h.poll(9000);assert.deepEqual(h.calls,[]);assert.equal(h.snap().running,true);
  assert.match(h.snap().status,/重叠窗口/);
  h.wm.LastWindow=w;h.wm.CurrentGameWindow=old;polls(h);
  assert.deepEqual(h.calls,[]);
  h.wm.CurrentGameWindow=w;polls(h);
  assert.deepEqual(h.calls,['effect:2','effect:3','confirm:2,3']);
});
test('028: order followed immediately by Benxi defers the original card bar until both are gone',t=>{
  const h=combat(t,[1,1,2,7]),m=firstSkill(h);
  h.ui.buttonBar.visible=true;
  const click=m.btnClick;
  m.btnClick=function(b){click.call(this,b);m.visible=false;benxiWindow(h);};
  h.start();polls(h,8);
  assert.deepEqual(h.calls,['聚袭','effect:2','effect:3','confirm:2,3']);
  h.show();h.step();h.step();
  assert.deepEqual(h.calls.slice(-2),[7,'btnOK']);assert.equal(h.snap().running,true);
});
test('028: write-only partial menu blocks the previous card bar or a stale cancel until all rows match',t=>{
  const h=combat(t,[7]),m=firstSkill(h,[0,0]);
  h.ui.buttonBar.visible=true;orderCancel(h,m);
  m.txtOptMsg={set innerHTML(x){}};
  const buttons=m.btnList;m.btnList=[];
  h.start();polls(h,12);assert.deepEqual(h.calls,[]);
  m.btnList=[buttons[0],buttons[2]];polls(h,36);
  assert.equal(h.snap().running,true);assert.deepEqual(h.calls,[]);
  m.btnList=buttons;polls(h,3);assert.deepEqual(h.calls,['取消']);
  m.visible=false;h.step();h.step();assert.deepEqual(h.calls,['取消',7,'btnOK']);
});
test('028: normal Benxi invocation checks active skill, cost, selection and seat',t=>{
  for (const kind of ['ok','foreign','charge','hand','alien skill']){
    const h=combat(t,[],'response'),bar=h.ui.buttonBar;
    h.ui.SpellTouch_ConfirmResult=()=>{};
    bar.resultFuncs=[h.ui.SpellTouch_ConfirmResult];bar.thisObj=h.ui;
    bar.txtOptMsg={text:'是否发动【奔袭】？'};bar.btns[0].enabled=true;
    const current=h.context.LastActivateSpell={ID:482,Seat:h.me,Name:'奔袭'};
    if(kind==='foreign')current.Seat={Index:2};
    if(kind==='charge')current.cost=7;
    if(kind==='hand')h.sel.SelectedCount=1;
    if(kind==='alien skill')current.ID=41;
    h.start();h.step();h.step();
    assert.deepEqual(h.calls,kind==='ok'?['btnOK']:[],kind);
  }
});
test('028: a late change between the two Benxi observations cannot issue a stale click',t=>{
  const h=combat(t,[7]),w=benxiWindow(h);
  h.start();let reads=0;
  Object.defineProperty(w.btnList[2],'enabled',{get(){if(++reads===1)w.btnDatas[0].price=100;return true;}});
  h.poll(250);assert.ok(reads>=1);assert.deepEqual(h.calls,[]);
  h.poll(250);assert.equal(h.snap().running,false);assert.match(h.snap().status,/消耗/);
});
test('028: an ambiguous checkbox handler failure stops safely without trying the click again',t=>{
  const h=combat(t,[7]),w=benxiWindow(h);
  w.btnList[2].onClick=()=>{h.calls.push('once');throw Error('late failure');};
  h.start();polls(h);
  assert.deepEqual(h.calls,['once']);assert.equal(h.snap().running,false);assert.match(h.snap().status,/操作结果不明/);
});
test('026: optional order with cancel and manual rebirth keep their original boundaries',t=>{
  const h=combat(t,[],'response'),m=firstSkill(h,[1,0]);
  orderCancel(h,m);
  h.start();h.step();h.step();assert.deepEqual(h.calls,['取消']);
  const u=combat(t,[],'response'),r=firstSkill(u,[0,2],['可选甲','重生']);
  r.btnList[1].Data.callBackParams[0].FirstTriggerParam.SpellId=3324;u.me.Hp=0;
  u.start({rebirth:'manual'});u.step();assert.deepEqual(u.calls,[]);assert.equal(u.snap().running,false);
});

function askRebirth(h) {
  const ui=h.ui, bar=ui.buttonBar;
  delete ui.cardContainer.SelectContext;
  ui.SpellTouch_ConfirmResult=()=>{};
  h.me.LastAskSkill={ID:3}; // previous rescue, not the active question
  Object.assign(bar,{thisObj:ui,resultFuncs:[ui.SpellTouch_ConfirmResult],
    txtOptMsg:{text:'',_innerHTML:"是否发动<font color='#ffff00'>重生</font>"}});
  bar.btns[0].enabled=true;bar.btns[1].enabled=false;
  h.scene.SelfSeatUi=ui;
  return bar;
}
test('025: Chaos first hit goes straight to self-rescue, then Rebirth using the same button bar',t=>{
  const h=combat(t,[1],'response');
  h.cards[0].Activated=false;h.me.Hp=-1;h.me.NeedTaoCount=2;
  h.ctx.Message='你已濒死，请使用桃或酒自救';
  h.start();h.step();
  assert.deepEqual(h.calls,['btnCancel']);
  const bar=askRebirth(h);h.step();h.step();h.step();
  assert.deepEqual(h.calls,['btnCancel','btnOK']);
  assert.match(h.snap().reactions.join('/'),/无可用桃酒.*重生/);
  bar.visible=false;h.me.Hp=2;
  h.step();h.result();h.step();assert.match(h.snap().reactions.at(-1),/重生/);
});
test('025: Rebirth works with Classic label, with verified callback alone and when player is still at zero',t=>{
  for (const style of ['text','bound','html']) {
    const h=combat(t,[],'response');h.me.Hp=0;const bar=askRebirth(h);
    if (style==='text') {bar.txtOptMsg={text:'是否发动【重生】？'};delete bar.resultFuncs;}
    if (style==='bound') {
      bar.txtOptMsg={};
      h.context.LastActivateSpell={ID:3324};
    }
    h.start();h.step();h.step();assert.deepEqual(h.calls,['btnOK']);
  }
});
test('025: manual, not dying, spent skill, hidden buttons, a conflicting skill and paid revival never auto-confirm',t=>{
  for (const what of ['manual','healthy','spent','hidden','conflict','payment','cost','dead','otherCallback','noActivePrompt']) {
    const h=combat(t,[],'response');h.me.Hp=-1;
    const bar=askRebirth(h);
    if (what==='healthy') h.me.Hp=2;
    if (what==='spent') bar.btns[0].enabled=false;
    if (what==='hidden') bar.visible=false;
    if (what==='conflict') h.context.LastActivateSpell={ID:208};
    if (what==='payment') bar.txtOptMsg.text=bar.txtOptMsg._innerHTML='是否消耗100元宝购买复活';
    if (what==='cost') bar.btns[0].cost=5;
    if (what==='dead') h.me.IsDead=true;
    if (what==='otherCallback') bar.resultFuncs=[()=>{}];
    if (what==='noActivePrompt') {bar.txtOptMsg={};h.me.LastAskSkill={ID:3324};}
    h.start({rebirth:what==='manual'?'manual':'auto'});h.step();h.step();
    assert.deepEqual(h.calls,[],what);
    if (what==='manual') {assert.equal(h.snap().running,false);assert.match(h.snap().status,/手动处理重生/);}
  }
});
test('025: legal Peach and Wine self-rescue precede passing, never heal another seat',t=>{
  for(const id of [3,82]){
    const h=combat(t,[1,id],'response');h.me.Hp=0;h.ctx.Message='濒死，请求桃或酒';
    h.start();h.step();h.step();assert.deepEqual(h.calls,[id,'btnOK']);
    const u=combat(t,[id],'response');u.ctx.Message='其他角色求桃';
    u.start();u.step();assert.deepEqual(u.calls,['btnCancel']);
  }
});
test('025: multi-trigger menu selects a verified free Rebirth before draw or cancel',t=>{
  const h=combat(t,[],'response');h.me.Hp=-1;
  const btn={name:'rebirth',enabled:true,data:{label:'重生',callBackParams:[{FirstTriggerParam:{SpellId:3324,SeatId:0}}]}};
  h.ui.spellSelector={btnList:[{name:'btnCancel',enabled:true},btn,{label:'摸一张牌',enabled:true}],btnClick(b){h.calls.push(b.name);}};
  h.start();h.step();h.step();assert.deepEqual(h.calls,['rebirth']);
});
test('025: explicit draw triggers work, arbitrary confirmations are still declined',t=>{
  for(const x of ['集智','连营','闭月','枭姬','未知技能']){
    const h=combat(t,[],'response');
    const bar=askRebirth(h);bar.txtOptMsg={text:'是否发动'+x};
    h.start();h.step();h.step();
    assert.deepEqual(h.calls,[x==='未知技能'?'btnCancel':'btnOK']);
  }
});
function dragonFixture(t,ids,question,phase='response') {
  const h=combat(t,ids,phase);
  h.ctx.Message=question;
  const button={activated:true,Skill:{ID:37,Name:'龙胆'},onMouse(){
    h.calls.push('龙胆');this.Selected=true;h.ui.selectedSkillItem=this;
    h.ui.cardContainer.SelectContext={Purpose:'general',Skill:this.Skill,CardSelector:h.sel,Message:'请选择要转化的牌'};
    for(const c of h.cards)c.Activated=true;
  }};
  h.ui.skillItems=[button];
  for(const c of h.cards)c.Activated=false;
  h.ui.buttonBar.btns[1].enabled=phase==='deal';
  return {...h,button};
}
test('025: Longdan converts only a highlighted physical card for the current demand, not a raw mismatched response',t=>{
  for(const [id,asked] of [[1,'闪'],[11111,'闪'],[2,'杀']]){
    const h=dragonFixture(t,[id],'请打出一张【'+asked+'】');
    h.start();h.step();h.step();h.sel.TurnCard={FirstSkillId:asked==='闪'?2:1,IsVirtualCard:true};h.step();h.step();
    assert.deepEqual(h.calls,['龙胆',id,'btnOK']);
  }
});
test('025: normal Dodge first, forbidden or disabled conversion never starts, no material does not loop',t=>{
  for(const what of ['normal','disabled','forbidden','noCard','different']){
    const h=dragonFixture(t,[what==='normal'?2:1],what==='forbidden'?'不能响应，请打出闪':'请打出一张闪');
    if (what==='normal')h.cards[0].Activated=true;
    if (what==='disabled')h.button.activated=false;
    if (what==='different')h.button.Skill.ID=940;
    h.start();h.step();
    if(what==='noCard')h.cards[0].Activated=false;
    h.step();h.step();h.step();
    assert.deepEqual(h.calls,what==='normal'?[2,'btnOK']:what==='noCard'?['龙胆','btnCancel']:['btnCancel'],what);
  }
});
test('025: native Longdan attack uses a spare Dodge, only a verified enemy and one OK',t=>{
  const h=dragonFixture(t,[2,2],'出牌阶段','deal');
  h.start();h.step();h.step();
  h.ui.SelectSeatContext={Skill:h.button.Skill,SelectComplete:false};
  h.step();h.step();h.step();
  assert.deepEqual(h.calls,['龙胆',2,'target3','btnOK']);
  const u=dragonFixture(t,[2],'出牌阶段','deal');
  u.start();u.step();assert.deepEqual(u.calls,['btnDiscard']);
});
test('025: Chongzhen is accepted on an enemy, never on an ally or an unknown mixed-table seat',t=>{
  for (const [ids,expected] of [[[2],'btnOK'],[[1],'btnCancel'],[[],'btnCancel']]){
    const h=combat(t,[],'response');const bar=askRebirth(h);
    bar.txtOptMsg={text:'是否发动冲阵'};
    h.context.LastActivateSpell={ID:208,LastUseTargetFromServer:ids};
    h.start();h.step();assert.deepEqual(h.calls,[expected]);
  }
});

// Multi-trigger prompts replace the bar. A retained empty selection context
// and a write-only Laya caption are different from a live selection or a
// different question. The owner, exact row references and callback all matter.
test('027: the visible first-skill dialog survives an empty target context',t=>{
  for(const variant of ['old seat layer','old seat UI','empty agreed seats','write-only caption','prompt markup','cleared Classic']){
    const h=combat(t,[1,1,3,7]),m=firstSkill(h),empty={SelectedTargetSeatIDs:[]};
    if(variant==='cleared Classic'){
      h.ui.SelectSeatContext=h.scene.seatContainer.SelectContext={
        get SelectedTargetSeatIDs(){return [];},get SelectedTargetCount(){return 0;},
        SelectCountMin:0,SelectCountMax:0,get SelectComplete(){return this.SelectedTargetCount===0;},
        Skill:null,Card:null,selectCallback:null,
      };
      m.txtOptMsg={set innerHTML(v){}};
      for(const button of m.btnList){
        const msg=button.Data.callBackParams[0];msg.TriggerSpellData=[msg.FirstTriggerParam];delete msg.FirstTriggerParam;
      }
    }
    if(variant==='old seat layer'||variant==='empty agreed seats')h.scene.seatContainer.SelectContext=empty;
    if(variant==='old seat UI'||variant==='empty agreed seats')h.ui.SelectSeatContext=empty;
    if(variant==='write-only caption')m.txtOptMsg={set innerHTML(x){}};
    if(variant==='prompt markup')m.txtOptMsg={innerHTML:'请 选择&#160;率先发\u200b动的技能：'};
    h.start();h.step();h.step();h.step();
    assert.deepEqual(h.calls,['聚袭'],variant+' · '+h.snap().status);
    assert.equal(h.snap().moves,1);
    m.visible=false;h.ui.buttonBar.visible=true;
    delete h.scene.seatContainer.SelectContext;delete h.ui.SelectSeatContext;
    h.step();h.step();assert.deepEqual(h.calls,['聚袭',3,'btnOK']);
  }
});
test('027: never infer a mandatory spell from two labels or discard a real selection',t=>{
 for(const bad of ['no header or binding','no caption or caller','missing row','mixed rows','wrong menu parent','seat mismatch','mismatched layers',
  'selected target','target card','target skill','selected card','turn card','seat list','no actor','unknown bit','paid','disabled parent','stale callback',
  'target handler','conditional max','missing bounds','pending seat','invisible background','kept gray']){
   const h=combat(t,[1,1,3,7]),m=firstSkill(h),b=m.btnList[1],d=b.Data;
   const empty=h.ui.SelectSeatContext={SelectedTargetSeatIDs:[]};
   if(bad==='no header or binding'){m.txtOptMsg={};delete h.ui.lastTriggerSpellMultiBtnList;}
   if(bad==='no caption or caller'){m.txtOptMsg={};delete d.thisObject;}
   if(bad==='missing row')h.ui.lastTriggerSpellMultiBtnList.pop();
   if(bad==='mixed rows')h.ui.lastTriggerSpellMultiBtnList.reverse();
   if(bad==='wrong menu parent')b.parent={};
   if(bad==='seat mismatch')d.callBackParams[0].FirstTriggerParam.SeatId=1;
   if(bad==='mismatched layers')h.scene.seatContainer.SelectContext={};
   if(bad==='selected target')empty.SelectedTargetSeatIDs=[2];
   if(bad==='target card')empty.Card={CardId:22};
   if(bad==='target skill')empty.Skill={ID:4};
   if(bad==='target handler')empty.selectCallback=()=>{};
   if(bad==='conditional max')Object.assign(empty,{SelectCountMin:0,SelectCountMax:1,SelectedTargetCount:0,SelectComplete:true});
   if(bad==='missing bounds')empty.SelectComplete=true;
   if(bad==='pending seat')empty.SelectedTargetCount=1;
   if(bad==='invisible background')b.background={renderVisible:false};
   if(bad==='kept gray')b.keepGray=true;
   if(bad==='selected card')h.cards[0].Card.Selected=true;
   if(bad==='turn card')h.sel.TurnCard={};
   if(bad==='seat list')h.scene.seatContainer.seatUIs[2].seat.Selected=true;
   if(bad==='no actor')delete d.callBackParams[0].TriggerSeatId;
   if(bad==='unknown bit')d.callBackParams[0].FirstTriggerParam.Mark=1;
   if(bad==='paid')m.btnList[0].price=100;
   if(bad==='disabled parent')m.disabled=true;
   if(bad==='stale callback')d.callBack=()=>{};
   h.start();h.step();h.step();assert.deepEqual(h.calls,[],bad);
 }
});
test('028: unresolved skill order reports its reason, survives 8s and resumes once the flag arrives',t=>{
 const h=combat(t,[],'response'),m=firstSkill(h);
 m.btnList[1].Data.callBackParams[0].FirstTriggerParam.Mark=1;
 h.start();h.step();h.step();assert.deepEqual(h.calls,[]);
 assert.match(h.snap().status,/必选/);
  h.poll(9000);assert.equal(h.snap().running,true);
  assert.match(h.snap().status,/技能顺序.*自动继续/);
  assert.match(h.snap().lastConflict,/必选/);
  m.btnList[1].Data.callBackParams[0].FirstTriggerParam.Mark=3;
  h.step();h.step();assert.deepEqual(h.calls,['聚袭']);
});
test('027: a replacement question is distinct even if the label and button widgets are reused',t=>{
 const h=combat(t,[],'response'),m=firstSkill(h);
 h.start();h.step();h.step();assert.deepEqual(h.calls,['聚袭']);
 for (const b of m.btnList) b.Data.callBackParams[0]={...b.Data.callBackParams[0]};
 h.step();h.step();assert.deepEqual(h.calls,['聚袭','聚袭']);
});
test('027: no second order decision when the same messages redraw with another available button',t=>{
  const h=combat(t,[],'response'),m=firstSkill(h,[2,2]);
  h.start();h.step();h.step();assert.deepEqual(h.calls,['纵乱']);
  m.btnList[0].enabled=false;
  h.step();h.step();assert.deepEqual(h.calls,['纵乱']);
  // Redrawing data wrappers must not repeat a submitted question.
  for(const [i,b] of m.btnList.entries()){
    b.Data=h.ui.lastTriggerSpellMultiBtnList[i]={...b.Data};
    b.enabled=true;
  }
  h.step();h.step();assert.deepEqual(h.calls,['纵乱']);
  assert.equal(h.snap().moves,1);
});
test('028: a redrawing conflict never dispatches or defeats the absolute battle deadline',t=>{
  const h=combat(t,[],'response');
  firstSkill(h,[1,1]);h.start({minutes:1,idle:30});
  for(let j=0;j<10&&h.snap().running;j++){
    firstSkill(h,[1,1]);
    h.poll(1000);
  }
  assert.equal(h.snap().running,true);
  assert.match(h.snap().status,/技能顺序.*自动继续/);assert.deepEqual(h.calls,[]);
  for(let j=0;j<4;j++)h.poll(10000);
  assert.equal(h.snap().running,true);
  h.poll(10000);assert.equal(h.snap().running,false);
  assert.match(h.snap().status,/时长上限/);assert.deepEqual(h.calls,[]);
});
test('028: distinct questions are each submitted once even across delayed acknowledgement',t=>{
  const h=combat(t,[],'response');
  firstSkill(h,[2,2]);h.start();h.step();
  h.poll(7400);assert.deepEqual(h.calls,['纵乱']);
  firstSkill(h,[0,2]);h.step();
  assert.equal(h.snap().running,true);
  assert.deepEqual(h.calls,['纵乱','聚袭']);
  h.poll(8100);assert.equal(h.snap().running,true);
  assert.match(h.snap().status,/已提交/);
  assert.deepEqual(h.calls,['纵乱','聚袭']);
  firstSkill(h,[2,2]);h.step();h.step();
  assert.deepEqual(h.calls,['纵乱','聚袭','纵乱']);
});
test('027: half-mounted menu blocks the old bar and reports non-identifying counts',t=>{
  const h=combat(t,[1,1,3,7]),m=firstSkill(h),rows=m.btnList;
  h.ui.buttonBar.visible=true;m.btnList=[];
  h.start();h.step();h.step();assert.deepEqual(h.calls,[]);
  assert.match(h.snap().status,/等待按钮加载/);
  m.btnList=rows;
  assert.match(describe(h.toolContext),/技能顺序 · 可用 2\/2 · 标为必选 1 · 回调项 2/);
  h.step();h.step();assert.deepEqual(h.calls,['聚袭']);
});
test('027: stale cancel, changed marks and a newly attached charge cannot consume a selection',t=>{
  for(const scenario of ['old cancel','payment','new flag','seat','detached']){
    const h=combat(t,[],'response'),m=firstSkill(h);
    h.start();
    if(scenario==='old cancel')m.btnList.push({enabled:true,Data:{label:'取消',callBackParams:[null]}});
    if(scenario==='payment')m.btnList[1].Data.cost=2;
    if(scenario==='new flag')m.btnList[1].Data.callBackParams[0].FirstTriggerParam.Mark=1;
    if(scenario==='seat')h.me.Index=2;
    if(scenario==='detached')m.parent=null;
    h.step();h.step();assert.deepEqual(h.calls,[],scenario);assert.equal(h.snap().moves,0);
  }
});
test('027: a second observation rejects a widget rebound between planning and issuing',t=>{
  const h=combat(t,[],'response'),m=firstSkill(h),b=m.btnList[1],d=b.Data;
  h.start();
  let n=0;
  Object.defineProperty(b,'Data',{get(){if(++n>2)return {...d,cost:1};return d;}});
  h.poll(1000);
  assert.ok(n>2);
  assert.deepEqual(h.calls,[]);assert.equal(h.snap().moves,0);
});
test('027: an explicit same-tier preference still outranks the learned fifth-rank tiebreaker',t=>{
  for(const [heroes,expected] of [['',400],['2019',2019]]){
    const h=fixture(t);h.m.SeasonVo.seasonId=3;
    const w=h.generals(h.hero(2019,'赵云'),h.hero(400,'严颜'));
    w.getGeneralRank=()=>4;h.start({heroes,missing:'first'});h.step();
    assert.deepEqual(h.calls,['pick'+expected]);
  }
});
test('027: Sun Jian opening uses the observed groups and sends the winning native row only',t=>{
  const h=fixture(t);h.m.SeasonVo.seasonId=3;
  const w=h.generals(h.hero(2038,'孙坚'));
  w.getGeneralRank=()=>3;h.start();h.step();h.step();
  assert.deepEqual(h.calls,['pick2038','confirm']);
  h.scene.SceneName='RogueSmallMapScene';
  h.m.UserGameData={myGeneral:{uGeneralId:2038,uMaxHp:4,uHpSave:4},itemId:[]};
  h.m.GetAllSkillInfo=()=>({userSkills:[],exCtn:4,maxEx:4});
  const incoming=[2226,2112,2160].map(id=>({id}));
  h.show('RogueAwardSelectWindow',{
    curSelectItemDatas:incoming,selectMaxNum:1,curSelectedGroupIndex:0,
    msg:{data:[{type:6,subData:incoming},{type:6,subData:[{id:2210}]},{type:6,subData:[{id:2211}]}]},
    sureBtn:{enabled:true},selectedDataDic:{getNumberKey:()=>null},selectPanel:{visible:true},
    SelectItemList:incoming.map(Data=>({enabled:true,Data})),clickSelectGroupItem:x=>h.calls.push(x)
  });
  h.step();h.step();
  assert.equal(h.calls.length,3);assert.equal(h.calls[2],incoming[2]);
  assert.match(h.snap().last,/招募后勤.*同局选项复演/);
});

test('item expenditure prompts veto both fallback draws and dodge selection', t => {
  for (const prompt of ['消耗1张换将卡', '消耗1个道具', '消耗 <b>两</b>&nbsp;张换将卡', '消耗３件道具']) {
    for (const menu of [true, false]) {
      const h = combat(t, [2], 'response');
      if (menu) {
        h.ui.spellSelector = {
          btnList: [{ enabled: true, data: { label: '摸一张牌' } }],
          txtOptMsg: { text: prompt },
          btnClick() { h.calls.push('draw'); },
        };
      } else {
        h.ctx.Message = prompt;
        h.ui.buttonBar.txtOptMsg = { text: '请打出闪' };
      }
      h.start(); h.step(); h.step();
      assert.deepEqual(h.calls, [], prompt);
      assert.equal(h.snap().running, false, prompt);
    }
  }
});
