import { compactStyle, extendCardList } from './compact-card-list.js';
import { watchCompactWardrobe } from '../shared/compact-wardrobe.js';
import { ResourceScope } from './resources.js';
import { findNativeListenerOwner } from '../shared/native-manager.js';
import { isNativeNodeMounted } from '../shared/native-tree.js';

const WINDOW = 'SgxWindow';
const FACE = 2;
const BACK = 1;

function choiceFor(view, card = view.selectCardVo) {
  if (!card) return null;
  const type = Number(card.Type);
  const side = type === FACE ? 'face' : type === BACK ? 'back' : null;
  if (side && compactStyle(card)) return { side, id: compactStyle(card).id };
  const id = typeof card.Id === 'string' && /^\d{1,5}$/.test(card.Id) ? Number(card.Id) : card.Id;
  if (!side || !Number.isInteger(id) || id < 0 || id > 99999) return null;
  return { side, id: `local-official-card-${side}.${id}` };
}

function mountAction(view, event, cardStyles, getDispatcher) {
  const { useBtn: template, gotoBtn, usingTex } = view;
  const host = view.userShowSprite;
  if (typeof template?.InitSkin !== 'function' || typeof host?.addDrawChild !== 'function'
    || typeof host.removeDrawChild !== 'function' || !gotoBtn || !usingTex || !template.width || !template.height) return null;

  const { x, y, width, height } = template;
  const gap = 8;
  const secondaryWidth = 86;
  const secondaryHeight = Math.round(height * .9);
  const secondaryLabelSize = 14;
  const localShift = Math.round((secondaryWidth + gap) / 2);
  const secondaryShift = Math.round((width + gap) / 2);
  const originalButtons = [template, gotoBtn].map(node => ({
    node, x: node.x, y: node.y, width: node.width, height: node.height, labelSize: node.textField?.fontSize,
  }));
  const badgeX = usingTex.x;
  const local = new ResourceScope();
  const button = new template.constructor();
  let paired = false;

  function setPaired(value) {
    if (paired === value) return;
    paired = value;
    for (const origin of originalButtons) {
      const { node } = origin;
      if (node.destroyed) continue;
      const inset = (origin.width - secondaryWidth) / 2;
      const movedX = origin.x + secondaryShift + inset;
      const movedY = origin.y + Math.round((origin.height - secondaryHeight) / 2);
      if (value || (node.width === secondaryWidth && node.height === secondaryHeight)) {
        node.size(value ? secondaryWidth : origin.width, value ? secondaryHeight : origin.height);
      }
      if (value || (node.x === movedX && node.y === movedY)) node.pos(value ? movedX : origin.x, value ? movedY : origin.y);
      if (Number.isFinite(origin.labelSize) && (value || node.textField?.fontSize === secondaryLabelSize)) {
        node.labelSize = value ? secondaryLabelSize : origin.labelSize;
      }
    }
    if (!usingTex.destroyed && (value || usingTex.x === badgeX + secondaryShift)) {
      usingTex.x = value ? badgeX + secondaryShift : badgeX;
    }
    if (!button.destroyed) button.pos(value ? x - localShift : x, y);
  }

  try {
    button.InitSkin('red_small_btn_normal', 'red_small_btn_over', 'red_small_btn_down', 'red_small_btn_disable');
    button.sizeGrid = '18,30,18,30';
    button.labelFont = template.labelFont;
    button.labelColors = '#FCE1AA,#FCE1AA,#FCE1AA,#FCE1AA,#FCE1AA,#FCE1AA';
    button.labelSize = 16;
    button.size(width, height);
    button.pos(x, y);
    button.name = 'toolbox-official-card-local';
    host.addDrawChild(button);
    local.add(() => {
      setPaired(false);
      if (!host.destroyed) host.removeDrawChild(button);
      if (!button.destroyed) button.destroy();
    });

    const sync = () => {
      if (local.closed || view.destroyed) return;
      const choice = choiceFor(view);
      button.visible = Boolean(choice);
      if (choice) {
        const label = cardStyles.selection[choice.side] === choice.id ? '取消本地应用' : '仅本地应用';
        if (button.label !== label) button.label = label;
      }
      setPaired(Boolean(choice));
    };
    const apply = () => {
      if (local.closed || view.destroyed) return;
      const choice = choiceFor(view);
      if (!choice) return;
      const { side, id } = choice;
      try { cardStyles.selectSide(side, cardStyles.selection[side] === id ? '' : id); }
      catch { getDispatcher()?.ShowTextPrompt?.('无法保存本机卡牌外观，请重试。'); }
      sync();
    };
    button.on(event, view, apply);
    local.add(() => { if (!button.destroyed) button.off(event, view, apply); });
    // The native gallery updates the preview after writing selectCardVo.
    local.patch(view, 'updateLeftCardArr', original => function (...args) {
      const result = Reflect.apply(original, this, args);
      sync();
      return result;
    });
    sync();
    return { view, sync, dispose: () => local.dispose(), prepareOriginalScreenshot(tx) {
      tx.hide(button);
      if (!paired) return;
      for (const origin of originalButtons) {
        const { node } = origin;
        if (node.destroyed) continue;
        // The native size method also lays out the button skin and caption.
        const { width, height } = node;
        if (width === secondaryWidth && height === secondaryHeight) {
          tx.defer(() => { if (!node.destroyed) node.size(width, height); });
          node.size(origin.width, origin.height);
        }
        tx.set(node, 'x', origin.x);
        tx.set(node, 'y', origin.y);
        if (Number.isFinite(origin.labelSize)) tx.set(node.textField, 'fontSize', origin.labelSize);
      }
      tx.set(usingTex, 'x', badgeX);
    } };
  } catch (error) {
    local.dispose();
    if (!button.destroyed) button.destroy();
    throw error;
  }
}

