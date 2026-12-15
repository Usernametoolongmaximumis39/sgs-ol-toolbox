import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium, devices, webkit } from 'playwright';

const root = resolve(import.meta.dirname, '..');
const output = resolve(root, 'test-results/skin-picker-viewport');
const bundle = await build({
  stdin: { resolveDir: root, contents: `
    import { ResourceScope } from './src/core/resources.js';
    import { installMicroCompatibility } from './src/core/micro-compatibility.js';
    import { createYjcmPicker } from './src/plugins/skins/yjcm-picker.js';
    import { createFormPicker } from './src/plugins/skins/form-picker.js';
    import { mountPluginUI } from './src/ui/plugin-ui.js';
    import { createPluginNative } from './src/core/plugin-native.js';
    import { ThemeRegistry } from './src/core/themes.js';
    import { THEMES } from './src/core/theme-palettes.js';
    export function open(kind, offset, shortList, light, panelWidth) {
      document.body.innerHTML = '<button data-sgs-toolbox="core">打开皮肤</button><div class="game-fixture"></div>';
      const trigger = document.body.firstElementChild;
      const game = trigger.nextElementSibling;
      document.body.style.overflow = shortList ? 'hidden' : '';
      if (shortList) game.style.height = 'calc(100vh + 480px)';
      window.scrollTo(0, 0);
      trigger.style.setProperty('--sgs-font-offset', offset + 'px');
      const scope = new ResourceScope();
      installMicroCompatibility(window, scope);
      const scrollIntoView = Element.prototype.scrollIntoView;
      let outerScrollRequests = 0;
      Element.prototype.scrollIntoView = function (...args) {
        if (this.getRootNode().host?.dataset.sgsToolbox === 'skin-picker') outerScrollRequests++;
        return scrollIntoView.apply(this, args);
      };
      scope.add(() => { Element.prototype.scrollIntoView = scrollIntoView; });
      const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 4;
      const art = canvas.toDataURL();
      const imageBytes = Uint8Array.from(atob(art.split(',')[1]), char => char.charCodeAt(0));
      const entries = Array.from({ length: shortList ? 2 : 120 }, (_, index) => ({
        id: 83502 - index, general: '势魏延', name: index === 0 ? '狂志吞天' : '皮肤 ' + index,
        motion: panelWidth && !index ? 'fixture-idle' : undefined,
        source: kind, effects: { actions: [{ id: 0, key: 'special', name: '特殊演出', bindable: shortList && index === 0 }] },
        assets: [[2, 'fixture-viewport']], art: 'fixture.png', download: async () => imageBytes,
      }));
      scope.patch(window, 'fetch', fetch => (url, options) => String(url).endsWith('/fixture-viewport.png')
        ? fetch(art, options) : fetch(url, options));
      const forms = shortList ? [entries[0], { ...entries[0], mobileForm: 2 }, { ...entries[0], mobileForm: 3 }] : null;
      const categories = panelWidth ? new Map([['势魏延', entries], ['界魏延', [entries[1]]]]) : new Map();
      if (panelWidth === 690) for (const name of ['武魏延', '谋魏延', '神魏延', 'SP魏延']) categories.set(name, entries);
      const catalogue = { searchSkins: () => ({ all: entries, categories }),
        findSkin: (id, general) => entries.find(entry => entry.id === id && entry.general === general),
        skinForms: entry => forms && entry === entries[0] ? forms : [entry],
        skinVoices: entry => forms && entry === entries[0] ? [{ id: 10, name: '威谋', urls: ['voice.mp3'] }] : [],
        skinTransitions: () => [{ from: 1, to: 2 }, { from: 1, to: 3 }] };
      let finish;
      const load = () => new Promise(resolve => { finish = () => resolve(catalogue); });
      const settings = new Map();
      const themes = new ThemeRegistry(settings);
      const paper = THEMES.find(theme => theme.id === 'themes.ricepaper');
      themes.register(paper, 'themes');
      if (light) themes.select(paper.id);
      const config = {
        character: { GameCharacters: { character: [{ id: 101, spellId1: 10 }] } },
        cha_spell: { GameSpells: { spell: [{ id: 10, name: '威谋' }] } },
      };
      let backgroundFile, previewMotion;
      const ctx = { document, window, scope, settings, themes, backgrounds: { canSelectSkinImage: () => true,
        selectSkinImage(file, skinKey) { backgroundFile = file; this.current = { skinKey }; } },
        game: { getSelf: () => ({ ClientId: 41 }), getConfigData: name => config[name] } };
      ctx.ui = mountPluginUI(ctx, () => ctx);
      ctx.native = createPluginNative(ctx);
      const general = { id: 101, name: '势魏延' };
      let applied;
      const local = { portraitBinding: () => shortList ? { id: 83502, general: '势魏延' } : undefined,
        mobile: { load }, yjcm: { load }, previewYjcm: async (_target, _entry, _signal, motion) => { previewMotion = motion; },
        applyYjcm: async (_target, skin) => { applied = skin.id; return true; } };
      trigger.focus();
      const picker = createYjcmPicker(ctx, local, createFormPicker(ctx));
      if (panelWidth) picker({ trigger, target: { ...general, label: '自己 · 势魏延' }, mountPanel(host) {
        Object.assign(host.style, { position: 'fixed', top: '12px', left: '12px', width: panelWidth + 'px',
          height: panelWidth === 690 ? '422px' : '280px', background: '#231f1a' });
      } }, kind);
      else picker({ trigger, general }, kind);
      const dialog = document.querySelector('[data-sgs-toolbox="skin-picker"]').shadowRoot.querySelector('dialog');
      const body = dialog.querySelector('.body');
      const results = dialog.querySelector('.results');
      let ruleHost, rules;
      const readSwitches = () => [...rules.querySelectorAll('[role=switch]')].map(input => {
        const track = getComputedStyle(input);
        const thumb = getComputedStyle(input, '::before');
        return { checked: input.checked, label: input.nextElementSibling.textContent, track: track.backgroundColor,
          thumb: thumb.backgroundColor, transform: thumb.transform };
      });
      const read = () => {
        const { top, bottom, left, right, height } = dialog.getBoundingClientRect();
        const bodyRect = body.getBoundingClientRect();
        const apply = dialog.querySelector('.apply').getBoundingClientRect();
        const select = dialog.querySelector('.effect-preview-choice');
        const preview = select.getBoundingClientRect();
        const background = dialog.querySelector('.skin-background button');
        const action = background.getBoundingClientRect();
        const range = document.createRange(); range.selectNodeContents(background);
        return { viewport: [innerWidth, innerHeight], top, bottom, left, right, height,
          pageScroll: window.scrollY, gameTop: game.getBoundingClientRect().top, outerScrollRequests,
          footerVisible: apply.top >= 0 && apply.bottom <= innerHeight,
          bodyScroll: body.scrollTop, bodyOverflows: body.scrollHeight > body.clientHeight,
          bodyFitsWidth: body.scrollWidth <= body.clientWidth + 1,
          fontSize: parseFloat(getComputedStyle(dialog).fontSize),
          searchHeight: dialog.querySelector('input[type=search]').offsetHeight,
          rowHeight: results.querySelector('.result')?.offsetHeight ?? 0,
          backgroundFits: action.height >= 32 && action.right <= bodyRect.right && range.getClientRects().length === 1,
          previewVisible: Boolean(select.value) && preview.top >= bodyRect.top - 1 && preview.bottom <= bodyRect.bottom + 1 };
      };
      window.fixture = {
        read, finish() { finish(); },
        async checkCards() {
          const card = results.querySelector('.skin-card');
          const action = id => card.querySelector('[data-action="' + id + '"]');
          const buttons = [...card.querySelectorAll('[data-action]')];
          const expected = 'background,favorite,motion,forms,voice,effect';
          if (buttons.map(b => b.dataset.action).join(',') !== expected) throw Error('缺少卡片入口 ' + card.innerHTML);
          const frame = card.getBoundingClientRect();
          const boxes = buttons.map(b => b.getBoundingClientRect());
          if (boxes.some((rect, i) => rect.left < frame.left || rect.right > frame.right || rect.width < 23.99 ||
              rect.top !== boxes[0].top || i && rect.left < boxes[i - 1].right)) throw Error('六个快捷按钮越界或重叠');
          action('motion').click();
          if (previewMotion || action('motion').textContent !== '静') throw Error('未切换静态');
          action('motion').click();
          if (!previewMotion || action('motion').textContent !== '动') throw Error('未切换动态');
          action('background').click();
          for (let i = 0; !backgroundFile && i < 60; i++) await new Promise(resolve => setTimeout(resolve, 15));
          if (!backgroundFile?.name.startsWith('狂志吞天*势魏延')) throw Error('未应用卡片的横版背景');
          action('forms').click();
          const editor = document.querySelector('[data-sgs-skin-form-rules]');
          if (!editor) throw Error('未打开形态规则');
          if (!editor.shadowRoot.querySelector('[data-mode=default][aria-pressed=true]')) throw Error('三形态未默认启用自动切换');
          editor.shadowRoot.querySelector('.close').click();
          for (const key of ['voice','effect']) {
            action(key).click();
            if (dialog.querySelector('.selection').dataset.binding !== key) throw Error('未直达绑定区 ' + key);
          }
          action('effect').click();
          if (applied) throw Error('快捷操作不应提前提交皮肤');
        },
        checkShortcuts(expected) {
          const group = dialog.querySelector('.selection .skin-shortcuts');
          const shown = [...group.querySelectorAll('button')].filter(node => !node.hidden);
          if (group.hidden !== !expected || shown.map(node => node.textContent).join('') !== (expected ? '形音效' : '')) {
            throw Error('快捷入口与当前皮肤不匹配 ' + group.outerHTML);
          }
          function checkPanels(kind) {
            const visible = name => Boolean(dialog.querySelector(name).getClientRects().length);
            if (visible('.voice-own') !== (kind === 'voice') || visible('.effect-bindings') !== (kind === 'effect')) {
              throw Error('绑定区未按快捷按钮独立开关 ' + kind);
            }
          }
          checkPanels('');
          if (!expected) return;
          const box = body.getBoundingClientRect(), start = body.scrollTop;
          const frames = shown.map(button => button.getBoundingClientRect());
          if (frames.some((rect, i) => rect.left < box.left || rect.right > box.right || rect.width < 28 ||
              rect.height < 28 || rect.top !== frames[0].top || i && rect.left < frames[i-1].right)) throw Error('快捷按钮越界或重叠');
          const checkFocus = selector => {
            const node = dialog.getRootNode().activeElement;
            const rect = node.getBoundingClientRect();
            if (!node.matches(selector) || rect.top < box.top - 1 || rect.bottom > box.bottom + 1) throw Error('未定位绑定控件 ' + selector);
          };
          shown[1].click();
          checkPanels('voice');
          checkFocus('[data-bindable]');
          dialog.querySelector('.skin-effects').open = false;
          shown[2].click();
          checkPanels('effect');
          checkFocus('.effect-binding-choice');
          const field = dialog.querySelector('.effect-binding-choice');
          if (field.value !== 'auto' || field.selectedOptions[0].textContent !== '自动 · 特殊演出')
            throw Error('未默认分配特殊演出');
          if (dialog.querySelector('.effect-binding-count').textContent !== '自动 1 项') throw Error('自动绑定计数错误');
          for (const value of ['none', 'special', 'auto']) {
            field.value = value;
            field.dispatchEvent(new Event('change', { bubbles: true }));
            if (field.value !== value) throw Error('无法手动更改技能动效 ' + value);
          }
          shown[2].click();
          checkPanels('');
          body.scrollTop = start;
        },
        showSkinList() {
          body.scrollTop = 0;
          const row = results.querySelectorAll('.result')[1];
          body.scrollTop = Math.max(0, row.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom + 8);
        },
        async stockLayout() {
          const jump = dialog.querySelector('.jump');
          if (!jump.hidden) {
            body.scrollTop = 165;
            jump.click();
            if (body.scrollTop <= 165) throw Error('无法从长列表直达详情');
            jump.click();
            if (body.scrollTop !== 165) throw Error('没有回到原列表位置');
            body.scrollTop = 0;
          }
          for (const offset of [-2, -1, 2, 0]) {
            dialog.style.setProperty('--sgs-font-offset', offset + 'px');
            await new Promise(resolve => setTimeout(resolve, 45));
            this.checkStockGrid();
          }
        },
        checkStockGrid() {
          const rows = [...results.querySelectorAll('.result')].slice(0, 8).map(row => row.getBoundingClientRect());
          const panel = dialog.getBoundingClientRect(), viewport = body.getBoundingClientRect();
          const bar = dialog.querySelector('.browse-top').getBoundingClientRect();
          if (bar.height > 22 || viewport.bottom < panel.bottom - 1 || rows.length !== 8 || rows[4].top < rows[0].bottom ||
              dialog.scrollWidth > dialog.clientWidth + 1 || rows.some((row, i) =>
            row.left < panel.left || row.right > panel.right || row.bottom > viewport.bottom + 1 ||
            row.top !== rows[i < 4 ? 0 : 4].top || i >= 4 && row.left !== rows[i-4].left)) {
            throw Error('原生窗口应完整展示两排四列 ' + JSON.stringify({ bar, viewport, rows }));
          }
          if (results.scrollHeight > results.clientHeight + 1 || body.scrollHeight <= body.clientHeight) throw Error('滚动容器不正确');
          const filter = dialog.querySelector('[aria-expanded][title*="过滤 OL"]');
          filter.click();
          if (dialog.querySelector('.card-filters').offsetHeight === 0) throw Error('无法展开筛选');
          const expanded = dialog.querySelector('.browse-top');
          if (expanded.offsetHeight !== bar.height || expanded.scrollWidth > expanded.clientWidth + 1 ||
              body.getBoundingClientRect().top !== viewport.top ||
              [...expanded.querySelectorAll('.card-filters label')].some(label => label.getBoundingClientRect().bottom > bar.bottom + 1))
            throw Error('筛选开关必须与武将分组共用同一行');
          filter.click();
        },
        skinList() {
          const categories = dialog.querySelector('.categories');
          const row = results.querySelectorAll('.result')[1];
          const { top, left, width, height } = row.getBoundingClientRect();
          const x = left + width / 2, y = top + height / 2;
          const purpose = dialog.querySelector('.purpose').getBoundingClientRect();
          const count = dialog.querySelector('.count').getBoundingClientRect();
          return { x, y, hit: row.contains(dialog.getRootNode().elementFromPoint(x, y)),
            resultsHeight: results.clientHeight, categoriesHeight: categories.clientHeight, rowHeight: height,
            fontSize: parseFloat(getComputedStyle(dialog).fontSize),
            countBesidePurpose: count.left >= purpose.right && count.top >= purpose.top && count.bottom <= purpose.bottom,
            selected: dialog.querySelector('.selection h3').textContent };
        },
        wheelState(edge) {
          if (edge) {
            body.scrollTop = edge === 'top' ? 40 : 0;
            if (edge === 'bottom') body.scrollTop = results.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom;
          }
          const list = results.getBoundingClientRect(), area = body.getBoundingClientRect();
          const x = Math.round(list.left + list.width / 2);
          const y = Math.round((Math.max(area.top, list.top) + Math.min(area.bottom, list.bottom)) / 2);
          return { x, y, hit: results.contains(dialog.getRootNode().elementFromPoint(x, y)),
            body: body.scrollTop, results: results.scrollTop, resultsMax: results.scrollHeight - results.clientHeight,
            page: window.scrollY };
        },
        chooseOtherSkin() { dialog.querySelectorAll('.result')[1].click(); },
        async applySkin() {
          dialog.querySelector('.apply').click();
          await Promise.resolve();
          return applied;
        },
        select() {
          dialog.querySelector('.result').click();
          const effect = dialog.querySelector('.skin-effects');
          if (!effect.open) effect.querySelector('summary').click();
        },
        scroll() {
          body.scrollTop += dialog.querySelector('.effect-preview-choice').getBoundingClientRect().top -
            body.getBoundingClientRect().top;
        },
        openRules() {
          dialog.querySelector('.rules').click();
          ruleHost = document.querySelector('[data-sgs-skin-form-rules]');
          rules = ruleHost.shadowRoot.querySelector('dialog');
          rules.querySelector('[data-mode=custom]').click();
          return readSwitches();
        },
        readRules() {
          const { top, bottom, left, right } = rules.getBoundingClientRect();
          const active = rules.querySelector('[data-mode=custom]');
          const body = rules.querySelector('.body');
          const footer = rules.querySelector('.submit').getBoundingClientRect();
          return { viewport: [innerWidth, innerHeight], top, bottom, left, right,
            modeHighlight: getComputedStyle(active).backgroundImage,
            footerVisible: footer.top >= top && footer.bottom <= bottom,
            bodyFitsWidth: body.scrollWidth <= body.clientWidth + 1,
            switches: readSwitches() };
        },
        scrollRules() {
          const body = rules.querySelector('.body');
          body.scrollTop = body.scrollHeight;
          const last = [...body.querySelectorAll('[role=switch]')].at(-1).getBoundingClientRect();
          const view = body.getBoundingClientRect();
          return { scrollTop: body.scrollTop, lastVisible: last.top >= view.top - 1 && last.bottom <= view.bottom + 1 };
        },
        routeUsesKeyboard() {
          const route = rules.querySelector('[role=switch]');
          return rules.getRootNode().activeElement === route && !route.checked;
        },
        closeRules() {
          rules.querySelector('.close').click();
          return !ruleHost.isConnected && dialog.getRootNode().activeElement === dialog.querySelector('.rules');
        },
        close() {
          dialog.querySelector('.close').click();
          scope.dispose();
          return !dialog.isConnected && document.activeElement === trigger;
        },
      };
      return read();
    }
  ` },
  bundle: true, write: false, format: 'iife', globalName: 'SkinPickerCheck', target: 'chrome85',
});
const source = bundle.outputFiles[0].text;
const html = 'data:text/html,<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:%234c4132">';
const sizes = [
  [660, 1004, 0, 'mobile', false, true],
  [660, 360, 2, 'mobile', false, false],
  [320, 720, -1, 'cross', false, true],
  [1024, 500, -2, 'mobile', false, false],
  [873, 968, 0, 'mobile', true, true],
  [600, 430, 2, 'mobile', true, false],
];
const embeddedSizes = [[248, 2, 'mobile', true], [280, 0, 'cross', false], [420, -1, 'mobile', false]];
const runtime = process.env.SGS_SKIN_PICKER_MICRO_RUNTIME && resolve(process.env.SGS_SKIN_PICKER_MICRO_RUNTIME);
const ipad = process.env.SGS_SKIN_PICKER_IPAD === '1';
await mkdir(output, { recursive: true });

