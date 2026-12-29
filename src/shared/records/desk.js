import { exportExcel, gameSource, resultName, sourceName } from './excel.js';
import { createRecordNameMatcher, orderRecords, playedGenerals, recordTime, sizes, summarizeBattles, winRate } from './record-preview.js';

export const number = new Intl.NumberFormat('zh-CN');
export const clock = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

export function node(tag, text, className) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function option(label, value) {
  const el = node('option', label);
  el.value = value;
  return el;
}

export function timestamp(at) {
  const element = node('time', clock.format(at));
  element.dateTime = new Date(at).toISOString();
  return element;
}


const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + number.format(Math.abs(n));
const changeClass = n => n > 0 ? 'gain' : n < 0 ? 'loss' : 'muted';
const resultClass = row => row.result === 0 ? 'win' : row.result === 1 ? 'loss' : 'muted';
const duration = seconds => seconds == null ? '—' : Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
const moreAbout = row => [row.position && row.position + ' 号位', row.duration != null && '时长 ' + duration(row.duration),
  row.gameId && gameSource(row) + ' · ' + row.gameId].filter(Boolean).join('　');

const paths = {
  ledger: 'M5 3h14v18H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 0v18M11 8h5m-5 4h4',
  battle: 'M3 3l4 1 12 13-2 2L4 7Zm11 16 5-5m-1 4 3 3M14 8l4-4 3-1-1 4-4 4M9 15l-4 4m0-5 5 5m-4-1-3 3',
  review: 'M12 3a9 9 0 1 0 .01 0M12 7v6m0 4v-.5',
  table: 'M3 4h18v16H3zM3 9h18M3 15h18M10 9v11',
  cards: 'M3 4h18v6H3zM3 14h18v6H3z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  reset: 'M3 10a9 9 0 1 1 1 7M3 4v6h6',
  close: 'M6 6l12 12M6 18 18 6',
  arrow: 'M9 6l6 6-6 6',
  search: 'M10 3a7 7 0 1 0 .01 0M15 15l6 6',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  panel: 'M3 4h18v16H3zM14 4v16',
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;

function controls(shared) {
  return `<div class="history-header">
    <div class="tabs" role="group" aria-label="记录类型">
      <button data-stream="events">${icon('ledger')}${shared ? '账本流水' : '道具流水'}</button>
      <button data-stream="matches">${icon('battle')}${shared ? '对局战绩' : '战绩与出框'}</button>
      <button data-stream="review">${icon('review')}待核对</button>
    </div>
    <div class="actions">
      <div class="segments" role="group" aria-label="查看方式">
        <button id="table">${icon('table')}表格</button>
        <button id="cards">${icon('cards')}图文</button>
      </div>
      <button id="export" disabled title="导出全部筛选结果为 JSON" aria-label="导出查询结果为 JSON">JSON</button>
      <button id="excel" class="primary" disabled title="下载所有符合当前筛选的记录，包含其他页">${icon('download')}导出 Excel</button>
    </div>
  </div>
      <div class="filters" id="filters">
        <label class="keyword">搜索<div>${icon('search')}<input id="search" type="search" aria-label="搜索记录" maxlength="80"></div></label>
        <button id="expand" aria-expanded="false">${icon('filter')}筛选</button>
        <label class="time-filter">开始时间 <input id="from" type="datetime-local"></label>
        <label class="time-filter">结束时间 <input id="to" type="datetime-local"></label>
        <label data-event-filter>登录范围 <select id="period">
          <option value="all">全部登录</option>
          <option value="session">最近一次登录</option>
        </select></label>
        <label data-event-filter>流水类型 <select id="kind">
          <option value="all">全部日志</option>
          <option value="goods">物品流水</option>
          <option value="prayer">祈愿台</option>
        </select></label>
        <label data-match-filter hidden>对局模式 <select id="match-mode">
          <option value="0">全部模式</option>
          <option value="26">排位赛</option>
          <option value="35">斗地主</option>
          <option value="44">单骑无双</option>
        </select></label>
        <label data-match-filter hidden>身份或先后手 <select id="match-side">
          <option value="all">不限</option>
        </select></label>
        <label data-match-filter hidden>对局结果 <select id="match-result">
          <option value="all">全部结果</option>
          <option value="win">胜利</option>
          <option value="loss">失败</option>
          <option value="draw">平局</option>
        </select></label>
        <label data-match-filter hidden>出框记录 <select id="match-frame">
          <option value="all">全部对局</option>
          <option value="with">已记录出框</option>
          <option value="without">未记录出框</option>
        </select></label>
        <label>排序<select id="order">
          <option value="newest">最新在前</option><option value="oldest">最早在前</option>
        </select></label>
        <button id="reset" aria-label="清除筛选" title="清除筛选">${icon('reset')}重置</button>
      </div>
  <div class="result-header">
    <p id="summary" role="status"></p>
    <div class="pager">
      <span id="export-state" role="status"></span>
      <button id="toggle" aria-controls="amounts" hidden></button>
      <select id="size" aria-label="每页条数"></select>
      <nav id="pages" aria-label="记录分页" hidden>
        <button id="prev" aria-label="上一页">${icon('arrow')}</button>
        <span id="page"></span>
        <button id="next" aria-label="下一页">${icon('arrow')}</button>
      </nav>
    </div>
  </div>
  <div class="results">
    <div class="grid-scroll" tabindex="0" aria-label="记录明细">
      <table id="grid" aria-label="记录明细"></table>
      <ul id="rows"></ul>
      <p id="empty" class="muted" hidden></p>
    </div>
    <aside id="amounts" hidden></aside>
  </div>
  <dialog id="detail" aria-label="记录详情"><form method="dialog"><button title="关闭" aria-label="关闭详情">${icon('close')}</button></form><ul></ul></dialog>`;
}

function eventRow(row) {
  const article = node('li', undefined, 'row'), heading = node('div', undefined, 'row-head');
  heading.append(node('strong', sourceName(row)), timestamp(row.at));
  const items = node('p', undefined, 'items');
  for (const item of row.items) {
    const change = node('span', `${item.name} ${item.delta > 0 ? '+' : '−'}${number.format(Math.abs(item.delta))}`, item.delta > 0 ? 'gain' : '');
    change.title = `物品 ID ${item.id}`;
    items.append(change);
  }
  if (row.prayer) items.append(node('span', `${row.prayer.name} · ${number.format(row.prayer.times)} 次`));
  article.append(heading, items);
  if (row.note) article.append(node('p', row.note, 'muted'));
  const details = node('details');
  details.append(node('summary', '查看流水详情'), node('pre', JSON.stringify(row, null, 2)));
  article.append(details);
  return article;
}

function generalRowMargins(widths, available, gap) {
  const length = widths.length, margins = Array(length).fill(0);
  const total = widths.reduce((sum, width) => sum + width, gap * (length - 1));
  if (total <= available) return margins;

  const lines = Array(length + 1).fill(Infinity), costs = [...lines];
  const breaks = [], remaining = [];
  lines[length] = costs[length] = 0;
  // Use the fewest rows, then minimize the variance in the number of generals per row.
  for (let start = length - 1; start >= 0; start--) {
    let used = -gap;
    for (let index = start; index < length; index++) {
      used += gap + Math.min(widths[index], available);
      if (used > available) break;
      const end = index + 1;
      const count = end - start;
      const lineCount = lines[end] + 1, cost = costs[end] + count * count;
      if (lineCount < lines[start] || lineCount === lines[start] && cost <= costs[start]) {
        lines[start] = lineCount;
        costs[start] = cost;
        breaks[start] = end;
        remaining[start] = available - used;
      }
    }
  }
  for (let start = 0; breaks[start] < length; start = breaks[start]) {
    // Fill the end of this flex line, with a pixel left for layout rounding.
    margins[breaks[start] - 1] = Math.max(0, remaining[start] - 1);
  }
  return margins;
}

function layoutGenerals(rows) {
  const layouts = [];
  for (const list of rows.querySelectorAll('.general-list')) {
    const items = [...list.children], available = list.getBoundingClientRect().width;
    if (items.length < 2 || !available) continue;
    const widths = items.map(item => item.getBoundingClientRect().width);
    const margins = generalRowMargins(widths, available, parseFloat(getComputedStyle(list).columnGap));
    layouts.push({ items, margins });
  }
  for (const { items, margins } of layouts) {
    items.forEach((item, index) => {
      const margin = margins[index] ? `${margins[index]}px` : '';
      if (item.style.marginInlineEnd !== margin) item.style.marginInlineEnd = margin;
    });
  }
}

function generalList(label, generals) {
  const section = node('div', undefined, 'match-generals');
  const list = node('ul', undefined, 'general-list');
  list.setAttribute('aria-label', label);
  for (const { id, name, avatarUrl, portraitUrl } of generals) {
    const item = node('li', undefined, 'general');
    item.title = `${name} · 武将 #${id}`;
    const avatar = node('span', '将', 'general-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    if (avatarUrl) {
      const image = node('img');
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      let fallback = portraitUrl;
      image.addEventListener('error', () => {
        if (fallback) {
          image.src = fallback;
          fallback = null;
        } else image.remove();
      });
      image.src = avatarUrl;
      avatar.append(image);
    }
    item.append(avatar, node('span', name, 'general-name'));
    list.append(item);
  }
  section.append(node('span', label, 'general-label'), list);
  return section;
}

function matchRow(row) {
  const article = node('li', undefined, 'row'), heading = node('div', undefined, 'row-head');
  const title = node('strong', `${row.mode} · ${row.side} · `);
  title.append(node('span', resultName(row), resultClass(row)));
  heading.append(title, timestamp(recordTime(row)));
  const details = (ids, names) => ids?.map((id, i) => ({ id, name: names[i] }));
  const played = row.generalDetails ?? details(row.generalIds, row.generals);
  const frame = row.frameDetails ?? details(row.frameIds, row.frame);
  article.append(heading);
  if (played?.length) article.append(generalList(row.frameOnly ? '选中' : '出场', played));
  article.append(frame ? generalList('出框', frame) : node('p', '暂无已核实的出框', 'muted'));
  article.append(node('p', moreAbout(row), 'muted match-extra'));
  return article;
}

function battleFilters(elements) {
  return { mode: Number(elements['match-mode'].value), side: elements['match-side'].value,
    result: elements['match-result'].value, frame: elements['match-frame'].value };
}

function updateSides(elements) {
  const { mode, side } = battleFilters(elements);
  const options = [['全部', 'all']];
  if (mode !== 35) options.push([mode === 26 ? '先手（1、4）' : '先手', 'first'],
    [mode === 26 ? '后手（2、3）' : '后手', 'second']);
  if (mode === 0 || mode === 35) options.push(['地主', 'landlord'], ['农民', 'farmer']);
  elements['match-side'].replaceChildren(...options.map(([label, value]) => option(label, value)));
  if (options.some(([, value]) => value === side)) elements['match-side'].value = side;
}


function heading(columns) {
  const head = node('thead'), line = node('tr');
  for (const [label, cls] of columns) {
    const cell = node('th', label, cls);
    cell.scope = 'col';
    line.append(cell);
  }
  head.append(line);
  return head;
}

function cell(text, cls = '') {
  const item = node('td', text == null || text === '' ? '—' : text, cls);
  if (text != null) item.title = String(text);
  return item;
}

function itemColumn(items, value, style, cls) {
  if (!items.length) return cell(null, cls);
  const list = node('td', undefined, cls);
  for (const item of items) {
    const span = node('span', value(item), style?.(item));
    span.title = span.textContent;
    list.append(span);
  }
  return list;
}

function tableRows(elements, rows, battle, pageStart) {
  const body = node('tbody');
  const balances = !battle && rows.some(row => row.items.some(item => item.balance != null));
  const columns = battle
    ? [['时间', 'stamp'], ['模式', 'mode'], ['身份 / 顺序', 'side'], ['号位', 'seat'], ['结果', 'score'], ['时长', 'length'],
      ['出场 / 选中', 'played'], ['出框武将'], ['对局编号', 'game-id']]
    : [['记录时间', 'stamp'], ['来源', 'source'], ['物品名称', 'item-name'], ['物品 ID', 'item-id'], ['变动', 'delta'],
      ...(balances ? [['变动后', 'delta']] : []), ['祈愿 / 说明', 'note'], ['流水编号', 'event-id']];
  const head = heading([['序号', 'index'], ...columns, ['详情', 'inspect']]);
  rows.forEach((row, index) => {
    const tr = node('tr');
    const time = cell(clock.format(recordTime(row)), 'timestamp');
    if (battle) time.title = row.endedAt ? '对局结束时间' : row.frameAt ? '出框时间' : '本机记录时间';
    tr.append(cell(number.format(pageStart + index + 1), 'muted index'), time);
    if (battle) {
      const frame = cell(row.frame?.join('、') || '未记录', 'muted');
      const id = cell(row.gameId, 'code');
      if (row.gameId) id.title = gameSource(row) + ' · ' + row.gameId;
      tr.append(cell(row.mode), cell(row.side), cell(row.position), cell(resultName(row), resultClass(row)),
        cell(duration(row.duration), 'numeric'), cell(row.generals.join('、'), 'chosen'), frame, id);
    } else {
      tr.append(cell(sourceName(row)), itemColumn(row.items, i => i.name), itemColumn(row.items, i => i.id, null, 'code'),
        itemColumn(row.items, i => signed(i.delta), i => changeClass(i.delta), 'delta'));
      if (balances) tr.append(itemColumn(row.items, i => i.balance == null ? '—' : number.format(i.balance), null, 'delta'));
      tr.append(cell(row.prayer ? row.prayer.name + ' · ' + number.format(row.prayer.times) + ' 次' : row.note, 'muted'),
        cell(row.id, 'code'));
    }
    const action = node('td'), button = node('button');
    button.innerHTML = icon('arrow');
    button.title = '查看第 ' + (pageStart + index + 1) + ' 条详情';
    button.setAttribute('aria-label', button.title);
    button.onclick = () => {
      elements.detail.querySelector('ul').replaceChildren(battle ? matchRow(row) : eventRow(row));
      elements.detail.showModal();
    };
    action.append(button);
    tr.append(action);
    body.append(tr);
  });
  elements.grid.className = battle ? 'battle-grid' : 'ledger-grid';
  elements.grid.replaceChildren(head, body);
}

// The sidebar is scoped to all matching records, including the other pages.
function overview(panel, battle, rows) {
  panel.hidden = !rows?.length;
  panel.replaceChildren();
  if (panel.hidden) return;
  const title = node('h2', battle ? '武将表现' : '物品收支');
  title.append(node('span', '全部筛选结果 · ' + number.format(rows.length) + ' 项'));
  const wrap = node('div', undefined, 'side-scroll');
  const grid = node('table'), body = node('tbody');
  grid.setAttribute('aria-label', battle ? '各模式武将统计' : '筛选结果收支合计');
  grid.append(heading(battle ? [['武将'], ['模式'], ['出场'], ['胜 / 负'], ['胜率']] :
    [['物品'], ['收入'], ['消耗'], ['净变动']]), body);
  for (const row of rows) {
    const line = node('tr'), name = cell(row.name);
    name.title = row.name + ' · ID ' + row.id;
    if (battle) {
      const rate = winRate(row);
      line.append(name, cell(row.mode, 'muted'), cell(number.format(row.played)), cell(row.wins + ' / ' + row.losses),
        cell(rate == null ? null : (rate * 100).toFixed(1) + '%', rate == null ? 'muted' : 'chosen'));
    } else {
      const net = row.income - row.expense;
      line.append(name, cell(number.format(row.income)), cell(number.format(row.expense)), cell(signed(net), changeClass(net)));
    }
    body.append(line);
  }
  wrap.append(grid);
  panel.append(title, wrap);
}

function localQuery(records, { stream, query, page, pageSize, from, to, kind, battle, order, export: allRows }) {
  const source = records[stream] || [];
  const text = query.trim().toLocaleLowerCase('zh-CN');
  const matchesName = text && createRecordNameMatcher(text);
  const includes = value => value != null && matchesName(value);
  const filtered = source.filter(row => {
    if (recordTime(row) < from || recordTime(row) > to) return false;
    if (!battle) return (kind === 'all' || kind === row.kind || kind === 'prayer' && row.type === 2010)
      && (!text || row.items.some(item => String(item.id) === text || includes(item.name)) ||
        includes(row.prayer?.name) || row.prayer?.itemId != null && String(row.prayer.itemId) === text);
    return (!battle.mode || row.modeId === battle.mode) && (battle.side === 'all' || row.sideId === battle.side)
      && (battle.result === 'all' || row.result === ({ win: 0, loss: 1, draw: 255 })[battle.result])
      && (battle.frame === 'all' || !!row.frame === (battle.frame === 'with'))
      && (!text || row.gameId === text || includes(row.mode) || row.generals.some(includes) || row.frame?.some(includes)
        || row.generalIds.some(id => String(id) === text) || row.frameIds?.some(id => String(id) === text));
  });
  orderRecords(filtered, order);
  const groups = new Map();
  if (stream === 'events') for (const row of filtered) for (const { name, id, delta } of row.items) {
    if (!groups.has(id)) groups.set(id, { name, id, income: 0, expense: 0 });
    const group = groups.get(id);
    if (delta > 0) group.income += delta;
    else group.expense -= delta;
  }
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  page = Math.min(page, pages);
  return { stream, page, pages, count: filtered.length, rows: allRows ? filtered : filtered.slice((page - 1) * pageSize, page * pageSize),
    amounts: [...groups.values()], statistics: battle ? playedGenerals(filtered) : [],
    summary: battle ? summarizeBattles(filtered) : { [stream]: source.length } };
}

export function download(blob, name) {
  const link = node('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 15000);
}

export function openDesk({ read, draw, privateView = false, shared = false, records, label, start = 'events',
  surface = document, authorize, saveFile = download }) {
  const byId = id => surface.getElementById(id);
  const elements = {};
  const root = byId('desk');
  root.innerHTML = controls(shared);
  for (const el of root.querySelectorAll('[id]')) elements[el.id] = el;
  const { order, size, rows, summary, search, grid, detail, empty, prev, next, pages, excel } = elements;
  const json = elements.export, status = elements['export-state'];
  const tabs = [...root.querySelectorAll('[data-stream]')];
  const filters = [...elements.filters.querySelectorAll('select, input')];
  const wide = matchMedia(surface === document ? '(min-width: 1280px)' : '(min-width: 900px)');
  const narrow = matchMedia('(max-width: 700px)');
  let collapsed = narrow.matches, manualPanel = false;
  const scroll = root.querySelector('.grid-scroll');
  let stream, page = 1, active, timer, displayed, dense = wide.matches, manual = false;
  read ??= query => localQuery(records, query);
  json.hidden = !privateView;
  elements.period.closest('label').hidden = !privateView;
  size.replaceChildren(...sizes.map(n => option(n + ' 条 / 页', n)));
  size.value = dense ? '100' : '30';
  function showError(message) {
    byId('error').textContent = message;
    byId('error').hidden = !message;
  }
  function togglePanel() {
    elements.toggle.hidden = !elements.amounts.childElementCount;
    elements.amounts.hidden = collapsed || elements.toggle.hidden;
    elements.toggle.setAttribute('aria-expanded', String(!collapsed));
    elements.toggle.innerHTML = icon('panel') + (collapsed ? '显示汇总' : '收起汇总');
  }
  elements.toggle.onclick = () => { manualPanel = true; collapsed = !collapsed; togglePanel(); };
  function onNarrow() {
    if (!manualPanel) { collapsed = narrow.matches; togglePanel(); }
  }
  elements.expand.onclick = () => {
    const open = elements.filters.classList.toggle('expanded');
    elements.expand.setAttribute('aria-expanded', String(open));
  };
  function selection() {
    const from = elements.from.value ? new Date(elements.from.value).getTime() : 0;
    const to = elements.to.value ? new Date(elements.to.value).getTime() + 59999 : 8640000000000000;
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to < from)
      throw new Error('请检查时间范围，结束时间须晚于或等于开始时间');
    return { stream, page, pageSize: Number(size.value), order: order.value, from, to,
      period: elements.period.value, kind: elements.kind.value, query: search.value,
      ...(stream === 'matches' ? { battle: battleFilters(elements) } : {}) };
  }
  function renderRows() {
    elements.table.setAttribute('aria-pressed', String(dense));
    elements.cards.setAttribute('aria-pressed', String(!dense));
    root.classList.toggle('dense', dense);
    rows.hidden = dense;
    grid.hidden = !dense || !displayed?.count;
    scroll.scrollTop = 0;
    scroll.scrollLeft = 0;
    grid.replaceChildren();
    rows.replaceChildren();
    if (!displayed?.count) return;
    const matches = stream === 'matches';
    if (dense) tableRows(elements, displayed.rows, matches, (page - 1) * Number(size.value));
    else {
      rows.replaceChildren(...displayed.rows.map(matches ? matchRow : eventRow));
      if (matches) scheduleLayout();
    }
  }
  function show(data) {
    draw?.(data);
    displayed = data;
    page = data.page;
    const s = data.summary;
    const battle = stream === 'matches';
    const rate = winRate(s);
    summary.textContent = battle
      ? '战绩 ' + number.format(s.matches) + ' 局 · 出框 ' + number.format(s.frames) + ' 局 · ' +
        s.wins + ' 胜 ' + s.losses + ' 负 ' + s.draws + ' 平' + (s.unknown ? ' · 未知 ' + s.unknown + ' 局' : '') +
        (s.frameOnly ? ' · 仅出框 ' + s.frameOnly + ' 局' : '') + ' · 胜率 ' + (rate == null ? '—' : (rate * 100).toFixed(1) + '%')
      : '筛选结果 ' + number.format(data.count) + ' / ' + number.format(s[stream]) +
        (stream === 'review' ? ' 条待核对 · 未计入收支' : ' 条已知流水');
    if (!battle && elements.period.value === 'session') summary.textContent += data.latestLogin
      ? ' · 登录于 ' + clock.format(data.latestLogin) : ' · 暂无已同步的登录时间';
    overview(elements.amounts, battle, battle ? data.statistics : data.amounts);
    togglePanel();
    pages.hidden = data.pages < 2;
    prev.disabled = page <= 1;
    next.disabled = page >= data.pages;
    elements.page.textContent = page + ' / ' + data.pages;
    excel.disabled = json.disabled = !data.count;
    empty.hidden = !!data.count;
    empty.textContent = filters.some(field => !field.closest('label').hidden && field !== order &&
      (field.tagName === 'SELECT' ? field.selectedIndex > 0 : field.value.trim())) ? '没有匹配的记录' : '暂无记录';
    renderRows();
  }
  async function load(task) {
    try {
      const data = await read(selection(), task.signal);
      if (active === task) show(data);
    } catch (error) {
      if (active === task) {
        showError('读取失败 · ' + error.message);
        summary.textContent = '暂无可用结果';
      }
    } finally { if (active === task) root.removeAttribute('aria-busy'); }
  }
  function reload({ resetPage, debounce } = {}) {
    active?.abort();
    clearTimeout(timer);
    if (resetPage) page = 1;
    const task = active = new AbortController();
    displayed = null;
    showError('');
    detail.close();
    root.setAttribute('aria-busy', 'true');
    rows.replaceChildren();
    grid.replaceChildren();
    elements.amounts.replaceChildren();
    empty.hidden = pages.hidden = elements.amounts.hidden = elements.toggle.hidden = true;
    excel.disabled = json.disabled = true;
    status.textContent = '';
    summary.textContent = '正在读取…';
    if (debounce) timer = setTimeout(() => load(task), 160);
    else void load(task);
  }
  function resetFilters() {
    for (const field of filters) {
      if (field.tagName === 'SELECT') field.selectedIndex = 0;
      else field.value = '';
    }
    updateSides(elements);
  }
  function switchStream(value, reset = false) {
    if (reset) resetFilters();
    stream = value;
    const battle = stream === 'matches';
    for (const tab of tabs) {
      tab.setAttribute('aria-pressed', String(tab.dataset.stream === stream));
      tab.hidden = tab.dataset.stream === 'review' ? !privateView && !records.review?.length :
        !privateView && !shared && !records[tab.dataset.stream];
    }
    for (const field of root.querySelectorAll('[data-event-filter]')) field.hidden = battle || !privateView && field.contains(elements.period);
    for (const field of root.querySelectorAll('[data-match-filter]')) field.hidden = !battle;
    elements.filters.classList.toggle('match-filters', battle);
    search.value = '';
    search.placeholder = battle ? '武将、模式或对局编号' : '道具名称或 ID';
    order.options.length = 2;
    if (battle) order.append(option('时长从长到短', 'longest'), option('时长从短到长', 'shortest'));
    reload({ resetPage: true });
  }
  for (const tab of tabs) tab.onclick = () => {
    if (stream !== tab.dataset.stream) switchStream(tab.dataset.stream);
  };
  for (const filter of filters) filter.addEventListener(filter === search ? 'input' : 'change', () => {
    if (filter === elements['match-mode']) updateSides(elements);
    reload({ resetPage: true, debounce: filter === search });
  });
  elements.reset.onclick = () => {
    resetFilters();
    reload({ resetPage: true });
  };
  size.onchange = () => reload({ resetPage: true });
  prev.onclick = () => { page--; reload(); };
  next.onclick = () => { page++; reload(); };
  elements.table.onclick = () => { manual = dense = true; renderRows(); };
  elements.cards.onclick = () => { manual = true; dense = false; renderRows(); };
  let layoutFrame;
  function scheduleLayout() {
    if (dense || !active) return;
    layoutFrame ??= requestAnimationFrame(() => {
      layoutFrame = undefined;
      layoutGenerals(rows);
    });
  }
  function onWide() { if (!manual) { dense = wide.matches; renderRows(); } }
  wide.addEventListener('change', onWide);
  narrow.addEventListener('change', onNarrow);
  const observer = new ResizeObserver(scheduleLayout);
  observer.observe(rows);
  document.fonts?.addEventListener('loadingdone', scheduleLayout);
  async function save(xlsx) {
    if (!displayed?.count || excel.disabled || (!xlsx && !privateView)) return;
    const task = active;
    excel.disabled = json.disabled = true;
    status.textContent = '正在导出…';
    showError('');
    try {
      if (authorize && (!await authorize() || task !== active)) {
        if (task === active) status.textContent = '未导出';
        return;
      }
      const query = selection();
      const scope = [['账号', label()], ['记录类型', tabs.find(tab => tab.dataset.stream === stream).textContent]];
      if (records?.warning) scope.push(['完整性提示', records.warning]);
      for (const field of filters) {
        const parent = field.closest('label');
        if (parent.hidden || !field.value) continue;
        scope.push([parent.firstChild.textContent.trim(), field.selectedOptions?.[0]?.textContent ?? field.value]);
      }
      const data = await read({ ...query, export: true }, task.signal);
      if (task !== active) return;
      if (!data.rows.length) throw new Error('没有可导出的记录，请刷新页面');
      const blob = xlsx ? await exportExcel(data, scope) :
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      if (task !== active) return;
      const title = stream === 'matches' ? '战绩与出框' : stream === 'review' && xlsx ? '待核对流水' : '账本';
      const suffix = data.account?.userCode ?? (privateView ? '查询结果' : shared ? '分享记录' : records.owner);
      if (saveFile(blob, title + '-' + suffix + (xlsx ? '.xlsx' : '.json')) === false) {
        status.textContent = '未导出';
        return;
      }
      status.textContent = '已导出 ' + number.format(data.rows.length) + ' 条';
    } catch (error) {
      if (task === active) { showError('导出失败 · ' + error.message); status.textContent = ''; }
    } finally { if (task === active) excel.disabled = json.disabled = false; }
  }
  excel.onclick = () => save(true);
  json.onclick = () => save(false);
  updateSides(elements);
  switchStream(start);
  function dispose() {
    active?.abort();
    active = displayed = null;
    clearTimeout(timer);
    if (layoutFrame != null) cancelAnimationFrame(layoutFrame);
    observer.disconnect();
    wide.removeEventListener('change', onWide);
    narrow.removeEventListener('change', onNarrow);
    document.fonts?.removeEventListener('loadingdone', scheduleLayout);
    detail.close();
    root.replaceChildren();
  }
  return { reload, dispose };
}
