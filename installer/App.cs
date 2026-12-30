// Bryce's Chess Set as a Windows program: a small server for the pages (this computer only), Stockfish, and a window of its own.
// It does what server.py does. BrycesChessSet.exe --uninstall takes everything off again.
using System; using System.Collections.Generic; using System.Diagnostics; using System.Globalization; using System.IO; using System.Net; using System.Text; using System.Text.RegularExpressions; using System.Threading; using System.Web.Script.Serialization; using System.Windows.Forms; using Microsoft.Win32;
[assembly: System.Reflection.AssemblyTitle("Bryce's Chess Set")] [assembly: System.Reflection.AssemblyProduct("Bryce's Chess Set")] [assembly: System.Reflection.AssemblyVersion("1.0.0.0")]
static class App {
  const string NAME = "Bryce's Chess Set", MOVE = "[a-h][1-8][a-h][1-8][qrbn]?";
  static readonly string Here = AppDomain.CurrentDomain.BaseDirectory;
  static string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Bryces Chess Set Data");
  static int port = 8797; static string origin; static readonly Fish fish = new Fish();
  static readonly Dictionary<string, string> Kinds = new Dictionary<string, string> { { ".html", "text/html; charset=utf-8" }, { ".js", "text/javascript; charset=utf-8" }, { ".css", "text/css; charset=utf-8" }, { ".jpg", "image/jpeg" } };

