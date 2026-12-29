import { nativeSeatId, nativeSeatOccupied } from '../../core/seat.js';
import { flagged } from '../../shared/battle-observations.js';
import { publicPhase } from '../../shared/public-phase.js';
import { panelSession, saveOption, schedule, views } from '../../shared/panel-session.js';
import { initialState, reduce, situation } from './model.js';
import { palette } from './palette.js';

import { THEMES_FLOW_ICON } from '../../ui/plugin-icons.js';
import { FLOW_THEMES } from './palettes.js';

export const manifest = {
  id: 'themes-flow',
  name: '流彩主题包',
  version: '0.1.3',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.302',
  categories: ['appearance'],
  journalEvents: ['MsgGamePlayCardNtf', 'MsgGameTurnNtf', 'SmsgGamePlayerDead', 'MsgGameOver',
    'ClientLeavetableRep', 'decodeRogueLikeItemEffectNtf', 'toolbox:snapshot', 'toolbox:gap'],

  icon: THEMES_FLOW_ICON,
  priority: 50050,
  description: '五深三浅共八套渐变与暗纹主题',
  releaseNotes: '可选按局势动态换色，默认关闭。提供千里青绿、赤壁流霞、星汉极光、云锦织金、墨韵烟波、朝霞云绡、天青烟雨与金笺素绫共八套非纯色渐变与纹理主题。',
};

const modes = [
  ['own', '本人回合', '琥珀金锋'], ['first', '首杀破局', '赤焰残局'],
  ['finale', '决胜残局', '赤焰残局'], ['shanhe', '山河图', '青黛水墨'],
];

function verifySmallTable(ctx, s) {
  if (s.rosterKnown || !s.active || s.partial || s.self === null || Object.keys(s.seats).length > 3) return false;
  try {
    const seats = ctx.game.getSeatUIs().filter(nativeSeatOccupied).map(nativeSeatId);
    return seats.length >= 2 && seats.includes(s.self) && new Set(seats).size === seats.length &&
      seats.length === Object.keys(s.seats).length && seats.every(id => typeof s.seats[id] === 'boolean');
  } catch { return false; }
}

