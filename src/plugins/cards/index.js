import { cardHelpers } from './helpers.js';
import { singleRiderShopVisible } from '../../shared/native-shop.js';
import { read } from '../../shared/safe-read.js';
import { isPokerReplayActive, POKER_REPLAY_ATTRIBUTE } from '../../shared/poker-replay-mode.js';
import { isNativePokerTable } from '../../shared/poker-table-mode.js';
import { scopedStyles } from '../../shared/scoped-styles.js';
import { CARD_MINIATURE_STYLES, CARD_SUITS, colorCardRank, createCardMiniature } from '../../shared/card-miniatures.js';
import { isNativeNodeVisibleOnStage } from '../../shared/native-tree.js';
import { CARD_OVERLAY_STYLES, SEAT_REVEAL_STYLES, nativeBox, nativeWindowClip } from '../../shared/card-reveals.js';
import { panelFits, panelViewport, reportPanelOverflow } from '../../shared/panel-viewport.js';
import { CARDS_ICON } from '../../ui/plugin-icons.js';
import { initialState, reduce, CARD_JOURNAL_EVENTS, indexHandCards, observedHandCandidates, handCandidates, zoneKey, metadata, sortCards, queryCardNames, queryCardPreview, deckComposition, seenInCycle, yichengDisplayCards, ZONE_NAMES, seatLabel } from './model.js';
import { battleSettingsVisible, createNativeEnhancements, REVEAL_COLUMN_LEVELS, REVEAL_OPACITY_LEVELS, revealColumns, revealOpacity, roundInfoBounds } from './native.js';
import { skillHints, SKILL_HINT_GROUPS } from './skill-hints.js';
import { openRevealGuide } from './reveal-guide.js';
import { cardNotes, createSourceReader } from './source-description.js';
import { createDeckReader, DECK_READER_STYLES } from './deck-reader.js';

export { initialState, reduce } from './model.js';

