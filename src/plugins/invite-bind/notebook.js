const STATE_KEY = 'state-v1';
const PREFIX = /(?:三国杀\s*OL\s*周年庆|三国杀\s*OL|周年庆|绑定码|邀请码|我的码)\s*[:：]?\s*/gi;
const CODE = /^[A-Z0-9]{8}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STYLES = `
  .invite-notebook{display:grid;gap:8px;padding:8px 0;overflow-wrap:anywhere}
  .invite-notebook input,.invite-notebook textarea,.invite-notebook button{box-sizing:border-box;color:var(--sgs-text,#eee3cc);background:var(--sgs-surface,#2c2922);border:1px solid var(--sgs-border,#665b42);border-radius:7px;padding:6px 8px;font:inherit}
  .invite-notebook input,.invite-notebook textarea{display:block;width:100%;min-width:0}
  .invite-notebook textarea{resize:vertical;min-height:4rem;line-height:1.45}
  .invite-notebook input:focus,.invite-notebook textarea:focus,.invite-notebook button:focus{outline:2px solid var(--sgs-accent,#dbba70);outline-offset:1px}
  .invite-notebook li button{margin:2px}
`;

export function codesIn(text) {
  const words = String(text ?? '').replace(PREFIX, ' ').toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  return [...new Set(words.filter(word => CODE.test(word)))];
}

