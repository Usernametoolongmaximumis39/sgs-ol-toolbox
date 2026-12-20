using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32;

internal static class MaintenanceBrowser
{
    private const string ChromeExtension = "dhdgffkkebhmkfjojejmpbldmpobfkfo";
    private const string ChromeBetaExtension = "gcalenpjmijncebpfijmoaglllgpjagf";
    private const string LegacyExtension = "lcmhijbkigalmkeommnijlpobloojgfn";
    private const int MaxJsonLength = 8 * 1024 * 1024;

    private enum ExtensionState { Unknown, Missing, Found, Disabled, UserScriptsDisabled, UserScriptsAllowed }

    private sealed class Browser
    {
        internal readonly string Name, Executable, InstallDirectory, DataDirectory, StoreUrl, ExtensionsUrl;
        internal readonly string[] ExtensionIds;

        internal bool Firefox { get { return Executable == "firefox.exe"; } }

        internal Browser(string name, string executable, string installDirectory, string dataDirectory,
            string storeUrl, string extensionsUrl, params string[] extensionIds)
        {
            Name = name;
            Executable = executable;
            InstallDirectory = installDirectory;
            DataDirectory = dataDirectory;
            StoreUrl = storeUrl;
            ExtensionsUrl = extensionsUrl;
            ExtensionIds = extensionIds;
        }
    }

    private sealed class Profile
    {
        internal Browser Browser;
        internal string Executable, Directory, DisplayName;

        internal string Target { get { return Browser.Name + " · " + DisplayName; } }

        internal ExtensionState ReadExtensionState()
        {
            if (Directory == null) return ExtensionState.Unknown;
            return Browser.Firefox ? ReadFirefoxProfile(Directory, Browser.ExtensionIds)
                : ReadChromiumProfile(Directory, Browser.ExtensionIds);
        }
    }

    private static readonly Browser[] Browsers = {
        new Browser("Google Chrome", "chrome.exe", @"Google\Chrome\Application", @"Google\Chrome\User Data",
            "https://chromewebstore.google.com/detail/tampermonkey/" + ChromeExtension, "chrome://extensions/",
            ChromeExtension, ChromeBetaExtension, LegacyExtension),
        new Browser("Microsoft Edge", "msedge.exe", @"Microsoft\Edge\Application", @"Microsoft\Edge\User Data",
            "https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd", "edge://extensions/",
            "iikmkjmpaadaobahmlepeloendndfphd", "fcmfnpggmnlmfebfghbfnillijihnkoh", ChromeExtension, ChromeBetaExtension, LegacyExtension),
        new Browser("Mozilla Firefox", "firefox.exe", @"Mozilla Firefox", @"Mozilla\Firefox\Profiles",
            "https://addons.mozilla.org/firefox/addon/tampermonkey/", "about:addons",
            "firefox@tampermonkey.net", "firefoxbeta@tampermonkey.net")
    };

    private static readonly Browser QqBrowser = new Browser("QQ 浏览器", "QQBrowser.exe", @"Tencent\QQBrowser",
        @"Tencent\QQBrowser\User Data", null, null, ChromeExtension, ChromeBetaExtension, LegacyExtension);

    internal static string[] Targets()
    {
        return Browsers.SelectMany(FindProfiles).Select(profile => profile.Target).ToArray();
    }

