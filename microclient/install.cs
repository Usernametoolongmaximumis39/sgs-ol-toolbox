using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using Microsoft.Win32;

internal sealed class Installer
{
    private const string ConfirmMessage = "SGS_TOOLBOX_GUI_CONFIRM\t";
    private const string TargetMessage = "SGS_TOOLBOX_GUI_TARGET\t";
    private const string ErrorMessage = "SGS_TOOLBOX_GUI_ERROR\t";
    private const string ApplyMessage = "SGS_TOOLBOX_GUI_APPLY";
    private const int CaptionColor = 35;
    private const int CaptionTextColor = 36;
    private const int AuthorizationCancelled = 1223;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    private readonly Window window;
    private readonly TextBox path;
    private readonly Button browse;
    private readonly Button elevate;
    private readonly StackPanel actions;
    private readonly TextBlock statusTitle;
    private readonly TextBlock statusText;
    private readonly ProgressBar progress;
    private readonly Border riskPanel;
    private readonly TextBlock riskText;
    private readonly TextBox riskAnswer;
    private readonly Button riskCancel;
    private readonly Button riskProceed;
    private readonly Expander details;
    private readonly TextBox log;
    private readonly Border maintenanceOffer;
    private string maintenanceTarget;
    private TaskCompletionSource<bool> confirmation;
    private bool busy;

    [STAThread]
    private static int Main(string[] args)
    {
        var app = new Application();
        try
        {
            using (Stream layout = Assembly.GetExecutingAssembly().GetManifestResourceStream("InstallerWindow.xaml"))
            {
                var window = (Window)XamlReader.Load(layout);
                new Installer(window, args.Length == 1 ? args[0] : "");
                return app.Run(window);
            }
        }
        catch (Exception error)
        {
            MessageBox.Show(error.Message, "无法打开微端安装程序", MessageBoxButton.OK, MessageBoxImage.Error);
            return 1;
        }
    }

    private Installer(Window window, string initialPath)
    {
        this.window = window;
        path = Find<TextBox>("InstallPath");
        browse = Find<Button>("Browse");
        elevate = Find<Button>("Elevate");
        actions = Find<StackPanel>("Actions");
        statusTitle = Find<TextBlock>("StatusTitle");
        statusText = Find<TextBlock>("StatusText");
        progress = Find<ProgressBar>("Progress");
        riskPanel = Find<Border>("RiskPanel");
        riskText = Find<TextBlock>("RiskText");
        riskAnswer = Find<TextBox>("RiskAnswer");
        riskCancel = Find<Button>("RiskCancel");
        riskProceed = Find<Button>("RiskProceed");
        details = Find<Expander>("Details");
        log = Find<TextBox>("Log");
        maintenanceOffer = Find<Border>("MaintenanceOffer");
        path.Text = initialPath;
        if (!InstallerPackage.IsAdministrator)
            Find<Border>("AdministratorNotice").Visibility = Visibility.Visible;
        if (InstallerPackage.IsMaintenance)
        {
            window.Title = "三国杀OL工具箱维护";
            Find<TextBlock>("WindowMode").Text = "Windows 微端维护";
            Find<TextBlock>("PathHelp").Text = "打开微端后，从窗口右下角的「核心」更新。恢复前请完全退出微端。";
            Find<Button>("Install").Visibility = Find<Button>("Documentation").Visibility = Visibility.Collapsed;
            Find<Button>("LaunchClient").Visibility = Find<Button>("DownloadInstaller").Visibility = Visibility.Visible;
        }

        window.SourceInitialized += (sender, args) =>
        {
            if (SystemParameters.HighContrast) return;
            IntPtr handle = new WindowInteropHelper(window).Handle;
            int background = 0x191B1B;
            int foreground = 0xE6F0F5;
            DwmSetWindowAttribute(handle, CaptionColor, ref background, sizeof(int));
            DwmSetWindowAttribute(handle, CaptionTextColor, ref foreground, sizeof(int));
        };
        browse.Click += BrowseForClient;
        elevate.Click += (sender, args) => RestartAsAdministrator();
        Find<Button>("Install").Click += (sender, args) => Run("Install");
        Find<Button>("Restore").Click += (sender, args) => Run("Uninstall");
        Find<Button>("LaunchClient").Click += (sender, args) => OpenClient();
        Find<Button>("DownloadInstaller").Click += (sender, args) => OpenDownloadPage();
        Find<Button>("Documentation").Click += (sender, args) => ShowDocumentation();
        Find<Button>("SaveMaintenance").Click += (sender, args) => SaveMaintenance();
        Find<Button>("SkipMaintenance").Click += (sender, args) => maintenanceOffer.Visibility = Visibility.Collapsed;
        riskAnswer.TextChanged += (sender, args) => riskProceed.IsEnabled = riskAnswer.Text == "y";
        riskProceed.Click += (sender, args) => confirmation.TrySetResult(riskAnswer.Text == "y");
        riskCancel.Click += (sender, args) => confirmation.TrySetResult(false);
        window.PreviewKeyDown += (sender, args) =>
        {
            if (confirmation != null && args.Key == Key.Escape)
            {
                args.Handled = true;
                confirmation.TrySetResult(false);
            }
        };
        window.Closing += (sender, args) =>
        {
            args.Cancel = busy;
            if (confirmation != null) confirmation.TrySetResult(false);
        };
    }

