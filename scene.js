// The 3D board and pieces, drawn with plain WebGL2. Nothing is drawn unless something changed.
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

  const VS = `#version 300 es
in vec3 p; in vec3 n; uniform mat4 VP, M; out vec3 W, N, L;
void main(){ L = p; vec4 w = M * vec4(p, 1.); W = w.xyz; N = mat3(M) * n; gl_Position = VP * w; }`;
  const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 W, N, L; out vec4 o;
uniform int kind; uniform vec3 eye, tint, sun; uniform float seed, mirror, glow, alpha; uniform mat4 SVP; uniform sampler2DShadow shadow; uniform sampler2D labels, dots; uniform float mark[64];
// smooth noise from one look into a small picture of random dots, instead of working it out each time
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 q = textureLod(dots, (i.xy + vec2(37., 17.) * i.z + f.xy + .5) / 256., 0.).rg; return mix(q.r, q.g, f.z); }
float fbm(vec3 p){ return vn(p) * .55 + vn(p * 2.1) * .3 + vn(p * 4.3) * .15; }
// wood: long streaks along x plus fine pores
vec3 wood(vec3 p, vec3 a, vec3 b){ float w = fbm(vec3(p.x * .7, p.y * 3., p.z * 3.)); float g = .5 + .5 * sin((p.z * 9. + p.y * 7. + w * 9.)); float f = fbm(vec3(p.x * 4., p.y * 60., p.z * 60.)); return mix(a, b, g * .55 + w * .35) * (.86 + .26 * f); }
float lit(vec3 w, vec3 n){ vec4 q = SVP * vec4(w + n * .03, 1.); vec3 c = q.xyz / q.w * .5 + .5; if (c.x < 0. || c.y < 0. || c.x > 1. || c.y > 1.) return 1.; float s = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture(shadow, vec3(c.xy + vec2(x, y) * .0013, c.z - .0012)); return s / 9.; }
// a soft pretend room: warm floor, dim walls, a bright window and a lamp
vec3 room(vec3 d){ vec3 c = mix(vec3(.05,.045,.04), vec3(.16,.17,.19), smoothstep(-.3, .9, d.y)); float win = smoothstep(.2,.3,d.y) * smoothstep(.85,.75,d.y) * smoothstep(-.95,-.8,d.x) * smoothstep(-.1,-.3,d.x) * (1. - .8 * smoothstep(.03,.015,abs(d.x + .52))); c += vec3(1.5,1.6,1.75) * win; c += vec3(2.4,2.,1.5) * smoothstep(.93, .985, dot(d, normalize(vec3(.45,.8,.4)))); return c; }
void main(){
  vec3 V = normalize(eye - W), n = normalize(N); if (dot(n, V) < 0.) n = -n;
  if (kind == 3) { o = vec4(tint, alpha); return; }
  vec3 base; float gloss = 1., rough = 60., a = 1.;
  if (kind == 0) { vec3 q = L + seed * 3.7; base = mirror > 0. ? tint * .8 : wood(q.yxz * vec3(1., 1.3, 1.3), tint, tint * vec3(.72,.62,.5)); base *= .72 + .28 * smoothstep(0., .5, L.y); }
  else if (kind == 1) {
    vec2 b = W.xz + 4.; vec2 s = floor(b);
    if (b.x > 0. && b.y > 0. && b.x < 8. && b.y < 8.) {
      bool dark = mod(s.x + s.y, 2.) > .5; float id = s.x + s.y * 8.; vec3 q = vec3(W.x, id * 1.7, W.z + id * 2.3); if (mod(s.x * 3. + s.y * 5., 4.) < 2.) q.xz = vec2(W.x + id, W.z);
      base = dark ? wood(q, vec3(.21,.095,.045), vec3(.11,.045,.022)) : wood(q, vec3(.56,.35,.17), vec3(.42,.24,.105));
      float m = mark[int(id)]; vec2 f = fract(b) - .5; float r = length(f), e = max(abs(f.x), abs(f.y));
      if (m == 1.) base = mix(base, vec3(.62,.5,.06), .5);
      if (m == 2.) base = mix(base, vec3(.12,.5,.2), .62);
      if (m == 5.) base = mix(base, vec3(.75,.04,.03), .75 * smoothstep(.75, .1, r));
      if (m == 3.) base = mix(base, vec3(.1,.55,.22), .9 * smoothstep(.16, .135, r));
      if (m == 4.) base = mix(base, vec3(.1,.55,.22), .9 * smoothstep(.40, .42, r) * smoothstep(.49, .47, r));
      if (m == 6.) base = mix(base, vec3(.1,.7,.3), .75);
      base *= .75 + .25 * smoothstep(.5, .488, e);
    } else { base = wood(W * vec3(.8,1.,.8), vec3(.17,.07,.033), vec3(.075,.03,.016)); vec2 d = abs(W.xz); float in1 = max(d.x, d.y); base = mix(base, vec3(.62,.42,.18), smoothstep(.022, .012, abs(in1 - 4.07)));
      vec4 t = texture(labels, (W.xz + 4.7) / 9.4); base = mix(base, vec3(.85,.66,.36), t.a); }
    a = .86; gloss = .9;
  } else {
    if (seed > 0.) { base = wood(W * vec3(.8,2.,.8), vec3(.17,.07,.033), vec3(.075,.03,.016)); }                                    // sides of the board
    else { float f = fbm(vec3(W.xz * 38., 1.)); base = vec3(.006,.030,.021) * (.7 + .6 * f) ; gloss = .04; rough = 6.; }               // felt on the table
  }
  float nl = max(dot(n, sun), 0.), s = mirror > 0. ? 1. : lit(W, n);
  vec3 H = normalize(sun + V), R = reflect(-V, n); float fr = .04 + .96 * pow(1. - max(dot(n, V), 0.), 5.);
  vec3 amb = mix(vec3(.20,.17,.14), vec3(.42,.45,.5), n.y * .5 + .5);
  if (kind != 0) amb *= .55 + .45 * s;
  vec3 c = base * (amb + vec3(2.0,1.82,1.55) * nl * s) + gloss * (fr * room(R) * 1.1 + vec3(1.,.93,.82) * pow(max(dot(n, H), 0.), rough) * .55 * s * step(.001, nl));
  c += glow * vec3(.05,.35,.12);
  if (kind == 2 && seed == 0.) { float r = length(W.xz); c *= mix(1., .12, smoothstep(5., 17., r)); }
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  o = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), a);
}`;

  function create(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw Error('This browser cannot show 3D pictures.');
    const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 'n'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
    const main = prog(VS, FS), deep = prog(VS, `#version 300 es\nprecision mediump float; in vec3 W, N, L; void main(){}`);
    const upload = (m, old) => { const g = old || { vao: gl.createVertexArray(), a: gl.createBuffer(), b: gl.createBuffer() }; gl.bindVertexArray(g.vao); [[g.a, m.p], [g.b, m.n]].forEach(([b, d], i) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), old ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0); }); g.n = m.p.length / 3; return g; };
    const MESH = [null], ROUGH = [null]; for (let k = 1; k < 7; k++) { turns = 40; MESH[k] = upload(make[k]()); turns = 16; ROUGH[k] = upload(make[k]()); }      // rough ones for shadows and reflections
    const E = 4.7, D = .42, flat = (y, s) => { const m = shape(), U = [0, 1, 0]; tri(m, [-s, y, -s], [-s, y, s], [s, y, s], U, U, U); tri(m, [-s, y, -s], [s, y, s], [s, y, -s], U, U, U); return m; };
    const top = upload(flat(0, E)), felt = upload(flat(-D, 40)), sides = shape();
    for (const [x, z] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const N = [x, 0, z], P = (t, y) => x ? [x * E, y, t] : [t, y, z * E]; tri(sides, P(-E, 0), P(-E, -D), P(E, -D), N, N, N); tri(sides, P(-E, 0), P(E, -D), P(E, 0), N, N, N); }
    const side = upload(sides); let arrowMesh = upload(shape());
    // letters and numbers on the frame
    const tex = gl.createTexture(); { const c = document.createElement('canvas'), S = c.width = c.height = 1024, x = c.getContext('2d'), k = S / 9.4; x.font = `600 ${.3 * k}px Georgia, serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; const put = (s, a, b, turn) => { x.save(); x.translate((a + E) * k, (b + E) * k); if (turn) x.rotate(Math.PI); x.fillText(s, 0, 0); x.restore(); }; for (let i = 0; i < 8; i++) { put('ABCDEFGH'[i], i - 3.5, 4.38); put('ABCDEFGH'[i], i - 3.5, -4.38, 1); put(8 - i, -4.38, i - 3.5); put(8 - i, 4.38, i - 3.5, 1); }
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    const dots = gl.createTexture(); { const R = new Uint8Array(65536), D2 = new Uint8Array(131072); for (let i = 0; i < 65536; i++) R[i] = Math.random() * 256; for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { D2[(y * 256 + x) * 2] = R[y * 256 + x]; D2[(y * 256 + x) * 2 + 1] = R[((y + 17) & 255) * 256 + ((x + 37) & 255)]; }
      gl.bindTexture(gl.TEXTURE_2D, dots); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 256, 256, 0, gl.RG, gl.UNSIGNED_BYTE, D2); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); }
    // shadow map
    const SM = 2048, sh = gl.createTexture(), fb = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, sh); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sh, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const SUN = norm([-.5, 1, .22]), SVP = mul(ortho(8, 1, 30), look(SUN.map(x => x * 15), [0, 0, 0]));

    const S = { top: 0, bottom: 0, pieces: [], marks: new Float32Array(64), arrows: [], yaw: 0, pitch: 1.08, zoom: 1 };
    let eye = [0, 1, 1], VP = null, SHIFT = 0, CW = 1, CH = 1, queued = false, before = 0, slow = 14, sharp = 1, rest = 0;
    const FOV = .56;
    function camera() {
      const asp = CW / CH, free = Math.max(.3, 1 - (S.top + S.bottom) / CH), dist = S.zoom * 5.55 / (Math.tan(FOV / 2) * Math.min(asp, 1.22 * free)), t = [0, .1, 0];
      eye = [t[0] + dist * Math.cos(S.pitch) * Math.sin(S.yaw), t[1] + dist * Math.sin(S.pitch), t[2] + dist * Math.cos(S.pitch) * Math.cos(S.yaw)];
      SHIFT = (S.bottom - S.top) / CH; const P = persp(FOV, asp, 1, 90); P[9] = -SHIFT; VP = mul(P, look(eye, t));
    }
    const mat = (o, flip) => { const s = o.scale || 1, c = Math.cos(o.rot || 0) * s, i = Math.sin(o.rot || 0) * s, f = flip ? -1 : 1; return new Float32Array([c, 0, -i, 0, 0, s * f, 0, 0, i, 0, c, 0, o.x, o.y * f, o.z, 1]); };
    const LIGHT = [.74, .5, .25], DARK = [.075, .034, .024];
    const draw = g => { gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLES, 0, g.n); };
    const I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    function render(still) {
      queued = false; const now = performance.now(), gap = now - before; before = now;
      if (gap < 120) { slow = slow * .85 + gap * .15; if (slow > 26 && sharp > .6) { sharp *= .82; slow = 14; } }
      clearTimeout(rest); if (still !== true && sharp < 1) rest = setTimeout(() => render(true), 180);      // nothing moves any more: one sharp picture
      const r = Math.min(devicePixelRatio || 1, 1.5) * (still === true ? 1 : sharp), w = Math.max(1, Math.round(canvas.clientWidth * r)), h = Math.max(1, Math.round(canvas.clientHeight * r));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      CW = canvas.clientWidth || 1; CH = canvas.clientHeight || 1; camera();
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, SM, SM); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(deep.p); gl.uniformMatrix4fv(deep.u.VP, false, SVP);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
      for (const o of S.pieces) { gl.uniformMatrix4fv(deep.u.M, false, mat(o)); draw(ROUGH[o.v & 7]); }
      gl.uniformMatrix4fv(deep.u.M, false, I); draw(top); gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clearColor(.03, .04, .035, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const u = main.u; gl.useProgram(main.p); gl.uniformMatrix4fv(u.VP, false, VP); gl.uniformMatrix4fv(u.SVP, false, SVP); gl.uniform3fv(u.eye, eye); gl.uniform3fv(u.sun, SUN); gl.uniform1fv(u.mark, S.marks); gl.uniform1f(u.alpha, 1);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sh); gl.uniform1i(u.shadow, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u.labels, 1); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, dots); gl.uniform1i(u.dots, 2);
      const piece = (o, flip) => { gl.uniform3fv(u.tint, o.v > 8 ? DARK : LIGHT); gl.uniform1f(u.seed, (o.id % 32) + 1); gl.uniform1f(u.glow, o.glow || 0); gl.uniformMatrix4fv(u.M, false, mat(o, flip)); draw((flip ? ROUGH : MESH)[o.v & 7]); };
      gl.uniform1i(u.kind, 0); gl.uniform1f(u.mirror, 1); for (const o of S.pieces) if (Math.abs(o.x) < E && Math.abs(o.z) < E) piece(o, true);      // reflections in the polish
      gl.uniform1f(u.mirror, 0); gl.uniform1f(u.glow, 0); gl.uniformMatrix4fv(u.M, false, I);
      gl.uniform1i(u.kind, 1); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); draw(top); gl.disable(gl.BLEND);
      gl.uniform1i(u.kind, 2); gl.uniform1f(u.seed, 1); draw(side); gl.uniform1f(u.seed, 0); draw(felt);
      gl.uniform1i(u.kind, 0); for (const o of S.pieces) piece(o);
      if (S.arrows.length) {
        gl.uniform1f(u.glow, 0); gl.uniformMatrix4fv(u.M, false, I); gl.uniform1i(u.kind, 3); gl.enable(gl.BLEND); gl.depthMask(false);
        for (const a of S.arrows) { arrowMesh = upload(arrow(a), arrowMesh); gl.uniform3fv(u.tint, a.color); gl.uniform1f(u.alpha, .3); gl.disable(gl.DEPTH_TEST); draw(arrowMesh); gl.uniform1f(u.alpha, .75); gl.enable(gl.DEPTH_TEST); draw(arrowMesh); }
        gl.depthMask(true); gl.disable(gl.BLEND);
      }
    }
    function arrow({ from, to }) {
      const m = shape(), a = spot(from), b = spot(to), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], P = (t, w) => [a[0] + d[0] * t - d[1] * w, .03, a[1] + d[1] * t + d[0] * w], U = [0, 1, 0], e = l - .12, k = e - .42;
      tri(m, P(.3, -.09), P(k, -.09), P(k, .09), U, U, U); tri(m, P(.3, -.09), P(k, .09), P(.3, .09), U, U, U); tri(m, P(k, -.27), P(e, 0), P(k, .27), U, U, U); return m;
    }
    const spot = s => [(s & 7) - 3.5, (s >> 3) - 3.5];
    // the line of sight through a point of the picture
    function ray(px, py) { const f = norm(sub([0, .1, 0], eye)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), t = Math.tan(FOV / 2), x = (px / CW * 2 - 1) * t * CW / CH, y = (1 - py / CH * 2 - SHIFT) * t; return norm([0, 1, 2].map(i => f[i] + r[i] * x + u[i] * y)); }
    function ground(px, py, y = 0) { const d = ray(px, py); if (d[1] > -.01) return null; const t = (y - eye[1]) / d[1]; return [eye[0] + d[0] * t, eye[2] + d[2] * t]; }
    const square = p => p && Math.abs(p[0]) < 4 && Math.abs(p[1]) < 4 ? Math.floor(p[0] + 4) + Math.floor(p[1] + 4) * 8 : -1;
    // the nearest piece under a point: each piece counts as an upright cylinder, a little slimmer at the top
    function pick(px, py) {
      const d = ray(px, py); let best = null, far = 1e9;
      for (const o of S.pieces) { const k = o.v & 7, H = TALL[k] * (o.scale || 1); for (let i = 0; i <= 12; i += .5) { const y = o.y + H * i / 12, t = (y - eye[1]) / d[1], R = (y - o.y < .24 * (o.scale || 1) ? WIDE[k] : k === 6 && i > 10 ? .1 : i / 12 > .55 ? HEAD[k] : k === 2 ? .22 : .16) * (o.scale || 1) ; if (t > 0 && t < far && Math.hypot(eye[0] + d[0] * t - o.x, eye[2] + d[2] * t - o.z) < R) { far = t; best = o; } } }
      return best;
    }
    const ask = () => { if (!queued) { queued = true; requestAnimationFrame(render); } };
    new ResizeObserver(ask).observe(canvas);
    return Object.assign(S, { gl, quality: () => sharp, draw: ask, now: () => render(), pick, ground, square, spot, screen(x, y, z) { const v = [0, 1, 2, 3].map(r => VP[r] * x + VP[4 + r] * y + VP[8 + r] * z + VP[12 + r]); return [(v[0] / v[3] + 1) / 2 * CW, (1 - v[1] / v[3]) / 2 * CH]; } });
  }
  return { create };
})();
