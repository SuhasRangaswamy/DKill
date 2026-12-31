// Small wooden landing decks on wooded hillsides and high on the mountains, each with a bundle of logs waiting to be flown to the sawmill.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD, WATER, patch, wrapDelta } from './shared.js';
import { Kit } from './drones.js';

const WOOD = 0x7a5a38, LOG = 0x5f4329, CUT = 0xc39a62, BARK = 0x4a3422, DARK = 0x1d2023, METAL = 0x9aa0a4;
const HALF = 7.5, RACK = [7.5, 13, 4.5], CLEAR = 38;           // half width of the landing deck; rack for the logs beside it (from, to, half length); felled area
export const LOAD_AT = 10.3;                                   // the logs lie this far from the middle of the deck
// name, height range, and for the mountains: bare ground is fine there
const SPOTS = [['Spruce Slope', 90, 190], ['Fallen Pine', 140, 260], ['Cedar Hollow', 180, 320], ['Bearclaw Hill', 240, 400], ['Timber Ridge', 300, 480],
  ['Larch Saddle', 500, 680, 1], ['Granite Shoulder', 680, 880, 1], ['Snowline Deck', 880, 1120, 1], ['Glacier Steps', 1120, 1500, 1]];

function planks() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#3a2a1a'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 20; i++) { const v = 104 + Math.random() * 38 | 0; g.fillStyle = `rgb(${v + 24},${v},${v - 36})`; g.fillRect(0, i * 25.6 + 1.5, 512, 23); for (let k = 0; k < 46; k++) { g.fillStyle = 'rgba(40,26,14,.15)'; g.fillRect(Math.random() * 512, i * 25.6 + 2 + Math.random() * 21, 30 + Math.random() * 110, 1); } g.fillStyle = 'rgba(20,14,8,.6)'; for (const x of [10, 170, 340, 500]) { g.fillRect(x, i * 25.6 + 7, 3, 3); g.fillRect(x, i * 25.6 + 17, 3, 3); } }
  g.strokeStyle = 'rgba(240,238,230,.85)'; g.lineWidth = 11; g.strokeRect(26, 26, 460, 460); g.fillStyle = 'rgba(240,238,230,.85)'; g.fillRect(196, 176, 26, 160); g.fillRect(290, 176, 26, 160); g.fillRect(196, 243, 120, 26);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return patch(new THREE.MeshStandardMaterial({ map: t, roughness: .92 }), 'logging-deck');
}

// A bundle of trunks lying along z, with pale sawn ends.
export function bundle(k, rows, len, at = [0, 0, 0], r = .36, turn = 0) {
  const c = Math.cos(turn), s = Math.sin(turn); let y = r, i = 0;
  rows.forEach(n => { for (let j = 0; j < n; j++) { const u = (j - (n - 1) / 2) * r * 2.04, R = r * (.9 + (i * 37 % 10) * .012), l = len * (.93 + (i * 53 % 10) * .012), p = [at[0] + u * c, at[1] + y, at[2] - u * s]; k.cyl(R * .92, R, l, i % 3 ? LOG : BARK, p, [Math.PI / 2, 0, turn], 10); k.cyl(R * .82, R * .82, l + .03, CUT, p, [Math.PI / 2, 0, turn], 10); i++; } y += r * 1.76; });
  return y - r * .76;
}

