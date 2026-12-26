import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { createGuide } from '../src/plugins/play-assist/peixiu/guide.js';

const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
function fixture(t) {
  const { window } = new JSDOM();
  const { document } = window;
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  function make(tag, className = '', content = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = content;
    return node;
  }
  const routes = make('section'), head = make('button'), overview = make('button');
  routes.append(head);
  const controller = createGuide({ document, scope }, routes, make);
  const { panel } = controller;
  document.body.append(routes, overview, panel);
  const detail = {
    head, number: 1, status: '可走', trace: [{ cities: [8] }, { cities: [4] }],
    guide: { name: '梁州', candidates: [], cities: [{ cell: 4, name: '汉中' }, { cell: 8, name: '巴西' }] },
  };
  function layout({ strip, ...bounds }) {
    (routes.hidden ? overview : routes).getBoundingClientRect = () => strip;
    controller.layout(bounds);
  }
  function check({ strip, viewport, table, board, city, suits, obstacles }) {
    assert.equal(panel.hidden, false);
    const { left, top, width, maxHeight } = panel.style;
    const x = parseFloat(left), y = parseFloat(top), w = parseFloat(width), h = parseFloat(maxHeight);
    const box = rect(x, y, x + w, y + h);
    assert.ok(w >= 196 && h >= 70);
    assert.ok(x >= Math.max(viewport.left, table.left) && x + w <= Math.min(viewport.right, table.right));
    assert.ok(y >= viewport.top && y + h <= viewport.bottom);
    for (const b of [strip, board, city, suits, ...obstacles].filter(Boolean)) {
      if (!b.portrait) assert.ok(!intersects(box, b), JSON.stringify({ box, b }));
    }
    return box;
  }
  return { ...controller, detail, layout, check, routes, overview, document };
}

function compact() {
  return {
    viewport: rect(0, 0, 640, 360), table: rect(8, 0, 586, 360),
    strip: rect(126.5, 98.4, 446.5, 130.4), board: rect(119.6, 138.6, 453.9, 226.2),
    city: rect(98, 108, 115, 128), suits: rect(9, 275, 152, 307),
    obstacles: [
      { ...rect(145, 4, 430, 91), portrait: true }, { ...rect(8, 58, 87, 241), portrait: true },
      { ...rect(500, 58, 579, 241), portrait: true }, rect(205, 255, 390, 277),
      rect(289, 280, 380, 299), rect(72, 299, 475, 357),
    ],
  };
}

test('small eight-player tables can use portrait space while the board and controls stay clear', t => {
  const ui = fixture(t), bounds = compact();
  ui.layout(bounds);
  ui.show(ui.detail);
  const initial = ui.check(bounds);
  assert.ok(initial.bottom < bounds.strip.top);
  assert.equal(ui.panel.hasAttribute('data-short'), true);
  ui.panel.querySelector('.views button:last-child').click();
  assert.deepEqual(ui.check(bounds), initial);
  // An enlarged route strip reduces the available height.
  bounds.strip = rect(105, 83, 493, 130);
  ui.layout(bounds);
  assert.ok(ui.check(bounds).bottom < 83);
  // A real control in that position must never be treated as a portrait.
  bounds.obstacles.push(rect(0, 0, 640, 83));
  ui.layout(bounds);
  assert.equal(ui.panel.hidden, true);
  assert.equal(ui.detail.head.getAttribute('aria-expanded'), 'false');
});

test('rotate or resize an open preview into a letterbox, side pocket or narrow space', t => {
  const ui = fixture(t), bounds = compact();
  ui.layout(bounds);
  ui.show(ui.detail);
  for (const width of [390, 540]) {
    const portrait = {
      viewport: rect(1.5, 10.2, width, 815.7), table: rect(0, 250, width, 560),
      board: rect(40, 300, width - 50, 480), strip: rect(24, 141, width - 18, 242),
      city: rect(16, 303, 36, 328), suits: rect(90, 570, 229, 609),
      obstacles: [rect(22, 485, width - 10, 560)],
    };
    ui.layout(portrait);
    assert.ok(ui.check(portrait).top > portrait.suits.bottom);
  }
  const wide = {
    viewport: rect(0, 0, 1320, 760), table: rect(0, 0, 1320, 760),
    strip: rect(310, 110, 923, 224), board: rect(295, 232, 969, 446),
    city: rect(256, 233, 288, 264), obstacles: [rect(0, 490, 1320, 760)],
  };
  ui.layout(wide);
  assert.ok(ui.check(wide).left > wide.board.right);
  assert.equal(ui.panel.hasAttribute('data-short'), false);
  wide.obstacles.push(rect(0, 0, 295, 480), rect(1080, 0, 1320, 149));
  wide.viewport.right = 1190;
  ui.layout(wide);
  const narrow = ui.check(wide);
  assert.ok(narrow.top > 149 && narrow.left > wide.board.right);
  assert.equal(ui.panel.hasAttribute('data-narrow'), true);
});

test('switching routes keeps the current view, updates city order and never reopens a dismissed preview', t => {
  const ui = fixture(t), bounds = compact();
  const second = { ...ui.detail, number: 2, trace: [{ cities: [4] }, { cities: [] }, { cities: [8] }] };
  ui.layout(bounds);
  ui.refresh(second);
  assert.equal(ui.panel.hidden, true);
  ui.show(ui.detail);
  const upcoming = ui.panel.querySelector('.upcoming');
  ui.panel.querySelector('.views button:last-child').click();
  assert.match(upcoming.textContent, /路线 1.*第1步巴西.*第2步汉中/);
  ui.detail.head.focus();
  ui.refresh(second);
  assert.equal(upcoming.hidden, false);
  assert.match(upcoming.textContent, /路线 2.*第1步汉中.*第3步巴西/);
  assert.equal(ui.document.activeElement, ui.detail.head);
  ui.check(bounds);
  ui.panel.querySelector('.views button').click();
  ui.refresh(ui.detail);
  assert.equal(upcoming.hidden, true);
  ui.hide();
  ui.refresh(second);
  assert.equal(ui.panel.hidden, true);
  ui.routes.hidden = true;
  bounds.strip = rect(252, 100, 340, 130);
  ui.layout(bounds);
  ui.show({ head: ui.overview, guide: ui.detail.guide });
  ui.check(bounds);
  assert.equal(ui.overview.getAttribute('aria-expanded'), 'true');
  assert.match(upcoming.textContent, /未绘汉中.*未绘巴西/);
});
