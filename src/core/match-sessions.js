import { ResourceScope } from './resources.js';

// One optional consumer per toolbox window. Never forward the login grant,
// the plugin manager or a network capability to the consumer.
export function createMatchSessions(observeVerification, manager) {
  let current;
  return {
    open(parent) {
      if (current || parent.closed || typeof observeVerification !== 'function') return null;
      const scope = new ResourceScope();
      const dispose = parent.add(() => scope.dispose());
      const owner = current = { dispose };
      scope.add(() => { current = null; });
      return Object.freeze({
        scope, dispose,
        pluginsReady: () => !scope.closed && manager()?.initializing === false,
        runnerEnabled: () => !scope.closed && manager()?.slots.get('shanhe-run')?.active === true,
        standaloneEnabled: () => !scope.closed && manager()?.slots.get('sgs-player-stats')?.active === true,
        observeVerification(listener) {
          if (scope.closed) return;
          return scope.add(observeVerification(({ state }) => {
            if (scope.closed) return;
            try { listener({ state: state === 'verified' ? 'verified' : 'pending' }); }
            catch { dispose(); }
          }));
        },
        onChange(sync) { if (!scope.closed) owner.sync = sync; },
      });
    },
    sync() {
      const owner = current;
      try { owner?.sync?.(); } catch { owner.dispose(); }
    },
  };
}