    internal static string Diagnose()
    {
        var report = new StringBuilder("浏览器检查\r\n");
        foreach (Browser browser in Browsers.Concat(new[] { QqBrowser }))
        {
            List<Profile> profiles = FindProfiles(browser);
            if (profiles.Count == 0)
            {
                report.AppendLine(browser.Name + " · 未检测到浏览器");
                continue;
            }

            string title = browser.Name;
            try
            {
                string version = FileVersionInfo.GetVersionInfo(profiles[0].Executable).ProductVersion;
                if (!string.IsNullOrWhiteSpace(version)) title += " " + version;
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            report.AppendLine(title);
            if (browser == QqBrowser)
                report.AppendLine("  仅检测。若没有「允许用户脚本」且篡改猴提示无法运行，请改用 Chrome、Edge 或 Firefox。");
            foreach (Profile profile in profiles)
            {
                ExtensionState state = profile.ReadExtensionState();
                report.AppendLine("  " + profile.DisplayName + " · " + DescribeState(browser, state));
                if (!browser.Firefox && profile.Directory != null)
                    DescribeExtensions(report, profile);
                if (!browser.Firefox && profile.Directory != null && state != ExtensionState.Unknown && state != ExtensionState.Missing)
                {
                    bool inspected = false;
                    foreach (string id in browser.ExtensionIds)
                    {
                        string storage = Path.Combine(profile.Directory, "Local Extension Settings", id);
                        if (!Directory.Exists(storage)) continue;
                        inspected = true;
                        string scripts = MaintenanceScripts.Scan(storage);
                        if (!string.IsNullOrWhiteSpace(scripts))
                            foreach (string line in scripts.Split(new[] { "\r\n", "\n" }, StringSplitOptions.None))
                                report.AppendLine("    " + line);
                    }
                    if (!inspected) report.AppendLine("    未读到本地脚本清单，请在篡改猴管理面板核对或导入备份。");
                }
                if (browser.Firefox && (state == ExtensionState.Found || state == ExtensionState.Disabled))
                    report.AppendLine("    请在篡改猴管理面板核对已装脚本，或导入篡改猴备份检查。");
            }
        }

        report.AppendLine("请在玩游戏所用的浏览器配置中检查篡改猴是否启用、能否访问游戏网站，以及工具箱脚本是否启用。");
        report.Append("对于提供「允许用户脚本」的浏览器，请在扩展详情中核对该开关。");
        return report.ToString();
    }

    private static void DescribeExtensions(StringBuilder report, Profile profile)
    {
        var secure = ReadJson(Path.Combine(profile.Directory, "Secure Preferences"));
        var preferences = ReadJson(Path.Combine(profile.Directory, "Preferences"));
        int installed = 0;
        foreach (string id in profile.Browser.ExtensionIds)
        {
            object settings = Value(secure, "extensions", "settings", id) ?? Value(preferences, "extensions", "settings", id);
            if (settings == null) continue;
            installed++;
            string version = Value(settings, "manifest", "version") as string;
            if (version != null && version.Length < 32 && version.All(c => char.IsDigit(c) || c == '.'))
                report.AppendLine("    篡改猴版本 " + version);
            if (Equals(Value(settings, "withholding_permissions"), true))
                report.AppendLine("    网站访问权限受限，请核对是否允许访问 web.sanguosha.com。");
            if (Value(settings, "user_scripts_enabled") == null)
            {
                object developer = Value(secure, "extensions", "ui", "developer_mode")
                    ?? Value(preferences, "extensions", "ui", "developer_mode");
                report.AppendLine("    未读到独立权限记录，无法据此判定浏览器不支持。开发者模式" +
                    (developer is bool ? ((bool)developer ? "已开。" : "已关。") : "未知。"));
            }
        }
        if (installed > 1) report.AppendLine("    检测到多个篡改猴扩展，请分别核对是否重复运行脚本。");
    }

    internal static string Install(string target, string edition)
    {
        return Install(target, edition, false);
    }

    internal static string Install(string target, string edition, bool preferOnline)
    {
        string name = MaintenanceDownload.EditionName(edition);
        Profile profile = Browsers.SelectMany(FindProfiles).FirstOrDefault(candidate =>
            string.Equals(candidate.Target, target, StringComparison.Ordinal));
        if (profile == null) throw new ArgumentException("找不到所选浏览器配置，请重新选择。");

        string page, message;
        ExtensionState state = profile.Directory == null ? ExtensionState.Missing : profile.ReadExtensionState();
        if (state == ExtensionState.Missing)
        {
            page = profile.Browser.StoreUrl;
            message = "已打开 " + profile.Browser.Name + " 的篡改猴扩展商店。请在玩游戏所用的浏览器配置中安装篡改猴，再回到这里点击安装。";
        }
        else if (state == ExtensionState.Disabled || state == ExtensionState.UserScriptsDisabled)
        {
            page = profile.Browser.ExtensionsUrl;
            message = "已打开 " + profile.Browser.Name + " 的扩展管理页。请启用篡改猴。如果扩展详情提供「允许用户脚本」，请打开该开关，然后回到这里点击安装。";
        }
        else
        {
            string source;
            Func<byte[]> bundled = InstallerPackage.HasBrowserScript(name)
                ? (Func<byte[]>)(() => InstallerPackage.ReadBrowserScript(name)) : null;
            byte[] bytes = ChooseScript(preferOnline, bundled, () => MaintenanceDownload.DownloadScript(name), out source);
            page = MaintenanceDownload.HostScript(name, bytes);
            message = source + "。请在 " + profile.Browser.Name + " 中确认安装，再刷新经典版游戏页。请保留安装器窗口直到确认完成。"
                + "\r\n如果没有出现确认窗口，请检查该配置中的篡改猴是否已启用、是否能访问游戏网站，以及扩展详情中的「允许用户脚本」。";
        }

        string arguments = GetLaunchArguments(profile, page);
        var start = new ProcessStartInfo(profile.Executable, arguments) { UseShellExecute = false };
        using (Process.Start(start)) { }
        return message;
    }

    private static byte[] ChooseScript(bool preferOnline, Func<byte[]> bundled, Func<byte[]> online, out string source)
    {
        bool onlineFirst = preferOnline || bundled == null;
        Func<byte[]> first = onlineFirst ? online : bundled;
        Func<byte[]> fallback = onlineFirst ? bundled : online;
        try
        {
            byte[] bytes = first();
            MaintenanceDownload.ValidateScript(bytes);
            source = onlineFirst ? "已在线获取脚本" : "已使用内置离线脚本";
            return bytes;
        }
        catch (Exception firstError)
        {
            if (fallback == null) throw;
            try
            {
                byte[] bytes = fallback();
                MaintenanceDownload.ValidateScript(bytes);
                source = onlineFirst ? "在线下载失败，已改用内置离线脚本" : "内置脚本无法读取或校验失败，已改为在线下载";
                return bytes;
            }
            catch (Exception fallbackError)
            {
                throw new IOException("两个来源均未提供可安装的脚本。" + firstError.Message + " " + fallbackError.Message, fallbackError);
            }
        }
    }

    private static string GetLaunchArguments(Profile profile, string page)
    {
        if (profile.Browser.Firefox)
        {
            string firefoxProfile = profile.Directory == null ? "" : "-profile \"" + profile.Directory + "\" ";
            return firefoxProfile + "-new-window \"" + page + "\"";
        }

        string chromiumProfile = profile.Directory == null ? "" : "--profile-directory=\"" + Path.GetFileName(profile.Directory) + "\" ";
        return chromiumProfile + "\"" + page + "\"";
    }

    private static string DescribeState(Browser browser, ExtensionState state)
    {
        switch (state)
        {
            case ExtensionState.Missing: return "未发现篡改猴";
            case ExtensionState.Disabled: return "篡改猴已停用";
            case ExtensionState.UserScriptsDisabled: return "篡改猴的「允许用户脚本」已关闭";
            case ExtensionState.UserScriptsAllowed: return "篡改猴的「允许用户脚本」已开启";
            case ExtensionState.Found: return browser.Firefox ? "检测到篡改猴，请核对游戏站点权限"
                : "检测到篡改猴，「允许用户脚本」状态未知";
            default: return "篡改猴状态未知";
        }
    }

    private static string FindExecutable(Browser browser)
    {
        foreach (string root in new[] { Environment.GetEnvironmentVariable("ProgramW6432"),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) })
        {
            if (string.IsNullOrWhiteSpace(root)) continue;
            string executable = Path.Combine(root, browser.InstallDirectory, browser.Executable);
            if (File.Exists(executable)) return executable;
        }

        string appPath = @"Software\Microsoft\Windows\CurrentVersion\App Paths\" + browser.Executable;
        foreach (RegistryHive hive in new[] { RegistryHive.LocalMachine, RegistryHive.CurrentUser })
        foreach (RegistryView view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
        {
            try
            {
                using (RegistryKey root = RegistryKey.OpenBaseKey(hive, view))
                using (RegistryKey key = root.OpenSubKey(appPath))
                {
                    string executable = key == null ? null : key.GetValue(null) as string;
                    if (string.IsNullOrWhiteSpace(executable)) continue;
                    executable = executable.Trim().Trim('"');
                    if (executable.Length > 3 && executable[1] == ':' && executable[2] == '\\'
                        && string.Equals(Path.GetFileName(executable), browser.Executable, StringComparison.OrdinalIgnoreCase)
                        && File.Exists(executable)) return executable;
                }
            }
            catch (ArgumentException) { }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (SecurityException) { }
        }
        return null;
    }

    private static List<Profile> FindProfiles(Browser browser)
    {
        var profiles = new List<Profile>();
        string executable = FindExecutable(browser);
        if (executable == null) return profiles;

        string parent = Environment.GetFolderPath(browser.Firefox
            ? Environment.SpecialFolder.ApplicationData : Environment.SpecialFolder.LocalApplicationData);
        if (!string.IsNullOrEmpty(parent))
        {
            string directory = Path.Combine(parent, browser.DataDirectory);
            if (browser.Firefox)
                ReadFirefoxProfiles(profiles, browser, executable, directory);
            else
            {
                var localState = ReadJson(Path.Combine(directory, "Local State"));
                foreach (string path in ProfileDirectories(directory))
                {
                    string folder = Path.GetFileName(path);
                    if (folder == "Default" || (folder.StartsWith("Profile ", StringComparison.Ordinal) && folder.Length > 8
                        && folder.Skip(8).All(char.IsDigit)))
                    {
                        string name = Value(localState, "profile", "info_cache", folder, "name") as string;
                        AddProfile(profiles, browser, executable, path, name, folder);
                    }
                }
            }
        }
        if (profiles.Count == 0)
            profiles.Add(new Profile { Browser = browser, Executable = executable, DisplayName = "默认配置" });
        return profiles;
    }

    private static string[] ProfileDirectories(string directory)
    {
        try { return Directory.GetDirectories(directory).OrderBy(path => path, StringComparer.OrdinalIgnoreCase).ToArray(); }
        catch (IOException) { return new string[0]; }
        catch (UnauthorizedAccessException) { return new string[0]; }
        catch (SecurityException) { return new string[0]; }
    }

    private static void ReadFirefoxProfiles(List<Profile> profiles, Browser browser, string executable, string profilesDirectory)
    {
        string root = Path.GetDirectoryName(profilesDirectory);
        foreach (var entry in ReadFirefoxProfileEntries(Path.Combine(root, "profiles.ini")))
        {
            string path, relative, name;
            if (!entry.TryGetValue("Path", out path) || !entry.TryGetValue("IsRelative", out relative)) continue;
            try
            {
                string absolute = Path.GetFullPath(relative == "1" ? Path.Combine(root, path) : path).TrimEnd('\\', '/');
                if (absolute.Length < 4 || absolute[1] != ':' || !Directory.Exists(absolute)) continue;
                if (profiles.Any(profile => string.Equals(profile.Directory, absolute, StringComparison.OrdinalIgnoreCase))) continue;
                entry.TryGetValue("Name", out name);
                AddProfile(profiles, browser, executable, absolute, name, Path.GetFileName(absolute));
            }
            catch (ArgumentException) { }
            catch (IOException) { }
            catch (NotSupportedException) { }
            catch (SecurityException) { }
        }
        foreach (string path in ProfileDirectories(profilesDirectory))
        {
            if (!File.Exists(Path.Combine(path, "prefs.js"))) continue;
            if (profiles.Any(profile => string.Equals(profile.Directory, path, StringComparison.OrdinalIgnoreCase))) continue;
            AddProfile(profiles, browser, executable, path, null, Path.GetFileName(path));
        }
    }

    private static List<Dictionary<string, string>> ReadFirefoxProfileEntries(string path)
    {
        var profiles = new List<Dictionary<string, string>>();
        try
        {
            Dictionary<string, string> profile = null;
            foreach (string line in File.ReadLines(path))
            {
                string text = line.Trim();
                if (text.StartsWith("[", StringComparison.Ordinal))
                {
                    profile = null;
                    if (!text.StartsWith("[Profile", StringComparison.Ordinal) || !text.EndsWith("]", StringComparison.Ordinal)) continue;
                    profile = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                    profiles.Add(profile);
                    continue;
                }
                int separator = text.IndexOf('=');
                if (profile != null && separator > 0)
                    profile[text.Substring(0, separator).Trim()] = text.Substring(separator + 1).Trim();
            }
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        catch (SecurityException) { }
        return profiles;
    }

    private static void AddProfile(List<Profile> profiles, Browser browser, string executable, string path, string name, string folder)
    {
        string fallback = folder == "Default" ? "默认配置" : folder;
        string displayName = string.IsNullOrWhiteSpace(name) ? fallback : new string(name.Where(character => !char.IsControl(character)).Take(80).ToArray()).Trim();
        if (displayName.Length == 0) displayName = fallback;
        if (profiles.Any(profile => profile.DisplayName == displayName))
        {
            string uniqueName = displayName + "（" + fallback + "）";
            int suffix = 2;
            while (profiles.Any(profile => profile.DisplayName == uniqueName)) uniqueName = displayName + "（" + suffix++ + "）";
            displayName = uniqueName;
        }
        profiles.Add(new Profile { Browser = browser, Executable = executable, Directory = path, DisplayName = displayName });
    }

    private static ExtensionState ReadChromiumProfile(string profile, string[] ids)
    {
        string securePath = Path.Combine(profile, "Secure Preferences");
        IDictionary<string, object> secure = ReadJson(securePath);
        IDictionary<string, object> preferences = ReadJson(Path.Combine(profile, "Preferences"));
        ExtensionState found = ExtensionState.Unknown;
        foreach (string id in ids)
        {
            object settings = Value(secure, "extensions", "settings", id) ?? Value(preferences, "extensions", "settings", id);
            if (settings == null) continue;
            object reasons = Value(settings, "disable_reasons");
            var list = reasons as ICollection;
            object legacyReason = Value(settings, "disable_reason");
            if ((list != null && list.Count > 0) || (reasons is int && (int)reasons != 0)
                || (legacyReason is int && (int)legacyReason != 0) || Equals(Value(settings, "state"), 0))
            {
                if (found == ExtensionState.Unknown) found = ExtensionState.Disabled;
                continue;
            }
            object scriptsAllowed = Value(settings, "user_scripts_enabled");
            if (Equals(scriptsAllowed, false))
            {
                found = ExtensionState.UserScriptsDisabled;
                continue;
            }
            return Equals(scriptsAllowed, true) ? ExtensionState.UserScriptsAllowed : ExtensionState.Found;
        }
        if (found != ExtensionState.Unknown) return found;
        if (ids.Any(id => Directory.Exists(Path.Combine(profile, "Extensions", id)))) return ExtensionState.Found;
        if (secure != null || (preferences != null && !File.Exists(securePath))) return ExtensionState.Missing;
        return ExtensionState.Unknown;
    }

    private static ExtensionState ReadFirefoxProfile(string profile, string[] ids)
    {
        var addons = Value(ReadJson(Path.Combine(profile, "extensions.json")), "addons") as IList;
        if (addons == null) return ExtensionState.Unknown;
        bool found = false;
        foreach (object addon in addons)
        {
            if (!ids.Contains(Value(addon, "id") as string)) continue;
            found = true;
            if (!Equals(Value(addon, "active"), false) && !Equals(Value(addon, "appDisabled"), true)
                && !Equals(Value(addon, "userDisabled"), true)) return ExtensionState.Found;
        }
        return found ? ExtensionState.Disabled : ExtensionState.Missing;
    }

    private static IDictionary<string, object> ReadJson(string path)
    {
        try
        {
            using (var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            {
                if (file.Length > MaxJsonLength) return null;
                using (var reader = new StreamReader(file, Encoding.UTF8, true))
                {
                    var serializer = new JavaScriptSerializer { MaxJsonLength = MaxJsonLength };
                    return serializer.DeserializeObject(reader.ReadToEnd()) as IDictionary<string, object>;
                }
            }
        }
        catch (IOException) { return null; }
        catch (UnauthorizedAccessException) { return null; }
        catch (SecurityException) { return null; }
        catch (ArgumentException) { return null; }
        catch (InvalidOperationException) { return null; }
    }

    private static object Value(object json, params string[] keys)
    {
        foreach (string key in keys)
        {
            var dictionary = json as IDictionary<string, object>;
            if (dictionary == null || !dictionary.TryGetValue(key, out json)) return null;
        }
        return json;
    }
}
