import { panelSession, views, downloadBlob } from './panel-session.js';
import { read } from './safe-read.js';

const common = [
  '.sgs-observe .fp-entry{display:grid;gap:3px;color:var(--sgs-muted);font-size:inherit}',
  '.sgs-info.sgs-observe .fp-input{display:block;box-sizing:border-box;min-width:0;width:100%;max-width:100%;padding:6px 8px;min-height:32px;font:inherit;line-height:1.4;background:var(--sgs-bg);color:var(--sgs-text);border:1px solid var(--sgs-border);border-radius:var(--sgs-radius)}',
  '.sgs-info.sgs-observe input.fp-input[type=range]{-webkit-appearance:none;appearance:none;margin:0;min-width:0;width:100%;max-width:100%;padding:0 4px;cursor:pointer;accent-color:var(--sgs-accent)}',
  '.sgs-info.sgs-observe input.fp-input[type=range]::-webkit-slider-runnable-track{height:5px;background:var(--sgs-border);border-radius:var(--sgs-radius)}',
  '.sgs-info.sgs-observe input.fp-input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;box-sizing:border-box;width:14px;height:14px;margin-top:-4.5px;border-radius:var(--sgs-radius);background:var(--sgs-accent);border:1px solid var(--sgs-bg)}',
  '.sgs-observe .fp-input::placeholder{color:var(--sgs-muted);opacity:1}',
  '.sgs-observe textarea.fp-input{resize:vertical;overflow-wrap:anywhere;white-space:pre-wrap}',
  '.sgs-observe .fp-input:focus{outline:2px solid var(--sgs-accent);outline-offset:1px}',
  '.sgs-info.sgs-observe .sgs-segments{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,3.55em),1fr));gap:3px;padding:3px}',
  '.sgs-observe .fp-cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;align-items:end}',
  '.sgs-info.sgs-observe button:not([data-help-tip]){height:auto;white-space:normal;overflow-wrap:anywhere;text-align:center;cursor:pointer}',
  '.sgs-info.sgs-observe button:disabled{cursor:default}',
  '.sgs-observe .fp-row{display:flex;align-items:center;justify-content:space-between;gap:6px}',
  '.sgs-observe .fp-row>button{flex-shrink:0}',
  '.sgs-observe .fp-item{padding:7px;border:1px solid var(--sgs-border);border-radius:var(--sgs-radius);background:var(--sgs-bg)}',
  '.sgs-observe .fp-data{font-weight:700;font-size:1.45em;line-height:1.3;letter-spacing:.02em;color:var(--sgs-accent)}',
  '.sgs-observe .fp-meter{height:7px;overflow:hidden;border-radius:var(--sgs-radius);background:var(--sgs-raised)}',
  '.sgs-observe .fp-meter>b{display:block;height:100%;border-radius:inherit;background:var(--sgs-accent)}',
  '.sgs-observe .fp-note{white-space:pre-wrap;overflow-wrap:anywhere}',
  '.sgs-observe .fp-list{max-height:26em;overflow-y:auto;overscroll-behavior:contain;padding:2px}',
].join('\n');

