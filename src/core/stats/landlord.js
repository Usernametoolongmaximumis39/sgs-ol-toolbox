import { flag, packetHidden, seat } from './recorder-events.js';
import { isNativePokerTable } from '../../shared/poker-table-mode.js';

// src/dev-cli/scene.js exposes the active classic room's scene.Multiple or
// scene.multiple. Neither value establishes a bid or a bidding history.
const agrees = (values, expected) => values.every((v) => v == null || v === expected);
export function openingMultiplier(ctx, me, model) {
  if (!seat(me) || ![148, 149].includes(model)) return [];
  try {
    const game = ctx.game;
    const scene = game.getScene();
    if (
      !scene ||
      (scene.SceneName ?? scene.sceneName ?? scene.name) !== 'GameScene' ||
      !agrees([scene.SceneName, scene.sceneName], 'GameScene') ||
      isNativePokerTable(scene) ||
      packetHidden(scene) ||
      flag(scene.hidden) ||
      flag(scene.isHidden) ||
      flag(scene.IsViewer) ||
      flag(scene.IsReplay) ||
      flag(scene.IsReconnecting) ||
      flag(scene.isReconnecting) ||
      flag(scene.isNormalOver) ||
      flag(scene.gameManager?.IsGameOver) ||
      game.isInGame?.() === false ||
      game.isReplay?.(scene)
    )
      return [];
    const gc = game.getClass?.('GameContext');
    if (
      flag(gc?.IsViewer) ||
      flag(gc?.IsViewerOrReplay?.()) ||
      flag(gc?.IsDouDuZhu2023) ||
      flag(gc?.IsDouDiZhu2023)
    )
      return [];
    const rc = scene.startUI?.rc ?? scene.rc;
    const rule = rc?.TableSetting ?? rc?.tableSetting;
    const mode = gc?.GetModeVO?.();
    if (
      !agrees(
        [
          scene.ModeID,
          scene.modeId,
          scene.ModeId,
          scene.ModeType,
          rule?.ModeID,
          rule?.ModeId,
          rule?.Model,
          gc?.GetModeType?.(),
          mode?.Model,
          mode?.ModeID,
          mode?.ModeId,
        ],
        model
      ) ||
      !agrees(
        [
          scene.GroupID,
          scene.groupId,
          scene.SubModeID,
          rule?.GroupID,
          rule?.Section,
          gc?.GetGroupID?.(),
          mode?.Section,
        ],
        3
      )
    )
      return [];
    const upper = scene.Multiple,
      lower = scene.multiple;
    const value = upper ?? lower;
    if (!Number.isInteger(value) || value < 1 || value > 65535 || !agrees([upper, lower], value)) return [];
    return [[19, me, value]];
  } catch {
    // The current scene may have been torn down between property reads.
    return [];
  }
}
