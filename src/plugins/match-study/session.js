import { classicFrame } from '../../shared/stats/client.js';
import { runMatchStats } from '../../shared/stats/runtime.js';
import { openJournal, resultsRevision, studyScope } from '../../shared/stats/store.js';
import { developmentDay } from '../../shared/stats/source.js';
import { observeStudy } from './observation.js';

const required = ['page', 'panel', 'account', 'storage', 'events', 'game', 'network', 'upload', 'input'];

// Before this guard, queued rows had already lost the source visibility bits.
// Keep old pending entries out of delivery and out of the new protocol. Their
// existing expiry and withdrawal path still apply. Never relabel on an upgrade.
export function guardedJournal(journal, recording) {
  return {
    close: () => journal.close(),
    async update(slot, edit) {
      const queued = recording?.queued(), added = [];
      const view = await journal.update(slot, state => {
        const held = new Map();
        if (state.permit?.toolbox === studyScope) for (const day of state.days) {
          if (!Array.isArray(day.aiQueue)) continue;
          const previous = day.aiQueue.filter(g => g?.projection !== 1);
          if (!previous.length) continue;
          if (developmentDay(day)) day.development = true;
          held.set(day, previous);
          day.aiQueue = day.aiQueue.filter(g => g?.projection === 1);
        }
        const save = edit && edit(state) !== false;
        if (state.permit?.toolbox === studyScope) for (const day of state.days) {
          if (!Array.isArray(day.aiQueue)) continue;
          for (const g of day.aiQueue) if (g.projection !== 1) {
            g.projection = 1;
            if (save) added.push(g.ref);
          }
          if (held.has(day)) {
            const previous = held.get(day);
            if (state.permit.shareBuild !== true)
              for (const g of previous) if (g && typeof g === 'object') delete g.client;
            day.aiQueue.push(...previous);
          }
        }
        return !!save;
      });
      for (const ref of added) queued?.(ref);
      // The journal's transaction has finished. Return a filtered snapshot
      // without mutating the journal, even with an in-memory storage adapter.
      if (view.permit?.toolbox !== studyScope) return view;
      return { ...view, days: view.days.map(d => !Array.isArray(d.aiQueue) ? d :
        { ...d, aiQueue: d.aiQueue.filter(g => g?.projection === 1) }) };
    },
  };
}

export function makeDelivery(recording, request) {
  if (request.route !== 'submit') return request;
  const body = request.body;
  if (request.ai) return { ...request, body: { ...body, projection: 1 } };
  if (body.notice !== resultsRevision || !body.battle || !body.shanhe || body.usage) return request;
  // Optional counters use only a normal result submission. No diagnostics on
  // feedback, withdrawal, training blocks or a different day's pending report.
  try {
    const diagnostics = recording.diagnostics(body.day);
    if (diagnostics) return { ...request, body: { ...body, diagnostics } };
  } catch { /* Diagnostics must not stop ordinary reporting. */ }
  return request;
}

// This plugin uses the same verified host session and shared stats runtime
// with private adapters. Neither the host nor other plugins are patched.
export function connectStudy(ctx, settingsPath, recording) {
  const granted = () => !ctx.scope.closed && required.every(k => ctx.permissions?.has(k) === true);
  let session;
  try {
    if (!ctx.openMatchSession || !classicFrame(ctx.window.location) || !granted()) return null;
    session = ctx.openMatchSession();
    if (!session) return null;
    const { scope, dispose, destination, post, pluginsReady, standaloneEnabled, observeVerification } = session;
    if (!destination || typeof post !== 'function' || typeof observeVerification !== 'function') throw Error('inactive');
    const runtime = {
      scope, pluginsReady, standaloneEnabled, observeVerification,
      study: true, recording, canInvite: () => ctx.permissions.has('notify'),
      window: ctx.window, document: ctx.document, native: ctx.native, game: ctx.game,
      core: { ...ctx.core, channel: ctx.core?.distribution === 'dev' ? 'dev' : 'standard' },
    };
    const stats = runMatchStats(runtime, {
      observe: observeStudy,
      storage: async win => guardedJournal(await openJournal(win), recording),
      checkFrame: loc => !scope.closed && ctx.permissions.has('upload') && classicFrame(loc),
      async transport(win, request, signal) {
        if (scope.closed || signal.aborted || !granted() || !classicFrame(win.location) ||
            (request.route === 'submit' && (!pluginsReady() || standaloneEnabled()))) throw Error('inactive');
        const receipt = request.ai ? recording.receipt(request.body.index === 0, request.body.ref) : null;
        try {
          const reply = await post(makeDelivery(recording, request), signal);
          if (!signal.aborted) receipt?.(true, reply.complete);
          return reply;
        } catch (error) {
          if (!signal.aborted) receipt?.(false);
          throw error;
        }
      },
    }, destination, settingsPath);
    session.onChange(stats.sync);
    return Object.freeze({ mount: container => granted() ? stats.mount(container) : () => {}, dispose });
  } catch {
    session?.dispose();
    return null;
  }
}
