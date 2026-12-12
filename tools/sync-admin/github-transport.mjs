import { execFile } from 'node:child_process';
import { networkInterfaces } from 'node:os';

const environmentProxy = () => ['https_proxy', 'HTTPS_PROXY', 'all_proxy', 'ALL_PROXY', 'http_proxy', 'HTTP_PROXY']
  .map(key => process.env[key]).find(Boolean);
const tunnel = /vpn|wireguard|wintun|(?:^|\W)(?:wg|tun|tap)\d*(?:$|\W)|tailscale|zerotier|clash|mihomo|sing-box|加速器/i;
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
const powershell = (script, env) => command('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
  { encoding: 'utf8', timeout: 10000, env }).then(value => value.trim());

export async function githubServiceNetwork(addresses) {
  if (environmentProxy()) return { publicNodes: false, fetch: systemFetch };
  try {
    const vpn = Object.entries(networkInterfaces()).some(([name, addresses]) => addresses?.length && tunnel.test(name));
    if (process.platform === 'win32') {
      const scan = windowsRoute.replace('$uri=[uri]$env:SGS_GITHUB_CHECK;', 'foreach($address in ($env:SGS_GITHUB_CHECK -split " ")){ $uri=[uri]$address;') + '}';
      const interfaces = "[Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object { " +
        "$_.OperationalStatus -eq 'Up' -and ($_.NetworkInterfaceType -in @('Ppp','Tunnel') -or " +
        "($_.Name+' '+$_.Description) -match 'vpn|wireguard|wintun|tailscale|clash|mihomo|sing-box|zerotier') } | ForEach-Object { 'managed' }";
      const configured = await powershell(scan + ';' + interfaces, { ...process.env, SGS_GITHUB_CHECK: addresses.join(' ') });
      return { publicNodes: !vpn && !configured, fetch: systemFetch };
    }
    return { publicNodes: !vpn, fetch };
  } catch { return { publicNodes: false, fetch: systemFetch }; }
}

async function systemFetch(url, options = {}) {
  const env = { ...process.env };
  if (environmentProxy()) env.HTTPS_PROXY = env.https_proxy || env.HTTPS_PROXY || env.all_proxy || env.ALL_PROXY || env.http_proxy || env.HTTP_PROXY;
  else if (process.platform === 'win32') {
    const route = await powershell(windowsRoute, { ...env, SGS_GITHUB_CHECK: url });
    if (route) env.HTTPS_PROXY = route;
    else return fetch(url, options);
  } else return fetch(url, options);
  const args = ['--silent', '--show-error', '--include', '--suppress-connect-headers', '--proto', '=https',
    '--max-time', '120', '--max-filesize', String(12 * 1024 * 1024), '--config', '-', '--url', url];
  // Pass authorization only to the GitHub API, via stdin, never a process argument.
  const headers = new Headers(options.headers);
  if (new URL(url).origin !== 'https://api.github.com') headers.delete('authorization');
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