export function createOfficialCardGallery({ win, game, scope, cardStyles }) {
  let dispatcher, manager, action, compactView;
  const originals = new WeakMap();
  const getDispatcher = () => game.getDispatcher?.();
  const compact = watchCompactWardrobe(win, scope, 'cardView', {
    enabled: () => true,
    supports: view => typeof view.panel.drawRenderers === 'function' && typeof view.updateSelectState === 'function',
    items: view => view.panel.CurDrawRenderers,
    extend(view, local) {
      compactView = view;
      local.add(() => { if (compactView === view) compactView = null; });
      return extendCardList(win, cardStyles, view, local);
    },
    owned: (view, card) => !compactStyle(card) && card.IsUnlock && !card.IsOverTime,
    clear(view, card) {
      const choice = choiceFor(view, card);
      if (choice && card.Type === view.selectedTabVal && cardStyles.selection[choice.side]) {
        try { cardStyles.selectSide(choice.side, ''); }
        catch { getDispatcher()?.ShowTextPrompt?.('无法清除本机卡牌外观，请重试。'); }
      }
    },
    apply(view, card) {
      const choice = choiceFor(view, card);
      if (!choice || card?.Type !== view.selectedTabVal) return;
      const { side, id } = choice;
      try { cardStyles.selectSide(side, cardStyles.selection[side] === id ? '' : id); }
      catch { getDispatcher()?.ShowTextPrompt?.('无法保存本机卡牌外观，请重试。'); }
    },
    mark(view, item) {
      const choice = choiceFor(view, item.Data);
      if (!choice) return;
      if (originals.get(item)?.data !== item.Data) {
        originals.set(item, { data: item.Data, time: item.timeTxt?.text, visible: item.timeTxt?.visible,
          locked: item.lockSprite?.visible, using: item.usingIcon?.visible });
      }
      if (!compactStyle(item.Data) && !this.owned(view, item.Data)) {
        if (item.lockSprite) item.lockSprite.visible = false;
        if (item.timeTxt) {
          if (typeof item.updateTime === 'function') (win.Laya ?? win.laya)?.timer?.clear(item, item.updateTime);
          item.timeTxt.text = '本地使用';
          item.timeTxt.visible = true;
        }
      }
      const local = cardStyles.selection[choice.side];
      const selected = local ? local === choice.id : item.Data.Id === view.selectCardVo?.Id && item.Data.Type === view.selectCardVo?.Type;
      item.it?.(selected);
      if (item.usingIcon) item.usingIcon.visible = selected;
    },
    restore(view, item) {
      originals.delete(item);
      if (view.destroyed || !item.Data || compactStyle(item.Data)) return;
      item.updateUI?.();
      const selected = view.selectCardVo;
      item.it?.(item.Data.Id === selected?.Id && item.Data.Type === selected?.Type);
    },
  });
  function locate() {
    const windowType = game.getClass?.(WINDOW)?.prototype;
    if (!windowType) return null;
    const galleryType = game.getClass?.('CardFaceView')?.prototype;
    if (typeof galleryType?.updateLeftCardArr !== 'function') return null;
    const next = getDispatcher();
    if (dispatcher !== next) { dispatcher = next; manager = null; }
    manager ||= findNativeListenerOwner(dispatcher, ['OPEN_WINDOW'], caller => typeof caller?.GetWindowData === 'function');
    const existing = manager?.GetWindowData(WINDOW);
    const stage = win.Laya?.stage;
    const wardrobe = windowType.isPrototypeOf(existing) && isNativeNodeMounted(existing, stage, 64) ? existing : null;
    const candidate = wardrobe?.viewStack?.selectedChild;
    const view = galleryType.isPrototypeOf(candidate) && isNativeNodeMounted(candidate, stage, 64) ? candidate : null;
    return { wardrobe, view };
  }

  function refresh() {
    compact();
    const gallery = locate();
    if (action?.view !== gallery?.view) { action?.dispose(); action = null; }
    const event = win.Laya?.Event?.CLICK;
    if (!gallery?.view || !event) return;
    action ??= mountAction(gallery.view, event, cardStyles, getDispatcher);
    action?.sync();
  }
  scope.add(() => action?.dispose());

  return {
    refresh,
    prepareOriginalScreenshot(tx) {
      const stage = (win.Laya ?? win.laya)?.stage;
      if (action && isNativeNodeMounted(action.view, stage, 64, true)) action.prepareOriginalScreenshot(tx);
      const view = compactView;
      if (!isNativeNodeMounted(view, stage, 64, true)) return;
      // Rebuilding a scrolled virtual list would recycle the player's cells,
      // start thumbnail loads and change their scroll position.
      const panel = view.panel;
      if (panel.dataProvider?.length > view.curCardVoArr?.length && panel.vScrollBar?.max > 0) {
        throw new Error('请收起局内卡面卡背列表后再截取原版画面');
      }
      for (const item of panel.CurDrawRenderers ?? []) {
        if (compactStyle(item.Data)) { tx.hide(item.showSprite); continue; }
        const state = originals.get(item);
        if (!state || state.data !== item.Data) continue;
        if (item.timeTxt?.text === '本地使用') {
          tx.set(item.timeTxt, 'text', state.time);
          tx.set(item.timeTxt, 'visible', state.visible);
        }
        tx.set(item.lockSprite, 'visible', state.locked);
        tx.set(item.usingIcon, 'visible', state.using);
        tx.set(item.selTex, 'visible', item.Data.Id === view.selectCardVo?.Id && item.Data.Type === view.selectCardVo?.Type);
      }
      if (view.curCardVoArr) tx.set(view.emptyTxt, 'visible', !view.curCardVoArr.length);
    },
    open() {
      const next = getDispatcher();
      const gallery = locate();
      if (scope.closed || !gallery || typeof next?.ShowWindowAfterCloseOther !== 'function') {
        throw new Error('个性化卡面卡背尚未就绪，请回大厅重试。');
      }
      const { wardrobe, view } = gallery;
      const tab = 4;
      // The manager only brings a visible popup to the front. It skips
      // enterWindow and drops jump arguments for that path.
      if (view) { refresh(); return; }
      if (typeof wardrobe?.InitExData === 'function' && typeof wardrobe.selectOpenTargetView === 'function') {
        wardrobe.InitExData(tab, 0, FACE);
        wardrobe.selectOpenTargetView();
        refresh();
        return;
      }
      next.ShowWindowAfterCloseOther(WINDOW, wardrobe ? WINDOW : null, tab, 0, FACE);
      wardrobe?.Close();
      refresh();
    },
  };
}