export function fieldPanel(ctx, manifest, build, css = '') {
  const mounted = views(ctx);
  ctx.ui.registerPanel({ id: 'main', category: manifest.categories[0],
    ...(manifest.gameView && { gameView: manifest.gameView }),
    render(container) {
      const p = panelSession(ctx, container, manifest.id, common + '\n' + css);
      const { el, own, listen } = p;
      let alive = true;
      own(() => { alive = false; });
      const note = text => el('div', 'ob-note', text);
      const wrap = (cls, ...nodes) => { const div = el('div', cls); div.append(...nodes); return div; };
      const stack = (...nodes) => wrap('ob-stack', ...nodes);
      const columns = (...nodes) => wrap('fp-cols', ...nodes);
      const label = (text, node) => { const l = el('label', 'fp-entry', text); l.append(node); return l; };
      const input = (title, max = 32, type = 'text') => {
        const n = type === 'multi' ? el('textarea') : el('input');
        if (type !== 'multi') n.type = type;
        n.className = 'fp-input'; n.maxLength = max; n.autocomplete = 'off';
        n.setAttribute('aria-label', title); n.placeholder = title;
        return n;
      };
      const number = (title, value, min = 0, max = 9999999) => {
        const n = input(title, 12, 'number');
        n.inputMode = 'numeric'; n.step = '1'; n.min = String(min); n.max = String(max); n.value = String(value);
        return n;
      };
      const meter = percent => {
        const bar = el('b');
        bar.style.width = Math.min(100, Math.max(0, percent || 0)) + '%';
        const track = wrap('fp-meter', bar); track.setAttribute('aria-hidden','true'); return track;
      };
      const action = (title, key, pressed) => {
        const n = el('button', '', title); n.type = 'button'; n.dataset.key = String(key);
        if (typeof pressed === 'boolean') n.setAttribute('aria-pressed', String(pressed));
        return n;
      };
      const delegate = (node, fn) => listen(node, 'click', e => {
        const button = e.target.closest?.('button[data-key]');
        if (button && node.contains(button) && !button.disabled) fn(button.dataset.key, button);
      });
      const warn = el('div', 'ob-warn');
      warn.hidden = true; p.root.append(warn);
      const status = (s, message) => {
        warn.hidden = !s.partial;
        warn.textContent = s.partial ? message || '记录不完整 · 仅供参考' : '';
      };
      const download = (filename, data) => {
        try { downloadBlob(ctx, new ctx.window.Blob([JSON.stringify(data)], { type:'application/json' }), filename, own); }
        catch { ctx.notify('当前环境无法下载，请使用文本复制。'); }
      };
      const copy = async (text, target) => {
        if (target) target.value = text;
        try {
          await ctx.window.navigator.clipboard.writeText(text);
          if (alive) ctx.notify('已复制到剪贴板');
        } catch {
          if (!alive) return;
          if (target) { target.focus(); target.select(); }
          ctx.notify('未获剪贴板权限，请手动复制文本。');
        }
      };
      const paint = build({ ...p, input, number, wrap, stack, columns, label, note, action,
        status, meter, delegate, copy, download, active: () => alive && !ctx.scope.signal.aborted });
      if (paint) own(mounted.mount(() => paint(ctx.getState())));
      return p.dispose;
    },
  });
  return mounted;
}

export function accountId(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value)) value = String(value);
  return typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) ? value : null;
}

// getLoginAccount is the core's connection-bound projection of ClientLoginRep.
// Never fall back to a display name, storage's previous owner or a seat number.
export function accountStore(ctx, name, empty, validate, temporary = false) {
  const current = () => accountId(read(() => ctx.game.getLoginAccount?.()?.id));
  let id = current(), bound = !!id, value, revision = 0, broken = false;
  const key = () => name + '.v1.' + id;
  function load() {
    revision++; value = empty(); broken = false;
    if (id) try {
      const saved = ctx.storage.get(key(), null);
      if (saved !== null) value = validate(saved);
    } catch { broken = true; }
  }
  load();
  return {
    get id() { return id; }, get value() { return value; }, get revision() { return revision; },
    get message() { return broken ? '存档校验失败 · 已暂停写入' : id ? '仅保存在本机当前账号' :
      temporary ? '未识别账号 · 仅本次临时可用' : '未识别账号 · 只读，等待登录'; },
    login(event) {
      if (event.payload?.isSend) return false;
      if (event.type !== 'ClientLoginRep') {
        if (!bound || !['toolbox:gap','toolbox:snapshot','MsgGamePlayCardNtf','MsgGameOver'].includes(event.type) || current()===id) return false;
        id=null; bound=false; load(); return true;
      }
      const reported = accountId(event.payload?.userID), live=current();
      const next = live && live!==reported ? null : reported;
      bound=!!(live && next);
      if (id === next && id) return false;
      id = next; load(); return true;
    },
    save(next, expected = revision) {
      if (broken || expected !== revision || (!id && !temporary)) { ctx.notify(this.message); return false; }
      const live = current();
      if ((bound || live) && live !== id) { ctx.notify('账号已变化，已取消写入。'); return false; }
      try {
        const valid = validate(next);
        if (id) ctx.storage.set(key(), valid);
        value = valid;
        return true;
      } catch { ctx.notify('内容无效或本机空间不足，未改动原记录。'); return false; }
    },
  };
}
export function bounded(value, min, max) {
  if (typeof value === 'string' && /^-?\d{1,12}$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
}
export function plain(value, length, blank = false) {
  if (typeof value !== 'string' || value.length > length || (!blank && !value.trim()) ||
      /[<>\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]|(?:javascript|vbscript|data)\s*:/i.test(value) ||
      /[\ud800-\udfff]/u.test(value)) throw new Error('需要单行纯文本，长度上限 ' + length + '。');
  return value.trim();
}
export function exact(obj, keys) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj) ||
      Object.keys(obj).length !== keys.length || !keys.every(k => Object.prototype.hasOwnProperty.call(obj, k))) {
    throw new Error('字段不符合格式。');
  }
}
export function check(ok, reason = '格式或条数超出限制。') { if (!ok) throw new Error(reason); }
