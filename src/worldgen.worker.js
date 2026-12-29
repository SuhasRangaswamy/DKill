import { planRoads } from './roadplan.js';

// Builds the world's heightmap off the main thread: noise mountains -> hydraulic erosion -> detail -> air bases -> roads.
// Everything is periodic, so the 16 km world tiles seamlessly and the player can fly forever.
const WORLD = 16384, N = 1024, N2 = 2048, WATER = 40;

let seed = 1337;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

const P = new Uint8Array(512);
{
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}
const GX = new Float32Array(256), GY = new Float32Array(256);
for (let i = 0; i < 256; i++) { const a = i / 256 * Math.PI * 2; GX[i] = Math.cos(a); GY[i] = Math.sin(a); }

function noise(x, y, per, s) {             // periodic gradient noise, about -1..1
  const xf = Math.floor(x), yf = Math.floor(y), fx = x - xf, fy = y - yf;
  const x0 = ((xf % per) + per) % per, y0 = ((yf % per) + per) % per, x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
  const h = (a, b) => P[(P[(P[a & 255] + b) & 255] + s + (a >> 8) * 7 + (b >> 8) * 13) & 255];
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = h(x0, y0), b = h(x1, y0), c = h(x0, y1), d = h(x1, y1);
  const n0 = GX[a] * fx + GY[a] * fy, n1 = GX[b] * (fx - 1) + GY[b] * fy;
  const n2 = GX[c] * fx + GY[c] * (fy - 1), n3 = GX[d] * (fx - 1) + GY[d] * (fy - 1);
  return (n0 + (n1 - n0) * u + (n2 + (n3 - n2) * u - n0 - (n1 - n0) * u) * v) * 1.5;
}
function fbm(x, y, f, oct, s) {
  let a = .5, r = 0;
  for (let i = 0; i < oct; i++) { r += a * noise(x * f, y * f, f, s + i * 17); f *= 2; a *= .5; }
  return r;
}
function ridged(x, y, f, oct, s) {
  let a = .5, r = 0, w = 1;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(noise(x * f, y * f, f, s + i * 31));
    n *= n; r += n * a * w; w = Math.min(1, n * 1.6); f *= 2; a *= .5;
  }
  return r;
}

function erode(h, drops) {
  const S = 2100, M = N - 1;
  for (let i = 0; i < h.length; i++) h[i] /= S;
  const bo = [], bw = []; let ws = 0;
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
    const d = Math.hypot(x, y); if (d < 2.2) { bo.push([x, y]); bw.push(2.2 - d); ws += 2.2 - d; }
  }
  for (let i = 0; i < bw.length; i++) bw[i] /= ws;
  for (let k = 0; k < drops; k++) {
    let x = rnd() * N, y = rnd() * N, dx = 0, dy = 0, sp = 1, wa = 1, sed = 0;
    for (let l = 0; l < 34; l++) {
      const ix = Math.floor(x), iy = Math.floor(y), u = x - ix, v = y - iy;
      const X = ix & M, Y = iy & M, X1 = (X + 1) & M, Y1 = (Y + 1) & M;
      const a = h[Y * N + X], b = h[Y * N + X1], c = h[Y1 * N + X], d = h[Y1 * N + X1];
      const gx = (b - a) * (1 - v) + (d - c) * v, gy = (c - a) * (1 - u) + (d - b) * u;
      const H = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
      dx = dx * .05 - gx * .95; dy = dy * .05 - gy * .95;
      const q = Math.hypot(dx, dy); if (q < 1e-9) break;
      dx /= q; dy /= q; x += dx; y += dy;
      const jx = Math.floor(x), jy = Math.floor(y), s = x - jx, t = y - jy;
      const A = jx & M, B = jy & M, A1 = (A + 1) & M, B1 = (B + 1) & M;
      const nh = h[B * N + A] * (1 - s) * (1 - t) + h[B * N + A1] * s * (1 - t) + h[B1 * N + A] * (1 - s) * t + h[B1 * N + A1] * s * t;
      const dh = nh - H, cap = Math.max(-dh * sp * wa * 4, .0001);
      if (sed > cap || dh > 0) {
        const dep = dh > 0 ? Math.min(dh, sed) : (sed - cap) * .3;
        sed -= dep;
        h[Y * N + X] += dep * (1 - u) * (1 - v); h[Y * N + X1] += dep * u * (1 - v);
        h[Y1 * N + X] += dep * (1 - u) * v; h[Y1 * N + X1] += dep * u * v;
      } else {
        const er = Math.min((cap - sed) * .3, -dh);
        for (let i = 0; i < bo.length; i++) h[((Y + bo[i][1]) & M) * N + ((X + bo[i][0]) & M)] -= er * bw[i];
        sed += er;
      }
      sp = Math.sqrt(Math.max(0, sp * sp - dh * 4)); wa *= .99;
    }
  }
  for (let i = 0; i < h.length; i++) h[i] *= S;
}

