// Procedurally modelled drones (all geometry is built here) and their flying brains.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patch, clamp, damp, lerp } from './shared.js';
import { SMOKE } from './particles.js';

export const KIND = {
  scout: { hp: 28, speed: 27, acc: 16, r: 2.6, score: 100, range: 0, name: 'SCOUT' },
  hunter: { hp: 75, speed: 33, acc: 15, r: 3.8, score: 250, range: 520, name: 'HUNTER' },
  kamikaze: { hp: 24, speed: 60, acc: 24, r: 2.8, score: 200, range: 0, name: 'KAMIKAZE' },
  wing: { hp: 95, speed: 62, acc: 12, r: 4.2, score: 400, range: 480, name: 'FLYING WING' },
  carrier: { hp: 850, speed: 11, acc: 4, r: 10.5, score: 2000, range: 900, name: 'CARRIER' },
  // on the ground (tanks.js). armour: share of a bullet's damage that gets through; shot: shell speed; turn, elev: turret speed and highest gun angle
  tank: { hp: 150, speed: 6.5, r: 3.6, score: 500, range: 950, name: 'TANK', armour: .35, shot: 300, dmg: 15, spread: .030, burst: 1, cool: 4.2, turn: .55, elev: .62 },
  flak: { hp: 110, speed: 7, r: 3.4, score: 400, range: 1050, name: 'FLAK TANK', armour: .5, shot: 260, dmg: 3.2, spread: .034, burst: 10, cool: 3, turn: 1.1, elev: 1.35 },
};
const DARK = 0x15171a, GREY = 0x3a3f45, METAL = 0x7c8288, HULL = 0x4a4f44, ORANGE = 0xb8430c, SAND = 0x8a7a5c;

