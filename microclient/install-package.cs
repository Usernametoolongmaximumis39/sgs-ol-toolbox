using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;

internal sealed class InstallerPackage : IDisposable
{
    private const string PackageResource = "InstallerPackage.zip";
    private const string MaintenanceResource = "InstallerMaintenance.exe";
    private static readonly Assembly InstallerAssembly = typeof(InstallerPackage).Assembly;
    private readonly List<string> extracted = new List<string>();
    private readonly string directory;

    internal static bool IsMaintenance
    {
        get { using (var archive = OpenArchive()) return archive.GetEntry("payload.json") == null; }
    }

    private static string BrowserEntryName(string edition)
    {
        if (string.Equals(edition, "full", StringComparison.OrdinalIgnoreCase)) return "browser/full.user.js";
        if (string.Equals(edition, "lite", StringComparison.OrdinalIgnoreCase)) return "browser/lite.user.js";
        throw new ArgumentException("浏览器脚本只提供 Full 和 Lite 版本。", "edition");
    }

    internal static bool HasBrowserScript(string edition)
    {
        using (var archive = OpenArchive()) return archive.GetEntry(BrowserEntryName(edition)) != null;
    }

    internal static byte[] ReadBrowserScript(string edition)
    {
        using (var archive = OpenArchive())
        {
            var entry = archive.GetEntry(BrowserEntryName(edition));
            if (entry == null) throw new FileNotFoundException("安装器未内置所选版本的浏览器脚本。");
            if (entry.Length < 1 || entry.Length > 32 * 1024 * 1024) throw new InvalidDataException("内置脚本大小异常。");
            using (var input = entry.Open())
            using (var output = new MemoryStream((int)entry.Length))
            {
                input.CopyTo(output);
                return output.ToArray();
            }
        }
    }

    internal static string BundleLabel()
    {
        using (var archive = OpenArchive())
        using (var reader = new StreamReader(archive.GetEntry("payload.json").Open()))
        {
            var manifest = new System.Web.Script.Serialization.JavaScriptSerializer()
                .Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
            return manifest["edition"].ToString().ToUpperInvariant() + "  " + manifest["version"];
        }
    }

