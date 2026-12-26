import { findNativeListenerOwner } from '../../shared/native-manager.js';
import { CARDS, queryCards, validateCard } from '../../shared/privilege-cards.js';
import { feedbackRandomId, postFeedback } from '../feedback.js';
import { CORE_VERSION } from '../version.js';
import { EDITION } from '../distribution.js';

// Page-owned locks span plugin restarts and separate community packages.
// Never let an SDK argument become a manager name, URL, price or packet.
const sessions = new WeakMap();
const news = 'https://www.sanguosha.com/news';
const plain = /^[^\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ud800-\udfff]{1,300}$/u;

function stateFor(win) {
  if (!sessions.has(win)) sessions.set(win, { opened: new Set(), busy: false, last: new Map() });
  return sessions.get(win);
}

function welfareManager(game, proxy) {
  const type = game.getClass?.('WelfareManger');
  const valid = m => m && !m.destroyed && typeof m.SendClientPrivilegeInfoReq === 'function' &&
    typeof m.SendClientPrivilegeDataReq === 'function';
  if (valid(type)) return type;
  for (const key of ['instance', '_instance', 's_instance', 'Instance']) {
    const owner = type && Object.getOwnPropertyDescriptor(type, key)?.value;
    if (valid(owner)) return owner;
  }
  return findNativeListenerOwner(proxy, ['ClientPrivilegeInfoRep', 'ClientPrivilegeDataRep', 'ClientLotteryRep'], valid);
}

async function cards({ game, state, scope, account, confirm, live }, product) {
  const type = product === 'week' ? 2 : product === 'month' ? 3 : 0;
  if (product !== undefined && !type) return false;
  const id = account().id;
  const proxy = game.getServerProxy(), scene = game.getScene();
  const hall = () => {
    const name = scene?.SceneName || scene?.sceneName || scene?.name;
    return scene && scene === game.getScene() && !scene.destroyed && typeof name === 'string' &&
      /(?:^|.)HallScene$/.test(name) && !game.isReplay?.();
  };
  const same = () => live() && account().id === id && proxy === game.getServerProxy() &&
    hall() && game.isInGame() === false && !proxy.destroyed;
  if (!id || typeof proxy?.on !== 'function' || typeof proxy?.off !== 'function' || !same()) return false;
  const key = id + ':' + type;
  if (type && state.opened.has(key)) return false;
  const card = CARDS[type];
  const ok = type
    ? await confirm('确认打开直购', '游戏账号 ' + id + ' · ' + card.name + ' × 1',
      '商品报价 ' + card.price + '。请在游戏收银台核对币种和金额。\n核心将核对商品、报价和开通状态。\n旧卡可能无法激活、没有奖励或无法退款。\n仍需在游戏中确认付款。',
      '核对并打开直购')
    : await confirm('确认游戏操作', '游戏账号 ' + id + ' · 刷新特权卡状态',
      '向游戏查询旧周卡和旧月卡的报价及开通状态，不会购买。插件只知道查询是否完成。', '刷新状态');
  if (!ok || !same()) return false;
  const welfare = welfareManager(game, proxy);
  if (!welfare) return false;
  const { info, data } = await queryCards(proxy, welfare, scope.signal);
  if (!same() || welfare !== welfareManager(game, proxy) || data?.code !== 0 ||
      !Array.isArray(info?.cards) || !Array.isArray(data?.datas)) return false;
  if (!type) return true;
  // Accept exactly one matching offer and one matching state. Never choose
  // a different price, quantity or product if the offer changed in flight.
  if (info.cards.filter(c => c?.cardType === type).length !== 1 ||
      data.datas.filter(c => c?.type === type).length !== 1) return false;
  const checked = validateCard(type, info, data);
  const buyer = findNativeListenerOwner(proxy, ['ClientDirectPurchaseRep'],
    m => m && !m.destroyed && typeof m.WebDirectReq === 'function');
  if (!buyer || !same() || state.opened.has(key)) return false;
  state.opened.add(key);
  buyer.WebDirectReq(checked.id, 1);
  return true;
}

async function cue(win, scope, live) {
  const audio = new win.AudioContext();
  const release = scope.add(() => { void audio.close().catch(() => {}); });
  try {
    if (audio.state !== 'running' || !live()) { release(); return false; }
    const tone = audio.createOscillator(), gain = audio.createGain();
    tone.frequency.value = 660;
    gain.gain.value = 0.035;
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.12);
    tone.connect(gain).connect(audio.destination);
    tone.onended = release;
    tone.start();
    tone.stop(audio.currentTime + 0.13);
    return true;
  } catch { release(); return false; }
}

export function createControlledOperations({ context, scope, manifest, sha256, valid, account }) {
  return async (name, args, gesture) => {
    const live = () => valid() && gesture?.eligible?.() === true;
    if (!live() || !manifest.permissions.includes('panel') || !manifest.permissions.includes(name)) return false;
    const { window: win, game, ui } = context;
    if (name === 'input') return !args.length && ['pointer', 'non-pointer'].includes(gesture.activation) && gesture.activation;
    const state = stateFor(win);
    const now = Date.now();
    const interval = { actions: 2000, spend: 2000, network: 5000, upload: 30000, navigation: 1000, audio: 500 };
    if (!Object.prototype.hasOwnProperty.call(interval, name) || state.busy || now - (state.last.get(name) || 0) < interval[name]) return false;
    const confirm = async (title, subject, detail, button) => live() && await ui?.confirmPluginOperation?.({
      manifest, sha256, name, title, subject, detail, button, signal: scope.signal,
    }) === true && live();
    state.busy = true;
    try {
      state.last.set(name, now);
      switch (name) {
        case 'actions':
        case 'spend':
          if (!manifest.permissions.includes('actions') || args.length !== (name === 'spend' ? 1 : 0) ||
              (name === 'spend' && typeof args[0] !== 'string')) return false;
          return await cards({ game, state, scope, account, confirm, live }, args[0]);
        case 'audio': return !args.length && await cue(win, scope, live);
        case 'navigation':
          if (args.length || !await confirm('确认打开网页', '三国杀官方新闻', news, '打开官网') || !live()) return false;
          win.open(news, '_blank', 'noopener,noreferrer');
          return true;
        case 'network': {
          if (args.length) return false;
          const { status, body } = await postFeedback(win, scope, '');
          return live() && status === 200 && typeof body?.latest === 'string' &&
            /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(body.latest) && body.latest;
        }
        case 'upload': {
          if (!manifest.permissions.includes('network') || args.length !== 1 || typeof args[0] !== 'string' ||
              !plain.test(args[0]) || !args[0].trim()) return false;
          const message = '【隔离插件 ' + manifest.id + '】' + args[0].trim();
          const version = CORE_VERSION + '-' + EDITION;
          if (!await confirm('确认发送插件反馈', '工具箱反馈服务 · ' + version,
            '将发送以下全文、工具箱版本和随机编号。\n请勿提交密码、兑换码或个人资料。\n\n' + message, '提交这条反馈') || !live()) return false;
          const check = await postFeedback(win, scope, '');
          if (!live() || check.status !== 200 || check.body?.latest !== CORE_VERSION) return false;
          const { status, body } = await postFeedback(win, scope, '', { message, version, id: feedbackRandomId(win, 16) });
          return live() && status >= 200 && status < 300 && body?.ok === true;
        }
        default: return false;
      }
    } finally { state.busy = false; }
  };
}
