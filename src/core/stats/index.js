import { ResourceScope } from '../resources.js';
import { createPluginNative } from '../plugin-native.js';
import { classicFrame } from '../../shared/stats/client.js';
import { send } from '../../shared/stats/transport.js';
import { runMatchStats } from '../../shared/stats/runtime.js';

// The embedded distribution retains its own guarded lifetime and endpoint.
export function startCoreStats(context) {
  if (context.core?.channel === 'dev' || context.scope.closed || !classicFrame(context.window.location)) return null;
  const scope = new ResourceScope();
  const dispose = context.scope.add(() => scope.dispose());
  try {
    const ctx = { ...context, scope };
    ctx.native = createPluginNative(ctx);
    return runMatchStats(ctx, { transport: send });
  } catch {
    dispose();
    return null;
  }
}
