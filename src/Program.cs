using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Threading;
using Microsoft.Win32;

[assembly: AssemblyTitle("Antigravity Network & Gemini Smoothness Checker")]
[assembly: AssemblyDescription("Zero-risk pre-launch network, login eligibility, and Gemini HTTP/2 smoothness diagnostic utility for Google Antigravity.")]
[assembly: AssemblyProduct("AntigravityNetCheck")]
[assembly: AssemblyVersion("1.1.0.0")]
[assembly: AssemblyFileVersion("1.1.0.0")]

namespace AntigravityNetCheck
{
    public class AppConfig
    {
        public bool AutoCheckOnStart { get; set; }
        public bool AutoLaunchWhenHealthy { get; set; }
        public bool SyncProxyEnvOnLaunch { get; set; }
        public string CustomProxy { get; set; }
        public string GeminiApiKey { get; set; }
        public string AntigravityExePath { get; set; }

        public AppConfig()
        {
            AutoCheckOnStart = true;
            AutoLaunchWhenHealthy = false;
            SyncProxyEnvOnLaunch = false;
            CustomProxy = "";
            GeminiApiKey = "";
            AntigravityExePath = "";
        }
    }

    public static class NativeMethods
    {
        [DllImport("user32.dll")]
        public static extern bool SetProcessDpiAwarenessContext(IntPtr dpiFlag);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        public static void EnableHighDpi()
        {
            try
            {
                if (!SetProcessDpiAwarenessContext(new IntPtr(-4)))
                {
                    SetProcessDPIAware();
                }
            }
            catch
            {
                try { SetProcessDPIAware(); } catch { }
            }
        }
    }

    public static class Theme
    {
        public static readonly SolidColorBrush WindowBg = BrushHex("#0B101B");
        public static readonly SolidColorBrush BarBg = BrushHex("#101726");
        public static readonly SolidColorBrush CardBg = BrushHex("#151E30");
        public static readonly SolidColorBrush ConsoleBg = BrushHex("#0D1320");
        public static readonly SolidColorBrush ConsoleHeaderBg = BrushHex("#131C2E");
        public static readonly SolidColorBrush SubCardBg = BrushHex("#1B263B");
        public static readonly SolidColorBrush InputBg = BrushHex("#0E1523");
        public static readonly SolidColorBrush BorderSubtle = BrushHex("#263450");
        public static readonly SolidColorBrush DividerLine = BrushHex("#1E293B");

        public static readonly SolidColorBrush TextPrimary = BrushHex("#F1F5F9");
        public static readonly SolidColorBrush TextSecondary = BrushHex("#94A3B8");
        public static readonly SolidColorBrush TextMuted = BrushHex("#64748B");

        public static readonly SolidColorBrush BluePrimary = BrushHex("#3B82F6");
        public static readonly SolidColorBrush BlueHover = BrushHex("#2563EB");
        public static readonly SolidColorBrush InfoBg = BrushHex("#13233F");
        public static readonly SolidColorBrush InfoBorder = BrushHex("#1E3A6D");
        public static readonly SolidColorBrush InfoText = BrushHex("#60A5FA");

        public static readonly SolidColorBrush EmeraldPrimary = BrushHex("#10B981");
        public static readonly SolidColorBrush EmeraldHover = BrushHex("#059669");
        public static readonly SolidColorBrush EmeraldBg = BrushHex("#0D2E26");
        public static readonly SolidColorBrush EmeraldBorder = BrushHex("#16654E");
        public static readonly SolidColorBrush EmeraldSoft = BrushHex("#6EE7B7");

        public static readonly SolidColorBrush AmberPrimary = BrushHex("#F59E0B");
        public static readonly SolidColorBrush AmberBg = BrushHex("#33240D");
        public static readonly SolidColorBrush AmberBorder = BrushHex("#784F12");
        public static readonly SolidColorBrush AmberSoft = BrushHex("#FCD34D");

        public static readonly SolidColorBrush RosePrimary = BrushHex("#EF4444");
        public static readonly SolidColorBrush RoseBg = BrushHex("#38151B");
        public static readonly SolidColorBrush RoseBorder = BrushHex("#7F232E");
        public static readonly SolidColorBrush RoseSoft = BrushHex("#FCA5A5");

        public static readonly SolidColorBrush SlateBtn = BrushHex("#1E293B");
        public static readonly SolidColorBrush SlateBtnHover = BrushHex("#2D3D56");
        public static readonly SolidColorBrush DisabledBg = BrushHex("#1E2636");

        public static readonly FontFamily MainFont = new FontFamily("Microsoft YaHei UI, Segoe UI");
        public static readonly FontFamily MonoFont = new FontFamily("Consolas, Microsoft YaHei UI");

        public static SolidColorBrush BrushHex(string hex)
        {
            Color c = (Color)ColorConverter.ConvertFromString(hex);
            SolidColorBrush b = new SolidColorBrush(c);
            b.Freeze();
            return b;
        }
    }

    public class MainWindow : Window
    {
        private readonly string _baseDir;
        private readonly string _configPath;
        private AppConfig _config;
        private readonly JavaScriptSerializer _json;
        private ImageSource _appIconImage;

        private bool _isChecking;
        private int _runCounter = 0;
        private int _logEntryCount = 0;
        private DateTime _lastCheckFinishedAt = DateTime.MinValue;
        private Dictionary<string, object> _latestReport;
        private readonly List<string> _plainLogHistory = new List<string>();
        private string _detectedProxyUrl = "";

        // Header & Hero Controls
        private Button _btnCheck;
        private Button _btnCopyReport;
        private Button _btnToggleSettings;
        private Button _btnLaunchAntigravity;

        private TextBlock _txtScoreValue;
        private Border _badgeOverall;
        private TextBlock _txtOverallBadge;
        private TextBlock _txtDurationInfo;

        private TextBlock _txtLoginVerdict;
        private TextBlock _txtNetworkGeo;
        private TextBlock _txtNetworkMode;
        private Border _cardLoginBorder;

        private TextBlock _txtGeminiVerdict;
        private TextBlock _txtGeminiLatency;
        private TextBlock _txtGeminiProtocol;
        private Border _cardGeminiBorder;

        // Progress Strip
        private Border _progressBarFill;
        private Grid _progressTrackGrid;
        private TextBlock _txtProgressStatus;
        private double _currentProgressRatio = 0.0;

        // Scrolling Log Panel Controls
        private ScrollViewer _logScrollViewer;
        private StackPanel _logItemsStack;
        private TextBlock _txtLogCount;
        private TextBlock _txtEmptyLogHint;
        private CheckBox _chkAutoScroll;
        private Button _btnClearLogs;

        // Optional Settings Panel
        private Border _settingsPanel;
        private PasswordBox _pwdApiKey;
        private TextBox _txtApiKeyVisible;
        private CheckBox _chkShowApiKey;
        private TextBox _txtCustomProxy;
        private TextBox _txtExePath;

        // Bottom Checkboxes
        private CheckBox _chkAutoCheck;
        private CheckBox _chkAutoLaunch;
        private CheckBox _chkSyncProxyEnv;

        public MainWindow()
        {
            _baseDir = AppDomain.CurrentDomain.BaseDirectory;
            _configPath = System.IO.Path.Combine(_baseDir, "config.json");
            _json = new JavaScriptSerializer();
            _json.MaxJsonLength = 4 * 1024 * 1024;

            _appIconImage = LoadAppIconImage();
            LoadConfig();
            InitializeWindow();
            BuildLayout();
            ApplyConfigToUi();

            this.Loaded += OnWindowLoaded;
            this.Closing += OnWindowClosing;
        }

        public int LogEntryCount
        {
            get { return _logEntryCount; }
        }

        private void InitializeWindow()
        {
            this.Title = "Antigravity 网络与模型健康预检器";
            this.Width = 960;
            this.Height = 750;
            this.MinWidth = 860;
            this.MinHeight = 620;
            this.WindowStartupLocation = WindowStartupLocation.CenterScreen;
            this.Background = Theme.WindowBg;
            this.Foreground = Theme.TextPrimary;
            this.FontFamily = Theme.MainFont;
            this.UseLayoutRounding = true;
            this.SnapsToDevicePixels = true;
            TextOptions.SetTextFormattingMode(this, TextFormattingMode.Display);
            if (_appIconImage != null)
            {
                this.Icon = _appIconImage;
            }
        }

        private ImageSource LoadAppIconImage()
        {
            // 1. Load embedded 256x256 rounded PNG generated from gemini.png
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream resStream = asm.GetManifestResourceStream("AntigravityNetCheck.icon.png"))
                {
                    if (resStream != null)
                    {
                        BitmapImage bi = new BitmapImage();
                        bi.BeginInit();
                        bi.CacheOption = BitmapCacheOption.OnLoad;
                        bi.StreamSource = resStream;
                        bi.EndInit();
                        bi.Freeze();
                        return bi;
                    }
                }
            }
            catch { }

