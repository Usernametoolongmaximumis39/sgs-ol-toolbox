// The classic client publishes its configuration times in Beijing time.
export const beijing = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 19);

export function stamp(raw) {
  const match = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d))?$/.exec(raw);
  if (!match) return NaN;
  const [, y, m, d, h = '00', i = '00', s = '00'] = match;
  const text = y + '-' + m + '-' + d + 'T' + h + ':' + i + ':' + s;
  const ms = Date.parse(text + '+08:00');
  return Number.isFinite(ms) && beijing(ms) === text ? ms : NaN;
}

export function schedule(raw, now) {
  const range = /^(?:2;)?(\d{8}(?:T\d{6})?)[,; ](\d{8}(?:T\d{6})?)$/.exec(String(raw ?? '').trim());
  if (!range) return;
  const start = stamp(range[1]), end = stamp(range[2]);
  if (!(start > now && end >= start) || range[1] >= '20980101') return;
  return { start, end: /^(?:20301231|20351231|209[89])/.test(range[2]) ? null : end };
}