export class Logging {
  constructor(scene, T, bases, list, roads, mill) {
    this.scene = scene; this.T = T; this.list = []; const S = 64, N = WORLD / S, far = (x, z, a, b) => Math.hypot(wrapDelta(x - a), wrapDelta(z - b)), pts = SPOTS.map(() => []);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * S, z = j * S, h = T.height(x, z); if (h < 90 || h > 1500) continue;
      const gx = (T.height(x + 14, z) - T.height(x - 14, z)) / 28, gz = (T.height(x, z + 14) - T.height(x, z - 14)) / 28, s = Math.hypot(gx, gz); if (s < .26 || s > .55) continue;
      const D = far(x, z, mill.home.x, mill.home.z); if (D < 1500 || D > 8500) continue;
      let rough = 0, wood = 0, steep = 0; for (let a = 0; a < 8; a++) { const c = Math.cos(a * .785), q = Math.sin(a * .785); rough = Math.max(rough, Math.abs(T.height(x + c * 14, z + q * 14) - h - (gx * c + gz * q) * 14)); steep = Math.max(steep, T.height(x + c * 45, z + q * 45) - h); wood += T.attrAt(x + c * 60, z + q * 60, 2) / 8; }
      if (rough > 2 || steep > 34) continue;
      SPOTS.forEach(([, lo, hi, bare], k) => { if (h >= lo && h <= hi && (bare || wood >= 70 && s <= .48 && rough <= 1.6 && steep <= 28 && D <= 6000)) pts[k].push([Math.abs(s - .37) * 2 + rough * .2 - (bare ? 0 : wood / 255) + Math.abs(D - 3200) / 6000, x, z, gx, gz]); });
    }
    SPOTS.forEach(([name], k) => {
      pts[k].sort((a, b) => a[0] - b[0]);
      for (const [, x, z, gx, gz] of pts[k]) { if (bases.pads.some(b => far(x, z, b.x, b.z) < 900) || list.some(b => far(x, z, b.home.x, b.home.z) < 700) || this.list.some(b => far(x, z, b.home.x, b.home.z) < 1100) || roads.some(q => far(x, z, q[0], q[1]) < 80)) continue; this.list.push(this.build(name, x, z, Math.atan2(-gx, -gz))); break; }
    });
  }
  // rot turns the deck so that its own z axis points down the hill; the logs lie at the side, on the same contour.
  build(name, x, z, rot) {
    const T = this.T, c = Math.cos(rot), s = Math.sin(rot), W = (u, v) => [x + u * c + v * s, z - u * s + v * c], H = (u, v) => T.height(...W(u, v)), k = new Kit(), ob = [];
    let top = -1e9; for (let u = -HALF; u <= RACK[1]; u += 1.5) for (let v = -HALF; v <= HALF; v += 1.5) if (u <= HALF || Math.abs(v) <= RACK[2]) top = Math.max(top, H(u, v));
    const y = top + 1.1, bare = T.attrAt(x + 24, z, 2) + T.attrAt(x - 24, z, 2) + T.attrAt(x, z + 24, 2) + T.attrAt(x, z - 24, 2) < 60, g = (u, v) => H(u, v) - y;
    for (let u = -44; u <= 44; u += 4) for (let v = -44; v <= 44; v += 4) if (Math.hypot(u, v) < CLEAR + 4) { const C = WORLD / 2048, i = Math.round((x + u) / C) & 2047, j = Math.round((z + v) / C) & 2047; T.attr[(j * 2048 + i) * 4 + 2] = 0; }
    // frame: planks, beams, round posts down to the slope and slanted braces
    const B = 2 * HALF, L = RACK[1] - RACK[0], m = (RACK[0] + RACK[1]) / 2; k.box(B, .16, B, WOOD, [0, -.10, 0]); k.box(L, .18, 2 * RACK[2], WOOD, [m, -.09, 0]);
    for (const v of [-7, -3.5, 0, 3.5, 7]) k.cyl(.19, .19, B + .7, LOG, [0, -.36, v], [0, 0, Math.PI / 2], 8); for (const v of [-3.8, 0, 3.8]) k.cyl(.17, .17, L, LOG, [m, -.36, v], [0, 0, Math.PI / 2], 8);
    for (const e of [-1, 1]) { k.box(B + .3, .2, .2, LOG, [0, .02, e * (HALF + .05)]); k.box(L, .2, .2, LOG, [m, .02, e * RACK[2]]); } k.box(.2, .2, B, LOG, [-HALF - .05, .02, 0]); k.box(.24, .34, 2 * RACK[2], LOG, [RACK[1], .08, 0]);
    const post = (u, v) => { const b = g(u, v) - .8; k.cyl(.21, .25, -b, LOG, [u, b / 2 - .4, v], undefined, 8); return b; };
    for (const u of [-7, -2.4, 2.4, 7]) { for (const v of [-7, -3.5, 0, 3.5, 7]) post(u, v); for (const [p, q] of [[7, 3.5], [3.5, 0]]) if (g(u, p) < -2.6) k.rod([u, g(u, p) + .4, p], [u, -.4, q], .11, .11, LOG); }
    for (const v of [-3.8, 0, 3.8]) post(12.4, v); for (const [p, q] of [[-7, -2.4], [2.4, 7]]) if (g(p, 7) < -2.6) k.rod([p, g(p, 7) + .5, 7], [q, -.4, 7], .1, .1, LOG);
    // steps on the uphill side, corner lamps, wind sock
    { const a = g(0, -HALF - 2.2), n = Math.max(2, Math.ceil(-a / .3)); for (let i = 0; i < n; i++) k.box(1.6, .1, .34, WOOD, [-4, a * (i + .5) / n, -HALF - .2 - 2 * (i + .5) / n]); }
    for (const [u, v] of [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF], [RACK[1], RACK[2]], [RACK[1], -RACK[2]]]) k.light(.13, 0x5cff9a, [u, .18, v]);
    { const u = -13, v = -13, q = g(u, v); k.cyl(.06, .08, 5, METAL, [u, q + 2.3, v]); k.add(new THREE.CylinderGeometry(.2, .52, 2.6, 10, 1, true), 0xe8590c, [u + 1.4, q + 4.7, v + .3], [-.4, 0, Math.PI / 2 - .12]); }
    // felled ground: stumps, and piles stacked along the slope
    let seed = (Math.abs(x * 7 + z * 13) | 0) % 2147483646 + 1; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647;
    for (let i = 0; i < (bare ? 0 : 46); i++) { const a = rnd() * 6.283, r = 17 + rnd() * (CLEAR - 17), u = Math.cos(a) * r, v = Math.sin(a) * r, q = g(u, v), R = .24 + rnd() * .22; if (Math.abs(u) < 14 && v > 15 && v < 27) continue; k.cyl(R, R * 1.25, 1.1, BARK, [u, q + .1, v], undefined, 9); k.cyl(R * .9, R * .9, .04, CUT, [u, q + .66, v], undefined, 9); }
    for (let i = 0; i < (bare ? 0 : 6); i++) { const a = rnd() * 6.283, r = 20 + rnd() * 14, u = Math.cos(a) * r, v = Math.sin(a) * r; const l = 5 + rnd() * 4, w = l / 2, e = g(u - w, v), f = g(u + w, v); k.rod([u - w, e + .25, v], [u + w, f + .25, v], .3, .2, i & 1 ? BARK : LOG); }
    for (const [u, v] of [[-5, 21], [6, 23]]) { const q = Math.max(g(u - 3.5, v), g(u + 3.5, v), g(u, v)) - .1; bundle(k, [6, 5, 4], 7.5, [u, q, v], .34, Math.PI / 2); for (const e of [-2.4, 2.4]) k.cyl(.12, .14, 5, BARK, [u + e, q + .1, v + 2.3], undefined, 7); }
    this.mat ||= patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide }), 'logging'); this.glow ||= new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); this.glow.color.setScalar(5); this.top ||= planks();
    const G = new THREE.Group(), a = new THREE.Mesh(mergeGeometries(k.g), this.mat), b = new THREE.Mesh(mergeGeometries(k.glow), this.glow), d = new THREE.Mesh(new THREE.PlaneGeometry(B, B).rotateX(-Math.PI / 2), this.top); a.castShadow = a.receiveShadow = d.receiveShadow = true;
    const e = new THREE.Mesh(new THREE.PlaneGeometry(L, 2 * RACK[2]).rotateX(-Math.PI / 2), this.top), uv = e.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, .08 + uv.getX(i) * .28, .08 + uv.getY(i) * .55); e.position.set(m, .005, 0); e.receiveShadow = true;
    const q = new Kit(); bundle(q, [3, 2], 7.4, [LOAD_AT, 0, 0], .4); const idle = new THREE.Mesh(mergeGeometries(q.g), this.mat); idle.castShadow = idle.receiveShadow = true;        // logs for show, hidden where the real load waits
    G.add(a, b, d, e, idle); G.position.set(x, y, z); G.rotation.y = rot; this.scene.add(G);
    return { name, x, y, z, rot, c, s, home: { x, z }, G, idle, slope: true };
  }
  world(o, u, v) { return [o.x + u * o.c + v * o.s, o.z - u * o.s + v * o.c]; }
  inside(o, x, z, m = 0) { const p = x - o.x, q = z - o.z; if (Math.abs(p) > 20 || Math.abs(q) > 20) return false; const u = p * o.c - q * o.s, v = p * o.s + q * o.c; return Math.abs(v) <= HALF + m && u >= -HALF - m && u <= HALF + m || Math.abs(v) <= RACK[2] + m && u > 0 && u <= RACK[1] + m; }
  update(p) { for (const o of this.list) { o.x = p.x + wrapDelta(o.home.x - p.x); o.z = p.z + wrapDelta(o.home.z - p.z); o.G.position.set(o.x, o.y, o.z); o.idle.visible = o !== this.taken; o.G.visible = Math.hypot(o.x - p.x, o.z - p.z) < 3500; } }
  deck(x, z, y = 1e9) { for (const o of this.list) if (y > o.y - 2 && this.inside(o, x, z, .3)) return o.y; return -1e9; }
  hit(p, r) { for (const o of this.list) if (p.y < o.y - 1 && this.inside(o, p.x, p.z, r * .5)) return true; return false; }      // flown into the posts from below
}
