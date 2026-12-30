// The wooden set: the classic turned pieces the board started with. They stand still and do not fight.
const Wooden = (() => {
  const { sub, dot, cross, norm, shape, tri } = Scene.kit; let turns = 40; const lathe = (m, prof, seg = turns) => Scene.kit.lathe(m, prof, seg);
  function box(m, x0, y0, z0, x1, y1, z1) {
    const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    for (const [a, b, d, e, n] of [[0, 1, 2, 3, [0, 0, -1]], [4, 5, 6, 7, [0, 0, 1]], [0, 4, 7, 3, [-1, 0, 0]], [1, 5, 6, 2, [1, 0, 0]], [3, 2, 6, 7, [0, 1, 0]], [0, 1, 5, 4, [0, -1, 0]]]) { tri(m, c[a], c[b], c[d], n, n, n); tri(m, c[a], c[d], c[e], n, n, n); }
  }
  const ball = (m, x, y, z, r, seg = 16) => { const t = shape(), pr = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI; pr.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r]); } lathe(t, pr, seg); for (let i = 0; i < t.p.length; i += 3) m.p.push(t.p[i] + x, t.p[i + 1] + y, t.p[i + 2] + z); m.n.push(...t.n); };
  // A tube with oval cross sections along a curve in the y-z plane. rows: [y, z, half depth, half width]
  function loft(m, rows, seg = 28, sub_ = 6) {
    const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    const R = [], n = rows.length;
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sub_; k++) R.push([0, 1, 2, 3].map(j => cr(rows[Math.max(0, i - 1)][j], rows[i][j], rows[i + 1][j], rows[Math.min(n - 1, i + 2)][j], k / sub_)));
    R.push(rows[n - 1]);
    const ring = R.map((r, i) => {
      const a = R[Math.max(0, i - 1)], b = R[Math.min(R.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ty = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, o = [];
      for (let s = 0; s <= seg; s++) { const t = s / seg * 2 * Math.PI, c = Math.cos(t) * r[2], w = Math.sin(t) * r[3]; o.push([w, r[0] - tz * c, r[1] + ty * c]); }
      return o;
    });
    const nor = ring.map((o, i) => o.map((p, s) => { const u = sub(ring[Math.min(ring.length - 1, i + 1)][s], ring[Math.max(0, i - 1)][s]), v = sub(o[(s + 1) % seg], o[(s - 1 + seg) % seg]); let q = norm(cross(u, v)); if (dot(q, sub(p, [0, R[i][0], R[i][1]])) < 0) q = q.map(x => -x); return q; }));
    for (let i = 0; i < ring.length - 1; i++) for (let s = 0; s < seg; s++) { const g = (a, b) => [ring[a][b], nor[a][b]], [A, a] = g(i, s), [B, b] = g(i, s + 1), [C, c] = g(i + 1, s), [D, d] = g(i + 1, s + 1); tri(m, A, B, C, a, b, c); tri(m, B, D, C, b, d, c); }
    for (const [i, s] of [[0, -1], [ring.length - 1, 1]]) { const c = [0, R[i][0], R[i][1]], j = i ? i - 1 : 1, q = norm([0, R[i][0] - R[j][0], R[i][1] - R[j][1]]); for (let k = 0; k < seg; k++) tri(m, c, ring[i][k], ring[i][k + 1], q, nor[i][k], nor[i][k + 1]); }
  }

  // ---- outlines for the turned pieces ----
  const bead = (r, y0, y1, out, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI; return [r + Math.sin(a) * out, y0 + (y1 - y0) * (1 - Math.cos(a)) / 2]; });
  const stem = (r0, y0, r1, y1, p = 2.4, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [r1 + (r0 - r1) * (1 - t) ** p, y0 + (y1 - y0) * t]; });
  const foot = R => [[0, 0], [R - .015, 0], [R, .015], [R, .06], ...bead(R - .045, .06, .19, .045), [R - .075, .2], ...bead(R - .1, .205, .265, .03)];
  const dome = (r, y, h, n = 10, end = 0) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI / 2; return [end + (r - end) * Math.cos(a), y + h * Math.sin(a)]; });
  const orb = (r, y, a0 = -1.2, n = 16) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (Math.PI / 2 - a0) * i / n; return [Math.max(0, r * Math.cos(a)), y + r * Math.sin(a)]; });
  const make = {
    1() { const m = shape(); lathe(m, [...foot(.3), ...stem(.19, .27, .095, .62), ...bead(.12, .625, .69, .075), [.09, .7], ...orb(.165, .845, -1.0)]); return m; },
    4() {
      const m = shape(); lathe(m, [...foot(.345), ...stem(.235, .27, .185, .76), ...bead(.2, .765, .83, .06), [.2, .84], ...stem(.2, .84, .27, .93, .6, 6), [.275, 1.0], [.185, 1.0], [.18, .95], [0, .95]]);
      const gaps = 6, half = .36;                                                    // the castle's teeth
      for (let g = 0; g < gaps; g++) { const mid = g / gaps * 2 * Math.PI, k = 6; for (let i = 0; i < k; i++) { const a = mid - half + i / k * 2 * half, b = mid - half + (i + 1) / k * 2 * half, P = (r, y, t) => [r * Math.cos(t), y, r * Math.sin(t)], O = t => [Math.cos(t), 0, Math.sin(t)], I = t => [-Math.cos(t), 0, -Math.sin(t)], U = [0, 1, 0], r0 = .185, r1 = .275, y0 = .99, y1 = 1.12;
        const quad = (A, B, C, D, a_, b_, c_, d_) => { tri(m, A, B, C, a_, b_, c_); tri(m, A, C, D, a_, c_, d_); };
        quad(P(r1, y0, a), P(r1, y0, b), P(r1, y1, b), P(r1, y1, a), O(a), O(b), O(b), O(a)); quad(P(r0, y0, a), P(r0, y0, b), P(r0, y1, b), P(r0, y1, a), I(a), I(b), I(b), I(a)); quad(P(r0, y1, a), P(r1, y1, a), P(r1, y1, b), P(r0, y1, b), U, U, U, U);
        for (const [e, t, s] of [[i === 0, a, 1], [i === k - 1, b, -1]]) if (e) { const q = [Math.sin(t) * s, 0, -Math.cos(t) * s]; quad(P(r0, y0, t), P(r1, y0, t), P(r1, y1, t), P(r0, y1, t), q, q, q, q); } } }
      return m;
    },
    3() { const m = shape(), top = Array.from({ length: 19 }, (_, i) => { const t = .07 + .9 * i / 18; return [.175 * Math.sin(Math.PI * t ** .62), .95 + .47 * t]; }); lathe(m, [...foot(.33), ...stem(.215, .27, .1, .82), ...bead(.13, .825, .885, .075), ...bead(.105, .895, .935, .04), ...top, ...orb(.052, 1.445, -1.0, 10)]); return m; },
    5() { const m = shape(); lathe(m, [...foot(.375), ...stem(.26, .27, .115, 1.14), ...bead(.15, 1.145, 1.21, .085), ...bead(.125, 1.22, 1.265, .045), ...stem(.115, 1.27, .235, 1.56, .55, 10), [.225, 1.585], [.185, 1.57], ...dome(.18, 1.57, .07, 8), ...orb(.055, 1.675, -1.1, 10)]); for (let i = 0; i < 10; i++) { const a = i / 10 * 2 * Math.PI; ball(m, Math.cos(a) * .213, 1.6, Math.sin(a) * .213, .036, 10); } return m; },
    6() { const m = shape(); lathe(m, [...foot(.395), ...stem(.275, .27, .125, 1.22), ...bead(.16, 1.225, 1.295, .09), ...bead(.13, 1.305, 1.35, .05), ...stem(.12, 1.355, .215, 1.66, .7, 10), ...bead(.2, 1.665, 1.7, .018, 5), ...dome(.19, 1.7, .1, 8, .03), [.03, 1.82], [0, 1.82]]); box(m, -.032, 1.78, -.028, .032, 2.03, .028); box(m, -.095, 1.885, -.027, .095, 1.945, .027); return m; },
    2() {
      const m = shape(); lathe(m, [...foot(.345), ...stem(.235, .27, .205, .33, 1, 3), [.19, .345], [0, .35]]);
      loft(m, [[.3, -.01, .205, .185], [.42, -.045, .205, .16], [.58, -.085, .195, .135], [.74, -.095, .185, .12], [.89, -.06, .175, .115], [1.0, .02, .165, .112], [1.02, .12, .15, .108], [.96, .215, .125, .098], [.885, .295, .1, .08], [.825, .355, .086, .072], [.795, .385, .06, .055]]);   // neck, head and nose
      loft(m, [[.34, -.2, .035, .03], [.5, -.262, .045, .034], [.68, -.288, .05, .036], [.85, -.265, .052, .036], [1.0, -.18, .055, .036], [1.12, -.06, .05, .034], [1.17, .03, .02, .02]], 14, 5);   // mane
      for (const s of [-1, 1]) { const e = shape(); loft(e, [[1.08, .03, .05, .034], [1.17, .02, .045, .03], [1.27, .035, .008, .008]], 12, 4); for (let i = 0; i < e.p.length; i += 3) m.p.push(e.p[i] + s * .062, e.p[i + 1], e.p[i + 2]); m.n.push(...e.n); ball(m, s * .1, 1.02, .165, .022, 10); }
      return m;
    },
  };
  const TALL = [0, 1.02, 1.28, 1.5, 1.13, 1.74, 2.04], WIDE = [0, .3, .34, .32, .34, .37, .39], HEAD = [0, .165, .24, .17, .27, .22, .2];
  // how wide piece k is at part i (0 to 12) of its height
  const reach = (k, i) => TALL[k] * i / 12 < .24 ? WIDE[k] : k === 6 && i > 10 ? .1 : i / 12 > .55 ? HEAD[k] : k === 2 ? .22 : .16;
  const build = (k, fine) => { turns = fine ? 64 : 16; return make[k](); };
  return { build, TALL, reach };
})();
