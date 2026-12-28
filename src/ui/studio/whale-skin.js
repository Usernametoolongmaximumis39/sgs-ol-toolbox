import { ResourceScope } from '../../core/resources.js';
import { WHALE_BROADCAST, whaleMode } from '../../shared/whale-mode.js';
import { createIcon } from '../icons.js';
import { BANNER, MINI, PEEK, WHALE_ICON } from './whale-art.js';

const TIPS = ['才不是大肥鱼，我是小鲸！', '喝口水，望望远处再出发。', '未见的牌，也可能在别人手里。'];
const RISE = 122;

export function canPeek(top, viewportWidth, mobile, fixed, collapsed) {
  return !mobile && !fixed && !collapsed && viewportWidth > 480 && top >= RISE + 2;
}

// Use the information window's account- and session-checked counts. Never
// infer a zero from a missing row, a partial list, or another viewer's deck.
export function whaleReport({ playing, partial, remaining }, deck) {
  if (!playing) return '小鲸待命中，开局就帮你盯牌。';
  const missing = partial || (deck?.status === 'ok' && deck.complete !== true);
  const parts = [];
  if (missing) parts.push('记录不完整');
  else if (deck?.status === 'ok' && Array.isArray(deck.rows) &&
    (deck.source === 'self' || (deck.source === 'A' || deck.source === 'B') && deck.source === deck.self)) {
    for (const label of ['桃', '无懈可击']) {
      const row = deck.rows.find(item => item?.label === label);
      if (Number.isSafeInteger(row?.unseen) && row.unseen >= 0 && row.unseen <= 2 &&
          Number.isSafeInteger(row.total) && row.total > 0 && row.unseen <= row.total) {
        parts.push(label + '未见 ' + row.unseen + ' 张');
        break;
      }
    }
  }
  if (remaining === Infinity) parts.push('本回合出杀不限次数');
  else if (Number.isSafeInteger(remaining) && remaining >= 0) parts.push('本回合剩余出杀 ' + remaining + ' 次');
  return parts.join(' · ') || '对局中，等待可用的记牌信息。';
}

function mountBulletin({ shell, info }, readings) {
  const scope = new ResourceScope(), { shadow } = shell, doc = shadow.ownerDocument;
  const button = doc.createElement('button'), tag = doc.createElement('span'), line = doc.createElement('span');
  button.className = 'whale-bulletin';
  button.type = 'button';
  button.title = '轻点切换小鲸贴士，数据变化时恢复播报';
  tag.textContent = '小鲸播报';
  button.append(tag, line, createIcon(doc, 'refresh'));
  shadow.querySelector('.qd-bar').before(button);
  scope.add(() => button.remove());
  let report, tip = 0;
  function paint() {
    const message = tip ? TIPS[tip - 1] : report;
    line.replaceChildren();
    for (const [index, part] of message.split(' · ').entries()) {
      const section = doc.createElement('span');
      section.className = 'whale-section';
      const count = part.match(/(\d+ [张次]|不限次数)$/);
      if (count) {
        const strong = doc.createElement('strong');
        strong.textContent = count[0];
        if (part.startsWith('桃')) strong.className = 'whale-heart';
        section.append(part.slice(0, count.index), strong);
      } else section.textContent = part;
      if (index) {
        const divider = doc.createElement('span');
        divider.className = 'whale-divider';
        divider.textContent = ' · ';
        line.append(divider);
      }
      line.append(section);
    }
    button.setAttribute('aria-label', '小鲸播报，' + message + ' 轻点切换');
  }
  function refresh() {
    if (scope.closed) return;
    const state = readings();
    const deck = state.playing && !state.partial ? info.read('deck', 'name') : null;
    const next = whaleReport(state, deck);
    if (report === next) return;
    report = next;
    tip = 0;
    paint();
  }
  scope.listen(button, 'click', () => { tip = (tip + 1) % (TIPS.length + 1); paint(); });
  scope.add(info.subscribe((key, reason) => {
    if (key === 'deck' || reason === 'account' || reason === 'scene') refresh();
  }));
  refresh();
  return { refresh, dispose: () => scope.dispose() };
}