    private T Find<T>(string name) where T : FrameworkElement
    {
        return (T)window.FindName(name);
    }

    private void BrowseForClient(object sender, RoutedEventArgs args)
    {
        var picker = new OpenFileDialog
        {
            Title = "选择微端安装目录中的 SGSOL.exe",
            Filter = "三国杀OL微端 (SGSOL.exe)|SGSOL.exe",
            CheckFileExists = true,
            FileName = "SGSOL.exe"
        };
        if (picker.ShowDialog(window) == true)
            path.Text = picker.FileName;
    }

    private static ProcessStartInfo AdministratorStartInfo(string executable, string selectedPath)
    {
        var argument = new StringBuilder("\"");
        int slashes = 0;
        foreach (char character in selectedPath)
        {
            if (character == '\\')
            {
                slashes++;
                continue;
            }
            argument.Append('\\', character == '"' ? 2 * slashes + 1 : slashes).Append(character);
            slashes = 0;
        }
        argument.Append('\\', 2 * slashes).Append('"');
        return new ProcessStartInfo(executable, selectedPath.Length == 0 ? "" : argument.ToString())
        {
            UseShellExecute = true,
            Verb = "runas",
            WorkingDirectory = Path.GetDirectoryName(executable)
        };
    }

    private void RestartAsAdministrator()
    {
        if (busy) return;
        try
        {
            var start = AdministratorStartInfo(typeof(Installer).Assembly.Location, path.Text);
            start.ErrorDialogParentHandle = new WindowInteropHelper(window).Handle;
            using (Process elevated = Process.Start(start))
            {
                if (elevated == null) throw new InvalidOperationException("Windows 未返回新的安装程序进程。");
            }
        }
        catch (Win32Exception error)
        {
            if (error.NativeErrorCode == AuthorizationCancelled)
                SetStatus("已取消管理员授权", "可以继续使用当前权限，或再次申请管理员权限。");
            else
                SetStatus("无法以管理员身份运行", error.Message, "Error");
            return;
        }
        catch (Exception error)
        {
            SetStatus("无法以管理员身份运行", error.Message, "Error");
            return;
        }
        window.Close();
    }

