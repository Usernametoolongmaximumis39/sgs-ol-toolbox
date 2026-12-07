// Minimal native content container for the cache/discovery unit tests.
// Rendering, hit testing and keyboard activation run in the Laya browser replay.
export function addSkinDetailControls(detail) {
  const children = [];
  class Button {
    visible = true;
    enabled = true;
    InitSkin() {}
    on() {}
    size(width, height) { Object.assign(this, { width, height }); }
    pos(x, y) { Object.assign(this, { x, y }); }
    destroy() { children.splice(children.indexOf(this), 1); this.parent = null; this.destroyed = true; }
  }
  detail.closeBtn = new Button();
  detail.contentSprite = {
    addChild(child) { children.push(child); child.parent = this; },
    getChildByName(name) { return children.find(child => child.name === name); },
  };
  detail.skinImg.parent = detail.contentSprite;
  return name => detail.contentSprite.getChildByName('sgs-skin-detail-' + name);
}
