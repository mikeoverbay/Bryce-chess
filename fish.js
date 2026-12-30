// Stockfish inside the browser, for when the page runs on a plain web site without server.py. It gives the same answers as /play and /judge.
const Fish = (() => {
  const LEVELS = [null, [{ 'Skill Level': 0 }, 'go depth 1'], [{ 'Skill Level': 3 }, 'go depth 4'], [{ UCI_LimitStrength: true, UCI_Elo: 1600 }, 'go movetime 300'], [{ UCI_LimitStrength: true, UCI_Elo: 2200 }, 'go movetime 400'], [{}, 'go movetime 800']];
  let w = null, hear = null, queue = Promise.resolve();
  // sends lines and collects what comes back, up to a line that starts with the word
  const talk = (lines, word) => new Promise((yes, no) => { const out = [], t = setTimeout(() => stop(Error('no answer')), 30000), stop = e => { clearTimeout(t); hear = null; if (e) { w?.terminate(); w = null; no(e); } else yes(out); }; hear = (line, e) => { if (e) return stop(e); out.push(line); if (line.startsWith(word)) stop(); }; for (const l of lines) w.postMessage(l); });
  async function go(moves, options, how) {
    if (!w) { w = new Worker('engine/stockfish-19-lite-single.js'); w.onmessage = e => hear?.(String(e.data)); w.onerror = () => hear?.('', Error('Stockfish stopped')); await talk(['uci'], 'uciok'); }
    const set = Object.entries({ 'Skill Level': 20, UCI_LimitStrength: false, ...options }).map(([k, v]) => `setoption name ${k} value ${v}`), out = await talk([...set, 'position startpos' + (moves ? ' moves ' + moves : ''), how], 'bestmove'); let score = {};
    for (const l of out) { const m = / score (cp|mate) (-?\d+)/.exec(l); if (m && !/multipv ([2-9]|1\d)/.test(l)) score = { [m[1]]: +m[2] }; }
    return { move: out.at(-1).split(' ')[1], score };
  }
  async function answer(path, { moves, level, ask }) {
    if (path === '/play') return go(moves, ...LEVELS[level]);
    const r = await go(moves, {}, 'go movetime 500'); if (ask) r.asked = (await go(moves, {}, 'go movetime 500 searchmoves ' + ask)).score; return r;
  }
  return { ask: (path, body) => { const r = queue.then(() => answer(path, body)); queue = r.catch(() => {}); return r; } };      // one question at a time
})();
