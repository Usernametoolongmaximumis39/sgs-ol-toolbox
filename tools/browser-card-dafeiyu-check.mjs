import assert from 'node:assert/strict';
import { access, readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { resource as publicResource } from '../src/plugins/card-styles-extra/dafeiyu/resources.js';
import { localCards, localResource } from '../src/plugins/card-styles-extra/dafeiyu/local-resources.js';
import { cards as publishedCards } from '../src/plugins/card-styles-extra/dafeiyu/coverage.js';
import { parseCardFrames, validateCardAtlas } from '../src/core/card-atlas.js';

const shanheLocal = process.argv.includes('--shanhetu-local');
const resource = shanheLocal ? { ...publicResource, ...localResource } : publicResource;
const coverage = [...publishedCards, ...localCards];
const sample = '护心镜';
const assetVersion = new URL(resource.index.url).pathname.split('/').at(-2);
const localArt = new URL('../release/card-art/dafeiyu/', import.meta.url);
const hasLocalArt = await access(new URL(assetVersion + '/manifest.json', localArt)).then(() => true, error => {
  if (error.code !== 'ENOENT') throw error;
  return false;
});
const art = hasLocalArt ? localArt : new URL('../card-art/dafeiyu/', import.meta.url);
const assetRoot = new URL(assetVersion + '/', art);
if (hasLocalArt) {
  const decks = await Promise.all(['shanhetu-2026-11-18', 'modes-2026-12-03'].map(async revision => {
    return JSON.parse(await readFile(new URL('../assets/dafeiyu/revisions/' + revision + '/prompts.json', import.meta.url), 'utf8'));
  }));
  assert.deepEqual(decks.map(deck => deck.cards.length), [42, 37]);
  assert.deepEqual(localCards, decks.flatMap(deck => deck.cards.map(({ name, label }) => ({ name, label }))),
    'all 79 expansion cards are registered');
}
assert.equal(coverage.length, 131);
const descriptor = validateCardAtlas(resource), assetBytes = new Map(), dimensions = [];
for (const spec of [descriptor.index, ...descriptor.pages]) {
  const name = new URL(spec.url).pathname.split('/').at(-1), bytes = await readFile(new URL(name, assetRoot));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), spec.sha256, name + ' integrity');
  assetBytes.set(spec.url, bytes);
  for (const url of spec.fallbackUrls || []) assetBytes.set(url, bytes);
  if (spec !== descriptor.index) dimensions.push({ width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) });
}
const index = JSON.parse(assetBytes.get(descriptor.index.url));
const frames = parseCardFrames(index, dimensions, descriptor);
assert.equal(descriptor.pixelRatio, 3);
assert.equal(descriptor.pages.length, 6);
assert([...frames.values()].every(frame => frame.w === 405 && frame.h === 570));
assert.deepEqual([...frames.keys()].sort(), coverage.map(card => card.name + '_png.png').sort(), 'all and only registered exact frames');
for (const card of coverage) assert.equal(frames.get(card.name + '_png.png').label, card.label, card.name + ' retains its full label');
const artManifest = JSON.parse(await readFile(new URL('manifest.json', assetRoot), 'utf8'));
assert.deepEqual(artManifest.cards.map(card => card.name).sort(), coverage.map(card => card.name).sort(), 'source manifest coverage');
const originals = artManifest.cards.filter(card => !card.baseName);
assert.equal(new Set(originals.map(card => card.sourceSha256)).size, originals.length, 'only named variants may share their original illustration');
for (const card of artManifest.cards.filter(card => card.baseName)) {
  assert.equal(card.sourceSha256, artManifest.cards.find(base => base.name === card.baseName)?.sourceSha256, card.name + ' shared illustration');
}
for (const version of hasLocalArt ? ['0.3.0', '0.4.2'] : ['0.3.0']) {
  const previous = JSON.parse(await readFile(new URL(version + '/manifest.json', art), 'utf8'));
  for (const card of previous.cards) {
    assert.equal(artManifest.cards.find(current => current.name === card.name)?.sourceSha256, card.sourceSha256, card.name + ' retains its published illustration');
  }
}
if (hasLocalArt) for (const card of artManifest.cards) {
  const bytes = await readFile(new URL('../' + card.sourceFile, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), card.sourceSha256, card.name + ' source integrity');
}
const source = await readFile(process.env.SGS_CLIENT_SOURCE || 'C:/Users/Admin/AppData/Local/Temp/sgs-client/game/sgsGame_a.sgs', 'utf8');
const start = source.indexOf('class qqi extends '), end = source.indexOf('class Qqi extends ', start), native = source.slice(start, end);
const methods = native.slice(native.indexOf('SetCardFace(t){'), native.indexOf('UpdateCardFaceRes('));
assert(methods.includes('updateNewCardFace(t=null)'), 'known native card methods must be present');
const bundle = await build({ stdin: { contents: `
  export { CardStyleRegistry } from './src/core/card-styles.js';
  export { ResourceScope } from './src/core/resources.js';
  export { Settings } from './src/core/storage.js';
  export { createShell } from './src/ui/shell.js';
  export { ThemeRegistry, BLACK_GOLD } from './src/core/themes.js';
  export { registerDafeiyuCardStyles } from './src/plugins/card-styles-extra/dafeiyu/index.js';`, resolveDir: process.cwd() },
  bundle: true, write: false, format: 'iife', globalName: 'DafeiyuCheck',
  define: { __SGS_TOOLBOX_DEVELOPMENT__: String(shanheLocal), __SGS_TOOLBOX_EDITION__: JSON.stringify(shanheLocal ? 'dev' : 'lite') } });
