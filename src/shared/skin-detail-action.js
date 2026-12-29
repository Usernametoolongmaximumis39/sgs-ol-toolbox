const backgroundName = 'sgs-skin-detail-background';
const downloadName = 'sgs-skin-detail-download';

function layout(parent, img, laya) {
  const at = img.localToGlobal(new laya.Point(12, 12), false, parent);
  const background = parent.getChildByName(backgroundName);
  background?.pos(at.x, at.y);
  parent.getChildByName(downloadName)?.pos(at.x + (background?.visible ? background.width + 6 : 0), at.y);
}

// Pointer input and rendering belong to the game's button. The HTML control
// only supplies browser focus, keyboard activation and a screen-reader label.
export function createSkinDetailAction(ctx, kind, activate) {
  const { document: doc, scope } = ctx;
  const isBackground = kind === 'background';
  const proxy = doc.createElement('button');
  proxy.type = 'button';
  proxy.name = isBackground ? backgroundName : downloadName;
  proxy.hidden = true;
  proxy.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;clip-path:inset(50%);overflow:hidden;pointer-events:none';
  (doc.body || doc.documentElement).append(proxy);
  let node, owner, laya;

  function canFocus() {
    if (!node?.visible || node.destroyed || !node.parent || !node.enabled) return false;
    const manager = laya.MouseManager?.instance;
    if (!manager?.check) return false;
    // Laya's hit test writes its scratch target even without dispatching an event.
    const previous = manager._target, capture = manager._hitCaputreSp;
    try {
      const stage = laya.stage;
      const point = stage.toParentPoint(node.localToGlobal(new laya.Point(node.width / 2, node.height / 2)));
      let hit;
      manager.check(stage, point.x, point.y, target => { hit = target; });
      return hit === node || Boolean(hit && node.contains(hit));
    } catch { return false; }
    finally { manager._target = previous; manager._hitCaputreSp = capture; }
  }
  function focusStyle() {
    const selected = doc.activeElement === proxy || proxy.getAttribute('aria-pressed') === 'true';
    if (node && !node.destroyed && node.selected !== selected) node.selected = selected;
  }
  scope.listen(proxy, 'focus', focusStyle);
  scope.listen(proxy, 'blur', focusStyle);
  scope.listen(proxy, 'click', () => { if (canFocus()) activate(owner); });

  function hide() {
    if (proxy.hidden !== true) proxy.hidden = true;
    if (!node || node.destroyed || !node.visible) return;
    node.visible = false;
    if (node.parent && owner.skinImg?.parent === node.parent) layout(node.parent, owner.skinImg, laya);
  }
  function release() {
    hide();
    if (node && !node.destroyed) node.destroy(true);
    node = owner = null;
  }
  scope.add(() => { release(); proxy.remove(); });

  function show(detail, label, title, { selected, disabled = false } = {}) {
    const img = detail.skinImg, parent = detail.contentSprite;
    if (!parent || img?.parent !== parent || !detail.closeBtn?.InitSkin) { release(); return; }
    if (!node || node.destroyed || owner !== detail || node.parent !== parent) {
      release();
      laya = ctx.window.Laya ?? ctx.window.laya;
      owner = detail;
      // The detail window uses a Sprite button for its close control. Use a
      // fresh instance with the game's standard labelled-button skins.
      node = new detail.closeBtn.constructor();
      node.name = proxy.name;
      node.InitSkin('win_noborder_btn_normal', 'win_noborder_btn_over', 'win_noborder_btn_down',
        'win_noborder_btn_disable', 'win_noborder_btn_over');
      node.sizeGrid = '5,5,5,5';
      node.size(isBackground ? 118 : 104, 34);
      node.labelSize = 14;
      node.labelBold = true;
      node.labelColors = '#f3e9d1,#fff2bc,#e4d5a0,#ab9d81,#fff2bc';
      node.zOrder = 40;
      node.on('click', node, event => {
        event?.stopPropagation?.();
        if (node.enabled && node.visible) activate(detail);
      });
      parent.addChild(node);
    }
    if (node.label !== label) node.label = proxy.textContent = label;
    if (node.ToolTip !== title) node.ToolTip = title;
    if (selected !== undefined && proxy.getAttribute('aria-pressed') !== String(selected)) proxy.setAttribute('aria-pressed', String(selected));
    node.visible = true;
    if (node.enabled !== !disabled) node.enabled = !disabled;
    if (proxy.disabled !== disabled) proxy.disabled = disabled;
    layout(parent, img, laya);
    const hidden = !canFocus();
    if (proxy.hidden !== hidden) proxy.hidden = hidden;
    focusStyle();
  }
  return { show, hide, release, get visible() { return !!node?.visible && !node.destroyed; } };
}
