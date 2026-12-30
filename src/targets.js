// Free flight in the A-10: practice target areas with solid buildings and a few tanks. Nothing here shoots back.
// A building shares the drones' interface, so the sight, the map and the gun treat it like any other target.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WATER, patch, clamp } from './shared.js';
import { Kit } from './drones.js';
import { flat } from './tanks.js';
import { openGround } from './missions.js';
import { SMOKE, FIRE, DUST } from './particles.js';

const WALL = 0x8b8674, WALL2 = 0x6f7466, ROOF = 0x4c5046, CONC = 0x84857f, DARK = 0x1b1d1e, RUST = 0x7a4a2c, STEEL = 0x9aa0a3, OLIVE = 0x565c40, BASE = 3;
const slab = (k, w, d) => k.box(w, BASE + .3, d, CONC, [0, -BASE / 2 + .15, 0]);
// size: half width (x), height, half length (z). blast: how far an explosion of the contents reaches
const TYPES = {
  warehouse: {
    size: [7, 7.6, 11], k: { hp: 460, r: 9, score: 300, name: 'WAREHOUSE', armour: .8 },
    build(k) {
      slab(k, 15, 23); k.box(14, 5.4, 22, WALL2, [0, 2.9, 0]); const s = new THREE.Shape(); s.moveTo(-7.5, 0); s.lineTo(7.5, 0); s.lineTo(0, 2.2); s.closePath(); k.add(new THREE.ExtrudeGeometry(s, { depth: 23, bevelEnabled: false }).translate(0, 0, -11.5), ROOF, [0, 5.5, 0]);
      for (const z of [-11.05, 11.05]) { k.box(5.2, 4.2, .1, DARK, [0, 2.3, z]); for (let i = 0; i < 5; i++) k.box(5.2, .08, .16, STEEL, [0, .7 + i * .8, z]); } for (let i = -4; i <= 4; i++) for (const x of [-7.05, 7.05]) { k.box(.14, 5.2, .3, WALL, [x, 2.8, i * 2.5]); if (i % 2) k.box(.12, 1, 1.5, DARK, [x, 4.1, i * 2.5]); }
      for (const z of [-6, 0, 6]) k.cyl(.6, .6, .9, STEEL, [0, 7.9, z]);
    },
  },
  bunker: {
    size: [5.5, 3.6, 6.5], k: { hp: 620, r: 6, score: 400, name: 'BUNKER', armour: .5 },
    build(k) { slab(k, 12, 14); k.box(11, 2.6, 13, CONC, [0, 1.3, 0]); k.box(9.4, .9, 11.4, CONC, [0, 3.0, 0]); k.box(11.06, .5, 5, DARK, [0, 1.8, 0]); k.box(2.2, 2.1, .12, DARK, [0, 1.2, 6.5]); for (const x of [-3.6, 3.6]) k.box(2.6, 1.2, 1.2, 0x9a8f6d, [x, .6, 7.4]); k.rod([3, 3.4, -3], [3, 6.8, -3], .05, .03, DARK); k.box(1.2, .8, 1.2, OLIVE, [-2.4, 3.8, 1]); },
  },
  fuel: {
    size: [8, 6, 5], blast: 42, k: { hp: 150, r: 8, score: 350, name: 'FUEL DEPOT', armour: .9 },
    build(k) { slab(k, 17, 11); for (const x of [-4, 4]) { k.cyl(3.4, 3.4, 5.2, 0xb9bab2, [x, 2.8, 0], undefined, 28); k.cyl(.4, 3.4, .7, STEEL, [x, 5.7, 0], undefined, 28); k.cyl(3.44, 3.44, .5, 0xa8321f, [x, 4.2, 0], undefined, 28); for (let i = 0; i < 9; i++) k.box(.7, .05, .1, DARK, [x, .8 + i * .5, 3.5]); } k.cyl(.16, .16, 8, STEEL, [0, .9, 3.9], [0, 0, Math.PI / 2]); k.box(1.4, 1.5, 1.2, RUST, [0, .9, 3.6]); for (const z of [-5.2, 5.2]) k.box(16.5, .9, .3, CONC, [0, .5, z]); },
  },
  barracks: {
    size: [4, 5, 9], k: { hp: 300, r: 7, score: 250, name: 'BARRACKS', armour: .9 },
    build(k) { slab(k, 9, 19); k.box(8, 3.2, 18, WALL, [0, 1.8, 0]); const s = new THREE.Shape(); s.moveTo(-4.6, 0); s.lineTo(4.6, 0); s.lineTo(0, 1.7); s.closePath(); k.add(new THREE.ExtrudeGeometry(s, { depth: 19, bevelEnabled: false }).translate(0, 0, -9.5), RUST, [0, 3.4, 0]); for (let i = -3; i <= 3; i++) for (const x of [-4.03, 4.03]) k.box(.1, 1.1, 1.2, DARK, [x, 2.1, i * 2.4]); k.box(1.2, 2.1, .1, DARK, [0, 1.4, 9.04]); k.box(.7, 1.5, .7, CONC, [2, 5, 4]); },
  },
  tower: {
    size: [2.4, 17, 2.4], k: { hp: 170, r: 5.5, score: 300, name: 'RADAR TOWER', armour: .8 },
    build(k) { slab(k, 6, 6); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.rod([a * 2.1, 0, b * 2.1], [a * .9, 12, b * .9], .14, .10, STEEL); for (let i = 0; i < 5; i++) { const q = 2.1 - i * .24, p = q - .24, y = i * 2.4; for (const [a, b, c, d] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { k.rod([a * q, y, b * q], [c * p, y + 2.4, d * p], .06, .06, STEEL); k.rod([a * q, y, b * q], [c * q, y, d * q], .06, .06, STEEL); } } k.box(3, .25, 3, ROOF, [0, 12.1, 0]); k.box(2, 1.7, 2, OLIVE, [0, 13, 0]); k.box(4.6, 1.9, .25, STEEL, [0, 15.2, .2], [-.15, 0, 0]); k.cyl(.12, .12, 1.4, DARK, [0, 14.4, 0]); k.box(2.6, 2.2, 2.2, WALL, [4.2, 1.2, 0]); },
  },
  depot: {
    size: [5, 3.2, 4], blast: 26, k: { hp: 130, r: 5.5, score: 200, name: 'AMMO STORE', armour: .9 },
    build(k) { slab(k, 11, 9); [[-3, 0, -1.6, OLIVE], [0, 0, -1.6, RUST], [3, 0, -1.6, 0x3e5866], [-1.5, 0, 1.6, 0x3e5866], [2, 0, 1.8, OLIVE]].forEach(([x, , z, c], i) => { k.box(2.4, 2.4, 2.6, c, [x, 1.5, z], [0, i * .05, 0]); for (let j = -2; j <= 2; j++) k.box(2.44, 2.2, .07, DARK, [x, 1.5, z + j * .5], [0, i * .05, 0]); }); for (let i = 0; i < 5; i++) k.box(.9, .8, 1.1, 0x7b6a45, [-4 + i * 1.6, .7, 3.6], [0, i * .4, 0]); },
  },
};
const rnd = Math.random, rr = a => (rnd() - .5) * 2 * a, v = new THREE.Vector3(), q = new THREE.Vector3();
let mat = null, lib = {};
function geometry(kind) {
  return lib[kind] ||= (() => {
    const T = TYPES[kind], k = new Kit(); T.build(k); const [w, h, l] = T.size, r = new Kit(); r.box(w * 2 + 1, BASE + .2, l * 2 + 1, 0x4a4a46, [0, -BASE / 2, 0]);      // what is left of it: slab, wall stumps, a heap of burnt pieces
    for (let i = 0; i < 26; i++) { const s = .6 + rnd() * 1.8, a = rnd() * 6.3, d = Math.sqrt(rnd()); r.box(s * (1 + rnd()), s * .5, s, [0x2a2826, 0x3a3733, 0x4b4841, 0x1c1a19][i % 4], [Math.cos(a) * d * w * .9, s * .2 + (1 - d) * Math.min(1.6, h * .2), Math.sin(a) * d * l * .9], [rr(.6), rnd() * 6, rr(.6)]); }
    if (kind !== 'tower') for (const [x, z, a] of [[-w, -l * .5, 0], [w, l * .4, 0], [-w * .5, l, 1], [w * .4, -l, 1]]) r.box(a ? w * .7 : .3, .8 + rnd() * 1.6, a ? .3 : l * .7, 0x3b3833, [x, .7, z]);
    for (let i = 0; i < 5; i++) r.rod([rr(w * .7), .2, rr(l * .7)], [rr(w), 1.6 + rnd() * 1.4, rr(l)], .07, .07, 0x35302b);
    return { up: mergeGeometries(k.g), down: mergeGeometries(r.g) };
  })();
}
class Building {
  constructor(game, kind, x, y, z, yaw, site) {
    const T = TYPES[kind]; mat ||= patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, side: THREE.DoubleSide }), 'target');
    this.g = game; this.kind = kind; this.k = T.k; this.hp = T.k.hp; this.size = T.size; this.blast = T.blast; this.ground = this.building = true; this.site = site; this.alert = false; this.vel = new THREE.Vector3(); this.cos = Math.cos(yaw); this.sin = Math.sin(yaw);
    this.pos = new THREE.Vector3(x, y + T.size[1] * .45, z); this.y = y; this.top = y + T.size[1]; const m = this.mesh = new THREE.Mesh(geometry(kind).up, mat); m.position.set(x, y, z); m.rotation.y = yaw; m.castShadow = m.receiveShadow = true;
  }
  update() {}
  local(p, out) { const x = p.x - this.pos.x, z = p.z - this.pos.z; return out.set(x * this.cos - z * this.sin, p.y - this.y, x * this.sin + z * this.cos); }
  // Where along a straight line of length L a shell meets the walls, or -1.
  ray(p, dir, L) {
    const o = this.local(p, v), [w, h, l] = this.size; let a = 0, b = L; const dx = dir.x * this.cos - dir.z * this.sin, dz = dir.x * this.sin + dir.z * this.cos;
    for (const [s, d, lo, hi] of [[o.x, dx, -w, w], [o.y, dir.y, -1, h], [o.z, dz, -l, l]]) { if (Math.abs(d) < 1e-6) { if (s < lo || s > hi) return -1; continue; } const t0 = (lo - s) / d, t1 = (hi - s) / d; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); if (a > b) return -1; }
    return a;
  }
  near(p, r) { const o = this.local(p, v), [w, , l] = this.size; return Math.abs(o.x) < w + r && Math.abs(o.z) < l + r; }
  // The walls sink into dust and the rubble stays.
  collapse() {
    const g = this.g, R = this.rubble = new THREE.Mesh(geometry(this.kind).down, mat); R.position.set(this.pos.x, this.y, this.pos.z); R.rotation.y = this.mesh.rotation.y; R.castShadow = R.receiveShadow = true; g.scene.add(R); this.fall = 0; this.lean = [rr(.12), rr(.12)]; this.top = this.y + 1.8;
    const [w, h, l] = this.size; for (let i = 0; i < 46; i++) { q.set(rr(w), rnd() * h * .6, rr(l)); g.fx.emit(DUST, this.pos.x + q.x, this.y + q.y, this.pos.z + q.z, q.x * 1.6 + rr(4), 2 + rnd() * 6, q.z * 1.6 + rr(4), 3 + rnd() * 3, 2, 8 + rnd() * 5, .42, .38, .32, .6); }
  }
  ruin(dt) {
    const g = this.g, [w, h, l] = this.size; this.fall += dt; if (this.mesh.parent) { const t = Math.min(1, this.fall / 1.1); this.mesh.position.y = this.y - t * t * (h + 1); this.mesh.rotation.x = this.lean[0] * t; this.mesh.rotation.z = this.lean[1] * t; if (t >= 1) g.scene.remove(this.mesh); }
    if (this.fall > 60 || this.pos.distanceTo(g.heli.pos) > 4500) return; const n = this.blast ? 2.2 : 1;
    if (this.fall < 28 * n && rnd() < dt * 20) g.fx.emit(FIRE, this.pos.x + rr(w * .6), this.y + .8, this.pos.z + rr(l * .6), rr(.6), 3.5, rr(.6), .9, 1.1 * n, 2.4 * n, 1, 1, 1, .9);
    if (rnd() < dt * 9) g.fx.emit(SMOKE, this.pos.x + rr(w * .5), this.y + 2, this.pos.z + rr(l * .5), 1.4, 6, .8, 8, 1.8 * n, 11 * n, .06, .06, .06, .6);
  }
  remove() { this.g.scene.remove(this.mesh); if (this.rubble) this.g.scene.remove(this.rubble); }
}

