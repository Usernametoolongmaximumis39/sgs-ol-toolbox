// Kept self-contained for injection into the page realm by both clients.
export function switchToClassic(win, officialEntry, partnerEntry, trace) {
  if (win.top !== win.self || win.location.hostname !== 'web.sanguosha.com' ||
      !win.location.pathname?.startsWith('/220/miniGame/')) return;
  const cooldownKey = 'sgstoolbox:native-classic-cooldown-until';
  const cooldown = 5 * 60_000;
  const promptTime = 900;
  const coolingDown = () => Number.parseInt(win.localStorage.getItem(cooldownKey), 10) > Date.now();
  const installed = Symbol.for('sgs.ol.toolbox.native-classic-switch');
  if (win[installed]) return;
  try { if (coolingDown()) return; }
  catch (_) { return; }
  win[installed] = true;

  // Reconnects may enter a live table directly. Wait for a normal lobby and
  // for the native system preferences to finish loading before saving them.
  const lobbyScenes = new Set(['ModeScene', 'HallScene', 'ActivityModeScene', 'MatchServerScene']);
  let interval, switchTimer, stopSave, otherSettings;
  function lobby() {
    const layer = win.Laya?.stage?.getChildByName?.('SceneLayer');
    const scene = layer?.numChildren > 0 ? layer.getChildAt(layer.numChildren - 1) : null;
    if (lobbyScenes.has(scene?.SceneName) && scene.visible !== false && scene.initialized !== false) return { layer, scene };
  }
  function saveAndEnter(entry, scene, dispatcher) {
    const { systemSets, constructor: { PC_WEB_CLASSIC_TYPE: classic } } = otherSettings;
    if (systemSets.PcWebType === classic) {
      win.location.replace(entry);
      return true;
    }
    const requests = win.Laya.HttpRequest?.prototype;
    const send = requests?.send;
    if (typeof send !== 'function') return false;
    let request, saveTimer;
    function stop() {
      win.clearTimeout(saveTimer);
      request?.removeEventListener('loadend', onSave);
      stopSave = undefined;
    }
    function finish(saved) {
      stop();
      if (lobby()?.scene !== scene) return;
      if (saved) win.location.replace(entry);
      else dispatcher.ShowTextPrompt('未能保存经典版设置，请重新登录后重试');
    }
    function onSave() {
      finish(request.status >= 200 && request.status < 300);
    }
    // The native setting sends this request synchronously, but the response
    // must finish before leaving the page. Observe only this invocation.
    requests.send = function (url, data, method) {
      if (!request && method === 'post' && new win.URL(url, win.location.href).pathname === '/sgs_ccon' &&
          this.http?.addEventListener) {
        request = this.http;
        request.addEventListener('loadend', onSave, { once: true });
      }
      return Reflect.apply(send, this, arguments);
    };
    try { systemSets.PcWebType = classic; }
    finally { requests.send = send; }
    if (!request) return false;
    stopSave = stop;
    saveTimer = win.setTimeout(() => finish(false), 6000);
    return true;
  }
  function check() {
    if (!win.GameContext?.IsLayaMobilePcWeb) return;
    const ready = lobby();
    const dispatcher = ready?.layer.ged;
    if (typeof dispatcher?.ShowTextPrompt !== 'function') return;
    try {
      if (coolingDown()) {
        win.clearInterval(interval);
        return;
      }
      if (!otherSettings) {
        // The native other-settings panel can be created without opening
        // the settings window. Its existing confirmation method owns logout.
        const settings = win.Laya.ClassUtils?.getClass?.('GameSettingWindow')?.prototype;
        otherSettings = settings?.createDetailView?.(2)?.otherSettingBlock;
      }
      if (typeof otherSettings?.applyPcWebType !== 'function' ||
          !otherSettings.canShowPcWebChange?.() ||
          ![0, 1].includes(otherSettings.systemSets?.initialValues?.pcWebType) ||
          otherSettings.constructor?.PC_WEB_CLASSIC_TYPE !== 1) return;
      // Keep the cooldown across the native logout, login and client restart.
      const reservation = `${Date.now() + cooldown + promptTime}:${win.crypto.getRandomValues(new Uint32Array(2)).join('-')}`;
      win.localStorage.setItem(cooldownKey, reservation);
      win.clearInterval(interval);
      dispatcher.ShowTextPrompt('已自动切换为经典版（可游玩三国斗地主）');
      switchTimer = win.setTimeout(() => {
        try {
          if (lobby()?.scene !== ready.scene || !otherSettings.canShowPcWebChange() ||
              win.localStorage.getItem(cooldownKey) !== reservation) return;
          win.localStorage.setItem(cooldownKey, String(Date.now() + cooldown));
          trace?.(win, 'lobby');
          const channel = win.ChannelUtils;
          const entry = channel?.CurPlatformName === 'CHANNEL_YOKA' ? officialEntry
            : channel?.Is4399WD ? partnerEntry : null;
          if (!entry || !saveAndEnter(entry, ready.scene, dispatcher)) {
            otherSettings.applyPcWebType(otherSettings.constructor.PC_WEB_CLASSIC_TYPE);
          }
        } catch (_) { /* Leave the native page usable if the switch fails. */ }
      }, promptTime);
    } catch (_) { /* Leave the native page usable if the switch is unavailable. */ }
  }
  interval = win.setInterval(check, 250);
  win.addEventListener('pagehide', () => {
    win.clearInterval(interval);
    win.clearTimeout(switchTimer);
    stopSave?.();
  }, { once: true });
  check();
}
