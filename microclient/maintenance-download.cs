using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Net.NetworkInformation;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal static class MaintenanceDownload
{
    private sealed class GithubPolicy
    {
        public string Root { get; set; }
        public string[] Cdns { get; set; }
        public string[] Proxies { get; set; }
        public int RangeThreshold { get; set; }
        public int Parts { get; set; }
    }

    private static GithubPolicy LoadPolicy()
    {
        using (var stream = typeof(MaintenanceDownload).Assembly.GetManifestResourceStream("GithubPolicy.json"))
        using (var reader = new StreamReader(stream, Encoding.UTF8))
            return new JavaScriptSerializer().Deserialize<GithubPolicy>(reader.ReadToEnd());
    }

    private static readonly GithubPolicy Policy = LoadPolicy();
    private static readonly Uri Root = new Uri(Policy.Root);
    private const int MaxBytes = 12 * 1024 * 1024;
    private static int Parts { get { return Policy.Parts; } }
    private static readonly object HostLock = new object();
    private static ScriptHost host;

    internal static string EditionName(string edition)
    {
        if (string.Equals(edition, "full", StringComparison.OrdinalIgnoreCase)) return "full";
        if (string.Equals(edition, "lite", StringComparison.OrdinalIgnoreCase)) return "lite";
        throw new ArgumentException("浏览器支持 Full 和 Lite，请选择其中一个版本。");
    }

    internal static void ValidateScript(byte[] bytes)
    {
        if (bytes == null || bytes.Length == 0 || bytes.Length > MaxBytes)
            throw new InvalidDataException("浏览器脚本大小无效。");
        // Only complete header lines count. Markers embedded in HTML or JS do not.
        int length = Math.Min(65536, bytes.Length);
        if (length < bytes.Length)
            while (length > 0 && bytes[length - 1] != '\n') length--;
        using (var reader = new StringReader(new UTF8Encoding(false, true).GetString(bytes, 0, length)))
        {
            bool name = false, space = false;
            if (reader.ReadLine() == "// ==UserScript==")
            {
                string line;
                while ((line = reader.ReadLine()) != null && line.StartsWith("//", StringComparison.Ordinal))
                {
                    if (line == "// ==/UserScript==")
                    {
                        if (name && space) return;
                        break;
                    }
                    Match field = Regex.Match(line, @"^//[ \t]+@(name|namespace)(?:[ \t]+(.*))?$");
                    if (!field.Success) continue;
                    string value = field.Groups[2].Value.Trim();
                    if (field.Groups[1].Value == "name")
                    {
                        if (name || value != "三国杀OL工具箱") break;
                        name = true;
                    }
                    else
                    {
                        if (space || value != "sgs-ol-toolbox") break;
                        space = true;
                    }
                }
            }
        }
        throw new InvalidDataException("浏览器脚本的元数据与三国杀OL工具箱不符。");
    }

    private static string Digest(byte[] bytes)
    {
        using (SHA256 hash = SHA256.Create())
            return BitConverter.ToString(hash.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
    }

    private static void VerifyDigest(byte[] bytes, string expectedSha256)
    {
        if (expectedSha256 != null && !string.Equals(expectedSha256, Digest(bytes), StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("下载脚本与发布清单的 SHA-256 不符。");
    }

    private static string Contents(Uri original)
    {
        string[] path = original.AbsolutePath.TrimStart('/').Split(new[] { '/' }, 4);
        return "https://api.github.com/repos/" + path[0] + "/" + path[1] + "/contents/" + path[3] + "?ref=" + path[2];
    }

    private static IEnumerable<string> Nodes(Uri original)
    {
        string[] path = original.AbsolutePath.TrimStart('/').Split(new[] { '/' }, 4);
        yield return Contents(original);
        foreach (string cdn in Policy.Cdns)
            yield return cdn + "/gh/" + path[0] + "/" + path[1] + "@" + path[2] + "/" + path[3];
        foreach (string proxy in Policy.Proxies) yield return proxy + "/" + original.AbsoluteUri;
    }

    private static Uri EnvironmentProxy(Uri destination)
    {
        string bypass = Environment.GetEnvironmentVariable("NO_PROXY") ?? "";
        if (bypass.Split(',').Any(value => {
            string name = value.Trim().TrimStart('.');
            return name == "*" || name.Equals(destination.Host, StringComparison.OrdinalIgnoreCase) ||
                (name.Length > 0 && destination.Host.EndsWith("." + name, StringComparison.OrdinalIgnoreCase));
        })) return null;
        foreach (string key in new[] { "HTTPS_PROXY", "ALL_PROXY", "HTTP_PROXY" })
        {
            string setting = Environment.GetEnvironmentVariable(key);
            if (string.IsNullOrWhiteSpace(setting)) continue;
            return new Uri(setting.Contains("://") ? setting : "http://" + setting);
        }
        return null;
    }

    private static bool ManagedRoute(Uri destination)
    {
        try {
            var system = WebRequest.DefaultWebProxy;
            if ((system != null && !system.IsBypassed(destination)) || EnvironmentProxy(destination) != null) return true;
            return NetworkInterface.GetAllNetworkInterfaces().Any(n => n.OperationalStatus == OperationalStatus.Up &&
                (n.NetworkInterfaceType == NetworkInterfaceType.Tunnel || n.NetworkInterfaceType == NetworkInterfaceType.Ppp ||
                 Regex.IsMatch(n.Name + " " + n.Description, @"vpn|wireguard|wintun|\btun\d*\b|\btap\b|tailscale|zerotier|clash|mihomo|sing-box|netch|加速器|雷神|迅游|奇游|网易uu", RegexOptions.IgnoreCase)));
        } catch { return true; }
    }

    private static string ReleaseDigest(byte[] json, string name)
    {
        object current = new JavaScriptSerializer().DeserializeObject(Encoding.UTF8.GetString(json));
        foreach (string key in new[] { "editions", name, "sha256" })
        {
            var fields = current as IDictionary<string, object>;
            if (fields == null || !fields.TryGetValue(key, out current))
                throw new InvalidDataException("发布清单缺少脚本摘要。");
        }
        string digest = current as string;
        if (digest == null || !Regex.IsMatch(digest, @"\A[0-9a-fA-F]{64}\z"))
            throw new InvalidDataException("发布清单中的脚本摘要无效。");
        return digest;
    }

    internal static byte[] DownloadScript(string edition)
    {
        string name = EditionName(edition);
        var original = new Uri(Root, name + "/toolbox.user.js");
        var manifest = new Uri(Root, "release.json");
        string[] nodes = Nodes(original).ToArray();
        bool managed = ManagedRoute(original) || ManagedRoute(manifest) || nodes.Any(url => ManagedRoute(new Uri(url)));

        // The manifest is the trust root. Only GitHub can supply its hash,
        // including when the original script is the only reachable route.
        string digest;
        using (var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(18)))
        {
            string[] sources = managed ? new[] { manifest.AbsoluteUri } : new[] { Contents(manifest), manifest.AbsoluteUri };
            byte[] proof = Race(sources.Select(url => (Func<CancellationToken, byte[]>)(token =>
                Encoding.ASCII.GetBytes(ReleaseDigest(Fetch(url, token, false), name)))), deadline.Token);
            digest = Encoding.ASCII.GetString(proof);
        }
        if (!managed)
        {
            using (var nodesDeadline = new CancellationTokenSource(TimeSpan.FromSeconds(9)))
            {
                try { return ScriptRace(nodes, digest, nodesDeadline.Token); }
                catch (IOException) { }
                catch (OperationCanceledException) { }
            }
        }
        using (var originDeadline = new CancellationTokenSource(TimeSpan.FromSeconds(25)))
            return ScriptRace(new[] { original.AbsoluteUri }, digest, originDeadline.Token, !managed);
    }

    // The same download path can be exercised against independent loopback HTTP fixtures.
    internal static byte[] DownloadFrom(string[] urls, string expectedSha256)
    {
        using (var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(25)))
            return ScriptRace(urls, expectedSha256, deadline.Token);
    }

    private static byte[] ScriptRace(string[] urls, string expectedSha256, CancellationToken token, bool allowRanges = true)
    {
        if (expectedSha256 == null || !Regex.IsMatch(expectedSha256, @"\A[0-9a-fA-F]{64}\z"))
            throw new InvalidDataException("下载脚本缺少可信 SHA-256。");
        return Race(urls.Select(url => (Func<CancellationToken, byte[]>)(t => {
            byte[] bytes = Fetch(url, t, allowRanges, expectedSha256);
            ValidateScript(bytes);
            VerifyDigest(bytes, expectedSha256);
            return bytes;
        })), token);
    }

    private static byte[] Race(IEnumerable<Func<CancellationToken, byte[]>> routes, CancellationToken token)
    {
        var stop = CancellationTokenSource.CreateLinkedTokenSource(token);
        var tasks = routes.Select(route => Task.Factory.StartNew(() => route(stop.Token),
            CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default)).ToArray();
        try
        {
            var pending = tasks.ToList();
            Exception last = null;
            while (pending.Count > 0)
            {
                Task<byte[]> done = pending[Task.WaitAny(pending.ToArray(), token)];
                try { return done.GetAwaiter().GetResult(); }
                catch (Exception error) { last = error; }
                pending.Remove(done);
            }
            token.ThrowIfCancellationRequested();
            throw new IOException("所有下载地址均未返回有效文件。" + (last == null ? "" : " " + last.Message), last);
        }
        finally
        {
            stop.Cancel();
            // Losers may still be unwinding aborted sockets. Release the token after they exit.
            if (tasks.Length == 0) stop.Dispose();
            else Task.Factory.ContinueWhenAll(tasks, completed => {
                foreach (var task in completed) if (task.IsFaulted) GC.KeepAlive(task.Exception);
                stop.Dispose();
            });
        }
    }

    private static HttpWebRequest Request(string url)
    {
        ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072;
        var request = (HttpWebRequest)WebRequest.Create(url);
        if (request.RequestUri.IsLoopback) request.Proxy = null;
        else if (request.Proxy == null || request.Proxy.IsBypassed(request.RequestUri))
        {
            Uri proxy = EnvironmentProxy(request.RequestUri);
            if (proxy != null) {
                var selected = new WebProxy(proxy.GetComponents(UriComponents.SchemeAndServer, UriFormat.UriEscaped));
                if (!string.IsNullOrEmpty(proxy.UserInfo)) {
                    string[] fields = proxy.UserInfo.Split(new[] { ':' }, 2);
                    selected.Credentials = new NetworkCredential(Uri.UnescapeDataString(fields[0]),
                        fields.Length == 2 ? Uri.UnescapeDataString(fields[1]) : "");
                }
                request.Proxy = selected;
            }
        }
        request.UserAgent = "SGS-Toolbox-Installer";
        request.Accept = request.RequestUri.Host == "api.github.com" ? "application/vnd.github.raw+json" : "*/*";
        // Never follow an official URL to an unauthenticated third-party origin.
        request.AllowAutoRedirect = false;
        request.Timeout = request.ReadWriteTimeout = 12000;
        request.ServicePoint.ConnectionLimit = Math.Max(request.ServicePoint.ConnectionLimit, Parts + 2);
        return request;
    }

    private static HttpWebResponse Open(HttpWebRequest request)
    {
        try { return (HttpWebResponse)request.GetResponse(); }
        catch (WebException error)
        {
            if (error.Response != null) error.Response.Close();
            throw;
        }
    }

    private static bool CanFollow(Uri from, Uri to)
    {
        if (!string.IsNullOrEmpty(to.UserInfo)) return false;
        if (from.IsLoopback && to.IsLoopback)
            return from.Scheme == to.Scheme && from.Authority == to.Authority;
        if (to.Scheme != Uri.UriSchemeHttps || !to.IsDefaultPort) return false;
        if (to.Host == Root.Host || to.Host == "objects.githubusercontent.com" || to.Host == "release-assets.githubusercontent.com") return true;
        if (from.Host == Root.Host || from.Host == "api.github.com") return false;
        return Policy.Cdns.Concat(Policy.Proxies).Any(node => new Uri(node).Host == to.Host);
    }

    private static T ReadResponse<T>(string url, CancellationToken token, bool verifiedMirror,
        Action<HttpWebRequest> configure, Func<HttpWebRequest, HttpWebResponse, T> read)
    {
        for (int redirects = 0; redirects <= 4; redirects++)
        {
            token.ThrowIfCancellationRequested();
            var request = Request(url);
            if (configure != null) configure(request);
            using (token.Register(request.Abort))
            using (var response = Open(request))
            {
                int code = (int)response.StatusCode;
                if (code != 301 && code != 302 && code != 303 && code != 307 && code != 308)
                    return read(request, response);
                Uri next;
                string location = response.Headers["Location"];
                if (!verifiedMirror || string.IsNullOrWhiteSpace(location) ||
                    !Uri.TryCreate(request.RequestUri, location, out next) || !CanFollow(request.RequestUri, next))
                    throw new InvalidDataException("下载地址返回了不受支持的重定向。");
                url = next.AbsoluteUri;
            }
        }
        throw new InvalidDataException("下载地址重定向次数过多。");
    }

    private static byte[] Fetch(string url, CancellationToken token, bool allowRanges, string expectedSha256 = null)
    {
        var destination = new Uri(url);
        if (!destination.IsLoopback)
        {
            var system = WebRequest.DefaultWebProxy;
            Uri proxy = system != null && !system.IsBypassed(destination) ? system.GetProxy(destination) : EnvironmentProxy(destination);
            if (proxy != null && proxy.Scheme.StartsWith("socks", StringComparison.OrdinalIgnoreCase))
                return FetchWithSocks(destination, proxy, token);
        }
        int size = 0;
        string validator = null, finalUrl = url;
        byte[] full = ReadResponse<byte[]>(url, token, expectedSha256 != null, null, (request, response) => {
            if (response.StatusCode != HttpStatusCode.OK || response.ContentLength > MaxBytes)
                throw new InvalidDataException("下载响应状态或长度无效。");
            if (!allowRanges || response.ContentLength < Policy.RangeThreshold ||
                !string.Equals(response.Headers["Accept-Ranges"], "bytes", StringComparison.OrdinalIgnoreCase))
                return ReadSingle(response, token);
            size = (int)response.ContentLength;
            validator = response.Headers["ETag"];
            if (string.IsNullOrEmpty(validator) || validator.StartsWith("W/", StringComparison.OrdinalIgnoreCase))
                validator = response.Headers["Last-Modified"];
            // A moving main branch cannot safely be assembled from unversioned slices.
            if (string.IsNullOrEmpty(validator) && expectedSha256 == null) return ReadSingle(response, token);
            finalUrl = request.RequestUri.AbsoluteUri;
            request.Abort();
            return null;
        });
        if (full != null) return full;
        try
        {
            byte[] bytes = ReadRanges(finalUrl, size, validator, expectedSha256 != null, token);
            // Even plausible range headers can accompany a corrupt or mixed-version slice.
            ValidateScript(bytes);
            VerifyDigest(bytes, expectedSha256);
            return bytes;
        }
        catch (Exception)
        {
            token.ThrowIfCancellationRequested();
            return Fetch(url, token, false, expectedSha256);
        }
    }

    // HttpWebRequest on .NET Framework cannot speak SOCKS. The Windows curl
    // executable uses the selected proxy without changing machine-wide settings.
    private static byte[] FetchWithSocks(Uri destination, Uri proxy, CancellationToken token)
    {
        var info = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "curl.exe")) {
            UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true,
            Arguments = "--disable --fail --silent --max-time 25 --proto =https --header \"Accept: " +
                (destination.Host == "api.github.com" ? "application/vnd.github.raw+json" : "*/*") +
                "\" --url \"" + destination.AbsoluteUri + "\""
        };
        info.EnvironmentVariables["HTTPS_PROXY"] = proxy.AbsoluteUri;
        info.EnvironmentVariables["NO_PROXY"] = "";
        using (var child = Process.Start(info))
        using (token.Register(() => { try { child.Kill(); } catch (InvalidOperationException) { } }))
        using (var output = new MemoryStream())
        {
            try {
                var buffer = new byte[32768];
                int count;
                while ((count = child.StandardOutput.BaseStream.Read(buffer, 0, buffer.Length)) != 0) {
                    token.ThrowIfCancellationRequested();
                    if (output.Length + count > MaxBytes) throw new InvalidDataException("下载文件超过大小限制。");
                    output.Write(buffer, 0, count);
                }
                child.WaitForExit();
                if (child.ExitCode != 0) throw new IOException("通过已配置的 SOCKS 代理读取 GitHub 失败。");
                return output.ToArray();
            } finally { if (!child.HasExited) child.Kill(); }
        }
    }

    private static byte[] ReadSingle(HttpWebResponse response, CancellationToken token)
    {
        using (Stream stream = response.GetResponseStream())
        using (var output = new MemoryStream())
        {
            var buffer = new byte[32768];
            int count;
            while ((count = stream.Read(buffer, 0, buffer.Length)) > 0)
            {
                token.ThrowIfCancellationRequested();
                if (output.Length + count > MaxBytes) throw new InvalidDataException("下载文件超过大小限制。");
                output.Write(buffer, 0, count);
            }
            if (response.ContentLength >= 0 && output.Length != response.ContentLength)
                throw new EndOfStreamException("下载文件不完整。");
            return output.ToArray();
        }
    }

    private static byte[] ReadRanges(string url, int size, string validator, bool verifiedMirror, CancellationToken token)
    {
        var bytes = new byte[size];
        using (var stop = CancellationTokenSource.CreateLinkedTokenSource(token))
        {
            // Each worker writes a disjoint slice. Abort siblings on the first failed range.
            var chunks = Enumerable.Range(0, Parts).Select(n => Task.Factory.StartNew(() => {
                try
                {
                    int start = (int)((long)size * n / Parts);
                    int end = (int)((long)size * (n + 1) / Parts) - 1;
                    ReadPart(url, size, start, end, validator, bytes, verifiedMirror, stop.Token);
                }
                catch { stop.Cancel(); throw; }
            }, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default)).ToArray();
            Task.WaitAll(chunks);
        }
        return bytes;
    }

    private static bool SameValidator(string validator, HttpWebResponse response)
    {
        if (string.IsNullOrEmpty(validator)) return true;
        if (validator.StartsWith("\"", StringComparison.Ordinal))
            return response.Headers["ETag"] == null || response.Headers["ETag"] == validator;
        string modified = response.Headers["Last-Modified"];
        if (modified == null || modified == validator) return true;
        DateTimeOffset before, after;
        return DateTimeOffset.TryParse(validator, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out before)
            && DateTimeOffset.TryParse(modified, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out after)
            && before == after;
    }

    private static void ReadPart(string url, int size, int start, int end, string validator,
        byte[] bytes, bool verifiedMirror, CancellationToken token)
    {
        ReadResponse(url, token, verifiedMirror, request => {
            request.AddRange(start, end);
            if (!string.IsNullOrEmpty(validator)) request.Headers["If-Range"] = validator;
        }, (request, response) => {
            string range = string.Format(CultureInfo.InvariantCulture, "bytes {0}-{1}/{2}", start, end, size);
            if (response.StatusCode != HttpStatusCode.PartialContent || !SameValidator(validator, response) ||
                !string.Equals(response.Headers["Content-Range"], range, StringComparison.OrdinalIgnoreCase) ||
                (response.ContentLength >= 0 && response.ContentLength != end - start + 1))
                throw new InvalidDataException("服务器未返回请求的分片或版本已变化。");
            using (Stream stream = response.GetResponseStream())
            {
                int at = start;
                while (at <= end)
                {
                    token.ThrowIfCancellationRequested();
                    int count = stream.Read(bytes, at, Math.Min(32768, end - at + 1));
                    if (count == 0) throw new EndOfStreamException("下载分片不完整。");
                    at += count;
                }
                if (stream.ReadByte() >= 0) throw new InvalidDataException("下载分片超出请求范围。");
            }
            return true;
        });
    }

    internal static string HostScript(string edition, byte[] bytes)
    {
        string name = EditionName(edition);
        ValidateScript(bytes);
        lock (HostLock)
        {
            if (host == null) host = new ScriptHost();
            return host.Add(name, bytes);
        }
    }

    internal static void CloseHostedScripts()
    {
        lock (HostLock)
        {
            if (host != null) host.Dispose();
            host = null;
        }
    }

    private sealed class ScriptHost : IDisposable
    {
        private readonly TcpListener listener = new TcpListener(IPAddress.Loopback, 0);
        private readonly Dictionary<string, byte[]> scripts = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        private readonly HashSet<TcpClient> clients = new HashSet<TcpClient>();
        private readonly string authority;
        private bool closed;

        internal ScriptHost()
        {
            listener.Start(16);
            authority = "127.0.0.1:" + ((IPEndPoint)listener.LocalEndpoint).Port.ToString(CultureInfo.InvariantCulture);
            var accept = new Thread(Accept) { IsBackground = true };
            accept.Start();
        }

        internal string Add(string edition, byte[] bytes)
        {
            string suffix = "/sgs-toolbox-" + edition + ".user.js";
            lock (scripts)
            {
                foreach (var entry in scripts)
                    if (entry.Key.EndsWith(suffix, StringComparison.Ordinal) && bytes.SequenceEqual(entry.Value))
                        return "http://" + authority + entry.Key;
                string path = "/" + Guid.NewGuid().ToString("N") + suffix;
                scripts.Add(path, bytes);
                return "http://" + authority + path;
            }
        }

        private void Accept()
        {
            try
            {
                while (true)
                {
                    TcpClient client = listener.AcceptTcpClient();
                    lock (clients)
                    {
                        if (closed || clients.Count >= 16)
                        {
                            client.Close();
                            if (closed) return;
                            continue;
                        }
                        clients.Add(client);
                    }
                    ThreadPool.QueueUserWorkItem(unused => Serve(client));
                }
            }
            catch (SocketException) { }
            catch (ObjectDisposedException) { }
            catch (InvalidOperationException) { } // listener stopped before AcceptTcpClient
        }

        private static string[] ReadHeaders(NetworkStream stream)
        {
            byte[] buffer = new byte[8192];
            int used = 0;
            var deadline = Stopwatch.StartNew();
            while (used < buffer.Length && deadline.ElapsedMilliseconds < 4000)
            {
                int before = used;
                int count = stream.Read(buffer, used, buffer.Length - used);
                if (count == 0) break;
                used += count;
                for (int i = Math.Max(0, before - 3); i <= used - 4; i++)
                    if (buffer[i] == 13 && buffer[i + 1] == 10 && buffer[i + 2] == 13 && buffer[i + 3] == 10)
                        return Encoding.ASCII.GetString(buffer, 0, i).Split(new[] { "\r\n" }, StringSplitOptions.None);
            }
            return null;
        }

        private void Serve(TcpClient client)
        {
            try
            {
                client.ReceiveTimeout = client.SendTimeout = 4000;
                using (var stream = client.GetStream())
                {
                    string[] lines = ReadHeaders(stream);
                    if (lines == null) return;
                    string[] request = lines[0].Split(' ');
                    byte[] bytes = null;
                    string status = "400 Bad Request";
                    if (request.Length == 3 && (request[2] == "HTTP/1.1" || request[2] == "HTTP/1.0") &&
                        lines.Skip(1).Any(line => line.StartsWith("Host:", StringComparison.OrdinalIgnoreCase)
                            && line.Substring(5).Trim() == authority))
                    {
                        if (request[0] != "GET" && request[0] != "HEAD") status = "405 Method Not Allowed";
                        else lock (scripts) status = scripts.TryGetValue(request[1], out bytes) ? "200 OK" : "404 Not Found";
                    }
                    string headers = "HTTP/1.1 " + status + "\r\nConnection: close\r\nCache-Control: no-store\r\n" +
                        (bytes == null ? "" : "Content-Type: application/javascript; charset=utf-8\r\nX-Content-Type-Options: nosniff\r\n") +
                        (status == "405 Method Not Allowed" ? "Allow: GET, HEAD\r\n" : "") + "Content-Length: " +
                        (bytes == null ? 0 : bytes.Length).ToString(CultureInfo.InvariantCulture) + "\r\n\r\n";
                    byte[] head = Encoding.ASCII.GetBytes(headers);
                    stream.Write(head, 0, head.Length);
                    if (bytes != null && request[0] == "GET") stream.Write(bytes, 0, bytes.Length);
                }
            }
            catch (IOException) { }
            catch (SocketException) { }
            catch (ObjectDisposedException) { }
            catch (InvalidOperationException) { }
            finally
            {
                lock (clients) clients.Remove(client);
                client.Close();
            }
        }

        public void Dispose()
        {
            lock (clients)
            {
                closed = true;
                listener.Stop();
                foreach (var client in clients) client.Close();
            }
            lock (scripts) scripts.Clear();
        }
    }
}
