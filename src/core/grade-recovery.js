import { createNativeGradeRecovery } from '../shared/native-grade.js';

// This retained skins release calls its own recovery function even on a newer core.
const STANDALONE_SKINS_RECOVERY = '25427f7e9ef28da6a562c90fad9c7acb59a78e62cab236c3f89ecafc2e60d435';

export function installNativeGradeRecovery(game, account, manager, sceneWatch, scope) {
  game.recoverNativeGrade = createNativeGradeRecovery({ game, native: { account } });
  scope.add(sceneWatch.watch(() => {
    if (manager.initializing) return;
    const skins = manager.slots.get('skins');
    if (skins?.scope && skins.module.manifest.version === '0.4.135' &&
        skins.record.active?.sha256 === STANDALONE_SKINS_RECOVERY) return;
    const scene = game.isInGame() ? game.getScene() : null;
    game.recoverNativeGrade(scene, scene && game.getSelfSeatUI());
  }, 500, true));
}
