import { compareVersions } from '../shared/version-order.js';

const seenKey = 'backgrounds:framingGuideSeen';
const selector = '[data-sgs-backgrounds] button.bg-tune';

export function supportsBackgroundFraming(version) {
  return !!version && compareVersions(version, '0.2.31') >= 0;
}

// Use the actual panel, including its detached window, rather than copying
// its controls. Only the disclosure can be opened by this shortcut.
export function openBackgroundFraming(shell) {
  const toggle = shell.showPlugin('backgrounds', 'appearance', selector);
  if (!toggle) {
    shell.notify('先选一张自定义图片、视频或横版皮肤，再点名称旁的「微调」。');
    return;
  }
  if (toggle.getAttribute('aria-expanded') === 'false') toggle.click();
  toggle.closest('.bg-framing')?.scrollIntoView?.({ block: 'nearest' });
}

export function installBackgroundGuide({ backgrounds, manager, shell, settings, scope, window: win, suggestions }) {
  let seen = settings.get(seenKey, false), targetId, dismiss, timer, pickerWatch;
  function cancel() {
    win.clearTimeout(timer);
    pickerWatch?.disconnect();
    pickerWatch = targetId = undefined;
    dismiss?.();
    dismiss = undefined;
  }
  function remember() {
    if (seen) return;
    seen = true;
    settings.set(seenKey, true, true);
  }
  function available(id) {
    return !scope.closed && backgrounds.isActive('backgrounds') && id === backgrounds.currentHistoryId &&
      backgrounds.framing && shell.canShowPlugin('backgrounds', 'appearance');
  }
  function offer(id, picked) {
    pickerWatch?.disconnect();
    pickerWatch = undefined;
    if (targetId !== id) return;
    if (!available(id)) return cancel();
    // The modal picker makes the rest of the document inert. Wait for the
    // player to close it instead of closing it or timing out behind it.
    const picker = win.document.querySelector('[data-sgs-toolbox="skin-picker"]:not([data-native-panel])');
    if (picker) {
      pickerWatch = new win.MutationObserver(() => {
        if (!picker.isConnected) offer(id, picked);
      });
      pickerWatch.observe(win.document.body, { childList: true });
      return;
    }
    if (!picked && (seen || !onTable() || !suggestions() || win.document.hidden || shell.shadow.querySelector('.toast'))) return cancel();
    remember();
    const message = picked ? '背景已保存，点击微调位置和大小' : '背景被武将挡住了？点击微调位置和大小';
    dismiss = shell.notify(message, {
      position: 'top',
      onClick() { if (available(id)) openBackgroundFraming(shell); },
    });
  }
  function onTable() {
    const b = backgrounds.binding;
    return b?.applied && !b.global && !b.yielded && !b.settling && !b.scene.currentWeatherWallPaper;
  }
  function changed(reason) {
    const id = backgrounds.currentHistoryId;
    if (targetId && targetId !== id) cancel();
    if (reason === 'framing') remember();
    if (reason === 'framing' || !id || !backgrounds.isActive('backgrounds') || !backgrounds.framing) {
      cancel();
      return;
    }
    const picked = reason === 'picked';
    if (!picked && (seen || targetId || !onTable())) return;
    const version = manager.slots.get('backgrounds')?.module.manifest.version;
    if (!supportsBackgroundFraming(version)) return;
    cancel();
    targetId = id;
    timer = win.setTimeout(() => offer(id, picked), picked ? 0 : 800);
  }
  scope.add(cancel);
  scope.add(backgrounds.subscribe(changed));
  changed();
}