export function activate(ctx) {
  for (const theme of FLOW_THEMES) ctx.themes.register(theme);
  if (!ctx.subscribe) return;
  const mounted = views(ctx), settings = {};
  for (const key of ['enabled', ...modes.map(mode => mode[0])]) settings[key] = ctx.settings.get(key, key !== 'enabled') === true;
  settings.strength = ctx.settings.get('strength', 'soft') === 'vivid' ? 'vivid' : 'soft';
  const media = ctx.window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let preview = null, cancelPreview, cancelFrame, releaseLayer;
  let current = null, appliedKey = '', lastScheme, changing = false;
  const phase = publicPhase(ctx, sync);
  function stopPreview() {
    cancelPreview?.();
    cancelPreview = null;
    preview = null;
  }
  function apply(tokens) {
    changing = true;
    try {
      releaseLayer?.();
      releaseLayer = tokens ? ctx.themes.override(tokens, 40) : null;
    } finally { changing = false; }
  }
  function sync() {
    if (ctx.scope.signal.aborted || changing) return;
    const recorded = ctx.getState();
    const state = phase.owner === null ? recorded : {
      ...recorded, owner: phase.owner, first: recorded.first && recorded.firstAt > phase.at,
    };
    current = settings.enabled && preview ? preview : situation(state, settings, verifySmallTable(ctx, state));
    const start = ctx.themes.current.tokens;
    const scheme = start.scheme === 'light' ? 'light' : 'dark';
    const reduced = !media || media.matches;
    const nextKey = current ? [current, settings.strength, scheme, reduced].join('/') : '';
    if (appliedKey !== nextKey) {
      cancelFrame?.(); cancelFrame = null;
      appliedKey = nextKey;
      if (!current) apply(null);
      else {
        // A bounded three-step color change. No CSS animations, global
        // styles, background timers or persistent theme selection writes.
        const paint = step => {
          if (appliedKey !== nextKey || ctx.scope.signal.aborted) return;
          apply(palette(current, scheme, settings.strength, reduced, start, step));
          cancelFrame = step < 1 ? schedule(ctx, () => paint(Math.min(1, step + 0.33)), 60) : null;
        };
        paint(reduced || (lastScheme && lastScheme !== scheme) ? 1 : 0.35);
      }
      lastScheme = scheme;
    }
    mounted.refresh();
  }
  if (media?.addEventListener) ctx.scope.listen(media, 'change', sync);
  else if (media?.addListener) {
    media.addListener(sync);
    ctx.scope.add(() => media.removeListener(sync));
  }
  ctx.themes.subscribe(sync);
  ctx.subscribe((state, event) => {
    if (flagged(event.payload?.isSend)) return;
    phase.journal(state, event);
    if (['MsgGameOver', 'ClientLeavetableRep', 'MsgGamePlayCardNtf', 'toolbox:gap'].includes(event.type) ||
        (event.type === 'toolbox:snapshot' && event.payload?.inGame === false)) stopPreview();
    sync();
  });
  ctx.scope.add(() => {
    stopPreview();
    cancelFrame?.();
    apply(null);
  });
  sync();
  ctx.ui.registerPanel({ id: 'main', category: 'appearance', render(container) {
    const panel = panelSession(ctx, container, manifest.id,
      '.sgs-themes-flow .ob-grid{grid-template-columns:repeat(2,minmax(0,1fr))}');
    const { section, el, own, root, toggle, segments, button } = panel;
    const status = el('div', 'ob-status'), note = el('div', 'ob-note');
    root.append(status, note);
    const triggers = section('战况切换', 'palette', '依次优先显示山河图、首杀、残局、本人回合。首杀持续至下回合。存活人数无法核实时不判定残局。离桌或关闭后立即恢复。');
    function switchFor(key, label) {
      const line = toggle(label, settings[key], value => {
        if (!saveOption(ctx, settings, key, value)) line.querySelector('input').checked = settings[key];
        if (!settings.enabled || preview === key) stopPreview();
        sync();
      });
      triggers.append(line);
    }
    switchFor('enabled', '按局势动态换色');
    for (const [key, label] of modes) switchFor(key, label);
    const intensity = section('配色强度', 'settings');
    const choices = segments([['soft', '柔和'], ['vivid', '鲜明']], settings.strength, value => {
      if (!saveOption(ctx, settings, 'strength', value)) {
        [...choices.children].forEach((node, i) => node.setAttribute('aria-pressed', String((i ? 'vivid' : 'soft') === settings.strength)));
      }
      sync();
    });
    intensity.append(choices);
    const experience = section('预览 3 秒', 'play', '在大厅也可临时预览。再次点击替换或结束预览，关闭面板后自动回到当前战况。');
    const buttons = el('div', 'ob-grid');
    const previews = modes.map(([key, label]) => {
      const b = button(label, null, () => {
        const same = preview === key;
        stopPreview();
        if (!same && settings.enabled) {
          preview = key;
          cancelPreview = schedule(ctx, () => { stopPreview(); sync(); }, 3000);
        }
        sync();
      });
      buttons.append(b);
      return b;
    });
    experience.append(buttons);
    own(() => { if (preview) { stopPreview(); sync(); } });
    own(mounted.mount(() => {
      const mode = modes.find(entry => entry[0] === current);
      status.textContent = mode ? (preview ? '预览 · ' : '') + mode[2] + ' · ' + mode[1] : '沿用原主题';
      const state = ctx.getState();
      note.textContent = (state.partial ? '部分记录缺失，首杀与残局暂不判定。' : '') +
        (media?.matches ? '跟随系统减少动画。' : '不修改已选主题。');
      previews.forEach((node, i) => {
        node.disabled = !settings.enabled;
        node.setAttribute('aria-pressed', String(preview === modes[i][0]));
      });
    }));
    return panel.dispose;
  } });
}

export default { manifest, initialState, reduce, activate };
