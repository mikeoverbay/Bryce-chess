// How the pieces walk, fight and fall. The spear, crook and sword strike close by; the knight charges with his lance; the witch queen throws fire; the castle shoots.
const ease = k => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); }, glide = k => { k = Math.min(1, Math.max(0, k)); return k < .2 ? k * k / .32 : k > .8 ? 1 - (1 - k) ** 2 / .32 : .125 + (k - .2) * 1.25; };
const swing = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k, mix = (p, q, k) => p.map((v, i) => v + (q[i] - v) * k);
const put = (o, P, key) => { o.now = P; o.pose = Figures.paletteOf(o.v & 7, P); o.poseKey = key; }, pose = (o, clip, t) => put(o, Figures.poseOf(o.v & 7, clip, t), clip + t.toFixed(3));
const fadeStep = (o, k) => { if (k < 1) put(o, Figures.lerp(Figures.poseOf(o.v & 7), o.now, k), o.poseKey + k.toFixed(2)); };      // in and out of the standing pose
const settle = o => { o.pose = o.poseKey = o.now = o.face = undefined; };
const big = k => view.sizeOf(k), stride = (o, d) => pose(o, 'walk', d / ((o.v & 7) === 2 ? 1.5 : .95) / big(o.v & 7));
// how high somebody stands between here and there (0: the way is free)
function inTheWay(a, b, not) {
  const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz; let h = 0;
  for (const p of view.pieces) { if (p === a || p === not || p.sq < 0) continue; const k = ((p.x - a.x) * dx + (p.z - a.z) * dz) / L; if (k > .1 && k < .93 && Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z) < .5) h = Math.max(h, view.tools.TALL[p.v & 7] * big(p.v & 7) + .12); } return h;
}
// the horse at part s of its way: a gallop, or one great leap
function ride(o, s, D, over) { if (!over) { o.y = 0; stride(o, s * D); return; } const u = Math.min(1, Math.max(0, (s - .06) / .86)); o.y = over * 4 * u * (1 - u); pose(o, 'leap', u); }

let pace = 1;                                                // a robot battle makes walks and fights go this many times faster
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Figures walk to their new square, and the knight rides; it jumps when somebody is in the way. Castles, and pieces that leave the board, hop.
function walk(o, goal) {
  settle(o); if (calm || document.hidden) { Object.assign(o, goal); o.move = null; return; }
  const D = Math.hypot(goal.x - o.x, goal.z - o.z), k = o.v & 7, march = !view.wooden && k !== 4 && D > .7 && o.y < .05 && goal.y === 0 && o.scale === 1;
  o.move = { a: { x: o.x, y: o.y, z: o.z, scale: o.scale }, b: goal, D, march, t: performance.now(), long: march ? Math.min(1900, 420 + D * (k === 2 ? 370 : 480)) / pace : 420 / pace, over: march && k === 2 ? inTheWay(o, goal) : 0, hop: Math.min(1.1, .25 + .12 * D) }; tick();
}
let ticking = false;
function tick() {
  if (ticking) return; ticking = true;
  const step = () => {
    let more = false; const now = performance.now();
    for (const o of view.pieces) if (o.move) {
      const { a, b, t, hop, long, march, D, over } = o.move, k = Math.min(1, (now - t) / long);
      if (march) { const s = glide((k - .1) / .82), way = Math.atan2(b.x - a.x, b.z - a.z); o.x = a.x + (b.x - a.x) * s; o.z = a.z + (b.z - a.z) * s; o.face = k < .8 ? swing(o.rot, way, ease(k / .16)) : swing(way, o.rot, ease((k - .8) / .2)); if ((o.v & 7) === 2) ride(o, s, D, over); else stride(o, s * D); fadeStep(o, Math.min(ease(k / .14), ease((1 - k) / .14))); }
      else { const e = ease(k); for (const q of ['x', 'y', 'z', 'scale']) o[q] = a[q] + (b[q] - a[q]) * e; o.y += Math.sin(Math.PI * k) * hop; }
      if (k < 1) more = true; else { Object.assign(o, b); o.move = null; settle(o); }
    }
    view.draw(); if (more) requestAnimationFrame(step); else ticking = false;
  };
  requestAnimationFrame(step);
}

