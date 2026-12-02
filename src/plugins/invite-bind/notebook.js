const STATE_KEY = 'state-v1';
const PREFIX = /(?:三国杀\s*OL\s*周年庆|三国杀\s*OL|周年庆|绑定码|邀请码|我的码)\s*[:：]?\s*/gi;
const CODE = /^[A-Z0-9]{8}$/;

export function codesIn(text) {
  const words = String(text ?? '').replace(PREFIX, ' ').toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  return [...new Set(words.filter(word => CODE.test(word)))];
}

export function dayKey(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function normalizeNotebook(raw) {
  const state = { myCode: '', codes: [] };
  if (!raw || typeof raw !== 'object') return state;
  if (typeof raw.myCode === 'string' && CODE.test(raw.myCode)) state.myCode = raw.myCode;
  const seen = new Set();
  for (const entry of Array.isArray(raw.codes) ? raw.codes : []) {
    if (!entry || typeof entry.code !== 'string' || !CODE.test(entry.code) || seen.has(entry.code)) continue;
    seen.add(entry.code);
    state.codes.push({
      code: entry.code,
      note: typeof entry.note === 'string' ? entry.note.slice(0, 40) : '',
      boundAt: /^\d{4}-\d{2}-\d{2}$/.test(entry.boundAt ?? '') ? entry.boundAt : '',
      addedAt: Number(entry.addedAt) || 0,
    });
  }
  return state;
}

export function renderNotebook(ctx, container) {
  const doc = ctx.document;
  const scope = new (doc.defaultView?.AbortController ?? AbortController)();
  const state = normalizeNotebook(ctx.storage.get(STATE_KEY, null));
  const element = (tag, text) => {
    const node = doc.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const listen = (node, type, handler) => node.addEventListener(type, handler, { signal: scope.signal });
  const button = (label, action) => {
    const node = element('button', label);
    node.type = 'button';
    listen(node, 'click', action);
    return node;
  };
  const label = (text, field) => {
    const node = element('label', text);
    field.style.cssText = 'display:block;box-sizing:border-box;width:100%';
    node.append(field);
    return node;
  };

  const root = element('section');
  root.style.cssText = 'display:grid;gap:8px;padding:8px 0;overflow-wrap:anywhere';
  const own = element('input');
  own.type = 'text';
  own.value = state.myCode;
  const paste = element('textarea');
  paste.rows = 3;
  const list = element('ul');
  const summary = element('p');
  const status = element('p');
  status.setAttribute('aria-live', 'polite');
  const pending = () => state.codes.filter(item => !item.boundAt && item.code !== state.myCode);
  const remaining = () => Math.max(0, 3 - state.codes.filter(item => item.boundAt === dayKey()).length);
  const save = () => { ctx.storage.set(STATE_KEY, state); refresh(); };

  function refresh() {
    summary.textContent = `笔记估算剩余 ${remaining()}/3 次，待绑 ${pending().length} 个。实际次数请查看游戏。`;
    list.replaceChildren(...state.codes.map(item => {
      const row = element('li');
      row.append(element('span', `${item.code} · ${item.boundAt || '待绑'} `),
        button(item.boundAt ? '撤销标记' : '标记已绑', () => {
          item.boundAt = item.boundAt ? '' : dayKey();
          save();
        }), button('删除', () => {
          state.codes.splice(state.codes.indexOf(item), 1);
          save();
        }));
      return row;
    }));
  }
  async function copy(value) {
    try {
      await ctx.window.navigator?.clipboard?.writeText?.(value);
      if (!scope.signal.aborted) status.textContent = ctx.window.navigator?.clipboard ? '已复制。' : '当前浏览器不支持复制。';
    } catch {
      if (!scope.signal.aborted) status.textContent = '复制失败，请检查浏览器权限。';
    }
  }
  root.append(element('strong', '本地笔记'), element('p', '这里保存手工记录。自动互绑会单独显示游戏返回的次数。'),
    label('我的绑定码', own),
    button('保存绑定码', () => {
      const codes = codesIn(own.value);
      if (own.value.trim() && codes.length !== 1) { status.textContent = '请输入一个 8 位字母数字绑定码。'; return; }
      state.myCode = codes[0] ?? '';
      status.textContent = '已保存。';
      save();
    }), label('粘贴绑定码或码池（可多行）', paste), button('导入', () => {
      const known = new Set([state.myCode, ...state.codes.map(item => item.code)]);
      const codes = codesIn(paste.value).filter(code => !known.has(code));
      for (const code of codes) state.codes.push({ code, note: '', addedAt: Date.now(), boundAt: '' });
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
  return () => { scope.abort(); root.remove(); };
}
