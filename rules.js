// Rules and a small computer player. Squares: 0 = a8 ... 63 = h1.
// Pieces: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king; black adds 8.
const Engine = (() => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const CH = '.PNBRQK..pnbrqk';
  const name = s => 'abcdefgh'[s & 7] + (8 - (s >> 3));
  const sq = n => 'abcdefgh'.indexOf(n[0]) + (8 - n[1]) * 8;
  const D = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];   // 0-3 straight, 4-7 diagonal
  const N = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  const ok = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const RAY = [], KN = [], KG = [], PA = [[], []];   // PA[colour][s]: squares a pawn on s attacks
  for (let s = 0; s < 64; s++) {
    const r = s >> 3, c = s & 7, step = L => L.filter(([a, b]) => ok(r + a, c + b)).map(([a, b]) => (r + a) * 8 + c + b);
    KN.push(step(N)); KG.push(step(D));
    PA[0].push(step([[-1,-1],[-1,1]])); PA[1].push(step([[1,-1],[1,1]]));
    RAY.push(D.map(([a, b]) => { const o = []; for (let y = r + a, x = c + b; ok(y, x); y += a, x += b) o.push(y * 8 + x); return o; }));
  }
  const MASK = new Array(64).fill(15);
  MASK[60] = 12; MASK[63] = 14; MASK[56] = 13; MASK[4] = 3; MASK[7] = 11; MASK[0] = 7;

  function load(fen) {
    const [p, t, c, e, h, f] = fen.split(' '), st = { b: new Int8Array(64), turn: t === 'b' ? 1 : 0, castle: 0, ep: -1, half: +h || 0, full: +f || 1, k: [-1, -1], u: [] };
    let i = 0;
    for (const x of p.replace(/\//g, '')) if (x > '0' && x < '9') i += +x; else { const v = CH.indexOf(x); st.b[i] = v; if ((v & 7) === 6) st.k[v >> 3] = i; i++; }
    [...'KQkq'].forEach((x, n) => { if (c.includes(x)) st.castle |= 1 << n; });
    if (e !== '-') st.ep = sq(e);
    return st;
  }
  function fen(st) {
    let o = '';
    for (let r = 0; r < 8; r++) { let e = 0; for (let c = 0; c < 8; c++) { const v = st.b[r * 8 + c]; if (!v) e++; else { if (e) o += e; e = 0; o += CH[v]; } } if (e) o += e; if (r < 7) o += '/'; }
    return `${o} ${st.turn ? 'b' : 'w'} ${[...'KQkq'].filter((_, n) => st.castle >> n & 1).join('') || '-'} ${st.ep < 0 ? '-' : name(st.ep)} ${st.half} ${st.full}`;
  }
  function attacked(st, s, by) {
    const b = st.b, o = by << 3;
    for (const t of PA[by ^ 1][s]) if (b[t] === o + 1) return true;
    for (const t of KN[s]) if (b[t] === o + 2) return true;
    for (const t of KG[s]) if (b[t] === o + 6) return true;
    for (let d = 0; d < 8; d++) for (const t of RAY[s][d]) { const v = b[t]; if (v) { if (v === o + 5 || v === o + (d < 4 ? 4 : 3)) return true; break; } }
    return false;
  }
  const inCheck = (st, side = st.turn) => attacked(st, st.k[side], side ^ 1);

  function pseudo(st, capsOnly) {
    const b = st.b, me = st.turn, L = [];
    const add = (from, to, cap, flag = 0, promo = 0) => L.push({ from, to, piece: b[from], cap, flag, promo });
    const pawn = (f, t, cap, flag) => { if (t < 8 || t > 55) for (const p of [5, 4, 3, 2]) add(f, t, cap, 0, p); else add(f, t, cap, flag); };
    for (let s = 0; s < 64; s++) {
      const v = b[s]; if (!v || v >> 3 !== me) continue;
      const k = v & 7;
      if (k === 1) {
        for (const t of PA[me][s]) if (b[t] && b[t] >> 3 !== me) pawn(s, t, b[t]); else if (t === st.ep) add(s, t, (me ^ 1) * 8 + 1, 1);
        const f = me ? 8 : -8, t = s + f;
        if (!b[t] && (!capsOnly || t < 8 || t > 55)) { pawn(s, t, 0); if (!capsOnly && s >> 3 === (me ? 1 : 6) && !b[t + f]) add(s, t + f, 0, 3); }
      } else if (k === 2 || k === 6) {
        for (const t of k === 2 ? KN[s] : KG[s]) if (b[t] ? b[t] >> 3 !== me : !capsOnly) add(s, t, b[t]);
        if (k === 6 && !capsOnly) {
          const r = st.castle >> me * 2;
          if (r & 3 && !attacked(st, s, me ^ 1)) {
            if (r & 1 && !b[s + 1] && !b[s + 2] && !attacked(st, s + 1, me ^ 1)) add(s, s + 2, 0, 2);
            if (r & 2 && !b[s - 1] && !b[s - 2] && !b[s - 3] && !attacked(st, s - 1, me ^ 1)) add(s, s - 2, 0, 2);
          }
        }
      } else for (let d = k === 3 ? 4 : 0; d < (k === 4 ? 4 : 8); d++) for (const t of RAY[s][d]) {
        if (b[t]) { if (b[t] >> 3 !== me) add(s, t, b[t]); break; }
        if (!capsOnly) add(s, t, 0);
      }
    }
    return L;
  }
  function make(st, m) {
    const b = st.b, me = st.turn;
    st.u.push([st.castle, st.ep, st.half]);
    b[m.to] = m.promo ? me * 8 + m.promo : m.piece; b[m.from] = 0;
    if (m.flag === 1) b[m.to + (me ? -8 : 8)] = 0;
    if (m.flag === 2) { const right = m.to > m.from; b[right ? m.to - 1 : m.to + 1] = me * 8 + 4; b[right ? m.to + 1 : m.to - 2] = 0; }
    if ((m.piece & 7) === 6) st.k[me] = m.to;
    st.castle &= MASK[m.from] & MASK[m.to];
    st.ep = -1;
    if (m.flag === 3) { const e = (m.from + m.to) / 2; if (PA[me][e].some(t => b[t] === (me ^ 1) * 8 + 1)) st.ep = e; }
    st.half = m.cap || (m.piece & 7) === 1 ? 0 : st.half + 1;
    st.full += me; st.turn ^= 1;
  }
  function undo(st, m) {
    const b = st.b; st.turn ^= 1; const me = st.turn; st.full -= me;
    [st.castle, st.ep, st.half] = st.u.pop();
    b[m.from] = m.piece; b[m.to] = m.flag === 1 ? 0 : m.cap;
    if (m.flag === 1) b[m.to + (me ? -8 : 8)] = m.cap;
    if (m.flag === 2) { const right = m.to > m.from; b[right ? m.to - 1 : m.to + 1] = 0; b[right ? m.to + 1 : m.to - 2] = me * 8 + 4; }
    if ((m.piece & 7) === 6) st.k[me] = m.from;
  }
  const legal = st => pseudo(st).filter(m => { make(st, m); const good = !inCheck(st, st.turn ^ 1); undo(st, m); return good; });
  const uci = m => name(m.from) + name(m.to) + (m.promo ? '.pnbrqk'[m.promo] : '');
  function san(st, m) {
    const k = m.piece & 7; let o;
    if (m.flag === 2) o = m.to > m.from ? 'O-O' : 'O-O-O';
    else if (k === 1) o = (m.cap ? name(m.from)[0] + 'x' : '') + name(m.to) + (m.promo ? '=' + CH[m.promo] : '');
    else {
      const twins = legal(st).filter(x => x.piece === m.piece && x.to === m.to && x.from !== m.from); let d = '';
      if (twins.length) d = twins.every(x => (x.from & 7) !== (m.from & 7)) ? name(m.from)[0] : twins.every(x => x.from >> 3 !== m.from >> 3) ? name(m.from)[1] : name(m.from);
      o = CH[k] + d + (m.cap ? 'x' : '') + name(m.to);
    }
    make(st, m); if (inCheck(st)) o += legal(st).length ? '+' : '#'; undo(st, m);
    return o;
  }
  const key = st => fen(st).split(' ').slice(0, 4).join(' ');
  // keys: position keys of the whole game, the present one included
  function result(st, keys = []) {
    if (!legal(st).length) return inCheck(st) ? 'checkmate' : 'stalemate';
    const rest = []; st.b.forEach((v, s) => { if (v && (v & 7) !== 6) rest.push([v & 7, (s >> 3) + s & 1]); });
    if (!rest.length || (rest.length === 1 && (rest[0][0] === 2 || rest[0][0] === 3)) || rest.every(x => x[0] === 3 && x[1] === rest[0][1])) return 'not enough pieces to win';
    if (st.half >= 100) return 'fifty moves without progress';
    const k = key(st); if (keys.filter(x => x === k).length >= 3) return 'same position three times';
    return '';
  }
  function perft(st, d) { if (!d) return 1; let n = 0; for (const m of legal(st)) { make(st, m); n += perft(st, d - 1); undo(st, m); } return n; }

  // ---- computer player ----
  const VAL = [0, 100, 320, 330, 500, 900, 0];
  function place(k, s, end) {          // s seen from white's side
    const r = 7 - (s >> 3), c = s & 7, mid = 3.5 - Math.max(Math.abs(3.5 - c), Math.abs(3.5 - r));
    if (k === 1) return r * (end ? 9 : 3) + (c > 1 && c < 6 ? r * 4 : 0) + (!end && r === 1 && (c === 3 || c === 4) ? -12 : 0);
    if (k === 2) return mid * 14 - 25;
    if (k === 3) return mid * 8 - (r ? 0 : 12);
    if (k === 4) return r === 6 ? 18 : c === 3 || c === 4 ? 6 : 0;
    if (k === 5) return mid * 3;
    return end ? mid * 12 : (r ? -r * 18 : 0) + (c === 6 || c === 2 ? 28 : c > 2 && c < 6 ? -8 : 8);
  }
  const PST = [0, 1].map(e => [0, 1, 2, 3, 4, 5, 6].map(k => Array.from({ length: 64 }, (_, s) => VAL[k] + Math.round(k ? place(k, s, e) : 0))));
  function score(st) {
    let a = 0, big = 0; const b = st.b;
    for (let s = 0; s < 64; s++) { const k = b[s] & 7; if (k > 1 && k < 6) big += VAL[k]; }
    const T = PST[big < 2700 ? 1 : 0];
    for (let s = 0; s < 64; s++) { const v = b[s]; if (v) a += v > 8 ? -T[v & 7][s ^ 56] : T[v][s]; }
    return st.turn ? -a : a;
  }
  const order = L => L.sort((x, y) => (y.cap ? VAL[y.cap & 7] * 10 - (y.piece & 7) + 9999 : y.promo) - (x.cap ? VAL[x.cap & 7] * 10 - (x.piece & 7) + 9999 : x.promo));
  function think(st0, ms = 500) {
    const st = load(fen(st0)), stop = performance.now() + ms; let n = 0;
    const tick = () => { if (!(++n & 511) && performance.now() > stop) throw tick; };
    const quiet = (a, b) => {
      tick(); const s = score(st); if (s >= b) return b; if (s > a) a = s;
      for (const m of order(pseudo(st, true))) { make(st, m); if (inCheck(st, st.turn ^ 1)) { undo(st, m); continue; } const v = -quiet(-b, -a); undo(st, m); if (v >= b) return b; if (v > a) a = v; }
      return a;
    };
    const search = (d, a, b, ply) => {
      if (d <= 0) return quiet(a, b);
      tick(); let any = false;
      for (const m of order(pseudo(st))) {
        make(st, m); if (inCheck(st, st.turn ^ 1)) { undo(st, m); continue; }
        any = true; const v = -search(d - 1, -b, -a, ply + 1); undo(st, m);
        if (v >= b) return b; if (v > a) a = v;
      }
      return any ? (st.half >= 100 ? 0 : a) : inCheck(st) ? ply - 99999 : 0;
    };
    let L = legal(st).map(m => [Math.random(), m]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
    let best = L[0];
    try {
      for (let d = 1; d < 20; d++) {
        let a = -1e6, top = null;
        for (const m of L) { make(st, m); const v = -search(d - 1, -1e6, -a, 1); undo(st, m); if (v > a) { a = v; top = m; } }
        best = top; L = [top, ...L.filter(m => m !== top)];
        if (Math.abs(a) > 90000) break;
      }
    } catch (e) { if (e !== tick) throw e; }
    return best;
  }
  // ---- names of openings: name | moves | a few words. Found by position, so another move order works too. ----
  const BOOK = `King's Pawn Opening|e4|Takes the middle and frees the queen and bishop
Queen's Pawn Opening|d4|Takes the middle with a guarded pawn
English Opening|c4|Presses the middle from the side
Reti Opening|Nf3|A flexible knight move first
Bird's Opening|f4|A bold side pawn
Larsen's Opening|b3|The bishop will aim from B2
Van 't Kruijs Opening|e3|A quiet start
King's Pawn Game|e4 e5|Both sides claim the middle
King's Knight Opening|e4 e5 Nf3|The knight attacks E5
King's Gambit|e4 e5 f4|White offers a pawn for a fast attack
King's Gambit Accepted|e4 e5 f4 exf4|Black takes the pawn
Vienna Game|e4 e5 Nc3|A calm knight move with a sting
Bishop's Opening|e4 e5 Bc4|The bishop aims at F7
Center Game|e4 e5 d4|Opens the middle at once
Scholar's Mate try|e4 e5 Qh5|The queen comes out early: guard F7 and E5
Petrov Defense|e4 e5 Nf3 Nf6|Black attacks right back
Philidor Defense|e4 e5 Nf3 d6|Solid but a little cramped
Italian Game|e4 e5 Nf3 Nc6 Bc4|The bishop aims at F7
Giuoco Piano|e4 e5 Nf3 Nc6 Bc4 Bc5|The quiet game
Evans Gambit|e4 e5 Nf3 Nc6 Bc4 Bc5 b4|A pawn for speed
Two Knights Defense|e4 e5 Nf3 Nc6 Bc4 Nf6|Black strikes back quickly
Ruy Lopez|e4 e5 Nf3 Nc6 Bb5|Pressure on the knight that guards E5
Ruy Lopez, Morphy Defense|e4 e5 Nf3 Nc6 Bb5 a6|Black asks the bishop to decide
Ruy Lopez, Berlin Defense|e4 e5 Nf3 Nc6 Bb5 Nf6|Very solid, the Berlin Wall
Scotch Game|e4 e5 Nf3 Nc6 d4|Opens the middle early
Four Knights Game|e4 e5 Nf3 Nc6 Nc3 Nf6|All the knights come out
Ponziani Opening|e4 e5 Nf3 Nc6 c3|Prepares a big middle
Sicilian Defense|e4 c5|Black fights from the side
Sicilian, Alapin|e4 c5 c3|White prepares D4
Closed Sicilian|e4 c5 Nc3|White keeps the middle shut
Open Sicilian|e4 c5 Nf3 d6 d4|Sharp play for both sides
Sicilian, Najdorf|e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6|A champion's favorite
Sicilian, Dragon|e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6|The bishop breathes fire from G7
French Defense|e4 e6|Solid, then Black hits with D5
French, Advance|e4 e6 d4 d5 e5|White grabs space
French, Exchange|e4 e6 d4 d5 exd5 exd5|Even and open
Caro-Kann Defense|e4 c6|Very solid support for D5
Caro-Kann, Advance|e4 c6 d4 d5 e5|White grabs space
Scandinavian Defense|e4 d5|Black hits the middle at once
Pirc Defense|e4 d6|Lets White have the middle, then attacks it
Modern Defense|e4 g6|The bishop will aim from G7
Alekhine's Defense|e4 Nf6|Dares the pawn to chase the knight
Closed Game|d4 d5|Both queen pawns meet
Queen's Gambit|d4 d5 c4|White offers the C pawn for the middle
Queen's Gambit Accepted|d4 d5 c4 dxc4|Black takes the pawn
Queen's Gambit Declined|d4 d5 c4 e6|Black holds the middle
Queen's Gambit Declined, Exchange|d4 d5 c4 e6 cxd5 exd5|The middle opens a little
Slav Defense|d4 d5 c4 c6|Holds D5 and keeps the bishop free
Queen's Pawn, Knight Variation|d4 d5 Nf3|Develops first, decides later
London System|d4 d5 Bf4|A solid setup that is easy to remember
London System|d4 d5 Nf3 Nf6 Bf4|A solid setup that is easy to remember
London System|d4 Nf6 Bf4|A solid setup that is easy to remember
London System|d4 Nf6 Nf3 e6 Bf4|A solid setup that is easy to remember
London System|d4 Nf6 Nf3 g6 Bf4|A solid setup that is easy to remember
Colle System|d4 d5 Nf3 Nf6 e3|A solid setup that prepares E4
Torre Attack|d4 Nf6 Nf3 e6 Bg5|The bishop pesters the knight
Trompowsky Attack|d4 Nf6 Bg5|The bishop pesters the knight at once
Veresov Opening|d4 d5 Nc3 Nf6 Bg5|Knight and bishop out early
Blackmar-Diemer Gambit|d4 d5 e4|A pawn for a fast attack
Indian Defense|d4 Nf6|Black guards E4 with a knight
Indian Game|d4 Nf6 c4|White takes more of the middle
King's Indian Defense|d4 Nf6 c4 g6 Nc3 Bg7|Black attacks the middle later
Gruenfeld Defense|d4 Nf6 c4 g6 Nc3 d5|Black hits the big middle
Nimzo-Indian Defense|d4 Nf6 c4 e6 Nc3 Bb4|The bishop pins the knight
Queen's Indian Defense|d4 Nf6 c4 e6 Nf3 b6|Control from the long diagonal
Catalan Opening|d4 Nf6 c4 e6 g3|The bishop will shine from G2
Benoni Defense|d4 Nf6 c4 c5|Black fights from the side
Benko Gambit|d4 Nf6 c4 c5 d5 b5|A pawn for open lines
Budapest Gambit|d4 Nf6 c4 e5|A pawn for quick play
Dutch Defense|d4 f5|Black goes for the kingside
Englund Gambit|d4 e5|A tricky pawn offer
Reti Opening|Nf3 d5 c4|Presses D5 from the side
King's Indian Attack|Nf3 d5 g3|A solid setup with the bishop on G2
English, Reversed Sicilian|c4 e5|A Sicilian with an extra move
English, Symmetrical|c4 c5|Both sides mirror each other`.split('\n').map(x => x.split('|'));
  let named = null;
  function opening(keys) {               // keys: position keys of the game; the latest one with a name counts
    if (!named) {
      named = new Map();
      for (const [n, line, note] of BOOK) { const st = load(START); for (const w of line.split(' ')) { const m = legal(st).find(x => san(st, x).replace(/[+#]/g, '') === w); if (!m) throw Error('opening ' + n + ': ' + w); make(st, m); } named.set(key(st), { name: n, note }); }
    }
    for (let i = keys.length - 1; i >= 0; i--) if (named.has(keys[i])) return named.get(keys[i]);
    return null;
  }
  return { opening, BOOK, START, load, fen, legal, make, undo, san, uci, inCheck, result, key, perft, think, name, sq, CH };
})();
