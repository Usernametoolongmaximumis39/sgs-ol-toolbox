import { readCatalogue } from './model.js';
import { SKIN_CONFIG } from './runtime.js';

const title = name => String(name ?? '').normalize('NFKC').replace(/\s+/gu, '').split('*', 1)[0];
const classic = /^(?:经典形象|经典皮肤|原皮肤?|原画|初始形象)$/u;

export async function olSkinNames(game) {
  const names = new Set();
  try {
    let config = game.getConfigData?.(SKIN_CONFIG);
    if (!config?.root?.manu?.item?.length) config = await game.loadConfigData?.(SKIN_CONFIG);
    for (const { name } of readCatalogue(config).rows) {
      const key = title(name);
      if (key && !classic.test(key) && !/^皮肤#\d+$/.test(key)) names.add(key);
    }
  } catch { /* A missing OL index should never prevent browsing other sources. */ }
  return names;
}

export function isCrossDynamic(entry) {
  return Boolean(entry?.motion || (entry?.mobileMotion && !entry?.mobileForm) || entry?.isDynamic || entry?.dynamicId);
}

export function filterCrossSkins(entries, names, hideMatches, hideClassic, extra = null) {
  return entries.filter(entry => {
    const key = title(entry.name);
    const keepBase = entry.classic || classic.test(key) ? !hideClassic : !hideMatches || !names.has(key);
    if (!keepBase) return false;
    if (!extra) return true;
    if (extra.dynamicOnly && !isCrossDynamic(entry)) return false;
    if (extra.multiFormOnly && !extra.isMultiForm?.(entry)) return false;
    if (extra.effectsOnly && !entry.effects) return false;
    if (extra.voicedOnly && !extra.hasVoices?.(entry)) return false;
    if (extra.favoriteOnly && !extra.favorites?.has(crossCardId(entry))) return false;
    return true;
  });
}

export function sortCrossSkins(entries, sort = 'default', favorites = []) {
  const rank = new Map(favorites.map((id, index) => [id, index]));
  const favOrder = entry => rank.get(crossCardId(entry)) ?? favorites.length;
  const indexed = entries.map((entry, index) => ({ entry, index }));
  indexed.sort((a, b) => {
    const favDiff = favOrder(a.entry) - favOrder(b.entry);
    if (favDiff) return favDiff;
    if (sort === 'dynamic') {
      const dynDiff = Number(isCrossDynamic(b.entry)) - Number(isCrossDynamic(a.entry));
      if (dynDiff) return dynDiff;
    } else if (sort === 'name') {
      const nameDiff = String(a.entry.name || '').localeCompare(String(b.entry.name || ''), 'zh-CN');
      if (nameDiff) return nameDiff;
    }
    return a.index - b.index;
  });
  return indexed.map(item => item.entry);
}

export const crossCardId = entry => JSON.stringify([entry.general, entry.id]);
export const crossMotionKey = (account, kind, entry) => 'crossMotion:' + account + ':' + kind + ':' + crossCardId(entry);

const picture = { paths: ['M3 4h18v16H3z', 'M3 17l6-6 4 4 3-3 5 5', 'M16 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0'] };
const star = { paths: ['M12 2l3 6.3 7 1-5 5 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5-5 7-1z'] };

export function drawCardActions(ctx, group, actions) {
  const doc = group.ownerDocument;
  const keep = new Set();
  for (const [key, action] of Object.entries(actions)) {
    if (!action) continue;
    let button = group.querySelector('[data-action="' + key + '"]');
    if (!button) {
      button = doc.createElement('button');
      button.type = 'button';
      button.dataset.action = key;
      if (key === 'favorite' || key === 'background') button.append(ctx.ui.icon(key === 'favorite' ? star : picture));
    }
    keep.add(button);
    button.title = action.title;
    button.setAttribute('aria-label', action.title);
    if (action.text) button.textContent = action.text;
    if (action.pressed !== undefined) button.setAttribute('aria-pressed', String(action.pressed));
    if (group.children[keep.size - 1] !== button) group.insertBefore(button, group.children[keep.size - 1] ?? null);
  }
  for (const button of [...group.children]) if (!keep.has(button)) button.remove();
  group.hidden = !keep.size;
  group.toggleAttribute('data-full', keep.size === 6);
}

export const CROSS_CARD_STYLES = `
.card-filters{display:flex;align-items:center;flex-wrap:wrap;gap:.4em 1em;min-width:0}
.card-filters label{display:inline-flex;align-items:center;gap:.45em;white-space:nowrap;cursor:pointer;font-size:.92em;min-height:30px}
.cross-filter-bar{display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;gap:.4em .65em;min-width:0}
.cross-chips{display:flex;align-items:center;flex-wrap:wrap;gap:.35em;min-width:0}
.cross-chips button{flex:0 0 auto;min-height:30px;padding:3px .65em;white-space:nowrap;font-size:.88em;border-radius:6px}
.cross-chips button[aria-pressed=true]{color:var(--sgs-accent,#dbba70);border-color:var(--sgs-accent,#dbba70);background:var(--sgs-raised,#332d23);box-shadow:inset 2px 0 var(--sgs-accent,#dbba70)}
.cross-filter-tools{display:flex;align-items:center;flex-wrap:wrap;gap:.4em;min-width:0;margin-left:auto}
.cross-sort{flex:0 0 auto}
.cross-sort>button{flex:0 0 auto;min-height:30px;padding:3px .55em;white-space:nowrap;font-size:.86em}
.cross-filter-reset{flex:0 0 auto;min-height:30px;padding:3px .6em;white-space:nowrap;font-size:.86em;color:var(--sgs-accent,#dbba70)}
:host([data-native-panel]) .cross-filter-bar{padding:4px 4px 2px;gap:4px;border-bottom:1px solid var(--sgs-border,#665b42);background:var(--sgs-bg,#201e1a)}
:host([data-native-panel]) .cross-chips{gap:3px}
:host([data-native-panel]) .cross-chips button,:host([data-native-panel]) .cross-sort>button,:host([data-native-panel]) .cross-filter-reset{min-height:24px;padding:2px 6px;font-size:calc(11px + var(--sgs-font-offset,0px));border-radius:3px}
.results{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(150px,100%),1fr));gap:12px;align-content:start;min-width:0;padding:2px}
.skin-card{position:relative;width:100%;max-width:178px;min-width:0;justify-self:center}
.results>[data-more]{grid-column:1/-1}
.result{position:relative;display:block;width:100%;min-width:0;padding:0;border:none;background:transparent;border-radius:4px;text-align:center}
.result .name{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.75;font-size:.93em}
.result small{position:absolute;left:0;top:0;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}
.thumb{position:relative;display:block;overflow:hidden;border-radius:4px;background:radial-gradient(ellipse at 50% 32%,#544637,#231e18);box-shadow:0 1px 3px #0005}
.thumb::before{content:"";display:block;padding-bottom:118.18%}
.thumb::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px #3b3123,inset 0 0 0 3px #b3a38787;background:linear-gradient(transparent 68%,#120b045e)}
.thumb img,.thumb .placeholder{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:center}
.thumb img.icon{inset:0 0 10%;margin:auto;width:48%;height:48%;object-fit:scale-down;border-radius:4px}
.thumb .placeholder{display:grid;place-items:center;color:#cfb98c;letter-spacing:.05em;font-size:.88em}
.result:hover .thumb,.result[aria-pressed=true] .thumb{box-shadow:0 0 5px #d58c21}
.result[aria-pressed=true] .thumb::after{box-shadow:inset 0 0 0 2px #ffdc7e,inset 0 0 12px #e29927}
.result[aria-pressed=true] .name{font-weight:600;color:var(--sgs-accent,#dbba70)}
.skin-card .skin-shortcuts{position:absolute;bottom:8px;left:6px;right:6px;gap:2px;pointer-events:none}
.skin-card .skin-shortcuts button{pointer-events:auto;flex:0 1 28px;width:28px;height:28px;min-height:28px;min-width:0;font-size:13px;display:grid;place-items:center;box-shadow:0 1px 3px #0009,inset 0 0 0 2px #46301b}
.skin-card .skin-shortcuts[data-full]{left:3px;right:3px;gap:0}
.skin-card .skin-shortcuts[data-full] button{width:24px;max-width:24px;height:24px;min-height:24px}
.skin-card svg{width:16px;height:16px}
.skin-card [data-action=favorite][aria-pressed=true] svg{fill:currentColor}
.skin-card [data-action=background][aria-pressed=true] svg{display:none}
.skin-card [data-action=background][aria-pressed=true]::before{content:"✓"}
:host([data-native-panel]) .results{gap:6px 14px;padding:0 2px}
:host([data-native-panel][data-wide]) .results{grid-template-columns:repeat(4,minmax(0,1fr))}
:host([data-native-panel]) .skin-card{max-width:var(--card-width,154px)}
:host([data-native-panel]) .result .name{font:calc(12px + var(--sgs-font-offset,0px))/17px SimSun,"Songti SC",serif;color:#ffe8ab;text-shadow:0 1px 2px #000}
:host([data-native-panel]) .thumb{border-radius:2px}
:host([data-native-panel]) .result:not([aria-pressed=true]) .thumb::after{box-shadow:inset 0 0 0 1px #302b26,inset 0 0 0 3px #a5a4a37a}
:host([data-native-panel]) .skin-card .skin-shortcuts{gap:5px;left:8px;bottom:8px}
:host([data-native-panel]) .skin-card .skin-shortcuts button{flex-basis:24px;max-width:24px;height:24px;min-height:24px;font-size:13px;background:#301e0cdc}
:host([data-native-panel]) .skin-card .skin-shortcuts[data-full]{gap:0;left:2px;right:2px}
:host([data-native-panel]) .skin-card .skin-shortcuts button:hover,:host([data-native-panel]) .skin-card .skin-shortcuts button:focus-visible{background:#70481e}
`;
