// The installer: one window, one button. It unpacks the game for this user only, so Windows does not ask for an administrator.
// Quietly: Setup.exe /S   Another folder: /D=C:\folder   Without shortcuts and list entry: /PLAIN
using System; using System.Diagnostics; using System.Drawing; using System.IO; using System.IO.Compression; using System.Reflection; using System.Text; using System.Threading; using System.Windows.Forms; using Microsoft.Win32;
[assembly: AssemblyTitle("Bryce's Chess Set Setup")] [assembly: AssemblyProduct("Bryce's Chess Set")] [assembly: AssemblyVersion("1.0.0.0")]
static class Setup {
  const string NAME = "Bryce's Chess Set", EXE = "BrycesChessSet.exe";
  static string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Bryces Chess Set"); static bool plain;
  [STAThread] static int Main(string[] args) {
    bool quiet = false; foreach (var a in args) { if (a == "/S") quiet = true; else if (a == "/PLAIN") plain = true; else if (a.StartsWith("/D=")) dir = Path.GetFullPath(a.Substring(3)); }
    if (quiet) { try { Install(_ => { }); return 0; } catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; } }
    Application.EnableVisualStyles(); Application.Run(new Window()); return 0;
  }
  public static void Install(Action<int> step) {
    using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("game.zip")) using (var z = new ZipArchive(s)) {
      long all = 0, done = 0; foreach (var e in z.Entries) all += e.Length; var names = new StringBuilder(); Directory.CreateDirectory(dir); var root = Path.GetFullPath(dir) + "\\"; var buf = new byte[1 << 20];
      foreach (var e in z.Entries) {
        var f = Path.GetFullPath(Path.Combine(dir, e.FullName)); if (!f.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new IOException("bad file name"); Directory.CreateDirectory(Path.GetDirectoryName(f));
        using (var i = e.Open()) using (var o = File.Create(f)) { int n; while ((n = i.Read(buf, 0, buf.Length)) > 0) { o.Write(buf, 0, n); done += n; step((int)(done * 100 / all)); } } names.AppendLine(e.FullName);
      }
      File.WriteAllText(Path.Combine(dir, "files.txt"), names.ToString()); if (plain) return; var exe = Path.Combine(dir, EXE);
      foreach (var place in new[] { Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.Programs }) Link(Path.Combine(Environment.GetFolderPath(place), NAME + ".lnk"), exe);
      using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\BrycesChessSet")) { k.SetValue("DisplayName", NAME); k.SetValue("DisplayVersion", "1.0"); k.SetValue("Publisher", "mikeoverbay"); k.SetValue("DisplayIcon", exe); k.SetValue("InstallLocation", dir); k.SetValue("UninstallString", "\"" + exe + "\" --uninstall"); k.SetValue("EstimatedSize", (int)(all / 1024)); k.SetValue("NoModify", 1); k.SetValue("NoRepair", 1); }
    }
  }
  static void Link(string at, string exe) { dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")); dynamic l = sh.CreateShortcut(at); l.TargetPath = exe; l.WorkingDirectory = dir; l.Description = "3D chess for two or four players"; l.Save(); }
  class Window : Form {
    readonly Label what = new Label(); readonly ProgressBar bar = new ProgressBar(); readonly Button go = new Button(), no = new Button(); bool ready, busy;
    public Window() {
      AutoScaleMode = AutoScaleMode.Dpi; AutoScaleDimensions = new SizeF(96, 96); Text = NAME; Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); ClientSize = new Size(470, 215); FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen; BackColor = Color.FromArgb(22, 26, 23); ForeColor = Color.FromArgb(239, 230, 214); Font = new Font("Segoe UI", 11);
      var h = new Label { Text = NAME, Font = new Font("Georgia", 20, FontStyle.Bold), ForeColor = Color.FromArgb(226, 184, 105), AutoSize = true, Location = new Point(20, 16) };
      what.Text = "This puts the game on your computer, with a shortcut on your desktop. It needs about 120 MB and nothing else."; what.SetBounds(22, 64, 426, 50); bar.SetBounds(24, 122, 422, 16); bar.Visible = false;
      foreach (var b in new[] { go, no }) { b.FlatStyle = FlatStyle.Flat; b.UseVisualStyleBackColor = false; } go.Text = "Install"; go.SetBounds(306, 158, 140, 40); go.BackColor = Color.FromArgb(226, 184, 105); go.ForeColor = Color.FromArgb(28, 20, 6); no.Text = "Cancel"; no.SetBounds(156, 158, 140, 40); no.BackColor = Color.FromArgb(27, 32, 28);
      go.Click += (s, e) => { if (ready) { Process.Start(new ProcessStartInfo(Path.Combine(dir, EXE)) { WorkingDirectory = dir }); Close(); } else Start(); }; no.Click += (s, e) => Close(); FormClosing += (s, e) => { if (busy) e.Cancel = true; }; AcceptButton = go; Controls.AddRange(new Control[] { h, what, bar, go, no });
    }
    void Start() {
      busy = true; go.Enabled = no.Enabled = false; bar.Visible = true; what.Text = "Installing…"; int seen = -1;
      new Thread(() => { string bad = null; try { Install(p => { if (p != seen) { seen = p; BeginInvoke((Action)(() => bar.Value = p)); } }); } catch (Exception e) { bad = e.Message; }
        BeginInvoke((Action)(() => { busy = false; go.Enabled = no.Enabled = true; no.Text = "Close"; if (bad == null) { ready = true; go.Text = "Play now"; what.Text = "All done. You will find the game on your desktop and in the Start menu."; } else { bar.Visible = false; go.Text = "Try again"; what.Text = "That did not work. If the game is open, close it and try again. (" + bad + ")"; } })); }) { IsBackground = true }.Start();
    }
  }
}
