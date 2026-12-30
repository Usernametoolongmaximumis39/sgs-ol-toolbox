import { classicFrame } from './client.js';
import { betaOrigin as destination } from './config.js';
import { runMatchStats } from './runtime.js';
import { send } from './store.js';

const required = ['page', 'panel', 'account', 'storage', 'events', 'game', 'network', 'upload', 'input'];

// Plugin entry point. Only the host can lend a session. The consumer cannot
// supply a destination, inject packets, inspect the journal or submit a grant.
export function attachMatchStats(ctx) {
  const granted = () => !ctx.scope.closed && required.every(name => ctx.permissions?.has(name) === true);
  let session;
  try {
    if (!ctx.openMatchSession || !classicFrame(ctx.window.location) || !granted()) return null;
    session = ctx.openMatchSession();
    if (!session) return null;
    const { scope, dispose, pluginsReady, runnerEnabled, standaloneEnabled, observeVerification } = session;
    if (typeof observeVerification !== 'function') throw Error('verification unavailable');
    let verified = false;
    const runtime = {
      scope, pluginsReady, runnerEnabled, standaloneEnabled,
      window: ctx.window, document: ctx.document, native: ctx.native, game: ctx.game,
      core: { ...ctx.core, channel: 'standard' },
      observeVerification(listener) {
        return observeVerification(status => {
          verified = status.state === 'verified';
          listener(status);
        });
      },
    };
    const stats = runMatchStats(runtime, {
      // has() also checks freshness of the entire host permission snapshot.
      checkFrame: loc => !scope.closed && ctx.permissions.has('upload') && classicFrame(loc),
      transport(win, request, signal) {
        if (scope.closed || signal.aborted || !granted() || !classicFrame(win.location) ||
            (request.route === 'submit' && (!verified || !pluginsReady() || standaloneEnabled()))) {
          throw Error('inactive');
        }
        return send(win, request, signal, destination);
      },
    }, destination, '插件面板 → 云端统计');
    session.onChange(stats.sync);
    return Object.freeze({
      mount: container => granted() ? stats.mount(container) : () => {},
      dispose,
    });
  } catch {
    session?.dispose();
    return null;
  }
}
