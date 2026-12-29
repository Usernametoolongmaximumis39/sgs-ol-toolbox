import { ResourceScope } from '../../core/resources.js';

// Native confirm passes the same sex-filter array to either window. A reset
// or tab change creates another array, and closing without confirming commits nothing.
export function previewFilter(ctx, view, scope) {
  const applied = new WeakSet();
  const only = () => applied.has(view.sexFilter);
  let current, mounted;
  scope.add(() => mounted?.dispose());

  function sync(popup, candidates) {
    const host = popup?.contentSprite;
    const listeners = popup && ctx.game.getDispatcher?.()?._events?.GENERAL_FILTERWIN_CLOSE;
    const confirm = (Array.isArray(listeners) ? listeners : [listeners]).find(h =>
      h?.caller === view && h.method === view.onRefreshFilterGeneral && typeof h.runWith === 'function');
    const active = popup?.parent && !popup.destroyed && host && view.visible !== false &&
      view.secondFilterFlag !== 11 && !view.starLvl && (confirm || !listeners && typeof popup.getFilterResult === 'function');
    if (current && (!active || current !== popup)) mounted.dispose();
    if (!active || current) return;
    const anchor = host._children?.find(node => typeof node.SetFilterStyle === 'function' && node.InitSkin);
    if (!anchor) return;
    const button = new anchor.constructor();
    const child = mounted = new ResourceScope();
    current = popup;
    child.add(() => {
      current = null;
      popup.off?.('undisplay', button, close);
      if (!button.destroyed) button.destroy(true);
    });
    function close() { child.dispose(); }
    popup.on?.('undisplay', button, close);
    let selected = only(), focused = false;
    // Retain a comfortable hit target without competing with the confirm button.
    button.InitSkin('EmptyImg', 'EmptyImg', 'EmptyImg', 'EmptyImg');
    button.size(76, 24);
    button.pos(10, 8);
    button.labelFont = anchor.textField?.font || 'SimSun';
    button.labelSize = 11;
    button.labelBold = false;
    const render = () => {
      button.label = (selected ? '√ ' : '') + '即将上线';
      button.labelColors = selected ? '#f5d181,#fff0bd,#dfb96d,#97886d' : '#c3ae86,#f1d49b,#d1b67c,#97886d';
      if (button.textField) button.textField.underline = focused;
    };
    button.name = 'toolbox-upcoming-generals';
    host.addChild(button);
    const original = popup.gInfoListAll;
    const refresh = () => {
      render();
      if (!Array.isArray(original)) return;
      const rows = selected ? candidates : original.concat(candidates);
      const owned = popup.searchGeneralInfos(rows, 2);
      const ids = new Set(owned.map(g => g.Id));
      const female = rows.filter(g => g.Gender === 2).length;
      popup.gInfoListAll = rows;
      popup.gInfoListOwn = owned;
      popup.gInfoListNotOwn = rows.filter(g => !ids.has(g.Id));
      for (const [node, count] of [[popup.womenBtn, female], [popup.manBtn, rows.length - female],
        [popup.hasBtn, owned.length], [popup.notHasBtn, rows.length - owned.length]]) {
        if (node) node.label = node.label.replace(/\d+$/, String(count));
      }
      popup.onClickHasBtn();
    };
    if (Array.isArray(original)) {
      const saved = [original, popup.gInfoListOwn, popup.gInfoListNotOwn];
      const labels = [popup.womenBtn, popup.manBtn, popup.hasBtn, popup.notHasBtn].map(node => [node, node?.label]);
      child.add(ctx.ui?.onOriginalScreenshot?.(tx => {
        for (const [node, label] of labels) if (node && !node.destroyed) tx.set(node, 'label', label);
      }));
      child.add(() => {
        if (popup.destroyed) return;
        [popup.gInfoListAll, popup.gInfoListOwn, popup.gInfoListNotOwn] = saved;
        for (const [node, label] of labels) if (node) node.label = label;
        if (popup.parent) popup.onClickHasBtn();
      });
    }
    function toggle() {
      selected = !selected;
      if (selected && popup.recentBtn) popup.recentBtn.selected = false;
      refresh();
    }
    function recent() { if (popup.recentBtn.selected && selected) { selected = false; refresh(); } }
    popup.recentBtn?.on?.('change', button, recent);
    child.add(() => popup.recentBtn?.off?.('change', button, recent));
    button.on('click', button, toggle);
    if (ctx.document) {
      child.listen(ctx.document, 'keydown', event => {
        if (!popup.parent || popup.visible === false || event.defaultPrevented || event.altKey || event.ctrlKey ||
            event.metaKey || !['BODY', 'CANVAS'].includes(event.target?.tagName)) return;
        if (event.key === 'Tab') {
          focused = !focused;
          if (focused) event.preventDefault();
          render();
        } else if (focused && !event.repeat && [' ', 'Enter'].includes(event.key)) {
          event.preventDefault();
          toggle();
        }
      });
      child.listen(ctx.document, 'pointerdown', () => { if (focused) { focused = false; render(); } });
    }
    if (confirm) child.patch(confirm, 'runWith', original => function (result) {
      if (this.caller === view && this.method === view.onRefreshFilterGeneral && selected &&
          Array.isArray(result?.[0])) applied.add(result[0]);
      return original.call(this, result);
    });
    else child.patch(popup, 'getFilterResult', original => function (...args) {
      const result = original.apply(this, args);
      if (selected && Array.isArray(result?.[0])) applied.add(result[0]);
      return result;
    });
    refresh();
  }
  return { sync, only };
}
