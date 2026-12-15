import { releaseHistory } from './release-history-data.js';
import { baselines, changeTypes, compareReleases, fetchReleases, repository } from './release-history-model.js';

const style = `
.release-log{min-width:0;color:var(--sgs-text);font:12px/1.55 var(--sgs-font,sans-serif);overflow-wrap:anywhere}
details.release-log{border:1px solid var(--sgs-border);border-radius:var(--sgs-radius,8px);background:var(--sgs-surface);margin:8px 0}
.release-log>summary{padding:10px;cursor:pointer;color:var(--sgs-accent);font-weight:600}
.release-log>summary span{margin-left:8px;font-size:.92em;font-weight:400;color:var(--sgs-muted)}
details.release-log .rl-body{padding:0 10px 10px}
.release-log .rl-head,.release-log .rl-actions,.release-log .rl-title,.release-log .rl-entry-head{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
.release-log .rl-head,.release-log .rl-title{justify-content:space-between}
.release-log .rl-head{margin:6px 0 7px}
.release-log .rl-overview{margin:0 0 8px;display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 8px}
.release-log .rl-overview strong{font-size:1.16em;line-height:1.5;color:var(--sgs-accent)}
.release-log .rl-overview span{font-size:.94em;color:var(--sgs-muted)}
.release-log .rl-tools{margin:4px 0 9px}
.release-log .rl-tools summary{font-size:1em;cursor:pointer;color:var(--sgs-accent)}
.release-log .rl-tools summary:focus-visible{outline:2px solid var(--sgs-accent)}
.release-log .rl-entry-head strong{line-height:1.55}
.release-log .rl-tag{font-weight:600;border:1px solid var(--sgs-border)}
.release-log .rl-form{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px}
.release-log label,.release-log .rl-muted,.release-log time{color:var(--sgs-muted);font-size:.93em}
.release-log label{min-width:0;display:block}
.release-log select,.release-log input[type=search]{margin:3px 0 0;padding:4px;border:1px solid var(--sgs-border);background:var(--sgs-bg);color:var(--sgs-text);font:inherit;min-height:31px;border-radius:6px;width:100%;min-width:0;max-width:100%}
.release-log input[type=search]{margin:7px 0;padding:5px 8px}
.release-log button{font:inherit;padding:4px 7px;min-height:28px;white-space:normal;max-width:100%;color:var(--sgs-accent);background:var(--sgs-raised);border:1px solid var(--sgs-border);border-radius:6px;cursor:pointer}
.release-log button:disabled{cursor:wait;opacity:.7}
.release-log .rl-filters{display:flex;gap:4px;flex-wrap:wrap;margin:0 0 6px}
.release-log .rl-filters button{flex:1;padding:3px 4px;font-size:.92em;color:var(--sgs-muted)}
.release-log .rl-filters button[aria-pressed=true]{color:var(--sgs-text);border-color:var(--sgs-accent);box-shadow:inset 0 -2px var(--sgs-accent)}
.release-log [hidden]{display:none!important}
.release-log :focus-visible{outline:2px solid var(--sgs-accent);outline-offset:1px}
.release-log a{color:var(--sgs-accent);text-decoration:underline;text-underline-offset:3px}
.release-log .rl-title{margin:12px 0 2px;color:var(--sgs-accent)}
.release-log .rl-entry{padding:9px 0;border-top:1px solid var(--sgs-border)}
.release-log .rl-entry-head{align-items:baseline;flex-wrap:nowrap}
.release-log .rl-tag{flex:none;font-size:.9em;color:var(--sgs-accent);padding:1px 5px;background:var(--sgs-raised);border-radius:4px}
.release-log .rl-text{margin:4px 0;line-height:1.7}
.release-log .rl-actions{margin:8px 0 0;justify-content:space-between}
.release-log .rl-status:not(:empty){margin-top:6px;color:var(--sgs-muted)}
`;

