// A build label comes from the package, never from a game packet or URL.
// Copy only validated fields, including when reading an old browser journal.
export function clientBuild(value) {
  if (!value || !['beta', 'standard', 'android', 'dev'].includes(value.channel)) return;
  const version = value.version;
  if (typeof version !== 'string' || !/^(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2}$/.test(version)) return;
  return { version, channel: value.channel };
}

// A pre-guard development build might have shared the production journal.
// Daily totals cannot be separated reliably. Leave these days local and
// retain their withdrawal proofs, even if the optional labels are cleared.
export function developmentDay(day) {
  const dev = (item) => item?.client?.channel === 'dev';
  return day?.development === true || dev(day) ||
    [day?.queue, day?.aiQueue].some((q) => Array.isArray(q) && q.some(dev));
}

export function sourceFields(permit, value) {
  const client = permit?.shareBuild === true && clientBuild(value);
  return client ? { client } : {};
}
