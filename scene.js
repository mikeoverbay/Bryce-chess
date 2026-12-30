// The 3D board and pieces, drawn with plain WebGL2. Nothing is drawn unless something changed.
// Deferred shading: first the colour, normal and roughness of everything (the G-buffer), then the light of four lamps, each with its own shadow map.
// One board square is 1 unit. x: file A (-3.5) to H (3.5). z: rank 8 (-3.5) to rank 1 (3.5). y is up; the board's top is y = 0.
const Scene = (() => {
  // ---- small matrix helpers (column major) ----
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const persp = (fov, asp, n, f) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); };
  const ortho = (s, n, f) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]);
  const look = (e, t) => { const z = norm(sub(e, t)), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]); };

  const inverse = m => { const a = [...m], o = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; for (let c = 0; c < 4; c++) { let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(a[c * 4 + r]) > Math.abs(a[c * 4 + p])) p = r; for (let k = 0; k < 4; k++) { [a[k * 4 + c], a[k * 4 + p]] = [a[k * 4 + p], a[k * 4 + c]]; [o[k * 4 + c], o[k * 4 + p]] = [o[k * 4 + p], o[k * 4 + c]]; } const d = a[c * 4 + c]; for (let k = 0; k < 4; k++) { a[k * 4 + c] /= d; o[k * 4 + c] /= d; } for (let r = 0; r < 4; r++) if (r !== c) { const f = a[c * 4 + r]; for (let k = 0; k < 4; k++) { a[k * 4 + r] -= f * a[k * 4 + c]; o[k * 4 + r] -= f * o[k * 4 + c]; } } } return new Float32Array(o); };
  const move = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]), size = (x, y, z) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
  const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
  const turnAbout = (k, a) => { const [x, y, z] = norm(k), c = Math.cos(a), s = Math.sin(a), t = 1 - c; return new Float32Array([t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1]); };
  const aim = d => { const h = Math.hypot(d[0], d[2]); return mul(rotY(Math.atan2(d[0], d[2])), rotX(-Math.atan2(d[1], h))); };      // turns +z towards d
  const chain = (...m) => m.reduce(mul), at = (m, p) => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);

  // ---- shapes: lists of triangles with normals ----
  const shape = () => ({ p: [], n: [] });
  const tri = (m, a, b, c, na, nb, nc) => { m.p.push(...a, ...b, ...c); m.n.push(...na, ...nb, ...nc); };
  let turns = 40;
  function lathe(m, prof, seg = turns) {                 // prof: [radius, height] from the bottom up
    const N = prof.length, dir = [];
    for (let i = 0; i < N - 1; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; dir.push([dy / l, -dr / l]); }
    const at = (i, k) => { const a = dir[k], j = k === i ? i - 1 : i, b = dir[j]; if (!b || a[0] * b[0] + a[1] * b[1] < .7) return a; const l = Math.hypot(a[0] + b[0], a[1] + b[1]); return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
    for (let i = 0; i < N - 1; i++) {
      const lo = at(i, i), hi = at(i + 1, i);
      for (let s = 0; s < seg; s++) {
        const a = s / seg * 2 * Math.PI, b = (s + 1) / seg * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        const P = (q, c, t) => [q[0] * c, q[1], q[0] * t], Q = (q, c, t) => [q[0] * c, q[1], q[0] * t];
        const A = P(prof[i], ca, sa), B = P(prof[i], cb, sb), C = P(prof[i + 1], ca, sa), D = P(prof[i + 1], cb, sb);
        tri(m, A, C, B, Q(lo, ca, sa), Q(hi, ca, sa), Q(lo, cb, sb)); tri(m, B, C, D, Q(lo, cb, sb), Q(hi, ca, sa), Q(hi, cb, sb));
      }
    }
  }
  // ---- the castle and its ballista. Every corner also has a place on the picture (u, v) and a material:
  const STONE = 10, TRIM = 11, DOOR = 12, IRON = 13, ROPE = 14, HOLE = 15, TIMBER = 16;
  const rich = () => ({ p: [], n: [], t: [] });
  const tri3 = (m, A, B, C, na, nb, nc, a, b, c, k) => { tri(m, A, B, C, na, nb, nc); m.t.push(...a, k, ...b, k, ...c, k); };
  const quad3 = (m, P, N, T, k) => { tri3(m, P[0], P[1], P[2], N[0], N[1], N[2], T[0], T[1], T[2], k); tri3(m, P[0], P[2], P[3], N[0], N[2], N[3], T[0], T[2], T[3], k); };
  // a beam or block with slightly cut edges, so they catch the light. M puts it in place; h: half sizes
  function block(m, M, h, k, dens = 2.4, cut = .1) {
    const e = Math.min(...h) * cut * 2, dir = v => norm([0, 1, 2].map(r => M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2])), long = h.indexOf(Math.max(...h)), shift = (M[12] * 3.1 + M[13] * 1.7 + M[14] * 2.3 + 9) % 1;
    const uv = (p, ax) => { let [a, b] = [0, 1, 2].filter(i => i !== ax); if (b !== long) [a, b] = [b, a]; return [p[a] * dens + shift, p[b] * dens + shift * 1.7]; };
    const face = (ax, s) => { const [a, b] = [0, 1, 2].filter(i => i !== ax), P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { const q = [0, 0, 0]; q[ax] = s * h[ax]; q[a] = x * (h[a] - e); q[b] = y * (h[b] - e); return q; }), n = [0, 0, 0]; n[ax] = s; const N = dir(n); quad3(m, P.map(p => at(M, p)), [N, N, N, N], P.map(p => uv(p, ax)), k); };
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) face(ax, s);
    for (let ax = 0; ax < 3; ax++) { const [a, b] = [0, 1, 2].filter(i => i !== ax); for (const x of [-1, 1]) for (const y of [-1, 1]) { const v = (l, w) => { const q = [0, 0, 0]; q[ax] = l * (h[ax] - e); q[a] = x * (h[a] - (w ? e : 0)); q[b] = y * (h[b] - (w ? 0 : e)); return q; }, P = [v(-1, 0), v(1, 0), v(1, 1), v(-1, 1)], n = [0, 0, 0]; n[a] = x; n[b] = y; const N = dir(n); quad3(m, P.map(p => at(M, p)), [N, N, N, N], P.map(p => uv(p, a)), k); } }
  }
  // round things: prof as in lathe, wrapped 'around' times by the picture
  function round(m, prof, k, seg = 48, around = 2, M = null) {
    const s = shape(); lathe(s, prof, seg); const len = [0]; for (let i = 1; i < prof.length; i++) len.push(len[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
    const R = Math.max(...prof.map(p => p[0])), dv = around / (2 * Math.PI * R); let c = 0;
    for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < seg; j++) { const a = j / seg * around, b = (j + 1) / seg * around, lo = len[i] * dv, hi = len[i + 1] * dv; for (const q of [[a, lo], [a, hi], [b, lo], [b, lo], [a, hi], [b, hi]]) { m.t.push(...q, k); c++; } }
    for (let i = 0; i < s.p.length; i += 3) { const p = [s.p[i], s.p[i + 1], s.p[i + 2]], n = [s.n[i], s.n[i + 1], s.n[i + 2]]; m.p.push(...(M ? at(M, p) : p)); m.n.push(...(M ? norm([0, 1, 2].map(r => M[r] * n[0] + M[4 + r] * n[1] + M[8 + r] * n[2])) : n)); }
  }
  // a piece of a ring, such as one tooth of the wall
  function arc(m, r0, r1, y0, y1, a, b, k, dens = 1.3, steps = 5) {
    const P = (r, y, t) => [r * Math.sin(t), y, r * Math.cos(t)], O = t => [Math.sin(t), 0, Math.cos(t)], N = t => O(t).map(x => -x), U = [0, 1, 0], D = [0, -1, 0];
    for (let i = 0; i < steps; i++) { const s = a + (b - a) * i / steps, e = a + (b - a) * (i + 1) / steps, u = s * r1 * dens, v = e * r1 * dens;
      quad3(m, [P(r1, y0, s), P(r1, y0, e), P(r1, y1, e), P(r1, y1, s)], [O(s), O(e), O(e), O(s)], [[u, y0 * dens], [v, y0 * dens], [v, y1 * dens], [u, y1 * dens]], k);
      quad3(m, [P(r0, y0, s), P(r0, y0, e), P(r0, y1, e), P(r0, y1, s)], [N(s), N(e), N(e), N(s)], [[u, y0 * dens], [v, y0 * dens], [v, y1 * dens], [u, y1 * dens]], k);
      for (const [y, n] of [[y1, U], [y0, D]]) quad3(m, [P(r0, y, s), P(r1, y, s), P(r1, y, e), P(r0, y, e)], [n, n, n, n], [[u, r0 * dens], [u, r1 * dens], [v, r1 * dens], [v, r0 * dens]], k); }
    for (const [t, s] of [[a, -1], [b, 1]]) { const n = [Math.cos(t) * s, 0, -Math.sin(t) * s]; quad3(m, [P(r0, y0, t), P(r1, y0, t), P(r1, y1, t), P(r0, y1, t)], [n, n, n, n], [[r0 * dens, y0 * dens], [r1 * dens, y0 * dens], [r1 * dens, y1 * dens], [r0 * dens, y1 * dens]], k); }
  }
  const DECK = 1.0, PIVOT = 1.33;
  function castle() {
    const m = rich(), T = 2 * Math.PI;
    round(m, [[0, 0], [.375, 0], [.385, .012], [.385, .055], [.37, .075], [.352, .08]], TRIM, 48, 5);
    round(m, [[.35, .078], [.318, .19], [.296, .34]], STONE, 48, 2);
    round(m, [[.29, .335], [.312, .342], [.316, .355], [.312, .37], [.29, .378]], TRIM, 48, 5);
    round(m, [[.29, .375], [.277, .6], [.27, .87]], STONE, 48, 2);
    for (let i = 0; i < 16; i++) { const a = (i + .5) / 16 * T; block(m, chain(rotY(a), move(0, .855, .285)), [.022, .024, .024], TRIM, 3); block(m, chain(rotY(a), move(0, .895, .3)), [.022, .02, .04], TRIM, 3); }      // brackets under the wall walk
    round(m, [[.26, .905], [.345, .912], [.35, .92], [.35, .935], [.338, .945]], TRIM, 48, 5);
    round(m, [[.336, .94], [.334, 1.06]], STONE, 48, 2); round(m, [[.268, 1.06], [.268, DECK]], STONE, 48, 2);
    round(m, [[.27, DECK], [0, DECK]], DOOR, 32, 1);
    for (let i = 0; i < 32; i++) arc(m, .262, .342, 1.056, 1.072, i / 32 * T, (i + 1) / 32 * T, TRIM, 3, 2);
    for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * T, w = .235; arc(m, .266, .336, 1.07, 1.185, a - w, a + w, STONE, 1.3); arc(m, .256, .346, 1.183, 1.203, a - w - .02, a + w + .02, TRIM, 3); }      // teeth, each with a cap stone
    for (const [a, y] of [[.8, .62], [2.36, .7], [3.93, .62], [5.5, .7], [Math.PI, .5], [1.57, .48], [4.71, .48]]) {       // arrow slits
      const M = chain(rotY(a), move(0, y, .287 - .06 * (y - .37) + .0)), B = (x, yy, z, h, k) => block(m, chain(M, move(x, yy, z)), h, k, 3);
      B(0, 0, -.008, [.0085, .055, .012], HOLE); B(0, .008, -.008, [.024, .008, .012], HOLE); B(-.03, 0, -.004, [.012, .062, .014], TRIM); B(.03, 0, -.004, [.012, .062, .014], TRIM); B(0, .072, -.004, [.046, .012, .016], TRIM); B(0, -.07, 0, [.046, .009, .02], TRIM);
    }
    // the gate
    const G = chain(move(0, .078, .335), rotX(-.24)); block(m, chain(G, move(0, .09, -.006)), [.062, .09, .02], DOOR, 5, .02);
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI, b = (i + 1) / 10 * Math.PI, P = (r, t, z) => at(G, [Math.cos(t) * r, .178 + Math.sin(t) * r, z]), n = norm([0, .24, 1]); tri3(m, at(G, [0, .178, .0145]), P(.062, a, .0145), P(.062, b, .0145), n, n, n, [0, .9], [Math.cos(a) * .31, .9 + Math.sin(a) * .31], [Math.cos(b) * .31, .9 + Math.sin(b) * .31], DOOR); }
    for (let i = 0; i < 9; i++) { const a = (i + .5) / 9 * Math.PI; block(m, chain(G, move(Math.cos(a) * .076, .178 + Math.sin(a) * .076, .004), turnAbout([0, 0, 1], a)), [.017, .0125, .026], TRIM, 4); }
    for (const x of [-.076, .076]) for (let i = 0; i < 5; i++) block(m, chain(G, move(x, .018 + i * .036, .004)), [i % 2 ? .015 : .019, .0165, .026], TRIM, 4);
    for (const y of [.05, .15]) block(m, chain(G, move(0, y, .0155)), [.058, .007, .003], IRON, 6); block(m, chain(G, move(0, -.004, .03)), [.1, .012, .04], TRIM, 3); 
    round(m, [[.0085, 0], [.0105, .004], [.0085, .008]], IRON, 12, 1, chain(G, move(.036, .1, .018), rotX(Math.PI / 2)));
    // the ballista's stand
    round(m, [[.024, DECK], [.021, PIVOT - .03]], TIMBER, 14, 1); round(m, [[.03, PIVOT - .05], [.03, PIVOT - .028], [0, PIVOT - .028]], IRON, 16, 1);
    for (let i = 0; i < 4; i++) { const a = (i + .5) / 4 * T; block(m, chain(rotY(a), move(0, DECK + .012, .07)), [.017, .012, .085], TIMBER, 4); block(m, chain(rotY(a), move(0, DECK + .1, .062), rotX(-.5)), [.011, .105, .011], TIMBER, 4); }
    return m;
  }
  const HALF = .105;                                                         // from the middle to each bundle of rope
  function frame() {                                                         // the part that turns; it points along +z
    const m = rich(), B = (x, y, z, h, k, d = 4) => block(m, move(x, y, z), h, k, d);
    B(0, 0, -.03, [.021, .02, .27], TIMBER); B(-.015, .026, -.03, [.006, .008, .27], TIMBER); B(.015, .026, -.03, [.006, .008, .27], TIMBER);      // the long stock with its groove
    for (const y of [-.062, .082]) { B(0, y, .17, [.152, .014, .034], TIMBER); for (const x of [-HALF, HALF]) { round(m, [[0, y - .02], [.03, y - .02], [.032, y - .016], [.032, y + .016], [.03, y + .02], [0, y + .02]], IRON, 18, 1, move(x, 0, .17)); block(m, move(x, y + (y > 0 ? .024 : -.024), .17), [.03, .005, .006], IRON, 6); } }
    for (const x of [-.143, -.062, .062, .143]) { B(x, .01, .17, [.0095, .06, .028], TIMBER); B(x, .01, .199, [.0055, .06, .002], IRON); }
    for (const x of [-HALF, HALF]) round(m, [[.019, -.05], [.0205, -.02], [.0175, .01], [.0205, .04], [.019, .07]], ROPE, 18, 1, move(x, 0, .17));      // twisted rope: the spring
    for (const z of [.04, -.1, -.2]) { B(0, .001, z, [.0235, .0225, .008], IRON); }
    for (const x of [-.036, .036]) B(x, .004, -.265, [.009, .036, .028], TIMBER);                                                                       // the winch
    const W = chain(move(0, .01, -.265), turnAbout([0, 0, 1], Math.PI / 2)); round(m, [[0, -.075], [.011, -.075], [.011, -.03], [.017, -.028], [.017, .028], [.011, .03], [.011, .075], [0, .075]], TIMBER, 14, 1, W);
    for (const x of [-.066, .066]) for (const a of [.4, 1.97]) block(m, chain(move(x, .01, -.265), rotX(a)), [.0045, .06, .0045], TIMBER, 5);
    return m;
  }
  const ARM = .155;
  function limb() { const m = rich(); block(m, move(ARM / 2, .01, 0), [ARM / 2 + .012, .0105, .0085], TIMBER, 5); block(m, move(ARM - .004, .01, 0), [.007, .0125, .0105], IRON, 6); return m; }      // one arm, along +x
  function dart() { const m = rich(), M = rotX(Math.PI / 2); round(m, [[0, -.17], [.0062, -.17], [.0062, .13]], TIMBER, 10, 1, M); round(m, [[.0062, .125], [.0085, .128], [.0085, .142], [.0068, .146], [.0165, .152], [.0, .215]], IRON, 4, 1, M); for (let i = 0; i < 3; i++) { const R = turnAbout([0, 0, 1], i * 2.094 + 1.57); block(m, chain(R, move(.015, 0, -.135)), [.0125, .0012, .03], ROPE, 4); } return m; }      // the great bolt
  function cord() { const m = rich(); round(m, [[1, 0], [1, 1]], ROPE, 8, 1, rotX(Math.PI / 2)); return m; }                                             // one unit along +z, one unit thick
  function pebble() { const m = rich(); block(m, move(0, 0, 0), [1, .7, .85], STONE, .16, .28); return m; }

  const TALL = [0, .98, 1.4, 1.24, 1.45, 1.4, 1.4], WIDE = [0, .25, .36, .27, .385, .3, .3];

  const VS = `#version 300 es
in vec3 p, n, t, b; uniform mat4 VP, M, bones[44]; uniform float skinned; out vec3 W, N, L, T;
void main(){ L = p; T = t; vec4 q = vec4(p, 1.); vec3 m = n; if (skinned > .5) { mat4 B = bones[int(b.x)] * (1. - b.z) + bones[int(b.y)] * b.z; q = B * q; m = mat3(B) * n; } vec4 w = M * q; W = w.xyz; N = mat3(M) * m; gl_Position = VP * w; }`;
  const FULL = `#version 300 es
out vec2 uv; void main(){ uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(uv * 2. - 1., 0., 1.); }`;
  // what every surface is made of: base colour, normal, roughness, metal and how much of the sky it sees (occ)
  const SURFACE = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec3 W, N, L, T;
