// SPDX-License-Identifier: GPL-3.0-or-later
// Windows adaptations of src/plugins/characterCounter and src/plugins/sendTimestamps.
using System;
using System.Drawing;
using System.Linq;
using System.Windows.Automation;
using System.Windows.Forms;

partial class Embercord {
    readonly Button tools = new Button();
    int limit;
    bool counting;
    bool dialog;
    static int DraftLength(IntPtr hwnd) {
        var root = AutomationElement.FromHandle(hwnd);
        var fields = root.FindAll(TreeScope.Descendants,
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit));
        var field = fields.Cast<AutomationElement>().SingleOrDefault(x => !x.Current.IsOffscreen &&
            !x.Current.IsPassword && x.Current.Name.StartsWith("Message ", StringComparison.OrdinalIgnoreCase));
        if (field == null) return -1;
        return ((ValuePattern)field.GetCurrentPattern(ValuePattern.Pattern)).Current.Value.Length;
    }

    static Color CounterColor(int length, int max) {
        int percent = length * 100 / max;
        return percent < 50 ? Color.White : percent < 75 ? Color.Gold : percent < 90 ? Color.Orange : Color.Salmon;
    }

    async void CountCharacters() {
        if (limit == 0 || counting) return;
        counting = true;
        int length = -1;
        try { length = await System.Threading.Tasks.Task.Run(() => DraftLength(host)); }
        catch (ElementNotAvailableException) {}
        catch (InvalidOperationException) {}
        catch (System.Runtime.InteropServices.COMException) {}
        finally { counting = false; }
        if (IsDisposed || limit == 0) return;
        tools.Text = length < 0 ? "Tools" : length + "/" + limit;
        tools.ForeColor = length < 0 ? Color.White : CounterColor(length, limit);
    }

    void SetupTools() {
        Setup(tools, "Tools", 306, 102);
        var menu = new ContextMenuStrip();
        menu.Items.Add("Timestamp picker", null, delegate { TimestampPicker(); });
        menu.Items.Add(new ToolStripSeparator());
        foreach (int max in new [] { 0, 2000, 4000 }) {
            var item = new ToolStripMenuItem(max == 0 ? "Counter off" : "Count draft / " + max);
            item.Click += delegate { limit = max; tools.Text = "Tools"; tools.ForeColor = Color.White; };
            menu.Opening += delegate { item.Checked = limit == max; };
            menu.Items.Add(item);
        }
        tools.Click += delegate { menu.Show(tools, new Point(0, tools.Height)); };
        FormClosed += delegate { menu.Dispose(); };
    }

    static readonly string[] formats = { "R Relative", "t Short time", "T Long time", "d Short date",
        "s Short date and time", "S Short date and long time", "D Long date", "f Date and time", "F Weekday, date and time" };
    static string Timestamp(DateTimeOffset time, int index) {
        return "<t:" + time.ToUnixTimeSeconds() + ":" + formats[index][0] + ">";
    }
    void TimestampPicker() {
        dialog = true;
        try {
            using (var form = new Form { Text = "Embercord | Local time", ClientSize = new Size(350, 168),
                StartPosition = FormStartPosition.CenterParent, FormBorderStyle = FormBorderStyle.FixedDialog,
                MaximizeBox = false, MinimizeBox = false }) {
                var date = new DateTimePicker { Format = DateTimePickerFormat.Custom, CustomFormat = "yyyy-MM-dd HH:mm:ss" };
                var style = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList };
                style.Items.AddRange(formats);
                style.SelectedIndex = 7;
                var preview = new TextBox { ReadOnly = true };
                var copy = new Button { Text = "Copy timestamp" };
                date.SetBounds(16,14,318,26);
                style.SetBounds(16,50,318,26);
                preview.SetBounds(16,86,318,26);
                copy.SetBounds(16,120,318,32);
                form.Controls.AddRange(new Control[] { date, style, preview, copy });
                EventHandler update = delegate {
                    var local = DateTime.SpecifyKind(date.Value, DateTimeKind.Unspecified);
                    copy.Enabled = !TimeZoneInfo.Local.IsInvalidTime(local) && !TimeZoneInfo.Local.IsAmbiguousTime(local);
                    preview.Text = copy.Enabled ? Timestamp(new DateTimeOffset(local), style.SelectedIndex)
                        : "Choose a time outside the daylight saving change.";
                };
                date.ValueChanged += update;
                style.SelectedIndexChanged += update;
                update(null, EventArgs.Empty);
                copy.Click += delegate {
                    try { Clipboard.SetText(preview.Text); form.Close(); }
                    catch (System.Runtime.InteropServices.ExternalException) { copy.Text = "Clipboard busy. Retry"; }
                };
                form.ShowDialog(this);
            }
        } finally { dialog = false; }
    }

    static void TestTools() {
        var epoch = DateTimeOffset.FromUnixTimeSeconds(1700000000);
        for (int i = 0; i < formats.Length; i++)
            if (Timestamp(epoch, i) != "<t:1700000000:" + "RtTdsSDfF"[i] + ">") throw new Exception("Timestamp format");
        if (CounterColor(999,2000) != Color.White || CounterColor(1000,2000) != Color.Gold ||
            CounterColor(3000,4000) != Color.Orange || CounterColor(3600,4000) != Color.Salmon)
            throw new Exception("Counter thresholds");
    }
}