export class Kit {
  constructor() { this.g = []; this.glow = []; this.props = []; }
  add(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], glow = false) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s)));
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); (glow ? this.glow : this.g).push(g); return this;
  }
  box(w, h, d, c, p, r) { return this.add(new THREE.BoxGeometry(w, h, d), c, p, r); }
  cyl(a, b, h, c, p, r, n = 14) { return this.add(new THREE.CylinderGeometry(a, b, h, n), c, p, r); }
  ball(R, c, p, s) { return this.add(new THREE.SphereGeometry(R, 18, 12), c, p, [0, 0, 0], s); }
  ring(R, t, c, p, r = [Math.PI / 2, 0, 0]) { return this.add(new THREE.TorusGeometry(R, t, 8, 32), c, p, r); }
  light(R, c, p) { return this.add(new THREE.SphereGeometry(R, 8, 6), c, p, [0, 0, 0], [1, 1, 1], true); }
  hull(pts, c, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0]) { return this.add(new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(...q)), 20), c, p, r, s); }
  rod(a, b, r0, r1, c) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(L))), m = A.add(B).multiplyScalar(.5);
    return this.cyl(r1, r0, L, c, m.toArray(), [e.x, e.y, e.z], 10);
  }
  // A piece of the flying wing's skin: t runs from the middle to the wing tip, c from the leading to the trailing edge.
  skin(c, t0, t1, c0, c1, lift = 0) {
    const nt = Math.max(2, Math.round((t1 - t0) * 34)), nc = Math.max(2, Math.round((c1 - c0) * 14)), pos = [];
    const at = (t, e, top, sd) => { const [a, b] = wingEdge(t), q = e * e * (1.6 - .6 * e), th = lerp(.44, .07, t) + 1.05 * Math.exp(-((t / .17) ** 2)), y = th * Math.sqrt(q) * (1 - q) * 2.6; return [sd * t * 6, (top ? y * .62 : -y * .38) + t * t * .35 + (top ? lift : -lift), a + (b - a) * q]; };
    for (const sd of [1, -1]) for (const top of [true, false]) for (let i = 0; i < nt; i++) for (let j = 0; j < nc; j++) {
      const f = (u, v) => at(t0 + (t1 - t0) * (i + u) / nt, c0 + (c1 - c0) * (j + v) / nc, top, sd), A = f(0, 0), B = f(1, 0), C = f(1, 1), D = f(0, 1); (sd > 0) === top ? pos.push(...A, ...D, ...B, ...B, ...D, ...C) : pos.push(...A, ...B, ...D, ...B, ...C, ...D);
    }
    // smooth normals: average over vertices that share a place, separately above and below
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); const n = g.attributes.normal, m = new Map(), key = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]].map(x => Math.round(x * 500)).join() + (n.getY(i) > 0);
    for (let i = 0; i < n.count; i++) { const k = key(i), v = m.get(k) || [0, 0, 0]; v[0] += n.getX(i); v[1] += n.getY(i); v[2] += n.getZ(i); m.set(k, v); } const ks = [...Array(n.count).keys()].map(key); ks.forEach((k, i) => { const v = m.get(k), l = Math.hypot(...v) || 1; n.setXYZ(i, v[0] / l, v[1] / l, v[2] / l); });
    return this.add(g, c);
  }
  prop(R, p, dir, axis = 'y') { this.props.push({ R, p, dir, axis }); return this; }
}
// Leading and trailing edge of the flying wing: swept front, saw-tooth back.
const wingEdge = t => [-3.5 + 6 * t, t < .3 ? lerp(2.9, 1.5, t / .3) : t < .62 ? lerp(1.5, 2.5, (t - .3) / .32) : lerp(2.5, 3.2, (t - .62) / .38)];
function propGeo(R) {                          // two twisted, tapered blades and a hub
  const pos = [];
  for (const sd of [1, -1]) for (let i = 0; i < 6; i++) {
    const q = t => { const x = .08 + .92 * t, w = R * .11 * Math.sin(Math.PI * (.12 + .84 * t)) + R * .02, tw = .7 * (1 - t) + .15; return [[x * R * sd, Math.sin(tw) * w * 1, Math.cos(tw) * w * sd], [x * R * sd, -Math.sin(tw) * w * 1, -Math.cos(tw) * w * sd]]; };
    const [a, b] = q(i / 6), [c, d] = q((i + 1) / 6); pos.push(...a, ...b, ...c, ...c, ...b, ...d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const hub = new THREE.CylinderGeometry(R * .09, R * .1, R * .16, 10).toNonIndexed(); hub.deleteAttribute('uv');
  return mergeGeometries([g, hub]);
}

const BUILD = {
  scout(k) {
    k.hull([[0, -.34], [.42, -.30], [.62, -.08], [.60, .10], [.38, .30], [0, .36]], HULL, [0, 0, 0], [1, .9, 1.45]);
    k.box(.5, .16, .9, DARK, [0, .32, .05]); k.box(.36, .05, .6, ORANGE, [0, .42, .05]);
    for (const [x, z] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) {
      const e = [x * 1.45, .16, z * 1.35]; k.rod([x * .35, 0, z * .5], e, .11, .075, GREY); k.cyl(.17, .20, .34, METAL, e); k.cyl(.05, .05, .12, DARK, [e[0], .4, e[2]]);
      k.ring(.98, .035, DARK, [e[0], .38, e[2]]); for (let i = 0; i < 3; i++) { const a = i * 2.094 + .4; k.rod([e[0], .12, e[2]], [e[0] + Math.cos(a) * .97, .38, e[2] + Math.sin(a) * .97], .02, .02, DARK); }
      k.prop(.9, [e[0], .44, e[2]], x * z); k.light(.06, z < 0 ? 0xff1505 : 0x20ff30, [e[0], -.06, e[2]]);
      k.rod([x * .4, -.2, z * .5], [x * .62, -.85, z * .62], .035, .03, DARK);
    }
    for (const x of [-.62, .62]) k.rod([x, -.86, -.95], [x, -.86, .95], .04, .04, DARK);
    k.cyl(.10, .10, .2, METAL, [0, -.36, -.6]); k.ball(.24, DARK, [0, -.52, -.62]); k.cyl(.11, .13, .18, METAL, [0, -.52, -.86], [Math.PI / 2, 0, 0]); k.light(.08, 0xff2a08, [0, -.52, -.95]);
    k.rod([.2, .35, .6], [.3, 1.0, .75], .015, .01, DARK); k.rod([-.2, .35, .6], [-.3, 1.0, .75], .015, .01, DARK);
  },
  hunter(k) {
    k.hull([[0, -.55], [.6, -.5], [.95, -.15], [.9, .15], [.55, .42], [0, .5]], 0x34383c, [0, 0, 0], [1, .9, 1.6]);
    k.add(new THREE.ConeGeometry(.62, 1.5, 6), 0x2a2d30, [0, -.02, -1.9], [-Math.PI / 2, 0, 0], [1, 1, .62]); k.box(.5, .2, 1.7, DARK, [0, .48, .2]); k.box(.9, .06, .3, ORANGE, [0, .52, .75]);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 + Math.PI / 6, x = Math.cos(a), z = Math.sin(a), e = [x * 2.55, .3, z * 2.55]; k.rod([x * .7, 0, z * .9], e, .17, .10, GREY); k.rod([x * .7, -.3, z * .8], [x * 1.9, .15, z * 1.9], .05, .05, METAL);
      k.cyl(.22, .26, .42, METAL, e); k.cyl(.27, .27, .08, ORANGE, [e[0], .12, e[2]]); k.prop(1.18, [e[0], .62, e[2]], i & 1 ? 1 : -1); k.light(.08, 0xff1505, [e[0], .02, e[2]]);
    }
    for (const x of [-.55, .55]) { k.box(.28, .30, .9, DARK, [x, -.55, -.5]); k.cyl(.07, .07, 1.5, METAL, [x, -.55, -1.5], [Math.PI / 2, 0, 0]); k.cyl(.10, .10, .25, DARK, [x, -.55, -2.2], [Math.PI / 2, 0, 0]); }
    k.ball(.30, DARK, [0, -.55, -1.2]); k.light(.15, 0xff2205, [0, -.55, -1.42]); k.light(.10, 0xff2205, [0, .1, -2.45]);
    k.add(new THREE.BoxGeometry(.06, .8, .7), GREY, [0, .85, 1.2], [.35, 0, 0]);
    for (const x of [-1, 1]) { k.rod([x * .5, -.4, .3], [x * 1.05, -1.25, .3], .05, .05, DARK); k.rod([x * 1.05, -1.25, -.8], [x * 1.05, -1.25, 1.2], .05, .05, DARK); }
  },
  kamikaze(k) {
    const s = new THREE.Shape(); s.moveTo(0, -2.5); s.lineTo(.35, -1.6); s.lineTo(2.5, 1.2); s.lineTo(2.5, 1.75); s.lineTo(.4, 1.45); s.lineTo(-.4, 1.45); s.lineTo(-2.5, 1.75); s.lineTo(-2.5, 1.2); s.lineTo(-.35, -1.6);
    k.add(new THREE.ExtrudeGeometry(s, { depth: .10, bevelEnabled: true, bevelSize: .05, bevelThickness: .04, bevelSegments: 2 }), SAND, [0, .06, 0], [Math.PI / 2, 0, 0]);
    k.hull([[0, -2.75], [.16, -2.6], [.32, -2.1], [.36, -1], [.34, 1.2], [.2, 1.7], [0, 1.75]], SAND, [0, .02, 0], [1, 1, .9], [Math.PI / 2, 0, 0]); k.ball(.24, DARK, [0, 0, -2.55], [1, 1, 1.2]); k.light(.09, 0xff2205, [0, .02, -2.84]);
    k.cyl(.365, .365, .16, ORANGE, [0, .02, -1.7], [Math.PI / 2, 0, 0]);
    for (const x of [-2.5, 2.5]) { k.box(.07, 1.0, .75, GREY, [x, 0, 1.45], [.12, 0, 0]); k.light(.07, x < 0 ? 0xff1505 : 0x20ff30, [x, 0, 1.02]); }
    k.cyl(.24, .24, .55, DARK, [0, .02, 1.9], [Math.PI / 2, 0, 0]); for (const x of [-.32, .32]) k.cyl(.10, .10, .4, METAL, [x, .02, 1.85], [0, 0, Math.PI / 2]); k.prop(.95, [0, .02, 2.25], 1, 'z'); k.light(.12, 0xff7a10, [0, .3, 1.7]);
  },
  wing(k) {
    k.skin(0x4a535c, 0, 1, 0, 1); k.skin(0x1b1e22, 0, 1, 0, .16, .012); k.skin(0x272c31, .34, .93, .84, .985, .014); k.skin(ORANGE, .80, .86, .17, .83, .014); k.skin(0x20242a, 0, .07, .3, .97, .012);
    for (const x of [-1, 1]) {
      k.box(.62, .30, 1.0, DARK, [x * .98, .50, -.75], [.22, x * -.25, x * -.35]); k.box(.50, .20, .1, 0x050506, [x * .90, .47, -1.27], [.22, x * -.25, x * -.35]); k.box(.56, .16, 1.9, 0x2b3036, [x * .92, .42, .55], [.10, 0, x * -.30]);      // intakes and engine humps
      k.box(.75, .14, .5, DARK, [x * .62, .12, 2.02], [.05, 0, 0]); k.add(new THREE.BoxGeometry(.60, .07, .06), 0xff7a10, [x * .62, .13, 2.28], [0, 0, 0], [1, 1, 1], true);                                                                    // flat exhausts
      k.box(.34, .22, 1.5, DARK, [x * 1.5, -.24, -.5]); k.cyl(.07, .07, 1.3, METAL, [x * 1.5, -.24, -1.7], [Math.PI / 2, 0, 0]);                                                                                                         // guns
      k.light(.09, x < 0 ? 0xff1505 : 0x20ff30, [x * 5.95, .33, 2.55]);
    }
    k.ball(.26, DARK, [0, -.36, -2.2]); k.light(.12, 0xff2205, [0, -.38, -2.42]); k.add(new THREE.BoxGeometry(.7, .05, .05), 0xff2205, [0, .08, -3.38], [0, 0, 0], [1, 1, 1], true); k.light(.08, 0xff1505, [0, .98, .2]);
  },
  carrier(k) {
    k.hull([[0, -1.5], [2.2, -1.4], [3.2, -.5], [3.3, .3], [2.4, 1.1], [1.0, 1.5], [0, 1.6]], 0x2e3236, [0, 0, 0], [1, 1, 1.5]); k.box(3.2, .7, 5.2, 0x23262a, [0, 1.3, .3]); k.box(3.5, .12, .5, ORANGE, [0, 1.68, 1.8]); k.box(3.5, .12, .5, ORANGE, [0, 1.68, -1.2]);
    k.ring(7.4, .20, GREY, [0, .3, 0]); k.ring(6.7, .10, METAL, [0, -.4, 0]);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + Math.PI / 8, x = Math.cos(a), z = Math.sin(a), e = [x * 7.4, .5, z * 7.4]; k.rod([x * 2.4, .2, z * 3.2], e, .42, .24, GREY); k.rod([x * 2.2, -.9, z * 3], [x * 6.7, -.4, z * 6.7], .12, .12, METAL);
      k.cyl(.5, .6, 1.1, METAL, e); k.cyl(.62, .62, .16, ORANGE, [e[0], .1, e[2]]); k.prop(2.7, [e[0], 1.3, e[2]], i & 1 ? 1 : -1); k.light(.16, 0xff1505, [e[0], -.25, e[2]]); k.ring(2.85, .07, DARK, [e[0], 1.25, e[2]]);
      const b = a + Math.PI / 8; k.rod([Math.cos(b) * 7.4, .3, Math.sin(b) * 7.4], [Math.cos(b) * 6.7, -.4, Math.sin(b) * 6.7], .07, .07, METAL);
    }
    k.box(2.4, .9, 3.4, DARK, [0, -1.7, .2]); for (const x of [-.7, .7]) for (const z of [-.8, 1]) k.box(.9, .2, 1.4, ORANGE, [x, -2.2, z]);
    k.ball(.85, DARK, [0, -1.5, -3.2]); for (const x of [-.35, .35]) k.cyl(.12, .12, 2.4, METAL, [x, -1.6, -4.6], [Math.PI / 2, 0, 0]); k.light(.3, 0xff2205, [0, -.4, -4.75]); k.light(.22, 0xff2205, [1.1, -.3, -4.5]); k.light(.22, 0xff2205, [-1.1, -.3, -4.5]);
    k.cyl(.05, .08, 2.6, DARK, [.8, 2.8, 1.8]); k.cyl(.9, .7, .25, METAL, [0, 1.9, 0]); k.light(.14, 0xff1505, [.8, 4.1, 1.8]);
  },
};
let lib;
export function droneLibrary() {
  if (lib) return lib; lib = {};
  const mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .45, roughness: .42 }), 'drone'), glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  glow.color.setScalar(9);
  const pm = patch(new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: .5, side: THREE.DoubleSide }), 'drone-prop');
  for (const n in BUILD) { const k = new Kit(); BUILD[n](k); lib[n] = { body: mergeGeometries(k.g), glow: mergeGeometries(k.glow), props: k.props, prop: k.props.length ? propGeo(k.props[0].R) : null, mat, glowMat: glow, propMat: pm }; }
  return lib;
}
export function droneModel(kind) {
  const L = droneLibrary()[kind], g = new THREE.Group(), b = new THREE.Mesh(L.body, L.mat); b.castShadow = true; g.add(b, new THREE.Mesh(L.glow, L.glowMat));
  g.userData.props = L.props.map(p => { const m = new THREE.Mesh(L.prop, L.propMat); m.position.set(...p.p); m.userData = p; if (p.axis === 'z') { const h = new THREE.Group(); h.position.copy(m.position); h.rotation.x = Math.PI / 2; m.position.set(0, 0, 0); h.add(m); g.add(h); } else g.add(m); return m; });
  return g;
}