const STYLES = `
.sgs-cards{font:13px/1.55 var(--sgs-font,"Microsoft YaHei",sans-serif);color:var(--sgs-text,#eee3cc)}
.sgs-cards *{box-sizing:border-box}.sgs-cards [hidden]{display:none!important}
.sgs-cards button,.sgs-cards input,.sgs-cards select{font:inherit;color:inherit}
.sgs-cards button,.sgs-cards select,.sgs-cards input[type=text]{border:1px solid var(--sgs-border,#665b42);background:var(--sgs-surface,#2c2922);border-radius:6px;padding:5px 8px}
.sgs-cards button{cursor:pointer}.sgs-cards button:hover{background:var(--sgs-raised,#383327);border-color:var(--sgs-accent,#dbba70)}
.sgs-cards button:focus-visible,.sgs-cards input:focus-visible,.sgs-cards select:focus-visible{outline:2px solid var(--sgs-accent,#dbba70);outline-offset:2px}
.sgs-cards h3{font-size:13px;font-weight:600;letter-spacing:.06em;margin:0 0 9px;color:var(--sgs-accent,#dbba70)}
.sgs-card-section{padding:13px 0;border-bottom:1px solid var(--sgs-border,#665b42)}.sgs-card-section:last-child{border-bottom:0}
.sgs-card-slash{display:flex;align-items:center;gap:7px;min-height:34px;padding:3px 9px 3px 6px;white-space:nowrap;border:1px solid color-mix(in srgb,var(--sgs-accent,#dbba70) 30%,var(--sgs-border,#665b42));border-radius:7px;background:linear-gradient(120deg,var(--sgs-raised,#383327),var(--sgs-surface,#2c2922))}
.sgs-card-slash-seal{display:grid;place-items:center;flex:none;width:25px;height:25px;color:var(--sgs-accent,#dbba70);font:calc(18px + var(--sgs-font-offset,0px))/1 "KaiTi","STKaiti","FangSong",serif;background:radial-gradient(ellipse,color-mix(in srgb,var(--sgs-accent,#dbba70) 14%,transparent),transparent 72%)}
.sgs-card-slash-label{color:var(--sgs-muted,#b7aa8c);font-size:calc(11px + var(--sgs-font-offset,0px))}
.sgs-card-slash-count{min-width:2ch;margin-left:auto;text-align:right;color:color-mix(in srgb,var(--sgs-accent,#dbba70) 46%,var(--sgs-text,#eee3cc));font:600 calc(19px + var(--sgs-font-offset,0px))/1 "Cambria","Georgia",serif;font-variant-numeric:tabular-nums}
.sgs-card-slash[data-count-state=empty] .sgs-card-slash-count,.sgs-card-slash[data-count-state=unknown] .sgs-card-slash-count{color:var(--sgs-muted,#b7aa8c)}
.sgs-card-muted,.sgs-card-empty{font-size:12px;color:var(--sgs-muted,#b7aa8c)}.sgs-card-empty{padding:6px 0}
.sgs-card-grid{display:flex;flex-wrap:wrap;gap:5px;align-items:center}.sgs-card-grid+.sgs-card-grid{margin-top:7px}
.sgs-card-chip{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;border:1px solid var(--sgs-border,#665b42);border-radius:5px;background:var(--sgs-raised,#383327);padding:3px 6px;line-height:1.5;font-size:12px;max-width:100%}
.sgs-card-chip.is-possible{border-style:dashed;opacity:.75}.sgs-card-chip.is-compact{font-size:11px;padding:2px 4px}
${CARD_MINIATURE_STYLES}
.sgs-card-suit{font-size:14px;letter-spacing:-.03em}.sgs-card-name{overflow:hidden;text-overflow:ellipsis;max-width:110px}.sgs-card-tag{font-size:10px;color:var(--sgs-muted,#b7aa8c);margin-left:3px}
.sgs-card-setting-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 12px;margin:10px 0}.sgs-card-setting{display:flex;gap:6px;align-items:center;font-size:12px}.sgs-card-setting input{accent-color:var(--sgs-accent,#dbba70)}
.sgs-cards.sgs-card-large .sgs-card-chip,.sgs-cards.sgs-card-large .sgs-card-suit,.sgs-cards.sgs-card-large .sgs-card-trail{font-size:17px!important;line-height:1.45;background:#141925;color:#fff;font-weight:700}
.sgs-card-settings>summary{cursor:pointer;color:var(--sgs-muted,#b7aa8c);font-size:12px;padding:5px 0}
.sgs-card-controls{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px}.sgs-card-controls button.is-active{border-color:var(--sgs-accent,#dbba70);color:var(--sgs-accent,#dbba70)}
.sgs-card-query-section>summary{cursor:pointer;font-size:13px;font-weight:600;color:var(--sgs-accent,#dbba70)}.sgs-card-query-section[open]>summary{margin-bottom:9px}
.sgs-card-query{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:10px}.sgs-card-query select[aria-label="按牌名筛选"],.sgs-card-query select[aria-label="按牌区筛选"]{grid-column:1/-1}.sgs-card-query select{width:100%;min-width:0;max-width:none}
.sgs-card-seat-row{margin:10px 0}.sgs-card-seat-heading{font-size:12px;margin:0 0 5px;color:var(--sgs-muted,#b7aa8c)}
.sgs-card-deck-header{display:flex;align-items:baseline;justify-content:space-between;gap:5px;margin-bottom:7px;white-space:nowrap}
.sgs-cards .sgs-card-deck-header h3{margin:0;font-size:calc(13px + var(--sgs-font-offset,0px))}
.sgs-card-deck-summary{margin:0;color:var(--sgs-accent,#dbba70);font-size:calc(11px + var(--sgs-font-offset,0px));font-variant-numeric:tabular-nums}
/* Keep four name tracks and five rank tracks inside the padded 280px panel. */
.sgs-card-composition{--sgs-card-deck-min:calc(54px + var(--sgs-font-offset,0px) * 3);--sgs-card-deck-cap:54px}
.sgs-card-composition,.sgs-card-group{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(var(--sgs-card-deck-min),var(--sgs-card-deck-cap)),1fr));grid-auto-flow:row dense;gap:4px}
.sgs-card-composition.is-grouped{display:flex;flex-direction:column;gap:12px}
.sgs-card-composition.is-suit{grid-template-columns:repeat(4,minmax(0,1fr))}
.sgs-card-composition.is-number{--sgs-card-deck-min:calc(44px + var(--sgs-font-offset,0px) * 2);--sgs-card-deck-cap:43px}
.sgs-card-cat-cell.is-wide{grid-column:span 2}
.sgs-cards button.sgs-card-cat-cell{display:flex;align-items:center;justify-content:space-between;gap:2px;min-width:0;min-height:24px;padding:2px 5px;line-height:1.2;text-align:left;white-space:nowrap;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.sgs-cards button.sgs-card-cat-cell.is-subgroup{border-style:dashed}
.sgs-cards button.sgs-card-cat-cell.is-pinned{border-color:var(--sgs-accent,#dbba70);background:var(--sgs-raised,#383327);background:color-mix(in srgb,var(--sgs-accent,#dbba70) 18%,var(--sgs-raised,#383327));box-shadow:inset 3px 0 var(--sgs-accent,#dbba70);font-weight:700}
.sgs-cards button.sgs-card-cat-cell.is-expanded{outline:1px solid var(--sgs-accent,#dbba70);outline-offset:0}
.sgs-cards button.sgs-card-cat-cell:focus-visible{outline:2px solid var(--sgs-accent,#dbba70);outline-offset:-2px}
.sgs-card-cat-name{flex:none;font-size:calc(11px + var(--sgs-font-offset,0px))}
.sgs-card-composition.is-suit .sgs-card-cat-name{font-size:calc(10.5px + var(--sgs-font-offset,0px) / 2)}
.sgs-card-composition.is-number .sgs-card-cat-name,.sgs-card-cat-count{font-family:Arial,sans-serif;font-variant-numeric:tabular-nums}
.sgs-card-cat-count{flex:none;color:var(--sgs-muted,#b7aa8c);font-size:calc(11px + var(--sgs-font-offset,0px) / 2)}
.sgs-card-cat-cell.is-horse > span{font-family:Consolas,monospace;font-variant-numeric:tabular-nums}
.sgs-card-cat-cell.is-pinned .sgs-card-cat-count{color:var(--sgs-accent,#dbba70)}
.sgs-card-cat-cell.is-empty{opacity:.45}
.sgs-card-cat-cell.is-empty.is-pinned,.sgs-card-cat-cell.is-empty.is-expanded{opacity:1}
.sgs-card-cat-cell.is-empty.is-pinned > span,.sgs-card-cat-cell.is-empty.is-expanded > span{opacity:.7}
.sgs-card-cat-cell.is-empty:focus-visible{opacity:1}
.sgs-card-cat-cell.is-empty:focus-visible > span{opacity:.7}
.sgs-card-cat-suit{font-family:Arial,sans-serif;font-size:.9em;color:var(--sgs-text,#eee3cc)}
.sgs-card-cat-suit.is-red{color:var(--sgs-danger,#ef968a)}
.sgs-card-composition.has-four-colors [data-card-category="suit:2"] .sgs-card-cat-suit{color:color-mix(in srgb,#589cf0 65%,var(--sgs-text,#eee3cc))}
.sgs-card-composition.has-four-colors [data-card-category="suit:4"] .sgs-card-cat-suit{color:color-mix(in srgb,#54ac7e 65%,var(--sgs-text,#eee3cc))}
.sgs-card-category-detail{grid-column:1/-1;min-width:0;border-top:1px solid var(--sgs-accent,#dbba70);padding-top:3px}
.sgs-card-category-detail-title{margin:0;color:var(--sgs-muted,#b7aa8c);font-size:calc(11px + var(--sgs-font-offset,0px));overflow-wrap:anywhere}
${DECK_READER_STYLES}
.sgs-card-category-cards{display:flex;flex-wrap:wrap;gap:5px;padding:4px 0}.sgs-card-catalog-item{display:flex;flex-direction:column;align-items:center}.sgs-card-catalog-item.is-seen .sgs-card-mini{opacity:.45}
.sgs-card-possibilities>summary{cursor:pointer;font-size:11px;color:var(--sgs-muted,#b7aa8c);margin:5px 0}.sgs-card-reason{margin:5px 0;font-size:11px;color:var(--sgs-muted,#b7aa8c)}
${CARD_OVERLAY_STYLES}
.sgs-card-hud{position:absolute;top:132px;left:12px;pointer-events:none;display:grid;grid-template-columns:60px var(--sgs-card-pile-width,186px);grid-template-rows:var(--sgs-card-round-height,58px) 32px;gap:6px;padding:0;font-variant-numeric:tabular-nums}
.sgs-card-hud>[data-viewport-hidden]{visibility:hidden}
.sgs-card-hud:not(.has-recent){grid-template-columns:var(--sgs-card-pile-width,186px)}.sgs-card-hud:not(.has-piles){grid-template-columns:60px}
.sgs-card-hud .sgs-card-hud-recent{grid-column:1;grid-row:1/3;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;width:60px;height:calc(var(--sgs-card-round-height,58px) + 38px);pointer-events:auto;padding:4px;background:color-mix(in srgb,var(--sgs-bg,#201e1a) 80%,transparent);border:1px solid var(--sgs-accent,#dbba70);border-radius:6px}
.sgs-card-hud-recent .sgs-card-mini{width:48px;height:min(66px,calc(var(--sgs-card-round-height,58px) + 14px))}.sgs-card-hud-recent-label{font-size:10px;line-height:1;color:var(--sgs-accent,#dbba70)}.sgs-card-hud-placeholder{white-space:pre-line;text-align:center;font:18px/1.2 "Microsoft YaHei",sans-serif;color:var(--sgs-muted,#b7aa8c)}
.sgs-card-hud:not(.has-recent) .sgs-card-hud-actions{grid-column:1}
.sgs-card-hud-actions{grid-column:2;grid-row:2;display:flex;gap:6px}.sgs-card-hud-actions>button{pointer-events:auto;flex:1;min-width:0;padding:2px 5px;font-size:16px;line-height:1.4;white-space:nowrap;background:color-mix(in srgb,var(--sgs-bg,#201e1a) 80%,transparent);border-color:var(--sgs-accent,#dbba70);border-radius:5px}.sgs-card-hud-actions>button[aria-expanded=true]{background:var(--sgs-raised,#383327);box-shadow:inset 0 0 0 1px var(--sgs-accent,#dbba70)}
.sgs-card-hud-list{pointer-events:auto;grid-column:2;grid-row:3;padding:5px;background:var(--sgs-bg,#201e1a);border:1px solid var(--sgs-border,#665b42);border-radius:6px;width:var(--sgs-card-list-width,201px);min-width:0;overflow:hidden}
.sgs-card-hud:not(.has-recent) .sgs-card-hud-list{grid-column:1}
.sgs-card-hud-scroll{max-height:calc(var(--sgs-card-list-card-height,42px) * 2.5 + 6px);overflow-y:auto;overflow-x:hidden;scrollbar-width:none;touch-action:pan-y;overscroll-behavior:contain;outline-offset:-2px}
.sgs-card-hud-scroll::-webkit-scrollbar{display:none}
.sgs-card-hud-scroll:focus-visible{outline:2px solid var(--sgs-accent,#dbba70)}
.sgs-card-hud-list .sgs-card-grid{display:grid;grid-template-columns:repeat(var(--sgs-card-list-columns,6),minmax(0,1fr));gap:3px;align-items:start}
.sgs-card-hud-list .sgs-card-mini{width:100%;height:var(--sgs-card-list-card-height,42px);min-width:0;border-radius:3px}
.sgs-card-hud-more{width:100%;margin-top:4px}
.sgs-card-hud-list .sgs-card-suit,.sgs-card-hud-list .sgs-card-name{font-size:12px}
.sgs-card-hud-list .sgs-card-controls{margin-bottom:5px}
.sgs-card-hud-list .sgs-segments>button{flex:1;min-width:0;padding:3px 1px;font-size:10px}
.sgs-cards .sgs-card-hud-list .sgs-segments>button{padding-inline:1px;white-space:nowrap}
@media (any-hover:hover){.sgs-card-hud-list.has-key-room .sgs-segments>button::after{content:attr(aria-keyshortcuts);font-size:10px;margin-left:3px;color:var(--sgs-muted)}}
.sgs-card-hud-caption,.sgs-card-hud-pile-caption{font-size:10px;color:var(--sgs-muted,#b7aa8c);margin:0 0 4px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.sgs-card-hud-pile-caption{margin-top:4px}
${SEAT_REVEAL_STYLES}
.sgs-card-seat-reveal .sgs-card-mini.is-possible .sgs-card-suit,.sgs-card-seat-reveal .sgs-card-mini.is-possible .sgs-card-name{font-size:calc(14px * var(--sgs-reveal-scale))}
.sgs-card-possible-count,.sgs-card-overflow{font-size:10px;color:var(--sgs-muted,#b7aa8c);padding:2px}
.sgs-card-label-layer{position:absolute;inset:0;pointer-events:none}
.sgs-card-source-label[data-source-arrow]::before{content:'←'}
.sgs-card-source-label{position:absolute;box-sizing:border-box;pointer-events:none;background:#19292bd1;color:#c2ded9;border-radius:3px;padding:0 2px;font:11px/1.3 var(--sgs-font,"Microsoft YaHei",sans-serif);max-width:108px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.sgs-card-source-title{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.sgs-card-source-title label{cursor:pointer}
.sgs-cards .sgs-card-mini.has-origin{grid-template-rows:1fr 13px 1fr}
.sgs-card-mini.has-origin>.sgs-card-name{grid-row:3}
.sgs-card-mini.has-origin>.sgs-card-suit{border-bottom:none}
.sgs-card-origin-strip{grid-row:2;display:grid;place-items:center;background:#203637;color:#b8f5ed;font:clamp(10px,calc(11px + var(--sgs-font-offset,0px)),11.5px)/13px "Microsoft YaHei",sans-serif;white-space:nowrap}
.sgs-card-mini.has-origin>.sgs-help-tip{position:absolute;inset:0}
.sgs-cards .sgs-card-mini.has-origin button:focus-visible{outline-offset:-2px}
.sgs-card-catalog-item.is-seen .sgs-card-mini.has-origin{opacity:.68}
.sgs-card-catalog-item.is-seen .sgs-card-mini.has-origin:is(:hover,:focus-within){opacity:1}
.sgs-card-skill-hint{padding:7px 0;border-bottom:1px solid color-mix(in srgb,var(--sgs-border) 30%,transparent);overflow-wrap:anywhere}.sgs-card-skill-hint:last-child{border-bottom:0}.sgs-card-skill-hint strong{display:block;color:var(--sgs-accent);font-size:12px;margin-bottom:3px}.sgs-card-skill-hint p{margin:0;color:var(--sgs-text);font-size:12px;line-height:1.65}

.sgs-card-setting-grid{grid-template-columns:1fr;gap:0;margin:4px 0 0}.sgs-card-setting{justify-content:space-between;gap:12px;min-height:37px;padding:7px 2px;border-bottom:1px solid color-mix(in srgb,var(--sgs-border,#665b42) 35%,transparent);font-size:12px;cursor:pointer}.sgs-card-setting:last-child{border:0}.sgs-card-setting span{min-width:0;color:var(--sgs-text,#eee3cc)}.sgs-card-settings{padding:0 clamp(4px,calc(50% - 100px),10px);margin-top:10px;border-radius:9px;background:linear-gradient(140deg,color-mix(in srgb,var(--sgs-accent,#dbba70) 5%,transparent),#00000018);border:1px solid color-mix(in srgb,var(--sgs-border,#665b42) 40%,transparent)}.sgs-cards .sgs-fold>summary{padding:10px 0}.sgs-cards .sgs-segments{flex-wrap:nowrap;gap:2px}.sgs-cards .sgs-segments>button{border:0;background:transparent;font-size:11px;border-radius:5px;padding:4px 6px;color:var(--sgs-muted,#b7aa8c)}.sgs-cards .sgs-segments>button.is-active,.sgs-cards .sgs-segments>button[aria-pressed=true]{background:linear-gradient(color-mix(in srgb,var(--sgs-accent,#dbba70) 18%,transparent),color-mix(in srgb,var(--sgs-accent,#dbba70) 7%,transparent));box-shadow:inset 0 1px color-mix(in srgb,var(--sgs-accent,#dbba70) 14%,transparent);color:var(--sgs-accent,#dbba70)}.sgs-cards select.sgs-select{padding:5px 27px 5px 9px;background-color:var(--sgs-bg,#201e1a);border-color:color-mix(in srgb,var(--sgs-border,#665b42) 60%,transparent);font-size:11px}.sgs-card-section{border-bottom-color:color-mix(in srgb,var(--sgs-border,#665b42) 45%,transparent)}.sgs-card-hud .sgs-card-hud-recent{background:linear-gradient(140deg,color-mix(in srgb,var(--sgs-raised,#383327) 93%,transparent),color-mix(in srgb,var(--sgs-bg,#201e1a) 93%,transparent));border-color:color-mix(in srgb,var(--sgs-border,#665b42) 75%,transparent);border-radius:8px;box-shadow:inset 0 1px color-mix(in srgb,var(--sgs-text,#eee3cc) 8%,transparent),0 3px 9px #0003}.sgs-card-hud-actions{gap:3px;padding:2px;border:1px solid color-mix(in srgb,var(--sgs-border,#665b42) 60%,transparent);border-radius:7px;background:linear-gradient(color-mix(in srgb,var(--sgs-surface,#2c2922) 93%,transparent),color-mix(in srgb,var(--sgs-bg,#201e1a) 93%,transparent));box-shadow:inset 0 1px color-mix(in srgb,var(--sgs-text,#eee3cc) 8%,transparent),0 3px 9px #0003}.sgs-card-hud-actions>button{border:0;background:transparent;padding:0 3px;font-size:14px;color:var(--sgs-muted,#b7aa8c)}.sgs-card-hud-actions>button[aria-expanded=true]{color:var(--sgs-accent,#dbba70);background:color-mix(in srgb,var(--sgs-accent,#dbba70) 10%,transparent);box-shadow:inset 0 -1px color-mix(in srgb,var(--sgs-accent,#dbba70) 50%,transparent)}.sgs-card-hud-list{border-color:color-mix(in srgb,var(--sgs-border,#665b42) 75%,transparent);border-radius:8px;box-shadow:0 8px 24px #0004}
.sgs-card-setting-grid{grid-template-columns:minmax(0,1fr)}.sgs-card-reveal-setting{cursor:default;gap:4px 6px;flex-wrap:wrap;white-space:nowrap}.sgs-card-reveal-setting .sgs-segments{flex:none;margin-left:auto}.sgs-card-reveal-setting .sgs-segments>button{flex:0 1 auto;padding:4px 5px;min-height:24px;font-variant-numeric:tabular-nums}.sgs-card-reveal-size .sgs-segments{gap:1px;padding:2px}.sgs-card-reveal-size .sgs-segments>button{min-width:24px;min-height:24px;padding:4px 3px}
.sgs-cards .sgs-card-guide-open{display:flex;align-items:center;justify-content:center;gap:7px;width:100%;min-height:32px;margin:6px 0;white-space:nowrap;font-size:calc(12px + var(--sgs-font-offset,0px));color:var(--sgs-accent);background:var(--sgs-raised);background:color-mix(in srgb,var(--sgs-accent) 8%,var(--sgs-surface))}
@media(prefers-reduced-motion:no-preference){.sgs-cards button{transition:background 140ms,border-color 140ms}}
`;