uniform int kind; uniform vec3 eye, tint; uniform float seed, glow, ready, burn, fade, clock; uniform vec4 scorch[4]; uniform vec3 cloth, trim; uniform sampler2D labels, dots; uniform sampler2DArray skin; uniform float mark[BOARD_N * BOARD_N];
// smooth noise from one look into a small picture of random dots
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 q = textureLod(dots, (i.xy + vec2(37., 17.) * i.z + f.xy + .5) / 256., 0.).rg; return mix(q.r, q.g, f.z); }
float fbm(vec3 p){ return vn(p) * .55 + vn(p * 2.1) * .3 + vn(p * 4.3) * .15; }
// wood: long streaks along x plus fine pores
vec3 wood(vec3 p, vec3 a, vec3 b){ float w = fbm(vec3(p.x * .7, p.y * 3., p.z * 3.)); float g = .5 + .5 * sin((p.z * 9. + p.y * 7. + w * 9.)); float f = fbm(vec3(p.x * 4., p.y * 60., p.z * 60.)); return mix(a, b, g * .55 + w * .35) * (.86 + .26 * f); }
struct Surf { vec3 base, n; float rough, metal, occ, shine, fire; };
const float PIXEL = 52.9829189;
// bends the normal by a normal picture, using how the picture lies on the surface here
vec3 bend(vec3 n, vec3 q, vec2 uv){ vec3 a = dFdx(W), b = dFdy(W); vec2 c = dFdx(uv), d = dFdy(uv); vec3 A = cross(b, n), B = cross(n, a), X = A * c.x + B * d.x, Y = A * c.y + B * d.y; float m = inversesqrt(max(max(dot(X, X), dot(Y, Y)), 1e-20)); return normalize(X * m * q.x + Y * m * q.y + n * q.z); }
vec3 bumps(vec3 n, float h, float k){ vec3 a = dFdx(W), b = dFdy(W), r1 = cross(b, n), r2 = cross(n, a); float d = dot(a, r1); return normalize(abs(d) * n - k * sign(d) * (dFdx(h) * r1 + dFdy(h) * r2)); }
Surf surface(){
  Surf s; s.n = normalize(N); if (dot(s.n, eye - W) < 0.) s.n = -s.n; s.metal = 0.; s.occ = 1.; s.rough = .5; s.shine = 0.; s.fire = 0.; s.base = tint;
  if (fade > 0. && fract(PIXEL * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715)))) < fade) discard;
  if (kind == 0) { vec3 q = L + seed * 3.7; s.base = wood(q.yxz * vec3(1., 1.3, 1.3), tint, tint * vec3(.72,.62,.5)); s.rough = .27 + .12 * fbm(L * 9. + seed); s.occ = .55 + .45 * smoothstep(0., .5, L.y); }      // turned wood
  else if (kind == 1) {
    const float N8 = float(BOARD_N), H = N8 / 2., C = BOARD_CUT; vec2 b = W.xz + H; vec2 c = floor(b), away = abs(W.xz); s.shine = 1.; s.rough = .2;
    if (away.x < H && away.y < H && min(away.x, away.y) < H - C) {
      bool dark = mod(c.x + c.y, 2.) > .5; float id = c.x + c.y * N8; vec3 q = vec3(W.x, id * 1.7, W.z + id * 2.3); if (mod(c.x * 3. + c.y * 5., 4.) < 2.) q.xz = vec2(W.x + id, W.z);
      s.base = dark ? wood(q, vec3(.21,.095,.045), vec3(.11,.045,.022)) : wood(q, vec3(.56,.35,.17), vec3(.42,.24,.105));
      float m = mark[int(id)]; vec2 f = fract(b) - .5; float r = length(f), e = max(abs(f.x), abs(f.y));
      if (m == 1.) s.base = mix(s.base, vec3(.42,.33,.05), .55);
      if (m == 2.) s.base = mix(s.base, vec3(.12,.5,.2), .62);
      if (m == 5.) s.base = mix(s.base, vec3(.75,.04,.03), .75 * smoothstep(.75, .1, r));
      if (m == 3.) s.base = mix(s.base, vec3(.1,.55,.22), .9 * smoothstep(.16, .135, r));
      if (m == 4.) s.base = mix(s.base, vec3(.1,.55,.22), .9 * smoothstep(.40, .42, r) * smoothstep(.49, .47, r));
      if (m == 6.) s.base = mix(s.base, vec3(.1,.7,.3), .75);
      s.base *= .75 + .25 * smoothstep(.5, .488, e);
      for (int i = 0; i < 4; i++) if (scorch[i].z > 0.) {                                                           // burnt wood, with embers creeping through the cracks
        float d = length(W.xz - scorch[i].xy); if (d > 1.) continue; float n = fbm(vec3(W.xz * 5., 3.)), g = fbm(vec3(W.xz * 26., 7.)), m2 = scorch[i].z * smoothstep(.66, .3, d + (n - .5) * .7 + (g - .5) * .16);
        s.base = mix(s.base, vec3(.007,.0055,.005) * (.6 + g), m2 * .97); s.rough = mix(s.rough, .92, m2); if (m2 > .45) s.shine = 0.;
        float crack = smoothstep(.055, .0, abs(fbm(vec3(W.xz * 9., clock * .12)) - .47)), pulse = fbm(vec3(W.xz * 4. - clock * .5, clock * 1.3)); s.fire = max(s.fire, m2 * scorch[i].w * (crack * smoothstep(.3, .6, pulse) + .8 * smoothstep(.09, 0., abs(m2 - .5)) * smoothstep(.45, .7, pulse)));
      }
    } else { s.base = wood(W * vec3(.8,1.,.8), vec3(.17,.07,.033), vec3(.075,.03,.016)); float in1 = min(max(away.x - H, away.y - H + C), max(away.x - H + C, away.y - H)), g = smoothstep(.022, .012, abs(in1 - .07)); s.base = mix(s.base, vec3(.78,.5,.2), g);
      vec4 t = texture(labels, (W.xz + H + .7) / (2. * H + 1.4)); s.base = mix(s.base, vec3(.95,.68,.32), t.a); s.metal = max(g, t.a) * .8; }
  } else if (kind == 2) {
    if (seed > 0.) { s.base = wood(W * vec3(.8,2.,.8), vec3(.17,.07,.033), vec3(.075,.03,.016)); s.rough = .3; }      // sides of the board
    else { float f = fbm(vec3(W.xz * 38., 1.)); s.base = vec3(.006,.030,.021) * (.7 + .6 * f); s.rough = .95; }        // felt on the table
  } else if (kind == 5) {                                                                                           // the living pieces; tint.r is 0 for White and 1 for Black
    int k = int(T.z + .5); vec2 uv = T.xy; float D = min(tint.r, 1.), worn = fbm(L * 26. + seed), big = fbm(L * 7. + seed * 2.), fine = smoothstep(.0085, .002, length(fwidth(L))); vec3 steel = mix(vec3(.64,.645,.67), vec3(.2,.19,.21), D); s.occ = .92;
    if (k == 20) { s.base = mix(vec3(.56,.31,.2), vec3(.4,.27,.19), D) * (.82 + .3 * worn); s.rough = .52; }
    else if (k == 21 || k == 35) { s.base = cloth * (.72 + .45 * big); s.n = bumps(s.n, (sin(uv.x * 1100.) * sin(uv.y * 1100.) * .00025 + fbm(L * 60.) * .0012) * fine, 1.); s.rough = .86; }
    else if (k == 22) { s.base = trim * (.7 + .5 * big); s.n = bumps(s.n, fbm(L * 60.) * .0012 * fine, 1.); s.rough = .7; }
    else if (k == 23) { s.base = steel * (.8 + .25 * big); s.metal = 1.; s.rough = .26 + .3 * worn; s.n = bumps(s.n, worn * .0016 * fine, 1.); }
    else if (k == 24) { vec2 q = uv * 85.; q.x += .5 * mod(floor(q.y), 2.); q = fract(q) - .5; float ring = smoothstep(.17, .05, abs(length(q) - .34)), v = mix(.62, ring, fine); s.base = steel * .8 * (.16 + .9 * v); s.metal = .9; s.rough = .42; s.n = bumps(s.n, ring * .0014 * fine, 1.); }
    else if (k == 25) { s.base = vec3(.125,.055,.024) * (.55 + .8 * worn); s.rough = .58; s.n = bumps(s.n, fbm(L * 90.) * .001 * fine, 1.); }
    else if (k == 26) { s.base = vec3(.86,.56,.2) * (.8 + .3 * worn); s.metal = 1.; s.rough = .22 + .25 * worn; }
    else if (k == 27) { float dap = smoothstep(.35, .62, fbm(L * 15. + 4.)); s.base = mix(mix(vec3(.3,.285,.27), vec3(.6,.57,.53), dap), vec3(.024,.018,.016) * (.7 + .6 * big), D); s.rough = .48; s.n = bumps(s.n, fbm(L * vec3(150., 50., 150.)) * .0007 * fine, 1.); }
    else if (k == 28) { float h = fbm(vec3(uv.x * 260., uv.y * 9., seed)); s.base = mix(vec3(.15,.075,.03), vec3(.016,.013,.014), D) * (.45 + 1.1 * h); s.n = bumps(s.n, h * .003 * fine, 1.); s.rough = .5; }
    else if (k == 29) { float h = fbm(L * 95.); s.base = vec3(.72,.67,.58) * (.6 + .6 * h) * mix(1., .06, smoothstep(.7, .76, fbm(L * vec3(48., 22., 48.)))); s.n = bumps(s.n, h * .004 * fine, 1.); s.rough = .95; }
    else if (k == 30) { s.base = vec3(.004); s.rough = .25; }
    else if (k == 32) { s.base = vec3(.72,.69,.64); s.rough = .2; }
    else if (k == 33) { s.base = vec3(.045,.034,.025); s.rough = .5; }
    else if (k == 34) { s.base = vec3(.5,.008,.03); s.rough = .1; }
    else if (k == 36) { s.base = vec3(.9,.3,.05); s.rough = .1; s.fire = .55 + .45 * fbm(L * 60. + clock); }
    else { float g = fbm(vec3(uv.x * 60., uv.y * 5., seed)); s.base = mix(vec3(.25,.135,.06), vec3(.1,.048,.02), g); s.rough = .55; }
    if (tint.r > 1.5) { s.base = vec3(.27,.26,.25) * (.45 + .5 * big + .3 * worn) * (.6 + 1.2 * dot(s.base, vec3(.3,.5,.2))); s.metal = 0.; s.rough = .92; s.fire = 0.; s.n = bumps(s.n, worn * .003 * fine, 1.); }      // turned to stone
  } else {
    int k = int(T.z + .5); vec2 uv = T.xy; float worn = fbm(L * 23. + seed), big = fbm(L * 6. + seed * 2.);
    if (k == 10 || k == 12) {                                                                                      // rock wall, and studded planks
      float layer = k == 10 ? 0. : 1.; vec3 c = texture(skin, vec3(uv, layer)).rgb, q = texture(skin, vec3(uv, layer + 2.)).xyz * 2. - 1., a = texture(skin, vec3(uv, layer + 4.)).rgb;
      c *= c * (.7 + .3 * c); if (ready < .5) { c = vec3(.2); q = vec3(0, 0, 1); a = vec3(1, .8, 0); }
      s.base = k == 10 ? mix(vec3(dot(c, vec3(.3,.6,.1))), c, .75) * tint * 1.7 * (.8 + .4 * big) : c * vec3(.75,.55,.4); s.n = bend(s.n, normalize(q * vec3(1.35, 1.35, 1.)), uv); s.occ = a.r; s.rough = clamp(a.g, .35, 1.);
      if (k == 10) { s.base *= mix(vec3(.62,.6,.5), vec3(1.), smoothstep(.05, .32, L.y + big * .12)); s.base = mix(s.base, vec3(.045,.065,.018), smoothstep(.62, .8, fbm(L * 11. + seed)) * smoothstep(.5, .1, L.y) * .7); }      // damp and a little moss low down
    }
    else if (k == 11) { s.base = tint * .36 * vec3(1.02,.98,.9) * (.55 + .5 * worn + .35 * big); s.n = bumps(s.n, worn * .006 + fbm(L * 70.) * .0025, 1.); s.rough = .82; s.occ = .85; }      // cut stone
    else if (k == 13) { s.base = mix(vec3(.3,.29,.28), vec3(.16,.08,.04), smoothstep(.5, .75, worn)); s.metal = 1. - .7 * smoothstep(.5, .75, worn); s.rough = .36 + .4 * worn; s.n = bumps(s.n, worn * .002, 1.); }
    else if (k == 14) { float r = sin((uv.x * 6. + uv.y * 9.) * 6.2832); s.base = vec3(.42,.3,.16) * (.65 + .35 * r) * (.7 + .5 * worn); s.rough = .9; s.occ = .8; }
    else if (k == 15) { s.base = vec3(.004); s.rough = 1.; s.occ = 0.; }
    else { float g = fbm(vec3(uv.x * 34., uv.y * 2.4, seed)), f = fbm(vec3(uv.x * 110., uv.y * 7., 3.)); s.base = mix(vec3(.23,.125,.06), vec3(.095,.045,.02), g) * (.65 + .6 * f); s.n = bumps(s.n, (g + f * .5) * .0022, 1.); s.rough = .6 + .25 * g; }      // hewn timber
  }
  if (burn > 0.) { float f = fbm(L * 9. + seed), e = burn * 1.1 - .2; if (f < e) discard; s.base = mix(s.base, vec3(.009), smoothstep(0., .22, burn) * .92); s.metal *= 1. - burn; s.fire = max(s.fire, smoothstep(.11, 0., f - e) * smoothstep(0., .1, burn)); }      // eaten by fire from the holes outwards
  return s;
}
// a soft pretend room: warm floor, dim walls, a bright window and a lamp
`;
  const ROOM = `vec3 room(vec3 d, float r){ vec3 c = mix(vec3(.05,.045,.04), vec3(.16,.17,.19), smoothstep(-.3, .9, d.y)); float e = .05 + r * .5, win = smoothstep(.25-e,.25+e,d.y) * smoothstep(.8+e,.8-e,d.y) * smoothstep(-.88-e,-.88+e,d.x) * smoothstep(-.2+e,-.2-e,d.x); c += vec3(.8,.87,.98) * win * mix(1., .28, r); c += vec3(1.1,.9,.65) * smoothstep(.93 - r * .6, .985, dot(d, normalize(vec3(.45,.8,.4)))) * mix(1., .1, r); return c; }