export function createReleaseHistory(win, current) {
  // Survive shell rerenders without storing account data or changing update settings.
  let records = releaseHistory, target = current, from = '', keyword = '', filter = '', expanded = false;
  let toolsOpen = false;
  return function mount(container, { inline = false } = {}) {
    const doc = container.ownerDocument;
    const el = (tag, text, cls) => {
      const node = doc.createElement(tag);
      if (text) node.textContent = text;
      if (cls) node.className = cls;
      return node;
    };
    function button(label, click) {
      const node = el('button', label);
      node.type = 'button'; node.onclick = click;
      return node;
    }
    function link(label, version) {
      const node = el('a', label);
      node.href = repository + '/releases' + (version ? '/tag/v' + encodeURIComponent(version) : '');
      node.target = '_blank'; node.rel = 'noopener noreferrer';
      return node;
    }
    const root = el(inline ? 'section' : 'details', '', 'release-log');
    if (!inline) {
      const summary = el('summary', '更新日志');
      summary.append(el('span', '当前 ' + current));
      root.append(summary);
      root.open = expanded;
    }
    const body = el('div', '', 'rl-body');
    const overview = el('div', '', 'rl-overview');
    const tools = el('details', '', 'rl-tools');
    const toolLabel = el('summary', '历史对比与搜索');
    tools.open = toolsOpen;
    const head = el('div', '', 'rl-head');
    const form = el('div', '', 'rl-form');
    const select = label => {
      const field = el('label', label), node = el('select');
      node.setAttribute('aria-label', label);
      field.append(node); form.append(field);
      return node;
    };
    const base = select('从哪个版本'), goal = select('对比到');
    const search = el('input'); search.type = 'search'; search.placeholder = '搜索插件、功能或修复项';
    search.setAttribute('aria-label', '搜索更新日志'); search.value = keyword;
    const count = el('div', '', 'rl-muted'); count.setAttribute('role', 'status');
    const list = el('div'), footer = el('div', '', 'rl-actions');
    const notice = el('div', '', 'rl-status'); notice.setAttribute('role', 'status');
    const filters = el('div', '', 'rl-filters');
    filters.setAttribute('role', 'group'); filters.setAttribute('aria-label', '筛选变更类型');
    for (const type of changeTypes) {
      const chip = button(type, () => { filter = filter === type ? '' : type; render(); });
      chip.dataset.type = type; chip.title = '只看' + type + '，再点一次显示全部';
      filters.append(chip);
    }
    const reset = button('当前 ' + current, () => choose(current));
    const upgrade = button('', () => choose(records[0].version, current));
    head.append(reset, upgrade);

    function render() {
      list.replaceChildren();
      const releases = compareReleases(records, target, from);
      const changes = releases.flatMap(row => row.items);
      const isCurrent = target === current && releases.length === 1;
      const label = isCurrent ? '本版更新 ' + target : '版本对比';
      overview.replaceChildren(el('strong', label));
      if (releases.length) {
        overview.append(el('span', isCurrent ? '对比上版 ' + from : from + ' → ' + target));
      } else {
        overview.replaceChildren(el('strong', current ? '当前版本 ' + current : '更新日志'));
      }
      toolLabel.textContent = keyword.trim() ? '历史对比与搜索 · ' + keyword.trim() : '历史对比与搜索';
      for (const chip of filters.children) {
        const type = chip.dataset.type;
        const n = changes.filter(item => item[0] === type).length;
        chip.hidden = !n;
        chip.textContent = type + ' ' + n;
        chip.setAttribute('aria-pressed', String(type === filter));
      }
      filters.hidden = ![...filters.children].some(chip => !chip.hidden);
      if (!releases.length) {
        count.textContent = '尚未收录该版本的连续记录。请同步日志或查看官方发布页。';
        return;
      }
      const query = keyword.trim().toLowerCase();
      const types = [...changeTypes, '发布说明'];
      let shown = 0;
      for (const row of releases) {
        const items = row.items.filter(item => (!filter || item[0] === filter) &&
          (!query || [row.version, row.previous, ...item].join(' ').toLowerCase().includes(query)))
          .sort((a, b) => types.indexOf(a[0]) - types.indexOf(b[0]));
        if (!items.length) continue;
        shown += items.length;
        const group = el('section'), title = el('div', '', 'rl-title');
        title.append(el('strong', row.previous + ' → ' + row.version), el('time', row.date));
        if (isCurrent) title.hidden = true;
        group.append(title);
        for (const [kind, name, detail, component] of items) {
          const entry = el('article', '', 'rl-entry');
          if (name || changeTypes.includes(kind)) {
            const heading = el('div', '', 'rl-entry-head');
            heading.append(el('span', kind, 'rl-tag'));
            if (name) heading.append(el('strong', name));
            entry.append(heading);
          }
          entry.append(el('div', detail, 'rl-text'));
          if (component) entry.append(el('div', component, 'rl-muted'));
          group.append(entry);
        }
        group.append(link('查看 ' + row.version + ' 发布原文', row.version));
        list.append(group);
      }
      const prefix = isCurrent ? releases[0].date : releases.length + ' 个版本';
      count.textContent = shown ? prefix + ' · ' + shown + ' 项' + (query || filter ? '匹配' : '变化')
        : '没有找到匹配项，请更换关键词或取消筛选。';
    }

    function options(node, versions, selected) {
      node.replaceChildren();
      for (const v of versions) {
        const option = el('option', v);
        option.value = v; node.append(option);
      }
      node.value = selected;
    }
    function update() {
      const goals = records.map(row => row.version);
      if (!goals.includes(current)) goals.unshift(current);
      const available = baselines(records, target);
      if (!available.includes(from)) from = available[0] || '';
      options(goal, goals, target);
      options(base, available, from);
      base.disabled = !available.length;
      upgrade.textContent = '对比 ' + records[0].version;
      upgrade.title = '查看从当前版本到最新收录版本的所有变化';
      upgrade.hidden = !baselines(records, records[0].version).includes(current);
      render();
    }
    function choose(version, since = '') {
      target = version; from = since; filter = keyword = search.value = '';
      update();
    }
    goal.onchange = () => { target = goal.value; from = filter = ''; update(); };
    base.onchange = () => { from = base.value; filter = ''; render(); };
    search.oninput = () => { keyword = search.value; render(); };

    let request;
    const sync = button('同步日志', async () => {
      if (request) return;
      const controller = request = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      sync.disabled = true;
      notice.textContent = '正在读取 GitHub 正式发布记录…';
      try {
        const next = await fetchReleases(win, controller.signal, records);
        if (request !== controller || controller.signal.aborted) return;
        records = next; update();
        notice.textContent = '已同步至 ' + records[0].version + '，可在上方选择版本。';
      } catch {
        if (request === controller) notice.textContent = '同步失败，已保留原有日志。可稍后重试。';
      } finally {
        clearTimeout(timer);
        if (request === controller) { request = null; sync.disabled = false; }
      }
    });
    sync.title = '从 GitHub 获取最近的正式发布说明，不安装更新';
    footer.append(sync, link('官方发布页'));
    tools.append(toolLabel, head, form, search);
    body.append(overview, filters, tools, count, list,
      el('div', '插件版本按发布时的目录列出。Lite 可在插件市场单独更新已安装的插件。', 'rl-muted'),
      footer, notice);
    root.append(el('style', style), body);
    container.append(root);
    update();
    return () => {
      if (!inline) expanded = root.open;
      toolsOpen = tools.open;
      request?.abort(); request = null;
      root.remove();
    };
  };
}
