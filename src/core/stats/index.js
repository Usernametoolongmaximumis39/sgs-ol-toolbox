import { ResourceScope } from '../resources.js';
import { createPluginNative } from '../plugin-native.js';
import { classicFrame, createClient } from './client.js';
import { offerResults } from './offer.js';
import { mountStats } from './panel.js';

// The reporter belongs to the guarded toolbox session. The settings page
// only owns its view. No reporting capability is passed to plugins.
export function startCoreStats(context) {
  // Development and local rehearsal must not open the player's journal or contact production.
  if (context.core?.channel === 'dev' || context.scope.closed || !classicFrame(context.window.location)) return null;
  const scope = new ResourceScope();
  const dispose = context.scope.add(() => scope.dispose());
  try {
    const ctx = { ...context, scope };
    ctx.native = createPluginNative(ctx);
    const client = createClient(ctx);
    offerResults(ctx, client);
    let enabled;
    return {
      mount: (container) => scope.add(mountStats(container, client)),
      sync() {
        const next = [ctx.pluginsReady?.(), ctx.runnerEnabled(), ctx.standaloneEnabled?.()].join('/');
        if (next === enabled) return;
        enabled = next;
        void client.tick(true);
      },
    };
  } catch {
    dispose();
    return null;
  }
}
