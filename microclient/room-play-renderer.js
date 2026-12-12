import { nativeBox } from '../src/shared/card-reveals.js';
import { createNativeRoomPlay } from './room-play-native.js';
import { createBackgroundFrames } from './room-play-frames.js';
import channels from './room-play-ipc.cjs';

const SUITS = { 1: '♥', 2: '♦', 3: '♣', 4: '♠' };
const SUIT_NAMES = { 1: '红桃', 2: '方片', 3: '梅花', 4: '黑桃' };
const ranks = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const EDITOR = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]';
const STYLE = `
  :host { position:fixed; z-index:2147482899; width:max-content; max-width:min(430px, calc(100vw - 16px)); font:12px/1.35 "Microsoft YaHei",sans-serif }
  :host([hidden]) { display:none }
  section { box-sizing:border-box; min-width:126px; max-height:min(240px,48vh); overflow:auto; padding:5px 7px;
    background:#201b17f5; color:#f3e6cb; border:1px solid #7f6742; border-radius:8px; box-shadow:0 4px 16px #0008 }
  section::-webkit-scrollbar { width:6px }
  section::-webkit-scrollbar-thumb { background:#8c7047; border-radius:4px }
  .account { display:flex; gap:6px; align-items:center; padding:3px 0; min-width:0 }
  .account + .account { border-top:1px solid #a9885142 }
  button { box-sizing:border-box; font:inherit; cursor:pointer; border-radius:4px; color:inherit }
  button:focus-visible { outline:2px solid #ffe0a1; outline-offset:1px }
  .name { flex:0 1 8em; min-width:3em; border:0; padding:3px 4px; text-align:left;
    overflow:hidden; text-overflow:ellipsis; white-space:nowrap; background:transparent; color:#ecd09b }
  .name:hover { background:#57452b; color:#fff1d5 }
  .cards { display:flex; align-items:center; flex:1 1 auto; flex-wrap:wrap; gap:4px; min-width:0 }
  .card { display:flex; align-items:center; gap:4px; padding:2px 5px; min-height:25px;
    background:#f2e3c8; border:1px solid #d8b878; color:#211915; white-space:nowrap }
  .card:hover { background:#fff3d8; border-color:#fae2a9 }
  .card b { font-weight:700; font-variant-numeric:tabular-nums }
  .red { color:#962e2a }
  .number { color:#5c482c; border-inline-start:1px solid #b8a27f; padding-inline-start:4px; font-size:11px }
  .hint { color:#cfbea2; white-space:nowrap }
`;

const win = window, doc = win.document;
const native = createNativeRoomPlay(win);
const frames = createBackgroundFrames(win);
const send = (type, data) => win.postMessage({ type, data }, win.location.origin);
const editor = element => element?.matches?.(EDITOR);
let view, host, section, live, previous, publishedAt = 0;
let holdingW = false, digits = '', digitTimer;
let keepMedia = false, background = false, soundManager, restoreAutoStop = false;

function restoreSound() {
  if (soundManager && restoreAutoStop) {
    soundManager.autoStopMusic = true;
    if (!doc.hasFocus() && soundManager._isActive === true) soundManager._stageOnBlur?.();
  }
  soundManager = null;
  restoreAutoStop = false;
}

function updateLiveSound() {
  const sound = keepMedia ? win.Laya?.SoundManager : null;
  if (sound !== soundManager) restoreSound();
  if (!sound) return;
  soundManager = sound;
  if (sound.autoStopMusic === true) {
    sound.autoStopMusic = false;
    restoreAutoStop = true;
  }
  // A background tab may already have been paused by Laya before the battle started.
  if (sound._isActive === false) sound._stageOnFocus?.();
}

function activeView() {
  return live && view?.epoch === live.epoch && view.room === live.room ? view : null;
}


function command(type, fields = {}) {
  const current = activeView();
  if (!current || !doc.hasFocus()) return;
  send(channels.command, { type, revision: current.revision, room: current.room, epoch: current.epoch, ...fields });
}