`;
  const GEOMETRY = SURFACE + `layout(location=0) out vec4 g0; layout(location=1) out vec4 g1; layout(location=2) out vec4 g2;
void main(){ Surf s = surface(); g0 = vec4(sqrt(clamp(s.base, 0., 1.)), s.occ); g1 = vec4(s.n * .5 + .5, 1.); g2 = vec4(s.rough, s.metal, s.shine, s.fire > .02 ? .52 + .48 * min(s.fire, 1.) : glow * .5); }`;
  // the pieces upside down, for the polish of the board; one lamp is enough here
  const MIRROR = SURFACE + ROOM + `uniform vec3 lamp, lampColor; out vec4 o;
void main(){ if (W.y > 0.) discard; Surf s = surface(); vec3 l = normalize(lamp * vec3(1, -1, 1) - W); o = vec4(s.base * s.occ * (lampColor * max(dot(s.n, l), 0.) + vec3(.3,.3,.31)), 1.); }`;
  const LIGHTING = `#version 300 es
precision highp float; precision highp sampler2DArrayShadow; precision highp sampler2D;
in vec2 uv; out vec4 o; uniform sampler2D g0, g1, g2, depth, mirror; uniform sampler2DArrayShadow shadow; uniform mat4 back, LP[4]; uniform vec3 eye, lamp[4], aimed[4], color[4]; uniform vec2 cone, dot1; uniform vec4 flame;
` + ROOM + `
vec3 place(vec2 u){ vec4 q = back * vec4(vec3(u, texture(depth, u).r) * 2. - 1., 1.); return q.xyz / q.w; }
float shade(int i, vec3 w, vec3 n, float turn){ float d = distance(w, lamp[i]); vec4 q = LP[i] * vec4(w + n * d * .0022, 1.); vec3 c = q.xyz / q.w * .5 + .5; if (q.w < 0. || c.x < 0. || c.y < 0. || c.x > 1. || c.y > 1.) return 0.; float s = 0.; mat2 R = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  const vec2 P[8] = vec2[8](vec2(-.33,.12), vec2(.62,-.2), vec2(-.1,-.72), vec2(.28,.55), vec2(-.82,-.35), vec2(.92,.42), vec2(-.52,.8), vec2(.12,-.18)); for (int k = 0; k < 8; k++) s += texture(shadow, vec4(c.xy + R * P[k] * .0017, float(i), c.z - .00025)); return s / 8.; }
void main(){
  float z = texture(depth, uv).r; if (z == 1.) { o = vec4(.03,.04,.035,1.); return; }
  vec4 a = texture(g0, uv), m = texture(g2, uv); vec3 base = a.rgb * a.rgb, n = normalize(texture(g1, uv).xyz * 2. - 1.), w = place(uv), V = normalize(eye - w); float rough = max(m.r, .06), metal = m.g, occ = a.a;
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))));
  // corners that see little of the room get darker
  float ao = 0., far = distance(eye, w), R = .3 / far * 1.8; for (int i = 0; i < 9; i++) { float t = (float(i) + noise) / 9., g = (float(i) * 2.4 + noise * 6.2832); vec3 v = place(uv + vec2(cos(g) * dot1.y / dot1.x * 1., sin(g)) * vec2(dot1.x / dot1.y, 1.) * vec2(dot1.x / dot1.y, 1.) * R * t) - w; float l = length(v) + 1e-4; ao += max(dot(n, v / l) - .12, 0.) * smoothstep(.45, .05, l); }
  occ *= clamp(1. - ao / 9. * 2.1, 0., 1.);
  vec3 F0 = mix(vec3(.04), base, metal), dif = base * (1. - metal); float nv = max(dot(n, V), .001), al = rough * rough, k = (rough + 1.) * (rough + 1.) / 8.; vec3 c = vec3(0.);
  for (int i = 0; i < 4; i++) {
    vec3 l = lamp[i] - w; float d2 = dot(l, l); l /= sqrt(d2); float nl = dot(n, l), spot = smoothstep(cone.x, cone.y, dot(-l, aimed[i])); if (nl <= 0. || spot <= 0.) continue;
    vec3 H = normalize(l + V); float nh = max(dot(n, H), 0.), q = nh * nh * (al * al - 1.) + 1., D = al * al / (q * q), G = 1. / ((nl * (1. - k) + k) * (nv * (1. - k) + k) * 4.); vec3 F = F0 + (1. - F0) * pow(1. - max(dot(V, H), 0.), 5.);
    c += (dif * (1. - F) + min(D * G, 9.) * F * .3183 * 3.1416) * color[i] * nl * spot * shade(i, w, n, noise * 6.2832) * mix(1., occ, .35);
  }
  vec3 Fr = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - nv, 5.), r = reflect(-V, n), sky = mix(vec3(.17,.145,.12), vec3(.33,.35,.39), n.y * .5 + .5), see = room(r, rough);
  if (m.b > .5) { vec4 q = vec4(0.); for (int i = 0; i < 4; i++) q += texture(mirror, uv + (vec2(i & 1, i >> 1) - .5) * 1.5 * dot1); q /= 4.; see = mix(see, q.rgb / max(q.a, .01), q.a); Fr = max(Fr, vec3(.135) * q.a); }
  c += dif * sky * occ + see * Fr * mix(1., occ, .8);
  if (flame.w > 0.) { vec3 l = flame.xyz - w; float d2 = dot(l, l); c += (dif + F0 * .3) * vec3(1.,.4,.1) * flame.w * (.25 + .75 * max(dot(n, l / sqrt(d2)), 0.)) / (.12 + d2) * occ; }      // fire lights up what is near
  if (m.a > .51) c += vec3(2.6,.4,.035) * pow((m.a - .5) * 2., 1.6); else c += m.a * vec3(.05,.35,.12) * 2.4;
  float e = length(w.xz); if (w.y < -.3) c *= mix(1., .14, smoothstep(5. * BOARD_BIG, 15. * BOARD_BIG, e));
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  o = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), 1.);
}`;
  const FLAT = `#version 300 es