  [STAThread] static int Main(string[] args) {
    if (args.Length > 0 && args[0] == "--uninstall") return Uninstall.Ask(Here, Data);
    if (args.Length > 1 && args[0] == "--remove") return Uninstall.Go(args[1], Data);
    bool serve = Array.IndexOf(args, "--serve") >= 0; int i = Array.IndexOf(args, "--port"); if (i >= 0) port = int.Parse(args[i + 1]); i = Array.IndexOf(args, "--data"); if (i >= 0) Data = args[i + 1];
    Directory.CreateDirectory(Data); origin = "http://localhost:" + port; bool first; using (new Mutex(true, "BrycesChessSet" + port, out first)) {
      if (!first) { Open(); return 0; }                                  // already running: just one more window
      var http = new HttpListener(); http.Prefixes.Add(origin + "/");
      try { http.Start(); } catch (HttpListenerException) { MessageBox.Show("Something else on this computer is using the chess set's place (port " + port + "). Close it and try again.", NAME); return 1; }
      new Thread(() => { while (true) { try { var c = http.GetContext(); ThreadPool.QueueUserWorkItem(_ => Answer(c)); } catch { return; } } }) { IsBackground = true }.Start();
      if (serve) Thread.Sleep(Timeout.Infinite); else { var w = Open(); if (w == null) MessageBox.Show("The chess set is open in your browser.\n\nPress OK when you are done playing.", NAME); else w.WaitForExit(); }
      fish.Stop(); return 0;
    }
  }
  // Edge (or Chrome) without tabs or address bar, with its own small profile, so closing the window ends the program
  static Process Open() {
    foreach (var exe in new[] { "msedge.exe", "chrome.exe" }) foreach (var root in new[] { Registry.LocalMachine, Registry.CurrentUser }) using (var k = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exe)) {
      var p = k == null ? null : k.GetValue("") as string; if (p == null || !File.Exists(p = p.Trim('"'))) continue;
      return Process.Start(new ProcessStartInfo(p, "--app=" + origin + "/ --user-data-dir=\"" + Path.Combine(Data, "window") + "\" --no-first-run --no-default-browser-check --disable-background-mode --disable-sync --disable-features=msEdgeStartupBoost --start-maximized") { UseShellExecute = false });
    }
    Process.Start(origin + "/"); return null;
  }
  static void Reply(HttpListenerContext c, int code, byte[] body, string kind) { c.Response.StatusCode = code; c.Response.ContentType = kind; c.Response.Headers["Cache-Control"] = "no-store"; c.Response.ContentLength64 = body.Length; c.Response.OutputStream.Write(body, 0, body.Length); c.Response.Close(); }
  static void Answer(HttpListenerContext c) {
    try {
      var path = c.Request.Url.AbsolutePath; var none = new byte[0];
      if (c.Request.UserHostName != "localhost:" + port) { Reply(c, 404, none, "text/plain"); return; }
      if (c.Request.HttpMethod == "GET") {
        if (path == "/") path = "/index.html"; var f = Path.Combine(Here, "game", path.Substring(1).Replace('/', '\\')); string kind;
        if (!Regex.IsMatch(path, @"^/(textures/)?\w+\.(html|js|css|jpg)$") || !File.Exists(f) || !Kinds.TryGetValue(Path.GetExtension(f), out kind)) Reply(c, 404, none, "text/plain"); else Reply(c, 200, File.ReadAllBytes(f), kind); return;
      }
      if (c.Request.HttpMethod != "POST" || c.Request.Headers["Origin"] != origin || c.Request.ContentLength64 <= 0 || c.Request.ContentLength64 > 20000) { Reply(c, 403, none, "text/plain"); return; }
      string text; using (var r = new StreamReader(c.Request.InputStream, Encoding.UTF8)) text = r.ReadToEnd(); var js = new JavaScriptSerializer(); var d = js.Deserialize<Dictionary<string, object>>(text);
      if (path == "/event") {
        string last = (string)d["last"], fen = (string)d["fen"]; if (!Regex.IsMatch(last, @"^[A-Za-z0-9=+#-]{1,8}\z") || !Regex.IsMatch(fen, @"^[A-Za-z0-9/ -]{10,100}\z")) { Reply(c, 400, none, "text/plain"); return; }
        lock (NAME) File.AppendAllText(Path.Combine(Data, "events.log"), "CLAUDE TO MOVE last=" + last + " ply=" + Convert.ToInt32(d["ply"]) + " fen=" + fen + "\n"); Reply(c, 200, none, "text/plain"); return;
      }
      var moves = (string)d["moves"]; if ((path != "/play" && path != "/judge") || !Regex.IsMatch(moves, "^(" + MOVE + "( " + MOVE + @")*)?\z")) { Reply(c, 400, none, "text/plain"); return; }
      var o = new Dictionary<string, object>(); Dictionary<string, object> score;
      if (path == "/play") { int lv = Convert.ToInt32(d["level"]); if (lv < 1 || lv > 5) { Reply(c, 400, none, "text/plain"); return; } o["move"] = fish.Go(moves, lv, new[] { "", "go depth 1", "go depth 4", "go movetime 300", "go movetime 400", "go movetime 800" }[lv], out score); o["score"] = score; }
      else {
        o["move"] = fish.Go(moves, 5, "go movetime 500", out score); o["score"] = score; object ask; if (d.TryGetValue("ask", out ask) && ask != null) { if (!Regex.IsMatch((string)ask, "^" + MOVE + @"\z")) { Reply(c, 400, none, "text/plain"); return; } fish.Go(moves, 5, "go movetime 500 searchmoves " + ask, out score); o["asked"] = score; }
      }
      Reply(c, 200, Encoding.UTF8.GetBytes(js.Serialize(o)), "application/json");
    } catch (Exception e) { try { Reply(c, 500, Encoding.UTF8.GetBytes(e.GetType().Name), "text/plain"); } catch { } }
  }
  // one quiet Stockfish: a single thread, little memory, low priority
  class Fish {
    Process p; readonly object gate = new object();
    void Send(params string[] lines) { foreach (var l in lines) p.StandardInput.Write(l + "\n"); p.StandardInput.Flush(); }
    List<string> Until(string word) { var o = new List<string>(); string l; while ((l = p.StandardOutput.ReadLine()) != null) { o.Add(l.Trim()); if (l.StartsWith(word)) return o; } throw new IOException("Stockfish stopped"); }
    public string Go(string moves, int level, string go, out Dictionary<string, object> score) {
      lock (gate) {
        if (p == null || p.HasExited) {
          p = Process.Start(new ProcessStartInfo(Path.Combine(Here, "stockfish", "stockfish-windows-x86-64-universal.exe")) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true }); try { p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { }
          Send("uci"); Until("uciok"); Send("setoption name Threads value 1", "setoption name Hash value 32");
        }
        Send("setoption name Skill Level value " + (level == 1 ? 0 : level == 2 ? 3 : 20), "setoption name UCI_LimitStrength value " + (level == 3 || level == 4 ? "true" : "false")); if (level == 3 || level == 4) Send("setoption name UCI_Elo value " + (level == 3 ? 1600 : 2200));
        Send("position startpos" + (moves == "" ? "" : " moves " + moves), go); var o = Until("bestmove"); score = new Dictionary<string, object>();
        foreach (var l in o) { var m = Regex.Match(l, @"\bscore (cp|mate) (-?\d+)"); if (m.Success && !l.Replace("multipv 1 ", "").Contains("multipv")) score = new Dictionary<string, object> { { m.Groups[1].Value, int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture) } }; }
        return o[o.Count - 1].Split(' ')[1];
      }
    }
    public void Stop() { try { if (p != null && !p.HasExited) { p.StandardInput.Close(); if (!p.WaitForExit(1500)) p.Kill(); } } catch { } }
  }
}
static class Uninstall {
  const string NAME = "Bryce's Chess Set", KEY = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\BrycesChessSet";
  public static int Ask(string here, string data) {
    if (MessageBox.Show("Take " + NAME + " off this computer? Your saved games go too.", NAME, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return 0;
    var t = Path.Combine(Path.GetTempPath(), "BrycesChessSet-remove.exe"); File.Copy(Application.ExecutablePath, t, true); Process.Start(new ProcessStartInfo(t, "--remove \"" + here.TrimEnd('\\') + "\"") { UseShellExecute = false }); return 0;      // a copy does it, since a program cannot delete itself
  }
  // removes only what the installer put there: the files named in files.txt, then folders that are empty
  public static int Go(string dir, string data) {
    var list = Path.Combine(dir, "files.txt"); if (!File.Exists(list)) return 1; Thread.Sleep(800); var folders = new SortedSet<string>(StringComparer.OrdinalIgnoreCase); bool left = false; var root = Path.GetFullPath(dir) + "\\";
    foreach (var l in File.ReadAllLines(list)) { var f = Path.GetFullPath(Path.Combine(dir, l)); if (l == "" || !f.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue; try { File.Delete(f); } catch { left = true; } for (var d = Path.GetDirectoryName(f); d.Length >= root.Length; d = Path.GetDirectoryName(d)) folders.Add(d); }
    if (left) { MessageBox.Show("The chess set is still open. Close it and try again.", NAME); return 1; }
    File.Delete(list); var all = new List<string>(folders); all.Reverse(); all.Add(dir); foreach (var d in all) try { Directory.Delete(d); } catch { }
    using (var k = Registry.CurrentUser.OpenSubKey(KEY)) if (k != null && string.Equals(k.GetValue("InstallLocation") as string, dir, StringComparison.OrdinalIgnoreCase)) {
      foreach (var s in new[] { Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.Programs }) try { File.Delete(Path.Combine(Environment.GetFolderPath(s), NAME + ".lnk")); } catch { }
      try { if (Path.GetFileName(data) == "Bryces Chess Set Data" && Directory.Exists(data)) Directory.Delete(data, true); } catch { }
      Registry.CurrentUser.DeleteSubKeyTree(KEY, false); MessageBox.Show(NAME + " is gone from this computer.", NAME);
    }
    return 0;
  }
}
