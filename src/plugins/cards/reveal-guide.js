import { ResourceScope } from '../../core/resources.js';
import { CARD_SUITS } from '../../shared/card-miniatures.js';
import { revealColumns, revealOpacity, REVEAL_COLUMN_LEVELS, REVEAL_OPACITY_LEVELS } from '../../shared/card-reveals.js';
import { createBattleReveals } from './battle-reveals.js';
import { GUIDE_TABLE, GUIDE_IMAGE, GUIDE_DETAIL } from './guide-table.js';
import { GUIDE_STYLE } from './reveal-guide-style.js';

const SAMPLES = [
  [3, '7', '杀'], [2, '2', '闪'], [4, '3', '过河拆桥'], [1, '6', '桃'], [1, '7', '无中生有'], [2, 'A', '决斗'],
  [3, '10', '雷杀'], [4, 'Q', '无懈可击'], [1, '4', '火杀'], [2, '9', '酒'], [4, 'K', '铁索连环'], [3, 'J', '顺手牵羊'],
];

function preferences(settings) {
  return { revealColumns: revealColumns(settings), revealOpacity: revealOpacity(settings), fourColors: settings.get('fourColors', false) };
}

function mountTable(document, stage, drawCard) {
  const { width, height, seats, crop } = GUIDE_TABLE;
  const image = document.createElement('img');
  image.alt = '八人桌示例';
  image.draggable = false;
  stage.append(image);
  stage.style.width = width + 'px';
  stage.style.height = height + 'px';

  // Project the model's portrait rectangles in its own coordinate space. The
  // actual seat renderer still owns card scale, per-row limits and scrolling.
  const portraits = seats.map(([seatId, x, y, w, h]) => ({
    seatId, seatAvatar: { width: w, height: h, localToGlobal: p => ({ x: x + p.x, y: y + p.y }) },
  }));
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width, height }) };
  const modelWindow = { innerWidth: width, innerHeight: height, Laya: { stage: { width, height }, Render: { canvas } } };
  const compact = document.defaultView.matchMedia?.('(min-width:701px) and (max-height:560px)');
  let shown, detail, scrollable;
  const settings = { get: (key, fallback) => shown[key] ?? fallback };
  const reveals = createBattleReveals({ window: modelWindow, document, settings }, stage);
  return {
    dispose: reveals.dispose,
    resize(near) {
      const viewport = stage.parentElement;
      if (!viewport) return;
      if (detail !== near) {
        detail = near;
        image.src = near ? GUIDE_DETAIL : GUIDE_IMAGE;
        const box = near ? crop : { x: 0, y: 0, width, height };
        Object.assign(image.style, { left: box.x + 'px', top: box.y + 'px', width: box.width + 'px', height: box.height + 'px' });
      }
      // The upper row spans three 227px slots. On narrow screens focus on
      // two of them, retaining the same portrait anchors and card scale.
      const narrow = near && viewport.clientWidth < 540 && !compact?.matches;
      const frameWidth = near ? narrow ? 454 : crop.width : width;
      const scale = viewport.clientWidth / frameWidth;
      viewport.classList.toggle('rg-pair', narrow);
      viewport.classList.toggle('rg-near', near);
      stage.style.transform = `scale(${scale}) translate(${near ? -crop.x : 0}px,${near ? -crop.y : 0}px)`;
      for (const box of stage.querySelectorAll('.sgs-card-seat-reveal')) {
        const seat = Number(box.dataset.seatId);
        box.hidden = near && (seat < (narrow ? 4 : 3) || seat > 5);
        box.tabIndex = !box.hidden && (scrollable || box.scrollHeight > box.clientHeight) ? 0 : -1;
      }
    },
    render(values, count, possible) {
      shown = values;
      const { fourColors } = values;
      scrollable = count > 2 * values.revealColumns;
      reveals.update(portraits, null, (_, seat) => ({
        count, label: `${seat + 1} 号位示例，确定 ${count - possible} 张，可能 ${possible} 张`,
        signature: `${count}/${possible}/${fourColors}`,
        render: () => Array.from({ length: count }, (_, i) => {
          const [suit, pip, name] = SAMPLES[(i + seat * 3) % SAMPLES.length];
          const rank = CARD_SUITS[suit] + pip, uncertain = i >= count - possible;
          return drawCard({ id: i + 1, name, rank, suit, description: `示例 · ${rank} ${name}${uncertain ? '（可能）' : ''}` },
            uncertain, true, true, fourColors);
        }),
      }));
    },
  };
}

