using System;
using System.Collections.Generic;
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
using Ellipse = System.Windows.Shapes.Ellipse;
using WpfPath = System.Windows.Shapes.Path;
using System.Windows.Shell;
using Microsoft.Win32;

internal sealed class Installer
{
    private const string ConfirmMessage = "SGS_TOOLBOX_GUI_CONFIRM\t";
    private const string TargetMessage = "SGS_TOOLBOX_GUI_TARGET\t";
    private const string ErrorMessage = "SGS_TOOLBOX_GUI_ERROR\t";
    private const string ApplyMessage = "SGS_TOOLBOX_GUI_APPLY";
    private const int ImmersiveDarkMode = 20;
    private const int WindowCornerPreference = 33;
    private const int RoundCorners = 2;
    private const int AuthorizationCancelled = 1223;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    private readonly Window window;
    private readonly Border windowFrame;
    private readonly ScrollViewer mainScroll;
    private readonly WpfPath maximizeGlyph;

    private readonly RadioButton navDiagnose;
    private readonly RadioButton navClient;
    private readonly RadioButton navBrowser;
    private readonly Ellipse navClientDot;
    private readonly Ellipse navBrowserDot;
    private readonly UIElement pageDiagnose;
    private readonly UIElement pageClient;
    private readonly UIElement pageBrowser;

    private readonly UIElement diagnoseIntro;
    private readonly UIElement diagnoseResults;
    private readonly Ellipse resultSummaryDot;
    private readonly TextBlock resultSummaryTitle;
    private readonly TextBlock resultSummarySub;
    private readonly StackPanel diagnosticCards;
    private readonly Expander rawReportExpander;
    private readonly TextBox rawReportBox;
    private readonly Button diagnoseButton;
    private readonly Button diagnoseAgainButton;
    private readonly Button backupButton;
    private readonly Button backupAgainButton;
    private readonly Button copyReport;

    private readonly TextBox path;
    private readonly Button browse;
    private readonly Button elevate;
    private readonly Grid actions;
    private readonly Border riskPanel;
    private readonly TextBlock riskText;
    private readonly Button riskCancel;
    private readonly Button riskProceed;
    private readonly Border maintenanceOffer;

    private readonly StackPanel browserPanel;
    private readonly ListBox profiles;
    private readonly TextBlock profilesEmpty;
    private readonly RadioButton editionFull;
    private readonly RadioButton editionLite;
    private readonly RadioButton sourceBundled;
    private readonly RadioButton sourceOnline;
    private readonly bool hasFullScript;
    private readonly bool hasLiteScript;
    private readonly Button browserInstallButton;
    private readonly TextBlock browserHint;
    private readonly Border browserFeedback;
    private readonly TextBlock browserFeedbackTitle;
    private readonly TextBlock browserFeedbackBody;

    private readonly Ellipse statusDot;
    private readonly TextBlock statusTitle;
    private readonly TextBlock statusText;
    private readonly ProgressBar progress;
    private readonly Border logDrawer;
    private readonly Button logToggle;
    private readonly TextBox log;

