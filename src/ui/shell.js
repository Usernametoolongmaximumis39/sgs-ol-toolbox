import { downloadGithubFile } from '../shared/github-fetch.js';
import { saveGithubFile } from '../shared/github-save.js';
import { userErrorMessage } from '../core/market-display.js';
import { createPluginMarket, MARKET_STYLES } from './plugin-market.js';
import { mountPanelSwitcher, PANEL_SWITCHER_STYLES } from './panel-switcher.js';
import { createGameViewport } from './game-viewport.js';
import { panelViewport, SMALL_VIEWPORT_MESSAGE } from '../shared/panel-viewport.js';
import { installEdgeSwipe } from './edge-swipe.js';
import { LOCAL_MARKET_URL, GITHUB_MARKET_URL } from '../core/market-connection.js';
import { DEVELOPMENT, EDITION, MICROCLIENT } from '../core/distribution.js';
import { mountCardStyleWorkshop } from './card-style-workshop.js';
import { mountThemeWorkshop } from './theme-workshop.js';
import { OPTIONAL_THEME_TOKENS } from '../core/themes.js';
import { CONTROL_STYLES, controlIcon, styleSwitch, helpTip } from './controls.js';
import { CORE_VERSION } from '../core/version.js';
import { DEFAULT_SCREENSHOT_SHORTCUT, shortcutFromEvent, shortcutLabel } from '../core/screenshot.js';
import { findPluginUpdates, compareVersions } from '../market/updates.js';
import { selectGamePanels } from '../core/game-view.js';
import { comparePanelOrder } from '../core/plugin-contract.js';
import { createIcon } from './icons.js';
import { createFeedbackForm, createFeedbackReplies, FEEDBACK_STYLES } from './feedback.js';
import { createFeedbackInbox } from '../core/feedback.js';
import { downloadSyncBackup, mountSyncSettings } from './sync-settings.js';
const feedbackIcon = { paths: ['M20 16h-8l-5 4v-4H4V4h16z', 'M8 8h8M8 12h6'] };
const cloudOffIcon = { paths: ['M8.5 6.5A5.5 5.5 0 0 1 18 10a4 4 0 0 1 2.6 6.9M16 18H6a4 4 0 0 1-1.2-7.8', 'M3 3l18 18'] };
const categories = [['game', '牌局'], ['automation', '自动'], ['tools', '工具'], ['manage', '管理'], ['info', '信息']];
const FONT_SIZES = [['tiny', '特小', -2], ['small', '小', -1], ['standard', '标准', 0], ['large', '大', 2]];
const COMPACT_OPACITIES = [60, 80, 100];
const DEFAULT_COMPACT_OPACITY = 80;
const scaleFonts = css => css.replace(/(font:\s*(?:\d+\s+)?)(\d+)px/g, (_, prefix, size) => `${prefix}calc(${size}px + var(--sgs-font-offset, 0px))`).replace(/font-size:\s*(\d+)px/g, (_, size) => `font-size:calc(${size}px + var(--sgs-font-offset, 0px))`);
const toastStyle = `
.toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);max-width:80vw;background:var(--sgs-raised);color:var(--sgs-text);padding:10px 16px;border:1px solid var(--sgs-border);border-radius:8px;box-shadow:0 4px 20px #0008;z-index:2147483647}
.toast[data-position=top]{top:22px;top:calc(22px + env(safe-area-inset-top, 0px));bottom:auto;box-sizing:border-box;max-width:min(36em,calc(100vw - 32px));text-align:center;overflow-wrap:anywhere;pointer-events:none}
`;
const style = `
.startup-code-fallback{display:block;width:100%;min-width:0;margin-top:8px;padding:7px 9px;resize:vertical;border:1px solid var(--sgs-border);border-radius:7px;background:var(--sgs-bg);color:var(--sgs-text);font:11px/1.5 var(--sgs-font,sans-serif)}.startup-code-fallback[hidden]{display:none}.startup-code-fallback:focus-visible{outline:1px solid var(--sgs-accent);outline-offset:2px}
/* A moving perimeter marker keeps the folded HUD easy to locate without covering controls. */
.hud-locator{display:none;position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;overflow:visible;color:var(--sgs-accent)}
.hud-locator rect{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;x:1px;y:1px;width:calc(100% - 2px);height:calc(100% - 2px);rx:10px;stroke-dasharray:18 8 3 71;animation:hud-locator-flow 3.6s linear infinite,hud-locator-breathe 2.4s ease-in-out infinite}
:host([data-collapsed]:not([data-edge-hidden])) .hud-locator{display:block}
:host([data-edge-hidden])::after{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;pointer-events:none;background:linear-gradient(180deg,transparent,var(--sgs-accent),var(--sgs-text),var(--sgs-accent),transparent);background-size:100% 220%;animation:hud-edge-flow 3.6s linear infinite}
@keyframes hud-locator-flow{to{stroke-dashoffset:-100}}
@keyframes hud-locator-breathe{0%,100%{opacity:.55}50%{opacity:1}}
@keyframes hud-edge-flow{from{background-position:0 220%}to{background-position:0 -220%}}
@media(prefers-reduced-motion:reduce){.hud-locator rect{animation:none;stroke-dasharray:none;opacity:.8}:host([data-edge-hidden])::after{animation:none;background:var(--sgs-accent)}}

${typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__ ? '' : MARKET_STYLES}
.management-tabs{position:sticky;top:-12px;z-index:8;background:var(--sgs-bg)!important;box-shadow:0 5px 8px var(--sgs-bg)!important}
.tabs.management-tabs button{flex:1 0 auto;min-width:0;padding-left:4px;padding-right:4px;white-space:nowrap}
.management-tabs [data-claim-pending]{position:relative}
.management-tabs [data-claim-pending]::after,.nav [data-claim-pending]::after{content:'';position:absolute;top:3px;right:4px;width:6px;height:6px;border-radius:50%;background:var(--sgs-danger,#e77470);pointer-events:none}
.nav [data-claim-pending]::after{top:5px;left:5px;right:auto}
.custom-card-backs{margin:14px 0 0;padding-top:12px;border-top:1px solid var(--sgs-border)}
.custom-card-backs-heading{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px 10px}
.custom-card-backs-heading h4{margin:0;font-size:13px}
.custom-card-backs-heading button{min-width:68px;min-height:34px;color:var(--sgs-accent)}
.custom-card-back-list{display:grid;gap:6px;margin:0;padding:0;border:0;min-inline-size:0}
.custom-card-back-row{display:grid;grid-template-columns:minmax(0,1fr) 34px;gap:6px;align-items:center}
.custom-card-back-row .custom-card-back-option{display:flex;align-items:center;gap:8px;padding:4px 8px;min-width:0;text-align:left}
.custom-card-back-option img{width:30px;height:auto;aspect-ratio:93/130;flex:none;border-radius:3px}
.custom-card-back-name{min-width:0;overflow:hidden;text-overflow:ellipsis}
.custom-card-back-row .custom-card-back-option[aria-pressed=true]{border-color:var(--sgs-accent);box-shadow:inset 2px 0 var(--sgs-accent);background:var(--sgs-raised)}
.custom-card-back-selected{margin-left:auto;color:var(--sgs-accent)}
.custom-card-back-row .custom-card-back-remove{display:grid;place-items:center;width:34px;height:36px;padding:0;color:var(--sgs-muted)}
.custom-card-back-row .custom-card-back-remove:hover:not(:disabled){color:var(--sgs-danger);border-color:var(--sgs-danger)}
.custom-card-backs .custom-card-back-error{color:var(--sgs-danger);overflow-wrap:anywhere}
.custom-card-faces{margin-top:9px;padding:9px 0;border-bottom:1px solid var(--sgs-border)}
.custom-card-face-fields{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px}
.custom-card-face-fields input[type=search]{grid-column:1/-1;width:100%}
.custom-card-face-fields.is-background{grid-template-columns:minmax(0,1fr)}
.custom-card-face-fields.is-background button{grid-column:1;justify-self:start}
.custom-card-face-fields .sgs-select,.custom-card-face-fields button{height:34px}
.custom-card-face-fields button{color:var(--sgs-accent)}
.card-face-catalog{margin:10px 0;padding:0 9px 4px;border:1px solid var(--sgs-border);border-radius:8px;background:var(--sgs-surface)}
.card-face-catalog[open]{padding-bottom:9px}
.card-face-catalog .sgs-select,.card-face-catalog .sgs-input{width:100%;min-width:0;margin:0 0 6px}
.card-face-catalog-preview{text-align:center}
.card-face-catalog-preview canvas{display:block;width:min(135px,100%);height:auto;margin:4px auto;border-radius:8px;box-shadow:0 3px 12px #0005}
.card-face-catalog .card-face-catalog-error{color:var(--sgs-danger);white-space:pre-wrap;overflow-wrap:anywhere}
.custom-card-face-preview:not([hidden]){display:grid;grid-template-columns:34px minmax(0,1fr) 36px;gap:8px;align-items:center;margin-top:8px;color:var(--sgs-muted);font-size:11px}
.custom-card-face-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.custom-card-face-preview img{width:34px;aspect-ratio:135/190;border-radius:3px}
.custom-card-face-preview button{display:grid;place-items:center;padding:0;height:36px;color:var(--sgs-muted)}
.custom-card-face-preview button:hover:not(:disabled){color:var(--sgs-danger);border-color:var(--sgs-danger)}
.custom-card-faces .custom-card-face-error{color:var(--sgs-danger);overflow-wrap:anywhere}
.card-style-workshop summary{cursor:pointer;color:var(--sgs-accent);padding:8px 0;font-size:12px;min-height:34px}.card-style-workshop summary:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:2px}.card-style-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.card-style-choices button{min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;padding:7px 6px;font-size:11px;line-height:1.35;white-space:normal;text-align:center;overflow-wrap:anywhere}.card-style-choices button>span:last-child{max-width:100%;overflow-wrap:anywhere}.card-style-choices button[aria-pressed=true]{border-color:var(--sgs-accent);box-shadow:inset 3px 0 var(--sgs-accent);background:color-mix(in srgb,var(--sgs-accent) 12%,var(--sgs-surface))}.card-style-preview{display:flex;gap:4px;width:100%;justify-content:center}.card-style-preview canvas,.card-style-preview img{width:43%;max-width:64px;height:auto;aspect-ratio:93/130;border-radius:3px}.card-style-workshop p{margin:8px 0}

.core-upgrade-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.core-upgrade-actions a{font-size:10px}.core-upgrade-actions button{display:inline-flex;align-items:center;gap:4px;min-height:29px;padding:4px 8px;font-size:11px}.core-upgrade-actions button svg{width:14px;height:14px;flex:none}.core-upgrade-refresh{display:inline-flex;align-items:center;gap:5px;flex:none;margin-left:auto;padding:5px;font-size:10px;color:var(--sgs-accent);border-color:color-mix(in srgb,var(--sgs-accent) 40%,var(--sgs-border));background:color-mix(in srgb,var(--sgs-accent) 8%,var(--sgs-surface))}.core-upgrade-reminder{margin-top:6px;padding-left:8px;border-left:2px solid var(--sgs-accent);font-size:11px;color:var(--sgs-muted);overflow-wrap:anywhere}

.plugin-body .skin-entry{margin:0;padding:0;border:0;background:none}.plugin-body .skin-entry>h3{display:none}.plugin-body .reward-heading h3 .sgs-line-icon{display:none}.plugin-body .reward-heading h3,.plugin-body .sgs-effects h3{font-size:11px;font-weight:400;color:var(--sgs-muted)}
:host{all:initial;position:fixed;top:72px;right:24px;width:280px;min-width:248px;max-width:420px;z-index:2147483000;color:var(--sgs-text);font:13px/1.55 var(--sgs-font);color-scheme:var(--sgs-scheme,dark)}
*{box-sizing:border-box}button,input,select{font:inherit}button{white-space:nowrap} :host{-webkit-text-size-adjust:100%;text-size-adjust:100%}.settings-group .actions{align-items:center}.settings-group .actions>span{display:inline-flex;flex:none}.settings-group label.row>span{flex-shrink:1}button{cursor:pointer}button:disabled{cursor:wait;opacity:.5}button,input,select{color:var(--sgs-text);background:var(--sgs-surface);border:1px solid var(--sgs-border);border-radius:7px;padding:6px 9px}button:hover{background:var(--sgs-raised);border-color:var(--sgs-accent)}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:2px}a{color:var(--sgs-accent)}
:host([data-mobile][data-edge-docked]) .shell,:host([data-mobile][data-edge-docked]) .content,:host([data-mobile][data-edge-docked]) .content textarea{touch-action:pan-y}:host([data-mobile][data-edge-hidden]) .shell{visibility:hidden}.edge-tab{display:none}:host([data-mobile][data-edge-docked][data-edge-hidden]){transform:translateX(calc(100% - 48px))}:host([data-mobile][data-edge-hidden]) .edge-tab{display:block;position:absolute;left:0;top:0;z-index:20;width:48px;height:100%;min-height:160px;padding:0;border-radius:7px 0 0 7px;background:var(--sgs-bg);color:var(--sgs-accent);font-size:26px;touch-action:pan-y}.shell{position:relative;background-color:var(--sgs-bg);background-image:var(--sgs-backdrop,none);border:1px solid var(--sgs-border);border-radius:var(--sgs-radius);box-shadow:0 16px 48px #0006;overflow:hidden;resize:horizontal;min-width:248px;max-width:420px;width:100%}
:host([data-theme-textured]:not([data-collapsed])) .shell::before{content:'';position:absolute;pointer-events:none;top:0;left:16px;right:16px;height:1px;z-index:1;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--sgs-accent) 48%,transparent),color-mix(in srgb,var(--sgs-accent2,var(--sgs-accent)) 52%,transparent),transparent)}
:host([data-theme-textured]) .nav{background-color:color-mix(in srgb,var(--sgs-surface) 78%,transparent);background-image:var(--sgs-card,none)}
:host([data-theme-textured]) .card{background-color:color-mix(in srgb,var(--sgs-surface) 84%,transparent);background-image:var(--sgs-card,none)}
:host([data-theme-textured]) .management-tabs{background-color:var(--sgs-bg)!important;background-image:var(--sgs-card,none)!important;box-shadow:0 5px 8px color-mix(in srgb,var(--sgs-bg) 88%,transparent)!important}
:host([data-theme-textured]) .nav button[aria-selected=true],:host([data-theme-textured]) .tabs button.active{background-image:linear-gradient(135deg,color-mix(in srgb,var(--sgs-accent) 20%,transparent),color-mix(in srgb,var(--sgs-accent2,var(--sgs-accent)) 10%,transparent))}
:host([data-theme-textured]) .settings-group h3::before{background:linear-gradient(var(--sgs-accent),var(--sgs-accent2,color-mix(in srgb,var(--sgs-accent) 30%,transparent)))}
${PANEL_SWITCHER_STYLES}
:host([data-edge-docked]){left:auto!important;right:0!important;transition:transform 180ms ease;transform:translateX(0)}:host([data-edge-docked][data-edge-hidden]){transform:translateX(calc(100% - 5px));background:var(--sgs-bg);border-left:1px solid var(--sgs-accent);border-radius:5px 0 0 5px}:host([data-edge-hidden]) .shell{visibility:hidden}:host([data-edge-fixed]){transition:none;top:0!important;bottom:0!important;height:100vh;height:100dvh}:host([data-edge-fixed]) .shell{display:flex;flex-direction:column;height:100%;border-radius:0}:host([data-edge-fixed]) .shell>.brand,:host([data-edge-fixed]) .shell>.status,:host([data-edge-fixed]) .shell>.nav,:host([data-edge-fixed]) .shell>.footer,:host([data-edge-fixed]) .shell>.compact{flex-shrink:0}:host([data-edge-fixed]) .content{flex:1;min-height:0;max-height:none}.edge-resizer{display:none;position:absolute;left:0;bottom:0;width:22px;height:22px;z-index:12;color:var(--sgs-muted);cursor:ew-resize;touch-action:none;user-select:none;align-items:center;justify-content:center}.edge-resizer svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round}.edge-resizer:hover{color:var(--sgs-accent)}.edge-resizer:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:-3px}:host([data-edge-docked]) .shell{resize:none}:host([data-edge-docked]:not([data-collapsed]):not([data-edge-hidden])) .edge-resizer{display:flex}:host([data-edge-docked]) .footer{padding-left:25px}:host([data-edge-docked]:focus-visible){outline:2px solid var(--sgs-accent);outline-offset:-2px}
.brand{user-select:none;-webkit-user-select:none;display:flex;align-items:center;gap:8px;padding:12px 12px 8px;cursor:move;touch-action:none}.mark svg{width:21px;height:21px}.mark{display:grid;place-items:center;width:27px;height:27px;border:1px solid var(--sgs-accent);color:var(--sgs-accent);border-radius:7px;font-weight:bold}.brand small{display:block;font-size:9px;letter-spacing:2px;color:var(--sgs-muted)}.brand button svg{width:16px;height:24px}.footer [data-open-market]{display:flex;align-items:center;gap:4px}.footer [data-open-market] svg{width:12px;height:12px}.brand button{display:grid;place-items:center;margin-left:auto;font-size:16px;padding:0 7px;line-height:24px}.status{color:var(--sgs-muted);font-size:11px;padding:0 12px 9px;display:flex;align-items:center;gap:6px}.status[hidden]{display:none}.dot{width:5px;height:5px;background:var(--sgs-accent);border-radius:100%}
.nav{display:flex;gap:4px;padding:7px 9px;border-top:1px solid var(--sgs-border);border-bottom:1px solid var(--sgs-border);background:var(--sgs-surface)}.nav button{flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;gap:0;height:42px;padding:0;border-color:transparent;background:transparent;overflow:hidden;transition:flex-grow var(--sgs-motion) cubic-bezier(.2,.8,.2,1),background var(--sgs-motion),gap var(--sgs-motion)}.nav button svg{width:22px;height:22px;flex:none;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;transition:transform var(--sgs-motion)}.nav button span{max-width:0;opacity:0;white-space:nowrap;overflow:hidden;transition:max-width var(--sgs-motion),opacity var(--sgs-motion)}.nav button[aria-selected=true]{color:var(--sgs-accent);background:var(--sgs-raised)}.nav:has(button:focus-visible) button:not(:focus-visible) svg{transform:scale(.92)}.nav button:focus-visible{flex-grow:2.2;gap:5px;color:var(--sgs-accent);background:var(--sgs-raised)}.nav button:focus-visible svg{transform:scale(1.15)}.nav button:focus-visible span{max-width:32px;opacity:1}@media(hover:hover){.nav:has(button:hover) button:not(:hover):not(:focus-visible) svg{transform:scale(.92)}.nav button:hover{flex-grow:2.2;gap:5px;color:var(--sgs-accent);background:var(--sgs-raised)}.nav button:hover svg{transform:scale(1.15)}.nav button:hover span{max-width:32px;opacity:1}}
.content{padding:12px;max-height:65vh;min-height:200px;overflow:auto;scrollbar-width:thin}.footer{display:flex;justify-content:space-between;border-top:1px solid var(--sgs-border);padding:7px 12px;color:var(--sgs-muted);font-size:10px}.footer button{padding:0;border:0;background:none;font-size:10px;color:var(--sgs-muted)}.empty{text-align:center;padding:35px 12px;color:var(--sgs-muted)}.empty svg{width:32px;height:32px;fill:none;stroke:var(--sgs-accent);stroke-width:1.2;margin-bottom:12px}.empty strong{display:block;color:var(--sgs-text);font-size:14px;margin-bottom:7px}.tabs{display:flex;gap:4px;margin-bottom:13px}.tabs button{flex:1;padding:5px 2px;font-size:12px}.tabs button.active{border-color:var(--sgs-accent);color:var(--sgs-accent)}h3{font-size:13px;margin:15px 0 7px}h3:first-child{margin-top:0}.card{padding:10px;border:1px solid var(--sgs-border);border-radius:8px;margin-bottom:8px;background:var(--sgs-surface)}.card .title{display:flex;justify-content:space-between;gap:5px}.muted{color:var(--sgs-muted);font-size:11px}.actions{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}.actions button{font-size:11px;padding:4px 7px}.notice{color:var(--sgs-muted);font-size:11px;overflow-wrap:anywhere;padding:7px 0}.error{color:var(--sgs-danger)}label.row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:10px 0}input[type=checkbox]{accent-color:var(--sgs-accent)}input.address{width:100%;font-size:11px}select{max-width:145px}
${toastStyle}
:host([data-collapsed]) .nav,:host([data-collapsed]) .content,:host([data-collapsed]) .status,:host([data-collapsed]) .footer{display:none}:host([data-collapsed]) .brand{display:none}
.compact{display:none;align-items:center;height:38px;padding:0 7px 0 10px;cursor:grab;touch-action:none;white-space:nowrap;user-select:none;-webkit-user-select:none}.compact:active{cursor:grabbing}.compact .slash{display:flex;align-items:center;gap:9px;flex:1;min-width:0;height:100%;color:var(--sgs-accent)}.slash-seal{display:grid;place-items:center;flex:none;width:25px;height:27px;font:20px/1 "KaiTi","STKaiti","FangSong",serif;color:var(--sgs-accent);text-shadow:0 1px 1px #0009;background:radial-gradient(ellipse,color-mix(in srgb,var(--sgs-accent) 9%,transparent),transparent 72%)}.slash-reading{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;min-width:32px;height:34px}.slash-label{font:9px/10px var(--sgs-font);letter-spacing:1px;color:var(--sgs-muted)}.compact [data-slash]{font:600 21px/23px "Cambria","Georgia",serif;font-variant-numeric:tabular-nums;color:color-mix(in srgb,var(--sgs-accent) 42%,var(--sgs-text));text-shadow:0 1px 2px #0008;letter-spacing:.3px}.compact[data-count-state="empty"] [data-slash]{color:var(--sgs-muted)}.compact[data-count-state="unknown"] [data-slash]{color:var(--sgs-muted);font-size:19px}.compact[data-count-state="unlimited"] [data-slash]{font-size:24px}.compact[data-count-size="long"] [data-slash]{font-size:15px;letter-spacing:0}.compact-actions{display:flex;align-items:center;gap:1px;padding-left:6px;margin-left:6px;position:relative}.compact-actions::before{content:'';position:absolute;left:0;top:6px;bottom:6px;width:1px;background:linear-gradient(transparent,color-mix(in srgb,var(--sgs-accent) 30%,transparent),transparent)}.compact button{display:grid;place-items:center;flex:none;width:28px;height:30px;padding:5px;border:0;border-radius:7px;background:transparent;color:var(--sgs-muted);box-shadow:none;transition:background 140ms,color 140ms,transform 140ms}.compact button:hover{color:var(--sgs-text);background:linear-gradient(180deg,color-mix(in srgb,var(--sgs-accent) 13%,transparent),color-mix(in srgb,var(--sgs-accent) 4%,transparent))}.compact button:active{transform:translateY(1px);background:color-mix(in srgb,var(--sgs-accent) 15%,transparent)}.compact button:focus-visible{outline:1px solid var(--sgs-accent);outline-offset:-2px;background:color-mix(in srgb,var(--sgs-accent) 9%,transparent)}.compact svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}.compact [data-expand] svg{width:16px;height:16px}
:host([data-collapsed]){width:156px!important;min-width:156px;max-width:156px}
:host([data-collapsed]) .shell{position:relative;isolation:isolate;width:100%!important;max-width:100%;min-width:0;resize:none;border:1px solid color-mix(in srgb,var(--sgs-border) 65%,transparent);border-radius:11px;background:transparent;box-shadow:0 3px 8px #0004,0 12px 28px #0002,inset 0 1px color-mix(in srgb,var(--sgs-text) 9%,transparent),inset 0 -1px #0005}
:host([data-collapsed]) .shell::after{content:'';position:absolute;inset:0;z-index:-1;pointer-events:none;opacity:var(--sgs-compact-opacity);background-color:var(--sgs-bg);background-image:var(--sgs-compact,linear-gradient(165deg,var(--sgs-raised) 0%,var(--sgs-bg) 40%,color-mix(in srgb,var(--sgs-bg) 82%,#000) 100%))}
:host([data-collapsed]) .shell::before{content:'';position:absolute;pointer-events:none;top:0;left:15px;right:15px;height:1px;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--sgs-accent) 40%,transparent),color-mix(in srgb,var(--sgs-accent2,var(--sgs-accent)) 45%,transparent),transparent)}
:host([data-collapsed]) .compact{display:flex}

.compact-summary{display:none}:host([data-collapsed]) .compact-summary:not(:empty){display:grid;gap:3px;padding:6px 9px 8px;border-top:1px solid var(--sgs-border);max-height:35vh;overflow:auto}.compact-summary-row{display:flex;align-items:baseline;gap:6px;min-width:0;font-size:11px}.compact-summary-row span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.compact-summary-row b{flex:none;color:var(--sgs-accent);font-variant-numeric:tabular-nums;font-weight:500}
.ui-icon{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.nav button{position:relative}.nav .nav-alert{position:absolute;top:2px;right:3px;min-width:13px;height:13px;padding:0 3px;border-radius:7px;background:var(--sgs-accent);color:var(--sgs-bg);font:700 9px/13px system-ui;font-style:normal}.nav .nav-alert.is-error{background:var(--sgs-danger)}
/* Light palettes use crisp ink and softer depth rather than dark-theme shadows. */
:host([data-theme-scheme=light]){--sgs-success:#32613e}
:host([data-theme-scheme=light]) .slash-seal,:host([data-theme-scheme=light]) .compact [data-slash]{text-shadow:none}
:host([data-theme-scheme=light][data-collapsed]) .shell{box-shadow:0 3px 8px #0002,0 8px 20px #0001,inset 0 1px #fff8}
:host([data-theme-scheme=light][data-collapsed]) .shell::after{background-image:var(--sgs-compact,linear-gradient(165deg,var(--sgs-surface),var(--sgs-bg) 65%))}
${CONTROL_STYLES}
button{background:linear-gradient(180deg,color-mix(in srgb,var(--sgs-raised) 60%,var(--sgs-surface)),var(--sgs-surface));border-color:color-mix(in srgb,var(--sgs-border) 60%,transparent);box-shadow:inset 0 1px color-mix(in srgb,var(--sgs-text) 4%,transparent);transition:background 140ms,border-color 140ms,color 140ms}button:active:not(:disabled){background:var(--sgs-bg)}button:disabled{cursor:not-allowed}.nav button,.footer button{box-shadow:none}.tabs{gap:2px;padding:3px;border-radius:8px;background:var(--sgs-surface);box-shadow:inset 0 1px 3px #0004}.tabs button{border:0;background:transparent;box-shadow:none;color:var(--sgs-muted);padding:6px 2px}.tabs button.active{background:linear-gradient(color-mix(in srgb,var(--sgs-accent) 17%,transparent),color-mix(in srgb,var(--sgs-accent) 7%,transparent));box-shadow:inset 0 1px color-mix(in srgb,var(--sgs-accent) 14%,transparent);color:var(--sgs-accent)}
.settings-group{padding:11px 0 13px;border-bottom:1px solid color-mix(in srgb,var(--sgs-border) 35%,transparent)}.settings-group:last-child{border:0;padding-bottom:0}.settings-group h3{display:flex;align-items:center;gap:7px;margin:0 0 8px;color:var(--sgs-accent);font-size:12px;letter-spacing:.06em}.settings-group h3::before{content:'';width:3px;height:11px;border-radius:2px;background:linear-gradient(var(--sgs-accent),color-mix(in srgb,var(--sgs-accent) 30%,transparent))}.settings-group label.row{margin:0;padding:9px 0;min-height:36px;font-size:12px}.settings-group label.row>span{display:flex;align-items:center;flex:0 1 auto;min-width:0;white-space:nowrap}.settings-group .muted{font-size:10px;line-height:1.7;color:var(--sgs-muted)}.settings-group .row input.sgs-input{flex:1 1 96px;width:0!important;min-width:72px;max-width:142px}.settings-group .address{margin:5px 0 8px}.settings-group .actions{gap:6px}.settings-group .actions button,.settings-group>button{min-height:29px;font-size:11px;padding:4px 8px}.settings-group .actions .icon-action{display:grid;place-items:center;width:30px;padding:5px;color:var(--sgs-muted);background:transparent;border-color:transparent;box-shadow:none}.settings-group .actions .icon-action:hover{color:var(--sgs-accent);background:var(--sgs-raised)}.settings-group .row select{max-width:145px}.settings-group>select{width:100%;max-width:none}.settings-group .notice{font-size:10px;line-height:1.7}.settings-group button .sgs-line-icon{vertical-align:-3px;margin-right:5px}.settings-group button:has(.sgs-line-icon){font-size:11px}.settings-group [data-setting=screenshotHideUI]{flex:none}
.font-preview{margin-top:12px;padding:12px 0 12px 10px;border-left:2px solid var(--sgs-accent);line-height:1.6}.font-preview strong{font-size:13px}.font-preview p{font-size:12px;margin:5px 0}.font-settings .sgs-segments button{min-width:0;flex:1;padding:6px 2px}.brand-name{min-width:0;flex:1}.brand small{font-size:9px}.brand .mark{flex:none}.brand [data-collapse]{flex:none;margin-left:0}.brand [data-update-hint]{display:inline-flex;align-items:center;justify-content:center;gap:4px;flex:none;min-height:28px;margin:0;padding:4px 7px;border:1px solid color-mix(in srgb,var(--sgs-accent) 48%,var(--sgs-border));border-radius:7px;background:linear-gradient(180deg,color-mix(in srgb,var(--sgs-accent) 20%,var(--sgs-surface)),color-mix(in srgb,var(--sgs-accent) 10%,var(--sgs-bg)));box-shadow:inset 0 1px color-mix(in srgb,var(--sgs-accent) 20%,transparent),0 2px 4px #0002;color:var(--sgs-accent);font-size:11px;font-weight:600;line-height:18px;cursor:pointer;white-space:nowrap;transition:background 140ms,border-color 140ms,box-shadow 140ms,transform 140ms}.brand [data-update-hint] svg{width:13px;height:13px;flex:none;stroke-width:1.8}.brand [data-update-hint][hidden]{display:none}.brand [data-update-hint]:hover{border-color:var(--sgs-accent);background:linear-gradient(180deg,color-mix(in srgb,var(--sgs-accent) 30%,var(--sgs-surface)),color-mix(in srgb,var(--sgs-accent) 17%,var(--sgs-bg)));box-shadow:inset 0 1px color-mix(in srgb,var(--sgs-accent) 28%,transparent),0 3px 7px #0003;transform:translateY(-1px)}.brand [data-update-hint]:active{transform:translateY(0);box-shadow:inset 0 1px 3px #0003}.brand [data-update-hint]:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:3px}

.brand [data-feedback]{display:flex;align-items:center;justify-content:center;gap:4px;flex:none;min-height:28px;margin:0;padding:4px 6px;background:transparent;box-shadow:none;color:var(--sgs-muted);font-size:11px;line-height:18px;white-space:nowrap}
.brand [data-feedback] svg{width:14px;height:14px}
.brand [data-feedback]:hover,.brand [data-feedback]:focus-visible{color:var(--sgs-accent);border-color:var(--sgs-accent);background:var(--sgs-surface)}
.brand [data-feedback][data-unread],.compact [data-expand][data-unread]{position:relative;color:var(--sgs-accent)}
[data-unread]::after{content:'';position:absolute;top:3px;right:3px;width:6px;height:6px;border-radius:50%;background:var(--sgs-accent);pointer-events:none}
.brand small{white-space:nowrap;letter-spacing:.6px}
.brand{gap:5px;padding-left:10px;padding-right:10px}.brand-name small{overflow:hidden;text-overflow:ellipsis}
.brand [data-sync-action]{flex:none;min-width:28px;height:28px;margin:0;padding:0 5px;color:var(--sgs-muted);box-shadow:none}
.brand [data-sync-action][hidden]{display:none}.brand [data-sync-action] svg{width:16px;height:16px}
.brand [data-sync-action]:hover:not(:disabled){color:var(--sgs-accent);border-color:var(--sgs-accent)}
.brand [data-sync-action]:disabled{opacity:.5}
:host([data-tight-brand]) .brand{gap:4px}
:host([data-tight-brand]) .brand [data-update-hint] span,:host([data-tight-brand]) .brand[data-sync-controls] [data-feedback] span{display:none}
:host([data-tight-brand]) .brand [data-update-hint],:host([data-tight-brand]) .brand [data-collapse],:host([data-tight-brand]) .brand[data-sync-controls] [data-feedback]{width:28px;padding-left:0;padding-right:0}
:host([data-tight-brand][data-sync-bound]) .brand.has-update .brand-name small{display:none}
${typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__ ? '' : FEEDBACK_STYLES}
/* A short viewport must leave the footer accessible and the panel scrollable. */
:host,.shell{max-width:min(420px,100vw)}
:host(:not([data-collapsed])) .shell{display:flex;flex-direction:column;max-height:100vh;max-height:100dvh}
.shell>.brand,.shell>.status,.shell>.nav,.shell>.footer{flex:none}
:host([data-edge-docked]:not([data-edge-hidden])){transform:none}
.status span,.muted,.error,.toast{min-width:0;overflow-wrap:anywhere}
.nav button[aria-selected=true]{box-shadow:inset 0 -2px var(--sgs-accent)}
.nav button span{transition:opacity 70ms ease}
.nav button:focus-visible span{transition-delay:90ms}
@media(hover:hover){.nav button:hover span{transition-delay:90ms}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}@media(max-height:500px){.content{max-height:50vh;min-height:0}}
@media(max-height:380px){
 .plugin-header.is-pinned,.management-tabs{position:static}
 .content{scroll-padding-top:0!important}
 .brand{padding-top:6px;padding-bottom:4px}.status{padding-bottom:4px}.nav{padding-block:4px}
}
`;
export function createShell({ window: win, document: doc, settings, scope, getFeedbackAccount = () => ({}), canReserveGameViewport, sceneWatch, managedSync, preferenceSync, getStartupDiagnostics }) {
  const saveLayout = (key, value) => settings.set(key, value, true);
  let pendingCoreUpgrade = MICROCLIENT ? '' : settings.get('pendingCoreUpgrade', '');
  if (pendingCoreUpgrade && compareVersions(CORE_VERSION, pendingCoreUpgrade) >= 0) { pendingCoreUpgrade = ''; saveLayout('pendingCoreUpgrade', ''); }
  let gameView = 'battle', renderedKey = '', viewScroll = new Map();
  const host = doc.createElement('div'); host.dataset.sgsToolbox = 'core';
  const shadow = host.attachShadow({ mode: 'open' });
  const warningHost = doc.createElement('div');
  warningHost.dataset.sgsToolbox = 'viewport-warning';
  const warningShadow = warningHost.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>${scaleFonts(style)} .brand,.compact{--sgs-font-offset:0px}</style><section class="shell"><svg class="hud-locator" aria-hidden="true" focusable="false"><rect pathLength="100"/></svg><div class="compact" data-count-state="unknown"><span class="slash" title="剩余出杀次数暂不可用；双击展开，按住拖动"><span class="slash-seal" aria-hidden="true">杀</span><span class="slash-reading"><span class="slash-label">剩余</span><b data-slash aria-label="剩余出杀次数暂不可用">—</b></span></span><div class="compact-actions"><button data-screenshot title="截图并复制" aria-label="截图并复制"></button><button data-expand title="放大面板" aria-label="放大面板"></button></div></div><div class="compact-summary" aria-label="关注卡牌未见张数"></div><header class="brand"><div class="mark" aria-hidden="true"></div><div class="brand-name"><small>${EDITION.toUpperCase()} · ${CORE_VERSION}</small></div>${MICROCLIENT ? '' : '<button data-update-hint hidden title="有更新可用，点击前往更新" aria-label="有更新可用，点击前往更新"><span>更新</span></button>'}<button data-collapse title="折叠面板" aria-label="折叠面板"></button></header><div class="status"><i class="dot"></i><span>等待游戏运行时</span></div><nav class="nav" role="tablist">${categories.map(([id, title]) => `<button data-category="${id}" role="tab" aria-label="${title}" aria-selected="false"><span>${title}</span></button>`).join('')}</nav><main class="content" role="tabpanel"></main><footer class="footer"><span>${EDITION === 'dev' ? '开发版' : EDITION === 'lite' ? '轻量版' : '完整版'} ${CORE_VERSION}</span>${MICROCLIENT ? '' : '<button data-open-market title="打开插件市场" aria-label="打开插件市场">插件市场</button>'}</footer></section>`;
  for (const [selector, name] of [['.mark', 'toolbox'], ['[data-screenshot]', 'camera'], ['[data-expand]', 'expand'], ['[data-collapse]', 'collapse'], ['[data-update-hint]', 'refresh'], ['[data-open-market]', 'package']]) {
    shadow.querySelector(selector)?.prepend(createIcon(doc, name));
  }
  for (const [id] of categories) shadow.querySelector('[data-category="' + id + '"]').prepend(createIcon(doc, id));
  const content = shadow.querySelector('.content'), savedCategory = settings.get('category', 'game');
  const nav = shadow.querySelector('.nav'), categoryButtons = [...nav.querySelectorAll('[data-category]')];
  nav.setAttribute('aria-label', '工具箱分类');
  content.id = 'sgs-category-panel';
  for (const tab of categoryButtons) {
    tab.id = 'sgs-category-' + tab.dataset.category;
    tab.setAttribute('aria-controls', content.id);
  }
  let active = categories.some(([id]) => id === savedCategory) ? savedCategory : 'game';
  let management = MICROCLIENT ? 'settings' : 'market'; let renderedCleanup; let handlers = {}; const panels = new Map(); let toastTimer;
  const pageFolds = new Map();
  let switchPanel;
  function bindPageFold(id, toggle, body, title, legacyCollapsed, { doubleClick = false, onChange } = {}) {
    const pageKey = `openPluginGroup:${renderedKey}`, collapsedKey = `pluginCollapsed:${renderedKey}:${id}`;
    const apply = collapsed => {
      const changed = body.hidden !== collapsed;
      body.hidden = collapsed;
      toggle.setAttribute('aria-expanded', String(!collapsed));
      if (changed) onChange?.(!collapsed);
    };
    toggle.setAttribute('aria-controls', body.id);
    body.setAttribute('aria-label', title);
    body.setAttribute('role', 'region');
    const selected = settings.get(pageKey);
    apply(selected === undefined ? settings.get(collapsedKey, legacyCollapsed) === true : selected !== id);
    pageFolds.set(id, apply);
    const open = () => {
      saveLayout(pageKey, id);
      switchPanel(() => {
        for (const [peer, fold] of pageFolds) fold(peer !== id);
      }, body);
    };
    toggle.onclick = event => {
      if (doubleClick && event.detail > 1) return;
      if (toggle.getAttribute('aria-current') !== 'true') open();
      else {
        if (settings.get(pageKey) === undefined) saveLayout(collapsedKey, true);
        else saveLayout(pageKey, null);
        switchPanel(() => apply(true));
      }
    };
    if (doubleClick) toggle.ondblclick = open;
  }
  // Keep browser-only UI modules out of the microclient bundle.
  const browserFeedback = typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__ ? null : (() => {
    const feedbackButton = doc.createElement('button');
    feedbackButton.type = 'button'; feedbackButton.dataset.feedback = ''; feedbackButton.title = '前往反馈';
    feedbackButton.setAttribute('aria-label', '反馈');
    const feedbackLabel = doc.createElement('span'); feedbackLabel.textContent = '反馈';
    feedbackButton.append(createIcon(doc, feedbackIcon), feedbackLabel);
    shadow.querySelector('[data-update-hint]').before(feedbackButton);
    const expandButton = shadow.querySelector('[data-expand]');
    let dismissFeedbackToast;
    const feedbackInbox = createFeedbackInbox({ win, settings, scope, getAccount: getFeedbackAccount,
      onChange(entry) {
        feedbackReplies.update(entry);
        if (!entry.unread) { dismissFeedbackToast?.(); dismissFeedbackToast = undefined; }
        feedbackButton.toggleAttribute('data-unread', entry.unread);
        feedbackButton.title = entry.unread ? '有新的反馈回复' : '前往反馈';
        feedbackButton.setAttribute('aria-label', entry.unread ? '反馈，有新回复' : '反馈');
        expandButton.toggleAttribute('data-unread', entry.unread);
        expandButton.title = entry.unread ? '放大面板，有新的反馈回复' : '放大面板';
        expandButton.setAttribute('aria-label', expandButton.title);
      },
      onUnread: () => { dismissFeedbackToast = notify('有新的反馈回复，点击工具箱里的「反馈」查看。'); },
    });
    const feedbackForm = createFeedbackForm(win, doc, scope, getFeedbackAccount, feedbackInbox.tokenFor);
    const feedbackReplies = createFeedbackReplies(doc, scope, feedbackInbox);
    scope.listen(feedbackButton, 'click', () => {
      feedbackInbox.check();
      if (active !== 'manage' || management !== 'settings') {
        active = 'manage'; management = 'settings'; saveLayout('category', active); render();
      }
      content.scrollTop = 0;
      if (feedbackButton.hasAttribute('data-unread')) feedbackReplies.reveal();
      else feedbackForm.elements.message.focus({ preventScroll: true });
    });
    return { button: feedbackButton, inbox: feedbackInbox, form: feedbackForm, replies: feedbackReplies };
  })();
  let syncMode = 'private';
  const manageButton = shadow.querySelector('[data-category="manage"]');
  function refreshClaimBadges() {
    const binding = managedSync?.status().embeddedBindingReminder;
    const pending = Boolean(binding);
    const reminder = binding === 'claim' ? '主账号待认领' : pending ? '主账号待重新绑定' : '';
    const syncTab = content.querySelector('[data-sync-tab]');
    manageButton.toggleAttribute('data-claim-pending', pending);
    const alerts = manageButton.querySelector('.nav-alert')?.getAttribute('aria-label');
    const manageTitle = [alerts, reminder].filter(Boolean).join(' · ') || '管理';
    if (manageButton.title !== manageTitle) manageButton.title = manageTitle;
    if (syncTab) {
      syncTab.toggleAttribute('data-claim-pending', pending);
      if (pending && syncTab.title !== reminder) syncTab.title = reminder;
      else if (!pending) syncTab.removeAttribute('title');
    }
  }
  if (managedSync) scope.interval(refreshClaimBadges, 500);
  function openSyncSettings() {
    syncMode = 'public';
    active = 'manage'; management = 'sync'; saveLayout('category', active); render();
    content.scrollTop = 0;
  }
  if (managedSync && preferenceSync) {
    const anchor = browserFeedback?.button || shadow.querySelector('[data-collapse]');
    anchor.parentElement.dataset.syncControls = '';
    const upload = doc.createElement('button'), download = doc.createElement('button');
    upload.type = download.type = 'button';
    upload.dataset.syncAction = download.dataset.syncAction = '';
    upload.dataset.syncUpload = '';
    upload.title = '上传到云端';
    upload.setAttribute('aria-label', upload.title);
    upload.append(createIcon(doc, 'arrowUp'));
    anchor.before(upload, download);
    function refreshSyncButtons() {
      const { connected } = managedSync.status();
      upload.hidden = !connected;
      host.toggleAttribute('data-sync-bound', connected);
      upload.disabled = download.disabled = preferenceSync.busy;
      const label = connected ? '下载全部备份' : '云同步未启用，打开同步设置';
      if (download.title === label) return;
      download.toggleAttribute('data-sync-download', connected);
      download.toggleAttribute('data-sync-settings', !connected);
      download.title = label;
      download.setAttribute('aria-label', label);
      download.replaceChildren(createIcon(doc, connected ? 'arrowDown' : cloudOffIcon));
    }
    async function transferFromHeader(transfer) {
      try {
        const pending = transfer();
        refreshSyncButtons();
        const message = await pending;
        if (message) notify(message);
      } catch (error) { notify(error.message); }
      finally { refreshSyncButtons(); }
    }
    scope.listen(upload, 'click', () => transferFromHeader(preferenceSync.upload));
    scope.listen(download, 'click', () => managedSync.status().connected
      ? transferFromHeader(() => downloadSyncBackup(win, preferenceSync))
      : openSyncSettings());
    refreshSyncButtons();
    void managedSync.ready.then(refreshSyncButtons, () => {});
    scope.interval(refreshSyncButtons, 500);
  }
  const applyFontSize = () => {
    const choice = FONT_SIZES.find(([id]) => id === settings.get('fontSize', 'standard')) || FONT_SIZES[2];
    host.style.setProperty('--sgs-font-offset', `${choice[2]}px`);
    warningHost.style.setProperty('--sgs-font-offset', `${choice[2]}px`);
  };
  applyFontSize();
  const getCompactOpacity = () => {
    const saved = settings.get('compactOpacity', DEFAULT_COMPACT_OPACITY);
    return COMPACT_OPACITIES.includes(saved) ? saved : DEFAULT_COMPACT_OPACITY;
  };
  const applyCompactOpacity = () => host.style.setProperty('--sgs-compact-opacity', String(getCompactOpacity() / 100));
  applyCompactOpacity();
  // Plugins mount their own styles in this shadow root; use the same reading size.
  const scaleSheet = node => {
    if (node.nodeType !== 1) return;
    for (const sheet of [...(node.matches('style') ? [node] : []), ...node.querySelectorAll('style')]) {
      const scaled = scaleFonts(sheet.textContent);
      if (scaled !== sheet.textContent) sheet.textContent = scaled;
    }
  };
  if (win.MutationObserver) {
    const observer = new win.MutationObserver(records => {
      for (const record of records) {
        if (record.target.nodeType === 1 && record.target.matches('style')) scaleSheet(record.target);
        for (const node of record.addedNodes) scaleSheet(node);
      }
    });
    observer.observe(shadow, { childList: true, subtree: true }); scope.add(() => observer.disconnect());
  }
  if (!MICROCLIENT) scope.listen(shadow.querySelector('[data-update-hint]'), 'click', () => {
    active = 'manage'; management = 'market'; saveLayout('category', active); render();
    content.scrollTop = 0;
    const target = content.querySelector('[data-core-upgrade].has-update, .plugin-card.has-update');
    target?.scrollIntoView({ block: 'nearest' });
    target?.setAttribute('tabindex', '-1'); target?.focus({ preventScroll: true });
  });
  function openMarketForPlugin(id) {
    active = 'manage'; management = 'market'; saveLayout('category', active);
    marketView.selectPlugin(id);
    render();
    void marketView.fetchCatalog({ reuse: true }).then(() => {
      if (scope.closed || active !== 'manage' || management !== 'market' || !marketView.isSelected(id)) return;
      const target = [...content.querySelectorAll('[data-catalog-key]')].find(card => !card.hidden);
      if (target) { target.querySelector('button:not(:disabled)')?.focus({ preventScroll: true }); target.scrollIntoView?.({ block: 'center' }); }
      else content.querySelector('.plugin-search')?.focus();
    });
  }
  const el = (tag, text, cls) => { const n = doc.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const button = (text, fn) => { const n = el('button', text); n.addEventListener('click', async () => { n.disabled = true; try { await fn(); } catch (e) { notify(userErrorMessage(e)); } finally { n.disabled = false; } }); return n; };
  const marketView = typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__ ? null : createPluginMarket({ doc, content, settings, scope,
    getHandlers: () => handlers, render: refreshMarket, notify, el, button, svgIcon: name => createIcon(doc, name, 'ui-icon'),
    iconButton: (...args) => iconButton(...args),
  });
  const viewportWarning = el('div', SMALL_VIEWPORT_MESSAGE, 'toast');
  viewportWarning.dataset.position = 'top';
  viewportWarning.setAttribute('role', 'status');
  viewportWarning.hidden = true;
  warningShadow.append(el('style', scaleFonts(`${toastStyle}
    .toast[data-position=top]{top:calc(var(--viewport-top) + 22px);top:calc(var(--viewport-top) + 22px + env(safe-area-inset-top,0px));
      left:var(--viewport-center);width:max-content;max-width:min(36em,var(--viewport-width));
      font:13px/1.55 var(--sgs-font,"Microsoft YaHei",sans-serif);text-wrap:balance;background:var(--sgs-raised,#28251e);
      color:var(--sgs-text,#eee3cc);border-color:var(--sgs-border,#685535)}
    .toast[hidden]{display:none}`)), viewportWarning);
  const overflowingPanels = new Set();
  function positionViewportWarning() {
    if (!overflowingPanels.size) return;
    const { left, right, top } = panelViewport(win);
    viewportWarning.style.setProperty('--viewport-top', top + 'px');
    viewportWarning.style.setProperty('--viewport-center', (left + right) / 2 + 'px');
    viewportWarning.style.setProperty('--viewport-width', Math.max(1, right - left - 32) + 'px');
  }
  function registerViewportWarning() {
    const panel = {};
    return hidden => {
      const wasVisible = overflowingPanels.size > 0;
      if (hidden) overflowingPanels.add(panel);
      else overflowingPanels.delete(panel);
      const visible = overflowingPanels.size > 0;
      if (visible === wasVisible) return;
      if (visible) positionViewportWarning();
      viewportWarning.hidden = !visible;
    };
  }
  scope.listen(win, 'resize', positionViewportWarning);
  if (win.visualViewport?.addEventListener) {
    scope.listen(win.visualViewport, 'resize', positionViewportWarning);
    scope.listen(win.visualViewport, 'scroll', positionViewportWarning);
  }
  function notify(message, options) {
    shadow.querySelector('.toast')?.remove();
    clearTimeout(toastTimer);
    const n = el('div', message, 'toast');
    if (options?.position === 'top') n.dataset.position = 'top';
    n.setAttribute('role', 'status');
    shadow.append(n);
    toastTimer = setTimeout(() => n.remove(), 6000);
    return () => {
      if (!n.parentNode) return;
      clearTimeout(toastTimer);
      n.remove();
    };
  }
  function empty(title, text, icon = active) { const n = el('div', undefined, 'empty'); n.append(createIcon(doc, icon)); n.append(el('strong', title), el('div', text)); content.append(n); }
  async function exportDiagnostics() {
    if (typeof handlers.exportDiagnostics !== 'function') throw new Error('记牌诊断尚未准备好');
    const json = await handlers.exportDiagnostics();
    if (scope.closed) return;
    if (typeof json !== 'string') throw new Error('诊断数据格式无效');
    if (typeof win.URL?.createObjectURL !== 'function') throw new Error('当前浏览器暂不支持诊断文件下载');
    const blob = new win.Blob([json], { type: 'application/json;charset=utf-8' });
    const url = win.URL.createObjectURL(blob), link = doc.createElement('a');
    const release = scope.add(() => win.URL.revokeObjectURL(url));
    link.href = url; link.download = `三国杀OL工具箱-记牌诊断-${CORE_VERSION}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`; link.hidden = true;
    doc.documentElement.append(link);
    try { link.click(); notify('记牌诊断已导出为JSON 文件，未上传。'); }
    finally { link.remove(); scope.timeout(release, 1000); }
  }
  function showLegacyWarning() {
    if (typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__) return;
    shadow.querySelector('[data-legacy-warning]')?.remove();
    const panel = el('section', undefined, 'card'); panel.dataset.legacyWarning = ''; panel.setAttribute('role', 'status');
    panel.style.cssText = 'position:fixed;top:16px;right:0;width:min(320px,90vw);max-height:80vh;overflow:auto;z-index:10;box-shadow:0 8px 28px #0005';
    panel.append(el('strong', '旧小抄停用提醒'), el('p', '建议在篡改猴管理面板中关闭旧小抄，再刷新游戏。工具箱默认不退出或隐藏旧脚本，可关闭提醒继续使用。'));
    const steps = el('ol');
    for (const text of ['点击浏览器右上角的扩展图标，找到篡改猴（Tampermonkey）。', '点击篡改猴图标，选择“管理面板 / Dashboard”。', '关闭旧小抄脚本的开关，再返回游戏刷新页面。']) steps.append(el('li', text));
    steps.style.paddingLeft = '20px'; panel.append(steps);
    panel.append(helpTip(doc, '无需查找扩展 ID。若工具栏未显示篡改猴，可先在扩展菜单中将其固定。'));
    const details = el('details'); details.append(el('summary', '保存本机管理地址（可选）'));
    details.append(helpTip(doc, '打开管理面板后，复制其地址粘贴到这里。以后可一键复制，在地址栏打开；网页不能直接跳转到扩展内部页面。'));
    const input = el('input', undefined, 'sgs-input'); input.value = settings.get('userscriptDashboardAddress', ''); input.placeholder = '粘贴本机篡改猴管理面板地址'; input.setAttribute('aria-label', '本机篡改猴管理面板地址'); input.style.width = '100%';
    const hint = el('p', '', 'muted'); hint.setAttribute('role', 'status');
    const normalize = value => {
      const url = new URL(value.trim());
      if (!['chrome-extension:', 'moz-extension:', 'safari-web-extension:'].includes(url.protocol) || !url.hostname || url.pathname !== '/options.html' || url.username || url.password || url.port) throw new Error('请粘贴篡改猴管理面板的完整扩展地址（options.html）。');
      return url.protocol + '//' + url.hostname + '/options.html#nav=dashboard';
    };
    const actions = el('div', undefined, 'actions');
    actions.append(button('保存地址', () => { try { const address = normalize(input.value); settings.set('userscriptDashboardAddress', address); input.value = address; hint.textContent = '已保存到当前浏览器，已移除游戏链接等参数。'; } catch (error) { hint.textContent = userErrorMessage(error); } }), button('复制地址', async () => {
      try { input.value = normalize(input.value); } catch (error) { hint.textContent = userErrorMessage(error); return; }
      try { await win.navigator.clipboard.writeText(input.value); hint.textContent = '已复制，请粘贴到浏览器地址栏打开管理面板。'; } catch { input.focus(); input.select(); hint.textContent = '地址已选中，请按 Ctrl+C 复制。'; }
    }), button('清除地址', () => { settings.set('userscriptDashboardAddress', ''); input.value = ''; hint.textContent = '已清除本机地址。'; }));
    details.append(input, actions, hint); panel.append(details);
    panel.append(button('继续使用', () => panel.remove())); shadow.append(panel);
  }
  function renderAppearance(cleanups) {
    content.classList.add('appearance-page');
    const sizeGroup = el('section', undefined, 'plugin-group appearance-section font-settings');
    const sizeHeading = el('h3', undefined, 'plugin-heading');
    const sizeToggle = el('button', undefined, 'plugin-toggle'); sizeToggle.type = 'button';
    sizeToggle.append(createIcon(doc, 'typography'), el('span', '界面字号', 'plugin-title'), createIcon(doc, 'chevron', 'plugin-chevron'));
    const sizeBody = el('div', undefined, 'plugin-body'); sizeBody.id = 'core-font-settings';
    bindPageFold(':font-settings', sizeToggle, sizeBody, '界面字号', settings.get('fontSettingsCollapsed', false));
    sizeHeading.append(sizeToggle); sizeGroup.append(sizeHeading, sizeBody);
    const sizes = el('div', undefined, 'sgs-segments'); sizes.setAttribute('role', 'group'); sizes.setAttribute('aria-label', '界面字号');
    const selected = FONT_SIZES.some(([id]) => id === settings.get('fontSize', 'standard')) ? settings.get('fontSize', 'standard') : 'standard';
    for (const [id, label] of FONT_SIZES) {
      const option = button(label, () => {
        const previous = FONT_SIZES.find(([key]) => key === settings.get('fontSize', 'standard')) || FONT_SIZES[2];
        const next = FONT_SIZES.find(([key]) => key === id);
        const width = parseFloat(host.style.width) || 280;
        saveLayout('fontSize', id); applyFontSize();
        if (!host.hasAttribute('data-collapsed')) {
          const adjusted = applyEdgeWidth(width + (next[2] - previous[2]) * 10);
          saveLayout('width', adjusted);
          if (host.style.left) host.style.left = Math.max(0, Math.min(win.innerWidth - adjusted, parseFloat(host.style.left))) + 'px';
        }
        for (const node of sizes.children) node.setAttribute('aria-pressed', String(node.dataset.fontSize === id));
      });
      option.dataset.fontSize = id; option.setAttribute('aria-pressed', String(selected === id)); sizes.append(option);
    }
    const preview = el('div', undefined, 'font-preview'); preview.setAttribute('aria-label', '字号预览');
    preview.append(el('strong', '字号预览 · 三国杀 OL'), el('p', '选择适合你的阅读大小'), el('span', '剩余次数 12 · 已启用', 'muted'));
    sizeBody.append(sizes, preview, el('p', '字号只影响工具箱。浏览器限制存储时，设置仅在本页生效。', 'muted')); content.append(sizeGroup);
    const themeHeading = el('h3', undefined, 'plugin-heading');
    const themeToggle = el('button', undefined, 'plugin-toggle'); themeToggle.type = 'button';
    themeToggle.append(createIcon(doc, 'palette'), el('span', '主题工坊', 'plugin-title'), createIcon(doc, 'chevron', 'plugin-chevron'));
    const workshop = el('div', undefined, 'plugin-body'); workshop.id = 'core-theme-workshop';
    bindPageFold(':theme-workshop', themeToggle, workshop, '主题工坊', settings.get('themeWorkshopCollapsed', false));
    const themeGroup = el('section', undefined, 'plugin-group appearance-section');
    themeHeading.append(themeToggle); themeGroup.append(themeHeading, workshop); content.append(themeGroup);
    cleanups.push(mountThemeWorkshop(workshop, { document: doc, themes: handlers.themes, notify }));
    const openOfficialGallery = handlers.cardStyles?.openOfficialGallery && (() => {
      handlers.cardStyles.openOfficialGallery();
      setCollapsed(true);
    });
    cleanups.push(mountCardStyleWorkshop(content, { document: doc, cardStyles: handlers.cardStyles, settings, bindFold: bindPageFold, button, openOfficialGallery }));
  }
  function renderSettings(cleanups) {
    const first = content.children.length;
    if (getStartupDiagnostics) {
      const status = el('div', '', 'notice');
      status.setAttribute('role', 'status');
      const refresh = () => {
        const { summary } = getStartupDiagnostics();
        if (status.textContent !== summary) status.textContent = summary;
      };
      refresh();
      const timer = win.setInterval(refresh, 1000);
      cleanups.push(() => win.clearInterval(timer));
      const output = el('textarea', undefined, 'startup-code-fallback');
      output.setAttribute('aria-label', '启动诊断码');
      output.readOnly = true;
      output.rows = 4;
      output.hidden = true;
      const actions = el('div', undefined, 'actions');
      actions.append(button('复制启动诊断码', async () => {
        const { code } = getStartupDiagnostics();
        try { await win.navigator.clipboard.writeText(code); notify('启动诊断码已复制'); }
        catch {
          output.value = code;
          output.hidden = false;
          output.focus();
          output.select();
          notify('诊断码已选中，可手动复制');
        }
      }));
      content.append(el('h3', '启动诊断'), status, actions, output);
    }
    if (browserFeedback) content.append(el('h3', '反馈'), browserFeedback.replies.root, browserFeedback.form);
    {
      const edgeHeading = el('h3', 'HUD 靠边行为'); content.append(edgeHeading);
      const choices = el('div', undefined, 'sgs-segments'); choices.setAttribute('role', 'group'); choices.setAttribute('aria-label', 'HUD 靠边行为');
      for (const [value, label] of [['none', '无操作'], ['hide', '收起'], ['fixed', '固定']]) {
        const choice = button(label, () => {
          saveLayout('hudEdgeBehavior', value);
          const atEdge = host.hasAttribute('data-edge-docked') || host.getBoundingClientRect().right >= win.innerWidth - 12;
          setEdgeDocked(atEdge); render();
        });
        choice.dataset.edgeBehavior = value; choice.setAttribute('aria-pressed', String(edgeBehavior() === value)); choices.append(choice);
        if (mobileDevice() && value === 'fixed') { choice.disabled = true; choice.title = '移动端暂不支持固定侧栏'; }
        if (MICROCLIENT && value === 'hide') { choice.disabled = true; choice.title = '微端暂不支持靠边收起'; choice.style.cursor = 'not-allowed'; }
      }
      content.append(choices); edgeHeading.append(helpTip(doc, mobileDevice() ? '拖到右边缘后收起至右侧；点击边条或向左划展开，向右划或点击面板外收起。移动端暂不支持固定侧栏。' : MICROCLIENT ? '拖到右边缘时：无操作保持悬浮；固定为侧栏并为游戏画布留出空间。微端暂不支持靠边收起。' : '拖到右边缘时：无操作保持悬浮；收起在鼠标移开后隐藏；固定为侧栏并为游戏画布留出空间。'));
    }
    const opacityHeading = el('h3', '收起栏不透明度');
    opacityHeading.id = 'compact-opacity-heading';
    const opacityChoices = el('div', undefined, 'sgs-segments');
    opacityChoices.setAttribute('role', 'group');
    opacityChoices.setAttribute('aria-labelledby', opacityHeading.id);
    const selectedOpacity = getCompactOpacity();
    for (const value of COMPACT_OPACITIES) {
      const choice = button(`${value}%`, () => {
        saveLayout('compactOpacity', value);
        applyCompactOpacity();
        for (const option of opacityChoices.children) option.setAttribute('aria-pressed', String(option === choice));
      });
      choice.setAttribute('aria-pressed', String(value === selectedOpacity));
      opacityChoices.append(choice);
    }
    content.append(opacityHeading, opacityChoices, el('h3', '截图'));
    const cleanRow = el('label', undefined, 'row'); cleanRow.append(el('span', '截图时隐藏工具箱 UI'));
    const clean = el('input'); clean.type = 'checkbox'; styleSwitch(clean); clean.checked = settings.get('screenshotHideUI', true); clean.dataset.setting = 'screenshotHideUI';
    clean.onchange = () => settings.set('screenshotHideUI', clean.checked); cleanRow.append(clean); content.append(cleanRow);
    cleanRow.firstChild.append(helpTip(doc, '对局内隐藏 HUD、明牌与理牌等叠加；大厅仅隐藏 HUD。'));
    const shortcutRow = el('label', undefined, 'row'); shortcutRow.append(el('span', '截图快捷键'));
    const shortcut = el('input', undefined, 'sgs-input'); shortcut.readOnly = true; shortcut.style.width = '150px'; shortcut.setAttribute('aria-label', '截图快捷键');
    const showShortcut = () => { shortcut.value = shortcutLabel(settings.get('screenshotShortcut', DEFAULT_SCREENSHOT_SHORTCUT)); };
    showShortcut(); shortcut.onfocus = () => { shortcut.value = '请按快捷键…'; }; shortcut.onblur = showShortcut;
    shortcut.onkeydown = event => {
      event.preventDefault(); event.stopPropagation();
      if (event.isComposing || event.repeat) return;
      if (event.key === 'Escape') { shortcut.blur(); return; }
      const binding = shortcutFromEvent(event); if (!binding) return;
      settings.set('screenshotShortcut', binding); showShortcut(); shortcut.blur();
    };
    shortcutRow.append(shortcut); content.append(shortcutRow);
    const shotActions = el('div', undefined, 'actions');
    shotActions.append(iconButton('清除快捷键', 'trash', () => { settings.set('screenshotShortcut', null); showShortcut(); }, 'icon-action'), iconButton('恢复默认快捷键', 'rollback', () => { settings.set('screenshotShortcut', DEFAULT_SCREENSHOT_SHORTCUT); showShortcut(); }, 'icon-action'), button('截图并复制', () => handlers.screenshot?.())); content.append(shotActions);
    shortcutRow.firstChild.append(helpTip(doc, '点击录入快捷键，Esc 取消。截图自动复制到剪贴板。'));
    if (typeof __SGS_TOOLBOX_MICROCLIENT__ === 'undefined' || !__SGS_TOOLBOX_MICROCLIENT__) {
      const networkHeading = el('h3', 'GitHub 下载');
      networkHeading.append(helpTip(doc, '通过浏览器网络尝试 GitHub 和第三方加速节点，仅下载工具箱的公开文件，校验通过后使用。关闭后只请求原地址。'));
      const nodesRow = el('label', undefined, 'row');
      nodesRow.append(el('span', '使用公共加速节点'));
      const nodes = el('input'); nodes.type = 'checkbox'; styleSwitch(nodes);
      nodes.checked = settings.get('githubDirectNodes', true) !== false;
      nodes.onchange = () => settings.set('githubDirectNodes', nodes.checked);
      nodesRow.append(nodes); content.append(networkHeading, nodesRow);
      content.append(el('h3', '旧脚本兼容'));
      content.append(button('前往篡改猴管理', showLegacyWarning));
      const enabled = el('label', undefined, 'row'); enabled.append(el('span', '接管旧小抄界面')); const check = doc.createElement('input'); check.type = 'checkbox'; styleSwitch(check); check.checked = settings.get('compatEnabled', false); check.onchange = () => { settings.set('compatEnabled', check.checked); handlers.compat?.setEnabled(check.checked); }; enabled.append(check); content.append(enabled);
      const policy = el('select', undefined, 'sgs-select'); policy.setAttribute('aria-label', '旧脚本接管方式'); for (const [value, label] of [['exit-known', '退出已知版本并隐藏'], ['hide', '仅隐藏界面']]) { const option = el('option', label); option.value = value; policy.append(option); } policy.value = settings.get('compatPolicy', 'hide'); policy.onchange = () => { settings.set('compatPolicy', policy.value); handlers.compat?.setTakeoverPolicy?.(policy.value); render(); }; content.append(policy);
      const compatStatus = handlers.compat?.getStatus(); content.append(el('div', formatCompat(compatStatus), 'notice'));
      const actions = el('div', undefined, 'actions'); actions.append(iconButton('重新检测', 'reload', () => { handlers.compat?.scan(); render(); }, 'icon-action'), button('点选隐藏旧面板', () => startPicker())); content.append(actions);
      actions.append(helpTip(doc, '关闭接管时自动检测只在启动时运行，也可点击「重新检测」。隐藏旧界面后，其后台逻辑可能仍在运行。无法退出的脚本需在 Tampermonkey 中停用；已退出的脚本需刷新页面才能恢复。'));
    }
    if (typeof __SGS_TOOLBOX_DEVELOPMENT__ !== 'undefined' && __SGS_TOOLBOX_DEVELOPMENT__) {
      content.append(el('h3', '插件市场目录地址'));
      const input = el('input', undefined, 'address sgs-input'); input.value = settings.get('marketUrl', LOCAL_MARKET_URL); input.setAttribute('aria-label', '市场地址');
      const sources = el('div', undefined, 'sgs-segments'); sources.setAttribute('role', 'group'); sources.setAttribute('aria-label', '市场连接方式');
      const selected = input.value === '' ? '离线' : input.value === LOCAL_MARKET_URL ? '本机' : '自定义';
      for (const [label, url] of [['离线', ''], ['本机', LOCAL_MARKET_URL], ['自定义', null]]) {
        const choice = button(label, () => {
          if (url === null) { input.disabled = false; input.focus(); input.select(); return; }
          handlers.setMarketUrl(url); render(); notify(url ? '市场地址已选择，手动连接后读取目录' : '已切换为离线，可继续导入插件包');
        });
        choice.style.cssText = 'white-space:nowrap;padding:4px 3px';
        choice.setAttribute('aria-pressed', String(label === selected)); sources.append(choice);
      }
      input.disabled = selected === '离线';
      const saveActions = el('div', undefined, 'actions');
      saveActions.append(button('保存地址', () => { handlers.setMarketUrl(input.value); render(); notify('市场地址已保存'); }), helpTip(doc, '开发版仅连接本地市场，不自动连接远程来源；可手动保存自定义地址，离线仍可导入插件包。'));
      content.append(sources, input, saveActions);
    }
    const diagnosticHeading = el('h3', '记牌诊断');
    const diagnosticContent = '导出本局最近的卡牌记录、本人选牌、选人和点击确定前后的状态，以及相关出牌辅助设置和可用的记忆技能编号。';
    diagnosticHeading.append(helpTip(doc, diagnosticContent + '对局中也会记录本人武将的等阶和边框。文件不含账号、昵称或完整登录数据，只保存到本机。'));
    content.append(diagnosticHeading, button('导出记牌诊断', exportDiagnostics));
    let group;
    for (const node of [...content.children].slice(first)) {
      if (node.tagName === 'H3') { group = el('section', undefined, 'settings-group'); content.append(group); }
      group.append(node);
    }
    for (const b of content.querySelectorAll('.settings-group button')) {
      const icon = { '截图并复制': 'camera', '保存地址': 'save', '导出记牌诊断': 'download', '点选隐藏旧面板': 'pointer' }[b.textContent];
      if (icon) b.prepend(controlIcon(doc, icon));
    }

  }
  function formatCompat(status) {
    if (!status) return '兼容控制器等待启动。';
    if (typeof status === 'string') return status;
    const hidden = status.hiddenCount ?? status.hidden?.length ?? status.hiddenElements?.length ?? 0;
    const exits = status.exitCalls?.length ?? status.exitCalled?.length ?? status.exits?.length ?? 0;
    return `已隐藏 ${hidden} 个旧界面；退出调用 ${exits} 次。`;
  }
  let cancelPicker;
  function startPicker() {
    cancelPicker?.();
    notify('点击需要隐藏的旧脚本面板；Esc 取消。');
    const finish = () => { cancelPicker?.(); };
    const cancel = e => { if (e.key === 'Escape') finish(); };
    const pick = e => {
      if (e.composedPath().includes(host)) return;
      const target = e.target;
      if (!target || ['HTML', 'BODY', 'CANVAS'].includes(target.tagName) || target.id === 'bgDiv') { notify('请点选旧面板本身，不要选择游戏画布。'); return; }
      e.preventDefault(); e.stopImmediatePropagation(); finish();
      if (handlers.compat?.hideElement(target)) notify('所选元素已隐藏，可关闭兼容模式恢复。');
      else notify(settings.get('compatEnabled', false) ? '所选元素无法隐藏。' : '请先开启「接管旧小抄界面」。');
    };
    const timer = setTimeout(() => { doc.addEventListener('click', pick, true); doc.addEventListener('keydown', cancel, true); }, 0);
    cancelPicker = scope.add(() => {
      clearTimeout(timer);
      doc.removeEventListener('click', pick, true);
      doc.removeEventListener('keydown', cancel, true);
      cancelPicker = undefined;
    });
  }
  const svgIcon = name => createIcon(doc, name, 'ui-icon');
  const iconButton = (label, icon, fn, cls = '') => { const n = button('', fn); n.title = label; n.setAttribute('aria-label', label); n.className = cls; n.append(svgIcon(icon), el('span', label, 'sr-only')); return n; };
  function coreUpdateStatus() {
    const version = marketView.currentMarketState().catalog?.core?.version;
    return typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version) ? { version, order: compareVersions(version, CORE_VERSION) } : null;
  }
  // The desktop microclient provides its own core update controls.
  const renderCoreUpgrade = typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__ ? null : () => {
    const state = marketView.currentMarketState(), latest = coreUpdateStatus();
    const card = el('section', undefined, 'card plugin-card' + (latest?.order > 0 ? ' has-update' : ''));
    card.dataset.coreUpgrade = '';
    marketView.pluginIdentity(card, { name: '工具箱核心', version: CORE_VERSION, icon: 'toolbox', description: DEVELOPMENT ? '开发版：仅通过本机开发版安装页升级，安装完成后刷新游戏。' : '通过用户脚本安装页升级，安装完成后刷新游戏。' });
    const status = !state.client ? '离线 · 未检测核心版本' : state.loading ? '正在检测核心版本…' : state.error ? '核心版本检测失败，请重试' : !latest ? '尚未获取核心正式版信息' : latest.order > 0 ? '发现核心更新：' + CORE_VERSION + ' → ' + latest.version : latest.order < 0 ? '当前核心高于市场正式版 ' + latest.version : '核心已是市场最新正式版';
    card.append(el('div', DEVELOPMENT ? '开发版仅从本机 dev 构建升级；请先运行 npm run dev。' : status, 'notice'));
    const link = el('a', latest?.order > 0 ? '跳转升级至 ' + latest.version : '查看核心安装页');
    const marketUrl = state.client?.baseUrl;
    const installMarketUrl = marketUrl || GITHUB_MARKET_URL;
    link.href = DEVELOPMENT ? 'http://127.0.0.1:17321/dev/toolbox.user.js' : new URL('../lite/toolbox.user.js', installMarketUrl + '/').href;
    link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.style.cssText = 'display:inline-flex;align-items:center;gap:6px;color:var(--sgs-accent);padding:6px 0;';
    const actions = el('div', undefined, 'core-upgrade-actions');
    link.addEventListener('click', () => {
      pendingCoreUpgrade = latest?.order > 0 ? latest.version : CORE_VERSION;
      settings.set('pendingCoreUpgrade', pendingCoreUpgrade);
      render();
      notify('已打开核心安装页；完成安装后，请返回此页点击“刷新生效”。');
    });
    link.prepend(svgIcon('update')); actions.append(link);
    if (!DEVELOPMENT && installMarketUrl === GITHUB_MARKET_URL) {
      const save = button('下载已校验脚本', async () => {
        save.disabled = true;
        try {
          const publicNodes = settings.get('githubDirectNodes', true) !== false;
          const release = new URL('../release.json', GITHUB_MARKET_URL + '/').href;
          const record = await downloadGithubFile(win.fetch.bind(win), release, {
            publicNodes, limit: 1024 * 1024, verify: data => {
              const item = JSON.parse(new TextDecoder().decode(data)).editions?.lite;
              if (!Number.isSafeInteger(item?.bytes) || item.bytes < 1 || item.bytes > 12 * 1024 * 1024 ||
                  !/^[a-f0-9]{64}$/.test(item.sha256)) throw Error('Lite 脚本更新清单无效');
              return item;
            }
          });
          await saveGithubFile(win, link.href, { ...record, publicNodes, filename: 'toolbox-lite.user.js' });
          notify('已下载并校验 Lite 脚本，可在篡改猴管理面板中导入。');
        } catch (error) { notify(userErrorMessage(error)); }
        finally { save.disabled = false; }
      });
      actions.append(save);
    }
    if (pendingCoreUpgrade) {
      const refresh = button('刷新生效', () => win.location.reload());
      refresh.prepend(svgIcon('refresh')); refresh.title = '完成脚本安装后，刷新当前游戏页面使新版核心生效';
      refresh.className = 'core-upgrade-refresh'; actions.append(refresh);
    }
    card.append(actions);
    if (pendingCoreUpgrade) {
      const reminder = el('div', '完成安装后，请刷新游戏使新版核心生效。当前页面仍运行 v' + CORE_VERSION + '。', 'core-upgrade-reminder');
      reminder.setAttribute('role', 'status'); card.append(reminder);
    }
    content.append(card);
  };
  function renderManagement(cleanups) {
    const tabs = el('div', undefined, 'tabs management-tabs');
    tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', '管理页面');
    const sections = [['settings', '设置'], ...(!MICROCLIENT ? [['market', '插件市场']] : []), ['appearance', '外观']];
    if (managedSync) sections.push(['sync', '云同步']);
    for (const [id, title] of sections) {
      const b = el('button', title); b.type = 'button'; b.dataset.managementTab = id;
      b.addEventListener('click', () => { management = id; render(); });
      if (management === id) b.className = 'active';
      b.setAttribute('aria-pressed', String(management === id));
      if (id === 'sync') b.dataset.syncTab = '';
      tabs.append(b);
    }
    content.append(tabs);
    if (management === 'settings') renderSettings(cleanups);
    else if (marketView && management === 'market') {
      renderCoreUpgrade(); marketView.renderMarket();
    }
    else if (management === 'appearance') renderAppearance(cleanups);
    else if (management === 'sync') {
      const syncSettings = mountSyncSettings(doc, win, managedSync, preferenceSync, {
        initialMode: syncMode, onModeChange: mode => { syncMode = mode; },
      });
      content.append(syncSettings.root);
      cleanups.push(syncSettings.dispose);
    }
  }
  // A background catalog refresh must not dispose the visible panel while
  // the player is switching sections, scrolling or editing a field.
  function refreshMarket() {
    if (scope.closed) return;
    if (renderedKey === 'manage:market') return render();
    refreshIndicators();
    refreshClaimBadges();
  }
  function refreshIndicators() {
    const installed = handlers.manager?.list() || [], market = marketView?.currentMarketState();
    const failedPlugins = new Set(handlers.manager?.loadIssues?.keys());
    for (const id of handlers.manager?.bundledInstallIssues?.keys() || []) failedPlugins.add(id);
    for (const item of installed) if (!item.maintenance && (item.error || (item.enabled && !item.active))) failedPlugins.add(item.id);
    const failures = failedPlugins.size, storageError = !!handlers.manager?.storageError;
    const upgrades = market?.catalog ? findPluginUpdates(installed, market.catalog.plugins).filter(item => item.status === 'update').length : 0;
    manageButton.querySelector('.nav-alert')?.remove();
    const coreUpgrade = Boolean(marketView) && coreUpdateStatus()?.order > 0;
    const updateHint = shadow.querySelector('[data-update-hint]');
    if (updateHint) {
      updateHint.hidden = !coreUpgrade && !upgrades;
      updateHint.parentElement.classList.toggle('has-update', !updateHint.hidden);
      updateHint.title = [coreUpgrade && '核心可升级', upgrades && `${upgrades} 个插件可更新`, '点击前往更新'].filter(Boolean).join(' · ');
    }
    const alerts = [coreUpgrade && '核心可升级', storageError && '插件存储读取失败', failures && `${failures} 个插件异常`, upgrades && `${upgrades} 个插件可更新`].filter(Boolean).join(' · ');
    if (alerts) { const badge = el('i', storageError ? '!' : String(failures || (upgrades + Number(coreUpgrade))), `nav-alert${failures || storageError ? ' is-error' : ''}`); badge.setAttribute('aria-label', alerts); manageButton.append(badge); }
    return { installed, failedPlugins, storageError };
  }
  function render() {
    if (scope.closed) return;
    const previousKey = renderedKey;
    const focusedTab = shadow.activeElement?.dataset.managementTab;
    const search = previousKey === 'manage:market' && shadow.activeElement?.matches('.plugin-search') ? shadow.activeElement : null;
    const selection = search && [search.selectionStart, search.selectionEnd, search.selectionDirection];
    const anchors = renderedKey === 'manage:market' ? [...content.querySelectorAll('[data-catalog-key]')]
      .filter(card => !card.hidden && card.getBoundingClientRect().bottom > content.getBoundingClientRect().top)
      .map(card => ({ key: card.dataset.catalogKey, top: card.getBoundingClientRect().top })) : [];
    const restoreScroll = () => {
      content.scrollTop = viewScroll.get(renderedKey) || 0;
      if (previousKey !== renderedKey) return;
      for (const anchor of anchors) {
        const card = [...content.querySelectorAll('[data-catalog-key]')].find(card => !card.hidden && card.dataset.catalogKey === anchor.key);
        if (card) { content.scrollTop += card.getBoundingClientRect().top - anchor.top; break; }
      }
    };
    if (renderedKey) viewScroll.set(renderedKey, content.scrollTop);
    try { renderedCleanup?.(); } catch {} renderedCleanup = null; content.replaceChildren(); pageFolds.clear(); content.classList.remove('has-plugin-panels', 'appearance-page');
    const cleanups = [];
    renderedCleanup = () => { for (const clean of cleanups.splice(0)) { try { clean(); } catch {} } };
    const { installed, failedPlugins, storageError } = refreshIndicators();
    for (const tab of categoryButtons) {
      const selected = tab.dataset.category === active;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected) content.setAttribute('aria-labelledby', tab.id);
    }
    renderedKey = active + ':' + (active === 'game' ? gameView : active === 'manage' ? management : '');
    if (active === 'manage') { renderManagement(cleanups); marketView?.filterPlugins(); }
    refreshClaimBadges();
    const category = active === 'manage' && management === 'appearance' ? 'appearance' : active;
    const manager = handlers.manager, registered = [...panels.values()].filter(p => p.category === category);
    const placeholders = [];
    if (manager && !manager.initializing) {
      const byId = new Map(installed.map(item => [item.id, item]));
      const issues = manager.bundledInstallIssues;
      for (const spec of MICROCLIENT ? [] : handlers.fullPluginPanels || []) {
        if (spec.category !== category) continue;
        const id = spec.pluginId, state = byId.get(id);
        if (state?.maintenance || (state && !state.enabled)) continue;
        if (registered.some(panel => panel.pluginId === id) && !issues?.has(id)) continue;
        if (state?.active && !issues?.has(id)) continue;
        const failed = failedPlugins.has(id) || !!state || !!storageError;
        placeholders.push({ ...spec, placeholder: failed ? '安装异常' : '未安装' });
      }
    }
    const unavailable = new Set(placeholders.map(spec => spec.pluginId));
    const categoryPanels = [...registered.filter(panel => !unavailable.has(panel.pluginId)), ...placeholders].sort(comparePanelOrder);
    const available = active === 'game' ? selectGamePanels(categoryPanels, gameView) : categoryPanels;
    if (!available.length && active !== 'manage') empty('尚未安装此类插件', active === 'game' ? '前往管理 → 插件市场安装卡牌插件。' : '此分类为后续插件保留。');
    const groups = new Map();
    const tabHosts = new Map();
    for (const panel of available) {
      if (panel.groupTabs && !tabHosts.has(panel.pluginId)) tabHosts.set(panel.pluginId, panel);
    }
    const appendPanel = (panel, body) => {
      const section = el('section'); section.dataset.panelId = panel.id; body.append(section);
      const tabs = tabHosts.get(panel.pluginId) === panel
        ? available.filter(child => child.groupTab && child.groupWith === panel.pluginId) : [];
      const groupTabs = tabs.map(child => {
        let mounted;
        return { id: child.id, title: child.title, mount(target) {
          if (!content.contains(section) || !section.contains(target) || target === section) {
            throw new Error('组内页签必须挂载在本面板的内容容器中。');
          }
          return mounted ??= appendPanel(child, target);
        } };
      });
      try { const clean = panel.render(section, { groupTabs }); if (typeof clean === 'function') cleanups.push(clean); }
      catch (e) { section.append(el('div', '面板加载失败：' + userErrorMessage(e), 'error')); }
      return section;
    };
    for (const panel of available) {
      if (panel.groupWith) continue;
      const id = panel.pluginId || panel.id;
      let body = groups.get(id);
      if (!body) {
        const title = panel.pluginName || panel.title || id;
        const group = el('section', undefined, 'plugin-group'); group.dataset.pluginGroup = id;
        const heading = el('h2', undefined, 'plugin-heading');
        const toggle = el('button', undefined, 'plugin-toggle'); toggle.type = 'button';
        const icon = el('span'); icon.setAttribute('aria-hidden', 'true');
        icon.append(svgIcon(panel.pluginIcon || 'package'));
        toggle.append(icon, el('span', title, 'plugin-title'));
        if (panel.placeholder) {
          const state = panel.placeholder;
          toggle.dataset.marketPlaceholder = '';
          toggle.append(el('span', `（${state}）`, `plugin-placeholder-state${state === '未安装' ? '' : ' error'}`), createIcon(doc, 'chevron', 'plugin-chevron'));
          toggle.setAttribute('aria-label', `${title}（${state}），前往插件市场`); toggle.title = toggle.getAttribute('aria-label');
          toggle.onclick = () => openMarketForPlugin(id);
          heading.append(toggle); group.append(heading); content.append(group);
          continue;
        }
        toggle.append(createIcon(doc, 'chevron', 'plugin-chevron'));
        body = el('div', undefined, 'plugin-body'); body.id = `plugin-body-${groups.size}`;
        bindPageFold(id, toggle, body, title, settings.get(`pluginCollapsed:${id}`, false), { doubleClick: true });
        heading.append(toggle); group.append(heading, body); content.append(group); groups.set(id, body);
      }
      appendPanel(panel, body);
    }
    for (const panel of available) {
      if (panel.groupTab && tabHosts.has(panel.groupWith)) continue;
      const body = panel.groupWith && groups.get(panel.groupWith);
      if (body) appendPanel(panel, body);
    }
    switchPanel = mountPanelSwitcher(content, win, cleanups);
    restoreScroll();
    if (focusedTab) {
      const tab = [...content.querySelectorAll('.management-tabs button')].find(b => b.dataset.managementTab === focusedTab);
      tab?.focus({ preventScroll: true });
    }
    if (selection && previousKey === renderedKey) {
      const field = content.querySelector('.plugin-search');
      field?.focus({ preventScroll: true });
      field?.setSelectionRange(...selection);
    }
  }
  for (const b of categoryButtons) scope.listen(b, 'click', () => { active = b.dataset.category; saveLayout('category', active); render(); });
  scope.listen(nav, 'keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const i = categoryButtons.indexOf(shadow.activeElement), count = categoryButtons.length;
    if (i < 0) return;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 :
      (i + (event.key === 'ArrowLeft' ? count - 1 : 1)) % count;
    event.preventDefault(); event.stopPropagation();
    categoryButtons[next].focus();
  });
  if (!MICROCLIENT) scope.listen(shadow.querySelector('[data-open-market]'), 'click', () => { active = 'manage'; management = 'market'; render(); });
  const setCollapsed = value => {
    if (value && host.hasAttribute('data-edge-docked')) {
      setEdgeDocked(false);
      const width = parseFloat(host.style.width) || 280;
      const free = settings.get('hudFloatingPosition', { x: Math.max(0, win.innerWidth - width - 24), y: 72 });
      host.style.left = Math.max(0, Math.min(win.innerWidth - 156, Number(free?.x) || 0)) + 'px';
      host.style.top = Math.max(0, Math.min(win.innerHeight - 45, Number(free?.y) || 0)) + 'px'; host.style.right = 'auto';
      saveLayout('position', { x: parseFloat(host.style.left), y: parseFloat(host.style.top) });
    }
    host.toggleAttribute('data-collapsed', value); saveLayout('collapsed', value); if (typeof syncGameViewport === 'function') syncGameViewport(); };
  host.toggleAttribute('data-collapsed', settings.get('collapsed', false));
  scope.listen(shadow.querySelector('[data-collapse]'), 'click', () => setCollapsed(true));
  // Constrain the rendered size, including the compact summary. A temporary
  // viewport change should not replace the saved position on a larger display.
  function fitHUD() {
    if (!host.isConnected || host.hasAttribute('data-edge-fixed')) return;
    // A full-page capture or a minimized webview can report a transient 1×1
    // viewport. Wait until at least the compact controls can be laid out.
    if (win.innerWidth < 156 || win.innerHeight < 45) return;
    const box = host.getBoundingClientRect();
    if (!box.width || !box.height) return;
    if (!host.hasAttribute('data-edge-docked') && (box.left < 0 || box.right > win.innerWidth)) {
      host.style.left = Math.max(0, Math.min(box.left, win.innerWidth - box.width)) + 'px';
      host.style.right = 'auto';
    }
    if (box.top < 0 || box.bottom > win.innerHeight) {
      host.style.top = Math.max(0, Math.min(box.top, win.innerHeight - box.height)) + 'px';
    }
  }
  const expandHUD = () => { setCollapsed(false); fitHUD(); };
  scope.listen(shadow.querySelector('[data-expand]'), 'click', expandHUD);
  scope.listen(shadow.querySelector('.compact'), 'dblclick', event => {
    if (event.target.closest('button')) return;
    event.preventDefault(); expandHUD();
  });
  scope.listen(shadow.querySelector('[data-screenshot]'), 'click', () => handlers.screenshot?.());
  // The Windows microclient remains a desktop even on touch-enabled hardware.
  const mobileDevice = () => !MICROCLIENT && (!!win.navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod|Mobile/i.test(win.navigator.userAgent || '') || (win.navigator.platform === 'MacIntel' && win.navigator.maxTouchPoints > 1) || !!win.matchMedia?.('(pointer: coarse)').matches);
  if (MICROCLIENT && settings.get('hudEdgeBehavior', 'fixed') === 'hide') saveLayout('hudEdgeBehavior', 'fixed');
  // Native title tooltips are unavailable on touch screens. A tap shows the
  // same explanation without swallowing the control's normal action.
  host.toggleAttribute('data-mobile', mobileDevice());
  const edgeTab = doc.createElement('button'); edgeTab.className = 'edge-tab'; edgeTab.textContent = '‹'; edgeTab.setAttribute('aria-label', '展开工具箱侧栏'); shadow.append(edgeTab);
  scope.listen(edgeTab, 'click', () => revealEdge());
  // On touch the tab can disappear at pointerup. Do not let a compatibility
  // mouse event focus or activate a control that just appeared beneath it.
  scope.listen(edgeTab, 'touchend', event => {
    if (event.cancelable && !host.hasAttribute('data-edge-hidden')) event.preventDefault();
  }, { passive: false });
  const touchTip = doc.createElement('div'); touchTip.setAttribute('popover', 'manual'); touchTip.setAttribute('role', 'tooltip');
  touchTip.style.cssText = 'position:fixed;inset:auto;margin:0;max-width:min(300px,calc(100vw - 24px));padding:9px 12px;border:1px solid var(--sgs-border);border-radius:8px;background:var(--sgs-raised);color:var(--sgs-text);font:12px/1.7 var(--sgs-font);overflow-wrap:anywhere;pointer-events:none;box-shadow:0 6px 24px #0004';
  if (typeof touchTip.showPopover === 'function') {
    shadow.append(touchTip); let touchTipTimer;
    const closeTouchTip = () => { clearTimeout(touchTipTimer); if (touchTip.matches(':popover-open')) touchTip.hidePopover(); };
    scope.listen(shadow, 'click', event => {
      if (!mobileDevice()) return;
      closeTouchTip();
      const target = event.target.closest?.('[title]');
      if (!target?.title || target.hasAttribute('data-help-tip') || !target.getClientRects().length) return;
      // The selected title is still visible above the panel. Only pop up
      // its full name when it was actually ellipsized on this screen.
      const label = target.matches('.plugin-toggle') && target.querySelector('.plugin-title');
      if (label && label.scrollWidth <= label.clientWidth) return;
      touchTip.textContent = target.title; touchTip.showPopover();
      const box = target.getBoundingClientRect(), bounds = touchTip.getBoundingClientRect();
      touchTip.style.left = Math.max(12, Math.min(box.left, win.innerWidth - bounds.width - 12)) + 'px';
      touchTip.style.top = Math.max(12, box.bottom + bounds.height + 8 < win.innerHeight ? box.bottom + 6 : box.top - bounds.height - 6) + 'px';
      touchTipTimer = setTimeout(closeTouchTip, 3500);
    });
    scope.listen(doc, 'pointerdown', closeTouchTip); scope.listen(content, 'scroll', closeTouchTip); scope.add(closeTouchTip);
  }
  const edgeBehavior = () => { const value = settings.get('hudEdgeBehavior', 'fixed'); return mobileDevice() ? (value === 'none' ? 'none' : 'hide') : MICROCLIENT && value === 'hide' ? 'fixed' : ['none', 'hide', 'fixed'].includes(value) ? value : 'fixed'; };
  const gameViewport = createGameViewport({ window: win, document: doc, scope, canReserve: canReserveGameViewport, sceneWatch });
  const syncGameViewport = () => gameViewport.reserve(host.hasAttribute('data-edge-fixed') ? (host.hasAttribute('data-collapsed') ? 156 : parseFloat(host.style.width) || 280) : 0);
  let edgeHideTimer, draggingHUD = false;
  const revealEdge = () => { clearTimeout(edgeHideTimer); host.removeAttribute('data-edge-hidden'); };
  const hasKeyboardFocus = () => host.matches(':focus-visible') || !!shadow.activeElement?.matches(':focus-visible');
  const hideEdge = () => {
    clearTimeout(edgeHideTimer);
    if (!host.hasAttribute('data-edge-docked') || host.hasAttribute('data-edge-fixed') || draggingHUD || hasKeyboardFocus()) return;
    edgeHideTimer = setTimeout(() => { if (!scope.closed && !draggingHUD && !hasKeyboardFocus()) host.setAttribute('data-edge-hidden', ''); }, 180);
  };
  const setEdgeDocked = (value, hidden = false) => {
    const behavior = edgeBehavior(), docked = !!value && behavior !== 'none'; revealEdge();
    host.toggleAttribute('data-edge-docked', docked); host.toggleAttribute('data-edge-fixed', docked && behavior === 'fixed'); host.toggleAttribute('data-edge-hidden', docked && behavior === 'hide' && hidden);
    if (docked) { setCollapsed(false); host.tabIndex = 0; host.setAttribute('aria-label', behavior === 'fixed' ? '工具箱固定侧栏' : '工具箱自动隐藏侧栏'); }
    else { host.removeAttribute('tabindex'); host.removeAttribute('aria-label'); }
    saveLayout('edgeDocked', docked); syncGameViewport();
  };
  const edgeResizer = doc.createElement('div'); edgeResizer.className = 'edge-resizer'; edgeResizer.tabIndex = 0;
  const snapHint = doc.createElement('div');
  snapHint.textContent = '松开吸附'; snapHint.hidden = true; snapHint.setAttribute('aria-hidden', 'true');
  snapHint.style.cssText = 'position:fixed;right:8px;top:45%;padding:8px 12px;border:1px solid var(--sgs-accent);border-radius:7px;background:var(--sgs-bg);color:var(--sgs-accent);box-shadow:0 4px 16px #0005;pointer-events:none;z-index:20;font-size:12px';
  shadow.append(snapHint);
  edgeResizer.setAttribute('role', 'separator'); edgeResizer.setAttribute('aria-orientation', 'vertical'); edgeResizer.setAttribute('aria-label', '调整侧栏宽度'); edgeResizer.title = '向左拖动加宽，向右拖动变窄；方向键调整';
  edgeResizer.setAttribute('aria-valuemin', '248'); edgeResizer.setAttribute('aria-valuemax', '420');
  const grip = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'); grip.setAttribute('viewBox', '0 0 24 24'); grip.setAttribute('aria-hidden', 'true');
  const gripPath = doc.createElementNS('http://www.w3.org/2000/svg', 'path'); gripPath.setAttribute('d', 'M5 11l8 8M5 16l3 3'); grip.append(gripPath); edgeResizer.append(grip); shadow.append(edgeResizer);
  const applyEdgeWidth = value => {
    const width = Math.max(248, Math.min(420, Math.round(value))); host.style.width = width + 'px'; shadow.querySelector('.shell').style.width = width + 'px';
    edgeResizer.setAttribute('aria-valuenow', String(width)); syncGameViewport(); return width;
  };
  let edgeResize;
  const finishEdgeResize = event => {
    if (!edgeResize || event?.pointerId !== undefined && event.pointerId !== edgeResize.pointerId) return;
    const { pointerId } = edgeResize;
    edgeResize = undefined;
    draggingHUD = false;
    if (edgeResizer.hasPointerCapture?.(pointerId)) edgeResizer.releasePointerCapture(pointerId);
    saveLayout('width', parseFloat(host.style.width));
    if (!host.matches(':hover')) hideEdge();
  };
  scope.listen(edgeResizer, 'pointerdown', event => {
    if (event.button !== 0 || draggingHUD) return; event.preventDefault(); event.stopPropagation(); revealEdge(); draggingHUD = true;
    edgeResize = { pointerId: event.pointerId, x: event.clientX, width: host.getBoundingClientRect().width };
    try { edgeResizer.setPointerCapture(event.pointerId); } catch { /* No active native pointer for synthetic events. */ }
  });
  scope.listen(win, 'pointermove', event => {
    if (!edgeResize || event.pointerId !== edgeResize.pointerId) return;
    if (event.buttons === 0) { finishEdgeResize(event); return; }
    event.preventDefault();
    applyEdgeWidth(edgeResize.width + edgeResize.x - event.clientX);
  });
  scope.listen(win, 'pointerup', finishEdgeResize); scope.listen(win, 'pointercancel', finishEdgeResize);
  scope.listen(win, 'blur', finishEdgeResize); scope.listen(edgeResizer, 'lostpointercapture', finishEdgeResize);
  scope.listen(edgeResizer, 'keydown', event => {
    const current = parseFloat(host.style.width) || 280;
    const next = { ArrowLeft: current + 8, ArrowRight: current - 8, Home: 248, End: 420 }[event.key];
    if (next === undefined) return; event.preventDefault(); saveLayout('width', applyEdgeWidth(next));
  });
  scope.listen(host, 'pointerdown', event => { if (event.pointerType !== 'touch' || !host.hasAttribute('data-edge-hidden')) revealEdge(); });
  installEdgeSwipe({ win, host, scope, mobile: mobileDevice, reveal: revealEdge, hide: () => { shadow.activeElement?.blur(); host.blur(); hideEdge(); } });
  scope.listen(doc, 'pointerdown', event => { if (mobileDevice() && !event.composedPath().includes(host)) hideEdge(); });
  scope.listen(host, 'pointerenter', event => { if (event.pointerType !== 'touch' && !mobileDevice()) revealEdge(); });
  scope.listen(host, 'pointerleave', event => { if (event.pointerType !== 'touch' && !mobileDevice()) hideEdge(); });
  scope.listen(host, 'focusin', () => { if (!mobileDevice() || shadow.activeElement !== edgeTab) revealEdge(); });
  scope.listen(host, 'focusout', () => { if (!host.matches(':hover')) hideEdge(); });
  function keepEditorVisible() {
    const field = shadow.activeElement;
    if (!mobileDevice() || active !== 'manage' || !field?.matches('input,textarea') || !content.contains(field)) return;
    const viewport = win.visualViewport;
    const panel = content.getBoundingClientRect(), editor = field.getBoundingClientRect();
    const bottom = Math.min(panel.bottom, win.innerHeight, viewport ? viewport.offsetTop + viewport.height : Infinity);
    if (editor.bottom > bottom - 8) content.scrollTop += editor.bottom - bottom + 8;
    else if (editor.top < panel.top + 8) content.scrollTop += editor.top - panel.top - 8;
  }
  scope.listen(win, 'resize', () => {
    const mobile = mobileDevice();
    const changed = host.hasAttribute('data-mobile') !== mobile;
    host.toggleAttribute('data-mobile', mobile);
    if (changed) {
      setEdgeDocked(host.hasAttribute('data-edge-docked'), host.hasAttribute('data-edge-hidden'));
      if (active === 'manage') render();
    }
    fitHUD();
    keepEditorVisible();
  });
  if (win.visualViewport) scope.listen(win.visualViewport, 'resize', keepEditorVisible);
  scope.add(() => clearTimeout(edgeHideTimer));
  setEdgeDocked(settings.get('edgeDocked', false), true);
  const position = settings.get('position', null);
  if (Number.isFinite(position?.x) && Number.isFinite(position?.y)) {
    host.style.left = position.x + 'px'; host.style.top = position.y + 'px'; host.style.right = 'auto';
  }
  const savedWidth = Number(settings.get('width', 280));
  host.style.width = (Number.isFinite(savedWidth) ? Math.max(248, Math.min(420, savedWidth)) : 280) + 'px';
  edgeResizer.setAttribute('aria-valuenow', String(parseFloat(host.style.width))); syncGameViewport();
  if (win.ResizeObserver) {
    let saveWidth, observedWidth;
    const observer = new win.ResizeObserver(entries => {
      if (!draggingHUD) fitHUD();
      if (host.hasAttribute('data-collapsed')) return;
      const width = Math.round(entries[0].borderBoxSize?.[0]?.inlineSize || shadow.querySelector('.shell').getBoundingClientRect().width);
      // Opening a panel changes the height every frame, not the game viewport.
      if (win.innerWidth < 248 || width < 248 || width === observedWidth) return;
      if (width === win.innerWidth && width < parseFloat(host.style.width)) {
        host.toggleAttribute('data-tight-brand', width < 300);
        observedWidth = undefined;
        return;
      }
      observedWidth = width;
      host.toggleAttribute('data-tight-brand', width < 300);
      host.style.width = width + 'px';
      edgeResizer.setAttribute('aria-valuenow', String(width));
      syncGameViewport();
      clearTimeout(saveWidth);
      saveWidth = setTimeout(() => saveLayout('width', width), 200);
    });
    observer.observe(shadow.querySelector('.shell')); scope.add(() => { observer.disconnect(); clearTimeout(saveWidth); });
  }
  for (const handle of shadow.querySelectorAll('.brand,.compact')) scope.listen(handle, 'pointerdown', e => {
    if (mobileDevice() && e.pointerType === 'touch' && host.hasAttribute('data-edge-docked')) return;
    if (e.button !== 0 || e.target.closest('button') || draggingHUD) return;
    e.preventDefault(); e.stopPropagation();
    let moved = false, finished = false, snapReady = false, releaseDrag;
    const rect = host.getBoundingClientRect(), dx = e.clientX - rect.left, dy = e.clientY - rect.top;
    draggingHUD = true;
    const cleanup = () => {
      snapHint.hidden = true;
      win.removeEventListener('pointermove', move, true); win.removeEventListener('pointerup', up, true);
      win.removeEventListener('pointercancel', up, true); win.removeEventListener('blur', up);
      handle.removeEventListener('lostpointercapture', up);
      if (handle.hasPointerCapture?.(e.pointerId)) handle.releasePointerCapture(e.pointerId);
    };
    const up = event => {
      if (finished || event?.pointerId !== undefined && event.pointerId !== e.pointerId) return;
      if (event?.type === 'pointerup') updatePosition(event);
      releaseDrag();
      if (scope.closed || !moved) return;
      fitHUD();
      saveLayout('position', { x: host.offsetLeft, y: host.offsetTop });
      if (event?.type !== 'pointercancel' && edgeBehavior() !== 'none' && snapReady) { setEdgeDocked(true); if (mobileDevice() || !host.matches(':hover')) hideEdge(); }
    };
    const updatePosition = event => {
      if (!moved) {
        if (Math.abs(event.clientX - e.clientX) <= 3 && Math.abs(event.clientY - e.clientY) <= 3) return;
        moved = true;
        if (!host.hasAttribute('data-edge-docked') && rect.right < win.innerWidth - 12) {
          saveLayout('hudFloatingPosition', { x: rect.left, y: rect.top });
        }
        setEdgeDocked(false);
      }
      host.style.left = Math.max(0, Math.min(win.innerWidth - rect.width, event.clientX - dx)) + 'px';
      host.style.top = Math.max(0, Math.min(win.innerHeight - host.offsetHeight, event.clientY - dy)) + 'px'; host.style.right = 'auto';
      // Use the intended drag position as well as the pointer: the native window
      // can stop delivering movement at its border, before the panel reaches it.
      const gap = win.innerWidth - Math.max(event.clientX, event.clientX - dx + rect.width);
      snapReady = moved && edgeBehavior() !== 'none' && gap <= (snapReady ? 72 : 48);
      snapHint.hidden = !snapReady;
    };
    const move = event => {
      if (event.pointerId !== e.pointerId) return;
      if (event.buttons === 0) { up(event); return; }
      event.preventDefault(); updatePosition(event);
    };
    win.addEventListener('pointermove', move, true); win.addEventListener('pointerup', up, true); win.addEventListener('pointercancel', up, true); win.addEventListener('blur', up);
    handle.addEventListener('lostpointercapture', up);
    releaseDrag = scope.add(() => { finished = true; cleanup(); draggingHUD = false; });
    try { handle.setPointerCapture(e.pointerId); } catch { /* Synthetic replay events have no active pointer. */ }
  });
  const mount = () => {
    if (!doc.documentElement) return;
    if (!host.isConnected) doc.documentElement.append(host);
    if (!warningHost.isConnected) doc.documentElement.append(warningHost);
  }; mount(); scope.interval(mount, 1000);
  scope.add(() => {
    try { renderedCleanup?.(); }
    finally { renderedCleanup = null; clearTimeout(toastTimer); host.remove(); warningHost.remove(); }
  });
  const compactSummaries = new Map();
  const statusLine = shadow.querySelector('.status');
  const statusText = statusLine.querySelector('span');
  const compact = shadow.querySelector('.compact');
  const slashCount = compact.querySelector('[data-slash]');
  const slash = compact.querySelector('.slash');
  function setCompactSummary(id, items) {
    if (items.length) compactSummaries.set(id, items); else compactSummaries.delete(id);
    const summary = shadow.querySelector('.compact-summary'); summary.replaceChildren();
    for (const rows of compactSummaries.values()) for (const item of rows) {
      const row = el('div', undefined, 'compact-summary-row');
      row.title = item.detail || ''; row.append(el('span', item.label), el('b', item.value)); summary.append(row);
    }
  }
  render(); fitHUD();
  return { host, shadow, setCompactSummary, notify, registerViewportWarning, showLegacyWarning, render, checkFeedbackReplies: browserFeedback?.inbox.check, setGameView(value) {
    const next = value === 'shanhe' || value === 'shanhe-battle' ? value : 'battle';
    if (next === gameView) return;
    gameView = next; if (active === 'game') render();
  }, setRemainingSlash(value) {
    const known = Number.isFinite(value), text = value === Infinity ? '∞' : known ? String(value) : '—';
    if (slashCount.textContent !== text) slashCount.textContent = text;
    const state = value === Infinity ? 'unlimited' : !known ? 'unknown' : value === 0 ? 'empty' : 'ready';
    const size = text.length > 2 ? 'long' : 'normal';
    if (compact.dataset.countState !== state) compact.dataset.countState = state;
    if (compact.dataset.countSize !== size) compact.dataset.countSize = size;
    const label = value === Infinity ? '出杀次数不限' : known ? `剩余出杀次数：${text}` : '剩余出杀次数暂不可用';
    if (slashCount.getAttribute('aria-label') !== label) slashCount.setAttribute('aria-label', label);
    const title = label + '；双击展开，按住拖动';
    if (slash.title !== title) slash.title = title;
  }, setHandlers(value, { deferStartupMarket = false } = {}) {
    const first = !handlers.manager; handlers = value; render();
    if (marketView && first && handlers.market?.() && !deferStartupMarket) scope.timeout(() => marketView.fetchCatalog({ reuse: true }), 1500);
  },
  startMarketUpdates() { return marketView?.start(); },
  setStatusVisible(visible) { if (statusLine.hidden !== !visible) statusLine.hidden = !visible; },
  setStatus(text) { if (statusText.textContent !== text) statusText.textContent = text; },
  applyTheme(tokens) {
    host.dataset.themeScheme = tokens.scheme === 'light' ? 'light' : 'dark';
    host.toggleAttribute('data-theme-textured', OPTIONAL_THEME_TOKENS.some(key => !!tokens[key]));
    for (const key of OPTIONAL_THEME_TOKENS) if (!tokens[key]) host.style.removeProperty('--sgs-' + key);
    for (const [key, value] of Object.entries(tokens)) if (typeof value === 'string') host.style.setProperty('--sgs-' + key, value);
    for (const key of ['raised', 'text', 'border', 'font']) {
      if (typeof tokens[key] === 'string') warningHost.style.setProperty('--sgs-' + key, tokens[key]);
    }
  }, registerPanel(spec) { if (panels.has(spec.id)) throw new Error('面板重复注册：' + spec.id); panels.set(spec.id, spec); render(); return () => { panels.delete(spec.id); render(); }; } };
}
