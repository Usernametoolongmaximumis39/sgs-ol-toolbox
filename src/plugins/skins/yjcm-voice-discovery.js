export const yjcmVoiceRoot = 'https://web.sanguosha.com/x/pc/res/assets/runtime/voice/skin/';

const concurrency = 6;
const probeLimit = 256;
const probeTimeout = 4500;
const mp3Path = /^[\w-]+\/[\w-]+\.mp3$/;

export async function discoverYjcmVoices(win, data, signal, previous = data.probedVoices) {
  if (!data.voiceCandidates?.length) return data;
  const { voiceCandidates, voiceFiles } = data;
  const confirmed = new Set(previous);
  const alreadyVerified = new Set(data.probedVoices);
  const pending = voiceCandidates.filter(id => !confirmed.has(voiceFiles[id]));
  const attempted = new Set();
  const controller = new win.AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  signal.addEventListener('abort', abort, { once: true });
  const timeout = win.setTimeout(abort, probeTimeout);
  let next = 0;

  async function probe() {
    while (!controller.signal.aborted && next < Math.min(probeLimit, pending.length)) {
      const id = pending[next++], path = voiceFiles[id];
      attempted.add(id);
      if (!mp3Path.test(path ?? '')) continue;
      try {
        const response = await win.fetch(yjcmVoiceRoot + path, { method: 'HEAD', credentials: 'omit', redirect: 'error',
          cache: 'no-store', signal: controller.signal });
        if (response.ok && /^audio\/(?:mpeg|mp3)(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) confirmed.add(path);
      } catch { /* A transient error leaves this clip eligible for the next refresh. */ }
    }
  }

  try { await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, probe)); }
  finally {
    win.clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
  for (const id of voiceCandidates) if (confirmed.has(voiceFiles[id])) alreadyVerified.add(voiceFiles[id]);
  // Advance the unchecked paths first when a large release exceeds the time or request budget.
  const remaining = pending.filter(id => !confirmed.has(voiceFiles[id]));
  return { ...data, probedVoices: [...alreadyVerified], voiceCandidates: [
    ...remaining.filter(id => !attempted.has(id)), ...remaining.filter(id => attempted.has(id)),
  ] };
}
