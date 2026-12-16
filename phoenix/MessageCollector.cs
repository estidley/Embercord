using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Windows.Forms;

partial class Embercord {
    sealed class WatchSession {
        readonly string identity;
        readonly string label;
        readonly string path;
        readonly Dictionary<string, int> seen = new Dictionary<string, int>();
        public int Total { get; private set; }

        public WatchSession(Snapshot first, string dir) {
            if (String.IsNullOrEmpty(first.identity)) throw new InvalidOperationException("Cannot identify this chat.");
            identity = first.identity;
            label = first.conversation;
            path = Path.Combine(dir, "watch-" + Guid.NewGuid().ToString("N") + ".jsonl");
        }

        public void Accept(Snapshot current) {
            if (current.identity != identity || current.conversation != label)
                throw new InvalidOperationException("Conversation changed.");
            var additions = new Snapshot { conversation = label, capturedUtc = current.capturedUtc };
            var counts = new Dictionary<string,int>();
            foreach (var text in current.messages) {
                int count, previous;
                counts.TryGetValue(text, out count);
                seen.TryGetValue(text, out previous);
                counts[text] = ++count;
                if (count > previous) additions.messages.Add(text);
            }
            if (additions.messages.Count == 0) return;
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.AppendAllText(path, json.Serialize(additions) + Environment.NewLine, new UTF8Encoding(false));
            foreach (var pair in counts) seen[pair.Key] = Math.Max(pair.Value, seen.ContainsKey(pair.Key) ? seen[pair.Key] : 0);
            Total += additions.messages.Count;
        }
    }

    readonly Button watchButton = new Button();
    WatchSession watch;
    DateTime nextRead;
    bool busy;
    void StopWatch(string reason) {
        watch = null;
        watchButton.Text = reason;
        watchButton.BackColor = BackColor;
    }
    void ToggleWatch() {
        if (watch != null) { StopWatch("Watch chat"); return; }
        if (busy) return;
        try {
            dialog = true;
            var first = Read(host);
            if (MessageBox.Show(this, "Save visible rows from this chat every two seconds while Phoenix is active?\n\n"
                + first.conversation + "\n\nFiles are plaintext on this PC. Watch stops when you change chats or leave Phoenix.",
                "Embercord | Watch chat", MessageBoxButtons.YesNo, MessageBoxIcon.Question,
                MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            watch = new WatchSession(first, folder);
            nextRead = DateTime.MinValue;
            watchButton.Text = "Stop watch";
            watchButton.BackColor = System.Drawing.Color.FromArgb(145,56,34);
        } catch (Exception e) { MessageBox.Show(this, e.Message, "Embercord"); }
        finally { dialog = false; }
    }
    async void PollChat() {
        if (watch == null || busy || DateTime.UtcNow < nextRead) return;
        busy = true;
        var session = watch;
        try {
            var current = await System.Threading.Tasks.Task.Run(() => Read(host));
            if (IsDisposed || watch != session) return;
            var active = GetForegroundWindow();
            if ((active != host && active != Handle) || IsIconic(host)) { StopWatch("Watch chat"); return; }
            session.Accept(current);
            watchButton.Text = "Stop | " + session.Total;
        } catch (Exception) {
            if (!IsDisposed && watch == session) StopWatch("Stopped | Retry");
        } finally {
            nextRead = DateTime.UtcNow.AddSeconds(2);
            busy = false;
        }
    }
    static void TestWatch(string dir) {
        var first = new Snapshot { identity = "a", conversation = "sample", capturedUtc = "1" };
        first.messages.AddRange(new [] { "A", "B", "B" });
        var session = new WatchSession(first, dir);
        session.Accept(first);
        session.Accept(first);
        var next = new Snapshot { identity = "a", conversation = "sample", capturedUtc = "2" };
        next.messages.AddRange(new [] { "B", "C\nD" });
        session.Accept(next);
        session.Accept(first);
        next.identity = "b";
        next.messages.Add("should never save");
        try { session.Accept(next); throw new Exception("Accepted another chat"); }
        catch (InvalidOperationException) {}
        var lines = File.ReadAllLines(Directory.GetFiles(dir, "watch-*.jsonl").Single());
        if (session.Total != 4 || lines.Length != 2 || json.Deserialize<Snapshot>(lines[1]).messages.Single() != "C\nD"
            || !json.Deserialize<Snapshot>(lines[0]).messages.SequenceEqual(first.messages))
            throw new Exception("Watch history mismatch");
    }
}