export function dayKey(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function normalizeNotebook(raw) {
  const state = { myCode: '', codes: [], history: Object.create(null) };
  if (!raw || typeof raw !== 'object') return state;
  if (typeof raw.myCode === 'string' && CODE.test(raw.myCode)) state.myCode = raw.myCode;
  for (const [code, date] of Object.entries(raw.history ?? {})) {
    if (CODE.test(code) && typeof date === 'string' && DAY.test(date)) state.history[code] = date;
  }
  const seen = new Set();
  for (const entry of Array.isArray(raw.codes) ? raw.codes : []) {
    if (!entry || typeof entry.code !== 'string' || !CODE.test(entry.code) || seen.has(entry.code)) continue;
    seen.add(entry.code);
    const item = {
      code: entry.code,
      note: typeof entry.note === 'string' ? entry.note.slice(0, 40) : '',
      boundAt: DAY.test(entry.boundAt ?? '') ? entry.boundAt : state.history[entry.code] ?? '',
      addedAt: Number(entry.addedAt) || 0,
    };
    state.codes.push(item);
    if (item.boundAt) state.history[item.code] = item.boundAt;
  }
  excludeOwnCode(state);
  return state;
}

function excludeOwnCode(state) {
  state.codes = state.codes.filter(item => item.code !== state.myCode);
  delete state.history[state.myCode];
}

export function renderNotebook(ctx, container) {
  const doc = ctx.document;
  const state = normalizeNotebook(ctx.storage.get(STATE_KEY, null));
  const disposers = [];
  let disposed = false;
  const element = (tag, text) => {
    const node = doc.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const listen = (node, type, handler) => {
    node.addEventListener(type, handler);
    disposers.push(() => node.removeEventListener(type, handler));
  };
  const button = (label, action) => {
    const node = element('button', label);
    node.type = 'button';
    listen(node, 'click', action);
    return node;
  };
  const label = (text, field) => {
    const node = element('label', text);
    node.append(field);
    return node;
  };

  const root = element('section');
  root.className = 'invite-notebook';
  const styles = element('style', STYLES);
  const own = element('input');
  own.type = 'text';
  own.value = state.myCode;
  const paste = element('textarea');
  paste.rows = 3;
  const list = element('ul');
  const rows = new Map();
  const summary = element('p');
  const status = element('p');
  status.setAttribute('aria-live', 'polite');
  const pending = () => state.codes.filter(item => !item.boundAt);
  const remaining = (day = dayKey()) => Math.max(0, 3 - Object.values(state.history).filter(date => date === day).length);
  const save = () => { ctx.storage.set(STATE_KEY, state); refresh(); };
  let displayedDay;

  function refreshSummary() {
    displayedDay = dayKey();
    summary.textContent = `笔记估算剩余 ${remaining(displayedDay)}/3 次，待绑 ${pending().length} 个。实际次数请查看游戏。`;
  }

  function refresh() {
    refreshSummary();
    const noSlots = remaining(displayedDay) === 0;
    const codes = new Set(state.codes.map(item => item.code));
    for (const [code, row] of rows) {
      if (codes.has(code)) continue;
      row.node.remove();
      rows.delete(code);
    }
    for (const item of state.codes) {
      let row = rows.get(item.code);
      if (!row) {
        const itemButton = (action, text) => {
          const control = element('button', text);
          control.type = 'button';
          control.dataset.action = action;
          control.dataset.code = item.code;
          return control;
        };
        row = {
          node: element('li'), text: element('span'),
          mark: itemButton('mark'), remove: itemButton('remove', '删除'),
        };
        row.node.append(row.text, row.mark, row.remove);
        rows.set(item.code, row);
        list.append(row.node);
      }
      const text = `${item.code} · ${item.boundAt || '待绑'} `;
      const label = item.boundAt ? '撤销标记' : '标记已绑';
      if (row.text.textContent !== text) row.text.textContent = text;
      if (row.mark.textContent !== label) row.mark.textContent = label;
      row.mark.disabled = !item.boundAt && noSlots;
    }
  }
  listen(list, 'click', event => {
    const control = event.target.closest?.('button[data-code]');
    const index = state.codes.findIndex(item => item.code === control?.dataset.code);
    if (index < 0) return;
    const item = state.codes[index];
    if (item.code === state.myCode) return;
    if (control.dataset.action === 'remove') {
      const focused = control.getRootNode().activeElement === control;
      state.codes.splice(index, 1);
      save();
      if (focused) {
        const neighbor = state.codes[index] ?? state.codes[index - 1];
        (rows.get(neighbor?.code)?.remove ?? paste).focus();
      }
      return;
    }
    if (item.boundAt) {
      delete state.history[item.code];
      item.boundAt = '';
    } else {
      const day = dayKey();
      if (remaining(day) === 0) return;
      item.boundAt = day;
      state.history[item.code] = day;
    }
    save();
  });
  async function copy(value) {
    try {
      await ctx.window.navigator?.clipboard?.writeText?.(value);
      if (!disposed) status.textContent = ctx.window.navigator?.clipboard ? '已复制。' : '当前浏览器不支持复制。';
    } catch {
      if (!disposed) status.textContent = '复制失败，请检查浏览器权限。';
    }
  }
  root.append(styles, element('strong', '本地笔记'), element('p', '这里保存手工记录，实际绑定结果和名额以游戏为准。'),
    label('我的绑定码', own),
    button('保存绑定码', () => {
      const codes = codesIn(own.value);
      if (own.value.trim() && codes.length !== 1) { status.textContent = '请输入一个 8 位字母数字绑定码。'; return; }
      state.myCode = codes[0] ?? '';
      excludeOwnCode(state);
      status.textContent = '已保存。';
      save();
    }), label('粘贴绑定码或码池（可多行）', paste), button('导入', () => {
      const known = new Set([state.myCode, ...state.codes.map(item => item.code)]);
      const codes = codesIn(paste.value).filter(code => !known.has(code));
      for (const code of codes) state.codes.push({ code, note: '', addedAt: Date.now(), boundAt: state.history[code] ?? '' });
      status.textContent = codes.length ? `导入 ${codes.length} 个码。` : '没有新的绑定码。';
      if (codes.length) paste.value = '';
      save();
    }),
    summary, button('复制互绑宣言', () => copy(`我的码：${state.myCode || '（未填写）'}，今天还有 ${remaining()} 次名额，求互绑。`)),
    button('复制待绑清单', () => copy(pending().map(item => item.code).join('\n'))),
    button('复制码池', () => copy(['# 三国杀OL 互绑码池 v1', ...(state.myCode ? [`我的码：${state.myCode}`] : []),
      ...pending().map(item => item.code)].join('\n'))), status, list);
  container.append(root);
  refresh();
  const refreshOnDayChange = () => {
    if (displayedDay !== dayKey()) refresh();
  };
  const win = doc.defaultView ?? ctx.window;
  listen(doc, 'visibilitychange', refreshOnDayChange);
  const timer = win.setInterval(refreshOnDayChange, 1000);
  return () => {
    if (disposed) return;
    disposed = true;
    for (const dispose of disposers) dispose();
    disposers.length = 0;
    win.clearInterval(timer);
    root.remove();
  };
}
