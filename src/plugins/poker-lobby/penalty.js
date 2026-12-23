import { read } from '../../shared/safe-read.js';
import { POKER_MODE } from './poker-room.js';

// The shared scene may still have a different mode selected.
export function pokerPenalty(scene) {
  const seconds = read(() => {
    const team = scene.tmManager;
    return team?.GetPunishLeftTime?.(POKER_MODE, scene.ttManager?.CurrentTTType ?? 0)
      ?? (scene.selectedVO?.ModeID === POKER_MODE ? team?.PunishLeftTime : undefined);
  });
  if (!Number.isSafeInteger(seconds) || seconds <= 0 || seconds > 0xffffffff) return '';
  const pad = n => String(Math.floor(n)).padStart(2, '0');
  return '禁赛时间：' + pad(seconds / 3600) + '小时' + pad(seconds / 60 % 60) + '分钟' + pad(seconds % 60) + '秒';
}

export function mountPokerPenalty(scope, scene, Laya, active, actions) {
  let title, time, stock, originalAlpha;
  function restore() {
    if (stock && !stock.destroyed && stock.alpha === 0) stock.alpha = originalAlpha;
    stock = null;
  }
  function label(color) {
    const text = scene.addChild(new Laya.Text());
    Object.assign(text, { color, fontSize: 12, stroke: 2, strokeColor: '#20170d', mouseEnabled: false, wordWrap: false });
    scope.add(() => { if (!text.destroyed) text.destroy(); });
    return text;
  }
  function refresh() {
    if (!active()) return;
    if (stock !== scene.punishTImeTxt) {
      restore();
      stock = scene.punishTImeTxt;
      originalAlpha = stock?.alpha;
    }
    if (stock && !stock.destroyed) stock.alpha = 0;
    const button = scene.startBtn;
    const message = !scene.hasReputationPunish && button.visible !== false && !scene.matchSuccess
      && ['idle', 'failed', 'entered'].includes(actions.automaticPhase) && pokerPenalty(scene);
    if (!message) {
      if (title) title.visible = time.visible = false;
      return;
    }
    if (!title) {
      title = label('#E4D5A0');
      title.text = '禁赛时间：';
      time = label('#47FF43');
    }
    title.visible = time.visible = true;
    time.text = message.slice(title.text.length);
    const x = Math.round(button.x + (button.width - title.textWidth - time.textWidth) / 2);
    const y = button.y + (scene.punishGap ?? 74);
    title.pos(x, y);
    time.pos(x + title.textWidth, y);
  }
  scope.add(restore);
  refresh();
  scope.interval(refresh, 500);
}