function button(text, title, className, use) {
  const node = doc.createElement('button');
  node.type = 'button';
  node.className = className;
  node.textContent = text;
  node.title = title;
  node.setAttribute('aria-label', title);
  node.addEventListener('click', event => { if (event.isTrusted) use(); });
  return node;
}

function span(text, name) {
  const node = doc.createElement('span');
  node.className = name;
  node.textContent = text;
  return node;
}

function mount() {
  if (host || !doc.body) return;
  host = doc.createElement('div');
  host.id = 'sgs-room-wuxie';
  host.hidden = true;
  const root = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = STYLE;
  section = doc.createElement('section');
  section.setAttribute('aria-label', '同房间账号的无懈可击');
  root.append(style, section);
  doc.body.append(host);
}

function render() {
  const current = activeView();
  if (!current?.groups.length) { if (host) host.hidden = true; return; }
  mount();
  if (!section) return;
  const widestRow = Math.max(0, ...current.groups.map(group => group.cards.length * 46 + (group.skill ? 84 : 0)));
  host.style.width = Math.max(236, Math.min(430, 110 + widestRow)) + 'px';
  const rows = current.groups.map(group => {
    const row = doc.createElement('div');
    row.className = 'account';
    const holder = group.general || group.nickname;
    const label = button(holder, `切换到 ${holder}${group.general ? `（${group.nickname}）` : ''}`, 'name', () => command('account', { tab: group.tab }));
    const cards = doc.createElement('div');
    cards.className = 'cards';
    for (const card of group.cards) {
      const rank = ranks[card.rank];
      const node = button('', `${holder} · ${SUIT_NAMES[card.suit]}${rank} 无懈可击 · W + ${card.number}`,
        'card', () => command('use', { number: card.number }));
      const face = doc.createElement('b');
      face.textContent = SUITS[card.suit] + rank;
      if ([1, 2].includes(card.suit)) face.className = 'red';
      node.append(face, span(card.number, 'number'));
      cards.append(node);
    }
    if (group.skill) cards.append(span('技能手动处理', 'hint'));
    else if (!group.cards.length) cards.append(span('等待响应', 'hint'));
    row.append(label, cards);
    return row;
  });
  section.textContent = '';
  section.append(...rows);
  place();
}

function place() {
  if (!host || !activeView()?.groups.length) return;
  const self = native.self();
  const tactics = (self?.zhanFaItems ?? []).find(item => item?.visible && !item.destroyed);
  const slot = [self?.pveZhanfaPanel, self?.zhanfaPanel, tactics, self?.seatAvatar, self?.seatBaseSprite, self]
    .map(node => nativeBox(win, node)).find(Boolean);
  host.hidden = false;
  const { width, height } = host.getBoundingClientRect();
  const left = slot ? slot.left - (tactics ? 0 : width + 8) : Math.max(8, win.innerWidth - width - 204);
  const top = slot ? slot.top - (tactics ? height + 5 : 0) : win.innerHeight - height - 145;
  const clamp = (value, limit) => Math.max(8, Math.min(limit - 8, value));
  const preferred = [clamp(left, win.innerWidth - width), clamp(top, win.innerHeight - height)];
  const core = doc.querySelector('[data-sgs-toolbox="core"]')?.getBoundingClientRect();
  let position = preferred;
  let coversCore = false;
  if (core?.width && core.height) {
    const overlaps = ([x, y]) => x < core.right && x + width > core.left && y < core.bottom && y + height > core.top;
    const [x, y] = preferred;
    if (overlaps(preferred)) {
      const candidates = [[core.left - width - 6, y], [core.right + 6, y], [x, core.top - height - 6], [x, core.bottom + 6]]
        .map(([x, y]) => [clamp(x, win.innerWidth - width), clamp(y, win.innerHeight - height)])
        .filter(point => !overlaps(point)).sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y));
      position = candidates[0] ?? preferred;
      coversCore = !candidates.length;
    }
  }
  host.style.zIndex = coversCore ? '2147483646' : '';
  host.style.left = position[0] + 'px';
  host.style.top = position[1] + 'px';
}

