import { ResourceScope } from '../core/resources.js';

// Newer scopes may expose cancelTimer. The v1 scope returns the native handle
// only. A short-lived child then lets us remove its cleanup on cancellation.
export function schedule(ctx, callback, ms) {
  let cancel, handle;
  const fire = () => {
    cancel();
    if (!ctx.scope.signal.aborted) callback();
  };
  if (typeof ctx.scope.cancelTimer === 'function') {
    handle = ctx.scope.timeout(fire, ms);
    cancel = ctx.scope.add(() => ctx.scope.cancelTimer(handle));
  } else {
    const child = new ResourceScope();
    cancel = ctx.scope.add(() => child.dispose());
    child.timeout(fire, ms);
  }
  return cancel;
}

// One journal subscription per activation. Unmounted panels leave no listener
// behind in the manager, and expensive views can coalesce a packet burst.
export function views(ctx) {
  const mounted = new Set();
  let pending;
  const refresh = () => {
    pending?.();
    pending = null;
    if (!ctx.scope.signal.aborted) for (const paint of mounted) paint();
  };
  return {
    mount(paint) {
      mounted.add(paint);
      paint();
      return ctx.scope.add(() => {
        mounted.delete(paint);
        if (!mounted.size) { pending?.(); pending = null; }
      });
    },
    refresh,
    defer() {
      if (mounted.size && !pending) pending = schedule(ctx, refresh, 32);
    },
  };
}

const base = `
.sgs-info.sgs-observe{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;line-height:1.6;font-size:calc(12px + var(--sgs-font-offset,0px));font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.sgs-observe *{min-width:0}
.sgs-observe .ob-section{display:grid;grid-template-columns:minmax(0,1fr);align-content:start;gap:7px;padding:9px;border-radius:var(--sgs-radius);border:1px solid var(--sgs-border);background-color:var(--sgs-surface);background-image:var(--sgs-card,none)}
.sgs-observe .ob-head,.sgs-observe .ob-toggle{display:flex;align-items:center;gap:6px;min-height:26px}
.sgs-observe .ob-head{font-weight:600;line-height:1.35}
.sgs-observe .ob-head>svg{flex:none;color:var(--sgs-accent)}
.sgs-observe .ob-head .sgs-help-tip{margin-left:auto!important}
.sgs-observe .ob-toggle{justify-content:space-between;cursor:pointer}
.sgs-observe .ob-note{color:var(--sgs-muted);font-size:calc(11px + var(--sgs-font-offset,0px))}
.sgs-observe .ob-warn,.sgs-observe .ob-status{padding:6px 8px;border-left:3px solid var(--sgs-danger);background:var(--sgs-raised);border-radius:var(--sgs-radius);color:var(--sgs-text)}
.sgs-observe .ob-status{border-color:var(--sgs-accent)}
.sgs-observe .ob-value{font-weight:600;color:var(--sgs-accent)}
.sgs-observe .ob-stack{display:grid;grid-template-columns:minmax(0,1fr);gap:6px}
.sgs-observe .ob-grid{display:grid;gap:6px;grid-template-columns:repeat(auto-fit,minmax(min(100%,90px),1fr))}
.sgs-info.sgs-observe button:not([data-help-tip]){gap:4px;min-width:0;min-height:32px;line-height:1.35;padding:5px 6px;border:1px solid var(--sgs-border);border-radius:var(--sgs-radius);font-size:inherit}
.sgs-info.sgs-observe button:not([data-help-tip]):hover:not(:disabled){border-color:var(--sgs-accent)}
.sgs-info.sgs-observe button.primary,.sgs-info.sgs-observe button[aria-pressed=true]{border-color:var(--sgs-accent);color:var(--sgs-accent);background:var(--sgs-raised);font-weight:600}
.sgs-info.sgs-observe button.danger{border-color:var(--sgs-danger);color:var(--sgs-danger)}
.sgs-info.sgs-observe button:focus,.sgs-observe input:focus{outline:2px solid var(--sgs-accent);outline-offset:1px}
.sgs-info.sgs-observe .sgs-segments{margin:0;background:var(--sgs-bg);border-radius:var(--sgs-radius)}
.sgs-info.sgs-observe .sgs-segments>button{padding:4px 2px;min-height:30px}
.sgs-info.sgs-observe .sgs-segments>button[aria-pressed=false]{background:var(--sgs-bg);color:var(--sgs-muted);border-color:var(--sgs-bg)}
@media(prefers-reduced-motion:reduce){.sgs-info.sgs-observe *,.sgs-info.sgs-observe *::before{transition:none!important;animation:none!important}}
`;

// The core owns the outer title and collapse bar. This helper owns only the
// panel subtree, including UI subscriptions and any open explanation popover.
export function panelSession(ctx, container, id, css = '') {
  const panel = ctx.ui.panel(container);
  const { el, root } = panel;
  root.classList.add('sgs-observe', 'sgs-' + id);
  root.append(el('style', '', base + css));
  const life = new ResourceScope();
  const own = off => life.add(off);
  own(() => panel.dispose());
  const section = (title, icon, tip) => {
    const box = el('section', 'ob-section');
    const header = el('div', 'ob-head');
    if (icon) header.append(ctx.ui.icon(icon));
    header.append(el('span', '', title));
    if (tip) {
      const help = ctx.ui.helpTip(tip, title + '说明');
      header.append(help);
      own(() => help.dispatchEvent(new ctx.window.Event('focusout')));
    }
    box.append(header);
    root.append(box);
    return box;
  };
  const toggle = (label, checked, change) => {
    const line = el('label', 'ob-toggle');
    const input = el('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.setAttribute('aria-label', label);
    line.append(el('span', '', label), ctx.ui.styleSwitch(input));
    panel.listen(input, 'change', () => change(input.checked));
    return line;
  };
  const dispose = ctx.scope.add(() => life.dispose());
  return { ...panel, section, toggle, own, dispose };
}

export function saveOption(ctx, options, key, value) {
  try {
    ctx.settings.set(key, value);
    options[key] = value;
    return true;
  } catch (error) {
    ctx.notify('设置未保存，' + String(error?.message || error));
    return false;
  }
}

export function downloadBlob(ctx, blob, filename, own) {
  const link = ctx.document.createElement('a');
  link.download = filename;
  const url = ctx.window.URL.createObjectURL(blob);
  let cancel;
  const release = own(() => {
    cancel?.();
    ctx.window.URL.revokeObjectURL(url);
  });
  try {
    link.href = url;
    cancel = schedule(ctx, release, 1500);
    link.click();
  } catch (error) { release(); throw error; }
}
