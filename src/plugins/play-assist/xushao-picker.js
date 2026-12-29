// The native PingJianWindow has no choice list. Use its Sprite button class
// and the standard labelled-button skin beside the board, outside its cells.
export function createConflictPicker(ctx, win, { cell, options }, choose) {
  const { Sprite, Text } = ctx.window.Laya;
  if (!win.confirm_btn?.InitSkin || !win.addChild || !Sprite || !Text) return null;
  const root = new Sprite(), width = 226, height = 74 + options.length * 46;
  root.name = 'sgs-xushao-choice';
  root.size(width, height);
  root.zOrder = 10;
  root.mouseEnabled = true;
  // The crossing always has a cell, even if a corner filler was left blank.
  const anchor = win.items[cell], dx = anchor.width + 1, dy = anchor.height + 1;
  const x = anchor.x - (cell % win.row) * dx, y = anchor.y - Math.floor(cell / win.row) * dy;
  const left = x - width - 16;
  root.pos(left >= 0 ? left : x + win.row * dx + 15, Math.round(y + (win.row * dy - 1 - height) / 2));
  const clean = [];
  const release = ctx.scope.add(() => {
    for (const off of clean.reverse()) off();
    if (!root.destroyed) root.destroy(true);
  });
  function label(text, size, y) {
    const node = new Text();
    node.font = 'Microsoft YaHei';
    node.fontSize = size;
    node.align = 'center';
    node.valign = 'middle';
    node.mouseEnabled = false;
    node.text = text;
    node.size(width, 28);
    node.pos(0, y);
    root.addChild(node);
    return node;
  }
  try {
    win.addChild(root);
    const title = label(`共用「${win.WordsStr[cell]}」字，任选一项`, 16, 7);
    const hint = label('剩 1 秒仍未选，将随机连线', 14, height - 35);
    const theme = ctx.ui.nativeTheme;
    const paint = palette => {
      theme.surface(root, { kind: 'panel', width, height });
      title.color = palette.highlight;
      hint.color = palette.text;
    };
    clean.push(theme.watch(paint, { target: root }));
    for (const [i, line] of options.entries()) {
      addButton(ctx, win, root, clean, `sgs-xushao-pick-${line.entry.id}`, 12, 40 + i * 46, width - 24,
        `${line.entry.name} · ${line.entry.skill}`, `${line.entry.general} · ${line.entry.skill}`, () => choose(line.key));
    }
    return { root, release };
  } catch (error) {
    release();
    throw error;
  }
}

function addButton(ctx, win, root, clean, name, x, y, width, label, tip, activate) {
  const button = new win.confirm_btn.constructor();
  root.addChild(button);
  button.name = name;
  button.InitSkin('win_noborder_btn_normal', 'win_noborder_btn_over', 'win_noborder_btn_down',
    'win_noborder_btn_disable', 'win_noborder_btn_over');
  button.sizeGrid = '5,5,5,5';
  button.size(width, 40);
  button.pos(x, y);
  button.labelSize = 17;
  button.labelColors = '#f3e9d1,#fff2bc,#e4d5a0,#ab9d81,#fff2bc';
  button.label = label;
  button.ToolTip = tip;
  const pick = () => {
    if (!root.destroyed && root.parent === win && !button.destroyed) activate();
  };
  button.on('click', root, pick);
  // Keep pointer input on the Laya controls. Browser focus mirrors their
  // selected skin and exposes the same actions to keyboard users.
  const proxy = ctx.document.createElement('button');
  proxy.type = 'button';
  proxy.textContent = button.label;
  proxy.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;padding:0;clip-path:inset(50%);overflow:hidden;pointer-events:none';
  ctx.document.body.append(proxy);
  clean.push(() => proxy.remove(),
    ctx.scope.listen(proxy, 'focus', () => { if (!button.destroyed) button.selected = true; }),
    ctx.scope.listen(proxy, 'blur', () => { if (!button.destroyed) button.selected = false; }),
    ctx.scope.listen(proxy, 'click', pick));
}

export function createFinishButton(ctx, win, activate) {
  const close = win.confirm_btn, Sprite = ctx.window.Laya?.Sprite;
  if (!close?.InitSkin || !Sprite || !win.addChild || typeof win.confirmClick !== 'function') return null;
  const root = new Sprite(), clean = [];
  root.name = 'sgs-xushao-finish';
  root.size(112, 40);
  const anchor = win.items.find(item => item && !item.destroyed);
  const index = win.items.indexOf(anchor);
  const left = anchor.x - (index % win.row) * (anchor.width + 1);
  const top = anchor.y - Math.floor(index / win.row) * (anchor.height + 1);
  root.pos(left - root.width - 16, top);
  root.zOrder = 10;
  root.mouseEnabled = true;
  const release = ctx.scope.add(() => {
    for (const off of clean.reverse()) off();
    if (!root.destroyed) root.destroy(true);
  });
  try {
    win.addChild(root);
    addButton(ctx, win, root, clean, 'sgs-xushao-fast', 0, 0, root.width, '一键点完',
      '立即连完并关闭棋盘，共字时随机选一项', activate);
    return { root, release };
  } catch (error) {
    release();
    throw error;
  }
}