// the slider for the size of the living pieces; both pages have one
function sizer() {
  const e = document.getElementById('size'), n = document.getElementById('sized'), put = v => { view.figure = v / 100; e.value = v; n.textContent = v + '%'; view.draw(); }, was = +localStorage.getItem('bryce-chess-size');
  put(was >= 80 && was <= 200 ? was : 125); e.oninput = () => { put(+e.value); localStorage.setItem('bryce-chess-size', e.value); };
}

// the full screen button on both pages; F11 is the browser's own
function fuller() {
  const b = document.getElementById('full'), flip = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  b.onclick = flip;
  document.addEventListener('fullscreenchange', () => { b.textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; });
}

let ear = null;
function sound(kind) {                                        // made on the spot
  try {
    ear = ear || new AudioContext(); const t = ear.currentTime, long = { creak: .75, snap: .3, thud: .55, clash: .5, hoof: .12, whoosh: .7, fire: 2.6, step: .1 }[kind], n = ear.createBuffer(1, ear.sampleRate * long, ear.sampleRate), d = n.getChannelData(0); let low = 0, pop = 0;
    for (let i = 0; i < d.length; i++) {
      const s = i / ear.sampleRate, w = Math.random() * 2 - 1, q = s / long; low += (w - low) * ({ thud: .03, hoof: .09, step: .07, whoosh: .04 + .12 * Math.sin(Math.PI * q), fire: .06 }[kind] || .2); if (Math.random() < .0004) pop = Math.random(); pop *= .992;
      d[i] = kind === 'creak' ? low * (Math.sin(s * 75) > .82 ? 1 : .04) * .8 : kind === 'snap' ? w * .5 * Math.exp(-s * 60) + Math.sin(s * 900 * Math.exp(-s * 4)) * .6 * Math.exp(-s * 16)
        : kind === 'clash' ? [2140, 3310, 4730, 6120].reduce((a, f, j) => a + Math.sin(s * f * 6.283) * Math.exp(-s * (9 + j * 5)), 0) * .16 + w * .5 * Math.exp(-s * 90) : kind === 'hoof' || kind === 'step' ? low * 4 * Math.exp(-s * 45) * (kind === 'hoof' ? 1 : .35)
        : kind === 'whoosh' ? low * 2.4 * Math.sin(Math.PI * q) ** 2 : kind === 'fire' ? (low * 2.2 + w * pop * .8) * Math.min(1, s * 8) * (1 - q) : (low * 5 + Math.sin(s * 330 * Math.exp(-s * 5))) * Math.exp(-s * 9) * .8;
    }
    const q = ear.createBufferSource(), g = ear.createGain(); q.buffer = n; g.gain.value = .35; q.connect(g).connect(ear.destination); q.start(t);
  } catch {}
}

// ---- what stays behind for a while ----
const LIE = 12000;
function lay(o) {                                             // the beaten piece lies there for 12 seconds, then fades
  const c = { ...o, sq: -1, move: null, glow: 0 }; view.fallen.push(c);
  setTimeout(() => { const t = performance.now(), f = () => { if (!view.fallen.includes(c)) return; c.fade = (performance.now() - t) / 1500; if (c.fade >= 1) view.fallen = view.fallen.filter(x => x !== c); else requestAnimationFrame(f); view.draw(); }; f(); }, LIE);
}
let glowing = false;
function scorch(x, z) { while (view.scorch.length > 3) view.scorch.shift(); view.scorch.push({ x, z, a: 0, heat: 0, t: performance.now() }); if (!glowing) { glowing = true; embers(); } }
function embers() {                                           // burnt wood: it glows and flickers, goes dark, and heals after 13 seconds
  const now = performance.now(); let hot = false;
  for (const s of view.scorch) { const t = (now - s.t) / 1000; s.a = ease(t / 1.3) * (1 - ease((t - 9.5) / 3.5)); s.heat = ease(t / .9) * (1 - ease((t - 3.5) / 5.5)) * (.8 + .2 * Math.sin(t * 13) * Math.sin(t * 7.3)); if (s.heat > .01 || t < 1) hot = true; }
  view.scorch = view.scorch.filter(s => now - s.t < 13000); view.draw();
  if (!view.scorch.length) glowing = false; else if (hot && !document.hidden) requestAnimationFrame(embers); else setTimeout(embers, 200);
}
const sweep = () => { fighting?.skip(); view.fallen = []; view.scorch = []; };

