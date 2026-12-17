import { OL_ROOT, OL_FILES } from './ol-assets.js';

const names = new Map([[74002, '未和谐水殿香来*曹金玉'], [75201, '未和谐浮瓜沉李*界夏侯氏']]);
const variants = new WeakMap();

export function markOlCard(card) {
  card.SetSkinNotGray?.();
  if (card.skinNum) card.skinNum.visible = false;
  if (card.numFlagTet) card.numFlagTet.visible = false;
  const label = card.nameTxt;
  if (!label) return;
  label.text = '未和谐';
  // Native nameTxt is a vertically centered full-height text box. Use
  // the same offset as the classic general card, not the quantity sprite.
  label.posInteger((card.width - label.textWidth) >> 1, 73);
  label.visible = true;
}

export function warmOlPortrait(laya, general) {
  for (const id of names.keys()) {
    if (Math.floor(id / 100) !== Number(general)) continue;
    const url = OL_ROOT + id + '/static/portrait.png';
    if (!laya.loader?.getRes?.(url)) laya.loader?.load?.(url, null, null, laya.Loader.IMAGE);
  }
}

// Only the picker and local preferences see the extra ID. Keep the real skin
// ID for native Spine placement, sound, effects and all general/seat models.
export function olVariant(base) {
  const id = Number(base?.skinID);
  if (!names.has(id) || Number(base.generalID) !== Math.floor(id / 100) || base.olOriginal) return;
  if (variants.has(base)) return variants.get(base);
  const root = OL_ROOT + id;
  const seat = root + '/static/seat.png', portrait = root + '/static/portrait.png';
  const full = () => root + '/static/full.png';
  const visual = Object.create(base, {
    olOriginal: { value: id }, skinname: { value: names.get(id) },
    SkinSeatUrl: { value: seat }, SkinSeatUrlJueXing: { value: () => seat },
    // Seat effects also read the window and tip fields. Keep the framed
    // thumbnail on the catalogue object only.
    SkinUrlInWindow: { value: seat }, SkinUrlInTip: { value: seat },
    SkinBigUrl: { value: full }, SkinMaxUrl: { value: full },
    DynamicSkinBigSkeletonUrlNew: { value: () => root + '/dynamic' },
  });
  const localId = 900000000 + id;
  const vo = Object.create(visual, {
    olVisual: { value: visual },
    SkinUrlInWindow: { value: portrait },
    skinID: { value: localId }, BaseInfo: { value: null }, UpdateInfo: { value: null },
    ComfromGoodsInfo: { value: null }, IsInComposeTime: { value: false },
    SeatAnimateUrl: { get: () => base.SeatAnimateUrl },
    canUpdateDynamic: { value: () => true },
    skinlevel1: { value: () => base.skinlevel1() },
  });
  const option = { id: localId, vo, visual, variant: id, name: vo.skinname, owned: false, dynamic: true };
  variants.set(base, option);
  return option;
}

export function olRows(rows) {
  const result = [];
  for (const row of rows) {
    result.push(row);
    const option = !row.isGeneral && olVariant(row.skinBaseVo);
    if (option) result.push(Object.create(row, { skinBaseVo: { value: option.vo } }));
  }
  return result;
}

export function bindOlRenderer(scope, avatar, id) {
  if (typeof avatar.loadStatic !== 'function') throw new Error('当前头像暂不支持此款皮肤。');
  return scope.patch(avatar, 'loadStatic', original => function (vo, ...args) {
    const option = this === avatar && Number(vo?.skinID) === id && olVariant(vo);
    if (option) this.skinBaseVO = vo = option.visual;
    return Reflect.apply(original, this, [vo, ...args]);
  });
}

// Laya also routes individual members of an atlas load through this instance.
// Cache under the original URL so native Spine can resolve relative page names.
export function bindOlAssets(ctx, laya) {
  const loader = laya?.loader;
  if (!loader?.load || !laya.Loader?.cacheRes || !ctx.skinWindows?.loadArt) return;
  const pending = new Map();
  const win = ctx.window;
  async function prepare(url, source, file, type) {
    const bytes = await ctx.skinWindows.loadArt(source, file.sha256, file.bytes);
    if (bytes.byteLength !== file.bytes || ctx.scope.signal.aborted) throw new Error('皮肤资源读取未完成。');
    let data;
    if (source.endsWith('.png')) {
      const src = win.URL.createObjectURL(new win.Blob([bytes], { type: 'image/png' }));
      try {
        data = await new Promise(resolve => loader.load(src, laya.Handler.create(null, resolve), null, laya.Loader.IMAGE, 1, false));
        if (!data) throw new Error('皮肤图片解码失败。');
        data.url = url;
      } finally { win.URL.revokeObjectURL(src); }
    } else {
      data = new win.TextDecoder().decode(bytes);
      if (type === laya.Loader.JSON) data = JSON.parse(data);
    }
    if (!ctx.scope.signal.aborted && !loader.getRes(url)) laya.Loader.cacheRes(url, data);
  }
  let warned = false;
  return ctx.scope.patch(loader, 'load', original => function (url, ...args) {
    if (typeof url !== 'string' || !url.startsWith(OL_ROOT)) return Reflect.apply(original, this, [url, ...args]);
    // Some PC renderers request compressed pages. Only PNGs were archived.
    const source = url.replace(/\.(?:dds|ktx)$/, '.png');
    const file = OL_FILES.get(source.slice(OL_ROOT.length));
    if (!file || loader.getRes(url)) return Reflect.apply(original, this, [url, ...args]);
    if (!pending.has(url)) pending.set(url, prepare(url, source, file, args[2]).finally(() => pending.delete(url)));
    pending.get(url).then(() => {
      if (!ctx.scope.signal.aborted) Reflect.apply(original, this, [url, ...args]);
    }, error => {
      if (ctx.scope.signal.aborted) return;
      if (!warned) {
        warned = true;
        ctx.notify?.('OL 皮肤素材加载失败，请检查 GitHub 网络后重试。');
        win.console?.warn('OL 皮肤素材', error);
      }
      args[0]?.runWith(null);
    });
    return this;
  });
}
