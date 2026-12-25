const footerGap = 3;

// Theme tiles are flat draw objects in the game renderer. Keep their native
// owner and move whole rows so titles cannot end up behind the fixed footer.
export function fitNativeThemeList(laya, owner, scope, visible, heightLimit) {
  const resetTabs = owner.onResetTabPos;
  const footer = [owner.allmodeSelectBox, owner.modeSelectTxt];
  if (owner.mainTabs && typeof owner.setBackgroundVisible === 'function' || !laya.VScrollBar || typeof resetTabs !== 'function' || footer.some(node => !node)) {
    return { layout() {}, deferThemeClick: () => false, allowThemeClick: () => false };
  }

  const bar = new laya.VScrollBar();
  bar.skin = ' ';
  bar.hide = true;
  bar.mouseWheelEnable = false;
  bar.touchScrollEnable = true;
  let native, fitted = 0, dragged = false;
  const theme = () => (owner.tabGroup?.SelectedValue ?? 0) === 0;

  function place(height) {
    owner.height = height;
    owner.bg.height = native.bgHeight + height - native.height;
    for (const [i, node] of footer.entries()) node.y = native.footerY[i] + height - native.height;
    Reflect.apply(resetTabs, owner, []);
  }

  function renderRows() {
    if (!fitted) return;
    const { rows, footerY, height } = native;
    const top = rows[0].top;
    const offset = rows.reduce((nearest, row) => {
      const next = row.top - top;
      return Math.abs(next - bar.value) < Math.abs(nearest - bar.value) ? next : nearest;
    }, 0);
    const bottom = Math.min(...footerY) + fitted - height - footerGap;
    for (const row of rows) {
      const show = row.top >= top + offset && row.bottom - offset <= bottom;
      for (const [node, y] of row.nodes) {
        node.visible = show;
        if (show) node.y = y - offset;
      }
    }
  }

  function restore() {
    if (!fitted) return;
    fitted = 0;
    if (bar.target) { bar.stopScroll(); bar.target = null; }
    if (owner.destroyed) return;
    for (const row of native.rows) for (const [node, y] of row.nodes) {
      if (!node.destroyed) { node.y = y; node.visible = true; }
    }
    place(native.height);
  }

  function layout() {
    if (!native || !theme() || !visible()) return;
    const limit = heightLimit();
    if (limit >= native.height || !native.rows.length) { restore(); return; }
    const first = native.rows[0], last = native.rows.at(-1);
    const footerHeight = native.height - Math.min(...native.footerY);
    const height = Math.max(limit, footerHeight + footerGap);
    if (height === fitted) return;
    fitted = height;
    place(height);
    const available = height - footerHeight - footerGap - first.top;
    const finalStart = native.rows.find(row => last.bottom - row.top <= available) ?? last;
    bar.scrollSize = native.rows[1]?.top - first.top || first.bottom - first.top;
    bar.setScroll(0, finalStart.top - first.top, bar.target ? bar.value : 0);
    if (!bar.target) bar.target = owner;
    renderRows();
  }

  function capture() {
    if (!theme()) { native = null; return; }
    const rows = new Map();
    for (const tile of owner.wallPaperItems) {
      if (tile.visible === false) continue;
      const y = tile.y;
      const row = rows.get(y) ?? { top: y, bottom: y, nodes: [] };
      row.nodes.push([tile, y]);
      row.bottom = Math.max(row.bottom, y + tile.height);
      rows.set(y, row);
    }
    const more = [owner.loadMoreBg, owner.loadMoreTxt].filter(node => node && node.visible !== false);
    if (more.length) {
      const top = Math.min(...more.map(node => node.y));
      rows.set(top, { top, bottom: Math.max(...more.map(node => node.y + node.height)), nodes: more.map(node => [node, node.y]) });
    }
    native = { height: owner.height, bgHeight: owner.bg.height, footerY: footer.map(node => node.y),
      rows: [...rows.values()].sort((a, b) => a.top - b.top) };
    layout();
  }

  const clearDrag = () => { dragged = false; };
  const onWheel = event => {
    if (fitted && event.delta) bar.value -= Math.sign(event.delta) * bar.scrollSize;
  };
  const { CHANGE, START, MOUSE_DOWN, MOUSE_WHEEL } = laya.Event;
  bar.on(CHANGE, bar, renderRows);
  bar.on(START, bar, () => { dragged = true; });
  owner.on(MOUSE_DOWN, bar, clearDrag);
  owner.on(MOUSE_WHEEL, bar, onWheel);
  scope.add(() => {
    restore();
    owner.off(MOUSE_DOWN, bar, clearDrag);
    owner.off(MOUSE_WHEEL, bar, onWheel);
    bar.destroy();
  });
  for (const method of ['initList', 'showItems']) {
    if (typeof owner[method] === 'function') scope.patch(owner, method, original => function (...args) {
      restore();
      return Reflect.apply(original, this, args);
    });
  }
  scope.patch(owner, 'onResetTabPos', original => function (...args) {
    const result = Reflect.apply(original, this, args);
    if (!fitted) capture();
    return result;
  });
  capture();
  return { layout, deferThemeClick: () => !!fitted, allowThemeClick: () => !!fitted && !dragged };
}
