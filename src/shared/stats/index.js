import { classicFrame } from './client.js';
import { runMatchStats } from './runtime.js';

const required = ['page', 'panel', 'account', 'storage', 'events', 'game', 'network', 'upload', 'input'];

// Plugin entry point. Only the host can lend a session. The consumer cannot
// supply a destination, inject packets, inspect the journal or submit a grant.
export function attachMatchStats(ctx, { settingsPath = '插件面板 → 云端统计', recording } = {}) {
  const granted = () => !ctx.scope.closed && required.every(name => ctx.permissions?.has(name) === true);
  let session;
  try {
    if (!ctx.openMatchSession || !classicFrame(ctx.window.location) || !granted()) return null;
    session = ctx.openMatchSession();
    if (!session) return null;
    const { scope, dispose, destination, post, pluginsReady, standaloneEnabled, observeVerification } = session;
    if (!destination || typeof post !== 'function' || typeof observeVerification !== 'function') throw Error('session unavailable');
    const runtime = {
      scope, pluginsReady, standaloneEnabled, observeVerification,
      study: true, recording, canInvite: () => ctx.permissions.has('notify'),
      window: ctx.window, document: ctx.document, native: ctx.native, game: ctx.game,
      core: { ...ctx.core, channel: ctx.core?.distribution === 'dev' ? 'dev' : 'standard' },
    };
    const stats = runMatchStats(runtime, {
      // has() also checks freshness of the entire host permission snapshot.
      checkFrame: loc => !scope.closed && ctx.permissions.has('upload') && classicFrame(loc),
      async transport(win, request, signal) {
        if (scope.closed || signal.aborted || !granted() || !classicFrame(win.location) ||
            (request.route === 'submit' && (!pluginsReady() || standaloneEnabled()))) {
          throw Error('inactive');
        }
        const receipt = request.ai ? recording?.receipt(request.body.index === 0) : null;
        try {
          const reply = await post(request, signal);
          if (!signal.aborted) receipt?.(true, reply.complete);
          return reply;
        } catch (error) {
          if (!signal.aborted) receipt?.(false);
          throw error;
        }
      },
    }, destination, settingsPath);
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