    internal static bool IsAdministrator
    {
        get
        {
            using (WindowsIdentity identity = WindowsIdentity.GetCurrent())
                return new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator);
        }
    }

    internal InstallerPackage(bool includePayload)
    {
        bool elevated = IsAdministrator;
        string parent = elevated ? Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData) : Path.GetTempPath();
        directory = Path.Combine(parent, "SGSOLToolbox-" + Guid.NewGuid().ToString("N"));
        if (elevated)
        {
            var administrators = new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null);
            var system = new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null);
            var security = new DirectorySecurity();
            security.SetAccessRuleProtection(true, false);
            security.SetOwner(administrators);
            foreach (SecurityIdentifier sid in new[] { administrators, system })
                security.AddAccessRule(new FileSystemAccessRule(sid, FileSystemRights.FullControl,
                    InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
            Directory.CreateDirectory(directory, security);
        }
        else
        {
            Directory.CreateDirectory(directory);
        }

        try
        {
            using (ZipArchive archive = OpenArchive())
            {
                foreach (string name in new[] { "installer.ps1", "approved-payloads.json", "official-windows.json" })
                    Extract(archive, name);
                if (includePayload)
                {
                    Directory.CreateDirectory(Path.Combine(directory, "payload"));
                    foreach (string name in new[] { "payload.json", "payload/toolbox.js", "payload/host.cjs", "payload/preload.cjs" })
                        Extract(archive, name);
                    if (archive.GetEntry("payload/content-pack.json") != null || archive.GetEntry("payload/content-pack.bin") != null)
                    {
                        Extract(archive, "payload/content-pack.json");
                        Extract(archive, "payload/content-pack.bin");
                    }
                }
            }
        }
        catch
        {
            Dispose();
            throw;
        }
    }

    internal string Script { get { return Path.Combine(directory, "installer.ps1"); } }

    private static ZipArchive OpenArchive()
    {
        Stream stream = InstallerAssembly.GetManifestResourceStream(PackageResource);
        if (stream == null) throw new InvalidDataException("安装程序缺少内置文件。请重新下载安装程序。");
        try { return new ZipArchive(stream, ZipArchiveMode.Read); }
        catch { stream.Dispose(); throw; }
    }

    private void Extract(ZipArchive archive, string name)
    {
        ZipArchiveEntry entry = archive.GetEntry(name);
        if (entry == null) throw new InvalidDataException("安装程序缺少内置文件：" + name);
        string destination = Path.Combine(directory, name);
        using (var output = new FileStream(destination, FileMode.CreateNew, FileAccess.Write))
        {
            extracted.Add(destination);
            using (Stream input = entry.Open()) input.CopyTo(output);
        }
    }

    internal static string ReadDocumentation()
    {
        var text = new StringBuilder();
        using (ZipArchive archive = OpenArchive())
        {
            AppendDocumentation(text, archive.GetEntry("安装说明.txt"));
            foreach (ZipArchiveEntry entry in archive.Entries)
            {
                if (entry.FullName != "LICENSE" &&
                    entry.FullName != "THIRD_PARTY_NOTICES.md" && !entry.FullName.EndsWith("/ATTRIBUTION.txt", StringComparison.Ordinal))
                    continue;
                AppendDocumentation(text, entry);
            }
        }
        return text.ToString();
    }

    private static void AppendDocumentation(StringBuilder text, ZipArchiveEntry entry)
    {
        if (entry == null) return;
        using (var reader = new StreamReader(entry.Open()))
            text.AppendLine(entry.FullName).AppendLine().AppendLine(reader.ReadToEnd()).AppendLine();
    }

    public void Dispose()
    {
        foreach (string file in extracted) BestEffort(() => File.Delete(file));
        BestEffort(() => Directory.Delete(Path.Combine(directory, "payload")));
        BestEffort(() => Directory.Delete(directory));
    }

    internal static void SaveMaintenance(string target, string localData, string desktop, string programs)
    {
        if (!Directory.Exists(target)) throw new DirectoryNotFoundException("已找不到刚安装的微端资源目录，请确认微端位置后重试。");
        if (string.IsNullOrWhiteSpace(localData) || string.IsNullOrWhiteSpace(desktop) || string.IsNullOrWhiteSpace(programs))
            throw new IOException("Windows 未提供当前账户的桌面或开始菜单目录。");
        string folder = Path.Combine(localData, "SGSOLToolbox", "Maintenance");
        Directory.CreateDirectory(folder);
        var executable = new MaintenanceFile(Path.Combine(folder, "SGSOLToolboxMaintenance.exe"));
        var files = new List<MaintenanceFile> { executable };
        foreach (string location in new[] { desktop, programs })
        {
            var shortcut = new MaintenanceFile(Path.Combine(location, "三国杀OL工具箱维护.lnk"));
            if (!files.Exists(file => string.Equals(file.Destination, shortcut.Destination, StringComparison.OrdinalIgnoreCase)))
                files.Add(shortcut);
        }

        var pending = new List<MaintenanceFile> { executable };
        object shell = null;
        try
        {
            using (Stream resource = InstallerAssembly.GetManifestResourceStream(MaintenanceResource)
                ?? File.OpenRead(InstallerAssembly.Location))
            {
                using (var output = new FileStream(executable.Staged, FileMode.CreateNew, FileAccess.Write)) resource.CopyTo(output);
            }
            shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
            foreach (MaintenanceFile file in files)
            {
                if (file == executable) continue;
                Directory.CreateDirectory(Path.GetDirectoryName(file.Destination));
                if (File.Exists(file.Destination) && ShortcutMatches(shell, file.Destination, executable.Destination, target))
                    continue;
                CreateShortcut(shell, file.Staged, executable.Destination, target);
                pending.Add(file);
            }
            foreach (MaintenanceFile file in pending) file.Commit();
        }
        catch (Exception saveError)
        {
            var errors = new List<Exception> { saveError };
            for (int i = files.Count - 1; i >= 0; i--)
            {
                try { files[i].Rollback(); }
                catch (Exception rollbackError) { errors.Add(rollbackError); }
            }
            if (errors.Count > 1) throw new AggregateException("无法恢复全部维护文件，请检查操作详情。", errors);
            throw;
        }
        finally
        {
            if (shell != null) Marshal.FinalReleaseComObject(shell);
            foreach (MaintenanceFile file in files) file.CleanUp();
        }
    }

    private static bool ShortcutMatches(dynamic shell, string link, string executable, string target)
    {
        object shortcut = shell.CreateShortcut(link);
        try
        {
            if (!string.Equals((string)((dynamic)shortcut).TargetPath, executable, StringComparison.OrdinalIgnoreCase))
                throw new IOException("发现同名快捷方式，请先将它改名后重试：" + link);
            dynamic entry = shortcut;
            return string.Equals((string)entry.Arguments, "\"" + target + "\"", StringComparison.Ordinal) &&
                string.Equals((string)entry.WorkingDirectory, Path.GetDirectoryName(executable), StringComparison.OrdinalIgnoreCase);
        }
        finally { Marshal.FinalReleaseComObject(shortcut); }
    }

    private static void CreateShortcut(dynamic shell, string link, string executable, string target)
    {
        object shortcut = shell.CreateShortcut(link);
        try
        {
            dynamic entry = shortcut;
            entry.TargetPath = executable;
            entry.Arguments = "\"" + target + "\"";
            entry.WorkingDirectory = Path.GetDirectoryName(executable);
            entry.IconLocation = executable + ",0";
            entry.Description = "三国杀OL工具箱的更新与恢复入口";
            entry.Save();
        }
        finally { Marshal.FinalReleaseComObject(shortcut); }
    }

    private static void BestEffort(Action cleanup)
    {
        try { cleanup(); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    private sealed class MaintenanceFile
    {
        internal readonly string Destination;
        internal readonly string Staged;
        private readonly string backup;
        private bool committed;

        internal MaintenanceFile(string destination)
        {
            Destination = destination;
            Staged = Path.Combine(Path.GetDirectoryName(destination), ".sgs-" + Guid.NewGuid().ToString("N") + Path.GetExtension(destination));
            backup = Staged + ".bak";
        }

        internal void Commit()
        {
            if (File.Exists(Destination))
            {
                // Saving the same installer twice should not rewrite an executable already in use.
                using (var oldFile = File.OpenRead(Destination))
                using (var newFile = File.OpenRead(Staged))
                    if (oldFile.Length == newFile.Length && EqualBytes(oldFile, newFile)) return;
                File.Replace(Staged, Destination, backup);
            }
            else File.Move(Staged, Destination);
            committed = true;
        }

        private static bool EqualBytes(FileStream oldFile, FileStream newFile)
        {
            using (var hash = System.Security.Cryptography.SHA256.Create())
                return Convert.ToBase64String(hash.ComputeHash(oldFile)) == Convert.ToBase64String(hash.ComputeHash(newFile));
        }

        internal void Rollback()
        {
            if (!committed) return;
            committed = false;
            if (File.Exists(backup)) File.Replace(backup, Destination, null);
            else File.Delete(Destination);
        }

        internal void CleanUp()
        {
            BestEffort(() => File.Delete(Staged));
            if (committed) BestEffort(() => File.Delete(backup));
        }
    }
}
