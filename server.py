"""Bryce's Chess Set: shows the 3D board at http://localhost:8792 (this computer only) and lets Stockfish answer.
Start it with:  python server.py --open"""
import json, os, re, subprocess, sys, threading, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("CHESS_PORT", 8792))
URL = f"http://localhost:{PORT}/"
HOSTS = (f"localhost:{PORT}", f"127.0.0.1:{PORT}")
FILES = {"/": ("index.html", "text/html"), "/index.html": ("index.html", "text/html"), "/rules.js": ("rules.js", "text/javascript"),
         "/four.html": ("four.html", "text/html"), "/style.css": ("style.css", "text/css"),
         **{f"/{n}.js": (n + ".js", "text/javascript") for n in ("scene", "figures", "wooden", "fights", "four", "fish")},
         **{f"/engine/stockfish-19-lite-single.{x}": (f"engine/stockfish-19-lite-single.{x}", k) for x, k in (("js", "text/javascript"), ("wasm", "application/wasm"))}}
MOVE = r"[a-h][1-8][a-h][1-8][qrbn]?"
# level: Stockfish options and how long it may look
LEVELS = {
    1: ({"Skill Level": 0}, "go depth 1"),
    2: ({"Skill Level": 3}, "go depth 4"),
    3: ({"UCI_LimitStrength": "true", "UCI_Elo": 1600}, "go movetime 300"),
    4: ({"UCI_LimitStrength": "true", "UCI_Elo": 2200}, "go movetime 400"),
    5: ({}, "go movetime 800"),
}

class Stockfish:
    """One quiet engine: a single thread, little memory, low priority."""
    def __init__(self):
        self.lock, self.p = threading.Lock(), None
    def send(self, *lines):
        self.p.stdin.write("".join(x + "\n" for x in lines)); self.p.stdin.flush()
    def until(self, word):
        out = []
        for line in self.p.stdout:
            out.append(line.strip())
            if line.startswith(word):
                return out
        raise OSError("Stockfish stopped")
    def go(self, moves, options, go):
        """Returns (best move, score for the side to move as {cp} or {mate})."""
        with self.lock:
            if self.p is None or self.p.poll() is not None:
                exe = os.path.join(HERE, "stockfish", "stockfish-windows-x86-64-universal.exe")
                self.p = subprocess.Popen([exe], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1,
                                          creationflags=subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS)
                self.send("uci"); self.until("uciok")
                self.send("setoption name Threads value 1", "setoption name Hash value 32")
            opts = {"Skill Level": 20, "UCI_LimitStrength": "false", **options}
            self.send(*[f"setoption name {k} value {v}" for k, v in opts.items()])
            self.send("position startpos" + (" moves " + moves if moves else ""), go)
            out = self.until("bestmove")
        score = {}
        for line in out:
            m = re.search(r"\bscore (cp|mate) (-?\d+)", line)
            if m and "multipv" not in line.replace("multipv 1 ", ""):
                score = {m[1]: int(m[2])}
        return out[-1].split()[1], score
SF = Stockfish()

class H(BaseHTTPRequestHandler):
    def reply(self, code, body=b"", kind="text/plain"):
        self.send_response(code)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        path = self.path.split("?")[0]
        f = FILES.get(path) or (re.fullmatch(r"/textures/\w+\.jpg", path) and os.path.isfile(HERE + path) and (path[1:], "image/jpeg"))
        if self.headers.get("Host") not in HOSTS or not f:
            return self.reply(404)
        with open(os.path.join(HERE, f[0]), "rb") as h:
            self.reply(200, h.read(), f[1])
    def do_POST(self):
        size = int(self.headers.get("Content-Length") or 0)
        if self.path not in ("/play", "/judge", "/event") or self.headers.get("Origin") not in ["http://" + h for h in HOSTS] or not 0 < size < 20000:
            return self.reply(403)
        try:
            d = json.loads(self.rfile.read(size))
            if self.path == "/event":                 # Claude's turn: Claude waits for a line in events.log
                if not (re.fullmatch(r"[A-Za-z0-9=+#-]{1,8}", d["last"]) and re.fullmatch(r"[A-Za-z0-9/ -]{10,100}", d["fen"])):
                    raise ValueError
                with open(os.path.join(HERE, "events.log"), "a", encoding="utf-8") as f:
                    f.write(f"CLAUDE TO MOVE last={d['last']} ply={int(d['ply'])} fen={d['fen']}\n")
                return self.reply(200)
            moves = d["moves"]
            if not re.fullmatch(rf"({MOVE}( {MOVE})*)?", moves):
                raise ValueError
            if self.path == "/play":
                best, score = SF.go(moves, *LEVELS[d["level"]])
                out = {"move": best, "score": score}
            else:                                     # the best move, and what one asked-about move is worth beside it
                best, score = SF.go(moves, {}, "go movetime 500")
                out = {"move": best, "score": score}
                if d.get("ask"):
                    if not re.fullmatch(MOVE, d["ask"]):
                        raise ValueError
                    out["asked"] = SF.go(moves, {}, "go movetime 500 searchmoves " + d["ask"])[1]
        except (ValueError, KeyError, TypeError):
            return self.reply(400)
        except OSError as e:
            return self.reply(500, str(e).encode())
        self.reply(200, json.dumps(out).encode(), "application/json")
    def log_message(self, *a):
        pass

class Server(ThreadingHTTPServer):
    allow_reuse_address = False      # a second start must not share the port
    daemon_threads = True

if __name__ == "__main__":
    try:
        s = Server(("127.0.0.1", PORT), H)
    except OSError:
        s = None                     # already running: just show the board
    if "--open" in sys.argv:
        webbrowser.open(URL)
    if s:
        print("Bryce's Chess Set is running at " + URL + "\nClose this window when you are done playing.")
        s.serve_forever()
