import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { BLACK_GOLD, GRADIENT_TOKENS, ThemeRegistry, isSafeGradient } from '../src/core/themes.js';
import { BUILTIN_THEMES, WHALE_DAY, WHALE_NIGHT, WHALE_BROADCAST, WHALE_THEMES } from '../src/core/theme-palettes.js';
import { ResourceScope } from '../src/core/resources.js';
import { SessionJournal } from '../src/core/session.js';
import { trackDeckEvents } from '../src/core/deck-events.js';
import { createInfoSources } from '../src/core/info-sources.js';
import { createInformation } from '../src/ui/studio/information.js';
import { Settings } from '../src/core/storage.js';
import { FLOW_THEMES } from '../src/plugins/themes-flow/palettes.js';
import { createShell } from '../src/ui/shell.js';
import { mountThemeWorkshop } from '../src/ui/theme-workshop.js';
import { canPeek, createWhaleSkins, whaleReport } from '../src/ui/studio/whale-skin.js';
import { BANNER, MINI, PEEK } from '../src/ui/studio/whale-art.js';

const css = readFileSync(new URL('../src/ui/studio/whale.css', import.meta.url), 'utf8');
const frame = () => new Promise(resolve => setImmediate(resolve));
const known = unseen => ({ status: 'ok', source: 'self', complete: true, rows: [{ label: '桃', total: 4, unseen }] });