async function replay(evaluate, resize, capture, pressSpace, clickPoint, mouseWheel) {
  const rows = [];
  for (const [width, height, offset, kind, shortList, light] of sizes) {
    await resize(width, height);
    const initial = await evaluate(`SkinPickerCheck.open(...${JSON.stringify([kind, offset, shortList, light])})`);
    await evaluate('fixture.finish()');
    const listed = await evaluate('fixture.read()');
    await evaluate('fixture.select()');
    for (let attempt = 0; attempt < 40 && !(await evaluate('fixture.read()')).backgroundFits; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    const selected = await evaluate('fixture.read()');
    if (width === 660 || shortList) await capture(`selected-${height}.png`);
    await evaluate(`fixture.checkShortcuts(${shortList})`);
    await evaluate('fixture.scroll()');
    const scrolled = await evaluate('fixture.read()');
    if (width === 660 && height === 360) await capture('scrolled-360.png');
    let ruleAppearance;
    if (shortList) {
      const immediate = await evaluate('fixture.openRules()');
      await new Promise(resolve => setTimeout(resolve, 350));
      const settled = await evaluate('fixture.readRules()');
      await capture(`rules-${width}.png`);
      const scrolled = await evaluate('fixture.scrollRules()');
      if (height < 500) await capture(`rules-scrolled-${height}.png`);
      if (pressSpace) await pressSpace();
      ruleAppearance = { immediate, settled, scrolled, keyboard: pressSpace ? await evaluate('fixture.routeUsesKeyboard()') : null,
        closed: await evaluate('fixture.closeRules()') };
    }
    await resize(width, 330);
    await evaluate('fixture.scroll()');
    const resized = await evaluate('fixture.read()');
    rows.push({ kind, offset, initial, listed, selected, scrolled, resized, ruleAppearance, closed: await evaluate('fixture.close()') });
  }
  for (const [width, offset, kind, light] of embeddedSizes) {
    await resize(660, 430);
    await evaluate(`SkinPickerCheck.open(...${JSON.stringify([kind, offset, true, light, width])})`);
    await evaluate('fixture.finish()');
    await evaluate('fixture.select()');
    await evaluate('fixture.checkShortcuts(true)');
    await evaluate('fixture.checkCards()');
    await evaluate('fixture.showSkinList()');
    await capture(`card-actions-${width}.png`);
    const before = await evaluate('fixture.skinList()');
    if (before.hit) {
      if (clickPoint) await clickPoint(before.x, before.y);
      else await evaluate('fixture.chooseOtherSkin()');
    }
    const after = await evaluate('fixture.skinList()');
    await evaluate('fixture.checkShortcuts(false)');
    await capture(`change-skin-${width}.png`);
    rows.push({ width, offset, before, after, applied: await evaluate('fixture.applySkin()'), closed: await evaluate('fixture.close()') });
  }
  await resize(740, 480);
  await evaluate("SkinPickerCheck.open('mobile', 0, false, false, 690)");
  await evaluate('fixture.finish()');
  await new Promise(resolve => setTimeout(resolve, 120));
  await evaluate('fixture.stockLayout()');
  await capture('native-grid.png');
  await evaluate('fixture.select()');
  await new Promise(resolve => setTimeout(resolve, 120));
  await evaluate('fixture.stockLayout()');
  await capture('native-grid-selected.png');
  await evaluate('fixture.close()');
  for (const shortList of mouseWheel ? [true, false] : []) {
    await resize(660, 430);
    await evaluate(`SkinPickerCheck.open('mobile', 0, ${shortList}, true, 420)`);
    await evaluate('fixture.finish()');
    await evaluate('fixture.select()');
    const wheel = async (delta, edge) => {
      const before = await evaluate(`fixture.wheelState('${edge}')`);
      await mouseWheel(before.x, before.y, delta);
      await new Promise(resolve => setTimeout(resolve, 250));
      return { before, after: await evaluate('fixture.wheelState()') };
    };
    const down = await wheel(90, 'initial');
    if (shortList) await capture('wheel-over-short-list.png');
    const bottom = shortList ? null : await wheel(90, 'bottom');
    const top = await wheel(-90, 'top');
    rows.push({ shortList, down, bottom, top, closed: await evaluate('fixture.close()') });
  }
  return rows;
}

let result;
if (runtime) {
  // The caller supplies a disposable copy with a dedicated test app, excluding the installed app/profile.
  const app = resolve(output, 'runtime/resources/app');
  assert.equal(runtime, resolve(output, 'runtime/SGSOL.exe'), 'Use only the dedicated test runtime');
  const manifest = JSON.parse(await readFile(resolve(app, 'package.json'), 'utf8'));
  assert.equal(manifest.name, 'skin-picker-viewport');
  await writeFile(resolve(output, 'bundle.js'), source);
  await writeFile(resolve(app, 'main.cjs'), `
    const { app, BrowserWindow } = require('electron');
    const { readFileSync, writeFileSync } = require('fs');
    const { resolve } = require('path');
    const output = ${JSON.stringify(output)};
    app.setPath('userData', resolve(output, 'profile'));
    app.disableHardwareAcceleration();
    app.whenReady().then(async () => {
      try {
        const window = new BrowserWindow({ show: false, frame: false, useContentSize: true, width: 660, height: 1004,
          webPreferences: { offscreen: true, backgroundThrottling: false } });
        const messages = [];
        window.webContents.on('console-message', (_event, level, message) => { if (level === 3) messages.push(message); });
        const evaluate = code => window.webContents.executeJavaScript(code).catch(error => {
          throw new Error(code.slice(0, 80) + ': ' + (messages.join(' | ') || error.message));
        });
        await window.loadURL(${JSON.stringify(html)});
        await evaluate(readFileSync(resolve(output, 'bundle.js'), 'utf8'));
        const sizes = ${JSON.stringify(sizes)};
        const embeddedSizes = ${JSON.stringify(embeddedSizes)};
        const report = await (${replay.toString()})(evaluate, async (width, height) => {
          window.setContentSize(width, height);
          await new Promise(resolve => setTimeout(resolve, 80));
        }, async name => {
          await new Promise(resolve => setTimeout(resolve, 80));
          writeFileSync(resolve(output, 'micro-' + name), (await window.webContents.capturePage()).toPNG());
        }, undefined, undefined, async (x, y, deltaY) => {
          window.webContents.sendInputEvent({ type: 'mouseMove', x, y });
          // Let the previous wheel gesture end in the offscreen Chromium window.
          await new Promise(resolve => setTimeout(resolve, 500));
          window.webContents.sendInputEvent({ type: 'mouseWheel', x, y, deltaX: 0, deltaY: -deltaY, canScroll: true });
        });
        writeFileSync(resolve(output, 'micro-report.json'), JSON.stringify({ engine: process.versions.chrome, report }, null, 2));
        app.exit(0);
      } catch (error) {
        writeFileSync(resolve(output, 'micro-error.txt'), error.stack);
        app.exit(1);
      }
    });
  `);
  const child = spawnSync(runtime, [], { cwd: output, windowsHide: true, timeout: 45_000 });
  if (child.error) throw child.error;
  assert.equal(child.status, 0, await readFile(resolve(output, 'micro-error.txt'), 'utf8').catch(() => String(child.error)));
  result = JSON.parse(await readFile(resolve(output, 'micro-report.json'), 'utf8'));
  assert.match(result.engine, /^85\./);
} else {
  const browser = ipad ? await webkit.launch() : await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage(ipad ? devices['iPad (gen 7)'] : {});
    await page.goto(html);
    await page.addScriptTag({ content: source });
    const report = await replay(code => page.evaluate(code), (width, height) => page.setViewportSize({ width, height }),
      name => page.screenshot({ path: resolve(output, ipad ? 'ipad-' + name : name) }),
      () => page.locator('[data-sgs-skin-form-rules]').getByRole('switch').first().press('Space'),
      (x, y) => ipad ? page.touchscreen.tap(x, y) : page.mouse.click(x, y),
      ipad ? undefined : async (x, y, deltaY) => { await page.mouse.move(x, y); await page.mouse.wheel(0, deltaY); });
    result = { engine: browser.version(), report };
    await writeFile(resolve(output, ipad ? 'ipad-report.json' : 'browser-report.json'), JSON.stringify(result, null, 2));
  } finally { await browser.close(); }
}

