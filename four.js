// Four-player chess: the rules and the robot players. The page uses it for the rules; started as a worker it answers with a robot's move.
// The board is 8 x 8 with two more rows on every side, 12 x 12 without the corners. Teams 0 to 3 sit south, west, north and east and move in that order.
const Four = (() => {
  // squares inside: 16 to a row, with walls around. Outside they are numbered 0 to 143, row by row from the north.
  const at = (c, r) => (r + 2) * 16 + c + 2, id = s => ((s >> 4) - 2) * 12 + (s & 15) - 2, sq = i => at(i % 12, i / 12 | 0);
  const FWD = [-16, 1, 16, -1], RIGHT = [1, 16, -1, -16], HOME = [at(2, 11), at(0, 2), at(9, 0), at(11, 9)], BACK = [4, 2, 3, 5, 6, 3, 2, 4];
  const HOP = [-33, -31, -18, -14, 14, 18, 31, 33], DIAG = [-17, -15, 15, 17], LINE = [-16, -1, 1, 16], ALL = [...DIAG, ...LINE], ROWS = { 3: DIAG, 4: LINE, 5: ALL };
  const SQ = []; for (let r = 0; r < 12; r++) for (let c = 0; c < 12; c++) if (c > 1 && c < 10 || r > 1 && r < 10) SQ.push(at(c, r));
  const VALUE = [0, 100, 320, 340, 500, 950, 0];
  // the worth of each piece on each square, by piece code (kind + 8 x team)
  const PST = [], KEEP = new Uint8Array(256).fill(255), FIRST = new Uint8Array(256);
  for (let t = 0; t < 4; t++) {
    for (let k = 1; k < 7; k++) {
      const T = PST[k + 8 * t] = new Int16Array(256);
      for (const s of SQ) {
        const c = (s & 15) - 2, r = (s >> 4) - 2, up = [11 - r, c, r, 11 - c][t], mid = Math.max(Math.abs(c - 5.5), Math.abs(r - 5.5));
        T[s] = VALUE[k] + (k === 1 ? (up - 1) * 5 + (up > 7 ? (up - 7) ** 2 * 14 : 0) + (mid < 2 ? 14 : 0) : k === 2 ? 26 - mid * 9 : k === 3 ? 18 - mid * 5 : k === 4 ? (up > 1 ? 6 : 0) : k === 5 ? (up > 1 ? -4 : 0) + 6 - mid : up ? -14 - up * 7 : 0);
      }
    }
    for (let i = 0; i < 8; i++) FIRST[HOME[t] + FWD[t] + RIGHT[t] * i] |= 1 << t;
    KEEP[HOME[t]] &= ~(1 << 2 * t); KEEP[HOME[t] + 7 * RIGHT[t]] &= ~(2 << 2 * t); KEEP[HOME[t] + 4 * RIGHT[t]] &= ~(3 << 2 * t);
  }

  function start() {
    const S = { b: new Int8Array(256).fill(-1), turn: 0, alive: [1, 1, 1, 1], left: 4, king: [], rights: 255, quiet: 0, score: [0, 0, 0, 0], winner: -1, draw: false };
    for (const s of SQ) S.b[s] = 0;
    for (let t = 0; t < 4; t++) for (let i = 0; i < 8; i++) for (const [s, k] of [[HOME[t] + RIGHT[t] * i, BACK[i]], [HOME[t] + FWD[t] + RIGHT[t] * i, 1]]) { S.b[s] = k + 8 * t; S.score[t] += PST[k + 8 * t][s]; if (k === 6) S.king[t] = s; }
    return S;
  }
  // can any living enemy of team t strike square s?
  function attacked(S, s, t) {
    const b = S.b, foe = v => v > 0 && v >> 3 !== t && S.alive[v >> 3];
    for (const d of HOP) { const v = b[s + d]; if ((v & 7) === 2 && foe(v)) return true; }
    for (let i = 0; i < 8; i++) { const d = ALL[i]; let q = s + d, v = b[q]; if ((v & 7) === 6 && foe(v)) return true; while (v === 0) v = b[q += d]; if (v > 0) { const k = v & 7; if ((k === 5 || k === (i < 4 ? 3 : 4)) && foe(v)) return true; } }
    for (let u = 0; u < 4; u++) if (u !== t && S.alive[u]) { const p = s - FWD[u], w = 1 + 8 * u; if (b[p + RIGHT[u]] === w || b[p - RIGHT[u]] === w) return true; }
    return false;
  }
  // A move is one number: from, to (8 bits each), the piece a pawn becomes, and 1 for castling.
  const from = m => m & 255, to = m => m >> 8 & 255, promo = m => m >> 16 & 7, castles = m => m >> 19 & 1;
  function gen(S, mask, hits, out) {                          // hits: only moves that take a living enemy or make a queen
    const b = S.b;
    for (let j = 0; j < SQ.length; j++) {
      const s = SQ[j], v = b[s]; if (v <= 0) continue; const t = v >> 3; if (!(mask >> t & 1)) continue; const k = v & 7;
      if (k === 1) {
        const f = FWD[t], a = s + f, add = q => { if (b[q + f] === -1) { out.push(s | q << 8 | 5 << 16); if (!hits) out.push(s | q << 8 | 2 << 16, s | q << 8 | 4 << 16, s | q << 8 | 3 << 16); } else out.push(s | q << 8); };
        if (b[a] === 0) { if (!hits || b[a + f] === -1) add(a); if (!hits && FIRST[s] >> t & 1 && b[a + f] === 0) out.push(s | a + f << 8); }
        for (const q of [a + RIGHT[t], a - RIGHT[t]]) { const w = b[q]; if (w > 0 && w >> 3 !== t && (!hits || S.alive[w >> 3])) add(q); }
      } else if (k === 2 || k === 6) {
        for (const d of k === 2 ? HOP : ALL) { const w = b[s + d]; if (w === 0 ? !hits : w > 0 && w >> 3 !== t && (!hits || S.alive[w >> 3])) out.push(s | s + d << 8); }
        if (k === 6 && !hits && S.rights >> 2 * t & 3) {
          const R = RIGHT[t], free = (...n) => n.every(i => b[s + R * i] === 0), safe = (...n) => n.every(i => !attacked(S, s + R * i, t));
          if (S.rights >> 2 * t & 2 && free(1, 2) && safe(0, 1, 2)) out.push(s | s + 2 * R << 8 | 1 << 19);
          if (S.rights >> 2 * t & 1 && free(-1, -2, -3) && safe(0, -1, -2)) out.push(s | s - 2 * R << 8 | 1 << 19);
        }
      } else for (const d of ROWS[k]) { let q = s + d, w = b[q]; while (w === 0) { if (!hits) out.push(s | q << 8); w = b[q += d]; } if (w > 0 && w >> 3 !== t && (!hits || S.alive[w >> 3])) out.push(s | q << 8); }
    }
    return out;
  }
  function make(S, m) {
    const b = S.b, f = m & 255, q = m >> 8 & 255, v = b[f], t = v >> 3, cap = b[q], p = m >> 16 & 7, n = p ? p + 8 * t : v, u = { cap, rights: S.rights, quiet: S.quiet };
    b[f] = 0; b[q] = n; S.score[t] += PST[n][q] - PST[v][f]; S.rights &= KEEP[f] & KEEP[q]; S.quiet = cap || (v & 7) === 1 ? 0 : S.quiet + 1; if ((v & 7) === 6) S.king[t] = q;
    if (cap) { const c = cap >> 3; S.score[c] -= PST[cap][q]; if ((cap & 7) === 6 && S.alive[c]) { S.alive[c] = 0; S.left--; u.king = true; } }
    if (m >> 19 & 1) { const R = RIGHT[t], right = q - f === 2 * R, a = right ? f + 3 * R : f - 4 * R, c = right ? f + R : f - R; b[c] = b[a]; b[a] = 0; }
    return u;
  }
  function undo(S, m, u) {
    const b = S.b, f = m & 255, q = m >> 8 & 255, n = b[q], t = n >> 3, v = m >> 16 & 7 ? 1 + 8 * t : n;
    if (m >> 19 & 1) { const R = RIGHT[t], right = q - f === 2 * R, a = right ? f + 3 * R : f - 4 * R, c = right ? f + R : f - R; b[a] = b[c]; b[c] = 0; }
    b[f] = v; b[q] = u.cap; S.score[t] += PST[v][f] - PST[n][q]; S.rights = u.rights; S.quiet = u.quiet; if ((v & 7) === 6) S.king[t] = f;
    if (u.cap) { const c = u.cap >> 3; S.score[c] += PST[u.cap][q]; if (u.king) { S.alive[c] = 1; S.left++; } }
  }
  const legal = S => S.winner >= 0 || S.draw ? [] : gen(S, 1 << S.turn, false, []).filter(m => { const t = S.turn, u = make(S, m), ok = !attacked(S, S.king[t], t); undo(S, m, u); return ok; });
  const inCheck = (S, t = S.turn) => !!S.alive[t] && attacked(S, S.king[t], t);
  // Plays a move for good and passes the turn. Returns who dropped out: a taken king, checkmate, or no move left.
  function play(S, m) {
    const by = S.turn, cap = S.b[to(m)], out = [], u = make(S, m); if (u.king) out.push({ team: cap >> 3, how: 'king', by });
    for (;;) {
      if (S.left < 2) { S.winner = S.alive.indexOf(1); S.turn = S.winner; break; }
      do S.turn = S.turn + 1 & 3; while (!S.alive[S.turn]);
      if (legal(S).length) break;
      out.push({ team: S.turn, how: inCheck(S) ? 'mate' : 'stuck', by }); S.alive[S.turn] = 0; S.left--;
    }
    if (S.winner < 0 && S.quiet >= 50 * S.left) S.draw = true;
    return out;
  }
  const key = S => S.turn + ':' + S.b.join('');

  // ---- the robots ----
  // Best-reply search: after each move of its own a robot looks at the most painful answer any of the others could give, then at its own next move.
  const MATE = 30000, LEVELS = [null, { deep: 1, ms: 200, luck: 140, plain: 1 }, { deep: 2, ms: 300, luck: 45 }, { deep: 3, ms: 600, luck: 12 }, { deep: 5, ms: 1300, luck: 6 }, { deep: 9, ms: 3200, luck: 3 }];
  let S, me, foes, nodes, stop, plain, best_, past = new Int32Array(40 * 256);
  const apart = (a, b) => Math.max(Math.abs((a & 15) - (b & 15)), Math.abs((a >> 4) - (b >> 4)));
  function worth() {
    let sum = 0, foe = 0; for (let t = 0; t < 4; t++) if (t !== me && S.alive[t]) { sum += S.score[t]; foe = t; }
    let v = S.score[me] - sum * (S.left > 3 ? .58 : S.left > 2 ? .71 : 1);
    if (S.left === 2 && v > 300 && S.score[foe] < 1300) { const k = S.king[foe], c = (k & 15) - 7.5, r = (k >> 4) - 7.5; v += (Math.abs(c) + Math.abs(r)) * 9 - apart(k, S.king[me]) * 7; }      // drive the last king into a corner
    return v;
  }
  function search(d, a, b, mine, ply) {
    if (!(++nodes & 1023) && performance.now() > stop) throw stop; const calm = d <= 0;
    if (calm) { const v = worth(); if (plain || ply > 24) return v; if (mine) { if (v >= b) return v; if (v > a) a = v; } else { if (v <= a) return v; if (v < b) b = v; } }
    let mask = 0; if (mine) mask = 1 << me; else for (let t = 0; t < 4; t++) if (t !== me && S.alive[t]) mask |= 1 << t;
    const L = gen(S, mask, calm, []), n = L.length, O = new Int32Array(n); let best = calm ? (mine ? a : b) : mine ? -MATE + ply : S.left === 2 ? MATE - ply : worth();
    for (let i = 0; i < n; i++) {
      const m = L[i], c = S.b[m >> 8 & 255], v = S.b[m & 255];
      if (c && (c & 7) === 6 && S.alive[c >> 3]) { if (!mine && c >> 3 === me) return -MATE + ply; if (mine) { const w = S.left === 2 ? MATE - ply : worth() + 500; if (w >= b) return w; if (w > best) best = w; if (w > a) a = w; O[i] = -1; continue; } }
      O[i] = c && S.alive[c >> 3] ? 1e8 + VALUE[c & 7] * 64 - VALUE[v & 7] : m >> 16 & 7 ? 1e8 : past[v * 256 + (m >> 8 & 255)];
    }
    for (let i = 0; i < n; i++) {
      let j = i; for (let x = i + 1; x < n; x++) if (O[x] > O[j]) j = x; const m = L[j]; if (O[j] < 0) break; L[j] = L[i]; O[j] = O[i];
      const v = S.b[m & 255], u = make(S, m); let w; try { w = search(d - 1, a, b, !mine, ply + 1); } finally { undo(S, m, u); }
      if (mine) { if (w > best) best = w; if (w > a) a = w; } else { if (w < best) best = w; if (w < b) b = w; }
      if (a >= b) { if (!u.cap && past[v * 256 + (m >> 8 & 255)] < 1e7) past[v * 256 + (m >> 8 & 255)] += d * d; break; }
    }
    return best;
  }
  function think(moves, level) {
    S = start(); const been = new Set(); for (const m of moves) { play(S, m); been.add(key(S)); } me = S.turn; nodes = 0; past.fill(0);
    const { deep, ms, luck, plain: p } = LEVELS[level]; plain = p; stop = performance.now() + ms; let L = legal(S).map(m => ({ m, v: 0, r: Math.random() * luck })), pick = L[0]?.m, depth = 0;
    for (const q of L) { const u = make(S, q.m); S.turn = me + 1 & 3; while (!S.alive[S.turn]) S.turn = S.turn + 1 & 3; if (been.has(key(S))) q.r -= 60; S.turn = me; undo(S, q.m, u); }      // no going round in circles
    try {
      for (let d = 1; d <= deep; d++) {
        let top = -1e9, first = null; for (const q of L) {
          const c = S.b[to(q.m)], king = (c & 7) === 6 && c > 0 && S.alive[c >> 3], u = make(S, q.m); let v; try { v = S.left < 2 ? MATE : search(d - 1, top - luck - 1, MATE, false, 1) + (king ? 500 : 0); } finally { undo(S, q.m, u); }
          q.v = v + q.r; if (q.v > top) { top = q.v; first = q.m; if (d > 1) pick = first; }
        }
        pick = first; depth = d; L.sort((x, y) => y.v - x.v); if (top > MATE - 200 || L.length === 1) break;
      }
    } catch (e) { if (e !== stop) throw e; }
    return { move: pick, depth, nodes };
  }
  return { start, legal, play, inCheck, think, from: m => id(from(m)), to: m => id(to(m)), promo, castles, id, sq, SQ, RIGHT: t => RIGHT[t] };
})();
if (typeof document === 'undefined' && typeof self !== 'undefined' && self.postMessage && typeof module === 'undefined') self.onmessage = e => self.postMessage({ tag: e.data.tag, ...Four.think(e.data.moves, e.data.level) });
if (typeof module !== 'undefined') module.exports = Four;
