import { framingLimits } from '../../shared/background-framing.js';

export const framingStyles = `
.bg-framing{font-size:calc(12px + var(--sgs-font-offset,0px));min-width:0}
.bg-framing [hidden]{display:none!important}
.bg-framing .bg-current,.bg-framing .bg-foot{display:flex;align-items:center;justify-content:space-between;gap:6px}
.bg-framing .bg-name{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bg-framing button[type=button]{display:inline-flex;flex:none;align-items:center;justify-content:center;gap:3px;min-height:28px;
  border:0;border-radius:5px;background:transparent;color:var(--sgs-muted);font:inherit;padding:2px 4px;white-space:nowrap}
.bg-framing button.bg-tune,.bg-framing button[type=button]:enabled:hover{color:var(--sgs-accent);background:var(--sgs-raised)}
.bg-framing svg{width:13px;height:13px;flex:none}
.bg-framing [aria-expanded=true] svg{transform:rotate(180deg)}
.bg-framing .bg-controls{padding:4px 0 2px}
.bg-framing .bg-axis{display:grid;grid-template-columns:auto minmax(0,1fr) auto 3.6em;align-items:center;gap:3px}
.bg-framing .bg-value{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.bg-framing .bg-foot{color:var(--sgs-muted);font-size:.95em;margin-top:3px}
.bg-framing .bg-axis input{appearance:none;-webkit-appearance:none;display:block;width:100%;min-width:0;height:30px;margin:0;padding:0;border:none;
  background:linear-gradient(to right,var(--sgs-border) var(--start),var(--sgs-accent) var(--start),var(--sgs-accent) var(--end),var(--sgs-border) var(--end)) center/100% 4px no-repeat;
  cursor:pointer;touch-action:pan-y}
.bg-framing .bg-axis input:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:1px;border-radius:5px}
.bg-framing .bg-axis input:disabled{opacity:.45;cursor:default}
.bg-framing .bg-axis input::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border:2px solid var(--sgs-surface);border-radius:50%;background:var(--sgs-accent);box-shadow:0 0 0 1px var(--sgs-border),0 1px 3px #0004}
.bg-framing .bg-axis input::-moz-range-thumb{width:10px;height:10px;border:2px solid var(--sgs-surface);border-radius:50%;background:var(--sgs-accent);box-shadow:0 0 0 1px var(--sgs-border),0 1px 3px #0004}
.bg-framing .bg-save-error{color:var(--sgs-danger);overflow-wrap:anywhere}
`;

export function createFraming(ctx, scope, { hideInactive = false } = {}) {
  const { backgrounds, document } = ctx;
  function make(tag, cls, text = '') {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
  }
  function button(label, click, cls = '') {
    const node = make('button', cls, label);
    node.type = 'button';
    scope.listen(node, 'click', click);
    return node;
  }
  const root = make('div', 'bg-framing'), header = make('div', 'bg-current');
  const name = make('div', 'bg-name'), controls = make('div', 'bg-controls');
  const toggle = button('微调', () => expand(controls.hidden), 'bg-tune');
  toggle.setAttribute('aria-label', '微调背景');
  toggle.append(ctx.ui.icon('chevron'));
  function expand(open) {
    controls.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }
  expand(false);
  header.append(name, toggle);
  root.append(header, controls);
  const error = make('div', 'bg-save-error');
  error.setAttribute('role', 'alert');
  let selected, busy = false;
  function save(patch) {
    if (!selected || busy || selected !== backgrounds.currentHistoryId) return;
    if (error.textContent) error.textContent = '';
    try { backgrounds.setFraming(selected, patch && { ...backgrounds.framing, ...patch }); }
    catch (failure) {
      error.textContent = '微调保存失败：' + (failure?.message || failure);
      update(busy);
    }
  }
  function axis(key, label, less, more) {
    const [min, max, initial] = framingLimits[key];
    const row = make('div', 'bg-axis'), input = make('input', ''), value = make('span', 'bg-value');
    input.type = 'range';
    input.min = min;
    input.max = max;
    input.setAttribute('aria-label', label);
    const move = delta => save({ [key]: input.valueAsNumber + delta });
    const back = button(less, () => move(-1)), forward = button(more, () => move(1));
    scope.listen(input, 'input', () => save({ [key]: input.valueAsNumber }));
    // Browser sliders increment on ArrowUp. On the vertical axis, move the picture up.
    if (key === 'y') scope.listen(input, 'keydown', event => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      move(event.key === 'ArrowUp' ? -1 : 1);
    });
    row.append(back, input, forward, value);
    controls.append(row);
    const percent = n => (n - min) * 100 / (max - min) + '%';
    let displayed;
    return frame => {
      const n = frame[key];
      // A rejected write can leave the slider ahead of the saved value.
      if (input.valueAsNumber !== n) input.value = n;
      if (displayed === n && input.disabled === busy) return;
      displayed = n;
      input.disabled = busy;
      back.disabled = busy || n <= min;
      forward.disabled = busy || n >= max;
      input.style.setProperty('--start', percent(Math.min(initial, n)));
      input.style.setProperty('--end', percent(Math.max(initial, n)));
      value.textContent = key === 'zoom' ? n + '%' : n === 0 ? '居中' : (n < 0 ? less[0] : more[0]) + Math.abs(n) + '%';
      input.setAttribute('aria-valuetext', value.textContent);
    };
  }
  const rows = [axis('y', '上下位置', '上移', '下移'), axis('x', '左右位置', '左移', '右移'), axis('zoom', '背景缩放', '缩小', '放大')];
  const foot = make('div', 'bg-foot');
  const reset = button('重置微调', () => save(null));
  reset.prepend(ctx.ui.icon('reset'));
  foot.append(make('span', '', '仅对这张背景生效'), reset);
  controls.append(foot, error);
  function update(disabled) {
    busy = disabled;
    const frame = backgrounds.framing;
    const id = frame && backgrounds.currentHistoryId;
    if (id !== selected) {
      expand(false);
      error.textContent = '';
      selected = id;
    }
    const label = backgrounds.current?.name || '尚未选择背景';
    if (name.textContent !== label) name.title = name.textContent = label;
    if (root.hidden !== (hideInactive && !id)) root.hidden = hideInactive && !id;
    if (toggle.hidden !== !id) toggle.hidden = !id;
    if (toggle.disabled !== busy) toggle.disabled = busy;
    if (!id) return;
    const atDefault = !frame.x && !frame.y && frame.zoom === 100;
    if (reset.disabled !== (busy || atDefault)) reset.disabled = busy || atDefault;
    for (const sync of rows) sync(frame);
  }
  return { root, update };
}
