import { ResourceScope } from '../../core/resources.js';
import { read } from '../../shared/safe-read.js';

const usable = face => face?.CanShow === true && face.Data && Number.isSafeInteger(face.EmojiID)
  && face.EmojiID > 0 && typeof face.CanUse === 'function' && !face.CanUse();

export function createLocalEmoji(ctx) {
  let owner, favorites, catalog, gallery, picker, releaseGallery, releasePicker;
  const faces = new Map();
  const account = () => ctx.native.account().id;
  const reset = () => {
    releaseGallery?.();
    releasePicker?.();
    owner = null;
    faces.clear();
    gallery = picker = catalog = releaseGallery = releasePicker = null;
  };
  ctx.scope.add(reset);

  function play(face, event) {
    event?.stopPropagation?.();
    if (!owner || account() !== owner || !usable(face) || ctx.game.isReplay?.()
      || read(() => ctx.game.getClass('GameContext').IsViewerOrReplay())) return;
    const seat = ctx.game.getSelfSeatUI?.();
    if (!seat || seat.destroyed || seat.IsSelf === false || seat.Seat?.IsSelf !== true
      || seat.otherTopManager?.destroyed || !seat.otherTopManager?.ShowBigFace) return;
    seat.otherTopManager.ShowBigFace(face.EmojiID, seat.SpeechBubbleLocation);
    picker.stopAllAnimation?.();
    picker.visible = false;
  }

  function bindPicker(ui) {
    if (!ui?.visible || !ui.itemPanel || !ui.itemList?.length || !ui.removeItems || !ui.UpdateContent) return;
    if (picker !== ui) {
      releasePicker?.();
      picker = ui;
      const cells = new ResourceScope();
      releasePicker = () => cells.dispose();
      cells.add(() => { if (!ui.destroyed) {
        for (const item of ui.itemList) item.off('click', play, playLocal);
        ui.UpdateContent();
      } });
      cells.patch(ui, 'UpdateContent', original => function (...args) {
        const result = original.apply(this, args);
        populate(this);
        return result;
      });
      // Local items must lose their listener before the client returns them to its pool.
      cells.patch(ui, 'removeItems', original => function (...args) {
        for (const item of this.itemList) item.off('click', play, playLocal);
        return original.apply(this, args);
      });
      populate(ui);
    }
  }
  function playLocal(event) { play(event.currentTarget.Data, event); }

  function populate(ui) {
    const items = ui.itemList, Item = items[0]?.constructor;
    if (!Item || Item === Object || account() !== owner) return;
    const existing = new Set(items.map(item => item.Data?.EmojiID));
    const extra = [...faces.values()].filter(face => usable(face) && !existing.has(face.EmojiID));
    if (!extra.length) return;
    const cols = Math.max(1, Math.floor(ui.width / 38)), left = (ui.width - cols * 38) / 2;
    for (const face of extra) {
      const item = ctx.window.Laya?.Pool?.getItemByClass('BigFaceItem', Item) ?? new Item();
      item.Data = face;
      item.on('click', play, playLocal);
      ui.itemPanel.addChild(item);
      items.push(item);
    }
    items.sort((a,b) => Number(favorites.has(b.Data.EmojiID)) - Number(favorites.has(a.Data.EmojiID)));
    items.forEach((item,i) => item.pos(left + i % cols * 38, Math.floor(i / cols) * 38));
    ui.itemPanel.refresh?.();
  }

  function bindGallery(view) {
    if (gallery === view || !view?.btnPlayer || !view.getBtnState || !view.updateList || !view.clickBtnPlayer) return;
    releaseGallery?.();
    gallery = view;
    const scope = new ResourceScope(), button = view.btnPlayer;
    releaseGallery = () => scope.dispose();
    const local = () => account() === owner && usable(view.crtEmojiData);
    const originalClick = view.clickBtnPlayer;
    function click(...args) {
      if (account() !== owner) return;
      if (!local()) {
        if (faces.has(view.crtEmojiData?.EmojiID) && !view.crtEmojiData.CanUse()) return;
        return originalClick.apply(view, args);
      }
      const id = view.crtEmojiData.EmojiID;
      if (!favorites.delete(id)) favorites.add(id);
      if (view.tabGroup.SelectedValue === 1) view.onClickTabBtn(1);
      else {
        view.crtEmojiItem?.UpdateUI();
        view.updateOftenEmojiTtl();
        view.updateBtn();
      }
      if (picker && !picker.destroyed) picker.UpdateContent();
    }
    button.off('click', view, originalClick);
    button.on('click', view, click);
    scope.add(() => {
      if (view.destroyed) return;
      button.off('click', view, click);
      button.on('click', view, originalClick);
      view.onClickTabBtn(view.tabGroup.SelectedValue);
    });
    scope.patch(view, 'getBtnState', original => function () {
      return local() ? (favorites.has(this.crtEmojiData.EmojiID) ? 2 : 1) : original.call(this);
    });
    scope.patch(view, 'updateOftenEmojiTtl', original => function () {
      original.call(this);
      if (this.lbOftenNum && favorites.size) this.lbOftenNum.text += '  本地 ' + favorites.size;
    });
    let Card;
    function refresh(tab) {
      const list = view.emojiItems;
      if (!list) return;
      Card ||= list[0]?.constructor;
      if (tab === 1 && Card) {
        for (const id of favorites) {
          if (!usable(faces.get(id)) || list.some(item => item.EmojiId === id)) continue;
          const item = new Card();
          item.EmojiId = id;
          view.panel.addChild(item);
          item.pos(28 + list.length % 4 * (item.width + 28), 2 + Math.floor(list.length / 4) * (item.height + 28));
          list.push(item);
        }
        view.panel.UpdateDrawContent();
      }
      for (const item of list) {
        if (!item.emojiData) item.updateData?.();
        const face = item.emojiData;
        if (!usable(face)) continue;
        faces.set(face.EmojiID, face);
        // These cards are destroyed by EmojiSetView.clearList on each tab switch.
        Object.defineProperty(item, 'Locked', { configurable: true, get: () => false });
        item.updateIsInUse = function () { this.bInUse = favorites.has(this.EmojiId); };
        item.UpdateUI();
      }
    }
    scope.patch(view, 'updateList', original => function (tab) {
      original.call(this, tab);
      refresh(tab);
    });
    refresh(view.tabGroup.SelectedValue);
    view.updateOftenEmojiTtl();
    view.updateBtn();
  }

  function tick(hosts) {
    if (owner !== account()) {
      reset();
      owner = account();
      favorites = new Set();
    }
    if (!owner) return;
    if (picker?.destroyed) { releasePicker(); picker = releasePicker = null; }
    if (gallery?.destroyed) { releaseGallery(); gallery = releaseGallery = null; }
    // The native client schedules LoadCommonEmojis three seconds after catalogue initialization.
    if (!catalog) {
      const timers = ctx.window.Laya?.timer?._handlers;
      catalog = timers?.find?.(h => h?.caller?.LoadCommonEmojis && h.method === h.caller.LoadCommonEmojis)?.caller;
      if (catalog) {
        for (const face of catalog.BigFaceList || []) if (usable(face)) faces.set(face.EmojiID, face);
        if (picker?.visible) picker.UpdateContent();
      }
    }
    for (const host of hosts) {
      if (!host || host.destroyed) continue;
      if (host.emojiItems && host.tabGroup && host.updateOftenEmojiTtl && host.displayedInStage !== false && host.visible !== false) bindGallery(host);
      if (host.bigFaceUI && !host.bigFaceUI.destroyed && ctx.game.getSelfSeatUI?.()?.Seat?.IsSelf) bindPicker(host.bigFaceUI);
    }
  }
  return { tick, reset };
}
