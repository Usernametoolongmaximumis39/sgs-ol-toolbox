'use strict';

function mountAccounts(mountLocalSyncPanel, mountGithubQuality, mountSeckillSchedule, pageTab, mountStartPage) {
  const request = window.__SGS_TOOLBOX_CHANNEL__;
  const primary = document.getElementById('wb');
  if (typeof request !== 'function' || !primary || document.getElementById('sgs-game-tabs')) return;
  const viewTemplate = primary.cloneNode(false);
  for (const attribute of ['id', 'src', 'partition']) viewTemplate.removeAttribute(attribute);
  const viewAnchor = document.createComment('游戏标签页');
  primary.before(viewAnchor);
  const managedWindow = pageTab !== undefined;
  const keepPrimary = !managedWindow || pageTab === 'primary';
  if (keepPrimary) primary.dataset.sgsGameTab = 'primary';
  else {
    // Electron 10 creates the guest asynchronously. Keep the stock element
    // connected until will-attach-webview has rejected and destroyed its guest.
    primary.removeAttribute('id');
    primary.style.setProperty('display', 'none', 'important');
    primary.addEventListener('destroyed', () => primary.remove(), { once: true });
  }
  for (const suffix of ['', '-menu', '-toast', '-style', '-script']) {
    document.getElementById('sgs-toolbox-channel' + suffix)?.remove();
  }
  const style = document.createElement('style');
  style.textContent = `
    #sgs-game-tabs {
      position:fixed; top:0; left:106px; right:71px; height:30px; z-index:100008; box-sizing:border-box;
      display:flex; align-items:center; gap:5px; padding:0 4px;
    }
    #sgs-window-tools {
      position:fixed; right:12px; bottom:0; height:50px; z-index:100009;
      display:flex; align-items:center; gap:6px; -webkit-app-region:no-drag;
    }
    .sgs-microclient-controls {
      color:#e7d7b7; font:12px/1.4 "Microsoft YaHei","PingFang SC",sans-serif;
    }
    .sgs-microclient-controls *, .sgs-microclient-controls *::before { box-sizing:border-box }
    .sgs-microclient-controls [hidden], html[data-sgs-game-fullscreen] .sgs-microclient-controls { display:none !important }
    webview[data-sgs-game-tab] { top:30px !important; background:#171410; z-index:0 }
    webview[data-sgs-game-tab][aria-hidden=true] { pointer-events:none }
    webview[data-sgs-game-tab][aria-hidden=true][data-sgs-transition-source] { z-index:1 }
    webview[data-sgs-game-tab][aria-hidden=false] { z-index:2 }
    html[data-sgs-game-fullscreen] webview[data-sgs-game-tab] { top:0 !important; bottom:0 !important }
    html[data-sgs-game-tabs] #eBottomDiv {
      max-width:max(0px, calc(100% - var(--sgs-footer-reserved, 0px))); box-sizing:border-box;
      padding-right:10px; white-space:nowrap; overflow-x:auto; overflow-y:hidden;
    }
    html[data-sgs-game-tabs] #eBottomDiv::-webkit-scrollbar { height:4px }
    html[data-sgs-game-tabs] #eBottomDiv::-webkit-scrollbar-thumb { background:#6b5333; border-radius:4px }
    html[data-sgs-footer-collapse~=native] #eBottomDiv > [data-sgs-stock-footer-control],
    html[data-sgs-footer-collapse~=guide] #sgs-room-shortcuts,
    html[data-sgs-footer-collapse~=github] #sgs-microclient-github { display:none }
    #sgs-room-roster { display:inline-flex; align-items:center; gap:7px; height:44px; margin-left:24px; vertical-align:top; white-space:nowrap }
    html[data-sgs-footer-collapse~=native] #sgs-room-roster { margin-left:10px }
    #sgs-room-roster[hidden] { display:none }
    #sgs-room-roster:focus-visible { outline:1px solid #e6bf7a; outline-offset:-1px; border-radius:6px }
    .sgs-room-member { display:inline-flex; align-items:center; gap:6px; flex:none; padding:3px 8px; border:1px solid #483c2b;
      border-radius:6px; background:#26211b; color:#c9bfae; line-height:1.4 }
    .sgs-room-member[data-active] { border-color:#856b43; background:#33291d }
    .sgs-room-member strong, .sgs-room-member span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
    .sgs-room-member strong { max-width:14em; color:#ecd5a6; font-weight:600 }
    .sgs-room-member .sgs-room-name { max-width:10em }
    .sgs-room-member .sgs-room-role { color:#d1ad71; font-size:10px }
    .sgs-microclient-controls button, .sgs-microclient-controls input {
      color:inherit; font:inherit; -webkit-app-region:no-drag;
    }
    .sgs-microclient-controls button {
      display:inline-flex; align-items:center; justify-content:center; gap:5px;
      height:26px; min-width:26px; padding:0 7px; white-space:nowrap; border:1px solid transparent;
      background:transparent; border-radius:6px; cursor:pointer;
    }
    .sgs-microclient-controls button:hover:not(:disabled), .sgs-microclient-controls button[aria-expanded=true] { background:#3c3021; color:#ffebbe }
    .sgs-microclient-controls button:focus-visible, .sgs-microclient-controls input:focus-visible { outline:2px solid #e0b96f; outline-offset:-2px }
    .sgs-microclient-controls button:disabled { cursor:default; opacity:.55 }
    #sgs-game-tabs svg { width:15px; height:15px; flex:none }
    #sgs-window-tools > button[data-control] {
      width:26px; height:24px; padding:0; border:1px solid #554831; border-radius:12px;
      background:linear-gradient(#352b1e,#1a1712);
    }
    #sgs-window-tools > button[data-control]:hover, #sgs-window-tools > button[data-control][aria-expanded=true] {
      background:#3c3021; border-color:#947241; color:#ffebbe;
    }
    #sgs-window-tools > button[data-control] svg { width:16px; height:16px; flex:none }
    #sgs-room-shortcuts { flex:none; display:grid; grid-template-columns:max-content max-content; gap:2px 12px;
      color:#cfc0a4; font-size:11px; padding:0 4px }
    #sgs-room-shortcuts > span { display:inline-flex; align-items:baseline; gap:5px; white-space:nowrap }
    #sgs-room-shortcuts kbd { font:600 11px/1.25 "Microsoft YaHei",sans-serif; color:#f3d79d }
    #sgs-window-tools [data-sync-icon] { display:none }
    #sgs-window-tools [data-sync-state=off] [data-sync-icon=off] { display:inline; color:#b9a789 }
    #sgs-window-tools [data-sync-state=unbound] [data-sync-icon=unbound] { display:inline; color:#f0c67e }
    #sgs-window-tools [data-sync-state=active] [data-sync-icon=active] { display:inline; color:#b2d4b1 }
    #sgs-game-tabs [role=tablist] { display:flex; flex:0 1 auto; gap:4px; min-width:0; align-items:center; overflow-x:auto; scrollbar-width:none; -webkit-app-region:no-drag }
    #sgs-game-tabs [role=tablist]::-webkit-scrollbar { display:none }
    #sgs-game-tabs .sgs-game-tab {
      flex:0 0 auto; display:flex; width:clamp(148px,19vw,184px); min-width:0; align-items:center; overflow:hidden;
      position:relative; border:1px solid #4b3c2b; border-radius:7px; background:#211d17; user-select:none;
    }
    #sgs-game-tabs .sgs-game-tab[data-dragging] { opacity:.55 }
    #sgs-game-tabs .sgs-game-tab[data-drop]::after, #sgs-game-tabs .sgs-game-tab[data-dock-side]::after {
      content:""; position:absolute; top:3px; bottom:3px; width:2px; border-radius:2px; background:#ebc982; pointer-events:none;
    }
    #sgs-game-tabs .sgs-game-tab[data-drop=before]::after, #sgs-game-tabs .sgs-game-tab[data-dock-side=before]::after { left:1px }
    #sgs-game-tabs .sgs-game-tab[data-drop=after]::after, #sgs-game-tabs .sgs-game-tab[data-dock-side=after]::after { right:1px }
    #sgs-game-tabs[data-dock-empty] [data-control=create] { border-color:#ebc982; background:#47351f }
    #sgs-game-tabs .sgs-game-tab[data-active=true] { border-color:#937246; background:#3b2e1d; box-shadow:inset 0 1px #f8cb7723 }
    #sgs-game-tabs [role=tab] { flex:1; min-width:0; justify-content:flex-start; gap:6px; padding:0 7px }
    #sgs-game-tabs .sgs-game-tab[data-active=true] [role=tab] { color:#ffe3a5 }
    #sgs-game-tabs .sgs-game-tab button:focus { outline:1px solid #dcb777; outline-offset:-2px }
    #sgs-game-tabs .sgs-tab-label { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
    #sgs-game-tabs .sgs-tab-channel { flex:none; color:#cbb58d; font-size:10px }
    #sgs-game-tabs .sgs-tab-close, #sgs-game-tabs .sgs-tab-reload { flex:none; padding:0; width:22px; min-width:22px; color:#c7b69b }
    #sgs-game-tabs .sgs-tab-reload { color:#e4c995 }
    #sgs-game-tabs .sgs-tab-reload svg { width:14px }
    #sgs-game-tabs .sgs-tab-close svg { width:12px }
    #sgs-game-tabs > button { flex:none }
    #sgs-game-tabs [data-control=accounts] { margin-left:auto }
    #sgs-game-tabs [data-control=merge] { color:#f3d79e; border-color:#665033; background:#30251a }
    #sgs-game-tabs[data-drag-window] .sgs-game-tab[data-dragging] { border-color:#ebc982; opacity:.85 }
    .sgs-tab-drag-surface { position:fixed; z-index:100010; top:30px; right:0; bottom:0; left:0; cursor:grabbing; -webkit-app-region:no-drag }
    .sgs-game-blank {
      position:absolute; top:30px; right:0; bottom:50px; left:0;
      display:grid; place-content:center; justify-items:center; gap:10px;
      background:radial-gradient(ellipse at center,#2b241c,#1a1713 66%); user-select:none;
    }
    .sgs-game-blank[hidden] { display:none }
    .sgs-game-blank strong { font-size:15px; font-weight:600 }
    .sgs-game-blank button { min-height:30px; border-color:#846842; background:#3c2e1e; color:#ffe2a6 }
    #sgs-window-core { display:flex; align-items:center; gap:4px }
    #sgs-window-tools #sgs-window-core:empty { display:none }
    #sgs-window-tools[data-settings-open] #sgs-toolbox-core-toast { visibility:hidden }
    .sgs-microclient-controls .sgs-tab-panel {
      position:absolute; max-height:calc(100vh - 48px); overflow:auto;
      width:min(320px, calc(100vw - 18px)); padding:8px; border:1px solid #6b5333;
      border-radius:9px; background:linear-gradient(#2c251c,#1c1915); box-shadow:0 9px 26px #000a;
      -webkit-app-region:no-drag;
    }
    #sgs-game-tabs .sgs-tab-panel { top:30px }
    #sgs-window-tools .sgs-tab-panel { right:0; bottom:50px; max-height:calc(100vh - 82px) }
    #sgs-game-tabs [data-panel=create] { left:9px; width:min(275px, calc(100vw - 18px)) }
    #sgs-game-tabs [data-panel=accounts] { right:0 }
    .sgs-microclient-controls .sgs-tab-heading { display:block; padding:3px 4px 7px; color:#f3e0b4; font-weight:600 }
    #sgs-game-tabs .sgs-tab-choices { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:5px }
    #sgs-game-tabs .sgs-tab-choices button { background:#3a2d1d; border-color:#6a5234; height:30px; white-space:nowrap }
    #sgs-game-tabs .sgs-tab-choices button:hover, #sgs-game-tabs .sgs-tab-choices button:focus-visible { background:#51402a; border-color:#b69359 }
    #sgs-game-tabs .sgs-account-groups { display:grid; gap:8px }
    #sgs-game-tabs .sgs-account-group + .sgs-account-group { border-top:1px solid #483a28; padding-top:7px }
    #sgs-game-tabs .sgs-account-rows { display:grid; gap:3px }
    #sgs-game-tabs .sgs-account-row { display:grid; grid-template-columns:minmax(0,1fr) 29px 29px; align-items:center; gap:3px }
    #sgs-game-tabs .sgs-account-row button:first-child { justify-content:flex-start }
    #sgs-game-tabs .sgs-account-display { padding:0 8px; line-height:26px }
    #sgs-game-tabs .sgs-account-row button { min-width:0 }
    #sgs-game-tabs .sgs-account-open { margin-left:auto; color:#d3b172; font-size:11px; flex:none }
    #sgs-game-tabs .sgs-account-shortcuts { display:flex; justify-content:space-between; gap:5px; margin-bottom:6px }
    #sgs-game-tabs .sgs-account-shortcuts button { border-color:#684f32; color:#f1dbab }
    #sgs-game-tabs .sgs-account-confirm { grid-column:1/-1; display:flex; align-items:center; gap:4px;
      padding:6px; border-radius:5px; background:#39231e; color:#ffc5af; flex-wrap:wrap }
    #sgs-game-tabs .sgs-account-confirm button { color:#ffd4b6; border-color:#965844 }
    #sgs-game-tabs .sgs-account-row button[aria-label^="删除"] { color:#e1a79a }
    #sgs-game-tabs .sgs-account-editor { display:flex; gap:4px; grid-column:1 / -1; padding:4px 0 }
    #sgs-game-tabs .sgs-account-editor input {
      flex:1 1 auto; min-width:0; border:1px solid #8e7248; border-radius:6px; background:#17130e; padding:3px 6px;
    }
    #sgs-game-tabs .sgs-account-editor button[type=submit] { color:#ffe5aa; background:#503c23 }
    #sgs-game-tabs .sgs-tab-message { display:block; color:#d2bea0; padding:4px; overflow-wrap:anywhere }
    #sgs-game-tabs .sgs-tab-status {
      position:absolute; top:30px; right:0; max-width:calc(100vw - 18px); width:max-content;
      padding:5px 9px; border:1px solid #6b5333; border-radius:7px; background:#2b2319;
      color:#f1ddb1; box-shadow:0 6px 16px #0008; overflow-wrap:anywhere; pointer-events:none;
    }
    #sgs-game-tabs .sgs-tab-status button { margin-left:4px; color:#ffe0a3; pointer-events:auto }
    #sgs-window-tools .sgs-startup-options {
      display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:4px;
    }
    #sgs-window-tools [data-startup-presets] {
      margin-top:7px; padding-top:7px; border-top:1px solid #483a28; max-height:min(50vh, 240px);
      overflow:auto; padding-right:3px;
    }
    #sgs-window-tools [data-startup-presets]::-webkit-scrollbar { width:6px }
    #sgs-window-tools [data-startup-presets]::-webkit-scrollbar-thumb { border-radius:4px; background:#6b5333 }
    #sgs-window-tools [data-startup-presets]::-webkit-scrollbar-thumb:hover { background:#947241 }
    #sgs-window-tools .sgs-startup-options button {
      height:29px; border-color:#51432d; font-variant-numeric:tabular-nums;
    }
    #sgs-window-tools .sgs-startup-options button[aria-pressed=true] {
      color:#ffe4a6; border-color:#947241; background:#4a3620;
    }
    #sgs-window-tools [data-startup-status] { display:block; margin-top:6px; padding:2px 4px; color:#cbb797; overflow-wrap:anywhere }
    #sgs-window-tools [data-startup-status][data-error] { color:#f2ab9e }
    #sgs-window-tools .sgs-sound-options {
      display:grid; padding:2px; background:#1b1712; border:1px solid #493c2a; border-radius:7px;
    }
    #sgs-window-tools .sgs-sound-options button {
      position:relative; justify-content:flex-start; height:auto; min-height:29px; padding:4px 9px;
      text-align:left; white-space:normal;
    }
    #sgs-window-tools .sgs-sound-options button[aria-pressed=true] {
      color:#ffe4a6; background:linear-gradient(90deg,#46341f,#2d2419); font-weight:600;
    }
    #sgs-window-tools .sgs-sound-options button[aria-pressed=true]::before {
      content:""; position:absolute; left:2px; top:6px; bottom:6px; width:2px; border-radius:2px; background:#d9b86c;
    }
    #sgs-window-tools [data-sound-status] { display:block; padding:6px 4px 0; overflow-wrap:anywhere }
    #sgs-window-tools [data-sound-status][data-error] { color:#f2ab9e }
    #sgs-window-tools [data-panel=settings] { width:min(390px, calc(100vw - 18px)); padding:10px }
    #sgs-window-tools [data-panel=settings]::-webkit-scrollbar,
    #sgs-window-tools [data-panel=settings] *::-webkit-scrollbar { width:6px }
    #sgs-window-tools [data-panel=settings]::-webkit-scrollbar-thumb,
    #sgs-window-tools [data-panel=settings] *::-webkit-scrollbar-thumb { border-radius:4px; background:#6b5333 }
    #sgs-window-tools [data-panel=settings]::-webkit-scrollbar-thumb:hover,
    #sgs-window-tools [data-panel=settings] *::-webkit-scrollbar-thumb:hover { background:#947241 }
    #sgs-window-tools .sgs-setting-sections { display:grid; grid-template-columns:repeat(4,minmax(0,1fr));
      padding:2px; gap:2px; border:1px solid #50402b; border-radius:7px; background:#1a1611; margin-bottom:9px }
    #sgs-window-tools .sgs-setting-sections button { padding:0 3px }
    #sgs-window-tools .sgs-setting-sections button[aria-pressed=true] { color:#ffe1a0; background:#49351e; font-weight:600 }
    #sgs-window-tools [data-panel=seckill] { display:grid; gap:7px; min-width:0 }
    #sgs-window-tools [data-panel=seckill] small { color:#c6b597; overflow-wrap:anywhere }
    #sgs-window-tools .sgs-schedule-heading { display:flex; align-items:center; justify-content:space-between; gap:6px; color:#f3e0b4 }
    #sgs-window-tools .sgs-schedule-heading button { border-color:#574630; height:24px }
    #sgs-window-tools .sgs-schedule-field { display:grid; gap:3px; color:#d6c3a4 }
    #sgs-window-tools .sgs-schedule-field select { width:100%; min-width:0; min-height:30px; padding:4px 25px 4px 8px;
      appearance:none; color:#f0ddba; border:1px solid #604b32; border-radius:6px; font:inherit;
      background:linear-gradient(45deg,transparent 50%,#d7b779 50%) right 12px center/5px 5px no-repeat,
        linear-gradient(135deg,#d7b779 50%,transparent 50%) right 7px center/5px 5px no-repeat,#1c1711 }
    #sgs-window-tools .sgs-schedule-field select:focus-visible { outline:2px solid #e0b96f; outline-offset:-2px }
    #sgs-window-tools .sgs-schedule-accounts { display:grid; grid-template-columns:minmax(0,1fr); gap:3px; max-height:130px; overflow:auto }
    #sgs-window-tools .sgs-schedule-accounts button { display:grid; grid-template-columns:minmax(0,1fr) auto 2em;
      border:1px solid #473926; height:27px; text-align:left; border-radius:5px; width:100% }
    #sgs-window-tools .sgs-schedule-accounts button[aria-pressed=true] { border-left:2px solid #d6ad62; background:#43321e; color:#ffe6ad }
    #sgs-window-tools .sgs-schedule-accounts button span { overflow:hidden; text-overflow:ellipsis }
    #sgs-window-tools .sgs-schedule-book { justify-self:end; color:#ffe5aa; border-color:#987545; background:#4b361c }
    #sgs-window-tools [data-panel=seckill] [data-notice]:empty { display:none }
    #sgs-window-tools [data-panel=seckill] [data-notice][data-error] { color:#f2ab9e; overflow-wrap:anywhere }
    #sgs-window-tools [data-custom-size] { display:flex; flex-wrap:wrap; align-items:center; gap:6px; color:#d6c4a6 }
    #sgs-window-tools [data-custom-size] input { min-width:44px; width:56px; flex:1; font:inherit; color:#f5e1bc; background:#161514; border:1px solid #665138; border-radius:5px; padding:6px; text-align:center }
    #sgs-window-tools [data-custom-size] input:focus { outline:1px solid #ddb373 }
    #sgs-window-tools .sgs-schedule-history { max-height:215px; overflow:auto; border-top:1px solid #4f3e2b; padding-top:3px }
    #sgs-window-tools .sgs-schedule-job { display:flex; align-items:center; gap:6px; padding:6px 0; border-bottom:1px solid #3e3122 }
    #sgs-window-tools .sgs-schedule-job > div { flex:1; min-width:0; overflow-wrap:anywhere }
    #sgs-window-tools .sgs-schedule-job strong, #sgs-window-tools .sgs-schedule-job small { display:block }
    #sgs-window-tools .sgs-schedule-job [data-job-status=success] { color:#b3d3aa }
    #sgs-window-tools .sgs-schedule-job [data-job-status$=failed], #sgs-window-tools .sgs-schedule-job [data-job-status=unconfirmed] { color:#f2ab9e }
    @media(max-width:560px) {
      html[data-sgs-game-tabs] #topDiv #WDVerSion { display:none }
      #sgs-game-tabs { left:33px; gap:3px }
      #sgs-game-tabs .sgs-game-tab { max-width:calc(100vw - 224px) }
      #sgs-game-tabs [data-control=accounts] span { display:none }
      #sgs-game-tabs [data-panel=accounts], #sgs-game-tabs .sgs-tab-status { position:fixed; right:8px }
      #sgs-window-tools { right:8px }
    }
    @media(max-width:350px) {
      html[data-sgs-game-tabs] #topDiv img[src$="smallicon.png"] { display:none }
      #sgs-game-tabs { left:0; right:68px }
      #sgs-game-tabs .sgs-game-tab { max-width:calc(100vw - 164px) }
      #sgs-game-tabs .sgs-tab-channel { display:none }
      #sgs-game-tabs [role=tab] { padding:0 3px }
      #sgs-game-tabs [data-panel=create] { left:8px }
      #sgs-game-tabs > [data-control] { width:26px; padding:0 }
      #sgs-window-tools { gap:4px }
      #sgs-window-tools .sgs-setting-sections { grid-template-columns:repeat(2,minmax(0,1fr)) }
    }
  `;
  document.head.append(style);
  document.documentElement.setAttribute('data-sgs-game-tabs', '');
  const bar = document.createElement('section');
  bar.id = 'sgs-game-tabs';
  bar.className = 'sgs-microclient-controls';
  bar.setAttribute('aria-label', '微端账号标签');
  bar.innerHTML = `
    <div role="tablist" aria-label="已打开的游戏标签"></div>
    <button type="button" data-control="create" aria-controls="sgs-game-tab-create" aria-expanded="false" aria-label="新建游戏标签" title="新建游戏标签"></button>
    <button type="button" data-control="home" aria-pressed="false" aria-label="打开起始页" title="起始页（渠道启动与恢复登录）"></button>
    <button type="button" data-control="merge" aria-label="合并回主窗口" title="合并回主窗口" hidden></button>
    <button type="button" data-control="accounts" aria-controls="sgs-game-tab-accounts" aria-expanded="false" aria-label="管理已保存的账号" title="管理已保存的账号"></button>
    <section id="sgs-game-tab-create" class="sgs-tab-panel" data-panel="create" aria-label="新建或重新打开游戏标签" hidden>
      <strong class="sgs-tab-heading">新建游戏标签</strong><div class="sgs-tab-choices"></div>
    </section>
    <section id="sgs-game-tab-accounts" class="sgs-tab-panel" data-panel="accounts" aria-label="已保存的账号" hidden>
      <div class="sgs-account-shortcuts" hidden>
        <button type="button" data-account-manage>全部账号</button><button type="button" data-account-add>添加密码</button>
      </div>
      <div class="sgs-account-groups"><span class="sgs-tab-message">正在读取账号…</span></div>
    </section>
    <div class="sgs-tab-status" hidden><span role="status"></span><button type="button" hidden>命名</button></div>
  `;
  const windowTools = document.createElement('section');
  windowTools.id = 'sgs-window-tools';
  windowTools.className = 'sgs-microclient-controls';
  windowTools.setAttribute('aria-label', '微端工具栏');
  windowTools.innerHTML = `
    <button type="button" data-control="settings" aria-controls="sgs-game-window-settings" aria-expanded="false" aria-label="微端设置" title="微端设置"></button>
    <button type="button" data-control="sync" data-sync-state="off" aria-controls="sgs-microclient-sync" aria-expanded="false" aria-label="私有同步服务器，未启用" title="私有同步服务器 · 未启用" hidden></button>
    <div id="sgs-window-core"></div>
    <section id="sgs-game-window-settings" class="sgs-tab-panel" data-panel="settings" aria-label="微端设置" hidden>
      <div class="sgs-setting-sections" role="group" aria-label="设置分类">
        <button type="button" data-control="seckill" aria-controls="sgs-game-window-seckill" aria-pressed="true">定时秒杀</button>
        <button type="button" data-control="sound" aria-controls="sgs-game-window-sound" aria-pressed="false">声音</button>
        <button type="button" data-control="resolution" aria-controls="sgs-game-window-resolution" aria-pressed="false">分辨率</button>
        <button type="button" data-control="startup" aria-controls="sgs-game-window-startup" aria-pressed="false">启动</button>
      </div>
      <section id="sgs-game-window-seckill" data-panel="seckill" aria-label="定时秒杀"></section>
      <section id="sgs-game-window-sound" data-panel="sound" aria-label="声音设置" hidden>
        <div class="sgs-sound-options" role="group" aria-label="播放策略"></div>
        <span data-sound-status role="status" hidden></span>
      </section>
      <section id="sgs-game-window-resolution" data-panel="resolution" aria-label="启动分辨率" hidden>
        <div class="sgs-startup-options" data-startup-special role="group" aria-label="启动大小模式"></div>
        <div class="sgs-startup-options" data-startup-presets role="group" aria-label="分辨率预设" hidden></div>
        <form data-custom-size>
          <span>自定义</span><input aria-label="宽度（像素）" placeholder="宽" inputmode="numeric" maxlength="4" autocomplete="off">
          × <input aria-label="高度（像素）" placeholder="高" inputmode="numeric" maxlength="4" autocomplete="off">
          <button type="submit">保存</button>
        </form>
        <span data-startup-status role="status"></span>
      </section>
      <section id="sgs-game-window-startup" data-panel="startup" aria-label="启动方式" hidden>
        <div class="sgs-startup-options" role="group" aria-label="微端启动时">
          <button type="button" data-boot-mode="blank" disabled>显示起始页</button>
          <button type="button" data-boot-mode="restore" disabled>恢复上次会话</button>
        </div>
        <span class="sgs-tab-message" data-boot-status role="status"></span>
      </section>
    </section>
    <section id="sgs-microclient-sync" class="sgs-tab-panel" data-panel="sync" aria-label="私有同步服务器" hidden></section>
  `;
  document.body.append(bar, windowTools);
  const [tablist, create, home, merge, accounts, createPanel, accountsPanel, status] = bar.children;
  const [settings, syncControl, coreMount, settingsPanel, syncPanel] = windowTools.children;
  const [sectionBar, seckillPanel, soundPanel, resolutionPanel, startupPanel] = settingsPanel.children;
  const [seckillControl, sound, resolution, startupControl] = sectionBar.children;
  const bootButtons = Array.from(startupPanel.querySelectorAll('[data-boot-mode]'));
  const bootStatus = startupPanel.querySelector('[data-boot-status]');
  let startupBusy = false;
  const refreshSchedule = mountSeckillSchedule?.(seckillPanel, request);
  let selectedSection = seckillControl;
  const coreBar = document.getElementById('sgs-toolbox-core-bar');
  if (coreBar) coreMount.append(coreBar);
  const [message, nameSaved] = status.children;
  const choices = createPanel.querySelector('.sgs-tab-choices');
  const accountGroups = accountsPanel.querySelector('.sgs-account-groups');
  const soundStatus = soundPanel.querySelector('[data-sound-status]');
  const startupSpecial = resolutionPanel.querySelector('[data-startup-special]');
  const startupPresets = resolutionPanel.querySelector('[data-startup-presets]');
  const startupStatus = resolutionPanel.querySelector('[data-startup-status]');
  const sync = mountLocalSyncPanel?.(syncPanel, request, syncControl);
  syncControl.hidden = !sync;
  mountGithubQuality?.(windowTools, request);
  const svg = path => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  const guide = document.createElement('div');
  guide.id = 'sgs-room-shortcuts';
  guide.setAttribute('role', 'group');
  guide.setAttribute('aria-label', '同房操作快捷键');
  guide.innerHTML = '<span><kbd>C</kbd>同房切号</span><span><kbd>K</kbd>另一号刷手气卡（仅双开）</span>' +
    '<span><kbd>Q</kbd>取消全部无懈</span><span><kbd>W + 编号</kbd>使用无懈</span>';
  windowTools.prepend(guide);
  const closeIcon = svg('<path d="m6 6 12 12M18 6 6 18"/>');
  const reloadIcon = svg('<path d="M20 5v5h-5"/><path d="M19.5 9a8 8 0 1 0 .2 5"/>');
  const editIcon = svg('<path d="m4 16-1 5 5-1L20 8l-4-4ZM14 6l4 4"/>');
  const deleteIcon = svg('<path d="M5 7h14m-9-3h4m-7 3 1 13h8l1-13m-7 3v7m4-7v7"/>');
  create.innerHTML = svg('<path d="M12 5v14M5 12h14"/>');
  home.innerHTML = svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/>');
  merge.innerHTML = svg('<path d="M12 4h8v13h-8M14 11H4m4-4-4 4 4 4"/>');
  accounts.innerHTML = svg('<circle cx="12" cy="8" r="3.25"/><path d="M5.5 19v-.8c0-2.6 2.5-4.7 6.5-4.7s6.5 2.1 6.5 4.7v.8"/>') + '<span>账号</span>';
  settings.innerHTML = svg('<path d="M4 7h16M4 12h16M4 17h16"/><path d="M8 5v4m8 1v4m-6 1v4" stroke-width="2.4"/>');
  const soundLabels = new Map([
    ['first', '只有第一个标签页播放声音'],
    ['active', '只有活跃窗口播放声音'],
    ['all', '全部播放声音'],
    ['muted', '全部静音']
  ]);
  const soundButtons = new Map();
  const soundOptions = soundPanel.querySelector('.sgs-sound-options');
  let soundMode, soundBusy;
  for (const [mode, label] of soundLabels) {
    const node = button(label, () => void updateSound(mode));
    node.dataset.soundMode = mode;
    node.disabled = true;
    node.setAttribute('aria-pressed', 'false');
    soundButtons.set(mode, node);
    soundOptions.append(node);
  }
  const cloud = '<path d="M12.5 18H7a4 4 0 1 1 .9-7.9 5 5 0 0 1 9.6.5"/>';
  syncControl.innerHTML = svg(
    '<g data-sync-icon="off"><path d="M4 4l16 16M7 18h8m4.7-2.8a4 4 0 0 0-2.2-4.6 5 5 0 0 0-7.3-3.5M6.7 10.2A4 4 0 0 0 7 18"/></g>' +
    '<g data-sync-icon="unbound">' + cloud + '<path d="M18.5 12.5v4m0 3v.1"/></g>' +
    '<g data-sync-icon="active">' + cloud + '<path d="m15 16.5 2.3 2.3 4-4.8"/></g>');
  const views = new Map(keepPrimary ? [['primary', primary]] : []);
  const items = new Map();
  const tabs = { active: 'primary', tabs: [], channels: [], androidChannels: [] };
  let generation = 0, roomSwitchGeneration = 0;
  let shownView, switchAnimation, outgoingView;
  let startPageOpen = false;
  const placeholder = document.createElement('section');
  placeholder.className = 'sgs-game-blank sgs-microclient-controls';
  placeholder.hidden = true;
  let startGame = null;
  const startPage = typeof mountStartPage === 'function' ? mountStartPage(placeholder, {
    request,
    onOpenTab: async (action, fields) => {
      startPageOpen = false;
      const ok = await changeTabs(action, fields, true);
      if (ok && tabs.active) items.get(tabs.active)?.select.focus();
      return ok;
    },
    onReturnToGame: () => {
      if (tabs.active !== null) {
        startPageOpen = false;
        showActiveTab(false);
      }
    },
    onNotice: text => notice(text),
    onStartup: mode => updateStartup(mode),
    onSound: mode => updateSound(mode),
    soundLabels,
    onSettings: section => {
      closePanels();
      panelOpen(settingsPanel, settings, true);
      const control = section === 'resolution' ? resolution : seckillControl;
      showSection(control);
      control.focus();
    }
  }) : null;
  if (!startPage) {
    placeholder.innerHTML = '<strong>没有打开的游戏标签</strong>';
    startGame = button('新建游戏标签', () => { create.focus(); if (createPanel.hidden) create.click(); });
    placeholder.append(startGame);
  }
  viewAnchor.after(placeholder);
  let accountGeneration = 0;
  let resolutionGeneration = 0;
  let toastTimer;
  let editTarget;
  let saved;
  const top = document.getElementById('topDiv');
  const nativeBottom = document.getElementById('topBottmDiv');
  const maximize = document.getElementById('max');
  if (top) {
    const syncFullscreen = () => document.documentElement.toggleAttribute('data-sgs-game-fullscreen', top.style.visibility === 'hidden');
    new MutationObserver(syncFullscreen).observe(top, { attributes: true, attributeFilter: ['style'] });
    syncFullscreen();
  }
  if (managedWindow) {
    top?.addEventListener('click', event => {
      const control = event.target.closest('#min,#max,#close')?.id;
      if (!control) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      void request({ action: 'tabs:window-control', control }).catch(error => notice(error.message));
    }, true);
  }
  const nativeFooter = document.getElementById('eBottomDiv');
  const recharge = nativeFooter?.querySelector('#eChagre');
  const roomRoster = document.createElement('div');
  roomRoster.id = 'sgs-room-roster';
  roomRoster.className = 'sgs-microclient-controls';
  roomRoster.setAttribute('role', 'list');
  roomRoster.setAttribute('aria-label', '同房间账号和本局武将');
  roomRoster.tabIndex = 0;
  roomRoster.hidden = true;
  nativeFooter?.append(roomRoster);
  const nativeControls = Array.from(nativeFooter?.querySelectorAll('#eChagre, #eOffice, #eFeed, #eInput, #eBtn') || []);
  for (const control of nativeControls) control.setAttribute('data-sgs-stock-footer-control', '');
  const footerContent = [...nativeControls, roomRoster];
  const root = document.documentElement;
  const fitFooter = () => {
    if (root.hasAttribute('data-sgs-game-fullscreen')) {
      nativeFooter?.style.removeProperty('--sgs-footer-reserved');
      return;
    }
    root.removeAttribute('data-sgs-footer-collapse');
    const fits = () => {
      // Use the controls' natural positions even when the roster is scrolled.
      const scroll = nativeFooter?.scrollLeft || 0;
      const stockRight = Math.max(0, ...footerContent.map(node => {
        const box = node.getBoundingClientRect();
        return box.width ? box.right + scroll : 0;
      }));
      return stockRight + 8 <= windowTools.getBoundingClientRect().left;
    };
    const collapsed = [];
    for (const part of ['native', 'guide', 'github', 'labels']) {
      if (fits()) break;
      collapsed.push(part);
      root.dataset.sgsFooterCollapse = collapsed.join(' ');
    }
    nativeFooter?.style.setProperty('--sgs-footer-reserved', innerWidth - windowTools.getBoundingClientRect().left + 8 + 'px');
  };
  let footerFrame = 0;
  const scheduleFooter = () => {
    if (footerFrame) return;
    footerFrame = requestAnimationFrame(() => { footerFrame = 0; fitFooter(); });
  };
  const footerSizes = new ResizeObserver(scheduleFooter);
  for (const node of [windowTools, ...footerContent]) footerSizes.observe(node);
  // An icon-only core button keeps the same size when its label changes.
  new MutationObserver(changes => {
    if (changes.some(({ target }) => target === coreMount || target.matches?.('.sgs-core-version'))) scheduleFooter();
  }).observe(coreMount, { childList: true, subtree: true });
  window.addEventListener('resize', scheduleFooter);
  fitFooter();
  window.addEventListener('resize', () => items.get(tabs.active)?.node.scrollIntoView({ block: 'nearest', inline: 'nearest' }));

  function channelName(id) {
    return tabs.channels.find(channel => channel.id === id)?.name ||
      tabs.androidChannels?.find(channel => channel.id === id)?.name || '';
  }
  function tabTitle(tab) {
    return tab.label ? channelName(tab.channelId) + ' · ' + tab.label : channelName(tab.channelId) + '登录';
  }
  function renderRoomRoster(rows = []) {
    roomRoster.hidden = !rows.length;
    roomRoster.textContent = '';
    for (const row of rows) {
      const item = document.createElement('div');
      item.className = 'sgs-room-member';
      item.setAttribute('role', 'listitem');
      item.toggleAttribute('data-active', row.active === true);
      if (row.active) item.setAttribute('aria-current', 'true');
      const name = document.createElement('span');
      name.className = 'sgs-room-name';
      name.textContent = row.nickname || tabs.tabs.find(tab => tab.id === row.tab)?.label || '当前已登录账号';
      const general = document.createElement('strong');
      general.textContent = row.general || '待选将';
      item.append(name, general);
      const role = [row.active ? '当前' : '', row.master ? '房主' : ''].filter(Boolean).join(' · ');
      if (role) {
        const status = document.createElement('span');
        status.className = 'sgs-room-role';
        status.textContent = role;
        item.append(status);
      }
      item.title = [name.textContent, general.textContent, role].filter(Boolean).join(' · ');
      roomRoster.append(item);
    }
  }
  function button(label, run, icon) {
    const node = document.createElement('button');
    node.type = 'button';
    if (icon) node.innerHTML = icon;
    else node.textContent = label;
    node.title = label;
    node.setAttribute('aria-label', label);
    node.addEventListener('click', run);
    return node;
  }
  function notice(text, account) {
    clearTimeout(toastTimer);
    saved = account;
    message.textContent = text;
    status.hidden = !text;
    nameSaved.hidden = !account;
    if (text) toastTimer = setTimeout(() => { if (!status.contains(document.activeElement)) status.hidden = true; }, account ? 10000 : 5000);
  }
  function panelOpen(panel, control, open) {
    panel.hidden = !open;
    control.setAttribute('aria-expanded', String(open));
    if (windowTools.contains(control)) windowTools.toggleAttribute('data-settings-open', open);
  }
  function closePanels() {
    panelOpen(createPanel, create, false);
    panelOpen(accountsPanel, accounts, false);
    panelOpen(settingsPanel, settings, false);
    if (!syncPanel.hidden) {
      panelOpen(syncPanel, syncControl, false);
      sync.close();
    }
    editTarget = null;
    accountGeneration++;
    resolutionGeneration++;
  }
  function renderTabs(scroll) {
    const runners = tabs.runners || [];
    const entries = [...tabs.tabs, ...runners];
    const open = new Set(entries.filter(tab => tab.open).map(tab => tab.id));
    const ownView = entry => !managedWindow || entry.id === pageTab || Boolean(entry.partition);
    const retiring = new Set(tabs.retiring);
    for (const [id, view] of views) {
      if (!open.has(id) || retiring.has(id)) { view.remove(); views.delete(id); }
    }
    for (const [id, item] of items) {
      if (!open.has(id)) { item.node.remove(); items.delete(id); }
    }
    const focused = tablist.contains(document.activeElement) ? document.activeElement : null;
    let nextNode = tablist.firstElementChild;
    for (const entry of entries) {
      const { id, open, label, channelId } = entry;
      if (!open) continue;
      if (ownView(entry) && !views.has(id) && !retiring.has(id)) {
        let src = entry.entryUrl || '';
        if (!src) {
          const channelDef = tabs.channels.find(channel => channel.id === channelId);
          if (!channelDef?.url) continue;
          const login = new URL(channelDef.url);
          login.searchParams.set('t', Date.now());
          src = login.href;
        }
        const view = viewTemplate.cloneNode(false);
        view.dataset.sgsGameTab = id;
        view.setAttribute('aria-hidden', 'true');
        if (id !== 'primary') view.setAttribute('partition', entry.partition || 'persist:sgs-toolbox-game-' + id);
        view.setAttribute('src', src);
        const version = window.WDVerSion;
        if (typeof version === 'string') view.addEventListener('dom-ready', () => {
          view.executeJavaScript('window.WDVerSion = ' + JSON.stringify(version)).catch(() => {});
        });
        views.set(id, view);
        viewAnchor.after(view);
      }
      if (entry.partition) continue;
      let item = items.get(id);
      if (!item) {
        const node = document.createElement('div');
        node.className = 'sgs-game-tab';
        node.dataset.tabId = id;
        node.setAttribute('role', 'presentation');
        const select = button('', () => switchTab(id));
        select.draggable = !managedWindow;
        if (managedWindow) select.setAttribute('aria-keyshortcuts', 'Alt+Shift+Enter');
        select.setAttribute('role', 'tab');
        const channel = document.createElement('span');
        channel.className = 'sgs-tab-channel';
        const title = document.createElement('span');
        title.className = 'sgs-tab-label';
        select.append(channel, title);
        const reload = button('', () => {
          const view = views.get(id);
          if (id !== tabs.active || !view || view !== shownView) return;
          closePanels();
          try { view.reload(); } catch (_) { notice('标签页尚未就绪，请稍后再刷新。'); }
        }, reloadIcon);
        reload.className = 'sgs-tab-reload';
        node.append(select, reload);
        const close = () => {
          const focus = id === tabs.active || node.contains(document.activeElement);
          void changeTabs('tabs:close', { tabId: id }, focus).then(ok => {
            if (ok && focus) (items.get(tabs.active)?.select || startGame || home).focus();
          });
        };
        const remove = button('', close, closeIcon);
        remove.className = 'sgs-tab-close';
        node.append(remove);
        select.addEventListener('mousedown', event => { if (event.button === 1) event.preventDefault(); });
        select.addEventListener('auxclick', event => {
          if (event.button !== 1) return;
          event.preventDefault();
          close();
        });
        item = { node, select, channel, title, reload, remove };
        items.set(id, item);
      }
      if (item.node !== nextNode) tablist.insertBefore(item.node, nextNode);
      nextNode = item.node.nextElementSibling;
      item.select.setAttribute('aria-label', tabTitle(entry));
      item.select.title = tabTitle(entry) + (managedWindow ? tabs.floating ? '（拖回主窗口标题栏可合并）' : '（拖动可排序或移到独立窗口）' : '（可拖动排序）');
      item.channel.hidden = !label;
      item.channel.textContent = channelName(channelId);
      item.title.textContent = label || channelName(channelId) + '登录';
      item.reload.setAttribute('aria-label', '刷新 ' + tabTitle(entry));
      item.reload.title = '刷新 ' + tabTitle(entry) + '（对局中可能需要重连）';
      item.remove.setAttribute('aria-label', '关闭 ' + tabTitle(entry));
      item.remove.title = '关闭 ' + tabTitle(entry) + '（也可中键点击标签）';
    }
    merge.hidden = !tabs.floating;
    create.hidden = !!tabs.floating;
    home.hidden = !!tabs.floating || !startPage;
    if (managedWindow) {
      const visibility = tabs.fullscreen ? 'hidden' : 'visible';
      if (top) top.style.visibility = visibility;
      if (nativeBottom) nativeBottom.style.visibility = visibility;
      if (maximize) {
        const flag = tabs.maximized ? 'max' : 'min';
        if (maximize.getAttribute('name') !== flag) {
          maximize.setAttribute('name', flag);
          maximize.setAttribute('src', tabs.maximized ? 'res/button_05.png' : 'res/button_01.png');
        }
      }
    }
    if (focused?.isConnected && document.activeElement === document.body) focused.focus({ preventScroll: true });
    showActiveTab(scroll);
  }
  function showActiveTab(scroll) {
    for (const [id, item] of items) {
      const active = id === tabs.active;
      item.node.dataset.active = String(active);
      item.reload.hidden = !active;
      item.reload.disabled = !views.has(id);
      item.select.tabIndex = active ? 0 : -1;
      item.select.setAttribute('aria-selected', String(active));
    }
    // Stock fullscreen and recharge controls resolve the current page by this ID.
    const nextView = views.get(managedWindow ? pageTab : tabs.active);
    const previousView = shownView;
    for (const [id, view] of views) {
      const active = view === nextView;
      view.tabIndex = active ? 0 : -1;
      view.setAttribute('aria-hidden', String(!active));
      if (!active && view.id === 'wb') view.removeAttribute('id');
    }
    placeholder.id = nextView ? '' : 'wb';
    const showStart = !tabs.floating && (tabs.active === null || (startPage && startPageOpen));
    const wasHidden = placeholder.hidden;
    placeholder.hidden = !showStart;
    home.setAttribute('aria-pressed', String(showStart));
    if (startPage) {
      startPage.updateTabs(tabs, tabs.active !== null);
      if (showStart && wasHidden) startPage.refresh();
      if (!showStart && !wasHidden) startPage.hide();
    }
    accountsPanel.querySelector('.sgs-account-shortcuts').hidden = !!tabs.floating || !startPage;
    if (nextView) {
      nextView.id = 'wb';
      nextView.tabIndex = showStart ? -1 : 0;
      nextView.setAttribute('aria-hidden', String(showStart));
      if (showStart && document.activeElement === nextView) home.focus();
    }
    if (recharge) recharge.disabled = !nextView || showStart;
    shownView = nextView;
    if (previousView !== nextView) {
      // Align active-only audio with the page actually shown by the shell.
      if (!managedWindow) void request({ action: 'tabs:shown', tabId: nextView ? tabs.active : null }).catch(() => {});
      animateSwitch(previousView, nextView);
    }
    if (scroll) items.get(tabs.active)?.node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function animateSwitch(previous, next) {
    switchAnimation?.cancel();
    outgoingView?.removeAttribute('data-sgs-transition-source');
    outgoingView = switchAnimation = null;
    if (!previous?.isConnected || window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof next?.animate !== 'function') return;
    previous.setAttribute('data-sgs-transition-source', '');
    outgoingView = previous;
    const animation = next.animate([{ opacity: 0.48 }, { opacity: 1 }], { duration: 110, easing: 'ease-out' });
    switchAnimation = animation;
    animation.onfinish = animation.oncancel = () => {
      if (switchAnimation !== animation) return;
      previous.removeAttribute('data-sgs-transition-source');
      outgoingView = switchAnimation = null;
    };
  }
  async function changeTabs(action = 'tabs:list', fields = {}, scroll = false) {
    const current = ++generation;
    const roomSwitch = roomSwitchGeneration;
    try {
      const value = await request({ action, ...fields });
      if (current !== generation) return false;
      const keepActive = roomSwitch !== roomSwitchGeneration && value.tabs.some(tab => tab.id === tabs.active && tab.open);
      const active = keepActive ? tabs.active : value.active;
      Object.assign(tabs, value, { active });
      renderTabs(scroll);
      if (value.roomRoster && roomSwitch === roomSwitchGeneration) renderRoomRoster(value.roomRoster);
      return true;
    } catch (error) {
      if (current === generation) notice(error.message || '账号标签暂时不可用');
      return false;
    }
  }
  function switchTab(id) {
    closePanels();
    notice('');
    startPageOpen = false;
    void changeTabs('tabs:select', { tabId: id }, true).then(ok => { if (ok) items.get(id)?.select.focus(); });
  }
  function openStartPage(androidChannel) {
    if (!startPage || tabs.floating) return;
    closePanels();
    notice('');
    startPageOpen = true;
    if (androidChannel) startPage.selectAndroidChannel(androidChannel);
    showActiveTab(false);
  }
  window.addEventListener('sgs-open-start-feedback', event => {
    if (!startPage || tabs.floating) return;
    openStartPage();
    startPage.openFeedback();
    event.preventDefault();
  });
  function renderCreate() {
    choices.textContent = '';
    for (const { id, name } of tabs.channels) {
      const choice = button(name, () => {
        closePanels();
        startPageOpen = false;
        void changeTabs('tabs:create', { channelId: id }, true).then(ok => { if (ok) items.get(tabs.active)?.select.focus(); });
      });
      choices.append(choice);
    }
    if (startPage) {
      const androidBtn = button('安卓渠道服（起始页）', () => openStartPage());
      androidBtn.style.gridColumn = '1 / -1';
      androidBtn.title = '在起始页登录小米 / OPPO / vivo / 华为 / 荣耀渠道服';
      choices.append(androidBtn);
    }
  }
  function accountMessage(container, text) {
    const label = document.createElement('span');
    label.className = 'sgs-tab-message';
    label.textContent = text;
    container.textContent = '';
    container.append(label);
  }
  function loginNotice(status) {
    const messages = {
      agreement: '请在原登录页确认协议后继续', 'signed-in': '请先退出当前账号，或新建同渠道标签',
      'different-account': '当前标签已有账号，请切到另一个标签或新建标签。', form: '登录页尚未就绪，请使用原生账号密码登录或稍后重试。',
      unavailable: '无法读取保存的账号，请在起始页检查本机密码。'
    };
    notice(messages[status] || '');
  }
  async function accountAction(action, channelId, id, fields = {}) {
    try {
      const result = await request({ action: 'accounts:' + action, channelId, id, ...fields });
      if (action === 'launch') {
        startPageOpen = false;
        void changeTabs();
      } else if (action === 'login') {
        loginNotice(result);
      } else {
        editTarget = null;
        void changeTabs();
        if (!accountsPanel.hidden) void showAccounts();
        else notice(action === 'rename' ? '账号名称已保存' : '已删除保存的账号');
      }
      return true;
    } catch (error) { notice(error.message || '账号操作失败，请重试'); return false; }
  }
  function renderAccountGroup(group, state, focusEditor) {
    const channelId = group.id;
    const section = document.createElement('section');
    section.className = 'sgs-account-group';
    section.dataset.channelId = channelId;
    const heading = document.createElement('strong');
    heading.id = 'sgs-game-accounts-heading-' + channelId;
    heading.className = 'sgs-tab-heading';
    heading.textContent = group.name + '账号';
    section.setAttribute('aria-labelledby', heading.id);
    const rows = document.createElement('div');
    rows.className = 'sgs-account-rows';
    section.append(heading, rows);
    if (!group.accounts.length) {
      accountMessage(rows, group.unavailable ? '暂时无法读取此渠道的账号。' : '尚未保存账号');
    }
    const canLogin = state.login && state.channelId === channelId;
    for (const entry of group.accounts) {
      const { id, name, username } = entry;
      const label = name || username;
      const row = document.createElement('div');
      row.className = 'sgs-account-row';
      const here = canLogin && (!state.accountId || state.accountId === id);
      const display = button((here ? '登录 ' : '启动 ') + label, () => {
        closePanels();
        void accountAction(here ? 'login' : 'launch', channelId, id, { tabId: state.active });
      });
      display.title = name ? label + ' · ' + username : label;
      if (!here) display.title += '（切换到原标签，或在此渠道启动）';
      const nameLabel = document.createElement('span');
      nameLabel.className = 'sgs-tab-label';
      nameLabel.textContent = label;
      display.textContent = '';
      display.append(nameLabel);
      if (!here) {
        const action = document.createElement('span');
        action.className = 'sgs-account-open';
        action.textContent = tabs.tabs.some(tab => tab.open && tab.accountId === id && tab.channelId === channelId) ? '切换' : '启动';
        display.append(action);
      }
      const rename = button('命名 ' + label, () => { editTarget = { channelId, id }; void showAccounts(true); }, editIcon);
      const remove = button('删除 ' + label, () => { editTarget = { channelId, id, remove: true }; void showAccounts(true); }, deleteIcon);
      row.append(display, rename, remove);
      if (editTarget?.channelId === channelId && editTarget.id === id && editTarget.remove) {
        const confirm = document.createElement('div');
        confirm.className = 'sgs-account-confirm';
        const cancel = button('取消', () => { editTarget = null; void showAccounts(); });
        const del = button('确认删除', async () => {
          del.disabled = true;
          if (!await accountAction('delete', channelId, id)) del.disabled = false;
        });
        confirm.append('删除本机密码？', cancel, del);
        row.append(confirm);
        if (focusEditor) queueMicrotask(() => cancel.focus());
      } else if (editTarget?.channelId === channelId && editTarget.id === id) {
        const form = document.createElement('form');
        form.className = 'sgs-account-editor';
        const input = document.createElement('input');
        input.value = name;
        input.maxLength = 64;
        input.placeholder = '输入账号名称';
        input.setAttribute('aria-label', '账号名称');
        const submit = button('保存', () => {});
        submit.type = 'submit';
        const cancel = button('取消命名', () => { editTarget = null; void showAccounts(); }, closeIcon);
        form.append(input, submit, cancel);
        form.addEventListener('submit', async event => {
          event.preventDefault();
          if (submit.disabled) return;
          submit.disabled = true;
          if (!await accountAction('rename', channelId, id, { name: input.value })) submit.disabled = false;
        });
        row.append(form);
        if (focusEditor) queueMicrotask(() => { input.focus(); input.select(); });
      }
      rows.append(row);
    }
    return section;
  }
  async function showAccounts(focusEditor = false) {
    const current = ++accountGeneration;
    try {
      const state = await request({ action: 'accounts:list' });
      if (current !== accountGeneration || accountsPanel.hidden) return;
      accountGroups.textContent = '';
      accountGroups.append(...state.groups.map(group => renderAccountGroup(group, state, focusEditor)));
    } catch (_) {
      if (current === accountGeneration) accountMessage(accountGroups, '暂时无法读取保存的账号。');
    }
  }
  const custom = resolutionPanel.querySelector('[data-custom-size]');
  const sizeInputs = [...custom.querySelectorAll('input')];
  custom.addEventListener('submit', event => {
    event.preventDefault();
    if (custom.querySelector('button').disabled) return;
    const values = sizeInputs.map(input => input.value.trim());
    if (!values.every(v => /^[1-9]\d{2,3}$/.test(v)) || +values[0] < 640 || +values[1] < 480 ||
        +values[0] > 7680 || +values[1] > 4320) {
      startupStatus.setAttribute('data-error', '');
      startupStatus.textContent = '请输入整数像素，宽 640–7680，高 480–4320，且不能超过当前屏幕。';
      return;
    }
    void showStartupSizes(values.join('x'));
  });
  function renderStartupSizes(state, focusMode) {
    startPage?.setResolution(state);
    const format = ({ width, height }) => width + ' × ' + height;
    const screen = format(state.screen);
    const selectedSize = state.selected.includes('x') ? state.selected.split('x') : [];
    sizeInputs.forEach((input, i) => { input.value = selectedSize[i] || ''; });
    const scroll = startupPresets.scrollTop;
    function option(mode, label, description) {
      const node = button(label, () => void showStartupSizes(mode));
      if (description) {
        node.title = description;
        node.setAttribute('aria-label', description);
      }
      node.dataset.startupMode = mode;
      node.setAttribute('aria-pressed', String(state.selected === mode));
      return node;
    }
    startupSpecial.textContent = '';
    startupSpecial.append(option('auto', '自动'), option('screen', '本机分辨率', '本机分辨率 ' + screen));
    startupPresets.textContent = '';
    startupPresets.append(...state.presets.map(preset => option(preset.id, format(preset))));
    startupPresets.hidden = !state.presets.length;
    startupPresets.scrollTop = scroll;
    startupStatus.toggleAttribute('data-error', !state.available);
    startupStatus.textContent = state.available ? '本机 ' + screen + ' · 下次启动生效'
      : '已保存的分辨率超出当前屏幕，下次启动暂用自动大小。';
    if (focusMode) resolutionPanel.querySelector('[data-startup-mode="' + focusMode + '"]')?.focus();
  }
  async function showStartupSizes(mode) {
    const current = ++resolutionGeneration;
    if (!mode) {
      startupSpecial.textContent = '';
      startupPresets.textContent = '';
      startupPresets.hidden = true;
      startupStatus.removeAttribute('data-error');
      startupStatus.textContent = '正在读取分辨率…';
    }
    for (const node of resolutionPanel.querySelectorAll('button')) node.disabled = true;
    try {
      const state = await request(mode ? { action: 'window:set-startup-size', mode } : { action: 'window:settings' });
      if (current === resolutionGeneration && !resolutionPanel.hidden) renderStartupSizes(state, mode);
    } catch (error) {
      if (current === resolutionGeneration) {
        startupStatus.setAttribute('data-error', '');
        startupStatus.textContent = error.message || '无法读取或保存启动分辨率';
      }
    } finally {
      if (current === resolutionGeneration) for (const node of resolutionPanel.querySelectorAll('button')) node.disabled = false;
    }
  }
  function paintStartup(mode) {
    if (!['blank', 'restore'].includes(mode)) return;
    tabs.startupMode = mode;
    for (const node of bootButtons) {
      node.disabled = startupBusy;
      node.setAttribute('aria-pressed', String(node.dataset.bootMode === mode));
    }
    bootStatus.textContent = mode === 'restore'
      ? '下次打开上次退出时的电脑标签，保留顺序和选中页。安卓渠道需重新进入。'
      : '启动时显示起始页，从账号或渠道进入游戏。';
    startPage?.setPreference('startupMode', mode, startupBusy);
  }
  async function updateStartup(mode) {
    if (startupBusy || (mode && mode === tabs.startupMode)) return;
    const focus = document.activeElement;
    startupBusy = true;
    paintStartup(tabs.startupMode);
    try {
      const value = await request(mode ? { action: 'tabs:set-startup', mode } : { action: 'tabs:startup' });
      if (!['blank', 'restore'].includes(value)) throw new Error('启动方式无效');
      tabs.startupMode = value;
    } catch (_) {
      notice(mode ? '启动方式未能保存，请重试。' : '无法读取启动方式，请重试。');
    } finally {
      startupBusy = false;
      paintStartup(tabs.startupMode);
      if ((startupPanel.contains(focus) || placeholder.contains(focus)) && document.activeElement === document.body) focus.focus();
    }
  }
  for (const node of bootButtons) node.addEventListener('click', () => void updateStartup(node.dataset.bootMode));
  function paintSound(selected) {
    if (!soundLabels.has(selected)) return;
    tabs.audioMode = soundMode = selected;
    for (const [key, node] of soundButtons) node.setAttribute('aria-pressed', String(key === selected));
    sound.title = '声音 · ' + soundLabels.get(selected);
    startPage?.setPreference('audioMode', selected, soundBusy);
  }
  async function updateSound(mode) {
    if (soundBusy || (mode && mode === soundMode)) return;
    soundBusy = true;
    const focus = document.activeElement;
    paintSound(soundMode);
    soundStatus.hidden = Boolean(mode);
    soundStatus.removeAttribute('data-error');
    soundStatus.textContent = mode ? '' : '正在读取声音设置…';
    for (const node of soundButtons.values()) node.disabled = true;
    try {
      const selected = await request(mode ? { action: 'tabs:set-audio', mode } : { action: 'tabs:audio' });
      if (!soundLabels.has(selected)) throw new Error('声音策略无效');
      paintSound(selected);
      soundStatus.hidden = true;
    } catch (_) {
      soundStatus.setAttribute('data-error', '');
      soundStatus.textContent = mode ? '保存失败，请重试。' : '读取失败，请重新打开声音设置。';
      soundStatus.hidden = false;
      if (soundPanel.hidden) notice(soundStatus.textContent);
    } finally {
      soundBusy = false;
      paintSound(soundMode);
      for (const node of soundButtons.values()) node.disabled = !soundMode;
      if ((soundPanel.contains(focus) || placeholder.contains(focus)) && document.activeElement === document.body) focus.focus();
    }
  }
  create.addEventListener('click', () => {
    const open = createPanel.hidden;
    closePanels();
    notice('');
    if (open) { renderCreate(); panelOpen(createPanel, create, true); }
  });
  home.addEventListener('click', () => {
    if (!startPage || tabs.floating) return;
    closePanels();
    notice('');
    if (tabs.active === null) {
      startPage.refresh();
      return;
    }
    startPageOpen = !startPageOpen;
    showActiveTab(false);
  });
  accountsPanel.querySelector('[data-account-manage]').addEventListener('click', () => {
    openStartPage();
    startPage?.manage();
  });
  accountsPanel.querySelector('[data-account-add]').addEventListener('click', () => {
    openStartPage();
    startPage?.manage(tabs.tabs.find(tab => tab.id === tabs.active)?.channelId || 1);
  });
  merge.addEventListener('click', () => { closePanels(); void changeTabs('tabs:toggle-window', { tabId: pageTab }, true); });
  accounts.addEventListener('click', () => {
    const open = accountsPanel.hidden;
    closePanels();
    notice('');
    if (open) { panelOpen(accountsPanel, accounts, true); void showAccounts(); }
  });
  function showSection(control) {
    selectedSection = control;
    resolutionGeneration++;
    for (const entry of sectionBar.children) {
      entry.setAttribute('aria-pressed', String(entry === control));
      document.getElementById(entry.getAttribute('aria-controls')).hidden = entry !== control;
    }
    if (control === seckillControl) void refreshSchedule?.();
    if (control === resolution) void showStartupSizes();
    if (control === sound) void updateSound();
    if (control === startupControl) void updateStartup();
  }
  for (const control of sectionBar.children) control.addEventListener('click', () => showSection(control));
  settings.addEventListener('click', () => {
    const open = settingsPanel.hidden;
    closePanels();
    notice('');
    if (open) {
      panelOpen(settingsPanel, settings, true);
      showSection(selectedSection);
    }
  });
  if (sync) {
    const closeSync = syncPanel.querySelector('[data-close-sync]');
    syncControl.addEventListener('click', () => {
      const open = syncPanel.hidden;
      closePanels();
      notice('');
      if (open) {
        panelOpen(syncPanel, syncControl, true);
        sync.open();
        closeSync.focus();
      }
    });
    closeSync.addEventListener('click', () => {
      closePanels();
      syncControl.focus();
    });
  }
  nameSaved.addEventListener('click', () => {
    if (saved?.tabId !== tabs.active) return;
    editTarget = { channelId: saved.channelId, id: saved.id };
    notice('');
    panelOpen(accountsPanel, accounts, true);
    void showAccounts(true);
  });
  document.addEventListener('click', event => {
    if ((!bar.contains(event.target) && !windowTools.contains(event.target)) || coreMount.contains(event.target)) closePanels();
  }, true);
  document.addEventListener('keydown', event => {
    if (['KeyC', 'KeyK'].includes(event.code) && event.isTrusted && !event.isComposing && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey &&
        !event.composedPath().some(node => node?.matches?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]'))) {
      if (!event.repeat) void request({ action: event.code === 'KeyC' ? 'tabs:room-switch' : 'tabs:room-mulligan' }).catch(() => {});
      return;
    }
    if (event.key !== 'Escape') return;
    if (!syncPanel.hidden) { closePanels(); syncControl.focus(); }
    else if (!settingsPanel.hidden) { closePanels(); settings.focus(); }
    else if (!accountsPanel.hidden) { closePanels(); accounts.focus(); }
    else if (!createPanel.hidden) { closePanels(); create.focus(); }
  });
  tablist.addEventListener('keydown', event => {
    if (managedWindow && event.altKey && event.shiftKey && event.key === 'Enter' && event.target.matches('[role=tab]')) {
      event.preventDefault();
      void changeTabs('tabs:toggle-window', { tabId: event.target.closest('.sgs-game-tab').dataset.tabId }, true);
      return;
    }
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key) || event.target.getAttribute('role') !== 'tab') return;
    const ids = tabs.tabs.filter(tab => tab.open).map(tab => tab.id);
    const index = ids.indexOf(tabs.active);
    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const before = event.key === 'ArrowLeft';
      const targetId = ids[index + (before ? -1 : 1)];
      if (targetId) void changeTabs('tabs:move', { tabId: ids[index], targetId, side: before ? 'before' : 'after' }, true);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || index < 0) return;
    const next = { ArrowLeft: (index + ids.length - 1) % ids.length, ArrowRight: (index + 1) % ids.length, Home: 0, End: ids.length - 1 };
    event.preventDefault();
    switchTab(ids[next[event.key]]);
  });
  let draggedTab, dropTarget;
  function markDrop(node, side) {
    dropTarget?.removeAttribute('data-drop');
    dropTarget = node;
    if (node) node.dataset.drop = side;
  }
  function endDrag() {
    draggedTab?.removeAttribute('data-dragging');
    draggedTab = null;
    markDrop(null);
  }
  tablist.addEventListener('dragstart', event => {
    if (!event.target.matches('[role=tab]')) return;
    draggedTab = event.target.closest('.sgs-game-tab');
    draggedTab.setAttribute('data-dragging', '');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-sgs-game-tab', draggedTab.dataset.tabId);
  });
  tablist.addEventListener('dragover', event => {
    if (!draggedTab?.isConnected) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const { left, right } = tablist.getBoundingClientRect();
    if (event.clientX < left + 22) tablist.scrollLeft -= 12;
    if (event.clientX > right - 22) tablist.scrollLeft += 12;
    const node = document.elementFromPoint(event.clientX, event.clientY)?.closest('.sgs-game-tab');
    if (!node || node === draggedTab) return markDrop(null);
    const box = node.getBoundingClientRect();
    markDrop(node, event.clientX < box.left + box.width / 2 ? 'before' : 'after');
  });
  tablist.addEventListener('dragleave', event => { if (!tablist.contains(event.relatedTarget)) markDrop(null); });
  tablist.addEventListener('drop', event => {
    if (!draggedTab) return;
    event.preventDefault();
    if (dropTarget && draggedTab.isConnected) {
      void changeTabs('tabs:move', { tabId: draggedTab.dataset.tabId, targetId: dropTarget.dataset.tabId, side: dropTarget.dataset.drop });
    }
    endDrag();
  });
  document.addEventListener('dragend', endDrag);
  if (managedWindow) {
    function atPoint(x, y) {
      const target = document.elementFromPoint(x, y)?.closest('.sgs-game-tab');
      if (!target) return null;
      const box = target.getBoundingClientRect();
      return { node: target, side: x < box.left + box.width / 2 ? 'before' : 'after' };
    }
    window.__SGS_TAB_DROP_TARGET__ = (x, y) => {
      const target = atPoint(x, y);
      if (target) return { id: target.node.dataset.tabId, side: target.side };
      const last = tablist.lastElementChild;
      if (last && x > tablist.getBoundingClientRect().right) return { id: last.dataset.tabId, side: 'after' };
      return null;
    };
    let dockedAt;
    window.__SGS_TAB_DOCK_PREVIEW__ = (x, y) => {
      dockedAt?.removeAttribute('data-dock-side');
      const hovering = x !== undefined;
      const target = hovering ? window.__SGS_TAB_DROP_TARGET__(x, y) : null;
      dockedAt = target ? items.get(target.id)?.node : null;
      if (dockedAt) dockedAt.dataset.dockSide = target.side;
      bar.toggleAttribute('data-dock-empty', hovering && !dockedAt);
    };
    const dragSurface = document.createElement('div');
    dragSurface.className = 'sgs-tab-drag-surface';
    dragSurface.setAttribute('aria-hidden', 'true');
    let pointer, suppressClick;
    function outside(event) {
      const { clientX: x, clientY: y } = event;
      return tabs.floating ? x < 0 || x >= innerWidth || y < 0 || y >= innerHeight
        : x < -8 || x > innerWidth + 8 || y < -8 || y > 54;
    }
    tablist.addEventListener('pointerdown', event => {
      const select = event.target.closest('[role=tab]');
      if (!select || event.button !== 0 || pointer) return;
      event.preventDefault();
      pointer = { select, id: event.pointerId, x: event.clientX, y: event.clientY };
      select.setPointerCapture(event.pointerId);
      document.body.append(dragSurface);
    });
    window.addEventListener('pointermove', event => {
      if (pointer?.id !== event.pointerId) return;
      if (!(event.buttons & 1)) { finishPointer({ pointerId: event.pointerId }); return; }
      if (!pointer.select.hasPointerCapture(event.pointerId)) pointer.select.setPointerCapture(event.pointerId);
      if (!draggedTab) {
        if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 7) return;
        draggedTab = pointer.select.closest('.sgs-game-tab');
        draggedTab.setAttribute('data-dragging', '');
        void request({ action: 'tabs:preview-start', tabId: draggedTab.dataset.tabId,
          title: pointer.select.getAttribute('aria-label') }).catch(() => {});
      }
      const leaving = outside(event);
      bar.toggleAttribute('data-drag-window', leaving);
      const { left, right } = tablist.getBoundingClientRect();
      if (!leaving && event.clientX < left + 22) tablist.scrollLeft -= 12;
      if (!leaving && event.clientX > right - 22) tablist.scrollLeft += 12;
      const target = !leaving && atPoint(event.clientX, event.clientY);
      markDrop(target && target.node !== draggedTab ? target.node : null, target?.side);
    });
    function finishPointer(event) {
      if (pointer?.id !== event.pointerId) return;
      pointer = null;
      dragSurface.remove();
      if (!draggedTab) return;
      const tabId = draggedTab.dataset.tabId;
      void request({ action: 'tabs:preview-stop', tabId }).catch(() => {});
      if (event.type === 'pointerup') {
        if (outside(event)) void changeTabs('tabs:drop-window', { tabId }, true);
        else if (dropTarget) void changeTabs('tabs:move', { tabId, targetId: dropTarget.dataset.tabId, side: dropTarget.dataset.drop });
      }
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
      endDrag();
      bar.removeAttribute('data-drag-window');
    }
    tablist.addEventListener('click', event => {
      if (suppressClick) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, true);
    window.addEventListener('pointerup', finishPointer);
    window.addEventListener('pointercancel', finishPointer);
    window.addEventListener('blur', () => { if (pointer) finishPointer({ pointerId: pointer.id }); });
    window.addEventListener('keydown', event => {
      if (!pointer || event.key !== 'Escape') return;
      const { id, select } = pointer;
      finishPointer({ pointerId: id });
      if (select.hasPointerCapture(id)) select.releasePointerCapture(id);
    });
  }
  for (const region of [tablist, nativeFooter]) region?.addEventListener('wheel', event => {
    if (event.deltaX || !event.deltaY || region.scrollWidth <= region.clientWidth) return;
    const before = region.scrollLeft;
    region.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? region.clientWidth : 1);
    if (before !== region.scrollLeft) event.preventDefault();
  }, { passive: false });
  window.addEventListener('sgs-toolbox-accounts-state', event => {
    const detail = event.detail;
    if (detail?.type === 'tab-hidden') {
      startPageOpen = false;
      closePanels();
      if (!placeholder.hidden) {
        startPage?.hide();
        placeholder.hidden = true;
      }
      return;
    }
    if (detail?.type === 'preferences') {
      if (detail.audioMode) paintSound(detail.audioMode);
      if (detail.startupMode) paintStartup(detail.startupMode);
      return;
    }
    if (detail?.type === 'android-login') {
      startPage?.onAndroidEvent(detail);
      return;
    }
    if (detail?.type === 'tab-opened') {
      startPageOpen = false;
    }
    if (detail?.type === 'seckill-schedule') {
      if (!settingsPanel.hidden && !seckillPanel.hidden) void refreshSchedule?.();
      return;
    }
    if (detail?.type === 'room-roster') { renderRoomRoster(detail.rows); return; }
    if (detail?.type === 'room-switch') {
      closePanels();
      notice('');
      if (views.has(detail.tabId)) {
        roomSwitchGeneration++;
        tabs.active = detail.tabId;
        showActiveTab(true);
        views.get(detail.tabId).focus();
        return;
      }
    }
    void changeTabs();
    if (!placeholder.hidden && ['accounts-changed', 'saved', 'error'].includes(detail?.type)) startPage?.refresh();
    if (!accountsPanel.hidden && !editTarget) void showAccounts();
    if (!detail || detail.tabId !== tabs.active) return;
    if (detail.type === 'saved' && accountsPanel.hidden) notice(detail.updated ? '密码已更新' : '密码已保存', detail);
    if (detail.type === 'error') notice(detail.message || '保存账号失败，请重试');
    if (detail.type === 'login') loginNotice(detail.status);
  });
  void changeTabs('tabs:list', {}, true);
  void updateSound();
}

module.exports = { mountAccounts };
