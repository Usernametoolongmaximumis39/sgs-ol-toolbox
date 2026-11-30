import { ResourceScope } from './resources.js';
import { findNativeListenerOwner } from '../shared/native-manager.js';
import { isNativeNodeMounted } from '../shared/native-tree.js';

const WINDOW = 'SgxWindow';
const FACE = 2;
const BACK = 1;

function choiceFor(view) {
  const card = view.selectCardVo;
  if (!card) return null;
  const type = Number(card.Type);
  const side = type === FACE ? 'face' : type === BACK ? 'back' : null;
  const id = typeof card.Id === 'string' && /^\d{1,5}$/.test(card.Id) ? Number(card.Id) : card.Id;
  if (!side || !Number.isInteger(id) || id < 0 || id > 99999) return null;
  return { side, id: `local-official-card-${side}.${id}` };
}

function mountAction(view, classic, event, cardStyles, getDispatcher) {
  const { useBtn: template, gotoBtn, usingTex } = view;
  const host = classic ? view.userShowSprite : view;
  if (typeof template?.InitSkin !== 'function' || typeof host?.addDrawChild !== 'function'
    || typeof host.removeDrawChild !== 'function' || !gotoBtn || !usingTex || !template.width || !template.height) return null;

  const { x, y, width, height } = template;
  const gap = classic ? 8 : 10;
  const secondaryWidth = classic ? 86 : 136;
  const secondaryHeight = Math.round(height * .9);
  const secondaryLabelSize = classic ? 14 : 22;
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
      const inset = classic ? (origin.width - secondaryWidth) / 2 : 0;
      const movedX = origin.x + secondaryShift + inset;
      const movedY = origin.y + (classic ? Math.round((origin.height - secondaryHeight) / 2) : 0);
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
    if (classic) {
      button.InitSkin('red_small_btn_normal', 'red_small_btn_over', 'red_small_btn_down', 'red_small_btn_disable');
      button.sizeGrid = '18,30,18,30';
      button.labelFont = template.labelFont;
      button.labelColors = '#FCE1AA,#FCE1AA,#FCE1AA,#FCE1AA,#FCE1AA,#FCE1AA';
    } else {
      button.InitSkin('secbtn_nrm', '', '', '', '', '', '');
      button.Anchors(.5, .5);
      button.labelColors = '#3e351a';
    }
    button.labelSize = classic ? 16 : 27;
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
    // Both clients update the preview after writing selectCardVo.
    local.patch(view, 'updateLeftCardArr', original => function (...args) {
      const result = Reflect.apply(original, this, args);
      sync();
      return result;
    });
    sync();
    return { view, sync, dispose: () => local.dispose() };
  } catch (error) {
    local.dispose();
    if (!button.destroyed) button.destroy();
    throw error;
  }
}

export function createOfficialCardGallery({ win, game, scope, cardStyles }) {
  let dispatcher, manager, action;
  const getDispatcher = () => game.getDispatcher?.();
  function locate() {
    const windowType = game.getClass?.(WINDOW)?.prototype;
    if (!windowType) return null;
    const classic = typeof windowType.selectOpenTargetView === 'function';
    const galleryType = game.getClass?.(classic ? 'CardFaceView' : 'HandCardsView')?.prototype;
    if (typeof galleryType?.updateLeftCardArr !== 'function') return null;
    const next = getDispatcher();
    if (dispatcher !== next) { dispatcher = next; manager = null; }
    manager ||= findNativeListenerOwner(dispatcher, ['OPEN_WINDOW'], caller => typeof caller?.GetWindowData === 'function');
    const existing = manager?.GetWindowData(WINDOW);
    const stage = win.Laya?.stage;
    const wardrobe = windowType.isPrototypeOf(existing) && isNativeNodeMounted(existing, stage, 64) ? existing : null;
    const candidate = wardrobe?.viewStack?.selectedChild;
    const view = galleryType.isPrototypeOf(candidate) && isNativeNodeMounted(candidate, stage, 64) ? candidate : null;
    return { classic, wardrobe, view };
  }

  function refresh() {
    const gallery = locate();
    if (action?.view !== gallery?.view) { action?.dispose(); action = null; }
    const event = win.Laya?.Event?.CLICK;
    if (!gallery?.view || !event) return;
    action ??= mountAction(gallery.view, gallery.classic, event, cardStyles, getDispatcher);
    action?.sync();
  }
  scope.add(() => action?.dispose());

  return {
    refresh,
    open() {
      const next = getDispatcher();
      const gallery = locate();
      if (scope.closed || !gallery || typeof next?.ShowWindowAfterCloseOther !== 'function') {
        throw new Error('个性化卡面卡背尚未就绪，请回大厅重试。');
      }
      const { classic, wardrobe, view } = gallery;
      const tab = classic ? 4 : 5;
      // The manager only brings a visible popup to the front. It skips
      // enterWindow and drops jump arguments for that path.
      if (view) { refresh(); return; }
      if (wardrobe && classic && typeof wardrobe.InitExData === 'function') {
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
