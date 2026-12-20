using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

internal static class MaintenanceScripts
{
    private static bool Metadata(string key)
    {
        return key.StartsWith("!extdb.@meta#", StringComparison.Ordinal) || key.StartsWith("@meta#", StringComparison.Ordinal);
    }

    internal static string Scan(string folder)
    {
        try
        {
            return Summarize(MaintenanceLevelDb.Read(folder, Metadata));
        }
        catch (Exception)
        {
            return "脚本清单不可读或正在变化。请关闭浏览器后复查，也可导入篡改猴导出的 ZIP 检查。";
        }
    }

    private static object Get(IDictionary<string, object> data, string key)
    {
        object value;
        return data != null && data.TryGetValue(key, out value) ? value : null;
    }

    internal static string Summarize(Dictionary<string, string> entries)
    {
        var json = new JavaScriptSerializer { MaxJsonLength = 2 * 1024 * 1024, RecursionLimit = 40 };
        var result = new StringBuilder();
        int parsed = 0, unknown = 0, core = 0, conflicts = 0;
        bool missingSites = false, hiddenEnabledConflict = false;
        foreach (var item in entries)
        {
            if (!Metadata(item.Key)) continue;
            try
            {
                var wrapper = json.DeserializeObject(item.Value) as IDictionary<string, object>;
                var data = Get(wrapper, "value") as IDictionary<string, object> ?? wrapper;
                string name = Get(data, "name") as string;
                if (string.IsNullOrWhiteSpace(name)) { unknown++; continue; }
                parsed++;
                var ns = Get(data, "namespace") as string;
                var enabled = Get(data, "enabled");
                string state = Equals(enabled, true) ? "已启用" : Equals(enabled, false) ? "已停用" : "启用状态未知";
                string version = Get(data, "version") as string ?? "";
                if (!Regex.IsMatch(version, @"^[0-9A-Za-z._+-]{1,48}$")) version = "版本未知";
                bool toolbox = (ns == "sgs-ol-toolbox" && name == "三国杀OL工具箱") ||
                    (ns == "sgs-ol-toolbox-development" && name == "三国杀OL工具箱 开发版");
                bool legacy = Regex.IsMatch(name, @"小抄|桌游助手|xiaochao|95chong", RegexOptions.IgnoreCase);
                bool sameSite = false, hasSite = false;
                foreach (string field in new[] { "matches", "includes" })
                {
                    var patterns = Get(data, field) as IList;
                    if (patterns == null) continue;
                    foreach (var pattern in patterns)
                    {
                        string site = pattern as string;
                        if (string.IsNullOrWhiteSpace(site)) continue;
                        hasSite = true;
                        if (Regex.IsMatch(site, @"sanguosha[.](?:com|cn)\b", RegexOptions.IgnoreCase)) sameSite = true;
                    }
                }
                if (!toolbox && !legacy && !sameSite && !name.Contains("三国杀"))
                {
                    if (!hasSite) missingSites = true;
                    continue;
                }
                if (toolbox) core++; else conflicts++;
                if (core + conflicts > 60)
                {
                    if (!toolbox && Equals(enabled, true)) hiddenEnabledConflict = true;
                    continue;
                }
                string label = Regex.Replace(name, @"[\p{C}\p{Zl}\p{Zp}]", "");
                if (label.Length > 60) label = label.Substring(0, 60) + "…";
                result.AppendLine((toolbox ? "工具箱" : legacy ? "疑似小抄" : "同站脚本待核对") + " · " + label + "  " + version + "  " + state);
            }
            catch (ArgumentException) { unknown++; }
            catch (InvalidOperationException) { unknown++; }
        }
        if (parsed == 0) return "未读到可识别的脚本清单，版本和冲突未知。请核对篡改猴管理面板或导入导出的 ZIP。";
        if (core == 0) result.AppendLine("已识别的脚本中未发现经典版工具箱。");
        if (core > 1) result.AppendLine("有多个工具箱脚本，请仅保留需要的一个。");
        if (core + conflicts > 60) result.AppendLine("条目过多，仅显示前 60 条。");
        if (hiddenEnabledConflict) result.AppendLine("同站脚本待核对 · 另有未展开的潜在冲突脚本  已启用");
        if (missingSites) result.AppendLine("未知脚本：部分脚本缺少适用网站信息。");
        if (conflicts > 0) result.AppendLine("停用的脚本也列入排查。请先备份，可用只装工具箱的新配置对照测试。");
        else result.AppendLine("已识别的脚本中未发现已知小抄或其他三国杀脚本。");
        if (unknown > 0) result.AppendLine("部分记录格式未知，清单可能不完整。");
        return result.ToString().TrimEnd();
    }

    // A user-selected Tampermonkey backup is useful on Firefox and for locked stores.
    // Only inspect the metadata block, never extract or run the scripts.
    internal static string FromBackup(string file)
    {
        var rows = new Dictionary<string, string>();
        var serializer = new JavaScriptSerializer();
        using (var input = File.OpenRead(file))
        {
            if (input.Length > 128 * 1024 * 1024) throw new InvalidDataException("备份超过 128 MB。请分批导出。");
            using (var zip = new ZipArchive(input, ZipArchiveMode.Read))
            {
                if (zip.Entries.Count > 4000) throw new InvalidDataException("备份条目过多。");
                foreach (var entry in zip.Entries)
                {
                    if (!entry.FullName.EndsWith(".user.js", StringComparison.OrdinalIgnoreCase)) continue;
                    if (rows.Count >= 500) throw new InvalidDataException("请每次导出不超过 500 个脚本。");
                    var data = new Dictionary<string, object>();
                    var sites = new List<string>();
                    using (var reader = new StreamReader(entry.Open()))
                    {
                        var buffer = new char[65536];
                        string header = new string(buffer, 0, reader.ReadBlock(buffer, 0, buffer.Length));
                        int end = header.IndexOf("// ==/UserScript==", StringComparison.Ordinal);
                        if (end >= 0 && header.StartsWith("// ==UserScript==", StringComparison.Ordinal))
                        foreach (Match m in Regex.Matches(header.Substring(0, end), @"(?m)^//[ \t]*@(name|namespace|version|match|include)[ \t]+([^\r\n]+)"))
                        {
                            string key = m.Groups[1].Value, value = m.Groups[2].Value.Trim();
                            if (key == "match" || key == "include") sites.Add(value);
                            else data[key] = value;
                        }
                    }
                    data["matches"] = sites;
                    rows["@meta#" + rows.Count] = serializer.Serialize(data);
                }
            }
        }
        if (rows.Count == 0) throw new InvalidDataException("未找到 .user.js，请选择篡改猴导出的脚本 ZIP。");
        return "备份检查 · 仅反映导出时的脚本，启用状态请在浏览器核对。\r\n" + Summarize(rows);
    }
}
