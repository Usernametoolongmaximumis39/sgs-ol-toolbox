import { STARGAZING_ICON } from '../../ui/plugin-icons.js';
import { requestNative } from '../../shared/request-native.js';
import { beijing, compareSections, describe, findEntries, rewardsOf } from './report.js';
import { collection } from './collection.js';
import { watchStars } from './watch.js';
import { catalogueView } from './catalogue-view.js';
import { STYLES } from './styles.js';

export const manifest = {
  id: 'stargazing',
  name: '自助观星',
  version: '0.4.0',
  releaseNotes: '在「工具 → 自助观星 → 武将与皮肤」查看新增武将、皮肤和技能说明变化。首次按账号在本机留存对照记录，后续自动核对并提醒，不上传记录。收录不代表已上线，文字变化也不一定影响实际结算。',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.555',
  description: '自动提醒未公告的活动、新武将、新皮肤和武将技能变更',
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

export function bindNewsLink(ctx, link, dialog) {
  const url = 'https://www.sanguosha.com/news';
  const granted = () => ctx.permissions == null || ctx.permissions.has?.('navigation') === true;
  const enable = () => {
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  };
  // An unapproved href can also be opened via the context menu or middle click.
  if (granted()) enable();
  else {
    link.tabIndex = 0;
    link.setAttribute('role', 'link');
    link.style.cursor = 'pointer';
    link.style.textDecoration = 'underline';
  }
  let pending = false;
  const visit = event => {
    if (event.type === 'keydown' && event.key !== 'Enter' || event.type === 'auxclick' && event.button !== 1) return;
    if (link.href && granted()) return;
    event.preventDefault();
    if (pending || !dialog.open) return;
    pending = true;
    const done = () => { pending = false; };
    Promise.resolve(requestNative(ctx, 'navigation', '在新窗口打开三国杀官网公告列表。', () => {
      if (!dialog.open || !link.isConnected) return;
      enable();
      ctx.window.open(url, '_blank', 'noopener,noreferrer');
    })).catch(error => ctx.reportError?.(error)).finally(done);
  };
  return ['click', 'auxclick', 'keydown'].map(type => ctx.scope.listen(link, type, visit));
}

function reportWindow(ctx, overlayRoot, onClose, watcher, name) {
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
  // A reminder can open before the Tools panel exists. Outside the shell
  // the report cannot inherit its theme variables.
  let offTheme;
  if (overlayRoot === doc.body) {
    const applyTheme = ({ tokens }) => {
      for (const [key, value] of Object.entries(tokens)) host.style.setProperty('--sgs-' + key, value);
    };
    applyTheme(ctx.themes.current);
    offTheme = ctx.themes.subscribe(applyTheme);
  }
  const dialog = el('dialog', 'report');
  dialog.setAttribute('aria-label', name);
  const header = el('header');
  const heading = el('div', 'heading');
  const title = el('h1', '', name);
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
  const refresh = iconButton('refresh', name === manifest.name ? '刷新观星报告' : '刷新武将与皮肤');
  const close = iconButton('close', '关闭' + name);
  const status = el('div', 'meta');
  status.setAttribute('role', 'status');
  heading.append(title, refresh, close);
  const search = el('input', 'sgs-input');
  search.type = 'search';
  const filters = el('div', 'filters');
  const segment = el('div', 'sgs-segments collection');
  segment.setAttribute('role', 'group');
  header.append(heading, filters, segment, status);
  const content = el('div', 'content');
  const error = el('p', 'error');
  error.setAttribute('role', 'alert');
  error.hidden = true;
  const results = el('div');
  content.append(error, results);
  const footer = el('footer');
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

  function mount(render, stop) {
    const scope = ctx.scope;
    let detach;
    stop.push(
      scope.listen(refresh, 'click', watcher.refresh),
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
    );
    const release = scope.add(() => {
      detach?.();
      for (const off of stop) off();
      preview.close();
      dialog.close();
      offTheme?.();
      offStyles();
      host.remove();
      onClose();
    });
    dialog.showModal();
    title.focus();
    detach = watcher.open(render);
    return release;
  }
  return { dialog, el, header, filters, search, segment, refresh, status, content, error, results, footer, preview, detail, picture, mount };
}

function openReport(ctx, overlayRoot, onClose, watcher) {
  const { dialog, el, header, filters, search, segment, refresh, status, content, error, results, footer, preview, detail, picture, mount }
    = reportWindow(ctx, overlayRoot, onClose, watcher, manifest.name);
  const category = el('select', 'sgs-select');
  const narrow = ctx.window.matchMedia('(max-width: 500px)');
  const setPlaceholder = () => {
    search.placeholder = narrow.matches ? '搜索关键词' : '搜索活动、武将、道具或价格';
  };
  setPlaceholder();
  search.setAttribute('aria-label', '搜索观星');
  category.setAttribute('aria-label', '选择栏目');
  filters.append(search, category);
  const jump = el('select', 'sgs-select jump');
  jump.setAttribute('aria-label', '跳转到分区');
  jump.disabled = true;
  segment.setAttribute('aria-label', '按上新和拥有状态筛选');
  let selectedState = '全部', labels;
  const states = ['上新', '未拥有', '已拥有', '待确认'];
  for (const value of ['全部', ...states.slice(0, 3)]) {
    const button = el('button', '', value);
    button.type = 'button';
    button.value = value;
    button.setAttribute('aria-pressed', String(value === selectedState));
    if (value === '上新') button.title = '配置显示在活动开场当天或开场前 24 小时内开放';
    segment.append(button);
  }
  header.append(jump);
  const link = el('a', '', '官网公告');
  footer.append('来自游戏配置 · 北京时间 · 仅供参考，以', link, '为准');
  const cost = row => row.costs?.map(x => describe(x) + (x.count === 1 ? ' ×1' : '')).join(' + ') || '';
  function badges(items, button) {
    const counts = new Map();
    for (const item of items) for (const label of labels(item)) counts.set(label, (counts.get(label) || 0) + 1);
    const line = el('span', 'badges');
    for (const label of states) {
      if (!counts.has(label)) continue;
      const text = label + (items.length > 1 ? ' ' + counts.get(label) : '');
      const badge = el('span', 'badge', text);
      badge.dataset.state = label;
      line.append(badge);
      if (button) button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + text);
    }
    return line;
  }
  function itemStatus(item) {
    const line = badges([item]);
    if (item.launch) line.append(el('span', 'meta', (item.kind === '动态水晶' ? '动态开放 ' : '开放 ') +
      beijing(item.launch).slice(0, 16).replace('T', ' ')));
    if (item.kind === '动态水晶') line.append(el('span', 'meta', '按背包内的水晶判断'));
    return line;
  }
  function showDetail(row) {
    const label = row.category === '兑换' || row.category === '商城' ? '消耗' : '';
    preview.setAttribute('aria-label', row.name + '详情');
    detail.replaceChildren(el('p', 'meta', row.group + ' · ' + period(row)), el('h2', '', row.name.replaceAll('*', ' · ')));
    if (row.route) detail.append(el('p', 'price', row.route));
    if (cost(row)) detail.append(el('p', 'price', label + ' ' + cost(row)));
    if (row.limit) detail.append(el('p', '', row.limit));
    if (row.detail) detail.append(el('p', '', row.detail));
    if (!isPrize(row) && row.contents?.length) {
      const contents = el('div', 'contents');
      contents.append(el('strong', '', '内含'));
      for (const item of row.contents) {
        const part = el('div', 'part', describe(item));
        part.append(itemStatus(item));
        contents.append(part);
      }
      detail.append(contents);
    }
    if (row.choice) detail.append(el('p', 'meta', '可选内容以活动界面为准'));
    const gallery = el('div', 'gallery');
    for (const item of row.items) {
      const figure = el('figure');
      if (row.name !== describe(item)) figure.append(el('figcaption', '', (isPrize(row) ? prizeLabel(row, item) + ' · ' : '') + describe(item).replace('*', ' · ')));
      figure.append(itemStatus(item), picture(item, !!item.hero));
      gallery.append(figure);
    }
    detail.append(gallery);
    preview.showModal();
    preview.scrollTop = 0;
  }
  const isPrize = row => row.group === '祈愿台' || row.group === '寻宝阁';
  const prizeLabel = (row, item) => row.group === '祈愿台' && item.kind === '武将'
    ? (row.mainHero === item.hero ? '主奖' : '陪跑') : item.kind;
  const matches = item => selectedState === '全部' || labels(item).includes(selectedState);
  function pool(row) {
    const line = el('div', 'pool');
    line.setAttribute('role', 'group');
    line.setAttribute('aria-label', row.name);
    const heading = el('strong', 'pool-name', row.name);
    if (row.token?.pic) {
      const icon = picture(row.token);
      icon.title = row.token.name;
      heading.prepend(icon);
    }
    if (marked?.has(row)) heading.prepend(el('span', 'new', '新线索'));
    const avatars = el('div', 'avatars');
    const items = row.items.filter(matches);
    avatars.style.setProperty('--columns', items.length);
    for (const item of items) {
      const role = prizeLabel(row, item);
      const title = describe(item).replace('*', ' · ');
      const button = el('button', 'entry');
      button.type = 'button';
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-label', row.name + ' · ' + role + ' · 查看' + title + '详情');
      const copy = el('span', 'copy');
      const name = el('strong', '', title);
      if (item.kind === '皮肤' && item.name.includes('*')) {
        const [skin, general] = title.split(' · ');
        name.replaceChildren(skin, el('span', 'skin-owner', general));
      }
      copy.append(name, el('span', 'price', role), badges([item], button));
      button.append(picture(item), copy);
      cards.set(button, { ...row, items: [item] });
      avatars.append(button);
    }
    line.append(heading, avatars);
    return line;
  }
  function card(row) {
    const btn = el('button', 'entry');
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-label', '查看' + row.name + '详情');
    const copy = el('span', 'copy');
    const first = row.items.find(matches) || row.items[0];
    const crystals = row.category === '兑换' && row.items.every(x => x.kind === '动态水晶');
    const choices = row.choice && row.items.length > 1;
    const main = crystals ? (row.items.length > 1 ? '动态水晶 · ' + row.items.length + ' 项' : row.items[0].name)
      : choices ? first.name : row.name;
    const title = main.replace('*', ' · ');
    const name = el('strong', '', title);
    const thumb = picture(first);
    if (marked?.has(row)) {
      thumb.append(el('span', 'new', '新线索'));
      btn.setAttribute('aria-label', '新线索 · 查看' + row.name + '详情');
    }
    copy.append(name);
    const extra = isPrize(row) ? '' : [row.route, cost(row)].filter(Boolean).join(' · ') || (row.items.length && row.name !== describe(row.items[0])
      ? row.items.map(describe).join(row.choice ? ' / ' : '、') : row.detail);
    if (extra) {
      const price = el('span', 'price', extra);
      if (!row.route && row.costs?.length === 1 && row.costs[0].pic) price.prepend(picture(row.costs[0]));
      copy.append(price);
    }
    if (isPrize(row)) copy.append(el('span', 'limit', '奖品待游戏下发'));
    if (!isPrize(row) && row.contents?.length) copy.append(el('span', 'limit', '内含 ' + row.contents.map(describe).join('、')));
    const label = choices ? row.items.length + ' 项可选' : row.choice ? '多项可选' : crystals ? '动态水晶' : '';
    if (row.limit || label) copy.append(el('span', 'limit', [label, row.limit].filter(Boolean).join(' · ')));
    copy.append(badges(rewardsOf(row), btn));
    btn.append(thumb, copy);
    return btn;
  }

  let rows = [], prizes = [], checked, articleCount, cards, marked;
  function setOptions() {
    const selected = category.value;
    const options = ['', ...new Set([...prizes, ...rows].map(r => r.category))].map(value => {
      const option = el('option', '', value || '全部栏目');
      option.value = value;
      return option;
    });
    category.replaceChildren(...options);
    if (options.some(o => o.value === selected)) category.value = selected;
    category.disabled = !rows.length && !prizes.length;
  }
  function draw() {
    if (!checked) return;
    const showingPrizes = category.value === '本期奖品';
    labels = collection(ctx.native);
    const source = showingPrizes ? prizes : rows;
    const entries = findEntries(source, category.value, search.value, selectedState === '全部' ? undefined : matches);
    const groups = new Map();
    for (const row of entries) {
      const key = [row.start, row.end, row.category, row.group].join('|');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    cards = new WeakMap();
    results.replaceChildren();
    if (showingPrizes) status.textContent = '本期奖品 · 含已公告内容 · ' + entries.length + ' 项';
    else status.textContent = beijing(checked).slice(11, 16) + ' 已核对 ' + articleCount + ' 篇公告 · ' + entries.length + ' 条未公告线索';
    const count = entries.filter(row => marked?.has(row)).length;
    if (count) status.textContent += ' · 新增 ' + count + ' 条';
    jump.replaceChildren(el('option', '', '跳转到分区'));
    jump.disabled = !groups.size;
    const ordered = [...groups.values()].sort((a, b) => compareSections(a[0], b[0]));
    for (const group of ordered) {
      const first = group[0], region = el('section');
      jump.append(el('option', '', first.group + ' · ' + period(first).slice(0, 11) + ' · ' + group.length + ' 项'));
      const bar = el('div', 'bar');
      bar.append(el('h2', '', first.group), el('span', 'tag', first.reference ? '宣传图预览' : first.category),
        el('time', '', (first.reference ? '入口展示 ' : '') + period(first)));
      const grid = el('div', isPrize(first) ? 'grid prize-list' : 'grid');
      if (first.category === '任务' || first.category === '充消') {
        group.sort((a, b) => (a.questOrder ?? Infinity) - (b.questOrder ?? Infinity));
      } else {
        group.sort((a, b) => Number(!!b.items[0]?.hero) - Number(!!a.items[0]?.hero));
      }
      for (const row of group) {
        if (isPrize(row) && row.items.length) {
          grid.append(pool(row));
          continue;
        }
        const btn = card(row);
        cards.set(btn, row);
        grid.append(btn);
      }
      region.append(bar, grid);
      results.append(region);
    }
    if (!entries.length) {
      const pending = ['已拥有', '未拥有'].includes(selectedState) &&
        findEntries(source, category.value, search.value, x => labels(x).includes('待确认')).length;
      let message = '没有符合关键词的条目';
      if (pending) message = '未找到匹配项，部分收藏待确认。请在登录并加载背包后刷新。';
      else if (selectedState !== '全部') message = '没有符合当前筛选条件的条目';
      else if (!showingPrizes && !rows.length) message = '暂无尚未开场且未见公告的活动';
      results.append(el('p', 'message', message));
    }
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
    prizes = state.prizes || [];
    marked = state.marked;
    labels = undefined;
    for (const button of segment.children) button.disabled = !checked;
    preview.close();
    detail.replaceChildren();
    results.replaceChildren();
    jump.disabled = true;
    category.disabled = !checked;
    refresh.disabled = !!state.message;
    content.setAttribute('aria-busy', String(refresh.disabled));
    status.textContent = state.message || '核对未完成，已暂停展示';
    error.hidden = true;
    if (state.upgrade) {
      error.textContent = '查看夺宝行动、占星秘宝和限时宝箱需更新工具箱核心至 0.6.559 或更高版本。';
      error.hidden = false;
    }
    if (state.failure || state.missing?.length) {
      error.textContent = state.failure ? state.failure + '。请稍后刷新。' : '部分配置未能读取：' + state.missing.join('、');
      error.hidden = false;
    }
    if (checked) { setOptions(); draw(); }
  }

  const scope = ctx.scope;
  const stop = [
    ...bindNewsLink(ctx, link, dialog),
    scope.listen(narrow, 'change', setPlaceholder),
    scope.listen(search, 'input', draw),
    scope.listen(segment, 'click', e => {
      const button = e.target.closest('button');
      if (!button || button.value === selectedState) return;
      selectedState = button.value;
      for (const option of segment.children) option.setAttribute('aria-pressed', String(option === button));
      draw();
    }),
    scope.listen(jump, 'change', () => {
      const section = results.children[jump.selectedIndex - 1];
      jump.selectedIndex = 0;
      if (!section) return;
      section.querySelector('.entry')?.focus({ preventScroll: true });
      content.scrollTop += section.getBoundingClientRect().top - content.getBoundingClientRect().top - 10;
    }),
    scope.listen(category, 'change', draw),
    scope.listen(results, 'click', e => {
      const row = cards?.get(e.target.closest('.entry'));
      if (row?.category === '本期奖品' || row?.start > Date.now()) showDetail(row);
    }),
  ];
  setOptions();
  return mount(render, stop);
}

export function activate(ctx) {
  // A live report belongs to the plugin. Market checks can rebuild the HUD
  // panel while the dialog is open, so its host sits outside that panel.
  const activities = { name: '打开观星', icon: manifest.icon, count: 0 };
  const catalogue = { name: '武将与皮肤', icon: 'skins', count: 0 };
  let closeReport;
  function update(entry, count) {
    entry.count = count;
    if (!entry.badge) return;
    entry.badge.hidden = !count;
    entry.badge.textContent = count ? '新增 ' + count + ' 条' : '';
  }
  const watcher = watchStars(ctx, (stars, changes) => {
    update(activities, stars);
    update(catalogue, changes);
  }, () => show(activities), () => show(catalogue));
  function show(entry) {
    if (ctx.scope.signal.aborted) return;
    const root = entry.trigger?.getRootNode();
    const overlay = root?.host ? root : ctx.document.body;
    const onClose = () => {
      closeReport = undefined;
      if (entry.trigger?.isConnected) entry.trigger.focus();
    };
    closeReport ??= entry === activities ? openReport(ctx, overlay, onClose, watcher)
      : catalogueView(ctx.scope, reportWindow(ctx, overlay, onClose, watcher.catalogue, catalogue.name));
  }
  ctx.ui.registerPanel({
    id: 'main',
    category: 'tools',
    render(container) {
      const { root: panel, button, dispose } = ctx.ui.panel(container);
      panel.style.display = 'grid';
      panel.style.gap = '6px';
      panel.style.gridTemplateColumns = 'minmax(0,1fr)';
      const entries = [activities, catalogue];
      for (const entry of entries) {
        const trigger = entry.trigger = button(entry.name, entry.icon, () => show(entry));
        trigger.style.flexWrap = 'wrap';
        trigger.setAttribute('aria-haspopup', 'dialog');
        entry.badge = node(ctx.document, 'span');
        entry.badge.className = 'primary';
        entry.badge.style.whiteSpace = 'nowrap';
        update(entry, entry.count);
        trigger.append(entry.badge);
        panel.append(trigger);
      }
      return ctx.scope.add(() => {
        for (const entry of entries) if (entry.trigger?.parentNode === panel) entry.trigger = entry.badge = undefined;
        dispose();
      });
    },
  });
}

export default { manifest, activate };