const d1 = new THREE.Vector3(), d2 = new THREE.Vector3(), d3 = new THREE.Vector3(), m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
export class Drone {
  constructor(kind, pos, site) {
    this.kind = kind; this.k = KIND[kind]; this.hp = this.k.hp; this.pos = pos.clone(); this.vel = new THREE.Vector3(); this.site = site; this.mesh = droneModel(kind); this.mesh.position.copy(pos);
    this.seed = Math.random() * 100; this.t = 0; this.cool = 1 + Math.random() * 3; this.alert = kind === 'kamikaze' && !site; this.side = Math.random() < .5 ? -1 : 1; this.launch = 6; this.burst = 0;
  }
  // A jet with wings: it cannot hover, so it makes a gun run, breaks away, climbs and comes round again.
  fly(dt, game) {
    this.t += dt; const P = game.heli, k = this.k, T = game.terrain, to = d1.subVectors(P.pos, this.pos), dist = to.length(), live = !P.dead && !P.safe, hot = this.alert && live && dist < 3200;
    if (!this.alert && live && dist < 1000) { this.site?.drones.forEach(d => { d.alert = true; }); this.alert = true; }
    if (!this.dir) this.pos.y = Math.max(this.pos.y, T.surface(this.pos.x, this.pos.z) + 80);
    const dir = this.dir ||= new THREE.Vector3(Math.sin(this.seed), .2, Math.cos(this.seed)).normalize(); let sp = this.air ||= k.speed * .8, want = d2, fast = k.speed * .8; this.phase ||= 'run'; this.phaseT = (this.phaseT || 0) + dt;
    if (hot) {
      const tt = dist / 210; d3.copy(P.vel).multiplyScalar(tt * .85).add(to);                                        // where the shots have to go
      if (this.phase === 'run') {
        want.copy(d3); fast = dist > 900 ? k.speed * 1.35 : k.speed;
        // never sits on a tail for long
        this.near = dist < 480 ? (this.near || 0) + dt : 0;
        if (dist < 150 || this.near > 7 || this.phaseT > 4 && dist < 420 && to.dot(dir) < 0) { this.phase = 'away'; this.phaseT = this.near = 0; this.side = Math.random() < .5 ? -1 : 1; }
      } else {                                                                                                       // past the player and out, further from a plane, which needs room to turn and meet it
        want.copy(dir).setY(0).normalize(); const x = want.x; want.x += -want.z * this.side * .25; want.z += x * this.side * .25; want.y = clamp((P.pos.y + 50 - this.pos.y) / 160, -.2, .3); fast = k.speed * 1.2;
        if (dist > (P.fixed ? 1500 : 620) || this.phaseT > (P.fixed ? 17 : 9)) { this.phase = 'run'; this.phaseT = 0; }
      }
      const aim = d3.normalize().dot(dir); this.cool -= dt;
      if (dist < k.range && dist > 60 && this.cool <= 0 && (aim > .97 || this.burst > 0 && aim > .9)) { if (this.burst <= 0) this.burst = 8; this.burst--; this.cool = this.burst > 0 ? .11 : 1.1 / game.threat(); if (game.canSee(this.pos, P.pos)) game.enemyFire(this, dist); }
      if (dist < 170 && (this.was || 0) >= 170) game.snd.burst(.55, 1.3, 2200, 180, 'bandpass'); this.was = dist;      // it screams past
    } else { this.phase = 'run'; const c = this.site || this, a = this.t * .15 + this.seed; want.set(c.pos.x + Math.cos(a) * 320 - this.pos.x, c.pos.y + 25 - this.pos.y, c.pos.z + Math.sin(a) * 320 - this.pos.z); }
    want.normalize(); for (const o of game.drones) if (o !== this) { const x = this.pos.x - o.pos.x, y = this.pos.y - o.pos.y, z = this.pos.z - o.pos.z, q = Math.hypot(x, y, z), m = (k.r + o.k.r) * 4; if (q < m && q > .01) { const f = (m - q) / m / q * 1.6; want.x += x * f; want.y += y * f; want.z += z * f; } }
    // heading and climb are steered separately, each no faster than the wing can pull
    const yaw = Math.atan2(dir.x, dir.z), flat = Math.hypot(want.x, want.z); let turn = Math.atan2(want.x, want.z) - yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); let climb = Math.atan2(want.y, flat);
    const need = a => { let m = -9; for (const t of [.12, .25, .5, 1, 1.7, 2.5, 3.5, 4.8, 6.5]) { const d = sp * t, y = yaw + a + (a ? 0 : clamp((this.rate || 0) * t * .5, -.8, .8)); m = Math.max(m, Math.atan2(T.surface(this.pos.x + Math.sin(y) * d, this.pos.z + Math.cos(y) * d) + 32 - this.pos.y, d)); } return m; };
    const n = need(0); if (n > .26) { let best = n - .04; for (const a of [.5, -.5, 1.1, -1.1, 1.8, -1.8]) { const q = need(a) + Math.abs(a - turn) * .03; if (q < best) { best = q; turn = a; } } }      // too steep to climb over: turn to the lowest way out
    climb = clamp(Math.max(climb, n + .05), -.6, 1.1);
    const rate = clamp(turn * 1.8, -.85, .85); this.rate = damp(this.rate || 0, rate, 3, dt); const p0 = Math.asin(clamp(dir.y, -1, 1)), p1 = p0 + clamp((climb - p0) * 3, -.7, 1.3) * dt, y1 = yaw + this.rate * dt;
    dir.set(Math.sin(y1) * Math.cos(p1), Math.sin(p1), Math.cos(y1) * Math.cos(p1)); this.air = sp += clamp(fast - sp, -k.acc * dt, k.acc * dt); this.vel.copy(dir).multiplyScalar(sp); this.pos.addScaledVector(this.vel, dt);
    if (this.pos.y < T.surface(this.pos.x, this.pos.z) + 1) { game.killDrone(this, false); return; }
    const bank = Math.atan(this.rate * sp / 9.81 * .8); d3.set(Math.cos(y1) * Math.sin(bank), Math.cos(bank), -Math.sin(y1) * Math.sin(bank)); m4.lookAt(d2.set(0, 0, 0), dir, d3); qt.setFromRotationMatrix(m4); this.mesh.quaternion.slerp(qt, 1 - Math.exp(-6 * dt)); this.mesh.position.copy(this.pos);
    if (Math.abs(bank) > .95 && dist < 1500) for (const x of [-5.9, 5.9]) { d1.set(x, .33, 2.9).applyQuaternion(this.mesh.quaternion).add(this.pos); for (let i = 0; i < 2; i++) { const b = -(i + Math.random()) / 2 * sp * dt; game.fx.emit(SMOKE, d1.x + dir.x * b, d1.y + dir.y * b, d1.z + dir.z * b, 0, 0, 0, .9, .22, .75, .8, .84, .88, .16); } }      // vapour from the tips in hard turns
  }
  update(dt, game) {
    if (this.kind === 'wing') { this.fly(dt, game); return; }
    this.t += dt; const P = game.heli, k = this.k, to = d1.subVectors(P.pos, this.pos), dist = to.length(), live = !P.dead && !P.safe;
    if (!this.alert && live && dist < (this.kind === 'carrier' ? 1300 : 850)) { this.site ? this.site.drones.forEach(d => { d.alert = true; }) : 0; this.alert = true; }
    const want = d2; let sp = k.speed;
    if (this.alert && live && dist < 2600) {
      if (this.kind === 'kamikaze') {
        const tt = dist / (k.speed + 20); want.copy(P.vel).multiplyScalar(tt * .85).add(to); sp = dist < 500 ? k.speed : k.speed * .8;
      } else {
        const R = this.kind === 'hunter' ? 190 : this.kind === 'carrier' ? 480 : 240, r = Math.hypot(to.x, to.z) || 1, ux = to.x / r, uz = to.z / r, pull = clamp((r - R) / 60, -1, 1);
        const wob = Math.sin(this.t * .7 + this.seed);
        want.set(ux * pull - uz * this.side * .9, 0, uz * pull + ux * this.side * .9); want.y = clamp((P.pos.y + 14 + wob * 26 - this.pos.y) / 30, -.8, .8);
        if (this.kind === 'scout' && P.aimAt === this) { want.x += -uz * Math.sin(this.t * 3.1 + this.seed) * 1.4; want.z += ux * Math.sin(this.t * 3.1 + this.seed) * 1.4; want.y += Math.cos(this.t * 2.3) * .7; }
        if (Math.random() < dt * .12) this.side *= -1;
        if (dist > 700) sp *= 1.35;
      }
    } else {                                                  // patrol: loop round the site
      const c = this.site || this, a = this.t * (k.speed * .35 / 130) + this.seed; want.set(c.pos.x + Math.cos(a) * 130 - this.pos.x, c.pos.y + Math.sin(a * 2.3) * 18 - this.pos.y, c.pos.z + Math.sin(a) * 130 - this.pos.z); sp *= clamp(want.length() / 60, .2, .6);
    }
    want.normalize().multiplyScalar(sp);
    // stay clear of terrain and of each other
    const clear = this.kind === 'kamikaze' && dist < 260 ? 5 : this.kind === 'carrier' ? 55 : 24, T = game.terrain;
    const g = Math.max(T.surface(this.pos.x, this.pos.z), T.surface(this.pos.x + this.vel.x * 1.4, this.pos.z + this.vel.z * 1.4), T.surface(this.pos.x + this.vel.x * 2.8, this.pos.z + this.vel.z * 2.8) - 8);
    const low = g + clear - this.pos.y; if (low > 0) want.y = Math.max(want.y, Math.min(32, low * 1.3));
    for (const o of game.drones) if (o !== this) { d3.subVectors(this.pos, o.pos); const q = d3.length(), m = (k.r + o.k.r) * 2.6; if (q < m && q > .01) want.addScaledVector(d3, (m - q) / q * 1.5); }
    const dv = want.sub(this.vel), L = dv.length(), A = k.acc * dt; if (L > A) dv.multiplyScalar(A / L); this.vel.add(dv); this.pos.addScaledVector(this.vel, dt);
    if (this.pos.y < T.surface(this.pos.x, this.pos.z) + 1) { game.killDrone(this, false); return; }

    // attitude: multirotors lean into their acceleration, the delta flies nose first
    const face = d3; if (this.kind === 'kamikaze' || !this.alert) face.copy(this.vel); else face.copy(P.pos).sub(this.pos); if (this.kind !== 'kamikaze') face.y *= .25; if (face.lengthSq() < .01) face.set(0, 0, -1);
    const up = d1.copy(dv).divideScalar(Math.max(dt, .001)).multiplyScalar(this.kind === 'kamikaze' ? .12 : .045).add(Y); this.lean = (this.lean || new THREE.Vector3(0, 1, 0)).lerp(up, 1 - Math.exp(-4 * dt));
    m4.lookAt(d2.set(0, 0, 0), face, this.lean); qt.setFromRotationMatrix(m4); this.mesh.quaternion.slerp(qt, 1 - Math.exp(-5 * dt)); this.mesh.position.copy(this.pos);
    for (const p of this.mesh.userData.props) p.rotation.y += dt * 47 * p.userData.dir * (this.kind === 'carrier' ? .5 : 1);

    // weapons
    if (!this.alert || !live) return;
    if (this.kind === 'kamikaze') { if (dist < 6.5) { game.killDrone(this, false); game.hurt(30, this.pos); } return; }
    this.cool -= dt;
    if (k.range && dist < k.range && this.cool <= 0) {
      if (this.burst <= 0) this.burst = this.kind === 'carrier' ? 6 : 3; this.burst--; this.cool = this.burst > 0 ? .16 : (this.kind === 'carrier' ? 1.6 : 2.2 + Math.random() * 1.6) / game.threat();
      if (game.canSee(this.pos, P.pos)) game.enemyFire(this, dist);
    }
    if (this.kind === 'carrier') { this.launch -= dt; if (this.launch <= 0 && dist < 1500 && game.drones.length < 16) { this.launch = 9; game.spawn('kamikaze', d2.copy(this.pos).add(d1.set(0, -5, 0)), null); } }
  }
}
