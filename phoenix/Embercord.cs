using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Forms;
using System.Linq;

partial class Embercord : Form {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT rect);
    struct RECT { public int left, top, right, bottom; }
    readonly IntPtr host;
    readonly Button save = new Button();
    readonly Timer timer = new Timer { Interval = 300 };
    static readonly string folder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "private");
    static readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 16777216 };
    class Snapshot {
        [System.Web.Script.Serialization.ScriptIgnore] public string identity;
        public string capturedUtc;
        public string conversation;
        public List<string> messages = new List<string>();
    }
    static IntPtr Phoenix() {
        foreach (var p in Process.GetProcessesByName("Discord")) {
            try {
                if (p.MainWindowHandle != IntPtr.Zero && Path.GetFileName(Path.GetDirectoryName(p.MainModule.FileName))
                    .StartsWith("phoenix-", StringComparison.OrdinalIgnoreCase)) return p.MainWindowHandle;
            } catch (System.ComponentModel.Win32Exception) {} catch (InvalidOperationException) {}
            finally { p.Dispose(); }
        }
        return IntPtr.Zero;
    }
    static Snapshot Read(IntPtr hwnd) {
        if (hwnd == IntPtr.Zero || IsIconic(hwnd)) throw new Exception("Open a chat in Phoenix first.");
        var root = AutomationElement.FromHandle(hwnd);
        var lists = root.FindAll(TreeScope.Descendants,
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.List));
        var chat = lists.Cast<AutomationElement>().SingleOrDefault(x =>
            !x.Current.IsOffscreen && x.Current.Name.StartsWith("Messages in ", StringComparison.OrdinalIgnoreCase));
        if (chat == null) throw new Exception("No English message list found. Open a Phoenix conversation.");
        var title = root.Current.Name;
        var snap = new Snapshot { identity = title + "\n" + String.Join(".", chat.GetRuntimeId()), capturedUtc = DateTime.UtcNow.ToString("o"), conversation = chat.Current.Name };
        var bounds = chat.Current.BoundingRectangle;
        bounds.Intersect(root.Current.BoundingRectangle);
        var rows = chat.FindAll(TreeScope.Children,
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem));
        foreach (AutomationElement row in rows) {
            var props = row.Current;
            if (props.IsOffscreen || !bounds.IntersectsWith(props.BoundingRectangle)) continue;
            string name = props.Name;
            if (!String.IsNullOrWhiteSpace(name)) snap.messages.Add(name);
        }
        if (root.Current.Name != title || chat.Current.Name != snap.conversation || snap.messages.Count == 0)
            throw new Exception("No stable visible rows. Try again.");
        return snap;
    }
    static string Write(Snapshot snapshot, string dir) {
        Directory.CreateDirectory(dir);
        string file = Path.Combine(dir, DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff") + "-" + Guid.NewGuid().ToString("N").Substring(0,8) + ".json");
        using (var stream = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None))
        using (var writer = new StreamWriter(stream, new UTF8Encoding(false))) writer.Write(json.Serialize(snapshot));
        return file;
    }
    Embercord(IntPtr hwnd) {
        host = hwnd;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = true;
        Text = "Embercord";
        AutoScaleMode = AutoScaleMode.None;
        ClientSize = new Size(490, 36);
        BackColor = Color.FromArgb(38,32,41);
        Font = new Font("Segoe UI", 9F, FontStyle.Bold);
        Setup(save, "Embercord  |  Save chat", 0, 176);
        save.ForeColor = Color.FromArgb(255,183,122);
        save.Click += delegate {
            try {
                var snap = Read(host);
                Write(snap, folder);
                save.Text = "Saved " + snap.messages.Count + " rows";
            } catch (Exception e) { MessageBox.Show(this, e.Message, "Embercord"); }
        };
        Setup(watchButton, "Watch chat", 176, 130);
        watchButton.Click += delegate { ToggleWatch(); };
        SetupTools();
        var open = new Button();
        Setup(open, "Files", 408, 48);
        open.Click += delegate { Directory.CreateDirectory(folder); Process.Start("explorer.exe", "\"" + folder + "\""); };
        var close = new Button();
        Setup(close, "X", 456, 34);
        close.Click += delegate { Close(); };
        timer.Tick += delegate { Follow(); };
        timer.Start();
        Opacity = 0;
    }
    void Setup(Button b, string title, int left, int width) {
        b.Text = title;
        b.SetBounds(left,0,width,36);
        b.FlatStyle = FlatStyle.Flat;
        b.FlatAppearance.BorderSize = 0;
        b.ForeColor = Color.White;
        Controls.Add(b);
    }
    void Follow() {
        if (GetWindow(Handle, 4) != host) SetWindowLongPtrW(Handle, -8, host);
        RECT r;
        if (!GetWindowRect(host,out r)) { Close(); return; }
        if (dialog || !Enabled) return;
        var active = GetForegroundWindow();
        if ((active != host && active != Handle) || IsIconic(host)) { if (watch != null) StopWatch("Watch chat"); Hide(); return; }
        Location = new Point(Math.Max(r.left, r.right - Width - 160), r.top + 38);
        Opacity = 1;
        if (!Visible) Show();
        PollChat();
        CountCharacters();
    }
    [DllImport("user32.dll")] static extern IntPtr SetWindowLongPtrW(IntPtr hwnd, int index, IntPtr value);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, int command);
    protected override bool ShowWithoutActivation { get { return true; } }
    [STAThread] static int Main(string[] args) {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        if (args.Contains("--test")) {
            TestTools();
            TestWatch(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"test-data",Guid.NewGuid().ToString("N")));
            var sample = new Snapshot { conversation = "test", capturedUtc = "test" };
            sample.messages.Add("hello\n\"world\" \u2605");
            string path = Write(sample, Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"test-data"));
            var parsed = json.Deserialize<Snapshot>(File.ReadAllText(path));
            Console.WriteLine("Watch, timestamp and counter tests passed.");
            return parsed.messages.Single() == sample.messages.Single() ? 0 : 1;
        }
        var hwnd = Phoenix();
        if (args.Contains("--probe")) {
            try {
                var s = Read(hwnd);
                System.Threading.Thread.Sleep(2100);
                var repeated = Read(hwnd);
                if (s.identity != repeated.identity || s.conversation != repeated.conversation) return 2;
                Console.WriteLine("Stable Phoenix conversation. Visible message rows: " + s.messages.Count);
                return 0;
            } catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
        }
        if (hwnd == IntPtr.Zero) { MessageBox.Show("Start Discord Phoenix first.", "Embercord"); return 1; }
        bool first;
        using (var mutex = new System.Threading.Mutex(true, "Local\\EmbercordPhoenixOverlay",out first)) {
            if (first) Application.Run(new Embercord(hwnd));
        }
        return 0;
    }
}