    private void OpenClient()
    {
        try
        {
            string selected = path.Text.Trim().Trim('"').TrimEnd('\\', '/');
            if (string.IsNullOrWhiteSpace(selected)) throw new IOException("请先选择微端的 SGSOL.exe。");
            if (!string.Equals(Path.GetFileName(selected), "SGSOL.exe", StringComparison.OrdinalIgnoreCase))
            {
                if (string.Equals(Path.GetFileName(selected), "resources", StringComparison.OrdinalIgnoreCase))
                    selected = Path.GetDirectoryName(selected);
                selected = Path.Combine(selected, "SGSOL.exe");
            }
            string executable = Path.GetFullPath(selected);
            if (!File.Exists(executable)) throw new FileNotFoundException("未找到 SGSOL.exe，请重新选择微端位置。");
            using (Process.Start(new ProcessStartInfo(executable) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(executable) })) { }
        }
        catch (Exception error) { SetStatus("无法打开微端", error.Message, "Error"); }
    }

    private void OpenDownloadPage()
    {
        try
        {
            using (Process.Start(new ProcessStartInfo("https://github.com/Usernametoolongmaximumis39/sgs-ol-toolbox/releases/latest")
                { UseShellExecute = true })) { }
        }
        catch (Exception error) { SetStatus("无法打开下载页面", error.Message, "Error"); }
    }

    private void ShowDocumentation()
    {
        try
        {
            var document = new TextBox
            {
                Text = InstallerPackage.ReadDocumentation(), IsReadOnly = true, Padding = new Thickness(16),
                FontFamily = window.FontFamily, FontSize = window.FontSize, TextWrapping = TextWrapping.Wrap,
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Background = window.Background, Foreground = window.Foreground,
                BorderThickness = new Thickness(0)
            };
            var guide = new Window
            {
                Owner = window, WindowStartupLocation = WindowStartupLocation.CenterOwner, Title = "安装说明与许可",
                Width = 660, Height = 510, ShowInTaskbar = false, Content = document
            };
            guide.ShowDialog();
        }
        catch (Exception error) { SetStatus("无法打开安装说明", error.Message, "Error"); }
    }

    private async void SaveMaintenance()
    {
        if (busy || maintenanceOffer.Visibility != Visibility.Visible) return;
        busy = true;
        maintenanceOffer.IsEnabled = actions.IsEnabled = browse.IsEnabled = elevate.IsEnabled = false;
        ShowProgress(true);
        try
        {
            await Task.Run(() => InstallerPackage.SaveMaintenance(maintenanceTarget,
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolderOption.Create),
                Environment.GetFolderPath(Environment.SpecialFolder.Programs, Environment.SpecialFolderOption.Create)));
            maintenanceOffer.Visibility = Visibility.Collapsed;
            SetStatus("安装成功 · 已保留维护程序", "桌面和开始菜单均可打开「三国杀OL工具箱维护」。", "Success");
        }
        catch (Exception error)
        {
            AddLog(error.ToString());
            SetStatus("安装成功 · 维护程序未能保存", error.Message, "Error");
        }
        finally
        {
            ShowProgress(false);
            maintenanceOffer.IsEnabled = actions.IsEnabled = browse.IsEnabled = elevate.IsEnabled = true;
            busy = false;
        }
    }

    private void SetStatus(string title, string message, string color = null)
    {
        statusTitle.Text = title;
        statusText.Text = message;
        statusTitle.Foreground = color == null ? window.Foreground : (Brush)window.Resources[color];
    }

    private void ShowProgress(bool show)
    {
        progress.Visibility = show ? Visibility.Visible : Visibility.Collapsed;
        progress.IsIndeterminate = show && SystemParameters.ClientAreaAnimation;
    }

    private void AddLog(string line)
    {
        if (string.IsNullOrWhiteSpace(line)) return;
        log.AppendText(line + Environment.NewLine);
        details.Visibility = Visibility.Visible;
        log.ScrollToEnd();
    }

    private async Task<bool> AskForConfirmation(string action, string warning)
    {
        AddLog(warning);
        SetStatus("校验未通过", "请阅读风险提示。", "Error");
        ShowProgress(false);
        riskText.Text = warning;
        riskAnswer.Clear();
        riskProceed.IsEnabled = false;
        riskProceed.Content = action == "Install" ? "仍要安装" : "仍要恢复";
        confirmation = new TaskCompletionSource<bool>();
        riskPanel.Visibility = Visibility.Visible;
        riskPanel.BringIntoView();
        riskCancel.Focus();
        bool confirmed = await confirmation.Task;
        confirmation = null;
        riskPanel.Visibility = Visibility.Collapsed;
        if (confirmed)
        {
            SetStatus("正在处理", "正在按确认结果执行，请保持安装窗口打开。", "Gold");
            ShowProgress(true);
        }
        return confirmed;
    }

    private async void Run(string action)
    {
        if (busy) return;
        busy = true;
        actions.IsEnabled = browse.IsEnabled = elevate.IsEnabled = false;
        path.IsReadOnly = true;
        log.Clear();
        details.IsExpanded = false;
        details.Visibility = Visibility.Collapsed;
        maintenanceOffer.Visibility = Visibility.Collapsed;
        SetStatus("正在准备", "正在读取安装程序内置文件。", "Gold");
        ShowProgress(true);

        try
        {
            using (InstallerPackage package = await Task.Run(() => new InstallerPackage(action == "Install")))
                await RunInstaller(action, package.Script);
        }
        catch (Exception error)
        {
            SetStatus("操作未完成", error.Message, "Error");
        }
        finally
        {
            ShowProgress(false);
            path.IsReadOnly = false;
            actions.IsEnabled = browse.IsEnabled = elevate.IsEnabled = true;
            busy = false;
        }
    }

    private async Task RunInstaller(string action, string script)
    {
        SetStatus("正在校验微端", "正在检查安装目录和文件完整性。", "Gold");
        string powershell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
        var start = new ProcessStartInfo(powershell, "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + script + "\" -Action " + action + " -Gui")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            WorkingDirectory = AppDomain.CurrentDomain.BaseDirectory,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8
        };
        start.EnvironmentVariables["SGS_TOOLBOX_RESOURCES"] = path.Text.Trim();

        string failure = null;
        bool cancelled = false;
        using (Process installer = Process.Start(start))
        {
            Task<string> errors = installer.StandardError.ReadToEndAsync();
            string line;
            while ((line = await installer.StandardOutput.ReadLineAsync()) != null)
            {
                if (line.StartsWith(ConfirmMessage, StringComparison.Ordinal))
                {
                    cancelled = !await AskForConfirmation(action, line.Substring(ConfirmMessage.Length));
                    await installer.StandardInput.WriteLineAsync(cancelled ? "cancel" : "proceed");
                    installer.StandardInput.Close();
                }
                else if (line.StartsWith(TargetMessage, StringComparison.Ordinal))
                {
                    path.Text = line.Substring(TargetMessage.Length);
                }
                else if (line.StartsWith(ErrorMessage, StringComparison.Ordinal))
                {
                    failure = line.Substring(ErrorMessage.Length);
                }
                else if (line == ApplyMessage)
                {
                    SetStatus(action == "Install" ? "正在安装工具箱" : "正在恢复官方微端",
                        "正在写入微端文件，请保持安装窗口打开。", "Gold");
                }
                else
                {
                    AddLog(line);
                }
            }
            AddLog(await errors);
            await Task.Run(() => installer.WaitForExit());

            if (cancelled)
                SetStatus("操作已取消", "未修改微端文件。");
            else if (installer.ExitCode != 0)
                SetStatus("操作未完成", failure ?? "请查看操作详情后重试。", "Error");
            else if (action == "Install")
            {
                SetStatus("安装成功", "重新打开微端后生效。", "Success");
                maintenanceTarget = path.Text;
                maintenanceOffer.Visibility = Visibility.Visible;
                maintenanceOffer.BringIntoView();
                Find<Button>("SkipMaintenance").Focus();
            }
            else
                SetStatus("恢复操作完成", "工具箱设置和插件数据仍保存在本机。", "Success");
        }
    }
}