// Steep faces shed material until they stand at a believable angle.
function thermal(h, talus, iters) {
  const M = N - 1, nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414]];
  for (let k = 0; k < iters; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i; let best = 0, t = -1; const tl = talus * (1 + .35 * Math.sin(h[o] * .021 + i * .05));
    for (const [a, b, l] of nb) { const q = ((j + b) & M) * N + ((i + a) & M), d = (h[o] - h[q]) / l - tl; if (d > best) { best = d; t = q; } }
    if (t >= 0) { h[o] -= best * .42; h[t] += best * .42; }
  }
}

const say = (t, p) => postMessage({ progress: t, p });

// The finished world is kept in IndexedDB. Raise VERSION whenever this file or roadplan.js changes the terrain.
const VERSION = 'world-3';
const idb = (mode, fn) => new Promise(ok => {
  try {
    const o = indexedDB.open('dkill', 1); o.onupgradeneeded = () => o.result.createObjectStore('w'); o.onerror = () => ok(null);
    o.onsuccess = () => { const t = o.result.transaction('w', mode), r = fn(t.objectStore('w')); t.oncomplete = () => { o.result.close(); ok(r.result); }; t.onerror = t.onabort = () => ok(null); };
  } catch { ok(null); }
});

const RUN = { half: 550, z: -130 };             // must match RUNWAY in base.js
onmessage = async () => {
  const kept = await idb('readonly', s => s.get(VERSION));
  if (kept?.height && kept?.attr) { postMessage(kept, [kept.height.buffer, kept.attr.buffer]); return; }
  say('Raising mountains', .05);
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N, v = j / N;
    const wx = u + .018 * fbm(u, v, 5, 3, 3), wy = v + .018 * fbm(u, v, 5, 3, 91);
    const cont = fbm(wx, wy, 3, 4, 40);
    const m = smooth(-.10, .30, cont);
    const r = ridged(wx, wy, 6, 8, 7);
    const hills = fbm(wx, wy, 10, 6, 120);
    h[j * N + i] = 95 + 330 * cont + hills * 170 + Math.pow(m, 1.25) * Math.pow(r, 1.5) * 2350;
  }
  say('Eroding valleys', .25);
  thermal(h, 19, 9);
  erode(h, 260000);
  thermal(h, 21, 4);

  say('Carving detail', .6);
  const H = new Float32Array(N2 * N2), M = N - 1;
  const cr = (a, b, c, d, t) => b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const row = new Float32Array(4);
  for (let j = 0; j < N2; j++) for (let i = 0; i < N2; i++) {
    const x = i >> 1, y = j >> 1, u = (i & 1) * .5, v = (j & 1) * .5;
    for (let k = 0; k < 4; k++) {
      const o = ((y + k - 1) & M) * N;
      row[k] = u ? cr(h[o + ((x - 1) & M)], h[o + x], h[o + ((x + 1) & M)], h[o + ((x + 2) & M)], u) : h[o + x];
    }
    const z = v ? cr(row[0], row[1], row[2], row[3], v) : row[1];
    const sl = Math.abs(h[y * N + ((x + 1) & M)] - h[y * N + x]) + Math.abs(h[((y + 1) & M) * N + x] - h[y * N + x]);
    const st = Math.min(1, sl / 16);
    H[j * N2 + i] = z + st * ((ridged(i / N2 + z * 3e-5, j / N2, 128, 4, 77) - .45) * 46 + (ridged(i / N2, j / N2 + z * 5e-5, 400, 2, 55) - .4) * 11);
  }

  say('Levelling runways', .75);
  const c2 = WORLD / N2, M2 = N2 - 1, at = (i, j) => H[(j & M2) * N2 + (i & M2)];
  const cand = [];
  for (let k = 0; k < 9000; k++) {
    const i = (rnd() * N2) | 0, j = (rnd() * N2) | 0, z = at(i, j);
    if (z < WATER + 14 || z > 520) continue;
    let mn = 1e9, mx = -1e9;
    for (let a = 0; a < 16; a++) { const q = at(Math.round(i + 11 * Math.cos(a * .3927)), Math.round(j + 11 * Math.sin(a * .3927))); mn = Math.min(mn, q); mx = Math.max(mx, q); }
    // prefer flat ground that has high mountains within a few kilometres
    let view = 0;
    for (let a = 0; a < 12; a++) view = Math.max(view, at(Math.round(i + 260 * Math.cos(a * .5236)), Math.round(j + 260 * Math.sin(a * .5236))));
    if (mn > WATER + 6) cand.push({ i, j, s: (mx - mn) - Math.min(view, 1300) * .012 });
  }
  // Every base has a runway. Its frame: x along the runway, the helipad at the origin, the runway centre line at z = RUN.z.
  // Try 16 directions at each promising site and keep the one that needs least digging and has open air beyond both ends.
  cand.sort((a, b) => a.s - b.s); cand.length = Math.min(cand.length, 1500);
  const world = (p, r, x, z) => at(Math.round(p.i + (x * Math.cos(r) + z * Math.sin(r)) / c2), Math.round(p.j + (-x * Math.sin(r) + z * Math.cos(r)) / c2));
  for (const c of cand) {
    let best = 1e9;
    for (let k = 0; k < 16; k++) {
      const r = k * Math.PI / 8; let s = 0, n = 0, dig = 0;
      for (let x = -RUN.half; x <= RUN.half; x += 70) for (const z of [RUN.z - 40, RUN.z + 40]) { s += world(c, r, x, z); n++; }
      const y = Math.max(WATER + 6, s / n);
      for (let x = -RUN.half; x <= RUN.half; x += 70) for (const z of [RUN.z - 40, RUN.z + 40, 0]) dig += Math.abs(world(c, r, x, z) - y) / n;
      let wall = 0;
      for (const e of [1, -1]) for (let d = 150; d < 3600; d += 90) for (const z of [-60, 60]) wall = Math.max(wall, (world(c, r, e * (RUN.half + d), RUN.z + z) - y - 4) / d * (e > 0 ? 1 : .7));
      const q = dig + Math.max(0, wall - .035) * 420; if (q < best) { best = q; c.rot = r; c.y = y; c.wall = wall; c.dig = dig; }
    }
    c.s = c.s * .35 + best;
  }
  cand.sort((a, b) => a.s - b.s);
  const pads = [], wrap = d => Math.abs(((d + N2 * 1.5) % N2) - N2 / 2);
  for (const c of cand) {
    if (pads.length >= 6) break;
    if (pads.every(p => Math.hypot(wrap(p.i - c.i), wrap(p.j - c.j)) > 520)) pads.push(c);
  }
  // distance in metres from the levelled area: a disc round the helipad and a strip along the runway
  const apart = (p, i, j, disc, long, wide) => {
    const dx = (((i - p.i + N2 * 1.5) % N2) - N2 / 2) * c2, dz = (((j - p.j + N2 * 1.5) % N2) - N2 / 2) * c2, x = dx * Math.cos(p.rot) - dz * Math.sin(p.rot), z = dx * Math.sin(p.rot) + dz * Math.cos(p.rot);
    return Math.min(Math.hypot(x, z) - disc, Math.hypot(Math.max(0, Math.abs(x) - RUN.half - long), Math.max(0, Math.abs(z - RUN.z) - wide)));
  };
  for (const p of pads) {
    const q = Math.ceil((RUN.half + 620) / c2);
    for (let y = -q; y <= q; y++) for (let x = -q; x <= q; x++) {
      const d = Math.max(0, apart(p, p.i + x, p.j + y, 88, 90, 52)); if (d > 480) continue;
      const o = ((p.j + y) & M2) * N2 + ((p.i + x) & M2), e = H[o] - p.y, side = Math.min(470, 90 + Math.abs(e) * 3.2);     // deep cuts get long, gentle sides
      H[o] = p.y + e * smooth(0, side, d);
    }
  }

  say('Building roads', .79);
  const net = planRoads(H, pads.map(p => ({ x: p.i * c2, z: p.j * c2, y: p.y, rot: p.rot })), RUN);

  say('Planting forests', .84);
  const A = new Uint8Array(N2 * N2 * 4);      // normal x, normal z, forest density, hollow (0) .. ridge (255)
  for (let j = 0; j < N2; j++) for (let i = 0; i < N2; i++) {
    const o = j * N2 + i, z = H[o];
    let nx = (at(i - 1, j) - at(i + 1, j)) / (2 * c2), nz = (at(i, j - 1) - at(i, j + 1)) / (2 * c2);
    const l = 1 / Math.hypot(nx, 1, nz); nx *= l; nz *= l;
    const curv = z - (at(i - 5, j) + at(i + 5, j) + at(i, j - 5) + at(i, j + 5)) * .25;
    const u = i / N2, v = j / N2, cl = fbm(u, v, 22, 4, 200);
    let f = smooth(-.22, .12, cl) * smooth(WATER + 3, WATER + 12, z) * (1 - smooth(620, 900, z + cl * 260)) * smooth(.70, .82, l);
    for (const p of pads) if (f) f *= smooth(8, 80, apart(p, i, j, 92, 330, 62));
    if (f) f *= smooth(11, 26, net.dist[o]);
    A[o * 4] = Math.round(nx * 127 + 128); A[o * 4 + 1] = Math.round(nz * 127 + 128);
    A[o * 4 + 2] = Math.round(f * 255); A[o * 4 + 3] = Math.max(0, Math.min(255, 128 + curv * 6));
  }
  const out = { height: H, attr: A, pads: pads.map(p => ({ x: p.i * c2, z: p.j * c2, y: p.y, rot: p.rot })), roads: net.roads, bridges: net.bridges, tunnels: net.tunnels, sites: pads.map(p => [p.dig, p.wall, p.y]) };
  await idb('readwrite', s => { s.clear(); return s.put(out, VERSION); });
  postMessage(out, [H.buffer, A.buffer]);
};