const LUCK = Array.from({ length: 90 }, () => [Math.random(), Math.random(), Math.random(), Math.random()]);
function flames(x, y, z, H, R, t, power) {                    // tongues of fire around a point of the board, and smoke above
  const list = []; if (power <= 0) return list;
  LUCK.forEach(([a, b, c, d], i) => { const smoke = i > 76, l = (t * (smoke ? .5 : .9 + .8 * a) + b) % 1, w = c * 6.283 + l * 1.5, r = R * Math.sqrt(d) * (1 - .65 * l) * (smoke ? .8 : 1), p = [x + Math.cos(w) * r, y + l * H * (smoke ? 1.9 : 1.15), z + Math.sin(w) * r];
    list.push(smoke ? { p, r: .12 + .3 * l, a: .22 * power * Math.sin(Math.PI * l), color: [.05, .045, .04] } : { fire: 1, p, r: (.19 * (1 - l) + .04) * (.7 + .5 * a), a: .34 * power * Math.min(1, l * 8) * (1 - l * .5), color: mix([1, .42, .09], [.9, .09, .015], l) }); });
  return list.sort((p, q) => (p.fire || 0) - (q.fire || 0));
}
const dust = (x, z, dir, s, tall) => s > 0 && s < 1.1 ? Array.from({ length: 12 }, (_, i) => { const l = i / 11 * tall * .9 + .15, w = (i % 2 ? 1 : -1) * (.12 + s * .4); return { p: [x + dir[0] * (l + .2) + dir[1] * w, .07 + s * .13 + (i % 3) * .03, z + dir[1] * (l + .2) - dir[0] * w], r: .1 + s * .3, a: .2 * (1 - s / 1.1), color: [.62, .55, .45] }; }) : [];

