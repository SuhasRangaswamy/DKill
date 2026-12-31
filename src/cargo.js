// Free flight: remote outposts with landing platforms, and cargo to bring there. Helicopters carry a load on a sling;
// the Mustang, which cannot stop in the air, drops parcels by parachute.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD, WATER, U, patch, clamp, damp, wrapDelta } from './shared.js';
import { Kit } from './drones.js';
import { Logging, LOAD_AT, bundle } from './logging.js';

const WOOD = 0x7a5a38, LOG = 0x5f4329, STONE = 0x77756f, SNOW = 0xe4e9ee, RED = 0xa8321f, SLATE = 0x3c4248, GREEN = 0x3f5c46, METAL = 0x9aa0a4, DARK = 0x1d2023, WARM = 0xffb765, PAD = 12;
// name, height range, what makes a good place (lower is better), buildings
const PLACES = [
  { name: 'Eagle Summit', kind: 'hut', lo: 950, hi: 9999, rate: (h, s) => -h, peak: true },
  { name: 'Frostline Station', kind: 'station', lo: 820, hi: 1250, rate: (h, s) => s * 900 },
  { name: 'Stormwatch Ridge', kind: 'mast', lo: 560, hi: 900, rate: (h, s, up) => -up * 9 + s * 200, peak: true },
  { name: 'High Meadow', kind: 'farm', lo: 330, hi: 620, rate: (h, s) => s * 900 },
  { name: 'Pinewood Camp', kind: 'camp', lo: 110, hi: 330, rate: (h, s, up, f) => s * 900 - f * 60 },
  { name: 'Lakeside Village', kind: 'village', lo: 42.5, hi: 58, rate: (h, s) => s * 900 + h },
  { name: 'Valley Sawmill', kind: 'sawmill', lo: 43, hi: 150, rate: (h, s, up, f) => s * 900 - f * 40 + h * .2 },
];
const deckMat = () => {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#8d7350'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 22; i++) { const v = 100 + Math.random() * 40 | 0; g.fillStyle = `rgb(${v + 22},${v},${v - 34})`; g.fillRect(0, i * 23.3, 512, 21); for (let k = 0; k < 40; k++) { g.fillStyle = 'rgba(40,26,14,.13)'; g.fillRect(Math.random() * 512, i * 23.3 + Math.random() * 20, 30 + Math.random() * 90, 1); } }
  g.strokeStyle = '#f0eee6'; g.lineWidth = 13; g.beginPath(); g.arc(256, 256, 224, 0, 7); g.stroke(); g.strokeStyle = '#e8590c'; g.lineWidth = 10; g.beginPath(); g.arc(256, 256, 130, 0, 7); g.stroke(); g.fillStyle = '#f0eee6'; g.fillRect(200, 180, 26, 152); g.fillRect(286, 180, 26, 152); g.fillRect(200, 243, 112, 26);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return patch(new THREE.MeshStandardMaterial({ map: t, roughness: .9 }), 'outpost-deck');
};
export class Outposts {
  constructor(scene, terrain, bases, roads) {
    const T = terrain, S = 64, N = WORLD / S, list = this.list = []; const pts = PLACES.map(() => []);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * S, z = j * S, h = T.height(x, z); if (h < 42) continue; const e = [T.height(x + 18, z), T.height(x - 18, z), T.height(x, z + 18), T.height(x, z - 18)], s = Math.max(...e.map(q => Math.abs(q - h))) / 18; let up = null;
      PLACES.forEach((P, k) => { if (h < P.lo || h > P.hi || e.some(q => q < WATER + 1)) return; if (up === null) { up = 0; for (let a = 0; a < 8; a++) up += (h - T.height(x + Math.cos(a * .785) * 160, z + Math.sin(a * .785) * 160)) / 8; } if (P.peak && (s > .75 || up < 20) || !P.peak && s > .4) return; pts[k].push([P.rate(h, s, up, T.attrAt(x, z, 2) / 255), x, z]); });
    }
    const road = []; for (const r of roads.roads) for (let i = 0; i < r.x.length; i += 10) road.push([r.x[i], r.z[i]]);
    PLACES.forEach((P, k) => {
      pts[k].sort((a, b) => a[0] - b[0]); const far = (x, z, a, b) => Math.hypot(wrapDelta(x - a), wrapDelta(z - b));
      for (const [, x, z] of pts[k]) { if (bases.pads.some(b => far(x, z, b.x, b.z) < 1300) || list.some(b => far(x, z, b.x, b.z) < 2200) || road.some(q => far(x, z, q[0], q[1]) < 90)) continue; list.push(this.build(scene, T, P, x, z)); break; }
    });
    this.mill = list.find(o => o.kind === 'sawmill'); this.woods = new Logging(scene, T, bases, list, road, this.mill || list[0]);
    U.uAttr.value.needsUpdate = true;
  }
  build(scene, T, P, x, z) {
    // the platform stands level on the highest ground beneath it; no trees close by
    let top = -1e9, low = 1e9; for (let r = 0; r <= PAD; r += 3) for (let a = 0; a < 12; a++) { const h = T.height(x + Math.cos(a / 12 * 6.283) * r, z + Math.sin(a / 12 * 6.283) * r); top = Math.max(top, h); low = Math.min(low, h); }
    for (let u = -52; u <= 52; u += 4) for (let v = -52; v <= 52; v += 4) if (Math.hypot(u, v) < 52) { const C = WORLD / 2048, i = Math.round((x + u) / C) & 2047, j = Math.round((z + v) / C) & 2047; T.attr[(j * 2048 + i) * 4 + 2] = 0; }
    const y = top + .7, k = new Kit(), ob = []; k.cyl(PAD + .1, PAD + .3, .7, LOG, [0, -.37, 0], undefined, 40); for (let a = 0; a < 14; a++) { const q = a / 14 * 6.283, c = Math.cos(q) * (PAD - 1), s = Math.sin(q) * (PAD - 1), g = T.height(x + c, z + s) - y - 1; k.cyl(.22, .26, -g, LOG, [c, g / 2 - .3, s], undefined, 8); k.light(.13, 0x5cff9a, [Math.cos(q) * (PAD - .3), .12, Math.sin(q) * (PAD - .3)]); }
    const at = (u, v) => { let m = 1e9, M = -1e9; for (const [a, b] of [[-3, -3], [3, -3], [3, 3], [-3, 3], [0, 0]]) { const h = T.height(x + u + a, z + v + b); m = Math.min(m, h); M = Math.max(M, h); } return { g: M - y, m: m - y }; };
    const turn = (u, v, r, a, b) => [u + a * Math.cos(r) + b * Math.sin(r), v - a * Math.sin(r) + b * Math.cos(r)];
    const house = (u, v, w, d, h, wall, roof, r = 0, snow = false) => {
      const { g, m } = at(u, v), Q = (a, b, yy) => { const [p, q] = turn(u, v, r, a, b); return [p, g + yy, q]; }; k.box(w + .5, g - m + 2.2, d + .5, STONE, [u, (g + m) / 2 - .9, v], [0, r, 0]); k.box(w, h, d, wall, Q(0, 0, h / 2 + .2), [0, r, 0]);
      const s = new THREE.Shape(); s.moveTo(-w / 2 - .5, 0); s.lineTo(w / 2 + .5, 0); s.lineTo(0, w * .42); s.closePath(); k.add(new THREE.ExtrudeGeometry(s, { depth: d + .8, bevelEnabled: false }).translate(0, 0, -d / 2 - .4), snow ? SNOW : roof, Q(0, 0, h + .2), [0, r, 0]); k.box(.7, 1.6, .7, STONE, Q(w * .22, d * .2, h + w * .30), [0, r, 0]);
      k.box(1.1, 2.1, .1, DARK, Q(0, d / 2 + .03, 1.25), [0, r, 0]); for (const a of [-w * .3, w * .3]) k.add(new THREE.BoxGeometry(.9, .8, .08), 0x5a3a18, Q(a, d / 2 + .04, h * .55 + .2), [0, r, 0], [1, 1, 1], true); ob.push([u, v, Math.max(w, d) * .55, g + h + w * .42]);
    };
    const crates = (u, v) => { const { g } = at(u, v); for (let i = 0; i < 5; i++) k.box(1.3, 1.1 + i % 2 * .3, 1.2, i & 1 ? 0x5d6440 : WOOD, [u + i % 3 * 1.6, g + .5, v + (i > 2 ? 1.5 : 0)], [0, i * .2, 0]); };
    const mast = (u, v, h) => { const { g, m } = at(u, v); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.rod([u + a * 1.3, m - 1, v + b * 1.3], [u + a * .2, g + h, v + b * .2], .10, .06, RED); for (let i = 1; i < h / 3; i++) { const q = 1.3 - 1.1 * i * 3 / h, yy = g + i * 3; k.rod([u - q, yy, v - q], [u + q, yy, v + q], .05, .05, i & 1 ? SNOW : RED); k.rod([u + q, yy, v - q], [u - q, yy, v + q], .05, .05, i & 1 ? SNOW : RED); } k.light(.3, 0xff2010, [u, g + h + .4, v]); ob.push([u, v, 1.6, g + h]); };
    const tent = (u, v, col, r) => { const { g } = at(u, v), s = new THREE.Shape(); s.moveTo(-1.9, 0); s.lineTo(1.9, 0); s.lineTo(0, 2.3); s.closePath(); k.add(new THREE.ExtrudeGeometry(s, { depth: 4.6, bevelEnabled: false }).translate(0, 0, -2.3), col, [u, g - .3, v], [0, r, 0]); ob.push([u, v, 2.2, g + 2]); };
    const K = P.kind;
    if (K === 'hut') { house(21, -7, 6.5, 8, 3, LOG, SLATE, .5, true); mast(-19, -9, 9); crates(-15, 9); }
    if (K === 'station') { house(24, 0, 6, 13, 3, RED, SLATE, 0, true); house(-23, -12, 6, 10, 3, RED, SLATE, .7, true); const { g } = at(-22, 14); k.ball(4, SNOW, [-22, g + 3.4, 14]); k.cyl(3.4, 3.6, 3, METAL, [-22, g + .6, 14]); ob.push([-22, 14, 4.2, g + 7]); tent(4, 24, 0xe8590c, .3); tent(-5, 26, 0xd9a21c, -.2); }
    if (K === 'mast') { mast(-20, 4, 34); house(20, 8, 5, 6, 2.8, METAL, SLATE, -.4); crates(14, -14); }
    if (K === 'farm') { house(25, -8, 8, 11, 3.6, LOG, RED, .3); house(-25, -14, 9, 15, 4.4, RED, SLATE, -.4); house(-24, 16, 5, 6, 2.6, LOG, WOOD, .9); crates(16, 14); }
    if (K === 'camp') { house(24, 6, 7, 12, 3, LOG, GREEN, .2); house(-22, -16, 6, 8, 2.8, LOG, GREEN, .8); tent(-18, 16, GREEN, .5); tent(-24, 10, GREEN, .9); const { g } = at(6, -24); for (let i = 0; i < 9; i++) k.cyl(.32, .32, 7, LOG, [2 + i % 5 * .7, g + .3 + (i / 5 | 0) * .6, -24], [Math.PI / 2, 0, 0], 8); }
    if (K === 'village') { for (const [u, v, w, d, r, a, b] of [[25, -12, 6, 9, .3, SNOW, RED], [27, 10, 7, 8, -.2, 0xc9a86a, SLATE], [-24, -16, 6, 8, .6, RED, SLATE], [-28, 6, 7, 10, 1.4, SNOW, RED], [-16, 26, 6, 8, .2, 0x7f97a3, SLATE], [10, 30, 6, 7, -.5, SNOW, RED]]) house(u, v, w, d, 3.2, a, b, r); }
    if (K === 'sawmill') {
      const { g, m } = at(26, -4), P4 = [[-5, -8], [5, -8], [5, 8], [-5, 8], [-5, 0], [5, 0]]; for (const [a, b] of P4) k.box(.45, g - m + 6, .45, LOG, [26 + a, (g + m) / 2 + 2, -4 + b]);                     // open saw shed
      const s = new THREE.Shape(); s.moveTo(-6.4, 0); s.lineTo(6.4, 0); s.lineTo(0, 3); s.closePath(); k.add(new THREE.ExtrudeGeometry(s, { depth: 18, bevelEnabled: false }).translate(0, 0, -9), RED, [26, g + 5, -4]); k.box(1.4, 1, 13, METAL, [26, g + .7, -4]); k.cyl(1.1, 1.1, .08, METAL, [26, g + 1.5, -4], [0, 0, Math.PI / 2], 24); bundle(k, [1], 7, [26, g + 1.2, 0], .38); ob.push([26, -4, 8.5, g + 8]);
      house(-24, -14, 6, 8, 3, LOG, SLATE, .5); for (const [u, v] of [[-22, 10], [-16, 19]]) bundle(k, [7, 6, 5, 4], 8, [u, at(u, v).g - .2, v], .36, .6);
      for (const [u, v] of [[14, 20], [18.5, 20], [16, 25]]) { const q = at(u, v).g; for (let i = 0; i < 6; i++) k.box(2.2, .24, 4.4, i & 1 ? 0xc39a62 : 0xb58a52, [u, q + .2 + i * .3, v]); } k.add(new THREE.ConeGeometry(3.2, 2.4, 16), 0xc9a873, [30, at(30, 11).g + .7, 11]);
    }
    { const { g } = at(9, 15), h = Math.max(g, -2); k.cyl(.07, .09, 7, METAL, [9, h + 3.5, 15]); k.add(new THREE.CylinderGeometry(.22, .62, 3.2, 10, 1, true), 0xe8590c, [10.7, h + 6.8, 15.5], [-.4, 0, Math.PI / 2 - .12]); }
    this.mat ||= patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide }), 'outpost'); this.glow ||= new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); this.glow.color.setScalar(5); this.deckM ||= deckMat();
    const G = new THREE.Group(), a = new THREE.Mesh(mergeGeometries(k.g), this.mat), b = new THREE.Mesh(mergeGeometries(k.glow), this.glow), c = new THREE.Mesh(new THREE.CircleGeometry(PAD, 40).rotateX(-Math.PI / 2), this.deckM); a.castShadow = a.receiveShadow = c.receiveShadow = true; G.add(a, b, c); G.position.set(x, y, z); scene.add(G);
    return { name: P.name, kind: K, x, y, z, home: { x, z }, G, ob };
  }
  // The offshore places join the list, and look after their own models.
  join(sea) { this.sea = sea; this.list.push(...sea.list); }
  update(p) { this.sea?.update(p); this.woods.update(p); for (const o of this.list) { if (o.sea) continue; o.x = p.x + wrapDelta(o.home.x - p.x); o.z = p.z + wrapDelta(o.home.z - p.z); o.G.position.set(o.x, o.y, o.z); o.G.visible = Math.hypot(o.x - p.x, o.z - p.z) < 5000; } }
  deck(x, z, y) { for (const o of this.list) if (!o.sea && (x - o.x) ** 2 + (z - o.z) ** 2 < PAD * PAD) return o.y; return Math.max(this.woods.deck(x, z, y), this.sea ? this.sea.deck(x, z, y) : -1e9); }
  hit(p, r) { for (const o of this.list) { const u = p.x - o.x, v = p.z - o.z; if (Math.abs(u) > 60 || Math.abs(v) > 60) continue; for (const [a, b, R, top] of o.ob) if (Math.hypot(u - a, v - b) < R + r && p.y - 2 < o.y + top) return true; } return this.woods.hit(p, r); }
}