const luminance = color => color.match(/\d+/g).map(channel => Number(channel) / 255)
  .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (a, b) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};
for (const [index, { initial, listed, selected, scrolled, resized, ruleAppearance, closed }] of result.report.slice(0, sizes.length).entries()) {
  const [width, height, offset] = sizes[index];
  assert.deepEqual(initial.viewport, [width, height]);
  assert.deepEqual(resized.viewport, [width, 330]);
  assert.equal(selected.fontSize, 14 + offset, 'Standalone pickers use the normal font size with the configured offset');
  assert.equal(listed.searchHeight, 38);
  assert.ok(listed.rowHeight >= 190 && listed.rowHeight <= 250, 'Standalone cards fit a portrait and its caption ' + listed.rowHeight);
  assert.ok(listed.top < initial.top, 'The dialog must grow upward as the results load');
  for (const state of [initial, listed, selected, scrolled, resized]) {
    assert.equal(state.outerScrollRequests, 0, 'The picker must scroll only its own content: ' + JSON.stringify(state));
    assert.equal(state.pageScroll, 0, 'The picker must not scroll the game page: ' + JSON.stringify(state));
    assert.equal(state.gameTop, initial.gameTop, 'The game must stay in place');
  }
  for (const state of [initial, listed, selected, resized]) {
    const [width, height] = state.viewport;
    assert.ok(state.left >= 11 && state.right <= width - 11 && state.top >= 11 &&
      state.bottom <= height - 11 && state.footerVisible && state.bodyFitsWidth, JSON.stringify(state));
  }
  assert.ok(selected.backgroundFits && resized.backgroundFits, 'The background action must fit on one line');
  for (const state of [scrolled, resized]) {
    if (state.bodyOverflows) assert.ok(state.bodyScroll > 0, 'The dialog body must scroll');
    assert.ok(state.previewVisible, 'The effect control must be reachable: ' + JSON.stringify(state));
  }
  if (ruleAppearance) {
    const { immediate, settled, keyboard, closed } = ruleAppearance;
    for (const switches of [immediate, settled.switches]) {
      assert.deepEqual(switches.map(item => item.checked), [true, true, false, false, false, false]);
      const [enabled, , disabled] = switches;
      assert.equal(enabled.label + ' / ' + disabled.label, '已启用 / 已关闭');
      for (const item of [enabled, disabled]) {
        assert.match(item.track, /^rgb\(/, JSON.stringify(item));
        assert.match(item.thumb, /^rgb\(/, JSON.stringify(item));
        assert.ok(contrast(item.track, item.thumb) >= 3, JSON.stringify(item));
      }
      assert.notEqual(enabled.track, disabled.track);
    }
    assert.notEqual(settled.switches[0].transform, settled.switches[2].transform, 'The thumb must move to show the state');
    assert.notEqual(settled.modeHighlight, 'none', 'The active mode must have a visible highlight');
    assert.ok(settled.top >= 9 && settled.bottom <= height - 9 && settled.left >= 9 && settled.right <= width - 9 &&
      settled.footerVisible && settled.bodyFitsWidth,
      JSON.stringify(settled));
    assert.ok(ruleAppearance.scrolled.lastVisible, 'The last route must be reachable');
    if (height < 500) assert.ok(ruleAppearance.scrolled.scrollTop > 0, 'The rules must scroll in a short window');
    assert.ok(keyboard ?? true, 'Space must toggle the focused rule');
    assert.ok(closed, 'Closing the rules must return focus to the picker');
  }
  assert.ok(closed, 'Closing must restore focus to the entry point');
}
const wheelStart = sizes.length + embeddedSizes.length;
for (const { width, offset, before, after, applied, closed } of result.report.slice(sizes.length, wheelStart)) {
  assert.ok(before.hit && before.resultsHeight >= 190 && before.categoriesHeight >= 24, `Skin list must remain usable at ${width}px: ${JSON.stringify(before)}`);
  assert.ok(before.rowHeight >= 190 && before.rowHeight <= 250, 'Embedded cards fit a portrait and its caption ' + before.rowHeight);
  assert.equal(before.fontSize, 10 + offset);
  assert.ok(before.countBesidePurpose, 'The skin count shares a row with the purpose control');
  assert.equal(before.selected, '狂志吞天');
  assert.equal(after.selected, '皮肤 1');
  assert.equal(applied, 83501);
  assert.ok(closed);
}
for (const { shortList, down, bottom, top, closed } of result.report.slice(wheelStart)) {
  assert.ok(closed);
  for (const step of [down, bottom, top].filter(Boolean)) {
    assert.ok(step.before.hit, `Wheel input needs to hit a visible result: ${JSON.stringify(step)}`);
    assert.equal(step.after.page, step.before.page, 'Wheel input must stay inside the picker');
    assert.equal(step.before.resultsMax, 0, 'Skin cards must not have their own vertical scroll range');
    assert.equal(step.after.results, 0);
  }
  if (shortList) {
    assert.equal(down.before.resultsMax, 0);
    assert.ok(down.after.body > down.before.body, `A short results list must pass the wheel to the picker: ${JSON.stringify(down)}`);
  } else {
    assert.ok(down.after.body > down.before.body, 'A long results list must scroll the same container as the details');
    assert.ok(bottom.after.body > bottom.before.body, `Scrolling down at the last result must continue in the picker: ${JSON.stringify(bottom)}`);
  }
  assert.ok(top.after.body < top.before.body, `Scrolling up at the first result must continue in the picker: ${JSON.stringify(top)}`);
}
console.log(`Skin picker viewport passed on ${ipad ? 'iPad WebKit' : 'Chromium'} ${result.engine}`);
