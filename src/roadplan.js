// Plans one road network joining all the bases, and shapes the ground for it. Runs in the world generator.
// Routes are searched on a 64 m grid with three kinds of move: along the ground, a straight bridge over water or a gap,
// and a straight tunnel through a mountain. Each new base joins the network at whatever point is cheapest to reach.
const WORLD = 16384, N = 2048, M = N - 1, CELL = 8, WATER = 40, G = 256, S = WORLD / G;
export const BORE = { half: 18, wall: 9, top: 25, block: 36, lid: 31 };       // tunnel: half width, straight wall, crown; portal block half width and height

const mod = (a, n) => ((a % n) + n) % n;
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

class Heap {
  constructor() { this.k = []; this.v = []; }
  push(k, v) { const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v); while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop() { const K = this.k, V = this.v, r = [K[0], V[0]], k = K.pop(), v = V.pop(), n = K.length; if (n) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; } return r; }
}

const DIRS = []; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if ((i || j) && Math.max(Math.abs(i), Math.abs(j)) === (Math.abs(i) === 1 && Math.abs(j) === 1 || !i || !j ? 1 : 2) && !(Math.abs(i) === 2 && Math.abs(j) === 2)) DIRS.push([i, j, Math.hypot(i, j) * S]);

export function planRoads(H, pads, RUN, opt = {}) {
  const o = { bridge: 2.6, bridge0: 260, tunnel: 1.5, tunnel0: 120, ...opt };
  const hAt = (x, z) => { const u = x / CELL, v = z / CELL, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = (j & M) * N, q = ((j + 1) & M) * N; return (H[p + (i & M)] * (1 - a) + H[p + ((i + 1) & M)] * a) * (1 - b) + (H[q + (i & M)] * (1 - a) + H[q + ((i + 1) & M)] * a) * b; };
  const wrap = d => d - WORLD * Math.round(d / WORLD);
  // coarse map: mean height, roughness, and where roads may not go
  const mean = new Float32Array(G * G), rough = new Float32Array(G * G), bar = new Uint8Array(G * G);
  const local = (p, x, z) => { const dx = wrap(x - p.x), dz = wrap(z - p.z), c = Math.cos(p.rot), s = Math.sin(p.rot); return [dx * c - dz * s, dx * s + dz * c]; };
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    let s = 0, lo = 1e9, hi = -1e9; for (let b = -3; b <= 3; b += 2) for (let a = -3; a <= 3; a += 2) { const h = H[mod(j * 8 + b, N) * N + mod(i * 8 + a, N)]; s += h; lo = Math.min(lo, h); hi = Math.max(hi, h); }
    const k = j * G + i; mean[k] = s / 16; rough[k] = hi - lo; if (lo < WATER + 3) bar[k] = 1;
    for (const p of pads) { const [u, v] = local(p, i * S, j * S); if (Math.abs(u) < RUN.half + 260 && Math.abs(v - RUN.z) < 105 || Math.hypot(u, v) < 95) bar[k] = 2; }
  }
  const nearPad = (x, z) => pads.some(p => { const [u, v] = local(p, x, z); return Math.abs(v - RUN.z) < 260 && Math.abs(u) < 2300; });

  // A bridge may not cross a runway, nor stand up into the path of a landing aircraft.
  const inAir = (x, z, y) => pads.some(p => { const [u, v] = local(p, x, z), a = Math.abs(u) - RUN.half; return Math.abs(v - RUN.z) < 120 && a < 2300 && (a < 260 || y > p.y + a * .062 - 6); });

  // straight jumps, worked out when a cell is first reached
  const jumps = k => {
    const out = [], i0 = k % G, j0 = (k / G) | 0, ya = mean[k]; if (ya < WATER + 7 || ya > 700) return out;
    for (const [di, dj, dl] of DIRS) for (let n = 3; n * dl <= 1750; n++) {
      const i = i0 + di * n, j = j0 + dj * n, q = mod(j, G) * G + mod(i, G), L = n * dl, yb = mean[q]; if (L < 190 || bar[q] || goal.includes(q) || yb < WATER + 7 || yb > 700 || Math.abs(yb - ya) / L > .055) continue;
      let air = false, up = 0, dn = 0, cnt = 0, over = 0, wet = 0, deep = 0, high = 0, in0 = -1, in1 = 0; const m = Math.round(L / 24);
      for (let t = 1; t < m; t++) { const f = t / m, x = (i0 + (i - i0) * f) * S, z = (j0 + (j - j0) * f) * S, y = ya + (yb - ya) * f, d = hAt(x, z) - y; cnt++; if (d < 1.5 && inAir(x, z, y)) { air = true; break; } if (d > 1.5) over++; if (d > BORE.lid + 6) { up++; if (in0 < 0) in0 = t; in1 = t; } if (d < -6) dn++; if (d < -6 && hAt(x, z) < WATER) wet++; deep = Math.min(deep, d); high = Math.max(high, d); }
      if (air) continue;
      if (over <= cnt * .12 && dn > cnt * .55 && deep > -190 && high < 6) out.push([q, 1, o.bridge0 + L * o.bridge * (wet ? 1 : 1.25) * (nearPad(i * S, j * S) || nearPad(i0 * S, j0 * S) ? 1.6 : 1)]);
      else if (L >= 380 && L <= 1500 && up > cnt * .5 && up === in1 - in0 + 1 && dn === 0 && !nearPad(i * S, j * S) && !nearPad(i0 * S, j0 * S)) {
        // room in front of both portals for an aircraft to line up
        let shut = 0; const ux = di * S / dl, uz = dj * S / dl; for (const [x, z, y, s] of [[i0 * S, j0 * S, ya, -1], [i * S, j * S, yb, 1]]) for (let d = 60; d <= 600; d += 60) if (hAt(x + ux * d * s, z + uz * d * s) > y + 14 + d * .09) shut++;
        out.push([q, 2, o.tunnel0 + L * o.tunnel + shut * 90]);
      }
    }
    return out;
  };
  const jumpCache = new Map();

  const gate = pads.map(p => { const at = d => ({ x: p.x + d * Math.sin(p.rot), z: p.z + d * Math.cos(p.rot) }); return { at, out: at(190) }; });
  const goal = gate.map(g => mod(Math.round(g.out.z / S), G) * G + mod(Math.round(g.out.x / S), G)); goal.forEach(k => { bar[k] = 0; });
  const roads = [], bridges = [], tunnels = [], source = new Map(), joined = new Set([0]);
  const used = new Uint8Array(G * G);
  source.set(goal[0], null);

  // bridges and tunnels keep away from the roads already laid
  const clear = (a, b) => { const x = a % G, z = (a / G) | 0, dx = wrap((b % G - x) * S) / S, dz = wrap((((b / G) | 0) - z) * S) / S, m = Math.ceil(Math.hypot(dx, dz)); for (let t = 3; t <= m; t++) { const i = Math.round(x + dx * t / m), j = Math.round(z + dz * t / m); for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (used[mod(j + v, G) * G + mod(i + u, G)]) return false; } return true; };

  for (let round = 1; round < pads.length; round++) {
    const cost = new Float32Array(G * G).fill(1e9), from = new Int32Array(G * G).fill(-1), kind = new Uint8Array(G * G), done = new Uint8Array(G * G), hp = new Heap();
    for (const k of source.keys()) { cost[k] = 0; hp.push(0, k); }
    let end = -1;
    while (hp.k.length) {
      const [c, k] = hp.pop(); if (done[k]) continue; done[k] = 1; const g = goal.indexOf(k); if (g >= 0 && !joined.has(g)) { end = g; break; }
      const i = k % G, j = (k / G) | 0, back = from[k], ix = back < 0 ? 0 : wrap((i - back % G) * S), iz = back < 0 ? 0 : wrap((j - ((back / G) | 0)) * S), il = Math.hypot(ix, iz);
      // turns cost extra, more so next to a bridge or tunnel; two of those never meet
      const turn = (q, t) => { if (back < 0) return 1; if (t && kind[k]) return 0; const ox = wrap((q % G - i) * S), oz = wrap((((q / G) | 0) - j) * S), c = (ix * ox + iz * oz) / (il * Math.hypot(ox, oz)); return t || kind[k] ? (c > .69 ? 1 + (1 - c) * 2 : 0) : c > .4 ? 1 + (1 - c) * .8 : c > -.2 ? 3 : 0; };
      const relax = (q, w, t) => { const f = turn(q, t); if (!f) return; w += (f - 1) * 90; if (!done[q] && c + w < cost[q]) { cost[q] = c + w; from[q] = k; kind[q] = t; hp.push(c + w, q); } };
      for (const [a, b, l] of DIRS) {
        const q = mod(j + b, G) * G + mod(i + a, G); if (bar[q]) continue; if (l > 100) { const m = mod(j + (b / 2 | 0), G) * G + mod(i + (a / 2 | 0), G); if (bar[m] === 1) continue; }
        const g = Math.abs(mean[q] - mean[k]) / l; if (g > .24) continue; relax(q, l * (1 + (g / .06) ** 2 + (rough[q] / 34) ** 2 + smooth(450, 800, mean[q]) * 3 + (used[q] ? 1.5 : 0)), 0);
      }
      let J = jumpCache.get(k); if (!J) jumpCache.set(k, J = jumps(k)); for (const [q, t, w] of J) if (clear(k, q)) relax(q, w, t);
    }
    if (end < 0) break; joined.add(end);

    // cells back to the network, as unwrapped positions
    const cells = []; for (let k = goal[end]; k >= 0; k = from[k]) cells.push([k, kind[k]]); cells.reverse();
    const first = source.get(cells[0][0]), p0 = first || gate[0].out, pts = [{ x: p0.x, z: p0.z, y: p0.y, fix: 1, k: 0 }]; let px = p0.x, pz = p0.z;
    if (!first) { pts.length = 0; for (const d of [44, 80, 115, 190]) { const q = gate[0].at(d); pts.push({ ...q, y: pads[0].y, fix: d < 150 ? 1 : 0, k: 0 }); } }
    for (let n = 1; n < cells.length; n++) {
      const [k, t] = cells[n], x = px + wrap((k % G) * S - px), z = pz + wrap(((k / G) | 0) * S - pz), last = pts[pts.length - 1];
      if (t) {                                                                // a straight piece: both ends and a run-up beyond them stay in line
        const a = { x: px, z: pz }, L = Math.hypot(x - a.x, z - a.z); if (n === 1 && first) { a.x = first.x; a.z = first.z; }
        Object.assign(last, { x: a.x, z: a.z, fix: 1 }); last.y ??= mean[cells[n - 1][0]]; pts.push({ x, z, y: mean[k], fix: 1, k: t, L });
      } else pts.push({ x, z, k: 0 });
      px = x; pz = z;
    }
    const e = gate[end], ex = px + wrap(e.out.x - px), ez = pz + wrap(e.out.z - pz), sx = ex - e.out.x, sz = ez - e.out.z; pts.pop();
    if (cells[cells.length - 1][1]) pts.push({ x: px, z: pz, y: mean[goal[end]], fix: 1, k: cells[cells.length - 1][1] });
    for (const d of [190, 115, 80, 44]) { const q = e.at(d); pts.push({ x: q.x + sx, z: q.z + sz, y: pads[end].y, fix: d < 150 ? 1 : 0, k: 0 }); }
    const road = lay(pts); roads.push(road);
    for (let n = 0; n < road.n; n += 6) { const k = mod(Math.round(road.z[n] / S), G) * G + mod(Math.round(road.x[n] / S), G); used[k] = 1; if (road.k[n] === 0 && !source.has(k) && road.far(n)) source.set(k, { x: road.x[n], z: road.z[n], y: road.y[n] }); }
    if (!source.has(goal[end])) source.set(goal[end], { x: e.out.x, z: e.out.z, y: pads[end].y });
  }

  // Turns the rough route into a smooth line with a point every 4 m, a height profile and the list of structures.
  function lay(pts) {
    // straight run-ups in front of bridges and tunnels
    const q = []; pts.forEach((p, n) => {
      const nx = pts[n + 1], run = (a, b, s) => { const l = Math.hypot(b.x - a.x, b.z - a.z); return { x: a.x + (b.x - a.x) / l * s, z: a.z + (b.z - a.z) / l * s, fix: 1, k: 0 }; };
      if (nx?.k && !p.k && n > 0 && !pts[n - 1].fix) q.push(run(p, nx, -55)); q.push(p); if (p.k && nx && !nx.k && !nx.fix) q.push(run(p, pts[n - 1], -55));
    });
    // dense points, then relax the free ones
    let d = []; q.forEach((p, n) => { if (n) { const a = q[n - 1], l = Math.hypot(p.x - a.x, p.z - a.z), m = Math.max(1, Math.round(l / 16)), lock = p.k || a.fix && p.fix; for (let t = 1; t < m; t++) d.push({ x: a.x + (p.x - a.x) * t / m, z: a.z + (p.z - a.z) * t / m, fix: lock ? 1 : 0, k: p.k, ...(p.k ? { y: a.y + (p.y - a.y) * t / m } : {}) }); } d.push(p); });
    for (let it = 0; it < 260; it++) for (let s = 0; s < 2; s++) for (let n = 1 + s; n < d.length - 1; n += 2) { const p = d[n]; if (p.fix) continue; const a = d[n - 1], b = d[n + 1]; p.x += ((a.x + b.x) / 2 - p.x) * .7; p.z += ((a.z + b.z) / 2 - p.z) * .7; }
    for (let it = 0; it < 500; it++) for (let n = 2; n < d.length - 2; n++) { const p = d[n]; if (p.fix) continue; const a = d[n - 1], b = d[n + 1], c = d[n - 2], e = d[n + 2]; p.x += ((4 * (a.x + b.x) - c.x - e.x) / 6 - p.x) * .6; p.z += ((4 * (a.z + b.z) - c.z - e.z) / 6 - p.z) * .6; }   // even curvature
    // even spacing
    const X = [], Z = [], K = [], Y = [], fixY = []; let carry = 0;
    for (let n = 1; n < d.length; n++) { const a = d[n - 1], b = d[n], l = Math.hypot(b.x - a.x, b.z - a.z); if (l < .01) continue; for (let t = carry; t < l; t += 4) { X.push(a.x + (b.x - a.x) * t / l); Z.push(a.z + (b.z - a.z) * t / l); K.push(b.k || 0); fixY.push(a.y != null && b.y != null ? a.y + (b.y - a.y) * t / l : a.y != null && t < 4 ? a.y : null); } carry = (carry - l) % 4; if (carry < 0) carry += 4; }
    const m = X.length; if (d[d.length - 1].y != null) fixY[m - 1] = d[d.length - 1].y;
    for (let n = 0; n < m; n++) Y.push(fixY[n] ?? Math.max(WATER + 7, hAt(X[n], Z[n])));
    // structures: straight grade between their ends; the ground part is smoothed and its grade limited
    const runs = []; for (let n = 0; n < m; n++) if (K[n]) { let e = n; while (e < m - 1 && K[e + 1] === K[n]) e++; runs.push([n, e, K[n]]); n = e; }
    const hold = new Uint8Array(m); fixY.forEach((y, n) => { if (y != null) hold[n] = 1; });
    const ease = (its, from) => { for (let it = 0; it < its; it++) for (let s = 0; s < 2; s++) for (let n = 1 + s; n < m - 1; n += 2) if (!hold[n] && !K[n]) Y[n] += ((Y[n - 1] + Y[n + 1]) / 2 - Y[n]) * from; };
    const line = () => { for (const [a, b] of runs) { const y0 = Y[a], y1 = Y[b]; for (let n = a; n <= b; n++) Y[n] = y0 + (y1 - y0) * (n - a) / (b - a); } };
    for (const [a, b] of runs) { hold[a] = hold[b] = 1; if (a > 0) hold[a - 1] = 1, Y[a - 1] = Y[a]; if (b < m - 1) hold[b + 1] = 1, Y[b + 1] = Y[b]; } line(); ease(500, 1);
    const cap = new Float32Array(m); for (let n = 0; n < m; n++) if (!hold[n] && !K[n]) { let e = n; while (e < m - 1 && !hold[e + 1] && !K[e + 1]) e++; const a = Math.max(0, n - 1), b = Math.min(m - 1, e + 1); cap.fill(Math.max(.36, Math.abs(Y[b] - Y[a]) / (b - a) * 1.12), n, e + 1); n = e; }
    for (let it = 0; it < 80; it++) { for (let n = 1; n < m; n++) if (cap[n]) Y[n] = Math.min(Y[n - 1] + cap[n], Math.max(Y[n - 1] - cap[n], Y[n])); for (let n = m - 2; n >= 0; n--) if (cap[n]) Y[n] = Math.min(Y[n + 1] + cap[n], Math.max(Y[n + 1] - cap[n], Y[n])); }
    for (let r = 0; r < 3; r++) ease(60, 1);
    // where the bridge deck leaves the ground and where the tunnel goes underground
    for (const [a, b, t] of runs) {
      const over = n => t === 1 ? hAt(X[n], Z[n]) < Y[n] - 2.5 : hAt(X[n], Z[n]) > Y[n] + BORE.lid + 3; let i = a, j = b; while (i < j && !over(i)) i++; while (j > i && !over(j)) j--;
      for (let n = a; n <= b; n++) K[n] = n >= i && n <= j ? t : 0; if (j - i < 6) { for (let n = i; n <= j; n++) K[n] = 0; continue; }
      const s = { x: X[i], z: Z[i], y: Y[i], x1: X[j], z1: Z[j], y1: Y[j] }; s.L = Math.hypot(s.x1 - s.x, s.z1 - s.z); s.ux = (s.x1 - s.x) / s.L; s.uz = (s.z1 - s.z) / s.L; s.g = (s.y1 - s.y) / s.L; (t === 1 ? bridges : tunnels).push(s);
    }
    return { x: Float32Array.from(X), z: Float32Array.from(Z), y: Float32Array.from(Y), k: Uint8Array.from(K), n: m, far: n => { for (let e = -70; e <= 70; e += 5) if (K[Math.min(m - 1, Math.max(0, n + e))]) return false; return true; } };
  }

  // ---- earthworks: the nearest road point decides the level; cuttings and banks blend into the natural ground
  const dist = new Float32Array(N * N).fill(1e9), lvl = new Float32Array(N * N), wide = new Uint8Array(N * N), R = 104, rc = Math.ceil(R / CELL);
  for (const r of roads) for (let n = 0; n < r.n; n += 2) {
    if (r.k[n] === 2) continue; let portal = false; for (const t of tunnels) for (const [x, z] of [[t.x, t.z], [t.x1, t.z1]]) if (Math.hypot(wrap(x - r.x[n]), wrap(z - r.z[n])) < 130) portal = true;
    const ci = Math.round(r.x[n] / CELL), cj = Math.round(r.z[n] / CELL);
    for (let b = -rc; b <= rc; b++) for (let a = -rc; a <= rc; a++) {
      const X = (ci + a) * CELL, Z = (cj + b) * CELL, d = Math.hypot(X - r.x[n], Z - r.z[n]); if (d > R) continue; const k = ((cj + b) & M) * N + ((ci + a) & M); if (d >= dist[k]) continue;
      dist[k] = d; lvl[k] = r.y[n]; wide[k] = (portal ? 1 : 0) | (r.k[n] === 1 ? 2 : 0);
    }
  }
  const inTunnel = (x, z, cut) => { for (const t of tunnels) { const dx = wrap(x - t.x), dz = wrap(z - t.z), s = dx * t.ux + dz * t.uz, v = Math.abs(dx * t.uz - dz * t.ux); if (s > cut && s < t.L - cut && v < 110) return true; } return false; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, d = dist[k]; if (d > R) continue; if (inTunnel(i * CELL, j * CELL, 11.5)) { dist[k] = 1e9; continue; }
    const e = H[k] - lvl[k]; if (wide[k] & 2) { if (e > -1.5) H[k] = lvl[k] - 1.5 + (e + 1.5) * smooth(14, 40, d); continue; }
    const flat = wide[k] ? BORE.half + 6 : 17, side = Math.min(R, flat + (wide[k] ? 6 + Math.abs(e) * .22 : 14 + Math.abs(e) * 1.5)); H[k] = lvl[k] + e * smooth(flat, side, d); dist[k] = d - flat + 17;
  }
  return { roads: roads.map(r => ({ x: r.x, z: r.z, y: r.y, k: r.k })), bridges, tunnels, dist, joined: joined.size };
}
