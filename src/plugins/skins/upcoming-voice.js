import { ResourceScope } from '../../core/resources.js';
import { read } from '../../shared/safe-read.js';
import { DEATH_VOICE } from './cross-voice.js';

const TABLE = 'sys_h5_music';
const ROOT = 'https://web.sanguosha.com/220/h5_2/res/runtime/pc/voice/spell/';
const ids = (value, delimiter) => String(value ?? '').split(delimiter).map(Number).filter(n => Number.isSafeInteger(n) && n > 0);

// The game can silently substitute classic audio. Index only records that
// explicitly include this skin and this general, including shared skill IDs.
async function skinLines(game, skin, signal) {
  let config = game.getConfigData?.(TABLE);
  // Native indexing consumes the live array. The core has an intact copy.
  if (!(config?.root ?? config)?.heromusic?.length && game.loadConfigData) {
    config = await game.loadConfigData(TABLE, { signal });
  }
  if (signal.aborted) return [];
  const data = config?.root ?? config;
  if (!Array.isArray(data?.heromusic)) throw new Error('语音配置暂不可用');
  const fields = data.abbreviation?.field ?? data.abbreviation;
  const aliases = new Map((Array.isArray(fields) ? fields : []).filter(x => x?.Long && x.Short).map(x => [x.Long, x.Short]));
  const get = (row, key) => row?.[key] ?? row?.[aliases.get(key)];
  const general = Math.floor(skin / 100), lines = [];
  for (const row of data.heromusic) {
    if (!ids(get(row, 'skinID'), ';').includes(skin) || !ids(get(row, 'CardID'), ',').includes(general)) continue;
    const style = Number(get(row, 'SkinStyle')) || 0;
    const skills = Number(get(row, 'key')) === 1 ? [0] : ids(get(row, 'skillID'), ',');
    for (let i = 1; i <= 6; i++) {
      const clip = get(row, 'resources' + i);
      if (typeof clip === 'string' && /^[\w-]+(?:\/[\w-]+)*$/.test(clip)) lines.push({ skills, style, url: ROOT + clip + '.mp3' });
    }
  }
  return lines;
}

function voiceVolume(ctx, laya) {
  if (laya?.SoundManager?.muted || laya?.SoundManager?.soundMuted) return 0;
  const mobile = read(() => ctx.game.getClass('GameContext').IsLayaMobile);
  const get = key => read(() => laya.LocalStorage.getItem(key));
  const setting = (key, mobileKey) => (mobile ? get(mobileKey) : null) ?? get(key);
  if (setting('mainClose', 'mobileMainClose') === '1' || setting('generalClose', 'mobileOtherClose') === '1') return 0;
  const main = Number(setting('mainVol', 'mobileMainVol') ?? (mobile ? 70 : 100));
  const voice = Number(setting('generalVol', 'mobileOtherVol') ?? (mobile ? 70 : 60));
  return Math.min(100, main, voice) / 100;
}

// WebAudioSound tries to decode even an HTML 404 page and leaves Chrome
// with an unhandled rejection. Do not hand a missing URL to the decoder.
async function canPlay(ctx, url, signal, current) {
  const win = ctx.window;
  if (read(() => (win.Laya ?? win.laya).loader.getRes(url)?.loaded)) return true;
  const options = { credentials: 'omit', redirect: 'error', signal };
  let response;
  try {
    response = await win.fetch(url, { ...options, method: 'HEAD' });
  } catch { /* Some hosts only support GET. */ }
  if (signal.aborted || !current()) return false;
  if (!response || response.status === 405 || response.status === 501) {
    response = await win.fetch(url, { ...options, headers: { Range: 'bytes=0-15' } });
    await response.body?.cancel();
  }
  return response.ok && /^audio\/(mpeg|mp3)(?:\s*;|$)/i.test(response.headers.get('content-type'));
}

// Seat playback is synchronous. Resolve the selected skin ahead of time and
// let playCrossVoice/playCrossDeath use the original sound until each file is
// confirmed. The seat still decides whether, when and how loudly to play it.
export function bindUpcomingBattleVoice(ctx, choice, skinId, current) {
  const { target } = choice;
  if (choice.kind !== 'upcoming' || !target.isSelf || !Number.isSafeInteger(skinId) ||
      Math.floor(skinId / 100) !== target.id || skinId % 100 === 0) return;
  const account = read(() => ctx.native.account().id);
  const live = () => !ctx.scope.signal.aborted && target.seat.IsSelf !== false &&
    account === read(() => ctx.native.account().id) && current();
  if (!account || !live()) return;
  const checks = new ResourceScope();
  const tracks = new Map(), verified = new Set(), previous = new Map();
  const voice = choice.voice = {
    replaces(id) {
      return live() && Boolean(tracks.get(id)?.some(url => verified.has(url)));
    },
    next(id) {
      if (!live()) return;
      const urls = tracks.get(id)?.filter(url => verified.has(url));
      if (!urls?.length) return;
      const url = urls[(urls.indexOf(previous.get(id)) + 1) % urls.length];
      previous.set(id, url);
      return url;
    },
  };
  choice.disposeVoice = ctx.scope.add(() => {
    checks.dispose();
    if (choice.voice === voice) choice.voice = undefined;
    tracks.clear();
    verified.clear();
    previous.clear();
  });

  async function prepare() {
    const lines = await skinLines(ctx.game, skinId, checks.signal);
    if (checks.closed || !live()) return;
    const urls = new Set();
    for (const { skills, style, url } of lines) {
      // The local preview shows only the first form.
      if (style > 1 || !skills.length) continue;
      urls.add(url);
      for (const skill of skills) {
        const key = skill || DEATH_VOICE;
        if (!tracks.has(key)) tracks.set(key, []);
        const list = tracks.get(key);
        if (!list.includes(url)) list.push(url);
      }
    }
    const pending = urls.values();
    async function check() {
      for (const url of pending) {
        if (checks.closed || !live()) return;
        const ok = await canPlay(ctx, url, checks.signal, live).catch(() => false);
        if (checks.closed || !live()) return;
        if (ok) verified.add(url);
      }
    }
    await Promise.all([check(), check(), check()]);
  }
  checks.timeout(() => checks.dispose(), 15000);
  return prepare().catch(() => { /* Keep native playback when the table is unavailable. */ })
    .finally(() => checks.dispose());
}