await mkdir('test-results', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const grid = { columns: 8, rowHeight: 163, top: 65 };
const viewport = { width: 1460, height: grid.top + Math.ceil((coverage.length + 4) / grid.columns) * grid.rowHeight + 22 };
const page = await browser.newPage({ viewport }), errors = [], requests = [];
page.on('pageerror', error => errors.push(error.message));
let corrupt = false, delayed = false;
try {
  await page.route('http://localhost/**', route => route.fulfill({ contentType: 'text/html', body: '<body style="margin:0;background:#253143"></body>' }));
  const serveArt = async route => {
    const url = route.request().url(); requests.push(url);
    assert(assetBytes.has(url), 'only declared assets can be fetched');
    if (delayed) await new Promise(resolve => setTimeout(resolve, 350));
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' },
      contentType: url.endsWith('.png') ? 'image/png' : 'application/json', body: corrupt ? 'corrupt' : assetBytes.get(url) });
  };
  for (const url of [resource.index.url, ...(resource.index.fallbackUrls || [])]) await page.route(new URL('./', url).href + '**', serveArt);
  await page.goto('http://localhost/');
  await page.addScriptTag({ path: process.env.SGS_LAYA_CORE || 'C:/Users/Admin/AppData/Local/Temp/sgsres/game/laya.core.min.js' });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(({ methods, coverage, shanheLocal, grid, viewport }) => {
    Laya.init(viewport.width, viewport.height); Laya.stage.bgColor = '#253143';
    const { CardStyleRegistry, ResourceScope, Settings, createShell, ThemeRegistry } = DafeiyuCheck;
    const scope = new ResourceScope(), settings = new Settings(localStorage, 'dafeiyu-test:');
    const canvas = document.createElement('canvas'); canvas.width = 93; canvas.height = 130;
    const c = canvas.getContext('2d'); c.fillStyle = '#ddd0b0'; c.fillRect(0, 0, 93, 130);
    const bitmap = new Laya.Texture2D(93, 130); bitmap.loadImageSource(canvas); const original = new Laya.Texture(bitmap);
    window.JH = { I: () => ({ GetBarDataById: () => null }) }; window.vCt = { Bottom_CardFace: 0 };
    window.ZK = { I: () => ({ GetCardFaceVOByIdAndType: () => true }) }; window.Ki = { BACK: 1, FACE: 2 };
    window.xk = { NORMAL_SIZE: { width: 93, height: 130 } }; window.xmt = { BASIC: 1, JINNANG: 2, EQUIP: 3 };
    window.qqi = { SMALL_DESC_PREFIX: 'small_desc' }; window.wKi = { GetEmptyTextrue: () => null };
    window.mNt = { GetRes: name => /^card|_png$/.test(name) ? original : null };
    const Native = new Function('return class Native {' + methods + '}')();
    const cards = [];
    function add(name, label = name, inHand = true) {
      const position = cards.length, x = 22 + position % grid.columns * 120;
      const y = grid.top + Math.floor(position / grid.columns) * grid.rowHeight;
      const ui = { isNewCardUI: true, theCard: { IsEmpty: false, ResName: name, CardBaseType: 1 }, measure() {}, layout() {},
        SetCardFace: Native.prototype.SetCardFace, getCardFaceBaseTexture: Native.prototype.getCardFaceBaseTexture,
        updateNewCardFace: Native.prototype.updateNewCardFace };
      for (const key of ['bmpFace', 'bmpFace2', 'bmpName', 'bmpNameBg', 'bmpNormalName', 'bmpCardType', 'bmpSmallDesc', 'bmpFlower', 'bmpNumber']) ui[key] = new Laya.Sprite();
      ui.bmpFace.pos(x, y); Laya.stage.addChild(ui.bmpFace); ui.SetCardFace(null);
      if (inHand) cards.push(ui);
      const text = new Laya.Text(); text.text = label; text.fontSize = 12; text.color = '#f5e9cd'; text.width = 112;
      text.wordWrap = true; text.pos(x, y + 134); Laya.stage.addChild(text);
      ui.fixtureLabel = text;
      return ui;
    }
    const title = new Laya.Text(); title.text = '大肥鱼卡面 · ' + coverage.length + ' 张完整卡面 / 原生 Laya 方法受控回放';
    title.fontSize = 21; title.color = '#f5e9cd'; title.pos(22, 20); Laya.stage.addChild(title);
    for (const card of coverage) add(card.name, card.label);
    add('GuoZhanSha', '国战专用：保留原图'); add('Limited2026Unknown', '限时未知：保留原图'); add('Activity2026Unknown', '活动未知：保留原图');
    if (cards.length !== coverage.length + 3 || cards.some(({ fixtureLabel }) =>
      fixtureLabel.y + fixtureLabel.textHeight > Math.min(Laya.stage.height, window.innerHeight))) {
      throw Error('card grid does not fit within the stage and viewport');
    }
    const hand = { cardUis: cards, createNormalCardUi(card) { return add(card.ResName); } }, self = { cardContainer: hand };
    class CardsBookWindow extends Laya.Sprite {
      resName = 'cardsBook';
      panel = new Laya.Sprite();
    }
    class CardBookDetailWindow extends Laya.Sprite {
      resName = 'cardsBook';
    }
    const registry = new CardStyleRegistry({ window, document, game: {
      getSelfSeatUI: () => self,
      getCardFaceCatalog: () => coverage.map(({ name, label }) => ({ res: name, label: name === 'ChiXueQingFeng' ? '赤血青峰' : label })),
      getClass: name => ({ CardsBookWindow, CardBookDetailWindow })[name],
    }, settings, scope });
    let releases = [];
    const enable = () => DafeiyuCheck.registerDafeiyuCardStyles({
      core: { distribution: shanheLocal ? 'dev' : 'lite' },
      cardStyles: { register: style => releases.push(registry.register(style, 'card-styles-extra')) },
    });
    const disable = () => { for (const release of releases) release(); releases = []; };
    enable();
    const shell = createShell({ window, document, scope, settings });
    const themes = new ThemeRegistry(settings, tokens => shell.applyTheme(tokens));
    shell.setHandlers({ cardStyles: registry, themes, manager: { list: () => [] }, market: () => null });
    window.check = { registry, original, cards, hand, scope, shell, enable, disable };
    window.check.openBook = () => {
      const book = new CardsBookWindow(), detail = new CardBookDetailWindow();
      const makeFace = (name, label, x, y) => {
        const ui = add(name, label, false);
        ui.bmpFace.pos(x, y);
        ui.fixtureLabel.pos(x, y + 135);
        return { cardUi: ui };
      };
      const addBookItem = (name, label, x) => {
        const item = new Laya.Sprite();
        item.cardFace = makeFace(name, label, x, 84);
        book.panel.addChild(item);
        return item.cardFace.cardUi;
      };
      const bookCard = 'HuXinJing';
      const listed = addBookItem(bookCard, '图鉴列表', 1010);
      const missing = addBookItem('ActivityMissing', '无同名卡面', 1120);
      detail.cardFace = makeFace(bookCard, '图鉴详情', 1010, 250);
      Laya.stage.addChild(book);
      Laya.stage.addChild(detail);
      return { book, detail, listed, missing };
    };
  }, { methods, coverage, shanheLocal, grid, viewport });
  const host = page.locator('[data-sgs-toolbox="core"]');
  await host.locator('[data-category="manage"]').click();
  await host.getByRole('button', { name: '外观', exact: true }).click();
  await host.locator('[aria-controls="core-card-style-workshop"]').waitFor();
  await host.locator('[aria-controls="core-card-style-workshop"]').click();
  assert.equal(requests.length, 0, 'installing and opening settings do not download images');
  const option = host.locator('[data-card-side="face"][data-card-style="card-styles-extra.dafeiyu"]');
  assert.equal(await option.getAttribute('aria-pressed'), 'false');
  assert(!(await option.textContent()).includes('选用后加载预览'));
  await option.locator('img').evaluate(async image => { await image.decode(); if (!image.naturalWidth) throw Error('preview missing'); });
  assert.equal(await host.locator('[data-card-side="back"][data-card-style="card-styles-extra.dafeiyu"]').count(), 1);
  await option.scrollIntoViewIfNeeded(); await page.screenshot({ path: 'test-results/dafeiyu-before-download.png' });
  const catalog = host.locator('.card-face-catalog');
  await catalog.locator('summary').focus();
  await page.keyboard.press('Enter');
  await catalog.getByRole('img').waitFor().catch(async error => {
    throw new Error(JSON.stringify({
      open: await catalog.getAttribute('open'),
      status: await catalog.locator('[role="status"]').textContent(),
      errors,
      requests,
    }), { cause: error });
  });
  assert.equal(await option.getAttribute('aria-pressed'), 'false', 'preview must not select a card face');
  await catalog.getByRole('searchbox').fill('赤血青锋');
  await catalog.getByRole('img', { name: '赤血青锋 · 大肥鱼卡面' }).waitFor();
  for (const label of ['彩莲 · 武器', '长安大舰 · 进攻坐骑', '传国玉玺']) {
    await catalog.getByRole('searchbox').fill(label);
    await catalog.getByRole('img', { name: label + ' · 大肥鱼卡面', exact: true }).waitFor();
  }
  await catalog.getByRole('searchbox').fill(sample);
  const preview = catalog.getByRole('img', { name: sample + ' · 大肥鱼卡面' });
  await preview.waitFor();
  assert.deepEqual(await preview.evaluate(canvas => [canvas.width, canvas.height]), [405, 570]);
  await preview.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/dafeiyu-card-catalog.png' });
  const setFontSize = async size => {
    const fontToggle = host.locator('[aria-controls="core-font-settings"]');
    if ((await fontToggle.getAttribute('aria-expanded')) === 'false') await fontToggle.click();
    await host.locator(`[data-font-size="${size}"]`).click();
    const workshopToggle = host.locator('[aria-controls="core-card-style-workshop"]');
    if ((await workshopToggle.getAttribute('aria-expanded')) === 'false') await workshopToggle.click();
    if ((await catalog.getAttribute('open')) === null) await catalog.locator('summary').click();
    await catalog.getByRole('searchbox').waitFor();
  };
  for (const width of [248, 280, 420]) {
    for (const size of ['tiny', 'small', 'standard', 'large']) {
      await setFontSize(size);
      await page.evaluate(value => { check.shell.host.style.width = value + 'px'; }, width);
      assert(await catalog.evaluate(node => node.clientWidth > 0 && node.scrollWidth <= node.clientWidth), 'card catalog fits the current panel and font size');
    }
  }
  await setFontSize('standard');
  await catalog.getByRole('searchbox').fill('没有这张牌');
  await catalog.getByRole('status').getByText('没有匹配的卡牌。').waitFor();
  assert.equal(await catalog.locator('canvas').count(), 0);
  await catalog.locator('summary').click();
  await page.waitForFunction(() => !check.registry.previewAtlasId && !check.registry.atlases.size);
  requests.length = 0;
  delayed = true;
  await option.focus(); await page.keyboard.press('Enter');
  await page.waitForFunction(() => check.registry.status.includes('正在加载完整卡面'));
  await page.evaluate(() => { if (check.cards.some(ui => ui.bmpFace.texture !== check.original)) throw Error('unverified art applied before download'); });
  await page.waitForFunction(() => check.registry.atlases.get('card-styles-extra.dafeiyu')?.data);
  delayed = false;
  assert(!(await host.locator('.card-style-workshop').textContent()).includes('查看官方图集来源'), 'custom art must not be described as official');
  await page.evaluate(count => {
    const { cards, registry, original } = check;
    if (!registry.status.includes('已替换 ' + count + '/' + (count + 3))) throw Error('applied count must describe actual coverage: ' + registry.status);
    for (const ui of cards.slice(0, count)) {
      if (ui.bmpFace.texture === original) throw Error('missing art: ' + ui.theCard.ResName);
      if (ui.bmpFace.texture.bitmap.width !== 405 || ui.bmpFace.texture.bitmap.height !== 570) throw Error('HD bitmap was downsampled: ' + ui.theCard.ResName);
      ui.IsYiCard = true; ui.isSkillChangeStatus = true; ui.SetCardFace(null);
      if (ui.bmpFace.texture === original) throw Error('native refresh lost art: ' + ui.theCard.ResName);
    }
    for (const ui of cards.slice(count)) if (ui.bmpFace.texture !== original) throw Error('unknown card replaced');
    const first = cards[0]; first.isNewCardUI = false; first.IsYiCard = false; first.SetCardFace(null);
    if (first.bmpFace.texture === original) throw Error('own-hand full-image rendering failed');
    first.isNewCardUI = true; first.SetCardFace(null);
    const extra = check.hand.createNormalCardUi({ ResName: 'MuNiuLiuMa' });
    if (extra.bmpFace.texture === original) throw Error('new card creation flashed native art');
    extra.theCard.ResName = 'ActivityMissing'; extra.SetCardFace(null);
    extra.fixtureLabel.text = '复用回退：保留原图';
    // This synthetic card uses native BASIC layout, whose bmpName is normally hidden.
    if (extra.bmpFace.texture !== original || extra.bmpName.visible !== false) throw Error('pooled card retained prior art/layer state');
    registry.selectScope('self');
    const opponent = { ...cards[count], theCard: { ResName: 'Sha', IsEmpty: false }, bmpFace: { texture: original } };
    registry.captureCard(opponent); if (opponent.bmpFace.texture !== original) throw Error('opponent replaced in self scope');
    const book = check.openBook();
    const detailFace = book.detail.cardFace.cardUi;
    check.pendingBook = { listed: book.listed, detailFace };
    if (book.missing.bmpFace.texture !== original) throw Error('unsupported book card did not keep original art');
    check.book = book;
  }, coverage.length);
  // Top-level windows are discovered on the normal scene refresh after being added.
  await page.waitForFunction(() => [check.pendingBook.listed, check.pendingBook.detailFace].every(
    face => face.bmpFace.texture !== check.original), undefined, { timeout: 2500 });
  await page.screenshot({ path: 'test-results/dafeiyu-native-card-book.png' });
  await page.evaluate(() => {
    const { book, registry, original } = check;
    book.book.removeSelf();
    book.detail.removeSelf();
    registry.refreshNative();
    if (book.listed.bmpFace.texture !== original || book.detail.cardFace.cardUi.bmpFace.texture !== original) throw Error('closed book retained its preview art');
    for (const ui of [book.listed, book.missing, book.detail.cardFace.cardUi]) {
      ui.bmpFace.removeSelf();
      ui.fixtureLabel.removeSelf();
    }
    registry.selectScope('all');
  });
  for (const width of [248, 280, 420]) for (const light of [false, true]) {
    await page.evaluate(({ width, light }) => {
      check.shell.host.style.width = width + 'px';
      check.shell.applyTheme({ ...DafeiyuCheck.BLACK_GOLD.tokens, ...(light ? { bg: '#f6f0e4', surface: '#fffaf0', raised: '#ebe2cf', text: '#312a20', muted: '#746957', accent: '#826121', border: '#c7b89b', scheme: 'light' } : {}) });
      check.shell.host.shadowRoot.querySelector('[data-card-style="card-styles-extra.dafeiyu"]').scrollIntoView({ block: 'center' });
    }, { width, light });
    await page.waitForTimeout(220);
    await page.screenshot({ path: `test-results/dafeiyu-${width}-${light ? 'light' : 'dark'}.png` });
    assert.equal(await page.evaluate(() => { const content = check.shell.host.shadowRoot.querySelector('.content'); return content.scrollWidth > content.clientWidth; }), false);
  }
  await page.setViewportSize({ width: 1120, height: 620 });
  await host.locator('.card-style-workshop .plugin-body > [role="status"]').scrollIntoViewIfNeeded();
  assert.equal(await page.evaluate(() => {
    const content = check.shell.host.shadowRoot.querySelector('.content');
    return content.scrollWidth <= content.clientWidth && content.scrollTop > 0;
  }), true, 'low-height settings must remain scrollable without horizontal overflow');
  await page.screenshot({ path: 'test-results/dafeiyu-low-height.png' });
  await page.setViewportSize(viewport);
  await page.evaluate(() => { check.disable(); if (check.cards[0].bmpFace.texture !== check.original) throw Error('disable did not restore native art'); check.enable(); });
  await page.waitForFunction(() => check.registry.atlases.get('card-styles-extra.dafeiyu')?.data);
  await page.evaluate(() => {
    check.registry.selectSide('back', 'card-styles-extra.dafeiyu');
    check.cards[0].theCard.IsEmpty = true; check.cards[0].SetCardFace();
  });
  await page.waitForFunction(() => check.registry.images.get('card-styles-extra.dafeiyu')?.complete && check.cards[0].bmpFace.texture !== check.original);
  await page.evaluate(() => {
    const texture = check.cards[0].bmpFace.texture;
    if (texture.bitmap.width !== 405 || texture.bitmap.height !== 570) throw Error('back HD pixels lost');
  });
  assert.equal(await host.locator('[data-card-side="back"][data-card-style="card-styles-extra.dafeiyu"]').innerText(), '大肥鱼卡背 · 鲸浪藏锋');
  assert.equal(await option.innerText(), '大肥鱼卡面');
  await page.screenshot({path:'test-results/dafeiyu-back.png'});
  await page.evaluate(() => {
    check.registry.selectSide('back', '');
    if(check.cards[0].bmpFace.texture !== check.original || check.registry.images.size) throw Error('back selection cleanup failed');
    check.cards[0].theCard.IsEmpty = false; check.cards[0].SetCardFace();
  });
  corrupt = true;
  await page.evaluate(() => { check.registry.selectSide('face', ''); check.registry.selectSide('face', 'card-styles-extra.dafeiyu'); });
  await page.waitForFunction(() => check.registry.atlases.get('card-styles-extra.dafeiyu')?.error);
  await page.evaluate(() => { if (check.cards.some(ui => ui.bmpFace.texture !== check.original)) throw Error('integrity failure did not restore native art'); });
  await host.locator('.card-style-workshop .plugin-body > [role="status"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/dafeiyu-load-error.png' });
  assert.equal(await page.evaluate(() => { const content = check.shell.host.shadowRoot.querySelector('.content'); return content.scrollWidth > content.clientWidth; }), false, 'complete error detail must wrap');
  corrupt = false;
  await host.getByRole('button', { name: '重新加载卡面' }).click();
  await page.waitForFunction(() => check.registry.atlases.get('card-styles-extra.dafeiyu')?.data);
  delayed = true;
  await page.evaluate(() => { check.registry.selectSide('face', ''); check.registry.selectSide('face', 'card-styles-extra.dafeiyu'); check.registry.selectSide('face', ''); });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    if (check.cards.some(ui => ui.bmpFace.texture !== check.original) || check.registry.atlases.size) throw Error('late download revived unselected style');
    check.scope.dispose();
  });
  assert.deepEqual(errors, []);
  await writeFile('test-results/dafeiyu-cards-check.json', JSON.stringify({ frameCount: frames.size, requests,
    checks: 'Pinned SHA-256 and exact card atlas coverage; real Laya engine with controlled native card methods; card gallery preview, book list/detail and release; pooled reuse, scope, enable/disable, hash failure/retry/cancellation; 248/280/420px dark/light and low-height scrolling.',
    limitations: 'Controlled native-method replay using local release assets via exact loopback route interception. No logged-in official match and no proof of public deployment availability.' }, null, 2));
  console.log(`Dafeiyu card browser check passed: ${coverage.length} exact frames, art catalog and native book replay.`);
} finally { await browser.close(); }