precision highp float; in vec3 T; uniform vec4 paint; out vec4 o; void main(){ float r = length(T.xy); o = T.z > .5 ? vec4(paint.rgb, paint.a * pow(max(0., 1. - r), 1.4)) : paint; }`;
  // smooths the stairs on edges
  const SMOOTH = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D pic; uniform vec2 dot1;
float g(vec3 c){ return dot(c, vec3(.299,.587,.114)); }
void main(){ vec3 m = texture(pic, uv).rgb; float a = g(texture(pic, uv + vec2(-1,-1) * dot1).rgb), b = g(texture(pic, uv + vec2(1,-1) * dot1).rgb), c = g(texture(pic, uv + vec2(-1,1) * dot1).rgb), d = g(texture(pic, uv + vec2(1,1) * dot1).rgb), e = g(m), lo = min(e, min(min(a, b), min(c, d))), hi = max(e, max(max(a, b), max(c, d))); if (hi - lo < max(.03, hi * .1)) { o = vec4(m, 1.); return; }
  vec2 v = vec2((c + d) - (a + b), (a + c) - (b + d)); v = clamp(v / (min(abs(v.x), abs(v.y)) + max((a + b + c + d) * .03, .008)), -8., 8.) * dot1;
  vec3 A = .5 * (texture(pic, uv - v / 6.).rgb + texture(pic, uv + v / 6.).rgb), B = A * .5 + .25 * (texture(pic, uv - v * .5).rgb + texture(pic, uv + v * .5).rgb); float q = g(B); o = vec4(q < lo || q > hi ? A : B, 1.); }`;

  // size: squares along a side. cut: how many are missing at each corner, both ways
  function create(canvas, { size: SIDE = 8, cut: CUT = 0 } = {}) {
    const HALFB = SIDE / 2, BIG = (HALFB + .7) / 4.7, DEFS = `\n#define BOARD_N ${SIDE}\n#define BOARD_CUT ${CUT.toFixed(1)}\n#define BOARD_BIG ${BIG.toFixed(4)}\n`;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw Error('This browser cannot show 3D pictures.');
    const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s.replace('\n', DEFS)); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 'n'); gl.bindAttribLocation(p, 2, 't'); gl.bindAttribLocation(p, 3, 'b'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
    if (!gl.getExtension('EXT_color_buffer_float')) gl.getExtension('EXT_color_buffer_half_float');
    const geo = prog(VS, GEOMETRY), deep = prog(VS, `#version 300 es\nprecision mediump float; in vec3 W, N, L, T; void main(){}`), glass = prog(VS, MIRROR), lit = prog(FULL, LIGHTING), flat3 = prog(VS, FLAT), smooth = prog(FULL, SMOOTH), empty = gl.createVertexArray();
    const upload = (m, old) => { const g = old || { vao: gl.createVertexArray(), a: gl.createBuffer(), b: gl.createBuffer(), c: gl.createBuffer(), d: gl.createBuffer() }; gl.bindVertexArray(g.vao); [[g.a, m.p], [g.b, m.n], [g.c, m.t], [g.d, m.b]].forEach(([b, d], i) => { if (!d) return; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), old ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0); }); g.n = m.p.length / 3; return g; };
    const MESH = [], ROUGH = [], STAND = []; for (const k of [1, 2, 3, 5, 6]) { MESH[k] = upload(Figures.build(k)); ROUGH[k] = upload(Figures.build(k, 0)); STAND[k] = Figures.palette(k); }      // rough ones for shadows and reflections
    const WOOD = [], WOOD2 = []; for (let k = 1; k < 7; k++) { WOOD[k] = upload(Wooden.build(k, 1)); WOOD2[k] = upload(Wooden.build(k, 0)); }
    MESH[4] = ROUGH[4] = upload(castle()); const FRAME = upload(frame()), LIMB = upload(limb()), DART = upload(dart()), CORD = upload(cord()), PEBBLE = upload(pebble());
    const puffMesh = upload({ p: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], n: new Array(18).fill(0), t: [-1, -1, 1, 1, -1, 1, 1, 1, 1, -1, -1, 1, 1, 1, 1, -1, 1, 1] });
    // the photographed rock and planks: colour, normal and roughness, two layers each
    const skin = gl.createTexture(); let ready = 0; gl.bindTexture(gl.TEXTURE_2D_ARRAY, skin); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 12, gl.RGBA8, 2048, 2048, 6); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); { const x = gl.getExtension('EXT_texture_filter_anisotropic'); if (x) gl.texParameterf(gl.TEXTURE_2D_ARRAY, x.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
    Promise.all(['diff', 'nor_gl', 'arm'].flatMap((m, i) => ['castle_wall_slates', 'medieval_wood'].map(async (n, j) => { const b = await (await fetch(`textures/${n}_${m}_2k.jpg`)).blob(), p = await createImageBitmap(b, { imageOrientation: 'flipY', colorSpaceConversion: 'none' }); gl.bindTexture(gl.TEXTURE_2D_ARRAY, skin); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i * 2 + j, 2048, 2048, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); p.close(); }))).then(() => { gl.bindTexture(gl.TEXTURE_2D_ARRAY, skin); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); ready = 1; ask(); }).catch(() => {});
    const E = HALFB + .7, E2 = E - CUT, D = .42, flat = (y, ...R) => { const m = shape(), U = [0, 1, 0]; for (const [x, z, X, Z] of R) { tri(m, [x, y, z], [x, y, Z], [X, y, Z], U, U, U); tri(m, [x, y, z], [X, y, Z], [X, y, z], U, U, U); } return m; };
    const top = upload(CUT ? flat(0, [-E2, -E, E2, E], [-E, -E2, -E2, E2], [E2, -E2, E, E2]) : flat(0, [-E, -E, E, E])), felt = upload(flat(-D, [-60, -60, 60, 60])), sides = shape();
    { const C = CUT ? [[-E2, E], [E2, E], [E2, E2], [E, E2], [E, -E2], [E2, -E2], [E2, -E], [-E2, -E], [-E2, -E2], [-E, -E2], [-E, E2], [-E2, E2]] : [[-E, E], [E, E], [E, -E], [-E, -E]];
      C.forEach(([x, z], i) => { const [X, Z] = C[(i + 1) % C.length], N = norm([z - Z, 0, X - x]); tri(sides, [x, 0, z], [x, -D, z], [X, -D, Z], N, N, N); tri(sides, [x, 0, z], [X, -D, Z], [X, 0, Z], N, N, N); }); }
    const side = upload(sides); let arrowMesh = upload(shape());
    // letters and numbers on the frame
    const tex = gl.createTexture(); { const c = document.createElement('canvas'), S = c.width = c.height = 1024, x = c.getContext('2d'), k = S / 9.4; x.font = `600 ${.3 * k}px Georgia, serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; const put = (s, a, b, turn) => { x.save(); x.translate((a + E) * k, (b + E) * k); if (turn) x.rotate(Math.PI); x.fillText(s, 0, 0); x.restore(); }; if (SIDE === 8) for (let i = 0; i < 8; i++) { put('ABCDEFGH'[i], i - 3.5, 4.38); put('ABCDEFGH'[i], i - 3.5, -4.38, 1); put(8 - i, -4.38, i - 3.5); put(8 - i, 4.38, i - 3.5, 1); }
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    const dots = gl.createTexture(); { const R = new Uint8Array(65536), D2 = new Uint8Array(131072); for (let i = 0; i < 65536; i++) R[i] = Math.random() * 256; for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { D2[(y * 256 + x) * 2] = R[y * 256 + x]; D2[(y * 256 + x) * 2 + 1] = R[((y + 17) & 255) * 256 + ((x + 37) & 255)]; }
      gl.bindTexture(gl.TEXTURE_2D, dots); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 256, 256, 0, gl.RG, gl.UNSIGNED_BYTE, D2); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); }
    // four lamps: a warm one, the window, one behind for bright edges, one in front. Each has its own shadow map.
    const LAMPS = [{ p: [-5.2, 12.5, 2.6], c: [1.3, 1.1, .82] }, { p: [9, 10, -3.5], c: [.26, .33, .46] }, { p: [-6, 7.5, -10], c: [.5, .4, .28] }, { p: [4.5, 9.5, 11], c: [.27, .24, .2] }]; for (const l of LAMPS) l.p = l.p.map(v => v * BIG);
    const SM = 2048, sh = gl.createTexture(), fb = LAMPS.map(() => gl.createFramebuffer()); gl.bindTexture(gl.TEXTURE_2D_ARRAY, sh); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, SM, SM, 4);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    LAMPS.forEach((l, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb[i]); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, sh, 0, i); gl.drawBuffers([gl.NONE]); const d = Math.hypot(...l.p); l.d = norm(l.p.map(x => -x)); l.fov = 2 * Math.atan(9.2 * BIG / d); l.VP = mul(persp(l.fov, 1, d - 7.5 * BIG, d + 16 * BIG), look(l.p, [0, 0, 0])); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // the pictures drawn on the way to the screen
    const target = (list, depth) => { const f = gl.createFramebuffer(), o = { f, w: 0, h: 0, tex: [], list, depth }; return o; };
    const setTex = (t, fmt, w, h) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h); const q = fmt === gl.DEPTH_COMPONENT24 ? gl.NEAREST : gl.LINEAR; for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, q); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return x; };
    function fitTarget(o, w, h, depth) { if (o.w === w && o.h === h) return; for (const x of o.tex) gl.deleteTexture(x); if (o.z && o.own) gl.deleteTexture(o.z); o.w = w; o.h = h; o.tex = o.list.map(f => setTex(o, f, w, h)); o.own = !depth; o.z = depth || setTex(o, gl.DEPTH_COMPONENT24, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, o.f); o.tex.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0)); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, o.z, 0); gl.drawBuffers(o.tex.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('This graphics card cannot draw the set.'); }
    const G = target([gl.RGBA8, gl.RGB10_A2, gl.RGBA8]), MIR = target([gl.RGBA8]), LIT = { ...target([gl.RGBA8]) }, OVER = { f: gl.createFramebuffer() };

    // dress: for each team the colours of the clothes and of the trim, then if wanted: 0 bright steel, 1 dark, 2 all stone; the castle's tint; the wood of the wooden set
    // cine: { k, eye, at } takes the camera from the player's view (k = 0) to a view of its own (k = 1)
    // wooden: true shows the classic turned pieces instead of the living ones
    // figure: how big the living pieces are beside the rooks. Past ROOMY the board grows instead: seen from the squares, everything on it gets smaller.
    const ROOMY = 1.3, sizeOf = k => S.wooden ? 1 : (k === 4 ? 1 : S.figure) / Math.max(1, S.figure / ROOMY);
    const S = { sizeOf, figure: 1.25, wooden: false, top: 0, bottom: 0, pieces: [], dress: [[[.6, .54, .41], [.025, .085, .36]], [[.2, .012, .016], [.022, .019, .026]]], fallen: [], scorch: [], flame: null, bolts: [], bits: [], puffs: [], cine: null, marks: new Float32Array(SIDE * SIDE), arrows: [], yaw: 0, pitch: 1.08, zoom: 1 };
    let eye = [0, 1, 1], look_ = [0, .1, 0], VP = null, SHIFT = 0, CW = 1, CH = 1, queued = false, before = 0, slow = 14, sharp = 1, rest = 0, seen = '';
    const FOV = .56;
    function camera() {
      const asp = CW / CH, free = Math.max(.3, 1 - (S.top + S.bottom) / CH), dist = S.zoom * 5.55 * BIG / (Math.tan(FOV / 2) * Math.min(asp, 1.22 * free)), t = [0, .1, 0];
      eye = [t[0] + dist * Math.cos(S.pitch) * Math.sin(S.yaw), t[1] + dist * Math.sin(S.pitch), t[2] + dist * Math.cos(S.pitch) * Math.cos(S.yaw)]; look_ = t;
      if (S.cine) { const { k } = S.cine, wide = Math.max(1, .95 / Math.min(asp, 1)), e = S.cine.at.map((a, i) => a + (S.cine.eye[i] - a) * wide); eye = eye.map((a, i) => a + (e[i] - a) * k); look_ = t.map((a, i) => a + (S.cine.at[i] - a) * k); }
      SHIFT = (S.bottom - S.top) / CH; const P = persp(FOV, asp, .25, 70 * BIG); P[9] = -SHIFT; VP = mul(P, look(eye, look_));
    }
    // where a piece stands: tip lets it fall over the edge of its foot, towards dir
    function body(o) { const s = (o.scale || 1) * sizeOf(o.v & 7); let m = mul(move(o.x, o.y, o.z), mul(rotY(o.face ?? (o.rot || 0)), size(s, s, s))); if (o.tip) { const [dx, dz] = o.tip.dir, r = WIDE[o.v & 7] * .9 * s, px = o.x + dx * r, pz = o.z + dz * r; m = chain(move(px, o.y, pz), turnAbout([dz, 0, -dx], o.tip.a), move(-px, -o.y, -pz), m); } return m; }
    // the moving parts of the ballista. aimed: { yaw, up, pull (1 cocked, 0 let go), bolt }
    const REST = { yaw: 0, up: 0, pull: 1, bolt: 1 };
    function engine(o, M) {
      const q = o.aim || REST, F = chain(M, move(0, PIVOT, 0), rotY(q.yaw), rotX(-q.up)), a = .28 - .98 * q.pull, list = [[FRAME, F]], tip = s => [s * (HALF + Math.cos(a) * ARM * .97), .036, .17 + Math.sin(a) * ARM * .97], nock = [0, .036, Math.min(.17 + Math.sin(a) * ARM, .17) - .13 * q.pull - (q.pull > 0 ? .02 : 0)];
      for (const s of [-1, 1]) { list.push([LIMB, chain(F, move(s * HALF, 0, .17), rotY(s > 0 ? -a : Math.PI + a))]); const p = tip(s).map((x, i) => i === 1 ? .012 : x), n = [nock[0], .032, nock[2]], d = sub(n, p); list.push([CORD, chain(F, move(...p), aim(d), size(.0032, .0032, Math.hypot(...d)))]); }
      if (q.bolt) list.push([DART, chain(F, move(0, .034, nock[2] + .172))]);
      return list;
    }
    const LIGHT = [.74, .5, .25], BROWN = [.075, .034, .024], PALE = [1.5, 1.3, 1.0], SOOT = [.3, .25, .27];
    const draw = g => { gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLES, 0, g.n); };
    const I = move(0, 0, 0), FLIP = size(1, -1, 1);
    // where a joint is now: its matrix, or the place of a point given from the joint in the figure's own size
    const joint = (o, name) => Figures.BONES[(o.v & 7) === 2 ? 'rider' : 'man'].id[name];
    function bone(o, name) { const k = o.v & 7; if (k === 4) return body(o); const i = joint(o, name) * 16; return mul(body(o), (o.pose || STAND[k]).subarray(i, i + 16)); }
    const point = (o, name, d = [0, 0, 0]) => at(bone(o, name), Figures.BONES[(o.v & 7) === 2 ? 'rider' : 'man'].place[joint(o, name)].map((x, i) => x + d[i]));
    // everything that stands on the table, as [mesh, place, kind, tint, seed, glow]
    function things() {
      const L = [];
      for (const o of [...S.pieces, ...S.fallen]) {
        if (o.burn >= 1 || o.fade >= 1) continue;
        const M = body(o), k = o.v & 7, team = o.v >> 3, d = S.dress[team], black = team > 0, glow = o.glow || 0, more = { team, burn: o.burn || 0, fade: o.fade || 0, key: (o.poseKey || '') + (o.fade > .5) };
        if (S.wooden) L.push([WOOD[k], M, 0, d[4] || (black ? BROWN : LIGHT), (o.id % 32) + 1, glow, WOOD2[k], more]);
        else if (k === 4) { const t = d[3] || (black ? SOOT : PALE); L.push([MESH[4], M, 4, t, o.id, glow, null, more]); for (const [g, m] of engine(o, M)) L.push([g, m, 4, t, o.id, glow, null, more]); }
        else L.push([MESH[k], M, 5, [d[2] ?? (black ? 1 : 0), 0, 0], (o.id % 32) + 1, glow, ROUGH[k], { ...more, pose: o.pose || STAND[k] }]);
        if (o.pin) L.push([DART, mul(bone(o, 'chest'), o.pin), 4, PALE, 1, 0, null, more]);
      }
      for (const b of S.bolts) L.push([DART, chain(move(...b.p), aim(b.d)), 4, PALE, 1, 0]);
      for (const b of S.bits) L.push([PEBBLE, chain(move(...b.p), turnAbout(b.axis, b.a), size(b.s, b.s, b.s)), 4, b.tint, b.seed, 0]);
      return L;
    }
    const bind = (n, kind, t) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(kind, t); };
    function render(still) {
      queued = false; const now = performance.now(), gap = now - before; before = now; still = still === true;
      if (gap < 120) { slow = slow * .85 + gap * .15; if (slow > 26 && sharp > .6) { sharp *= .82; slow = 14; } }
      clearTimeout(rest); if (!still) rest = setTimeout(() => render(true), 180);      // nothing moves any more: one picture with extra fine dots
      const dpr = Math.min(devicePixelRatio || 1, 1.5), r = still ? Math.max(dpr, 1.6) : dpr * sharp, w = Math.max(1, Math.round(canvas.clientWidth * r)), h = Math.max(1, Math.round(canvas.clientHeight * r));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      CW = canvas.clientWidth || 1; CH = canvas.clientHeight || 1; camera();
      fitTarget(G, w, h); fitTarget(MIR, Math.max(1, w >> 1), Math.max(1, h >> 1)); fitTarget(LIT, w, h, G.z);
      if (LIT.z !== G.z || OVER.w !== w || OVER.h !== h) { OVER.w = w; OVER.h = h; LIT.z = G.z; gl.bindFramebuffer(gl.FRAMEBUFFER, OVER.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, LIT.tex[0], 0); gl.bindFramebuffer(gl.FRAMEBUFFER, LIT.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, G.z, 0); }
      const L = things(); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
      // 1. shadows, only when something moved
      let key = S.wooden ? 'w' : ''; for (const [, M, , , s, , , q] of L) key += (q ? q.key : '') + M[12].toFixed(3) + M[13].toFixed(3) + M[14].toFixed(3) + M[0].toFixed(3) + M[5].toFixed(3) + M[9].toFixed(3) + s;
      if (key !== seen) { seen = key; gl.useProgram(deep.p); gl.viewport(0, 0, SM, SM); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.2, 2); LAMPS.forEach((l, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb[i]); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(deep.u.VP, false, l.VP); for (const [g, M, , , , , low, q] of L) { if (q && q.fade > .5) continue; gl.uniformMatrix4fv(deep.u.M, false, M); gl.uniform1f(deep.u.skinned, q && q.pose ? 1 : 0); if (q && q.pose) gl.uniformMatrix4fv(deep.u.bones, false, q.pose); draw(low || g); } gl.uniform1f(deep.u.skinned, 0); gl.uniformMatrix4fv(deep.u.M, false, I); draw(top); draw(side); }); gl.disable(gl.POLYGON_OFFSET_FILL); }
      bind(0, gl.TEXTURE_2D, tex); bind(1, gl.TEXTURE_2D, dots); bind(2, gl.TEXTURE_2D_ARRAY, skin);
      const begin = p => { const u = p.u; gl.useProgram(p.p); gl.uniformMatrix4fv(u.VP, false, VP); gl.uniform3fv(u.eye, eye); gl.uniform1i(u.labels, 0); gl.uniform1i(u.dots, 1); gl.uniform1i(u.skin, 2); gl.uniform1f(u.ready, ready); if (u.mark) gl.uniform1fv(u.mark, S.marks); gl.uniform1f(u.clock, now / 1000 % 1000); gl.uniform4fv(u.scorch, [0, 1, 2, 3].flatMap(i => { const q = S.scorch[i]; return q ? [q.x, q.z, q.a, q.heat] : [0, 0, 0, 0]; })); return u; };
      const put = (u, [g, M, kind, tint, seed, glow, low, q], flip) => { if (kind === 5) { const d = S.dress[q.team]; gl.uniform3fv(u.cloth, d[0]); gl.uniform3fv(u.trim, d[1]); } gl.uniform1f(u.burn, q ? q.burn : 0); gl.uniform1f(u.fade, q ? q.fade : 0); gl.uniform1f(u.skinned, q && q.pose ? 1 : 0); if (q && q.pose) gl.uniformMatrix4fv(u.bones, false, q.pose); gl.uniform1i(u.kind, kind); gl.uniform3fv(u.tint, tint); gl.uniform1f(u.seed, seed); gl.uniform1f(u.glow, glow); gl.uniformMatrix4fv(u.M, false, flip ? mul(FLIP, M) : M); draw(flip && low ? low : g); };
      // 2. the pieces upside down, seen in the polish
      gl.bindFramebuffer(gl.FRAMEBUFFER, MIR.f); gl.viewport(0, 0, MIR.w, MIR.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      { const u = begin(glass); gl.uniform3fv(u.lamp, LAMPS[0].p); gl.uniform3fv(u.lampColor, LAMPS[0].c); for (const q of L) if (Math.abs(q[1][12]) < E && Math.abs(q[1][14]) < E && q[1][13] > -.1) put(u, q, true); }
      // 3. what every dot of the picture is made of
      gl.bindFramebuffer(gl.FRAMEBUFFER, G.f); gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      { const u = begin(geo); for (const q of L) put(u, q); put(u, [top, I, 1, LIGHT, 1, 0]); put(u, [side, I, 2, LIGHT, 1, 0]); put(u, [felt, I, 2, LIGHT, 0, 0]); }
      // 4. the light of the four lamps on it
      gl.bindFramebuffer(gl.FRAMEBUFFER, OVER.f); gl.disable(gl.DEPTH_TEST); gl.useProgram(lit.p); { const u = lit.u; G.tex.forEach((t, i) => { bind(i, gl.TEXTURE_2D, t); gl.uniform1i(u['g' + i], i); }); bind(3, gl.TEXTURE_2D, G.z); gl.uniform1i(u.depth, 3); bind(4, gl.TEXTURE_2D, MIR.tex[0]); gl.uniform1i(u.mirror, 4); bind(5, gl.TEXTURE_2D_ARRAY, sh); gl.uniform1i(u.shadow, 5);
        gl.uniformMatrix4fv(u.back, false, inverse(VP)); gl.uniform3fv(u.eye, eye); gl.uniform4fv(u.flame, S.flame || [0, 0, 0, 0]); gl.uniform2f(u.dot1, 1 / w, 1 / h); gl.uniform2f(u.cone, Math.cos(.6), Math.cos(.46)); gl.uniformMatrix4fv(u.LP, false, LAMPS.flatMap(l => [...l.VP])); gl.uniform3fv(u.lamp, LAMPS.flatMap(l => l.p)); gl.uniform3fv(u.aimed, LAMPS.flatMap(l => l.d)); gl.uniform3fv(u.color, LAMPS.flatMap(l => l.c)); }
      gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); bind(3, gl.TEXTURE_2D, null);
      // 5. arrows and dust on top
      if (S.arrows.length || S.puffs.length) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, LIT.f); gl.useProgram(flat3.p); const u = flat3.u; gl.uniformMatrix4fv(u.VP, false, VP); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.uniformMatrix4fv(u.M, false, I);
        for (const a of S.arrows) { arrowMesh = upload(arrow(a), arrowMesh); gl.disable(gl.DEPTH_TEST); gl.uniform4f(u.paint, ...a.color, .3); draw(arrowMesh); gl.enable(gl.DEPTH_TEST); gl.uniform4f(u.paint, ...a.color, .75); draw(arrowMesh); }
        gl.enable(gl.DEPTH_TEST); const z = norm(sub(eye, look_)), x = norm(cross([0, 1, 0], z)), y = cross(z, x); for (const p of S.puffs) { gl.blendFunc(gl.SRC_ALPHA, p.fire ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); gl.uniform4f(u.paint, ...p.color, p.a); gl.uniformMatrix4fv(u.M, false, new Float32Array([...x.map(v => v * p.r), 0, ...y.map(v => v * p.r), 0, ...z, 0, ...p.p, 1])); draw(puffMesh); }
        gl.depthMask(true); gl.disable(gl.BLEND);
      }
      // 6. smooth edges, and out
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.viewport(0, 0, w, h); gl.useProgram(smooth.p); bind(0, gl.TEXTURE_2D, LIT.tex[0]); gl.uniform1i(smooth.u.pic, 0); gl.uniform2f(smooth.u.dot1, 1 / w, 1 / h); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function arrow({ from, to }) {
      const m = shape(), a = spot(from), b = spot(to), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], P = (t, w) => [a[0] + d[0] * t - d[1] * w, .03, a[1] + d[1] * t + d[0] * w], U = [0, 1, 0], e = l - .12, k = e - .42;
      tri(m, P(.3, -.09), P(k, -.09), P(k, .09), U, U, U); tri(m, P(.3, -.09), P(k, .09), P(.3, .09), U, U, U); tri(m, P(k, -.27), P(e, 0), P(k, .27), U, U, U); return m;
    }
    const spot = s => [s % SIDE - HALFB + .5, Math.floor(s / SIDE) - HALFB + .5];
    // the line of sight through a point of the picture
    function ray(px, py) { const f = norm(sub(look_, eye)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), t = Math.tan(FOV / 2), x = (px / CW * 2 - 1) * t * CW / CH, y = (1 - py / CH * 2 - SHIFT) * t; return norm([0, 1, 2].map(i => f[i] + r[i] * x + u[i] * y)); }
    function ground(px, py, y = 0) { const d = ray(px, py); if (d[1] > -.01) return null; const t = (y - eye[1]) / d[1]; return [eye[0] + d[0] * t, eye[2] + d[2] * t]; }
    const square = p => p && Math.max(Math.abs(p[0]), Math.abs(p[1])) < HALFB && Math.min(Math.abs(p[0]), Math.abs(p[1])) < HALFB - CUT ? Math.floor(p[0] + HALFB) + Math.floor(p[1] + HALFB) * SIDE : -1;
    // the nearest piece under a point: each piece counts as an upright cylinder, a little slimmer at the top
    function pick(px, py) {
      const d = ray(px, py); let best = null, far = 1e9;
      for (const o of S.pieces) { const k = o.v & 7, big = (o.scale || 1) * sizeOf(k), H = (S.wooden ? Wooden.TALL : TALL)[k] * big; for (let i = 0; i <= 12; i += .5) { const y = o.y + H * i / 12, t = (y - eye[1]) / d[1], R = (S.wooden ? Wooden.reach(k, i) : k === 4 ? .34 : WIDE[k] * (i > 9 ? .7 : 1)) * big; if (t > 0 && t < far && Math.hypot(eye[0] + d[0] * t - o.x, eye[2] + d[2] * t - o.z) < R) { far = t; best = o; } } }
      return best;
    }
    const ask = () => { if (!queued) { queued = true; requestAnimationFrame(render); } };
    new ResizeObserver(ask).observe(canvas);
    return Object.assign(S, { gl, tools: { inverse, mul, at, chain, norm, sub, body, aim, PIVOT, TALL, bone, point }, quality: () => sharp, draw: ask, now: () => render(), pick, ground, square, spot, screen(x, y, z) { const v = [0, 1, 2, 3].map(r => VP[r] * x + VP[4 + r] * y + VP[8 + r] * z + VP[12 + r]); return [(v[0] / v[3] + 1) / 2 * CW, (1 - v[1] / v[3]) / 2 * CH]; } });
  }
  return { create, kit: { mul, sub, dot, cross, norm, move, size, rotX, rotY, turnAbout, chain, at, tri3, quad3, block, round, rich, shape, tri, lathe } };
})();