const SHORT_NAMES = {
  '普通杀': '普杀', '火焰杀': '火杀', '雷电杀': '雷杀', '冰霜杀': '冰杀', '五谷丰登': '五谷', '桃园结义': '桃园',
  '无中生有': '无中', '过河拆桥': '过拆', '顺手牵羊': '顺手', '借刀杀人': '借刀',
  '南蛮入侵': '南蛮', '万箭齐发': '万箭', '无懈可击': '无懈', '铁索连环': '铁索',
  '乐不思蜀': '乐', '兵粮寸断': '兵粮', '诸葛连弩': '连弩', '雌雄双股剑': '双股',
  '青釭剑': '青釭', '青龙偃月刀': '青龙', '丈八蛇矛': '丈八', '朱雀羽扇': '朱雀', '方天画戟': '方天',
  '贯石斧': '贯石', '麒麟弓': '麒麟', '古锭刀': '古锭', '寒冰剑': '寒冰',
  '八卦阵': '八卦', '仁王盾': '仁王', '白银狮子': '白银', '爪黄飞电': '爪黄',
  '木牛流马': '木牛', '三尖两刃刀': '三尖', '护心镜': '护心', '太平要术': '太平',
  '远交近攻': '远交', '知己知彼': '知己', '以逸待劳': '以逸', '调虎离山': '调虎',
  '联军盛宴': '盛宴', '挟天子以令诸侯': '挟天', '水淹七军': '水淹', '树上开花': '开花',
};
const miniatureName = name => SHORT_NAMES[name] ?? (/^卡牌 \d+$/.test(name) ? '未知' : Array.from(name).slice(0, 2).join(''));
const DECK_SUIT_NAMES = { 1: '红桃', 2: '方块', 3: '黑桃', 4: '梅花' };
const DECK_RANKS = [null, 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
function deckCategoryLabel(group, rowKey) {
  if (group === 'suit') return DECK_SUIT_NAMES[rowKey] ? CARD_SUITS[rowKey] + DECK_SUIT_NAMES[rowKey][0] : '未知';
  if (group === 'number') return DECK_RANKS[rowKey] ?? '未知';
  return miniatureName(rowKey);
}
const isHorseCategory = key => key === '+1' || key === '-1';
function deckCategoryTitle(group, rowKey) {
  if (group === 'suit') return DECK_SUIT_NAMES[rowKey] ? CARD_SUITS[rowKey] + ' ' + DECK_SUIT_NAMES[rowKey] : '未知花色';
  if (group === 'number') return DECK_RANKS[rowKey] ?? '未知点数';
  return group === 'name' && isHorseCategory(rowKey) ? rowKey + '马' : rowKey;
}
const QUERY_PRIORITY = ['桃', '闪', '无懈可击', '酒', '乐不思蜀', '兵粮寸断', '无中生有', '顺手牵羊', '过河拆桥',
  '杀', '普通杀', '火杀', '雷杀', '冰杀', '红杀', '黑杀', '决斗', '南蛮入侵', '万箭齐发', '铁索连环', '诸葛连弩'];
const SETTINGS = [['large','大字高对比',false], ['trail','花色轨迹',false],
  ['notes','手动顶底备忘',false], ['peek','按住 F8 速览使用与入弃',false], ['recent', '最近用牌', true], ['deck', '牌堆顶底', true], ['discard', '本回合弃牌', true],
  ['reveals', '他人明牌', true], ['labels', '来源标签', true], ['fourColors', '四色花色', false],
  ['handSort', '扩展理牌', true], ['countdown', '出牌读秒', true], ['skillCounts', '显示技能次数', true], ['skillHints', '技能提示', true]];
const DECK_REFRESH_MS = 250;
const DECK_DOUBLE_CLICK_MS = 220;
const DECK_LONG_PRESS_MS = 450;
const DECK_LONG_PRESS_SLOP_PX = 8;
const DECK_CONTEXT_MENU_SUPPRESSION_MS = 800;
const SLASH_REFRESH_MS = 500;
const HUD_PAGE_SIZE = 60;
const DISCARD_ORDERS = [['time', '时间'], ['suit', '花色'], ['type', '类型'], ['number', '点数']];
const HUD_SHORTCUTS = [{ list: 'top' }, { list: 'bottom' }, ...DISCARD_ORDERS.map(([mode]) => ({ list: 'discard', mode }))];
const HUD_OCCLUDING_WINDOWS = ['PopUpWindow', 'ActivityWindow', 'TaskWindow', 'WelfareWindow'];
const QUERY_PREVIEW_LIMIT = 30;
const HINT_SKILL_IDS = [...new Set(Object.values(SKILL_HINT_GROUPS).flatMap(group => group.ids))];
let sourceSwitchId = 0;

export function activate(ctx) {
  const { document, window, scope, settings } = ctx;
  const panelRefreshers = new Set();
  const deckPanels = new Set();
  const hintRefreshers = new Set();
  let disposed = false, native = null, activeHudList = null, hoverHudList = null;
  let lastRecentKey, lastHudListKey, normalPage, shownPage;
  // Each held key temporarily covers the previous page, never its pin or saved order.
  const heldPages = [];
  function resetHudPages() {
    heldPages.length = 0;
    normalPage = shownPage = null;
    activeHudList = hoverHudList = null;
  }
  let discardMode = settings.get('discardMode', 'time'), recentMode = settings.get('recentMode', 'player'), deckGroup = settings.get('deckGroup', 'name');
  const pinnedDeckRows = new Set();
  const comparePinned = (group, a, b) => Number(pinnedDeckRows.has(group + ':' + b)) - Number(pinnedDeckRows.has(group + ':' + a));
  const deckMetadata = new Map(), unknownDeckMetadata = new Map(), deckCompositions = new Map();
  let expandedDeckRow = null, deckUiGame = ctx.getState()?.deckStartSeq;
  let deckTimer = null, deckStatsState = null, deckStatsKey = '';
  const element = (tag, className, text) => {
    const result = document.createElement(tag);
    if (className) result.className = className;
    if (text !== undefined) result.textContent = text;
    return result;
  };
  const getMeta = id => metadata(ctx.game, id);
  const setting = (key, fallback = true) => settings.get(key, fallback);
  const readSource = createSourceReader(ctx, SHORT_NAMES);
  const idleState = initialState();
  const initialScene = ctx.game.getScene?.();
  let nativePokerTable = isNativePokerTable(initialScene);
  let deckCurrent = true, viewReady = false;
  const currentState = () => !deckCurrent || nativePokerTable || isPokerReplayActive(document) ? idleState : ctx.getState() || idleState;
  function readBattleView(state) {
    if (!state.active) return {};
    const scene = read(() => ctx.game.getScene?.());
    let hands;
    return { scene, shopVisible: singleRiderShopVisible(window, ctx.game, scene, state.mode?.id),
      readHands: current => current === state ? hands ??= indexHandCards(state) : indexHandCards(current) };
  }
  const mountStyle = scopedStyles(document, scope, STYLES);
  function resolveDeckMeta(id) {
    const info = getMeta(id), previous = unknownDeckMetadata.get(id);
    if (previous && (previous.name !== info.name || previous.suit !== info.suit ||
      previous.number !== info.number || previous.cardClass !== info.cardClass ||
      previous.type !== info.type || previous.subType !== info.subType)) deckCompositions.clear();
    if (info.suit && info.number && !/^(?:(?:牌 #|卡牌 )\d+|未知牌)$/.test(info.name)) {
      deckMetadata.set(id, info);
      unknownDeckMetadata.delete(id);
    } else unknownDeckMetadata.set(id, info);
    return info;
  }
  const getDeckMeta = id => deckMetadata.get(id) ?? unknownDeckMetadata.get(id) ?? resolveDeckMeta(id);
  // Retry less complete metadata when the native card table is still loading.
  const getDisplayMeta = id => deckMetadata.get(id) ?? resolveDeckMeta(id);
  function getDeckComposition(state, group) {
    if (deckStatsState !== state) {
      deckStatsState = state;
      const key = JSON.stringify([state.historyComplete, state.seenHistoryComplete, state.deckIds.map(id => [id, seenInCycle(state, id)])]);
      for (const id of unknownDeckMetadata.keys()) resolveDeckMeta(id);
      if (key !== deckStatsKey) deckCompositions.clear();
      deckStatsKey = key;
    }
    if (!deckCompositions.has(group)) deckCompositions.set(group, deckComposition(state, group, getDeckMeta));
    return deckCompositions.get(group);
  }
  // Expose a snapshot of observed cards only. Clone the ID arrays so an
  // independent display cannot change a cached composition in the panel.
  const infoChanged = ctx.ui.registerInfoSource?.({ setDeckCurrent(value) {
    if (disposed || deckCurrent === value) return;
    deckCurrent = value;
    if (!viewReady) return;
    for (const panel of deckPanels) panel.resetReader?.();
    if (!value) {
      for (const panel of deckPanels) panel.retire();
      lastRecentKey = lastHudListKey = null;
      hudCards.replaceChildren();
      recentButton.replaceChildren();
      hudCaption.textContent = '';
      for (const button of Object.values(hudButtons)) {
        button.textContent = '';
        button.removeAttribute('title');
        button.removeAttribute('aria-label');
      }
    }
    expandedDeckRow = null;
    pinnedDeckRows.clear();
    resetDeckPanelGestures();
    resetHudPages();
    refresh();
    refreshDeck();
  }, read(group = 'name') {
    const state = currentState();
    if (!setting('deck')) return { status: 'disabled' };
    if (!state.active || !state.deckIds.length) return { status: 'unknown' };
    if (!['name', 'suit', 'number'].includes(group)) throw Error('牌堆分组无效');
    const composition = getDeckComposition(state, group);
    const ids = [...new Set(state.deckIds)].sort((a, b) => a - b);
    return { status: 'ok', seq: state.deckStartSeq, session: state.sessionId, seat: state.selfSeatId,
      complete: composition.complete, connected: state.connected, ids, seen: ids.filter(id => seenInCycle(state, id)),
      identity: ids.map(id => {
        const info = getDeckMeta(id);
        return [id, info.name, info.suit, info.number];
      }),
      rows: composition.rows.map(row => ({ label: deckCategoryTitle(group, row.key), ids: row.ids.slice(), subgroup: !!row.subgroup })) };
  } });
  function cardDetails(id, state, possible, readMeta, inCatalog = false) {
    if (!id) return null;
    const { name, suit, number } = readMeta(id);
    // Match the A in the two panel filters. Existing in-game seat and HUD
    // labels keep the game's numeric 1, including old replay descriptions.
    const pip = inCatalog || number > 10 ? DECK_RANKS[number] || number || '' : number || '';
    const rank = `${CARD_SUITS[suit] || ''}${pip}`;
    const record = state.cards[id];
    const locations = record?.locations?.map(key => {
      if (key === '?') return '未知位置';
      const [zone, owner] = key.split(':').map(Number);
      return `${ZONE_NAMES[zone] || '牌区'}${owner < 255 ? ` · ${seatLabel(state, owner)}` : ''}`;
    }) || [];
    const notes = cardNotes(record), source = readSource(state, id, possible);
    const description = [`${name} ${rank} · #${id}`, possible && '可能有（非确定）', locations.join(' / '),
      notes, source?.detail].filter(Boolean).join(' · ');
    return { id, name, suit, rank, description, source };
  }
  function drawCard(card, possible = false, compact = false, miniature = false, fourColors = setting('fourColors', false)) {
    if (!card) return element('span', 'sgs-card-chip is-possible', '？');
    const { id, name, suit, rank, description, source } = card;
    const chip = miniature ? createCardMiniature(document, { id, suit, rank, name: miniatureName(name), description, possible, compact, fourColors })
      : element('span', `sgs-card-chip${possible ? ' is-possible' : ''}${compact ? ' is-compact' : ''}${suit === 1 || suit === 2 ? ' is-red' : ''}`);
    if (!miniature) {
      chip.dataset.cardId = String(id);
      const rankLabel = element('span', 'sgs-card-suit', rank);
      if (suit === 1 || suit === 2) rankLabel.style.color = '#ef968a';
      colorCardRank(rankLabel, suit, fourColors);
      chip.append(rankLabel, element('span', 'sgs-card-name', name));
      chip.title = description; chip.setAttribute('aria-label', description);
    }
    if (possible) chip.append(element('small', 'sgs-card-certainty', '可能'));
    if (source && !compact) {
      if (!miniature) chip.append(element('small', 'sgs-card-tag', '←' + source.text));
      else if (ctx.ui.helpTip) {
        // Keep the same 40×58 face and target. The name and rank retain
        // their original font size, even when the source has a long name.
        const tip = ctx.ui.helpTip(source.detail, name + ' ' + rank + '的来源');
        const button = tip.querySelector('button');
        const brief = source.brief.length <= 2 ? source.brief : source.compact;
        button.replaceChildren();
        button.title = '';
        Object.assign(button.style, { width:'100%', height:'100%', borderRadius:'3px', cursor:'pointer' });
        chip.classList.add('has-origin');
        chip.append(element('span', 'sgs-card-origin-strip', '←' + (brief && brief.length <= 2 ? brief : '来源')), tip);
      }
    }
    return chip;
  }
  function makeCard(id, possible = false, compact = false, miniature = false, getCardMeta = getMeta) {
    return drawCard(cardDetails(id, currentState(), possible, getCardMeta), possible, compact, miniature);
  }
  function selectedRecent(state) {
    return recentMode === 'current' ? state.recentCurrent : state.recentBySeat[state.selfSeatId];
  }
  function listIds(state, name) {
    if (name === 'discard') return state.discardTurn;
    return state.zones[zoneKey(1)]?.[name] || [];
  }

  const overlayHost = element('div');
  overlayHost.dataset.sgsCardsOverlay = 'true';
  overlayHost.dataset.sgsToolbox = 'cards';
  const shadow = overlayHost.attachShadow({ mode: 'open' });
  ctx.ui.mountStyles(shadow);
  mountStyle(shadow);
  const overlay = element('div', 'sgs-cards sgs-cards-overlay');
  shadow.append(overlay);
  (document.body || document.documentElement).append(overlayHost);
  const hud = element('div', 'sgs-card-hud');
  hud.setAttribute('aria-label', '卡牌快捷查看');
  const reportHudOverflow = reportPanelOverflow(ctx);
  function positionHud(state = currentState(), view) {
    if (disposed) return;
    if (!state.active || !['recent', 'deck', 'discard'].some(key => setting(key))) {
      if (!hud.hidden) hud.hidden = true;
      reportHudOverflow(false);
      return;
    }
    view ??= readBattleView(state);
    const bounds = !view.shopVisible && !battleSettingsVisible(window, ctx.game, view.scene) && roundInfoBounds(window, view.scene);
    if (hud.hidden !== !bounds) hud.hidden = !bounds;
    if (!bounds) { reportHudOverflow(false); return; }
    const recentWidth = setting('recent') ? 66 : 0;
    const pileWidth = Math.max(60, bounds.width);
    // Enlarge only the expanded list; keep the round-aligned action bar stable.
    const listWidth = Math.max(60, bounds.width + 15);
    hudList.classList.toggle('has-key-room', listWidth >= 180);
    const columns = Math.max(1, Math.round((listWidth - 12 + 3) / 33));
    const cardWidth = (listWidth - 12 - (columns - 1) * 3) / columns;
    for (const [key, value] of Object.entries({
      'pile-width': pileWidth + 'px', 'list-width': listWidth + 'px', 'list-columns': String(columns),
      'list-card-height': cardWidth * 1.4 + 'px', 'round-height': bounds.height + 'px',
    })) {
      const property = '--sgs-card-' + key;
      if (hud.style.getPropertyValue(property) !== value) hud.style.setProperty(property, value);
    }
    const x = bounds.x - recentWidth, y = bounds.y;
    if (hud.style.left !== x + 'px') hud.style.left = x + 'px';
    if (hud.style.top !== y + 'px') hud.style.top = y + 'px';
    const viewport = panelViewport(window);
    const recentOverflow = !recentButton.hidden && !panelFits(recentButton.getBoundingClientRect(), viewport);
    const actionsOverflow = !hudActions.hidden && (!panelFits(hudActions.getBoundingClientRect(), viewport)
      || Object.values(hudButtons).some(button => !button.hidden && button.scrollWidth > button.clientWidth + 1));
    const listOverflow = !hudList.hidden && (actionsOverflow || !panelFits(hudList.getBoundingClientRect(), viewport));
    recentButton.toggleAttribute('data-viewport-hidden', recentOverflow);
    hudActions.toggleAttribute('data-viewport-hidden', actionsOverflow);
    hudList.toggleAttribute('data-viewport-hidden', listOverflow);
    reportHudOverflow(recentOverflow || actionsOverflow || listOverflow);
    // The outfit menu lives in the scene, so WindowLayer clipping misses it.
    const wardrobe = read(() => view.scene.topMenu.wallPaperUI);
    const stage = (window.Laya ?? window.laya)?.stage;
    const box = stage && isNativeNodeVisibleOnStage(wardrobe, stage) && nativeBox(window, wardrobe);
    const clip = nativeWindowClip(window, ctx.game, HUD_OCCLUDING_WINDOWS, x, y, box);
    if (hud.style.clipPath !== clip) hud.style.clipPath = clip;
  }
  const resizeHud = () => positionHud();
  scope.listen(window, 'resize', resizeHud);
  if (window.visualViewport?.addEventListener) {
    scope.listen(window.visualViewport, 'resize', resizeHud);
    scope.listen(window.visualViewport, 'scroll', resizeHud);
  }
  // Recompute after the game's click handler toggles or resizes a toolbar popup.
  scope.listen(document, 'click', () => {
    if (read(() => ctx.game.getScene().topMenu.wallPaperUI)) queueMicrotask(resizeHud);
  }, true);
  scope.interval(positionHud, 180);
  const helpers = cardHelpers(ctx, overlay, element, getMeta);
  const recentButton = element('button', 'sgs-card-hud-recent'); recentButton.type = 'button';
  recentButton.title = '点击切换本人／当前回合角色的最近用牌';
  const hudActions = element('div', 'sgs-card-hud-actions');
  const hudButtons = {};
  hud.append(recentButton, hudActions);
  for (const [key, title, shortcut] of [['top', '牌堆顶', '1'], ['bottom', '牌堆底', '2'], ['discard', '弃牌', '3']]) {
    const button = element('button', '', title); button.type = 'button';
    button.setAttribute('aria-keyshortcuts', shortcut);
    scope.listen(button, 'click', () => {
      heldPages.length = 0; hoverHudList = null; activeHudList = activeHudList === key ? null : key;
      if (activeHudList && key !== 'discard') infoChanged?.('opened');
      updateHud();
    });
    scope.listen(button, 'pointerenter', event => { if (event.pointerType === 'touch') return; hoverHudList = key; updateHud(); });
    hudButtons[key] = button; hudActions.append(button);
  }
  scope.listen(hud, 'pointerleave', () => { if (hoverHudList) { hoverHudList = null; updateHud(); } });
  const hudList = element('div', 'sgs-card-hud-list'); hud.append(hudList); overlay.append(hud);
  const hudCaption = element('p', 'sgs-card-hud-caption');
  const hudSort = element('div', 'sgs-card-controls sgs-segments');
  hudSort.setAttribute('aria-label', '弃牌排序');
  const hudSortButtons = DISCARD_ORDERS.map(([mode, title], index) => {
    const button = element('button', '', title); button.type = 'button';
    button.setAttribute('aria-label', title);
    button.setAttribute('aria-keyshortcuts', String(index + 3));
    button.title = `点击按${title}排序，按住 ${index + 3} 临时查看`;
    scope.listen(button, 'click', () => {
      discardMode = mode;
      if (heldPages.length) shownPage.mode = mode;
      settings.set('discardMode', mode);
      updateHud();
    });
    hudSort.append(button);
    return [mode, button];
  });
  const hudScroll = element('div', 'sgs-card-hud-scroll');
  hudScroll.tabIndex = 0; hudScroll.setAttribute('role', 'region');
  hudScroll.setAttribute('aria-label', '卡牌列表，可上下滚动');
  const hudCards = element('div');
  const hudMore = element('button', 'sgs-card-hud-more');
  hudMore.type = 'button';
  hudScroll.append(hudCards);
  hudList.append(hudCaption, hudSort, hudScroll, hudMore);
  scope.listen(hudMore, 'click', () => {
    shownPage.limit += HUD_PAGE_SIZE;
    updateHud();
    if (hudMore.hidden) hudScroll.focus({ preventScroll: true });
  });
  scope.listen(recentButton, 'click', () => { recentMode = recentMode === 'player' ? 'current' : 'player'; settings.set('recentMode', recentMode); refresh(); });

  function applyTheme() {
    const tokens = ctx.themes?.current?.tokens || {};
    for (const [key, value] of Object.entries(tokens)) {
      const property = `--sgs-${key}`;
      if (overlayHost.style.getPropertyValue(property) !== value) overlayHost.style.setProperty(property, value);
    }
  }
  function updateHud(state = currentState(), view) {
    if (disposed) return;
    if (!state.active) { positionHud(state, view); return; }
    const recent = setting('recent'), deck = setting('deck'), discard = setting('discard'), fourColors = setting('fourColors', false);
    const displayed = deck ? yichengDisplayCards(state) : [];
    hud.classList.toggle('has-recent', recent);
    hud.classList.toggle('has-piles', deck || discard);
    if (recentButton.hidden !== !recent) recentButton.hidden = !recent;
    if (recent) {
      const card = cardDetails(selectedRecent(state), state, false, getMeta);
      const key = JSON.stringify([recentMode, fourColors, card]);
      if (key !== lastRecentKey) {
        lastRecentKey = key;
        if (card) recentButton.replaceChildren(element('span', 'sgs-card-hud-recent-label', recentMode === 'player' ? '玩家用牌' : '回合用牌'), drawCard(card, false, true, true));
        else recentButton.replaceChildren(element('span', 'sgs-card-hud-placeholder', recentMode === 'player' ? '玩家\n用牌' : '回合\n用牌'));
      }
    }
    if (hudActions.hidden !== (!deck && !discard)) hudActions.hidden = !deck && !discard;
    for (const [key, label] of [['top', '顶'], ['bottom', '底'], ['discard', '弃']]) {
      const button = hudButtons[key], hidden = key === 'discard' ? !discard : !deck;
      if (button.hidden !== hidden) button.hidden = hidden;
      if (hidden) continue;
      const includesDisplay = key === 'top' && displayed.length > 0;
      const count = listIds(state, key).filter(id => id > 0).length;
      const text = includesDisplay ? `展 ${displayed.length}` : `${label} ${count}`;
      const description = key === 'discard' ? '本回合公开弃牌' : `已知牌堆${label}`;
      const pinned = activeHudList === key;
      const shortcut = button.getAttribute('aria-keyshortcuts');
      const tooltip = `${includesDisplay ? `易城展示 ${displayed.length} 张；` : ''}${description} ${count} 张；${pinned ? '已固定，点击收起' : '悬停查看，点击固定查看'}；按住 ${shortcut} 临时查看` +
        (key === 'discard' ? '，4 花色、5 类型、6 点数' : '');
      if (button.getAttribute('aria-pressed') !== String(pinned)) button.setAttribute('aria-pressed', String(pinned));
      if (button.textContent !== text) button.textContent = text;
      if (button.title !== tooltip) button.title = tooltip;
    }
    if (activeHudList === 'discard' ? !discard : activeHudList && !deck) activeHudList = null;
    if (hoverHudList === 'discard' ? !discard : hoverHudList && !deck) hoverHudList = null;
    const normalList = activeHudList || hoverHudList;
    if (normalPage?.list !== normalList) normalPage = { list: normalList, limit: HUD_PAGE_SIZE };
    for (let i = heldPages.length - 1; i >= 0; i--) {
      if (hudButtons[heldPages[i].list].hidden) heldPages.splice(i, 1);
    }
    const nextPage = heldPages[heldPages.length - 1] || normalPage;
    const pageChanged = shownPage !== nextPage;
    if (pageChanged && shownPage) {
      shownPage.scrollTop = hudScroll.scrollTop;
      shownPage.focus = hudList.contains(shadow.activeElement) ? shadow.activeElement : null;
    }
    shownPage = nextPage;
    const { list: shownList, mode: order = discardMode, limit: hudLimit } = shownPage;
    for (const [key, button] of Object.entries(hudButtons)) {
      const expanded = String(key === shownList);
      if (button.getAttribute('aria-expanded') !== expanded) button.setAttribute('aria-expanded', expanded);
    }
    if (hudList.hidden !== !shownList) hudList.hidden = !shownList;
    if (shownList) {
      const topCaption = '牌堆顶 · 最顶在左';
      const isYicheng = shownList === 'top' && displayed.length > 0;
      const caption = { top: isYicheng ? '易城展示 · 待结算' : topCaption, bottom: '牌堆底 · 最底在右', discard: `本回合弃牌 · ${order === 'time' ? '新的在右' : { suit: '花色顺序', type: '类型顺序', number: '点数顺序' }[order]}` }[shownList];
      const isDiscard = shownList === 'discard';
      if (hudSort.hidden === isDiscard) hudSort.hidden = !isDiscard;
      if (isDiscard) for (const [mode, button] of hudSortButtons) {
        const pressed = String(order === mode);
        if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
      }
      if (hudCaption.textContent !== caption) hudCaption.textContent = caption;
      let ids = listIds(state, shownList);
      const renderMeta = new Map();
      const readMeta = id => {
        if (!renderMeta.has(id)) renderMeta.set(id, getMeta(id));
        return renderMeta.get(id);
      };
      if (isDiscard) ids = sortCards(ids, order, readMeta);
      else if (shownList === 'bottom') ids = ids.slice().reverse();
      if (isYicheng) ids = [...displayed, ...ids];
      const displayCount = isYicheng ? Math.min(displayed.length, hudLimit) : 0;
      const visibleIds = ids.slice(0, hudLimit);
      const cards = visibleIds.map(id => cardDetails(id, state, false, readMeta));
      const key = JSON.stringify([fourColors, displayCount, cards]);
      if (key !== lastHudListKey) {
        lastHudListKey = key;
        const drawCards = group => {
          const grid = element('div', 'sgs-card-grid');
          for (const card of group) grid.append(drawCard(card, false, false, true));
          return grid;
        };
        const content = [];
        if (displayCount) content.push(drawCards(cards.slice(0, displayCount)));
        if (cards.length > displayCount) {
          if (displayCount) content.push(element('p', 'sgs-card-hud-pile-caption', topCaption));
          content.push(drawCards(cards.slice(displayCount)));
        }
        if (!content.length) content.push(element('div', 'sgs-card-empty', '暂无已知记录'));
        hudCards.replaceChildren(...content);
      }
      const more = ids.length - cards.length;
      if (hudMore.hidden !== !more) hudMore.hidden = !more;
      if (more && hudMore.textContent !== `更多（还剩 ${more} 张）`) hudMore.textContent = `更多（还剩 ${more} 张）`;
      if (pageChanged) {
        // Restore only after the longer list exists again, or the browser clamps the offset.
        hudScroll.scrollTop = shownPage.scrollTop || 0;
        if (document.activeElement === document.body && shownPage.focus?.isConnected) shownPage.focus.focus({ preventScroll: true });
      }
    }
    positionHud(state, view);
  }
  const publishCompact = ctx.ui.registerCompactSummary?.() || (() => {});
  let compactKey = '[]';
  function updateCompact(state) {
    const items = [];
    if (state.active && setting('deck') && pinnedDeckRows.size) {
      const groups = new Set([...pinnedDeckRows].map(key => key.slice(0, key.indexOf(':'))));
      for (const group of ['name', 'suit', 'number']) {
        if (!groups.has(group)) continue;
        const composition = getDeckComposition(state, group);
        for (const row of composition.rows) if (pinnedDeckRows.has(group + ':' + row.key)) {
          const label = group === 'suit' ? DECK_SUIT_NAMES[row.key] ?? '未知花色'
            : group === 'number' ? row.key + '点' : deckCategoryTitle(group, row.key);
          items.push({ label, value: composition.complete ? '未见 ' + row.unseen : '未见 ≤' + row.unseen,
            detail: `${label}：未见 ${row.unseen} / ${row.total}${composition.complete ? '' : '（记录不完整）'}` });
        }
      }
    }
    const key = JSON.stringify(items);
    if (key === compactKey) return;
    compactKey = key;
    publishCompact(items);
  }
  function cancelDeckRefresh() {
    if (deckTimer !== null) window.clearTimeout(deckTimer);
    deckTimer = null;
  }
  scope.add(cancelDeckRefresh);
  function refreshDeck() {
    cancelDeckRefresh();
    if (disposed) return;
    const state = currentState();
    updateCompact(state);
    for (const panel of deckPanels) panel.update(state);
  }
  function scheduleDeckRefresh() {
    if (deckTimer === null) deckTimer = window.setTimeout(refreshDeck, DECK_REFRESH_MS);
  }
  function resetDeckPanelGestures() {
    for (const panel of deckPanels) panel.resetGestures();
  }
  function refresh() {
    if (disposed) return;
    const state = currentState(), view = readBattleView(state);
    updateHud(state, view); panelRefreshers.forEach(update => update(state, view)); native?.update(false, view.readHands);
  }
  function editing(event) {
    const target = event.composedPath?.()[0] ?? event.target;
    return target?.isContentEditable || target?.closest?.('input,textarea,select,[role="textbox"],[contenteditable]:not([contenteditable="false"])');
  }
  scope.listen(window, 'keydown', event => {
    if (event.repeat || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (!/^[1-6]$/.test(event.key) || editing(event)) return;
    const shortcut = HUD_SHORTCUTS[Number(event.key) - 1], key = event.code || event.key;
    if (hud.hidden || hudActions.hasAttribute('data-viewport-hidden') || heldPages.some(page => page.key === key)) return;
    if (!currentState().active || !setting(shortcut.list === 'discard' ? 'discard' : 'deck')) return;
    if (battleSettingsVisible(window, ctx.game, read(() => ctx.game.getScene?.()))) return;
    event.preventDefault();
    const sameList = shownPage.list === shortcut.list;
    const sameOrder = !shortcut.mode || shortcut.mode === (shownPage.mode || discardMode);
    heldPages.push({ ...shortcut, key, limit: sameList ? shownPage.limit : HUD_PAGE_SIZE,
      scrollTop: sameList && sameOrder ? hudScroll.scrollTop : 0 });
    updateHud();
  });
  scope.listen(window, 'keyup', event => {
    const index = heldPages.findIndex(page => page.key === (event.code || event.key));
    if (index < 0) return;
    heldPages.splice(index, 1);
    if (index === heldPages.length) updateHud();
  }, true);
  function endPreview() {
    const changed = heldPages.length || hoverHudList;
    heldPages.length = 0;
    hoverHudList = null; if (changed) updateHud();
  }
  scope.listen(window, 'blur', endPreview);
  scope.listen(window, 'focusin', event => { if (heldPages.length && editing(event)) endPreview(); }, true);
  scope.listen(document, 'visibilitychange', () => { if (document.hidden) endPreview(); });

  let closeGuide;
  function renderPanel(container) {
    function hidden(node, value) {
      if (node.hidden !== !!value) node.hidden = !!value;
    }
    function flag(node, key, value) {
      if (node.getAttribute(key) !== String(value)) node.setAttribute(key, String(value));
    }
    const root = element('section', 'sgs-cards');
    mountStyle(container);
    const slash = element('div', 'sgs-card-slash');
    slash.setAttribute('role', 'group');
    const slashSeal = element('span', 'sgs-card-slash-seal', '杀');
    slashSeal.setAttribute('aria-hidden', 'true');
    const slashCount = element('b', 'sgs-card-slash-count');
    slash.append(slashSeal, element('span', 'sgs-card-slash-label', '剩余出杀'), slashCount);
    root.append(slash);
    const settingsBox = element('details', 'sgs-card-settings sgs-fold'); settingsBox.append(element('summary', '', '显示与操作设置'));
    const settingsGrid = element('div', 'sgs-card-setting-grid');
    function revealSetting(key, title, label, levels, text, optionLabel = text) {
      const row = element('div', 'sgs-card-setting sgs-card-reveal-setting');
      const options = element('div', 'sgs-segments');
      options.setAttribute('role', 'group');
      options.setAttribute('aria-label', label);
      const buttons = levels.map(value => {
        const button = element('button', '', text(value));
        button.type = 'button';
        button.setAttribute('aria-label', optionLabel(value));
        button.addEventListener('click', () => {
          settings.set(key, value);
          refresh();
        });
        options.append(button);
        return [value, button];
      });
      row.append(element('span', '', title), options);
      return { row, update(current) {
        for (const [value, button] of buttons) flag(button, 'aria-pressed', value === current);
      } };
    }
    const opacity = revealSetting('revealOpacity', '不透明度', '明牌不透明度', REVEAL_OPACITY_LEVELS, value => `${value}%`);
    const size = revealSetting('revealColumns', '明牌每行', '明牌大小', REVEAL_COLUMN_LEVELS, String, value => `每行 ${value} 张`);
    size.row.classList.add('sgs-card-reveal-size');
    const guide = element('button', 'sgs-card-guide-open', '明牌设置向导');
    guide.prepend(ctx.ui.icon('cards'));
    guide.type = 'button';
    guide.setAttribute('aria-haspopup', 'dialog');
    const stopGuide = scope.listen(guide, 'click', () => {
      closeGuide ??= openRevealGuide(ctx, shadow, guide, element, drawCard, () => {
        refresh();
        refreshDeck();
      }, () => { closeGuide = undefined; });
    });
    const inputs = [];
    for (const [key, title, fallback] of SETTINGS) {
      const label = element(key === 'labels' ? 'div' : 'label', 'sgs-card-setting');
      const input = element('input'); input.type = 'checkbox'; ctx.ui.styleSwitch(input); input.checked = setting(key, fallback); input.dataset.setting = key;
      input.addEventListener('change', () => {
        settings.set(key, input.checked); refresh();
        if (key === 'deck' || key === 'fourColors') { refreshDeck(); infoChanged?.(); }
        if (key === 'labels' || key === 'reveals') refreshDeck();
      });
      const caption = element('span');
      if (key === 'labels') {
        const text = element('label', '', title);
        input.id = text.htmlFor = 'sgs-card-source-' + ++sourceSwitchId;
        caption.className = 'sgs-card-source-title';
        caption.append(text);
        const help = '浅青色箭头后的武将名表示这张牌从谁手里拿到。武将未亮出或名字放不下时，优先显示座次。火攻展示、五谷丰登等公开牌只标原因。\n随机摸牌（包括无中生有）不标。\n手牌重叠时可能只显示“←”。在组合查询里点带箭头的牌可查看来历。';
        if (ctx.ui.helpTip) caption.append(ctx.ui.helpTip(help, '来源标签说明'));
        else text.title = help;
      } else caption.textContent = title;
      label.append(caption, input); settingsGrid.append(label); inputs.push([key, fallback, input]);
      if (key === 'reveals') settingsGrid.append(opacity.row, size.row, guide);
    }
    settingsBox.append(settingsGrid);
    function section(title, summary) {
      const wrap = element('section', 'sgs-card-section');
      const heading = element('h3', '', title);
      if (summary) {
        const header = element('div', 'sgs-card-deck-header');
        header.append(heading, summary); wrap.append(header);
      } else wrap.append(heading);
      const body = element('div'); wrap.append(body); root.append(wrap); return { wrap, body };
    }
    const deckSummary = element('p', 'sgs-card-deck-summary');
    const compositionSection = section('牌堆结构', deckSummary);
    const deckControls = element('div', 'sgs-card-controls sgs-segments');
    const deckGroupButtons = [];
    for (const [value, title] of [['name', '牌名'], ['suit', '花色'], ['number', '点数']]) {
      const button = element('button', '', title); button.type = 'button';
      button.addEventListener('click', () => {
        resetDeckPanelGestures();
        deckGroup = value; settings.set('deckGroup', value); refreshDeck(); infoChanged?.('opened');
      });
      deckGroupButtons.push([value, button]); deckControls.append(button);
    }
    const compositionScroll = element('div', 'sgs-card-composition-scroll');
    const compositionGrid = element('div', 'sgs-card-composition');
    compositionScroll.append(compositionGrid);
    compositionSection.body.append(deckControls, compositionScroll);
    const inferenceSection = section('手牌推断');
    const inferenceRows = new Map();
    let inferenceSession, inferenceGame;
    function updateInference(state, view) {
      if (!state.active || inferenceSession !== state.sessionId || inferenceGame !== state.deckStartSeq) {
        inferenceRows.clear();
        if (inferenceSection.body.hasChildNodes()) inferenceSection.body.replaceChildren();
        inferenceSession = state.sessionId; inferenceGame = state.deckStartSeq;
      }
      if (!state.active || !setting('reveals')) { hidden(inferenceSection.wrap, true); return; }

      const hands = view.readHands(state), fourColors = setting('fourColors', false);
      const details = new Map(), displayed = new Set();
      const seats = [...new Set([...Object.keys(state.seats).map(Number), ...Object.values(state.zones).filter(zone => zone.kind === 5).map(zone => zone.seatId)])]
        .filter(seatId => seatId !== state.selfSeatId && seatId < 255).sort((a, b) => a - b);
      let nextRow = inferenceSection.body.firstElementChild;
      for (const seatId of seats) {
        const possible = [...new Set([...observedHandCandidates(state, seatId, hands), ...handCandidates(state, seatId, hands)])];
        if (!possible.length) continue;
        displayed.add(seatId);
        let row = inferenceRows.get(seatId);
        if (!row) {
          const root = element('div', 'sgs-card-seat-row'), heading = element('div', 'sgs-card-seat-heading');
          const details = element('details', 'sgs-card-possibilities sgs-fold');
          const summary = element('summary'), list = element('div');
          details.append(summary, list); root.append(heading, details);
          row = { root, heading, summary, list };
          inferenceRows.set(seatId, row);
        }
        const title = `${seatLabel(state, seatId)}${state.seats[seatId]?.dead ? ' · 已阵亡' : ''}`;
        const total = `推断候选 ${possible.length} 张`;
        if (row.heading.textContent !== title) row.heading.textContent = title;
        if (row.summary.textContent !== total) row.summary.textContent = total;
        const cards = possible.slice(0, 60).map(id => {
          if (!details.has(id)) details.set(id, cardDetails(id, state, true, getDisplayMeta));
          return details.get(id);
        });
        const key = JSON.stringify([fourColors, possible.length, cards]);
        if (row.key !== key) {
          row.key = key;
          const grid = element('div', 'sgs-card-grid');
          grid.append(...cards.map(card => drawCard(card, true, false, true)));
          if (possible.length > cards.length) grid.append(element('span', 'sgs-card-muted', `另有 ${possible.length - cards.length} 张`));
          row.list.replaceChildren(grid);
        }
        if (row.root !== nextRow) inferenceSection.body.insertBefore(row.root, nextRow);
        nextRow = row.root.nextElementSibling;
      }
      for (const [seatId, row] of inferenceRows) if (!displayed.has(seatId)) {
        row.root.remove();
        inferenceRows.delete(seatId);
      }
      hidden(inferenceSection.wrap, !displayed.size);
    }
    const hintSection = section('技能提示');
    hintSection.wrap.dataset.cardSkillHints = 'true';
    let hintSignature = '';
    function updateHints(state = currentState(), view) {
      if (disposed || !visible()) return;
      const skills = [], confirmedSkills = new Set();
      const allowed = state.active && setting('skillHints') && !(view ?? readBattleView(state)).shopVisible;
      if (allowed) {
        try {
          for (const ui of ctx.game.getSeatUIs?.() || []) {
            if (ui.destroyed || ui.seat?.IsDead) continue;
            for (const item of ui.skillItems || []) {
              const skill = item.Skill;
              if (!skill) continue;
              confirmedSkills.add(Number(skill.SkillId));
              skills.push({ SkillId: skill.SkillId, name: skill.SkillName ?? skill.Name ?? skill.name ?? '' });
            }
            for (const id of HINT_SKILL_IDS) if (!confirmedSkills.has(id) && ui.seat?.HasSkill?.(id)) {
              confirmedSkills.add(id); skills.push(id);
            }
          }
        } catch { /* Scene transitions may remove a seat between reads. */ }
      }
      const rows = allowed ? skillHints(state, { skills, getMeta }) : [];
      hidden(hintSection.wrap, !rows.length);
      const signature = JSON.stringify(rows);
      if (signature === hintSignature) return;
      hintSignature = signature; hintSection.body.replaceChildren();
      for (const row of rows) {
        const item = element('div', 'sgs-card-skill-hint'); item.dataset.skillHint = row.id;
        item.append(element('strong', '', row.title), element('p', '', row.text));
        hintSection.body.append(item);
      }
    }
    hintRefreshers.add(updateHints);
    const querySection = element('details', 'sgs-card-section sgs-card-query-section sgs-fold');
    querySection.append(element('summary', '', '卡牌组合查询')); root.append(querySection);
    querySection.open = setting('queryExpanded', false);
    const queryForm = element('div', 'sgs-card-query');
    const nameSelect = element('select', 'sgs-select'); nameSelect.setAttribute('aria-label', '按牌名筛选');
    const criteria = { name: '', exactName: true, suit: '', number: '', zone: '' };
    let nameOptionsKey = '', queryKey = '';
    const queryOptions = new Map();
    queryForm.append(nameSelect);
    const queryResults = element('div'), queryCount = element('p', 'sgs-card-muted');
    // A player may be reading a card's source while another card changes
    // hands. Retain the actual focused control (including its open popover)
    // only as long as its face, location, source and game still match.
    const faceLists = new WeakMap();
    function updateFaces(list, cards, state, fourColors, seen) {
      const before = faceLists.get(list), next = new Map();
      const nodes = cards.map(({ card, possible }) => {
        const key = JSON.stringify([state.sessionId, state.deckStartSeq, fourColors, possible, card]);
        let node = before?.get(key);
        if (!node) {
          const face = drawCard(card, possible, false, true, fourColors);
          node = seen ? element('div', 'sgs-card-catalog-item') : face;
          if (seen) node.append(face);
        }
        if (seen) {
          node.classList.toggle('is-seen', seen.has(card.id));
          if (!node.hasAttribute('data-suit')) node.dataset.suit = CARD_SUITS[card.suit] ? card.suit : 0;
        }
        next.set(key, node);
        return node;
      });
      orderCells(list, nodes);
      faceLists.set(list, next);
    }
    function updateQuery(state = currentState(), view) {
      if (state.active && !visible()) return;
      if (!state.active || !querySection.open || (view ?? readBattleView(state)).shopVisible) {
        if (queryResults.hasChildNodes()) queryResults.replaceChildren();
        if (queryCount.textContent) queryCount.textContent = '';
        queryKey = '';
        return;
      }
      const queryMeta = new Map();
      const readMeta = id => {
        if (!queryMeta.has(id)) queryMeta.set(id, getDisplayMeta(id));
        return queryMeta.get(id);
      };
      const allCards = Object.values(state.cards);
      const names = queryCardNames(allCards, readMeta);
      const rank = name => { const index = QUERY_PRIORITY.indexOf(name); return index < 0 ? QUERY_PRIORITY.length : index; };
      names.sort((a, b) => comparePinned('name', a, b) || rank(a) - rank(b) || a.localeCompare(b, 'zh-CN'));
      const optionsKey = JSON.stringify(names);
      if (optionsKey !== nameOptionsKey) {
        nameOptionsKey = optionsKey;
        const all = element('option', '', '全部牌名'); all.value = ''; nameSelect.replaceChildren(all);
        for (const name of names) { const option = element('option', '', name); option.value = name; nameSelect.append(option); }
        if (!names.includes(criteria.name)) criteria.name = '';
        nameSelect.value = criteria.name;
      }
      for (const [group, { select, options }] of queryOptions) {
        const ordered = options.slice().sort((a, b) => comparePinned(group, a.value, b.value));
        if (ordered.every((option, index) => option === select.options[index + 1])) continue;
        select.append(...ordered);
        select.value = criteria[group];
      }
      const { ids, total } = queryCardPreview(allCards, criteria, readMeta, QUERY_PREVIEW_LIMIT);
      const cards = ids.map(id => {
        const { locations } = state.cards[id];
        const possible = locations.length !== 1 || locations[0] === '?';
        return { possible, card: cardDetails(id, state, possible, readMeta, true) };
      });
      const fourColors = setting('fourColors', false);
      const key = JSON.stringify([state.sessionId, state.deckStartSeq, fourColors, total, cards]);
      if (key === queryKey) return;
      queryKey = key;
      queryCount.textContent = `符合条件 ${total} 张`;
      const grid = queryResults.firstElementChild || element('div', 'sgs-card-grid');
      updateFaces(grid, cards, state, fourColors);
      const children = [grid];
      if (!total) children.push(element('div', 'sgs-card-empty', '暂无符合条件的卡牌'));
      if (total > QUERY_PREVIEW_LIMIT) children.push(element('p', 'sgs-card-muted', `显示前 ${QUERY_PREVIEW_LIMIT} 张`));
      orderCells(queryResults, children);
    }
    nameSelect.addEventListener('change', () => { criteria.name = nameSelect.value; updateQuery(); });
    querySection.addEventListener('toggle', () => {
      if (disposed || !root.isConnected) return;
      settings.set('queryExpanded', querySection.open); updateQuery();
    });
    for (const [key, label, options] of [
      ['suit', '花色', [3, 1, 4, 2].map(suit => [suit, deckCategoryTitle('suit', suit)])],
      ['number', '点数', DECK_RANKS.slice(1).map((label, index) => [index + 1, label])],
      ['zone', '牌区', [[1, '牌堆'], [2, '弃牌'], [5, '手牌'], [6, '装备'], [7, '判定'], [4, '武将牌'], [10, '临时区']]],
    ]) {
      const select = element('select', 'sgs-select'); select.setAttribute('aria-label', `按${label}筛选`);
      const all = element('option', '', `全部${label}`); all.value = ''; select.append(all);
      const entries = options.map(([value, text]) => {
        const option = element('option', '', text); option.value = String(value);
        return option;
      });
      select.append(...entries);
      if (key !== 'zone') queryOptions.set(key, { select, options: entries });
      select.addEventListener('change', () => { criteria[key] = select.value; updateQuery(); }); queryForm.append(select);
    }
    querySection.append(queryForm, queryCount, queryResults);
    const diagnostics = element('details', 'sgs-card-possibilities sgs-fold'); diagnostics.append(element('summary', '', '记录状态'));
    const diagnosticBody = element('div'); diagnostics.append(diagnosticBody); root.append(diagnostics, settingsBox);
    const updateHelpers = helpers.panel(root, settingsBox);
    container.append(root);
    const panelBody = container.closest('.plugin-body');
    const content = container.closest('.content');
    const host = container.getRootNode()?.host;
    const visible = () => root.isConnected && !panelBody?.hidden && !host?.matches('[data-collapsed], [data-edge-hidden]');
    function updateSlash(state) {
      if (slash.hidden !== !state.active) slash.hidden = !state.active;
      if (!state.active || !visible()) return;
      const count = ctx.game?.getRemainingSlash?.();
      const known = Number.isInteger(count) && count >= 0;
      const countState = count === Infinity ? 'unlimited' : !known ? 'unknown' : count === 0 ? 'empty' : 'ready';
      const text = count === Infinity ? '∞' : known ? String(count) : '—';
      const label = count === Infinity ? '出杀次数不限' : known ? `剩余出杀次数：${text}` : '剩余出杀次数暂不可用';
      if (slash.dataset.countState !== countState) slash.dataset.countState = countState;
      if (slashCount.textContent !== text) slashCount.textContent = text;
      if (slash.getAttribute('aria-label') !== label) slash.setAttribute('aria-label', label);
    }
    let pendingClickTimer = null, longPressTimer = null, pressOrigin = null;
    let suppressNextClick = false, longPressContextMenu = null;
    const canUseDeck = (state = currentState()) => !disposed && visible() && state.active && setting('deck');
    const deckCell = event => event.target?.closest?.('button.sgs-card-cat-cell');
    const reader = createDeckReader({
      win: window, element, section: compositionSection.wrap, grid: compositionGrid, icon: name => ctx.ui.icon(name),
      select(key) {
        resetGestures();
        expandedDeckRow = key;
        updateDeck(currentState());
      }
    });
    function cancelPendingClick() {
      if (pendingClickTimer !== null) window.clearTimeout(pendingClickTimer);
      pendingClickTimer = null;
    }
    function cancelLongPress() {
      if (longPressTimer !== null) window.clearTimeout(longPressTimer);
      longPressTimer = null;
      pressOrigin = null;
    }
    function resetGestures() {
      cancelPendingClick();
      cancelLongPress();
      suppressNextClick = false;
      longPressContextMenu = null;
    }
    function toggleDetails(key) {
      const state = currentState();
      if (!canUseDeck(state)) return;
      expandedDeckRow = !reader?.active && expandedDeckRow === key ? null : key;
      updateDeck(state);
      if (expandedDeckRow && !reader?.active) {
        compositionGrid.querySelector('.sgs-card-category-detail')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
      }
    }
    function togglePinned(key) {
      cancelPendingClick();
      cancelLongPress();
      if (!canUseDeck()) return;
      if (pinnedDeckRows.has(key)) pinnedDeckRows.delete(key); else pinnedDeckRows.add(key);
      refreshDeck(); updateQuery();
    }

    compositionGrid.addEventListener('click', event => {
      // Pinning can move the pressed cell before the browser sends its click.
      if (suppressNextClick && (event.detail !== 0 || event.pointerType)) {
        suppressNextClick = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const cell = deckCell(event);
      if (!cell) return;
      event.stopPropagation();
      cancelPendingClick();
      if (!canUseDeck() || event.detail >= 2) return;
      const key = cell.dataset.cardCategory;
      // Inline expansion needs a short delay to disambiguate double-clicks.
      // A side selection doesn't change cell geometry, so it is safe to show
      // it immediately. A following double-click can still pin the same cell.
      if (event.detail === 0 || reader?.active) {
        cancelLongPress();
        toggleDetails(key);
        return;
      }
      pendingClickTimer = window.setTimeout(() => {
        pendingClickTimer = null;
        if (longPressTimer === null && compositionGrid.contains(cell)) toggleDetails(key);
      }, DECK_DOUBLE_CLICK_MS);
    });
    function pinFromPointer(event) {
      const cell = deckCell(event);
      if (!cell) return;
      event.preventDefault();
      event.stopPropagation();
      const key = cell.dataset.cardCategory;
      const previousPress = longPressContextMenu;
      const sameTouchPointer = event.pointerType && event.pointerType !== 'mouse' && event.pointerId === previousPress?.pointerId;
      if (event.type === 'contextmenu' && previousPress && Date.now() < previousPress.until &&
        (key === previousPress.key || sameTouchPointer)) {
        cancelPendingClick();
        cancelLongPress();
        return;
      }
      togglePinned(key);
    }
    compositionGrid.addEventListener('dblclick', pinFromPointer);
    compositionGrid.addEventListener('contextmenu', pinFromPointer);
    compositionGrid.addEventListener('keydown', event => {
      const cell = deckCell(event);
      if (!cell || event.key !== 'Enter' || !event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) togglePinned(cell.dataset.cardCategory);
    });

    compositionGrid.addEventListener('pointerdown', event => {
      if (event.isPrimary === false) return;
      suppressNextClick = false;
      longPressContextMenu = null;
      cancelLongPress();
      const cell = deckCell(event);
      if (event.button !== 0 || !cell || !canUseDeck()) return;
      const { pointerId, clientX, clientY } = event;
      const key = cell.dataset.cardCategory;
      pressOrigin = { cell, pointerId, clientX, clientY };
      longPressTimer = window.setTimeout(() => {
        cancelLongPress();
        if (!canUseDeck() || !compositionGrid.contains(cell)) return;
        suppressNextClick = true;
        longPressContextMenu = { key, pointerId, until: Date.now() + DECK_CONTEXT_MENU_SUPPRESSION_MS };
        togglePinned(key);
      }, DECK_LONG_PRESS_MS);
    });
    compositionGrid.addEventListener('pointermove', event => {
      if (pressOrigin && event.pointerId === pressOrigin.pointerId &&
        Math.hypot(event.clientX - pressOrigin.clientX, event.clientY - pressOrigin.clientY) > DECK_LONG_PRESS_SLOP_PX) cancelLongPress();
    });
    function endLongPress(event) {
      if (pressOrigin && event.pointerId === pressOrigin.pointerId) cancelLongPress();
    }
    compositionGrid.addEventListener('pointerup', endLongPress);
    compositionGrid.addEventListener('pointercancel', endLongPress);
    compositionGrid.addEventListener('pointerleave', event => {
      if (event.target === pressOrigin?.cell || event.target === compositionGrid) endLongPress(event);
    }, true);

    let renderedComposition, renderedControls, renderedLimitations, renderedHand, detailView;
    let displayedCells = new Map(), displayedGroups = new Map();
    // Reconcile the order only on a structural change. An updated count
    // must not disconnect the button currently being read or held.
    function orderCells(parent, wanted) {
      const keep = new Set(wanted);
      for (const node of [...parent.children]) if (!keep.has(node)) node.remove();
      for (const [index, node] of wanted.entries()) {
        if (parent.children[index] !== node) parent.insertBefore(node, parent.children[index] || null);
      }
    }
    function updateDeck(state) {
      if (!canUseDeck(state)) return;
      if (pendingClickTimer !== null || longPressTimer !== null) {
        // Keep the input target mounted until the pointer gesture resolves.
        scheduleDeckRefresh();
        return;
      }
      const composition = getDeckComposition(state, deckGroup);
      const keyFor = row => deckGroup + ':' + row.key;
      reader?.setAvailable(composition.available && composition.rows.length > 0);
      if (reader?.active && !composition.rows.some(row => keyFor(row) === expandedDeckRow)) {
        const first = composition.rows.find(row => pinnedDeckRows.has(keyFor(row))) ||
          composition.rows.find(row => row.unseen > 0) || composition.rows[0];
        expandedDeckRow = keyFor(first);
      }
      const expanded = composition.rows.find(row => keyFor(row) === expandedDeckRow);
      const faces = expanded?.ids.map(id => ({ card: cardDetails(id, state, false, getDeckMeta, true), possible: false }));
      const fourColors = setting('fourColors', false);
      const controls = JSON.stringify([deckGroup, expandedDeckRow, reader?.active, [...pinnedDeckRows], fourColors, faces]);
      const hand = JSON.stringify([state.sessionId, state.deckStartSeq, deckGroup]);
      if (hand !== renderedHand) {
        displayedCells.clear(); displayedGroups.clear(); renderedHand = hand;
        detailView = null;
      } else if (composition === renderedComposition && controls === renderedControls) return;
      if (!expanded) detailView = null;
      renderedComposition = composition; renderedControls = controls;
      const summary = composition.available ? `已见 ${composition.seen} · 开局 ${composition.total}` : '开局牌表未知';
      if (deckSummary.textContent !== summary) deckSummary.textContent = summary;
      deckGroupButtons.forEach(([value, button]) => {
        button.classList.toggle('is-active', value === deckGroup);
        flag(button, 'aria-pressed', value === deckGroup);
      });

      const scrollTop = content?.scrollTop;
      const activeCell = root.getRootNode().activeElement;
      let nextFocus;
      const cells = [], nextCells = new Map(), nextGroups = new Map();
      const grouped = deckGroup === 'name';
      const rowGroups = new Map();
      for (const row of composition.rows) {
        const group = grouped ? row.cardGroup : deckGroup;
        if (!rowGroups.has(group)) rowGroups.set(group, []);
        rowGroups.get(group).push(row);
      }
      for (const [group, rows] of rowGroups) {
        const grid = grouped ? displayedGroups.get(group) || element('div', 'sgs-card-group') : compositionGrid;
        const section = grouped ? [] : cells;
        if (grouped) {
          if (grid.dataset.cardGroup !== group) grid.dataset.cardGroup = group;
          nextGroups.set(group, grid);
          cells.push(grid);
        }
        for (const row of rows.sort((a, b) => comparePinned(deckGroup, a.key, b.key))) {
          const key = keyFor(row), pinned = pinnedDeckRows.has(key), isExpanded = key === expandedDeckRow;
          const label = deckCategoryLabel(deckGroup, row.key), title = deckCategoryTitle(deckGroup, row.key);
          let cell = displayedCells.get(key);
          if (!cell) {
            cell = element('button', 'sgs-card-cat-cell sgs-card-pin');
            cell.type = 'button';
            cell.dataset.cardCategory = key;
            cell.setAttribute('aria-label', '查看类别 ' + title);
            cell.setAttribute('aria-keyshortcuts', 'Shift+Enter');
            const name = element('span', 'sgs-card-cat-name', label);
            if (deckGroup === 'suit' && CARD_SUITS[row.key]) {
              const symbol = element('span', 'sgs-card-cat-suit', label[0]);
              symbol.classList.toggle('is-red', row.key === '1' || row.key === '2');
              name.replaceChildren(symbol, label.slice(1));
            }
            cell.append(name, element('span', 'sgs-card-cat-count'));
          }
          nextCells.set(key, cell);
          cell.classList.toggle('is-empty', row.unseen === 0);
          cell.classList.toggle('is-subgroup', !!row.subgroup);
          cell.classList.toggle('is-horse', grouped && isHorseCategory(row.key));
          cell.classList.toggle('is-pinned', pinned);
          cell.classList.toggle('is-expanded', isExpanded);
          cell.classList.toggle('is-wide', row.unseen >= 100 || (deckGroup !== 'name' && label === '未知'));
          flag(cell, 'aria-pressed', pinned);
          flag(cell, 'aria-expanded', isExpanded);
          const gesture = reader?.active ? '点击或用方向键切换侧看' : '左键' + (isExpanded ? '收起' : '查看') + '详情';
          const hint = `${title} · 未见 ${composition.complete ? '' : '≤'}${row.unseen} / 开局 ${row.total}\n${gesture}，双击、长按或右键${pinned ? '取消关注' : '关注'}`;
          if (cell.title !== hint) cell.title = hint;
          if (cell.lastChild.textContent !== String(row.unseen)) cell.lastChild.textContent = String(row.unseen);
          section.push(cell);
          if (activeCell && compositionGrid.contains(activeCell) && activeCell.dataset.cardCategory === key) nextFocus = cell;

          if (isExpanded) {
            if (detailView?.key !== key) {
              const detail = element('div', 'sgs-card-category-detail');
              const heading = element('p', 'sgs-card-category-detail-title');
              const list = element('div', 'sgs-card-category-cards');
              list.setAttribute('aria-label', title + '类别牌');
              detail.append(heading, list);
              detailView = { key, detail, heading, list };
            }
            const count = `${title} · ${composition.complete ? '' : '未见 ≤'}${row.unseen}/${row.total}`;
            if (detailView.heading.textContent !== count) detailView.heading.textContent = count;
            updateFaces(detailView.list, faces, state, fourColors, new Set(row.seenIds));
            if (reader?.active) reader.update(detailView, title, row, fourColors, deckGroup, composition.complete);
            else section.push(detailView.detail);
          }
        }
        if (grouped) orderCells(grid, section);
      }
      compositionGrid.classList.toggle('is-grouped', grouped);
      compositionGrid.classList.toggle('is-suit', deckGroup === 'suit');
      compositionGrid.classList.toggle('is-number', deckGroup === 'number');
      compositionGrid.classList.toggle('has-four-colors', fourColors);
      orderCells(compositionGrid, cells);
      displayedCells = nextCells; displayedGroups = nextGroups;
      hidden(compositionScroll, !composition.available);
      if (nextFocus && nextFocus !== root.getRootNode().activeElement) nextFocus.focus({ preventScroll: true });
      if (content && content.scrollTop !== scrollTop) content.scrollTop = scrollTop;
    }
    function update(state = currentState(), view) {
      updateHelpers(state);
      if (disposed) return;
      updateSlash(state);
      if (!visible()) return;
      view ??= readBattleView(state);
      updateHints(state, view);
      inputs.forEach(([key, fallback, input]) => {
        const checked = Boolean(setting(key, fallback));
        if (input.checked !== checked) input.checked = checked;
      });
      opacity.update(revealOpacity(settings));
      size.update(revealColumns(settings));
      hidden(querySection, !state.active);
      hidden(compositionSection.wrap, !state.active || !setting('deck'));
      if (compositionSection.wrap.hidden) {
        resetGestures();
        if (reader?.active) {
          reader.reset();
          expandedDeckRow = null;
        }
        // No hidden tooltip or old possession should survive a disabled deck.
        // Keep the category choice so returning restores its up-to-date faces.
        if (detailView) {
          detailView.detail.remove();
          detailView = renderedControls = null;
        }
      }
      updateInference(state, view);
      const limitations = state.active ? state.limitations.map(item => item.detail) : [];
      hidden(diagnostics, !limitations.length);
      const limitationKey = JSON.stringify(limitations);
      if (limitationKey !== renderedLimitations) {
        renderedLimitations = limitationKey;
        diagnosticBody.replaceChildren(...limitations.map(detail => element('p', 'sgs-card-reason', detail)));
      }
      updateQuery(state, view);
    }
    // Also clear inactive tabs and a collapsed HUD. Their regular refresh
    // deliberately skips hidden panels to avoid work between turns.
    function retire() {
      updateQuery(idleState);
      updateInference(idleState);
      compositionGrid.replaceChildren();
      deckSummary.textContent = '';
      displayedCells.clear(); displayedGroups.clear();
      renderedComposition = renderedControls = renderedHand = detailView = null;
      renderedLimitations = hintSignature = '';
      diagnosticBody.replaceChildren();
      hintSection.body.replaceChildren();
      slashCount.textContent = '';
      slash.removeAttribute('aria-label');
      for (const node of [querySection, compositionSection.wrap, diagnostics, hintSection.wrap, slash]) hidden(node, true);
    }
    const deckPanel = { visible, update: updateDeck, updateSlash, resetGestures, resetReader: reader?.reset, retire };
    const visibilityObserver = new window.MutationObserver(() => {
      if (!visible()) { resetGestures(); return; }
      update(); updateDeck(currentState());
    });
    if (panelBody) visibilityObserver.observe(panelBody, { attributes: true, attributeFilter: ['hidden'] });
    if (host) visibilityObserver.observe(host, { attributes: true, attributeFilter: ['data-collapsed', 'data-edge-hidden'] });
    deckPanels.add(deckPanel); panelRefreshers.add(update);
    update(); updateDeck(currentState()); native?.update();
    return () => {
      stopGuide();
      resetGestures();
      reader?.reset();
      visibilityObserver.disconnect(); deckPanels.delete(deckPanel); panelRefreshers.delete(update);
      hintRefreshers.delete(updateHints); root.remove();
    };
  }
  const unregister = ctx.ui.registerPanel({ id: 'cards', title: '卡牌', category: 'game', priority: 32768, render: renderPanel });
  const refreshPokerMode = () => {
    infoChanged?.();
    resetDeckPanelGestures();
    resetHudPages();
    refresh();
    refreshDeck();
  };
  const releaseScene = ctx.game.onSceneChange?.(scene => {
    const next = isNativePokerTable(scene);
    if (nativePokerTable === next) return;
    nativePokerTable = next;
    refreshPokerMode();
  });
  if (typeof releaseScene === 'function') scope.add(releaseScene);
  const pokerMode = new window.MutationObserver(refreshPokerMode);
  pokerMode.observe(document.documentElement, { attributes: true, attributeFilter: [POKER_REPLAY_ATTRIBUTE] });
  scope.add(() => pokerMode.disconnect());
  native = createNativeEnhancements(ctx, overlay, makeCard, refresh, currentState, { initialScene, readSource });
  let lastRenderedState = ctx.getState();
  const unsubscribe = ctx.subscribe((state, event) => {
    helpers.observe(state, event);
    if (state === lastRenderedState) {
      if (event?.type === 'PubGsCMoveCard' && setting('notes', false)) refresh();
      return;
    }
    const gameChanged = deckUiGame !== state.deckStartSeq;
    const activityChanged = lastRenderedState?.active !== state.active;
    lastRenderedState = state;
    infoChanged?.();
    if (gameChanged) {
      for (const panel of deckPanels) panel.resetReader?.();
      deckUiGame = state.deckStartSeq; pinnedDeckRows.clear(); expandedDeckRow = null;
    }
    if (gameChanged || activityChanged) { resetDeckPanelGestures(); resetHudPages(); }
    if (gameChanged || activityChanged || state.lastEvent === 'toolbox:snapshot') {
      deckMetadata.clear(); unknownDeckMetadata.clear(); deckCompositions.clear();
    }
    refresh();
    if (gameChanged || activityChanged) refreshDeck();
    else if (state.active && setting('deck') && (pinnedDeckRows.size || [...deckPanels].some(panel => panel.visible()))) {
      scheduleDeckRefresh();
    }
  });
  scope.interval(() => {
    if (disposed || !deckPanels.size) return;
    const state = currentState();
    if (state.active) for (const panel of deckPanels) panel.updateSlash(state);
  }, SLASH_REFRESH_MS);
  const releaseTheme = ctx.themes?.subscribe?.(applyTheme);
  applyTheme();
  scope.interval(() => {
    if (!releaseTheme) applyTheme();
    const state = currentState(), view = readBattleView(state);
    updateHud(state, view); hintRefreshers.forEach(update => update(state, view));
  }, 1000);
  viewReady = true;
  refresh();
  return () => {
    if (disposed) return;
    disposed = true; closeGuide?.(); reportHudOverflow(false); cancelDeckRefresh(); unsubscribe?.(); releaseTheme?.(); unregister?.(); native?.dispose();
    deckPanels.clear(); panelRefreshers.clear(); hintRefreshers.clear(); overlayHost.remove();
  };
}

export default {
  manifest: { id: 'cards', name: '卡牌', version: '0.1.146', apiVersion: 1, contractVersion: 1, journalEvents: CARD_JOURNAL_EVENTS,
    releaseNotes: '修复部分对局开局洗牌时牌堆数量翻倍的问题，弃牌可按时间、花色、类型或点数排序。', minCoreVersion: '0.7.0', categories: ['game'], icon: CARDS_ICON, priority: 10000,
    description: '记牌、明牌、牌堆查询与理牌读秒' },
  initialState, reduce, activate,
};
