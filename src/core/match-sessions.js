import { ResourceScope } from './resources.js';
import { betaOrigin as destination } from '../shared/stats/config.js';
import { send } from '../shared/stats/transport.js';

// One verified consumer, one fixed service. Neither the login grant nor
// a general network capability is exposed to the plugin.
export function createMatchSessions(observeVerification, manager, win) {
  let current;
  return {
    open(parent) {
      if (current || parent.closed || typeof observeVerification !== 'function') return null;
      const scope = new ResourceScope();
      const dispose = parent.add(() => scope.dispose());
      const owner = current = { dispose };
      let verified = false;
      scope.add(() => { current = null; });
      return Object.freeze({
        scope, dispose, destination,
        post(request, signal) {
          if (scope.closed || signal.aborted || (request.route === 'submit' && !verified)) throw Error('inactive');
          return send(win, request, signal, destination);
        },
        pluginsReady: () => !scope.closed && manager()?.initializing === false,
        runnerEnabled: () => !scope.closed && manager()?.slots.get('shanhe-run')?.active === true,
        standaloneEnabled: () => !scope.closed && manager()?.slots.get('sgs-player-stats')?.active === true,
        observeVerification(listener) {
          if (scope.closed) return;
          return scope.add(observeVerification(({ state }) => {
            if (scope.closed) return;
            verified = state === 'verified';
            try { listener({ state: verified ? 'verified' : 'pending' }); }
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
