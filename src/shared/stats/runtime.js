import { createClient } from './client.js';
import { offerResults } from './offer.js';
import { mountStats } from './panel.js';

// A session owns collection, leadership and delivery. A panel only owns a view.
export function runMatchStats(ctx, options, destination, settingsPath) {
  const client = createClient(ctx, options);
  offerResults(ctx, client, settingsPath, destination);
  let enabled;
  return {
    mount(container) {
      if (ctx.scope.closed) return () => {};
      return ctx.scope.add(mountStats(container, client, destination, ctx.study));
    },
    sync() {
      const next = [ctx.pluginsReady?.(), ctx.runnerEnabled?.(), ctx.standaloneEnabled?.()].join('/');
      if (next === enabled) return;
      enabled = next;
      void client.tick(true);
    },
  };
}