// air: light enough to drop from the Mustang. brittle: breaks when set down hard.
export const CARGO = {
  none: { name: 'No cargo', note: 'Just fly', kg: 0 },
  medical: { name: 'Medical supplies', note: 'Set it down gently', kg: 250, air: true, brittle: 3.2 },
  food: { name: 'Food and mail', note: 'Light and easy', kg: 500, air: true, brittle: 7 },
  fuel: { name: 'Fuel drums', note: 'Swings a little', kg: 900, brittle: 5 },
  timber: { name: 'Timber', note: 'Heavy', kg: 1400, brittle: 9 },
  logs: { name: 'Logs', note: 'Pick them up on a hillside and fly them to the sawmill', kg: 1200, brittle: 9, hill: true },
  cabin: { name: 'Mountain cabin', note: 'Very heavy and catches the wind', kg: 2600, brittle: 5, drag: 3 },
};
const LOOK = {
  medical(k) { k.box(1.7, 1.2, 1.7, 0xe9ecea, [0, .7, 0]); k.box(1.9, .14, 1.9, WOOD, [0, .07, 0]); for (const s of [1, -1]) { k.box(.9, .26, .04, 0xc11d1d, [0, .75, s * .86]); k.box(.26, .9, .04, 0xc11d1d, [0, .75, s * .86]); k.box(.04, .26, .9, 0xc11d1d, [s * .86, .75, 0]); k.box(.04, .9, .26, 0xc11d1d, [s * .86, .75, 0]); } return 1.35; },
  food(k) { k.box(2.1, .15, 2.1, WOOD, [0, .08, 0]); for (let i = 0; i < 8; i++) k.box(.96, .7, .96, [0xb48a54, 0xa07840, 0x5d6440, 0xc09a62][i % 4], [(i & 1 ? 1 : -1) * .5, .52 + (i >> 2) * .72, (i & 2 ? 1 : -1) * .5]); k.box(2.06, .05, .12, DARK, [0, 1.62, 0]); return 1.65; },
  fuel(k) { k.box(2.0, .15, 2.0, WOOD, [0, .08, 0]); for (const x of [-.48, .48]) for (const z of [-.48, .48]) { k.cyl(.44, .44, 1.35, 0xb3261c, [x, .84, z], undefined, 18); for (const y of [.45, .85, 1.25]) k.cyl(.46, .46, .05, 0x8d1c14, [x, y, z], undefined, 18); } k.box(1.9, .06, 1.9, DARK, [0, 1.0, 0]); return 1.55; },
  timber(k) { for (let i = 0; i < 12; i++) k.cyl(.24, .27, 6.4, i % 3 ? LOG : WOOD, [(i % 4 - 1.5) * .52, .3 + (i >> 2) * .47, 0], [Math.PI / 2, 0, 0], 10); for (const z of [-1.8, 1.8]) k.box(2.3, 1.55, .10, DARK, [0, .75, z]); return 1.55; },
  logs(k) { const h = bundle(k, [3, 2], 7.4, [0, 0, 0], .40); for (const z of [-2.2, 2.2]) { k.box(2.5, .06, .12, DARK, [0, .03, z]); k.box(1.7, .06, .12, DARK, [0, h + .02, z]); for (const s of [1, -1]) k.rod([s * 1.25, .03, z], [s * .85, h + .02, z], .04, .04, DARK); } return h + .05; },
  cabin(k) { k.box(3.4, 2.3, 4.6, LOG, [0, 1.25, 0]); for (const y of [.5, .95, 1.4, 1.85]) k.box(3.46, .05, 4.66, 0x40301f, [0, y, 0]); const s = new THREE.Shape(); s.moveTo(-2, 0); s.lineTo(2, 0); s.lineTo(0, 1.3); s.closePath(); k.add(new THREE.ExtrudeGeometry(s, { depth: 5, bevelEnabled: false }).translate(0, 0, -2.5), 0x6d2a1e, [0, 2.4, 0]); k.box(.9, 1.8, .08, DARK, [0, 1.1, 2.34]); k.box(3.6, .2, 4.8, WOOD, [0, .1, 0]); return 3.6; },
  parcel(k) { k.cyl(.26, .26, 1.5, GREEN, [0, 0, 0], [Math.PI / 2, 0, 0]); k.ball(.26, GREEN, [0, 0, -.75]); k.cyl(.27, .27, .2, 0xe8590c, [0, 0, .2], [Math.PI / 2, 0, 0]); return .3; },
};
const ROPE = 9, HOOK = new THREE.Vector3(0, -1.65, 0), DROP_R = 70, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
const AMBER = '#ffc24b', LIME = '#8dffb0', CORAL = '#ff5a45', num = n => n.toLocaleString('en-US');
export const canCarry = (type, id) => { const k = CARGO[id]; return !k.kg || (type.fixed ? !!k.air : k.kg <= type.sling); };

