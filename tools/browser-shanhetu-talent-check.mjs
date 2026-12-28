import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { createShanheShare } from '../src/plugins/shanhetu/share-plan.js';

// Use the classic client and its artwork in a fresh, logged-out browser.
// The only account data is the fixture below. No connection to a game server.
const out = resolve('test-results/shanhetu-talent');
const toyDist = process.env.SGS_SHANHE_TOY_DIST;
await mkdir(out, { recursive: true });
const archive = unzipSync(await readFile(process.env.SGS_CLASSIC_ARCHIVE || '.tmp/shanhe-codex-native/classic.sgs'));
const [name] = Object.keys(archive), source = strFromU8(archive[name]);
const tail = '}();\n//# sourceMappingURL=main.js.map';
const hasPromotion = source.includes('class Fns extends jis') && source.includes('this.codexTxt=h');
assert.ok(source.includes(tail) && (hasPromotion || source.includes('class _9i extends O4i')));
const nativeLogin = hasPromotion ? 't4t' : 'Qjt';
const nativeFixture = hasPromotion
  ? '{manager:Poi.I(),config:Nss.I(),windows:uri.I(),guide:wui.I(),tips:Vsi.I(),types:gFt,encodeSlotReplace:ZGt}'
  : '{manager:rri.I(),config:e5i.I(),windows:V9t.I(),guide:jni.GuideU3dMgr,tips:L8t.I(),types:mOt,encodeSlotReplace:MNt}';
archive[name] = strToU8(source.replace(tail, `;const initLoginFixture=${nativeLogin}.prototype.createChildren;
${nativeLogin}.prototype.createChildren=function(){const value=initLoginFixture.call(this);window.talentLoginReady=true;return value;};
window.talentFixture=()=> (${nativeFixture});` + tail));
const packed = Buffer.from(zipSync(archive));
const pageHtml = (await readFile('.tmp/ol-general-index/game-index.html', 'utf8')).replace('forbiddenConsole();', '');
const cached = new Map(await Promise.all(['after.js', 'before.min.js', 'laya_a.sgs', 'aesresc.wasm'].map(async file =>
  [file, await readFile('.tmp/ol-general-index/' + file)])));
