// Offline Laya exercise. Extract only the named methods, never boot the game
// or attach to an account. The native manager boundary is replaced by a log.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'esbuild';

const dir = 'test-results/draw-fast';
await mkdir(dir, { recursive: true });
const client = await readFile(process.env.SGS_CLIENT_SOURCE || '.tmp/draw-fast/source/sgsGame_a.js', 'utf8');
const hash = createHash('sha256').update(client).digest('hex');
const engine = process.env.SGS_LAYA_CORE || join(process.env.TEMP, 'sgsres/game/laya.core.min.js');
const names = Object.fromEntries([...client.matchAll(/this\.r\("(\w+)",(\w+)\)/g)].map(m => [m[1], m[2]]));
const award = client.match(/this\.awardUI=new (\w+)[,;].{0,110}this\.awardUI\.pos\(0,-5\)/)?.[1];
const specs = {
  TianGongWindow: 'btnClick',
  BlessNewWindowView: 'onDrawBtnClick checkDrawClickAllowed blessBtnClick',
  BlessNewWindow: 'blessBtnClick',
  XunBaoGeWindow: 'TroveBtnClilk',
  ChessWindow: 'oneBtnClick tenBtnClick',
  TreasureNewWindow: 'onClickOneBtn onClickBigBtn getFirstNotOpenCardIndex onUpdateCardsInfo isAllCardsOpened afterCardsFlipDone hasActiveFlipChain autoReset autoResetTimerCB',
  Treasure2026View: 'onOneClick onTenClick sendDraw duobaoResult finishDraw',
  TreasureView: 'onSigleClick onTenClick duobaoResult',
};
function extract(name, method) {
  const id = name === 'TianGongWindow' ? award : names[name];
  const start = client.indexOf('class ' + id + ' extends');
  assert.ok(start >= 0, name);
  const body = client.slice(start, client.indexOf('class ', start + 12));
  const at = body.search(new RegExp('(?:^|[};])' + method + '\\([^()]*\\)\\{'));
  assert.ok(at >= 0, name + '.' + method);
  let i = body.indexOf('{', at), depth = 1;
  while (depth && ++i < body.length) depth += Number(body[i] === '{') - Number(body[i] === '}');
  return body.slice(at + 1, i + 1);
}
const methods = Object.fromEntries(Object.entries(specs).map(([name, keys]) =>
  [name, keys.split(' ').map(key => extract(name, key))]));
