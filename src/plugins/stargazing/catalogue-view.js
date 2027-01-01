import { beijing } from '../../shared/schedule.js';

const time = value => beijing(value).slice(0, 16).replace('T', ' ');
const title = row => row.name.replaceAll('*', ' · ');
const item = row => ({ name: title(row), hero: row.kind === '新皮肤' ? row.id : row.id * 100 });

// Keep the full original sentences readable. Highlight the differing middle
// so a one-character change in a lengthy description is easy to spot.
function highlight(el, line, text, other) {
  if (!text || !other) return line.append(text || '未配置');
  const a = [...text], b = [...other];
  let start = 0, end = 0;
  const limit = Math.min(a.length, b.length);
  while (start < limit && a[start] === b[start]) start++;
  while (end < limit - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  line.append(a.slice(0, start).join(''), el('mark', '', a.slice(start, a.length - end).join('')), a.slice(a.length - end).join(''));
}

export function catalogueView(scope, ui) {
  const { dialog, el, filters, search, segment, refresh, status, content, error, results, footer, preview, detail, picture, mount } = ui;
  const kinds = ['新武将', '新皮肤', '技能变更'];
  const cards = new WeakMap();
  let selected = '全部', state;
  dialog.classList.add('catalogue');
  search.placeholder = '搜索武将、皮肤、技能或编号';
  search.setAttribute('aria-label', search.placeholder);
  filters.append(search);
  segment.setAttribute('aria-label', '按变更类型筛选');
  for (const kind of ['全部', ...kinds]) {
    const button = el('button', '', kind);
    button.type = 'button';
    button.value = kind;
    button.setAttribute('aria-pressed', String(kind === selected));
    segment.append(button);
  }
  footer.textContent = '按游戏配置对比 · 北京时间 · 收录不代表已上线，技能文字变化不一定影响实际结算。';

  function card(row) {
    const entry = el('button', 'entry');
    entry.type = 'button';
    entry.setAttribute('aria-haspopup', 'dialog');
    entry.setAttribute('aria-label', '查看' + title(row) + '原画');
    const copy = el('span', 'copy');
    copy.append(el('strong', '', title(row)), el('span', 'meta', '#' + row.id));
    entry.append(picture(item(row)), copy);
    cards.set(entry, row);
    if (!row.changes.length) return entry;
    const block = el('article', 'revision');
    block.append(entry);
    for (const { label, before, after } of row.changes) {
      const change = el('div', 'change');
      if (row.kind === '新武将') {
        const [skill, ...lines] = after.split('\n');
        change.append(el('strong', 'price', skill), el('p', '', lines.join('\n')));
      } else {
        change.append(el('strong', 'price', label));
        for (const [key, value, other] of [['改前', before, after], ['改后', after, before]]) {
          if (value === undefined && /^(新增|移除|补充)/.test(label)) continue;
          const line = el('p');
          line.append(el('b', 'tag', key));
          highlight(el, line, value, other);
          change.append(line);
        }
      }
      block.append(change);
    }
    return block;
  }
  function draw() {
    results.replaceChildren();
    content.scrollTop = 0;
    if (!state.checked) {
      if (!state.loading && !state.failure) results.append(el('p', 'message', '请先登录游戏，首次核对会建立本机快照。'));
      return;
    }
    if (!state.rows.length) {
      results.append(el('p', 'message', '已建立本机快照，暂未发现变化。下次核对将与这份快照对比。'));
      return;
    }
    const words = search.value.toLowerCase().trim().split(/\s+/);
    const groups = new Map();
    for (const row of state.rows) {
      if (selected !== '全部' && row.kind !== selected) continue;
      const text = [row.kind, row.name, row.id, ...row.changes.flatMap(c => [c.label, c.before, c.after])].join(' ').toLowerCase();
      if (!words.every(word => text.includes(word))) continue;
      const key = row.at + row.kind;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    for (const rows of [...groups.values()].sort((a, b) => b[0].at - a[0].at || kinds.indexOf(a[0].kind) - kinds.indexOf(b[0].kind))) {
      const { kind, from, at } = rows[0];
      const section = el('section'), bar = el('div', 'bar');
      const dates = el('time', '', time(from) + ' → ' + time(at));
      bar.append(el('h2', '', kind), el('span', 'tag', rows.length + ' 项'), dates);
      const grid = el('div', kind === '新皮肤' ? 'grid' : 'grid comparisons');
      for (const row of rows) grid.append(card(row));
      section.append(bar, grid);
      results.append(section);
    }
    if (!groups.size) results.append(el('p', 'message', '没有符合筛选条件的变更'));
  }
  function render(next) {
    state = next;
    refresh.disabled = !!state.loading;
    content.setAttribute('aria-busy', String(refresh.disabled));
    error.hidden = !state.failure;
    error.textContent = state.failure ? '核对未完成：' + state.failure + '。请稍后刷新。' : '';
    status.textContent = state.loading ? '正在核对游戏配置…' : state.checked ?
      '快照 ' + time(state.checked) + ' · ' + state.generals + ' 名武将 · ' + state.skins + ' 款皮肤' : '尚未建立快照';
    if (state.loading && state.checked) return;
    preview.close();
    detail.replaceChildren();
    draw();
  }
  return mount(render, [
    scope.listen(search, 'input', draw),
    scope.listen(segment, 'click', event => {
      const button = event.target.closest('button');
      if (!button || selected === button.value) return;
      selected = button.value;
      for (const option of segment.children) option.setAttribute('aria-pressed', String(option === button));
      draw();
    }),
    scope.listen(results, 'click', event => {
      const row = cards.get(event.target.closest('button'));
      if (!row) return;
      preview.setAttribute('aria-label', title(row) + '原画');
      detail.replaceChildren(el('h2', '', title(row)), picture(item(row), true));
      preview.showModal();
      preview.scrollTop = 0;
    }),
  ]);
}
