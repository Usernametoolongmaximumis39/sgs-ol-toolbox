import { STARGAZING_ICON } from '../../ui/plugin-icons.js';
import { beijing, describe, findEntries } from './report.js';
import { watchStars } from './watch.js';
import { STYLES } from './styles.js';

export const manifest = {
  id: 'stargazing',
  name: '自助观星',
  version: '0.2.1',
  releaseNotes: '联网核对官网公告，发现新增内容时可在工具栏查看提醒和详情。',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.555',
  description: '上线自动观星，发现未公告的新活动时提醒',
  icon: STARGAZING_ICON,
  priority: 32768,
  categories: ['tools'],
};

function node(doc, tag, text) {
  const element = doc.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

function artUrl(ctx, item, large) {
  const id = item.hero || item.pic;
  if (!Number.isSafeInteger(id) || id <= 0) return '';
  const path = 'res/runtime/pc/' + (item.hero ? (large ? 'general/big/static/' : 'general/skinShop/') :
    item.id === 100016 ? 'shop/BigGiveBuy/' : 'shop/GiveBuy/') + id + '.png';
  const base = 'https://web.sanguosha.com/220/h5_2/';
  try {
    const native = ctx.window.Laya?.URL?.formatURL?.(path);
    if (native) {
      const url = new URL(native, base);
      if (url.origin === 'https://web.sanguosha.com' && !url.username && !url.password && url.pathname.endsWith('/' + path)) return url.href;
    }
  } catch { /* The game may still be initializing its URL formatter. */ }
  return base + path;
}

function period(row) {
  const format = ms => beijing(ms).slice(5, 16).replace('T', ' ').replace('-', '/');
  return format(row.start) + (row.end ? ' – ' + format(row.end) : ' 起');
}

function openReport(ctx, overlayRoot, onClose, watcher) {
  const doc = ctx.document;
  const el = (tag, cls, text) => {
    const element = node(doc, tag, text);
    if (cls) element.className = cls;
    return element;
  };
  const host = el('div');
  host.dataset.stargazing = '';
  const shadow = host.attachShadow({ mode: 'open' });
  const offStyles = ctx.ui.mountStyles(shadow);
  const dialog = el('dialog', 'report');
  dialog.setAttribute('aria-label', manifest.name);
  const header = el('header');
  const heading = el('div', 'heading');
  const title = el('h1', '', manifest.name);
  title.tabIndex = -1;
  title.prepend(ctx.ui.icon(manifest.icon));
  const iconButton = (icon, label) => {
    const button = el('button', 'icon');
    button.type = 'button';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.append(ctx.ui.icon(icon));
    return button;
  };
  const refresh = iconButton('refresh', '刷新观星报告');
  const close = iconButton('close', '关闭自助观星');
  const status = el('div', 'meta');
  status.setAttribute('role', 'status');
  heading.append(title, refresh, close);
  const search = el('input', 'sgs-input');
  search.type = 'search';
  const narrow = ctx.window.matchMedia('(max-width: 500px)');
  const setPlaceholder = () => { search.placeholder = narrow.matches ? '搜索关键词' : '搜索活动、武将、道具或价格'; };
  setPlaceholder();
  search.setAttribute('aria-label', '搜索观星');
  const category = el('select', 'sgs-select');
  category.setAttribute('aria-label', '选择栏目');
  const filters = el('div', 'filters');
  filters.append(search, category);
  header.append(heading, filters, status);
  const content = el('div', 'content');
  const error = el('p', 'error');
  error.setAttribute('role', 'alert');
  error.hidden = true;
  const results = el('div');
  content.append(error, results);
  const footer = el('footer');
  const link = el('a', '', '官网公告');
  link.href = 'https://www.sanguosha.com/news';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  footer.append('来自游戏配置 · 北京时间 · 仅供参考，以', link, '为准');
  const preview = el('dialog', 'preview');
  const back = iconButton('close', '关闭详情');
  const detail = el('div', 'detail');
  preview.append(back, detail);
  dialog.append(header, content, footer, preview);
  shadow.append(node(doc, 'style', STYLES), dialog);
  overlayRoot.append(host);

  function picture(item, large = false) {
    const url = item && artUrl(ctx, item, large);
    const frame = el('span', large ? 'art' : 'thumb');
    frame.append(ctx.ui.icon(manifest.icon));
    if (url) {
      frame.classList.add('illustrated');
      const img = el('img');
      img.alt = item.name;
      img.referrerPolicy = 'no-referrer';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = url;
      frame.append(img);
    }
    return frame;
  }
  const cost = row => row.costs?.map(x => describe(x) + (x.count === 1 ? ' ×1' : '')).join(' + ') || '';
  function showDetail(row) {
    const label = row.category === '兑换' || row.category === '商城' ? '消耗' : '';
    preview.setAttribute('aria-label', row.name + '详情');
    detail.replaceChildren(el('p', 'meta', row.group + ' · ' + period(row)), el('h2', '', row.name.replaceAll('*', ' · ')));
    if (cost(row)) detail.append(el('p', 'price', label + ' ' + cost(row)));
    if (row.limit) detail.append(el('p', '', row.limit));
    if (row.detail) detail.append(el('p', '', row.detail));
    if (row.contents?.length) detail.append(el('p', '', '内含 ' + row.contents.map(describe).join('、')));
    if (row.choice) detail.append(el('p', 'meta', '可选内容以活动界面为准'));
    const gallery = el('div', 'gallery');
    for (const item of row.items) {
      const figure = el('figure');
      figure.append(picture(item, !!item.hero));
      if (row.name !== describe(item)) figure.append(el('figcaption', '', describe(item).replace('*', ' · ')));
      gallery.append(figure);
    }
    detail.append(gallery);
    preview.showModal();
    preview.scrollTop = 0;
  }
  function card(row) {
    const btn = el('button', 'entry');
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-label', '查看' + row.name + '详情');
    const copy = el('span', 'copy');
    const crystals = row.category === '兑换' && row.items.every(x => x.kind === '动态水晶');
    const main = crystals ? (row.items.length > 1 ? '动态水晶 · ' + row.items.length + ' 项' : row.items[0].name)
      : row.choice && row.items.length > 1 ? row.items[0].name + ' 等 ' + row.items.length + ' 项' : row.name;
    const name = el('strong', '', main.replace('*', ' · '));
    if (marked?.has(row)) {
      name.prepend(el('span', 'new', '新增'));
      btn.setAttribute('aria-label', '新增 · 查看' + row.name + '详情');
    }
    copy.append(name);
    const extra = cost(row) || (row.items.length && row.name !== describe(row.items[0])
      ? row.items.map(describe).join(row.choice ? ' / ' : '、') : row.detail);
    if (extra) {
      const price = el('span', 'price', extra);
      if (row.costs?.length === 1 && row.costs[0].pic) price.prepend(picture(row.costs[0]));
      copy.append(price);
    }
    const label = row.choice ? '多项可选' : crystals ? '动态水晶' : '';
    if (row.limit || label) copy.append(el('span', 'limit', [label, row.limit].filter(Boolean).join(' · ')));
    btn.append(picture(row.items[0]), copy);
    return btn;
  }

  let rows = [], checked, articleCount, cards, marked;
  function setOptions() {
    const selected = category.value;
    const options = ['', ...new Set(rows.map(r => r.category))].map(value => {
      const option = el('option', '', value || '全部栏目');
      option.value = value;
      return option;
    });
    category.replaceChildren(...options);
    if (options.some(o => o.value === selected)) category.value = selected;
    category.disabled = !rows.length;
  }
  function draw() {
    if (!checked) return;
    const entries = findEntries(rows, category.value, search.value);
    const groups = new Map();
    for (const row of entries) {
      const key = [row.start, row.end, row.category, row.group].join('|');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    cards = new WeakMap();
    results.replaceChildren();
    status.textContent = beijing(checked).slice(11, 16) + ' 已核对 ' + articleCount + ' 篇公告 · ' + entries.length + ' 条未公告线索';
    const count = entries.filter(row => marked?.has(row)).length;
    if (count) status.textContent += ' · 新增 ' + count + ' 条';
    for (const group of groups.values()) {
      const first = group[0], region = el('section');
      const bar = el('div', 'bar');
      bar.append(el('h2', '', first.group), el('span', 'tag', first.category), el('time', '', period(first)));
      const grid = el('div', 'grid');
      // Show distinctive rewards ahead of the material conversion rows in the same shop.
      for (const row of group.sort((a, b) => Number(!!b.items[0]?.hero) - Number(!!a.items[0]?.hero))) {
        const btn = card(row);
        cards.set(btn, row);
        grid.append(btn);
      }
      region.append(bar, grid);
      results.append(region);
    }
    if (!entries.length) results.append(el('p', 'message', rows.length ? '没有符合关键词的条目' : '暂无尚未开场且未见公告的活动'));
    content.scrollTop = 0;
  }
  function render(state) {
    if (state.message && refresh.disabled) {
      status.textContent = state.message;
      return;
    }
    checked = state.checked;
    articleCount = state.articleCount;
    rows = state.rows || [];
    marked = state.marked;
    preview.close();
    detail.replaceChildren();
    results.replaceChildren();
    refresh.disabled = !!state.message;
    content.setAttribute('aria-busy', String(refresh.disabled));
    status.textContent = state.message || '核对未完成，已暂停展示';
    error.hidden = true;
    if (state.failure || state.missing?.length) {
      error.textContent = state.failure ? state.failure + '。请稍后刷新。' : '部分配置未能读取：' + state.missing.join('、');
      error.hidden = false;
    }
    if (checked) { setOptions(); draw(); }
  }

  const scope = ctx.scope;
  const stop = [
    scope.listen(narrow, 'change', setPlaceholder),
    scope.listen(refresh, 'click', watcher.refresh),
    scope.listen(search, 'input', draw),
    scope.listen(category, 'change', draw),
    scope.listen(results, 'click', e => {
      const row = cards?.get(e.target.closest('.entry'));
      if (row?.start > Date.now()) showDetail(row);
    }),
    scope.listen(shadow, 'error', e => {
      const img = e.target;
      if (img.tagName === 'IMG') {
        img.parentElement?.classList.add('missing');
        img.remove();
      }
    }, true),
    scope.listen(back, 'click', () => preview.close()),
    scope.listen(preview, 'close', () => detail.replaceChildren()),
    scope.listen(close, 'click', () => release()),
    scope.listen(dialog, 'cancel', event => { if (event.target === dialog) { event.preventDefault(); release(); } }),
  ];
  const release = scope.add(() => {
    detach();
    for (const off of stop) off();
    preview.close();
    dialog.close();
    offStyles();
    host.remove();
    onClose();
  });
  setOptions();
  dialog.showModal();
  title.focus();
  const detach = watcher.open(render);
  return release;
}

export function activate(ctx) {
  // A live report belongs to the plugin. Market checks can rebuild the HUD
  // panel while the dialog is open, so its host sits outside that panel.
  let closeReport, currentTrigger, currentBadge, unread = 0;
  const watcher = watchStars(ctx, count => {
    unread = count;
    if (currentBadge) {
      currentBadge.hidden = !count;
      currentBadge.textContent = count ? '新增 ' + count + ' 条' : '';
    }
  });
  ctx.ui.registerPanel({
    id: 'main',
    category: 'tools',
    render(container) {
      const { root: panel, button, dispose } = ctx.ui.panel(container);
      const trigger = button('打开观星', manifest.icon, () => {
        const root = container.getRootNode();
        closeReport ??= openReport(ctx, root.host ? root : ctx.document.body, () => {
          closeReport = undefined;
          if (currentTrigger?.isConnected) currentTrigger.focus();
        }, watcher);
      });
      trigger.setAttribute('aria-haspopup', 'dialog');
      currentBadge = node(ctx.document, 'span', unread ? '新增 ' + unread + ' 条' : '');
      currentBadge.hidden = !unread;
      currentBadge.className = 'primary';
      currentBadge.style.whiteSpace = 'nowrap';
      trigger.append(currentBadge);
      panel.append(trigger);
      currentTrigger = trigger;
      return ctx.scope.add(() => {
        if (currentTrigger === trigger) currentTrigger = currentBadge = undefined;
        dispose();
      });
    },
  });
}

export default { manifest, activate };