// Largest cards that still fit in the two fully visible rows, or the
// highest density if even the smallest cards need scrolling.
function suggestedColumns(count) {
  return REVEAL_COLUMN_LEVELS.find(columns => columns * 2 >= count) ?? REVEAL_COLUMN_LEVELS[REVEAL_COLUMN_LEVELS.length - 1];
}

export function openRevealGuide(ctx, shadow, trigger, el, drawCard, onApply, onClose) {
  const { window, document, ui, settings } = ctx;
  const scope = new ResourceScope();
  const saved = preferences(settings);
  const draft = { ...saved };
  let near = true, comparing = false;
  const dialog = el('dialog', 'sgs-card-guide');
  dialog.setAttribute('aria-labelledby', 'sgs-card-guide-title');
  dialog.style.setProperty('--sgs-font-offset', window.getComputedStyle(trigger).getPropertyValue('--sgs-font-offset'));
  const style = el('style', '', GUIDE_STYLE);
  const button = (text, click, action) => {
    const node = el('button', '', text);
    node.type = 'button';
    if (action) node.dataset.guideAction = action;
    scope.listen(node, 'click', click);
    return node;
  };
  function segments(key, label, choices, choose) {
    const group = el('div', 'sgs-segments');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    group.dataset.guideField = key;
    for (const [value, text] of choices) {
      const option = button(text, () => { choose(value); render(); });
      option.dataset.value = String(value);
      group.append(option);
    }
    return group;
  }
  function select(group, value) {
    for (const option of group.children) option.setAttribute('aria-pressed', String(option.dataset.value === String(value)));
  }
  function change(key, value) {
    comparing = false;
    draft[key] = value;
  }

  const header = el('header');
  const title = el('h2', '', '明牌设置向导');
  title.id = 'sgs-card-guide-title';
  const close = button('', () => release(), 'close');
  close.title = '关闭向导';
  close.setAttribute('aria-label', close.title);
  close.append(ui.icon('close'));
  header.append(ui.icon('cards'), title, close);
  const body = el('div', 'rg-body');
  const preview = el('section', 'rg-preview');
  const toolbar = el('div', 'rg-toolbar');
  const views = segments('view', '牌桌视角', [[true, '近看'], [false, '全桌']], value => { near = value; });
  const compare = button('', () => { comparing = !comparing; render(); }, 'compare');
  toolbar.append(views, compare);
  const viewport = el('div', 'sgs-card-guide-table');
  const stage = el('div', 'sgs-cards rg-stage');
  viewport.append(stage);
  const table = mountTable(document, stage, drawCard);
  const sample = el('div', 'rg-samples');
  function sampleRange(key, title, min, max, value) {
    const label = el('label', 'rg-sample');
    const input = el('input'), amount = el('b');
    Object.assign(input, { type: 'range', min, max, value });
    input.dataset.guideField = key;
    input.setAttribute('aria-label', title);
    label.append(el('span', '', title), input, amount);
    sample.append(label);
    scope.listen(input, 'input', render);
    return { input, read() {
      const n = Number(input.value);
      amount.textContent = n + ' 张';
      input.style.setProperty('--progress', (n - min) / (Number(input.max) - min) * 100 + '%');
      input.setAttribute('aria-valuetext', amount.textContent);
      return n;
    } };
  }
  const count = sampleRange('count', '每人示例牌数', 1, 24, 10);
  const possible = sampleRange('possible', '其中可能', 0, 10, 2);
  const summary = el('div', 'rg-summary');
  summary.setAttribute('role', 'status');
  preview.append(toolbar, viewport, sample, summary);

  const controls = el('section', 'rg-controls');
  function step(number, label) {
    const section = el('div', 'rg-step');
    const caption = el('div', 'rg-caption');
    caption.append(el('b', '', number), el('strong', '', label));
    section.append(caption);
    controls.append(section);
    return section;
  }
  const size = step('01', '每行张数');
  const columns = segments('revealColumns', '每行张数', REVEAL_COLUMN_LEVELS.map(n => [n, n]), n => change('revealColumns', n));
  const suggest = button('', () => { change('revealColumns', suggestedColumns(Number(count.input.value))); render(); }, 'suggest');
  size.append(columns, el('p', '', '每行张数越少，牌名和点数越大。'), suggest);
  const transparency = step('02', '不透明度');
  const opacity = segments('revealOpacity', '不透明度', REVEAL_OPACITY_LEVELS.map(n => [n, n + '%']), n => change('revealOpacity', n));
  transparency.append(opacity, el('p', '', '看不清牌就调高，挡住桌面就调低。'));
  const color = step('03', '四色花色');
  const colors = el('input');
  colors.type = 'checkbox';
  colors.dataset.guideField = 'fourColors';
  colors.setAttribute('aria-label', '四色花色');
  ui.styleSwitch(colors);
  scope.listen(colors, 'change', () => { change('fourColors', colors.checked); render(); });
  color.firstChild.append(colors);
  const colorNote = el('p', '', '方块变蓝，梅花变绿。');
  colorNote.append(el('br'), '牌堆和弃牌也会跟着变色。');
  color.append(colorNote);
  body.append(preview, controls);

  const footer = el('footer');
  const reset = button('恢复默认', () => {
    comparing = false;
    Object.assign(draft, preferences({ get: (_, fallback) => fallback }));
    render();
  }, 'reset');
  reset.prepend(ui.icon('reset'));
  const error = el('div', 'rg-error');
  error.setAttribute('role', 'alert');
  const apply = button('应用设置', () => {
    try {
      for (const [key, value] of Object.entries(draft)) {
        if (value !== saved[key]) settings.set(key, value);
      }
    } catch (cause) {
      Object.assign(saved, preferences(settings));
      error.textContent = '部分设置未能保存，请检查本机存储后重试。' + (cause?.message || cause);
      onApply();
      return;
    }
    onApply();
    release();
  }, 'apply');
  footer.append(reset, button('取消', () => release(), 'cancel'), apply);
  dialog.append(style, header, body);
  if (!settings.get('reveals', true)) dialog.append(el('div', 'rg-notice', '“他人明牌”已关闭。保存后仍会保持关闭。'));
  dialog.append(error, footer);

  const resize = () => table.resize(near);
  function render() {
    const values = comparing ? saved : draft;
    const n = count.read();
    possible.input.max = String(n);
    if (Number(possible.input.value) > n) possible.input.value = String(n);
    const uncertain = possible.read();
    const target = suggestedColumns(n);
    const rows = Math.ceil(n / values.revealColumns);
    select(views, near);
    select(columns, values.revealColumns);
    select(opacity, values.revealOpacity);
    colors.checked = values.fourColors;
    compare.textContent = comparing ? '返回试调效果' : '查看原设置';
    compare.setAttribute('aria-pressed', String(comparing));
    apply.disabled = comparing;
    const benefit = n > target * 2 ? '减少滚动' : target === 4 ? '单张最大' : '两行看完';
    suggest.textContent = `${target === values.revealColumns ? '已选' : '试试'}每行 ${target} 张，${benefit}`;
    suggest.disabled = target === values.revealColumns;
    const mode = comparing ? '原设置' : '试调效果';
    summary.textContent = `${mode} · ${n} 张排成 ${rows} 行${rows > 2 ? '，可滚动查看' : ''}${uncertain ? '。灰色牌表示可能持有' : ''}`;
    table.render(values, n, uncertain);
    resize();
  }
  const release = ctx.scope.add(() => {
    scope.dispose();
    table.dispose();
    dialog.close?.();
    dialog.remove();
    onClose();
    if (trigger.isConnected) trigger.focus({ preventScroll: true });
  });
  scope.listen(dialog, 'cancel', event => { event.preventDefault(); release(); });
  scope.listen(dialog, 'close', release);
  scope.listen(dialog, 'keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); release(); }
  });
  if (window.ResizeObserver) {
    const observer = new window.ResizeObserver(resize);
    observer.observe(viewport);
    scope.add(() => observer.disconnect());
  } else scope.listen(window, 'resize', resize);
  shadow.append(dialog);
  if (dialog.showModal) dialog.showModal();
  else dialog.setAttribute('open', '');
  render();
  count.input.focus({ preventScroll: true });
  return release;
}
