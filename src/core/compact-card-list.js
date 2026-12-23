import { loadAtlasPicture } from './card-atlas.js';

const extra = Symbol('compact-card-style');
export const compactStyle = card => card?.[extra];

function available(registry, back) {
  const list = registry.list().filter(style => !back || !style.atlas || style.atlas.backImage || style.atlas.backAsset);
  if (back) list.push(...registry.listLocalBacks());
  if (!back && registry.localFaceBackground) {
    list.push(registry.styleFor('face', 'local-card-face-background'));
  }
  if (!back && registry.localFaces?.size) list.push(registry.styleFor('face', 'local-card-face'));
  return list;
}

// Only load the small preview or the independent back. Selecting a face
// remains the registry's normal trigger for loading a full atlas.
async function thumbnail(win, registry, style, back, scope) {
  const asset = back ? style.atlas?.backAsset : style.atlas?.previewAsset;
  let image = registry.preview(style, back);
  const local = style.localFaceBackground ? registry.localFaceBackground : style.localFace ? registry.localFaces.values().next().value : null;
  if (local) {
    image = new win.Image();
    image.src = local.url;
  }
  if (!image && asset) {
    const url = await loadAtlasPicture(win, asset, scope.signal, back);
    try {
      if (scope.closed) return;
      image = new win.Image();
      image.src = url;
      await image.decode();
    } finally { win.URL.revokeObjectURL(url); }
  } else if (image?.decode) await image.decode();
  if (!image || scope.closed) return;
  const L = win.Laya ?? win.laya;
  const bitmap = new L.Texture2D(image.naturalWidth || image.width, image.naturalHeight || image.height,
    L.TextureFormat?.R8G8B8A8 ?? 1, false);
  scope.add(() => bitmap.destroy());
  bitmap.loadImageSource(image, true);
  const texture = new L.Texture(bitmap);
  texture.width = texture.sourceWidth = 93;
  texture.height = texture.sourceHeight = 130;
  scope.add(() => texture.destroy());
  return texture;
}

export function extendCardList(win, registry, view, scope) {
  const panel = view.panel;
  if (!registry.list || !Array.isArray(view.curCardVoArr) || !('ItemRendererFunction' in panel)) return;
  const previous = panel.itemRendererFunction;
  const bound = new Set(), previews = new Map();
  let combined, base, type, styles = [];

  function paint(item, row) {
    const style = compactStyle(row);
    const ui = item.cardui;
    item.resetUI();
    ui.resetNewCardFace?.();
    for (const node of [ui.bmpFlower, ui.bmpNumber, ui.bmpPokerFace]) if (node) node.visible = false;
    item.showSprite.ButtonMode = true;
    item.nameTxt.text = row.Title;
    const back = row.Type === 1;
    const key = row.Type + ':' + style.id;
    let entry = previews.get(key);
    if (!entry || entry.style !== style) {
      entry = { style, texture: null, status: '加载中' };
      previews.set(key, entry);
      thumbnail(win, registry, style, back, scope).then(texture => {
        entry.texture = texture;
        entry.status = texture ? '本地使用' : '选用后加载';
      }, () => { entry.status = '预览失败'; }).then(() => {
        if (scope.closed || view.destroyed || previews.get(key) !== entry) return;
        for (const cell of panel.CurDrawRenderers ?? []) {
          if (compactStyle(cell.Data) === style && cell.Data.Type === row.Type) show(cell, entry);
        }
      });
    }
    show(item, entry);
  }
  function show(item, entry) {
    item.cardui.bmpFace.texture = entry.texture;
    item.timeTxt.text = entry.status;
    item.timeTxt.visible = true;
  }

  // The native virtual list invokes this before updateRenderer. Intercept
  // only our rows so no synthetic ID reaches the game's resource lookup.
  const handler = { runWith(args) {
    const [, row, item] = args;
    // BorrowObject may have bound this card before it had a parent.
    // Give the renderer exclusive ownership before it paints either kind of tile.
    registry.releaseCard?.(item.cardui);
    item.ItemRendererFunction = previous;
    if (!compactStyle(row)) return previous?.runWith(args);
    if (bound.has(item)) return;
    bound.add(item);
    scope.patch(item, 'updateUI', original => function (...args) {
      if (!compactStyle(this.Data)) return Reflect.apply(original, this, args);
      paint(this, this.Data);
    });
  } };
  panel.ItemRendererFunction = handler;
  scope.add(() => {
    if (panel.destroyed || view.destroyed) return;
    if (panel.itemRendererFunction === handler) panel.ItemRendererFunction = previous;
    for (const item of bound) {
      if (item.destroyed) continue;
      if (compactStyle(item.Data)) item.cardui.bmpFace.texture = null;
    }
    if (panel.dataProvider === combined && combined) {
      panel.DataProvider = view.curCardVoArr;
      view.emptyTxt.visible = !view.curCardVoArr.length;
      view.updateSelectState();
    }
  });

  return () => {
    const next = available(registry, view.selectedTabVal === 1);
    if (base === view.curCardVoArr && type === view.selectedTabVal && panel.dataProvider === combined &&
        styles.length === next.length && styles.every((style, i) => style === next[i])) return;
    base = view.curCardVoArr;
    type = view.selectedTabVal;
    styles = next;
    const rows = styles.map(style => {
      const label = (type === 1 && style.backName || style.name || '自定义底图')
        .replace(/黄金 · 常用 135/, '黄金135').replace(/黄金 · 扩展 221/, '黄金221')
        .replace(/大肥鱼卡背 · 鲸浪藏锋/, '鲸浪藏锋').replace(/\s*·\s*/g, '·');
      return { [extra]: style, Type: type, Id: style.id, Title: label.length > 6 ? label.slice(0, 5) + '…' : label };
    });
    combined = base.concat(rows);
    panel.DataProvider = combined;
    view.emptyTxt.visible = !combined.length;
  };
}
