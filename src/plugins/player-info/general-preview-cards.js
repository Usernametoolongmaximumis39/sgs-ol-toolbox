function label(ctx, scope, parent, text, width, size, y) {
  const node = new ctx.window.Laya.Text();
  node.name = 'sgs-general-lamp-title';
  node.text = text;
  node.font = 'Microsoft YaHei';
  node.fontSize = size;
  node.color = '#ffe6af';
  node.stroke = 2;
  node.strokeColor = '#201a19';
  node.align = 'center';
  node.width = width;
  node.mouseEnabled = false;
  node.pos((parent.width - width) / 2, y);
  parent.addChild(node);
  scope.add(() => { if (!node.destroyed) node.destroy(); });
  return node;
}

// The version manifest is incremental. Keep the native image request, but
// never make the user wait on its retries to see a usable card.
export function previewPortrait(ctx, scope, cell, missing) {
  let bound;
  function attach(ui) {
    const image = ui?.generalSkin;
    if (!image?.on || typeof ui.loadSkin !== 'function' || !ui.addChild || bound === ui) return;
    bound = ui;
    const laya = ctx.window.Laya;
    let url;
    function loaded() {
      if (url && image.skin === url && image.texture) missing.delete(url);
    }
    function failed() {
      if (url) missing.set(url, Date.now() + 300000);
    }
    image.on('complete', ui, loaded);
    image.on('error', ui, failed);
    scope.add(() => {
      image.off('complete', ui, loaded); image.off('error', ui, failed);
    });
    scope.patch(ui, 'loadSkin', original => function (skin, ...args) {
      const general = this.generalInfo, source = general?.GeneralCardImg;
      url = !skin || skin === source ? source : null;
      if (url && missing.get(url) > Date.now() && this.onLoadSkinError) {
        this.onLoadSkinError(2);
        image.visible = true;
        return;
      }
      const result = original.call(this, skin, ...args);
      if (!url || image.skin !== source || image.texture && image.texture !== image.defalutTex) return result;
      // Use the same silhouette as onLoadSkinError(2), leaving the original
      // skin request attached so a late portrait still wins.
      const fallback = general.constructor?.GeneralDefaultUrlCardWinPC?.(general.Gender || 1);
      if (!fallback || !laya?.loader) return result;
      const paint = texture => {
        if (!scope.closed && texture && ui.generalInfo === general && image.skin === source &&
            (!image.texture || image.texture === image.defalutTex)) image.texture = texture;
      };
      const cached = laya.loader.getRes(fallback);
      if (cached) paint(cached);
      else laya.loader.load(fallback, laya.Handler.create(null, paint), null, laya.Loader.IMAGE);
      return result;
    });
  }
  attach(cell.itemUI);
  if (!bound && typeof cell.updateGeneralItem === 'function')
    scope.patch(cell, 'updateGeneralItem', original => function (...args) {
      attach(this.itemUI);
      return original.apply(this, args);
    });
}

const families = new Map([['法', '扶风'], ['诸葛', '琅琊']]);
function familyName(rows) {
  const names = rows.map(g => String(g.ItemName).replace(/^族/, ''));
  const first = names[0];
  if (!first) return '';
  const family = /^(诸葛|司马|夏侯|公孙|太史|皇甫|令狐)/.exec(first)?.[0] || first[0];
  if (!names.every(name => name.startsWith(family))) return '';
  const region = families.get(family);
  return (region ? region + '·' : '') + family + '氏';
}

export function completeLampTitles(ctx, scope, view, lamps, tabs) {
  const headers = view.lampItemsNow || [];
  const hidden = [];
  for (const [index, header] of headers.entries()) {
    if (!header.decorateBg || header.decorateBg.texture && header.ShortName) continue;
    const id = Number(header.smallLampId || header.itemType);
    if (!id) continue;
    const info = lamps?.GetLevelTwoLampInfoById(id);
    const rows = view.currentItemList.filter(cell => cell.y > header.y && cell.y < (headers[index + 1]?.y ?? Infinity))
      .map(cell => cell.generalInfo).filter(Boolean);
    if (!rows.length) continue;
    const clan = rows[0].TrueSpecifyName === '族' || Number(rows[0].ExType) === 2 ** 49;
    const title = info?.dic || info?.ps || (clan && familyName(rows)) || info?.abbr || '将灯 ' + id;
    const short = info?.abbr || (clan && title.split('·').pop().replace(/氏$/, '')) || String(id);
    if (!header.ShortName) {
      header.shortName = short;
      if (tabs?.[index]) tabs[index].label = short;
    }
    if (!header.decorateBg.texture) label(ctx, scope, header, title, 260, 18, 7);
    if (!info) {
      for (const node of [header.imgOffPntBg, header.lbOffPnt]) if (node) {
        if (node.visible !== false) hidden.push(node);
        node.visible = false;
      }
    }
  }
  if (hidden.length) scope.add(ctx.ui?.onOriginalScreenshot?.(tx => {
    for (const node of hidden) if (!node.destroyed && node.visible === false) tx.set(node, 'visible', true);
  }));
}