function tick(force = false) {
  if (keepMedia) {
    updateLiveSound();
    frames.update(background);
  }
  const before = activeView();
  live = native.snapshot();
  if (live && editor(doc.activeElement)) live.busy = true;
  const data = JSON.stringify(live);
  const now = Date.now();
  if (force || previous !== data || (live && now - publishedAt >= 800)) {
    previous = data;
    publishedAt = now;
    send(channels.state, live);
  }
  if (before !== activeView()) render();
  else if (live && host && !host.hidden) place();
}

function finishDigits(use) {
  clearTimeout(digitTimer);
  const number = Number(digits);
  digits = '';
  if (use && activeView()?.groups.some(group => group.cards.some(card => card.number === number))) command('use', { number });
}

function resetKeys() { holdingW = false; finishDigits(false); }

win.addEventListener('keydown', event => {
  if (!event.isTrusted || event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
      event.composedPath().some(editor)) return;
  if (event.code === 'KeyC' || event.code === 'KeyK') {
    if (event.shiftKey) return;
    if (!event.repeat) send(channels.command, { type: event.code === 'KeyC' ? 'switch' : 'mulligan' });
    if (view?.canSwitch) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    return;
  }
  const current = activeView();
  if (!current || !doc.hasFocus()) return;
  const { code } = event;
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(code)?.[1];
  const hasCards = current.groups.some(group => group.cards.length);
  if (code === 'KeyW' && hasCards) {
    if (!event.repeat) holdingW = true;
  } else if (code === 'KeyQ' && current.canPass) {
    if (!event.repeat) {
      // A peer may already be waiting while our own native choice just opened.
      // Publish this frame's state before the pass command on the same channel.
      tick();
      command('pass');
    }
  } else if (holdingW && digit !== undefined) {
    if (!event.repeat) {
      const labels = current.groups.flatMap(group => group.cards.map(card => String(card.number)));
      digits += digit;
      clearTimeout(digitTimer);
      const matches = labels.filter(label => label.startsWith(digits));
      if (matches.length === 0) finishDigits(false);
      else if (matches.length === 1 && matches[0] === digits) finishDigits(true);
      else digitTimer = setTimeout(() => finishDigits(true), 420);
    }
  } else return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
win.addEventListener('keyup', event => {
  if (!event.isTrusted || event.code !== 'KeyW') return;
  if (holdingW) finishDigits(true);
  holdingW = false;
}, true);
win.addEventListener('blur', resetKeys);
for (const type of ['mouseup', 'pointerup', 'touchend']) win.addEventListener(type, event => {
  if (event.isTrusted && event.target?.tagName === 'CANVAS') native.markGesture();
}, true);
win.addEventListener('resize', place);
win.addEventListener('message', event => {
  if (event.source !== win || event.origin !== win.location.origin) return;
  const { type, data } = event.data ?? {};
  if (type === channels.view) {
    finishDigits(false);
    view = data;
    render();
  }
  if (type === channels.action) {
    if (data?.type === 'rescan') { tick(true); return; }
    if (data?.type === 'live-media') {
      keepMedia = data.enabled === true;
      background = keepMedia && data.background === true;
      updateLiveSound();
      frames.update(background);
      return;
    }
    let result;
    try { result = native.action(data); } catch (_) { /* Native scene may have left between windows. */ }
    tick();
    if (result === 'choice') send(channels.result, data.revision);
  }
});

let timer = win.setInterval(tick, 100);
win.addEventListener('pagehide', () => {
  win.clearInterval(timer);
  native.dispose();
  keepMedia = false;
  frames.stop();
  restoreSound();
  resetKeys();
  view = live = null;
  render();
  send(channels.state, null);
});
win.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  previous = undefined;
  timer = win.setInterval(tick, 100);
  tick();
});
tick();
