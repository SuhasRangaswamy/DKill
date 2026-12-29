// The road network: asphalt, bridges and tunnels planned by roadplan.js. Also answers "what is solid here?" for flying.
// Structure frame (bridges and tunnels): s along the axis from the first end, v to the right of it, heights above the road.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD, WATER, patch, wrapDelta, clamp, smoothstep } from './shared.js';
import { BORE } from './roadplan.js';
import { RUNWAY } from './base.js';

const HALF = 5.4, DECK = 6.6, PIECE = 90, SEE = 5200;
const arch = v => Math.abs(v) >= BORE.half ? 0 : BORE.wall + (BORE.top - BORE.wall) * Math.sqrt(1 - (v / BORE.half) ** 2);      // height of the lining

function roadTexture() {
  const w = 256, h = 512, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');         // 10.8 m across, 24 m along
  g.fillStyle = '#56585a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { const v = 58 + Math.random() * 56 | 0; g.fillStyle = `rgba(${v},${v},${v},.34)`; const s = 1 + Math.random() * 2; g.fillRect(Math.random() * w, Math.random() * h, s, s); }
  for (const x of [52, 92, 164, 204]) { g.fillStyle = 'rgba(28,28,28,.13)'; g.fillRect(x - 9, 0, 18, h); }                       // wheel tracks
  for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(38,38,38,.3)'; g.fillRect(20 + Math.random() * 180, Math.random() * h, 20 + Math.random() * 40, 14 + Math.random() * 50); }
  g.fillStyle = '#d8d8d0'; g.fillRect(14, 0, 5, h); g.fillRect(w - 19, 0, 5, h); g.fillStyle = '#d9b130'; g.fillRect(w / 2 - 3, 0, 6, h * .5);
  g.fillStyle = 'rgba(96,88,70,.8)'; for (let i = 0; i < 500; i++) { const s = Math.random() < .5; g.fillRect(s ? Math.random() * 8 : w - Math.random() * 8, Math.random() * h, 4, 5); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.wrapT = THREE.RepeatWrapping; return t;
}
function liningTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#b9b7af'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const v = 130 + Math.random() * 80 | 0; g.fillStyle = `rgba(${v},${v},${v - 6},.22)`; g.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 6, 1 + Math.random() * 3); }
  for (let i = 0; i < 40; i++) { const y = Math.random() * 512; g.fillStyle = 'rgba(60,56,48,.10)'; g.fillRect(Math.random() * 512, y, 4 + Math.random() * 14, 512 - y); }
  g.fillStyle = 'rgba(45,45,44,.75)'; g.fillRect(0, 0, 5, 512); g.fillRect(254, 0, 3, 512); for (let i = 0; i < 8; i++) g.fillRect(0, i * 64, 512, 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

const paint = (g, col) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (l, h, w, x, y, z, col) => paint(new THREE.BoxGeometry(l, h, w).translate(x, y, z), col);            // y: centre
const beam = (a, b, r, col) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), 4, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return paint(g, col); };
// Tilts a finished piece to the gradient. Uprights stay upright.
const lean = (g, k) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + p.getX(i) * k); g.computeVertexNormals(); return g; };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Roads {
  constructor(scene, data, terrain) {
    this.scene = scene; this.terrain = terrain; this.bridges = data.bridges; this.tunnels = data.tunnels; this.roads = data.roads; this.items = []; terrain.roads = this;
    const tex = roadTexture();
    this.road = patch(new THREE.MeshStandardMaterial({ map: tex, roughness: .93, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'road', s => {      // rises with distance so far, coarse terrain never cuts through
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += max(0., length((modelViewMatrix * vec4(position, 1.)).xyz) - 120.) * .0013;');
    });
    this.solidMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 }), 'bridge');
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); this.glow.color.setScalar(6);
    this.lining = new THREE.MeshBasicMaterial({ map: liningTexture(), vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
    this.under = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    // far down a tunnel triangles get smaller than a pixel and edge smoothing would read the baked light beyond their corners
    for (const m of [this.lining, this.under]) m.onBeforeCompile = c => { c.fragmentShader = c.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= clamp(vColor.rgb, .03, 1.2);' + (m === this.lining ? ' diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.105, .078, .043), .92*smoothstep(250., 800., 1./gl_FragCoord.w));' : '')); };
    this.under.color.setScalar(2.1);
    for (const r of data.roads) this.ribbon(r);
    for (const b of this.bridges) { b.rot = Math.atan2(-b.uz, b.ux); b.low = this.approach(b, data.pads); this.bridge(b); }
    for (const t of this.tunnels) { t.rot = Math.atan2(-t.uz, t.ux); this.tunnel(t); }
  }
  add(x, y, z, rot, r, ...meshes) { const G = new THREE.Group(); G.rotation.y = rot; G.position.y = y; G.add(...meshes); this.scene.add(G); this.items.push({ x, z, r, G }); }

  ribbon(r) {
    const n = r.x.length; let a = 0;
    while (a < n - 1) {
      if (r.k[a] === 2 && r.k[a + 1] === 2) { a++; continue; }
      let b = a; while (b < n - 1 && b - a < PIECE && !(r.k[b] === 2 && r.k[b + 1] === 2)) b++; if (b === a) break;
      const m = (a + b) >> 1, cx = r.x[m], cz = r.z[m], pos = [], uv = [], idx = [], nor = [];
      for (let i = a; i <= b; i++) {
        const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1), l = Math.hypot(r.x[q] - r.x[p], r.z[q] - r.z[p]) || 1, tx = (r.x[q] - r.x[p]) / l, tz = (r.z[q] - r.z[p]) / l, g = (r.y[q] - r.y[p]) / l, u = 1 / Math.hypot(1, g);
        for (const s of [-1, 1]) { pos.push(r.x[i] - cx - tz * s * HALF, r.y[i] + .1, r.z[i] - cz + tx * s * HALF); uv.push(s * .5 + .5, i * 4 / 24); nor.push(-tx * g * u, u, -tz * g * u); }
        if (i > a) { const k = (i - a) * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
      }
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G.setIndex(idx.reverse());
      const M = new THREE.Mesh(G, this.road); M.receiveShadow = true; this.add(cx, 0, cz, 0, 200, M); a = b;
    }
  }

  // Does a bridge cross the airspace in front of a runway? Then it gets no towers.
  approach(b, pads) {
    for (const p of pads) for (let s = 0; s <= b.L; s += 20) { const dx = wrapDelta(b.x + b.ux * s - p.x), dz = wrapDelta(b.z + b.uz * s - p.z), c = Math.cos(p.rot), q = Math.sin(p.rot), u = dx * c - dz * q, v = dx * q + dz * c; if (Math.abs(u) < 3600 && Math.abs(v - RUNWAY.z) < 330) return true; }
    return false;
  }
  bridge(b) {
    const L = b.L, P = [], E = [], C = 0x9b9c97, D = 0x7e807d, low = (s, v = 0) => this.terrain.height(b.x + b.ux * s - b.uz * v, b.z + b.uz * s + b.ux * v) - b.y - b.g * s;
    b.solid = []; const n = Math.ceil(L / 24), l = L / n;
    for (let i = 0; i < n; i++) {
      const x = (i + .5) * l; P.push(box(l, .7, DECK * 2, x, -.36, 0, C), box(l, 1.9, 6.4, x, -1.6, 0, D));
      for (const s of [-1, 1]) { P.push(box(l, .25, .4, x, 1.0, s * 6.2, 0xb9bab4), box(l, .5, .5, x, .2, s * 6.2, C)); for (let k = 0; k < 6; k++) P.push(box(.22, .8, .22, i * l + (k + .5) * l / 6, .6, s * 6.2, 0x6c6f70)); }
      if (i % 2) for (const s of [-1, 1]) E.push(box(.3, .16, .3, x, 1.2, s * 6.2, 0xffd9a0));
    }
    for (const x of [-4, L + 4]) P.push(box(10, 7, DECK * 2, x, -3.6, 0, D));
    const tall = L > 600 && !b.low, piers = []; const skip = tall ? [L * .27, L * .73] : [];
    const step = tall ? 72 : 46, m = Math.max(1, Math.round(L / step)); for (let i = 1; i < m; i++) { const x = i * L / m; if (tall && x > skip[0] - 30 && x < skip[1] + 30 || low(x) > -7) continue; piers.push(x); }
    for (const x of piers) { const y = Math.min(low(x, -5), low(x), low(x, 5)) - 5, h = -2.5 - y; P.push(box(3.4, 1.5, 11, x, -3.1, 0, C), box(2.4, h, 6, x, y + h / 2, 0, C)); b.solid.push([x, 0, 1.7, 3.6, 0]); }
    if (tall) {
      const span = skip[1] - skip[0], top = clamp(span * .21, 62, 112), W = 0xc3c5c0; b.top = top + 4;
      for (const x of skip) {
        const y = Math.min(low(x, -9), low(x), low(x, 9)) - 6;
        for (const s of [-1, 1]) { P.push(box(4.4, top - y, 3, x, (top + y) / 2, s * 9, W)); b.solid.push([x, s * 9, 2.2, 1.5, top]); E.push(box(.9, .9, .9, x, top + .8, s * 9, 0xff2814)); }
        P.push(box(4, 2.6, 21, x, -3.9, 0, W), box(3.4, 3, 18, x, top - 4, 0, W), box(3, 2.4, 18, x, top * .62, 0, W)); if (y < -30) P.push(box(9, 5, 27, x, Math.max(y + 3, WATER - b.y - b.g * x), 0, D));
        const reach = Math.min(span / 2 - 8, x - 10 > 0 ? 1e9 : 1e9), c = Math.max(6, Math.round(reach / 24));
        for (let k = 1; k <= c; k++) for (const e of [-1, 1]) { const d = k * (span / 2 - 6) / c, q = x + e * d; if (q < 4 || q > L - 4) continue; for (const s of [-1, 1]) P.push(beam(V(x, top - 5 - (c - k) * 2.1, s * 8.6), V(q, .4, s * 6.4), .19, 0xe2e4e0)); }
      }
    }
    const G = new THREE.Mesh(lean(mergeGeometries(P), b.g), this.solidMat), H = new THREE.Mesh(lean(mergeGeometries(E), b.g), this.glow); G.castShadow = G.receiveShadow = true; this.add(b.x, b.y, b.z, b.rot, L, G, H);
  }

  tunnel(t) {
    const L = t.L, rows = Math.round(L / 4), prof = [[-BORE.half, 0]]; for (let i = 0; i <= 18; i++) { const v = -BORE.half * Math.cos(i / 18 * Math.PI); prof.push([v, i === 0 || i === 18 ? BORE.wall : arch(v)]); } prof.push([BORE.half, 0]);
    // light from the lamps, worked out once per vertex, with daylight reaching in at both ends
    const GAP = 32, lamps = []; for (let s = 16; s < L - 8; s += GAP) lamps.push(s);
    const lit = (s, v, y) => { let e = .035; const k = Math.round((s - 16) / GAP); for (let i = k - 1; i <= k + 1; i++) { const q = lamps[i]; if (q === undefined) continue; for (const w of [-1, 1]) { const d2 = (s - q) ** 2 + (v - w * 12.5) ** 2 + (y - 18) ** 2; e += 13 / (d2 + 26); } } const d = Math.min(s, L - s); return [e * 1.0 + .5 * Math.exp(-d / 11), e * .80 + .53 * Math.exp(-d / 11), e * .52 + .58 * Math.exp(-d / 11)]; };
    const sheet = (pts, u, scale) => { const pos = [], col = [], uv = [], idx = [], W = pts.length; for (let r = 0; r <= rows; r++) { const s = -.4 + (L + .8) * r / rows; let run = 0; pts.forEach(([v, y], i) => { if (i) run += Math.hypot(v - pts[i - 1][0], y - pts[i - 1][1]); pos.push(s, y, v); col.push(...lit(s, v, y)); uv.push(...u(s, run)); if (r && i) { const k = r * W + i; idx.push(k - W - 1, k - W, k - 1, k - 1, k - W, k); } }); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return lean(g, t.g); };
    const wall = new THREE.Mesh(sheet(prof, (s, r) => [s / 8, r / 16]), this.lining), F = []; for (let i = 0; i <= 8; i++) F.push([-BORE.half + i * BORE.half / 4, 0]); const floor = new THREE.Mesh(sheet(F, (s, r) => [s / 16, r / 16]), this.lining);
    const road = new THREE.Mesh(sheet([-1, -.5, 0, .5, 1].map(k => [k * HALF, .08]), (s, r) => [r / (2 * HALF), s / 24]), this.under); this.under.side = THREE.DoubleSide;
    const E = []; for (const s of lamps) for (const w of [-1, 1]) E.push(box(3.4, .22, .7, s, arch(12.5) - .35, w * 12.5, 0xffc37a));
    // portals: a concrete block around the opening, with lights along the edge of the arch
    const shape = new THREE.Shape(); shape.moveTo(-BORE.block, -8); shape.lineTo(BORE.block, -8); shape.lineTo(BORE.block, BORE.lid - 3); shape.lineTo(BORE.block - 6, BORE.lid); shape.lineTo(-BORE.block + 6, BORE.lid); shape.lineTo(-BORE.block, BORE.lid - 3); shape.closePath();
    const hole = new THREE.Path(); [[-BORE.half * 1.07, -.6], ...prof.slice(1, -1).map(([v, y]) => [v * 1.07, y * 1.04]), [BORE.half * 1.07, -.6]].forEach(([v, y], i) => i ? hole.lineTo(v, y) : hole.moveTo(v, y)); hole.closePath(); shape.holes.push(hole);
    const ring = new THREE.Shape(); const o = 1.09; [[-BORE.half * o, 0], ...prof.slice(1, -1).map(([v, y]) => [v * o, y * 1.05]), [BORE.half * o, 0]].forEach(([v, y], i) => i ? ring.lineTo(v, y) : ring.moveTo(v, y)); [[BORE.half, 0], ...prof.slice(1, -1).reverse(), [-BORE.half, 0]].forEach(([v, y]) => ring.lineTo(v, y)); ring.closePath();
    const P = [], ext = (s, d, x, col) => { const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 1 }); g.rotateY(Math.PI / 2); g.translate(x, 0, 0); return paint(g, col); };                       // shape x becomes -v: the outline is symmetrical
    for (const [x, x1] of [[-.6, -1.4], [L + .6 - 25, L + .4]]) { P.push(ext(shape, 25, x, 0x9a9b95), ext(ring, 1, x1, 0xc9cac4)); const f = x < 0 ? -1.6 : L + 1.6; for (const s of [-1, 1]) for (let y = 3; y < BORE.lid - 4; y += 5) P.push(box(.35, .18, 11, f - (x < 0 ? -.9 : .9), y, s * 28, 0x7d7f7b)); for (let i = 1; i < prof.length - 1; i += 2) E.push(box(.4, .4, .4, f, prof[i][1] * 1.025, prof[i][0] * 1.045, 0xffb040)); }
    const body = new THREE.Mesh(lean(mergeGeometries(P), t.g), this.solidMat), glow = new THREE.Mesh(lean(mergeGeometries(E), t.g), this.glow); body.castShadow = body.receiveShadow = wall.castShadow = true;      // the lining keeps the sun out
    this.add(t.x, t.y, t.z, t.rot, L, wall, floor, road, body, glow);
  }

  update(p) { for (const i of this.items) { const x = p.x + wrapDelta(i.x - p.x), z = p.z + wrapDelta(i.z - p.z); i.G.visible = Math.hypot(x - p.x, z - p.z) - i.r < SEE; i.G.position.x = x; i.G.position.z = z; } }

  // ---- questions the game asks
  at(list, x, z, side, ends) { for (const t of list) { const dx = wrapDelta(x - t.x), dz = wrapDelta(z - t.z), s = dx * t.ux + dz * t.uz; if (s < -ends || s > t.L + ends) continue; const v = dz * t.ux - dx * t.uz; if (Math.abs(v) < side) return { t, s, v, y: t.y + t.g * s }; } return null; }
  // Road level inside a tunnel for something at height y, or null when it is not in one.
  bore(x, z, y, side = BORE.half) { const q = this.at(this.tunnels, x, z, side, .5); return q && y < q.y + BORE.lid + 2 && y > q.y - 8 ? q : null; }
  // 0 in the open, 1 well inside a tunnel.
  dark(p) { const q = this.bore(p.x, p.z, p.y); return q ? smoothstep(0, 30, Math.min(q.s, q.t.L - q.s)) : 0; }
  deck(x, z, y) { const q = this.at(this.bridges, x, z, DECK, 8); return q && y > q.y - 1.5 ? q.y + .06 : -1e9; }
  // Is a point inside concrete or rock? Returns what it hit.
  hit(p) {
    const q = this.at(this.tunnels, p.x, p.z, BORE.block, .6); if (q && p.y < q.y + BORE.lid && p.y > q.y - 1 && (Math.abs(q.v) > BORE.half - .2 || p.y > q.y + arch(q.v) - .2)) return { kind: 'tunnel', ...q };
    const b = this.at(this.bridges, p.x, p.z, 12, 2); if (!b) return null; const h = p.y - b.y; if (Math.abs(b.v) < DECK && h < -.4 && h > -2.7) return { kind: 'bridge', ...b };
    for (const [s, v, a, c, top] of b.t.solid) if (Math.abs(b.s - s) < a && Math.abs(b.v - v) < c && h < top) return { kind: 'bridge', ...b }; return null;
  }
  // What an autopilot should stay above near a bridge: the deck, or the tower tops.
  roof(x, z, y) { const q = this.at(this.bridges, x, z, 16, 10); if (!q) return -1e9; if (q.t.top) for (const [s, , , , top] of q.t.solid) if (top && Math.abs(q.s - s) < 16) return q.y + top; return y > q.y - 9 ? q.y : -1e9; }
  // Beginner mode: a tunnel straight ahead (or around us) and the line through its middle.
  guide(p, yaw, reach, lean = .3) {
    const ax = -Math.sin(yaw), az = -Math.cos(yaw); let best = null;
    for (const t of this.tunnels) {
      const dx = wrapDelta(p.x - t.x), dz = wrapDelta(p.z - t.z), s = dx * t.ux + dz * t.uz; if (s < -reach || s > t.L + reach) continue;
      const v = dz * t.ux - dx * t.uz, c = ax * t.ux + az * t.uz, e = c >= 0 ? 1 : -1, d = e > 0 ? -s : s - t.L, y = t.y + t.g * s, mid = y + 10.5;                     // d: distance still to go to the opening
      if (d < -t.L - 25) continue; const inside = s > -4 && s < t.L + 4 && Math.abs(v) < BORE.half && p.y < y + BORE.top;
      if (!inside) { if (d < 0 || Math.abs(c) < .86) continue; const m = e > 0 ? 0 : t.L, to = Math.atan2(-v * e, d + 40), look = Math.asin(clamp((ax * -t.uz + az * t.ux) * e, -1, 1)); if (Math.abs(to - look) > .24 + 20 / (d + 60) || Math.abs(v) > 11 + d * lean || Math.abs(p.y - (t.y + t.g * m) - 11) > 14 + d * .26) continue; }
      if (!inside && d > 10) {                                                             // only with open air all the way to the opening
        const m = e > 0 ? 0 : t.L, ox = t.x + t.ux * m, oz = t.z + t.uz * m, oy = t.y + t.g * m + 10, dx = wrapDelta(ox - p.x), dz = wrapDelta(oz - p.z); let shut = false;
        for (let k = 1; k < 16 && !shut; k++) { const f = k / 16; if (this.terrain.height(p.x + dx * f, p.z + dz * f) > p.y + (oy - p.y) * f - 5) shut = true; } if (shut) continue;
      }
      if (!best || d < best.d) best = { t, e, d, v, s, inside, y: d > 0 ? mid - t.g * s + t.g * (e > 0 ? 0 : t.L) : mid, ux: t.ux * e, uz: t.uz * e, g: d > 0 ? 0 : t.g * e, yaw: Math.atan2(-t.ux * e, -t.uz * e), side: v * e };
    }
    return best;
  }
  // Keeps the chase camera inside the tunnel.
  camera(c, h) { const q = this.bore(h.x, h.z, h.y); if (!q) return; const k = this.at(this.tunnels, c.x, c.z, 60, 0); if (!k) return; const v = clamp(k.v, -14, 14), m = v - k.v; c.x += -k.t.uz * m; c.z += k.t.ux * m; c.y = clamp(c.y, k.y + 1.6, k.y + arch(v) - 1.6); }
  // Lines for the maps, in world units.
  draw(g, k) {
    g.lineJoin = 'round'; for (const r of this.roads) for (const pass of [0, 1]) { let a = 0; const n = r.x.length; while (a < n - 1) { const t = r.k[a + 1]; let b = a + 1; while (b < n - 1 && r.k[b + 1] === t) b++; const ox = Math.floor(r.x[a] / WORLD) * WORLD, oz = Math.floor(r.z[a] / WORLD) * WORLD; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { g.beginPath(); for (let q = a; q <= b; q += q + 4 > b && q < b ? b - q : 4) { g.lineTo((r.x[q] - ox + i * WORLD) * k, (r.z[q] - oz + j * WORLD) * k); if (q === b) break; } g.setLineDash(t === 2 && pass ? [4, 3] : []); g.strokeStyle = pass ? ['#cfc7a8', '#ffffff', '#ffb040'][t] : 'rgba(20,22,20,.75)'; g.lineWidth = pass ? 1.6 : 3.4; g.stroke(); } a = b; } } g.setLineDash([]);
  }
}