const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
  export {createTalentSimulation} from './src/plugins/shanhetu/talent-preview.js';
  export {createShanheShare} from './src/plugins/shanhetu/share-plan.js';
  export {createConfigData} from './src/core/config-data.js';
  export {ResourceScope} from './src/core/resources.js';` }, globalName: 'TalentTest', format: 'iife', bundle: true, write: false });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 860 } });
  await context.addInitScript({ path: resolve('node_modules/fflate/umd/index.js') });
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (toyDist && url.origin === 'https://www.bilibili.com' &&
      /^\/toy\/Shtjd\/(?:index\.html|assets\/(?:tactic-icons\/)?[\w.-]+)$/.test(url.pathname)) {
      const body = await readFile(resolve(toyDist, url.pathname.slice('/toy/Shtjd/'.length)));
      const contentType = {'.js':'application/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.jpg':'image/jpeg'}[extname(url.pathname)];
      return route.fulfill({body,contentType});
    }
    if (url.origin === 'https://www.bilibili.com' && url.pathname === '/toy/Shtjd/index.html') {
      return route.fulfill({ contentType: 'text/html', body: '<title>Toy share receiver fixture</title>' });
    }
    if (url.protocol !== 'https:' || !/(^|\.)sanguosha\.com$/.test(url.hostname) || route.request().method() !== 'GET') return route.abort();
    if (url.pathname.endsWith('/index_210000.php')) return route.fulfill({ body: pageHtml, contentType: 'text/html; charset=utf-8' });
    const file = url.pathname.split('/').pop();
    if (cached.has(file)) return route.fulfill({ body: cached.get(file), contentType: file.endsWith('.js') ? 'text/javascript' : file.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' });
    return url.pathname.endsWith('/sgsGame_a.sgs') ? route.fulfill({ body: packed, contentType: 'application/octet-stream' }) : route.continue();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error.stack?.slice(0,950)); });
  await page.goto('https://web.sanguosha.com/220/h5_2/index_210000.php', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.talentLoginReady && typeof CtrUtil !== 'undefined' && typeof CtrUtil.Ctr?.Ofb_Dec === 'function');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(async openWindow => {
    const { manager, config, windows, guide } = talentFixture();
    const scope = new TalentTest.ResourceScope();
    const cfg = TalentTest.createConfigData(window, scope);
    Object.defineProperty(config, 'configData', { value: await cfg.loadConfigData('hd_roguelike') });
    const schedule = config.GeRoundInfo(16);
    const seasonId = schedule.SeasonId, roundId = schedule.Findroundid;
    if (seasonId !== 3 || roundId !== 4) throw new Error('第 16 轮妖剧本的原生查询键已改变');
    const trees = config.SeasonTalentDict.datum;
    const tree = trees.find(t => t.SeasonID === seasonId);
    const known = tree.TalentNodes.datum.find(n => n.RandomType && n.RandomGroup?.length);
    const hidden = tree.TalentNodes.datum.find(n => n.RandomType && n !== known && !n.Precondition.length);
    const history = { seasonId, roundId, talentTree: [known.TalentID], ranTalentList: [{ id: known.TalentID, itemId: known.Plot }],
      totalCostTalentPoint: known.Cost, talentPoint: 0, slotData: [], slotExtendData: [] };
    manager.allDatas = { seasonData: { seasonId, roundId }, histroyData: { histroyNode: [history] } };
    guide.IsNeedGuideNew = () => false;
    const sent = [];
    manager.proxy.M = (...args) => sent.push(args[0]);
    manager.proxy.G = packet => sent.push(packet?.constructor?.name || 'purchase');
    const ged = manager.Ged;
    const windowName = 'RogueSeaconLevelWindow';
    const game = { getDispatcher: () => ged, getClass: id => Laya.ClassUtils.getClass(id), getConfigData: cfg.getConfigData };
    const native = { account: () => 'fixture', manager: () => manager };
    const sim = TalentTest.createTalentSimulation({ window, document, game, scope, reportError: error => { throw error; } }, native);
    const tables = cfg.getConfigData('hd_roguelike').Root;
    window.audit = { owner: () => windows.GetWindowData(windowName), sim, scope, history, known, hidden, tree, sent, before: JSON.stringify(history), game, native, tables };
    const showPrompt = ged.ShowTextPrompt;
    ged.ShowTextPrompt = function (text, ...args) { audit.lastPrompt = text; return showPrompt.call(this, text, ...args); };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async text => { audit.copied = text; },
    } });
    ged[openWindow](windowName);
  }, hasPromotion ? 'N' : 'A');
  try { await page.waitForFunction(() => audit.owner()?.treeItems?.count && audit.owner().HistroyNode, null, { timeout: 20000 }); }
  catch (error) {
    console.error(await page.evaluate(() => { const w = window.audit?.owner(); return { url: location.pathname, window: w?.name, loaded: w?.inited, attached: Boolean(w?.parent), season: w?.SeasonData, nodes: w?.treeItems?.count }; }));
    throw error;
  }
  await page.evaluate(() => {
    // Close the fixture-only login prompt so the native dialog can be reused.
    const loginPrompt = Laya.stage._children.find(layer => typeof layer.HideConfirmWin === 'function' && layer.ConfirmWin?.parent);
    loginPrompt?.HideConfirmWin();
    audit.confirmWindow = () => loginPrompt?.ConfirmWin;
    audit.promptLayer = loginPrompt;
    const owner = audit.owner();
    if (owner.codexTxt) {
      owner.UpdateWindow();
      if (!owner.codexTxt.visible) throw new Error('promotion was not visible before the toolbox attached');
    }
    audit.sim.refresh();
  });
  async function clickNative(getTarget, button = 'left') {
    const { x, y } = await page.evaluate(getTarget);
    await page.mouse.click(x, y, { button });
  }
  async function clickConfirmation(label) {
    const { x, y } = await page.evaluate(label => {
      const button = audit.confirmWindow().btnList.find(btn => btn.label === label);
      return Laya.Utils.getTransformRelativeToWindow(button, button.width / 2, button.height / 2);
    }, label);
    await page.mouse.click(x, y);
  }
  const waitForExitDialog = () => page.waitForFunction(() => {
    const dialog = audit.confirmWindow();
    return dialog?.parent && dialog.confirmData?.title === '退出模拟';
  });
  const entryLabels = await page.evaluate(() => audit.owner().contentSprite.drawContaniers
    .map(button => button.label).filter(label => ['模拟加点', '分享', '导入/分享'].includes(label)));
  assert.deepEqual(entryLabels, ['模拟加点', '分享']);
  if (hasPromotion) {
    assert.equal(await page.evaluate(() => {
      const owner = audit.owner();
      owner.UpdateWindow();
      return owner.codexTxt.visible;
    }), false);
  }
  await page.screenshot({ path: resolve(out, 'native-entries.png') });
  const liveBefore = await page.evaluate(() => {
    const { history } = audit;
    Object.assign(history, { talentTree: [2, 4], totalCostTalentPoint: 9,
      slotData: [{ id: 1, plot: 2138 }], slotExtendData: [{ id: 1, slotData: [] }, { id: 2, slotData: [{ id: 2, plot: 2138 }] }] });
    audit.owner().UpdateWindow();
    return JSON.stringify(history);
  });
  const nativePopupJob = context.waitForEvent('page');
  nativePopupJob.catch(() => {});
  await clickNative(() => {
    const { contentSprite } = audit.owner();
    const button = contentSprite.drawContaniers.find(child => child.label === '分享');
    return Laya.Utils.getTransformRelativeToWindow(contentSprite, button.x + button.width / 2, button.y + button.height / 2);
  });
  await page.waitForFunction(() => audit.copied);
  const nativePopup = await nativePopupJob;
  await nativePopup.waitForURL('https://www.bilibili.com/toy/Shtjd/index.html#**');
  const nativeShare = createShanheShare().read(nativePopup.url());
  assert.equal(await page.evaluate(() => audit.copied), nativePopup.url());
  assert.deepEqual(nativeShare.nodes, [2, 4]);
  assert.equal(nativeShare.cost, 9);
  assert.deepEqual(nativeShare.loadouts, [[2138, null, null, null, null, null], [null, 2138, null, null, null, null]]);
  assert.equal(await page.evaluate(() => audit.owner().contentSprite.visible && audit.sent.length === 0
    && JSON.stringify(audit.history)), liveBefore);
  await nativePopup.close();
  await page.bringToFront();
  await page.evaluate(() => {
    Object.assign(audit.history, JSON.parse(audit.before));
    audit.owner().UpdateWindow();
    delete audit.copied;
  });
  await clickNative(() => Laya.Utils.getTransformRelativeToWindow(audit.owner().contentSprite, 280, 48));
  const result = await page.evaluate(() => {
    const { sim, history, known, hidden, before, sent } = audit, win = audit.owner();
    sim.refresh();
    const click = (container, label) => container.drawContaniers.find(b => b.label === label).event('click');
    const view = win._children.find(child => child !== win && child instanceof win.constructor);
    if (!view || win.contentSprite.visible) throw new Error('simulation did not isolate the real window');
    if (win.codexTxt && view.codexTxt.visible) throw new Error('promotion still overlays the estimate');
    const original = win.numTxt.text;
    click(view.simulationBar, '重置模拟');
    const empty = view.numTxt.text;
    const face = view.treeItems.get(hidden.TalentID);
    face.onClickVertex();
    if (!face.IsUnlockRandom || face.Data.RandomPlot || face.state !== 3) throw new Error('unopened mystery box changed');
    const estimate = view.numTxt.text;
    const knownFace = view.treeItems.get(known.TalentID);
    if (knownFace?.Data.RandomPlot !== history.ranTalentList[0].itemId) throw new Error('revealed reward changed');
    if (win.numTxt.text !== original || JSON.stringify(history) !== before || sent.length) throw new Error('real state changed');
    window.audit.view = view;
    window.audit.click = click;
    return { empty, estimate, original, mysteryHidden: true, sent };
  });
  await page.evaluate(() => {
    audit.slot = audit.view.AddNodes.find(n => n.data && n.state === 2 && n.data.AddFirstCard >= 2);
    audit.picker = () => audit.view._children.find(n => n.zhanfaInfoView);
  });
  const slotPoint = () => Laya.Utils.getTransformRelativeToWindow(audit.slot, 45, 45);
  const clickTactic = async () => {
    await clickNative(() => Laya.Utils.getTransformRelativeToWindow(audit.picker().itemList[1], 45, 63));
    await page.waitForFunction(() => {
      const tips = talentFixture().tips;
      return tips.currentStaticTarget === audit.picker().itemList[1] && !!tips.currentStaticTip?.parent;
    });
  };
  await clickNative(slotPoint);
  await clickTactic();
  await page.evaluate(() => { audit.firstPicker = audit.picker(); });
  await clickNative(() => {
    const info = audit.picker().zhanfaInfoView, button = info.equipBtn;
    return Laya.Utils.getTransformRelativeToWindow(info, button.x + button.width / 2, button.y + button.height / 2);
  });
  const equip = await page.evaluate(() => {
    const { sent, history, before, slot, firstPicker: picker } = audit;
    if (!picker.Targetids.every(id => picker.canSelect(id))) throw new Error('off-grade tactic offered');
    const id = picker.Targetids[1];
    if (!picker.destroyed || slot.vo.PlotID !== id || sent.length || JSON.stringify(history) !== before) throw new Error('equipment was not isolated');
    if (talentFixture().tips.currentStaticTip?.parent) throw new Error('pinned tactic tip remained after equipping');
    return { id, slot: slot.data.Level, options: picker.Targetids.length, tipClosed: true };
  });
  const point = await page.evaluate(slotPoint);
  await page.mouse.move(point.x, point.y);
  await page.evaluate(() => audit.slot.bgTex.background.event(Laya.Event.ROLL_OVER));
  await page.waitForFunction(() => talentFixture().tips.CurrentTarget === audit.slot.bgTex.background && !!talentFixture().tips.CurrentTip?.parent, null, { timeout: 5000 });
  await clickNative(slotPoint);
  assert.ok(await page.evaluate(() => !!audit.picker()), 'equipped slot did not open the picker');
  assert.ok(await page.evaluate(() => !talentFixture().tips.CurrentTip?.parent), 'slot hover tip remained after opening the picker');
  await clickTactic();
  await clickNative(() => {
    const button = audit.picker().closeBtn;
    return Laya.Utils.getTransformRelativeToWindow(button, button.width / 2, button.height / 2);
  });
  assert.ok(await page.evaluate(() => audit.view.contentSprite.visible && !audit.picker() && !talentFixture().tips.currentStaticTip?.parent), 'native X did not close the picker and its tactic tip');
  await page.screenshot({ path: resolve(out, 'equipment-closed.png') });
  await clickNative(slotPoint);
  await clickTactic();
  await page.screenshot({ path: resolve(out, 'equipment.png') });
  await clickNative(() => Laya.Utils.getTransformRelativeToWindow(audit.view.simulationBar, 264, 19));
  await page.waitForFunction(() => audit.view.contentSprite.visible && audit.view.numTxt.text === '方案需 0 图册');
  assert.ok(await page.evaluate(() => !talentFixture().tips.currentStaticTip?.parent), 'pinned tactic tip remained after resetting');
  await page.evaluate(() => {
    const { view, hidden } = audit;
    const face = view.treeItems.get(hidden.TalentID);
    view.treePanel.scrollTo(Math.max(0, face.x - 280), 0);
  });
  await page.waitForFunction(() => audit.view.treeItems.get(audit.hidden.TalentID).randomIcon?.visible);
  await clickNative(() => {
    const face = audit.view.treeItems.get(audit.hidden.TalentID);
    return Laya.Utils.getTransformRelativeToWindow(face, face.width / 2, 40);
  });
  await page.waitForFunction(() => audit.view.treeItems.get(audit.hidden.TalentID).state === 3);
  const mystery = await page.evaluate(() => {
    const face = audit.view.treeItems.get(audit.hidden.TalentID);
    const tip = face.showTipHandler();
    const hidden = face.randomIcon.visible && !face.zhanfaImg.visible && tip.randomIcon.visible && !tip.quickUnlockBtn.visible;
    tip.destroy();
    return hidden;
  });
  assert.ok(mystery);
  const beforeRefund = await page.evaluate(() => audit.view.numTxt.text);
  await clickNative(() => {
    const face = audit.view.treeItems.get(audit.known.TalentID);
    return Laya.Utils.getTransformRelativeToWindow(face, face.width / 2, 40);
  }, 'right');
  await page.waitForFunction(() => audit.view.treeItems.get(audit.known.TalentID).state !== 3);
  const afterRefund = await page.evaluate(() => {
    const { view, known, hidden } = audit;
    if (view.treeItems.get(hidden.TalentID).state === 3 || view.treeItems.get(known.Preposition[0]).state !== 3) throw new Error('wrong refund branch');
    const input = document.createElement('input');
    input.id = 'undo-input-fixture'; document.body.append(input); input.focus();
    return view.numTxt.text;
  });
  assert.notEqual(afterRefund, beforeRefund);
  await page.keyboard.press('z');
  assert.equal(await page.evaluate(() => { document.getElementById('undo-input-fixture').remove(); return audit.view.numTxt.text; }), afterRefund);
  await page.keyboard.press('z');
  await page.waitForFunction(text => audit.view.numTxt.text === text, beforeRefund);
  const popupJob = context.waitForEvent('page');
  popupJob.catch(() => {}); // A failed click assertion closes the context before awaiting this event.
  await clickNative(() => Laya.Utils.getTransformRelativeToWindow(audit.view.simulationBar, 65, 19));
  const diagnostic = await page.evaluate(() => ({ copied: !!audit.copied, message: audit.lastPrompt, group: audit.owner().curTalent,
    nativeGroup: audit.known.RandomGroup, item: audit.known.Plot, options: audit.owner().tabBox?._data?.map(o => o.value) }));
  assert.ok(diagnostic.copied, JSON.stringify(diagnostic));
  const popup = await popupJob;
  await popup.waitForURL('https://www.bilibili.com/toy/Shtjd/index.html#**');
  const shareUrl = popup.url();
  assert.equal(await page.evaluate(() => audit.copied), shareUrl);
  const shared = createShanheShare().read(shareUrl);
  const expected = await page.evaluate(() => {
    const { view, history, known, hidden } = audit;
    const round = talentFixture().config.GeRoundInfoBySeasonAndFoundID(history.seasonId, history.roundId).Roundid;
    return { v: 2, source: 'game', season: history.seasonId, round,
      nodes: view.treeItems.datum.filter(face => face.state === 3).map(face => face.Data.TalentID).sort((a,b) => a-b),
      boxes: [[known.TalentID, history.ranTalentList[0].itemId]], equipped: Array(6).fill(null),
      cost: Number(view.numTxt.text.match(/方案需 (\d+)/)[1]) };
  });
  assert.deepEqual(shared, expected);
  assert.equal(shared.round, 16);
  let toyLink;
  if (toyDist) {
    await popup.locator('#shared-preview').waitFor();
    assert.equal(await popup.locator('#spent').innerText(), shared.cost.toLocaleString('en-US'));
    const paidBoxes = await popup.locator('.tree-node[data-state="opened"] small').allTextContents();
    assert.ok(paidBoxes.includes('盲盒·已知奖励') && paidBoxes.includes('？奖励未知'));
    await popup.locator('#loadout-set').selectOption('add');
    await popup.locator('#slots button').first().click();
    await popup.locator('#equip-dialog [data-id="2138"]').click();
    while (await popup.locator('#loadout-set option[value="add"]').count()) await popup.locator('#loadout-set').selectOption('add');
    await popup.evaluate(() => Object.defineProperty(navigator,'clipboard',{value:{writeText:url=>window.returnUrl=url}}));
    await popup.locator('#sharing').click();
    await popup.locator('#copy-link').click();
    toyLink = await popup.evaluate(() => window.returnUrl);
    assert.ok(toyLink);
  }
  await popup.close();
  await page.bringToFront();
  const manualUrl = await page.evaluate(() => {
    const open = window.open, prompt = window.prompt;
    const copy = navigator.clipboard.writeText;
    window.open = () => null;
    window.prompt = (_, url) => { audit.promptUrl = url; };
    navigator.clipboard.writeText = () => { throw new Error('clipboard unavailable'); };
    try { audit.click(audit.view.simulationBar, '分享'); }
    finally { window.open = open; window.prompt = prompt; navigator.clipboard.writeText = copy; }
    return audit.promptUrl;
  });
  assert.equal(manualUrl, shareUrl);
  // A share is a read: the next Z still undoes the preceding purchase.
  await page.keyboard.press('z');
  await page.waitForFunction(() => audit.view.numTxt.text === '方案需 0 图册');
  const imported = await page.evaluate(({shareUrl,toyLink}) => {
    const { view, click } = audit;
    const sample = {v:2, source:'toy', season:3, round:16, nodes:[2,4], boxes:[], equipped:[2138,null,null,null,null,null],cost:9};
    const codec = TalentTest.createShanheShare(), link = codec.write;
    const paste = url => {
      const input = view.contentSprite.getChildByName('shanhe-plan-link');
      if (!input.visible) click(view.contentSprite, '导入');
      input.text = url;
      click(view.contentSprite, '预览');
      return !input.visible;
    };
    if (!paste(link(sample)) || view.AddNodes[0].vo.PlotID !== 2138 || !view.numTxt.text.includes('9 图册')) throw new Error('9 册导入失败');
    const sets = Array.from({length:6}, () => Array(6).fill(null));
    sets[0][0] = 2138; sets[5][1] = 2138;
    const six = {...sample, equipped:sets[5], active:5, loadouts:sets};
    if (!paste(link(six)) || view.AddNodes[1].vo.PlotID !== 2138) throw new Error('第六套导入失败');
    const share = () => {
      const open = window.open;
      window.open = () => null;
      try { click(view.simulationBar, '分享'); } finally { window.open = open; }
      return codec.read(audit.copied);
    };
    const defaults = share();
    if (defaults.active !== 1 || JSON.stringify(defaults.loadouts) !== JSON.stringify([sets[0], sets[5]])) {
      throw new Error('默认分享包含空方案或遗漏已装备方案');
    }
    click(view.contentSprite, '分享范围');
    const choices = view._children.find(child => child.drawContaniers?.[0]?.label === '已选 1');
    click(choices, '选入 3');
    const explicit = share();
    if (explicit.loadouts?.length !== 3 || explicit.loadouts[1].some(Boolean) || explicit.active !== 2) {
      throw new Error('自定义分享未尊重手动选择的空方案');
    }
    const prior = view.numTxt.text;
    if (paste(link({...six, cost:8})) || view.numTxt.text !== prior) throw new Error('错误链接改变了方案');
    if (!paste(shareUrl) || !view.treeItems.get(audit.hidden.TalentID).IsUnlockRandom) throw new Error('已知与未知盲盒往返失败');
    const shared = codec.read(shareUrl);
    const boxFace = () => view.treeItems.get(audit.known.TalentID);
    if (!paste(link({...shared, boxes:[]})) || boxFace().randomIcon.visible || !boxFace().zhanfaImg.visible) throw new Error('链接问号遮盖了本账号真实奖励');
    if (!paste(link({...shared, source:'toy'})) || boxFace().Data.RandomPlot !== audit.history.ranTalentList[0].itemId) throw new Error('原生格子未保留账号奖励');
    const tip = boxFace().showTipHandler();
    if (!tip.quickUnlockTxt.innerHTML.includes('已知奖励')) throw new Error('账号已开奖励未标注');
    tip.destroy();
    const nativeItem = audit.history.ranTalentList[0].itemId;
    const linkedBoxes = [...shared.boxes, [audit.hidden.TalentID, 2012]];
    const equipped = [2138,null,null,nativeItem,null,null];
    const importedBoxes = {...shared, source:'toy', boxes:linkedBoxes, equipped};
    if (!paste(link(importedBoxes)) || view.AddNodes[3].vo.PlotID !== nativeItem ||
      !view.treeItems.get(audit.hidden.TalentID).IsUnlockRandom) throw new Error('未引用的盲盒干扰了账号匹配');
    const mismatched = {...importedBoxes, active:0, loadouts:[equipped,[null,null,null,null,2012,null]]};
    if (!paste(link(mismatched)) || !audit.lastPrompt.includes('卸下全部盲盒战法') ||
      view.AddNodes[3].state !== 2 || !view.AddNodes[3].addTex.visible || view.AddNodes[0].vo.PlotID !== 2138 ||
      boxFace().Data.RandomPlot !== nativeItem) throw new Error('非当前搭配的盲盒清理异常 ' + JSON.stringify({
        prompt:audit.lastPrompt, slots:view.AddNodes.map(n=>[n.state,n.vo?.PlotID]), box:boxFace().Data.RandomPlot, nativeItem
      }));
    const afterMismatch = share();
    if (afterMismatch.source !== 'game' || afterMismatch.boxes.length !== 1 || afterMismatch.boxes[0][1] !== nativeItem ||
      afterMismatch.equipped[3] !== null || afterMismatch.loadouts ||
      afterMismatch.equipped[0] !== 2138) throw new Error('清理后的游戏导出仍携带外来奖励或装备');
    // Deliver a newer account history while the same preview is open.
    audit.history.ranTalentList[0].itemId = 2013;
    try {
      if (!paste(link(importedBoxes)) || boxFace().Data.RandomPlot !== 2013 ||
        !audit.lastPrompt.includes('卸下全部盲盒战法')) throw new Error('导入未使用账号的最新开盒记录');
    } finally { audit.history.ranTalentList[0].itemId = nativeItem; }
    if (!paste(shareUrl) || boxFace().Data.RandomPlot !== nativeItem) throw new Error('账号记录刷新后未还原');
    if (toyLink) {
      if (!paste(toyLink)) throw new Error(audit.lastPrompt);
      const roundtrip = share(), sent = codec.read(toyLink);
      const populated = sent.loadouts.filter(set => set.some(Boolean));
      if (sent.source !== 'toy' || roundtrip.source !== 'game' || populated.length !== 1 || roundtrip.loadouts ||
        JSON.stringify(roundtrip.equipped) !== JSON.stringify(populated[0]) ||
        JSON.stringify(roundtrip.boxes) !== JSON.stringify(sent.boxes) || roundtrip.cost !== sent.cost) throw new Error('跨端往返不一致');
    }
    return {sample:9, active:6, defaultSkippedEmpty:true, explicitIncludedEmpty:true,
      invalidPreserved:true, unreferencedIgnored:true, referencedMismatchCleared:true};
  }, {shareUrl,toyLink});
  if (toyLink) {
    const pasteAt = () => Laya.Utils.getTransformRelativeToWindow(audit.view.contentSprite, 530, 45);
    await clickNative(pasteAt);
    await page.keyboard.insertText(toyLink);
    await clickNative(pasteAt);
    assert.equal(await page.evaluate(() => audit.lastPrompt), '已导入临时模拟方案');
    await clickNative(() => Laya.Utils.getTransformRelativeToWindow(audit.view.contentSprite, 141, 45));
    // Group 2 is selected by default. Include the active, empty group 6.
    for (const i of [5]) {
      const point = await page.evaluate(i => Laya.Utils.getTransformRelativeToWindow(audit.view, 94 + i * 88 + 42, 88), i);
      await page.mouse.click(point.x, point.y);
    }
    const subset = await page.evaluate(() => {
      const open = window.open; window.open = () => null;
      try { audit.click(audit.view.simulationBar, '分享'); } finally { window.open = open; }
      return TalentTest.createShanheShare().read(audit.copied);
    });
    assert.equal(subset.loadouts.length,2); assert.equal(subset.active,1); assert.equal(subset.loadouts[0][0],2138);
  }
  await page.evaluate(() => audit.view.treeItems.get(audit.hidden.TalentID).onClickVertex());
  await page.mouse.move(30, 20);
  await page.screenshot({ path: resolve(out, 'simulation.png') });
  await clickNative(slotPoint);
  await clickTactic();
  await page.keyboard.press('Alt+m');
  await waitForExitDialog();
  await clickConfirmation('继续模拟');
  await page.waitForFunction(() => !audit.confirmWindow()?.parent && !audit.view.destroyed && audit.picker());
  await page.keyboard.press('Escape');
  await waitForExitDialog();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !audit.confirmWindow()?.parent && !audit.view.destroyed);
  await clickNative(() => {
    const button = audit.view.closeBtn;
    return Laya.Utils.getTransformRelativeToWindow(button, button.width / 2, button.height / 2);
  });
  await waitForExitDialog();
  await clickConfirmation('直接退出');
  assert.ok(await page.evaluate(() => audit.view.destroyed && !talentFixture().tips.currentStaticTip?.parent), 'pinned tactic tip remained after leaving the simulation');
  const restored = await page.evaluate(() => {
    const { click, before, history } = audit, win = audit.owner();
    click(win.contentSprite, '模拟加点');
    const again = win._children.find(child => child instanceof win.constructor);
    if (!again || again.numTxt.text !== '方案需 ' + history.totalCostTalentPoint + ' 图册') return false;
    return JSON.stringify(history) === before && !audit.sent.length;
  });
  assert.ok(restored);
  await page.keyboard.press('Alt+r');
  await page.waitForFunction(() => audit.owner()._children.some(child => child.numTxt?.text === '方案需 0 图册'));
  await page.evaluate(() => {
    const owner = audit.owner();
    const view = owner._children.find(child => child instanceof owner.constructor);
    audit.click(view.simulationBar, '退出模拟');
  });
  await waitForExitDialog();
  await clickConfirmation('直接退出');
  await page.waitForFunction(() => audit.owner().contentSprite.visible);
  const cleaned = await page.evaluate(() => {
    const win = audit.owner();
    audit.click(win.contentSprite, '模拟加点');
    const last = win._children.find(child => child instanceof win.constructor);
    // A real server refresh may reach the hidden owner while the user plans.
    // The fixture changes the balance; the preview must not undo that update.
    audit.history.talentPoint += 2;
    win.UpdateWindow();
    const latest = win.numTxt.text;
    const container = win.parent;
    last.closeWindowHandler();
    if (!audit.confirmWindow()?.parent) return false;
    win.removeSelf();
    if (!last.destroyed || !win.contentSprite.visible || audit.confirmWindow()?.parent) return false;
    container.addChild(win);
    audit.sim.refresh();
    audit.click(win.contentSprite, '模拟加点');
    const reopened = win._children.find(child => child instanceof win.constructor);
    audit.scope.dispose();
    return win.contentSprite.visible && reopened.destroyed && win.numTxt.text === latest && !audit.sent.length &&
      (!win.codexTxt || win.codexTxt.visible) &&
      !win.contentSprite.drawContaniers.some(button => ['模拟加点', '分享'].includes(button.label));
  });
  assert.ok(cleaned);
  const applySetup = await page.evaluate(() => {
    const { manager, types, encodeSlotReplace } = talentFixture();
    const owner = audit.owner(), scope = new TalentTest.ResourceScope();
    const sim = TalentTest.createTalentSimulation({ window, document, game: audit.game, scope, reportError: error => { throw error; } },
      audit.native, () => audit.tables);
    sim.refresh();
    const unlocked = owner.curTalentGroupVo.find(group => group.Type === 3)?.Plan;
    const locked = owner.curTalentGroupVo.find(group => group.Type === 5)?.Plan;
    if (!unlocked || !locked) throw new Error('原生方案缺少道具或行牒解锁条件');
    audit.history.slotExtendData = [{ id: unlocked, slotData: [] }, { id: locked, slotData: [{ id: 1, plot: 2138 }] }];
    audit.history.slotData = [{ id: 2, plot: 2133 }];
    audit.history.talentPoint = 8;
    owner.UpdateWindow();
    audit.click(owner.contentSprite, '模拟加点');
    const view = owner._children.find(child => child instanceof owner.constructor);
    const sets = Array.from({ length: 6 }, () => Array(6).fill(null));
    sets[0][0] = sets[unlocked][0] = sets[locked][0] = 2138;
    const sample = { v: 2, source: 'toy', season: 3, round: 16, nodes: [2, 4], boxes: [],
      equipped: sets[0], active: 0, loadouts: sets, cost: 9 };
    audit.click(view.contentSprite, '导入');
    view.contentSprite.getChildByName('shanhe-plan-link').text = TalentTest.createShanheShare().write(sample);
    audit.click(view.contentSprite, '预览');
    if (view.contentSprite.getChildByName('shanhe-plan-link').visible) throw new Error(audit.lastPrompt);
    const apply = () => audit.click(view.simulationBar, '应用方案');
    const ged = owner.ged, confirm = ged.ShowConfirmBtnLabel;
    const transactions = [], unloadEncoded = [], reads = [];
    const protocol = { unlock: types.CLIENT_ROGUELIKE_TALENT_TREE_UNLOCK_REQ, equip: types.CLIENT_ROGUELIKE_PLOT_SLOT_REPLACE_REQ,
      read: types.SS_ROGUELIKE_DATA_REQ, equipReply: types.CLIENT_ROGUELIKE_PLOT_SLOT_REPLACE_REP };
    const send = manager.proxy.M;
    ged.ShowConfirmBtnLabel = function (label, message, caller, callback, ...rest) {
      if (label === '应用方案') audit.confirmMessage = message;
      return confirm.call(this, label, message, caller, callback, ...rest);
    };
    manager.proxy.M = (type, payload) => {
      if (type === protocol.read) { reads.push(payload.dataMark); return; }
      if (type !== protocol.unlock && type !== protocol.equip) return send(type, payload);
      transactions.push({ type, ...payload });
      if (type === protocol.equip && payload.plot === 0) unloadEncoded.push([...encodeSlotReplace(payload)]);
    };
    const sync = (history, orgId) => manager.rogueLikeDataSync({ Protocol: { Data: { ProtoObj: { orgId,
      dataMark: manager.constructor.RogueLikeHistroyType, allData: { histroyData: { histroyNode: [history] } } } } } });
    const acknowledge = readback => {
      const request = transactions[audit.acknowledged++];
      if (!request) throw new Error('没有可确认的原生请求');
      const history = structuredClone(manager.GetHistroyNodeWithOutParam());
      if (request.type === protocol.unlock) {
        const node = audit.tree.TalentNodes.getNumberKey(request.id);
        history.talentTree.push(request.id);
        history.talentPoint -= node.Cost;
        history.totalCostTalentPoint += node.Cost;
      } else {
        const slots = request.index === 0 ? history.slotData : history.slotExtendData.find(set => set.id === request.index).slotData;
        const previous = slots.find(slot => slot.id === request.id);
        if (!request.plot && previous) slots.splice(slots.indexOf(previous), 1);
        if (request.plot && previous) previous.plot = request.plot;
        if (request.plot && !previous) slots.push({ id: request.id, plot: request.plot });
      }
      sync(history, readback ? protocol.read : request.type);
    };
    const reply = (id, error_code) => manager.proxy.event(types.GetProtocolNameById(protocol.equipReply),
      { Protocol: { Id: protocol.equipReply, Data: { ProtoObj: { id, error_code } } } });
    Object.assign(audit, { apply, acknowledge, transactions, unloadEncoded, reads, reply, sync, protocol, acknowledged: 0, applyView: view,
      applyCleanup() { scope.dispose(); ged.ShowConfirmBtnLabel = confirm; manager.proxy.M = send; } });
    apply();
    return { shortage: audit.lastPrompt, estimate: view.numTxt.text, sent: transactions.length, unlocked, locked };
  });
  assert.deepEqual({ shortage: applySetup.shortage, estimate: applySetup.estimate, sent: applySetup.sent },
    { shortage: '保留已点节点后，还缺 1 图册', estimate: '方案需 9 图册 · 缺 1', sent: 0 });
  await page.screenshot({ path: resolve(out, 'apply-insufficient.png') });
  await page.evaluate(() => { audit.history.talentPoint++; audit.apply(); });
  await page.waitForFunction(() => {
    const dialog = audit.confirmWindow();
    return dialog?.parent && dialog.visible && !dialog.parent.textPromptUIs?.length;
  });
  const confirmation = await page.evaluate(() => audit.confirmMessage);
  assert.equal(confirmation, '保留已点节点，花费 9 图册新增 2 个节点。更新方案 1、' + (applySetup.unlocked + 1)
    + ' 的 3 个战法槽，其中尝试卸下 1 个战法。跳过未解锁的方案 ' + (applySetup.locked + 1) + '。');
  await page.screenshot({ path: resolve(out, 'apply-confirm.png') });
  await clickConfirmation('取消');
  await page.waitForFunction(() => !audit.confirmWindow()?.parent);
  assert.equal(await page.evaluate(() => audit.transactions.length), 0);
  await page.evaluate(() => audit.apply());
  await clickConfirmation('应用方案');
  for (let length = 1; length <= 5; length++) {
    await page.waitForFunction(n => audit.transactions.length === n, length);
    await page.evaluate(n => {
      const expected = n <= 2 ? audit.protocol.unlock : audit.protocol.equip;
      if (audit.transactions[n - 1].type !== expected || audit.acknowledged !== n - 1) {
        throw new Error('请求没有按加点、装备的顺序等待确认');
      }
      audit.acknowledge();
    }, length);
  }
  await page.waitForFunction(() => audit.lastPrompt.startsWith('已应用'));
  const applied = await page.evaluate(() => {
    const history = talentFixture().manager.GetHistroyNodeWithOutParam();
    return { prompt: audit.lastPrompt, requests: audit.transactions.map(({ index, id, plot }) => [index ?? null, id, plot ?? null]),
      retained: history.talentTree.includes(audit.known.TalentID), talentTree: history.talentTree,
      spent: history.totalCostTalentPoint, remaining: history.talentPoint, slotData: history.slotData,
      extended: history.slotExtendData, unexpectedRequests: audit.sent.length, active: audit.owner().curTalent };
  });
  assert.equal(applied.prompt, '已应用 2 个新节点、3 个战法槽。已卸下 1 个战法。跳过未解锁的方案 ' + (applySetup.locked + 1) + '。');
  assert.deepEqual(applied.requests, [[null, 2, null], [null, 4, null], [0, 1, 2138], [applySetup.unlocked, 1, 2138], [0, 2, 0]]);
  assert.equal(applied.retained, true);
  assert.equal(applied.remaining, 0);
  assert.equal(applied.active, 0);
  assert.equal(applied.unexpectedRequests, 0);
  assert.deepEqual(applied.slotData, [{ id: 1, plot: 2138 }]);
  const lockedLoadout = { id: applySetup.locked, slotData: [{ id: 1, plot: 2138 }] };
  assert.deepEqual(applied.extended, [{ id: applySetup.unlocked, slotData: [{ id: 1, plot: 2138 }] }, lockedLoadout]);
  await page.evaluate(() => {
    audit.click(audit.applyView.simulationBar, '重置模拟');
    audit.apply();
  });
  await page.waitForFunction(() => {
    const dialog = audit.confirmWindow();
    return dialog?.parent && dialog.visible && !dialog.parent.textPromptUIs?.length;
  });
  const clearConfirmation = await page.evaluate(() => audit.confirmMessage);
  assert.equal(clearConfirmation, '保留已点节点，花费 0 图册新增 0 个节点。更新方案 1、' + (applySetup.unlocked + 1)
    + ' 的 2 个战法槽，其中尝试卸下 2 个战法。跳过未解锁的方案 ' + (applySetup.locked + 1) + '。');
  await page.screenshot({ path: resolve(out, 'apply-empty.png') });
  await clickConfirmation('应用方案');
  for (let length = 6; length <= 7; length++) {
    await page.waitForFunction(n => audit.transactions.length === n, length);
    if (length === 7) {
      await page.evaluate(() => audit.reply(1, 0));
      await page.waitForFunction(() => audit.reads.length === 1);
    }
    await page.evaluate(n => audit.acknowledge(n === 7), length);
  }
  await page.waitForFunction(() => audit.lastPrompt.includes('已卸下 2 个战法'));
  const cleared = await page.evaluate(() => {
    const history = talentFixture().manager.GetHistroyNodeWithOutParam();
    return { prompt: audit.lastPrompt, requests: audit.transactions.slice(5).map(({ index, id, plot }) => [index, id, plot]),
      talentTree: history.talentTree, spent: history.totalCostTalentPoint, remaining: history.talentPoint, slotData: history.slotData,
      extended: history.slotExtendData, unexpectedRequests: audit.sent.length, unloadEncoded: audit.unloadEncoded,
      reads: audit.reads, nativeWindowRefreshed: audit.owner().HistroyNode === history };
  });
  assert.deepEqual(cleared.requests, [[0, 1, 0], [applySetup.unlocked, 1, 0]]);
  assert.deepEqual(cleared.unloadEncoded.map(bytes => bytes.slice(2, 4)), [[16, 0], [16, 0], [16, 0]]);
  assert.deepEqual(cleared.slotData, []);
  assert.deepEqual(cleared.extended, [{ id: applySetup.unlocked, slotData: [] }, lockedLoadout]);
  assert.deepEqual(cleared.talentTree, applied.talentTree);
  assert.equal(cleared.spent, applied.spent);
  assert.equal(cleared.remaining, applied.remaining);
  assert.equal(cleared.unexpectedRequests, 0);
  assert.deepEqual(cleared.reads, [32]);
  assert.equal(cleared.nativeWindowRefreshed, true);
  await page.evaluate(() => {
    const history = structuredClone(talentFixture().manager.GetHistroyNodeWithOutParam());
    history.slotData = [{ id: 1, plot: 2138 }, { id: 2, plot: 2133 }];
    audit.sync(history, audit.protocol.read);
    audit.click(audit.applyView.simulationBar, '退出模拟');
  });
  await waitForExitDialog();
  await page.waitForFunction(() => !audit.promptLayer?.textPromptUIs?.length);
  assert.deepEqual(await page.evaluate(() => audit.confirmWindow().btnList.map(button => button.label)),
    ['继续模拟', '直接退出', '保存并退出']);
  await page.screenshot({ path: resolve(out, 'exit-confirm.png') });
  await clickConfirmation('保存并退出');
  await page.waitForFunction(() => audit.transactions.length === 8);
  await page.evaluate(() => audit.reply(2, 6));
  assert.equal(await page.evaluate(() => audit.lastPrompt.startsWith('应用中止')), false);
  await page.evaluate(() => audit.reply(1, 6));
  await page.waitForFunction(() => audit.lastPrompt.startsWith('应用中止'));
  await page.waitForFunction(() => audit.promptLayer?.textPromptUIs?.some(item => item.Text === audit.lastPrompt));
  await page.waitForTimeout(300);
  await page.screenshot({ path: resolve(out, 'apply-rejected.png') });
  const rejected = await page.evaluate(() => {
    const history = talentFixture().manager.GetHistroyNodeWithOutParam();
    return { prompt: audit.lastPrompt, requests: audit.transactions.slice(7).map(({ index, id, plot }) => [index, id, plot]),
      slotData: history.slotData, talentTree: history.talentTree, reads: audit.reads.length, extra: audit.sent.length,
      retainedPreview: !audit.applyView.destroyed && !audit.owner().contentSprite.visible };
  });
  assert.match(rejected.prompt, /方案 1 的第 1 槽，服务器拒绝卸装（错误码 6）/);
  assert.deepEqual(rejected.requests, [[0, 1, 0]]);
  assert.deepEqual(rejected.slotData, [{ id: 1, plot: 2138 }, { id: 2, plot: 2133 }]);
  assert.deepEqual(rejected.talentTree, applied.talentTree);
  assert.equal(rejected.reads, 1);
  assert.equal(rejected.extra, 0);
  assert.equal(rejected.retainedPreview, true);
  await page.evaluate(() => {
    audit.acknowledged = audit.transactions.length;
    audit.click(audit.applyView.simulationBar, '退出模拟');
  });
  await waitForExitDialog();
  await clickConfirmation('保存并退出');
  for (let length = 9; length <= 10; length++) {
    await page.waitForFunction(n => audit.transactions.length === n, length);
    assert.equal(await page.evaluate(() => audit.applyView.destroyed), false);
    await page.evaluate(() => audit.acknowledge());
  }
  await page.waitForFunction(() => audit.applyView.destroyed && audit.owner().contentSprite.visible && audit.owner().closeBtn.visible);
  const saveOnExit = await page.evaluate(() => {
    const history = talentFixture().manager.GetHistroyNodeWithOutParam();
    audit.applyCleanup();
    return { slotData: history.slotData, spent: history.totalCostTalentPoint, extra: audit.sent.length };
  });
  assert.deepEqual(saveOnExit, { slotData: [], spent: applied.spent, extra: 0 });
  assert.equal(result.empty, '方案需 0 图册');
  assert.deepEqual(errors, []);
  const nativeRound = await page.evaluate(() => audit.history.roundId);
  const report = { result, equip, promotionChecked: hasPromotion, tipClosedOnPickerOpen: true, tipClosedByX: true, tipClosedOnReset: true, tipClosedOnExit: true,
    mystery, beforeRefund, afterRefund, shared: { season: shared.season, nativeRound, round: shared.round, nodes: shared.nodes.length, boxes: shared.boxes, cost: shared.cost },
    plainZ: true, editableIgnored: true, shareReceiver: toyDist ? 'built Toy round trip' : 'local route fixture',
    entryLabels, nativeShare, imported, restored, cleaned, applySetup, applied, cleared, rejected, saveOnExit, errors };
  await writeFile(resolve(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally { await browser.close(); }
