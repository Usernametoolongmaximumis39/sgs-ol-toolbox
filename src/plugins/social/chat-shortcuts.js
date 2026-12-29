import { CHAT_PHRASES, sendChatPhrase } from './chat-phrases.js';
import { isNativeNodeVisibleOnStage } from '../../shared/native-tree.js';
import { ResourceScope } from '../../core/resources.js';

// Keep the game's quick-chat rows, voice handlers and scroll position intact.
export function createChatShortcuts(ctx) {
  let current;
  function reset() {
    const old = current;
    current = null;
    old?.scope.dispose();
  }
  function tick(chat) {
    const view = chat?.fastViewUI, panel = view?.panel;
    if (current && (current.chat !== chat || current.panel !== panel || view?.destroyed || panel?.destroyed)) reset();
    if (!view?.visible || !panel || panel.destroyed || view.destroyed) return;
    if (current) return;
    const sample = panel.getChildAt?.(0);
    if (!sample?.Data || typeof sample.Draw !== 'function' || typeof sample.overHandler !== 'function' ||
        typeof panel.UpdateDrawContent !== 'function' || typeof view.UpdateUIInGameData !== 'function' ||
        typeof chat.hideBigFace !== 'function' || panel.height < 100) return;
    const scope = new ResourceScope();
    current = { chat, panel, scope };
    try { mount(ctx, scope, chat, view, panel, sample.constructor); }
    catch (error) { reset(); ctx.reportError?.(error); }
  }
  return { tick, reset };
}

function mount(ctx, scope, chat, view, panel, Row) {
  const { stage, Event } = ctx.window.Laya;
  const { x, y, width, height, visible } = panel;
  const live = () => !scope.closed && ctx.game.getScene()?.chatViewUI === chat &&
    chat.fastViewUI === view && isNativeNodeVisibleOnStage(view, stage);
  let list, selected, custom = false;
  const headers = [], phrases = [];
  function clearSelection() {
    if (selected && !selected.destroyed) selected.overHandler(false);
    selected = null;
  }
  function action(row, run) {
    row.on(Event.CLICK, scope, event => {
      event.stopPropagation();
      if (!live() || !isNativeNodeVisibleOnStage(row, stage)) return;
      clearSelection();
      try { run(); }
      catch (error) { ctx.reportError?.(error); }
    });
  }
  const data = text => ({ text, IsPowerSlogan: () => false });
  function header(left, size, label, run) {
    const row = new Row();
    scope.add(() => { if (!row.destroyed) row.destroy(); });
    row.width = size;
    row.Data = data(label);
    row.pos(left, y);
    view.addChild(row);
    row.Draw();
    action(row, run);
    headers.push(row);
    return row;
  }
  function buildList() {
    const extra = new panel.constructor();
    extra.visible = false;
    scope.add(() => { if (!extra.destroyed) extra.destroy(); });
    extra.size(width, height - 23);
    extra.pos(x, y + 23);
    extra.vScrollBarSkin = panel.vScrollBarSkin;
    if (extra.vScrollBar) extra.vScrollBar.autoHide = true;
    view.addChild(extra);
    for (const [i, phrase] of CHAT_PHRASES.entries()) {
      const row = new Row();
      row.Data = data(phrase);
      extra.addChild(row);
      row.pos(0, 21 * i);
      action(row, () => {
        const reason = sendChatPhrase(ctx, phrase);
        if (reason) ctx.notify?.(reason);
        else chat.hideBigFace();
      });
      phrases.push(row);
    }
    extra.UpdateDrawContent();
    return extra;
  }
  function switchList(show) {
    clearSelection();
    if (show && !list) list = buildList();
    custom = show;
    panel.visible = !show;
    if (list) list.visible = show;
    toggle.Data = data(show ? '‹ 游戏台词' : '快捷台词 ›');
    if (show) { list.scrollTo(0, 0); list.UpdateDrawContent(); }
  }
  const hasFaces = typeof chat.ShowFaceListUI === 'function';
  const toggle = header(x, hasFaces ? 92 : width, '快捷台词 ›', () => switchList(!custom));
  if (hasFaces) header(x + 94, width - 94, '黄豆表情 ›', () => chat.ShowFaceListUI());
  scope.add(ctx.ui?.onOriginalScreenshot?.(tx => {
    if (view.destroyed || panel.destroyed || !view.visible) return;
    for (const row of headers) tx.hide(row);
    if (list) tx.hide(list);
    tx.set(panel, 'visible', visible);
    tx.set(panel, 'y', y);
    tx.set(panel, 'height', height);
  }));

  scope.add(() => {
    clearSelection();
    if (!panel.destroyed) {
      panel.visible = true;
      panel.pos(x, y);
      panel.height = height;
      panel.UpdateDrawContent();
    }
  });
  panel.pos(x, y + 23);
  panel.height = height - 23;
  panel.UpdateDrawContent();
  scope.patch(view, 'UpdateUIInGameData', original => function (...args) {
    switchList(false);
    return original.apply(this, args);
  });

  // Tab opts into keyboard navigation only while the native picker is open.
  scope.listen(ctx.window, 'keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented ||
        chat.chatInput?.focus || !['BODY', 'CANVAS'].includes(event.target?.tagName) || !live()) return;
    const key = event.key;
    if (key !== 'Tab' && (!selected || !['ArrowDown','ArrowUp','Enter',' ','Escape'].includes(key))) return;
    const rows = custom ? headers.concat(phrases) : headers;
    const step = event.shiftKey || key === 'ArrowUp' ? -1 : 1;
    const index = selected ? rows.indexOf(selected) + step : step > 0 ? 0 : rows.length - 1;
    if (key === 'Tab' && !rows[index]) return clearSelection();
    event.preventDefault();
    event.stopPropagation();
    if (key === 'Escape') return clearSelection();
    if (key === 'Enter' || key === ' ') {
      if (!event.repeat) selected.event(Event.CLICK, event);
      return;
    }
    clearSelection();
    if (!rows[index]) return;
    selected = rows[index];
    if (index >= headers.length) {
      list.scrollTo(0, Math.max(0, selected.y - 63));
      list.UpdateDrawContent();
    }
    selected.Draw();
    selected.overHandler(true);
  }, true);
}