// Read the same resolver as SkinInfoWindow without advancing a live skill
// or general's sound index. In a match the skill resolver randomizes the slot.
function nativeUrl(ctx, popup, skill, index) {
  const general = popup.generalinfo.ItemID, skin = popup.skinID, style = popup.JuexingNum;
  const soundIndex = { value: index, writable: true };
  if (skill) {
    if (ctx.game.isInGame?.()) return;
    const source = ctx.game.getClass('Skill').GetInstance(skill);
    if (source?.ID !== skill) return;
    return Object.create(source, { soundIndex }).getSkillSoundUrl(general, skin, false, 0, style);
  }
  const card = ctx.game.getClass('GeneralCard').GetInstance(general, false, null, false);
  return Object.create(card, {
    CardId: { value: general }, SkinId: { value: skin }, JuexingNum: { value: style }, soundIndex,
  }).DeadSoundUrl;
}

// Bind before showRightInfo builds the game's skill, derived skill and death
// buttons. createSkillButton captures this instance method by reference.
export function bindUpcomingVoice(ctx, popup, entry, session, current, notify) {
  const { skinId } = entry;
  if (typeof popup.playSkkillVoice !== 'function' || !Number.isSafeInteger(skinId) || skinId < 100) return;
  const laya = ctx.window.Laya ?? ctx.window.laya;
  let lines, active;
  const stop = () => { active?.dispose(); active = null; };
  session.add(stop);
  session.patch(popup, 'playSkkillVoice', original => function (event) {
    stop();
    const button = event.currentTarget;
    if (!current()) return;
    if (button.BoolFlag) {
      // The native effect and voice share a button ID. Its animation should
      // not consume the next line of dialogue.
      const counts = this.skillPlayNum, key = button.name, previous = counts[key];
      try { return original.call(this, event); }
      finally {
        if (previous === undefined) delete counts[key];
        else counts[key] = previous;
      }
    }
    const skill = Number(button.name);
    if (!Number.isSafeInteger(skill) || skill < 0) return;
    const playback = active = new ResourceScope();
    const live = () => !playback.closed && current() && popup.skinID === skinId && !button.destroyed;
    function finish(message) {
      const report = message && live();
      playback.dispose();
      if (report) notify(message);
    }
    const missing = () => finish('这条语音暂不可用。');
    const muted = () => finish('请先开启游戏声音和武将配音。');
    playback.timeout(missing, 30000);
    async function play() {
      if (!(voiceVolume(ctx, laya) > 0)) return muted();
      if (!lines) {
        const data = await skinLines(ctx.game, skinId, playback.signal);
        if (!live()) return finish();
        lines = data;
      }
      const style = popup.JuexingNum || (popup.skinData?.skinBaseVo?.IsManyStateDyskin ? popup.juexingState : 0);
      const rows = lines.filter(line => line.skills.includes(skill));
      // A provisional skin has no form switch. Let repeated clicks cycle
      // through all its own variants on the same native skill button.
      const selected = style ? rows.filter(line => line.style === style) : rows;
      const urls = [...new Set((selected.length ? selected : rows.filter(line => !line.style)).map(line => line.url))];
      if (!urls.length) return finish('暂无专属语音。');
      const counts = popup.skillPlayNum;
      const index = (counts[skill] ?? -1) + 1;
      const url = urls[index % urls.length];
      counts[skill] = index;
      if (!await canPlay(ctx, url, playback.signal, live)) return missing();
      if (!live()) return finish();
      const volume = voiceVolume(ctx, laya);
      if (!(volume > 0)) return muted();
      if (read(() => nativeUrl(ctx, popup, skill, index)) === url) {
        // Laya pools click events. The stock method only needs currentTarget.
        counts[skill] = index - 1;
        original.call(popup, { currentTarget: button });
      } else {
        // Missing VO or form-specific data can force the stock path to use
        // another skin. Hand the confirmed URL to the game's own mixer.
        popup.currentChanel = laya.SoundManager.playSound(url, 1);
        if (popup.currentChanel) popup.currentChanel.volume = volume;
      }
      const channel = popup.currentChanel;
      if (!channel) return missing();
      playback.add(() => {
        if (popup.currentChanel === channel) popup.currentChanel = null;
        if (!channel.isStopped) channel.stop();
      });
      function listen(target, event, handler) {
        if (!target?.on || !target.off) return;
        target.on(event, playback, handler);
        playback.add(() => target.off(event, playback, handler));
      }
      listen(channel, 'complete', () => finish());
      listen(channel, 'error', missing);
      listen(read(() => laya.loader.getRes(channel.url)), 'error', missing);
    }
    return play().catch(() => lines ? missing() : finish('语音配置读取失败，请稍后再试。'));
  });
}