const AREAS = [
  { name: 'SUPPLY DEPOT', what: ['warehouse', 'warehouse', 'depot', 'depot', 'fuel', 'barracks'], tanks: 2 },
  { name: 'RADAR SITE', what: ['tower', 'tower', 'bunker', 'barracks', 'depot'], tanks: 2 },
  { name: 'TANK PARK', what: ['warehouse', 'bunker', 'bunker', 'fuel'], tanks: 4 },
  { name: 'FUEL FARM', what: ['fuel', 'fuel', 'fuel', 'tower', 'barracks'], tanks: 1 },
];
export class Range {
  constructor(game) { this.g = game; this.sites = []; this.done = 0; this.next = 0; for (const d of [[1700, 2700], [2600, 4000], [3400, 5200]]) this.add(d); }
  add(dist) {
    const g = this.g, A = AREAS[this.next++ % AREAS.length], T = g.terrain, c = openGround(g, g.heli.pos, dist, true, rnd, this.sites.map(s => s.pos)), s = { pos: c, drones: [], name: A.name, all: [], practice: true };
    const free = (x, z, r) => s.drones.every(o => Math.hypot(o.pos.x - x, o.pos.z - z) > r + o.k.r) && T.attrAt(x, z, 2) < 90 && Math.abs(g.roads.deck(x, z, T.height(x, z) + 3)) > 1e8 && !g.roads.bore(x, z, T.height(x, z), 40);
    for (const kind of A.what) {
      const [w, , l] = TYPES[kind].size, R = Math.hypot(w, l); let best = null, bs = 1e9;
      for (let i = 0; i < 90; i++) {
        const a = rnd() * 6.283, d = 12 + rnd() * 85, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; if (!free(x, z, R + 5)) continue; const yaw = Math.round(rnd() * 3) * Math.PI / 2 + .3, cs = Math.cos(yaw), sn = Math.sin(yaw); let lo = 1e9, hi = -1e9;
        for (const [p, r] of [[-w, -l], [w, -l], [w, l], [-w, l], [0, 0], [0, l], [0, -l]]) { const h = T.height(x + p * cs + r * sn, z - p * sn + r * cs); lo = Math.min(lo, h); hi = Math.max(hi, h); }
        if (lo < WATER + 2) continue; const e = hi - lo + d * .008; if (e < bs) { bs = e; best = [x, hi, z, yaw, hi - lo]; } if (e < .8) break;
      }
      if (!best || best[4] > BASE) continue; const b = new Building(g, kind, best[0], best[1], best[2], best[3], s); s.drones.push(b); s.all.push(b); g.drones.push(b); g.scene.add(b.mesh);
    }
    for (let i = 0; i < A.tanks; i++) { let best = null, bs = 1e9; for (let k = 0; k < 60; k++) { const a = rnd() * 6.283, d = 150 + rnd() * 90, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d, e = flat(T, x, z) * 4 + T.attrAt(x, z, 2) / 90 + (T.height(x, z) < WATER + 2 ? 9 : 0) + (free(x, z, 16) ? 0 : 4); if (e < bs) { bs = e; best = [x, z]; } } const t = g.spawn(i === 3 ? 'flak' : 'tank', v.set(best[0], T.surface(...best) + 1.75, best[1]), s); t.tame = true; s.drones.push(t); }
    this.sites.push(s); g.sites.push(s); return s;
  }
  // Explosives take their neighbours along.
  boom(b) { if (!b.blast) return; for (const o of [...this.g.drones]) { const d = o.pos.distanceTo(b.pos); if (o !== b && d < b.blast + o.k.r) { o.hp -= 260 * (1 - d / (b.blast + o.k.r) * .7); if (o.hp <= 0) (this.chain ||= []).push([.25 + rnd() * .5, o]); } } }
  cleared(s) { this.done++; s.gone = true; this.g.hud.say(`${s.name} DESTROYED  +500`, '#ffc24b', 4); this.add([2200, 4200]); }
  update(dt) {
    const g = this.g, P = g.heli.pos; if (this.chain) { for (const c of this.chain) if ((c[0] -= dt) <= 0) g.killDrone(c[1], true); this.chain = this.chain.filter(c => c[0] > 0); }
    for (const s of this.sites) for (const b of s.all) if (b.rubble) b.ruin(dt);
    for (const s of [...this.sites]) { const far = Math.hypot(s.pos.x - P.x, s.pos.z - P.z); if (far > (s.gone ? 5000 : 8000)) { const again = !s.gone; this.drop(s); if (again) this.add([2200, 4200]); break; } }
  }
  drop(s) { const g = this.g; for (const b of s.all) b.remove(); for (const d of s.drones) g.scene.remove(d.mesh); g.drones = g.drones.filter(d => d.site !== s); g.sites = g.sites.filter(o => o !== s); this.sites = this.sites.filter(o => o !== s); }
  clear() { for (const s of [...this.sites]) this.drop(s); }
  // For low flying: solid things in the way, and how high they are.
  top(x, z) { let m = -1e9; q.set(x, 0, z); for (const s of this.sites) if (Math.abs(s.pos.x - x) < 260 && Math.abs(s.pos.z - z) < 260) for (const b of s.all) if (b.near(q, 14)) m = Math.max(m, b.top); return m; }
  hit(p, r) { for (const s of this.sites) if (Math.abs(s.pos.x - p.x) < 260 && Math.abs(s.pos.z - p.z) < 260) for (const b of s.all) if (p.y - r * .5 < b.top && b.near(p, r)) return true; return false; }
  goal() {
    const P = this.g.heli.pos; let s = null, d = 1e9; for (const o of this.sites) { if (o.gone) continue; const q = Math.hypot(o.pos.x - P.x, o.pos.z - P.z) - (o === this.at ? 700 : 0); if (q < d) { d = q; s = o; } } this.at = s; if (!s) return null;
    const b = s.drones.filter(o => o.building).length, t = s.drones.length - b; return { title: `DESTROY THE ${s.name}`, text: [b && `${b} building${b > 1 ? 's' : ''}`, t && `${t} tank${t > 1 ? 's' : ''}`].filter(Boolean).join(', ') + ' left', pos: s.pos, col: '#ff5a45', far: 1700, area: 0 };
  }
}