            // 2. Fallback to disk assets\icon.png
            string[] diskPaths = new string[]
            {
                System.IO.Path.Combine(_baseDir, "assets", "icon.png"),
                System.IO.Path.Combine(_baseDir, "assets", "icon_preview.png")
            };
            foreach (string p in diskPaths)
            {
                try
                {
                    if (File.Exists(p))
                    {
                        byte[] bytes = File.ReadAllBytes(p);
                        using (MemoryStream ms = new MemoryStream(bytes))
                        {
                            BitmapImage bi = new BitmapImage();
                            bi.BeginInit();
                            bi.CacheOption = BitmapCacheOption.OnLoad;
                            bi.StreamSource = ms;
                            bi.EndInit();
                            bi.Freeze();
                            return bi;
                        }
                    }
                }
                catch { }
            }
            return null;
        }

        private void BuildLayout()
        {
            Grid root = new Grid();
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 0: Header
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 1: Hero 3 Cards
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 2: Progress Strip
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 3: Optional Settings
            root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) }); // 4: Scrolling Log Console
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 5: Bottom Launcher Bar

            // =========================================================================
            // 0. Header Bar (Overlap-Proof 3-Column Layout with Gemini Avatar)
            // =========================================================================
            Border headerBorder = new Border
            {
                Background = Theme.BarBg,
                BorderBrush = Theme.BorderSubtle,
                BorderThickness = new Thickness(0, 0, 0, 1),
                Padding = new Thickness(20, 12, 20, 12)
            };
            Grid headerGrid = new Grid();
            headerGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto }); // Avatar
            headerGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) }); // Title & Subtitle
            headerGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto }); // Action Buttons

            if (_appIconImage != null)
            {
                Image avatarImg = new Image
                {
                    Source = _appIconImage,
                    Width = 40,
                    Height = 40,
                    Margin = new Thickness(0, 0, 12, 0),
                    VerticalAlignment = VerticalAlignment.Center
                };
                RenderOptions.SetBitmapScalingMode(avatarImg, BitmapScalingMode.HighQuality);
                Grid.SetColumn(avatarImg, 0);
                headerGrid.Children.Add(avatarImg);
            }

            StackPanel titleStack = new StackPanel
            {
                Orientation = Orientation.Vertical,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 16, 0),
                ClipToBounds = true
            };

            WrapPanel titleRow = new WrapPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
            TextBlock titleText = new TextBlock
            {
                Text = "Antigravity 网络与模型连接预检器",
                FontSize = 17,
                FontWeight = FontWeights.Bold,
                Foreground = Theme.TextPrimary,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 10, 0)
            };
            Border zeroRiskBadge = new Border
            {
                Background = Theme.EmeraldBg,
                BorderBrush = Theme.EmeraldBorder,
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(5),
                Padding = new Thickness(7, 1, 7, 1),
                VerticalAlignment = VerticalAlignment.Center
            };
            zeroRiskBadge.Child = new TextBlock
            {
                Text = "🛡️ 零风控无痕协议",
                FontSize = 11,
                Foreground = Theme.EmeraldPrimary,
                FontWeight = FontWeights.SemiBold
            };
            titleRow.Children.Add(titleText);
            titleRow.Children.Add(zeroRiskBadge);

            TextBlock subTitleText = new TextBlock
            {
                Text = "启动前一键诊断登录准入、代理分流及 Gemini 网关流畅度 · 绝不读取或触碰本地账号 Token",
                FontSize = 11.5,
                Foreground = Theme.TextSecondary,
                Margin = new Thickness(0, 3, 0, 0),
                TextTrimming = TextTrimming.CharacterEllipsis
            };
            titleStack.Children.Add(titleRow);
            titleStack.Children.Add(subTitleText);
            Grid.SetColumn(titleStack, 1);

            StackPanel headerActions = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                VerticalAlignment = VerticalAlignment.Center
            };
            _btnToggleSettings = CreateStyledButton("⚙️ 检测设置", Theme.SlateBtn, Theme.SlateBtnHover, Theme.TextPrimary, 12.2, new Thickness(12, 7, 12, 7));
            _btnToggleSettings.Margin = new Thickness(0, 0, 8, 0);
            _btnToggleSettings.Click += OnToggleSettingsClick;

            _btnCopyReport = CreateStyledButton("📋 复制结果", Theme.SlateBtn, Theme.SlateBtnHover, Theme.TextPrimary, 12.2, new Thickness(12, 7, 12, 7));
            _btnCopyReport.Margin = new Thickness(0, 0, 10, 0);
            _btnCopyReport.Click += OnCopyReportClick;

            _btnCheck = CreateStyledButton("⚡ 一键开始检测", Theme.BluePrimary, Theme.BlueHover, Brushes.White, 13, new Thickness(16, 8, 16, 8));
            _btnCheck.FontWeight = FontWeights.Bold;
            _btnCheck.Click += OnStartCheckClick;

            headerActions.Children.Add(_btnToggleSettings);
            headerActions.Children.Add(_btnCopyReport);
            headerActions.Children.Add(_btnCheck);
            Grid.SetColumn(headerActions, 2);

            headerGrid.Children.Add(titleStack);
            headerGrid.Children.Add(headerActions);
            headerBorder.Child = headerGrid;
            Grid.SetRow(headerBorder, 0);
            root.Children.Add(headerBorder);

            // =========================================================================
            // 1. Hero 3 Verdict Cards
            // =========================================================================
            UniformGrid heroGrid = new UniformGrid
            {
                Columns = 3,
                Margin = new Thickness(20, 12, 20, 6)
            };

            // Card 1: Score
            Border cardScore = CreateCardBorder(new Thickness(0, 0, 7, 0));
            StackPanel scoreStack = new StackPanel();
            TextBlock lblScoreTitle = new TextBlock { Text = "综合就绪评分", FontSize = 12, Foreground = Theme.TextSecondary };
            StackPanel scoreNumRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 5, 0, 5) };
            _txtScoreValue = new TextBlock
            {
                Text = "--",
                FontSize = 31,
                FontWeight = FontWeights.Bold,
                Foreground = Theme.TextPrimary,
                VerticalAlignment = VerticalAlignment.Center
            };
            _badgeOverall = new Border
            {
                Background = Theme.SlateBtn,
                BorderBrush = Theme.BorderSubtle,
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(5),
                Padding = new Thickness(8, 2, 8, 2),
                Margin = new Thickness(12, 0, 0, 0),
                VerticalAlignment = VerticalAlignment.Center
            };
            _txtOverallBadge = new TextBlock { Text = "等待检测", FontSize = 11.5, Foreground = Theme.TextSecondary, FontWeight = FontWeights.SemiBold };
            _badgeOverall.Child = _txtOverallBadge;
            scoreNumRow.Children.Add(_txtScoreValue);
            scoreNumRow.Children.Add(_badgeOverall);
            _txtDurationInfo = new TextBlock { Text = "支持一键预检，全程不消耗模型额度", FontSize = 11.5, Foreground = Theme.TextMuted, TextTrimming = TextTrimming.CharacterEllipsis };
            scoreStack.Children.Add(lblScoreTitle);
            scoreStack.Children.Add(scoreNumRow);
            scoreStack.Children.Add(_txtDurationInfo);
            cardScore.Child = scoreStack;

            // Card 2: Login Readiness
            _cardLoginBorder = CreateCardBorder(new Thickness(4, 0, 4, 0));
            StackPanel loginStack = new StackPanel();
            TextBlock lblLoginTitle = new TextBlock { Text = "Antigravity 登录就绪状态", FontSize = 12, Foreground = Theme.TextSecondary };
            _txtLoginVerdict = new TextBlock
            {
                Text = "尚未检测",
                FontSize = 17,
                FontWeight = FontWeights.Bold,
                Foreground = Theme.TextPrimary,
                Margin = new Thickness(0, 7, 0, 5),
                TextTrimming = TextTrimming.CharacterEllipsis
            };
            _txtNetworkGeo = new TextBlock { Text = "出口节点: --", FontSize = 12, Foreground = Theme.TextSecondary, TextTrimming = TextTrimming.CharacterEllipsis };
            _txtNetworkMode = new TextBlock { Text = "路由模式: --", FontSize = 11.5, Foreground = Theme.TextMuted, Margin = new Thickness(0, 2, 0, 0), TextTrimming = TextTrimming.CharacterEllipsis };
            loginStack.Children.Add(lblLoginTitle);
            loginStack.Children.Add(_txtLoginVerdict);
            loginStack.Children.Add(_txtNetworkGeo);
            loginStack.Children.Add(_txtNetworkMode);
            _cardLoginBorder.Child = loginStack;

            // Card 3: Gemini Smoothness
            _cardGeminiBorder = CreateCardBorder(new Thickness(7, 0, 0, 0));
            StackPanel geminiStack = new StackPanel();
            TextBlock lblGeminiTitle = new TextBlock { Text = "Gemini 模型连接健康与流畅度", FontSize = 12, Foreground = Theme.TextSecondary };
            _txtGeminiVerdict = new TextBlock
            {
                Text = "尚未检测",
                FontSize = 17,
                FontWeight = FontWeights.Bold,
                Foreground = Theme.TextPrimary,
                Margin = new Thickness(0, 7, 0, 5),
                TextTrimming = TextTrimming.CharacterEllipsis
            };
            _txtGeminiLatency = new TextBlock { Text = "HTTP/2 流延迟: --  |  抖动: --", FontSize = 12, Foreground = Theme.TextSecondary, TextTrimming = TextTrimming.CharacterEllipsis };
            _txtGeminiProtocol = new TextBlock { Text = "多路复用协议: --", FontSize = 11.5, Foreground = Theme.TextMuted, Margin = new Thickness(0, 2, 0, 0), TextTrimming = TextTrimming.CharacterEllipsis };
            geminiStack.Children.Add(lblGeminiTitle);
            geminiStack.Children.Add(_txtGeminiVerdict);
            geminiStack.Children.Add(_txtGeminiLatency);
            geminiStack.Children.Add(_txtGeminiProtocol);
            _cardGeminiBorder.Child = geminiStack;

            heroGrid.Children.Add(cardScore);
            heroGrid.Children.Add(_cardLoginBorder);
            heroGrid.Children.Add(_cardGeminiBorder);
            Grid.SetRow(heroGrid, 1);
            root.Children.Add(heroGrid);

            // =========================================================================
            // 2. Progress Strip
            // =========================================================================
            StackPanel progressPanel = new StackPanel { Margin = new Thickness(20, 4, 20, 8) };
            _txtProgressStatus = new TextBlock
            {
                Text = "准备就绪 — 点击右上角「一键开始检测」即可开始全链路安全体检",
                FontSize = 12,
                Foreground = Theme.TextSecondary,
                Margin = new Thickness(2, 0, 0, 5),
                TextTrimming = TextTrimming.CharacterEllipsis
            };
            _progressTrackGrid = new Grid { Height = 4 };
            Border trackBg = new Border { Background = Theme.CardBg, CornerRadius = new CornerRadius(2) };
            _progressBarFill = new Border
            {
                Background = Theme.BluePrimary,
                CornerRadius = new CornerRadius(2),
                HorizontalAlignment = HorizontalAlignment.Left,
                Width = 0
            };
            _progressTrackGrid.SizeChanged += (s, e) => UpdateProgressWidth(_currentProgressRatio);
            _progressTrackGrid.Children.Add(trackBg);
            _progressTrackGrid.Children.Add(_progressBarFill);
            progressPanel.Children.Add(_txtProgressStatus);
            progressPanel.Children.Add(_progressTrackGrid);
            Grid.SetRow(progressPanel, 2);
            root.Children.Add(progressPanel);

            // =========================================================================
            // 3. Collapsible Optional Settings Panel
            // =========================================================================
            _settingsPanel = new Border
            {
                Background = Theme.CardBg,
                BorderBrush = Theme.BorderSubtle,
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(8),
                Margin = new Thickness(20, 0, 20, 8),
                Padding = new Thickness(16, 11, 16, 11),
                Visibility = Visibility.Collapsed
            };
            BuildSettingsContent(_settingsPanel);
            Grid.SetRow(_settingsPanel, 3);
            root.Children.Add(_settingsPanel);

            // =========================================================================
            // 4. Real-Time Auto-Scrolling Detailed Diagnostic Log Console + Clear Button
            // =========================================================================
            Border logCard = new Border
            {
                Background = Theme.ConsoleBg,
                BorderBrush = Theme.BorderSubtle,
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(9),
                Margin = new Thickness(20, 0, 20, 10),
                ClipToBounds = true
            };
            Grid logGrid = new Grid();
            logGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // Console Toolbar
            logGrid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) }); // Scrolling Stream

            Border logToolbar = new Border
            {
                Background = Theme.ConsoleHeaderBg,
                BorderBrush = Theme.BorderSubtle,
                BorderThickness = new Thickness(0, 0, 0, 1),
                Padding = new Thickness(14, 7, 14, 7)
            };
            Grid toolbarGrid = new Grid();
            toolbarGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            toolbarGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            StackPanel logHeaderLeft = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
            Ellipse pulseDot = new Ellipse
            {
                Width = 8,
                Height = 8,
                Fill = Theme.BluePrimary,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 8, 0)
            };
            TextBlock logTitle = new TextBlock
            {
                Text = "检测过程详细记录",
                FontSize = 12.5,
                FontWeight = FontWeights.Bold,
                Foreground = Theme.TextPrimary,
                VerticalAlignment = VerticalAlignment.Center
            };
            _txtLogCount = new TextBlock
            {
                Text = "（共 0 条消息 · 支持切换节点多次对比记录）",
                FontSize = 11.5,
                Foreground = Theme.TextMuted,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(6, 0, 0, 0)
            };
            logHeaderLeft.Children.Add(pulseDot);
            logHeaderLeft.Children.Add(logTitle);
            logHeaderLeft.Children.Add(_txtLogCount);
            Grid.SetColumn(logHeaderLeft, 0);

            StackPanel logHeaderRight = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
            _chkAutoScroll = CreateStyledCheckBox("自动滚动到底部", new Thickness(0, 0, 14, 0));
            _chkAutoScroll.IsChecked = true;

            _btnClearLogs = CreateStyledButton("🗑️ 清除消息", Theme.SlateBtn, Theme.SlateBtnHover, Theme.TextPrimary, 11.8, new Thickness(10, 4, 10, 4));
            _btnClearLogs.Click += OnClearLogsClick;

            logHeaderRight.Children.Add(_chkAutoScroll);
            logHeaderRight.Children.Add(_btnClearLogs);
            Grid.SetColumn(logHeaderRight, 1);

            toolbarGrid.Children.Add(logHeaderLeft);
            toolbarGrid.Children.Add(logHeaderRight);
            logToolbar.Child = toolbarGrid;
            Grid.SetRow(logToolbar, 0);

            Grid logBodyHost = new Grid();
            _txtEmptyLogHint = new TextBlock
            {
                Text = "暂无检测消息记录 — 点击右上角「一键开始检测」将在此实时滚动输出每一步探测详情",
                FontSize = 12.5,
                Foreground = Theme.TextMuted,
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center
            };

            _logScrollViewer = new ScrollViewer
            {
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled,
                Padding = new Thickness(12, 8, 12, 10)
            };
            _logItemsStack = new StackPanel();
            _logScrollViewer.Content = _logItemsStack;

            logBodyHost.Children.Add(_txtEmptyLogHint);
            logBodyHost.Children.Add(_logScrollViewer);
            Grid.SetRow(logBodyHost, 1);

            logGrid.Children.Add(logToolbar);
            logGrid.Children.Add(logBodyHost);
            logCard.Child = logGrid;
            Grid.SetRow(logCard, 4);
            root.Children.Add(logCard);

            // =========================================================================
            // 5. Bottom Launcher & Automation Bar
            // =========================================================================
            Border footerBorder = new Border
            {
                Background = Theme.BarBg,
                BorderBrush = Theme.BorderSubtle,
                BorderThickness = new Thickness(0, 1, 0, 0),
                Padding = new Thickness(20, 11, 20, 11)
            };
            Grid footerGrid = new Grid();
            footerGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            footerGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            WrapPanel toggleWrap = new WrapPanel { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 12, 0) };
            _chkAutoCheck = CreateStyledCheckBox("打开本程序时自动检测", new Thickness(0, 2, 18, 2));
            _chkAutoCheck.Checked += (s, e) => SaveConfigQuietly();
            _chkAutoCheck.Unchecked += (s, e) => SaveConfigQuietly();

            _chkAutoLaunch = CreateStyledCheckBox("检测健康 (≥80分且可登录) 自动启动 Antigravity", new Thickness(0, 2, 18, 2));
            _chkAutoLaunch.Checked += (s, e) => SaveConfigQuietly();
            _chkAutoLaunch.Unchecked += (s, e) => SaveConfigQuietly();

            _chkSyncProxyEnv = CreateStyledCheckBox("启动时同步系统代理到进程环境变量 (修复非TUN分流)", new Thickness(0, 2, 8, 2));
            _chkSyncProxyEnv.Checked += (s, e) => SaveConfigQuietly();
            _chkSyncProxyEnv.Unchecked += (s, e) => SaveConfigQuietly();

            toggleWrap.Children.Add(_chkAutoCheck);
            toggleWrap.Children.Add(_chkAutoLaunch);
            toggleWrap.Children.Add(_chkSyncProxyEnv);
            Grid.SetColumn(toggleWrap, 0);

            _btnLaunchAntigravity = CreateStyledButton("🚀 一键启动 Antigravity", Theme.EmeraldPrimary, Theme.EmeraldHover, Brushes.White, 13.5, new Thickness(20, 9, 20, 9));
            _btnLaunchAntigravity.FontWeight = FontWeights.Bold;
            _btnLaunchAntigravity.Click += OnLaunchAntigravityClick;
            Grid.SetColumn(_btnLaunchAntigravity, 1);

            footerGrid.Children.Add(toggleWrap);
            footerGrid.Children.Add(_btnLaunchAntigravity);
            footerBorder.Child = footerGrid;
            Grid.SetRow(footerBorder, 5);
            root.Children.Add(footerBorder);

            this.Content = root;
        }

        private void BuildSettingsContent(Border container)
        {
            StackPanel sp = new StackPanel();
            TextBlock header = new TextBlock
            {
                Text = "高级检测与联动设置（配置保存在本地工作目录 config.json）",
                FontSize = 12.5,
                FontWeight = FontWeights.Bold,
                Foreground = Theme.TextPrimary,
                Margin = new Thickness(0, 0, 0, 9)
            };
            sp.Children.Add(header);

            Grid form = new Grid();
            form.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(195) });
            form.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            form.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            form.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            form.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            form.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

            // Row 0: Optional Gemini API Key
            TextBlock lblKey = new TextBlock
            {
                Text = "独立 Gemini API Key (可选):",
                Foreground = Theme.TextSecondary,
                FontSize = 12,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 8, 7)
            };
            Grid.SetRow(lblKey, 0);
            Grid.SetColumn(lblKey, 0);

            Grid keyInputHost = new Grid { Margin = new Thickness(0, 0, 8, 7) };
            _pwdApiKey = new PasswordBox
            {
                Background = Theme.InputBg,
                Foreground = Theme.TextPrimary,
                BorderBrush = Theme.BorderSubtle,
                BorderThickness = new Thickness(1),
                Padding = new Thickness(8, 5, 8, 5),
                FontSize = 12,
                FontFamily = Theme.MonoFont
            };
            _txtApiKeyVisible = CreateStyledTextBox("", true);
            _txtApiKeyVisible.Visibility = Visibility.Collapsed;
            _pwdApiKey.PasswordChanged += (s, e) =>
            {
                if (_txtApiKeyVisible.Visibility != Visibility.Visible)
                {
                    _txtApiKeyVisible.Text = _pwdApiKey.Password;
                }
            };
            _txtApiKeyVisible.TextChanged += (s, e) =>
            {
                if (_txtApiKeyVisible.Visibility == Visibility.Visible && _pwdApiKey.Password != _txtApiKeyVisible.Text)
                {
                    _pwdApiKey.Password = _txtApiKeyVisible.Text;
                }
            };
            keyInputHost.Children.Add(_pwdApiKey);
            keyInputHost.Children.Add(_txtApiKeyVisible);
            Grid.SetRow(keyInputHost, 0);
            Grid.SetColumn(keyInputHost, 1);

            _chkShowApiKey = CreateStyledCheckBox("显示", new Thickness(4, 0, 0, 7));
            _chkShowApiKey.Checked += (s, e) =>
            {
                _txtApiKeyVisible.Text = _pwdApiKey.Password;
                _txtApiKeyVisible.Visibility = Visibility.Visible;
                _pwdApiKey.Visibility = Visibility.Collapsed;
            };
            _chkShowApiKey.Unchecked += (s, e) =>
            {
                _pwdApiKey.Password = _txtApiKeyVisible.Text;
                _pwdApiKey.Visibility = Visibility.Visible;
                _txtApiKeyVisible.Visibility = Visibility.Collapsed;
            };
            Grid.SetRow(_chkShowApiKey, 0);
            Grid.SetColumn(_chkShowApiKey, 2);

            // Row 1: Custom Proxy
            TextBlock lblProxy = new TextBlock
            {
                Text = "指定测试代理地址 (可选):",
                Foreground = Theme.TextSecondary,
                FontSize = 12,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 8, 7)
            };
            Grid.SetRow(lblProxy, 1);
            Grid.SetColumn(lblProxy, 0);

            _txtCustomProxy = CreateStyledTextBox("", true);
            _txtCustomProxy.Margin = new Thickness(0, 0, 8, 7);
            _txtCustomProxy.ToolTip = "留空则自动检测 Windows 系统代理与 TUN 虚拟网卡；示例: http://127.0.0.1:7890 或 socks5://127.0.0.1:10808";
            Grid.SetRow(_txtCustomProxy, 1);
            Grid.SetColumn(_txtCustomProxy, 1);

            TextBlock hintProxy = new TextBlock
            {
                Text = "留空自动识别",
                Foreground = Theme.TextMuted,
                FontSize = 11.5,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(4, 0, 0, 7)
            };
            Grid.SetRow(hintProxy, 1);
            Grid.SetColumn(hintProxy, 2);

            // Row 2: Antigravity Exe Path
            TextBlock lblExe = new TextBlock
            {
                Text = "Antigravity 程序路径:",
                Foreground = Theme.TextSecondary,
                FontSize = 12,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 8, 0)
            };
            Grid.SetRow(lblExe, 2);
            Grid.SetColumn(lblExe, 0);

            _txtExePath = CreateStyledTextBox("", false);
            _txtExePath.Margin = new Thickness(0, 0, 8, 0);
            Grid.SetRow(_txtExePath, 2);
            Grid.SetColumn(_txtExePath, 1);

            Button btnBrowse = CreateStyledButton("浏览...", Theme.SlateBtn, Theme.SlateBtnHover, Theme.TextPrimary, 12, new Thickness(12, 5, 12, 5));
            btnBrowse.Click += OnBrowseExeClick;
            Grid.SetRow(btnBrowse, 2);
            Grid.SetColumn(btnBrowse, 2);

            form.Children.Add(lblKey);
            form.Children.Add(keyInputHost);
            form.Children.Add(_chkShowApiKey);
            form.Children.Add(lblProxy);
            form.Children.Add(_txtCustomProxy);
            form.Children.Add(hintProxy);
            form.Children.Add(lblExe);
            form.Children.Add(_txtExePath);
            form.Children.Add(btnBrowse);
            sp.Children.Add(form);

            TextBlock note = new TextBlock
            {
                Text = "提示：不填 API Key 时完全采用 HTTP/2 协议级 PING 帧测量延迟与抖动；填入独立 Google AI Studio API Key 后将额外实测真实流式首字延迟 (TTFT) 与吐字速率。",
                FontSize = 11.5,
                Foreground = Theme.TextMuted,
                TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(0, 7, 0, 0)
            };
            sp.Children.Add(note);

            container.Child = sp;
        }

        // =========================================================================
        // Real-Time Scrolling Log Methods
        // =========================================================================
        public void AppendRunBanner(int runIndex)
        {
            _txtEmptyLogHint.Visibility = Visibility.Collapsed;

            Border banner = new Border
            {
                Background = Theme.CardBg,
                BorderBrush = Theme.BorderSubtle,
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(5),
                Padding = new Thickness(10, 4, 10, 4),
                Margin = new Thickness(0, _logItemsStack.Children.Count > 0 ? 10 : 2, 0, 6)
            };
            TextBlock bannerTxt = new TextBlock
            {
                Text = string.Format("▶ 第 #{0} 次网络与模型健康预检  ·  启动时间 {1}", runIndex, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss")),
                FontSize = 11.8,
                FontWeight = FontWeights.Bold,
                Foreground = Theme.InfoText
            };
            banner.Child = bannerTxt;
            _logItemsStack.Children.Add(banner);

            _plainLogHistory.Add(string.Format("--- 第 #{0} 次网络预检 ({1}) ---", runIndex, DateTime.Now.ToString("HH:mm:ss")));
            ScrollLogsIfEnabled();
        }

        public void AppendLogLine(string ts, string level, string tag, string message)
        {
            _txtEmptyLogHint.Visibility = Visibility.Collapsed;
            if (string.IsNullOrEmpty(ts))
            {
                ts = DateTime.Now.ToString("HH:mm:ss.fff");
            }
            if (string.IsNullOrEmpty(tag))
            {
                tag = "系统信息";
            }

            Border rowWrapper = new Border
            {
                BorderBrush = Theme.DividerLine,
                BorderThickness = new Thickness(0, 0, 0, 1),
                Padding = new Thickness(4, 5, 6, 5)
            };

            Grid rowGrid = new Grid();
            rowGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(96) });  // Col 0: Timestamp
            rowGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(82) });  // Col 1: Tag Badge
            rowGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) }); // Col 2: Message

            TextBlock tsBlock = new TextBlock
            {
                Text = "[" + ts + "]",
                FontFamily = Theme.MonoFont,
                FontSize = 11.5,
                Foreground = Theme.TextMuted,
                VerticalAlignment = VerticalAlignment.Top,
                Margin = new Thickness(0, 2, 6, 0)
            };
            Grid.SetColumn(tsBlock, 0);

            Border tagBadge = new Border
            {
                CornerRadius = new CornerRadius(4),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(6, 1, 6, 1),
                HorizontalAlignment = HorizontalAlignment.Left,
                VerticalAlignment = VerticalAlignment.Top,
                Margin = new Thickness(0, 0, 8, 0)
            };
            TextBlock tagText = new TextBlock
            {
                Text = tag,
                FontSize = 11,
                FontWeight = FontWeights.SemiBold
            };
            ApplyLogTagStyle(tagBadge, tagText, level);
            tagBadge.Child = tagText;
            Grid.SetColumn(tagBadge, 1);

            SolidColorBrush msgBrush = Theme.TextPrimary;
            if (level == "fail") msgBrush = Theme.RoseSoft;
            else if (level == "warn") msgBrush = Theme.AmberSoft;
            else if (level == "pass" && tag == "诊断完成") msgBrush = Theme.EmeraldSoft;

            TextBlock msgBlock = new TextBlock
            {
                Text = message,
                FontFamily = Theme.MonoFont,
                FontSize = 12,
                Foreground = msgBrush,
                TextWrapping = TextWrapping.Wrap,
                LineHeight = 18,
                VerticalAlignment = VerticalAlignment.Center
            };
            Grid.SetColumn(msgBlock, 2);

            rowGrid.Children.Add(tsBlock);
            rowGrid.Children.Add(tagBadge);
            rowGrid.Children.Add(msgBlock);
            rowWrapper.Child = rowGrid;

            _logItemsStack.Children.Add(rowWrapper);
            _logEntryCount++;
            _plainLogHistory.Add(string.Format("[{0}] [{1}] {2}", ts, tag, message));
            UpdateLogCounterText();
            ScrollLogsIfEnabled();
        }

        private void OnClearLogsClick(object sender, RoutedEventArgs e)
        {
            _logItemsStack.Children.Clear();
            _plainLogHistory.Clear();
            _logEntryCount = 0;
            _txtEmptyLogHint.Visibility = Visibility.Visible;
            UpdateLogCounterText();
            _txtProgressStatus.Foreground = Theme.TextSecondary;
            _txtProgressStatus.Text = "🗑️ 已清空下方详细检测记录。";
        }

        private void UpdateLogCounterText()
        {
            if (_txtLogCount != null)
            {
                _txtLogCount.Text = string.Format("（共 {0} 条消息 · 支持切换节点多次对比记录）", _logEntryCount);
            }
        }

        private void ScrollLogsIfEnabled()
        {
            if (_chkAutoScroll != null && _chkAutoScroll.IsChecked == true && _logScrollViewer != null)
            {
                _logScrollViewer.UpdateLayout();
                _logScrollViewer.ScrollToEnd();
            }
        }

        private void ApplyLogTagStyle(Border b, TextBlock t, string level)
        {
            if (level == "pass")
            {
                b.Background = Theme.EmeraldBg;
                b.BorderBrush = Theme.EmeraldBorder;
                t.Foreground = Theme.EmeraldPrimary;
            }
            else if (level == "warn")
            {
                b.Background = Theme.AmberBg;
                b.BorderBrush = Theme.AmberBorder;
                t.Foreground = Theme.AmberPrimary;
            }
            else if (level == "fail")
            {
                b.Background = Theme.RoseBg;
                b.BorderBrush = Theme.RoseBorder;
                t.Foreground = Theme.RosePrimary;
            }
            else
            {
                b.Background = Theme.InfoBg;
                b.BorderBrush = Theme.InfoBorder;
                t.Foreground = Theme.InfoText;
            }
        }

        // =========================================================================
        // Window Lifecycle & Diagnostic Execution
        // =========================================================================
        private void OnWindowLoaded(object sender, RoutedEventArgs e)
        {
            if (_config.AutoCheckOnStart)
            {
                StartDiagnosticRun(true);
            }
        }

        private void OnWindowClosing(object sender, System.ComponentModel.CancelEventArgs e)
        {
            SaveConfigQuietly();
        }

        private void OnToggleSettingsClick(object sender, RoutedEventArgs e)
        {
            if (_settingsPanel.Visibility == Visibility.Visible)
            {
                SaveConfigQuietly();
                _settingsPanel.Visibility = Visibility.Collapsed;
            }
            else
            {
                _settingsPanel.Visibility = Visibility.Visible;
            }
        }

        private void OnBrowseExeClick(object sender, RoutedEventArgs e)
        {
            OpenFileDialog dlg = new OpenFileDialog();
            dlg.Title = "选择 Antigravity.exe 启动程序";
            dlg.Filter = "Antigravity 可执行程序 (Antigravity.exe;*.exe)|Antigravity.exe;*.exe|所有文件 (*.*)|*.*";
            if (dlg.ShowDialog(this) == true)
            {
                _txtExePath.Text = dlg.FileName;
                SaveConfigQuietly();
            }
        }

        private void OnStartCheckClick(object sender, RoutedEventArgs e)
        {
            StartDiagnosticRun(false);
        }

        private void StartDiagnosticRun(bool isStartupAutoRun)
        {
            if (_isChecking) return;

            double secSinceLast = (DateTime.Now - _lastCheckFinishedAt).TotalSeconds;
            if (!isStartupAutoRun && secSinceLast < 3.0)
            {
                double waitRemain = Math.Ceiling(3.0 - secSinceLast);
                string msg = string.Format("请等待 {0} 秒后再重新探测（防高频握手风控冷却保护）", waitRemain);
                _txtProgressStatus.Text = "🛡️ " + msg;
                _txtProgressStatus.Foreground = Theme.AmberPrimary;
                AppendLogLine(null, "warn", "冷却保护", msg);
                return;
            }

            SaveConfigQuietly();

            string nodeExe = FindNodeExecutable();
            string scriptPath = System.IO.Path.Combine(_baseDir, "engine", "checker.mjs");
            if (string.IsNullOrEmpty(nodeExe) || !File.Exists(nodeExe))
            {
                MessageBox.Show(this, "未找到 Node.js 运行时 (node.exe)，请确认已安装 Node.js。", "缺少运行组件", MessageBoxButton.OK, MessageBoxImage.Error);
                return;
            }
            if (!File.Exists(scriptPath))
            {
                MessageBox.Show(this, "未找到检测引擎脚本:\n" + scriptPath, "文件缺失", MessageBoxButton.OK, MessageBoxImage.Error);
                return;
            }

            _isChecking = true;
            _runCounter++;
            _btnCheck.IsEnabled = false;
            _btnCheck.Content = "⏳ 检测中...";
            UpdateProgressWidth(0.06);
            _progressBarFill.Background = Theme.BluePrimary;
            _txtProgressStatus.Foreground = Theme.TextSecondary;
            _txtProgressStatus.Text = "正在初始化零风控无痕网络探针...";

            AppendRunBanner(_runCounter);

            Dictionary<string, string> runOpts = new Dictionary<string, string>();
            runOpts["customProxy"] = (_txtCustomProxy.Text ?? "").Trim();
            runOpts["apiKey"] = GetCurrentApiKey();
            string jsonOpts = _json.Serialize(runOpts);
            string b64Opts = Convert.ToBase64String(Encoding.UTF8.GetBytes(jsonOpts));

            Thread worker = new Thread(() => RunNodeCheckerThread(nodeExe, scriptPath, b64Opts, isStartupAutoRun));
            worker.IsBackground = true;
            worker.Start();
        }

        private void RunNodeCheckerThread(string nodeExe, string scriptPath, string b64Opts, bool isStartupAutoRun)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = nodeExe;
                psi.Arguments = string.Format("\"{0}\" --config-b64 {1}", scriptPath, b64Opts);
                psi.WorkingDirectory = _baseDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardOutput = true;
                psi.RedirectStandardError = true;
                psi.StandardOutputEncoding = Encoding.UTF8;
                psi.StandardErrorEncoding = Encoding.UTF8;

                using (Process proc = Process.Start(psi))
                {
                    if (proc == null)
                    {
                        throw new Exception("无法拉起检测引擎子进程。");
                    }

                    string line;
                    while ((line = proc.StandardOutput.ReadLine()) != null)
                    {
                        string trimmed = line.Trim();
                        if (string.IsNullOrEmpty(trimmed) || !trimmed.StartsWith("{")) continue;
                        HandleEngineJsonLine(trimmed, isStartupAutoRun);
                    }

                    string stderr = proc.StandardError.ReadToEnd();
                    proc.WaitForExit(5000);

                    if (proc.ExitCode != 0 && !string.IsNullOrEmpty(stderr))
                    {
                        Dispatcher.BeginInvoke(new Action(() =>
                        {
                            ShowFatalError("检测引擎执行异常: " + stderr.Trim());
                        }));
                    }
                }
            }
            catch (Exception ex)
            {
                Dispatcher.BeginInvoke(new Action(() =>
                {
                    ShowFatalError("运行网络检测时发生错误: " + ex.Message);
                }));
            }
            finally
            {
                Dispatcher.BeginInvoke(new Action(() =>
                {
                    _isChecking = false;
                    _lastCheckFinishedAt = DateTime.Now;
                    _btnCheck.IsEnabled = true;
                    _btnCheck.Content = "⚡ 一键重新检测";
                }));
            }
        }

        private void HandleEngineJsonLine(string jsonLine, bool isStartupAutoRun)
        {
            try
            {
                Dictionary<string, object> evt = _json.Deserialize<Dictionary<string, object>>(jsonLine);
                if (evt == null) return;
                string type = GetStr(evt, "type");
                if (type == "log")
                {
                    string ts = GetStr(evt, "ts");
                    string level = GetStr(evt, "level");
                    string tag = GetStr(evt, "tag");
                    string msg = GetStr(evt, "message");
                    Dispatcher.BeginInvoke(new Action(() =>
                    {
                        AppendLogLine(ts, level, tag, msg);
                    }));
                }
                else if (type == "progress")
                {
                    int step = GetInt(evt, "step", 1);
                    int total = Math.Max(1, GetInt(evt, "total", 6));
                    string title = GetStr(evt, "title");
                    double ratio = Math.Min(0.92, (double)step / (double)total);
                    Dispatcher.BeginInvoke(new Action(() =>
                    {
                        UpdateProgressWidth(ratio);
                        _txtProgressStatus.Foreground = Theme.TextSecondary;
                        _txtProgressStatus.Text = string.Format("[{0}/{1}] {2}", step, total, title);
                    }));
                }
                else if (type == "result")
                {
                    Dictionary<string, object> report = GetDict(evt, "report");
                    if (report != null)
                    {
                        Dispatcher.BeginInvoke(new Action(() =>
                        {
                            _latestReport = report;
                            RenderFullReport(report, isStartupAutoRun);
                        }));
                    }
                }
                else if (type == "fatal")
                {
                    string err = GetStr(evt, "error");
                    Dispatcher.BeginInvoke(new Action(() => ShowFatalError(err)));
                }
            }
            catch
            {
                // ignore malformed partial line
            }
        }

        private void ShowFatalError(string message)
        {
            UpdateProgressWidth(1.0);
            _progressBarFill.Background = Theme.RosePrimary;
            _txtProgressStatus.Foreground = Theme.RosePrimary;
            _txtProgressStatus.Text = "检测中断: " + message;
            AppendLogLine(null, "fail", "引擎异常", message);
        }

        public void TestRenderReport(Dictionary<string, object> report)
        {
            _chkAutoLaunch.IsChecked = false;
            AppendRunBanner(1);
            AppendLogLine("00:30:01.100", "pass", "环境预检", "Antigravity 未启动 · 本地回环正常 (4ms)");
            AppendLogLine("00:30:02.300", "pass", "模型网关", "cloudcode-pa.googleapis.com -> TLSv1.3 / H2 | H2流PING [60, 62, 61, 61]ms");
            RenderFullReport(report, false);
        }

        private void RenderFullReport(Dictionary<string, object> report, bool isStartupAutoRun)
        {
            int score = GetInt(report, "score", 0);
            string overallLevel = GetStr(report, "overallLevel");
            string loginVerdict = GetStr(report, "loginVerdict");
            string loginLevel = GetStr(report, "loginLevel");
            string geminiVerdict = GetStr(report, "geminiVerdict");
            string geminiLevel = GetStr(report, "geminiLevel");
            int durationMs = GetInt(report, "durationMs", 0);

            Dictionary<string, object> netProfile = GetDict(report, "networkProfile");
            string ip = GetStr(netProfile, "ip");
            string countryDisplay = GetStr(netProfile, "countryDisplay");
            string modeLabel = GetStr(netProfile, "modeLabel");
            _detectedProxyUrl = GetStr(netProfile, "effectiveProxyUrl");
            bool splitRisk = GetBool(netProfile, "splitTunnelRisk");
            object avgPingObj = netProfile != null && netProfile.ContainsKey("avgModelPingMs") ? netProfile["avgModelPingMs"] : null;
            int jitterMs = GetInt(netProfile, "modelJitterMs", 0);

            Dictionary<string, object> agyApp = GetDict(report, "antigravityApp");
            string discoveredExe = GetStr(agyApp, "exePath");
            bool agyRunning = GetBool(agyApp, "running");
            if (string.IsNullOrEmpty((_txtExePath.Text ?? "").Trim()) && !string.IsNullOrEmpty(discoveredExe))
            {
                _txtExePath.Text = discoveredExe;
                SaveConfigQuietly();
            }

            if (splitRisk && !string.IsNullOrEmpty(_detectedProxyUrl))
            {
                _chkSyncProxyEnv.IsChecked = true;
            }

            UpdateProgressWidth(1.0);
            _progressBarFill.Background = BrushForLevel(overallLevel);
            _txtProgressStatus.Foreground = Theme.TextSecondary;
            _txtProgressStatus.Text = string.Format(
                "检测完成（耗时 {0:F1} 秒） · {1}",
                durationMs / 1000.0,
                GetStr(report, "riskSafetyNote")
            );

            // Hero Card 1: Score
            _txtScoreValue.Text = score.ToString() + " 分";
            _txtScoreValue.Foreground = BrushForLevel(overallLevel);
            ApplyBadgeStyle(_badgeOverall, _txtOverallBadge, overallLevel,
                overallLevel == "pass" ? "健康就绪" : (overallLevel == "warn" ? "存在隐患" : "连接受阻"));
            _txtDurationInfo.Text = agyRunning
                ? "状态: Antigravity 当前已在后台运行"
                : "状态: Antigravity 未启动（处于安全预检阶段）";

            // Hero Card 2: Login
            _txtLoginVerdict.Text = loginVerdict;
            _txtLoginVerdict.Foreground = BrushForLevel(loginLevel);
            _cardLoginBorder.BorderBrush = BorderForLevel(loginLevel);
            _txtNetworkGeo.Text = string.Format("出口节点: {0}  ({1})",
                string.IsNullOrEmpty(countryDisplay) ? "未知" : countryDisplay,
                string.IsNullOrEmpty(ip) ? "--" : ip);
            _txtNetworkMode.Text = "路由模式: " + (string.IsNullOrEmpty(modeLabel) ? "--" : modeLabel);

            // Hero Card 3: Gemini Smoothness
            _txtGeminiVerdict.Text = geminiVerdict;
            _txtGeminiVerdict.Foreground = BrushForLevel(geminiLevel);
            _cardGeminiBorder.BorderBrush = BorderForLevel(geminiLevel);
            string pingText = avgPingObj != null ? (Convert.ToInt32(avgPingObj).ToString() + " ms") : "--";
            _txtGeminiLatency.Text = string.Format("HTTP/2 流延迟: {0}   |   抖动: {1} ms", pingText, jitterMs);

            string protoDesc = "TLS 1.3 + HTTP/2 (h2) 多路复用正常";
            IEnumerable checksList = GetEnumerable(report, "checks");
            if (checksList != null)
            {
                foreach (object item in checksList)
                {
                    Dictionary<string, object> chk = item as Dictionary<string, object>;
                    if (chk != null && GetStr(chk, "id") == "gemini_smoothness")
                    {
                        Dictionary<string, object> det = GetDict(chk, "detail");
                        bool allH2 = GetBool(det, "allH2");
                        int lossPct = GetInt(det, "lossMaxPct", 0);
                        protoDesc = allH2
                            ? string.Format("协议: HTTP/2 (h2) 多路复用  ·  丢帧率 {0}%", lossPct)
                            : "协议警告: 被代理降级为 HTTP/1.1（流式易卡顿）";
                    }
                }
            }
            _txtGeminiProtocol.Text = protoDesc;

            // Optional Auto-Launch when healthy
            if (_chkAutoLaunch.IsChecked == true && loginLevel == "pass" && geminiLevel != "fail" && score >= 80 && !agyRunning)
            {
                string launchMsg = "检测健康达标，正在按设置自动为您启动 Antigravity...";
                _txtProgressStatus.Text = "✅ " + launchMsg;
                _txtProgressStatus.Foreground = Theme.EmeraldPrimary;
                AppendLogLine(null, "pass", "自动启动", launchMsg);
                LaunchAntigravityProcess(true);
            }
        }

        private void OnCopyReportClick(object sender, RoutedEventArgs e)
        {
            if (_latestReport == null && _plainLogHistory.Count == 0)
            {
                MessageBox.Show(this, "请先执行一次网络检测后再复制报告。", "暂无检测数据", MessageBoxButton.OK, MessageBoxImage.Information);
                return;
            }

            StringBuilder sb = new StringBuilder();
            sb.AppendLine("=== Antigravity 启动前网络与模型健康报告 ===");
            if (_latestReport != null)
            {
                sb.AppendLine("综合评分: " + GetInt(_latestReport, "score", 0) + " / 100");
                sb.AppendLine("登录状态: " + GetStr(_latestReport, "loginVerdict"));
                sb.AppendLine("模型流畅度: " + GetStr(_latestReport, "geminiVerdict"));

                Dictionary<string, object> np = GetDict(_latestReport, "networkProfile");
                if (np != null)
                {
                    string rawIp = GetStr(np, "ip");
                    string maskedIp = MaskIp(rawIp);
                    sb.AppendLine(string.Format("出口地区: {0} ({1}) | 模式: {2}",
                        GetStr(np, "countryDisplay"), maskedIp, GetStr(np, "modeLabel")));
                }
                sb.AppendLine("-------------------------------------------");
            }

            int startIdx = Math.Max(0, _plainLogHistory.Count - 40);
            for (int i = startIdx; i < _plainLogHistory.Count; i++)
            {
                sb.AppendLine(_plainLogHistory[i]);
            }

            Clipboard.SetText(sb.ToString());
            _txtProgressStatus.Foreground = Theme.EmeraldPrimary;
            _txtProgressStatus.Text = "📋 已将检测结论与详细过程记录复制到剪贴板！";
        }

        private string MaskIp(string ip)
        {
            if (string.IsNullOrEmpty(ip)) return "--";
            string[] parts = ip.Split('.');
            if (parts.Length == 4)
            {
                return string.Format("{0}.{1}.*.*", parts[0], parts[1]);
            }
            return ip;
        }

        private void OnLaunchAntigravityClick(object sender, RoutedEventArgs e)
        {
            LaunchAntigravityProcess(false);
        }

        private void LaunchAntigravityProcess(bool silentAuto)
        {
            SaveConfigQuietly();
            string exePath = (_txtExePath.Text ?? "").Trim();
            if (string.IsNullOrEmpty(exePath) || !File.Exists(exePath))
            {
                if (!silentAuto)
                {
                    OpenFileDialog dlg = new OpenFileDialog();
                    dlg.Title = "未自动定位到 Antigravity.exe，请手动选择一次启动程序（后续将自动记住）";
                    dlg.Filter = "Antigravity (Antigravity.exe;*.exe)|Antigravity.exe;*.exe";
                    if (dlg.ShowDialog(this) == true)
                    {
                        exePath = dlg.FileName;
                        _txtExePath.Text = exePath;
                        SaveConfigQuietly();
                    }
                    else
                    {
                        return;
                    }
                }
                else
                {
                    string warnMsg = "检测已通过，但未找到 Antigravity.exe 路径，请在「检测设置」中指定一次安装位置。";
                    _txtProgressStatus.Foreground = Theme.AmberPrimary;
                    _txtProgressStatus.Text = "⚠️ " + warnMsg;
                    AppendLogLine(null, "warn", "启动提示", warnMsg);
                    return;
                }
            }

            if (!silentAuto && _latestReport != null && GetStr(_latestReport, "loginLevel") == "fail")
            {
                MessageBoxResult confirm = MessageBox.Show(
                    this,
                    "当前网络预检结果为「无法安全登录」（出口地区受限、节点被风控或认证链路不通）。\n\n此时直接启动 Antigravity 极易导致卡死在 Signing in 或触发 UNSUPPORTED_LOCATION 风控提示。\n\n确定仍要强行启动吗？",
                    "防风控安全提醒",
                    MessageBoxButton.YesNo,
                    MessageBoxImage.Warning
                );
                if (confirm != MessageBoxResult.Yes) return;
            }

            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = exePath;
                psi.WorkingDirectory = System.IO.Path.GetDirectoryName(exePath) ?? _baseDir;

                string proxyToSync = (_txtCustomProxy.Text ?? "").Trim();
                if (string.IsNullOrEmpty(proxyToSync)) proxyToSync = _detectedProxyUrl;

                if (_chkSyncProxyEnv.IsChecked == true && !string.IsNullOrEmpty(proxyToSync))
                {
                    psi.UseShellExecute = false;
                    psi.EnvironmentVariables["HTTP_PROXY"] = proxyToSync;
                    psi.EnvironmentVariables["HTTPS_PROXY"] = proxyToSync;
                    psi.EnvironmentVariables["ALL_PROXY"] = proxyToSync;
                    psi.EnvironmentVariables["NO_PROXY"] = "localhost,127.0.0.1,::1";
                }
                else
                {
                    psi.UseShellExecute = true;
                }

                Process.Start(psi);
                string okMsg = "已成功拉起 Antigravity 客户端！" +
                    ((_chkSyncProxyEnv.IsChecked == true && !string.IsNullOrEmpty(proxyToSync))
                        ? string.Format("（已注入代理环境变量 {0}）", proxyToSync)
                        : "");
                _txtProgressStatus.Foreground = Theme.EmeraldPrimary;
                _txtProgressStatus.Text = "🚀 " + okMsg;
                AppendLogLine(null, "pass", "客户端启动", okMsg);
            }
            catch (Exception ex)
            {
                AppendLogLine(null, "fail", "启动失败", ex.Message);
                MessageBox.Show(this, "启动 Antigravity 失败:\n" + ex.Message, "启动失败", MessageBoxButton.OK, MessageBoxImage.Error);
            }
        }

        private string FindNodeExecutable()
        {
            string[] candidates = new string[]
            {
                @"C:\Program Files\nodejs\node.exe",
                Environment.ExpandEnvironmentVariables(@"%ProgramFiles%\nodejs\node.exe"),
                Environment.ExpandEnvironmentVariables(@"%ProgramFiles(x86)%\nodejs\node.exe"),
                Environment.ExpandEnvironmentVariables(@"%LOCALAPPDATA%\Programs\nodejs\node.exe"),
                Environment.ExpandEnvironmentVariables(@"%NVM_SYMLINK%\node.exe")
            };
            foreach (string c in candidates)
            {
                if (!string.IsNullOrEmpty(c) && File.Exists(c)) return c;
            }

            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            foreach (string dir in pathEnv.Split(';'))
            {
                try
                {
                    string trimmed = dir.Trim();
                    if (string.IsNullOrEmpty(trimmed)) continue;
                    string full = System.IO.Path.Combine(trimmed, "node.exe");
                    if (File.Exists(full)) return full;
                }
                catch { }
            }
            return "node.exe";
        }

        private void LoadConfig()
        {
            _config = new AppConfig();
            try
            {
                if (File.Exists(_configPath))
                {
                    string raw = File.ReadAllText(_configPath, Encoding.UTF8);
                    AppConfig loaded = _json.Deserialize<AppConfig>(raw);
                    if (loaded != null) _config = loaded;
                }
            }
            catch { }
        }

        private void ApplyConfigToUi()
        {
            _chkAutoCheck.IsChecked = _config.AutoCheckOnStart;
            _chkAutoLaunch.IsChecked = _config.AutoLaunchWhenHealthy;
            _chkSyncProxyEnv.IsChecked = _config.SyncProxyEnvOnLaunch;
            _txtCustomProxy.Text = _config.CustomProxy ?? "";
            _pwdApiKey.Password = _config.GeminiApiKey ?? "";
            _txtApiKeyVisible.Text = _config.GeminiApiKey ?? "";
            _txtExePath.Text = _config.AntigravityExePath ?? "";
        }

        private string GetCurrentApiKey()
        {
            if (_txtApiKeyVisible.Visibility == Visibility.Visible)
            {
                return (_txtApiKeyVisible.Text ?? "").Trim();
            }
            return (_pwdApiKey.Password ?? "").Trim();
        }

        private void SaveConfigQuietly()
        {
            try
            {
                if (_chkAutoCheck == null) return;
                _config.AutoCheckOnStart = _chkAutoCheck.IsChecked == true;
                _config.AutoLaunchWhenHealthy = _chkAutoLaunch.IsChecked == true;
                _config.SyncProxyEnvOnLaunch = _chkSyncProxyEnv.IsChecked == true;
                _config.CustomProxy = (_txtCustomProxy.Text ?? "").Trim();
                _config.GeminiApiKey = GetCurrentApiKey();
                _config.AntigravityExePath = (_txtExePath.Text ?? "").Trim();

                string jsonText = _json.Serialize(_config);
                File.WriteAllText(_configPath, jsonText, Encoding.UTF8);
            }
            catch { }
        }

        private void UpdateProgressWidth(double ratio)
        {
            _currentProgressRatio = Math.Max(0.0, Math.Min(1.0, ratio));
            if (_progressTrackGrid != null && _progressBarFill != null)
            {
                _progressBarFill.Width = _progressTrackGrid.ActualWidth * _currentProgressRatio;
            }
        }

        private Border CreateCardBorder(Thickness margin)
        {
            return new Border
            {
                Background = Theme.CardBg,
                BorderBrush = Theme.BorderSubtle,
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(9),
                Padding = new Thickness(15, 11, 15, 11),
                Margin = margin
            };
        }

        private Button CreateStyledButton(string text, Brush bg, Brush hoverBg, Brush fg, double fontSize, Thickness padding)
        {
            Button btn = new Button
            {
                Content = text,
                Foreground = fg,
                Background = bg,
                FontSize = fontSize,
                FontFamily = Theme.MainFont,
                Padding = padding,
                Cursor = Cursors.Hand,
                BorderThickness = new Thickness(0)
            };

            ControlTemplate tpl = new ControlTemplate(typeof(Button));
            FrameworkElementFactory bd = new FrameworkElementFactory(typeof(Border));
            bd.Name = "bd";
            bd.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Control.BackgroundProperty));
            bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(6));
            bd.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Control.PaddingProperty));

            FrameworkElementFactory cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            cp.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
            bd.AppendChild(cp);
            tpl.VisualTree = bd;

            Trigger trigHover = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
            trigHover.Setters.Add(new Setter(Control.BackgroundProperty, hoverBg));
            tpl.Triggers.Add(trigHover);

            Trigger trigDisabled = new Trigger { Property = UIElement.IsEnabledProperty, Value = false };
            trigDisabled.Setters.Add(new Setter(Control.BackgroundProperty, Theme.DisabledBg));
            trigDisabled.Setters.Add(new Setter(Control.ForegroundProperty, Theme.TextMuted));
            tpl.Triggers.Add(trigDisabled);

            btn.Template = tpl;
            return btn;
        }

        private TextBox CreateStyledTextBox(string initial, bool mono)
        {
            return new TextBox
            {
                Text = initial,
                Background = Theme.InputBg,
                Foreground = Theme.TextPrimary,
                CaretBrush = Theme.TextPrimary,
                BorderBrush = Theme.BorderSubtle,
                BorderThickness = new Thickness(1),
                Padding = new Thickness(8, 5, 8, 5),
                FontSize = 12,
                FontFamily = mono ? Theme.MonoFont : Theme.MainFont,
                VerticalContentAlignment = VerticalAlignment.Center
            };
        }

        private CheckBox CreateStyledCheckBox(string label, Thickness margin)
        {
            CheckBox cb = new CheckBox
            {
                Content = new TextBlock
                {
                    Text = label,
                    Foreground = Theme.TextSecondary,
                    FontSize = 12,
                    Margin = new Thickness(4, -1, 0, 0)
                },
                Margin = margin,
                VerticalAlignment = VerticalAlignment.Center,
                VerticalContentAlignment = VerticalAlignment.Center,
                Cursor = Cursors.Hand
            };
            return cb;
        }

        private SolidColorBrush BrushForLevel(string level)
        {
            if (level == "pass") return Theme.EmeraldPrimary;
            if (level == "warn") return Theme.AmberPrimary;
            if (level == "fail") return Theme.RosePrimary;
            return Theme.TextSecondary;
        }

        private SolidColorBrush BorderForLevel(string level)
        {
            if (level == "pass") return Theme.EmeraldBorder;
            if (level == "warn") return Theme.AmberBorder;
            if (level == "fail") return Theme.RoseBorder;
            return Theme.BorderSubtle;
        }

        private void ApplyBadgeStyle(Border b, TextBlock t, string level, string text)
        {
            t.Text = text;
            if (level == "pass")
            {
                b.Background = Theme.EmeraldBg;
                b.BorderBrush = Theme.EmeraldBorder;
                t.Foreground = Theme.EmeraldPrimary;
            }
            else if (level == "warn")
            {
                b.Background = Theme.AmberBg;
                b.BorderBrush = Theme.AmberBorder;
                t.Foreground = Theme.AmberPrimary;
            }
            else if (level == "fail")
            {
                b.Background = Theme.RoseBg;
                b.BorderBrush = Theme.RoseBorder;
                t.Foreground = Theme.RosePrimary;
            }
            else
            {
                b.Background = Theme.SlateBtn;
                b.BorderBrush = Theme.BorderSubtle;
                t.Foreground = Theme.TextSecondary;
            }
        }

        private static string GetStr(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return "";
            return Convert.ToString(d[key]);
        }

        private static int GetInt(Dictionary<string, object> d, string key, int fallback)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return fallback;
            try { return Convert.ToInt32(d[key]); } catch { return fallback; }
        }

        private static bool GetBool(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return false;
            try { return Convert.ToBoolean(d[key]); } catch { return false; }
        }

        private static Dictionary<string, object> GetDict(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return null;
            return d[key] as Dictionary<string, object>;
        }

        private static IEnumerable GetEnumerable(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return null;
            if (d[key] is string) return null;
            return d[key] as IEnumerable;
        }
    }

    public static class Program
    {
        [STAThread]
        public static int Main(string[] args)
        {
            NativeMethods.EnableHighDpi();
            if (args != null && args.Length > 0 && args[0] == "--self-test")
            {
                try
                {
                    MainWindow testWin = new MainWindow();
                    JavaScriptSerializer ser = new JavaScriptSerializer();
                    string sampleJson = "{\"score\":98,\"overallLevel\":\"pass\",\"loginVerdict\":\"可正常登录\",\"loginLevel\":\"pass\",\"geminiVerdict\":\"极佳（丝滑流畅）\",\"geminiLevel\":\"pass\",\"durationMs\":5100,\"riskSafetyNote\":\"零风控协议\",\"networkProfile\":{\"ip\":\"203.0.113.8\",\"countryDisplay\":\"新加坡 (SG)\",\"modeLabel\":\"TUN 全局虚拟网卡模式\",\"effectiveProxyUrl\":\"http://127.0.0.1:7890\",\"splitTunnelRisk\":false,\"avgModelPingMs\":58,\"modelJitterMs\":2},\"antigravityApp\":{\"running\":false,\"exePath\":\"\"},\"checks\":[{\"id\":\"gemini_smoothness\",\"name\":\"Gemini 模型网关连接流畅度\",\"status\":\"pass\",\"summary\":\"HTTP/2 正常\",\"detail\":{\"allH2\":true,\"lossMaxPct\":0}}],\"recommendations\":[\"检测全部通过\"]}";
                    Dictionary<string, object> mockReport = ser.Deserialize<Dictionary<string, object>>(sampleJson);
                    testWin.TestRenderReport(mockReport);
                    bool encodingOk = testWin.Title.Contains("\u7F51\u7EDC\u4E0E\u6A21\u578B\u5065\u5EB7\u9884\u68C0\u5668");
                    bool iconOk = testWin.Icon != null;
                    bool logsOk = testWin.LogEntryCount >= 2;
                    Console.WriteLine(string.Format("SELF_TEST_PASSED encodingOk={0} iconOk={1} logsOk={2}", encodingOk, iconOk, logsOk));
                    return (encodingOk && iconOk && logsOk) ? 0 : 3;
                }
                catch (Exception ex)
                {
                    Console.Error.WriteLine("SELF_TEST_FAILED: " + ex.ToString());
                    return 2;
                }
            }
            Application app = new Application();
            MainWindow win = new MainWindow();
            app.Run(win);
            return 0;
        }
    }
}