export class Cargo {
  constructor(game) {
    this.g = game; this.id = 'none'; this.dest = null; this.p = new THREE.Vector3(); this.v = new THREE.Vector3(); this.pull = new THREE.Vector3(); this.on = false; this.drops = []; this.count = 0; this.kg = 0; this.hang = 0; this.geo = {};
    this.mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75 }), 'cargo'); this.rope = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1, 6), new THREE.MeshStandardMaterial({ color: 0x1a1b1c, roughness: .8 })); this.rope.visible = false; this.rope.frustumCulled = false; game.scene.add(this.rope);
    const ch = new THREE.SphereGeometry(2.6, 18, 7, 0, 6.2832, 0, 1.35); this.chuteGeo = ch; this.chuteMat = patch(new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: .9, side: THREE.DoubleSide }), 'chute');
  }
  mesh(id) { const L = this.geo[id] ||= (() => { const k = new Kit(), h = LOOK[id](k); return { g: mergeGeometries(k.g), h }; })(), m = new THREE.Mesh(L.g, this.mat); m.castShadow = m.receiveShadow = true; m.userData.h = L.h; return m; }
  clear() { this.g.outposts.woods.taken = null; if (this.m) this.g.scene.remove(this.m); for (const d of this.drops) this.g.scene.remove(d.m, d.chute); this.drops = []; this.m = null; this.on = false; this.rope.visible = false; this.hang = 0; this.pull.set(0, 0, 0); this.state = 'none'; const h = this.g.heli; if (h) { h.sling = null; h.lift?.set(0, 0, 0); if (this.pods) { h.group.remove(...this.pods); this.pods = null; } } }
  // Puts a load at the nearest base, or hangs parcels under the Mustang's wings.
  load(id, dest, attached) {
    this.clear(); const g = this.g, h = g.heli; if (!canCarry(h.t, id)) id = 'none'; this.id = id; this.k = CARGO[id]; this.dest = dest; this.away = 0; if (id === 'none') return;
    if (h.fixed) { this.state = 'air'; this.parcels = 3; this.hang3(); return; }
    this.landed = 0; if (this.k.hill) {                                    // logs wait beside a deck on a hillside, and always go to the sawmill
      const W = g.outposts.woods, B = W.list[g.pick.spot] || W.list[0]; W.taken = B; W.update(h.pos); this.state = 'sling'; this.base = B; this.dest = g.outposts.mill; this.m = this.mesh(id); this.height = this.m.userData.h; this.yaw = B.rot; g.scene.add(this.m);
      const [x, z] = W.world(B, LOAD_AT, 0); this.p.set(x, B.y, z); this.v.set(0, 0, 0); this.on = false; this.draw(); return;
    }
    this.state = 'sling'; const B = g.bases.nearest(h.pos).pad; this.base = B; this.m = this.mesh(id); this.height = this.m.userData.h; this.yaw = B.rot; g.scene.add(this.m);
    if (attached && h.onGround) a.copy(h.fwd).setY(0).normalize().multiplyScalar(h.t.ahead || (id === 'cabin' ? 8.4 : 7.4)).add(h.pos); else g.bases.world(B, 8, 7, a);
    this.p.set(a.x, 0, a.z); this.p.y = g.ground(a.x, a.z, B.y + 3); this.v.set(0, 0, 0); this.on = !!attached; this.draw();
  }
  hang3() { const h = this.g.heli; if (this.pods) h.group.remove(...this.pods); this.pods = [[-2.1, -.78, -.3], [2.1, -.78, -.3], [0, -.98, .3]].slice(0, this.parcels).map(p => { const m = this.mesh('parcel'); m.position.set(...p); h.group.add(m); return m; }); }
  again() { if (this.k.hill) { const n = this.g.outposts.woods.list.length; this.g.pick.spot = (this.g.pick.spot + 1 + Math.floor(Math.random() * (n - 1))) % n; return; } const L = this.g.outposts.list.filter(o => o !== this.dest); this.dest = L[Math.floor(Math.random() * L.length)]; this.g.picked(this.dest); }
  // Space or the round button: let go of the load, or drop a parcel.
  act() {
    const g = this.g, h = g.heli; if (h.dead) return;
    if (this.state === 'sling' && this.on) { this.on = false; this.away = 3; g.snd.beep(300, .12); g.hud.say('LOAD RELEASED', AMBER, 2.5); }
    else if (this.state === 'air' && !h.onGround) {
      if (!this.parcels) { g.hud.say('NO PARCELS LEFT: LAND ON A RUNWAY FOR MORE', AMBER, 3); return; } this.parcels--; const s = this.pods.pop(), p = s.getWorldPosition(new THREE.Vector3()); h.group.remove(s); g.scene.add(s); s.position.copy(p); s.quaternion.copy(h.q);
      const chute = new THREE.Mesh(this.chuteGeo, this.chuteMat); chute.castShadow = true; chute.visible = false; g.scene.add(chute); this.drops.push({ p, v: h.vel.clone(), t: 0, m: s, chute }); g.snd.beep(420, .1);
    }
  }
  fall(p, v, t, dt) { v.y -= 9.81 * dt; if (t > .7) { const f = Math.exp(-1.35 * dt); v.x *= f; v.z *= f; v.y = Math.max(v.y, damp(v.y, -7.5, 2.4, dt)); } p.addScaledVector(v, dt); }
  // Where a parcel dropped now would land.
  predict() { const h = this.g.heli, p = c.copy(h.pos), v = b.copy(h.vel), T = this.g.terrain; for (let i = 0; i < 500; i++) { this.fall(p, v, i * .1, .1); if (p.y < T.surface(p.x, p.z)) break; } return p.clone(); }
  done(kg) {
    const g = this.g, k = this.k; this.count++; this.kg += kg; g.delivered(kg); g.snd.beep(990, .14); g.hud.say(`${k.name.toUpperCase()} DELIVERED TO ${this.dest.name.toUpperCase()}`, LIME, 5); this.again();
  }
  update(dt) {
    const g = this.g, h = g.heli; this.near = false; if (this.state === 'none' || !this.k?.kg) return; if (dt <= 0) return;
    if (!this.on && this.state === 'sling') { this.p.x = h.pos.x + wrapDelta(this.p.x - h.pos.x); this.p.z = h.pos.z + wrapDelta(this.p.z - h.pos.z); }
    if (this.k.hill && !this.on && Math.random() < dt * 16) { const B = this.base; if (Math.hypot(h.pos.x - B.x, h.pos.z - B.z) < 2200) { const [x, z] = g.outposts.woods.world(B, -20, 6); g.fx.emit(0, x, g.terrain.height(x, z) + .6, z, 1.4, 5, .6, 5, .7, 5.5, .95, .42, .12, .5); } }
    const D = this.dest, dd = Math.hypot(h.pos.x - D.x, h.pos.z - D.z); if ((!this.k.hill || this.on) && dd < 2200 && Math.random() < dt * 16) g.fx.emit(0, D.x + (D.r || PAD) * .79, D.y + .6, D.z - (D.r || PAD) * .42, 1.4, 5, .6, 5, .7, 5.5, .95, .42, .12, .5);           // orange smoke marks the place
    if (this.state === 'air') { this.air(dt); return; }
    if (h.dead) { this.on = false; this.rope.visible = false; h.sling = null; return; }
    // the load: gravity, air drag, the rope, the ground
    const M = this.k.kg / h.t.mass, n = 6, s = dt / n, H = a.copy(HOOK).applyQuaternion(h.q).add(h.pos), v = this.v, p = this.p; let fx = 0, fy = 0, fz = 0, hit = 0; this.ground = false;
    for (let i = 0; i < n; i++) {
      v.y -= 9.81 * s; const sp = v.length(), dr = (.0018 * (this.k.drag || 1) * 700 / (this.k.kg + 200)) * sp + .03; v.multiplyScalar(1 - Math.min(.5, dr * s));
      if (this.on) {
        const x = H.x + h.vel.x * s * i - p.x, y = H.y + h.vel.y * s * i - p.y - this.height, z = H.z + h.vel.z * s * i - p.z, L = Math.hypot(x, y, z); if (L > ROPE) { const ux = x / L, uy = y / L, uz = z / L, f = clamp((L - ROPE) * 110 + ((h.vel.x - v.x) * ux + (h.vel.y - v.y) * uy + (h.vel.z - v.z) * uz) * 9, 0, 45); v.x += ux * f * s; v.y += uy * f * s; v.z += uz * f * s; fx -= ux * f; fy -= uy * f; fz -= uz * f; }
        v.x += (h.vel.x - v.x) * .35 * s; v.z += (h.vel.z - v.z) * .35 * s;                                             // the crew chief's steady hand: swings die down
      }
      p.addScaledVector(v, s); const y = g.ground(p.x, p.z, p.y + 1);
      if (p.y <= y) { hit = Math.max(hit, -v.y); p.y = y; if (v.y < 0) v.y = 0; const f = Math.exp(-(this.on ? 3 : 7) * s); v.x *= f; v.z *= f; this.ground = true; }
    }
    this.pull.set(fx, fy, fz).multiplyScalar(M / n); h.sling = this.on ? this.pull : null; (h.lift ||= new THREE.Vector3()).lerp(this.on ? this.pull : c.set(0, 0, 0), 1 - Math.exp(-14 * dt)); this.hang = this.on ? ROPE + this.height - 1 : 0;
    if (this.on) this.yaw += Math.atan2(Math.sin(h.yaw - this.yaw), Math.cos(h.yaw - this.yaw)) * Math.min(1, .5 * dt); this.draw();
    const wet = p.y <= WATER + .1 && g.terrain.height(p.x, p.z) < WATER - .3;
    if (wet || hit > this.k.brittle) { g.hud.say(wet ? 'LOAD LOST IN THE WATER' : 'LOAD BROKEN: SET IT DOWN MORE GENTLY', CORAL, 4); g.snd.hit(); this.load(this.id, D); g.hud.say(`A new one is waiting at ${this.base.name}`, AMBER, 5); return; }
    if (this.ground && Math.hypot(p.x - D.x, p.z - D.z) < (D.r || PAD) + 1 && v.length() < 1.2) { const m = this.m; this.done(this.k.kg); this.m = null; this.gone ||= []; this.gone.push(m); if (this.gone.length > 6) g.scene.remove(this.gone.shift()); this.load(this.id, this.dest); g.hud.say(`Next load is waiting at ${this.base.name}`, AMBER, 7); return; }
    if (!this.on) {
      this.away = Math.max(0, this.away - dt); const x = H.x - p.x, z = H.z - p.z, y = H.y - p.y - this.height; this.near = Math.hypot(x, z) < 60;
      if (!this.away && Math.hypot(x, z) < 4.5 && y > 0 && y < ROPE + .5 && h.speed < 5 && !h.onGround) { this.on = true; g.snd.beep(700, .1); g.hud.say('LOAD HOOKED: CLIMB SLOWLY', LIME, 4); }
      // landed on the deck: the loggers hook the bundle on
      const deck = this.k.hill && !this.away && h.onGround && h.speed < .6 && Math.hypot(x, z) < 12.5 && g.outposts.woods.inside(this.base, h.pos.x, h.pos.z, 1) && Math.abs(p.y - this.base.y) < 1; this.landed = deck ? this.landed + dt : 0;
      if (this.landed > 2) { this.landed = 0; this.on = true; g.snd.beep(700, .1); g.hud.say('THE LOGGERS HOOKED THE LOGS ON: CLIMB STRAIGHT UP', LIME, 5); }
    }
  }
  draw() {
    this.m.position.copy(this.p); const h = this.g.heli, H = a.copy(HOOK).applyQuaternion(h.q).add(h.pos), t = b.copy(this.p); t.y += this.height; const d = c.subVectors(H, t), L = d.length(), taut = this.on && !this.ground;
    this.m.quaternion.setFromAxisAngle(Y, this.yaw); if (taut) { const q = new THREE.Quaternion().setFromUnitVectors(Y, d.clone().divideScalar(L)); this.m.quaternion.premultiply(q); }
    this.rope.visible = this.on; if (this.on) { this.rope.position.copy(H).add(t).multiplyScalar(.5); this.rope.scale.y = L; this.rope.quaternion.setFromUnitVectors(Y, d.divideScalar(L || 1)); }
  }
  air(dt) {
    const g = this.g, h = g.heli, T = g.terrain;
    this.drops = this.drops.filter(d => {
      if (d.down) { d.down += dt; d.chute.scale.y = Math.max(.08, 1 - d.down * .8); d.chute.position.y = d.p.y + 3 * Math.max(0, 1 - d.down * .9); if (d.down < 20) return true; g.scene.remove(d.m, d.chute); return false; }
      d.t += dt; this.fall(d.p, d.v, d.t, dt); const open = clamp((d.t - .7) * 1.4, 0, 1); d.chute.visible = open > 0; d.chute.scale.setScalar(Math.max(.05, open)); d.chute.position.copy(d.p); d.chute.position.y += 3.2; d.m.position.copy(d.p);
      const D = this.dest, y = Math.max(T.surface(d.p.x, d.p.z), g.outposts.deck(d.p.x, d.p.z, d.p.y + 1)); if (d.p.y > y + .3) return true; d.p.y = y + .3; d.m.position.copy(d.p); d.down = .01; const m = Math.round(Math.hypot(d.p.x - D.x, d.p.z - D.z));
      if (!(D.sea && m < DROP_R) && T.height(d.p.x, d.p.z) < WATER - .3 && y <= WATER + .1) g.hud.say('PARCEL LOST IN THE WATER', CORAL, 4); else if (m < DROP_R) this.done(Math.round(this.k.kg / 3)); else g.hud.say(`PARCEL MISSED BY ${m} m`, AMBER, 4); return true;
    });
    if (this.parcels < 3 && h.onGround && h.speed < 1.5 && g.bases.onRunway(g.bases.nearest(h.pos).pad, h.pos.x, h.pos.z, 25)) { this.parcels = 3; this.hang3(); g.hud.say('THREE PARCELS LOADED', LIME, 3); }
  }
  goal() {
    if (this.state === 'none' || !this.k?.kg) return null; const g = this.g, h = g.heli, D = this.dest, k = this.k, touch = !!g.input.touch, key = touch ? 'DROP' : 'Space', pos = new THREE.Vector3(D.x, D.y + 9, D.z), dd = Math.hypot(h.pos.x - D.x, h.pos.z - D.z);
    if (this.state === 'air') { if (!this.parcels) { const B = g.bases.nearest(h.pos).pad; return { title: 'LAND ON A RUNWAY FOR MORE PARCELS', text: B.name, pos: new THREE.Vector3(B.x, B.y + 14, B.z), col: LIME }; } 
      let text = `${this.parcels} parcels, target at ${num(Math.round(D.y * 3.281))} ft`, ring = null, col = AMBER;
      if (dd < 2500 && !h.onGround) {                                    // the parcel lands ahead of the aircraft and out of sight below it, so say when
        ring = this.predict(); const V = Math.hypot(h.vel.x, h.vel.z) || 1, ux = h.vel.x / V, uz = h.vel.z / V, x = D.x - ring.x, z = D.z - ring.z, on = x * ux + z * uz, side = z * ux - x * uz;
        if (Math.hypot(x, z) < DROP_R * .75) { text = `DROP NOW: press ${key}`; col = LIME; } else if (on < 0) text = 'Turn around for another pass'; else if (Math.abs(side) > DROP_R * .7) text = `Steer ${side > 0 ? 'right' : 'left'}`; else text = `On course: drop in ${Math.ceil(on / V)} s with ${key}`;
      }
      return { title: `DROP A PARCEL AT ${D.name.toUpperCase()}`, text, pos, col, ring };
    }
    if (!this.on) return { title: `PICK UP: ${k.name.toUpperCase()}`, text: this.near ? (k.hill ? (this.landed ? 'The loggers are hooking it on' : 'Land on the deck, or hover just above the logs') : 'Hover just above it to hook on') : `${num(k.kg)} kg, waiting at ${this.base.name}`, pos: new THREE.Vector3(this.p.x, this.p.y + this.height + 2, this.p.z), col: AMBER, low: this.near && k.hill && h.onGround ? (this.landed ? 'The loggers are hooking it on' : 'Land closer to the middle of the deck') : this.near ? `Hook ${Math.max(0, Math.round((h.pos.y - 1.65 - this.p.y - this.height) * 3.281))} ft above the load` : '' };
    const y = g.ground(this.p.x, this.p.z, this.p.y + 1), at = dd < 260 ? D.y : y, up = Math.round((this.p.y - at) * 3.281);
    return { title: `${k.name.toUpperCase()} TO ${D.name.toUpperCase()}`, text: dd < 260 ? 'Lower the load onto the platform' : `${num(k.kg)} kg, platform at ${num(Math.round(D.y * 3.281))} ft`, pos, col: AMBER, low: dd < 260 ? `Load ${Math.abs(up)} ft ${up < 0 ? 'below' : 'above'} the platform` : h.agl < 40 ? `Load ${up} ft above the ground` : '', ring: !this.ground && this.p.y - y < 60 ? new THREE.Vector3(this.p.x, y, this.p.z) : null, size: 3 };
  }
}
