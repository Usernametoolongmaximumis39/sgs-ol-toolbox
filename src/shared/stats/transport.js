import { origin, requireStatsDomain } from './endpoint.js';

export async function send(win, request, stop, destination = origin) {
  requireStatsDomain(destination);
  if (!['submit', 'withdraw', 'feedback'].includes(request.route)) throw Error('route');
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (stop.aborted) throw Error('cancel');
  stop.addEventListener('abort', abort, { once: true });
  const timer = win.setTimeout(abort, 16000);
  try {
    const r = await win.fetch(destination + '/v1/' + request.route, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request.body),
    });
    const result = await r.json();
    if (!r.ok || result?.ok !== true) throw Error(result?.error || 'retry');
    if (
      (request.ai && (result?.recorded !== 1 || typeof result?.complete !== 'boolean')) ||
      (request.route === 'submit' && !Number.isSafeInteger(result?.recorded)) ||
      (request.route === 'withdraw' && !Number.isSafeInteger(result?.removed))
    )
      throw Error('reply');
    return result;
  } finally {
    win.clearTimeout(timer);
    stop.removeEventListener('abort', abort);
  }
}