// ---- a fight: a takes b ----
function fight(a, b, done) {
  const T = view.tools, { sub, norm } = T, ka = a.v & 7, kb = b.v & 7, [ax, az] = view.spot(a.sq), [bx, bz] = view.spot(b.sq), D = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / D, dz = (bz - az) / D, way = Math.atan2(dx, dz);
  for (const [o, x, z] of [[a, ax, az], [b, bx, bz]]) { settle(o); Object.assign(o, { x, z, y: 0, glow: 0, move: null, scale: 1 }); }
  // the camera goes to the side where the player sits, unless more pieces stand in its way there
  const mine_ = Math.sin(view.yaw) * dz - Math.cos(view.yaw) * dx >= 0 ? 1 : -1, crowd = s => view.pieces.filter(p => { if (p === a || p === b || p.sq < 0) return false; const u = (p.x - ax) * dx + (p.z - az) * dz, v = ((p.x - ax) * dz - (p.z - az) * dx) * s; return v > .3 && v < 3.4 && (ka === 5 ? u > D * .3 + v * .3 && u < D + .4 + v : u > -.8 - v * .5 && u < D + .4 - v * .2); }).length, near = crowd(mine_) > crowd(-mine_) ? -mine_ : mine_, sx = dz * near, sz = -dx * near;      // the side where the player sits
  // it falls where there is room: straight back if it can, else towards the player, else away
  const open = ([x, z]) => { const s = view.square([bx + x, bz + z]); return !view.pieces.some(p => p !== a && p.sq >= 0 && (p.sq === s || Math.hypot(p.x - bx - x, p.z - bz - z) < .5)); }, drop = [[dx, dz], [sx, sz], [-sx, -sz], [-dx, -dz]].find(open) || [dx, dz];
  const castle = kb === 4, chest = (castle ? .8 : kb === 2 ? .98 : .74 * Figures.SCALE[kb]) * big(kb), tall = [0, .9, 1, 1.1, 1.2, 1.2, 1.25][kb] * big(kb), heard = {}, once = (k, f) => { if (!heard[k]) { heard[k] = 1; f(); } };
  const view_ = ka === 5 ? [.72, .72] : [1, -.42];                                    // the queen is seen from her victim's side
  let back = 0, hit = 0, fell = 0, from = [bx, 0, bz], bits = [], burnt = false, turned = way + Math.PI;
  const t0 = performance.now(), chips = (p, tint, n = 16) => { for (let i = 0; i < n; i++) bits.push({ t: hit, p0: [...p], v: [dx * (.4 + Math.random() * 1.6) + (Math.random() - .5) * 1.6, .8 + Math.random() * 2, dz * (.4 + Math.random() * 1.6) + (Math.random() - .5) * 1.6], s: .008 + Math.random() * .014, axis: [Math.random(), Math.random(), .3], w: 6 + Math.random() * 14, seed: i, tint }); };
  const step = (d) => { a.x = ax + dx * d; a.z = az + dz * d; };
  // s seconds after the blow: the beaten piece goes down
  function down(s) {
    if (castle) { const f = Math.min(1, s / .62), rock = s > .62 ? Math.abs(Math.sin((s - .62) * 11)) * Math.exp(-(s - .62) * 6) * .1 : 0; b.tip = { dir: drop, a: Math.PI / 2 * .985 * f * f * (.35 + .65 * f) - rock }; }
    else { const lie = kb === 2 ? Math.atan2(drop[1], -drop[0]) : Math.atan2(-drop[0], -drop[1]), e = ease(s / .6), far = kb === 2 ? .05 : .34 * big(kb); b.face = swing(turned, lie, ease(s / .4)); pose(b, 'die', Math.min(1, (from[1] > .1 ? .14 : 0) + s)); b.x = from[0] + (bx + drop[0] * far - from[0]) * e; b.z = from[2] + (bz + drop[1] * far - from[2]) * e; b.y = Math.max(0, from[1] - 4.9 * s * s); }
    if (s > .62) once('down', () => sound('thud')); view.puffs = dust(bx, bz, drop, s - .62, tall);
  }
  const TURN = .42; let plan;
  if (ka === 4) plan = shoot(); else if (ka === 5) plan = burn(); else if (ka === 2) plan = charge(); else plan = strike();

  function strike() {                                         // spear, crook or sword
    const R = Figures.REACH[ka] * big(ka) + (castle || kb === 2 ? .1 : 0), d1 = Math.max(0, D - R), walkFor = d1 / Math.max(1.7, d1 / 1.7), go = TURN + walkFor, blow = go + Figures.HIT[ka], len = Figures.length(ka, 'attack'), on = Math.max(go + len, blow + 1.05), rest = D - d1, end = on + .25 + rest / 1.5;
    return t => {
      if (t < go) { const s = glide((t - TURN) / Math.max(.01, walkFor)) * d1; step(s); if (t > TURN && d1 > .05) { stride(a, s); fadeStep(a, Math.min(ease((t - TURN) / .15), ease((go - t) / .15))); once('w' + Math.floor(s / .475), () => sound('step')); } }
      else if (t < go + len) { step(d1); pose(a, 'attack', t - go); if (t > blow - .25) once('air', () => sound('whoosh')); }
      else if (t < on) { step(d1); pose(a, 'stand', 0); }
      else { const s = glide((t - on) / (end - on)) * rest; step(d1 + s); stride(a, s); fadeStep(a, Math.min(ease((t - on) / .15), ease((end - t) / .15))); }
      if (t >= blow) { once('hit', () => { hit = blow; sound('clash'); chips([bx - dx * .12, chest, bz - dz * .12], b.v > 8 ? [.3, .06, .05] : [1.5, 1.2, .8]); }); down(t - blow); }
      return t > end;
    };
  }

  function charge() {                                         // the lancer: gallop or leap, right through, up in the air, and off
    const over = inTheWay(a, b, b), tail = .62 * big(2), stop = D - tail, run = over ? 1.15 : .75 + stop * .3, L = 1.08 * Figures.SCALE[2] * big(2), arrive = TURN + run, carry = !castle && kb !== 2; let r0 = 1.4, r1 = 0, off = 0, end = 1e9;
    const lance = (P, k, up) => Figures.lerp(P, { ...P, armR: [-1.15, 0, -.3], foreR: [-.65, 0, 0], shield: [0, .3, 0], weapon: [r0 - up, r1, 0] }, k);
    return t => {
      const k = Math.min(1, Math.max(0, (t - TURN) / run)), s = k * (.5 + .5 * k), low = ease((t - .15) / .55), up = carry && hit ? .62 * ease((t - arrive - .05) / .45) : 0; let P;
      if (t < arrive) { step(s * stop); ride(a, s, stop, over); P = t < TURN ? Figures.lerp(Figures.poseOf(2), a.now, ease(t / TURN)) : a.now; if (over ? k > .97 || k < .08 : true) once('g' + Math.floor(s * stop / .5), () => sound('hoof')); }
      else { step(stop); a.y = 0; P = Figures.lerp(over ? Figures.down : Figures.poseOf(2, 'walk', stop / 1.5), Figures.down, ease((t - arrive) / .25)); }
      const aimAt = () => { const h = T.point(a, 'weapon'), v = sub(hit ? [bx, chest, bz] : [b.x, chest, b.z], h), lx = v[0] * dz - v[2] * dx, lz = v[0] * dx + v[2] * dz; return { h, far: Math.hypot(...v), lx, lz, y: v[1] }; };
      put(a, lance(P, low, up), 'c' + t); if (!hit) { const q = aimAt(); r0 = Math.atan2(Math.hypot(q.lx, q.lz), q.y); r1 = Math.atan2(q.lx, q.lz); put(a, lance(P, low, up), 'd' + t); if (q.far <= L || t > arrive) { hit = t; sound('clash'); sound('snap'); chips([bx, chest, bz], b.v > 8 ? [.3, .06, .05] : [1.5, 1.2, .8], 22); if (!carry) fell = t; } }
      if (hit && carry && !off) {
        const h = T.point(a, 'weapon'), v = norm(sub(T.point(a, 'weapon', [0, 1, 0]), h)), m = Math.max(0, Math.min(1, (t - hit) / .16)), hold = L - .4 * m, p = h.map((x, i) => x + v[i] * hold), stay = mix([bx, chest, bz], p, ease((t - hit) / .16));      // the point comes out of the back
        b.x = stay[0]; b.z = stay[2]; b.y = Math.max(0, stay[1] - chest); pose(b, 'die', .1 + .06 * Math.sin((t - hit) * 9) * Math.exp(-(t - hit) * 2)); if (t > arrive + .85) { off = fell = t; from = [b.x, b.y, b.z]; sound('whoosh'); }
      }
      if (fell) { down(t - fell); const on = Math.max(fell + .8, arrive + .5); end = on + 1.05; if (t > fell && t < on) put(a, lance(P, 1 - ease((t - fell) / .6), up), 'e' + t); if (t >= on) { const s2 = glide((t - on) / .6) * tail; step(stop + s2); stride(a, s2); fadeStep(a, Math.min(ease((t - on) / .15), ease((on + .75 - t) / .25))); if (t > on + .75) pose(a, 'stand', 0); once('r' + Math.floor(s2 / .3), () => sound('hoof')); } }
      return t > end;
    };
  }

  function burn() {                                           // the witch queen: a ball of fire, a blaze, and a black mark under her when she takes the square
    const cast = TURN + .1, leave = cast + Figures.HIT[5], fly = .2 + D * .075, blow = leave + fly, gone = blow + 2.3, trip = Math.min(1.7, D / 1.7 + .25), end = gone + trip + .1; let p0 = null; const goal = [bx, chest, bz];
    return t => {
      view.puffs = []; view.flame = null; const flick = .8 + .2 * Math.sin(t * 31) * Math.sin(t * 17);
      if (t >= cast && t < cast + 1.5) pose(a, 'attack', t - cast); else if (t >= cast && t < gone) pose(a, 'stand', 0);
      if (t >= cast + .15 && t < leave) { const h = T.point(a, 'handL', [0, -.04, 0]), g = ease((t - cast - .15) / .5); view.puffs = flames(h[0], h[1] - .05, h[2], .16, .05, t * 1.6, g * .6).filter(p => p.fire).map(p => ({ ...p, r: p.r * .42 * g })); view.flame = [...h, .22 * g * flick]; }      // it grows in her hand
      if (t >= leave && t < blow) { once('throw', () => { p0 = T.point(a, 'handL', [0, -.05, 0]); sound('whoosh'); }); const k = (t - leave) / fly, P = q => { const m = mix(p0, goal, q); m[1] += .5 * q * (1 - q); return m; };
        for (let i = 22; i >= 0; i--) { const q = k - i * .012 / fly * .8; if (q > 0) { const m = P(q), j = LUCK[i]; view.puffs.push({ fire: 1, p: m.map((x, n) => x + (j[n] - .5) * .02 * i), r: .2 * (1 - i / 26), a: .42 * (1 - i / 24), color: mix([1, .55, .15], [.95, .1, .015], i / 22) }); } } view.flame = [...P(k), .5 * flick]; }
      if (t >= blow) {
        once('hit', () => { hit = blow; sound('thud'); sound('fire'); scorch(bx, bz); burnt = true; }); const s = t - blow, power = ease(s / .25) * (1 - ease((s - 1.7) / .9));
        b.burn = Math.min(1, Math.max(0, (s - .25) / 1.75)); if (!castle) { const w = kb === 2 ? Math.min(.3, s * .5) : .13 + .05 * Math.sin(s * 14); pose(b, 'die', Math.min(s, w)); }
        view.puffs = flames(bx, .02, bz, tall * 1.15, .34, t, power); if (s < .45) for (const [i, j, q, w] of LUCK.slice(0, 26)) { const e = s * 2.6, u = i * 6.283; view.puffs.push({ fire: 1, p: [bx + Math.cos(u) * e * q * .7, chest + (j - .4) * e, bz + Math.sin(u) * e * q * .7], r: .13 * (.5 + w), a: .5 * (1 - s / .45), color: [1, .4, .07] }); }
        if (power > 0) view.flame = [bx, .55, bz, .85 * power * flick];
      }
      if (t >= gone) { const s = glide((t - gone) / trip) * D; step(s); stride(a, s); fadeStep(a, Math.min(ease((t - gone) / .15), ease((end - .1 - t) / .15))); }
      return t > end;
    };
  }

  function shoot() {                                          // the castle's ballista
    const { inverse, mul, aim, PIVOT, chain } = T, high = [0, .62, 1.0, .8, .9, .86, .92][kb] * big(kb), start = [ax + dx * .12, (PIVOT + .03) * big(4), az + dz * .12], mark = [bx - dx * .1, high, bz - dz * .1], v = norm(sub(mark, start)), far = Math.hypot(...sub(mark, start)), turn = swing(0, way - a.rot, 1), up = Math.asin(v[1]);
    const FIRE = 1.75, LAND = FIRE + .16 + far * .055, shot1 = { eye: [ax - dx * 1.25 + sx * 1.5, 2.25, az - dz * 1.25 + sz * 1.5], at: [ax + dx * .3, 1.12, az + dz * .3] }, shot2 = { eye: [bx - dx * 1.5 + sx * 2.3, 1.9, bz - dz * 1.5 + sz * 2.3], at: [bx + dx * .25, .5, bz + dz * .25] };
    return t => {
      const c = ease((t - FIRE + .05) / (LAND - FIRE + .25)); view.cine = { k: back, eye: mix(shot1.eye, shot2.eye, c), at: mix(shot1.at, shot2.at, c) };
      const kick = t > FIRE ? Math.exp(-(t - FIRE) * 7) * Math.sin((t - FIRE) * 40) * .05 : 0, k = ease((t - .55) / .85); if (t > .55) once('c', () => sound('creak'));
      a.aim = { yaw: turn * k, up: up * k + kick, pull: t < FIRE ? 1 : Math.max(0, 1 - (t - FIRE) / .045), bolt: t < FIRE ? 1 : 0 }; if (t > FIRE) once('s', () => sound('snap'));
      if (t >= FIRE && t < LAND) view.bolts = [{ p: mix(start, mark, (t - FIRE) / (LAND - FIRE)), d: v }];
      if (t >= LAND) { once('hit', () => { hit = LAND; sound('thud'); view.bolts = []; b.pin = mul(inverse(T.bone(b, 'chest')), chain(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...mark.map((x, i) => x - v[i] * .02), 1]), aim(v))); chips(mark, b.v > 8 ? [.2, .1, .07] : [1.5, 1.1, .6]); }); down(t - LAND); }
      return t > LAND + 1.75;
    };
  }

  const finish = whole => {
    if (!fighting) return; fighting = null; if (whole === true && !burnt) lay(b); b.gone = whole === true; b.burn = 0; settle(a); settle(b); a.y = 0; if (ka !== 4) { a.x = bx; a.z = bz; } a.aim = b.tip = b.pin = null; if (b.gone) b.y = -.42; view.bolts = []; view.bits = []; view.puffs = []; view.flame = null;
    done(); const t = performance.now(), c = view.cine, f = () => { if (fighting || !c) return; const k = ease((performance.now() - t) / 800 * pace); view.cine = k < 1 ? { ...c, k: back * (1 - k) } : null; view.draw(); if (k < 1) requestAnimationFrame(f); }; f();
  };
  fighting = { skip: finish }; show(); view.marks.fill(0);
  const frame = () => {
    if (!fighting) return; const t = (performance.now() - t0) / 1000 * pace; back = ease(t / .9);
    if (ka !== 4) a.face = swing(a.rot, way, ease(t / .35)); if (!castle && !hit) b.face = swing(b.rot, way + Math.PI, ease((t - .15) / .45));
    const over = plan(t);
    view.bits = bits.map(q => { let s = t - q.t, y = q.p0[1] + q.v[1] * s - 4.9 * s * s; const stop = (q.v[1] + Math.sqrt(q.v[1] ** 2 + 19.6 * q.p0[1])) / 9.8; if (y < q.s * .6) { y = q.s * .6; s = stop; } return { ...q, p: [q.p0[0] + q.v[0] * s, y, q.p0[2] + q.v[2] * s], a: q.w * s }; });
    if (ka !== 4) { const apart = Math.hypot(a.x - bx, a.z - bz), rise = Math.max(0, a.y), lean = hit ? .3 * ease((t - hit) / .9) : 0, m = [(a.x + bx) / 2 + drop[0] * lean, .62 + rise * .5 - lean * .4, (a.z + bz) / 2 + drop[1] * lean], w = (2.25 + apart * .78 + rise * 1.1) * Math.max(1, big(ka) * .92); view.cine = { k: back, at: m, eye: [m[0] + sx * w * view_[0] + dx * w * view_[1], 1.5 + apart * .42 + rise * .4, m[2] + sz * w * view_[0] + dz * w * view_[1]] }; }
    view.draw(); if (over) finish(true); else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