function mountSkin({ win, shell, settings, info }, mode, styles, scope) {
  const { host, shadow } = shell, doc = host.ownerDocument;
  const brand = shadow.querySelector('.brand'), compact = shadow.querySelector('.compact');
  const summary = shadow.querySelector('.compact-summary');
  const day = mode === 'day';
  const node = (tag, cls) => {
    const item = doc.createElement(tag);
    item.className = cls;
    scope.add(() => item.remove());
    return item;
  };
  const picture = (src, cls) => {
    const img = node('img', cls);
    img.alt = '';
    img.draggable = false;
    img.src = src;
    return img;
  };
  host.dataset.whale = mode;
  scope.add(() => {
    for (const name of ['whale', 'whalePerched', 'whaleWrap', 'whaleBrief', 'whaleStack']) delete host.dataset[name];
  });
  // This sheet and these three image sources are private to built-in skins.
  // No image data, URLs or selectors come from a theme registry entry.
  const sheet = node('style', 'whale-style');
  sheet.textContent = styles + (day ? `
    :host([data-whale=day]) .shell>.brand{
      background-image:linear-gradient(95deg,#f9fcfffa,#f5fbffcb 36%,#effaff00 66%),url("` + BANNER + `");
      background-size:cover;background-position:right center
    }` : '');
  shadow.append(sheet);
  const mark = node('span', 'whale-mark');
  mark.append(createIcon(doc, WHALE_ICON));
  if (!day) mark.append(picture(MINI, 'whale-avatar'));
  brand.querySelector('.mark').append(mark);
  const prefix = node('span', 'whale-prefix');
  prefix.textContent = '三国杀OL';
  brand.querySelector('.st-brand')?.prepend(prefix);
  const camera = node('button', 'whale-camera');
  camera.type = 'button';
  camera.title = '截图并复制';
  camera.setAttribute('aria-label', camera.title);
  camera.append(createIcon(doc, 'camera'));
  brand.querySelector('[data-feedback],[data-collapse]').before(camera);
  scope.listen(camera, 'click', () => compact.querySelector('[data-screenshot]').click());
  const fold = node('span', 'whale-break');
  brand.append(fold);
  const flag = day && node('span', 'whale-flag');
  if (flag) brand.append(flag);

  const peek = !day && picture(PEEK, 'whale-peek');
  if (peek) {
    peek.hidden = true;
    peek.style.top = -RISE + 'px';
    shadow.append(peek); // The shell clips its children, including the resize handle.
  }
  const badge = node('span', 'whale-badge');
  badge.setAttribute('aria-hidden', 'true');
  badge.append(day ? createIcon(doc, WHALE_ICON) : picture(MINI, 'whale-mini'));
  compact.querySelector('.slash').prepend(badge);
  const label = compact.querySelector('.slash-label'), oldLabel = label.textContent;
  label.textContent = '剩余出杀';
  // Reuse every original row and action. The cards plugin can still refresh
  // or clear its own rows while folded or while changing the skin.
  const actions = compact.querySelector('.compact-actions');
  actions.before(summary);
  scope.add(() => { label.textContent = oldLabel; compact.after(summary); });

  let bulletin, state;
  function preference() {
    const enabled = !host.hasAttribute('data-collapsed') && settings.get(WHALE_BROADCAST, true) !== false;
    if (enabled && !bulletin) bulletin = mountBulletin({ shell, info }, () => state);
    if (!enabled && bulletin) { bulletin.dispose(); bulletin = null; }
  }
  function layout() {
    if (scope.closed) return;
    const collapsed = host.hasAttribute('data-collapsed');
    if (peek) {
      const top = host.getBoundingClientRect().top - (win.visualViewport?.offsetTop || 0);
      const visible = canPeek(top, win.innerWidth, host.hasAttribute('data-mobile'),
        host.hasAttribute('data-edge-fixed') || host.hasAttribute('data-edge-hidden'), collapsed);
      peek.hidden = !visible;
      host.toggleAttribute('data-whale-perched', visible);
    }
    const width = brand.clientWidth || parseFloat(host.style.width) || 280;
    const count = brand.querySelectorAll('button:not([hidden])').length;
    const wrap = width < 112 + 32 * count;
    host.toggleAttribute('data-whale-wrap', wrap);
    host.toggleAttribute('data-whale-brief', width < 188 + 32 * (wrap ? 3 : count));
    // Allow for the badge, three actions and a full “未见 ≤12” value.
    // Keep a summary together on the next line instead of clipping a digit.
    const rows = summary.childElementCount;
    const stack = rows > 3 || (rows > 0 && win.innerWidth < 220 + rows * 68);
    host.toggleAttribute('data-whale-stack', stack);
  }
  const changes = new win.MutationObserver(records => {
    if (scope.closed) return;
    if (records.some(r => r.attributeName === 'data-collapsed')) preference();
    layout();
  });
  changes.observe(host, { attributes: true, attributeFilter: ['style', 'data-collapsed', 'data-edge-fixed', 'data-edge-hidden', 'data-mobile'] });
  changes.observe(brand, { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true });
  changes.observe(summary, { childList: true });
  scope.add(() => changes.disconnect());
  scope.listen(win, 'resize', layout);
  if (win.visualViewport) {
    scope.listen(win.visualViewport, 'resize', layout);
    scope.listen(win.visualViewport, 'scroll', layout);
  }
  layout();

  scope.add(shell.bindBattleReadout(value => {
    state = value;
    if (flag) {
      const caption = !value.playing ? '静候开局' : value.partial ? '记录不完整' : '对局进行中';
      if (flag.textContent !== caption) flag.textContent = caption;
    }
    bulletin?.refresh();
  }));
  scope.add(() => bulletin?.dispose());
  scope.add(settings.subscribe(key => { if (key === settings.prefix + WHALE_BROADCAST) preference(); }));
  preference();
}

// Reuse the studio's existing theme refresh. Only the selected built-in
// owns a scope. Ordinary palettes, plugin overrides and disposal add no hooks.
export function createWhaleSkins(ctx, styles) {
  let active = '', scope;
  ctx.scope.add(() => scope?.dispose());
  return { refresh() {
    const mode = whaleMode(ctx.themes.current?.id);
    if (ctx.scope.closed || mode === active) return;
    scope?.dispose();
    active = '';
    scope = null;
    if (!mode) return;
    scope = new ResourceScope();
    try {
      mountSkin(ctx, mode, styles, scope);
      active = mode;
    } catch (error) {
      scope.dispose();
      throw error;
    }
  } };
}