const bundle = await build({ stdin: { contents: [
  "export { ResourceScope } from './src/core/resources.js'",
  "export { ThemeRegistry } from './src/core/themes.js'",
  "export { createNativeTheme } from './src/ui/native-theme.js'",
  "export { createEffectController } from './src/plugins/effects/native.js'",
].join('\n'), resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', globalName: 'Fixtures' });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [], results = [];
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 650 }, hasTouch: true });
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => route.abort());
  await page.addScriptTag({ path: engine });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(methods => {
    Laya.init(1080, 650);
    Laya.stage.bgColor = '#292c30';
    const scope = new Fixtures.ResourceScope(), settings = { get: (_, v) => v, set() {} };
    const themes = new Fixtures.ThemeRegistry(settings);
    const nativeTheme = Fixtures.createNativeTheme({ themes, scope, window });
    const dispatcher = new Laya.EventDispatcher(), proxy = new Laya.EventDispatcher();
    const scene = Laya.stage.addChild(new Laya.Sprite()), goods = new Laya.EventDispatcher();
    const state = window.draw = { log: [], rewards: [], stock: 100, modal: 0, account: 1, scope, themes, goods, proxy };
    const record = (n, index) => state.log.push([n, index ?? null]);
    const manager = Object.assign(new Laya.EventDispatcher(), {
      CanFreeBless: () => false, IsInBlessTime: () => true, GetQifuTenDrawNum: () => 10, MyBlessDengCtn: () => state.stock,
      GetLocalSkipData: () => 0, GetIsInServerActivityTimeById: () => true, HasOwnAllBigReward: () => false,
      IsFreeDraw: () => false, MyXunBaoGeKeyNum: () => state.stock, GetGoodsNumByBaseID: () => state.stock,
      GetGoodsNumByFourID: () => state.stock, GetCommonVO: () => ({ ItemId: 1 }), D: () => ({ name: '道具', yuanbao: 10 }),
      BuyBySimpleWin() { state.modal++; }, GetEffectSound() {}, ShowTextPrompt() { state.blocked++; },
      sendQifuDrawReq: (_, n) => record(n), SendClientQifuReq: n => record(n),
      SendClientSecretExploreReq: (_, n) => record(n), SendClientXunBaoGeDrawReq: (_, n) => record(n),
      ClientChessExploreReq: (_, n) => record(n),
      TreasureInfoVo: { SessionId: 7, Cost1: 1, Cost5: 5 },
      SendOpenTreasureCard: (_, __, n, index) => record(n, index), SendResetTreasureCard: () => record('reset'),
      getRound: () => ({ round_id: 7 }), toClientDuobaoDropReq(ten) { this.Drawing = true; record(ten ? 10 : 1); },
      applyDrawResult() { this.Drawing = false; state.view.duobaoResult(); }, onDrawError() { this.Drawing = false; },
      ClearRewardGoods() {}, DelayPopWin() {},
    });
    state.manager = manager;
    const service = { I: () => manager, NORMAL: 0, RECORDING: 1, Self: { GetYuanBaoTxt() {} },
      PlayEffectSound() {}, getFourId: n => n, F() {}, ShowTextPrompt() { state.blocked++; } };
    const classes = {};
    for (const [name, parts] of Object.entries(methods)) {
      const body = parts.join('\n');
      const aliases = [...new Set([...body.matchAll(/\b([A-Za-z_$]\w*)\.(?:I\(\)|Self\.|RECORDING|PlayEffectSound|ShowTextPrompt|getFourId|F\(|NEW_DUOBAO_POP_DELAY|TREASUREANIPLAY|YuanBao|UserYuanBao|UserBindYuanBao|BLESSNEW_CONFIRM_BUY|DuoBaoGiftID|DuoBaoSupGiftID)/g)].map(m => m[1]))];
      classes[name] = Function(...aliases, 'return class extends Laya.Sprite {' + body + '}')(...aliases.map(() => service));
    }
    const table = new Map();
    dispatcher.on('OPEN_WINDOW', { WindowInstanceDict: { getStringKey: key => table.get(key) } }, () => {});
    Object.assign(goods, {
      ShowPopGoods(list, type) { state.rewards.push(type); }, userGoodshintNfRep() {},
      ShowBlessOpenReplaceInfo() {}, ShowQytOpenReplaceInfo() {}, ShowXbgOpenReplaceInfo() {},
    });
    proxy.on('DbsCcUserGoodshintNtf', goods, goods.userGoodshintNfRep);
    const ctx = { window, scope, settings, ui: { nativeTheme }, game: {
      getScene: () => scene, getDispatcher: () => dispatcher, getServerProxy: () => proxy, getSelf: () => ({ ClientId: state.account }),
      getClass: name => classes[name], getSeatUIs: () => [],
    }};
    state.controller = Fixtures.createEffectController(ctx);
    const entries = {
      TianGongWindow: ['oneBtn', 'mutiBtn', 'btnClick', 'btnClick', 330, 617, 450, 'btnsSp'],
      BlessNewWindowView: ['blessOneBtn', 'blessTenBtn', 'onDrawBtnClick', 'onDrawBtnClick', 350, 572, 506, 'btnSp'],
      BlessNewWindow: ['blessOneBtn', 'blessTenBtn', 'blessBtnClick', 'blessBtnClick', 505, 730, 440],
      XunBaoGeWindow: ['troveOneBtn', 'troveTenBtn', 'TroveBtnClilk', 'TroveBtnClilk', 325, 597, 500],
      ChessWindow: ['oneBtn', 'tenBtn', 'oneBtnClick', 'tenBtnClick', 627, 797, 430, 'conSps'],
      TreasureNewWindow: ['oneBtnBG', 'allBtnBG', 'onClickOneBtn', 'onClickBigBtn', 308, 615, 500],
      Treasure2026View: ['sigleBtn', 'tenBtn', 'onOneClick', 'onTenClick', 225, 430, 400],
      TreasureView: ['sigleBtn', 'tenBtn', 'onSigleClick', 'onTenClick', 40, 245, 456],
    };
    state.open = name => {
      state.log = []; state.blocked = 0; state.rewards = []; manager.Drawing = false;
      const view = state.view = new classes[name]();
      if (name === 'BlessNewWindow') Object.assign(manager, { CanFreeBless: false, MyBlessDengCtn: 100 });
      const [a, b, m, n, x, z, y, layer] = entries[name];
      const activity = name === 'TreasureView' || name === 'Treasure2026View';
      const host = state.host = scene.addChild(activity || name === 'TianGongWindow' ? new Laya.Sprite() : view);
      if (host !== view) host.addChild(view);
      if (activity) host.viewStack = { displayedChild: view };
      if (name === 'TianGongWindow') host.awardUI = view;
      view.size(1080, 630);
      state.layer = layer ? view[layer] = view.addChild(new Laya.Sprite()).size(1080, 630) : view;
      const noop = () => {};
      const unexpected = () => { throw Error('unexpected animation in ' + name); };
      Object.assign(view, { mode: 0, selectId: 7, tabId: 7, config: { Id: 7 }, baseData: {}, vo: { Id: 7, GetItemCount: 1 },
        needItemCtn: 1, mutiTimes: 10, drawClickCount: 0, drawClickInterval: {}, drawClickCooldown: {},
        confirmBuy: unexpected, EaseAnimationStart: unexpected, beginDeferFloorTimesUpdate: noop, rewardsRep: unexpected, RewardsRep: unexpected,
        getTicketCost: () => ({ enough: true }), manager, manger: manager, barID: 7, itemUIs: [], stopAnimation: noop,
        createActionList: () => [[1]], runActionList: unexpected, setBtnPlayState: noop, refreshPoolOwnership: noop,
        showRewardPop: () => state.rewards.push(2072), refreshLuck: noop, refreshTicket: noop, onJumpClick: () => state.rewards.push(60), setJumpBtnState: noop,
        curCommonVO: { IsInActivityTime: true, id: 7 }, activityVo: manager.TreasureInfoVo, notOpenNum: 5,
        cardViewVos: Array.from({ length: 5 }, () => ({ Card: 0 })), lastCardIds: [0,0,0,0,0],
        cardViews: Array.from({ length: 5 }, () => ({ cardImg: {}, SetInfo: noop, playCardOpenEffect: unexpected, onFlipEffectStop: noop })),
        giftItem: { giftEffect: {}, hasPendingUpgradeEffect: () => false, playPendingUpgrade: noop, onGiftEffectStop: noop, playGiftAnimation: unexpected },
        armPriceHold: noop, playAllCardsOpenEffect: unexpected, schedulePaikuangEarly: noop, playAreaOnce: noop, lockAllBtnForFlipAnimation: noop,
        unlockAllBtn: noop, scheduleCoinFly: noop, playGiftCoinBurst: noop, releaseGoodsPopAfterSettle: noop, tryFlushPriceOwned: noop,
        playGiftRewardEffect: noop, delayGoodsPopForSettle: noop, refreshPaikuangLoops: noop, getShopCarouselCostId: () => 0 });
      if (name === 'TreasureNewWindow') {
        for (const key of ['playAllCardsOpenEffect', 'schedulePaikuangEarly', 'playAreaOnce', 'lockAllBtnForFlipAnimation',
          'unlockAllBtn', 'scheduleCoinFly', 'playGiftCoinBurst', 'releaseGoodsPopAfterSettle', 'tryFlushPriceOwned', 'refreshPaikuangLoops']) {
          classes[name].prototype[key] = view[key];
          delete view[key];
        }
      }
      state.buttons = [a, b].map((key, i) => {
        const target = view[key] = new Laya.EventDispatcher();
        Object.assign(target, { x: i ? z : x, y, width: 157, height: 60 });
        target.on('click', view, view[i ? n : m]);
        return target;
      });
      state.click = i => state.buttons[i].event('click', state.buttons[i]);
      for (const event of ['BLESSNEW_REWARD_REP', 'QIYUANTAI_REWARD_REP', 'XUNBAOGE_REWARD_REP'])
        goods.on(event, view, event.startsWith('XUN') ? view.RewardsRep : view.rewardsRep);
      const key = activity ? 'ActivityWindow' : name;
      table.set(key, host);
      dispatcher.event('OPEN_WINDOW', key);
      state.close = () => {
        table.clear();
        goods.offAllCaller(view);
        host.removeSelf();
        dispatcher.event('CLOSE_WINDOW', key);
      };
    };
    state.toggle = () => state.layer.getChildByName('sgs-draw-skip');
  }, methods);

  for (const name of Object.keys(specs)) {
    await page.evaluate(name => draw.open(name), name);
    const pos = await page.evaluate(() => {
      const t = draw.toggle();
      if (!t) throw Error('No button ' + draw.controller.getStatus().warning);
      if (draw.buttons.some(b => b.x < t.x + t.width && b.x + b.width > t.x && b.y < t.y + t.height && b.y + b.height > t.y)) throw Error('overlap');
      return { x: t.x, y: t.y, width: t.width, height: t.height };
    });
    const shot = async suffix => {
      await page.mouse.move(3, 3);
      await page.waitForTimeout(90);
      await page.screenshot({ path: join(dir, name + '-' + suffix + '.png'), clip: { x: pos.x - 15, y: pos.y - 10, width: 156, height: 50 } });
    };
    if (name === 'BlessNewWindowView') {
      assert.equal(await page.evaluate(() => { for (let i = 0; i < 6; i++) draw.click(0); return draw.log.length; }), 3);
      await page.evaluate(() => { draw.log = []; });
      await shot('off');
    }
    await (name === 'XunBaoGeWindow' ? page.touchscreen.tap(pos.x + 50, pos.y + 14) : page.mouse.click(pos.x + 50, pos.y + 14));
    assert.equal(await page.evaluate(() => draw.toggle().getChildAt(0).text), '本页已屏蔽', name);
    await shot('on');
    const result = await page.evaluate(async name => {
      const { view, click, manager, goods } = draw;
      for (const i of [0,1,0,1,0,1]) click(i);
      const immediate = draw.log.length;
      if (name === 'TreasureNewWindow') {
        for (let n = 0; n < 9; n++) {
          const [count, index] = draw.log[n] || [];
          if (count === 'reset') view.cardViewVos.forEach(c => { c.Card = 0; });
          else if (count === 1) view.cardViewVos[index].Card = 1;
          else if (count === 4) view.cardViewVos.forEach(c => { c.Card = 2; });
          else throw Error('bad flip sequence ' + JSON.stringify(draw.log));
          view.notOpenNum = view.cardViewVos.filter(c => !c.Card).length;
          view._isRequesting = false;
          view.onUpdateCardsInfo();
          await Promise.resolve(); await Promise.resolve();
        }
      } else if (name === 'Treasure2026View') {
        for (let i = 0; i < 6; i++) { manager.applyDrawResult({ round_id: 7 }); await Promise.resolve(); }
      } else if (name === 'TreasureView') view.duobaoResult();
      else if (name !== 'ChessWindow') {
        const [event, ...types] = {
          TianGongWindow: ['QIYUANTAI_REWARD_REP', 2010], BlessNewWindowView: ['BLESSNEW_REWARD_REP', 2025, 2026],
          BlessNewWindow: ['BLESSNEW_REWARD_REP', 58, 65], XunBaoGeWindow: ['XUNBAOGE_REWARD_REP', 2032],
        }[name];
        for (const type of types) goods.event(event, [[{ id: 1 }], type]);
      }
      return { name, immediate, log: draw.log.slice(), rewards: draw.rewards, warning: draw.controller.getStatus().warning };
    }, name);
    console.log(result);
    results.push(result);
    assert.equal(result.warning, '');
    assert.deepEqual(result.log.map(x => x[0]), name === 'TreasureNewWindow'
      ? [1,4,'reset',1,4,'reset',1,4,'reset'] : [1,10,1,10,1,10]);
    if (name === 'XunBaoGeWindow') {
      assert.equal(await page.evaluate(() => {
        draw.view.clickPlaying = false;
        draw.view.TroveBtnClilk(draw.buttons[0], true);
        return draw.log.length === 7 && draw.view.clickPlaying === false;
      }), true);
    }
    if (name === 'BlessNewWindowView') {
      assert.deepEqual(result.rewards, [2025, 2026]);
      await page.evaluate(() => { draw.stock = 0; draw.click(1); draw.stock = 100;
        draw.themes.override('test', { bg: '#eeeeee', surface: '#fefefe', raised: '#ffffff', border: '#a59e85', text: '#393327', accent: '#825522', scheme: 'light' }); });
      assert.equal(await page.evaluate(() => draw.modal), 1);
      await shot('light');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => draw.toggle().getChildAt(0).text), '临时屏蔽出货动画');
      await page.keyboard.press('Space');
      assert.equal(await page.evaluate(() => draw.toggle().getChildAt(0).text), '本页已屏蔽');
      await page.keyboard.press('Escape');
    }
    await page.evaluate(() => draw.close());
    assert.equal(await page.evaluate(() => !!draw.toggle()), false);
    await page.evaluate(name => draw.open(name), name);
    assert.equal(await page.evaluate(() => draw.toggle().getChildAt(0).text), '临时屏蔽出货动画');
    await page.evaluate(() => draw.close());
  }
  await page.evaluate(() => draw.scope.dispose());
  assert.deepEqual(errors, []);
  await writeFile(join(dir, 'native.json'), JSON.stringify({ hash, results, errors }, null, 2));
} finally { await browser.close(); }
