'use strict';

// Self-contained Start Page renderer for the microclient shell.
// Serialized via mountStartPage.toString() into Electron's shell document,
// so all helpers, styles, and icons must stay inside mountStartPage.
function mountStartPage(container, api) {
  const { request, onOpenTab, onReturnToGame, onNotice } = api;

  let backgroundRequest = 0;
  async function refreshBackground() {
    const ticket = ++backgroundRequest;
    const image = await request({ action: 'accounts:background' }).catch(() => '');
    if (ticket !== backgroundRequest) return;
    container.style.background = typeof image === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image)
      ? 'linear-gradient(#16120d66,#100e0b99),url("' + image + '") center / cover no-repeat' : '';
  }
  const style = document.createElement('style');
  style.textContent = `
    .sgs-start-page {
      position:absolute; top:30px; right:0; bottom:50px; left:0; z-index:4;
      overflow-y:auto; overflow-x:hidden;
      background:
        radial-gradient(ellipse 80% 55% at 22% 0%, rgba(164, 126, 66, 0.14), transparent 62%),
        radial-gradient(ellipse 70% 50% at 85% 10%, rgba(124, 92, 46, 0.10), transparent 60%),
        linear-gradient(180deg, #1d1812 0%, #16130f 55%, #12100d 100%);
      color:#eadbc0; font:12px/1.5 "Microsoft YaHei","PingFang SC",sans-serif;
      user-select:none;
    }
    .sgs-start-page[hidden], .sgs-sp-grid[hidden], [data-sp-feedback-center][hidden] { display:none !important }
    .sgs-start-page *, .sgs-start-page *::before, .sgs-start-page *::after { box-sizing:border-box }
    /* Stock index_wd.html sets global "img, p { position:absolute }". Reset inside Start Page. */
    .sgs-start-page p, .sgs-start-page img, .sgs-start-page h1 {
      position:static !important; left:auto; top:auto; right:auto; bottom:auto; margin:0;
    }
    .sgs-start-page::-webkit-scrollbar, .sgs-start-page *::-webkit-scrollbar { width:6px; height:6px }
    .sgs-start-page::-webkit-scrollbar-thumb, .sgs-start-page *::-webkit-scrollbar-thumb {
      background:#5f4b30; border-radius:4px;
    }
    .sgs-start-page::-webkit-scrollbar-thumb:hover, .sgs-start-page *::-webkit-scrollbar-thumb:hover {
      background:#8d6e41;
    }
    .sgs-sp-wrap {
      max-width:1480px; margin:0 auto; padding:18px 22px 24px;
      display:flex; flex-direction:column; gap:14px;
    }
    .sgs-start-page[data-feedback-open] .sgs-sp-wrap { max-width:1124px }
    .sgs-start-page[data-feedback-open] .sgs-sp-header-actions .sgs-sp-segment,
    .sgs-start-page[data-feedback-open] [data-sp-summary] { display:none }
    .sgs-sp-header {
      display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px;
      padding-bottom:14px; border-bottom:1px solid rgba(138, 108, 63, 0.34);
    }
    .sgs-sp-brand { display:flex; flex-direction:column; gap:3px; min-width:0 }
    .sgs-sp-title-row { display:flex; align-items:center; gap:9px; flex-wrap:wrap }
    .sgs-sp-title { margin:0; font-size:19px; font-weight:700; color:#f6e3ba; letter-spacing:.02em }
    .sgs-sp-badge {
      display:inline-flex; align-items:center; height:20px; padding:0 7px; border-radius:999px;
      background:rgba(196, 152, 78, 0.16); border:1px solid rgba(206, 165, 92, 0.42);
      color:#e8c783; font-size:11px; font-weight:600; white-space:nowrap;
    }
    .sgs-sp-sub { margin:0; color:#b8a78c; font-size:12px }
    .sgs-sp-header-actions { display:flex; align-items:center; gap:10px; flex-wrap:wrap }
    .sgs-sp-segment {
      display:inline-flex; align-items:center; gap:2px; padding:2px;
      border-radius:8px; background:#15120e; border:1px solid #4c3d29;
    }
    .sgs-sp-segment-label { padding:0 7px; color:#c6b497; font-size:12px; white-space:nowrap }
    .sgs-sp-segment button {
      height:26px; padding:0 10px; border:1px solid transparent; border-radius:6px;
      background:transparent; color:#cbb99a; cursor:pointer; font:inherit; white-space:nowrap;
      transition:background .12s, color .12s, border-color .12s;
    }
    .sgs-sp-segment button:hover:not(:disabled) { color:#ffebbd; background:rgba(92, 70, 42, 0.4) }
    .sgs-sp-segment button[aria-pressed=true] {
      background:linear-gradient(180deg, #4b3821, #382917); border-color:#8f6f42;
      color:#ffe6ad; font-weight:600;
    }
    .sgs-start-page button.sgs-sp-btn {
      display:inline-flex; align-items:center; justify-content:center; gap:6px;
      height:30px; min-width:auto; padding:0 12px; border-radius:7px; border:1px solid #5c4930;
      background:linear-gradient(180deg, #32271b, #241d15); color:#ecd9b6;
      font:inherit; cursor:pointer; white-space:nowrap;
      transition:background .12s, border-color .12s, color .12s;
    }
    .sgs-start-page button.sgs-sp-btn:hover:not(:disabled) { background:#443422; border-color:#9e7b47; color:#ffefca }
    .sgs-start-page button:focus-visible, .sgs-start-page input:focus-visible {
      outline:2px solid #e6bf73; outline-offset:1px;
    }
    .sgs-start-page button.sgs-sp-btn:disabled { opacity:.5; cursor:default }
    .sgs-start-page button.sgs-sp-btn-primary {
      background:linear-gradient(180deg, #5e4422, #433018); border-color:#ad854b;
      color:#ffebba; font-weight:600;
    }
    .sgs-start-page button.sgs-sp-btn-primary:hover:not(:disabled) {
      background:linear-gradient(180deg, #705129, #513a1d); border-color:#d2a866; color:#fff5d6;
    }
    .sgs-start-page button.sgs-sp-btn-ghost {
      background:transparent; border-color:transparent; color:#cab89a; height:26px; padding:0 8px;
    }
    .sgs-start-page button.sgs-sp-btn-ghost:hover:not(:disabled) { background:#352a1d; border-color:#5a472e; color:#ffebbd }
    .sgs-start-page button.sgs-sp-btn-sm { height:26px; padding:0 9px; font-size:11.5px }
    .sgs-start-page button.sgs-sp-icon-btn {
      display:inline-flex; align-items:center; justify-content:center;
      width:26px; min-width:26px; height:26px; padding:0; border-radius:6px; border:1px solid transparent;
      background:transparent; color:#bfb096; cursor:pointer; flex:none;
    }
    .sgs-start-page button.sgs-sp-icon-btn:hover:not(:disabled) { background:#3a2d1e; border-color:#685234; color:#ffe7b2 }
    .sgs-start-page button.sgs-sp-icon-btn[data-danger]:hover:not(:disabled) { color:#f2a89b; border-color:#7d473d; background:#3a221d }
    .sgs-start-page button.sgs-sp-icon-btn svg { width:14px; height:14px }

    .sgs-sp-grid {
      display:grid; grid-template-columns:minmax(0, 1.06fr) minmax(0, 1fr); gap:14px; align-items:start;
    }
    .sgs-sp-col { display:flex; flex-direction:column; gap:14px; min-width:0 }
    .sgs-sp-panel {
      background:linear-gradient(180deg, rgba(38, 31, 23, 0.94), rgba(26, 22, 17, 0.96));
      border:1px solid #4a3b28; border-radius:11px; padding:14px 15px;
      box-shadow:0 8px 24px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 235, 190, 0.06);
      display:flex; flex-direction:column; gap:12px; min-width:0;
    }
    .sgs-sp-panel-head {
      display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;
    }
    .sgs-sp-panel-title {
      display:flex; align-items:center; gap:7px; font-size:14px; font-weight:600; color:#f4e0b5;
    }
    .sgs-sp-panel-title svg { width:15px; height:15px; color:#d7b26d; flex:none }
    .sgs-sp-caption { color:#a9987d; font-size:11.5px }

    .sgs-sp-pill {
      display:inline-flex; align-items:center; height:18px; padding:0 6px; border-radius:4px;
      background:rgba(210, 169, 96, 0.14); border:1px solid rgba(202, 160, 88, 0.34);
      color:#e2c280; font-size:10.5px; font-weight:600; flex:none; white-space:nowrap;
    }
    .sgs-sp-ellipsis { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }

    /* Saved accounts list */
    .sgs-sp-subhead {
      display:flex; align-items:center; justify-content:space-between; gap:8px;
      font-size:12px; font-weight:600; color:#d7c39d; padding-top:2px;
    }
    .sgs-sp-divider { height:1px; background:rgba(122, 95, 56, 0.28); margin:2px 0 }
    .sgs-sp-rows { display:flex; flex-direction:column; gap:4px; max-height:clamp(162px,calc(100vh - 492px),380px); overflow-y:auto; padding-right:3px }
    .sgs-sp-row {
      display:flex; align-items:center; gap:8px; padding:7px 8px; border-radius:7px; flex:none;
      background:rgba(23, 19, 14, 0.62); border:1px solid transparent; min-width:0; min-height:47px;
      transition:border-color .12s, background .12s;
    }
    .sgs-sp-row:hover { border-color:#695234; background:#261f17 }
    .sgs-sp-row-info { flex:1; min-width:0; display:flex; flex-direction:column; gap:1px }
    .sgs-sp-row-main { display:flex; align-items:center; gap:6px; min-width:0 }
    .sgs-sp-row-title { font-weight:600; color:#f1dfb9; font-size:12.5px }
    .sgs-sp-row-sub { color:#b4a388; font-size:11.5px }
    .sgs-sp-row-actions { display:flex; align-items:center; gap:4px; flex:none }
    .sgs-sp-empty {
      padding:10px 12px; border-radius:8px; border:1px dashed #473927;
      background:rgba(20, 17, 13, 0.5); color:#a8987e; font-size:12px;
    }

    /* PC / Web channel launch cards */
    .sgs-sp-pc-grid { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:9px }
    .sgs-start-page button.sgs-sp-card {
      display:flex; align-items:center; justify-content:flex-start; gap:11px;
      height:auto; min-height:58px; padding:11px 12px; text-align:left;
      border-radius:9px; border:1px solid #4d3d29;
      background:linear-gradient(180deg, #2b2319, #201a13);
      color:#f0dfbc; cursor:pointer; font:inherit; min-width:0;
      transition:transform .1s, border-color .14s, background .14s, box-shadow .14s;
    }
    .sgs-start-page button.sgs-sp-card:hover {
      border-color:#a6824b; background:linear-gradient(180deg, #3a2d1e, #292117);
      box-shadow:0 6px 16px rgba(0, 0, 0, 0.34);
    }
    .sgs-sp-card-icon {
      width:36px; height:36px; border-radius:9px; flex:none;
      display:flex; align-items:center; justify-content:center;
      background:rgba(206, 165, 92, 0.12); border:1px solid rgba(206, 165, 92, 0.28);
    }
    .sgs-sp-card-icon svg { width:22px; height:22px }
    .sgs-sp-card-body { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px }
    .sgs-sp-card-name { font-size:13.5px; font-weight:600; color:#f7e4bc }
    .sgs-sp-card-desc { font-size:11px; color:#b3a186; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }

    /* Android channel switcher */
    .sgs-sp-ch-tabs {
      display:grid; grid-template-columns:repeat(5, minmax(0, 1fr)); gap:6px;
    }
    .sgs-start-page button.sgs-sp-ch-tab {
      position:relative; display:flex; flex-direction:column; align-items:center; justify-content:center;
      gap:5px; height:auto; min-height:62px; padding:9px 4px; border-radius:9px; border:1px solid #483a28;
      background:#201a14; color:#cbb99a; cursor:pointer; font:inherit; min-width:0;
      transition:border-color .12s, background .12s, color .12s;
    }
    .sgs-start-page button.sgs-sp-ch-tab:hover { background:#2d241a; border-color:#7d623c; color:#ffe7b5 }
    .sgs-start-page button.sgs-sp-ch-tab[aria-selected=true] {
      background:linear-gradient(180deg, #42311d, #2d2317); border-color:#c29a58;
      color:#ffebb9; font-weight:600; box-shadow:inset 0 1px 0 rgba(255, 232, 178, 0.16);
    }
    .sgs-start-page button.sgs-sp-ch-tab svg { width:24px; height:24px; flex:none }
    .sgs-start-page button.sgs-sp-ch-tab span { font-size:11.5px; white-space:nowrap }
    .sgs-sp-ch-count {
      position:absolute; top:4px; right:5px; min-width:15px; height:15px; padding:0 4px;
      border-radius:999px; background:#5c4524; border:1px solid #9e7a45;
      color:#ffebba; font-size:10px; line-height:13px; text-align:center; font-weight:600;
    }

    .sgs-sp-android-box {
      display:flex; flex-direction:column; gap:10px;
      padding:12px; border-radius:9px; background:rgba(19, 16, 12, 0.72); border:1px solid #3f3222;
    }
    .sgs-sp-android-hint { margin:0; color:#c1b094; font-size:12px; line-height:1.5 }
    .sgs-sp-actions-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap }

    /* Live QR / Status / Picker stage */
    .sgs-sp-stage {
      display:flex; flex-direction:column; gap:10px; padding:12px; border-radius:9px;
      background:#1a1510; border:1px solid #6b5333;
    }
    .sgs-sp-stage[hidden] { display:none }
    .sgs-sp-stage[data-error] { border-color:#8c483d; background:#231614 }
    .sgs-sp-stage-row { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap }
    .sgs-sp-stage-msg { color:#f0dcaf; font-size:12px; overflow-wrap:anywhere }
    .sgs-sp-stage[data-error] .sgs-sp-stage-msg { color:#f4b0a3 }
    .sgs-sp-qr-wrap { display:flex; align-items:center; gap:14px; flex-wrap:wrap }
    .sgs-sp-qr-frame {
      width:184px; height:184px; padding:8px; border-radius:9px; background:#ffffff;
      border:2px solid #c7a25f; flex:none; display:flex; align-items:center; justify-content:center;
    }
    .sgs-sp-qr-frame img { width:100%; height:100%; display:block }
    .sgs-sp-qr-meta { flex:1; min-width:160px; display:flex; flex-direction:column; gap:8px }
    .sgs-sp-qr-tip { color:#cbb898; font-size:12px; line-height:1.5 }
    .sgs-sp-picker { display:flex; flex-direction:column; gap:6px }
    .sgs-start-page .sgs-sp-picker button.sgs-sp-btn {
      justify-content:space-between; width:100%; height:auto; min-height:36px; padding:7px 11px;
      text-align:left;
    }

    /* Local account editor */
    .sgs-start-page input.sgs-sp-input {
      flex:1 1 auto; min-width:0; height:28px; padding:0 8px; border-radius:6px;
      border:1px solid #645035; background:#14110d; color:#f2e2c2; font:inherit; user-select:text;
    }
    .sgs-start-page input.sgs-sp-input::placeholder { color:#99886d }
    .sgs-start-page input.sgs-sp-input:focus { border-color:#d5a458; outline:none; box-shadow:0 0 0 2px #d9ac5528 }
    .sgs-start-page button:focus { outline:1px solid #d2ad65; outline-offset:-2px }
    .sgs-start-page button:focus:not(:focus-visible) { outline:none }
    .sgs-sp-quick, .sgs-sp-filter, .sgs-sp-auto, .sgs-sp-footer, .sgs-sp-buttons {
      display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0
    }
    .sgs-sp-quick, .sgs-sp-auto, .sgs-sp-footer { justify-content:space-between }
    .sgs-sp-auto { border-top:1px solid #473923; padding-top:10px; color:#cdbb9e }
    .sgs-start-page button.sgs-sp-switch { font-size:12px; min-height:28px; padding:0 4px; gap:6px }
    .sgs-sp-switch::after { content:""; width:30px; height:17px; border:1px solid #72634c; border-radius:9px;
      background:radial-gradient(circle at 7.5px center,#cebea1 5px,transparent 6px),#16130f }
    .sgs-sp-switch[aria-checked=true]::after { border-color:#d3ac6a;
      background:radial-gradient(circle at 20.5px center,#ffe9b3 5px,transparent 6px),#805d2d }
    .sgs-sp-filter .sgs-sp-segment button { padding:0 8px }
    .sgs-sp-filter .sgs-sp-find { flex:1 1 128px; min-width:0; position:relative; display:flex; align-items:center }
    .sgs-sp-find svg { position:absolute; left:8px; width:14px; height:14px; color:#b49a6f }
    .sgs-sp-find input.sgs-sp-input { width:100%; padding:0 27px; height:32px }
    .sgs-sp-find button { position:absolute; right:3px }
    .sgs-start-page .sgs-sp-find button svg { width:13px; height:13px; left:auto; position:static }
    .sgs-sp-segment button, .sgs-sp-buttons button { flex:none }
    .sgs-start-page .sgs-sp-buttons > button svg, .sgs-sp-btn svg { width:14px; height:14px; flex:none }
    .sgs-sp-error { color:#ffb09b; overflow-wrap:anywhere; line-height:1.6 }
    .sgs-sp-notes { color:#bfae92; font-size:11.5px; line-height:1.55; overflow-wrap:anywhere }
    .sgs-sp-buttons .sgs-sp-btn, .sgs-sp-row-actions .sgs-sp-btn { max-width:100% }
    .sgs-sp-quick .sgs-sp-segment { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); min-width:0; flex:1 1 260px }
    .sgs-sp-quick .sgs-sp-segment button { padding:0 5px }
    .sgs-sp-quick > span { margin-right:4px }
    .sgs-sp-overlay { position:fixed; z-index:20; top:30px; bottom:50px; left:0; right:0;
      overflow:auto; display:flex; padding:14px; background:#0c0a08c9; -webkit-app-region:no-drag }
    .sgs-sp-dialog { width:min(394px,100%); margin:auto; display:flex; flex-direction:column; gap:13px;
      border:1px solid #81643b; border-radius:12px; background:linear-gradient(152deg,#30271b,#1c1812 68%);
      padding:18px; box-shadow:0 18px 54px #000b; overflow-wrap:anywhere }
    .sgs-sp-dialog label { display:flex; flex-direction:column; gap:5px; color:#e0ca9e }
    .sgs-sp-dialog input.sgs-sp-input { height:34px; width:100%; padding:0 10px }
    .sgs-sp-dialog input.sgs-sp-input:read-only { color:#beab88; border-color:#493c2b }
    .sgs-sp-dialog .sgs-sp-segment { align-self:stretch; display:flex }
    .sgs-sp-dialog .sgs-sp-segment button { flex:1 1 0 }
    .sgs-sp-dialog .sgs-sp-footer { justify-content:flex-end; border-top:1px solid #53412a; padding-top:12px }
    .sgs-start-page .sgs-sp-dialog button[data-danger] { border-color:#94513c; background:#542c22; color:#ffd0bd }
    .sgs-sp-dialog [data-sp-account-description] { color:#d5c3a3; font-size:12px; line-height:1.65 }
    .sgs-sp-limit { max-width:100%; white-space:normal }
    .sgs-sp-ch-tab[aria-selected=true]::after { content:""; position:absolute; bottom:0; width:20px; height:2px; background:#ebc779; border-radius:3px }
    .sgs-sp-gear .sgs-sp-btn { font-variant-numeric:tabular-nums }
    .sgs-sp-gear .sgs-sp-btn[data-error] { color:#ffb09b }
    .sgs-start-page button.sgs-sp-adv-toggle {
      align-self:flex-start; height:auto; min-width:auto; background:none; border:0; padding:2px 0; color:#a9967a;
      cursor:pointer; font:inherit; font-size:11.5px; display:inline-flex; align-items:center; gap:5px;
    }
    .sgs-start-page button.sgs-sp-adv-toggle:hover { background:none; color:#e8ca89 }
    .sgs-sp-adv-box {
      display:flex; flex-direction:column; gap:6px; padding-top:6px;
      border-top:1px solid rgba(122, 95, 56, 0.25);
    }
    .sgs-sp-adv-box[hidden] { display:none }

    @media (max-height:760px), (max-width:1020px) {
      .sgs-sp-wrap { padding:12px 16px 16px; gap:11px }
      .sgs-sp-header { padding-bottom:10px }
      .sgs-sp-grid, .sgs-sp-col { gap:11px }
      .sgs-sp-panel { padding:11px 12px; gap:9px }
      .sgs-start-page button.sgs-sp-card { min-height:52px; padding:8px; gap:7px }
      .sgs-sp-android-box { gap:8px; padding:9px }
    }
    @media (max-width: 820px) {
      .sgs-sp-grid { grid-template-columns:minmax(0, 1fr) }
      .sgs-sp-rows { max-height:216px }
    }
    @media (max-width: 540px) {
      .sgs-sp-wrap { padding:14px 12px 20px }
      .sgs-sp-sub { display:none }
      .sgs-sp-header, .sgs-sp-header-actions { gap:8px }
      .sgs-sp-filter .sgs-sp-segment { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); width:100% }
      .sgs-sp-filter .sgs-sp-segment button { padding:0 3px }
      .sgs-sp-quick .sgs-sp-segment { grid-template-columns:repeat(2,minmax(0,1fr)) }
    }
    @media (max-width: 400px) {
      .sgs-sp-wrap { padding:9px 7px 14px }
      .sgs-sp-panel { padding:9px; gap:8px }
      .sgs-sp-row { flex-wrap:wrap; gap:4px; padding:6px }
      .sgs-sp-row-info { flex-basis:100% }
      .sgs-sp-row-actions { margin-left:auto }
      .sgs-sp-pc-grid { grid-template-columns:minmax(0, 1fr) }
      .sgs-sp-ch-tabs { grid-template-columns:repeat(3, minmax(0, 1fr)) }
      .sgs-sp-dialog { padding:12px }
      .sgs-sp-segment button { padding:0 5px }
      .sgs-sp-segment-label { padding:0 3px }
      .sgs-sp-qr-frame { max-width:100%; height:auto }
      .sgs-sp-qr-frame img { height:auto }
      .sgs-sp-qr-meta { min-width:0; flex-basis:100% }
      .sgs-start-page .sgs-sp-android-box button.sgs-sp-btn { max-width:100%; white-space:normal; height:auto; min-height:28px }
      .sgs-sp-subhead { flex-wrap:wrap }
    }
    @media (max-width: 274px) {
      .sgs-sp-header-actions .sgs-sp-segment-label { display:none }
    }
    .sgs-sp-grid { grid-template-columns:minmax(0, 30fr) minmax(0, 45fr) minmax(0, 25fr) }
    .sgs-sp-panel { background:linear-gradient(145deg,#202025,#17191d); border-color:#454137; box-shadow:0 5px 18px #0003 }
    .sgs-sp-main .sgs-sp-panel { border-top:2px solid #b99b5b }
    .sgs-sp-main .sgs-sp-rows { max-height:clamp(210px,calc(100vh - 290px),740px) }
    .sgs-sp-filter { flex-direction:column; align-items:stretch }
    .sgs-sp-filter .sgs-sp-find { flex:0 0 auto; order:-1 }
    .sgs-sp-filter .sgs-sp-segment { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)) }
    .sgs-sp-filter .sgs-sp-segment button { padding:0 2px }
    .sgs-sp-auto { border:0; padding:0; font-size:14px; color:#f4e0b5; font-weight:600 }
    .sgs-sp-auto .sgs-sp-buttons { display:grid; width:100%; grid-template-columns:repeat(2,minmax(0,1fr)) }
    .sgs-sp-auto + p { border-left:2px solid #967746; padding-left:10px }
    .sgs-sp-gear .sgs-sp-buttons { width:100% }
    .sgs-sp-gear .sgs-sp-btn { flex:auto }
    .sgs-sp-dialog .sgs-sp-segment { flex-wrap:wrap }
    @media (max-width:1110px) {
      .sgs-sp-grid { grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) }
      .sgs-sp-main { grid-row:span 2 }
    }
    @media (max-width:820px) {
      .sgs-sp-grid { grid-template-columns:minmax(0,1fr) }
      .sgs-sp-main { order:-1; grid-row:auto }
      .sgs-sp-main .sgs-sp-rows { max-height:260px }
    }
    @media (max-width:450px) {
      .sgs-sp-dialog .sgs-sp-segment button { flex-basis:40% }
      .sgs-sp-filter .sgs-sp-segment { grid-template-columns:repeat(3,minmax(0,1fr)) }
    }
    @media (prefers-reduced-motion:reduce) { .sgs-start-page * { transition:none !important; animation:none !important } }
  `;
  document.head.append(style);

  const svgIcon = (pathD, vb = '0 0 24 24') =>
    `<svg viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${pathD}</svg>`;

  const ICONS = {
    accounts: svgIcon('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5a3 3 0 0 1 0 6m2 3a6 6 0 0 1 3.5 5.5"/>'),
    add: svgIcon('<path d="M5 12h14M12 5v14"/>'),
    search: svgIcon('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>'),
    sound: svgIcon('<path d="M3 9v6h4l5 4V5L7 9ZM16 9a4 4 0 0 1 0 6M19 5a9 9 0 0 1 0 14"/>'),
    screen: svgIcon('<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>'),
    clock: svgIcon('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M5 3 2 6m17-3 3 3"/>'),
    settings: svgIcon('<path d="M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>'),
    grid: svgIcon('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
    phone: svgIcon('<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18h3"/>'),
    edit: svgIcon('<path d="m4 16-1 5 5-1L20 8l-4-4ZM14 6l4 4"/>'),
    trash: svgIcon('<path d="M5 7h14m-9-3h4m-7 3 1 13h8l1-13m-7 3v7m4-7v7"/>'),
    close: svgIcon('<path d="m6 6 12 12M18 6 6 18"/>'),
    official: `<svg viewBox="0 0 36 36" aria-hidden="true"><rect x="2" y="2" width="32" height="32" rx="9" fill="#6b4b22"/><path d="M18 7.5 27 12v6.4c0 5.5-3.8 9.2-9 10.6-5.2-1.4-9-5.1-9-10.6V12l9-4.5Z" fill="none" stroke="#f7df9f" stroke-width="2.2"/><path d="M18 12.5v10m-4.2-5.5h8.4" stroke="#f7df9f" stroke-width="2.2" stroke-linecap="round"/></svg>`,
    p4399: `<svg viewBox="0 0 36 36" aria-hidden="true"><rect x="2" y="2" width="32" height="32" rx="9" fill="#d97706"/><text x="18" y="22.5" text-anchor="middle" fill="#fff" font-size="11.5" font-weight="700" font-family="Microsoft YaHei,sans-serif">4399</text></svg>`,
    kuaiwan: `<svg viewBox="0 0 36 36" aria-hidden="true"><rect x="2" y="2" width="32" height="32" rx="9" fill="#0d9488"/><path d="M11 24V12h3v5.4l5.4-5.4h4l-6 5.9 6.4 6.1h-4.1l-5.7-5.5V24H11Z" fill="#fff"/></svg>`,
    baidu: `<svg viewBox="0 0 36 36" aria-hidden="true"><rect x="2" y="2" width="32" height="32" rx="9" fill="#2563eb"/><circle cx="13" cy="14" r="2.2" fill="#fff"/><circle cx="18" cy="11.5" r="2.2" fill="#fff"/><circle cx="23" cy="14" r="2.2" fill="#fff"/><path d="M12.5 22.8c0-3 2.4-5.1 5.5-5.1s5.5 2.1 5.5 5.1c0 1.8-1.4 2.8-3.4 2.8h-4.2c-2 0-3.4-1-3.4-2.8Z" fill="#fff"/></svg>`,
    xiaomi: `<svg viewBox="0 0 36 36" aria-hidden="true"><rect x="2" y="2" width="32" height="32" rx="9" fill="#FF6900"/><path d="M9.5 24.5V12.5h9.2c2.2 0 3.6 1.3 3.6 3.5v8.5h-2.9v-7.9c0-1-.5-1.5-1.5-1.5h-5.5v9.4H9.5zm4.5 0v-6.6h2.8v6.6H14zm10.1 0V12.5h2.9v12h-2.9z" fill="#fff"/></svg>`,
    oppo: `<svg viewBox="0 0 36 36" aria-hidden="true"><rect x="2" y="2" width="32" height="32" rx="9" fill="#1EA858"/><ellipse cx="18" cy="18" rx="8.6" ry="5.6" fill="none" stroke="#fff" stroke-width="2.9"/></svg>`,
    vivo: `<svg viewBox="0 0 36 36" aria-hidden="true"><rect x="2" y="2" width="32" height="32" rx="9" fill="#415FFF"/><path d="M10.5 12.2l6.2 12.6c.5 1 2.1 1 2.6 0l6.2-12.6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    huawei: `<svg viewBox="0 0 36 36" aria-hidden="true"><rect x="2" y="2" width="32" height="32" rx="9" fill="#CF0A2C"/><g fill="#fff" transform="translate(18 22.8)"><ellipse cx="0" cy="-8.2" rx="1.7" ry="5.2" transform="rotate(-56)"/><ellipse cx="0" cy="-8.8" rx="1.8" ry="5.6" transform="rotate(-34)"/><ellipse cx="0" cy="-9.2" rx="1.85" ry="5.9" transform="rotate(-11)"/><ellipse cx="0" cy="-9.2" rx="1.85" ry="5.9" transform="rotate(11)"/><ellipse cx="0" cy="-8.8" rx="1.8" ry="5.6" transform="rotate(34)"/><ellipse cx="0" cy="-8.2" rx="1.7" ry="5.2" transform="rotate(56)"/></g></svg>`,
    honor: `<svg viewBox="0 0 36 36" aria-hidden="true"><rect x="2" y="2" width="32" height="32" rx="9" fill="#0EA5E9"/><path d="M11.2 10.5v15h3.1v-6.2h7.4v6.2h3.1v-15h-3.1v5.9h-7.4v-5.9h-3.1z" fill="#fff"/></svg>`
  };

  const PC_DESC = {
    1: '可保存密码',
    3: '可保存密码',
    5: '可保存密码',
    9: '可保存密码'
  };
  const PC_ICON = { 1: ICONS.official, 3: ICONS.p4399, 5: ICONS.kuaiwan, 9: ICONS.baidu };

  container.className = 'sgs-start-page sgs-microclient-controls';
  container.setAttribute('aria-label', '微端起始页');
  container.innerHTML = `
    <div class="sgs-sp-wrap">
      <header class="sgs-sp-header">
        <div class="sgs-sp-brand">
          <div class="sgs-sp-title-row">
            <h1 class="sgs-sp-title">三国杀 OL 起始页</h1>
            <span class="sgs-sp-badge" data-sp-core-badge hidden></span>
          </div>
          <p class="sgs-sp-sub" data-sp-summary>选择渠道登录，或从本机账号继续游戏</p>
        </div>
        <div class="sgs-sp-header-actions">
          <div class="sgs-sp-segment" role="group" aria-label="启动方式">
            <span class="sgs-sp-segment-label">启动时</span>
            <button type="button" data-sp-startup="blank" disabled title="下次启动先显示起始页">显示起始页</button>
            <button type="button" data-sp-startup="restore" disabled title="下次启动打开退出时的电脑标签，安卓渠道需重新进入">恢复上次会话</button>
          </div>
          <button type="button" class="sgs-sp-btn" data-sp-feedback aria-expanded="false" aria-controls="sgs-feedback-center">工具箱反馈</button>
          <button type="button" class="sgs-sp-btn sgs-sp-btn-primary" data-sp-return hidden>返回游戏</button>
        </div>
      </header>
      <div id="sgs-feedback-center" data-sp-feedback-center hidden></div>
      <div class="sgs-sp-grid">
        <div class="sgs-sp-col">
          <section class="sgs-sp-panel" aria-label="官服与网页渠道">
            <div class="sgs-sp-panel-head">
              <div class="sgs-sp-panel-title">${ICONS.grid}<span>选择渠道</span></div>
              <span class="sgs-sp-caption">新开独立标签</span>
            </div>
            <p class="sgs-sp-notes">点击服务器，在新标签中登录。开启自动保存后，下次可从本机账号启动。</p>
            <div class="sgs-sp-pc-grid" data-sp-pc-channels></div>
          </section>
          <section class="sgs-sp-panel" aria-label="安卓渠道服登录">
            <div class="sgs-sp-panel-head">
              <div class="sgs-sp-panel-title">${ICONS.phone}<span>安卓渠道服</span></div>
              <span class="sgs-sp-caption">授权登录 · 不存密码</span>
            </div>
            <div class="sgs-sp-ch-tabs" role="tablist" aria-label="选择安卓渠道" data-sp-android-tabs></div>
            <div class="sgs-sp-android-box" data-sp-android-body></div>
          </section>
        </div>
        <div class="sgs-sp-col sgs-sp-main">
          <section class="sgs-sp-panel" aria-label="本机账号" data-sp-library>
            <div class="sgs-sp-panel-head">
              <div class="sgs-sp-panel-title">${ICONS.accounts}<span>本机账号</span><span class="sgs-sp-caption" data-sp-total></span></div>
              <button type="button" class="sgs-sp-btn sgs-sp-btn-sm sgs-sp-btn-primary" data-sp-add disabled>${ICONS.add}<span>添加密码</span></button>
            </div>
            <p class="sgs-sp-notes">已有账号可直接启动。也可点「添加密码」手动录入，登录时按渠道要求完成验证。</p>
            <div class="sgs-sp-filter">
              <div class="sgs-sp-segment" role="group" aria-label="账号渠道筛选" data-sp-filters></div>
              <div class="sgs-sp-find">${ICONS.search}
                <input class="sgs-sp-input" data-sp-search type="text" placeholder="搜索账号或备注" aria-label="搜索账号或备注" autocomplete="off" maxlength="128">
                <button type="button" class="sgs-sp-icon-btn" aria-label="清除搜索" title="清除搜索" data-sp-clear hidden>${ICONS.close}</button>
              </div>
            </div>
            <div class="sgs-sp-error" data-sp-read-error role="alert" hidden></div>
            <div class="sgs-sp-error" data-sp-save-error role="alert" hidden></div>
            <div class="sgs-sp-rows" data-sp-pc-accounts aria-label="已保存账号"></div>
          </section>
        </div>
        <div class="sgs-sp-col">
          <section class="sgs-sp-panel" aria-label="密码设置">
            <div class="sgs-sp-auto">
              <span>登录成功后自动保存密码</span>
              <div class="sgs-sp-buttons" data-sp-autosave></div>
            </div>
            <p class="sgs-sp-notes">仅限电脑服密码登录。密码由当前 Windows 用户加密保存，共用此用户的人也能启动账号，公用电脑建议关闭。关闭后已存密码仍保留。</p>
          </section>
          <section class="sgs-sp-panel sgs-sp-gear" aria-label="常用设置">
            <div class="sgs-sp-panel-head">
              <div class="sgs-sp-panel-title">${ICONS.settings}<span>常用设置</span></div>
              <div class="sgs-sp-buttons">
                <button type="button" class="sgs-sp-btn sgs-sp-btn-sm" data-sp-resolution>${ICONS.screen}<span>启动分辨率</span></button>
                <button type="button" class="sgs-sp-btn sgs-sp-btn-sm" data-sp-seckill>${ICONS.clock}定时秒杀</button>
              </div>
            </div>
            <div class="sgs-sp-quick">
              <span>声音</span>
              <div class="sgs-sp-segment" role="group" aria-label="声音播放策略" data-sp-audio></div>
            </div>
          </section>
        </div>
      </div>
    </div>
    <div class="sgs-sp-overlay" data-sp-overlay hidden>
      <form class="sgs-sp-dialog" role="dialog" aria-modal="true" aria-labelledby="sgs-sp-dialog-title" autocomplete="off">
        <div class="sgs-sp-panel-head">
          <strong class="sgs-sp-panel-title" id="sgs-sp-dialog-title"></strong>
          <button type="button" class="sgs-sp-icon-btn" data-sp-dismiss aria-label="关闭" title="关闭">${ICONS.close}</button>
        </div>
        <div class="sgs-sp-segment" data-sp-account-channels role="group" aria-label="保存到哪个渠道"></div>
        <p data-sp-account-description></p>
        <label>登录账号<input class="sgs-sp-input" data-sp-username maxlength="128" autocomplete="off" spellcheck="false"></label>
        <label><span data-sp-password-label>登录密码</span><input class="sgs-sp-input" data-sp-password type="password" maxlength="256" autocomplete="new-password"></label>
        <label>备注<input class="sgs-sp-input" data-sp-name maxlength="64" placeholder="选填，最多 32 个字" autocomplete="off"></label>
        <div class="sgs-sp-error" role="alert" data-sp-dialog-error hidden></div>
        <div class="sgs-sp-footer">
          <button type="button" class="sgs-sp-btn sgs-sp-btn-ghost" data-sp-cancel>取消</button>
          <button type="submit" class="sgs-sp-btn sgs-sp-btn-primary" data-sp-submit>保存到本机</button>
        </div>
      </form>
    </div>
  `;

  const get = key => container.querySelector('[data-sp-' + key + ']');
  const coreBadge = get('core-badge'), returnBtn = get('return');
  const pcAccountsBox = get('pc-accounts'), pcChannelsBox = get('pc-channels');
  const androidTabsBox = get('android-tabs'), androidBody = get('android-body');
  const search = get('search'), filters = get('filters'), autoBox = get('autosave');
  const overlay = get('overlay'), editor = overlay.querySelector('form');
  const username = get('username'), password = get('password'), note = get('name');
  const submitBtn = get('submit'), addBtn = get('add'), resolution = get('resolution');
  let currentTabs = { active: null, tabs: [], channels: [], androidChannels: [] };
  let pcAccountGroups = [], androidChannels = [], pcError = false, androidError = false;
  let activeAndroid = 'xiaomi';
  let androidFlow = { channel: '', phase: 'idle', message: '', qrDataUrl: '', qrTip: '', subAccounts: null, error: '' };
  let editing = null, filter = 'all', pendingManage = null;
  let advOpen = false, loaded = false, loadGeneration = 0, channelKey, openKey;
  const busyChannels = new Set();
  function control(text, run, css, title) {
    const button = document.createElement('button');
    button.type = 'button';
    if (css) button.className = css;
    button.textContent = text;
    if (title) {
      button.title = title;
      button.setAttribute('aria-label', title);
    }
    button.addEventListener('click', () => run(button));
    return button;
  }
  function iconButton(icon, title, run) {
    const button = control('', run, 'sgs-sp-icon-btn', title);
    button.innerHTML = icon;
    return button;
  }
  function span(css, value) {
    const node = document.createElement('span');
    node.className = css;
    node.textContent = value;
    return node;
  }
  function errorText(target, text) {
    target.textContent = text;
    target.hidden = !text;
  }
  const startupButtons = Array.from(container.querySelectorAll('[data-sp-startup]'));
  for (const button of startupButtons) button.addEventListener('click', () => api.onStartup(button.dataset.spStartup));
  const soundButtons = new Map();
  for (const [mode, label] of [['first','首个标签'], ['active','活跃窗口'], ['all','全部播放'], ['muted','全部静音']]) {
    const button = control(label, () => api.onSound(mode), '', api.soundLabels.get(mode));
    button.dataset.spSound = mode;
    button.disabled = true;
    get('audio').append(button);
    soundButtons.set(mode, button);
  }
  const pendingSettings = new Set();
  function setPreference(key, mode, busy = pendingSettings.has(key)) {
    if (!mode) return;
    if (busy) pendingSettings.add(key);
    else pendingSettings.delete(key);
    if (key === 'startupMode') {
      for (const button of startupButtons) {
        button.setAttribute('aria-pressed', String(mode === button.dataset.spStartup));
        button.disabled = busy;
      }
      get('summary').textContent = mode === 'restore'
        ? '下次恢复退出时的电脑标签和选中页，安卓渠道需重新进入。'
        : '首次登录请选择渠道。多开时，回到起始页再启动另一个账号。';
    } else if (key === 'audioMode') {
      for (const [id, button] of soundButtons) {
        button.setAttribute('aria-pressed', String(mode === id));
        button.disabled = busy;
      }
    }
  }
  function setResolution(state) {
    const value = state?.selected;
    const label = value === 'screen' ? '本机分辨率' : value === 'auto' ? '自动' : value?.replace('x', ' × ');
    resolution.querySelector('span').textContent = label ? '启动大小 · ' + label : '启动分辨率';
    resolution.toggleAttribute('data-error', state?.available === false);
    if (state?.available === false) resolution.querySelector('span').textContent = '超出屏幕 · 暂用自动';
    resolution.title = (label ? '启动分辨率 ' + label : '调整启动分辨率') + '，下次启动生效';
  }
  resolution.addEventListener('click', () => api.onSettings('resolution'));
  get('seckill').addEventListener('click', () => api.onSettings('seckill'));

  function renderCoreBadge(status) {
    const scriptVer = status?.script?.version || '';
    const runtimeVer = status?.runtime?.version || '';
    if (!scriptVer) {
      coreBadge.hidden = true;
      return;
    }
    coreBadge.hidden = false;
    coreBadge.textContent = '核心 ' + scriptVer;
    coreBadge.title = runtimeVer ? `核心 ${scriptVer} · 微端底层 ${runtimeVer}` : `核心 ${scriptVer}`;
  }

  window.addEventListener('sgs-toolbox-core-state', event => {
    if (event.detail) renderCoreBadge(event.detail);
  });

  returnBtn.addEventListener('click', () => onReturnToGame?.());
  const feedback = get('feedback'), center = get('feedback-center');
  function toggleFeedback(open) {
    if (!open && center.hidden) return;
    container.toggleAttribute('data-feedback-open', open);
    container.querySelector('.sgs-sp-title').textContent = open ? '工具箱反馈' : '三国杀 OL 起始页';
    container.querySelector('.sgs-sp-grid').hidden = open;
    center.hidden = !open;
    feedback.textContent = open ? '返回起始页' : '工具箱反馈';
    feedback.setAttribute('aria-expanded', String(open));
    container.scrollTop = 0;
    if (open) center.dispatchEvent(new CustomEvent('sgs-start-feedback', { bubbles: true }));
  }
  feedback.addEventListener('click', () => toggleFeedback(center.hidden));
  center.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
    event.preventDefault();
    toggleFeedback(false);
    feedback.focus();
  });
  function channelLabel(id) {
    return currentTabs.channels?.find(c => c.id === id)?.name ||
      currentTabs.androidChannels?.find(c => c.id === id)?.name ||
      androidChannels.find(c => c.id === id)?.name || String(id);
  }

  function manage(channel) {
    if (channel !== undefined && !loaded) {
      pendingManage = channel;
      return;
    }
    filter = pcAccountGroups.some(group => group.id === channel) ? String(channel) : 'all';
    search.value = '';
    renderAccounts();
    get('library').scrollIntoView({ block: 'nearest' });
    if (channel !== undefined) {
      if (addBtn.disabled) return onNotice?.('当前无法读取本机密码，请检查 Windows 用户或稍后重试。');
      openEditor('add', null, channel);
    } else search.focus();
  }
  for (const [id, label] of [['all', '全部'], ['1', '官服'], ['3', '4399'], ['5', '快玩'], ['9', '百度'], ['android', '安卓']]) {
    const button = control(label, () => {
      filter = id;
      renderAccounts();
    });
    button.dataset.spFilter = id;
    filters.append(button);
  }
  search.addEventListener('input', () => renderAccounts());
  get('clear').addEventListener('click', () => { search.value = ''; renderAccounts(); search.focus(); });
  search.addEventListener('keydown', event => {
    if (event.key === 'Escape' && search.value) { event.stopPropagation(); get('clear').click(); }
  });
  addBtn.addEventListener('click', () => {
    if (filter === 'android') {
      const selected = androidTabsBox.querySelector('[aria-selected=true]');
      androidBody.parentElement.scrollIntoView({ block: 'nearest' });
      selected?.focus({ preventScroll: true });
    } else openEditor('add', null, Number(filter));
  });
  function renderSavingOptions() {
    const active = document.activeElement?.dataset?.spSave;
    autoBox.textContent = '';
    for (const group of pcAccountGroups) {
      const button = control(group.name, async node => {
        const enable = group.autoSave === false;
        const id = group.id;
        if (busyChannels.has(id)) return;
        busyChannels.add(id);
        node.disabled = true;
        try {
          const result = await request({ action: 'accounts:auto-save', channelId: id, enabled: enable });
          if (result !== enable) throw new Error();
          for (const item of pcAccountGroups) if (item.id === id) item.autoSave = result;
          onNotice?.(group.name + (enable ? '已开启密码自动保存' : '已关闭自动保存，原有密码保留'));
        } catch (_) { onNotice?.('自动保存设置未能更改，请重试。'); }
        finally {
          busyChannels.delete(id);
          renderSavingOptions();
          renderPcChannels();
          if (document.activeElement === document.body) autoBox.querySelector('[data-sp-save="' + id + '"]')?.focus();
        }
      }, 'sgs-sp-switch');
      button.setAttribute('role', 'switch');
      button.setAttribute('aria-checked', String(group.autoSave !== false));
      button.dataset.spSave = String(group.id);
      button.disabled = busyChannels.has(group.id);
      button.setAttribute('aria-label', group.name + '登录成功后自动保存密码');
      button.title = group.name + (group.autoSave !== false ? '已开启' : '已关闭') + '，只对原生密码登录生效';
      autoBox.append(button);
      if (active === String(group.id)) button.focus();
    }
    autoBox.parentElement.hidden = !pcAccountGroups.length;
  }
  function renderAccounts(keepScroll = false) {
    const scroll = pcAccountsBox.scrollTop;
    const all = [];
    const errors = [];
    const saveErrors = [];
    if (pcError) errors.push('电脑账号暂时无法读取。');
    if (androidError) errors.push('安卓账号暂时无法读取。');
    for (const group of pcAccountGroups) {
      if (group.unavailable) errors.push(group.name + '密码库无法读取，原文件已保留。请检查 Windows 登录用户。');
      else if (group.saveError) saveErrors.push(group.name + '上次登录的' + group.saveError);
      for (const item of group.accounts) all.push({ ...item, title: item.name || item.username,
        subtitle: item.name ? item.username : '', channelId: group.id, channelName: group.name });
    }
    for (const ch of androidChannels) {
      for (const item of ch.accounts) all.push({ ...item, channelId: ch.id, channelName: ch.name, android: true });
    }
    errorText(get('read-error'), errors.join(' '));
    errorText(get('save-error'), saveErrors.length ? saveErrors.join(' ') + '请再用密码登录或手动添加。' : '');
    if (errors.length) get('read-error').append(control('重试', refreshData, 'sgs-sp-btn sgs-sp-btn-ghost'));
    const mobile = filter === 'android';
    addBtn.querySelector('span').textContent = mobile ? '添加渠道账号' : '添加密码';
    addBtn.disabled = mobile ? !androidChannels.length :
      !pcAccountGroups.some(group => !group.unavailable && (filter === 'all' || filter === String(group.id)));
    addBtn.title = mobile ? '前往安卓渠道服进行授权' :
      addBtn.disabled ? '请先检查当前渠道的密码库' : '选择电脑服，填写账号和密码';
    for (const node of filters.children) {
      const key = node.dataset.spFilter;
      node.setAttribute('aria-pressed', String(filter === key));
      node.disabled = key !== 'all' && (key === 'android' ? !androidChannels.length : !pcAccountGroups.some(g => String(g.id) === key));
    }
    const query = search.value.trim().toLowerCase();
    get('clear').hidden = !search.value;
    const matches = all.filter(acc => (filter === 'all' || filter === (acc.android ? 'android' : String(acc.channelId))) &&
      (!query || [acc.channelName, acc.title, acc.subtitle, acc.username].join(' ').toLowerCase().includes(query)));
    get('total').textContent = errors.length && !all.length ? '' : (matches.length === all.length ? all.length : matches.length + ' / ' + all.length) + ' 个';
    pcAccountsBox.textContent = '';
    if (!matches.length && (!errors.length || all.length)) {
      const text = query ? '没找到匹配的账号或备注。' : filter === 'android' ? '请先在安卓渠道服完成登录。' :
        '暂无保存的账号。可手动添加密码，或开启自动保存后在原登录页使用密码登录。';
      pcAccountsBox.append(span('sgs-sp-empty', text));
    }
    for (const acc of matches) {
      const row = document.createElement('div');
      row.className = 'sgs-sp-row';
      row.dataset.spAccount = String(acc.channelId);
      const info = span('sgs-sp-row-info', '');
      const main = span('sgs-sp-row-main', '');
      main.append(span('sgs-sp-pill', acc.channelName), span('sgs-sp-row-title sgs-sp-ellipsis', acc.title));
      info.append(main);
      if (acc.subtitle) info.append(span('sgs-sp-row-sub sgs-sp-ellipsis', acc.subtitle));
      info.title = [acc.channelName, acc.title, acc.subtitle].filter(Boolean).join(' · ');
      const actions = span('sgs-sp-row-actions', '');
      const open = currentTabs.tabs.find(tab => tab.channelId === acc.channelId && tab.open &&
        (acc.android ? tab.androidAccountId : tab.accountId) === acc.id);
      const label = open ? (open.login && !acc.android ? '登录' : '切换') : acc.channelId === 'vivo' ? '扫码登录' : '启动';
      const launch = control(label, async node => {
        node.disabled = true;
        try {
          if (open && (acc.android || !open.login)) await onOpenTab('tabs:select', { tabId: open.id });
          else if (acc.android) await enterAndroid(acc.channelId, acc.id);
          else {
            await request({ action: 'accounts:launch', channelId: acc.channelId, id: acc.id });
            onReturnToGame?.();
          }
        } catch (err) { onNotice?.(err?.message || '启动账号失败'); }
        finally { node.disabled = false; }
      }, 'sgs-sp-btn sgs-sp-btn-sm', label + ' ' + acc.channelName + ' · ' + acc.title);
      launch.disabled = acc.android && !open && androidBusy();
      actions.append(launch);
      if (acc.channelId === 'vivo' && !open) {
        const web = control('网页', () => enterAndroid(acc.channelId, acc.id, 'web'), 'sgs-sp-btn sgs-sp-btn-sm', '网页确认 ' + acc.title);
        web.disabled = androidBusy();
        actions.append(web);
      }
      const edit = iconButton(ICONS.edit, (acc.android ? '修改备注 ' : '修改备注或密码 ') + acc.title, () => openEditor('edit', acc));
      const del = iconButton(ICONS.trash, '删除 ' + acc.title, () => openEditor('delete', acc));
      del.setAttribute('data-danger', '');
      actions.append(edit, del);
      row.append(info, actions);
      pcAccountsBox.append(row);
    }
    pcAccountsBox.scrollTop = keepScroll ? scroll : 0;
  }

  function renderPcChannels() {
    const key = JSON.stringify([currentTabs.channels.map(ch => [ch.id, ch.name]), pcError,
      pcAccountGroups.map(group => [group.id, group.unavailable, group.autoSave])]);
    if (key === channelKey) return;
    channelKey = key;
    pcChannelsBox.textContent = '';
    for (const ch of currentTabs.channels || []) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'sgs-sp-card';
      card.dataset.spChannel = String(ch.id);
      const iconWrap = document.createElement('span');
      iconWrap.className = 'sgs-sp-card-icon';
      iconWrap.innerHTML = PC_ICON[ch.id] || ICONS.official;
      const body = document.createElement('span');
      body.className = 'sgs-sp-card-body';
      const name = document.createElement('span');
      name.className = 'sgs-sp-card-name';
      name.textContent = ch.name;
      const desc = document.createElement('span');
      desc.className = 'sgs-sp-card-desc';
      const group = pcAccountGroups.find(group => group.id === ch.id);
      desc.textContent = (group?.unavailable || pcError && [1, 3, 5, 9].includes(ch.id)) ? '本机密码暂不可用'
        : group?.autoSave === false ? '仅手动保存密码' : PC_DESC[ch.id] || '打开渠道登录页';
      card.title = ch.name + ' · ' + desc.textContent;
      body.append(name, desc);
      card.append(iconWrap, body);
      card.addEventListener('click', () => {
        void onOpenTab?.('tabs:create', { channelId: ch.id });
      });
      pcChannelsBox.append(card);
    }
  }

  function closeEditor(restoreFocus = true) {
    const previous = editing;
    editing = null;
    password.value = username.value = note.value = '';
    overlay.hidden = true;
    container.style.overflowY = '';
    errorText(get('dialog-error'), '');
    if (restoreFocus && previous) (previous.focus?.isConnected ? previous.focus : addBtn).focus();
  }

  function openEditor(mode, account, preferred) {
    const adding = mode === 'add', removing = mode === 'delete';
    const groups = pcAccountGroups.filter(group => !group.unavailable);
    if (adding && !groups.length) return;
    const channelId = account?.channelId || groups.find(g => g.id === preferred)?.id || groups[0].id;
    editing = { mode, account, channelId, focus: document.activeElement };
    const name = account?.channelName || channelLabel(channelId);
    editor.querySelector('strong').textContent = adding ? '添加本机密码' : removing ? '删除本机账号' :
      account.android ? '修改账号备注' : '修改本机账号';
    const channels = get('account-channels');
    channels.hidden = !adding;
    channels.textContent = '';
    if (adding) for (const group of groups) {
      const option = control(group.name, node => {
        if (editing.channelId !== group.id) {
          password.value = '';
          editing.channelId = group.id;
          errorText(get('dialog-error'), '');
        }
        for (const btn of channels.children) btn.setAttribute('aria-pressed', String(node === btn));
      });
      option.setAttribute('aria-pressed', String(group.id === channelId));
      channels.append(option);
    }
    get('account-description').textContent = removing ?
      '从本机删除「' + name + ' · ' + account.title + '」？已打开的游戏不会退出。' +
        (account.android ? '' : '该账号未执行的定时秒杀将无法使用此密码。') :
      account?.android ? name + ' · ' + account.title :
      (adding ? '' : name + ' · ') + '仅保存在当前 Windows 用户下。保存时不验证密码，也不会修改游戏密码。';
    username.parentElement.hidden = password.parentElement.hidden = !!account?.android || removing;
    note.parentElement.hidden = removing;
    username.readOnly = !adding;
    username.value = account?.username || '';
    password.value = '';
    get('password-label').textContent = adding ? '登录密码' : '新密码（留空保留原密码）';
    note.value = (account?.android ? account.label : account?.name) || '';
    submitBtn.toggleAttribute('data-danger', removing);
    submitBtn.textContent = removing ? '确认删除' : adding ? '保存到本机' : '保存修改';
    errorText(get('dialog-error'), '');
    for (const field of editor.elements) field.disabled = false;
    overlay.hidden = false;
    overlay.scrollTop = 0;
    container.style.overflowY = 'hidden';
    const initial = adding && overlay.scrollHeight > overlay.clientHeight
      ? channels.querySelector('[aria-pressed=true]') : removing ? get('cancel') : adding ? username : note;
    initial.focus({ preventScroll: true });
  }
  for (const name of ['dismiss', 'cancel']) get(name).addEventListener('click', () => closeEditor());
  editor.addEventListener('input', () => errorText(get('dialog-error'), ''));
  editor.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && !submitBtn.disabled) {
      event.preventDefault();
      event.stopPropagation();
      closeEditor();
    } else if (event.key === 'Tab') {
      const controls = Array.from(editor.elements).filter(el => !el.disabled && el.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && event.target === first || !event.shiftKey && event.target === last) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
  });
  editor.addEventListener('submit', async event => {
    event.preventDefault();
    if (!editing || submitBtn.disabled) return;
    const task = editing;
    const { account, mode, channelId } = task;
    const removing = mode === 'delete', adding = mode === 'add';
    const invalid = (message, field) => {
      errorText(get('dialog-error'), message);
      field.focus();
    };
    if (adding && !username.value.trim()) return invalid('请输入登录账号。', username);
    if (adding && !password.value) return invalid('请输入登录密码。', password);
    if (!removing && [...note.value.trim()].length > 32) return invalid('备注不能超过 32 个字。', note);
    for (const field of editor.elements) field.disabled = true;
    const id = account?.id;
    try {
      if (account?.android) {
        await request({ action: removing ? 'android:delete' : 'android:rename', channel: channelId, id, label: note.value.trim() });
      } else if (removing) {
        await request({ action: 'accounts:delete', channelId, id });
      } else {
        const payload = { action: adding ? 'accounts:add' : 'accounts:edit', channelId, name: note.value.trim() };
        if (adding) payload.username = username.value.trim();
        else payload.id = id;
        if (password.value) payload.password = password.value;
        const saving = request(payload);
        password.value = '';
        await saving;
      }
      if (editing !== task) return;
      if (adding) {
        search.value = '';
        filter = String(channelId);
      }
      closeEditor();
      onNotice?.(removing ? '已删除本机账号' : adding ? '密码已加密保存，可从本机账号启动' : '账号修改已保存');
      await refreshData();
    } catch (err) {
      if (editing !== task) return;
      for (const field of editor.elements) field.disabled = false;
      password.value = '';
      const message = String(err?.message || '保存失败，请重试。').replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
      invalid(message, adding ? username : removing ? get('cancel') : note);
    }
  });

  const androidBusy = () => !['idle', 'error'].includes(androidFlow.phase);
  function selectAndroidChannel(channel) {
    if (channel && channel !== activeAndroid) {
      if (androidBusy()) void request({ action: 'android:cancel', channel: androidFlow.channel }).catch(() => {});
      activeAndroid = channel;
      advOpen = false;
      androidFlow = { channel, phase: 'idle' };
    }
    renderAndroid();
    androidTabsBox.scrollIntoView({ block: 'nearest' });
  }
  async function enterAndroid(channel, id, mode = 'qr') {
    if (androidBusy()) return onNotice?.('请先完成或取消当前渠道登录。');
    selectAndroidChannel(channel);
    await runAndroidAction('android:login-account', { channel, id, mode });
  }

  async function runAndroidAction(action, payload) {
    try {
      await request({ action, ...payload });
      await refreshData();
    } catch (err) {
      if (err?.message) {
        androidFlow = {
          channel: payload.channel || activeAndroid,
          phase: 'error',
          message: '',
          qrDataUrl: '',
          qrTip: '',
          subAccounts: null,
          error: err.message
        };
        renderAndroid();
      }
    }
  }

  function renderAndroid() {
    androidTabsBox.textContent = '';
    if (!androidChannels.length) {
      androidBody.textContent = '';
      androidBody.append(span(androidError ? 'sgs-sp-error' : 'sgs-sp-empty',
        androidError ? '暂时无法读取安卓渠道，请重试。' : '正在读取安卓渠道配置…'));
      if (androidError) androidBody.append(control('重试', refreshData, 'sgs-sp-btn'));
      return;
    }
    if (!androidChannels.some(c => c.id === activeAndroid)) activeAndroid = androidChannels[0].id;
    const busy = androidBusy();

    for (const ch of androidChannels) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'sgs-sp-ch-tab';
      tab.setAttribute('role', 'tab');
      tab.dataset.spAndroid = ch.id;
      tab.setAttribute('aria-selected', String(ch.id === activeAndroid));
      tab.innerHTML = ICONS[ch.id] || ICONS.phone;
      tab.append(span('', ch.name));
      if (ch.accounts?.length) {
        const badge = document.createElement('span');
        badge.className = 'sgs-sp-ch-count';
        badge.textContent = String(ch.accounts.length);
        tab.append(badge);
      }
      tab.addEventListener('click', () => {
        if (activeAndroid === ch.id) return;
        selectAndroidChannel(ch.id);
        androidTabsBox.querySelector('[aria-selected=true]')?.focus({ preventScroll: true });
      });
      androidTabsBox.append(tab);
    }

    const ch = androidChannels.find(c => c.id === activeAndroid);
    androidBody.textContent = '';

    const hint = document.createElement('p');
    hint.className = 'sgs-sp-android-hint';
    hint.textContent = ch.hint;
    androidBody.append(hint);

    // Primary / secondary login buttons
    const actionsRow = document.createElement('div');
    actionsRow.className = 'sgs-sp-actions-row';
    if (ch.supportsQR) {
      const qrBtn = document.createElement('button');
      qrBtn.type = 'button';
      qrBtn.className = 'sgs-sp-btn sgs-sp-btn-primary';
      qrBtn.disabled = busy;
      qrBtn.textContent = ch.accounts.length ? `扫码添加${ch.accountNoun}` : '扫码登录';
      qrBtn.addEventListener('click', () => void runAndroidAction('android:login-qr', { channel: ch.id }));
      actionsRow.append(qrBtn);
    }
    if (ch.supportsWeb) {
      const webBtn = document.createElement('button');
      webBtn.type = 'button';
      webBtn.className = ch.supportsQR ? 'sgs-sp-btn' : 'sgs-sp-btn sgs-sp-btn-primary';
      webBtn.disabled = busy;
      webBtn.textContent = ch.id === 'oppo'
        ? (ch.accounts.length ? '添加账号（含扫码）' : '欢太官方页登录（含扫码）')
        : (ch.accounts.length ? `网页添加${ch.accountNoun}` : '网页登录');
      webBtn.addEventListener('click', () => void runAndroidAction('android:login-web', { channel: ch.id }));
      actionsRow.append(webBtn);
    }
    androidBody.append(actionsRow);

    // Live QR / status / vivo sub-account stage
    const showStage = androidFlow.channel === ch.id && (androidFlow.phase !== 'idle' || androidFlow.error);
    if (showStage) {
      const stage = document.createElement('div');
      stage.className = 'sgs-sp-stage';
      if (androidFlow.phase === 'error') stage.setAttribute('data-error', '');

      if (androidFlow.qrDataUrl && (androidFlow.phase === 'qr' || androidFlow.phase === 'scanned')) {
        const qrWrap = document.createElement('div');
        qrWrap.className = 'sgs-sp-qr-wrap';
        const frame = document.createElement('div');
        frame.className = 'sgs-sp-qr-frame';
        const img = document.createElement('img');
        img.src = androidFlow.qrDataUrl;
        img.alt = ch.name + '登录二维码';
        frame.append(img);
        const meta = document.createElement('div');
        meta.className = 'sgs-sp-qr-meta';
        const msg = document.createElement('div');
        msg.className = 'sgs-sp-stage-msg';
        msg.textContent = androidFlow.message || '请扫码确认…';
        const tip = document.createElement('div');
        tip.className = 'sgs-sp-qr-tip';
        tip.textContent = androidFlow.qrTip || ch.qrTip || '';
        const qrActions = document.createElement('div');
        qrActions.className = 'sgs-sp-actions-row';
        const refreshQr = document.createElement('button');
        refreshQr.type = 'button';
        refreshQr.className = 'sgs-sp-btn sgs-sp-btn-sm';
        refreshQr.textContent = '刷新二维码';
        refreshQr.addEventListener('click', () => void runAndroidAction('android:login-qr', { channel: ch.id }));
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'sgs-sp-btn sgs-sp-btn-ghost sgs-sp-btn-sm';
        cancelBtn.textContent = '取消';
        cancelBtn.addEventListener('click', () => void request({ action: 'android:cancel', channel: ch.id }).catch(() => {}));
        qrActions.append(refreshQr, cancelBtn);
        meta.append(msg, tip, qrActions);
        qrWrap.append(frame, meta);
        stage.append(qrWrap);
      } else if (androidFlow.phase === 'subaccount' && Array.isArray(androidFlow.subAccounts)) {
        const head = document.createElement('div');
        head.className = 'sgs-sp-stage-row';
        const msg = document.createElement('span');
        msg.className = 'sgs-sp-stage-msg';
        msg.textContent = androidFlow.message || '请选择 vivo 小号：';
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'sgs-sp-btn sgs-sp-btn-ghost sgs-sp-btn-sm';
        cancelBtn.textContent = '取消';
        cancelBtn.addEventListener('click', () => void request({ action: 'android:cancel', channel: ch.id }).catch(() => {}));
        head.append(msg, cancelBtn);
        const picker = document.createElement('div');
        picker.className = 'sgs-sp-picker';
        for (const item of androidFlow.subAccounts) {
          const opt = document.createElement('button');
          opt.type = 'button';
          opt.className = 'sgs-sp-btn';
          const left = document.createElement('span');
          left.textContent = item.title;
          const right = document.createElement('span');
          right.className = 'sgs-sp-caption';
          right.textContent = item.subtitle || '点击进入';
          opt.append(left, right);
          opt.addEventListener('click', () => void request({ action: 'android:vivo-pick', subId: item.subId }).catch(() => {}));
          picker.append(opt);
        }
        stage.append(head, picker);
      } else {
        const row = document.createElement('div');
        row.className = 'sgs-sp-stage-row';
        const msg = document.createElement('span');
        msg.className = 'sgs-sp-stage-msg';
        msg.textContent = androidFlow.phase === 'error' ? androidFlow.error : androidFlow.message;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sgs-sp-btn sgs-sp-btn-ghost sgs-sp-btn-sm';
        btn.textContent = androidFlow.phase === 'error' ? '关闭' : '取消';
        btn.addEventListener('click', () => {
          if (androidFlow.phase === 'error') {
            androidFlow = { channel: ch.id, phase: 'idle', message: '', qrDataUrl: '', qrTip: '', subAccounts: null, error: '' };
            renderAndroid();
          } else {
            void request({ action: 'android:cancel', channel: ch.id }).catch(() => {});
          }
        });
        row.append(msg, btn);
        stage.append(row);
      }
      androidBody.append(stage);
    }

    if (ch.accounts.length) {
      const show = control('查看已存' + ch.accountNoun + ' · ' + ch.accounts.length, () => {
        filter = 'android';
        search.value = ch.name;
        renderAccounts();
        get('library').scrollIntoView({ block: 'nearest' });
        search.focus();
        search.select();
      }, 'sgs-sp-btn sgs-sp-btn-ghost', '查看已保存的' + ch.name + ch.accountNoun);
      actionsRow.append(show);
    }

    // Optional advanced direct login
    if (ch.directMode) {
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'sgs-sp-adv-toggle';
      toggle.textContent = (advOpen ? '▾ ' : '▸ ') + (ch.directMode === 'xiaomi-json' ? '高级：粘贴小米会话 JSON 直登' : `高级：输入 ${ch.name} 账号标识直登`);
      toggle.addEventListener('click', () => { advOpen = !advOpen; renderAndroid(); });
      androidBody.append(toggle);

      const advBox = document.createElement('form');
      advBox.className = 'sgs-sp-adv-box';
      advBox.hidden = !advOpen;
      const input = document.createElement('input');
      input.className = 'sgs-sp-input';
      input.autocomplete = 'off';
      input.setAttribute('aria-label', ch.name + '渠道登录资料');
      input.placeholder = ch.directMode === 'xiaomi-json'
        ? '粘贴包含 uuid/st 或 uid/session 的 JSON'
        : ch.directMode === 'huawei-uid' ? '输入华为 playerId 或 user_id' : '输入荣耀 user_id 或 openId';
      const row = document.createElement('div');
      row.className = 'sgs-sp-actions-row';
      row.style.justifyContent = 'flex-end';
      const go = document.createElement('button');
      go.type = 'submit';
      go.className = 'sgs-sp-btn sgs-sp-btn-sm';
      go.disabled = busy;
      go.textContent = '直登进入';
      row.append(go);
      advBox.append(input, row);
      advBox.addEventListener('submit', event => {
        event.preventDefault();
        if (!input.value.trim()) return;
        void runAndroidAction('android:login-direct', { channel: ch.id, value: input.value.trim() });
      });
      androidBody.append(advBox);
    }
  }

  async function refreshData() {
    const gen = ++loadGeneration;
    const [accState, androidState, coreState, size] = await Promise.all([
      request({ action: 'accounts:list' }).catch(() => null),
      request({ action: 'android:list' }).catch(() => null),
      request({ action: 'core:status' }).catch(() => null),
      request({ action: 'window:settings' }).catch(() => null)
    ]);
    if (gen !== loadGeneration || container.hidden) return;
    pcError = !Array.isArray(accState?.groups);
    androidError = !Array.isArray(androidState?.channels);
    loaded = true;
    pcAccountGroups = pcError ? [] : accState.groups;
    androidChannels = androidError ? [] : androidState.channels;
    if (coreState) renderCoreBadge(coreState);
    setResolution(size);
    renderSavingOptions();
    renderAccounts(true);
    renderPcChannels();
    renderAndroid();
    if (pendingManage !== null) {
      const channel = pendingManage;
      pendingManage = null;
      manage(channel);
    }
  }

  return {
    updateTabs(nextTabs, hasOpenTabs) {
      currentTabs = nextTabs || currentTabs;
      returnBtn.hidden = !hasOpenTabs;
      if (container.hidden) return;
      setPreference('startupMode', currentTabs.startupMode);
      setPreference('audioMode', currentTabs.audioMode);
      renderPcChannels();
      const open = JSON.stringify(currentTabs.tabs.filter(tab => tab.open).map(tab => [tab.id, tab.accountId, tab.androidAccountId, tab.login]));
      if (openKey !== open) {
        openKey = open;
        renderAccounts(true);
      }
    },
    refresh() { void refreshBackground(); void refreshData(); },
    hide() {
      toggleFeedback(false);
      ++backgroundRequest;
      ++loadGeneration;
      loaded = false;
      pendingManage = null;
      closeEditor(false);
      if (advOpen) { advOpen = false; renderAndroid(); }
    },
    openFeedback() { toggleFeedback(true); },
    manage, setResolution, setPreference,
    onAndroidEvent(detail) {
      androidFlow = {
        channel: detail.channel || activeAndroid,
        phase: detail.phase || 'idle',
        message: detail.message || '',
        qrDataUrl: detail.qrDataUrl || '',
        qrTip: detail.qrTip || '',
        subAccounts: detail.subAccounts || null,
        error: detail.error || ''
      };
      if (detail.channel && detail.phase !== 'idle' && androidChannels.some(c => c.id === detail.channel)) activeAndroid = detail.channel;
      if (container.hidden) return;
      renderAndroid();
      renderAccounts(true);
      if (detail.phase === 'entering' || detail.phase === 'idle') void refreshData();
    },
    selectAndroidChannel
  };
}

module.exports = { mountStartPage };