function harness(t, saved = {}) {
  const dom = new JSDOM('<body></body>', { url: 'https://example.test/', pretendToBeVisual: true });
  const win = dom.window, doc = win.document, settings = new Settings(win.localStorage), scope = new ResourceScope();
  for (const [key, value] of Object.entries(saved)) settings.set(key, value);
  const shell = createShell({ window: win, document: doc, settings, scope });
  const { host, shadow } = shell, get = selector => shadow.querySelector(selector);
  const themes = new ThemeRegistry(settings, tokens => shell.applyTheme(tokens), BUILTIN_THEMES);
  let shots = 0;
  shell.setHandlers({ themes, screenshot: () => shots++ });
  shell.setStatusVisible(false);
  // The studio supplies its title and its quick bar before attaching a skin.
  const title = doc.createElement('span'), bar = doc.createElement('div');
  title.className = 'st-brand'; title.textContent = '工具箱'; bar.className = 'qd-bar';
  get('.brand-name').prepend(title); get('.nav').before(bar);
  host.style.top = '150px';
  host.getBoundingClientRect = () => ({ top: parseFloat(host.style.top) });
  const listeners = new Set();
  let deck, reads = 0;
  const info = {
    read(key, group) { assert.deepEqual([key, group], ['deck', 'name']); reads++; return deck; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const skins = createWhaleSkins({ win, shell, scope, settings, themes, info }, css);
  scope.add(themes.subscribe(skins.refresh)); skins.refresh();
  t.after(() => { if (!scope.closed) assert.deepEqual(scope.dispose(), []); win.close(); });
  return { win, doc, shell, host, scope, shadow, get, settings, themes, listeners,
    setDeck(value) { deck = value; for (const fn of listeners) fn('deck', 'data'); },
    shots: () => shots, reads: () => reads, report: () => get('.whale-bulletin')?.textContent };
}

test('whale: core reserves two distinct IDs and keeps all art out of validated theme tokens', () => {
  const settings = new Settings(null), registry = new ThemeRegistry(settings, undefined, BUILTIN_THEMES);
  assert.equal(registry.list().length, 11);
  assert.equal(registry.current.id, BLACK_GOLD.id);
  assert.deepEqual(WHALE_THEMES.map(t => [t.name, t.tokens.scheme]), [
    ['深海星潜 · 鲸鱼娘', 'dark'], ['冰海奶芙 · 鲸鱼娘', 'light'],
  ]);
  for (const theme of WHALE_THEMES) {
    const entry = registry.list().find(item => item.id === theme.id);
    assert.deepEqual(entry.tokens, theme.tokens);
    assert.equal(entry.tokens.radius, '14px');
    assert.equal(entry.tokens.accent, '#4d6bfe');
    assert.doesNotMatch(JSON.stringify(entry), /url\s*\(|data:|https?:/i);
    for (const k of GRADIENT_TOKENS) assert.ok(isSafeGradient(entry.tokens[k]));
    assert.throws(() => registry.register(theme), /已注册/);
  }
  for (const invalid of ['url(https://example.test/fake)', 'url(data:image/webp;base64,AA==)',
    'linear-gradient(red,URL (x))', 'linear-gradient(red,blue),image-set("file" 1x)',
    'radial-gradient(red,blue);background:red', Array(9).fill('linear-gradient(red,blue)').join(',')]) {
    assert.equal(isSafeGradient(invalid), false);
    const remove = registry.override('test', { backdrop: invalid, card: invalid, compact: invalid });
    assert.equal(registry.current.tokens.backdrop, undefined);
    remove();
  }
});

test('whale: the three offline images are byte-identical to the supplied 2x WebPs', () => {
  for (const [data, length, sha] of [
    [PEEK, 21554, '3e483b6053733e25a5b080c709f481e8fbe251aa7627328f00b4ce57ac0fd013'],
    [MINI, 5518, '62edcd2b7e2d0933769240fccbfbfc76f23bb27b27cdff6601685001b13ef0de'],
    [BANNER, 17534, '8591395986fe6e74a8c55541b80aa96aa2f6684730daee5a1ab6ad30241f8c34'],
  ]) {
    assert.match(data, /^data:image\/webp;base64,[\w+/=]+$/);
    const bytes = Buffer.from(data.split(',')[1], 'base64');
    assert.equal(bytes.length, length);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha);
  }
});

test('whale: only the active built-in gets art, once, including after theme overrides and repeated disposal', t => {
  const h = harness(t);
  const { shell, host, shadow, themes, get, settings, listeners } = h;
  const compact = get('.compact'), summary = get('.compact-summary'), slash = get('[data-slash]');
  const original = get('.brand').outerHTML, order = [...get('.shell').children];
  const beforeSettings = settings.listeners.size;
  shell.setCompactSummary('cards', [{ label: '桃', value: '未见 2' }]);
  const row = get('.compact-summary-row');
  const restore = themes.register({ id: 'other.whale-night', name: '深海星潜 · 鲸鱼娘', tokens: WHALE_THEMES[0].tokens }, 'other');
  themes.select('other.whale-night');
  assert.equal(get('.whale-style'), null);
  restore();
  const flow = FLOW_THEMES[0];
  themes.register(flow, 'themes-flow');
  for (const target of [flow.id, BLACK_GOLD.id, 'themes.jade', BLACK_GOLD.id]) {
    themes.select(WHALE_NIGHT);
    assert.equal(host.dataset.whale, 'night');
    assert.equal(get('.whale-peek').parentNode, shadow);
    assert.equal(get('.whale-peek').src, PEEK);
    assert.equal(get('.whale-mini').src, MINI);
    assert.equal(summary.parentNode, compact);
    assert.equal(get('.compact-summary-row'), row);
    assert.equal(get('[data-slash]'), slash);
    const button = get('.whale-bulletin'), camera = get('.whale-camera');
    const remove = themes.override('sample', { accent: '#ffffff', card: 'url(https://example.test/x)' });
    assert.equal(get('.whale-bulletin'), button);
    assert.equal(shadow.querySelectorAll('.whale-style').length, 1);
    remove();
    const before = h.shots(); camera.click(); assert.equal(h.shots(), before + 1);
    themes.select(WHALE_DAY);
    assert.equal(host.dataset.themeScheme, 'light');
    assert.equal(get('.whale-peek'), null);
    assert.ok(get('.whale-style').textContent.includes(BANNER));
    assert.ok(get('.whale-badge svg'));
    assert.equal(listeners.size, 1);
    const last = button.textContent;
    camera.click(); button.click();
    assert.equal(h.shots(), before + 1); assert.equal(button.textContent, last);
    themes.select(target);
    assert.equal(listeners.size, 0);
    assert.equal(settings.listeners.size, beforeSettings);
    assert.deepEqual([...get('.shell').children], order);
    assert.equal(get('.brand').outerHTML, original);
    assert.equal(get('.slash-label').textContent, '剩余');
    assert.equal(get('.compact-summary-row'), row);
    assert.equal(get('[class*="whale-"]'), null);
    assert.equal(shadow.innerHTML.includes('data:image/webp'), false);
    assert.deepEqual(Object.keys(host.dataset).filter(k => k.startsWith('whale')), []);
  }
  themes.select(WHALE_DAY);
  assert.deepEqual(h.scope.dispose(), []);
  assert.equal(listeners.size, 0);
  assert.equal(get('.whale-style'), null);
  assert.equal(host.isConnected, false);
});

test('whale: workshop switch persists across both skins, survives a remount and releases the old buttons', t => {
  const h = harness(t, { theme: WHALE_NIGHT });
  const { doc, themes, settings, listeners } = h;
  const mount = () => mountThemeWorkshop(doc.body, { document: doc, themes, settings, notify: assert.fail });
  let end = mount();
  const input = () => doc.querySelector('.theme-bulletin input[role=switch].sgs-switch');
  assert.ok(h.report()); assert.equal(input().checked, true);
  const stale = h.get('.whale-bulletin'), initial = h.report();
  stale.click(); assert.notEqual(h.report(), initial);
  input().click(); assert.equal(h.report(), undefined);
  assert.equal(listeners.size, 0); assert.equal(settings.get(WHALE_BROADCAST), false);
  const after = stale.textContent; stale.click(); assert.equal(stale.textContent, after);
  themes.select(WHALE_DAY); assert.equal(h.report(), undefined);
  end(); end(); end = mount(); assert.equal(input().checked, false);
  assert.equal(new Settings(h.win.localStorage).get(WHALE_BROADCAST), false);
  input().click(); assert.ok(h.report());
  const detached = input(); themes.select(BLACK_GOLD.id);
  assert.equal(input(), null);
  detached.click();
  assert.equal(settings.get(WHALE_BROADCAST), true);
  end();
});

test('whale: unavailable storage keeps the switch usable in this tab, and later writes can persist', t => {
  const h = harness(t, { theme: WHALE_NIGHT });
  const { doc, themes, settings } = h;
  const notices = [], storage = settings.storage;
  const end = mountThemeWorkshop(doc.body, { document: doc, themes, settings, notify: msg => notices.push(msg) });
  const input = doc.querySelector('.theme-bulletin input');
  settings.storage = null;
  input.click();
  assert.equal(h.report(), undefined);
  assert.equal(settings.get(WHALE_BROADCAST), false);
  assert.equal(storage.getItem(settings.prefix + WHALE_BROADCAST), null);
  assert.equal(notices.length, 1); assert.match(notices[0], /仅在本页/);
  settings.storage = storage;
  settings.set(WHALE_BROADCAST, true);
  assert.equal(input.checked, true);
  assert.match(h.report(), /待命/);
  input.click();
  assert.equal(new Settings(storage).get(WHALE_BROADCAST), false);
  assert.equal(notices.length, 1);
  end();
});

test('whale: no invented counts in lobby, uncertain deck, missing rows, foreign point of view or malformed data', () => {
  for (const remaining of [undefined, NaN, '', -1, 1.5, null, '0']) {
    assert.doesNotMatch(whaleReport({ playing: true, remaining }), /\d|∞/);
  }
  assert.doesNotMatch(whaleReport({ playing: false, remaining: 7 }, known(1)), /\d|∞/);
  for (const deck of [null, known(undefined), known(9), known(-1), known(3), { ...known(2), complete: false },
    { ...known(2), source: 'both' }, { ...known(2), self: 'A', source: 'B' }, { ...known(2), status: 'unknown' }]) {
    assert.doesNotMatch(whaleReport({ playing: true, remaining: null }, deck), /\d|∞/);
  }
  const counter = { ...known(4), rows: [{ label: '无懈可击', total: 3, unseen: 1 }] };
  assert.match(whaleReport({ playing: true }, { ...known(1), self: 'B', source: 'B' }), /桃未见 1 张/);
  assert.match(whaleReport({ playing: true, remaining: Infinity }, counter), /无懈可击未见 1 张.*出杀不限/);
  assert.match(whaleReport({ playing: true, remaining: 0 }, known(0)), /桃未见 0 张.*剩余出杀 0 次/);
});

test('whale: live counts, partial records, manual lines, leaving, folding and a new deal use separate values', async t => {
  const h = harness(t, { theme: WHALE_DAY });
  const { shell, get } = h;
  h.setDeck(known(1)); shell.setRemainingSlash(42);
  assert.equal(h.reads(), 0); assert.doesNotMatch(h.report(), /\d/);
  assert.equal(get('[data-slash]').textContent, '—');
  shell.setBattleState(true); shell.setRemainingSlash(2);
  assert.match(h.report(), /桃未见 1 张.*本回合剩余出杀 2 次/);
  shell.setCompactSummary('other', [{ label: '桃', value: '未见 999' }]);
  assert.doesNotMatch(h.report(), /999/);
  get('.whale-bulletin').click(); assert.match(h.report(), /大肥鱼/);
  shell.setRemainingSlash(0); assert.match(h.report(), /出杀 0 次/);
  shell.setBattleState(undefined, true);
  assert.match(h.report(), /记录不完整.*出杀 0 次/); assert.doesNotMatch(h.report(), /桃未见/);
  shell.setBattleState(false); assert.doesNotMatch(h.report(), /\d/);
  assert.equal(get('[data-slash]').textContent, '—');
  assert.match(get('[data-slash]').getAttribute('aria-label'), /暂不可用/);
  h.setDeck(null); shell.setBattleState(true, false, true); assert.doesNotMatch(h.report(), /\d/);
  shell.setRemainingSlash(Infinity); assert.match(h.report(), /不限次数/);
  get('[data-collapse]').click(); await frame();
  assert.equal(h.listeners.size, 0);
  const reads = h.reads();
  shell.setRemainingSlash(3); h.setDeck(known(2)); assert.equal(h.reads(), reads);
  assert.equal(get('[data-slash]').textContent, '3');
  get('[data-expand]').click(); await frame();
  assert.match(h.report(), /桃未见 2 张.*出杀 3 次/);
  shell.setBattleState(true, true, true);
  assert.equal(get('[data-slash]').textContent, '—');
  shell.setBattleState(false); shell.setRemainingSlash(4);
  assert.equal(get('[data-slash]').textContent, '—');
  h.themes.select(BLACK_GOLD.id);
  assert.equal(get('[data-slash]').textContent, '4');
});

test('whale: malformed native samples cannot put a fabricated or fractional count in the capsule', t => {
  const h = harness(t, { theme: WHALE_NIGHT });
  h.shell.setBattleState(true);
  for (const value of [-1, 1.5, 2 ** 53, NaN, -Infinity, '2', undefined, null]) {
    h.shell.setRemainingSlash(1);
    h.shell.setRemainingSlash(value);
    assert.equal(h.get('[data-slash]').textContent, '—');
    assert.equal(h.get('.compact').dataset.countState, 'unknown');
    assert.doesNotMatch(h.report(), /\d|∞/);
  }
});

test('whale: late snapshots, cross-account events, replays and poker cannot restore the previous turn', t => {
  const h = harness(t, { theme: WHALE_DAY });
  const { shell, settings, scope } = h;
  const journal = new SessionJournal(), account = { id: '1' };
  const deckEvents = trackDeckEvents(journal, scope, () => account);
  const info = createInformation({
    shell, settings, scope, journal, deckEvents, owner: () => account.id,
    game: { getScene: () => ({ SceneName: 'GameScene' }) },
    infoSources: createInfoSources(), sceneWatch: { watch() {} },
  });
  const deal = () => journal.push('MsgGamePlayCardNtf', { CardList: [1, 2, 3] });
  const snapshot = fields => journal.push('toolbox:snapshot', { inGame: true, ...fields });
  function checkedIdle() {
    shell.setStatusVisible(true); // An in-game snapshot can outlive the table.
    shell.setRemainingSlash(3);
    assert.equal(h.get('.status').hidden, true);
    assert.equal(h.get('[data-slash]').textContent, '—');
    assert.match(h.report(), /待命/);
    assert.equal(h.get('.whale-flag').textContent, '静候开局');
  }
  for (const type of ['MsgGameOver', 'ClientLeavetableRep']) {
    deal(); snapshot(); shell.setRemainingSlash(2);
    assert.match(h.report(), /剩余出杀 2 次/);
    journal.push(type, {}); checkedIdle();
    snapshot(); checkedIdle();
    h.themes.select(WHALE_NIGHT); h.themes.select(WHALE_DAY);
    checkedIdle();
  }
  deal(); shell.setRemainingSlash(1);
  account.id = '2'; info.layouts.sync(); checkedIdle();
  snapshot(); checkedIdle();
  deal(); snapshot(); shell.setRemainingSlash(1);
  assert.match(h.report(), /剩余出杀 1 次/);
  for (const mode of ['isReplay', 'pokerTable', 'pokerReplay']) {
    snapshot({ [mode]: true }); checkedIdle();
    snapshot(); shell.setRemainingSlash(0);
    assert.match(h.report(), /剩余出杀 0 次/);
  }
  assert.equal(h.get('.status').hidden, false);
  journal.push('MsgGameOver', {}); snapshot(); checkedIdle();
  h.themes.select(BLACK_GOLD.id);
  assert.equal(h.get('.status').hidden, false);
  assert.equal(h.get('[data-slash]').textContent, '3');
});

test('whale: a close top, fixed/hidden edge, folding and mobile never clip the perched image', async t => {
  const h = harness(t, { theme: WHALE_NIGHT });
  const { get, host, win } = h;
  const visible = () => !get('.whale-peek').hidden && host.hasAttribute('data-whale-perched');
  assert.equal(visible(), true);
  for (const top of [0, 70, 119, 120, 123]) {
    host.style.top = top + 'px'; await frame(); assert.equal(visible(), false);
    assert.equal(get('.whale-avatar').src, MINI);
  }
  host.style.top = '124px'; await frame(); assert.equal(visible(), true);
  for (const name of ['data-edge-fixed', 'data-edge-hidden', 'data-mobile', 'data-collapsed']) {
    host.setAttribute(name, ''); await frame(); assert.equal(visible(), false);
    host.removeAttribute(name); await frame(); assert.equal(visible(), true);
  }
  win.innerWidth = 420; win.dispatchEvent(new win.Event('resize')); assert.equal(visible(), false);
  assert.equal(canPeek(300, 480, false, false, false), false);
  assert.equal(canPeek(124, 1280, false, false, false), true);
});
