export { origin } from './config.js';

export function requireStatsDomain(value) {
  const url = new URL(value);
  // URL normalizes alternate IPv4 forms before checking the host.
  if (url.protocol !== 'https:' || value !== url.origin ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*$/i.test(url.hostname))
    throw Error('云端统计必须配置 HTTPS 域名');
  return value;
}
