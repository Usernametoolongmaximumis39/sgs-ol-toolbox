using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Security;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal static class MaintenanceCheck
{
    private const string AuditError = "SGS_TOOLBOX_GUI_ERROR\t";
    private const string BackupName = "sgs-toolbox-official.asar";
    private const string AppName = "app";

    internal static string Diagnose(string root)
    {
        var report = new StringBuilder();
        report.AppendLine("Windows 微端检测");
        try
        {
            string resources = FindResources(root);
            if (resources == null)
            {
                report.AppendLine("未能识别唯一的微端安装位置。请选择微端目录中的 SGSOL.exe 后重试。");
                report.AppendLine("微端脚本结论：结论不确定（未识别到唯一安装目录）");
                return report.ToString();
            }

            string executable = Path.Combine(Path.GetDirectoryName(resources), "SGSOL.exe");
            string app = Path.Combine(resources, AppName);
            bool running = IsClientRunning();
            report.AppendLine(running ? "微端进程：正在运行" : "微端进程：未运行");
            report.AppendLine(InstallerPackage.IsAdministrator
                ? "安装程序权限：管理员"
                : "安装程序权限：普通用户。写入受保护目录时可能需要管理员授权。");
            string executableVersion = ReadExecutableVersion(executable);
            report.AppendLine("SGSOL.exe 文件版本：" + (executableVersion ?? "无法读取"));

            if (!IsPlain(resources, true))
            {
                report.AppendLine("资源目录异常。请选择普通的 resources 目录后重试。");
                report.AppendLine("微端脚本结论：结论不确定（无法检查资源目录）");
                return report.ToString();
            }

            string asar = Path.Combine(resources, "app.asar");
            string backup = Path.Combine(resources, BackupName);
            bool hasOfficial = ReportItem(report, asar, "app.asar", false);
            bool hasBackup = ReportItem(report, backup, "官方备份", false);
            bool hasApp = ReportItem(report, app, "app 目录", true);
            bool hasStage = Exists(Path.Combine(resources, ".sgs-toolbox-stage"));
            bool hasRollback = Exists(Path.Combine(resources, ".sgs-toolbox-rollback"));
            if (hasStage || hasRollback)
                report.AppendLine("上次安装留下了" + (hasStage && hasRollback ? "暂存和回退目录" :
                    (hasStage ? "暂存目录" : "回退目录")) + "。请先检查其中的文件，再重新检测。");

            if (hasApp)
            {
                ReportInstalledVersion(report, app);
                string toolbox = Path.Combine(app, "sgs-toolbox");
                if (IsPlain(toolbox, true))
                {
                    ReportItem(report, Path.Combine(toolbox, "toolbox.js"), "随包核心", false);
                    ReportItem(report, Path.Combine(toolbox, "host.cjs"), "随包主进程组件", false);
                    ReportItem(report, Path.Combine(toolbox, "preload.cjs"), "随包游戏接入组件", false);
                }
                else
                {
                    report.AppendLine("随包组件目录：缺失或异常");
                }
            }
            if (hasApp && hasOfficial)
                report.AppendLine("安装状态冲突：app.asar 与 app 目录同时存在。");
            if (!hasApp && hasBackup)
                report.AppendLine("发现孤立的官方备份。");
            if (!hasOfficial && !hasBackup)
                report.AppendLine("恢复条件：缺少可读取的官方归档。请从官方渠道重新安装微端。");

            using (var package = new InstallerPackage(false))
            {
                string audit = running ? "完整性校验待执行。请完全退出微端（包括托盘）后重试。" : Audit(resources, package.Script);
                if (audit != null) report.AppendLine(audit);
                var scan = new ScriptScan(Path.GetDirectoryName(package.Script), audit == null);
                scan.Visit(resources);
                if (audit == null && scan.Clear)
                    report.AppendLine(hasApp ? "完整性校验通过。可以更新工具箱或从已核验的备份恢复官方微端。"
                        : "完整性校验通过。当前是官方微端，可以直接安装工具箱。");
                report.AppendLine(scan.Conclusion(audit));
            }
        }
        catch (Exception error)
        {
            if (!(error is IOException || error is UnauthorizedAccessException || error is SecurityException ||
                error is Win32Exception || error is InvalidOperationException || error is ArgumentException ||
                error is NotSupportedException || error is InvalidDataException || error is FormatException ||
                error is InvalidCastException || error is KeyNotFoundException))
                throw;
            // The report can be shared without exposing the selected path or account data.
            report.AppendLine("无法完成完整性校验。请检查安装程序文件及微端目录的读取权限后重试。");
            report.AppendLine("微端脚本结论：结论不确定（未能完成目录检查和完整性校验）");
        }
        return report.ToString();
    }

    internal static string FindResources(string root)
    {
        if (!string.IsNullOrWhiteSpace(root))
            return ResolveResources(root);
        string found = null;
        string[] defaultPaths = {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "SGSOL"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "SGSOL"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "SGSOL")
        };
        foreach (string candidate in defaultPaths)
        {
            string current = ResolveResources(candidate);
            if (current == null || string.Equals(current, found, StringComparison.OrdinalIgnoreCase)) continue;
            if (found != null) return null;
            found = current;
        }
        return found ?? ResolveResources(Environment.CurrentDirectory);
    }

    private static string ResolveResources(string input)
    {
        string selected = Path.GetFullPath(input.Trim().Trim('"')).TrimEnd('\\', '/');
        if (string.Equals(Path.GetFileName(selected), "SGSOL.exe", StringComparison.OrdinalIgnoreCase))
            selected = Path.GetDirectoryName(selected);
        if (!string.Equals(Path.GetFileName(selected), "resources", StringComparison.OrdinalIgnoreCase))
            selected = Path.Combine(selected, "resources");
        return Directory.Exists(selected) && File.Exists(Path.Combine(Path.GetDirectoryName(selected), "SGSOL.exe"))
            ? selected : null;
    }

    private static bool IsClientRunning()
    {
        Process[] processes = Process.GetProcessesByName("SGSOL");
        foreach (Process process in processes) process.Dispose();
        return processes.Length > 0;
    }

    private static string ReadExecutableVersion(string executable)
    {
        if (!IsPlain(executable, false)) return null;
        FileVersionInfo version = FileVersionInfo.GetVersionInfo(executable);
        return string.IsNullOrEmpty(version.FileVersion) ? null : new Version(version.FileMajorPart, version.FileMinorPart,
            version.FileBuildPart, version.FilePrivatePart).ToString();
    }

    private static void ReportInstalledVersion(StringBuilder report, string app)
    {
        string file = Path.Combine(app, "sgs-toolbox-install.json");
        if (!IsPlain(file, false))
        {
            report.AppendLine("安装记录：缺失或异常。该目录可能来自旧小抄或其他脚本。");
            return;
        }
        string record;
        using (var input = File.OpenRead(file))
        {
            if (input.Length > 2 * 1024 * 1024)
            {
                report.AppendLine("安装记录：大小异常");
                return;
            }
            using (var reader = new StreamReader(input, Encoding.UTF8))
                record = reader.ReadToEnd();
        }
        Match edition = Regex.Match(record, "\"edition\"\\s*:\\s*\"(lite|full|max)\"");
        Match version = Regex.Match(record, "\"version\"\\s*:\\s*\"([0-9]{1,5}\\.[0-9]{1,5}\\.[0-9]{1,5})\"");
        string versionLabel = version.Success ? version.Groups[1].Value : "未知";
        if (edition.Success) versionLabel += " " + edition.Groups[1].Value.ToUpperInvariant();
        report.AppendLine("安装记录中的核心版本：" + versionLabel);
    }

    private static bool ReportItem(StringBuilder report, string path, string label, bool directory)
    {
        FileAttributes? attributes = ReadAttributes(path);
        bool plain = IsPlain(attributes, directory);
        string status = plain ? "存在" : attributes.HasValue ? "类型异常或为链接" : "缺失";
        if (plain && !directory && new FileInfo(path).Length == 0)
            status = "空文件";
        report.AppendLine(label + "：" + status);
        return plain && status != "空文件";
    }

    private static bool Exists(string path) { return ReadAttributes(path).HasValue; }

    private static bool IsPlain(string path, bool directory) { return IsPlain(ReadAttributes(path), directory); }

    private static bool IsPlain(FileAttributes? attributes, bool directory)
    {
        return attributes.HasValue && (attributes.Value & FileAttributes.ReparsePoint) == 0 &&
            ((attributes.Value & FileAttributes.Directory) != 0) == directory;
    }

    private static FileAttributes? ReadAttributes(string path)
    {
        try { return File.GetAttributes(path); }
        catch (FileNotFoundException) { return null; }
        catch (DirectoryNotFoundException) { return null; }
    }

    // Only digests embedded in this installer can identify official files. The mutable
    // sgs-toolbox-install.json is never used as a source of trusted paths or hashes.
    private sealed class ScriptScan
    {
        private readonly Dictionary<string, HashSet<string>> files =
            new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
        private readonly HashSet<string> directories = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        private static readonly Regex LegacyName = new Regex(@"xc-ext|xiaochao|小抄|桌游助手|95chong",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        // The stargazing report links to gx.95chong.cn. Match the script fork host instead.
        private static readonly Regex LegacyContent = new Regex(@"s\.xiaochao|xiaochao\.org|xc-ext|三国杀小抄|\bxc\.95chong\.cn\b|桌游助手",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        private static readonly Regex TextScript = new Regex(@"\.(?:[cm]?js|html?|xhtml)$",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        private static readonly Regex OtherScript = new Regex(@"\.(?:asar(?:\.bak)?|zip|bat|cmd|ps1|vbs|wsf)$",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        private readonly bool verified;
        private readonly Stopwatch timer = new Stopwatch();
        private int entries;
        private long remainingBytes = 256L * 1024 * 1024;
        private string legacy, unknown, incomplete;

        internal bool Clear { get { return legacy == null && unknown == null && incomplete == null; } }

        internal ScriptScan(string packageDirectory, bool auditPassed)
        {
            verified = auditPassed;
            var json = new JavaScriptSerializer { MaxJsonLength = 8 * 1024 * 1024 };
            object official = json.DeserializeObject(File.ReadAllText(Path.Combine(packageDirectory, "official-windows.json")));
            var set = official as Dictionary<string, object>;
            object[] variants = official as object[];
            if (set != null)
            {
                AddFiles("app/", Items(set, "sharedFiles"));
                variants = set.ContainsKey("variants") ? Items(set, "variants") : new object[] { set };
            }
            if (variants == null || variants.Length == 0) throw new InvalidDataException("缺少官方文件清单。");
            foreach (Dictionary<string, object> variant in variants)
            {
                AddFiles("app/", Items(variant, "files"));
                AddFiles("", Items(variant, "resources"));
            }
            foreach (Dictionary<string, object> version in (object[])json.DeserializeObject(
                File.ReadAllText(Path.Combine(packageDirectory, "approved-payloads.json"))))
            {
                AddPayload(version, "toolbox.js", "toolboxSha256");
                AddPayload(version, "host.cjs", "hostSha256");
                AddPayload(version, "preload.cjs", "preloadSha256");
                AddPayload(version, "content-pack.json", "contentIndexSha256");
                AddPayload(version, "content-pack.bin", "contentPackSha256");
            }
            AddFile("app/sgs-toolbox-install.json", null);
            AddFile("app.asar", null);
            AddFile(BackupName, null);
        }

        private static object[] Items(Dictionary<string, object> record, string key)
        {
            object value;
            return record.TryGetValue(key, out value) ? (object[])value : new object[0];
        }

        private void AddFiles(string prefix, object[] rows)
        {
            foreach (Dictionary<string, object> row in rows)
                AddFile(prefix + (string)row["path"], (string)row["sha256"]);
        }

        private void AddPayload(Dictionary<string, object> version, string filename, string field)
        {
            object digest;
            if (version.TryGetValue(field, out digest)) AddFile("app/sgs-toolbox/" + filename, (string)digest);
        }

        private void AddFile(string relative, string digest)
        {
            HashSet<string> digests;
            if (!files.TryGetValue(relative, out digests))
            {
                digests = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                files.Add(relative, digests);
                for (int cut = relative.LastIndexOf('/'); cut >= 0; cut = relative.LastIndexOf('/'))
                {
                    relative = relative.Substring(0, cut);
                    if (!directories.Add(relative)) break;
                }
            }
            if (digest != null) digests.Add(digest);
        }

        private static bool ReadFailure(Exception ex)
        {
            return ex is IOException || ex is UnauthorizedAccessException || ex is SecurityException;
        }

        internal void Visit(string resources)
        {
            var pending = new Stack<string>();
            pending.Push("");
            timer.Start();
            while (pending.Count > 0 && legacy == null)
            {
                string parent = pending.Pop();
                try
                {
                    foreach (string path in Directory.EnumerateFileSystemEntries(Path.Combine(resources, parent)))
                    {
                        if (++entries > 50000 || timer.ElapsedMilliseconds > 30000)
                        {
                            incomplete = "目录检查达到数量或时间上限";
                            return;
                        }
                        string name = Path.GetFileName(path);
                        string relative = parent.Length == 0 ? name : parent + "/" + name;
                        if (LegacyName.IsMatch(name)) { legacy = Label(relative); return; }
                        try { Inspect(path, relative, pending); }
                        catch (Exception ex)
                        {
                            if (!ReadFailure(ex)) throw;
                            incomplete = "有文件无法读取";
                        }
                        if (legacy != null) return;
                    }
                }
                catch (Exception ex)
                {
                    if (!ReadFailure(ex)) throw;
                    incomplete = "有目录无法读取";
                }
            }
        }

        private void Inspect(string path, string relative, Stack<string> pending)
        {
            FileAttributes attributes = File.GetAttributes(path);
            if ((attributes & FileAttributes.ReparsePoint) != 0)
            {
                incomplete = "发现未跟随的文件或目录链接";
                return;
            }

            // Staged/rollback trees can contain ordinary official files. Their presence
            // blocks the audit, but an explicit legacy signature there still matters.
            string lookup = relative;
            int slash = relative.IndexOf('/');
            string top = slash < 0 ? relative : relative.Substring(0, slash);
            bool staged = top.Equals(".sgs-toolbox-stage", StringComparison.OrdinalIgnoreCase) ||
                          top.Equals(".sgs-toolbox-rollback", StringComparison.OrdinalIgnoreCase);
            if (staged) lookup = "app" + relative.Substring(top.Length);
            if ((attributes & FileAttributes.Directory) != 0)
            {
                if (!directories.Contains(lookup) && unknown == null) unknown = Label(relative);
                pending.Push(relative);
                return;
            }
            bool text = TextScript.IsMatch(relative);
            HashSet<string> digests;
            bool knownPath = files.TryGetValue(lookup, out digests);
            if (!knownPath && (text || OtherScript.IsMatch(relative) || lookup.StartsWith("app/", StringComparison.OrdinalIgnoreCase)))
                if (unknown == null) unknown = Label(relative);
            if (!text) return;
            // The native audit verifies every file under app. Outside app it checks only
            // its variant's manifest, so even other known paths need hash verification.
            if (verified && !staged && knownPath && lookup.StartsWith("app/", StringComparison.OrdinalIgnoreCase)) return;
            using (var input = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                if (input.Length > remainingBytes || input.Length > 64L * 1024 * 1024)
                {
                    incomplete = "部分脚本超过读取上限";
                    return;
                }
                remainingBytes -= input.Length;
                if (knownPath && digests.Count > 0)
                {
                    using (var hash = SHA256.Create())
                        if (digests.Contains(BitConverter.ToString(hash.ComputeHash(input)).Replace("-", ""))) return;
                    // An unused official variant can list this path even if the current
                    // variant's audit ignores it. Only an exact digest vouches for it.
                    if (!lookup.StartsWith("app/", StringComparison.OrdinalIgnoreCase) && unknown == null)
                        unknown = Label(relative);
                    input.Position = 0;
                }
                using (var reader = new StreamReader(input, Encoding.UTF8, true, 8192, true))
                {
                    var buffer = new char[8192];
                    string tail = "";
                    int count;
                    while ((count = reader.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        if (timer.ElapsedMilliseconds > 30000) { incomplete = "脚本读取超时"; return; }
                        string block = tail + new string(buffer, 0, count);
                        Match match = LegacyContent.Match(block);
                        if (match.Success) { legacy = Label(relative) + " 含 " + match.Value; return; }
                        tail = block.Substring(Math.Max(0, block.Length - 16));
                    }
                }
            }
        }

        private static string Label(string relative)
        {
            relative = Regex.Replace(relative, @"[\p{C}\p{Zl}\p{Zp}]", "");
            return relative.Length <= 100 ? relative : "…" + relative.Substring(relative.Length - 99);
        }

        internal string Conclusion(string audit)
        {
            const string prefix = "微端脚本结论：";
            if (legacy != null) return prefix + "检测到明确的小抄脚本（" + legacy + "）";
            if (unknown != null) return prefix + "检测到未知脚本，需核对（" + unknown + "）";
            if (audit != null && (audit.StartsWith("发现未知", StringComparison.Ordinal) ||
                audit.StartsWith("已安装的工具箱文件缺失或", StringComparison.Ordinal) ||
                audit.StartsWith("官方外置资源缺失或", StringComparison.Ordinal)))
                return prefix + "检测到未知脚本，需核对（发现未核验的文件或目录）";
            if (incomplete != null || audit != null)
                return prefix + "结论不确定（" + (incomplete ?? audit.Split('。')[0]) + "）";
            return prefix + "未发现未知脚本（已通过完整性校验）";
        }
    }

    private static string Audit(string resources, string script)
    {
        string powershell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
        var start = new ProcessStartInfo(powershell,
            "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + script + "\" -Action Audit -Gui")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8
        };
        start.EnvironmentVariables["SGS_TOOLBOX_RESOURCES"] = resources;
        using (Process audit = Process.Start(start))
        {
            if (audit == null) return "无法启动微端完整性校验。请重新下载安装程序后重试。";
            Task<string> output = audit.StandardOutput.ReadToEndAsync();
            Task<string> errors = audit.StandardError.ReadToEndAsync();
            if (!audit.WaitForExit(180000))
            {
                try { audit.Kill(); } catch (InvalidOperationException) { }
                audit.WaitForExit(5000);
                return "完整性校验超时。请关闭占用微端文件的程序后重试。";
            }
            Task.WaitAll(output, errors);
            if (audit.ExitCode == 0) return null;
            foreach (string line in output.Result.Split('\n'))
                if (line.StartsWith(AuditError, StringComparison.Ordinal))
                    return ExplainAuditFailure(line.Substring(AuditError.Length));
            return ExplainAuditFailure("");
        }
    }

    private static string ExplainAuditFailure(string message)
    {
        if (message.StartsWith("三国杀微端仍在运行", StringComparison.Ordinal))
            return "完整性校验待执行。请完全退出微端（包括托盘）后重试。";
        if (message.StartsWith("存在上次安装", StringComparison.Ordinal))
            return "完整性校验受阻。请先检查残留的暂存或回退目录，再重试。";
        if (message.StartsWith("官方 app.asar 不属于", StringComparison.Ordinal))
            return "官方归档未通过校验。可能缺失、已修改或来自当前安装器不支持的版本。请从官方渠道重新安装适用版本。";
        if (message.StartsWith("官方资源已修改或缺失", StringComparison.Ordinal))
            return "官方外置资源缺失或已修改。请从官方渠道修复或重新安装微端。";
        if (message.StartsWith("同时存在 app.asar", StringComparison.Ordinal) ||
            message.StartsWith("存在孤立的官方备份", StringComparison.Ordinal))
            return "完整性校验未通过。建议先检查官方备份，再通过「恢复官方微端」处理冲突。";
        if (message.StartsWith("发现未知", StringComparison.Ordinal) ||
            message.StartsWith("必须先删除旧小抄", StringComparison.Ordinal) ||
            message.StartsWith("不支持链接形式", StringComparison.Ordinal))
            return "发现未知脚本、资源或链接。建议先核对原有脚本，必要时从官方渠道重新安装。";
        if (message.StartsWith("文件缺失或已修改", StringComparison.Ordinal))
            return "已安装的工具箱文件缺失或发生修改。请检查官方备份，再从维护程序恢复或重新安装工具箱。";
        if (message.StartsWith("已安装", StringComparison.Ordinal) ||
            message.StartsWith("无法识别已安装", StringComparison.Ordinal))
            return "当前安装器无法核验已安装的工具箱版本。请使用与该版本对应或更新的安装器重新检测。";
        return "完整性校验未通过。请核对目录读取权限、安装来源和残留文件。";
    }
}
