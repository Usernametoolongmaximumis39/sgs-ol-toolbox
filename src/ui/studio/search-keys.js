// Only these groups use immediate selection. They change a local view or a
// draft. Commands, detached windows and saved settings require activation.
const local = '.sq-tabs,.sq-dimensions,.sq-frequent,.sq-levels';
const commands = '.sq-actions,.sq-more,.sq-tools,.sq-bar-action,.sq-picks,.sq-targets,.sq-saved,.sq-multi-grid,.sq-cards,.sq-money,.st-links-grid';
const stops = 'button:not(:disabled),summary,[data-sq-metric],[data-sq-readout]';
// A closed <details> can still report boxes for its descendants. They
// cannot take focus, so otherwise ArrowDown gets stuck at its summary.
export function available(node) {
  if (!node.matches(stops)) return false;
  const parent = node.matches('summary') ? node.parentElement.parentElement : node.parentElement;
  return !parent.closest('details:not([open])') && node.getClientRects().length > 0;
}

export function selectionStop(group) {
  const selected = group.querySelector('[aria-pressed=true]') || group.firstElementChild;
  for (const option of group.children) option.tabIndex = option === selected ? 0 : -1;
}

function move(event, next) {
  event.preventDefault();
  event.stopPropagation();
  if (next === event.target) return;
  next.focus({ preventScroll: true });
}

function horizontal(event, result) {
  const { target, key } = event;
  if (!result.contains(target) || !target.matches('button,[data-sq-metric]')) return;
  const group = target.parentElement;
  const select = group.matches(local);
  if (!select && !group.matches(commands)) return;
  const options = [...group.children].filter(available), at = options.indexOf(target);
  if (at < 0 || options.length < 2) return;
  const index = key === 'Home' ? 0 : key === 'End' ? options.length - 1
    : (at + (key === 'ArrowLeft' ? -1 : 1) + options.length) % options.length;
  const next = options[index];
  move(event, next);
  if (select && next !== target && next.isConnected && next.matches('.sq-choice,.sq-tab,.sq-level')) next.click();
}

// If focusing the normal command would hide the requested answer, put
// the answer itself in view first. This also covers short embedded panels
// on a large monitor. Do not infer the available space from screen height.
export function readingTarget(result, item, command, force = false) {
  if (!item) return;
  const selected = item.net ? '.sq-net'
    : item.kind === 'ledger' && item.metrics.length === 1 ? '.sq-' + item.metrics[0] : null;
  const visible = node => node && node.getClientRects().length > 0;
  const preferred = selected && result.querySelector(selected);
  const value = visible(preferred) ? preferred : [...result.querySelectorAll(
    '.sq-multi-key,.sq-count-cell,.sq-money>div,.sq-slash,.sq-live>p'
  )].find(visible);
  if (!value) return;
  const root = result.parentElement, area = root.parentElement.getBoundingClientRect();
  const header = root.querySelector('.sq-header');
  const top = root.hasAttribute('data-flow') ? area.top : Math.max(area.top, header.getBoundingClientRect().bottom);
  const bottom = Math.min(area.bottom, root.ownerDocument.defaultView.innerHeight) - 3;
  const bounds = value.getBoundingClientRect();
  const hiddenCommand = command && command.getBoundingClientRect().bottom > bottom;
  const waiting = root.hasAttribute('data-shallow') && value.matches('.sq-live>p:not(.sq-net)');
  if (!force && !waiting && !hiddenCommand && bounds.top >= top + 3 && bounds.bottom <= bottom) return;
  if (!value.matches(stops)) {
    // A waiting state, a net change, or a missing item is readable but
    // cannot be dragged. Give it a temporary keyboard stop, no action.
    value.dataset.sqReadout = '';
    value.tabIndex = -1;
    value.addEventListener('blur', () => {
      delete value.dataset.sqReadout;
      if (!value.hasAttribute('data-sq-metric')) value.removeAttribute('tabindex');
    }, { once: true });
  }
  return value;
}

export function navigateResults(event, input, result, reading) {
  const { target, key } = event;
  if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) {
    // Inside the field these keys must move the insertion point as usual.
    if (target !== input) horizontal(event, result);
    return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(key)) return;
  if (key === 'Enter' && event.repeat) { event.preventDefault(); return; }
  if (key === 'Enter' && target !== input) return;

  // Stop once per segmented group. Left/right then traverses its choices.
  const buttons = [...result.querySelectorAll(stops)]
    .filter(node => available(node) && (!node.parentElement.matches(local) || node.tabIndex === 0));
  if (target === input && !buttons.length) { event.preventDefault(); return; }
  const targets = [input, ...buttons], at = targets.indexOf(target);
  if (at < 0) return;
  const delta = key === 'ArrowUp' ? -1 : 1;
  let next = targets[(at + delta + targets.length) % targets.length];
  if (target === input && key === 'Enter') {
    // Enter from the field only moves focus. It never activates a result.
    const requestedPart = /单独|拖出|分离|独立|浮窗/.test(input.value) && buttons.some(node => node.dataset.sqDrag);
    next = buttons.find(node => node.dataset.sqMonitor) || buttons.find(node => node.matches(requestedPart ? '[data-sq-drag]'
      : '.sq-choice[aria-pressed=true],.st-panel-link,.sq-action,.sq-entry,.sq-bar-button,.sq-pick')) || next;
    next = readingTarget(result, reading, next) || next;
  } else if (target.matches('.sq-pick,.sq-multi-key,.st-panel-link,[data-sq-metric]:not(.sq-slash)')) {
    const group = target.parentElement;
    const cells = [...group.children].filter(available);
    // Responsive grids can switch column counts while the panel is open.
    const template = group.ownerDocument.defaultView.getComputedStyle(group).gridTemplateColumns;
    const columns = template && template !== 'none' ? template.trim().split(/\s+/).length
      : Number(group.style.getPropertyValue('--sq-cols')) || 1;
    const index = cells.indexOf(target);
    const row = Math.floor(index / columns) + delta;
    if (row < 0) next = targets[targets.indexOf(cells[0]) - 1];
    else if (row * columns >= cells.length) next = targets[targets.indexOf(cells.at(-1)) + 1] || input;
    else next = cells[Math.min(cells.length - 1, index + delta * columns)];
  }
  move(event, next);
}
