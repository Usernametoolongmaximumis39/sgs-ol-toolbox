import { execFile } from 'node:child_process';

const environmentProxy = () => ['https_proxy', 'HTTPS_PROXY', 'all_proxy', 'ALL_PROXY', 'http_proxy', 'HTTP_PROXY']
  .map(key => process.env[key]).find(Boolean);
const windowsRoute = '[Console]::OutputEncoding=[Text.Encoding]::UTF8; $uri=[uri]$env:SGS_GITHUB_CHECK; ' +
  '$proxy=[Net.WebRequest]::GetSystemWebProxy(); if (!$proxy.IsBypassed($uri)){ $proxy.GetProxy($uri).AbsoluteUri }';
function command(exe, args, options, input) {
  return new Promise((resolve, reject) => {
    const child = execFile(exe, args, { windowsHide: true, ...options }, (error, stdout) => {
      if (error) reject(new Error('GitHub 系统线路请求失败', { cause: error }));
      else resolve(stdout);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
const powershell = (script, env, signal) => command('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
  { encoding: 'utf8', timeout: 10000, env, signal }).then(value => value.trim());

export function githubServiceNetwork() {
  // No proxy or PAC lookup on the critical path. A VPN is an OS route, not a
  // reason to disable independent public hosts or edit machine-wide settings.
  if (process.platform !== 'win32' && !environmentProxy()) return { publicNodes: true, fetch };
  return { publicNodes: true, fetch: systemFetch, directFetch: (url, options) => systemFetch(url, options, true) };
}

async function systemFetch(url, options = {}, direct = false) {
  const headers = new Headers(options.headers);
  const address = new URL(url);
  if (address.protocol !== 'https:' || address.username || address.password || headers.has('cookie') ||
      headers.has('proxy-authorization') || (headers.has('authorization') && (direct || address.origin !== 'https://api.github.com')))
    throw Error('不允许转发非公开下载请求');
  const env = { ...process.env };
  if (direct) env.NO_PROXY = env.no_proxy = '*';
  else if (environmentProxy()) env.HTTPS_PROXY = environmentProxy();
  else if (process.platform === 'win32') {
    const route = await powershell(windowsRoute, { ...env, SGS_GITHUB_CHECK: url }, options.signal);
    if (route) env.HTTPS_PROXY = route;
    else return fetch(url, options);
  } else return fetch(url, options);
  const args = ['--disable', ...(direct ? ['--noproxy', '*'] : []),
    '--silent', '--show-error', '--include', '--suppress-connect-headers', '--proto', '=https',
    '--max-time', '120', '--max-filesize', String(12 * 1024 * 1024), '--config', '-', '--url', url];
  // Pass authorization only to the GitHub API, via stdin, never a process argument.
  const config = [...headers].map(([key, value]) => 'header = "' + (key + ': ' + value).replace(/["\\]/g, '\\$&') + '"').join('\n');
  const data = await command(process.platform === 'win32' ? 'curl.exe' : 'curl', args,
    { env, signal: options.signal, encoding: 'buffer', maxBuffer: 13 * 1024 * 1024 }, config);
  let start = 0, end, status, fields;
  do {
    end = data.indexOf('\r\n\r\n', start);
    if (end < 0 || end - start > 65536) throw Error('无效的 HTTP 响应');
    const [line, ...rest] = data.subarray(start, end).toString('latin1').split('\r\n');
    status = Number(/^HTTP\/[\d.]+\s+(\d{3})/.exec(line)?.[1]);
    fields = rest; start = end + 4;
  } while (status >= 100 && status < 200);
  const responseHeaders = new Headers();
  for (const field of fields) {
    const colon = field.indexOf(':');
    if (colon > 0) responseHeaders.append(field.slice(0, colon), field.slice(colon + 1).trim());
  }
  return new Response([204, 205, 304].includes(status) ? null : data.subarray(start), { status, headers: responseHeaders });
}