    private string maintenanceTarget;
    private TaskCompletionSource<bool> confirmation;
    private bool busy;
    private string report;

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
            MessageBox.Show(error.Message, "无法打开工具箱安装与检测程序", MessageBoxButton.OK, MessageBoxImage.Error);
            return 1;
        }
    }

    private Installer(Window window, string initialPath)
    {
        this.window = window;
        FitWindowToWorkArea(window);

        windowFrame = Find<Border>("WindowFrame");
        mainScroll = Find<ScrollViewer>("MainScroll");
        maximizeGlyph = Find<WpfPath>("MaximizeGlyph");

        navDiagnose = Find<RadioButton>("NavDiagnose");
        navClient = Find<RadioButton>("NavClient");
        navBrowser = Find<RadioButton>("NavBrowser");
        navClientDot = Find<Ellipse>("NavClientDot");
        navBrowserDot = Find<Ellipse>("NavBrowserDot");
        pageDiagnose = Find<FrameworkElement>("PageDiagnose");
        pageClient = Find<FrameworkElement>("PageClient");
        pageBrowser = Find<FrameworkElement>("PageBrowser");

        diagnoseIntro = Find<FrameworkElement>("DiagnoseIntro");
        diagnoseResults = Find<FrameworkElement>("DiagnoseResults");
        resultSummaryDot = Find<Ellipse>("ResultSummaryDot");
        resultSummaryTitle = Find<TextBlock>("ResultSummaryTitle");
        resultSummarySub = Find<TextBlock>("ResultSummarySub");
        diagnosticCards = Find<StackPanel>("DiagnosticCards");
        rawReportExpander = Find<Expander>("RawReportExpander");
        rawReportBox = Find<TextBox>("RawReportBox");
        diagnoseButton = Find<Button>("Diagnose");
        diagnoseAgainButton = Find<Button>("DiagnoseAgain");
        backupButton = Find<Button>("Backup");
        backupAgainButton = Find<Button>("BackupAgain");
        copyReport = Find<Button>("CopyReport");

        path = Find<TextBox>("InstallPath");
        browse = Find<Button>("Browse");
        elevate = Find<Button>("Elevate");
        actions = Find<Grid>("Actions");
        riskPanel = Find<Border>("RiskPanel");
        riskText = Find<TextBlock>("RiskText");
        riskCancel = Find<Button>("RiskCancel");
        riskProceed = Find<Button>("RiskProceed");
        maintenanceOffer = Find<Border>("MaintenanceOffer");

        browserPanel = Find<StackPanel>("BrowserPanel");
        profiles = Find<ListBox>("Profiles");
        profilesEmpty = Find<TextBlock>("ProfilesEmpty");
        editionFull = Find<RadioButton>("EditionFull");
        editionLite = Find<RadioButton>("EditionLite");
        sourceBundled = Find<RadioButton>("SourceBundled");
        sourceOnline = Find<RadioButton>("SourceOnline");
        hasFullScript = InstallerPackage.HasBrowserScript("full");
        hasLiteScript = InstallerPackage.HasBrowserScript("lite");
        if (!hasFullScript && hasLiteScript) editionLite.IsChecked = true;
        browserInstallButton = Find<Button>("BrowserInstallButton");
        browserHint = Find<TextBlock>("BrowserHint");
        browserFeedback = Find<Border>("BrowserFeedback");
        browserFeedbackTitle = Find<TextBlock>("BrowserFeedbackTitle");
        browserFeedbackBody = Find<TextBlock>("BrowserFeedbackBody");

        statusDot = Find<Ellipse>("StatusDot");
        statusTitle = Find<TextBlock>("StatusTitle");
        statusText = Find<TextBlock>("StatusText");
        progress = Find<ProgressBar>("Progress");
        logDrawer = Find<Border>("LogDrawer");
        logToggle = Find<Button>("LogToggle");
        log = Find<TextBox>("Log");

        path.Text = initialPath;

        if (InstallerPackage.IsAdministrator)
        {
            Find<TextBlock>("PrivilegeText").Text = "管理员权限";
            Find<TextBlock>("PrivilegeText").Foreground = Res("Success");
            Find<Border>("PrivilegePill").Background = Res("SuccessTint");
            Find<Border>("PrivilegePill").BorderBrush = Res("SuccessBorder");
        }
        else
        {
            Find<Border>("AdministratorNotice").Visibility = Visibility.Visible;
        }

#if TOOLBOX_BETA
        window.Title = "BETA · " + window.Title;
#endif
        bool isMaintenance = InstallerPackage.IsMaintenance;
        if (isMaintenance)
        {
            Find<Button>("Install").Visibility = Find<Button>("Documentation").Visibility = Visibility.Collapsed;
            Find<FrameworkElement>("DetectorHint").Visibility = Visibility.Visible;
            Find<TextBlock>("EditionBadgeText").Text = "检测与维护";
            Find<TextBlock>("ClientBundleLabel").Text = "维护模式 · 不含微端安装包";
        }
        else
        {
            string bundle = InstallerPackage.BundleLabel();
#if TOOLBOX_BETA
            bundle = "BETA · " + bundle;
#endif
            Find<TextBlock>("EditionBadgeText").Text = bundle;
            Find<TextBlock>("ClientBundleLabel").Text = "内置 " + bundle;
        }

        window.SourceInitialized += (sender, args) => ApplyWindowChromeEffects(window);
        window.StateChanged += (sender, args) =>
        {
            bool maximized = window.WindowState == WindowState.Maximized;
            windowFrame.Padding = maximized ? new Thickness(7) : new Thickness(0);
            windowFrame.BorderThickness = maximized ? new Thickness(0) : new Thickness(1);
            maximizeGlyph.Data = Geometry.Parse(maximized
                ? "M 2.5,0.5 H 9.5 V 7.5 M 0.5,2.5 H 7.5 V 9.5 H 0.5 Z"
                : "M 0.5,0.5 H 9.5 V 9.5 H 0.5 Z");
        };

        Find<Button>("MinimizeWindow").Click += (sender, args) => window.WindowState = WindowState.Minimized;
        Find<Button>("MaximizeWindow").Click += (sender, args) =>
            window.WindowState = window.WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized;
        Find<Button>("CloseWindow").Click += (sender, args) => window.Close();

        navDiagnose.Checked += (sender, args) => ShowPage("Diagnose");
        navClient.Checked += (sender, args) => ShowPage("Client");
        navBrowser.Checked += (sender, args) => ShowPage("Browser");

        diagnoseButton.Click += (sender, args) => Inspect(null);
        diagnoseAgainButton.Click += (sender, args) => Inspect(null);
        RoutedEventHandler pickBackup = (sender, args) =>
        {
            var picker = new OpenFileDialog { Title = "检查篡改猴导出的脚本", Filter = "脚本备份 (*.zip)|*.zip" };
            if (picker.ShowDialog(window) == true) Inspect(picker.FileName);
        };
        backupButton.Click += pickBackup;
        backupAgainButton.Click += pickBackup;
        copyReport.Click += (sender, args) =>
        {
            try
            {
                Clipboard.SetText(report ?? "");
                SetStatus("报告已复制", "分享前请核对配置名称和脚本名称。", "Success");
            }
            catch (Exception error)
            {
                SetStatus("复制失败", error.Message, "Error");
            }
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

        Find<Button>("RefreshBrowsers").Click += (sender, args) =>
        {
            RefreshProfiles();
            SetStatus("已刷新浏览器配置", profiles.Items.Count > 0
                ? string.Format("共发现 {0} 个可用浏览器配置。", profiles.Items.Count)
                : "未找到支持的浏览器配置。");
        };
        editionFull.Checked += (sender, args) => UpdateBrowserInstallLabel();
        editionLite.Checked += (sender, args) => UpdateBrowserInstallLabel();
        sourceOnline.Checked += (sender, args) => UpdateSourceHint();
        sourceBundled.Checked += (sender, args) => UpdateSourceHint();
        browserInstallButton.Click += (sender, args) => BrowserInstall(editionLite.IsChecked == true ? "Lite" : "Full");

        logToggle.Click += (sender, args) => ToggleLogDrawer(logDrawer.Visibility != Visibility.Visible);
        Find<Button>("HideLogDrawer").Click += (sender, args) => ToggleLogDrawer(false);

        riskProceed.Click += (sender, args) =>
        {
            if (confirmation != null) confirmation.TrySetResult(true);
        };
        riskCancel.Click += (sender, args) =>
        {
            if (confirmation != null) confirmation.TrySetResult(false);
        };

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

        window.Closed += (sender, args) => MaintenanceDownload.CloseHostedScripts();
        RefreshProfiles();
        UpdateBrowserInstallLabel();
        SwitchTab(isMaintenance ? "Diagnose" : "Client");
        if (!isMaintenance) SetStatus("准备就绪", "请退出微端后安装，或切换到「检测」检查现有环境。");
    }

    private static void FitWindowToWorkArea(Window target)
    {
        Rect area = SystemParameters.WorkArea;
        if (area.Width > 200 && target.Width > area.Width - 48)
            target.Width = Math.Max(target.MinWidth, area.Width - 48);
        if (area.Height > 200 && target.Height > area.Height - 48)
            target.Height = Math.Max(target.MinHeight, area.Height - 48);
    }

    private static void ApplyWindowChromeEffects(Window target)
    {
        if (SystemParameters.HighContrast) return;
        IntPtr handle = new WindowInteropHelper(target).Handle;
        int dark = 1;
        int round = RoundCorners;
        DwmSetWindowAttribute(handle, ImmersiveDarkMode, ref dark, sizeof(int));
        DwmSetWindowAttribute(handle, WindowCornerPreference, ref round, sizeof(int));
    }

    private Brush Res(string key)
    {
        return (Brush)window.Resources[key];
    }

    private void SwitchTab(string key)
    {
        if (key == "Diagnose") navDiagnose.IsChecked = true;
        else if (key == "Client") navClient.IsChecked = true;
        else if (key == "Browser") navBrowser.IsChecked = true;
        ShowPage(key);
    }

    private void ShowPage(string key)
    {
        pageDiagnose.Visibility = key == "Diagnose" ? Visibility.Visible : Visibility.Collapsed;
        pageClient.Visibility = key == "Client" ? Visibility.Visible : Visibility.Collapsed;
        pageBrowser.Visibility = key == "Browser" ? Visibility.Visible : Visibility.Collapsed;
        mainScroll.ScrollToTop();
    }

    private void UpdateBrowserInstallLabel()
    {
        bool lite = editionLite.IsChecked == true;
        bool bundled = lite ? hasLiteScript : hasFullScript;
        browserInstallButton.Content = lite ? "安装或更新 Lite" : "安装或更新 Full";
        Find<Border>("BrowserSourceOptions").Visibility = bundled ? Visibility.Visible : Visibility.Collapsed;
        if (bundled) sourceBundled.IsChecked = true;
        else sourceOnline.IsChecked = true;
        UpdateSourceHint();
    }

    private void UpdateSourceHint()
    {
        bool bundled = editionLite.IsChecked == true ? hasLiteScript : hasFullScript;
        Find<TextBlock>("BrowserSourceHint").Text = !bundled
#if TOOLBOX_BETA
            ? "此版本未随包附带，将从公测站下载。"
#else
            ? "此版本未随包附带，将在线加速下载。"
#endif
            : sourceOnline.IsChecked == true ? "优先下载最新版。网络不可用时使用内置脚本。"
            : "使用随包脚本，无需下载。若内置脚本损坏，将尝试在线下载。";
    }

    private void ToggleLogDrawer(bool visible)
    {
        logDrawer.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
        logToggle.Content = visible ? "收起详情" : "操作详情";
        if (visible) log.ScrollToEnd();
    }

    private string SelectedProfileTarget()
    {
        var item = profiles.SelectedItem as ListBoxItem;
        return item == null ? null : item.Tag as string;
    }

    private void RefreshProfiles()
    {
        string selected = SelectedProfileTarget();
        string[] targets;
        try { targets = MaintenanceBrowser.Targets(); }
        catch (Exception) { targets = new string[0]; }

        profiles.Items.Clear();
        int selectedIndex = -1;
        for (int i = 0; i < targets.Length; i++)
        {
            string target = targets[i];
            if (string.Equals(target, selected, StringComparison.Ordinal)) selectedIndex = i;
            profiles.Items.Add(BuildProfileListItem(target));
        }

        if (targets.Length > 0)
            profiles.SelectedIndex = selectedIndex >= 0 ? selectedIndex : 0;

        bool available = targets.Length != 0;
        profilesEmpty.Visibility = available ? Visibility.Collapsed : Visibility.Visible;
        browserInstallButton.IsEnabled = available;
        editionFull.IsEnabled = editionLite.IsEnabled = available;
        browserHint.Text = available
            ? "未安装篡改猴时会先打开扩展商店。安装或更新后请刷新游戏页面。"
            : "未找到 Chrome、Edge 或 Firefox。安装浏览器后可点击右上角刷新。";
    }

    private ListBoxItem BuildProfileListItem(string target)
    {
        string browserName = target;
        string profileName = "";
        int split = target.IndexOf(" · ", StringComparison.Ordinal);
        if (split >= 0)
        {
            browserName = target.Substring(0, split);
            profileName = target.Substring(split + 3);
        }

        var row = new Grid();
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        UIElement icon = BuildBrowserIcon(browserName, 20);
        var iconWrap = new Border
        {
            Margin = new Thickness(0, 0, 11, 0),
            VerticalAlignment = VerticalAlignment.Center,
            Child = icon
        };

        var primary = new TextBlock
        {
            Text = string.IsNullOrEmpty(profileName) ? browserName : profileName,
            FontSize = 14,
            FontWeight = FontWeights.SemiBold,
            Foreground = Res("TextPrimary"),
            TextTrimming = TextTrimming.CharacterEllipsis,
            VerticalAlignment = VerticalAlignment.Center
        };

        var secondary = new TextBlock
        {
            Text = string.IsNullOrEmpty(profileName) ? "" : browserName,
            FontSize = 12.5,
            Foreground = Res("TextFaint"),
            Margin = new Thickness(12, 0, 0, 0),
            VerticalAlignment = VerticalAlignment.Center
        };

        Grid.SetColumn(iconWrap, 0);
        Grid.SetColumn(primary, 1);
        Grid.SetColumn(secondary, 2);
        row.Children.Add(iconWrap);
        row.Children.Add(primary);
        row.Children.Add(secondary);

        return new ListBoxItem { Tag = target, Content = row, ToolTip = target };
    }

    private static UIElement BuildBrowserIcon(string name, double size)
    {
        var canvas = new Canvas { Width = 24, Height = 24 };
        string lower = (name ?? "").ToLowerInvariant();

        if (lower.Contains("chrome"))
        {
            // Google Chrome: Red top, Yellow right, Green bottom-left, White ring + Blue core
            canvas.Children.Add(new WpfPath
            {
                Data = Geometry.Parse("M 12,1.5 A 10.5,10.5 0 0 1 21.1,6.75 L 12,6.75 A 5.25,5.25 0 0 0 7.45,9.38 L 2.9,6.75 A 10.5,10.5 0 0 1 12,1.5 Z"),
                Fill = BrushFromHex("#EA4335")
            });
            canvas.Children.Add(new WpfPath
            {
                Data = Geometry.Parse("M 21.1,6.75 A 10.5,10.5 0 0 1 12,22.5 L 16.55,14.62 A 5.25,5.25 0 0 0 12,6.75 Z"),
                Fill = BrushFromHex("#FBBC05")
            });
            canvas.Children.Add(new WpfPath
            {
                Data = Geometry.Parse("M 12,22.5 A 10.5,10.5 0 0 1 2.9,6.75 L 7.45,14.62 A 5.25,5.25 0 0 0 16.55,14.62 Z"),
                Fill = BrushFromHex("#34A853")
            });
            var halo = new Ellipse { Width = 10.6, Height = 10.6, Fill = BrushFromHex("#F9FAFB") };
            Canvas.SetLeft(halo, 6.7);
            Canvas.SetTop(halo, 6.7);
            canvas.Children.Add(halo);

            var core = new Ellipse { Width = 7.6, Height = 7.6, Fill = BrushFromHex("#4285F4") };
            Canvas.SetLeft(core, 8.2);
            Canvas.SetTop(core, 8.2);
            canvas.Children.Add(core);
        }
        else if (lower.Contains("edge"))
        {
            // Microsoft Edge: Signature blue-to-teal wave swirl
            var baseCircle = new Ellipse { Width = 21, Height = 21, Fill = BrushFromHex("#0F6CBD") };
            Canvas.SetLeft(baseCircle, 1.5);
            Canvas.SetTop(baseCircle, 1.5);
            canvas.Children.Add(baseCircle);

            canvas.Children.Add(new WpfPath
            {
                Data = Geometry.Parse("M 3.2,10.5 C 4.2,4.4 10.5,1.5 16.2,3.4 C 20.6,4.9 22.8,9.6 21.6,13.9 C 20.8,11.0 17.8,9.2 14.3,9.6 C 11.4,10.0 9.6,12.2 10.2,14.9 C 7.2,14.8 4.4,13.1 3.2,10.5 Z"),
                Fill = BrushFromHex("#38BDF8")
            });
            canvas.Children.Add(new WpfPath
            {
                Data = Geometry.Parse("M 5.6,19.4 C 2.1,16.1 2.1,9.7 6.3,6.6 C 4.6,10.0 5.5,14.3 9.0,16.2 C 12.2,18.0 16.6,17.4 19.8,15.3 C 17.5,20.6 10.7,22.9 5.6,19.4 Z"),
                Fill = BrushFromHex("#2DD4BF")
            });
            var innerCut = new Ellipse { Width = 7.4, Height = 7.4, Fill = BrushFromHex("#131519") };
            Canvas.SetLeft(innerCut, 8.8);
            Canvas.SetTop(innerCut, 9.2);
            canvas.Children.Add(innerCut);
        }
        else if (lower.Contains("firefox"))
        {
            // Mozilla Firefox: Indigo globe embraced by fiery orange-gold fox swirl
            var globe = new Ellipse { Width = 13.6, Height = 13.6, Fill = BrushFromHex("#4F46E5") };
            Canvas.SetLeft(globe, 5.4);
            Canvas.SetTop(globe, 5.4);
            canvas.Children.Add(globe);

            canvas.Children.Add(new WpfPath
            {
                Data = Geometry.Parse("M 18.8,5.6 C 22.4,9.0 22.8,15.2 19.2,19.2 C 15.2,23.2 8.2,23.2 4.4,18.9 C 1.0,15.0 1.3,8.5 5.6,4.8 C 4.1,8.8 5.2,13.8 8.8,16.1 C 12.1,18.2 16.5,16.7 17.5,13.0 C 18.2,10.5 17.2,7.9 15.2,6.6 C 16.6,6.1 17.8,5.8 18.8,5.6 Z"),
                Fill = BrushFromHex("#F97316")
            });
            canvas.Children.Add(new WpfPath
            {
                Data = Geometry.Parse("M 14.5,2.5 C 18.0,3.2 20.6,6.0 21.2,9.8 C 19.5,7.4 16.8,6.3 14.2,6.8 C 15.2,5.3 15.2,3.8 14.5,2.5 Z"),
                Fill = BrushFromHex("#FBBF24")
            });
        }
        else if (lower.Contains("qq"))
        {
            // QQ Browser: Sky-blue globe with crisp white orbital sweep & yellow dot
            var orb = new Ellipse { Width = 20.6, Height = 20.6, Fill = BrushFromHex("#1D9BF0") };
            Canvas.SetLeft(orb, 1.7);
            Canvas.SetTop(orb, 1.7);
            canvas.Children.Add(orb);

            canvas.Children.Add(new WpfPath
            {
                Data = Geometry.Parse("M 3.5,14.8 C 7.2,18.5 14.4,17.2 18.8,11.6 C 20.1,9.9 20.8,8.1 20.9,6.6"),
                Stroke = BrushFromHex("#F8FAFC"),
                StrokeThickness = 2.4,
                StrokeStartLineCap = PenLineCap.Round,
                StrokeEndLineCap = PenLineCap.Round
            });
            var accent = new Ellipse { Width = 5.2, Height = 5.2, Fill = BrushFromHex("#FACC15") };
            Canvas.SetLeft(accent, 14.6);
            Canvas.SetTop(accent, 5.2);
            canvas.Children.Add(accent);
        }
        else
        {
            canvas.Children.Add(new WpfPath
            {
                Data = Geometry.Parse("M 12,2.5 A 9.5,9.5 0 1 0 12,21.5 A 9.5,9.5 0 1 0 12,2.5 Z M 2.8,12 H 21.2 M 12,2.5 C 14.8,5.2 16,8.4 16,12 C 16,15.6 14.8,18.8 12,21.5 C 9.2,18.8 8,15.6 8,12 C 8,8.4 9.2,5.2 12,2.5 Z"),
                Stroke = BrushFromHex("#9CA3AF"),
                StrokeThickness = 1.6
            });
        }

        return new Viewbox
        {
            Width = size,
            Height = size,
            Stretch = Stretch.Uniform,
            Child = canvas
        };
    }

    private void SetBusy(bool value)
    {
        busy = value;
        actions.IsEnabled = browse.IsEnabled = elevate.IsEnabled = !value;
        browserPanel.IsEnabled = !value;
        diagnoseButton.IsEnabled = diagnoseAgainButton.IsEnabled = !value;
        backupButton.IsEnabled = backupAgainButton.IsEnabled = copyReport.IsEnabled = !value;
        Find<Button>("DownloadInstaller").IsEnabled = Find<Button>("Documentation").IsEnabled = !value;
        maintenanceOffer.IsEnabled = !value;
        path.IsReadOnly = value;
        ShowProgress(value);
    }

    private async void BrowserInstall(string edition)
    {
        string target = SelectedProfileTarget();
        if (busy || target == null) return;
        SetBusy(true);
        browserFeedback.Visibility = Visibility.Collapsed;
        try
        {
            SetStatus("正在检查浏览器配置", target, "Gold");
            bool preferOnline = sourceOnline.IsChecked == true;
            string message = await Task.Run(() => MaintenanceBrowser.Install(target, edition, preferOnline));
            SetStatus("请在浏览器中继续", "已唤起 " + target + "，请按页面指引完成确认。", "Success");
            ShowBrowserFeedback("请在浏览器中继续", message, false);
        }
        catch (Exception error)
        {
            SetStatus("无法打开浏览器", error.Message, "Error");
            ShowBrowserFeedback("无法打开浏览器", error.Message, true);
        }
        finally
        {
            SetBusy(false);
        }
    }

    private void ShowBrowserFeedback(string title, string body, bool isError)
    {
        browserFeedbackTitle.Text = title;
        browserFeedbackTitle.Foreground = isError ? Res("Error") : Res("Gold");
        browserFeedbackBody.Text = body;
        browserFeedback.Background = isError ? Res("ErrorTint") : Res("BgSurface");
        browserFeedback.BorderBrush = isError ? Res("ErrorBorder") : Res("BorderStrong");
        browserFeedback.Visibility = Visibility.Visible;
        browserFeedback.BringIntoView();
    }

    private async void Inspect(string backup)
    {
        if (busy) return;
        SwitchTab("Diagnose");
        SetBusy(true);
        string selected = path.Text;
        SetStatus("正在检测", backup == null ? "读取本机微端与浏览器文件，结果仅显示在此窗口。" : "正在分析篡改猴脚本备份文件。", "Gold");
        try
        {
            if (backup == null) RefreshProfiles();
            string browserReport = null;
            string clientReport = null;
            string backupReport = null;

            await Task.Run(() =>
            {
                if (backup != null)
                {
                    backupReport = MaintenanceScripts.FromBackup(backup);
                    return;
                }
                try { browserReport = MaintenanceBrowser.Diagnose(); }
                catch (Exception) { browserReport = "浏览器检查\r\n浏览器检查未完成。请核对配置目录权限。"; }
                try { clientReport = MaintenanceCheck.Diagnose(selected); }
                catch (Exception) { clientReport = "Windows 微端检测\r\n微端脚本结论：结论不确定（请检查目录和系统权限后重试）"; }
            });

            report = backup != null
                ? backupReport
                : browserReport + Environment.NewLine + Environment.NewLine + clientReport;

            rawReportBox.Text = report;
            rawReportExpander.IsExpanded = false;
            rawReportBox.ScrollToHome();

            RenderDiagnosticCards(browserReport, clientReport, backupReport);

            diagnoseIntro.Visibility = Visibility.Collapsed;
            diagnoseResults.Visibility = Visibility.Visible;
            mainScroll.ScrollToTop();
            SetStatus("检测完成", "结果已按微端与各浏览器配置独立展示；如需发给他人排查，可点击「复制报告」。", "Success");
        }
        catch (Exception error)
        {
            SetStatus("检测未完成", error.Message, "Error");
        }
        finally
        {
            SetBusy(false);
        }
    }

    private void RenderDiagnosticCards(string browserReport, string clientReport, string backupReport)
    {
        diagnosticCards.Children.Clear();

        if (backupReport != null)
        {
            string severity;
            UIElement card = BuildBackupCard(backupReport, out severity);
            diagnosticCards.Children.Add(card);
            ApplySummaryHeader("脚本备份检查完成", "仅反映导出时的脚本清单，启用状态请在浏览器内核对。", severity);
            return;
        }

        string clientSeverity;
        UIElement clientCard = BuildClientDiagnosticCard(clientReport ?? "", out clientSeverity);
        diagnosticCards.Children.Add(clientCard);

        string browserOverall;
        int errorProfiles, warnProfiles, okProfiles;
        List<UIElement> browserCards = BuildBrowserDiagnosticCards(browserReport ?? "",
            out browserOverall, out errorProfiles, out warnProfiles, out okProfiles);
        foreach (UIElement card in browserCards)
            diagnosticCards.Children.Add(card);

        UpdateNavDot(navClientDot, clientSeverity);
        UpdateNavDot(navBrowserDot, browserOverall);

        int clientIssues = clientSeverity == "ok" ? 0 : 1;
        int totalAttention = clientIssues + errorProfiles + warnProfiles;
        string overall = CombineSeverity(clientSeverity, browserOverall);

        if (totalAttention == 0 && overall == "ok")
        {
            ApplySummaryHeader("检测完成 · 未发现明显异常",
                okProfiles > 0
                    ? string.Format("微端及 {0} 个已配置浏览器环境状态正常。分享报告前请核对配置与脚本名称。", okProfiles)
                    : "微端状态正常。分享报告前请核对配置与脚本名称。",
                "ok");
        }
        else if (overall == "error")
        {
            ApplySummaryHeader(
                string.Format("检测完成 · 发现 {0} 处需处理项", totalAttention),
                "浏览器已按配置彼此隔离展示，请对照对应配置卡片查看原因与处理建议。",
                "error");
        }
        else
        {
            ApplySummaryHeader(
                string.Format("检测完成 · 有 {0} 处需核对", totalAttention),
                "各浏览器配置已独立列出，请仅核对你玩游戏所用的配置。",
                "warn");
        }
    }

    private void UpdateNavDot(Ellipse dot, string severity)
    {
        if (severity == "error")
        {
            dot.Fill = Res("ErrorDot");
            dot.Visibility = Visibility.Visible;
        }
        else if (severity == "warn")
        {
            dot.Fill = Res("WarningDot");
            dot.Visibility = Visibility.Visible;
        }
        else
        {
            dot.Visibility = Visibility.Collapsed;
        }
    }

    private void ApplySummaryHeader(string title, string sub, string severity)
    {
        resultSummaryTitle.Text = title;
        resultSummarySub.Text = sub;
        resultSummaryDot.Fill = SeverityDotBrush(severity);
    }

    private static string CombineSeverity(string a, string b)
    {
        if (a == "error" || b == "error") return "error";
        if (a == "warn" || b == "warn") return "warn";
        return "ok";
    }

    private UIElement BuildClientDiagnosticCard(string text, out string severity)
    {
        const string prefix = "微端脚本结论：";
        severity = "warn";
        var chips = new List<KeyValuePair<string, string>>();
        var findings = new List<FindingLine>();
        string conclusion = null;
        foreach (string raw in SplitLines(text))
        {
            string line = raw.Trim();
            if (line.Length == 0 || line == "Windows 微端检测") continue;
            if (line.StartsWith(prefix, StringComparison.Ordinal))
            {
                conclusion = line.Substring(prefix.Length);
                severity = conclusion.StartsWith("检测到明确的小抄脚本", StringComparison.Ordinal) ? "error" :
                    conclusion == "未发现未知脚本（已通过完整性校验）" ? "ok" : "warn";
            }
            else if (line.StartsWith("SGSOL.exe 文件版本：", StringComparison.Ordinal))
                chips.Add(new KeyValuePair<string, string>("微端版本", line.Substring("SGSOL.exe 文件版本：".Length)));
            else if (line.StartsWith("安装记录中的核心版本：", StringComparison.Ordinal))
                chips.Add(new KeyValuePair<string, string>("已装工具箱", line.Substring("安装记录中的核心版本：".Length)));
            else if (line.StartsWith("微端进程：", StringComparison.Ordinal))
                chips.Add(new KeyValuePair<string, string>("进程状态", line.Substring("微端进程：".Length)));
            else
                findings.Add(new FindingLine("info", line));
        }
        findings.Insert(0, new FindingLine(severity, conclusion ?? "结论不确定（未取得完整的检测结果）"));
        string badgeText = severity == "ok" ? "未发现未知脚本" : severity == "warn" ? "需核对" : "检测到小抄";
        bool showJump = severity != "ok" || !InstallerPackage.IsMaintenance;
        string jumpText = severity == "ok" ? "前往微端页安装 →" : "前往微端页查看 →";

        var body = new StackPanel();
        if (chips.Count > 0)
            body.Children.Add(BuildChipWrap(chips));

        foreach (FindingLine item in findings)
            body.Children.Add(BuildFindingRow(item.Severity, item.Text));

        var monitorIcon = new WpfPath
        {
            Data = Geometry.Parse("M 2.5,3 H 15.5 C 16.2,3 16.8,3.6 16.8,4.3 V 12.2 C 16.8,12.9 16.2,13.5 15.5,13.5 H 2.5 C 1.8,13.5 1.2,12.9 1.2,12.2 V 4.3 C 1.2,3.6 1.8,3 2.5,3 Z M 6,16.5 H 12 M 9,13.5 V 16.5"),
            Stroke = Res("Gold"),
            StrokeThickness = 1.5,
            StrokeStartLineCap = PenLineCap.Round,
            StrokeEndLineCap = PenLineCap.Round,
            StrokeLineJoin = PenLineJoin.Round,
            Width = 18,
            Height = 18
        };

        return BuildSectionCard(monitorIcon, "Windows 微端", null, badgeText, severity, body,
            showJump ? jumpText : null,
            showJump ? (Action)(() => SwitchTab("Client")) : null);
    }

    private List<UIElement> BuildBrowserDiagnosticCards(string text, out string overallSeverity,
        out int errorProfiles, out int warnProfiles, out int okProfiles)
    {
        overallSeverity = "ok";
        errorProfiles = 0;
        warnProfiles = 0;
        okProfiles = 0;

        var cards = new List<UIElement>();
        var lines = SplitLines(text);
        var browsers = new List<BrowserBlock>();
        var missingBrowsers = new List<string>();
        var topErrors = new List<string>();
        BrowserBlock currentBrowser = null;
        ProfileBlock currentProfile = null;

        foreach (string raw in lines)
        {
            if (string.IsNullOrWhiteSpace(raw)) continue;
            string trimmed = raw.Trim();
            if (trimmed == "浏览器检查") continue;
            if (trimmed.StartsWith("请在玩游戏所用的浏览器配置中检查", StringComparison.Ordinal) ||
                trimmed.StartsWith("对于提供「允许用户脚本」的浏览器", StringComparison.Ordinal))
                continue;

            int indent = CountLeadingSpaces(raw);
            if (indent == 0)
            {
                currentProfile = null;
                if (trimmed.EndsWith(" · 未检测到浏览器", StringComparison.Ordinal))
                {
                    missingBrowsers.Add(trimmed.Substring(0, trimmed.Length - " · 未检测到浏览器".Length));
                    currentBrowser = null;
                }
                else if (trimmed.Contains("未完成") || trimmed.Contains("核对配置目录权限"))
                {
                    topErrors.Add(trimmed);
                    currentBrowser = null;
                }
                else
                {
                    string bName, bVer;
                    SplitBrowserTitle(trimmed, out bName, out bVer);
                    currentBrowser = new BrowserBlock { Name = bName, Version = bVer };
                    browsers.Add(currentBrowser);
                }
            }
            else if (indent == 2 && currentBrowser != null)
            {
                int sep = trimmed.IndexOf(" · ", StringComparison.Ordinal);
                if (sep > 0)
                {
                    string pName = trimmed.Substring(0, sep);
                    string pState = trimmed.Substring(sep + 3);
                    currentProfile = new ProfileBlock
                    {
                        Name = pName,
                        ExtensionStateText = pState,
                        ExtensionSeverity = ClassifyBrowserState(pState)
                    };
                    currentBrowser.Profiles.Add(currentProfile);
                }
                else
                {
                    currentBrowser.Notes.Add(trimmed);
                }
            }
            else if (indent >= 4 && currentBrowser != null && currentProfile != null)
            {
                ScriptFinding script = ParseScriptFinding(trimmed);
                if (script != null)
                {
                    currentProfile.Scripts.Add(script);
                }
                else if (trimmed.StartsWith("篡改猴版本 ", StringComparison.Ordinal))
                {
                    currentProfile.TampermonkeyVersion = trimmed.Substring("篡改猴版本 ".Length);
                }
                else if (trimmed.Contains("网站访问权限受限") || trimmed.Contains("检测到多个篡改猴扩展"))
                {
                    currentProfile.PermissionNotes.Add(new FindingLine("warn", trimmed));
                }
                else if (IsUncertainScriptNote(trimmed) || trimmed.Contains("篡改猴管理面板核对已装脚本"))
                {
                    currentProfile.ScriptNotes.Add(new FindingLine("warn", trimmed));
                }
                else if (trimmed.Contains("独立权限记录"))
                {
                    currentProfile.PermissionNotes.Add(new FindingLine("info", trimmed));
                }
                else if (trimmed.Contains("未发现经典版工具箱"))
                {
                    currentProfile.MissingToolbox = true;
                    currentProfile.ScriptNotes.Add(new FindingLine("warn", trimmed));
                }
                else if (trimmed.Contains("停用的脚本也列入排查") || trimmed.Contains("未发现已知小抄"))
                {
                    currentProfile.ScriptNotes.Add(new FindingLine("info", trimmed));
                }
                else
                {
                    currentProfile.PermissionNotes.Add(new FindingLine("info", trimmed));
                }
            }
        }

        if (topErrors.Count > 0)
        {
            overallSeverity = "warn";
            warnProfiles++;
            var errBody = new StackPanel();
            foreach (string err in topErrors)
                errBody.Children.Add(BuildFindingRow("warn", err));
            cards.Add(BuildSectionCard(BuildBrowserIcon("", 20), "浏览器检查", null, "未完成", "warn", errBody, null, null));
        }

        if (browsers.Count == 0 && topErrors.Count == 0)
        {
            overallSeverity = "warn";
            warnProfiles++;
            var emptyBody = new StackPanel();
            emptyBody.Children.Add(BuildFindingRow("warn", "未检测到 Chrome、Edge、Firefox 或 QQ 浏览器。"));
            cards.Add(BuildSectionCard(BuildBrowserIcon("", 20), "浏览器与扩展权限", null, "未检测到", "warn", emptyBody, null, null));
        }

        foreach (BrowserBlock browser in browsers)
        {
            int bErrors = 0, bWarns = 0, bOk = 0, bIdle = 0;
            var body = new StackPanel();

            foreach (string note in browser.Notes)
                body.Children.Add(BuildMutedNote(note, 0, 8));

            for (int i = 0; i < browser.Profiles.Count; i++)
            {
                ProfileBlock p = browser.Profiles[i];
                string pSeverity, pBadge;
                EvaluateProfileConclusion(p, out pSeverity, out pBadge);

                if (pSeverity == "error") { bErrors++; errorProfiles++; }
                else if (pSeverity == "warn") { bWarns++; warnProfiles++; }
                else if (pSeverity == "ok") { bOk++; okProfiles++; }
                else { bIdle++; }

                body.Children.Add(BuildIsolatedProfileCard(p, pSeverity, pBadge, i == 0 ? 0 : 10));
            }

            string bSeverity = bErrors > 0 ? "error" : bWarns > 0 ? "warn" : bOk > 0 ? "ok" : "neutral";
            if (bSeverity == "error" || bSeverity == "warn")
                overallSeverity = CombineSeverity(overallSeverity, bSeverity);

            string bBadge;
            if (bErrors > 0 && bWarns > 0) bBadge = string.Format("{0} 异常 · {1} 需核对", bErrors, bWarns);
            else if (bErrors > 0) bBadge = string.Format("{0} 个配置异常", bErrors);
            else if (bWarns > 0) bBadge = string.Format("{0} 个配置需核对", bWarns);
            else if (bOk > 0) bBadge = string.Format("{0} 个配置正常", bOk);
            else bBadge = string.Format("{0} 个配置未装扩展", bIdle);

            bool isQq = browser.Name.IndexOf("QQ", StringComparison.OrdinalIgnoreCase) >= 0;
            bool showJump = !isQq && (bErrors > 0 || bWarns > 0 || bOk == 0);

            cards.Add(BuildSectionCard(
                BuildBrowserIcon(browser.Name, 22),
                browser.Name,
                browser.Version,
                bBadge,
                bSeverity,
                body,
                showJump ? "前往浏览器页安装 →" : null,
                showJump ? (Action)(() => SwitchTab("Browser")) : null));
        }

        if (missingBrowsers.Count > 0)
        {
            var missingRow = new WrapPanel { VerticalAlignment = VerticalAlignment.Center };
            missingRow.Children.Add(new TextBlock
            {
                Text = "未检测到浏览器：",
                FontSize = 12.5,
                Foreground = Res("TextFaint"),
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 6, 0)
            });
            for (int i = 0; i < missingBrowsers.Count; i++)
            {
                var pill = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
                var iconWrap = new Border { Opacity = 0.55, Margin = new Thickness(0, 0, 5, 0), Child = BuildBrowserIcon(missingBrowsers[i], 14) };
                pill.Children.Add(iconWrap);
                pill.Children.Add(new TextBlock
                {
                    Text = missingBrowsers[i],
                    FontSize = 12.5,
                    Foreground = Res("TextFaint"),
                    VerticalAlignment = VerticalAlignment.Center
                });
                missingRow.Children.Add(new Border
                {
                    Background = Res("BgSurface"),
                    BorderBrush = Res("BorderSubtle"),
                    BorderThickness = new Thickness(1),
                    CornerRadius = new CornerRadius(6),
                    Padding = new Thickness(8, 3, 9, 3),
                    Margin = new Thickness(0, 2, 8, 2),
                    Child = pill
                });
            }
            cards.Add(new Border
            {
                Margin = new Thickness(0, 2, 0, 6),
                Padding = new Thickness(2, 4, 2, 4),
                Child = missingRow
            });
        }

        return cards;
    }

    private static ScriptFinding ParseScriptFinding(string line)
    {
        int split = line.IndexOf(" · ", StringComparison.Ordinal);
        if (split < 0) return null;
        string kind = line.Substring(0, split);
        if (kind != "工具箱" && kind != "疑似小抄" && kind != "同站脚本待核对" && kind != "未知脚本") return null;
        string detail = line.Substring(split + 3);
        // Summarize writes the actual state last. A script name may itself contain “已启用”.
        bool enabled = detail.EndsWith(" 已启用", StringComparison.Ordinal);
        string level = !enabled || kind == "未知脚本" ? "warn" : kind == "工具箱" ? "ok" : "error";
        return new ScriptFinding(level, kind, null, detail);
    }

    private static bool IsUncertainScriptNote(string note)
    {
        return note.Contains("未知") || note.Contains("无法识别") || note.Contains("脚本清单不可读") ||
            note.Contains("未读到") || note.Contains("有多个工具箱脚本") || note.Contains("条目过多");
    }

    private static void EvaluateProfileConclusion(ProfileBlock p, out string severity, out string badge)
    {
        bool needsReview = false, hasToolbox = false;
        foreach (ScriptFinding s in p.Scripts)
        {
            if (s.Severity == "error")
            {
                severity = "error";
                badge = s.Tag == "疑似小抄" ? "疑似小抄已启用" : "同站脚本已启用";
                return;
            }
            if (s.Severity == "warn") needsReview = true;
            if (s.Tag == "工具箱") hasToolbox = true;
        }

        bool hasPermWarn = false;
        foreach (FindingLine n in p.PermissionNotes)
            if (n.Severity == "warn") hasPermWarn = true;

        bool hasScriptWarn = false;
        foreach (FindingLine n in p.ScriptNotes)
            if (n.Severity == "warn") hasScriptWarn = true;

        if (needsReview)
        {
            severity = "warn";
            badge = "有待核对脚本";
            return;
        }
        if (hasPermWarn || hasScriptWarn || p.MissingToolbox)
        {
            severity = "warn";
            badge = p.MissingToolbox ? "未发现工具箱" : "需核对权限或脚本";
            return;
        }
        if (p.ExtensionSeverity == "info" && p.ExtensionStateText.Contains("未发现篡改猴"))
        {
            severity = "neutral";
            badge = "未安装篡改猴";
            return;
        }
        if (p.ExtensionSeverity == "warn")
        {
            severity = "warn";
            badge = p.ExtensionStateText.Contains("已停用") ? "篡改猴已停用" :
                p.ExtensionStateText.Contains("已关闭") ? "用户脚本权限已关闭" : "权限状态待核对";
            return;
        }
        severity = "ok";
        badge = hasToolbox ? "正常 · 已装工具箱" : "扩展正常";
    }

    private UIElement BuildIsolatedProfileCard(ProfileBlock p, string severity, string badgeText, double topMargin)
    {
        Brush leftStripe = severity == "error" ? Res("ErrorDot")
            : severity == "warn" ? Res("WarningDot")
            : severity == "ok" ? Res("SuccessDot")
            : BrushFromHex("#3A404E");

        Brush cardBorder = severity == "error" ? BrushFromHex("#4A292E")
            : severity == "warn" ? BrushFromHex("#473B1F")
            : BrushFromHex("#262B34");

        var content = new StackPanel { Margin = new Thickness(14, 11, 14, 12) };

        // Profile header: Name + optional Tampermonkey version pill + independent badge on right
        var header = new DockPanel();
        Border badge = BuildBadge(badgeText, severity);
        badge.Margin = new Thickness(10, 0, 0, 0);
        DockPanel.SetDock(badge, Dock.Right);
        header.Children.Add(badge);

        var titleStack = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
        titleStack.Children.Add(new TextBlock
        {
            Text = "配置 · " + p.Name,
            FontSize = 14,
            FontWeight = FontWeights.SemiBold,
            Foreground = Res("TextPrimary"),
            VerticalAlignment = VerticalAlignment.Center
        });
        if (!string.IsNullOrEmpty(p.TampermonkeyVersion))
        {
            titleStack.Children.Add(new Border
            {
                Margin = new Thickness(8, 0, 0, 0),
                Padding = new Thickness(7, 1.5, 7, 1.5),
                CornerRadius = new CornerRadius(4),
                Background = Res("BgSubtle"),
                BorderBrush = Res("BorderSubtle"),
                BorderThickness = new Thickness(1),
                VerticalAlignment = VerticalAlignment.Center,
                Child = new TextBlock
                {
                    Text = "篡改猴 " + p.TampermonkeyVersion,
                    FontSize = 11.5,
                    Foreground = Res("Muted")
                }
            });
        }
        header.Children.Add(titleStack);
        content.Children.Add(header);

        // Extension state line for this profile only
        content.Children.Add(BuildFindingRow(p.ExtensionSeverity, p.ExtensionStateText, 8));

        foreach (FindingLine note in p.PermissionNotes)
            content.Children.Add(BuildFindingRow(note.Severity, note.Text, 3));

        // Isolated script & conflict section for THIS profile only
        if (p.Scripts.Count > 0 || p.ScriptNotes.Count > 0)
        {
            content.Children.Add(new Border
            {
                Height = 1,
                Background = BrushFromHex("#22262F"),
                Margin = new Thickness(0, 9, 0, 8)
            });

            foreach (ScriptFinding script in p.Scripts)
                content.Children.Add(BuildScriptFindingRow(script));

            foreach (FindingLine note in p.ScriptNotes)
            {
                if (note.Text.Contains("未发现已知小抄") && p.Scripts.Count > 0)
                {
                    content.Children.Add(BuildMutedNote(note.Text, 5, 0));
                    continue;
                }
                if (note.Text.Contains("停用的脚本也列入排查"))
                {
                    content.Children.Add(BuildMutedNote(note.Text, 5, 0));
                    continue;
                }
                content.Children.Add(BuildFindingRow(note.Severity, note.Text, 3));
            }
        }

        var shell = new Grid();
        shell.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(3) });
        shell.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

        var stripe = new Border
        {
            Background = leftStripe,
            CornerRadius = new CornerRadius(8, 0, 0, 8)
        };
        Grid.SetColumn(stripe, 0);
        Grid.SetColumn(content, 1);
        shell.Children.Add(stripe);
        shell.Children.Add(content);

        return new Border
        {
            Margin = new Thickness(0, topMargin, 0, 0),
            Background = BrushFromHex("#131519"),
            BorderBrush = cardBorder,
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(9),
            Child = shell
        };
    }

    private UIElement BuildBackupCard(string text, out string severity)
    {
        severity = "ok";
        var items = new List<ScriptFinding>();
        var notes = new List<string>();
        foreach (string raw in SplitLines(text))
        {
            string line = raw.Trim();
            if (string.IsNullOrEmpty(line) || line.StartsWith("备份检查 · ", StringComparison.Ordinal)) continue;
            ScriptFinding script = ParseScriptFinding(line);
            if (script != null) items.Add(script);
            else
                notes.Add(line);
        }

        var body = new StackPanel();
        foreach (ScriptFinding item in items)
        {
            if (item.Severity == "error") severity = "error";
            else if (item.Severity == "warn" && severity != "error") severity = "warn";
            body.Children.Add(BuildScriptFindingRow(item));
        }
        foreach (string note in notes)
        {
            string lvl = IsUncertainScriptNote(note) || note.Contains("未发现经典版") ? "warn" : "info";
            if (lvl == "warn") severity = CombineSeverity(severity, "warn");
            body.Children.Add(BuildFindingRow(lvl, note, 4));
        }

        string badge = severity == "error" ? "有已启用的冲突脚本" : severity == "warn" ? "需核对" : "正常";
        var archiveIcon = new WpfPath
        {
            Data = Geometry.Parse("M 2.5,3.5 H 15.5 V 6.5 H 2.5 Z M 3.8,6.5 V 15 H 14.2 V 6.5 M 7,10 H 11"),
            Stroke = Res("Gold"),
            StrokeThickness = 1.5,
            StrokeStartLineCap = PenLineCap.Round,
            StrokeEndLineCap = PenLineCap.Round,
            StrokeLineJoin = PenLineJoin.Round,
            Width = 18,
            Height = 18
        };
        return BuildSectionCard(archiveIcon, "脚本备份检查结果", null, badge, severity, body, null, null);
    }

    private UIElement BuildSectionCard(UIElement icon, string title, string subtitle, string badgeText, string severity,
        UIElement content, string actionText, Action onAction)
    {
        var card = new Border
        {
            Background = Res("BgSurface"),
            BorderBrush = Res("BorderSubtle"),
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(11),
            Padding = new Thickness(18, 15, 18, 16),
            Margin = new Thickness(0, 0, 0, 12)
        };

        var root = new StackPanel();
        var header = new DockPanel { Margin = new Thickness(0, 0, 0, 12) };

        if (!string.IsNullOrEmpty(actionText) && onAction != null)
        {
            var jump = new Button
            {
                Content = actionText,
                Style = (Style)window.Resources["CompactGhostButton"],
                Foreground = Res("Gold"),
                Height = 28,
                Padding = new Thickness(9, 2, 9, 2),
                FontSize = 12.5
            };
            jump.Click += (s, e) => onAction();
            DockPanel.SetDock(jump, Dock.Right);
            header.Children.Add(jump);
        }

        var leftHeader = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
        if (icon != null)
        {
            leftHeader.Children.Add(new Border
            {
                Margin = new Thickness(0, 0, 10, 0),
                VerticalAlignment = VerticalAlignment.Center,
                Child = icon
            });
        }
        leftHeader.Children.Add(new TextBlock
        {
            Text = title,
            FontSize = 15,
            FontWeight = FontWeights.SemiBold,
            Foreground = Res("TextPrimary"),
            VerticalAlignment = VerticalAlignment.Center
        });
        if (!string.IsNullOrEmpty(subtitle))
        {
            leftHeader.Children.Add(new TextBlock
            {
                Text = subtitle,
                FontSize = 12.5,
                Foreground = Res("TextFaint"),
                Margin = new Thickness(8, 1, 0, 0),
                VerticalAlignment = VerticalAlignment.Center
            });
        }
        leftHeader.Children.Add(BuildBadge(badgeText, severity));
        header.Children.Add(leftHeader);

        root.Children.Add(header);
        root.Children.Add(new Border { Height = 1, Background = BrushFromHex("#232730"), Margin = new Thickness(0, 0, 0, 12) });
        root.Children.Add(content);
        card.Child = root;
        return card;
    }

    private Border BuildBadge(string text, string severity)
    {
        Brush bg, border, fg;
        if (severity == "error") { bg = Res("ErrorTint"); border = Res("ErrorBorder"); fg = Res("Error"); }
        else if (severity == "warn") { bg = Res("WarningTint"); border = Res("WarningBorder"); fg = Res("Warning"); }
        else if (severity == "ok") { bg = Res("SuccessTint"); border = Res("SuccessBorder"); fg = Res("Success"); }
        else { bg = Res("BgSubtle"); border = Res("BorderSubtle"); fg = Res("Muted"); }

        return new Border
        {
            Margin = new Thickness(10, 0, 0, 0),
            Padding = new Thickness(8, 2.5, 8, 2.5),
            CornerRadius = new CornerRadius(5),
            Background = bg,
            BorderBrush = border,
            BorderThickness = new Thickness(1),
            VerticalAlignment = VerticalAlignment.Center,
            Child = new TextBlock { Text = text, FontSize = 12, FontWeight = FontWeights.SemiBold, Foreground = fg }
        };
    }

    private UIElement BuildChipWrap(List<KeyValuePair<string, string>> chips)
    {
        var panel = new WrapPanel { Margin = new Thickness(0, 0, 0, 8) };
        foreach (KeyValuePair<string, string> kv in chips)
        {
            var stack = new StackPanel { Orientation = Orientation.Horizontal };
            stack.Children.Add(new TextBlock { Text = kv.Key + " ", FontSize = 12.5, Foreground = Res("TextFaint") });
            stack.Children.Add(new TextBlock { Text = kv.Value, FontSize = 12.5, FontWeight = FontWeights.SemiBold, Foreground = Res("TextPrimary") });
            panel.Children.Add(new Border
            {
                Background = Res("BgSubtle"),
                BorderBrush = Res("BorderSubtle"),
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(6),
                Padding = new Thickness(10, 5, 10, 5),
                Margin = new Thickness(0, 0, 8, 6),
                Child = stack
            });
        }
        return panel;
    }

    private UIElement BuildFindingRow(string severity, string text, double topMargin = 4)
    {
        var grid = new Grid { Margin = new Thickness(0, topMargin, 0, 3) };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

        var dot = new Ellipse
        {
            Width = 7,
            Height = 7,
            Fill = SeverityDotBrush(severity),
            VerticalAlignment = VerticalAlignment.Top,
            Margin = new Thickness(2, 6.5, 10, 0)
        };
        var label = new TextBlock
        {
            Text = text,
            FontSize = 13.5,
            Foreground = severity == "error" ? Res("Error") : severity == "warn" ? Res("Warning") : severity == "ok" ? Res("Success") : Res("Muted"),
            TextWrapping = TextWrapping.Wrap,
            LineHeight = 20
        };

        Grid.SetColumn(dot, 0);
        Grid.SetColumn(label, 1);
        grid.Children.Add(dot);
        grid.Children.Add(label);
        return grid;
    }

    private UIElement BuildScriptFindingRow(ScriptFinding item)
    {
        var grid = new Grid { Margin = new Thickness(0, 4, 0, 4) };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

        var tag = BuildBadge(item.Tag, item.Severity);
        tag.Margin = new Thickness(0, 1, 10, 0);
        tag.VerticalAlignment = VerticalAlignment.Top;

        var info = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
        info.Children.Add(new TextBlock
        {
            Text = item.Detail,
            FontSize = 13.5,
            Foreground = item.Severity == "error" ? Res("Error") : Res("TextPrimary"),
            TextWrapping = TextWrapping.Wrap,
            LineHeight = 20
        });
        if (!string.IsNullOrEmpty(item.Owner))
        {
            info.Children.Add(new TextBlock
            {
                Text = item.Owner,
                FontSize = 12,
                Foreground = Res("TextFaint"),
                Margin = new Thickness(0, 2, 0, 0)
            });
        }

        Grid.SetColumn(tag, 0);
        Grid.SetColumn(info, 1);
        grid.Children.Add(tag);
        grid.Children.Add(info);
        return grid;
    }

    private TextBlock BuildMutedNote(string text, double topMargin = 4, double bottomMargin = 0)
    {
        return new TextBlock
        {
            Text = text,
            FontSize = 12.5,
            Foreground = Res("TextFaint"),
            Margin = new Thickness(0, topMargin, 0, bottomMargin),
            TextWrapping = TextWrapping.Wrap,
            LineHeight = 18
        };
    }

    private Brush SeverityDotBrush(string severity)
    {
        if (severity == "ok" || severity == "Success") return Res("SuccessDot");
        if (severity == "warn" || severity == "Gold") return Res("WarningDot");
        if (severity == "error" || severity == "Error") return Res("ErrorDot");
        return BrushFromHex("#5C6475");
    }

    private static Brush BrushFromHex(string hex)
    {
        var brush = (SolidColorBrush)new BrushConverter().ConvertFromString(hex);
        brush.Freeze();
        return brush;
    }

    private static string[] SplitLines(string text)
    {
        return text.Split(new[] { "\r\n", "\n" }, StringSplitOptions.None);
    }

    private static int CountLeadingSpaces(string line)
    {
        int count = 0;
        while (count < line.Length && line[count] == ' ') count++;
        return count;
    }

    private static void SplitBrowserTitle(string line, out string name, out string version)
    {
        string[] known = { "Google Chrome", "Microsoft Edge", "Mozilla Firefox", "QQ 浏览器" };
        foreach (string prefix in known)
        {
            if (line.StartsWith(prefix, StringComparison.Ordinal))
            {
                name = prefix;
                version = line.Length > prefix.Length ? line.Substring(prefix.Length).Trim() : "";
                return;
            }
        }
        name = line;
        version = "";
    }

    private static string ClassifyBrowserState(string state)
    {
        if (state.Contains("已开启")) return "ok";
        if (state.Contains("已停用") || state.Contains("已关闭")) return "warn";
        if (state.Contains("未发现篡改猴")) return "info";
        return "warn";
    }

    private sealed class FindingLine
    {
        internal readonly string Severity;
        internal readonly string Text;
        internal FindingLine(string severity, string text) { Severity = severity; Text = text; }
    }

    private sealed class BrowserBlock
    {
        internal string Name;
        internal string Version;
        internal readonly List<string> Notes = new List<string>();
        internal readonly List<ProfileBlock> Profiles = new List<ProfileBlock>();
    }

    private sealed class ProfileBlock
    {
        internal string Name;
        internal string ExtensionStateText;
        internal string ExtensionSeverity;
        internal string TampermonkeyVersion;
        internal bool MissingToolbox;
        internal readonly List<FindingLine> PermissionNotes = new List<FindingLine>();
        internal readonly List<ScriptFinding> Scripts = new List<ScriptFinding>();
        internal readonly List<FindingLine> ScriptNotes = new List<FindingLine>();
    }

    private sealed class ScriptFinding
    {
        internal readonly string Severity;
        internal readonly string Tag;
        internal readonly string Owner;
        internal readonly string Detail;
        internal ScriptFinding(string severity, string tag, string owner, string detail)
        {
            Severity = severity;
            Tag = tag;
            Owner = owner;
            Detail = detail;
        }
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
            if (string.IsNullOrWhiteSpace(selected)) selected = MaintenanceCheck.FindResources("");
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
            SetStatus("正在启动微端", executable, "Success");
        }
        catch (Exception error)
        {
            SetStatus("无法打开微端", error.Message, "Error");
        }
    }

    private void OpenDownloadPage()
    {
        try
        {
            using (Process.Start(new ProcessStartInfo("https://github.com/Usernametoolongmaximumis39/sgs-ol-toolbox/releases/latest")
                { UseShellExecute = true })) { }
        }
        catch (Exception error)
        {
            SetStatus("无法打开下载页面", error.Message, "Error");
        }
    }

    private void ShowDocumentation()
    {
        try
        {
            var guide = new Window
            {
                Owner = window,
                WindowStartupLocation = WindowStartupLocation.CenterOwner,
                Title = "安装说明与许可",
                Width = 720,
                Height = 580,
                MinWidth = 540,
                MinHeight = 420,
                ShowInTaskbar = false,
                WindowStyle = WindowStyle.SingleBorderWindow,
                Background = Res("BgCanvas"),
                Foreground = Res("TextPrimary"),
                FontFamily = window.FontFamily,
                FontSize = 13.5
            };
            WindowChrome.SetWindowChrome(guide, new WindowChrome
            {
                CaptionHeight = 44,
                ResizeBorderThickness = new Thickness(6),
                GlassFrameThickness = new Thickness(0),
                CornerRadius = new CornerRadius(0),
                UseAeroCaptionButtons = false
            });
            guide.Resources = window.Resources;
            guide.SourceInitialized += (s, e) => ApplyWindowChromeEffects(guide);

            var closeButton = new Button
            {
                Style = (Style)window.Resources["CloseCaptionButton"],
                ToolTip = "关闭",
                Content = new WpfPath
                {
                    Data = Geometry.Parse("M 0,0 L 9,9 M 9,0 L 0,9"),
                    Stroke = Res("Muted"),
                    StrokeThickness = 1.2,
                    HorizontalAlignment = HorizontalAlignment.Center,
                    VerticalAlignment = VerticalAlignment.Center
                }
            };
            WindowChrome.SetIsHitTestVisibleInChrome(closeButton, true);
            closeButton.Click += (s, e) => guide.Close();

            var header = new DockPanel { Height = 44, Background = BrushFromHex("#14161A"), LastChildFill = true };
            DockPanel.SetDock(closeButton, Dock.Right);
            closeButton.Margin = new Thickness(0, 0, 6, 0);
            header.Children.Add(closeButton);
            header.Children.Add(new TextBlock
            {
                Text = "安装说明与许可",
                FontSize = 14,
                FontWeight = FontWeights.SemiBold,
                Foreground = Res("TextPrimary"),
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(18, 0, 0, 0)
            });

            var document = new TextBox
            {
                Text = InstallerPackage.ReadDocumentation(),
                IsReadOnly = true,
                Padding = new Thickness(20, 16, 20, 18),
                FontFamily = window.FontFamily,
                FontSize = 13.5,
                TextWrapping = TextWrapping.Wrap,
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                Background = Res("BgCanvas"),
                Foreground = Res("TextPrimary"),
                BorderThickness = new Thickness(0),
                CaretBrush = Res("Gold")
            };

            var layout = new Grid();
            layout.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            layout.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            var headerWrap = new Border
            {
                BorderBrush = BrushFromHex("#22262E"),
                BorderThickness = new Thickness(0, 0, 0, 1),
                Child = header
            };
            Grid.SetRow(headerWrap, 0);
            Grid.SetRow(document, 1);
            layout.Children.Add(headerWrap);
            layout.Children.Add(document);

            guide.Content = new Border
            {
                BorderBrush = BrushFromHex("#282C34"),
                BorderThickness = new Thickness(1),
                Child = layout
            };
            guide.PreviewKeyDown += (s, e) =>
            {
                if (e.Key == Key.Escape) guide.Close();
            };
            guide.ShowDialog();
        }
        catch (Exception error)
        {
            SetStatus("无法打开安装说明", error.Message, "Error");
        }
    }

    private async void SaveMaintenance()
    {
        if (busy || maintenanceOffer.Visibility != Visibility.Visible) return;
        SetBusy(true);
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
            SetBusy(false);
        }
    }

    private void SetStatus(string title, string message, string color = null)
    {
        statusTitle.Text = title;
        string singleLine = (message ?? "").Replace("\r\n", " ").Replace("\n", " ");
        statusText.Text = singleLine;
        statusText.ToolTip = message;
        statusTitle.Foreground = color == null ? Res("TextPrimary") : Res(color);
        statusDot.Fill = SeverityDotBrush(color);

        if (color == "Error" && !string.IsNullOrWhiteSpace(message) && message.Length > 42)
            AddLog(title + "：" + message);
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
        logToggle.Visibility = Visibility.Visible;
        log.ScrollToEnd();
    }

    private async Task<bool> AskForConfirmation(string action, string warning)
    {
        SwitchTab("Client");
        AddLog(warning);
        SetStatus("校验未通过", "请阅读上方风险提示后确认。", "Error");
        ShowProgress(false);
        riskText.Text = warning;
        riskProceed.Content = action == "Install" ? "我已了解风险，仍要安装" : "我已了解风险，仍要恢复";
        navDiagnose.IsEnabled = navBrowser.IsEnabled = false;
        confirmation = new TaskCompletionSource<bool>();
        riskPanel.Visibility = Visibility.Visible;
        riskPanel.BringIntoView();
        riskCancel.Focus();
        bool confirmed = await confirmation.Task;
        confirmation = null;
        navDiagnose.IsEnabled = navBrowser.IsEnabled = true;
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
        SwitchTab("Client");
        SetBusy(true);
        log.Clear();
        ToggleLogDrawer(false);
        logToggle.Visibility = Visibility.Collapsed;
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
            if (log.Text.Length > 0) ToggleLogDrawer(true);
        }
        finally
        {
            SetBusy(false);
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
            {
                SetStatus("操作已取消", "未修改微端文件。");
            }
            else if (installer.ExitCode != 0)
            {
                SetStatus("操作未完成", failure ?? "请点击右下角「操作详情」查看日志后重试。", "Error");
                if (log.Text.Length > 0) ToggleLogDrawer(true);
            }
            else if (action == "Install")
            {
                SetStatus("安装成功", "重新打开微端后生效。", "Success");
                if (string.Equals(typeof(Installer).Assembly.Location,
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "SGSOLToolbox", "Maintenance", "SGSOLToolboxMaintenance.exe"), StringComparison.OrdinalIgnoreCase)) return;
                maintenanceTarget = path.Text;
                maintenanceOffer.Visibility = Visibility.Visible;
                maintenanceOffer.BringIntoView();
                Find<Button>("SaveMaintenance").Focus();
            }
            else
            {
                SetStatus("恢复操作完成", "工具箱设置和插件数据仍保存在本机。", "Success");
            }
        }
    }
}
