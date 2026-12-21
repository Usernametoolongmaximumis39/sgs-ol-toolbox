'use strict';

// Self-contained Start Page renderer for the microclient shell.
// Serialized via mountStartPage.toString() into Electron's shell document,
// so all helpers, styles, and icons must stay inside mountStartPage.
function mountStartPage(container, api) {
  const { request, onOpenTab, onReturnToGame, onNotice } = api;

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
    .sgs-start-page[hidden] { display:none !important }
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
      max-width:1120px; margin:0 auto; padding:20px 22px 26px;
      display:flex; flex-direction:column; gap:16px;
    }
    .sgs-sp-header {
      display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px;
      padding-bottom:14px; border-bottom:1px solid rgba(138, 108, 63, 0.34);
    }
    .sgs-sp-brand { display:flex; flex-direction:column; gap:3px; min-width:0 }
    .sgs-sp-title-row { display:flex; align-items:center; gap:9px; flex-wrap:wrap }
    .sgs-sp-title { margin:0; font-size:18px; font-weight:700; color:#f6e3ba; letter-spacing:.02em }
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
    .sgs-sp-segment-label { padding:0 7px; color:#b4a182; font-size:11px; white-space:nowrap }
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
      display:grid; grid-template-columns:minmax(0, 1.06fr) minmax(0, 1fr); gap:16px; align-items:start;
    }
    .sgs-sp-col { display:flex; flex-direction:column; gap:16px; min-width:0 }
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

    /* Restorable sessions */
    .sgs-sp-sessions { display:flex; flex-wrap:wrap; gap:7px; max-height:116px; overflow-y:auto; padding-right:4px }
    .sgs-start-page button.sgs-sp-session-chip {
      display:inline-flex; align-items:center; gap:7px; max-width:100%;
      height:32px; padding:0 10px 0 8px; border-radius:8px;
      border:1px solid #56442d; background:#241e16; color:#ecd9b6;
      cursor:pointer; font:inherit; transition:border-color .12s, background .12s;
    }
    .sgs-start-page button.sgs-sp-session-chip:hover { background:#352a1d; border-color:#9e7c49; color:#fff0cb }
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
    .sgs-sp-rows { display:flex; flex-direction:column; gap:5px; max-height:220px; overflow-y:auto }
    .sgs-sp-row {
      display:flex; align-items:center; gap:8px; padding:6px 8px; border-radius:8px;
      background:rgba(23, 19, 14, 0.78); border:1px solid #3c3021; min-width:0;
      transition:border-color .12s, background .12s;
    }
    .sgs-sp-row:hover { border-color:#695234; background:#261f17 }
    .sgs-sp-row-info { flex:1; min-width:0; display:flex; flex-direction:column; gap:1px }
    .sgs-sp-row-main { display:flex; align-items:center; gap:6px; min-width:0 }
    .sgs-sp-row-title { font-weight:600; color:#f1dfb9; font-size:12.5px }
    .sgs-sp-row-sub { color:#a6957b; font-size:11px }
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

    /* Inline rename editor & advanced direct login */
    .sgs-sp-inline-form { display:flex; align-items:center; gap:5px; margin-top:5px; width:100% }
    .sgs-sp-input {
      flex:1 1 auto; min-width:0; height:28px; padding:0 8px; border-radius:6px;
      border:1px solid #7d623b; background:#14110d; color:#f2e2c2; font:inherit;
    }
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

    @media (max-width: 880px) {
      .sgs-sp-grid { grid-template-columns:minmax(0, 1fr) }
    }
    @media (max-width: 540px) {
      .sgs-sp-wrap { padding:14px 12px 20px }
      .sgs-sp-pc-grid { grid-template-columns:minmax(0, 1fr) }
      .sgs-sp-ch-tabs { grid-template-columns:repeat(3, minmax(0, 1fr)) }
    }
  `;
  document.head.append(style);

  const svgIcon = (pathD, vb = '0 0 24 24') =>
    `<svg viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${pathD}</svg>`;

  const ICONS = {
    history: svgIcon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>'),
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
    1: '官方账号 · 支持密码保存与多开',
    3: '4399 渠道 · 支持密码保存与多开',
    5: '快玩渠道 · 原生登录页接入',
    9: '百度渠道 · 原生登录页接入'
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
          <p class="sgs-sp-sub">恢复上次会话与已保存账号，或选择官服、网页渠道与安卓渠道服启动</p>
        </div>
        <div class="sgs-sp-header-actions">
          <button type="button" class="sgs-sp-btn sgs-sp-btn-primary" data-sp-return hidden>返回当前游戏</button>
        </div>
      </header>

      <div class="sgs-sp-grid">
        <div class="sgs-sp-col">
          <section class="sgs-sp-panel" aria-label="恢复登录与已保存账号">
            <div class="sgs-sp-panel-head">
              <div class="sgs-sp-panel-title">${ICONS.history}<span>恢复登录</span></div>
              <button type="button" class="sgs-sp-btn sgs-sp-btn-sm" data-sp-restore-all hidden>恢复全部会话</button>
            </div>
            <div data-sp-sessions-block hidden>
              <div class="sgs-sp-subhead"><span>可恢复的历史标签</span><span class="sgs-sp-caption">保留原登录态与分区</span></div>
              <div class="sgs-sp-sessions" data-sp-sessions style="margin-top:6px"></div>
              <div class="sgs-sp-divider" style="margin-top:10px"></div>
            </div>
            <div class="sgs-sp-subhead">
              <span>已保存的官服 / 4399 账号</span>
              <span class="sgs-sp-caption">一键启动并自动填表</span>
            </div>
            <div class="sgs-sp-rows" data-sp-pc-accounts></div>
          </section>

          <section class="sgs-sp-panel" aria-label="官服与网页渠道">
            <div class="sgs-sp-panel-head">
              <div class="sgs-sp-panel-title">${ICONS.grid}<span>官服与网页渠道</span></div>
              <span class="sgs-sp-caption">点击新建独立游戏标签</span>
            </div>
            <div class="sgs-sp-pc-grid" data-sp-pc-channels></div>
          </section>
        </div>

        <div class="sgs-sp-col">
          <section class="sgs-sp-panel" aria-label="安卓渠道服登录">
            <div class="sgs-sp-panel-head">
              <div class="sgs-sp-panel-title">${ICONS.phone}<span>安卓渠道服登录</span></div>
              <span class="sgs-sp-caption">独立页面登录 · 直连经典版</span>
            </div>
            <div class="sgs-sp-ch-tabs" role="tablist" aria-label="选择安卓渠道" data-sp-android-tabs></div>
            <div class="sgs-sp-android-box" data-sp-android-body></div>
          </section>
        </div>
      </div>
    </div>
  `;

  const coreBadge = container.querySelector('[data-sp-core-badge]');
  const returnBtn = container.querySelector('[data-sp-return]');
  const restoreAllBtn = container.querySelector('[data-sp-restore-all]');
  const sessionsBlock = container.querySelector('[data-sp-sessions-block]');
  const sessionsBox = container.querySelector('[data-sp-sessions]');
  const pcAccountsBox = container.querySelector('[data-sp-pc-accounts]');
  const pcChannelsBox = container.querySelector('[data-sp-pc-channels]');
  const androidTabsBox = container.querySelector('[data-sp-android-tabs]');
  const androidBody = container.querySelector('[data-sp-android-body]');

  let currentTabs = { active: null, tabs: [], channels: [], androidChannels: [] };
  let pcAccountGroups = [];
  let androidChannels = [];
  let activeAndroid = 'xiaomi';
  let androidFlow = { channel: '', phase: 'idle', message: '', qrDataUrl: '', qrTip: '', subAccounts: null, error: '' };
  let editAccount = null; // { kind: 'pc'|'android', channelId, id }
  let advOpen = false;
  let loadGeneration = 0;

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
  restoreAllBtn.addEventListener('click', async () => {
    restoreAllBtn.disabled = true;
    try {
      await onOpenTab?.('tabs:restore-all', {});
    } finally {
      restoreAllBtn.disabled = false;
    }
  });

  function channelLabel(id) {
    return currentTabs.channels?.find(c => c.id === id)?.name ||
      currentTabs.androidChannels?.find(c => c.id === id)?.name ||
      androidChannels.find(c => c.id === id)?.name || String(id);
  }

  function renderSessions() {
    const closedTabs = (currentTabs.tabs || []).filter(t => !t.open);
    const closedPc = closedTabs.filter(t => typeof t.channelId !== 'string');
    restoreAllBtn.hidden = closedPc.length === 0;
    sessionsBlock.hidden = closedTabs.length === 0;
    sessionsBox.textContent = '';
    for (const tab of closedTabs) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'sgs-sp-session-chip';
      const pill = document.createElement('span');
      pill.className = 'sgs-sp-pill';
      pill.textContent = channelLabel(tab.channelId);
      const text = document.createElement('span');
      text.className = 'sgs-sp-ellipsis';
      text.textContent = tab.label || (channelLabel(tab.channelId) + '会话');
      chip.title = '恢复 ' + pill.textContent + ' · ' + text.textContent;
      chip.append(pill, text);
      chip.addEventListener('click', () => {
        if (typeof tab.channelId === 'string') {
          activeAndroid = tab.channelId;
          renderAndroid();
          if (tab.androidAccountId) {
            void runAndroidAction('android:login-account', { channel: tab.channelId, id: tab.androidAccountId });
          } else {
            onNotice?.(`请在右侧「${channelLabel(tab.channelId)}」重新登录进入`);
          }
        } else {
          void onOpenTab?.('tabs:select', { tabId: tab.id });
        }
      });
      sessionsBox.append(chip);
    }
  }

  function renderPcAccounts() {
    pcAccountsBox.textContent = '';
    const flat = [];
    for (const group of pcAccountGroups) {
      for (const acc of group.accounts || []) {
        flat.push({ channelId: group.id, channelName: group.name, ...acc });
      }
    }
    if (!flat.length) {
      const empty = document.createElement('div');
      empty.className = 'sgs-sp-empty';
      empty.textContent = '尚未保存官服或 4399 账号。点击下方渠道登录一次后会自动保存，下次可直接一键启动。';
      pcAccountsBox.append(empty);
      return;
    }
    for (const acc of flat) {
      const row = document.createElement('div');
      row.className = 'sgs-sp-row';
      row.style.flexDirection = 'column';
      row.style.alignItems = 'stretch';

      const top = document.createElement('div');
      top.style.display = 'flex';
      top.style.alignItems = 'center';
      top.style.gap = '8px';

      const info = document.createElement('div');
      info.className = 'sgs-sp-row-info';
      const main = document.createElement('div');
      main.className = 'sgs-sp-row-main';
      const pill = document.createElement('span');
      pill.className = 'sgs-sp-pill';
      pill.textContent = acc.channelName;
      const title = document.createElement('span');
      title.className = 'sgs-sp-row-title sgs-sp-ellipsis';
      title.textContent = acc.name || acc.username;
      main.append(pill, title);
      info.append(main);
      if (acc.name && acc.username) {
        const sub = document.createElement('span');
        sub.className = 'sgs-sp-row-sub sgs-sp-ellipsis';
        sub.textContent = acc.username;
        info.append(sub);
      }

      const actions = document.createElement('div');
      actions.className = 'sgs-sp-row-actions';
      const launch = document.createElement('button');
      launch.type = 'button';
      launch.className = 'sgs-sp-btn sgs-sp-btn-primary sgs-sp-btn-sm';
      launch.textContent = '启动';
      launch.addEventListener('click', async () => {
        launch.disabled = true;
        try {
          await request({ action: 'accounts:launch', channelId: acc.channelId, id: acc.id });
          onReturnToGame?.();
        } catch (err) {
          onNotice?.(err?.message || '启动账号失败');
        } finally {
          launch.disabled = false;
        }
      });

      const rename = document.createElement('button');
      rename.type = 'button';
      rename.className = 'sgs-sp-icon-btn';
      rename.title = '修改备注';
      rename.setAttribute('aria-label', '修改备注 ' + (acc.name || acc.username));
      rename.innerHTML = ICONS.edit;
      rename.addEventListener('click', () => {
        editAccount = { kind: 'pc', channelId: acc.channelId, id: acc.id };
        renderPcAccounts();
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'sgs-sp-icon-btn';
      del.setAttribute('data-danger', '');
      del.title = '删除账号';
      del.setAttribute('aria-label', '删除 ' + (acc.name || acc.username));
      del.innerHTML = ICONS.trash;
      del.addEventListener('click', async () => {
        try {
          await request({ action: 'accounts:delete', channelId: acc.channelId, id: acc.id });
          await refreshData();
        } catch (err) {
          onNotice?.(err?.message || '删除账号失败');
        }
      });

      actions.append(launch, rename, del);
      top.append(info, actions);
      row.append(top);

      if (editAccount?.kind === 'pc' && editAccount.channelId === acc.channelId && editAccount.id === acc.id) {
        row.append(createRenameForm(acc.name || '', async value => {
          await request({ action: 'accounts:rename', channelId: acc.channelId, id: acc.id, name: value });
          editAccount = null;
          await refreshData();
        }));
      }
      pcAccountsBox.append(row);
    }
  }

  function renderPcChannels() {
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
      desc.textContent = PC_DESC[ch.id] || '打开渠道登录页';
      body.append(name, desc);
      card.append(iconWrap, body);
      card.addEventListener('click', () => {
        void onOpenTab?.('tabs:create', { channelId: ch.id });
      });
      pcChannelsBox.append(card);
    }
  }

  function createRenameForm(initial, onSave) {
    const form = document.createElement('form');
    form.className = 'sgs-sp-inline-form';
    const input = document.createElement('input');
    input.className = 'sgs-sp-input';
    input.maxLength = 32;
    input.value = initial;
    input.placeholder = '输入账号备注（留空清除）';
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'sgs-sp-btn sgs-sp-btn-primary sgs-sp-btn-sm';
    save.textContent = '保存';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'sgs-sp-icon-btn';
    cancel.title = '取消';
    cancel.innerHTML = ICONS.close;
    cancel.addEventListener('click', () => {
      editAccount = null;
      renderPcAccounts();
      renderAndroid();
    });
    form.append(input, save, cancel);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      save.disabled = true;
      try {
        await onSave(input.value);
      } catch (err) {
        onNotice?.(err?.message || '保存备注失败');
        save.disabled = false;
      }
    });
    queueMicrotask(() => { input.focus(); input.select(); });
    return form;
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
      androidBody.innerHTML = '<div class="sgs-sp-empty">正在读取安卓渠道配置…</div>';
      return;
    }
    if (!androidChannels.some(c => c.id === activeAndroid)) activeAndroid = androidChannels[0].id;
    const busy = androidFlow.phase !== 'idle' && androidFlow.phase !== 'error';

    for (const ch of androidChannels) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'sgs-sp-ch-tab';
      tab.setAttribute('role', 'tab');
      tab.dataset.spAndroid = ch.id;
      tab.setAttribute('aria-selected', String(ch.id === activeAndroid));
      tab.innerHTML = (ICONS[ch.id] || ICONS.phone) + `<span>${ch.name}</span>`;
      if (ch.accounts?.length) {
        const badge = document.createElement('span');
        badge.className = 'sgs-sp-ch-count';
        badge.textContent = String(ch.accounts.length);
        tab.append(badge);
      }
      tab.addEventListener('click', () => {
        if (activeAndroid === ch.id) return;
        if (busy) void request({ action: 'android:cancel', channel: androidFlow.channel }).catch(() => {});
        activeAndroid = ch.id;
        advOpen = false;
        if (androidFlow.channel !== ch.id) {
          androidFlow = { channel: ch.id, phase: 'idle', message: '', qrDataUrl: '', qrTip: '', subAccounts: null, error: '' };
        }
        renderAndroid();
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

    // Saved accounts for this Android channel
    const listHead = document.createElement('div');
    listHead.className = 'sgs-sp-subhead';
    listHead.innerHTML = `<span>已保存的${ch.name}${ch.accountNoun}</span><span class="sgs-sp-caption">${ch.id === 'vivo' ? '每次登录需重新确认' : '点击即可直接进入'}</span>`;
    androidBody.append(listHead);

    const rows = document.createElement('div');
    rows.className = 'sgs-sp-rows';
    if (!ch.accounts.length) {
      const empty = document.createElement('div');
      empty.className = 'sgs-sp-empty';
      empty.textContent = `暂无已保存的${ch.name}${ch.accountNoun}，使用上方登录入口完成后将自动保存。`;
      rows.append(empty);
    } else {
      for (const acc of ch.accounts) {
        const row = document.createElement('div');
        row.className = 'sgs-sp-row';
        row.style.flexDirection = 'column';
        row.style.alignItems = 'stretch';

        const top = document.createElement('div');
        top.style.display = 'flex';
        top.style.alignItems = 'center';
        top.style.gap = '8px';

        const info = document.createElement('div');
        info.className = 'sgs-sp-row-info';
        const title = document.createElement('span');
        title.className = 'sgs-sp-row-title sgs-sp-ellipsis';
        title.textContent = acc.title;
        const sub = document.createElement('span');
        sub.className = 'sgs-sp-row-sub sgs-sp-ellipsis';
        sub.textContent = acc.subtitle;
        info.append(title, sub);

        const acts = document.createElement('div');
        acts.className = 'sgs-sp-row-actions';
        const enter = document.createElement('button');
        enter.type = 'button';
        enter.className = 'sgs-sp-btn sgs-sp-btn-primary sgs-sp-btn-sm';
        enter.disabled = busy;
        enter.textContent = ch.id === 'vivo' ? '扫码登录' : '进入';
        enter.addEventListener('click', () => void runAndroidAction('android:login-account', { channel: ch.id, id: acc.id, mode: 'qr' }));
        acts.append(enter);

        if (ch.id === 'vivo') {
          const webEnter = document.createElement('button');
          webEnter.type = 'button';
          webEnter.className = 'sgs-sp-btn sgs-sp-btn-sm';
          webEnter.disabled = busy;
          webEnter.textContent = '网页';
          webEnter.title = '通过 vivo 官方页确认此小号';
          webEnter.addEventListener('click', () => void runAndroidAction('android:login-account', { channel: ch.id, id: acc.id, mode: 'web' }));
          acts.append(webEnter);
        }

        const rename = document.createElement('button');
        rename.type = 'button';
        rename.className = 'sgs-sp-icon-btn';
        rename.title = '修改备注';
        rename.setAttribute('aria-label', '修改备注 ' + acc.title);
        rename.innerHTML = ICONS.edit;
        rename.addEventListener('click', () => {
          editAccount = { kind: 'android', channelId: ch.id, id: acc.id };
          renderAndroid();
        });

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'sgs-sp-icon-btn';
        del.setAttribute('data-danger', '');
        del.title = '删除账号';
        del.setAttribute('aria-label', '删除 ' + acc.title);
        del.innerHTML = ICONS.trash;
        del.addEventListener('click', async () => {
          try {
            await request({ action: 'android:delete', channel: ch.id, id: acc.id });
            await refreshData();
          } catch (err) {
            onNotice?.(err?.message || '删除账号失败');
          }
        });

        acts.append(rename, del);
        top.append(info, acts);
        row.append(top);

        if (editAccount?.kind === 'android' && editAccount.channelId === ch.id && editAccount.id === acc.id) {
          row.append(createRenameForm(acc.label || '', async value => {
            await request({ action: 'android:rename', channel: ch.id, id: acc.id, label: value });
            editAccount = null;
            await refreshData();
          }));
        }
        rows.append(row);
      }
    }
    androidBody.append(rows);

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
    const [accState, androidState, coreState] = await Promise.all([
      request({ action: 'accounts:list' }).catch(() => ({ groups: [] })),
      request({ action: 'android:list' }).catch(() => ({ channels: [] })),
      request({ action: 'core:status' }).catch(() => null)
    ]);
    if (gen !== loadGeneration) return;
    pcAccountGroups = accState?.groups || [];
    androidChannels = androidState?.channels || [];
    if (coreState) renderCoreBadge(coreState);
    renderSessions();
    renderPcAccounts();
    renderPcChannels();
    renderAndroid();
  }

  return {
    updateTabs(nextTabs, hasOpenTabs) {
      currentTabs = nextTabs || currentTabs;
      returnBtn.hidden = !hasOpenTabs;
      renderSessions();
      renderPcChannels();
    },
    refresh() {
      void refreshData();
    },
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
      if (detail.channel && androidChannels.some(c => c.id === detail.channel)) {
        activeAndroid = detail.channel;
      }
      renderAndroid();
      if (detail.phase === 'entering' || detail.phase === 'idle') void refreshData();
    },
    selectAndroidChannel(channelId) {
      if (channelId) activeAndroid = channelId;
      renderAndroid();
    }
  };
}

module.exports = { mountStartPage };
